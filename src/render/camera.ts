/**
 * The camera: a perspective view orbiting the frame's centre. `viewMix` (0 flat map .. 1 3D) glides it from straight
 * overhead to the 3D view. Classic camera: a 30 degree view that sways gently (+-14 degrees over 48 s). Music-driven
 * camera: the shot (`pose`: angle, elevation, zoom, aim) comes from the CameraDirector. Both push in on beats, and
 * the user's drag and zoom are added on top. Everything 3D scales with viewMix, so the flat map stays a flat map.
 */
import type { Geo } from '../terrain/terrain';
import type { CameraPose } from '../scene/director';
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
  /** shot from the music-driven camera, or null for the classic camera */
  pose: CameraPose | null;
  /** summit position in world units (x, z), used when a shot aims at the summit */
  summitXZ: [number, number];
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
  const p = c.pose;
  const baseEl = p ? p.el : 30;
  const el = ((90 - (90 - baseEl - c.dragEl) * s3) * Math.PI) / 180;
  const sway = !p && c.sway ? 14 * Math.sin((c.timeSec * 2 * Math.PI) / 48) : 0;
  const az = ((c.dragAz + sway + (p ? p.az : 0)) * s3 * Math.PI) / 180;
  const shotZoom = p ? 1 + (p.zoom - 1) * s3 : 1;
  const distance = ((hh / Math.tan(FOV / 2)) * (1 - 0.02 * s3)) / (c.zoom * shotZoom * (1 + c.push));
  // aim: the frame centre, or (summit shots) the summit itself
  const f = p ? p.focus * s3 : 0;
  const target: Vec3 = [
    c.summitXZ[0] * f,
    top * (0.3 + 0.45 * f),
    hh * 0.1 * s3 * (1 - f) + c.summitXZ[1] * f,
  ];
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
