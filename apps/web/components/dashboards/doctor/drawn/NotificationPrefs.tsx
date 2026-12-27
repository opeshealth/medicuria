"use client";
/**
 * Per-type notification delivery choices (M37, V519): one toggle per ordinary notification type; urgent and critical are
 * always on and have no toggle. Read and written through the person's own preferences endpoint
 * (GET/PUT /api/operations/connectors/M37/notification-preferences, m37:inbox; types with no stored row are enabled).
 * The operations proxy allows the path (app/api/operations/proxy, m37TypePreferences); the doctor job holds m37:inbox through clinician.
 */
import {useEffect,useState} from "react";
import {Save} from "lucide-react";
import {csrfHeader} from "../../../../lib/clinical-bff";
import {serverMessage,refusedMessage} from "../../../../lib/clinical/server-message";
import {Btn,cx,type Lang} from "./Kit";

type Pref={type:string;enabled:boolean;alwaysOn?:boolean};
const LABELS:Record<string,{en:string;fr:string}>={
 RESULTS:{en:"Results",fr:"Résultats"},IMAGING:{en:"Imaging",fr:"Imagerie"},PATIENTS:{en:"Patients",fr:"Patients"},
 APPOINTMENTS:{en:"Appointments",fr:"Rendez-vous"},STOCK:{en:"Stock requests",fr:"Demandes de stock"},TASKS:{en:"Tasks",fr:"Tâches"},
 HANDOVER:{en:"Handover",fr:"Transmissions"},MEDICINES:{en:"Medicines",fr:"Médicaments"},PATIENT_SAFETY:{en:"Patient safety",fr:"Sécurité des patients"},
 PRESCRIPTIONS:{en:"Prescriptions",fr:"Ordonnances"},ARRIVALS:{en:"Arrivals",fr:"Arrivées"},CLAIMS:{en:"Claims",fr:"Dossiers d’assurance"},
 PAYMENTS:{en:"Payments",fr:"Paiements"},APPROVALS:{en:"Approvals",fr:"Approbations"},MESSAGES:{en:"Messages",fr:"Messages"},
 SYSTEM:{en:"System",fr:"Système"},OTHER:{en:"Other",fr:"Autre"},
};
const TEXT={
 en:{always:"Urgent and critical",alwaysLine:"Always on. They cannot be turned off.",ordinary:"Ordinary {k} notifications",save:"Save",saving:"Saving…",saved:"Your notification choices are saved.",failed:"Your choices could not be saved: ",reading:"Reading your notification choices.",unread:"Your notification choices could not be read. This does not mean they are off."},
 fr:{always:"Urgentes et critiques",alwaysLine:"Toujours actives. Elles ne peuvent pas être coupées.",ordinary:"Notifications ordinaires : {k}",save:"Enregistrer",saving:"Enregistrement…",saved:"Vos choix de notifications sont enregistrés.",failed:"Vos choix n’ont pas pu être enregistrés : ",reading:"Lecture de vos choix de notifications.",unread:"Vos choix de notifications n’ont pas pu être lus. Cela ne signifie pas qu’ils sont désactivés."},
} as const;
const URL="/api/operations/proxy/connectors/M37/notification-preferences";

export function NotificationPrefs({lang}:{lang:Lang}){
 const t=TEXT[lang];
 const [prefs,setPrefs]=useState<Pref[]|null>(null),[failed,setFailed]=useState(false),[busy,setBusy]=useState(false),[msg,setMsg]=useState("");
 useEffect(()=>{let live=true;void fetch(URL,{headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store"}).then(async r=>{
  if(!live)return;
  if(!r.ok){setFailed(true);return;}
  const b=await r.json().catch(()=>null) as {preferences?:Pref[]}|null;
  if(b&&Array.isArray(b.preferences))setPrefs(b.preferences);else setFailed(true);}).catch(()=>{if(live)setFailed(true);});
  return()=>{live=false;};},[]);
 const toggle=(type:string,on:boolean)=>{setPrefs(p=>p?p.map(x=>x.type===type?{...x,enabled:on}:x):p);setMsg("");};
 /** Saves the person's own choices. Urgent and critical messages have no switch and are always delivered. */
 const save=async()=>{
  if(!prefs)return;setBusy(true);setMsg("");
  try{
   const r=await fetch(URL,{method:"PUT",headers:{Accept:"application/json","Content-Type":"application/json",...csrfHeader()},credentials:"same-origin",body:JSON.stringify({preferences:prefs.map(p=>({type:p.type,enabled:p.enabled}))})});
   if(!r.ok){let code="request_failed";try{const e=await r.json() as {error?:string};if(typeof e.error==="string")code=e.error;}catch{/* generic */}
    setMsg(refusedMessage(t.failed,code,lang));return;}
   const b=await r.json().catch(()=>null) as {preferences?:Pref[]}|null;
   if(b&&Array.isArray(b.preferences))setPrefs(b.preferences);
   setMsg(t.saved);
  }catch{setMsg(t.failed+serverMessage("request_failed",lang));}
  finally{setBusy(false);}};
 if(failed)return <p role="alert">{t.unread}</p>;
 if(!prefs)return <p role="status">{t.reading}</p>;
 return <>
  <ul className={cx.lines}>
   <li className={cx.line}><input type="checkbox" checked disabled aria-label={t.always}/><span><b className={cx.n}>{t.always}</b><small>{t.alwaysLine}</small></span></li>
   {prefs.map(p=>{const label=LABELS[p.type]?LABELS[p.type][lang]:p.type;return <li key={p.type} className={cx.line}>
    <input type="checkbox" checked={p.enabled} onChange={e=>toggle(p.type,e.target.checked)} aria-label={label}/>
    <span><b className={cx.n}>{label}</b><small>{t.ordinary.replace("{k}",label.toLocaleLowerCase(lang))}</small></span></li>;})}
  </ul>
  {msg&&<p role={msg===t.saved?"status":"alert"}>{msg}</p>}
  <div className={cx.acts}><Btn primary icon={Save} busy={busy} onClick={()=>void save()}>{busy?t.saving:t.save}</Btn></div>
 </>;
}
export default NotificationPrefs;
