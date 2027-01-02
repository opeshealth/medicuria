#!/usr/bin/env python3
"""Write contracts/openapi/medicuria-programmes-v1.yaml from the programmes-core controller, request records and permission checks.

gen_programmes_openapi.py          write the contract
gen_programmes_openapi.py --check  fail when the file differs from the source
"""
import re
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / 'services/programmes-core/src/main/java/org/medicuria/programmes'
OUT = ROOT / 'contracts/openapi/medicuria-programmes-v1.yaml'
# Hand-written operations and schemas (descriptions, enums, bounds) laid over the generated ones, so a regeneration never loses them.
OVERRIDES = ROOT / 'contracts/openapi/medicuria-programmes-v1.overrides.yaml'
FIELDS = {'g': 'Governance', 'x': 'Exchange', 'settings': 'FacilitySettings', 'settingHistory': 'SettingHistory', 'secondJobs': 'SecondJobs', 'sur': 'Surveillance', 'hid': 'HealthIds', 'care': 'Care', 'cov': 'Coverage', 'uhc': 'UhcAdapters', 'views': 'OwnerViews', 'ind': 'Indicators', 'reg': 'Registers', 'overviews': 'ProgrammeOverviews', 'merges': 'IdentityMerges', 'drawn': 'DrawnSteps', 'keyed': 'KeyedSteps', 'followUps': 'FollowUps'}
SCALAR = {'String': {'type': 'string'}, 'UUID': {'type': 'string', 'format': 'uuid'}, 'LocalDate': {'type': 'string', 'format': 'date'}, 'Instant': {'type': 'string', 'format': 'date-time'},
          'Integer': {'type': 'integer'}, 'int': {'type': 'integer'}, 'Long': {'type': 'integer'}, 'Boolean': {'type': 'boolean'}}


def schema(t: str) -> dict:
    if found := re.fullmatch(r'List<(.+)>', t.strip()):
        return {'type': 'array', 'items': schema(found.group(1))}
    if t.startswith('Map<'):
        return {'type': 'object', 'additionalProperties': True}
    return dict(SCALAR[t]) if t in SCALAR else {'$ref': f'#/components/schemas/{t}'}


def build() -> dict:
    code = {f: (SRC / f'{name}.java').read_text(encoding='utf-8') for f, name in FIELDS.items()}
    api, domain = (SRC / 'Api.java').read_text(encoding='utf-8'), (SRC / 'Domain.java').read_text(encoding='utf-8')
    perms = dict(re.findall(r'\b([A-Z_]+)="(programmes:[a-z:_]+)"', domain))
    schemas = {'Error': {'type': 'object', 'required': ['error', 'details'], 'properties': {'error': {'type': 'string'}, 'details': {'type': 'array', 'items': {'type': 'string'}}}}}
    for text in code.values():
        # A record may have a body (a shorter constructor for older callers); its fields are read the same way.
        for name, parts in re.findall(r'public record (\w+)\(([^{}]*?)\)\s*\{', text):
            pairs = [p.strip().rsplit(' ', 1) for p in re.split(r',(?![^<]*>)', parts)]
            schemas[name] = {'type': 'object', 'additionalProperties': False, 'properties': {n: schema(t.strip()) for t, n in pairs}}
    paths: dict = {}
    error = {'application/json': {'schema': {'$ref': '#/components/schemas/Error'}}}
    for verb, path, op, params, field, method in re.findall(r'@(Get|Post)Mapping\("([^"]+)"\)\s*public ResponseEntity<.*?> (\w+)\((.*?)\)\{return (?:ok|out)\((?:Map\.of\("items",)?(\w+)\.(\w+)\(', api, re.S):
        body = re.search(rf'public (?:Reply|Map<String,Object>|List<Map<String,Object>>) {method}\(.*?(?=\n public |\n private |\Z)', code[field], re.S).group(0)
        need = sorted({perms[p] for p in re.findall(r'Perm\.([A-Z_]+)', body)}) or ['the permission of the dataset']
        parameters = [{'name': n, 'in': 'path', 'required': True, 'schema': schema(t)} for t, n in re.findall(r'@PathVariable (\w+) (\w+)', params)]
        parameters += [{'name': n, 'in': 'query', 'required': False, 'schema': schema(t)} for t, n in re.findall(r'@RequestParam\([^)]*\)\s*(\w+) (\w+)', params)]
        if verb == 'Post':
            parameters.insert(0, {'name': 'Idempotency-Key', 'in': 'header', 'required': True, 'schema': {'type': 'string', 'format': 'uuid'}})
        item = {'operationId': op, 'summary': re.sub(r'([a-z])([A-Z])', r'\1 \2', op).capitalize(), 'description': 'Requires ' + ' or '.join(need) + '.', 'x-permission': need, 'parameters': parameters}
        if found := re.search(r'@RequestBody [\w.]*?(\w+) b', params):
            item['requestBody'] = {'required': True, 'content': {'application/json': {'schema': {'$ref': f'#/components/schemas/{found.group(1)}'}}}}
        item['responses'] = {s: {'description': d, 'content': error} for s, d in (('401', 'identity_denied or grant_expired'), ('403', 'permission_denied or second_person_required'),
                             ('404', 'absent or outside the facility'), ('409', 'stale_version, invalid_transition or another conflict'), ('422', 'refused value'))}
        item['responses']['200'] = {'description': 'Result', 'content': {'application/json': {'schema': {'type': 'object', 'additionalProperties': True}}}}
        paths.setdefault(path, {})[verb.lower()] = item
    assert sum(map(len, paths.values())) == len(re.findall(r'@(?:Get|Post)Mapping', api)), 'a route was not read'
    hand = yaml.safe_load(OVERRIDES.read_text(encoding='utf-8')) if OVERRIDES.exists() else {}
    for path, verbs in (hand.get('paths') or {}).items():
        assert path in paths and set(verbs) <= set(paths[path]), f'override names a route the controller does not have: {path}'
        paths[path].update(verbs)
    for name, body in (hand.get('schemas') or {}).items():
        assert name in schemas, f'override names an unknown schema: {name}'
        schemas[name] = body
    return {'openapi': '3.1.0', 'info': {'title': 'Medicuria health programmes and OHN exchange API', 'version': '1.0.0', 'description':
            'Generated by tools/gen_programmes_openapi.py. Engineering contract, not a clinical, financial or legal approval. Scope comes only from the verified claims medicuria_cell and medicuria_facility; '
            'forced row security repeats the check. Nothing is configured by default and each dataset is off.'},
            'servers': [{'url': '/api/v1/programmes'}], 'security': [{'oidc': []}], 'paths': paths,
            'components': {'securitySchemes': {'oidc': {'type': 'openIdConnect', 'openIdConnectUrl': 'https://idp.invalid/.well-known/openid-configuration'}}, 'schemas': schemas},
            'x-permissions': sorted(perms.values())}


def main() -> int:
    text = yaml.safe_dump(build(), sort_keys=False, allow_unicode=True, width=160)
    if '--check' in sys.argv[1:]:
        same = OUT.exists() and OUT.read_text(encoding='utf-8') == text
        print('programmes contract matches the source' if same else 'contract differs from the source; run tools/gen_programmes_openapi.py')
        return 0 if same else 1
    OUT.write_text(text, encoding='utf-8', newline='\n')
    print(f'wrote {OUT.relative_to(ROOT)}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
