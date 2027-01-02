// The drawn (embedded) emergency arrival form has no patient-language field.
// It must never send the staff member's screen language as the patient's language (data correctness).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const src=readFileSync(path.join(root,"apps/web/components/triage/EmergencyIntakeWorkbench.tsx"),"utf8");

test("embedded arrival form sends no language; the full form sends the patient's chosen language",()=>{
 const body=src.match(/const out:Record<string,unknown>=\{([^}]*)\};/);
 assert.ok(body,"intake body literal found");
 assert.doesNotMatch(body[1],/language/,"language is not in the base body");
 assert.doesNotMatch(src,/language\s*:\s*embedded\s*\?\s*lang/,"the UI language is never sent as patient data");
 assert.match(src,/if\(!embedded\)out\.language=f\.lang;/,"only the full form, which has the patient-language field, sends it");
});

test("the doctor's intake form, which does not ask the patient's language, sends none",()=>{
 const src=readFileSync(new URL("../apps/web/components/dashboards/doctor/drawn/DoctorTriageForms.tsx",import.meta.url),"utf8");
 const body=src.match(/const body:Record<string,unknown>=(\{[^}]*birthInformation:"UNKNOWN"[^}]*\})/);
 assert.ok(body,"the intake body is where it was");
 assert.doesNotMatch(body[1],/language/);
});
