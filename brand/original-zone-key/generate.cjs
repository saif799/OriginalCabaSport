// ORIGINAL ZONE — "The Key" identity.
// Monogram: the silhouette of a basketball key (free-throw circle on the lane),
// with an O (the free-throw circle) and a Z knocked out of it. Every wall and
// stroke is one width. Wordmark: the live Archivo 800 outlines, reused.
// Run: node brand/original-zone-key/generate.cjs
const fs = require("fs");
const path = require("path");
const sharp = require("C:/Users/saif/Desktop/ocs/inventory-system-ocs/node_modules/sharp");

const OUT = __dirname;
const INK = "#121212";
const PAPER = "#f4f3f0";

// ---------- monogram geometry (local units) ----------
// t = the one width: arch wall, free-throw line, Z strokes, side and base walls.
function keyMark(t = 16, ro = 24, zh = 56) {
  // ro: O counter radius, its diameter is the Z's width; zh: Z height (condensed, like the wordmark)
  const R = ro + t;              // arch radius = half the lane width
  const W = 2 * R;
  const cx = R, cy = R;
  const zx0 = t, zx1 = W - t;    // Z spans the inside of the lane
  const zy0 = cy + ro + t;       // one t below the O: the free-throw line
  const zy1 = zy0 + zh;
  const H = zy1 + t;

  // diagonal horizontal width so its perpendicular thickness equals t
  let d = t;
  for (let i = 0; i < 20; i++) {
    const dx = zx1 - zx0 - d, dy = zy1 - zy0 - 2 * t;
    d = (t * Math.hypot(dx, dy)) / dy;
  }
  const z = [
    [zx0, zy0], [zx1, zy0], [zx1, zy0 + t], [zx0 + d, zy1 - t],
    [zx1, zy1 - t], [zx1, zy1], [zx0, zy1], [zx0, zy1 - t],
    [zx1 - d, zy0 + t], [zx0, zy0 + t],
  ].map(([x, y]) => `${f(x)} ${f(y)}`).join(" L ");

  const body = `M 0 ${f(cy)} A ${f(R)} ${f(R)} 0 0 1 ${f(W)} ${f(cy)} L ${f(W)} ${f(H)} L 0 ${f(H)} Z`;
  const o = `M ${f(cx - ro)} ${f(cy)} A ${f(ro)} ${f(ro)} 0 1 0 ${f(cx + ro)} ${f(cy)} A ${f(ro)} ${f(ro)} 0 1 0 ${f(cx - ro)} ${f(cy)} Z`;
  // evenodd: the O and Z are holes, so the mark shows whatever is behind it
  return { W, H, d: `${body} ${o} M ${z} Z` };
}
const f = (n) => +n.toFixed(3);

// ---------- wordmark: live Archivo outlines ----------
const live = fs.readFileSync(path.join(OUT, "../original-zone-live/logo-ink.svg"), "utf8");
const [zonePath, originalPath] = [...live.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1]);
// ORIGINAL: x 34.6..3720.9, cap 156.6..844 (baseline 844). ZONE sits 20 lower and inside a block.
const CAP_TOP = 156.55, BASE = 844, CAP = BASE - CAP_TOP;
const WORD_X0 = 34.6, ORIG_X1 = 3720.86, ZONE_X0 = 4079.6, ZONE_X1 = 6149.06;
const SPACE = 0.36 * CAP;
const zoneDx = ORIG_X1 + SPACE - ZONE_X0;
const WORD_W = ZONE_X1 + zoneDx - WORD_X0;
const wordmark = (fill) =>
  `<g fill="${fill}" transform="translate(${-WORD_X0} ${-CAP_TOP})"><path d="${originalPath}"/>` +
  `<path transform="translate(${f(zoneDx)} -20)" d="${zonePath}"/></g>`;

// ---------- assemble ----------
const svg = (vb, inner, bg) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.join(" ")}" width="${vb[2]}" height="${vb[3]}">` +
  (bg ? `<rect x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}" fill="${bg}"/>` : "") +
  inner + `</svg>`;

const markG = (m, fill, x, y, s) =>
  `<path fill="${fill}" fill-rule="evenodd" transform="translate(${f(x)} ${f(y)}) scale(${f(s)})" d="${m.d}"/>`;

const M = keyMark(16, 24, 56);
const Msmall = keyMark(20, 20, 56); // small-size cut: heavier walls, opens counters at 16-24 px

// horizontal lockup: mark is 1.5 cap heights tall, wordmark centred on it
function horizontal(fill) {
  const mh = 1.6 * CAP, s = mh / M.H, mw = M.W * s, gap = 0.5 * CAP;
  const w = mw + gap + WORD_W, h = mh;
  const inner = markG(M, fill, 0, 0, s) +
    `<g transform="translate(${f(mw + gap)} ${f((mh - CAP) / 2)})">${wordmark(fill)}</g>`;
  return { w, h, inner };
}
// stacked: mark over the wordmark
function stacked(fill) {
  const mh = 3.2 * CAP, s = mh / M.H, mw = M.W * s, gap = 0.7 * CAP;
  const w = WORD_W, h = mh + gap + CAP;
  const inner = markG(M, fill, (w - mw) / 2, 0, s) +
    `<g transform="translate(0 ${f(mh + gap)})">${wordmark(fill)}</g>`;
  return { w, h, inner };
}

function write(name, { w, h, inner }, bg, pad = 0) {
  const vb = [-pad, -pad, f(w + 2 * pad), f(h + 2 * pad)];
  const s = svg(vb, inner, bg);
  fs.writeFileSync(path.join(OUT, "svg", name + ".svg"), s);
  return s;
}

fs.mkdirSync(path.join(OUT, "svg"), { recursive: true });
const markOnly = (m, fill) => ({ w: m.W, h: m.H, inner: markG(m, fill, 0, 0, 1) });
write("monogram-ink", markOnly(M, INK));
write("monogram-paper", markOnly(M, PAPER));
write("monogram-small-ink", markOnly(Msmall, INK));
write("monogram-small-paper", markOnly(Msmall, PAPER));
write("lockup-horizontal-ink", horizontal(INK));
write("lockup-horizontal-paper", horizontal(PAPER));
write("lockup-stacked-ink", stacked(INK));
write("lockup-stacked-paper", stacked(PAPER));
write("wordmark-ink", { w: WORD_W, h: CAP, inner: wordmark(INK) });
write("wordmark-paper", { w: WORD_W, h: CAP, inner: wordmark(PAPER) });
// avatar: small cut in a circle
{
  const D = 200, mh = 0.56 * D, s = mh / Msmall.H;
  const inner = `<circle cx="${D / 2}" cy="${D / 2}" r="${D / 2}" fill="${INK}"/>` +
    markG(Msmall, PAPER, (D - Msmall.W * s) / 2, (D - mh) / 2, s);
  write("avatar", { w: D, h: D, inner });
}

// ---------- presentation board ----------
const BW = 1600;
const parts = [];
let y = 0;
const label = (x, yy, t, fill = "#66645f") =>
  `<text x="${x}" y="${yy}" font-family="Segoe UI, Arial" font-size="15" letter-spacing="2" fill="${fill}">${t}</text>`;

// 1. primary: horizontal lockup centred on off-white, generous margin
{
  const L = horizontal(INK), wTarget = 1000, s = wTarget / L.w, h = 640;
  parts.push(`<rect y="${y}" width="${BW}" height="${h}" fill="${PAPER}"/>`);
  parts.push(`<g transform="translate(${(BW - wTarget) / 2} ${y + (h - L.h * s) / 2}) scale(${f(s)})">${L.inner}</g>`);
  parts.push(label(48, y + h - 36, "PRIMARY LOCKUP"));
  y += h;
}
// 2. monogram large + construction
{
  const h = 620;
  parts.push(`<rect y="${y}" width="${BW}" height="${h}" fill="#e7e5e1"/>`);
  const mh = 440, s = mh / M.H, mx = 330, my = y + 80;
  parts.push(markG(M, INK, mx - (M.W * s) / 2, my, s));
  // construction view
  const cx0 = 1050, s2 = mh / M.H;
  const t = 16, ro = 24, R = 40;
  parts.push(markG(M, "#cfccc6", cx0, my, s2));
  const g = (x, yy) => [cx0 + x * s2, my + yy * s2];
  const ln = (a, b) => `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${INK}" stroke-width="1.2" stroke-dasharray="5 5"/>`;
  const [ccx, ccy] = g(R, R);
  parts.push(`<circle cx="${ccx}" cy="${ccy}" r="${ro * s2}" fill="none" stroke="${INK}" stroke-width="1.2" stroke-dasharray="5 5"/>`);
  parts.push(`<circle cx="${ccx}" cy="${ccy}" r="${R * s2}" fill="none" stroke="${INK}" stroke-width="1.2" stroke-dasharray="5 5"/>`);
  parts.push(ln(g(-12, R), g(2 * R + 12, R)));
  parts.push(ln(g(-12, R + ro), g(2 * R + 12, R + ro)));
  parts.push(ln(g(-12, R + ro + t), g(2 * R + 12, R + ro + t)));
  parts.push(ln(g(t, R - 6), g(t, M.H + 12)));
  parts.push(ln(g(2 * R - t, R - 6), g(2 * R - t, M.H + 12)));
  parts.push(label(cx0 + 2 * R * s2 + 30, my + R * s2 + 5, "FREE-THROW CIRCLE = O", INK));
  parts.push(label(cx0 + 2 * R * s2 + 30, my + (R + ro + t / 2) * s2 + 5, "FREE-THROW LINE", INK));
  parts.push(label(cx0 + 2 * R * s2 + 30, my + (M.H - 40) * s2, "LANE = Z", INK));
  parts.push(label(cx0 + 2 * R * s2 + 30, my + (M.H - 8) * s2, "ONE WIDTH: t", INK));
  parts.push(label(48, y + h - 36, "MONOGRAM  ·  CONSTRUCTION"));
  y += h;
}
// 3. reversed + monochrome strip
{
  const h = 420, cw = BW / 2;
  parts.push(`<rect x="0" y="${y}" width="${cw}" height="${h}" fill="${INK}"/>`);
  parts.push(`<rect x="${cw}" y="${y}" width="${cw}" height="${h}" fill="#cfccc6"/>`);
  const L = horizontal(PAPER), wT = 600, s = wT / L.w;
  parts.push(`<g transform="translate(${(cw - wT) / 2} ${y + (h - L.h * s) / 2}) scale(${f(s)})">${L.inner}</g>`);
  const S = stacked(INK), sh = 230, s3 = sh / S.h;
  parts.push(`<g transform="translate(${cw + (cw - S.w * s3) / 2} ${y + (h - sh) / 2}) scale(${f(s3)})">${S.inner}</g>`);
  parts.push(label(48, y + h - 30, "REVERSED", "#a9a7a1"));
  parts.push(label(cw + 48, y + h - 30, "ONE COLOUR, ANY GROUND", "#2b2a27"));
  y += h;
}
// 4. small sizes at true pixel size (rendered at 1x on the board)
{
  const h = 300;
  parts.push(`<rect y="${y}" width="${BW}" height="${h}" fill="${PAPER}"/>`);
  let x = 80;
  for (const px of [64, 48, 32, 24, 16]) {
    const m = px <= 32 ? Msmall : M, s = px / m.H;
    parts.push(markG(m, INK, x, y + 150 - px / 2, s));
    parts.push(label(x, y + 230, px + " PX"));
    x += m.W * s + 70;
  }
  // avatar
  const D = 96, ax = 760, ms = (0.56 * D) / Msmall.H;
  parts.push(`<circle cx="${ax + D / 2}" cy="${y + 150}" r="${D / 2}" fill="${INK}"/>`);
  parts.push(markG(Msmall, PAPER, ax + (D - Msmall.W * ms) / 2, y + 150 - 0.28 * D, ms));
  const D2 = 40, ax2 = ax + 130, ms2 = (0.56 * D2) / Msmall.H;
  parts.push(`<circle cx="${ax2 + D2 / 2}" cy="${y + 150}" r="${D2 / 2}" fill="${INK}"/>`);
  parts.push(markG(Msmall, PAPER, ax2 + (D2 - Msmall.W * ms2) / 2, y + 150 - 0.28 * D2, ms2));
  parts.push(label(ax, y + 230, "AVATAR"));
  // lockup small
  const L = horizontal(INK), wT = 300, s = wT / L.w;
  parts.push(`<g transform="translate(1180 ${y + 150 - (L.h * s) / 2}) scale(${f(s)})">${L.inner}</g>`);
  const wT2 = 150, s2 = wT2 / L.w;
  parts.push(`<g transform="translate(1180 ${y + 210}) scale(${f(s2)})">${L.inner}</g>`);
  parts.push(label(48, y + h - 24, "SMALL SIZES · 32 PX AND BELOW USE THE HEAVIER CUT"));
  y += h;
}
// 5. applications: woven neck tag, shoebox sticker, box end
{
  const h = 560;
  parts.push(`<rect y="${y}" width="${BW}" height="${h}" fill="#e7e5e1"/>`);
  // neck tag
  const tx = 120, ty = y + 120, tw = 260, th = 150;
  parts.push(`<rect x="${tx}" y="${ty}" width="${tw}" height="${th}" fill="${INK}"/>`);
  const tm = 70, ts = tm / M.H;
  parts.push(markG(M, PAPER, tx + (tw - M.W * ts) / 2, ty + 22, ts));
  const ww = 150, wsc = ww / WORD_W;
  parts.push(`<g transform="translate(${tx + (tw - ww) / 2} ${ty + 108}) scale(${f(wsc)})">${wordmark(PAPER)}</g>`);
  parts.push(label(tx, ty + th + 40, "WOVEN NECK TAG"));
  // sticker (square seal)
  const sx = 560, sy = y + 90, sw = 220;
  parts.push(`<rect x="${sx}" y="${sy}" width="${sw}" height="${sw}" rx="10" fill="${PAPER}" stroke="${INK}" stroke-width="2"/>`);
  const sm = 120, ss = sm / M.H;
  parts.push(markG(M, INK, sx + (sw - M.W * ss) / 2, sy + 28, ss));
  parts.push(`<text x="${sx + sw / 2}" y="${sy + 186}" text-anchor="middle" font-family="Segoe UI, Arial" font-weight="700" font-size="13" letter-spacing="3" fill="${INK}">100% AUTHENTIC</text>`);
  parts.push(`<line x1="${sx + 30}" y1="${sy + 160}" x2="${sx + sw - 30}" y2="${sy + 160}" stroke="${INK}" stroke-width="1.5"/>`);
  parts.push(label(sx, sy + sw + 70, "SHOEBOX SEAL"));
  // shoebox end
  const bx = 960, by = y + 130, bw = 520, bh = 220;
  parts.push(`<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" fill="${INK}"/>`);
  parts.push(`<rect x="${bx}" y="${by}" width="${bw}" height="34" fill="#1d1d1c"/>`);
  const L = horizontal(PAPER), wT = 340, s = wT / L.w;
  parts.push(`<g transform="translate(${bx + (bw - wT) / 2} ${by + 34 + (bh - 34 - L.h * s) / 2}) scale(${f(s)})">${L.inner}</g>`);
  parts.push(label(bx, by + bh + 40, "SHOEBOX END"));
  y += h;
}

const board = svg([0, 0, BW, y], parts.join(""), PAPER);
fs.writeFileSync(path.join(OUT, "board.svg"), board);
(async () => {
  await sharp(Buffer.from(board)).png().toFile(path.join(OUT, "board.png"));
  const prim = fs.readFileSync(path.join(OUT, "svg", "lockup-horizontal-ink.svg"), "utf8");
  // primary on off-white with generous margin, as its own image
  const L = horizontal(INK), pad = L.h * 1.4;
  const s = svg([-pad, -pad * 1.6, f(L.w + 2 * pad), f(L.h + 3.2 * pad)], L.inner, PAPER);
  await sharp(Buffer.from(s)).resize(2400).png().toFile(path.join(OUT, "primary.png"));
  await sharp(Buffer.from(svg([0, 0, 200, 200], fs.readFileSync(path.join(OUT, "svg", "avatar.svg"), "utf8").replace(/^<svg[^>]*>|<\/svg>$/g, ""))))
    .resize(400).png().toFile(path.join(OUT, "avatar.png"));
  console.log("ok", { mark: [M.W, M.H], board: [BW, y] });
})();
