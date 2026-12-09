/**
 * REVIEW ONLY — the /zone-final airzone hero's background: one WebGL quad that
 * draws the current slide's gradient and, on a slide change, carries it into
 * the next one through one of three transitions (the look switch's "Hero
 * transition" row):
 *
 *   glitch  the prototype's "water + glitch", reworked so the damage lives on
 *           the reveal front only: thin slice tears, a fine RGB fringe and a
 *           light grain along the edge, the rest of the frame stays clean.
 *   liquid  a diagonal flood through a domain-warped flow field, with a soft
 *           band of light riding the front. No noise, no static.
 *   bloom   the new colour opens from behind the shoe as a ring with a
 *           wobbling rim that glows as it passes.
 *
 * Forked from components/storefront/hero-airzone/bgTransition.ts, which the
 * /hero-airzone prototype keeps using unchanged. Raw WebGL, no dependency; at
 * rest the canvas equals the CSS gradient the section paints underneath (the
 * no-WebGL fallback). The loop only runs while something is moving.
 */

export type Gradient = {
  /** CSS angle in degrees: 0 = to top, 90 = to right, 180 = to bottom. */
  angle: number;
  from: [number, number, number];
  to: [number, number, number];
};

export type TransitionMode = "glitch" | "liquid" | "bloom";
const MODE_ID: Record<TransitionMode, number> = { glitch: 0, liquid: 1, bloom: 2 };

export function gradientCss(g: Gradient): string {
  const [a, b, c] = g.from;
  const [d, e, f] = g.to;
  return `linear-gradient(${g.angle}deg, rgb(${a} ${b} ${c}) 0%, rgb(${d} ${e} ${f}) 100%)`;
}

const VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uP;    // transition progress, 0..1
uniform float uE;    // energy, 0..1: peaks mid-transition
uniform float uMode; // 0 glitch, 1 liquid, 2 bloom
uniform vec3 uA0; uniform vec3 uA1; uniform float uAa;  // outgoing gradient
uniform vec3 uB0; uniform vec3 uB1; uniform float uBa;  // incoming gradient

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.03 + 11.7;
    a *= 0.5;
  }
  return v;
}

vec3 grad(vec2 px, vec3 c0, vec3 c1, float ang) {
  vec2 d = vec2(sin(ang), cos(ang));
  float len = abs(uRes.x * sin(ang)) + abs(uRes.y * cos(ang));
  float t = dot(px - 0.5 * uRes, d) / len + 0.5;
  return mix(c0, c1, clamp(t, 0.0, 1.0));
}

// ── glitch ────────────────────────────────────────────────────────────────
vec3 glitch(vec2 px, vec2 uv, float asp, float t) {
  // Horizontal water streaks: the field the front follows.
  float n1 = fbm(vec2(uv.x * 0.85 * asp, uv.y * 9.0) + vec2(t * 0.22, t * 0.09));
  float n2 = fbm(vec2(uv.x * 0.7 * asp, uv.y * 3.5) - vec2(t * 0.14, 0.0));
  float nn = 0.62 * n1 + 0.38 * n2;
  float thr = mix(-0.25, 1.25, uP);
  // 1 on the reveal front, 0 a little way off it: every artefact is scaled by
  // this, so the settled parts of either gradient stay clean.
  float front = (1.0 - smoothstep(0.0, 0.2, abs(nn - thr))) * uE;

  // Slice tears: thin rows that shear sideways, re-rolled ~20x a second.
  float rows = 70.0;
  float row = floor(uv.y * rows);
  float tick = mod(floor(t * 20.0), 61.0);
  float tear = step(0.86, hash(vec2(row, tick))) * front;
  float sx = (hash(vec2(row, tick + 7.0)) - 0.5) * 0.17 * tear;

  vec2 warp = vec2((n1 - 0.5) * 0.12, (n2 - 0.5) * 0.03) * front;
  vec2 pw = px + vec2(warp.x + sx, warp.y) * uRes;
  vec3 A = grad(pw, uA0, uA1, uAa);
  vec3 B = grad(pw, uB0, uB1, uBa);

  // A fine RGB fringe where the colours meet.
  float fr = 0.03 * uE + 0.03 * tear;
  float kr = smoothstep(nn - 0.02, nn + 0.02, thr + fr);
  float kg = smoothstep(nn - 0.02, nn + 0.02, thr);
  float kb = smoothstep(nn - 0.02, nn + 0.02, thr - fr);
  vec3 col = vec3(mix(A.r, B.r, kr), mix(A.g, B.g, kg), mix(A.b, B.b, kb));

  // Grain: one-pixel, light, mostly on the front.
  float frame = mod(floor(t * 30.0), 97.0);
  float g = hash(floor(px) + frame * 13.0) - 0.5;
  col += g * (0.045 * uE + 0.18 * front);
  // Scanlines, barely there.
  col *= 1.0 - 0.05 * front * (0.5 + 0.5 * sin(px.y * 2.2));
  // The odd bright sliver on a torn row.
  col += vec3(0.16) * tear * step(0.55, hash(vec2(row, tick + 3.0)));
  return col;
}

// ── liquid ────────────────────────────────────────────────────────────────
vec3 liquid(vec2 px, vec2 uv, float asp, float t) {
  vec2 q = vec2(uv.x * asp, uv.y) * 1.6;
  vec2 o = vec2(fbm(q + vec2(0.0, t * 0.12)), fbm(q + vec2(5.2, 1.3) - t * 0.1));
  float r = fbm(q + 2.2 * o + vec2(1.7, 9.2));
  // A diagonal sweep (bottom-left to top-right) bent by the flow.
  float d = (uv.x * 0.62 + uv.y * 0.38) + (r - 0.5) * 0.55;
  float thr = mix(-0.3, 1.3, uP);
  float k = smoothstep(d - 0.06, d + 0.06, thr);
  float edge = exp(-pow((d - thr) / 0.07, 2.0)) * uE;

  // The flow drags the picture a little near the front.
  vec2 pw = px + (o - 0.5) * uRes * 0.09 * edge;
  vec3 A = grad(pw, uA0, uA1, uAa);
  vec3 B = grad(pw, uB0, uB1, uBa);
  vec3 col = mix(A, B, k);
  // A soft band of light riding the front.
  col += mix(B, vec3(1.0), 0.6) * 0.22 * edge;
  return col;
}

// ── bloom ─────────────────────────────────────────────────────────────────
vec3 bloom(vec2 px, vec2 uv, float asp, float t) {
  vec2 c = (uv - 0.5) * vec2(asp, 1.0);
  float dist = length(c);
  float ang = atan(c.y, c.x);
  // A rim that wobbles: low-frequency noise around the circle, drifting.
  float wob = fbm(vec2(cos(ang), sin(ang)) * 1.8 + t * 0.35) - 0.5;
  float maxR = length(vec2(asp, 1.0)) * 0.5 + 0.25;
  float rad = mix(-0.05, maxR, uP) + wob * 0.16 * (0.4 + uE);
  float k = 1.0 - smoothstep(rad - 0.015, rad + 0.015, dist);
  float rim = exp(-pow((dist - rad) / 0.035, 2.0)) * uE;

  // The old picture is pushed outward as the ring passes.
  vec2 pw = px + normalize(c + 1e-5) * uRes.y * 0.03 * rim;
  vec3 A = grad(pw, uA0, uA1, uAa);
  vec3 B = grad(px, uB0, uB1, uBa);
  vec3 col = mix(A, B, k);
  col += mix(B, vec3(1.0), 0.5) * 0.3 * rim;
  return col;
}

void main() {
  vec2 px = gl_FragCoord.xy;
  vec2 uv = px / uRes;
  float asp = uRes.x / uRes.y;
  vec3 col;
  if (uMode < 0.5) col = glitch(px, uv, asp, uTime);
  else if (uMode < 1.5) col = liquid(px, uv, asp, uTime);
  else col = bloom(px, uv, asp, uTime);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

const easeInOutCubic = (x: number) =>
  x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

/** Settle after the reveal finishes, while the last of the energy fades. */
const SETTLE_MS = 500;
const MAX_PIXELS = 2_400_000;

export class BgTransition {
  private gl: WebGLRenderingContext | null;
  private prog: WebGLProgram | null = null;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private raf = 0;
  private from: Gradient;
  private to: Gradient;
  private startedAt = 0;
  private duration = 1500;
  private mode: TransitionMode = "glitch";
  private running = false;
  private reduced: boolean;
  private lost = false;

  constructor(
    private canvas: HTMLCanvasElement,
    initial: Gradient,
  ) {
    this.from = this.to = initial;
    this.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.gl = canvas.getContext("webgl", { antialias: false, alpha: false });
    if (!this.gl) return;
    this.canvas.addEventListener("webglcontextlost", this.onLost);
    this.canvas.addEventListener("webglcontextrestored", this.onRestored);
    this.init();
  }

  get ok(): boolean {
    return !!this.gl && !!this.prog && !this.lost;
  }

  private onLost = (e: Event) => {
    e.preventDefault();
    this.lost = true;
    cancelAnimationFrame(this.raf);
  };
  private onRestored = () => {
    this.lost = false;
    this.init();
    this.draw(this.running ? this.progressNow() : null);
  };

  private compile(type: number, src: string): WebGLShader | null {
    const gl = this.gl!;
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.warn("hero shader:", gl.getShaderInfoLog(s));
      return null;
    }
    return s;
  }

  private init() {
    const gl = this.gl!;
    const vs = this.compile(gl.VERTEX_SHADER, VERT);
    const fs = this.compile(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return;
    const p = gl.createProgram();
    if (!p) return;
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return;
    gl.useProgram(p);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, "aPos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    for (const n of ["uRes", "uTime", "uP", "uE", "uMode", "uA0", "uA1", "uAa", "uB0", "uB1", "uBa"]) {
      this.u[n] = gl.getUniformLocation(p, n);
    }
    this.prog = p;
    this.resize();
  }

  resize() {
    if (!this.gl || !this.prog) return;
    const rect = this.canvas.getBoundingClientRect();
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    if (rect.width * rect.height * dpr * dpr > MAX_PIXELS) {
      dpr = Math.sqrt(MAX_PIXELS / (rect.width * rect.height));
    }
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
    if (!this.running) this.draw(null);
  }

  /** Begin carrying the picture into `to`. Called mid-flight, it snaps and restarts. */
  start(to: Gradient, durationMs: number, mode: TransitionMode) {
    if (!this.ok) return;
    this.from = this.to;
    this.to = to;
    this.mode = mode;
    if (this.reduced) {
      this.from = to;
      this.draw(null);
      return;
    }
    this.duration = durationMs;
    this.startedAt = performance.now();
    this.running = true;
    cancelAnimationFrame(this.raf);
    this.loop();
  }

  private progressNow(): { p: number; e: number } | null {
    const el = performance.now() - this.startedAt;
    if (el >= this.duration + SETTLE_MS) return null;
    const x = Math.min(1, el / this.duration);
    const p = easeInOutCubic(x);
    let e = Math.pow(Math.sin(Math.PI * x), 0.8);
    if (el > this.duration) e = 0;
    return { p, e: Math.max(0, e) };
  }

  private loop = () => {
    const s = this.progressNow();
    if (!s) {
      this.running = false;
      this.from = this.to;
      this.draw(null);
      return;
    }
    this.draw(s);
    this.raf = requestAnimationFrame(this.loop);
  };

  private draw(s: { p: number; e: number } | null) {
    const gl = this.gl;
    if (!gl || !this.prog || this.lost) return;
    const p = s ? s.p : 1;
    const e = s ? s.e : 0;
    const A = s ? this.from : this.to;
    const B = this.to;
    const u = this.u;
    gl.uniform2f(u.uRes, this.canvas.width, this.canvas.height);
    gl.uniform1f(u.uTime, (performance.now() % 100000) / 1000);
    gl.uniform1f(u.uP, p);
    gl.uniform1f(u.uE, e);
    gl.uniform1f(u.uMode, MODE_ID[this.mode]);
    const rgb = (c: [number, number, number]) => [c[0] / 255, c[1] / 255, c[2] / 255] as const;
    gl.uniform3f(u.uA0, ...rgb(A.from));
    gl.uniform3f(u.uA1, ...rgb(A.to));
    gl.uniform1f(u.uAa, (A.angle * Math.PI) / 180);
    gl.uniform3f(u.uB0, ...rgb(B.from));
    gl.uniform3f(u.uB1, ...rgb(B.to));
    gl.uniform1f(u.uBa, (B.angle * Math.PI) / 180);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.canvas.removeEventListener("webglcontextlost", this.onLost);
    this.canvas.removeEventListener("webglcontextrestored", this.onRestored);
  }
}
