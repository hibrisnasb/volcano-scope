/**
 * Live recording: capture the picture and the sound exactly as they play, in real time, to a video file.
 *
 * Unlike the offline export (src/export/exporter.ts), this records whatever is happening right now, including the
 * MICROPHONE, the camera moves and your own dragging. The picture is the canvas only (no buttons, no settings
 * drawer); the sound is tapped from the same analyser that drives the visuals (demo, file or microphone).
 *
 * Uses the browser's MediaRecorder: MP4 (H.264 + AAC) where supported (Chrome, Safari), otherwise WebM.
 */

export interface RecordingFormat {
  mimeType: string;
  ext: 'mp4' | 'webm';
}

/** Preferred formats, best first: MP4 plays everywhere (phones, editors, social apps); WebM is the fallback. */
export const FORMATS: readonly RecordingFormat[] = [
  { mimeType: 'video/mp4;codecs=avc1.640028,mp4a.40.2', ext: 'mp4' },
  { mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', ext: 'mp4' },
  { mimeType: 'video/mp4', ext: 'mp4' },
  { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
  { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
  { mimeType: 'video/webm', ext: 'webm' },
];

export function pickFormat(
  isSupported: (type: string) => boolean = t =>
    typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t),
): RecordingFormat | null {
  return FORMATS.find(f => isSupported(f.mimeType)) ?? null;
}

/** e.g. "volcano-scope-cotopaxi-2026-12-07-1530.mp4" */
export function recordingName(volcano: string, when: Date, ext: string): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const stamp = `${when.getFullYear()}-${p(when.getMonth() + 1)}-${p(when.getDate())}-${p(when.getHours())}${p(when.getMinutes())}`;
  return `volcano-scope-${volcano}-${stamp}.${ext}`;
}

/** "0:07", "1:23", "12:05" */
export function formatElapsed(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export class LiveRecorder {
  private rec: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private startedAt = 0;
  private format: RecordingFormat | null = null;
  private stream: MediaStream | null = null;

  get recording(): boolean {
    return this.rec !== null;
  }

  get elapsedMs(): number {
    return this.rec ? performance.now() - this.startedAt : 0;
  }

  get extension(): string {
    return this.format?.ext ?? 'webm';
  }

  /**
   * Start recording the canvas (at up to `fps`) and the given sound. Throws a readable Error when the browser
   * cannot record (no MediaRecorder, or no supported format).
   */
  start(
    canvas: HTMLCanvasElement,
    sound: MediaStream | null,
    fps = 60,
    videoBitsPerSecond = 16_000_000,
  ): void {
    if (this.rec) return;
    const format = pickFormat();
    if (!format || typeof canvas.captureStream !== 'function')
      throw new Error('This browser cannot record video. Try Chrome or Safari.');
    const video = canvas.captureStream(fps);
    const tracks = [...video.getVideoTracks(), ...(sound?.getAudioTracks() ?? [])];
    this.stream = new MediaStream(tracks);
    this.chunks = [];
    this.format = format;
    this.rec = new MediaRecorder(this.stream, {
      mimeType: format.mimeType,
      videoBitsPerSecond,
      audioBitsPerSecond: 192_000,
    });
    this.rec.ondataavailable = e => {
      if (e.data.size) this.chunks.push(e.data);
    };
    this.rec.start(1000); // a chunk every second, so a long take never sits in one buffer
    this.startedAt = performance.now();
  }

  /** Stop and return the finished video. */
  stop(): Promise<Blob> {
    const rec = this.rec;
    if (!rec) return Promise.reject(new Error('Not recording.'));
    return new Promise(resolve => {
      rec.onstop = () => {
        // only the picture track belongs to us; the sound track is the live input's and keeps playing
        this.stream?.getVideoTracks().forEach(t => t.stop());
        const blob = new Blob(this.chunks, { type: this.format!.mimeType.split(';')[0] });
        this.rec = null;
        this.stream = null;
        this.chunks = [];
        resolve(blob);
      };
      rec.stop();
    });
  }
}
