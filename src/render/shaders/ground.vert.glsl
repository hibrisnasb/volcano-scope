#version 300 es
// Ground: a copy of the terrain drawn `drop` below the lines (70 m), so it hides lines behind ridges
// without hiding the lines on steep cones.
in vec2 ij;   // grid cell
in float hgt; // height (m)
uniform float drop;
out float vH, vDep;
out vec2 vG;
out vec3 vW;
#include <common>
void main() {
  vec3 p = world(ij, hgt);
  p.y -= drop;
  vH = hgt;
  vG = ij;
  vW = p;
  gl_Position = VP * vec4(p, 1.);
  vDep = gl_Position.w;
}
