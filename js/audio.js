// Tiny WebAudio synth: every sound is generated, no audio files.
let ac = null, master = null, crowdGain = null, noiseBuf = null, sfxBus = null, crowdBus = null;
let enabled = true;
const vol = { master: 0.8, sfx: 1, crowd: 0.6 };

export function initAudio() {
  if (ac) { if (ac.state === 'suspended') ac.resume().catch(() => {}); return; }
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain();
    master.gain.value = enabled ? 0.55 * vol.master : 0;
    master.connect(ac.destination);
    sfxBus = ac.createGain(); sfxBus.gain.value = vol.sfx; sfxBus.connect(master);
    crowdBus = ac.createGain(); crowdBus.gain.value = vol.crowd * 1.6; crowdBus.connect(master);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // ambient crowd bed
    const src = ac.createBufferSource();
    src.buffer = noiseBuf; src.loop = true;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.6;
    crowdGain = ac.createGain(); crowdGain.gain.value = 0.025;
    src.connect(bp); bp.connect(crowdGain); crowdGain.connect(crowdBus);
    src.start();
  } catch (e) { ac = null; }
}

export function setSound(on) {
  enabled = on;
  if (master) master.gain.value = on ? 0.55 * vol.master : 0;
}
export function setVolumes(s) {
  vol.master = s.master ?? 0.8; vol.sfx = s.sfx ?? 1; vol.crowd = s.crowd ?? 0.6;
  enabled = s.sound !== false;
  if (master) master.gain.value = enabled ? 0.55 * vol.master : 0;
  if (sfxBus) sfxBus.gain.value = vol.sfx;
  if (crowdBus) crowdBus.gain.value = vol.crowd * 1.6;
}

function tone(freq, dur, type = 'square', vol = 0.15, slide = null, delay = 0) {
  if (!ac || !enabled) return;
  const t = ac.currentTime + delay;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(sfxBus);
  o.start(t); o.stop(t + dur + 0.02);
}

function noise(dur, vol = 0.2, freq = 1000, type = 'lowpass', delay = 0, slide = null) {
  if (!ac || !enabled) return;
  const t = ac.currentTime + delay;
  const s = ac.createBufferSource(); s.buffer = noiseBuf;
  const f = ac.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t);
  if (slide) f.frequency.exponentialRampToValueAtTime(slide, t + dur);
  const g = ac.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(sfxBus);
  s.start(t, Math.random()); s.stop(t + dur + 0.02);
}

export function cheer(amount = 1) {
  if (!ac || !crowdGain) return;
  const t = ac.currentTime;
  crowdGain.gain.cancelScheduledValues(t);
  crowdGain.gain.setValueAtTime(crowdGain.gain.value, t);
  crowdGain.gain.linearRampToValueAtTime(0.025 + 0.16 * amount, t + 0.25);
  crowdGain.gain.linearRampToValueAtTime(0.025, t + 2.5 + amount);
}

export const sfx = {
  click() { tone(880, 0.05, 'square', 0.06); },
  hike() { tone(220, 0.07, 'square', 0.12); noise(0.06, 0.15, 2000); },
  whistle() { tone(2100, 0.35, 'sine', 0.08, 2300); tone(2150, 0.35, 'sine', 0.05, 2000); },
  throw() { noise(0.25, 0.12, 600, 'bandpass', 0, 2400); },
  catch() { tone(660, 0.06, 'square', 0.1); tone(990, 0.08, 'square', 0.08, null, 0.05); },
  tackle() { noise(0.18, 0.35, 400); tone(90, 0.15, 'triangle', 0.25, 50); },
  juke() { noise(0.15, 0.12, 1800, 'highpass'); tone(500, 0.08, 'square', 0.05, 900); },
  kick() { tone(140, 0.12, 'triangle', 0.3, 60); noise(0.08, 0.2, 900); },
  bad() { tone(300, 0.18, 'square', 0.08, 150); tone(200, 0.3, 'square', 0.08, 100, 0.15); },
  good() { [523, 659, 784].forEach((f, i) => tone(f, 0.12, 'square', 0.08, null, i * 0.08)); },
  td() {
    const n = [523, 659, 784, 1046, 784, 1046];
    n.forEach((f, i) => tone(f, 0.16, 'square', 0.09, null, i * 0.11));
    n.forEach((f, i) => tone(f / 2, 0.16, 'triangle', 0.1, null, i * 0.11));
    cheer(1.5);
  },
};
