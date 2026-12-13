import math, os, json
OUT = r"C:/Users/saif/Desktop/ocs/inventory-system-ocs/brand/original-zone/svg"
BLACK="#0B0B0C"; WHITE="#FFFFFF"; GREY="#9AA1AB"; LIME="#C8FF00"

def f(v): return ("%.2f" % v).rstrip("0").rstrip(".")

# ---------- symbol: disc split by a Z-shaped channel into two interlocking pieces
def symbol_parts(c=128, r=124, d=48, g=20):
    h = g/2; k = 1+math.sqrt(2)
    sq = lambda dy: math.sqrt(r*r-dy*dy)
    L1=(c-sq(d+h), c-d-h); C1=(c+d+h*k, c-d-h); C2=(c-d+h*k, c+d-h); R2=(c+sq(d-h), c+d-h)
    L2=(c-sq(d-h), c-d+h); I1=(c+d-h*k, c-d+h); B1=(c-d-h*k, c+d+h); R1=(c+sq(d+h), c+d+h)
    P=lambda p: f(p[0])+" "+f(p[1])
    U=f"M{P(L1)}L{P(C1)}L{P(C2)}L{P(R2)}A{r} {r} 0 0 0 {P(L1)}Z"
    V=f"M{P(L2)}L{P(I1)}L{P(B1)}L{P(R1)}A{r} {r} 0 0 1 {P(L2)}Z"
    Z=(f"M{P(L1)}L{P(C1)}L{P(C2)}L{P(R2)}A{r} {r} 0 0 1 {P(R1)}L{P(B1)}L{P(I1)}L{P(L2)}A{r} {r} 0 0 1 {P(L1)}Z")
    return U,V,Z

# ---------- letters (cap height 100, vertical stem 16, horizontal 14)
def ring(cx,cy,rx,ry,irx,iry):
    return (f"M{f(cx-rx)} {f(cy)}A{rx} {ry} 0 1 0 {f(cx+rx)} {f(cy)}A{rx} {ry} 0 1 0 {f(cx-rx)} {f(cy)}Z"
            f"M{f(cx-irx)} {f(cy)}A{irx} {iry} 0 1 1 {f(cx+irx)} {f(cy)}A{irx} {iry} 0 1 1 {f(cx-irx)} {f(cy)}Z")
LET = {}
LET["O"] = (102, ring(51,50,51,51,35,37), "ring")
# R
LET["R"] = (76, "M0 0H38A30 30 0 0 1 38 60H0Z M16 16V44H38A14 14 0 0 0 38 16Z|M0 56H16V100H0Z M31.6 52H49.6L76 100H58Z", "R")
# I
LET["I"] = (16, "M0 0H16V100H0Z", "I")
# G
LET["G"] = (102, "M98.7 32A51 51 0 1 0 102 49H56V63H83.6A35 36 0 1 1 81.3 32Z", "G")
LET["N"] = (76, "M0 0H18.5L60 72.2V0H76V100H57.5L16 27.8V100H0Z", "N")
LET["A"] = (92, "M0 100L36 0H56L92 100H75L66.4 76H25.6L17 100Z M33 62H59L46 24Z", "A")
LET["L"] = (62, "M0 0H16V86H62V100H0Z", "L")
LET["E"] = (62, "M0 0H62V14H16V43H54V57H16V86H62V100H0Z", "E")
LET["Z"] = (78, "M0 0H78V16L22 84H78V100H0V84L56 16H0Z", "Z")
# fix A: use evenodd for counter
EVEN = {"O","R","A","G"}

def word(seq, gaps, o_mark=False, x0=0):
    """seq letters; gaps[i] after letter i (None = word space handled in gaps). returns (paths, width)"""
    x=x0; out=[]
    for i,ch in enumerate(seq):
        w,d,_ = LET[ch]
        out.append((ch,x,w,d))
        x += w + (gaps[i] if i < len(gaps) else 0)
    return out, x - (gaps[len(seq)-1] if len(gaps)>=len(seq) else 0)

ORIG = "ORIGINAL"; ZONE="ZONE"
G_ORIG=[12,14,13,14,18,8,5]
G_ZONE=[12,12,18]
WORDSP=58
def build_wordmark(o_mode="ring"):
    """returns list of (kind, x, d, w) for full ORIGINAL ZONE and total width"""
    items=[]; x=0
    for i,ch in enumerate(ORIG):
        w,d,_=LET[ch]; items.append((ch,x,w,d)); x+=w+(G_ORIG[i] if i<len(G_ORIG) else 0)
    x+=WORDSP
    zs=x
    for i,ch in enumerate(ZONE):
        w,d,_=LET[ch]
        if ch=="O" and o_mode=="mark": w=102
        items.append((ch+"_z" if ch=="O" else ch,x,w,d)); x+=w+(G_ZONE[i] if i<len(G_ZONE) else 0)
    return items, x, zs

def letters_svg(items, color, o_mode, ty=0, sc=1.0, tx=0):
    parts=[]
    for ch,x,w,d in items:
        if ch=="O_z" and o_mode=="mark":
            U,V,Z=symbol_parts(c=128,r=124,d=48,g=22)
            s=102/248
            parts.append(f'<g transform="translate({f(x)} {f(50-128*s)}) scale({f(s)}) translate(0 0)"><path fill="{color}" d="{U}"/><path fill="{color}" d="{V}"/></g>'.replace('translate(0 0)',''))
            continue
        key=ch.replace("_z","")
        for j,dd in enumerate(LET[key][1].split("|")):
            rule=' fill-rule="evenodd"' if (key in EVEN and j==0) else ""
            parts.append(f'<path{rule} fill="{color}" transform="translate({f(x)} 0)" d="{dd}"/>')
    return "\n".join(parts)

def svg(vb, body, title, extra=""):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" role="img" aria-label="{title}"{extra}>\n<title>{title}</title>\n{body}\n</svg>\n'

def wordmark_svg(color, o_mode="ring", name="Original Zone"):
    items,wd,zs=build_wordmark(o_mode)
    return svg(f"-1 -2 {f(wd+2)} 104", letters_svg(items,color,o_mode), name+" wordmark"), wd

def symbol_svg(u,v,ch=None, g=20, bg=None, pad=0, title="Original Zone symbol", d=48):
    U,V,Z=symbol_parts(g=g, d=d)
    body=""
    if bg: body+=f'<rect x="{-pad}" y="{-pad}" width="{256+2*pad}" height="{256+2*pad}" fill="{bg}"/>'
    if ch: body+=f'<path fill="{ch}" d="{Z}"/>'
    body+=f'<path fill="{u}" d="{U}"/><path fill="{v}" d="{V}"/>'
    return svg(f"{-pad} {-pad} {256+2*pad} {256+2*pad}", body, title)

def lockup_h(u,v,ch,word_color,o_mode="ring",title="Original Zone logo"):
    items,wd,zs=build_wordmark(o_mode)
    s=1.12
    U,V,Z=symbol_parts()
    gap=60
    wm=f'<g transform="translate({256+gap} {f(128-50*s)}) scale({s})">{letters_svg(items,word_color,o_mode)}</g>'
    sym=(f'<path fill="{ch}" d="{Z}"/>' if ch else "")+f'<path fill="{u}" d="{U}"/><path fill="{v}" d="{V}"/>'
    total=256+gap+wd*s
    return svg(f"0 0 {f(total)} 256", sym+wm, title), total

def lockup_stacked(u,v,ch,word_color,title="Original Zone stacked logo"):
    # symbol over ORIGINAL / ZONE (justified)
    U,V,Z=symbol_parts()
    items=[];x=0
    for i,chh in enumerate(ORIG):
        w,d,_=LET[chh]; items.append((chh,x,w,d)); x+=w+(G_ORIG[i] if i<len(G_ORIG) else 0)
    W1=x-0
    zi=[];x=0
    for i,chh in enumerate(ZONE):
        w,d,_=LET[chh]; zi.append((chh,x,w,d)); x+=w+(G_ZONE[i] if i<len(G_ZONE) else 0)
    W2=x
    s2=W1/W2
    sw=256
    sx=(W1-sw)/2
    ytop=0
    sym=f'<g transform="translate({f(sx)} 0)">'+(f'<path fill="{ch}" d="{Z}"/>' if ch else "")+f'<path fill="{u}" d="{U}"/><path fill="{v}" d="{V}"/></g>'
    y1=256+60
    l1=f'<g transform="translate(0 {y1})">{letters_svg(items,word_color,"ring")}</g>'
    y2=y1+100+34
    l2=f'<g transform="translate(0 {y2}) scale({f(s2)})">{letters_svg(zi,word_color,"ring")}</g>'
    H=y2+100*s2+2
    return svg(f"0 -2 {f(W1)} {f(H+2)}", sym+l1+l2, title), W1, H

def write(name, content):
    open(os.path.join(OUT,name),"w",encoding="utf-8").write(content)


def tile(g,d,scale,rx):
    U,V,Z=symbol_parts(g=g,d=d)
    t=f"translate(128 128) scale({scale}) translate(-128 -128)"
    body=(f'<rect width="256" height="256" rx="{rx}" fill="{BLACK}"/>'
          f'<g transform="{t}"><path fill="{WHITE}" d="{U}"/><path fill="{LIME}" d="{V}"/></g>')
    return svg("0 0 256 256", body, "Original Zone icon")

def export():
    import glob
    for p in glob.glob(OUT+"/*.svg"): os.remove(p)
    # symbols (accent version = lime channel; on-dark uses white pieces)
    write("symbol-black.svg", symbol_svg(BLACK,BLACK))
    write("symbol-white.svg", symbol_svg(WHITE,WHITE))
    write("symbol-duotone.svg", symbol_svg(BLACK,GREY))
    write("symbol-accent-on-dark.svg", symbol_svg(WHITE,LIME))
    write("symbol-small-black.svg", symbol_svg(BLACK,BLACK,g=34,d=50))
    write("symbol-small-white.svg", symbol_svg(WHITE,WHITE,g=34,d=50))
    write("favicon.svg", tile(g=34,d=50,scale=.88,rx=56))
    write("app-icon.svg", tile(g=24,d=48,scale=.62,rx=0))
    # wordmarks
    for n,c in (("black",BLACK),("white",WHITE)):
        s,_=wordmark_svg(c); write(f"wordmark-{n}.svg",s)
    # lockups
    for n,(u,v,ch,w) in {"black":(BLACK,BLACK,None,BLACK),"white":(WHITE,WHITE,None,WHITE),
                         "accent-on-dark":(WHITE,LIME,None,WHITE)}.items():
        s,_=lockup_h(u,v,ch,w); write(f"lockup-horizontal-{n}.svg",s)
        s,_,_=lockup_stacked(u,v,ch,w); write(f"lockup-stacked-{n}.svg",s)
    print("exported", len(os.listdir(OUT)))
if __name__=="__main__": export()
