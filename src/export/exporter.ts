/**
 * Offline video export: renders the scene frame by frame at a fixed frame rate (any resolution, 4K by default),
 * driven by an AudioBuffer, and encodes it with WebCodecs into an MP4 (H.264 preferred; HEVC / VP9 / AV1 as
 * fallbacks) with the sound as AAC (or Opus).
 *
 * The export uses its own Scene, SoundAnalyser and Renderer (on an OffscreenCanvas), so it is frame-exact and never
 * depends on how fast this machine can draw. The live page's settings are copied at the start; changing them during
 * an export has no effect on it.
 *
 *   AudioBuffer --BufferReader.windowAt(t)--> AudioWindow --SoundAnalyser--> AudioFeatures
 *        |                                                                      |
 *        |                                       Scene.step(1000/fps) <---------+
 *        |                                              |
 *        |                                       Renderer.render  ->  CanvasSource (VideoEncoder)  -+
 *        +-------------------------------------> AudioBufferSource (AudioEncoder) -----------------+-> MP4
 */
import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  Quality,
  StreamTarget,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
  type StreamTargetChunk,
  type VideoCodec,
} from 'mediabunny';
import { SoundAnalyser } from '../audio/analysis';
import { BufferReader, trimBuffer } from '../audio/ingest';
import type { Settings } from '../config/settings';
import { Renderer } from '../render/renderer';
import type { RenderOptions } from '../scene/frame';
import { Scene } from '../scene/scene';
import type { TerrainLibrary } from '../terrain/terrain';

export interface ExportProgress {
  frame: number;
  frames: number;
  elapsedMs: number;
  /** estimated time left, ms */
  etaMs: number;
}

export interface ExportOptions {
  library: TerrainLibrary;
  /** copied at the start */
  settings: Settings;
  /** index of the volcano to start on */
  startIndex: number;
  /** camera as the viewer left it */
  view: { dragAz: number; dragEl: number; zoom: number };
  /** the soundtrack, already trimmed to the export length */
  audio: AudioBuffer;
  /** true: ignore the audio for the picture (silent rise + sweep) but still use its length */
  silent?: boolean;
  width: number;
  fps: number;
  /** video bits per second */
  videoBitrate: number;
  /** where the MP4 goes: a stream (e.g. a file the user picked), or null to keep it in memory and return a Blob */
  writable?: WritableStream<StreamTargetChunk> | null;
  signal?: AbortSignal;
  onProgress?(p: ExportProgress): void;
}

export interface ExportResult {
  /** the MP4 when no writable was given */
  blob: Blob | null;
  videoCodec: VideoCodec;
  audioCodec: string | null;
  frames: number;
  seconds: number;
}

export class ExportCancelled extends Error {
  constructor() {
    super('Export cancelled.');
  }
}

/** Is video export possible in this browser? */
export const canExportVideo = (): boolean =>
  typeof VideoEncoder !== 'undefined' && typeof OffscreenCanvas !== 'undefined';

/** Bitrate for a quality preset, scaled from 4K 30 fps by pixel count and (sub-linearly) frame rate. */
export function bitrateFor(preset: 'standard' | 'high' | 'max', width: number, fps: number): number {
  const at4k30 = { standard: 30e6, high: 50e6, max: 80e6 }[preset];
  const height = Math.round((width * 9) / 16);
  return Math.round(at4k30 * ((width * height) / (3840 * 2160)) * Math.pow(fps / 30, 0.7));
}

/** Line width that matches the live view (2 px at 2560 wide), scaled to the export width. */
export const exportLineWidth = (width: number) => 2 * (width / 2560);

export async function exportVideo(o: ExportOptions): Promise<ExportResult> {
  if (!canExportVideo())
    throw new Error('This browser cannot encode video (WebCodecs is missing). Try Chrome or Edge.');
  const width = Math.round(o.width / 2) * 2,
    height = Math.round((width * 9) / 16 / 2) * 2; // encoders want even sizes
  const seconds = o.audio.duration,
    frames = Math.max(1, Math.round(seconds * o.fps)),
    frameMs = 1000 / o.fps;
  const checkAbort = () => {
    if (o.signal?.aborted) throw new ExportCancelled();
  };

  // every volcano may appear (auto-advance, drops), so load them all first
  await o.library.loadAll();
  checkAbort();

  const settings: Settings = structuredClone(o.settings);
  const canvas = new OffscreenCanvas(width, height);
  const renderer = new Renderer(canvas, o.library.width, o.library.height, { preserveDrawingBuffer: true });
  renderer.setSize(width);
  const scene = new Scene(o.library, settings);
  scene.start(o.startIndex);
  const analyser = new SoundAnalyser();
  const reader = new BufferReader(o.audio);
  const renderOpts: RenderOptions = {
    look: settings.look,
    heightExaggeration: settings.heightExaggeration,
    sway: settings.sway,
    showLines: settings.showLines,
    showPulse: settings.showPulse,
    edgeFade: settings.edgeFade,
    distanceHaze: settings.distanceHaze,
    glow: settings.glow,
    grain: settings.grain,
    ...o.view,
    lineWidth: exportLineWidth(width),
    resScale: width / 2560,
  };

  // ---- encoder setup
  const videoCodec = await getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], {
    width,
    height,
    bitrate: o.videoBitrate,
    frameRate: o.fps,
  });
  if (!videoCodec)
    throw new Error(`This browser cannot encode ${width}×${height} video. Try a lower resolution.`);
  // a silent export has no sound track at all
  const audioCodec = o.silent
    ? null
    : await getFirstEncodableAudioCodec(['aac', 'opus'], {
        numberOfChannels: o.audio.numberOfChannels,
        sampleRate: o.audio.sampleRate,
        bitrate: 256e3,
      });

  const memory = !o.writable;
  const target = memory ? new BufferTarget() : new StreamTarget(o.writable!, { chunked: true });
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: memory ? 'in-memory' : false }),
    target,
  });
  const video = new CanvasSource(canvas, {
    codec: videoCodec,
    quality: new Quality({ bitrate: o.videoBitrate }),
    keyFrameInterval: 2,
  });
  output.addVideoTrack(video, { frameRate: o.fps });
  const audio = audioCodec
    ? new AudioBufferSource({ codec: audioCodec, quality: new Quality({ bitrate: 256e3 }) })
    : null;
  if (audio) output.addAudioTrack(audio);
  await output.start();

  const t0 = performance.now();
  let audioSec = 0,
    uploaded = -1,
    uploadedMycelium = -1;
  try {
    for (let i = 0; i < frames; i++) {
      checkAbort();
      const t = i / o.fps;
      // feed the soundtrack one second ahead of the picture, so the muxer can interleave
      while (audio && audioSec < seconds && audioSec <= t + 1) {
        await audio.add(trimBuffer(o.audio, audioSec, Math.min(1, seconds - audioSec)));
        audioSec += 1;
      }
      const features = analyser.analyse(o.silent ? null : reader.windowAt(t), t * 1000, settings);
      const step = scene.step(frameMs, false, features);
      if (scene.contourVersion !== uploaded) {
        renderer.upload(scene.tracer.segments, scene.tracer.count, scene.heights);
        uploaded = scene.contourVersion;
      }
      if (scene.mycelium && scene.myceliumVersion !== uploadedMycelium) {
        renderer.uploadMycelium(scene.mycelium);
        uploadedMycelium = scene.myceliumVersion;
      }
      renderer.render(step.frame, renderOpts);
      await video.add(t, 1 / o.fps);
      if (o.onProgress && (i % 5 === 0 || i === frames - 1)) {
        const elapsedMs = performance.now() - t0;
        o.onProgress({ frame: i + 1, frames, elapsedMs, etaMs: (elapsedMs / (i + 1)) * (frames - i - 1) });
      }
    }
    while (audio && audioSec < seconds) {
      await audio.add(trimBuffer(o.audio, audioSec, Math.min(1, seconds - audioSec)));
      audioSec += 1;
    }
    checkAbort();
    await output.finalize();
  } catch (e) {
    await output.cancel().catch(() => {});
    throw e;
  } finally {
    renderer.dispose();
  }
  const buf = memory ? (target as BufferTarget).buffer : null;
  return {
    blob: buf ? new Blob([buf], { type: 'video/mp4' }) : null,
    videoCodec,
    audioCodec,
    frames,
    seconds,
  };
}
