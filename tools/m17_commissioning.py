#!/usr/bin/env python3
"""E1b2 review-only M17 definition projection; no clinical or signing authority.

Generate only new, inert artifacts from the pinned master M17 design JSON.
Check existing artifacts without regenerating or changing V104. A real clinical
release requires separate approved schema/owner bindings and M30 review.
"""
from __future__ import annotations
import argparse
import hashlib
import json
import re
import unicodedata
from pathlib import Path
from m17_registry import CATALOG, strict_json, validate
from m17_definition_migration import DEFINITIONS, definitions

DRAFT_DIR = Path('registers/m17-package-drafts-v1')
GO = Path('tools/deployment-manager/cmd/m17-package-review/catalog_generated.go')
INDEX = DRAFT_DIR / 'index.json'
# Fixed first candidate release; not a mutable trust root or installed catalog.
SPEC_SHA256 = '1b3d0c19e7905abbefb8c466c3ddd5f69842c0b91b1848916522731f4a9b18f8'
STAGES = ('ASSESSMENT', 'TREATMENT', 'FOLLOWUP')
TYPES = frozenset(('narrative','restricted','catalog','structured','event','followup','body_map','laterality','eye_measure','eye_findings','audiogram','series','tooth_chart','review','unbound','reference'))
ROOT_KEYS = {'schemaVersion','purpose','clinicalApproval','activation','registrySha256','designSpecSha256','packageId','packageCode','nameEn','nameFr','definitionRevision','predecessorSha256','stages'}
STAGE_KEYS = {'id','stage','nameEn','nameFr','fields'}
FIELD_KEYS = {'id','stableKey','labelEn','labelFr','type','ownerModules','multiplicity'}


def lf(data: bytes) -> bytes:
    """The bytes as committed: a Windows checkout (core.autocrlf) adds CR that git strips again on commit."""
    return data.replace(b'\r\n', b'\n')


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def encoded(value) -> bytes:
    return (json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False)+'\n').encode('utf-8')


def label(value, maximum=160):
    if not isinstance(value,str) or value.strip()!=value or not value or len(value)>maximum or any(unicodedata.category(c) in ('Cc','Cf','Cs') for c in value):
        raise ValueError('invalid label')
    return value


def strict_keys(v, keys):
    if type(v) is not dict or set(v)!=keys:
        raise ValueError('unexpected definition fields')


def source(root):
    raw=lf((root/CATALOG).read_bytes())
    registry=strict_json(raw.decode('utf-8')); validate(registry)
    legacy=strict_json((root/DEFINITIONS).read_text(encoding='utf-8'))
    expected=definitions(registry)
    if legacy!={'schemaVersion':'medicuria.m17.legacy-definitions.v1','status':'COMPATIBILITY_ONLY_NOT_CLINICAL_APPROVAL','definitions':expected}:
        raise ValueError('legacy manifest drift')
    return registry,sha(raw),{x['packageCode']:x['sha256'] for x in expected}


# Refuses a specialty draft whose fields, stages or status differ from the reviewed design. A draft is for review and approves nothing.
def verify_draft(d,p,registry_sha,legacy):
    strict_keys(d,ROOT_KEYS)
    predecessor=legacy.get(p['code'],'')
    wanted={'schemaVersion':'medicuria.m17.review-definition.v1','purpose':'DESIGN_REVIEW_ONLY','clinicalApproval':'NOT_GRANTED','activation':'DENIED','registrySha256':registry_sha,'designSpecSha256':SPEC_SHA256,'packageId':p['id'],'packageCode':p['code'],'nameEn':p['nameEn'],'nameFr':p['nameFr'],'definitionRevision':2 if predecessor else 1,'predecessorSha256':predecessor}
    for key,value in wanted.items():
        if d[key]!=value or type(d[key]) is not type(value): raise ValueError('unexpected draft '+key)
    stages=d['stages']
    if type(stages) is not list or len(stages)!=3: raise ValueError('three stages required')
    for i,s in enumerate(stages):
        strict_keys(s,STAGE_KEYS)
        if s['id']!=p['stageIds'][i] or s['stage']!=STAGES[i]: raise ValueError('stage identity drift')
        label(s['nameEn']);label(s['nameFr'])
        if type(s['fields']) is not list or not 1<=len(s['fields'])<=32: raise ValueError('invalid field count')
        seen=set()
        for f in s['fields']:
            strict_keys(f,FIELD_KEYS)
            if not isinstance(f['id'],str) or not re.fullmatch(r'[a-z][a-z0-9_]{0,63}',f['id']) or f['id'] in seen: raise ValueError('invalid or duplicate field key')
            seen.add(f['id'])
            if f['stableKey']!=p['code']+'.'+s['stage']+'.'+f['id']: raise ValueError('invalid stable field identity')
            label(f['labelEn']);label(f['labelFr'])
            if f['type'] not in TYPES or f['multiplicity'] not in ('single','multiple'): raise ValueError('unknown field control')
            owners=f['ownerModules']
            if type(owners) is not list or len(owners)>40 or (not owners and f['type']!='unbound') or (owners and f['type']=='unbound') or len(set(owners))!=len(owners) or any(not isinstance(m,str) or not re.fullmatch(r'M(?:0[1-9]|[1-3][0-9]|40)',m) for m in owners): raise ValueError('invalid owner module')
    return d


def project(spec_bytes,registry,registry_sha,legacy):
    if sha(spec_bytes)!=SPEC_SHA256: raise ValueError('design source digest differs; review a new generation, never silently replace')
    spec=strict_json(spec_bytes.decode('utf-8'))
    if len(spec['packages'])!=20: raise ValueError('design package count mismatch')
    rows=[]
    for p,sp in zip(registry['packages'],spec['packages']):
        if (p['id'],p['code'])!=(sp['package_id'],sp['package_code']): raise ValueError('source identity mismatch')
        if len(sp['screens'])!=3: raise ValueError('source screen count mismatch')
        prev=legacy.get(p['code'],'')
        d={'schemaVersion':'medicuria.m17.review-definition.v1','purpose':'DESIGN_REVIEW_ONLY','clinicalApproval':'NOT_GRANTED','activation':'DENIED','registrySha256':registry_sha,'designSpecSha256':SPEC_SHA256,'packageId':p['id'],'packageCode':p['code'],'nameEn':p['nameEn'],'nameFr':p['nameFr'],'definitionRevision':2 if prev else 1,'predecessorSha256':prev,'stages':[]}
        for s in sp['screens']:
            d['stages'].append({'id':s['id'],'stage':s['stage'],'nameEn':s['name_en'],'nameFr':s['name_fr'],'fields':[{'id':f['field_id'],'stableKey':f['stable_field_key'],'labelEn':f['label_en'],'labelFr':f['label_fr'],'type':f['type'],'ownerModules':f['owner_modules'],'multiplicity':f['multiplicity']} for f in s['fields']]})
        rows.append(verify_draft(d,p,registry_sha,legacy))
    return rows


def outputs(rows,registry,registry_sha,legacy):
    if len(rows)!=20: raise ValueError('exactly twenty review drafts required')
    files={}; index=[]; go=[]; field_count=0
    for p,d in zip(registry['packages'],rows):
        verify_draft(d,p,registry_sha,legacy)
        rev=d['definitionRevision']; raw=encoded(d); digest=sha(raw)
        if len(raw)>65536: raise ValueError('definition exceeds review limit')
        name=f"{p['id']}-r{rev}.json"
        files[DRAFT_DIR/name]=raw
        fields=sum(len(s['fields']) for s in d['stages']);field_count+=fields
        index.append({'packageId':p['id'],'packageCode':p['code'],'definitionRevision':rev,'predecessorSha256':d['predecessorSha256'],'definitionSha256':digest,'bytes':len(raw),'fieldGroups':fields,'file':name,'release':f"{p['id'].lower()}-r{rev}"})
        go.append('\t'+json.dumps(p['id'])+': {Code: '+json.dumps(p['code'])+', Revision: '+str(rev)+', Predecessor: '+json.dumps(d['predecessorSha256'])+', Digest: '+json.dumps(digest)+', Size: '+str(len(raw))+', FieldGroups: '+str(fields)+'},')
    if field_count!=381: raise ValueError('pinned design field-group count differs')
    files[INDEX]=encoded({'schemaVersion':'medicuria.m17.review-index.v1','status':'NOT_INSTALLED_NOT_APPROVED','registrySha256':registry_sha,'designSpecSha256':SPEC_SHA256,'packageCount':20,'stageCount':60,'fieldGroupCount':field_count,'packages':index})
    files[GO]=('// Code generated by tools/m17_commissioning.py; DO NOT EDIT.\n// These are exact review artifacts, not installed clinical definitions.\npackage main\n\nconst designSpecSHA256 = '+json.dumps(SPEC_SHA256)+'\nconst registrySHA256 = '+json.dumps(registry_sha)+'\n\nvar reviewCatalog = map[string]reviewEntry{\n'+'\n'.join(go)+'\n}\n').encode('utf-8')
    return files


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root',type=Path,default=Path(__file__).resolve().parents[1]);parser.add_argument('--spec',type=Path)
    mode=parser.add_mutually_exclusive_group(required=True);mode.add_argument('--check',action='store_true');mode.add_argument('--write-new',action='store_true')
    a=parser.parse_args()
    try:
        registry,regsha,legacy=source(a.root)
        if a.spec: rows=project(a.spec.read_bytes(),registry,regsha,legacy)
        elif a.write_new: raise ValueError('--write-new requires the pinned original design JSON')
        else:
            rows=[strict_json((a.root/DRAFT_DIR/f"{p['id']}-r{2 if p['code'] in legacy else 1}.json").read_text(encoding='utf-8')) for p in registry['packages']]
        files=outputs(rows,registry,regsha,legacy)
        present={x.name for x in (a.root/DRAFT_DIR).glob('*')}
        expected={x.name for x in files if x.parent==DRAFT_DIR}
        if present-expected: raise ValueError('unexpected draft files')
        for rel,raw in files.items():
            path=a.root/rel
            if path.exists() and lf(path.read_bytes())!=raw: raise ValueError('immutable artifact drift: '+str(rel))
            if a.check and not path.is_file(): raise ValueError('missing artifact: '+str(rel))
        if a.write_new:
            for rel,raw in files.items():
                path=a.root/rel
                if not path.exists():
                    path.parent.mkdir(parents=True,exist_ok=True)
                    with path.open('xb') as handle: handle.write(raw)
        print('E1b2: 20 inert review definitions / 60 stages / 381 field groups; no clinical activation; '+('exact pinned design projection' if a.spec else 'internal artifact consistency only'))
        return 0
    except (OSError,ValueError,TypeError,KeyError) as e:
        print('E1b2 refused:',e);return 1

if __name__=='__main__':raise SystemExit(main())
