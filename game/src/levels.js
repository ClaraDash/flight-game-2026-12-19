// The 8 mail routes of Wind Shepherd （驭风信使） and the terrain model.
// A route is pure data: hills, canyon peaks, wind zones (thermals, sink,
// storm fronts, headwind), golden rings to thread, and a village to deliver
// to. Terrain height is a closed-form function of x, so physics, rendering
// and self-tests all read the same ground.
import { clamp, lerp, smoothstep } from './rng.js';

export const PALETTES = {
  dawn:  { sky: ['#35507e', '#93a8c4', '#f8c98a'], sun: '#ffd9a0', sunY: 0.5, far: '#7186a8', mid: '#546e8e', near: '#3a5a58', ground: ['#7fae62', '#3c6b3f'], cloud: 'rgba(255,244,230,0.85)', night: 0, stars: 0.15, rain: 0 },
  day:   { sky: ['#3a7bd5', '#7ec3ee', '#dff3ff'], sun: '#fff3c4', sunY: 0.18, far: '#8fb6d9', mid: '#6d9cc4', near: '#4a7ba6', ground: ['#8fce6a', '#47854a'], cloud: 'rgba(255,255,255,0.92)', night: 0, stars: 0, rain: 0 },
  noon:  { sky: ['#2f6fd0', '#6fb7f2', '#e8f7ff'], sun: '#ffffff', sunY: 0.1, far: '#93bade', mid: '#74a5cc', near: '#5183b0', ground: ['#97d46e', '#4c8a4c'], cloud: 'rgba(255,255,255,0.95)', night: 0, stars: 0, rain: 0 },
  dusk:  { sky: ['#3b2d5e', '#a85d7a', '#f49c5c'], sun: '#ffb37a', sunY: 0.7, far: '#6b557f', mid: '#54426e', near: '#3d3055', ground: ['#6f9a58', '#33543a'], cloud: 'rgba(255,205,180,0.8)', night: 0.25, stars: 0.3, rain: 0 },
  storm: { sky: ['#232b3a', '#45536b', '#7c8aa0'], sun: '#cfd8e6', sunY: 0.3, far: '#3d4a61', mid: '#323f55', near: '#26334a', ground: ['#5d8a5c', '#2e4f38'], cloud: 'rgba(52,62,82,0.95)', night: 0.45, stars: 0, rain: 1 },
  night: { sky: ['#060d24', '#12264d', '#274a73'], sun: '#f4f0dc', sunY: 0.2, far: '#1c3157', mid: '#162845', near: '#101f38', ground: ['#3f6b4c', '#1d3a2c'], cloud: 'rgba(120,150,200,0.35)', night: 1, stars: 1, rain: 0 },
  ember: { sky: ['#2a2148', '#8a4a6e', '#f2824f'], sun: '#ff9e5e', sunY: 0.78, far: '#5e4a72', mid: '#483a60', near: '#342a4c', ground: ['#649052', '#2c4a34'], cloud: 'rgba(255,190,160,0.75)', night: 0.4, stars: 0.45, rain: 0 },
};

const R = (x, y) => ({ x, y });
const T = (x, w, s) => ({ x, w, s });          // thermal: rising column
const S = (x, w, s) => ({ x, w, s });          // sink: descending air

export const LEVELS = [
  {
    id: 1, nameEn: 'Dawn Post', nameZh: '晨光邮路', palette: 'dawn', seed: 101,
    brief: 'A gentle first valley. Paint the wind, thread the rings, land soft.',
    length: 2500, base: 90, startH: 210, villageH: 96,
    hills: [[34, 1500, 0.4], [18, 700, 2.1], [8, 330, 4.0]], peaks: [],
    rings: [R(620, 300), R(1150, 262), R(1700, 318), R(2120, 240)],
    thermals: [T(1450, 130, 4.5)], sinks: [], storms: [], headwind: 0,
    stamp: R(1450, 398), // golden postmark: high over the thermal, off the racing line
    par: 95, breathPar: 480, hint: 'Drag upward beneath the glider to paint a rising gust.',
  },
  {
    id: 2, nameEn: 'Thermal Fields', nameZh: '热气流原野', palette: 'day', seed: 202,
    brief: 'Sun-warmed fields breathe upward. Ride the free lift, save your breath.',
    length: 3000, base: 84, startH: 205, villageH: 92,
    hills: [[30, 1700, 1.2], [16, 640, 0.3], [7, 300, 2.8]], peaks: [],
    rings: [R(560, 288), R(1080, 356), R(1560, 300), R(2080, 368), R(2520, 272)],
    thermals: [T(1080, 150, 6.5), T(2080, 150, 6.5), T(1600, 110, 4.5)], sinks: [], storms: [], headwind: 0,
    stamp: R(1830, 436),
    par: 135, breathPar: 760, hint: 'Circling birds mark a thermal — the air there climbs for free.',
  },
  {
    id: 3, nameEn: 'The Long Sink', nameZh: '长沉谷', palette: 'noon', seed: 303,
    brief: 'Cold air pours off the plateau and drags you down. Paint hard, paint early.',
    length: 3200, base: 96, startH: 230, villageH: 100,
    hills: [[38, 1600, 2.6], [15, 580, 1.4], [6, 280, 0.9]], peaks: [],
    rings: [R(600, 330), R(1200, 280), R(1800, 340), R(2380, 286), R(2820, 320)],
    thermals: [T(1500, 110, 5)], sinks: [S(950, 260, 5.5), S(2150, 300, 6.5)], storms: [], headwind: 0.6,
    stamp: R(1520, 416),
    par: 125, breathPar: 460, hint: 'Blue downward streaks are sink. Cross them high and fast.',
  },
  {
    id: 4, nameEn: 'Canyon Run', nameZh: '峡谷穿行', palette: 'dusk', seed: 404,
    brief: 'Thread the stone gates at dusk. The rings sit in the only gaps there are.',
    length: 3300, base: 110, startH: 250, villageH: 104,
    hills: [[26, 1400, 0.8], [12, 520, 3.3]],
    peaks: [{ x: 950, w: 190, h: 235 }, { x: 1750, w: 210, h: 265 }, { x: 2550, w: 180, h: 225 }],
    rings: [R(620, 330), R(1330, 300), R(2140, 336), R(2920, 286)],
    thermals: [T(1330, 120, 5.5), T(2140, 120, 5.5)], sinks: [], storms: [], headwind: 0,
    stamp: R(1750, 478), // over the middle stone gate: climb or go without
    par: 150, breathPar: 770, hint: 'Paint a tailwind before each gate — speed is altitude you can spend.',
  },
  {
    id: 5, nameEn: 'Storm Front', nameZh: '风暴前线', palette: 'storm', seed: 505,
    brief: 'A front is crossing the valley. Gusts shove, rain stings, mail still flies.',
    length: 3400, base: 92, startH: 235, villageH: 98,
    hills: [[36, 1500, 1.9], [17, 610, 0.6], [8, 310, 5.1]], peaks: [{ x: 2900, w: 200, h: 120 }],
    rings: [R(640, 322), R(1280, 272), R(1920, 348), R(2540, 292), R(3000, 330)],
    thermals: [T(2250, 120, 5)], sinks: [S(1600, 240, 5)],
    storms: [{ x0: 1050, x1: 1750, s: 1 }, { x0: 2350, x1: 3050, s: 1.35 }], headwind: 1.2,
    stamp: R(2250, 438), // in the calm eye between the two fronts
    par: 135, breathPar: 680, hint: 'In a storm, short strokes. Long painted winds get torn apart.',
  },
  {
    id: 6, nameEn: 'Night Mail', nameZh: '夜航信使', palette: 'night', seed: 606,
    brief: 'Fly by moonlight to a village of lit windows. Rings glow; so does home.',
    length: 3100, base: 88, startH: 220, villageH: 94,
    hills: [[32, 1550, 3.4], [14, 590, 1.1], [6, 290, 2.2]], peaks: [],
    rings: [R(580, 306), R(1150, 262), R(1720, 330), R(2280, 278), R(2720, 312)],
    thermals: [T(1450, 130, 5), T(2500, 110, 4.5)], sinks: [S(2000, 220, 4.5)], storms: [], headwind: 0,
    stamp: R(1980, 412),
    par: 125, breathPar: 620, hint: 'Your painted wind glows at night — trust the streamlines.',
  },
  {
    id: 7, nameEn: 'Headwind Ridge', nameZh: '逆风山脊', palette: 'day', seed: 707,
    brief: 'The ridge wind blows in your face all the way. Hug the slopes, steal their lift.',
    length: 3500, base: 120, startH: 265, villageH: 108,
    hills: [[44, 1300, 0.2], [18, 540, 2.4], [7, 260, 1.6]],
    peaks: [{ x: 1400, w: 260, h: 150 }, { x: 2450, w: 240, h: 170 }],
    rings: [R(650, 352), R(1250, 318), R(1850, 372), R(2450, 330), R(3050, 300)],
    thermals: [T(1850, 120, 5.5)], sinks: [], storms: [], headwind: 3.4,
    stamp: R(2150, 456),
    par: 150, breathPar: 780, hint: 'Ridge lift: where the headwind meets a slope, the air itself climbs.',
  },
  {
    id: 8, nameEn: "The Shepherd's Trial", nameZh: '驭风试炼', palette: 'ember', seed: 808,
    brief: 'Sink, storm, canyon and nightfall in one route. The last letter of the day.',
    length: 4300, base: 104, startH: 260, villageH: 102,
    hills: [[40, 1450, 1.5], [16, 560, 4.2], [7, 270, 0.5]],
    peaks: [{ x: 1500, w: 200, h: 240 }, { x: 3300, w: 220, h: 230 }],
    rings: [R(620, 344), R(1180, 296), R(1900, 356), R(2520, 300), R(3120, 352), R(3780, 292)],
    thermals: [T(1900, 130, 6), T(3450, 120, 5)], sinks: [S(900, 240, 5.5), S(2750, 260, 6)],
    storms: [{ x0: 2200, x1: 2950, s: 1.2 }], headwind: 1.6,
    stamp: R(2820, 446),
    par: 185, breathPar: 1000, hint: 'Everything you have learned, in one sky. Breathe with the valley.',
  },
];

export const villageX = (level) => level.length - 300;
export const launchX = () => 90;

/** Ground height (metres) at world x. Flat at the launch cliff and village. */
export function terrainHeight(level, x) {
  let h = level.base;
  for (const [amp, wl, phase] of level.hills) h += amp * Math.sin((2 * Math.PI * x) / wl + phase);
  for (const p of level.peaks) {
    const d = (x - p.x) / p.w;
    h += p.h * Math.exp(-d * d);
  }
  // Launch plateau on the left, village green on the right, a back hill beyond.
  h = lerp(level.startH, h, smoothstep(120, 340, x));
  const vx = villageX(level);
  h = lerp(h, level.villageH, smoothstep(vx - 300, vx - 90, x));
  const beyond = smoothstep(vx + 430, vx + 800, x);
  h = lerp(h, level.villageH + 190, beyond);
  return h;
}

export function terrainSlope(level, x) {
  const e = 6;
  return (terrainHeight(level, x + e) - terrainHeight(level, x - e)) / (2 * e);
}

/** Ambient wind (thermals, sink, headwind, ridge lift, storm gusts) at a point. */
export function ambientWind(level, x, y, t) {
  let wx = -level.headwind;
  let wy = 0;
  for (const th of level.thermals) {
    const d = (x - th.x) / th.w;
    if (Math.abs(d) < 2.2) wy += th.s * Math.exp(-d * d) * clamp((y - terrainHeight(level, x)) / 60, 0.25, 1);
  }
  for (const sk of level.sinks) {
    const d = (x - sk.x) / sk.w;
    if (Math.abs(d) < 2.2) wy -= sk.s * Math.exp(-d * d);
  }
  // Ridge lift: headwind deflected up a windward slope.
  if (level.headwind > 0.5) {
    const slope = terrainSlope(level, x);
    const agl = y - terrainHeight(level, x);
    if (slope > 0.04 && agl < 150) wy += level.headwind * slope * 2.6 * (1 - agl / 150);
  }
  // Mountain wave: air that spilled over a peak keeps oscillating downwind,
  // so bands of gentle lift and sink alternate past every stone gate. The
  // wave is strongest a few hundred metres up, where the stamp detours fly.
  for (const peak of level.peaks) {
    const downwind = x - peak.x;
    if (downwind < 60 || downwind > 1150) continue;
    const agl = y - terrainHeight(level, x);
    const band = Math.sin((downwind - 60) * 0.0115);
    const envelope = Math.exp(-downwind / 950) * clamp(agl / 220, 0.15, 1);
    wy += band * 2.9 * envelope * (0.6 + level.headwind * 0.22);
    wx += Math.cos((downwind - 60) * 0.0115) * 0.9 * envelope;
  }
  for (const st of level.storms) {
    if (x > st.x0 && x < st.x1) {
      const edge = smoothstep(st.x0, st.x0 + 160, x) * (1 - smoothstep(st.x1 - 160, st.x1, x));
      wx += Math.sin(t * 0.9 + x * 0.004) * 4.2 * st.s * edge - 1.6 * st.s * edge;
      wy += Math.sin(t * 1.7 + x * 0.011 + y * 0.006) * 3.4 * st.s * edge;
    }
  }
  return { x: wx, y: wy };
}
