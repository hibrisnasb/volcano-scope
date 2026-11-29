import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, fromLegacy, loadSettings, normalize, STORAGE_KEY } from '../src/config/settings';

const store = (items: Record<string, string>) => ({ getItem: (k: string) => items[k] ?? null });

describe('settings', () => {
  it('starts from the defaults', () => {
    expect(loadSettings(store({}))).toEqual(DEFAULT_SETTINGS);
  });

  it('renames an old volcano-scope-2 save', () => {
    const old = {
      v: 3,
      mount: 'sangay',
      bthr: 1.8,
      ex: 3,
      fx: { loud: 'frag', spec: 'off', kick: 'ring' },
      look: 'red',
    };
    const s = loadSettings(store({ 'volcano-scope-2': JSON.stringify(old) }));
    expect(s.volcano).toBe('sangay');
    expect(s.beatThreshold).toBe(1.8);
    expect(s.heightExaggeration).toBe(3);
    expect(s.look).toBe('red');
    expect(s.reactions).toMatchObject({ loudness: 'frag', spectrum: 'off', kick: 'ring', bass: 'push' });
  });

  it('applies the old page migrations (v<3, show, adv=drop)', () => {
    const s = normalize(fromLegacy({ above: 'hide', autoLvl: false, show: 'hits', adv: 'drop' }));
    expect(s.linesAbove).toBe('ghost');
    expect(s.autoLevel).toBe(true);
    expect(s.reactions.loudness).toBe('off');
    expect(s.autoAdvanceSec).toBe(0);
    expect(s.reactions.drop).toBe('next');
  });

  it('repairs values that would break the page', () => {
    const s = loadSettings(
      store({ [STORAGE_KEY]: JSON.stringify({ look: 'sepia', drawAs: 'ash', view: 'x' }) }),
    );
    expect(s.look).toBe('height');
    expect(s.drawAs).toBe('lines');
    expect(s.view).toBe('3d');
  });

  it('ignores an unreadable save', () => {
    expect(loadSettings(store({ [STORAGE_KEY]: '{oops' }))).toEqual(DEFAULT_SETTINGS);
  });
});
