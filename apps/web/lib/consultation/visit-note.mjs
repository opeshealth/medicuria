/**
 * The doctor's own note of one visit, written on the consultation page and saved as it is typed (2-doctor.html: "Saved as you type. This text
 * is the note"). No React here, so the rules can be tested on their own:
 * - "saved" is said only when the service confirmed every change. A lost reply keeps the same command, and the retry repeats it unchanged, so
 *   nothing is recorded twice; text typed meanwhile is sent after it.
 * - The doctor's open draft of this visit is continued; a new draft is created only when there is something to write.
 * - When the visit moved on (another member of staff worked on it), the note is read again. Unchanged: the saving goes on. Changed elsewhere:
 *   nothing is overwritten and the doctor chooses which text stays.
 */
export const NOTE_FIELDS=["title","history","examination","assessment","plan"];
const SECTIONS=["history","examination","assessment","plan"];
/** The service's own limits for a title and for one section. */
export const NOTE_LIMITS={title:160,history:4096,examination:4096,assessment:4096,plan:4096};
const empty=()=>({title:"",history:"",examination:"",assessment:"",plan:""});
/** The text as the service keeps it: plain line ends, no control characters, no blanks around. */
export const kept=text=>String(text??"").replace(/\r\n?/g,"\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g,"").trim();
const same=(a,b)=>NOTE_FIELDS.every(k=>kept(a[k])===kept(b[k]));

/** What still has to be sent so that the stored note says what the page says, one command at a time. */
export function noteChanges({noteId,created,fields,base,confidential,baseConfidential}){
 const steps=[];
 for(const key of NOTE_FIELDS){
  const now=kept(fields[key]),was=kept(base[key]);
  if(now===was)continue;
  if(key==="title"){if(now)steps.push({operation:"note.title_draft",inputs:{noteId,title:now},key});}
  else if(now)steps.push({operation:"note.set_section",inputs:{noteId,section:key,text:now},key});
  else steps.push({operation:"note.remove_section",inputs:{noteId,section:key},key});
 }
 if(confidential!==baseConfidential)steps.push({operation:"note.mark_confidential",inputs:{noteId,confidential:String(confidential)},key:"confidential"});
 if(!created&&steps.length)steps.unshift({operation:"note.create_draft",inputs:{noteId},key:"create"});
 return steps;
}

/**
 * @param io `read(path)` and `send(body)` answer {status,body} (status 0 = no answer); `staff()` the signed-in person; `newId()` a new id;
 *           `later(fn,ms)` starts a timer and returns its cancel.
 */
export function createVisitNote(io,{delay=2500,retry=15000}={}){
 let s={phase:"loading",fields:empty(),confidential:false,noteId:null,created:false,dirty:false,refusal:null,secondReview:false,savedAt:null,/** A signature is on its way or its answer was lost: the text no longer changes. */signing:false};
 let base=empty(),baseConfidential=false,revision=null,loaded=false,pending=null,running=null,cancel=null,remote=null,closed=false;
 const listeners=new Set();
 const put=change=>{s={...s,...change};for(const l of listeners)l();};
 const steps=()=>noteChanges({noteId:s.noteId,created:s.created,fields:s.fields,base,confidential:s.confidential,baseConfidential});
 const isDirty=()=>pending!==null||steps().length>0;
 const refuse=(status,code="")=>{put({phase:"failed",dirty:isDirty(),signing:pending?.step.key==="sign",refusal:{kind:status>=400&&status<500?"refused":"unknown",status,code}});return false;};
 const later=ms=>{cancel?.();cancel=io.later(()=>{cancel=null;void flush();},ms);};
 const codeOf=b=>b&&typeof b==="object"?String(b.code??b.error??""):"";
 const revisionIn=r=>r.status===200&&Number.isSafeInteger(r.body?.data?.revision)&&r.body.data.revision>=0?r.body.data.revision:null;

 /** A note and the visit's revision that belong together: the revision is read before and after, so old text is never paired with a newer one. */
 async function readNote(id,first=null){
  let status=0;
  for(let i=0;i<3;i++){
   // `first`: this read of the visit was already on its way before the note was looked for; only a repeated round asks again.
   const before=await(i===0&&first||io.read("summary")),a=revisionIn(before);
   if(a===null)return {status:before.status===200?0:before.status};
   // No note to compare with: one read of the visit gives the revision.
   if(!id)return {status:200,revision:a,note:null};
   const n=await io.read("notes/"+id);
   if(n.status!==200)return {status:n.status};
   const after=await io.read("summary"),b=revisionIn(after);
   if(b===null)return {status:after.status===200?0:after.status};
   if(a!==b){status=409;continue;}
   const d=n.body?.data;
   if((!d||d.id!==id||typeof d.status!=="string"))return {status:0};
   return {status:200,revision:b,note:id?{status:d.status,confidential:d.confidential===true,secondReview:d.secondReviewRequired===true,
    fields:{...empty(),title:String(d.title??""),...Object.fromEntries(SECTIONS.map(k=>[k,String(d.sections?.[k]??"")]))}}:null};
  }
  return {status};
 }
 async function ownDraft(){
  let after="";const me=String(io.staff()??"").toLowerCase();
  for(let page=0;page<20;page++){
   const r=await io.read("note-index?limit=100"+(after?"&afterId="+encodeURIComponent(after):"")),list=r.body?.data?.notes;
   if(r.status!==200||!Array.isArray(list))return {status:r.status===200?0:r.status};
   const mine=me?list.find(n=>n.status==="DRAFT"&&!n.parent&&String(n.author).toLowerCase()===me):null;
   if(mine)return {status:200,id:mine.id};
   after=typeof r.body.data.nextId==="string"?r.body.data.nextId:"";
   if(!after)break;
  }
  return {status:200,id:null};
 }
 async function load(){
  if(loaded&&(isDirty()||s.phase==="conflict"))return true;
  if(!loaded)put({phase:"loading",refusal:null});
  // The visit's revision and the list of its notes are asked for together; the writing area opens when both are here.
  const visit=io.read("summary"),found=await ownDraft();
  if(found.status!==200)return loaded?true:refuse(found.status);
  const r=await readNote(found.id,visit);
  if(r.status!==200)return loaded?true:refuse(r.status);
  // Typed while a re-read was on its way: the page's text stays, the next saving sorts it out.
  if(loaded&&isDirty())return true;
  const typed=s.fields,had=!loaded&&!same(typed,base);
  revision=r.revision;loaded=true;
  if(!r.note||r.note.status!=="DRAFT"){base=empty();baseConfidential=false;put({noteId:io.newId(),created:false,secondReview:false,fields:had?typed:empty(),confidential:had?s.confidential:false,phase:had?"dirty":"ready",refusal:null});}
  else if(had&&!same(typed,r.note.fields)){remote=r.note;put({noteId:found.id,created:true,secondReview:r.note.secondReview,phase:"conflict",refusal:null});}
  else{base=r.note.fields;baseConfidential=r.note.confidential;put({noteId:found.id,created:true,secondReview:r.note.secondReview,fields:{...r.note.fields},confidential:r.note.confidential,phase:"ready",refusal:null});}
  put({dirty:isDirty()});
  return s.phase!=="conflict";
 }
 /** One command. true: confirmed. false: said on the page. null: the visit moved on and the note is unchanged, so the step is sent again. */
 async function send(step,again){
  if(!pending)pending={step,body:{commandId:io.newId(),expectedRevision:revision,operation:step.operation,inputs:step.inputs}};
  const p=pending,r=await io.send(p.body),next=r.body?.revision;
  if(r.status>=200&&r.status<300&&Number.isSafeInteger(next)&&(next===p.body.expectedRevision+1||r.body.replay===true&&next>p.body.expectedRevision)){
   pending=null;revision=next;
   if(p.step.key==="create")put({created:true});
   else if(p.step.key==="confidential")baseConfidential=p.step.inputs.confidential==="true";
   else if(p.step.key!=="sign")base={...base,[p.step.key]:p.step.inputs.title??p.step.inputs.text??""};
   return true;
  }
  if(r.status<400||r.status>=500){p.unsure=true;refuse(r.status,codeOf(r.body));return false;} // no certain answer: the same command stays for the retry
  // The sign-in ended while an earlier answer is still missing: the same command stays, so signing in again repeats it and records nothing twice.
  if(r.status===401&&p.unsure){refuse(401,codeOf(r.body));return false;}
  pending=null;
  if(r.status!==409||!again){refuse(r.status,codeOf(r.body));return false;}
  const now=await readNote(s.created?s.noteId:null);
  if(now.status!==200){refuse(now.status);return false;}
  revision=now.revision;
  if(!s.created||now.note.status==="DRAFT"&&same(now.note.fields,base)&&now.note.confidential===baseConfidential)return null;
  remote=now.note;put({phase:"conflict",dirty:true});return false;
 }
 async function run(){
  cancel?.();cancel=null;
  if(!loaded&&!await load())return false;
  if(s.phase==="conflict")return false;
  if(s.phase==="signed")return true;
  for(let tries=0;;){
   const step=pending?.step??steps()[0];
   if(!step)break;
   put({phase:"saving",refusal:null,dirty:true});
   const ok=await send(step,tries<4);
   if(ok===false){if(s.phase==="failed"&&s.refusal?.kind==="unknown"&&!closed)later(retry);return false;}
   if(ok===null)tries++;
   else if(step.key==="sign"){put({phase:"signed",dirty:false,signing:false,refusal:null});return true;}
  }
  put({phase:s.created?"saved":"ready",dirty:false,refusal:null,savedAt:s.phase==="saving"?io.now?.()??null:s.savedAt});
  return true;
 }
 /** Everything written is sent now. Resolves true only when the service confirmed it all (or there was nothing to send). */
 function flush(){
  if(running)return running.then(()=>isDirty()&&s.phase!=="failed"&&s.phase!=="conflict"?flush():!isDirty()&&s.phase!=="failed"&&s.phase!=="conflict");
  running=run().finally(()=>{running=null;});
  return running;
 }
 return {
  get:()=>s,
  subscribe:l=>{listeners.add(l);return()=>{listeners.delete(l);};},
  /** Opens or re-reads the note; text not yet saved is never replaced. */
  open:()=>{if(running)return running;running=load().finally(()=>{running=null;});return running;},
  set(change,{save=true}={}){
   if(s.phase==="signed"||s.signing)return;
   const {confidential,...fields}=change;
   put({fields:{...s.fields,...fields},...(confidential===undefined?{}:{confidential})});
   const dirty=loaded?isDirty():true;
   put({dirty,...(s.phase==="conflict"||s.phase==="loading"||s.phase==="saving"?{}:{phase:dirty?"dirty":s.created?"saved":"ready"})});
   if(save&&dirty&&s.phase!=="conflict")later(delay);
  },
  flush,
  /** After a change made elsewhere: keep this page's text, or take the stored one. */
  async resolve(which){
   if(s.phase!=="conflict"||!remote)return false;
   const r=remote;remote=null;
   if(r.status!=="DRAFT"){ // signed or withdrawn elsewhere: what is written here goes into a new note, never over the signed one
    base=empty();baseConfidential=false;put({noteId:io.newId(),created:false,...(which==="stored"?{fields:empty(),confidential:false}:{})});
   }else{base=r.fields;baseConfidential=r.confidential;if(which==="stored")put({fields:{...r.fields},confidential:r.confidential});}
   put({phase:isDirty()?"dirty":s.created?"saved":"ready",dirty:isDirty()});
   return flush();
  },
  /** Signs the draft after saving it. Only the service decides; a note that needs a second person is not signed from here. */
  async sign(){
   if(!await flush())return false;
   if(s.phase==="signed")return true;
   if(!s.created)return false;
   put({signing:true});
   for(let tries=0;tries<4;tries++){
    const ok=await send({operation:"note.sign",inputs:{noteId:s.noteId},key:"sign"},tries<3);
    if(ok){put({phase:"signed",dirty:false,signing:false,refusal:null});return true;}
    if(ok===false)break;
   }
   if(!pending)put({signing:false});
   return false;
  },
  /** A signed note is closed; what is written next belongs to a new note. */
  another(){if(s.phase!=="signed")return;base=empty();baseConfidential=false;put({fields:empty(),confidential:false,noteId:io.newId(),created:false,phase:"ready",secondReview:false,savedAt:null});},
  /** The page is left: what is written is sent at once and stays in memory until it is confirmed. */
  leave(){if(s.dirty)void flush();},
  close(){closed=true;cancel?.();cancel=null;listeners.clear();},
 };
}
