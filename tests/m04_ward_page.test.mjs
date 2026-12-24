/**
 * Ward pages have readable addresses made from the ward code, and the links to them exist.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {wardSlug,validWardSlug,wardPath,wardsForSlug} from "../apps/web/lib/beds/ward-slug.mjs";
import {readFileSync,existsSync} from "node:fs";

test("ward addresses are readable codes, never identifiers",()=>{
 assert.equal(wardSlug("W-07"),"w-07");
 assert.equal(wardSlug(" Médecine  A "),"medecine-a");
 assert.equal(wardPath("ICU 2"),"/workforce/wards/icu-2");
 assert.equal(wardPath("  "),null);
 assert.ok(validWardSlug("w-07"));
 assert.ok(!validWardSlug("W-07"));assert.ok(!validWardSlug("../x"));assert.ok(!validWardSlug("a--b"));
 const wards=[{wardId:"1",ward:"W-07"},{wardId:"2",ward:"ICU"}];
 assert.deepEqual(wardsForSlug(wards,"w-07").map(w=>w.wardId),["1"]);
 assert.deepEqual(wardsForSlug(null,"w-07"),[]);
});
test("the ward route and the ward links exist",()=>{
 assert.ok(existsSync(new URL("../apps/web/app/workforce/wards/[ward]/page.tsx",import.meta.url)));
 const board=readFileSync(new URL("../apps/web/components/beds/BedBoard.tsx",import.meta.url),"utf8");
 assert.match(board,/fixedWard/);
 for(const f of ["../apps/web/components/dashboards/nurse/NurseDashboard.tsx","../apps/web/components/hospital-areas/AreaPage.tsx"])
  assert.match(readFileSync(new URL(f,import.meta.url),"utf8"),/wardPath\(/);
});
