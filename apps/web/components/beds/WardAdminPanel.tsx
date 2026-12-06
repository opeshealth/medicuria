"use client";
import {Plus,UserCheck} from "lucide-react";
import {stateLabel} from "../../lib/clinical/server-message";
import {useState} from "react";
import {bff,csrfHeader,uuid} from "../../lib/clinical-bff";
import styles from "../../app/workforce/referrals/referrals.module.css";

/** M04-S04 bed creation and ward privilege grant for the selected ward, through the existing BFF routes. The server stays authoritative for bed:manage and for the staff member named. */
type Locale="en"|"fr";
type Phase="idle"|"saving"|"done"|"exists"|"signin"|"denied"|"conflict"|"invalid"|"unavailable";
const PRIVILEGES=["ADMIT","TRANSFER","DISCHARGE"] as const;
const dict={
 en:{title:"Ward beds and staff privileges",needWard:"Select a ward first.",code:"New bed code",needCode:"Enter a bed code.",create:"Create bed",staff:"Staff ID",privilege:"Ward privilege",needStaff:"Enter a valid staff ID.",grant:"Grant ward privilege",
  idle:"No change submitted.",saving:"Submitting",done:"Accepted by the service.",bedId:"Bed ID:",exists:"This privilege is already granted. Nothing was changed.",signin:"Hospital sign-in required.",denied:"Your role cannot manage this ward.",conflict:"Refused: the record is in conflict with the current state.",invalid:"Check the entered values.",unavailable:"Ward service unavailable. Nothing was changed."},
 fr:{title:"Lits du service et droits du personnel",needWard:"Sélectionnez d'abord un service.",code:"Code du nouveau lit",needCode:"Saisissez un code de lit.",create:"Créer le lit",staff:"Identifiant du membre du personnel",privilege:"Droit sur le service",needStaff:"Saisissez un Identifiant de personnel valide.",grant:"Accorder le droit sur le service",
  idle:"Aucune modification envoyée.",saving:"Envoi",done:"Acceptée par le service.",bedId:"Identifiant du lit :",exists:"Ce droit est déjà accordé. Rien n'a été modifié.",signin:"Connexion hospitalière requise.",denied:"Votre rôle ne permet pas de gérer ce service.",conflict:"Refusé : l'enregistrement est en conflit avec l'état actuel.",invalid:"Vérifiez les valeurs saisies.",unavailable:"Service indisponible. Rien n'a été modifié."}
} as const;
const failure=(status:number):Phase=>status===401?"signin":status===403||status===404?"denied":status===409?"conflict":status===400||status===422?"invalid":"unavailable";

export function WardAdminPanel({lang,ward,onChanged}:{lang:Locale;ward:string;onChanged:()=>Promise<void>}){
 const t=dict[lang];
 const [code,setCode]=useState(""),[staff,setStaff]=useState(""),[privilege,setPrivilege]=useState<typeof PRIVILEGES[number]>("ADMIT");
 const [phase,setPhase]=useState<Phase>("idle"),[created,setCreated]=useState("");
 const busy=phase==="saving";
 const createWhy=!ward?t.needWard:code.trim()?"":t.needCode;
 const grantWhy=!ward?t.needWard:uuid.test(staff)?"":t.needStaff;
 const create=async()=>{
  setPhase("saving");setCreated("");
  const r=await bff<{bedId:string}>("beds","POST","bed/"+ward,{body:{code:code.trim()}});
  if(!r.ok){setPhase(failure(r.status));return;}
  setCreated(r.data.bedId);setCode("");setPhase("done");await onChanged();
 };
 const grant=async()=>{
  setPhase("saving");setCreated("");
  try{
   const r=await fetch("/api/clinical/adt/wards/"+ward+"/staff-grants",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
    headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify({staffId:staff.toLowerCase(),privilege})});
   setPhase(r.status===200?"done":r.status===409?"exists":failure(r.status));
  }catch{setPhase("unavailable");}
 };
 return <section className={styles.panel} aria-label={t.title}><h2>{t.title}</h2>
  <div className={styles.grid}>
   <label className={styles.field} htmlFor="wa-code">{t.code}<input id="wa-code" value={code} maxLength={64} spellCheck={false} autoComplete="off" onChange={e=>setCode(e.target.value)}/></label>
   <label className={styles.field} htmlFor="wa-staff">{t.staff}<input id="wa-staff" value={staff} maxLength={36} spellCheck={false} autoComplete="off" onChange={e=>setStaff(e.target.value.trim())}/></label>
   <label className={styles.field} htmlFor="wa-priv">{t.privilege}<select id="wa-priv" value={privilege} onChange={e=>setPrivilege(e.target.value as typeof PRIVILEGES[number])}>{PRIVILEGES.map(p=><option key={p} value={p}>{stateLabel(p,lang)}</option>)}</select></label>
  </div>
  <div className={styles.actions}>
   <span><button className="button" type="button" disabled={busy||Boolean(createWhy)} aria-describedby={createWhy?"wa-create-why":undefined} onClick={()=>void create()}><Plus aria-hidden="true"/>{t.create}</button>{createWhy&&<small id="wa-create-why"> {createWhy}</small>}</span>
   <span><button className="button" type="button" disabled={busy||Boolean(grantWhy)} aria-describedby={grantWhy?"wa-grant-why":undefined} onClick={()=>void grant()}><UserCheck aria-hidden="true"/>{t.grant}</button>{grantWhy&&<small id="wa-grant-why"> {grantWhy}</small>}</span>
  </div>
  <div role="status" aria-live="polite" data-ward-admin-status={phase}>{t[phase]}{created&&<> {t.bedId} <code data-created-bed={created}>{created}</code></>}</div>
 </section>;
}
