"use client";
/**
 * The deaths register of the hospital, one year at a time: the signed death confirmations with their medical certificate to print, and what was
 * written down afterwards (the declaration at the civil registry, the code of each cause). Opened from the Registers of the wards and of the
 * emergency department. The certificate is printed from the signed record; nothing on it can be edited here.
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {ArrowLeft,BookOpen,Landmark,Printer,RefreshCw,Save} from "lucide-react";
import {bff} from "../../lib/clinical-bff";
import {answerLostText} from "../../lib/clinical/server-message";
import {mayBeSaved} from "../../lib/answer-lost";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {facilityToday,showDate,showTime} from "../../lib/facility-profile";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {uuidV4} from "../../lib/uuid";
import {certificateSections,civilBody,registerTable,type Civil,type RegisteredDeath} from "../../lib/beds/death-register";
import {InFrontDialog} from "../dashboards/kit";
import {DualPreview,type PreviewContent} from "../drawn-support/DualPreview";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
type Lang="en"|"fr";
const text={
 en:{title:"Death register",year:"Year",date:"Date",patient:"Patient",cause:"Cause",civil:"Civil registry",action:"Action",print:"Print the register",certificate:"Death certificate",register:"Civil registry and codes",back:"Back to the register",
  loading:"Loading…",none:"No death was signed in this year.",failed:"The death register could not be read. This does not mean that it is empty.",refused:"Your job may not read the death register.",retry:"Try again",
  hidden:"outside your care are not listed.",more:"Only the latest deaths of the year are shown.",corrected:"Corrected: the records office took this death back",notDeclared:"Not declared yet",declared:"Declared on",
  declaredOn:"Declared on",act:"Number of the act",office:"Civil registry office",codes:"Codes of the causes (ICD). Leave empty what is not known.",direct:"Code of the direct cause",dueTo:"Code of “due to”",underlying:"Code of the underlying cause",
  save:"Save",saving:"Saving…",saved:"Saved.",empty:"Write at least one of these.",actDay:"An act number needs the day of the declaration.",code:"A code has letters, digits and a point, for example I21.9.",stale:"Someone changed this meanwhile. Open it again.",denied:"Your job may not write this down.",notSaved:"Not saved. Try again; it is never saved twice."},
 fr:{title:"Registre des décès",year:"Année",date:"Date",patient:"Patient",cause:"Cause",civil:"État civil",action:"Action",print:"Imprimer le registre",certificate:"Certificat de décès",register:"État civil et codes",back:"Retour au registre",
  loading:"Chargement…",none:"Aucun décès signé cette année.",failed:"Le registre des décès n’a pas pu être lu. Cela ne veut pas dire qu’il est vide.",refused:"Votre poste ne peut pas lire le registre des décès.",retry:"Réessayer",
  hidden:"hors de votre périmètre ne sont pas listés.",more:"Seuls les derniers décès de l’année sont affichés.",corrected:"Corrigé : le bureau des dossiers a annulé ce décès",notDeclared:"Pas encore déclaré",declared:"Déclaré le",
  declaredOn:"Déclaré le",act:"Numéro de l’acte",office:"Centre d’état civil",codes:"Codes des causes (CIM). Laissez vide ce qui n’est pas connu.",direct:"Code de la cause directe",dueTo:"Code de « due à »",underlying:"Code de la cause initiale",
  save:"Enregistrer",saving:"Enregistrement…",saved:"Enregistré.",empty:"Écrivez au moins une de ces informations.",actDay:"Un numéro d’acte demande le jour de la déclaration.",code:"Un code contient des lettres, des chiffres et un point, par exemple I21.9.",stale:"Quelqu’un a modifié ceci entre-temps. Ouvrez-le à nouveau.",denied:"Votre poste ne peut pas noter ceci.",notSaved:"Non enregistré. Réessayez ; rien n’est enregistré deux fois."}
} as const;
type Answer={items:RegisteredDeath[];notShown:number;truncated:boolean};
export function DeathRegister({lang,open,onClose}:{lang:Lang;open:boolean;onClose:()=>void}){
 const t=text[lang],thisYear=Number(facilityToday().slice(0,4));
 const [year,setYear]=useState(thisYear),[tick,setTick]=useState(0),[data,setData]=useState<Answer|"failed"|"refused"|null>(null);
 const [saved,setSaved]=useState(false),[chosen,setChosen]=useState<string|null>(null),[preview,setPreview]=useState<PreviewContent|null>(null);
 useEffect(()=>{if(!open)return;let live=true;setData(null);
  void bff<Answer>("beds","GET","death-confirmations/"+year).then(r=>{if(live)setData(r.ok&&Array.isArray(r.data?.items)?r.data:!r.ok&&r.status===403?"refused":"failed");});
  return()=>{live=false;};},[open,year,tick]);
 // Other people sign deaths while the register is open. The timed read never blanks it, and waits while one death is being written down.
 const shown=useRef("");shown.current=open?year+"."+tick:"";
 useAutoRefresh(async()=>{const asked=shown.current,r=await bff<Answer>("beds","GET","death-confirmations/"+year);
  if(asked===shown.current&&r.ok&&Array.isArray(r.data?.items))setData(r.data);},open&&chosen===null&&!preview&&data!==null&&data!=="refused");
 const ready=data&&typeof data==="object"?data:null;
 const who=usePatientIdentities((ready?.items??[]).map(d=>d.patientId)),staff=useStaffDirectory();
 const name=useCallback((id:string)=>patientLabel(who[id],lang),[who,lang]);
 const civilWord=(d:RegisteredDeath)=>d.corrected?t.corrected:d.civil?.declaredOn?t.declared+" "+showDate(d.civil.declaredOn+"T12:00:00Z",lang)+(d.civil.actNumber?" · "+d.civil.actNumber:""):t.notDeclared;
 const picked=ready?.items.find(d=>d.confirmationId===chosen)??null;
 const note=ready&&ready.notShown?ready.notShown+" "+t.hidden:"";
 const close=()=>{setChosen(null);onClose();};
 return <>
  <InFrontDialog open={open&&!preview} onClose={close} title={t.title} icon={BookOpen} size="wide" lang={lang} initialFocus="close" saved={saved}>{open&&(picked
   ?<><button type="button" className="button-secondary" onClick={()=>{setChosen(null);setTick(n=>n+1);}}><ArrowLeft aria-hidden="true"/>{t.back}</button>
     <CivilForm key={picked.confirmationId} lang={lang} death={picked} label={name(picked.patientId)} onEdit={()=>setSaved(false)} onSaved={civil=>{setSaved(true);setData(d=>d&&typeof d==="object"?{...d,items:d.items.map(x=>x.confirmationId===picked.confirmationId?{...x,civil}:x)}:d);}}/></>
   :<div className="form-stack">
    <label>{t.year}<select value={year} onChange={e=>setYear(Number(e.target.value))}>{Array.from({length:10},(_,i)=>thisYear-i).map(y=><option key={y} value={y}>{y}</option>)}</select></label>
    {data===null?<p role="status">{t.loading}</p>:data==="failed"||data==="refused"?<p role="alert">{t[data]} <button type="button" className="button-secondary" onClick={()=>setTick(n=>n+1)}><RefreshCw aria-hidden="true"/>{t.retry}</button></p>
     :<>{data.items.length===0?<p role="status">{t.none}</p>:<div className="list-rows-wrap"><table className="list-rows">
       <thead><tr>{[t.date,t.patient,t.cause,t.civil,t.action].map(c=><th scope="col" key={c}>{c}</th>)}</tr></thead>
       <tbody>{data.items.map(d=><tr key={d.confirmationId}>
        <td data-label={t.date}>{showTime(d.confirmedAt)}</td><td data-label={t.patient}><b>{name(d.patientId)}</b></td><td data-label={t.cause}>{d.causeDirect}</td><td data-label={t.civil}>{civilWord(d)}</td>
        <td data-label={t.action} data-action="">{!d.corrected&&<><button type="button" className="button-secondary" onClick={()=>setPreview({title:t.certificate,sections:certificateSections(d,who[d.patientId],staff.find(d.confirmedBy)?.displayName??null,showTime,lang)})}><Printer aria-hidden="true"/>{t.certificate}</button>
         <button type="button" className="button-secondary" onClick={()=>setChosen(d.confirmationId)}><Landmark aria-hidden="true"/>{t.register}</button></>}</td></tr>)}</tbody></table></div>}
      {note&&<p>{note}</p>}{data.truncated&&<p role="status">{t.more}</p>}
      <button type="button" className="button-primary" disabled={data.items.length===0} onClick={()=>setPreview({title:t.title+" "+year,table:registerTable(data.items,name,civilWord,showTime,[t.date,t.patient,t.cause,t.civil]),warning:[note,data.truncated?t.more:""].filter(Boolean).join(" ")||null})}><Printer aria-hidden="true"/>{t.print}</button></>}
   </div>)}</InFrontDialog>
  <DualPreview lang={lang} content={open?preview:null} onClose={()=>setPreview(null)}/>
 </>;
}
/** The declaration at the civil registry and the codes: one revision each time; the signed confirmation is never changed. */
function CivilForm({lang,death,label,onEdit,onSaved}:{lang:Lang;death:RegisteredDeath;label:string;onEdit:()=>void;onSaved:(c:Civil)=>void}){
 const t=text[lang],c=death.civil;
 const [form,setForm]=useState({declaredOn:c?.declaredOn??"",actNumber:c?.actNumber??"",registryOffice:c?.registryOffice??"",codeDirect:c?.codeDirect??"",codeDueTo:c?.codeDueTo??"",codeUnderlying:c?.codeUnderlying??""});
 const [busy,setBusy]=useState(false),[said,setSaid]=useState<{text:string;ok:boolean}|null>(null),intent=useRef<{key:string;id:string}|null>(null);
 const field=(k:keyof typeof form,word:string,props:React.InputHTMLAttributes<HTMLInputElement>)=><label>{word}<input {...props} value={form[k]} autoComplete="off" onChange={e=>{const v=e.target.value;setForm(f=>({...f,[k]:v}));setSaid(null);onEdit();}}/></label>;
 /** Writes down the declaration at the civil registry and the cause codes for one death. The signed certificate itself is not changed; the revision read
  * is sent. */
 const save=async()=>{
  if(busy)return;
  const built=civilBody(form,c?.revision??0);
  if(!built.ok){setSaid({text:t[built.why],ok:false});return;}
  const key=JSON.stringify(built.body);if(intent.current?.key!==key)intent.current={key,id:uuidV4()};
  setBusy(true);setSaid(null);
  try{
   const r=await bff<{civil:Civil}>("beds","POST","death-civil-registration/"+death.confirmationId,{body:{commandId:intent.current.id,...built.body},idempotencyKey:intent.current.id});
   if(r.ok&&r.data?.civil){intent.current=null;onSaved(r.data.civil);setSaid({text:t.saved,ok:true});}
   else setSaid({text:!r.ok&&r.error==="stale_revision"?t.stale:!r.ok&&r.status===403?t.denied:r.ok||mayBeSaved({status:r.status,code:r.error})?answerLostText(lang):t.notSaved,ok:false});
  }finally{setBusy(false);}
 };
 return <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void save();}}>
  <p><b>{label}</b> · {showTime(death.confirmedAt)} · {death.causeDirect}</p>
  {field("declaredOn",t.declaredOn,{type:"date",max:facilityToday()})}{field("actNumber",t.act,{maxLength:60})}{field("registryOffice",t.office,{maxLength:160})}
  <p>{t.codes}</p>
  {field("codeDirect",t.direct,{maxLength:12})}{field("codeDueTo",t.dueTo,{maxLength:12})}{field("codeUnderlying",t.underlying,{maxLength:12})}
  {said&&<p role={said.ok?"status":"alert"}>{said.text}</p>}
  <button type="submit" className="button-primary" disabled={busy}><Save aria-hidden="true"/>{busy?t.saving:t.save}</button></form>;
}
