"use client";
/** Specialty programmes, their pathways and the reasons for closing an episode. Whether one person may propose and switch on is a hospital setting; the
 * specialty service decides on every press. */
import {Archive,Check,Pause,Plus,RefreshCw,Send} from "lucide-react";
import {useState,type ReactNode} from "react";
import type {Config} from "../../../../lib/specialty/client";
import {specialtyProposal} from "../../../../lib/facility-configuration/medicine-settings";
import {REFUSAL_LABELS,statusLabel} from "../../../../lib/specialty/labels";
import {packageName} from "../../../../lib/specialty/package-screens";
import {PACKAGES} from "../../../../lib/specialty/proxy-policy";
import {useSpecialtyCommand} from "../../../specialty/useSpecialtyCommand";
import {serverMessage} from "../../../../lib/clinical/server-message";
import {Field,FormActions,FormSection} from "../../../dashboards/kit";
import {words} from "../parts";
import {Outcome,Unread,formStyles,useRead,useSure,type FormProps} from "./governed";

const EMPTY={pack:"",protocol:"",pathPack:"",pathProtocol:"",pathVersion:"1",pathEn:"",pathFr:"",reasonEn:"",reasonFr:""};
export function SpecialtyProgrammes({locale,onSaved}:FormProps){
 const tr=words(locale),{answer,load}=useRead<Config>("/api/specialty/proxy/config"),command=useSpecialtyCommand(),{sure,dialog}=useSure(locale);
 const [f,setF]=useState(EMPTY),[done,setDone]=useState(""),[error,setError]=useState("");
 if(!answer?.ok)return <Unread answer={answer} locale={locale} retry={()=>void load()}/>;
 const cfg=answer.data,{busy,pending}=command,direct=cfg.onePerson?.maySwitchOn===true;
 const said=(code:string)=>REFUSAL_LABELS[code]?.[locale]??serverMessage(code,locale);
 const finish=(r:Awaited<ReturnType<typeof command.send>>,text:string)=>{if(!r.ok){setDone("");setError(r.status===0||r.status>=500?tr("The answer was lost. Use “Send again” before anything else: it will not be made twice.","La réponse s’est perdue. Utilisez « Renvoyer » avant toute autre action : rien ne sera fait deux fois."):said(r.error));return false;}setError("");setDone(text);void load();onSaved();return true;};
 const act=async(route:string,version:number,text:string)=>finish(await command.send(route,{expectedVersion:version}),text);
 /** Where the hospital lets one person do both, the same press switches on what it proposed. */
 const propose=async(kind:"package"|"pathway"|"reason",clear:Partial<typeof EMPTY>)=>{
  const made=specialtyProposal(kind,f,PACKAGES);
  if("bad" in made){setDone("");setError(tr("Fill in every box of this part: at least 3 characters in each language, and a version of 1 or more.","Remplissez chaque case de cette partie : au moins 3 caractères dans chaque langue, et une version de 1 ou plus."));return;}
  const route="cfg-"+kind,r=await command.send<{id?:string;version?:number}>(route,made.body);
  if(!finish(r,direct||kind==="reason"?tr("Saved.","Enregistré."):tr("Proposed. Another person switches it on.","Proposé. Une autre personne l’active.")))return;
  setF(x=>({...x,...clear}));
  if(direct&&kind!=="reason"&&r.ok&&r.data.id)await act(`${route}/${r.data.id}/approve`,r.data.version??1,tr("Switched on.","Activé."));
 };
 /** Takes a closing reason off the list, or puts it back. Closed episodes keep its words. */
 const switchReason=async(code:string,name:string,active:boolean)=>{
  if(!active&&!await sure({title:tr("Take off the list","Retirer de la liste"),message:tr("This reason can no longer be chosen: ","Ce motif ne pourra plus être choisi : ")+name+".",confirmLabel:tr("Take off the list","Retirer de la liste"),cancelLabel:tr("Cancel","Annuler"),tone:"danger"}))return;
  finish(await command.send("cfg-reason/"+code,{active}),tr("Saved.","Enregistré."));
 };
 const stop=async(route:string,version:number,title:string,message:string)=>{if(await sure({title,message,confirmLabel:title,cancelLabel:tr("Cancel","Annuler"),tone:"danger"}))await act(route,version,tr("Done.","Fait."));};
 const box=(k:keyof typeof EMPTY,label:string,number=false)=><Field lang={locale} label={label} required><input inputMode={number?"numeric":undefined} value={f[k]} maxLength={number?6:k.endsWith("rotocol")?240:160} autoComplete="off" onChange={e=>setF({...f,[k]:e.target.value})}/></Field>;
 const choose=(k:"pack"|"pathPack",codes:string[])=><Field lang={locale} label={tr("Specialty","Spécialité")} required><select value={f[k]} onChange={e=>setF({...f,[k]:e.target.value})}><option value="">{tr("Choose","Choisir")}</option>{codes.map(c=><option key={c} value={c}>{packageName(c,locale)}</option>)}</select></Field>;
 const line=(id:string,name:string,note:string,button:ReactNode)=><li key={id} className={formStyles.version}><p><b>{name}</b></p><p className={formStyles.note}>{note}</p>{button&&<div className={formStyles.buttons}>{button}</div>}</li>;
 const on=<><Check aria-hidden="true"/>{direct?tr("Switch on","Activer"):tr("Approve","Approuver")}</>,sendIcon=direct?<Check aria-hidden="true"/>:<Send aria-hidden="true"/>;
 const protocol=tr("Approved protocol","Protocole approuvé"),frees=PACKAGES.filter(c=>!cfg.packages.some(p=>p.package_code===c)),blocked=busy||!!pending;
 return <div className={formStyles.stack}>
  <p className={formStyles.note}>{cfg.onePerson?.value===true?tr("One person may propose and switch on.","Une seule personne peut proposer et activer."):tr("Another person must approve what is proposed.","Une autre personne doit approuver ce qui est proposé.")}</p>
  <Outcome done={done} error={error}/>
  {pending&&!busy&&<div className={formStyles.buttons}><button type="button" className="button-primary" onClick={()=>void command.retry().then(r=>finish(r,tr("Saved.","Enregistré.")))}><RefreshCw aria-hidden="true"/>{tr("Send again","Renvoyer")}</button></div>}
  <h3 className={formStyles.title}>{tr("Specialties","Spécialités")}</h3>
  {cfg.packages.length?<ul className={formStyles.lines}>{cfg.packages.map(p=>line(p.id,packageName(p.package_code,locale),statusLabel(p.status,locale)+" · "+protocol+": "+p.protocol_ref,p.status==="ACTIVE"
   ?<button type="button" className="button-secondary" disabled={blocked} onClick={()=>void stop(`cfg-package/${p.id}/suspend`,p.version,tr("Suspend","Suspendre"),tr("No new patient can be registered in this specialty: ","Aucun nouveau patient ne pourra être inscrit dans cette spécialité : ")+packageName(p.package_code,locale)+".")}><Pause aria-hidden="true"/>{tr("Suspend","Suspendre")}</button>
   :<button type="button" className="button-secondary" disabled={blocked} onClick={()=>void act(`cfg-package/${p.id}/approve`,p.version,tr("Switched on.","Activé."))}>{on}</button>))}</ul>:<p className={formStyles.note}>{tr("No specialty is set up yet.","Aucune spécialité n’est encore configurée.")}</p>}
  {frees.length>0&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void propose("package",{pack:"",protocol:""});}}><FormSection legend={tr("Add a specialty","Ajouter une spécialité")} columns={2}>{choose("pack",frees)}{box("protocol",protocol)}</FormSection>
   <FormActions primary={direct?tr("Switch on","Activer"):tr("Send for approval","Envoyer pour approbation")} icon={sendIcon} busy={busy} disabled={!!pending} primaryClassName="button-secondary"/></form>}
  <h3 className={formStyles.title}>{tr("Care pathways","Parcours de soins")}</h3>
  <ul className={formStyles.lines}>{cfg.pathways.map(p=>line(p.id,(locale==="fr"?p.label_fr:p.label_en)+" · v"+p.pathway_version,packageName(p.package_code,locale)+" · "+statusLabel(p.status,locale),p.status==="PROPOSED"
   ?<button type="button" className="button-secondary" disabled={blocked} onClick={()=>void act(`cfg-pathway/${p.id}/approve`,p.version,tr("Switched on.","Activé."))}>{on}</button>
   :p.status==="APPROVED"?<button type="button" className="button-secondary" disabled={blocked} onClick={()=>void stop(`cfg-pathway/${p.id}/retire`,p.version,tr("Retire","Retirer"),tr("New patients can no longer follow this pathway: ","Les nouveaux patients ne pourront plus suivre ce parcours : ")+(locale==="fr"?p.label_fr:p.label_en)+".")}><Archive aria-hidden="true"/>{tr("Retire","Retirer")}</button>:null))}</ul>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void propose("pathway",{pathEn:"",pathFr:"",pathProtocol:"",pathVersion:"1"});}}><FormSection legend={tr("Add a pathway","Ajouter un parcours")} columns={2}>{choose("pathPack",[...PACKAGES])}{box("pathProtocol",protocol)}{box("pathEn",tr("Name in English","Nom en anglais"))}{box("pathFr",tr("Name in French","Nom en français"))}{box("pathVersion",tr("Version","Version"),true)}</FormSection>
   <FormActions primary={direct?tr("Switch on","Activer"):tr("Send for approval","Envoyer pour approbation")} icon={sendIcon} busy={busy} disabled={!!pending} primaryClassName="button-secondary"/></form>
  <h3 className={formStyles.title}>{tr("Reasons for closing an episode","Motifs de clôture d’un épisode")}</h3>
  <ul className={formStyles.lines}>{cfg.closureReasons.map(r=>line(r.code,locale==="fr"?r.label_fr:r.label_en,r.active?tr("In use","Utilisé"):tr("Not in use","Non utilisé"),
   <button type="button" className="button-secondary" disabled={blocked} onClick={()=>void switchReason(r.code,locale==="fr"?r.label_fr:r.label_en,!r.active)}>{r.active?<><Pause aria-hidden="true"/>{tr("Take off the list","Retirer de la liste")}</>:<><Check aria-hidden="true"/>{tr("Put back on the list","Remettre sur la liste")}</>}</button>))}</ul>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void propose("reason",{reasonEn:"",reasonFr:""});}}><FormSection legend={tr("Add a reason","Ajouter un motif")} columns={2}>{box("reasonEn",tr("In English","En anglais"))}{box("reasonFr",tr("In French","En français"))}</FormSection>
   <FormActions primary={tr("Add the reason","Ajouter le motif")} icon={<Plus aria-hidden="true"/>} busy={busy} disabled={!!pending} primaryClassName="button-secondary"/></form>
  {dialog}
 </div>;
}
