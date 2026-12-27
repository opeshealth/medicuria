"use client";
/**
 * Hospital settings, Clinical: who writes and approves the prescribing rule package, and how long a clinical review and a competency may stay valid.
 * All three are saved together with the version the administrator saw. The content service decides who may (m30:governance_settings) and keeps the audit record.
 */
import {Save} from "lucide-react";
import {useCallback,useEffect,useState} from "react";
import type {FormEvent} from "react";
import {call} from "../../lib/content/client";
import {errorKey,translate} from "../../lib/content/i18n";
import {Field,FormActions,FormError,FormSection,Panel,StateMessage} from "../dashboards/kit";
import type {Locale} from "./text";
import {FieldHelp} from "./Explain";

type Mode="THREE_JOBS"|"MEDICAL_DIRECTORS";
type Decider="MEDICAL_DIRECTOR"|"HOSPITAL_DIRECTOR"|"EITHER";
type Values={/** Absent from a service of an earlier release. */governanceDecider?:Decider;competencyMaxDays:number;approvalMaxDays:number;rulePackageApproval:Mode;revision:number};
const W={
 en:{title:"Clinical rules and reviews",sub:"Who writes and approves the prescribing rule package, and how long reviews stay valid. The writer and the two reviewers are always three different people.",
  loading:"Reading the clinical settings",failed:"The clinical settings could not be read.",denied:"Your job cannot read these settings. The hospital director, the facility administrator or the IT administrator can.",
  notAllowed:"You may not change these settings. The hospital director, the facility administrator or the IT administrator can.",save:"Save clinical settings",saved:"Saved. The new settings apply now.",stale:"Someone else changed these settings. The latest values are shown; check them and save again."},
 fr:{title:"Règles et revues cliniques",sub:"Qui rédige et approuve les règles de prescription, et la durée de validité des revues. Le rédacteur et les deux relecteurs sont toujours trois personnes différentes.",
  loading:"Lecture des paramètres cliniques",failed:"Les paramètres cliniques n’ont pas pu être lus.",denied:"Votre poste ne peut pas lire ces paramètres. Le directeur de l’hôpital, l’administrateur de l’établissement ou l’administrateur informatique le peut.",
  notAllowed:"Vous ne pouvez pas modifier ces paramètres. Le directeur de l’hôpital, l’administrateur de l’établissement ou l’administrateur informatique le peut.",save:"Enregistrer les paramètres cliniques",saved:"Enregistré. Les nouveaux paramètres s’appliquent maintenant.",stale:"Quelqu’un d’autre a modifié ces paramètres. Les dernières valeurs sont affichées ; vérifiez-les et enregistrez à nouveau."},
} as const;
const within=(v:string,max:number)=>/^[0-9]{1,4}$/.test(v)&&Number(v)>=1&&Number(v)<=max;

export function GovernanceSettingsForm({locale}:{locale:Locale}){
 const t=W[locale];
 const [read,setRead]=useState<Values|"loading"|"denied"|"failed">("loading");
 const [mode,setMode]=useState<Mode>("THREE_JOBS"),[decider,setDecider]=useState<Decider|undefined>(),[approval,setApproval]=useState(""),[competency,setCompetency]=useState("");
 const [busy,setBusy]=useState(false),[msg,setMsg]=useState<{ok:boolean;text:string}|null>(null);
 const load=useCallback(async()=>{
  const r=await call<Values>("GET","governance/settings");
  if(!r.ok){setRead(r.status===401||r.status===403?"denied":"failed");return;}
  setRead(r.data);setMode(r.data.rulePackageApproval);setDecider(r.data.governanceDecider);setApproval(String(r.data.approvalMaxDays));setCompetency(String(r.data.competencyMaxDays));
 },[]);
 // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the service; state is set after the answer
 useEffect(()=>{void load();},[load]);
 if(read==="loading")return <Panel title={t.title} description={t.sub}><StateMessage kind="loading" message={t.loading} lang={locale}/></Panel>;
 if(read==="denied")return <Panel title={t.title} description={t.sub}><StateMessage kind="denied" message={t.denied} lang={locale}/></Panel>;
 if(read==="failed")return <Panel title={t.title} description={t.sub}><StateMessage kind="error" message={t.failed} lang={locale} onRetry={()=>void load()}/></Panel>;
 const ready=within(approval,366)&&within(competency,1096);
 const submit=async(e:FormEvent)=>{
  e.preventDefault();if(busy||!ready)return;setBusy(true);setMsg(null);
  const r=await call<Values>("POST","governance/settings",{body:{competencyMaxDays:Number(competency),approvalMaxDays:Number(approval),expectedRevision:read.revision,rulePackageApproval:mode,...(decider?{governanceDecider:decider}:{})}});
  setBusy(false);
  if(r.ok){setMsg({ok:true,text:t.saved});await load();return;}
  if(r.code==="stale_version"){setMsg({ok:false,text:t.stale});await load();return;}
  setMsg({ok:false,text:r.code!=="own_access_forbidden"&&(r.status===401||r.status===403)?t.notAllowed:translate(locale,errorKey(r.code))});
 };
 return <Panel title={t.title} description={t.sub}>
  <form className="form-stack" noValidate onSubmit={e=>void submit(e)} data-governance-settings-form>
   <FormSection legend={t.title} columns={2}>
    <Field lang={locale} label={translate(locale,"gv.rulePackage")} help={<FieldHelp id="rulePackage" name={translate(locale,"gv.rulePackage")} locale={locale}/>} required wide><select id="governance-setting-rule-package" value={mode} onChange={e=>setMode(e.target.value as Mode)}><option value="THREE_JOBS">{translate(locale,"gv.rulePackage.THREE_JOBS")}</option><option value="MEDICAL_DIRECTORS">{translate(locale,"gv.rulePackage.MEDICAL_DIRECTORS")}</option></select></Field>
    {decider&&<Field lang={locale} label={translate(locale,"gv.decider")} help={<FieldHelp id="decider" name={translate(locale,"gv.decider")} locale={locale}/>} required wide><select id="governance-setting-decider" value={decider} onChange={e=>setDecider(e.target.value as Decider)}><option value="MEDICAL_DIRECTOR">{translate(locale,"gv.decider.MEDICAL_DIRECTOR")}</option><option value="HOSPITAL_DIRECTOR">{translate(locale,"gv.decider.HOSPITAL_DIRECTOR")}</option><option value="EITHER">{translate(locale,"gv.decider.EITHER")}</option></select></Field>}
    <Field lang={locale} label={translate(locale,"gv.maxApproval")} help={<FieldHelp id="maxApproval" name={translate(locale,"gv.maxApproval")} locale={locale}/>} required><input type="text" inputMode="numeric" maxLength={3} autoComplete="off" value={approval} onChange={e=>setApproval(e.target.value.trim())}/></Field>
    <Field lang={locale} label={translate(locale,"gv.maxCompetency")} help={<FieldHelp id="maxCompetency" name={translate(locale,"gv.maxCompetency")} locale={locale}/>} required><input type="text" inputMode="numeric" maxLength={4} autoComplete="off" value={competency} onChange={e=>setCompetency(e.target.value.trim())}/></Field>
   </FormSection>
   <FormError message={msg&&!msg.ok?msg.text:null}/>
   <p role="status" aria-live="polite">{msg?.ok?msg.text:""}</p>
   <FormActions primary={t.save} icon={<Save aria-hidden="true"/>} busy={busy} disabled={!ready}/>
  </form>
 </Panel>;
}
