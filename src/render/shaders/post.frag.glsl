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
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  float lb = log2(max(resScale, 1e-3));
  vec3 c = texture(S, uv).rgb, b1 = textureLod(S, uv, 2. + lb).rgb, b2 = textureLod(S, uv, 3.5 + lb).rgb,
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
