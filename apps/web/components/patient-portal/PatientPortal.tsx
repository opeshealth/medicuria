"use client";
/** The patient's own pages: appointments, messages, bills, health record and requests. Only what the hospital has released is shown, and times
   are in the hospital's time zone. */
import {DateInput} from "../ui/DateInput";
import {uuidV4} from "../../lib/uuid";
import {screenPath,patientTabForHref} from "../../lib/app-shell/workforce-routes.mjs";

import {usePortalLocale} from "./use-portal-locale";
import {setShellLang} from "../../lib/app-shell/lang-sync";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {useCallback,useEffect,useRef,useState,type ReactNode} from "react";
import {pcall,classify,losesScope,UUID,CODE,type Failure} from "../../lib/patient-portal/patient-client";
import {pdict,type Locale} from "../../lib/patient-portal/patient-i18n";
import {portalTime,portalZone,wallToInstant} from "../../lib/patient-portal/portal-time.mjs";
import styles from "./portal-drawn.module.css";
import {QueueCallBanner} from "./QueueCallBanner";
import {Dw20} from "../drawn/Dw20";
import {ConfirmDialog,InFrontDialog,isoToFacilityInput} from "../dashboards/kit";
import {usePreview} from "../drawn-support/DualPreview";
import {humanize,portalMoney,statusWord,toCode,type CurrencyName} from "../../lib/patient-portal/words";
import {serverMessage} from "../../lib/clinical/server-message";
import {LogOut,Search,CalendarDays,MailOpen,FileText,Settings,type LucideIcon} from "lucide-react";
import {Bars,Btn,Card,CheckBox,DrawnForm,Empty,FormField,Head,Ico,Kpis,ListCard,Pill,Rule,Timeline,type Tone} from "./portal-kit";
import {ScopeLossContext,StateView,dayTime,useLoad,usePortalDraft,csv,type Ctx,type Errors,type RescheduleDraft} from "./portal-core";
import {RecordFrame} from "./portal-record";
import {NEW_SCREEN_NAMES,MENU_ICON,PATIENT_MENU,PROXY_MENU,X,screenName,screenSub,type Screen} from "./portal-text";
import {SCareScreen,SFamilyScreen,SHelpScreen,SNoticesScreen,SReportsScreen} from "./PortalMore";
import {SProfileScreen} from "./PortalProfile";
import {PortalThreadFiles} from "./PortalThreadFiles";

export type {Screen};
const SCREENS:Screen[]=["S01","S02","S03","S04","S05","S06","S08","S09","care","family","reports","notices","help"];

/* Words of the old screens that the shared portal dictionary does not hold. */
const WORDS={
 en:{menu:"Menu",open:"Open",unsentTitle:"Unsent changes",unsentBody:"Leave this page and lose what you have not sent?",discard:"Leave and discard",keep:"Keep editing",
  labResult:"Lab result",prescription:"Prescription",visitSummary:"Visit summary",document:"Document",noSummary:"The hospital shared this document without a written summary. Its details are below.",
  recordEmpty:"No result or document has been shared with you yet.",appointmentsEmpty:"You have no appointments.",threadsEmpty:"You have no conversations yet.",billsEmpty:"You have no invoices.",
  amount:"Amount",noAmount:"Amount not available",paymentStarted:"Payment started for {ref}. The receipt is issued once the hospital confirms the payment; this invoice then shows as paid.",
  receiptRef:"Receipt",payAtCashier:"Payment is made at the cashier. The phone never takes money.",receiptDesk:"Ask the hospital cashier for a printed copy of this receipt.",correctionsEmpty:"You have not asked for any correction.",otherPerson:"Another person (name not available)",
  needItem:"Choose the item from your record.",needStatement:"Say in a few words (at least 3 characters) what is wrong.",noItems:"Nothing has been shared with you yet, so there is nothing to correct.",
  requestsEmpty:"You have not asked for a slot yet.",ofLanguage:"Language",ofChannels:"Contact channel",ofPrivacy:"Privacy preference",noValue:"Not set"},
 fr:{menu:"Menu",open:"Ouvrir",unsentTitle:"Modifications non envoyées",unsentBody:"Quitter cette page et perdre ce que vous n’avez pas envoyé ?",discard:"Quitter sans envoyer",keep:"Continuer la saisie",
  labResult:"Résultat de laboratoire",prescription:"Ordonnance",visitSummary:"Compte rendu de visite",document:"Document",noSummary:"L’hôpital a communiqué ce document sans résumé écrit. Ses détails figurent ci-dessous.",
  recordEmpty:"Aucun résultat ni document ne vous a encore été communiqué.",appointmentsEmpty:"Vous n’avez aucun rendez-vous.",threadsEmpty:"Vous n’avez encore aucune conversation.",billsEmpty:"Vous n’avez aucune facture.",
  amount:"Montant",noAmount:"Montant non disponible",paymentStarted:"Paiement démarré pour {ref}. Le reçu est émis lorsque l’hôpital confirme le paiement ; la facture apparaît alors comme payée.",
  receiptRef:"Reçu",payAtCashier:"Le paiement se fait à la caisse. Le téléphone ne prend jamais d’argent.",receiptDesk:"Demandez une copie imprimée de ce reçu à la caisse de l’hôpital.",correctionsEmpty:"Vous n’avez demandé aucune correction.",otherPerson:"Une autre personne (nom non disponible)",
  needItem:"Choisissez l’élément de votre dossier.",needStatement:"Expliquez en quelques mots (au moins 3 caractères) ce qui est inexact.",noItems:"Rien ne vous a encore été communiqué : il n’y a rien à corriger.",
  requestsEmpty:"Vous n’avez encore demandé aucun créneau.",ofLanguage:"Langue",ofChannels:"Canal de contact",ofPrivacy:"Confidentialité",noValue:"Non renseigné"}
} as const;

type ProxySubject={patientId:string;displayName?:string;relationship?:string};
const toneOfStatus=(s:string|undefined):Tone=>s==="CONFIRMED"||s==="CHECKED_IN"||s==="PAID"||s==="ACCEPTED"?"ok":s==="REQUESTED"||s==="OPEN"?"warn":s==="CANCELLED"||s==="DECLINED"||s==="REJECTED"?"urg":"rou";
const catLabel=(w:(typeof WORDS)[Locale],cat:string|undefined)=>cat==="LAB_RESULT"?w.labResult:cat==="PRESCRIPTION"?w.prescription:cat==="VISIT_SUMMARY"?w.visitSummary:cat?humanize(cat):w.document;
type CodeOptions={phase:import("./portal-core").Phase;code:string;data:string[]|null;reload:()=>Promise<void>};

/** One list of configured codes for a form. A failed read is said as a failure; only a successful empty read says nothing is configured. */
function CodeSelect({c,label,options,value,onChange,error,empty}:{c:Ctx;label:string;options:CodeOptions;value:string;onChange:(v:string)=>void;error?:string;empty:string}){
 const rows=Array.isArray(options.data)?options.data:[],only=rows.length===1?rows[0]:"";
 // A list with one answer is not a question: it is already chosen.
 useEffect(()=>{if(only&&!value)onChange(only);},[only,value]);// eslint-disable-line react-hooks/exhaustive-deps
 return <>
  <FormField label={label} required error={error}>
   <select value={value} required disabled={options.phase!=="ready"} onChange={e=>onChange(e.target.value)}>
    <option value="">{c.t.choose}</option>
    {rows.map(code=><option key={code} value={code}>{humanize(code)}</option>)}
   </select></FormField>
  <StateView phase={options.phase} code={options.code} t={c.t} onRetry={()=>void options.reload()}/>
  {options.phase==="ready"&&rows.length===0&&<p className="fnote" role="status">{empty}</p>}
 </>;
}
/** The outcome of the last action, inside an open dialog (the page banner is behind it). */
function PortalMessage({c}:{c:Ctx}){
 const {message,t}=c;
 return message?<p role={message===t.ok?"status":"alert"} aria-live="polite" className={message===t.ok?"cx-note":"cx-note urg"}>{message}</p>:null;
}
/** A form opened in front of the page, in the drawing's own form markup. */
function FormDialog({c,open,onClose,title,icon,dirty,children}:{c:Ctx;open:boolean;onClose:()=>void;title:string;icon:LucideIcon;dirty?:boolean;children:ReactNode}){
 return <InFrontDialog open={open} onClose={onClose} lang={c.lang} busy={c.busy} dirty={dirty} icon={icon} initialFocus="close" title={title}>
  <Dw20><PortalMessage c={c}/>{children}</Dw20>
 </InFrontDialog>;
}
const reasonOk=(v:string)=>v.trim().length>=3;

/** Asks a page of the portal to open its form for a new entry at once. */
const NEW_FORM="new";

/* ---------- S01 ---------- */
type Home={subject:string|null;proxySubjects?:ProxySubject[];sections:Record<string,{allowed:boolean;count?:number;reason?:string}>};
const HOME_ORDER=["MANAGE_APPOINTMENTS","SEND_MESSAGES","VIEW_RECORD","MANAGE_PREFERENCES"];
const HOME_TARGET:Record<string,Screen>={MANAGE_APPOINTMENTS:"S04",SEND_MESSAGES:"S05",VIEW_RECORD:"S02",MANAGE_PREFERENCES:"S09"};
/** Home: what waits for the patient first, then the other pages, and the latest notices. */
function S01({c}:{c:Ctx}){
 const {t,x}=c;const h=useLoad<Home>("home",c.subject);
 const th=useLoad<Thread[]>("threads",c.subject),ap=useLoad<Appt[]>("appointments",c.subject),bl=useLoad<Bills>("bills",c.subject);
  const feed=useLoad<{id:string;kind:string;text:string;at:string}[]>("notices",c.subject);
 useAutoRefresh(()=>{void h.reload(true);void th.reload(true);void ap.reload(true);void bl.reload(true);});
 // What is waiting comes first, then the rest in a fixed order. Each line opens its own page.
 const rank=(k:string)=>{const i=HOME_ORDER.indexOf(k);return i<0?HOME_ORDER.length:i;};
 const waiting=(v:{allowed:boolean;count?:number})=>Number(v.allowed&&(v.count||0)>0);
 const rows=h.data?Object.entries(h.data.sections).sort((a,b)=>waiting(b[1])-waiting(a[1])||rank(a[0])-rank(b[0])):[];
 const tiles=rows.filter(([k,v])=>v.allowed&&HOME_TARGET[k]);
 // The drawing's "Work waiting": what needs this person, from the lists the portal already returns.
 const todo:{key:string;what:string;screen:Screen;item:string;state:ReactNode}[]=[
  ...(th.data??[]).filter(r=>r.unread>0).map(r=>({key:"t"+r.id,what:r.subjectLine,screen:"S05" as Screen,item:r.id,state:<Pill tone="warn">{r.unread} {t.unread}</Pill>})),
  ...(bl.data?.invoices??[]).filter(i=>i.status!=="PAID").map(i=>({key:"b"+i.ref,what:i.description||x.invoice+" "+i.ref,screen:"S08" as Screen,item:i.ref,state:<Pill tone="urg">{i.status?statusWord(i.status,c.lang):"—"}</Pill>})),
  ...(ap.data??[]).filter(a=>UPCOMING.includes(a.status)).map(a=>({key:"a"+a.id,what:humanize(a.serviceCode),screen:"S04" as Screen,item:a.id,state:<Pill tone={toneOfStatus(a.status)}>{statusWord(a.status,c.lang)}</Pill>})),
 ];
 const area=(s:Screen)=>screenName(s,c.lang);
 const bars:[string,number][]=(["S05","S08","S04"] as Screen[]).map(s=>[area(s),todo.filter(r=>r.screen===s).length] as [string,number]).filter(r=>r[1]);
 const first=todo[0];
 return <section aria-labelledby="pp-summary" data-patient-home="">
  {/* The drawing shows no page title: the h1 names the page for whoever hears it. */}
  <h1 className="visually-hidden">{screenName("S01",c.lang)}</h1>
  <div className="hero">
   <div className="greet"><span>{x.welcome}</span><b id="pp-summary">{c.role==="proxy"?x.roleProxy:x.roleName}</b><span>{t.summary}</span></div>
   {first?<Btn primary icon="player-play" label={x.nextItem} onClick={()=>c.go(first.screen,first.item)}/>:<Btn primary icon="player-play" label={screenName("S04",c.lang)} onClick={()=>c.go("S04")}/>}
   <Btn icon="home" label={screenName("care",c.lang)} onClick={()=>c.go("care")}/>
   {/* The three things patients come for: a booking form, the results, a message form. One press opens each. */}
   <Btn icon="calendar-plus" label={x.askSlot} onClick={()=>c.go("S03",NEW_FORM)}/>
   <Btn icon="file-text" label={screenName("S02",c.lang)} onClick={()=>c.go("S02")}/>
   <Btn icon="messages" label={x.write} onClick={()=>c.go("S05",NEW_FORM)}/>
  </div>
  <QueueCallBanner lang={c.lang} subject={c.subject} notHere={t.queueNotHere}/>
  <StateView phase={h.phase} code={h.code} t={t} onRetry={()=>void h.reload()}/>
  {h.phase==="ready"&&h.data&&<>
   <Kpis label={t.summary} items={[{key:"wait",label:x.waitingForMe,value:todo.length,icon:"clock",tone:todo.length?"warn":undefined,onClick:first?()=>c.go(first.screen,first.item):undefined},
    ...tiles.map(([k,v])=>({key:k,label:(t.sections as Record<string,string>)[k]||humanize(k),value:(v.count||0)>0?v.count:x.nothingWaiting,icon:MENU_ICON[HOME_TARGET[k]],tone:(v.count||0)>0?"warn" as const:undefined,onClick:()=>c.go(HOME_TARGET[k])}))]}/>
   {rows.filter(([k,v])=>!v.allowed||!HOME_TARGET[k]).map(([k,v])=>{const label=(t.sections as Record<string,string>)[k]||humanize(k);
    return <p key={k} className="crumb">{label}: {t.notAvailable}{v.reason?" ("+humanize(v.reason)+")":""}</p>;})}
  </>}
  <div className="stack">
   <Card title={x.workWaiting}>{bl.code==="billing_unavailable"&&<p className="crumb" data-bills="not-here">{t.billsNotHere}</p>}{todo.length?<div className="cx-tb"><table className="list-rows" aria-label={x.workWaiting}>
    <thead><tr><th scope="col">{x.what}</th><th scope="col">{x.where}</th><th scope="col">{x.state}</th><th scope="col"><span className="visually-hidden">{x.open}</span></th></tr></thead>
    <tbody>{todo.slice(0,8).map(r=><tr key={r.key}><td data-l={x.what}><div><b>{r.what}</b></div></td><td data-l={x.where}><div>{area(r.screen)}</div></td><td data-l={x.state}><div>{r.state}</div></td>
     <td><div><Btn label={x.open} icon="eye" onClick={()=>c.go(r.screen,r.item)}/></div></td></tr>)}</tbody></table></div>:<Empty>{x.nothingWaiting}</Empty>}</Card>
   <div className="grid2">
    <Card title={x.waitingByArea}><Bars rows={bars} empty={x.nothingWaiting}/></Card>
    <Card title={x.latestActivity}><StateView phase={feed.phase} code={feed.code} t={t} onRetry={()=>void feed.reload()}/>
     {feed.phase==="ready"&&<Timeline empty={x.nothingWaiting} events={(feed.data??[]).slice(0,5).map(n=>({key:n.id,what:humanize(n.kind),small:portalTime(n.at,c.lang,c.zone),note:humanize(n.text)}))}/>}</Card>
   </div>
  </div>
 </section>;
}

/* ---------- S02 ---------- */
type RecordItem={releaseId:string;resourceRef:string;releasedAt:string;category?:string;title?:string;summary?:string};
type RecordView={items:RecordItem[]};
type Corr={id:string;targetRef:string;statementText?:string|null;status:string;resolutionCode:string|null};
type OpenedRecord={summary?:string;category?:string;page?:string;language?:string;details?:Record<string,unknown>};
/** My record: only what the hospital has released, with the way to ask for a correction. */
function S02({c}:{c:Ctx}){
 const {t,x,lang}=c;const w=WORDS[lang];const r=useLoad<RecordView>("record",c.subject);const cl=useLoad<Corr[]>("corrections",c.subject);
 useAutoRefresh(()=>{void r.reload(true);void cl.reload(true);});
 const [sel,setSel]=useState(()=>c.takeKey("S02"));const [opened,setOpened]=useState<OpenedRecord|null>(null);const [msg,setMsg]=useState("");
 const [formItem,setFormItem]=useState<RecordItem|null>(null);const [reason,setReason]=useState("");const [err,setErr]=useState("");usePortalDraft(c,!!reason);
 const items=r.data?.items??[];
 const titleOf=(i:RecordItem)=>i.title||catLabel(w,i.category);
 useEffect(()=>{c.index("S02",items.map(i=>({key:i.releaseId,text:titleOf(i)})));// eslint-disable-next-line react-hooks/exhaustive-deps
 },[r.data]);
 const item=items.find(i=>i.releaseId===sel);
 useEffect(()=>{
  setOpened(null);setMsg("");
  if(!item)return;
  let live=true;
  void pcall<Record<string,unknown>>("GET","record/open",{query:{resource:item.resourceRef,subject:c.subject||undefined}}).then(x2=>{
   if(!live)return;
   if(x2.ok){const p=x2.data&&typeof x2.data==="object"?x2.data:{};
    setOpened({category:typeof p.category==="string"?p.category:item.category,summary:typeof p.summary==="string"?p.summary:typeof p.text==="string"?p.text:item.summary,
     page:typeof p.html==="string"?p.html:undefined,language:typeof p.language==="string"?p.language:undefined,details:p});}
   else{if(losesScope(x2))c.scopeLost(x2.status,x2.code);setMsg(serverMessage(x2.code,lang));}
  });
  return()=>{live=false;};// eslint-disable-next-line react-hooks/exhaustive-deps
 },[item?.releaseId,c.subject]);
 const report=async()=>{
  const item=formItem;
  if(!item)return;
  if(!reasonOk(reason)){setErr(w.needStatement);return;}
  if(await c.act("corrections",{subject:c.subject||null,targetRef:item.resourceRef,statementText:reason.trim()})){setReason("");setErr("");setFormItem(null);c.setCorrectionTarget("");void cl.reload(true);}
 };
 // Words given up are gone: they never appear in the form of another document, nor hold the page back as unsent work.
 const form2=<FormDialog c={c} open={formItem!==null} onClose={()=>{setFormItem(null);setReason("");setErr("");c.setCorrectionTarget("");}} title={x.reportMistake+(formItem?" · "+titleOf(formItem):"")} icon={FileText} dirty={!!reason}>
  <DrawnForm okLabel={x.reportMistake} busy={c.busy} disabled={c.offline} error={err} onSubmit={()=>void report()}>
   <FormField label={x.reportReason} required><textarea rows={4} maxLength={2000} value={reason} onChange={e=>{setReason(e.target.value);setErr("");}}/></FormField>
  </DrawnForm></FormDialog>;
 if(sel&&item){
  const mine=(cl.data??[]).filter(q=>q.targetRef===item.resourceRef);
  const details:[string,string][]=[[x.item,titleOf(item)],[x.kind,catLabel(w,item.category)],[x.from,x.hospital],[x.releasedOn,portalTime(item.releasedAt,lang,c.zone)],[x.summary,opened?.summary||"—"]];
  return <>
   <RecordFrame c={c} backLabel={screenName("S02",lang)} onBack={()=>setSel("")} id={item.releaseId.slice(0,8).toUpperCase()} title={titleOf(item)} icon="file-text" status={<Pill tone="ok">{x.active}</Pill>}
    actions={<Btn label={x.reportMistake} icon="pencil" onClick={()=>{c.setCorrectionTarget(item.resourceRef);setFormItem(item);}}/>} details={details}
    extra={<>{msg&&<p role="alert" className="cx-note urg">{msg}</p>}{opened&&!opened.summary&&!opened.page&&<p className="fnote">{w.noSummary}</p>}
     {/* The signed page as it was signed. The empty sandbox lets it run nothing and reach nothing. */}
     {opened?.page&&<iframe className={styles.page} title={titleOf(item)} lang={opened.language} sandbox="" referrerPolicy="no-referrer" srcDoc={opened.page}/>}</>}
    history={<Timeline empty={x.nothingRecorded} events={[{key:"rel",what:x.releasedOn,small:portalTime(item.releasedAt,lang,c.zone)},
     ...mine.map(q=>({key:q.id,what:x.reportMistake,small:statusWord(q.status,lang),note:q.statementText||undefined}))]}/>}/>
   {form2}
  </>;
 }
 const kindOf=(i:RecordItem)=>catLabel(w,i.category);
 return <>
  <Head icon="file-text" title={screenName("S02",lang)} sub={screenSub("S02",lang)}/>
  <Rule title={x.rule}>{x.recordNote} {t.limits}</Rule>
  <StateView phase={r.phase} code={r.code} t={t} onRetry={()=>void r.reload()}/>
  {r.phase==="ready"&&r.data&&<ListCard rows={items} rowKey={i=>i.releaseId} text={i=>titleOf(i)+" "+kindOf(i)} chipOf={()=>({key:"ACTIVE",label:x.active})}
   tableLabel={screenName("S02",lang)} exportName="health-record" emptyText={w.recordEmpty} t={{all:x.all,search:x.search,sort:x.sort,asListed:x.asListed,byName:x.byName,nothing:x.nothing,export:x.export,printList:x.printList}}
   plain={i=>[titleOf(i),kindOf(i),x.hospital,x.active]} onPrint={(columns,rows)=>c.print({title:screenName("S02",lang),table:{columns,rows}})}
   columns={[{label:x.item,render:i=><><b>{titleOf(i)}</b><small>{portalTime(i.releasedAt,lang,c.zone)}</small></>},{label:x.kind,render:kindOf},{label:x.from,render:()=>x.hospital},
    {label:x.state,render:()=><Pill tone="ok">{x.active}</Pill>},
    {label:"",render:i=><div className="cx-row"><Btn label={x.open} icon="eye" onClick={()=>setSel(i.releaseId)}/><Btn label={x.reportMistake} icon="pencil" onClick={()=>{c.setCorrectionTarget(i.resourceRef);setFormItem(i);}}/></div>}]}/>}
  {form2}
 </>;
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
 const labels=SLOT_TEXT[lang];if(!Array.isArray(rows))return <p className="cx-note urg" role="alert">{labels.unsupported}</p>;
 if(!rows.length)return <Empty icon="calendar">{labels.empty}</Empty>;
 return <div>{rows.map((row,index)=>{
  const bad=<p key={index} className="cx-note urg" role="alert">{labels.unsupported}</p>;
  if(!row||typeof row!=="object"||Array.isArray(row))return bad;
  const r=row as Record<string,unknown>;
  const start=r.startsAt??r.starts_at,end=r.endsAt??r.ends_at,from=slotTime(start),until=slotTime(end);
  if(!from||!until||until<=from||r.resourceId!==undefined&&(typeof r.resourceId!=="string"||!UUID.test(r.resourceId)))return bad;
  const startStr=String(start),endStr=String(end);
  const isSelected=selectedStart===startStr;
  return <div key={index} className={styles.slot+(isSelected?" "+styles.slotSelected:"")} data-selected={isSelected||undefined}>
   <span>{labels.start} <strong><time dateTime={startStr}>{portalTime(from,lang,zone)}</time></strong> · {labels.end} <time dateTime={endStr}>{portalTime(until,lang,zone)}</time></span>
   {onSelect&&<Btn label={isSelected?labels.selected:labels.select} icon="check" pressed={isSelected} onClick={()=>onSelect(startStr,endStr)}/>}
  </div>;
 })}</div>;
}

/* ---------- S03 ---------- */
function S03({c}:{c:Ctx}){
 const {t,x,lang}=c;
 const split=(iso:string|null|undefined)=>{const v=iso?isoToFacilityInput(iso):"";return v?v.split("T"):["",""];};
 const [open,setOpen]=useState(()=>!!c.reschedule||c.takeKey("S03")===NEW_FORM);
 const [f,setF]=useState(()=>({service:c.reschedule?.serviceCode??"",day:"",from:"",to:"",location:c.reschedule?.locationRef??""}));
 const [selectedSlotIso,setSelectedSlotIso]=useState("");
 const [slots,setSlots]=useState<{phase:import("./portal-core").Phase;code:string;rows:unknown}|null>(null);
 const [errors,setErrors]=useState<Errors>({});
 const services=useLoad<string[]>("appointments/services",c.subject);
 const list=useLoad<Appt[]>("appointments",c.subject);
 useAutoRefresh(()=>list.reload(true));
 // The service alone is no work to lose: it is often the only one and chosen for the person.
 const begun=Object.entries(f).some(([k,v])=>k!=="service"&&!!v);
 const saved=usePortalDraft(c,begun);
 useEffect(()=>{
  if(!c.reschedule)return;
  setOpen(true);setF(v=>({...v,service:c.reschedule?.serviceCode??v.service,location:c.reschedule?.locationRef??v.location}));
 },[c.reschedule]);
 const set=(k:keyof typeof f)=>(v:string)=>setF(v2=>({...v2,[k]:v}));
 // The window is typed in the hospital's time (facility zone), not the device's.
 const at=(day:string,time:string)=>day&&time?wallToInstant(day+"T"+time,c.zone):null;
 const valid=()=>{
  const e:Errors={},from=at(f.day,f.from),to=at(f.day,f.to),location=f.location.trim();
  if(!CODE.test(f.service))e.service=t.needChoice;
  if(!f.day)e.day=t.needTime;
  if(!from)e.from=t.needTime;
  if(!to)e.to=t.needTime;else if(from&&to.getTime()<=from.getTime())e.to=t.laterTime;
  if(location&&(location.length<3||location.length>160))e.location=t.needReference;
  setErrors(e);return Object.keys(e).length===0;
 };
 const checkSlots=async()=>{
  if(!valid())return;
  setSlots({phase:"loading",code:"",rows:[]});
  const r=await pcall<unknown>("GET","appointments/slots",{query:{service:f.service,from:at(f.day,f.from)!.toISOString(),to:at(f.day,f.to)!.toISOString(),subject:c.subject||undefined}});
  if(!r.ok&&losesScope(r))c.scopeLost(r.status,r.code);
  setSlots(r.ok?{phase:"ready",code:"",rows:r.data}:{phase:classify(r),code:r.code,rows:[]});
 };
 // A request given up is gone: the next booking starts empty, and an appointment that was to be moved is no longer named in it.
 const close=()=>{setOpen(false);setErrors({});c.setReschedule(null);setF({service:"",day:"",from:"",to:"",location:""});setSelectedSlotIso("");setSlots(null);};
 const submit=async()=>{
  if(!valid())return;
  if(await c.act("appointments",{subject:c.subject||null,serviceCode:f.service,locationRef:f.location.trim()||null,
   windowStart:at(f.day,f.from)!.toISOString(),windowEnd:at(f.day,f.to)!.toISOString(),contactChannel:null})){saved();c.setReschedule(null);setF({service:"",day:"",from:"",to:"",location:""});setSelectedSlotIso("");setSlots(null);setOpen(false);void list.reload(true);}
 };
 const requests=(list.data??[]).filter(a=>a.status==="REQUESTED"||a.status==="DECLINED"||a.windowStart);
 const w=WORDS[lang];
 // The hospital switched patient requests off (portal setting patientAppointmentRequests): the service then lists nothing to ask for.
 const notTaken=services.phase==="ready"&&(services.data??[]).length===0;
 return <>
  <Head icon="calendar-plus" title={screenName("S03",lang)} sub={screenSub("S03",lang)} actions={<Btn primary icon="plus" label={x.askSlot} disabled={notTaken} onClick={()=>setOpen(true)}/>}/>
  {notTaken&&<div role="status" className="cx-note" data-requests-not-taken=""><Ico name="info"/><span>{t.noServices}</span></div>}
  <Rule title={x.rule}>{t.confirmNote}</Rule>
  <StateView phase={list.phase} code={list.code} t={t} onRetry={()=>void list.reload()}/>
  {list.phase==="ready"&&<ListCard rows={requests} rowKey={a=>a.id} text={a=>humanize(a.serviceCode)+" "+statusWord(a.status,lang)} chipOf={a=>({key:a.status,label:statusWord(a.status,lang)})}
   tableLabel={x.bookingList} exportName="booking-requests" emptyText={w.requestsEmpty} t={{all:x.all,search:x.search,sort:x.sort,asListed:x.asListed,byName:x.byName,nothing:x.nothing,export:x.export,printList:x.printList}}
   plain={a=>[humanize(a.serviceCode),dayTime(a.startsAt??a.windowStart,lang,c.zone).day,dayTime(a.startsAt??a.windowStart,lang,c.zone).time,statusWord(a.status,lang)]}
   onPrint={(columns,rows)=>c.print({title:screenName("S03",lang),table:{columns,rows}})}
   columns={[{label:x.apptService,render:a=><b>{humanize(a.serviceCode)}</b>},{label:x.day,render:a=>dayTime(a.startsAt??a.windowStart,lang,c.zone).day},{label:x.time,render:a=>dayTime(a.startsAt??a.windowStart,lang,c.zone).time},
    {label:x.state,render:a=><Pill tone={toneOfStatus(a.status)}>{statusWord(a.status,lang)}</Pill>},{label:"",render:a=><Btn label={x.open} icon="eye" onClick={()=>c.go("S04",a.id)}/>}]}/>}
  <FormDialog c={c} open={open} onClose={close} title={x.askSlot} icon={CalendarDays} dirty={begun}>
   {c.reschedule&&<div role="status" className="cx-note"><Ico name="info"/><span>{t.appointments}: <strong>{humanize(c.reschedule.serviceCode)}</strong>{c.reschedule.startsAt?" · "+portalTime(c.reschedule.startsAt,lang,c.zone):""}</span></div>}
   <DrawnForm okLabel={x.save} busy={c.busy} disabled={c.offline} onSubmit={()=>void submit()} intro={c.zone?t.zoneNote.replace("{zone}",c.zone):t.zoneUnset}>
    <CodeSelect c={c} label={x.service} options={services} value={f.service} onChange={set("service")} error={errors.service} empty={t.noServices}/>
    <FormField label={x.day} required error={errors.day}><DateInput type="date" value={f.day} onChange={e=>{setSelectedSlotIso("");set("day")(e.target.value);}}/></FormField>
    <FormField label={x.time} required error={errors.from}><input type="time" value={f.from} onChange={e=>{setSelectedSlotIso("");set("from")(e.target.value);}}/></FormField>
    <FormField label={x.latest} required error={errors.to}><input type="time" value={f.to} onChange={e=>{setSelectedSlotIso("");set("to")(e.target.value);}}/></FormField>
    <FormField label={x.telephone}><input type="tel" disabled aria-describedby="pp-book-nc"/></FormField>
    <FormField label={x.reason}><textarea rows={3} disabled aria-describedby="pp-book-nc"/></FormField>
    <p id="pp-book-nc" className="fnote">{x.bookingNote}</p>
    <FormField label={t.location+" ("+t.locationHint+")"} error={errors.location}><input value={f.location} maxLength={160} autoComplete="off" onChange={e=>set("location")(e.target.value)}/></FormField>
    <div className="cx-row"><Btn label={x.slotsCheck} icon="search" onClick={()=>void checkSlots()} disabled={c.busy||c.offline}/></div>
    {slots&&<div aria-labelledby="pp-slots" role="group"><h3 id="pp-slots">{x.slotsFound}</h3>
     <StateView phase={slots.phase} code={slots.code} t={t} onRetry={()=>void checkSlots()}/>
     {slots.phase==="ready"&&<SlotResults rows={slots.rows} lang={lang} zone={c.zone} selectedStart={selectedSlotIso} onSelect={(s,e)=>{
      setSelectedSlotIso(s);const [d1,t1]=split(s),[,t2]=split(e);setF(prev=>({...prev,day:d1,from:t1,to:t2}));setErrors({});}}/>}
    </div>}
   </DrawnForm>
  </FormDialog>
 </>;
}

/* ---------- S04 ---------- */
type Appt={id:string;status:string;createdAt?:string|null;updatedAt?:string|null;serviceCode:string;startsAt:string|null;windowStart?:string|null;windowEnd?:string|null;version:number;locationRef?:string|null;
 preparationRef?:string|null;cancellationPolicyRef?:string|null;declineReason?:string|null;checkinEligible?:boolean};
const UPCOMING=["REQUESTED","CONFIRMED","CHECKED_IN"],CHANGEABLE=["REQUESTED","CONFIRMED"];
/** Appointments: list, detail, request and cancellation. A request is not yet an appointment; the hospital confirms it. */
function S04({c}:{c:Ctx}){
 const {t,x,lang}=c;const w=WORDS[lang];const list=useLoad<Appt[]>("appointments",c.subject);
 const [sel,setSel]=useState(()=>c.takeKey("S04"));const [reason,setReason]=useState("");const [reasonError,setReasonError]=useState("");usePortalDraft(c,!!reason);
 const [dialog,setDialog]=useState<""|"checkin"|"cancel">("");const [ticked,setTicked]=useState(false);
 const [pendingCancel,setPendingCancel]=useState<{id:string;version:number;code:string}|null>(null);
 const detail=useLoad<Appt>("appointments/"+(sel||"none"),c.subject,{},!!sel&&UUID.test(sel));
 const reloadAll=()=>{void list.reload(true);void detail.reload(true);};
 useAutoRefresh(reloadAll);
 const all=list.data??[];
 useEffect(()=>{c.index("S04",all.map(a=>({key:a.id,text:humanize(a.serviceCode)})));// eslint-disable-next-line react-hooks/exhaustive-deps
 },[list.data]);
 const d=detail.data;
 const closeDialog=()=>{setDialog("");setReason("");setReasonError("");setTicked(false);};
 const cancelNow=async(item:{id:string;version:number;code:string})=>{if(await c.act("appointments/"+item.id+"/cancel",{expectedVersion:item.version,reason:item.code},{subject:c.subject||undefined})){closeDialog();reloadAll();}};
 const when=(a:Appt)=>a.startsAt?t.starts+" "+portalTime(a.startsAt,lang,c.zone):a.windowStart?t.window1+" "+portalTime(a.windowStart,lang,c.zone):"";
 const timeOf=(a:Appt)=>a.startsAt??a.windowStart??"";
 if(sel&&UUID.test(sel)){
  const dt=d?dayTime(timeOf(d),lang,c.zone):null;
  const details:[string,string][]=d?[[x.apptService,humanize(d.serviceCode)],[x.apptDay,dt!.day],[x.apptTime,dt!.time],
   ...(!d.startsAt&&d.windowStart?[[t.window2,portalTime(d.windowEnd??null,lang,c.zone)] as [string,string]]:[]),
   [x.place,d.locationRef||"—"],[x.preparation,d.preparationRef||"—"],[x.policy,d.cancellationPolicyRef||"—"],[x.state,statusWord(d.status,lang)]]:[];
  return <>
   <StateView phase={detail.phase} code={detail.code} t={t} onRetry={()=>void detail.reload()}/>
   {detail.phase==="loading"?null:detail.phase==="ready"&&d?<>
    <RecordFrame c={c} backLabel={screenName("S04",lang)} onBack={()=>setSel("")} id={d.id.slice(0,8).toUpperCase()} title={humanize(d.serviceCode)} icon="calendar" status={<Pill tone={toneOfStatus(d.status)}>{statusWord(d.status,lang)}</Pill>}
     actions={<>
      <Btn primary icon="check" label={x.checkIn} disabled={c.busy||c.offline||!d.checkinEligible} why={t.checkinNo} onClick={()=>setDialog("checkin")}/>
      {CHANGEABLE.includes(d.status)&&<Btn icon="calendar-plus" label={x.askMove} disabled={c.busy||c.offline} onClick={()=>{c.setReschedule({serviceCode:d.serviceCode,locationRef:d.locationRef??"",startsAt:d.startsAt});c.go("S03");}}/>}
      {CHANGEABLE.includes(d.status)&&<Btn icon="x" label={x.cancel} disabled={c.busy||c.offline} onClick={()=>setDialog("cancel")}/>}</>}
     details={details} extra={d.declineReason?<p className="cx-note urg" role="status">{humanize(d.declineReason)}</p>:undefined}
     history={<Timeline empty={x.nothingRecorded} events={[...(d.createdAt?[{key:"c",what:statusWord("REQUESTED",lang),small:portalTime(d.createdAt,lang,c.zone)}]:[]),
      ...(d.updatedAt&&d.version>1?[{key:"u",what:statusWord(d.status,lang),small:portalTime(d.updatedAt,lang,c.zone)}]:[])]}/>}/>
    <FormDialog c={c} open={dialog==="checkin"} onClose={closeDialog} title={x.checkIn} icon={CalendarDays}>
     <DrawnForm okLabel={x.checkIn} busy={c.busy} disabled={c.offline||!ticked} onSubmit={async()=>{if(await c.act("appointments/"+d.id+"/check-in",{expectedVersion:d.version},{subject:c.subject||undefined})){closeDialog();reloadAll();}}}>
      <CheckBox label={x.checkedThis} checked={ticked} onChange={setTicked}/></DrawnForm></FormDialog>
    <FormDialog c={c} open={dialog==="cancel"} onClose={closeDialog} title={x.cancel} icon={CalendarDays} dirty={!!reason}>
     <DrawnForm okLabel={x.cancel} okIcon="x" busy={c.busy} disabled={c.offline} error={reasonError} intro={t.cancelHint} onSubmit={()=>{
      const code=toCode(reason);
      if(!CODE.test(code)){setReasonError(t.needWords);return;}
      setPendingCancel({id:d.id,version:d.version,code});}}>
      <FormField label={x.cancelReasonLabel} required><textarea rows={3} maxLength={64} value={reason} onChange={e=>{setReason(e.target.value);setReasonError("");}}/></FormField></DrawnForm></FormDialog>
   </>:null}
   <ConfirmDialog open={Boolean(pendingCancel)} lang={lang} tone="danger" busy={c.busy} title={t.cancel} message={t.confirmCancel+(d?" "+humanize(d.serviceCode)+(when(d)?" · "+when(d):""):"")} confirmLabel={t.cancel}
    onCancel={()=>setPendingCancel(null)} onConfirm={()=>{const item=pendingCancel;setPendingCancel(null);if(item)void cancelNow(item);}}/>
  </>;
 }
 return <>
  <Head icon="calendar" title={screenName("S04",lang)} sub={screenSub("S04",lang)}/>
  <StateView phase={list.phase} code={list.code} t={t} onRetry={()=>void list.reload()}/>
  {list.phase==="ready"&&list.data&&<ListCard rows={all} rowKey={a=>a.id} text={a=>humanize(a.serviceCode)+" "+(a.locationRef||"")+" "+statusWord(a.status,lang)} chipOf={a=>({key:a.status,label:statusWord(a.status,lang)})}
   tableLabel={screenName("S04",lang)} exportName="appointments" emptyText={w.appointmentsEmpty} t={{all:x.all,search:x.search,sort:x.sort,asListed:x.asListed,byName:x.byName,nothing:x.nothing,export:x.export,printList:x.printList}}
   plain={a=>[humanize(a.serviceCode),dayTime(timeOf(a),lang,c.zone).day,dayTime(timeOf(a),lang,c.zone).time,statusWord(a.status,lang)]}
   onPrint={(columns,rows)=>c.print({title:screenName("S04",lang),table:{columns,rows}})}
   columns={[{label:x.apptService,render:a=><b>{humanize(a.serviceCode)}</b>},{label:x.day,render:a=>dayTime(timeOf(a),lang,c.zone).day},{label:x.time,render:a=>dayTime(timeOf(a),lang,c.zone).time},
    {label:x.state,render:a=><Pill tone={toneOfStatus(a.status)}>{statusWord(a.status,lang)}</Pill>},{label:"",render:a=><Btn label={x.open} icon="eye" onClick={()=>setSel(a.id)}/>}]}/>}
 </>;
}

/* ---------- S05 / S06 ---------- */
type Thread={id:string;teamCode:string;subjectLine:string;status:string;version:number;unread:number;lastMessageAt:string};
type ThreadDetail={id:string;teamCode:string;subjectLine:string;status:string;messages:{id:string;senderKind:string;body:string;createdAt:string;attachmentRefs:string[]}[]};
/** Messages with the hospital, one conversation at a time. */
function S05({c,compose}:{c:Ctx;compose?:boolean}){
 const {t,x,lang}=c;const w=WORDS[lang];const list=useLoad<Thread[]>("threads",c.subject);
 const [sel,setSel]=useState(()=>c.takeKey("S05"));const [text,setText]=useState("");usePortalDraft(c,!!text);
 const [writing,setWriting]=useState(()=>!!compose||c.takeKey("S05")===NEW_FORM),[replying,setReplying]=useState(false);
 const detail=useLoad<ThreadDetail>("threads/"+(sel||"none"),c.subject,{},!!sel&&UUID.test(sel));
 const reloadAll=()=>{void list.reload(true);void detail.reload(true);};
 useAutoRefresh(reloadAll);
 const all=list.data??[];
 useEffect(()=>{c.index("S05",all.map(a=>({key:a.id,text:a.subjectLine+" "+humanize(a.teamCode)})));// eslint-disable-next-line react-hooks/exhaustive-deps
 },[list.data]);
 if(sel&&UUID.test(sel)){
  const d=detail.data;
  return <>
   <StateView phase={detail.phase} code={detail.code} t={t} onRetry={()=>void detail.reload()}/>
   {detail.phase==="ready"&&d&&<>
    <RecordFrame c={c} backLabel={screenName("S05",lang)} onBack={()=>{setSel("");setText("");}} id={d.id.slice(0,8).toUpperCase()} title={d.subjectLine} icon="messages" status={<Pill tone={toneOfStatus(d.status)}>{statusWord(d.status,lang)}</Pill>}
     actions={<>{d.status==="OPEN"&&<Btn primary icon="send" label={x.reply} disabled={c.busy||c.offline} onClick={()=>setReplying(true)}/>}
      <Btn icon="check" label={t.markRead} disabled={c.busy||c.offline} onClick={async()=>{if(await c.act("threads/"+sel+"/read",{},{subject:c.subject||undefined}))reloadAll();}}/>
      {/* Drawn "Close": closes the conversation; its messages stay. The version comes from the thread list row. */}
      {d.status==="OPEN"&&<Btn icon="x" label={x.closeThread} disabled={c.busy||c.offline||!all.find(a=>a.id===d.id)} onClick={async()=>{const row=all.find(a=>a.id===d.id);
       if(row&&await c.act("threads/"+d.id+"/close",{expectedVersion:row.version},{subject:c.subject||undefined}))reloadAll();}}/>}
      <Btn icon="pencil" label={x.correctDetails} disabled why={x.messageClosedNo}/></>}
     details={[[x.to,humanize(d.teamCode)],[x.subject,d.subjectLine],[x.status,statusWord(d.status,lang)],[x.lastMessage,portalTime(all.find(a=>a.id===d.id)?.lastMessageAt,lang,c.zone)]]}
     extra={<Card title={x.message}><ol className={styles.threadList}>{d.messages.map(m=><li key={m.id}><strong>{statusWord(m.senderKind,lang)}</strong> <small>{portalTime(m.createdAt,lang,c.zone)}</small><p>{m.body}</p>
      {m.attachmentRefs?.length?<small>{t.attached}: {m.attachmentRefs.join(", ")}</small>:null}</li>)}</ol>
      <PortalThreadFiles thread={d.id} subject={c.subject||undefined} lang={lang} canAttach={d.status==="OPEN"} offline={c.offline}/></Card>}
     history={<Timeline empty={x.nothingRecorded} events={d.messages.map(m=>({key:m.id,what:statusWord(m.senderKind,lang),small:portalTime(m.createdAt,lang,c.zone)}))}/>}/>
    <FormDialog c={c} open={replying} onClose={()=>{setReplying(false);setText("");}} title={x.reply} icon={MailOpen} dirty={!!text}>
     <DrawnForm okLabel={x.reply} okIcon="send" busy={c.busy} disabled={c.offline||!text.trim()} intro={t.emergency} onSubmit={async()=>{
      if(!text.trim())return;
      if(await c.act("threads/"+detail.data!.id+"/messages",{teamCode:detail.data!.teamCode,body:text,attachmentRefs:[]},{subject:c.subject||undefined})){setText("");setReplying(false);reloadAll();}}}>
      <FormField label={x.reportReason} required><textarea required rows={4} maxLength={4000} value={text} onChange={e=>setText(e.target.value)}/></FormField></DrawnForm></FormDialog>
   </>}
  </>;
 }
 return <>
  <Head icon="messages" title={screenName("S05",lang)} sub={screenSub("S05",lang)} actions={<Btn primary icon="plus" label={x.write} onClick={()=>setWriting(true)}/>}/>
  <Rule title={x.rule}>{x.emergency}</Rule>
  <StateView phase={list.phase} code={list.code} t={t} onRetry={()=>void list.reload()}/>
  {list.phase==="ready"&&list.data&&<ListCard rows={all} rowKey={a=>a.id} text={a=>a.subjectLine+" "+humanize(a.teamCode)} chipOf={a=>({key:a.status,label:statusWord(a.status,lang)})}
   tableLabel={screenName("S05",lang)} exportName="messages" emptyText={w.threadsEmpty} t={{all:x.all,search:x.search,sort:x.sort,asListed:x.asListed,byName:x.byName,nothing:x.nothing,export:x.export,printList:x.printList}}
   plain={a=>[humanize(a.teamCode),a.subjectLine,portalTime(a.lastMessageAt,lang,c.zone),statusWord(a.status,lang)]}
   onPrint={(columns,rows)=>c.print({title:screenName("S05",lang),table:{columns,rows}})}
   columns={[{label:x.to,render:a=>humanize(a.teamCode)},{label:x.subject,render:a=><><b>{a.subjectLine}</b>{a.unread>0&&<small>{a.unread} {t.unread}</small>}</>},{label:x.lastMessage,render:a=>portalTime(a.lastMessageAt,lang,c.zone)},
    {label:x.state,render:a=><Pill tone={a.unread>0?"warn":toneOfStatus(a.status)}>{statusWord(a.status,lang)}</Pill>},{label:"",render:a=><Btn label={x.open} icon="eye" onClick={()=>{setText("");setSel(a.id);}}/>}]}/>}
  <FormDialog c={c} open={writing} onClose={()=>setWriting(false)} title={x.write} icon={MailOpen}>
   <S06 c={c} onSent={()=>{setWriting(false);void list.reload(true);}}/>
  </FormDialog>
 </>;
}
/** Writes a new message to one of the hospital's teams. A question that starts from a bill goes to the cashier team when there is one. */
function S06({c,onSent,preset}:{c:Ctx;onSent:()=>void;preset?:{teamHint:RegExp;subject:string;body?:string}}){
 const {t,x}=c;const [f,setF]=useState({team:"",subject:preset?.subject||"",body:preset?.body||"",attach:""});const [errors,setErrors]=useState<Errors>({});
 const teams=useLoad<string[]>("threads/teams",c.subject);
 // "Ask about this bill" (drawing 20, bills): the question goes to the cashier team as a portal message; the team list is the hospital's own.
 useEffect(()=>{if(!preset||f.team||!Array.isArray(teams.data))return;const hit=teams.data.find(code=>preset.teamHint.test(code));if(hit)setF(y=>({...y,team:hit}));// eslint-disable-next-line react-hooks/exhaustive-deps
 },[teams.data]);
 const saved=usePortalDraft(c,Object.entries(f).some(([k,v])=>k!=="team"&&!!v));
 const set=(k:keyof typeof f)=>(v:string)=>setF(y=>({...y,[k]:v}));
 return <DrawnForm okLabel={x.save} okIcon="send" busy={c.busy} disabled={c.offline} intro={t.emergency} onSubmit={async()=>{
  const refs=csv(f.attach),bad:Errors={};
  if(!CODE.test(f.team))bad.team=t.needChoice;
  if(!f.subject.trim()||f.subject.length>120)bad.subject=t.needText;
  if(!f.body.trim()||f.body.length>4000)bad.body=t.needText;
  if(refs.length>5||refs.some(r=>r.length<3||r.length>160))bad.attach=t.needAttachments;
  setErrors(bad);if(Object.keys(bad).length)return;
  if(await c.act("threads",{subject:c.subject||null,teamCode:f.team,subjectLine:f.subject,body:f.body,attachmentRefs:refs})){
   saved();setF({team:"",subject:"",body:"",attach:""});onSent();}}}>
  <CodeSelect c={c} label={x.to} options={teams} value={f.team} onChange={set("team")} error={errors.team} empty={t.noTeams}/>
  <FormField label={x.subject} required error={errors.subject}><input required maxLength={120} autoComplete="off" value={f.subject} onChange={e=>set("subject")(e.target.value)}/></FormField>
  <FormField label={x.message} required error={errors.body}><textarea value={f.body} required maxLength={4000} rows={6} onChange={e=>set("body")(e.target.value)}/></FormField>
  <FormField label={x.fileRef+" ("+t.attachments+")"} error={errors.attach}><input autoComplete="off" value={f.attach} onChange={e=>set("attach")(e.target.value)}/></FormField>
  <FormField label={c.lang==="fr"?"Joindre un fichier":"Attach a file"}><input type="file" disabled aria-disabled="true" aria-describedby="pp-msg-file-nc" data-attach-after-send="document-store"/></FormField>
  <p id="pp-msg-file-nc" className="fnote">{c.lang==="fr"?"Envoyez d’abord le message, puis joignez vos fichiers depuis la conversation.":"Send the message first, then attach your files from the conversation."}</p>
 </DrawnForm>;
}

/* ---------- S08 ---------- */
/** receiptRef is set by the billing service only once the payment is confirmed (status PAID). */
type Invoice={ref:string;description?:string;amount?:string;payerShare?:string;patientShare?:string;currency?:string;status?:string;issuedAt?:string;receiptRef?:string};
/** phonePayments is the hospital setting m18.phonePayments (default off): only when true may the phone start a payment. */
type Bills={invoices?:Invoice[];phonePayments?:boolean};
type CurrencyNames={currencyDisplayNames?:CurrencyName[]};
/** Bills, with payment and receipt. A receipt exists only once the billing service has confirmed the payment. */
function S08({c}:{c:Ctx}){
 const {t,x,lang}=c;const w=WORDS[lang];const b=useLoad<Bills>("bills",c.subject);const [paidRef,setPaidRef]=useState("");const [asking,setAsking]=useState("");const [sel,setSel]=useState(()=>c.takeKey("S08"));
 // The hospital's currency names (M19 setting, read through the portal); while unknown or unavailable, the ISO code is shown.
 // A failed read only means codes are shown: it never signs the patient out or hides the bills.
 const [names,setNames]=useState<CurrencyName[]|undefined>(undefined);
 useEffect(()=>{let live=true;void pcall<CurrencyNames>("GET","bills/currency-names",{query:{subject:c.subject||undefined}}).then(r=>{if(live)setNames(r.ok?r.data?.currencyDisplayNames:undefined);});return()=>{live=false;};},[c.subject]);
 useAutoRefresh(()=>b.reload(true));
 const money=(amount:string|undefined,currency:string|undefined)=>portalMoney(amount,currency,lang,names);
 const invoices=b.data?.invoices||[];
 const phonePay=b.data?.phonePayments===true;
 useEffect(()=>{c.index("S08",invoices.map(i=>({key:i.ref,text:i.ref+" "+(i.description||"")})));// eslint-disable-next-line react-hooks/exhaustive-deps
 },[b.data]);
 const currencies=[...new Set(invoices.map(i=>i.currency).filter(Boolean))];
 const totalHead=x.total+(currencies.length===1?" ("+currencies[0]+")":"");
 const raw=(i:Invoice)=>i.amount&&/^-?\d+(\.\d+)?$/.test(i.amount.trim())&&currencies.length===1?portalMoney(i.amount,"",lang,names):money(i.amount,i.currency)||w.noAmount;
 const stateOf=(i:Invoice)=>i.status?statusWord(i.status,lang):"—";
 const inv=invoices.find(i=>i.ref===sel);
 if(sel&&inv){
  const details:[string,string][]=[[x.invoice,inv.description||inv.ref],[x.date,inv.issuedAt?dayTime(inv.issuedAt,lang,c.zone).day:"—"],[totalHead,money(inv.amount,inv.currency)||w.noAmount],
   ...(inv.patientShare?[[x.yourShare,money(inv.patientShare,inv.currency)] as [string,string]]:[]),[x.state,stateOf(inv)],
   ...(inv.status==="PAID"&&inv.receiptRef?[[x.receipt,inv.receiptRef] as [string,string]]:[])];
  return <>
   <RecordFrame c={c} backLabel={screenName("S08",lang)} onBack={()=>setSel("")} id={inv.ref} title={inv.ref} icon="receipt" status={<Pill tone={toneOfStatus(inv.status)}>{stateOf(inv)}</Pill>}
    actions={<><Btn icon="messages" label={x.ask} disabled={c.offline} onClick={()=>setAsking(inv.ref)}/>
     {/* Shown only when the hospital allows phone payment; the server refuses it otherwise. */}
     {inv.status!=="PAID"&&phonePay&&<Btn primary icon="receipt" label={t.startPayment} disabled={c.busy||c.offline} onClick={async()=>{if(await c.act("bills/pay",{},{invoice:inv.ref,subject:c.subject||undefined})){setPaidRef(inv.ref);void b.reload(true);}}}/>}</>}
    details={details} extra={<>{inv.status==="PAID"&&inv.receiptRef&&<p className="fnote">{w.receiptDesk}</p>}{paidRef===inv.ref&&<p role="status" className="cx-note">{w.paymentStarted.replace("{ref}",paidRef)}</p>}</>}
    history={<Timeline empty={x.nothingRecorded} events={inv.issuedAt?[{key:"i",what:x.invoice,small:portalTime(inv.issuedAt,lang,c.zone)}]:[]}/>}/>
   <FormDialog c={c} open={asking===inv.ref} onClose={()=>setAsking("")} title={x.ask} icon={MailOpen}>
    <S06 c={c} preset={{teamHint:/CASH|BILL|FACT/i,subject:x.invoice+" "+inv.ref}} onSent={()=>setAsking("")}/>
   </FormDialog>
  </>;
 }
 return <>
  <Head icon="receipt" title={screenName("S08",lang)} sub={screenSub("S08",lang)}/>
  <Rule title={x.rule}>{phonePay?t.billsNote:w.payAtCashier}</Rule>
  <StateView phase={b.phase} code={b.code} t={t} onRetry={()=>void b.reload()}/>
  {b.phase==="ready"&&b.data&&<ListCard rows={invoices} rowKey={i=>i.ref} text={i=>i.ref+" "+(i.description||"")+" "+stateOf(i)} chipOf={i=>({key:i.status||"?",label:stateOf(i)})}
   tableLabel={screenName("S08",lang)} exportName="bills" emptyText={w.billsEmpty} t={{all:x.all,search:x.search,sort:x.sort,asListed:x.asListed,byName:x.byName,nothing:x.nothing,export:x.export,printList:x.printList}}
   plain={i=>[i.ref,i.issuedAt?dayTime(i.issuedAt,lang,c.zone).day:"—",raw(i),stateOf(i)]} onPrint={(columns,rows)=>c.print({title:screenName("S08",lang),table:{columns,rows}})}
   columns={[{label:x.invoice,render:i=><><b>{i.ref}</b>{i.description&&<small>{i.description}</small>}</>},{label:x.date,render:i=>i.issuedAt?dayTime(i.issuedAt,lang,c.zone).day:"—"},{label:totalHead,render:raw},
    {label:x.state,render:i=><Pill tone={i.status==="PAID"?"ok":"urg"}>{stateOf(i)}</Pill>},{label:"",render:i=><Btn label={x.open} icon="eye" onClick={()=>setSel(i.ref)}/>}]}/>}
 </>;
}

/* ---------- S09 ---------- */
type Prefs={subject:string;preferences:{languageCode:string;channels:string[];privacyFlags:string[];version:number}|null};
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
type PrefKind="LANGUAGE"|"CHANNEL"|"PRIVACY"|"CORRECT"|"COPY";
type RecordCopies={available:boolean;requests:{id:string;status:string;createdAt:string}[]};
type PrefRow={id:string;kind:PrefKind;request:string;value:string;state:string;tone:Tone;when?:string;correction?:Corr};
/**
 * Language, contact channels, privacy choices, corrections and copies of the record. A correction can only start from an item the patient was shown.
 */
function S09({c}:{c:Ctx}){
 const {t,x,lang}=c;const w=WORDS[lang];const p=useLoad<Prefs>("preferences",c.subject);const cl=useLoad<Corr[]>("corrections",c.subject);
 // Requests for a copy of the record. When the hospital does not take them here, the request is a message to its records team.
 const cp=useLoad<RecordCopies>("record-copies",c.subject);const copyHere=cp.phase==="ready"&&cp.data?.available===true;
 // A correction starts from an item the patient was shown: the released record items are the only choices.
 const rec=useLoad<RecordView>("record",c.subject);
 const items=rec.data?.items??[];
 const itemTitle=(ref:string)=>{const i=items.find(y=>y.resourceRef===ref);return i?(i.title||humanize(i.category||"")||x.recordItem)+" · "+portalTime(i.releasedAt,lang,c.zone):x.recordItem;};
 const [open,setOpen]=useState(()=>!!c.correctionTarget),[copy,setCopy]=useState(false);
 const [kind,setKind]=useState<PrefKind|"">(()=>c.correctionTarget?"CORRECT":"");
 const [prefLang,setPrefLang]=useState("");const [channels,setChannels]=useState<string[]>([]);const [privacyFlags,setPrivacyFlags]=useState<string[]>([]);
 const [g,setG]=useState({target:c.correctionTarget,statement:""});const [errors,setErrors]=useState<Errors>({});const [sel,setSel]=useState(()=>c.takeKey("S09"));
 const baseline=p.data?.preferences;
 const sameList=(a:string[],b:string[])=>a.length===b.length&&a.every((v,i)=>v===b[i]);
 const dirty=open&&(kind==="LANGUAGE"?prefLang!==(baseline?.languageCode??""):kind==="CHANNEL"?!sameList(channels,baseline?.channels??[]):kind==="PRIVACY"?!sameList(privacyFlags,baseline?.privacyFlags??[]):!!g.statement);
 usePortalDraft(c,dirty);
 useAutoRefresh(()=>{void cl.reload(true);void p.reload(true);void cp.reload(true);});
 const resetFromBaseline=useCallback(()=>{const b=p.data?.preferences;setPrefLang(b?.languageCode??"");setChannels(b?.channels??[]);setPrivacyFlags(b?.privacyFlags??[]);},[p.data]);
 useEffect(()=>{resetFromBaseline();},[resetFromBaseline]);
 const toggleItem=(list:string[],setter:(next:string[])=>void,item:string,on:boolean)=>{setter(on?(list.includes(item)?list:[...list,item]):list.filter(y=>y!==item));};
 const stored=baseline?.languageCode;
 const extraChannels=channels.filter(ch=>!CHANNEL_OPTIONS.some(o=>o.code===ch));
 const extraPrivacy=privacyFlags.filter(pf=>!PRIVACY_OPTIONS.some(o=>o.code===pf));
 const label=(ks:{code:string;en:string;fr:string}[],code:string)=>ks.find(k=>k.code===code)?.[lang]??humanize(code);
 const rows:PrefRow[]=[
  ...(baseline?[
   {id:"pref-lang",kind:"LANGUAGE" as const,request:x.reqLanguage,value:baseline.languageCode==="fr"?"Français":baseline.languageCode==="en"?"English":baseline.languageCode,state:x.done,tone:"ok" as Tone},
   {id:"pref-chan",kind:"CHANNEL" as const,request:x.reqChannel,value:baseline.channels.map(k=>label(CHANNEL_OPTIONS,k)).join(", ")||w.noValue,state:x.done,tone:"ok" as Tone},
   {id:"pref-priv",kind:"PRIVACY" as const,request:x.reqPrivacy,value:baseline.privacyFlags.map(k=>label(PRIVACY_OPTIONS,k)).join(", ")||w.noValue,state:x.done,tone:"ok" as Tone}]:[]),
  ...(cl.data??[]).map(q=>({id:q.id,kind:"CORRECT" as const,request:x.reqCorrect+" · "+itemTitle(q.targetRef),value:q.statementText||"—",state:statusWord(q.status,lang),tone:toneOfStatus(q.status),correction:q})),
  ...(cp.data?.requests??[]).map(q=>({id:q.id,kind:"COPY" as const,request:x.askCopySubject+" · "+portalTime(q.createdAt,lang,c.zone),value:x.copyAll,state:q.status==="OPENED"?x.copyOpened:x.copyWaiting,tone:"rou" as Tone})),
 ];
 useEffect(()=>{c.index("S09",rows.map(r=>({key:r.id,text:r.request+" "+r.value})));// eslint-disable-next-line react-hooks/exhaustive-deps
 },[p.data,cl.data,cp.data]);
 const close=()=>{setOpen(false);setErrors({});setKind("");c.setCorrectionTarget("");resetFromBaseline();setG({target:"",statement:""});};
 const submit=async()=>{
  const bad:Errors={};
  if(!kind)bad.kind=t.needChoice;
  if(kind==="LANGUAGE"&&!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(prefLang))bad.lang=t.needChoice;
  if(kind==="CHANNEL"&&(channels.length>16||!channels.every(y=>CODE.test(y))))bad.channels=t.needWords;
  if(kind==="PRIVACY"&&(privacyFlags.length>16||!privacyFlags.every(y=>CODE.test(y))))bad.privacy=t.needWords;
  if(kind==="CORRECT"){if(!items.some(i=>i.resourceRef===g.target))bad.target=w.needItem;if(g.statement.trim().length<3||g.statement.length>2000)bad.statement=w.needStatement;}
  setErrors(bad);if(Object.keys(bad).length)return;
  if(kind==="CORRECT"){
   if(await c.act("corrections",{subject:c.subject||null,targetRef:g.target,statementText:g.statement.trim()})){close();void cl.reload(true);}
   return;
  }
  const language=kind==="LANGUAGE"?prefLang:(baseline?.languageCode||c.lang);
  if(await c.act("preferences",{subject:c.subject||null,expectedVersion:baseline?.version||0,languageCode:language,channels:kind==="CHANNEL"?channels:(baseline?.channels??[]),privacyFlags:kind==="PRIVACY"?privacyFlags:(baseline?.privacyFlags??[])})){setOpen(false);setKind("");void p.reload(true);}
 };
 const row=rows.find(r=>r.id===sel);
 if(sel&&row){
  const details:[string,string][]=[[x.request,row.request],[x.newValue,row.value],[x.state,row.state]];
  return <RecordFrame c={c} backLabel={screenName("S09",lang)} onBack={()=>setSel("")} id={row.id.slice(0,8).toUpperCase()} title={row.request} icon="settings" status={<Pill tone={row.tone}>{row.state}</Pill>}
   actions={<Btn icon="pencil" label={x.correctDetails} onClick={()=>{setKind(row.kind);setOpen(true);}} disabled={row.kind==="CORRECT"||row.kind==="COPY"} why={x.messageClosedNo}/>} details={details}
   history={<Timeline empty={x.nothingRecorded} events={row.correction?[{key:row.correction.id,what:x.reqCorrect,small:row.state,note:row.correction.resolutionCode?humanize(row.correction.resolutionCode):undefined}]:[]}/>}/>;
 }
 return <>
  <Head icon="settings" title={screenName("S09",lang)} sub={screenSub("S09",lang)} actions={<><Btn icon="messages" label={x.askCopy} disabled={c.offline||cp.phase==="loading"} onClick={()=>setCopy(true)}/><Btn primary icon="plus" label={x.askChange} onClick={()=>setOpen(true)}/></>}/>
  <StateView phase={p.phase} code={p.code} t={t} onRetry={()=>void p.reload()}/>
  <StateView phase={cl.phase} code={cl.code} t={t} onRetry={()=>void cl.reload()}/>
  {(p.phase==="ready"||cl.phase==="ready")&&<ListCard rows={rows} rowKey={r=>r.id} text={r=>r.request+" "+r.value} chipOf={r=>({key:r.state,label:r.state})}
   tableLabel={screenName("S09",lang)} exportName="preferences" emptyText={w.correctionsEmpty} t={{all:x.all,search:x.search,sort:x.sort,asListed:x.asListed,byName:x.byName,nothing:x.nothing,export:x.export,printList:x.printList}}
   plain={r=>[r.request,r.value,r.state]} onPrint={(columns,rs)=>c.print({title:screenName("S09",lang),table:{columns,rows:rs}})}
   columns={[{label:x.request,render:r=><b>{r.request}</b>},{label:x.newValue,render:r=>r.value},{label:x.state,render:r=><Pill tone={r.tone}>{r.state}</Pill>},{label:"",render:r=><Btn label={x.open} icon="eye" onClick={()=>setSel(r.id)}/>}]}/>}
  {/* A copy of the record: the request opens a case at the hospital's privacy desk; where that is not set up, it is a message to the records team. */}
  <FormDialog c={c} open={copy} onClose={()=>setCopy(false)} title={x.askCopy} icon={MailOpen}>
   {copy&&copyHere&&<DrawnForm okLabel={x.askCopySend} busy={c.busy} disabled={c.offline} onSubmit={()=>void (async()=>{
     if(await c.act("record-copies",{subject:c.subject||null})){setCopy(false);void cp.reload(true);}})()}><p className="fnote">{x.askCopyNote}</p></DrawnForm>}
   {copy&&!copyHere&&<S06 c={c} preset={{teamHint:/RECORD|ARCHIV|DOSSIER|PRIVACY/i,subject:x.askCopySubject,body:x.askCopyBody}} onSent={()=>setCopy(false)}/>}
  </FormDialog>
  <FormDialog c={c} open={open} onClose={close} title={x.askChange} icon={Settings} dirty={dirty}>
   <DrawnForm okLabel={x.save} busy={c.busy} disabled={c.offline||(kind==="CORRECT"&&(rec.phase!=="ready"||items.length===0))} onSubmit={()=>void submit()}>
    <FormField label={x.request} required error={errors.kind}><select value={kind} onChange={e=>setKind(e.target.value as PrefKind|"")}>
     <option value="">{t.choose}</option><option value="LANGUAGE">{x.reqLanguage}</option><option value="CHANNEL">{x.reqChannel}</option><option value="PRIVACY">{x.reqPrivacy}</option><option value="CORRECT">{x.reqCorrect}</option></select></FormField>
    {kind==="LANGUAGE"&&<FormField label={x.newValue} required error={errors.lang}><select value={prefLang} onChange={e=>setPrefLang(e.target.value)}>
     <option value="">{t.choose}</option><option value="en">English</option><option value="fr">Français</option>{stored&&stored!=="en"&&stored!=="fr"&&<option value={stored}>{stored}</option>}</select></FormField>}
    {kind==="CHANNEL"&&<fieldset className={styles.fieldset}><legend>{x.newValue}</legend>{[...CHANNEL_OPTIONS,...extraChannels.map(code=>({code,en:humanize(code),fr:humanize(code)}))].map(opt=>
     <CheckBox key={opt.code} label={opt[lang]} checked={channels.includes(opt.code)} onChange={on=>toggleItem(channels,setChannels,opt.code,on)}/>)}{errors.channels&&<p role="alert" className={styles.formError}>{errors.channels}</p>}</fieldset>}
    {kind==="PRIVACY"&&<fieldset className={styles.fieldset}><legend>{x.newValue}</legend>{[...PRIVACY_OPTIONS,...extraPrivacy.map(code=>({code,en:humanize(code),fr:humanize(code)}))].map(opt=>
     <CheckBox key={opt.code} label={opt[lang]} checked={privacyFlags.includes(opt.code)} onChange={on=>toggleItem(privacyFlags,setPrivacyFlags,opt.code,on)}/>)}{errors.privacy&&<p role="alert" className={styles.formError}>{errors.privacy}</p>}</fieldset>}
    {kind==="CORRECT"&&<>
     <p className="fnote">{t.correctionNote}</p>
     <StateView phase={rec.phase} code={rec.code} t={t} onRetry={()=>void rec.reload()}/>
     {rec.phase==="ready"&&items.length===0&&<p className="fnote" role="status">{w.noItems}</p>}
     <FormField label={x.recordItem} required error={errors.target}><select value={g.target} disabled={rec.phase!=="ready"||items.length===0} onChange={e=>setG(y=>({...y,target:e.target.value}))}>
      <option value="">{t.choose}</option>{items.map(i=><option key={i.releaseId} value={i.resourceRef}>{itemTitle(i.resourceRef)}</option>)}</select></FormField>
     <FormField label={x.newValue} required error={errors.statement}><textarea rows={5} maxLength={2000} value={g.statement} onChange={e=>setG(y=>({...y,statement:e.target.value}))}/></FormField></>}
   </DrawnForm>
  </FormDialog>
 </>;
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
 const t=pdict[lang],w=WORDS[lang],x=X[lang];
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
 const [target,setTarget]=useState<{screen:string;key:string;n:number}|null>(null);const nonce=useRef(0);
 const targetRef=useRef(target);targetRef.current=target;
 const takeKey=useCallback((s:string)=>{const tg=targetRef.current;return tg&&tg.screen===s?tg.key:"";},[]);
 useEffect(()=>{if(initial!==screenRef.current)guardLeave(()=>setScreen(initial));},[initial,guardLeave]);
 // Only a non-sensitive task ID is encoded in the URL. Patient/proxy scope is never a URL value.
 const screenOfUrl=useCallback((href:string):Screen=>{
  const asked=new URL(href,window.location.href).searchParams.get("screen");
  if(asked&&Object.hasOwn(NEW_SCREEN_NAMES,asked))return NEW_SCREEN_NAMES[asked];
  const part=patientTabForHref(href)??initial;
  return SCREENS.includes(part as Screen)?part as Screen:"S01";
 },[initial]);
 useEffect(()=>{
  const sync=()=>{
   const targetUrl=window.location.pathname+window.location.search+window.location.hash;
   const next=screenOfUrl(targetUrl);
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
 },[hasDraft,screenOfUrl]);
 const navigate=useCallback((next:string,key?:string)=>{
  setMenuOpen(false);
  const to=(next==="S06"?"S05":next) as Screen;
  if(to===screenRef.current&&!key)return;
  guardLeave(()=>{
   // A new screen asks again: a closed portal is shown only while the next answer still says so.
   forms.current.clear();commandEpoch.current++;lost.current=false;setScopeLoss(null);
   targetRef.current=key?{screen:to,key,n:++nonce.current}:null;setTarget(targetRef.current);setScreen(to);
   const u=new URL(window.location.href);
   const named=Object.entries(NEW_SCREEN_NAMES).find(([,v])=>v===to)?.[0];
   if(named){u.pathname="/portal/patient";u.searchParams.set("screen",named);}
   else{u.pathname=screenPath("M18-"+to);u.searchParams.delete("screen");}
   window.history.pushState(null,"",u.pathname+u.search+u.hash);acceptedURL.current=u.pathname+u.search+u.hash;
   window.dispatchEvent(new Event("medicuria:navigation-change"));
  });
 },[guardLeave]);
 const [subject,setSubject]=useState("");
 const [reschedule,setReschedule]=useState<RescheduleDraft|null>(null);
 const [correctionTarget,setCorrectionTarget]=useState("");
 const [busy,setBusy]=useState(false);const [message,setMessage]=useState<ReactNode>("");
 const [offline,setOffline]=useState(false);
 const [epoch,setEpoch]=useState(0),[scopeLoss,setScopeLoss]=useState<number|null>(null),[lossCode,setLossCode]=useState("");const lost=useRef(false);
 const scopeLost=useCallback((status:number,code="")=>{if(lost.current)return;lost.current=true;setLossCode(code);commandEpoch.current++;forms.current.clear();setSubject("");setMessage("");setScopeLoss(status);setEpoch(value=>value+1);},[]);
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
   if(!r.ok){if(losesScope(r)){scopeLost(r.status,r.code);return false;}const f:Failure=r;setMessage(f.code==="thread_team_mismatch"?t.teamMismatch:serverMessage(f.code,lang));return false;}
   intent.current=null;setMessage(t.ok);return true;
  }finally{pending.current=false;if(alive.current)setBusy(false);}
 },[t,lang,scopeLost]);
 /** Only a person the hospital granted access to (listed by the portal service) can be chosen; there is no typed reference. */
 const applySubject=(nextValue:string)=>{
  const v=nextValue.trim();
  if(v&&(!UUID.test(v)||!proxyList.some(p=>p.patientId.toLowerCase()===v.toLowerCase()))){setMessage(t.invalid);return;}
  if(v===subject)return;
  guardLeave(()=>{forms.current.clear();commandEpoch.current++;lost.current=false;setScopeLoss(null);setEpoch(value=>value+1);setSubject(v);setCorrectionTarget("");setMessage("");setScreen("S01");});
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
 const scopeFailure=useCallback((status:number,code?:string)=>{if(alive.current&&contextTicket===commandEpoch.current)scopeLost(status,code);},[contextTicket,scopeLost]);
 const zoneRead=useLoad<unknown>("time-zone","");const zone=portalZone(zoneRead.data);
 const proxyHome=useLoad<Home>("home","");
 const proxyList=Array.isArray(proxyHome.data?.proxySubjects)?proxyHome.data.proxySubjects:[];
 const activeProxy=proxyList.find(p=>p.patientId.toLowerCase()===subject.toLowerCase());
 // The portal service names only the relationship; a name is shown when the hospital supplies one.
 const proxyName=(p:ProxySubject)=>p.displayName||(p.relationship?humanize(p.relationship):w.otherPerson);
 const preview=usePreview(lang);
 const indexRef=useRef<Record<string,{key:string;text:string}[]>>({});
 const index=useCallback((s:string,rows:{key:string;text:string}[])=>{indexRef.current[s]=rows;},[]);
 const role=subject?"proxy" as const:"patient" as const;
 const menu=role==="proxy"?PROXY_MENU:PATIENT_MENU;
 const shown:Screen=screen==="S06"?"S05":screen;
 const c:Ctx={t,x,lang,zone,subject,busy,offline,reschedule,setReschedule,correctionTarget,setCorrectionTarget,act,go:navigate,guardLeave,registerDraft,scopeLost:scopeFailure,takeKey,index,message,setMessage,print:preview.open,role};
 const body=shown==="S01"?<S01 c={c}/>:shown==="S02"?<S02 c={c}/>:shown==="S03"?<S03 c={c}/>:
  shown==="S04"?<S04 c={c}/>:shown==="S05"?<S05 c={c} compose={screen==="S06"}/>:
  shown==="S08"?<S08 c={c}/>:shown==="S09"?<S09 c={c}/>:shown==="care"?<SCareScreen c={c}/>:shown==="family"?<SFamilyScreen c={c} proxies={proxyList.map(p=>({id:p.patientId,name:proxyName(p),relationship:p.relationship?humanize(p.relationship):""}))} onAct={applySubject}/>:
  shown==="profile"?<SProfileScreen c={c} proxies={proxyList.map(p=>({id:p.patientId,name:proxyName(p),relationship:p.relationship?humanize(p.relationship):""}))}/>:
  shown==="reports"?<SReportsScreen c={c}/>:shown==="notices"?<SNoticesScreen c={c}/>:<SHelpScreen c={c}/>;
 const [findText,setFindText]=useState("");
 const find=()=>{
  const q=findText.trim().toLowerCase();if(!q)return;
  const byName=menu.find(s=>screenName(s,lang).toLowerCase().includes(q));
  if(byName){navigate(byName);setFindText("");return;}
  for(const s of menu){const hit=indexRef.current[s]?.find(r=>r.text.toLowerCase().includes(q));if(hit){navigate(s,hit.key);setFindText("");return;}}
  setMessage(x.nothing);
 };
 const second=menu[2];
 return <Dw20 className={styles.shell+" "+styles.twoRows}>
  <header className="top" lang={lang} data-module="M18" data-screen={shown}>
   <div className={styles.topin}>
    <span className="brand" data-logo="">{brand}</span>
    <label><Search aria-hidden="true"/><input id="top-q" value={findText} onChange={e=>setFindText(e.target.value)} placeholder={x.search} aria-label={x.search} onKeyDown={e=>{if(e.key==="Enter")find();}}/></label>
    <div className={styles.tools}>
     <div className={styles.lang}><select aria-label={t.language} value={lang} onChange={e=>changeLocale(e.target.value as Locale)}>
      <option value="en">English</option><option value="fr">Français</option></select></div>
     <button type="button" id="bell" className={styles.bell} aria-label={screenName("notices",lang)} onClick={()=>navigate("notices")}><Ico name="bell"/></button>
     <div id="who" className={styles.whoBox} role="button" tabIndex={0} aria-label={screenName("profile",lang)} onClick={()=>navigate("profile")} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();navigate("profile");}}}><span className="cx-av" aria-hidden="true"><Ico name="user"/></span><span><b>{role==="proxy"?(activeProxy?proxyName(activeProxy):w.otherPerson):x.roleName}</b><small>{role==="proxy"?x.roleProxy:t.title}</small></span></div>
     <button type="button" data-action="patient-sign-out" disabled={busy||leaving} onClick={signOut}><LogOut aria-hidden="true"/>{t.signOut}</button>
    </div>
   </div>
  </header>
  <nav id="side" aria-label={t.title} className={menuOpen?"open":undefined}>
   {menu.map(s=><button key={s} type="button" className={"nav"+(s===shown?" on":"")} aria-current={s===shown?"page":undefined} disabled={busy} onClick={()=>navigate(s)}><Ico name={MENU_ICON[s]}/><span>{screenName(s,lang)}</span></button>)}
  </nav>
  <main id="main" className="page cx">
   {(proxyList.length>0||subject)&&<section className="cx-card" aria-label={t.actingFor}>
    <p role="status" className="fnote"><Ico name="users"/> {t.actingFor}: <strong>{subject?(activeProxy?proxyName(activeProxy):w.otherPerson):t.myself}</strong>{subject?" — "+t.actingBanner:""}</p>
    <div className="cx-row">
     <Btn icon="user" label={t.myself} pressed={!subject} disabled={busy} onClick={()=>applySubject("")}/>
     {proxyList.map(p=><Btn key={p.patientId} icon="users" label={proxyName(p)+(p.displayName&&p.relationship?" · "+humanize(p.relationship):"")} pressed={subject.toLowerCase()===p.patientId.toLowerCase()} disabled={busy} onClick={()=>applySubject(p.patientId)}/>)}
    </div>
   </section>}
   {offline&&<p role="alert" className="cx-note urg">{t.offline}</p>}
   {message&&<p role={message===t.ok?"status":"alert"} aria-live="polite" className={message===t.ok?"cx-note":"cx-note urg"}>{message}</p>}
   {scopeLoss!==null?<StateView phase={scopeLoss===401?"signin":"forbidden"} code={lossCode==="account_not_found"?lossCode:""} t={t} onRetry={()=>{if(pending.current)return;lost.current=false;setScopeLoss(null);setEpoch(value=>value+1);}}/>:<ScopeLossContext.Provider value={scopeFailure}><fieldset disabled={busy} className="stack" style={{border:0,padding:0,margin:0,minWidth:0}}><div key={shown+subject+epoch+(target?.n??0)}>{body}</div></fieldset></ScopeLossContext.Provider>}
  </main>
  <nav id="mbar" aria-label={x.search}>
   {[["S01","home",screenName("S01",lang)],[second,MENU_ICON[second],screenName(second,lang)]].map(([s,i,l])=><button key={s} type="button" onClick={()=>navigate(s)} aria-current={s===shown?"page":undefined}><Ico name={i}/><span>{l}</span></button>)}
   <button type="button" aria-expanded={menuOpen} onClick={()=>setMenuOpen(o=>!o)}><Ico name="menu"/><span>{w.menu}</span></button>
  </nav>
  {preview.node}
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
 </Dw20>;
}
