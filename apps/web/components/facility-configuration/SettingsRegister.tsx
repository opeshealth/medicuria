"use client";
import {uuidV4} from "../../lib/uuid";
import {ArrowRight,Pencil,RefreshCw,Send,X} from "lucide-react";
import Link from "next/link";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import type {FormEvent} from "react";
import {screens,screenPath,screenLabel,moduleLabel,permissionLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {programmePageReference,programmeDisplayText} from "../../lib/programmes/pages";
import {csrf} from "../../lib/facility-configuration/api";
import {settingRight,whoChanges} from "../../lib/facility-configuration/setting-rights.mjs";
import {useMayChange} from "../../lib/app-shell/viewer-access";
import {TEXT,changedAt,changedBy,describe,limits,proposal,reviewState,rowsOf,valueAt} from "../../lib/facility-configuration/facility-settings";
import type {Setting} from "../../lib/facility-configuration/facility-settings";
import {showTime} from "../../lib/facility-profile";
import {Badge,CheckField,ConfirmDialog,Field,FormActions,FormError,FormSection,InFrontDialog,Panel,RequiredNote,StateMessage,useInFrontConfirm} from "../dashboards/kit";
import {stateWord} from "../reliability/state-words";
import {AREA,fill,isId,person,type Locale} from "./text";
import styles from "./facility-configuration.module.css";

export type Read={state:"loading"|"ready"|"denied"|"failed";data?:unknown};
export type Reads=Record<string,Read>;
/** Reads each address once for the settings on screen. A failed read is reported as failed, never as an empty value. */
export function useReads(urls:string[]){
 const key=[...new Set(urls)].sort().join("\n");
 const [reads,setReads]=useState<Reads>({});
 const load=useCallback(async(url:string)=>{
  setReads(old=>({...old,[url]:{state:"loading"}}));
  let next:Read;
  try{
   const res=await fetch(url,{credentials:"same-origin",cache:"no-store",headers:{"Accept":"application/json"}});
   next=res.ok?{state:"ready",data:await res.json()}:{state:res.status===401||res.status===403?"denied":"failed"};
  }catch{next={state:"failed"};}
  setReads(old=>({...old,[url]:next}));
 },[]);
 const reload=useCallback(()=>{if(key)key.split("\n").forEach(url=>void load(url));},[key,load]);
 useEffect(()=>{reload();},[reload]);
 return {reads,load,reload};
}
export async function post(path:string,body:unknown,key:string){
 const res=await fetch(path,{method:"POST",credentials:"same-origin",cache:"no-store",
  headers:{"Accept":"application/json","Content-Type":"application/json","x-synq-ops-csrf":csrf(),"Idempotency-Key":key},body:JSON.stringify(body)});
 return res.status;
}
export const when=(v:string)=>!v?"":/^\d{4}-\d{2}-\d{2}T/.test(v)&&!Number.isNaN(Date.parse(v))?showTime(v):v;
/** One line for a stored entry, without identifiers, review state, author or dates (those have their own columns). */
export function plain(row:Record<string,unknown>,locale:Locale):string{
 const words=TEXT[locale];
 const kept=Object.fromEntries(Object.entries(row).filter(([k,v])=>!isId(v)&&!/(^id$|Id$|_id$|status$|state$|version$|(by|at)$)/i.test(k)&&v!==null&&v!==""));
 return describe(Object.keys(kept).length?kept:row,words)||words.notSet;
}
export const settingName=(s:Setting,locale:Locale)=>programmeDisplayText(locale==="fr"?s.labelFr:s.labelEn,locale);
const areaName=(module:string,locale:Locale)=>module==="PROGRAMMES"?(locale==="fr"?"Programmes de santé":"Health programmes"):moduleLabel(module,locale);
function ownerOf(s:Setting,locale:Locale):{href:string;label:string}|null{
 return screens.some(screen=>screen.id===s.screenId)?{href:screenPath(s.screenId),label:screenLabel(s.screenId,locale)}:programmePageReference(s.screenId,locale);
}

/** Settings grouped by the hospital work area they belong to, each with its current value and the page where it is changed. */
export function SettingGroups({settings,locale,headingLevel=3}:{settings:Setting[];locale:Locale;headingLevel?:2|3}){
 const t=AREA[locale];
 const {reads,load}=useReads(settings.map(s=>s.web.read).filter(Boolean));
 const groups=useMemo(()=>{
  const by=new Map<string,Setting[]>();
  for(const s of settings)by.set(s.module,[...(by.get(s.module)??[]),s]);
  return [...by.entries()];
 },[settings]);
 if(settings.length===0)return <StateMessage kind="empty" message={t.noSettings}/>;
 return <>{groups.map(([module,list])=>{
  const pages=[...new Map(list.map(s=>ownerOf(s,locale)).filter((p):p is {href:string;label:string}=>p!==null).map(p=>[p.href,p] as const)).values()];
  return <Panel key={module} title={areaName(module,locale)} description={fill(t.groupSettings,{n:list.length})} headingLevel={headingLevel}
   action={pages.length>0?<div className={styles.rowActions}>{pages.slice(0,3).map(p=><Link key={p.href} href={p.href}><ArrowRight aria-hidden="true" className="icon-md"/> {fill(t.openPage,{page:p.label})}</Link>)}</div>:undefined}>
   <ul className={styles.rows}>{list.map(s=><li key={s.key}><SettingCard s={s} locale={locale} read={s.web.read?reads[s.web.read]:undefined} reload={()=>{if(s.web.read)void load(s.web.read);}}/></li>)}</ul>
  </Panel>;
 })}</>;
}

function SettingCard({s,locale,read,reload}:{s:Setting;locale:Locale;read?:Read;reload:()=>void}){
 const t=AREA[locale],words=TEXT[locale];
 const [editing,setEditing]=useState(false);
 const [done,setDone]=useState("");
 const name=settingName(s,locale),gap=locale==="fr"?s.gapFr:s.gapEn,help=locale==="fr"?s.helpFr:s.helpEn;
 const owner=ownerOf(s,locale);
 const data=read?.data;
 const rows=read?.state!=="ready"?[]:s.web.valuePath?[{value:valueAt(data,s.web.valuePath)}]:rowsOf(data);
 const meta=(row:Record<string,unknown>)=>s.web.valuePath&&data&&typeof data==="object"?data as Record<string,unknown>:row;
 const show=(row:Record<string,unknown>)=>s.type==="secret"?(row.value===null||row.value===undefined||row.value===""?words.notSet:t.secret):s.web.valuePath?describe(row.value,words):plain(row,locale);
 // Where the service says whether the reader may change the value, a reader who may not sees who can, and no form that would end in a refusal.
 // Elsewhere the right named in the register is compared with the rights of this sign-in (module-status.mjs, "set.").
 const holdsRight=useMayChange(settingRight(s.permission));
 const mayWrite=!!s.web.write&&holdsRight&&(!s.web.write.mayPath||(read?.state==="ready"&&valueAt(data,s.web.write.mayPath)===true));
 const single=rows.length===1&&(s.web.valuePath||rows[0]===data);
 const current=!s.web.read?t.valueElsewhere:!read||read.state==="loading"?t.valueLoading:read.state==="denied"?t.valueDenied:read.state==="failed"?null:
  rows.length===0?t.noEntries:single?show(rows[0]):fill(t.entries,{n:rows.length});
 const who=single?person(changedBy(meta(rows[0])),t):"",at=single?when(changedAt(meta(rows[0]))):"";
 return <article className={styles.row} aria-label={name} data-setting-key={s.key}>
  <div className={styles.rowHead}><h4>{name}</h4>
   {s.clinical&&<Badge tone="info">{t.secondPerson}</Badge>}{s.state==="gap"&&<Badge tone="warning">{t.notReady}</Badge>}</div>
  {s.clinical&&<p className={styles.note}>{t.clinicalValueNote}</p>}
  {help&&<p className={styles.note}>{help}</p>}
  {gap&&<p className={styles.note}>{programmeDisplayText(gap,locale)}</p>}
  <dl className={styles.values}>
   <div><dt>{t.current}</dt><dd>{current??<StateMessage kind="error" message={t.valueFailed} action={<button type="button" className="button-secondary" onClick={reload}><RefreshCw aria-hidden="true"/>{t.retry}</button>}/>}
    {(who||at)&&<span className={styles.note}> · {[who,at].filter(Boolean).join(" · ")}</span>}</dd></div>
   <div><dt>{t.standard}</dt><dd>{s.type==="secret"?t.secret:describe(s.default,{...words,notSet:words.none})}</dd></div>
   {limits(s)&&<div><dt>{t.allowed}</dt><dd>{limits(s)}</dd></div>}
  </dl>
  {read?.state==="ready"&&rows.length>0&&!single&&<details className={styles.more}><summary>{t.showEntries}</summary>
   <div className={styles.tableWrap} role="region" aria-label={name} tabIndex={0}><table className={styles.table}>
    <thead><tr><th scope="col">{t.colValue}</th><th scope="col">{t.colState}</th><th scope="col">{t.colWho}</th><th scope="col">{t.colWhen}</th></tr></thead>
    <tbody>{rows.slice(0,50).map((row,i)=><tr key={i}><td data-label={t.colValue}>{show(row)}</td>
     <td data-label={t.colState}>{reviewState(row)?stateWord(locale,reviewState(row)):t.notSaid}</td>
     <td data-label={t.colWho}>{person(changedBy(row),t)||t.notSaid}</td><td data-label={t.colWhen}>{when(changedAt(row))||t.notSaid}</td></tr>)}</tbody>
   </table></div></details>}
  <details className={styles.more}><summary>{t.about}</summary>
   <dl className={styles.values}>
    <div><dt>{t.permission}</dt><dd>{permissionLabel(s.permission,s.module,locale)}</dd></div>
    <div><dt>{t.basis}</dt><dd lang="en">{programmeDisplayText(s.basis,"en")}</dd></div>
   </dl></details>
  <div className={styles.rowActions}>
   {owner&&<span className={styles.note}>{t.whereChanged}: <Link data-screen-id={s.screenId} href={owner.href}>{owner.label}</Link></span>}
   {mayWrite&&<button type="button" className="button-secondary" aria-haspopup="dialog" aria-expanded={editing} onClick={()=>{setDone("");setEditing(true);}}><Pencil aria-hidden="true"/>{t.propose}</button>}
  </div>
  {s.web.write?.mayPath?!mayWrite&&read&&read.state!=="loading"&&<p className={styles.note} role="note">{locale==="fr"?s.web.write.whoFr:s.web.write.whoEn}</p>
   :!holdsRight&&<p className={styles.note} role="note" data-setting-who>{whoChanges(s.permission,locale)}</p>}
  {mayWrite&&<InFrontDialog open={editing} onClose={()=>setEditing(false)} title={t.propose} description={name} icon={Pencil} lang={locale}>
   <ProposalForm s={s} locale={locale} read={read?.state==="ready"?read.data:undefined} onClose={()=>setEditing(false)} onSent={()=>{setEditing(false);setDone(t.sent);reload();}}/>
  </InFrontDialog>}
  <p className={styles.status} role="status" aria-live="polite">{done}</p>
 </article>;
}

function ProposalForm({s,locale,read,onSent,onClose}:{s:Setting;locale:Locale;read?:unknown;onSent:()=>void;onClose:()=>void}){
 const t=AREA[locale],words=TEXT[locale],write=s.web.write!;
 const [input,setInput]=useState<Record<string,string|boolean>>({});
 const [error,setError]=useState("");
 const [bad,setBad]=useState("");
 const [busy,setBusy]=useState(false);
 const [body,setBody]=useState<Record<string,unknown>|null>(null);
 const command=useRef({content:"",id:""});
 const label=(field:string)=>{const f=write.fields.find(x=>x.name===field)!;return locale==="fr"?f.labelFr:f.labelEn;};
 const name=settingName(s,locale);
 const inFrontConfirm=useInFrontConfirm();
 const submit=(e:FormEvent)=>{
  e.preventDefault();
  const content=JSON.stringify(input);
  if(command.current.content!==content)command.current={content,id:uuidV4()};
  const made=proposal(write,input,command.current.id,read);
  if("bad" in made){setBad(made.bad);setError(fill(t.badField,{name:label(made.bad)}));return;}
  setBad("");setError("");
  // Inside the in-front proposal dialog the question is its own bar, so no second modal stacks on the form.
  if(inFrontConfirm)void inFrontConfirm({title:t.confirmSend,message:fill(t.confirmSendBody,{name}),confirmLabel:t.send,cancelLabel:t.cancel}).then(ok=>{if(ok)void send(made.body);});
  else setBody(made.body);
 };
 const send=async(body:Record<string,unknown>|null)=>{
  if(!body)return;
  setBusy(true);
  const status=await post(write.path,body,command.current.id).catch(()=>0);
  setBusy(false);setBody(null);
  if(status>=200&&status<300){command.current={content:"",id:""};onSent();return;}
  setError(status===401||status===403?t.cannotSave:t.notSaved);
 };
 const change=(field:string,value:string|boolean)=>setInput(old=>({...old,[field]:value}));
 return <>
  <form className="form-stack" noValidate onSubmit={submit}>
   {write.fields.some(f=>f.required)&&<RequiredNote lang={locale}/>}
   <FormSection legend={fill(t.proposeFor,{name})} columns={2}>
    {write.fields.map(f=>f.type==="boolean"?<CheckField key={f.name} lang={locale} label={label(f.name)} checked={input[f.name]===true} onChange={checked=>change(f.name,checked)}/>:
     <Field key={f.name} lang={locale} label={label(f.name)} required={f.required} wide={f.type==="json"||f.type==="codes"} error={bad===f.name?fill(t.badField,{name:label(f.name)}):null}
      hint={f.type==="integer"?(limits(f)?t.allowed+": "+limits(f):undefined):f.type==="list"?t.listHint:f.type==="codes"?(locale==="fr"?"Un par ligne : code|anglais|français":"One per line: code|English|French"):undefined}>
      {f.type==="select"?<select value={String(input[f.name]??"")} onChange={e=>change(f.name,e.target.value)}><option value="">{words.choose}</option>{f.options!.map(o=><option key={o} value={o}>{o==="en"?"English":o==="fr"?"Français":f.optionLabels?.[o]?.[locale==="fr"?1:0]??o}</option>)}</select>:
       f.type==="json"||f.type==="codes"?<textarea rows={5} value={String(input[f.name]??"")} onChange={e=>change(f.name,e.target.value)}/>:
       <input type="text" inputMode={f.type==="integer"?"numeric":undefined} maxLength={f.type==="text"?f.max:undefined} value={String(input[f.name]??"")} autoComplete="off" onChange={e=>change(f.name,e.target.value)}/>}
     </Field>)}
   </FormSection>
   <FormError message={error||null}/>
   <FormActions primary={t.send} icon={<Send aria-hidden="true"/>} busy={busy}
    secondary={<button type="button" className="button-secondary" disabled={busy} onClick={onClose}><X aria-hidden="true"/>{t.cancel}</button>}/>
  </form>
  <ConfirmDialog open={body!==null} lang={locale} tone="primary" busy={busy} title={t.confirmSend} confirmLabel={t.send} cancelLabel={t.cancel}
   message={fill(t.confirmSendBody,{name})} onConfirm={()=>void send(body)} onCancel={()=>setBody(null)}/>
 </>;
}
