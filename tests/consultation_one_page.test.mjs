// The doctor's consultation on one page (docs/drawings/2-doctor.html): the note saved as it is typed, the triage answers as rows, and the page itself.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createVisitNote,noteChanges,kept} from "../apps/web/lib/consultation/visit-note.mjs";
import {triageAnswers,triageRows} from "../apps/web/lib/consultation/triage-rows.mjs";

const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8").replaceAll("\r\n","\n");
const ME="11111111-1111-4111-8111-111111111111",OTHER="22222222-2222-4222-8222-222222222222";

/** A small stand-in for the encounter's own rules: commands move the revision by one, a repeated commandId is answered as a replay. */
function service(notes={}){
 const state={revision:7,notes,seen:new Map(),sent:[],lose:0,refuse:0,timers:[]};let n=0;
 const io={
  staff:()=>ME,newId:()=>"aaaaaaaa-0000-4000-8000-"+String(++n).padStart(12,"0"),now:()=>1000,
  later:(fn,ms)=>{const t={fn,ms,on:true};state.timers.push(t);return()=>{t.on=false;};},
  read:async path=>{
   if(path==="summary")return {status:200,body:{data:{revision:state.revision}}};
   if(path.startsWith("note-index"))return {status:200,body:{data:{notes:Object.entries(state.notes).map(([id,x])=>({id,status:x.status,author:x.author,parent:null})),nextId:null}}};
   const id=path.slice(6),x=state.notes[id];
   return x?{status:200,body:{data:{id,status:x.status,title:x.title,sections:{...x.sections},confidential:x.confidential,secondReviewRequired:false}}}:{status:404,body:null};
  },
  send:async body=>{
   state.sent.push(body);
   if(state.refuse)return {status:state.refuse,body:{code:"refused"}};
   if(state.seen.has(body.commandId))return {status:200,body:{revision:state.seen.get(body.commandId),replay:true}};
   if(body.expectedRevision!==state.revision)return {status:409,body:{code:"revision_conflict"}};
   const i=body.inputs;
   if(body.operation==="note.create_draft")state.notes[i.noteId]={status:"DRAFT",author:ME,title:"",sections:{},confidential:false};
   else{const x=state.notes[i.noteId];
    if(x.status!=="DRAFT")return {status:409,body:{code:"state"}};
    if(body.operation==="note.title_draft")x.title=i.title;
    if(body.operation==="note.set_section")x.sections[i.section]=i.text;
    if(body.operation==="note.remove_section")delete x.sections[i.section];
    if(body.operation==="note.mark_confidential")x.confidential=i.confidential==="true";
    if(body.operation==="note.sign")x.status="SIGNED";}
   state.seen.set(body.commandId,++state.revision);
   if(state.lose){state.lose--;return {status:0,body:null};}
   return {status:201,body:{revision:state.revision,replay:false}};
  },
 };
 return {state,io};
}
const only=state=>Object.values(state.notes)[0];

test("nothing is created until something is written; then it is saved as typed, a moment later",async()=>{
 const {state,io}=service(),note=createVisitNote(io);
 await note.open();assert.equal(note.get().phase,"ready");
 assert.equal(await note.flush(),true);assert.equal(state.sent.length,0,"no empty draft");
 note.set({history:"Fever for three days"});
 assert.equal(note.get().phase,"dirty");assert.equal(state.sent.length,0,"not at every key");
 state.timers.findLast(t=>t.on).fn();await note.flush();
 assert.equal(note.get().phase,"saved");assert.deepEqual(only(state).sections,{history:"Fever for three days"});
 assert.deepEqual(state.sent.map(x=>x.operation),["note.create_draft","note.set_section"]);
 note.set({history:""});await note.flush();assert.deepEqual(only(state).sections,{},"an emptied field is emptied in the note");
});
test("a lost reply is never called saved, and the retry repeats the same command: one note",async()=>{
 const {state,io}=service(),note=createVisitNote(io);
 await note.open();state.lose=1;note.set({history:"Cough"});
 assert.equal(await note.flush(),false);assert.equal(note.get().phase,"failed");assert.equal(note.get().dirty,true);
 note.set({examination:"Chest clear"});
 assert.equal(await note.flush(),true);
 assert.equal(state.sent[0].commandId,state.sent[1].commandId);assert.deepEqual(state.sent[0],state.sent[1]);
 assert.equal(Object.keys(state.notes).length,1);assert.deepEqual(only(state).sections,{history:"Cough",examination:"Chest clear"});
});
test("a refusal is said and the text is kept",async()=>{
 const {state,io}=service(),note=createVisitNote(io);
 await note.open();state.refuse=403;note.set({plan:"Rest"});
 assert.equal(await note.flush(),false);
 assert.deepEqual(note.get().refusal,{kind:"refused",status:403,code:"refused"});assert.equal(note.get().fields.plan,"Rest");
});
test("only the doctor's own open draft is continued",async()=>{
 const x=(author,history)=>({status:"DRAFT",author,title:"",sections:{history},confidential:false});
 const {io}=service({b:x(OTHER,"theirs"),c:x(ME,"mine")}),note=createVisitNote(io);
 await note.open();assert.equal(note.get().fields.history,"mine");assert.equal(note.get().created,true);
});
test("the visit moved on: an unchanged note goes on; a note changed elsewhere is never overwritten without a choice",async()=>{
 const {state,io}=service(),note=createVisitNote(io);
 await note.open();note.set({history:"A"});await note.flush();
 state.revision+=3;note.set({history:"A B"});
 assert.equal(await note.flush(),true);assert.equal(only(state).sections.history,"A B");
 only(state).sections.history="changed elsewhere";state.revision++;note.set({history:"A B C"});
 assert.equal(await note.flush(),false);assert.equal(note.get().phase,"conflict");assert.equal(only(state).sections.history,"changed elsewhere");
 assert.equal(await note.resolve("mine"),true);assert.equal(only(state).sections.history,"A B C");
 only(state).sections.history="again";state.revision++;note.set({plan:"P"});await note.flush();
 await note.resolve("stored");assert.equal(note.get().fields.history,"again");
});
test("signing saves first, survives a lost reply, and a signed note no longer changes",async()=>{
 const {state,io}=service(),note=createVisitNote(io);
 await note.open();note.set({history:"Malaria"});await note.flush();
 state.lose=1;assert.equal(await note.sign(),false);assert.equal(note.get().signing,true);
 note.set({history:"changed"});assert.equal(note.get().fields.history,"Malaria");
 assert.equal(await note.sign(),true);assert.equal(note.get().phase,"signed");assert.equal(only(state).status,"SIGNED");
 assert.equal(state.sent.filter(x=>x.operation==="note.sign").map(x=>x.commandId).filter((x,i,a)=>a.indexOf(x)===i).length,1);
 note.another();note.set({history:"Second"});await note.flush();assert.equal(Object.keys(state.notes).length,2);
});
test("a signature refused for the signer's own right: the note stays saved, the reason is kept and the page says who can put it right",async()=>{
 const {state,io}=service(),send=io.send;io.send=async b=>b.operation==="note.sign"?{status:403,body:{code:"signing_authority_missing"}}:send(b);
 const note=createVisitNote(io);await note.open();note.set({history:"Malaria"});
 assert.equal(await note.sign(),false);
 assert.deepEqual(note.get().refusal,{kind:"refused",status:403,code:"signing_authority_missing"});
 assert.equal(note.get().signing,false);assert.equal(note.get().dirty,false);assert.equal(only(state).sections.history,"Malaria");assert.equal(only(state).status,"DRAFT");
 const words=read("components/consultation/drawer-commands.ts"),page=read("components/encounters/EncounterOverview.tsx");
 assert.match(words,/signing_authority_missing:"[^"]*not signed[^"]*Human Resources[^"]*hospital director/);assert.match(words,/signing_authority_missing:"[^"]*pas signée[^"]*ressources humaines[^"]*direction de l’hôpital/);
 assert.ok(page.includes('refusal?.code===SIGNING_RIGHT_MISSING){setNoteStop("right");return;}'));
});
test("note text is compared as the service keeps it",()=>{
 assert.equal(kept(" a\r\nb\u0007 "),"a\nb");
 const f={title:"",history:"a ",examination:"",assessment:"",plan:""};
 assert.deepEqual(noteChanges({noteId:"n",created:true,fields:f,base:{...f,history:"a"},confidential:false,baseConfidential:false}),[]);
});

test("triage is split into rows in both languages; what was not answered is never 'No'",()=>{
 for(const text of ["Main complaint: Fever\nSince: 3 days\nDanger signs: None\nMedicine taken: Paracetamol\nPregnant: No\nThe patient walked in",
                    "Motif principal : Fever\nDepuis : 3 days\nSignes de danger : None\nMédicament pris : Paracetamol\nEnceinte : No\nThe patient walked in"]){
  const rows=triageRows({narrative:text,arrivalReason:null,addenda:["Seen again"],observations:[{code:"PAIN_SCORE",value:5,takenAt:"2026-12-23T08:00:00Z"}]});
  assert.deepEqual(rows.slice(0,6).map(r=>[r.key,r.value]),[["complaint","Fever"],["since","3 days"],["danger","None"],["medicine","Paracetamol"],["pregnant","No\nThe patient walked in"],["pain","5 / 10"]]);
  assert.equal(rows.at(-1).value,"Seen again");
 }
 const bare=triageRows({narrative:"Fever and cough.",arrivalReason:"Fever",addenda:[],observations:[]});
 assert.deepEqual(bare.map(r=>[r.key,r.value]),[["complaint","Fever"],["since",null],["danger",null],["medicine",null],["pregnant",null],["pain",null],["free","Fever and cough."]]);
 assert.equal(triageAnswers("Fever and cough.").free,"Fever and cough.");
});

test("the page holds the drawn cards in the drawn order and the six drawn steps",()=>{
 const page=read("components/consultation/ConsultationOnePage.tsx");
 assert.ok(page.includes('{triage}{vitals}{safety}</div>\n    <div className="cv1-col">{history}{diagnosis}</div>\n    <div className="cv1-col">{prescription}{laboratory}{imaging}{bloodCard}{sendBar}</div>'));
 for(const x of ['"Review"','"History & exam"','"Lab & imaging"','"Results"','"Diagnosis & prescription"','"Finish"','"Revue"','"Terminer"','aria-current={i===step?"step":undefined}',"data-step-next","data-step-back"])assert.ok(page.includes(x),x);
 const pick=read("components/consultation/SearchPick.tsx");
 for(const x of ['role="combobox"','role="listbox"','"ArrowDown"','"Enter"','"Escape"',"aria-activedescendant"])assert.ok(pick.includes(x),x);
});
test("the page sends through the forms' own commands and keeps imaging, blood and prescribing questions",()=>{
 const page=read("components/consultation/ConsultationOnePage.tsx"),forms=read("components/consultation/ConsultationDrawers.tsx");
 assert.ok(page.includes("desk.lab.send()")&&page.includes("desk.dx.send()")&&page.includes('if(scans){p.openForm("img")')&&page.includes('p.openForm("rx")')&&page.includes("onPick={p.openBlood}"));
 assert.doesNotMatch(page,/method:"POST"|localStorage|sessionStorage/);
 assert.ok(forms.includes("await note.flush()")&&!forms.includes('operation:"note.create_draft"'),"the form and the page write one note");
});
test("finishing waits for the note; a refused signature finishes nothing",()=>{
 const src=read("components/encounters/EncounterOverview.tsx");
 assert.ok(src.includes('if(!await noteKept()){setNoteStop("kept");return;}'));
 assert.ok(src.includes('if(!signed){setNoteStop("signed");return;}'));
 assert.ok(src.includes("<DeceasedNote patient={visit.patient}"));
});
test("a chosen tab stays navy under the pointer, over the drawn sheet's button rule",()=>{
 assert.ok(read("components/dashboards/kit/kit.module.css").includes('.tabs.tabs .tab[aria-selected="true"]:hover{background-color:var(--navy);color:var(--surface)}'));
});

test("the diagnosis search uses the hospital's ICD-10 list and says plainly when it is not loaded",()=>{
 const list=read("components/consultation/use-icd10.ts"),page=read("components/consultation/ConsultationOnePage.tsx"),drawers=read("components/consultation/ConsultationDrawers.tsx");
 assert.ok(list.includes('"code-systems"')&&list.includes('"concepts"')&&list.includes("icd10Of("));
 // Not loaded and not readable are two different sentences, in both languages; neither is shown as "nothing matches".
 for(const w of ["ICD-10 list is not loaded yet","n’est pas encore chargée","ICD-10 list could not be read","n’a pas pu être lue"])assert.ok(list.includes(w),w);
 assert.match(list,/rows:"failed"/);
 assert.ok(page.includes("onQuery={dxList.find}")&&page.includes("listState(dxList.rows)")&&page.includes("data-dx-source"));
 // One search for the page and the form.
 assert.equal((drawers+page).match(/useIcd10\(/g).length,1);
});
test("accepting a handover takes over responsibility, awaited results and unfinished consultations",()=>{
 const src=read("components/dashboards/doctor/drawn/DoctorHandover.tsx");
 for(const x of ["encounter.join_team","encounter.change_responsible",'"/accept"','"/offer"','"TAKE_OVER"'])assert.ok(src.includes(x),x);
 // A colleague may still be with the patient: the consultations are never ticked beforehand.
 assert.match(src,/useState\(\{answer:true,results:true,tickets:false\}\)/);
});
