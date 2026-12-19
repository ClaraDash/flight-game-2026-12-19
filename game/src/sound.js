// WebAudio synth sound: wind rush that follows airspeed, ring chimes,
// stall warning, delivery fanfare. No audio files, no network.
let ctx = null;
let windGain = null;
let windFilter = null;
let muted = false;

export function initSound() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    // Looping filtered noise = the wind over the wing.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.03 * w) / 1.03; data[i] = last * 3.2; }
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass'; windFilter.frequency.value = 480; windFilter.Q.value = 0.7;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    src.connect(windFilter).connect(windGain).connect(ctx.destination);
    src.start();
  } catch { ctx = null; }
}

export function setWindSound(airspeed, painting) {
  if (!ctx || !windGain) return;
  const t = ctx.currentTime;
  const level = muted ? 0 : Math.min(0.34, Math.max(0, (airspeed - 9) / 90)) + (painting && !muted ? 0.05 : 0);
  windGain.gain.setTargetAtTime(level, t, 0.12);
  windFilter.frequency.setTargetAtTime(320 + airspeed * 26, t, 0.15);
}

function tone(freq, dur, type = 'sine', gain = 0.16, when = 0, slideTo = null) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + when;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.05);
}

export const sfx = {
  click: () => tone(660, 0.07, 'triangle', 0.08),
  ring: (n = 0) => { tone(880 + n * 90, 0.34, 'sine', 0.17); tone(1320 + n * 90, 0.42, 'sine', 0.1, 0.05); },
  // Postmark: a paper stamp thump under a bright two-note chime.
  stamp: () => {
    tone(118, 0.18, 'sine', 0.26, 0, 64);
    tone(1175, 0.4, 'sine', 0.15, 0.03);
    tone(1568, 0.52, 'sine', 0.12, 0.13);
    tone(2093, 0.6, 'sine', 0.07, 0.24);
  },
  // Achievement: a little post-horn arpeggio, major and unhurried.
  achievement: () => [659, 880, 1109, 1319].forEach((f, i) => tone(f, 0.5, 'triangle', 0.13, i * 0.13)),
  // A distant bird answering the wind, two falling chirps.
  birdsong: () => {
    const base = 2400 + Math.random() * 700;
    tone(base, 0.14, 'sine', 0.035, 0, base * 0.82);
    tone(base * 1.08, 0.18, 'sine', 0.03, 0.19, base * 0.78);
  },
  gust: () => tone(240, 0.22, 'triangle', 0.05, 0, 420),
  stall: () => tone(196, 0.16, 'square', 0.05),
  thud: () => { tone(72, 0.4, 'sine', 0.3, 0, 40); tone(140, 0.2, 'triangle', 0.12, 0, 60); },
  crash: () => { tone(90, 0.7, 'sawtooth', 0.16, 0, 34); tone(52, 0.8, 'sine', 0.3, 0, 28); },
  deliver: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.42, 'triangle', 0.16, i * 0.11)),
  star: (i) => tone(784 + i * 196, 0.4, 'sine', 0.18),
  thunder: () => tone(58, 1.1, 'sawtooth', 0.07, 0, 30),
};

export function toggleMute() { muted = !muted; if (muted && windGain) windGain.gain.value = 0; return muted; }
export const isMuted = () => muted;
