// Found while walking the imaging pages as the radiographer and the radiologist (25 December 2026): words, side forms and the first step of the day.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {featureStatuses} from "../apps/web/lib/app-shell/module-status.mjs";

const read=f=>readFileSync(new URL("../apps/web/components/"+f,import.meta.url),"utf8").replaceAll("\r\n","\n");
const pages=read("imaging-drawn/ImagingDrawnPages.tsx"),forms=read("imaging-drawn/ImagingDrawnForms.tsx"),extras=read("imaging-drawn/DrawnExtras.tsx");
/** The real rule of the next step, with plain words in place of the icons and the addresses. */
const step=(()=>{
 const from=pages.indexOf("function nextStep("),src=pages.slice(from,pages.indexOf("\n}",from)+2);
 const js=ts.transpileModule(src,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 const icons=["Phone","ShieldHalf","ClipboardCheck","CalendarPlus","DoorOpen","ScanLine","FilePen","Signature","Send"];
 const t=new Proxy({},{get:(_,k)=>k});
 const f=new Function("isHeld","imagingHref",...icons,js+";return nextStep;")(o=>o.arrival==="REVIEW"||o.arrival==="DECLINED",p=>"/"+p,...icons);
 return (o,role,vetting,...rules)=>f({mod:"XR",...o},role,t,"",vetting,...rules)?.label??null;
})();

test("a walk-in patient is the next one of the radiographer: check in, unless a radiologist or the cashier comes first",()=>{
 assert.equal(step({st:"To schedule"},"radiographer",false),"checkIn");
 assert.equal(step({st:"New"},"radiographer",false),"checkIn");
 assert.equal(step({st:"New"},"radiographer",true),null,"the hospital asks a radiologist to accept the order first");
 assert.equal(step({st:"To schedule",paymentHolds:true},"radiographer",false),null,"the cashier comes first");
 assert.equal(step({st:"To schedule",mod:"US"},"radiographer",false),null);
 assert.equal(step({st:"To schedule",mod:"US"},"sonographer",false),"checkIn");
 assert.equal(step({st:"No show"},"radiographer",false),null,"a missed booking is booked again");
 // As before.
 assert.equal(step({st:"Arrived"},"radiographer",false),"recordScan");
 assert.equal(step({st:"To schedule"},"reception",false),"schedule");
 assert.equal(step({st:"New"},"radiologist",false),"vetOrder");
});

test("walk-ins off: the scan room books first, nobody is offered a check-in without a booking",()=>{
 assert.equal(step({st:"To schedule"},"radiographer",false,false),"schedule");
 assert.equal(step({st:"New"},"radiographer",false,false),"schedule");
 assert.equal(step({st:"New"},"radiographer",true,false),null,"the radiologist comes first");
 assert.equal(step({st:"To schedule",mod:"US"},"sonographer",false,false),"schedule");
 assert.equal(step({st:"Scheduled"},"radiographer",false,false),"checkIn");
 assert.match(pages,/o\.st==="New"&&!vettingRequired\)&&imagingWalkIn;/);
});

test("sonographer reports off: no new report is offered to the sonographer, a draft of their own is still finished",()=>{
 const us=(o,on)=>step({mod:"US",...o},"sonographer",false,true,on);
 assert.equal(us({st:"To report"},true),"measureDraft");assert.equal(us({st:"To report"},false),null);
 assert.equal(us({st:"Draft",reportOpen:true,reportByMe:true},false),"finishReport");
 assert.equal(us({st:"Draft",reportOpen:true,reportByMe:false},false),null);
 assert.equal(us({st:"Draft",reportOpen:true,reportByMe:true,returnReason:"INCOMPLETE"},false),null);
 assert.equal(step({mod:"US",st:"To report"},"radiologist",false,true,false),"writeReport");
 assert.match(read("imaging/ImagingWorkbench.tsx"),/!open1&&!rules\.sonographerPreliminaryReports&&!mayVerify/);
});

test("the lot and its expiry date are one cell, never text joined to an element",()=>{
 assert.doesNotMatch(pages,/\w\+\([^()]*\?<small/);
});

test("a form in the side panel starts empty for the next item, and its row button brings it into view",()=>{
 for(const [f,key] of [["MaintenanceUpdateForm","picked.recordId"],["MachineStateForm","picked.machineId"],["RepeatForm","chosen"]])assert.ok(pages.includes(`<${f} key={${key}} `),f);
 assert.equal(pages.match(/<StockMovementForm /g).length,pages.match(/<StockMovementForm key=\{picked\.itemId\} /g).length);
 assert.equal(pages.match(/=useSidePanel\(setSel\)/g).length,4);
 for(const id of ["m.machineId","r.recordId","s.itemId","r.o.id"])assert.ok(pages.includes("()=>choose("+id+")"),id);
 assert.equal(pages.match(/<aside ref=\{side\}/g).length,5);
});

test("states and codes are said in words, in the language of the person",()=>{
 assert.doesNotMatch(forms,/>(OPEN|PLANNED|CLOSED)<\/option>/);
 assert.doesNotMatch(pages,/t\.refused\+picked\.|account\.status\+|b\.stateCode\],search/);
 assert.doesNotMatch(extras,/countBy\([^\n]*=>\w\.(st|pri|screeningState|modalityCode)\)/);
 assert.match(forms,/t\.refused\+\(code\?refusalText\(code,lang\):""\)/);
 assert.match(read("imaging/ImagingWorkbench.tsx"),/uuid\.test\(b\.resourceRef\)\?"":/);
 assert.doesNotMatch(pages+forms,/[kK]ind\.replaceAll\("_"," "\)\}/);
 // The person who scanned is not the doctor who ordered.
 assert.doesNotMatch(pages,/t\.orderedBy,(t\.action|r=>staffName)|countLabel,t\.orderedBy/);
 // The report tab is kept by its place: its word changes with the language.
 assert.match(pages,/\[tabAt,setTabAt\]=useState\(0\),tab=t\.reportTabs\[tabAt\]/);
});

test("closing a work order can bring the machine back, only when closed and only when ticked",()=>{
 assert.match(forms,/const returns=workOrder&&state==="CLOSED"&&back;/);
 assert.match(forms,/\.\.\.\(returns\?\{returnToService:true\}:\{\}\)/);
 assert.match(forms,/\[back,setBack\]=useState\(false\)/);
});

test("a form the service refuses to this job is not offered: machines, badges and new stock items",()=>{
 const as=permissions=>featureStatuses({clinical:{ok:true,permissions}});
 const room=as(["imaging:read","imaging:acquire","imaging:schedule","imaging:audit"]),head=as(["imaging:config-draft","imaging:config-approve"]);
 assert.equal(room["read.imagingDraft"],"role");assert.equal(room["read.imagingApprove"],"role");
 assert.equal(head["read.imagingDraft"],"available");assert.equal(head["read.imagingApprove"],"available");
 assert.match(pages,/mayAdd\?<FormButton primary[^\n]*<MachineForm /);assert.match(pages,/mayChange\?<MachineStateForm /);
 assert.match(pages,/mayEnter&&<FormButton[^\n]*<BadgeForm /);assert.match(pages,/mayAdd&&<FormButton[^\n]*<StockItemForm /);
 // The rights are the ones the service asks for.
 const java=readFileSync(new URL("../services/clinical-core/src/main/java/org/medicuria/imaging/ImagingJdbc.java",import.meta.url),"utf8").replaceAll("\r\n","\n");
 const right=name=>java.slice(java.indexOf("public Result "+name+"(")).match(/need\(a,"([^"]+)"\)/)[1];
 assert.equal(right("createStockItem"),"imaging:config-draft");assert.equal(right("changeMachineState"),"imaging:config-approve");
 assert.equal(right("enterBadge"),"imaging:config-approve");assert.equal(right("sendBadgeForReading"),"imaging:config-approve");
});

test("a hospital without an examination list says so to the doctor, instead of \"Nothing matches\"",()=>{
 assert.match(read("consultation/ConsultationOnePage.tsx"),/Array\.isArray\(exams\)&&!exams\.length\?t\.noExams:t\.noMatch/);
});

test("a repeat is logged for a scan that was done, as the service asks",()=>{
 assert.match(pages,/useImaging\(\["repeats","requests"\]\)/);
 assert.match(pages,/\["ACQUIRED","REPORTED","VERIFIED"\]\.includes\(r\.lifecycleState\)\):null;/);
});

test("the scan form of the consultation leads on for an examination that is not in the hospital's list",()=>{
 assert.match(read("consultation/ConsultationDrawers.tsx"),/!imgExam&&<p[^\n]*<PatientTaskLink screen="M12-S02" patient=\{patient\.patientId\} encounter=\{patient\.encounterId\}>/);
});

test("the receipt of a report is confirmed inside the open report, for the verified version that still waits",()=>{
 const ui=read("imaging/ImagingWorkbench.tsx"),part=n=>{const at=ui.indexOf(" const "+n+"=");assert.ok(at>0,n);return ui.slice(at,ui.indexOf("\n const ",at+9));};
 // The open report is a window in front of the list, so a button on the list's line could never be pressed after the reading.
 assert.doesNotMatch(part("resultRow"),/acknowledge\(/);
 assert.match(part("waitingReceipt"),/screen==="M12-S01"&&r\.status==="VERIFIED"/);
 assert.match(part("reportText"),/waitingReceipt\(r\)/);assert.match(part("reportText"),/acknowledge\(waiting\)/);
});

// The buttons of the imaging pages (27 December 2026): one examination offers its next step, the other steps follow the job's right, nothing is dead.
{
const read=f=>readFileSync(new URL("../apps/web/"+f,import.meta.url),"utf8").replaceAll("\r\n","\n");
const detail=read("components/record-detail/ImagingRequestDetail.tsx"),pages=read("components/imaging-drawn/ImagingDrawnPages.tsx"),kit=read("components/imaging-drawn/ReportKit.tsx"),
 bench=read("components/imaging/ImagingWorkbench.tsx"),extras=read("components/imaging-drawn/DrawnExtras.tsx"),access=read("lib/app-shell/viewer-access.ts"),rights=read("lib/app-shell/module-status.mjs");

test("each step on an examination asks for the right the service asks for",()=>{
 for(const [name,right] of [["Acquire","acquire"],["Schedule","schedule"],["Report","report"],["Viewer","pacs-launch"],["Request","request"],["Cancel","cancel"]]){
  assert.ok(rights.includes(`"read.imaging${name}":["clinical",["imaging:${right}"]]`),name);
  assert.ok(access.includes(`"imaging${name}"`),name);
 }
 assert.equal(typeof featureStatuses,"function");
});

test("the page of one examination offers the next step and never two main buttons",()=>{
 assert.equal((detail.match(/<StepButton primary/g)??[]).length,1);
 assert.doesNotMatch(detail,/button-primary/);
 // The step opens its form with this examination chosen.
 assert.match(detail,/onClick=\{take\}/);assert.match(detail,/const take=\(\)=>carry\(/);
 // The doctor cancels; the scan room reschedules and logs repeats; only the radiologist amends.
 assert.match(detail,/!role&&mayCancel&&!done&&link\("M12-S03",x\.cancel/);
 assert.match(detail,/mayAcquire&&!mayVerify&&done&&<FormButton/);
 assert.match(detail,/mayVerify&&last\?\.status==="VERIFIED"&&link\("M12-S06",x\.amend/);
 assert.match(detail,/step\?\.screen!=="M12-S03"/,"booking is not offered twice");
});

test("the time of a rejected image is not called the time of the order",()=>{
 assert.match(detail,/label:x\.recordedAt,render:v=>when\(v\.recordedAt\)/);assert.match(detail,/recordedAt:"Recorded"/);assert.match(detail,/recordedAt:"Noté le"/);
});
test("the page shows what the service knows of the examination",()=>{
 for(const field of ["requesterId","vettingProtocol","arrivedAt","releasedAt","arrivalScreenings","screeningReview","criticalAlerts","repeatRejects","measurements","performedBy","contrastGiven","ctdiVolMgy"])assert.ok(detail.includes(field),field);
});

test("documents: only those the request can fill, with names and never a reference",()=>{
 assert.match(kit,/patientId:patient,requesterId:requester/);
 assert.match(kit,/lines\.length\?\[\{k,/);
 assert.match(kit,/imaged&&pacsHref&&/,"the viewer is offered only where the job may open it");
 assert.match(kit,/<Link className="button-secondary b" href=\{pacsHref\} onClick=\{onViewer\}/,"the examination is carried to the viewer page");
});

test("the request sheet offers a step only to the job that holds its right",()=>{
 for(const guard of ["mayVerify&&!screeningDone(detail)","maySchedule&&screeningDone(detail)","mayAcquire&&screeningDone(detail)","mayView&&imaged","mayReport&&imaged","mayRequest&&screen!==\"M12-S02\""])assert.ok(bench.includes("{"+guard),guard);
 assert.match(extras,/label=\{\["Cancel order","Annuler la demande"\]\} icon=\{Ban\} href=\{screenPath\("M12-S03"\)\} onGo=\{onGo\}/);
});

test("lists: a booking opens its order, a patient opens their history, a machine reports its own fault, Resume works",()=>{
 assert.match(pages,/b\.requestId&&<GoButton row href=\{recordPath\("imagingRequest",b\.requestId\)/);
 assert.match(pages,/pickButton\(t\.open,Eye,\(\)=>\{setOpenId\(id\)/);
 assert.match(pages,/<MaintenanceForm chosen=\{picked\.machineId\}/);
 assert.match(pages,/recordPath\("imagingRequest",lastOpenedRequest\(\)\)/);
 assert.match(bench,/addEventListener\(SESSION_RESET,event=>\{if\(!samePersonReset\(event\)\)opened="";/,"forgotten when somebody else signs in");
 assert.match(pages,/"Un autre jour":"Another day"/);
});
}
