/* ---------- settings panel ---------- */
function segSet(id, v) {
  for (const b of $(id).children) b.setAttribute('aria-pressed', b.dataset.v === v);
  if (id === 'sSrc') {
    if (v !== 'none') {
      S.lastSrc = v;
      save();
    }
    sndBtn();
  }
}
function bindRange(id, key, show, after) {
  const el = $(id),
    out = $(id.replace(/^s/, 'v'));
  el.value = S[key];
  const upd = () => {
    S[key] = parseFloat(el.value);
    if (out) out.textContent = show(S[key]);
    save();
    after && after();
  };
  el.oninput = upd;
  if (out) out.textContent = show(S[key]);
}
function bindSeg(id, key, after) {
  segSet(id, S[key]);
  $(id).onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    S[key] = b.dataset.v;
    segSet(id, S[key]);
    save();
    after && after(S[key]);
  };
}
function ui() {
  bindRange('sMorph', 'morph', v => v + ' s');
  bindRange('sSens', 'sens', v => v.toFixed(2) + '×');
  bindRange('sRise', 'rise', v => Math.round(v * 100) + '%');
  bindRange('sSmooth', 'smooth', v => Math.round(v * 100) + '%');
  bindRange('sFlash', 'flash', v => Math.round(v * 100) + '%');
  bindRange('sGlow', 'glow', v => Math.round(v * 100) + '%');
  bindRange('sGrain', 'grain', v => Math.round(v * 500) + '%');
  bindRange('sGhost', 'ghost', v => Math.round(v * 100) + '%');
  bindRange('sEx', 'ex', v => v.toFixed(1) + '×');
  bindRange('sKick', 'kick', v => Math.round(v * 100) + '%');
  bindRange('sWave', 'wave', v => Math.round(v * 100) + '%');
  bindRange('sSpec', 'spec', v => Math.round(v * 100) + '%');
  bindSeg('sDraw', 'draw');
  bindRange('sEdge', 'edge', v => Math.round((v / 0.45) * 100) + '%');
  bindRange('sHaze', 'haze', v => Math.round(v * 100) + '%');
  bindRange('sBthr', 'bthr', v => v.toFixed(2) + '×');
  bindRange('sBgap', 'bgap', v => Math.round(v) + ' ms');
  bindSeg('sAbove', 'above');
  bindSeg('sLook', 'look', v => {
    S.glow = LOOKS[v].glow;
    S.grain = LOOKS[v].grain;
    $('sGlow').value = S.glow;
    $('sGrain').value = S.grain;
    $('sGlow').oninput();
    $('sGrain').oninput();
  });
  bindSeg('sView', 'view');
  segSet('sSrc', 'none');
  $('sSrc').onclick = e => {
    const b = e.target.closest('button');
    if (b) setSource(b.dataset.v);
  };
  const syncRows = () => {
    $('rowAbove').hidden = !['level', 'frag'].includes(S.fx.loud);
  };
  for (const b of ['loud', 'kick', 'bass', 'snare', 'hats', 'custom', 'drop', 'spec']) {
    const el = $('fx-' + b);
    el.value = S.fx[b];
    el.onchange = () => {
      S.fx = { ...S.fx, [b]: el.value };
      save();
      syncRows();
    };
  }
  syncRows();
  bindRange('sBase', 'base', v => Math.round(v * 100) + '%');
  bindRange('sFrag', 'fragAmt', v => Math.round(v * 100) + '%');
  // custom band: two log-scale sliders, 20 Hz - 16 kHz
  const toHz = v => Math.round(20 * Math.pow(800, v)),
    toV = h => Math.log(h / 20) / Math.log(800),
    fmtHz = h => (h >= 1000 ? (h / 1000).toFixed(h >= 10000 ? 0 : 1) + ' kHz' : h + ' Hz');
  const cSync = () => {
    $('cRange').textContent = fmtHz(S.clo) + ' – ' + fmtHz(S.chi);
  };
  $('sClo').value = toV(S.clo);
  $('sChi').value = toV(S.chi);
  cSync();
  $('sClo').oninput = () => {
    S.clo = Math.min(toHz(+$('sClo').value), S.chi - 10);
    cSync();
    save();
  };
  $('sChi').oninput = () => {
    S.chi = Math.max(toHz(+$('sChi').value), S.clo + 10);
    cSync();
    save();
  };
  $('sAdv').value = String(S.adv);
  $('sAdv').onchange = () => {
    const v = $('sAdv').value;
    S.adv = v === 'drop' ? 'drop' : +v;
    arrived = clock;
    save();
  };
  $('sLabels').checked = S.labels;
  lab.hidden = !S.labels;
  $('sLabels').onchange = () => {
    S.labels = $('sLabels').checked;
    lab.hidden = !S.labels;
    save();
  };
  for (const [id, key] of [
    ['sShowLines', 'showLines'],
    ['sShowPulse', 'showPulse'],
  ]) {
    $(id).checked = S[key];
    $(id).onchange = () => {
      S[key] = $(id).checked;
      save();
    };
  }
  $('sAuto').checked = S.autoLvl;
  $('sAuto').onchange = () => {
    S.autoLvl = $('sAuto').checked;
    save();
  };
  $('sSway').checked = S.sway;
  $('sSway').onchange = () => {
    S.sway = $('sSway').checked;
    save();
  };
  $('sMount').onchange = () => goTo(LIST.findIndex(m => m.key === $('sMount').value));
  $('file').onchange = () => {
    const f = $('file').files[0];
    if (f) playFile(f);
    else segSet('sSrc', src);
    $('file').value = '';
  };
}
const panel = $('panel');
function openPanel(o) {
  panel.hidden = !o;
  $('bSet').setAttribute('aria-expanded', o);
  if (o) $('bClose').focus();
}
$('bSet').onclick = () => openPanel(panel.hidden);
// a click anywhere outside the open drawer closes it
addEventListener('pointerdown', e => {
  if (!panel.hidden && !panel.contains(e.target) && !$('bSet').contains(e.target)) openPanel(false);
});
$('bClose').onclick = () => {
  openPanel(false);
  $('bSet').focus();
};
$('bPrev').onclick = () => goTo(cur - 1);
$('bNext').onclick = () => goTo(cur + 1);
const setPause = () => {
  stat(
    paused
      ? 'Paused (press space to continue).'
      : src === 'none'
        ? 'No sound: the pulse sweeps on its own.'
        : 'Running.',
  );
};
const SPK =
    '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/></svg>',
  MUTE =
    '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>';
function sndBtn() {
  const on = src !== 'none',
    b = $('bSnd');
  b.innerHTML = (on ? SPK : MUTE) + (on ? 'Sound on' : 'Sound off');
  b.setAttribute('aria-label', on ? 'Stop the sound' : 'Turn on the microphone and open the sound settings');
}
function resumeFile() {
  stopSound();
  const A = ctx(),
    au = $('au');
  srcNode = au._node;
  srcNode.connect(AN);
  AN.connect(A.destination);
  au.play()
    .then(() => {
      src = 'file';
      segSet('sSrc', 'file');
      stat('Playing the audio file again (loops).');
    })
    .catch(() => stat('Could not play that file.'));
}
// "Sound off" asks for the microphone straight away and opens Settings at the Sound section (status, meter, reactions)
$('bSnd').onclick = () => {
  if (src !== 'none') {
    setSource('none');
    return;
  }
  openPanel(true);
  const sec = $('sSrc').closest('section');
  panel.scrollTop = sec.offsetTop - 8;
  setSource('mic');
};
const fs = () => {
  try {
    const p = document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
    if (p && p.catch) p.catch(() => {});
  } catch (e) {}
};
$('bFs').onclick = fs;
addEventListener('keydown', e => {
  const tag = (e.target.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'select') return;
  if (e.key === 'ArrowRight') {
    goTo(cur + 1);
    e.preventDefault();
  } else if (e.key === 'ArrowLeft') {
    goTo(cur - 1);
    e.preventDefault();
  } else if (e.key === ' ' && tag !== 'button') {
    paused = !paused;
    setPause();
    e.preventDefault();
  } else if (e.key === 's' || e.key === 'S') openPanel(panel.hidden);
  else if (e.key === 'f' || e.key === 'F') fs();
  else if (e.key === 'Escape' && !panel.hidden) {
    openPanel(false);
    $('bSet').focus();
  }
});
// HUD fades after 2.5 s without pointer or key activity (never while the drawer is open)
let idleT = 0;
const wake = () => {
  document.body.classList.remove('idle');
  clearTimeout(idleT);
  idleT = setTimeout(() => {
    if (panel.hidden && !document.activeElement.closest?.('.hud')) document.body.classList.add('idle');
  }, 2500);
};
['pointermove', 'pointerdown', 'keydown'].forEach(t => addEventListener(t, wake));
wake();
// drag to turn the 3D view
let drag = null;
const touches = new Map();
let pinch = null;
cv.addEventListener('pointerdown', e => {
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  cv.setPointerCapture(e.pointerId);
  if (touches.size === 2) {
    const [p, q] = [...touches.values()];
    pinch = { d: Math.hypot(p.x - q.x, p.y - q.y), z: zoom };
    drag = null;
    return;
  }
  if (m3 < 0.5) return;
  drag = { x: e.clientX, y: e.clientY, az: dragAz, el: dragEl };
});
cv.addEventListener('pointermove', e => {
  if (!touches.has(e.pointerId)) return;
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && touches.size === 2) {
    const [p, q] = [...touches.values()];
    setZoom((pinch.z * Math.hypot(p.x - q.x, p.y - q.y)) / Math.max(1, pinch.d));
  }
});
const lift = e => {
  touches.delete(e.pointerId);
  if (touches.size < 2) pinch = null;
};
cv.addEventListener('pointerup', lift);
cv.addEventListener('pointercancel', lift);
cv.addEventListener('pointermove', e => {
  if (!drag) return;
  const w = stage.clientWidth;
  dragAz = drag.az - ((e.clientX - drag.x) / w) * 140;
  dragEl = Math.max(-22, Math.min(45, drag.el + ((e.clientY - drag.y) / w) * 90));
});
const endDrag = () => {
  drag = null;
};
cv.addEventListener('pointerup', endDrag);
cv.addEventListener('pointercancel', endDrag);
const setZoom = z => {
  zoom = Math.max(0.6, Math.min(3, z));
  $('sZoom').value = zoom;
  $('vZoom').textContent = zoom.toFixed(2) + '×';
};
$('sZoom').oninput = () => setZoom(+$('sZoom').value);
setZoom(1);
cv.addEventListener(
  'wheel',
  e => {
    e.preventDefault();
    setZoom(zoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
  },
  { passive: false },
);
cv.addEventListener('dblclick', () => {
  dragAz = 0;
  dragEl = 0;
  setZoom(1);
});
// drop an audio file anywhere
addEventListener('dragover', e => {
  e.preventDefault();
  $('drop').hidden = false;
});
addEventListener('dragleave', e => {
  if (!e.relatedTarget) $('drop').hidden = true;
});
addEventListener('drop', e => {
  e.preventDefault();
  $('drop').hidden = true;
  const f = e.dataTransfer.files[0];
  if (f) playFile(f);
});
new ResizeObserver(size).observe(stage);
