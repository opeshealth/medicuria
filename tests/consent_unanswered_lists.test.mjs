// The consent check gives no answer (28 December 2026): the lists of triage, consultation and emergency say how many patients are missing and offer
// "Try again"; they never say that nobody is waiting, and never name an unchecked patient. Synthetic answers only; never clinical acceptance.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {consentUnanswered,consentWords,withConsentUnanswered} from "../apps/web/lib/triage/consent-unanswered.mjs";
import {attentionStates,mergeDepartment,readPhase} from "../apps/web/lib/dashboards/triage.mjs";
import {parserFor,readPhase as nursePhase} from "../apps/web/lib/dashboards/nurse.mjs";
import {parseStages} from "../apps/web/lib/dashboards/doctor.mjs";
const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8");

test("the words give the number and the reason in English and French, one and several",()=>{
 assert.equal(consentWords(1,"en"),"1 patient cannot be shown: the consent check does not answer. This list may be incomplete.");
 assert.match(consentWords(3,"en"),/^3 patients cannot be shown/);
 assert.match(consentWords(1,"fr"),/^1 patient ne peut pas être affiché\u00a0: la vérification du consentement ne répond pas\./);
 assert.match(consentWords(3,"fr"),/^3 patients ne peuvent pas être affichés/);
});
test("only a whole number above zero counts; an older service means none",()=>{
 for(const v of [undefined,null,"denied",{},{consentUnanswered:0},{consentUnanswered:-1},{consentUnanswered:"2"},{consentUnanswered:1.5}])assert.equal(consentUnanswered(v),0);
 assert.equal(consentUnanswered(withConsentUnanswered([],{consentUnanswered:2})),2);
 assert.equal(withConsentUnanswered(null,{consentUnanswered:2}),null);
});
test("an empty triage list with unchecked patients is not empty, and the alert card may not say all clear",()=>{
 const missing=readPhase(200,{items:[],truncated:false,consentUnanswered:2}),none=readPhase(200,{items:[],truncated:false});
 assert.equal(missing.phase,"ready");assert.equal(missing.more,true);assert.equal(missing.unanswered,2);
 assert.deepEqual(none,{phase:"empty",rows:[],more:false});
 assert.ok(attentionStates({queue:missing}).includes("unread"));
 assert.equal(mergeDepartment(missing,[none,{...missing,unanswered:3}]).unanswered,3,"the views count the same open cases: never added up");
 assert.equal(mergeDepartment(none,[none]).unanswered,undefined);
});
test("the nurse's home and the doctor's later stages keep the number",()=>{
 assert.equal(nursePhase(200,{items:[],truncated:false,consentUnanswered:1},parserFor("triageQueue")).unanswered,1);
 assert.equal(nursePhase(200,{items:[],truncated:false},parserFor("triageQueue")).unanswered,undefined);
 const stages=parseStages({investigations:[],completed:[],hidden:3,consentUnanswered:2,truncated:false});
 assert.equal(stages.hidden,3);assert.equal(stages.unanswered,2);
});
test("every page that reads one of these lists shows the notice with a retry",()=>{
 const notice=read("components/triage/ConsentCheckNotice.tsx");
 assert.match(notice,/consentWords\(count,lang\)/);assert.match(notice,/onRetry=\{onRetry\}/);
 for(const page of ["app/workforce/clinical/TriageQueueWorkspace.tsx","components/nursing/NurseTriage.tsx","components/triage/ConsultationQueue.tsx","components/triage/ConsultationAssignStep.tsx",
  "components/triage/TriagePriorityPanel.tsx","components/triage/TriageCommandPanel.tsx","components/triage/TriageAssessmentWorkspace.tsx","components/dashboards/triage/TriageDashboard.tsx",
  "components/dashboards/triage/emergency/EmergencyWorkspace.tsx","components/dashboards/triage/emergency/EdScreens.tsx","components/dashboards/nurse/NurseDashboard.tsx","components/dashboards/doctor/pages/PatientsPage.tsx"]){
  const s=read(page);assert.match(s,/import \{ConsentCheckNotice\}/,page);assert.match(s,/<ConsentCheckNotice count=\{.+ onRetry=\{/,page);
 }
 // An unchecked patient is not "outside your care area".
 assert.match(read("components/triage/ConsultationQueue.tsx"),/outside=Math\.max\(0,\(data\?\.hidden\?\?0\)-unchecked\)/);
});
