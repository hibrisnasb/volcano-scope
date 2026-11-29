/**
 * The ONE shared height palette (metres -> colour). Every map uses the same scale, so a colour means the same
 * height everywhere. Keep in sync with pipeline/style.py and site/index.html (`CS`).
 */
export type RGB = readonly [number, number, number];

const HEX_STOPS: ReadonlyArray<readonly [number, string]> = [
  [0, '#1d5f7a'],
  [1000, '#2a9d8f'],
  [2000, '#8ab94a'],
  [2800, '#e9c46a'],
  [3600, '#f4a261'],
  [4400, '#e76f51'],
  [5000, '#d16ba5'],
  [5500, '#b8a1f0'],
  [6300, '#f2f5ff'],
];

const hexToRgb = (hex: string): RGB => [1, 3, 5].map(i => parseInt(hex.substr(i, 2), 16)) as unknown as RGB;

/** Height stops as [metres, [r, g, b] 0..255]. */
export const HEIGHT_STOPS: ReadonlyArray<readonly [number, RGB]> = HEX_STOPS.map(([h, c]) => [
  h,
  hexToRgb(c),
]);

/** Stop colours flattened to 0..1 floats, as the shaders want them (uniform vec3 C[9]). */
export const PALETTE_COLOURS = new Float32Array(HEIGHT_STOPS.flatMap(([, c]) => c.map(v => v / 255)));
/** Stop heights in metres (uniform float Hs[9]). */
export const PALETTE_HEIGHTS = new Float32Array(HEIGHT_STOPS.map(([h]) => h));
