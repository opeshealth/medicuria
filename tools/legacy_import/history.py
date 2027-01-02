#!/usr/bin/env python3
"""What a hospital's former system held about its patients, made ready for former_clinical_records (V1697).

Usage: python history.py SOURCE.sqlite PLAN.json OUTPUT_FOLDER [--patients N]

The source is opened read only. The plan names the hospital's ids and, for each table of the former system, which column is which; nothing about any
hospital stands in this program. One file is written for each part (visits, laboratory, ...), so each part can go live by itself:

<part>.sql       for psql as the database owner. One transaction for each batch of rows; stopped half-way, it is run again and skips what is there.
report.json      for each source table: rows read, rows written, and why a row was not written, with source ids where a person must look.

The files hold patient data: keep them off every repository and delete them after the import. A row without its patient in the source is not guessed: it
is listed. Patients must be loaded first (patients.py); the id of a patient is worked out in the same way here.
"""
import argparse
import collections
import datetime
import json
import pathlib
import re
import sqlite3
import zoneinfo

from legacy_import import SECRET, lit, uid
from patients import UTC, text

BATCH = 1000


def instant(value):
    try:
        found = datetime.datetime.fromisoformat(str(value)[:19])
    except ValueError:
        return None
    return found if 1900 <= found.year <= 2200 else None


def iso(value):
    found = instant(value) if value else None
    return found.isoformat() + "Z" if found else None


class History:
    def __init__(self, source, plan, folder, limit):
        self.plan, self.folder, self.zone = plan, folder, zoneinfo.ZoneInfo(plan["time_zone"])
        self.db = sqlite3.connect(pathlib.Path(source).resolve().as_uri() + "?mode=ro", uri=True)
        self.db.row_factory = sqlite3.Row
        p = plan["columns"]["patient"]
        rows = self.db.execute('SELECT "%s" FROM "%s" ORDER BY "%s","%s"%s' % (p["id"], p["table"], p["created"], p["id"], " LIMIT %d" % limit if limit else ""))
        self.patients, self.limited = {r[0] for r in rows}, bool(limit)
        self.names = {k: {str(r[0]): text(" ".join(str(x) for x in r[1:] if x)) for r in self.db.execute(
            'SELECT "%s",%s FROM "%s"' % (v["id"], ",".join('"%s"' % c for c in v["name"]), v["table"]))} for k, v in plan.get("names", {}).items()}
        self.visits = {}
        self.report, self.out, self.held = collections.defaultdict(lambda: {"rows": 0, "written": 0, "not written": collections.Counter(), "source ids": collections.defaultdict(list)}), {}, collections.defaultdict(list)

    def columns(self, table):
        return {r[1] for r in self.db.execute('PRAGMA table_info("%s")' % table.replace('"', ""))}

    def refuse(self, table, source_id, why, several=1):
        self.report[table]["not written"][why] += several
        if source_id is not None:
            self.report[table]["source ids"][why].append(source_id)

    def fields(self, spec, r):
        """The values by name. An empty value is left out; nothing is worked out or corrected."""
        out = {}
        for name, column in spec.get("fields", {}).items():
            out[name] = text(r[column], 4000)
        for name, column in spec.get("moments", {}).items():
            out[name] = iso(r[column])
        for name, column in spec.get("local_days", {}).items():
            found = instant(r[column]) if r[column] else None
            out[name] = str(found.replace(tzinfo=UTC).astimezone(self.zone).date()) if found else None
        for name, (column, kind) in spec.get("lookups", {}).items():
            key = text(r[column])
            out[name] = (self.names[kind].get(key) or key) if key and key != "0" else None
        for name, column in spec.get("flags", {}).items():
            out[name] = {"1": "YES", "0": "NO"}.get(str(r[column]))
        for name, (column, words) in spec.get("words", {}).items():
            out[name] = words.get(str(r[column]), text(r[column]))
        zero = set(spec.get("zero_is_empty", []))
        return {k: v for k, v in out.items() if v and not (k in zero and re.fullmatch(r"0+(\.0+)?", v))}

    def name(self, spec):
        return "%s (%s)" % (spec["table"], spec["kind"])

    def write(self, spec, r, fields, lines=None, state=None, part_of=""):
        """Writes one record; False when it could not be written, and the reason is then in the report."""
        table, source_id, name = spec["table"], str(r[spec["id"]]) + part_of, self.name(spec)
        patient = r[spec["patient"]] if spec["patient"] else None
        if not patient and spec.get("patient_by_visit") and r[spec["visit"]]:
            for v in spec["patient_by_visit"]:
                if v["table"] not in self.visits:
                    self.visits[v["table"]] = dict(self.db.execute('SELECT "%s","%s" FROM "%s"' % (v["id"], v["patient"], v["table"])).fetchall())
                patient = patient or self.visits[v["table"]].get(r[spec["visit"]])
        if patient not in self.patients:
            if not self.limited:
                self.refuse(name, source_id, "no patient given in the source" if not patient else "its patient is not in the source")
            return False
        at = iso(r[spec["at"]])
        if not at:
            self.refuse(name, source_id, "no usable date")
            return False
        if state is None and spec.get("state"):
            state = spec["state"]["map"].get(str(r[spec["state"]["column"]]), spec["state"].get("else"))
        title = text(" · ".join(str(r[c]) for c in spec["title"] if r[c]), 300)
        if spec.get("title_lookup"):
            column, kind = spec["title_lookup"]
            title = self.names[kind].get(str(r[column]))
        title = title or source_id
        visit = text(r[spec["visit"]], 40) if spec.get("visit") else None
        row = "('%s'::uuid,'%s'::uuid,'%s','%s'::timestamptz,%s,%s,%s,%s::jsonb,%s::jsonb,'%s',%s)" % (
            uid(table, source_id, spec["kind"]), uid("patient", patient), spec["kind"], at, lit(title), lit(state), lit(visit),
            lit(json.dumps(fields, ensure_ascii=False, separators=(",", ":"))), lit(json.dumps(lines, ensure_ascii=False, separators=(",", ":")) if lines else None), table, lit(source_id))
        if not part_of:
            self.report[name]["written"] += 1
        held = self.held[spec["part"]]
        held.append(row)
        if len(held) >= BATCH:
            self.flush(spec["part"])
        return True

    def flush(self, part):
        held = self.held.pop(part, [])
        if part not in self.out:
            self.out[part] = [(self.folder / (part + ".sql")).open("w", encoding="utf-8", newline="\n"), 0]
            self.out[part][0].write("\\set ON_ERROR_STOP on\n\\set QUIET on\n")
        if not held:
            return
        f, done = self.out[part]
        f.write("INSERT INTO former_clinical_records(tenant_id,facility_id,record_id,patient_id,kind,occurred_at,title,state,visit_ref,fields,lines,source_table,source_id,loaded_by)\n"
                "SELECT %s::uuid,%s::uuid,x.*,%s FROM (VALUES\n" % (lit(self.plan["tenant"]), lit(self.plan["facility"]), lit(self.plan["import_ref"])))
        f.write(",\n".join(held) + "\n) x ON CONFLICT DO NOTHING;\n\\echo %s %d\n" % (part, done + len(held)))
        self.out[part][1] = done + len(held)

    def table(self, spec):
        missing = {c for k in ("fields", "moments", "local_days", "flags") for c in spec.get(k, {}).values()} | {c for c, _ in list(spec.get("lookups", {}).values()) + list(spec.get("words", {}).values())}
        missing = (missing | ({spec["id"], spec["patient"], spec["at"], *spec.get("title_lookup", [])[:1]} - {None}) | set(spec["title"])) - self.columns(spec["table"])
        if missing or any(SECRET.search(c) for c in spec.get("fields", {}).values()):
            raise SystemExit("%s: the plan names columns that are not there or may hold a secret: %s" % (spec["table"], sorted(missing)))
        joined = {}
        for name, j in spec.get("children", {}).items():
            # Small tables only: short texts of one record, such as the symptoms of a diagnosis.
            joined[name] = collections.defaultdict(list)
            for c in self.db.execute('SELECT "%s","%s" FROM "%s"' % (j["parent"], j["value"], j["table"])):
                self.report[j["table"]]["rows"] += 1
                if text(c[1]):
                    joined[name][str(c[0])].append(text(c[1]))
        seen = collections.defaultdict(set)
        for r in self.db.execute('SELECT * FROM "%s"' % spec["table"]):
            self.report[self.name(spec)]["rows"] += 1
            fields = self.fields(spec, r)
            for name, of in joined.items():
                if of.get(str(r[spec["id"]])):
                    fields[name] = "; ".join(of[str(r[spec["id"]])])
                    seen[name].add(str(r[spec["id"]]))
            if spec.get("only_with_fields") and not fields:
                self.refuse(self.name(spec), None, "nothing was written in it")
                continue
            self.write(spec, r, fields)
        if not self.limited:
            for name, j in spec.get("children", {}).items():
                found = sum(len(joined[name][k]) for k in seen[name])
                self.report[j["table"]]["written"] += found
                if self.report[j["table"]]["rows"] > found:
                    self.refuse(j["table"], None, "empty, or its record is not in the source", self.report[j["table"]]["rows"] - found)

    def laboratory(self, lab):
        """One record for each request, with its report and the report's lines; a report without a request is a record of its own."""
        work = sqlite3.connect(self.folder / "work.db")
        work.executescript("PRAGMA journal_mode=OFF;PRAGMA synchronous=OFF;DROP TABLE IF EXISTS line;DROP TABLE IF EXISTS used;CREATE TABLE line(report TEXT,n INTEGER,removed INTEGER,v TEXT);CREATE TABLE used(report TEXT PRIMARY KEY)")
        # The source may have no index at all, and it is never written to: the reports are found through an indexed copy here.
        work.row_factory = sqlite3.Row
        for pair in lab["pairs"]:
            name, key = pair["result"], lab["result"]["id"]
            names = [c[1] for c in self.db.execute('PRAGMA table_info("%s")' % name)]
            work.execute('DROP TABLE IF EXISTS "%s"' % name)
            work.execute('CREATE TABLE "%s"(%s)' % (name, ",".join('"%s"' % c for c in names)))
            work.executemany('INSERT INTO "%s" VALUES(%s)' % (name, ",".join("?" * len(names))), (tuple(x) for x in self.db.execute('SELECT * FROM "%s"' % name)))
            work.execute('CREATE INDEX "%s_key" ON "%s"("%s")' % (name, name, key))
        n = lab["lines"]
        cols = [n["test"], n["value"], n["reference"], n["remark"]]
        empty = total = 0

        def read():
            nonlocal empty, total
            for r in self.db.execute('SELECT "%s","%s","%s",%s FROM "%s"' % (n["report"], n["id"], n["removed"], ",".join('"%s"' % c for c in cols), n["table"])):
                total += 1
                values = [text(x, 1000) for x in r[3:]]
                if not values[1] and not values[3]:
                    empty += 1
                    continue
                yield r[0], r[1], r[2], json.dumps(values, ensure_ascii=False)
        work.executemany("INSERT INTO line VALUES(?,?,?,?)", read())
        work.execute("CREATE INDEX line_of ON line(report,n)")
        self.report[n["table"]]["rows"] = total
        if empty:
            self.refuse(n["table"], None, "a line of the form without a result or a remark", empty)
        printed = set()
        written = 0

        def replaced(spec, r, report, done):
            """Lines that were replaced or deleted in a report that stands: a record of their own, marked removed, never among the valid results."""
            nonlocal written
            old = [] if done else [json.loads(v) for v, in work.execute("SELECT v FROM line WHERE report=? AND removed<>0 ORDER BY n", (report,))]
            if old and self.write(spec, r, {}, old, "REMOVED", ":removed"):
                written += len(old)

        def lines(report, whole):
            nonlocal written
            got = [json.loads(v) for v, in work.execute("SELECT v FROM line WHERE report=?%s ORDER BY n" % ("" if whole else " AND removed=0"), (report,))]
            if report not in printed:
                written += len(got)
                printed.add(report)
            return got

        for pair in lab["pairs"]:
            order, result = dict(lab["order"], table=pair["order"]), dict(lab["result"], table=pair["result"])
            for r in self.db.execute('SELECT * FROM "%s"' % order["table"]):
                self.report[self.name(order)]["rows"] += 1
                fields, rows, state, found, removed = self.fields(order, r), None, "NO_RESULT", None, False
                if r[order["report"]]:
                    for name in [pair["result"]] + [p["result"] for p in lab["pairs"] if p is not pair]:
                        found = found or work.execute('SELECT * FROM "%s" WHERE "%s"=?' % (name, result["id"]), (r[order["report"]],)).fetchone()
                    if found:
                        removed = str(found[result["removed"]]) == "1"
                        state, rows = "REMOVED" if removed else "RESULT", lines(r[order["report"]], removed)
                        fields.update({k: v for k, v in self.fields(result, found).items() if k not in fields or k == "price"})
                    else:
                        self.refuse(order["table"] + " (its report)", str(r[order["id"]]), "the request names a report that is not in the source")
                if self.write(order, r, fields, rows, state) and found:
                    first = work.execute("INSERT OR IGNORE INTO used VALUES(?)", (r[order["report"]],)).rowcount
                    replaced(order, r, r[order["report"]], removed or not first)
        for pair in lab["pairs"]:
            result = dict(lab["result"], table=pair["result"])
            for r in self.db.execute('SELECT * FROM "%s"' % result["table"]):
                self.report[self.name(result)]["rows"] += 1
                if work.execute("SELECT 1 FROM used WHERE report=?", (r[result["id"]],)).fetchone():
                    self.report[self.name(result)]["written"] += 1
                else:
                    removed = str(r[result["removed"]]) == "1"
                    if self.write(result, r, self.fields(result, r), lines(r[result["id"]], removed), "REMOVED" if removed else "NO_ORDER"):
                        replaced(result, r, r[result["id"]], removed)
        if not self.limited:
            self.report[n["table"]]["written"] = written
            removed = total - empty - written
            if removed:
                self.refuse(n["table"], None, "a line whose report is not in the source or could not be written", removed)
        work.close()
        (self.folder / "work.db").unlink()

    def only_in_older_exports(self, lab, files):
        """Reports that older exports still held and the newest one no longer has. Each is a record of its own, marked removed, never joined to a valid
        request or report. A file holds one JSON list a line: table, id, row. The files are given oldest first; the latest state of a row counts."""
        rows = {}
        for file in files:
            with open(file, encoding="utf-8") as f:
                for table, key, row in map(json.loads, f):
                    rows[table, str(key)] = row
        n, spec = lab["lines"], dict(lab["result"], part="laboratory-older", table=lab["pairs"][0]["result"])
        here = {str(x) for x, in self.db.execute('SELECT "%s" FROM "%s"' % (spec["id"], spec["table"]))}
        lines = collections.defaultdict(list)
        for (table, key), row in sorted(rows.items(), key=lambda x: (x[0][0], int(x[0][1]) if x[0][1].isdigit() else 0, x[0][1])):
            if table == n["table"]:
                lines[str(row[n["report"]])].append([text(row[c], 1000) for c in (n["test"], n["value"], n["reference"], n["remark"])])
        report, of_lines = self.report[spec["table"] + " (only in older exports)"], self.report[n["table"] + " (only in older exports)"]
        for (table, key), row in rows.items():
            if table != spec["table"]:
                continue
            report["rows"] += 1
            if key in here:
                report["not written"]["is in the newest export"] += 1
                continue
            held = lines.pop(key, [])
            of_lines["rows"] += len(held)
            full = [v for v in held if v[1] or v[3]]
            if self.write(spec, row, self.fields(spec, row), full, "REMOVED", ":older-export"):
                report["written"] += 1
                of_lines["written"] += len(full)
                if len(held) > len(full):
                    of_lines["not written"]["a line of the form without a result or a remark"] += len(held) - len(full)
        left = sum(map(len, lines.values()))
        of_lines["rows"] += left
        if left:
            of_lines["not written"]["its report is not among the missing ones"] += left

    def close(self):
        for part in list(self.held):
            self.flush(part)
        for f, _ in self.out.values():
            f.close()
        (self.folder / "report.json").write_text(json.dumps(self.report, indent=1, ensure_ascii=False), "utf-8")
        for name, r in self.report.items():
            print(name, "rows", r["rows"], "written", r["written"], dict(r["not written"]))


def main():
    args = argparse.ArgumentParser()
    args.add_argument("source"), args.add_argument("plan"), args.add_argument("folder"), args.add_argument("--patients", type=int)
    args.add_argument("--older", nargs="+", help="only the reports that these rows of older exports hold and the newest export does not")
    args = args.parse_args()
    plan = json.loads(pathlib.Path(args.plan).read_text("utf-8"))
    history = History(args.source, plan, pathlib.Path(args.folder), args.patients)
    if args.older:
        history.only_in_older_exports(plan["laboratory"], args.older)
    else:
        for spec in plan["records"]:
            history.table(spec)
        if plan.get("laboratory"):
            history.laboratory(plan["laboratory"])
    history.close()


if __name__ == "__main__":
    main()
