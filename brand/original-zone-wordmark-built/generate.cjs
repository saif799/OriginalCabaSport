// ORIGINAL ZONE wordmark — letters built from geometry, cap height 100.
const fs = require("fs");
const path = require("path");
const sharp = require("C:/Users/saif/Desktop/ocs/inventory-system-ocs/node_modules/sharp");

const H = 100;

// ---------- ORIGINAL : monoline, extended, stroke-built ----------
const w = 13.5;
const h = w / 2;
const L = []; // {x offset, width, svg (local coords)}

function ext(x1, y1, x2, y2, by) {
  // extend a line past (x2,y2) by `by` units along its direction
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
  return [x2 + (dx / len) * by, y2 + (dy / len) * by];
}

const sq = 26; // squircle corner radius (centerline)

const O1 = (W) =>
  `<rect x="${h}" y="${h}" width="${W - w}" height="${H - w}" rx="${sq}" />`;

function R(W) {
  const yb = 55, r = 19;
  const ytop = yb + h + 5.5, xt = 31;
  let hw = 13;
  for (let i = 0; i < 6; i++) {
    const dx = W - hw - xt, dy = H - ytop;
    hw = w / Math.cos(Math.atan(dx / dy));
  }
  return (
    `<path d="M ${h} -5 L ${h} ${H + 5}"/>` +
    `<path d="M ${h} ${h} L ${W - h - r} ${h} A ${r} ${r} 0 0 1 ${W - h} ${h + r} L ${W - h} ${yb - r} A ${r} ${r} 0 0 1 ${W - h - r} ${yb} L ${h} ${yb}"/>` +
    `<polygon stroke="none" fill="@FG@" points="${xt},${ytop} ${xt + hw},${ytop} ${W},${H} ${W - hw},${H}"/>`
  );
}

function G(W) {
  const r = sq, yo = 38, barY = 57;
  return (
    `<path stroke-linejoin="miter" d="M ${W - h} ${yo} L ${W - h} ${h + r} A ${r} ${r} 0 0 0 ${W - h - r} ${h} L ${h + r} ${h} A ${r} ${r} 0 0 0 ${h} ${h + r} L ${h} ${H - h - r} A ${r} ${r} 0 0 0 ${h + r} ${H - h} L ${W - h - r} ${H - h} A ${r} ${r} 0 0 0 ${W - h} ${H - h - r} L ${W - h} ${barY} L ${W - 36} ${barY}"/>`
  );
}

const I1 = () => `<path d="M ${h} -5 L ${h} ${H + 5}"/>`;

function N(W) {
  return `<path d="M ${h} ${H + 5} L ${h} 0 L ${W - h} ${H} L ${W - h} -5" stroke-linejoin="miter" stroke-miterlimit="20"/>`;
}

function A(W) {
  // outer edge at baseline = 0 / W ; flat apex by clip
  const yc = 69; // crossbar centerline
  // leg centerline: (hw/2, H) -> (W/2, 0)
  const dx = W / 2, dy = H;
  const a = Math.atan2(dx - 0, dy); // approx
  const hw = w / Math.cos(Math.atan(((W / 2) - w * 0.6) / H));
  const lx = hw / 2, rx = W - hw / 2;
  const t = (y) => { // x on left leg at y
    return lx + ((W / 2 - lx) * (H - y)) / H;
  };
  const x1 = t(yc), x2 = W - x1;
  return (
    `<path d="M ${lx - (W/2-lx)*0.06} ${H + 6} L ${W / 2} 0 L ${rx + (W/2-lx)*0.06} ${H + 6}" stroke-linejoin="miter" stroke-miterlimit="40"/>` +
    `<path d="M ${x1} ${yc} L ${x2} ${yc}"/>`
  );
}

function Lt(W) {
  return `<path d="M ${h} -5 L ${h} ${H - h} L ${W} ${H - h}" stroke-linejoin="miter"/>`;
}

const orig = [
  { W: 82, f: O1 },
  { W: 66, f: R },
  { W: w, f: I1 },
  { W: 80, f: G },
  { W: w, f: I1 },
  { W: 72, f: N },
  { W: 84, f: A },
  { W: 54, f: Lt },
];
// gap after each glyph (optical, hand-tuned)
const origGap = [12, 12, 15, 14, 15, 14, 9, 0];

// ---------- ZONE : heavy, polygons ----------
const v = 22;     // vertical stem
const hz = 18;    // horizontal bar
const poly = (pts) => `<polygon points="${pts.map((p) => p.join(",")).join(" ")}"/>`;

function Z(W) {
  const dw = 40, s = 13;
  return poly([
    [s, 0], [W, 0], [W, hz], [dw, H - hz], [W, H - hz], [W - s, H],
    [0, H], [0, H - hz], [W - dw, hz], [0, hz],
  ]);
}

function O2(W) {
  const rr = 30;
  const iw = W - 2 * v, ih = H - 2 * hz;
  return (
    `<path fill-rule="evenodd" d="M ${rr} 0 H ${W - rr} A ${rr} ${rr} 0 0 1 ${W} ${rr} V ${H - rr} A ${rr} ${rr} 0 0 1 ${W - rr} ${H} H ${rr} A ${rr} ${rr} 0 0 1 0 ${H - rr} V ${rr} A ${rr} ${rr} 0 0 1 ${rr} 0 Z ` +
    `M ${v + 10} ${hz} H ${W - v - 10} A 10 10 0 0 1 ${W - v} ${hz + 10} V ${H - hz - 10} A 10 10 0 0 1 ${W - v - 10} ${H - hz} H ${v + 10} A 10 10 0 0 1 ${v} ${H - hz - 10} V ${hz + 10} A 10 10 0 0 1 ${v + 10} ${hz} Z"/>`
  );
}

function N2(W) {
  const dwid = 36;
  return (
    poly([[0, 0], [v, 0], [v, H], [0, H]]) +
    poly([[W - v, 0], [W, 0], [W, H], [W - v, H]]) +
    poly([[0, 0], [dwid, 0], [W, H], [W - dwid, H]])
  );
}

function E(W) {
  const s = 13;
  const mid = (H - hz) / 2;
  const arm = (y, len) =>
    poly([[v - 1, y], [len, y], [len - s, y + hz], [v - 1, y + hz]]);
  return (
    poly([[0, 0], [v, 0], [v, H], [0, H]]) +
    arm(0, W) + arm(mid, W - 12) + arm(H - hz, W)
  );
}

const zone = [
  { W: 74, f: Z },
  { W: 86, f: O2 },
  { W: 84, f: N2 },
  { W: 64, f: E },
];
const zoneGap = [9, 9, 10, 0];

// ---------- compose ----------
function build(fg, bg) {
  let x = 0;
  let out = "";
  orig.forEach((g, i) => {
    out += `<g transform="translate(${x} 0)">${g.f(g.W)}</g>`;
    x += g.W + origGap[i];
  });
  const origEnd = x - origGap[origGap.length - 1];
  const origSvg = out.split('@FG@').join(fg);
  const wordGap = 40;
  x = origEnd + wordGap;
  let zout = "";
  zone.forEach((g, i) => {
    zout += `<g transform="translate(${x} 0)">${g.f(g.W)}</g>`;
    x += g.W + zoneGap[i];
  });
  const total = x - zoneGap[zoneGap.length - 1];

  const pad = 150;
  const VW = total + pad * 2, VH = 100 + pad * 2 * 0.62;
  const oy = (VH - 100) / 2;
  return {
    total,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW.toFixed(1)} ${VH.toFixed(1)}" width="${(VW * 2).toFixed(0)}" height="${(VH * 2).toFixed(0)}">
<title>ORIGINAL ZONE</title>
<defs><clipPath id="c"><rect x="-20" y="0" width="${total + 40}" height="100"/></clipPath></defs>
<rect width="100%" height="100%" fill="${bg}"/>
<g transform="translate(${pad} ${oy.toFixed(1)})" clip-path="url(#c)">
<g fill="none" stroke="${fg}" data-x="" stroke-width="${w}" stroke-linecap="butt">${origSvg}</g>
<g fill="${fg}">${zout}</g>
</g>
</svg>`,
  };
}

const outDir = process.argv[2];
fs.mkdirSync(outDir, { recursive: true });
(async () => {
  const dark = build("#0a0a0a", "#ffffff");
  const rev = build("#ffffff", "#0a0a0a");
  fs.writeFileSync(path.join(outDir, "wordmark-black.svg"), dark.svg);
  fs.writeFileSync(path.join(outDir, "wordmark-white.svg"), rev.svg);
  await sharp(Buffer.from(dark.svg)).png().toFile(path.join(outDir, "wordmark-black.png"));
  await sharp(Buffer.from(rev.svg)).png().toFile(path.join(outDir, "wordmark-white.png"));
  console.log("total width", dark.total);
})();
