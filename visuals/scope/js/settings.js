/* ---------- settings (remembered per viewer) ---------- */
const LOOKS = {
  height: {
    glow: 0.3,
    grain: 0.02,
    soft: 0,
    lift: 0,
    vig: 0.25,
    ground: [0, 0, 0],
    bgA: [0, 0, 0],
    bgB: [0, 0, 0],
  },
  thermal: {
    glow: 0.7,
    grain: 0.09,
    soft: 0.3,
    lift: 0.035,
    vig: 0.55,
    ground: [0, 0, 0],
    bgA: [0, 0, 0],
    bgB: [0, 0, 0],
  },
  inferno: {
    glow: 0.55,
    grain: 0.04,
    soft: 0.1,
    lift: 0,
    vig: 0.3,
    ground: [0, 0, 0],
    bgA: [0, 0, 0],
    bgB: [0, 0, 0],
    halo: [0.5, 0.08, 0.55],
  },
};
LOOKS.height.halo = [0, 0, 0];
LOOKS.thermal.halo = [0, 0, 0];
LOOKS.red = {
  glow: 0.5,
  grain: 0.06,
  soft: 0.15,
  lift: 0,
  vig: 0.55,
  ground: [0, 0, 0],
  bgA: [0, 0, 0],
  bgB: [0, 0, 0],
  halo: [0.42, 0.03, 0.02],
};
const LOOKID = { height: 0, thermal: 1, inferno: 2, red: 3 };
const DEF = {
  mount: 'cotopaxi',
  adv: 45,
  morph: 10,
  fx: {
    custom: 'off',
    loud: 'level',
    kick: 'wave',
    bass: 'push',
    snare: 'areas',
    hats: 'sparkle',
    drop: 'next',
    spec: 'on',
  },
  base: 0.45,
  fragAmt: 0.6,
  sens: 1.5,
  smooth: 0.5,
  flash: 0.6,
  rise: 0,
  above: 'ghost',
  autoLvl: true,
  lastSrc: 'demo',
  draw: 'lines',
  edge: 0.22,
  haze: 0.6,
  showLines: true,
  showPulse: true,
  bthr: 1.35,
  clo: 300,
  chi: 800,
  bgap: 250,
  spec: 0.6,
  wave: 0.7,
  kick: 0.4,
  look: 'height',
  glow: 0.3,
  grain: 0.02,
  ghost: 0.5,
  labels: false,
  view: '3d',
  ex: 2.2,
  sway: true,
};
let S = { ...DEF };
try {
  Object.assign(S, JSON.parse(localStorage.getItem('volcano-scope-2') || '{}'));
} catch (e) {}
if (!['lines', 'solid'].includes(S.draw)) S.draw = 'lines'; // 'ash' was removed
S.fx = { ...DEF.fx, ...(S.fx || {}) };
if ((S.v || 0) < 3) {
  S.above = 'ghost';
  S.autoLvl = true;
  S.v = 3;
} // v3: the shape stays faintly visible in silence                             // older saves: fill in the new reaction rows
if (S.show) {
  S.fx.loud = { level: 'level', hits: 'off', all: 'all' }[S.show] || 'level';
  delete S.show;
}
if (S.adv === 'drop') {
  S.adv = 0;
  S.fx.drop = 'next';
}
delete S.dropHit;
const save = () => {
  try {
    localStorage.setItem('volcano-scope-2', JSON.stringify(S));
  } catch (e) {}
};
