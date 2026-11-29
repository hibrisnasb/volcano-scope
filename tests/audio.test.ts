import { describe, expect, it } from 'vitest';
import { SoundAnalyser } from '../src/audio/analysis';
import { BufferReader } from '../src/audio/ingest';
import { FFT_SIZE, OfflineSpectrum, createWindow } from '../src/audio/window';
import { DEFAULT_SETTINGS } from '../src/config/settings';

const SR = 48000;

describe('OfflineSpectrum (AnalyserNode-equivalent)', () => {
  it('puts a sine in the right bin at the Blackman-window level', () => {
    const w = createWindow(SR);
    const bin = 100,
      f = (bin * SR) / FFT_SIZE;
    for (let i = 0; i < FFT_SIZE; i++) w.timeDomain[i] = Math.sin((2 * Math.PI * f * i) / SR);
    new OfflineSpectrum().compute(w);
    let best = 0;
    for (let k = 1; k < w.freqDb.length; k++) if (w.freqDb[k] > w.freqDb[best]) best = k;
    expect(best).toBe(bin);
    // amplitude 1 sine: |X| / N = coherent gain 0.42 / 2 = 0.21 -> -13.6 dB
    expect(w.freqDb[bin]).toBeCloseTo(20 * Math.log10(0.21), 1);
    expect(w.freqByte[bin]).toBe(255);
  });

  it('reports silence as very low', () => {
    const w = createWindow(SR);
    new OfflineSpectrum().compute(w);
    expect(Math.max(...w.freqDb)).toBeLessThan(-200);
    expect(Math.max(...w.freqByte)).toBe(0);
  });
});

/** a synthetic kick: 60 Hz burst with a fast decay, every `beatSec` */
function kicks(seconds: number, beatSec: number): Float32Array {
  const out = new Float32Array(Math.round(seconds * SR));
  for (let t0 = 0.25; t0 < seconds; t0 += beatSec) {
    const s0 = Math.round(t0 * SR);
    for (let i = 0; i < 0.3 * SR && s0 + i < out.length; i++)
      out[s0 + i] += 0.9 * Math.sin((2 * Math.PI * 60 * i) / SR) * Math.exp(-i / (0.06 * SR));
  }
  return out;
}

function run(samples: Float32Array, seconds: number, fps = 60) {
  const reader = new BufferReader({ sampleRate: SR, channels: [samples] });
  const a = new SoundAnalyser();
  const hits: { t: number; band: string }[] = [];
  let maxLevel = 0;
  for (let i = 0; i < seconds * fps; i++) {
    const t = i / fps;
    const f = a.analyse(reader.windowAt(t), t * 1000, DEFAULT_SETTINGS);
    for (const b of f.hits) hits.push({ t, band: b });
    maxLevel = Math.max(maxLevel, f.level);
  }
  return { hits, maxLevel };
}

describe('SoundAnalyser', () => {
  it('finds each kick once', () => {
    const beat = 60 / 112;
    const { hits, maxLevel } = run(kicks(8, beat), 8);
    const kickHits = hits.filter(h => h.band === 'kick');
    const expected = Math.floor((8 - 0.25) / beat) + 1;
    // the first beat or two warm the history up; after that every kick fires, nothing else does
    expect(kickHits.length).toBeGreaterThanOrEqual(expected - 2);
    expect(kickHits.length).toBeLessThanOrEqual(expected);
    expect(hits.filter(h => h.band === 'snare' || h.band === 'hats')).toHaveLength(0);
    expect(maxLevel).toBeGreaterThan(0.5);
  });

  it('stays quiet on silence', () => {
    const { hits, maxLevel } = run(new Float32Array(4 * SR), 4);
    expect(hits).toHaveLength(0);
    expect(maxLevel).toBe(0);
  });

  it('fades the level when the source stops', () => {
    const a = new SoundAnalyser();
    a.features.level = 1;
    a.analyse(null, 0, DEFAULT_SETTINGS);
    expect(a.features.active).toBe(false);
    expect(a.features.level).toBeCloseTo(0.95);
  });
});
