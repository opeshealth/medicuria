import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";

const load=p=>import(pathToFileURL(resolve(p)).href);
const lib=await load("apps/web/lib/m29/facility-settings.ts");
const settings=JSON.parse(readFileSync("apps/web/lib/m29/facility-settings.json","utf8"));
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
 const live={configured:true,version:2,values:{hospitalName:"X"}};
 assert.equal(await lib.readFacilityProfile(async()=>({ok:true,json:async()=>live})),live);
});
test("the operations proxy opens only the three profile routes",()=>{
 const slot=proxy.split("proxy slot M29 begin")[1].split("proxy slot M29 end")[0];
 assert.ok(slot.includes("extraGet.push(m29Profile,m29ProfileHistory)"));
 assert.ok(!slot.includes("extraPost"));
 assert.ok(proxy.includes('if(method==="PUT")return m37Preferences.test(path)||m37Settings.test(path)||m29Profile.test(path);'));
});
test("no clinical setting can be activated here and every form path is allowed by its proxy",async()=>{
 const policies={m19:(await load("apps/web/lib/m19/proxy-policy.ts")).isAllowed};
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
test("the area is on M29-S01",()=>{
 assert.ok(readFileSync("apps/web/components/m29/M29Hierarchy.tsx","utf8").includes("<FacilitySettings locale={locale}/>"));
});
