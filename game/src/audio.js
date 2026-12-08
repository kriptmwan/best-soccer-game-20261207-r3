// audio.js — synthesized sound only: no audio files, no network.
// One job: whistle, kick thump, crowd ambience and the goal cheer, all from WebAudio
// oscillators and filtered noise. Created lazily on the first user gesture (browsers
// require one), and silent until then.

export function createAudio() {
  return { ctx: null, muted: false, ambience: null };
}

function ensure(audio) {
  if (audio.ctx) return audio.ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  audio.ctx = new AC();
  return audio.ctx;
}

export function unlockAudio(audio) {
  const ctx = ensure(audio);
  if (!ctx) return;
  if (ctx.state === 'suspended') ctx.resume();
  startAmbience(audio);
}

// Low crowd murmur + rain hiss: looped filtered noise, kept quiet under the game.
function startAmbience(audio) {
  const ctx = audio.ctx;
  if (!ctx || audio.ambience) return;
  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 420;
  const gain = ctx.createGain();
  gain.gain.value = 0.035;
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.start();
  audio.ambience = { src, gain };
}

function noiseBurst(audio, { duration, freq, gainValue, type = 'bandpass' }) {
  const ctx = audio.ctx;
  if (!ctx || audio.muted) return;
  const len = Math.floor(ctx.sampleRate * duration);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  const gain = ctx.createGain();
  gain.gain.value = gainValue;
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.start();
}

function tone(audio, { freq, freqEnd, duration, gainValue, type = 'sine' }) {
  const ctx = audio.ctx;
  if (!ctx || audio.muted) return;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime);
  if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, ctx.currentTime + duration);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(gainValue, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + duration);
}

export function playWhistle(audio, long = false) {
  const ctx = ensure(audio);
  if (!ctx) return;
  tone(audio, { freq: 2100, duration: long ? 0.7 : 0.28, gainValue: 0.12, type: 'square' });
  setTimeout(() => tone(audio, { freq: 2300, duration: 0.2, gainValue: 0.1, type: 'square' }), long ? 350 : 140);
}

export function playKick(audio, power = 0.5) {
  tone(audio, { freq: 160, freqEnd: 55, duration: 0.12, gainValue: 0.2 + power * 0.25 });
}

export function playCheer(audio) {
  // The crowd reacts to a goal: a rising noise swell, not a beep.
  noiseBurst(audio, { duration: 1.6, freq: 900, gainValue: 0.5 });
  setTimeout(() => noiseBurst(audio, { duration: 1.2, freq: 1400, gainValue: 0.3 }), 120);
}

export function playSaveGasp(audio) {
  noiseBurst(audio, { duration: 0.5, freq: 600, gainValue: 0.22 });
}

export function playPost(audio) {
  tone(audio, { freq: 520, freqEnd: 380, duration: 0.18, gainValue: 0.16, type: 'triangle' });
}

export function toggleMute(audio) {
  audio.muted = !audio.muted;
  if (audio.ambience) audio.ambience.gain.gain.value = audio.muted ? 0 : 0.035;
  return audio.muted;
}
