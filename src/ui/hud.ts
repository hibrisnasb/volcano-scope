/**
 * Everything on screen around the picture: the HUD buttons, keyboard shortcuts, the idle fade, drag-and-drop of audio
 * files, the sound source buttons, the level meter, band labels and the live spectrum view, and the volcano label.
 */
import type { App, AppUi } from '../app';
import { formatElapsed, LiveRecorder, recordingName } from '../export/recorder';
import { download } from './export-panel';
import { BAND_RANGES } from '../audio/analysis';
import type { SourceKind } from '../config/settings';
import type { StepResult } from '../scene/scene';
import type { VolcanoMeta } from '../terrain/terrain';
import { blink, byId, onSegment, setSegment } from './dom';
import type { SettingsPanel } from './panel';

const SPEAKER =
  '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/></svg>';
const MUTED =
  '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>';
const SPECTRUM_ZONES = [
  ['kick', 'Kick'],
  ['bass', 'Bass'],
  ['snare', 'Snare'],
  ['hats', 'Hats'],
  ['custom', 'Custom'],
] as const;
const IDLE_MS = 2500;

export class Hud implements AppUi {
  private readonly statEl = byId('sStat');
  private readonly srcGroup = byId('sSrc');
  private readonly soundBtn = byId('bSnd');
  private readonly recBtn = byId('bRec');
  private readonly recDot = byId('recDot');
  private readonly recorder = new LiveRecorder();
  private recShown = '';
  private readonly levelBar = byId('mLvl');
  private readonly spectrumCanvas = byId<HTMLCanvasElement>('spv');
  private readonly labelBox = byId('lab');
  private readonly buildEl = byId('h-build');
  private shownLabel: VolcanoMeta | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | undefined;
  /** called after the sound source changed */
  onSourceChange?: () => void;

  constructor(
    private readonly app: App,
    private readonly panel: SettingsPanel,
  ) {
    this.bindSource();
    this.bindButtons();
    this.bindKeys();
    this.bindIdle();
    this.bindDrop();
    this.sourceChanged('none');
  }

  status(text: string): void {
    this.statEl.textContent = text;
  }

  sourceChanged(kind: SourceKind): void {
    setSegment(this.srcGroup, kind);
    const on = kind !== 'none';
    this.soundBtn.innerHTML = (on ? SPEAKER : MUTED) + (on ? 'Sound on' : 'Sound off');
    this.soundBtn.setAttribute(
      'aria-label',
      on ? 'Stop the sound' : 'Turn on the microphone and open the sound settings',
    );
    this.onSourceChange?.();
  }

  volcanoChanged(m: VolcanoMeta): void {
    byId<HTMLSelectElement>('sMount').value = m.key;
  }

  frame(step: StepResult): void {
    if (this.recorder.recording) {
      const t = 'REC ' + formatElapsed(this.recorder.elapsedMs);
      if (t !== this.recShown) this.recDot.textContent = this.recShown = t;
    }
    if (step.label !== this.shownLabel) this.showLabel(step.label);
    this.labelBox.style.opacity = String(step.labelOpacity);
    for (const b of step.events.fired) blink(byId('h-' + b), 110);
    if (step.events.drop) blink(byId('h-drop'), 900);
    const F = this.app.analyser.features;
    this.buildEl.style.setProperty('--t', F.tension.toFixed(2));
    this.buildEl.style.color = F.tension > 0.5 ? '#fff' : '';
    this.levelBar.style.width = (F.level * 100).toFixed(1) + '%';
    if (this.panel.isOpen) this.drawSpectrum();
  }

  private showLabel(m: VolcanoMeta): void {
    this.shownLabel = m;
    byId('nm').textContent = m.name;
    byId('meta').textContent =
      `${Math.round(m.peak).toLocaleString('en-US')} m · ${Math.abs(m.lat).toFixed(2)}° ${m.lat >= 0 ? 'N' : 'S'}, ` +
      `${Math.abs(m.lon).toFixed(2)}° W`;
  }

  // ---- sound source
  private bindSource(): void {
    const input = this.app.input,
      fileEl = byId<HTMLInputElement>('file');
    onSegment(this.srcGroup, v => {
      if (v === 'file') fileEl.click();
      else void input.start(v as Exclude<SourceKind, 'file'>);
    });
    fileEl.addEventListener('change', () => {
      const f = fileEl.files?.[0];
      if (f) void input.playFile(f);
      else this.sourceChanged(input.source);
      fileEl.value = '';
    });
  }

  private bindButtons(): void {
    const app = this.app;
    byId('bPrev').addEventListener('click', () => void app.scene.goTo(app.scene.index - 1));
    byId('bNext').addEventListener('click', () => void app.scene.goTo(app.scene.index + 1));
    // "Sound off" asks for the microphone straight away and opens Settings at the Sound section
    this.soundBtn.addEventListener('click', () => {
      if (app.input.source !== 'none') {
        void app.input.start('none');
        return;
      }
      this.panel.open(true);
      this.panel.scrollTo('sSrc');
      void app.input.start('mic');
    });
    byId('bFs').addEventListener('click', toggleFullscreen);
    this.recBtn.addEventListener('click', () => void this.toggleRecording());
  }

  /** Live recording: start, or stop and save the video (named after the volcano and the time). */
  async toggleRecording(): Promise<void> {
    const app = this.app;
    if (this.recorder.recording) {
      this.setRecording(false);
      this.recDot.textContent = 'Saving…';
      this.recDot.hidden = false;
      const blob = await this.recorder.stop();
      download(blob, recordingName(app.scene.current.key, new Date(), this.recorder.extension));
      this.flash(`Saved the recording (${(blob.size / 1e6).toFixed(1)} MB).`);
      return;
    }
    try {
      this.recorder.start(app.canvas, app.input.recordingStream());
      this.setRecording(true);
    } catch (e) {
      this.flash(e instanceof Error ? e.message : 'Could not start recording.');
    }
  }

  private setRecording(on: boolean): void {
    this.recBtn.classList.toggle('rec-on', on);
    this.recBtn.textContent = on ? '■ Stop' : '● Record';
    this.recBtn.setAttribute(
      'aria-label',
      on ? 'Stop recording and save the video (R)' : 'Record a live video (R)',
    );
    this.recDot.classList.toggle('on', on);
    this.recDot.hidden = !on;
    this.recShown = '';
  }

  /** a short message in the corner indicator */
  private flash(text: string): void {
    this.recDot.classList.remove('on');
    this.recDot.textContent = text;
    this.recDot.hidden = false;
    setTimeout(() => {
      if (!this.recorder.recording) this.recDot.hidden = true;
    }, 4000);
  }

  private bindKeys(): void {
    const app = this.app;
    addEventListener('keydown', e => {
      const tag = ((e.target as HTMLElement).tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'select') return;
      if (e.key === 'ArrowRight') {
        void app.scene.goTo(app.scene.index + 1);
        e.preventDefault();
      } else if (e.key === 'ArrowLeft') {
        void app.scene.goTo(app.scene.index - 1);
        e.preventDefault();
      } else if (e.key === ' ' && tag !== 'button') {
        app.paused = !app.paused;
        this.status(
          app.paused
            ? 'Paused (press space to continue).'
            : app.input.source === 'none'
              ? 'No sound: the pulse sweeps on its own.'
              : 'Running.',
        );
        e.preventDefault();
      } else if (e.key === 's' || e.key === 'S') this.panel.open(!this.panel.isOpen);
      else if (e.key === 'f' || e.key === 'F') toggleFullscreen();
      else if (e.key === 'r' || e.key === 'R') void this.toggleRecording();
      else if (e.key === 'Escape' && this.panel.isOpen) {
        this.panel.open(false);
        byId('bSet').focus();
      }
    });
  }

  /** the HUD fades after 2.5 s without pointer or key activity (never while the drawer is open) */
  private bindIdle(): void {
    const wake = () => {
      document.body.classList.remove('idle');
      clearTimeout(this.idleTimer);
      this.idleTimer = setTimeout(() => {
        const focusInHud = (document.activeElement as HTMLElement | null)?.closest?.('.hud');
        if (!this.panel.isOpen && !focusInHud) document.body.classList.add('idle');
      }, IDLE_MS);
    };
    for (const t of ['pointermove', 'pointerdown', 'keydown']) addEventListener(t, wake);
    wake();
  }

  /** drop an audio file anywhere to play it */
  private bindDrop(): void {
    const hint = byId('drop');
    addEventListener('dragover', e => {
      e.preventDefault();
      hint.hidden = false;
    });
    addEventListener('dragleave', e => {
      if (!e.relatedTarget) hint.hidden = true;
    });
    addEventListener('drop', e => {
      e.preventDefault();
      hint.hidden = true;
      const f = e.dataTransfer?.files[0];
      if (f) void this.app.input.playFile(f);
    });
  }

  /** The live spectrum (log axis 20 Hz - 16 kHz) with the beat bands shaded; a zone darkens when it fires. */
  private drawSpectrum(): void {
    const c = this.spectrumCanvas,
      x = c.getContext('2d')!,
      W = c.width,
      H = c.height,
      S = this.app.settings,
      X = (f: number) => (Math.log(f / 20) / Math.log(800)) * W;
    x.clearRect(0, 0, W, H);
    x.font = '20px Hanken Grotesk, system-ui, sans-serif';
    x.textBaseline = 'top';
    for (const [k, name] of SPECTRUM_ZONES) {
      if (k === 'custom' && S.reactions.custom === 'off') continue;
      const [a, b] = k === 'custom' ? [S.customLowHz, S.customHighHz] : BAND_RANGES[k],
        on = byId('h-' + k).classList.contains('on');
      x.fillStyle = on ? 'rgba(11,11,13,.28)' : 'rgba(11,11,13,.07)';
      x.fillRect(X(a), 0, X(b) - X(a), H);
      x.fillStyle = 'rgba(11,11,13,.55)';
      x.fillText(name, X(a) + 3, 3);
    }
    const w = this.app.input.source === 'none' ? null : this.app.input.read();
    if (!w) {
      x.fillStyle = 'rgba(11,11,13,.45)';
      x.fillText('Start a sound to see its spectrum', 8, H - 28);
      return;
    }
    const hz = w.sampleRate / w.fftSize,
      db = w.freqDb;
    x.fillStyle = '#0b0b0d';
    for (let px = 0; px < W; px += 3) {
      const f0 = 20 * Math.pow(800, px / W),
        f1 = 20 * Math.pow(800, (px + 3) / W);
      let v = -140;
      for (let i = Math.floor(f0 / hz); i <= Math.ceil(f1 / hz) && i < db.length; i++) v = Math.max(v, db[i]);
      const h = Math.max(0, Math.min(1, (v + 100) / 75)) * H * 0.78;
      x.fillRect(px, H - h, 2, h);
    }
  }
}

function toggleFullscreen(): void {
  try {
    const p = document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen?.();
    p?.catch(() => {});
  } catch {}
}
