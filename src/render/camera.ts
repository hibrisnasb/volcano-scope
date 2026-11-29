/**
 * The camera: a perspective view orbiting the frame's centre. `viewMix` (0 flat map .. 1 3D) glides it from straight
 * overhead to a 30 degree view; it sways gently (+-14 degrees over 48 s) and pushes in on "Camera push" beats.
 */
import type { Geo } from '../terrain/terrain';
import { lookAt, multiply, perspective, type Vec3 } from './math';

export const FOV = (20 * Math.PI) / 180;
export const ASPECT = 16 / 9;

export interface CameraInput {
  geo: Geo;
  /** 0 flat .. 1 3D (eased) */
  viewMix: number;
  /** terrain height multiplier from the sound (1 = full height) */
  heightScale: number;
  heightExaggeration: number;
  /** user drag: azimuth / elevation offsets, degrees */
  dragAz: number;
  dragEl: number;
  zoom: number;
  /** 0..~0.12 extra zoom from beats */
  push: number;
  sway: boolean;
  timeSec: number;
}

export interface Camera {
  viewProj: Float32Array;
  /** distance from the eye to the target (used for the haze range) */
  distance: number;
  /** metres -> world units */
  zScale: number;
  /** eased viewMix (smoothstep) */
  s3: number;
}

export function computeCamera(c: CameraInput): Camera {
  const { geo } = c;
  const s3 = c.viewMix * c.viewMix * (3 - 2 * c.viewMix);
  const hh = geo.kmH / geo.kmW;
  const zScale = ((c.heightExaggeration * 2) / geo.kmW / 1000) * s3 * c.heightScale;
  const top = (geo.peak - geo.low) * zScale;
  const el = ((90 - (90 - 30 - c.dragEl) * s3) * Math.PI) / 180;
  const sway = c.sway ? 14 * Math.sin((c.timeSec * 2 * Math.PI) / 48) : 0;
  const az = ((c.dragAz + sway) * s3 * Math.PI) / 180;
  const distance = ((hh / Math.tan(FOV / 2)) * (1 - 0.02 * s3)) / (c.zoom * (1 + c.push));
  const target: Vec3 = [0, top * 0.3, hh * 0.1 * s3];
  const ce = Math.cos(el),
    se = Math.sin(el);
  const eye: Vec3 = [
    target[0] + distance * ce * Math.sin(az),
    target[1] + distance * se,
    target[2] + distance * ce * Math.cos(az),
  ];
  const up: Vec3 = [-se * Math.sin(az), ce, -se * Math.cos(az)];
  const viewProj = multiply(perspective(FOV, ASPECT, 0.05, 40), lookAt(eye, target, up));
  return { viewProj, distance, zScale, s3 };
}
