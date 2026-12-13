from gen import *
D=r"C:/Users/saif/Desktop/ocs/inventory-system-ocs/brand/original-zone"
U,V,Z=symbol_parts()
items,wd,zs=build_wordmark("ring")
wm_construct=letters_svg(items,"#0B0B0C","ring")
# exploded
Ux,Vx=symbol_parts()[0],symbol_parts()[1]
construct=f'''<svg viewBox="-24 -24 304 304" class="cons">
<g stroke="#8A919B" stroke-width="1" fill="none" stroke-dasharray="3 3">
<circle cx="128" cy="128" r="124"/><line x1="-12" y1="80" x2="268" y2="80"/><line x1="-12" y1="176" x2="268" y2="176"/>
<line x1="128" y1="-12" x2="128" y2="268"/><line x1="-12" y1="128" x2="268" y2="128"/>
<line x1="42" y1="214" x2="214" y2="42" stroke-dasharray="1 4"/>
</g>
<path d="{U}" fill="#0B0B0C" opacity=".92"/><path d="{V}" fill="#5B6470" opacity=".92"/>
<g font-family="Segoe UI,Arial" font-size="9" fill="#0B0B0C" letter-spacing=".08em">
<text x="-22" y="76">BAR</text><text x="-22" y="192">BAR</text>
<text x="196" y="266">R = 124</text><text x="216" y="40">45°</text><text x="132" y="-8">g = R / 6.2</text></g>
</svg>'''
expl=f'''<svg viewBox="-30 -30 316 316" class="cons"><g transform="translate(18 -18)"><path d="{U}" fill="#0B0B0C"/></g><g transform="translate(-18 18)"><path d="{V}" fill="#5B6470"/></g></svg>'''
wmcons=f'''<svg viewBox="-12 -16 {f(wd+24)} 132" class="wcons"><g stroke="#8A919B" stroke-width=".8" stroke-dasharray="3 3"><line x1="-12" y1="0" x2="{f(wd+12)}" y2="0"/><line x1="-12" y1="50" x2="{f(wd+12)}" y2="50"/><line x1="-12" y1="100" x2="{f(wd+12)}" y2="100"/></g>{wm_construct}
<g font-family="Segoe UI,Arial" font-size="5.5" fill="#5B6470" letter-spacing=".1em"><text x="-8" y="-6">CAP HEIGHT 100</text><text x="-8" y="113">BASELINE · STEM 16 · BAR 14</text></g></svg>'''
img=lambda n,**k: f'<img src="svg/{n}" '+" ".join(f'{a.replace("_","-")}="{b}"' for a,b in k.items())+' alt="">'
html=f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Original Zone — Visual Identity</title>
<style>
@font-face{{font-family:Archivo;src:url("../../public/fonts/archivo-latin-wdth-wght.woff2") format("woff2");font-weight:100 900;font-stretch:62% 125%}}
:root{{--k:#0B0B0C;--w:#fff;--g1:#E8EAED;--g2:#C9CED5;--g3:#9AA1AB;--g4:#5B6470;--g5:#2A2D31;--lime:#C8FF00}}
*{{box-sizing:border-box;margin:0}}
body{{background:var(--w);color:var(--k);font:400 15px/1.5 Archivo,"Segoe UI",Arial,sans-serif}}
img{{display:block;max-width:100%}}
.wrap{{max-width:1240px;margin:0 auto;padding:0 32px}}
.eyebrow{{font:600 11px/1 Archivo,Arial;letter-spacing:.18em;text-transform:uppercase;color:var(--g4)}}
header.top{{background:var(--k);color:var(--w);padding:28px 0 0}}
.top .bar{{display:flex;justify-content:space-between;align-items:center;padding-bottom:28px}}
.top .bar .eyebrow{{color:var(--g3)}}
.hero{{display:grid;grid-template-columns:1.1fr 1fr;gap:48px;align-items:center;padding:56px 0 88px}}
.hero h1{{font:800 clamp(34px,5vw,60px)/.98 Archivo,Arial;font-stretch:112%;letter-spacing:-.01em;text-transform:uppercase}}
.hero h1 em{{font-style:normal;color:var(--lime)}}
.hero p{{color:var(--g2);max-width:46ch;margin-top:20px}}
.hero .sym{{width:min(100%,420px);justify-self:center}}
section{{padding:88px 0;border-top:1px solid var(--g1)}}
section.dark{{background:var(--k);color:var(--w);border-color:var(--g5)}}
section.grey{{background:var(--g1)}}
.n{{display:flex;gap:16px;align-items:baseline;margin-bottom:40px}}
.n b{{font:800 13px/1 Archivo;letter-spacing:.1em;color:var(--g4)}}
.n h2{{font:800 30px/1 Archivo;font-stretch:108%;text-transform:uppercase;letter-spacing:.01em}}
.dark .n b{{color:var(--g3)}}
.lead{{max-width:60ch;color:var(--g4);margin:-16px 0 40px}}.dark .lead{{color:var(--g3)}}
.grid{{display:grid;gap:24px}}.g2{{grid-template-columns:1fr 1fr}}.g3{{grid-template-columns:repeat(3,1fr)}}.g4{{grid-template-columns:repeat(4,1fr)}}
.card{{background:var(--g1);border-radius:4px;padding:32px;display:flex;flex-direction:column;justify-content:space-between;gap:28px;min-height:260px}}
.card.k{{background:var(--k);color:var(--w)}}.card.w{{background:var(--w);border:1px solid var(--g2)}}.card.l{{background:var(--lime)}}.card.c{{background:var(--g3)}}
.card .cap{{font:600 11px/1.3 Archivo;letter-spacing:.14em;text-transform:uppercase;opacity:.65}}
.card .art{{flex:1;display:flex;align-items:center;justify-content:center}}
.cons{{width:100%;max-width:440px}}.wcons{{width:100%}}
.rules li{{margin:0 0 10px 18px;color:var(--g4)}}.dark .rules li{{color:var(--g3)}}
.rules b{{color:inherit}}
.sw{{display:grid;grid-template-columns:repeat(5,1fr);gap:0;border-radius:4px;overflow:hidden;border:1px solid var(--g2)}}
.sw div{{padding:80px 16px 16px;font:600 11px/1.5 Archivo;letter-spacing:.08em;text-transform:uppercase}}
.sw small{{display:block;font-weight:400;letter-spacing:.04em;text-transform:none;opacity:.7;margin-top:2px}}
.ladder{{display:flex;gap:40px;align-items:flex-end;flex-wrap:wrap}}
.ladder figure{{display:flex;flex-direction:column;gap:12px;align-items:flex-start}}
.ladder figcaption{{font:600 10px/1 Archivo;letter-spacing:.14em;text-transform:uppercase;color:var(--g4)}}
.dark .ladder figcaption{{color:var(--g3)}}
/* ---- mockups ---- */
.weave{{background-color:#111214;background-image:repeating-linear-gradient(0deg,rgba(255,255,255,.035) 0 1px,transparent 1px 3px),repeating-linear-gradient(90deg,rgba(255,255,255,.03) 0 1px,transparent 1px 3px);border-radius:3px;box-shadow:0 14px 30px -14px rgba(0,0,0,.6);position:relative}}
.weave::after{{content:"";position:absolute;inset:7px;border:1.5px dashed rgba(255,255,255,.22);border-radius:2px;pointer-events:none}}
.lab1{{width:100%;max-width:380px;aspect-ratio:3.1;display:flex;align-items:center;justify-content:center;padding:0 38px}}
.lab2{{width:150px;height:150px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:20px}}
.lab2 span,.lab3 span{{font:700 9px/1 Archivo;letter-spacing:.2em;color:#d7dae0}}
.lab3{{width:200px;height:56px;display:flex;align-items:center;justify-content:space-between;padding:0 22px;background:#E8EAED;color:#0b0b0c;box-shadow:0 10px 24px -12px rgba(0,0,0,.4);border-radius:2px}}
.lab3 span{{color:#0b0b0c}}
.tag{{width:190px;height:300px;background:#fff;border-radius:10px;box-shadow:0 18px 36px -16px rgba(0,0,0,.45);position:relative;display:flex;flex-direction:column;align-items:center;padding:52px 20px 20px;gap:18px;border:1px solid var(--g2)}}
.tag::before{{content:"";position:absolute;top:18px;width:18px;height:18px;border-radius:50%;background:var(--g1);box-shadow:inset 0 0 0 2px var(--g2)}}
.tag .meta{{font:600 9px/1.6 Archivo;letter-spacing:.16em;text-transform:uppercase;color:var(--g4);width:100%;margin-top:auto}}
.bars{{height:34px;width:100%;background:repeating-linear-gradient(90deg,#0b0b0c 0 2px,#fff 2px 4px,#0b0b0c 4px 5px,#fff 5px 8px,#0b0b0c 8px 11px,#fff 11px 12px)}}
.tag .rule{{width:100%;height:2px;background:var(--k)}}
.box{{width:100%;max-width:420px;aspect-ratio:1.55;background:#101113;border-radius:3px;position:relative;box-shadow:0 22px 40px -18px rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;overflow:hidden;padding-top:12%}}
.box .tape{{position:absolute;left:0;right:0;top:8%;height:9%;background:var(--lime)}}
.box .tape2{{position:absolute;top:0;bottom:0;left:50%;width:0;border-left:1px dashed #2a2d31}}
.box .stk{{position:absolute;right:16px;bottom:14px;background:#fff;color:#0b0b0c;padding:8px 10px;font:700 8px/1.5 Archivo;letter-spacing:.14em;display:flex;gap:8px;align-items:center}}
.bag{{width:230px;height:300px;background:linear-gradient(90deg,#c3c8d0,#d9dde2 30%,#cdd2d9 70%,#bcc2ca);border-radius:3px 3px 12px 12px;position:relative;box-shadow:0 22px 38px -16px rgba(0,0,0,.45);display:flex;flex-direction:column;align-items:center;padding-top:60px;gap:22px}}
.bag::before{{content:"";position:absolute;left:0;right:0;top:34px;height:1px;background:rgba(0,0,0,.2)}}
.bag span{{font:700 8px/1 Archivo;letter-spacing:.24em;color:var(--g5);margin-top:auto;margin-bottom:22px}}
.browser{{border-radius:8px;overflow:hidden;border:1px solid var(--g2);background:#fff;box-shadow:0 24px 48px -24px rgba(0,0,0,.4)}}
.browser .chrome{{height:30px;background:var(--g1);display:flex;align-items:center;gap:6px;padding:0 12px}}
.browser .chrome i{{width:9px;height:9px;border-radius:50%;background:var(--g2)}}
.browser .chrome u{{margin-left:12px;flex:1;max-width:320px;height:16px;border-radius:8px;background:#fff;text-decoration:none;font:400 10px/16px Archivo;color:var(--g4);padding-left:10px}}
.nav{{display:flex;align-items:center;justify-content:space-between;padding:16px 28px;border-bottom:1px solid var(--g1)}}
.nav ul{{display:flex;gap:26px;list-style:none;padding:0}}.nav li{{font:700 11px/1 Archivo;letter-spacing:.14em}}
.nav .cart{{background:var(--k);color:#fff;font:700 11px/1 Archivo;letter-spacing:.12em;padding:10px 14px;border-radius:2px}}
.hero2{{background:var(--k);color:#fff;padding:44px 28px 40px;display:grid;grid-template-columns:1.3fr 1fr;gap:24px;align-items:end}}
.hero2 h3{{font:800 clamp(26px,3.6vw,44px)/.95 Archivo;font-stretch:112%;text-transform:uppercase}}
.hero2 .btn{{display:inline-block;margin-top:20px;background:var(--lime);color:var(--k);font:800 11px/1 Archivo;letter-spacing:.14em;padding:14px 20px;border-radius:2px}}
.prods{{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;padding:20px 28px 28px}}
.prods div{{aspect-ratio:1;background:var(--g1);border-radius:3px;display:flex;align-items:flex-end;padding:10px;font:700 9px/1.3 Archivo;letter-spacing:.12em;position:relative}}
.prods div img{{position:absolute;top:10px;right:10px;width:18px}}
.phone{{width:250px;border-radius:30px;border:7px solid #15171a;background:#fff;overflow:hidden;box-shadow:0 24px 44px -20px rgba(0,0,0,.55)}}
.phone .st{{padding:14px 16px;display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--g1)}}
.phone .blk{{background:var(--k);height:150px;display:flex;align-items:center;justify-content:center}}
.phone .row{{padding:14px 16px;display:grid;grid-template-columns:1fr 1fr;gap:8px}}.phone .row div{{aspect-ratio:1;background:var(--g1);border-radius:3px}}
.icons{{display:grid;grid-template-columns:repeat(2,96px);gap:22px;align-items:center}}
.icons img{{border-radius:22%;box-shadow:0 12px 24px -12px rgba(0,0,0,.6)}}
.avatar{{width:140px;height:140px;border-radius:50%;background:var(--k);display:flex;align-items:center;justify-content:center;box-shadow:0 12px 24px -12px rgba(0,0,0,.6)}}
.avatar img{{width:64%}}
.post{{width:200px;aspect-ratio:1;background:var(--lime);display:flex;align-items:center;justify-content:center;border-radius:2px}}
.post img{{width:60%}}
@media(max-width:900px){{.hero,.g2,.g3,.g4,.hero2{{grid-template-columns:1fr}}.sw{{grid-template-columns:1fr 1fr}}.prods{{grid-template-columns:repeat(2,1fr)}}}}
</style></head><body>
<header class="top"><div class="wrap">
<div class="bar">{img("lockup-horizontal-white.svg",height="36")}<span class="eyebrow">Visual identity · v1.0</span></div>
<div class="hero"><div><div class="eyebrow" style="color:var(--g3);margin-bottom:22px">Authentic sportswear</div>
<h1>One disc.<br>One cut.<br><em>Two pieces</em> that lock.</h1>
<p>The mark is an O sliced by a Z. The cut is a single channel of constant width; the two halves it leaves nest into each other, half-turns of one another. Engineered, not decorated.</p></div>
<div class="sym">{img("symbol-accent-on-dark.svg")}</div></div></div></header>

<section><div class="wrap"><div class="n"><b>01</b><h2>Primary logo</h2></div>
<div class="grid g2"><div class="card w" style="grid-column:1/-1;min-height:340px"><div class="art">{img("lockup-horizontal-black.svg",width="860")}</div><div class="cap">Primary horizontal lockup · symbol height ≈ 2.3× cap height · gap ≈ ½ symbol radius</div></div>
<div class="card k"><div class="art">{img("lockup-horizontal-accent-on-dark.svg",width="520")}</div><div class="cap">Accent · lime piece, on black only</div></div>
<div class="card c"><div class="art">{img("lockup-horizontal-black.svg",width="520")}</div><div class="cap">Black on cool grey</div></div></div></div></section>

<section class="grey"><div class="wrap"><div class="n"><b>02</b><h2>The symbol</h2></div>
<p class="lead">A 248-unit disc. A Z-shaped channel, 20 units wide, runs bar → 45° diagonal → bar. Piece two is piece one turned 180°: nothing is drawn twice, nothing is arbitrary.</p>
<div class="grid g3">
<div class="card w"><div class="art">{construct}</div><div class="cap">Construction</div></div>
<div class="card w"><div class="art">{expl}</div><div class="cap">Two interlocking pieces</div></div>
<div class="card w"><div class="art" style="gap:28px">{img("symbol-black.svg",width="150")}{img("symbol-duotone.svg",width="84")}</div><div class="cap">Black · duotone with cool grey</div></div>
</div>
<ul class="rules" style="margin-top:32px;columns:2;gap:40px"><li><b>O</b> — the disc. A closed zone, a court, a track.</li><li><b>Z</b> — the channel, read as negative space; never drawn as a letter.</li><li><b>Motion</b> — the 45° diagonal moves the eye top-right to bottom-left, then the bar carries it back out.</li><li><b>Mono</b> — works with no colour: the cut is simply the page showing through.</li></ul></div></section>

<section><div class="wrap"><div class="n"><b>03</b><h2>Wordmark</h2></div>
<p class="lead">Wide geometric capitals on a 100-unit cap height: 16 stems, 14 bars, a true-circle O, flat-cut G, straight-leg R, flat-apex A. Tracking is optical (stem-to-stem 18, round-to-stem 12, diagonal-to-stem 5–8) with a 58-unit word space.</p>
<div class="card w" style="min-height:0;padding:40px">{wmcons}</div>
<div class="grid g2" style="margin-top:24px"><div class="card k"><div class="art">{img("wordmark-white.svg",width="560")}</div><div class="cap">Reversed</div></div><div class="card l"><div class="art">{img("wordmark-black.svg",width="560")}</div><div class="cap">Black on lime</div></div></div></div></section>

<section class="grey"><div class="wrap"><div class="n"><b>04</b><h2>Lockups</h2></div>
<div class="grid g3">
<div class="card w"><div class="art">{img("lockup-stacked-black.svg",width="230")}</div><div class="cap">Compact stacked · ZONE justified to ORIGINAL</div></div>
<div class="card k"><div class="art">{img("lockup-stacked-white.svg",width="230")}</div><div class="cap">Stacked · reversed</div></div>
<div class="card w"><div class="art" style="flex-direction:column;gap:36px">{img("symbol-black.svg",width="150")}{img("wordmark-black.svg",width="260")}</div><div class="cap">Symbol · wordmark alone</div></div>
</div></div></section>

<section class="dark"><div class="wrap"><div class="n"><b>05</b><h2>Colour &amp; monochrome</h2></div>
<div class="sw" style="border-color:var(--g5)">
<div style="background:#0B0B0C;color:#fff">Black<small>#0B0B0C · primary</small></div>
<div style="background:#fff;color:#0B0B0C">White<small>#FFFFFF · primary</small></div>
<div style="background:#9AA1AB;color:#0B0B0C">Cool grey<small>#9AA1AB · primary</small></div>
<div style="background:#2A2D31;color:#fff">Graphite<small>#2A2D31 · support</small></div>
<div style="background:#C8FF00;color:#0B0B0C">Electric lime<small>#C8FF00 · accent, ≤10%</small></div></div>
<div class="grid g4" style="margin-top:24px">
<div class="card w" style="min-height:200px"><div class="art">{img("symbol-black.svg",width="96")}</div><div class="cap" style="color:#0b0b0c">Black</div></div>
<div class="card k" style="min-height:200px;border:1px solid var(--g5)"><div class="art">{img("symbol-white.svg",width="96")}</div><div class="cap">White</div></div>
<div class="card c" style="min-height:200px"><div class="art">{img("symbol-black.svg",width="96")}</div><div class="cap" style="color:#0b0b0c">Black on grey</div></div>
<div class="card l" style="min-height:200px"><div class="art">{img("symbol-black.svg",width="96")}</div><div class="cap" style="color:#0b0b0c">Black on lime</div></div></div>
<ul class="rules" style="margin-top:28px"><li>Lime is a signal, not a surface: one piece of the symbol, a tape, a button. Never lime on white; never lime type.</li><li>Every version works in one colour. Accent is optional.</li></ul></div></section>

<section><div class="wrap"><div class="n"><b>06</b><h2>Small sizes</h2></div>
<p class="lead">Below 40 px the symbol switches to the small cut: channel widens 20 → 34 so it stays open at 16 px. The wordmark stops below 96 px wide; use the symbol.</p>
<div class="ladder">
<figure>{img("symbol-black.svg",width="96")}<figcaption>Standard · 96</figcaption></figure>
<figure>{img("symbol-black.svg",width="48")}<figcaption>Standard · 48</figcaption></figure>
<figure>{img("symbol-small-black.svg",width="32")}<figcaption>Small cut · 32</figcaption></figure>
<figure>{img("symbol-small-black.svg",width="24")}<figcaption>Small cut · 24</figcaption></figure>
<figure>{img("symbol-small-black.svg",width="16")}<figcaption>Small cut · 16</figcaption></figure>
<figure style="margin-left:24px">{img("lockup-horizontal-black.svg",width="240")}<figcaption>Lockup · 240</figcaption></figure>
<figure>{img("lockup-horizontal-black.svg",width="140")}<figcaption>Lockup · 140</figcaption></figure>
<figure>{img("wordmark-black.svg",width="96")}<figcaption>Wordmark min · 96</figcaption></figure></div></div></section>

<section class="grey"><div class="wrap"><div class="n"><b>07</b><h2>Clothing labels &amp; tags</h2></div>
<div class="grid g3" style="align-items:start">
<div class="card" style="background:#d7dae0;min-height:380px;align-items:center;gap:30px"><div class="weave lab1">{img("lockup-horizontal-white.svg",width="300")}</div><div style="display:flex;gap:22px;align-items:center"><div class="weave lab2">{img("symbol-white.svg",width="56")}<span>ZONE · M</span></div><div class="lab3">{img("symbol-black.svg",width="26")}<span>EU 42 · US 8.5</span></div></div><div class="cap" style="color:#0b0b0c">Woven neck label · sewn loop · size tab</div></div>
<div class="card" style="background:#d7dae0;min-height:380px;align-items:center"><div class="tag">{img("symbol-black.svg",width="62")}{img("wordmark-black.svg",width="140")}<div class="rule"></div><div class="meta">Authentic sportswear<br>Ref 482 913 · Size M</div><div class="bars"></div></div><div class="cap" style="color:#0b0b0c">Hang tag, 55 × 90 mm</div></div>
<div class="card" style="background:#d7dae0;min-height:380px;align-items:center"><div class="art" style="flex-direction:column;gap:18px"><div style="width:230px;height:150px;background:var(--lime);border-radius:3px;display:flex;align-items:center;justify-content:center;box-shadow:0 14px 28px -14px rgba(0,0,0,.4)">{img("symbol-black.svg",width="86")}</div><div style="width:230px;height:60px;background:#0b0b0c;border-radius:3px;display:flex;align-items:center;justify-content:center;box-shadow:0 14px 28px -14px rgba(0,0,0,.4)">{img("wordmark-white.svg",width="150")}</div></div><div class="cap" style="color:#0b0b0c">Sticker · printed ribbon</div></div>
</div></div></section>

<section><div class="wrap"><div class="n"><b>08</b><h2>Packaging</h2></div>
<div class="grid g2" style="align-items:center">
<div class="card" style="background:var(--g1);min-height:420px;align-items:center;justify-content:center"><div class="box"><div class="tape"></div><div class="tape2"></div>{img("lockup-stacked-white.svg",width="150")}<div class="stk">{img("symbol-black.svg",width="16")}<span>FRAGILE · SHOES<br>ORIGINAL ZONE</span></div></div><div class="cap">Shoe box · matte black, lime tape</div></div>
<div class="card" style="background:var(--g1);min-height:420px;align-items:center"><div class="bag">{img("symbol-black.svg",width="70")}{img("wordmark-black.svg",width="150")}<span>AUTHENTIC SPORTSWEAR</span></div><div class="cap">Poly mailer · cool grey</div></div>
</div></div></section>

<section class="grey"><div class="wrap"><div class="n"><b>09</b><h2>Digital interfaces</h2></div>
<div class="grid" style="grid-template-columns:1.6fr 1fr;align-items:start">
<div class="browser"><div class="chrome"><i></i><i></i><i></i><u>originalzone.store</u></div>
<div class="nav">{img("lockup-horizontal-black.svg",height="30")}<ul><li>NEW</li><li>SHOES</li><li>CLOTHES</li><li>ACCESSORIES</li></ul><span class="cart">CART · 2</span></div>
<div class="hero2"><div><div class="eyebrow" style="color:var(--g3);margin-bottom:14px">New arrivals</div><h3>Built for<br>the <span style="color:var(--lime)">zone</span>.</h3><span class="btn">SHOP NOW</span></div><div style="display:flex;justify-content:flex-end">{img("symbol-accent-on-dark.svg",width="150")}</div></div>
<div class="prods"><div>AIR RUN 01{img("symbol-small-black.svg")}</div><div>COURT LOW{img("symbol-small-black.svg")}</div><div>TECH HOODIE{img("symbol-small-black.svg")}</div><div>TRAIN SHORT{img("symbol-small-black.svg")}</div></div></div>
<div style="display:flex;flex-direction:column;gap:32px;align-items:center">
<div class="phone"><div class="st">{img("lockup-horizontal-black.svg",height="20")}<span style="font:800 10px Archivo;letter-spacing:.1em">☰</span></div><div class="blk">{img("symbol-accent-on-dark.svg",width="86")}</div><div class="row"><div></div><div></div><div></div><div></div></div></div>
<div style="display:flex;gap:22px;align-items:center"><div class="icons">{img("app-icon.svg",width="96")}{img("favicon.svg",width="96")}</div><div style="display:flex;flex-direction:column;gap:14px;align-items:center"><div class="avatar">{img("symbol-accent-on-dark.svg")}</div></div></div>
<div class="post">{img("symbol-black.svg")}</div></div></div></div></section>

<section class="dark"><div class="wrap"><div class="n"><b>10</b><h2>Usage</h2></div>
<div class="grid g2"><ul class="rules"><li><b>Clear space</b> — half the symbol's radius (one channel-and-a-half) on all sides of any lockup.</li><li><b>Minimum</b> — symbol 16 px / 5 mm (small cut below 40 px); horizontal lockup 140 px / 30 mm wide; stacked 80 px / 20 mm.</li><li><b>Backgrounds</b> — black, white, cool grey, graphite, lime (black logo only), photography with enough contrast.</li></ul>
<ul class="rules"><li><b>Never</b> rotate, outline, add gradients or shadows, stretch, recolour pieces off-palette, or separate the two pieces.</li><li><b>Embroidery &amp; deboss</b> — use the small cut; channel stays open.</li><li><b>Files</b> — <code>brand/original-zone/svg/</code>. Letters are filled shapes, no live text, no strokes.</li></ul></div></div></section>
</body></html>'''
open(D+"/index.html","w",encoding="utf-8").write(html)
print(len(html))
