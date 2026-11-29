/* ---------- camera (column-major 4x4) ---------- */
function mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
  return o;
}
function persp(fy, as, n, f) {
  const t = 1 / Math.tan(fy / 2);
  return [t / as, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0];
}
function look(e, c, u) {
  let z = [e[0] - c[0], e[1] - c[1], e[2] - c[2]];
  let l = Math.hypot(...z);
  z = z.map(v => v / l);
  let x = [u[1] * z[2] - u[2] * z[1], u[2] * z[0] - u[0] * z[2], u[0] * z[1] - u[1] * z[0]];
  l = Math.hypot(...x);
  x = x.map(v => v / l);
  const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]],
    d = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -d(x, e), -d(y, e), -d(z, e), 1];
}
const FOV = (20 * Math.PI) / 180;
let lw = 1,
  zoom = 1,
  solidMix = S.draw === 'solid' ? 1 : 0,
  m3 = S.view === '3d' ? 1 : 0,
  dragAz = 0,
  dragEl = 0;
const LP = JSON.parse(JSON.stringify(LOOKS[S.look] || LOOKS.height)); // post settings, eased toward the chosen look
function size() {
  const r = stage.getBoundingClientRect(),
    dpr = Math.min(2, devicePixelRatio || 1);
  const w = Math.max(16, Math.min(2560, Math.round(r.width * dpr))),
    h = Math.round((w * 9) / 16);
  if (cv.width !== w || cv.height !== h) {
    cv.width = w;
    cv.height = h;
  }
  lw = Math.max(0.8, Math.min(1.8, r.width / 1280)) * dpr;
}
// R: frame state {P, dir, ghost, fine, flash, geo, hm, t, W (shockwaves), SM (summit), spec, SP (spectrum)}
function draw(R) {
  const geo = R.geo,
    s3 = m3 * m3 * (3 - 2 * m3),
    hh = geo.kmH / geo.kmW,
    zs = ((S.ex * 2) / geo.kmW / 1000) * s3 * R.hm,
    top = (geo.peak - geo.low) * zs;
  const el = ((90 - (90 - 30 - dragEl) * s3) * Math.PI) / 180,
    az = ((dragAz + (S.sway && !RM ? 14 * Math.sin((R.t * 2 * Math.PI) / 48) : 0)) * s3 * Math.PI) / 180;
  const D = ((hh / Math.tan(FOV / 2)) * (1 - 0.02 * s3)) / (zoom * (1 + R.push)),
    tg = [0, top * 0.3, hh * 0.1 * s3];
  const ce = Math.cos(el),
    se = Math.sin(el),
    eye = [tg[0] + D * ce * Math.sin(az), tg[1] + D * se, tg[2] + D * ce * Math.cos(az)];
  const VP = mul(persp(FOV, 16 / 9, 0.05, 40), look(eye, tg, [-se * Math.sin(az), ce, -se * Math.cos(az)]));
  const gs = [2 / (GW - 1), (2 * hh) / (GH - 1)],
    gc = [(GW - 1) / 2, (GH - 1) / 2],
    lid = LOOKID[S.look];
  const setShade = X => {
    gl.uniformMatrix4fv(X.VP, false, VP);
    gl.uniform2fv(X.gs, gs);
    gl.uniform2fv(X.gc, gc);
    gl.uniform1f(X.zb, geo.low);
    gl.uniform1f(X.zs, zs);
    gl.uniform2f(X.rng, geo.low, geo.peak);
    gl.uniform1f(X.look, lid);
    gl.uniform1f(X.spec, R.spec);
    gl.uniform1fv(X.SP, R.SP);
    gl.uniform4fv(X.W, R.W);
    gl.uniform2fv(X.SM, R.SM);
    gl.uniform1f(X.P, R.P);
    gl.uniform1f(X.dir, R.dir);
    gl.uniform1f(X.ghost, R.ghost);
    gl.uniform1f(X.fine, R.fine);
    gl.uniform1f(X.flash, R.flash);
    gl.uniform1f(X.spark, R.spark);
    gl.uniform1f(X.sseed, R.sseed);
    gl.uniform4fv(X.FA, R.FA);
    gl.uniform1f(X.amp, 1);
    gl.uniform1f(X.pulseOn, S.showPulse ? 1 : 0);
    gl.uniform1f(X.edge, S.edge);
    gl.uniform1f(X.hazeN, D - 0.45);
    gl.uniform1f(X.hazeF, D + 0.9);
    gl.uniform1f(X.hazeAmt, S.haze * s3);
    gl.uniform1f(X.baseA, R.baseA);
    gl.uniform1f(X.fragC, R.fragC);
  };
  target(cv.width, cv.height);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.viewport(0, 0, fw, fh);
  gl.clearColor(0, 0, 0, 1);
  gl.depthMask(true);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.useProgram(gprog);
  gl.bindVertexArray(gvao);
  gl.disable(gl.BLEND);
  gl.depthMask(true);
  gl.uniformMatrix4fv(G.VP, false, VP);
  gl.uniform2fv(G.gs, gs);
  gl.uniform2fv(G.gc, gc);
  gl.uniform1f(G.zb, geo.low);
  gl.uniform1f(G.zs, zs);
  setShade(G);
  gl.uniform1f(G.drop, 70 * zs + 0.004);
  gl.uniform1f(G.solid, solidMix);
  gl.uniform1f(G.lstep, R.fine > 0.001 ? 20 : 40);
  gl.drawElements(gl.TRIANGLES, nIdx, gl.UNSIGNED_INT, 0);
  gl.enable(gl.BLEND);
  gl.depthMask(false);
  gl.blendEquation(gl.MAX);
  gl.blendFunc(gl.ONE, gl.ONE);
  gl.useProgram(prog);
  gl.bindVertexArray(vao);
  setShade(U);
  gl.uniform2f(U.res, fw, fh);
  gl.uniform1f(U.lw, lw);
  gl.uniform1f(U.amp, 1 - 0.25 * solidMix);
  if (inst && S.showLines) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, inst);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);
  gl.bindTexture(gl.TEXTURE_2D, ftex);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, cv.width, cv.height);
  gl.useProgram(pprog);
  gl.bindVertexArray(pvao);
  gl.uniform1i(Q.S, 0);
  gl.uniform2f(Q.res, cv.width, cv.height);
  gl.uniform1f(Q.time, R.t);
  gl.uniform1f(Q.glow, S.glow);
  gl.uniform1f(Q.grain, S.grain);
  gl.uniform1f(Q.soft, LP.soft);
  gl.uniform1f(Q.lift, LP.lift);
  gl.uniform1f(Q.vig, LP.vig);
  gl.uniform3fv(Q.bgA, LP.bgA);
  gl.uniform3fv(Q.bgB, LP.bgB);
  gl.uniform3fv(Q.halo, LP.halo);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
