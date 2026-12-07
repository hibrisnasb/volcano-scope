/**
 * WebGL2 renderer. Four programs:
 *   ground  the terrain mesh 70 m below the lines (black occluder, or the lit "Solid mountain")
 *   lines   one instanced quad per contour segment, MAX-blended
 *   mycelium one instanced quad per hypha segment lying on the surface, added (dense growth glows white)
 *   post    glow from the scene's mip levels, soft focus, grain, vignette
 * The scene is drawn into an offscreen colour+depth target (so it can be blurred via mipmaps), then finished to the
 * canvas. One Renderer per canvas: the live view and the video exporter each have their own.
 */
import { LOOK_INDEX } from '../config/looks';
import { PALETTE_COLOURS, PALETTE_HEIGHTS } from '../config/palette';
import { SEGMENT_STRIDE } from '../terrain/contours';
import { MYCELIUM_STRIDE, type MyceliumNet } from '../terrain/mycelium';
import type { FrameState, RenderOptions } from '../scene/frame';
import { ASPECT, computeCamera } from './camera';
import { SHADERS } from './shaders';

type Uniforms = Record<string, WebGLUniformLocation | null>;

/** uniforms read by both the lines and the ground programs (COMMON + SHADE chunks) */
const SHARED_UNIFORMS = [
  'rng', 'look', 'spec', 'P', 'dir', 'ghost', 'fine', 'flash', 'amp', 'spark', 'sseed', 'pulseOn', 'edge',
  'hazeN', 'hazeF', 'hazeAmt', 'baseA', 'fragC', 'SP', 'FA', 'C', 'Hs', 'VP', 'gs', 'gc', 'zb', 'zs', 'SM', 'W',
]; // prettier-ignore
const LINE_UNIFORMS = [...SHARED_UNIFORMS, 'res', 'lw'];
const GROUND_UNIFORMS = [...SHARED_UNIFORMS, 'drop', 'solid', 'lstep'];
const MYCELIUM_UNIFORMS = [
  ...LINE_UNIFORMS,
  'HT',
  'reach',
  'mpulse',
  'mfront',
  'mtips',
  'mseed',
  'mmix',
  'mtint',
  'mtime',
  'mflow',
];
/** how much each look colours the cream-white hyphae (the growing tips stay near white) */
const MYCELIUM_TINT = [0.7, 0.55, 0.8, 0.85];
const POST_UNIFORMS = [
  'S',
  'res',
  'time',
  'glow',
  'grain',
  'soft',
  'lift',
  'vig',
  'bgA',
  'bgB',
  'halo',
  'resScale',
  'echo',
  'echoSeed',
];

export class WebGLUnavailableError extends Error {
  constructor() {
    super('This view needs WebGL 2, which this browser does not offer.');
  }
}

export class Renderer {
  readonly gl: WebGL2RenderingContext;
  private lineProg!: WebGLProgram;
  private groundProg!: WebGLProgram;
  private postProg!: WebGLProgram;
  private mycProg!: WebGLProgram;
  private M: Uniforms = {};
  private mycVao!: WebGLVertexArrayObject;
  private mycBuf!: WebGLBuffer;
  private mycCapacity = 0;
  private mycInstances = 0;
  /** terrain heights as a texture, so mycelium strands can sit on the (possibly morphing) surface */
  private heightTex!: WebGLTexture;
  private U: Uniforms = {};
  private G: Uniforms = {};
  private Q: Uniforms = {};
  private lineVao!: WebGLVertexArrayObject;
  private groundVao!: WebGLVertexArrayObject;
  private postVao!: WebGLVertexArrayObject;
  private segBuf!: WebGLBuffer;
  private segCapacity = 0;
  private heightBuf!: WebGLBuffer;
  private instances = 0;
  private indexCount = 0;
  private fbo: WebGLFramebuffer | null = null;
  private fboTex: WebGLTexture | null = null;
  private fboDepth: WebGLRenderbuffer | null = null;
  private fboW = 0;
  private fboH = 0;

  constructor(
    readonly canvas: HTMLCanvasElement | OffscreenCanvas,
    private readonly gridW: number,
    private readonly gridH: number,
    options: { preserveDrawingBuffer?: boolean } = {},
  ) {
    const gl = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      depth: false,
      preserveDrawingBuffer: options.preserveDrawingBuffer ?? false,
    }) as WebGL2RenderingContext | null;
    if (!gl) throw new WebGLUnavailableError();
    this.gl = gl;
    this.init();
  }

  private compile(type: number, src: string): WebGLShader {
    const gl = this.gl,
      s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('shader: ' + gl.getShaderInfoLog(s));
    return s;
  }

  private link(vert: string, frag: string, uniforms: string[], into: Uniforms): WebGLProgram {
    const gl = this.gl,
      p = gl.createProgram()!;
    gl.attachShader(p, this.compile(gl.VERTEX_SHADER, vert));
    gl.attachShader(p, this.compile(gl.FRAGMENT_SHADER, frag));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('program: ' + gl.getProgramInfoLog(p));
    for (const u of uniforms) into[u] = gl.getUniformLocation(p, u);
    return p;
  }

  private init(): void {
    const gl = this.gl,
      W = this.gridW,
      H = this.gridH;
    this.lineProg = this.link(SHADERS.lines.vert, SHADERS.lines.frag, LINE_UNIFORMS, this.U);
    this.groundProg = this.link(SHADERS.ground.vert, SHADERS.ground.frag, GROUND_UNIFORMS, this.G);
    this.postProg = this.link(SHADERS.post.vert, SHADERS.post.frag, POST_UNIFORMS, this.Q);
    this.mycProg = this.link(SHADERS.mycelium.vert, SHADERS.mycelium.frag, MYCELIUM_UNIFORMS, this.M);
    for (const [prog, u] of [
      [this.lineProg, this.U],
      [this.groundProg, this.G],
      [this.mycProg, this.M],
    ] as const) {
      gl.useProgram(prog);
      gl.uniform3fv(u.C, PALETTE_COLOURS);
      gl.uniform1fv(u.Hs, PALETTE_HEIGHTS);
    }

    // lines: a unit quad (4 corners) instanced once per segment (x0, y0, x1, y1, z)
    this.lineVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.lineVao);
    const cornerBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 1, -1, 0, 1, 1, 1]), gl.STATIC_DRAW);
    let loc = gl.getAttribLocation(this.lineProg, 'corner');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.segBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.segBuf);
    const stride = SEGMENT_STRIDE * 4;
    loc = gl.getAttribLocation(this.lineProg, 'seg');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, stride, 0);
    gl.vertexAttribDivisor(loc, 1);
    loc = gl.getAttribLocation(this.lineProg, 'z');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 1, gl.FLOAT, false, stride, 16);
    gl.vertexAttribDivisor(loc, 1);

    // ground: one vertex per grid cell (static i, j + a dynamic height), two triangles per cell
    this.groundVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.groundVao);
    const ij = new Float32Array(W * H * 2);
    for (let i = 0; i < H; i++)
      for (let j = 0; j < W; j++) {
        ij[(i * W + j) * 2] = j;
        ij[(i * W + j) * 2 + 1] = i;
      }
    const ijBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, ijBuf);
    gl.bufferData(gl.ARRAY_BUFFER, ij, gl.STATIC_DRAW);
    loc = gl.getAttribLocation(this.groundProg, 'ij');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.heightBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.heightBuf);
    gl.bufferData(gl.ARRAY_BUFFER, W * H * 4, gl.DYNAMIC_DRAW);
    loc = gl.getAttribLocation(this.groundProg, 'hgt');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 1, gl.FLOAT, false, 0, 0);
    const idx = new Uint32Array((W - 1) * (H - 1) * 6);
    let q = 0;
    for (let i = 0; i < H - 1; i++)
      for (let j = 0; j < W - 1; j++) {
        const a = i * W + j,
          b = a + 1,
          c = a + W,
          d = c + 1;
        idx.set([a, c, b, b, c, d], q);
        q += 6;
      }
    const indexBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    this.indexCount = q;

    // mycelium: the same unit quad, instanced once per hypha segment (x0, y0, x1, y1, birth, thick, gen, random)
    this.mycVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.mycVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuf);
    loc = gl.getAttribLocation(this.mycProg, 'corner');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.mycBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.mycBuf);
    const mStride = MYCELIUM_STRIDE * 4;
    loc = gl.getAttribLocation(this.mycProg, 'seg');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, mStride, 0);
    gl.vertexAttribDivisor(loc, 1);
    loc = gl.getAttribLocation(this.mycProg, 'info');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, mStride, 16);
    gl.vertexAttribDivisor(loc, 1);
    this.heightTex = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.heightTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R32F, W, H);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.activeTexture(gl.TEXTURE0);

    this.postVao = gl.createVertexArray()!; // the full-screen triangle needs no attributes
    gl.bindVertexArray(null);
  }

  /** Upload a traced contour set and the height field it came from. */
  upload(segments: Float32Array, count: number, heights: Float32Array): void {
    const gl = this.gl,
      n = count * SEGMENT_STRIDE;
    this.instances = count;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.segBuf);
    if (n > this.segCapacity) {
      // grow with headroom so morph frames (re-traced every frame) reuse the allocation
      this.segCapacity = Math.ceil(n * 1.5);
      gl.bufferData(gl.ARRAY_BUFFER, this.segCapacity * 4, gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, segments, 0, n);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.heightBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, heights);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.heightTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.gridW, this.gridH, gl.RED, gl.FLOAT, heights);
    gl.activeTexture(gl.TEXTURE0);
  }

  /** Upload a mycelium network (once per volcano). */
  uploadMycelium(net: MyceliumNet): void {
    const gl = this.gl,
      n = net.count * MYCELIUM_STRIDE;
    this.mycInstances = net.count;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.mycBuf);
    if (n > this.mycCapacity) {
      this.mycCapacity = Math.ceil(n * 1.2);
      gl.bufferData(gl.ARRAY_BUFFER, this.mycCapacity * 4, gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, net.segments, 0, n);
  }

  /** Size the drawing buffer. The picture is always 16:9. */
  setSize(width: number): void {
    const w = Math.max(16, Math.round(width)),
      h = Math.round((w * 9) / 16);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  private ensureTarget(w: number, h: number): void {
    if (this.fbo && w === this.fboW && h === this.fboH) return;
    const gl = this.gl;
    this.fboW = w;
    this.fboH = h;
    if (this.fbo) {
      gl.deleteFramebuffer(this.fbo);
      gl.deleteTexture(this.fboTex);
      gl.deleteRenderbuffer(this.fboDepth);
    }
    this.fboTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.fboTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1 + Math.floor(Math.log2(Math.max(w, h))), gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.fboDepth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.fboDepth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    this.fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.fboTex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.fboDepth);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  render(f: FrameState, o: RenderOptions): void {
    const gl = this.gl,
      geo = f.geo,
      W = this.gridW,
      H = this.gridH;
    const hh = geo.kmH / geo.kmW;
    const gs = [2 / (W - 1), (2 * hh) / (H - 1)],
      gc = [(W - 1) / 2, (H - 1) / 2];
    const cam = computeCamera({
      geo,
      viewMix: f.viewMix,
      heightScale: f.heightScale,
      heightExaggeration: o.heightExaggeration,
      dragAz: o.dragAz,
      dragEl: o.dragEl,
      zoom: o.zoom,
      push: f.cameraPush,
      sway: o.sway,
      timeSec: f.timeSec,
      pose: f.camera,
      summitXZ: [(f.summit[0] - gc[0]) * gs[0], (f.summit[1] - gc[1]) * gs[1]],
    });

    const setShared = (X: Uniforms) => {
      gl.uniformMatrix4fv(X.VP, false, cam.viewProj);
      gl.uniform2fv(X.gs, gs);
      gl.uniform2fv(X.gc, gc);
      gl.uniform1f(X.zb, geo.low);
      gl.uniform1f(X.zs, cam.zScale);
      gl.uniform2f(X.rng, geo.low, geo.peak);
      gl.uniform1f(X.look, LOOK_INDEX[o.look]);
      gl.uniform1f(X.spec, f.spectrumStrength);
      gl.uniform1fv(X.SP, f.spectrum);
      gl.uniform4fv(X.W, f.shockwaves);
      gl.uniform2fv(X.SM, f.summit);
      gl.uniform1f(X.P, f.pulseLevel);
      gl.uniform1f(X.dir, f.pulseDir);
      gl.uniform1f(X.ghost, f.ghost);
      gl.uniform1f(X.fine, f.fine);
      gl.uniform1f(X.flash, f.flash);
      gl.uniform1f(X.spark, f.sparkle);
      gl.uniform1f(X.sseed, f.sparkleSeed);
      gl.uniform4fv(X.FA, f.flashAreas);
      gl.uniform1f(X.amp, 1);
      gl.uniform1f(X.pulseOn, o.showPulse ? 1 : 0);
      gl.uniform1f(X.edge, o.edgeFade);
      gl.uniform1f(X.hazeN, cam.distance - 0.45);
      gl.uniform1f(X.hazeF, cam.distance + 0.9);
      gl.uniform1f(X.hazeAmt, o.distanceHaze * cam.s3);
      gl.uniform1f(X.baseA, f.baseAlpha);
      gl.uniform1f(X.fragC, f.fragmentCoverage);
    };

    // 1. scene -> offscreen target. Depth must be writable before clear, or it is never cleared (old frames hide lines).
    const cw = this.canvas.width,
      ch = this.canvas.height;
    this.ensureTarget(cw, ch);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, cw, ch);
    gl.clearColor(0, 0, 0, 1);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);

    // 2. ground (writes depth)
    gl.useProgram(this.groundProg);
    gl.bindVertexArray(this.groundVao);
    gl.disable(gl.BLEND);
    setShared(this.G);
    gl.uniform1f(this.G.drop, 70 * cam.zScale + 0.004);
    gl.uniform1f(this.G.solid, f.solidMix);
    gl.uniform1f(this.G.lstep, f.fine > 0.001 ? 20 : 40);
    gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_INT, 0);

    // 3. lines (depth-tested, not written; MAX blending so crossings don't add up)
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    gl.blendEquation(gl.MAX);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(this.lineProg);
    gl.bindVertexArray(this.lineVao);
    setShared(this.U);
    gl.uniform2f(this.U.res, cw, ch);
    gl.uniform1f(this.U.lw, o.lineWidth);
    // with Mycelium the contour lines stay as a faint map underneath
    gl.uniform1f(this.U.amp, 1 - 0.25 * f.solidMix - 0.72 * f.mycelium.mix);
    if (this.instances && o.showLines) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.instances);

    // 3b. mycelium (depth-tested so ridges hide it; ADDED so dense growth builds up to white)
    const m = f.mycelium;
    if (this.mycInstances && m.mix > 0.001 && m.reach > 0) {
      gl.blendEquation(gl.FUNC_ADD);
      gl.useProgram(this.mycProg);
      gl.bindVertexArray(this.mycVao);
      setShared(this.M);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.heightTex);
      gl.uniform1i(this.M.HT, 1);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform2f(this.M.res, cw, ch);
      gl.uniform1f(this.M.lw, o.lineWidth);
      gl.uniform1f(this.M.reach, m.reach);
      gl.uniform1f(this.M.mpulse, m.pulse);
      gl.uniform1f(this.M.mfront, m.front);
      gl.uniform1f(this.M.mtips, m.tips);
      gl.uniform1f(this.M.mseed, m.seed);
      gl.uniform1f(this.M.mmix, m.mix);
      gl.uniform1f(this.M.mtint, MYCELIUM_TINT[LOOK_INDEX[o.look]] ?? 0.7);
      gl.uniform1f(this.M.mtime, f.timeSec);
      gl.uniform1f(this.M.mflow, m.flow);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.mycInstances);
    }

    // 4. finish to the canvas
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindTexture(gl.TEXTURE_2D, this.fboTex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, cw, ch);
    gl.useProgram(this.postProg);
    gl.bindVertexArray(this.postVao);
    const Q = this.Q,
      p = f.post;
    gl.uniform1i(Q.S, 0);
    gl.uniform2f(Q.res, cw, ch);
    gl.uniform1f(Q.time, f.timeSec);
    gl.uniform1f(Q.glow, o.glow);
    gl.uniform1f(Q.grain, o.grain);
    gl.uniform1f(Q.soft, p.soft);
    gl.uniform1f(Q.lift, p.lift);
    gl.uniform1f(Q.vig, p.vig);
    gl.uniform3fv(Q.bgA, p.bgA);
    gl.uniform3fv(Q.bgB, p.bgB);
    gl.uniform3fv(Q.halo, p.halo);
    gl.uniform1f(Q.resScale, o.resScale);
    gl.uniform1f(Q.echo, f.echo);
    gl.uniform1f(Q.echoSeed, f.echoSeed);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Free GPU memory (the exporter's 4K renderer is thrown away after each export). */
  dispose(): void {
    const ext = this.gl.getExtension('WEBGL_lose_context');
    ext?.loseContext();
  }
}

export { ASPECT };
