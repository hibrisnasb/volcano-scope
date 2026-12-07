/**
 * Live sound input: one AudioContext + AnalyserNode, fed by one of
 *   demo   the synthesised rhythm (heard)
 *   file   an audio file played through an <audio> element (heard, loops)
 *   mic    the microphone (not played back, to avoid feedback)
 * `read()` returns the current AudioWindow, or null when nothing is playing.
 *
 * The last audio file is kept so the video exporter can render with it.
 */
import type { SourceKind } from '../config/settings';
import { DemoRhythm } from './demo';
import { FFT_SIZE, createWindow, type AudioWindow } from './window';

const AUDIO_EXT = /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus|webm)$/i;
export const isAudioFile = (f: File): boolean => /^audio\//.test(f.type) || AUDIO_EXT.test(f.name);

export interface InputEvents {
  /** a status line for the Settings drawer */
  onStatus(text: string): void;
  /** the running source changed */
  onSource(kind: SourceKind): void;
}

export class LiveAudioInput {
  source: SourceKind = 'none';
  /** the last audio file the viewer chose (kept for the video export) */
  lastFile: File | null = null;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private win: AudioWindow | null = null;
  private demo: DemoRhythm | null = null;
  private micStream: MediaStream | null = null;
  private node: AudioNode | null = null;
  private elementNode: MediaElementAudioSourceNode | null = null;
  private fileUrl: string | null = null;
  /** sound tap for live recordings: whatever drives the visuals (demo, file or microphone), never the speakers */
  private tap: MediaStreamAudioDestinationNode | null = null;

  constructor(
    private readonly audioEl: HTMLAudioElement,
    private readonly events: InputEvents,
  ) {}

  get sampleRate(): number {
    return this.ctx?.sampleRate ?? 48000;
  }

  /** The audio graph is created on first use (browsers only allow audio after a user gesture). */
  private context(): { ctx: AudioContext; analyser: AnalyserNode } {
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = FFT_SIZE;
      this.analyser.smoothingTimeConstant = 0;
      this.win = createWindow(this.ctx.sampleRate, FFT_SIZE);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return { ctx: this.ctx, analyser: this.analyser! };
  }

  private set(kind: SourceKind, status: string): void {
    this.source = kind;
    this.events.onSource(kind);
    this.events.onStatus(status);
  }

  stop(): void {
    this.demo?.stop();
    this.demo = null;
    this.micStream?.getTracks().forEach(t => t.stop());
    this.micStream = null;
    this.audioEl.pause();
    try {
      this.node?.disconnect();
    } catch {}
    this.node = null;
    try {
      this.analyser?.disconnect();
    } catch {}
    if (this.tap) this.analyser?.connect(this.tap); // a recording keeps its sound across source changes
    this.source = 'none';
  }

  /** Switch source. 'file' is started with playFile(), which needs the File. */
  async start(kind: Exclude<SourceKind, 'file'>): Promise<void> {
    this.stop();
    if (kind === 'none') return this.set('none', 'No sound: the pulse sweeps on its own.');
    if (kind === 'demo') {
      const { ctx, analyser } = this.context();
      analyser.connect(ctx.destination);
      this.demo = new DemoRhythm(ctx, analyser);
      this.demo.startLive();
      return this.set('demo', 'Demo rhythm playing. Turn your volume up or down to taste.');
    }
    if (!navigator.mediaDevices?.getUserMedia)
      return this.set('none', 'This browser has no microphone access here.');
    try {
      const { ctx, analyser } = this.context();
      this.micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      this.node = ctx.createMediaStreamSource(this.micStream);
      this.node.connect(analyser);
      this.set('mic', 'Listening to the microphone.');
    } catch {
      this.set(
        'none',
        'The microphone was blocked or is not available. Allow it for this site in your browser settings and try ' +
          'again (inside a Claude artifact it is always blocked; use the public website instead).',
      );
    }
  }

  /** The sound as a stream, for a live recording (creates the audio graph if needed; call from a user gesture). */
  recordingStream(): MediaStream {
    const { ctx, analyser } = this.context();
    if (!this.tap) {
      this.tap = ctx.createMediaStreamDestination();
      analyser.connect(this.tap);
    }
    return this.tap.stream;
  }

  async playFile(file: File): Promise<void> {
    if (!isAudioFile(file)) {
      this.events.onStatus('That file is not audio. Try an MP3, WAV, OGG or M4A.');
      return;
    }
    this.stop();
    const { ctx, analyser } = this.context();
    if (this.fileUrl) URL.revokeObjectURL(this.fileUrl);
    this.fileUrl = URL.createObjectURL(file);
    this.lastFile = file;
    this.audioEl.src = this.fileUrl;
    // an <audio> element can only ever have one MediaElementSource
    this.elementNode ??= ctx.createMediaElementSource(this.audioEl);
    this.node = this.elementNode;
    this.node.connect(analyser);
    analyser.connect(ctx.destination);
    try {
      await this.audioEl.play();
      this.set('file', `Playing ${file.name} (loops).`);
    } catch {
      this.set('none', 'Could not play that file.');
    }
  }

  /** The current analysis window, or null when no source is running. */
  read(): AudioWindow | null {
    if (this.source === 'none' || !this.analyser || !this.win) return null;
    const a = this.analyser,
      w = this.win;
    a.getFloatTimeDomainData(w.timeDomain);
    a.getByteFrequencyData(w.freqByte);
    a.getFloatFrequencyData(w.freqDb);
    return w;
  }
}
