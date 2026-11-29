// State, volcano switching (morph), the per-frame loop and the sound meter / spectrum view
/* ---------- state ---------- */
const fineOf = m => (m.peak - m.low < 1100 ? 1 : 0),
  stepFor = f => (f > 0.001 ? 20 : 40);
const geoOf = m => ({ kmW: m.km[0], kmH: m.km[1], low: m.low, peak: m.peak });
const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
let cur = 0,
  geo = null,
  fine = 0,
  morph = null,
  blend = null,
  clock = 0,
  paused = false,
  arrived = 0,
  phi = 0,
  revealed = false,
  dirP = 1,
  lastP = 0,
  flash = 0,
  busy = false;
const waves = []; // shockwaves: {t, power}
const WV = new Float32Array(16),
  SPU = new Float32Array(24);
const lab = $('lab');
function label(m) {
  $('nm').textContent = m.name;
  $('meta').textContent =
    fmt(m.peak) +
    ' m · ' +
    Math.abs(m.lat).toFixed(2) +
    '° ' +
    (m.lat >= 0 ? 'N' : 'S') +
    ', ' +
    Math.abs(m.lon).toFixed(2) +
    '° W';
}
function arrive(m) {
  findSummit(FIELD[m.key]);
  geo = geoOf(m);
  fine = fineOf(m);
  trace(FIELD[m.key], stepFor(fine));
  arrived = clock;
  label(m);
  lab.style.opacity = 1;
  $('sMount').value = m.key;
}
async function goTo(n, durMs) {
  n = (n + LIST.length) % LIST.length;
  if (!geo || busy) return;
  busy = true;
  const tm = LIST[n];
  try {
    await grid(tm);
  } catch (e) {
    busy = false;
    return;
  }
  busy = false;
  S.mount = tm.key;
  save();
  $('sMount').value = tm.key;
  if (RM) {
    cur = n;
    arrive(tm);
    return;
  }
  const A = (morph ? blend : FIELD[LIST[cur].key]).slice();
  morph = {
    A,
    B: FIELD[tm.key],
    g0: { ...geo },
    g1: geoOf(tm),
    f0: fine,
    f1: fineOf(tm),
    t0: clock,
    dur: durMs || S.morph * 1000,
    to: tm,
  };
  if (!blend) blend = new Float32Array(GW * GH);
  cur = n;
  grid(LIST[(n + 1) % LIST.length]).catch(() => {});
}
let last = 0,
  envSlow = 0; // ~3 s average of the loudness, for Fragments
function tick(now) {
  const rdt = Math.min(100, now - last);
  last = now;
  const dt = paused ? 0 : rdt;
  clock += dt;
  m3 +=
    Math.sign((S.view === '3d' ? 1 : 0) - m3) *
    Math.min(Math.abs((S.view === '3d' ? 1 : 0) - m3), rdt / 1400);
  solidMix +=
    Math.sign((S.draw === 'solid' ? 1 : 0) - solidMix) *
    Math.min(Math.abs((S.draw === 'solid' ? 1 : 0) - solidMix), rdt / 700);
  {
    const T = LOOKS[S.look],
      k = Math.min(1, rdt / 250);
    for (const key of ['soft', 'lift', 'vig']) LP[key] += (T[key] - LP[key]) * k;
    for (const key of ['ground', 'bgA', 'bgB', 'halo'])
      for (let i = 0; i < 3; i++) LP[key][i] += (T[key][i] - LP[key][i]) * k;
  }
  if (!paused) analyse(now);
  meter();
  // terrain: morph or still
  if (morph) {
    const u = Math.min(1, (clock - morph.t0) / morph.dur),
      e = ease(u),
      A = morph.A,
      B = morph.B;
    if (dt > 0 || !N) {
      for (let i = 0; i < blend.length; i++) blend[i] = A[i] + (B[i] - A[i]) * e;
      fine = morph.f0 + (morph.f1 - morph.f0) * e;
      trace(blend, stepFor(fine));
      findSummit(blend);
    }
    const L = (x, y) => x + (y - x) * e;
    geo = {
      kmW: L(morph.g0.kmW, morph.g1.kmW),
      kmH: L(morph.g0.kmH, morph.g1.kmH),
      low: L(morph.g0.low, morph.g1.low),
      peak: L(morph.g0.peak, morph.g1.peak),
    };
    lab.style.opacity = u < 0.3 ? 1 - u / 0.3 : u > 0.7 ? (u - 0.7) / 0.3 : 0;
    if (u > 0.5 && $('nm').textContent !== morph.to.name) label(morph.to);
    if (u >= 1) {
      const m = morph.to;
      morph = null;
      blend = null;
      arrive(m);
    }
  }
  // pulse driver
  const bot = Math.ceil(geo.low / 40) * 40,
    top = Math.floor(geo.peak / 40) * 40,
    span = Math.max(40, top - bot);
  const relief = geo.peak - geo.low,
    period = Math.min(9000, 3500 + relief * 1.6);
  let P;
  const sound = src !== 'none';
  if (sound) {
    P = bot + span * env;
    revealed = true;
  } // with sound, loudness always decides how much of the mountain is drawn
  else {
    if (!RM) phi += dt / period;
    P = bot + span * (0.5 - 0.5 * Math.cos(Math.PI * phi));
    if (phi >= 1) revealed = true;
    if (sound) revealed = true;
  }
  P = Math.round(P / 40) * 40;
  if (P !== lastP) {
    dirP = P > lastP ? 1 : -1;
    lastP = P;
  }
  // "Only on hits": nothing is drawn until an effect lights it; "All the time": the whole mountain, no pulse
  const LM = S.fx.loud,
    onlyHits = sound && LM === 'off',
    // Fragments follows the SWINGS of the sound (loud moments above the recent average open the lines up, calm ones thin
    // them out), so it stays fragmented even when Auto level keeps the level high; "Fragment amount" caps the coverage
    fragDrive = Math.max(0, Math.min(1, 0.3 + (env - envSlow) * 2.5)),
    fragC = sound && LM === 'frag' ? 0.08 + (S.fragAmt - 0.08) * fragDrive : 1;
  envSlow += (env - envSlow) * Math.min(1, rdt / 3000);
  if (onlyHits) P = -1e6;
  else if (sound && (LM === 'all' || LM === 'breathe')) P = 1e6;
  const baseA = !sound ? 1 : LM === 'breathe' ? Math.min(1, S.base * (0.15 + 1.1 * env)) : S.base;
  // each band fires its own effect (Settings > Sound > What each sound does)
  if (!paused) for (const b of hits) fire(S.fx[b], b);
  if (strobeAt && clock >= strobeAt) {
    flash = Math.max(flash, S.flash * 0.75);
    strobeAt = 0;
  } // lightning: a second, weaker strobe
  const dk = x => Math.pow(x, rdt / 16.7);
  flash *= dk(0.8);
  push *= dk(0.88);
  spark *= dk(0.78);
  for (const a of areas) a.i *= dk(0.9);
  for (let i = 0; i < 6; i++) {
    const a = areas[i];
    FAU.set(a ? [a.x, a.y, a.r, a.i] : [0, 0, 1, 0], i * 4);
  }
  // the rise: terrain height can follow the loudness, from flat in silence to full height
  const drive = sound ? env : 1;
  if (!paused) hEnv += (drive - hEnv) * Math.min(1, ((drive > hEnv ? 0.14 : 0.035) * rdt) / 16.7);
  const hm = sound ? Math.max(0.02, 1 - S.rise + S.rise * hEnv) : 1;
  // each shockwave: a ring that rolls out from the summit over 1.8 s, lifting the ground and lighting the lines it crosses
  while (waves.length && clock - waves[0].t > 1800) waves.shift();
  WV.fill(0);
  for (let i = 0; i < 4; i++) WV[i * 4 + 2] = 1;
  waves.forEach((w, i) => {
    const u = (clock - w.t) / 1800,
      f = 1 - u,
      e = 1 - f * f;
    if (w.ring) {
      WV[i * 4] = Math.hypot(GW, GH) * 0.75 * e;
      WV[i * 4 + 2] = 10 + 26 * u;
    } else {
      WV[i * 4] = geo.peak - (geo.peak - geo.low) * e;
      WV[i * 4 + 2] = -(45 + 110 * u);
    } // front height runs from summit to valley
    WV[i * 4 + 1] = S.wave * (w.ring ? 420 : 300) * w.p * Math.pow(f, 1.5);
    WV[i * 4 + 3] = Math.min(1, S.wave * 1.4) * Math.pow(f, 1.2);
  });
  for (let i = 0; i < 24; i++) SPU[i] = sound ? spec[i] : 0;
  // auto-advance: in the silent sweep wait for the pulse to reach the summit, so the morph starts from the top
  if (
    typeof S.adv === 'number' &&
    S.adv > 0 &&
    !morph &&
    clock - arrived > S.adv * 1000 &&
    (sound || P >= top - 40)
  )
    goTo(cur + 1);
  draw({
    spark,
    sseed,
    FA: FAU,
    push: S.kick * 0.12 * push,
    P,
    dir: dirP,
    baseA,
    fragC,
    ghost:
      !revealed || onlyHits || (sound && LM !== 'level' && LM !== 'frag') || (sound && S.above === 'hide')
        ? 0
        : sound
          ? S.ghost * 0.35
          : S.ghost,
    fine,
    flash,
    geo,
    hm,
    t: clock / 1000,
    W: WV,
    SM: [sumX, sumY],
    spec: sound && S.fx.spec !== 'off' ? S.spec : 0,
    SP: SPU,
  });
  requestAnimationFrame(tick);
}
function meter() {
  $('mLvl').style.width = (env * 100).toFixed(1) + '%';
  if (!panel.hidden) drawSpec();
}
const ZONES = [
  ['kick', 'Kick'],
  ['bass', 'Bass'],
  ['snare', 'Snare'],
  ['hats', 'Hats'],
  ['custom', 'Custom'],
];
function drawSpec() {
  const c = $('spv'),
    x = c.getContext('2d'),
    W = c.width,
    H = c.height,
    X = f => (Math.log(f / 20) / Math.log(800)) * W;
  x.clearRect(0, 0, W, H);
  x.font = '20px Hanken Grotesk, system-ui, sans-serif';
  x.textBaseline = 'top';
  for (const [k, n] of ZONES) {
    if (k === 'custom' && S.fx.custom === 'off') continue;
    const [a, b] = k === 'custom' ? [S.clo, S.chi] : BANDS[k],
      on = document.getElementById('h-' + k).classList.contains('on');
    x.fillStyle = on ? 'rgba(11,11,13,.28)' : 'rgba(11,11,13,.07)';
    x.fillRect(X(a), 0, X(b) - X(a), H);
    x.fillStyle = 'rgba(11,11,13,.55)';
    x.fillText(n, X(a) + 3, 3);
  }
  if (!fdF || src === 'none') {
    x.fillStyle = 'rgba(11,11,13,.45)';
    x.fillText('Start a sound to see its spectrum', 8, H - 28);
    return;
  }
  const hz = AC.sampleRate / AN.fftSize;
  x.fillStyle = '#0b0b0d';
  for (let px = 0; px < W; px += 3) {
    const f0 = 20 * Math.pow(800, px / W),
      f1 = 20 * Math.pow(800, (px + 3) / W);
    let v = -140;
    for (let i = Math.floor(f0 / hz); i <= Math.ceil(f1 / hz) && i < fdF.length; i++) v = Math.max(v, fdF[i]);
    const hgt = Math.max(0, Math.min(1, (v + 100) / 75)) * H * 0.78;
    x.fillRect(px, H - hgt, 2, hgt);
  }
}
function stat(t) {
  $('sStat').textContent = t;
}
