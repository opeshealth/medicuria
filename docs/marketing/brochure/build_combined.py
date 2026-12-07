"""Joins the four page pairs into one brochure file per language, then prints it to PDF with Chrome.

Each pair keeps its own styles by living in its own shadow root, so class names in one pair can never change another.
Run:  python build_combined.py   (needs Google Chrome; set CHROME to override the path)
"""
import os, re, subprocess, sys, html
HERE = os.path.dirname(os.path.abspath(__file__))
PARTS = ["p01-02", "p03-04", "p05-06", "p07-08-modules", "p09-10-extra", "p07-08"]
CHROME = os.environ.get("CHROME", r"C:\Program Files\Google\Chrome\Application\chrome.exe")

def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()

def shadow_css(css, base):
    # Rules aimed at the document root must aim at the shadow host instead.
    css = css.replace(":root", ":host")
    css = re.sub(r"(^|\})\s*html\s*,\s*body\s*\{", r"\1:host{", css)
    css = re.sub(r"(^|\})\s*(html|body)\s*\{", r"\1:host{", css)
    # Relative urls inside the shared css must still resolve from the combined file.
    css = css.replace("url('brand/", "url('shared/brand/")
    css = css.replace("url('../../../../", "url('" + base)
    return css

def build(lang):
    shared = read(os.path.join(HERE, "shared", "brochure.css"))
    out = ['<!DOCTYPE html><html lang="%s"><head><meta charset="utf-8"><title>Medicuria brochure (%s)</title>' % (lang, lang.upper()),
           "<style>@font-face{font-family:Inter;src:url('../../apps/web/public/fonts/inter/InterVariable.woff2') format('woff2');font-weight:100 900}"
           "@page{size:210mm 297mm;margin:0}html,body{margin:0;padding:0;background:#fff}"
           ".part{display:block;width:210mm}@media screen{body{background:#E6ECF1}}</style></head><body>"]
    for i, part in enumerate(PARTS):
        src = read(os.path.join(HERE, "pages", part, "index.%s.html" % lang))
        own = "\n".join(re.findall(r"<style[^>]*>(.*?)</style>", src, flags=re.S))
        body = re.search(r"<body[^>]*>(.*)</body>", src, flags=re.S).group(1)
        # Page files point at ../../shared/brand/; the combined file sits one level up from pages.
        body = body.replace("../../shared/", "shared/")
        css = shadow_css(shared, "../../") + "\n" + shadow_css(own, "../../")
        css = css.replace("url('../../apps/", "url('apps/").replace("url('../../../../apps/", "url('apps/")
        out.append('<div class="part" id="part%d"></div><template id="tpl%d"><style>%s</style><div lang="%s">%s</div></template>' % (i, i, css, lang, body))
    out.append("<script>document.querySelectorAll('.part').forEach(function(h,i){var r=h.attachShadow({mode:'open'});r.appendChild(document.getElementById('tpl'+i).content.cloneNode(true));});</script></body></html>")
    # The font url above is relative to this file, which lives in docs/marketing/brochure/.
    text = "".join(out).replace("../../apps/web/public", "../../../apps/web/public")
    path = os.path.join(HERE, "brochure.%s.html" % lang)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)
    return path

def to_pdf(html_path, lang):
    os.makedirs(os.path.join(HERE, "out"), exist_ok=True)
    pdf = os.path.join(HERE, "out", "Medicuria-brochure.%s.pdf" % lang)
    uri = "file:///" + html_path.replace("\\", "/")
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--no-pdf-header-footer", "--print-to-pdf=" + pdf, uri], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return pdf

if __name__ == "__main__":
    for lang in ("en", "fr"):
        p = build(lang)
        print(to_pdf(p, lang))
