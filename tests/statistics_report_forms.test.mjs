// Hospital statistician, report side: official report forms (templates), the form a signed report keeps, the DHIS2 file, facility identity,
// the partial-data notes of the monthly activity report, reading a large report in pages, recording a printout once, and the proxy routes.
// Contract: docs/statistics/REPORT_SUBMISSION_CONTRACT.md.
// Run: node --test tests/statistics_report_forms.test.mjs   (Node 22.18+ strips TypeScript types natively)
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";

const root=join(dirname(fileURLToPath(import.meta.url)),"..");
const web=join(root,"apps/web");
const imp=p=>import(pathToFileURL(join(web,p)).href);
const read=p=>readFileSync(join(web,p),"utf8");
const forms=await imp("lib/statistics/report-forms.mjs");
const rma=await imp("lib/statistics/rma.mjs");
const words=await imp("components/statistics/i18n-reports.ts");
const policy=await imp("lib/analytics/proxy-policy.ts");
const draft=JSON.parse(read("lib/statistics/rma-template.draft.json"));
const id=n=>`3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a${String(n).padStart(2,"0")}`;

/** A small valid layout, as a hospital would upload it. */
function layout(change){
 const t={key:"rma-two",version:"2026.1",title:{en:"Monthly activity report",fr:"Rapport mensuel d'activités"},official:true,
  facilityFields:[{id:"facility_name",label:{en:"Health facility",fr:"Formation sanitaire"}}],
  sections:[{id:"inp",title:{en:"Inpatient",fr:"Hospitalisation"},rows:[
   {id:"adm",label:{en:"Admissions",fr:"Admissions"},source:{area:"inpatient",indicator:"inpatient.admissions"},dhis2:{dataElement:"deAdmissn01"}},
   {id:"deaths",label:{en:"Deaths",fr:"Décès"},source:{area:"inpatient",indicator:"inpatient.deaths"}}]}],
  signatures:[{role:{en:"Statistician",fr:"Statisticien"}}]};
 if(change)change(t);
 return t;
}
/** A version of the form as the service lists it; `from` is the month of its activation, none when it was never activated. */
const version=(n,from,extra={})=>({id:id(n),reportType:"RMA_MONTHLY",formName:"RMA 2",revision:"rev-"+n,templateKey:"rma-two",layout:layout(),createdAt:`2026-0${n}-01T08:00:00Z`,
 activations:from?[{id:id(50+n),effectiveFrom:from,activatedAt:`2026-0${n}-02T08:00:00Z`}]:[],...extra});

// ---------- template validation ----------
test("a layout file is checked before it is sent: empty, too large, not JSON and wrong shape each say exactly what is wrong",()=>{
 const good=forms.readLayout(JSON.stringify(layout()));
 assert.equal(good.ok,true);
 assert.equal(good.layout.key,"rma-two");
 assert.deepEqual(forms.readLayout("   ").problems.map(p=>p.code),["empty"]);
 assert.deepEqual(forms.readLayout("{not json").problems.map(p=>p.code),["not_json"]);
 assert.deepEqual(forms.readLayout("[1,2]").problems.map(p=>p.code),["shape"]);
 const big=forms.readLayout(JSON.stringify({...layout(),padding:"x".repeat(forms.MAX_LAYOUT_BYTES)}));
 assert.deepEqual(big.problems.map(p=>p.code),["too_large"]);
 // The size is counted in bytes as sent, not in characters.
 assert.equal(forms.readLayout(JSON.stringify({pad:"é".repeat(forms.MAX_LAYOUT_BYTES/2)})).problems[0].code,"too_large");
 const bad=forms.readLayout(JSON.stringify(layout(t=>{t.sections[0].rows[1].id="adm";t.sections[0].title.fr="";t.sections[0].rows[0].source={area:"patients",indicator:"patients.names"};})));
 assert.equal(bad.ok,false);
 assert.ok(bad.problems.every(p=>p.code==="shape"));
 assert.deepEqual(bad.problems.map(p=>p.at),["sections[0]","sections[0].rows[0]","sections[0].rows[1]"]);
 assert.match(bad.problems[2].message,/duplicate row id adm/);
 // Nothing is uploaded from a file with a problem.
 assert.equal(bad.layout,undefined);
 // The rules of the service: no unknown top-level key, DHIS2 identifiers of 11 characters, one cell per DHIS2 element.
 assert.match(forms.readLayout(JSON.stringify({...layout(),extra:1})).problems[0].message,/not allowed at the top level/);
 assert.match(forms.readLayout(JSON.stringify(layout(t=>{t.sections[0].rows[0].dhis2={dataElement:"short"};}))).problems[0].message,/DHIS2 identifier/);
 assert.match(forms.readLayout(JSON.stringify(layout(t=>{t.sections[0].rows[1].dhis2={dataElement:"deAdmissn01"};}))).problems[0].message,/same DHIS2 element/);
});

test("every problem of a layout is said in English and in French, with the place it is at",()=>{
 const all=[t=>{delete t.official;},t=>{t.sections=[];},t=>{t.signatures=[];},t=>{t.title={en:"x"};},t=>{t.key="Bad Key";},t=>{t.version="";},t=>{t.facilityFields=null;},
  t=>{t.sections[0].rows[0].source={area:"inpatient",indicator:"outpatient.x"};},t=>{t.sections[0].rows[0].source={area:"inpatient",indicator:"inpatient.x",breakdown:{patient:"1"}};},
  t=>{t.sections[0].rows[0].columns=[];},t=>{t.sections[0].rows=[];},t=>{t.official=false;},t=>{t.sections[0].rows[0].label={en:"x",fr:""};},t=>{t.sections.push(structuredClone(t.sections[0]));},
  t=>{t.extra=true;},t=>{t.sections[0].rows[0].dhis2={dataElement:"x"};},t=>{t.sections[0].rows[0].dhis2={dataElement:"deAdmissn01",other:"y"};}];
 for(const change of all){
  const r=forms.readLayout(JSON.stringify(layout(change)));
  assert.equal(r.ok,false);
  for(const p of r.problems){
   const en=forms.problemWords(p,"en"),fr=forms.problemWords(p,"fr");
   assert.ok(en.length>0&&fr.length>0);
   assert.notEqual(fr,en,`no French for: ${en}`);
   if(p.at)assert.ok(en.startsWith(p.at)&&fr.startsWith(p.at));
  }
 }
 assert.match(forms.problemWords({code:"too_large",bytes:600000},"en"),/too large: 586 KB.*512 KB/);
 assert.match(forms.problemWords({code:"not_json",message:""},"fr"),/JSON/);
 assert.match(forms.problemWords({code:"empty"},"fr"),/vide/);
});

test("the draft layout shipped with the software passes the same check as an uploaded file",()=>{
 assert.equal(forms.readLayout(JSON.stringify(draft)).ok,true);
 assert.equal(draft.official,false,"the draft says it is not the official form");
});

test("a layout is counted in cells, and in cells that have a DHIS2 element",()=>{
 assert.deepEqual(forms.layoutCells(layout()),{sections:1,rows:2,cells:2,mapped:1});
 const columns=layout(t=>{delete t.sections[0].rows[0].dhis2;t.sections[0].rows[0].columns=[{id:"f",label:{en:"F",fr:"F"},breakdown:{sex:"female"},dhis2:{dataElement:"deAdmissn01",categoryOptionCombo:"cocFemale01"}},
  {id:"m",label:{en:"M",fr:"M"},breakdown:{sex:"male"}}];});
 assert.deepEqual(forms.layoutCells(columns),{sections:1,rows:2,cells:3,mapped:1});
});

// ---------- active-template selection ----------
test("the form in force for a month is the one activated from the latest month on or before it",()=>{
 const list=[version(1,"2026-01"),version(2,"2026-06"),version(3,null),version(4,"2027-01")];
 assert.equal(forms.activeVersion(list,"RMA_MONTHLY","2026-03-01").id,id(1));
 assert.equal(forms.activeVersion(list,"RMA_MONTHLY","2026-06-01").id,id(2));
 assert.equal(forms.activeVersion(list,"RMA_MONTHLY","2026-12").id,id(2));
 assert.equal(forms.activeVersion(list,"RMA_MONTHLY","2027-01-01").id,id(4));
 // Before the first activation, for another report type, or with nothing activated: none, so the draft layout is used and labelled.
 assert.equal(forms.activeVersion(list,"RMA_MONTHLY","2025-12-01"),null);
 assert.equal(forms.activeVersion(list,"MAPE_WEEKLY","2026-12-01"),null);
 assert.equal(forms.activeVersion([version(3,null)],"RMA_MONTHLY","2026-12-01"),null);
 assert.equal(forms.activeVersion(null,"RMA_MONTHLY","2026-12-01"),null);
 assert.equal(forms.activeVersion(list,"RMA_MONTHLY","not a date"),null);
 // Two activations for the same month: the one recorded last wins.
 const twice=[version(5,"2026-06",{activations:[{id:id(70),effectiveFrom:"2026-06",activatedAt:"2026-05-25T10:00:00Z"}]}),
  version(6,"2026-06",{activations:[{id:id(71),effectiveFrom:"2026-06",activatedAt:"2026-05-20T10:00:00Z"}]})];
 assert.equal(forms.activeVersion(twice,"RMA_MONTHLY","2026-07-01").id,id(5));
 // A version activated again later is in force from its latest activation too.
 const again=[version(1,"2026-01"),version(2,"2026-03"),version(7,null,{activations:[]})];
 again[0].activations.push({id:id(72),effectiveFrom:"2026-05",activatedAt:"2026-04-28T10:00:00Z"});
 assert.equal(forms.activeVersion(again,"RMA_MONTHLY","2026-04-01").id,id(2));
 assert.equal(forms.activeVersion(again,"RMA_MONTHLY","2026-05-01").id,id(1));
});

test("each version says in words where it stands, and a status that is not known is not shown as in force",()=>{
 for(const s of ["DRAFT","SCHEDULED","ACTIVE","SUPERSEDED"]){
  assert.equal(forms.stateWords(s),"form.state."+s);
  for(const lang of ["en","fr"])assert.ok(words.rt(lang,forms.stateWords(s)).length>3,s);
 }
 assert.equal(forms.stateWords("SOMETHING"),"form.state.UNKNOWN");
 assert.doesNotMatch(words.rt("en","form.state.UNKNOWN"),/in force/i);
});

test("the answer of the service is read as a list whatever its wrapping, and a version without a usable layout is not offered",()=>{
 assert.equal(forms.versionList({items:[version(1,null)],total:1}).length,1);
 assert.equal(forms.versionList([version(1,null),version(2,null)]).length,2);
 assert.deepEqual(forms.versionList({error:"x"}),[]);
 assert.deepEqual(forms.versionList(null),[]);
 assert.deepEqual(forms.versionList([{reportType:"RMA_MONTHLY"}]),[],"a version without an id");
 assert.equal(forms.usableLayout(version(1,null)).key,"rma-two");
 assert.equal(forms.usableLayout({...version(1,null),layout:{sections:[]}}),null);
 assert.equal(forms.usableLayout({...version(1,null),layout:undefined}),null);
 assert.equal(forms.usableLayout({...version(1,null),layout:JSON.stringify(layout())}).key,"rma-two");
});

// ---------- a signed report keeps its template ----------
test("a report is laid out with the form it was prepared with, whatever was activated since",()=>{
 const old=version(1,"2026-01"),next=version(2,"2026-12",{layout:layout(t=>{t.version="2027.1";t.sections[0].title.en="Admissions and exits";})});
 const signed={id:id(90),reportType:"RMA_MONTHLY",periodStart:"2026-12-01",periodEnd:"2026-12-31",status:"APPROVED",templateId:id(1),templateKey:"rma-two",templateVersion:"rev-1",
  content:{template:{key:"rma-two",version:"rev-1"}}};
 const chosen=forms.reportLayout(signed,[old,next],draft);
 assert.equal(chosen.origin,"assigned");
 assert.equal(chosen.version.id,id(1));
 assert.equal(chosen.layout.sections[0].title.en,"Inpatient");
 // The form in force for that month is the newer one, and it is NOT the one used.
 assert.equal(forms.activeVersion([old,next],"RMA_MONTHLY","2026-12-01").id,id(2));
 assert.equal(forms.reportLayout(signed,[next,old],draft).version.id,id(1));
});

test("a report prepared on the draft layout stays on it, and a form that cannot be found is never replaced by another",()=>{
 const active=version(2,"2026-01");
 const onDraft={reportType:"RMA_MONTHLY",status:"SUBMITTED",templateId:null,templateKey:draft.key,templateVersion:draft.version,content:{template:{key:draft.key,version:draft.version}}};
 const a=forms.reportLayout(onDraft,[active],draft);
 assert.equal(a.origin,"draft");assert.equal(a.layout,draft);
 const lost={reportType:"RMA_MONTHLY",status:"APPROVED",templateId:id(9),templateKey:"rma-two",templateVersion:"rev-9"};
 const b=forms.reportLayout(lost,[active],draft);
 assert.equal(b.origin,"unavailable");assert.equal(b.layout,null);
 // Found, but its layout cannot be drawn: still not replaced.
 assert.equal(forms.reportLayout({...lost,templateId:id(2)},[{...active,layout:{sections:[]}}],draft).origin,"unavailable");
 // A report with no form of its own (the flat table of figures) has no layout.
 assert.deepEqual(forms.reportLayout({reportType:"DAILY_CENSUS",status:"DRAFT",templateKey:"statistics-flat",templateVersion:"1"},[],draft),{origin:"none",layout:null,version:null});
});

test("what is recorded with a new report names the form in force, or the draft layout when none is assigned",()=>{
 assert.deepEqual(forms.templateIdentity(version(2,"2026-01")),{templateId:id(2),templateKey:"rma-two",templateVersion:"rev-2"});
 assert.deepEqual(forms.templateIdentity({...version(2,"2026-01"),templateKey:undefined}),{templateId:id(2),templateKey:"rma-two",templateVersion:"rev-2"});
 const documents=read("components/statistics/documents.ts");
 assert.match(documents,/templateIdentity\(/);
 const view=read("components/statistics/ReportView.tsx");
 assert.match(view,/reportLayout\(x,/);
 assert.match(view,/getTemplate\(/);
 // The stored report never asks which form is in force now in order to draw itself.
 assert.doesNotMatch(view,/activeTemplate\(/);
 const prepare=read("components/statistics/PrepareReport.tsx");
 assert.match(prepare,/activeTemplate\(/);assert.match(prepare,/preparedOn\(/);
 assert.match(prepare,/\.\.\.on\.send/);
});

// ---------- DHIS2 ----------
const sha="a".repeat(64);
const answer=(values)=>({reportId:id(90),reportType:"RMA_MONTHLY",status:"APPROVED",templateId:id(1),payloadSha256:sha,sent:2,
 dataValueSet:{dataSet:"rmaDataSet01",orgUnit:"orgUnit0001",period:"202611",completeDate:"2026-12-05",
  dataValues:values??[{dataElement:"deAdmissn01",categoryOptionCombo:"cocDefault1",value:"1250"},{dataElement:"deDeaths001",value:"0"}]},
 unmapped:[{sectionId:"inp",rowId:"transfers",columnId:"value"},{sectionId:"lab",rowId:"tests",columnId:"female"}],
 omitted:[{sectionId:"inp",rowId:"stay",columnId:"value",dataElement:"deStay00001",reason:"MISSING"}]});

test("the DHIS2 file omits missing values: no empty value, no invented zero, and a recorded zero is kept",()=>{
 const file=JSON.parse(forms.dhis2FileText(answer()));
 assert.deepEqual(file,answer().dataValueSet,"the file is the data value set exactly as the service built it");
 assert.deepEqual(file.dataValues.map(v=>v.value),["1250","0"]);
 // The lists of what was left out are for the screen; they are not part of the file DHIS2 reads.
 assert.equal(file.unmapped,undefined);assert.equal(file.omitted,undefined);assert.equal(file.payloadSha256,undefined);
 // A set that holds a value without a figure is refused whole: it is never written, and never written with a zero.
 for(const bad of [{dataElement:"deStay00001",value:null},{dataElement:"deStay00001",value:""},{dataElement:"deStay00001",value:"  "},{dataElement:"deStay00001"},{value:"4"}])
  assert.throws(()=>forms.dhis2FileText(answer([{dataElement:"deAdmissn01",value:"1"},bad])),JSON.stringify(bad));
 assert.throws(()=>forms.dhis2FileText({error:"dhis2_org_unit_missing"}));
});

test("before sending, the counts are the values that will go, the cells with no DHIS2 element and the cells left out",()=>{
 assert.deepEqual(forms.dhis2Summary(answer()),{period:"202611",orgUnit:"orgUnit0001",dataSet:"rmaDataSet01",values:2,unmapped:2,omitted:1,payloadSha256:sha});
 // An answer that is not a whole data value set gives nothing to send.
 assert.equal(forms.dhis2Summary({error:"x"}),null);
 assert.equal(forms.dhis2Summary(null),null);
 assert.equal(forms.dhis2Summary({...answer(),dataValueSet:{...answer().dataValueSet,orgUnit:""}}),null);
 assert.equal(forms.dhis2Summary({...answer(),payloadSha256:"x"}),null);
 assert.equal(forms.dhis2Summary(answer([])).values,0);
 // A cell left out reads by its place on the form.
 const doc=rma.buildRma(layout(),{},"en");
 assert.equal(forms.cellWords(doc,{sectionId:"inp",rowId:"adm",columnId:"value"}),"Inpatient · Admissions");
 assert.equal(forms.cellWords(doc,{sectionId:"x",rowId:"stay"}),"stay");
});

test("a transmission is said in words that follow the status the service gives, and never 'sent' for anything else",()=>{
 for(const s of ["QUEUED","SENT","ACCEPTED","REJECTED","FAILED","SOMETHING_NEW",null,"PENDING"]){
  const key=forms.transmissionWords(s);
  for(const lang of ["en","fr"])assert.ok(words.rt(lang,key).length>3,String(s));
  if(s!=="SENT"){
   assert.doesNotMatch(words.rt("en",key),/\bsent\b/i,`${s}: ${words.rt("en",key)}`);
   assert.doesNotMatch(words.rt("fr",key),/\b(envoyée?s?|transmise?s?)\b/i,`${s}: ${words.rt("fr",key)}`);
  }
 }
 assert.equal(forms.transmissionWords("SOMETHING_NEW"),"dhis.status.UNKNOWN");
 assert.match(words.rt("en","dhis.status.SENT"),/sent/i);
 // What can be recorded next: accepted, refused and failed are final.
 assert.deepEqual(forms.nextOutcomes("QUEUED"),["SENT","ACCEPTED","REJECTED","FAILED"]);
 assert.deepEqual(forms.nextOutcomes("SENT"),["ACCEPTED","REJECTED","FAILED"]);
 for(const s of ["ACCEPTED","REJECTED","FAILED","X"])assert.deepEqual(forms.nextOutcomes(s),[]);
 const view=read("components/statistics/ReportDhis2.tsx");
 assert.match(view,/await ask\(/);
 assert.match(view,/dhis2Summary\(/);
 assert.match(view,/recordedDhis2File\(/);
 assert.match(view,/MANUAL_UPLOAD/);
 // The confirmation names the period, the organisation unit and the number of values.
 assert.match(words.rt("en","dhis.sendConfirm",{period:"202611",orgUnit:"orgUnit0001",values:2}),/202611.*orgUnit0001.*\b2\b/s);
 assert.match(words.rt("fr","dhis.sendConfirm",{period:"202611",orgUnit:"orgUnit0001",values:2}),/202611.*orgUnit0001.*\b2\b/s);
});

// ---------- print recorded once ----------
test("a printout is recorded once: the Print button records it, and the print event that follows does not record it again",()=>{
 const gate=forms.printGate();
 let records=0;
 const beforePrint=()=>{if(gate.mustRecord())records+=1;};
 // Ctrl+P or the browser menu: nothing recorded it, so the event does.
 beforePrint();gate.printed();
 assert.equal(records,1);
 // The Print button: recorded by the button, then the browser raises the event.
 records+=1;gate.recorded();
 beforePrint();gate.printed();
 assert.equal(records,2);
 // The next print from the browser menu is a new printout.
 beforePrint();gate.printed();
 assert.equal(records,3);
 // A button print whose event never came does not hide the next printout.
 gate.recorded();gate.printed();
 beforePrint();
 assert.equal(records,4);
 // Some browsers raise the event twice for one print window: it is one printout.
 beforePrint();
 assert.equal(records,4);
 gate.printed();beforePrint();
 assert.equal(records,5);
});

test("the print preview listens for the browser's own print and records before the button prints",()=>{
 const print=read("components/statistics/StatPrint.tsx");
 assert.match(print,/addEventListener\("beforeprint",/);assert.match(print,/removeEventListener\("beforeprint",/);
 assert.match(print,/addEventListener\("afterprint",/);
 assert.match(print,/gate\.current\.mustRecord\(\)/);
 assert.match(print,/gate\.current\.recorded\(\)/);
 assert.equal((print.match(/recordAll\("PRINT",/g)??[]).length,2,"the button and the print event, nothing else");
 // The button records first, then opens the print window.
 const button=print.slice(print.indexOf("const print=async"));
 assert.ok(button.indexOf("printWithRelease(")>0&&button.indexOf('recordAll("PRINT"')<button.indexOf("printWithRelease("));
});

// ---------- partial data ----------
test("a cell of the monthly activity report says when its figure is partial or comes from a paper register",()=>{
 const template=layout();
 const inpatient={area:"inpatient",from:"2026-11-01",to:"2026-11-30",zone:"UTC",cutoff:"2026-12-01T00:00:00Z",
  indicators:[{key:"inpatient.admissions",en:"Admissions",fr:"Admissions",unit:"COUNT",counts:"EVENTS"},{key:"inpatient.deaths",en:"Deaths",fr:"Décès",unit:"COUNT",counts:"PEOPLE"}],
  rows:[{indicator:"inpatient.admissions",breakdown:{},value:"40",numerator:null,denominator:null,status:"OBSERVED",partial:true,notSubmitted:2},
   {indicator:"inpatient.deaths",breakdown:{},value:"1",numerator:null,denominator:null,status:"OBSERVED",source:"PAPER_REGISTER",reviewed:true}],notCaptured:[],quality:[]};
 const out=rma.buildRma(template,{inpatient},"en");
 assert.deepEqual(out.sections[0].rows.map(r=>r.cells[0].note),["PARTIAL_WARDS:2","PAPER_REGISTER"]);
 assert.deepEqual(forms.rmaNotes(out),[{mark:"a",note:"PARTIAL_WARDS:2"},{mark:"b",note:"PAPER_REGISTER"}]);
 // The note does not change the digest: it is the same figures.
 const plain=structuredClone(inpatient);delete plain.rows[0].partial;delete plain.rows[0].notSubmitted;delete plain.rows[1].source;delete plain.rows[1].reviewed;
 const bare=rma.buildRma(template,{inpatient:plain},"en");
 assert.equal(bare.digest,out.digest);
 assert.deepEqual(bare.sections[0].rows.map(r=>r.cells[0].note),["",""]);
 assert.deepEqual(forms.rmaNotes(bare),[]);
});

test("the note of a stored row comes back when the stored report is laid out again, and the legend is printed",()=>{
 assert.deepEqual(forms.noteFields("PARTIAL_WARDS:3"),{partial:true,notSubmitted:3});
 assert.deepEqual(forms.noteFields("PARTIAL_WARDS"),{partial:true});
 assert.deepEqual(forms.noteFields("PAPER_REGISTER"),{source:"PAPER_REGISTER",reviewed:true});
 assert.deepEqual(forms.noteFields("PAPER_REGISTER_UNREVIEWED"),{source:"PAPER_REGISTER",reviewed:false});
 assert.deepEqual(forms.noteFields(""),{});
 assert.deepEqual(forms.noteFields("NO_SOURCE_FIELD"),{});
 assert.match(read("components/statistics/documents.ts"),/\.\.\.noteFields\(r\.note\)/);
 const print=read("components/statistics/StatPrint.tsx");
 assert.match(print,/rmaNotes\(rma\)/);assert.match(print,/noteLabel\(n\.note,lang\)/);
 assert.match(print,/"note\.legend"/);
});

// ---------- facility identity and signatures ----------
test("facility identity and signatory titles are read from the settings, and an unset one stays unset",()=>{
 const view={settings:[{key:"stat_facility_code",value:" HF-0042 "},{key:"stat_district",value:"Example district"},{key:"stat_region",value:""},
  {key:"stat_preparer_title",value:"Statistician"},{key:"stat_census_method",value:"MIDNIGHT"},{key:"stat_paper_register_wards",value:["MED"]},{key:"stat_approver_title",value:42}]};
 const identity=forms.settingsIdentity(view);
 assert.equal(identity.facilityCode,"HF-0042");assert.equal(identity.district,"Example district");
 assert.equal(identity.region,null);assert.equal(identity.approverTitle,null);assert.equal(identity.facilityNameOnReports,null);
 assert.equal(identity.preparerTitle,"Statistician");assert.equal(identity.censusMethod,"MIDNIGHT");
 assert.equal(Object.keys(identity).length,11);
 assert.deepEqual(Object.keys(forms.IDENTITY_SETTINGS).sort(),["stat_approver_title","stat_census_method","stat_dhis2_dataset_rma","stat_dhis2_org_unit","stat_district",
  "stat_facility_code","stat_facility_name_on_reports","stat_preparer_title","stat_region","stat_submitter_title","stat_surveillance_focal_person"]);
 assert.deepEqual(Object.values(forms.settingsIdentity(null)).filter(v=>v!==null),[]);
 // The identity written at the signature is kept as it was; a report signed before it was kept has none.
 assert.equal(forms.signedIdentity(null),null);
 const signed=forms.signedIdentity({facilityCode:"HF-1",district:"",region:null,snapshotAt:"2026-11-07T06:00:00Z"});
 assert.equal(signed.facilityCode,"HF-1");assert.equal(signed.district,null);assert.equal(signed.region,null);
});

test("the printed report carries who prepared, approved and submitted it, with the title of each from the settings",()=>{
 const print=read("components/statistics/StatPrint.tsx"),view=read("components/statistics/ReportView.tsx");
 for(const k of ["sign.prepared","sign.approved","sign.submitted"])assert.ok(print.includes(`"${k}"`),k);
 for(const k of ["preparerTitle","approverTitle","submitterTitle"])assert.ok(view.includes(k),k);
 for(const k of ["preparedBy","approvedBy","approvedAt","submittedBy","submittedAt"])assert.ok(view.includes(k),k);
 assert.match(view,/signedIdentity\(x\?\.identity\)/);
 for(const k of ["facilityCode","district","region","facilityNameOnReports"])assert.ok(print.includes("identity?."+k),k);
 assert.equal(words.rt("en","facil.notConfigured"),"not configured");
 assert.equal(words.rt("fr","facil.notConfigured"),"non configuré");
});

// ---------- large reports ----------
test("a large report is read in pages until every row is there, and never shown in part",async()=>{
 assert.deepEqual(forms.pagesToRead(1200,500,500),[{offset:500,limit:500},{offset:1000,limit:500}]);
 assert.deepEqual(forms.pagesToRead(500,500,500),[]);
 assert.deepEqual(forms.pagesToRead(3,0,2),[{offset:0,limit:2},{offset:2,limit:2}]);
 assert.deepEqual(forms.pagesToRead(undefined,10,500),[]);
 const all=Array.from({length:1200},(_,i)=>({indicatorKey:"k"+i}));
 const calls=[];
 const page=async(offset,limit)=>{calls.push(offset);return {ok:true,data:{rows:all.slice(offset,offset+limit),totalRows:1200}};};
 const whole=await forms.readAllRows(all.slice(0,500),1200,page,500);
 assert.equal(whole.ok,true);assert.equal(whole.rows.length,1200);assert.deepEqual(calls.sort((a,b)=>a-b),[500,1000]);
 assert.equal(whole.rows[1199].indicatorKey,"k1199");
 // A page that fails, or comes back short, gives no rows at all.
 const failing=await forms.readAllRows(all.slice(0,500),1200,async o=>o===1000?{ok:false,kind:"unavailable",status:0,code:"x",details:[]}:page(o,500),500);
 assert.equal(failing.ok,false);assert.equal(failing.rows,undefined);assert.equal(failing.failure.code,"x");
 const short=await forms.readAllRows(all.slice(0,500),1200,async()=>({ok:true,data:{rows:[],totalRows:1200}}),500);
 assert.equal(short.ok,false);
 // A report that fits in one page is not read again.
 let again=0;
 const small=await forms.readAllRows(all.slice(0,3),3,async()=>{again+=1;return {ok:true,data:{rows:[]}};},500);
 assert.equal(small.rows.length,3);assert.equal(again,0);
 const client=read("lib/statistics/reports.ts");
 assert.match(client,/readAllRows\(/);assert.match(client,/withContent:false/);
 for(const f of ["ReportView.tsx"])assert.match(read("components/statistics/"+f),/getReportWhole\(/);
 assert.doesNotMatch(read("components/statistics/StatArchive.tsx"),/\bgetReport\(/,"the archive reads only the record, not the figures");
});

// ---------- the proxy ----------
test("the analytics proxy forwards the new routes in their exact shapes and nothing more",()=>{
 const U=id(1),V=id(2);
 for(const p of ["stat-templates",`stat-templates/${U}`,"stat-templates/active",`stat-reports/${U}/content`,`stat-reports/${U}/dhis2`,`stat-reports/${U}/transmissions`])
  assert.equal(policy.isAllowed("GET",p),true,p);
 for(const p of ["stat-templates",`stat-templates/${U}/activation`,`stat-reports/${U}/transmission`,`stat-reports/${U}/transmission/${V}/outcome`])
  assert.equal(policy.isAllowed("POST",p),true,p);
 for(const p of [`stat-templates/${U}/activation`,"stat-templates/inactive",`stat-templates/${U}/layout`,`stat-reports/${U}/transmission`,`stat-reports/${U}/transmission/${V}/outcome`,
  `stat-reports/${U}/transmissions/${V}`,"stat-templates/x"])assert.equal(policy.isAllowed("GET",p),false,p);
 for(const p of [`stat-templates/${U}`,"stat-templates/active",`stat-templates/x/activation`,`stat-reports/${U}/dhis2`,`stat-reports/${U}/transmissions`,
  `stat-reports/${U}/transmission/x/outcome`,`stat-reports/${U}/transmission/${V}`,`stat-reports/${U}/transmission/${V}/outcome/x`])assert.equal(policy.isAllowed("POST",p),false,p);
 assert.equal(policy.isAllowed("DELETE",`stat-templates/${U}`),false);
 // Five segments at most, and still nothing that climbs or is encoded.
 assert.equal(policy.isSafeSegments(["stat-reports",U,"transmission",V,"outcome"]),true);
 assert.equal(policy.isSafeSegments(["a","b","c","d","e","f"]),false);
 assert.equal(policy.isSafeSegments(["stat-reports","..","x"]),false);
 assert.equal(policy.isSafeSegments(["stat-reports","a%2fb"]),false);
 assert.ok(policy.safeQuery(new URLSearchParams("reportType=RMA_MONTHLY&period=2026-10-01")));
 assert.ok(policy.safeQuery(new URLSearchParams("offset=500&limit=500&withContent=false")));
 assert.equal(policy.safeQuery(new URLSearchParams("reportType="+"x".repeat(81))),null);
 assert.equal(policy.safeQuery(new URLSearchParams("layout=x")),null);
 // A layout is larger than other bodies, smaller than a report snapshot.
 assert.equal(policy.requestBodyLimit("POST","stat-templates"),640*1024);
 assert.equal(policy.requestBodyLimit("POST",`stat-templates/${U}/activation`),32*1024);
 assert.equal(policy.requestBodyLimit("POST",`stat-reports/${U}/transmission`),32*1024);
 assert.equal(policy.requestBodyLimit("POST","stat-reports"),2*1024*1024);
});

// ---------- words, addresses, rules ----------
test("the new words exist in English and French with the same keys and placeholders, and stay out of the shared dictionary",()=>{
 const en=Object.keys(words.dictionaries.en).sort(),fr=Object.keys(words.dictionaries.fr).sort();
 assert.deepEqual(fr,en);
 const holes=s=>(s.match(/\{\w+\}/g)??[]).sort().join();
 for(const k of en){
  assert.ok(words.dictionaries.en[k].trim()&&words.dictionaries.fr[k].trim(),`empty ${k}`);
  assert.equal(holes(words.dictionaries.fr[k]),holes(words.dictionaries.en[k]),`placeholders of ${k}`);
  assert.doesNotMatch(k,/^(title|intro|common|state|err|period|fig|nc|doc|out|print|book|dash|head|due|areas|att|paper|prep|rep|arch|rec)\./,k);
 }
 // No system words and no internal codes in what staff read.
 for(const text of [...Object.values(words.dictionaries.en),...Object.values(words.dictionaries.fr)])
  assert.doesNotMatch(text,/\b(payload|proxy|server|serveur|endpoint|dataValueSet|M28|S2\d)\b/,text);
 // Every key is used by a screen, and every key a screen names exists.
 const dir="components/statistics/";
 const src=["StatTemplates.tsx","ReportDhis2.tsx","ReportView.tsx","StatPrint.tsx","PrepareReport.tsx","StatReports.tsx","StatArchive.tsx","documents.ts"].map(f=>read(dir+f)).join("\n")+read("lib/statistics/report-forms.mjs");
 const families=["form.state.","dhis.status.","dhis.channel.","form.outcome."];
 for(const k of en)if(!families.some(f=>k.startsWith(f)))assert.ok(src.includes(`"${k}"`),`key ${k} is not used`);
 for(const m of src.matchAll(/\b(?:r|rt\(lang,)\(?"([a-z]+\.[A-Za-z0-9_.]+)"/g))assert.ok(en.includes(m[1]),`unknown key ${m[1]}`);
 assert.doesNotMatch(read(dir+"i18n.ts"),/"(form|dhis|facil|sign)\./,"the shared dictionary is not changed");
});

test("the report forms screen has a readable address, asks before activating and refuses plainly without the permission",()=>{
 const page=read("app/workforce/clinical/[screenId]/page.tsx")+read("app/workforce/clinical/[screenId]/screens.tsx"); // the page chooses a screen; screens.tsx loads it
 assert.match(page,/import \{StatTemplates\} from "\.\.\/\.\.\/\.\.\/\.\.\/components\/statistics\/StatTemplates";|const StatTemplates=nextDynamic\(\(\)=>import\("\.\.\/\.\.\/\.\.\/\.\.\/components\/statistics\/StatTemplates"\)\.then\(m=>m\.StatTemplates\)\);/); // static or lazy import of the same export
 const screen=read("components/statistics/StatTemplates.tsx");
 assert.match(screen,/^"use client";/);
 assert.match(screen,/<StatProvider screen="M28-S27">/);
 assert.match(screen,/await ask\(/);
 assert.match(screen,/readLayout\(/);
 assert.match(screen,/"form\.refused"/);
 assert.match(screen,/type="file"/);assert.match(screen,/accept="application\/json,\.json"/);
 assert.doesNotMatch(screen,/window\.(confirm|alert|prompt)\(/);
 // The layout is checked before anything is sent, and the revision sent is the version written in the layout.
 assert.ok(screen.indexOf("readLayout(")<screen.indexOf("createTemplate("));
 assert.match(screen,/revision:file\.layout\.version/);
 const client=read("lib/statistics/reports.ts");
 for(const route of ['"stat-templates"','"stat-templates/active"','"/activation"','"/dhis2"','"/transmission"','"/transmissions"','"/outcome"','"/content"'])assert.ok(client.includes(route),route);
});
