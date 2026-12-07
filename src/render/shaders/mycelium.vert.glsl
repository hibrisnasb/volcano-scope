#version 300 es
// Mycelium: one instanced quad per hypha segment, widened in screen space and shaded as a lit tube.
// Strands appear as the growth front (`reach`) passes their birth time and EXTEND from their base (tip growth).
// Alive, not static: the whole network breathes and sways slowly; bright beads of nutrient stream outward along it
// (faster when the music is louder); fine aerial hyphae lift off the ground into a soft layer while main cords hug it.
// Kicks/bass swell the strands with a travelling pulse; growing tips glint on hi-hats. Coloured by the look.
in vec2 corner; // quad corner: x 0..1 along the segment, y -1..1 across it
in vec4 seg;    // segment ends (grid cells)
in vec4 info;   // birth 0..1, thick 0..1, branch generation, random 0..1
uniform vec2 res;
uniform float lw;                 // base line width (px)
uniform highp sampler2D HT;       // terrain heights (m), one texel per grid cell
uniform float reach;              // growth front, in birth units
uniform float mpulse, mfront;     // nutrient pulse strength, and where it is (birth units)
uniform float mtips, mseed;       // tip glint strength and pattern
uniform float mmix, mtint;        // layer opacity; how much the look's colour tints the strands
uniform float mtime, mflow;       // seconds; flow speed (louder = faster streaming)
out vec3 vCol;
out float vA, vEdge, vHalf, vLit;
#include <common>
#include <shade>

// bilinear height at a grid position (the texture is not filterable, so blend four texels)
float hAt(vec2 g) {
  vec2 size = vec2(textureSize(HT, 0));
  g = clamp(g, vec2(0.), size - 1.001);
  ivec2 i = ivec2(floor(g));
  vec2 f = fract(g);
  float a = texelFetch(HT, i, 0).r, b = texelFetch(HT, i + ivec2(1, 0), 0).r;
  float c = texelFetch(HT, i + ivec2(0, 1), 0).r, d = texelFetch(HT, i + ivec2(1, 1), 0).r;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

// a slow, smooth field over the ground: same value for the same place, so joined segments move together
vec3 drift(vec2 g, float t) {
  return vec3(
    sin(g.y * 0.071 + t * 0.53) + 0.6 * sin(g.x * 0.043 - t * 0.31),
    cos(g.x * 0.067 + t * 0.47) + 0.6 * cos(g.y * 0.052 + t * 0.29),
    0.5 + 0.5 * sin(g.x * 0.09 + g.y * 0.07 + t * 0.4) // 0..1, for the aerial lift
  );
}

// where a strand point sits in the world: swaying gently, fine hyphae lifted off the ground
vec3 place(vec2 g, float thick) {
  vec3 dr = drift(g, mtime);
  float fine = 1. - thick;
  vec2 gs2 = g + dr.xy * (0.25 + 0.55 * fine); // fine hyphae sway more than cords
  float lift = 10. + fine * (35. + 110. * dr.z) + 18. * sin(mtime * 0.8 + g.x * 0.05); // aerial layer + breathing
  return world(gs2, hAt(gs2) + lift);
}

void main() {
  float birth = info.x, thick = info.y, rnd = info.w;
  // tip growth: a segment grows out from its base over a short span of reach
  float grow = clamp((reach - birth) / 0.012, 0., 1.);
  if (grow <= 0. || mmix <= 0.001) {
    gl_Position = vec4(2., 2., 2., 1.); // not grown yet: off screen
    vCol = vec3(0.);
    vA = 0.;
    vEdge = 0.;
    vHalf = 1.;
    vLit = 0.;
    return;
  }
  vec2 g0 = seg.xy, g1 = mix(seg.xy, seg.zw, grow);
  vec3 w0 = place(g0, thick), w1 = place(g1, thick);
  vec4 c0 = VP * vec4(w0, 1.), c1 = VP * vec4(w1, 1.);
  vec2 h = res * 0.5, s0 = c0.xy / c0.w * h, s1 = c1.xy / c1.w * h, d = s1 - s0;
  float L = length(d);
  d = L > 1e-4 ? d / L : vec2(1., 0.);
  vec2 n = vec2(-d.y, d.x);

  // nutrient pulse (kicks, bass) travelling outward: swells and brightens what it passes; cords swell with each hit
  float pb = mpulse * exp(-pow((birth - mfront) / 0.06, 2.));
  float swell = 1. + 2.0 * pb + 0.8 * mpulse * thick;
  // breathing: strands thicken and thin slowly, out of step with each other
  float breathe = 1. + 0.18 * sin(mtime * 1.3 + rnd * 6.283);
  float w = lw * (0.4 + 2.8 * thick) * swell * breathe; // pipe model: cords thick, hyphal tips fine
  vHalf = w * 0.5;
  float e = corner.y * (vHalf + 1.);
  vEdge = e;
  vec4 c = mix(c0, c1, corner.x);
  c.xy += (d * (corner.x * 2. - 1.) * vHalf + n * e) / h * c.w;
  gl_Position = c;

  // tube lighting (hair-style): a strand is brightest when it lies across the key light
  vec3 t = normalize(w1 - w0 + vec3(1e-6));
  vec3 key = normalize(vec3(-0.55, 0.7, 0.45));
  float across = sqrt(max(0., 1. - pow(dot(t, key), 2.)));
  vLit = 0.45 + 0.75 * across;

  // streaming: bright beads flowing outward along the network, always moving, faster when the music is louder
  float bead = pow(0.5 + 0.5 * sin(birth * 140. - mtime * (1.5 + 7. * mflow) + rnd * 0.8), 10.);
  // freshly grown tips are brighter (the active growing edge), and glint on hi-hats
  float nearFront = 1. - smoothstep(0., 0.08, reach - birth);
  float glint = mtips * step(0.86, fract(rnd * 37.1 + mseed)) * nearFront;
  float bright = (0.32 + 0.68 * sqrt(thick)) * (0.8 + 0.5 * nearFront) + 0.55 * bead * (0.3 + 0.7 * mflow) +
    1.1 * pb + glint;
  float hh = hAt(g1);
  // coloured by the look (height colours, inferno, red...), lightened a little; growing tips stay near white
  vec3 lookCol = mix(baseCol(hh), vec3(1.), 0.2);
  vCol = mix(mix(vec3(0.97, 0.94, 0.88), lookCol, mtint), vec3(1.), 0.5 * nearFront + 0.4 * glint);
  vA = bright * 0.8 * mmix * edgeF(g1) * haze(c.w);
}
