#!/usr/bin/env python3
"""What patients paid in a hospital's former system, made ready for m19_former_payments (operations V1992).

Usage: python payments.py SOURCE.sqlite PLAN.json OUTPUT_FOLDER [--patients N]

The source is opened read only. The plan names the hospital's ids, and the tables and columns of the former system; nothing about any hospital stands in
this program. payments.sql is for psql as the database owner: one transaction for each batch, stopped half-way it is run again and skips what is there.
payments.json says how many rows and how much money was read and written, by month, and why a row was not written.
The file holds patient data: keep it off every repository and delete it after the import. Patients must be loaded first (patients.py).
"""
import argparse
import collections
import datetime
import json
import pathlib
import sqlite3
import zoneinfo

from history import instant, iso
from legacy_import import lit, uid
from patients import UTC, text

BATCH = 1000


def whole(value):
    """An amount without decimals, or None: money is never rounded."""
    number = float(value or 0)
    return int(number) if number == int(number) else None


def main():
    ask = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ask.add_argument("source"), ask.add_argument("plan"), ask.add_argument("folder"), ask.add_argument("--patients", type=int, default=0)
    a = ask.parse_args()
    plan = json.loads(pathlib.Path(a.plan).read_text(encoding="utf-8"))
    zone = zoneinfo.ZoneInfo(plan["time_zone"])
    db = sqlite3.connect(pathlib.Path(a.source).resolve().as_uri() + "?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    who = plan["patient"]
    patients = {r[0] for r in db.execute('SELECT "%s" FROM "%s" ORDER BY "%s","%s"%s' % (who["id"], who["table"], who["created"], who["id"], " LIMIT %d" % a.patients if a.patients else ""))}
    people = plan["cashier"]
    cashiers = {r[0]: text(r[1]) for r in db.execute('SELECT "%s","%s" FROM "%s"' % (people["id"], people["name"], people["table"]))}
    report, rows = {}, []
    for t in plan["tables"]:
        lines = collections.defaultdict(list)
        item, kept, left = t.get("lines"), {}, collections.Counter()
        if item:
            for r in db.execute('SELECT * FROM "%s" ORDER BY "%s"' % (item["table"], item["id"])):
                kind = item["kinds"].get(str(r[item["kind"]]), "OTHER")
                # A line that only repeats the patient's name keeps its kind and leaves the name out.
                name = None if str(r[item["kind"]]) in item.get("names_left_out", []) else text(r[item["name"]])
                lines[r[item["payment"]]].append([kind, name, whole(r[item["quantity"]]), whole(r[item["price"]])])
            kept = {k: len(v) for k, v in lines.items()}
        months = collections.defaultdict(lambda: [0, 0, 0])
        seen = written = 0
        for r in db.execute('SELECT * FROM "%s" ORDER BY "%s"' % (t["table"], t["id"])):
            seen += 1
            amount, discount = whole(r[t["amount"]]), whole(r[t["discount"]]) if t.get("discount") else 0
            own = lines.get(r[t["id"]], [])
            kept.pop(r[t["id"]], None)
            if r[t["patient"]] not in patients:
                left["not among the patients of this run" if a.patients else "no such patient in the source"] += 1
            elif not instant(r[t["at"]]) or amount is None or discount is None or amount < 0 or discount < 0 or any(None in x[2:] for x in own):
                left["no usable time or amount, source id %s" % r[t["id"]]] += 1
            else:
                written += 1
                month = months[instant(r[t["at"]]).replace(tzinfo=UTC).astimezone(zone).strftime("%Y-%m")]
                month[0], month[1], month[2] = month[0] + 1, month[1] + amount, month[2] + sum(x[2] * x[3] for x in own)
                rows.append("(%s)" % ",".join((lit(plan["cell"]), lit(plan["facility"]), lit(uid(t["table"], r[t["id"]])), lit(uid("patient", r[t["patient"]])), lit(t["kind"]), lit(str(r[t["id"]])),
                                              lit(iso(r[t["at"]])), lit(plan["currency"]), str(amount), str(discount), lit(cashiers.get(r[t["cashier"]]) or None),
                                              lit(text(r[t["code"]]) or None) if t.get("code") else "NULL", lit(json.dumps(own, ensure_ascii=False, separators=(",", ":"))), lit(t["table"]), lit(str(r[t["id"]])), lit(plan["import_ref"]))))
        report[t["table"]] = {"rows": seen, "written": written, "amount": sum(m[1] for m in months.values()), "not written": dict(left), "lines without a payment": sum(kept.values()),
                              "months (number, amount, sum of lines)": {k: months[k] for k in sorted(months)}}
    folder = pathlib.Path(a.folder)
    folder.mkdir(parents=True, exist_ok=True)
    with open(folder / "payments.sql", "w", encoding="utf-8", newline="\n") as out:
        out.write("\\set ON_ERROR_STOP on\n")
        for n in range(0, len(rows), BATCH):
            out.write("INSERT INTO medicuria_operations.m19_former_payments(cell_id,facility_id,payment_id,patient_ref,kind,former_number,recorded_at,currency,amount_minor,discount_minor,cashier_name,source_code,lines,source_table,source_id,import_ref) VALUES\n"
                      + ",\n".join(rows[n:n + BATCH]) + "\nON CONFLICT DO NOTHING;\n")
    (folder / "payments.json").write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    for table, r in report.items():
        print(table, r["rows"], "rows,", r["written"], "written,", r["amount"], "in all;", r["not written"])


if __name__ == "__main__":
    main()
