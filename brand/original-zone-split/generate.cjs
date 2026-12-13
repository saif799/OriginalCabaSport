// ORIGINAL ZONE — single-letter monogram studies, all cut from the wordmark's
// own Archivo 800 outlines (brand/original-zone-live). Four concepts:
//   1 Block Z      the live ZONE block, reduced to its Z
//   2 Half-court O the O cut in two at mid-height: the half-court line
//   3 Half-court Z the same cut through the Z's diagonal
//   4 Crossover O  the half-court O with its top half stepped right
// Run: node brand/original-zone-split/generate.cjs
const fs = require("fs");
const path = require("path");
const sharp = require("C:/Users/saif/Desktop/ocs/inventory-system-ocs/node_modules/sharp");

const OUT = __dirname;
const INK = "#121212", PAPER = "#f4f3f0", STONE = "#e7e5e1", MUTE = "#66645f";
const f = (n) => +(+n).toFixed(2);

// ---------- glyphs from the live wordmark ----------
const live = fs.readFileSync(path.join(OUT, "../original-zone-live/logo-ink.svg"), "utf8");
const [zonePath, originalPath] = [...live.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1]);
const sub = (d) => d.split(/ (?=M)/);
const CAP_TOP = 156.55, BASE = 844, CAP = BASE - CAP_TOP; // 687.45
// glyph box: x from 0, y 0 = cap top, y CAP = baseline
const O = { w: 530, d: sub(originalPath)[0], dx: -34.6, dy: -CAP_TOP };
const Zg = { w: 468.2, d: sub(zonePath)[0], dx: -4079.62, dy: -(CAP_TOP + 20) };
const glyph = (g, fill) => `<path fill="${fill}" transform="translate(${g.dx} ${g.dy})" d="${g.d}"/>`;

// wordmark, plain (no block), as in the previous round
const ORIG_X1 = 3720.86, ZONE_X0 = 4079.6, ZONE_X1 = 6149.06, SPACE = 0.36 * CAP;
const zoneDx = ORIG_X1 + SPACE - ZONE_X0;
const WORD_W = ZONE_X1 + zoneDx - 34.6;
const wordmark = (fill) =>
  `<g fill="${fill}" transform="translate(-34.6 ${-CAP_TOP})"><path d="${originalPath}"/>` +
  `<path transform="translate(${f(zoneDx)} -20)" d="${zonePath}"/></g>`;

// ---------- the half-court cut ----------
const GAP = 0.075 * CAP;                 // the line's width
const MID = CAP / 2;
let uid = 0;
function halves(g, fill, step = 0) {
  const a = `c${++uid}`, b = `c${++uid}`;
  return (
    `<defs><clipPath id="${a}"><rect x="-1000" y="-1000" width="3000" height="${f(1000 + MID - GAP / 2)}"/></clipPath>` +
    `<clipPath id="${b}"><rect x="-1000" y="${f(MID + GAP / 2)}" width="3000" height="2000"/></clipPath></defs>` +
    `<g transform="translate(${f(step)} 0)"><g clip-path="url(#${a})">${glyph(g, fill)}</g></g>` +
    `<g clip-path="url(#${b})">${glyph(g, fill)}</g>`
  );
}

// ---------- concepts: each returns { w, h, svg(fill, ground) } in glyph units ----------
const BLOCK_PAD = 166; // the live ZONE block's padding
const concepts = [
  {
    key: "block-z",
    name: "1  BLOCK Z",
    note: "The live ZONE block, reduced to its Z. Continuity: the logo people already see, distilled.",
    w: CAP + 2 * BLOCK_PAD, h: CAP + 2 * BLOCK_PAD, block: true,
    draw(fill, ground) {
      const s = this.w;
      return `<rect width="${s}" height="${s}" fill="${fill}"/>` +
        `<g transform="translate(${f((s - Zg.w) / 2)} ${BLOCK_PAD})">${glyph(Zg, ground)}</g>`;
    },
  },
  {
    key: "halfcourt-o",
    name: "2  HALF-COURT O",
    note: "The O cut in two at mid-height: the half-court line. Two halves, one Original.",
    w: O.w, h: CAP,
    draw(fill) { return halves(O, fill); },
  },
  {
    key: "halfcourt-z",
    name: "3  HALF-COURT Z",
    note: "The same line through the Z: the diagonal breaks, the bars hold.",
    w: Zg.w, h: CAP,
    draw(fill) { return halves(Zg, fill); },
  },
  {
    key: "crossover-o",
    name: "4  CROSSOVER O",
    note: "The half-court O with the top half stepped right, a crossover in one move.",
    w: O.w + 0.16 * O.w, h: CAP,
    draw(fill) { return halves(O, fill, 0.16 * O.w); },
  },
];

const svgDoc = (vb, inner, bg) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.map(f).join(" ")}" width="${f(vb[2])}" height="${f(vb[3])}">` +
  (bg ? `<rect x="${f(vb[0])}" y="${f(vb[1])}" width="${f(vb[2])}" height="${f(vb[3])}" fill="${bg}"/>` : "") +
  inner + `</svg>`;
const place = (inner, x, y, s) => `<g transform="translate(${f(x)} ${f(y)}) scale(${+s.toFixed(5)})">${inner}</g>`;

function lockup(c, fill, ground) {
  const mh = c.block ? 1.48 * CAP : 1.3 * CAP, s = mh / c.h, mw = c.w * s, gap = 0.42 * CAP;
  return {
    w: mw + gap + WORD_W, h: mh,
    inner: place(c.draw(fill, ground), 0, 0, s) + `<g transform="translate(${f(mw + gap)} ${f((mh - CAP) / 2)})">${wordmark(fill)}</g>`,
  };
}
// avatar: block → the circle is the container; letters sit in an ink disc
function avatar(c, D) {
  const lh = 0.5 * D;
  const g = c.block ? Zg : c.key === "halfcourt-z" ? Zg : O;
  const inner = c.block ? glyph(Zg, PAPER) : c.draw(PAPER);
  const w = c.block ? Zg.w : c.w, s = lh / CAP;
  return `<circle cx="${D / 2}" cy="${D / 2}" r="${D / 2}" fill="${INK}"/>` + place(inner, (D - w * s) / 2, (D - lh) / 2, s);
}

// ---------- files ----------
fs.mkdirSync(path.join(OUT, "svg"), { recursive: true });
for (const c of concepts) {
  for (const [tone, fill, ground] of [["ink", INK, PAPER], ["paper", PAPER, INK]]) {
    fs.writeFileSync(path.join(OUT, "svg", `${c.key}-${tone}.svg`), svgDoc([0, 0, c.w, c.h], c.draw(fill, ground)));
    const L = lockup(c, fill, ground);
    fs.writeFileSync(path.join(OUT, "svg", `${c.key}-lockup-${tone}.svg`), svgDoc([0, 0, L.w, L.h], L.inner));
  }
  fs.writeFileSync(path.join(OUT, "svg", `${c.key}-avatar.svg`), svgDoc([0, 0, 200, 200], avatar(c, 200)));
}

// ---------- comparison board ----------
const BW = 1600, ROW = 470;
const text = (x, y, t, o = {}) =>
  `<text x="${x}" y="${y}" font-family="Segoe UI, Arial" font-size="${o.size || 15}" font-weight="${o.weight || 400}" letter-spacing="${o.ls ?? 2}" fill="${o.fill || MUTE}">${t}</text>`;
const parts = [];
let y = 0;
for (const [i, c] of concepts.entries()) {
  parts.push(`<rect y="${y}" width="${BW}" height="${ROW}" fill="${i % 2 ? STONE : PAPER}"/>`);
  const ground = i % 2 ? STONE : PAPER;
  parts.push(text(48, y + 52, c.name, { fill: INK, weight: 700, size: 16, ls: 3 }));
  parts.push(text(48, y + 78, c.note, { ls: 0.3, size: 15 }));
  // big mark
  const mh = 260, s = mh / c.h;
  parts.push(place(c.draw(INK, ground), 48 + (300 - c.w * s) / 2, y + 120, s));
  // lockup on ink + on ground
  const L = lockup(c, INK, ground), lw = 560, ls = lw / L.w;
  parts.push(place(L.inner, 420, y + 150, ls));
  parts.push(`<rect x="420" y="${y + 250}" width="${lw + 60}" height="140" fill="${INK}"/>`);
  const Lr = lockup(c, PAPER, INK), lw2 = 400, ls2 = lw2 / Lr.w;
  parts.push(place(Lr.inner, 420 + (lw + 60 - lw2) / 2, y + 320 - (Lr.h * ls2) / 2, ls2));
  // small sizes, true pixels
  let x = 1110;
  for (const px of [48, 32, 16]) {
    const sm = px / c.h;
    parts.push(place(c.draw(INK, ground), x, y + 170 - px / 2, sm));
    parts.push(text(x, y + 230, px + "", { size: 12 }));
    x += Math.max(c.w * sm, 16) + 34;
  }
  // avatars
  parts.push(place(avatar(c, 100), 1110, y + 270, 1));
  parts.push(place(avatar(c, 40), 1240, y + 300, 1));
  parts.push(text(1110, y + 400, "AVATAR 100 · 40", { size: 12 }));
  y += ROW;
}
const board = svgDoc([0, 0, BW, y], parts.join(""), PAPER);
fs.writeFileSync(path.join(OUT, "board.svg"), board);
sharp(Buffer.from(board)).png().toFile(path.join(OUT, "board.png")).then(() => console.log("ok", y));
