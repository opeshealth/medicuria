/**
 * The hospital settings pages: a secret shows only whether it is set, limits are respected, and a missing profile never becomes an
 * invented name or currency.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";

const load=p=>import(pathToFileURL(resolve(p)).href);
const lib=await load("apps/web/lib/facility-configuration/facility-settings.ts");
const settings=JSON.parse(readFileSync("apps/web/lib/facility-configuration/facility-settings.json","utf8"));
const proxy=readFileSync("apps/web/app/api/operations/proxy/[...segments]/route.ts","utf8");
const t=lib.TEXT.en;

test("EN and FR text have the same keys",()=>{
 assert.deepEqual(Object.keys(lib.TEXT.fr).sort(),Object.keys(lib.TEXT.en).sort());
 for(const s of settings)assert.ok(s.labelEn&&s.labelFr,s.key);
});
test("secrets show only set or not set",()=>{
 assert.equal(lib.describe({apiToken:"abc",name:"x"},t),"apiToken: Set; name: x");
 assert.equal(lib.describe({password:null},t),"password: Not set");
 assert.equal(lib.describe("abc",t,"secret"),"Set");
});
test("rows, who and when are read from any owner answer",()=>{
 assert.deepEqual(lib.rowsOf({versions:[{a:1}]}),[{a:1}]);
 assert.deepEqual(lib.rowsOf([1]),[{value:1}]);
 assert.deepEqual(lib.rowsOf({a:1}),[{a:1}]);
 assert.equal(lib.changedBy({proposed_by:"kofi"}),"kofi");
 assert.equal(lib.changedAt({createdAt:"2026-12-02T00:00:00Z"}),"2026-12-02T00:00:00Z");
 assert.equal(lib.changedBy({a:1}),"");
 assert.equal(lib.reviewState({status:"DRAFT"}),"DRAFT");
});
test("a proposal respects required fields, limits and lists",()=>{
 const w={path:"x",command:true,fixed:{kind:"K"},fields:[{name:"n",type:"integer",required:true,min:1,max:5},{name:"l",type:"list"},{name:"b",type:"boolean"},{name:"j",type:"json"}]};
 assert.deepEqual(lib.proposal(w,{},"id"),{bad:"n"});
 assert.deepEqual(lib.proposal(w,{n:"6"},"id"),{bad:"n"});
 assert.deepEqual(lib.proposal(w,{n:"2",j:"[]"},"id"),{bad:"j"});
 assert.deepEqual(lib.proposal(w,{n:"2",l:"a, b"},"id"),{body:{commandId:"id",kind:"K",n:2,l:["a","b"],b:false}});
});
test("the profile falls back without inventing a hospital name or currency",async()=>{
 const p=await lib.readFacilityProfile(async()=>({ok:false}));
 assert.equal(p.values.hospitalName,null);assert.equal(p.values.defaultCurrency,null);assert.equal(p.configured,false);
 // the display answer carries values only; version, changed by and changed at are never taken from it, even when a service sends them
 const live={configured:true,version:2,changedBy:"someone",changedAt:"2026-12-02T00:00:00Z",values:{hospitalName:"X",defaultLanguage:"fr",address:{a:1}},timeZone:"Africa/Douala"};
 const seen=[];
 const read=await lib.readFacilityProfile(async(url,init)=>{seen.push([url,init]);return {ok:true,json:async()=>live};});
 assert.deepEqual(seen.map(x=>x[0]),["/api/operations/proxy/M29/facility-profile/display"],"one read, of the display route, with no facility in the address");
 assert.equal(seen[0][1].method,undefined);assert.equal(seen[0][1].body,undefined);
 assert.deepEqual(read,{configured:true,version:0,changedBy:null,changedAt:null,timeZone:"Africa/Douala",
  values:{...lib.NEUTRAL_PROFILE.values,hospitalName:"X",defaultLanguage:"fr"}});
 for(const bad of [null,[],{values:{hospitalName:"X"}},{configured:true},{configured:true,values:[]},{configured:"yes",values:{}}])
  assert.equal(await lib.readFacilityProfile(async()=>({ok:true,json:async()=>bad})),lib.NEUTRAL_PROFILE);
 assert.equal(await lib.readFacilityProfile(async()=>{throw new Error("offline");}),lib.NEUTRAL_PROFILE);
});
test("the operations proxy opens only the three profile routes and the read-only display route",()=>{
 const slot=proxy.split("proxy slot M29 begin")[1].split("proxy slot M29 end")[0];
 assert.ok(slot.includes("extraGet.push(m29Profile,m29ProfileHistory)"));
 assert.ok(slot.includes(String.raw`const m29ProfileDisplay=/^M29\/facility-profile\/display$/;`)&&slot.includes("extraGet.push(m29ProfileDisplay)"));
 assert.equal(proxy.split("m29ProfileDisplay").length-1,2,"declared and opened for GET, nowhere else");
 // Besides the hospital areas list (m29:settings_manage, checked by the service):
 // Updated 2026-12-24: a change of the profile that waits for another person is proposed and decided here, and the M29 settings are saved here.
 // Updated 2026-12-19: the emergency status and casualty commands of the drawn emergency screens are also posted here (6ab07df7d).
 assert.deepEqual(slot.match(/extraPost\.push\([^)]*\)/g),[String.raw`extraPost.push(m29ProfileChanges,new RegExp("^M29/facility-profile/changes/"+uuid+"/decision$")`,String.raw`extraPost.push(/^M29\/facility-settings\/[a-z][a-z0-9_]{2,59}$/)`,"extraPost.push(m29Areas)",String.raw`extraPost.push(/^M29\/emergency-status$/,/^M29\/casualties$/,new RegExp("^M29/casualties/"+uuid+"/commands$")`]);
 assert.ok(slot.includes(String.raw`const m29Areas=/^M29\/hospital-areas$/;`));
 // Updated 2026-12-19: per-type notification preferences are also saved with PUT (m37TypePreferences, cf543aaef).
 assert.ok(proxy.includes('if(method==="PUT")return m37Preferences.test(path)||m37TypePreferences.test(path)||m37Settings.test(path)||m29Profile.test(path);'));
});
test("no clinical setting can be activated here and every form path is allowed by its proxy",async()=>{
 const policies={m19:(await load("apps/web/lib/billing-and-cashier/proxy-policy.ts")).isAllowed};
 for(const n of ["lab","nursing","imaging"])policies[n]=(await load("apps/web/lib/"+n+"/proxy-policy.ts")).policy;
 const id="0b5f7c1e-3f6a-4c1d-9a2b-1c2d3e4f5a6b";
 let checked=0;
 for(const s of settings){
  if(s.clinical)assert.equal(s.web.decision,undefined,s.key);
  for(const [method,path] of [["GET",s.web.read],["POST",s.web.write?.path],["POST",s.web.decision?.path]]){
   const m=/^\/api\/([a-z0-9]+)\/proxy\/(.*)$/.exec(path||"");
   if(!m||!policies[m[1]])continue;
   assert.ok(policies[m[1]](method,m[2].replace("{id}",id)),method+" "+path);checked++;
  }
 }
 assert.ok(checked>=25,String(checked));
});
test("the settings area is on M29-S01, as an index of sections that each save on their own",()=>{
 const read=p=>readFileSync("apps/web/components/facility-configuration/"+p,"utf8");
 assert.ok(read("M29Hierarchy.tsx").includes("<SettingsArea tree={tree}"));
 const text=read("text.ts");
 assert.match(text,/SECTIONS:SectionKey\[\]=\["identity","clinical","billing","support","users","access","profile","documents","system"\]/);
 assert.match(text,/MONITOR:SectionKey\[\]=\["overview","modules","server","backups","links"\]/);
 assert.match(text,/DECIDE:SectionKey\[\]=\["approvals","workflows",\.\.\.SECTIONS,"history"\]/);
 const area=read("SettingsArea.tsx");
 for(const part of ["<ProfileSection","<HierarchySection","<ConsultationPoints","<SettingGroups","<AwaitingApproval"])assert.ok(area.includes(part),part);
 const profile=read("ProfileSection.tsx");
 assert.ok(profile.includes("<ConfirmDialog")&&profile.includes("{t.changed}")&&profile.includes('call<Profile>("M29/facility-profile",{method:"PUT"'));
 // every profile value is saved by exactly one section
 const fields=[...text.split("PROFILE_FIELDS")[1].split("};")[0].matchAll(/"([A-Za-z0-9]+)"/g)].map(m=>m[1]).sort();
 // The letterhead's opening hours, confidentiality line and pale seal are stored since V1395, so a section saves them like the others.
 assert.deepEqual(fields,Object.keys(lib.NEUTRAL_PROFILE.values).sort());
 const java=[];const walk=d=>{for(const e of readdirSync(d,{withFileTypes:true})){const q=d+"/"+e.name;if(e.isDirectory())walk(q);else if(e.name.endsWith(".java"))java.push(readFileSync(q,"utf8"));}};
 walk("services/operations-core/src/main/java");
 for(const k of ["confidentialityLine","openingHours","sealWatermark"])assert.ok(java.some(j=>j.includes(k)),`operations-core stores ${k}`);
 for(const k of ["openingHours","taxNumber","authorisationNumber","confidentialityLine"])assert.match(profile,new RegExp(`documents:\\[[^\\]]*"${k}"`),k+" has its field");
});
// 22 Dec 2026, training: the section said "nothing recorded" while a ward and a consultation point existed, because it read only the site plan.
test("the structure section shows the departments, wards and points in use, and says nothing is recorded only when all are read and empty",()=>{
 const read=p=>readFileSync("apps/web/components/"+p,"utf8");
 const section=read("facility-configuration/HierarchySection.tsx"),data=read("hospital-areas/data.ts");
 for(const f of ["readDepartments","readWards","readPoints"])assert.ok(section.includes(f)&&data.includes("export const "+f),f);
 assert.match(section,/every\(l=>Array\.isArray\(l\)&&l\.length===0\)/);
 assert.match(section,/title=\{nothing\?t\.treeEmpty:t\.planEmpty\}/);
 assert.match(section,/list===null\?t\.inUseFailed/,"a failed read is not an empty list");
});
