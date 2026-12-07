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

  describe('echo', () => {
    const withEcho = {
      ...DEFAULT_SETTINGS,
      reactions: { ...DEFAULT_SETTINGS.reactions, snare: 'echo' as const },
    };
    const sound = (level: number, hits: AudioFeatures['hits'] = []) => ({
      ...silent(),
      active: true,
      level,
      hits,
    });

    it('stays still without sound', () => {
      const s = new Scene(lib, withEcho);
      s.start(0);
      expect(s.step(16, false, silent()).frame.echo).toBe(0);
    });

    it('vibrates gently with the loudness', () => {
      const s = new Scene(lib, withEcho);
      s.start(0);
      const quiet = s.step(16, false, sound(0.1)).frame.echo,
        loud = s.step(16, false, sound(0.9)).frame.echo;
      expect(loud).toBeGreaterThan(quiet);
      expect(loud).toBeLessThan(0.2); // a shimmer, not a hit
    });

    it('slices hard on its hit, then settles', () => {
      const s = new Scene(lib, withEcho);
      s.start(0);
      const hit = s.step(16, false, sound(0.5, ['snare'])).frame;
      expect(hit.echo).toBeGreaterThan(0.5);
      let f = hit;
      for (let i = 0; i < 60; i++) f = s.step(16, false, sound(0.5)).frame;
      expect(f.echo).toBeLessThan(0.2);
    });

    it('is off unless a sound is set to Echo, even when loud', () => {
      const s = new Scene(lib, DEFAULT_SETTINGS);
      s.start(0);
      for (let i = 0; i < 10; i++) expect(s.step(16, false, sound(1, ['snare', 'kick'])).frame.echo).toBe(0);
    });

    it('can be switched off with the sliders', () => {
      const s = new Scene(lib, { ...withEcho, echoStrength: 0, echoVibration: 0 });
      s.start(0);
      expect(s.step(16, false, sound(0.9, ['snare'])).frame.echo).toBe(0);
    });
  });

  describe('mycelium', () => {
    const myc = { ...DEFAULT_SETTINGS, drawAs: 'mycelium' as const, autoAdvanceSec: 0 };
    const run = (s: Scene, ms: number, a: Partial<AudioFeatures> = {}) => {
      let r = s.step(16, false, { ...silent(), ...a });
      for (let t = 16; t < ms; t += 16) r = s.step(16, false, { ...silent(), ...a });
      return r.frame.mycelium;
    };

    it('grows a network for the volcano on screen, from nothing', () => {
      const s = new Scene(lib, myc);
      s.start(0);
      const first = s.step(16, false, silent()).frame.mycelium;
      expect(s.mycelium?.count).toBeGreaterThan(50);
      expect(first.reach).toBeLessThan(0.01);
      expect(first.mix).toBe(1);
    });

    it('reaches further when the sound is louder, and withers back in quiet', () => {
      const loud = new Scene(lib, myc),
        soft = new Scene(lib, myc);
      loud.start(0);
      soft.start(0);
      const a = run(loud, 4000, { active: true, level: 0.9 }),
        b = run(soft, 4000, { active: true, level: 0.2 });
      expect(a.reach).toBeGreaterThan(b.reach + 0.3);
      const after = run(loud, 3000, { active: true, level: 0.05 });
      expect(after.reach).toBeLessThan(a.reach);
    });

    it('thickens with kicks and bass, glints on hi-hats, bursts on a drop', () => {
      const s = new Scene(lib, myc);
      s.start(0);
      run(s, 1000, { active: true, level: 0.5 });
      expect(
        s.step(16, false, { ...silent(), active: true, level: 0.5, hits: ['bass'] }).frame.mycelium.pulse,
      ).toBeGreaterThan(0.9);
      expect(
        s.step(16, false, { ...silent(), active: true, level: 0.5, hits: ['hats'] }).frame.mycelium.tips,
      ).toBeGreaterThan(0.75);
      const before = s.step(16, false, { ...silent(), active: true, level: 0.5 }).frame.mycelium.reach;
      const drop = s.step(16, false, { ...silent(), active: true, level: 0.5, drop: true }).frame.mycelium;
      expect(drop.reach).toBeGreaterThan(before + 0.25);
    });

    it('streams faster when the music is louder, and gently in silence', () => {
      const s = new Scene(lib, myc);
      s.start(0);
      const calm = run(s, 2000).flow;
      const loud = run(s, 2000, { active: true, level: 0.9 }).flow;
      const soft = run(s, 2000, { active: true, level: 0.1 }).flow;
      expect(calm).toBeGreaterThan(0.2);
      expect(loud).toBeGreaterThan(soft + 0.5);
    });

    it('grows slowly on its own in silence', () => {
      const s = new Scene(lib, myc);
      s.start(0);
      expect(run(s, 5000).reach).toBeLessThan(0.3);
      expect(run(s, 25000).reach).toBeGreaterThan(0.8);
    });

    it('lets the old network wither before the next volcano grows', async () => {
      const s = new Scene(lib, { ...myc, morphSec: 3 });
      s.start(0);
      run(s, 3000, { active: true, level: 0.9 });
      const old = s.mycelium;
      await s.goTo(1);
      run(s, 200, { active: true, level: 0.9 });
      expect(s.mycelium).toBe(old); // still withering
      run(s, 2500, { active: true, level: 0.9 });
      expect(s.mycelium).not.toBe(old); // now the new volcano's network
    });

    it('accepts Mycelium as a saved choice', () => {
      expect(myc.drawAs).toBe('mycelium');
    });
  });
});
