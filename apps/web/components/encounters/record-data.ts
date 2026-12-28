"use client";
/**
 * Parsers and reads for the consultation detail page and the single patient record. Everything here is read from endpoints that exist
 * today; a field a service does not return is null, and the page says "Not connected" for it. Nothing is guessed or typed in.
 */
import {useEffect,useMemo,useState} from "react";
import {inChart} from "../../lib/patients/chart-of.mjs";
import {comesInPages,everyPage} from "../../lib/clinical/vitals-line.mjs";
import {stateLabel} from "../../lib/clinical/server-message";
import {labUnreleased} from "../../lib/dashboards/doctor.mjs";
import {orderTests} from "../../lib/consultation/lab-test-names.mjs";
import {plainCode} from "../../lib/dashboards/plain-code";

export const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const str=(v:unknown)=>typeof v==="string"&&v.trim()?v.trim():"";
export type Row=Record<string,unknown>;

/** The first of these keys that holds a staff id; null when the service sends none. */
export function actorOf(o:Row,keys:readonly string[]):string|null{for(const k of keys){const v=str(o[k]);if(UUID.test(v))return v.toLowerCase();}return null;}
/** The first of these keys that holds a time. */
export function timeOf(o:Row,keys:readonly string[]):string|null{for(const k of keys){const v=str(o[k]);if(v&&Number.isFinite(Date.parse(v)))return v;}return null;}
export function listOf(body:unknown,keys:readonly string[]):Row[]|null{
 const pick=(v:unknown)=>Array.isArray(v)?v.filter((x):x is Row=>!!x&&typeof x==="object"):null;
 if(Array.isArray(body))return pick(body);
 if(body&&typeof body==="object"){
  for(const k of keys){const l=pick((body as Row)[k]);if(l)return l;}
  // The visit reads (audit, note index, observations) come inside {resource, patientId, encounterId, data}.
  const data=(body as Row).data;
  if(data&&typeof data==="object"&&!Array.isArray(data))for(const k of keys){const l=pick((data as Row)[k]);if(l)return l;}
 }
 return null;
}

/** State codes the shared word list does not hold: note review, stopped prescription, imaging lifecycle and the side that owns a referral. */
const MORE_STATES:Record<string,readonly [string,string]>={REVIEW:["In review","En relecture"],DISCONTINUED:["Stopped","Arrêté"],SCHEDULED:["Scheduled","Programmé"],ACQUIRED:["Images taken","Images réalisées"],
 REFERRING:["Sending side","Côté demandeur"],RECEIVING:["Receiving side","Côté destinataire"]};
/** A stored code in the words of the page's language; a code is never shown as it is stored. */
export function codeWords(code:string,lang:"en"|"fr"):string{
 const own=MORE_STATES[code.trim().toUpperCase()];
 return own?own[lang==="fr"?1:0]:stateLabel(code,lang);
}

export type AuditRow={revision:number;operation:string;at:string;actor:string|null};
/** GET /api/clinical/longitudinal/{patient}/{visit}/audit: { history:[{revision,operation,at,digest,actor?}] }. */
export function parseAudit(body:unknown):AuditRow[]|null{
 const rows=listOf(body,["history"]);
 if(!rows)return null;
 return rows.map(r=>({revision:Number(r.revision)||0,operation:str(r.operation),at:str(r.at),actor:actorOf(r,["actor","actorId"])})).filter(r=>r.operation&&r.at);
}
export type StepKey="arrival"|"start"|"vitals"|"note"|"signoff"|"admission"|"discharge"|"triage";
/** Which drawn step an operation of the encounter's audit chain belongs to. */
export function stepOf(op:string):StepKey|null{
 if(op==="encounter.checkin")return "arrival";
 if(/^encounter\.(assign_clinician|change_responsible|activate|join_team)$/.test(op))return "start";
 if(/^triage\.(record|assess|complete|assessment\.record|record_assessment)/.test(op))return "triage";
 if(op.startsWith("observation"))return "vitals";
 if(/^note\.(create_draft|write_draft)$/.test(op))return "note";
 if(/^note\.(sign|sign_amendment|cosign)$/.test(op))return "signoff";
 if(/^encounter\.(request_admission|admission\.approve|approve_admission)$/.test(op))return "admission";
 if(/^encounter\.(discharge\.authorize|authorize_discharge|submit_discharge_plan)$/.test(op))return "discharge";
 return null;
}

/** `author` and `signedAt` are null for a service that does not send them. */
export type NoteRef={id:string;status:string;title:string;confidential:boolean;author:string|null;signedAt:string|null};
export function parseNoteIndex(body:unknown):NoteRef[]|null{
 const rows=listOf(body,["notes"]);
 return rows?rows.filter(r=>UUID.test(str(r.id))).map(r=>({id:str(r.id),status:str(r.status),title:str(r.title),confidential:r.confidential===true,author:actorOf(r,["author","authorId"]),signedAt:timeOf(r,["signedAt"])})):null;
}
/** True when the visit has more notes than the index page holds, so the page can say so. */
export function moreNotes(body:unknown):boolean{
 const b=body&&typeof body==="object"?body as Row:null,d=b?.data&&typeof b.data==="object"?b.data as Row:b;
 return typeof d?.nextId==="string";
}
export type NoteBody={author:string|null;signer:string|null;signedAt:string|null;title:string;status:string;body:string;sections:Record<string,string>};
export function parseNote(body:unknown):NoteBody|null{
 const d=body&&typeof body==="object"?((body as Row).data&&typeof (body as Row).data==="object"?(body as Row).data as Row:body as Row):null;
 if(!d||typeof d.body!=="string")return null;
 const sections:Record<string,string>={};
 if(d.sections&&typeof d.sections==="object")for(const [k,v] of Object.entries(d.sections as Row))if(typeof v==="string"&&v.trim())sections[k]=v.trim();
 return {author:actorOf(d,["author","authorId"]),signer:actorOf(d,["signer","signerId"]),signedAt:timeOf(d,["signedAt"]),title:str(d.title),status:str(d.status),body:d.body as string,sections};
}

export type Diagnosis={id:string;code:string;display:string;status:string;certainty:string;recordedBy:string|null;recordedAt:string|null};
export function parseDiagnoses(body:unknown):Diagnosis[]|null{
 const rows=listOf(body,["diagnoses","items"]);
 return rows?rows.map(r=>({id:str(r.diagnosisId)||str(r.id),code:str(r.code),display:str(r.display)||str(r.text)||"—",status:str(r.status)||"ACTIVE",certainty:str(r.certainty),
  recordedBy:actorOf(r,["recordedBy","enteredBy","authorId","createdBy"]),recordedAt:timeOf(r,["recordedAt","createdAt","enteredAt"])})):null;
}

/** "500 mg" from a FHIR Quantity; empty when the order carries none. */
const quantity=(v:unknown)=>{const q=v&&typeof v==="object"?v as Row:null;return q&&(typeof q.value==="number"||str(q.value))?(String(q.value)+" "+(str(q.unit)||str(q.code))).trim():"";};
const firstRow=(v:unknown):Row|null=>Array.isArray(v)&&v[0]&&typeof v[0]==="object"?v[0] as Row:null;
/** The code of a FHIR CodeableConcept (its text or display when it has one). */
const coded=(v:unknown)=>{const c=v&&typeof v==="object"?v as Row:null,k=firstRow(c?.coding);return str(c?.text)||str(k?.display)||str(k?.code);};

/** How a medicine is taken, from the order's own FHIR dosage instruction (GET /api/medication/proxy/detail/{order}); empty strings when it is not there. */
export type Dosage={dose:string;frequency:string;route:string};
export function parseDosage(body:unknown):Dosage|null{
 if(!body||typeof body!=="object")return null;
 const fhir=(body as Row).fhir as Row|undefined,d=firstRow(fhir?.dosageInstruction),timing=d?.timing&&typeof d.timing==="object"?d.timing as Row:null;
 return {dose:quantity(firstRow(d?.doseAndRate)?.doseQuantity),frequency:coded(timing?.code),route:coded(d?.route)};
}
export type Med={orderId:string;encounterId:string;medication:string;status:string;prescriber:string|null;at:string|null};
export function parseMeds(body:unknown):Med[]|null{
 const rows=listOf(body,["items","orders"]);
 return rows?rows.map(o=>{
  const fhir=o.fhir&&typeof o.fhir==="object"?o.fhir as Row:null,ref=fhir?.medicationReference&&typeof fhir.medicationReference==="object"?fhir.medicationReference as Row:null;
  return {orderId:str(o.orderId)||str(o.id),encounterId:str(o.encounterId).toLowerCase(),medication:str(o.medication)||str(ref?.display)||str(o.productCode)||"—",status:str(o.status),
   prescriber:actorOf(o,["prescriberId","prescribedBy"]),at:timeOf(o,["orderedAt","createdAt","updatedAt"])};
 }).filter(o=>UUID.test(o.orderId)):null;
}
export type Dispense={by:string|null;at:string|null;status:string};
export function parseDispenses(body:unknown):Dispense[]|null{
 const rows=listOf(body,["dispenses","items"]);
 return rows?rows.map(d=>({by:actorOf(d,["handedOverBy","dispensedBy","pharmacistId"]),at:timeOf(d,["handedOverAt","dispensedAt","updatedAt"]),status:str(d.status)})):null;
}

export type LabOrder={orderId:string;encounterId:string;tests:string;status:string;by:string|null;at:string|null;/** The laboratory validated something it has not released yet. */unreleased:boolean};
export function parseLabOrders(body:unknown):LabOrder[]|null{
 const rows=listOf(body,["orders","items"]);
 return rows?rows.map(o=>{
  // The service sends testNames in the order of testCodes; a name it did not send leaves the code.
  const names=orderTests({testCodes:o.testCodes,tests:o.tests}).map((x,k)=>x.name||(Array.isArray(o.testNames)&&Array.isArray(o.testCodes)&&o.testNames.length===o.testCodes.length?str(o.testNames[k]):"")||plainCode(x.code)).filter(Boolean).join(", ");
  return {orderId:str(o.orderId)||str(o.id),encounterId:str(o.encounterId).toLowerCase(),tests:names||"—",status:str(o.status),by:actorOf(o,["orderingClinicianId","requestedBy","orderedBy","createdBy"]),at:timeOf(o,["requestedAt","createdAt"]),unreleased:labUnreleased(o)};
 }).filter(o=>UUID.test(o.orderId)):null;
}
export type LabResult={test:string;value:string;by:string|null;at:string|null;status:string;interpretation:string;/** The row as sent, for the words on a value no critical limit was compared with. */raw:Row};
export function parseLabResults(body:unknown):LabResult[]|null{
 const rows=listOf(body,["results","items"]);
 return rows?rows.map(r=>({test:str(r.analyteCode)||str(r.testCode)||"—",value:(r.valueNumeric!=null?String(r.valueNumeric):str(r.valueText)||str(r.value)||"—")+(str(r.unit)?" "+str(r.unit):""),
  by:actorOf(r,["verifiedBy","verifierId"]),at:timeOf(r,["verifiedAt"]),status:str(r.status),interpretation:str(r.interpretation),raw:r})).filter(r=>r.status==="VERIFIED")
  // The reviewed answer of an outside laboratory is a result of the order too, in their own words and with their name.
  .concat((listOf(body,["outsideResults"])??[]).map(r=>({test:str(r.testText)||"—",value:(str(r.resultText)||"—")+(str(r.outsideLabName)?" ("+str(r.outsideLabName)+")":""),by:null,at:timeOf(r,["reviewedAt"]),status:"VERIFIED",interpretation:"",raw:{}}))):null;
}

export type Imaging={requestId:string;encounterId:string;patientId:string;study:string;state:string;requestedBy:string|null;requestedAt:string|null;by:string|null;at:string|null;critical:boolean};
export function parseImaging(requests:unknown,results:unknown,patient:string):Imaging[]|null{
 const req=listOf(requests,["items","requests"]),res=listOf(results,["items","results"]);
 if(!req&&!res)return null;
 const mine=(r:Row)=>inChart({patientId:str(r.patientId)||str(r.patient_id),chartPatientId:r.chartPatientId},patient);
 const done=new Map<string,Row>();for(const r of (res??[]).filter(mine))done.set(str(r.requestId)||str(r.request_id),r);
 return (req??[]).filter(mine).map(r=>{const id=str(r.requestId)||str(r.request_id),v=done.get(id);return {requestId:id,encounterId:(str(r.encounterId)||str(r.encounter_id)).toLowerCase(),patientId:patient,
  study:str(r.procedureDisplay)||str(r.procedure_display)||str(r.procedureCode)||"—",state:str(r.lifecycleState)||str(r.lifecycle_state)||str(r.status),
  requestedBy:actorOf(r,["requesterId","requester_id","requestedBy"]),requestedAt:timeOf(r,["createdAt","created_at","requestedAt"]),
  by:v?actorOf(v,["verifiedBy","authorId","reportedBy"]):null,at:v?timeOf(v,["verifiedAt","verified_at"]):null,critical:v?(v.criticalFinding===true||v.critical_finding===true):false};});
}

/** `patientId` is the record the visit was written on: another one than the chart's when that record was merged into it. */
export type Visit={encounterId:string;patientId:string;stage:string;startedAt:string|null};
export function parseVisits(body:unknown,patient:string):Visit[]|null{
 const rows=listOf(body,["items"]);
 return rows?rows.filter(x=>inChart(x,patient)&&UUID.test(str(x.encounterId)))
  .map(x=>({encounterId:str(x.encounterId).toLowerCase(),patientId:str(x.patientId).toLowerCase(),stage:str(x.stage),startedAt:timeOf(x,["startedAt","updatedAt"])}))
  .sort((a,b)=>(Date.parse(b.startedAt??"")||0)-(Date.parse(a.startedAt??"")||0)):null;
}

/** The measurements shown per visit: the service's code and the column it fills. */
export const VISIT_VITALS=[["BODY_TEMPERATURE","temp"],["BP_SYSTOLIC","sys"],["BP_DIASTOLIC","dia"],["HEART_RATE","pulse"],["SPO2_ROOM_AIR","spo2"],["SPO2_ON_OXYGEN","spo2"],["BODY_WEIGHT","weight"]] as const;
export type VitalRow={at:string}&Record<string,string>;
/** One row per moment of measurement, newest first; `urls` are the reads of VISIT_VITALS in the same order. A rejected or replaced value is left out. */
export function vitalRows(reads:Record<string,FetchState>,urls:readonly string[]):VitalRow[]{
 const by=new Map<string,Record<string,string>>();
 VISIT_VITALS.forEach(([code,col],i)=>{const s=urls[i]?reads[urls[i]]:undefined;if(s?.phase!=="ready")return;
  for(const o of listOf(s.body,["observations"])??[]){const at=timeOf(o,["measuredAt"]);if(!at||/^(REJECTED|INVALIDATED|CORRECTED|SUPERSEDED)/.test(str(o.status)))continue;
   const row=by.get(at)??{};row[col]=str(o.value)+(str(o.unit)&&col!=="temp"?" "+str(o.unit):"")+(code==="SPO2_ON_OXYGEN"?" (O₂)":"");by.set(at,row);}});
 return [...by].sort((a,b)=>Date.parse(b[0])-Date.parse(a[0])).map(([at,v])=>({...v,at}));
}

const listName=(address:string)=>address.includes("/observations")?"observations":address.includes("/note-index")?"notes":"history";
export type FetchState={phase:"reading"|"ready"|"denied"|"failed";body:unknown};
/** The lists of a visit that come in pages are read to their end (vitals-line.mjs), each address once per page; one that was not read in full is "failed".
 *  One GET per address otherwise, all at once; a refusal or a failure is said as such, never as an empty list. */
export function useReads(urls:readonly (string|null)[]):Record<string,FetchState>{
 const key=urls.filter(Boolean).join("\n");
 const [out,setOut]=useState<Record<string,FetchState>>({});
 useEffect(()=>{
  const wanted=key?key.split("\n"):[];
  const c=new AbortController();
  setOut(prev=>Object.fromEntries(wanted.map(u=>[u,prev[u]??{phase:"reading" as const,body:null}])));
  for(const u of wanted)void (async()=>{
   const one=async(address:string):Promise<FetchState>=>{try{
    const r=await fetch(address,{method:"GET",headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store",redirect:"error",signal:c.signal});
    if(r.status===401||r.status===403||r.status===404)return {phase:"denied",body:null};
    if(r.ok)return {phase:"ready",body:await r.json()};
   }catch{/* failed */}return {phase:"failed",body:null};};
   let next:FetchState;
   if(comesInPages(u)){
    let refused=false;
    const rows=await everyPage(u,async a=>{const page=await one(a);refused=page.phase==="denied";return page.body;});
    next=rows?{phase:"ready",body:{data:{[listName(u)]:rows}}}:{phase:refused?"denied":"failed",body:null};
   }else next=await one(u);
   if(!c.signal.aborted)setOut(prev=>({...prev,[u]:next}));
  })();
  return()=>c.abort();
 },[key]);
 return out;
}
/** The read of one address, parsed; "failed" when the answer does not have the expected shape. */
export function useParsed<T>(reads:Record<string,FetchState>,url:string|null,parse:(b:unknown)=>T|null):{phase:"off"|"reading"|"ready"|"denied"|"failed";data:T|null}{
 const r=url?reads[url]:undefined;
 return useMemo(()=>{
  if(!url)return {phase:"off" as const,data:null};
  if(!r||r.phase==="reading")return {phase:"reading" as const,data:null};
  if(r.phase!=="ready")return {phase:r.phase,data:null};
  const d=parse(r.body);
  return d===null?{phase:"failed" as const,data:null}:{phase:"ready" as const,data:d};
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[url,r]);
}
