/**
 * The demo rhythm, synthesised in Web Audio: 112 bpm, kick on every beat, hats on eighths, a sawtooth pad that swells
 * over 4 bars, and a 4-bar breakdown at the end of every 16-bar phrase (so the drop detector has something to find).
 *
 * Works on any BaseAudioContext: live (scheduled a little ahead every 50 ms) or offline (OfflineAudioContext renders
 * the whole length at once for the video exporter).
 */
export const DEMO_BPM = 112;

export interface DemoStep {
  /** a kick starts on this eighth note */
  kick: boolean;
  /** hi-hat gain */
  hatGain: number;
  /** target gain of the pad (4-bar swell) */
  padGain: number;
  /** bars 13-16 of the 16-bar phrase: no kick */
  breakdown: boolean;
}

/**
 * The score of eighth note `n` (from 0): kick on every beat except the last half of every 4th bar and the 4-bar
 * breakdown that ends each 16-bar phrase (the drop is the kick returning on bar 1 of the next phrase).
 * Pure, so tests can render the same rhythm without Web Audio.
 */
export function demoStep(n: number): DemoStep {
  const bar = Math.floor(n / 8),
    inBar = n % 8,
    phrase = bar % 16,
    breakdown = phrase >= 12;
  const swell = 0.5 - 0.5 * Math.cos((n / 8 / 4) * Math.PI);
  return {
    kick: n % 2 === 0 && !breakdown && !(bar % 4 === 3 && inBar >= 4),
    // hats get louder through the breakdown, then fall back to the groove
    hatGain: breakdown ? 0.06 + (0.3 * ((phrase - 12) * 8 + inBar)) / 32 : n % 2 ? 0.18 : 0.08,
    padGain: 0.15 + 0.85 * swell,
    breakdown,
  };
}

export class DemoRhythm {
  private readonly out: GainNode;
  private readonly pad: GainNode;
  private readonly noise: AudioBuffer;
  private readonly oscillators: OscillatorNode[] = [];
  private next: number;
  private n = 0;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly ctx: BaseAudioContext,
    destination: AudioNode,
    startAt = ctx.currentTime + 0.1,
  ) {
    this.out = ctx.createGain();
    this.out.gain.value = 0.55;
    this.out.connect(destination);
    this.pad = ctx.createGain();
    this.pad.gain.value = 0;
    this.pad.connect(this.out);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    lp.connect(this.pad);
    for (const f of [110, 164.8, 220.5]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = (Math.random() - 0.5) * 14;
      const g = ctx.createGain();
      g.gain.value = 0.08;
      o.connect(g).connect(lp);
      o.start(startAt);
      this.oscillators.push(o);
    }
    this.noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.05), ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.next = startAt;
  }

  /** Schedule every eighth note that starts before `until` (context time, seconds). */
  scheduleUntil(until: number): void {
    const ctx = this.ctx,
      eighth = 60 / DEMO_BPM / 2;
    while (this.next < until) {
      const t = this.next,
        step = demoStep(this.n);
      if (step.kick) {
        const o = ctx.createOscillator(),
          g = ctx.createGain();
        o.frequency.setValueAtTime(130, t);
        o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
        g.gain.setValueAtTime(1, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
        o.connect(g).connect(this.out);
        o.start(t);
        o.stop(t + 0.4);
      }
      const h = ctx.createBufferSource(),
        hg = ctx.createGain(),
        hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 7000;
      h.buffer = this.noise;
      hg.gain.value = step.hatGain;
      h.connect(hp).connect(hg).connect(this.out);
      h.start(t);
      this.pad.gain.setTargetAtTime(step.padGain, t, 0.4);
      this.next += eighth;
      this.n++;
    }
  }

  /** Live use: keep a quarter second scheduled ahead. */
  startLive(): void {
    const tick = () => this.scheduleUntil(this.ctx.currentTime + 0.25);
    tick();
    this.timer = setInterval(tick, 50);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    try {
      this.out.disconnect();
      for (const o of this.oscillators) o.stop();
    } catch {
      /* already stopped */
    }
  }
}
