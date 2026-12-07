"""Writes pages 9 and 10 (specialty packages, shared workspace) in English and French from the app's own files.
Run: python build_extra.py"""
import json, os, re, html
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..", "..")
CAT = json.load(open(os.path.join(ROOT, "apps", "web", "lib", "app-shell", "catalog.json"), encoding="utf-8"))
PKG = open(os.path.join(ROOT, "apps", "web", "lib", "specialty", "package-screens.ts"), encoding="utf-8").read()
G = r'\{\s*en:\s*"([^"]+)",\s*fr:\s*"([^"]+)"'
packages = []
for blk in re.split(r'\n  \{\n    prefix:', PKG)[1:]:
    head = re.search(r'"(M17-P\d+)",\s*code:\s*"(\w+)",\s*en:\s*"([^"]+)",\s*fr:\s*"([^"]+)"', blk)
    first = {}
    for key in ("assessmentGroups", "treatmentGroups", "followupGroups"):
        m = re.search(key + r':\s*\[\s*' + G, blk)
        first[key] = (m.group(1), m.group(2))
    packages.append(dict(code=head.group(2), en=head.group(3), fr=head.group(4), **first))
assert len(packages) == 8, len(packages)

def svg(p): return '<svg viewBox="0 0 24 24" aria-hidden="true">%s</svg>' % p
PK_ICON = {
 "OBSTETRICS": '<circle cx="12" cy="6" r="3"/><path d="M8 21v-5a4 4 0 0 1 8 0v5"/><path d="M10 12.5c0 2 1 3.5 2 3.5"/>',
 "PEDIATRICS": '<circle cx="12" cy="9" r="5"/><path d="M10 8.5h.01M14 8.5h.01M10 11c.6.8 1.2 1 2 1s1.4-.2 2-1"/><path d="M6 21c0-3 2.7-5 6-5s6 2 6 5"/>',
 "CARDIOLOGY": '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.600-7 10-7 10z"/>',
 "DENTISTRY": '<path d="M7 4c-2 0-3.500 1.600-3.500 4 0 3 1.500 4 2 7 .3 2 .8 5 2 5s1.200-3 2-4c.4-.6 1-.6 1.500 0 .8 1 .8 4 2 4s1.700-3 2-5c.5-3 2-4 2-7 0-2.400-1.500-4-3.500-4-1.500 0-2 .8-3 .8S8.500 4 7 4z"/>',
 "DERMATOLOGY": '<path d="M12 3c3 4 6 6.500 6 10.500a6 6 0 0 1-12 0C6 9.500 9 7 12 3z"/><path d="M9.500 14a2.500 2.500 0 0 0 2.500 2.500"/>',
 "ENDOCRINOLOGY": '<path d="M4 20 20 4"/><path d="M8 4h4M4 8v4M12 20h4M20 12v4"/><circle cx="12" cy="12" r="2"/>',
 "ONCOLOGY": '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="0.8"/>',
 "REHABILITATION": '<circle cx="14" cy="5" r="2"/><path d="M9 21l2-6 3 1 2 5M11 15l-1-5 5-1 2 3"/>',
}
UI = {
 "flow": '<path d="M5 12h14M13 6l6 6-6 6"/>',
 "key": '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>',
 "shield": '<path d="M12 3l8 3v6c0 4.500-3.400 8-8 9-4.600-1-8-4.500-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
 "lock": '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
 "home": '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
 "search": '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
 "gear": '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
 "help": '<circle cx="12" cy="12" r="9"/><path d="M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.400-1 .9-1 1.700M12 17h.01"/>',
 "deny": '<circle cx="12" cy="12" r="9"/><path d="M5.500 5.500l13 13"/>',
 "alert": '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>',
 "wifi": '<path d="M2 9a15 15 0 0 1 20 0M5 12.500a10 10 0 0 1 14 0M8.500 16a5 5 0 0 1 7 0"/><path d="M12 19.500h.01"/>',
 "page": '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 13h6M9 17h4"/>',
 "id": '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M6 16c.5-1.500 1.700-2 3-2s2.500.5 3 2M14 10h4M14 13h3"/>',
 "clock": '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 "check": '<path d="M5 12l5 5L20 7"/>',
 "globe": '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.500 3 14.500 0 18M12 3c-3 3.500-3 14.500 0 18"/>',
}
SHARED_ICON = ["key", "shield", "id", "home", "search", "gear", "lock", "deny", "alert", "wifi", "help", "page"]
# shared screens keyed by id order in the catalogue (G-S01..G-S12)
SH = {s["id"]: s for s in CAT["shared"]["screens"]}
GROUPS = [  # (id in TXT, [screen ids])
 ("in", ["G-S01", "G-S02", "G-S03", "G-S07"]),
 ("work", ["G-S04", "G-S05", "G-S06", "G-S11"]),
 ("wrong", ["G-S08", "G-S09", "G-S10", "G-S12"]),
]
SH_ICON = {"G-S01": "key", "G-S02": "shield", "G-S03": "id", "G-S04": "home", "G-S05": "search", "G-S06": "gear",
           "G-S07": "lock", "G-S08": "deny", "G-S09": "alert", "G-S10": "wifi", "G-S11": "help", "G-S12": "page"}
TXT = {
 "en": dict(
  e1="Specialty care", h1="Eight specialties, one record",
  l1="Each specialty has assessment, treatment and follow-up screens in the same patient record.",
  st=["Assessment", "Treatment", "Follow-up"],
  flow_h="How a specialty episode runs", flow=["Enrol the patient", "Assess", "Treat", "Follow up", "Review outcome and close"],
  flow_note="Four shared screens sit around the eight packages: worklist, enrolment, longitudinal overview, and outcome and closure.",
  gate_h="Set by your clinical leads", gate="Scores, ranges and protocols are set by each hospital. The specialty modules await independent clinical review and stay off until your clinical leads authorise them. Medicuria claims no clinical validation.",
  src1="Source: specialty package definitions and screen register. 8 specialties × 3 stages = 24 screens, plus 4 shared specialty screens = 28.",
  e2="Every workspace", h2="One workspace for everyone",
  l2="Twelve shared screens carry the same safeguards for every role, whichever module a person works in.",
  gh={"in": "Getting in", "work": "Finding and working", "wrong": "When something goes wrong"},
  band_h="Your role decides what you see", band="Each role has a fixed list of permitted actions, kept on the server. A refused request opens its own screen and is recorded in the audit trail.",
  src2="Source: the shared screens in the app catalogue, the app header, and the access-control and audit facts stated on page 6.",
  hdr_h="In every header", hdr=["Patient search", "English | French switch", "Connection status"],
  fo=lambda n: "medicuria.com | %d" % n),
 "fr": dict(
  e1="Soins spécialisés", h1="Huit spécialités, un seul dossier",
  l1="Chaque spécialité a ses écrans d’évaluation, de traitement et de suivi, dans le même dossier.",
  st=["Évaluation", "Traitement", "Suivi"],
  flow_h="Déroulement d’un épisode de spécialité", flow=["Inscrire le patient", "Évaluer", "Traiter", "Suivre", "Revoir le résultat et clôturer"],
  flow_note="Quatre écrans communs entourent les huit modules : liste de travail, inscription, vue longitudinale, résultat et clôture.",
  gate_h="Réglé par vos responsables cliniques", gate="Les scores, les plages et les protocoles sont fixés par chaque hôpital. Les modules de spécialités attendent une revue clinique indépendante et restent désactivés tant que vos responsables cliniques ne les autorisent pas. Medicuria ne revendique aucune validation clinique.",
  src1="Source : définitions des spécialités et registre des écrans. 8 spécialités × 3 étapes = 24 écrans, plus 4 écrans communs = 28.",
  e2="Chaque espace de travail", h2="Un espace de travail pour tous",
  l2="Douze écrans communs offrent les mêmes garde-fous à chaque rôle, quel que soit le module utilisé.",
  gh={"in": "Se connecter", "work": "Trouver et travailler", "wrong": "Quand quelque chose ne va pas"},
  band_h="Votre rôle décide de ce que vous voyez", band="Chaque rôle a une liste fixe d’actions permises, conservée sur le serveur. Une demande refusée ouvre son propre écran et est consignée dans la piste d’audit.",
  src2="Source : les écrans communs du catalogue de l’application, l’en-tête de l’application, et les faits d’accès et d’audit énoncés page 6.",
  hdr_h="Dans chaque en-tête", hdr=["Recherche de patient", "Bascule EN | FR", "État de la connexion"],
  fo=lambda n: "medicuria.com | %d" % n),
}
STYLE = """
.x .eyebrow{margin-bottom:var(--s1)}
.x h1{font-size:var(--t-2xl);margin:2mm 0 3mm}
.x .lead{font-size:var(--t-lg);color:var(--muted);max-width:none;line-height:1.35;margin-bottom:var(--s2)}
.pk{display:grid;grid-template-columns:1fr 1fr;gap:var(--s1) var(--s2)}
.pc{border:.3mm solid var(--line);border-radius:var(--radius);padding:var(--s1) var(--s2) var(--s2);background:#fff}
.pc .t{display:flex;align-items:center;gap:var(--s2);margin-bottom:1mm}
.pc h3{font-family:var(--sans);font-weight:600;font-size:var(--t-md);line-height:1.15;color:var(--navy)}
.pc dl{display:grid;grid-template-columns:23mm 1fr;gap:1.2mm var(--s1);font-size:var(--t-sm);line-height:1.3}
.pc dt{color:var(--blue);font-weight:600}
.pc dd{color:var(--muted)}
.icon.sm{width:7mm;height:7mm;flex:none}.icon.sm svg{width:5.2mm;height:5.2mm}
.flow{margin-top:var(--s3);background:var(--navy);color:#fff;border-radius:var(--radius);padding:var(--s2) var(--s3)}
.flow h3{font-family:var(--serif);font-weight:400;font-size:var(--t-lg);color:#fff;margin-bottom:var(--s1)}
.steps{display:grid;grid-template-columns:repeat(5,1fr);gap:var(--s1)}
.step{border:.3mm solid #2C4A69;border-radius:var(--radius);padding:var(--s1) var(--s2);font-size:var(--t-sm);color:#fff;line-height:1.25}
.step b{display:block;font-size:var(--t-xs);color:#B9C8D6;font-weight:600;margin-bottom:.5mm}
.flow p{font-size:var(--t-sm);color:#B9C8D6;margin-top:var(--s1);max-width:none}
.gate{display:grid;grid-template-columns:9mm 1fr;gap:var(--s2);align-items:start;margin-top:var(--s2);border-top:.3mm solid var(--line);padding-top:var(--s2)}
.gate b{display:block;font-family:var(--serif);font-weight:400;font-size:var(--t-lg);margin-bottom:1mm;color:var(--navy)}
.gate p{font-size:var(--t-md);color:var(--muted);max-width:none;line-height:1.35}
.src{margin-top:var(--s2);font-size:var(--t-xs);color:var(--muted);max-width:none}
.sg{display:grid;gap:var(--s3)}
.sgrp{border-top:.6mm solid var(--navy);padding-top:var(--s2)}
.sgrp h2{font-size:var(--t-lg);margin-bottom:var(--s1)}
.sgrp ul{list-style:none;display:grid;grid-template-columns:1fr 1fr;gap:0 var(--s4)}
.sgrp li{display:flex;align-items:center;gap:var(--s2);padding:4.6mm 0;border-bottom:.3mm solid var(--line);font-size:var(--t-md);font-weight:600;color:var(--navy);line-height:1.25}
.sgrp li .id{font-weight:400;font-size:var(--t-xs);color:var(--muted)}
.hdr{margin-top:var(--s3);border-top:.3mm solid var(--line);padding-top:var(--s2)}
.hdr h3{font-family:var(--serif);font-weight:400;font-size:var(--t-lg);color:var(--navy);margin-bottom:var(--s2)}
.hdr ul{list-style:none;display:grid;grid-template-columns:repeat(3,1fr);gap:var(--s2)}
.hdr li{display:flex;align-items:center;gap:var(--s2);font-size:var(--t-md);font-weight:600;color:var(--navy)}
.band{margin-top:var(--s3);background:var(--navy);border-radius:var(--radius);padding:var(--s3);display:grid;grid-template-columns:9mm 1fr;gap:var(--s2);align-items:start}
.band .icon{background:none;color:#fff}
.band h3{font-family:var(--serif);font-weight:400;font-size:var(--t-lg);color:#fff;margin-bottom:1mm}
.band p{font-size:var(--t-md);color:#B9C8D6;max-width:none;line-height:1.35}
"""
def icon(p, sm=False): return '<span class="icon%s">%s</span>' % (" sm" if sm else "", svg(p))
def folio(lang, n): return '<footer class="folio"><img src="../../shared/brand/medicuria-logo.svg" alt="Medicuria"><span>%s</span></footer>' % TXT[lang]["fo"](n)
def page9(lang):
    t = TXT[lang]; k = {"en": 0, "fr": 1}[lang]
    cards = "".join('<div class="pc"><div class="t">%s<h3>%s</h3></div><dl>%s</dl></div>' % (
        icon(PK_ICON[p["code"]], True), html.escape(p[lang]),
        "".join("<dt>%s</dt><dd>%s</dd>" % (t["st"][i], html.escape(p[key][k])) for i, key in enumerate(("assessmentGroups", "treatmentGroups", "followupGroups"))))
        for p in packages)
    steps = "".join('<div class="step"><b>%d</b>%s</div>' % (i + 1, html.escape(s)) for i, s in enumerate(t["flow"]))
    return ('<section class="page x"><div class="rule-t"></div><div class="eyebrow">%s</div><h1>%s</h1><p class="lead">%s</p><div class="pk">%s</div>'
            '<div class="gate">%s<div><b>%s</b><p>%s</p></div></div><p class="src">%s</p>%s</section>') % (
            t["e1"], t["h1"], t["l1"], cards, icon(UI["shield"]), t["gate_h"], t["gate"], t["src1"], folio(lang, 9))
def page10(lang):
    t = TXT[lang]
    blocks = ""
    for gid, ids in GROUPS:
        lis = "".join('<li>%s<span>%s<br><span class="id">%s</span></span></li>' % (icon(UI[SH_ICON[i]], True), html.escape(SH[i][lang]), "") for i in ids)
        blocks += '<section class="sgrp"><h2>%s</h2><ul>%s</ul></section>' % (t["gh"][gid], lis)
    hdr = '<div class="hdr"><h3>%s</h3><ul>%s</ul></div>' % (t["hdr_h"], "".join('<li>%s<span>%s</span></li>' % (icon(UI[k], True), html.escape(x)) for k, x in zip(("search", "globe", "wifi"), t["hdr"])))
    return ('<section class="page x mist"><div class="rule-t"></div><div class="eyebrow">%s</div><h1>%s</h1><p class="lead">%s</p><div class="sg">%s</div>' + hdr +
            '<div class="band">%s<div><h3>%s</h3><p>%s</p></div></div><p class="src">%s</p>%s</section>') % (
            t["e2"], t["h2"], t["l2"], blocks, icon(UI["lock"]), t["band_h"], t["band"], t["src2"], folio(lang, 10))
out = os.path.join(HERE, "pages", "p09-10-extra")
os.makedirs(out, exist_ok=True)
for lang in ("en", "fr"):
    doc = '<!DOCTYPE html><html lang="%s"><head><meta charset="utf-8"><title>Medicuria brochure, pages 9 and 10</title><link rel="stylesheet" href="../../shared/brochure.css"><style>%s</style></head><body>%s%s</body></html>' % (lang, STYLE, page9(lang), page10(lang))
    open(os.path.join(out, "index.%s.html" % lang), "w", encoding="utf-8").write(doc)
print("written")
