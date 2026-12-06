"use client";
import {screenPath,patientTabForHref} from "../../lib/app-shell/workforce-routes.mjs";

import {usePortalLocale} from "./use-portal-locale";
import {setShellLang} from "../../lib/app-shell/lang-sync";
import {stateLabel} from "../../lib/clinical/server-message";
import {createContext,useContext,useCallback,useEffect,useRef,useState,type ReactNode} from "react";
import {pcall,classify,UUID,CODE,type Failure} from "../../lib/m18/patient-client";
import {pdict,type Locale} from "../../lib/m18/patient-i18n";
import {portalTime,portalZone,wallToInstant} from "../../lib/m18/portal-time.mjs";
import styles from "./patient-portal.module.css";
import actions from "../shared-pickers/actions.module.css";
import {ConfirmDialog} from "../dashboards/kit";
import {Field,FormActions,FormSection,RequiredNote} from "../dashboards/kit/Form";
import {humanize,statusWord,toCode} from "../../lib/m18/words";
import {ArrowRight,Ban,CalendarClock,CalendarDays,Check,CheckCheck,ChevronDown,CreditCard,Eye,FileText,Home as HomeIcon,MailOpen,MessagesSquare,RefreshCw,Save,Search,Send,Settings,UserCheck,Wallet} from "lucide-react";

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
function csv(v:string){return v.split(",").map(s=>s.trim()).filter(Boolean);}

type Ctx={t:T;lang:Locale;zone:string|null;subject:string;busy:boolean;offline:boolean;
 act:(route:string,body:object,query?:Record<string,string|undefined>)=>Promise<boolean>;go:(s:Screen)=>void;guardLeave:(action:()=>void)=>void;registerDraft:(token:symbol,get:(()=>boolean)|null)=>void;scopeLost:(status:number)=>void};
type Errors=Record<string,string>;

/** One list of configured codes for a form. A failed read is said as a failure; only a successful empty read says nothing is configured. */
function CodeSelect({c,label,options,value,onChange,error,empty}:{c:Ctx;label:string;options:{phase:Phase;code:string;data:string[]|null;reload:()=>Promise<void>};value:string;onChange:(v:string)=>void;error?:string;empty:string}){
 const rows=Array.isArray(options.data)?options.data:[];
 return <div className="field-wide">
  <Field label={label} lang={c.lang} error={error}>
   <select value={value} required disabled={options.phase!=="ready"} onChange={e=>onChange(e.target.value)}>
    <option value="">{c.t.choose}</option>
    {rows.map(code=><option key={code} value={code}>{humanize(code)}</option>)}
   </select></Field>
  <StateView phase={options.phase} code={options.code} t={c.t} onRetry={()=>void options.reload()}/>
  {options.phase==="ready"&&rows.length===0&&<p role="status">{empty}</p>}
 </div>;
}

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
      <th scope="row">{(t.sections as Record<string,string>)[k]||humanize(k)}</th>
      <td>{v.allowed?v.count:<span>{t.notAvailable}{v.reason?" ("+humanize(v.reason)+")":""}</span>}</td></tr>)}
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
 const [errors,setErrors]=useState<Errors>({});
 const services=useLoad<string[]>("appointments/services",c.subject);
 const saved=usePortalDraft(c,Object.values(f).some(Boolean));
 const set=(k:keyof typeof f)=>(v:string)=>setF(x=>({...x,[k]:v}));
 // The window is typed in the hospital's time (facility zone), not the device's.
 const at=(v:string)=>wallToInstant(v,c.zone);
 const valid=()=>{
  const e:Errors={},from=at(f.from),to=at(f.to),location=f.location.trim();
  if(!CODE.test(f.service))e.service=t.needChoice;
  if(!from)e.from=t.needTime;
  if(!to)e.to=t.needTime;else if(from&&to.getTime()<=from.getTime())e.to=t.laterTime;
  if(location&&(location.length<3||location.length>160))e.location=t.needReference;
  if(f.channel.trim()&&!CODE.test(toCode(f.channel)))e.channel=t.needWords;
  setErrors(e);return Object.keys(e).length===0;
 };
 const checkSlots=async()=>{
  if(!valid())return;
  setSlots({phase:"loading",code:"",rows:[]});
  const r=await pcall<unknown>("GET","appointments/slots",{query:{service:f.service,
   from:at(f.from)!.toISOString(),to:at(f.to)!.toISOString(),subject:c.subject||undefined}});
  if(!r.ok&&[401,403,404].includes(r.status))c.scopeLost(r.status);
  setSlots(r.ok?{phase:"ready",code:"",rows:r.data}:{phase:classify(r),code:r.code,rows:[]});
 };
 const submit=async()=>{
  if(!valid())return;
  if(await c.act("appointments",{subject:c.subject||null,serviceCode:f.service,locationRef:f.location.trim()||null,
   windowStart:at(f.from)!.toISOString(),windowEnd:at(f.to)!.toISOString(),contactChannel:f.channel.trim()?toCode(f.channel):null})){saved();setF({service:"",from:"",to:"",location:"",channel:""});setSlots(null);}
 };
 return <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
  <p role="note" className={styles.safety}>{t.confirmNote}</p>
  <RequiredNote lang={lang}/>
  <FormSection legend={t.visit} columns={2} note={c.zone?t.zoneNote.replace("{zone}",c.zone):t.zoneUnset}>
   <CodeSelect c={c} label={t.service} options={services} value={f.service} onChange={set("service")} error={errors.service} empty={t.noServices}/>
   <Field label={t.window1} lang={lang} error={errors.from}><input type="datetime-local" required value={f.from} onChange={e=>set("from")(e.target.value)}/></Field>
   <Field label={t.window2} lang={lang} error={errors.to}><input type="datetime-local" required value={f.to} onChange={e=>set("to")(e.target.value)}/></Field>
  </FormSection>
  <FormSection legend={t.contact} columns={2}>
   <Field label={t.location} lang={lang} hint={t.locationHint} error={errors.location}><input value={f.location} maxLength={160} autoComplete="off" onChange={e=>set("location")(e.target.value)}/></Field>
   <Field label={t.channel} lang={lang} hint={t.channelHint} error={errors.channel}><input value={f.channel} maxLength={64} autoComplete="off" onChange={e=>set("channel")(e.target.value)}/></Field>
  </FormSection>
  <FormActions primary={c.busy?t.busy:t.request} icon={<Send aria-hidden="true"/>} busy={c.busy} disabled={c.offline}
   secondary={<button type="button" className={actions.secondary} onClick={()=>void checkSlots()} disabled={c.busy||c.offline}><Search aria-hidden="true"/>{t.slotsCheck}</button>}/>
  {slots&&<section aria-label={t.slotsTitle}><h2>{t.slotsTitle}</h2>
   <StateView phase={slots.phase} code={slots.code} t={t} onRetry={()=>void checkSlots()}/>
   {slots.phase==="ready"&&<SlotResults rows={slots.rows} lang={lang} zone={c.zone}/>}
  </section>}
 </form>;
}

/* ---------- S04 ---------- */
type Appt={id:string;status:string;serviceCode:string;startsAt:string|null;windowStart?:string|null;windowEnd?:string|null;version:number;locationRef?:string|null;
 preparationRef?:string|null;cancellationPolicyRef?:string|null;declineReason?:string|null;checkinEligible?:boolean};
function S04({c}:{c:Ctx}){
 const {t,lang}=c;const list=useLoad<Appt[]>("appointments",c.subject);
 const [sel,setSel]=useState("");const [reason,setReason]=useState("");const [reasonError,setReasonError]=useState("");usePortalDraft(c,!!reason);
 const [pendingCancel,setPendingCancel]=useState<{id:string;version:number;code:string}|null>(null);
 const detail=useLoad<Appt>("appointments/"+(sel||"none"),c.subject,{},!!sel&&UUID.test(sel));
 const reloadAll=()=>{void list.reload();void detail.reload();};
 const d=detail.data;
 const when=(a:Appt)=>a.startsAt?t.starts+" "+portalTime(a.startsAt,lang,c.zone):a.windowStart?t.window1+" "+portalTime(a.windowStart,lang,c.zone):"";
 return <div className={styles.grid}>
  <div className={styles.panel}><h2>{t.appointments}</h2>
   <StateView phase={list.phase} code={list.code} t={t} onRetry={()=>void list.reload()}/>
   {list.phase==="ready"&&list.data&&(list.data.length===0?<p role="status">{t.empty}</p>:
    <ul>{list.data.map(a=><li key={a.id}>{humanize(a.serviceCode)} · <strong>{statusWord(a.status,lang)}</strong>{when(a)?" · "+when(a):""}{" "}
     <button type="button" aria-pressed={sel===a.id} onClick={()=>{if(a.id!==sel)c.guardLeave(()=>{setReason("");setReasonError("");setSel(a.id);});}}><Eye aria-hidden="true"/>{t.select}</button></li>)}</ul>)}
  </div>
  {sel&&<div className={styles.panel}>
   <StateView phase={detail.phase} code={detail.code} t={t} onRetry={()=>void detail.reload()}/>
   {detail.phase==="ready"&&d&&<>
    <h2>{humanize(d.serviceCode)} · {statusWord(d.status,lang)}</h2>
    <p>{t.starts}: {portalTime(d.startsAt,lang,c.zone)}</p>
    {!d.startsAt&&d.windowStart&&<p>{t.window1}: {portalTime(d.windowStart,lang,c.zone)}<br/>{t.window2}: {portalTime(d.windowEnd??null,lang,c.zone)}</p>}
    {d.locationRef&&<p>{t.place}: {d.locationRef}</p>}
    {d.preparationRef&&<p>{t.prepare}: {d.preparationRef}</p>}
    {d.cancellationPolicyRef&&<p>{t.policy}: {d.cancellationPolicyRef}</p>}
    {d.declineReason&&<p>{humanize(d.declineReason)}</p>}
    <button type="button" disabled={c.busy||c.offline||!d.checkinEligible} onClick={async()=>{
     if(await c.act("appointments/"+d.id+"/check-in",{expectedVersion:d.version},{subject:c.subject||undefined}))reloadAll();}}><Check aria-hidden="true"/>{t.checkin}</button>
    {!d.checkinEligible&&<p role="note">{t.checkinNo}</p>}
    {["REQUESTED","CONFIRMED"].includes(d.status)&&<>
     <Field label={t.cancelReason} lang={lang} hint={t.cancelHint} error={reasonError}><input value={reason} maxLength={64} autoComplete="off" onChange={e=>{setReason(e.target.value);setReasonError("");}}/></Field>
     <button type="button" className={styles.danger} disabled={c.busy||c.offline}
      onClick={()=>{
       const code=toCode(reason);
       if(!CODE.test(code)){setReasonError(t.needWords);return;}
       setPendingCancel({id:d.id,version:d.version,code});
      }}><Ban aria-hidden="true"/>{t.cancel}</button></>}
   </>}
  </div>}
  <ConfirmDialog
   open={Boolean(pendingCancel)}
   lang={lang}
   tone="danger"
   busy={c.busy}
   title={t.cancel}
   message={t.confirmCancel}
   confirmLabel={t.cancel}
   onCancel={()=>setPendingCancel(null)}
   onConfirm={()=>{
    const item=pendingCancel;
    setPendingCancel(null);
    if(!item)return;
    void (async()=>{if(await c.act("appointments/"+item.id+"/cancel",{expectedVersion:item.version,reason:item.code},{subject:c.subject||undefined})){setReason("");reloadAll();}})();
   }}
  />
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
    <ul>{list.data.map(x=><li key={x.id}>{x.subjectLine} · {humanize(x.teamCode)} · {x.unread} {t.unread}{" "}
     <button type="button" aria-pressed={sel===x.id} onClick={()=>{if(x.id!==sel)c.guardLeave(()=>{setText("");setSel(x.id);});}}><MailOpen aria-hidden="true"/>{t.openThread}</button></li>)}</ul>)}
  </div>
  {sel&&<div className={styles.panel}>
   <StateView phase={detail.phase} code={detail.code} t={t} onRetry={()=>void detail.reload()}/>
   {detail.phase==="ready"&&detail.data&&<>
    <h2>{detail.data.subjectLine}</h2>
    <ol>{detail.data.messages.map(m=><li key={m.id}><strong>{statusWord(m.senderKind,lang)}</strong> {portalTime(m.createdAt,lang,c.zone)}<br/>{m.body}
     {m.attachmentRefs?.length?<><br/>{t.attached}: {m.attachmentRefs.join(", ")}</>:null}</li>)}</ol>
    <button type="button" disabled={c.busy||c.offline} onClick={async()=>{
     if(await c.act("threads/"+sel+"/read",{},{subject:c.subject||undefined})){void list.reload();void detail.reload();}}}><CheckCheck aria-hidden="true"/>{t.markRead}</button>
    {detail.data.status==="OPEN"&&<form className="form-stack" noValidate onSubmit={async e=>{e.preventDefault();
     if(!text.trim())return;
     if(await c.act("threads/"+detail.data!.id+"/messages",{teamCode:detail.data!.teamCode,body:text,attachmentRefs:[]},{subject:c.subject||undefined})){setText("");void list.reload();void detail.reload();}}}>
     <p role="note" className={styles.safety}>{t.emergency}</p>
     <Field label={t.reply} lang={lang}><textarea required rows={4} maxLength={4000} value={text} onChange={e=>setText(e.target.value)}/></Field>
     <FormActions primary={t.send} icon={<Send aria-hidden="true"/>} busy={c.busy} disabled={c.offline||!text.trim()}/></form>}
   </>}
  </div>}
 </div>;
}
function S06({c}:{c:Ctx}){
 const {t,lang}=c;const [f,setF]=useState({team:"",subject:"",body:"",attach:""});const [errors,setErrors]=useState<Errors>({});
 const teams=useLoad<string[]>("threads/teams",c.subject);
 const saved=usePortalDraft(c,Object.values(f).some(Boolean));
 const set=(k:keyof typeof f)=>(v:string)=>setF(x=>({...x,[k]:v}));
 return <form className="form-stack" noValidate onSubmit={async e=>{e.preventDefault();
  const refs=csv(f.attach),bad:Errors={};
  if(!CODE.test(f.team))bad.team=t.needChoice;
  if(!f.subject.trim()||f.subject.length>120)bad.subject=t.needText;
  if(!f.body.trim()||f.body.length>4000)bad.body=t.needText;
  if(refs.length>5||refs.some(r=>r.length<3||r.length>160))bad.attach=t.needAttachments;
  setErrors(bad);if(Object.keys(bad).length)return;
  if(await c.act("threads",{subject:c.subject||null,teamCode:f.team,subjectLine:f.subject,body:f.body,attachmentRefs:refs})){
   saved();setF({team:"",subject:"",body:"",attach:""});c.go("S05");}}}>
  <p role="note" className={styles.safety}>{t.emergency}</p>
  <RequiredNote lang={lang}/>
  <FormSection legend={t.message}>
   <CodeSelect c={c} label={t.team} options={teams} value={f.team} onChange={set("team")} error={errors.team} empty={t.noTeams}/>
   <Field label={t.subject} lang={lang} error={errors.subject}><input required maxLength={120} autoComplete="off" value={f.subject} onChange={e=>set("subject")(e.target.value)}/></Field>
   <Field label={t.body} lang={lang} error={errors.body}><textarea value={f.body} required maxLength={4000} rows={6} onChange={e=>set("body")(e.target.value)}/></Field>
   <Field label={t.attachments} lang={lang} error={errors.attach}><input autoComplete="off" value={f.attach} onChange={e=>set("attach")(e.target.value)}/></Field>
  </FormSection>
  <FormActions primary={c.busy?t.busy:t.send} icon={<Send aria-hidden="true"/>} busy={c.busy} disabled={c.offline}/>
 </form>;
}

/* ---------- S08 ---------- */
type Bills={invoices?:{ref:string;amount?:string;currency?:string;status?:string}[]};
function S08({c}:{c:Ctx}){
 const {t,lang}=c;const b=useLoad<Bills>("bills",c.subject);const [inv,setInv]=useState("");
 const describe=(i:NonNullable<Bills["invoices"]>[number])=>[i.ref,[i.amount,i.currency].filter(Boolean).join(" "),i.status?statusWord(i.status,lang):""].filter(Boolean).join(" · ");
 return <div className={styles.panel}>
  <p role="note" className={styles.safety}>{t.billsNote}</p>
  <StateView phase={b.phase} code={b.code} t={t} onRetry={()=>void b.reload()}/>
  {b.phase==="ready"&&b.data&&((b.data.invoices||[]).length===0?<p role="status">{t.empty}</p>:<>
   <ul>{(b.data.invoices||[]).map(i=><li key={i.ref}>{describe(i)}</li>)}</ul>
   <Field label={t.invoice} lang={lang}><select value={inv} onChange={e=>setInv(e.target.value)}><option value="">{t.choose}</option>
    {(b.data.invoices||[]).map(i=><option key={i.ref} value={i.ref}>{describe(i)}</option>)}</select></Field>
   <button type="button" disabled={c.busy||c.offline||inv.length<3} onClick={()=>void c.act("bills/pay",{},{invoice:inv,subject:c.subject||undefined})}><CreditCard aria-hidden="true"/>{t.startPayment}</button></>)}
 </div>;
}

/* ---------- S09 ---------- */
type Prefs={subject:string;preferences:{languageCode:string;channels:string[];privacyFlags:string[];version:number}|null};
type Corr={id:string;targetRef:string;status:string;resolutionCode:string|null};
function S09({c}:{c:Ctx}){
 const {t,lang}=c;const p=useLoad<Prefs>("preferences",c.subject);const cl=useLoad<Corr[]>("corrections",c.subject);
 const [f,setF]=useState({lang:"",channels:"",privacy:""});const [g,setG]=useState({target:"",statement:""});const [errors,setErrors]=useState<Errors>({});
 const baseline=p.data?.preferences;
 const preferenceDirty=!!p.data&&(f.lang!==(baseline?.languageCode??"")||f.channels!==(baseline?.channels.join(", ")??"")||f.privacy!==(baseline?.privacyFlags.join(", ")??""));
 usePortalDraft(c,preferenceDirty||!!(g.target||g.statement));
 useEffect(()=>{const x=p.data?.preferences;if(x)setF({lang:x.languageCode,channels:x.channels.join(", "),privacy:x.privacyFlags.join(", ")});},[p.data]);
 // A stored language outside the two portal languages stays selectable, so saving never changes it silently.
 const stored=baseline?.languageCode;
 return <div className={styles.grid}>
  <div>
   <StateView phase={p.phase} code={p.code} t={t} onRetry={()=>void p.reload()}/>
   {p.phase==="ready"&&<form className="form-stack" noValidate onSubmit={async e=>{e.preventDefault();
    const ch=csv(f.channels).map(toCode),pf=csv(f.privacy).map(toCode),bad:Errors={};
    if(!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(f.lang))bad.lang=t.needChoice;
    if(ch.length>16||!ch.every(x=>CODE.test(x)))bad.channels=t.needWords;
    if(pf.length>16||!pf.every(x=>CODE.test(x)))bad.privacy=t.needWords;
    setErrors(bad);if(Object.keys(bad).length)return;
    if(await c.act("preferences",{subject:c.subject||null,expectedVersion:p.data?.preferences?.version||0,languageCode:f.lang,channels:ch,privacyFlags:pf}))void p.reload();}}>
    <FormSection legend={t.preferences}>
     <Field label={t.lang} lang={lang} required error={errors.lang}><select value={f.lang} onChange={e=>setF(x=>({...x,lang:e.target.value}))}>
      <option value="">{t.choose}</option><option value="en">English</option><option value="fr">Français</option>
      {stored&&stored!=="en"&&stored!=="fr"&&<option value={stored}>{stored}</option>}</select></Field>
     <Field label={t.channels} lang={lang} hint={t.listHint} error={errors.channels}><input autoComplete="off" value={f.channels} onChange={e=>setF(x=>({...x,channels:e.target.value}))}/></Field>
     <Field label={t.privacy} lang={lang} hint={t.listHint} error={errors.privacy}><input autoComplete="off" value={f.privacy} onChange={e=>setF(x=>({...x,privacy:e.target.value}))}/></Field>
    </FormSection>
    <FormActions primary={c.busy?t.busy:t.save} icon={<Save aria-hidden="true"/>} busy={c.busy} disabled={c.offline}/>
   </form>}
  </div>
  <div>
   <form className="form-stack" noValidate onSubmit={async e=>{e.preventDefault();
    const bad:Errors={};
    if(g.target.trim().length<3||g.target.trim().length>160)bad.target=t.needReference;
    if(g.statement.trim().length<3||g.statement.trim().length>160)bad.statement=t.needReference;
    setErrors(bad);if(Object.keys(bad).length)return;
    if(await c.act("corrections",{subject:c.subject||null,targetRef:g.target.trim(),statementRef:g.statement.trim()})){setG({target:"",statement:""});void cl.reload();}}}>
    <FormSection legend={t.correction} note={t.correctionNote}>
     <Field label={t.target} lang={lang} required error={errors.target}><input maxLength={160} autoComplete="off" value={g.target} onChange={e=>setG(x=>({...x,target:e.target.value}))}/></Field>
     <Field label={t.statement} lang={lang} required error={errors.statement}><input maxLength={160} autoComplete="off" value={g.statement} onChange={e=>setG(x=>({...x,statement:e.target.value}))}/></Field>
    </FormSection>
    <FormActions primary={t.submitCorrection} icon={<Send aria-hidden="true"/>} busy={c.busy} disabled={c.offline}/>
   </form>
   <h2>{t.corrections}</h2>
   <StateView phase={cl.phase} code={cl.code} t={t} onRetry={()=>void cl.reload()}/>
   {cl.phase==="ready"&&cl.data&&(cl.data.length===0?<p role="status">{t.empty}</p>:
    <ul>{cl.data.map(x=><li key={x.id}>{x.targetRef} · <strong>{statusWord(x.status,lang)}</strong>{x.resolutionCode?" · "+humanize(x.resolutionCode):""}</li>)}</ul>)}
  </div>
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
 const [pendingLeave,setPendingLeave]=useState<{run:()=>void}|null>(null);
 const hasDraft=useCallback(()=>Array.from(forms.current.values()).some(get=>get()),[]);
 const guardLeave=useCallback((action:()=>void)=>{
  if(pending.current)return;
  if(!hasDraft()){action();return;}
  setPendingLeave({run:action});
 },[hasDraft]);
 useEffect(()=>{alive.current=true;acceptedURL.current=window.location.pathname+window.location.search+window.location.hash;return()=>{alive.current=false;forms.current.clear();};},[]);
 useEffect(()=>{const unload=(event:BeforeUnloadEvent)=>{if(pending.current||hasDraft()){event.preventDefault();event.returnValue="";}};
 const click=(event:MouseEvent)=>{if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;const anchor=(event.target as Element|null)?.closest?.("a[href]");if(!(anchor instanceof HTMLAnchorElement)||anchor.hasAttribute("download")||anchor.target&&anchor.target!=="_self")return;const next=new URL(anchor.href,location.href);if(next.origin===location.origin&&next.pathname===location.pathname&&next.search===location.search&&next.hash)return;if(pending.current||hasDraft()){event.preventDefault();event.stopImmediatePropagation();if(!pending.current)setPendingLeave({run:()=>{forms.current.clear();window.location.assign(anchor.href);}});}};
 window.addEventListener("beforeunload",unload);document.addEventListener("click",click,true);return()=>{window.removeEventListener("beforeunload",unload);document.removeEventListener("click",click,true);};},[hasDraft]);
 const [screen,setScreen]=useState<Screen>(initial);screenRef.current=screen;
 useEffect(()=>{if(initial!==screenRef.current)guardLeave(()=>setScreen(initial));},[initial,guardLeave]);
 // Only a non-sensitive task ID is encoded in the URL. Patient/proxy scope is never a URL value.
 useEffect(()=>{
  const sync=()=>{
   const targetUrl=window.location.pathname+window.location.search+window.location.hash;
   const part=patientTabForHref(targetUrl)??initial;
   const next=SCREENS.includes(part as Screen)?part as Screen:"S01";
   const commit=()=>{forms.current.clear();commandEpoch.current++;setScreen(next);acceptedURL.current=targetUrl;};
   if(next!==screenRef.current&&(pending.current||hasDraft())){
    if(acceptedURL.current)window.history.pushState(null,"",acceptedURL.current);
    if(!pending.current)setPendingLeave({run:()=>{window.history.pushState(null,"",targetUrl);commit();}});
    return;
   }
   commit();
  };
  window.addEventListener("popstate",sync);
  return()=>window.removeEventListener("popstate",sync);
 },[hasDraft,initial]);
 const navigate=useCallback((next:Screen)=>{
  if(next===screenRef.current)return;
  guardLeave(()=>{
   forms.current.clear();commandEpoch.current++;setScreen(next);
   const u=new URL(window.location.href);
   u.pathname=screenPath("M18-"+next);u.searchParams.delete("screen");
   window.history.pushState(null,"",u.pathname+u.search+u.hash);acceptedURL.current=u.pathname+u.search+u.hash;
   window.dispatchEvent(new Event("medicuria:navigation-change"));
  });
 },[guardLeave]);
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
 const applySubject=(nextValue=draft)=>{
  const v=nextValue.trim();
  if(v&&!UUID.test(v)){setMessage(t.invalid);return;}
  if(v===subject)return;
  guardLeave(()=>{forms.current.clear();commandEpoch.current++;lost.current=false;setScopeLoss(null);setEpoch(value=>value+1);setSubject(v);setDraft(v);setMessage("");});
 };
 // Sign-out expires the patient cookie on the server side of this site, then leaves the portal. Unsent work is asked about first.
 const [leaving,setLeaving]=useState(false);
 const executeSignOut=async()=>{
  if(leaving)return;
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
 const signOut=()=>{if(!leaving)guardLeave(()=>{void executeSignOut();});};
 const contextTicket=commandEpoch.current;
 const scopeFailure=useCallback((status:number)=>{if(alive.current&&contextTicket===commandEpoch.current)scopeLost(status);},[contextTicket,scopeLost]);
 const zoneRead=useLoad<unknown>("time-zone","");const zone=portalZone(zoneRead.data);
 const c:Ctx={t,lang,zone,subject,busy,offline,act,go:navigate,guardLeave,registerDraft,scopeLost:scopeFailure};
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
    <button type="button" className={styles.signOut} data-action="patient-sign-out" disabled={busy||leaving} onClick={signOut}>{t.signOut}</button>
   </div>
  </div>
  <nav aria-label={t.title}><ul className={styles.nav}>{SCREENS.map(s=>{const Icon=NAV_ICON[s];return <li key={s}>
   <button type="button" aria-current={s===screen?"page":undefined} disabled={busy} onClick={()=>navigate(s)}><Icon aria-hidden="true"/><span>{t.nav[s]}</span></button></li>;})}</ul></nav>
  <div className={styles.title}><h1>{t.nav[screen]}</h1></div>
  <form className={styles.subject} onSubmit={e=>{e.preventDefault();applySubject();}}>
   <div className={styles.subjectRow}>
    <p role="status" className={subject?styles.safety:undefined}><UserCheck aria-hidden="true"/> {t.actingFor}: <strong>{subject?subject.slice(0,8)+"…":t.myself}</strong>{subject?" — "+t.actingBanner:""}</p>
    {subject&&<button type="button" className={actions.secondary} disabled={busy} onClick={()=>applySubject("")}>{lang==="fr"?"Revenir à mon dossier":"Return to my own records"}</button>}
   </div>
   <details className={styles.proxyDetails} open={Boolean(subject)}>
    <summary className={styles.proxySummary}><ChevronDown aria-hidden="true"/>{lang==="fr"?"Changer de dossier représenté (procuration)":"Switch represented patient (proxy access)"}</summary>
    <fieldset disabled={busy} className={styles.proxyFieldset}><Field label={t.actingLabel} lang={lang}><input value={draft} spellCheck={false} autoComplete="off" onChange={e=>setDraft(e.target.value)}/></Field>
    <button type="submit"><Check aria-hidden="true"/>{t.apply}</button></fieldset>
    <p className={styles.hint}>{t.subjectHint}</p>
   </details>
  </form>
  {offline&&<p role="alert">{t.offline}</p>}
  {message&&<p role="status" aria-live="polite">{message}</p>}
  {scopeLoss!==null?<StateView phase={scopeLoss===401?"signin":"forbidden"} code="" t={t} onRetry={()=>{if(pending.current)return;lost.current=false;setScopeLoss(null);setEpoch(value=>value+1);}}/>:<ScopeLossContext.Provider value={scopeFailure}><fieldset disabled={busy} className={styles.body}><div key={screen+subject+epoch}>{body}</div></fieldset></ScopeLossContext.Provider>}
  <ConfirmDialog
   open={Boolean(pendingLeave)}
   lang={lang}
   tone="danger"
   title={lang==="fr"?"Modifications non envoyées":"Unsent changes"}
   message={LEAVE[lang]}
   confirmLabel={lang==="fr"?"Abandonner et quitter":"Discard and leave"}
   cancelLabel={lang==="fr"?"Continuer la saisie":"Keep editing"}
   onCancel={()=>setPendingLeave(null)}
   onConfirm={()=>{const next=pendingLeave;setPendingLeave(null);next?.run();}}
  />
 </section>;
}
