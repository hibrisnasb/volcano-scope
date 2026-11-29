import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { ContourTracer, findSummit } from '../src/terrain/contours';
import { decodeGrid, fineOf } from '../src/terrain/terrain';

/** encode heights the way pipeline/12_visuals.py does: int16 row deltas in 0.25 m, gzip, base64 */
function encode(field: number[][], gzip = true): string {
  const w = field[0].length,
    out = new Int16Array(field.length * w);
  field.forEach((row, i) => {
    let prev = 0;
    row.forEach((h, j) => {
      const q = Math.round(h / 0.25);
      out[i * w + j] = q - prev;
      prev = q;
    });
  });
  const bytes = Buffer.from(out.buffer);
  return (gzip ? gzipSync(bytes) : bytes).toString('base64');
}

describe('decodeGrid', () => {
  const field = [
    [100, 100.25, 120, 90],
    [0, -5, 3000.5, 4000],
  ];
  it('round-trips a gzip grid', async () => {
    const f = await decodeGrid(encode(field), 4, 2);
    expect(Array.from(f)).toEqual(field.flat());
  });
  it('accepts an uncompressed grid', async () => {
    expect(Array.from(await decodeGrid(encode(field, false), 4, 2))).toEqual(field.flat());
  });
  it('rejects a grid that is too short', async () => {
    await expect(decodeGrid(encode(field), 8, 8)).rejects.toThrow(/too short/);
  });
});

describe('contours', () => {
  // a cone: 1000 m at the centre falling 100 m per cell
  const W = 21,
    H = 21,
    cone = new Float32Array(W * H);
  for (let i = 0; i < H; i++)
    for (let j = 0; j < W; j++) cone[i * W + j] = 1000 - 100 * Math.hypot(i - 10, j - 10);

  it('traces closed rings at every level', () => {
    const t = new ContourTracer();
    const n = t.trace(cone, W, H, 200);
    expect(n).toBeGreaterThan(0);
    const levels = new Set<number>();
    for (let k = 0; k < n; k++) levels.add(t.segments[k * 5 + 4]);
    // the summit cell touches 1000 m exactly, which marching squares counts as a (degenerate) crossing
    expect([...levels].sort((a, b) => a - b)).toEqual([-400, -200, 0, 200, 400, 600, 800, 1000]);
    // every segment endpoint lies on its level (linear interpolation along cell edges)
    for (let k = 0; k < n; k++) {
      const [x0, y0, , , z] = t.segments.subarray(k * 5, k * 5 + 5);
      expect(Math.abs(1000 - 100 * Math.hypot(y0 - 10, x0 - 10) - z)).toBeLessThan(40);
    }
  });

  it('finds the summit', () => {
    expect(findSummit(cone, W)).toEqual([10, 10]);
  });

  it('uses 20 m lines for low relief', () => {
    expect(fineOf({ peak: 3200, low: 2200 })).toBe(1);
    expect(fineOf({ peak: 5900, low: 2000 })).toBe(0);
  });
});
