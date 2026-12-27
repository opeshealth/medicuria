// Missing buttons, 27 December 2026: a person's own requests, letters, pay questions and documents, one person's pay file, and the staff card.
// Synthetic answers, real components.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {load,mount,press,change,button,serve,visited,h} from "./one_press_harness.mjs";
import {isAllowed} from "../apps/web/lib/hr/proxy-policy.ts";
const U=n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`,ME=U(1),OTHER=U(2);
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8");
const path=url=>url.replace(/^.*\/api\/hr\/proxy\//,"").split("?")[0];
/** The HR service of the test: reads by address, writes kept in `sent`. */
function hr(reads,{refuse}={}){
 const sent=[];
 serve((url,init)=>{const at=path(url);
  if(init?.method==="POST"){sent.push({at,body:JSON.parse(init.body),key:init.headers["Idempotency-Key"]});return refuse?.()??{status:201,body:{id:U(99)}};}
  return at in reads?{body:reads[at]}:null;});
 return sent;
}
const CHOICES={linked:true,staffId:ME,departments:[],positions:[],shifts:[],colleagues:[]};
const own=(more={})=>({"me/requests":{linked:true,items:[]},"me/request-choices":CHOICES,"me/staff-records":{items:[]},"roster-swaps":{items:[]},"pay-questions":{items:[]},...more});
const requests=lang=>h(load("apps/web/components/profile/MyOwnRequests.tsx").MyOwnRequests,{lang});

test("the letters a person can ask for are the ones Human Resources issues",()=>{
 const {OWN_LETTERS}=load("apps/web/lib/hr/own-requests.ts"),{col}=load("apps/web/lib/hr/people/model.ts");
 assert.deepEqual(Object.entries(OWN_LETTERS).map(([k,[en,fr]])=>[k,en,fr]),col("letters").fields.find(f=>f.k==="kind").opts.map(o=>[...o]));
});
test("the posts a person can ask to move to, and the posts HR decides on, are named in the reader's language",()=>{
 const {ownOptions}=load("apps/web/lib/hr/own-requests.ts"),d=U(7);
 const c={linked:true,departments:[{id:d,name:"Pharmacy"}],positions:[{id:U(8),title:"Pharmacist|Pharmacien",departmentId:d},{id:U(9),title:"Billing officer",departmentId:d}]},names=fr=>ownOptions("post",c,x=>x,{fr}).map(x=>x[1]);
 assert.deepEqual(names(false),["Pharmacist · Pharmacy","Billing officer · Pharmacy"]);assert.deepEqual(names(true),["Pharmacien · Pharmacie","Agent de facturation · Pharmacie"]);
 assert.match(read("apps/web/components/hr/people/forms.ts"),/ownOptions\(f\.k,c,iso=>showTime\(iso\),\{fr\}\)/);
 const decisions=read("apps/web/components/hr/people/Decisions.tsx");assert.doesNotMatch(decisions,/\$\{x\.title\}|\?\.title\?\?/);assert.equal(decisions.match(/jobTitle\(/g).length,3);
});
test("the last twelve months go back over the new year",()=>{
 const {lastMonths}=load("apps/web/lib/hr/own-requests.ts"),m=lastMonths("2027-01-03");
 assert.equal(m.length,12);assert.deepEqual([m[0],m[1],m.at(-1)],["2027-01","2026-12","2026-02"]);
});
test("a letter and a question about pay are sent from the one request form",async()=>{
 const sent=hr(own());
 await mount(requests("en"));await press(button(document.body,/Ask Human Resources/));
 const kind=()=>document.querySelector("form select");
 await change(kind(),"LETTER");await change(document.querySelectorAll("form select")[1],"SAL");
 await press(button(document.body,/^Send the request$/));
 assert.equal(sent.length,0);assert.match(document.body.textContent,/Fill in: For whom/);
 await change(document.querySelector("form input"),"The bank");await press(button(document.body,/^Send the request$/));
 assert.deepEqual(sent[0].body,{kind:"letters",fields:{kind:"SAL",for:"The bank"}});assert.equal(sent[0].at,"me/staff-records");assert.ok(sent[0].key);
 await change(kind(),"PAY_QUESTION");const months=document.querySelectorAll("form select")[1];await change(months,months.options[1].value);
 await change(document.querySelector("form textarea"),"Why is it less?");await press(button(document.body,/^Send the request$/));
 assert.equal(sent[1].at,"pay-questions");assert.deepEqual(sent[1].body,{month:months.options[1].value+"-01",question:"Why is it less?"});
});
test("payroll sees only its own questions here, and an answer is read in the list",async()=>{
 hr(own({"pay-questions":{items:[{id:U(5),staffId:ME,payMonth:"2026-11-01",question:"My night hours?",status:"ANSWERED",answer:"Paid in December",createdAt:"2026-12-01T08:00:00Z"},
  {id:U(6),staffId:OTHER,payMonth:"2026-11-01",question:"Somebody else",status:"OPEN",createdAt:"2026-12-02T08:00:00Z"}]},
  "me/staff-records":{items:[{id:U(7),kind:"letters",status:"ISSUED",createdAt:"2026-12-03T08:00:00Z",fields:{kind:"EMP",for:"Embassy"}},{id:U(8),kind:"grievances",status:"SUBMITTED",createdAt:"2026-12-03T08:00:00Z",fields:{}}]}}));
 const {host}=await mount(requests("fr"));
 assert.match(host.textContent,/My night hours\?/);assert.match(host.textContent,/Paid in December/);assert.match(host.textContent,/Répondu/);
 assert.doesNotMatch(host.textContent,/Somebody else/);assert.match(host.textContent,/Attestation d’emploi · Embassy/);assert.equal(host.querySelectorAll("tbody tr").length,2);
});
test("the colleague of a swap accepts it, once, and only the colleague",async()=>{
 const swap=(id,staffId,colleagueStaffId,more={})=>({id,staffId,colleagueStaffId,status:"REQUESTED",version:4,reason:"Family",startsAt:"2027-01-04T07:00:00Z",templateCode:"D",givenName:"Ada",familyName:"Example",...more});
 let lost=true;
 const sent=hr(own({"roster-swaps":{items:[swap(U(10),OTHER,ME),swap(U(11),ME,OTHER),swap(U(12),OTHER,ME,{colleagueAcceptedAt:"2026-12-26T08:00:00Z"})]}}),{refuse:()=>lost?{status:503,body:{error:"hr_unavailable"}}:null});
 const {host}=await mount(requests("en"));
 assert.match(host.textContent,/Ada Example asks you to take this shift/);
 assert.equal([...host.querySelectorAll("button")].filter(b=>/^Accept$/.test(b.textContent)).length,1);
 await press(button(host,/^Accept$/));lost=false;await press(button(host,/^Accept$/));
 assert.equal(sent.length,2);assert.equal(sent[0].at,`roster-swaps/${U(10)}/accept`);assert.deepEqual(sent[0].body,{expectedVersion:4});assert.equal(sent[0].key,sent[1].key,"a retry is the same request");
 assert.match(host.textContent,/You accepted/);
});
test("a part that could not be read is said, never shown as nothing",async()=>{
 const reads=own();delete reads["pay-questions"];hr(reads);
 const {host}=await mount(requests("en"));assert.match(host.textContent,/Some of your requests could not be read/);
});
test("the own staff file is named to payroll, so a hundred newer questions of others never push out one's own",async()=>{
 let asked=null;const answers=own();
 serve(url=>{if(path(url)==="pay-questions")asked=new URL(url,"https://hospital.test").searchParams.get("staffId");return path(url) in answers?{body:answers[path(url)]}:null;});
 await mount(requests("en"));assert.equal(asked,ME);
});
test("my documents: the words of a letter, not its code, and no list for an account without a staff file",async()=>{
 const {MyFiledDocuments}=load("apps/web/components/profile/MyFiledDocuments.tsx");
 hr({"me/documents":{linked:true,items:[{id:U(20),category:"PAY",source:"letters",title:"SAL",dated:"2026-12-01",status:"ISSUED"},{id:U(21),category:"CONTRACT",source:"contract",title:"PPH v1",dated:"2026-01-01",status:"ACTIVE"}]}});
 const a=await mount(h(MyFiledDocuments,{lang:"fr"}));
 assert.match(a.host.textContent,/Attestation de salaire/);assert.match(a.host.textContent,/PPH v1/);assert.match(a.host.textContent,/Contrat/);await a.close();
 hr({"me/documents":{linked:false,items:[]}});
 const b=await mount(h(MyFiledDocuments,{lang:"en"}));assert.match(b.host.textContent,/not linked to a staff record/);
});

const PERSON={id:OTHER,staffNumber:"S-2",staffId:"HR-0002",givenName:"Ada",familyName:"Example",positionTitle:"Nurse",departmentCode:"WARD",status:"ACTIVE",hireDate:"2026-01-01",version:1,contracts:[],history:[]};
const PAY={[`staff/${OTHER}`]:PERSON,"payment-account-changes":{items:[]},advances:{items:[]},runs:{items:[]},[`staff/${OTHER}/grade-assignments`]:{proposed:null},"allowance-types":{items:[]},
 [`staff/${OTHER}/pay-file`]:{registration:{cnpsNumber:"CN-77",taxNumber:"P-88",status:"ACTIVE"}},
 periods:{items:[{id:U(30),status:"OPEN",periodStart:"2026-12-01",periodEnd:"2026-12-31",version:1}]},
 [`periods/${U(30)}/adjustments`]:{items:[{id:U(31),staffId:OTHER,kind:"ALLOWANCE",amount:"25000",reason:"Transport",status:"APPROVED",version:1},{id:U(32),staffId:ME,kind:"ALLOWANCE",amount:"9000",reason:"Housing",status:"APPROVED",version:1}]}};
const file=()=>h(load("apps/web/components/hr/pay/kit.tsx").PayFrame,{screen:"M24-S05"},h(load("apps/web/components/hr/pay/Staff.tsx").StaffRecord,{id:OTHER}));
test("one person's pay file shows the CNPS and tax numbers and that person's allowances only",async()=>{
 hr(PAY);const {host}=await mount(file());
 assert.match(host.textContent,/CN-77 · P-88/);assert.match(host.textContent,/Transport/);assert.doesNotMatch(host.textContent,/Housing/);
});
test("Add allowance and Final settlement save for the person of the page; nobody is chosen again",async()=>{
 const sent=hr(PAY);const {host}=await mount(file());
 await press(button(host,/^Add allowance$/));assert.equal(document.querySelector("#pf-staff"),null);
 await change(document.querySelector("#pf-period"),U(30));await change(document.querySelector("#pf-type"),"Risk");await change(document.querySelector("#pf-amount"),"15000");
 await press(document.querySelector("#box form button[type=submit]"));
 assert.equal(sent[0].at,"adjustments");assert.deepEqual(sent[0].body,{periodId:U(30),staffId:OTHER,kind:"ALLOWANCE",amount:"15000",reason:"Risk"});
 await press(button(host,/^Final settlement$/));assert.equal(document.querySelector("#pf-staff"),null);
 for(const [k,v] of [["reason","RESIGNATION"],["last","2026-12-31"],["salary","200000"],["days","3"],["leave","2"],["service","1"]])await change(document.querySelector("#pf-"+k),v);
 await press(document.querySelector("#box form button[type=submit]"));
 assert.equal(sent[1].at,"final-settlements");assert.equal(sent[1].body.staffId,OTHER);assert.equal(visited.at(-1),"/workforce/hr/payroll/settlement");
});
test("the pay file declares the right the service asks for, and has one main button and one more in its head",()=>{
 const s=read("apps/web/components/hr/pay/Staff.tsx");
 assert.doesNotMatch(s,/need=\{M24\.contractManage\}/);
 const head=s.slice(s.indexOf("<PayHead title={name}"),s.indexOf('<div className="stack">'));
 assert.equal(head.match(/<PayBtn/g).length,2);assert.equal(head.match(/kind="p"/g).length,1);
});
test("a proposed grade is decided in the card of the numbers; allowance and certificate stand on their own cards",async()=>{
 const sent=hr({...PAY,[`staff/${OTHER}/grade-assignments`]:{proposed:{id:U(40),version:2,gradeCode:"G3",step:4}}});const {host}=await mount(file());
 const card=name=>host.querySelector(`section[aria-label="${name}"]`);
 assert.ok(button(card("Allowances"),/^Add allowance$/));assert.ok([...host.querySelectorAll("section.cx-card")].some(c=>/Salary certificate/.test(c.textContent)));
 await press(button(host,/^Approve grade G3 · 4$/));
 assert.equal(sent[0].at,`grade-assignments/${U(40)}/decision`);assert.equal(sent[0].body.approve,true);assert.equal(sent[0].body.expectedVersion,2);
});
test("the accounting entry of an approved run opens; the staff card is issued by whoever keeps the staff files",()=>{
 assert.match(read("apps/web/components/hr/pay/Runs.tsx"),/doc\.entry"\)\} icon=\{Notebook\} reason=\{paid\?null/);assert.ok(isAllowed("GET",`runs/${U(1)}/journal`));
 const s=read("apps/web/components/hr/people/StaffFile.tsx");
 // The card stands in its own component: the page asks the right, the component never offers a person their own card.
 assert.match(s,/\{p\.caps\.can\(M24\.staffManage\)===true&&<IssuedStaffCard staffId=\{s\.id\} own=\{own\}/);
 assert.match(read("apps/web/components/hr/people/IssuedStaffCard.tsx"),/!own&&employment\.status==="ACTIVE"&&<Btn label=\{t\("Issue the staff card"/);assert.ok(isAllowed("POST",`staff/${U(1)}/card`));
});
test("a job title is given in the reader's language in the pay file, the certificate, the new accounts and the menu",()=>{
 const pay=read("apps/web/components/hr/pay/Staff.tsx"),add=read("apps/web/components/identity-and-access/admin-it/StaffOnboarding.tsx");
 assert.match(pay,/<PayHead title=\{name\} sub=\{`\$\{jobTitle\(d\.positionTitle,lang\)\}/);assert.match(pay,/position:jobTitle\(d\.positionTitle,lang\)/);
 assert.doesNotMatch(add,/p\.positionTitle\|\|"—"/);assert.equal(add.match(/jobTitle\(p\.positionTitle,lang\)\|\|"—"/g).length,2);
 assert.match(read("apps/web/components/app-shell/AppShell.tsx"),/translatedJobTitle\(me\.title,lang\)/);
 assert.match(read("apps/web/components/hr/people/StaffRegister.tsx"),/value=\{j\}>\{jobTitle\(j,lang\)\}</);assert.match(read("apps/web/components/hr/people/DepartmentDesk.tsx"),/jobTitle\(x\.jobTitle,lang\)/);
});
