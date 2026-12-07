/**
 * Settings > Export video: pick the sound (an audio file, the demo rhythm or silence), length, resolution, frame
 * rate and quality, then render. The MP4 streams straight to a file where the browser allows it (File System Access),
 * otherwise it is built in memory and downloaded.
 */
import type { App } from '../app';
import { decodeAudioFile, renderDemoRhythm, silence, trimBuffer } from '../audio/ingest';
import { ExportCancelled, bitrateFor, canExportVideo, exportVideo } from '../export/exporter';
import { byId, onSegment, setSegment } from './dom';

type ExportSound = 'file' | 'demo' | 'silent';
type QualityPreset = 'standard' | 'high' | 'max';

/** default length when the sound has no length of its own (demo, silent) */
const DEFAULT_SECONDS = 60;
const CODEC_NAMES: Record<string, string> = {
  avc: 'H.264',
  hevc: 'HEVC',
  vp9: 'VP9',
  av1: 'AV1',
  aac: 'AAC',
  opus: 'Opus',
};

const fmtTime = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const fmtSize = (bytes: number) =>
  bytes > 1e9 ? (bytes / 1e9).toFixed(2) + ' GB' : Math.max(0.1, bytes / 1e6).toFixed(1) + ' MB';

type SaveTarget = { writable: FileSystemWritableFileStream; name: string } | null;
interface SavePickerWindow {
  showSaveFilePicker?(o: {
    suggestedName: string;
    types: { description: string; accept: Record<string, string[]> }[];
  }): Promise<FileSystemFileHandle>;
}

export class ExportPanel {
  private sound: ExportSound;
  private chosen: File | null = null;
  private width = 3840;
  private fps = 30;
  private running: AbortController | null = null;
  private readonly go = byId<HTMLButtonElement>('xGo');
  private readonly bar = byId('xBar');
  private readonly stat = byId('xStat');
  private readonly fileNote = byId('xFile');
  private readonly srcGroup = byId('xSrc');
  private readonly picker = byId<HTMLInputElement>('xFileIn');

  constructor(private readonly app: App) {
    this.sound = app.input.lastFile ? 'file' : 'demo';
    onSegment(this.srcGroup, v => {
      this.sound = v as ExportSound;
      if (v === 'file' && !this.file) this.picker.click();
      else if (v === 'file' && this.chosen) this.picker.click(); // clicking again picks another file
      this.sync();
    });
    this.picker.addEventListener('change', () => {
      const f = this.picker.files?.[0];
      if (f) this.chosen = f;
      this.picker.value = '';
      this.sync();
    });
    const res = byId('xRes'),
      fps = byId('xFps');
    setSegment(res, String(this.width));
    setSegment(fps, String(this.fps));
    onSegment(res, v => {
      this.width = Number(v);
      setSegment(res, v);
    });
    onSegment(fps, v => {
      this.fps = Number(v);
      setSegment(fps, v);
    });
    this.go.addEventListener('click', () => void (this.running ? this.running.abort() : this.start()));
    if (!canExportVideo()) {
      this.go.disabled = true;
      this.stat.textContent =
        'This browser cannot encode video (no WebCodecs). Use Chrome, Edge or Safari 17+.';
    }
    this.sync();
  }

  /** the file used for "Audio file": the one picked here, else the one playing in the live view */
  private get file(): File | null {
    return this.chosen ?? this.app.input.lastFile;
  }

  /** Refresh the source buttons and the file line (also called when the live view plays a new file). */
  sync(): void {
    setSegment(this.srcGroup, this.sound);
    const f = this.file;
    this.fileNote.textContent =
      this.sound === 'file'
        ? f
          ? `File: ${f.name}`
          : 'Choose an audio file (MP3, WAV, AAC/M4A, OGG, FLAC).'
        : this.sound === 'demo'
          ? 'The demo rhythm is rendered fresh for the video.'
          : 'No sound: the mountain rises and the pulse sweeps on its own.';
  }

  private async pickSaveTarget(name: string): Promise<SaveTarget | 'cancel'> {
    const w = window as unknown as SavePickerWindow;
    if (!w.showSaveFilePicker) return null;
    try {
      const handle = await w.showSaveFilePicker({
        suggestedName: name,
        types: [{ description: 'MP4 video', accept: { 'video/mp4': ['.mp4'] } }],
      });
      return { writable: await handle.createWritable(), name: handle.name };
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return 'cancel';
      return null; // not allowed here (e.g. inside a sandboxed frame): build in memory and download instead
    }
  }

  private async start(): Promise<void> {
    const app = this.app,
      volcano = app.scene.current,
      label = this.width >= 3840 ? '4k' : `${Math.round((this.width * 9) / 16)}p`,
      fileName = `volcano-scope-${volcano.key}-${label}${this.fps}.mp4`;
    if (this.sound === 'file' && !this.file) {
      this.picker.click();
      return;
    }
    // the save dialog must open straight from the click
    const save = await this.pickSaveTarget(fileName);
    if (save === 'cancel') return;

    const abort = new AbortController();
    this.running = abort;
    this.go.textContent = 'Cancel';
    this.bar.style.width = '0%';
    app.exporting = true;
    document.body.classList.add('exporting');
    const length = Number(byId<HTMLSelectElement>('xLen').value) || 0;
    try {
      this.stat.textContent = 'Preparing the sound…';
      let audio: AudioBuffer;
      if (this.sound === 'file') {
        const full = await decodeAudioFile(this.file!);
        audio = length ? trimBuffer(full, 0, Math.min(length, full.duration)) : full;
      } else if (this.sound === 'demo') audio = await renderDemoRhythm(length || DEFAULT_SECONDS);
      else audio = silence(length || DEFAULT_SECONDS);

      this.stat.textContent = 'Loading all volcanoes…';
      const preset = byId<HTMLSelectElement>('xQ').value as QualityPreset;
      const result = await exportVideo({
        library: app.library,
        settings: app.settings,
        startIndex: app.scene.index,
        view: { ...app.view },
        audio,
        silent: this.sound === 'silent',
        width: this.width,
        fps: this.fps,
        videoBitrate: bitrateFor(preset, this.width, this.fps),
        writable: save?.writable ?? null,
        signal: abort.signal,
        onProgress: p => {
          this.bar.style.width = ((p.frame / p.frames) * 100).toFixed(1) + '%';
          this.stat.textContent =
            `Frame ${p.frame.toLocaleString('en-US')} of ${p.frames.toLocaleString('en-US')} · ` +
            `${fmtTime(p.elapsedMs)} so far, about ${fmtTime(p.etaMs)} left`;
        },
      });
      const codecs = [result.videoCodec, result.audioCodec]
        .filter(Boolean)
        .map(c => CODEC_NAMES[c!] ?? c)
        .join(' + ');
      if (result.blob) {
        download(result.blob, fileName);
        this.stat.textContent = `Saved ${fileName} (${fmtSize(result.blob.size)}, ${codecs}, ${fmtTime(result.seconds * 1000)}).`;
      } else {
        this.stat.textContent = `Saved ${save!.name} (${codecs}, ${fmtTime(result.seconds * 1000)}).`;
      }
      this.bar.style.width = '100%';
    } catch (e) {
      console.error(e);
      this.stat.textContent =
        e instanceof ExportCancelled ? 'Export cancelled.' : `Export failed: ${(e as Error).message}`;
      if (save) await save.writable.abort().catch(() => {});
    } finally {
      this.running = null;
      this.go.textContent = 'Render video';
      app.exporting = false;
      document.body.classList.remove('exporting');
    }
  }
}

export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
