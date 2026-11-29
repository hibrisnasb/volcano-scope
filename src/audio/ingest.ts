/**
 * Offline audio ingestion for the video exporter: get a whole track into memory as an AudioBuffer, then read
 * AudioWindows from it at any time position (faster than real time, frame-exact).
 *
 *   decodeAudioFile(file)      any format the browser can decode (MP3, WAV, AAC/M4A, OGG, FLAC, Opus ...)
 *   renderDemoRhythm(seconds)  the demo synth rendered through an OfflineAudioContext
 *   silence(seconds)           for a silent export (the pulse sweeps on its own)
 *   BufferReader               AudioBuffer -> AudioWindow at time t (mono mix, same spectrum as an AnalyserNode)
 */
import { DemoRhythm } from './demo';
import { FFT_SIZE, OfflineSpectrum, createWindow, type AudioWindow } from './window';

export const EXPORT_SAMPLE_RATE = 48000;

export async function decodeAudioFile(file: Blob): Promise<AudioBuffer> {
  const data = await file.arrayBuffer();
  // decodeAudioData resamples to the context's rate; 48 kHz is what AAC/Opus encoders expect
  const ctx = new OfflineAudioContext(2, 1, EXPORT_SAMPLE_RATE);
  try {
    return await ctx.decodeAudioData(data);
  } catch {
    throw new Error('This file could not be decoded as audio. Try MP3, WAV, AAC/M4A, OGG or FLAC.');
  }
}

export async function renderDemoRhythm(seconds: number): Promise<AudioBuffer> {
  const length = Math.ceil(seconds * EXPORT_SAMPLE_RATE);
  const ctx = new OfflineAudioContext(2, length, EXPORT_SAMPLE_RATE);
  const demo = new DemoRhythm(ctx, ctx.destination, 0.1);
  demo.scheduleUntil(seconds);
  return ctx.startRendering();
}

export function silence(seconds: number): AudioBuffer {
  return new AudioBuffer({
    numberOfChannels: 2,
    length: Math.max(1, Math.ceil(seconds * EXPORT_SAMPLE_RATE)),
    sampleRate: EXPORT_SAMPLE_RATE,
  });
}

/** Cut a buffer to [start, start + seconds). */
export function trimBuffer(buf: AudioBuffer, startSec: number, seconds: number): AudioBuffer {
  const from = Math.max(0, Math.floor(startSec * buf.sampleRate));
  const length = Math.max(1, Math.min(buf.length - from, Math.ceil(seconds * buf.sampleRate)));
  const out = new AudioBuffer({ numberOfChannels: buf.numberOfChannels, length, sampleRate: buf.sampleRate });
  for (let c = 0; c < buf.numberOfChannels; c++)
    out.copyToChannel(buf.getChannelData(c).subarray(from, from + length), c);
  return out;
}

/** Reads analysis windows from a buffer, the way an AnalyserNode would hear it while the buffer plays. */
export class BufferReader {
  readonly mono: Float32Array;
  readonly sampleRate: number;
  private readonly spectrum = new OfflineSpectrum(FFT_SIZE);
  private readonly win: AudioWindow;

  constructor(buf: AudioBuffer | { sampleRate: number; channels: Float32Array[] }) {
    const channels =
      'channels' in buf
        ? buf.channels
        : Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c));
    this.sampleRate = buf.sampleRate;
    // AnalyserNode down-mixes to mono with the "speakers" rule: the average of the channels
    const n = channels[0]?.length ?? 0;
    this.mono = new Float32Array(n);
    for (const ch of channels) for (let i = 0; i < n; i++) this.mono[i] += ch[i] / channels.length;
    this.win = createWindow(this.sampleRate, FFT_SIZE);
  }

  get duration(): number {
    return this.mono.length / this.sampleRate;
  }

  /** The window of FFT_SIZE samples that ends at time t (seconds). Silence before the start / after the end. */
  windowAt(t: number): AudioWindow {
    const end = Math.round(t * this.sampleRate),
      start = end - FFT_SIZE,
      td = this.win.timeDomain;
    for (let i = 0; i < FFT_SIZE; i++) {
      const k = start + i;
      td[i] = k >= 0 && k < this.mono.length ? this.mono[k] : 0;
    }
    this.spectrum.compute(this.win);
    return this.win;
  }
}
