"use client";
import {Check,X} from "lucide-react";
import {moduleLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState} from "react";
import styles from "../../app/workforce/operations/operations.module.css";
import {call,OperationsError} from "../../lib/m29/api";
import {REVIEWABLE,STRINGS,actionBlocked,actionsFor,transitionBody} from "../../lib/m29/hierarchy";
import type {Impact,Locale,Strings} from "../../lib/m29/hierarchy";
import {M29ScreenFrame,type LoadState} from "./M29ScreenFrame";
import {stateWord} from "../reliability/state-words";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
const stamp=(v:string|null|undefined)=>!v?"":Number.isNaN(Date.parse(v))?v:showTime(v);

type Item={id:string;recordType:string;status:string;version:number;fields:Record<string,string|number>};
const label=(t:Strings,prefix:"action_"|"blocker_",code:string)=>(t as Record<string,string>)[prefix+code]||code.replaceAll("_"," ");
/** M29-S04: dependency impact of the selected change and its publication decision. */
export function M29ImpactScreen({name,nameFr}:{name:string;nameFr:string}){
 const [locale,setLocale]=useShellLanguage();
 useFacilityProfile();
 const t=STRINGS[locale];
 const [state,setState]=useState<LoadState>("loading");
 const [notice,setNotice]=useState("");
 const [items,setItems]=useState<Item[]>([]);
 const [selected,setSelected]=useState<string|null>(null);
 const [impact,setImpact]=useState<Impact|null>(null);
 const [pending,setPending]=useState<string|null>(null);
 const [busy,setBusy]=useState(false);
 const confirmRef=useRef<HTMLButtonElement>(null);
 const fail=(e:unknown)=>{
  const status=e instanceof OperationsError?e.status:0;
  setState(status===401?"signin":status===403?"forbidden":"unavailable");
  setNotice(e instanceof Error?e.message.replaceAll("_"," "):"");
 };
 const loadItems=useCallback(async()=>{
  try{setItems(await call<Item[]>("M29/items?limit=100"));setState("authorized");}catch(e){fail(e);}
 },[]);
 const loadImpact=useCallback(async(id:string)=>{
  setImpact(null);
  try{setImpact(await call<Impact>("M29/items/"+id+"/impact"));}
  catch(e){if(e instanceof OperationsError&&e.status===401)fail(e);else setNotice(e instanceof Error?e.message.replaceAll("_"," "):"");}
 },[]);
 useEffect(()=>{loadItems();},[loadItems]);
 useEffect(()=>{if(selected)loadImpact(selected);else setImpact(null);},[selected,loadImpact]);
 useEffect(()=>{if(pending)confirmRef.current?.focus();},[pending]);
 const decide=async()=>{
  if(!impact||!pending)return;
  setBusy(true);setNotice("");
  try{
   await call("M29/items/"+impact.itemId+"/transitions",{method:"POST",body:transitionBody(pending,impact,crypto.randomUUID())});
   setNotice(t.done);setPending(null);
   await loadItems();await loadImpact(impact.itemId);
  }catch(e){setPending(null);setNotice(t.failed+(e instanceof Error?e.message.replaceAll("_"," "):""));}
  finally{setBusy(false);}
 };
 const queue=items.filter(i=>REVIEWABLE.has(i.status));
 return <M29ScreenFrame screenId="M29-S04" name={name} nameFr={nameFr} locale={locale} setLocale={setLocale} t={t} state={state} notice={notice} onRefresh={()=>{loadItems();if(selected)loadImpact(selected);}}>
  <div className={styles.opsColumns}>
   <section className={styles.opsPanel} aria-labelledby="m29-queue-heading">
    <h2 id="m29-queue-heading">{t.queue}</h2>
    {queue.length===0?<p>{t.queueEmpty}</p>:<ul className={styles.opsRecords}>{queue.map(i=><li key={i.id}>
     <button type="button" className={styles.opsRecord} aria-pressed={selected===i.id} onClick={()=>setSelected(i.id)}>
      <strong>{String(i.fields.title||i.recordType)}</strong><small>{stateWord(locale,i.recordType)} · {stateWord(locale,i.status)} · v{i.version}</small></button></li>)}</ul>}
   </section>
   <section className={styles.opsPanel} aria-labelledby="m29-impact-heading" aria-busy={!!selected&&!impact}>
    <h2 id="m29-impact-heading">{t.changes}</h2>
    {!selected&&<p>{t.noSelection}</p>}
    {impact&&<>
     <p className={styles.caption}>{t.key}: {impact.key} · {t.effectiveProposed}: {stamp(impact.proposedEffectiveAt)||t.immediately}</p>
     {impact.changes.length===0?<p>{t.noChanges}</p>:
      <div className={styles.opsTableWrap} role="region" aria-label={t.changes} tabIndex={0}><table className={styles.opsTable}>
       <thead><tr><th scope="col">{t.field}</th><th scope="col">{t.inForce}</th><th scope="col">{t.proposed}</th></tr></thead>
       <tbody>{impact.changes.map(c=><tr key={c.field}><th scope="row">{c.field}</th><td>{c.inForce||"—"}</td><td>{c.proposed||"—"}</td></tr>)}</tbody></table></div>}
     <h3>{t.dependents}</h3>
     {impact.dependents.length===0?<p>{t.noDependents}</p>:
      <div className={styles.opsTableWrap} role="region" aria-label={t.dependents} tabIndex={0}><table className={styles.opsTable}>
       <thead><tr><th scope="col">{t.module}</th><th scope="col">{t.type}</th><th scope="col">{t.status}</th><th scope="col">{t.relation}</th><th scope="col">{t.count}</th></tr></thead>
       <tbody>{impact.dependents.map(d=><tr key={d.module+d.recordType+d.status+d.relation}><td data-module-id={d.module}>{/^M\d{2}$/.test(d.module)?moduleLabel(d.module,locale):d.module}</td><td>{stateWord(locale,d.recordType)}</td><td>{stateWord(locale,d.status)}</td><td>{d.relation}</td><td>{d.count}</td></tr>)}</tbody></table></div>}
     <h3>{t.descendants}</h3><p>{impact.descendantKeys.length?impact.descendantKeys.join(", "):t.none}</p>
     <h3>{t.approval}</h3>
     <p>{!impact.approval?t.approvalNotNeeded:impact.approval.present?t.approvalPresent+" "+stamp(impact.approval.validUntil):t.approvalMissing}</p>
     {impact.publishBlockers.length>0&&<><h3>{t.blockers}</h3><ul>{impact.publishBlockers.map(b=><li key={b}>{label(t,"blocker_",b)}</li>)}</ul></>}
     <h3>{t.history}</h3>
     {impact.history.length===0?<p>{t.none}</p>:
      <div className={styles.opsTableWrap} role="region" aria-label={t.history} tabIndex={0}><table className={styles.opsTable}>
       <thead><tr><th scope="col">{t.schema}</th><th scope="col">{t.kind}</th><th scope="col">{t.effective}</th><th scope="col">{t.published}</th><th scope="col">{t.superseded}</th></tr></thead>
       <tbody>{impact.history.map(p=><tr key={p.publicationId}><td>{p.schemaVersion}</td><td>{p.kind}</td><td>{stamp(p.effectiveAt)}</td><td>{stamp(p.publishedAt)}</td><td>{stamp(p.supersededAt)||"—"}</td></tr>)}</tbody></table></div>}
     <div className={styles.opsActions}>{actionsFor(impact.status).map(a=>
      <button key={a} type="button" className={styles.opsPrimary} disabled={busy||actionBlocked(a,impact)} onClick={()=>setPending(a)}><Check aria-hidden="true"/>{label(t,"action_",a)}</button>)}</div>
     {pending&&<div role="alertdialog" aria-labelledby="m29-confirm-title" aria-describedby="m29-confirm-body">
      <strong id="m29-confirm-title">{t.confirmTitle}</strong>
      <p id="m29-confirm-body">{t.confirmBody.replace("{key}",impact.key).replace("{version}",String(impact.version))}</p>
      <button type="button" ref={confirmRef} disabled={busy} onClick={decide}><Check aria-hidden="true"/>{busy?t.busy:t.confirm}</button>{" "}
      <button type="button" disabled={busy} onClick={()=>setPending(null)}><X aria-hidden="true"/>{t.cancel}</button>
     </div>}
    </>}
   </section>
  </div>
 </M29ScreenFrame>;
}
