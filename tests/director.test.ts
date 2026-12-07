import { describe, expect, it } from 'vitest';
import { loadSettings, STORAGE_KEY } from '../src/config/settings';
import { CameraDirector, PACING, QUIET_SHOT_MS, SHOTS, type DirectorInput } from '../src/scene/director';

const FRAME = 1000 / 60;
const quiet: DirectorInput = { energy: 0, beat: false, drop: false };
/** ~112 bpm (the demo rhythm): calm enough for the slow drone flight */
const SLOW_EVERY = 32;
/** 180 bpm, loud: fast enough for cuts */
const FAST_EVERY = 20;
const slow: DirectorInput = { energy: 0.6, beat: true, drop: false };
const fast: DirectorInput = { energy: 0.8, beat: true, drop: false };

/** run n frames; every `every`-th frame carries a kick */
function run(d: CameraDirector, frames: number, input: DirectorInput = quiet, every = 0) {
  let pose = d.step(0, quiet);
  for (let i = 1; i <= frames; i++)
    pose = d.step(FRAME, every && i % every === 0 ? input : { ...input, beat: false });
  return pose;
}
const secs = (s: number) => Math.round((s * 1000) / FRAME);

describe('CameraDirector (music-driven camera)', () => {
  it('starts on the first shot, in the slow drone flight', () => {
    const d = new CameraDirector();
    const p = d.step(0, quiet);
    expect(d.shotIndex).toBe(0);
    expect(d.mode).toBe('contemplative');
    expect(p.el).toBe(SHOTS[0].el);
    expect(p.zoom).toBe(SHOTS[0].zoom);
  });

  it('stays on a shot through calm music for at least 20 s and 32 kicks', () => {
    const d = new CameraDirector();
    run(d, 16 * SLOW_EVERY, slow, SLOW_EVERY); // 16 kicks: the old camera would have moved on here
    expect(d.shotIndex).toBe(0);
    run(d, secs(18) - 16 * SLOW_EVERY, slow, SLOW_EVERY); // 32+ kicks, but under 20 s
    expect(d.shotIndex).toBe(0);
    expect(d.mode).toBe('contemplative');
    run(d, secs(3), slow, SLOW_EVERY); // past 20 s: the next kick moves on
    expect(d.shotIndex).toBe(1);
  });

  it('glides slowly to the next shot (no jump), arriving after the long glide', () => {
    const d = new CameraDirector();
    run(d, secs(21), slow, SLOW_EVERY);
    expect(d.shotIndex).toBe(1);
    const soon = run(d, 30, slow, SLOW_EVERY);
    expect(soon.el).toBeGreaterThan(SHOTS[1].el + 10); // still mostly where it was (30 deg), heading to 12 deg
    const later = run(d, secs(PACING.contemplative.glideMs / 1000 + 4), slow, SLOW_EVERY);
    expect(Math.abs(later.el - SHOTS[1].el)).toBeLessThan(3); // within the drone float
    expect(Math.abs(later.zoom - SHOTS[1].zoom)).toBeLessThan(0.1);
  });

  it('meets a drop in calm music with a quicker glide, not a cut', () => {
    const d = new CameraDirector();
    run(d, secs(3), slow, SLOW_EVERY);
    const p = d.step(FRAME, { energy: 0.9, beat: true, drop: true });
    expect(d.shotIndex).toBe(1);
    expect(p.el).toBeGreaterThan(25); // still near the old shot (30 deg): gliding, not cut
  });

  it('cuts in sync only when the music is really fast and loud', () => {
    const d = new CameraDirector();
    run(d, 15 * FAST_EVERY, fast, FAST_EVERY);
    expect(d.mode).toBe('energetic');
    expect(d.bpm).toBeGreaterThan(170);
    expect(d.shotIndex).toBe(0);
    const p = run(d, FAST_EVERY + 2, fast, FAST_EVERY); // the 16th kick
    expect(d.shotIndex).toBe(1);
    expect(Math.abs(p.el - SHOTS[1].el)).toBeLessThan(3); // already there: a cut
  });

  it('cuts on a drop in fast music, skipping one shot for contrast', () => {
    const d = new CameraDirector();
    run(d, 10 * FAST_EVERY, fast, FAST_EVERY);
    expect(d.mode).toBe('energetic');
    const p = d.step(FRAME, { energy: 1, beat: true, drop: true });
    expect(d.shotIndex).toBe(2);
    expect(Math.abs(p.el - SHOTS[2].el)).toBeLessThan(3);
  });

  it('settles back into the slow flight when the music calms down', () => {
    const d = new CameraDirector();
    run(d, 10 * FAST_EVERY, fast, FAST_EVERY);
    expect(d.mode).toBe('energetic');
    run(d, secs(10), { energy: 0.15, beat: true, drop: false }, SLOW_EVERY);
    expect(d.mode).toBe('contemplative');
  });

  it('keeps moving slowly in silence', () => {
    const d = new CameraDirector();
    run(d, secs(QUIET_SHOT_MS / 1000 - 1));
    expect(d.shotIndex).toBe(0);
    run(d, secs(2));
    expect(d.shotIndex).toBe(1);
  });

  it('is deterministic (the video export gets the same moves)', () => {
    const script = (d: CameraDirector) => {
      const out: number[] = [];
      for (let i = 0; i < 4000; i++) {
        const p = d.step(FRAME, { energy: (i % 90) / 90, beat: i % 30 === 0, drop: i === 2500 });
        if (i % 100 === 0) out.push(p.az, p.el, p.zoom, p.focus);
      }
      return out;
    };
    expect(script(new CameraDirector())).toEqual(script(new CameraDirector()));
  });

  it('defaults to the music-driven camera and repairs a bad saved value', () => {
    const store = (v: Record<string, string>) => ({ getItem: (k: string) => v[k] ?? null });
    expect(loadSettings(store({})).camera).toBe('music');
    expect(loadSettings(store({ [STORAGE_KEY]: JSON.stringify({ camera: 'drone' }) })).camera).toBe('music');
    expect(loadSettings(store({ [STORAGE_KEY]: JSON.stringify({ camera: 'classic' }) })).camera).toBe(
      'classic',
    );
  });
});
