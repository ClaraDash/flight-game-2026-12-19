// Self-tests shared by tests/selftest.mjs (Node) and ?test=1 in the browser.
// They fly the real physics: still-air glide, stall, painted gusts, the mail
// drop, and a crude autopilot that paints wind the way a player would and
// must deliver on the opening routes and reach the village on all eight.
import { LEVELS, PALETTES, terrainHeight, villageX } from './levels.js';
import { ageGusts, mailDrop, makeGust, newFlight, paintedWind, ringHit, starRating, stepGlider, touchdown } from './physics.js';

function autopilot(level) {
  const s = newFlight(level);
  let gusts = [], breath = 100, used = 0, result = null;
  const vx = villageX(level);
  for (let i = 0; i < 300 * 60 && !result; i++) {
    const agl = s.y - terrainHeight(level, s.x);
    const distLeft = vx + 60 - s.x;
    const targetAgl = distLeft > 1300 ? 195 : Math.max(6, distLeft * 0.2);
    if (i % 60 === 0 && breath > 6) {
      const landing = distLeft < 1300;
      const paint = (g, cost) => { gusts.push(g); breath -= cost; used += cost; };
      if (landing && s.vx > 23 && agl > 40) paint(makeGust(s.x + 30, s.y + 30, s.x - 90, s.y + 30, -9, -1), 7);
      else if (agl < 55 && s.vy < -2.4 && distLeft < 420) paint(makeGust(s.x - 80, s.y - 42, s.x + 80, s.y - 42, 3, 11), 8);
      else if (landing && agl > targetAgl + 14 && s.vy > -6.5) paint(makeGust(s.x - 40, s.y + 52, s.x + 90, s.y + 40, 6, -8), 7);
      else if (!landing && (agl < targetAgl - 25 || (s.vy < -3.4 && agl < targetAgl + 30))) paint(makeGust(s.x - 80, s.y - 46, s.x + 80, s.y - 30, 6, 10.5), 8);
      else if (!landing && agl > targetAgl + 40) paint(makeGust(s.x - 100, s.y - 6, s.x + 40, s.y + 2, 14, 2), 7);
    }
    breath = Math.min(100, breath + 0.27);
    gusts = ageGusts(gusts, 1 / 60);
    stepGlider(level, gusts, s, 1 / 60);
    result = mailDrop(level, s) === 'delivered' ? 'delivered' : touchdown(level, s);
    if (s.x > level.length + 500) result = 'overshot';
    if (s.x < -200) result = 'backwards';
  }
  return { result, t: s.t, x: s.x, used };
}

export function runSelfTests() {
  const out = [];
  const check = (name, ok) => out.push({ name, ok: !!ok });
  const L1 = LEVELS[0];

  check('8 routes, each with a palette, rings, par and breath budget',
    LEVELS.length === 8 && LEVELS.every((l) => PALETTES[l.palette] && l.rings.length >= 4 && l.par > 0 && l.breathPar > 0));
  check('every ring floats clear of the terrain',
    LEVELS.every((l) => l.rings.every((r) => r.y > terrainHeight(l, r.x) + 45)));
  check('village green is flat and below the launch cliff',
    LEVELS.every((l) => Math.abs(terrainHeight(l, villageX(l)) - l.villageH) < 1 && l.startH > l.villageH));
  check('routes cover thermals, sink, canyon peaks, storms and headwind',
    LEVELS.some((l) => l.thermals.length >= 3) && LEVELS.some((l) => l.sinks.length >= 2) &&
    LEVELS.some((l) => l.peaks.length >= 3) && LEVELS.some((l) => l.storms.length >= 2) &&
    LEVELS.some((l) => l.headwind >= 3));

  // Still-air glide settles near trim: ~19 m/s forward, ~2 m/s sink.
  const glide = newFlight(L1); glide.y = 600;
  for (let i = 0; i < 25 * 60; i++) stepGlider(L1, [], glide, 1 / 60);
  check(`still-air glide trims at ${glide.vx.toFixed(1)} m/s, sink ${(-glide.vy).toFixed(1)} m/s`,
    glide.vx > 16 && glide.vx < 22 && glide.vy < -1.2 && glide.vy > -3.2);

  // A painted updraft climbs; a painted tailwind speeds the glider up.
  const up = newFlight(L1); let gusts = []; const y0 = up.y;
  for (let i = 0; i < 12 * 60; i++) {
    if (i % 30 === 0) gusts.push(makeGust(up.x - 60, up.y - 40, up.x + 60, up.y - 40, 2, 11));
    gusts = ageGusts(gusts, 1 / 60); stepGlider(L1, gusts, up, 1 / 60);
  }
  check(`painted updraft climbs ${(up.y - y0).toFixed(0)} m in 12 s`, up.y - y0 > 60);
  const tail = newFlight(L1); gusts = [];
  for (let i = 0; i < 10 * 60; i++) {
    if (i % 30 === 0) gusts.push(makeGust(tail.x - 80, tail.y, tail.x + 40, tail.y, 13, 1));
    gusts = ageGusts(gusts, 1 / 60); stepGlider(L1, gusts, tail, 1 / 60);
  }
  check(`painted tailwind reaches ${tail.vx.toFixed(0)} m/s ground speed`, tail.vx > 26);

  // Stall: too slow, the nose drops, speed rebuilds, flight recovers.
  const stall = newFlight(L1); stall.vx = 9; stall.vy = 0; stall.y = 600;
  let sawStall = false;
  for (let i = 0; i < 6 * 60; i++) { stepGlider(L1, [], stall, 1 / 60); sawStall = sawStall || stall.stalled; }
  check('stall is flagged and recovers into a glide', sawStall && !stall.stalled && stall.vx > 15);

  // Painted wind is local and fades.
  const g = [makeGust(0, 0, 100, 0, 0, 12)];
  check('painted wind is strong on the stroke, weak far away, gone after its life',
    paintedWind(g, 50, 0).y > 8 && Math.abs(paintedWind(g, 50, 400).y) < 0.5 &&
    ageGusts(g, 99).length === 0);

  // Rings, mail drop and touchdown classification.
  check('ring hit detection', ringHit({ x: 100, y: 100 }, 60, 100, 140, 100) && !ringHit({ x: 100, y: 100 }, 60, 200, 140, 200));
  const drop = newFlight(L1); drop.x = villageX(L1); drop.y = L1.villageH + 40; drop.vx = 20; drop.vy = -2;
  const high = { ...drop, y: L1.villageH + 200 };
  check('mail drop delivers low over the green, refuses too high',
    mailDrop(L1, drop) === 'delivered' && mailDrop(L1, high) === 'toohigh');
  const gentle = { ...drop, y: L1.villageH + 2, vy: -2 };
  const hard = { ...drop, y: L1.villageH + 2, vy: -14, vx: 30 };
  check('gentle touchdown delivers, hard impact crashes',
    touchdown(L1, gentle) === 'delivered' && touchdown(L1, hard) === 'crashed');
  check('star rating: delivery, rings, par',
    starRating(L1, { delivered: true, rings: L1.rings.length, time: L1.par - 5, breathUsed: 10 }) === 3 &&
    starRating(L1, { delivered: true, rings: 0, time: 999, breathUsed: 9999 }) === 1 &&
    starRating(L1, { delivered: false, rings: 9, time: 1, breathUsed: 1 }) === 0);

  // The autopilot paints wind like a player: it must deliver on most routes
  // and at least reach the village on every one (no route is impossible).
  const runs = LEVELS.map((l) => ({ level: l, ...autopilot(l) }));
  const delivered = runs.filter((r) => r.result === 'delivered').length;
  check(`autopilot delivers on ${delivered}/8 routes painting only wind`, delivered >= 5);
  check('autopilot reaches the village area on all 8 routes',
    runs.every((r) => r.x > villageX(r.level) - 200));
  check('autopilot times are within 1.35x par on all routes',
    runs.every((r) => r.t < r.level.par * 1.35));

  return out;
}
