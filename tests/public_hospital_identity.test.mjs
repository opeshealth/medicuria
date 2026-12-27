/**
 * The public name and address of the hospital: only letterhead fields leave the server, and nothing of the visitor is passed on.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {NONE,publicIdentity} from "../apps/web/lib/patient-portal/public-identity.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");

test("only the public letterhead fields pass; anything else of the profile is dropped",()=>{
 const out=publicIdentity({configured:true,hospitalName:" Synthetic Hospital ",city:"Synthetic-City",address:"Road 1",phone:"+000",email:"a@example.invalid",
  sealMediaType:"image/png",sealBase64:"c2VhbA==",defaultLanguage:"fr",taxNumber:"T",logoBase64:"x",values:{hospitalName:"other"},changedBy:"someone"});
 assert.deepEqual(out,{configured:true,hospitalName:"Synthetic Hospital",city:"Synthetic-City",address:"Road 1",phone:"+000",email:"a@example.invalid",sealMediaType:"image/png",sealBase64:"c2VhbA==",defaultLanguage:"fr"});
 assert.equal(publicIdentity({configured:true,defaultLanguage:"de"}).defaultLanguage,null);
});
test("not configured, malformed or unsafe answers give nothing",()=>{
 for(const bad of [null,"x",{},{configured:false,hospitalName:"X"},{configured:"true",hospitalName:"X"}])assert.deepEqual(publicIdentity(bad),NONE);
 const svg=publicIdentity({configured:true,hospitalName:"X",sealMediaType:"image/svg+xml",sealBase64:"PHN2Zz4="});
 assert.equal(svg.sealMediaType,null);assert.equal(svg.sealBase64,null);
 assert.equal(publicIdentity({configured:true,hospitalName:"x".repeat(161)}).hospitalName,null);
});
test("the public route forwards no cookie or header of the visitor and is cached for 5 minutes",()=>{
 const r=read("apps/web/app/api/public/hospital-identity/route.ts");
 // The read is shared with the sign-in page since 22 December 2026 (lib/patient-portal/read-public-identity.ts); both files are checked.
 const shared=read("apps/web/lib/patient-portal/read-public-identity.ts");
 assert.ok(r.includes("readPublicIdentity(")&&r.includes("max-age=60"));
 assert.ok(shared.includes('"/api/v1/operations/public/hospital-identity"')&&shared.includes("publicIdentity("));
 for(const src of [r,shared])assert.ok(!/cookies\(|request\.headers|Authorization|searchParams/.test(src),"nothing of the request is forwarded");
 assert.ok(shared.includes('headers:{Accept:"application/json"}'),"the only header sent");
 const s=read("services/operations-core/src/main/java/org/medicuria/operations/PublicHospitalIdentityApi.java");
 assert.ok(!/@RequestParam|@PathVariable|@RequestHeader/.test(s),"the facility never comes from the request");
 const sec=read("services/operations-core/src/main/java/org/medicuria/operations/OperationsSecurity.java");
 assert.ok(sec.includes('HttpMethod.GET,"/api/v1/operations/public/hospital-identity").permitAll()'),"GET only is public");
 const lh=read("apps/web/components/patient-portal/forms/FormLetterhead.tsx");
 assert.ok(lh.includes('"/api/public/hospital-identity"')&&lh.includes('credentials:"omit"'));
});
