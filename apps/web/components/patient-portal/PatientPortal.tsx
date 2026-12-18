"use client";
import {uuidV4} from "../../lib/uuid";
import {screenPath,patientTabForHref} from "../../lib/app-shell/workforce-routes.mjs";

import {usePortalLocale} from "./use-portal-locale";
import {setShellLang} from "../../lib/app-shell/lang-sync";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {createContext,useContext,useCallback,useEffect,useRef,useState,type ReactNode} from "react";
import {pcall,classify,losesScope,UUID,CODE,type Failure} from "../../lib/patient-portal/patient-client";
import {pdict,type Locale} from "../../lib/patient-portal/patient-i18n";
import {portalTime,portalZone,wallToInstant} from "../../lib/patient-portal/portal-time.mjs";
import styles from "./patient-portal.module.css";
import {QueueCallBanner} from "./QueueCallBanner";
import {Dw20} from "../drawn/Dw20";
import {DetailPanel} from "../ui/DetailPanel";
import {Badge,CheckField,ConfirmDialog,InFrontDialog,WithInFrontConfirm,FacilityDateTimeInput,Field,FormActions,FormError,FormSection,RequiredNote,StateMessage,StructuredInspector,TabList,TabPanel,isoToFacilityInput,type StateKind} from "../dashboards/kit";
import {humanize,portalMoney,statusWord,toCode,type CurrencyName} from "../../lib/patient-portal/words";
import {serverMessage} from "../../lib/clinical/server-message";
import {ArrowRight,Ban,FilePenLine,Receipt,CalendarClock,CalendarDays,CalendarPlus,Check,CheckCheck,CreditCard,Eye,FileText,Home as HomeIcon,LogOut,MailOpen,Menu,MessagesSquare,Printer,Save,Search,Send,Settings,UserCheck,Users,Wallet,X} from "lucide-react";

type T=(typeof pdict)[Locale];
type Phase="loading"|"ready"|"signin"|"forbidden"|"unavailable"|"external"|"error";
export type Screen="S01"|"S02"|"S03"|"S04"|"S05"|"S06"|"S08"|"S09";
const SCREENS:Screen[]=["S01","S02","S03","S04","S05","S06","S08","S09"];
/* Icons only decorate the menu; the visible label stays the name of each button. */
const NAV_ICON:Record<Screen,typeof HomeIcon>={S01:HomeIcon,S02:FileText,S03:CalendarDays,S04:CalendarClock,S05:MessagesSquare,S06:Send,S08:Wallet,S09:Settings};

/* Words of this screen that the shared portal dictionary does not hold. */
const WORDS={
 en:{menu:"Menu",open:"Open",nothingWaiting:"Nothing waiting",summaryEmpty:"There is nothing to show on your home page yet.",
  recordEmpty:"No result or document has been shared with you yet.",labResult:"Lab result",prescription:"Prescription",visitSummary:"Visit summary",document:"Document",
  print:"Print",close:"Close",noSummary:"The hospital shared this document without a written summary. Its details are below.",details:"Document details",viewer:"Opened document",
  rescheduling:"Changing the time of",clear:"Clear",presets:"Quick choices",tomorrow:"Tomorrow",next7:"Next 7 days",next30:"Next 30 days",
  appointmentsEmpty:"You have no appointments.",noMatch:"Nothing matches your search.",searchAppointments:"Search your appointments",searchThreads:"Search your conversations",
  all:"All",upcoming:"Upcoming",past:"Past",unreadTab:"Unread",filter:"Show",reschedule:"Change the time",
  threadsEmpty:"You have no conversations yet.",billsEmpty:"You have no invoices.",invoice:"Invoice",amount:"Amount",yourShare:"Your share",noAmount:"Amount not available",
  paymentStarted:"Payment started for {ref}. The receipt is issued once the hospital confirms the payment; this invoice then shows as paid.",receiptRef:"Receipt",receiptDesk:"Ask the hospital cashier for a printed copy of this receipt.",correctionsEmpty:"You have not asked for any correction.",
  otherPerson:"Another person (name not available)",
  askCorrection:"Ask for a correction",noItems:"Nothing has been shared with you yet, so there is nothing to correct.",needItem:"Choose the item from your record.",needStatement:"Say in a few words (at least 3 characters) what is wrong.",recordItem:"Record item",
  unsentTitle:"Unsent changes",unsentBody:"Leave this page and lose what you have not sent?",discard:"Leave and discard",keep:"Keep editing"},
 fr:{menu:"Menu",open:"Ouvrir",nothingWaiting:"Rien en attente",summaryEmpty:"Il n’y a encore rien à afficher sur votre page d’accueil.",
  recordEmpty:"Aucun résultat ni document ne vous a encore été communiqué.",labResult:"Résultat de laboratoire",prescription:"Ordonnance",visitSummary:"Compte rendu de visite",document:"Document",
  print:"Imprimer",close:"Fermer",noSummary:"L’hôpital a communiqué ce document sans résumé écrit. Ses détails figurent ci-dessous.",details:"Détails du document",viewer:"Document ouvert",
  rescheduling:"Changement d’horaire pour",clear:"Effacer",presets:"Choix rapides",tomorrow:"Demain",next7:"7 prochains jours",next30:"30 prochains jours",
  appointmentsEmpty:"Vous n’avez aucun rendez-vous.",noMatch:"Rien ne correspond à votre recherche.",searchAppointments:"Rechercher dans vos rendez-vous",searchThreads:"Rechercher dans vos conversations",
  all:"Tous",upcoming:"À venir",past:"Passés",unreadTab:"Non lus",filter:"Afficher",reschedule:"Changer l’horaire",
  threadsEmpty:"Vous n’avez encore aucune conversation.",billsEmpty:"Vous n’avez aucune facture.",invoice:"Facture",amount:"Montant",yourShare:"Votre part",noAmount:"Montant non disponible",
  paymentStarted:"Paiement démarré pour {ref}. Le reçu est émis lorsque l’hôpital confirme le paiement ; la facture apparaît alors comme payée.",receiptRef:"Reçu",receiptDesk:"Demandez une copie imprimée de ce reçu à la caisse de l’hôpital.",correctionsEmpty:"Vous n’avez demandé aucune correction.",
  otherPerson:"Une autre personne (nom non disponible)",
  askCorrection:"Demander une correction",noItems:"Rien ne vous a encore été communiqué : il n’y a rien à corriger.",needItem:"Choisissez l’élément de votre dossier.",needStatement:"Expliquez en quelques mots (au moins 3 caractères) ce qui est inexact.",recordItem:"Élément du dossier",
  unsentTitle:"Modifications non envoyées",unsentBody:"Quitter cette page et perdre ce que vous n’avez pas envoyé ?",discard:"Quitter sans envoyer",keep:"Continuer la saisie"}
} as const;
type W=(typeof WORDS)[Locale];

const ScopeLossContext=createContext<(status:number)=>void>(()=>{});
function usePortalDraft(c:Ctx,dirty:boolean){
 const token=useRef(Symbol("portal-draft")),current=useRef(dirty);current.current=dirty;
 useEffect(()=>{c.registerDraft(token.current,()=>current.current);return()=>c.registerDraft(token.current,null);},[c.registerDraft]);
 return ()=>{current.current=false;};
}
/** Reads one portal resource. reload(true) is the quiet refresh: what is on screen stays there while the new answer is fetched. */
function useLoad<D>(route:string,subject:string,query:Record<string,string|undefined>={},enabled=true){
 const onScopeLoss=useContext(ScopeLossContext),generation=useRef(0),shown=useRef(false);
 const [phase,setPhase]=useState<Phase>(enabled?"loading":"ready");
 const [data,setData]=useState<D|null>(null);
 const [code,setCode]=useState("");
 const qs=JSON.stringify(query);
 const reload=useCallback(async(quiet=false)=>{
  if(!enabled)return;
  const keep=quiet&&shown.current,ticket=++generation.current;
  if(!keep){setData(null);setPhase("loading");}
  const r=await pcall<D>("GET",route,{query:{...JSON.parse(qs) as Record<string,string|undefined>,subject:subject||undefined}});
  if(ticket!==generation.current)return;
  if(r.ok){shown.current=true;setData(r.data);setPhase("ready");setCode("");return;}
  const lost=losesScope(r);
  // A quiet refresh that fails for a passing reason leaves the last good answer on screen.
  if(keep&&!lost)return;
  shown.current=false;setData(null);setCode(r.code);setPhase(classify(r));if(lost)onScopeLoss(r.status);
 },[route,subject,qs,enabled,onScopeLoss]);
 useEffect(()=>{shown.current=false;void reload();return()=>{generation.current++;};},[reload]);
 return {phase,data,code,reload};
}
const STATE_KIND:Record<Exclude<Phase,"ready"|"loading">,StateKind>={signin:"login",forbidden:"denied",unavailable:"unavailable",external:"unavailable",error:"error"};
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
 if(phase==="loading")return <StateMessage kind="loading" message={slow?t.slow:t.loading}/>;
 const msg=phase==="signin"?t.signin:phase==="forbidden"?t.forbidden:phase==="external"?t.external:phase==="error"?t.error:t.unavailable;
 return <div data-state={phase}><StateMessage kind={STATE_KIND[phase]} lang={t===pdict.fr?"fr":"en"} message={code?msg+" ("+t.detail+": "+code+")":msg} onRetry={onRetry}/></div>;
}
function csv(v:string){return v.split(",").map(s=>s.trim()).filter(Boolean);}

type RescheduleDraft={serviceCode:string;locationRef:string;startsAt:string|null};
type ProxySubject={patientId:string;displayName?:string;relationship?:string};
type Ctx={t:T;w:W;lang:Locale;zone:string|null;subject:string;busy:boolean;offline:boolean;reschedule:RescheduleDraft|null;setReschedule:(v:RescheduleDraft|null)=>void;
 correctionTarget:string;setCorrectionTarget:(resourceRef:string)=>void;
 act:(route:string,body:object,query?:Record<string,string|undefined>)=>Promise<boolean>;go:(s:Screen)=>void;guardLeave:(action:()=>void)=>void;registerDraft:(token:symbol,get:(()=>boolean)|null)=>void;scopeLost:(status:number)=>void;
 /** The last action's outcome, repeated inside an open dialog because the page banner is behind it. */
 message:ReactNode};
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
  {options.phase==="ready"&&rows.length===0&&<StateMessage kind="empty" message={empty}/>}
 </div>;
}

/* ---------- S01 ---------- */
type Home={subject:string|null;proxySubjects?:ProxySubject[];sections:Record<string,{allowed:boolean;count?:number;reason?:string}>};
const HOME_ORDER=["MANAGE_APPOINTMENTS","SEND_MESSAGES","VIEW_RECORD","MANAGE_PREFERENCES"];
const HOME_TARGET:Record<string,Screen>={MANAGE_APPOINTMENTS:"S04",SEND_MESSAGES:"S05",VIEW_RECORD:"S02",MANAGE_PREFERENCES:"S09"};
function S01({c}:{c:Ctx}){
 const {t,w}=c;const h=useLoad<Home>("home",c.subject);
 useAutoRefresh(()=>h.reload(true));
 // What is waiting comes first, then the rest in a fixed order. Each line opens its own page.
 const rank=(k:string)=>{const i=HOME_ORDER.indexOf(k);return i<0?HOME_ORDER.length:i;};
 const waiting=(v:{allowed:boolean;count?:number})=>Number(v.allowed&&(v.count||0)>0);
 const rows=h.data?Object.entries(h.data.sections).sort((a,b)=>waiting(b[1])-waiting(a[1])||rank(a[0])-rank(b[0])):[];
 // Drawing 20 (patient "My work"): welcome card, Book an appointment, My appointments, one count tile per section, in the drawing's own markup and sheet.
 const fr=c.lang==="fr";
 const tiles=rows.filter(([k,v])=>v.allowed&&HOME_TARGET[k]);
 return <Dw20 className="cx"><section aria-labelledby="pp-summary" data-patient-home="">
  <div className="hero">
   <div className="greet"><span>{fr?"Bon retour,":"Welcome back,"}</span><b id="pp-summary">{t.summary}</b><span>{fr?"Patient":"Patient"}</span></div>
   <button type="button" className="button-primary b" onClick={()=>c.go("S03")}><CalendarPlus aria-hidden="true"/><span>{fr?"Prendre un rendez-vous":"Book an appointment"}</span></button>
   <button type="button" className="button-secondary b" onClick={()=>c.go("S04")}><CalendarDays aria-hidden="true"/><span>{fr?"Mes rendez-vous":"My appointments"}</span></button>
  </div>
  <QueueCallBanner lang={c.lang} subject={c.subject}/>
  <StateView phase={h.phase} code={h.code} t={t} onRetry={()=>void h.reload()}/>
  {h.phase==="ready"&&h.data&&(rows.length===0?<StateMessage kind="empty" message={w.summaryEmpty}/>:<>
   <div className="cx-kpis">{tiles.map(([k,v])=>{const count=v.count||0,label=(t.sections as Record<string,string>)[k]||humanize(k);
    return <button key={k} type="button" className={"cx-kpi "+(count>0?"warn":"")} aria-label={w.open+": "+label} onClick={()=>c.go(HOME_TARGET[k])}>
     <span><ArrowRight aria-hidden="true"/></span><div><small>{label}</small><b>{count>0?count:w.nothingWaiting}</b></div></button>;})}</div>
   {rows.filter(([k,v])=>!v.allowed||!HOME_TARGET[k]).map(([k,v])=>{const label=(t.sections as Record<string,string>)[k]||humanize(k);
    return <p key={k} className="crumb">{label}: {t.notAvailable}{v.reason?" ("+humanize(v.reason)+")":""}</p>;})}</>)}
 </section></Dw20>;
}
/* ---------- S02 ---------- */
type RecordItem={releaseId:string;resourceRef:string;releasedAt:string;category?:string;title?:string;summary?:string};
type RecordView={items:RecordItem[]};
type OpenedRecord={title:string;releasedAt?:string;category?:string;summary?:string;details?:Record<string,unknown>};
function S02({c}:{c:Ctx}){
 const {t,w,lang}=c;const r=useLoad<RecordView>("record",c.subject);
 useAutoRefresh(()=>r.reload(true));
 const [opened,setOpened]=useState<OpenedRecord|null>(null);const [msg,setMsg]=useState("");
 const catLabel=(cat:string|undefined)=>cat==="LAB_RESULT"?w.labResult:cat==="PRESCRIPTION"?w.prescription:cat==="VISIT_SUMMARY"?w.visitSummary:cat?humanize(cat):w.document;
 const catTone=(cat:string|undefined)=>cat==="LAB_RESULT"?"info":cat==="PRESCRIPTION"?"warning":"good";
 const titleOf=(i:RecordItem)=>i.title||catLabel(i.category);
 const open=async(item:RecordItem)=>{
  setMsg("");
  const x=await pcall<Record<string,unknown>>("GET","record/open",{query:{resource:item.resourceRef,subject:c.subject||undefined}});
  if(x.ok){
   const payload=x.data&&typeof x.data==="object"?x.data:{};
   setOpened({
    title:titleOf(item),
    releasedAt:item.releasedAt,
    category:typeof payload.category==="string"?payload.category:item.category,
    summary:typeof payload.summary==="string"?payload.summary:typeof payload.text==="string"?payload.text:item.summary,
    details:payload,
   });
  }else{if(losesScope(x))c.scopeLost(x.status);setMsg(serverMessage(x.code,lang));}
 };
 return <div className={styles.stack}>
  <p role="note" className={styles.note}>{t.limits}</p>
  <StateView phase={r.phase} code={r.code} t={t} onRetry={()=>void r.reload()}/>
  {r.phase==="ready"&&r.data&&(r.data.items.length===0?<StateMessage kind="empty" message={w.recordEmpty}/>:
   <ul className={styles.rows} aria-label={t.releasedDocs}>{r.data.items.map(i=><li key={i.releaseId} className={styles.row}>
    <div className={styles.rowMain}>
     <span className={styles.rowTitle}>{titleOf(i)}<Badge tone={catTone(i.category)}>{catLabel(i.category)}</Badge></span>
     <span className={styles.rowMeta}>{t.provenance} {portalTime(i.releasedAt,lang,c.zone)}</span>
    </div>
    <div className={styles.buttons}>
     <button type="button" aria-label={w.open+": "+titleOf(i)} onClick={()=>void open(i)}><Eye aria-hidden="true"/>{w.open}</button>
     <button type="button" aria-label={w.askCorrection+": "+titleOf(i)} onClick={()=>{c.setCorrectionTarget(i.resourceRef);c.go("S09");}}><FilePenLine aria-hidden="true"/>{w.askCorrection}</button>
    </div>
   </li>)}</ul>)}
  <FormError message={msg}/>
  {/* The opened document shows in front of the list, not below it. */}
  <DetailPanel open={opened!==null} onClose={()=>setOpened(null)} closeLabel={w.close}
   title={opened?<>{opened.title} <Badge tone={catTone(opened.category)}>{catLabel(opened.category)}</Badge></>:w.viewer}
   actions={<button type="button" onClick={()=>window.print()}><Printer aria-hidden="true"/>{w.print}</button>}>
  {opened&&<section aria-label={w.viewer}>
   <p className={styles.hint}>{t.provenance} {opened.releasedAt?portalTime(opened.releasedAt,lang,c.zone):"—"}</p>
   {opened.summary?<p className={styles.pre}>{opened.summary}</p>:<p className={styles.hint}>{w.noSummary}</p>}
   {opened.details&&Object.keys(opened.details).length>0&&<StructuredInspector data={opened.details} lang={lang} title={w.details}/>}
  </section>}
  </DetailPanel>
 </div>;
}

const SLOT_TEXT={
 en:{start:"Starts",end:"Ends",select:"Choose this time",selected:"Chosen",empty:"No free time was found for these dates. Try other dates.",unsupported:"The hospital sent a time that cannot be shown here."},
 fr:{start:"Début",end:"Fin",select:"Choisir cet horaire",selected:"Choisi",empty:"Aucun horaire libre n’a été trouvé pour ces dates. Essayez d’autres dates.",unsupported:"L’hôpital a envoyé un horaire qui ne peut pas être affiché ici."}
};
function slotTime(value:unknown):Date|null{
 if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value))return null;
 const parts=value.slice(0,19).split(/[-T:]/).map(Number),civil=new Date(Date.UTC(parts[0],parts[1]-1,parts[2],parts[3],parts[4],parts[5]));
 if(civil.getUTCFullYear()!==parts[0]||civil.getUTCMonth()!==parts[1]-1||civil.getUTCDate()!==parts[2]||civil.getUTCHours()!==parts[3]||civil.getUTCMinutes()!==parts[4]||civil.getUTCSeconds()!==parts[5])return null;
 const date=new Date(value);return Number.isFinite(date.getTime())?date:null;
}
/** The slot answer is untyped and fail-closed: only its two time fields are shown; choosing one fills the requested window. */
function SlotResults({rows,lang,zone,selectedStart,onSelect}:{rows:unknown;lang:Locale;zone:string|null;selectedStart?:string;onSelect?:(startIso:string,endIso:string)=>void}){
 const labels=SLOT_TEXT[lang];if(!Array.isArray(rows))return <StateMessage kind="unavailable" message={labels.unsupported}/>;
 if(!rows.length)return <StateMessage kind="empty" message={labels.empty}/>;
 return <ul className={`${styles.rows} ${styles.slots}`}>{rows.map((row,index)=>{
  const bad=<li key={index} className={styles.slot}><StateMessage kind="unavailable" message={labels.unsupported}/></li>;
  if(!row||typeof row!=="object"||Array.isArray(row))return bad;
  const r=row as Record<string,unknown>;
  const start=r.startsAt??r.starts_at,end=r.endsAt??r.ends_at,from=slotTime(start),until=slotTime(end);
  if(!from||!until||until<=from||r.resourceId!==undefined&&(typeof r.resourceId!=="string"||!UUID.test(r.resourceId)))return bad;
  const startStr=String(start),endStr=String(end);
  const isSelected=selectedStart===startStr;
  return <li key={index} className={styles.slot} data-selected={isSelected||undefined}>
   <dl className={styles.facts}>
    <dt>{labels.start}</dt><dd><strong><time dateTime={startStr}>{portalTime(from,lang,zone)}</time></strong></dd>
    <dt>{labels.end}</dt><dd><time dateTime={endStr}>{portalTime(until,lang,zone)}</time></dd>
   </dl>
   {onSelect&&<button type="button" aria-pressed={isSelected} onClick={()=>onSelect(startStr,endStr)}><Check aria-hidden="true"/>{isSelected?labels.selected:labels.select}</button>}
  </li>;
 })}</ul>;
}

/* ---------- S03 ---------- */
function S03({c}:{c:Ctx}){
 const {t,w,lang}=c;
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
  if(!r.ok&&losesScope(r))c.scopeLost(r.status);
  setSlots(r.ok?{phase:"ready",code:"",rows:r.data}:{phase:classify(r),code:r.code,rows:[]});
 };
 const submit=async()=>{
  if(!valid())return;
  if(await c.act("appointments",{subject:c.subject||null,serviceCode:f.service,locationRef:f.location.trim()||null,
   windowStart:at(f.from)!.toISOString(),windowEnd:at(f.to)!.toISOString(),contactChannel:f.channel.trim()?toCode(f.channel):null})){saved();c.setReschedule(null);setF({service:"",from:"",to:"",location:"",channel:""});setSelectedSlotIso("");setSlots(null);}
 };
 return <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
  {c.reschedule&&<div role="status" className={styles.note}>
   <span>{w.rescheduling} <strong>{humanize(c.reschedule.serviceCode)}</strong>{c.reschedule.startsAt?" · "+portalTime(c.reschedule.startsAt,lang,c.zone):""}</span>
   <button type="button" onClick={()=>c.setReschedule(null)}><X aria-hidden="true"/>{w.clear}</button>
  </div>}
  <p role="note" className={styles.note}>{t.confirmNote}</p>
  <RequiredNote lang={lang}/>
  <FormSection legend={t.visit} columns={2} note={c.zone?t.zoneNote.replace("{zone}",c.zone):t.zoneUnset}>
   <CodeSelect c={c} label={t.service} options={services} value={f.service} onChange={set("service")} error={errors.service} empty={t.noServices}/>
   <div className="field-wide" role="group" aria-labelledby="pp-presets">
    <p id="pp-presets" className={styles.hint}>{w.presets}</p>
    <div className={styles.buttons}>
     <button type="button" onClick={()=>applyPreset(1,0)}><CalendarPlus aria-hidden="true"/>{w.tomorrow}</button>
     <button type="button" onClick={()=>applyPreset(1,7)}><CalendarPlus aria-hidden="true"/>{w.next7}</button>
     <button type="button" onClick={()=>applyPreset(1,30)}><CalendarPlus aria-hidden="true"/>{w.next30}</button>
    </div>
   </div>
   <Field label={t.window1} lang={lang} error={errors.from}><FacilityDateTimeInput required lang={lang} timeZone={c.zone??undefined} value={f.from} onChange={v=>{setSelectedSlotIso("");set("from")(v);}}/></Field>
   <Field label={t.window2} lang={lang} error={errors.to}><FacilityDateTimeInput required lang={lang} timeZone={c.zone??undefined} value={f.to} onChange={v=>{setSelectedSlotIso("");set("to")(v);}}/></Field>
  </FormSection>
  <FormSection legend={t.contact} columns={2}>
   <Field label={t.location} lang={lang} optional hint={t.locationHint} error={errors.location}><input value={f.location} maxLength={160} autoComplete="off" onChange={e=>set("location")(e.target.value)}/></Field>
   <Field label={t.channel} lang={lang} optional hint={t.channelHint} error={errors.channel}><input value={f.channel} maxLength={64} autoComplete="off" onChange={e=>set("channel")(e.target.value)}/></Field>
  </FormSection>
  <FormActions primary={t.request} icon={<Send aria-hidden="true"/>} busy={c.busy} busyLabel={t.busy} disabled={c.offline}
   secondary={<button type="button" onClick={()=>void checkSlots()} disabled={c.busy||c.offline}><Search aria-hidden="true"/>{t.slotsCheck}</button>}/>
  {slots&&<section className={styles.stack} aria-labelledby="pp-slots"><h2 id="pp-slots">{t.slotsTitle}</h2>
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
type ApptTab="ALL"|"UPCOMING"|"PAST";
const UPCOMING=["REQUESTED","CONFIRMED","CHECKED_IN"],CHANGEABLE=["REQUESTED","CONFIRMED"];
const apptTone=(status:string)=>status==="CONFIRMED"||status==="CHECKED_IN"?"good":status==="REQUESTED"?"info":status==="CANCELLED"||status==="DECLINED"?"warning":undefined;
/** The outcome of the last action, inside an open dialog (the page banner is behind it). */
function PortalMessage({c}:{c:Ctx}){
 const {message,t}=c;
 return message?<p role={message===t.ok?"status":"alert"} aria-live="polite" className={styles.banner} data-tone={message===t.ok?"good":"danger"}>{message}</p>:null;
}
function S04({c}:{c:Ctx}){
 const {t,w,lang}=c;const list=useLoad<Appt[]>("appointments",c.subject);
 const [sel,setSel]=useState("");const [reason,setReason]=useState("");const [reasonError,setReasonError]=useState("");usePortalDraft(c,!!reason);
 const [apptQuery,setApptQuery]=useState("");const [tab,setTab]=useState<ApptTab>("UPCOMING");
 const [pendingCancel,setPendingCancel]=useState<{id:string;version:number;code:string}|null>(null);
 const detail=useLoad<Appt>("appointments/"+(sel||"none"),c.subject,{},!!sel&&UUID.test(sel));
 const reloadAll=()=>{void list.reload(true);void detail.reload(true);};
 useAutoRefresh(reloadAll);
 const d=detail.data;
 const closeAppt=()=>{setSel("");setReason("");setReasonError("");};
 const cancelNow=async(item:{id:string;version:number;code:string})=>{if(await c.act("appointments/"+item.id+"/cancel",{expectedVersion:item.version,reason:item.code},{subject:c.subject||undefined})){setReason("");reloadAll();}};
 const timeOf=(a:Appt)=>a.startsAt??a.windowStart??"";
 const when=(a:Appt)=>a.startsAt?t.starts+" "+portalTime(a.startsAt,lang,c.zone):a.windowStart?t.window1+" "+portalTime(a.windowStart,lang,c.zone):"";
 const all=list.data??[],inTab=(a:Appt,k:ApptTab)=>k==="ALL"||(k==="UPCOMING")===UPCOMING.includes(a.status);
 // Soonest first for what is still to come, most recent first for what is over.
 const shown=all.filter(a=>{
  if(!inTab(a,tab))return false;
  const q=apptQuery.trim().toLowerCase();
  return !q||humanize(a.serviceCode).toLowerCase().includes(q)||(a.locationRef||"").toLowerCase().includes(q)||statusWord(a.status,lang).toLowerCase().includes(q);
 }).sort((a,b)=>tab==="PAST"?timeOf(b).localeCompare(timeOf(a)):timeOf(a).localeCompare(timeOf(b)));
 const tabs=([["UPCOMING",w.upcoming],["PAST",w.past],["ALL",w.all]] as const).map(([key,label])=>({key,label,count:all.filter(a=>inTab(a,key)).length}));
 return <div className={styles.grid}>
  <div className={styles.stack}>
   <StateView phase={list.phase} code={list.code} t={t} onRetry={()=>void list.reload()}/>
   {list.phase==="ready"&&list.data&&(all.length===0?<StateMessage kind="empty" message={w.appointmentsEmpty}/>:<>
    <Field label={w.searchAppointments} lang={lang}><input type="search" enterKeyHint="search" value={apptQuery} onChange={e=>setApptQuery(e.target.value)}/></Field>
    <TabList tabs={tabs} active={tab} onChange={setTab} label={w.filter} idPrefix="pp-appt"/>
    <TabPanel idPrefix="pp-appt" tabKey={tab} active>
     {shown.length===0?<StateMessage kind="empty" message={apptQuery.trim()?w.noMatch:w.appointmentsEmpty}/>:
     <ul className={styles.rows}>{shown.map(a=><li key={a.id} className={styles.row} data-selected={sel===a.id||undefined}>
      <div className={styles.rowMain}>
       <span className={styles.rowTitle}>{humanize(a.serviceCode)}<Badge tone={apptTone(a.status)}>{statusWord(a.status,lang)}</Badge></span>
       {when(a)&&<span className={styles.rowMeta}>{when(a)}</span>}
      </div>
      <button type="button" className="button-open" aria-pressed={sel===a.id} aria-label={t.select+": "+humanize(a.serviceCode)+(when(a)?", "+when(a):"")} onClick={()=>{if(a.id!==sel)c.guardLeave(()=>{setReason("");setReasonError("");setSel(a.id);});}}><Eye aria-hidden="true"/>{t.select}</button></li>)}</ul>}
    </TabPanel>
   </>)}
  </div>
  {/* The chosen appointment opens in front of the list (a full-screen sheet on a phone), not below it. */}
  <InFrontDialog open={Boolean(sel)} onClose={closeAppt} lang={lang} busy={c.busy} dirty={!!reason} icon={CalendarDays} initialFocus="close"
   title={d?humanize(d.serviceCode):t.appointments} description={d?<Badge tone={apptTone(d.status)}>{statusWord(d.status,lang)}</Badge>:undefined}>
   <PortalMessage c={c}/>
   <StateView phase={detail.phase} code={detail.code} t={t} onRetry={()=>void detail.reload()}/>
   {detail.phase==="ready"&&d&&<WithInFrontConfirm>{inFront=><>
    <dl className={styles.facts}>
     <dt>{t.starts}</dt><dd>{portalTime(d.startsAt,lang,c.zone)}</dd>
     {!d.startsAt&&d.windowStart&&<><dt>{t.window1}</dt><dd>{portalTime(d.windowStart,lang,c.zone)}</dd><dt>{t.window2}</dt><dd>{portalTime(d.windowEnd??null,lang,c.zone)}</dd></>}
     {d.locationRef&&<><dt>{t.place}</dt><dd>{d.locationRef}</dd></>}
     {d.preparationRef&&<><dt>{t.prepare}</dt><dd>{d.preparationRef}</dd></>}
     {d.cancellationPolicyRef&&<><dt>{t.policy}</dt><dd>{d.cancellationPolicyRef}</dd></>}
    </dl>
    {d.declineReason&&<p>{humanize(d.declineReason)}</p>}
    <div className={styles.buttons}>
     <button type="button" className="button-primary" disabled={c.busy||c.offline||!d.checkinEligible} aria-describedby={d.checkinEligible?undefined:"pp-checkin-no"} onClick={async()=>{
      if(await c.act("appointments/"+d.id+"/check-in",{expectedVersion:d.version},{subject:c.subject||undefined}))reloadAll();}}><Check aria-hidden="true"/>{t.checkin}</button>
     {CHANGEABLE.includes(d.status)&&<button type="button" disabled={c.busy||c.offline} onClick={()=>{c.setReschedule({serviceCode:d.serviceCode,locationRef:d.locationRef??"",startsAt:d.startsAt});c.go("S03");}}><CalendarDays aria-hidden="true"/>{w.reschedule}</button>}
    </div>
    {!d.checkinEligible&&<p id="pp-checkin-no" className={styles.hint}>{t.checkinNo}</p>}
    {CHANGEABLE.includes(d.status)&&<>
     <Field label={t.cancelReason} lang={lang} hint={t.cancelHint} error={reasonError}><input value={reason} maxLength={64} autoComplete="off" onChange={e=>{setReason(e.target.value);setReasonError("");}}/></Field>
     <div className={styles.buttons}><button type="button" className="button-danger" disabled={c.busy||c.offline}
      onClick={()=>{
       const code=toCode(reason);
       if(!CODE.test(code)){setReasonError(t.needWords);return;}
       // Asked in the appointment dialog's own bar: no second modal on top of it.
       if(inFront)void inFront({title:t.cancel,message:t.confirmCancel+" "+humanize(d.serviceCode)+(when(d)?" · "+when(d):""),confirmLabel:t.cancel,tone:"danger"}).then(ok=>{if(ok)void cancelNow({id:d.id,version:d.version,code});});
       else setPendingCancel({id:d.id,version:d.version,code});
      }}><Ban aria-hidden="true"/>{t.cancel}</button></div></>}
   </>}</WithInFrontConfirm>}
  </InFrontDialog>
  <ConfirmDialog
   open={Boolean(pendingCancel)}
   lang={lang}
   tone="danger"
   busy={c.busy}
   title={t.cancel}
   message={t.confirmCancel+(d?" "+humanize(d.serviceCode)+(when(d)?" · "+when(d):""):"")}
   confirmLabel={t.cancel}
   onCancel={()=>setPendingCancel(null)}
   onConfirm={()=>{
    const item=pendingCancel;
    setPendingCancel(null);
    if(item)void cancelNow(item);
   }}
  />
 </div>;
}

/* ---------- S05 / S06 ---------- */
type Thread={id:string;teamCode:string;subjectLine:string;status:string;version:number;unread:number;lastMessageAt:string};
type ThreadDetail={id:string;teamCode:string;subjectLine:string;status:string;messages:{id:string;senderKind:string;body:string;createdAt:string;attachmentRefs:string[]}[]};
function S05({c}:{c:Ctx}){
 const {t,w,lang}=c;const list=useLoad<Thread[]>("threads",c.subject);
 const [sel,setSel]=useState("");const [text,setText]=useState("");usePortalDraft(c,!!text);
 const [threadQuery,setThreadQuery]=useState("");const [tab,setTab]=useState<"ALL"|"UNREAD">("ALL");
 const detail=useLoad<ThreadDetail>("threads/"+(sel||"none"),c.subject,{},!!sel&&UUID.test(sel));
 const reloadAll=()=>{void list.reload(true);void detail.reload(true);};
 useAutoRefresh(reloadAll);
 const all=list.data??[];
 // Unread first, then the most recent message.
 const shown=all.filter(x=>{
  if(tab==="UNREAD"&&!(x.unread>0))return false;
  const q=threadQuery.trim().toLowerCase();
  return !q||x.subjectLine.toLowerCase().includes(q)||humanize(x.teamCode).toLowerCase().includes(q);
 }).sort((a,b)=>Number(b.unread>0)-Number(a.unread>0)||String(b.lastMessageAt??"").localeCompare(String(a.lastMessageAt??"")));
 return <div className={styles.grid}>
  <div className={styles.stack}>
   <p className={styles.hint}>{t.responseNote}</p>
   <StateView phase={list.phase} code={list.code} t={t} onRetry={()=>void list.reload()}/>
   {list.phase==="ready"&&list.data&&(all.length===0?<StateMessage kind="empty" message={w.threadsEmpty}/>:<>
    <Field label={w.searchThreads} lang={lang}><input type="search" enterKeyHint="search" value={threadQuery} onChange={e=>setThreadQuery(e.target.value)}/></Field>
    <TabList tabs={[{key:"ALL",label:w.all,count:all.length},{key:"UNREAD",label:w.unreadTab,count:all.filter(x=>x.unread>0).length}]} active={tab} onChange={setTab} label={w.filter} idPrefix="pp-thread"/>
    <TabPanel idPrefix="pp-thread" tabKey={tab} active>
     {shown.length===0?<StateMessage kind="empty" message={threadQuery.trim()?w.noMatch:w.threadsEmpty}/>:
     <ul className={styles.rows}>{shown.map(x=><li key={x.id} className={styles.row} data-selected={sel===x.id||undefined}>
      <div className={styles.rowMain}>
       <span className={styles.rowTitle}>{x.subjectLine}{x.unread>0&&<Badge tone="info">{x.unread} {t.unread}</Badge>}</span>
       <span className={styles.rowMeta}>{humanize(x.teamCode)}{x.lastMessageAt?" · "+portalTime(x.lastMessageAt,lang,c.zone):""}</span>
      </div>
      <button type="button" aria-pressed={sel===x.id} aria-label={w.open+": "+x.subjectLine} onClick={()=>{if(x.id!==sel)c.guardLeave(()=>{setText("");setSel(x.id);});}}><MailOpen aria-hidden="true"/>{w.open}</button></li>)}</ul>}
    </TabPanel>
   </>)}
  </div>
  {/* The chosen conversation opens in front of the list (a full-screen sheet on a phone), not below it. */}
  <InFrontDialog open={Boolean(sel)} onClose={()=>{setSel("");setText("");}} lang={lang} busy={c.busy} dirty={!!text} icon={MailOpen} initialFocus="close"
   title={detail.data?.subjectLine??t.threads} description={detail.data?humanize(detail.data.teamCode):undefined}>
   <PortalMessage c={c}/>
   <StateView phase={detail.phase} code={detail.code} t={t} onRetry={()=>void detail.reload()}/>
   {detail.phase==="ready"&&detail.data&&<>
    <ol className={styles.thread}>{detail.data.messages.map(m=><li key={m.id}><strong>{statusWord(m.senderKind,lang)}</strong><span className={styles.rowMeta}>{portalTime(m.createdAt,lang,c.zone)}</span><p>{m.body}</p>
     {m.attachmentRefs?.length?<span className={styles.rowMeta}>{t.attached}: {m.attachmentRefs.join(", ")}</span>:null}</li>)}</ol>
    <div className={styles.buttons}><button type="button" disabled={c.busy||c.offline} onClick={async()=>{
     if(await c.act("threads/"+sel+"/read",{},{subject:c.subject||undefined}))reloadAll();}}><CheckCheck aria-hidden="true"/>{t.markRead}</button></div>
    {detail.data.status==="OPEN"&&<form className="form-stack" noValidate onSubmit={async e=>{e.preventDefault();
     if(!text.trim())return;
     if(await c.act("threads/"+detail.data!.id+"/messages",{teamCode:detail.data!.teamCode,body:text,attachmentRefs:[]},{subject:c.subject||undefined})){setText("");reloadAll();}}}>
     <p role="note" className={styles.note}>{t.emergency}</p>
     <Field label={t.reply} lang={lang}><textarea required rows={4} maxLength={4000} value={text} onChange={e=>setText(e.target.value)}/></Field>
     <FormActions primary={t.send} icon={<Send aria-hidden="true"/>} busy={c.busy} busyLabel={t.busy} disabled={c.offline||!text.trim()}/></form>}
   </>}
  </InFrontDialog>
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
  <p role="note" className={styles.note}>{t.emergency}</p>
  <RequiredNote lang={lang}/>
  <FormSection legend={t.message}>
   <CodeSelect c={c} label={t.team} options={teams} value={f.team} onChange={set("team")} error={errors.team} empty={t.noTeams}/>
   <Field label={t.subject} lang={lang} error={errors.subject}><input required maxLength={120} autoComplete="off" value={f.subject} onChange={e=>set("subject")(e.target.value)}/></Field>
   <Field label={t.body} lang={lang} error={errors.body}><textarea value={f.body} required maxLength={4000} rows={6} onChange={e=>set("body")(e.target.value)}/></Field>
   <Field label={t.attachments} lang={lang} optional error={errors.attach}><input autoComplete="off" value={f.attach} onChange={e=>set("attach")(e.target.value)}/></Field>
  </FormSection>
  <FormActions primary={t.send} icon={<Send aria-hidden="true"/>} busy={c.busy} busyLabel={t.busy} disabled={c.offline}/>
 </form>;
}

/* ---------- S08 ---------- */
/** receiptRef is set by the billing service only once the payment is confirmed (status PAID). */
type Invoice={ref:string;description?:string;amount?:string;payerShare?:string;patientShare?:string;currency?:string;status?:string;issuedAt?:string;receiptRef?:string};
type Bills={invoices?:Invoice[]};
type CurrencyNames={currencyDisplayNames?:CurrencyName[]};
function S08({c}:{c:Ctx}){
 const {t,w,lang}=c;const b=useLoad<Bills>("bills",c.subject);const [inv,setInv]=useState("");const [paidRef,setPaidRef]=useState("");
 // The hospital's currency names (M19 setting, read through the portal); while unknown or unavailable, the ISO code is shown.
 // A failed read only means codes are shown: it never signs the patient out or hides the bills.
 const [names,setNames]=useState<CurrencyName[]|undefined>(undefined);
 useEffect(()=>{let live=true;void pcall<CurrencyNames>("GET","bills/currency-names",{query:{subject:c.subject||undefined}}).then(r=>{if(live)setNames(r.ok?r.data?.currencyDisplayNames:undefined);});return()=>{live=false;};},[c.subject]);
 useAutoRefresh(()=>b.reload(true));
 const money=(amount:string|undefined,currency:string|undefined)=>portalMoney(amount,currency,lang,names);
 const nameOf=(i:Invoice)=>i.description||w.invoice+" "+i.ref;
 const describe=(i:Invoice)=>[nameOf(i),money(i.amount,i.currency),i.status?statusWord(i.status,lang):""].filter(Boolean).join(" · ");
 const invoices=b.data?.invoices||[],unpaid=invoices.filter(i=>i.status!=="PAID");
 return <div className={styles.stack}>
  <p role="note" className={styles.note}>{t.billsNote}</p>
  <StateView phase={b.phase} code={b.code} t={t} onRetry={()=>void b.reload()}/>
  {b.phase==="ready"&&b.data&&(invoices.length===0?<StateMessage kind="empty" message={w.billsEmpty}/>:<>
   <ul className={styles.rows} aria-label={t.bills}>{invoices.map(i=><li key={i.ref} className={styles.row}>
    <div className={styles.rowMain}>
     <span className={styles.rowTitle}>{nameOf(i)}<Badge tone={i.status==="PAID"?"good":"warning"}>{i.status?statusWord(i.status,lang):"—"}</Badge></span>
     <span>{w.amount}: {money(i.amount,i.currency)||w.noAmount}{i.patientShare?" · "+w.yourShare+": "+money(i.patientShare,i.currency):""}</span>
     {(i.description||i.issuedAt)&&<span className={styles.rowMeta}>{[i.description?w.invoice+" "+i.ref:"",i.issuedAt?portalTime(i.issuedAt,lang,c.zone):""].filter(Boolean).join(" · ")}</span>}
     {i.status==="PAID"&&i.receiptRef&&<span className={styles.rowMeta}><Receipt aria-hidden="true"/> {w.receiptRef} {i.receiptRef} · {w.receiptDesk}</span>}
    </div>
   </li>)}</ul>
   {unpaid.length>0&&<div className={styles.panel}>
    <Field label={t.invoice} lang={lang}><select value={inv} onChange={e=>setInv(e.target.value)}><option value="">{t.choose}</option>
     {unpaid.map(i=><option key={i.ref} value={i.ref}>{describe(i)}</option>)}</select></Field>
    <div className={styles.buttons}>
     <button type="button" className="button-primary" disabled={c.busy||c.offline||inv.length<3} onClick={async()=>{
      if(await c.act("bills/pay",{},{invoice:inv,subject:c.subject||undefined})){setPaidRef(inv);setInv("");void b.reload(true);}}}><CreditCard aria-hidden="true"/>{t.startPayment}</button>
    </div>
   </div>}
   {paidRef&&<p role="status" className={styles.note}>{w.paymentStarted.replace("{ref}",paidRef)}</p>}
  </>)}
 </div>;
}

/* ---------- S09 ---------- */
type Prefs={subject:string;preferences:{languageCode:string;channels:string[];privacyFlags:string[];version:number}|null};
type Corr={id:string;targetRef:string;statementText?:string|null;status:string;resolutionCode:string|null};
const CHANNEL_OPTIONS=[
 {code:"PORTAL_INBOX",en:"Messages in this portal",fr:"Messages dans ce portail"},
 {code:"SMS",en:"Text messages (SMS)",fr:"SMS"},
 {code:"EMAIL",en:"Email reminders",fr:"Rappels par e-mail"},
 {code:"VOICE_CALL",en:"Automated phone call",fr:"Appel téléphonique automatique"},
];
const PRIVACY_OPTIONS=[
 {code:"HIDE_SENSITIVE_PREVIEW",en:"Hide medical details in notification previews",fr:"Masquer les détails médicaux dans les aperçus de notification"},
 {code:"MASK_NOTIFICATION_DETAILS",en:"Hide the name of the clinic in text messages and emails",fr:"Masquer le nom du service dans les SMS et les e-mails"},
 {code:"REQUIRE_PROXY_ALERT",en:"Tell me when someone acting for me opens my record",fr:"M’avertir lorsqu’une personne agissant pour moi ouvre mon dossier"},
 {code:"SHARE_CARE_SUMMARY",en:"Share my care summary when I am referred to another service",fr:"Partager mon résumé de soins lorsque je suis orienté vers un autre service"},
];
function S09({c}:{c:Ctx}){
 const {t,w,lang}=c;const p=useLoad<Prefs>("preferences",c.subject);const cl=useLoad<Corr[]>("corrections",c.subject);
 // A correction starts from an item the patient was shown: the released record items are the only choices.
 const rec=useLoad<RecordView>("record",c.subject);
 const items=rec.data?.items??[];
 const itemTitle=(ref:string)=>{const i=items.find(x=>x.resourceRef===ref);return i?(i.title||humanize(i.category||"")||w.recordItem)+" · "+portalTime(i.releasedAt,lang,c.zone):w.recordItem;};
 const [prefLang,setPrefLang]=useState("");
 const [channels,setChannels]=useState<string[]>([]);
 const [privacyFlags,setPrivacyFlags]=useState<string[]>([]);
 const [g,setG]=useState({target:c.correctionTarget,statement:""});const [errors,setErrors]=useState<Errors>({});
 const baseline=p.data?.preferences;
 const sameList=(a:string[],b:string[])=>a.length===b.length&&a.every((v,i)=>v===b[i]);
 const preferenceDirty=!!p.data&&(prefLang!==(baseline?.languageCode??"")||!sameList(channels,baseline?.channels??[])||!sameList(privacyFlags,baseline?.privacyFlags??[]));
 usePortalDraft(c,preferenceDirty||!!g.statement);
 useAutoRefresh(()=>cl.reload(true));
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
  <div className={styles.stack}>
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
    </FormSection>
    <FormSection legend={t.channels}>
     {[...CHANNEL_OPTIONS,...extraChannels.map(code=>({code,en:humanize(code),fr:humanize(code)}))].map(opt=>
      <CheckField key={opt.code} label={opt[lang]} lang={lang} checked={channels.includes(opt.code)} onChange={on=>toggleItem(channels,setChannels,opt.code,on)}/>)}
     <FormError message={errors.channels}/>
    </FormSection>
    <FormSection legend={t.privacy}>
     {[...PRIVACY_OPTIONS,...extraPrivacy.map(code=>({code,en:humanize(code),fr:humanize(code)}))].map(opt=>
      <CheckField key={opt.code} label={opt[lang]} lang={lang} checked={privacyFlags.includes(opt.code)} onChange={on=>toggleItem(privacyFlags,setPrivacyFlags,opt.code,on)}/>)}
     <FormError message={errors.privacy}/>
    </FormSection>
    <FormActions primary={t.save} icon={<Save aria-hidden="true"/>} busy={c.busy} busyLabel={t.busy} disabled={c.offline}/>
   </form>}
  </div>
  <div className={styles.stack}>
   <form className="form-stack" noValidate onSubmit={async e=>{e.preventDefault();
    const bad:Errors={};
    if(!items.some(i=>i.resourceRef===g.target))bad.target=w.needItem;
    if(g.statement.trim().length<3||g.statement.length>2000)bad.statement=w.needStatement;
    setErrors(bad);if(Object.keys(bad).length)return;
    if(await c.act("corrections",{subject:c.subject||null,targetRef:g.target,statementText:g.statement.trim()})){setG({target:"",statement:""});c.setCorrectionTarget("");void cl.reload(true);}}}>
    <FormSection legend={t.correction} note={t.correctionNote}>
     <StateView phase={rec.phase} code={rec.code} t={t} onRetry={()=>void rec.reload()}/>
     {rec.phase==="ready"&&items.length===0&&<StateMessage kind="empty" message={w.noItems}/>}
     <Field label={t.target} lang={lang} required error={errors.target}><select value={g.target} disabled={rec.phase!=="ready"||items.length===0} onChange={e=>setG(x=>({...x,target:e.target.value}))}>
      <option value="">{t.choose}</option>
      {items.map(i=><option key={i.releaseId} value={i.resourceRef}>{itemTitle(i.resourceRef)}</option>)}</select></Field>
     <Field label={t.statement} lang={lang} required error={errors.statement}><textarea rows={5} maxLength={2000} value={g.statement} onChange={e=>setG(x=>({...x,statement:e.target.value}))}/></Field>
    </FormSection>
    <FormActions primary={t.submitCorrection} primaryClassName="button-secondary" icon={<Send aria-hidden="true"/>} busy={c.busy} busyLabel={t.busy} disabled={c.offline||rec.phase!=="ready"||items.length===0}/>
   </form>
   <section className={styles.stack} aria-labelledby="pp-corrections">
    <h2 id="pp-corrections">{t.corrections}</h2>
    <StateView phase={cl.phase} code={cl.code} t={t} onRetry={()=>void cl.reload()}/>
    {cl.phase==="ready"&&cl.data&&(cl.data.length===0?<StateMessage kind="empty" message={w.correctionsEmpty}/>:
     <ul className={styles.rows}>{cl.data.map(x=><li key={x.id} className={styles.row}><div className={styles.rowMain}>
      <span className={styles.rowTitle}>{itemTitle(x.targetRef)}<Badge tone={x.status==="ACCEPTED"?"good":x.status==="DECLINED"?"warning":"info"}>{statusWord(x.status,lang)}</Badge></span>
      {x.statementText&&<span className={styles.pre}>{x.statementText}</span>}
      {x.resolutionCode&&<span className={styles.rowMeta}>{humanize(x.resolutionCode)}</span>}</div></li>)}</ul>)}
   </section>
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
 const t=pdict[lang],w=WORDS[lang];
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
 const [menuOpen,setMenuOpen]=useState(false);
 useEffect(()=>{if(initial!==screenRef.current)guardLeave(()=>setScreen(initial));},[initial,guardLeave]);
 // Only a non-sensitive task ID is encoded in the URL. Patient/proxy scope is never a URL value.
 useEffect(()=>{
  const sync=()=>{
   const targetUrl=window.location.pathname+window.location.search+window.location.hash;
   const part=patientTabForHref(targetUrl)??initial;
   const next=SCREENS.includes(part as Screen)?part as Screen:"S01";
   const commit=()=>{forms.current.clear();commandEpoch.current++;if(next!==screenRef.current){lost.current=false;setScopeLoss(null);}setScreen(next);acceptedURL.current=targetUrl;};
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
  setMenuOpen(false);
  if(next===screenRef.current)return;
  guardLeave(()=>{
   // A new screen asks again: a closed portal is shown only while the next answer still says so.
   forms.current.clear();commandEpoch.current++;lost.current=false;setScopeLoss(null);setScreen(next);
   const u=new URL(window.location.href);
   u.pathname=screenPath("M18-"+next);u.searchParams.delete("screen");
   window.history.pushState(null,"",u.pathname+u.search+u.hash);acceptedURL.current=u.pathname+u.search+u.hash;
   window.dispatchEvent(new Event("medicuria:navigation-change"));
  });
 },[guardLeave]);
 const [subject,setSubject]=useState("");
 const [reschedule,setReschedule]=useState<RescheduleDraft|null>(null);
 const [correctionTarget,setCorrectionTarget]=useState("");
 const [busy,setBusy]=useState(false);const [message,setMessage]=useState<ReactNode>("");
 const [offline,setOffline]=useState(false);
 const [epoch,setEpoch]=useState(0),[scopeLoss,setScopeLoss]=useState<number|null>(null);const lost=useRef(false);
 const scopeLost=useCallback((status:number)=>{if(lost.current)return;lost.current=true;commandEpoch.current++;forms.current.clear();setSubject("");setMessage("");setScopeLoss(status);setEpoch(value=>value+1);},[]);
 useEffect(()=>{
  const sync=()=>setOffline(typeof navigator!=="undefined"&&navigator.onLine===false);
  sync();window.addEventListener("online",sync);window.addEventListener("offline",sync);
  return ()=>{window.removeEventListener("online",sync);window.removeEventListener("offline",sync);};
 },[]);
 const intent=useRef<{sig:string;key:string}|null>(null);
 const act=useCallback(async(route:string,body:object,query?:Record<string,string|undefined>)=>{
  if(pending.current||lost.current)return false;const ticket=commandEpoch.current;pending.current=true;
  setBusy(true);setMessage("");
  try{
   // One Idempotency-Key per intent (audit SY-12): a retry of the same route, query and body after a lost answer reuses it.
   const sig=route+"|"+JSON.stringify(query??{})+"|"+JSON.stringify(body);
   if(!intent.current||intent.current.sig!==sig)intent.current={sig,key:uuidV4()};
   const r=await pcall<{status?:string}>("POST",route,{body,query,key:intent.current.key});
   if(!alive.current||ticket!==commandEpoch.current)return false;
   if(!r.ok){if(losesScope(r)){scopeLost(r.status);return false;}const f:Failure=r;setMessage(f.code==="thread_team_mismatch"?t.teamMismatch:serverMessage(f.code,lang));return false;}
   intent.current=null;setMessage(t.ok);return true;
  }finally{pending.current=false;if(alive.current)setBusy(false);}
 },[t,lang,scopeLost]);
 /** Only a person the hospital granted access to (listed by the portal service) can be chosen; there is no typed reference. */
 const applySubject=(nextValue:string)=>{
  const v=nextValue.trim();
  if(v&&(!UUID.test(v)||!proxyList.some(p=>p.patientId.toLowerCase()===v.toLowerCase()))){setMessage(t.invalid);return;}
  if(v===subject)return;
  guardLeave(()=>{forms.current.clear();commandEpoch.current++;lost.current=false;setScopeLoss(null);setEpoch(value=>value+1);setSubject(v);setCorrectionTarget("");setMessage("");});
 };
 // Sign-out expires the patient cookie on the server side of this site, then leaves the portal. Unsent work is asked about first.
 const [leaving,setLeaving]=useState(false);
 const executeSignOut=async()=>{
  if(leaving)return;
  setLeaving(true);setMessage("");
  let done=false;
  try{
   const response=await fetch("/api/patient-portal/patient-logout",{method:"POST",cache:"no-store",credentials:"same-origin",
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
 // The portal service names only the relationship; a name is shown when the hospital supplies one.
 const proxyName=(p:ProxySubject)=>p.displayName||(p.relationship?humanize(p.relationship):w.otherPerson);
 const c:Ctx={t,w,lang,zone,subject,busy,offline,reschedule,setReschedule,correctionTarget,setCorrectionTarget,act,go:navigate,guardLeave,registerDraft,scopeLost:scopeFailure,message};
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
    <button type="button" data-action="patient-sign-out" disabled={busy||leaving} onClick={signOut}><LogOut aria-hidden="true"/>{t.signOut}</button>
   </div>
  </div>
  <div className={styles.menuBar}>
   <button type="button" aria-expanded={menuOpen} aria-controls="pp-menu" disabled={busy} onClick={()=>setMenuOpen(open=>!open)}>{menuOpen?<X aria-hidden="true"/>:<Menu aria-hidden="true"/>}{w.menu}: {t.nav[screen]}</button>
  </div>
  <nav id="pp-menu" aria-label={t.title} data-open={menuOpen}><ul className={styles.nav}>{SCREENS.map(s=>{const Icon=NAV_ICON[s];return <li key={s}>
   <button type="button" className={styles.navItem} aria-current={s===screen?"page":undefined} disabled={busy} onClick={()=>navigate(s)}><Icon aria-hidden="true"/><span>{t.nav[s]}</span></button></li>;})}</ul></nav>
  <h1>{t.nav[screen]}</h1>
  <div className={styles.subject}>
   <div className={styles.subjectRow}>
    <p role="status" className={styles.who}><UserCheck aria-hidden="true"/><span>{t.actingFor}: <strong>{subject?(activeProxy?proxyName(activeProxy):w.otherPerson):t.myself}</strong>{subject?" — "+t.actingBanner:""}</span></p>
    {(proxyList.length>0||subject)&&<div className={styles.buttons}>
     <button type="button" aria-pressed={!subject} disabled={busy} onClick={()=>applySubject("")}><UserCheck aria-hidden="true"/>{t.myself}</button>
     {proxyList.map(p=><button key={p.patientId} type="button" aria-pressed={subject.toLowerCase()===p.patientId.toLowerCase()} disabled={busy} onClick={()=>applySubject(p.patientId)}><Users aria-hidden="true"/>{proxyName(p)}{p.displayName&&p.relationship?" · "+humanize(p.relationship):""}</button>)}
    </div>}
   </div>
  </div>
  {offline&&<p role="alert" className={styles.banner} data-tone="danger">{t.offline}</p>}
  {message&&<p role={message===t.ok?"status":"alert"} aria-live="polite" className={styles.banner} data-tone={message===t.ok?"good":"danger"}>{message}</p>}
  {scopeLoss!==null?<StateView phase={scopeLoss===401?"signin":"forbidden"} code="" t={t} onRetry={()=>{if(pending.current)return;lost.current=false;setScopeLoss(null);setEpoch(value=>value+1);}}/>:<ScopeLossContext.Provider value={scopeFailure}><fieldset disabled={busy} className={styles.body}><div key={screen+subject+epoch}>{body}</div></fieldset></ScopeLossContext.Provider>}
  <ConfirmDialog
   open={Boolean(pendingLeave)}
   lang={lang}
   tone="danger"
   title={w.unsentTitle}
   message={w.unsentBody}
   confirmLabel={w.discard}
   cancelLabel={w.keep}
   onCancel={()=>setPendingLeave(null)}
   onConfirm={()=>{const next=pendingLeave;setPendingLeave(null);next?.run();}}
  />
 </section>;
}
