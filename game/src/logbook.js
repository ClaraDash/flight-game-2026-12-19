// The shepherd's logbook: every flight is written down. Persistent career
// stats (flights, deliveries, rings, postmarks, best score per route),
// twelve achievements that reward flying the wind well rather than merely
// finishing, and the logbook screen that shows them. Stored in localStorage
// beside the stars; every read and write is guarded so private-mode browsers
// and the Node self-tests can use the pure parts without a window.

const LOG_KEY = 'wind-shepherd-logbook-v1';

/**
 * Achievements: id, name, the deed in one line, and a predicate over the
 * career log plus the flight that just ended. Ordered roughly by difficulty
 * so the logbook reads as a ladder.
 */
export const ACHIEVEMENTS = [
  { id: 'first-letter', icon: '✉', name: 'First Letter', deed: 'Deliver your first letter',
    test: (log) => log.deliveries >= 1 },
  { id: 'ring-threader', icon: '◎', name: 'Ring Threader', deed: 'Thread every ring on one route',
    test: (log, f) => f && f.rings === f.ringsTotal && f.ringsTotal > 0 },
  { id: 'postmark-hunter', icon: '▣', name: 'Postmark Hunter', deed: 'Collect a golden postmark stamp',
    test: (log) => log.stamps >= 1 },
  { id: 'soft-hands', icon: '🪶', name: 'Soft Hands', deed: 'Deliver with a 90% soft arrival',
    test: (log, f) => f && f.delivered && f.softness >= 0.9 },
  { id: 'breath-miser', icon: '🌬', name: 'Breath Miser', deed: 'Deliver spending under half the breath par',
    test: (log, f) => f && f.delivered && f.breathUsed <= f.breathPar * 0.5 },
  { id: 'storm-rider', icon: '⛈', name: 'Storm Rider', deed: 'Deliver through the Storm Front',
    test: (log, f) => f && f.delivered && f.levelId === 5 },
  { id: 'night-owl', icon: '🦉', name: 'Night Owl', deed: 'Deliver the Night Mail by moonlight',
    test: (log, f) => f && f.delivered && f.levelId === 6 },
  { id: 'ridge-runner', icon: '≋', name: 'Ridge Runner', deed: 'Beat the headwind on the Ridge',
    test: (log, f) => f && f.delivered && f.levelId === 7 },
  { id: 'full-satchel', icon: '🎒', name: 'Full Satchel', deed: 'Collect postmarks on four routes',
    test: (log) => log.stamps >= 4 },
  { id: 'three-star-shepherd', icon: '★', name: 'Three-Star Shepherd', deed: 'Earn three stars on any route',
    test: (log, f) => f && f.stars >= 3 },
  { id: 'valley-postmaster', icon: '🏠', name: 'Valley Postmaster', deed: 'Deliver on all eight routes',
    test: (log) => log.routesDelivered.length >= 8 },
  { id: 'grand-shepherd', icon: '👑', name: 'Grand Shepherd', deed: 'Every postmark, every route, 18+ stars',
    test: (log) => log.stamps >= 8 && log.routesDelivered.length >= 8 && log.totalStars >= 18 },
];

export function emptyLog() {
  return {
    flights: 0, deliveries: 0, crashes: 0, forced: 0, lost: 0,
    rings: 0, stamps: 0, stampRoutes: [], routesDelivered: [],
    bestScore: {}, totalStars: 0, unlocked: [], lastFlight: null,
  };
}

export function loadLog() {
  try {
    const raw = localStorage.getItem(LOG_KEY);
    if (!raw) return emptyLog();
    return { ...emptyLog(), ...JSON.parse(raw) };
  } catch {
    return emptyLog();
  }
}

export function saveLog(log) {
  try { localStorage.setItem(LOG_KEY, JSON.stringify(log)); } catch { /* private mode */ }
}

/**
 * Write one finished flight into the log. `flight` carries the route id,
 * result, rings, stamp, stars, score and the par figures the achievement
 * predicates read. Returns the achievements this flight newly unlocked.
 */
export function recordFlight(log, flight) {
  log.flights += 1;
  if (flight.delivered) {
    log.deliveries += 1;
    if (!log.routesDelivered.includes(flight.levelId)) {
      log.routesDelivered.push(flight.levelId);
      log.routesDelivered.sort((a, b) => a - b);
    }
  } else if (flight.result === 'crashed') log.crashes += 1;
  else if (flight.result === 'forced') log.forced += 1;
  else log.lost += 1;
  log.rings += flight.rings || 0;
  if (flight.stamp && !log.stampRoutes.includes(flight.levelId)) {
    log.stampRoutes.push(flight.levelId);
    log.stampRoutes.sort((a, b) => a - b);
    log.stamps = log.stampRoutes.length;
  }
  const prevBest = log.bestScore[flight.levelId] || 0;
  if (flight.scoreTotal > prevBest) log.bestScore[flight.levelId] = flight.scoreTotal;
  log.lastFlight = {
    levelId: flight.levelId, result: flight.result,
    rings: flight.rings, stars: flight.stars, score: flight.scoreTotal,
  };
  const newly = [];
  for (const ach of ACHIEVEMENTS) {
    if (log.unlocked.includes(ach.id)) continue;
    let earned = false;
    try { earned = !!ach.test(log, flight); } catch { earned = false; }
    if (earned) {
      log.unlocked.push(ach.id);
      newly.push(ach);
    }
  }
  saveLog(log);
  return newly;
}

/** Career totals the title screen and logbook header both show. */
export function logSummary(log) {
  const bestTotal = Object.values(log.bestScore).reduce((a, b) => a + b, 0);
  return {
    flights: log.flights,
    deliveries: log.deliveries,
    deliveryRate: log.flights ? Math.round((log.deliveries / log.flights) * 100) : 0,
    rings: log.rings,
    stamps: log.stamps,
    routesDelivered: log.routesDelivered.length,
    achievements: log.unlocked.length,
    achievementsTotal: ACHIEVEMENTS.length,
    bestTotal,
  };
}

const FONT = '"Segoe UI", system-ui, "Noto Sans CJK SC", sans-serif';

function logPanel(ctx, x, y, w, h, alpha = 0.94) {
  ctx.fillStyle = `rgba(10,20,36,${alpha})`;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,220,150,0.4)';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.stroke();
}

/**
 * The logbook screen: career totals across the top, the twelve achievements
 * as a two-column ladder (earned ones lit, the rest dimmed with their deed
 * still readable so the next goal is always visible), and per-route best
 * scores with postmark ticks along the bottom. Buttons are the app's job;
 * this draws only the page.
 */
export function drawLogbook(ctx, log, levels, starsByRoute) {
  ctx.fillStyle = 'rgba(5,12,24,0.82)';
  ctx.fillRect(0, 0, 1280, 720);
  logPanel(ctx, 120, 40, 1040, 640);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 40px ${FONT}`;
  ctx.fillText('SHEPHERD’S LOGBOOK 飞行日志', 640, 98);
  ctx.fillStyle = '#ffe9bb';
  ctx.font = `italic 700 17px ${FONT}`;
  ctx.fillText('Every letter, every ring, every gust — written down.', 640, 126);

  const s = logSummary(log);
  const totals = [
    ['✈ Flights', String(s.flights)],
    ['✉ Delivered', `${s.deliveries} (${s.deliveryRate}%)`],
    ['◎ Rings', String(s.rings)],
    ['▣ Postmarks', `${s.stamps}/8`],
    ['🏠 Routes', `${s.routesDelivered}/8`],
    ['🏆 Best total', String(s.bestTotal)],
  ];
  totals.forEach(([label, value], i) => {
    const x = 196 + i * 178;
    ctx.fillStyle = 'rgba(190,215,245,0.85)';
    ctx.font = `700 13.5px ${FONT}`;
    ctx.fillText(label, x, 162);
    ctx.fillStyle = '#fff3d6';
    ctx.font = `800 23px ${FONT}`;
    ctx.fillText(value, x, 192);
  });
  ctx.strokeStyle = 'rgba(255,220,150,0.3)';
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(160, 212); ctx.lineTo(1120, 212); ctx.stroke();

  // Achievement ladder, two columns of six.
  ACHIEVEMENTS.forEach((ach, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = 164 + col * 492;
    const y = 232 + row * 56;
    const earned = log.unlocked.includes(ach.id);
    ctx.fillStyle = earned ? 'rgba(255,205,90,0.16)' : 'rgba(120,140,170,0.1)';
    ctx.beginPath(); ctx.roundRect(x, y, 464, 46, 10); ctx.fill();
    ctx.strokeStyle = earned ? 'rgba(255,205,90,0.65)' : 'rgba(150,170,200,0.3)';
    ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.roundRect(x, y, 464, 46, 10); ctx.stroke();
    ctx.textAlign = 'left';
    ctx.font = `800 21px ${FONT}`;
    ctx.fillStyle = earned ? '#ffd76a' : 'rgba(170,190,215,0.55)';
    ctx.fillText(ach.icon, x + 14, y + 31);
    ctx.font = `800 16.5px ${FONT}`;
    ctx.fillStyle = earned ? '#ffffff' : 'rgba(200,218,240,0.62)';
    ctx.fillText(ach.name, x + 52, y + 21);
    ctx.font = `600 13px ${FONT}`;
    ctx.fillStyle = earned ? 'rgba(255,233,187,0.92)' : 'rgba(170,190,215,0.55)';
    ctx.fillText(ach.deed, x + 52, y + 39);
    ctx.textAlign = 'right';
    ctx.font = `800 15px ${FONT}`;
    ctx.fillStyle = earned ? '#aef2c0' : 'rgba(150,170,200,0.45)';
    ctx.fillText(earned ? '✓ EARNED' : '—', x + 448, y + 29);
  });

  // Per-route best scores, stars and postmark ticks.
  const baseY = 586;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffe9bb';
  ctx.font = `800 15px ${FONT}`;
  ctx.fillText('ROUTE BESTS', 164, baseY);
  levels.forEach((level, i) => {
    const x = 164 + i * 124;
    const best = log.bestScore[level.id] || 0;
    const stars = starsByRoute[level.id] || 0;
    const stamped = log.stampRoutes.includes(level.id);
    ctx.fillStyle = 'rgba(225,240,255,0.9)';
    ctx.font = `700 12.5px ${FONT}`;
    ctx.fillText(`${level.id}. ${level.nameZh}`, x, baseY + 22);
    ctx.fillStyle = best ? '#ffd76a' : 'rgba(160,180,205,0.6)';
    ctx.font = `800 16px ${FONT}`;
    ctx.fillText(best ? String(best) : '—', x, baseY + 44);
    ctx.font = `700 13px ${FONT}`;
    ctx.fillStyle = '#ffd76a';
    ctx.fillText('★'.repeat(stars) + '☆'.repeat(3 - stars), x, baseY + 64);
    ctx.fillStyle = stamped ? '#aef2c0' : 'rgba(160,180,205,0.5)';
    ctx.fillText(stamped ? '▣ stamp' : '▢ stamp', x + 52, baseY + 64);
  });
}

/**
 * Achievement toast: a parchment slip that slides in at the top of the
 * screen when a deed is earned mid-flight or on the end screen. `age` is
 * seconds since unlock; the slip holds, then fades.
 */
export function drawAchievementToast(ctx, ach, age) {
  if (!ach || age < 0 || age > 4.6) return;
  const slide = Math.min(1, age / 0.45);
  const fade = age > 3.9 ? Math.max(0, 1 - (age - 3.9) / 0.7) : 1;
  const w = 470;
  const x = 640 - w / 2;
  const y = -86 + slide * 104;
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.fillStyle = 'rgba(253,246,227,0.97)';
  ctx.beginPath(); ctx.roundRect(x, y, w, 72, 12); ctx.fill();
  ctx.strokeStyle = '#b98a3c';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x, y, w, 72, 12); ctx.stroke();
  ctx.setLineDash([5, 5]);
  ctx.strokeStyle = 'rgba(185,138,60,0.55)';
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.roundRect(x + 6, y + 6, w - 12, 60, 9); ctx.stroke();
  ctx.setLineDash([]);
  ctx.textAlign = 'left';
  ctx.font = `800 27px ${FONT}`;
  ctx.fillStyle = '#b98a3c';
  ctx.fillText(ach.icon, x + 20, y + 47);
  ctx.fillStyle = '#7a5a20';
  ctx.font = `800 12.5px ${FONT}`;
  ctx.fillText('ACHIEVEMENT EARNED 成就达成', x + 64, y + 26);
  ctx.fillStyle = '#3a2c14';
  ctx.font = `900 21px ${FONT}`;
  ctx.fillText(ach.name, x + 64, y + 52);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(122,90,32,0.85)';
  ctx.font = `600 13px ${FONT}`;
  ctx.fillText(ach.deed, x + w - 18, y + 52);
  ctx.restore();
}

/** Rank title from career totals, shown on the title screen. */
export function shepherdRank(log) {
  const s = logSummary(log);
  if (s.achievements >= 12) return 'Grand Shepherd 大驭风者';
  if (s.routesDelivered >= 8) return 'Valley Postmaster 山谷邮政长';
  if (s.deliveries >= 12) return 'Seasoned Shepherd 熟练驭风者';
  if (s.deliveries >= 5) return 'Mail Shepherd 驭风信使';
  if (s.deliveries >= 1) return 'Apprentice Shepherd 见习信使';
  return 'New Shepherd 新手驭风者';
}
