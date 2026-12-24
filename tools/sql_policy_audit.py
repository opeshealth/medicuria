#!/usr/bin/env python3
"""Read-only audit of row-security policies, FORCE row security and foreign-key indexes in the SQL migrations.

Scans services/*/db/**/*.sql (one scope per service) and deploy/**/init/*.sql (one scope per folder) and reports:
  a. policies created without a TO <role> clause (they apply to PUBLIC), after later DROP POLICY / ALTER POLICY .. TO
  b. tables with ENABLE but never FORCE ROW LEVEL SECURITY (net state), and tables created with neither
  c. policies whose USING or WITH CHECK is literally (true), with the roles they are granted TO
  d. policies that mention patient_id, and tables with a patient_id column that no policy mentioning patient_id covers
  e. duplicate migration version numbers within one folder
  f. foreign keys whose referencing columns are not the leading columns of an index, primary key or unique constraint

Apply order inside a service follows deploy/synthetic/init/db-init.sh: db/migration/V*.sql by number, then
db/runtime-authority/R*.sql by number, then every other folder and file by name (identity: MANIFEST.sha256 order).

LIMITS. This is statement-level pattern matching, not a SQL parser, and it never contacts a database.
  - FOREACH <var> IN ARRAY ARRAY['a','b'] loops with EXECUTE format('...%I...', var) are expanded; the results are
    marked "dynamic". Any other dynamic SQL that touches policies, row security, keys, indexes or grants is listed
    under "unparsed" and is NOT counted. A count is therefore a floor wherever "unparsed" is not empty.
  - Statements inside IF ... THEN are treated as executed.
  - Unqualified and schema-qualified spellings of a table are matched by base name when that is unambiguous.
  - Roles, policies and grants made outside the scanned folders (init scripts, generated authority SQL, another
    service's folder) are not seen. "grantees" lists only grants found in the same scope.
  - Expression-leading, non-btree and partial indexes are not counted as covering a foreign key, except a partial index whose only
    condition is that a column of that key IS NOT NULL.

Usage: python tools/sql_policy_audit.py [--root DIR] [--json FILE] [--full]
"""
from __future__ import annotations

import argparse
import itertools
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VERSION = re.compile(r'^([VR])(\d+)__')
DOLLAR = re.compile(r'\$(?:[A-Za-z_][A-Za-z_0-9]*)?\$')
IDENT = r'(?:"[^"]+"|\w+)'
QNAME = rf'{IDENT}(?:\.{IDENT})?'
RELEVANT = re.compile(r'\bPOLICY\b|ROW\s+LEVEL\s+SECURITY|\bREFERENCES\b|\bINDEX\b|\bGRANT\b|\bREVOKE\b|'
                      r'FOREIGN\s+KEY|CREATE\s+TABLE|DROP\s+TABLE|ALTER\s+TABLE', re.I)
DML = ('SELECT', 'INSERT', 'UPDATE', 'DELETE')


# ---------------------------------------------------------------- lexing

# The column whose presence marks a table as holding one person's records. These are schema names and
# file positions read from the repository's own SQL, never row data.
SUBJECT_COLUMN = 'patient_id'

def segments(sql):
    """Yield (kind, start, end): code, sq ('..'), dq (".."), dollar ($t$..$t$), comment."""
    i, n, start = 0, len(sql), 0
    while i < n:
        c = sql[i]
        kind = end = None
        if c == '-' and sql.startswith('--', i):
            end = sql.find('\n', i)
            kind, end = 'comment', n if end < 0 else end
        elif c == '/' and sql.startswith('/*', i):
            depth, j = 1, i + 2
            while j < n and depth:
                if sql.startswith('/*', j):
                    depth, j = depth + 1, j + 2
                elif sql.startswith('*/', j):
                    depth, j = depth - 1, j + 2
                else:
                    j += 1
            kind, end = 'comment', j
        elif c == "'":
            j = i + 1
            while j < n:
                if sql[j] == "'":
                    if sql.startswith("''", j):
                        j += 2
                        continue
                    break
                j += 1
            kind, end = 'sq', min(j + 1, n)
        elif c == '"':
            j = sql.find('"', i + 1)
            kind, end = 'dq', n if j < 0 else j + 1
        elif c == '$':
            m = DOLLAR.match(sql, i)
            if m and (i == 0 or not (sql[i - 1].isalnum() or sql[i - 1] == '_')):
                j = sql.find(m.group(0), m.end())
                kind, end = 'dollar', n if j < 0 else j + len(m.group(0))
        if kind:
            if start < i:
                yield 'code', start, i
            yield kind, i, end
            i = start = end
        else:
            i += 1
    if start < n:
        yield 'code', start, n


def strip_comments(sql):
    """Comments become spaces; newlines are kept so offsets and line numbers stay true."""
    out = []
    for kind, a, b in segments(sql):
        out.append(re.sub(r'[^\n]', ' ', sql[a:b]) if kind == 'comment' else sql[a:b])
    return ''.join(out)


def split_top(sql, sep, depth_zero=True):
    """Split on sep outside strings (and outside parentheses when depth_zero). Returns [(text, offset)]."""
    parts, last, depth = [], 0, 0
    for kind, a, b in segments(sql):
        if kind != 'code':
            continue
        for i in range(a, b):
            c = sql[i]
            if c in '([':
                depth += 1
            elif c in ')]':
                depth -= 1
            elif c == sep and (depth <= 0 or not depth_zero):
                parts.append((sql[last:i], last))
                last = i + 1
    parts.append((sql[last:], last))
    return parts


def mask(sql):
    """Same length; string contents and everything inside parentheses become spaces (top-level keywords only)."""
    out, depth = list(sql), 0
    for kind, a, b in segments(sql):
        if kind != 'code':
            if kind != 'dq' or depth > 0:
                out[a:b] = ' ' * (b - a)
            continue
        for i in range(a, b):
            c = sql[i]
            if c == '(':
                depth += 1
                if depth > 1:
                    out[i] = ' '
            elif c == ')':
                depth -= 1
                if depth > 0:
                    out[i] = ' '
            elif depth > 0:
                out[i] = ' '
    return ''.join(out)


def paren_group(sql, pos):
    """sql[pos] must be '('. Returns (inner, index after the closing parenthesis) or (None, pos)."""
    depth = 0
    for kind, a, b in segments(sql[pos:]):
        if kind != 'code':
            continue
        for i in range(a, b):
            c = sql[pos + i]
            if c == '(':
                depth += 1
            elif c == ')':
                depth -= 1
                if depth == 0:
                    return sql[pos + 1:pos + i], pos + i + 1
    return None, pos


def norm(name):
    return '.'.join(p.strip().strip('"').lower() for p in name.strip().split('.'))


def squash(text):
    return re.sub(r'\s+', ' ', text).strip()


def string_value(expr):
    """Value of 'a' || 'b' || $t$c$t$; None when the expression is anything else."""
    out, expect = [], True
    for kind, a, b in segments(expr):
        piece = expr[a:b]
        if kind == 'code':
            rest = piece.strip()
            if rest.upper() == 'E' and expect:
                continue
            if rest == '' or (rest == '||' and not expect):
                expect = expect or rest == '||'
                continue
            return None
        if not expect:
            return None
        if kind == 'sq':
            out.append(piece[1:-1].replace("''", "'"))
        elif kind == 'dollar':
            tag = DOLLAR.match(piece).group(0)
            out.append(piece[len(tag):-len(tag)])
        else:
            return None
        expect = False
    return None if expect or not out else ''.join(out)


def format_sql(template, args):
    """PostgreSQL format() for %I %s %L and %n$I with plain string arguments."""
    pos = [0]

    def sub(m):
        if m.group(0) == '%%':
            return '%'
        if m.group(1):
            idx = int(m.group(1)) - 1
        else:
            idx, pos[0] = pos[0], pos[0] + 1
        if idx >= len(args):
            raise ValueError('too few format arguments')
        v = args[idx]
        return "'" + v.replace("'", "''") + "'" if m.group(2) == 'L' else v
    return re.sub(r'%%|%(?:(\d+)\$)?([IsL])', sub, template)


# ---------------------------------------------------------------- statements, with DO blocks expanded

LOOP_HEAD = re.compile(r'^(?:<<\w+>>\s*)?FOREACH\s+(\w+)\s+IN\s+ARRAY\s+(.*?)\s+LOOP\b', re.I | re.S)
OTHER_LOOP = re.compile(r'^(?:<<\w+>>\s*)?(?:FOR\b.*?\bLOOP\b|WHILE\b.*?\bLOOP\b|LOOP\b)', re.I | re.S)
PEEL = re.compile(r'^(?:BEGIN\b|ELSE\b|EXCEPTION\b|WHEN\b.*?\bTHEN\b|(?:IF|ELSIF|ELSEIF)\b.*?\bTHEN\b)', re.I | re.S)
DDL_START = re.compile(r'^(CREATE|ALTER|DROP|GRANT|REVOKE)\b', re.I)


def array_values(expr):
    m = re.match(r'^ARRAY\s*\[(.*)\]\s*(?:::\s*[\w.]+\s*(?:\[\s*\])?)?$', expr.strip(), re.I | re.S)
    if not m:
        return None
    vals = []
    for item, _ in split_top(m.group(1), ','):
        v = string_value(item)
        if v is None:
            return None
        vals.append(v)
    return vals


def expand_do(body, base):
    """Statements a DO block would run. Returns ([(sql, offset, dynamic)], [(reason, sql, offset)])."""
    out, unparsed, loops = [], [], []
    for raw, off in split_top(body, ';', depth_zero=False):
        text = raw
        while True:
            lead = len(text) - len(text.lstrip())
            text, off = text[lead:], off + lead
            if not text:
                break
            m = LOOP_HEAD.match(text)
            if m:
                loops.append((m.group(1).lower(), array_values(m.group(2))))
            else:
                m = OTHER_LOOP.match(text)
                if m:
                    loops.append((None, None))
                else:
                    m = PEEL.match(text)
            if not m:
                break
            text, off = text[m.end():], off + m.end()
        if not text:
            continue
        if re.match(r'^END\s+LOOP\b', text, re.I):
            if loops:
                loops.pop()
            continue
        if re.match(r'^(DECLARE|END|RAISE|PERFORM|RETURN|NULL|GET|SET)\b', text, re.I) and not re.match(r'^DECLARE\b.*\bBEGIN\b', text, re.I | re.S):
            continue
        m = re.match(r'^DECLARE\b.*?\bBEGIN\b', text, re.I | re.S)
        if m:
            # declarations and the block's BEGIN arrive as one piece only when a declaration has no semicolon
            text, off = text[m.end():].lstrip(), off + m.end()
            if not text:
                continue
        known = {v: vals for v, vals in loops if v and vals is not None}
        blind = any(vals is None for _, vals in loops)
        if DDL_START.match(text):
            if blind and RELEVANT.search(text):
                unparsed.append(('static statement inside a loop that could not be read', text, base + off))
            else:
                out.append((text, base + off, bool(loops)))
            continue
        m = re.match(r'^EXECUTE\s+(.*)$', text, re.I | re.S)
        if m:
            expr = m.group(1).strip()
            fm = re.match(r'^format\s*\(', expr, re.I)
            if fm:
                inner, end = paren_group(expr, fm.end() - 1)
                args = [a for a, _ in split_top(inner, ',')] if inner is not None and not expr[end:].strip() else None
                template = string_value(args[0]) if args else None
                names = [a.strip().lower() for a in args[1:]] if args else []
                if template is not None and all(n in known for n in names) and not blind:
                    order = sorted(set(names))
                    try:
                        for combo in itertools.product(*(known[n] for n in order)):
                            env = dict(zip(order, combo))
                            out.append((format_sql(template, [env[n] for n in names]), base + off, True))
                    except ValueError:
                        unparsed.append(('format() placeholders do not match its arguments', text, base + off))
                    continue
            else:
                literal = string_value(expr)
                if literal is not None and not blind:
                    out.append((literal, base + off, True))
                    continue
            if RELEVANT.search(text):
                unparsed.append(('dynamic SQL that could not be expanded', text, base + off))
            continue
        # plain plpgsql (assignments, SELECT INTO ...) is not schema DDL
    return out, unparsed


def statements(sql):
    """Top-level statements of one file with DO blocks expanded: ([(sql, offset, dynamic)], unparsed)."""
    sql = strip_comments(sql)
    out, unparsed = [], []
    for raw, off in split_top(sql, ';', depth_zero=False):
        lead = len(raw) - len(raw.lstrip())
        text, off = raw.strip(), off + lead
        if not text:
            continue
        if re.match(r'^DO\b', text, re.I):
            body = None
            for kind, a, b in segments(text):
                if kind == 'dollar':
                    tag = DOLLAR.match(text[a:b]).group(0)
                    body, body_off = text[a + len(tag):b - len(tag)], off + a + len(tag)
                    break
                if kind == 'sq':
                    break
            if body is None:
                if RELEVANT.search(text):
                    unparsed.append(('DO block without a dollar-quoted body', text, off))
                continue
            got, bad = expand_do(strip_comments(body), body_off)
            out.extend(got)
            unparsed.extend(bad)
        elif re.match(r'^CREATE\s+(OR\s+REPLACE\s+)?(FUNCTION|PROCEDURE)\b', text, re.I):
            if re.search(r'\bEXECUTE\b[^;]*(POLICY|ROW\s+LEVEL\s+SECURITY)', text, re.I):
                unparsed.append(('function body changes policies or row security at run time', text, off))
        else:
            out.append((text, off, False))
    return out, unparsed


# ---------------------------------------------------------------- schema model for one scope

class Scope:
    def __init__(self, name):
        self.name = name
        self.tables = {}      # name -> dict
        self.policies = {}    # (table, policy) -> dict
        self.unparsed = []
        self.where = ''
        self.dynamic = False

    def note(self, reason, sql):
        self.unparsed.append({'at': self.where, 'reason': reason, 'statement': squash(sql)[:240]})

    def resolve(self, raw):
        name = norm(raw)
        if name in self.tables:
            return name
        base = name.split('.')[-1]
        hits = [t for t in self.tables if t.split('.')[-1] == base and ('.' in t) != ('.' in name)]
        return hits[0] if len(hits) == 1 else name

    def table(self, raw, create=False):
        name = self.resolve(raw)
        if name not in self.tables:
            self.tables[name] = {'created': self.where if create else None, 'columns': {}, 'enabled': False,
                                 'forced': False, 'fks': [], 'indexes': [], 'grants': {}, 'partition_of': None}
        elif create and not self.tables[name]['created']:
            self.tables[name]['created'] = self.where
        return self.tables[name]

    # ---- tables
    def add_column(self, t, tname, item):
        m = re.match(rf'^({IDENT})\s*(.*)$', item.strip(), re.S)
        if not m:
            return self.note('column definition not understood', item)
        col, rest = norm(m.group(1)), m.group(2)
        t['columns'][col] = self.where
        top = mask(rest)
        r = re.search(rf'\bREFERENCES\s+({QNAME})', top, re.I)
        if r:
            t['fks'].append({'columns': [col], 'references': norm(r.group(1)), 'constraint': None, 'at': self.where})
        if re.search(r'\bPRIMARY\s+KEY\b', top, re.I):
            t['indexes'].append({'name': None, 'columns': [col], 'kind': 'primary key', 'usable': True})
        elif re.search(r'\bUNIQUE\b', top, re.I):
            t['indexes'].append({'name': None, 'columns': [col], 'kind': 'unique', 'usable': True})

    def add_constraint(self, t, item):
        text = item.strip()
        cname = None
        m = re.match(rf'^CONSTRAINT\s+({IDENT})\s+(.*)$', text, re.I | re.S)
        if m:
            cname, text = norm(m.group(1)), m.group(2).strip()
        m = re.match(r'^(PRIMARY\s+KEY|UNIQUE(?:\s+NULLS\s+(?:NOT\s+)?DISTINCT)?)\s*\(', text, re.I)
        if m:
            inner, _ = paren_group(text, m.end() - 1)
            cols = [norm(c) for c, _ in split_top(inner or '', ',')]
            kind = 'primary key' if m.group(1).upper().startswith('PRIMARY') else 'unique'
            t['indexes'].append({'name': cname, 'columns': cols, 'kind': kind, 'usable': True})
            return
        m = re.match(r'^FOREIGN\s+KEY\s*\(', text, re.I)
        if m:
            inner, end = paren_group(text, m.end() - 1)
            r = re.match(rf'\s*REFERENCES\s+({QNAME})', text[end:], re.I)
            if inner is None or not r:
                return self.note('foreign key not understood', item)
            t['fks'].append({'columns': [norm(c) for c, _ in split_top(inner, ',')], 'references': norm(r.group(1)),
                             'constraint': cname, 'at': self.where})
            return
        if re.match(r'^(CHECK|EXCLUDE)\b', text, re.I):
            return
        self.note('table constraint not understood', item)

    def create_table(self, sql):
        m = re.match(rf'^CREATE\s+(?:(UNLOGGED|TEMP|TEMPORARY|GLOBAL\s+TEMPORARY|LOCAL\s+TEMPORARY)\s+)?TABLE\s+'
                     rf'(?:IF\s+NOT\s+EXISTS\s+)?({QNAME})\s*(.*)$', sql, re.I | re.S)
        if not m:
            return self.note('CREATE TABLE not understood', sql)
        if m.group(1) and 'TEMP' in m.group(1).upper():
            return
        rest = m.group(3)
        p = re.match(rf'^PARTITION\s+OF\s+({QNAME})', rest, re.I)
        if p:
            t = self.table(m.group(2), create=True)
            parent = self.tables.get(self.resolve(p.group(1)))
            t['partition_of'] = self.resolve(p.group(1))
            if parent:
                t['columns'].update(parent['columns'])
            return
        if not rest.startswith('('):
            return self.note('CREATE TABLE without a column list (AS / LIKE / OF) is not modelled', sql)
        inner, _ = paren_group(rest, 0)
        if inner is None:
            return self.note('CREATE TABLE column list not balanced', sql)
        existed = self.resolve(m.group(2)) in self.tables and self.tables[self.resolve(m.group(2))]['created']
        t = self.table(m.group(2), create=True)
        if existed:
            return  # CREATE TABLE IF NOT EXISTS on a table an earlier file made: the earlier definition stands
        for item, _ in split_top(inner, ','):
            if not item.strip():
                continue
            if re.match(r'^\s*(CONSTRAINT|PRIMARY\s+KEY|UNIQUE|FOREIGN\s+KEY|CHECK|EXCLUDE)\b', item, re.I):
                self.add_constraint(t, item)
            elif re.match(r'^\s*LIKE\b', item, re.I):
                self.note('LIKE in a column list is not modelled', item)
            else:
                self.add_column(t, m.group(2), item)

    def alter_table(self, sql):
        m = re.match(rf'^ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?({QNAME})\s*\*?\s+(.*)$', sql, re.I | re.S)
        if not m:
            return self.note('ALTER TABLE not understood', sql)
        t = self.table(m.group(1))
        for action, _ in split_top(m.group(2), ','):
            a = action.strip()
            up = squash(a).upper()
            if up == 'ENABLE ROW LEVEL SECURITY':
                t['enabled'] = True
            elif up == 'DISABLE ROW LEVEL SECURITY':
                t['enabled'] = False
            elif up == 'FORCE ROW LEVEL SECURITY':
                t['forced'] = True
            elif up == 'NO FORCE ROW LEVEL SECURITY':
                t['forced'] = False
            elif re.match(r'^ADD\b', a, re.I):
                body = re.sub(r'^ADD\s+', '', a, flags=re.I)
                if re.match(r'^(CONSTRAINT|PRIMARY\s+KEY|UNIQUE|FOREIGN\s+KEY|CHECK|EXCLUDE)\b', body, re.I):
                    self.add_constraint(t, body)
                else:
                    body = re.sub(r'^COLUMN\s+', '', body, flags=re.I)
                    body = re.sub(r'^IF\s+NOT\s+EXISTS\s+', '', body, flags=re.I)
                    self.add_column(t, m.group(1), body)
            elif re.match(r'^DROP\s+CONSTRAINT\b', a, re.I):
                c = norm(re.sub(r'^DROP\s+CONSTRAINT\s+(IF\s+EXISTS\s+)?', '', a, flags=re.I).split()[0])
                t['fks'] = [f for f in t['fks'] if f['constraint'] != c]
                t['indexes'] = [i for i in t['indexes'] if i['name'] != c]
            elif re.match(r'^DROP\s+(COLUMN\s+)?', a, re.I) and not re.match(r'^DROP\s+(DEFAULT|NOT|IDENTITY|EXPRESSION)', a, re.I):
                c = norm(re.sub(r'^DROP\s+(COLUMN\s+)?(IF\s+EXISTS\s+)?', '', a, flags=re.I).split()[0])
                t['columns'].pop(c, None)
                t['fks'] = [f for f in t['fks'] if c not in f['columns']]
                t['indexes'] = [i for i in t['indexes'] if c not in i['columns']]
            elif re.match(r'^RENAME\s+TO\b', a, re.I):
                old = self.resolve(m.group(1))
                new = norm(a.split()[-1])
                if '.' in old and '.' not in new:
                    new = old.rsplit('.', 1)[0] + '.' + new
                self.tables[new] = self.tables.pop(old)
                for key in [k for k in self.policies if k[0] == old]:
                    self.policies[(new, key[1])] = self.policies.pop(key)
            elif re.match(r'^RENAME\s+CONSTRAINT\b', a, re.I):
                pass
            elif re.match(r'^RENAME\b', a, re.I):
                r = re.match(rf'^RENAME\s+(?:COLUMN\s+)?({IDENT})\s+TO\s+({IDENT})$', a, re.I)
                if not r:
                    self.note('RENAME not understood', sql)
                    continue
                old, new = norm(r.group(1)), norm(r.group(2))
                if old in t['columns']:
                    t['columns'][new] = t['columns'].pop(old)
                for f in t['fks']:
                    f['columns'] = [new if c == old else c for c in f['columns']]
                for i in t['indexes']:
                    i['columns'] = [new if c == old else c for c in i['columns']]
            # every other action (ALTER COLUMN, OWNER TO, VALIDATE, triggers, ...) does not change what is reported

    def create_index(self, sql):
        m = re.match(rf'^CREATE\s+(UNIQUE\s+)?INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?(?:(?!ON\b)({IDENT})\s+)?'
                     rf'ON\s+(?:ONLY\s+)?({QNAME})\s*(?:USING\s+(\w+)\s*)?\(', sql, re.I | re.S)
        if not m:
            return self.note('CREATE INDEX not understood', sql)
        inner, end = paren_group(sql, m.end() - 1)
        if inner is None:
            return self.note('CREATE INDEX column list not balanced', sql)
        cols = []
        for item, _ in split_top(inner, ','):
            c = re.match(rf'^\s*({IDENT})(\s+[\w.]+)*\s*$', item)
            cols.append(norm(c.group(1)) if c else None)
        partial = bool(re.search(r'\bWHERE\b', mask(sql[end:]), re.I))
        # Rows left out only because one of the index's own columns is null are never looked up by a foreign key, so PostgreSQL uses such an
        # index for the key's checks. Any other condition leaves out rows the check needs.
        only = re.fullmatch(rf'\s*WHERE\s+({IDENT})\s+IS\s+NOT\s+NULL\s*;?\s*', sql[end:], re.I)
        not_null = norm(only.group(1)) if only else None
        method = (m.group(4) or 'btree').lower()
        self.table(m.group(3))['indexes'].append({
            'name': norm(m.group(2)) if m.group(2) else None, 'columns': cols,
            'kind': ('unique ' if m.group(1) else '') + 'index' + (' (partial)' if partial else '') + ('' if method == 'btree' else f' ({method})'),
            'not_null': not_null, 'usable': (not partial or not_null in cols) and method == 'btree'})

    # ---- policies
    def policy_clauses(self, rest, sql):
        top = mask(rest)
        marks = sorted((m.start(), m.end(), k) for k, pat in (
            ('as', r'\bAS\s+(?:PERMISSIVE|RESTRICTIVE)\b'), ('for', r'\bFOR\s+(?:ALL|SELECT|INSERT|UPDATE|DELETE)\b'),
            ('to', r'\bTO\b'), ('using', r'\bUSING\b'), ('check', r'\bWITH\s+CHECK\b')) for m in re.finditer(pat, top, re.I))
        got = {}
        if marks and top[:marks[0][0]].strip() or (not marks and top.strip()):
            self.note('policy clause not understood', sql)
            return None
        for i, (a, b, k) in enumerate(marks):
            nxt = marks[i + 1][0] if i + 1 < len(marks) else len(rest)
            piece = rest[b:nxt].strip()
            if k in got:
                self.note('policy clause repeated', sql)
                return None
            if k == 'to':
                got['to'] = [norm(r) for r, _ in split_top(piece, ',') if r.strip()]
            elif k in ('using', 'check'):
                if not piece.startswith('('):
                    self.note('policy expression not parenthesised', sql)
                    return None
                inner, end = paren_group(piece, 0)
                if inner is None or piece[end:].strip():
                    self.note('policy expression not understood', sql)
                    return None
                got[k] = squash(inner)
            elif k == 'for':
                got['for'] = top[a:b].split()[-1].upper()
            else:
                got['as'] = top[a:b].split()[-1].upper()
        return got

    def create_policy(self, sql):
        m = re.match(rf'^CREATE\s+POLICY\s+({IDENT})\s+ON\s+({QNAME})\s*(.*)$', sql, re.I | re.S)
        if not m:
            return self.note('CREATE POLICY not understood', sql)
        got = self.policy_clauses(m.group(3), sql)
        if got is None:
            return
        table = self.resolve(m.group(2))
        self.table(table)
        self.policies[(table, norm(m.group(1)))] = {
            'at': self.where, 'for': got.get('for', 'ALL'), 'as': got.get('as', 'PERMISSIVE'), 'to': got.get('to'),
            'using': got.get('using'), 'check': got.get('check'), 'dynamic': self.dynamic, 'to_altered_at': None}

    def alter_policy(self, sql):
        m = re.match(rf'^ALTER\s+POLICY\s+({IDENT})\s+ON\s+({QNAME})\s*(.*)$', sql, re.I | re.S)
        if not m:
            return self.note('ALTER POLICY not understood', sql)
        key = (self.resolve(m.group(2)), norm(m.group(1)))
        r = re.match(rf'^RENAME\s+TO\s+({IDENT})$', m.group(3).strip(), re.I)
        if key not in self.policies:
            return self.note('ALTER POLICY on a policy this scope never created', sql)
        if r:
            self.policies[(key[0], norm(r.group(1)))] = self.policies.pop(key)
            return
        got = self.policy_clauses(m.group(3), sql)
        if got is None:
            return
        p = self.policies[key]
        if 'to' in got:
            p['to'], p['to_altered_at'] = got['to'], self.where
        for k in ('using', 'check'):
            if k in got:
                p[k] = got[k]

    def drop(self, sql):
        m = re.match(rf'^DROP\s+POLICY\s+(?:IF\s+EXISTS\s+)?({IDENT})\s+ON\s+({QNAME})', sql, re.I)
        if m:
            self.policies.pop((self.resolve(m.group(2)), norm(m.group(1))), None)
            return
        m = re.match(r'^DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?(.*?)(?:\s+(?:CASCADE|RESTRICT))?$', sql, re.I | re.S)
        if m:
            for raw, _ in split_top(m.group(1), ','):
                name = self.resolve(raw)
                self.tables.pop(name, None)
                for key in [k for k in self.policies if k[0] == name]:
                    del self.policies[key]
            return
        m = re.match(r'^DROP\s+INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+EXISTS\s+)?(.*?)(?:\s+(?:CASCADE|RESTRICT))?$', sql, re.I | re.S)
        if m:
            gone = {norm(raw).split('.')[-1] for raw, _ in split_top(m.group(1), ',')}
            for t in self.tables.values():
                t['indexes'] = [i for i in t['indexes'] if i['name'] not in gone]
            return
        if re.match(r'^DROP\s+SCHEMA\b', sql, re.I):
            self.note('DROP SCHEMA is not modelled', sql)

    # ---- grants (only to say which roles the same scope lets reach a table)
    def grant(self, sql, revoke=False):
        word = 'FROM' if revoke else 'TO'
        top = mask(sql)
        on = re.search(r'\bON\b', top, re.I)
        to = re.search(rf'\b{word}\b', top[on.end():] if on else '', re.I)
        if not on or not to:
            return  # role membership
        privs_raw = re.sub(r'^(GRANT|REVOKE)\s+(GRANT\s+OPTION\s+FOR\s+)?', '', sql[:on.start()], flags=re.I)
        obj = sql[on.end():on.end() + to.start()].strip()
        roles = re.sub(r'\s+(WITH\s+GRANT\s+OPTION|GRANTED\s+BY\s+\S+|CASCADE|RESTRICT)\s*$', '', sql[on.end() + to.end():].strip(), flags=re.I)
        roles = [norm(re.sub(r'^GROUP\s+', '', r.strip(), flags=re.I)) for r, _ in split_top(roles, ',') if r.strip()]
        if re.match(r'^(FUNCTION|PROCEDURE|ROUTINE|SCHEMA|SEQUENCE|DATABASE|TYPE|DOMAIN|LANGUAGE|TABLESPACE|PARAMETER|'
                    r'FOREIGN|LARGE|ALL\s+(SEQUENCES|FUNCTIONS|PROCEDURES|ROUTINES))\b', obj, re.I):
            return
        m = re.match(rf'^ALL\s+TABLES\s+IN\s+SCHEMA\s+(.*)$', obj, re.I | re.S)
        if m:
            schemas = {norm(s) for s, _ in split_top(m.group(1), ',')}
            targets = [t for n, t in self.tables.items() if n.rsplit('.', 1)[0] in schemas and '.' in n]
        else:
            obj = re.sub(r'^TABLE\s+', '', obj, flags=re.I)
            targets = [self.table(raw) for raw, _ in split_top(obj, ',') if raw.strip()]
        privs = set()
        for p, _ in split_top(privs_raw, ','):
            word1 = re.sub(r'\(.*', '', squash(p), flags=re.S).strip().upper()
            privs.update(('SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER')
                         if word1 in ('ALL', 'ALL PRIVILEGES') else (word1,))
        for t in targets:
            for role in roles:
                have = t['grants'].setdefault(role, set())
                if revoke:
                    have -= privs
                    if not have:
                        del t['grants'][role]
                else:
                    have |= privs

    def apply(self, sql, dynamic):
        self.dynamic = dynamic
        head = squash(sql[:60]).upper()
        if head.startswith('CREATE POLICY'):
            self.create_policy(sql)
        elif head.startswith('ALTER POLICY'):
            self.alter_policy(sql)
        elif re.match(r'CREATE\s+(\w+\s+)*TABLE\b', head) and not head.startswith('CREATE FOREIGN'):
            self.create_table(sql)
        elif head.startswith('ALTER TABLE'):
            self.alter_table(sql)
        elif re.match(r'CREATE\s+(UNIQUE\s+)?INDEX\b', head):
            self.create_index(sql)
        elif head.startswith('DROP '):
            self.drop(sql)
        elif head.startswith('GRANT '):
            self.grant(sql)
        elif head.startswith('REVOKE '):
            self.grant(sql, revoke=True)


# ---------------------------------------------------------------- files, order, report

def version_key(path):
    m = VERSION.match(path.name)
    return (0, int(m.group(2)), path.name) if m else (1, 0, path.name)


def ordered_files(db_dir):
    files = sorted(db_dir.rglob('*.sql'))
    manifest = db_dir / 'MANIFEST.sha256'
    listed = []
    if manifest.is_file():
        for line in manifest.read_text(encoding='utf-8', errors='replace').splitlines():
            parts = line.split()
            if parts and not line.startswith('#') and parts[-1].endswith('.sql'):
                listed.append(parts[-1])

    def key(p):
        rel = p.relative_to(db_dir)
        folder = rel.parent.as_posix()
        rank = {'migration': 0, 'runtime-authority': 1}.get(folder, 2)
        if folder == '.' and p.name in listed:
            return (rank, folder, (0, listed.index(p.name), p.name))
        return (rank, folder, version_key(p))
    return sorted(files, key=key)


def scopes(root):
    for db in sorted(root.glob('services/*/db')):
        if db.is_dir():
            yield db.parent.name, db, ordered_files(db)
    deploy = root / 'deploy'
    if deploy.is_dir():
        for d in sorted({p.parent for p in deploy.rglob('*.sql') if p.parent.name == 'init'}):
            yield d.relative_to(root).as_posix(), d, sorted(d.glob('*.sql'))


def duplicates(files, root):
    seen = {}
    for f in files:
        m = VERSION.match(f.name)
        if m:
            seen.setdefault((f.parent.relative_to(root).as_posix(), m.group(1) + str(int(m.group(2)))), []).append(f.name)
    return [{'folder': k[0], 'version': k[1], 'files': sorted(v)} for k, v in sorted(seen.items()) if len(v) > 1]


def is_true(expr):
    if expr is None:
        return False
    e = expr.strip()
    while e.startswith('(') and paren_group(e, 0)[1] == len(e):
        e = e[1:-1].strip()
    return e.lower() == 'true'


def fk_covered(fk, table):
    want = set(fk['columns'])
    for i in table['indexes']:
        lead = i['columns'][:len(want)]
        if i['usable'] and None not in lead and set(lead) == want and i.get('not_null') in {None, *want}:
            return True
    return False


# Reads the SQL of one service in order and finds tables and policies that break the rules. What cannot be parsed is reported, not
# guessed.
def audit_scope(name, files, root):
    s = Scope(name)
    for f in files:
        text = f.read_text(encoding='utf-8', errors='replace')
        rel = f.relative_to(root).as_posix()
        stmts, bad = statements(text)
        clean = strip_comments(text)
        events = [(off, 0, sql, dyn) for sql, off, dyn in stmts] + [(off, 1, (reason, sql), None) for reason, sql, off in bad]
        for off, kind, payload, dyn in sorted(events, key=lambda e: e[0]):
            s.where = f'{rel}:{clean.count(chr(10), 0, off) + 1}'
            if kind:
                s.note(*payload)
            else:
                try:
                    s.apply(payload, dyn)
                except Exception as exc:  # a statement shape nobody planned for is reported, never guessed
                    s.note(f'parser error: {type(exc).__name__}: {exc}', payload)
    pol = [dict(table=t, policy=p, **v) for (t, p), v in sorted(s.policies.items())]

    def grantees(t):
        return {r: sorted(p) for r, p in sorted(s.tables.get(t, {'grants': {}})['grants'].items())}
    without_to = [{'at': p['at'], 'table': p['table'], 'policy': p['policy'], 'for': p['for'], 'dynamic': p['dynamic'],
                   'grantees': grantees(p['table'])} for p in pol if not p['to']]
    literal_true = [{'at': p['at'], 'table': p['table'], 'policy': p['policy'], 'for': p['for'], 'to': p['to'] or ['PUBLIC'],
                     'using_true': is_true(p['using']), 'with_check_true': is_true(p['check'])}
                    for p in pol if is_true(p['using']) or is_true(p['check'])]
    mentions = [p for p in pol if re.search(r'\bpatient_id\b', (p['using'] or '') + ' ' + (p['check'] or ''), re.I)]
    covered = {p['table'] for p in mentions}
    created = {n: t for n, t in sorted(s.tables.items()) if t['created']}
    fks = [{'at': f['at'], 'table': n, 'columns': f['columns'], 'references': f['references'], 'constraint': f['constraint']}
           for n, t in created.items() for f in t['fks']]
    return {
        'files': len(files),
        'tables': len(created),
        'policies': len(pol),
        'policies_dynamic': sum(1 for p in pol if p['dynamic']),
        'a_policies_without_to': without_to,
        'b_enable_without_force': [{'table': n, 'created': t['created']} for n, t in created.items() if t['enabled'] and not t['forced']],
        'b_no_row_security': [{'table': n, 'created': t['created'], 'partition_of': t['partition_of']}
                              for n, t in created.items() if not t['enabled']],
        'b_row_security_on_tables_created_elsewhere': [{'table': n, 'enabled': t['enabled'], 'forced': t['forced']}
                                                       for n, t in sorted(s.tables.items()) if not t['created'] and (t['enabled'] or t['forced'])],
        'c_literal_true': literal_true,
        'd_subject_scoped_policies': [{'at': p['at'], 'table': p['table'], 'policy': p['policy']} for p in mentions],
        'd_unscoped_subject_tables': [{'table': n, 'column_at': t['columns'][SUBJECT_COLUMN]}
                                                       for n, t in created.items() if SUBJECT_COLUMN in t['columns'] and n not in covered],
        'd_subject_tables': sum(1 for t in created.values() if SUBJECT_COLUMN in t['columns']),
        'e_duplicate_versions': duplicates(files, root),
        'f_foreign_keys': len(fks),
        'f_foreign_keys_without_leading_index': [f for f in fks if not fk_covered(f, s.tables[f['table']])],
        'unparsed': s.unparsed,
    }


LISTS = ('a_policies_without_to', 'b_enable_without_force', 'b_no_row_security', 'c_literal_true',
         'd_subject_scoped_policies', 'd_unscoped_subject_tables', 'e_duplicate_versions',
         'f_foreign_keys_without_leading_index', 'unparsed')


def audit(root):
    root = Path(root)
    result = {'scopes': {name: audit_scope(name, files, root) for name, _, files in scopes(root)}}
    totals = {k: sum(len(s[k]) for s in result['scopes'].values()) for k in LISTS}
    for k in ('files', 'tables', 'policies', 'policies_dynamic', 'f_foreign_keys', 'd_subject_tables'):
        totals[k] = sum(s[k] for s in result['scopes'].values())
    result['totals'] = totals
    return result


def summary(result, full=False):
    t = result['totals']
    lines = [
        f"scanned {t['files']} SQL files in {len(result['scopes'])} scopes: {t['tables']} tables, {t['policies']} policies "
        f"({t['policies_dynamic']} expanded from loops), {t['f_foreign_keys']} foreign keys",
        f"a. policies without TO <role> (PUBLIC):            {t['a_policies_without_to']} of {t['policies']}",
        f"b. ENABLE without FORCE row security:              {t['b_enable_without_force']}",
        f"b. tables created with no row security at all:     {t['b_no_row_security']}",
        f"c. policies with USING/WITH CHECK literally true:  {t['c_literal_true']}",
        f"d. policies mentioning patient_id:                 {t['d_subject_scoped_policies']}",
        f"d. tables with patient_id, no such policy:         {t['d_unscoped_subject_tables']} of {t['d_subject_tables']}",
        f"e. duplicate migration versions:                   {t['e_duplicate_versions']}",
        f"f. foreign keys without a leading index:           {t['f_foreign_keys_without_leading_index']} of {t['f_foreign_keys']}",
        f"unparsed statements (not counted above):           {t['unparsed']}",
        '',
        f"{'scope':34}{'pol':>5}{'a':>5}{'b-enf':>6}{'b-none':>7}{'c':>4}{'d-pol':>6}{'d-tab':>6}{'e':>3}{'fk':>5}{'f':>5}{'unp':>5}",
    ]
    for name, s in result['scopes'].items():
        lines.append(f"{name[:33]:34}{s['policies']:>5}{len(s['a_policies_without_to']):>5}{len(s['b_enable_without_force']):>6}"
                     f"{len(s['b_no_row_security']):>7}{len(s['c_literal_true']):>4}{len(s['d_subject_scoped_policies']):>6}"
                     f"{len(s['d_unscoped_subject_tables']):>6}{len(s['e_duplicate_versions']):>3}"
                     f"{s['f_foreign_keys']:>5}{len(s['f_foreign_keys_without_leading_index']):>5}{len(s['unparsed']):>5}")
    if full:
        for name, s in result['scopes'].items():
            for k in LISTS:
                for item in s[k]:
                    lines.append(f'{name} {k}: {json.dumps(item, sort_keys=True)}')
    return '\n'.join(lines)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('--root', default=str(ROOT))
    ap.add_argument('--json', help='write the full result to this file ("-" for standard output)')
    ap.add_argument('--full', action='store_true', help='print every listed item, not only the counts')
    args = ap.parse_args(argv)
    result = audit(args.root)
    if args.json == '-':
        print(json.dumps(result, indent=1, sort_keys=True))
        return 0
    if args.json:
        Path(args.json).write_text(json.dumps(result, indent=1, sort_keys=True) + '\n', encoding='utf-8')
    print(summary(result, args.full))
    return 0


if __name__ == '__main__':
    sys.exit(main())
