/**
 * Viewer settings: types, defaults, loading (with migration from older saves) and saving to localStorage.
 *
 * Saves from the pre-TypeScript page lived under `volcano-scope-2` with short keys (`bthr`, `fx.loud`, ...).
 * They are read once, renamed (see LEGACY_KEYS) and written back under STORAGE_KEY.
 */
import { isLookId, type LookId } from './looks';

/** What a detected sound (beat band) does to the picture. */
export type Effect = 'off' | 'wave' | 'ring' | 'flash' | 'areas' | 'push' | 'sparkle' | 'echo';
/** How the overall loudness drives the drawing. */
export type LoudnessMode = 'level' | 'frag' | 'breathe' | 'all' | 'off';
export type DropAction = 'off' | 'next' | 'flash' | 'wave';
export type Band = 'kick' | 'bass' | 'snare' | 'hats' | 'custom';
export type SourceKind = 'none' | 'demo' | 'file' | 'mic';

export const BANDS: readonly Band[] = ['kick', 'bass', 'snare', 'hats', 'custom'];

export interface Reactions {
  loudness: LoudnessMode;
  kick: Effect;
  bass: Effect;
  snare: Effect;
  hats: Effect;
  custom: Effect;
  drop: DropAction;
  spectrum: 'on' | 'off';
}

export interface Settings {
  /** settings format version (see migrate) */
  version: number;

  // ---- mountain
  /** key of the volcano shown (mountains.json `key`) */
  volcano: string;
  /** auto-advance to the next volcano every N seconds (0 = off) */
  autoAdvanceSec: number;
  /** length of the morph between volcanoes, seconds */
  morphSec: number;

  // ---- sound reactions
  reactions: Reactions;
  /** brightness of the loudness layer, so effects (always 100%) stand out on top */
  baseBrightness: number;
  /** "Fragments up to the level": how much of each line can show at the loudest */
  fragmentAmount: number;
  shockwaveStrength: number;
  flashStrength: number;
  /** Echo hits (the picture slices, smears and doubles) */
  echoStrength: number;
  /** a gentle Echo vibration that follows the loudness (0 = off) */
  echoVibration: number;
  /** how far the camera pushes in on "Camera push" beats */
  cameraPush: number;
  spectrumStrength: number;
  /** 0..1: how much the 3D terrain height follows the loudness */
  heightFollowsLoudness: number;
  /** lines above the current sound level: hidden, or faint (ghost) */
  linesAbove: 'hide' | 'ghost';
  lastSource: Exclude<SourceKind, 'none'>;

  // ---- detection
  /** follow the loudest recent level, so quiet microphones still fill the mountain */
  autoLevel: boolean;
  sensitivity: number;
  smoothing: number;
  /** beat threshold 1.1..2.2 (mapped to k in mean + k x std) */
  beatThreshold: number;
  minBeatGapMs: number;
  customLowHz: number;
  customHighHz: number;

  // ---- look
  drawAs: 'lines' | 'solid' | 'mycelium';
  look: LookId;
  edgeFade: number;
  distanceHaze: number;
  glow: number;
  grain: number;
  ghostLines: number;
  showLines: boolean;
  showPulse: boolean;
  showLabels: boolean;

  // ---- view
  view: '3d' | 'flat';
  heightExaggeration: number;
  /** music: the camera director picks shots from the music; classic: fixed view with an optional gentle sway */
  camera: 'music' | 'classic';
  sway: boolean;
}

export const SETTINGS_VERSION = 4;
export const STORAGE_KEY = 'volcano-scope-3';
const LEGACY_STORAGE_KEY = 'volcano-scope-2';

export const DEFAULT_SETTINGS: Settings = {
  version: SETTINGS_VERSION,
  volcano: 'cotopaxi',
  autoAdvanceSec: 45,
  morphSec: 10,
  reactions: {
    loudness: 'level',
    kick: 'wave',
    bass: 'push',
    snare: 'areas',
    hats: 'sparkle',
    custom: 'off',
    drop: 'next',
    spectrum: 'on',
  },
  baseBrightness: 0.45,
  fragmentAmount: 0.6,
  shockwaveStrength: 0.7,
  flashStrength: 0.6,
  echoStrength: 0.7,
  echoVibration: 0.2,
  cameraPush: 0.4,
  spectrumStrength: 0.6,
  heightFollowsLoudness: 0,
  linesAbove: 'ghost',
  lastSource: 'demo',
  autoLevel: true,
  sensitivity: 1.5,
  smoothing: 0.5,
  beatThreshold: 1.35,
  minBeatGapMs: 250,
  customLowHz: 300,
  customHighHz: 800,
  drawAs: 'lines',
  look: 'height',
  edgeFade: 0.22,
  distanceHaze: 0.6,
  glow: 0.3,
  grain: 0.02,
  ghostLines: 0.5,
  showLines: true,
  showPulse: true,
  showLabels: false,
  view: '3d',
  heightExaggeration: 2.2,
  camera: 'music',
  sway: true,
};

/** short key in the old save -> readable key */
const LEGACY_KEYS: Record<string, keyof Settings> = {
  mount: 'volcano',
  adv: 'autoAdvanceSec',
  morph: 'morphSec',
  base: 'baseBrightness',
  fragAmt: 'fragmentAmount',
  sens: 'sensitivity',
  smooth: 'smoothing',
  flash: 'flashStrength',
  rise: 'heightFollowsLoudness',
  above: 'linesAbove',
  autoLvl: 'autoLevel',
  lastSrc: 'lastSource',
  draw: 'drawAs',
  edge: 'edgeFade',
  haze: 'distanceHaze',
  showLines: 'showLines',
  showPulse: 'showPulse',
  bthr: 'beatThreshold',
  clo: 'customLowHz',
  chi: 'customHighHz',
  bgap: 'minBeatGapMs',
  spec: 'spectrumStrength',
  wave: 'shockwaveStrength',
  kick: 'cameraPush',
  look: 'look',
  glow: 'glow',
  grain: 'grain',
  ghost: 'ghostLines',
  labels: 'showLabels',
  view: 'view',
  ex: 'heightExaggeration',
  sway: 'sway',
};
const LEGACY_FX: Record<string, keyof Reactions> = {
  loud: 'loudness',
  spec: 'spectrum',
  kick: 'kick',
  bass: 'bass',
  snare: 'snare',
  hats: 'hats',
  custom: 'custom',
  drop: 'drop',
};

type Json = Record<string, unknown>;

/** Turn a save from the old page (volcano-scope-2) into the current shape. Exported for tests. */
export function fromLegacy(old: Json): Partial<Settings> {
  const o: Json = { ...old };
  // migrations the old page already applied on load
  if ((Number(o.v) || 0) < 3) {
    o.above = 'ghost';
    o.autoLvl = true;
  }
  const fx: Json = { ...((o.fx as Json) || {}) };
  if (typeof o.show === 'string')
    fx.loud = ({ level: 'level', hits: 'off', all: 'all' } as Json)[o.show] ?? 'level';
  if (o.adv === 'drop') {
    o.adv = 0;
    fx.drop = 'next';
  }
  const out: Json = {};
  for (const [k, v] of Object.entries(o)) if (k in LEGACY_KEYS) out[LEGACY_KEYS[k]] = v;
  const reactions: Json = {};
  for (const [k, v] of Object.entries(fx)) if (k in LEGACY_FX) reactions[LEGACY_FX[k]] = v;
  out.reactions = reactions;
  return out as Partial<Settings>;
}

/** Fill gaps with defaults and repair values that would break the page (e.g. a look that no longer exists). */
export function normalize(partial: Partial<Settings>): Settings {
  const s: Settings = {
    ...DEFAULT_SETTINGS,
    ...partial,
    reactions: { ...DEFAULT_SETTINGS.reactions, ...(partial.reactions || {}) },
    version: SETTINGS_VERSION,
  };
  if (s.drawAs !== 'lines' && s.drawAs !== 'solid' && s.drawAs !== 'mycelium') s.drawAs = 'lines'; // 'ash' was removed
  if (!isLookId(s.look)) s.look = DEFAULT_SETTINGS.look;
  if (s.camera !== 'music' && s.camera !== 'classic') s.camera = DEFAULT_SETTINGS.camera;
  if (s.view !== '3d' && s.view !== 'flat') s.view = '3d';
  if (typeof s.autoAdvanceSec !== 'number' || !Number.isFinite(s.autoAdvanceSec)) s.autoAdvanceSec = 0;
  return s;
}

export function loadSettings(storage: Pick<Storage, 'getItem'> | null = safeStorage()): Settings {
  try {
    const now = storage?.getItem(STORAGE_KEY);
    if (now) return normalize(JSON.parse(now));
    const old = storage?.getItem(LEGACY_STORAGE_KEY);
    if (old) return normalize(fromLegacy(JSON.parse(old)));
  } catch {
    /* unreadable save: start from defaults */
  }
  return normalize({});
}

export function saveSettings(s: Settings, storage: Pick<Storage, 'setItem'> | null = safeStorage()): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* storage full or blocked (private mode, sandboxed iframe) */
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
