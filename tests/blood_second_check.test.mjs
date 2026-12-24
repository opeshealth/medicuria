// The second check of a blood group or cross-match: the checker sees whose blood it is and may say that it is wrong; the bedside witness scans.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {decisionOf,patientGroupOf,SECOND_CHECK} from "../apps/web/components/drawn-support/register/blood-second-check.ts";
import {SPEC16} from "../apps/web/components/drawn-support/register/spec16.ts";

const read=p=>readFileSync(new URL("../apps/web/components/drawn-support/register/"+p,import.meta.url),"utf8");
const blood=read("connect-blood.ts"),app=read("RegisterApp.tsx");

test("a wrong result is refused with its reason, a right one is verified, no answer is neither",()=>{
 assert.deepEqual(decisionOf({answer:"RIGHT",note:""}),{decision:"VERIFY"});
 assert.deepEqual(decisionOf({answer:"WRONG",note:" Other sample "}),{decision:"REJECT",note:"Other sample"});
 assert.equal(decisionOf({answer:"WRONG",note:"no"}),null);
 assert.equal(decisionOf({}),null);
 assert.equal(SECOND_CHECK[0].r,true,"the answer is asked, never assumed");
});

test("a cross-match shows the patient's group of the same sample, never of another patient or a refused result",()=>{
 const x={kind:"CROSSMATCH",patientRef:"p1",sampleRef:"S1",groupCode:null},g=(o)=>({kind:"GROUPING",patientRef:"p1",sampleRef:"S1",groupCode:"O+",status:"RECORDED",...o});
 assert.equal(patientGroupOf(x,[g()]),"O+");
 assert.equal(patientGroupOf(x,[g({patientRef:"p2"})]),"");
 assert.equal(patientGroupOf(x,[g({sampleRef:"S2"})]),"");
 assert.equal(patientGroupOf(x,[g({status:"REJECTED"}),g({status:"REVOKED"})]),"");
 assert.equal(patientGroupOf(x,[g(),g({groupCode:"A+"})]),"","two different groups are never chosen between");
 assert.equal(patientGroupOf(g({groupCode:"B-"}),[]),"B-");
});

test("the second person sees every detail of the record before confirming",()=>{
 assert.match(app,/step\?\.second&&facts/);
 assert.match(app,/facts=\{dialog\.kind==="act"/);
 assert.match(blood,/COMPATIBLE:"Compatible",INCOMPATIBLE:"Not compatible"/);
 const options=SPEC16.screens.find(s=>s.id==="compat").f.find(f=>f.k==="f4").o.map(o=>o.v);
 assert.deepEqual(options,["Compatible","Not compatible"]);
});

test("the bedside witness scans bag and wristband; finishing asks the volume given",()=>{
 const verify=blood.slice(blood.indexOf("const verifyScreen:"),blood.indexOf("const monitor:")),monitor=blood.slice(blood.indexOf("const monitor:"),blood.indexOf("const reactions:"));
 assert.match(verify,/act:\{a0:/);assert.match(verify,/BEDSIDE_CHECK/);assert.match(verify,/scannedUnitRef:codeOf\(input\.unit\)/);
 assert.match(monitor,/"COMPLETE_TRANSFUSION",\{volumeMl/);
 assert.match(monitor,/actFields/);
});

test("days follow the hospital clock and people are named",()=>{
 assert.doesNotMatch(blood,/T00:00:00"\)\.toISOString/);
 assert.doesNotMatch(blood,/recordedBy\.slice\(0,8\)|str\(x\.decidedBy\)\.slice|str\(x\.reportedBy\)\.slice/);
});
