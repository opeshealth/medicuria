// The synthetic CI e2e overlay opens the Issue #71 gated modules with SYNTHETIC-CI-NOT-AUTHORIZED and carries SYNTHETIC-DEMO HR and nutrition values.
// This proves the default synthetic stack and every production configuration still keep them dark (503 module_not_authorized) and unvalued.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync,statSync} from "node:fs";
import {moduleAuthorized,operationsSegmentAuthorized} from "../apps/web/lib/issue71-module-gate.mjs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
// Blood bank, patient portal, billing and cashier, and devices and gateways were switched on by the hospital owner's order of
// 11 December 2026 (apps/web/lib/issue71-module-gate.mjs): on unless explicitly switched off. The rest stay dark by default.
const OWNER_ON=["M15","M18","M19","M36"];
const GATED=["M07","M08","M09","M10","M11","M12","M13","M14","M17","M20"];
const GOVERNED=["MEDICURIA_HR_MIN_REST_HOURS","MEDICURIA_NUTRITION_ALLERGY_MAX_AGE_HOURS","MEDICURIA_NUTRITION_MEAL_WINDOW_MINUTES"];
const CI_REF="SYNTHETIC-CI-NOT-AUTHORIZED";
// The environment a container of the default stack receives: every "${VAR:-}" interpolates to the empty string.
const envOf=yaml=>Object.fromEntries([...yaml.matchAll(/^\s+(MEDICURIA_[A-Z0-9_]+):\s*(.*)$/gm)].map(([,k,v])=>[k,/^\$\{[A-Z0-9_]+:-\}$/.test(v.trim())?"":v.trim().replace(/^"|"$/g,"")]));
const walk=(dir,out=[])=>{for(const n of readdirSync(new URL("../"+dir,import.meta.url))){
 const p=dir+"/"+n;if(n==="node_modules"||n===".next"||n==="target")continue;
 if(statSync(new URL("../"+p,import.meta.url)).isDirectory())walk(p,out);else out.push(p);
}return out;};

test("the default synthetic compose and up.sh leave every gated module dark, so each BFF answers 503",()=>{
 const compose=read("deploy/synthetic/compose.yaml"),env=envOf(compose),up=read("deploy/synthetic/up.sh");
 for(const m of GATED){
  assert.notEqual(env[`MEDICURIA_${m}_ENABLED`],"true",m);
  assert.equal(moduleAuthorized(m,env),false,m+" BFF gate must refuse (503) on the default stack");
  assert.doesNotMatch(up,new RegExp(`MEDICURIA_${m}_ENABLED=`),m);
 }
 assert.equal(operationsSegmentAuthorized("M14",env),false,"M14");
 for(const m of OWNER_ON){
  assert.notEqual(env[`MEDICURIA_${m}_ENABLED`],"false",m+" is not switched off on the default stack");
  assert.equal(moduleAuthorized(m,env),true,m+" is on by the owner's order");
 }
 assert.ok(!compose.includes(CI_REF),"the CI reference never appears in the default stack");
 for(const k of GOVERNED){assert.equal(env[k]??"","",k+" has no default");assert.doesNotMatch(up,new RegExp(k+"="),k);}
 assert.match(compose,/x-gated: &gated\r?\n\s+profiles: \[needs-governed-config\]/,"HR and nutrition stay behind their profile by default");
});

test("production configuration never enables a gated module or supplies a governed value",()=>{
 const files=[...walk("services").filter(p=>/\/src\/main\/resources\/.*\.(ya?ml|properties)$/.test(p)),...walk("deploy").filter(p=>!p.startsWith("deploy/synthetic/"))];
 for(const p of files){
  const s=read(p);
  assert.ok(!s.includes(CI_REF),p);
  assert.doesNotMatch(s,/MEDICURIA_M\d\d_ENABLED\s*[:=]\s*"?true/,p);
  for(const k of GOVERNED)assert.doesNotMatch(s,new RegExp("\\$\\{"+k+":[^}]"),p+": "+k+" must keep no default");
 }
 const hr=read("services/hr-payroll-core/src/main/resources/application.yml"),nu=read("services/nutrition-core/src/main/resources/application.yml");
 assert.ok(hr.includes("${MEDICURIA_HR_MIN_REST_HOURS:}"),"an optional seed of the two-person setting");
 assert.ok(nu.includes("${MEDICURIA_NUTRITION_ALLERGY_MAX_AGE_HOURS:}")&&nu.includes("${MEDICURIA_NUTRITION_MEAL_WINDOW_MINUTES:}"));
});

test("only the CI e2e overlay opens the gates, always with the not-authorized reference, and labels the governed values SYNTHETIC-DEMO",()=>{
 const e2e=read("deploy/synthetic/compose.e2e.yaml").replaceAll("\r\n","\n");
 const hits=walk("deploy").concat(walk("services").filter(p=>p.includes("/src/main/"))).filter(p=>read(p).includes(CI_REF));
 assert.deepEqual(hits.sort(),["deploy/synthetic/compose.e2e.yaml","deploy/synthetic/e2e/up-e2e.sh"]);
 for(const [,m,ref] of e2e.matchAll(/MEDICURIA_(M\d\d)_AUTHORIZATION_REF: (\S+)/g)){
  const key="MEDICURIA_"+m+"_AUTHORIZATION_REF";
  if(ref==="${"+key+":-}"){
   assert.ok(e2e.includes("MEDICURIA_"+m+"_ENABLED: ${MEDICURIA_"+m+"_ENABLED:-}\n      "+key+": "+ref),m+" passthrough must default both controls to empty");
  } else assert.equal(ref,CI_REF,m);
 }
 for(const m of GATED)assert.match(e2e,new RegExp(`MEDICURIA_${m}_ENABLED: "true"\\r?\\n\\s+MEDICURIA_${m}_AUTHORIZATION_REF: ${CI_REF}`),m);
 for(const k of GOVERNED)assert.match(e2e,new RegExp(k+': "\\d+" # SYNTHETIC-DEMO, not real policy'),k);
 // The CI reference satisfies only the format check, so the gate opens on the synthetic stack alone.
 assert.equal(moduleAuthorized("M20",{MEDICURIA_M20_ENABLED:"true",MEDICURIA_M20_AUTHORIZATION_REF:CI_REF}),true);
});
