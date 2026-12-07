"use client";
import {Building2,Plus,UserCheck} from "lucide-react";
import {FacilityDateTimeInput} from "../dashboards/kit/SafetyControls";
import {Field,FormSection,RequiredNote} from "../dashboards/kit/Form";
import {stateLabel} from "../../lib/clinical/server-message";
import {useState} from "react";
import {bff,csrfHeader,uuid} from "../../lib/clinical-bff";
import styles from "../../app/workforce/referrals/referrals.module.css";
import act from "../shared-pickers/actions.module.css";

/** M04-S04 ward creation, bed creation and ward privilege grant for the selected ward, through the existing BFF routes. The server stays authoritative for bed:manage and for the staff member named. */
type Locale="en"|"fr";
type Phase="idle"|"saving"|"done"|"exists"|"signin"|"denied"|"conflict"|"invalid"|"unavailable";
const PRIVILEGES=["ADMIT","TRANSFER","DISCHARGE"] as const;
const dict={
 en:{title:"Ward beds and staff privileges",needWard:"Select a ward first.",code:"New bed code",needCode:"Enter a bed code.",create:"Create bed",staff:"Staff account ID",staffHint:"The account identifier from your identity administrator.",newWard:"New ward",wardCode:"Ward code",wardName:"Ward name",addWard:"Create ward",needWardFields:"Enter a ward code and a ward name.",codeHint:"Capital letters, digits, hyphen or underscore; 32 characters at most.",until:"Privilege ends (optional)",badUntil:"The end time must be in the future.",bedSection:"New bed",grantSection:"Staff ward privilege",privilege:"Ward privilege",needStaff:"Enter a valid staff account ID.",grant:"Grant ward privilege",
  idle:"No change submitted.",saving:"Submitting",done:"Accepted by the service.",exists:"This privilege is already granted. Nothing was changed.",signin:"Hospital sign-in required.",denied:"Your role cannot manage this ward.",conflict:"Refused: the record is in conflict with the current state.",invalid:"Check the entered values.",unavailable:"Ward service unavailable. Nothing was changed."},
 fr:{title:"Lits du service et droits du personnel",needWard:"Sélectionnez d'abord un service.",code:"Code du nouveau lit",needCode:"Saisissez un code de lit.",create:"Créer le lit",staff:"Identifiant du compte du personnel",staffHint:"L'identifiant de compte fourni par votre administrateur des identités.",newWard:"Nouveau service",wardCode:"Code du service",wardName:"Nom du service",addWard:"Créer le service",needWardFields:"Saisissez un code et un nom de service.",codeHint:"Majuscules, chiffres, trait d'union ou soulignement ; 32 caractères au plus.",until:"Fin du droit (facultatif)",badUntil:"La fin doit être dans le futur.",bedSection:"Nouveau lit",grantSection:"Droit du personnel sur le service",privilege:"Droit sur le service",needStaff:"Saisissez un identifiant de compte valide.",grant:"Accorder le droit sur le service",
  idle:"Aucune modification envoyée.",saving:"Envoi",done:"Acceptée par le service.",exists:"Ce droit est déjà accordé. Rien n'a été modifié.",signin:"Connexion hospitalière requise.",denied:"Votre rôle ne permet pas de gérer ce service.",conflict:"Refusé : l'enregistrement est en conflit avec l'état actuel.",invalid:"Vérifiez les valeurs saisies.",unavailable:"Service indisponible. Rien n'a été modifié."}
} as const;
const failure=(status:number):Phase=>status===401?"signin":status===403||status===404?"denied":status===409?"conflict":status===400||status===422?"invalid":"unavailable";

export function WardAdminPanel({lang,ward,onChanged}:{lang:Locale;ward:string;onChanged:()=>Promise<void>}){
 const t=dict[lang];
 const [code,setCode]=useState(""),[staff,setStaff]=useState(""),[privilege,setPrivilege]=useState<typeof PRIVILEGES[number]>("ADMIT");
 const [wardCode,setWardCode]=useState(""),[wardName,setWardName]=useState(""),[until,setUntil]=useState("");
 const [phase,setPhase]=useState<Phase>("idle"),[created,setCreated]=useState("");
 const busy=phase==="saving";
 const CODE=/^[A-Z0-9][A-Z0-9_-]{0,31}$/;
 const wardWhy=CODE.test(wardCode)&&wardName.trim()?"":t.needWardFields;
 const createWhy=!ward?t.needWard:CODE.test(code)?"":t.needCode;
 const grantWhy=!ward?t.needWard:!uuid.test(staff)?t.needStaff:until&&!(Date.parse(until)>Date.now())?t.badUntil:"";
 const createWard=async()=>{
  if(busy||wardWhy)return;setPhase("saving");
  const r=await bff<{wardId:string}>("beds","POST","ward",{body:{code:wardCode,name:wardName.trim()}});
  if(!r.ok){setPhase(failure(r.status));return;}
  setWardCode("");setWardName("");setPhase("done");await onChanged();
 };
 const create=async()=>{
  if(busy||createWhy)return;setPhase("saving");
  const r=await bff<{bedId:string}>("beds","POST","bed/"+ward,{body:{code}});
  if(!r.ok){setPhase(failure(r.status));return;}
  setCreated(r.data.bedId);setCode("");setPhase("done");await onChanged();
 };
 const grant=async()=>{
  if(busy||grantWhy)return;setPhase("saving");
  try{
   const r=await fetch("/api/clinical/adt/wards/"+ward+"/staff-grants",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
    headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify({staffId:staff.toLowerCase(),privilege,...(until?{validUntil:new Date(until).toISOString()}:{})})});
   setPhase(r.status===200?"done":r.status===409?"exists":failure(r.status));
  }catch{setPhase("unavailable");}
 };
 return <section className={styles.panel} aria-label={t.title}><h2>{t.title}</h2>
  <RequiredNote lang={lang}/>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void createWard();}}>
   <FormSection legend={t.newWard} columns={2}>
    <Field label={t.wardCode} lang={lang} required hint={t.codeHint}><input id="wa-ward-code" value={wardCode} maxLength={32} spellCheck={false} autoComplete="off" onChange={e=>setWardCode(e.target.value.toUpperCase())}/></Field>
    <Field label={t.wardName} lang={lang} required><input id="wa-ward-name" value={wardName} maxLength={120} autoComplete="off" onChange={e=>setWardName(e.target.value)}/></Field>
   </FormSection>
   <div className={styles.actions}><button className={act.secondary+" button"} type="submit" disabled={busy||Boolean(wardWhy)} aria-describedby={wardWhy?"wa-ward-why":undefined}><Building2 aria-hidden="true"/>{t.addWard}</button></div>
   {wardWhy&&<small id="wa-ward-why">{wardWhy}</small>}
  </form>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void create();}}>
   <FormSection legend={t.bedSection} columns={2}>
    <Field label={t.code} lang={lang} required hint={t.codeHint}><input id="wa-code" value={code} maxLength={32} spellCheck={false} autoComplete="off" onChange={e=>setCode(e.target.value.toUpperCase())}/></Field>
   </FormSection>
   <div className={styles.actions}><button className="button" type="submit" disabled={busy||Boolean(createWhy)} aria-describedby={createWhy?"wa-create-why":undefined}><Plus aria-hidden="true"/>{t.create}</button></div>
   {createWhy&&<small id="wa-create-why">{createWhy}</small>}
  </form>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void grant();}}>
   <FormSection legend={t.grantSection} columns={2}>
    <Field label={t.staff} lang={lang} required hint={t.staffHint}><input id="wa-staff" value={staff} maxLength={36} spellCheck={false} autoComplete="off" onChange={e=>setStaff(e.target.value.trim())}/></Field>
    <Field label={t.privilege} lang={lang} required><select id="wa-priv" value={privilege} onChange={e=>setPrivilege(e.target.value as typeof PRIVILEGES[number])}>{PRIVILEGES.map(p=><option key={p} value={p}>{stateLabel(p,lang)}</option>)}</select></Field>
    <Field label={t.until} lang={lang}><FacilityDateTimeInput id="wa-until" lang={lang} value={until} onChange={setUntil}/></Field>
   </FormSection>
   <div className={styles.actions}><button className="button" type="submit" disabled={busy||Boolean(grantWhy)} aria-describedby={grantWhy?"wa-grant-why":undefined}><UserCheck aria-hidden="true"/>{t.grant}</button></div>
   {grantWhy&&<small id="wa-grant-why">{grantWhy}</small>}
  </form>
  <div role="status" aria-live="polite" data-ward-admin-status={phase}>{t[phase]}{created&&phase==="done"&&<span data-created-bed={created}/>}</div>
 </section>;
}
