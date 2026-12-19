"use client";
/**
 * Case Summary card "Incidents on this case" (form "Report an incident": Kind, What happened and what was done) and the implant lines of the
 * Operation record card "Specimens and implants" (form "Implant": Implant, Lot or serial number), drawing 13-theatre.html. Read and recorded
 * through the M14 service (contracts/openapi/medicuria-m14-case-records-v1.json). Kinds are the hospital's setting. Each opened form keeps one
 * commandId, so a retry after a lost reply replays instead of recording twice.
 */
import {Plus,ShieldAlert} from "lucide-react";
import {useState} from "react";
import {showTime} from "../../lib/facility-profile";
import {Empty,Table} from "../drawn-work/DrawnWork";
import {FormDialog,pick,type L} from "../drawn-work/DrawnKit";
import {w13} from "../drawn-work/words13";
import {dash} from "./theatre-data";
import {cssdError,newCommand,post,useCssd,type Programme} from "./cssd-data";

export type Incident={incidentId:string;caseId:string;kind:string;narrative:string;reportedBy:string;reportedAt:string;patientRef?:string;procedureCode?:string;roomCode?:string|null};
export type Implant={implantId:string;caseId:string;description:string;lotOrSerial:string;correctsImplantId:string|null;correctionReason:string|null;recordedBy:string;recordedAt:string;corrected:boolean;patientRef?:string;procedureCode?:string;roomCode?:string|null};
export const kindWord=(kinds:Programme[]|undefined,code:string,lang:L)=>{const k=kinds?.find(x=>x.code===code);return k?(lang==="fr"?k.fr:k.en):code;};
const refusal=(lang:L,code:string)=>code==="m14_implant_wrong_case_state"?pick(lang,"Implants are recorded once the operation has started.","Les implants s'enregistrent une fois l'intervention commencée.")
 :code==="m14_incident_kind_not_configured"?pick(lang,"This kind is not one of the hospital's incident kinds.","Ce type ne fait pas partie des types d'incident de l'hôpital."):cssdError(lang,code);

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

export function CaseImplants({caseId,lang,canRecord}:{caseId:string;lang:L;canRecord:boolean}){
 const w=(s:string)=>w13(lang,s);
 const list=useCssd<{items:Implant[]}>("cases/"+encodeURIComponent(caseId)+"/implants");
 const [form,setForm]=useState<{command:string;corrects?:Implant}|null>(null);
 const rows=list.data?.items??[];
 return <>
  {list.phase==="loading"?<Empty icon={false}>{pick(lang,"Loading…","Chargement…")}</Empty>
   :list.phase!=="ready"?<Empty>{pick(lang,"The implants of this case could not be read.","Les implants de cette intervention n'ont pas pu être lus.")}</Empty>
   :rows.length===0?<Empty>{pick(lang,"No implant recorded.","Aucun implant enregistré.")}</Empty>
   :<Table caption={w("Implant")} cols={[w("Implant"),w("Lot or serial number"),w("Time"),""]} rows={rows.map(i=>({key:i.implantId,cells:[
    i.corrected?<s key="d">{i.description}</s>:<b key="d">{i.description}{i.correctsImplantId?" · "+pick(lang,"correction","correction"):""}</b>,i.lotOrSerial,showTime(i.recordedAt),
    canRecord&&!i.corrected?<button key="c" type="button" className="button-secondary b" aria-haspopup="dialog" onClick={()=>setForm({command:newCommand(),corrects:i})}><span>{pick(lang,"Correct","Corriger")}</span></button>:dash(i.correctionReason)]}))}/>}
  {canRecord&&<div className="cx-row"><button type="button" className="button-secondary b" aria-haspopup="dialog" disabled={list.phase!=="ready"} onClick={()=>setForm({command:newCommand()})}><Plus aria-hidden="true"/><span>{pick(lang,"Add implant","Ajouter un implant")}</span></button></div>}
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
