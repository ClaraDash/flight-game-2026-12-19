// Wind Shepherd （驭风信使） — "You don't fly the plane. You fly the wind."
// The mail glider has no engine and no controls the player can touch. Drag
// to paint gusts of wind into the sky; the glider rides the air you make.
// Thread the golden rings, skim the village green low to drop the mail,
// and mind your breath — painting wind spends it, gliding restores it.
import { LEVELS, PALETTES, terrainHeight, villageX } from './levels.js';
import { ageGusts, energyHeight, flightScore, glideRatio, mailDrop, makeGust, newFlight, stampHit, starRating, stepGlider, touchdown, totalWind } from './physics.js';
import { drawGlider, drawWorld, makeCamera, project, unproject, VIEW_H, VIEW_W } from './render.js';
import { clamp, makeRng } from './rng.js';
import { initSound, isMuted, setWindSound, sfx, toggleMute } from './sound.js';
import { runSelfTests } from './selftest.js';
import { drawAchievementToast, drawLogbook, loadLog, recordFlight, shepherdRank } from './logbook.js';
import { drawBriefing } from './briefing.js';
import { DEFAULT_VIEW, chaseGustVelocity, drawChase, nextView } from './chase.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const TEST = params.get('test');

const FONT = '"Segoe UI", system-ui, "Noto Sans CJK SC", sans-serif';
const G = {
  screen: 'title', // title | routes | play | end
  overlay: null,   // null | help | pause
  level: LEVELS[0],
  cam: makeCamera(),
  flight: newFlight(LEVELS[0]),
  gusts: [], motes: [], particles: [], ringsTaken: [],
  parcel: null, hideGlider: false,
  breath: 100, breathUsed: 0, breathLock: false,
  rings: 0, stampTaken: false, time: 0, score: 0, result: null, endTimer: 0, stats: null,
  log: loadLog(), toasts: [], toastAge: 99, birdT: 6,
  painting: false, lastPointer: null, keys: new Set(), keyGustTimer: 0,
  warning: '', warningT: 0, hint: '', frozen: false, frozenT: 0,
  stars: loadStars(), buttons: [], hover: null, stallBeep: 0, thunderT: 0,
  titleT: 0,
  view: DEFAULT_VIEW, // 'chase' (behind the glider) | 'side' — C toggles
};

function loadStars() {
  try { return JSON.parse(localStorage.getItem('wind-shepherd-stars') || '{}'); } catch { return {}; }
}
function saveStars() {
  try { localStorage.setItem('wind-shepherd-stars', JSON.stringify(G.stars)); } catch { /* private mode */ }
}

function startRoute(level, skipBriefing = false) {
  G.level = level;
  G.flight = newFlight(level);
  G.cam = { x: G.flight.x + 60, y: G.flight.y - 30 };
  G.gusts = []; G.particles = []; G.parcel = null; G.hideGlider = false;
  G.ringsTaken = level.rings.map(() => false);
  G.breath = 100; G.breathUsed = 0; G.breathLock = false;
  G.rings = 0; G.stampTaken = false; G.time = 0; G.score = 0; G.result = null; G.endTimer = 0; G.stats = null;
  // A shepherd reads the sky first: the briefing board before every launch,
  // except restarts and screenshot presets, which go straight to the air.
  G.screen = (skipBriefing || SHOT) ? 'play' : 'briefing';
  G.overlay = null; G.warning = ''; G.hint = level.hint;
  seedMotes(level.seed);
}

function seedMotes(seed) {
  const rng = makeRng(seed * 7919 + 13);
  G.motes = Array.from({ length: 140 }, () => ({
    x: G.cam.x + (rng() - 0.4) * 1100,
    y: 60 + rng() * 480,
    vx: 0, vy: 0, life: rng() * 6,
  }));
}

function burst(x, y, color, n = 22, speed = 26) {
  const rng = makeRng((x * 31 + y * 17 + G.time * 997) | 0);
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, v = speed * (0.3 + rng());
    G.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 8,
      r: 2 + rng() * 3, color, life: 0.9 + rng() * 0.7, maxLife: 1.6,
    });
  }
}

function finishFlight(result) {
  if (G.result) return;
  G.result = result;
  G.endTimer = result === 'delivered' ? 1.7 : 1.25;
  const f = G.flight;
  const softness = clamp(1 - Math.abs(f.vy) / 8, 0, 1);
  G.stats = {
    delivered: result === 'delivered',
    rings: G.rings, stamp: G.stampTaken, time: G.time,
    breathUsed: Math.round(G.breathUsed), softness,
  };
  G.stats.score = flightScore(G.level, G.stats);
  G.stats.stars = starRating(G.level, G.stats);
  // Write the flight into the logbook; fresh achievements queue as toasts.
  G.log.totalStars = Object.values(G.stars).reduce((a, b) => a + b, 0)
    + Math.max(0, G.stats.stars - (G.stars[G.level.id] || 0));
  const unlocked = recordFlight(G.log, {
    levelId: G.level.id, result, delivered: result === 'delivered',
    rings: G.rings, ringsTotal: G.level.rings.length, stamp: G.stampTaken,
    stars: G.stats.stars, scoreTotal: G.stats.score.total,
    breathUsed: G.stats.breathUsed, breathPar: G.level.breathPar, softness,
  });
  if (unlocked.length) {
    G.toasts.push(...unlocked);
    G.toastAge = 0;
    sfx.achievement();
  }
  if (result === 'delivered') {
    G.parcel = { x: f.x, y: f.y - 12, vx: f.vx * 0.55, vy: -2 };
    burst(f.x, f.y, '#ffd76a', 30, 30);
    sfx.deliver();
    const prev = G.stars[G.level.id] || 0;
    if (G.stats.stars > prev) { G.stars[G.level.id] = G.stats.stars; saveStars(); }
  } else if (result === 'crashed') {
    burst(f.x, f.y, '#c96a4a', 36, 34);
    burst(f.x, f.y, '#8a8f96', 24, 20);
    sfx.crash();
  } else {
    sfx.thud();
  }
}

function updatePlay(dt, t) {
  const level = G.level, f = G.flight;
  if (G.overlay) return;
  G.time += dt;
  const px = f.x, py = f.y;
  // Keyboard wind: arrows / WASD blow air around the glider.
  G.keyGustTimer -= dt;
  const blow = (dx, dy, ox, oy) => {
    if (G.breathLock || G.breath <= 0) return;
    G.gusts.push(makeGust(f.x + ox - dy * 46, f.y + oy - dx * 10, f.x + ox + dy * 46, f.y + oy + dx * 10, dx, dy));
    spendBreath(2.3);
  };
  if (G.keyGustTimer <= 0 && !G.result) {
    let blew = false;
    if (G.keys.has('ArrowUp') || G.keys.has('KeyW')) { blow(2, 11.5, 0, -46); blew = true; }
    if (G.keys.has('ArrowRight') || G.keys.has('KeyD')) { blow(13.5, 1.5, -52, -4); blew = true; }
    if (G.keys.has('ArrowDown') || G.keys.has('KeyS')) { blow(4, -9, 6, 50); blew = true; }
    if (G.keys.has('ArrowLeft') || G.keys.has('KeyA')) { blow(-9, 1, 62, 16); blew = true; }
    if (blew) { G.keyGustTimer = 0.13; sfx.gust(); }
  }
  // Breath: painting spends it, gliding restores it.
  if (!G.painting) G.breath = Math.min(100, G.breath + 17 * dt);
  if (G.breathLock && G.breath > 16) G.breathLock = false;
  G.gusts = ageGusts(G.gusts, dt);
  stepGlider(level, G.gusts, f, dt);
  if (f.y > 860) { f.vy -= 26 * dt; setWarning('THIN AIR — COME DOWN'); }
  // Rings.
  level.rings.forEach((ring, i) => {
    if (G.ringsTaken[i]) return;
    const dx = f.x - px, dy = f.y - py;
    const len2 = dx * dx + dy * dy || 1;
    const u = clamp(((ring.x - px) * dx + (ring.y - py) * dy) / len2, 0, 1);
    if (Math.hypot(ring.x - (px + u * dx), ring.y - (py + u * dy)) < 31) {
      G.ringsTaken[i] = true; G.rings++;
      burst(ring.x, ring.y, '#ffd76a', 26, 30);
      sfx.ring(G.rings);
      setWarning(`RING ${G.rings}/${level.rings.length}  +250`, 1.1);
    }
  });
  // The golden postmark: one per route, off the racing line, +400.
  if (!G.stampTaken && !G.result && stampHit(level, px, py, f.x, f.y)) {
    G.stampTaken = true;
    burst(level.stamp.x, level.stamp.y, '#ffe9a8', 34, 34);
    burst(level.stamp.x, level.stamp.y, '#d1495b', 16, 22);
    sfx.stamp();
    setWarning('▣ POSTMARK COLLECTED  +400', 1.6);
  }
  // Distant birdsong on the calm routes, now and then.
  if (!level.storms.length && PALETTES[level.palette].night < 0.5 && !G.result) {
    G.birdT -= dt;
    if (G.birdT <= 0) { sfx.birdsong(); G.birdT = 7 + Math.random() * 9; }
  }
  // Delivery and endings.
  if (!G.result) {
    const drop = mailDrop(level, f);
    if (drop === 'delivered') finishFlight('delivered');
    else {
      if (drop === 'toohigh') setWarning('TOO HIGH — PAINT THE WIND DOWN', 0.4);
      if (drop === 'toofast') setWarning('TOO FAST FOR THE DROP', 0.4);
      const touch = touchdown(level, f);
      if (touch) finishFlight(touch);
      else if (f.x > level.length + 430 || f.x < -280) finishFlight('lost');
    }
  } else {
    G.endTimer -= dt;
    if (G.parcel) {
      G.parcel.vy = Math.max(G.parcel.vy - 12 * dt, -7);
      G.parcel.x += G.parcel.vx * dt; G.parcel.y += G.parcel.vy * dt;
      const ground = terrainHeight(level, G.parcel.x);
      if (G.parcel.y < ground + 12) { G.parcel.y = ground + 12; G.parcel.vx = 0; G.parcel.vy = 0; }
    }
    if (G.result === 'crashed' || G.result === 'forced') {
      f.vx *= Math.max(0, 1 - 3.2 * dt); f.vy = 0;
      f.y = terrainHeight(level, f.x) + 3;
      f.pitch += ((G.result === 'crashed' ? -0.42 : 0) - f.pitch) * Math.min(1, dt * 4);
    }
    if (G.endTimer <= 0) { G.screen = 'end'; }
  }
  // Warnings.
  if (f.stalled && !G.result) {
    setWarning('STALL — PAINT A TAILWIND OR DIVE', 0.35);
    G.stallBeep -= dt;
    if (G.stallBeep <= 0) { sfx.stall(); G.stallBeep = 0.55; }
  } else if (f.overspeed && !G.result) setWarning('OVERSPEED — THE WING IS STRAINING', 0.35);
  G.warningT -= dt;
  // Camera follows with lookahead, keeping the ground in frame.
  const targetX = f.x + f.vx * 2.6;
  const targetY = clamp(f.y - 26, 235, 540);
  G.cam.x += (targetX - G.cam.x) * Math.min(1, dt * 2.4);
  G.cam.y += (targetY - G.cam.y) * Math.min(1, dt * 2.0);
  // Motes ride the total wind field so the air itself is visible.
  for (const m of G.motes) {
    const w = totalWind(level, G.gusts, m.x, m.y, t);
    m.vx += ((w.x + 3.2) - m.vx) * Math.min(1, dt * 2.2);
    m.vy += (w.y - m.vy) * Math.min(1, dt * 2.2);
    m.x += m.vx * dt; m.y += m.vy * dt; m.life -= dt;
    if (m.life < 0 || Math.abs(m.x - G.cam.x) > 720 || m.y < terrainHeight(level, m.x) + 4 || m.y > 760) {
      const rng = Math.random;
      m.x = G.cam.x - 520 + rng() * 1150;
      m.y = clamp(G.cam.y + (rng() - 0.45) * 520, 70, 720);
      m.life = 4 + rng() * 5;
    }
  }
  for (const p of G.particles) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= 17 * dt; p.life -= dt;
  }
  G.particles = G.particles.filter((p) => p.life > 0);
  G.score = G.rings * 250 + (G.stampTaken ? 400 : 0);
  setWindSound(f.airspeed, G.painting);
  // Storm thunder, distant and occasional.
  if (level.storms.length && !G.result) {
    G.thunderT -= dt;
    if (G.thunderT <= 0) { sfx.thunder(); G.thunderT = 4 + Math.random() * 6; }
  }
}

function spendBreath(amount) {
  G.breath -= amount;
  G.breathUsed += amount;
  if (G.breath <= 0) { G.breath = 0; G.breathLock = true; }
}

function setWarning(text, hold = 0.3) {
  if (G.warningT <= 0 || hold > 0.5) { G.warning = text; G.warningT = hold; }
}

function toggleView() {
  G.view = nextView(G.view);
  setWarning(G.view === 'chase' ? '🎥 CHASE CAM — C FOR SIDE VIEW' : '🎥 SIDE VIEW — C FOR CHASE CAM', 1.4);
}

/** Play/end scene in the chosen camera; menus keep the side composition. */
function drawScene(t) {
  if (G.view === 'chase') drawChase(ctx, G, t);
  else drawWorld(ctx, G, t);
}

// ---------- painting input ----------
function pointerPos(e) {
  const rect = canvas.getBoundingClientRect();
  return [(e.clientX - rect.left) * (VIEW_W / rect.width), (e.clientY - rect.top) * (VIEW_H / rect.height)];
}

canvas.addEventListener('pointerdown', (e) => {
  initSound();
  const [sx, sy] = pointerPos(e);
  const btn = G.buttons.find((b) => sx >= b.x && sx <= b.x + b.w && sy >= b.y && sy <= b.y + b.h);
  if (btn) { sfx.click(); btn.action(); return; }
  if (G.screen === 'play' && !G.overlay && !G.result && !G.frozen) {
    G.painting = true;
    G.lastPointer = { sx, sy, t: performance.now(), wx: unproject(G.cam, sx, sy) };
    canvas.setPointerCapture(e.pointerId);
  }
});

canvas.addEventListener('pointermove', (e) => {
  const [sx, sy] = pointerPos(e);
  G.hover = G.buttons.find((b) => sx >= b.x && sx <= b.x + b.w && sy >= b.y && sy <= b.y + b.h) || null;
  canvas.style.cursor = G.hover ? 'pointer' : (G.screen === 'play' ? 'crosshair' : 'default');
  if (!G.painting || !G.lastPointer) return;
  const now = performance.now();
  const distPx = Math.hypot(sx - G.lastPointer.sx, sy - G.lastPointer.sy);
  if (distPx < 15) return;
  if (G.view === 'chase') {
    // Chase painting: the drag itself is the wind around the glider —
    // up for lift beneath it, down for sink above it, right for a
    // tailwind, left for a headwind. Same gusts, same breath.
    const { vx, vy } = chaseGustVelocity(sx - G.lastPointer.sx, sy - G.lastPointer.sy);
    const f = G.flight;
    const speed = Math.hypot(vx, vy) || 1;
    const cx = f.x + clamp(-vx * 4, -62, 62);
    const cy = f.y + clamp(-vy * 4.5, -56, 56);
    // The stroke lies across the wind it makes — a horizontal ribbon under
    // the glider for lift, a vertical sheet behind it for a tailwind —
    // the same geometry the keyboard gusts use.
    const ux = vy / speed, uy = -vx / speed;
    if (!G.breathLock && G.breath > 0) {
      const gust = makeGust(cx - ux * 46, cy - uy * 46, cx + ux * 46, cy + uy * 46, vx, vy);
      gust.lat = clamp((sx - VIEW_W / 2) / (VIEW_W / 2), -1, 1) * 130;
      G.gusts.push(gust);
      spendBreath(distPx * 0.045);
      if (Math.random() < 0.25) sfx.gust();
    }
    G.lastPointer = { sx, sy, t: now, wx: [f.x, f.y] };
    return;
  }
  const [wx, wy] = unproject(G.cam, sx, sy);
  const [lx, ly] = G.lastPointer.wx;
  const dt = Math.max((now - G.lastPointer.t) / 1000, 0.016);
  let vx = ((wx - lx) / dt) * 0.6;
  let vy = ((wy - ly) / dt) * 0.6;
  const speed = Math.hypot(vx, vy);
  if (speed < 4.5 && speed > 0.01) { vx *= 4.5 / speed; vy *= 4.5 / speed; }
  if (!G.breathLock && G.breath > 0) {
    G.gusts.push(makeGust(lx, ly, wx, wy, vx, vy));
    spendBreath(distPx * 0.045);
    if (Math.random() < 0.25) sfx.gust();
  }
  G.lastPointer = { sx, sy, t: now, wx: [wx, wy] };
});

const endPaint = () => { G.painting = false; G.lastPointer = null; };
canvas.addEventListener('pointerup', endPaint);
canvas.addEventListener('pointercancel', endPaint);

window.addEventListener('keydown', (e) => {
  initSound();
  G.keys.add(e.code);
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyM') toggleMute();
  if (e.code === 'KeyC' || e.code === 'KeyV') toggleView();
  if (e.code === 'KeyR' && (G.screen === 'play' || G.screen === 'end')) startRoute(G.level, true);
  if ((e.code === 'Escape' || e.code === 'KeyP')) {
    if (G.overlay) G.overlay = null;
    else if (G.screen === 'play' && !G.result) G.overlay = 'pause';
    else if (G.screen !== 'title') { G.screen = 'title'; G.titleScene = false; }
  }
  if (e.code === 'KeyH') G.overlay = G.overlay === 'help' ? null : 'help';
  if (e.code === 'KeyL' && G.screen !== 'play') {
    G.screen = G.screen === 'logbook' ? 'title' : 'logbook';
    if (G.screen === 'title') G.titleScene = false;
  }
  if (e.code === 'Enter' || e.code === 'Space') {
    if (G.screen === 'briefing') G.screen = 'play';
    else if (G.screen === 'title' && !G.overlay) startRoute(LEVELS[0]);
    else if (G.screen === 'end') nextRoute();
    else if (G.overlay) G.overlay = null;
  }
  if (G.screen === 'routes' && /^Digit[1-8]$/.test(e.code)) {
    startRoute(LEVELS[Number(e.code.slice(5)) - 1]);
  }
});
window.addEventListener('keyup', (e) => G.keys.delete(e.code));

function nextRoute() {
  const idx = LEVELS.indexOf(G.level);
  startRoute(LEVELS[Math.min(idx + 1, LEVELS.length - 1)]);
}

// ---------- HUD & screens ----------
function panel(x, y, w, h, alpha = 0.62) {
  ctx.fillStyle = `rgba(10,20,36,${alpha})`;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(255,220,150,0.35)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.stroke();
}

function button(x, y, w, h, label, action, opts = {}) {
  const hovered = G.hover && G.hover.label === label && G.hover.x === x;
  ctx.fillStyle = opts.primary ? (hovered ? '#ffb84d' : '#f49c3c') : (hovered ? 'rgba(70,100,140,0.92)' : 'rgba(24,42,66,0.88)');
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = opts.primary ? '#ffe2ae' : 'rgba(190,215,245,0.5)';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.stroke();
  ctx.fillStyle = opts.primary ? '#3a2408' : '#eaf3ff';
  ctx.font = `700 ${opts.size || 19}px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  ctx.textBaseline = 'alphabetic';
  G.buttons.push({ x, y, w, h, label, action });
}

function fmtTime(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function dial(cx, cy, r, frac, label, value, color) {
  ctx.fillStyle = 'rgba(12,22,38,0.88)';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,120,0.8)'; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.strokeStyle = i % 5 === 0 ? 'rgba(255,230,180,0.95)' : 'rgba(200,220,245,0.55)';
    ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.3;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 7), cy + Math.sin(a) * (r - 7));
    ctx.lineTo(cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2));
    ctx.stroke();
  }
  const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = color; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * (r - 11), cy + Math.sin(a) * (r - 11)); ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.fillStyle = '#ffe9bb';
  ctx.beginPath(); ctx.arc(cx, cy, 3.6, 0, Math.PI * 2); ctx.fill();
  ctx.font = `700 10.5px ${FONT}`; ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(220,235,255,0.85)';
  ctx.fillText(label, cx, cy + r * 0.44);
  ctx.font = `800 14px ${FONT}`; ctx.fillStyle = '#fff3d6';
  ctx.fillText(value, cx, cy + r * 0.44 + 15);
}

/**
 * Wind rose, bottom-right: the total air moving past the glider right now —
 * ambient weather plus every gust you painted — as one arrow on a compass
 * rose, with the two numbers a shepherd truly manages beneath it: energy
 * height (altitude plus speed traded for altitude) and glide ratio.
 */
function drawWindRose(t) {
  const level = G.level, f = G.flight;
  const wind = totalWind(level, G.gusts, f.x, f.y, t);
  const windSpeed = Math.hypot(wind.x, wind.y);
  const px = 1006, py = 448, pw = 258, ph = 168;
  panel(px, py, pw, ph, 0.55);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffe9bb'; ctx.font = `800 14px ${FONT}`;
  ctx.fillText('🧭 WIND AT THE WING', px + 16, py + 26);
  const cx = px + 62, cy = py + 86, r = 46;
  ctx.fillStyle = 'rgba(12,22,38,0.88)';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,120,0.8)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.font = `800 11px ${FONT}`; ctx.textAlign = 'center';
  for (const [label, dx, dy] of [['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]]) {
    ctx.fillStyle = label === 'E' ? '#ffd76a' : 'rgba(210,230,250,0.75)';
    ctx.fillText(label, cx + dx * (r - 10), cy + dy * (r - 10) + 4);
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.strokeStyle = 'rgba(200,220,245,0.4)'; ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 5), cy + Math.sin(a) * (r - 5));
    ctx.lineTo(cx + Math.cos(a) * (r - 1), cy + Math.sin(a) * (r - 1));
    ctx.stroke();
  }
  // The arrow: direction the air moves, length by strength. Painted lift
  // swings it up; a storm headwind pins it west. This is your throttle.
  const ang = Math.atan2(-wind.y, wind.x);
  const len = 12 + clamp(windSpeed / 17, 0, 1) * (r - 16);
  const tipX = cx + Math.cos(ang) * len;
  const tipY = cy + Math.sin(ang) * len;
  ctx.strokeStyle = wind.y > 2.5 ? '#aef2c0' : wind.y < -2.5 ? '#ff8a6a' : '#8fe3ff';
  ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(tipX, tipY); ctx.stroke();
  ctx.fillStyle = ctx.strokeStyle;
  ctx.beginPath();
  ctx.moveTo(tipX + Math.cos(ang) * 9, tipY + Math.sin(ang) * 9);
  ctx.lineTo(tipX + Math.cos(ang + 2.6) * 7, tipY + Math.sin(ang + 2.6) * 7);
  ctx.lineTo(tipX + Math.cos(ang - 2.6) * 7, tipY + Math.sin(ang - 2.6) * 7);
  ctx.closePath(); ctx.fill();
  ctx.lineCap = 'butt';
  ctx.fillStyle = '#ffe9bb';
  ctx.beginPath(); ctx.arc(cx, cy, 3.4, 0, Math.PI * 2); ctx.fill();
  // Readouts beside the rose.
  const rx = px + 128;
  ctx.textAlign = 'left';
  const row = (y, label, value, color) => {
    ctx.fillStyle = 'rgba(190,215,245,0.85)'; ctx.font = `700 11.5px ${FONT}`;
    ctx.fillText(label, rx, y);
    ctx.fillStyle = color; ctx.font = `800 19px ${FONT}`;
    ctx.fillText(value, rx, y + 21);
  };
  row(py + 52, 'WIND', `${windSpeed.toFixed(1)} m/s`, '#eaf3ff');
  const ratio = glideRatio(f);
  row(py + 98, 'GLIDE RATIO', ratio >= 99 ? 'CLIMBING' : `${ratio.toFixed(1)} : 1`,
    ratio >= 8 ? '#aef2c0' : ratio >= 4 ? '#ffd76a' : '#ff8a6a');
  // Energy bar: height you own plus speed you could trade for height.
  const energy = energyHeight(f);
  ctx.fillStyle = 'rgba(190,215,245,0.85)'; ctx.font = `700 11.5px ${FONT}`;
  ctx.fillText(`ENERGY HEIGHT ${Math.round(energy)} m`, px + 16, py + ph - 30);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath(); ctx.roundRect(px + 16, py + ph - 22, pw - 32, 11, 5.5); ctx.fill();
  const eFrac = clamp(energy / 620, 0, 1);
  const eGrad = ctx.createLinearGradient(px + 16, 0, px + pw - 16, 0);
  eGrad.addColorStop(0, '#ff8a6a'); eGrad.addColorStop(0.5, '#ffd76a'); eGrad.addColorStop(1, '#aef2c0');
  ctx.fillStyle = eGrad;
  ctx.beginPath(); ctx.roundRect(px + 16, py + ph - 22, (pw - 32) * eFrac, 11, 5.5); ctx.fill();
}

function drawHUD(t) {
  const level = G.level, f = G.flight;
  const agl = Math.max(0, f.y - terrainHeight(level, f.x));
  const heading = ((90 - Math.atan2(f.vy, Math.max(f.vx, 1)) * 180 / Math.PI) % 360 + 360) % 360;
  // Top-left: route, timer, rings, postmark, score.
  panel(16, 14, 352, 86);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffe9bb'; ctx.font = `800 20px ${FONT}`;
  ctx.fillText(`${level.id}. ${level.nameEn}`, 32, 42);
  ctx.fillStyle = 'rgba(215,232,252,0.9)'; ctx.font = `600 15.5px ${FONT}`;
  ctx.fillText(`${level.nameZh} · ⏱ ${fmtTime(G.time)} / par ${fmtTime(level.par)}`, 32, 66);
  ctx.fillStyle = '#ffd76a'; ctx.font = `800 17px ${FONT}`;
  ctx.fillText(`◎ Rings ${G.rings}/${level.rings.length}`, 32, 90);
  ctx.fillStyle = G.stampTaken ? '#aef2c0' : 'rgba(255,217,106,0.75)';
  ctx.font = `800 15.5px ${FONT}`;
  ctx.fillText(G.stampTaken ? '▣ Stamp ✓' : '▢ Stamp', 172, 90);
  ctx.fillStyle = '#eaf3ff';
  ctx.font = `800 17px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(`Score ${G.score}`, 352, 90);
  ctx.textAlign = 'left';
  // Top-center: compass strip with live heading.
  panel(452, 14, 376, 52);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(460, 20, 360, 40, 8); ctx.clip();
  ctx.font = `800 15px ${FONT}`; ctx.textAlign = 'center';
  const pxPerDeg = 3.05;
  for (let d = -70; d <= 70; d += 5) {
    const deg = ((Math.round(heading / 5) * 5 + d) % 360 + 360) % 360;
    const x = 640 + (deg - heading > 180 ? deg - heading - 360 : deg - heading < -180 ? deg - heading + 360 : deg - heading) * pxPerDeg;
    if (x < 452 || x > 828) continue;
    const cardinal = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[deg];
    ctx.fillStyle = cardinal ? '#ffe9bb' : 'rgba(200,220,245,0.6)';
    if (cardinal) ctx.fillText(cardinal, x, 38);
    ctx.fillRect(x - 1, cardinal ? 44 : 48, 2, cardinal ? 10 : 6);
  }
  ctx.restore();
  ctx.fillStyle = '#ffb84d';
  ctx.beginPath(); ctx.moveTo(640, 58); ctx.lineTo(632, 46); ctx.lineTo(648, 46); ctx.closePath(); ctx.fill();
  ctx.font = `800 16px ${FONT}`; ctx.textAlign = 'center'; ctx.fillStyle = '#fff3d6';
  ctx.fillText(`HDG ${String(Math.round(heading)).padStart(3, '0')}°`, 640, 84);
  // Top-right: lit flight readouts — altitude, airspeed, vertical speed.
  panel(946, 14, 318, 86);
  const readout = (x, label, value, unit, warn) => {
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(190,215,245,0.85)'; ctx.font = `700 12px ${FONT}`;
    ctx.fillText(label, x, 36);
    ctx.fillStyle = warn ? '#ff8a6a' : '#aef2c0'; ctx.font = `800 27px ${FONT}`;
    ctx.fillText(value, x, 66);
    ctx.fillStyle = 'rgba(190,215,245,0.75)'; ctx.font = `600 12px ${FONT}`;
    ctx.fillText(unit, x, 86);
  };
  readout(1002, 'ALTITUDE', String(Math.round(f.y)), 'm · AGL ' + Math.round(agl), agl < 42);
  readout(1108, 'AIRSPEED', String(Math.round(f.airspeed * 3.6)), 'km/h', f.stalled || f.overspeed);
  readout(1214, 'VERT SPEED', (f.vy >= 0 ? '+' : '') + f.vy.toFixed(1), 'm/s', f.vy < -7);
  // Instrument cluster, bottom-left: altimeter, airspeed, variometer dials.
  panel(16, 578, 252, 128, 0.55);
  dial(62, 634, 42, f.y / 700, 'ALT m', String(Math.round(f.y)), '#ffd76a');
  dial(152, 634, 42, f.airspeed / 42, 'SPEED', String(Math.round(f.airspeed * 3.6)), '#aef2c0');
  dial(232, 634, 34, (f.vy + 10) / 20, 'VARIO', (f.vy >= 0 ? '+' : '') + f.vy.toFixed(1), '#9fd0ff');
  // Breath gauge, bottom-center: painting wind spends it.
  const bx = 452, bw = 376;
  panel(bx, 648, bw, 58, 0.55);
  ctx.textAlign = 'left'; ctx.fillStyle = '#ffe9bb'; ctx.font = `800 15px ${FONT}`;
  ctx.fillText('🪶 BREATH 气息', bx + 16, 672);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath(); ctx.roundRect(bx + 16, 680, bw - 32, 14, 7); ctx.fill();
  const breathColor = G.breathLock ? '#ff8a6a' : G.breath < 30 ? '#ffb84d' : '#8fe3ff';
  ctx.fillStyle = breathColor;
  ctx.beginPath(); ctx.roundRect(bx + 16, 680, (bw - 32) * (G.breath / 100), 14, 7); ctx.fill();
  if (G.breathLock) {
    ctx.fillStyle = '#ff8a6a'; ctx.font = `700 13px ${FONT}`; ctx.textAlign = 'right';
    ctx.fillText('WINDED — GLIDE TO RECOVER', bx + bw - 16, 672);
  }
  // Route progress strip: launch -> rings -> village, glider marker.
  const py = 622;
  panel(bx, py - 26, bw, 44, 0.45);
  const prog = (x) => bx + 18 + (bw - 36) * clamp(x / level.length, 0, 1);
  ctx.strokeStyle = 'rgba(220,238,255,0.55)'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(prog(0), py); ctx.lineTo(prog(level.length), py); ctx.stroke();
  level.rings.forEach((ring, i) => {
    ctx.fillStyle = G.ringsTaken[i] ? '#8fe3a8' : '#ffd76a';
    ctx.beginPath(); ctx.arc(prog(ring.x), py, 4.6, 0, Math.PI * 2); ctx.fill();
  });
  ctx.fillStyle = '#ffe9bb'; ctx.font = `700 13px ${FONT}`; ctx.textAlign = 'center';
  ctx.fillText('🏠', prog(villageX(level) + 110), py - 9);
  const gx = prog(f.x);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.moveTo(gx + 9, py); ctx.lineTo(gx - 7, py - 6); ctx.lineTo(gx - 7, py + 6); ctx.closePath(); ctx.fill();
  const distLeft = Math.max(0, Math.round(villageX(level) + 110 - f.x));
  ctx.fillStyle = 'rgba(225,240,255,0.92)'; ctx.font = `600 13.5px ${FONT}`;
  ctx.fillText(distLeft > 0 ? `Village ${distLeft} m` : 'Over the village!', bx + bw / 2, py + 17);
  drawWindRose(t);
  // Approach guidance arrow when the village is near.
  if (!G.result && !G.shotSlogan && distLeft < 950 && distLeft > 0) {
    const idealAgl = clamp(distLeft * 0.2, 18, 195);
    const diff = agl - idealAgl;
    ctx.font = `800 19px ${FONT}`; ctx.textAlign = 'center';
    if (diff > 42) { ctx.fillStyle = '#ffb84d'; ctx.fillText('▼ DESCEND FOR THE DROP', 640, 128); }
    else if (diff < -42) { ctx.fillStyle = '#8fe3ff'; ctx.fillText('▲ TOO LOW — PAINT LIFT', 640, 128); }
    else { ctx.fillStyle = '#aef2c0'; ctx.fillText('● ON THE APPROACH', 640, 128); }
  }
  // Warning banner.
  if (G.warningT > 0 && G.warning) {
    ctx.font = `800 23px ${FONT}`; ctx.textAlign = 'center';
    const w = ctx.measureText(G.warning).width + 44;
    panel(640 - w / 2, 140, w, 42, 0.72);
    ctx.fillStyle = G.warning.includes('RING') ? '#aef2c0' : '#ffb84d';
    ctx.fillText(G.warning, 640, 169);
  }
  // Camera toggle, bottom-right under the wind rose.
  button(1092, 626, 172, 36, G.view === 'chase' ? '🎥 CHASE · C' : '🎥 SIDE · C', () => toggleView(), { size: 15 });
  // Hint + controls line.
  ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(235,245,255,0.88)'; ctx.font = `600 14.5px ${FONT}`;
  ctx.fillText(G.hint, 1264, 684);
  ctx.fillStyle = 'rgba(210,230,250,0.66)'; ctx.font = `600 13px ${FONT}`;
  ctx.fillText(`Drag paint wind · C chase/side · P pause · R restart · M ${isMuted() ? 'unmute' : 'mute'}`, 1264, 706);
}

function drawTitle(t) {
  // Composed dawn scene behind the title: glider riding a painted ribbon.
  if (!G.titleScene) {
    G.level = LEVELS[0];
    G.flight = { ...newFlight(LEVELS[0]), x: 1980, y: 330, vx: 21, vy: 2, pitch: 0.1, airspeed: 21, stalled: false, overspeed: false };
    G.cam = { x: 1860, y: 258 };
    G.ringsTaken = [true, true, true, false];
    G.gusts = ribbonGusts().map((g) => ({ ...g, x1: g.x1 + 200, x2: g.x2 + 200 }));
    seedMotes(101);
    for (let i = 0; i < 90; i++) stepMotes(1 / 30, t);
    G.titleScene = true;
  }
  drawWorld(ctx, G, t);
  const shade = ctx.createLinearGradient(0, 0, 760, 0);
  shade.addColorStop(0, 'rgba(8,18,36,0.78)'); shade.addColorStop(1, 'rgba(8,18,36,0)');
  ctx.fillStyle = shade; ctx.fillRect(0, 0, 760, VIEW_H);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd76a'; ctx.font = `800 21px ${FONT}`;
  ctx.fillText('驭 风 信 使 · A MAIL GLIDER GAME', 56, 118);
  ctx.fillStyle = '#ffffff'; ctx.font = `900 76px ${FONT}`;
  ctx.fillText('WIND', 52, 192);
  ctx.fillText('SHEPHERD', 52, 268);
  ctx.fillStyle = '#ffe9bb'; ctx.font = `italic 700 27px ${FONT}`;
  ctx.fillText("You don't fly the plane.", 56, 322);
  ctx.fillText('You fly the wind.', 56, 358);
  ctx.fillStyle = 'rgba(230,242,255,0.94)'; ctx.font = `600 17.5px ${FONT}`;
  const lines = [
    'No engine. No stick. Drag to paint gusts of wind',
    'into the sky and shepherd the mail glider through',
    'golden rings to the village — low and slow over',
    'the green to drop the letter.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, 56, 402 + i * 26));
  ctx.fillStyle = '#ffd76a'; ctx.font = `700 16px ${FONT}`;
  ctx.fillText('🎥 Chase camera behind the glider — press C for the side view.', 56, 512);
  button(56, 530, 252, 58, '▶  FLY ROUTE 1', () => startRoute(LEVELS[0]), { primary: true, size: 21 });
  button(324, 530, 196, 58, 'ROUTES 航线', () => { G.screen = 'routes'; });
  button(56, 604, 196, 50, 'HOW TO PLAY', () => { G.overlay = 'help'; }, { size: 17 });
  button(268, 604, 196, 50, '📖 LOGBOOK 日志', () => { G.screen = 'logbook'; }, { size: 17 });
  const totalStars = Object.values(G.stars).reduce((a, b) => a + b, 0);
  ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,233,187,0.95)'; ctx.font = `700 16px ${FONT}`;
  ctx.fillText(`★ ${totalStars} / 24 stars · ▣ ${G.log.stamps}/8 postmarks · ${shepherdRank(G.log)}`, 56, 692);
}

function ribbonGusts() {
  // A sweeping painted ribbon under the glider — the mechanism, in one image.
  const gusts = [];
  const pts = [[1560, 238], [1660, 252], [1750, 282], [1830, 316], [1900, 342]];
  for (let i = 0; i < pts.length - 1; i++) {
    const g = makeGust(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], 7, 10.5, 99);
    g.age = i * 0.12;
    gusts.push(g);
  }
  const tail = makeGust(1580, 330, 1720, 338, 13, 2, 99);
  tail.age = 0.3;
  gusts.push(tail);
  return gusts;
}

function stepMotes(dt, t) {
  for (const m of G.motes) {
    const w = totalWind(G.level, G.gusts, m.x, m.y, t);
    m.vx = w.x + 3.2; m.vy = w.y;
    m.x += m.vx * dt; m.y += m.vy * dt;
  }
}

function drawRoutes(t) {
  drawWorld(ctx, G, t);
  ctx.fillStyle = 'rgba(6,14,28,0.72)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff'; ctx.font = `900 44px ${FONT}`;
  ctx.fillText('MAIL ROUTES 航线', 640, 74);
  ctx.fillStyle = '#ffe9bb'; ctx.font = `italic 700 19px ${FONT}`;
  ctx.fillText("You don't fly the plane. You fly the wind.", 640, 106);
  LEVELS.forEach((level, i) => {
    const col = i % 4, row = Math.floor(i / 4);
    const x = 56 + col * 300, y = 140 + row * 232, w = 276, h = 204;
    const pal = PALETTES[level.palette];
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, pal.sky[0]); grad.addColorStop(0.6, pal.sky[1]); grad.addColorStop(1, pal.sky[2]);
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.fill();
    ctx.fillStyle = pal.near;
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    for (let sx = 0; sx <= w; sx += 14) {
      ctx.lineTo(x + sx, y + h - 34 - 22 * Math.sin(sx * 0.03 + level.seed) - 10 * Math.sin(sx * 0.011 + level.seed * 2));
    }
    ctx.lineTo(x + w, y + h); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,220,150,0.55)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff'; ctx.font = `800 21px ${FONT}`;
    ctx.fillText(`${level.id}. ${level.nameEn}`, x + 18, y + 36);
    ctx.fillStyle = '#ffe9bb'; ctx.font = `700 16px ${FONT}`;
    ctx.fillText(level.nameZh, x + 18, y + 60);
    ctx.fillStyle = 'rgba(240,248,255,0.95)'; ctx.font = `600 13.5px ${FONT}`;
    wrapText(level.brief, x + 18, y + 86, w - 36, 18, 3);
    const features = [
      level.thermals.length ? `♨×${level.thermals.length} thermal` : null,
      level.sinks.length ? `▼×${level.sinks.length} sink` : null,
      level.peaks.length ? '⛰ gates' : null,
      level.storms.length ? '⛈ storm' : null,
      level.headwind >= 3 ? '≋ headwind' : null,
      `◎×${level.rings.length}`,
    ].filter(Boolean).join(' · ');
    ctx.font = `700 13.5px ${FONT}`; ctx.fillStyle = '#fff3d6';
    ctx.fillText(features, x + 18, y + h - 44);
    const stars = G.stars[level.id] || 0;
    ctx.font = `800 19px ${FONT}`;
    ctx.fillStyle = '#ffd76a';
    ctx.fillText('★'.repeat(stars) + '☆'.repeat(3 - stars), x + 18, y + h - 16);
    const stamped = G.log.stampRoutes.includes(level.id);
    ctx.font = `800 15px ${FONT}`;
    ctx.fillStyle = stamped ? '#aef2c0' : 'rgba(255,240,200,0.65)';
    ctx.fillText(stamped ? '▣ postmark ✓' : '▢ postmark', x + 96, y + h - 16);
    ctx.fillStyle = 'rgba(240,248,255,0.9)'; ctx.font = `600 13px ${FONT}`; ctx.textAlign = 'right';
    ctx.fillText(`par ${fmtTime(level.par)} · ${(level.length / 1000).toFixed(1)} km`, x + w - 16, y + h - 16);
    G.buttons.push({ x, y, w, h, label: `route-${level.id}`, action: () => startRoute(level) });
  });
  button(520, 632, 240, 54, '← BACK', () => { G.screen = 'title'; G.titleScene = false; });
  ctx.fillStyle = 'rgba(220,238,255,0.8)'; ctx.font = `600 14px ${FONT}`; ctx.textAlign = 'center';
  ctx.fillText('Click a route, or press 1–8', 640, 622);
}

function wrapText(text, x, y, maxW, lineH, maxLines) {
  const words = text.split(' ');
  let line = '', lines = 0;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, y + lines * lineH);
      lines++; line = word;
      if (lines >= maxLines) return;
    } else line = test;
  }
  if (line && lines < maxLines) ctx.fillText(line, x, y + lines * lineH);
}

function drawHelp() {
  ctx.fillStyle = 'rgba(5,12,24,0.78)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(290, 40, 700, 640, 0.94);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff'; ctx.font = `900 36px ${FONT}`;
  ctx.fillText('HOW TO FLY THE WIND', 640, 100);
  ctx.fillStyle = '#ffe9bb'; ctx.font = `italic 700 18px ${FONT}`;
  ctx.fillText("You don't fly the plane. You fly the wind.", 640, 130);
  const rows = [
    ['🖱 DRAG', 'Paint a gust. Drag upward beneath the glider for lift,', 'rightward behind it for a tailwind, downward above it to descend.'],
    ['🪶 BREATH', 'Painting spends breath. Glide without painting to recover.', 'Run dry and you are winded until it refills.'],
    ['◎ RINGS', 'Thread golden rings for +250 each. Most rings = second star.'],
    ['▣ POSTMARK', 'One golden stamp hides off the racing line on every route.', 'Thread it for +400 and a page in your logbook (L).'],
    ['🏠 DELIVER', 'Skim the village green below 90 m, slower than 130 km/h,', 'to drop the mail — or land gently on the green.'],
    ['♨ ▼ ⛈', 'Thermals lift for free (follow the birds). Blue streaks are', 'sink. Storms shove you around; short strokes survive them.'],
    ['⚠ STALL', 'Too slow and the wing lets go. Paint a tailwind or dive', 'to rebuild airspeed. Watch ALT / SPEED / HDG on the HUD.'],
    ['⌨ KEYS', 'Arrows / WASD blow wind · C chase / side camera', 'P pause · R restart · M mute · H help · L logbook'],
  ];
  let y = 172;
  for (const [head, ...lines] of rows) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd76a'; ctx.font = `800 17px ${FONT}`;
    ctx.fillText(head, 340, y);
    ctx.fillStyle = 'rgba(235,245,255,0.95)'; ctx.font = `600 15.5px ${FONT}`;
    lines.forEach((line, i) => ctx.fillText(line, 486, y + i * 21));
    y += lines.length * 21 + 12;
  }
  button(520, 606, 240, 54, 'GOT IT ✓', () => { G.overlay = null; }, { primary: true });
}

function drawPause() {
  ctx.fillStyle = 'rgba(5,12,24,0.66)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(440, 196, 400, 330, 0.94);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff'; ctx.font = `900 40px ${FONT}`;
  ctx.fillText('PAUSED 暂停', 640, 262);
  ctx.fillStyle = '#ffe9bb'; ctx.font = `italic 600 16px ${FONT}`;
  ctx.fillText('The wind waits for no one. Well — just this once.', 640, 292);
  button(520, 322, 240, 54, '▶ RESUME', () => { G.overlay = null; }, { primary: true });
  button(520, 390, 240, 50, 'HOW TO PLAY', () => { G.overlay = 'help'; }, { size: 17 });
  button(520, 454, 240, 50, 'ROUTES 航线', () => { G.overlay = null; G.screen = 'routes'; }, { size: 17 });
}

function drawEnd(t) {
  drawScene(t);
  const level = G.level, stats = G.stats;
  ctx.fillStyle = 'rgba(5,12,24,0.55)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(360, 92, 560, 536, 0.94);
  ctx.textAlign = 'center';
  const titles = {
    delivered: ['✉ MAIL DELIVERED!', '信件送达'],
    forced: ['FORCED LANDING', '迫降 — 信没送到'],
    crashed: ['CRASHED', '坠毁'],
    lost: ['LOST IN THE VALLEY', '迷失山谷'],
  };
  const [en, zh] = titles[G.result] || titles.lost;
  ctx.fillStyle = G.result === 'delivered' ? '#aef2c0' : '#ffb84d';
  ctx.font = `900 42px ${FONT}`;
  ctx.fillText(en, 640, 158);
  ctx.fillStyle = '#ffe9bb'; ctx.font = `700 19px ${FONT}`;
  ctx.fillText(`${level.nameEn} ${level.nameZh} · ${zh}`, 640, 190);
  if (G.result === 'delivered') {
    for (let i = 0; i < 3; i++) {
      const x = 640 + (i - 1) * 92, y = 252;
      const earned = i < stats.stars;
      ctx.font = `900 64px ${FONT}`;
      ctx.fillStyle = earned ? '#ffd76a' : 'rgba(160,175,195,0.4)';
      ctx.fillText(earned ? '★' : '☆', x, y + 22);
    }
    ctx.fillStyle = 'rgba(230,242,255,0.9)'; ctx.font = `600 14.5px ${FONT}`;
    ctx.fillText('★ deliver · ★ most rings · ★ par time + breath', 640, 306);
  } else {
    const why = {
      forced: 'You landed safely in a field, but the letter never arrived.\nPaint lift earlier, and descend over the green, not before it.',
      crashed: 'The valley keeps the wreckage. Watch your vertical speed\nnear the ground, and flare with an updraft before touchdown.',
      lost: 'You flew past the village into the hills beyond.\nDescend on the approach — the beacon marks the drop.',
    }[G.result];
    ctx.fillStyle = 'rgba(235,245,255,0.94)'; ctx.font = `600 16.5px ${FONT}`;
    why.split('\n').forEach((line, i) => ctx.fillText(line, 640, 248 + i * 24));
  }
  const rows = [
    ['Rings threaded', `${stats.rings}/${level.rings.length}`, `+${stats.score.ringPts}`],
    ['Golden postmark', stats.stamp ? 'collected ▣' : 'missed ▢', `+${stats.score.stampPts || 0}`],
    ['Flight time', `${fmtTime(stats.time)} (par ${fmtTime(level.par)})`, `+${stats.score.timePts}`],
    ['Breath spent', `${stats.breathUsed} (par ${level.breathPar})`, `+${stats.score.breathPts}`],
    ['Soft arrival', `${Math.round(stats.softness * 100)}%`, `+${stats.score.softPts}`],
  ];
  let y = 340;
  for (const [label, value, pts] of rows) {
    ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(225,240,255,0.92)'; ctx.font = `600 17px ${FONT}`;
    ctx.fillText(label, 440, y);
    ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff'; ctx.font = `700 17px ${FONT}`;
    ctx.fillText(value, 660, y);
    ctx.textAlign = 'right'; ctx.fillStyle = '#ffd76a'; ctx.font = `800 17px ${FONT}`;
    ctx.fillText(pts, 850, y);
    y += 34;
  }
  ctx.strokeStyle = 'rgba(255,220,150,0.4)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(440, y - 18); ctx.lineTo(850, y - 18); ctx.stroke();
  ctx.textAlign = 'left'; ctx.fillStyle = '#ffffff'; ctx.font = `900 23px ${FONT}`;
  ctx.fillText('SCORE', 440, y + 16);
  ctx.textAlign = 'right'; ctx.fillStyle = '#ffd76a';
  ctx.fillText(String(stats.score.total), 850, y + 16);
  const isLast = LEVELS.indexOf(level) === LEVELS.length - 1;
  if (G.result === 'delivered' && !isLast) {
    button(420, 540, 210, 56, 'NEXT ROUTE ▶', () => nextRoute(), { primary: true, size: 18 });
    button(650, 540, 210, 56, 'FLY AGAIN ↻', () => startRoute(level), { size: 18 });
  } else {
    button(470, 540, 340, 56, G.result === 'delivered' ? 'ALL ROUTES FLOWN ★' : 'FLY AGAIN ↻', () => startRoute(level), { primary: true, size: 19 });
  }
  ctx.fillStyle = 'rgba(215,235,252,0.85)'; ctx.font = `600 14px ${FONT}`; ctx.textAlign = 'center';
  ctx.fillText('Enter = next · R = retry · L = logbook · Esc = title', 640, 622);
  button(16, 14, 118, 42, 'ROUTES', () => { G.screen = 'routes'; }, { size: 15 });
  button(1146, 14, 118, 42, 'TITLE', () => { G.screen = 'title'; G.titleScene = false; }, { size: 15 });
  button(1012, 14, 118, 42, 'LOGBOOK', () => { G.screen = 'logbook'; }, { size: 15 });
}

function drawSloganBanner() {
  ctx.textAlign = 'center';
  ctx.font = `italic 900 34px ${FONT}`;
  const text = "You don't fly the plane. You fly the wind.";
  const w = ctx.measureText(text).width + 56;
  panel(640 - w / 2, 104, w, 56, 0.66);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, 640, 143);
}

// ---------- screenshot presets (?shot=1..4, frozen deterministic frames) ----------
function setupShot(n) {
  G.frozen = true;
  G.screen = 'play';
  if (n === 1) {
    // Cover: chase camera at dawn — the glider large from behind, a painted
    // rising ribbon swirling around it and reaching forward, the last golden
    // ring big ahead, the village beacon beyond, slogan, full instrument HUD.
    startRoute(LEVELS[0]);
    G.view = 'chase';
    G.flight = { ...G.flight, x: 1900, y: 330, vx: 21, vy: 2.4, pitch: 0.1, airspeed: 21.4, windY: 7.5 };
    G.cam = { x: 1960, y: 258 };
    G.ringsTaken = [true, true, true, false];
    G.rings = 3; G.time = 41; G.score = 750; G.breath = 72; G.breathUsed = 210;
    G.gusts = [
      Object.assign(makeGust(1825, 258, 1955, 284, 7, 11, 99), { age: 0.3, lat: -36 }),
      Object.assign(makeGust(1955, 284, 2075, 306, 8, 10, 99), { age: 0.08, lat: -18 }),
      Object.assign(makeGust(1855, 246, 1985, 276, 7, 11, 99), { age: 0.42, lat: 58 }),
    ];
    G.hint = LEVELS[0].hint;
    G.frozenT = 6.4;
    G.shotSlogan = true;
  } else if (n === 2) {
    // Storm front in chase view: lightning over the valley, rain, the next
    // ring ahead and a short painted stroke holding the glider up.
    startRoute(LEVELS[4]);
    G.view = 'chase';
    G.flight = { ...G.flight, x: 1690, y: 332, vx: 19, vy: -1.8, pitch: -0.1, airspeed: 23.5, windY: 5.5 };
    G.cam = { x: 1770, y: 264 };
    G.ringsTaken = [true, true, false, false, false];
    G.rings = 2; G.time = 58; G.score = 500; G.breath = 58; G.breathUsed = 330;
    G.gusts = [
      Object.assign(makeGust(1605, 262, 1735, 290, 8, 10.5, 99), { age: 0.2, lat: -30 }),
      Object.assign(makeGust(1735, 290, 1855, 312, 9, 8.5, 99), { age: 0.05, lat: -12 }),
      Object.assign(makeGust(1635, 252, 1765, 282, 8, 10.5, 99), { age: 0.5, lat: 56 }),
    ];
    G.warning = 'STORM GUST — SHORT STROKES'; G.warningT = 99;
    G.frozenT = 17.2; // lightning flash frame
  } else if (n === 3) {
    // Night mail in chase view: moonlight, glowing painted wind, the last
    // ring lit ahead and the village windows with their beacon column.
    startRoute(LEVELS[5]);
    G.view = 'chase';
    G.flight = { ...G.flight, x: 2410, y: 306, vx: 20, vy: -0.6, pitch: -0.02, airspeed: 20.4, windY: 6.5 };
    G.cam = { x: 2500, y: 246 };
    G.ringsTaken = [true, true, true, true, false];
    G.rings = 4; G.time = 87; G.score = 1000; G.breath = 64; G.breathUsed = 390;
    G.gusts = [
      Object.assign(makeGust(2325, 236, 2450, 264, 7, 10.5, 99), { age: 0.25, lat: -34 }),
      Object.assign(makeGust(2450, 264, 2565, 288, 8, 9, 99), { age: 0.08, lat: -14 }),
      Object.assign(makeGust(2355, 228, 2480, 258, 7, 10.5, 99), { age: 0.5, lat: 56 }),
    ];
    G.frozenT = 9.6;
  } else {
    // Delivered: the side composition shows the parcel, the green and the
    // score panel together (C would give the chase view of the same moment).
    startRoute(LEVELS[0]);
    G.view = 'side';
    G.flight = { ...G.flight, x: 2310, y: 150, vx: 18, vy: -2, pitch: -0.06, airspeed: 18.6 };
    G.cam = { x: 2280, y: 250 };
    G.ringsTaken = [true, true, true, true];
    G.rings = 4; G.stampTaken = true; G.time = 88; G.breath = 46; G.breathUsed = 330;
    G.gusts = ribbonGusts().map((g) => ({ ...g, x1: g.x1 + 520, x2: g.x2 + 520, y1: g.y1 - 130, y2: g.y2 - 130 }));
    G.parcel = { x: 2280, y: 122, vx: 0, vy: 0 };
    G.result = 'delivered';
    G.stats = {
      delivered: true, rings: 4, stamp: true, time: 88, breathUsed: 330, softness: 0.82,
    };
    G.stats.score = flightScore(G.level, G.stats);
    G.stats.stars = 3;
    G.screen = 'end';
    G.frozenT = 11.3;
  }
  seedMotes(G.level.seed);
  for (let i = 0; i < 120; i++) stepMotes(1 / 30, G.frozenT);
}

function drawTest() {
  ctx.fillStyle = '#0a1626'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const results = runSelfTests();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff'; ctx.font = `900 34px ${FONT}`;
  ctx.fillText('Wind Shepherd self-tests', 60, 70);
  let y = 112;
  const lineH = Math.min(30, 520 / results.length);
  for (const r of results) {
    ctx.fillStyle = r.ok ? '#aef2c0' : '#ff8a6a';
    ctx.font = `700 ${lineH > 22 ? 18 : 15}px ${FONT}`;
    ctx.fillText(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}`, 60, y);
    y += lineH;
  }
  const passed = results.filter((r) => r.ok).length;
  ctx.fillStyle = '#ffd76a'; ctx.font = `900 26px ${FONT}`;
  ctx.fillText(`${passed}/${results.length} passed`, 60, y + 16);
}

// ---------- main loop ----------
let lastNow = performance.now();
function frame(now) {
  const dt = Math.min((now - lastNow) / 1000, 0.05);
  lastNow = now;
  const t = G.frozen ? G.frozenT : now / 1000;
  G.buttons = [];
  if (TEST) { drawTest(); return; }
  if (G.screen === 'title') {
    drawTitle(t);
  } else if (G.screen === 'routes') {
    drawRoutes(t);
  } else if (G.screen === 'logbook') {
    drawWorld(ctx, G, t);
    drawLogbook(ctx, G.log, LEVELS, G.stars);
    button(520, 656, 240, 48, '← BACK', () => { G.screen = 'title'; G.titleScene = false; }, { size: 17 });
  } else if (G.screen === 'briefing') {
    drawWorld(ctx, G, t);
    drawBriefing(ctx, G.level, t);
    button(490, 636, 300, 56, '✈  LAUNCH 起飞', () => { G.screen = 'play'; }, { primary: true, size: 20 });
    button(16, 14, 118, 42, 'ROUTES', () => { G.screen = 'routes'; }, { size: 15 });
    button(1146, 14, 118, 42, 'TITLE', () => { G.screen = 'title'; G.titleScene = false; }, { size: 15 });
  } else if (G.screen === 'play') {
    if (!G.frozen) updatePlay(dt, t);
    drawScene(t);
    drawHUD(t);
    if (G.shotSlogan) drawSloganBanner();
  } else if (G.screen === 'end') {
    drawEnd(t);
  }
  if (G.overlay === 'help') drawHelp();
  if (G.overlay === 'pause') drawPause();
  // Achievement toasts queue one at a time over whatever screen is showing.
  if (G.toasts.length && !G.frozen) {
    G.toastAge += dt;
    drawAchievementToast(ctx, G.toasts[0], G.toastAge);
    if (G.toastAge > 4.7) { G.toasts.shift(); G.toastAge = 0; }
  }
  requestAnimationFrame(frame);
}

if (SHOT) {
  document.body.classList.add('shot');
  if (SHOT === 'routes') { G.screen = 'routes'; G.titleScene = true; setupShot(1); G.screen = 'routes'; G.shotSlogan = false; }
  else if (SHOT === 'help') { setupShot(1); G.shotSlogan = false; G.overlay = 'help'; }
  else if (SHOT === 'logbook') { setupShot(1); G.shotSlogan = false; G.screen = 'logbook'; }
  else if (SHOT === 'briefing') { setupShot(4); G.shotSlogan = false; G.screen = 'briefing'; }
  else if (SHOT === 'title') { G.frozen = true; G.frozenT = 6.4; }
  else setupShot(Number(SHOT));
}
requestAnimationFrame(frame);
