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
// Draws the camera image over a rectangle given in NDC; `loupe` makes it a round magnifier.
const CAM_VS = `#version 300 es
uniform vec4 rect; out vec2 q;
void main(){ q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; gl_Position = vec4(rect.xy + q * rect.zw, 0., 1.); }`;
const CAM_FS = `#version 300 es
precision highp float; uniform sampler2D t; uniform vec4 src; uniform float angle; uniform bool loupe, flip; in vec2 q; out vec4 o;
void main(){
  vec2 uv = (src.xy + q * src.zw) * .5 + .5; if (flip) uv.y = 1. - uv.y;
  o = vec4(texture(t, uv).rgb, 1.);
  if (loupe) {
    float r = length(q); if (r > 1.) discard;
    vec2 g = vec2(cos(angle) * q.x + sin(angle) * q.y, cos(angle) * q.y - sin(angle) * q.x);
    // Long line: the guide to lay along the object's side. Short line: the ruler's edge.
    bool line = abs(g.y) < .014 && abs(g.x) > .05 || abs(g.x) < .014 && abs(g.y) > .05 && abs(g.y) < .3;
    if (r > .96) o = vec4(1.);
    else if (line) o = vec4(1., .2, .2, 1.);
  }
}`;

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

  /** Ring lying on the surface being aimed at. */
  marker(p, normal, radius, viewProj, color) {
    const u = norm(cross(normal, Math.abs(normal[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const v = cross(normal, u);
    const at = (t, r) => add(p, add(mul(u, Math.cos(t) * r), mul(v, Math.sin(t) * r)));
    const out = [];
    for (let i = 0; i < 32; i++) {
      const t = (i / 32) * 2 * Math.PI, s = ((i + 1) / 32) * 2 * Math.PI;
      const q = [at(t, radius), at(t, radius * 0.8), at(s, radius * 0.8), at(s, radius)];
      for (const k of [0, 1, 2, 0, 2, 3]) out.push(...q[k], ...color);
    }
    this.triangles(new Float32Array(out), viewProj);
  }

  /** Thin line across the end of the ruler, like a caliper jaw. */
  guide(p, across, cam) {
    const d = Math.hypot(...p.map((v, i) => v - cam.position[i]));
    const reach = mul(across, 0.16 * d);
    const side = mul(norm(cross(across, p.map((v, i) => cam.position[i] - v))), 0.0012 * d);
    const q = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([i, j]) => add(p, add(mul(reach, i), mul(side, j))));
    const out = [];
    for (const k of [0, 1, 2, 0, 2, 3]) out.push(...q[k], 1, 0.2, 0.2, 1);
    this.triangles(new Float32Array(out), cam.viewProj);
  }

  camera(texture, { rect = [0, 0, 1, 1], src = [0, 0, 1, 1], loupe = false, angle = 0 } = {}) {
    const gl = this.gl;
    gl.useProgram(this.cam.id);
    gl.bindVertexArray(this.emptyVao);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform4fv(this.cam.u.rect, rect);
    gl.uniform4fv(this.cam.u.src, src);
    gl.uniform1f(this.cam.u.angle, angle);
    gl.uniform1i(this.cam.u.loupe, loupe);
    gl.uniform1i(this.cam.u.flip, this.flip);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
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
