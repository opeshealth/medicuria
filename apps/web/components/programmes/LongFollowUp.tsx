"use client";
/**
 * HIV and tuberculosis follow-up, and the baby of a mother living with HIV (programmes-core FollowUps, V107): the block of one patient in the patient record,
 * and on "My work" the list of those who did not come on the day of their visit. Both show only for staff who hold the follow-up right; the caller asks
 * useMayRead("programmeFollowUp") first and otherwise shows FollowUpRefused, the same words for every patient. No visit interval is proposed: the care team enters the day.
 */
import Link from "next/link";
import {useCallback,useEffect,useState} from "react";
import {CalendarCheck,CircleStop,LockKeyhole,Phone,Plus,UserRound} from "lucide-react";
import {call,type Failure} from "../../lib/programmes/client";
import {errorText} from "../../lib/programmes/pages";
import {newIntentKey} from "../../lib/clinical-bff";
import {facilityDayOf,showDate} from "../../lib/facility-profile";
import {workspaceNavigationIntent} from "../../lib/app-shell/navigation-intent";
import {handOffActivePatient} from "../../lib/patient-context/active-patient";
import {StateMessage} from "../dashboards/kit";
import {Card,Empty,Line,Table} from "../drawn-work/DrawnWork";
import {FormDialog,pick,type FieldSpec,type L} from "../drawn-work/DrawnKit";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {WardShell} from "../wards-maternity/WardShell";

type FollowUp={id:string;patientRef:string;programme:string;startedOn:string;programmeNumber:string|null;note:string|null;status:"ACTIVE"|"ENDED";nextDueOn:string;lastSeenOn:string|null;outcome:string|null;version:number;missed:boolean};
type Entry={id:string;kind:"SEEN"|"CONTACT";entryOn:string;nextDueOn:string;note:string|null};
type Page={items:FollowUp[];total:number};
type Open={form:"enrol"}|{form:"SEEN"|"CONTACT"|"end";row:FollowUp};
/** The patient travels in memory: the address carries no identifier. */
const RECORD="/workforce/patients/record";
const PROGRAMMES:Record<string,[string,string]>={HIV:["HIV treatment","Traitement du VIH"],TB:["Tuberculosis treatment","Traitement de la tuberculose"],HIV_EXPOSED_INFANT:["Baby of a mother living with HIV","Bébé d’une mère vivant avec le VIH"]};
const OUTCOMES:Record<string,[string,string]>={COMPLETED:["Treatment or follow-up completed","Traitement ou suivi terminé"],TRANSFERRED:["Transferred to another hospital","Transféré vers un autre hôpital"],LOST:["Lost to follow-up","Perdu de vue"],DIED:["Died","Décédé"],NOT_INFECTED:["Baby is not infected","Bébé non infecté"],ENTERED_IN_ERROR:["Entered in error","Saisi par erreur"]};
const words=(m:Record<string,[string,string]>,k:string,lang:L)=>m[k]?.[lang==="fr"?1:0]??k;
const day=(d:string|null,lang:L)=>d?showDate(d+"T12:00:00Z",lang):"—";
const refused=(lang:L,f:Failure)=>f.code==="duplicate_record"?pick(lang,"This patient already has a running follow-up of this kind.","Ce patient a déjà un suivi de ce type en cours.")
 :f.code==="stale_version"?pick(lang,"Someone else changed this follow-up. Close, read it again, then save.","Quelqu’un d’autre a modifié ce suivi. Fermez, relisez, puis enregistrez.")
 :f.code==="invalid_field"&&f.details[0]==="nextDueOn"?pick(lang,"The next visit must be after this day.","La prochaine visite doit être après ce jour."):errorText(lang,f.code);

/** Why the follow-up is not shown. It says nothing about the patient: the words are the same whether or not a follow-up exists. */
export function FollowUpRefused({lang}:{lang:L}){
 const t=(en:string,fr:string)=>pick(lang,en,fr);
 return <WardShell><Card id="follow-up-refused" title={t("HIV and tuberculosis follow-up","Suivi VIH et tuberculose")}>
  <Line><LockKeyhole size={16} aria-hidden="true"/> {t("Not shown: this information is confidential and your job does not have the right to read it (programmes:followup:read). An administrator can give this right to a job, in the role profiles of the hospital.",
   "Non affiché : cette information est confidentielle et votre poste n’a pas le droit de la lire (programmes:followup:read). Un administrateur peut donner ce droit à un poste, dans les profils de rôle de l’hôpital.")}</Line>
 </Card></WardShell>;
}

/** Long follow-up of one patient: visits, next date and the end of the follow-up with its reason. */
export function PatientFollowUp({patientId,lang}:{patientId:string;lang:L}){
 const t=(en:string,fr:string)=>pick(lang,en,fr);
 const [rows,setRows]=useState<FollowUp[]|null>(null),[entries,setEntries]=useState<Record<string,Entry[]>>({}),[err,setErr]=useState<string|null>(null);
 const [open,setOpen]=useState<Open|null>(null),[intent,setIntent]=useState("");
 const load=useCallback(async(live:()=>boolean=()=>true)=>{
  const r=await call<Page>("GET","follow-up?size=100&patient="+patientId);
  if(!live())return;
  if(!r.ok){setErr(refused(lang,r));return;}
  const details=await Promise.all(r.data.items.map(x=>call<{entries:Entry[]}>("GET","follow-up/"+x.id)));
  if(!live())return;
  const bad=details.find(x=>!x.ok);
  setRows(r.data.items);setEntries(Object.fromEntries(details.flatMap((d,i)=>d.ok?[[r.data.items[i].id,d.data.entries]]:[])));setErr(bad&&!bad.ok?refused(lang,bad):null);
 },[patientId,lang]);
 useEffect(()=>{let on=true;setRows(null);setEntries({});setOpen(null);void load(()=>on);return()=>{on=false;};},[load]);
 const today=facilityDayOf(Date.now())??new Date().toISOString().slice(0,10);
 const button=(label:string,I:typeof Plus,o:Open,primary=false)=><button type="button" className={(primary?"button-primary":"button-secondary")+" b"} aria-haspopup="dialog" onClick={()=>{setIntent(newIntentKey());setOpen(o);}}><I aria-hidden="true"/><span>{label}</span></button>;
 const next:FieldSpec={name:"next",label:t("Next visit on","Prochaine visite le"),type:"date",required:true};
 const fields:FieldSpec[]=!open?[]:open.form==="enrol"?[
   {name:"programme",label:t("Follow-up","Suivi"),type:"select",required:true,options:Object.keys(PROGRAMMES).map(k=>[k,words(PROGRAMMES,k,lang)] as [string,string])},
   {name:"on",label:t("Started on","Commencé le"),type:"date",required:true,value:today},next,
   {name:"number",label:t("Programme number","Numéro dans le programme")},{name:"note",label:t("Note","Note"),type:"textarea"}]
  :open.form==="end"?[
   {name:"outcome",label:t("How it ended","Comment il s’est terminé"),type:"select",required:true,options:Object.keys(OUTCOMES).filter(k=>k!=="NOT_INFECTED"||open.row.programme==="HIV_EXPOSED_INFANT").map(k=>[k,words(OUTCOMES,k,lang)] as [string,string])},
   {name:"reason",label:t("Reason (5 to 300 characters)","Motif (5 à 300 caractères)"),type:"textarea",required:true}]
  :[{name:"on",label:open.form==="SEEN"?t("Seen on","Vu le"):t("Contacted on","Contacté le"),type:"date",required:true,value:today},next,
   {name:"note",label:open.form==="SEEN"?t("Note","Note"):t("What was done and the answer","Ce qui a été fait et la réponse"),type:"textarea",required:open.form==="CONTACT"}];
 const submit=async(v:Record<string,string>):Promise<string|null>=>{
  if(!open)return null;
  const [path,body]:[string,object]=open.form==="enrol"?["follow-up",{patientRef:patientId,programme:v.programme,startedOn:v.on,nextDueOn:v.next,programmeNumber:v.number||null,note:v.note||null}]
   :open.form==="end"?["follow-up/"+open.row.id+"/end",{expectedVersion:open.row.version,outcome:v.outcome,reason:v.reason}]
   :["follow-up/"+open.row.id+"/entries",{expectedVersion:open.row.version,kind:open.form,entryOn:v.on,nextDueOn:v.next,note:v.note||null}];
  const r=await call<unknown>("POST",path,body,intent);
  if(!r.ok)return refused(lang,r);
  setOpen(null);await load();return null;
 };
 const title=t("HIV and tuberculosis follow-up","Suivi VIH et tuberculose");
 const formTitle=!open?"":open.form==="enrol"?t("Start a follow-up","Commencer un suivi"):open.form==="SEEN"?t("Record a visit","Noter une visite"):open.form==="CONTACT"?t("Record a call or home visit","Noter un appel ou une visite à domicile"):t("End the follow-up","Terminer le suivi");
 return <WardShell><div data-long-follow-up="">
  {err&&<StateMessage kind="unavailable" message={err} lang={lang} onRetry={()=>void load()} retryLabel={t("Try again","Réessayer")}/>}
  {!err&&!rows&&<StateMessage kind="loading" message={t("Loading…","Chargement…")} lang={lang}/>}
  {rows&&<Card id="long-follow-up" title={title} actions={button(t("Start a follow-up","Commencer un suivi"),Plus,{form:"enrol"},true)}>
   {rows.length===0&&<Empty>{t("No follow-up is recorded for this patient.","Aucun suivi n’est noté pour ce patient.")}</Empty>}
   {rows.map(x=><section key={x.id}>
    <h3>{words(PROGRAMMES,x.programme,lang)}{x.programmeNumber?" · "+x.programmeNumber:""}</h3>
    <Line>{t("Started ","Commencé le ")+day(x.startedOn,lang)+" · "+t("last seen ","vu la dernière fois le ")+day(x.lastSeenOn,lang)+" · "+(x.status==="ENDED"?words(OUTCOMES,x.outcome??"",lang):t("next visit ","prochaine visite le ")+day(x.nextDueOn,lang))} {x.missed&&<span className="pill warn">{t("Visit missed","Visite manquée")}</span>}</Line>
    {x.note&&<Line>{x.note}</Line>}
    {x.status==="ACTIVE"&&<div className="cx-row">{button(t("Record a visit","Noter une visite"),CalendarCheck,{form:"SEEN",row:x})}{button(t("Record a call or home visit","Noter un appel ou une visite à domicile"),Phone,{form:"CONTACT",row:x})}{button(t("End the follow-up","Terminer le suivi"),CircleStop,{form:"end",row:x})}</div>}
    {(entries[x.id]??[]).length>0&&<Table caption={t("Visits and contacts","Visites et contacts")} cols={[t("Date","Date"),t("What","Quoi"),t("Next visit","Prochaine visite"),t("Note","Note")]}
     rows={entries[x.id].map(e=>({key:e.id,cells:[day(e.entryOn,lang),e.kind==="SEEN"?t("Seen","Vu"):t("Call or home visit","Appel ou visite à domicile"),day(e.nextDueOn,lang),e.note??"—"]}))}/>}
   </section>)}
  </Card>}
  {open&&<FormDialog title={formTitle} intro={"row" in open?words(PROGRAMMES,open.row.programme,lang):undefined} ok={t("Save","Enregistrer")} close={t("Close","Fermer")} lang={lang} fields={fields} onSubmit={submit} onClose={()=>setOpen(null)}/>}
 </div></WardShell>;
}

/** Patients whose next visit day has passed, the longest first. A name opens the patient record, where the call or the visit is recorded. */
export function MissedVisits({lang}:{lang:L}){
 const t=(en:string,fr:string)=>pick(lang,en,fr);
 const [page,setPage]=useState<Page|null>(null),[err,setErr]=useState<string|null>(null),[again,setAgain]=useState(0);
 useEffect(()=>{let live=true;void call<Page>("GET","follow-up?state=MISSED&size=100").then(r=>{if(!live)return;setPage(r.ok?r.data:null);setErr(r.ok?null:refused(lang,r));});return()=>{live=false;};},[lang,again]);
 const names=usePatientIdentities((page?.items??[]).map(x=>x.patientRef)),title=t("Missed follow-up visits","Visites de suivi manquées");
 return <WardShell><Card id="missed-visits" title={title}>
  {err?<StateMessage kind="unavailable" message={err} lang={lang} onRetry={()=>setAgain(n=>n+1)} retryLabel={t("Try again","Réessayer")}/>
   :!page?<StateMessage kind="loading" message={t("Loading…","Chargement…")} lang={lang}/>
   :page.items.length===0?<Empty>{t("No patient has missed a follow-up visit.","Aucun patient n’a manqué une visite de suivi.")}</Empty>
   :<Table caption={title} cols={[t("Patient","Patient"),t("Follow-up","Suivi"),t("Visit was due on","Visite prévue le"),t("Last seen","Vu la dernière fois"),""]} rows={page.items.map(x=>({key:x.id,cells:[<b key="n">{patientLabel(names[x.patientRef],lang)}</b>,words(PROGRAMMES,x.programme,lang),day(x.nextDueOn,lang),day(x.lastSeenOn,lang),
     <Link key="o" className="button-secondary b" href={RECORD} onClick={e=>{workspaceNavigationIntent(e,RECORD);handOffActivePatient({patient:x.patientRef,target:"record"});}}><UserRound aria-hidden="true"/><span>{t("Open record","Ouvrir le dossier")}</span></Link>]}))}/>}
  {page&&page.total>page.items.length&&<Line>{t("Only the first 100 are shown, the longest missed first.","Seuls les 100 premiers sont affichés, les plus anciens d’abord.")}</Line>}
 </Card></WardShell>;
}
