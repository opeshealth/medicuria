"use client";
import {refusedMessage} from "../../lib/clinical/server-message";
import {useCallback,useEffect,useState} from "react";
import {Save} from "lucide-react";
import styles from "../../app/workforce/referrals/referrals.module.css";
import v24 from "./notification-actions.module.css";
import {Field} from "../dashboards/kit";
import {UnreadList,type ReadFailure} from "../app-shell/ListRead";
import type {NotificationApi} from "./NotificationWorkbench";
type Rule="FORM"|"ALWAYS"|"OFF";
type CriticalNote={rule:Rule;revision:number};
const RULES:Rule[]=["FORM","ALWAYS","OFF"];
const PATH="connectors/M37/settings/critical-acknowledgement-note";
const dict={
 en:{heading:"Note when a critical message is acknowledged",note:"The note says what the person did. It is kept with the acknowledgement and cannot be changed afterwards.",label:"Note for a critical message",save:"Save note rule",ok:"The note rule is saved.",refused:"Action refused: ",
  rule:{FORM:"Required on pages that have a note field (default)",ALWAYS:"Required on every page",OFF:"Optional"} as Record<Rule,string>,
  always:"A page without a note field will not be able to acknowledge a critical message."},
 fr:{heading:"Note à l’acquittement d’un message critique",note:"La note indique ce que la personne a fait. Elle est conservée avec l’acquittement et ne peut plus être modifiée.",label:"Note pour un message critique",save:"Enregistrer la règle",ok:"La règle de la note est enregistrée.",refused:"Action refusée : ",
  rule:{FORM:"Obligatoire sur les pages qui ont un champ de note (par défaut)",ALWAYS:"Obligatoire sur toutes les pages",OFF:"Facultative"} as Record<Rule,string>,
  always:"Une page sans champ de note ne pourra pas acquitter un message critique."}
} as const;
/**
 * M37-S03: the hospital setting m37.criticalAcknowledgementNote (V1278). It shares the revision of the delivery settings row, so the new
 * revision goes back to the screen (onRevision) and the channel form next to it stays savable without losing what was typed there.
 */
export function CriticalNoteRule({api,lang,revision,onRevision}:{api:NotificationApi;lang:"en"|"fr";revision:number;onRevision:(revision:number)=>void}){
 const t=dict[lang],[rule,setRule]=useState<Rule|null>(null),[failed,setFailed]=useState<ReadFailure|null>(null),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const load=useCallback(async()=>{const r=await api<CriticalNote>("GET",PATH);if(r.ok){setRule(r.data.rule);setFailed(null);}else{setRule(null);setFailed({status:r.status,code:r.error});}},[api]);
 useEffect(()=>{void load();},[load]);
 if(rule===null)return failed?<div className={styles.panel}><h2>{t.heading}</h2><UnreadList failure={failed}/></div>:null;
 const save=async()=>{if(busy)return;setBusy(true);setNotice("");
  try{const r=await api<{revision:number}>("PUT",PATH,{rule,expectedRevision:revision});setNotice(r.ok?t.ok:refusedMessage(t.refused,r.error,lang));if(r.ok)onRevision(r.data.revision);}finally{setBusy(false);}};
 return <div className={styles.panel}><h2>{t.heading}</h2><p>{t.note}</p>
  <div className="form-stack"><Field label={t.label} lang={lang} hint={rule==="ALWAYS"?t.always:undefined}><select id="cfg-critical-note" value={rule} onChange={e=>{setRule(e.target.value as Rule);setNotice("");}}>{RULES.map(r=><option key={r} value={r}>{t.rule[r]}</option>)}</select></Field></div>
  <div className={styles.actions}><button type="button" className={v24.primary} disabled={busy} onClick={()=>void save()}><Save className="icon-md" aria-hidden="true"/>{t.save}</button></div>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div></div>;
}
