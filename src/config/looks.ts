/**
 * "Looks": colour scheme + finishing-pass settings. The colour ramps themselves live in the shader (`baseCol`);
 * these are the post-processing values each look eases toward when it is chosen.
 */
export type LookId = 'height' | 'thermal' | 'inferno' | 'red';
export type Vec3 = [number, number, number];

export interface Look {
  /** default for the Glow slider when the look is picked */
  glow: number;
  /** default for the Grain slider when the look is picked */
  grain: number;
  /** soft focus (blend toward a blurred copy) */
  soft: number;
  /** lifted blacks */
  lift: number;
  /** vignette strength */
  vig: number;
  ground: Vec3;
  bgA: Vec3;
  bgB: Vec3;
  /** coloured glow around the mountain's silhouette (Inferno, Red light) */
  halo: Vec3;
}

const BLACK: Vec3 = [0, 0, 0];

export const LOOKS: Record<LookId, Look> = {
  height: {
    glow: 0.3,
    grain: 0.02,
    soft: 0,
    lift: 0,
    vig: 0.25,
    ground: BLACK,
    bgA: BLACK,
    bgB: BLACK,
    halo: BLACK,
  },
  thermal: {
    glow: 0.7,
    grain: 0.09,
    soft: 0.3,
    lift: 0.035,
    vig: 0.55,
    ground: BLACK,
    bgA: BLACK,
    bgB: BLACK,
    halo: BLACK,
  },
  inferno: {
    glow: 0.55,
    grain: 0.04,
    soft: 0.1,
    lift: 0,
    vig: 0.3,
    ground: BLACK,
    bgA: BLACK,
    bgB: BLACK,
    halo: [0.5, 0.08, 0.55],
  },
  red: {
    glow: 0.5,
    grain: 0.06,
    soft: 0.15,
    lift: 0,
    vig: 0.55,
    ground: BLACK,
    bgA: BLACK,
    bgB: BLACK,
    halo: [0.42, 0.03, 0.02],
  },
};

/** Index of each look in the shader's `look` uniform. */
export const LOOK_INDEX: Record<LookId, number> = { height: 0, thermal: 1, inferno: 2, red: 3 };

export const isLookId = (v: unknown): v is LookId => typeof v === 'string' && v in LOOKS;

/** A mutable copy of a look's post values (the renderer eases these toward the chosen look). */
export interface PostLook {
  soft: number;
  lift: number;
  vig: number;
  ground: Vec3;
  bgA: Vec3;
  bgB: Vec3;
  halo: Vec3;
}

export const postLookOf = (l: Look): PostLook => ({
  soft: l.soft,
  lift: l.lift,
  vig: l.vig,
  ground: [...l.ground],
  bgA: [...l.bgA],
  bgB: [...l.bgB],
  halo: [...l.halo],
});
