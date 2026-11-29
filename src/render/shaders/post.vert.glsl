#version 300 es
// one full-screen triangle
out vec2 uv;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
  uv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0., 1.);
}
