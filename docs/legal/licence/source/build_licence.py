#!/usr/bin/env python3
"""Builds the Medicuria licence documents as single-file HTML and, on request, PDF.

Developed by Opes Health Systems. All rights reserved.

Reads a small text file per document and language, the shared licence.css, the Inter
font and the brand files, and writes one HTML file with everything inside it.
Run:  python docs/legal/licence/source/build_licence.py [--pdf "<path to Chrome>"]

Text format, line by line:
  title: / kicker: / lead: / foot: / mark:   heading values (mark is printed on every page)
  ## Heading          section heading            #= Heading   part heading
  #! Heading          part heading on a new page
  @ Article title     numbered article; each paragraph below it is numbered (1.1, 1.2)
  - item              list item (inside an article it belongs to the paragraph above)
  > text              boxed paragraph
  ? Label | hint      fill-in field; "?? " gives a taller field
  | a | b |           table row; the first row is the header row; "|+ text" is the caption
  |= a | b            empty table to fill in, with these column headings
  ~~ A | B            signature table for the two parties
"""
import base64, html, io, pathlib, re, subprocess, sys, tempfile

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[3]
WORDS = {
    'en': dict(page='Page', of='of', alt_logo='Medicuria', alt_seal='Medicuria seal', alt_opes='Opes Health Systems logo and seal',
               item='Item', fill='To be completed',
               sign=[('Legal name', 0), ('Signed by', 0), ('Capacity', 0), ('Place and date', 0), ('Signature and stamp', 1)]),
    'fr': dict(page='Page', of='sur', alt_logo='Medicuria', alt_seal='Sceau Medicuria', alt_opes='Logo et sceau d’Opes Health Systems',
               item='Rubrique', fill='À compléter',
               sign=[('Dénomination sociale', 0), ('Signataire', 0), ('Qualité', 0), ('Lieu et date', 0), ('Signature et cachet', 1)]),
}


def data_uri(path, mime):
    return f'data:{mime};base64,' + base64.b64encode(pathlib.Path(path).read_bytes()).decode()


def opes_logo():
    """The Opes logo at 480 px: about 490 dpi at its printed size, a fifth of the original weight."""
    from PIL import Image
    image = Image.open(ROOT / 'docs/marketing/brochure/shared/brand/opes-logo.png').resize((480, 480), Image.LANCZOS)
    out = io.BytesIO()
    image.save(out, 'PNG', optimize=True)
    return 'data:image/png;base64,' + base64.b64encode(out.getvalue()).decode()


def inline(text, lang):
    text = html.escape(text, quote=False)
    if lang == 'fr':  # French spacing: no line may start with one of these signs
        text = re.sub(r' ([:;?!»])', '\u00a0\\1', text).replace('« ', '«\u00a0')
    text = re.sub(r'\b([Pp]art(?:ie)?) A\b', '\\1\u00a0A', text)
    text = re.sub(r'\b(Schedule|[Aa]nnexe) (\d)', '\\1\u00a0\\2', text)
    text = re.sub(r'\*\*(.+?)\*\*', r'<strong>\1</strong>', text)
    return re.sub(r'\b(www\.[a-z.]+\.com(?:/[a-z/]*[a-z]/)?)', r'<a href="https://\1">\1</a>', text)


def body(lines, lang):
    out, article, para, i = [], 0, 0, 0
    word = WORDS[lang]
    t = lambda s: inline(s.strip(), lang)
    while i < len(lines):
        line = lines[i].rstrip()
        i += 1

        def take(prefix):
            nonlocal i
            rows = []
            while i < len(lines) and lines[i].startswith(prefix):
                rows.append(lines[i].rstrip())
                i += 1
            return rows
        if not line:
            continue
        if line.startswith('#! '):
            out.append(f'<h2 class="part newpage">{t(line[3:])}</h2>'); para = -1
        elif line.startswith('#= '):
            out.append(f'<h2 class="part">{t(line[3:])}</h2>'); para = -1
        elif line.startswith('## '):
            out.append(f'<h2>{t(line[3:])}</h2>'); para = -1
        elif line.startswith('@ '):
            article += 1; para = 0
            out.append(f'<h2>{article}. {t(line[2:])}</h2>')
        elif line.startswith('- '):
            items = [line] + take('- ')
            out.append('<ul>' + ''.join(f'<li>{t(x[2:])}</li>' for x in items) + '</ul>')
        elif line.startswith('> '):
            out.append('<div class="box">' + ''.join(f'<p>{t(x[2:])}</p>' for x in [line] + take('> ')) + '</div>')
        elif line.startswith('?'):
            rows = [line] + take('?')
            cells = ''
            for row in rows:
                tall = row.startswith('??')
                label, _, hint = row.lstrip('? ').partition('|')
                small = f'<small>{t(hint)}</small>' if hint else ''
                plain = html.escape(label.strip())
                cells += (f'<tr{" class=tall" if tall else ""}><th scope="row">{t(label)}{small}</th>'
                          f'<td><div class="fill" contenteditable="true" role="textbox" aria-label="{plain}"></div></td></tr>')
            out.append(f'<table class="fields"><thead><tr><th scope="col">{word["item"]}</th><th scope="col">{word["fill"]}</th></tr></thead><tbody>{cells}</tbody></table>')
        elif line.startswith('|= '):
            heads = line[3:].split('|')
            head = ''.join(f'<th scope="col">{t(c)}</th>' for c in heads)
            out.append(f'<table class="blank"><thead><tr>{head}</tr></thead><tbody>'
                       + ('<tr>' + '<td></td>' * len(heads) + '</tr>') * 10 + '</tbody></table>')
        elif line.startswith('|'):
            rows = [line] + take('|')
            caption = ''
            if rows[0].startswith('|+'):
                caption = f'<caption>{t(rows.pop(0)[2:])}</caption>'
            split = [[c for c in r.strip('|').split('|')] for r in rows]
            head = ''.join(f'<th scope="col">{t(c)}</th>' for c in split[0])
            rest = ''.join('<tr>' + f'<th scope="row">{t(r[0])}</th>' + ''.join(f'<td>{t(c)}</td>' for c in r[1:]) + '</tr>' for r in split[1:])
            out.append(f'<div class="scroll"><table class="compare">{caption}<thead><tr>{head}</tr></thead><tbody>{rest}</tbody></table></div>')
        elif line.startswith('~~ '):
            one, two = line[3:].split('|')
            rows = ''.join(f'<tr{" class=tall" if tall else ""}><th scope="row">{label}</th><td></td><td></td></tr>' for label, tall in word['sign'])
            # The heading and the sentence above the signatures stay on the same page as the table.
            above = [out.pop(), out.pop()][::-1]
            out.append('<div class="keep">' + ''.join(above) + f'<table class="sign"><thead><tr><th scope="col">{word["item"]}</th><th scope="col">{t(one)}</th><th scope="col">{t(two)}</th></tr></thead><tbody>{rows}</tbody></table></div>')
        elif article and para >= 0:
            para += 1
            items = take('- ')
            sub = '<ul>' + ''.join(f'<li>{t(x[2:])}</li>' for x in items) + '</ul>' if items else ''
            out.append(f'<div class="clause"><span class="n">{article}.{para}</span><div><p>{t(line)}</p>{sub}</div></div>')
        else:
            out.append(f'<p>{t(line)}</p>')
    return '\n'.join(out)


def render(text, lang):
    """Turns one source text into a complete, self-contained HTML document."""
    meta, lines = {}, []
    for line in text.replace('\r', '').split('\n'):
        found = re.match(r'(title|kicker|lead|foot|mark): (.*)', line)
        if found and not lines:
            meta[found[1]] = found[2]
        elif line or lines:
            lines.append(line)
    word, mark = WORDS[lang], meta.get('mark', '')
    logo = data_uri(ROOT / 'docs/brand/medicuria-logo.svg', 'image/svg+xml')
    seal = data_uri(ROOT / 'docs/brand/medicuria-seal.svg', 'image/svg+xml')
    font = data_uri(ROOT / 'apps/web/public/fonts/inter/InterVariable.woff2', 'font/woff2')
    css = (HERE / 'licence.css').read_text(encoding='utf8')
    for key, value in dict(LOGO=logo, FOOT=meta['foot'], PAGE=word['page'], OF=word['of'], MARK=mark,
                           FIRSTTOP='26mm' if mark else '14mm').items():
        css = css.replace(f'%%{key}%%', value)
    # The comment that explains the placeholders has been filled in as well: drop it.
    css = re.sub(r'^/\*.*?\*/\n', '', css, flags=re.S)
    face = f"@font-face{{font-family:Inter;src:url('{font}') format('woff2');font-weight:100 900}}\n"
    t = lambda key: inline(meta[key], lang)
    return f'''<!DOCTYPE html>
<html lang="{lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="author" content="Opes Health Systems">
<title>{html.escape(meta['title'])}</title>
<style>
{face}{css}</style>
</head>
<body{' class="draft"' if mark else ''}>
{f'<p class="screenmark">{html.escape(mark)}</p>' if mark else ''}
<header class="mast"><img class="logo" src="{logo}" alt="{word['alt_logo']}"><div class="seals"><img src="{seal}" alt="{word['alt_seal']}"><img src="{opes_logo()}" alt="{word['alt_opes']}"></div></header>
<main>
<p class="kicker">{t('kicker')}</p>
<h1>{t('title')}</h1>
<p class="lead">{t('lead')}</p>
{body(lines, lang)}
</main>
</body>
</html>
'''


def pdf(chrome, page, target):
    with tempfile.TemporaryDirectory() as profile:
        subprocess.run([chrome, '--headless', '--disable-gpu', f'--user-data-dir={profile}', '--no-pdf-header-footer',
                        '--generate-pdf-document-outline', f'--print-to-pdf={target}', pathlib.Path(page).resolve().as_uri()],
                       check=True, capture_output=True, timeout=120)


def main():
    chrome = sys.argv[sys.argv.index('--pdf') + 1] if '--pdf' in sys.argv else None
    for lang in ('en', 'fr'):
        target = HERE.parent / f'medicuria-software-licence.{lang}.html'
        target.write_text(render((HERE / f'licence.{lang}.txt').read_text(encoding='utf8'), lang), encoding='utf8', newline='\n')
        if chrome:
            pdf(chrome, target, target.with_suffix('.pdf'))


if __name__ == '__main__':
    main()
