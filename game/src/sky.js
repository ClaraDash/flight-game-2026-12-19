// Living sky for Wind Shepherd: the valley is not empty. Bird flocks migrate
// across the routes, a balloon drifts the thermal lanes, a rival mail glider
// works the next valley over, windmills turn on the ridges, chimneys smoke,
// fireflies rise at dusk, the aurora breathes over the night route and a
// child's kite dances over the village green. Everything here is a pure
// function of (level, camera, time) with seeded placement, so the frozen
// screenshot presets render the identical sky on every load — no state, no
// assets, no network. The stamp pickup drawing lives here too: one golden
// postmark per route, worth threading a detour for.
import { PALETTES, terrainHeight, villageX } from './levels.js';
import { clamp, hash2, lerp } from './rng.js';

const VIEW_W = 1280;
const VIEW_H = 720;
const SCALE = 1.28; // pixels per metre, matching render.js

function project(cam, x, y) {
  return [VIEW_W * 0.38 + (x - cam.x) * SCALE, VIEW_H * 0.54 - (y - cam.y) * SCALE];
}

/** One bird: two arcs for wings, flap phase from time and index. */
function drawBird(ctx, sx, sy, size, flap, dark) {
  const lift = Math.sin(flap) * size * 0.55;
  ctx.strokeStyle = dark;
  ctx.lineWidth = Math.max(1.4, size * 0.16);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sx - size, sy + lift);
  ctx.quadraticCurveTo(sx - size * 0.4, sy - size * 0.34, sx, sy);
  ctx.quadraticCurveTo(sx + size * 0.4, sy - size * 0.34, sx + size, sy + lift);
  ctx.stroke();
  ctx.lineCap = 'butt';
}

/**
 * Three migrating flocks in loose V formations. Each flock crosses the whole
 * route on its own period, offset by the route seed, so a flight of a couple
 * of minutes meets at least one of them head-on.
 */
function drawFlocks(ctx, level, cam, t, pal) {
  const dark = pal.night > 0.5 ? 'rgba(16,22,38,0.9)' : 'rgba(38,44,60,0.82)';
  for (let flock = 0; flock < 3; flock++) {
    const period = 95 + flock * 37;
    const phase = ((t / period + hash2(flock, 71, level.seed)) % 1 + 1) % 1;
    const dir = flock === 1 ? -1 : 1; // middle flock flies home the other way
    const span = level.length + 1400;
    const headX = dir > 0 ? -700 + phase * span : level.length + 700 - phase * span;
    const headY = 430 + flock * 74 + Math.sin(t * 0.21 + flock * 2.4) * 26;
    const birds = 5 + flock * 2;
    for (let b = 0; b < birds; b++) {
      const rank = Math.ceil(b / 2);
      const side = b === 0 ? 0 : (b % 2 === 1 ? -1 : 1);
      const bx = headX - dir * rank * 34 + Math.sin(t * 0.9 + b * 1.7) * 3;
      const by = headY + side * rank * 15 + Math.cos(t * 0.8 + b) * 2.5;
      const [sx, sy] = project(cam, bx, by);
      if (sx < -60 || sx > VIEW_W + 60 || sy < -40 || sy > VIEW_H + 40) continue;
      drawBird(ctx, sx, sy, 11 - rank * 0.7, t * 6.4 + b * 0.85 + flock, dark);
    }
  }
}

/** A striped hot-air balloon working the same air, burner glowing at dusk. */
function drawBalloon(ctx, level, cam, t, pal) {
  const drift = ((t * 3.1 + level.seed * 37) % (level.length + 1600)) - 800;
  const bx = drift;
  const by = 470 + Math.sin(t * 0.13 + level.seed) * 42;
  const [sx, sy] = project(cam, bx, by);
  if (sx < -140 || sx > VIEW_W + 140) return;
  const R = 44;
  const stripes = ['#d1495b', '#f4ead2', '#2e7d9b', '#f4ead2', '#e8a13c', '#f4ead2'];
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(sx, sy, R * 0.86, R, 0, 0, Math.PI * 2);
  ctx.clip();
  stripes.forEach((color, i) => {
    ctx.fillStyle = color;
    const w = (R * 1.72) / stripes.length;
    ctx.fillRect(sx - R * 0.86 + i * w, sy - R, w + 1, R * 2);
  });
  const shade = ctx.createLinearGradient(sx - R, 0, sx + R, 0);
  shade.addColorStop(0, 'rgba(20,16,40,0.34)');
  shade.addColorStop(0.45, 'rgba(20,16,40,0)');
  shade.addColorStop(1, 'rgba(20,16,40,0.22)');
  ctx.fillStyle = shade;
  ctx.fillRect(sx - R, sy - R, R * 2, R * 2);
  ctx.restore();
  ctx.strokeStyle = 'rgba(70,44,28,0.75)';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.ellipse(sx, sy, R * 0.86, R, 0, 0, Math.PI * 2); ctx.stroke();
  // Rigging and basket.
  ctx.strokeStyle = 'rgba(60,40,26,0.85)';
  ctx.beginPath();
  ctx.moveTo(sx - 16, sy + R * 0.82); ctx.lineTo(sx - 10, sy + R + 22);
  ctx.moveTo(sx + 16, sy + R * 0.82); ctx.lineTo(sx + 10, sy + R + 22);
  ctx.stroke();
  if (pal.night > 0.2) { // burner flame, lit against the dark
    const flicker = 0.75 + 0.25 * Math.sin(t * 23);
    const flame = ctx.createRadialGradient(sx, sy + R + 12, 1, sx, sy + R + 12, 17 * flicker);
    flame.addColorStop(0, 'rgba(255,196,90,0.95)');
    flame.addColorStop(1, 'rgba(255,140,40,0)');
    ctx.fillStyle = flame;
    ctx.fillRect(sx - 20, sy + R - 8, 40, 40);
  }
  ctx.fillStyle = '#7a5230';
  ctx.beginPath(); ctx.roundRect(sx - 11, sy + R + 20, 22, 15, 3); ctx.fill();
  ctx.fillStyle = '#5d3d22';
  ctx.fillRect(sx - 11, sy + R + 25, 22, 2.4);
}

/**
 * The rival: another mail glider on the next valley's route, seen small and
 * far off, riding a painted ribbon of its own. Pure silhouette with a red
 * scarf — the valley has two shepherds, and only one of them is you.
 */
function drawRival(ctx, level, cam, t, pal) {
  const period = 130;
  const phase = ((t / period + hash2(9, 97, level.seed)) % 1 + 1) % 1;
  const wx = -500 + phase * (level.length + 1000);
  const wy = 520 + Math.sin(t * 0.3 + 2) * 34 + Math.sin(wx * 0.004) * 22;
  // Parallax: the rival flies a farther valley, so it lags the camera.
  const sx = VIEW_W * 0.38 + (wx - cam.x * 0.82) * SCALE * 0.62;
  const sy = VIEW_H * 0.54 - (wy - cam.y * 0.9) * SCALE * 0.62;
  if (sx < -90 || sx > VIEW_W + 90 || sy < 30 || sy > VIEW_H - 60) return;
  const pitch = Math.cos(t * 0.3 + 2) * 0.14;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(-pitch);
  ctx.scale(0.62, 0.62);
  ctx.globalAlpha = 0.78;
  // Its painted ribbon, trailing behind and below.
  ctx.strokeStyle = pal.night > 0.5 ? 'rgba(170,225,255,0.5)' : 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-118, 34);
  ctx.quadraticCurveTo(-70, 22 + Math.sin(t * 2.2) * 5, -26, 9);
  ctx.stroke();
  ctx.lineCap = 'butt';
  const ink = pal.night > 0.5 ? '#0e1830' : '#33455e';
  ctx.fillStyle = ink;
  ctx.beginPath(); // fuselage
  ctx.moveTo(34, 0); ctx.quadraticCurveTo(8, -8, -30, -4);
  ctx.quadraticCurveTo(-36, 0, -28, 4); ctx.quadraticCurveTo(6, 8, 34, 0);
  ctx.closePath(); ctx.fill();
  ctx.beginPath(); // wing
  ctx.moveTo(12, -12); ctx.quadraticCurveTo(-16, -19, -44, -25);
  ctx.lineTo(-40, -29); ctx.quadraticCurveTo(-8, -23, 15, -17);
  ctx.closePath(); ctx.fill();
  ctx.beginPath(); // tail fin
  ctx.moveTo(-30, -3); ctx.lineTo(-39, -19); ctx.lineTo(-28, -19); ctx.lineTo(-21, -5);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#e4572e'; // the scarf gives it away
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.quadraticCurveTo(-20, -13 + Math.sin(t * 8) * 3, -36, -8 + Math.sin(t * 8 + 1) * 5);
  ctx.stroke();
  ctx.restore();
  ctx.globalAlpha = 1;
}

/** Windmills on the high cells, sails turning with the ambient wind. */
function drawWindmills(ctx, level, cam, t, pal) {
  const x0 = cam.x - 900;
  const x1 = cam.x + 1100;
  for (let cell = Math.floor(x0 / 620); cell * 620 < x1; cell++) {
    if (hash2(cell, 53, level.seed) < 0.45) continue;
    const x = cell * 620 + 180 + hash2(cell, 59, level.seed) * 260;
    if (x < 420 || Math.abs(x - villageX(level) - 110) < 420) continue;
    const groundY = terrainHeight(level, x);
    if (groundY < 150) continue; // mills belong on the ridges
    const [sx, sy] = project(cam, x, groundY);
    if (sx < -80 || sx > VIEW_W + 80) continue;
    const towerH = 62;
    ctx.fillStyle = pal.night > 0.4 ? '#3d322a' : '#e6dbc4';
    ctx.beginPath();
    ctx.moveTo(sx - 13, sy); ctx.lineTo(sx - 7, sy - towerH);
    ctx.lineTo(sx + 7, sy - towerH); ctx.lineTo(sx + 13, sy);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = pal.night > 0.4 ? '#2a2019' : '#8a5a3a';
    ctx.beginPath();
    ctx.moveTo(sx - 10, sy - towerH); ctx.lineTo(sx, sy - towerH - 15); ctx.lineTo(sx + 10, sy - towerH);
    ctx.closePath(); ctx.fill();
    const hubY = sy - towerH - 4;
    const spin = t * (0.55 + level.headwind * 0.16) + cell;
    ctx.strokeStyle = pal.night > 0.4 ? 'rgba(220,210,190,0.75)' : 'rgba(250,246,232,0.95)';
    ctx.lineWidth = 4.6;
    ctx.lineCap = 'round';
    for (let blade = 0; blade < 4; blade++) {
      const a = spin + blade * Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(sx, hubY);
      ctx.lineTo(sx + Math.cos(a) * 34, hubY + Math.sin(a) * 34);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
    ctx.fillStyle = '#5d3d22';
    ctx.beginPath(); ctx.arc(sx, hubY, 4, 0, Math.PI * 2); ctx.fill();
    if (pal.night > 0.3) { // one lit window in the tower
      ctx.fillStyle = 'rgba(255,205,110,0.95)';
      ctx.fillRect(sx - 3.5, sy - towerH + 16, 7, 9);
    }
  }
}

/** Chimney smoke curling from the village houses, bent by the headwind. */
function drawChimneySmoke(ctx, level, cam, t, pal) {
  const vx = villageX(level);
  const gy = level.villageH;
  const roofs = [[-30, 46, 34], [34, 58, 42], [104, 44, 32], [168, 62, 46], [238, 48, 36]];
  for (let i = 0; i < roofs.length; i++) {
    const [dx, w, h] = roofs[i];
    const [sx, sy] = project(cam, vx + dx + w * 0.28, gy - h - h * 0.4);
    if (sx < -90 || sx > VIEW_W + 90) continue;
    for (let puff = 0; puff < 7; puff++) {
      const phase = ((t * 0.16 + puff / 7 + hash2(i, 61, level.seed)) % 1 + 1) % 1;
      const px = sx + phase * (26 - level.headwind * 22) + Math.sin(phase * 7 + i) * 5;
      const py = sy - phase * 74;
      const r = 4 + phase * 13;
      ctx.fillStyle = pal.night > 0.4
        ? `rgba(190,200,220,${0.3 * (1 - phase)})`
        : `rgba(252,250,246,${0.42 * (1 - phase)})`;
      ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
    }
  }
}

/** A child's kite over the village green, tail bows dancing. */
function drawKite(ctx, level, cam, t, pal) {
  const vx = villageX(level);
  const anchorX = vx + 196;
  const anchorY = level.villageH;
  const sway = Math.sin(t * 0.7) * 26 + Math.sin(t * 1.7) * 7;
  const kiteX = anchorX + 34 + sway - level.headwind * 16;
  const kiteY = anchorY + 128 + Math.cos(t * 0.55) * 13;
  const [ax, ay] = project(cam, anchorX, anchorY);
  const [kx, ky] = project(cam, kiteX, kiteY);
  if (kx < -70 || kx > VIEW_W + 70) return;
  ctx.strokeStyle = 'rgba(245,242,232,0.65)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(ax, ay - 4);
  ctx.quadraticCurveTo((ax + kx) / 2 + 16, (ay + ky) / 2 + 26, kx, ky + 16);
  ctx.stroke();
  ctx.save();
  ctx.translate(kx, ky);
  ctx.rotate(Math.sin(t * 1.3) * 0.24 - 0.1);
  ctx.fillStyle = '#d1495b';
  ctx.beginPath();
  ctx.moveTo(0, -21); ctx.lineTo(15, 0); ctx.lineTo(0, 24); ctx.lineTo(-15, 0);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f4ead2';
  ctx.beginPath();
  ctx.moveTo(0, -21); ctx.lineTo(15, 0); ctx.lineTo(0, 0);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(90,40,30,0.6)';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(0, -21); ctx.lineTo(0, 24); ctx.moveTo(-15, 0); ctx.lineTo(15, 0); ctx.stroke();
  ctx.restore();
  // Tail with bows, trailing downwind.
  ctx.strokeStyle = 'rgba(245,242,232,0.7)';
  ctx.beginPath();
  ctx.moveTo(kx, ky + 24);
  for (let seg = 1; seg <= 5; seg++) {
    const tx = kx + Math.sin(t * 2.4 + seg * 1.1) * 7 - seg * 3;
    const ty = ky + 24 + seg * 15;
    ctx.lineTo(tx, ty);
    ctx.fillStyle = seg % 2 ? '#2e7d9b' : '#e8a13c';
    ctx.beginPath();
    ctx.moveTo(tx - 6, ty); ctx.lineTo(tx + 6, ty); ctx.lineTo(tx, ty + 6);
    ctx.closePath(); ctx.fill();
  }
  ctx.stroke();
}

/** Fireflies over the fields at dusk and night; pollen motes by day. */
function drawFieldSparkles(ctx, level, cam, t, pal) {
  const dusk = pal.night > 0.18;
  const count = dusk ? 46 : 30;
  for (let i = 0; i < count; i++) {
    const wx = cam.x - 640 + hash2(i, 83, level.seed) * 1500
      + Math.sin(t * 0.24 + i * 1.93) * 34;
    const groundY = terrainHeight(level, wx);
    const wy = groundY + 9 + hash2(i, 89, level.seed) * 66
      + Math.sin(t * 0.8 + i * 2.7) * 6;
    const [sx, sy] = project(cam, wx, wy);
    if (sx < -20 || sx > VIEW_W + 20 || sy < 0 || sy > VIEW_H) continue;
    const pulse = 0.5 + 0.5 * Math.sin(t * (dusk ? 1.9 : 1.1) + i * 2.39);
    if (dusk) {
      const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, 9);
      glow.addColorStop(0, `rgba(255,236,150,${0.75 * pulse * pal.night + 0.12})`);
      glow.addColorStop(1, 'rgba(255,236,150,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sx - 9, sy - 9, 18, 18);
    } else {
      ctx.fillStyle = `rgba(255,252,230,${0.24 + 0.3 * pulse})`;
      ctx.beginPath(); ctx.arc(sx, sy, 1.7, 0, Math.PI * 2); ctx.fill();
    }
  }
}

/** Aurora ribbons over the night route; shooting stars while they last. */
function drawNightSky(ctx, level, cam, t, pal) {
  if (pal.night < 0.7) return;
  for (let band = 0; band < 3; band++) {
    ctx.beginPath();
    for (let sx = -20; sx <= VIEW_W + 20; sx += 26) {
      const wave = Math.sin(sx * 0.0042 + t * 0.24 + band * 1.6) * 30
        + Math.sin(sx * 0.011 - t * 0.13 + band) * 13;
      const sy = 58 + band * 34 + wave - cam.x * 0.004 % 24;
      if (sx === -20) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    }
    const grad = ctx.createLinearGradient(0, 20, 0, 230);
    const hue = band === 1 ? '120,230,255' : '110,255,190';
    grad.addColorStop(0, `rgba(${hue},${0.2 - band * 0.045})`);
    grad.addColorStop(1, `rgba(${hue},0)`);
    ctx.strokeStyle = grad;
    ctx.lineWidth = 30 - band * 6;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.lineCap = 'butt';
  }
  // A shooting star every ~11 seconds, seeded so screenshots agree.
  const cycle = Math.floor(t / 11);
  const within = (t % 11) / 11;
  if (within < 0.045 && hash2(cycle, 101, level.seed) > 0.3) {
    const p = within / 0.045;
    const startX = 180 + hash2(cycle, 103, level.seed) * 820;
    const startY = 44 + hash2(cycle, 107, level.seed) * 130;
    const hx = startX + p * 190;
    const hy = startY + p * 84;
    const trail = ctx.createLinearGradient(hx - 120, hy - 53, hx, hy);
    trail.addColorStop(0, 'rgba(255,255,255,0)');
    trail.addColorStop(1, 'rgba(255,255,255,0.95)');
    ctx.strokeStyle = trail;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(hx - 120, hy - 53); ctx.lineTo(hx, hy); ctx.stroke();
    ctx.lineCap = 'butt';
  }
}

/** A faint rainbow standing over the storm valley's far end. */
function drawRainbow(ctx, level, cam, pal) {
  if (pal.rain <= 0) return;
  const cx = VIEW_W * 0.86 - (cam.x * 0.05) % 220;
  const cy = VIEW_H * 0.86;
  const bands = ['rgba(255,110,90,', 'rgba(255,180,90,', 'rgba(255,235,140,',
    'rgba(150,230,160,', 'rgba(120,190,255,', 'rgba(180,150,255,'];
  bands.forEach((color, i) => {
    ctx.strokeStyle = `${color}0.16)`;
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.arc(cx, cy, 330 - i * 14, Math.PI * 1.04, Math.PI * 1.72);
    ctx.stroke();
  });
}

/**
 * The golden postmark: one per route, tucked off the racing line. Thread it
 * for +400 and a stamp in the logbook. Drawn as a perforated stamp with a
 * glider silhouette, slowly turning so it catches the eye like the rings do.
 */
export function drawStamp(ctx, level, cam, t, taken) {
  if (!level.stamp || taken) return;
  const [sx, sy] = project(cam, level.stamp.x, level.stamp.y);
  if (sx < -80 || sx > VIEW_W + 80) return;
  const bob = Math.sin(t * 1.8) * 4;
  const glow = ctx.createRadialGradient(sx, sy + bob, 4, sx, sy + bob, 62);
  glow.addColorStop(0, 'rgba(255,214,110,0.5)');
  glow.addColorStop(1, 'rgba(255,214,110,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sx - 64, sy + bob - 64, 128, 128);
  ctx.save();
  ctx.translate(sx, sy + bob);
  ctx.rotate(Math.sin(t * 0.9) * 0.13);
  // Perforated edge: white stamp paper with punched holes.
  ctx.fillStyle = '#fdf6e3';
  ctx.beginPath(); ctx.roundRect(-27, -21, 54, 42, 3); ctx.fill();
  ctx.fillStyle = 'rgba(90,70,40,0.55)';
  for (let px = -24; px <= 24; px += 8) {
    ctx.beginPath(); ctx.arc(px, -21, 2.1, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(px, 21, 2.1, 0, Math.PI * 2); ctx.fill();
  }
  for (let py = -14; py <= 14; py += 8) {
    ctx.beginPath(); ctx.arc(-27, py, 2.1, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(27, py, 2.1, 0, Math.PI * 2); ctx.fill();
  }
  // Inner frame and sky.
  const inner = ctx.createLinearGradient(0, -16, 0, 16);
  inner.addColorStop(0, '#7ec3ee'); inner.addColorStop(1, '#dff3ff');
  ctx.fillStyle = inner;
  ctx.fillRect(-21, -15, 42, 30);
  ctx.strokeStyle = '#b98a3c';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(-21, -15, 42, 30);
  // Tiny glider silhouette across the stamp.
  ctx.fillStyle = '#33455e';
  ctx.beginPath();
  ctx.moveTo(15, 1); ctx.quadraticCurveTo(2, -4, -14, -2);
  ctx.quadraticCurveTo(-17, 0, -13, 2); ctx.quadraticCurveTo(2, 5, 15, 1);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(5, -6); ctx.quadraticCurveTo(-7, -10, -19, -13);
  ctx.lineTo(-17, -15); ctx.quadraticCurveTo(-4, -12, 6, -9);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#e4572e';
  ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.moveTo(-1, -5); ctx.quadraticCurveTo(-9, -6, -16, -3); ctx.stroke();
  // Postmark cancellation rings, the way real mail gets marked.
  ctx.strokeStyle = 'rgba(60,60,80,0.5)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(11, -6, 9, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(11, -6, 6, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = 'rgba(255,240,200,0.95)';
  ctx.font = '800 13px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('POSTMARK +400', sx, sy + bob - 34);
}

/**
 * Draw every living-sky layer for one frame. Called from render.drawWorld
 * between the terrain and the rings, so birds and balloons pass behind the
 * glider but in front of the ridges.
 */
export function drawSkyLife(ctx, level, cam, t) {
  const pal = PALETTES[level.palette];
  drawRainbow(ctx, level, cam, pal);
  drawNightSky(ctx, level, cam, t, pal);
  drawBalloon(ctx, level, cam, t, pal);
  drawRival(ctx, level, cam, t, pal);
  drawFlocks(ctx, level, cam, t, pal);
  drawWindmills(ctx, level, cam, t, pal);
  drawChimneySmoke(ctx, level, cam, t, pal);
  drawKite(ctx, level, cam, t, pal);
  drawFieldSparkles(ctx, level, cam, t, pal);
}

/** Names of the sky-life systems, for the logbook and the dossier outline. */
export const SKY_LIFE_SYSTEMS = [
  'migrating bird flocks', 'hot-air balloon', 'rival mail glider',
  'ridge windmills', 'chimney smoke', 'village kite', 'fireflies and pollen',
  'aurora and shooting stars', 'storm rainbow', 'golden postmark stamps',
];

export { lerp as skyLerp, clamp as skyClamp };
