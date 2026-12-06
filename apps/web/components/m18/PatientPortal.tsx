"use client";
import {screenPath,patientTabForHref} from "../../lib/app-shell/workforce-routes.mjs";

import {usePortalLocale} from "./use-portal-locale";
import {setShellLang} from "../../lib/app-shell/lang-sync";
import {createContext,useContext,useCallback,useEffect,useRef,useState,type ReactNode} from "react";
import {pcall,classify,UUID,CODE,type Failure} from "../../lib/m18/patient-client";
import {pdict,type Locale} from "../../lib/m18/patient-i18n";
import {portalTime,portalZone,wallToInstant} from "../../lib/m18/portal-time.mjs";
import styles from "./patient-portal.module.css";
import {ArrowRight,Ban,CalendarClock,CalendarDays,Check,CheckCheck,CreditCard,Eye,FileText,Home as HomeIcon,MailOpen,MessagesSquare,RefreshCw,Save,Search,Send,Settings,Wallet} from "lucide-react";

type T=(typeof pdict)[Locale];
type Phase="loading"|"ready"|"signin"|"forbidden"|"unavailable"|"external"|"error";
export type Screen="S01"|"S02"|"S03"|"S04"|"S05"|"S06"|"S08"|"S09";
const SCREENS:Screen[]=["S01","S02","S03","S04","S05","S06","S08","S09"];
/* Icons only decorate the menu; the visible label stays the name of each button. */
const NAV_ICON:Record<Screen,typeof HomeIcon>={S01:HomeIcon,S02:FileText,S03:CalendarDays,S04:CalendarClock,S05:MessagesSquare,S06:Send,S08:Wallet,S09:Settings};

const ScopeLossContext=createContext<(status:number)=>void>(()=>{});
const LEAVE={en:"Discard your unsent changes and leave? Choose Cancel to keep editing.",fr:"Abandonner les modifications non envoyées et quitter ? Choisissez Annuler pour continuer la saisie."};
function usePortalDraft(c:Ctx,dirty:boolean){
 const token=useRef(Symbol("portal-draft")),current=useRef(dirty);current.current=dirty;
 useEffect(()=>{c.registerDraft(token.current,()=>current.current);return()=>c.registerDraft(token.current,null);},[c.registerDraft]);
 return ()=>{current.current=false;};
}
function useLoad<D>(route:string,subject:string,query:Record<string,string|undefined>={},enabled=true){
 const onScopeLoss=useContext(ScopeLossContext),generation=useRef(0);
 const [phase,setPhase]=useState<Phase>(enabled?"loading":"ready");
 const [data,setData]=useState<D|null>(null);
 const [code,setCode]=useState("");
 const qs=JSON.stringify(query);
 const reload=useCallback(async()=>{
  if(!enabled)return;
  const ticket=++generation.current;setData(null);setPhase("loading");
  const r=await pcall<D>("GET",route,{query:{...JSON.parse(qs) as Record<string,string|undefined>,subject:subject||undefined}});
  if(ticket!==generation.current)return;
  if(r.ok){setData(r.data);setPhase("ready");setCode("");}
  else{setData(null);setCode(r.code);setPhase(classify(r));if([401,403,404].includes(r.status))onScopeLoss(r.status);}
 },[route,subject,qs,enabled,onScopeLoss]);
 useEffect(()=>{void reload();return()=>{generation.current++;};},[reload]);
 return {phase,data,code,reload};
}
function StateView({phase,code,t,onRetry}:{phase:Phase;code:string;t:T;onRetry:()=>void}){
 // A slow answer is said out loud after five seconds; the request itself is not changed or repeated.
 const [slow,setSlow]=useState(false);
 useEffect(()=>{
  setSlow(false);
  if(phase!=="loading")return undefined;
  const timer=window.setTimeout(()=>setSlow(true),5000);
  return()=>window.clearTimeout(timer);
 },[phase]);
 if(phase==="ready")return null;
 if(phase==="loading")return <><p role="status">{t.loading}</p>{slow&&<p role="status" className={styles.hint}>{t.slow}</p>}</>;
 const msg=phase==="signin"?t.signin:phase==="forbidden"?t.forbidden:phase==="external"?t.external:phase==="error"?t.error:t.unavailable;
 return <div role="alert" className={styles.notice} data-state={phase}><p>{msg}</p>{code&&<p className={styles.hint}>{t.detail}: {code.replaceAll("_"," ")}</p>}
  <button type="button" onClick={onRetry}><RefreshCw aria-hidden="true"/>{t.refresh}</button></div>;
}
function Field({label,value,onChange,type="text",required=true}:{label:string;value:string;onChange:(v:string)=>void;type?:string;required?:boolean}){
 return <label className={styles.field}><span>{label}</span>
  <input value={value} type={type} required={required} onChange={e=>onChange(e.target.value)} spellCheck={false} autoComplete="off"/></label>;
}
function csv(v:string){return v.split(",").map(s=>s.trim()).filter(Boolean);}

type Ctx={t:T;lang:Locale;zone:string|null;subject:string;busy:boolean;offline:boolean;
 act:(route:string,body:object,query?:Record<string,string|undefined>)=>Promise<boolean>;go:(s:Screen)=>void;confirmLeave:()=>boolean;registerDraft:(token:symbol,get:(()=>boolean)|null)=>void;scopeLost:(status:number)=>void};

/* ---------- S01 ---------- */
type Home={subject:string|null;sections:Record<string,{allowed:boolean;count?:number;reason?:string}>};
function S01({c}:{c:Ctx}){
 const {t}=c;const h=useLoad<Home>("home",c.subject);
 const target=(k:string):Screen=>k==="MANAGE_APPOINTMENTS"?"S04":k==="SEND_MESSAGES"?"S05":k==="VIEW_RECORD"?"S02":"S09";
 const next=h.data?Object.entries(h.data.sections).find(([k,v])=>v.allowed&&(v.count||0)>0&&k!=="MANAGE_PREFERENCES"):undefined;
 // Shortcuts to existing portal pages. One is hidden only when the server said that area is not allowed.
 const can=(k:string)=>h.data?.sections[k]?.allowed!==false;
 return <div className={styles.home}>
  {h.phase==="ready"&&h.data&&<div className={styles.quick} role="group" aria-label={t.quick}>
   {can("MANAGE_APPOINTMENTS")&&<button type="button" className={styles.quickAction} onClick={()=>c.go("S04")}><CalendarClock aria-hidden="true"/><span>{t.quickAppointments}</span></button>}
   {can("VIEW_RECORD")&&<button type="button" className={styles.quickAction} onClick={()=>c.go("S02")}><FileText aria-hidden="true"/><span>{t.quickRecord}</span></button>}
   {can("SEND_MESSAGES")&&<button type="button" className={styles.quickAction} onClick={()=>c.go("S06")}><Send aria-hidden="true"/><span>{t.quickMessage}</span></button>}
  </div>}
  <div className={styles.panel}>
   <h2>{t.summary}</h2>
   <StateView phase={h.phase} code={h.code} t={t} onRetry={()=>void h.reload()}/>
   {h.phase==="ready"&&h.data&&<>
    {Object.keys(h.data.sections).length===0?<p role="status">{t.empty}</p>:
    <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th scope="col">{t.area}</th><th scope="col">{t.items}</th></tr></thead><tbody>
     {Object.entries(h.data.sections).map(([k,v])=><tr key={k}>
      <th scope="row">{(t.sections as Record<string,string>)[k]||k}</th>
      <td>{v.allowed?v.count:<span>{t.notAvailable} ({(v.reason||"").replaceAll("_"," ")})</span>}</td></tr>)}
    </tbody></table></div>}
    {next?<button type="button" onClick={()=>c.go(target(next[0]))}><ArrowRight aria-hidden="true"/>{t.nextTask}</button>:<p role="status">{t.noTask}</p>}
   </>}
  </div>
 </div>;
}

/* ---------- S02 ---------- */
type RecordView={items:{releaseId:string;resourceRef:string;releasedAt:string}[]};
function S02({c}:{c:Ctx}){
 const {t,lang}=c;const r=useLoad<RecordView>("record",c.subject);
 const [opened,setOpened]=useState("");const [msg,setMsg]=useState("");
 const open=async(ref:string)=>{
  setMsg("");
  const x=await pcall<{resourceRef:string}>("GET","record/open",{query:{resource:ref,subject:c.subject||undefined}});
  if(x.ok)setOpened(ref);else{if([401,403,404].includes(x.status))c.scopeLost(x.status);setMsg(t.failure+x.code.replaceAll("_"," "));}
 };
 return <div className={styles.panel}>
  <p role="note" className={styles.safety}>{t.limits}</p>
  <StateView phase={r.phase} code={r.code} t={t} onRetry={()=>void r.reload()}/>
  {r.phase==="ready"&&r.data&&(r.data.items.length===0?<p role="status">{t.empty}</p>:
   <ul>{r.data.items.map(i=><li key={i.releaseId}><strong>{i.resourceRef}</strong> · {t.provenance} {portalTime(i.releasedAt,lang,c.zone)}{" "}
    <button type="button" onClick={()=>void open(i.resourceRef)}><Eye aria-hidden="true"/>{t.open}</button></li>)}</ul>)}
  {opened&&<p role="status">{opened}: {t.contentNotConnected}</p>}
  {msg&&<p role="alert">{msg}</p>}
 </div>;
}

const SLOT_TEXT={en:{start:"Starts",end:"Ends",empty:"No slots were returned for this search.",unsupported:"The scheduling service returned slot details in an unsupported format."},fr:{start:"Début",end:"Fin",empty:"Aucun créneau n’a été renvoyé pour cette recherche.",unsupported:"Le service de planification a renvoyé des créneaux dans un format non pris en charge."}};
function slotTime(value:unknown):Date|null{
 if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value))return null;
 const parts=value.slice(0,19).split(/[-T:]/).map(Number),civil=new Date(Date.UTC(parts[0],parts[1]-1,parts[2],parts[3],parts[4],parts[5]));
 if(civil.getUTCFullYear()!==parts[0]||civil.getUTCMonth()!==parts[1]-1||civil.getUTCDate()!==parts[2]||civil.getUTCHours()!==parts[3]||civil.getUTCMinutes()!==parts[4]||civil.getUTCSeconds()!==parts[5])return null;
 const date=new Date(value);return Number.isFinite(date.getTime())?date:null;
}
/** M18 has an untyped, fail-closed slot port. Display only the existing M02 time fields; never infer availability or booking. */
function SlotResults({rows,lang,zone}:{rows:unknown;lang:Locale;zone:string|null}){
 const labels=SLOT_TEXT[lang];if(!Array.isArray(rows))return <p role="status">{labels.unsupported}</p>;
 if(!rows.length)return <p role="status">{labels.empty}</p>;
 const format=(date:Date)=>portalTime(date,lang,zone);
 const displayZone=zone??"UTC";
 return <ul>{rows.map((row,index)=>{
  if(!row||typeof row!=="object"||Array.isArray(row))return <li key={index}><p role="status">{labels.unsupported}</p></li>;
  const start=row.startsAt??row.starts_at,end=row.endsAt??row.ends_at,from=slotTime(start),until=slotTime(end);
  if(!from||!until||until<=from||row.resourceId!==undefined&&(typeof row.resourceId!=="string"||!UUID.test(row.resourceId)))return <li key={index}><p role="status">{labels.unsupported}</p></li>;
  return <li key={index}><dl><dt>{labels.start} ({displayZone})</dt><dd><time dateTime={start}>{format(from)}</time></dd><dt>{labels.end} ({displayZone})</dt><dd><time dateTime={end}>{format(until)}</time></dd></dl></li>;
 })}</ul>;
}

/* ---------- S03 ---------- */
function S03({c}:{c:Ctx}){
 const {t,lang}=c;
 const [f,setF]=useState({service:"",from:"",to:"",location:"",channel:""});
 const [slots,setSlots]=useState<{phase:Phase;code:string;rows:unknown}|null>(null);
 const [err,setErr]=useState("");
 const saved=usePortalDraft(c,Object.values(f).some(Boolean));
 const set=(k:keyof typeof f)=>(v:string)=>setF(x=>({...x,[k]:v}));
 // The window is typed in the hospital's time (facility zone), not the device's.
 const at=(v:string)=>wallToInstant(v,c.zone);
 const valid=()=>CODE.test(f.service)&&!!at(f.from)&&!!at(f.to)&&at(f.to)!.getTime()>at(f.from)!.getTime()&&
  (!f.channel||CODE.test(f.channel));
 const checkSlots=async()=>{
  if(!valid()){setErr(t.invalid);return;}
  setErr("");setSlots({phase:"loading",code:"",rows:[]});
  const r=await pcall<unknown>("GET","appointments/slots",{query:{service:f.service,
   from:at(f.from)!.toISOString(),to:at(f.to)!.toISOString(),subject:c.subject||undefined}});
  if(!r.ok&&[401,403,404].includes(r.status))c.scopeLost(r.status);
  setSlots(r.ok?{phase:"ready",code:"",rows:r.data}:{phase:classify(r),code:r.code,rows:[]});
 };
 const submit=async()=>{
  if(!valid()){setErr(t.invalid);return;}
  setErr("");
  if(await c.act("appointments",{subject:c.subject||null,serviceCode:f.service,locationRef:f.location||null,
   windowStart:at(f.from)!.toISOString(),windowEnd:at(f.to)!.toISOString(),contactChannel:f.channel||null})){saved();setF({service:"",from:"",to:"",location:"",channel:""});setSlots(null);}
 };
 return <form className={styles.panel} onSubmit={e=>{e.preventDefault();void submit();}}>
  <p role="note" className={styles.safety}>{t.confirmNote}</p>
  <p role="note">{c.zone?t.zoneNote.replace("{zone}",c.zone):t.zoneUnset}</p>
  <Field label={t.service} value={f.service} onChange={set("service")}/>
  <Field label={t.window1} value={f.from} onChange={set("from")} type="datetime-local"/>
  <Field label={t.window2} value={f.to} onChange={set("to")} type="datetime-local"/>
  <Field label={t.location} value={f.location} onChange={set("location")} required={false}/>
  <Field label={t.channel} value={f.channel} onChange={set("channel")} required={false}/>
  {err&&<p role="alert">{err}</p>}
  <div className={styles.bar}>
   <button type="button" onClick={()=>void checkSlots()} disabled={c.busy||c.offline}><Search aria-hidden="true"/>{t.slotsCheck}</button>
   <button type="submit" disabled={c.busy||c.offline}><Send aria-hidden="true"/>{c.busy?t.busy:t.request}</button></div>
  {slots&&<section aria-label={t.slotsTitle}><h2>{t.slotsTitle}</h2>
   <StateView phase={slots.phase} code={slots.code} t={t} onRetry={()=>void checkSlots()}/>
   {slots.phase==="ready"&&<SlotResults rows={slots.rows} lang={lang} zone={c.zone}/>}
  </section>}
 </form>;
}

/* ---------- S04 ---------- */
type Appt={id:string;status:string;serviceCode:string;startsAt:string|null;version:number;locationRef?:string|null;
 preparationRef?:string|null;cancellationPolicyRef?:string|null;declineReason?:string|null;checkinEligible?:boolean};
function S04({c}:{c:Ctx}){
 const {t,lang}=c;const list=useLoad<Appt[]>("appointments",c.subject);
 const [sel,setSel]=useState("");const [reason,setReason]=useState("");usePortalDraft(c,!!reason);
 const detail=useLoad<Appt>("appointments/"+(sel||"none"),c.subject,{},!!sel&&UUID.test(sel));
 const reloadAll=()=>{void list.reload();void detail.reload();};
 const d=detail.data;
 return <div className={styles.grid}>
  <div className={styles.panel}><h2>{t.appointments}</h2>
   <StateView phase={list.phase} code={list.code} t={t} onRetry={()=>void list.reload()}/>
   {list.phase==="ready"&&list.data&&(list.data.length===0?<p role="status">{t.empty}</p>:
    <ul>{list.data.map(a=><li key={a.id}>{a.serviceCode} · <strong>{a.status}</strong>{" "}
     <button type="button" aria-pressed={sel===a.id} onClick={()=>{if(a.id!==sel&&c.confirmLeave()){setReason("");setSel(a.id);}}}><Eye aria-hidden="true"/>{t.select}</button></li>)}</ul>)}
  </div>
  {sel&&<div className={styles.panel}>
   <StateView phase={detail.phase} code={detail.code} t={t} onRetry={()=>void detail.reload()}/>
   {detail.phase==="ready"&&d&&<>
    <h2>{d.serviceCode} · {d.status}</h2>
    <p>{t.starts}: {portalTime(d.startsAt,lang,c.zone)}</p>
    {d.locationRef&&<p>{d.locationRef}</p>}
    {d.preparationRef&&<p>{t.prepare}: {d.preparationRef}</p>}
    {d.cancellationPolicyRef&&<p>{t.policy}: {d.cancellationPolicyRef}</p>}
    {d.declineReason&&<p>{d.declineReason.replaceAll("_"," ")}</p>}
    <button type="button" disabled={c.busy||c.offline||!d.checkinEligible} onClick={async()=>{
     if(await c.act("appointments/"+d.id+"/check-in",{expectedVersion:d.version},{subject:c.subject||undefined}))reloadAll();}}><Check aria-hidden="true"/>{t.checkin}</button>
    {!d.checkinEligible&&<p role="note">{t.checkinNo}</p>}
    <Field label={t.cancelReason} value={reason} onChange={setReason} required={false}/>
    <button type="button" className={styles.danger} disabled={c.busy||c.offline||!["REQUESTED","CONFIRMED"].includes(d.status)}
     onClick={async()=>{
      if(!CODE.test(reason))return;
      if(typeof window!=="undefined"&&!window.confirm(t.confirmCancel))return;
      if(await c.act("appointments/"+d.id+"/cancel",{expectedVersion:d.version,reason},{subject:c.subject||undefined})){setReason("");reloadAll();}
     }}><Ban aria-hidden="true"/>{t.cancel}</button>
   </>}
  </div>}
 </div>;
}

/* ---------- S05 / S06 ---------- */
type Thread={id:string;teamCode:string;subjectLine:string;status:string;version:number;unread:number;lastMessageAt:string};
type ThreadDetail={id:string;teamCode:string;subjectLine:string;status:string;messages:{id:string;senderKind:string;body:string;createdAt:string;attachmentRefs:string[]}[]};
function S05({c}:{c:Ctx}){
 const {t,lang}=c;const list=useLoad<Thread[]>("threads",c.subject);
 const [sel,setSel]=useState("");const [text,setText]=useState("");usePortalDraft(c,!!text);
 const detail=useLoad<ThreadDetail>("threads/"+(sel||"none"),c.subject,{},!!sel&&UUID.test(sel));
 return <div className={styles.grid}>
  <div className={styles.panel}><h2>{t.threads}</h2>
   <p role="note">{t.responseNote}</p>
   <StateView phase={list.phase} code={list.code} t={t} onRetry={()=>void list.reload()}/>
   {list.phase==="ready"&&list.data&&(list.data.length===0?<p role="status">{t.empty}</p>:
    <ul>{list.data.map(x=><li key={x.id}>{x.subjectLine} · {x.teamCode} · {x.unread} {t.unread}{" "}
     <button type="button" aria-pressed={sel===x.id} onClick={()=>{if(x.id!==sel&&c.confirmLeave()){setText("");setSel(x.id);}}}><MailOpen aria-hidden="true"/>{t.openThread}</button></li>)}</ul>)}
  </div>
  {sel&&<div className={styles.panel}>
   <StateView phase={detail.phase} code={detail.code} t={t} onRetry={()=>void detail.reload()}/>
   {detail.phase==="ready"&&detail.data&&<>
    <h2>{detail.data.subjectLine}</h2>
    <ol>{detail.data.messages.map(m=><li key={m.id}><strong>{m.senderKind}</strong> {portalTime(m.createdAt,lang,c.zone)}<br/>{m.body}</li>)}</ol>
    <button type="button" disabled={c.busy||c.offline} onClick={async()=>{
     if(await c.act("threads/"+sel+"/read",{},{subject:c.subject||undefined})){void list.reload();void detail.reload();}}}><CheckCheck aria-hidden="true"/>{t.markRead}</button>
    {detail.data.status==="OPEN"&&<form onSubmit={async e=>{e.preventDefault();
     if(!text.trim())return;
     if(await c.act("threads/"+detail.data!.id+"/messages",{teamCode:detail.data!.teamCode,body:text,attachmentRefs:[]},{subject:c.subject||undefined})){setText("");void list.reload();void detail.reload();}}}>
     <p role="note" className={styles.safety}>{t.emergency}</p>
     <Field label={t.reply} value={text} onChange={setText}/>
     <button type="submit" disabled={c.busy||c.offline}><Send aria-hidden="true"/>{t.send}</button></form>}
   </>}
  </div>}
 </div>;
}
function S06({c}:{c:Ctx}){
 const {t}=c;const [f,setF]=useState({team:"",subject:"",body:"",attach:""});const [err,setErr]=useState("");
 const saved=usePortalDraft(c,Object.values(f).some(Boolean));
 const set=(k:keyof typeof f)=>(v:string)=>setF(x=>({...x,[k]:v}));
 return <form className={styles.panel} onSubmit={async e=>{e.preventDefault();
  const refs=csv(f.attach);
  if(!CODE.test(f.team)||!f.subject.trim()||f.subject.length>120||!f.body.trim()||f.body.length>4000||refs.length>5||refs.some(r=>r.length<3)){setErr(t.invalid);return;}
  setErr("");
  if(await c.act("threads",{subject:c.subject||null,teamCode:f.team,subjectLine:f.subject,body:f.body,attachmentRefs:refs})){
   saved();setF({team:"",subject:"",body:"",attach:""});c.go("S05");}}}>
  <p role="note" className={styles.safety}>{t.emergency}</p>
  <Field label={t.team} value={f.team} onChange={set("team")}/>
  <Field label={t.subject} value={f.subject} onChange={set("subject")}/>
  <label className={styles.field}><span>{t.body}</span>
   <textarea value={f.body} required maxLength={4000} rows={6} onChange={e=>set("body")(e.target.value)}/></label>
  <Field label={t.attachments} value={f.attach} onChange={set("attach")} required={false}/>
  {err&&<p role="alert">{err}</p>}
  <button type="submit" disabled={c.busy||c.offline}><Send aria-hidden="true"/>{c.busy?t.busy:t.send}</button>
 </form>;
}

/* ---------- S08 ---------- */
type Bills={invoices?:{ref:string;amount?:string;currency?:string;status?:string}[]};
function S08({c}:{c:Ctx}){
 const {t}=c;const b=useLoad<Bills>("bills",c.subject);const [inv,setInv]=useState("");
 return <div className={styles.panel}>
  <p role="note" className={styles.safety}>{t.billsNote}</p>
  <StateView phase={b.phase} code={b.code} t={t} onRetry={()=>void b.reload()}/>
  {b.phase==="ready"&&b.data&&((b.data.invoices||[]).length===0?<p role="status">{t.empty}</p>:<>
   <ul>{(b.data.invoices||[]).map(i=><li key={i.ref}>{i.ref} · {i.amount} {i.currency} · {i.status}</li>)}</ul>
   <Field label={t.invoice} value={inv} onChange={setInv}/>
   <button type="button" disabled={c.busy||c.offline||inv.length<3} onClick={()=>void c.act("bills/pay",{},{invoice:inv,subject:c.subject||undefined})}><CreditCard aria-hidden="true"/>{t.startPayment}</button></>)}
 </div>;
}

/* ---------- S09 ---------- */
type Prefs={subject:string;preferences:{languageCode:string;channels:string[];privacyFlags:string[];version:number}|null};
type Corr={id:string;targetRef:string;status:string;resolutionCode:string|null};
function S09({c}:{c:Ctx}){
 const {t}=c;const p=useLoad<Prefs>("preferences",c.subject);const cl=useLoad<Corr[]>("corrections",c.subject);
 const [f,setF]=useState({lang:"",channels:"",privacy:""});const [g,setG]=useState({target:"",statement:""});const [err,setErr]=useState("");
 const baseline=p.data?.preferences;
 const preferenceDirty=!!p.data&&(f.lang!==(baseline?.languageCode??"")||f.channels!==(baseline?.channels.join(", ")??"")||f.privacy!==(baseline?.privacyFlags.join(", ")??""));
 usePortalDraft(c,preferenceDirty||!!(g.target||g.statement));
 useEffect(()=>{const x=p.data?.preferences;if(x)setF({lang:x.languageCode,channels:x.channels.join(", "),privacy:x.privacyFlags.join(", ")});},[p.data]);
 return <div className={styles.grid}>
  <form className={styles.panel} onSubmit={async e=>{e.preventDefault();
   const ch=csv(f.channels),pf=csv(f.privacy);
   if(!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(f.lang)||!ch.every(x=>CODE.test(x))||!pf.every(x=>CODE.test(x))){setErr(t.invalid);return;}
   setErr("");
   if(await c.act("preferences",{subject:c.subject||null,expectedVersion:p.data?.preferences?.version||0,languageCode:f.lang,channels:ch,privacyFlags:pf}))void p.reload();}}>
   <StateView phase={p.phase} code={p.code} t={t} onRetry={()=>void p.reload()}/>
   {p.phase==="ready"&&<>
    <Field label={t.lang} value={f.lang} onChange={v=>setF(x=>({...x,lang:v}))}/>
    <Field label={t.channels} value={f.channels} onChange={v=>setF(x=>({...x,channels:v}))} required={false}/>
    <Field label={t.privacy} value={f.privacy} onChange={v=>setF(x=>({...x,privacy:v}))} required={false}/>
    {err&&<p role="alert">{err}</p>}
    <button type="submit" disabled={c.busy||c.offline}><Save aria-hidden="true"/>{c.busy?t.busy:t.save}</button></>}
  </form>
  <form className={styles.panel} onSubmit={async e=>{e.preventDefault();
   if(g.target.trim().length<3||g.statement.trim().length<3){setErr(t.invalid);return;}
   setErr("");
   if(await c.act("corrections",{subject:c.subject||null,targetRef:g.target.trim(),statementRef:g.statement.trim()})){setG({target:"",statement:""});void cl.reload();}}}>
   <h2>{t.correction}</h2><p role="note">{t.correctionNote}</p>
   <Field label={t.target} value={g.target} onChange={v=>setG(x=>({...x,target:v}))}/>
   <Field label={t.statement} value={g.statement} onChange={v=>setG(x=>({...x,statement:v}))}/>
   <button type="submit" disabled={c.busy||c.offline}><Send aria-hidden="true"/>{t.submitCorrection}</button>
   <h3>{t.corrections}</h3>
   <StateView phase={cl.phase} code={cl.code} t={t} onRetry={()=>void cl.reload()}/>
   {cl.phase==="ready"&&cl.data&&(cl.data.length===0?<p role="status">{t.empty}</p>:
    <ul>{cl.data.map(x=><li key={x.id}>{x.targetRef} · <strong>{x.status}</strong></li>)}</ul>)}
  </form>
 </div>;
}

/* ---------- shell ---------- */
export function PatientPortal({initial="S01",initialLocale="en",brand}:{initial?:Screen;initialLocale?:Locale;brand?:ReactNode}){
 const lang=usePortalLocale(initialLocale);
 const changeLocale=(next:Locale)=>{
  const u=new URL(window.location.href);
  u.searchParams.set("lang",next);
  window.history.replaceState(null,"",u.pathname+u.search+u.hash);acceptedURL.current=u.pathname+u.search+u.hash;
  setShellLang(next);
  window.dispatchEvent(new Event("medicuria:navigation-change"));
 };
 const t=pdict[lang];
 const forms=useRef(new Map<symbol,()=>boolean>()),pending=useRef(false),alive=useRef(true),commandEpoch=useRef(0),locale=useRef(lang),screenRef=useRef<Screen>(initial),acceptedURL=useRef<string|null>(null);locale.current=lang;
 const registerDraft=useCallback((token:symbol,get:(()=>boolean)|null)=>{if(get)forms.current.set(token,get);else forms.current.delete(token);},[]);
 const confirmLeave=useCallback(()=>!pending.current&&(!Array.from(forms.current.values()).some(get=>get())||window.confirm(LEAVE[locale.current])),[]);
 useEffect(()=>{alive.current=true;acceptedURL.current=window.location.pathname+window.location.search+window.location.hash;return()=>{alive.current=false;forms.current.clear();};},[]);
 useEffect(()=>{const unload=(event:BeforeUnloadEvent)=>{if(pending.current||Array.from(forms.current.values()).some(get=>get())){event.preventDefault();event.returnValue="";}};
 const click=(event:MouseEvent)=>{if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;const anchor=(event.target as Element|null)?.closest?.("a[href]");if(!(anchor instanceof HTMLAnchorElement)||anchor.hasAttribute("download")||anchor.target&&anchor.target!=="_self")return;const next=new URL(anchor.href,location.href);if(next.origin===location.origin&&next.pathname===location.pathname&&next.search===location.search&&next.hash)return;if(!confirmLeave()){event.preventDefault();event.stopImmediatePropagation();}};
 window.addEventListener("beforeunload",unload);document.addEventListener("click",click,true);return()=>{window.removeEventListener("beforeunload",unload);document.removeEventListener("click",click,true);};},[confirmLeave]);
 const [screen,setScreen]=useState<Screen>(initial);screenRef.current=screen;
 useEffect(()=>{if(initial!==screenRef.current&&confirmLeave())setScreen(initial);},[initial,confirmLeave]);
 // Only a non-sensitive task ID is encoded in the URL. Patient/proxy scope is never a URL value.
 useEffect(()=>{
  const sync=()=>{
   const part=patientTabForHref(window.location.pathname+window.location.search+window.location.hash)??initial;
   const next=SCREENS.includes(part as Screen)?part as Screen:"S01";
   if(next!==screenRef.current&&!confirmLeave()){if(acceptedURL.current)window.history.pushState(null,"",acceptedURL.current);return;}
   commandEpoch.current++;setScreen(next);acceptedURL.current=window.location.pathname+window.location.search+window.location.hash;
  };
  window.addEventListener("popstate",sync);
  return()=>window.removeEventListener("popstate",sync);
 },[confirmLeave,initial]);
 const navigate=useCallback((next:Screen)=>{
  if(next===screenRef.current||!confirmLeave())return;forms.current.clear();commandEpoch.current++;setScreen(next);
  const u=new URL(window.location.href);
  u.pathname=screenPath("M18-"+next);u.searchParams.delete("screen");
  window.history.pushState(null,"",u.pathname+u.search+u.hash);acceptedURL.current=u.pathname+u.search+u.hash;
  window.dispatchEvent(new Event("medicuria:navigation-change"));
 },[confirmLeave]);
 const [draft,setDraft]=useState("");const [subject,setSubject]=useState("");
 const [busy,setBusy]=useState(false);const [message,setMessage]=useState<ReactNode>("");
 const [offline,setOffline]=useState(false);
 const [epoch,setEpoch]=useState(0),[scopeLoss,setScopeLoss]=useState<number|null>(null);const lost=useRef(false);
 const scopeLost=useCallback((status:number)=>{if(lost.current)return;lost.current=true;commandEpoch.current++;forms.current.clear();setDraft("");setSubject("");setMessage("");setScopeLoss(status);setEpoch(value=>value+1);},[]);
 useEffect(()=>{
  const sync=()=>setOffline(typeof navigator!=="undefined"&&navigator.onLine===false);
  sync();window.addEventListener("online",sync);window.addEventListener("offline",sync);
  return ()=>{window.removeEventListener("online",sync);window.removeEventListener("offline",sync);};
 },[]);
 const act=useCallback(async(route:string,body:object,query?:Record<string,string|undefined>)=>{
  if(pending.current||lost.current)return false;const ticket=commandEpoch.current;pending.current=true;
  setBusy(true);setMessage("");
  try{
   const r=await pcall<{status?:string}>("POST",route,{body,query});
   if(!alive.current||ticket!==commandEpoch.current)return false;
   if(!r.ok){if([401,403,404].includes(r.status)){scopeLost(r.status);return false;}const f:Failure=r;setMessage(f.code==="thread_team_mismatch"?t.teamMismatch:t.failure+f.code.replaceAll("_"," "));return false;}
   setMessage(t.ok);return true;
  }finally{pending.current=false;if(alive.current)setBusy(false);}
 },[t,scopeLost]);
 const applySubject=()=>{
  const v=draft.trim();
  if(v&&!UUID.test(v)){setMessage(t.invalid);return;}
  if(v===subject||!confirmLeave())return;forms.current.clear();commandEpoch.current++;lost.current=false;setScopeLoss(null);setEpoch(value=>value+1);setSubject(v);setMessage("");
 };
 // Sign-out expires the patient cookie on the server side of this site, then leaves the portal. Unsent work is asked about first.
 const [leaving,setLeaving]=useState(false);
 const signOut=async()=>{
  if(leaving||!confirmLeave())return;
  setLeaving(true);setMessage("");
  let done=false;
  try{
   const response=await fetch("/api/m18/patient-logout",{method:"POST",cache:"no-store",credentials:"same-origin",
    headers:{"Accept":"application/json","X-Requested-With":"synq-m18-patient"}});
   done=response.ok;
  }catch{done=false;}
  if(!alive.current)return;
  if(!done){setLeaving(false);setMessage(t.signOutFailed);return;}
  forms.current.clear();
  window.location.assign("/login");
 };
 const contextTicket=commandEpoch.current;
 const scopeFailure=useCallback((status:number)=>{if(alive.current&&contextTicket===commandEpoch.current)scopeLost(status);},[contextTicket,scopeLost]);
 const zoneRead=useLoad<unknown>("time-zone","");const zone=portalZone(zoneRead.data);
 const c:Ctx={t,lang,zone,subject,busy,offline,act,go:navigate,confirmLeave,registerDraft,scopeLost:scopeFailure};
 const body=screen==="S01"?<S01 c={c}/>:screen==="S02"?<S02 c={c}/>:screen==="S03"?<S03 c={c}/>:
  screen==="S04"?<S04 c={c}/>:screen==="S05"?<S05 c={c}/>:screen==="S06"?<S06 c={c}/>:
  screen==="S08"?<S08 c={c}/>:<S09 c={c}/>;
 return <section className={styles.workbench} aria-label={t.title} lang={lang} data-module="M18" data-screen={screen}>
  <div className={styles.header}>
   <div className={styles.brand}>{brand}<span className={styles.portalName}>{t.title}</span></div>
   <div className={styles.tools}>
    <label className={styles.lang}><span>{t.language}</span>
     <select value={lang} onChange={e=>changeLocale(e.target.value as Locale)}>
      <option value="en">English</option><option value="fr">Français</option></select></label>
    <button type="button" className={styles.signOut} data-action="patient-sign-out" disabled={busy||leaving} onClick={()=>{void signOut();}}>{t.signOut}</button>
   </div>
  </div>
  <nav aria-label={t.title}><ul className={styles.nav}>{SCREENS.map(s=>{const Icon=NAV_ICON[s];return <li key={s}>
   <button type="button" aria-current={s===screen?"page":undefined} disabled={busy} onClick={()=>navigate(s)}><Icon aria-hidden="true"/><span>{t.nav[s]}</span></button></li>;})}</ul></nav>
  <div className={styles.title}><h1>{t.nav[screen]}</h1></div>
  <form className={styles.subject} onSubmit={e=>{e.preventDefault();applySubject();}}>
   <p role="status" className={subject?styles.safety:undefined}>{t.actingFor}: <strong>{subject||t.myself}</strong>{subject?" — "+t.actingBanner:""}</p>
   <fieldset disabled={busy} style={{border:0,padding:0,margin:0,minWidth:0,display:"contents"}}><Field label={t.actingLabel} value={draft} onChange={setDraft} required={false}/>
   <button type="submit"><Check aria-hidden="true"/>{t.apply}</button></fieldset>
   <p className={styles.hint}>{t.subjectHint}</p>
  </form>
  {offline&&<p role="alert">{t.offline}</p>}
  {message&&<p role="status" aria-live="polite">{message}</p>}
  {scopeLoss!==null?<StateView phase={scopeLoss===401?"signin":"forbidden"} code="" t={t} onRetry={()=>{if(pending.current)return;lost.current=false;setScopeLoss(null);setEpoch(value=>value+1);}}/>:<ScopeLossContext.Provider value={scopeFailure}><fieldset disabled={busy} className={styles.body}><div key={screen+subject+epoch}>{body}</div></fieldset></ScopeLossContext.Provider>}
 </section>;
}
