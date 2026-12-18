// <total-nurse-2> The nurse's drawn My work, Patient identity profile, Clinical documents and Stock requests (3-nurse.html, 13 Dec 2026).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=p=>readFileSync(path.join(root,p),"utf8");

test("nurse routes: identity profile, clinical documents alone and stock requests, for R06 only",()=>{
 const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
 assert.match(page,/if\(nurse&&screenId==="M01-S03"\)return <NurseIdentityProfile\/>;/);
 assert.match(page,/if\(nurse&&\(screenId==="M31-S04"\|\|screenId==="M31-S05"\|\|screenId==="M31-S06"\)\)return <ClinicalDocuments role="nurse"\/>;/);
 assert.match(page,/if\(nurse&&screenId==="M22-S03"\)return <NurseStockRequests\/>;/);
});

test("My work for R06: arrival reason as the Why, drawn Latest activity table, other roles keep their home",()=>{
 const d=read("apps/web/components/dashboards/nurse/NurseDashboard.tsx");
 assert.match(d,/const nurseR06=dashboardProfile\(state\.roleProfile\)==="R06";/);
 assert.match(d,/useArrivalReasons\(nurseR06&&page==="home"/);
 assert.match(d,/<LatestActivity lang=\{lang\}\/>/);
 const parts=read("apps/web/components/nursing/NurseMyWorkParts.tsx");
 assert.match(parts,/table className="list-rows cx-tb"/);
 assert.match(parts,/Activité récente/);
});

test("identity profile reads the registry only, shows no phone number and keeps both languages",()=>{
 const s=read("apps/web/components/nursing/NurseIdentityProfile.tsx");
 assert.match(s,/bff<Detail>\("registry","GET","read\/"\+id\)/);
 assert.match(s,/bff<\{items:Attr\[\]\}>\("registry","GET","attributes\/"\+id\)/);
 assert.doesNotMatch(s,/fields\.(phone|number|value)/,"the phone number itself is never shown");
 for(const w of ["Patient identity profile","Profil d’identité du patient","View history","Voir l’historique"])assert.ok(s.includes(w),w);
 assert.match(s,/data-more-attrs/);assert.match(s,/PatientAttributesPanel/,"More opens the real attribute-correction panel");
});

test("stock requests: the nurse page is the shared department client (DEPT_REQUEST) with real states",()=>{
 const s=read("apps/web/components/nursing/NurseStockRequests.tsx");
 assert.match(s,/StockRequestList/,"thin wrapper over the shared department pages");
 assert.match(s,/DEPT_REQUEST/);assert.match(s,/data-total-nurse-2/);
 assert.doesNotMatch(s,/NOT_CONNECTED|NotConnectedButton/,"no drawn state is left saying it is not connected");
 const g=read("apps/web/app/globals.css");
 for(const t of ["--ds-canvas","--ds-text","--ds-rule","--ds-pill-fg","--ds-warn-fg","--ds-alert-fg","--ds-danger-line"])assert.ok(g.includes(t+":"),t);
});
