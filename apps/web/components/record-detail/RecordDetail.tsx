"use client";
/**
 * Shared frame of the one-record pages: a way back to the list, one h1, the record's own facts as the service returned them,
 * its history when the service keeps one, and links to related work. Reads go only through the authenticated same-origin
 * proxies; the reference is checked before any read; nothing about the record is written to the address bar beyond the record
 * page itself, to browser storage or to logs. Each failure has its own wording: not found, not permitted, signed out,
 * switched off, not set up, offline and unavailable.
 */
import {identityAge} from "../../lib/consultation/queue-row-words.mjs";
import Link from "next/link";
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {ArrowLeft,ClipboardList,ExternalLink,FolderOpen,History,Link2,type LucideIcon} from "lucide-react";
import {PatientBanner} from "../dashboards/kit";
import {DRAWING_OF,DrawnBack,DrawnFacts,DrawnFrame,DrawnHead,DrawnLinks,DrawnTable,DrawnTimeline,Panel,StateMessage,useVariant,type DrawingWrap} from "./drawn-kit";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {allergyGapWords} from "../../lib/allergies/allergy-reading.mjs";
import {recordNumber,sexShort} from "../../lib/registry/patient-search";
import {screenLabel,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {setPatientHandoff} from "../encounters/patient-handoff";
import {useStaffNames} from "../notes/use-staff-names";
import {RECORD_PAGES,validRecordId,type RecordKind} from "./detail-routes.mjs";
import {DETAIL_TEXT,type DetailText,type Lang} from "./record-detail-text";
import css from "./record-detail.module.css";

export type Row=Record<string,unknown>;
export const s=(v:unknown)=>v==null?"":String(v);
export const rows=(v:unknown):Row[]=>Array.isArray(v)?v.filter((x):x is Row=>!!x&&typeof x==="object"):[];
export type Failure="notfound"|"denied"|"signin"|"off"|"setup"|"offline"|"unavailable";
export type Read<T>={ok:true;data:T}|{ok:false;failure:Failure};

/** The plain reason a read failed, from the HTTP status and the error word the proxy returned. */
export function failureOf(status:number,code:string):Failure{
 if(status===0&&code==="offline")return "offline";
 if(status===401)return "signin";
 if(status===403)return "denied";
 if(status===404)return "notfound";
 if(code==="module_not_authorized")return "off";
 if(status===422||code==="cell_not_integrated"||/(_not_configured|_not_deployed)$/.test(code))return "setup";
 return "unavailable";
}

/** One same-origin GET through an allow-listed proxy. The path is built by the caller from a reference already checked. */
export async function readJson<T>(path:string):Promise<Read<T>>{
 if(typeof navigator!=="undefined"&&navigator.onLine===false)return {ok:false,failure:"offline"};
 try{
  const res=await fetch(path,{method:"GET",headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error"});
  let body:unknown=null;
  try{body=await res.json();}catch{return {ok:false,failure:res.ok?"unavailable":failureOf(res.status,"")};}
  if(res.ok)return {ok:true,data:body as T};
  const err=body as {error?:unknown;code?:unknown}|null;
  const code=typeof err?.code==="string"?err.code:typeof err?.error==="string"?err.error:"";
  return {ok:false,failure:failureOf(res.status,code)};
 }catch{return {ok:false,failure:"unavailable"};}
}

/** Reads one record when the page opens. The reference is checked first: a malformed one is "not found" and nothing is fetched. */
export function useRecord<T>(id:string,load:(id:string)=>Promise<Read<T>>){
 const [state,setState]=useState<{kind:"loading"}|{kind:"ready";data:T}|{kind:"failed";failure:Failure}>({kind:"loading"});
 const ticket=useRef(0);
 const reload=useCallback(async()=>{
  const mine=++ticket.current;
  if(!validRecordId(id)){setState({kind:"failed",failure:"notfound"});return;}
  setState(previous=>previous.kind==="ready"?previous:{kind:"loading"});
  const r=await load(id.toLowerCase());
  if(mine!==ticket.current)return;
  setState(r.ok?{kind:"ready",data:r.data}:{kind:"failed",failure:r.failure});
 },[id,load]);
 useEffect(()=>{void reload();return()=>{ticket.current++;};},[reload]);
 return {state,reload};
}

/** A part of the record read separately (its history, its lines). A failed part says so and never hides the rest. */
export function usePart<T>(enabled:boolean,load:()=>Promise<Read<T>>){
 const [part,setPart]=useState<{kind:"loading"}|{kind:"ready";data:T}|{kind:"failed";failure:Failure}>({kind:"loading"});
 useEffect(()=>{
  if(!enabled)return;
  let live=true;
  void load().then(r=>{if(live)setPart(r.ok?{kind:"ready",data:r.data}:{kind:"failed",failure:r.failure});});
  return()=>{live=false;};
 },[enabled,load]);
 return part;
}

export function useDetailText():{lang:Lang;t:DetailText}{
 useFacilityProfile();
 const [lang]=useShellLanguage();
 return {lang,t:DETAIL_TEXT[lang]};
}

/** A date and time in the hospital's zone and format, or "Not recorded". */
export function useWhen(){
 const {t}=useDetailText();
 return useCallback((v:unknown)=>{const text=s(v);return text&&Number.isFinite(Date.parse(text))?showTime(text):t.notRecorded;},[t]);
}

/** Staff are shown by name; a person whose name cannot be read is "Staff member", never a reference. */
export function useWho(){
 const {t}=useDetailText();
 const staff=useStaffNames();
 const byId=useMemo(()=>new Map([...(staff.others??[]),...staff.people].map(p=>[p.practitionerId.toLowerCase(),p.displayName])),[staff]);
 return useCallback((v:unknown)=>{const id=s(v).toLowerCase();return id?byId.get(id)??t.staffMember:t.notRecorded;},[byId,t]);
}

const FAILURE_TEXT:Record<Failure,[keyof DetailText,keyof DetailText,"error"|"denied"|"login"|"unavailable"]>={
 notfound:["notFoundTitle","notFound","error"],denied:["deniedTitle","denied","denied"],signin:["signinTitle","signin","login"],
 off:["offTitle","off","unavailable"],setup:["setupTitle","setup","unavailable"],offline:["offlineTitle","offline","unavailable"],unavailable:["unavailableTitle","unavailable","unavailable"],
};
/** Why a record cannot be shown. "Try again" appears only when a second try can help. */
export function FailureMessage({failure,onRetry}:{failure:Failure;onRetry?:()=>void}){
 const {lang,t}=useDetailText();
 const [title,body,kind]=FAILURE_TEXT[failure];
 const retry=failure==="unavailable"||failure==="offline";
 return <StateMessage kind={kind} title={t[title]} message={t[body]} lang={lang} onRetry={retry?onRetry:undefined} retryLabel={t.retry}
  action={failure==="signin"?<Link className="button-secondary" href="/login"><ExternalLink aria-hidden="true"/>{lang==="fr"?"Se connecter":"Sign in"}</Link>:undefined}/>;
}

/**
 * The page frame. `kind` names the record so the way back goes to the list it is opened from. `wrap` is the drawing's wrapper (Dw1, Dw5 and so on):
 * every kind listed in DRAWING_OF must hand it in.
 */
export function RecordPage({kind,wrap,title,lead,state,onRetry,actions,children}:{
 kind:RecordKind;wrap?:DrawingWrap;title:string;lead?:string;state:{kind:"loading"}|{kind:"ready"}|{kind:"failed";failure:Failure};onRetry:()=>void;actions?:ReactNode;children?:ReactNode;
}){
 const {lang,t}=useDetailText();
 const list=RECORD_PAGES[kind].list;
 const drawn=DRAWING_OF[kind];
 if(drawn&&wrap)return <DrawnFrame wrap={wrap} variant={drawn.variant}>
  <article lang={lang} data-record-kind={kind} data-drawing={drawn.drawing}>
   <DrawnBack href={screenPath(list)} label={t.backTo+" "+screenLabel(list,lang).toLowerCase()} icon={ArrowLeft}/>
   <DrawnHead icon={ClipboardList} title={title} lead={lead} actions={state.kind==="ready"?actions:undefined}/>
   <div aria-live="polite">
    {state.kind==="loading"&&<StateMessage kind="loading" message={t.loading} lang={lang}/>}
    {state.kind==="failed"&&<FailureMessage failure={state.failure} onRetry={onRetry}/>}
   </div>
   {state.kind==="ready"&&children}
  </article>
 </DrawnFrame>;
 return <article className={css.page} lang={lang} data-record-kind={kind}>
  <Link className={"button-quiet "+css.back} href={screenPath(list)}><ArrowLeft aria-hidden="true"/>{t.backTo} {screenLabel(list,lang).toLowerCase()}</Link>
  <header className={css.head}>
   <div><h1>{title}</h1>{lead&&<p className={css.lead}>{lead}</p>}</div>
   {state.kind==="ready"&&actions&&<div className={css.actions}>{actions}</div>}
  </header>
  <div aria-live="polite">
   {state.kind==="loading"&&<StateMessage kind="loading" message={t.loading} lang={lang}/>}
   {state.kind==="failed"&&<FailureMessage failure={state.failure} onRetry={onRetry}/>}
  </div>
  {state.kind==="ready"&&children}
 </article>;
}

export type Fact={label:string;value:ReactNode;hidden?:boolean};
/** The record's fields. An empty value reads "Not recorded"; nothing is made up. */
export function Facts({title,icon=ClipboardList,facts}:{title?:string;icon?:LucideIcon;facts:Fact[]}){
 const {t}=useDetailText();
 const shown=facts.filter(f=>!f.hidden);
 const drawn=useVariant();
 if(drawn)return <Panel title={title??t.summary} icon={icon}><DrawnFacts facts={shown.map(f=>({label:f.label,value:f.value===""||f.value==null?t.notRecorded:f.value}))}/></Panel>;
 return <Panel title={title??t.summary} icon={icon}>
  <dl className={css.facts}>{shown.map(f=><div key={f.label}><dt>{f.label}</dt><dd>{f.value===""||f.value==null?<span className={css.empty}>{t.notRecorded}</span>:f.value}</dd></div>)}</dl>
 </Panel>;
}

export type TimelineEvent={key:string;at:unknown;title:string;detail?:string};
/** The record's history, oldest first, as the service recorded it. */
export function Timeline({title,icon=History,events,state,onRetry}:{title?:string;icon?:LucideIcon;events:TimelineEvent[];state?:{kind:"loading"}|{kind:"failed";failure:Failure};onRetry?:()=>void}){
 const {lang,t}=useDetailText();
 const when=useWhen();
 const sorted=[...events].sort((a,b)=>(Date.parse(s(a.at))||0)-(Date.parse(s(b.at))||0));
 const drawn=useVariant();
 return <Panel title={title??t.history} icon={icon}>
  {state?.kind==="loading"?<StateMessage kind="loading" message={t.loading} lang={lang}/>
   :state?.kind==="failed"?<StateMessage kind="unavailable" message={t.sectionFailed} lang={lang} onRetry={onRetry} retryLabel={t.retry}/>
   :!sorted.length?<StateMessage kind="empty" message={t.noHistory} lang={lang}/>
   :drawn?<DrawnTimeline events={sorted.map(e=>({key:e.key,when:when(e.at),title:e.title,detail:e.detail}))}/>
   :<ol className={css.timeline}>{sorted.map(e=><li key={e.key}><time dateTime={s(e.at)||undefined}>{when(e.at)}</time><div><strong>{e.title}</strong>{e.detail&&<p>{e.detail}</p>}</div></li>)}</ol>}
 </Panel>;
}

/** The patient of the record: name, age, record number and allergy flag, with the chart one click away (carried in memory, not in the address). */
export function RecordPatient({patientId,detail}:{patientId:unknown;detail?:string}){
 const {lang,t}=useDetailText();
 const id=s(patientId).toLowerCase(),known=validRecordId(id);
 const who=usePatientIdentities(known?[id]:[]);
 const allergy=usePatientAllergyStatus(known?id:null,lang);
 const drawn=useVariant();
 if(!known)return null;
 const person=who[id],sex=sexShort(person?.sex,lang);
 if(drawn){
  const allergyWords=allergy.status==="present"?(lang==="fr"?"Allergies : ":"Allergies: ")+(allergy.summary??""):allergy.status==="none"?(lang==="fr"?"Aucune allergie connue":"No known allergies"):allergyGapWords(allergy.why,lang);
  return <Panel title={t.patient} icon={FolderOpen} action={<Link className={drawn==="nt"?"nt-b":"button-secondary b"} href={screenPath("M05-S01")} onClick={()=>setPatientHandoff(id)}><FolderOpen aria-hidden="true"/><span>{t.openChart}</span></Link>}>
   <DrawnFacts facts={[{label:t.patient,value:<b>{person?.name??patientLabel(person,lang)}</b>},{label:lang==="fr"?"Âge et sexe":"Age and sex",value:[identityAge(person,lang),sex].filter(Boolean).join(" · ")||t.notRecorded},
    {label:lang==="fr"?"N° de dossier":"Record no.",value:recordNumber(id)},{label:lang==="fr"?"Allergies":"Allergies",value:allergyWords}]}/>
  </Panel>;
 }
 // The one patient banner: name, age, sex, record number and allergies (UI_RULES 3.5).
 return <PatientBanner name={person?.name??patientLabel(person,lang)} age={identityAge(person,lang)||undefined} sex={sex||undefined}
  identifier={recordNumber(id)} demographics={detail} allergy={allergy} lang={lang}
  action={<Link className="button-secondary" href={screenPath("M05-S01")} onClick={()=>setPatientHandoff(id)}><FolderOpen aria-hidden="true"/>{t.openChart}</Link>}/>;
}

export type RowColumn<T>={key:string;label:string;render:(row:T)=>ReactNode;primary?:boolean;time?:boolean;action?:boolean};
/** Lines of a record (medicine lines, dispenses, batches, versions) in the shared list rows: one bordered strip per row on wide
 * screens, one labelled block per row below 768 px, so nothing scrolls sideways at 320 px. */
export function RecordRows<T>({caption,rows,rowKey,columns}:{caption:string;rows:T[];rowKey:(row:T)=>string;columns:RowColumn<T>[]}){
 const drawn=useVariant();
 if(drawn)return <DrawnTable caption={caption} heads={columns.map(c=>({key:c.key,label:c.label}))}>
  {rows.map(r=><tr key={rowKey(r)}>{columns.map(c=><td key={c.key} data-l={c.label} data-label={c.label}><div>{c.render(r)}</div></td>)}</tr>)}
 </DrawnTable>;
 return <div className="list-rows-wrap"><table className="list-rows">
  <caption className="visually-hidden">{caption}</caption>
  <thead><tr>{columns.map(c=><th key={c.key} scope="col">{c.label}</th>)}</tr></thead>
  <tbody>{rows.map(r=><tr key={rowKey(r)}>{columns.map(c=><td key={c.key} data-label={c.label} data-primary={c.primary?"":undefined} data-time={c.time?"":undefined} data-action={c.action?"":undefined}>{c.render(r)}</td>)}</tr>)}</tbody>
 </table></div>;
}

export type RelatedLink={href:string;label:string;onClick?:()=>void};
/** Related work: the source list and other records this one points to. */
export function Related({links}:{links:RelatedLink[]}){
 const {t}=useDetailText();
 const drawn=useVariant();
 if(!links.length)return null;
 if(drawn)return <Panel title={t.related} icon={Link2}><DrawnLinks links={links}/></Panel>;
 return <Panel title={t.related} icon={Link2}>
  <ul className={css.links}>{links.map(l=><li key={l.href+l.label}><Link className={css.link} href={l.href} onClick={l.onClick}><ExternalLink aria-hidden="true"/>{l.label}</Link></li>)}</ul>
 </Panel>;
}

/** A link from a list row to the record's own page: an Open button (sidebar colour, white text; globals.css .button-open). */
export function RecordLink({href,label}:{href:string|null;label:string}){
 if(!href)return null;
 return <Link className="button-open" href={href}><ExternalLink aria-hidden="true"/>{label}</Link>;
}

export {css as detailCss};
