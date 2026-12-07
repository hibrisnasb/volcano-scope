import { describe, expect, it } from 'vitest';
import { loadSettings, STORAGE_KEY } from '../src/config/settings';
import {
  BEATS_PER_PHRASE,
  CameraDirector,
  GLIDE_MS,
  QUIET_SHOT_MS,
  SHOTS,
  type DirectorInput,
} from '../src/scene/director';

const FRAME = 1000 / 60;
const quiet: DirectorInput = { energy: 0, beat: false, drop: false };
const kick: DirectorInput = { energy: 0.8, beat: true, drop: false };
/** run n frames; `every` frames carry a kick */
function run(d: CameraDirector, frames: number, input: DirectorInput = quiet, every = 0) {
  let pose = d.step(0, quiet);
  for (let i = 1; i <= frames; i++)
    pose = d.step(FRAME, every && i % every === 0 ? input : { ...input, beat: false });
  return pose;
}

describe('CameraDirector (music-driven camera)', () => {
  it('starts on the first shot', () => {
    const d = new CameraDirector();
    const p = d.step(0, quiet);
    expect(d.shotIndex).toBe(0);
    expect(p.el).toBe(SHOTS[0].el);
    expect(p.zoom).toBe(SHOTS[0].zoom);
  });

  it('holds a shot for a phrase of kicks, then glides to the next', () => {
    const d = new CameraDirector();
    // one kick every 32 frames (~112 bpm): one short of a phrase stays on the shot
    run(d, 32 * (BEATS_PER_PHRASE - 1), kick, 32);
    expect(d.shotIndex).toBe(0);
    // the 16th kick moves on, but the pose glides (not there yet one frame later)
    const mid = run(d, 32, kick, 32);
    expect(d.shotIndex).toBe(1);
    expect(mid.el).toBeGreaterThan(SHOTS[1].el);
    // after the glide the pose is the new shot
    const end = run(d, Math.ceil(GLIDE_MS / FRAME) + 2);
    expect(end.el).toBeCloseTo(SHOTS[1].el, 5);
    expect(end.zoom).toBeCloseTo(SHOTS[1].zoom, 5);
  });

  it('cuts on a drop, straight to a contrasting shot', () => {
    const d = new CameraDirector();
    run(d, 60, kick, 32);
    const p = d.step(FRAME, { energy: 1, beat: false, drop: true });
    expect(d.shotIndex).toBe(2);
    // no glide: the very next pose is already the new shot
    expect(p.el).toBe(SHOTS[2].el);
    expect(p.zoom).toBe(SHOTS[2].zoom);
  });

  it('keeps moving slowly in silence', () => {
    const d = new CameraDirector();
    run(d, Math.ceil((QUIET_SHOT_MS - 1000) / FRAME));
    expect(d.shotIndex).toBe(0);
    run(d, Math.ceil(2000 / FRAME));
    expect(d.shotIndex).toBe(1);
  });

  it('drifts faster when the sound is louder', () => {
    const calm = new CameraDirector(),
      loud = new CameraDirector();
    const a = run(calm, 120, { energy: 0, beat: false, drop: false });
    const b = run(loud, 120, { energy: 1, beat: false, drop: false });
    expect(Math.abs(b.az - SHOTS[0].az)).toBeGreaterThan(Math.abs(a.az - SHOTS[0].az) * 2);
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
