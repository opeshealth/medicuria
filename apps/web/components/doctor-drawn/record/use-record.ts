"use client";
/**
 * Reads and the two commands of the drawn patient record (2-doctor.html profile()). No new endpoint and no business rule: every read is one the
 * old chart (ConsultationOverview), the patient summary card, the referral list and the cashier folio already make, through the same BFF proxies.
 * Each read keeps its own phase: "denied" (the service refused this role), "failed" (no usable answer) or "ok". A failed read is never shown as
 * empty. Reads that belong to one visit use the visit opened (or, when the record was opened without one, the patient's latest visits).
 *
 * Commands: vital signs (M06 observation capture, same operations and retry rules as ObservationCapture's vitals batch) and the admission request
 * (encounter.request_admission through adt-commands, as the consultation sends it). A retry after a lost reply reuses the same command ids.
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {bff,csrfHeader,uuid} from "../../../lib/clinical-bff";
import {uuidV4,intentIds} from "../../../lib/uuid";
import {allergyCall} from "../../../lib/allergies/client";
import {medicationCall} from "../../../lib/medication/client";
import {imaging} from "../../../lib/imaging/client";
import {api as insuranceApi} from "../../../lib/insurance/client";
import {call as billingCall} from "../../../lib/billing-and-cashier/client";
import {decimalsFromCurrencyList,decimalsFor} from "../../../lib/billing-and-cashier/amount";
import {orderTests,testNameMap} from "../../../lib/consultation/lab-test-names.mjs";
import {parseCoverages} from "../../../lib/consultation/patient-summary.mjs";
import {QUEUE_API} from "../../../lib/consultation/queue-client";
import {queueAcuity} from "../../../lib/dashboards/doctor.mjs";
import {verifiedReport} from "../../../lib/imaging/radiology-report";
import {noteRevision,outcome,type Outcome} from "../../consultation/drawer-commands";

export type Phase="loading"|"ok"|"denied"|"failed";
export type Read<T>={phase:Phase;data:T|null};
export type Visit={encounterId:string;stage:string;startedAt:string|null};
export type QueueEntry={entryId:string;encounterId:string|null;priorityEn:string|null;priorityFr:string|null;urgent:boolean;queuedAt:string|null;startedBy:string|null};
export type Triage={signed:boolean;arrivalReason:string|null;observations:{code:string;value:string|number;unit:string|null;takenAt:string}[]};
export type Obs={code:string;value:string;unit:string;measuredAt:string;status:string;interpretation:string;encounter:string};
export type NoteRow={id:string;encounter:string;status:string;title:string;author:string|null;signedAt:string|null;sections:Record<string,string>;body:string};
export type Dx={id:string;code:string;display:string;status:string;encounter:string};
export type LabResult={analyte:string;value:string;unit:string;range:string;flag:string};
export type LabRow={orderId:string;encounter:string;requestedAt:string;status:string;tests:{code:string;name:string}[];results:LabResult[]|null};
export type ImgRow={requestId:string;encounter:string;name:string;state:string;versionId:string|null;critical:boolean;verifiedAt:string|null};
export type MedRow={orderId:string;encounter:string;name:string;dose:string;freq:string;route:string;status:string;updatedAt:string};
export type RefRow={id:string;to:string;reason:string;status:string;urgency:string;at:string|null};
export type ApptRow={id:string;status:string;startsAt:string|null;resource:string};
export type Placement={ward:string|null;bed:string|null;assignedAt:string|null}|"none";
export type BillLine={date:string;item:string;amountMinor:number;paid:boolean};
export type Bill={currency:string;digits:number|null;lines:BillLine[];chargesMinor:number;paidMinor:number;dueMinor:number};
export type Allergy={label:string;reaction:string};

const READ_MS=20000;
const str=(v:unknown)=>typeof v==="string"&&v.trim()?v.trim():"";
const obj=(v:unknown)=>(v&&typeof v==="object"&&!Array.isArray(v)?v:{}) as Record<string,unknown>;
const list=(v:unknown,keys:string[]):Record<string,unknown>[]|null=>{if(Array.isArray(v))return v.map(obj);const o=obj(v);for(const k of keys)if(Array.isArray(o[k]))return (o[k] as unknown[]).map(obj);return null;};
const same=(a:string,b:string)=>a.toLowerCase()===b.toLowerCase();
const phaseOf=(status:number):Phase=>status===401||status===403?"denied":"failed";
const loading=<T,>():Read<T>=>({phase:"loading",data:null});
async function getJson(url:string,signal?:AbortSignal):Promise<{status:number;body:unknown}>{
 const limit=new AbortController(),timer=setTimeout(()=>limit.abort(),READ_MS),stop=()=>limit.abort();
 signal?.addEventListener("abort",stop,{once:true});
 try{const r=await fetch(url,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal:limit.signal});
  let body:unknown=null;try{body=await r.json();}catch{}return {status:r.status,body};}
 catch{return {status:0,body:null};}
 finally{clearTimeout(timer);signal?.removeEventListener("abort",stop);}
}
async function postJson(url:string,body:unknown):Promise<{status:number;body:unknown}>{
 try{const r=await fetch(url,{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify(body)});
  let b:unknown=null;try{b=await r.json();}catch{}return {status:r.status,body:b};}catch{return {status:0,body:null};}
}
/** Dose, route and frequency of a medication order (FHIR dosage first, then the flat fields), as the old chart's formatDose reads them. */
function dosage(o:Record<string,unknown>):{dose:string;route:string;freq:string}{
 const instr=obj(Array.isArray(obj(o.fhir).dosageInstruction)?(obj(o.fhir).dosageInstruction as unknown[])[0]:null);
 const dq=obj(obj(Array.isArray(instr.doseAndRate)?(instr.doseAndRate as unknown[])[0]:null).doseQuantity);
 const coding=(v:unknown)=>obj(Array.isArray(obj(v).coding)?(obj(v).coding as unknown[])[0]:null);
 const route=coding(instr.route),freq=coding(obj(instr.timing).code);
 return {
  dose:dq.value!=null?(String(dq.value)+" "+(str(dq.code)||str(dq.unit))).trim():o.dose!=null?(String(o.dose)+" "+(str(o.doseUnit)||str(o.unitCode))).trim():"",
  route:str(route.display)||str(route.code)||str(o.route)||str(o.routeCode),
  freq:str(freq.display)||str(freq.code)||str(o.frequency)||str(o.frequencyCode)};
}
/** Vital-sign codes the record shows (the same codes the capture form and triage write). */
export const VITAL_CODES=["BODY_TEMPERATURE","BP_SYSTOLIC","BP_DIASTOLIC","HEART_RATE","SPO2_ROOM_AIR","SPO2_ON_OXYGEN","SPO2","RESPIRATORY_RATE","BODY_WEIGHT"] as const;

export function usePatientRecord(patient:string,encounter:string|null){
 const p=patient.toLowerCase();
 const [attempt,setAttempt]=useState(0);
 const [allergies,setAllergies]=useState<Read<Allergy[]>>(loading());
 const [queue,setQueue]=useState<Read<QueueEntry|null>>(loading());
 const [visits,setVisits]=useState<Read<Visit[]>>(loading());
 const [placement,setPlacement]=useState<Read<Placement>>(loading());
 const [triage,setTriage]=useState<Read<Triage|null>>(loading());
 const [obs,setObs]=useState<Read<Obs[]>>(loading());
 const [notes,setNotes]=useState<Read<NoteRow[]>>(loading());
 const [dx,setDx]=useState<Read<Dx[]>>(loading());
 const [lab,setLab]=useState<Read<LabRow[]>>(loading());
 const [img,setImg]=useState<Read<ImgRow[]>>(loading());
 const [meds,setMeds]=useState<Read<MedRow[]>>(loading());
 const [refs,setRefs]=useState<Read<RefRow[]>>(loading());
 const [appts,setAppts]=useState<Read<ApptRow[]>>(loading());
 const [bill,setBill]=useState<Read<Bill>>(loading());
 const [cover,setCover]=useState<Read<string[]>>(loading());
 /** The visit the record shows "today" for: the one it was opened from, else the queue's, else the latest visit listed. */
 const [inView,setInView]=useState<string|null>(encounter);

 useEffect(()=>{
  if(!uuid.test(p))return;
  const ctl=new AbortController(),signal=ctl.signal;let live=true;
  const ok=()=>live&&!signal.aborted;
  void (async()=>{
   // Patient-wide reads, at once.
   void allergyCall<{assessmentState:string;entries:{substance:{display?:string;text?:string};clinicalStatus:string;verificationStatus:string;reactions?:{manifestation?:{display?:string;text?:string}[]}[]}[]}>("GET","summary/"+p).then(r=>{
    if(!ok())return;
    if(r.ok&&r.data&&typeof r.data.assessmentState==="string")setAllergies({phase:"ok",data:(r.data.entries??[]).filter(e=>e.clinicalStatus==="active"&&e.verificationStatus!=="refuted"&&e.verificationStatus!=="entered-in-error")
     .map(e=>({label:e.substance?.display||e.substance?.text||"—",reaction:str(e.reactions?.[0]?.manifestation?.[0]?.display)||str(e.reactions?.[0]?.manifestation?.[0]?.text)}))});
    else setAllergies({phase:phaseOf(r.status),data:null});
   });
   void medicationCall<unknown>("GET","patientOrders/"+encodeURIComponent(p)).then(r=>{
    if(!ok())return;
    const rows=r.ok?list(r.data,["items","orders"]):null;
    if(!rows){setMeds({phase:r.ok?"failed":phaseOf(r.status),data:null});return;}
    setMeds({phase:"ok",data:rows.filter(o=>!str(o.patientId)||same(str(o.patientId),p)).map(o=>{const d=dosage(o);
     return {orderId:str(o.orderId)||str(o.id),encounter:str(o.encounterId).toLowerCase(),name:str(o.medication)||str(obj(obj(o.fhir).medicationReference).display)||str(o.productCode)||"—",
      dose:d.dose,route:d.route,freq:d.freq,status:str(o.status),updatedAt:str(o.updatedAt)};}).filter(o=>uuid.test(o.orderId))});
   });
   void (async()=>{
    const [lr,names]=await Promise.all([getJson("/api/lab/proxy/patients/"+encodeURIComponent(p)+"/orders",signal),bff<{versions?:unknown}>("lab","GET","config/TEST")]);
    if(!ok())return;
    const orders=lr.status===200?list(lr.body,["orders","items"]):null;
    if(!orders){setLab({phase:lr.status===200?"failed":phaseOf(lr.status),data:null});return;}
    const nameOf=names.ok?testNameMap(names.data?.versions) as Record<string,string>:{};
    const rows:LabRow[]=orders.filter(o=>!str(o.patientId)||same(str(o.patientId),p)).map(o=>({orderId:str(o.orderId)||str(o.id),encounter:str(o.encounterId).toLowerCase(),requestedAt:str(o.requestedAt),
     status:str(o.status),tests:(orderTests(o) as {code:string;name:string}[]).map(t=>({code:t.code,name:t.name||nameOf[t.code]||t.code})),results:null as LabResult[]|null})).filter(o=>uuid.test(o.orderId))
     .sort((a,b)=>(Date.parse(b.requestedAt)||0)-(Date.parse(a.requestedAt)||0));
    setLab({phase:"ok",data:rows});
    await Promise.all(rows.slice(0,15).map(async o=>{
     const rr=await getJson("/api/lab/proxy/orders/"+o.orderId+"/results",signal);
     const res=rr.status===200?list(rr.body,["results","items"]):null;
     o.results=res?res.filter(x=>str(x.status)==="VERIFIED").map(x=>({analyte:str(x.analyteCode)||str(x.testCode),value:x.valueNumeric!=null?String(x.valueNumeric):str(x.valueText)||str(x.value)||"—",
      unit:str(x.unit),range:str(x.referenceRange)||[str(x.referenceLow),str(x.referenceHigh)].filter(Boolean).join(" – "),flag:str(x.interpretation)})):null;
    }));
    if(ok())setLab({phase:"ok",data:[...rows]});
   })();
   void Promise.all([getJson("/api/imaging/proxy/worklists/requests",signal),getJson("/api/imaging/proxy/worklists/results",signal)]).then(([rq,rs])=>{
    if(!ok())return;
    if(rq.status!==200&&rs.status!==200){setImg({phase:phaseOf(rq.status===0?rs.status:rq.status),data:null});return;}
    const mine=(x:Record<string,unknown>)=>same(str(x.patientId)||str(x.patient_id),p);
    const res=(list(rs.body,["items","results"])??[]).filter(mine);
    const reqs=(list(rq.body,["items","requests"])??[]).filter(mine);
    const ids=new Set(reqs.map(x=>str(x.requestId)||str(x.request_id)));
    const row=(x:Record<string,unknown>,r?:Record<string,unknown>):ImgRow=>({requestId:str(x.requestId)||str(x.request_id),encounter:(str(x.encounterId)||str(x.encounter_id)).toLowerCase(),
     name:str(x.procedureDisplay)||str(x.procedure_display)||str(x.procedureCode)||"—",state:str(x.lifecycleState)||str(x.lifecycle_state)||str(x.status),
     versionId:r?str(r.versionId)||str(r.version_id)||null:null,critical:!!r&&(r.criticalFinding===true||r.critical_finding===true),verifiedAt:r?str(r.verifiedAt)||str(r.verified_at)||null:null});
    setImg({phase:"ok",data:[...reqs.map(x=>row(x,res.find(y=>(str(y.requestId)||str(y.request_id))===(str(x.requestId)||str(x.request_id))))),
     ...res.filter(y=>!ids.has(str(y.requestId)||str(y.request_id))).map(y=>({...row(y,y),state:"VERIFIED"}))]});
   });
   void getJson("/api/referrals/proxy/page?limit=50",signal).then(r=>{
    if(!ok())return;
    const rows=r.status===200?list(r.body,["items","referrals"]):null;
    if(!rows){setRefs({phase:r.status===200?"failed":phaseOf(r.status),data:null});return;}
    setRefs({phase:"ok",data:rows.filter(x=>same(str(x.patient_ref)||str(x.patientRef)||str(x.patientId),p)).map(x=>({id:str(x.id)||str(x.referralId),to:str(x.recipient_facility),reason:str(x.reason_code),
     status:str(x.status),urgency:str(x.urgency),at:str(x.updated_at)||str(x.updatedAt)||str(x.created_at)||str(x.createdAt)||null}))});
   });
   void getJson("/api/scheduling/proxy/appointments/page?limit=50",signal).then(r=>{
    if(!ok())return;
    const rows=r.status===200?list(r.body,["items","appointments"]):null;
    if(!rows){setAppts({phase:r.status===200?"failed":phaseOf(r.status),data:null});return;}
    setAppts({phase:"ok",data:rows.filter(x=>same(str(x.patient_ref)||str(x.patientRef)||str(x.patientId),p)).map(x=>({id:str(x.appointmentId)||str(x.id),status:str(x.status),
     startsAt:str(x.starts_at)||str(x.startsAt)||null,resource:str(x.resource_code)||str(x.resourceCode)||str(x.clinicCode)}))});
   });
   // The bill: the patient's open billing accounts (cashier folio list), their charges and invoices, in the hospital's currency decimals.
   void (async()=>{
    const [debt,cur]=await Promise.all([billingCall<{items?:Record<string,unknown>[]}>("GET","worklists/patient-debt",{signal,query:{kind:"ALL",limit:200}}),billingCall<unknown>("GET","config/currencies",{signal})]);
    if(!ok())return;
    if(!debt.ok||!Array.isArray(debt.data?.items)){setBill({phase:!debt.ok&&(debt.kind==="forbidden"||debt.kind==="unauthorized")?"denied":"failed",data:null});return;}
    const mine=debt.data.items.filter(x=>same(str(x.patientRef),p));
    const accounts=await Promise.all(mine.slice(0,5).map(x=>billingCall<Record<string,unknown>>("GET","accounts/"+str(x.accountId),{signal})));
    if(!ok())return;
    if(accounts.some(a=>!a.ok)){setBill({phase:"failed",data:null});return;}
    const currency=str(mine[0]?.currency);
    const digits=cur.ok?decimalsFor(decimalsFromCurrencyList(cur.data),currency):null;
    const lines:BillLine[]=[];let paid=0;
    for(const a of accounts){if(!a.ok)continue;
     const inv=list(a.data.invoices,[])??[];
     const settled=new Set(inv.filter(i=>Number(i.patientDueMinor??1)<=0&&str(i.status)==="ISSUED").map(i=>str(i.invoiceId)));
     paid+=inv.reduce((t,i)=>t+Number(i.paidMinor??0),0);
     for(const c of list(a.data.charges,[])??[]){if(str(c.status)==="REVERSED"||str(c.status)==="CANCELLED")continue;
      lines.push({date:str(c.createdAt),item:str(c.description)||str(c.chargeCode),amountMinor:Number(c.netMinor??0)+Number(c.taxMinor??0),paid:!!str(c.invoiceId)&&settled.has(str(c.invoiceId))});}
    }
    const charges=lines.reduce((t,l)=>t+l.amountMinor,0);
    setBill({phase:"ok",data:{currency,digits,lines:lines.sort((a,b)=>(Date.parse(b.date)||0)-(Date.parse(a.date)||0)),chargesMinor:charges,paidMinor:paid,
     dueMinor:mine.reduce((t,x)=>t+Number(x.outstandingDebtMinor??0),0)}});
   })();
   void Promise.all([insuranceApi<unknown[]>("GET","coverages",{query:{patientRef:p,limit:10}}),insuranceApi<unknown[]>("GET","payers",{query:{limit:100}})]).then(([rows,payers])=>{
    if(!ok())return;
    if(!rows.ok){setCover({phase:phaseOf(rows.status),data:null});return;}
    const v=parseCoverages(rows.data,payers.ok?payers.data:[]);
    setCover(v?{phase:"ok",data:v.filter(c=>(c.status??"").toUpperCase()==="ACTIVE").map(c=>c.payer??c.policyRef??"—")}:{phase:"failed",data:null});
   });

   // The queue entry (priority, when queued, who started) and the patient's visits decide which visits the visit-scoped reads cover.
   const [q,v]=await Promise.all([getJson(QUEUE_API,signal),bff<{items?:unknown}>("beds","GET","encounter-worklist-patient/"+p)]);
   if(!ok())return;
   let entry:QueueEntry|null=null;
   if(q.status===200){
    const entries=(list(q.body,["entries"])??[]).filter(e=>same(str(e.patientId),p));
    const e=(encounter&&entries.find(x=>same(str(x.encounterId),encounter)))||entries[0];
    entry=e?{entryId:str(e.entryId),encounterId:str(e.encounterId).toLowerCase()||null,priorityEn:str(e.priorityLabelEn)||null,priorityFr:str(e.priorityLabelFr)||null,
     urgent:queueAcuity(e as Parameters<typeof queueAcuity>[0])==="urgent",queuedAt:str(e.queuedAt)||null,startedBy:str(e.startedBy)||null}:null;
    setQueue({phase:"ok",data:entry});
   }else setQueue({phase:phaseOf(q.status),data:null});
   let vs:Visit[]=[];
   if(v.ok&&Array.isArray(v.data?.items)){
    vs=(v.data.items as unknown[]).map(obj).filter(x=>same(str(x.patientId),p)&&uuid.test(str(x.encounterId)))
     .map(x=>({encounterId:str(x.encounterId).toLowerCase(),stage:str(x.stage),startedAt:str(x.startedAt)||str(x.updatedAt)||null}))
     .sort((a,b)=>(Date.parse(b.startedAt??"")||0)-(Date.parse(a.startedAt??"")||0));
    setVisits({phase:"ok",data:vs});
   }else setVisits({phase:v.ok?"failed":phaseOf(v.status),data:null});
   const view=(encounter??entry?.encounterId??vs[0]?.encounterId??null)?.toLowerCase()??null;
   setInView(view);
   const scoped=[...new Set([view,...vs.map(x=>x.encounterId)].filter((x):x is string=>!!x&&uuid.test(x)))];
   const base=(enc:string)=>`/api/clinical/longitudinal/${p}/${enc}/`;

   if(!view){setPlacement({phase:"ok",data:"none"});setTriage({phase:"ok",data:null});}
   else{
    void getJson("/api/beds/proxy/placement/"+encodeURIComponent(view),signal).then(r=>{
     if(!ok())return;
     if(r.status===200){const b=obj(r.body),ward=str(b.ward)||null,bed=str(b.bed)||null;setPlacement({phase:"ok",data:ward||bed?{ward,bed,assignedAt:str(b.assignedAt)||null}:"none"});}
     else if(r.status===404)setPlacement({phase:"ok",data:"none"});else setPlacement({phase:phaseOf(r.status),data:null});
    });
    const tUrl=entry&&entry.encounterId===view?QUEUE_API+"/"+entry.entryId+"/triage":QUEUE_API+"/encounter/"+view+"/triage";
    void getJson(tUrl,signal).then(r=>{
     if(!ok())return;const b=obj(r.body);
     if(r.status===200&&Array.isArray(b.observations)&&(!str(b.patientId)||same(str(b.patientId),p)))setTriage({phase:"ok",data:b as unknown as Triage});
     else if(r.status===404)setTriage({phase:"ok",data:null});else setTriage({phase:r.status===200?"failed":phaseOf(r.status),data:null});
    });
   }
   // Vital signs: the visit in view and the two visits before it.
   void (async()=>{
    const encs=scoped.slice(0,3);if(!encs.length){setObs({phase:"ok",data:[]});return;}
    const out:Obs[]=[];let answered=0,refused=0;
    await Promise.all(encs.flatMap(enc=>VITAL_CODES.map(async code=>{
     const r=await getJson(base(enc)+"observations?code="+code+"&limit=50",signal);
     if(r.status===200){answered++;for(const o of list(obj(obj(r.body).data).observations,[])??[])out.push({code:str(o.code)||code,value:String(o.value??""),unit:str(o.unit),measuredAt:str(o.measuredAt),status:str(o.status),interpretation:str(o.interpretation),encounter:enc});}
     else if(r.status===401||r.status===403)refused++;
    })));
    if(!ok())return;
    setObs(answered?{phase:"ok",data:out.filter(o=>!/^(REJECTED|INVALIDATED|CORRECTED|SUPERSEDED|ENTERED_IN_ERROR)/.test(o.status))}:{phase:refused?"denied":"failed",data:null});
   })();
   // Notes and diagnoses of the latest visits (up to eight).
   void (async()=>{
    const encs=scoped.slice(0,8);if(!encs.length){setNotes({phase:"ok",data:[]});return;}
    const idx=await Promise.all(encs.map(async enc=>({enc,r:await getJson(base(enc)+"note-index?limit=50",signal)})));
    if(!ok())return;
    const good=idx.filter(x=>x.r.status===200);
    if(!good.length){setNotes({phase:phaseOf(idx[0].r.status),data:null});return;}
    const metas=good.flatMap(x=>(list(obj(obj(x.r.body).data).notes,[])??[]).map(n=>({enc:x.enc,id:str(n.id),status:str(n.status),title:str(n.title)}))).filter(n=>uuid.test(n.id)&&n.status!=="ENTERED_IN_ERROR");
    const rows=await Promise.all(metas.slice(0,25).map(async n=>{
     const d=await getJson(base(n.enc)+"notes/"+n.id,signal),nd=obj(obj(d.body).data);
     const sec=obj(nd.sections);
     return {id:n.id,encounter:n.enc,status:str(nd.status)||n.status,title:str(nd.title)||n.title,author:str(nd.author)||null,signedAt:str(nd.signedAt)||null,
      sections:Object.fromEntries(Object.entries(sec).filter(([,v])=>typeof v==="string")) as Record<string,string>,body:str(nd.body)} as NoteRow;
    }));
    if(ok())setNotes({phase:"ok",data:rows});
   })();
   void (async()=>{
    const encs=scoped.slice(0,8);if(!encs.length){setDx({phase:"ok",data:[]});return;}
    const rs=await Promise.all(encs.map(async enc=>({enc,r:await bff<unknown>("diagnoses","GET","lineage/"+enc)})));
    if(!ok())return;
    const good=rs.filter(x=>x.r.ok);
    if(!good.length){setDx({phase:phaseOf(rs[0].r.status),data:null});return;}
    setDx({phase:"ok",data:good.flatMap(x=>(x.r.ok?list(x.r.data,["diagnoses","items"])??[]:[]).map(d=>({id:str(d.diagnosisId)||str(d.id),code:str(d.code),display:str(d.display)||str(d.text),status:str(d.status)||"ACTIVE",encounter:x.enc})))});
   })();
  })();
  return()=>{live=false;ctl.abort();};
 },[p,encounter,attempt]);

 /* ---------- vital signs (M06 observation capture: capture_numeric, attach_source, request_verification per reading) ---------- */
 const batch=useRef<{key:string;commands:{operation:string;inputs:Record<string,string>;commandId:string;entry:number}[];next:number;revision:number|null}|null>(null);
 const recordVitals=useCallback(async(readings:{code:string;value:string;unit:string}[]):Promise<{kind:"saved";n:number}|{kind:"refused"|"partial"|"unknown"|"denied";status:number}>=>{
  if(!encounter)return {kind:"denied",status:0};
  const enc=encounter.toLowerCase(),b0=`/api/clinical/longitudinal/${p}/${enc}/`;
  const key=JSON.stringify([enc,readings]);
  if(!batch.current||batch.current.key!==key){
   const commands:{operation:string;inputs:Record<string,string>;commandId:string;entry:number}[]=[];
   const at=new Date().toISOString().replace(/\.\d+Z$/,"Z");
   readings.forEach((r,entry)=>{const observationId=uuidV4();
    for(const st of <{operation:string;inputs:Record<string,string>}[]>[{operation:"observation.capture_numeric",inputs:{observationId,code:r.code,unit:r.unit,value:r.value,measuredAt:at}},
     {operation:"observation.attach_source",inputs:{observationId,source:"MANUAL_ENTRY"}},{operation:"observation.request_verification",inputs:{observationId}}])commands.push({...st,commandId:uuidV4(),entry});});
   batch.current={key,commands,next:0,revision:null};
  }
  const b=batch.current;
  if(b.revision===null){
   const s=await getJson(b0+"summary");const d=obj(obj(s.body).data);
   if(s.status!==200||!Number.isSafeInteger(d.revision))return {kind:s.status===401||s.status===403||s.status===404?"denied":"unknown",status:s.status};
   b.revision=d.revision as number;
  }
  for(let i=b.next;i<b.commands.length;i++){
   const c=b.commands[i];
   const r=await postJson(b0+"observation-commands",{commandId:c.commandId,expectedRevision:b.revision,operation:c.operation,inputs:c.inputs});
   if(r.status===401||r.status===403||r.status===404)return {kind:"denied",status:r.status};
   if(r.status!==200){
    if(r.status>=400&&r.status<500){for(let k=i;k<b.commands.length;k++)b.commands[k]={...b.commands[k],commandId:uuidV4()};b.revision=null;}
    return {kind:r.status===0||r.status>=500?"unknown":i>0?"partial":"refused",status:r.status};
   }
   const j=obj(r.body);if(!Number.isSafeInteger(j.revision))return {kind:"unknown",status:200};
   b.revision=j.revision as number;b.next=i+1;
  }
  const n=new Set(b.commands.map(c=>c.entry)).size;batch.current=null;setAttempt(x=>x+1);return {kind:"saved",n};
 },[p,encounter]);

 /* ---------- admission request (encounter.request_admission, as the consultation sends it) ---------- */
 const intents=useRef(intentIds());
 const admit=useCallback(async(reason:string):Promise<Outcome<number>>=>{
  if(!encounter)return {kind:"refused",status:0,code:"no_visit"};
  const b0=`/api/clinical/longitudinal/${p}/${encounter.toLowerCase()}/`;
  const s=await getJson(b0+"summary");const d=obj(obj(s.body).data);
  if(s.status!==200||!Number.isSafeInteger(d.revision))return s.status>=400&&s.status<500?{kind:"refused",status:s.status,code:""}:{kind:"unknown",status:s.status};
  const expected=d.revision as number,intent="admit "+reason.trim(),commandId=intents.current.id(intent);
  const r=await postJson(b0+"adt-commands",{commandId,expectedRevision:expected,operation:"encounter.request_admission",inputs:{reason:reason.trim().slice(0,1024)}});
  intents.current.settle(intent,r.status);
  const o=outcome(r.status,r.body,noteRevision(expected));if(o.kind==="saved")setAttempt(x=>x+1);return o;
 },[p,encounter]);

 /** The verified report of one imaging request (findings, conclusion), read when its preview opens. */
 const readImagingReport=useCallback(async(requestId:string):Promise<{findings:string;impression:string;critical:boolean}|"denied"|"failed">=>{
  if(!uuid.test(requestId))return "failed";
  const r=await imaging<Record<string,unknown>>("GET","requests/"+requestId.toLowerCase());
  if(!r.ok)return r.status===401||r.status===403?"denied":"failed";
  const v=verifiedReport(r.data) as Record<string,unknown>|null;
  return v?{findings:str(v.findings),impression:str(v.impression),critical:v.criticalFinding===true}:"failed";
 },[]);

 return {allergies,queue,visits,placement,triage,obs,notes,dx,lab,img,meds,refs,appts,bill,cover,inView,
  retry:()=>setAttempt(x=>x+1),recordVitals,admit,readImagingReport};
}
