#version 300 es
precision mediump float;
in vec3 vCol;
in float vA, vEdge, vHalf;
out vec4 o;
void main() {
  float aa = clamp(vHalf + 0.5 - abs(vEdge), 0., 1.); // 1 px anti-aliased edge
  o = vec4(vCol * vA * aa, 1.);
}
