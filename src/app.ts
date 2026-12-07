/**
 * The live page: wires the terrain, the audio input, the scene and the renderer together and runs the frame loop.
 * UI modules (src/ui/) get this object and read/change its state.
 */
import { SoundAnalyser } from './audio/analysis';
import { LiveAudioInput } from './audio/input';
import { loadSettings, saveSettings, type Settings, type SourceKind } from './config/settings';
import { Renderer } from './render/renderer';
import type { RenderOptions } from './scene/frame';
import { Scene, type StepResult } from './scene/scene';
import { TerrainLibrary, type VolcanoMeta } from './terrain/terrain';

/** Camera state the viewer controls by dragging, pinching and the Zoom slider. */
export interface ViewState {
  dragAz: number;
  dragEl: number;
  zoom: number;
}

/** Hooks the UI fills in to show what the app is doing. */
export interface AppUi {
  status(text: string): void;
  sourceChanged(kind: SourceKind): void;
  volcanoChanged(m: VolcanoMeta): void;
  frame(step: StepResult): void;
}

/** Largest live drawing buffer (the canvas stays 16:9). */
const MAX_LIVE_WIDTH = 2560;

export class App {
  readonly settings: Settings = loadSettings();
  readonly library: TerrainLibrary;
  readonly analyser = new SoundAnalyser();
  readonly input: LiveAudioInput;
  readonly view: ViewState = { dragAz: 0, dragEl: 0, zoom: 1 };
  readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  renderer!: Renderer;
  scene!: Scene;
  paused = false;
  /** while a video export runs, the live picture stops drawing so the GPU works on the export */
  exporting = false;
  ui!: AppUi;
  private lineWidth = 1;
  private uploaded = -1;
  private uploadedMycelium = -1;
  private last = 0;

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly stage: HTMLElement,
    audioEl: HTMLAudioElement,
    dataBaseUrl: string,
  ) {
    this.library = new TerrainLibrary(dataBaseUrl);
    this.input = new LiveAudioInput(audioEl, {
      onStatus: t => this.ui?.status(t),
      onSource: k => {
        if (k !== 'none') {
          this.settings.lastSource = k;
          this.save();
        }
        this.ui?.sourceChanged(k);
      },
    });
  }

  save(): void {
    saveSettings(this.settings);
  }

  /** Load the manifest and the first volcano. Throws if WebGL2 or the data is unavailable. */
  async init(): Promise<void> {
    await this.library.loadManifest();
    this.renderer = new Renderer(this.canvas, this.library.width, this.library.height);
    const list = this.library.list;
    const start = Math.max(
      0,
      list.findIndex(m => m.key === this.settings.volcano),
    );
    await this.library.load(list[start]);
    this.scene = new Scene(this.library, this.settings, {
      reducedMotion: this.reducedMotion,
      hooks: {
        onVolcano: m => {
          this.settings.volcano = m.key;
          this.save();
          this.ui?.volcanoChanged(m);
        },
      },
    });
    this.scene.start(start);
    this.resize();
    new ResizeObserver(() => this.resize()).observe(this.stage);
  }

  resize(): void {
    const r = this.stage.getBoundingClientRect(),
      dpr = Math.min(2, devicePixelRatio || 1);
    this.renderer.setSize(Math.min(MAX_LIVE_WIDTH, r.width * dpr));
    this.lineWidth = Math.max(0.8, Math.min(1.8, r.width / 1280)) * dpr;
  }

  renderOptions(): RenderOptions {
    const S = this.settings;
    return {
      look: S.look,
      heightExaggeration: S.heightExaggeration,
      sway: S.sway && !this.reducedMotion,
      showLines: S.showLines,
      showPulse: S.showPulse,
      edgeFade: S.edgeFade,
      distanceHaze: S.distanceHaze,
      glow: S.glow,
      grain: S.grain,
      dragAz: this.view.dragAz,
      dragEl: this.view.dragEl,
      zoom: this.view.zoom,
      lineWidth: this.lineWidth,
      resScale: 1,
    };
  }

  run(): void {
    requestAnimationFrame(t => {
      this.last = t;
      this.tick(t);
    });
  }

  private tick(now: number): void {
    const rdt = Math.min(100, now - this.last);
    this.last = now;
    // the sound is not re-analysed while paused (the picture freezes on the last reading)
    const features = this.paused
      ? this.analyser.features
      : this.analyser.analyse(this.input.read(), now, this.settings);
    const step = this.scene.step(rdt, this.paused, features);
    if (!this.exporting) {
      if (this.scene.contourVersion !== this.uploaded) {
        this.renderer.upload(this.scene.tracer.segments, this.scene.tracer.count, this.scene.heights);
        this.uploaded = this.scene.contourVersion;
      }
      if (this.scene.mycelium && this.scene.myceliumVersion !== this.uploadedMycelium) {
        this.renderer.uploadMycelium(this.scene.mycelium);
        this.uploadedMycelium = this.scene.myceliumVersion;
      }
      this.renderer.render(step.frame, this.renderOptions());
    }
    this.ui.frame(step);
    requestAnimationFrame(t => this.tick(t));
  }
}
