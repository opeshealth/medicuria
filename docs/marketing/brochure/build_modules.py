"""Writes the two-page module directory (pages 7 and 8) from the app's own catalogue, in English and French.
Run: python build_modules.py"""
import json, os, html
HERE = os.path.dirname(os.path.abspath(__file__))
CAT = json.load(open(os.path.join(HERE, "..", "..", "..", "apps", "web", "lib", "app-shell", "catalog.json"), encoding="utf-8"))
REG = json.load(open(os.path.join(HERE, "..", "..", "..", "registers", "canonical-screens.json"), encoding="utf-8"))["screens"]
COUNT = {}
for _s in REG: COUNT[_s["module"]] = COUNT.get(_s["module"], 0) + 1
ICON = {  # flat 24x24 line icons, 1.6 stroke, drawn by CSS .icon svg
 "patient-access": '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M19 8v6M16 11h6"/>',
 "clinical": '<path d="M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z"/>',
 "diagnostics": '<path d="M9 3h6M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2.2h12.4A1.5 1.5 0 0 0 19.5 19L14 9V3"/><path d="M7.5 14h9"/>',
 "support": '<path d="M2 6h11v10H2zM13 9h4l4 4v3h-8"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
 "revenue": '<path d="M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l2-3h12"/><circle cx="16" cy="13.5" r="1.2"/>',
 "workforce": '<circle cx="9" cy="8" r="3.3"/><path d="M2.5 20c0-3.5 2.8-5.5 6.5-5.5s6.5 2 6.5 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14.3c2.6 0 4.5 1.6 4.5 4.2"/>',
 "platform": '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
}
TXT = {
 "en": dict(eyebrow="The platform", t1="Forty modules, one system", lead="Every module opens inside the same role-based workspace. Each person sees only the modules their role needs.",
            mod="modules", scr="screens", t2="The platform, continued", lead2="Money, people and the shared services that keep every workspace running.",
            foot="Source: the module and screen register. Counts are designed screens, not a statement of acceptance. Twelve shared screens, such as sign-in and help, are in the 261 but belong to no single module.", total="40 modules · 261 screens · English and French", p1="Medicuria | medicuria.com | 7", p2="Medicuria | medicuria.com | 8"),
 "fr": dict(eyebrow="La plateforme", t1="Quarante modules, un seul système", lead="Chaque module s’ouvre dans le même espace de travail par rôle. Chaque personne ne voit que les modules dont son rôle a besoin.",
            mod="modules", scr="écrans", t2="La plateforme, suite", lead2="Les finances, les équipes et les services communs qui font tourner chaque espace de travail.",
            foot="Source : le registre des modules et des écrans. Les chiffres comptent des écrans conçus, pas une déclaration d’acceptation. Douze écrans communs, comme la connexion et l’aide, sont dans les 261 mais n’appartiennent à aucun module.", total="40 modules · 261 écrans · anglais et français", p1="Medicuria | medicuria.com | 7", p2="Medicuria | medicuria.com | 8"),
}
STYLE = """
.dir h1{font-size:var(--t-2xl);margin:2mm 0 3mm}
.dir .lead{font-size:var(--t-lg);color:var(--muted);max-width:175mm;margin-bottom:var(--s3);line-height:1.35}
.dir .cols{display:grid;grid-template-columns:1fr 1fr;gap:var(--s3) var(--s4);align-items:start}
.dir .stack{display:grid;gap:var(--s3)}
.dir .grp{border-top:.6mm solid var(--navy);padding-top:var(--s2)}
.dir .gh{display:flex;align-items:center;gap:var(--s2);margin-bottom:var(--s1)}
.dir .gh h2{font-size:var(--t-lg);margin:0;line-height:1.15}
.dir .gh small{display:block;font-family:var(--sans);font-size:var(--t-sm);color:var(--muted)}
.dir ul{list-style:none}
.dir li{display:flex;align-items:center;gap:var(--s2);padding:2.5mm 0;border-bottom:.3mm solid var(--line);font-size:var(--t-md);color:var(--navy);font-weight:600}
.dir li:last-child{border-bottom:0}
.dir li .icon{width:7mm;height:7mm;flex:none}
.dir li .icon svg{width:4.4mm;height:4.4mm}
.dir li span.n{flex:1}
.dir li span.c{font-weight:400;font-size:var(--t-sm);color:var(--muted);white-space:nowrap}
.dir .total{margin-top:var(--s3);padding:var(--s2) var(--s3);background:var(--navy);color:#fff;border-radius:var(--radius);font-size:var(--t-lg);font-family:var(--serif)}
.dir .src{margin-top:var(--s2);font-size:var(--t-xs);color:var(--muted)}
.dir .gh .icon{width:10mm;height:10mm}
"""
def svg(path): return '<svg viewBox="0 0 24 24" aria-hidden="true">%s</svg>' % path
def group(g, lang, t):
    mods = g["modules"]
    rows = "".join('<li><span class="icon">%s</span><span class="n">%s</span><span class="c">%d %s</span></li>' % (svg(ICON[g["id"]]), html.escape(m[lang]), COUNT.get(m["id"], 0), t["scr"]) for m in mods)
    return '<section class="grp"><div class="gh"><span class="icon">%s</span><div><h2>%s</h2><small>%d %s</small></div></div><ul>%s</ul></section>' % (svg(ICON[g["id"]]), html.escape(g[lang]), len(mods), t["mod"], rows)
def page(lang, groups_left, groups_right, title, lead, mist, folio, extra=""):
    t = TXT[lang]
    return ('<section class="page dir%s"><div class="eyebrow">%s</div><h1>%s</h1><p class="lead">%s</p><div class="cols"><div class="stack">%s%s</div><div class="stack">%s</div></div>'
            '<footer class="folio"><img src="../../shared/brand/medicuria-logo.svg" alt="Medicuria"><span>%s</span></footer></section>') % (
            " mist" if mist else "", t["eyebrow"], title, lead, "".join(group(g, lang, t) for g in groups_left), extra, "".join(group(g, lang, t) for g in groups_right), folio)
by = {g["id"]: g for g in CAT["groups"]}
os.makedirs(os.path.join(HERE, "pages", "p07-08-modules"), exist_ok=True)
for lang in ("en", "fr"):
    t = TXT[lang]
    p1 = page(lang, [by["patient-access"], by["clinical"]], [by["diagnostics"], by["support"]], t["t1"], t["lead"], False, t["p1"])
    p2 = page(lang, [by["revenue"], by["workforce"]], [by["platform"]], t["t2"], t["lead2"], True, t["p2"],
              '<div class="total">%s</div><p class="src">%s</p>' % (t["total"], t["foot"]))
    doc = '<!DOCTYPE html><html lang="%s"><head><meta charset="utf-8"><title>Medicuria brochure, modules</title><link rel="stylesheet" href="../../shared/brochure.css"><style>%s</style></head><body>%s%s</body></html>' % (lang, STYLE, p1, p2)
    open(os.path.join(HERE, "pages", "p07-08-modules", "index.%s.html" % lang), "w", encoding="utf-8").write(doc)
print("written")
