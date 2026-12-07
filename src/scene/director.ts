/**
 * The music-driven camera: a small "director" that flies the camera around the volcano with the music.
 *
 * Two temperaments, chosen from the music itself:
 *  - CONTEMPLATIVE (default): a slow drone flight. A shot lasts at least 20 s and about 8 bars (32 kicks); the
 *    camera glides to the next one over 8 s; inside a shot it orbits slowly and floats (a gentle rise and fall and a
 *    soft drift in and out). A drop starts a quicker but still smooth 4 s glide. In silence a shot lasts 30 s and the
 *    glide 10 s. The whole path is smoothed, so nothing can jolt it.
 *  - ENERGETIC: only when the music is really fast (kick tempo about 140 BPM or more, and loud). Then the camera
 *    cuts in sync: a hard cut every 4 bars (16 kicks) and on every drop. When the music calms down (below about
 *    130 BPM, or quiet), it settles back into the slow flight.
 *
 * Pure simulation: no DOM, no GL, no randomness. The same inputs always give the same camera, so the offline video
 * exporter gets exactly the moves the live view shows. The Scene steps it and puts the pose in the FrameState; the
 * renderer turns the pose into a view matrix (render/camera.ts).
 */

export interface CameraPose {
  /** azimuth around the mountain, degrees (0 = looking north from the south) */
  az: number;
  /** elevation above the horizon, degrees (90 = straight down) */
  el: number;
  /** zoom multiplier (1 = the whole frame in view) */
  zoom: number;
  /** 0 = aim at the frame centre .. 1 = aim at the summit */
  focus: number;
}

export interface Shot extends CameraPose {
  name: string;
  /** drift around the mountain, degrees per second at full loudness (sign = direction) */
  drift: number;
}

/** The shot list, in playing order. Consecutive shots contrast: high/low, near/far. */
export const SHOTS: readonly Shot[] = [
  { name: 'orbit', az: 0, el: 30, zoom: 1, focus: 0, drift: 5 },
  { name: 'ridge pass', az: -35, el: 12, zoom: 1.3, focus: 0.25, drift: 7 },
  { name: 'overview', az: -10, el: 62, zoom: 0.85, focus: 0, drift: 3 },
  { name: 'summit', az: 20, el: 40, zoom: 2.1, focus: 1, drift: 9 },
  { name: 'low wide', az: 45, el: 18, zoom: 0.95, focus: 0.1, drift: -6 },
];

export type DirectorMode = 'contemplative' | 'energetic';

export interface Pacing {
  /** kicks before the next shot */
  beatsPerShot: number;
  /** never leave a shot sooner than this */
  minShotMs: number;
  /** move to the next shot: glide length (0 = hard cut) */
  glideMs: number;
  /** on a drop: glide length (0 = hard cut) and how many shots to move on */
  dropGlideMs: number;
  dropSkip: number;
  /** drift speed inside a shot (x the shot's own drift) */
  driftScale: number;
  /** how quickly the camera follows its target, ms (smoothing time constant) */
  smoothMs: number;
}

export const PACING: Record<DirectorMode, Pacing> = {
  contemplative: {
    beatsPerShot: 32,
    minShotMs: 20000,
    glideMs: 8000,
    dropGlideMs: 4000,
    dropSkip: 1,
    driftScale: 0.4,
    smoothMs: 1200,
  },
  energetic: {
    beatsPerShot: 16,
    minShotMs: 0,
    glideMs: 0,
    dropGlideMs: 0,
    dropSkip: 2,
    driftScale: 1,
    smoothMs: 120,
  },
};

/** silence or ambient music (no beat for 4 s): a shot lasts this long, with this glide */
export const QUIET_SHOT_MS = 30000;
export const QUIET_GLIDE_MS = 10000;
/** tempo needed to switch to cuts (with hysteresis), and the loudness that must come with it */
export const FAST_BPM = 140;
export const CALM_BPM = 130;
export const FAST_ENERGY = 0.35;

export interface DirectorInput {
  /** loudness 0..1 (drives the drift speed) */
  energy: number;
  /** a kick was detected this frame (counts towards the phrase and the tempo) */
  beat: boolean;
  /** a drop was detected this frame */
  drop: boolean;
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export class CameraDirector {
  private index = 0;
  private beats = 0;
  /** director clock, ms */
  private clock = 0;
  /** time since the shot started, ms */
  private shotMs = 0;
  /** time since the last beat, ms (decides "quiet" pacing) */
  private sinceBeatMs = Infinity;
  /** recent kick times, for the tempo */
  private readonly beatTimes: number[] = [];
  /** loudness, averaged over a few seconds */
  private energyAvg = 0;
  private modeNow: DirectorMode = 'contemplative';
  /** accumulated drift of the current shot, degrees */
  private driftDeg = 0;
  /** pose we are gliding from, and glide progress */
  private from: CameraPose | null = null;
  private glideMs = 0;
  private glideLen = 0;
  /** the pose actually shown (smoothed), and whether the next frame must jump (a cut) */
  private shown: CameraPose = this.target();
  private jump = true;

  get shotIndex(): number {
    return this.index;
  }

  get shotName(): string {
    return SHOTS[this.index].name;
  }

  /** contemplative (slow drone flight) or energetic (cuts in sync with fast music) */
  get mode(): DirectorMode {
    return this.modeNow;
  }

  /** kick tempo in BPM from the recent kicks, or 0 when there is no steady beat */
  get bpm(): number {
    const t = this.beatTimes;
    if (t.length < 5 || this.sinceBeatMs > 3000) return 0;
    const gaps = t.slice(1).map((v, i) => v - t[i]);
    gaps.sort((a, b) => a - b);
    const median = gaps[gaps.length >> 1];
    return median > 0 ? 60000 / median : 0;
  }

  /** advance by dtMs; returns the camera pose for this frame */
  step(dtMs: number, input: DirectorInput): CameraPose {
    this.clock += dtMs;
    this.shotMs += dtMs;
    this.sinceBeatMs += dtMs;
    const energy = Math.max(0, Math.min(1, input.energy));
    this.energyAvg += (energy - this.energyAvg) * Math.min(1, dtMs / 3000);
    if (input.beat) {
      this.beats++;
      this.sinceBeatMs = 0;
      this.beatTimes.push(this.clock);
      if (this.beatTimes.length > 9) this.beatTimes.shift();
    }

    // temperament from the music: cuts only for really fast, loud music (with hysteresis, so it doesn't flicker)
    const bpm = this.bpm;
    if (this.modeNow === 'contemplative' && bpm >= FAST_BPM && this.energyAvg >= FAST_ENERGY)
      this.modeNow = 'energetic';
    else if (this.modeNow === 'energetic' && (bpm < CALM_BPM || this.energyAvg < FAST_ENERGY * 0.7))
      this.modeNow = 'contemplative';
    const p = PACING[this.modeNow];

    const shot = SHOTS[this.index];
    this.driftDeg += shot.drift * p.driftScale * (0.3 + 0.7 * energy) * (dtMs / 1000);

    const quiet = this.sinceBeatMs > 4000;
    if (input.drop) this.next(p.dropSkip, p.dropGlideMs);
    else if (!quiet && this.beats >= p.beatsPerShot && this.shotMs >= p.minShotMs) this.next(1, p.glideMs);
    else if (quiet && this.shotMs > QUIET_SHOT_MS) this.next(1, QUIET_GLIDE_MS);

    // where the camera wants to be: the shot (plus drift), or part-way through a glide to it
    const to = this.target();
    let want = to;
    if (this.from) {
      this.glideMs += dtMs;
      const t = ease(Math.min(1, this.glideMs / this.glideLen));
      want = {
        az: mix(this.from.az, to.az, t),
        el: mix(this.from.el, to.el, t),
        zoom: mix(this.from.zoom, to.zoom, t),
        focus: mix(this.from.focus, to.focus, t),
      };
      if (this.glideMs >= this.glideLen) this.from = null;
    }

    // follow it smoothly (a cut jumps straight there)
    if (this.jump) {
      this.shown = { ...want };
      this.jump = false;
    } else {
      const k = 1 - Math.exp(-dtMs / p.smoothMs);
      const s = this.shown;
      this.shown = {
        az: s.az + (want.az - s.az) * k,
        el: s.el + (want.el - s.el) * k,
        zoom: s.zoom + (want.zoom - s.zoom) * k,
        focus: s.focus + (want.focus - s.focus) * k,
      };
    }
    return { ...this.shown };
  }

  /** the current shot: its framing, the drift so far, and the drone float (slow rise/fall, drift in/out) */
  private target(): CameraPose {
    const s = SHOTS[this.index],
      t = (this.clock ?? 0) / 1000,
      calm = this.modeNow === 'contemplative' ? 1 : 0.3;
    return {
      az: s.az + (this.driftDeg ?? 0),
      el: s.el + 2.5 * calm * Math.sin((t * 2 * Math.PI) / 19),
      zoom: s.zoom * (1 + 0.05 * calm * Math.sin((t * 2 * Math.PI) / 27)),
      focus: s.focus,
    };
  }

  /** move on by `by` shots; glideMs 0 = hard cut */
  private next(by: number, glideMs: number): void {
    this.from = glideMs > 0 ? { ...this.shown } : null;
    this.jump = glideMs === 0;
    this.glideMs = 0;
    this.glideLen = glideMs;
    this.index = (this.index + by) % SHOTS.length;
    this.beats = 0;
    this.shotMs = 0;
    this.driftDeg = 0;
  }
}
