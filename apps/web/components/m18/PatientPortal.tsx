"use client";

import {setShellLang,useShellLangSync} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useState,type ReactNode} from "react";
import {pcall,classify,UUID,CODE,type Failure} from "../../lib/m18/patient-client";
import {pdict,type Locale} from "../../lib/m18/patient-i18n";
import styles from "./m18.module.css";

type T=(typeof pdict)[Locale];
type Phase="loading"|"ready"|"signin"|"forbidden"|"unavailable"|"external"|"error";
export type Screen="S01"|"S02"|"S03"|"S04"|"S05"|"S06"|"S08"|"S09";
const SCREENS:Screen[]=["S01","S02","S03","S04","S05","S06","S08","S09"];

function useLoad<D>(route:string,subject:string,query:Record<string,string|undefined>={},enabled=true){
 const [phase,setPhase]=useState<Phase>(enabled?"loading":"ready");
 const [data,setData]=useState<D|null>(null);
 const [code,setCode]=useState("");
 const qs=JSON.stringify(query);
 const reload=useCallback(async()=>{
  if(!enabled)return;
  setPhase("loading");
  const r=await pcall<D>("GET",route,{query:{...JSON.parse(qs) as Record<string,string|undefined>,subject:subject||undefined}});
  if(r.ok){setData(r.data);setPhase("ready");setCode("");}
  else{setData(null);setCode(r.code);setPhase(classify(r));}
 },[route,subject,qs,enabled]);
 useEffect(()=>{void reload();},[reload]);
 return {phase,data,code,reload};
}
function StateView({phase,code,t,onRetry}:{phase:Phase;code:string;t:T;onRetry:()=>void}){
 if(phase==="ready")return null;
 if(phase==="loading")return <p role="status">{t.loading}</p>;
 const msg=phase==="signin"?t.signin:phase==="forbidden"?t.forbidden:phase==="external"?t.external:t.unavailable;
 return <div role="alert"><p>{msg}</p>{code&&<p><code>{code.replaceAll("_"," ")}</code></p>}
  <button type="button" onClick={onRetry}>{t.refresh}</button></div>;
}
function Field({label,value,onChange,type="text",required=true}:{label:string;value:string;onChange:(v:string)=>void;type?:string;required?:boolean}){
 return <label className={styles.field}><span>{label}</span>
  <input value={value} type={type} required={required} onChange={e=>onChange(e.target.value)} spellCheck={false} autoComplete="off"/></label>;
}
function csv(v:string){return v.split(",").map(s=>s.trim()).filter(Boolean);}

type Ctx={t:T;lang:Locale;subject:string;busy:boolean;offline:boolean;
 act:(route:string,body:object,query?:Record<string,string|undefined>)=>Promise<boolean>;go:(s:Screen)=>void};

/* ---------- S01 ---------- */
type Home={subject:string|null;sections:Record<string,{allowed:boolean;count?:number;reason?:string}>};
function S01({c}:{c:Ctx}){
 const {t}=c;const h=useLoad<Home>("home",c.subject);
 const target=(k:string):Screen=>k==="MANAGE_APPOINTMENTS"?"S04":k==="SEND_MESSAGES"?"S05":k==="VIEW_RECORD"?"S02":"S09";
 const next=h.data?Object.entries(h.data.sections).find(([k,v])=>v.allowed&&(v.count||0)>0&&k!=="MANAGE_PREFERENCES"):undefined;
 return <div className={styles.panel}>
  <StateView phase={h.phase} code={h.code} t={t} onRetry={()=>void h.reload()}/>
  {h.phase==="ready"&&h.data&&<>
   <table className={styles.table}><thead><tr><th scope="col"> </th><th scope="col">{t.items}</th></tr></thead><tbody>
    {Object.entries(h.data.sections).map(([k,v])=><tr key={k}>
     <th scope="row">{(t.sections as Record<string,string>)[k]||k}</th>
     <td>{v.allowed?v.count:<span>{t.notAvailable} ({(v.reason||"").replaceAll("_"," ")})</span>}</td></tr>)}
   </tbody></table>
   {next?<button type="button" onClick={()=>c.go(target(next[0]))}>{t.nextTask}</button>:<p role="status">{t.noTask}</p>}
  </>}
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
  if(x.ok)setOpened(ref);else setMsg(t.failure+x.code.replaceAll("_"," "));
 };
 return <div className={styles.panel}>
  <p role="note" className={styles.safety}>{t.limits}</p>
  <StateView phase={r.phase} code={r.code} t={t} onRetry={()=>void r.reload()}/>
  {r.phase==="ready"&&r.data&&(r.data.items.length===0?<p role="status">{t.empty}</p>:
   <ul>{r.data.items.map(i=><li key={i.releaseId}><strong>{i.resourceRef}</strong> · {t.provenance} {new Date(i.releasedAt).toLocaleString(lang)}{" "}
    <button type="button" onClick={()=>void open(i.resourceRef)}>{t.open}</button></li>)}</ul>)}
  {opened&&<p role="status">{opened}: {t.contentNotConnected}</p>}
  {msg&&<p role="alert">{msg}</p>}
 </div>;
}

/* ---------- S03 ---------- */
function S03({c}:{c:Ctx}){
 const {t}=c;
 const [f,setF]=useState({service:"",from:"",to:"",location:"",channel:""});
 const [slots,setSlots]=useState<{phase:Phase;code:string;rows:Record<string,unknown>[]}|null>(null);
 const [err,setErr]=useState("");
 const set=(k:keyof typeof f)=>(v:string)=>setF(x=>({...x,[k]:v}));
 const valid=()=>CODE.test(f.service)&&Number.isFinite(Date.parse(f.from))&&Number.isFinite(Date.parse(f.to))&&Date.parse(f.to)>Date.parse(f.from)&&
  (!f.channel||CODE.test(f.channel));
 const checkSlots=async()=>{
  if(!valid()){setErr(t.invalid);return;}
  setErr("");setSlots({phase:"loading",code:"",rows:[]});
  const r=await pcall<Record<string,unknown>[]>("GET","appointments/slots",{query:{service:f.service,
   from:new Date(f.from).toISOString(),to:new Date(f.to).toISOString(),subject:c.subject||undefined}});
  setSlots(r.ok?{phase:"ready",code:"",rows:r.data}:{phase:classify(r),code:r.code,rows:[]});
 };
 const submit=async()=>{
  if(!valid()){setErr(t.invalid);return;}
  setErr("");
  await c.act("appointments",{subject:c.subject||null,serviceCode:f.service,locationRef:f.location||null,
   windowStart:new Date(f.from).toISOString(),windowEnd:new Date(f.to).toISOString(),contactChannel:f.channel||null});
 };
 return <form className={styles.panel} onSubmit={e=>{e.preventDefault();void submit();}}>
  <p role="note" className={styles.safety}>{t.confirmNote}</p>
  <Field label={t.service} value={f.service} onChange={set("service")}/>
  <Field label={t.window1} value={f.from} onChange={set("from")} type="datetime-local"/>
  <Field label={t.window2} value={f.to} onChange={set("to")} type="datetime-local"/>
  <Field label={t.location} value={f.location} onChange={set("location")} required={false}/>
  <Field label={t.channel} value={f.channel} onChange={set("channel")} required={false}/>
  {err&&<p role="alert">{err}</p>}
  <div className={styles.bar}>
   <button type="button" onClick={()=>void checkSlots()} disabled={c.busy||c.offline}>{t.slotsCheck}</button>
   <button type="submit" disabled={c.busy||c.offline}>{c.busy?t.busy:t.request}</button></div>
  {slots&&<section aria-label={t.slotsTitle}><h2>{t.slotsTitle}</h2>
   <StateView phase={slots.phase} code={slots.code} t={t} onRetry={()=>void checkSlots()}/>
   {slots.phase==="ready"&&(slots.rows.length===0?<p role="status">{t.empty}</p>:<ul>{slots.rows.map((s,i)=><li key={i}>{JSON.stringify(s)}</li>)}</ul>)}
  </section>}
 </form>;
}

/* ---------- S04 ---------- */
type Appt={id:string;status:string;serviceCode:string;startsAt:string|null;version:number;locationRef?:string|null;
 preparationRef?:string|null;cancellationPolicyRef?:string|null;declineReason?:string|null;checkinEligible?:boolean};
function S04({c}:{c:Ctx}){
 const {t,lang}=c;const list=useLoad<Appt[]>("appointments",c.subject);
 const [sel,setSel]=useState("");const [reason,setReason]=useState("");
 const detail=useLoad<Appt>("appointments/"+(sel||"none"),c.subject,{},!!sel&&UUID.test(sel));
 const reloadAll=()=>{void list.reload();void detail.reload();};
 const d=detail.data;
 return <div className={styles.grid}>
  <div className={styles.panel}><h2>{t.appointments}</h2>
   <StateView phase={list.phase} code={list.code} t={t} onRetry={()=>void list.reload()}/>
   {list.phase==="ready"&&list.data&&(list.data.length===0?<p role="status">{t.empty}</p>:
    <ul>{list.data.map(a=><li key={a.id}>{a.serviceCode} · <strong>{a.status}</strong>{" "}
     <button type="button" aria-pressed={sel===a.id} onClick={()=>setSel(a.id)}>{t.select}</button></li>)}</ul>)}
  </div>
  {sel&&<div className={styles.panel}>
   <StateView phase={detail.phase} code={detail.code} t={t} onRetry={()=>void detail.reload()}/>
   {detail.phase==="ready"&&d&&<>
    <h2>{d.serviceCode} · {d.status}</h2>
    <p>{t.starts}: {d.startsAt?new Date(d.startsAt).toLocaleString(lang):"—"}</p>
    {d.locationRef&&<p>{d.locationRef}</p>}
    {d.preparationRef&&<p>{t.prepare}: {d.preparationRef}</p>}
    {d.cancellationPolicyRef&&<p>{t.policy}: {d.cancellationPolicyRef}</p>}
    {d.declineReason&&<p>{d.declineReason.replaceAll("_"," ")}</p>}
    <button type="button" disabled={c.busy||c.offline||!d.checkinEligible} onClick={async()=>{
     if(await c.act("appointments/"+d.id+"/check-in",{expectedVersion:d.version},{subject:c.subject||undefined}))reloadAll();}}>{t.checkin}</button>
    {!d.checkinEligible&&<p role="note">{t.checkinNo}</p>}
    <Field label={t.cancelReason} value={reason} onChange={setReason} required={false}/>
    <button type="button" className={styles.danger} disabled={c.busy||c.offline||!["REQUESTED","CONFIRMED"].includes(d.status)}
     onClick={async()=>{
      if(!CODE.test(reason))return;
      if(typeof window!=="undefined"&&!window.confirm(t.confirmCancel))return;
      if(await c.act("appointments/"+d.id+"/cancel",{expectedVersion:d.version,reason},{subject:c.subject||undefined}))reloadAll();
     }}>{t.cancel}</button>
   </>}
  </div>}
 </div>;
}

/* ---------- S05 / S06 ---------- */
type Thread={id:string;teamCode:string;subjectLine:string;status:string;version:number;unread:number;lastMessageAt:string};
type ThreadDetail={id:string;subjectLine:string;status:string;messages:{id:string;senderKind:string;body:string;createdAt:string;attachmentRefs:string[]}[]};
function S05({c}:{c:Ctx}){
 const {t,lang}=c;const list=useLoad<Thread[]>("threads",c.subject);
 const [sel,setSel]=useState("");const [text,setText]=useState("");
 const detail=useLoad<ThreadDetail>("threads/"+(sel||"none"),c.subject,{},!!sel&&UUID.test(sel));
 return <div className={styles.grid}>
  <div className={styles.panel}><h2>{t.threads}</h2>
   <p role="note">{t.responseNote}</p>
   <StateView phase={list.phase} code={list.code} t={t} onRetry={()=>void list.reload()}/>
   {list.phase==="ready"&&list.data&&(list.data.length===0?<p role="status">{t.empty}</p>:
    <ul>{list.data.map(x=><li key={x.id}>{x.subjectLine} · {x.teamCode} · {x.unread} {t.unread}{" "}
     <button type="button" aria-pressed={sel===x.id} onClick={()=>setSel(x.id)}>{t.openThread}</button></li>)}</ul>)}
  </div>
  {sel&&<div className={styles.panel}>
   <StateView phase={detail.phase} code={detail.code} t={t} onRetry={()=>void detail.reload()}/>
   {detail.phase==="ready"&&detail.data&&<>
    <h2>{detail.data.subjectLine}</h2>
    <ol>{detail.data.messages.map(m=><li key={m.id}><strong>{m.senderKind}</strong> {new Date(m.createdAt).toLocaleString(lang)}<br/>{m.body}</li>)}</ol>
    <button type="button" disabled={c.busy||c.offline} onClick={async()=>{
     if(await c.act("threads/"+sel+"/read",{},{subject:c.subject||undefined})){void list.reload();void detail.reload();}}}>{t.markRead}</button>
    {detail.data.status==="OPEN"&&<form onSubmit={async e=>{e.preventDefault();
     if(!text.trim())return;
     if(await c.act("threads/"+sel+"/messages",{body:text,attachmentRefs:[]},{subject:c.subject||undefined})){setText("");void list.reload();void detail.reload();}}}>
     <p role="note" className={styles.safety}>{t.emergency}</p>
     <Field label={t.reply} value={text} onChange={setText}/>
     <button type="submit" disabled={c.busy||c.offline}>{t.send}</button></form>}
   </>}
  </div>}
 </div>;
}
function S06({c}:{c:Ctx}){
 const {t}=c;const [f,setF]=useState({team:"",subject:"",body:"",attach:""});const [err,setErr]=useState("");
 const set=(k:keyof typeof f)=>(v:string)=>setF(x=>({...x,[k]:v}));
 return <form className={styles.panel} onSubmit={async e=>{e.preventDefault();
  const refs=csv(f.attach);
  if(!CODE.test(f.team)||!f.subject.trim()||f.subject.length>120||!f.body.trim()||f.body.length>4000||refs.length>5||refs.some(r=>r.length<3)){setErr(t.invalid);return;}
  setErr("");
  if(await c.act("threads",{subject:c.subject||null,teamCode:f.team,subjectLine:f.subject,body:f.body,attachmentRefs:refs})){
   setF({team:"",subject:"",body:"",attach:""});c.go("S05");}}}>
  <p role="note" className={styles.safety}>{t.emergency}</p>
  <Field label={t.team} value={f.team} onChange={set("team")}/>
  <Field label={t.subject} value={f.subject} onChange={set("subject")}/>
  <label className={styles.field}><span>{t.body}</span>
   <textarea value={f.body} required maxLength={4000} rows={6} onChange={e=>set("body")(e.target.value)}/></label>
  <Field label={t.attachments} value={f.attach} onChange={set("attach")} required={false}/>
  {err&&<p role="alert">{err}</p>}
  <button type="submit" disabled={c.busy||c.offline}>{c.busy?t.busy:t.send}</button>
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
   <button type="button" disabled={c.busy||c.offline||inv.length<3} onClick={()=>void c.act("bills/pay",{},{invoice:inv,subject:c.subject||undefined})}>{t.startPayment}</button></>)}
 </div>;
}

/* ---------- S09 ---------- */
type Prefs={subject:string;preferences:{languageCode:string;channels:string[];privacyFlags:string[];version:number}|null};
type Corr={id:string;targetRef:string;status:string;resolutionCode:string|null};
function S09({c}:{c:Ctx}){
 const {t}=c;const p=useLoad<Prefs>("preferences",c.subject);const cl=useLoad<Corr[]>("corrections",c.subject);
 const [f,setF]=useState({lang:"",channels:"",privacy:""});const [g,setG]=useState({target:"",statement:""});const [err,setErr]=useState("");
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
    <button type="submit" disabled={c.busy||c.offline}>{c.busy?t.busy:t.save}</button></>}
  </form>
  <form className={styles.panel} onSubmit={async e=>{e.preventDefault();
   if(g.target.trim().length<3||g.statement.trim().length<3){setErr(t.invalid);return;}
   setErr("");
   if(await c.act("corrections",{subject:c.subject||null,targetRef:g.target.trim(),statementRef:g.statement.trim()})){setG({target:"",statement:""});void cl.reload();}}}>
   <h2>{t.correction}</h2><p role="note">{t.correctionNote}</p>
   <Field label={t.target} value={g.target} onChange={v=>setG(x=>({...x,target:v}))}/>
   <Field label={t.statement} value={g.statement} onChange={v=>setG(x=>({...x,statement:v}))}/>
   <button type="submit" disabled={c.busy||c.offline}>{t.submitCorrection}</button>
   <h3>{t.corrections}</h3>
   <StateView phase={cl.phase} code={cl.code} t={t} onRetry={()=>void cl.reload()}/>
   {cl.phase==="ready"&&cl.data&&(cl.data.length===0?<p role="status">{t.empty}</p>:
    <ul>{cl.data.map(x=><li key={x.id}>{x.targetRef} · <strong>{x.status}</strong></li>)}</ul>)}
  </form>
 </div>;
}

/* ---------- shell ---------- */
export function PatientPortal({initial="S01",initialLocale="en"}:{initial?:Screen;initialLocale?:Locale}){
 const [lang,setLang]=useState<Locale>(initialLocale);
 useShellLangSync(setLang);
 useEffect(()=>{
  const explicit=new URLSearchParams(window.location.search).get("lang");
  if(explicit==="en"||explicit==="fr")setLang(explicit);
 },[initialLocale]);
 const changeLocale=(next:Locale)=>{
  setLang(next);setShellLang(next);
  const u=new URL(window.location.href);
  u.searchParams.set("lang",next);
  window.history.replaceState(null,"",u.pathname+u.search+u.hash);
  window.dispatchEvent(new Event("synqoria:navigation-change"));
 };
 const t=pdict[lang];
 const [screen,setScreen]=useState<Screen>(initial);
 useEffect(()=>{setScreen(initial);},[initial]);
 // Only a non-sensitive task ID is encoded in the URL. Patient/proxy scope is never a URL value.
 useEffect(()=>{
  const sync=()=>{
   const id=new URLSearchParams(window.location.search).get("screen");
   const part=id?.startsWith("M18-")?id.slice(4):"S01";
   setScreen(SCREENS.includes(part as Screen)?part as Screen:"S01");
  };
  window.addEventListener("popstate",sync);
  return()=>window.removeEventListener("popstate",sync);
 },[]);
 const navigate=useCallback((next:Screen)=>{
  setScreen(next);
  const u=new URL(window.location.href);
  u.searchParams.set("screen","M18-"+next);
  window.history.pushState(null,"",u.pathname+u.search+u.hash);
  window.dispatchEvent(new Event("synqoria:navigation-change"));
 },[]);
 const [draft,setDraft]=useState("");const [subject,setSubject]=useState("");
 const [busy,setBusy]=useState(false);const [message,setMessage]=useState<ReactNode>("");
 const [offline,setOffline]=useState(false);
 const [epoch,setEpoch]=useState(0);
 useEffect(()=>{
  const sync=()=>setOffline(typeof navigator!=="undefined"&&navigator.onLine===false);
  sync();window.addEventListener("online",sync);window.addEventListener("offline",sync);
  return ()=>{window.removeEventListener("online",sync);window.removeEventListener("offline",sync);};
 },[]);
 const act=useCallback(async(route:string,body:object,query?:Record<string,string|undefined>)=>{
  if(busy)return false;
  setBusy(true);setMessage("");
  try{
   const r=await pcall<{status?:string}>("POST",route,{body,query});
   if(!r.ok){const f:Failure=r;setMessage(t.failure+f.code.replaceAll("_"," "));return false;}
   setMessage(t.ok);setEpoch(e=>e+1);return true;
  }finally{setBusy(false);}
 },[busy,t]);
 const applySubject=()=>{
  const v=draft.trim();
  if(v&&!UUID.test(v)){setMessage(t.invalid);return;}
  setSubject(v);setMessage("");
 };
 const c:Ctx={t,lang,subject,busy,offline,act,go:navigate};
 const body=screen==="S01"?<S01 c={c}/>:screen==="S02"?<S02 c={c}/>:screen==="S03"?<S03 c={c}/>:
  screen==="S04"?<S04 c={c}/>:screen==="S05"?<S05 c={c}/>:screen==="S06"?<S06 c={c}/>:
  screen==="S08"?<S08 c={c}/>:<S09 c={c}/>;
 return <section className={styles.workbench} aria-label={t.title} lang={lang}>
  <div className={styles.header}>
   <div><p className={styles.eyebrow}>SYNQORIA / M18 / {screen}</p><h1>{t.title}: {t.nav[screen]}</h1></div>
   <label className={styles.lang}>{t.language}
    <select value={lang} onChange={e=>changeLocale(e.target.value as Locale)}>
     <option value="en">English</option><option value="fr">Français</option></select></label>
  </div>
  <nav aria-label={t.title}><ul className={styles.nav}>{SCREENS.map(s=><li key={s}>
   <button type="button" aria-current={s===screen?"page":undefined} onClick={()=>navigate(s)}>{t.nav[s]}</button></li>)}</ul></nav>
  <form className={styles.bar} onSubmit={e=>{e.preventDefault();applySubject();}}>
   <Field label={t.actingLabel} value={draft} onChange={setDraft} required={false}/>
   <button type="submit">{t.apply}</button>
  </form>
  <p role="status" className={subject?styles.safety:undefined}>{t.actingFor}: <strong>{subject||t.myself}</strong>{subject?" — "+t.actingBanner:""}</p>
  {offline&&<p role="alert">{t.offline}</p>}
  {message&&<p role="status" aria-live="polite">{message}</p>}
  <div key={screen+subject+epoch+lang}>{body}</div>
 </section>;
}
