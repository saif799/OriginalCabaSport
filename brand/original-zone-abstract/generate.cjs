// ORIGINAL ZONE — abstract mark studies (no letters), paired with the live Archivo wordmark.
// Every mark is one flat shape on a 100-unit square, built with evenodd holes,
// so it works in one colour on any ground.
// Run: node brand/original-zone-abstract/generate.cjs
const fs = require("fs");
const path = require("path");
const sharp = require("C:/Users/saif/Desktop/ocs/inventory-system-ocs/node_modules/sharp");

const OUT = __dirname;
const INK = "#121212", PAPER = "#f4f3f0", STONE = "#e7e5e1", MUTE = "#66645f";
const f = (n) => +(+n).toFixed(3);

// ---------- wordmark (live Archivo 800 outlines) ----------
const live = fs.readFileSync(path.join(OUT, "../original-zone-live/logo-ink.svg"), "utf8");
const [zonePath, originalPath] = [...live.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1]);
const CAP_TOP = 156.55, CAP = 844 - CAP_TOP;
const zoneDx = 3720.86 + 0.36 * CAP - 4079.6, WORD_W = 6149.06 + zoneDx - 34.6;
const wordmark = (fill) =>
  `<g fill="${fill}" transform="translate(-34.6 ${-CAP_TOP})"><path d="${originalPath}"/>` +
  `<path transform="translate(${f(zoneDx)} -20)" d="${zonePath}"/></g>`;

// ---------- path helpers ----------
const rect = (x, y, w, h) => `M${f(x)} ${f(y)}h${f(w)}v${f(h)}h${f(-w)}Z`;
const circle = (cx, cy, r) => `M${f(cx - r)} ${f(cy)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
const arcBand = (cx, cy, r0, r1, a0, a1) => {
  // annular sector between radii r0<r1, angles a0->a1 (degrees, SVG y-down)
  const p = (r, a) => [cx + r * Math.cos((a * Math.PI) / 180), cy + r * Math.sin((a * Math.PI) / 180)];
  const large = Math.abs(a1 - a0) > 180 ? 1 : 0;
  const [x0, y0] = p(r1, a0), [x1, y1] = p(r1, a1), [x2, y2] = p(r0, a1), [x3, y3] = p(r0, a0);
  return `M${f(x0)} ${f(y0)}A${f(r1)} ${f(r1)} 0 ${large} 1 ${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}A${f(r0)} ${f(r0)} 0 ${large} 0 ${f(x3)} ${f(y3)}Z`;
};

// ---------- the marks ----------
// each: { key, name, note, w, h, d }  (d is drawn with fill-rule evenodd)
const marks = [];

// 1 THREE-POINT — a square of half-court with the three-point line cut through it,
// swung from the hoop at the middle of the baseline.
{
  const S = 100, t = 10, r = 36;
  marks.push({
    key: "three-point", name: "1  THREE-POINT", note: "a square of half-court, the three-point line swung from the hoop",
    w: S, h: S,
    d: rect(0, 0, S, S) + arcBand(S / 2, S, r - t / 2, r + t / 2, 180, 360),
  });
}

// 2 COURT TICKET — the whole court, top-down: a rectangle with both
// free-throw circles bitten out of its ends. Also reads as a ticket stub.
{
  const W = 64, H = 100, r = 18;
  const d =
    `M0 0H${f(W / 2 - r)}A${r} ${r} 0 0 0 ${f(W / 2 + r)} 0H${W}V${H}H${f(W / 2 + r)}A${r} ${r} 0 0 0 ${f(W / 2 - r)} ${H}H0Z`;
  marks.push({ key: "court-ticket", name: "2  COURT TICKET", note: "the full court from above: both free-throw circles bitten out", w: W, h: H, d });
}

// 3 MIDCOURT — the centre of the court: a square split by the half-court
// line with the centre circle cut through both halves.
{
  const S = 100, g = 8, r = 24;
  const d = rect(0, 0, S / 2 - g / 2, S) + rect(S / 2 + g / 2, 0, S / 2 - g / 2, S) + circle(S / 2, S / 2, r);
  // the circle overlaps the gap; draw halves minus circle by evenodd per half
  const half = (x0) => rect(x0, 0, S / 2 - g / 2, S);
  marks.push({
    key: "midcourt", name: "3  MIDCOURT", note: "half-court line and centre circle, nothing else",
    w: S, h: S, d, clipHalves: true, parts: [half(0), half(S / 2 + g / 2)], hole: circle(S / 2, S / 2, r),
  });
}

// 4 HARDWOOD — four boards with staggered joints. Also reads as a barcode:
// the floor and the proof of authenticity in one.
{
  const S = 100, n = 4, g = 6, bw = (S - g * (n - 1)) / n, seams = [64, 26, 78, 42], sg = 6;
  let d = "";
  for (let i = 0; i < n; i++) {
    const x = i * (bw + g), s = seams[i];
    d += rect(x, 0, bw, s - sg / 2) + rect(x, s + sg / 2, bw, S - s - sg / 2);
  }
  marks.push({ key: "hardwood", name: "4  HARDWOOD", note: "four boards, staggered joints; reads as a barcode too", w: S, h: S, d });
}

// 5 TWO HALVES — the centre circle split at half-court, top half a step ahead.
{
  const D = 100, r = D / 2, g = 9, step = 12;
  const top = `M${step} ${f(r - g / 2)}A${r} ${r} 0 0 1 ${f(D + step)} ${f(r - g / 2)}Z`;
  const bot = `M0 ${f(r + g / 2)}A${r} ${r} 0 0 0 ${D} ${f(r + g / 2)}Z`;
  marks.push({ key: "two-halves", name: "5  TWO HALVES", note: "the centre circle split at half-court, top half a step ahead", w: D + step, h: D, d: top + bot });
}

// ---------- drawing ----------
let uid = 0;
function drawMark(m, fill, ground) {
  if (m.draw) return m.draw(fill, ground);
  if (m.clipHalves) {
    return m.parts.map((p) => { const id = `h${++uid}`; return `<defs><clipPath id="${id}"><path d="${p}"/></clipPath></defs><path clip-path="url(#${id})" fill="${fill}" fill-rule="evenodd" d="${p}${m.hole}"/>`; }).join("");
  }
  return `<path fill="${fill}" fill-rule="evenodd" d="${m.d}"/>`;
}
const svgDoc = (vb, inner, bg) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.map(f).join(" ")}" width="${f(vb[2])}" height="${f(vb[3])}">` +
  (bg ? `<rect x="${f(vb[0])}" y="${f(vb[1])}" width="${f(vb[2])}" height="${f(vb[3])}" fill="${bg}"/>` : "") + inner + `</svg>`;
const place = (inner, x, y, s) => `<g transform="translate(${f(x)} ${f(y)}) scale(${+s.toFixed(5)})">${inner}</g>`;
function fit(m, fill, ground, x, y, bw, bh) {
  const s = Math.min(bw / m.w, bh / m.h);
  return place(drawMark(m, fill, ground), x + (bw - m.w * s) / 2, y + (bh - m.h * s) / 2, s);
}
function lockup(m, fill, ground) {
  const mh = 1.35 * CAP, s = mh / m.h, mw = m.w * s, gap = 0.42 * CAP;
  return { w: mw + gap + WORD_W, h: mh, inner: place(drawMark(m, fill, ground), 0, 0, s) + `<g transform="translate(${f(mw + gap)} ${f((mh - CAP) / 2)})">${wordmark(fill)}</g>` };
}

fs.mkdirSync(path.join(OUT, "svg"), { recursive: true });
for (const m of marks) {
  for (const [tone, fill, ground] of [["ink", INK, PAPER], ["paper", PAPER, INK]]) {
    fs.writeFileSync(path.join(OUT, "svg", `${m.key}-${tone}.svg`), svgDoc([0, 0, m.w, m.h], drawMark(m, fill, ground)));
    const L = lockup(m, fill, ground);
    fs.writeFileSync(path.join(OUT, "svg", `${m.key}-lockup-${tone}.svg`), svgDoc([0, 0, L.w, L.h], L.inner));
  }
}

// ---------- board: 3 x 2 tiles ----------
const COLS = 3, TW = 540, TH = 640, BW = COLS * TW;
const text = (x, y, t, o = {}) =>
  `<text x="${x}" y="${y}" font-family="Segoe UI, Arial" font-size="${o.size || 13}" font-weight="${o.weight || 400}" letter-spacing="${o.ls ?? 1.5}" fill="${o.fill || MUTE}">${t}</text>`;
const parts = [];
marks.forEach((m, i) => {
  const cx = (i % COLS) * TW, cy = Math.floor(i / COLS) * TH;
  const ground = (i + Math.floor(i / COLS)) % 2 ? STONE : PAPER;
  parts.push(`<rect x="${cx}" y="${cy}" width="${TW}" height="${TH}" fill="${ground}"/>`);
  parts.push(text(cx + 32, cy + 42, m.name, { fill: INK, weight: 700, size: 14, ls: 2.5 }));
  parts.push(text(cx + 32, cy + 62, m.note, { ls: 0.3 }));
  parts.push(fit(m, INK, ground, cx + (TW - 200) / 2, cy + 96, 200, 200));
  const L = lockup(m, INK, ground), lw = TW - 120, ls = lw / L.w;
  parts.push(place(L.inner, cx + 60, cy + 350, ls));
  // small sizes + avatars
  let x = cx + 32; const by = cy + 470;
  for (const px of [48, 32, 16]) {
    parts.push(fit(m, INK, ground, x, by - px / 2, px, px));
    x += px + 22;
  }
  for (const D of [80, 40]) {
    parts.push(`<circle cx="${x + D / 2}" cy="${by}" r="${D / 2}" fill="${INK}"/>`);
    parts.push(fit(m, PAPER, INK, x + D * 0.25, by - D * 0.25, D * 0.5, D * 0.5));
    x += D + 22;
  }
  parts.push(`<rect x="${cx + 32}" y="${cy + 540}" width="${TW - 64}" height="72" fill="${INK}"/>`);
  const Lr = lockup(m, PAPER, INK), lw2 = 300, ls2 = lw2 / Lr.w;
  parts.push(place(Lr.inner, cx + (TW - lw2) / 2, cy + 576 - (Lr.h * ls2) / 2, ls2));
});
const H = Math.ceil(marks.length / COLS) * TH;
const board = svgDoc([0, 0, BW, H], parts.join(""), PAPER);
fs.writeFileSync(path.join(OUT, "board.svg"), board);
sharp(Buffer.from(board)).png().toFile(path.join(OUT, "board.png")).then(() => console.log("ok", marks.length, BW, H));
