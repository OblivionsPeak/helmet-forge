// Minimal WebGL2 renderer: one textured helmet, clearcoat-ish lighting, and a
// glass pass for the eye port. No libraries.

const VS = `#version 300 es
in vec3 aPos;
in vec3 aNrm;
in vec2 aUV;
uniform mat4 uMVP;
uniform mat4 uModel;
out vec3 vN;
out vec3 vP;
out vec2 vUV;
void main() {
  vUV = aUV;
  vN = mat3(uModel) * aNrm;
  vP = (uModel * vec4(aPos, 1.0)).xyz;
  gl_Position = uMVP * vec4(aPos, 1.0);
}`;

const FS = `#version 300 es
precision highp float;
in vec3 vN;
in vec3 vP;
in vec2 vUV;
uniform sampler2D uTex;
uniform sampler2D uApMask;
uniform vec3 uEye;
uniform float uGloss;
uniform float uVisorTint;
out vec4 frag;

vec3 envColour(vec3 r) {
  // Cheap studio environment: bright overhead softbox, cool floor, warm rim.
  float up = r.y * 0.5 + 0.5;
  vec3 sky = mix(vec3(0.05, 0.06, 0.08), vec3(0.85, 0.88, 0.95), pow(up, 1.6));
  float band = smoothstep(0.55, 0.95, r.y) * 1.4;
  vec3 warm = vec3(1.0, 0.72, 0.42) * pow(max(0.0, -r.x * 0.6 + r.z * 0.4), 3.0) * 0.5;
  return sky + band + warm;
}

void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(uEye - vP);
  if (dot(N, V) < 0.0) N = -N;
  vec3 base = texture(uTex, vUV).rgb;
  float isGlass = texture(uApMask, vUV).r;

  vec3 L1 = normalize(vec3(-0.45, 0.85, 0.55));
  vec3 L2 = normalize(vec3(0.75, 0.15, 0.35));
  vec3 R = reflect(-V, N);

  float d1 = max(0.0, dot(N, L1));
  float d2 = max(0.0, dot(N, L2)) * 0.45;
  float amb = 0.25 + 0.30 * (N.y * 0.5 + 0.5);

  vec3 diffuse = base * (amb + d1 * 0.85 + d2 * vec3(0.9, 0.95, 1.1));

  float shine = mix(48.0, 220.0, uGloss);
  float s1 = pow(max(0.0, dot(N, normalize(L1 + V))), shine);
  float s2 = pow(max(0.0, dot(N, normalize(L2 + V))), shine * 0.6) * 0.5;
  float fres = pow(1.0 - max(0.0, dot(N, V)), 4.0);

  vec3 col = diffuse
           + vec3(s1 + s2) * (0.35 + 0.65 * uGloss)
           + envColour(R) * (0.06 + 0.16 * uGloss)
           + fres * 0.28;

  if (isGlass > 0.5) {
    // Eye port: dark, very glossy, strong fresnel and a visible reflection.
    vec3 glass = base * 0.35 + envColour(R) * (0.35 + uVisorTint * 0.55);
    float gs = pow(max(0.0, dot(N, normalize(L1 + V))), 400.0);
    col = glass + vec3(gs) * 1.2 + fres * 0.5;
  }

  col = col / (col + vec3(0.85));            // filmic-ish rolloff
  col = pow(col, vec3(1.0 / 2.2));
  frag = vec4(col, 1.0);
}`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}

export class HelmetView {
  constructor(canvas, mesh) {
    const gl = canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true, alpha: true });
    if (!gl) throw new Error('WebGL2 unavailable');
    this.gl = gl; this.canvas = canvas; this.mesh = mesh;

    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    this.prog = p;

    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this._attr('aPos', mesh.pos, 3);
    this._attr('aNrm', mesh.nrm, 3);
    this._attr('aUV', mesh.uv, 2);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);

    this.tex = this._tex();
    this.apTex = this._tex();

    this.yaw = 0.55; this.pitch = 0.12; this.dist = 3.15;
    this.gloss = 0.72; this.visorTint = 0.5;

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
  }

  _attr(name, data, size) {
    const gl = this.gl;
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(this.prog, name);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  }

  _tex() {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return t;
  }

  upload(source, which) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, which === 'ap' ? this.apTex : this.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  resize() {
    const c = this.canvas;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  }

  draw() {
    const gl = this.gl;
    this.resize();
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);

    const aspect = this.canvas.width / Math.max(1, this.canvas.height);
    const proj = perspective(38 * Math.PI / 180, aspect, 0.1, 40);
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const eye = [this.dist * cp * sy, this.dist * sp + 0.05, this.dist * cp * cy];
    const view = lookAt(eye, [0, -0.02, 0], [0, 1, 0]);
    const model = identity();
    const mvp = mul(proj, mul(view, model));

    gl.uniformMatrix4fv(gl.getUniformLocation(this.prog, 'uMVP'), false, mvp);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.prog, 'uModel'), false, model);
    gl.uniform3fv(gl.getUniformLocation(this.prog, 'uEye'), eye);
    gl.uniform1f(gl.getUniformLocation(this.prog, 'uGloss'), this.gloss);
    gl.uniform1f(gl.getUniformLocation(this.prog, 'uVisorTint'), this.visorTint);

    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(gl.getUniformLocation(this.prog, 'uTex'), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.apTex);
    gl.uniform1i(gl.getUniformLocation(this.prog, 'uApMask'), 1);

    gl.drawElements(gl.TRIANGLES, this.mesh.count, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
  }
}

/* --- tiny mat4 helpers (column-major) --- */
function identity() { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; }

function perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2), m = new Float32Array(16);
  m[0] = f / aspect; m[5] = f; m[11] = -1;
  m[10] = (far + near) / (near - far);
  m[14] = 2 * far * near / (near - far);
  return m;
}

function lookAt(eye, target, up) {
  const z = norm(sub(eye, target));
  const x = norm(cross(up, z));
  const y = cross(z, x);
  const m = new Float32Array(16);
  m[0] = x[0]; m[1] = y[0]; m[2] = z[0];
  m[4] = x[1]; m[5] = y[1]; m[6] = z[1];
  m[8] = x[2]; m[9] = y[2]; m[10] = z[2];
  m[12] = -dot(x, eye); m[13] = -dot(y, eye); m[14] = -dot(z, eye);
  m[15] = 1;
  return m;
}

function mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}
function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function norm(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
