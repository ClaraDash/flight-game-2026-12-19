// Canvas painting for Wind Shepherd: layered parallax ridges, procedural
// terrain with pine forests and a lit village, wind made visible (painted
// gust ribbons, streamlines, thermals, sink, storm rain), golden rings and
// the mail glider itself. Everything is drawn from the level data and the
// flight state — no image assets.
import { PALETTES, terrainHeight, villageX } from './levels.js';
import { clamp, hash2, lerp } from './rng.js';
import { drawSkyLife, drawStamp } from './sky.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const SCALE = 1.28; // pixels per metre

export function makeCamera() { return { x: 90, y: 330 }; }

/** World metres -> screen pixels for the current camera. */
export function project(cam, x, y) {
  return [VIEW_W * 0.38 + (x - cam.x) * SCALE, VIEW_H * 0.54 - (y - cam.y) * SCALE];
}
export function unproject(cam, sx, sy) {
  return [cam.x + (sx - VIEW_W * 0.38) / SCALE, cam.y - (sy - VIEW_H * 0.54) / SCALE];
}

function ridge(ctx, cam, parallax, baseAlt, amp, color, seed) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-4, VIEW_H + 4);
  for (let sx = -4; sx <= VIEW_W + 8; sx += 16) {
    const wx = cam.x * parallax + sx / SCALE;
    const h = baseAlt + amp * (0.55 * Math.sin(wx * 0.004 + seed) + 0.3 * Math.sin(wx * 0.011 + seed * 2.7) + 0.15 * Math.sin(wx * 0.027 + seed * 5.1));
    const sy = VIEW_H * 0.54 - (h - cam.y * (0.35 + parallax * 0.4)) * SCALE;
    ctx.lineTo(sx, sy);
  }
  ctx.lineTo(VIEW_W + 4, VIEW_H + 4);
  ctx.closePath();
  ctx.fill();
}

function drawSky(ctx, level, cam, t) {
  const pal = PALETTES[level.palette];
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  grad.addColorStop(0, pal.sky[0]); grad.addColorStop(0.55, pal.sky[1]); grad.addColorStop(1, pal.sky[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  if (pal.stars > 0) {
    for (let i = 0; i < 150; i++) {
      const sx = (hash2(i, 7, level.seed) * (VIEW_W + 200) - cam.x * 0.04) % (VIEW_W + 40);
      const sy = hash2(i, 13, level.seed) * VIEW_H * 0.55;
      const tw = 0.5 + 0.5 * Math.sin(t * 2 + i * 1.7);
      ctx.fillStyle = `rgba(255,255,240,${(0.25 + 0.65 * tw) * pal.stars})`;
      const r = hash2(i, 21, level.seed) > 0.92 ? 2 : 1.2;
      ctx.fillRect((sx + VIEW_W + 40) % (VIEW_W + 40) - 20, sy, r, r);
    }
  }
  // Sun or moon, fixed in the sky, drifting slowly against the camera.
  const sunX = VIEW_W * 0.78 - (cam.x * 0.015) % 160;
  const sunY = VIEW_H * pal.sunY;
  const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 190);
  glow.addColorStop(0, pal.night > 0.6 ? 'rgba(240,240,220,0.5)' : 'rgba(255,214,150,0.75)');
  glow.addColorStop(1, 'rgba(255,214,150,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 200, sunY - 200, 400, 400);
  ctx.fillStyle = pal.sun;
  ctx.beginPath(); ctx.arc(sunX, sunY, pal.night > 0.6 ? 26 : 34, 0, Math.PI * 2); ctx.fill();
  if (pal.night > 0.6) { // moon craters
    ctx.fillStyle = 'rgba(190,190,175,0.55)';
    for (const [dx, dy, r] of [[-8, -5, 6], [7, 8, 4.5], [10, -9, 3.5]]) {
      ctx.beginPath(); ctx.arc(sunX + dx, sunY + dy, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  ridge(ctx, cam, 0.16, 300, 120, pal.far, level.seed * 0.01);
  ridge(ctx, cam, 0.34, 235, 95, pal.mid, level.seed * 0.023 + 4);
  // Clouds, two parallax layers, drifting with the ambient wind.
  for (let layer = 0; layer < 2; layer++) {
    const par = layer === 0 ? 0.22 : 0.45;
    const n = 9;
    for (let i = 0; i < n; i++) {
      const span = 2600;
      let wx = hash2(i, layer * 31 + 3, level.seed) * span + t * (layer === 0 ? 2.2 : 4.5);
      wx = ((wx - cam.x * par) % span + span) % span - 300;
      const wy = 46 + hash2(i, layer * 17 + 9, level.seed) * (layer === 0 ? 130 : 180);
      const s = (layer === 0 ? 0.5 : 0.82) * (0.8 + hash2(i, 5, level.seed) * 0.55);
      ctx.fillStyle = pal.cloud;
      ctx.globalAlpha = layer === 0 ? 0.4 : 0.62;
      for (const [dx, dy, r] of [[0, 0, 34], [-34, 6, 24], [36, 7, 26], [-12, -12, 24], [18, -10, 22]]) {
        ctx.beginPath();
        ctx.ellipse(wx + dx * s, wy + dy * s, r * s * 1.5, r * s * 0.62, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;
  ridge(ctx, cam, 0.58, 165, 70, pal.near, level.seed * 0.037 + 9);
}

function pine(ctx, sx, sy, h, dark) {
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(sx, sy - h);
  ctx.lineTo(sx - h * 0.3, sy - h * 0.34);
  ctx.lineTo(sx - h * 0.13, sy - h * 0.34);
  ctx.lineTo(sx - h * 0.38, sy);
  ctx.lineTo(sx + h * 0.38, sy);
  ctx.lineTo(sx + h * 0.13, sy - h * 0.34);
  ctx.lineTo(sx + h * 0.3, sy - h * 0.34);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(sx - 1.4, sy - 2, 2.8, 5);
}

function drawVillage(ctx, level, cam, t) {
  const pal = PALETTES[level.palette];
  const vx = villageX(level);
  const gy = level.villageH;
  // Mail-drop beacon: a soft column of light over the green.
  const [bx, by] = project(cam, vx + 110, gy);
  if (bx > -260 && bx < VIEW_W + 260) {
    const beam = ctx.createLinearGradient(0, by - 300, 0, by);
    beam.addColorStop(0, 'rgba(255,220,130,0)');
    beam.addColorStop(1, `rgba(255,220,130,${0.16 + 0.05 * Math.sin(t * 2.4)})`);
    ctx.fillStyle = beam;
    ctx.fillRect(bx - 150, by - 300, 300, 300);
    ctx.strokeStyle = 'rgba(255,224,150,0.75)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([9, 7]);
    ctx.beginPath(); ctx.ellipse(bx, by + 4, 165, 15, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }
  // Houses with lit windows, a church tower, bunting flags on the green.
  const houses = [[-30, 46, 34], [34, 58, 42], [104, 44, 32], [168, 62, 46], [238, 48, 36]];
  for (let i = 0; i < houses.length; i++) {
    const [dx, w, h] = houses[i];
    const [sx, sy] = project(cam, vx + dx, gy);
    if (sx < -120 || sx > VIEW_W + 120) continue;
    ctx.fillStyle = pal.night > 0.4 ? '#4a3a34' : '#8a6a52';
    ctx.fillRect(sx - w / 2, sy - h, w, h);
    ctx.fillStyle = pal.night > 0.4 ? '#33261f' : '#a34a3a';
    ctx.beginPath();
    ctx.moveTo(sx - w / 2 - 6, sy - h); ctx.lineTo(sx, sy - h - h * 0.55); ctx.lineTo(sx + w / 2 + 6, sy - h);
    ctx.closePath(); ctx.fill();
    const lit = pal.night > 0.15 || level.palette === 'dawn' || level.palette === 'dusk';
    for (let wy = 0; wy < 2; wy++) for (let wx = 0; wx < 2; wx++) {
      const flicker = 0.85 + 0.15 * Math.sin(t * 3 + i * 7 + wx * 3 + wy);
      ctx.fillStyle = lit ? `rgba(255,205,110,${flicker})` : 'rgba(200,230,250,0.9)';
      ctx.fillRect(sx - w / 4 + wx * (w / 2.4) - 4, sy - h + 9 + wy * (h / 2.4), 8, 10);
    }
  }
  const [tx, ty] = project(cam, vx + 300, gy);
  if (tx > -80 && tx < VIEW_W + 80) {
    ctx.fillStyle = pal.night > 0.4 ? '#55463e' : '#9a7a5e';
    ctx.fillRect(tx - 13, ty - 96, 26, 96);
    ctx.fillStyle = pal.night > 0.4 ? '#2c211c' : '#7a3b30';
    ctx.beginPath(); ctx.moveTo(tx - 18, ty - 96); ctx.lineTo(tx, ty - 138); ctx.lineTo(tx + 18, ty - 96); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,215,130,0.95)';
    ctx.beginPath(); ctx.arc(tx, ty - 78, 7, 0, Math.PI * 2); ctx.fill();
  }
  // Landing flags along the green.
  for (let i = 0; i < 6; i++) {
    const [sx, sy] = project(cam, vx - 60 + i * 68, gy);
    if (sx < -30 || sx > VIEW_W + 30) continue;
    ctx.strokeStyle = 'rgba(240,240,230,0.9)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx, sy - 26); ctx.stroke();
    ctx.fillStyle = i % 2 ? '#f2f2f2' : '#e4572e';
    const wave = Math.sin(t * 6 + i) * 3;
    ctx.beginPath(); ctx.moveTo(sx, sy - 26); ctx.lineTo(sx + 17, sy - 21 + wave); ctx.lineTo(sx, sy - 15); ctx.closePath(); ctx.fill();
  }
}

function drawTerrain(ctx, level, cam, t) {
  const pal = PALETTES[level.palette];
  const x0 = cam.x - (VIEW_W * 0.38) / SCALE - 60;
  const x1 = cam.x + (VIEW_W * 0.62) / SCALE + 60;
  const pts = [];
  for (let x = x0; x <= x1; x += 7) pts.push([x, terrainHeight(level, x)]);
  const grad = ctx.createLinearGradient(0, VIEW_H * 0.35, 0, VIEW_H);
  grad.addColorStop(0, pal.ground[0]); grad.addColorStop(1, pal.ground[1]);
  ctx.fillStyle = grad;
  ctx.beginPath();
  pts.forEach(([x, y], i) => { const [sx, sy] = project(cam, x, y); i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); });
  ctx.lineTo(VIEW_W + 60, VIEW_H + 60); ctx.lineTo(-60, VIEW_H + 60);
  ctx.closePath(); ctx.fill();
  // Sunlit rim along the surface.
  ctx.strokeStyle = pal.night > 0.5 ? 'rgba(160,200,230,0.5)' : 'rgba(255,246,200,0.65)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  pts.forEach(([x, y], i) => { const [sx, sy] = project(cam, x, y); i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); });
  ctx.stroke();
  // Snow caps and pine forest (deterministic per 24 m cell).
  const vx = villageX(level);
  for (let cell = Math.floor(x0 / 24); cell * 24 < x1; cell++) {
    const x = cell * 24 + hash2(cell, 3, level.seed) * 16;
    const y = terrainHeight(level, x);
    const [sx, sy] = project(cam, x, y);
    if (y > 315) {
      ctx.fillStyle = 'rgba(248,250,255,0.92)';
      ctx.beginPath(); ctx.ellipse(sx, sy + 3, 30, 9, 0, 0, Math.PI * 2); ctx.fill();
    } else if (hash2(cell, 11, level.seed) > 0.42 && Math.abs(x - vx - 110) > 270 && x > 260) {
      const h = 17 + hash2(cell, 17, level.seed) * 15;
      pine(ctx, sx, sy + 2, h, pal.night > 0.4 ? '#14301f' : '#24543a');
    }
  }
  // Launch tower on the cliff.
  const [lx, ly] = project(cam, 90, terrainHeight(level, 90));
  if (lx > -160 && lx < VIEW_W + 160) {
    ctx.strokeStyle = pal.night > 0.4 ? '#3a2c22' : '#6b4a30';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(lx - 34, ly); ctx.lineTo(lx - 8, ly - 118);
    ctx.moveTo(lx + 30, ly); ctx.lineTo(lx - 8, ly - 118);
    ctx.moveTo(lx - 26, ly - 44); ctx.lineTo(lx + 18, ly - 44);
    ctx.moveTo(lx - 18, ly - 82); ctx.lineTo(lx + 6, ly - 82);
    ctx.stroke();
    ctx.fillStyle = pal.night > 0.4 ? '#4a382a' : '#8a623e';
    ctx.fillRect(lx - 44, ly - 128, 84, 10);
    // Windsack showing the ambient wind.
    ctx.strokeStyle = '#e8e4da'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(lx - 40, ly - 128); ctx.lineTo(lx - 40, ly - 162); ctx.stroke();
    const droop = 6 + Math.sin(t * 5) * 3;
    ctx.fillStyle = '#e4572e';
    ctx.beginPath();
    ctx.moveTo(lx - 40, ly - 162); ctx.lineTo(lx - 8, ly - 156 + droop); ctx.lineTo(lx - 40, ly - 148);
    ctx.closePath(); ctx.fill();
  }
  drawVillage(ctx, level, cam, t);
}

function drawZones(ctx, level, cam, t) {
  // Thermals: rising spiral motes and circling birds.
  for (const th of level.thermals) {
    const groundY = terrainHeight(level, th.x);
    const [cx] = project(cam, th.x, groundY);
    if (cx < -260 || cx > VIEW_W + 260) continue;
    for (let i = 0; i < 26; i++) {
      const phase = (t * 0.14 + hash2(i, 3, level.seed)) % 1;
      const y = groundY + 16 + phase * 330;
      const x = th.x + Math.sin(phase * 9 + i) * th.w * 0.55 * (1 - phase * 0.4);
      const [sx, sy] = project(cam, x, y);
      ctx.fillStyle = `rgba(255,236,180,${0.5 * (1 - phase)})`;
      ctx.beginPath(); ctx.arc(sx, sy, 3.2 - phase * 1.6, 0, Math.PI * 2); ctx.fill();
    }
    for (let b = 0; b < 3; b++) {
      const ang = t * 0.55 + b * 2.1;
      const bx = th.x + Math.cos(ang) * th.w * 0.62;
      const by = groundY + 235 + b * 26 + Math.sin(t * 0.8 + b) * 6;
      const [sx, sy] = project(cam, bx, by);
      const flap = Math.sin(t * 7 + b * 2) * 4;
      ctx.strokeStyle = 'rgba(30,34,48,0.85)'; ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(sx - 9, sy + flap); ctx.quadraticCurveTo(sx - 3, sy - 3, sx, sy);
      ctx.quadraticCurveTo(sx + 3, sy - 3, sx + 9, sy + flap);
      ctx.stroke();
    }
  }
  // Sink: cold blue streaks pouring down.
  for (const sk of level.sinks) {
    const [cx] = project(cam, sk.x, 300);
    if (cx < -420 || cx > VIEW_W + 420) continue;
    ctx.strokeStyle = 'rgba(120,180,240,0.4)'; ctx.lineWidth = 2.4;
    for (let i = 0; i < 16; i++) {
      const x = sk.x + (hash2(i, 7, level.seed) - 0.5) * sk.w * 1.7;
      const fall = ((t * 46 + hash2(i, 9, level.seed) * 300) % 320);
      const y = terrainHeight(level, x) + 330 - fall;
      const [sx, sy] = project(cam, x, y);
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx - 3, sy + 26); ctx.stroke();
    }
  }
  // Storm fronts: dark cloud bank, rain, occasional lightning.
  for (const st of level.storms) {
    const [x0] = project(cam, st.x0, 400);
    const [x1] = project(cam, st.x1, 400);
    if (x1 < -80 || x0 > VIEW_W + 80) continue;
    ctx.fillStyle = 'rgba(38,46,64,0.88)';
    for (let x = x0 - 60; x < x1 + 60; x += 54) {
      const bob = Math.sin(t * 0.7 + x * 0.02) * 7;
      ctx.beginPath(); ctx.ellipse(x, 66 + bob, 74, 40, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(x + 30, 96 + bob, 56, 30, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(190,215,245,0.5)'; ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < 90; i++) {
      const rx = x0 + hash2(i, 23, level.seed) * (x1 - x0);
      const ry = ((t * 620 + hash2(i, 29, level.seed) * VIEW_H) % VIEW_H);
      ctx.moveTo(rx, ry); ctx.lineTo(rx - 7, ry + 24);
    }
    ctx.stroke();
    const flashCycle = (t * 0.23 + level.seed * 0.01) % 1;
    if (flashCycle < 0.035) {
      ctx.fillStyle = 'rgba(230,238,255,0.2)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      const lx = x0 + (x1 - x0) * (0.3 + 0.4 * hash2(Math.floor(t * 0.23), 31, level.seed));
      ctx.strokeStyle = 'rgba(255,255,230,0.95)'; ctx.lineWidth = 3;
      ctx.beginPath();
      let px = lx, py = 96;
      ctx.moveTo(px, py);
      for (let seg = 0; seg < 6; seg++) { px += (hash2(seg, Math.floor(t * 4), 5) - 0.5) * 56; py += 52; ctx.lineTo(px, py); }
      ctx.stroke();
    }
  }
}

function drawRings(ctx, level, cam, t, taken) {
  level.rings.forEach((ring, i) => {
    const [sx, sy] = project(cam, ring.x, ring.y);
    if (sx < -90 || sx > VIEW_W + 90) return;
    const r = 30 * SCALE * (1 + 0.03 * Math.sin(t * 3 + i));
    const done = taken[i];
    if (!done) {
      const glow = ctx.createRadialGradient(sx, sy, r * 0.4, sx, sy, r * 1.9);
      glow.addColorStop(0, 'rgba(255,205,90,0.34)'); glow.addColorStop(1, 'rgba(255,205,90,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sx - r * 2, sy - r * 2, r * 4, r * 4);
    }
    ctx.strokeStyle = done ? 'rgba(150,220,170,0.75)' : '#ffc94d';
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = done ? 'rgba(220,255,230,0.8)' : '#fff0c0';
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(sx, sy, r, -0.6 + t * 0.8, 0.7 + t * 0.8); ctx.stroke();
    if (done) {
      ctx.strokeStyle = 'rgba(190,255,210,0.95)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx - 13, sy + 1); ctx.lineTo(sx - 4, sy + 11); ctx.lineTo(sx + 15, sy - 12);
      ctx.stroke(); ctx.lineCap = 'butt';
    } else {
      ctx.fillStyle = 'rgba(255,240,200,0.9)';
      ctx.font = '700 15px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(i + 1), sx, sy - r - 9);
    }
  });
}

/** Painted gusts as glowing ribbons with arrowheads, fading as they age. */
function drawGusts(ctx, cam, gusts, night) {
  ctx.lineCap = 'round';
  for (const g of gusts) {
    const fade = 1 - g.age / g.life;
    if (fade <= 0) continue;
    const [x1, y1] = project(cam, g.x1, g.y1);
    const [x2, y2] = project(cam, g.x2, g.y2);
    const speed = Math.hypot(g.vx, g.vy);
    const hue = night > 0.5 ? '170,225,255' : '255,255,255';
    ctx.strokeStyle = `rgba(${hue},${0.13 * fade})`;
    ctx.lineWidth = 17;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.strokeStyle = `rgba(${hue},${0.55 * fade})`;
    ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    // Arrowhead at the leading end, pointing the way the air moves.
    const ang = Math.atan2(-g.vy, g.vx);
    const ah = 9 + speed * 0.55;
    ctx.fillStyle = `rgba(${hue},${0.8 * fade})`;
    ctx.beginPath();
    ctx.moveTo(x2 + Math.cos(ang) * ah, y2 + Math.sin(ang) * ah);
    ctx.lineTo(x2 + Math.cos(ang + 2.55) * ah * 0.72, y2 + Math.sin(ang + 2.55) * ah * 0.72);
    ctx.lineTo(x2 + Math.cos(ang - 2.55) * ah * 0.72, y2 + Math.sin(ang - 2.55) * ah * 0.72);
    ctx.closePath(); ctx.fill();
  }
  ctx.lineCap = 'butt';
}

/** Streamline motes advected by the total wind field (updated in app). */
function drawMotes(ctx, cam, motes, night) {
  ctx.strokeStyle = night > 0.5 ? 'rgba(180,220,255,0.42)' : 'rgba(255,255,255,0.34)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  for (const m of motes) {
    const [sx, sy] = project(cam, m.x, m.y);
    if (sx < -30 || sx > VIEW_W + 30 || sy < -30 || sy > VIEW_H + 30) continue;
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx - m.vx * 1.05, sy + m.vy * 1.05);
  }
  ctx.stroke();
}

export function drawGlider(ctx, sx, sy, pitch, t, opts = {}) {
  const scale = opts.scale || 1;
  const shake = opts.shake ? (Math.sin(t * 61) * 2.2) : 0;
  ctx.save();
  ctx.translate(sx, sy + shake);
  ctx.rotate(-pitch);
  ctx.scale(scale, scale);
  // Scarf streaming behind the pilot.
  ctx.strokeStyle = '#e4572e'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-1, -13);
  ctx.quadraticCurveTo(-26, -15 + Math.sin(t * 9) * 4, -44, -10 + Math.sin(t * 9 + 1.4) * 7);
  ctx.stroke();
  // Far wing (behind fuselage).
  ctx.fillStyle = '#c8d6e2';
  ctx.beginPath();
  ctx.moveTo(-4, -6); ctx.lineTo(-34, -21); ctx.lineTo(-27, -25); ctx.lineTo(8, -11);
  ctx.closePath(); ctx.fill();
  // Fuselage: cream mail plane body with a red cheatline.
  const body = ctx.createLinearGradient(0, -14, 0, 10);
  body.addColorStop(0, '#fdf6e3'); body.addColorStop(1, '#e8d5ae');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(38, 1);
  ctx.quadraticCurveTo(30, -9, 8, -11);
  ctx.quadraticCurveTo(-24, -12, -38, -5);
  ctx.quadraticCurveTo(-42, 0, -36, 4);
  ctx.quadraticCurveTo(-12, 10, 14, 8);
  ctx.quadraticCurveTo(34, 6, 38, 1);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(120,84,40,0.5)'; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.fillStyle = '#d1495b';
  ctx.beginPath();
  ctx.moveTo(-36, 1); ctx.quadraticCurveTo(0, 6, 36, 2); ctx.lineTo(36, 5);
  ctx.quadraticCurveTo(0, 10, -34, 5); ctx.closePath(); ctx.fill();
  // Tail fin with the post horn mark.
  ctx.fillStyle = '#d1495b';
  ctx.beginPath();
  ctx.moveTo(-38, -4); ctx.lineTo(-47, -22); ctx.lineTo(-35, -23); ctx.lineTo(-27, -7);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath(); ctx.arc(-37, -15, 3.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#c8d6e2';
  ctx.beginPath();
  ctx.moveTo(-36, 3); ctx.lineTo(-50, 10); ctx.lineTo(-44, 13); ctx.lineTo(-28, 7);
  ctx.closePath(); ctx.fill();
  // Main wing over the top, slight flex with lift.
  const flex = clamp((opts.lift || 0) * 0.35, -2, 5);
  const wing = ctx.createLinearGradient(-40, 0, 24, 0);
  wing.addColorStop(0, '#f4ead2'); wing.addColorStop(1, '#fffdf4');
  ctx.fillStyle = wing;
  ctx.beginPath();
  ctx.moveTo(16, -15);
  ctx.quadraticCurveTo(-14, -22 - flex, -48, -29 - flex);
  ctx.lineTo(-44, -33 - flex);
  ctx.quadraticCurveTo(-10, -27 - flex, 19, -20);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(110,76,44,0.85)'; ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(8, -10); ctx.lineTo(2, -19 - flex * 0.5);
  ctx.moveTo(-12, -10); ctx.lineTo(-16, -21 - flex * 0.6);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(120,84,40,0.45)'; ctx.lineWidth = 1.3; ctx.stroke();
  ctx.strokeStyle = 'rgba(160,120,70,0.5)';
  for (const u of [0.25, 0.5, 0.75]) {
    ctx.beginPath();
    ctx.moveTo(lerp(16, -45, u), lerp(-13, -29 - flex, u));
    ctx.lineTo(lerp(18, -42, u), lerp(-17, -31 - flex, u) + 3);
    ctx.stroke();
  }
  // Cockpit, pilot, goggles.
  ctx.fillStyle = 'rgba(140,200,235,0.55)';
  ctx.beginPath(); ctx.ellipse(13, -11, 11, 5.5, -0.12, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#e8b08a';
  ctx.beginPath(); ctx.arc(4, -15, 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#7a4a2b';
  ctx.beginPath(); ctx.arc(4, -17.5, 6.2, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
  ctx.fillStyle = '#22303f';
  ctx.fillRect(5.5, -17, 6.5, 3.4);
  // Mail satchel with letters, slung under the wing.
  ctx.fillStyle = '#8a5a33';
  ctx.beginPath();
  ctx.roundRect(-16, 6, 24, 15, 4); ctx.fill();
  ctx.fillStyle = '#fff8e8';
  ctx.save();
  ctx.translate(-9, 5); ctx.rotate(-0.18); ctx.fillRect(-6, -6, 12, 8); ctx.restore();
  ctx.save();
  ctx.translate(2, 5); ctx.rotate(0.22); ctx.fillRect(-6, -6, 12, 8); ctx.restore();
  ctx.fillStyle = '#d1495b';
  ctx.beginPath(); ctx.arc(-4, 13.5, 3.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** Full world frame for one flight state. G is the app's game object. */
export function drawWorld(ctx, G, t) {
  const { level, cam, flight, gusts, motes, ringsTaken, particles } = G;
  const pal = PALETTES[level.palette];
  drawSky(ctx, level, cam, t);
  drawZones(ctx, level, cam, t);
  drawTerrain(ctx, level, cam, t);
  // The living sky: flocks, balloon, rival glider, windmills, kite and
  // fireflies pass behind the glider but in front of the ridges.
  drawSkyLife(ctx, level, cam, t);
  drawRings(ctx, level, cam, t, ringsTaken);
  drawStamp(ctx, level, cam, t, G.stampTaken);
  drawGusts(ctx, cam, gusts, pal.night);
  drawMotes(ctx, cam, motes, pal.night);
  // Particles (ring bursts, delivery confetti, crash debris).
  for (const p of particles) {
    const [sx, sy] = project(cam, p.x, p.y);
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(sx, sy, p.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // The falling mail parcel under its parachute, once dropped.
  if (G.parcel) {
    const [sx, sy] = project(cam, G.parcel.x, G.parcel.y);
    ctx.strokeStyle = 'rgba(255,250,235,0.9)'; ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(sx - 17, sy - 12); ctx.lineTo(sx, sy + 8);
    ctx.moveTo(sx + 17, sy - 12); ctx.lineTo(sx, sy + 8);
    ctx.stroke();
    ctx.fillStyle = '#e4572e';
    ctx.beginPath(); ctx.arc(sx, sy - 12, 18, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff8e8';
    ctx.fillRect(sx - 8, sy + 8, 16, 11);
    ctx.strokeStyle = '#d1495b'; ctx.strokeRect(sx - 8, sy + 8, 16, 11);
  }
  if (!G.hideGlider) {
    const [gx, gy] = project(cam, flight.x, flight.y);
    // Soft shadow on the ground below, for height judgement.
    const groundY = terrainHeight(level, flight.x);
    const [, shadowY] = project(cam, flight.x, groundY);
    const agl = flight.y - groundY;
    ctx.fillStyle = `rgba(20,30,20,${clamp(0.34 - agl / 900, 0.05, 0.34)})`;
    ctx.beginPath();
    ctx.ellipse(gx + agl * 0.14, shadowY + 4, clamp(46 - agl * 0.06, 16, 46), 7, 0, 0, Math.PI * 2);
    ctx.fill();
    drawGlider(ctx, gx, gy, flight.pitch, t, {
      scale: 1.55, shake: flight.stalled || flight.overspeed, lift: flight.vy,
    });
  }
  if (pal.rain > 0) { // foreground rain veil
    ctx.strokeStyle = 'rgba(200,222,248,0.28)'; ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i < 70; i++) {
      const rx = (hash2(i, 41, level.seed) * VIEW_W + t * -90) % VIEW_W;
      const ry = (hash2(i, 43, level.seed) * VIEW_H + t * 780) % VIEW_H;
      ctx.moveTo((rx + VIEW_W) % VIEW_W, ry); ctx.lineTo((rx + VIEW_W) % VIEW_W - 6, ry + 20);
    }
    ctx.stroke();
  }
}
