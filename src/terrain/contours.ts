/**
 * Marching squares: trace every contour level of a height field into one flat buffer of line segments.
 *
 * Each segment is 5 floats: x0, y0, x1, y1 (grid coordinates) and z (the level, metres). The renderer draws one
 * instanced quad per segment. Re-tracing a 640x360 grid takes ~3-4 ms, so it runs every frame during a morph.
 */
export const SEGMENT_STRIDE = 5;

export class ContourTracer {
  /** segment data; only the first `count * SEGMENT_STRIDE` floats are valid */
  segments = new Float32Array(1 << 21);
  count = 0;

  private put(x0: number, y0: number, x1: number, y1: number, z: number): void {
    const q = this.count * SEGMENT_STRIDE;
    if (q + SEGMENT_STRIDE > this.segments.length) {
      const grown = new Float32Array(this.segments.length * 2);
      grown.set(this.segments);
      this.segments = grown;
    }
    const o = this.segments;
    o[q] = x0;
    o[q + 1] = y0;
    o[q + 2] = x1;
    o[q + 3] = y1;
    o[q + 4] = z;
    this.count++;
  }

  /** Trace all levels that are multiples of `step` metres. Returns the number of segments. */
  trace(field: Float32Array, w: number, h: number, step: number): number {
    this.count = 0;
    const inv = 1 / step;
    for (let i = 0; i < h - 1; i++) {
      const r0 = i * w,
        r1 = r0 + w;
      for (let j = 0; j < w - 1; j++) {
        // cell corners: a top-left, b top-right, c bottom-right, d bottom-left
        const a = field[r0 + j],
          b = field[r0 + j + 1],
          c = field[r1 + j + 1],
          d = field[r1 + j];
        const lo = Math.min(a, b, c, d),
          hi = Math.max(a, b, c, d);
        const kTop = Math.floor(hi * inv);
        for (let k = Math.floor(lo * inv) + 1; k <= kTop; k++) {
          const z = k * step;
          const cs = (a >= z ? 8 : 0) | (b >= z ? 4 : 0) | (c >= z ? 2 : 0) | (d >= z ? 1 : 0);
          // where the level crosses each edge: top (x), right (y), bottom (x), left (y)
          const tx = j + (z - a) / (b - a),
            ry = i + (z - b) / (c - b),
            bx = j + (z - d) / (c - d),
            ly = i + (z - a) / (d - a);
          switch (cs) {
            case 1:
            case 14:
              this.put(j, ly, bx, i + 1, z);
              break;
            case 2:
            case 13:
              this.put(bx, i + 1, j + 1, ry, z);
              break;
            case 3:
            case 12:
              this.put(j, ly, j + 1, ry, z);
              break;
            case 4:
            case 11:
              this.put(tx, i, j + 1, ry, z);
              break;
            case 6:
            case 9:
              this.put(tx, i, bx, i + 1, z);
              break;
            case 7:
            case 8:
              this.put(j, ly, tx, i, z);
              break;
            case 5: // saddle: resolve with the cell's centre value
              if ((a + b + c + d) * 0.25 >= z) {
                this.put(j, ly, tx, i, z);
                this.put(j + 1, ry, bx, i + 1, z);
              } else {
                this.put(tx, i, j + 1, ry, z);
                this.put(j, ly, bx, i + 1, z);
              }
              break;
            case 10:
              if ((a + b + c + d) * 0.25 >= z) {
                this.put(tx, i, j + 1, ry, z);
                this.put(j, ly, bx, i + 1, z);
              } else {
                this.put(j, ly, tx, i, z);
                this.put(j + 1, ry, bx, i + 1, z);
              }
              break;
          }
        }
      }
    }
    return this.count;
  }
}

/** Grid index of the highest cell. */
export function findSummit(field: Float32Array, w: number): [number, number] {
  let best = 0,
    v = -1e9;
  for (let i = 0; i < field.length; i++)
    if (field[i] > v) {
      v = field[i];
      best = i;
    }
  return [best % w, (best / w) | 0];
}
