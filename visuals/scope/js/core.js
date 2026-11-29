// Volcano Scope: shared basics (DOM helper, reduced motion, number format, the shared height palette)
const $ = id => document.getElementById(id);
const cv = $('cv'),
  stage = $('stage');
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fmt = n => Math.round(n).toLocaleString('en-US');
const STOPS = [
  [0, '#1d5f7a'],
  [1000, '#2a9d8f'],
  [2000, '#8ab94a'],
  [2800, '#e9c46a'],
  [3600, '#f4a261'],
  [4400, '#e76f51'],
  [5000, '#d16ba5'],
  [5500, '#b8a1f0'],
  [6300, '#f2f5ff'],
].map(([h, c]) => [h, [1, 3, 5].map(i => parseInt(c.substr(i, 2), 16))]);

// where the height data lives (the dev page sets window.SCOPE_DATA='../'; the built page leaves it empty)
const DATA = window.SCOPE_DATA || '';
