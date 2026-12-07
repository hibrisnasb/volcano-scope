#version 300 es
// Finishing pass: glow from the scene's mip levels, soft focus, lifted blacks, grain, vignette.
precision highp float;
in vec2 uv;
out vec4 o;
uniform sampler2D S;
uniform vec2 res;
uniform float time, glow, grain, soft, lift, vig;
uniform vec3 bgA, bgB, halo;
// resScale: output width / 2560. Shifts the blur mip levels and grain size so a 4K export looks like the live view
// (1 in the live view, where the canvas is at most 2560 px wide).
uniform float resScale;
// echo: 0..1 (vibration with the loudness + hits), and a seed that changes the slicing as it jitters
uniform float echo, echoSeed;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

// ECHO: the picture sliced into thin horizontal bands that slip sideways, each trailing a streak, with faint
// ghost copies left and right and dark gaps between the slices (a vibrating signal). 0 = the plain picture.
vec3 echoSample(vec2 uv) {
  if (echo < 0.002) return texture(S, uv).rgb;
  float px = res.y / max(resScale, 1.); // logical pixels, so the slices look the same at 4K
  float bandH = 4.;
  float band = floor(uv.y * px / bandH);
  float j = hash(vec2(band, echoSeed));
  // a few taller blocks jump much further sideways, like a torn video frame
  float block = hash(vec2(floor(uv.y * px / 26.), echoSeed + 3.1));
  float jump = block > 0.78 ? (block - 0.89) * 0.5 : 0.;
  float shift = ((j - 0.5) * 0.06 + jump) * echo + sin(band * 0.37 + time * 9.) * 0.004 * echo;
  vec2 u = vec2(uv.x + shift, uv.y);
  vec3 c = texture(S, u).rgb;
  for (int i = 1; i <= 6; i++) { // the slice smears into a streak behind its shift
    float k = float(i) / 6.;
    c = max(c, texture(S, u - vec2(k * 0.035 * echo * (0.4 + j), 0.)).rgb * (1. - k) * 0.9);
  }
  vec3 ghost = texture(S, u + vec2(0.018 * echo, 0.)).rgb * 0.55 + texture(S, u - vec2(0.03 * echo, 0.)).rgb * 0.35;
  c = max(c, ghost * min(1., echo * 1.2));
  float f = fract(uv.y * px / bandH); // dark gaps between the slices
  return c * (1. - 0.65 * echo * smoothstep(0.55, 0.75, f));
}
void main() {
  float lb = log2(max(resScale, 1e-3));
  vec3 c = echoSample(uv), b1 = textureLod(S, uv, 2. + lb).rgb, b2 = textureLod(S, uv, 3.5 + lb).rgb,
       b3 = textureLod(S, uv, 5. + lb).rgb;
  c = mix(c, b1 * 1.6, soft * 0.5);
  float L0 = max(c.r, max(c.g, c.b));
  c += (b1 * 0.6 + b2 * 0.9 + b3 * 0.8) * glow;
  // coloured glow around the mountain's shape, not on it
  c += halo * dot(b3 * 1.2 + textureLod(S, uv, 6.5 + lb).rgb * 1.6, vec3(0.333)) * (1. - clamp(L0 * 2., 0., 1.));
  c = c * (1. - lift) + lift;
  c += mix(bgA, bgB, clamp(uv.x * 0.8 + 0.2 * (1. - uv.y), 0., 1.)) * (1. - clamp(max(c.r, max(c.g, c.b)) * 2.5, 0., 1.));
  c += (hash(floor(uv * res / max(resScale, 1.)) + fract(time) * vec2(37.1, 91.7)) - 0.5) * grain;
  float d = length((uv - 0.5) * vec2(1., 0.62));
  c *= 1. - vig * smoothstep(0.3, 0.75, d);
  vec3 kn = max(c - 0.75, 0.);
  c = min(c, 0.75) + kn / (1. + kn * 4.); // soft highlight roll-off instead of clipping
  o = vec4(c, 1.);
}
