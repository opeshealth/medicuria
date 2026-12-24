/**
 * The vital-signs chart plots only verified numbers of one unit in time order. It converts nothing and draws no normal range.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {buildTrend,layout,DEFAULT_GEOMETRY} from "../apps/web/lib/observations/vitals-trend.ts";

const row=(id,value,measuredAt,status="VERIFIED",unit="u",code="c")=>({id,code,value,unit,measuredAt,status});

test("only verified plain numbers of one unit are plotted, in measurement order", () => {
  const t=buildTrend([
    row("b","12.5","2026-11-08T10:05:00Z"),
    row("a","10","2026-11-08T10:00:00Z"),
    row("x","99","2026-11-08T10:06:00Z","PENDING"),
    row("y","98","2026-11-08T10:07:00Z","INVALIDATED"),
    row("z","1e9","2026-11-08T10:08:00Z"),
    row("w","high","2026-11-08T10:09:00Z"),
    row("v","","2026-11-08T10:10:00Z"),
    row("n","0x10","2026-11-08T10:11:00Z"),
  ]);
  assert.equal(t.kind,"ok");
  assert.deepEqual(t.points.map(p=>p.id),["a","b"]);
  assert.equal(t.min,10);assert.equal(t.max,12.5);assert.equal(t.unit,"u");assert.equal(t.excluded,6);
});
test("mixed units are never plotted and never converted", () => {
  const t=buildTrend([row("a","10","2026-11-08T10:00:00Z","VERIFIED","kg"),row("b","22","2026-11-08T10:05:00Z","VERIFIED","[lb_av]")]);
  assert.equal(t.kind,"none");assert.equal(t.reason,"mixed_units");
});
test("nothing verified and numeric means no chart", () => {
  assert.equal(buildTrend([]).kind,"none");
  const t=buildTrend([row("a","10","2026-11-08T10:00:00Z","CAPTURED")]);
  assert.equal(t.kind,"none");assert.equal(t.reason,"no_numeric_verified");assert.equal(t.excluded,1);
});
test("an unparseable time is excluded rather than guessed", () => {
  const t=buildTrend([row("a","10","not-a-time"),row("b","11","2026-11-08T10:00:00Z")]);
  assert.equal(t.kind,"ok");assert.deepEqual(t.points.map(p=>p.id),["b"]);
});
test("layout stays inside the plot area; flat and single-point series are centred", () => {
  const g=DEFAULT_GEOMETRY;
  const t=buildTrend([row("a","1","2026-11-08T10:00:00Z"),row("b","5","2026-11-08T11:00:00Z"),row("c","3","2026-11-08T12:00:00Z")]);
  assert.equal(t.kind,"ok");
  const pts=layout(t);
  for(const p of pts){assert.ok(p.x>=g.padLeft&&p.x<=g.width-g.padRight);assert.ok(p.y>=g.padTop&&p.y<=g.height-g.padBottom);}
  assert.equal(pts[0].x,g.padLeft);assert.equal(pts[2].x,g.width-g.padRight);
  assert.ok(pts[1].y<pts[0].y,"a higher value is drawn higher");
  const one=layout(buildTrend([row("a","7","2026-11-08T10:00:00Z")]));
  assert.equal(one[0].x,g.padLeft+(g.width-g.padLeft-g.padRight)/2);
  const flat=layout(buildTrend([row("a","7","2026-11-08T10:00:00Z"),row("b","7","2026-11-08T11:00:00Z")]));
  assert.equal(flat[0].y,flat[1].y);
});
test("the chart component draws no reference range, threshold or interpretation", () => {
  const src=readFileSync(new URL("../apps/web/components/observations/VitalsTrendChart.tsx",import.meta.url),"utf8");
  assert.ok(!/normal|abnormal|threshold(?!\b.{0,10}shown)|critical|reference band|alert/i.test(src.replace(/No reference range, threshold or interpretation is shown\./,"").replace(/Aucune valeur de référence, seuil ou interprétation n'est affiché\./,"")));
  assert.match(src,/role="img"/);assert.match(src,/aria-label=/);
  const css=readFileSync(new URL("../apps/web/components/observations/vitals-trend.css",import.meta.url),"utf8");
  assert.ok(!/box-shadow|text-shadow|filter:|glow/i.test(css));
});
test("the M06 migration seeds no threshold, code list or default policy", () => {
  const sql=readFileSync(new URL("../services/clinical-core/db/migration/V050__m06_observation_policy_quarantine.sql",import.meta.url),"utf8");
  assert.ok(!/^\s*INSERT\s+INTO/im.test(sql),"V050 must not insert rows");
  assert.ok(!/\bDEFAULT\s+[0-9-]/i.test(sql),"no numeric default on any bound");
  assert.ok(!/\b(LOINC|SNOMED|UCUM)\b[^\n]*\b[0-9]{3,}/i.test(sql),"no embedded code list");
});
