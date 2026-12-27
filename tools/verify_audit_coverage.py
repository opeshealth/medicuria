#!/usr/bin/env python3
"""Every table that keeps who did what is accounted for in the central log.

A table is a trail when its name says so (audit, event, history, step, read, correction, release ...) and a column names a person. Each one must be
 - a source of services/audit-relay/config/sources.json, or in its "excluded" list with a reason, or
 - listed in registers/audit-trail-coverage.json: recorded in another audit table that is itself accounted for, or left out with a reason.
The columns every source names must exist in the CREATE TABLE. Reads files only."""
from pathlib import Path
import json, re, sys

ROOT = Path(__file__).resolve().parents[1]
CREATE = re.compile(r'CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+([a-z_.0-9]+)\s*\((.*?)\n?\s*\);', re.I | re.S)
VIEW = re.compile(r'CREATE\s+(?:OR\s+REPLACE\s+)?VIEW\s+([a-z_.0-9]+)[^;]*?\bAS\b(.*?);', re.I | re.S)
TRAIL = re.compile(r'(audit\w*|_events?|_history|_steps?|_reads?|_log|_corrections?|_releases?|_openings\w*|openings_against\w*|_resends?)(_quarantine)?$')
PERSON = re.compile(r'\b(actor_id|actor_digest|\w+_by)\s+(uuid|text|varchar|char)', re.I)

def name(table):
    return table.lower().removeprefix('public.')

def tables(root):
    found = {}
    for file in sorted(root.glob('services/*/db/**/*.sql')):
        text = re.sub(r'--[^\n]*', '', file.read_text(encoding='utf-8'))
        for m in CREATE.finditer(text):
            found.setdefault(name(m[1]), m[2])
    return found

def views(root):
    """The views a source may be read through (services/audit-relay/config/source-views)."""
    found = {}
    for file in sorted(root.glob('services/audit-relay/config/source-views/*.sql')):
        for m in VIEW.finditer(re.sub(r'--[^\n]*', '', file.read_text(encoding='utf-8'))):
            found[name(m[1])] = m[2]
    return found

# Every audit table must feed the central log or have a written reason why not.
def check(found, sources, register, feeds=None):
    problems = []
    feeds = feeds or {}
    defaults = sources['defaults']
    mapped = {name(s['table']): s for s in sources['sources']}
    excluded = {name(k): v for k, v in sources['excluded'].items()}
    listed = {name(k): v for k, v in register['tables'].items()}
    keys = [s['key'] for s in sources['sources']]
    problems += [f'source key used twice: {k}' for k in sorted({k for k in keys if keys.count(k) > 1})]
    for table, s in mapped.items():
        if table not in found and table not in feeds:
            problems.append(f'source table not found: {table}')
            continue
        columns = [s['eventId'], s['actor'], s.get('action'), s.get('subject'), s['occurredAt'], s.get('outcome')]
        columns += [s.get('setting', {}).get(part) for part in ('column', 'when', 'module')]
        for column in [c for c in columns if c] + s.get('scopeColumns', defaults['scopeColumns']):
            if not re.search(r'(^|[\s,(.])' + re.escape(column) + r'(\s|,)', found.get(table) or feeds[table], re.M):
                problems.append(f'source column not found: {table}.{column}')
        if ('action' in s) == ('fixedAction' in s):
            problems.append(f'source needs an action column or a fixed action: {table}')
    for table, body in found.items():
        if TRAIL.search(table) and PERSON.search(body) and table not in mapped and table not in excluded and table not in listed:
            problems.append(f'not in the central log and no reason given: {table}')
    for table, entry in listed.items():
        if table not in found:
            problems.append(f'listed table does not exist: {table}')
        if table in mapped or table in excluded:
            problems.append(f'listed table is already a source or excluded: {table}')
        if len(entry) != 1 or not set(entry) <= {'recordedIn', 'notATrail', 'notForwarded'}:
            problems.append(f'one of recordedIn, notATrail, notForwarded is needed: {table}')
            continue
        kind, value = next(iter(entry.items()))
        if kind == 'recordedIn':
            if name(value) not in mapped and name(value) not in excluded:
                problems.append(f'{table} is said to be recorded in {value}, which is neither a source nor excluded')
        elif len(value.strip()) < 20:
            problems.append(f'reason too short: {table}')
    return problems

def main(root=ROOT):
    sources = json.loads((root / 'services/audit-relay/config/sources.json').read_text(encoding='utf-8'))
    register = json.loads((root / 'registers/audit-trail-coverage.json').read_text(encoding='utf-8'))
    problems = check(tables(root), sources, register, views(root))
    for p in problems:
        print('FAIL', p)
    print(f"{len(sources['sources'])} sources, {len(register['tables'])} listed tables, {len(problems)} problems")
    return 1 if problems else 0

if __name__ == '__main__':
    sys.exit(main())
