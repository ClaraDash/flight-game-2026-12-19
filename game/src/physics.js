// Glider physics for Wind Shepherd. The player never touches the aircraft:
// this module integrates a real unpowered glider (gravity, lift ∝ airspeed²,
// drag, stall) through a wind field made of ambient air (levels.js) plus the
// gusts the player paints with the mouse. Pure functions — the self-tests fly
// whole routes through here without a browser.
import { ambientWind, launchX, terrainHeight, terrainSlope, villageX } from './levels.js';
import { clamp, smoothstep } from './rng.js';

export const GRAVITY = 9.81;
export const LIFT_K = 0.0245;     // lift accel = LIFT_K * airspeed^2  (trim ≈ 20 m/s)
export const DRAG_K = 0.0028;     // glide ratio ≈ 8.7 : 1 in still air
export const STALL_SPEED = 13;  // m/s of airspeed below which the wing lets go
export const MAX_PAINTED_WIND = 16;

export function newFlight(level) {
  return {
    x: launchX(), y: terrainHeight(level, launchX()) + 165,
    vx: 19.5, vy: -0.6, pitch: -0.04, airspeed: 19.5, windX: 0, windY: 0,
    stalled: false, overspeed: false, t: 0,
  };
}

/** A painted gust: one stroke segment carrying air along (vx, vy), fading out. */
export function makeGust(x1, y1, x2, y2, vx, vy, life = 2.6) {
  const m = Math.hypot(vx, vy);
  const cap = m > MAX_PAINTED_WIND ? MAX_PAINTED_WIND / m : 1;
  return { x1, y1, x2, y2, vx: vx * cap, vy: vy * cap, age: 0, life };
}

function distToSegment(px, py, g) {
  const dx = g.x2 - g.x1, dy = g.y2 - g.y1;
  const len2 = dx * dx + dy * dy || 1;
  const u = clamp(((px - g.x1) * dx + (py - g.y1) * dy) / len2, 0, 1);
  return Math.hypot(px - (g.x1 + u * dx), py - (g.y1 + u * dy));
}

/** Wind the player painted, sampled at a point (gaussian falloff per segment). */
export function paintedWind(gusts, x, y) {
  let wx = 0, wy = 0, wSum = 0, fresh = 0;
  for (const g of gusts) {
    const fade = 1 - g.age / g.life;
    if (fade <= 0) continue;
    const d = distToSegment(x, y, g);
    const w = Math.exp(-(d / 78) * (d / 78)) * fade;
    if (w < 0.01) continue;
    wx += g.vx * w; wy += g.vy * w; wSum += w;
    // Chaining: strokes painted over still-fresh strokes braid into a
    // stronger current, so a shepherd who keeps painting the same ribbon
    // is rewarded with air that carries further than any single stroke.
    if (g.age < 0.9) fresh += w;
  }
  if (wSum > 1) { wx /= wSum; wy /= wSum; }
  if (fresh > 0.55) {
    const braid = 1 + Math.min(0.22, (fresh - 0.55) * 0.16);
    wx *= braid; wy *= braid;
  }
  const m = Math.hypot(wx, wy);
  if (m > MAX_PAINTED_WIND) { wx *= MAX_PAINTED_WIND / m; wy *= MAX_PAINTED_WIND / m; }
  return { x: wx, y: wy };
}

export function totalWind(level, gusts, x, y, t) {
  const a = ambientWind(level, x, y, t);
  const p = paintedWind(gusts, x, y);
  return { x: a.x + p.x, y: a.y + p.y };
}

/**
 * Advance the glider one step. Lift acts perpendicular to the relative wind,
 * drag along it; a gentle advection term lets a painted gust actually carry
 * the aircraft the way moving air does. Returns events: 'stall' | 'overspeed'.
 */
export function stepGlider(level, gusts, s, dt) {
  const wind = totalWind(level, gusts, s.x, s.y, s.t);
  s.windX = wind.x; s.windY = wind.y;
  const ax = s.vx - wind.x, ay = s.vy - wind.y;         // velocity through the air
  const airspeed = Math.hypot(ax, ay) || 0.001;
  s.airspeed = airspeed;
  const stallFactor = smoothstep(6.5, STALL_SPEED, Math.max(ax, 0));
  s.stalled = ax < STALL_SPEED;
  s.overspeed = airspeed > 37;
  // Lift comes from forward airspeed over the wing (∝ ax², gone in a stall);
  // drag opposes motion through the air on both axes; gravity trades height
  // for speed in a dive and bleeds it back in a climb. Moving air also
  // carries the glider along — that last term is how a painted gust shoves
  // the aircraft, and it is zero in still air so the glide is untouched.
  // Angle of attack: sinking through the air raises it and the wing bites
  // harder; ballooning upward unloads it. This is what damps the phugoid.
  const aoa = ax > 3 ? clamp(-ay / ax, -0.35, 0.85) : 0;
  const lift = ax > 0 ? LIFT_K * ax * ax * (0.2 + 0.8 * stallFactor) * (1 + aoa * 0.95) : 0;
  const dragK = DRAG_K * (s.stalled ? 2.1 : 1) * (s.overspeed ? 1.7 : 1);
  let fx = -dragK * ax * airspeed + GRAVITY * (-ay / airspeed) * 0.9 + wind.x * 0.16;
  let fy = lift - GRAVITY - dragK * ay * airspeed + wind.y * 0.24;
  s.vx += fx * dt;
  s.vy += fy * dt;
  s.x += s.vx * dt;
  s.y += s.vy * dt;
  s.t += dt;
  // Nose follows the flight path with lag; a stall drops it.
  const pathAngle = Math.atan2(s.vy, Math.max(s.vx, 2));
  const target = s.stalled ? Math.min(pathAngle, -0.5) : pathAngle;
  s.pitch += (target - s.pitch) * Math.min(1, dt * 3.2);
  return s;
}

export function ageGusts(gusts, dt) {
  for (const g of gusts) g.age += dt;
  return gusts.filter((g) => g.age < g.life);
}

/** Did the glider's path this step pass through a ring's disc? */
export function ringHit(ring, x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0;
  const len2 = dx * dx + dy * dy || 1;
  const u = clamp(((ring.x - x0) * dx + (ring.y - y0) * dy) / len2, 0, 1);
  const d = Math.hypot(ring.x - (x0 + u * dx), ring.y - (y0 + u * dy));
  return d < 30;
}

/**
 * Classify a touchdown. 'delivered' on the village green, 'forced' for a
 * gentle landing in a field (mail undelivered), 'crashed' for everything
 * the airframe would not survive. Null while still airborne.
 */
export function touchdown(level, s) {
  const ground = terrainHeight(level, s.x);
  if (s.y > ground + 2.5) return null;
  const vx = villageX(level);
  const speed = Math.hypot(s.vx, s.vy);
  const slope = Math.abs(terrainSlope(level, s.x));
  const onGreen = s.x > vx - 120 && s.x < vx + 330;
  if (onGreen && s.vy > -6.5 && speed < 34) return 'delivered';
  if (s.vy > -3.6 && speed < 24 && slope < 0.4) return 'forced';
  return 'crashed';
}

/**
 * The mail drop: skim the village green low and slow enough and the letter
 * goes over the side under its little parachute — delivered, no touchdown
 * needed (a gentle landing on the green also delivers, see touchdown).
 * Returns 'delivered', or why the drop was refused ('toohigh' / 'toofast'),
 * or null when not over the green.
 */
export function mailDrop(level, s) {
  const vx = villageX(level);
  if (s.x < vx - 100 || s.x > vx + 340) return null;
  const agl = s.y - terrainHeight(level, s.x);
  const speed = Math.hypot(s.vx, s.vy);
  if (agl <= 90 && speed <= 36 && s.vy > -8) return 'delivered';
  if (agl > 90) return 'toohigh';
  return 'toofast';
}

export function flightScore(level, stats) {
  const ringPts = stats.rings * 250;
  const stampPts = stats.stamp ? 400 : 0;
  const timePts = Math.max(0, Math.round((level.par * 1.6 - stats.time) * 6));
  const breathPts = Math.max(0, Math.round((level.breathPar * 1.5 - stats.breathUsed) * 1.2));
  const softPts = stats.softness > 0 ? Math.round(stats.softness * 300) : 0;
  return {
    ringPts, stampPts, timePts, breathPts, softPts,
    total: ringPts + stampPts + timePts + breathPts + softPts,
  };
}

/**
 * Did the glider's path this step collect the route's golden postmark?
 * Same swept-disc test as the rings, a touch more forgiving: the stamp is
 * a detour prize, not a gate, so brushing its glow counts.
 */
export function stampHit(level, x0, y0, x1, y1) {
  if (!level.stamp) return false;
  const dx = x1 - x0, dy = y1 - y0;
  const len2 = dx * dx + dy * dy || 1;
  const u = clamp(((level.stamp.x - x0) * dx + (level.stamp.y - y0) * dy) / len2, 0, 1);
  const d = Math.hypot(level.stamp.x - (x0 + u * dx), level.stamp.y - (y0 + u * dy));
  return d < 38;
}

/**
 * How much energy the glider holds, as height plus speed traded for height:
 * the number a shepherd actually manages, since painted wind only ever
 * moves energy between the two. HUD shows it as one honest bar.
 */
export function energyHeight(s) {
  return s.y + (s.airspeed * s.airspeed) / (2 * GRAVITY);
}

/** Glide ratio right now: metres forward per metre down, capped for display. */
export function glideRatio(s) {
  if (s.vy >= -0.15) return 99;
  return clamp(s.vx / -s.vy, 0, 99);
}

/** 1 star for delivering; +1 for most rings; +1 for par time and breath. */
export function starRating(level, stats) {
  if (!stats.delivered) return 0;
  let stars = 1;
  if (stats.rings >= Math.ceil(level.rings.length * 0.6)) stars++;
  if (stats.time <= level.par && stats.breathUsed <= level.breathPar) stars++;
  return stars;
}
