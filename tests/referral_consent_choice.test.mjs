// The consent of a referral: a job that may not read the issued proofs is not made to ask for them, and can still send the referral.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
test("the list of proofs is read only by a job that may read it",()=>{
 assert.match(read("services/referrals-core/src/main/java/org/medicuria/referrals/ReferralRegisterStore.java"),/"mayReadProofs",a\.permissions\(\)\.contains\("m16:evidence_request"\)/);
 const picker=read("apps/web/components/referrals/EvidenceProofPicker.tsx");
 assert.ok(picker.indexOf("if(!mayRead){")<picker.indexOf("void listEvidence("));
 assert.match(read("apps/web/components/dashboards/doctor/pages/ReferralsPage.tsx"),/mayRead=\{rules\?\.proofs!==false\}/);
});
test("with a reference entered by hand the doctor still names the hospital",()=>{
 const page=read("apps/web/components/dashboards/doctor/pages/ReferralsPage.tsx");
 assert.match(page,/\{!fromProof&&\(!needConsent\|\|!!consent\|\|rules\?\.proofs===false\)&&<HospitalField/);
});
