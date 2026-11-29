/**
 * Terrain data: the manifest (mountains.json) and one height grid per volcano.
 *
 * Grid file format (written by pipeline/12_visuals.py): base64 text of gzip'd little-endian int16 values, row by row,
 * each value the difference to the previous cell in that row, in `scale` metre units (0.25 m). Artifacts refuse binary
 * files, which is why the grids ship as base64 text.
 */

export interface VolcanoMeta {
  key: string;
  name: string;
  /** summit height in the data, metres */
  peak: number;
  /** lowest point in the frame, metres */
  low: number;
  /** frame size in km: [width, height] */
  km: [number, number];
  lat: number;
  lon: number;
}

export interface Manifest {
  /** grid width (cells) */
  w: number;
  /** grid height (cells) */
  h: number;
  /** metres per int16 unit */
  scale: number;
  list: VolcanoMeta[];
}

/** Frame geometry used by the camera and the shaders (eased between volcanoes during a morph). */
export interface Geo {
  kmW: number;
  kmH: number;
  low: number;
  peak: number;
}

export const geoOf = (m: VolcanoMeta): Geo => ({ kmW: m.km[0], kmH: m.km[1], low: m.low, peak: m.peak });

/** Contour interval for a volcano: 20 m when its relief is under 1,100 m, otherwise 40 m (as a 0..1 "fine" mix). */
export const fineOf = (m: Pick<VolcanoMeta, 'peak' | 'low'>): number => (m.peak - m.low < 1100 ? 1 : 0);
export const stepFor = (fine: number): number => (fine > 0.001 ? 20 : 40);

/** Decode one grid file's text into heights in metres. */
export async function decodeGrid(text: string, w: number, h: number, scale = 0.25): Promise<Float32Array> {
  const bin = atob(text.trim());
  let bytes: Uint8Array<ArrayBuffer> = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = await gunzip(bytes);
  if (bytes.byteLength < w * h * 2)
    throw new Error(`grid too short: ${bytes.byteLength} bytes for ${w}x${h}`);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const field = new Float32Array(w * h);
  for (let i = 0; i < h; i++) {
    let sum = 0;
    for (let j = 0; j < w; j++) {
      const k = i * w + j;
      sum += view.getInt16(k * 2, true);
      field[k] = sum * scale;
    }
  }
  return field;
}

async function gunzip(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Loads the manifest and caches each volcano's height field (one fetch per volcano, shared by all users). */
export class TerrainLibrary {
  manifest!: Manifest;
  private fields = new Map<string, Float32Array>();
  private pending = new Map<string, Promise<Float32Array>>();

  constructor(private readonly baseUrl = '') {}

  get width(): number {
    return this.manifest.w;
  }
  get height(): number {
    return this.manifest.h;
  }
  get list(): VolcanoMeta[] {
    return this.manifest.list;
  }

  async loadManifest(): Promise<Manifest> {
    const res = await fetch(this.baseUrl + 'mountains.json');
    if (!res.ok) throw new Error(`mountains.json: HTTP ${res.status}`);
    this.manifest = (await res.json()) as Manifest;
    return this.manifest;
  }

  /** The field if it is already loaded. */
  get(key: string): Float32Array | undefined {
    return this.fields.get(key);
  }

  load(m: VolcanoMeta): Promise<Float32Array> {
    const have = this.fields.get(m.key);
    if (have) return Promise.resolve(have);
    let p = this.pending.get(m.key);
    if (!p) {
      p = (async () => {
        const res = await fetch(this.baseUrl + m.key + '.txt');
        if (!res.ok) throw new Error(`${m.key}.txt: HTTP ${res.status}`);
        const f = await decodeGrid(await res.text(), this.width, this.height, this.manifest.scale || 0.25);
        this.fields.set(m.key, f);
        return f;
      })().finally(() => this.pending.delete(m.key));
      this.pending.set(m.key, p);
    }
    return p;
  }

  loadAll(): Promise<Float32Array[]> {
    return Promise.all(this.list.map(m => this.load(m)));
  }
}
