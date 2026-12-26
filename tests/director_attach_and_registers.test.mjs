import {readFileSync} from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import {dashboardProfile} from "../apps/web/lib/app-shell/role-nav.mjs";
const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8");
test("a hospital director who signs in by job opens the page All registers",()=>{
 assert.equal(dashboardProfile("JOB-HOSPITALDIRECTOR"),"R38");
 assert.match(read("app/workforce/registers/page.tsx"),/DIRECTORS\.includes\(dashboardProfile\(state\.roleProfile\)/);
});
test("a chosen file counts as filled in, so the required file field can be sent",()=>{
 assert.match(read("components/dashboards/dw/dw.tsx"),/type="file" onChange=\{e=>set\(f\.k,e\.target\.files\?\.\[0\]\?\.name/);
});
