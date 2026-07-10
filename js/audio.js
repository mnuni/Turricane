'use strict';
// ===========================================================================
//  TURRICANE — audio engine
//  WebAudio chiptune: 4-channel music loop (bass / arp / lead / drums)
//  plus synthesized sound effects. All original composition.
// ===========================================================================
const AudioSys = (() => {
  let ac = null, master = null, musicBus = null, sfxBus = null;
  let muted = false, musicOn = false, schedTimer = null;
  let step = 0, nextT = 0;
  const STEP = 60 / 126 / 4;          // 16th note at 126 BPM
  const LOOPSTEPS = 8 * 16;           // 8 bars of 16ths
  let noiseBuf = null;

  const NOTE = m => 440 * Math.pow(2, (m - 69) / 12);

  // chord progression: [root midi, isMinor]  (Em Em C G | Am Em C B)
  const PROG = [[40,1],[40,1],[48,0],[43,0],[45,1],[40,1],[48,0],[47,0]];
  // lead melody, 8 bars x 8 eighths (midi note or 0 = rest)
  const MELODY = [
    [64,0,67,0,71,0,67,0],
    [69,0,67,0,66,64,0,0],
    [72,0,71,0,69,0,67,0],
    [66,0,67,0,69,71,0,0],
    [76,0,74,0,72,0,71,0],
    [69,0,71,0,72,71,69,0],
    [67,0,69,0,71,0,72,0],
    [71,0,75,0,76,0,0,0],
  ];
  const BASSPAT = [0,12,0,0,12,0,7,12]; // per eighth
  const ARPSEQ  = [0,1,2,3,2,1];        // index into chord tones

  function ensure() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    master = ac.createGain(); master.gain.value = muted ? 0 : 0.5;
    master.connect(ac.destination);
    musicBus = ac.createGain(); musicBus.gain.value = 0.9; musicBus.connect(master);
    sfxBus = ac.createGain(); sfxBus.gain.value = 1.0; sfxBus.connect(master);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  function toggleMute() {
    muted = !muted;
    if (master) master.gain.value = muted ? 0 : 0.5;
    return muted;
  }

  // -- primitive voices ------------------------------------------------------
  function tone(type, f0, f1, t, dur, g, bus) {
    if (!ac) return;
    const o = ac.createOscillator(), e = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(20, f0), t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    e.gain.setValueAtTime(g, t);
    e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(e); e.connect(bus || sfxBus);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(t, dur, g, fc, ftype, bus) {
    if (!ac) return;
    const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const f = ac.createBiquadFilter(); f.type = ftype || 'lowpass'; f.frequency.value = fc || 2000;
    const e = ac.createGain();
    e.gain.setValueAtTime(g, t);
    e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(e); e.connect(bus || sfxBus);
    s.start(t); s.stop(t + dur + 0.02);
  }

  // -- music -----------------------------------------------------------------
  function lead(f, t, dur) {
    for (const det of [-3, 3]) {
      const o = ac.createOscillator(), e = ac.createGain(), fl = ac.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
      fl.type = 'lowpass'; fl.frequency.value = 2600;
      e.gain.setValueAtTime(0.055, t);
      e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(fl); fl.connect(e); e.connect(musicBus);
      o.start(t); o.stop(t + dur + 0.02);
    }
  }
  function schedStep(s, t) {
    const bar = Math.floor(s / 16) % 8, st = s % 16;
    const root = PROG[bar][0], minor = PROG[bar][1];
    // drums
    if (st === 0 || st === 8) tone('sine', 120, 40, t, 0.12, 0.30, musicBus);
    if (st === 4 || st === 12) noise(t, 0.09, 0.12, 1600, 'highpass', musicBus);
    if (st % 2 === 0) noise(t, 0.03, st % 4 === 2 ? 0.05 : 0.03, 6500, 'highpass', musicBus);
    // bass (eighths)
    if (st % 2 === 0) {
      const b = BASSPAT[(st / 2) | 0];
      tone('square', NOTE(root + b), 0, t, 0.11, 0.10, musicBus);
    }
    // arpeggio (sixteenths)
    const tones = minor ? [0, 3, 7, 12] : [0, 4, 7, 12];
    const a = tones[ARPSEQ[st % 6]];
    tone('square', NOTE(root + 12 + a), 0, t, 0.07, 0.035, musicBus);
    // lead (eighths)
    if (st % 2 === 0) {
      const m = MELODY[bar][(st / 2) | 0];
      if (m) lead(NOTE(m), t, 0.22);
    }
  }
  function startMusic() {
    ensure();
    if (!ac || musicOn) return;
    musicOn = true;
    step = 0; nextT = ac.currentTime + 0.1;
    schedTimer = setInterval(() => {
      if (!musicOn) return;
      while (nextT < ac.currentTime + 0.15) {
        schedStep(step, nextT);
        step = (step + 1) % LOOPSTEPS;
        nextT += STEP;
      }
    }, 40);
  }
  function stopMusic() {
    musicOn = false;
    if (schedTimer) { clearInterval(schedTimer); schedTimer = null; }
  }

  function jingle(notes, dt, type, g) {
    ensure(); if (!ac) return;
    let t = ac.currentTime + 0.02;
    for (const n of notes) {
      if (n) tone(type || 'square', NOTE(n), 0, t, dt * 1.6, g || 0.12);
      t += dt;
    }
  }

  // -- sfx -------------------------------------------------------------------
  const now = () => (ac ? ac.currentTime : 0);
  const sfx = {
    shoot()      { if (ac) tone('square', 880, 220, now(), 0.07, 0.06); },
    spread()     { if (ac) tone('square', 620, 160, now(), 0.09, 0.06); },
    laser()      { if (ac) tone('sawtooth', 1500, 240, now(), 0.11, 0.06); },
    jump()       { if (ac) tone('square', 280, 620, now(), 0.10, 0.045); },
    hurt()       { if (ac) { tone('sawtooth', 400, 70, now(), 0.25, 0.12); noise(now(), 0.15, 0.08, 900); } },
    explode()    { if (ac) { noise(now(), 0.35, 0.22, 900); tone('sine', 100, 35, now(), 0.3, 0.2); } },
    bigExplode() { if (ac) { noise(now(), 0.8, 0.3, 700); tone('sine', 90, 28, now(), 0.7, 0.25); } },
    pickup()     { jingle([76, 83], 0.07, 'square', 0.1); },
    gem()        { if (ac) tone('triangle', 1320, 1760, now(), 0.09, 0.09); },
    pod()        { if (ac) { tone('square', 220, 180, now(), 0.05, 0.08); noise(now(), 0.05, 0.05, 3000, 'highpass'); } },
    beam()       { if (ac) noise(now(), 0.04, 0.035, 4000, 'highpass'); },
    morph()      { if (ac) tone('triangle', 200, 900, now(), 0.18, 0.09); },
    unmorph()    { if (ac) tone('triangle', 900, 200, now(), 0.18, 0.09); },
    mine()       { if (ac) tone('square', 160, 120, now(), 0.06, 0.07); },
    bomb()       { if (ac) { noise(now(), 0.7, 0.28, 1200); tone('sawtooth', 700, 60, now(), 0.6, 0.14); } },
    checkpoint() { jingle([64, 67, 71, 76], 0.08, 'square', 0.1); },
    oneup()      { jingle([64, 67, 71, 76, 79, 83], 0.07, 'square', 0.11); },
    bossHit()    { if (ac) { tone('square', 130, 90, now(), 0.05, 0.09); noise(now(), 0.04, 0.05, 2500, 'highpass'); } },
    jingleWin()  { jingle([64, 67, 71, 76, 0, 74, 76, 79, 0, 83, 0, 88], 0.11, 'square', 0.12); },
    jingleDeath(){ jingle([64, 63, 62, 61, 60, 0, 52], 0.12, 'sawtooth', 0.1); },
  };

  return { ensure, toggleMute, startMusic, stopMusic, sfx,
           get muted() { return muted; }, get musicOn() { return musicOn; } };
})();
