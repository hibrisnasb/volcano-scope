// Shared by every terrain program: grid -> world position, and the shockwaves that lift the ground.
uniform mat4 VP;      // view-projection
uniform vec2 gs, gc;  // grid -> world scale, grid centre
uniform vec2 SM;      // summit (grid cells)
uniform float zb, zs; // base height (m), metres -> world units
uniform vec4 W[4];    // shockwaves: x front, y lift (m), z width, w glow

// z<0: the front is a HEIGHT (m) that runs down the mountain along the contours (follows the surface);
// z>0: the front is a radius (grid cells) spreading as a ring from the summit. Returns (lift m, glow).
vec2 rip(vec2 g, float h) {
  float d = 0., k = 0.;
  for (int i = 0; i < 4; i++) {
    float x = W[i].z < 0. ? (h - W[i].x) / (-W[i].z) : (length(g - SM) - W[i].x) / W[i].z, e = exp(-x * x);
    d += W[i].y * e;
    k += W[i].w * e;
  }
  return vec2(d, k);
}

vec3 world(vec2 g, float h) {
  return vec3((g.x - gc.x) * gs.x, (h + rip(g, h).x - zb) * zs, (g.y - gc.y) * gs.y);
}
