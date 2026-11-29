import { describe, expect, it } from 'vitest';
import type { AudioFeatures } from '../src/audio/analysis';
import { DEFAULT_SETTINGS } from '../src/config/settings';
import { Scene } from '../src/scene/scene';
import type { TerrainLibrary, VolcanoMeta } from '../src/terrain/terrain';

const W = 32,
  H = 18;
function cone(peak: number, low: number): Float32Array {
  const f = new Float32Array(W * H);
  for (let i = 0; i < H; i++)
    for (let j = 0; j < W; j++) f[i * W + j] = Math.max(low, peak - 300 * Math.hypot(i - H / 2, j - W / 2));
  return f;
}
const list: VolcanoMeta[] = [
  { key: 'a', name: 'A', peak: 5000, low: 2000, km: [30, 17], lat: 0, lon: -78 },
  { key: 'b', name: 'B', peak: 4000, low: 2500, km: [30, 17], lat: -1, lon: -78 },
];
const fields: Record<string, Float32Array> = { a: cone(5000, 2000), b: cone(4000, 2500) };
const lib = {
  width: W,
  height: H,
  list,
  get: (k: string) => fields[k],
  load: async (m: VolcanoMeta) => fields[m.key],
} as unknown as TerrainLibrary;

const silent = (): AudioFeatures => ({
  active: false,
  level: 0,
  spectrum: new Float32Array(24),
  hits: [],
  drop: false,
  tension: 0,
});

describe('Scene', () => {
  it('rises from the lowest line to the summit, then sweeps', () => {
    const s = new Scene(lib, { ...DEFAULT_SETTINGS, autoAdvanceSec: 0 });
    s.start(0);
    const levels: number[] = [];
    for (let i = 0; i < 60 * 20; i++) levels.push(s.step(1000 / 60, false, silent()).frame.pulseLevel);
    // rise duration = min(9 s, 3.5 s + 3000 m x 1.6 ms) = 8.3 s
    const riseEnd = Math.round(8.3 * 60);
    expect(levels[0]).toBe(2000);
    expect(Math.max(...levels.slice(0, riseEnd + 2))).toBe(5000);
    expect(levels[riseEnd * 2]).toBe(2000); // and back down
    // the rise never skips a level
    for (let i = 1; i < riseEnd; i++) expect(levels[i] - levels[i - 1]).toBeLessThanOrEqual(40);
  });

  it('draws up to the sound level', () => {
    const s = new Scene(lib, DEFAULT_SETTINGS);
    s.start(0);
    const f = s.step(16, false, { ...silent(), active: true, level: 0.5 }).frame;
    expect(f.pulseLevel).toBe(3520); // 2000 + 0.5 x 3000, rounded to a 40 m line
    expect(f.baseAlpha).toBe(DEFAULT_SETTINGS.baseBrightness);
  });

  it('morphs to the next volcano over the morph length', async () => {
    const s = new Scene(lib, { ...DEFAULT_SETTINGS, morphSec: 3, autoAdvanceSec: 0 });
    s.start(0);
    await s.goTo(1);
    expect(s.morphing).toBe(true);
    let r = s.step(16, false, silent());
    for (let t = 0; t < 3100; t += 16) r = s.step(16, false, silent());
    expect(s.morphing).toBe(false);
    expect(s.current.key).toBe('b');
    expect(r.frame.geo.peak).toBe(4000);
  });

  it('fires the chosen effect for a hit', () => {
    const s = new Scene(lib, DEFAULT_SETTINGS);
    s.start(0);
    const r = s.step(16, false, { ...silent(), active: true, level: 0.5, hits: ['kick'] });
    expect(r.events.fired).toEqual(['kick']);
    expect(r.frame.shockwaves[1]).toBeGreaterThan(0); // kick = shockwave: lift > 0
  });
});
