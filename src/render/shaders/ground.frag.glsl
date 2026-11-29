#version 300 es
// Lines mode: pure black occluder.
// Solid mode: the surface has no paint of its own; it is lit by the glowing contour lines (light pools around each lit
// level) and by the pulse, which acts as a moving light. A dim key light keeps the form readable.
precision highp float;
in float vH, vDep;
in vec2 vG;
in vec3 vW;
uniform float solid, lstep;
out vec4 o;
#include <common>
#include <shade>
void main() {
  vec3 g = vec3(0.);
  if (solid > 0.001) {
    vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
    if (n.y < 0.) n = -n;
    vec3 key = normalize(vec3(-0.55, 0.7, 0.45));
    float ndl = dot(n, key), wrap = clamp((ndl + 0.35) / 1.35, 0., 1.), rimL = pow(1. - clamp(n.y, 0., 1.), 2.);
    float zl = floor(vH / lstep + 0.5) * lstep, dm = abs(vH - zl);
    vec3 lc;
    float wm;
    float ea = shade(zl, vG, lc, wm);                       // the nearest line: is it lit, and in what colour
    float pool = 0.14 + 0.4 * exp(-dm / 12.);               // soft light pooled around each glowing line
    float lit = 0.08 + 0.92 * pow(wrap, 1.7);               // one-sided key: the far side falls into shadow
    float pl = exp(-abs(vH - P) / 80.) * step(P, 1e8) * pulseOn; // the pulse as a moving light
    vec3 pc = baseCol(P) + (1. - baseCol(P)) * 0.4;
    vec3 c = lc * ea * pool * lit + pc * pl * lit * 0.5 + baseCol(vH) * ea * 0.07 * rimL;
    g = c * solid * haze(vDep);
  }
  o = vec4(g, 1.);
}
