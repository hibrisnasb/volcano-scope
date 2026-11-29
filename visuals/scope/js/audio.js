/* ---------- sound: demo synth, audio file or microphone -> analyser ---------- */
const spec = new Float32Array(24),
  specMax = new Float32Array(24).fill(0.08);
// beat bands: kick thump, bass line / 808 above the kick, snare & clap snap, hi-hats and cymbals
const BANDS = {
  kick: [40, 100],
  bass: [100, 250],
  snare: [1500, 4000],
  hats: [8000, 16000],
  custom: [300, 800],
};
const BD = {};
for (const k in BANDS) BD[k] = { last: -1e9, b: 0, h: new Float32Array(45), hi: 0 };
let hits = [],
  fdF = null,
  mag = null,
  prevMag = null;
let AC = null,
  AN = null,
  srcNode = null,
  micStream = null,
  demo = null,
  src = 'none',
  td = null,
  fd = null;
let env = 0,
  hEnv = 1,
  peakDb = -45;
function ctx() {
  if (!AC) {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    AN = AC.createAnalyser();
    AN.fftSize = 4096;
    AN.smoothingTimeConstant = 0;
    td = new Float32Array(AN.fftSize);
    fd = new Uint8Array(AN.frequencyBinCount);
    fdF = new Float32Array(AN.frequencyBinCount);
    mag = new Float32Array(AN.frequencyBinCount);
    prevMag = new Float32Array(AN.frequencyBinCount);
  }
  if (AC.state === 'suspended') AC.resume();
  return AC;
}
function stopSound() {
  if (demo) {
    clearInterval(demo.timer);
    try {
      demo.out.disconnect();
    } catch (e) {}
    demo = null;
  }
  if (micStream) {
    micStream.getTracks().forEach(t => t.stop());
    micStream = null;
  }
  const au = $('au');
  au.pause();
  if (srcNode) {
    try {
      srcNode.disconnect();
    } catch (e) {}
    srcNode = null;
  }
  if (AN)
    try {
      AN.disconnect();
    } catch (e) {}
}
function startDemo() {
  // 112 bpm: kick on every beat, hats on eighths, a pad that swells and fades over ~16 s
  const A = ctx(),
    out = A.createGain();
  out.gain.value = 0.55;
  out.connect(AN);
  AN.connect(A.destination);
  const pad = A.createGain();
  pad.gain.value = 0;
  pad.connect(out);
  const lp = A.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 900;
  lp.connect(pad);
  for (const f of [110, 164.8, 220.5]) {
    const o = A.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    o.detune.value = (Math.random() - 0.5) * 14;
    const g = A.createGain();
    g.gain.value = 0.08;
    o.connect(g).connect(lp);
    o.start();
  }
  const noise = A.createBuffer(1, A.sampleRate * 0.05, A.sampleRate);
  {
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const beat = 60 / 112;
  let next = A.currentTime + 0.1,
    n = 0;
  const sched = () => {
    while (next < A.currentTime + 0.25) {
      const bar = Math.floor(n / 8),
        inBar = n % 8,
        phrase = bar % 16,
        brk = phrase >= 12; // bars 13-16 of each phrase: breakdown, then the drop
      if (n % 2 === 0 && !brk && !(bar % 4 === 3 && inBar >= 4)) {
        const o = A.createOscillator(),
          g = A.createGain();
        o.frequency.setValueAtTime(130, next);
        o.frequency.exponentialRampToValueAtTime(42, next + 0.18);
        g.gain.setValueAtTime(1, next);
        g.gain.exponentialRampToValueAtTime(0.001, next + 0.35);
        o.connect(g).connect(out);
        o.start(next);
        o.stop(next + 0.4);
      }
      const h = A.createBufferSource(),
        hg = A.createGain(),
        hp = A.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 7000;
      h.buffer = noise;
      hg.gain.value = brk ? 0.06 + (0.3 * ((phrase - 12) * 8 + inBar)) / 32 : n % 2 ? 0.18 : 0.08;
      h.connect(hp).connect(hg).connect(out);
      h.start(next);
      const sw = 0.5 - 0.5 * Math.cos((n / 8 / 4) * Math.PI);
      pad.gain.setTargetAtTime(0.15 + 0.85 * sw, next, 0.4); // 4-bar swell
      next += beat / 2;
      n++;
    }
  };
  sched();
  demo = { timer: setInterval(sched, 50), out };
}
async function setSource(v) {
  stopSound();
  src = 'none';
  if (v === 'demo') {
    startDemo();
    src = 'demo';
    stat('Demo rhythm playing. Turn your volume up or down to taste.');
  } else if (v === 'file') {
    $('file').click();
    return;
  } // continues in the file input's change handler
  else if (v === 'mic') {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      stat('This browser has no microphone access here.');
    } else
      try {
        const A = ctx();
        micStream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        });
        srcNode = A.createMediaStreamSource(micStream);
        srcNode.connect(AN);
        src = 'mic';
        stat('Listening to the microphone.');
      } catch (e) {
        stat(
          'The microphone was blocked or is not available. Allow it for this site in your browser settings and try again (inside a Claude artifact it is always blocked; use the public website instead).',
        );
      }
  } else stat('No sound: the pulse sweeps on its own.');
  segSet('sSrc', src);
}
let fileURL = null;
function playFile(f) {
  if (!f || (!/^audio\//.test(f.type) && !/\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(f.name))) {
    stat('That file is not audio. Try an MP3, WAV, OGG or M4A.');
    return;
  }
  stopSound();
  const A = ctx(),
    au = $('au');
  if (fileURL) URL.revokeObjectURL(fileURL);
  fileURL = URL.createObjectURL(f);
  au.src = fileURL;
  if (!au._node) {
    au._node = A.createMediaElementSource(au);
  }
  srcNode = au._node;
  srcNode.connect(AN);
  AN.connect(A.destination);
  au.play()
    .then(() => {
      src = 'file';
      segSet('sSrc', 'file');
      stat('Playing ' + f.name + ' (loops).');
    })
    .catch(() => {
      stat('Could not play that file.');
      segSet('sSrc', 'none');
    });
}
