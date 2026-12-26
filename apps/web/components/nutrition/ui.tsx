"use client";
/**
 * Shared parts of the nutrition screens (M26): frame, states, badges, pages and rights. Every nutrition screen uses these, so refused, failed and
 * empty look different everywhere.
 */
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import Link from "next/link";
import {createContext,useCallback,useContext,useEffect,useId,useRef,useState} from "react";
import type {ReactNode} from "react";
import {ChefHat,ChevronLeft,ChevronRight,ClipboardList,FileText,LogIn,RefreshCw,Truck,type LucideIcon} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import styles from "./nutrition.module.css";
import {dictionaries,errorKey,safetyLabel,translate} from "../../lib/nutrition/i18n";
import type {Key,Lang} from "../../lib/nutrition/i18n";
import {allergyRefusal} from "../../lib/nutrition/allergens";
import {call} from "../../lib/nutrition/client";
import {fullAddress} from "../../lib/patient-context/plain-address.ts";
import {notAllowedReason,useCapabilities,type Capabilities} from "../ui/ActionButton";
import type {Failure,Page as ApiPage,Result,WorklistRow} from "../../lib/nutrition/client";

type Ctx={lang:Lang;t:(k:Key,v?:Record<string,string|number>)=>string;online:boolean;caps:Capabilities};
const UNKNOWN_CAPS:Capabilities={phase:"unknown",can:()=>null};
const NutritionContext=createContext<Ctx>({lang:"en",t:(k,v)=>translate("en",k,v),online:true,caps:UNKNOWN_CAPS});
/** The M26 actions a nutrition screen offers. Buttons the person's role cannot use are disabled with that reason before any click. */
export const M26={prescribe:"m26:order_prescribe",amend:"m26:order_amend",approve:"m26:order_approve",cancel:"m26:order_cancel",revoke:"m26:order_revoke",
 planManage:"m26:plan_manage",planRelease:"m26:plan_release",prepRecord:"m26:prep_record",dispatchApprove:"m26:dispatch_approve",
 substPropose:"m26:subst_propose",substDecide:"m26:subst_decide",deliveryRecord:"m26:delivery_record",ackRecord:"m26:ack_record",
 incidentEscalate:"m26:incident_escalate",incidentResolve:"m26:incident_resolve",orderExpire:"m26:order_expire"} as const;
const M26_ASKED=Object.values(M26);
export function useNutrition(){return useContext(NutritionContext);}

// Canonical workstation routes only; the legacy /workforce/nutrition/* paths just redirect here.
const NAV:{href:string;key:Key;id:string;screen:string;icon:LucideIcon}[]=[
 {href:screenPath("M26-S01")+"?view=detailed",key:"nav.worklist",id:"M26-S01",screen:"worklist",icon:ClipboardList},
 {href:screenPath("M26-S02")+"?view=detailed",key:"nav.orders",id:"M26-S02",screen:"orders",icon:FileText},
 {href:screenPath("M26-S03")+"?view=detailed",key:"nav.production",id:"M26-S03",screen:"production",icon:ChefHat},
 {href:screenPath("M26-S04")+"?view=detailed",key:"nav.delivery",id:"M26-S04",screen:"delivery",icon:Truck}
];
export {NAV};
/** The patient goes with the link to the next M26 screen; the address bar shows the page alone (lib/patient-context/plain-address.ts), and an address without its patient opens nobody. */
const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function patientLink(path:string,ref:string):string{const at=path+"?view=detailed";return UUID_RE.test(ref)?at+"&patient="+ref:at;}
export function carriedPatient():string{const v=new URLSearchParams(fullAddress().search).get("patient")||"";return UUID_RE.test(v)?v:"";}

/** Frame of every nutrition page: title, tabs, language and the notice shown while the browser is offline. */
export function NutritionFrame({active,title,intro,children}:{active:string;title:Key;intro:Key;children:ReactNode}){
 const [lang,setLang]=useShellLanguage();
 useFacilityProfile();
 const [online,setOnline]=useState(true);
 useEffect(()=>{
  setOnline(navigator.onLine);
  const up=()=>setOnline(true),down=()=>setOnline(false);
  window.addEventListener("online",up);window.addEventListener("offline",down);
  return()=>{window.removeEventListener("online",up);window.removeEventListener("offline",down);};
 },[]);
 useEffect(()=>{document.documentElement.lang=lang;},[lang]);
 const t=useCallback((k:Key,v?:Record<string,string|number>)=>translate(lang,k,v),[lang]);
 const caps=useCapabilities("nutrition",M26_ASKED);
 const change=(value:string)=>{
  const next:Lang=value==="fr"?"fr":"en";setLang(next);
 };
 return <NutritionContext.Provider value={{lang,t,online,caps}}>
  <div className={styles.root}>
   <a className={styles.skip} href="#content">{t("skip")}</a>
   <div className={styles.shell}>
    <header className={styles.header}>
     <div className={styles.headerText}>
      <h1 className={"page-title "+styles.title} data-screen-id={NAV.find(n=>n.screen===active)?.id}>{t(title)}</h1>
      <p className={styles.intro}>{t(intro)}</p>
     </div>
     <OutsideShell><div className={styles.langBox}>
      <label htmlFor="m26-lang">{t("lang.label")}</label>
      <select id="m26-lang" className={styles.input} value={lang} onChange={e=>change(e.target.value)}>
       <option value="en">English</option><option value="fr">Français</option>
      </select>
     </div></OutsideShell>
    </header>
    <OutsideShell><nav aria-label={t("nav.label")}>
     <ul className={styles.nav}>
      {NAV.map(n=><li key={n.href}><Link href={n.href} data-screen-id={n.id} aria-current={n.screen===active?"page":undefined}>
       <n.icon className="icon-md" aria-hidden="true"/>{t(n.key)}</Link></li>)}
     </ul>
    </nav></OutsideShell>
    {!online&&<div className={`${styles.banner} ${styles.bannerWarn}`} role="status"><strong>{t("state.offline")}</strong></div>}
    <section id="content" tabIndex={-1}>{children}</section>
   </div>
  </div>
 </NutritionContext.Provider>;
}

export function Loading(){
 const {t,lang}=useNutrition();
 return <StateMessage kind="loading" message={t("state.loading")} lang={lang}/>;
}
export function Empty({hint=true,message}:{hint?:boolean;message?:Key}){
 const {t,lang}=useNutrition();
 return <StateMessage kind="empty" title={hint?t(message??"state.empty"):undefined} message={hint?t("state.emptyHint"):t(message??"state.empty")} lang={lang}/>;
}
/** Full-panel failure state for a failed load. */
export function FailureView({failure,onRetry}:{failure:Failure;onRetry?:()=>void}){
 const {t}=useNutrition();
 let title:Key="state.error",hint:Key="state.errorHint";
 if(failure.kind==="unauthorized"){title="state.unauthorized";hint="state.unauthorizedHint";}
 else if(failure.kind==="forbidden"){title="state.forbidden";hint="state.forbiddenHint";}
 else if(failure.kind==="notfound"){title="state.notFound";hint="state.emptyHint";}
 else if(failure.kind==="offline"){title="state.offline";hint="state.errorHint";}
 else if(failure.kind==="notconfigured"){title="state.notConfigured";hint="state.errorHint";}
 const {lang}=useNutrition();
 return <StateMessage kind={failure.kind==="unauthorized"?"login":failure.kind==="forbidden"?"denied":"error"} title={t(title)} message={t(hint)} lang={lang}
  onRetry={onRetry&&failure.kind!=="unauthorized"&&failure.kind!=="forbidden"?onRetry:undefined} retryLabel={t("common.retry")}
  action={failure.kind==="unauthorized"?<a className={styles.btn} href="/login?workspace=operations"><LogIn className="icon-md" aria-hidden="true"/>{t("state.signIn")}</a>:undefined}/>;
}
/** Inline result of a failed action (409/422/403…). Safety codes are listed in plain words. */
export function ActionError({failure,onReload}:{failure:Failure|null;onReload?:()=>void}){
 const {t,lang}=useNutrition();
 if(!failure)return null;
 if(failure.kind==="unauthorized")return <FailureView failure={failure}/>;
 const key=errorKey(failure.code);
 const named=allergyRefusal(failure.code,failure.details,lang==="fr"?"fr":"en");
 const msg=named??(key==="err.generic"?t("err.generic",{code:failure.code}):t(key));
 const stale=failure.code==="stale_version";
 return <div className={`${styles.banner} ${failure.kind==="conflict"||failure.kind==="invalid"?styles.bannerDanger:styles.bannerWarn}`} role="alert">
  <strong>{msg}</strong>
  {!named&&failure.details.length>0&&<p>{failure.details.map(d=>safetyLabel(lang,d)).join(" · ")}</p>}
  {stale&&onReload&&<div className={styles.actions}><button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={onReload}><RefreshCw aria-hidden="true"/>{t("common.reload")}</button></div>}
 </div>;
}
export function Notice({children}:{children:ReactNode}){
 return <div className={`${styles.banner} ${styles.bannerOk}`} role="status" aria-live="polite">{children}</div>;
}

type Tone="info"|"ok"|"warn"|"danger"|"neutral";
export function Badge({tone,children}:{tone:Tone;children:ReactNode}){
 const cls={info:styles.bInfo,ok:styles.bOk,warn:styles.bWarn,danger:styles.bDanger,neutral:styles.bNeutral}[tone];
 return <span className={`${styles.badge} ${cls}`}>{children}</span>;
}
export function toneFor(status:string|null|undefined):Tone{
 switch(status){
  case "APPROVED":case "ACKNOWLEDGED":case "DELIVERED":case "DISPATCH_APPROVED":case "RESOLVED":return "ok";
  case "PRESCRIBED":case "PLANNED":case "DRAFT":case "LOADED":case "PROPOSED":case "OPEN":return "info";
  case "RELEASED":case "PREPARED":case "DISPATCHED":case "IN_TRANSIT":case "ESCALATED":return "warn";
  case "HELD":case "EXCEPTION":case "REVOKED":case "CRITICAL":return "danger";
  default:return "neutral";
 }
}

/** Loads a resource, discarding stale async results when inputs change or the screen unmounts. */
export function useLoad<T>(loader:(signal:AbortSignal)=>Promise<Result<T>>,deps:unknown[]){
 const [state,setState]=useState<{phase:"loading"|"ready"|"failed";data?:T;failure?:Failure}>({phase:"loading"});
 const [tick,setTick]=useState(0);
 const latest=useRef(0),quiet=useRef(false);
 useEffect(()=>{
  const id=++latest.current;const ctl=new AbortController();
  if(!quiet.current)setState(s=>({phase:"loading",data:s.data}));
  quiet.current=false;
  loader(ctl.signal).then(r=>{
   if(id!==latest.current)return;
   setState(r.ok?{phase:"ready",data:r.data}:{phase:"failed",failure:r});
  });
  return()=>ctl.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[...deps,tick]);
 const reload=useCallback(()=>setTick(x=>x+1),[]);
 // Every list and record reads itself again every 30 s while the screen is visible; what is on screen stays until the answer arrives.
 useAutoRefresh(()=>{quiet.current=true;setTick(x=>x+1);},state.phase==="ready");
 return {...state,reload};
}

export function Field({label,hint,children,wide,id}:{label:string;hint?:string;children:ReactNode;wide?:boolean;id:string}){
 return <div className={`${styles.field} ${wide?styles.wide:""}`}>
  <label htmlFor={id}>{label}</label>{children}{hint&&<span className={styles.hint} id={id+"-hint"}>{hint}</span>}
 </div>;
}
/** Total and page number, with previous and next. */
export function Pager({page,size,total,onPage}:{page:number;size:number;total:number;onPage:(p:number)=>void}){
 const {t}=useNutrition();
 const pages=Math.max(1,Math.ceil(total/size));
 return <div className={styles.pager}>
  <span role="status">{t("common.total",{total})} · {t("common.page",{page:page+1,pages})}</span>
  <span className={styles.pagerActions}>
   <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={page<=0} onClick={()=>onPage(page-1)}><ChevronLeft aria-hidden="true"/>{t("common.previous")}</button>
   <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={page+1>=pages} onClick={()=>onPage(page+1)}>{t("common.next")}<ChevronRight aria-hidden="true"/></button>
  </span>
 </div>;
}
/** A button that is either wired to an action or disabled WITH a visible reason. `need` names the M26 permission the action
 * requires: a role without it sees the button disabled with that reason, never a refusal after the click. */
export function ActionButton({label,icon:Icon,onClick,reason,tone="primary",busy,need}:{label:string;icon:LucideIcon;onClick:()=>void;reason?:string|null;tone?:"primary"|"secondary"|"danger";busy?:boolean;need?:string}){
 const {online,t,lang,caps}=useNutrition();
 const why=caps.can(need)===false?notAllowedReason(lang):reason??(!online?t("disabled.offline"):null);
 const cls=tone==="danger"?styles.btnDanger:tone==="secondary"?styles.btnSecondary:"";
 const id=useId();
 return <span>
  <button type="button" className={`${styles.btn} ${cls}`} disabled={!!why||busy} aria-describedby={why?id:undefined} onClick={onClick}><Icon aria-hidden="true"/>{label}</button>
  {why&&<span id={id} className={styles.actionNote}>{why}</span>}
 </span>;
}
/** Patients of the nutrition worklist (first 100 by ward), the only patients a diet order can be written for. */
export function useWardPatients(q=""){
 const {lang}=useNutrition();
 const res=useLoad<ApiPage<WorklistRow>>(signal=>call("GET","worklist",{signal,query:{q:q.trim()||undefined,sort:"ward",dir:"asc",page:0,size:100}}),[q]);
 const rows=res.data?.items??[];
 const label=(ref:string)=>{const r=rows.find(x=>x.patientRef===ref);return r?`${r.patientLabel} · ${r.wardCode} ${r.bedCode}`:lang==="fr"?"Patient hors de la liste affichée":"Patient not in the list shown";};
 return {...res,rows,label};
}
/** Staff are shown by name from the staff directory. An unknown or unread reference is said in words, never as an identifier. */
export function useStaffLabel(){
 const {lang}=useNutrition(),directory=useStaffDirectory();
 return (id:string|null|undefined)=>!id?"—":directory.find(id)?.displayName??(lang==="fr"?"Membre du personnel":"Staff member");
}
/** Search the worklist and pick a patient. A failed read says so; it is never an empty list. */
export function PatientSelect({id,label,value,onChange,disabled,any}:{id:string;label:string;value:string;onChange:(ref:string)=>void;disabled?:boolean;any?:boolean}){
 const {t,lang}=useNutrition();
 const [q,setQ]=useState("");
 const p=useWardPatients(q);
 return <>
  <Field id={id+"-q"} label={t("wl.search")}><input id={id+"-q"} type="search" className={styles.input} maxLength={80} disabled={disabled} value={q} onChange={e=>setQ(e.target.value)}/></Field>
  <Field id={id} label={label}>
   <select id={id} className={styles.input} value={value} disabled={disabled} onChange={e=>onChange(e.target.value)}>
    <option value="">{any?t("common.any"):"—"}</option>
    {value&&!p.rows.some(r=>r.patientRef===value)&&<option value={value}>{p.label(value)}</option>}
    {p.rows.map(r=><option key={r.patientRef} value={r.patientRef}>{p.label(r.patientRef)}</option>)}
   </select>
   {p.phase==="failed"&&<span className={styles.hint} role="alert">{lang==="fr"?"La liste des patients n’a pas pu être lue. Cela ne signifie pas qu’il n’y a aucun patient.":"The patient list could not be read. This does not mean there are no patients."}</span>}
   {p.data&&p.data.total>p.rows.length&&<span className={styles.hint}>{lang==="fr"?"Liste partielle : cherchez par nom.":"Partial list: search by name."}</span>}
  </Field>
 </>;
}
export function fmtTime(_lang:Lang,iso:string|null|undefined):string{return iso?showTime(iso):"—";}
export {styles,dictionaries};
