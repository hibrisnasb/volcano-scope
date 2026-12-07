#version 300 es
// Mycelium: one instanced quad per hypha segment, lying on the terrain surface, widened in screen space.
// Strands appear as the growth front (`reach`) passes their birth time and EXTEND from their base (tip growth).
// Main cords are thick, tips fine; a nutrient pulse travels outward and swells the strands it passes;
// growing tips glint on hi-hats. Drawn additively, so dense areas glow white like a culture in a dish.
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
out vec3 vCol;
out float vA, vEdge, vHalf;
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
    return;
  }
  vec2 g0 = seg.xy, g1 = mix(seg.xy, seg.zw, grow);
  float lift = 12.; // metres above the surface, so the strands lie on it rather than in it
  vec4 c0 = VP * vec4(world(g0, hAt(g0) + lift), 1.), c1 = VP * vec4(world(g1, hAt(g1) + lift), 1.);
  vec2 h = res * 0.5, s0 = c0.xy / c0.w * h, s1 = c1.xy / c1.w * h, d = s1 - s0;
  float L = length(d);
  d = L > 1e-4 ? d / L : vec2(1., 0.);
  vec2 n = vec2(-d.y, d.x);

  // nutrient pulse travelling outward: swells and brightens the strands it passes; main cords swell with each hit
  float pb = mpulse * exp(-pow((birth - mfront) / 0.07, 2.));
  float swell = 1. + 1.4 * pb + 0.6 * mpulse * thick;
  float w = lw * (0.35 + 2.6 * thick) * swell; // pipe model: cords thick, hyphal tips fine
  vHalf = w * 0.5;
  float e = corner.y * (vHalf + 1.);
  vEdge = e;
  vec4 c = mix(c0, c1, corner.x);
  c.xy += (d * (corner.x * 2. - 1.) * vHalf + n * e) / h * c.w;
  gl_Position = c;

  // freshly grown tips are brighter (the active growing edge), and glint on hi-hats
  float nearFront = 1. - smoothstep(0., 0.08, reach - birth);
  float glint = mtips * step(0.88, fract(rnd * 37.1 + mseed)) * nearFront;
  float bright = (0.28 + 0.72 * sqrt(thick)) * (0.75 + 0.5 * nearFront) + 0.9 * pb + glint;
  float hh = hAt(g1);
  vCol = mix(vec3(0.97, 0.94, 0.88), baseCol(hh), mtint); // cream-white hyphae, tinted by the look
  vA = bright * 0.85 * mmix * edgeF(g1) * haze(c.w);
}
