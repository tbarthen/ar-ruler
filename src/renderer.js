import { add, mul, cross, norm } from './math.js';

const FLAT_VS = `#version 300 es
in vec3 p; in vec4 c; uniform mat4 m; out vec4 v;
void main(){ v = vec4(c.rgb * c.a, c.a); gl_Position = m * vec4(p, 1.); }`;
const FLAT_FS = `#version 300 es
precision mediump float; in vec4 v; out vec4 o; void main(){ o = v; }`;
const TEXT_VS = `#version 300 es
uniform mat4 m; uniform vec3 center, right, up; out vec2 uv;
void main(){ vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1); uv = vec2(q.x, 1. - q.y);
  gl_Position = m * vec4(center + right * (q.x - .5) + up * (q.y - .5), 1.); }`;
const TEXT_FS = `#version 300 es
precision mediump float; uniform sampler2D t; in vec2 uv; out vec4 o; void main(){ o = texture(t, uv); }`;
const CAM_VS = `#version 300 es
out vec2 uv;
void main(){ uv = vec2(gl_VertexID & 1, gl_VertexID >> 1); gl_Position = vec4(uv * 2. - 1., 0., 1.); }`;
const CAM_FS = `#version 300 es
precision highp float; uniform sampler2D t; uniform bool flip; in vec2 uv; out vec4 o;
void main(){ o = vec4(texture(t, flip ? vec2(uv.x, 1. - uv.y) : uv).rgb, 1.); }`;

const STYLES = {
  plain: { color: '#141418' },
  major: { color: '#c01414' },
  pill: { color: '#fff', background: 'rgba(16,18,24,.88)' },
};

export class Renderer {
  constructor(gl, { flipCamera = false } = {}) {
    this.gl = gl;
    this.flip = flipCamera;
    this.flat = this.program(FLAT_VS, FLAT_FS);
    this.text = this.program(TEXT_VS, TEXT_FS);
    this.cam = this.program(CAM_VS, CAM_FS);
    this.vao = gl.createVertexArray();
    this.emptyVao = gl.createVertexArray();
    this.buffer = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    for (const [name, size, offset] of [['p', 3, 0], ['c', 4, 12]]) {
      const loc = gl.getAttribLocation(this.flat.id, name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 28, offset);
    }
    this.textures = new Map();
  }

  program(vs, fs) {
    const gl = this.gl;
    const id = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      gl.attachShader(id, sh);
    }
    gl.linkProgram(id);
    if (!gl.getProgramParameter(id, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(id));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(id, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(id, i);
      u[name] = gl.getUniformLocation(id, name);
    }
    return { id, u };
  }

  textTexture(text, style) {
    const key = `${style}|${text}`;
    let entry = this.textures.get(key);
    if (entry) return entry;
    const gl = this.gl;
    if (this.textures.size > 400) {
      for (const t of this.textures.values()) gl.deleteTexture(t.texture);
      this.textures.clear();
    }
    const { color, background } = STYLES[style];
    const size = 96;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const font = `700 ${background ? 66 : 84}px system-ui, sans-serif`;
    ctx.font = font;
    canvas.width = Math.ceil(ctx.measureText(text).width) + (background ? 56 : 8);
    canvas.height = size;
    ctx.font = font;
    if (background) {
      ctx.fillStyle = background;
      ctx.beginPath();
      ctx.roundRect(0, 0, canvas.width, size, 40);
      ctx.fill();
    }
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, size / 2 + 4);
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    entry = { texture, aspect: canvas.width / size };
    this.textures.set(key, entry);
    return entry;
  }

  begin() {
    const gl = this.gl;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE0);
  }

  triangles(vertices, viewProj) {
    const gl = this.gl;
    gl.useProgram(this.flat.id);
    gl.uniformMatrix4fv(this.flat.u.m, false, viewProj);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 7);
  }

  ruler(geometry, viewProj) {
    this.triangles(geometry.vertices, viewProj);
    const gl = this.gl;
    for (const l of geometry.labels) {
      const { texture, aspect } = this.textTexture(l.text, l.style);
      gl.useProgram(this.text.id);
      gl.bindVertexArray(this.emptyVao);
      gl.uniformMatrix4fv(this.text.u.m, false, viewProj);
      gl.uniform3fv(this.text.u.center, l.center);
      gl.uniform3fv(this.text.u.right, mul(l.right, l.height * aspect));
      gl.uniform3fv(this.text.u.up, mul(l.up, l.height));
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  /** Thin line across the end of the ruler, like a caliper jaw, to lay along the object's side. */
  guide(p, across, cam) {
    const d = Math.hypot(...p.map((v, i) => v - cam.position[i]));
    const reach = mul(across, 0.16 * d);
    const side = mul(norm(cross(across, p.map((v, i) => cam.position[i] - v))), 0.0012 * d);
    const q = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([i, j]) => add(p, add(mul(reach, i), mul(side, j))));
    const out = [];
    for (const k of [0, 1, 2, 0, 2, 3]) out.push(...q[k], 1, 0.2, 0.2, 1);
    this.triangles(new Float32Array(out), cam.viewProj);
  }

  /** Fills the view with the camera image. */
  camera(texture) {
    const gl = this.gl;
    gl.useProgram(this.cam.id);
    gl.bindVertexArray(this.emptyVao);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(this.cam.u.flip, this.flip);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** A small grey copy of the camera image, row by row from the top, for matching details between pictures. */
  grey(texture, width, height) {
    const gl = this.gl;
    // Drawn at double size and halved, which averages neighbouring pixels.
    this.small ??= [2, 1].map((k) => {
      const fb = gl.createFramebuffer(), rb = gl.createRenderbuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, width * k, height * k);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
      return fb;
    });
    const [big, small] = this.small;
    gl.bindFramebuffer(gl.FRAMEBUFFER, big);
    gl.viewport(0, 0, width * 2, height * 2);
    this.begin();
    this.camera(texture);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, small);
    gl.blitFramebuffer(0, 0, width * 2, height * 2, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, small);
    const px = this.pixels ??= new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const out = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) for (let x = 0, i = y * width * 4, o = (height - 1 - y) * width; x < width; x++, i += 4) {
      out[o + x] = (px[i] * 77 + px[i + 1] * 150 + px[i + 2] * 29) >> 8;
    }
    return out;
  }

  /** Runs `draw` into an antialiased offscreen image and returns it as a canvas. */
  capture(width, height, draw) {
    const gl = this.gl;
    const msaa = gl.createFramebuffer(), rb = gl.createRenderbuffer();
    const out = gl.createFramebuffer(), rb2 = gl.createRenderbuffer();
    const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    for (const [fb, r, n] of [[msaa, rb, samples], [out, rb2, 0]]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.bindRenderbuffer(gl.RENDERBUFFER, r);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.RGBA8, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, r);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, msaa);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.begin();
    draw();
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msaa);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, out);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, out);
    const pixels = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    for (const f of [msaa, out]) gl.deleteFramebuffer(f);
    for (const r of [rb, rb2]) gl.deleteRenderbuffer(r);
    const image = new ImageData(width, height);
    const row = width * 4;
    for (let y = 0; y < height; y++) image.data.set(pixels.subarray(y * row, (y + 1) * row), (height - 1 - y) * row);
    for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').putImageData(image, 0, 0);
    return canvas;
  }
}
