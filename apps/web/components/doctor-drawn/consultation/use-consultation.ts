"use client";
/**
 * Reads and commands of the drawn consultation (2-doctor.html <ONE>). No new endpoint and no business rule: every call is one the existing
 * consultation chart and its drawers already make (ConsultationOverview, ConsultationDrawers, NoteWorkbench, EncounterOverview, LabResultSteps,
 * ImagingWorkbench), through the same BFF proxies. The services decide (permissions, consultation point, allergy, interaction and dose checks);
 * this file only sends what the doctor chose and reports what the service answered.
 *
 * Retries are never duplicates: each intent keeps its command id until a definite answer (intentIds), the note keeps one command id per
 * step and expected revision, and the queue COMPLETE keeps the command whose reply was lost (same rules as the drawers and the chart).
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {bff,csrfHeader,newIntentKey,uuid} from "../../../lib/clinical-bff";
import {intentIds,uuidV4} from "../../../lib/uuid";
import {allergyCall} from "../../../lib/allergies/client";
import {medicationCall} from "../../../lib/medication/client";
import {sendToPharmacy} from "../../../lib/medication/send-to-pharmacy.mjs";
import {imaging} from "../../../lib/imaging/client";
import {call as contentCall} from "../../../lib/content/client";
import {orderTests,testNameMap} from "../../../lib/consultation/lab-test-names.mjs";
import {QUEUE_API,postQueueAction} from "../../../lib/consultation/queue-client";
import {queueCommand,sendQueueCommand,type QueueCommand} from "../../../lib/consultation/queue-commands.mjs";
import {ticketToFinish} from "../../../lib/consultation/consultation-progress.mjs";
import {announceQueueChanged} from "../../../lib/billing-and-cashier/queue-events";
import {noteRevision,outcome,fromResult,idFrom,type Outcome} from "../../consultation/drawer-commands";

export type Visit={patient:string;encounter:string;ticketId?:string|null;triageEntryId?:string|null};
export type Phase="loading"|"ready"|"login"|"denied"|"unavailable";
export type Triage={signed:boolean;arrivalReason:string|null;narrative:string|null;observations:{code:string;value:string|number;unit:string|null;takenAt:string}[]};
export type Allergy={label:string;high:boolean};
export type Sections={history:string;examination:string;plan:string;assessment:string};
export type LabLine={orderId:string;testCode:string;name:string;status:string;results:{analyte:string;value:string;unit:string;range:string;flag:string}[];reportId:string|null;acknowledged:boolean};
export type ImgLine={requestId:string;name:string;state:string;versionId:string|null;critical:boolean;acknowledged:boolean};
export type Dx={diagnosisId:string;code:string;display:string;status:string};
export type CatalogItem={key:string;name:string;group:string;raw:Record<string,unknown>};
export type Catalog={state:"loading"|"ok"|"failed";items:CatalogItem[]};

const READ_MS=20000;
const str=(v:unknown)=>typeof v==="string"?v:"";
const obj=(v:unknown)=>(v&&typeof v==="object"&&!Array.isArray(v)?v:{}) as Record<string,unknown>;
const list=(v:unknown,keys:string[])=>{if(Array.isArray(v))return v.map(obj);const o=obj(v);for(const k of keys)if(Array.isArray(o[k]))return (o[k] as unknown[]).map(obj);return null;};
async function getJson(url:string,signal?:AbortSignal):Promise<{status:number;body:unknown}>{
 try{const r=await fetch(url,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal});let body:unknown=null;try{body=await r.json();}catch{}return {status:r.status,body};}
 catch{return {status:0,body:null};}
}
async function postJson(url:string,body:unknown):Promise<{status:number;body:unknown}>{
 try{const r=await fetch(url,{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify(body)});
  let b:unknown=null;try{b=await r.json();}catch{}return {status:r.status,body:b};}catch{return {status:0,body:null};}
}

/** Composes the note body the service requires before review and signature from the drawn fields; empty parts are left out. */
export function composeBody(s:Sections,labels:{history:string;examination:string;assessment:string;plan:string}):string{
 return ([["history",s.history],["examination",s.examination],["assessment",s.assessment],["plan",s.plan]] as const)
  .filter(([,v])=>v.trim()).map(([k,v])=>labels[k]+": "+v.trim()).join("\n\n").slice(0,8192);
}

export function useConsultation(visit:Visit,me:string|null){
 const base=`/api/clinical/longitudinal/${encodeURIComponent(visit.patient)}/${encodeURIComponent(visit.encounter)}/`;
 const [phase,setPhase]=useState<Phase>("loading"),[attempt,setAttempt]=useState(0);
 const [stage,setStage]=useState("");
 const [allergies,setAllergies]=useState<{state:"unread"|"ok"|"failed";items:Allergy[]}>({state:"unread",items:[]});
 const [triage,setTriage]=useState<Triage|"none"|"failed"|null>(null);
 const [note,setNote]=useState<{id:string;status:string;sections:Sections}|null>(null);
 const [signedNote,setSignedNote]=useState(false);
 const [dx,setDx]=useState<Dx[]|null>(null);
 const [lab,setLab]=useState<LabLine[]|null|"failed">(null);
 const [img,setImg]=useState<ImgLine[]|null|"failed">(null);
 const [rxSent,setRxSent]=useState<{orderId:string;name:string;status:string}[]>([]);
 const [names,setNames]=useState<Record<string,string>>({});
 const revision=useRef<number|null>(null);

 const readResults=useCallback(async(signal?:AbortSignal)=>{
  const [lr,ireq,ires]=await Promise.all([getJson("/api/lab/proxy/patients/"+encodeURIComponent(visit.patient)+"/orders",signal),
   getJson("/api/imaging/proxy/worklists/requests",signal),getJson("/api/imaging/proxy/worklists/results",signal)]);
  if(signal?.aborted)return;
  const orders=lr.status===200?list(lr.body,["orders","items"]):null;
  if(!orders)setLab("failed");
  else{
   const mine=orders.filter(o=>str(o.encounterId).toLowerCase()===visit.encounter.toLowerCase()&&(str(o.patientId)===""||str(o.patientId).toLowerCase()===visit.patient.toLowerCase()));
   const lines:LabLine[]=[];
   await Promise.all(mine.map(async o=>{
    const orderId=str(o.orderId)||str(o.id);if(!uuid.test(orderId))return;
    const [rr,rp]=await Promise.all([getJson("/api/lab/proxy/orders/"+orderId+"/results",signal),getJson("/api/lab/proxy/orders/"+orderId+"/reports",signal)]);
    const results=rr.status===200?list(rr.body,["results","items"])??[]:[];
    const reports=rp.status===200?list(rp.body,["reports","items"])??[]:[];
    const latest=reports.sort((a,b)=>Number(b.reportVersion??0)-Number(a.reportVersion??0))[0];
    for(const t of orderTests(o)){
     const verified=results.filter(r=>str(r.status)==="VERIFIED"&&(str(r.testCode)===t.code||!str(r.testCode)));
     lines.push({orderId,testCode:t.code,name:t.name,status:str(o.status),reportId:latest?str(latest.reportId)||null:null,acknowledged:!!(latest&&str(latest.acknowledgedAt)),
      results:verified.map(r=>({analyte:str(r.analyteCode)||t.code,value:r.valueNumeric!=null?String(r.valueNumeric):str(r.valueText)||str(r.value)||"—",unit:str(r.unit),
       range:str(r.referenceRange)||[str(r.referenceLow),str(r.referenceHigh)].filter(Boolean).join(" – "),flag:str(r.interpretation)}))});
    }
   }));
   setLab(lines);
  }
  if(ireq.status!==200&&ires.status!==200){setImg("failed");return;}
  const reqs=(list(ireq.body,["items","requests"])??[]).filter(x=>(str(x.patientId)||str(x.patient_id)).toLowerCase()===visit.patient.toLowerCase()&&(str(x.encounterId)||str(x.encounter_id)).toLowerCase()===visit.encounter.toLowerCase());
  const res=list(ires.body,["items","results"])??[];
  setImg(reqs.map(x=>{const id=str(x.requestId)||str(x.request_id);const r=res.find(y=>(str(y.requestId)||str(y.request_id))===id);
   return {requestId:id,name:str(x.procedureDisplay)||str(x.procedure_display)||"—",state:str(x.lifecycleState)||str(x.lifecycle_state)||str(x.status),
    versionId:r?str(r.versionId)||str(r.version_id)||null:null,critical:r?.criticalFinding===true||r?.critical_finding===true,acknowledged:!!(r&&(str(r.acknowledgedAt)||str(r.acknowledged_at)))};}));
 },[visit.patient,visit.encounter]);

 useEffect(()=>{
  if(!uuid.test(visit.patient)||!uuid.test(visit.encounter)){setPhase("denied");return;}
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),READ_MS),signal=controller.signal;
  let live=true;
  void (async()=>{
   const sum=await getJson(base+"summary",signal);
   if(!live)return;
   const b=obj(sum.body),data=obj(b.data);
   if(sum.status!==200||str(b.patientId)!==visit.patient||str(b.encounterId)!==visit.encounter||typeof data.stage!=="string"){
    setPhase(sum.status===401?"login":sum.status===403||sum.status===404?"denied":"unavailable");return;}
   revision.current=Number.isSafeInteger(data.revision)?data.revision as number:null;setStage(data.stage as string);setPhase("ready");
   // Allergies: the patient banner's own read. "Unread" is never shown as no allergy.
   void allergyCall<{assessmentState:string;entries:{substance:{display?:string;text?:string};clinicalStatus:string;verificationStatus:string;criticality?:string}[]}>("GET","summary/"+visit.patient).then(r=>{
    if(!live)return;
    if(r.ok&&r.data&&typeof r.data.assessmentState==="string")setAllergies({state:"ok",items:(r.data.entries??[]).filter(e=>e.clinicalStatus==="active"&&e.verificationStatus!=="refuted"&&e.verificationStatus!=="entered-in-error")
     .map(e=>({label:e.substance.display||e.substance.text||"—",high:String(e.criticality).toLowerCase()==="high"}))});
    else setAllergies({state:"failed",items:[]});
   });
   // Triage: by queue ticket from the queue, else by visit (same reads as QueueTriageRecord).
   const tUrl=visit.triageEntryId?QUEUE_API+"/"+visit.triageEntryId+"/triage":QUEUE_API+"/encounter/"+visit.encounter.toLowerCase()+"/triage";
   void getJson(tUrl,signal).then(r=>{if(!live)return;const v=obj(r.body);
    if(r.status===200&&Array.isArray(v.observations)&&(!str(v.patientId)||str(v.patientId).toLowerCase()===visit.patient.toLowerCase()))setTriage(v as unknown as Triage);
    else setTriage(r.status===404||r.status===403?"none":"failed");});
   // The doctor's own note on this visit: the latest unsigned one restores the drawn fields; a signed one means the consultation was signed.
   void getJson(base+"note-index",signal).then(async r=>{
    const notes=list(obj(obj(r.body).data).notes,[])??[];
    for(const n of [...notes].reverse()){
     const id=str(n.id);if(!uuid.test(id))continue;
     const d=await getJson(base+"notes/"+id,signal);const nd=obj(obj(d.body).data);
     if(!live||d.status!==200||(me&&str(nd.author)!==me))continue;
     const status=str(nd.status);
     if(status==="SIGNED"||status==="AMENDED"){setSignedNote(true);continue;}
     if(status==="ENTERED_IN_ERROR")continue;
     const s=obj(nd.sections);
     setNote({id,status,sections:{history:str(s.history),examination:str(s.examination),plan:str(s.plan),assessment:str(s.assessment)}});break;
    }
   });
   void bff<{diagnoses?:unknown}>("diagnoses","GET","lineage/"+visit.encounter.toLowerCase()).then(r=>{
    if(!live)return;
    const rows=r.ok?list(r.data,["diagnoses","items"]):null;
    setDx(rows?rows.map(d=>({diagnosisId:str(d.diagnosisId)||str(d.id),code:str(d.code),display:str(d.display)||str(d.text),status:str(d.status)||"ACTIVE"})):[]);
   });
   void bff<{versions?:unknown}>("lab","GET","config/TEST").then(r=>{if(live&&r.ok)setNames(testNameMap(r.data?.versions));});
   void medicationCall<unknown>("GET","patientOrders/"+encodeURIComponent(visit.patient)).then(r=>{
    if(!live||!r.ok)return;
    const rows=(list(r.data,["items","orders"])??[]).filter(o=>str(o.encounterId).toLowerCase()===visit.encounter.toLowerCase());
    setRxSent(rows.map(o=>({orderId:str(o.orderId)||str(o.id),name:str(o.medication)||str(obj(obj(o.fhir).medicationReference).display)||str(o.productCode),status:str(o.status)})));
   });
   await readResults(signal);
  })().finally(()=>clearTimeout(timer));
  return()=>{live=false;clearTimeout(timer);controller.abort();};
 },[base,visit.patient,visit.encounter,visit.triageEntryId,me,attempt,readResults]);

 // Results arrive by themselves: the visit's orders are read again every 30 seconds while the page is open.
 useEffect(()=>{if(phase!=="ready")return;const t=setInterval(()=>{void readResults();},30000);return()=>clearInterval(t);},[phase,readResults]);

 /* ---------- note: create, sections, body (one command id per step and expected revision) ---------- */
 const notePending=useRef(new Map<string,{commandId:string;expected:number}>());
 const noteCmd=useCallback(async(operation:string,inputs:Record<string,string>):Promise<Outcome<number>>=>{
  if(revision.current===null){
   const s=await getJson(base+"summary");const d=obj(obj(s.body).data);
   if(s.status!==200||!Number.isSafeInteger(d.revision))return s.status>=400&&s.status<500?{kind:"refused",status:s.status,code:""}:{kind:"unknown",status:s.status};
   revision.current=d.revision as number;
  }
  const key=operation+" "+JSON.stringify(inputs);
  const pending=notePending.current.get(key)??{commandId:uuidV4(),expected:revision.current};
  notePending.current.set(key,pending);
  const r=await postJson(base+"commands",{commandId:pending.commandId,expectedRevision:pending.expected,operation,inputs});
  const o=outcome(r.status,r.body,noteRevision(pending.expected));
  if(o.kind==="unknown")return o;
  notePending.current.delete(key);
  if(o.kind==="refused"){if(o.status===409)revision.current=null;return o;}
  revision.current=o.value;return o;
 },[base]);
 const saved=useRef<Sections|null>(null);
 useEffect(()=>{if(note)saved.current=note.sections;},[note]);
 const saveNote=useCallback(async(s:Sections,bodyText:string):Promise<Outcome<string>>=>{
  let id=note?.id??null;
  if(!id){
   const fresh=uuidV4();
   const o=await noteCmd("note.create_draft",{noteId:fresh});
   if(o.kind!=="saved")return o;
   id=fresh;setNote({id,status:"DRAFT",sections:{history:"",examination:"",plan:"",assessment:""}});saved.current={history:"",examination:"",plan:"",assessment:""};
  }
  for(const k of ["history","examination","assessment","plan"] as const){
   const v=s[k].trim().slice(0,4096);
   if(v===(saved.current?.[k]??"").trim()||!v)continue;
   const o=await noteCmd("note.set_section",{noteId:id,section:k,text:v});
   if(o.kind!=="saved")return o;
   saved.current={...(saved.current??s),[k]:v};
  }
  if(bodyText.trim()){const o=await noteCmd("note.write_draft",{noteId:id,body:bodyText});if(o.kind!=="saved")return o;}
  setNote(n=>n?{...n,sections:{...s}}:n);
  return {kind:"saved",value:id};
 },[note,noteCmd]);

 /* ---------- orders ---------- */
 const intents=useRef(intentIds());
 const orderLab=useCallback(async(tests:string[]):Promise<Outcome<string>>=>{
  const order={patientId:visit.patient.toLowerCase(),encounterId:visit.encounter.toLowerCase(),priority:"ROUTINE",tests:[...tests]};
  const intent="lab "+JSON.stringify(order),commandId=intents.current.id(intent);
  const r=await bff<unknown>("lab","POST","orders",{body:{commandId,...order},idempotencyKey:commandId});
  intents.current.settle(intent,r.status);
  const o=fromResult(r,idFrom("id"));if(o.kind==="saved")announceQueueChanged();return o;
 },[visit.patient,visit.encounter]);
 const orderImaging=useCallback(async(exam:Record<string,unknown>,display:string,question:string,screening:{outcome:string;answers:Record<string,string>}):Promise<Outcome<string>>=>{
  const request={patientId:visit.patient.toLowerCase(),encounterId:visit.encounter.toLowerCase(),procedureSystem:"LOCAL",procedureCode:str(exam.refCode),procedureDisplay:display.slice(0,200),
   modalityCode:str(exam.modalityCode),priority:"ROUTINE",indication:question.trim(),contrastRequired:false,screeningOutcome:screening.outcome,screeningAnswers:screening.answers};
  const intent="img "+JSON.stringify(request),commandId=intents.current.id(intent);
  const r=await imaging<unknown>("POST","requests",{commandId,...request});
  intents.current.settle(intent,r.status);
  const o=fromResult(r,idFrom("requestId"));if(o.kind==="saved")announceQueueChanged();return o;
 },[visit.patient,visit.encounter]);
 /** One prescription: the saved draft is authorised straight away so the pharmacy sees it; the service runs the allergy, interaction and dose checks. */
 const prescribe=useCallback(async(order:Record<string,unknown>):Promise<{kind:"sent";orderId:string}|{kind:"held";orderId:string;reason:string}|{kind:"failed";outcome:Outcome<unknown>}>=>{
  const body={patientId:visit.patient.toLowerCase(),encounterId:visit.encounter.toLowerCase(),...order};
  const intent="rx "+JSON.stringify(body),commandId=intents.current.id(intent);
  const r=await medicationCall<unknown>("POST","draft",{commandId,...body});
  intents.current.settle(intent,r.status);
  const o=fromResult(r,idFrom("orderId"));
  if(o.kind!=="saved")return {kind:"failed",outcome:o};
  const sent=await sendToPharmacy(medicationCall,o.value,intents.current.id("rxsend "+o.value));
  announceQueueChanged();
  return sent.sent?{kind:"sent",orderId:o.value}:{kind:"held",orderId:o.value,reason:sent.reason};
 },[visit.patient,visit.encounter]);
 const recordDx=useCallback(async(code:string,display:string):Promise<Outcome<string>>=>{
  const body={patientId:visit.patient.toLowerCase(),codeSystem:"ICD-10",code,display,certainty:"CONFIRMED",role:"PRIMARY"};
  const intent="dx "+visit.encounter+" "+JSON.stringify(body),commandId=intents.current.id(intent);
  const r=await bff<unknown>("diagnoses","POST","record/"+visit.encounter.toLowerCase(),{body:{commandId,...body},idempotencyKey:commandId});
  intents.current.settle(intent,r.status);
  return fromResult(r,idFrom("diagnosisId"));
 },[visit.patient,visit.encounter]);
 /** Acknowledge every verified, not yet acknowledged result of this visit (laboratory report, imaging report version). */
 const acknowledge=useCallback(async(note?:string):Promise<boolean>=>{
  const labs=Array.isArray(lab)?[...new Set(lab.filter(l=>l.reportId&&!l.acknowledged).map(l=>l.reportId as string))]:[];
  const imgs=Array.isArray(img)?img.filter(i=>i.versionId&&!i.acknowledged).map(i=>i.versionId as string):[];
  let ok=true;
  for(const id of labs){const intent="ack lab "+id,commandId=intents.current.id(intent);
   const r=await bff<unknown>("lab","POST","reports/"+id+"/acknowledge",{body:{commandId,...(note?.trim()?{note:note.trim().slice(0,400)}:{})},idempotencyKey:commandId});
   intents.current.settle(intent,r.status);if(!r.ok)ok=false;}
  for(const id of imgs){const intent="ack img "+id,commandId=intents.current.id(intent);
   const r=await imaging<unknown>("POST","reports/"+id+"/acknowledge",{commandId});intents.current.settle(intent,r.status);if(!r.ok)ok=false;}
  await readResults();return ok;
 },[lab,img,readResults]);
 /** Note signature, as drawn: the author signs the draft alone; where the hospital switched on notes.signing_requires_second_review (V509) the service
  *  refuses a draft and signs only a note another clinician marked ready. The service decides; a refusal is returned, never shown as signed. */
 const sign=useCallback(async(id:string,status:string):Promise<{signed:boolean;outcome?:Outcome<number>}>=>{
  if(status!=="READY"&&status!=="DRAFT")return {signed:false};
  const o=await noteCmd("note.sign",{noteId:id});
  if(o.kind==="saved"){setSignedNote(true);setNote(null);return {signed:true};}
  return {signed:false,outcome:o};
 },[noteCmd]);
 const admit=useCallback(async(reason:string):Promise<Outcome<number>>=>{
  if(revision.current===null){const s=await getJson(base+"summary");const d=obj(obj(s.body).data);if(s.status===200&&Number.isSafeInteger(d.revision))revision.current=d.revision as number;}
  if(revision.current===null)return {kind:"unknown",status:0};
  const intent="admit "+reason,commandId=intents.current.id(intent),expected=revision.current;
  const r=await postJson(base+"adt-commands",{commandId,expectedRevision:expected,operation:"encounter.request_admission",inputs:{reason:reason.trim().slice(0,1024)}});
  intents.current.settle(intent,r.status);
  const o=outcome(r.status,r.body,noteRevision(expected));if(o.kind==="saved")revision.current=o.value;else if(o.kind==="refused"&&o.status===409)revision.current=null;return o;
 },[base]);
 /** Finishing: the queue ticket's current revision is read, COMPLETE is sent; a lost reply repeats the same command (never twice). */
 const kept=useRef<QueueCommand|null>(null);
 const finish=useCallback(async(ticketId:string):Promise<"done"|"gone"|"failed">=>{
  let command=kept.current?.entryId===ticketId?kept.current:null;
  if(!command){
   const q=await getJson(QUEUE_API);
   const t=ticketToFinish(q.status===200?q.body:null,ticketId);
   if(t.kind==="gone"&&obj(q.body).truncated!==true)return "gone";
   if(t.kind!=="ready")return "failed";
   command=queueCommand(t,"COMPLETE",newIntentKey());
  }
  kept.current=command;const sent=command;
  const o=await sendQueueCommand(sent,body=>postQueueAction(sent.entryId,body));
  if(o.kind==="unreachable")return "failed";
  kept.current=null;return o.kind==="done"?"done":"failed";
 },[]);
 return {phase,stage,allergies,triage,note,signedNote,dx,lab,img,rxSent,names,retry:()=>setAttempt(n=>n+1),readResults,
  saveNote,orderLab,orderImaging,prescribe,recordDx,acknowledge,sign,admit,finish};
}

/* ---------- catalogues (the hospital's governed lists; nothing clinical is written here) ---------- */
function useOnce<T>(read:()=>Promise<T>,initial:T):T{const [v,setV]=useState<T>(initial);useEffect(()=>{let live=true;void read().then(x=>{if(live)setV(x);});return()=>{live=false;};},[]);return v;}// eslint-disable-line react-hooks/exhaustive-deps
const plainCode=(c:string)=>c.replaceAll("_"," ").toLowerCase().replace(/^./,x=>x.toUpperCase());
/** Laboratory tests of the active catalogue (M11 config/TEST), grouped by specimen type. */
export function useLabCatalog(lang:"en"|"fr"):Catalog{
 return useOnce<Catalog>(async()=>{const r=await bff<{versions?:unknown}>("lab","GET","config/TEST");
  if(!r.ok||!Array.isArray(r.data?.versions))return {state:"failed" as const,items:[]};
  const items=(r.data.versions as unknown[]).map(obj).filter(v=>str(v.status)==="ACTIVE"&&Array.isArray(v.requiredAnalytes)&&(v.requiredAnalytes as unknown[]).length>0)
   .map(v=>({key:str(v.testCode),name:str(v.display)||str(v.testCode),group:plainCode(str(v.specimenTypeCode)||(lang==="fr"?"Autres":"Other")),raw:v}));
  return {state:"ok" as const,items};},{state:"loading",items:[]});
}
/** Imaging examinations the hospital offers (M30 stock list), grouped by modality, with the approved safety-screening protocols. */
export function useImagingCatalog(lang:"en"|"fr"):Catalog&{protocols:Record<string,Record<string,unknown>>|null}{
 return useOnce<Catalog&{protocols:Record<string,Record<string,unknown>>|null}>(async()=>{
  const [r,p]=await Promise.all([contentCall<{items:Record<string,unknown>[]}>("GET","stock-list/imaging/offered"),imaging<{items?:{configKey:string;status?:string;content?:Record<string,unknown>}[]}>("GET","config/screening-protocols")]);
  const protocols=p.ok&&Array.isArray(p.data?.items)?Object.fromEntries(p.data.items.filter(x=>!x.status||x.status==="ACTIVE").map(x=>[x.configKey,x.content??{}])):null;
  if(!r.ok)return {state:"failed" as const,items:[],protocols};
  return {state:"ok" as const,protocols,items:r.data.items.map(e=>({key:str(e.refCode),name:(lang==="fr"&&str(e.examFr))||str(e.examEn),group:str(e.modality),raw:e}))};
 },{state:"loading",items:[],protocols:null});
}
/** Approved formulary entries (M30), grouped by route. */
export function useFormulary():Catalog{
 return useOnce<Catalog>(async()=>{
  try{const r=await fetch("/api/content/proxy/formulary?status=APPROVED&size=100",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
   const v=r.ok?await r.json() as {items?:Record<string,unknown>[]}:null;
   if(!v||!Array.isArray(v.items))return {state:"failed" as const,items:[]};
   return {state:"ok" as const,items:v.items.map(e=>({key:str(e.id),name:str(e.productDisplayEn)||str(e.productCode),group:str(e.route)||"—",raw:e}))};
  }catch{return {state:"failed" as const,items:[]};}
 },{state:"loading",items:[]});
}
/** Coded values (unit, route, frequency) from the published code systems of M30: system name, then its concepts. */
export type CodeSystem={id:string;systemUri:string;name:string};
let systemsRead:Promise<CodeSystem[]|null>|null=null;
export function readCodeSystems(){
 return systemsRead??=(async()=>{try{const r=await fetch("/api/content/proxy/code-systems?size=100",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
  const v=r.ok?await r.json() as {items?:(CodeSystem&{effectiveVersion:unknown})[]}:null;return v&&Array.isArray(v.items)?v.items.filter(s=>s.effectiveVersion):null;}catch{return null;}})()
  .then(v=>{if(!v)systemsRead=null;return v;});
}
export async function readConcepts(systemId:string):Promise<{code:string;displayEn:string;displayFr:string|null}[]|null>{
 try{const r=await fetch("/api/content/proxy/concepts?size=100&systemId="+encodeURIComponent(systemId),{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
  const v=r.ok?await r.json() as {items?:{code:string;displayEn:string;displayFr:string|null}[]}:null;return v&&Array.isArray(v.items)?v.items:null;}catch{return null;}
}
