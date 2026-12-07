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
import {Badge,ConfirmDialog,FacilityDateTimeInput,StructuredInspector,isoToFacilityInput} from "../dashboards/kit";
import {Field,FormActions,FormSection,RequiredNote} from "../dashboards/kit/Form";
import {humanize,statusWord,toCode} from "../../lib/m18/words";
import {ArrowRight,Ban,CalendarClock,CalendarDays,Check,CheckCheck,ChevronDown,CreditCard,Eye,FileText,Home as HomeIcon,MailOpen,MessagesSquare,Printer,RefreshCw,Save,Search,Send,Settings,UserCheck,Wallet} from "lucide-react";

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

type RescheduleDraft={serviceCode:string;locationRef:string;startsAt:string|null};
type ProxySubject={patientId:string;displayName:string;relationship?:string};
type Ctx={t:T;lang:Locale;zone:string|null;subject:string;busy:boolean;offline:boolean;reschedule:RescheduleDraft|null;setReschedule:(v:RescheduleDraft|null)=>void;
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
type Home={subject:string|null;proxySubjects?:ProxySubject[];sections:Record<string,{allowed:boolean;count?:number;reason?:string}>};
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
type RecordItem={releaseId:string;resourceRef:string;releasedAt:string;category?:string;title?:string;summary?:string};
type RecordView={items:RecordItem[]};
type OpenedRecord={resourceRef:string;releasedAt?:string;category?:string;summary?:string;details?:Record<string,unknown>};
function S02({c}:{c:Ctx}){
 const {t,lang}=c;const r=useLoad<RecordView>("record",c.subject);
 const [opened,setOpened]=useState<OpenedRecord|null>(null);const [msg,setMsg]=useState("");
 const open=async(item:RecordItem)=>{
  setMsg("");
  const x=await pcall<Record<string,unknown>>("GET","record/open",{query:{resource:item.resourceRef,subject:c.subject||undefined}});
  if(x.ok){
   const payload=x.data&&typeof x.data==="object"?x.data:{};
   setOpened({
    resourceRef:item.resourceRef,
    releasedAt:item.releasedAt,
    category:typeof payload.category==="string"?payload.category:item.category,
    summary:typeof payload.summary==="string"?payload.summary:typeof payload.text==="string"?payload.text:item.summary,
    details:payload,
   });
  }else{if([401,403,404].includes(x.status))c.scopeLost(x.status);setMsg(t.failure+x.code.replaceAll("_"," "));}
 };
 const catLabel=(cat:string|undefined)=>{
  if(cat==="LAB_RESULT")return lang==="fr"?"Résultat labo":"Lab result";
  if(cat==="PRESCRIPTION")return lang==="fr"?"Ordonnance":"Prescription";
  if(cat==="VISIT_SUMMARY")return lang==="fr"?"Compte rendu":"Visit summary";
  return cat?humanize(cat):lang==="fr"?"Document":"Document";
 };
 const catTone=(cat:string|undefined)=>cat==="LAB_RESULT"?"info":cat==="PRESCRIPTION"?"warning":"good";
 return <div className={styles.panel}>
  <p role="note" className={styles.safety}>{t.limits}</p>
  <StateView phase={r.phase} code={r.code} t={t} onRetry={()=>void r.reload()}/>
  {r.phase==="ready"&&r.data&&(r.data.items.length===0?<p role="status">{t.empty}</p>:
   <div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th scope="col">{lang==="fr"?"Document libéré":"Released document"}</th><th scope="col">{t.provenance}</th><th scope="col">{lang==="fr"?"Action":"Action"}</th></tr></thead>
    <tbody>{r.data.items.map(i=><tr key={i.releaseId}>
     <td><div style={{display:"flex",alignItems:"center",gap:"8px",flexWrap:"wrap"}}><strong>{i.title||humanize(i.resourceRef)}</strong><Badge tone={catTone(i.category)}>{catLabel(i.category)}</Badge></div><div className={styles.hint}>{i.resourceRef}</div></td>
     <td>{portalTime(i.releasedAt,lang,c.zone)}</td>
     <td><button type="button" onClick={()=>void open(i)}><Eye aria-hidden="true"/>{t.open}</button></td>
    </tr>)}</tbody>
   </table></div>)}
  {opened&&<section aria-label={lang==="fr"?"Aperçu du document clinique":"Clinical record summary viewer"} style={{marginTop:"18px",padding:"16px",border:"1px solid var(--border,#d8d3c9)",borderRadius:"10px",background:"var(--subtle,#f7f5f0)"}}>
   <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:"12px",flexWrap:"wrap",marginBottom:"10px"}}>
    <div>
     <div style={{display:"flex",alignItems:"center",gap:"8px",flexWrap:"wrap"}}><h3 style={{margin:0,color:"var(--navy,#073656)"}}>{humanize(opened.resourceRef)}</h3><Badge tone={catTone(opened.category)}>{catLabel(opened.category)}</Badge></div>
     <p className={styles.hint} style={{margin:"4px 0 0"}}>{t.provenance}: {opened.releasedAt?portalTime(opened.releasedAt,lang,c.zone):"—"}</p>
    </div>
    <div className={styles.subjectActions}>
     <button type="button" className={actions.secondary} onClick={()=>window.print()}><Printer size={16} aria-hidden="true"/>{lang==="fr"?"Imprimer":"Print summary"}</button>
     <button type="button" className={actions.secondary} onClick={()=>setOpened(null)}>{lang==="fr"?"Fermer":"Close"}</button>
    </div>
   </div>
   {opened.summary?<p style={{whiteSpace:"pre-wrap",margin:"8px 0"}}>{opened.summary}</p>:
    <p className={styles.hint} role="status">{lang==="fr"?"Reçu de mise à disposition vérifié. Les métadonnées libérées par l'établissement apparaissent ci-dessous.":"Verified clinical release receipt. Released record metadata from the hospital is displayed below."}</p>}
   <StructuredInspector data={opened.details??{resourceRef:opened.resourceRef,releasedAt:opened.releasedAt}} lang={lang} title={lang==="fr"?"Métadonnées du document":"Released record details"}/>
  </section>}
  {msg&&<p role="alert">{msg}</p>}
 </div>;
}

const SLOT_TEXT={
 en:{start:"Starts",end:"Ends",select:"Select this slot",selected:"Selected",empty:"No slots were returned for this search.",unsupported:"The scheduling service returned slot details in an unsupported format."},
 fr:{start:"Début",end:"Fin",select:"Choisir ce créneau",selected:"Sélectionné",empty:"Aucun créneau n’a été renvoyé pour cette recherche.",unsupported:"Le service de planification a renvoyé des créneaux dans un format non pris en charge."}
};
function slotTime(value:unknown):Date|null{
 if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value))return null;
 const parts=value.slice(0,19).split(/[-T:]/).map(Number),civil=new Date(Date.UTC(parts[0],parts[1]-1,parts[2],parts[3],parts[4],parts[5]));
 if(civil.getUTCFullYear()!==parts[0]||civil.getUTCMonth()!==parts[1]-1||civil.getUTCDate()!==parts[2]||civil.getUTCHours()!==parts[3]||civil.getUTCMinutes()!==parts[4]||civil.getUTCSeconds()!==parts[5])return null;
 const date=new Date(value);return Number.isFinite(date.getTime())?date:null;
}
/** M18 has an untyped, fail-closed slot port. Display only the existing M02 time fields; allow selecting a returned slot to fill the requested window. */
function SlotResults({rows,lang,zone,selectedStart,onSelect}:{rows:unknown;lang:Locale;zone:string|null;selectedStart?:string;onSelect?:(startIso:string,endIso:string)=>void}){
 const labels=SLOT_TEXT[lang];if(!Array.isArray(rows))return <p role="status">{labels.unsupported}</p>;
 if(!rows.length)return <p role="status">{labels.empty}</p>;
 const format=(date:Date)=>portalTime(date,lang,zone);
 const displayZone=zone??"UTC";
 return <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(240px,1fr))",gap:"10px",marginTop:"12px"}}>{rows.map((row,index)=>{
  if(!row||typeof row!=="object"||Array.isArray(row))return <div key={index} className={styles.panel}><p role="status">{labels.unsupported}</p></div>;
  const r=row as Record<string,unknown>;
  const start=r.startsAt??r.starts_at,end=r.endsAt??r.ends_at,from=slotTime(start),until=slotTime(end);
  if(!from||!until||until<=from||r.resourceId!==undefined&&(typeof r.resourceId!=="string"||!UUID.test(r.resourceId)))return <div key={index} className={styles.panel}><p role="status">{labels.unsupported}</p></div>;
  const startStr=String(start),endStr=String(end);
  const isSelected=selectedStart===startStr;
  return <div key={index} style={{border:isSelected?"2px solid var(--navy,#073656)":"1px solid var(--border,#d8d3c9)",borderRadius:"10px",padding:"12px 14px",background:isSelected?"var(--selected-bg,#e7f0f7)":"var(--surface,#fff)",display:"grid",gap:"8px"}}>
   <dl style={{margin:0,display:"grid",gap:"4px",fontSize:"14px"}}>
    <div><dt style={{color:"var(--muted)",fontSize:"12px"}}>{labels.start} ({displayZone})</dt><dd style={{margin:0,fontWeight:650}}><time dateTime={startStr}>{format(from)}</time></dd></div>
    <div><dt style={{color:"var(--muted)",fontSize:"12px"}}>{labels.end} ({displayZone})</dt><dd style={{margin:0}}><time dateTime={endStr}>{format(until)}</time></dd></div>
   </dl>
   {onSelect&&<button type="button" className={isSelected?undefined:actions.secondary} aria-pressed={isSelected} onClick={()=>onSelect(startStr,endStr)}>
    <Check size={16} aria-hidden="true"/>{isSelected?labels.selected:labels.select}
   </button>}
  </div>;
 })}</div>;
}

/* ---------- S03 ---------- */
function S03({c}:{c:Ctx}){
 const {t,lang}=c;
 const [f,setF]=useState(()=>({service:c.reschedule?.serviceCode??"",from:"",to:"",location:c.reschedule?.locationRef??"",channel:""}));
 const [selectedSlotIso,setSelectedSlotIso]=useState("");
 const [slots,setSlots]=useState<{phase:Phase;code:string;rows:unknown}|null>(null);
 const [errors,setErrors]=useState<Errors>({});
 const services=useLoad<string[]>("appointments/services",c.subject);
 const saved=usePortalDraft(c,Object.values(f).some(Boolean));
 useEffect(()=>{
  if(!c.reschedule)return;
  setF(x=>({...x,service:c.reschedule?.serviceCode??x.service,location:c.reschedule?.locationRef??x.location}));
 },[c.reschedule]);
 const set=(k:keyof typeof f)=>(v:string)=>setF(x=>({...x,[k]:v}));
 // The window is typed in the hospital's time (facility zone), not the device's.
 const at=(v:string)=>wallToInstant(v,c.zone);
 const applyPreset=(daysOffset:number,spanDays:number)=>{
  const start=new Date(Date.now()+daysOffset*86_400_000);
  start.setHours(8,0,0,0);
  const end=new Date(start.getTime()+spanDays*86_400_000);
  end.setHours(17,0,0,0);
  setF(x=>({...x,from:isoToFacilityInput(start.toISOString()),to:isoToFacilityInput(end.toISOString())}));
  setSelectedSlotIso("");
  setErrors({});
 };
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
   windowStart:at(f.from)!.toISOString(),windowEnd:at(f.to)!.toISOString(),contactChannel:f.channel.trim()?toCode(f.channel):null})){saved();c.setReschedule(null);setF({service:"",from:"",to:"",location:"",channel:""});setSelectedSlotIso("");setSlots(null);}
 };
 return <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
  {c.reschedule&&<div role="status" className={styles.notice} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:"12px",flexWrap:"wrap"}}>
   <span>{lang==="fr"?"Reprogrammation":"Rescheduling"}: <strong>{humanize(c.reschedule.serviceCode)}</strong>{c.reschedule.startsAt?" · "+portalTime(c.reschedule.startsAt,lang,c.zone):""}</span>
   <button type="button" className={actions.secondary} onClick={()=>c.setReschedule(null)}>{lang==="fr"?"Effacer":"Clear"}</button>
  </div>}
  <p role="note" className={styles.safety}>{t.confirmNote}</p>
  <RequiredNote lang={lang}/>
  <FormSection legend={t.visit} columns={2} note={c.zone?t.zoneNote.replace("{zone}",c.zone):t.zoneUnset}>
   <CodeSelect c={c} label={t.service} options={services} value={f.service} onChange={set("service")} error={errors.service} empty={t.noServices}/>
   <div className="field-wide" style={{display:"flex",flexWrap:"wrap",gap:"8px",alignItems:"center"}}>
    <span className={styles.hint}>{lang==="fr"?"Plages rapides :":"Quick window presets:"}</span>
    <button type="button" className={actions.secondary} onClick={()=>applyPreset(1,0)}>{lang==="fr"?"Demain":"Tomorrow"}</button>
    <button type="button" className={actions.secondary} onClick={()=>applyPreset(1,7)}>{lang==="fr"?"7 prochains jours":"Next 7 days"}</button>
    <button type="button" className={actions.secondary} onClick={()=>applyPreset(1,30)}>{lang==="fr"?"30 prochains jours":"Next 30 days"}</button>
   </div>
   <Field label={t.window1} lang={lang} error={errors.from}><FacilityDateTimeInput required lang={lang} timeZone={c.zone??undefined} value={f.from} onChange={v=>{setSelectedSlotIso("");set("from")(v);}}/></Field>
   <Field label={t.window2} lang={lang} error={errors.to}><FacilityDateTimeInput required lang={lang} timeZone={c.zone??undefined} value={f.to} onChange={v=>{setSelectedSlotIso("");set("to")(v);}}/></Field>
  </FormSection>
  <FormSection legend={t.contact} columns={2}>
   <Field label={t.location} lang={lang} hint={t.locationHint} error={errors.location}><input value={f.location} maxLength={160} autoComplete="off" onChange={e=>set("location")(e.target.value)}/></Field>
   <Field label={t.channel} lang={lang} hint={t.channelHint} error={errors.channel}><input value={f.channel} maxLength={64} autoComplete="off" onChange={e=>set("channel")(e.target.value)}/></Field>
  </FormSection>
  <FormActions primary={c.busy?t.busy:t.request} icon={<Send aria-hidden="true"/>} busy={c.busy} disabled={c.offline}
   secondary={<button type="button" className={actions.secondary} onClick={()=>void checkSlots()} disabled={c.busy||c.offline}><Search aria-hidden="true"/>{t.slotsCheck}</button>}/>
  {slots&&<section aria-label={t.slotsTitle}><h2>{t.slotsTitle}</h2>
   <StateView phase={slots.phase} code={slots.code} t={t} onRetry={()=>void checkSlots()}/>
   {slots.phase==="ready"&&<SlotResults rows={slots.rows} lang={lang} zone={c.zone} selectedStart={selectedSlotIso} onSelect={(s,e)=>{
    setSelectedSlotIso(s);
    setF(prev=>({...prev,from:isoToFacilityInput(s),to:isoToFacilityInput(e)}));
    setErrors({});
   }}/>}
  </section>}
 </form>;
}

/* ---------- S04 ---------- */
type Appt={id:string;status:string;serviceCode:string;startsAt:string|null;windowStart?:string|null;windowEnd?:string|null;version:number;locationRef?:string|null;
 preparationRef?:string|null;cancellationPolicyRef?:string|null;declineReason?:string|null;checkinEligible?:boolean};
function S04({c}:{c:Ctx}){
 const {t,lang}=c;const list=useLoad<Appt[]>("appointments",c.subject);
 const [sel,setSel]=useState("");const [reason,setReason]=useState("");const [reasonError,setReasonError]=useState("");usePortalDraft(c,!!reason);
 const [apptQuery,setApptQuery]=useState("");const [apptStatus,setApptStatus]=useState("ALL");
 const [pendingCancel,setPendingCancel]=useState<{id:string;version:number;code:string}|null>(null);
 const detail=useLoad<Appt>("appointments/"+(sel||"none"),c.subject,{},!!sel&&UUID.test(sel));
 const reloadAll=()=>{void list.reload();void detail.reload();};
 const d=detail.data;
 const when=(a:Appt)=>a.startsAt?t.starts+" "+portalTime(a.startsAt,lang,c.zone):a.windowStart?t.window1+" "+portalTime(a.windowStart,lang,c.zone):"";
 const filteredAppts=(list.data??[]).filter(a=>{
  if(apptStatus!=="ALL"&&a.status!==apptStatus)return false;
  const q=apptQuery.trim().toLowerCase();
  if(!q)return true;
  return humanize(a.serviceCode).toLowerCase().includes(q)||a.serviceCode.toLowerCase().includes(q)||(a.locationRef||"").toLowerCase().includes(q)||statusWord(a.status,lang).toLowerCase().includes(q);
 });
 return <div className={styles.grid}>
  <div className={styles.panel}><h2>{t.appointments}</h2>
   <StateView phase={list.phase} code={list.code} t={t} onRetry={()=>void list.reload()}/>
   {list.phase==="ready"&&list.data&&(list.data.length===0?<p role="status">{t.empty}</p>:<>
    <div className={styles.bar}>
     <Field label={lang==="fr"?"Filtrer les rendez-vous":"Filter appointments"} lang={lang}>
      <input type="search" value={apptQuery} placeholder={lang==="fr"?"Service, lieu…":"Service, location…"} onChange={e=>setApptQuery(e.target.value)}/>
     </Field>
     <Field label={lang==="fr"?"Statut":"Status"} lang={lang}>
      <select value={apptStatus} onChange={e=>setApptStatus(e.target.value)}>
       <option value="ALL">{lang==="fr"?"Tous":"All"} ({list.data.length})</option>
       <option value="REQUESTED">{statusWord("REQUESTED",lang)}</option>
       <option value="CONFIRMED">{statusWord("CONFIRMED",lang)}</option>
       <option value="CHECKED_IN">{statusWord("CHECKED_IN",lang)}</option>
       <option value="COMPLETED">{statusWord("COMPLETED",lang)}</option>
       <option value="CANCELLED">{statusWord("CANCELLED",lang)}</option>
      </select>
     </Field>
    </div>
    {filteredAppts.length===0?<p role="status">{lang==="fr"?"Aucun rendez-vous ne correspond aux filtres.":"No appointments match your filters."}</p>:
    <ul>{filteredAppts.map(a=><li key={a.id}>{humanize(a.serviceCode)} · <strong>{statusWord(a.status,lang)}</strong>{when(a)?" · "+when(a):""}{" "}
     <button type="button" aria-pressed={sel===a.id} onClick={()=>{if(a.id!==sel)c.guardLeave(()=>{setReason("");setReasonError("");setSel(a.id);});}}><Eye aria-hidden="true"/>{t.select}</button></li>)}</ul>}
   </>)}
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
     <button type="button" className={actions.secondary} disabled={c.busy||c.offline} onClick={()=>{c.setReschedule({serviceCode:d.serviceCode,locationRef:d.locationRef??"",startsAt:d.startsAt});c.go("S03");}}><CalendarDays aria-hidden="true"/>{lang==="fr"?"Reprogrammer":"Reschedule"}</button>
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
 const [threadQuery,setThreadQuery]=useState("");const [unreadOnly,setUnreadOnly]=useState(false);
 const detail=useLoad<ThreadDetail>("threads/"+(sel||"none"),c.subject,{},!!sel&&UUID.test(sel));
 const filteredThreads=(list.data??[]).filter(x=>{
  if(unreadOnly&&!(x.unread>0))return false;
  const q=threadQuery.trim().toLowerCase();
  if(!q)return true;
  return x.subjectLine.toLowerCase().includes(q)||humanize(x.teamCode).toLowerCase().includes(q)||x.teamCode.toLowerCase().includes(q);
 });
 return <div className={styles.grid}>
  <div className={styles.panel}><h2>{t.threads}</h2>
   <p role="note">{t.responseNote}</p>
   <StateView phase={list.phase} code={list.code} t={t} onRetry={()=>void list.reload()}/>
   {list.phase==="ready"&&list.data&&(list.data.length===0?<p role="status">{t.empty}</p>:<>
    <div className={styles.bar}>
     <Field label={lang==="fr"?"Rechercher un fil":"Search threads"} lang={lang}>
      <input type="search" value={threadQuery} placeholder={lang==="fr"?"Sujet ou équipe…":"Subject or care team…"} onChange={e=>setThreadQuery(e.target.value)}/>
     </Field>
     <label className={styles.prefOption}>
      <input type="checkbox" checked={unreadOnly} onChange={e=>setUnreadOnly(e.target.checked)}/>
      <span>{lang==="fr"?"Non lus seulement":"Unread only"}</span>
     </label>
    </div>
    {filteredThreads.length===0?<p role="status">{lang==="fr"?"Aucun fil ne correspond aux filtres.":"No message threads match your filters."}</p>:
    <ul>{filteredThreads.map(x=><li key={x.id}>{x.subjectLine} · {humanize(x.teamCode)} · {x.unread} {t.unread}{" "}
     <button type="button" aria-pressed={sel===x.id} onClick={()=>{if(x.id!==sel)c.guardLeave(()=>{setText("");setSel(x.id);});}}><MailOpen aria-hidden="true"/>{t.openThread}</button></li>)}</ul>}
   </>)}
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
type Bills={invoices?:{ref:string;description?:string;amount?:string;payerShare?:string;patientShare?:string;currency?:string;status?:string;issuedAt?:string}[]};
function S08({c}:{c:Ctx}){
 const {t,lang}=c;const b=useLoad<Bills>("bills",c.subject);const [inv,setInv]=useState("");const [paidRef,setPaidRef]=useState("");
 const describe=(i:NonNullable<Bills["invoices"]>[number])=>[i.description||i.ref,[i.amount,i.currency].filter(Boolean).join(" "),i.status?statusWord(i.status,lang):""].filter(Boolean).join(" · ");
 return <div className={styles.panel}>
  <p role="note" className={styles.safety}>{t.billsNote}</p>
  <StateView phase={b.phase} code={b.code} t={t} onRetry={()=>void b.reload()}/>
  {b.phase==="ready"&&b.data&&((b.data.invoices||[]).length===0?<p role="status">{t.empty}</p>:<>
   <div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th scope="col">{lang==="fr"?"Facture":"Invoice"}</th><th scope="col">{lang==="fr"?"Montant":"Amount"}</th><th scope="col">{t.status}</th></tr></thead>
    <tbody>{(b.data.invoices||[]).map(i=><tr key={i.ref}>
     <td><strong>{i.description||i.ref}</strong>{i.description&&<div className={styles.hint}>{i.ref}</div>}</td>
     <td>{[i.amount,i.currency].filter(Boolean).join(" ")}{i.patientShare?` (${lang==="fr"?"part patient":"patient"}: ${i.patientShare} ${i.currency??""})`:""}</td>
     <td><Badge tone={i.status==="PAID"?"good":"warning"}>{i.status?statusWord(i.status,lang):"—"}</Badge></td>
    </tr>)}</tbody>
   </table></div>
   <Field label={t.invoice} lang={lang}><select value={inv} onChange={e=>setInv(e.target.value)}><option value="">{t.choose}</option>
    {(b.data.invoices||[]).filter(i=>i.status!=="PAID").map(i=><option key={i.ref} value={i.ref}>{describe(i)}</option>)}</select></Field>
   <div className={styles.subjectActions}>
    <button type="button" disabled={c.busy||c.offline||inv.length<3} onClick={async()=>{
     if(await c.act("bills/pay",{},{invoice:inv,subject:c.subject||undefined})){setPaidRef(inv);setInv("");void b.reload();}}}><CreditCard aria-hidden="true"/>{t.startPayment}</button>
    {paidRef&&<button type="button" className={actions.secondary} onClick={()=>window.print()}><Printer aria-hidden="true"/>{lang==="fr"?"Imprimer le reçu":"Print receipt"}</button>}
   </div>
   {paidRef&&<p role="status" className={styles.hint}>{lang==="fr"?`Paiement initié pour ${paidRef}. Vous pouvez imprimer votre justificatif.`:`Payment recorded for ${paidRef}. You can print your payment receipt.`}</p>}
  </>)}
 </div>;
}

/* ---------- S09 ---------- */
type Prefs={subject:string;preferences:{languageCode:string;channels:string[];privacyFlags:string[];version:number}|null};
type Corr={id:string;targetRef:string;status:string;resolutionCode:string|null};
const CHANNEL_OPTIONS=[
 {code:"PORTAL_INBOX",en:"Secure portal inbox",fr:"Messagerie sécurisée du portail"},
 {code:"SMS",en:"SMS text alerts",fr:"Alertes SMS"},
 {code:"EMAIL",en:"Email reminders",fr:"Rappels par e-mail"},
 {code:"VOICE_CALL",en:"Automated voice reminder",fr:"Rappel vocal automatisé"},
];
const PRIVACY_OPTIONS=[
 {code:"HIDE_SENSITIVE_PREVIEW",en:"Hide clinical details in notification previews",fr:"Masquer les détails cliniques dans les aperçus"},
 {code:"MASK_NOTIFICATION_DETAILS",en:"Mask clinic name in SMS / email alerts",fr:"Masquer le nom du service dans les SMS / e-mails"},
 {code:"REQUIRE_PROXY_ALERT",en:"Notify me whenever a proxy opens my record",fr:"M'avertir lorsqu'un mandataire consulte mon dossier"},
 {code:"SHARE_CARE_SUMMARY",en:"Allow care team summary sharing across referrals",fr:"Autoriser le partage du résumé lors des orientations"},
];
function S09({c}:{c:Ctx}){
 const {t,lang}=c;const p=useLoad<Prefs>("preferences",c.subject);const cl=useLoad<Corr[]>("corrections",c.subject);
 const [prefLang,setPrefLang]=useState("");
 const [channels,setChannels]=useState<string[]>([]);
 const [privacyFlags,setPrivacyFlags]=useState<string[]>([]);
 const [g,setG]=useState({target:"",statement:""});const [errors,setErrors]=useState<Errors>({});
 const baseline=p.data?.preferences;
 const sameList=(a:string[],b:string[])=>a.length===b.length&&a.every((v,i)=>v===b[i]);
 const preferenceDirty=!!p.data&&(prefLang!==(baseline?.languageCode??"")||!sameList(channels,baseline?.channels??[])||!sameList(privacyFlags,baseline?.privacyFlags??[]));
 usePortalDraft(c,preferenceDirty||!!(g.target||g.statement));
 useEffect(()=>{
  const x=p.data?.preferences;
  if(x){setPrefLang(x.languageCode);setChannels(x.channels);setPrivacyFlags(x.privacyFlags);}
 },[p.data]);
 const toggleItem=(list:string[],setter:(next:string[])=>void,item:string,on:boolean)=>{
  setter(on?(list.includes(item)?list:[...list,item]):list.filter(x=>x!==item));
 };
 // A stored language outside the two portal languages stays selectable, so saving never changes it silently.
 const stored=baseline?.languageCode;
 const extraChannels=channels.filter(ch=>!CHANNEL_OPTIONS.some(o=>o.code===ch));
 const extraPrivacy=privacyFlags.filter(pf=>!PRIVACY_OPTIONS.some(o=>o.code===pf));
 return <div className={styles.grid}>
  <div>
   <StateView phase={p.phase} code={p.code} t={t} onRetry={()=>void p.reload()}/>
   {p.phase==="ready"&&<form className="form-stack" noValidate onSubmit={async e=>{e.preventDefault();
    const bad:Errors={};
    if(!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(prefLang))bad.lang=t.needChoice;
    if(channels.length>16||!channels.every(x=>CODE.test(x)))bad.channels=t.needWords;
    if(privacyFlags.length>16||!privacyFlags.every(x=>CODE.test(x)))bad.privacy=t.needWords;
    setErrors(bad);if(Object.keys(bad).length)return;
    if(await c.act("preferences",{subject:c.subject||null,expectedVersion:p.data?.preferences?.version||0,languageCode:prefLang,channels,privacyFlags}))void p.reload();}}>
    <FormSection legend={t.preferences}>
     <Field label={t.lang} lang={lang} required error={errors.lang}><select value={prefLang} onChange={e=>setPrefLang(e.target.value)}>
      <option value="">{t.choose}</option><option value="en">English</option><option value="fr">Français</option>
      {stored&&stored!=="en"&&stored!=="fr"&&<option value={stored}>{stored}</option>}</select></Field>
     <fieldset className={styles.prefFieldset}>
      <legend className={styles.prefLegend}>{t.channels}</legend>
      {[...CHANNEL_OPTIONS,...extraChannels.map(code=>({code,en:humanize(code),fr:humanize(code)}))].map(opt=>(
       <label key={opt.code} className={styles.prefOption}>
        <input type="checkbox" checked={channels.includes(opt.code)} onChange={e=>toggleItem(channels,setChannels,opt.code,e.target.checked)}/>
        <span>{opt[lang]}</span>
       </label>
      ))}
      {errors.channels&&<p role="alert" className={styles.prefError}>{errors.channels}</p>}
     </fieldset>
     <fieldset className={styles.prefFieldset}>
      <legend className={styles.prefLegend}>{t.privacy}</legend>
      {[...PRIVACY_OPTIONS,...extraPrivacy.map(code=>({code,en:humanize(code),fr:humanize(code)}))].map(opt=>(
       <label key={opt.code} className={styles.prefOption}>
        <input type="checkbox" checked={privacyFlags.includes(opt.code)} onChange={e=>toggleItem(privacyFlags,setPrivacyFlags,opt.code,e.target.checked)}/>
        <span>{opt[lang]}</span>
       </label>
      ))}
      {errors.privacy&&<p role="alert" className={styles.prefError}>{errors.privacy}</p>}
     </fieldset>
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
 const [reschedule,setReschedule]=useState<RescheduleDraft|null>(null);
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
 const proxyHome=useLoad<Home>("home","");
 const proxyList=Array.isArray(proxyHome.data?.proxySubjects)?proxyHome.data.proxySubjects:[];
 const activeProxy=proxyList.find(p=>p.patientId.toLowerCase()===subject.toLowerCase());
 const c:Ctx={t,lang,zone,subject,busy,offline,reschedule,setReschedule,act,go:navigate,guardLeave,registerDraft,scopeLost:scopeFailure};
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
    <p role="status" className={subject?styles.safety:undefined}><UserCheck aria-hidden="true"/> {t.actingFor}: <strong>{subject?(activeProxy?activeProxy.displayName:`${lang==="fr"?"Dossier représenté":"Represented patient"} (${subject.slice(0,8)}…)`):t.myself}</strong>{subject?" — "+t.actingBanner:""}</p>
    <div className={styles.subjectActions}>
     <button type="button" className={subject?actions.secondary:undefined} aria-pressed={!subject} disabled={busy} onClick={()=>applySubject("")}>{t.myself}</button>
     {proxyList.map(p=><button key={p.patientId} type="button" className={subject.toLowerCase()===p.patientId.toLowerCase()?undefined:actions.secondary} aria-pressed={subject.toLowerCase()===p.patientId.toLowerCase()} disabled={busy} onClick={()=>applySubject(p.patientId)}>{p.displayName}{p.relationship?" · "+p.relationship:""}</button>)}
    </div>
   </div>
   <details className={styles.proxyDetails} open={Boolean(subject)}>
    <summary className={styles.proxySummary}><ChevronDown aria-hidden="true"/>{lang==="fr"?"Changer de dossier représenté (procuration)":"Switch represented patient (proxy access)"}</summary>
    <fieldset disabled={busy} className={styles.proxyFieldset}><Field label={t.actingLabel} lang={lang}><input value={draft} placeholder={lang==="fr"?"Identifiant de procuration autorisé":"Authorized proxy patient reference"} spellCheck={false} autoComplete="off" onChange={e=>setDraft(e.target.value)}/></Field>
    <button type="submit" disabled={busy} aria-busy={busy||undefined}><Check aria-hidden="true"/>{t.apply}</button></fieldset>
    <p className={styles.hint}>{t.subjectHint}</p>
   </details>
  </form>
  {offline&&<p role="alert">{t.offline}</p>}
  {message&&<p role={message===t.ok?"status":"alert"} aria-live="polite">{message}</p>}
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
