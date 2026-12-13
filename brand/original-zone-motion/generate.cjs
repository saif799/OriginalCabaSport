// ORIGINAL ZONE — single-letter monogram, effect studies.
// Still-motion and other one-colour effects on the wordmark's own Archivo O and Z
// (outlines from brand/original-zone-live). Everything is flat vector, one ink.
// Run: node brand/original-zone-motion/generate.cjs
const fs = require("fs");
const path = require("path");
const sharp = require("C:/Users/saif/Desktop/ocs/inventory-system-ocs/node_modules/sharp");

const OUT = __dirname;
const INK = "#121212", PAPER = "#f4f3f0", STONE = "#e7e5e1", MUTE = "#66645f";
const f = (n) => +(+n).toFixed(2);

// ---------- glyphs ----------
const live = fs.readFileSync(path.join(OUT, "../original-zone-live/logo-ink.svg"), "utf8");
const [zonePath, originalPath] = [...live.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1]);
const sub = (d) => d.split(/ (?=M)/);
const CAP_TOP = 156.55, CAP = 844 - CAP_TOP; // 687.45
const O = { w: 530, d: sub(originalPath)[0], dx: -34.6, dy: -CAP_TOP };
const Z = { w: 468.2, d: sub(zonePath)[0], dx: -4079.62, dy: -(CAP_TOP + 20) };
const glyph = (g, fill, extra = "") =>
  `<path fill="${fill}" ${extra} transform="translate(${g.dx} ${g.dy})" d="${g.d}"/>`;

let uid = 0;
const clipRect = (y0, y1) => {
  const id = `k${++uid}`;
  return [id, `<clipPath id="${id}"><rect x="-3000" y="${f(y0)}" width="7000" height="${f(y1 - y0)}"/></clipPath>`];
};
// horizontal bands with gaps: returns [{y0,y1}]
const bands = (n, gap, top = -20, bot = CAP + 20) => {
  const h = (bot - top - gap * (n - 1)) / n;
  return Array.from({ length: n }, (_, i) => ({ y0: top + i * (h + gap), y1: top + i * (h + gap) + h }));
};

// ---------- effects: draw(fill, ground) -> svg in glyph units; box = [x0, y0, x1, y1] ----------
const fx = [];

// A — Shear slices: five bands, each stepped right toward the top. Speed read as a stagger.
{
  const step = 0.055 * O.w, B = bands(5, 0.035 * CAP);
  fx.push({
    key: "shear-o", name: "A  SHEAR O", note: "five slices, stepped",
    box: [-2 * step, -12, O.w + 2 * step, CAP + 12],
    draw(fill) {
      return B.map((b, i) => {
        const [id, c] = clipRect(b.y0, b.y1);
        return `<defs>${c}</defs><g transform="translate(${f((2 - i) * step)} 0)"><g clip-path="url(#${id})">${glyph(O, fill)}</g></g>`;
      }).join("");
    },
  });
}

// B — Speed smear Z: the letter in bands; three bands drag a trail to the left.
{
  const B = bands(7, 0.03 * CAP, 0, CAP);
  const drag = [0, 0.55, 0, 0.9, 0.35, 0, 0]; // trail length, in letter widths
  fx.push({
    key: "smear-z", name: "B  SPEED SMEAR Z", note: "bands drag a trail left",
    box: [-0.9 * Z.w, 0, Z.w, CAP],
    draw(fill) {
      return B.map((b, i) => {
        const [id, c] = clipRect(b.y0, b.y1);
        const L = drag[i] * Z.w, n = L ? 40 : 0;
        let copies = "";
        for (let j = n; j >= 0; j--) copies += `<g transform="translate(${f(-(L * j) / (n || 1))} 0)">${glyph(Z, fill)}</g>`;
        return `<defs>${c}</defs><g clip-path="url(#${id})">${copies}</g>`;
      }).join("");
    },
  });
}

// C — Blur slats O: vertical slats, solid on the right, thinning to hairlines on the left.
{
  fx.push({
    key: "slats-o", name: "C  BLUR SLATS O", note: "solid right, slats thin out left",
    box: [0, -12, O.w, CAP + 12],
    draw(fill) {
      const id = `k${++uid}`, solid = 0.58 * O.w, N = 9, pitch = solid / N;
      let r = `<rect x="${f(solid)}" y="-50" width="${f(O.w)}" height="${f(CAP + 100)}"/>`;
      for (let k = 0; k < N; k++) {
        const w = pitch * (0.12 + 0.86 * (k / (N - 1)) ** 1.4); // thin at the far left
        r += `<rect x="${f(k * pitch + (pitch - w))}" y="-50" width="${f(w)}" height="${f(CAP + 100)}"/>`;
      }
      return `<defs><clipPath id="${id}">${r}</clipPath></defs><g clip-path="url(#${id})">${glyph(O, fill)}</g>`;
    },
  });
}

// D — Stack Z: three solid Zs stepped left, each cut off the one behind by a ground outline.
{
  const off = 0.16 * Z.w, sep = 0.045 * CAP;
  fx.push({
    key: "stack-z", name: "D  STACK Z", note: "three frames, stepped back",
    box: [-2 * off - sep, -sep, Z.w + sep, CAP + sep],
    draw(fill, ground) {
      const layer = (k) => `<g transform="translate(${f(-k * off)} 0)">${glyph(Z, fill, `stroke="${ground}" stroke-width="${f(sep * 2)}" paint-order="stroke" stroke-linejoin="miter"`)}</g>`;
      return layer(2) + layer(1) + layer(0);
    },
  });
}

// E — Extruded Z: hard block depth down-left, the face drawn as an outline.
{
  const depth = 0.16 * Z.w, sw = 0.03 * CAP;
  fx.push({
    key: "extrude-z", name: "E  EXTRUDED Z", note: "hard depth, open face",
    box: [-depth - sw, -sw, Z.w + sw, CAP + depth + sw],
    draw(fill, ground) {
      let back = "";
      for (let j = 40; j >= 1; j--) back += `<g transform="translate(${f(-(depth * j) / 40)} ${f((depth * j) / 40)})">${glyph(Z, fill)}</g>`;
      return back + glyph(Z, ground, `stroke="${fill}" stroke-width="${f(sw)}" stroke-linejoin="miter"`);
    },
  });
}

// F — Dribble O: three bands, the middle one pushed right.
{
  const d = 0.13 * O.w, B = bands(3, 0.05 * CAP);
  fx.push({
    key: "dribble-o", name: "F  DRIBBLE O", note: "middle third pushed right",
    box: [0, -12, O.w + d, CAP + 12],
    draw(fill) {
      return B.map((b, i) => {
        const [id, c] = clipRect(b.y0, b.y1);
        return `<defs>${c}</defs><g transform="translate(${i === 1 ? f(d) : 0} 0)"><g clip-path="url(#${id})">${glyph(O, fill)}</g></g>`;
      }).join("");
    },
  });
}

// G — Fast-break Z: leaned 12 degrees, cut at half-court, the top half a step ahead.
{
  const t = Math.tan((12 * Math.PI) / 180), lean = CAP * t, gap = 0.075 * CAP, step = 0.07 * Z.w;
  fx.push({
    key: "fastbreak-z", name: "G  FAST-BREAK Z", note: "leaned, cut, top half ahead",
    box: [0, 0, Z.w + lean + step, CAP],
    draw(fill) {
      const [a, ca] = clipRect(-50, CAP / 2 - gap / 2), [b, cb] = clipRect(CAP / 2 + gap / 2, CAP + 50);
      // skewX(-12) leans the top right once shifted by `lean`
      return `<defs>${ca}${cb}</defs><g transform="translate(${f(lean)} 0) skewX(-12)">` +
        `<g transform="translate(${f(step)} 0)"><g clip-path="url(#${a})">${glyph(Z, fill)}</g></g>` +
        `<g clip-path="url(#${b})">${glyph(Z, fill)}</g></g>`;
    },
  });
}

// H — Inline Z: a court line runs through the middle of every stroke (one-colour, no motion).
{
  const sw = 0.045 * CAP;
  fx.push({
    key: "inline-z", name: "H  INLINE Z", note: "a court line inside the stroke",
    box: [0, 0, Z.w, CAP],
    draw(fill, ground) {
      // inline = ink letter, then a ground stroke of the letter shrunk toward its centre line
      const id = `k${++uid}`;
      // the line sits where the outline, inset by half a bar, meets itself: clip to the letter,
      // paint ground out to (half + sw/2) from the edge, then ink back in to (half - sw/2)
      const half = 66.7;
      return `<defs><clipPath id="${id}"><path transform="translate(${Z.dx} ${Z.dy})" d="${Z.d}"/></clipPath></defs>` +
        glyph(Z, fill) +
        `<g clip-path="url(#${id})">` +
        glyph(Z, "none", `stroke="${ground}" stroke-width="${f(2 * (half + sw / 2))}" stroke-linejoin="miter"`) +
        glyph(Z, "none", `stroke="${fill}" stroke-width="${f(2 * (half - sw / 2))}" stroke-linejoin="miter"`) +
        `</g>`;
    },
  });
}

// ---------- output ----------
const svgDoc = (vb, inner, bg) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.map(f).join(" ")}" width="${f(vb[2])}" height="${f(vb[3])}">` +
  (bg ? `<rect x="${f(vb[0])}" y="${f(vb[1])}" width="${f(vb[2])}" height="${f(vb[3])}" fill="${bg}"/>` : "") + inner + `</svg>`;
// fit an effect into a box of size (bw, bh) at (x, y), centred
function fit(e, fill, ground, x, y, bw, bh) {
  const [x0, y0, x1, y1] = e.box, w = x1 - x0, h = y1 - y0, s = Math.min(bw / w, bh / h);
  return `<g transform="translate(${f(x + (bw - w * s) / 2 - x0 * s)} ${f(y + (bh - h * s) / 2 - y0 * s)}) scale(${+s.toFixed(5)})">${e.draw(fill, ground)}</g>`;
}

fs.mkdirSync(path.join(OUT, "svg"), { recursive: true });
for (const e of fx) {
  const [x0, y0, x1, y1] = e.box;
  fs.writeFileSync(path.join(OUT, "svg", `${e.key}-ink.svg`), svgDoc([x0, y0, x1 - x0, y1 - y0], e.draw(INK, PAPER)));
  fs.writeFileSync(path.join(OUT, "svg", `${e.key}-paper.svg`), svgDoc([x0, y0, x1 - x0, y1 - y0], e.draw(PAPER, INK)));
}

const COLS = 4, TW = 400, TH = 560, BW = COLS * TW;
const text = (x, y, t, o = {}) =>
  `<text x="${x}" y="${y}" font-family="Segoe UI, Arial" font-size="${o.size || 13}" font-weight="${o.weight || 400}" letter-spacing="${o.ls ?? 1.5}" fill="${o.fill || MUTE}">${t}</text>`;
const parts = [];
fx.forEach((e, i) => {
  const cx = (i % COLS) * TW, cy = Math.floor(i / COLS) * TH;
  const ground = (i + Math.floor(i / COLS)) % 2 ? STONE : PAPER;
  parts.push(`<rect x="${cx}" y="${cy}" width="${TW}" height="${TH}" fill="${ground}"/>`);
  parts.push(text(cx + 28, cy + 40, e.name, { fill: INK, weight: 700, size: 14, ls: 2.5 }));
  parts.push(text(cx + 28, cy + 60, e.note, { ls: 0.3 }));
  parts.push(fit(e, INK, ground, cx + 60, cy + 90, TW - 120, 250));
  // small: 48 / 32 / 16 true px, then avatars 72 / 36
  let x = cx + 28; const by = cy + 400;
  for (const px of [48, 32, 16]) {
    parts.push(fit(e, INK, ground, x, by - px / 2, px * 1.6, px));
    x += px * 1.6 + 14;
  }
  for (const D of [72, 36]) {
    parts.push(`<circle cx="${x + D / 2}" cy="${by}" r="${D / 2}" fill="${INK}"/>`);
    parts.push(fit(e, PAPER, INK, x + D * 0.2, by - D * 0.27, D * 0.6, D * 0.54));
    x += D + 14;
  }
  parts.push(`<rect x="${cx + 28}" y="${cy + 460}" width="${TW - 56}" height="72" fill="${INK}"/>`);
  parts.push(fit(e, PAPER, INK, cx + 28, cy + 472, TW - 56, 48));
});
const H = Math.ceil(fx.length / COLS) * TH;
const board = svgDoc([0, 0, BW, H], parts.join(""), PAPER);
fs.writeFileSync(path.join(OUT, "board.svg"), board);
sharp(Buffer.from(board)).png().toFile(path.join(OUT, "board.png")).then(() => console.log("ok", fx.length, BW, H));
