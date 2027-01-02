// Code audit of the director's dashboard (28 December 2026). Each test names the fault it keeps away:
// 1 the home said "Nothing is waiting" while decisions of other kinds waited; 2 tiles with a number and no list behind them; 3 a daily report of
// today only, and a paper named "Register of decisions" that holds one person's decisions; 4 no menu line for the activity log and the backups;
// 5 lists without "Print list"; 6 sentences missing in French; 7 money approved with one press; 8 a page any job could open; 9 refusals said as
// "Not saved. Check what you wrote".
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=f=>readFileSync(path.join(root,f),"utf8").replace(/\r\n/g,"\n");
const dir=f=>read("apps/web/components/analytics/director/"+f);
const [home,approvals,also,data,staff,reports,quality,supplies,announce,card,decisions,forms]=
 ["Home.tsx","Approvals.tsx","AlsoWaiting.tsx","data.tsx","Staff.tsx","Reports.tsx","Quality.tsx","Supplies.tsx","Announcements.tsx","DecideCard.tsx","decisions.ts","Forms.tsx"].map(dir);
const nav=JSON.parse(read("apps/web/lib/app-shell/role-nav.json"));

test("1: the decisions the inbox does not list are counted and listed, and \"nothing waits\" needs all of them at zero",()=>{
 for(const id of ["also-settings","also-heads","also-staff","also-requests","also-stores","also-opening","also-monthly","also-account","also-erasure","also-exports","also-recovery"])assert.ok(also.includes('"'+id+'"'),id);
 // A refused read leaves its kind out; a failed one is said; neither is a zero.
 assert.match(also,/read==="denied"\?undefined:read==="unavailable"\?"failed"/);
 assert.match(also,/k\.show&&k\.n!==undefined/);
 assert.match(also,/alsoNone=\(l:AlsoKind\[\]\)=>l\.every\(k=>k\.n===0\)/);
 assert.match(also,/tr\("Not read: ","Non lu : "\)\+failed\.map/);
 assert.match(home,/rostersWaiting>0\|\|!alsoNone\(also\)\?null:<Empty>\{tr\("Nothing is waiting for your decision\."/);
 assert.match(home,/inbox\.items\.length\+rostersWaiting\+alsoTotal\(also\)/);
 assert.match(home,/\{alsoBody\}<\/Card>/);
 assert.match(approvals,/alsoWaitingCard\(w,alsoWaiting\(w,"approvals"\)\)/);
 // Each line leads to the page where it is decided.
 assert.match(also,/CONTROL_PANEL\+"&section=approvals"/);assert.match(also,/screenPath\("M34-S04"\)/);assert.match(also,/screenPath\("M40-S04"\)/);
 // The account entries stand once on the home: under the decisions, no longer under "Needs attention" as well.
 assert.doesNotMatch(home,/attn-account/);
});
test("1: nothing the page already reads is asked a second time, and a kind is read only by a job that may open its page",()=>{
 assert.equal(data.split('"/api/hr/proxy/departments/heads"').length-1,1,"one read of the heads");
 assert.equal(data.split("governance/account-entries\"+").length-1,1,"one read of the account entries");
 assert.match(data,/view==="home"\|\|view==="approvals"&&role!=="director"\)&&MENUS\[role\]\.includes\("departments"\)/,"the director's Approvals page has the card that reads the heads");
 assert.match(data,/domain-steps\?status=PROPOSED",view==="home"&&role==="director"/);
 assert.match(data,/const mayOpen=\(module:string\)=>role==="director"&&deciding&&isNavigableStatus\(state\.statuses\[module\]\)/);
 assert.match(data,/erasure-requests\?limit=100&offset=0",mayOpen\("M32"\)&&mayAsk\("privacyOffice"\)/);
 assert.match(data,/settingsRead\.loading\?null:settingsRead\.failed\?"unavailable"/);
 // The same condition on both sides: a kind that is not read is not shown as "still reading" for ever.
 assert.match(also,/on\("M32"\)&&state\.statuses\["read\.privacyOffice"\]!=="role"/);
});
test("2: the staff tiles open their lists, and Beds occupied opens the bed board for a job that may open it",()=>{
 assert.match(staff,/const list=\(href:string\)=>allowedModule\("M24"\)\?\{go:\(\)=>openPage\(href\)\}:\{\}/);
 for(const href of ['list("/workforce/hr/directory")','list("/workforce/hr/attendance")','list(HR_PATH.list("leave"))'])assert.ok(staff.includes(href),href);
 assert.match(home,/isNavigableStatus\(state\.statuses\.M04\)\?\(\)=>openPage\(screenPath\("M04-S04"\)\):goTo\("activity"\)/);
});
test("3: the daily report takes a past day and never prints today's state under it; the decisions paper says whose decisions it holds",()=>{
 assert.match(reports,/<DateInput id="rp-day" type="date" max=\{today\|\|undefined\}/);
 assert.match(data,/\{from:dailyDay,to:dailyDay\}/);assert.match(data,/sumUrl\(dailyDay,addDays\(dailyDay,1\)\)/);
 assert.match(data,/reportDay<today\?reportDay:today/,"never a day to come");
 assert.match(reports,/\.\.\.\(past\?\[\]:\[/);assert.match(reports,/"Rapport d’un jour passé/);
 assert.doesNotMatch(reports,/Register of decisions|Registre des décisions/);
 assert.equal(reports.split('tr("My decisions","Mes décisions")').length-1,3);
});
test("4: the director's menu has the activity log and the backups, each once, and no page of the director repeats them as an action",()=>{
 const items=nav.drawn.R38.sections.flatMap(s=>s.items);
 const log=items.filter(i=>i.href==="/workforce/activity-log"),backups=items.filter(i=>(i.ids??[]).includes("M40-S03"));
 assert.equal(log.length,1);assert.equal(log[0].area,"M34.activity");assert.equal(log[0].fr,"Journal d’activité");
 assert.equal(backups.length,1);assert.deepEqual(backups[0].ids,["M40-S03","M40-S07"]);assert.equal(backups[0].fr,"Sauvegardes");
 const icons=read("apps/web/components/app-shell/drawn-icons.mjs")+read("apps/web/components/app-shell/AppShell.tsx");
 for(const i of [log[0],backups[0]])assert.ok(new RegExp("\\b"+i.icon+"\\b").test(icons),i.icon+" is an icon the sidebar can draw");
 assert.equal(new Set(items.map(i=>i.en)).size,items.length,"no line twice");
});
test("5: incidents, complaints, purchases and announcements print their list through the one print preview, from the head",()=>{
 assert.match(quality,/id="qu-inc" extra=\{<Btn icon=\{Printer\} label=\{tr\("Print list","Imprimer la liste"\)\}/);
 assert.match(quality,/id="qu-cpl" extra=\{<><Btn icon=\{Printer\} label=\{tr\("Print list","Imprimer la liste"\)\}/);
 assert.match(supplies,/id="su-buy" extra=\{<Btn icon=\{Printer\} label=\{tr\("Print list","Imprimer la liste"\)\}/);
 assert.match(announce,/<Btn icon=\{Printer\} label=\{tr\("Print list","Imprimer la liste"\)\}[^]*?<\/Head>/);
 for(const [name,src] of [["Quality",quality],["Supplies",supplies],["Announcements",announce]]){
  assert.match(src,/label=\{tr\("Print list","Imprimer la liste"\)\}[^]{0,160}doc\(/,name+" prints with doc()");
  assert.doesNotMatch(src,/window\.print|printDocument|PrintPreview/,name+": no second print path");}
});
test("6: the French says what the English says",()=>{
 assert.match(approvals,/"Tout ce qui exige le directeur\. Personne n’approuve sa propre demande\."/);
 for(const src of [home,approvals]){assert.doesNotMatch(src,/Lecture seule sans délégation/);
  assert.match(src,/"Vous pouvez lire, mais pas décider, tant que le directeur ne vous a pas désigné\."/);}
});
test("7: an approval that moves money is asked once in front; the other kinds stay one press",()=>{
 assert.match(decisions,/MOVES_MONEY=new Set\(\["PAYMENT_REFUND","DEPOSIT_REFUND","PAYROLL_RUN","PAYROLL_HELD_PAY","PAY_ADVANCE","FINAL_SETTLEMENT","EXPENSE","WRITE_OFF"\]\)/);
 assert.match(approvals,/movesMoney\(apItem\)&&apItem\.stage!=="FIRST_SIGNATURE"\?/);
 assert.match(approvals,/confirm:apSure/);
 assert.match(card,/useConfirmDialog/);
 assert.match(card,/if\(approve&&c\.confirm&&!\(c\.askOwnPay&&!own\)\)\{setBusy\(true\);const sure=await ask\([^]*?if\(!sure\)return;\}/,"Cancel sends nothing; a refusal is never asked");
 assert.ok(card.indexOf("if(approve&&c.confirm&&")<card.indexOf("await c.send("),"asked before the command leaves");
 assert.doesNotMatch(card,/window\.confirm/);
});
test("7: every kind of decision HR lists has its command, its word in both languages and its place in the contract",()=>{
 const java=read("services/hr-payroll-core/src/main/java/org/medicuria/hr/PendingDecisionsApi.java"),contract=read("contracts/openapi/medicuria-m24-hr-v1.yaml");
 const pieces=dir("pieces.tsx"),own=read("apps/web/lib/app-shell/own-records.ts"),kinds=[...java.matchAll(/new PayItem\("([A-Z_]+)"/g)].map(m=>m[1]);
 assert.equal(kinds.length,8);
 for(const k of kinds){
  assert.ok(decisions.includes('case "M24:'+k+'":'),k+" can be decided");
  assert.match(pieces,new RegExp("\\b"+k+':\\["[^"]+","[^"]+"\\]'),k+" has its word");
  assert.ok(own.includes(k+":{en:"),k+" is found by the search");
  assert.equal(contract.split("- "+k+"\n").length-1,2,k+" stands in both lists of the contract");}
 // The service puts an English word before the subject: the page knows every one of them.
 const prefix=/const PREFIX=\/\^\(\?:([^)]+)\)/.exec(pieces)[1].split("|");
 for(const m of java.matchAll(/"'([A-Z][a-z ]+): '\|\|/g))assert.ok(prefix.includes(m[1]),m[1]);
});
test("8: the director's page sends every other job to its own home, on the server",()=>{
 const page=read("apps/web/app/workforce/analytics/director/page.tsx"),registers=read("apps/web/app/workforce/registers/page.tsx");
 assert.match(page,/if\(!isDirector\(dashboardProfile\(state\.roleProfile\)\)\)\s*redirect\("\/workforce\?refused=1"\);/);
 assert.ok(page.indexOf("redirect(")<page.indexOf("<DirectorWorkspace"),"before anything is drawn");
 assert.doesNotMatch(page,/"use client"/);
 assert.match(registers,/redirect\("\/workforce\?refused=1"\)/,"the same answer as /workforce/registers");
 assert.match(read("apps/web/lib/app-shell/own-records.ts"),/DIRECTORS=new Set\(\["R38","R38A","R38D"\]\)/);
});
test("9: the three refusals say who must decide, in both languages",()=>{
 for(const code of ["maker_checker_required","decider_must_be_independent","supplier_payment_same_person"]){
  const m=new RegExp("\\n  "+code+":\\[\"([^\"]+)\",\\s*\"([^\"]+)\"\\]").exec(forms);
  assert.ok(m,code+" has its own sentence");
  assert.match(m[1],/Another person/);assert.match(m[2],/Une autre personne/);
  assert.doesNotMatch(m[1],/Check what you wrote/);}
 assert.ok(forms.indexOf(":REFUSED[code]?")<forms.indexOf('errorKey(code)!=="err.generic"'),"the director's own sentence comes before the general one");
});
test("4: the card that opened the activity log from Quality and safety is not drawn for the director, whose menu now has the line",()=>{
 assert.match(quality,/\{role!=="director"&&allowedModule\("M34\.activity"\)&&<Card title=\{tr\("Activity log","Journal d’activité"\)\} id="qu-act">/);
});
test("one's own erasure request, export or recovery plan is not counted as waiting for oneself",async()=>{
 const {othersCount}=await import("../apps/web/components/analytics/director/others-count.ts");
 const rows=[{requester_id:"A1"},{requester_id:"b2"},{}];
 assert.equal(othersCount(rows,"a1",["requester_id"]),2);assert.equal(othersCount(rows,"",["requester_id"]),3);
});
