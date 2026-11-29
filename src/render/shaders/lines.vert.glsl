#version 300 es
// Lines: one instanced quad per contour segment, widened in screen space.
in vec2 corner; // quad corner: x 0..1 along the segment, y -1..1 across it
in vec4 seg;    // segment ends (grid cells)
in float z;     // level (m)
uniform vec2 res;
uniform float lw; // line width (px)
out vec3 vCol;
out float vA, vEdge, vHalf;
#include <common>
#include <shade>
void main() {
  vec4 c0 = VP * vec4(world(seg.xy, z), 1.), c1 = VP * vec4(world(seg.zw, z), 1.);
  vec2 h = res * 0.5, s0 = c0.xy / c0.w * h, s1 = c1.xy / c1.w * h, d = s1 - s0;
  float L = length(d);
  d = L > 1e-4 ? d / L : vec2(1., 0.);
  vec2 n = vec2(-d.y, d.x);
  bool major = abs(mod(z + 0.5, 200.) - 0.5) < 1.; // every 200 m line is drawn thicker
  float w = (major ? 1.6 : 0.9) * lw;
  vHalf = w * 0.5;
  float e = corner.y * (vHalf + 1.);
  vEdge = e;
  vec4 c = mix(c0, c1, corner.x);
  c.xy += (d * (corner.x * 2. - 1.) * vHalf + n * e) / h * c.w;
  gl_Position = c;
  float wm;
  vA = shade(z, (seg.xy + seg.zw) * 0.5, vCol, wm) * haze(c.w);
}
