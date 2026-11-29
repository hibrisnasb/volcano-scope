// Colour schemes, the live spectrum and every sound effect: shared by the lines and the solid surface.
uniform vec2 rng;                 // height range in view (low, peak)
uniform float look;               // 0 height colours, 1 thermal, 2 inferno, 3 red light
uniform float spec;               // spectrum strength
uniform float P;                  // pulse level (m)
uniform float dir;                // pulse direction (+1 up, -1 down)
uniform float ghost;              // brightness of lines above the pulse
uniform float fine;               // 1 when the view uses 20 m lines
uniform float flash, amp, spark, sseed, pulseOn;
uniform float SP[24];             // spectrum, bass -> highs, mapped foot -> summit
uniform vec4 FA[6];               // flash areas: x, y, radius (cells), intensity
uniform vec3 C[9];                // palette colours
uniform float Hs[9];              // palette heights
uniform float edge, hazeN, hazeF, hazeAmt, baseA, fragC;

// the data's square border fades to black, so the mountain floats in darkness instead of sitting on a slab
float edgeF(vec2 g) {
  vec2 u = g / (2. * gc), m = min(u, 1. - u);
  float e = max(edge, 1e-3);
  return smoothstep(0., e, m.x) * smoothstep(0., e * 1.6, m.y);
}

// atmosphere: things farther from the camera sink into the dark
float haze(float w) { return mix(1., 0.1, smoothstep(hazeN, hazeF, w) * hazeAmt); }

vec3 pal(float h) {
  h = clamp(h, 0., 6300.);
  vec3 c = C[0];
  for (int i = 1; i < 9; i++) {
    float t = clamp((h - Hs[i - 1]) / (Hs[i] - Hs[i - 1]), 0., 1.);
    if (h >= Hs[i - 1]) c = mix(C[i - 1], C[i], t);
  }
  return c;
}

vec3 ramp5(float t, vec3 a, vec3 b, vec3 c, vec3 d, vec3 e) {
  t = clamp(t, 0., 1.) * 4.;
  if (t < 1.) return mix(a, b, t);
  if (t < 2.) return mix(b, c, t - 1.);
  if (t < 3.) return mix(c, d, t - 2.);
  return mix(d, e, t - 3.);
}

// 0..1 position of a height within the view's range
float rel(float z) { return clamp((z - rng.x) / max(rng.y - rng.x, 1.), 0., 1.); }

vec3 baseCol(float z) {
  float t = rel(z);
  if (look < 0.5) return pal(z);
  if (look < 1.5) return vec3(mix(0.2, 0.8, pow(t, 1.25)));
  if (look < 2.5) // Inferno
    return ramp5(0.1 + 0.9 * t, vec3(.30, .05, .36), vec3(.62, .12, .45), vec3(.9, .3, .28), vec3(.98, .58, .22), vec3(1., .87, .6));
  // Red light
  return ramp5(t, vec3(.22, .02, .02), vec3(.5, .04, .03), vec3(.78, .1, .05), vec3(.95, .3, .12), vec3(1., .6, .4));
}

float specAt(float z) {
  float t = rel(z) * 23.;
  int i = int(floor(t));
  return mix(SP[i], SP[min(i + 1, 23)], fract(t));
}

float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

// how lit the contour level z is right now at grid point g (returned), its colour (col) and pulse whiteness (wm)
float shade(float z, vec2 g, out vec3 col, out float wm) {
  float a = z <= P + 0.01 ? baseA : ghost;
  // Fragments: partial lines (10-cell pieces read as dashes)
  if (fragC < 0.999 && z <= P + 0.01) a *= step(h21(floor(g / 10.) + vec2(z * 0.031, z * 0.017)), fragC);
  if (abs(mod(z + 0.5, 40.) - 0.5) > 1.) a *= fine;
  float k = (P - z) / 40. * dir;
  wm = 0.;
  if (pulseOn > 0.5) {
    if (abs(k) < 0.5) {
      wm = 0.85;
      a = 1.;
    } else if (k > 0. && k < 4.) wm = 0.5 * (1. - (k - 0.5) / 3.5); // the trail behind the pulse
  }
  // effects light the line in the look's OWN colour (brighter, more intense), not toward white; only the pulse goes white
  float fx = 0.;
  float sp = specAt(z);
  a *= mix(1., 0.3 + 1.4 * sp, spec);
  fx = max(fx, sp * spec * 0.45);
  float wave = rip(g, z).y; // shockwave crest
  fx = max(fx, wave * 0.9);
  a = max(a, min(1., wave * 1.3));
  float ar = 0.; // flash areas
  for (int i = 0; i < 6; i++) {
    vec2 d = (g - FA[i].xy) / FA[i].z;
    ar += FA[i].w * exp(-dot(d, d));
  }
  a = max(a, min(1., ar * 1.25));
  fx = max(fx, ar * 0.6);
  float gl = spark * step(0.94, h21(floor(g / 4.) + sseed + z * 0.013)); // sparkle
  a = max(a, gl);
  fx = max(fx, gl);
  a = max(a, flash); // full flash: the whole shape at once
  fx = max(fx, flash * 0.6);
  vec3 base = baseCol(z), hot = min(base * (1. + 1.7 * fx), vec3(1.));
  col = hot + (1. - hot) * min(1., wm + fx * 0.08);
  if (wm < 0.8 && fx < 0.3) a *= amp;
  return min(a, 1.) * edgeF(g);
}
