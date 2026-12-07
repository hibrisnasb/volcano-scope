/**
 * Renders the demo rhythm without Web Audio (Node has none), following the same score as `DemoRhythm`
 * (`demoStep`): the kick's pitch and gain envelopes, high-passed noise hats, a low-passed sawtooth pad with its
 * 4-bar swell. A close stand-in for `renderDemoRhythm`, deterministic (seeded noise, no detune).
 */
import { DEMO_BPM, demoStep } from '../src/audio/demo';

/** When the first eighth note starts (renderDemoRhythm starts the demo at 0.1 s). */
export const DEMO_START = 0.1;
export const EIGHTH = 60 / DEMO_BPM / 2;
/** 16 bars of 8 eighths */
export const PHRASE_SEC = 16 * 8 * EIGHTH;

/** RBJ biquad (what BiquadFilterNode implements), Q = 1 like its default. */
function biquad(type: 'lowpass' | 'highpass', f0: number, sr: number) {
  const w0 = (2 * Math.PI * f0) / sr,
    alpha = Math.sin(w0) / 2,
    cos = Math.cos(w0),
    a0 = 1 + alpha;
  const b1 = (type === 'lowpass' ? 1 - cos : -(1 + cos)) / a0,
    b0 = Math.abs(b1) / 2,
    a1 = (-2 * cos) / a0,
    a2 = (1 - alpha) / a0;
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  return (x: number) => {
    const y = b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    return y;
  };
}

export function renderDemo(seconds: number, sr: number): Float32Array {
  const out = new Float32Array(Math.ceil(seconds * sr));
  let seed = 12345;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 2 - 1;
  const noise = Float32Array.from({ length: Math.round(sr * 0.05) }, rand);

  for (let n = 0; DEMO_START + n * EIGHTH < seconds; n++) {
    const step = demoStep(n),
      s0 = Math.round((DEMO_START + n * EIGHTH) * sr);
    if (step.kick) {
      // pitch 130 -> 42 Hz (exponential, 0.18 s), gain 1 -> 0.001 (exponential, 0.35 s), stops at 0.4 s
      let phase = 0;
      for (let i = 0; i < 0.4 * sr && s0 + i < out.length; i++) {
        const tau = i / sr,
          f = tau < 0.18 ? 130 * Math.pow(42 / 130, tau / 0.18) : 42,
          g = tau < 0.35 ? Math.pow(0.001, tau / 0.35) : 0.001;
        out[s0 + i] += g * Math.sin(phase);
        phase += (2 * Math.PI * f) / sr;
      }
    }
    const hp = biquad('highpass', 7000, sr);
    for (let i = 0; i < noise.length * 2 && s0 + i < out.length; i++)
      out[s0 + i] += step.hatGain * hp(i < noise.length ? noise[i] : 0);
  }

  // pad: three saws through a 900 Hz low-pass, gain gliding to each eighth's target (time constant 0.4 s)
  const lp = biquad('lowpass', 900, sr);
  let gain = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    if (t >= DEMO_START) {
      const n = Math.floor((t - DEMO_START) / EIGHTH);
      gain += (demoStep(n).padGain - gain) * (1 - Math.exp(-1 / (0.4 * sr)));
    }
    let saw = 0;
    if (t >= DEMO_START) for (const f of [110, 164.8, 220.5]) saw += 0.08 * (2 * ((t * f) % 1) - 1);
    out[i] += gain * lp(saw);
  }
  for (let i = 0; i < out.length; i++) out[i] *= 0.55;
  return out;
}
