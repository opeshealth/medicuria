"use client";
/** Delivery settings of M37: this hospital's share of the message provider account, and its limits. The notification service checks every value. */
import {refusedMessage} from "../../lib/clinical/server-message";
import {useCallback,useEffect,useState} from "react";
import {Save} from "lucide-react";
import styles from "../../app/workforce/referrals/referrals.module.css";
import v24 from "./notification-actions.module.css";
import {Field,FormSection} from "../dashboards/kit";
import {UnreadList,type ReadFailure} from "../app-shell/ListRead";
import type {NotificationApi} from "./NotificationWorkbench";
type Share={provider:string;accountPerMinute:number;reservePercent:number;perMinute:number|null;allocatedElsewhere:number;revision:number};
const dict={
 en:{heading:"Share of the provider account",note:"All hospitals share one provider account. Part of it is kept for urgent messages. Internal messages and local escalation do not use it.",account:"Account limit per minute",kept:"Kept for urgent messages",elsewhere:"Promised to other hospitals",own:"This hospital, messages per minute",unset:"No share is set: this hospital uses what is not promised to another.",save:"Save share",ok:"The share is saved.",refused:"Action refused: ",invalid:"Enter a whole number that fits in the account."},
 fr:{heading:"Part du compte fournisseur",note:"Tous les hôpitaux partagent un compte fournisseur. Une partie est gardée pour les messages urgents. Les messages internes et l'escalade locale ne l'utilisent pas.",account:"Limite du compte par minute",kept:"Gardé pour les messages urgents",elsewhere:"Promis à d'autres hôpitaux",own:"Cet hôpital, messages par minute",unset:"Aucune part n'est fixée : cet hôpital utilise ce qui n'est pas promis à un autre.",save:"Enregistrer la part",ok:"La part est enregistrée.",refused:"Action refusée : ",invalid:"Saisissez un nombre entier qui tient dans le compte."}
} as const;
/** M37-S03: the share of the provider account for this hospital. The server checks the sum of all shares. */
export function ProviderShare({api,lang}:{api:NotificationApi;lang:"en"|"fr"}){
 const t=dict[lang],[share,setShare]=useState<Share|null>(null),[failed,setFailed]=useState<ReadFailure|null>(null),[value,setValue]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const load=useCallback(async()=>{const r=await api<Share>("GET","connectors/M37/allocation");if(r.ok){setShare(r.data);setValue(r.data.perMinute===null?"":String(r.data.perMinute));setFailed(null);}else{setShare(null);setFailed({status:r.status,code:r.error});}},[api]);
 useEffect(()=>{void load();},[load]);
 if(!share)return failed?<div className={styles.panel}><h2>{t.heading}</h2><UnreadList failure={failed}/></div>:null;
 const save=async()=>{const n=Number(value);
  if(!value.trim()||!Number.isInteger(n)||n<0||n+share.allocatedElsewhere>share.accountPerMinute){setNotice(t.invalid);return;}
  if(busy)return;setBusy(true);setNotice("");
  try{const r=await api("PUT","connectors/M37/allocation",{perMinute:n,expectedRevision:share.revision});setNotice(r.ok?t.ok:refusedMessage(t.refused,r.error,lang));if(r.ok)await load();}finally{setBusy(false);}};
 return <div className={styles.panel}><h2>{t.heading}</h2><p>{t.note}</p>
  <p>{t.account}: {share.accountPerMinute} · {t.kept}: {share.reservePercent}% · {t.elsewhere}: {share.allocatedElsewhere}</p>
  {share.perMinute===null&&<p className={styles.muted}>{t.unset}</p>}
  <div className="form-stack"><Field label={t.own} lang={lang}><input id="cfg-share" inputMode="numeric" value={value} onChange={e=>setValue(e.target.value)}/></Field></div>
  <div className={styles.actions}><button type="button" className={v24.primary} disabled={busy} onClick={()=>void save()}><Save className="icon-md" aria-hidden="true"/>{t.save}</button></div>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div></div>;
}
type Limits={facilityPerMinute:number;recipientPerMinute:number;reservePercent:number;routineSeverities:string[];revision:number};
const limitText={
 en:{heading:"Delivery limits of this hospital",note:"A change applies to the next message.",facility:"Messages per minute, whole hospital",recipient:"Messages per minute, one receiver (1 to 60)",reserve:"Kept for urgent messages, percent (5 to 50, default 20)",routine:"Routine severities, separated by commas. Every other severity is urgent. CRITICAL and EMERGENCY are always urgent.",save:"Save limits",ok:"The limits are saved.",refused:"Action refused: ",invalid:"Check the entered values."},
 fr:{heading:"Limites d'envoi de cet hôpital",note:"Un changement s'applique au message suivant.",facility:"Messages par minute, tout l'hôpital",recipient:"Messages par minute, un destinataire (1 à 60)",reserve:"Gardé pour les messages urgents, pour cent (5 à 50, 20 par défaut)",routine:"Gravités courantes, séparées par des virgules. Toute autre gravité est urgente. CRITICAL et EMERGENCY sont toujours urgentes.",save:"Enregistrer les limites",ok:"Les limites sont enregistrées.",refused:"Action refusée : ",invalid:"Vérifiez les valeurs saisies."}
} as const;
/** M37-S03: limits, urgent share and routine severities of this hospital. */
export function DeliveryLimits({api,lang}:{api:NotificationApi;lang:"en"|"fr"}){
 const t=limitText[lang],[revision,setRevision]=useState<number|null>(null),[failed,setFailed]=useState<ReadFailure|null>(null),[v,setV]=useState({facility:"",recipient:"",reserve:"",routine:""}),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const load=useCallback(async()=>{const r=await api<Limits>("GET","connectors/M37/limits");if(!r.ok){setRevision(null);setFailed({status:r.status,code:r.error});return;}setFailed(null);
  setRevision(r.data.revision);setV({facility:String(r.data.facilityPerMinute),recipient:String(r.data.recipientPerMinute),reserve:String(r.data.reservePercent),routine:r.data.routineSeverities.join(", ")});},[api]);
 useEffect(()=>{void load();},[load]);
 if(revision===null)return failed?<div className={styles.panel}><h2>{t.heading}</h2><UnreadList failure={failed}/></div>:null;
 const save=async()=>{const within=(x:string,a:number,b:number)=>/^[0-9]+$/.test(x.trim())&&Number(x)>=a&&Number(x)<=b,routine=v.routine.split(",").map(x=>x.trim().toUpperCase()).filter(Boolean);
  if(!within(v.facility,1,100000)||!within(v.recipient,1,60)||!within(v.reserve,5,50)||routine.length>10||routine.some(x=>!/^[A-Z][A-Z0-9_]{0,19}$/.test(x)||x==="CRITICAL"||x==="EMERGENCY")){setNotice(t.invalid);return;}
  if(busy)return;setBusy(true);setNotice("");
  try{const r=await api("PUT","connectors/M37/limits",{facilityPerMinute:Number(v.facility),recipientPerMinute:Number(v.recipient),reservePercent:Number(v.reserve),routineSeverities:routine,expectedRevision:revision});setNotice(r.ok?t.ok:refusedMessage(t.refused,r.error,lang));if(r.ok)await load();}finally{setBusy(false);}};
 const field=(k:keyof typeof v)=><Field label={t[k]} lang={lang} wide={k==="routine"}><input id={"cfg-l-"+k} inputMode={k==="routine"?undefined:"numeric"} value={v[k]} onChange={e=>setV({...v,[k]:e.target.value})}/></Field>;
 return <div className={styles.panel}><h2>{t.heading}</h2><p>{t.note}</p><div className="form-stack"><FormSection legend={t.heading} columns={2}>{field("facility")}{field("recipient")}{field("reserve")}{field("routine")}</FormSection></div>
  <div className={styles.actions}><button type="button" className={v24.primary} disabled={busy} onClick={()=>void save()}><Save className="icon-md" aria-hidden="true"/>{t.save}</button></div>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div></div>;
}
