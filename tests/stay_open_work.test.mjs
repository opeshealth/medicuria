// When a stay ends (discharge or death) the person sees what is still open and decides line by line: cancel or keep. Nothing is chosen or cancelled by itself,
// and a list that was not read is never "nothing open".
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {bloodLines,decided,outcomeText,parseStayWork,stayWork,theatreLines} from "../apps/web/lib/clinical/stay-work.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const P="11111111-1111-4111-8111-111111111111",E="22222222-2222-4222-8222-222222222222",O="33333333-3333-4333-8333-333333333333",R="44444444-4444-4444-8444-444444444444";
const item=(o={})=>({kind:"lab",id:O,state:"RESULT_AWAITED",display:"Full blood count",thisVisit:true,mayCancel:true,cancellable:true,keptAt:null,...o});
const answer={patientId:P,encounterId:E,items:[item(),item({kind:"task",id:P,state:"TASK_OPEN",display:"Dressing",mayCancel:false}),item({id:R,state:"RESULT_NOT_READ",cancellable:false,mayCancel:false})],truncated:false,unavailable:[]};
const theatre={items:[{caseId:E,state:"BOOKED",version:2,procedureCode:"P1",procedureEn:"Hernia repair",procedureFr:"Cure de hernie",scheduledStart:null}],truncated:false,mayCancel:false};
const blood=[{requestId:O,status:"RESERVED",version:3,product:"PLASMA",units:2},{requestId:P,status:"ISSUED",version:4,product:"PLASMA",units:1}];

test("every kind is one line in English and French; blood that was given out is no longer open",()=>{
 const en=stayWork(parseStayWork(answer,P,E),theatreLines(theatre),bloodLines(blood),"en"),fr=stayWork(parseStayWork(answer,P,E),theatreLines(theatre),bloodLines(blood),"fr");
 assert.deepEqual(en.lines.map(x=>x.kind),["lab","task","lab","theatre","blood"]);
 assert.match(en.lines[3].text,/Hernia repair.*booked/);assert.match(fr.lines[3].text,/Cure de hernie.*programmée/);assert.match(fr.lines[4].text,/Plasma × 2.*sang réservé/);
 assert.match(en.lines[1].why,/may not cancel/);assert.match(en.lines[2].why,/has to be read/);assert.equal(en.lines[0].why,null);
 assert.deepEqual(en.gaps,[]);
});
test("a part that was not read is named and never looks empty",()=>{
 const empty=parseStayWork({...answer,items:[]},P,E);
 assert.equal(stayWork(empty,[],[],"en").none,true);
 assert.match(stayWork(empty,null,[],"en").gaps[0],/Operation.*could not be read/);assert.equal(stayWork(empty,null,[],"en").none,false);
 assert.equal(stayWork(null,[],[],"fr").gaps.length,3);
 assert.match(stayWork(parseStayWork({...answer,items:[],unavailable:[{kind:"imaging",reason:"forbidden"}]},P,E),[],[],"en").gaps[0],/Imaging.*your job does not see/);
 assert.match(stayWork(parseStayWork({...answer,items:[],unavailable:[{kind:"imaging",reason:"module_not_authorized"}]},P,E),[],[],"en").gaps[0],/Imaging could not be read/);
 assert.equal(stayWork(parseStayWork({...answer,items:[],truncated:true},P,E),[],[],"en").none,false);
 assert.equal(parseStayWork(answer,O,E),null);assert.equal(theatreLines({}),null);assert.equal(bloodLines({error:"x"}),null);
});
test("only what a person chose is sent, and cancel only where it is allowed",()=>{
 const {lines}=stayWork(parseStayWork(answer,P,E),[],[],"en");
 assert.deepEqual(decided(lines,{}),[]);
 assert.deepEqual(decided(lines,{["lab"+O]:"CANCEL",["task"+P]:"CANCEL",["lab"+R]:"KEEP"}),[{kind:"lab",id:O,decision:"CANCEL"},{kind:"lab",id:R,decision:"KEEP"}]);
 assert.match(outcomeText("STAYS_OPEN","en"),/not cancelled/);assert.match(outcomeText("NOT_DONE_YET","fr"),/pas encore fait/);
});
test("the proxies open exactly these routes",async()=>{
 const beds=await import("../apps/web/lib/beds/proxy-policy.ts"),bank=await import("../apps/web/lib/blood-bank/proxy-policy.ts"),route="stay-work/"+P+"/"+E;
 assert.equal(beds.policy("GET",route),true);assert.equal(beds.policy("POST",route),true);assert.equal(beds.policy("POST","stay-work/"+P),false);
 assert.equal(beds.upstreamRoute(route),"/api/v1/clinical/orders/stay-work/"+P+"/"+E);
 assert.equal(bank.policy("POST","request-stay-ended/"+O),true);assert.equal(bank.policy("GET","request-stay-ended/"+O),false);
 assert.equal(bank.upstreamRoute("request-stay-ended/"+O),"/api/v1/operations/M15/requests/"+O+"/stay-ended");
 assert.match(read("apps/web/app/api/operations/proxy/[...segments]/route.ts"),/still-booked[\s\S]*stay-ended/);
});
test("a doctor sees it at discharge and at death, and signing does not wait for it",()=>{
 const inpatients=read("apps/web/components/dashboards/doctor/drawn/DoctorInpatients.tsx");
 assert.equal((inpatients.match(/<StayOpenWork /g)??[]).length,2,"discharge and death");
 for(const f of ["dashboards/doctor/drawn/DoctorAdtForms","encounters/EncounterCommands"])assert.match(read("apps/web/components/"+f+".tsx"),/<StayOpenWork /,f);
 const ui=read("apps/web/components/encounters/StayOpenWork.tsx");
 assert.match(ui,/useState<Record<string,StayDecision\|undefined>>\(\{\}\)/,"nothing is chosen beforehand");
 assert.doesNotMatch(ui,/onSigned|canSign/);
});
