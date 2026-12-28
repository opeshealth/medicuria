// The same fact on two pages: critical imaging findings before verification, corrected laboratory values, transfusions of one patient, the days of warning
// before an expiry, and the hospital's own day. Run: node --test tests/modules_say_the_same.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as doc from "../apps/web/lib/dashboards/doctor.mjs";
import * as nurse from "../apps/web/lib/dashboards/nurse.mjs";
import {pharmacyView} from "../apps/web/lib/dashboards/diagnostics.mjs";
import {FINDING_WORDS,findingState,findingWords} from "../apps/web/lib/imaging/finding-state.mjs";
import {expiresSoon} from "../apps/web/lib/pharmacy/expired-stock.mjs";
import {batchesSheet} from "../apps/web/lib/print-lists/pharmacy.ts";

const web=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8").replaceAll("\r\n","\n");
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0"),DOUALA="Africa/Douala";
const CRITICAL=doc.SOURCES.find(s=>s.id==="imagingCritical");
const alert=(n,request,version,more={})=>({alertId:id(n),requestId:id(request),reportVersionId:id(version),patientId:id(1),status:"OPEN",raisedAt:"2026-12-27T08:00:00Z",procedureDisplay:"CT head",modalityCode:"CT",reportStatus:"SUBMITTED",...more});

test("an open critical imaging finding is read before its report is verified, once for each examination",()=>{
 assert.equal(CRITICAL.module,"M12");assert.equal(doc.sourceUrl(CRITICAL),"/api/imaging/proxy/critical-alerts?state=open");
 const rows=CRITICAL.parse({items:[alert(21,31,41),alert(22,31,42,{raisedAt:"2026-12-27T09:00:00Z"}),alert(23,32,43,{status:"ACKNOWLEDGED"}),alert(24,33,44,{reportStatus:"VERIFIED"})]});
 assert.deepEqual(rows.map(r=>[r.id,r.sourceId,r.critical,r.notVerified]),[[id(22),id(31),true,true],[id(24),id(33),true,false]],"the newest alert speaks for the examination");
 assert.equal(CRITICAL.parse({error:"unavailable"}),null,"a broken answer is never shown as nothing critical");
});
test("the doctor's lists hold the finding, and not twice once the verified report is there",()=>{
 const [waiting]=CRITICAL.parse({items:[alert(21,31,41)]}),[verified]=CRITICAL.parse({items:[alert(21,31,41,{reportStatus:"VERIFIED"})]}),report={id:id(41),sourceId:id(31),versionRef:id(41),patientId:id(1),critical:true,at:"2026-12-27T10:00:00Z"};
 assert.deepEqual(doc.criticalResults({imagingCritical:[waiting]}).map(r=>[r.source,r.notVerified]),[["imaging",true]]);
 assert.deepEqual(doc.criticalResults({imagingCritical:[verified],imagingResults:[report]}).map(r=>r.id),[id(41)]);
 assert.deepEqual(doc.criticalResults({imagingCritical:[waiting],imagingResults:[{...report,id:id(40),versionRef:id(40),critical:false}]}).map(r=>r.id),[id(21)],"a critical new version stands beside the earlier report");
 assert.deepEqual(doc.criticalResults({imagingCritical:[verified],imagingResults:[{...report,critical:false}]}),[],"the version is on the list already");
 assert.equal(doc.urgentItems({imagingCritical:[waiting]}).find(u=>u.id==="imagingCritical").count,1);
 assert.deepEqual([doc.DOCTOR_TEXT.en.reportNotVerified,doc.DOCTOR_TEXT.fr.reportNotVerified],["Report not verified yet","Compte rendu pas encore validé"]);
});
test("the inbox confirms the finding without signing the report nobody verified",()=>{
 const drawer=web("components/dashboards/doctor/drawn/ResultReviewDrawer.tsx"),inbox=web("components/dashboards/doctor/ResultsInbox.tsx");
 const ack=drawer.slice(drawer.indexOf('if(item.source==="IMAGING"){\n   for'));
 assert.ok(ack.indexOf('"critical-alerts/"')<ack.indexOf("if(item.notVerified)return null;")&&ack.indexOf("if(item.notVerified)return null;")<ack.indexOf('"reports/"'),"the alert first; an unverified report is not acknowledged");
 assert.match(ack,/readBackConfirmed:true/);assert.match(drawer,/const version=item\.notVerified\?null:item\.versionRef;/,"the verified report comes back to the list");
 assert.match(inbox,/imagingCritical:left\(openImagingAlerts\(imagingCritical\.data,imaging\.data\)/);assert.match(inbox,/const reads=\[critical,lab,imaging,imagingCritical,reviews\];/);
 const shell=web("components/app-shell/AppShell.tsx");assert.match(shell,/criticalImaging=canOpen\("M12"\)/);assert.match(shell,/a\.canAcknowledge===true/);
});
test("a critical finding whose report was sent back or replaced says so, and stays on the lists",()=>{
 assert.equal(findingWords({findingState:"RETURNED"},"en"),"Sent back for correction; wait for the new report");assert.equal(findingWords({reportStatus:"RETURNED"},"fr"),"Renvoyé pour correction ; attendez le nouveau compte rendu","an older service says it with the state of the report");
 assert.deepEqual([{findingState:"REPLACED",laterCriticalFinding:true},{findingState:"REPLACED",laterCriticalFinding:false},{findingState:"REPLACED"},{findingState:"STANDS",reportStatus:"SUBMITTED"},{},null].map(findingState),["REPLACED_CRITICAL","REPLACED_NOT_CRITICAL","REPLACED",null,null,null]);
 assert.deepEqual(Object.keys(FINDING_WORDS.en),Object.keys(FINDING_WORDS.fr));
 const [row]=CRITICAL.parse({items:[alert(21,31,41,{reportStatus:"RETURNED",findingState:"REPLACED",laterCriticalFinding:false})]});
 assert.equal(row.critical,true);assert.equal(doc.reportNote(row,"en"),"Replaced by a newer report, which is not critical");assert.equal(doc.reportNote({notVerified:true},"fr"),"Compte rendu pas encore validé");assert.equal(doc.reportNote({},"en"),null);
 assert.match(web("components/imaging-drawn/ImagingDrawnPages.tsx"),/findingWords\(o\.finding,lang\)/);assert.match(web("components/imaging-drawn/ImagingDrawnForms.tsx"),/findingWords\(alert,lang\)/);assert.match(web("components/dashboards/doctor/drawn/ResultReviewDrawer.tsx"),/reportNote\(item,lang\)/);
});
test("a validated value the laboratory has not released says so, in both languages",()=>{
 assert.deepEqual({...doc.NOT_RELEASED},{en:"Not released yet",fr:"Pas encore libéré"});
 assert.deepEqual([{latestReportId:id(5),newestUnreported:id(6)},{latestReportId:id(5),newestUnreported:null},{status:"VERIFIED"}].map(doc.labUnreleased),[true,false,false],"a correction that waits; a released report; a service that does not say");
 assert.match(web("components/encounters/record-data.ts"),/unreleased:labUnreleased\(o\)/);
 for(const f of ["components/consultation/ConsultationOverview.tsx","components/encounters/PatientRecord.tsx","components/encounters/ConsultationRecord.tsx","components/lab/LabDrawnPages.tsx"])assert.match(web(f),/NOT_RELEASED\[(lang|locale)\]/,f);
});
test("a value within its reference is good, one outside is a warning, a critical one stays red",()=>{
 const page=web("components/consultation/ConsultationOverview.tsx"),body=page.slice(page.indexOf("function interpTone"));
 const tone=new Function(body.slice(0,body.indexOf("\n}")+2).replace("code:string","code").replace(":Tone|undefined","")+";return interpTone;")();
 assert.deepEqual(["WITHIN_REFERENCE","OUTSIDE_REFERENCE","CRITICAL_HIGH","HH","NOT_EVALUATED"].map(tone),["good","warning","critical","critical",undefined]);
 assert.match(web("components/record-detail/LabOrderDetail.tsx"),/startsWith\("CRITICAL"\)\?"critical":v==="NORMAL"\|\|v==="WITHIN_REFERENCE"\?"good"/);
});
test("the chart asks the blood bank for this patient's units, and a full answer is not called complete",()=>{
 const chart=web("components/care-chart/PatientCareChart.tsx"),line=web("components/encounters/RecordTimeline.tsx");
 for(const state of ["ADMINISTERED","ISSUED"])assert.ok(chart.includes('units?state='+state+'&limit=200&patientRef="+p'),state);
 assert.match(chart,/x\.body\.length>=200/);assert.match(chart,/patientUnits\(units,p\)/);
 assert.ok(line.includes('"&limit=200&patientRef="+patientId.toLowerCase()'));assert.match(line,/patientUnits\(unitRows,patientId\)/);assert.match(line,/b\.length>=200/);
});
test("dispensed today is the day of the hand-over on the hospital's clock",()=>{
 const given=(n,reservedAt,handedOverAt)=>({dispenseId:id(n),patientRef:id(n),status:"HANDED_OVER",productCode:"P",reservedAt,handedOverAt});
 // 00:30 on the 27th in Douala is still the 26th in Greenwich.
 const reads={dispenses:{phase:"ready",rows:[given(1,"2026-12-26T09:00:00Z","2026-12-26T23:30:00Z"),given(2,"2026-12-25T09:00:00Z","2026-12-26T09:00:00Z"),given(3,"2026-12-27T08:00:00Z",null)]}};
 const v=pharmacyView(reads,Date.parse("2026-12-27T10:00:00Z"),{zone:DOUALA});
 assert.deepEqual(v.givenToday.map(d=>d.dispenseId),[id(1),id(3)]);assert.deepEqual(v.givenYesterday.map(d=>d.dispenseId),[id(2)]);
});
test("expires soon is 90 days in the pharmacy, or the hospital's own number; a refused or failed read never takes the warning away",async()=>{
 assert.equal(expiresSoon("2027-01-20","2026-12-27",30),true);assert.equal(expiresSoon("2027-02-20","2026-12-27",30),false);assert.equal(expiresSoon("2027-01-20","2026-12-27",null),false);assert.equal(expiresSoon("2026-12-27","2026-12-27",30),false,"its last day is expired, not soon");
 const {parseWarningDays}=await import("../apps/web/lib/pharmacy/expiry-warning.ts");
 const rule=(status,days)=>({configKey:"MEDICINE_EXPIRY_WARNING_DAYS",status,body:{days}});
 assert.equal(parseWarningDays([rule("RETIRED",20),rule("ACTIVE",30),rule("PROPOSED",45)]),30);assert.equal(parseWarningDays([]),90);assert.equal(parseWarningDays([rule("PROPOSED",45)]),90,"a proposal is not in force");
 for(const none of [{error:"x"},null,{settings:[{key:"expiry_warning_days",value:30}]},[rule("ACTIVE",0)],[rule("ACTIVE","60")]])assert.equal(parseWarningDays(none),90);
 const real=globalThis.fetch;try{
  for(const answer of [async()=>new Response("{}",{status:403}),async()=>new Response("{}",{status:503}),async()=>{throw new Error("no network");}]){
   const fresh=await import("../apps/web/lib/pharmacy/expiry-warning.ts?"+Math.random());globalThis.fetch=answer;
   assert.equal(fresh.expiryWarningDays(),90);assert.equal(await fresh.readExpiryWarningDays(),90);assert.equal(fresh.expiryWarningDays(),90);
  }
 }finally{globalThis.fetch=real;}
 const read=(lang,soonDays)=>JSON.stringify(batchesSheet({lang,today:"2026-12-27",soonDays,formulary:[],stock:[{productCode:"A",batchNo:"L1",onHand:"5",status:"ACTIVE",expiryDate:"2027-02-20"},{productCode:"B",batchNo:"L2",onHand:"5",status:"ACTIVE",expiryDate:"2027-01-10"}]},"all"));
 assert.match(read("en",30),/within 30 days/);assert.match(read("fr",45),/dans les 45 jours/);assert.equal(read("en",30).split('"Expires soon"').length,2,"one batch of the two");
 assert.doesNotMatch(read("en",null),/Expires soon/);assert.doesNotMatch(read("fr",null),/Bientôt périmé/);
 for(const f of ["lib/pharmacy/expired-stock.mjs","lib/print-lists/pharmacy.ts","components/pharmacy/drawn/prints-data.ts","components/pharmacy/PharmacyStockPages.tsx"])assert.doesNotMatch(web(f),/SOON_DAYS/,f);
});
test("the nurse's day is the hospital's, whatever the computer is set to",()=>{
 const now=new Date("2026-12-26T23:30:00Z"),at="2026-12-26T23:10:00Z",before="2026-12-26T22:50:00Z";// 00:30, 00:10 and 23:50 in Douala
 assert.equal(nurse.isToday(at,now,DOUALA),true);assert.equal(nurse.isToday(before,now,DOUALA),false);
 assert.deepEqual(nurse.adtToday([{stage:"ACTIVE",startedAt:at},{stage:"ACTIVE",startedAt:before}],now,DOUALA).admitted.length,1);
 assert.equal(nurse.rostersToday([{status:"PUBLISHED",periodStart:"2026-12-27",periodEnd:"2026-12-27"}],now,DOUALA).length,1);
 assert.equal(nurse.shiftsToday([{startsAt:"2026-12-27T22:00:00Z",endsAt:"2026-12-28T06:00:00Z"},{startsAt:"2026-12-27T23:30:00Z",endsAt:"2026-12-28T06:00:00Z"}],now,DOUALA).later.length,1);
});
test("a blood list that came back full is named among the cut lists of the doctor's orders",()=>{
 assert.deepEqual(doc.fullLists({blood:200,medication:1}),["blood"]);assert.deepEqual(doc.fullLists({blood:199}),[]);
 assert.match(web("components/dashboards/doctor/OrdersPage.tsx"),/blood:bloodReqs\.data\?\.length\?\?null/);
});
test("the laboratory home gives one late figure and no other number under a card of today",()=>{
 const home=web("components/dashboards/diagnostics/DiagnosticsDashboard.tsx");
 assert.match(home,/"demandes en retard"/);assert.match(home,/"orders past time"/);assert.match(home,/if\(dayLate===null&&late\.length\)/);assert.match(home,/en retard sur la paillasse/);
 assert.match(home,/figure\("samplesReceived",null\)/);assert.match(home,/figure\("resultsVerified",null\)/);assert.match(home,/w\("Since the request","Depuis la demande"\)/);
 assert.doesNotMatch(home,/Expiring within 30 days/);
});
