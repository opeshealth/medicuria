"use client";
import {RotateCw} from "lucide-react";
import {useCallback,useEffect,useState} from "react";
import {showTime} from "../../lib/facility-profile";
import {stateLabel} from "../../lib/clinical/server-message";
import {Field} from "../dashboards/kit/Form";
import {uuid} from "../../lib/specialty/client";

/**
 * Pickers for the specialty episode forms (W4-05): staff choose a referral, a receiving facility or an owning
 * record from what the owning service returns for THIS patient. No reference is ever typed. When a list cannot be
 * read, the picker says so and offers Retry; it never falls back to a free-text identifier.
 * The owning services keep their own access checks; the specialty service re-confirms every link with the owner.
 */
type Locale="en"|"fr";
export type Option={value:string;label:string};
type Load={kind:"idle"|"loading"|"ready"|"denied"|"failed";options:Option[]};
const T={
 en:{choosePatient:"Choose the patient first.",loading:"Loading…",denied:"Your role cannot read this list. Ask your administrator.",failed:"The list could not be loaded. Nothing was changed.",
  retry:"Retry",none:"None",noReferral:"No referral is on record for this patient.",noFacility:"No receiving facility is on record for this patient's referrals.",
  noRecord:"No record of this type is on record for this patient in this department.",unsupported:"Records from this department cannot be chosen here yet, so they cannot be linked from this screen.",
  referralOf:"Referral of",facilityOf:"Facility receiving the referral of",labOrder:"Laboratory order of",labResult:"Laboratory result of",theatre:"Theatre case",chooseOwner:"Choose the department first."},
 fr:{choosePatient:"Choisissez d’abord le patient.",loading:"Chargement…",denied:"Votre rôle ne permet pas de lire cette liste. Adressez-vous à votre administrateur.",failed:"La liste n’a pas pu être chargée. Rien n’a été modifié.",
  retry:"Réessayer",none:"Aucune",noReferral:"Aucune orientation n’est enregistrée pour ce patient.",noFacility:"Aucun établissement d’accueil n’est enregistré pour les orientations de ce patient.",
  noRecord:"Aucun dossier de ce type n’est enregistré pour ce patient dans ce service.",unsupported:"Les dossiers de ce service ne peuvent pas encore être choisis ici ; ils ne peuvent donc pas être liés depuis cet écran.",
  referralOf:"Orientation du",facilityOf:"Établissement d’accueil de l’orientation du",labOrder:"Demande de laboratoire du",labResult:"Résultat de laboratoire du",theatre:"Intervention",chooseOwner:"Choisissez d’abord le service."}
} as const;
type Rec=Record<string,unknown>;
const str=(v:unknown)=>typeof v==="string"?v:"";
const listOf=(body:unknown,keys:string[]):Rec[]|null=>{
 if(Array.isArray(body))return body.filter((x):x is Rec=>!!x&&typeof x==="object");
 if(body&&typeof body==="object")for(const k of keys){const v=(body as Rec)[k];if(Array.isArray(v))return v.filter((x):x is Rec=>!!x&&typeof x==="object");}
 return null;
};
class ReadError extends Error{constructor(public status:number){super("read_failed");}}
async function read(path:string,signal:AbortSignal):Promise<unknown>{
 const r=await fetch(path,{method:"GET",headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal});
 if(r.status!==200)throw new ReadError(r.status);
 return r.json();
}
/** The patient's referrals, newest first. Shared by the referral and the receiving-facility pickers. */
async function referralsOf(patient:string,signal:AbortSignal):Promise<Rec[]>{
 const list=listOf(await read("/api/referrals/proxy/list?limit=100",signal),["items"]);
 if(!list)throw new ReadError(503);
 return list.filter(r=>str(r.patient_ref).toLowerCase()===patient.toLowerCase()&&uuid.test(str(r.id))).sort((a,b)=>str(b.created_at).localeCompare(str(a.created_at)));
}
const day=(v:unknown)=>{const s=str(v);return s?showTime(s):"—";};
/** Reads the choices of a list, and keeps "refused" apart from "failed". */
function useOptions(key:string,loader:((signal:AbortSignal)=>Promise<Option[]>)|null){
 const [state,setState]=useState<Load>({kind:"idle",options:[]});
 const [attempt,setAttempt]=useState(0);
 useEffect(()=>{
  if(!loader){setState({kind:"idle",options:[]});return;}
  const controller=new AbortController();
  setState({kind:"loading",options:[]});
  loader(controller.signal).then(options=>{if(!controller.signal.aborted)setState({kind:"ready",options});},
   (e:unknown)=>{if(controller.signal.aborted)return;const st=e instanceof ReadError?e.status:0;setState({kind:st===401||st===403?"denied":"failed",options:[]});});
  return()=>controller.abort();
  // The key names everything the loader depends on.
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[key,attempt]);
 return {state,retry:useCallback(()=>setAttempt(n=>n+1),[])};
}
/** A choice list with its loading, empty and failed states. */
function PickerField({id,label,lang,value,onChange,state,retry,emptyText,idleText,required,optional}:{id:string;label:string;lang:Locale;value:string;onChange:(v:string)=>void;
 state:Load;retry:()=>void;emptyText:string;idleText:string;required?:boolean;optional?:boolean}){
 const t=T[lang];
 const note=state.kind==="idle"?idleText:state.kind==="loading"?t.loading:state.kind==="denied"?t.denied:state.kind==="failed"?t.failed:state.options.length===0?emptyText:"";
 // A value that is no longer offered (other patient, list changed) is dropped, never sent.
 useEffect(()=>{if(value&&state.kind==="ready"&&!state.options.some(o=>o.value===value))onChange("");},[value,state,onChange]);
 return <div>
  <Field label={label} lang={lang} required={required} optional={optional} hint={note||undefined}>
   <select id={id} value={state.options.some(o=>o.value===value)?value:""} disabled={state.kind!=="ready"||state.options.length===0} onChange={e=>onChange(e.target.value)}>
    <option value="">{optional?t.none:"—"}</option>{state.options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}
   </select>
  </Field>
  {state.kind==="failed"&&<button type="button" className="button button-secondary" onClick={retry}><RotateCw aria-hidden="true"/>{t.retry}</button>}
 </div>;
}
/** The patient's referral that this episode answers (optional). */
export function ReferralPicker({id,patient,value,onChange,lang,label}:{id:string;patient:string;value:string;onChange:(v:string)=>void;lang:Locale;label:string}){
 const t=T[lang];const ok=uuid.test(patient);
 const {state,retry}=useOptions("ref:"+patient+":"+lang,ok?async signal=>(await referralsOf(patient,signal)).map(r=>({value:str(r.id),
  label:`${t.referralOf} ${day(r.created_at)} · ${stateLabel(r.reason_code,lang)} · ${stateLabel(r.status,lang)}`})):null);
 return <PickerField id={id} label={label} lang={lang} value={value} onChange={onChange} state={state} retry={retry} emptyText={t.noReferral} idleText={t.choosePatient} optional/>;
}
/** A receiving facility named on one of the patient's referrals (optional). No facility directory exists, so no other facility can be chosen. */
export function TransferFacilityPicker({id,patient,value,onChange,lang,label}:{id:string;patient:string;value:string;onChange:(v:string)=>void;lang:Locale;label:string}){
 const t=T[lang];const ok=uuid.test(patient);
 const {state,retry}=useOptions("fac:"+patient+":"+lang,ok?async signal=>{
  const seen=new Map<string,Option>();
  for(const r of await referralsOf(patient,signal)){const f=str(r.recipient_facility).toLowerCase();if(uuid.test(f)&&!seen.has(f))seen.set(f,{value:f,label:`${t.facilityOf} ${day(r.created_at)} · ${stateLabel(r.reason_code,lang)}`});}
  return [...seen.values()];
 }:null);
 return <PickerField id={id} label={label} lang={lang} value={value} onChange={onChange} state={state} retry={retry} emptyText={t.noFacility} idleText={t.choosePatient} optional/>;
}
/** Department + record type pairs that can be chosen from a list today. Every other pair is shown as not available. */
export const PICKABLE:Record<string,string[]>={M11:["ORDER","RESULT"],M14:["ORDER"],M16:["REFERRAL"]};
export function pickable(owner:string,kind:string){return (PICKABLE[owner]??[]).includes(kind);}
/** Records of the patient in the module that owns them (referral, laboratory, theatre), offered as choices. */
async function ownerRecords(owner:string,kind:string,patient:string,lang:Locale,signal:AbortSignal):Promise<Option[]>{
 const t=T[lang];
 if(owner==="M16")return (await referralsOf(patient,signal)).map(r=>({value:str(r.id),label:`${t.referralOf} ${day(r.created_at)} · ${stateLabel(r.reason_code,lang)} · ${stateLabel(r.status,lang)}`}));
 if(owner==="M11"){
  const orders=listOf(await read("/api/lab/proxy/patients/"+encodeURIComponent(patient)+"/orders",signal),["orders","items"]);
  if(!orders)throw new ReadError(503);
  // A specialty record links to orders of this record only, not to those of a record merged into it.
  const valid=orders.filter(o=>(!str(o.patientId)||str(o.patientId).toLowerCase()===patient.toLowerCase())&&uuid.test(str(o.orderId)||str(o.id)));
  if(kind==="ORDER")return valid.map(o=>({value:(str(o.orderId)||str(o.id)).toLowerCase(),label:`${t.labOrder} ${day(o.requestedAt)} · ${stateLabel(o.status,lang)}`}));
  const out:Option[]=[];
  for(const o of valid.slice(0,20)){
   const list=listOf(await read("/api/lab/proxy/orders/"+encodeURIComponent(str(o.orderId)||str(o.id))+"/results",signal),["results","items"])??[];
   for(const r of list){const rid=str(r.resultId)||str(r.id);if(uuid.test(rid))out.push({value:rid.toLowerCase(),label:`${t.labResult} ${day(r.enteredAt??r.recordedAt??o.requestedAt)} · ${stateLabel(r.analyteCode??r.testCode,lang)} · ${stateLabel(r.status,lang)}`});}
  }
  return out;
 }
 if(owner==="M14"){
  const [cases,procs]=await Promise.all([read("/api/operations/proxy/M14/cases?limit=100",signal),read("/api/operations/proxy/M14/config?kind=PROCEDURE",signal).catch(()=>[])]);
  const list=listOf(cases,["items"]);if(!list)throw new ReadError(503);
  const names=new Map((listOf(procs,["items"])??[]).map(c=>[str(c.code),lang==="fr"?str(c.labelFr):str(c.labelEn)]));
  return list.filter(c=>str(c.patientRef).toLowerCase()===patient.toLowerCase()&&uuid.test(str(c.caseId)))
   .map(c=>({value:str(c.caseId).toLowerCase(),label:`${t.theatre} · ${names.get(str(c.procedureCode))||stateLabel(c.procedureCode,lang)} · ${c.scheduledStart?day(c.scheduledStart):stateLabel(c.state,lang)}`}));
 }
 return [];
}
/** The owning record to link to the episode, chosen from that department's records for this patient. */
export function OwnerRecordPicker({id,owner,kind,patient,value,onChange,lang,label}:{id:string;owner:string;kind:string;patient:string;value:string;onChange:(v:string)=>void;lang:Locale;label:string}){
 const t=T[lang];const can=!!owner&&pickable(owner,kind)&&uuid.test(patient);
 const {state,retry}=useOptions(["own",owner,kind,patient,lang].join(":"),can?signal=>ownerRecords(owner,kind,patient,lang,signal):null);
 const idle=!owner?t.chooseOwner:!uuid.test(patient)?t.choosePatient:t.unsupported;
 return <PickerField id={id} label={label} lang={lang} value={value} onChange={onChange} state={state} retry={retry} emptyText={t.noRecord} idleText={idle} required/>;
}
