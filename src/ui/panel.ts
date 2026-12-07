/**
 * The Settings drawer: binds every control to a setting (saved on change) and opens / closes the drawer.
 */
import type { App } from '../app';
import { LOOKS, type LookId } from '../config/looks';
import type { Reactions, Settings } from '../config/settings';
import { byId, onSegment, setSegment } from './dom';

type NumericKey = { [K in keyof Settings]: Settings[K] extends number ? K : never }[keyof Settings];
type BoolKey = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];
type StringKey = { [K in keyof Settings]: Settings[K] extends string ? K : never }[keyof Settings];

const pct = (v: number) => Math.round(v * 100) + '%';
const times = (digits: number) => (v: number) => v.toFixed(digits) + '×';

export class SettingsPanel {
  readonly el = byId('panel');
  private readonly toggle = byId('bSet');

  constructor(private readonly app: App) {
    this.toggle.addEventListener('click', () => this.open(!this.isOpen));
    byId('bClose').addEventListener('click', () => {
      this.open(false);
      this.toggle.focus();
    });
    // a click anywhere outside the open drawer closes it
    addEventListener('pointerdown', e => {
      const t = e.target as Node;
      if (!this.el.hidden && !this.el.contains(t) && !this.toggle.contains(t)) this.open(false);
    });
  }

  get isOpen(): boolean {
    return this.el.hidden !== true;
  }

  open(open: boolean): void {
    this.el.hidden = !open;
    this.toggle.setAttribute('aria-expanded', String(open));
    if (open) byId('bClose').focus();
  }

  /** Scroll the drawer to the section holding element `id`. */
  scrollTo(id: string): void {
    const sec = byId(id).closest('section');
    if (sec) this.el.scrollTop = sec.offsetTop - 8;
  }

  private save(): void {
    this.app.save();
  }

  private range(
    id: string,
    key: NumericKey,
    show: (v: number) => string,
    after?: () => void,
  ): HTMLInputElement {
    const S = this.app.settings,
      el = byId<HTMLInputElement>(id),
      out = document.getElementById(id.replace(/^s/, 'v'));
    el.value = String(S[key]);
    const update = () => {
      S[key] = parseFloat(el.value);
      if (out) out.textContent = show(S[key]);
      this.save();
      after?.();
    };
    el.addEventListener('input', update);
    if (out) out.textContent = show(S[key]);
    return el;
  }

  private segment<K extends StringKey>(id: string, key: K, after?: (v: Settings[K]) => void): void {
    const S = this.app.settings,
      el = byId(id);
    setSegment(el, S[key]);
    onSegment(el, v => {
      S[key] = v as Settings[K];
      setSegment(el, v);
      this.save();
      after?.(S[key]);
    });
  }

  private checkbox(id: string, key: BoolKey, after?: (v: boolean) => void): void {
    const S = this.app.settings,
      el = byId<HTMLInputElement>(id);
    el.checked = S[key];
    after?.(S[key]);
    el.addEventListener('change', () => {
      S[key] = el.checked;
      this.save();
      after?.(el.checked);
    });
  }

  /** Bind all controls to the current settings. Call once the volcano list is known. */
  bind(): void {
    const app = this.app,
      S = app.settings;

    // ---- mountain
    const pick = byId<HTMLSelectElement>('sMount');
    for (const m of app.library.list) {
      const o = document.createElement('option');
      o.value = m.key;
      o.textContent = `${m.name} · ${Math.round(m.peak).toLocaleString('en-US')} m`;
      pick.append(o);
    }
    pick.value = app.scene.current.key;
    pick.addEventListener(
      'change',
      () => void app.scene.goTo(app.library.list.findIndex(m => m.key === pick.value)),
    );
    const adv = byId<HTMLSelectElement>('sAdv');
    adv.value = String(S.autoAdvanceSec);
    adv.addEventListener('change', () => {
      S.autoAdvanceSec = Number(adv.value) || 0;
      app.scene.resetAdvanceTimer();
      this.save();
    });
    this.range('sMorph', 'morphSec', v => v + ' s');

    // ---- sound: reactions table
    const syncRows = () => {
      byId('rowAbove').hidden = !['level', 'frag'].includes(S.reactions.loudness);
    };
    const rows: Array<[string, keyof Reactions]> = [
      ['fx-loud', 'loudness'],
      ['fx-kick', 'kick'],
      ['fx-bass', 'bass'],
      ['fx-snare', 'snare'],
      ['fx-hats', 'hats'],
      ['fx-custom', 'custom'],
      ['fx-drop', 'drop'],
      ['fx-spec', 'spectrum'],
    ];
    for (const [id, key] of rows) {
      const el = byId<HTMLSelectElement>(id);
      el.value = S.reactions[key];
      el.addEventListener('change', () => {
        S.reactions = { ...S.reactions, [key]: el.value };
        this.save();
        syncRows();
      });
    }
    syncRows();
    this.segment('sAbove', 'linesAbove');

    // custom band: two log-scale sliders, 20 Hz - 16 kHz
    const toHz = (v: number) => Math.round(20 * Math.pow(800, v)),
      toSlider = (hz: number) => Math.log(hz / 20) / Math.log(800),
      fmtHz = (hz: number) => (hz >= 1000 ? (hz / 1000).toFixed(hz >= 10000 ? 0 : 1) + ' kHz' : hz + ' Hz');
    const lo = byId<HTMLInputElement>('sClo'),
      hi = byId<HTMLInputElement>('sChi'),
      showRange = () => (byId('cRange').textContent = fmtHz(S.customLowHz) + ' – ' + fmtHz(S.customHighHz));
    lo.value = String(toSlider(S.customLowHz));
    hi.value = String(toSlider(S.customHighHz));
    showRange();
    lo.addEventListener('input', () => {
      S.customLowHz = Math.min(toHz(+lo.value), S.customHighHz - 10);
      showRange();
      this.save();
    });
    hi.addEventListener('input', () => {
      S.customHighHz = Math.max(toHz(+hi.value), S.customLowHz + 10);
      showRange();
      this.save();
    });

    // ---- sound: strengths + detection
    this.range('sBase', 'baseBrightness', pct);
    this.range('sFrag', 'fragmentAmount', pct);
    this.range('sWave', 'shockwaveStrength', pct);
    this.range('sFlash', 'flashStrength', pct);
    this.range('sEcho', 'echoStrength', pct);
    this.range('sEchoVib', 'echoVibration', pct);
    this.range('sKick', 'cameraPush', pct);
    this.range('sSpec', 'spectrumStrength', pct);
    this.range('sRise', 'heightFollowsLoudness', pct);
    this.checkbox('sAuto', 'autoLevel');
    this.range('sSens', 'sensitivity', times(2));
    this.range('sSmooth', 'smoothing', pct);
    this.range('sBthr', 'beatThreshold', times(2));
    this.range('sBgap', 'minBeatGapMs', v => Math.round(v) + ' ms');

    // ---- look
    this.segment('sDraw', 'drawAs');
    const glow = this.range('sGlow', 'glow', pct),
      grain = this.range('sGrain', 'grain', v => Math.round(v * 500) + '%');
    this.segment('sLook', 'look', (v: LookId) => {
      // each look brings its own glow and grain
      glow.value = String(LOOKS[v].glow);
      grain.value = String(LOOKS[v].grain);
      glow.dispatchEvent(new Event('input'));
      grain.dispatchEvent(new Event('input'));
    });
    this.range('sEdge', 'edgeFade', v => Math.round((v / 0.45) * 100) + '%');
    this.range('sHaze', 'distanceHaze', pct);
    this.range('sGhost', 'ghostLines', pct);
    this.checkbox('sShowLines', 'showLines');
    this.checkbox('sShowPulse', 'showPulse');
    this.checkbox('sLabels', 'showLabels', v => (byId('lab').hidden = !v));

    // ---- view
    this.segment('sView', 'view');
    this.range('sEx', 'heightExaggeration', times(1));
    const swayRow = byId('swayRow');
    this.segment('sCam', 'camera', v => (swayRow.hidden = v !== 'classic'));
    swayRow.hidden = this.app.settings.camera !== 'classic';
    this.checkbox('sSway', 'sway');
  }
}
