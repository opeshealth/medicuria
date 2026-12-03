from pathlib import Path
from pypdf import PdfReader
from collections import Counter
import json,re,hashlib
p=Path.cwd();summary={}
for f in sorted(p.glob('*.pdf')):
 reader=PdfReader(f); pages=[]
 for pg in reader.pages:
  s=pg.extract_text() or ''; dim=[round(float(i)*25.4/72) for i in [pg.mediabox.width,pg.mediabox.height]]
  pages.append(dict(mm=dim,chars=len(s),number=bool(re.search(r'Page\s+\d+(?:\s*/\s*\d+)?',s,re.I)),xy=bool(re.search(r'Page\s+\d+\s*(?:/|of)\s*\d+',s,re.I)),sample=bool(re.search(r'SAMPLE|NOT VALID|MODÈLE|NON VALIDE|SPECIMEN|SPÉCIMEN',s,re.I)),start=' '.join(s.split()[:7]),tail=' '.join(s.split()[-6:])))
 summary[f.stem]={'pages':pages,'sha256':hashlib.sha256(f.read_bytes()).hexdigest()}
(p/'pdf-inspection.json').write_text(json.dumps(summary,indent=1,ensure_ascii=False),encoding='utf-8');print('counts',len(summary),Counter(len(x['pages']) for x in summary.values())); print('size',Counter(str(pg['mm']) for v in summary.values() for pg in v['pages']));print('structured pages missing sample vs total',sum(not pg['sample'] for k,v in summary.items() if not k.endswith('-alt') for pg in v['pages']),sum(len(v['pages']) for k,v in summary.items() if not k.endswith('-alt')));print('structured pages missing x/y',sum(not pg['xy'] for k,v in summary.items() if not k.endswith('-alt') for pg in v['pages']));print('alt no sample',sum(not pg['sample'] for k,v in summary.items() if k.endswith('-alt') for pg in v['pages']));print('rows:',[(k,len(v['pages']),[pg['mm'] for pg in v['pages'][:1]],[i+1 for i,pg in enumerate(v['pages']) if not pg['sample']]) for k,v in summary.items() if k.endswith('-en')]);
for key in ['P03-en','P06-fr','P11-fr','P18-alt']:
 print(key,summary[key]['pages'])
