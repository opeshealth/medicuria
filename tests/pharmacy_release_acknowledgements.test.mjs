// Before a medicine is released (22 December 2026, HAZ-03 and HAZ-12): an allergy record that could not be read, and the check of a changed
// medicine, are answered by the person who gives it, on the same drawer. The service's own refusals are tested in PharmacyPgIntegrationTest
// and SubstituteCheckTest.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {allergyNotRead,substituteProblem,releaseBody} from "../apps/web/lib/pharmacy/release-checks.mjs";
import {policy} from "../apps/web/lib/pharmacy/proxy-policy.ts";

const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const D="a".repeat(64),ID="11111111-1111-4111-8111-111111111111";
const clear={status:"CLEAR",blocked:false,overrideRequired:false,acknowledgementRequired:false,overrideReasonCodes:[],findings:[],digest:D};

test("only a record that could not be read asks for the tick",()=>{
 for(const why of ["unread","denied","incomplete"])assert.equal(allergyNotRead({status:"unknown",why}),true,why);
 for(const x of [{status:"unknown",why:"reading"},{status:"unknown",why:"not-assessed"},{status:"none"},{status:"present"},undefined])assert.equal(allergyNotRead(x),false);
});

test("a changed medicine is not given before its own check is read and answered",()=>{
 const none={digest:"",reason:"",technician:false};
 assert.equal(substituteProblem(null,none),"unread");
 assert.equal(substituteProblem("failed",none),"unread");
 assert.equal(substituteProblem(clear,none),"");
 assert.equal(substituteProblem({...clear,status:"FINDINGS",blocked:true,acknowledgementRequired:true},{...none,digest:D}),"blocked");
 const found={...clear,status:"FINDINGS",acknowledgementRequired:true};
 assert.equal(substituteProblem(found,none),"acknowledge");
 assert.equal(substituteProblem(found,{...none,digest:"b".repeat(64)}),"acknowledge","a tick for an earlier result does not count");
 assert.equal(substituteProblem(found,{...none,digest:D}),"");
 const reason={...found,overrideRequired:true,overrideReasonCodes:["SYN_REASON"]};
 assert.equal(substituteProblem(reason,{...none,digest:D}),"reason");
 assert.equal(substituteProblem(reason,{...none,digest:D,reason:"SYN_REASON"}),"");
 assert.equal(substituteProblem(reason,{digest:D,reason:"SYN_REASON",technician:true}),"pharmacist");
});

test("the release request carries only what the person answered",()=>{
 assert.deepEqual(releaseBody({}),{});
 assert.deepEqual(releaseBody({allergyReason:"  given before "}),{allergyReason:"given before"});
 assert.deepEqual(releaseBody({allergyRead:true}),{allergyUnreadAcknowledged:true});
 assert.deepEqual(releaseBody({substitute:clear,digest:"",reason:"SYN_REASON"}),{});
 assert.deepEqual(releaseBody({substitute:{...clear,overrideRequired:true},digest:D,reason:"SYN_REASON"}),{substituteCheckDigest:D,substituteOverrideReasonCode:"SYN_REASON"});
});

test("contract, browser route, drawer and words agree with the service",()=>{
 assert.ok(policy("GET","substitutions/"+ID+"/safety-check"));
 assert.ok(!policy("POST","substitutions/"+ID+"/safety-check"));
 const paths=JSON.parse(read("contracts/openapi/medicuria-m13-pharmacy-v1.json")).paths;
 assert.ok(paths["/api/v1/pharmacy/substitutions/{id}/safety-check"].get);
 const body=paths["/api/v1/pharmacy/dispenses/{id}/release-request"].post.requestBody,schema=body.content["application/json"].schema;
 assert.equal(body.required,false,"an older caller sends no body");
 assert.deepEqual(schema.required,[]);
 assert.deepEqual(Object.keys(schema.properties).sort(),["allergyReason","allergyUnreadAcknowledged","substituteCheckDigest","substituteOverrideReasonCode"]);
 assert.deepEqual(schema.properties.allergyUnreadAcknowledged.type,["boolean","null"]);
 const drawer=read("apps/web/components/pharmacy/drawn/dispense.tsx");
 assert.match(drawer,/\/safety-check/);
 assert.match(drawer,/\/release-request",releaseBody\(/);
 assert.doesNotMatch(drawer,/Check the new one yourself/,"the new medicine is checked, not left to memory");
 const service=read("services/pharmacy-core/src/main/java/org/medicuria/pharmacy/DispenseService.java")+read("services/pharmacy-core/src/main/java/org/medicuria/pharmacy/SubstituteCheck.java")+read("services/pharmacy-core/src/main/java/org/medicuria/pharmacy/ReleaseAuthority.java");
 const web=read("apps/web/lib/clinical/server-message.ts"),phone=read("apps/workforce-mobile/src/pharmacy/text.ts");
 for(const code of ["allergy_reason_required","allergy_unread_not_acknowledged","substitute_check_not_acknowledged","substitute_check_changed","substitute_interaction_contraindicated","substitute_override_required","substitute_override_not_permitted","substitute_check_unavailable"]){
  assert.ok(service.includes(`"${code}"`),code);
  assert.match(web,new RegExp(` ${code}:p\\("[^"]+","[^"]+"\\)`),code+" on the web");
  assert.match(phone,new RegExp(` ${code}: \\['[^']+', '[^']+'\\]`),code+" on the phone");
 }
});
