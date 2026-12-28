// Imaging repairs of the launch test of 28 December 2026 (I1, I3, I4, I5, I6, D16). The question reader is run; the screens and the service are read as
// text. Needs no database, browser or running service.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DESCRIBES_PROTOCOL,asksPregnancy,protocolQuestions} from "../apps/web/lib/imaging/screening.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replaceAll("\r\n","\n");
const bench=read("apps/web/components/imaging/ImagingWorkbench.tsx"),css=read("apps/web/components/imaging/imaging.module.css");

test("D16: the name of a protocol and the source of its wording are never asked as questions",()=>{
 const codes=c=>protocolQuestions(c,"en").map(q=>q.code);
 // The shape that showed two required boxes: a protocol saved without its list of questions.
 assert.deepEqual(codes({title:"X-ray screening",source:"Standard default, to be confirmed by the hospital"}),[]);
 assert.deepEqual(codes({title:"X-ray screening",source:"s",PREGNANCY:"Could the patient be pregnant?",METAL:{en:"Any metal?",fr:"Du métal ?"}}),["PREGNANCY","METAL"]);
 // The real questions stay, pregnancy first of all.
 const q=protocolQuestions({title:"X-ray screening",source:"s",questions:[{code:"PREGNANCY",en:"Could the patient be pregnant?",fr:"La patiente pourrait-elle être enceinte ?"},"CONTRAST_ALLERGY"]},"fr");
 assert.deepEqual(q.map(x=>x.code),["PREGNANCY","CONTRAST_ALLERGY"]);assert.equal(q[0].label,"La patiente pourrait-elle être enceinte ?");assert.ok(asksPregnancy(q[0]));
 assert.deepEqual([...DESCRIBES_PROTOCOL],["title","source"]);
});
test("D16: the imaging service asks for the same answers as the form, and the contract says so",()=>{
 const java=read("services/clinical-core/src/main/java/org/medicuria/imaging/ImagingJdbc.java");
 assert.match(java,/DESCRIBES_PROTOCOL=Set\.of\("title","source"\)/);
 assert.match(java,/for\(Object k:m\.keySet\(\)\)if\(!DESCRIBES_PROTOCOL\.contains\(String\.valueOf\(k\)\)\)out\.add\(String\.valueOf\(k\)\);/);
 // Every real question still needs an answer, and pregnancy still needs its reason.
 assert.match(java,/for\(String q:screeningQuestionCodes\(protocol\.get\("content"\)\)\)\{\n\s*Object answer=in\.screeningAnswers\(\)\.get\(q\);\n\s*if\(!\(answer instanceof String t\)\|\|t\.isBlank\(\)\)throw new ImagingRefusal\("screening_incomplete"\);/);
 assert.match(java,/throw new ImagingRefusal\("screening_reason_required"\)/);
 const answers=JSON.stringify(JSON.parse(read("contracts/openapi/medicuria-m12-imaging-v1.json")));
 assert.match(answers,/"screeningAnswers":\{"type":"object","description":"[^"]*except title and source/);
 // The printed sheet already read the content this way.
 assert.match(read("apps/web/lib/print-lists/imaging.ts"),/filter\(\(\[k\]\)=>!\["title","source","questions"\]\.includes\(k\)\)/);
});
test("I1: opening a request never throws away the list that is being read",()=>{
 const reader=bench.match(/const readCurrent=useCallback\(.*\n/)[0];
 assert.match(reader,/const generation=listEpoch\.current,/);assert.match(reader,/generation===listEpoch\.current&&reads\.current\[route\]===ticket/);
 assert.ok(!reader.includes("scopeEpoch"),"a list read does not depend on the request opened in front of it");
 // Another person, another screen or leaving the page still drops a list on its way.
 assert.match(bench,/const clearPrivate=useCallback\(\(\)=>\{scopeEpoch\.current\+\+;listEpoch\.current\+\+;/);
 assert.match(bench,/live\.current=false;scopeEpoch\.current\+\+;listEpoch\.current\+\+;/);
 assert.equal(bench.match(/listEpoch\.current\+\+/g).length,2,"opening a request does not count as a new list");
});
test("I3: the patient band stays at the top of the panel, not 64px down over the boxes",()=>{
 assert.match(bench,/const banner=\([^\n]*=><div className=\{styles\.band\}><PatientBanner [^\n]*\/><\/div>;/);
 assert.equal(bench.match(/<PatientBanner /g).length,1,"every imaging form takes its band from the one helper");
 assert.match(css,/\.band\{display:contents;--nav-top:0px\}/);
 assert.match(read("apps/web/components/dashboards/kit/kit.module.css"),/\.patientBanner\{position:sticky;top:var\(--nav-top,64px\)/,"the shared band reads --nav-top");
});
test("I4: a report signed and sent is shown as it was sent, not as an empty editor",()=>{
 assert.match(bench,/const sentReport=screen==="M12-S06"&&!open1&&detail\?\[\.\.\.detail\.reports\]\.sort\(\(x,y\)=>y\.versionNo-x\.versionNo\)\[0\]\?\.status==="SUBMITTED":false;/);
 assert.match(bench,/\{sheet\(sentReport&&!reportNotOffered&&detail&&<>[^\n]*\n[^\n]*data-report-sent=""[^\n]*Signé et envoyé pour vérification[^\n]*Signed and sent for verification[^\n]*\{reportsList\}\{nextSteps\}<\/>,closeDetail,detail\)\}/);
 assert.match(bench,/\{sheet\(screen==="M12-S06"&&!reportNotOffered&&!sentReport&&detail&&<>[^\n]*<form className="cx-form" noValidate onSubmit=\{submit\(submitDraft\)\}>/);
});
test("I5: no dead tick box on the report and on the verification",()=>{
 assert.ok(!bench.includes("leave unticked to keep a draft"));assert.ok(!bench.includes("I have reviewed the images and the report"));
 assert.match(bench,/<DrawnActions primary=\{t\.sign\}/);assert.match(bench,/<DrawnActions primary=\{t\.verify\}/);
});
test("I6: a plain X-ray is asked its dose-area product, not a CT dose or a fluoroscopy time",()=>{
 assert.match(bench,/const plainXray=\["DX","CR","MG"\]\.includes\(acquiredModality\);/);
 for(const id of ["im-ctdi","im-dlp","im-fl"])assert.match(bench,new RegExp("\\{!plainXray&&<Field [^\\n]*id=\""+id+"\"[^\\n]*</Field>\\}"),id);
 assert.match(bench,/\n     <Field label=\{t\.dap\}[^\n]*id="im-dap"/,"the dose-area product stays for every examination with radiation");
});
