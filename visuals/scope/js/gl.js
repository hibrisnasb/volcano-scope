// WebGL2 programs, buffers, the offscreen target used for glow, and uploads of contour segments + ground heights
/* ---------- WebGL2 ---------- */
const gl = cv.getContext('webgl2', { antialias: false, alpha: false, depth: false });
let prog,
  gprog,
  pprog,
  U = {},
  G = {},
  Q = {},
  segBuf,
  hBuf,
  vao,
  gvao,
  pvao,
  inst = 0,
  nIdx = 0,
  fbo = null,
  ftex = null,
  fdep = null,
  fw = 0,
  fh = 0;
function initGL() {
  const sh = (t, src) => {
    const s = gl.createShader(t);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw gl.getShaderInfoLog(s);
    return s;
  };
  const link = (v, f) => {
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, v));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw gl.getProgramInfoLog(p);
    return p;
  };
  prog = link(VS, FS);
  gprog = link(GVS, GFS);
  pprog = link(PVS, PFS);
  const SHU = [
    'rng',
    'look',
    'spec',
    'P',
    'dir',
    'ghost',
    'fine',
    'flash',
    'amp',
    'spark',
    'sseed',
    'pulseOn',
    'edge',
    'hazeN',
    'hazeF',
    'hazeAmt',
    'baseA',
    'fragC',
    'SP',
    'FA',
    'C',
    'Hs',
    'VP',
    'gs',
    'gc',
    'zb',
    'zs',
    'SM',
    'W',
  ];
  for (const u of SHU.concat(['res', 'lw'])) U[u] = gl.getUniformLocation(prog, u);
  for (const u of SHU.concat(['drop', 'solid', 'lstep'])) G[u] = gl.getUniformLocation(gprog, u);
  gl.useProgram(gprog);
  gl.uniform3fv(
    G.C,
    STOPS.flatMap(s => s[1].map(v => v / 255)),
  );
  gl.uniform1fv(
    G.Hs,
    STOPS.map(s => s[0]),
  );
  for (const u of ['S', 'res', 'time', 'glow', 'grain', 'soft', 'lift', 'vig', 'bgA', 'bgB', 'halo'])
    Q[u] = gl.getUniformLocation(pprog, u);
  gl.useProgram(prog);
  gl.uniform3fv(
    U.C,
    STOPS.flatMap(s => s[1].map(v => v / 255)),
  );
  gl.uniform1fv(
    U.Hs,
    STOPS.map(s => s[0]),
  );
  vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const cb = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, cb);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 1, -1, 0, 1, 1, 1]), gl.STATIC_DRAW);
  let l = gl.getAttribLocation(prog, 'corner');
  gl.enableVertexAttribArray(l);
  gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
  segBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, segBuf);
  l = gl.getAttribLocation(prog, 'seg');
  gl.enableVertexAttribArray(l);
  gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 20, 0);
  gl.vertexAttribDivisor(l, 1);
  l = gl.getAttribLocation(prog, 'z');
  gl.enableVertexAttribArray(l);
  gl.vertexAttribPointer(l, 1, gl.FLOAT, false, 20, 16);
  gl.vertexAttribDivisor(l, 1);
  gvao = gl.createVertexArray();
  gl.bindVertexArray(gvao);
  const ij = new Float32Array(GW * GH * 2);
  for (let i = 0; i < GH; i++)
    for (let j = 0; j < GW; j++) {
      ij[(i * GW + j) * 2] = j;
      ij[(i * GW + j) * 2 + 1] = i;
    }
  const ib = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, ib);
  gl.bufferData(gl.ARRAY_BUFFER, ij, gl.STATIC_DRAW);
  l = gl.getAttribLocation(gprog, 'ij');
  gl.enableVertexAttribArray(l);
  gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
  hBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, hBuf);
  gl.bufferData(gl.ARRAY_BUFFER, GW * GH * 4, gl.DYNAMIC_DRAW);
  l = gl.getAttribLocation(gprog, 'hgt');
  gl.enableVertexAttribArray(l);
  gl.vertexAttribPointer(l, 1, gl.FLOAT, false, 0, 0);
  const idx = new Uint32Array((GW - 1) * (GH - 1) * 6);
  let q = 0;
  for (let i = 0; i < GH - 1; i++)
    for (let j = 0; j < GW - 1; j++) {
      const a = i * GW + j,
        b = a + 1,
        c = a + GW,
        d = c + 1;
      idx[q++] = a;
      idx[q++] = c;
      idx[q++] = b;
      idx[q++] = b;
      idx[q++] = c;
      idx[q++] = d;
    }
  const eb = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eb);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  nIdx = q;
  pvao = gl.createVertexArray();
  gl.bindVertexArray(null);
}
function target(w, h) {
  if (fbo && w === fw && h === fh) return;
  fw = w;
  fh = h;
  if (fbo) {
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(ftex);
    gl.deleteRenderbuffer(fdep);
  }
  ftex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, ftex);
  gl.texStorage2D(gl.TEXTURE_2D, 1 + Math.floor(Math.log2(Math.max(w, h))), gl.RGBA8, w, h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  fdep = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, fdep);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
  fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, ftex, 0);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, fdep);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}
function upload(n, F) {
  inst = n;
  gl.bindBuffer(gl.ARRAY_BUFFER, segBuf);
  gl.bufferData(gl.ARRAY_BUFFER, OUT.subarray(0, n * 5), gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, hBuf);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, F);
}
