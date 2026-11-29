// Analysis of the sound each frame (loudness, spectrum, beat onsets per band, drops) and the effects they fire
function analyse(now) {
  hits = [];
  if (src === 'none' || !AN) {
    env += (0 - env) * 0.05;
    spec.fill(0);
    return;
  }
  AN.getFloatTimeDomainData(td);
  let s = 0;
  for (let i = 0; i < td.length; i++) s += td[i] * td[i];
  const rms = Math.sqrt(s / td.length) * S.sens,
    db = 20 * Math.log10(rms + 1e-9),
    dtA = Math.min(100, now - (analyse.t || now));
  analyse.t = now;
  // Auto level: follow the loudest recent level (falls back 0.6 dB/s, never below -45 dB) and map the 36 dB under it to 0..1
  peakDb = Math.max(db, peakDb - dtA * 0.0006, -45);
  const lvl = S.autoLvl
    ? Math.max(0, Math.min(1, (db - (peakDb - 36)) / 36))
    : Math.max(0, Math.min(1, (db + 52) / 44));
  const att = 0.35,
    rel = 0.02 + 0.3 * (1 - S.smooth);
  env += (lvl - env) * (lvl > env ? att : rel);
  // onsets by spectral flux: in each band, how much NEW energy appeared since the last frame (linear magnitudes),
  // against that band's own recent mean + k x spread (adaptive, so it works for quiet and loud tracks alike)
  AN.getByteFrequencyData(fd);
  AN.getFloatFrequencyData(fdF);
  const hz = AC.sampleRate / AN.fftSize,
    top = Math.min(fdF.length, Math.ceil(16500 / hz));
  for (let i = 1; i < top; i++) {
    prevMag[i] = mag[i];
    mag[i] = Math.pow(10, fdF[i] / 20);
  }
  BANDS.custom = [S.clo, S.chi];
  const kk = 1 + (S.bthr - 1.1) * 2.3;
  for (const k in BANDS) {
    const [f0, f1] = BANDS[k],
      d = BD[k],
      i0 = Math.max(1, Math.floor(f0 / hz)),
      i1 = Math.min(top - 1, Math.max(i0, Math.ceil(f1 / hz))),
      n = i1 - i0 + 1;
    let fl = 0,
      en = 0;
    for (let i = i0; i <= i1; i++) {
      const m = mag[i],
        df = m - prevMag[i];
      en += m;
      if (df > 0) fl += df;
    }
    fl /= n;
    en /= n;
    let mu = 0,
      sd = 0;
    for (let j = 0; j < d.h.length; j++) mu += d.h[j];
    mu /= d.h.length;
    for (let j = 0; j < d.h.length; j++) sd += (d.h[j] - mu) ** 2;
    sd = Math.sqrt(sd / d.h.length);
    const gap = k === 'hats' ? Math.max(80, S.bgap * 0.5) : S.bgap;
    if (fl > mu + kk * sd && fl > mu * 1.3 && en > 2e-4 && now - d.last > gap) {
      hits.push(k);
      d.last = now;
    }
    d.h[d.hi] = fl;
    d.hi = (d.hi + 1) % d.h.length;
    d.b = Math.max(0, Math.min(1, (20 * Math.log10(en + 1e-9) + 80) / 60)) * 255;
  } // band level 0-255 for the drop detector
  // a kick also puts energy into 100-250 Hz: when both fire together it is the kick, so the bass row only reacts to bass notes
  if (hits.includes('kick') && hits.includes('bass')) {
    hits.splice(hits.indexOf('bass'), 1);
    BD.bass.last = now - S.bgap + 60;
  }
  dropWatch(now);
  for (let k = 0; k < 24; k++) {
    const lo = 40 * Math.pow(300, k / 24),
      hi = 40 * Math.pow(300, (k + 1) / 24),
      j0 = Math.max(1, Math.floor(lo / hz)),
      j1 = Math.max(j0, Math.ceil(hi / hz));
    let v = 0;
    for (let j = j0; j <= j1; j++) v += fd[j];
    v /= (j1 - j0 + 1) * 255;
    specMax[k] = Math.max(specMax[k] * 0.997, v, 0.08);
    const t = Math.pow(v / specMax[k], 2);
    spec[k] += (t - spec[k]) * (t > spec[k] ? 0.6 : 0.18);
  }
}

let sumX = 0,
  sumY = 0,
  push = 0,
  spark = 0,
  sseed = 0,
  strobeAt = 0;
const areas = [],
  FAU = new Float32Array(24);
/* drops: a breakdown (kick well below its long-run level for ~2 s) builds tension; the kick slamming back is the drop */
let fastK = 0,
  refK = 0,
  tension = 0,
  lastDrop = -1e9,
  lastA = 0;
function dropWatch(now) {
  const dt = Math.min(100, now - (lastA || now));
  lastA = now;
  const k = BD.kick.b / 255;
  fastK += (k - fastK) * (1 - Math.exp(-dt / 300));
  refK += (k - refK) * (1 - Math.exp(-dt / (refK < 0.05 ? 1500 : 15000)));
  if (fastK < refK * 0.5) tension = Math.min(1, tension + dt / 2200);
  else if (tension < 0.8) tension = Math.max(0, tension - dt / 2500);
  if (tension >= 0.8 && fastK > refK * 0.9 && k > 0.12 && now - lastDrop > 8000) {
    tension = 0;
    lastDrop = now;
    onDrop();
  } else if (tension >= 0.8 && now - lastDrop > 8000 && fastK < refK * 0.5) tension = 1;
  const bEl = $('h-build');
  if (bEl) {
    bEl.style.setProperty('--t', tension.toFixed(2));
    bEl.style.color = tension > 0.5 ? '#fff' : '';
  }
}
function onDrop() {
  const d = S.fx.drop;
  if (d === 'next' && !morph) goTo(cur + 1, 2500);
  else if (d === 'flash') {
    flash = Math.max(flash, 1);
    strobeAt = clock + 90;
  } else if (d === 'wave') {
    waves.push({ t: clock, p: 2.2 });
    if (waves.length > 4) waves.shift();
  }
  const el = $('h-drop');
  el.classList.add('on');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('on'), 900);
}
function fire(fx, band) {
  if (fx === 'wave' || fx === 'ring') {
    waves.push({ t: clock, p: 0.5 + env, ring: fx === 'ring' });
    if (waves.length > 4) waves.shift();
  } else if (fx === 'flash') {
    flash = Math.max(flash, S.flash);
    strobeAt = clock + 90;
  } else if (fx === 'areas') {
    for (let k = 0; k < 2; k++) {
      areas.push({
        x: Math.random() * GW,
        y: Math.random() * GH,
        r: 30 + Math.random() * 55,
        i: S.flash * 1.1,
      });
      if (areas.length > 6) areas.shift();
    }
  } else if (fx === 'push') push = Math.max(push, 1);
  else if (fx === 'sparkle') {
    spark = Math.min(1, 0.5 + S.flash);
    sseed = Math.random() * 500;
  }
  const el = $('h-' + band);
  if (el) {
    el.classList.add('on');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('on'), 110);
  }
}
function findSummit(F) {
  let b = 0,
    v = -1e9;
  for (let i = 0; i < F.length; i++)
    if (F[i] > v) {
      v = F[i];
      b = i;
    }
  sumX = b % GW;
  sumY = (b / GW) | 0;
}
