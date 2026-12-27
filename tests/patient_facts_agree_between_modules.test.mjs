/**
 * The same patient reads the same in every module: a death, the blood group, an allergy told at a scan, the age, the sex, the birth date and the moves of
 * a stay, in English and French. Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {ageOf,sexLabel} from "../apps/web/lib/registry/patient-search.ts";
import {ageLine,rowFacts} from "../apps/web/lib/consultation/queue-row-words.mjs";
import {bloodGroupOf} from "../apps/web/lib/consultation/patient-card.mjs";
import {groupWords,toldGroupWords} from "../apps/web/lib/blood-bank/blood-group-words.mjs";
import {saveToldAllergies,toldAllergies} from "../apps/web/lib/imaging/arrival-allergy.mjs";
import {heldWords} from "../apps/web/lib/registry/merge-work.ts";
import {certificateSections} from "../apps/web/lib/beds/death-register.ts";
const web=f=>readFileSync(new URL("../apps/web/"+f,import.meta.url),"utf8");
const P="11111111-1111-4111-8111-111111111111",Q="22222222-2222-4222-8222-222222222222";
const row=(patientRef,groupCode,status="VERIFIED")=>({kind:"GROUPING",patientRef,groupCode,status,recordedAt:"2026-12-01T00:00:00Z"});

test("a recorded death is said wherever theatre, blood bank, transport and the wards open the patient",()=>{
 for(const f of ["surgery-and-theatre/M14Workbench","blood-bank/BloodBankWorkbench","wards-maternity/InpatientRecord","nursing/NursePatientRecord","drawn-support/register/RegisterApp"])
  assert.match(web("components/"+f+".tsx"),/<DeceasedNote patient=/,f);
 assert.match(web("components/surgery-and-theatre/usePatientCards.ts"),/deceased:v\.deceased===true/);
 const p=web("components/shared-pickers/pickers.tsx");assert.match(p,/Deceased/);assert.match(p,/Décédé/);
});
test("every theatre, blood bank and transport list says that the patient of a line has died, in English and French",async()=>{
 const {PATIENT_DECEASED,saysDeceased,nameAndDeath}=await import("../apps/web/lib/registry/deceased-words.ts");
 assert.deepEqual({...PATIENT_DECEASED},{en:"Patient deceased",fr:"Patient décédé"});
 for(const yes of [{patientDeceased:true},{patient_deceased:true},{reservation:{patientDeceased:true}}])assert.ok(saysDeceased(yes));
 for(const no of [null,undefined,{},{patientDeceased:false},{patient_deceased:null},{reservation:null}])assert.equal(saysDeceased(no),false);
 assert.equal(nameAndDeath("A B",{patientDeceased:true},"fr"),"A B · Patient décédé");assert.equal(nameAndDeath("A B",{},"fr"),"A B");
 for(const [f,n] of [["TheatreHome",1],["TheatreDrawn",4],["M14Workbench",2]])assert.equal(web("components/surgery-and-theatre/"+f+".tsx").match(/<CaseDeceased of=/g)?.length,n,f);
 assert.match(web("components/drawn-support/register/RegisterApp.tsx"),/saysDeceased\(x\.raw\)&&<span/);
 assert.equal(web("components/blood-bank/BloodBankWorkbench.tsx").match(/render:reservedFor/g)?.length,2);assert.match(web("components/blood-bank/EmergencyReleases.tsx"),/x\.patientDeceased===true/);
});
test("the merge page names a part that did not answer, and counts what theatre holds",()=>{
 const read={counts:{THEATRE_CASE:1},unread:[4,7]};
 assert.match(heldWords(read,"en"),/1 operation not finished.*Not read: blood bank, referrals\.$/);
 assert.match(heldWords(read,"fr"),/1 opération non terminée.*Non lu : banque de sang, références\.$/);
});
test("a patient who is not in a full answer is not called 'Not typed'",()=>{
 const others=n=>Array.from({length:n},()=>row(Q,"A+"));
 assert.equal(bloodGroupOf(others(199),P).kind,"none");assert.equal(bloodGroupOf(others(200),P).kind,"beyond");
 assert.equal(bloodGroupOf([...others(199),row(P,"O+")],P).group,"O+");
 const w=(kind,l)=>groupWords({phase:"ready",value:{kind}},l).text;
 assert.equal(w("beyond","en"),"Not among the latest results: ask the blood bank");assert.equal(w("beyond","fr"),"Pas dans les derniers résultats : demander à la banque de sang");
 assert.equal(w("none","fr"),"Non déterminé");assert.equal(groupWords({phase:"unavailable"},"en").text,"Not read");
});
test("the nurse and the doctor read the blood group in one place; a job that may not read it has no line",()=>{
 for(const f of ["nursing/NursePatientRecord","consultation/PatientSummaryCard"]){const s=web("components/"+f+".tsx");assert.match(s,/useBloodGroup\(/);assert.match(s,/blood\.phase!=="denied"&&/);}
});
test("maternity: the verified group first, the told one marked, a difference warned",()=>{
 const typed={phase:"ready",value:{kind:"typed",group:"O+"}},none={phase:"ready",value:{kind:"none"}};
 assert.deepEqual(toldGroupWords("A+",none,"en","-"),{text:"A+ (as told, not checked)",warn:false});
 assert.equal(toldGroupWords("A+",none,"fr","-").text,"A+ (déclaré, non vérifié)");
 const differ=toldGroupWords("A+",typed,"en","-");assert.ok(differ.warn);assert.match(differ.text,/^O\+ \(verified by the blood bank\).*A\+.*differ/);
 assert.equal(toldGroupWords("O+",typed,"en","-").warn,false);assert.equal(toldGroupWords(null,none,"en","Not recorded").text,"Not recorded");
 assert.equal((web("components/wards-maternity/maternity-forms.ts").match(/TOLD_LABEL\[0\]/g)??[]).length,2);
});
test("an allergy told at the scan goes to the allergy record, once, or the page says it is not there",async()=>{
 const yes={contrast:"Yes",drugs:"Yes",latex:"No"};
 assert.deepEqual(toldAllergies(yes,"Penicillin, Aspirin","penicillin (!)","en"),{save:["Contrast medium","Aspirin"],ask:[]});
 assert.deepEqual(toldAllergies(yes,"","Contrast medium","fr"),{save:[],ask:["Médicament (nom non précisé)"]});
 assert.deepEqual(toldAllergies({contrast:"No",drugs:"No",latex:"Not known"},"x","","en"),{save:[],ask:[]});
 const sent=[];let n=0;
 const missing=await saveToldAllergies({patientId:P,substances:["Latex","Iodine","Aspirin"],newId:()=>"c"+ ++n,call:async(_m,_r,{body})=>{sent.push(body);
  if(body.substance.text==="Latex")return sent.length===1?{ok:false,status:503}:{ok:true,status:201};
  return body.substance.text==="Iodine"?{ok:false,status:409,error:"duplicate_active_entry"}:{ok:false,status:403,error:"permission_denied"};}});
 assert.deepEqual(missing,["Aspirin"]);assert.equal(sent[0].commandId,sent[1].commandId,"a lost reply is asked again with the same command");assert.equal(sent.length,4);
 assert.equal(sent[0].verificationStatus,"unconfirmed");
 const page=web("components/imaging-drawn/ImagingDrawnPages.tsx");assert.match(page,/NOT on the allergy list/);assert.match(page,/PAS dans la liste des allergies/);assert.match(page,/Add to the allergy record/);
});
test("one age for one patient: months under two years, an estimate says so",()=>{
 const now=new Date("2026-12-27T10:00:00Z");
 assert.equal(ageLine(ageOf("2026-05-20",null,now),"en"),"7 months");assert.equal(ageLine(ageOf("2026-05-20",null,now),"fr"),"7 mois");
 assert.equal(ageLine(ageOf("1992-12-27",null,now),"en"),"34 years");assert.match(ageLine(ageOf(null,40,now),"en"),/40 years \(est/);
 assert.match(rowFacts({administrativeSex:"female",ageYears:0,ageMonths:7},"en"),/7 months/);
});
test("no page writes the years of a patient by hand: a baby is never 0 years, an estimate says so",()=>{
 const report=web("components/dashboards/doctor/drawn/ResultReport.tsx"),calls=report.match(/rowFacts\(\{[^}]*\}/g)??[];
 assert.equal(calls.length,2,"the paper and the preview of a result");
 for(const c of calls)assert.match(c,/ageMonths:who\.ageMonths,ageEstimated:who\.ageEstimated/);
 for(const f of ["components/registry/PatientSearch.tsx","components/registry/RegistryWorkbench.tsx","components/nursing/NurseTriage.tsx","components/nursing/NurseTriageAgain.tsx","app/workforce/clinical/TriageQueueWorkspace.tsx"]){
  const page=web(f);assert.match(page,/(identityAge|ageLine)\(/,f);assert.doesNotMatch(page,/age\+" "\+t\.years|"~"\+sel\.estimatedAgeYears/,f);
 }
});
test("sex and birth date read the same on every page and paper",()=>{
 assert.equal(sexLabel("male","fr"),"Masculin");assert.equal(sexLabel("female","fr"),"Féminin");
 for(const f of ["registry/PatientSearch","registry/RegistryWorkbench","registry/PatientIdentityPanel","registry/RegistrationForm","registry/MergeGovernance","encounters/PatientDemographicsCard","dashboards/triage/emergency/EdCase","surgery-and-theatre/M14Workbench"])
  assert.match(web("components/"+f+".tsx"),/showDate\([\w.]+,(lang|L|l),"UTC"\)/,f);
 const paper=l=>certificateSections({confirmedAt:"2026-12-20T10:00:00Z",causeDirect:"x",manner:"NATURAL",civil:null},{name:"N",dob:"1960-03-09",age:66},null,x=>x,l).flatMap(s=>s.rows);
 assert.ok(!paper("en").some(([,v])=>v==="1960-03-09"));
});
test("a move inside the hospital is not called a transfer out; a departure to another hospital has its own line",()=>{
 for(const f of ["lib/dashboards/office.mjs","lib/dashboards/nurse.mjs","components/beds/AdtPanel.tsx","components/dashboards/triage/emergency/EmergencyViews.tsx"]){
  const s=web(f);for(const w of ["Moved to another bed or ward","Changements de lit ou de service","Sent to another hospital","Envoyés vers un autre hôpital"])assert.ok(s.includes(w),f+": "+w);
  assert.doesNotMatch(s,/Transfers out|Transferred out|Transferts sortants/);}
});
test("the emergency file shows the patient number, the queue number under its own name, and no telephone it has not read",()=>{
 const s=web("components/dashboards/triage/emergency/EdCase.tsx");
 assert.match(s,/patientNumber\(row\.patientId\)/);assert.match(s,/"Queue number","Numéro de passage"/);assert.doesNotMatch(s,/"Telephone","Téléphone"\),"—"/);
});

test("a group kept under a merged record counts for the patient who was asked for, and nobody else",async()=>{
 const {bloodGroupOf}=await import("../apps/web/lib/consultation/patient-card.mjs");
 const row={kind:"GROUPING",status:"VERIFIED",patientRef:"old",groupCode:"O+",askedPatientRef:"kept"};
 assert.deepEqual(bloodGroupOf([row],"kept"),{kind:"typed",group:"O+"});
 assert.deepEqual(bloodGroupOf([row],"other"),{kind:"none"});
 assert.deepEqual(bloodGroupOf([{...row,askedPatientRef:null}],"old"),{kind:"typed",group:"O+"});
});
