'use strict';
/* NEON AEGIS — synthesized audio: zero audio assets, everything is WebAudio. */
const AudioSys = (() => {
  let ctx = null, master = null, musicGain = null, muted = false;
  let musicTimer = null, step = 0, nextNoteTime = 0;

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.gain.value = 0.5;
      /* compressor tames stacked peaks when many towers fire at once */
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18; comp.knee.value = 24; comp.ratio.value = 8;
      comp.attack.value = 0.003; comp.release.value = 0.18;
      master.connect(comp); comp.connect(ctx.destination);
      musicGain = ctx.createGain(); musicGain.gain.value = 0.0; musicGain.connect(master);
    } catch (e) { ctx = null; }
  }
  function now() { return ctx ? ctx.currentTime : 0; }

  function env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  function tone(freq, dur, type, vol, slideTo, delay) {
    if (!ctx || muted) return;
    const t = now() + (delay || 0);
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'square'; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(slideTo, 1), t + dur);
    env(g, t, 0.005, vol, dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.1);
  }
  function noise(dur, vol, freq, q, delay) {
    if (!ctx || muted) return;
    const t = now() + (delay || 0);
    const len = Math.max(1, (dur * ctx.sampleRate) | 0);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq || 1200; f.Q.value = q || 0.8;
    const g = ctx.createGain(); env(g, t, 0.004, vol, dur);
    src.connect(f); f.connect(g); g.connect(master); src.start(t); src.stop(t + dur + 0.1);
  }

  /* Voice limiting: cap simultaneous same-type combat sounds and scale
     volume down as more voices stack, so a full board of towers firing
     together stays clear instead of buzzing. Returns 0 when the sound
     should be dropped, else a volume scale in (0, 1]. */
  const voiceLog = {};   // key -> [start times]
  let allVoices = [];    // start times of all limited sounds
  function voiceScale(key, cap, windowMs) {
    const t = now(), w = (windowMs || 90) / 1000;
    const log = (voiceLog[key] = (voiceLog[key] || []).filter(x => t - x < w));
    if (log.length >= cap) return 0;
    log.push(t);
    allVoices = allVoices.filter(x => t - x < 0.12);
    allVoices.push(t);
    return 1 / Math.sqrt(allVoices.length);
  }
  const jitter = amt => 1 + (Math.random() * 2 - 1) * amt;

  const SFX = {
    shoot(kind) {
      const caps = { pulse: 3, rail: 2, arc: 2, mortar: 2 };
      const s = voiceScale('shoot:' + kind, caps[kind] || 2);
      if (!s) return;
      if (kind === 'pulse') tone((880 + Math.random() * 160) * jitter(0.04), 0.07, 'square', 0.05 * s, 320);
      else if (kind === 'rail') { const j = jitter(0.06); tone(180 * j, 0.16, 'sawtooth', 0.10 * s, 1400 * j); noise(0.1, 0.05 * s, 2600 * jitter(0.1), 1); }
      else if (kind === 'arc') { noise(0.09, 0.09 * s, 3200 * jitter(0.12), 2); tone(1400 * jitter(0.06), 0.06, 'square', 0.04 * s, 300); }
      else if (kind === 'mortar') { tone(140 * jitter(0.04), 0.18, 'sine', 0.16 * s, 60); noise(0.08, 0.05 * s, 500, 1); }
    },
    hit() { const s = voiceScale('hit', 3); if (s) noise(0.04, 0.03 * s, 2000 * jitter(0.15), 1); },
    crit() { const s = voiceScale('crit', 2); if (s) tone(1900 * jitter(0.05), 0.09, 'sine', 0.07 * s, 2600); },
    boom(big) { const s = voiceScale('boom', big ? 2 : 3, 140); if (!s) return; noise(big ? 0.5 : 0.22, (big ? 0.30 : 0.14) * s, big ? 300 : 700, 0.6); tone(big ? 90 : 130, big ? 0.45 : 0.2, 'sine', 0.22 * s, 40); },
    coin() { tone(1320, 0.06, 'sine', 0.05); tone(1760, 0.09, 'sine', 0.045, null, 0.05); },
    place() { tone(240, 0.08, 'triangle', 0.14, 180); tone(480, 0.07, 'triangle', 0.10, null, 0.05); },
    upgrade() { [523, 659, 784].forEach((f, i) => tone(f, 0.1, 'triangle', 0.10, null, i * 0.06)); },
    sell() { tone(660, 0.08, 'triangle', 0.09, 330); },
    error() { tone(160, 0.12, 'square', 0.07, 120); },
    wave() { tone(196, 0.3, 'sawtooth', 0.10, 392); tone(98, 0.35, 'square', 0.08, 196, 0.02); },
    leak() { tone(300, 0.25, 'sawtooth', 0.16, 60); noise(0.2, 0.10, 400, 1); },
    draft() { [440, 554, 659, 880].forEach((f, i) => tone(f, 0.12, 'sine', 0.08, null, i * 0.07)); },
    click() { tone(700, 0.04, 'square', 0.05); },
    victory() { [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.12, null, i * 0.13)); },
    gameover() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.34, 'sawtooth', 0.10, null, i * 0.17)); }
  };

  /* --- generative music: A-minor bass pulse + sparse arpeggio, 8th notes @ ~104bpm --- */
  const BASS = [55, 0, 55, 55, 0, 55, 0, 65.4, 55, 0, 55, 55, 0, 82.4, 0, 73.4];
  const ARP = [440, 523, 659, 523, 440, 659, 784, 659, 440, 523, 659, 880, 784, 659, 523, 440];
  function scheduleStep(s, t) {
    const bf = BASS[s % 16];
    if (bf) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle'; o.frequency.value = bf;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
      o.connect(g); g.connect(musicGain); o.start(t); o.stop(t + 0.3);
    }
    if (s % 2 === 0 && Math.random() < 0.85) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = ARP[s % 16];
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.045, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
      o.connect(g); g.connect(musicGain); o.start(t); o.stop(t + 0.45);
    }
  }
  function startMusic() {
    if (!ctx || musicTimer) return;
    musicGain.gain.setTargetAtTime(muted ? 0 : 0.5, now(), 0.4);
    step = 0; nextNoteTime = now() + 0.06;
    musicTimer = setInterval(() => {
      if (!ctx) return;
      while (nextNoteTime < now() + 0.18) { scheduleStep(step, nextNoteTime); nextNoteTime += 0.288; step++; }
    }, 42);
  }
  function setMuted(m) {
    muted = m;
    if (master) master.gain.setTargetAtTime(m ? 0 : 0.5, now(), 0.03);
  }
  return { init, SFX, startMusic, setMuted, get muted() { return muted; } };
})();
