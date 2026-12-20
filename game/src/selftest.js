// Self-tests shared by tests/selftest.mjs (Node) and ?test=1 in the browser.
// They fly the real physics: still-air glide, stall, painted gusts, the mail
// drop, and a crude autopilot that paints wind the way a player would and
// must deliver on the opening routes and reach the village on all eight.
import { LEVELS, PALETTES, ambientWind, terrainHeight, villageX } from './levels.js';
import { ageGusts, energyHeight, glideRatio, mailDrop, makeGust, newFlight, paintedWind, ringHit, stampHit, starRating, stepGlider, touchdown } from './physics.js';
import { ACHIEVEMENTS, emptyLog, logSummary, recordFlight, shepherdRank } from './logbook.js';
import { difficultyFeathers, forecast, postmarkHint, routeSummary, windWord } from './briefing.js';
import { DEFAULT_VIEW, chaseGustVelocity, chaseProject, chaseRingRadius, gliderScreenPos, nextView } from './chase.js';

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

  // Golden postmarks: one per route, floating clear, collectable by a pass.
  check('every route hides one postmark stamp clear of the terrain',
    LEVELS.every((l) => l.stamp && l.stamp.y > terrainHeight(l, l.stamp.x) + 45
      && l.stamp.x > 400 && l.stamp.x < villageX(l)));
  check('stamp hit detection is swept and forgiving',
    stampHit(L1, L1.stamp.x - 90, L1.stamp.y, L1.stamp.x + 90, L1.stamp.y)
    && !stampHit(L1, L1.stamp.x - 90, L1.stamp.y + 120, L1.stamp.x + 90, L1.stamp.y + 120));

  // Mountain wave: downwind of a canyon peak the air alternates lift/sink.
  // Sampled on a thermal-free copy so the wave stands alone.
  const canyon = { ...LEVELS[3], thermals: [], sinks: [] };
  let waveUp = -99, waveDown = 99;
  for (let x = 1750 + 80; x < 1750 + 1100; x += 20) {
    const w = ambientWind(canyon, x, 430, 0);
    waveUp = Math.max(waveUp, w.y);
    waveDown = Math.min(waveDown, w.y);
  }
  check(`mountain wave alternates past the gates (${waveDown.toFixed(1)}..${waveUp.toFixed(1)} m/s)`,
    waveUp > 0.8 && waveDown < -0.8);

  // Braided gusts: painting over fresh strokes carries further.
  const single = [makeGust(0, 0, 120, 0, 0, 11)];
  const braided = [makeGust(0, 0, 120, 0, 0, 11), makeGust(0, 6, 120, 6, 0, 11),
    makeGust(0, -6, 120, -6, 0, 11)];
  check('braided fresh gusts out-carry a single stroke',
    paintedWind(braided, 60, 0).y > paintedWind(single, 60, 0).y * 1.08);

  // Energy height and glide ratio read the flight honestly.
  const energy = newFlight(L1);
  check('energy height trades speed for altitude',
    energyHeight(energy) > energy.y + 15 && energyHeight(energy) < energy.y + 26);
  check('glide ratio: climbing reads as unbounded, sinking as a ratio',
    glideRatio({ vx: 20, vy: 1.5 }) === 99
    && glideRatio({ vx: 20, vy: -2.5 }) > 7.5 && glideRatio({ vx: 20, vy: -2.5 }) < 8.5);

  // Logbook: flights accumulate, achievements unlock once, ranks climb.
  const log = emptyLog();
  const first = recordFlight(log, {
    levelId: 1, result: 'delivered', delivered: true, rings: 4, ringsTotal: 4,
    stamp: true, stars: 3, scoreTotal: 2400, breathUsed: 200, breathPar: 480, softness: 0.95,
  });
  const again = recordFlight(log, {
    levelId: 1, result: 'delivered', delivered: true, rings: 4, ringsTotal: 4,
    stamp: true, stars: 3, scoreTotal: 2100, breathUsed: 200, breathPar: 480, softness: 0.95,
  });
  check('logbook records flights and unlocks each achievement once',
    log.flights === 2 && log.deliveries === 2 && log.stamps === 1
    && first.length >= 4 && again.length === 0
    && log.bestScore[1] === 2400);
  check('logbook summary and rank follow the career',
    logSummary(log).deliveryRate === 100
    && ACHIEVEMENTS.length === 12
    && shepherdRank(log).includes('Apprentice')
    && shepherdRank(emptyLog()).includes('New Shepherd'));

  // Briefing board: the forecast is computed from the level data itself,
  // so it can never promise lift that is not there.
  check('briefing forecast names every route\'s real weather',
    LEVELS.every((l) => {
      const heads = forecast(l).map((f) => f.head);
      return heads.includes('The wind today')
        && (l.thermals.length === 0 || heads.includes('Thermal lanes'))
        && (!(l.storms || []).length || heads.includes('Storm band'))
        && (!l.peaks?.length || heads.includes('Stone gates'));
    }));
  check('postmark hints guide without giving coordinates',
    LEVELS.every((l) => {
      const hint = postmarkHint(l);
      return hint.length > 30 && !/\d{3,}/.test(hint);
    }));
  check('wind words and route summaries read like a forecast',
    windWord(0).includes('breeze') && windWord(4).includes('hard headwind')
    && routeSummary(LEVELS[0]).includes('par 1:35'));
  check('difficulty feathers climb from the learning valley to the Trial',
    difficultyFeathers(LEVELS[0]).feathers <= 2
    && difficultyFeathers(LEVELS[7]).feathers >= 4
    && LEVELS.every((l) => difficultyFeathers(l).feathers >= 1
      && difficultyFeathers(l).feathers <= 5));

  // Chase camera: rings shrink monotonically with distance, higher points
  // project higher, the glider stays framed, and C toggles the two views.
  const radii = [0, 150, 400, 1000, 2000].map((dz) => chaseRingRadius(dz));
  check('chase rings shrink monotonically with distance ahead',
    radii.every((r, i) => i === 0 || r < radii[i - 1]) && radii[1] > 55 && radii[4] < 24);
  const chaseFlight = { ...newFlight(L1), x: 1000, y: 330, vy: 0, pitch: 0, windY: 0 };
  const nearRing = chaseProject(chaseFlight, 1220, 300, 0);
  const farRing = chaseProject(chaseFlight, 2000, 300, 0);
  const highPoint = chaseProject(chaseFlight, 1400, 430, 0);
  const lowPoint = chaseProject(chaseFlight, 1400, 180, 0);
  check('chase projection centres the route and lifts altitude up-screen',
    Math.abs(nearRing.sx - 640) < 1 && farRing.scale < nearRing.scale
    && highPoint.sy < lowPoint.sy && nearRing.sy > 200 && nearRing.sy < 620);
  check('chase glider stays in frame across climb, dive and painted lift',
    [-8, -3, 0, 3, 8].every((vy) => {
      const pos = gliderScreenPos({ ...chaseFlight, vy, windY: vy * 1.4 }, 2);
      return pos.x > 330 && pos.x < 950 && pos.y > 330 && pos.y < 580;
    }));
  check('chase is the default view and C toggles chase/side',
    DEFAULT_VIEW === 'chase' && nextView('chase') === 'side' && nextView('side') === 'chase');
  check('chase drags map to wind: up lifts, down sinks, right tailwinds, left headwinds',
    chaseGustVelocity(0, -60).vy > 8 && chaseGustVelocity(0, 60).vy < -8
    && chaseGustVelocity(70, 0).vx > 10 && chaseGustVelocity(-70, 0).vx < -4
    && chaseGustVelocity(40, -40).vx > 0 && chaseGustVelocity(40, -40).vy > 0);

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
