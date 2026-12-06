"use client";
import {useCallback,useEffect,useState} from "react";
import {Check,Send,X} from "lucide-react";
import styles from "../../app/workforce/operations/operations.module.css";
import {useT} from "../OpsLang";
import {csrfHeader} from "../../lib/clinical-bff";
/**
 * M23-S03 maintenance interval settings. A proposal never applies by itself: a DIFFERENT person with m23:pm_approve decides it (maker-checker in
 * operations-core, audited in the same transaction). A facility may tighten the safe default of a safety class but never loosen it; the service refuses.
 */
type Row=Record<string,unknown>;
const CLASSES=["CRITICAL","HIGH","MEDIUM","LOW"] as const;
const text={
 en:{title:"Change maintenance intervals",intro:"A new interval waits until another authorised person approves it. Values may only be shorter than the safe default of the class.",
  cls:"Safety class",interval:"Service interval (days, 1 to 730)",calibration:"Calibration interval (days, optional, 1 to 1095)",grace:"Grace (hours, 0 to 720)",escalate:"Escalate after (hours, 1 to 2160)",
  propose:"Propose",waiting:"Waiting for approval",approve:"Approve",reject:"Reject",none:"Nothing waits for approval.",ok:"Saved.",invalid:"Check the values against the bounds shown.",version:"Version"},
 fr:{title:"Modifier les intervalles de maintenance",intro:"Un nouvel intervalle attend l'approbation d'une autre personne autorisée. Les valeurs ne peuvent qu'être plus courtes que la valeur sûre par défaut de la classe.",
  cls:"Classe de sécurité",interval:"Intervalle d'entretien (jours, 1 à 730)",calibration:"Intervalle d'étalonnage (jours, facultatif, 1 à 1095)",grace:"Délai de grâce (heures, 0 à 720)",escalate:"Escalade après (heures, 1 à 2160)",
  propose:"Proposer",waiting:"En attente d'approbation",approve:"Approuver",reject:"Rejeter",none:"Rien n'attend d'approbation.",ok:"Enregistré.",invalid:"Vérifiez les valeurs selon les limites indiquées.",version:"Version"},
};
const int=(v:string,lo:number,hi:number)=>/^\d{1,4}$/.test(v)&&Number(v)>=lo&&Number(v)<=hi?Number(v):null;
const base="/api/operations/proxy/M23/maintenance/";
export function MaintenancePolicyForm(){
 const {lang}=useT();const t=text[lang==="fr"?"fr":"en"];
 const [rows,setRows]=useState<Row[]>([]),[f,setF]=useState<Record<string,string>>({cls:"HIGH"}),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const load=useCallback(async()=>{const r=await fetch(base+"policies",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});if(r.ok)setRows(await r.json() as Row[]);},[]);
 useEffect(()=>{void load();},[load]);
 const send=async(path:string,body:Record<string,unknown>)=>{
  if(busy)return;setBusy(true);setNotice("");
  try{
   const commandId=crypto.randomUUID();
   const r=await fetch(base+path,{method:"POST",credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":commandId,...csrfHeader()},body:JSON.stringify({...body,commandId})});
   if(r.ok){setNotice(t.ok);await load();}else{const e=await r.json().catch(()=>({})) as {error?:string};setNotice(String(e.error??r.status).replaceAll("_"," "));}
  }finally{setBusy(false);}
 };
 const propose=()=>{
  const interval=int(f.interval??"",1,730),grace=int(f.grace??"",0,720),esc=int(f.escalate??"",1,2160);
  const cal=(f.calibration??"")===""?null:int(f.calibration,1,1095);
  if(interval===null||grace===null||esc===null||(f.calibration&&cal===null)){setNotice(t.invalid);return;}
  void send("policies",{safetyClass:f.cls,intervalDays:interval,calibrationIntervalDays:cal,graceHours:grace,escalateAfterHours:esc});
 };
 const set=(k:string)=>(e:{target:{value:string}})=>setF(x=>({...x,[k]:e.target.value}));
 const waiting=rows.filter(r=>r.pending&&typeof r.pending==="object");
 return <section className={styles.opsPanel} aria-labelledby="m23-policy-form-h">
  <h3 id="m23-policy-form-h">{t.title}</h3><p>{t.intro}</p>
  <div aria-live="polite">{notice&&<p role="status">{notice}</p>}</div>
  <form onSubmit={e=>{e.preventDefault();propose();}}>
   <div className={styles.opsFields}>
   <label className={styles.opsField}>{t.cls}<select value={f.cls} onChange={set("cls")}>{CLASSES.map(c=><option key={c} value={c}>{c}</option>)}</select></label>
   <label className={styles.opsField}>{t.interval}<input inputMode="numeric" value={f.interval??""} onChange={set("interval")}/></label>
   <label className={styles.opsField}>{t.calibration}<input inputMode="numeric" value={f.calibration??""} onChange={set("calibration")}/></label>
   <label className={styles.opsField}>{t.grace}<input inputMode="numeric" value={f.grace??""} onChange={set("grace")}/></label>
   <label className={styles.opsField}>{t.escalate}<input inputMode="numeric" value={f.escalate??""} onChange={set("escalate")}/></label>
   </div>
   <button type="submit" className="button" disabled={busy}><Send aria-hidden="true"/>{t.propose}</button>
  </form>
  <h4>{t.waiting}</h4>
  {waiting.length===0?<p>{t.none}</p>:<ul>{waiting.map(r=>{const p=r.pending as Row;const cls=String(r.safetyClass);const v=Number(p.version);
   return <li key={cls}>{cls} · {t.version} {v} · {String(p.intervalDays)} / {String(p.calibrationIntervalDays??"—")} / {String(p.graceHours)} / {String(p.escalateAfterHours)}{" "}
    <button type="button" className="button" disabled={busy} onClick={()=>void send("policies/"+cls+"/versions/"+v+"/decision",{approve:true})}><Check aria-hidden="true"/>{t.approve}</button>
    <button type="button" className="button" disabled={busy} onClick={()=>void send("policies/"+cls+"/versions/"+v+"/decision",{approve:false})}><X aria-hidden="true"/>{t.reject}</button></li>;})}</ul>}
 </section>;
}
