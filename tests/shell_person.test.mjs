// The top bar's person is read on the server with the session (owner, 22 December 2026: nothing in the bar is replaced after the first picture).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const ts=createRequire(path.join(root,"apps/web/package.json"))("typescript");
const read=p=>readFileSync(path.join(root,p),"utf8");
function load(fetchStub,bearer=async()=>({ok:true,token:"service"})){
 const js=ts.transpileModule(read("apps/web/lib/app-shell/shell-person.ts"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const mod={exports:{}};
 new Function("require","module","exports","fetch",js)(n=>n==="node:crypto"?createRequire(import.meta.url)(n):{serviceBearer:bearer},mod,mod.exports,fetchStub);
 return mod.exports;
}
const json=body=>({ok:true,json:async()=>body});
const PROFILE={linked:true,employment:{givenName:"Synthetic",familyName:"Person",positionTitle:"Doctor",departmentName:"Paediatrics"}};
const SETTINGS={settings:[{key:"m01.facility.installationType",value:"ON_PREMISES"}]};
process.env.MEDICURIA_HR_API_ORIGIN="https://hr.invalid";process.env.MEDICURIA_CLINICAL_API_ORIGIN="https://clinical.invalid";
test("name, position, department and the server's place come in one read, then from memory for the same sign-in only",async()=>{
 const asked=[];const {readShellPerson}=load(async(url,init)=>{asked.push([String(url),init.headers.Authorization]);return json(String(url).includes("/hr/")?PROFILE:SETTINGS);});
 const person={name:"Synthetic Person",title:"Doctor",department:"Paediatrics",onPremises:true};
 assert.deepEqual(await readShellPerson("a"),person);assert.deepEqual(await readShellPerson("a"),person);
 assert.equal(asked.length,2);
 assert.ok(asked.some(([u])=>u==="https://hr.invalid/api/v1/hr/me/profile")&&asked.some(([u])=>u==="https://clinical.invalid/api/v1/clinical/patients/reception-settings"));
 await readShellPerson("b");assert.equal(asked.length,4,"another sign-in is never answered from the first one's memory");
});
test("the French name the hospital gave the department comes with it",()=>{
 const {personOf}=load(null),named={linked:true,employment:{...PROFILE.employment,departmentNameFr:"Pédiatrie A"}};
 assert.equal(personOf(named).departmentFr,"Pédiatrie A");assert.ok(!("departmentFr" in personOf(PROFILE)));
 assert.match(read("apps/web/components/app-shell/AppShell.tsx"),/lang==="fr"&&me\?\.departmentFr\|\|departmentName\(/);
});
test("an account without a staff record has no name of its own; a refused or late service never stops the page",async()=>{
 const linked=load(async url=>json(String(url).includes("/hr/")?{linked:false,employment:null}:SETTINGS));
 assert.deepEqual(await linked.readShellPerson("a"),{name:null,title:null,department:null,onPremises:true});
 assert.equal(await load(async()=>({ok:false})).readShellPerson("a"),null);
 assert.equal(await load(async()=>{throw new Error("down");}).readShellPerson("a"),null);
 assert.equal(await load(async()=>json(PROFILE),async()=>({ok:false})).readShellPerson("a"),null);
 const started=Date.now();assert.equal(await load(()=>new Promise(()=>{})).readShellPerson("a"),null);assert.ok(Date.now()-started<3000,"a short time limit");
});
test("a late answer keeps the last words of the same sign-in",async()=>{
 let up=true;const {readShellPerson}=load(async url=>up?json(String(url).includes("/hr/")?PROFILE:{settings:[]}):{ok:false});
 const first=await readShellPerson("a");assert.equal(first.onPremises,null,"unknown is never said to be local");
 up=false;assert.deepEqual(await readShellPerson("a"),first);
});
test("only a verified session takes the person, and the bar reads it itself only when the server had no answer",()=>{
 assert.match(read("apps/web/lib/app-shell/load-shell-state.ts"),/return state\.signedIn&&person\?\{\.\.\.state,person,account:state\.user,user:person\.name\?\?state\.user\}:state;/);
 const shell=read("apps/web/components/app-shell/AppShell.tsx");
 assert.match(shell,/if\(personRead\|\|!state\.signedIn\)\{setMe\(null\);return;\}/);
 for(const layout of ["workforce","platform"])assert.match(read("apps/web/app/"+layout+"/layout.tsx"),/<FacilitySeedProvider identity=\{profile\?null:identity\} profile=\{profile\} branding=\{branding\}>/,layout);
 for(const home of ["doctor/DoctorDashboard","office/OfficeDashboard","nurse/NurseDashboard"])assert.match(read("apps/web/components/dashboards/"+home+".tsx"),/state\.person/,home);
});
