// Wind Shepherd — the pre-flight briefing.
//
// A shepherd reads the sky before she lets the letter go. Before every
// launch the briefing board shows the route as the wind sees it: the
// distance and par, where the thermals stand, where the sink pools, the
// storm band and the headwind, and a hint — never a map pin — for where
// the golden postmark hides. The forecast is computed from the same level
// data the physics flies through, so the board never lies: if it says
// "thermal lanes at 0.9 and 1.7 km", the lift is really there.
//
// The board is drawn, not DOM: it lives on the same canvas as the flight,
// in the parchment-and-ink style of the logbook, and it is a pure
// function of the level, so screenshot presets stay deterministic.

import { villageX } from './levels.js';

const FONT = "'Avenir Next', 'Segoe UI', system-ui, sans-serif";

/** Kilometres with one decimal, the way the board writes distances. */
function km(metres) {
  return `${(metres / 1000).toFixed(1)} km`;
}

/** Compass word for a wind strength, for the forecast line. */
export function windWord(headwind) {
  if (headwind <= 0.4) return 'a kind following breeze';
  if (headwind <= 1.6) return 'a light headwind off the ridge';
  if (headwind <= 3.0) return 'a working headwind — paint low, paint often';
  return 'a hard headwind — ridge lift is your road home';
}

/**
 * The forecast for one route, derived from its weather data.
 * Returns lines the board prints, plus the hazard flags the route cards
 * and the help screen could reuse.
 */
export function forecast(level) {
  const lines = [];
  const thermals = level.thermals || [];
  const sinks = level.sinks || [];
  if (thermals.length) {
    const at = thermals.map((th) => km(th.x)).join(', ');
    const strongest = Math.max(...thermals.map((th) => th.s));
    lines.push({
      mark: '♨',
      head: 'Thermal lanes',
      body: `rising air at ${at} — the strongest lifts ${strongest.toFixed(1)} m/s. `
        + 'Circle your painted gusts inside them and the sky does the climbing.',
    });
  }
  if (sinks.length) {
    const at = sinks.map((sk) => km(sk.x)).join(', ');
    lines.push({
      mark: '⇓',
      head: 'Sink pools',
      body: `the air pours down at ${at}. Cross them high and fast, `
        + 'or spend breath painting a bridge of lift over the top.',
    });
  }
  if (level.peaks && level.peaks.length) {
    const gates = level.peaks.map((pk) => km(pk.x)).join(' and ');
    lines.push({
      mark: '⛰',
      head: 'Stone gates',
      body: `peaks guard the valley at ${gates}. Thread between them, `
        + 'then ride the mountain wave that rolls downwind of the rock.',
    });
  }
  for (const front of level.storms || []) {
    lines.push({
      mark: '⛈',
      head: 'Storm band',
      body: `a front sits between ${km(front.x0)} and ${km(front.x1)}. `
        + 'Long painted winds get torn apart in there — short strokes, close to the wing.',
    });
  }
  lines.push({
    mark: '≋',
    head: 'The wind today',
    body: `${windWord(level.headwind || 0)}. `
      + `Breath par is ${level.breathPar}; the second star wants most of the `
      + `${level.rings.length} rings, the third wants par time on a frugal breath.`,
  });
  return lines;
}

/**
 * A hint for the postmark, phrased the way shepherds pass it on: by what
 * it hangs near, never by coordinates. Computed from the stamp's real
 * position against the route's features.
 */
export function postmarkHint(level) {
  if (!level.stamp) return 'No postmark on this route — just fly it clean.';
  const sx = level.stamp.x;
  const near = (x) => Math.abs(sx - x) < 260;
  const thermal = (level.thermals || []).find((th) => near(th.x));
  if (thermal) {
    return 'The postmark hangs high over a thermal lane. '
      + 'Climb the rising air further than the rings ask you to.';
  }
  const peak = (level.peaks || []).find((pk) => Math.abs(sx - pk.x) < 420);
  if (peak) {
    return 'The postmark waits past a stone gate, where the mountain wave '
      + 'first lifts. Ride the wave crest and look up.';
  }
  if ((level.storms || []).some((front) => sx > front.x0 && sx < front.x1)) {
    return 'The postmark is inside the storm band. Short strokes, '
      + 'a steady nerve, and it is yours.';
  }
  const ring = level.rings.reduce((best, r) =>
    (Math.abs(r.x - sx) < Math.abs(best.x - sx) ? r : best), level.rings[0]);
  if (ring && level.stamp.y > ring.y + 40) {
    return 'The postmark floats above the ring line. '
      + 'The racing line will not find it — climb off it.';
  }
  return 'The postmark sits off the racing line, where only a curious '
    + 'shepherd paints wind. Detour, and look for the gold.';
}

/** One-line route summary for cards and the briefing header. */
export function routeSummary(level) {
  const dist = km(villageX(level));
  const mins = Math.floor(level.par / 60);
  const secs = String(level.par % 60).padStart(2, '0');
  return `${dist} · par ${mins}:${secs} · ${level.rings.length} rings · breath par ${level.breathPar}`;
}

/**
 * How hard the sky is on this route, one to five feathers, scored from
 * the same weather the forecast prints: headwind weighs most, then storm
 * bands, sink pools and stone gates; free thermal lift pays some back.
 * The board shows it so a new shepherd knows which valley to learn in.
 */
export function difficultyFeathers(level) {
  let score = 1;
  score += (level.headwind || 0) * 0.55;
  score += (level.storms || []).length * 0.9;
  score += (level.sinks || []).length * 0.45;
  score += (level.peaks || []).length * 0.35;
  score += Math.max(0, (villageX(level) - 2200) / 900);
  score -= (level.thermals || []).length * 0.22;
  const feathers = Math.max(1, Math.min(5, Math.round(score)));
  const word = ['a learning sky', 'a kind valley', 'a working sky',
    'a stern valley', 'the shepherd\'s trial'][feathers - 1];
  return { feathers, word, label: `${'🪶'.repeat(feathers)}${'·'.repeat(5 - feathers)} ${word}` };
}

/**
 * Draw the briefing board over the route's own sky. The caller owns the
 * launch button; this paints everything else: header, the route profile
 * strip with its weather marked, the forecast lines, and the postmark
 * hint in a sealed-envelope box at the foot.
 */
export function drawBriefing(ctx, level, t) {
  const bx = 190, by = 54, bw = 900, bh = 566;
  ctx.fillStyle = 'rgba(6,14,26,0.55)';
  ctx.fillRect(0, 0, 1280, 720);
  ctx.fillStyle = 'rgba(13,24,40,0.96)';
  ctx.strokeStyle = 'rgba(255,205,120,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 20); ctx.fill(); ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd76a';
  ctx.font = `800 15px ${FONT}`;
  ctx.fillText(`PRE-FLIGHT BRIEFING · 航线简报 · ROUTE ${level.id} OF 8`, 640, by + 40);
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 44px ${FONT}`;
  ctx.fillText(`${level.nameEn} ${level.nameZh}`, 640, by + 88);
  ctx.fillStyle = 'rgba(255,233,187,0.95)';
  ctx.font = `italic 700 17px ${FONT}`;
  ctx.fillText(level.brief, 640, by + 118);
  ctx.fillStyle = 'rgba(190,215,245,0.9)';
  ctx.font = `700 15px ${FONT}`;
  ctx.fillText(`${routeSummary(level)} · ${difficultyFeathers(level).label}`, 640, by + 144);

  drawProfileStrip(ctx, level, bx + 48, by + 168, bw - 96, 74, t);

  let y = by + 282;
  for (const line of forecast(level)) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd76a';
    ctx.font = `800 19px ${FONT}`;
    ctx.fillText(line.mark, bx + 52, y);
    ctx.fillStyle = '#eaf3ff';
    ctx.font = `800 16.5px ${FONT}`;
    ctx.fillText(line.head, bx + 88, y);
    ctx.fillStyle = 'rgba(220,236,252,0.92)';
    ctx.font = `600 14.5px ${FONT}`;
    wrapText(ctx, line.body, bx + 88, y + 21, bw - 150, 19);
    y += 58;
  }

  // The sealed hint: postmark lore, wax-seal red, at the foot of the board.
  const hy = by + bh - 64;
  ctx.fillStyle = 'rgba(122,32,44,0.35)';
  ctx.strokeStyle = 'rgba(255,150,140,0.7)';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.roundRect(bx + 48, hy, bw - 96, 48, 12); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffd9d2';
  ctx.font = `700 14.5px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(`▣ ${postmarkHint(level)}`, bx + 68, hy + 30);
}

/**
 * The route in profile: launch cliff to village green, with thermals as
 * rising curls, sink as falling chevrons, peaks as stone teeth, the storm
 * band shaded, rings as gold dots and the postmark as a gold square —
 * placed by hint, drawn where it truly is, for those who read profiles.
 */
function drawProfileStrip(ctx, level, x, y, w, h, t) {
  const vx = villageX(level);
  const px = (wx) => x + (wx / (vx + 260)) * w;
  const py = (wy) => y + h - (wy / 560) * h;
  ctx.fillStyle = 'rgba(20,38,62,0.9)';
  ctx.strokeStyle = 'rgba(160,195,235,0.45)';
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill(); ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.clip();

  for (const front of level.storms || []) {
    ctx.fillStyle = 'rgba(70,80,120,0.55)';
    ctx.fillRect(px(front.x0), y, px(front.x1) - px(front.x0), h);
    ctx.fillStyle = 'rgba(200,215,245,0.8)';
    ctx.font = `800 11px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('⛈ STORM', (px(front.x0) + px(front.x1)) / 2, y + 16);
  }

  // Terrain silhouette along the bottom of the strip.
  ctx.fillStyle = 'rgba(46,94,66,0.95)';
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  for (let wx = 0; wx <= vx + 260; wx += 60) {
    ctx.lineTo(px(wx), py(profileGround(level, wx)));
  }
  ctx.lineTo(x + w, y + h);
  ctx.closePath(); ctx.fill();

  for (const pk of level.peaks || []) {
    ctx.fillStyle = 'rgba(96,104,128,0.98)';
    ctx.beginPath();
    ctx.moveTo(px(pk.x - pk.w), y + h);
    ctx.lineTo(px(pk.x), py(pk.h));
    ctx.lineTo(px(pk.x + pk.w), y + h);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(240,246,255,0.95)';
    ctx.beginPath();
    ctx.moveTo(px(pk.x - pk.w * 0.22), py(pk.h * 0.8));
    ctx.lineTo(px(pk.x), py(pk.h));
    ctx.lineTo(px(pk.x + pk.w * 0.22), py(pk.h * 0.8));
    ctx.closePath(); ctx.fill();
  }

  ctx.lineWidth = 2;
  for (const th of level.thermals || []) {
    ctx.strokeStyle = 'rgba(255,190,90,0.9)';
    const cx = px(th.x);
    const sway = Math.sin(t * 1.6 + th.x * 0.01) * 3;
    ctx.beginPath();
    ctx.moveTo(cx - 7, y + h - 8);
    ctx.quadraticCurveTo(cx + sway, y + h * 0.55, cx - 4, y + 14);
    ctx.moveTo(cx + 7, y + h - 8);
    ctx.quadraticCurveTo(cx + sway + 4, y + h * 0.55, cx + 5, y + 14);
    ctx.stroke();
  }
  for (const sk of level.sinks || []) {
    ctx.strokeStyle = 'rgba(140,190,255,0.85)';
    const cx = px(sk.x);
    for (let i = 0; i < 3; i++) {
      const cy = y + 16 + i * 18;
      ctx.beginPath();
      ctx.moveTo(cx - 8, cy);
      ctx.lineTo(cx, cy + 7);
      ctx.lineTo(cx + 8, cy);
      ctx.stroke();
    }
  }

  for (const ring of level.rings) {
    ctx.strokeStyle = '#ffd76a';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(px(ring.x), py(ring.y), 5.5, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (level.stamp) {
    ctx.fillStyle = '#ffcf5e';
    ctx.strokeStyle = '#fff3cf';
    ctx.lineWidth = 1.2;
    const sx = px(level.stamp.x), sy = py(level.stamp.y);
    ctx.beginPath(); ctx.roundRect(sx - 6, sy - 6, 12, 12, 2.5); ctx.fill(); ctx.stroke();
  }

  // Launch tower and village, the two ends of every letter's road.
  ctx.fillStyle = '#ffe9bb';
  ctx.font = `800 12px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('✈ LAUNCH', px(60), y + 16);
  ctx.textAlign = 'right';
  ctx.fillText('⌂ VILLAGE', px(vx + 120), y + 16);
  ctx.restore();
}

/** Ground height for the profile strip, peaks excluded (drawn as teeth). */
function profileGround(level, wx) {
  const vx = villageX(level);
  if (wx > vx - 160) return 46;
  const rolling = 96 + 54 * Math.sin(wx * 0.0016 + level.id * 1.7)
    + 30 * Math.sin(wx * 0.0042 + level.id);
  const cliff = wx < 420 ? (420 - wx) * 0.55 : 0;
  return Math.max(52, rolling + cliff);
}

/** Word-wrap a forecast body into the board's measure. */
function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, cy);
      line = word;
      cy += lineHeight;
    } else {
      line = trial;
    }
  }
  if (line) ctx.fillText(line, x, cy);
}
