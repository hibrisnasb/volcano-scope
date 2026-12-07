/**
 * Turns AudioWindows into the features the picture reacts to:
 *   level      smoothed loudness 0..1 (with Auto level for quiet microphones)
 *   spectrum   24 log bands 40 Hz - 12 kHz, each normalised to its own recent peak
 *   hits       beat onsets per band (spectral flux against the band's own recent mean + k x spread)
 *   drop       the kick slamming back after a breakdown
 *
 * Pure logic: no Web Audio, no DOM. `now` is a time in ms (performance.now() live, frame time when exporting).
 */
import type { Band, Settings } from '../config/settings';
import type { AudioWindow } from './window';

/** Beat bands in Hz: kick thump, bass line above the kick, snare & clap snap, hi-hats. `custom` comes from settings. */
export const BAND_RANGES: Record<Exclude<Band, 'custom'>, [number, number]> = {
  kick: [40, 100],
  bass: [100, 250],
  snare: [1500, 4000],
  hats: [8000, 16000],
};
export const BAND_ORDER: readonly Band[] = ['kick', 'bass', 'snare', 'hats', 'custom'];
export const SPECTRUM_BANDS = 24;
/** flux history per band (~0.75 s at 60 fps) */
const HISTORY = 45;
/**
 * Mean linear magnitude below which a band counts as silent (about -74 dB): onsets need more than this, and the drop
 * detector's kick reference warms up quickly until it gets above it.
 */
const SILENT_ENERGY = 2e-4;

export type DetectionSettings = Pick<
  Settings,
  | 'sensitivity'
  | 'autoLevel'
  | 'smoothing'
  | 'beatThreshold'
  | 'minBeatGapMs'
  | 'customLowHz'
  | 'customHighHz'
>;

export interface AudioFeatures {
  /** true while a sound source is running */
  active: boolean;
  level: number;
  spectrum: Float32Array;
  hits: Band[];
  drop: boolean;
  /** 0..1 build-up before a drop (the Build label) */
  tension: number;
}

interface BandState {
  last: number;
  /** mean linear magnitude of the band's bins this window (not dB), for the drop detector */
  energy: number;
  history: Float32Array;
  head: number;
}

export class SoundAnalyser {
  readonly features: AudioFeatures = {
    active: false,
    level: 0,
    spectrum: new Float32Array(SPECTRUM_BANDS),
    hits: [],
    drop: false,
    tension: 0,
  };
  private bands = {} as Record<Band, BandState>;
  private specMax = new Float32Array(SPECTRUM_BANDS).fill(0.08);
  private mag = new Float32Array(0);
  private prevMag = new Float32Array(0);
  private peakDb = -45;
  private lastT: number | null = null;
  // drop detector
  private fastK = 0;
  private refK = 0;
  private lastDrop = -1e9;
  private lastDropT: number | null = null;

  constructor() {
    for (const b of BAND_ORDER)
      this.bands[b] = { last: -1e9, energy: 0, history: new Float32Array(HISTORY), head: 0 };
  }

  /** Analyse one window (or `null` when no source is running). Returns the shared features object. */
  analyse(w: AudioWindow | null, now: number, s: DetectionSettings): AudioFeatures {
    const F = this.features;
    F.hits = [];
    F.drop = false;
    if (!w) {
      F.active = false;
      F.level += (0 - F.level) * 0.05;
      F.spectrum.fill(0);
      return F;
    }
    F.active = true;

    // loudness
    const td = w.timeDomain;
    let sum = 0;
    for (let i = 0; i < td.length; i++) sum += td[i] * td[i];
    const rms = Math.sqrt(sum / td.length) * s.sensitivity,
      db = 20 * Math.log10(rms + 1e-9),
      dt = Math.min(100, now - (this.lastT ?? now));
    this.lastT = now;
    // Auto level: follow the loudest recent level (falls 0.6 dB/s, never below -45 dB), map the 36 dB under it to 0..1
    this.peakDb = Math.max(db, this.peakDb - dt * 0.0006, -45);
    const lvl = s.autoLevel ? clamp01((db - (this.peakDb - 36)) / 36) : clamp01((db + 52) / 44);
    const attack = 0.35,
      release = 0.02 + 0.3 * (1 - s.smoothing);
    F.level += (lvl - F.level) * (lvl > F.level ? attack : release);

    // onsets by spectral flux (linear magnitudes)
    const hz = w.sampleRate / w.fftSize,
      bins = w.freqDb.length,
      top = Math.min(bins, Math.ceil(16500 / hz));
    if (this.mag.length !== bins) {
      this.mag = new Float32Array(bins);
      this.prevMag = new Float32Array(bins);
    }
    for (let i = 1; i < top; i++) {
      this.prevMag[i] = this.mag[i];
      this.mag[i] = Math.pow(10, w.freqDb[i] / 20);
    }
    const k = 1 + (s.beatThreshold - 1.1) * 2.3; // threshold 1.1 -> k 1, 1.35 -> 1.6, 2.2 -> 3.5
    for (const band of BAND_ORDER) {
      const [f0, f1] = band === 'custom' ? [s.customLowHz, s.customHighHz] : BAND_RANGES[band];
      const d = this.bands[band],
        i0 = Math.max(1, Math.floor(f0 / hz)),
        i1 = Math.min(top - 1, Math.max(i0, Math.ceil(f1 / hz))),
        n = i1 - i0 + 1;
      let flux = 0,
        energy = 0;
      for (let i = i0; i <= i1; i++) {
        const m = this.mag[i],
          df = m - this.prevMag[i];
        energy += m;
        if (df > 0) flux += df;
      }
      flux /= n;
      energy /= n;
      let mu = 0,
        sd = 0;
      for (let j = 0; j < HISTORY; j++) mu += d.history[j];
      mu /= HISTORY;
      for (let j = 0; j < HISTORY; j++) sd += (d.history[j] - mu) ** 2;
      sd = Math.sqrt(sd / HISTORY);
      const gap = band === 'hats' ? Math.max(80, s.minBeatGapMs * 0.5) : s.minBeatGapMs;
      if (flux > mu + k * sd && flux > mu * 1.3 && energy > SILENT_ENERGY && now - d.last > gap) {
        F.hits.push(band);
        d.last = now;
      }
      d.history[d.head] = flux;
      d.head = (d.head + 1) % HISTORY;
      d.energy = energy;
    }
    // a kick also puts energy into 100-250 Hz: when both fire together it is the kick
    if (F.hits.includes('kick') && F.hits.includes('bass')) {
      F.hits.splice(F.hits.indexOf('bass'), 1);
      this.bands.bass.last = now - s.minBeatGapMs + 60;
    }

    this.watchDrop(now);

    // spectrum: 24 log bands, each against its own slowly falling peak
    for (let b = 0; b < SPECTRUM_BANDS; b++) {
      const lo = 40 * Math.pow(300, b / SPECTRUM_BANDS),
        hi = 40 * Math.pow(300, (b + 1) / SPECTRUM_BANDS),
        j0 = Math.max(1, Math.floor(lo / hz)),
        j1 = Math.max(j0, Math.ceil(hi / hz));
      let v = 0;
      for (let j = j0; j <= j1; j++) v += w.freqByte[j];
      v /= (j1 - j0 + 1) * 255;
      this.specMax[b] = Math.max(this.specMax[b] * 0.997, v, 0.08);
      const t = Math.pow(v / this.specMax[b], 2);
      F.spectrum[b] += (t - F.spectrum[b]) * (t > F.spectrum[b] ? 0.6 : 0.18);
    }
    return F;
  }

  /**
   * Drops: a breakdown (kick well below its long-run level for ~2 s) builds tension; the kick slamming back to
   * 0.9x its reference after full tension is the drop (at most one per 8 s).
   * Works on the kick band's linear magnitude: on a dB scale a breakdown over a bass pad never fell below 0.5x.
   */
  private watchDrop(now: number): void {
    const F = this.features;
    const dt = Math.min(100, now - (this.lastDropT ?? now));
    this.lastDropT = now;
    const k = this.bands.kick.energy;
    this.fastK += (k - this.fastK) * (1 - Math.exp(-dt / 300));
    this.refK += (k - this.refK) * (1 - Math.exp(-dt / (this.refK < SILENT_ENERGY ? 1500 : 15000)));
    if (this.fastK < this.refK * 0.5) F.tension = Math.min(1, F.tension + dt / 2200);
    else if (F.tension < 0.8) F.tension = Math.max(0, F.tension - dt / 2500);
    if (F.tension >= 0.8 && this.fastK > this.refK * 0.9 && k > SILENT_ENERGY && now - this.lastDrop > 8000) {
      F.tension = 0;
      this.lastDrop = now;
      F.drop = true;
    } else if (F.tension >= 0.8 && now - this.lastDrop > 8000 && this.fastK < this.refK * 0.5) F.tension = 1;
  }
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
