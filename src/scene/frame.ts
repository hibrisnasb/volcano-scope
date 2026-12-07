/**
 * Everything the renderer needs to draw one frame. The Scene produces it from the clock, the sound and the
 * settings; the Renderer only turns it into pixels. Keeping this boundary explicit is what lets the offline video
 * exporter run the exact same simulation at a fixed frame rate.
 */
import type { LookId, PostLook } from '../config/looks';
import type { Geo } from '../terrain/terrain';
import type { CameraPose } from './director';

export interface FrameState {
  geo: Geo;
  /** pulse level (m); -1e6 = nothing drawn, +1e6 = everything drawn */
  pulseLevel: number;
  /** +1 when the pulse is rising, -1 when falling (the trail follows it) */
  pulseDir: number;
  /** brightness of lines at or below the pulse */
  baseAlpha: number;
  /** brightness of lines above the pulse */
  ghost: number;
  /** "Fragments": share of each line piece that shows (1 = whole lines) */
  fragmentCoverage: number;
  /** 1 when 20 m lines are shown */
  fine: number;
  flash: number;
  sparkle: number;
  sparkleSeed: number;
  /** 6 x (x, y, radius, intensity) */
  flashAreas: Float32Array;
  /** 4 x (front, lift m, width, glow) */
  shockwaves: Float32Array;
  /** grid cell of the summit (centre of ring shockwaves) */
  summit: [number, number];
  /** Echo, 0..1 (vibration with the loudness + hits), and the seed of its slicing */
  echo: number;
  echoSeed: number;
  /** 0 when the spectrum is off */
  spectrumStrength: number;
  /** 24 bands, 0..1 */
  spectrum: Float32Array;
  /** terrain height multiplier (sound can flatten it) */
  heightScale: number;
  /** extra zoom from "Camera push" beats */
  cameraPush: number;
  /** the mycelium layer ("Draw as: Mycelium") */
  mycelium: MyceliumFrame;
  /** shot chosen by the music-driven camera; null = classic camera (fixed view, optional sway) */
  camera: CameraPose | null;
  /** scene time, seconds (sway, grain) */
  timeSec: number;
  /** 0 flat .. 1 3D */
  viewMix: number;
  /** 0 lines .. 1 solid */
  solidMix: number;
  /** finishing-pass values, eased toward the chosen look */
  post: PostLook;
}

export interface MyceliumFrame {
  /** layer opacity, eased 0..1 when switching to or from Mycelium */
  mix: number;
  /** growth front, in birth units 0..1 (the sound drives it) */
  reach: number;
  /** nutrient pulse strength (kicks and bass) and its position along the network (birth units) */
  pulse: number;
  front: number;
  /** streaming speed along the strands, 0..1 (follows the loudness; gentle in silence) */
  flow: number;
  /** tip glint strength (hi-hats) and its pattern */
  tips: number;
  seed: number;
}

/** Settings and view state the renderer reads directly (not simulated). */
export interface RenderOptions {
  look: LookId;
  heightExaggeration: number;
  sway: boolean;
  showLines: boolean;
  showPulse: boolean;
  edgeFade: number;
  distanceHaze: number;
  glow: number;
  grain: number;
  dragAz: number;
  dragEl: number;
  zoom: number;
  /** line width in pixels */
  lineWidth: number;
  /** output width / 2560: keeps glow and grain the same size at 4K (1 for the live view) */
  resScale: number;
}
