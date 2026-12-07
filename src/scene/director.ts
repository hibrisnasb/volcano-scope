/**
 * The music-driven camera: a small "director" that chooses camera shots from the music.
 *
 *  - It holds a shot for a musical phrase (16 kicks, about 4 bars), then glides to the next one (2.5 s).
 *  - On a drop it CUTS (no glide) to a contrasting shot, together with the volcano change.
 *  - Without a beat (silence, ambient music) it still moves on, slowly, every 14 s.
 *  - Inside a shot the camera drifts around the mountain; louder sound drifts faster.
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

export const BEATS_PER_PHRASE = 16;
export const GLIDE_MS = 2500;
/** with no beats, move on after this long, with a slower glide */
export const QUIET_SHOT_MS = 14000;
export const QUIET_GLIDE_MS = 4000;

export interface DirectorInput {
  /** loudness 0..1 (drives the drift speed) */
  energy: number;
  /** a kick was detected this frame (counts towards the phrase) */
  beat: boolean;
  /** a drop was detected this frame: hard cut */
  drop: boolean;
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export class CameraDirector {
  private index = 0;
  private beats = 0;
  /** time since the shot started, ms */
  private shotMs = 0;
  /** time since the last beat, ms (decides "quiet" pacing) */
  private sinceBeatMs = Infinity;
  /** accumulated drift of the current shot, degrees */
  private driftDeg = 0;
  /** pose we are gliding from, and glide progress */
  private from: CameraPose | null = null;
  private glideMs = 0;
  private glideLen = GLIDE_MS;
  private last: CameraPose = this.target();

  /** index of the shot being shown (for tests and the HUD) */
  get shotIndex(): number {
    return this.index;
  }

  get shotName(): string {
    return SHOTS[this.index].name;
  }

  /** advance by dtMs; returns the camera pose for this frame */
  step(dtMs: number, input: DirectorInput): CameraPose {
    this.shotMs += dtMs;
    this.sinceBeatMs += dtMs;
    if (input.beat) {
      this.beats++;
      this.sinceBeatMs = 0;
    }
    const shot = SHOTS[this.index];
    this.driftDeg += shot.drift * (0.3 + 0.7 * Math.max(0, Math.min(1, input.energy))) * (dtMs / 1000);

    if (input.drop) {
      // hard cut: skip one shot so the cut lands on a contrasting view
      this.next(2, 0);
    } else if (this.beats >= BEATS_PER_PHRASE) {
      this.next(1, GLIDE_MS);
    } else if (this.sinceBeatMs > 4000 && this.shotMs > QUIET_SHOT_MS) {
      this.next(1, QUIET_GLIDE_MS);
    }

    const to = this.target();
    let pose = to;
    if (this.from) {
      this.glideMs += dtMs;
      const t = ease(Math.min(1, this.glideMs / this.glideLen));
      pose = {
        az: mix(this.from.az, to.az, t),
        el: mix(this.from.el, to.el, t),
        zoom: mix(this.from.zoom, to.zoom, t),
        focus: mix(this.from.focus, to.focus, t),
      };
      if (this.glideMs >= this.glideLen) this.from = null;
    }
    this.last = pose;
    return pose;
  }

  private target(): CameraPose {
    const s = SHOTS[this.index];
    return { az: s.az + (this.driftDeg ?? 0), el: s.el, zoom: s.zoom, focus: s.focus };
  }

  /** move on by `by` shots; glideMs 0 = hard cut */
  private next(by: number, glideMs: number): void {
    this.from = glideMs > 0 ? { ...this.last } : null;
    this.glideMs = 0;
    this.glideLen = glideMs;
    this.index = (this.index + by) % SHOTS.length;
    this.beats = 0;
    this.shotMs = 0;
    this.driftDeg = 0;
  }
}
