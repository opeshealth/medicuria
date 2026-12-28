// The mortuary pages ask who the body is before it leaves, and the drawn registers follow the person's rights and refresh by themselves.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const mortuary=read("components/drawn-support/register/connect-mortuary.ts"),app=read("components/drawn-support/register/RegisterApp.tsx");

test("identification asks for the name and the proof, and sends both",()=>{
 assert.match(mortuary,/k:"identifiedName"[^\n]*r:true/);assert.match(mortuary,/k:"identityEvidence"[^\n]*r:true/);
 assert.match(mortuary,/action:"IDENTIFY",reason:null,\n name:str\(input\.identifiedName\)\.trim\(\),identityEvidence:/);
 assert.match(mortuary,/act:\{a0:identify,/);
});
test("an unidentified body leaves only with a reason, and the second person reads it",()=>{
 assert.match(mortuary,/createFields:\[UNIDENTIFIED\]/);assert.match(mortuary,/\{unidentifiedReason:str\(i\.unidentifiedReason\)\.trim\(\)\}/);
 assert.match(mortuary,/facts:\[[\s\S]*unidentifiedReason/);assert.match(app,/dialog\.row\.facts\?\?\[\]/);
 const words=read("lib/clinical/server-message.ts");
 for(const code of ["mortuary_body_not_matched","mortuary_identity_required","mortuary_police_clearance_required"])assert.ok(words.includes(" "+code+":p("),code);
});
test("a body handed over is closed in the register, and a cut list says so",()=>{
 assert.match(mortuary,/str\(r\.handedOverAt\)\?"DONE"/);assert.match(mortuary,/reg\.rows\.length>=PAGE\?\{warn:FULL\}/);assert.match(mortuary,/Number\(r\.data\.notShown\)>0/);
 assert.doesNotMatch(read("components/drawn-support/area-homes.ts").split("HANDOVERS],areas")[1].split("const ")[0],/Waiting for the director/);
});
test("a step whose right is missing is not offered; unknown rights leave it to the service",()=>{
 assert.match(app,/const mayStep=\(id:string\)=>\{const needs=conn\?\.rights\?\.act\?\.\[id\];return !needs\|\|\[needs\]\.flat\(\)\.some\(n=>can\(n\)!==false\);\}/);assert.match(app,/create&&mayCreate&&/);
 const blood=read("components/drawn-support/register/connect-blood.ts");
 assert.ok((blood.match(/^ rights:/gm)??[]).length>=10);assert.ok((mortuary.match(/^  rights:/gm)??[]).length===5);
});
test("registers refresh quietly, never under an open form, and keep the rows when a read fails",()=>{
 assert.match(app,/useAutoRefresh\(refresh,state\.phase==="ready"&&!dialog\)/);assert.match(app,/warn:STALE/);
 assert.match(read("components/nursing/NurseSamples.tsx"),/useAutoRefresh\(\(\)=>setTick\(n=>n\+1\),!sel&&!busy\)/);
});
