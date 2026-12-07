"""Builds the RELEASE edition of the brochure: the same pages, with the status wording changed to "ready to deploy".
Use it only when the software really is ready to deploy. The default brochure (out/Medicuria-brochure.*) is unchanged.
Run: python build_release_edition.py   (needs Chrome, Node with the docx package on NODE_PATH, Pillow)"""
import os, re, shutil, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__)); P = os.path.join(HERE, "pages"); OUT = os.path.join(HERE, "out")
FILES = [os.path.join(P, "p01-02", "index.%s.html" % l) for l in ("en", "fr")] + [os.path.join(P, "p07-08", "index.%s.html" % l) for l in ("en", "fr")]
R = {
 "en": {
  "status": ("Medicuria is in engineering acceptance and is not certified. The back cover shows what you can run today.",
             "Medicuria is ready to deploy on your own servers. It holds no certification today. The back cover shows how a rollout proceeds."),
  "foot": ("Evaluation and planning guidance. Hospital production use is not yet released: see the back cover.",
           "Planning guidance for a hospital rollout. See the back cover for what is available."),
  "lab": ('<span class="pill">Lab evaluation</span>', '<span class="pill">Ready to use</span>'),
  "mgr": (r'(<h3>The installation manager</h3><span class="pill">)Available to evaluate(</span></div><p>)Build and run it in a lab to inventory a site, save an installation plan and verify signed offline packages\.',
          r'\1Ready to use\2Inventory a site, save an installation plan and verify signed offline packages.'),
  "hosp": ('Deployment in your hospital', 'Ready to deploy',
           "Medicuria is ready to deploy on your own servers. Each hospital completes its own identity, installation, recovery and clinical acceptance steps before go-live."),
  "hosp_re": r'<h3>Use in a hospital</h3><span class="pill solid">.*?</span></div><p>.*?</p>',
  "src_re": r'<p class="src">Status as published in the project README[^<]*</p>'},
 "fr": {
  "status": ("Medicuria est en validation technique et n’est pas certifié. Voir la quatrième de couverture.",
             "Medicuria est prêt à être déployé sur vos propres serveurs. Il ne détient aucune certification à ce jour. Voir la quatrième de couverture."),
  "foot": (None, "Guide de préparation d’un déploiement hospitalier. Voir la quatrième de couverture pour ce qui est disponible."),
  "lab": ('<span class="pill">À évaluer en labo</span>', '<span class="pill">Prêt à l’emploi</span>'),
  "mgr": (r'(<h3>Le gestionnaire d’installation</h3><span class="pill">)À évaluer(</span></div><p>).*?</p>',
          r'\1Prêt à l’emploi\2Inventoriez un site, enregistrez un plan d’installation et vérifiez des paquets hors ligne signés.</p>'),
  "hosp": ('Déploiement dans votre hôpital', 'Prêt à déployer',
           "Medicuria est prêt à être déployé sur vos propres serveurs. Chaque hôpital mène ses propres étapes d’identité, d’installation, de reprise et d’acceptation clinique avant la mise en service."),
  "hosp_re": r'<h3>Usage en hôpital</h3><span class="pill solid">.*?</span></div><p>.*?</p>',
  "src_re": r'<p class="src">État publié dans le fichier README[^<]*</p>'}}
def apply(path, lang):
    r = R[lang]; s = open(path, encoding="utf-8").read()
    if os.path.basename(os.path.dirname(path)) == "p01-02":
        assert r["status"][0] in s; s = s.replace(*r["status"])
    else:
        s = re.sub(r'<p class="foot">[^<]*</p>', '<p class="foot">%s</p>' % r["foot"][1], s)
        assert r["lab"][0] in s; s = s.replace(*r["lab"])
        s, n = re.subn(r["mgr"][0], r["mgr"][1], s, flags=re.S); assert n == 1, "manager row"
        s, n = re.subn(r["hosp_re"], '<h3>%s</h3><span class="pill solid">%s</span></div><p>%s</p>' % r["hosp"], s, flags=re.S); assert n == 1, "hospital row"
        s, n = re.subn(r["src_re"], '<p class="src"></p>', s); assert n == 1, "source line"
    open(path, "w", encoding="utf-8", newline="\n").write(s)
def build():
    subprocess.run([sys.executable, os.path.join(HERE, "build_combined.py")], check=True, stdout=subprocess.DEVNULL)
    subprocess.run([sys.executable, os.path.join(HERE, "word", "extract.py"), "--no-images"], check=True, stdout=subprocess.DEVNULL)
    subprocess.run(["node", os.path.join(HERE, "word", "build_docx.js")], check=True, stdout=subprocess.DEVNULL)
if __name__ == "__main__":
    saved = {f: open(f, encoding="utf-8", newline="").read() for f in FILES}
    rel = os.path.join(OUT, "release"); os.makedirs(rel, exist_ok=True)
    try:
        for f in FILES: apply(f, "fr" if f.endswith(".fr.html") else "en")
        build()
        for l in ("en", "fr"):
            for ext in ("pdf", "docx"): shutil.copy(os.path.join(OUT, "Medicuria-brochure.%s.%s" % (l, ext)), os.path.join(rel, "Medicuria-brochure-release.%s.%s" % (l, ext)))
        print("release edition written to", rel)
    finally:
        for f, t in saved.items(): open(f, "w", encoding="utf-8", newline="").write(t)
        build()   # put the default outputs back
        print("default edition restored")
