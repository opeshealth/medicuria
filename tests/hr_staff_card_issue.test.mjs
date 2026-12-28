/** Human Resources issue the identity card that can be checked, not the gate badge. No server needed. */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {registerHooks} from "node:module";
registerHooks({resolve(name,context,next){try{return next(name,context);}catch(e){if(!name.startsWith("."))throw e;try{return next(name+".ts",context);}catch{return next(name+".tsx",context);}}}});
const {actionSpec,createSpec}=await import("../apps/web/components/hr/people/forms.ts");
const {col}=await import("../apps/web/lib/hr/people/model.ts");
const {isAllowed}=await import("../apps/web/lib/hr/proxy-policy.ts");
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8").replaceAll("\r\n","\n");
const env={lang:"en",t:en=>en,role:"officer",openForm(){},say(){}},ID="323e4567-e89b-42d3-a456-426614174000",KEY="123e4567-e89b-42d3-a456-426614174000";
const row={id:ID,staffId:ID,ref:"R1",createdAt:"",status:"ISSUED",f:{}};
async function sent(run,status=()=>200){
 const out=[],was=globalThis.fetch;
 globalThis.fetch=async(url,init)=>{const path=String(url).split("/proxy/")[1];out.push(init.method+" "+path);return new Response(status(path)===200?"{}":'{"error":"not_found"}',{status:status(path),headers:{"content-type":"application/json"}});};
 try{const r=await run();return {out,ok:r.ok,status:r.status};}finally{globalThis.fetch=was;}
}
const step=k=>actionSpec(col("id-cards"),col("id-cards").actions.find(a=>a.k===k),row,env,()=>{});

test("Issue card, from the list or from a record, issues the card and not the gate badge",async()=>{
 assert.deepEqual((await sent(()=>step("issue").run({note:""},KEY))).out,[`POST staff/${ID}/card`]);
 assert.deepEqual((await sent(()=>createSpec(col("id-cards"),env).run({staff:ID,why:"NEW"},KEY))).out,[`POST staff/${ID}/card`]);
});
test("Revoke stops the card and the badge; a person may hold only one of them",async()=>{
 const both=[`POST staff/${ID}/card/revoke`,`POST staff/${ID}/badge/revoke`],go=st=>sent(()=>step("revoke").run({note:"lost"},KEY),st);
 let r=await go();assert.deepEqual(r.out,both);assert.equal(r.ok,true);
 r=await go(p=>p.includes("/card/")?404:200);assert.deepEqual(r.out,both);assert.equal(r.ok,true);
 r=await go(p=>p.includes("/badge/")?404:200);assert.equal(r.ok,true);
 r=await go(()=>404);assert.equal(r.ok,false);
 r=await go(p=>p.includes("/card/")?403:200);assert.deepEqual(r.out,both.slice(0,1));assert.equal(r.status,403);
});
test("the staff file reads the state of the card, prints it by the print engine and never offers one's own",()=>{
 assert.equal(isAllowed("GET",`staff/${ID}/card`),true);assert.equal(isAllowed("POST",`staff/${ID}/card`),true);
 const card=read("apps/web/components/hr/people/IssuedStaffCard.tsx");
 assert.match(read("apps/web/components/hr/people/StaffFile.tsx"),/p\.caps\.can\(M24\.staffManage\)===true&&<IssuedStaffCard /);
 assert.match(card,/!own&&employment\.status==="ACTIVE"&&<Btn/);assert.match(card,/printStaffCard\(/);assert.doesNotMatch(card,/window\.print/);
 // the card of a colleague never carries the code of the person who prints it
 assert.match(read("apps/web/components/profile/StaffIdCard.tsx"),/card=issued\?\?own,theirs=!!issued;\n useEffect\(\(\)=>\{if\(theirs\)return;/);
});
