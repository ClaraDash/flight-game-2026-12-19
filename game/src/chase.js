// Chase camera for Wind Shepherd: the same flight state the side view
// renders (x = distance along the route, y = altitude) projected as a
// pseudo-3D view from behind and above the mail glider — recognisable
// valley terrain with a river and fields, far ridges on the horizon, the
// aircraft large in frame with its pilot, scarf and mail satchel, golden
// target rings ahead shrinking with distance, the village beacon column,
// and the wind the player painted glowing as ribbons and swirl streamlines
// wrapped around the glider and reaching forward. The physics is untouched;
// this is a second camera on the one mechanism: you fly the wind.
import { PALETTES, terrainHeight, villageX } from './levels.js';
import { clamp, hash2, lerp } from './rng.js';
import { VIEW_H, VIEW_W } from './render.js';

export const DEFAULT_VIEW = 'chase';
export function nextView(view) { return view === 'chase' ? 'side' : 'chase'; }

// Compressed perspective: scale (px per metre) falls off with distance ahead
// slowly enough that the next ring is big and the ones after it still read.
const FOCAL = 4.5, DEPTH = 260;
export function chaseScale(dz) { return FOCAL * DEPTH / (DEPTH + Math.max(dz, -60)); }
export function chaseRingRadius(dz) { return Math.max(6, 30 * chaseScale(dz)); }

export function horizonY(flight) {
  // The horizon sits a little above centre and pitches gently with the
  // climb or dive, the way a chase camera lags the flight path.
  return 262 - clamp(flight.vy, -9, 9) * 4.5 - clamp(flight.pitch, -0.5, 0.5) * 46;
}

/** World point (route distance x, altitude y, lateral offset lat) -> screen. */
export function chaseProject(flight, x, y, lat = 0) {
  const dz = x - flight.x;
  const scale = chaseScale(dz);
  return {
    sx: VIEW_W / 2 + lat * scale * 0.92,
    sy: horizonY(flight) + (flight.y - y) * scale * 0.55,
    scale, dz,
  };
}

/** Where the glider itself sits in the chase frame: centred, a little low. */
export function gliderScreenPos(flight, t = 0) {
  const bank = bankAngle(flight, t);
  return {
    x: VIEW_W / 2 + bank * 130,
    y: 458 - clamp(flight.vy, -9, 9) * 3.2 + Math.sin(t * 1.7) * 3,
    bank,
  };
}

export function bankAngle(flight, t = 0) {
  // No lateral steering exists to bank into; the wing rocks with the air
  // the player made — painted lift rolls it one way, sink the other.
  return clamp((flight.windY || 0) * 0.016 + flight.vy * 0.008 + Math.sin(t * 0.8) * 0.022, -0.17, 0.17);
}

/**
 * Chase-view painting: a screen drag becomes wind around the glider.
 * Drag up = rising air beneath it, drag down = sinking air above it,
 * drag right = tailwind, drag left = headwind. Same gust model, same
 * breath cost — only the mapping from hand to air changes with the camera.
 */
export function chaseGustVelocity(dxPx, dyPx) {
  let vx = clamp(dxPx * 0.34, -7, 14);
  let vy = clamp(-dyPx * 0.34, -11, 13);
  const speed = Math.hypot(vx, vy);
  if (speed > 0.01 && speed < 4.5) { vx *= 4.5 / speed; vy *= 4.5 / speed; }
  return { vx, vy };
}

// ---- colour helpers (palette hexes, haze and night shading) ----
function rgb(hex) {
  if (hex.startsWith('rgb')) return hex.match(/\d+/g).map(Number);
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a, b, u) {
  const ca = rgb(a), cb = rgb(b);
  return `rgb(${ca.map((v, i) => Math.round(lerp(v, cb[i], clamp(u, 0, 1)))).join(',')})`;
}
function shade(hex, f) {
  const c = rgb(hex);
  return `rgb(${c.map((v) => Math.round(clamp(v * f, 0, 255))).join(',')})`;
}

const riverLat = (worldX) => -95 + Math.sin(worldX * 0.0016) * 55;
const pathLat = (worldX) => 105 + Math.sin(worldX * 0.0011 + 2) * 40;

function drawChaseSky(ctx, level, flight, t) {
  const pal = PALETTES[level.palette];
  const hy = horizonY(flight);
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  grad.addColorStop(0, pal.sky[0]); grad.addColorStop(0.42, pal.sky[1]); grad.addColorStop(0.62, pal.sky[2]);
  grad.addColorStop(1, pal.ground[1]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  if (pal.stars > 0) {
    for (let i = 0; i < 170; i++) {
      const sx = (hash2(i, 7, level.seed) * (VIEW_W + 240) - flight.x * 0.03) % (VIEW_W + 40);
      const sy = hash2(i, 13, level.seed) * hy * 0.92;
      const tw = 0.5 + 0.5 * Math.sin(t * 2 + i * 1.7);
      ctx.fillStyle = `rgba(255,255,240,${(0.25 + 0.65 * tw) * pal.stars})`;
      const r = hash2(i, 21, level.seed) > 0.92 ? 2 : 1.2;
      ctx.fillRect((sx + VIEW_W + 40) % (VIEW_W + 40) - 20, sy, r, r);
    }
  }
  // Sun or moon ahead-right, over the valley the mail is bound for.
  const sunX = VIEW_W * 0.83, sunY = Math.max(74, hy - 118 + pal.sunY * 80);
  const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 210);
  glow.addColorStop(0, pal.night > 0.6 ? 'rgba(240,240,220,0.5)' : 'rgba(255,214,150,0.8)');
  glow.addColorStop(1, 'rgba(255,214,150,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 220, sunY - 220, 440, 440);
  ctx.fillStyle = pal.sun;
  ctx.beginPath(); ctx.arc(sunX, sunY, pal.night > 0.6 ? 27 : 36, 0, Math.PI * 2); ctx.fill();
  if (pal.night > 0.6) {
    ctx.fillStyle = 'rgba(190,190,175,0.55)';
    for (const [dx, dy, r] of [[-8, -5, 6], [7, 8, 4.5], [10, -9, 3.5]]) {
      ctx.beginPath(); ctx.arc(sunX + dx, sunY + dy, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Far ridges: two silhouette ranges closing the valley at the horizon,
  // snow catching the light on the higher one.
  for (const [amp, base, color, seedOff, snow] of [
    [118, 26, pal.far, 0.01, true],
    [74, 8, pal.mid, 0.023, false],
  ]) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-4, hy + 30);
    const peaks = [];
    for (let sx = -4; sx <= VIEW_W + 8; sx += 14) {
      const wx = flight.x * (seedOff * 6) + sx * 2.4;
      const h = base + amp * (0.55 + 0.45 * Math.sin(wx * 0.004 + level.seed * seedOff * 40)
        * Math.sin(wx * 0.0017 + 2.1) + 0.22 * Math.sin(wx * 0.013 + seedOff * 300));
      peaks.push([sx, hy - Math.max(h, 6)]);
      ctx.lineTo(sx, hy - Math.max(h, 6));
    }
    ctx.lineTo(VIEW_W + 4, hy + 30);
    ctx.closePath(); ctx.fill();
    if (snow && pal.night < 0.7) {
      ctx.fillStyle = 'rgba(248,250,255,0.85)';
      for (let i = 2; i < peaks.length - 2; i++) {
        const [sx, sy] = peaks[i];
        if (sy < peaks[i - 1][1] && sy < peaks[i + 1][1] && hy - sy > amp * 0.92) {
          ctx.beginPath();
          ctx.moveTo(sx - 17, sy + 15); ctx.lineTo(sx, sy); ctx.lineTo(sx + 17, sy + 15);
          ctx.lineTo(sx + 6, sy + 10); ctx.lineTo(sx, sy + 16); ctx.lineTo(sx - 7, sy + 9);
          ctx.closePath(); ctx.fill();
        }
      }
    }
  }
  // Clouds drifting over the valley at a few depths.
  for (let i = 0; i < 11; i++) {
    const span = 3200;
    let dz = (hash2(i, 31, level.seed) * span + t * 3 - flight.x * 0.55) % span;
    if (dz < 0) dz += span;
    dz += 160;
    const lat = (hash2(i, 37, level.seed) - 0.5) * 1500;
    const alt = flight.y + 285 + hash2(i, 41, level.seed) * 240;
    const p = chaseProject(flight, flight.x + dz, alt, lat);
    if (p.sy < -70 || p.sy > hy + 30) continue;
    const s = clamp(p.scale, 0.16, 0.82) * (0.8 + hash2(i, 5, level.seed) * 0.5);
    ctx.fillStyle = pal.cloud;
    ctx.globalAlpha = clamp(0.95 - dz / 3000, 0.2, 0.62);
    for (const [dx, dy, r] of [[0, 0, 46], [-48, 8, 32], [50, 9, 35], [-16, -15, 32], [24, -13, 29]]) {
      ctx.beginPath();
      ctx.ellipse(p.sx + dx * s, p.sy + dy * s, r * s * 1.45, r * s * 0.74, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function groundPoint(level, flight, dz, lat) {
  const worldX = flight.x + dz;
  const floor = terrainHeight(level, worldX);
  const side = 252 * Math.tanh(Math.pow(Math.abs(lat) / 640, 2))
    + Math.sin(worldX * 0.006 + lat * 0.01) * 17 * clamp(Math.abs(lat) / 400, 0, 1);
  return { ...chaseProject(flight, worldX, floor + side, lat), worldX, side, floor };
}

function drawChaseGround(ctx, level, flight, t) {
  const pal = PALETTES[level.palette];
  const vx = villageX(level);
  // Depth slices far -> near; lateral strips across the valley. Colour by
  // what the land is: river, dirt path, field chequer, forest slope, rock.
  const slices = [];
  for (let dz = 2600; dz > 0;) { slices.push(dz); dz = dz > 900 ? dz - 260 : dz > 320 ? dz - 110 : dz - 42; }
  slices.push(0, -46);
  const lats = [];
  for (let lat = -1050; lat <= 1050; lat += 105) lats.push(lat);
  const dark = 1 - pal.night * 0.52;
  for (let i = 0; i < slices.length - 1; i++) {
    const dzFar = slices[i], dzNear = slices[i + 1];
    const haze = clamp(dzFar / 2700, 0, 0.78);
    for (let j = 0; j < lats.length - 1; j++) {
      const lat = (lats[j] + lats[j + 1]) / 2;
      const worldX = flight.x + (dzFar + dzNear) / 2;
      const side = 252 * Math.tanh(Math.pow(Math.abs(lat) / 640, 2));
      let base;
      if (Math.abs(lat - riverLat(worldX)) < 27 && Math.abs(lat) < 300) base = pal.night > 0.5 ? '#2c5a86' : '#5b93b8';
      else if (Math.abs(lat - pathLat(worldX)) < 17 && Math.abs(lat) < 320) base = '#c9a877';
      else if (worldX > vx - 190 && worldX < vx + 380 && Math.abs(lat - 60) < 300) base = '#93c46e'; // village green
      else if (side > 165) base = pal.night > 0.5 ? '#46536b' : '#7d8aa0'; // rock
      else if (side > 62) base = pal.night > 0.5 ? '#1d4030' : '#35684a'; // forest slope
      else {
        const chequer = (Math.floor(worldX / 135) + Math.floor((lat + 1050) / 115)) % 2 === 0;
        base = chequer ? pal.ground[0] : mix(pal.ground[0], pal.ground[1], 0.34);
        if (hash2(Math.floor(worldX / 135), Math.floor((lat + 1050) / 115), level.seed) > 0.96) base = '#c0ac68'; // ripe field
      }
      const a = groundPoint(level, flight, dzFar, lats[j]);
      const b = groundPoint(level, flight, dzFar, lats[j + 1]);
      const c = groundPoint(level, flight, dzNear, lats[j + 1]);
      const d = groundPoint(level, flight, dzNear, lats[j]);
      ctx.fillStyle = mix(shade(base, dark), pal.sky[2], haze * (pal.night > 0.5 ? 0.35 : 0.75));
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.lineTo(c.sx, c.sy); ctx.lineTo(d.sx, d.sy);
      ctx.closePath(); ctx.fill();
    }
  }
  // Pine forest on the slopes, instanced ahead of the glider.
  const startCell = Math.floor((flight.x + 30) / 95);
  for (let cell = startCell; cell < startCell + 19; cell++) {
    for (let k = 0; k < 2; k++) {
      const worldX = cell * 95 + hash2(cell, k * 7 + 3, level.seed) * 70;
      const sideSign = hash2(cell, k * 11 + 5, level.seed) > 0.5 ? 1 : -1;
      const lat = sideSign * (185 + hash2(cell, k * 13 + 7, level.seed) * 330);
      if (worldX > vx - 220 && worldX < vx + 400 && Math.abs(lat) < 330) continue;
      const p = groundPoint(level, flight, worldX - flight.x, lat);
      const h = clamp(21 * p.scale, 3, 46);
      if (p.sx < -60 || p.sx > VIEW_W + 60 || p.sy < horizonY(flight) - 10) continue;
      ctx.fillStyle = pal.night > 0.4 ? '#122e20' : '#24543a';
      ctx.beginPath();
      ctx.moveTo(p.sx, p.sy - h);
      ctx.lineTo(p.sx - h * 0.3, p.sy - h * 0.36);
      ctx.lineTo(p.sx - h * 0.13, p.sy - h * 0.36);
      ctx.lineTo(p.sx - h * 0.38, p.sy);
      ctx.lineTo(p.sx + h * 0.38, p.sy);
      ctx.lineTo(p.sx + h * 0.13, p.sy - h * 0.36);
      ctx.lineTo(p.sx + h * 0.3, p.sy - h * 0.36);
      ctx.closePath(); ctx.fill();
    }
  }
}

function drawChaseVillage(ctx, level, flight, t) {
  const pal = PALETTES[level.palette];
  const vx = villageX(level);
  const dz = vx + 110 - flight.x;
  if (dz < -160 || dz > 2400) return;
  const centre = chaseProject(flight, vx + 110, level.villageH, 70);
  const s = centre.scale;
  // Beacon column over the green: the drop target, visible down the valley.
  const beamTop = chaseProject(flight, vx + 110, level.villageH + 300, 70);
  const beamW = clamp(105 * s, 7, 135);
  const beam = ctx.createLinearGradient(0, beamTop.sy, 0, centre.sy);
  beam.addColorStop(0, 'rgba(255,220,130,0)');
  beam.addColorStop(1, `rgba(255,220,130,${0.44 + 0.1 * Math.sin(t * 2.4)})`);
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(centre.sx - beamW, centre.sy);
  ctx.lineTo(beamTop.sx - beamW * 0.32, beamTop.sy);
  ctx.lineTo(beamTop.sx + beamW * 0.32, beamTop.sy);
  ctx.lineTo(centre.sx + beamW, centre.sy);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,224,150,0.85)';
  ctx.lineWidth = clamp(2.6 * s, 1, 4);
  ctx.setLineDash([9, 7]);
  ctx.beginPath();
  ctx.ellipse(centre.sx, centre.sy, clamp(120 * s, 9, 165), clamp(15 * s, 2.5, 21), 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  // Houses with lit windows and the church tower, strung along the green.
  const houses = [[-120, -26, 34, 27], [-40, 84, 40, 32], [40, -58, 32, 24], [110, 124, 43, 35], [180, -6, 36, 27], [240, 78, 33, 26]];
  for (let i = 0; i < houses.length; i++) {
    const [dx, lat, w0, h0] = houses[i];
    const p = chaseProject(flight, vx + 110 + dx, level.villageH, 70 + lat);
    const w = clamp(w0 * p.scale, 3, 74), h = clamp(h0 * p.scale, 2.5, 58);
    if (p.sx < -140 || p.sx > VIEW_W + 140) continue;
    ctx.fillStyle = pal.night > 0.4 ? '#4a3a34' : '#9a7557';
    ctx.fillRect(p.sx - w / 2, p.sy - h, w, h);
    ctx.fillStyle = pal.night > 0.4 ? '#33261f' : '#a34a3a';
    ctx.beginPath();
    ctx.moveTo(p.sx - w / 2 - w * 0.12, p.sy - h);
    ctx.lineTo(p.sx, p.sy - h - h * 0.58);
    ctx.lineTo(p.sx + w / 2 + w * 0.12, p.sy - h);
    ctx.closePath(); ctx.fill();
    if (w > 17) {
      const lit = pal.night > 0.15 || level.palette === 'dawn' || level.palette === 'dusk';
      for (let wy = 0; wy < 2; wy++) for (let wx = 0; wx < 2; wx++) {
        const flicker = 0.85 + 0.15 * Math.sin(t * 3 + i * 7 + wx * 3 + wy);
        ctx.fillStyle = lit ? `rgba(255,205,110,${flicker})` : 'rgba(200,230,250,0.9)';
        ctx.fillRect(p.sx - w / 4 + wx * (w / 2.4) - w * 0.07, p.sy - h + h * 0.2 + wy * (h / 2.4), w * 0.15, h * 0.2);
      }
    }
  }
  const tower = chaseProject(flight, vx + 330, level.villageH, 150);
  const tw = clamp(19 * tower.scale, 3, 36), th = clamp(72 * tower.scale, 6, 122);
  ctx.fillStyle = pal.night > 0.4 ? '#55463e' : '#a8845f';
  ctx.fillRect(tower.sx - tw / 2, tower.sy - th, tw, th);
  ctx.fillStyle = pal.night > 0.4 ? '#2c211c' : '#7a3b30';
  ctx.beginPath();
  ctx.moveTo(tower.sx - tw * 0.72, tower.sy - th);
  ctx.lineTo(tower.sx, tower.sy - th - th * 0.44);
  ctx.lineTo(tower.sx + tw * 0.72, tower.sy - th);
  ctx.closePath(); ctx.fill();
  if (tw > 10) {
    ctx.fillStyle = 'rgba(255,215,130,0.95)';
    ctx.beginPath(); ctx.arc(tower.sx, tower.sy - th * 0.8, tw * 0.26, 0, Math.PI * 2); ctx.fill();
  }
  // Landing flags along the green.
  for (let i = 0; i < 6; i++) {
    const p = chaseProject(flight, vx - 40 + i * 62, level.villageH, -30 + i * 34);
    const fh = clamp(21 * p.scale, 2, 32);
    if (fh < 7) continue;
    ctx.strokeStyle = 'rgba(240,240,230,0.9)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(p.sx, p.sy); ctx.lineTo(p.sx, p.sy - fh); ctx.stroke();
    ctx.fillStyle = i % 2 ? '#f2f2f2' : '#e4572e';
    const wave = Math.sin(t * 6 + i) * 3;
    ctx.beginPath();
    ctx.moveTo(p.sx, p.sy - fh);
    ctx.lineTo(p.sx + fh * 0.62, p.sy - fh * 0.82 + wave);
    ctx.lineTo(p.sx, p.sy - fh * 0.58);
    ctx.closePath(); ctx.fill();
  }
}

function drawChaseZones(ctx, level, flight, t) {
  const pal = PALETTES[level.palette];
  // Thermals ahead: rising spiral motes with circling birds.
  for (const th of level.thermals) {
    const dz = th.x - flight.x;
    if (dz < -80 || dz > 1900) continue;
    const groundY = terrainHeight(level, th.x);
    for (let i = 0; i < 22; i++) {
      const phase = (t * 0.14 + hash2(i, 3, level.seed)) % 1;
      const y = groundY + 16 + phase * 340;
      const lat = Math.sin(phase * 9 + i) * th.w * 0.5;
      const p = chaseProject(flight, th.x, y, lat);
      ctx.fillStyle = `rgba(255,236,180,${0.55 * (1 - phase)})`;
      ctx.beginPath(); ctx.arc(p.sx, p.sy, clamp(3.4 * p.scale, 1, 5), 0, Math.PI * 2); ctx.fill();
    }
    for (let b = 0; b < 3; b++) {
      const ang = t * 0.55 + b * 2.1;
      const p = chaseProject(flight, th.x, groundY + 245 + b * 26, Math.cos(ang) * th.w * 0.62);
      const w = clamp(11 * p.scale, 3, 15);
      const flap = Math.sin(t * 7 + b * 2) * w * 0.35;
      ctx.strokeStyle = 'rgba(30,34,48,0.85)'; ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(p.sx - w, p.sy + flap); ctx.quadraticCurveTo(p.sx - w * 0.3, p.sy - 3, p.sx, p.sy);
      ctx.quadraticCurveTo(p.sx + w * 0.3, p.sy - 3, p.sx + w, p.sy + flap);
      ctx.stroke();
    }
  }
  // Sink ahead: cold blue streaks pouring down.
  for (const sk of level.sinks) {
    const dz = sk.x - flight.x;
    if (dz < -80 || dz > 1900) continue;
    ctx.strokeStyle = 'rgba(120,180,240,0.45)'; ctx.lineWidth = 2.4;
    for (let i = 0; i < 14; i++) {
      const lat = (hash2(i, 7, level.seed) - 0.5) * sk.w * 1.5;
      const fall = ((t * 46 + hash2(i, 9, level.seed) * 300) % 320);
      const y = terrainHeight(level, sk.x) + 340 - fall;
      const p = chaseProject(flight, sk.x, y, lat);
      const len = clamp(26 * p.scale, 4, 34);
      ctx.beginPath(); ctx.moveTo(p.sx, p.sy); ctx.lineTo(p.sx - 3, p.sy + len); ctx.stroke();
    }
  }
  // Storm front ahead or overhead: dark cloud bank, rain, lightning.
  for (const st of level.storms) {
    if (flight.x > st.x1 + 500 || flight.x < st.x0 - 1900) continue;
    ctx.fillStyle = 'rgba(38,46,64,0.9)';
    for (let i = 0; i < 9; i++) {
      const dz = 240 + i * 210;
      const lat = (hash2(i, 23, level.seed) - 0.5) * 1150;
      const p = chaseProject(flight, flight.x + dz, flight.y + 255 + hash2(i, 29, level.seed) * 90, lat);
      const s = clamp(p.scale, 0.2, 1.3);
      const bob = Math.sin(t * 0.7 + i * 1.9) * 6;
      ctx.beginPath(); ctx.ellipse(p.sx, p.sy + bob, 120 * s, 44 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(p.sx + 44 * s, p.sy + 26 * s + bob, 88 * s, 34 * s, 0, 0, Math.PI * 2); ctx.fill();
    }
    const flashCycle = (t * 0.23 + level.seed * 0.01) % 1;
    if (flashCycle < 0.035) {
      ctx.fillStyle = 'rgba(230,238,255,0.18)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      let px = VIEW_W * (0.3 + 0.36 * hash2(Math.floor(t * 0.23), 31, level.seed));
      let py = 96;
      ctx.strokeStyle = 'rgba(255,255,230,0.96)'; ctx.lineWidth = 3.4; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(px, py);
      for (let seg = 0; seg < 6; seg++) { px += (hash2(seg, Math.floor(t * 4), 5) - 0.5) * 62; py += 54; ctx.lineTo(px, py); }
      ctx.stroke();
      ctx.lineJoin = 'miter';
    }
  }
  if (pal.rain > 0) {
    ctx.strokeStyle = 'rgba(200,222,248,0.4)'; ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < 110; i++) {
      const rx = (hash2(i, 41, level.seed) * VIEW_W + t * -110) % VIEW_W;
      const ry = (hash2(i, 43, level.seed) * VIEW_H + t * 820) % VIEW_H;
      ctx.moveTo((rx + VIEW_W) % VIEW_W, ry);
      ctx.lineTo((rx + VIEW_W) % VIEW_W - 7, ry + 23);
    }
    ctx.stroke();
  }
}

function drawChaseRings(ctx, level, flight, t, taken) {
  const order = level.rings.map((ring, i) => ({ ring, i, dz: ring.x - flight.x }))
    .filter((r) => r.dz > -70 && r.dz < 2400)
    .sort((a, b) => b.dz - a.dz);
  const nextIdx = level.rings.findIndex((ring, i) => !taken[i] && ring.x > flight.x - 40);
  for (const { ring, i, dz } of order) {
    const lat = Math.sin(ring.x * 0.0021) * 26;
    const p = chaseProject(flight, ring.x, ring.y, lat);
    const r = chaseRingRadius(dz) * (1 + 0.025 * Math.sin(t * 3 + i));
    const done = taken[i];
    if (!done) {
      const glow = ctx.createRadialGradient(p.sx, p.sy, r * 0.4, p.sx, p.sy, r * 1.9);
      glow.addColorStop(0, i === nextIdx ? 'rgba(255,205,90,0.42)' : 'rgba(255,205,90,0.26)');
      glow.addColorStop(1, 'rgba(255,205,90,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(p.sx - r * 2, p.sy - r * 2, r * 4, r * 4);
    }
    ctx.strokeStyle = done ? 'rgba(150,220,170,0.8)' : '#ffc94d';
    ctx.lineWidth = clamp(r * 0.15, 2.2, 15);
    ctx.beginPath(); ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = done ? 'rgba(220,255,230,0.85)' : '#fff0c0';
    ctx.lineWidth = clamp(r * 0.05, 1.2, 4);
    ctx.beginPath(); ctx.arc(p.sx, p.sy, r, -0.6 + t * 0.8, 0.7 + t * 0.8); ctx.stroke();
    if (done && r > 19) {
      ctx.strokeStyle = 'rgba(190,255,210,0.95)';
      ctx.lineWidth = clamp(r * 0.11, 2, 7); ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.sx - r * 0.36, p.sy + r * 0.03);
      ctx.lineTo(p.sx - r * 0.1, p.sy + r * 0.32);
      ctx.lineTo(p.sx + r * 0.42, p.sy - r * 0.34);
      ctx.stroke(); ctx.lineCap = 'butt';
    } else if (!done && r > 24) {
      ctx.fillStyle = 'rgba(255,240,200,0.95)';
      ctx.font = `800 ${clamp(r * 0.34, 13, 26)}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(String(i + 1), p.sx, p.sy - r - 10);
    }
    if (i === nextIdx && dz > 30) {
      // Chevrons and a distance tag on the ring you are shepherding toward.
      ctx.fillStyle = 'rgba(255,217,106,0.95)';
      const bob = Math.sin(t * 4) * 4;
      for (const sgn of [-1, 1]) {
        const cx = p.sx + sgn * (r + 26), cy = p.sy + bob;
        ctx.beginPath();
        ctx.moveTo(cx - sgn * 11, cy - 13); ctx.lineTo(cx + sgn * 7, cy); ctx.lineTo(cx - sgn * 11, cy + 13);
        ctx.lineTo(cx - sgn * 4, cy); ctx.closePath(); ctx.fill();
      }
      ctx.font = '800 16px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      const label = `◎ ${Math.max(0, Math.round(dz))} m`;
      const w = ctx.measureText(label).width + 22;
      ctx.fillStyle = 'rgba(10,20,36,0.62)';
      ctx.beginPath(); ctx.roundRect(p.sx - w / 2, p.sy - r - 66, w, 27, 8); ctx.fill();
      ctx.fillStyle = '#ffd76a';
      ctx.fillText(label, p.sx, p.sy - r - 47);
    }
  }
  // The golden postmark, hanging off the racing line ahead.
  if (level.stamp) {
    const dz = level.stamp.x - flight.x;
    if (dz > -60 && dz < 2000) {
      const p = chaseProject(flight, level.stamp.x, level.stamp.y, -235);
      const s = clamp(p.scale * 0.72, 0.14, 0.92);
      ctx.save();
      ctx.translate(p.sx, p.sy + Math.sin(t * 2.2) * 4);
      ctx.rotate(Math.sin(t * 1.4) * 0.09);
      const w = 54 * s, h = 66 * s;
      ctx.fillStyle = '#fff6dd';
      ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 4 * s); ctx.fill();
      ctx.strokeStyle = '#d1495b'; ctx.lineWidth = Math.max(1.4, 2.6 * s);
      ctx.setLineDash([4 * s, 3 * s]);
      ctx.strokeRect(-w / 2 + 4 * s, -h / 2 + 4 * s, w - 8 * s, h - 8 * s);
      ctx.setLineDash([]);
      ctx.fillStyle = '#d1495b';
      ctx.font = `900 ${30 * s}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('▣', 0, 11 * s);
      ctx.restore();
    }
  }
}

/** Painted gusts in chase view: glowing ribbons reaching forward, with
 *  streamlines spiralling along them so the moving air reads at a glance. */
function drawChaseGusts(ctx, G, t) {
  const { level, flight, gusts } = G;
  const pal = PALETTES[level.palette];
  const hue = pal.night > 0.5 ? '170,225,255' : '255,244,214';
  ctx.lineCap = 'round';
  for (const g of gusts) {
    const fade = 1 - g.age / g.life;
    if (fade <= 0) continue;
    const lat = g.lat || 0;
    const a = chaseProject(flight, g.x1, g.y1, lat);
    const b = chaseProject(flight, g.x2, g.y2, lat);
    if ((a.dz < -90 && b.dz < -90) || (a.dz > 1600 && b.dz > 1600)) continue;
    const speed = Math.hypot(g.vx, g.vy);
    const width = clamp(8 * Math.min((a.scale + b.scale) / 2, 1.7), 2.6, 13.5);
    // Halo, core, then two spiral streamlines offset either side.
    for (const [wMul, alpha] of [[2.6, 0.07], [1, 0.22], [0.42, 0.55]]) {
      ctx.strokeStyle = `rgba(${hue},${alpha * fade})`;
      ctx.lineWidth = width * wMul;
      ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.stroke();
    }
    const dx = b.sx - a.sx, dy = b.sy - a.sy;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    for (const sgn of [-1, 1]) {
      // Two smooth streamlines flanking the ribbon, breathing gently —
      // moving air, not scribble.
      ctx.strokeStyle = `rgba(${hue},${0.62 * fade})`;
      ctx.lineWidth = clamp(width * 0.16, 1.2, 3.2);
      ctx.setLineDash([15, 11]);
      ctx.lineDashOffset = -t * 70;
      ctx.beginPath();
      for (let u = 0; u <= 1.001; u += 0.1) {
        const off = sgn * width * (0.55 + 0.3 * Math.sin(u * Math.PI))
          + Math.sin(u * 4 - t * 6 + sgn) * width * 0.14;
        const px = a.sx + dx * u + nx * off, py = a.sy + dy * u + ny * off;
        u === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // Arrowhead at the leading end, pointing the way the air moves:
    // up-screen for lift, down for sink, shrinking into the distance
    // for a tailwind.
    const ang = Math.atan2(-g.vy * 0.9 - Math.max(g.vx, 0) * 0.12, g.vx * 0.55 + 2.2);
    const ah = clamp(7 + speed * 0.65, 9, 16) * clamp(b.scale, 0.35, 1.0);
    ctx.fillStyle = `rgba(${hue},${0.9 * fade})`;
    ctx.beginPath();
    ctx.moveTo(b.sx + Math.cos(ang) * ah, b.sy + Math.sin(ang) * ah);
    ctx.lineTo(b.sx + Math.cos(ang + 2.55) * ah * 0.72, b.sy + Math.sin(ang + 2.55) * ah * 0.72);
    ctx.lineTo(b.sx + Math.cos(ang - 2.55) * ah * 0.72, b.sy + Math.sin(ang - 2.55) * ah * 0.72);
    ctx.closePath(); ctx.fill();
  }
  ctx.lineCap = 'butt';
}

/** Swirl streamlines wrapped around the glider while painted air is fresh:
 *  the shepherd's hand, visible, holding the aircraft up. */
function drawWindSwirl(ctx, G, t, front) {
  const { level, flight, gusts } = G;
  const pal = PALETTES[level.palette];
  const fresh = gusts.filter((g) => g.age < 1.5
    && Math.abs((g.x1 + g.x2) / 2 - flight.x) < 300
    && Math.abs((g.y1 + g.y2) / 2 - flight.y) < 170);
  if (!fresh.length) return;
  const lift = fresh.reduce((sum, g) => sum + g.vy * (1 - g.age / g.life), 0);
  const strength = clamp(Math.abs(lift) / 16, 0.25, 1);
  const pos = gliderScreenPos(flight, t);
  const hue = lift >= 0
    ? (pal.night > 0.5 ? '170,225,255' : '255,240,200')
    : '150,195,245';
  ctx.save();
  ctx.translate(pos.x, pos.y + 6);
  ctx.rotate(pos.bank);
  ctx.lineCap = 'round';
  for (let ring = 0; ring < 3; ring++) {
    const rx = 228 + ring * 64, ry = 74 + ring * 24;
    const start = t * (lift >= 0 ? 2.6 : -2.6) + ring * 1.15;
    // Back half behind the glider, front half over it: a true wrap.
    const a0 = front ? 0.12 : Math.PI + 0.12;
    const a1 = front ? Math.PI - 0.12 : Math.PI * 2 - 0.12;
    ctx.strokeStyle = `rgba(${hue},${(front ? 0.62 : 0.42) * strength * (1 - ring * 0.18)})`;
    ctx.lineWidth = 8.5 - ring * 1.9;
    ctx.beginPath();
    for (let a = a0; a <= a1; a += 0.09) {
      const wob = 1 + 0.05 * Math.sin(a * 3 + start * 2);
      const px = Math.cos(a + (front ? 0 : 0)) * rx * wob;
      const py = Math.sin(a) * ry + Math.sin(a * 2 + start) * 5;
      a === a0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    }
    ctx.stroke();
    if (front) {
      // Arrowheads riding the swirl, showing which way the air turns.
      for (const a of [0.55, 2.2]) {
        const px = Math.cos(a) * rx, py = Math.sin(a) * ry;
        const dir = lift >= 0 ? 1 : -1;
        const tang = Math.atan2(Math.cos(a) * ry * dir, -Math.sin(a) * rx * dir);
        ctx.fillStyle = `rgba(${hue},${0.75 * strength})`;
        ctx.beginPath();
        ctx.moveTo(px + Math.cos(tang) * 15, py + Math.sin(tang) * 15);
        ctx.lineTo(px + Math.cos(tang + 2.6) * 10, py + Math.sin(tang + 2.6) * 10);
        ctx.lineTo(px + Math.cos(tang - 2.6) * 10, py + Math.sin(tang - 2.6) * 10);
        ctx.closePath(); ctx.fill();
      }
    }
  }
  ctx.restore();
  ctx.lineCap = 'butt';
}

/** The mail glider from behind: big wing, tail toward the camera, pilot,
 *  streaming scarf and the mail satchel — the aircraft in frame. */
function drawChaseGlider(ctx, G, t) {
  const { flight } = G;
  const pos = gliderScreenPos(flight, t);
  const shake = (flight.stalled || flight.overspeed) ? Math.sin(t * 61) * 2.4 : 0;
  const pitch = clamp(flight.pitch, -0.55, 0.5);
  ctx.save();
  ctx.translate(pos.x, pos.y + shake);
  ctx.rotate(pos.bank);
  const span = 288;                       // half wingspan, px
  const flex = clamp(flight.vy * 1.5, -7, 13); // wing bends under lift
  const chord = 57 + pitch * 28;          // foreshortening with pitch
  // Wingtip streamers in the slipstream.
  ctx.lineCap = 'round';
  for (const sgn of [-1, 1]) {
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(sgn * span, -16 - flex);
    ctx.quadraticCurveTo(sgn * (span - 26), 26 + Math.sin(t * 8 + sgn) * 5,
      sgn * (span - 88), 58 + Math.sin(t * 8 + sgn + 1) * 8);
    ctx.stroke();
  }
  // Main wing: cream top surface, red tips, rib lines, slight dihedral.
  for (const sgn of [-1, 1]) {
    const wing = ctx.createLinearGradient(0, -chord, 0, chord);
    wing.addColorStop(0, '#fffdf4'); wing.addColorStop(0.55, '#f4ead2'); wing.addColorStop(1, '#e2cda2');
    ctx.fillStyle = wing;
    ctx.beginPath();
    ctx.moveTo(sgn * 26, -chord * 0.52);
    ctx.quadraticCurveTo(sgn * span * 0.62, -chord * 0.66 - flex * 0.7, sgn * span, -chord * 0.3 - flex - 15);
    ctx.quadraticCurveTo(sgn * (span + 8), -chord * 0.02 - flex, sgn * span, chord * 0.3 - flex * 0.8 - 15);
    ctx.quadraticCurveTo(sgn * span * 0.6, chord * 0.52, sgn * 26, chord * 0.46);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(120,84,40,0.55)'; ctx.lineWidth = 2; ctx.stroke();
    // Red tip band and rib stitching.
    ctx.fillStyle = '#d1495b';
    ctx.beginPath();
    ctx.moveTo(sgn * (span - 52), -chord * 0.42 - flex * 0.92);
    ctx.quadraticCurveTo(sgn * span, -chord * 0.3 - flex - 15, sgn * span, chord * 0.3 - flex * 0.8 - 15);
    ctx.quadraticCurveTo(sgn * (span - 30), chord * 0.44 - flex * 0.7, sgn * (span - 52), chord * 0.4 - flex * 0.75);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(160,120,70,0.45)'; ctx.lineWidth = 1.6;
    for (const u of [0.24, 0.44, 0.64, 0.82]) {
      ctx.beginPath();
      ctx.moveTo(sgn * span * u, -chord * (0.6 - u * 0.24) - flex * u);
      ctx.lineTo(sgn * span * u, chord * (0.5 - u * 0.1) - flex * u * 0.85);
      ctx.stroke();
    }
    // Post-horn roundel on each wing.
    const rx = sgn * span * 0.52, ry = -flex * 0.5;
    ctx.fillStyle = 'rgba(209,73,91,0.9)';
    ctx.beginPath(); ctx.ellipse(rx, ry, 27, 15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.ellipse(rx, ry, 15, 8.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d1495b';
    ctx.font = '900 15px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('✉', rx, ry + 5);
  }
  // Struts down to the fuselage.
  ctx.strokeStyle = 'rgba(110,76,44,0.9)'; ctx.lineWidth = 4;
  for (const sgn of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sgn * 108, chord * 0.3);
    ctx.lineTo(sgn * 20, 44);
    ctx.moveTo(sgn * 190, chord * 0.28 - flex * 0.6);
    ctx.lineTo(sgn * 22, 40);
    ctx.stroke();
  }
  // Fuselage tapering away to the nose, red cheatline converging.
  const body = ctx.createLinearGradient(0, -30, 0, 66);
  body.addColorStop(0, '#fdf6e3'); body.addColorStop(1, '#e0c79c');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-40, 62);
  ctx.quadraticCurveTo(-50, 4, -22, -38 - pitch * 22);
  ctx.quadraticCurveTo(0, -52 - pitch * 26, 22, -38 - pitch * 22);
  ctx.quadraticCurveTo(50, 4, 40, 62);
  ctx.quadraticCurveTo(0, 78, -40, 62);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(120,84,40,0.5)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#d1495b';
  for (const sgn of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sgn * 38, 56);
    ctx.quadraticCurveTo(sgn * 45, 6, sgn * 20, -34 - pitch * 20);
    ctx.lineTo(sgn * 15, -32 - pitch * 20);
    ctx.quadraticCurveTo(sgn * 36, 8, sgn * 31, 58);
    ctx.closePath(); ctx.fill();
  }
  // Cockpit rim and the pilot: helmet, shoulders, goggle strap.
  ctx.fillStyle = 'rgba(140,200,235,0.5)';
  ctx.beginPath(); ctx.ellipse(0, -34 - pitch * 22, 25, 11, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#5a4632'; // shoulders / flying coat
  ctx.beginPath(); ctx.ellipse(0, 4, 36, 24, 0, Math.PI, 0); ctx.fill();
  ctx.fillRect(-36, 2, 72, 16);
  ctx.fillStyle = '#e8b08a';
  ctx.beginPath(); ctx.arc(0, -20 - pitch * 10, 19, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#7a4a2b'; // leather helmet
  ctx.beginPath(); ctx.arc(0, -22 - pitch * 10, 19.8, Math.PI * 0.92, Math.PI * 2.08); ctx.fill();
  ctx.fillRect(-19.8, -24 - pitch * 10, 39.6, 7);
  ctx.fillStyle = '#22303f'; // goggle strap across the back of the head
  ctx.fillRect(-18.5, -18 - pitch * 10, 37, 5.6);
  // Mail satchel strapped behind the pilot, letters poking out.
  ctx.fillStyle = '#8a5a33';
  ctx.beginPath(); ctx.roundRect(-42, 26, 84, 42, 9); ctx.fill();
  ctx.strokeStyle = 'rgba(70,44,20,0.7)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#fff8e8';
  ctx.save(); ctx.translate(-19, 27); ctx.rotate(-0.16); ctx.fillRect(-16, -13, 32, 19); ctx.restore();
  ctx.save(); ctx.translate(18, 27); ctx.rotate(0.2); ctx.fillRect(-16, -13, 32, 19); ctx.restore();
  ctx.fillStyle = '#6e4525';
  ctx.beginPath(); ctx.roundRect(-42, 26, 84, 15, 7); ctx.fill();
  ctx.fillStyle = '#d1495b';
  ctx.beginPath(); ctx.arc(0, 52, 9, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.font = '900 10px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('✉', 0, 56);
  // Scarf streaming back toward the camera, waving in the slipstream.
  ctx.strokeStyle = '#e4572e'; ctx.lineWidth = 9; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(6, -2);
  ctx.quadraticCurveTo(48 + Math.sin(t * 9) * 8, 30, 62 + Math.sin(t * 9 + 1.4) * 14, 72);
  ctx.stroke();
  ctx.strokeStyle = '#f2824f'; ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-3, -3);
  ctx.quadraticCurveTo(-42 + Math.sin(t * 9 + 2) * 7, 26, -54 + Math.sin(t * 9 + 3.2) * 12, 62);
  ctx.stroke();
  // Tailplane and fin, closest to the camera, below the satchel.
  for (const sgn of [-1, 1]) {
    ctx.fillStyle = '#f4ead2';
    ctx.beginPath();
    ctx.moveTo(sgn * 10, 58);
    ctx.quadraticCurveTo(sgn * 92, 50, sgn * 128, 58);
    ctx.quadraticCurveTo(sgn * 132, 72, sgn * 122, 80);
    ctx.quadraticCurveTo(sgn * 66, 84, sgn * 12, 80);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(120,84,40,0.55)'; ctx.lineWidth = 1.8; ctx.stroke();
    ctx.fillStyle = '#d1495b';
    ctx.beginPath();
    ctx.moveTo(sgn * 104, 62);
    ctx.quadraticCurveTo(sgn * 128, 66, sgn * 122, 88);
    ctx.quadraticCurveTo(sgn * 110, 90, sgn * 102, 89);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#d1495b';
  ctx.beginPath();
  ctx.moveTo(-7, 88);
  ctx.quadraticCurveTo(-9, 40, 0, 30);
  ctx.quadraticCurveTo(9, 40, 7, 88);
  ctx.quadraticCurveTo(0, 94, -7, 88);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath(); ctx.arc(0, 58, 6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.lineCap = 'butt';
}

/** Full chase frame for one flight state. G is the app's game object. */
export function drawChase(ctx, G, t) {
  const { level, flight, particles, ringsTaken } = G;
  const pal = PALETTES[level.palette];
  drawChaseSky(ctx, level, flight, t);
  drawChaseGround(ctx, level, flight, t);
  drawChaseVillage(ctx, level, flight, t);
  drawChaseZones(ctx, level, flight, t);
  drawChaseRings(ctx, level, flight, t, ringsTaken);
  // Streamline motes ahead, riding the total wind field.
  ctx.strokeStyle = pal.night > 0.5 ? 'rgba(180,220,255,0.28)' : 'rgba(255,255,255,0.26)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  for (const m of G.motes) {
    const dz = m.x - flight.x;
    if (dz < -30 || dz > 1500) continue;
    const lat = ((m.y * 37) % 560) - 280;
    const p = chaseProject(flight, m.x, m.y, lat);
    if (p.sx < -30 || p.sx > VIEW_W + 30 || p.sy < -30 || p.sy > VIEW_H + 30) continue;
    const len = clamp(p.scale * 7, 2, 20);
    ctx.moveTo(p.sx, p.sy);
    ctx.lineTo(p.sx - m.vx * len * 0.14, p.sy + m.vy * len * 0.14 + len * 0.3);
  }
  ctx.stroke();
  drawChaseGusts(ctx, G, t);
  // Particles (ring bursts, delivery confetti) in perspective.
  for (const p of particles) {
    const dz = p.x - flight.x;
    if (dz < -60 || dz > 1200) continue;
    const q = chaseProject(flight, p.x, p.y, 0);
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(q.sx, q.sy, clamp(p.r * q.scale * 0.7, 1, 7), 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Ground shadow for height judgement, softening with altitude.
  if (!G.hideGlider) {
    const agl = flight.y - terrainHeight(level, flight.x);
    const pos = gliderScreenPos(flight, t);
    ctx.fillStyle = `rgba(16,26,18,${clamp(0.36 - agl / 1100, 0.04, 0.36)})`;
    ctx.beginPath();
    ctx.ellipse(pos.x + agl * 0.22, 642, clamp(215 - agl * 0.42, 60, 215), 17, 0, 0, Math.PI * 2);
    ctx.fill();
    drawWindSwirl(ctx, G, t, false);
    drawChaseGlider(ctx, G, t);
    drawWindSwirl(ctx, G, t, true);
  }
  // The falling mail parcel under its parachute, once dropped.
  if (G.parcel) {
    const p = chaseProject(flight, G.parcel.x, G.parcel.y, 40);
    const s = clamp(p.scale, 0.3, 2.2);
    ctx.strokeStyle = 'rgba(255,250,235,0.9)'; ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(p.sx - 19 * s, p.sy - 13 * s); ctx.lineTo(p.sx, p.sy + 9 * s);
    ctx.moveTo(p.sx + 19 * s, p.sy - 13 * s); ctx.lineTo(p.sx, p.sy + 9 * s);
    ctx.stroke();
    ctx.fillStyle = '#e4572e';
    ctx.beginPath(); ctx.arc(p.sx, p.sy - 13 * s, 20 * s, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff8e8';
    ctx.fillRect(p.sx - 9 * s, p.sy + 9 * s, 18 * s, 12 * s);
    ctx.strokeStyle = '#d1495b'; ctx.strokeRect(p.sx - 9 * s, p.sy + 9 * s, 18 * s, 12 * s);
  }
  // Gentle vignette so the valley reads as depth, not a flat backdrop.
  const vig = ctx.createRadialGradient(640, 380, 420, 640, 380, 860);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(4,10,20,0.28)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}
