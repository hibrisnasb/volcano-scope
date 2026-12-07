import { describe, expect, it } from 'vitest';
import { FORMATS, formatElapsed, pickFormat, recordingName } from '../src/export/recorder';

describe('live recording', () => {
  it('prefers MP4 (plays everywhere) when the browser can record it', () => {
    const chrome = (t: string) => t.startsWith('video/mp4') || t.startsWith('video/webm');
    expect(pickFormat(chrome)?.ext).toBe('mp4');
    expect(pickFormat(chrome)?.mimeType).toBe(FORMATS[0].mimeType);
  });

  it('falls back to WebM, and says so when nothing is supported', () => {
    const firefox = (t: string) => t.startsWith('video/webm');
    expect(pickFormat(firefox)?.ext).toBe('webm');
    expect(pickFormat(() => false)).toBeNull();
  });

  it('names the file after the volcano and the time', () => {
    const when = new Date(2026, 11, 7, 9, 5);
    expect(recordingName('cotopaxi', when, 'mp4')).toBe('volcano-scope-cotopaxi-2026-12-07-0905.mp4');
  });

  it('shows the elapsed time as minutes and seconds', () => {
    expect(formatElapsed(0)).toBe('0:00');
    expect(formatElapsed(7_400)).toBe('0:07');
    expect(formatElapsed(83_000)).toBe('1:23');
    expect(formatElapsed(725_000)).toBe('12:05');
  });
});
