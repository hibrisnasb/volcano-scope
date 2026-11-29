/* ---------- terrain data: base64 of gzip'd int16 row deltas, 0.25 m units ---------- */
let GW,
  GH,
  LIST = [];
const FIELD = {},
  PEND = {};
function grid(m) {
  if (FIELD[m.key]) return Promise.resolve(FIELD[m.key]);
  return (
    PEND[m.key] ||
    (PEND[m.key] = (async () => {
      const bin = atob((await (await fetch(DATA + m.key + '.txt')).text()).trim());
      let buf = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      if (buf[0] === 0x1f && buf[1] === 0x8b)
        buf = new Uint8Array(
          await new Response(
            new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip')),
          ).arrayBuffer(),
        );
      const d = new Int16Array(buf.buffer, buf.byteOffset, GW * GH),
        F = new Float32Array(GW * GH);
      for (let i = 0; i < GH; i++) {
        let s = 0;
        for (let j = 0; j < GW; j++) {
          s += d[i * GW + j];
          F[i * GW + j] = s * 0.25;
        }
      }
      return (FIELD[m.key] = F);
    })().catch(e => {
      delete PEND[m.key];
      throw e;
    }))
  );
}
/* ---------- marching squares into one flat buffer: x0,y0,x1,y1,z ---------- */
let OUT = new Float32Array(1 << 21),
  N = 0;
function put(x0, y0, x1, y1, z) {
  if (N * 5 + 5 > OUT.length) {
    const o = new Float32Array(OUT.length * 2);
    o.set(OUT);
    OUT = o;
  }
  const q = N * 5;
  OUT[q] = x0;
  OUT[q + 1] = y0;
  OUT[q + 2] = x1;
  OUT[q + 3] = y1;
  OUT[q + 4] = z;
  N++;
}
function trace(F, step) {
  N = 0;
  const inv = 1 / step;
  for (let i = 0; i < GH - 1; i++) {
    const r0 = i * GW,
      r1 = r0 + GW;
    for (let j = 0; j < GW - 1; j++) {
      const a = F[r0 + j],
        b = F[r0 + j + 1],
        c = F[r1 + j + 1],
        d = F[r1 + j];
      const lo = Math.min(a, b, c, d),
        hi = Math.max(a, b, c, d);
      const kb = Math.floor(hi * inv);
      let k = Math.floor(lo * inv) + 1;
      for (; k <= kb; k++) {
        const z = k * step;
        const cs = (a >= z ? 8 : 0) | (b >= z ? 4 : 0) | (c >= z ? 2 : 0) | (d >= z ? 1 : 0);
        const tx = j + (z - a) / (b - a),
          ry = i + (z - b) / (c - b),
          bx = j + (z - d) / (c - d),
          ly = i + (z - a) / (d - a);
        switch (cs) {
          case 1:
          case 14:
            put(j, ly, bx, i + 1, z);
            break;
          case 2:
          case 13:
            put(bx, i + 1, j + 1, ry, z);
            break;
          case 3:
          case 12:
            put(j, ly, j + 1, ry, z);
            break;
          case 4:
          case 11:
            put(tx, i, j + 1, ry, z);
            break;
          case 6:
          case 9:
            put(tx, i, bx, i + 1, z);
            break;
          case 7:
          case 8:
            put(j, ly, tx, i, z);
            break;
          case 5:
            if ((a + b + c + d) * 0.25 >= z) {
              put(j, ly, tx, i, z);
              put(j + 1, ry, bx, i + 1, z);
            } else {
              put(tx, i, j + 1, ry, z);
              put(j, ly, bx, i + 1, z);
            }
            break;
          case 10:
            if ((a + b + c + d) * 0.25 >= z) {
              put(tx, i, j + 1, ry, z);
              put(j, ly, bx, i + 1, z);
            } else {
              put(j, ly, tx, i, z);
              put(j + 1, ry, bx, i + 1, z);
            }
            break;
        }
      }
    }
  }
  upload(N, F);
}
