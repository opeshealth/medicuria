#!/usr/bin/env python3
"""Check registers/health-programmes.json against the saved specification and the source tree.

verify_health_programmes.py          check; exit 1 on any problem
verify_health_programmes.py --write  write the generated tables of OWNER_MAP.md first

A pass means the map is complete and points at code that exists. It is not clinical, financial or legal acceptance.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REGISTER = ROOT / 'registers/health-programmes.json'
MAP = ROOT / 'docs/program/health-programmes/OWNER_MAP.md'
START, END = '<!-- generated: tools/verify_health_programmes.py --write -->', '<!-- end generated -->'
SPEC = 'docs/authority/health-programmes/MEDICURIA_OHN_Integrated_Health_Programmes_v2.0.json'
FACILITY = {'MAL': 14, 'UHC': 12, 'FIN': 13, 'SUR': 11, 'X': 8}
OWN = 'programmes-core'


def read(path: str) -> str:
    return (ROOT / path).read_text(encoding='utf-8')


def sources(pattern: str) -> str:
    return '\n'.join(p.read_text(encoding='utf-8', errors='replace') for p in sorted(ROOT.glob(pattern)))


def tables(reg: dict) -> str:
    out = []
    for domain in FACILITY:
        out += [f'### {domain} pages', '', '| Page | Name | Decision | Owner | Existing screen | Existing API, event or table | Missing |', '|---|---|---|---|---|---|---|']
        for p in (x for x in reg['pages'] if x['domain'] == domain):
            owners = ', '.join(f"{o['module']} ({o['service']})" for o in p['owners'])
            found = '<br>'.join(f'`{x}`' for x in p['apis'] + p['events'] + p['tables']) or '-'
            out.append(f"| {p['id']} | {p['name']} | {p['disposition']} | {owners} | {', '.join(p['existingScreens']) or '-'} | {found} | {p['missing']} |")
        out.append('')
    out += ['### Workflows', '', '| Workflow | Facility pages | Network pages (OHN) | State | Note |', '|---|---|---|---|---|']
    out += [f"| {w['id']} {w['name']} | {', '.join(w['facilityPages']) or '-'} | {', '.join(w['networkPages']) or '-'} | {w['status']} | {w['note']} |" for w in reg['workflows']]
    out += ['', '### Earlier audit findings', '', '| Finding | Priority | Applies to | What Medicuria must do | Domain |', '|---|---|---|---|---|']
    out += [f"| {a['id']} | {a['priority']} | {a['applies']} | {a['medicuriaAction']} | {a['domain']} |" for a in reg['auditFindings']]
    out += ['', '### Controls', '', '| Control | State | Note |', '|---|---|---|']
    out += [f"| {c['id']} {c['title']} | {c['state']} | {c['note']} |" for c in reg['controls']]
    return '\n'.join(out)


def problems(reg: dict) -> list[str]:
    bad: list[str] = []
    spec = json.loads(read(SPEC))
    pages = {p['id']: p for p in spec['pages'] if p['layer'] == 'facility'}
    ids = [p['id'] for p in reg['pages']]
    if sorted(ids) != sorted(pages) or len(ids) != len(set(ids)):
        bad.append('the register must hold each facility page exactly once')
    for domain, count in FACILITY.items():
        if sum(p['domain'] == domain for p in reg['pages']) != count:
            bad.append(f'{domain}: expected {count} pages')
    if len({p['route'] for p in reg['pages']}) != len(ids):
        bad.append('two pages share a route')
    canonical = {r['id'] for r in json.loads(read('registers/canonical-screens.json'))['screen_register']}
    if canonical & set(ids) or len(canonical) != 261:
        bad.append('programme pages must not enter the 261 canonical screens')
    sql, java = sources('services/*/db/migration/*.sql'), sources('services/*/src/main/java/**/*.java')
    for p in reg['pages']:
        built = p['status'] != 'not-built'
        page = pages.get(p['id'])
        if page and (p['name'], p['specRoute'], p['record'], p['roles']) != (page['name'], page['proposed_route'], page['aggregate_or_projection'], page['roles']):
            bad.append(f"{p['id']}: differs from the specification")
        if p['disposition'] not in ('REUSE', 'EXTEND', 'NEW') or p['status'] not in ('not-built', 'built-unverified'):
            bad.append(f"{p['id']}: unknown decision or state")
        if p['disposition'] != 'NEW' and all(o['service'] == OWN for o in p['owners']):
            bad.append(f"{p['id']}: {p['disposition']} needs an existing owner")
        if not p['missing'] or not re.fullmatch(r'/workforce/programmes/(mal|uhc|fin|sur|exchange)/[a-z-]+', p['route']):
            bad.append(f"{p['id']}: route or missing text")
        if set(p['existingScreens']) - canonical:
            bad.append(f"{p['id']}: unknown canonical screen")
        for o in p['owners']:
            if (built or o['service'] != OWN) and not (ROOT / o['evidence']).exists():
                bad.append(f"{p['id']}: {o['evidence']} does not exist")
        own_only = p['domain'] == 'X' and not built
        if own_only:
            continue
        proof = java + '\n'.join(read(o['evidence']) for o in p['owners'] if (ROOT / o['evidence']).exists())
        for api in p['apis']:
            parts = api.split(' ')[-1].strip('/').split('/')
            tails = ['/' + '/'.join(parts[i:]) for i in range(len(parts))]
            if not any(f'"{t}' in proof or f'{t}:' in proof or f'{t}"' in proof for t in tails):
                bad.append(f"{p['id']}: API {api} was not found")
        for table in p['tables']:
            if not re.search(rf'CREATE TABLE (IF NOT EXISTS )?{re.escape(table)}\s*\(', sql, re.I):
                bad.append(f"{p['id']}: table {table} was not found")
        for event in p['events']:
            parts = event.rsplit('.', 1)
            if event not in java and parts[0] + '.' not in java and parts[0].rsplit('.', 1)[0] + '.' not in java:
                bad.append(f"{p['id']}: event {event} was not found")
        if built:
            for action in page['actions']:
                # Exchange pages have one permission set each; a programme domain shares one set across its pages (SUR and MAL: programmes:surveillance:*, UHC: coverage, FIN: finance).
                scope = {'UHC-F-P02': 'identity'}.get(p['id']) or {'SUR': 'surveillance', 'MAL': 'surveillance', 'UHC': 'coverage', 'FIN': 'finance'}.get(p['domain'], page['proposed_route'].split('/')[-1])
                if 'permission' in action and f"programmes:{scope}:" not in java:
                    bad.append(f"{p['id']}: no permission in the service")
            screen = ROOT / 'apps/web/app/workforce/programmes/exchange/[page]/page.tsx'
            if not screen.exists() or p['route'].rsplit('/', 1)[-1] not in read('apps/web/lib/programmes/pages.ts'):
                bad.append(f"{p['id']}: no web page")
    for key, name in (('workflows', 'workflows'), ('auditFindings', 'baseline_audit'), ('controls', 'controls')):
        if [x['id'] for x in reg[key]] != [x['id'] for x in spec[name]]:
            bad.append(f'{key}: every specification entry once, in order')
    if reg['gates'] != {g['id']: 'open' for g in spec['production_gates']}:
        bad.append('gates G1 to G8 must stay open; a gate is closed by signed evidence of its owner, not by this file')
    text = MAP.read_text(encoding='utf-8')
    if START + '\n' + tables(reg) + '\n' + END not in text:
        bad.append('OWNER_MAP.md differs from the register; run tools/verify_health_programmes.py --write')
    return bad


def main() -> int:
    reg = json.loads(REGISTER.read_text(encoding='utf-8'))
    if '--write' in sys.argv[1:]:
        text = MAP.read_text(encoding='utf-8')
        head, tail = text.split(START, 1)[0], text.split(END, 1)[1]
        MAP.write_text(head + START + '\n' + tables(reg) + '\n' + END + tail, encoding='utf-8', newline='\n')
    bad = problems(reg)
    print('\n'.join(bad) or 'Health programmes: 58 pages, 24 workflows, 20 findings and 16 controls mapped; gates open')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
