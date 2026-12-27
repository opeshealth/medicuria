"use client";
/** Shared frame of the statistics screens of this folder: page head, language, loading, empty and refused states, buttons, pages and date formats.
 * Reads go through lib/analytics/client; a failed read is always shown as failed, never as an empty list. */
import {screenLabel,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {ChevronLeft,ChevronRight,LogIn} from "lucide-react";
import type {LucideIcon} from "lucide-react";
import {Badge as KitBadge,Button,StateMessage} from "../dashboards/kit";
import type {StateKind,Tone as KitTone} from "../dashboards/kit";
import {colleague,useStaffNames} from "../notes/use-staff-names";
import {createContext,useCallback,useContext,useEffect,useId,useRef,useState} from "react";
import type {ReactNode} from "react";
import styles from "./analytics.module.css";
import {errorKey,safetyLabel,translate} from "../../lib/analytics/i18n";
import type {Key,Lang} from "../../lib/analytics/i18n";
import type {Failure,Result} from "../../lib/analytics/client";

type Ctx={lang:Lang;t:(k:Key,v?:Record<string,string|number>)=>string;online:boolean;who:(id:string|null|undefined)=>string};
/** Lets a part of these screens (the small-number rules) be shown in a dialog elsewhere, without the page frame. */
export const AnContext=createContext<Ctx>({lang:"en",t:(k,v)=>translate("en",k,v),online:true,who:()=>"—"});
export function useAn(){return useContext(AnContext);}

const SCREEN:Record<string,string>={dashboard:"M28-S01",clinical:"M28-S02",financial:"M28-S03",reports:"M28-S04",exports:"M28-S05"};

/** Page frame of these screens: the page title (the same words as the menu), a one-line description, then the task.
 * The shell gives the padding and the menu; moving between these screens is the menu's job. */
export function AnFrame({active,intro,children}:{active:string;intro:Key;children:ReactNode}){
 const [lang,setLang]=useShellLanguage();
 useFacilityProfile();
 const staff=useStaffNames();
 const [online,setOnline]=useState(true);
 useEffect(()=>{
  setOnline(navigator.onLine);
  const up=()=>setOnline(true),down=()=>setOnline(false);
  window.addEventListener("online",up);window.addEventListener("offline",down);
  return()=>{window.removeEventListener("online",up);window.removeEventListener("offline",down);};
 },[]);
 useEffect(()=>{document.documentElement.lang=lang;},[lang]);
 const t=useCallback((k:Key,v?:Record<string,string|number>)=>translate(lang,k,v),[lang]);
 // People are shown by name. When the staff list cannot be read, or the person is not in it, the screen says so in words.
 const who=useCallback((id:string|null|undefined)=>{
  if(!id)return "—";
  const hit=colleague(staff,id);
  return hit?hit.displayName:lang==="fr"?"Nom non disponible":"Name not available";
 },[staff,lang]);
 return <AnContext.Provider value={{lang,t,online,who}}>
  <div className={styles.root} data-screen-id={SCREEN[active]}>
   <header className={styles.header}>
    <div className={styles.headerText}>
     <h1>{screenLabel(SCREEN[active],lang)}</h1>
     <p className={styles.intro}>{t(intro)}</p>
    </div>
    <OutsideShell><div className={styles.langBox}>
     <label htmlFor="m28-lang">{t("lang.label")}</label>
     <select id="m28-lang" value={lang} onChange={e=>setLang(e.target.value==="fr"?"fr":"en")}>
      <option value="en">English</option><option value="fr">Français</option>
     </select>
    </div></OutsideShell>
   </header>
   {!online&&<StateMessage kind="unavailable" message={t("state.offline")}/>}
   {children}
  </div>
 </AnContext.Provider>;
}

export function Loading(){
 const {t}=useAn();
 return <StateMessage kind="loading" message={t("state.loading")}/>;
}
export function Empty({hint=true,message}:{hint?:boolean;message?:Key}){
 const {t}=useAn();
 return hint?<StateMessage kind="empty" title={t(message??"state.empty")} message={t("state.emptyHint")}/>:<StateMessage kind="empty" message={t(message??"state.empty")}/>;
}
/** What a list shows when its read failed: what happened, what to do, and "Try again" where trying again can help. */
export function FailureView({failure,onRetry}:{failure:Failure;onRetry?:()=>void}){
 const {t,lang}=useAn();
 const kind:StateKind=failure.kind==="unauthorized"?"login":failure.kind==="forbidden"?"denied":failure.kind==="offline"||failure.kind==="notconfigured"?"unavailable":failure.kind==="notfound"?"empty":"error";
 let title:Key="state.error",hint:Key="state.errorHint";
 if(failure.kind==="unauthorized"){title="state.unauthorized";hint="state.unauthorizedHint";}
 else if(failure.kind==="forbidden"){title="state.forbidden";hint="state.forbiddenHint";}
 else if(failure.kind==="notfound"){title="state.notFound";hint="state.emptyHint";}
 else if(failure.kind==="offline"){title="state.offline";hint="state.errorHint";}
 else if(failure.kind==="notconfigured"){title="state.notConfigured";hint="state.notConfiguredHint";}
 const canRetry=onRetry&&failure.kind!=="unauthorized"&&failure.kind!=="forbidden";
 return <StateMessage kind={kind} lang={lang} title={t(title)} message={t(hint)} onRetry={canRetry?onRetry:undefined} retryLabel={t("common.retry")}
  action={failure.kind==="unauthorized"?<Button href={screenPath("G-S01")} icon={LogIn}>{t("state.signIn")}</Button>:undefined}/>;
}
/** Result of a failed action, shown next to the action. Safety reasons are listed in plain words. */
export function ActionError({failure,onReload}:{failure:Failure|null;onReload?:()=>void}){
 const {t,lang}=useAn();
 if(!failure)return null;
 if(failure.kind==="unauthorized")return <FailureView failure={failure}/>;
 const key=errorKey(failure.code);
 const msg=key==="err.generic"?t("err.generic",{code:failure.code.replace(/[_.\-]+/g," ")}):t(key);
 const stale=failure.code==="stale_version";
 return <div role="alert"><StateMessage kind={failure.kind==="forbidden"?"denied":"error"} lang={lang} title={msg} message={failure.details.map(d=>safetyLabel(lang,d)).join(" · ")}
  onRetry={stale?onReload:undefined} retryLabel={t("common.reload")}/></div>;
}
export function Notice({children}:{children:ReactNode}){
 return <div className={`${styles.banner} ${styles.bannerOk}`} role="status">{children}</div>;
}

type Tone="info"|"ok"|"warn"|"danger"|"neutral";
const KIT_TONE:Record<Tone,KitTone|undefined>={info:"info",ok:"good",warn:"warning",danger:"urgent",neutral:undefined};
/** A state in words; the colour only supports the word. */
export function Badge({tone,children}:{tone:Tone;children:ReactNode}){
 return <KitBadge tone={KIT_TONE[tone]}>{children}</KitBadge>;
}
export function toneFor(status:string|null|undefined):Tone{
 switch(status){
  case "OK":case "SUCCEEDED":case "READY":case "APPROVED":case "VERIFIED":return "ok";
  case "QUEUED":case "REQUESTED":case "PENDING":case "RUNNING":case "DRAFT":return "info";
  case "INCOMPLETE":case "STALE":return "warn";
  case "FAILED":case "REJECTED":case "EXPIRED":case "SUSPENDED":return "danger";
  default:return "neutral";
 }
}

/**
 * Loads a resource when the screen opens and keeps it fresh: it is read again every 30 seconds, when the page becomes visible and when the
 * connection returns. A timed read keeps what is on screen and never interrupts typing; pass live=false for a read that fills a form.
 * Results of an older request are discarded when inputs change or the screen unmounts.
 */
export function useLoad<T>(loader:(signal:AbortSignal)=>Promise<Result<T>>,deps:unknown[],live=true){
 const [state,setState]=useState<{phase:"loading"|"ready"|"failed";data?:T;failure?:Failure}>({phase:"loading"});
 const [tick,setTick]=useState(0);
 const latest=useRef(0),quiet=useRef(false),phase=useRef(state.phase);phase.current=state.phase;
 useEffect(()=>{
  const id=++latest.current;const ctl=new AbortController();
  const silent=quiet.current&&phase.current==="ready";quiet.current=false;
  if(!silent)setState(s=>({phase:"loading",data:s.data}));
  loader(ctl.signal).then(r=>{
   if(id!==latest.current)return;
   if(r.ok)setState({phase:"ready",data:r.data});
   else if(!silent)setState({phase:"failed",failure:r});
  });
  return()=>ctl.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[...deps,tick]);
 const reload=useCallback(()=>setTick(x=>x+1),[]);
 useAutoRefresh(()=>{
  if(phase.current!=="ready"||document.activeElement?.matches("input,textarea,select"))return;
  quiet.current=true;setTick(x=>x+1);
 },live);
 return {...state,reload};
}

export function Field({label,hint,children,wide,id}:{label:string;hint?:string;children:ReactNode;wide?:boolean;id:string}){
 return <div className={`${styles.field} ${wide?styles.wide:""}`}>
  <label htmlFor={id}>{label}</label>{children}{hint&&<span className={styles.hint} id={id+"-hint"}>{hint}</span>}
 </div>;
}
export function Pager({page,size,total,onPage}:{page:number;size:number;total:number;onPage:(p:number)=>void}){
 const {t}=useAn();
 const pages=Math.max(1,Math.ceil(total/size));
 return <div className={styles.pager}>
  <span role="status">{t("common.total",{total})} · {t("common.page",{page:page+1,pages})}</span>
  <span className={styles.actions}>
   <Button icon={ChevronLeft} disabled={page<=0} onClick={()=>onPage(page-1)}>{t("common.previous")}</Button>
   <Button icon={ChevronRight} disabled={pages<=page+1} onClick={()=>onPage(page+1)}>{t("common.next")}</Button>
  </span>
 </div>;
}
/** A button that is either wired to an action or disabled with the reason written under it. */
export function ActionButton({label,icon,onClick,reason,tone="primary",busy}:{label:string;icon?:LucideIcon;onClick:()=>void;reason?:string|null;tone?:"primary"|"secondary"|"danger";busy?:boolean}){
 const {online,t}=useAn();
 const why=reason??(!online?t("disabled.offline"):null);
 const id=useId();
 return <span className={styles.action}>
  <Button variant={tone} icon={icon} disabled={!!why} busy={busy} aria-describedby={why?id:undefined} onClick={onClick}>{label}</Button>
  {why&&<span id={id} className={styles.actionNote}>{why}</span>}
 </span>;
}
export function fmtTime(_lang:Lang,iso:string|null|undefined):string{
 if(!iso)return "—";
 return Number.isNaN(new Date(iso).getTime())?"—":showTime(iso);
}
/** A readable form of an internal key ("WARD_GROUP" → "Ward group"); used only when no proper label exists. */
export function humanize(key:string|null|undefined):string{if(!key)return "—";const s=String(key).replace(/[_.\-:]+/g," ").replace(/([a-z])([A-Z])/g,"$1 $2").trim().toLowerCase();return s.charAt(0).toUpperCase()+s.slice(1);}
/** A calendar day (YYYY-MM-DD) in the hospital date format, without a time. */
export function fmtDay(day:string|null|undefined):string{return day?showTime(/^\d{4}-\d{2}-\d{2}$/.test(day)?day+"T12:00:00":day).split(" ")[0]:"—";}
const DIM:Record<string,[string,string]>={ALL:["All","Tous"],TOTAL:["Total","Total"],WARD:["Ward","Service"],UNIT:["Unit","Unité"],DEPARTMENT:["Department","Département"],SERVICE:["Service","Service"],SPECIALTY:["Specialty","Spécialité"],SEX:["Sex","Sexe"],GENDER:["Sex","Sexe"],AGE_BAND:["Age band","Tranche d’âge"],AGE_GROUP:["Age band","Tranche d’âge"],PAYER:["Payer","Payeur"],PAYER_TYPE:["Payer type","Type de payeur"],FACILITY:["Facility","Établissement"],SITE:["Site","Site"],ENCOUNTER_TYPE:["Encounter type","Type de venue"],CLASS:["Class","Classe"],DIAGNOSIS:["Diagnosis","Diagnostic"],PROGRAMME:["Programme","Programme"],PROGRAM:["Programme","Programme"],DAY:["Day","Jour"],WEEK:["Week","Semaine"],MONTH:["Month","Mois"],QUARTER:["Quarter","Trimestre"],YEAR:["Year","Année"],MALE:["Male","Masculin"],FEMALE:["Female","Féminin"],OTHER:["Other","Autre"],UNKNOWN:["Unknown","Inconnu"],NONE:["None","Aucun"]};
/** Breakdown key in plain words (EN/FR). A "group:value" key translates the group and keeps the value.
 * An unknown key is shown as the code itself, the same in both languages, so a French screen never shows an English guess. */
export function dimLabel(lang:Lang,key:string|null|undefined):string{const k=String(key??"").trim();if(!k)return "—";const w=DIM[k.toUpperCase()];if(w)return lang==="fr"?w[1]:w[0];const m=/^([A-Za-z_]+)\s*[:=]\s*(.+)$/.exec(k);if(m){const g=DIM[m[1].toUpperCase()],v=DIM[m[2].toUpperCase()];if(g)return (lang==="fr"?g[1]:g[0])+" : ".slice(lang==="fr"?0:1)+(v?(lang==="fr"?v[1]:v[0]):m[2]);}return k;}
export {styles};
