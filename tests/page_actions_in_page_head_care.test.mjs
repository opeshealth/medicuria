// Page actions stand in the head, also on the care and set-up screens (owner, 28 December 2026: a page's "New ...", "Add ...",
// "Propose ..." is at the top right, the main one filled, with an icon and its words; never a form or a button under the list; the
// form opens in front from that button). The staff directory and the roster are in page_actions_in_page_head.test.mjs.
// This test reads the sources: it fails when a form goes back under a list.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

// CI runs on Linux and the sources are CRLF on Windows: always read with plain line ends.
const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const before=(src,first,second,why)=>{
 const a=src.indexOf(first),b=src.indexOf(second,Math.max(a,0));
 assert.ok(a>=0,why+": missing "+first);
 assert.ok(b>a,why+": "+first+" must come before "+second);
};
/** Every <form of the text stands inside an InFrontDialog (or a DetailPanel): none is written straight on the page. */
const formsInFront=(src,why,allowed=0)=>{
 const outside=src.replace(/<InFrontDialog\b[\s\S]*?<\/InFrontDialog>/g,"").replace(/<DetailPanel\b[\s\S]*?<\/DetailPanel>/g,"");
 assert.equal((outside.match(/<form\b/g)??[]).length,allowed,why+": forms written on the page itself");
};

test("the shared panel head: title on the left, actions on the right, each action an icon and its words",()=>{
 const head=read("components/ui/PanelHead.tsx");
 assert.match(head,/<div className=\{styles\.head\} data-panel-head="">\n  <div className=\{styles\.title\}>\{children\}<\/div>\n  \{actions&&<div className="button-row" data-head-actions="">\{actions\}<\/div>\}/);
 assert.match(head,/<button type="button" className=\{primary\?"button-primary":"button-secondary"\} aria-haspopup="dialog" disabled=\{disabled\} data-head-action=\{hook\} onClick=\{onClick\}>\n  <Icon aria-hidden="true"\/><span>\{label\}<\/span>/);
 const css=read("components/ui/panel-head.module.css");
 assert.match(css,/\.head\{display:flex;flex-wrap:wrap;[^}]*justify-content:space-between/);
 assert.doesNotMatch(css,/z-index|box-shadow|gradient/);
});

test("attendance and leave: record attendance, new leave request, holiday and leave type open from the page head",()=>{
 const src=read("components/hr/Attendance.tsx");
 before(src,"<HrHeadActions>","<TabPanel","attendance");
 const head=src.slice(src.indexOf("<HrHeadActions>"),src.indexOf("</HrHeadActions>"));
 for(const [tab,may,tone,form,key] of [["attendance","mayCapture","primary","capture","at.capture"],["leave","mayAsk","primary","leave","at.leaveNew"],
  ["balances","mayPolicy","secondary","holiday","at.addHoliday"],["balances","mayPolicy","secondary","type","at.addType"]]){
  assert.ok(head.includes(`{tab==="${tab}"&&${may}&&<button type="button" className="button-${tone}" aria-haspopup="dialog" onClick={()=>open("${form}")}>`),form);
  assert.ok(head.includes(`<span>{t("${key}")}</span></button>}`),key);
  assert.ok(src.includes(`<InFrontDialog open={form==="${form}"} onClose={()=>setForm(null)} title={t("${key}")}`),form+" opens in front");
 }
 // the same right as the button inside the form
 assert.match(src,/const mayCapture=caps\.can\(M24\.attendanceCapture\)!==false,mayAsk=caps\.can\(M24\.leaveRequest\)!==false,mayPolicy=caps\.can\(M24\.leaveDecide\)!==false;/);
 formsInFront(src,"attendance");
 // every field keeps its id
 for(const id of ["at-sq","ca-d","ca-i","ca-o","lv-t","lv-f","lv-e","hd-d","hd-n","lt-c","lt-a","lt-m"])assert.ok(src.includes(`id="${id}"`),id);
 // the person the form is for is chosen in the form and named in its head
 assert.equal((src.match(/<StaffPicker id="at-sq"/g)??[]).length,3);
 assert.match(src,/title=\{t\("at\.capture"\)\} description=\{forWhom\}/);
 // a refusal is shown inside the form; the three short forms close when saved
 for(const form of ["capture","leave","holiday","type"])assert.match(src,new RegExp(`\\{form==="${form}"&&<(?:><)?ActionError failure=\\{failure\\}/>`),form);
 for(const done of ["at.leaveRequest","at.addHoliday","at.addType"])assert.match(src,new RegExp(`setForm\\(null\\);setDone\\(t\\("${done.replace(".","\\.")}"\\)\\)`),done);
});

test("staff file, Work tab: the requests stand first, above the cards",()=>{
 const src=read("components/hr/people/StaffFile.tsx");
 const work=src.slice(src.indexOf('case "work":return <>'),src.indexOf('case "time":return <>'));
 before(work,'t("Request a letter","Demander un courrier")',"<PlaceOfWork","work tab");
 before(work,'t("Request a mission","Demander une mission")',"<PlaceOfWork","work tab");
 assert.match(work,/\{rc\(t\("Leaving","Départ"\),\[[^\]]*\]\)\}<\/>;\n\s*$/,"nothing after the last card");
 for(const s of ["<DepartmentRoleButton s={s} onSaved={reload}/>",'t("Request a transfer","Demander un transfert")} icon={Plus} onClick={transfer}'])assert.ok(work.includes(s),s);
});

test("governed rule panels: the proposal form opens in front from the head of the panel",()=>{
 for(const [file,head,list,dialog,hooks] of [
  ["components/nursing/NursingTaskRules.tsx",'<HeadAction primary hook="ntr-propose" label={t.propose} icon={Plus}',"<table className={styles.table}>","<InFrontDialog open={proposing} onClose={()=>setProposing(false)} title={t.propose}",["ntr-system","ntr-code","ntr-grace","ntr-source","ntr-note"]],
  ["components/triage/AcuityPolicyGovernance.tsx",'<HeadAction primary hook="acuity-propose" label={t.propose} icon={Plus}',"{view.active?table(","<InFrontDialog open={proposing} onClose={()=>setProposing(false)} title={t.propose}",["acuity-source","acuity-note"]],
  ["components/blood-bank/BloodPolicySettings.tsx",'<HeadAction primary hook="blood-rule-propose" label={t.propose} icon={Send}',"<Panel title={t.waiting}>","<InFrontDialog open={proposing} onClose={()=>setProposing(false)} title={t.propose}",[]],
  ["components/observations/ObservationGovernance.tsx",'<HeadAction primary hook="m06-propose-rule" label={x.propose} icon={Send}',"{waiting&&waiting.length>0&&table(x.waiting,waiting)}","<InFrontDialog open={proposing} onClose={()=>setProposing(false)} title={x.propose}",[]],
  ["components/registry/PatientAttributes.tsx",'<HeadAction primary hook="m01-code-propose" label={t.propose} icon={Plus}',"<table className={styles.table}><thead><tr><th>{t.kindCode}</th>","<InFrontDialog open={proposing} onClose={()=>setProposing(false)} title={t.propose}",["gv-kind","gv-code","gv-en","gv-fr","gv-reason","gv-iss"]],
 ]){
  const src=read(file);
  before(src,head,list,file);
  assert.ok(src.includes(dialog),file+": opens in front");
  assert.match(src,/setProposing\(false\)/,file+": closes when saved");
  for(const id of hooks)assert.ok(src.includes(`id="${id}"`),file+" "+id);
 }
 // the nursing rules of a ward page that has its own form keep no button
 assert.match(read("components/nursing/NursingTaskRules.tsx"),/actions=\{!listOnly&&!denied\.has\("propose"\)\?<HeadAction/);
 formsInFront(read("components/nursing/NursingTaskRules.tsx"),"nursing task rules");
 formsInFront(read("components/triage/AcuityPolicyGovernance.tsx"),"triage levels");
 formsInFront(read("components/blood-bank/BloodPolicySettings.tsx"),"blood bank rules");
 // blood bank: only a job that may propose is offered the button, and a removal still cites its policy beside the rules in force
 const blood=read("components/blood-bank/BloodPolicySettings.tsx");
 assert.match(blood,/<PanelHead actions=\{mayPropose\?<HeadAction primary hook="blood-rule-propose"/);
 before(blood,"<WorklistTable caption={t.live}",'{mayPropose&&<div className={styles.reject}><Field label={t.source} lang={lang}><input value={f.source??""}',"blood: policy reference of a removal");
 // measurement rules: the head of the section keeps one button (the language), which a browser test presses
 const m06=read("components/observations/ObservationGovernance.tsx"),review=m06.slice(m06.indexOf("export function PolicyReview"),m06.indexOf("export function AlertWorklist"));
 assert.equal((review.slice(review.indexOf("<header>"),review.indexOf("</header>")).match(/<button/g)??[]).length,1);
 before(review,"<InFrontDialog open={proposing}","aria-label={x.propose}>","measurement rules: the form is in the dialog");
 // identifier codes: every decision of the list carries its reason, chosen above the list; "the usual codes" is a head action too
 const codes=read("components/registry/PatientAttributes.tsx"),gov=codes.slice(codes.indexOf("export function AttributeCodeGovernance"));
 before(gov,'<select id="gv-reason"',"<table className={styles.table}>","identifier codes: reason");
 before(gov,'data-m01-propose-usual=""',"<table className={styles.table}>","identifier codes: usual codes");
 const afterList=gov.slice(gov.indexOf("</table>")).replace(/<InFrontDialog\b[\s\S]*?<\/InFrontDialog>/,"");
 assert.doesNotMatch(afterList,/<button|<select|<input/,"nothing under the list of codes");
});

test("theatre settings: the entry form opens from the head, for a job that may propose",()=>{
 const src=read("components/surgery-and-theatre/M14ConfigPanel.tsx");
 const head=src.slice(src.indexOf("const head=<div className=\"cx-head\">"),src.indexOf('if(state==="loading")'));
 assert.ok(head.includes('<div className="cx-acts" data-head-actions="">{state==="ready"&&mayPropose&&kinds.length>0&&<button type="button" className="button-primary b" aria-haspopup="dialog" data-head-action="m14-config-add"'));
 assert.ok(head.includes('<Plus aria-hidden="true"/><span>{sec.id==="rooms"?w("Add a room"):t.propose}</span></button>}'));
 assert.ok(src.includes('{mayPropose&&kinds.length>0&&<InFrontDialog open={adding} onClose={()=>setAdding(false)} title={sec.id==="rooms"?w("Add a room"):t.propose}'));
 assert.match(src,/\(\)=>\{setTried\(false\);setAdding\(false\);setForm\(/,"closes when saved");
 const main=src.slice(src.indexOf("export function M14ConfigPanel"),src.indexOf("{dialog}",src.indexOf("export function M14ConfigPanel")));
 formsInFront(main,"theatre settings");
});

test("specialty programme settings: programme, pathway and closure reason open from the page head",()=>{
 const src=read("components/specialty/SpecialtyWorkbench.tsx");
 before(src,'<HeadAction primary hook="m17-propose-package"',"<Panel title={t.work}","specialty");
 const head=src.slice(src.indexOf('{state==="ready"&&screen==="M17-S02"&&s02Tab==="config"&&<div className="button-row" data-head-actions="">'),src.indexOf("<OutsideShell><label className={styles.lang}>"));
 assert.equal((head.match(/<HeadAction /g)??[]).length,3);assert.equal((head.match(/<HeadAction primary /g)??[]).length,1);
 for(const hook of ["m17-propose-package","m17-propose-pathway","m17-add-reason"])assert.ok(head.includes(`hook="${hook}" disabled={busy||!!pending}`),hook);
 for(const form of ["pkg","path","reason"]){
  assert.ok(src.includes(`<InFrontDialog open={cfgForm==="${form}"} onClose={()=>setCfgForm(null)}`),form);
  assert.ok(src.includes(`{cfgForm==="${form}"&&notice&&<p className={styles.notice} role="alert">{notice}</p>}`),form+": the refusal is in the form");
 }
 assert.equal((src.match(/\(\)=>\{setCfgForm\(null\);setF\(/g)??[]).length,3,"each closes when saved");
 assert.match(src,/useEffect\(\(\)=>\{if\(pending\)setCfgForm\(null\);\},\[pending\]\);/,"a lost answer is retried from the page");
 const config=src.slice(src.indexOf('{s02Tab==="config"&&<TabPanel'),src.indexOf('{state==="ready"&&(screen==="M17-S03"||screen==="M17-S04")'));
 formsInFront(config,"programme settings");
});

test("ward administration: add a bed, give access and new ward open from the head of the panel",()=>{
 const src=read("components/beds/WardAdminPanel.tsx");
 before(src,'<HeadAction primary hook="ward-add-bed" label={t.addBed} icon={Plus}','<table className="list-rows">',"ward panel");
 const head=src.slice(src.indexOf("<div className={bb.barHeader}>"),src.indexOf("{/* Active Ward Staff"));
 assert.ok(head.includes('{canManage!==false&&<div className="button-row" data-head-actions="">'));
 for(const [hook,form,title] of [["ward-add-bed","bed","t.bedSection+(chosenName?\": \"+chosenName:\"\")"],["ward-give-access","grant","t.grantSection"],["ward-new","ward","t.newWard"]]){
  assert.ok(head.includes(`hook="${hook}"`),hook);
  assert.ok(src.includes(`<InFrontDialog open={form==="${form}"} onClose={()=>setForm(null)} title={${title}}`),form);
  assert.ok(src.includes(`{form==="${form}"&&said}`),form+": the refusal is in the form");
 }
 assert.equal((src.match(/setPhase\("done"\);setForm\(null\)/g)??[]).length,2);assert.match(src,/setStaff\(""\);setUntil\(""\);setForm\(null\);await loadGrants\(\)/);
 for(const id of ["wa-staff","wa-priv","wa-until","wa-code","wa-ward-code","wa-ward-name","wa-ward-number","wa-ward-floor","wa-ward-wing"])assert.ok(src.includes(`id="${id}"`),id);
 for(const lang of ["Add bed","Ajouter un lit","Give ward access","Donner l’accès au service"])assert.ok(src.includes(lang),lang);
 formsInFront(src.slice(src.indexOf("export function WardAdminPanel")),"ward panel");
 // the browser journey presses the head buttons first
 const e2e=readFileSync(new URL("./e2e_synthetic_browser.cjs",import.meta.url),"utf8");
 before(e2e,`[data-head-action="ward-add-bed"]`,'page.locator("#wa-code").fill(bedCode)',"e2e bed");
 before(e2e,`[data-head-action="ward-give-access"]`,'page.locator("#wa-staff").fill(',"e2e access");
});

test("nurses of a ward: the assignment form opens from the head; opened for one bed it stays in the panel that is already in front",()=>{
 const src=read("components/beds/NurseAssignmentsPanel.tsx");
 assert.match(src,/const inFront=!initialBed;const \[assigning,setAssigning\]=useState\(false\);/);
 before(src,'<HeadAction primary hook="nurse-assign" label={t.assign} icon={Users}',"{running.length>0&&","nurse assignments");
 assert.ok(src.includes("{list.phase!==\"failed\"&&(inFront?<InFrontDialog open={assigning} onClose={()=>setAssigning(false)} title={t.assign} icon={Users} lang={lang} busy={busy}>"));
 assert.match(src,/setBed\(initialBed\);setAssigning\(false\);reload\(\)/);
 assert.equal((src.match(/<form\b/g)??[]).length,1);
 for(const id of ["na-nurse","na-bed","na-start","na-end"])assert.ok(src.includes(`id="${id}"`),id);
});

test("appointments set-up and the control panel: a new resource, open times, shifts and staff links open from the head",()=>{
 const sched=read("components/scheduling/SchedulingWorkbench.tsx");
 before(sched,'<HeadAction primary hook="m02-add-resource" label={t.addResource} icon={PackagePlus}','<table className="list-rows">',"clinic slots");
 for(const [hook,form,title] of [["m02-add-resource","resource","t.addResource"],["m02-publish","publish","t.publish"],["m02-recurrence","recurrence","t.recurrence"]]){
  assert.ok(sched.includes(`hook="${hook}"`),hook);
  assert.ok(sched.includes(`<InFrontDialog open={setupForm==="${form}"} onClose={()=>setSetupForm(null)} title={${title}}`),form);
  assert.ok(sched.includes(`{setupForm==="${form}"&&feedback}`),form+": the answer is in the form");
 }
 assert.match(sched,/setDirty\(false\);setSetupForm\(null\);/,"closes when saved");
 assert.match(sched,/\{state==="ready"&&!panelShown&&!setupForm&&feedback\}/);
 const roster=read("components/scheduling/RosterPanel.tsx");
 before(roster,'<HeadAction primary hook="m02-link-staff" label={t.link} icon={Link2}',"<table className={styles.table} data-roster-shifts>","staff links");
 assert.ok(roster.includes("<InFrontDialog open={linking} onClose={()=>setLinking(false)} title={t.link}"));
 formsInFront(roster,"staff links");
 const shifts=read("components/facility-configuration/control-panel/forms/ShiftTemplates.tsx");
 before(shifts,'<HeadAction primary hook="shift-template-add" label={tr("New shift","Nouveau poste")} icon={Plus}',"<WorklistTable<Shift>","shift templates");
 assert.ok(shifts.includes('<InFrontDialog open={adding} onClose={()=>setAdding(false)} title={tr("New shift","Nouveau poste")}'));
 assert.match(shifts,/setV\(EMPTY\);setTried\(false\);setAdding\(false\);/);assert.doesNotMatch(shifts,/first one below|ci-dessous/);
 formsInFront(shifts,"shift templates");
 const links=read("components/facility-configuration/control-panel/forms/StaffResources.tsx");
 before(links,'<HeadAction primary hook="staff-resource-link" label={tr("Link a staff member","Lier un membre du personnel")} icon={Link2}',"<table className=\"list-rows\">","linked staff");
 assert.ok(links.includes('<InFrontDialog open={linking} onClose={()=>setLinking(false)} title={tr("Link a staff member","Lier un membre du personnel")}'));
 assert.match(links,/setPerson\(""\);setResource\(""\);setLinking\(false\);/);
 formsInFront(links,"linked staff");
 // the browser journey presses the head buttons first
 const e2e=readFileSync(new URL("./e2e_synthetic_browser.cjs",import.meta.url),"utf8");
 before(e2e,`[data-head-action="m02-add-resource"]`,"page.getByLabel(t.resourceCode)","e2e resource");
 before(e2e,`[data-head-action="m02-publish"]`,'page.locator("dialog[open] form").filter(',"e2e open time");
});

test("screens that already had their action in the head keep it there",()=>{
 const visits=read("components/encounters/EncounterWorklist.tsx");
 before(visits,'<button className="button-primary" type="button" data-open-new-visit="" aria-haspopup="dialog"','<table className="list-rows">',"visits");
 formsInFront(visits,"visits");
 const adt=read("components/beds/AdtPanel.tsx");
 before(adt,'data-open-outcome="" aria-haspopup="dialog"',"<h3>{t.pending}</h3>","leaving the ward");
 formsInFront(adt,"leaving the ward");
});
