"""Reads the brochure's HTML pages and writes content.<lang>.json for the Word builder, plus cropped screen illustrations.
Run: python extract.py   (needs Google Chrome and Pillow)"""
import json, os, re, subprocess, sys, tempfile
from html.parser import HTMLParser
HERE = os.path.dirname(os.path.abspath(__file__))
PAGES = os.path.join(HERE, "..", "pages")
CHROME = os.environ.get("CHROME", r"C:\Program Files\Google\Chrome\Application\chrome.exe")
ORDER = ["p01-02", "p03-04", "p05-06", "p07-08-modules", "p09-10-extra", "p07-08"]
VOID = {"br", "img", "meta", "link", "input", "hr", "path", "circle", "rect", "line", "polyline", "polygon", "use"}
INLINE = {"b", "strong", "span", "i", "em", "small", "a", "label"}

class Node:
    def __init__(s, tag, attrs, parent): s.tag = tag; s.cls = set((dict(attrs).get("class") or "").split()); s.attrs = dict(attrs); s.kids = []; s.parent = parent
class Tree(HTMLParser):
    def __init__(s): super().__init__(convert_charrefs=True); s.root = Node("root", [], None); s.cur = s.root; s.skip = 0
    def handle_starttag(s, tag, attrs):
        if tag in ("style", "script", "svg", "template", "title"): s.skip += 1; return
        if s.skip: return
        n = Node(tag, attrs, s.cur); s.cur.kids.append(n)
        if tag not in VOID: s.cur = n
    def handle_endtag(s, tag):
        if tag in ("style", "script", "svg", "template", "title"): s.skip -= 1; return
        if s.skip or tag in VOID: return
        n = s.cur
        while n and n.tag != tag: n = n.parent
        if n and n.parent: s.cur = n.parent
    def handle_data(s, d):
        if not s.skip: s.cur.kids.append(d)
def parse(path):
    t = Tree(); t.feed(open(path, encoding="utf-8").read()); return t.root
def find(n, pred):
    for k in n.kids:
        if isinstance(k, Node):
            if pred(k): yield k
            yield from find(k, pred)
def cls(n, c): return c in n.cls
def blocky(n): return any(isinstance(k, Node) and k.tag not in INLINE for k in n.kids)
def runs(nodes):
    out = []
    def add(t, b=False):
        if t: out.append({"x": t, "b": b})
    def rec(n, b):
        for k in n.kids:
            if isinstance(k, str): add(k, b)
            elif k.tag == "br": add(" ", b)
            elif k.tag in ("b", "strong") or cls(k, "big"): rec(k, True)
            else:
                if out and not out[-1]["x"].endswith(" "): add(" ", b)
                rec(k, b)
                add(" ", b)
    for n in nodes:
        if isinstance(n, str): add(n)
        else: rec(Node("x", [], None) if False else n, False) if n.tag == "x" else rec(wrap(n), False)
    # normalise whitespace
    res = []
    for r in out:
        x = re.sub(r"\s+", " ", r["x"])
        if res and res[-1]["b"] == r["b"]: res[-1]["x"] += x
        else: res.append({"x": x, "b": r["b"]})
    txt = "".join(r["x"] for r in res).strip()
    if not txt: return []
    if res: res[0]["x"] = res[0]["x"].lstrip(); res[-1]["x"] = res[-1]["x"].rstrip()
    return [r for r in res if r["x"]]
def wrap(n):
    w = Node("x", [], None); w.kids = [n] if n.tag in INLINE else n.kids; return w if n.tag not in INLINE else w
def text(n): return re.sub(r"\s+", " ", "".join(r["x"] for r in runs([n]))).strip()
def para(kind, nodes):
    r = runs(nodes); return {"t": kind, "r": r} if r else None

SKIP = {"folio", "rail", "iconbox"}
def leafkind(n):
    c = n.cls
    if n.tag == "h1": return "title"
    if n.tag == "h2": return "title"
    if n.tag in ("h3", "h4"): return "h3"
    if "eyebrow" in c: return "eyebrow"
    if c & {"lead", "sub", "intro"}: return "lead"
    if c & {"cap", "shotnote", "note", "src", "foot", "status", "tag"}: return "note"
    if n.tag == "li": return "bullet"
    if c & {"pill", "chip"}: return "tag"
    return "p"

def walk(n, out, ctx):
    if isinstance(n, str): return
    c = n.cls
    if n.tag in ("head", "meta") or c & SKIP or n.tag == "footer": return
    if c & {"ill"}: out.append({"t": "img", "key": ctx["ill"].pop(0) if ctx["ill"] else None}); return
    if c & {"shot"}: out.append({"t": "img", "key": ctx["shot"]}); return
    if "chain" in c: out.append(para("p", [Node_text(" · ".join(text(k) for k in n.kids if isinstance(k, Node)))])); return
    if "facts" in c:
        cells = []
        for f in [k for k in n.kids if isinstance(k, Node)]:
            big = next(find(f, lambda x: cls(x, "big")), None)
            body = next(find(f, lambda x: x.tag == "p"), None)
            cells.append({"big": text(big) if big else "", "p": text(body) if body else ""})
        out.append({"t": "facts", "cells": cells}); return
    if "dia" in c:
        out.append({"t": "h3", "r": [{"x": text(next(find(n, lambda x: cls(x, "dia-top")))), "b": False}]})
        rows = []
        for ln in find(n, lambda x: cls(x, "lane")):
            ds = [k for k in ln.kids if isinstance(k, Node)]
            rows.append([text(ds[0]), text(ds[-1])])
        out.append({"t": "table", "rows": rows, "cols": [40, 60], "plain": True})
        cap = next(find(n, lambda x: cls(x, "dia-cap")), None)
        if cap: out.append(para("note", [cap]))
        return
    if "grp" in c and ctx.get("dir") is not None:
        h = next(find(n, lambda x: x.tag == "h2")); sm = next(find(n, lambda x: x.tag == "small"), None)
        rows = []
        for li in find(n, lambda x: x.tag == "li"):
            nm = next(find(li, lambda x: cls(x, "n"))); ct = next(find(li, lambda x: cls(x, "c")))
            rows.append([text(nm), text(ct)])
        out.append({"t": "h3", "r": [{"x": text(h), "b": False}]})
        if sm: out.append({"t": "note", "r": [{"x": text(sm), "b": False}]})
        out.append({"t": "table", "rows": rows, "cols": [78, 22], "plain": True}); return
    if "pc" in c:
        h = next(find(n, lambda x: x.tag == "h3"))
        dts = list(find(n, lambda x: x.tag == "dt")); dds = list(find(n, lambda x: x.tag == "dd"))
        out.append({"t": "spec", "title": text(h), "rows": [[text(a), text(b)] for a, b in zip(dts, dds)]}); return
    if "stage" in c:
        h = next(find(n, lambda x: x.tag == "h3")); out.append(para("h3", [h]))
        for p in find(n, lambda x: x.tag == "p"): out.append(para("p", [p]))
        pills = next(find(n, lambda x: cls(x, "pills")), None)
        if pills:
            out.append({"t": "tag", "r": [{"x": " · ".join(text(k) for k in pills.kids if isinstance(k, Node)), "b": False}]})
        return
    if "band" in c and any(cls(k, "band-h") for k in n.kids if isinstance(k, Node)):
        hd = next(k for k in n.kids if isinstance(k, Node) and cls(k, "band-h"))
        title = text(next(find(hd, lambda x: x.tag == "h3"))); cnt = text(next(find(hd, lambda x: cls(x, "count")), Node("x", [], None)))
        items = []
        for it in find(n, lambda x: cls(x, "item")):
            d = [k for k in it.kids if isinstance(k, Node) and k.tag != "span" or (isinstance(k, Node) and not cls(k, "icon"))]
            body = next((k for k in it.kids if isinstance(k, Node) and not cls(k, "icon")), None)
            b = next(find(body, lambda x: x.tag == "b"), None); sp = next(find(body, lambda x: cls(x, "d")), None)
            items.append([text(b) if b else "", text(sp) if sp else ""])
        out.append({"t": "band", "title": title, "count": cnt, "items": items}); return
    kids = [k for k in n.kids]
    cardlike = [k for k in kids if isinstance(k, Node) and (k.cls & {"card", "c6", "node"})]
    others = [k for k in kids if isinstance(k, Node) and k not in cardlike and (text(k) or blocky(k))]
    if len(cardlike) >= 2 and not others:
        cells = []
        for k in cardlike:
            sub = []; 
            for g in k.kids: walk(g, sub, ctx)
            cells.append(sub)
        out.append({"t": "cards", "cells": cells, "cols": {2: 2, 3: 3, 4: 2, 6: 3, 8: 4}.get(len(cells), 3)}); return
    if n.tag in ("section", "div", "article", "header", "ul", "ol", "figure", "body", "html", "root", "li", "p", "h1", "h2", "h3", "h4", "label", "footer") or True:
        if n.tag in ("h1", "h2", "h3", "h4", "p", "li") or not blocky(n) and n.tag not in ("ul", "ol", "section", "body", "html", "root"):
            # a leaf block, unless it is a bare wrapper of an inline-only label inside an illustration
            e = para(leafkind(n), [n] if n.tag in INLINE else [wrapnode(n)])
            if e: out.append(e)
            return
        buf = []
        def flush():
            if buf:
                e = para("p", [wrapnodes(buf)])
                if e: out.append(e)
                buf.clear()
        for k in kids:
            if isinstance(k, str) or k.tag in INLINE or k.tag == "br":
                buf.append(k)
            else:
                flush(); walk(k, out, ctx)
        flush()
def wrapnode(n): return n
def wrapnodes(ns):
    w = Node("x", [], None); w.kids = list(ns); return w
def Node_text(s):
    w = Node("x", [], None); w.kids = [s]; return w

def extract(lang):
    out = []
    for i, p in enumerate(ORDER):
        root = parse(os.path.join(PAGES, p, "index.%s.html" % lang))
        secs = list(find(root, lambda x: x.tag == "section" and cls(x, "page")))
        for s in secs:
            part = []
            ctx = {"ill": ["cover-ill"] if p == "p01-02" and not any(o.get("sec") == "cover" for o in out) else (["dm-ill"] if p == "p07-08" else []), "shot": "med-shot", "dir": 1 if p == "p07-08-modules" else None}
            for k in s.kids: walk(k, part, ctx)
            part = [e for e in part if e]
            if p == "p07-08-modules":
                tail = [b for b in part if b["t"] in ("p", "note") and ("40" in "".join(r["x"] for r in b["r"]) and "261" in "".join(r["x"] for r in b["r"]) or "".join(r["x"] for r in b["r"]).startswith(("Source", "Quelle")))]
                part = [b for b in part if b not in tail] + tail
            if p == "p09-10-extra":
                seen = 0
                for b in part:
                    if b["t"] == "title":
                        seen += 1
                        if seen > 1: b["t"] = "h3"
            dark = "navy" in s.cls and not any(b["t"] in ("cards", "table", "band") for b in part)
            out.append({"page": p, "dark": dark, "blocks": part})
    return out

def crops():
    """Screenshot each page with Chrome at 3x and crop the illustrations."""
    from PIL import Image
    want = {"p01-02": [(".ill", "cover-ill")], "p03-04": [(".shot", "med-shot")], "p07-08": [(".ill", "dm-ill")]}
    for lang in ("en", "fr"):
        for p, items in want.items():
            src = open(os.path.join(PAGES, p, "index.%s.html" % lang), encoding="utf-8").read()
            base = "file:///" + os.path.abspath(os.path.join(PAGES, p)).replace("\\", "/") + "/"
            js = "<script>window.addEventListener('load',function(){var r={};%s;var e=document.createElement('pre');e.id='rects';e.textContent=JSON.stringify(r);document.body.appendChild(e)})</script>" % ";".join(
                "var el=document.querySelector('%s');var b=el.getBoundingClientRect();r['%s']=[b.left+scrollX,b.top+scrollY,b.width,b.height]" % (sel, key) for sel, key in items)
            tmp = os.path.join(tempfile.gettempdir(), "mc_%s_%s.html" % (p, lang))
            open(tmp, "w", encoding="utf-8").write(src.replace("<head>", "<head><base href=\"%s\">" % base, 1).replace("</body>", js + "</body>"))
            uri = "file:///" + tmp.replace("\\", "/")
            dom = subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--window-size=900,2600", "--virtual-time-budget=4000", "--dump-dom", uri], capture_output=True, text=True, encoding="utf-8").stdout
            rects = json.loads(re.search(r'<pre id="rects">(.*?)</pre>', dom, re.S).group(1))
            shot = os.path.join(tempfile.gettempdir(), "mc_%s_%s.png" % (p, lang))
            subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--window-size=900,2600", "--force-device-scale-factor=3", "--virtual-time-budget=4000", "--screenshot=" + shot, uri], capture_output=True)
            im = Image.open(shot)
            for key, (x, y, w, h) in rects.items():
                im.crop((int(x * 3), int(y * 3), int((x + w) * 3), int((y + h) * 3))).save(os.path.join(HERE, "img", "%s.%s.png" % (key, lang)))
            print("cropped", p, lang, list(rects))

if __name__ == "__main__":
    for lang in ("en", "fr"):
        data = extract(lang)
        json.dump(data, open(os.path.join(HERE, "content.%s.json" % lang), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print(lang, sum(len(s["blocks"]) for s in data), "blocks")
    if "--no-images" not in sys.argv: crops()
