"use client";
/**
 * Case Summary card "Incidents on this case" (form "Report an incident": Kind, What happened and what was done) and the implant lines of the
 * Operation record card "Specimens and implants" (form "Implant": Implant, Lot or serial number), drawing 13-theatre.html. Read and recorded
 * through the M14 service (contracts/openapi/medicuria-m14-case-records-v1.json). Kinds are the hospital's setting. Each opened form keeps one
 * commandId, so a retry after a lost reply replays instead of recording twice.
 */
import {Clock,Plus,ShieldAlert} from "lucide-react";
import {useState} from "react";
import {facilityClock,facilityDayOf,facilityInstant,facilityZone,showTime} from "../../lib/facility-profile";
import {Empty,Table} from "../drawn-work/DrawnWork";
import {FormDialog,Kv,pick,type L} from "../drawn-work/DrawnKit";
import {w13} from "../drawn-work/words13";
import {dash} from "./theatre-data";
import {cssdError,newCommand,post,useCssd,type Programme} from "./cssd-data";

export type Incident={incidentId:string;caseId:string;kind:string;narrative:string;reportedBy:string;reportedAt:string;patientRef?:string;procedureCode?:string;roomCode?:string|null};
export type Implant={implantId:string;caseId:string;description:string;lotOrSerial:string;correctsImplantId:string|null;correctionReason:string|null;recordedBy:string;recordedAt:string;corrected:boolean;patientRef?:string;procedureCode?:string;roomCode?:string|null};
export const kindWord=(kinds:Programme[]|undefined,code:string,lang:L)=>{const k=kinds?.find(x=>x.code===code);return k?(lang==="fr"?k.fr:k.en):code;};
const refusal=(lang:L,code:string)=>code==="m14_implant_wrong_case_state"?pick(lang,"Implants are recorded once the operation has started.","Les implants s'enregistrent une fois l'intervention commencée.")
 :code==="m14_incident_kind_not_configured"?pick(lang,"This kind is not one of the hospital's incident kinds.","Ce type ne fait pas partie des types d'incident de l'hôpital."):cssdError(lang,code);

/** Incidents during an operation. The command id belongs to the open form, so a repeat is not a second incident. */
export function CaseIncidents({caseId,lang}:{caseId:string;lang:L}){
 const w=(s:string)=>w13(lang,s);
 const list=useCssd<{items:Incident[];kinds:Programme[]}>("cases/"+encodeURIComponent(caseId)+"/incidents");
 const [command,setCommand]=useState<string|null>(null);
 const rows=list.data?.items??[];
 return <>
  {list.phase==="loading"?<Empty icon={false}>{pick(lang,"Loading…","Chargement…")}</Empty>
   :list.phase!=="ready"?<Empty>{pick(lang,"The incidents of this case could not be read.","Les incidents de cette intervention n'ont pas pu être lus.")}</Empty>
   :rows.length===0?<Empty>{w("Nothing here.")}</Empty>
   :<Table caption={w("Incidents on this case")} cols={[w("Time"),w("Kind"),w("What happened and what was done")]} rows={rows.map(i=>({key:i.incidentId,urgent:true,cells:[showTime(i.reportedAt),kindWord(list.data?.kinds,i.kind,lang),i.narrative]}))}/>}
  <div className="cx-row"><button type="button" className="button-secondary b" aria-haspopup="dialog" disabled={list.phase!=="ready"} onClick={()=>setCommand(newCommand())}><ShieldAlert aria-hidden="true"/><span>{w("Report an incident")}</span></button></div>
  {command&&<FormDialog title={w("Report an incident")} ok={w("Save")} lang={lang} close={w("Close")} onClose={()=>setCommand(null)}
   fields={[{name:"kind",label:w("Kind"),type:"select",required:true,options:(list.data?.kinds??[]).map(k=>[k.code,lang==="fr"?k.fr:k.en] as [string,string])},{name:"what",label:w("What happened and what was done"),type:"textarea",required:true}]}
   onSubmit={async v=>{
    if(v.what.length<3)return pick(lang,"Say what happened.","Indiquez ce qui s'est passé.");
    const err=await post("cases/"+encodeURIComponent(caseId)+"/incidents",{commandId:command,kind:v.kind,narrative:v.what});
    if(err)return refusal(lang,err);
    setCommand(null);void list.reload();return null;
   }}/>}
 </>;
}

/** Implants with lot or serial number. A mistake is put right by a new entry that names the wrong one; nothing is changed or removed. */
export function CaseImplants({caseId,lang,canRecord}:{caseId:string;lang:L;canRecord:boolean}){
 const w=(s:string)=>w13(lang,s);
 const list=useCssd<{items:Implant[]}>("cases/"+encodeURIComponent(caseId)+"/implants");
 const [form,setForm]=useState<{command:string;corrects?:Implant}|null>(null);
 const rows=list.data?.items??[];
 return <>
  {/* The action stands above the list, never under it. */}
  {canRecord&&<div className="cx-row"><button type="button" className="button-secondary b" aria-haspopup="dialog" disabled={list.phase!=="ready"} onClick={()=>setForm({command:newCommand()})}><Plus aria-hidden="true"/><span>{pick(lang,"Add implant","Ajouter un implant")}</span></button></div>}
  {list.phase==="loading"?<Empty icon={false}>{pick(lang,"Loading…","Chargement…")}</Empty>
   :list.phase!=="ready"?<Empty>{pick(lang,"The implants of this case could not be read.","Les implants de cette intervention n'ont pas pu être lus.")}</Empty>
   :rows.length===0?<Empty>{pick(lang,"No implant recorded.","Aucun implant enregistré.")}</Empty>
   :<Table caption={w("Implant")} cols={[w("Implant"),w("Lot or serial number"),w("Time"),""]} rows={rows.map(i=>({key:i.implantId,cells:[
    i.corrected?<s key="d">{i.description}</s>:<b key="d">{i.description}{i.correctsImplantId?" · "+pick(lang,"correction","correction"):""}</b>,i.lotOrSerial,showTime(i.recordedAt),
    canRecord&&!i.corrected?<button key="c" type="button" className="button-secondary b" aria-haspopup="dialog" onClick={()=>setForm({command:newCommand(),corrects:i})}><span>{pick(lang,"Correct","Corriger")}</span></button>:dash(i.correctionReason)]}))}/>}
  {form&&<FormDialog title={w("Implant")} ok={w("Save")} lang={lang} close={w("Close")} onClose={()=>setForm(null)}
   fields={[{name:"implant",label:w("Implant"),required:true,value:form.corrects?.description},{name:"lot",label:w("Lot or serial number"),required:true,value:form.corrects?.lotOrSerial},
    ...(form.corrects?[{name:"reason",label:pick(lang,"Reason for the correction","Motif de la correction"),type:"textarea" as const,required:true}]:[])]}
   onSubmit={async v=>{
    if(form.corrects&&v.reason.length<8)return pick(lang,"Give the reason in at least 8 characters.","Indiquez le motif en 8 caractères au moins.");
    const err=await post("cases/"+encodeURIComponent(caseId)+"/implants",{commandId:form.command,description:v.implant,lotOrSerial:v.lot,
     ...(form.corrects?{correctsImplantId:form.corrects.implantId,correctionReason:v.reason}:{})});
    if(err)return refusal(lang,err);
    setForm(null);void list.reload();return null;
   }}/>}
 </>;
}

export type CaseTimes={timesId:string;anaesthesiaStart:string;incision:string|null;closure:string|null;anaesthesiaEnd:string|null;recordedBy:string;recordedAt:string};
/** "HH:MM" of an instant on the hospital clock (the M29 facility time zone), for the time inputs. */
const hhmm=(iso:string|null|undefined)=>iso?facilityClock(iso):"";
/** The instant of "HH:MM" on the hospital day of the anchor (the first recording, else now), in the hospital time zone. */
export const atTime=(t:string,anchor:Date)=>{if(!t)return null;const day=facilityDayOf(anchor);return day?facilityInstant(day,t):null;};
/** Times must follow each other; empty ones are skipped. */
export const inOrder=(v:(string|null)[])=>{const x=v.filter((a):a is string=>!!a);return x.every((a,i)=>i===0||a>=x[i-1]);};

/** Anaesthesia tab card "Times" with the form "Record times" (drawing 13-theatre.html, V1069). Append-only: a new recording supersedes the last. */
export function CaseTimesCard({caseId,lang,canRecord}:{caseId:string;lang:L;canRecord:boolean}){
 const w=(s:string)=>w13(lang,s);
 const list=useCssd<{current:CaseTimes|null;history:CaseTimes[]}>("cases/"+encodeURIComponent(caseId)+"/times");
 const [command,setCommand]=useState<string|null>(null);
 const c=list.data?.current??null;
 return <>
  {list.phase==="loading"?<Empty icon={false}>{pick(lang,"Loading…","Chargement…")}</Empty>
   :list.phase!=="ready"?<Empty>{pick(lang,"The times of this case could not be read.","Les horaires de cette intervention n'ont pas pu être lus.")}</Empty>
   :<Kv rows={[[w("Anaesthesia start"),c?showTime(c.anaesthesiaStart):"—"],[w("Incision"),c?.incision?showTime(c.incision):"—"],[w("Closure"),c?.closure?showTime(c.closure):"—"],[w("Anaesthesia end"),c?.anaesthesiaEnd?showTime(c.anaesthesiaEnd):"—"]]}/>}
  {canRecord&&<div className="cx-row"><button type="button" className="button-secondary b" aria-haspopup="dialog" disabled={list.phase!=="ready"} onClick={()=>setCommand(newCommand())}><Clock aria-hidden="true"/><span>{w("Record times")}</span></button></div>}
  {command&&<FormDialog title={w("Times")} ok={w("Save")} lang={lang} close={w("Close")} onClose={()=>setCommand(null)}
   fields={[{name:"start",label:w("Anaesthesia start"),type:"time",required:true,value:hhmm(c?.anaesthesiaStart)},{name:"cut",label:w("Incision"),type:"time",value:hhmm(c?.incision)},
    {name:"close",label:w("Closure"),type:"time",value:hhmm(c?.closure)},{name:"end",label:w("Anaesthesia end"),type:"time",value:hhmm(c?.anaesthesiaEnd)}]}
   onSubmit={async v=>{
    const anchor=c?new Date(c.anaesthesiaStart):new Date();
    const t=[v.start,v.cut,v.close,v.end].map(x=>atTime(x,anchor));
    if(!facilityZone())return pick(lang,"The hospital time zone could not be read. Try again.","Le fuseau horaire de l'hôpital n'a pas pu être lu. Réessayez.");
    if(!t[0]||!inOrder(t))return w("Times must be in order.");
    const err=await post("cases/"+encodeURIComponent(caseId)+"/times",{commandId:command,anaesthesiaStart:t[0],incision:t[1],closure:t[2],anaesthesiaEnd:t[3]});
    if(err)return err==="m14_times_out_of_order"?w("Times must be in order."):err==="m14_times_wrong_case_state"?pick(lang,"Times are recorded once the operation has started.","Les horaires s'enregistrent une fois l'intervention commencée."):cssdError(lang,err);
    setCommand(null);void list.reload();return null;
   }}/>}
 </>;
}
