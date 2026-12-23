// audio.js — tiny WebAudio synth: engine hum, item chimes, countdown beeps,
// drift hiss and a finish fanfare. No audio files, everything is oscillators.

let ctx = null;
let engineOsc = null, engineGain = null, driftGain = null;

export function ensureAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  engineOsc = ctx.createOscillator();
  engineOsc.type = 'sawtooth';
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass'; filter.frequency.value = 900;
  engineGain = ctx.createGain(); engineGain.gain.value = 0;
  engineOsc.connect(filter).connect(engineGain).connect(ctx.destination);
  engineOsc.start();
  const noise = ctx.createBufferSource();
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  noise.buffer = buffer; noise.loop = true;
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass'; band.frequency.value = 2400;
  driftGain = ctx.createGain(); driftGain.gain.value = 0;
  noise.connect(band).connect(driftGain).connect(ctx.destination);
  noise.start();
}

export function engineSound(speedRatio, drifting, racing) {
  if (!ctx || !engineOsc) return;
  const t = ctx.currentTime;
  engineOsc.frequency.setTargetAtTime(70 + speedRatio * 260, t, 0.06);
  engineGain.gain.setTargetAtTime(racing ? 0.028 + speedRatio * 0.03 : 0, t, 0.1);
  driftGain.gain.setTargetAtTime(drifting ? 0.05 : 0, t, 0.05);
}

function tone(freq, at, dur, type = 'triangle', vol = 0.16) {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type; osc.frequency.value = freq;
  const start = ctx.currentTime + at;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(vol, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start); osc.stop(start + dur + 0.05);
}

export const sfx = {
  countBeep: () => tone(440, 0, 0.18, 'square', 0.1),
  goBeep: () => { tone(880, 0, 0.4, 'square', 0.12); tone(1320, 0.02, 0.4, 'triangle', 0.1); },
  pickup: () => { tone(988, 0, 0.12); tone(1319, 0.07, 0.16); tone(1760, 0.14, 0.22); },
  useItem: () => { tone(660, 0, 0.1); tone(990, 0.06, 0.18); },
  boost: () => { tone(392, 0, 0.25, 'sawtooth', 0.07); tone(784, 0.08, 0.3, 'sawtooth', 0.07); },
  spin: () => { for (let i = 0; i < 5; i++) tone(900 - i * 140, i * 0.07, 0.12, 'square', 0.07); },
  bump: () => tone(140, 0, 0.12, 'sine', 0.2),
  lap: () => { tone(784, 0, 0.14); tone(1047, 0.1, 0.2); },
  fanfare: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i * 0.16, 0.34, 'triangle', 0.18)),
};
