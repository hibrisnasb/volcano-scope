/**
 * The audio ingestion format: one analysis window of sound, as an AnalyserNode would report it.
 *
 * Every source ends up as a stream of AudioWindows:
 *   live (demo synth, audio file, microphone)  -> AnalyserNode            (LiveAudioInput.read)
 *   offline (decoded file, rendered demo)      -> OfflineSpectrum below   (BufferReader.windowAt)
 * The SoundAnalyser only ever sees AudioWindows, so the live view and the video export react identically.
 */

export const FFT_SIZE = 4096;
/** AnalyserNode defaults used for the byte spectrum */
export const MIN_DB = -100;
export const MAX_DB = -30;

export interface AudioWindow {
  sampleRate: number;
  fftSize: number;
  /** the last fftSize samples, mono, -1..1 */
  timeDomain: Float32Array<ArrayBuffer>;
  /** fftSize/2 bins, dB (getFloatFrequencyData) */
  freqDb: Float32Array<ArrayBuffer>;
  /** fftSize/2 bins, 0..255 between MIN_DB and MAX_DB (getByteFrequencyData) */
  freqByte: Uint8Array<ArrayBuffer>;
}

export function createWindow(sampleRate: number, fftSize = FFT_SIZE): AudioWindow {
  return {
    sampleRate,
    fftSize,
    timeDomain: new Float32Array(fftSize),
    freqDb: new Float32Array(fftSize / 2),
    freqByte: new Uint8Array(fftSize / 2),
  };
}

/**
 * The same spectrum an AnalyserNode computes (Web Audio spec, smoothingTimeConstant 0): Blackman window,
 * FFT, magnitude / N, then decibels. Used to analyse decoded audio faster than real time.
 */
export class OfflineSpectrum {
  private readonly re: Float64Array;
  private readonly im: Float64Array;
  private readonly win: Float64Array;
  private readonly rev: Uint32Array;
  private readonly cos: Float64Array;
  private readonly sin: Float64Array;

  constructor(readonly fftSize = FFT_SIZE) {
    const n = fftSize;
    if (n & (n - 1)) throw new Error('fftSize must be a power of two');
    this.re = new Float64Array(n);
    this.im = new Float64Array(n);
    this.win = new Float64Array(n);
    const a = 0.16,
      a0 = (1 - a) / 2,
      a1 = 0.5,
      a2 = a / 2;
    for (let i = 0; i < n; i++)
      this.win[i] = a0 - a1 * Math.cos((2 * Math.PI * i) / n) + a2 * Math.cos((4 * Math.PI * i) / n);
    const bits = Math.log2(n);
    this.rev = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      this.rev[i] = r;
    }
    this.cos = new Float64Array(n / 2);
    this.sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) {
      this.cos[i] = Math.cos((-2 * Math.PI * i) / n);
      this.sin[i] = Math.sin((-2 * Math.PI * i) / n);
    }
  }

  /** Fill w.freqDb and w.freqByte from w.timeDomain. */
  compute(w: AudioWindow): void {
    const n = this.fftSize,
      re = this.re,
      im = this.im,
      td = w.timeDomain;
    for (let i = 0; i < n; i++) {
      const j = this.rev[i];
      re[j] = td[i] * this.win[i];
      im[j] = 0;
    }
    // iterative radix-2 Cooley-Tukey
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1,
        step = n / size;
      for (let start = 0; start < n; start += size) {
        for (let k = 0; k < half; k++) {
          const c = this.cos[k * step],
            s = this.sin[k * step];
          const i = start + k,
            j = i + half;
          const tr = re[j] * c - im[j] * s,
            ti = re[j] * s + im[j] * c;
          re[j] = re[i] - tr;
          im[j] = im[i] - ti;
          re[i] += tr;
          im[i] += ti;
        }
      }
    }
    const scale = 1 / n,
      range = MAX_DB - MIN_DB;
    for (let k = 0; k < n / 2; k++) {
      const mag = Math.hypot(re[k], im[k]) * scale;
      const db = mag > 0 ? 20 * Math.log10(mag) : -1000;
      w.freqDb[k] = db;
      w.freqByte[k] = Math.max(0, Math.min(255, Math.floor(((db - MIN_DB) * 255) / range)));
    }
  }
}
