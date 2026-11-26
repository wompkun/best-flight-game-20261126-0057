// Procedural WebAudio sound: no audio files, everything is synthesised.
// The engine is a low sawtooth + filtered noise; wind is band-passed noise
// whose level follows airspeed; rings chime, landings thud.
export function createAudio() {
  return {
    ctx: null, master: null, engineOsc: null, engineGain: null,
    windSrc: null, windGain: null, windFilter: null,
    muted: false, started: false,
  };
}

export function ensureAudio(audio) {
  if (audio.started) return audio.ctx;
  try {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return null;
    const ctx = new AC();
    audio.ctx = ctx;
    audio.master = ctx.createGain();
    audio.master.gain.value = audio.muted ? 0 : 0.5;
    audio.master.connect(ctx.destination);
    // Engine: two detuned saws through a low-pass.
    audio.engineOsc = ctx.createOscillator();
    audio.engineOsc.type = 'sawtooth';
    audio.engineOsc.frequency.value = 55;
    const engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'sawtooth';
    engineOsc2.frequency.value = 55 * 1.01;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass'; engineFilter.frequency.value = 320;
    audio.engineGain = ctx.createGain(); audio.engineGain.gain.value = 0;
    audio.engineOsc.connect(engineFilter); engineOsc2.connect(engineFilter);
    engineFilter.connect(audio.engineGain); audio.engineGain.connect(audio.master);
    audio.engineOsc.start(); engineOsc2.start();
    // Wind: looped noise buffer through a band-pass.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    audio.windSrc = ctx.createBufferSource();
    audio.windSrc.buffer = buf; audio.windSrc.loop = true;
    audio.windFilter = ctx.createBiquadFilter();
    audio.windFilter.type = 'bandpass'; audio.windFilter.frequency.value = 700; audio.windFilter.Q.value = 0.6;
    audio.windGain = ctx.createGain(); audio.windGain.gain.value = 0;
    audio.windSrc.connect(audio.windFilter); audio.windFilter.connect(audio.windGain);
    audio.windGain.connect(audio.master); audio.windSrc.start();
    audio.started = true;
    return ctx;
  } catch {
    return null;
  }
}

/** Per-frame sound update from the flight state. */
export function updateAudio(audio, plane) {
  if (!audio.started || !audio.ctx) return;
  const t = audio.ctx.currentTime;
  const rpm = 40 + plane.throttle * 70 + plane.speed * 0.25;
  audio.engineOsc.frequency.setTargetAtTime(rpm, t, 0.1);
  audio.engineGain.gain.setTargetAtTime(plane.throttle * 0.12 + (plane.speed > 5 ? 0.03 : 0), t, 0.1);
  audio.windGain.gain.setTargetAtTime(Math.min(0.22, (plane.speed / 95) * 0.22), t, 0.15);
  audio.windFilter.frequency.setTargetAtTime(400 + plane.speed * 12, t, 0.15);
}

function blip(audio, freq, dur, vol, type = 'sine') {
  if (!audio.started || !audio.ctx) return;
  const ctx = audio.ctx;
  const osc = ctx.createOscillator(); osc.type = type; osc.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
  osc.connect(g); g.connect(audio.master);
  osc.start(); osc.stop(ctx.currentTime + dur);
}

export function playRing(audio) {
  blip(audio, 880, 0.5, 0.25); blip(audio, 1318, 0.6, 0.18);
}

export function playThud(audio) {
  blip(audio, 90, 0.35, 0.4, 'triangle');
}

export function playClick(audio) {
  blip(audio, 660, 0.08, 0.15, 'square');
}

export function playCrash(audio) {
  blip(audio, 55, 0.8, 0.5, 'sawtooth');
}

export function setMuted(audio, muted) {
  audio.muted = muted;
  if (audio.master && audio.ctx) audio.master.gain.setTargetAtTime(muted ? 0 : 0.5, audio.ctx.currentTime, 0.05);
}
