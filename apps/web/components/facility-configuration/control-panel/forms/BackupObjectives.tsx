"use client";
/** The backup goals of the hospital: how much work may be lost, how long it may be down, how old a backup may be, how often a restore is practised. */
import {Send} from "lucide-react";
import {useState} from "react";
import {backupGoalsBody} from "../../../../lib/facility-configuration/office-forms";
import {Field,FormActions,FormSection,RequiredNote} from "../../../dashboards/kit";
import {words} from "../parts";
import {Outcome,Unread,Versions,formStyles as styles,useRead,useSend,type FormProps} from "./governed";

type Row={id:string;basisRef:string;rpoObjectiveSeconds:number;rtoObjectiveSeconds:number;maxVerifiedBackupAgeSeconds:number;drillIntervalSeconds:number;status:string;createdBy?:string|null;version:number};
const PATH="/api/reliability/proxy/backup-policies",EMPTY={basis:"",loss:"",down:"",age:"",drill:""};

export function BackupObjectives({locale,onSaved}:FormProps){
 const tr=words(locale),{answer,load}=useRead<{items:Row[]}>(PATH+"?page=0&size=50");
 const [v,setV]=useState(EMPTY),[tried,setTried]=useState(false);
 const {busy,done,error,run}=useSend(locale,()=>{void load();onSaved();});
 if(!answer?.ok)return <Unread answer={answer} locale={locale} retry={()=>void load()}/>;
 const rows=answer.data.items,set=(x:Partial<typeof v>)=>setV({...v,...x});
 // A stored number that is not a whole number of days or hours is shown in the next smaller unit, never rounded.
 const long=(s:number)=>s%86400===0?s/86400+" "+tr("days","jours"):s%3600===0?s/3600+" h":s%60===0?s/60+" min":s+" s";
 const save=async()=>{setTried(true);const body=backupGoalsBody(v);if(body&&await run(tr("Sent. Another person approves the goals.","Envoyé. Une autre personne approuve les objectifs."),PATH,body)){setV(EMPTY);setTried(false);}};
 const step=(id:string,to:"approval"|"retirement",said:string)=>run(said,PATH+"/"+id+"/"+to,{expectedVersion:rows.find(r=>r.id===id)?.version});
 const bad=(x:string,max:number)=>tried&&!(/^\d+$/.test(x.trim())&&Number(x)>=1&&Number(x)<=max)?tr("Enter a whole number from 1 to "+max+".","Saisissez un nombre entier de 1 à "+max+"."):null;
 const number=(k:"loss"|"down"|"age"|"drill",label:string,max:number)=><Field lang={locale} label={label} required error={bad(v[k],max)}><input inputMode="numeric" value={v[k]} onChange={e=>set({[k]:e.target.value})}/></Field>;
 return <div className={styles.stack}>
  <Versions locale={locale} busy={busy} standard={tr("No goals are in force, so the platform cannot say whether the backups are good enough.","Aucun objectif en vigueur : la plateforme ne peut pas dire si les sauvegardes suffisent.")}
   versions={rows.filter(r=>r.status==="DRAFT"||r.status==="ACTIVE").map(r=>({id:r.id,state:r.status==="DRAFT"?"waiting" as const:"inForce" as const,by:r.createdBy,source:r.basisRef,
    lines:[tr("Most work that may be lost","Travail perdu au maximum")+": "+long(r.rpoObjectiveSeconds),tr("Longest time down","Arrêt le plus long")+": "+long(r.rtoObjectiveSeconds),
     tr("Oldest checked backup","Sauvegarde vérifiée la plus ancienne")+": "+long(r.maxVerifiedBackupAgeSeconds),tr("Restore practised every","Restauration essayée tous les")+": "+long(r.drillIntervalSeconds)]}))}
   approve={id=>step(id,"approval",tr("Approved. The goals are in force.","Approuvé. Les objectifs sont en vigueur."))}
   retire={id=>step(id,"retirement",tr("Taken out of use.","Retiré de l’usage."))}/>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void save();}}>
   <RequiredNote lang={locale}/>
   <FormSection legend={tr("New goals","Nouveaux objectifs")} columns={2}>
    {number("loss",tr("Most work that may be lost (minutes)","Travail perdu au maximum (minutes)"),100000)}
    {number("down",tr("Longest time down (hours)","Arrêt le plus long (heures)"),10000)}
    {number("age",tr("Oldest checked backup (hours)","Sauvegarde vérifiée la plus ancienne (heures)"),10000)}
    {number("drill",tr("Practise a restore every (days)","Essayer une restauration tous les (jours)"),3650)}
    <Field lang={locale} label={tr("Decision or document behind these goals","Décision ou document à l’origine de ces objectifs")} required wide error={tried&&v.basis.trim().length<3?tr("Write at least 3 characters.","Écrivez au moins 3 caractères."):null}><input value={v.basis} maxLength={160} autoComplete="off" onChange={e=>set({basis:e.target.value})}/></Field>
   </FormSection>
   <Outcome done={done} error={error}/>
   <FormActions primary={tr("Send for approval","Envoyer pour approbation")} icon={<Send aria-hidden="true"/>} busy={busy}/>
  </form>
 </div>;
}
