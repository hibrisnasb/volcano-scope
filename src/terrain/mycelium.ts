/**
 * Mycelium: a branching network grown over a volcano's height field, the way fungal hyphae colonise a substrate.
 *
 * Biology it follows (see the petri-dish references in the conversation that asked for it):
 *  - Inoculation points sit low in the valleys; from each, several hyphae set out in all directions.
 *  - Hyphae grow only at their TIPS, a little each step, wandering slightly (never straight lines).
 *  - Tips split into two now and then (apical branching), so the network fans out and gets finer towards the edge.
 *  - Tips keep their outward heading (radiating from the origin, like a culture in a dish) with a gentle pull
 *    uphill, so it spreads from the valleys up the slopes without all converging on the summit.
 *  - Tips avoid crowded ground: when one runs into the network it fuses (anastomosis) and stops.
 *
 * Output: one segment per growth step, with when it grew (`birth`, 0 = first .. 1 = last) and how much of the network
 * depends on it (`thick`, 0 = a fine tip .. 1 = a main cord near the origin). The renderer reveals segments up to a
 * `reach` driven by the sound, and draws main cords thick and tips fine.
 *
 * Pure and deterministic (seeded): the same volcano always grows the same network, live and in video export.
 */

/** floats per segment: x0, y0, x1, y1 (grid cells), birth, thick, generation, random */
export const MYCELIUM_STRIDE = 8;

export interface MyceliumNet {
  segments: Float32Array;
  count: number;
}

export interface MyceliumOptions {
  /** number of inoculation points */
  seeds?: number;
  /** hyphae leaving each inoculation point */
  spokes?: number;
  /** growth per step, grid cells */
  stepLen?: number;
  /** chance per step that a tip splits */
  branchRate?: number;
  /** cap on the network size */
  maxSegments?: number;
}

/** small fast seeded PRNG (mulberry32) */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** a stable number from a string (the volcano key), to seed its network */
export function hashKey(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return h >>> 0;
}

interface Tip {
  x: number;
  y: number;
  /** heading, radians */
  a: number;
  gen: number;
  /** segment this tip grew from (-1 at an inoculation point) */
  parent: number;
  /** inoculation point it came from (for the outward heading) */
  ox: number;
  oy: number;
}

export function growMycelium(
  field: Float32Array,
  W: number,
  H: number,
  seed: number,
  o: MyceliumOptions = {},
): MyceliumNet {
  const seeds = o.seeds ?? 8,
    spokes = o.spokes ?? 10,
    stepLen = o.stepLen ?? 1.3,
    branchRate = o.branchRate ?? 0.14,
    maxSegments = o.maxSegments ?? 150000;
  const rnd = prng(seed);
  const gauss = () => (rnd() + rnd() + rnd() - 1.5) * 1.15; // cheap bell curve

  let lo = Infinity,
    hi = -Infinity;
  for (let i = 0; i < field.length; i++) {
    lo = Math.min(lo, field[i]);
    hi = Math.max(hi, field[i]);
  }
  const span = Math.max(1, hi - lo);
  const at = (x: number, y: number) =>
    field[Math.min(H - 1, Math.max(0, y | 0)) * W + Math.min(W - 1, Math.max(0, x | 0))];

  // ---- inoculation points: the lowest ground in each direction around the summit, so the colony climbs the
  // mountain from every side (from the ground up) instead of piling up in the single lowest valley
  let sx = 0,
    sy = 0;
  for (let i = 0, best = -Infinity; i < field.length; i++)
    if (field[i] > best) {
      best = field[i];
      sx = i % W;
      sy = (i / W) | 0;
    }
  const sectorBest: ([number, number, number] | null)[] = Array.from({ length: seeds }, () => null);
  for (let y = 8; y < H - 8; y += 4)
    for (let x = 8; x < W - 8; x += 4) {
      const ang = Math.atan2(y - sy, x - sx) + Math.PI,
        k = Math.min(seeds - 1, Math.floor((ang / (Math.PI * 2)) * seeds)),
        h = field[y * W + x],
        b = sectorBest[k];
      if (!b || h < b[0]) sectorBest[k] = [h, x, y];
    }
  const origins: [number, number][] = [];
  for (const b of sectorBest) if (b && (b[0] - lo) / span < 0.5) origins.push([b[1], b[2]]);
  if (!origins.length) origins.push([W >> 1, H >> 1]);

  // ---- occupancy: how much network already passes through each cell (tips avoid crowded ground)
  const occ = new Uint8Array(W * H);
  const segs = new Float32Array(maxSegments * MYCELIUM_STRIDE);
  const parent = new Int32Array(maxSegments);
  const step = new Float32Array(maxSegments);
  const heightRel = new Float32Array(maxSegments);
  let n = 0;

  let tips: Tip[] = [];
  for (const [ox, oy] of origins) {
    const a0 = rnd() * Math.PI * 2;
    for (let s = 0; s < spokes; s++)
      tips.push({
        x: ox,
        y: oy,
        a: a0 + (s / spokes) * Math.PI * 2 + gauss() * 0.2,
        gen: 0,
        parent: -1,
        ox,
        oy,
      });
  }

  for (let t = 0; tips.length && n < maxSegments && t < 2000; t++) {
    const next: Tip[] = [];
    for (const tip of tips) {
      if (n >= maxSegments) break;
      // heading: persistence + uphill + outward from the origin + wander
      const gx = at(tip.x + 2, tip.y) - at(tip.x - 2, tip.y),
        gy = at(tip.x, tip.y + 2) - at(tip.x, tip.y - 2),
        gl = Math.hypot(gx, gy);
      let dx = Math.cos(tip.a),
        dy = Math.sin(tip.a);
      if (gl > 1e-6) {
        dx += (gx / gl) * 0.12;
        dy += (gy / gl) * 0.12;
      }
      const rx = tip.x - tip.ox,
        ry = tip.y - tip.oy,
        rl = Math.hypot(rx, ry);
      if (rl > 1e-6) {
        dx += (rx / rl) * 0.35;
        dy += (ry / rl) * 0.35;
      }
      const a = Math.atan2(dy, dx) + gauss() * 0.14;
      const nx = tip.x + Math.cos(a) * stepLen,
        ny = tip.y + Math.sin(a) * stepLen;
      if (nx < 1 || ny < 1 || nx > W - 2 || ny > H - 2) continue; // left the frame
      const cell = (ny | 0) * W + (nx | 0);
      // ran into the network: fuse with it (one last segment) and stop
      const crowded = occ[cell] >= 2 && tip.gen > 0;
      const q = n * MYCELIUM_STRIDE;
      segs[q] = tip.x;
      segs[q + 1] = tip.y;
      segs[q + 2] = nx;
      segs[q + 3] = ny;
      segs[q + 6] = tip.gen;
      segs[q + 7] = rnd();
      parent[n] = tip.parent;
      step[n] = t;
      heightRel[n] = (at(nx, ny) - lo) / span;
      if (occ[cell] < 255) occ[cell]++;
      const id = n++;
      if (crowded && rnd() > 0.08) continue;
      // older, finer hyphae give up sooner
      if (tip.gen > 7 && rnd() < 0.015 * (tip.gen - 7)) continue;
      next.push({ ...tip, x: nx, y: ny, a, parent: id });
      // apical branching: a new tip at an angle, on either side
      // a crowded colony branches less (keeps the growth even instead of matting in one place)
      const room = Math.max(0, 1 - tips.length / 5000);
      if (rnd() < branchRate * room * (tip.gen < 2 ? 0.6 : 1)) {
        const side = rnd() < 0.5 ? -1 : 1;
        next.push({
          ...tip,
          x: nx,
          y: ny,
          a: a + side * (0.35 + rnd() * 0.45),
          gen: tip.gen + 1,
          parent: id,
        });
      }
    }
    tips = next;
  }

  // ---- thickness: how many growing tips each segment feeds. A main cord near the origin supplies a whole fan of
  // tips; a long unbranched hypha supplies one, so it stays fine however long it is.
  const children = new Uint16Array(n);
  for (let i = 0; i < n; i++) if (parent[i] >= 0) children[parent[i]]++;
  const tipsFed = new Float32Array(n);
  for (let i = n - 1; i >= 0; i--) {
    if (children[i] === 0) tipsFed[i] += 1;
    if (parent[i] >= 0) tipsFed[parent[i]] += tipsFed[i];
  }
  let maxTips = 1;
  for (let i = 0; i < n; i++) maxTips = Math.max(maxTips, tipsFed[i]);

  // ---- birth: growth order (as a rank, so a few long-lived tips don't squeeze everyone else) mixed with height,
  // so the network rises from the ground up
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => step[a] - step[b]);
  const rank = new Float32Array(n);
  order.forEach((id, r) => (rank[id] = r / Math.max(1, n - 1)));
  for (let i = 0; i < n; i++) {
    const q = i * MYCELIUM_STRIDE;
    segs[q + 4] = Math.min(1, 0.7 * rank[i] + 0.3 * heightRel[i]);
    // pipe model (as in trees and rivers): a strand's width grows with the square root of the tips it feeds
    segs[q + 5] = Math.sqrt(tipsFed[i] / maxTips);
  }
  // a segment never appears before the one it grew from (parents always come earlier in the list)
  for (let i = 0; i < n; i++) {
    const p = parent[i];
    if (p >= 0) {
      const q = i * MYCELIUM_STRIDE + 4;
      segs[q] = Math.max(segs[q], segs[p * MYCELIUM_STRIDE + 4] + 1e-5);
    }
  }
  return { segments: segs.subarray(0, n * MYCELIUM_STRIDE), count: n };
}
