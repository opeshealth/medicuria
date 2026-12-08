"use client";
// Shared frame and small parts of the hospital statistician screens. The look comes from the tokens of app/globals.css and the shared kit.
import {createContext,useCallback,useContext,useEffect,useMemo,useState} from "react";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import type {ReactNode} from "react";
import {BadgeCheck,CheckCheck,Circle,CircleAlert,CircleCheck,CircleDashed,CircleDot,CircleSlash,CircleX,Clock,History,Hourglass,MailCheck,PencilLine,Send,Undo2} from "lucide-react";
import type {LucideIcon} from "lucide-react";
import {Badge,StateMessage} from "../dashboards/kit";
import type {StateKind,Tone} from "../dashboards/kit";
import {useFacilityProfile} from "../../lib/facility-profile";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useStaffNames} from "../notes/use-staff-names";
import {fmtDay,fmtTime,humanize,useLoad} from "../analytics/ui";
import an from "../analytics/analytics.module.css";
import {isModuleDisabled} from "../../lib/statistics/client";
import type {Failure} from "../../lib/statistics/client";
import {ENDPOINT_AREAS} from "../../lib/statistics/areas.mjs";
import type {FlatRow,StatArea} from "../../lib/statistics/types";
import type {StatReportType} from "../../lib/statistics/reports";
import styles from "./statistics.module.css";
import {has,tr} from "./i18n";
import type {Key,Lang} from "./i18n";
import {todayIn} from "./periods";

export {an,styles,fmtDay,fmtTime,useLoad};
export type T=(key:Key,vars?:Record<string,string|number>)=>string;
type Ctx={lang:Lang;t:T;zone:string|null;today:string;facility:string;facilityCode:string|null;who:(id:string|null|undefined)=>string};
const StatContext=createContext<Ctx>({lang:"en",t:(k,v)=>tr("en",k,v),zone:null,today:"",facility:"",facilityCode:null,who:()=>"—"});
export function useStat(){return useContext(StatContext);}

/** Every endpoint area, in the order of the contract. */
export const ALL_AREAS=Object.freeze(Object.keys(ENDPOINT_AREAS)) as readonly StatArea[];
/** The address of a statistician screen. */
export const screenHref=(id:string,query="")=>screenPath(id)+query;

/** Language, hospital name, time zone and today's date for the screens below it. `today` is empty until the browser has read the clock. */
export function StatProvider({screen,children}:{screen:string;children:ReactNode}){
 const [shellLang]=useShellLanguage();
 const lang:Lang=shellLang==="fr"?"fr":"en";
 const profile=useFacilityProfile();
 const staff=useStaffNames();
 const zone=profile.timeZone??null;
 const [today,setToday]=useState("");
 useEffect(()=>{setToday(todayIn(zone));},[zone]);
 const t=useCallback<T>((k,v)=>tr(lang,k,v),[lang]);
 const who=useCallback((id:string|null|undefined)=>{
  if(!id)return "—";
  const hit=staff.people.find(p=>p.practitionerId.toLowerCase()===id.toLowerCase());
  return hit?hit.displayName:tr(lang,"common.nameUnavailable");
 },[staff,lang]);
 const code=(profile.values as Record<string,unknown>).facilityCode;
 const value=useMemo<Ctx>(()=>({lang,t,zone,today,facility:profile.values.hospitalName??"",facilityCode:typeof code==="string"&&code.trim()?code.trim():null,who}),
  [lang,t,zone,today,profile.values.hospitalName,code,who]);
 return <StatContext.Provider value={value}><div className={`${an.root} ${styles.root}`} data-screen-id={screen} lang={lang}>{children}</div></StatContext.Provider>;
}
/** Page title, one line of description and at most three page actions. */
export function PageHead({title,intro,children}:{title:Key;intro:Key;children?:ReactNode}){
 const {t}=useStat();
 return <header className={styles.head}>
  <div className={an.headerText}><h1>{t(title)}</h1><p className={an.intro}>{t(intro)}</p></div>
  {children&&<div className={styles.pageActions}>{children}</div>}
 </header>;
}
export function Section({id,title,children,aside}:{id:string;title:string;children:ReactNode;aside?:ReactNode}){
 return <section className={an.panel} aria-labelledby={id}>
  <div className={styles.sectionHead}><h2 id={id}>{title}</h2>{aside}</div>
  {children}
 </section>;
}

const CODES:Record<string,Key>={
 stale_version:"err.stale",report_exists:"err.reportExists",invalid_transition:"err.transition",approver_must_be_independent:"err.independentApprover",
 reviewer_must_be_independent:"err.independentReviewer",reason_required:"err.reason",revision_open:"err.revisionOpen",invalid_period:"err.period",
 invalid_submission:"err.submission",invalid_manual_entry:"err.manual",invalid_correction:"err.correction",content_too_large:"err.tooLarge",not_found:"err.notFound"
};
/** The plain words for a failure. A named refusal of the service comes first, then "not allowed", "module not switched on", and the general ones. */
export function failKey(f:Failure):Key{
 if(Object.hasOwn(CODES,f.code))return CODES[f.code];
 if(f.kind==="forbidden")return "err.forbidden";
 if(f.kind==="unauthorized")return "err.signIn";
 if(f.kind==="offline")return "err.offline";
 if(isModuleDisabled(f)&&!f.code.startsWith("analytics_"))return "err.moduleOff";
 if(f.kind==="conflict")return "err.conflict";
 if(f.kind==="notfound")return "err.notFound";
 return "err.generic";
}
export const isOff=(f:Failure)=>failKey(f)==="err.moduleOff";
/** What a list or a section shows when its read failed: never an empty list, never zero. */
export function Fail({failure,onRetry,what}:{failure:Failure;onRetry?:()=>void;what?:string}){
 const {t,lang}=useStat();
 const key=failKey(failure);
 const kind:StateKind=key==="err.forbidden"?"denied":key==="err.signIn"?"login":key==="err.moduleOff"||key==="err.offline"?"unavailable":"error";
 const retry=onRetry&&key!=="err.forbidden"&&key!=="err.signIn"&&key!=="err.moduleOff";
 return <StateMessage kind={kind} lang={lang} title={what} message={t(key)} onRetry={retry?onRetry:undefined} retryLabel={t("common.retry")}/>;
}
export function Busy(){const {t,lang}=useStat();return <StateMessage kind="loading" lang={lang} message={t("state.loading")}/>;}
export function Nothing({message}:{message:Key}){const {t,lang}=useStat();return <StateMessage kind="empty" lang={lang} message={t(message)}/>;}
/** The result of a failed action, next to the action. */
export function ActionAlert({failure,children}:{failure:Failure|null;children?:ReactNode}){
 const {t}=useStat();
 if(!failure)return null;
 return <div role="alert" className={styles.alert}><CircleAlert aria-hidden="true"/><span>{t(failKey(failure))} {children}</span></div>;
}
export function Alert({children}:{children:ReactNode}){
 return <div role="alert" className={styles.alert}><CircleAlert aria-hidden="true"/><span>{children}</span></div>;
}
/** Whether two time zones show the same clock now. An unknown zone is not the same as any. */
function sameClock(a:string,b:string):boolean{
 try{
  const at=(timeZone:string)=>new Intl.DateTimeFormat("en-GB",{timeZone,day:"2-digit",hour:"2-digit",minute:"2-digit"}).format(new Date());
  return at(a)===at(b);
 }catch{return false;}
}
/**
 * Said above the due dates when the report service works them out in another time zone than the hospital's: the times shown are right,
 * but "09:00" of the setting is then not 09:00 at the hospital. Nothing is said while either zone is not known.
 */
export function DueZoneNote({zone}:{zone:string|null|undefined}){
 const {t,zone:hospital}=useStat();
 if(!zone||!hospital||sameClock(zone,hospital))return null;
 return <p className={styles.rmaNote} role="note">{t("due.zoneNote",{zone,hospital})}</p>;
}
export function Done({children}:{children:ReactNode}){return <div role="status" className={`${an.banner} ${an.bannerOk}`}>{children}</div>;}

const TONES:Record<string,Tone|undefined>={DRAFT:"info",READY:"warning",APPROVED:"good",SUBMITTED:"good",ACKNOWLEDGED:"good",RETURNED:"urgent",OPEN:"warning",ENTERED:"warning",
 REVIEWED:"good",RESOLVED:"good",REJECTED:"urgent"};
/** The icon of each workflow status: with the word, it says the status without colour (greyscale print, colour blindness). */
const ICONS:Record<string,LucideIcon|undefined>={NOT_STARTED:Circle,DRAFT:PencilLine,READY:Hourglass,APPROVED:BadgeCheck,SUBMITTED:Send,ACKNOWLEDGED:MailCheck,RETURNED:Undo2,
 SUPERSEDED:History,OPEN:CircleDot,RESOLVED:CircleCheck,WITHDRAWN:CircleSlash,ENTERED:Clock,REVIEWED:CheckCheck,REJECTED:CircleX};
/** A workflow status in words with its icon; the colour only supports them. */
export function StatusBadge({status}:{status:string|null|undefined}){
 const {t}=useStat();
 const code=status??"NOT_STARTED";
 const key="status."+code;
 return <Badge tone={TONES[code]} icon={ICONS[code]??CircleDashed}>{has(key)?t(key):humanize(status)}</Badge>;
}
/**
 * The one polite live region of a screen. It stays mounted from the first render, so a change of its words (figures being read, on screen,
 * partly unread) is announced once, without moving the focus.
 */
export function Announce({children}:{children:ReactNode}){return <p className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">{children}</p>;}
export function areaName(t:T,area:string):string{const key="area."+area;return has(key)?t(key):humanize(area);}
export function typeName(t:T,lang:Lang,key:string,types?:StatReportType[]|null):string{
 const hit=types?.find(x=>x.key===key);
 const own=hit?(lang==="fr"?hit.fr:hit.en):undefined;
 if(typeof own==="string"&&own.trim())return own;
 return has("type."+key)?t(("type."+key) as Key):humanize(key);
}
/** A breakdown in words: "Ward: MED · Sex: Female"; the total of an indicator reads "Total". */
export function breakdownWords(t:T,dims:Record<string,unknown>|null|undefined):string{
 const entries=Object.entries(dims??{});
 if(entries.length===0)return t("fig.total");
 return entries.map(([k,v])=>{
  const name=has("dim."+k)?t(("dim."+k) as Key):humanize(k);
  const value=has("value."+String(v))?t(("value."+String(v)) as Key):String(v??"");
  return name+t("common.colon")+value;
 }).join(" · ");
}
/** How often something was done, in words: "Once", "2 times". */
export function timesWords(t:T,n:number):string{return n===1?t("rep.once"):t("rep.times",{n});}
export function periodWords(from:string,to:string):string{return from===to?fmtDay(from):fmtDay(from)+" → "+fmtDay(to);}
/** The label of an indicator key from rows already on screen; a readable form of the key when it is not among them. */
export function indicatorWords(rows:FlatRow[],key:string):string{
 return rows.find(r=>r.indicatorKey===key)?.indicator||humanize(key.includes(".")?key.slice(key.indexOf(".")+1):key);
}
