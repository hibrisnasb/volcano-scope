/* ---------- start ---------- */
if (!gl) {
  $('msg').textContent = 'This view needs WebGL 2, which this browser does not offer.';
} else
  fetch(DATA + 'mountains.json')
    .then(r => r.json())
    .then(async J => {
      GW = J.w;
      GH = J.h;
      LIST = J.list;
      initGL();
      for (const m of LIST) {
        const o = document.createElement('option');
        o.value = m.key;
        o.textContent = m.name + ' · ' + fmt(m.peak) + ' m';
        $('sMount').append(o);
      }
      cur = Math.max(
        0,
        LIST.findIndex(m => m.key === S.mount),
      );
      ui();
      await grid(LIST[cur]);
      size();
      $('msg').hidden = true;
      arrive(LIST[cur]);
      grid(LIST[(cur + 1) % LIST.length]).catch(() => {});
      if (RM) {
        revealed = true;
        phi = 1;
      }
      requestAnimationFrame(t => {
        last = t;
        tick(t);
      });
    })
    .catch(e => {
      console.error(e);
      $('msg').hidden = false;
      $('msg').textContent = 'Could not load the terrain. Reload the page to try again.';
    });
