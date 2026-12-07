#version 300 es
precision mediump float;
// Mycelium strands shaded as round tubes: a bright core fading to the edges, a soft highlight along the core,
// scaled by how much the strand faces the light (vLit). Anti-aliased 1 px edge; output is added (premultiplied).
in vec3 vCol;
in float vA, vEdge, vHalf, vLit;
out vec4 o;
void main() {
  float aa = clamp(vHalf + 0.5 - abs(vEdge), 0., 1.);
  float r = clamp(abs(vEdge) / max(vHalf, 0.75), 0., 1.); // 0 at the core, 1 at the rim
  float core = sqrt(max(0., 1. - r * r));
  vec3 c = vCol * (0.3 + 0.7 * core) * vLit + vec3(1.) * pow(core, 6.) * 0.22 * vLit;
  o = vec4(c * vA * aa, 1.);
}
