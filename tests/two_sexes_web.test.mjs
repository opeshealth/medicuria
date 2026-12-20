// Owner decision 2026-12-13: the platform has two sexes, male and female. "Not recorded" is an empty value, never an option.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const options=src=>[...src.matchAll(/<option value="([^"]*)"/g)].map(m=>m[1]);

test("standard registration offers male and female only, starts empty and refuses to submit without a sex",()=>{
 const src=read("apps/web/components/registry/RegistrationForm.tsx");
 assert.match(src,/export const SEX_CHOICES=\["male","female"\] as const;/);
 assert.match(src,/sex:"" as ""\|"male"\|"female"/,"no sex is chosen before the registrar picks one");
 assert.match(src,/if\(!SEX_CHOICES\.includes\(v\.sex as typeof SEX_CHOICES\[number\]\)\)e\.sex=t\.sexRequired;/,"an empty sex blocks the submit");
 assert.match(src,/<Field label=\{t\.sex\} lang=\{lang\} required error=\{errors\.sex\}>/);
 assert.match(src,/administrative_sex_required/,"the server's refusal is shown on the sex field");
 assert.match(src,/Select the patient's sex: male or female\./);assert.match(src,/Choisissez le sexe du patient : masculin ou féminin\./);
 assert.doesNotMatch(src,/value="other"|value="unknown"|sexUnknown|sexOther|intersex/);
});

test("the demographics change form has no third sex and never removes a recorded one",()=>{
 const src=read("apps/web/components/registry/RegistryWorkbench.tsx");
 assert.match(src,/const SEX=\["male","female"\] as const;/);
 const sexSelect=src.slice(src.indexOf('<select id="dx-sex"'),src.indexOf("</select>",src.indexOf('<select id="dx-sex"')));
 assert.deepEqual(options(sexSelect),["","male","female"],"the empty entry is only the disabled 'Not recorded' placeholder");
 assert.match(sexSelect,/<option value="" disabled>\{t\.sexNotRecorded\}<\/option>/);
 assert.match(src,/if\(!f\.sex&&recordedSex\)\{setNotice\(t\.sexRequired\);return;\}/);
 assert.doesNotMatch(src,/sexOther|sexUnknown|"other"|"unknown"/);
});

test("programmes: the Health ID search and code labels know no intersex or unknown sex",async()=>{
 const ws=read("apps/web/components/programmes/ExchangeWorkspace.tsx");
 assert.match(ws,/options=\{\["","female","male"\]\}/);
 assert.doesNotMatch(ws,/intersex/);
 const codes=read("apps/web/lib/programmes/codes.ts");
 assert.doesNotMatch(codes,/intersex/i);
 const api=read("contracts/openapi/medicuria-programmes-v1.yaml");
 assert.match(api,/sexAtBirth:\r?\n\s+type: string\r?\n\s+enum:(?: \[female, male\]|\r?\n\s+- female\r?\n\s+- male)/);
 const java=read("services/programmes-core/src/main/java/org/medicuria/programmes/HealthIds.java");
 assert.match(java,/oneOf\(q\.sexAtBirth\(\),"sexAtBirth","female","male"\);/);
});

test("the preview backend never makes up a sex",()=>{
 const src=read("apps/web/lib/synthetic-preview/backend.mjs");
 assert.doesNotMatch(src,/administrativeSex: "(unknown|other)"/);
 for(const m of src.matchAll(/administrativeSex: ("[^"]*"|null)/g))assert.ok(['"male"','"female"',"null"].includes(m[1]),m[1]);
});
