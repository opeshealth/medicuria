#!/usr/bin/env python3
"""E1c1: reconcile review-only field inventory; never compile or activate clinical packages."""
import argparse
import hashlib
import json
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / 'registers/m17-package-drafts-v1'
TARGET = ROOT / 'registers/m17-typed-readiness-v1.json'


def strict_pairs(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError('duplicate key')
        result[key] = value
    return result


def load(raw):
    return json.loads(raw.decode('utf-8'), object_pairs_hook=strict_pairs,
                      parse_constant=lambda x: (_ for _ in ()).throw(ValueError('nonfinite JSON')))


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


# These are proposed structural profiles, NOT clinical measurement or treatment rules.
PROFILES = {
    'narrative': 'TEXT; approved maximum length',
    'restricted': 'TEXT; separate current field policy and care scope',
    'catalog': 'CODE; exact M30 system/version and authorized concept',
    'structured': 'OBJECT; explicit named typed subfields and requiredness',
    'event': 'OBJECT; actual occurredAt DATE or INSTANT plus matching precision',
    'followup': 'OBJECT; dueOn DATE, purposeCode CODE, responsibleRef REF',
    'body_map': 'LIST OBJECT; siteCode, explicit side, finding, occurredAt',
    'laterality': 'ENUM; approved subset; no default selection',
    'eye_measure': 'LIST OBJECT; eye, measureCode, exact decimal or approved notation, scaleUnit, method, actual time',
    'eye_findings': 'LIST OBJECT; paired-organ side, siteCode, finding, actual time',
    'audiogram': 'OBJECT; verified studyRef and qualityEvidenceRef; no copied waveform',
    'series': 'OBJECT; verified studyRef and qualityEvidenceRef; no fabricated plot',
    'tooth_chart': 'LIST OBJECT; approved toothCode, surface codes, finding, actual time',
    'review': 'REF; owner-attested review record; independent approval semantics still required',
    'reference': 'REF or bounded LIST REF; exact owner modules, record kinds, revision and subject mode',
    'unbound': 'UNAVAILABLE; compilation refused',
}


def generate():
    index_raw = (SOURCE / 'index.json').read_bytes()
    index = load(index_raw)
    packages, counts, keys = [], Counter(), set()
    assert index['packageCount'] == len(index['packages']) == 20
    for meta in index['packages']:
        name = meta['file']
        assert name == f"{meta['packageId']}-r{meta['definitionRevision']}.json"
        raw = (SOURCE / name).read_bytes()
        assert sha(raw) == meta['definitionSha256'] and len(raw) == meta['bytes']
        draft = load(raw)
        assert draft['purpose'] == 'DESIGN_REVIEW_ONLY' and draft['clinicalApproval'] == 'NOT_GRANTED'
        assert draft['packageId'] == meta['packageId'] and draft['packageCode'] == meta['packageCode']
        assert len(draft['stages']) == 3
        unavailable = [f['stableKey'] for s in draft['stages'] for f in s['fields'] if f['type'] == 'unbound']
        stages = []
        for stage in draft['stages']:
            fs = []
            for f in stage['fields']:
                k, typ = f['stableKey'], f['type']
                assert k not in keys and typ in PROFILES
                keys.add(k)
                counts[typ] += 1
                pending = ['clinical_requiredness_and_value_states', 'approved_field_policy', 'approved_exact_value_definition']
                if typ in ('reference', 'review', 'audiogram', 'series', 'followup', 'event', 'eye_measure', 'body_map', 'eye_findings'):
                    pending.append('owner_record_kind_subject_mode_and_current_attestation_contract')
                if typ not in ('narrative', 'restricted', 'reference', 'unbound'):
                    pending.append('governed_codes_units_methods_and_clinical_constraints_where_applicable')
                if typ == 'restricted':
                    pending.append('restricted_access_and_audit_approval')
                if typ == 'review':
                    pending.append('independent_review_decision_and_evidence_policy')
                if typ == 'unbound':
                    assert not f['ownerModules']
                    pending.append('authoritative_owner_resolution_and_new_reviewed_inventory_revision')
                fs.append({**f, 'structuralProfile': PROFILES[typ], 'state': 'UNBOUND_BLOCKED' if typ == 'unbound' else 'STRUCTURAL_CONTROL_AVAILABLE_NOT_CLINICALLY_APPROVED', 'pending': pending})
            stages.append({'id': stage['id'], 'stage': stage['stage'], 'fields': fs})
        packages.append({'packageId': draft['packageId'], 'packageCode': draft['packageCode'], 'reviewSourceSha256': sha(raw), 'revision': draft['definitionRevision'], 'clinicalUse': 'DENIED', 'blockedByUnbound': unavailable, 'stages': stages})
    assert len(keys) == 381 and counts['unbound'] == 3 and len(counts) == 16
    assert sum(bool(p['blockedByUnbound']) for p in packages) == 2
    return {'schemaVersion': 'medicuria.m17.typed-readiness.v1', 'status': 'REVIEW_ONLY_NOT_CLINICALLY_APPROVED', 'sourceIndexSha256': sha(index_raw), 'summary': {'packages': 20, 'stages': 60, 'fieldGroups': 381, 'structurallySupportedGroups': 378, 'unboundGroups': 3, 'controlCategories': dict(sorted(counts.items())), 'clinicalDefinitionsApproved': 0}, 'packages': packages}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--check', action='store_true')
    args = p.parse_args()
    expected = (json.dumps(generate(), ensure_ascii=False, indent=2) + '\n').encode('utf-8')
    if args.check:
        if TARGET.read_bytes() != expected:
            raise SystemExit('typed readiness drift')
    else:
        TARGET.write_bytes(expected)
    print('PASS: 20 packages, 60 stages, 381 unique field groups, 3 unbound; no clinical approval asserted')


if __name__ == '__main__':
    main()
