/**
 * Portal requests: whoever decides a profile change or a family access sees which patient it is about.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync("apps/web/components/patient-portal/"+f+".tsx","utf8");
for(const f of ["ProfileRequestsPanel","ProxyRequestsPanel"])test(f+": the first column is the patient, never a bare id",()=>{
 const s=read(f);
 assert.match(s,/type Row=\{[^}]*subject_ref:string/);
 assert.match(s,/usePatientIdentities\(/);
 assert.match(s,/<thead><tr><th scope="col">\{t\.patient\}/);
 assert.match(s,/<td data-primary>\{name\(r\.subject_ref\)\}/);
 assert.match(s,/patient:"Patient"/);
 // Without a name nobody can decide safely.
 assert.match(s,/disabled=\{busy\|\|!who\[r\.subject_ref\]\?\.name/);
});
