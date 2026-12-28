"use client";
/** Shared frame of the HR and payroll screens: page head, language, permissions, names of staff, states and buttons. Uses the HR service through
 * lib/hr/client. A button the job may not use is shown disabled with the reason; the service checks again. */
import {areaTone,type AreaTone} from "../../lib/status-colours";
import {Field as KitField} from "../dashboards/kit/Form";
import {Badge as KitBadge,StateMessage,useConfirmDialog} from "../dashboards/kit";
import type {Tone as KitTone} from "../dashboards/kit";
import {ChevronLeft,ChevronRight,LogIn,RefreshCw,type LucideIcon} from "lucide-react";
import {screenLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {colleague,useStaffNames} from "../notes/use-staff-names";
import {cloneElement,createContext,useCallback,useContext,useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import type {ReactElement,ReactNode} from "react";
import styles from "./hr.module.css";
import {DwHead,DwRoot,type Drawing} from "./dw/Dw";
import {errorKey,safetyLabel,translate} from "../../lib/hr/i18n";
import type {Key,Lang} from "../../lib/hr/i18n";
import {call} from "../../lib/hr/client";
import {notAllowedReason,useCapabilities,type Capabilities} from "../ui/ActionButton";
import type {Failure,Page,Result} from "../../lib/hr/client";

type Ask=ReturnType<typeof useConfirmDialog>["ask"];
type Ctx={lang:Lang;t:(k:Key,v?:Record<string,string|number>)=>string;online:boolean;
 /** The name of the member of staff behind a recorded action; null when no one has acted yet. Never an identifier. */
 who:(id:string|null|undefined)=>string|null;ask:Ask;caps:Capabilities;
 /** The place in the page head, right of the title, where a screen puts its own actions (HrHeadActions). */
 headSlot:HTMLElement|null};
const HrContext=createContext<Ctx>({lang:"en",t:(k,v)=>translate("en",k,v),online:true,who:()=>null,ask:()=>Promise.resolve(false),caps:{phase:"unknown",can:()=>null},headSlot:null});
/** The M24 actions the HR screens offer. A button the person's role cannot use is disabled with that reason before any click. */
export const M24={staffManage:"m24:staff_manage",staffApprove:"m24:staff_approve",contractManage:"m24:contract_manage",contractApprove:"m24:contract_approve",
 rosterManage:"m24:roster_manage",rosterReview:"m24:roster_review",overtimeAuthorize:"m24:overtime_authorize",attendanceCapture:"m24:attendance_capture",
 attendanceReview:"m24:attendance_review",leaveRequest:"m24:leave_request",leaveDecide:"m24:leave_decide",rulesManage:"m24:rules_manage",rulesApprove:"m24:rules_approve",
 exposureTreat:"m24:exposure_treat",payrollPrepare:"m24:payroll_prepare",payrollApprove:"m24:payroll_approve",paymentInstruct:"m24:payment_instruct",paymentConfirm:"m24:payment_confirm",reconcile:"m24:reconcile",exportRun:"m24:export",selfRequestDecide:"m24:self_request_decide"} as const;
const M24_ASKED=Object.values(M24);
export function useHr(){return useContext(HrContext);}
/** The actions of a page (New ..., Add ..., Print): they are drawn in the page head, right of the title, never under the list.
 * A screen writes them where its state lives; the frame shows them at the top. */
export function HrHeadActions({children}:{children:ReactNode}){
 const {headSlot}=useHr();
 return headSlot?createPortal(children,headSlot):null;
}

export type HrScreen="M24-S01"|"M24-S02"|"M24-S03"|"M24-S04"|"M24-S05"|"M24-S06";

/** Page frame of the HR screens: the title the menu shows, one line of description, then the screen. The shell owns padding, menu and language. */
/** lead: a role's own line under the title (the nurse drawing); without it the page keeps its intro. */
export function HrFrame({screen,intro,lead,children,drawn,icon}:{screen:HrScreen;intro:Key;lead?:{en:string;fr:string};children:ReactNode;
 /** 9 = 9-hr.html, 11 = 11-payroll.html: the screen then wears that drawing's own scoped sheet (styles/drawn). */drawn?:Drawing;icon?:LucideIcon}){
 const [lang,setLang]=useShellLanguage();
 useFacilityProfile();
 const staff=useStaffNames();
 const {ask,dialog}=useConfirmDialog(lang);
 const caps=useCapabilities("hr",M24_ASKED);
 const [online,setOnline]=useState(true);
 const [headSlot,setHeadSlot]=useState<HTMLElement|null>(null);
 useEffect(()=>{
  setOnline(navigator.onLine);
  const up=()=>setOnline(true),down=()=>setOnline(false);
  window.addEventListener("online",up);window.addEventListener("offline",down);
  return()=>{window.removeEventListener("online",up);window.removeEventListener("offline",down);};
 },[]);
 useEffect(()=>{document.documentElement.lang=lang;},[lang]);
 const t=useCallback((k:Key,v?:Record<string,string|number>)=>translate(lang,k,v),[lang]);
 const who=useCallback((id:string|null|undefined)=>{
  if(!id)return null;
  const found=colleague(staff,String(id));
  return found?.displayName??(lang==="fr"?"Nom non disponible":"Name not available");
 },[staff,lang]);
 const change=(value:string)=>{
  const next:Lang=value==="fr"?"fr":"en";setLang(next);
 };
 const langSelect=<OutsideShell><select id="m24-lang" value={lang} onChange={e=>change(e.target.value)} aria-label="Language / Langue">
  <option value="en">English</option><option value="fr">Français</option></select></OutsideShell>;
 const offline=!online&&<div className={`${styles.banner} ${styles.bannerWarn}`} role="status"><strong>{t("state.offline")}</strong></div>;
 if(drawn&&icon)return <HrContext.Provider value={{lang,t,online,who,ask,caps,headSlot}}>
  <section className={styles.dwPage} aria-labelledby="hr-heading" lang={lang} data-screen-id={screen}>
   <DwRoot n={drawn}>
    <DwHead id="hr-heading" title={screenLabel(screen,lang)} sub={lead?.[lang]??t(intro)} icon={icon} acts={<span ref={setHeadSlot} data-head-actions="" style={{display:"contents"}}/>}/>
    {langSelect}{offline}
    {children}
    {dialog}
   </DwRoot>
  </section>
 </HrContext.Provider>;
 return <HrContext.Provider value={{lang,t,online,who,ask,caps,headSlot}}>
  <section className={styles.page} aria-labelledby="hr-heading" lang={lang} data-screen-id={screen}>
   <div className={styles.head}>
    <div><h1 id="hr-heading">{screenLabel(screen,lang)}</h1><p className={styles.lead}>{lead?.[lang]??t(intro)}</p></div>
    <div className="button-row" ref={setHeadSlot} data-head-actions=""/>
    {langSelect}
   </div>
   {offline}
   {children}
   {dialog}
  </section>
 </HrContext.Provider>;
}

export function Loading(){
 const {t}=useHr();
 return <StateMessage kind="loading" message={t("state.loading")}/>;
}
/** A read that succeeded and found nothing: quiet words, never an alarm. */
export function Empty({message}:{message?:Key}){
 const {t}=useHr();
 return <StateMessage kind="empty" message={t(message??"state.empty")}/>;
}
/** What a list shows when its read failed: sign in, not permitted, or the failure with "Try again". Never zero. */
export function FailureView({failure,onRetry}:{failure:Failure;onRetry?:()=>void}){
 const {t,lang}=useHr();
 if(failure.kind==="unauthorized")return <StateMessage kind="login" title={t("state.unauthorized")} message={t("state.unauthorizedHint")}
  action={<a className="button-primary" href="/login?workspace=operations"><LogIn aria-hidden="true"/>{t("state.signIn")}</a>}/>;
 if(failure.kind==="forbidden")return <StateMessage kind="denied" title={t("state.forbidden")} message={t("state.forbiddenHint")}/>;
 const title:Key=failure.kind==="notfound"?"state.notFound":failure.kind==="offline"?"state.offline":failure.kind==="notconfigured"?"state.notConfigured":"state.error";
 return <StateMessage kind="error" lang={lang} title={t(title)} message={t(failure.kind==="notfound"?"state.emptyHint":"state.errorHint")} onRetry={onRetry} retryLabel={t("common.retry")}/>;
}
/** Result of a refused action, shown next to the form it belongs to. Safety reasons are listed in plain words. */
export function ActionError({failure,onReload}:{failure:Failure|null;onReload?:()=>void}){
 const {t,lang}=useHr();
 if(!failure)return null;
 if(failure.kind==="unauthorized")return <FailureView failure={failure}/>;
 const stale=failure.code==="stale_version";
 return <div className={`${styles.banner} ${failure.kind==="conflict"||failure.kind==="invalid"?styles.bannerDanger:styles.bannerWarn}`} role="alert">
  <strong>{t(errorKey(failure.code))}</strong>
  {failure.details.length>0&&<p>{failure.details.map(d=>safetyLabel(lang,d)).join(" · ")}</p>}
  {stale&&onReload&&<div className={styles.actions}><button type="button" className="button-secondary" onClick={onReload}><RefreshCw aria-hidden="true"/>{t("common.reload")}</button></div>}
 </div>;
}
export function Notice({children}:{children:ReactNode}){
 return <div className={`${styles.banner} ${styles.bannerOk}`} role="status">{children}</div>;
}

type Tone=AreaTone;
const KIT_TONE:Record<Tone,KitTone|undefined>={info:"info",ok:"good",warn:"warning",danger:"urgent",critical:"critical",neutral:undefined};
/** A status word with its colour; the word carries the meaning. */
export function Badge({tone,children}:{tone:Tone;children:ReactNode}){
 return <KitBadge tone={KIT_TONE[tone]}>{children}</KitBadge>;
}
/** The colour of a stored state, from the one list of the platform (lib/status-colours.ts). */
export const toneFor=(status:string|null|undefined):Tone=>areaTone(status);

/** Loads a resource, discarding stale async results when inputs change or the screen unmounts. With `refresh` it reads again
 * every 30 seconds and on return to the page, keeping the rows on screen while it reads. */
export function useLoad<T>(loader:(signal:AbortSignal)=>Promise<Result<T>>,deps:unknown[],refresh=false){
 const [state,setState]=useState<{phase:"loading"|"ready"|"failed";data?:T;failure?:Failure}>({phase:"loading"});
 const [tick,setTick]=useState(0);
 const latest=useRef(0);
 useEffect(()=>{
  const id=++latest.current;const ctl=new AbortController();
  setState(s=>({phase:"loading",data:s.data}));
  loader(ctl.signal).then(r=>{
   if(id!==latest.current)return;
   setState(r.ok?{phase:"ready",data:r.data}:{phase:"failed",failure:r});
  });
  return()=>ctl.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[...deps,tick]);
 const reload=useCallback(()=>setTick(x=>x+1),[]);
 useAutoRefresh(reload,refresh);
 return {...state,reload};
}
/** How many records wait in each status of a worklist, for the status tabs. A status whose count could not be read shows no number. */
export function useStatusCounts(route:string,statuses:readonly string[],query:Record<string,string|undefined>,deps:unknown[]):Record<string,number|undefined>{
 const [counts,setCounts]=useState<Record<string,number|undefined>>({});
 const [tick,setTick]=useState(0);
 useEffect(()=>{
  const ctl=new AbortController();
  void Promise.all(statuses.map(status=>call<Page<unknown>>("GET",route,{signal:ctl.signal,query:{...query,status,page:0,size:1}}))).then(results=>{
   if(ctl.signal.aborted)return;
   const next:Record<string,number|undefined>={};
   results.forEach((r,i)=>{next[statuses[i]]=r.ok&&typeof r.data?.total==="number"?r.data.total:undefined;});
   setCounts(next);
  });
  return()=>ctl.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[...deps,tick]);
 useAutoRefresh(()=>setTick(x=>x+1));
 return counts;
}

/** The shared kit field (required mark, hint and error wiring) keyed by the control id used across HR. */
export function Field({label,hint,children,wide,id,required}:{label:string;hint?:string;children:ReactElement<Record<string,unknown>>;wide?:boolean;id:string;required?:boolean}){
 const {lang}=useHr();
 return <KitField label={label} lang={lang} hint={hint} wide={wide} required={required}>{cloneElement(children,{id})}</KitField>;
}
export function Pager({page,size,total,onPage}:{page:number;size:number;total:number;onPage:(p:number)=>void}){
 const {t}=useHr();
 const pages=Math.max(1,Math.ceil(total/size));
 return <div className={styles.pager}>
  <span role="status">{t("common.total",{total})} · {t("common.page",{page:page+1,pages})}</span>
  {pages>1&&<span className={styles.actions}>
   <button type="button" className="button-secondary" disabled={page<=0} onClick={()=>onPage(page-1)}><ChevronLeft aria-hidden="true"/>{t("common.previous")}</button>
   <button type="button" className="button-secondary" disabled={page+1>=pages} onClick={()=>onPage(page+1)}><ChevronRight aria-hidden="true"/>{t("common.next")}</button>
  </span>}
 </div>;
}
/** A button that is either wired to an action or disabled WITH a visible reason. `confirmFor` names the person or record the action
 * commits to and asks in a dialog first. One primary per form or view; everything else is secondary. */
export function ActionButton({label,icon:Icon,onClick,reason,tone="secondary",busy,confirmFor,need}:{label:string;icon:LucideIcon;onClick:()=>void;reason?:string|null;tone?:"primary"|"secondary"|"danger";busy?:boolean;confirmFor?:string;
 /** The M24 permission this action needs: without it the button is disabled with that reason. */need?:string}){
 const {online,t,lang,ask,caps}=useHr();
 const why=caps.can(need)===false?notAllowedReason(lang):reason??(!online?t("disabled.offline"):null);
 const id=`why-${label.replace(/\W+/g,"-")}`;
 const act=async()=>{
  if(confirmFor&&!(await ask({title:label,message:lang==="fr"?`${label} : ${confirmFor}. Confirmez pour continuer.`:`${label}: ${confirmFor}. Confirm to continue.`,confirmLabel:label,tone:tone==="danger"?"danger":"primary"})))return;
  onClick();
 };
 return <span className={styles.action}>
  <button type="button" className={`button-${tone}`} disabled={!!why||busy} aria-describedby={why?id:undefined} onClick={()=>void act()}><Icon aria-hidden="true"/>{label}</button>
  {why&&<span id={id} className={styles.actionNote}>{why}</span>}
 </span>;
}
export function fmtTime(_lang:Lang,iso:string|null|undefined):string{return iso?showTime(iso):"—";}
/** A calendar day ("2026-12-05") in the hospital date format. Read at midday UTC so no time zone moves it to another day. */
export function fmtDay(day:string|null|undefined):string{
 if(!day)return "—";
 return /^\d{4}-\d{2}-\d{2}$/.test(day)?showTime(day+"T12:00:00Z",{utc:true}).split(" ")[0]:day;
}
export {styles};
