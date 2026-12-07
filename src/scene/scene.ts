/**
 * The simulation: which volcano is shown, the morph between volcanoes, the pulse, and every sound effect.
 *
 * `step(dtMs, ...)` advances everything by one frame and returns a FrameState for the renderer. The live page calls
 * it from requestAnimationFrame; the video exporter calls it with a fixed 1000/fps, so an export is frame-exact and
 * independent of how fast the machine renders.
 *
 * Behaviour (agreed with the user, see CLAUDE.md):
 *  - Silent: the RISE (lines switch on lowest -> summit) then the SWEEP (pulse eases summit <-> lowest forever).
 *  - With sound: loudness sets the drawn level; each beat band fires its chosen effect; drops can move on.
 *  - Switching volcano always morphs the height field (3-20 s), re-tracing the contours every frame.
 */
import { LOOKS, postLookOf, type PostLook } from '../config/looks';
import { BANDS, type Band, type Effect, type Settings } from '../config/settings';
import type { AudioFeatures } from '../audio/analysis';
import { ContourTracer, findSummit } from '../terrain/contours';
import { fineOf, geoOf, stepFor, type Geo, type TerrainLibrary, type VolcanoMeta } from '../terrain/terrain';
import type { FrameState } from './frame';
import { CameraDirector } from './director';
import { growMycelium, hashKey, type MyceliumNet } from '../terrain/mycelium';

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const approach = (v: number, target: number, maxStep: number) =>
  v + Math.sign(target - v) * Math.min(Math.abs(target - v), maxStep);

const SHOCKWAVE_MS = 1800;
const MAX_WAVES = 4;
const MAX_AREAS = 6;

interface Morph {
  from: Float32Array;
  to: Float32Array;
  g0: Geo;
  g1: Geo;
  f0: number;
  f1: number;
  t0: number;
  dur: number;
  target: VolcanoMeta;
}
interface Wave {
  t: number;
  power: number;
  ring: boolean;
}
interface Area {
  x: number;
  y: number;
  r: number;
  i: number;
}

export interface SceneHooks {
  /** a new volcano was chosen (start of a morph, or an instant switch) */
  onVolcano?(m: VolcanoMeta): void;
}

/** What happened this frame, for the HUD (band labels blink, Drop label). */
export interface StepEvents {
  fired: Band[];
  drop: boolean;
}

export interface StepResult {
  frame: FrameState;
  events: StepEvents;
  /** the volcano whose name the label should show, and the label's opacity */
  label: VolcanoMeta;
  labelOpacity: number;
}

export class Scene {
  readonly tracer = new ContourTracer();
  /** bumps whenever the contours / heights were re-traced (the renderer re-uploads) */
  contourVersion = 0;
  /** the height field the current contours were traced from */
  heights!: Float32Array;

  index = 0;
  clock = 0;
  private geo!: Geo;
  private fine = 0;
  private morph: Morph | null = null;
  private blend: Float32Array | null = null;
  private busy = false;
  private arrivedAt = 0;
  private label!: VolcanoMeta;
  private summit: [number, number] = [0, 0];

  // pulse
  private phase = 0;
  private revealed = false;
  private pulseDir = 1;
  private lastPulse = 0;
  private slowLevel = 0;
  private heightEnv = 1;

  // effects
  private flash = 0;
  private strobeAt = 0;
  private push = 0;
  /** music-driven camera (shots, phrase changes, cuts on drops) */
  readonly director = new CameraDirector();
  private spark = 0;
  private echoHit = 0;
  private echoSeed = 0;
  private echoAt = 0;
  private sparkSeed = 0;
  private readonly waves: Wave[] = [];
  private readonly areas: Area[] = [];
  private readonly waveU = new Float32Array(16);
  private readonly areaU = new Float32Array(24);
  private readonly specU = new Float32Array(24);

  // mycelium ("Draw as: Mycelium"): one network per volcano, grown once and cached
  private readonly nets = new Map<string, MyceliumNet>();
  /** the network on screen (the renderer re-uploads when the version bumps) */
  mycelium: MyceliumNet | null = null;
  myceliumVersion = 0;
  private mycKey = '';
  private mycMix: number;
  private mycReach = 0;
  private mycPulse = 0;
  private mycFront = 0;
  private mycTips = 0;
  private mycSeed = 0;
  private mycFlow = 0.25;

  // eased view state
  private viewMix: number;
  private solidMix: number;
  private readonly post: PostLook;

  constructor(
    private readonly lib: TerrainLibrary,
    private readonly settings: Settings,
    private readonly opts: { reducedMotion?: boolean; hooks?: SceneHooks; random?: () => number } = {},
  ) {
    this.viewMix = settings.view === '3d' ? 1 : 0;
    this.solidMix = settings.drawAs === 'solid' ? 1 : 0;
    this.mycMix = settings.drawAs === 'mycelium' ? 1 : 0;
    this.post = postLookOf(LOOKS[settings.look]);
    if (opts.reducedMotion) {
      this.revealed = true;
      this.phase = 1;
    }
  }

  private get W() {
    return this.lib.width;
  }
  private get H() {
    return this.lib.height;
  }
  private get list() {
    return this.lib.list;
  }
  private rand(): number {
    return (this.opts.random ?? Math.random)();
  }

  get current(): VolcanoMeta {
    return this.list[this.index];
  }
  get morphing(): boolean {
    return this.morph !== null;
  }

  /** Show volcano `index` straight away (its field must be loaded). */
  start(index: number): void {
    this.index = index;
    this.arrive(this.list[index]);
    void this.lib.load(this.list[(index + 1) % this.list.length]).catch(() => {});
  }

  private retrace(field: Float32Array): void {
    this.tracer.trace(field, this.W, this.H, stepFor(this.fine));
    this.heights = field;
    this.contourVersion++;
  }

  private arrive(m: VolcanoMeta): void {
    const field = this.lib.get(m.key)!;
    this.summit = findSummit(field, this.W);
    this.geo = geoOf(m);
    this.fine = fineOf(m);
    this.retrace(field);
    this.arrivedAt = this.clock;
    this.label = m;
  }

  /** Move to volcano n (wraps), morphing over durMs (default: the Morph length setting). */
  async goTo(n: number, durMs?: number): Promise<void> {
    const list = this.list;
    n = ((n % list.length) + list.length) % list.length;
    if (!this.geo || this.busy) return;
    const target = list[n];
    if (!this.lib.get(target.key)) {
      this.busy = true;
      try {
        await this.lib.load(target);
      } catch {
        return;
      } finally {
        this.busy = false;
      }
    }
    this.beginMorph(n, durMs);
  }

  private beginMorph(n: number, durMs?: number): void {
    const target = this.list[n];
    this.opts.hooks?.onVolcano?.(target);
    if (this.opts.reducedMotion) {
      this.index = n;
      this.arrive(target);
      return;
    }
    const from = (this.morph ? this.blend! : this.lib.get(this.current.key)!).slice();
    this.morph = {
      from,
      to: this.lib.get(target.key)!,
      g0: { ...this.geo },
      g1: geoOf(target),
      f0: this.fine,
      f1: fineOf(target),
      t0: this.clock,
      dur: durMs || this.settings.morphSec * 1000,
      target,
    };
    this.blend ??= new Float32Array(this.W * this.H);
    this.index = n;
    void this.lib.load(this.list[(n + 1) % this.list.length]).catch(() => {});
  }

  /** Start the auto-advance timer again (after the setting changed). */
  resetAdvanceTimer(): void {
    this.arrivedAt = this.clock;
  }

  private fire(fx: Effect, level: number): void {
    const S = this.settings;
    if (fx === 'wave' || fx === 'ring') {
      this.waves.push({ t: this.clock, power: 0.5 + level, ring: fx === 'ring' });
      if (this.waves.length > MAX_WAVES) this.waves.shift();
    } else if (fx === 'flash') {
      this.flash = Math.max(this.flash, S.flashStrength);
      this.strobeAt = this.clock + 90;
    } else if (fx === 'areas') {
      for (let k = 0; k < 2; k++) {
        this.areas.push({
          x: this.rand() * this.W,
          y: this.rand() * this.H,
          r: 30 + this.rand() * 55,
          i: S.flashStrength * 1.1,
        });
        if (this.areas.length > MAX_AREAS) this.areas.shift();
      }
    } else if (fx === 'push') this.push = Math.max(this.push, 1);
    else if (fx === 'echo') this.echoHit = Math.max(this.echoHit, 1);
    else if (fx === 'sparkle') {
      this.spark = Math.min(1, 0.5 + S.flashStrength);
      this.sparkSeed = this.rand() * 500;
    }
  }

  private onDrop(): void {
    const d = this.settings.reactions.drop;
    if (d === 'next' && !this.morph) void this.goTo(this.index + 1, 2500);
    else if (d === 'flash') {
      this.flash = Math.max(this.flash, 1);
      this.strobeAt = this.clock + 90;
    } else if (d === 'wave') {
      this.waves.push({ t: this.clock, power: 2.2, ring: false });
      if (this.waves.length > MAX_WAVES) this.waves.shift();
    }
  }

  /**
   * Advance one frame.
   * @param rdt   real time since the last frame, ms (capped at 100)
   * @param paused  freeze the picture (effects still fade, view transitions still ease)
   * @param audio   this frame's sound features (not re-analysed while paused)
   */
  /** the network for a volcano: grown on first use (a few hundred ms at most), then cached */
  private netFor(key: string): MyceliumNet | null {
    let net = this.nets.get(key);
    if (!net) {
      const field = this.lib.get(key);
      if (!field) return null;
      net = growMycelium(field, this.W, this.H, hashKey(key));
      this.nets.set(key, net);
    }
    return net;
  }

  /**
   * Mycelium growth, driven by the sound ("both": reach AND weight):
   *  - loudness sets how far the growth front wants to be (and how fast nutrients stream along the strands);
   *    it grows briskly and withers back slowly
   *  - kicks and bass send a nutrient pulse outward from the origins that swells the strands it passes
   *  - hi-hats make the growing tips glint; a drop is a burst of growth
   *  - no sound: it grows over 25 s, then breathes gently
   *  - a new volcano: the old network withers back, then the new one grows from the ground up
   */
  private stepMycelium(dt: number, sound: boolean, audio: AudioFeatures, drop: boolean): void {
    if (this.mycMix <= 0 && this.settings.drawAs !== 'mycelium') return;
    const want = this.current.key;
    if (this.mycKey !== want) {
      this.mycReach = Math.max(0, this.mycReach - dt / 700);
      if (this.mycReach <= 0 || !this.mycelium) {
        const net = this.netFor(want);
        if (net) {
          this.mycelium = net;
          this.mycKey = want;
          this.myceliumVersion++;
          this.mycReach = this.opts.reducedMotion ? 1 : 0;
        }
      }
    } else if (!this.opts.reducedMotion) {
      let target: number;
      if (sound) target = 0.1 + 0.9 * Math.pow(Math.max(0, audio.level), 0.8);
      else {
        const t = (this.clock - this.arrivedAt) / 25000;
        target = t < 1 ? t : 0.88 + 0.12 * Math.sin(this.clock / 4000);
      }
      const rate = target > this.mycReach ? dt / 1200 : dt / 3500;
      this.mycReach += Math.sign(target - this.mycReach) * Math.min(Math.abs(target - this.mycReach), rate);
    }
    if (drop) {
      this.mycReach = Math.min(1, this.mycReach + 0.3);
      this.mycPulse = 1.5;
      this.mycFront = 0;
    }
    if (sound && dt > 0) {
      if (audio.hits.some(b => b === 'kick' || b === 'bass')) {
        this.mycPulse = Math.max(this.mycPulse, 1);
        this.mycFront = 0;
      }
      if (audio.hits.includes('hats')) {
        this.mycTips = 1;
        this.mycSeed = this.rand() * 100;
      }
    }
    const decay = (x: number) => Math.pow(x, dt / 16.7);
    this.mycPulse *= decay(0.955);
    this.mycTips *= decay(0.8);
    this.mycFront += (dt / 1500) * Math.max(this.mycReach, 0.2);
    // streaming speed follows the loudness (eased), gentle in silence
    const flowTarget = sound ? 0.15 + 0.85 * Math.max(0, audio.level) : 0.25;
    this.mycFlow += (flowTarget - this.mycFlow) * Math.min(1, dt / 400);
  }

  step(rdt: number, paused: boolean, audio: AudioFeatures): StepResult {
    const S = this.settings;
    rdt = Math.min(100, rdt);
    const dt = paused ? 0 : rdt;
    this.clock += dt;
    const events: StepEvents = { fired: [], drop: false };

    // view transitions: 3D <-> flat (1.4 s), lines <-> solid (0.7 s), look post values (250 ms)
    this.viewMix = approach(this.viewMix, S.view === '3d' ? 1 : 0, rdt / 1400);
    this.solidMix = approach(this.solidMix, S.drawAs === 'solid' ? 1 : 0, rdt / 700);
    this.mycMix = approach(this.mycMix, S.drawAs === 'mycelium' ? 1 : 0, rdt / 900);
    {
      const T = LOOKS[S.look],
        k = Math.min(1, rdt / 250),
        P = this.post;
      P.soft += (T.soft - P.soft) * k;
      P.lift += (T.lift - P.lift) * k;
      P.vig += (T.vig - P.vig) * k;
      for (const key of ['ground', 'bgA', 'bgB', 'halo'] as const)
        for (let i = 0; i < 3; i++) P[key][i] += (T[key][i] - P[key][i]) * k;
    }

    if (!paused && audio.drop) {
      events.drop = true;
      this.onDrop();
    }

    // terrain: morph or still
    let labelOpacity = 1;
    if (this.morph) {
      const m = this.morph,
        u = Math.min(1, (this.clock - m.t0) / m.dur),
        e = ease(u);
      if (dt > 0 || !this.tracer.count) {
        const blend = this.blend!;
        for (let i = 0; i < blend.length; i++) blend[i] = m.from[i] + (m.to[i] - m.from[i]) * e;
        this.fine = m.f0 + (m.f1 - m.f0) * e;
        this.retrace(blend);
        this.summit = findSummit(blend, this.W);
      }
      const L = (x: number, y: number) => x + (y - x) * e;
      this.geo = {
        kmW: L(m.g0.kmW, m.g1.kmW),
        kmH: L(m.g0.kmH, m.g1.kmH),
        low: L(m.g0.low, m.g1.low),
        peak: L(m.g0.peak, m.g1.peak),
      };
      labelOpacity = u < 0.3 ? 1 - u / 0.3 : u > 0.7 ? (u - 0.7) / 0.3 : 0;
      if (u > 0.5) this.label = m.target;
      if (u >= 1) {
        this.morph = null;
        this.blend = null;
        this.arrive(m.target);
      }
    }

    // the pulse level
    const geo = this.geo;
    const bottom = Math.ceil(geo.low / 40) * 40,
      top = Math.floor(geo.peak / 40) * 40,
      span = Math.max(40, top - bottom);
    const relief = geo.peak - geo.low,
      period = Math.min(9000, 3500 + relief * 1.6);
    const sound = audio.active;
    let P: number;
    if (sound) {
      // with sound, loudness always decides how much of the mountain is drawn
      P = bottom + span * audio.level;
      this.revealed = true;
    } else {
      // silent: the rise, then the sweep (eases summit -> lowest -> summit ...)
      if (!this.opts.reducedMotion) this.phase += dt / period;
      P = bottom + span * (0.5 - 0.5 * Math.cos(Math.PI * this.phase));
      if (this.phase >= 1) this.revealed = true;
    }
    P = Math.round(P / 40) * 40;
    if (P !== this.lastPulse) {
      this.pulseDir = P > this.lastPulse ? 1 : -1;
      this.lastPulse = P;
    }

    // loudness modes. Fragments follows the SWINGS of the sound (above its ~3 s average opens the lines up)
    const mode = S.reactions.loudness,
      onlyHits = sound && mode === 'off',
      fragDrive = Math.max(0, Math.min(1, 0.3 + (audio.level - this.slowLevel) * 2.5)),
      fragmentCoverage = sound && mode === 'frag' ? 0.08 + (S.fragmentAmount - 0.08) * fragDrive : 1;
    this.slowLevel += (audio.level - this.slowLevel) * Math.min(1, rdt / 3000);
    if (onlyHits) P = -1e6;
    else if (sound && (mode === 'all' || mode === 'breathe')) P = 1e6;
    const baseAlpha = !sound
      ? 1
      : mode === 'breathe'
        ? Math.min(1, S.baseBrightness * (0.15 + 1.1 * audio.level))
        : S.baseBrightness;

    // each band fires its own effect
    if (!paused)
      for (const b of audio.hits) {
        this.fire(S.reactions[b], audio.level);
        events.fired.push(b);
      }
    if (this.strobeAt && this.clock >= this.strobeAt) {
      this.flash = Math.max(this.flash, S.flashStrength * 0.75); // lightning: a second, weaker strobe
      this.strobeAt = 0;
    }
    const decay = (x: number) => Math.pow(x, rdt / 16.7);
    this.flash *= decay(0.8);
    this.push *= decay(0.88);
    this.spark *= decay(0.78);
    this.echoHit *= decay(0.86);
    // Echo: only when a sound's effect is set to Echo. Then a gentle vibration with the loudness, plus the hits;
    // the slicing jumps to a new pattern ~14 times a second
    const echoChosen = BANDS.some(b => S.reactions[b] === 'echo');
    const echo = echoChosen
      ? Math.min(1, (sound ? S.echoVibration * 0.45 * audio.level : 0) + this.echoHit * S.echoStrength)
      : 0;
    if (echo > 0.002 && this.clock - this.echoAt > 70) {
      this.echoAt = this.clock;
      this.echoSeed = (this.echoSeed + 17.31) % 997;
    }
    for (const a of this.areas) a.i *= decay(0.9);
    for (let i = 0; i < MAX_AREAS; i++) {
      const a = this.areas[i];
      this.areaU.set(a ? [a.x, a.y, a.r, a.i] : [0, 0, 1, 0], i * 4);
    }

    // terrain height can follow the loudness, from flat in silence to full height
    const drive = sound ? audio.level : 1;
    if (!paused)
      this.heightEnv +=
        (drive - this.heightEnv) * Math.min(1, ((drive > this.heightEnv ? 0.14 : 0.035) * rdt) / 16.7);
    const heightScale = sound
      ? Math.max(0.02, 1 - S.heightFollowsLoudness + S.heightFollowsLoudness * this.heightEnv)
      : 1;

    // shockwaves: 1.8 s each. Default: a front that runs DOWN the slopes (a height, summit -> valley); "ring": radial
    while (this.waves.length && this.clock - this.waves[0].t > SHOCKWAVE_MS) this.waves.shift();
    const WV = this.waveU;
    WV.fill(0);
    for (let i = 0; i < MAX_WAVES; i++) WV[i * 4 + 2] = 1;
    this.waves.forEach((w, i) => {
      const u = (this.clock - w.t) / SHOCKWAVE_MS,
        f = 1 - u,
        e = 1 - f * f;
      if (w.ring) {
        WV[i * 4] = Math.hypot(this.W, this.H) * 0.75 * e;
        WV[i * 4 + 2] = 10 + 26 * u;
      } else {
        WV[i * 4] = geo.peak - (geo.peak - geo.low) * e;
        WV[i * 4 + 2] = -(45 + 110 * u);
      }
      WV[i * 4 + 1] = S.shockwaveStrength * (w.ring ? 420 : 300) * w.power * Math.pow(f, 1.5);
      WV[i * 4 + 3] = Math.min(1, S.shockwaveStrength * 1.4) * Math.pow(f, 1.2);
    });
    for (let i = 0; i < 24; i++) this.specU[i] = sound ? audio.spectrum[i] : 0;

    // auto-advance; in the silent sweep wait for the pulse to reach the summit, so the morph starts from the top
    if (
      S.autoAdvanceSec > 0 &&
      !this.morph &&
      this.clock - this.arrivedAt > S.autoAdvanceSec * 1000 &&
      (sound || P >= top - 40)
    )
      void this.goTo(this.index + 1);

    const ghost =
      !this.revealed ||
      onlyHits ||
      (sound && mode !== 'level' && mode !== 'frag') ||
      (sound && S.linesAbove === 'hide')
        ? 0
        : sound
          ? S.ghostLines * 0.35
          : S.ghostLines;

    this.stepMycelium(dt, sound, audio, events.drop);

    // music-driven camera: phrases of kicks glide to the next shot, drops cut
    const cameraPose =
      S.camera === 'music' && !this.opts.reducedMotion
        ? this.director.step(dt, {
            energy: sound ? audio.level : 0.35,
            beat: !paused && sound && audio.hits.includes('kick'),
            drop: events.drop,
          })
        : null;

    return {
      events,
      label: this.label,
      labelOpacity,
      frame: {
        geo,
        pulseLevel: P,
        pulseDir: this.pulseDir,
        baseAlpha,
        ghost,
        fragmentCoverage,
        fine: this.fine,
        flash: this.flash,
        sparkle: this.spark,
        sparkleSeed: this.sparkSeed,
        flashAreas: this.areaU,
        shockwaves: WV,
        summit: this.summit,
        spectrumStrength: sound && S.reactions.spectrum !== 'off' ? S.spectrumStrength : 0,
        spectrum: this.specU,
        echo,
        echoSeed: this.echoSeed,
        heightScale,
        cameraPush: S.cameraPush * 0.12 * this.push,
        camera: cameraPose,
        mycelium: {
          mix: this.mycMix,
          reach: this.mycReach,
          pulse: Math.min(1.5, this.mycPulse),
          front: this.mycFront,
          flow: this.mycFlow,
          tips: this.mycTips,
          seed: this.mycSeed,
        },
        timeSec: this.clock / 1000,
        viewMix: this.viewMix,
        solidMix: this.solidMix,
        post: this.post,
      },
    };
  }
}
