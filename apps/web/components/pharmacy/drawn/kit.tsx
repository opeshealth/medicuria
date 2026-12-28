"use client";
/**
 * The pharmacy drawing's own pieces (5-pharmacy.html, <pha_app.js>): the page, the button bar, .b buttons, tags, notes, sections, lines,
 * the list (search, chips with counts, sortable columns, pages) and the right-hand drawer (#veil/#box). Markup and class order follow the
 * drawing so its own scoped sheet (Dw5) applies as drawn; only the app's section 6 changes are in pharmacy-drawn-overrides.module.css. Icons are Lucide (AGENTS.md section 6) in the Tabler icons' places.
 */
import {SIGN_IN_AGAIN,stayOpen,useForgetOnNewPerson} from "../../../lib/ui/forget-on-new-person";
import {SavedNotice,useSavedNotice} from "../../ui/SavedNotice";
import {Fragment,createContext,useCallback,useContext,useEffect,useId,useMemo,useRef,useState} from "react";
import type {ReactNode} from "react";
import {ArrowUpDown,Banknote,ChevronLeft,ChevronRight,House as HomeIcon,Lock as LockIcon,LogIn as LogInIcon,X,type LucideIcon} from "lucide-react";
import {bff,uuid} from "../../../lib/clinical-bff";
import {uuidV4} from "../../../lib/uuid";
import {keepReading,mayReadAgain} from "../../../lib/pharmacy/keep-reading.mjs";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {Dw5} from "../../drawn/Dw5";
import {isPaymentWait,paymentKind,paymentWords,type PaymentFacts} from "../../../lib/payment-state";
import {css,drawnOverrides as over} from "./dw-classes";

export {css,drawnOverrides} from "./dw-classes";
export type Row=Record<string,unknown>;
export type Lang="en"|"fr";
export const s=(v:unknown)=>v==null?"":String(v);
/** A quantity as people write it: 10.0000 from the service reads 10. */
export const qty=(v:unknown)=>{const x=Number(v);return v!=null&&v!==""&&Number.isFinite(x)?String(+x.toFixed(3)):s(v);};
/** A date as the drawing writes an expiry: MM/YYYY (2028-12-31 reads 12/2028). */
export const monthYear=(v:unknown)=>{const m=/^(\d{4})-(\d{2})/.exec(s(v));return m?`${m[2]}/${m[1]}`:s(v)||"—";};
export const cx=(...c:(string|false|null|undefined)[])=>c.filter(Boolean).join(" ");

/** Words: English and French side by side. */
export type Say=(en:string,fr:string)=>string;
const LangContext=createContext<Lang>("en");
export function useSay():{lang:Lang;say:Say}{const lang=useContext(LangContext);return {lang,say:(en,fr)=>lang==="fr"?fr:en};}
export const NOT_YET:[string,string]=["Not available yet","Pas encore disponible"];

/** The drawing's tag(): a pill whose tone follows the drawing's TONES table. */
/** One meaning per colour (COLOURS.md, 17 December 2026): red act now, amber waiting or late (an expired batch needs attention), green finished or in order (a normal priority too, as the drawing shows it),
 *  blue under way, grey not live. The colour follows the stored status the caller names, never free text. */
const TONES:Record<string,string[]>={Urgent:["Urgent","Stop requested","Recalled","Denied","Rejected","Outcome unknown","Out of stock","Held","Given in error"],
 Pending:["To verify","Part given","Awaiting second check","Proposed","Low","Waiting","Quarantined","Open","Expiring","Expired","Waiting for review","Waiting for stores","Unconfirmed handover","Stock discrepancy","On hold"],
 Given:["Ready to hand over","Handed over","Reconciled","Approved","Resolved","Active","Received","Done","In use","OK","Normal"],Normal:["To prepare"]};
/** `tone` is the drawing's English word (it decides the colour); `text` is what is shown, in the reader's language. */
export function Tag({tone,text}:{tone:string;text?:string}){
 const k=Object.keys(TONES).find(x=>TONES[x].includes(tone))??"Counselling";
 return <span className={cx(css.pill,css[k],tone==="Urgent"&&css.urgentTag)} style={{padding:"0 11px"}}>{text??tone}</span>;
}

/** Payment of a prescription still to give: green paid, amber to pay or to price, blue when the patient pays later. Nothing for a finished one. */
export function PaymentTag({r}:{r:PaymentFacts}){
 const {lang}=useSay(),k=paymentKind(r);
 return k?<Tag tone={k==="paid"?"Done":k==="later"?"To prepare":"Waiting"} text={paymentWords(r,"pharmacy",lang==="fr")}/>:<>—</>;
}

/** btn(): a .b button with its icon; `primary` is .b.p. `off` gives the reason it cannot be used, read by screen readers. */
export function B({icon:Icon,children,primary,onClick,off,href,type="button",label}:{icon:LucideIcon;children:ReactNode;primary?:boolean;onClick?:()=>void;off?:string|false;href?:string;type?:"button"|"submit";label?:string}){
 const id=useId();
 if(href&&!off)return <a className={cx(css.b,primary&&css.p)} href={href} aria-label={label}><Icon aria-hidden="true"/><span>{children}</span></a>;
 return <><button type={type} className={cx(css.b,primary&&css.p)} disabled={Boolean(off)} aria-describedby={off?id:undefined} aria-label={label} onClick={onClick}><Icon aria-hidden="true"/><span>{children}</span></button>
  {off&&<span id={id} className={css.srOnly}>{off}</span>}</>;
}
/** The drawing's "to be built" tag next to a part with no service yet. */
export function Todo(){const {say}=useSay();return <span className={css.new}>{say(...NOT_YET)}</span>;}
export function Bar({children,role}:{children:ReactNode;role?:string}){return <div className={css.bar} role={role}>{children}</div>;}
export function Note({tone="",icon:Icon,children}:{tone?:""|"danger"|"warn"|"ok";icon:LucideIcon;children:ReactNode}){
 return <div className={cx(css.w,tone==="danger"||tone==="warn"?css.r:tone==="ok"?css.k:css.n)}><Icon aria-hidden="true"/><span>{children}</span></div>;
}
export function Card({title,side,children}:{title:ReactNode;side?:ReactNode;children:ReactNode}){return <section className={css.sec}><h3><span>{title}</span>{side}</h3>{children}</section>;}
export function Line({children}:{children:ReactNode}){return <div className={css.line}>{children}</div>;}
export function Lead({children}:{children:ReactNode}){return <p className={css.g} style={{marginBottom:12}}>{children}</p>;}
export function Two({a,b}:{a:ReactNode;b:ReactNode}){return <div className={css.two}><div>{a}</div><div>{b}</div></div>;}
/** table2(): a plain table, "None." when empty; a failed read and one still going on have their own words. */
export function Table2({head,rows:given,label}:{head:string[];rows:Rows<ReactNode[]>;label?:string}){
 const {say}=useSay();const rows=Array.isArray(given)?given:[];
 return <table className={cx("list-rows",css.tbl)} aria-label={label}><thead><tr>{head.map((h,i)=><th key={i} scope="col">{h}</th>)}</tr></thead>
  <tbody>{rows.length?rows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j} data-label={head[j]||undefined}>{c}</td>)}</tr>):<tr><td colSpan={head.length} role={Array.isArray(given)?undefined:"status"}>{given==="failed"?say(...NOT_READ):given===null?say("Loading…","Chargement…"):say("None.","Aucun.")}</td></tr>}</tbody></table>;
}

/** tabbar(): the drawing's row of tabs (.b, the chosen one .b.p), with counts. */
export function Tabs<K extends string>({tabs,active,onChange,label}:{tabs:{key:K;text:string;count?:number|string}[];active:K;onChange:(k:K)=>void;label:string}){
 return <div className={css.bar} role="tablist" aria-label={label}>{tabs.map(t=><button key={t.key} type="button" role="tab" className={cx(css.b,active===t.key&&css.p)} aria-selected={active===t.key} onClick={()=>onChange(t.key)}>{t.text}{t.count!==undefined?` (${t.count})`:""}</button>)}</div>;
}

/** list(): search, chips with counts, sortable columns and pages, in the drawing's own table. A null `rows` has not been read; "failed" could not be read. */
export type Col<R>={head:string;cell:(r:R)=>ReactNode;sort?:(r:R)=>string|number};
/** Table of the pharmacy pages with search, filter chips, sorting and pages. */
export function List<R>({rows:given,cols,keyOf,chips,chipOf,search,per=8,empty,open,label,urgent,onShown}:{rows:Rows<R>;cols:Col<R>[];keyOf:(r:R)=>string;chips?:{key:string;text:string;off?:string}[];chipOf?:(r:R)=>string|string[];search:(r:R)=>string;per?:number;empty:string;open?:(r:R)=>void;label:string;urgent?:(r:R)=>boolean;/** Told which rows the search and the chip leave, with the search and the chip, for a print of just those. `rows` must keep its identity between draws. */onShown?:(rows:R[],search:string,chip:string)=>void}){
 const {say}=useSay();const io=useContext(IoContext);const rows=Array.isArray(given)?given:null;
 // The drawing says which way the list was sorted (a list outside the pharmacy frame has no message area and stays silent).
 const sortBy=(k:number)=>{const next=sort===k+1?-(k+1):k+1;setSort(next);io?.toast(next>0?say("Sorted A to Z","Trié de A à Z"):say("Sorted Z to A","Trié de Z à A"));};
 const [q,setQ]=useState(""),[chip,setChip]=useState("All"),[sort,setSort]=useState(0),[page,setPage]=useState(0);
 const all=rows??[];
 let shown=all.filter(r=>!q||search(r).toLowerCase().includes(q.toLowerCase()));
 const count=(c:string)=>c==="All"?shown.length:shown.filter(r=>[chipOf?.(r)??[]].flat().includes(c)).length;
 const chipRow=chips?[{key:"All",text:say("All","Tous")},...chips]:[];
 if(chips&&chip!=="All")shown=shown.filter(r=>[chipOf?.(r)??[]].flat().includes(chip));
 if(sort&&cols[Math.abs(sort)-1]?.sort){const g=cols[Math.abs(sort)-1].sort!,d=Math.sign(sort);shown=[...shown].sort((a,b)=>g(a)>g(b)?d:g(a)<g(b)?-d:0);}
 // eslint-disable-next-line react-hooks/exhaustive-deps
 useEffect(()=>{onShown?.(shown,q.trim(),chip);},[given,q,chip,sort]);
 const pages=Math.max(1,Math.ceil(shown.length/per)),at=Math.min(page,pages-1);
 const offId=useId(),rowId=useId();
 return <>
  <div className={css.bar}><input className={css.q} type="search" aria-label={say("Search this list","Chercher dans la liste")} placeholder={say("Search this list...","Chercher dans la liste...")} value={q} onChange={e=>{setQ(e.target.value);setPage(0);}}/>
   {chipRow.map(c=><button key={c.key} type="button" className={cx(css.b,chip===c.key&&css.p)} aria-pressed={chip===c.key} disabled={Boolean(c.off)} aria-describedby={c.off?offId:undefined} onClick={()=>{setChip(c.key);setPage(0);}}>{c.text} ({c.off?"—":rows===null?"—":count(c.key)})</button>)}
   {chipRow.some(c=>c.off)&&<span id={offId} className={css.srOnly}>{chipRow.find(c=>c.off)?.off}</span>}</div>
  <table className={cx("list-rows",css.tbl)} aria-label={label}><thead><tr>{cols.map((c,k)=><th key={k} scope="col" aria-sort={Math.abs(sort)===k+1?(sort>0?"ascending":"descending"):undefined}>{c.sort?<button type="button" style={{fontWeight:700}} onClick={()=>sortBy(k)}>{c.head} <ArrowUpDown aria-hidden="true"/></button>:c.head}</th>)}</tr></thead>
   <tbody>{given==="failed"?<tr><td colSpan={cols.length} role="alert">{say(...NOT_READ)}</td></tr>:rows===null?<tr><td colSpan={cols.length} role="status">{say("Loading pharmacy records…","Chargement des dossiers de la pharmacie…")}</td></tr>
    :shown.length?shown.slice(at*per,at*per+per).map((r,i)=><tr key={keyOf(r)} data-row={keyOf(r)} className={urgent?.(r)?css.rurg:undefined} onClick={open?e=>{if(!(e.target as HTMLElement).closest("button,a,input,select"))open(r);}:undefined}>{cols.map((c,j)=><td key={j} data-label={c.head||undefined}>{open&&!j?<span id={rowId+i} style={{display:"contents"}}>{c.cell(r)}</span>:c.cell(r)}{/* The keyboard way to what a click on the row opens; the row shows the focus. */open&&!j?<button type="button" id={rowId+i+"-open"} className={cx(css.srOnly,css.rowOpen)} aria-labelledby={rowId+i+"-open "+rowId+i} onClick={()=>open(r)}><span>{say("Open","Ouvrir")}</span></button>:null}</td>)}</tr>)
    :<tr><td colSpan={cols.length}>{/* "Nothing matches" is for a search or a filter; a list with no row at all says so. */!all.length&&empty===say("Nothing matches.","Rien ne correspond.")?say("Nothing here yet.","Rien pour l’instant."):empty}</td></tr>}</tbody></table>
  {pages>1&&<div className={css.bar} style={{marginTop:10,alignItems:"center"}}><B icon={ChevronLeft} off={at<1&&say("First page","Première page")} onClick={()=>setPage(at-1)}>{say("Previous","Précédent")}</B>
   <span className={css.g}>{say(`Page ${at+1} of ${pages} · ${shown.length} of ${all.length}`,`Page ${at+1} sur ${pages} · ${shown.length} sur ${all.length}`)}</span>
   <B icon={ChevronRight} off={at>=pages-1&&say("Last page","Dernière page")} onClick={()=>setPage(at+1)}>{say("Next","Suivant")}</B></div>}
 </>;
}

/** The drawing's drawer (#veil and #box): Close at the top right, the title, the body, the error line and one wide action button. */
export type Modal={/** Read again at every draw: a patient's name may arrive after the drawer opened. */title:ReactNode;body:ReactNode;ok?:()=>void|Promise<void>;label?:string;icon?:LucideIcon;wide?:boolean;okOff?:string|false};
/** Side panel. It keeps the keyboard focus inside, closes with Escape and gives the focus back. */
export function Drawer({m,onClose,err}:{m:Modal|null;onClose:()=>void;err:string}){
 const {say}=useSay();const titleId=useId();const box=useRef<HTMLDivElement>(null);const back=useRef<Element|null>(null);
 useEffect(()=>{if(!m)return;back.current=document.activeElement;box.current?.querySelector<HTMLElement>("button,input,select,textarea")?.focus();
  return()=>{(back.current as HTMLElement|null)?.focus?.();};},[m]);
 useEffect(()=>{if(!m)return;const key=(e:KeyboardEvent)=>{if(e.key==="Escape")onClose();
  if(e.key==="Tab"&&box.current){const f=[...box.current.querySelectorAll<HTMLElement>("button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href]")];if(!f.length)return;
   if(e.shiftKey&&document.activeElement===f[0]){e.preventDefault();f[f.length-1].focus();}else if(!e.shiftKey&&document.activeElement===f[f.length-1]){e.preventDefault();f[0].focus();}}};
  addEventListener("keydown",key);return()=>removeEventListener("keydown",key);},[m,onClose]);
 if(!m)return null;const Icon=m.icon;
 return <div className={css.veil} onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
  <div ref={box} className={cx(css.box,m.wide&&css.wide)} role="dialog" aria-modal="true" aria-labelledby={titleId}>
   <button type="button" className={css.b} style={{float:"right"}} onClick={onClose}><X aria-hidden="true"/> {say("Close","Fermer")}</button>
   <h2 id={titleId}>{m.title}</h2>{m.body}{m.ok&&<div className={css.err} role="alert">{err}</div>}
   {m.ok&&<button type="button" className={cx(css.b,css.p)} style={{width:"100%",justifyContent:"center",marginTop:10}} disabled={Boolean(m.okOff)} onClick={()=>void m.ok?.()}>{Icon&&<Icon aria-hidden="true"/>}<span>{m.label??say("Save","Enregistrer")}</span></button>}
  </div></div>;
}

/** field()/check(): the drawer's labelled controls. */
export function Field({label,children}:{label:string;children:ReactNode}){return <label className={css.f}>{label}{children}</label>;}
/** What the quantity typed above means in packs of the medicine; nothing while there is nothing to say. */
export function Packs({text}:{text:string}){return <p className={css.g} aria-live="polite">{text}</p>;}
export function Check({label,checked,onChange}:{label:ReactNode;checked:boolean;onChange:(v:boolean)=>void}){return <label className={css.check}><input type="checkbox" checked={checked} onChange={e=>onChange(e.target.checked)}/><span>{label}</span></label>;}

/** Pharmacy service reads and commands for the drawn pages, through /api/pharmacy/proxy; one Idempotency-Key per intent (a retry after a lost reply replays). */
export type Blocked=""|"signedout"|"notallowed"|"off"|"offline";
export type Io={get:(<X>(route:string)=>Promise<X|null>)&{/** The last failure of this route was an outage, not a refusal. */mayRetry:(route:string)=>boolean};post:(route:string,body:Record<string,unknown>,/** Sent with the body and kept nowhere, not even for a retry: the second person's PIN. */secret?:Record<string,string>)=>Promise<{ok:boolean;error:string;/** The answer of a saved command. */data?:Row|null}>;busy:boolean;blocked:Blocked;/** A step that was saved. */toast:(m:string)=>void;/** A refusal or a failed read: it stays until closed. */fail:(m:string)=>void};
/** Refusals of one step that the form answers in its own words; any other 403 means that the page is not for this person. */
const ON_THE_FORM=/^(permission_denied|.*_must_be_independent|witness_.*|pharmacist_required|technician_dispensing_off|allergy_needs_pharmacist)$/;
const IoContext=createContext<Io|null>(null);
export function useIo(){const io=useContext(IoContext);if(!io)throw new Error("pharmacy io");return io;}
/** bare: wraps drawers opened from another page, without the page layout of its own. */
export function PharmacyFrame({title:given,page,bare,children}:{title:string|readonly [string,string];page?:string;bare?:boolean;children:ReactNode}){
 const [lang]=useShellLanguage();
 const notice=useSavedNotice();
 const [blocked,setBlocked]=useState<Blocked>(""),[busy,setBusy]=useState(false);const intents=useRef<Record<string,string>>({});const pending=useRef(false);
 const opened=useRef(false);
 // Another person (or a sign-out): the page starts new, so an open drawer and what was typed in it do not stay for them.
 const [person,setPerson]=useState(0);
 useForgetOnNewPerson(()=>{intents.current={};opened.current=false;setBlocked("");setPerson(n=>n+1);});
 const explain=useCallback((status:number,error:string)=>{if(status===401){if(opened.current){stayOpen("","signedout");notice.fail(SIGN_IN_AGAIN[lang==="fr"?"fr":"en"]);}else setBlocked("signedout");}else if(error==="module_not_authorized"||error==="cell_not_integrated")setBlocked("off");else if(status===403&&!ON_THE_FORM.test(error))setBlocked("notallowed");else if(status===0)setBlocked("offline");},[lang,notice.fail]);
 const outages=useRef(new Set<string>());
 const get=useMemo(()=>Object.assign(async<X,>(route:string)=>{
  const r=await bff<X>("pharmacy","GET",route);
  // A service that answers slowly the first time was asked once more by the client itself (lib/clinical-bff.ts): not again here.
  if(!r.ok&&mayReadAgain(r.status,r.error))outages.current.add(route);else outages.current.delete(route);if(r.ok){opened.current=true;setBlocked(b=>b==="offline"?"":b);return r.data;}explain(r.status,r.error);return null;},{mayRetry:(route:string)=>outages.current.has(route)}),[explain]);
 const post=useCallback(async(route:string,body:Record<string,unknown>,secret?:Record<string,string>)=>{
  if(pending.current)return {ok:false,error:"busy"};pending.current=true;setBusy(true);
  const intent=route+" "+JSON.stringify(body);const key=intents.current[intent]??(intents.current[intent]=uuidV4());
  try{const r=await bff<Row>("pharmacy","POST",route,{body:secret?{...body,...secret}:body,idempotencyKey:key});
   if(r.ok||(r.status!==0&&r.status!==401&&r.status!==502&&r.status!==503&&r.status!==504))delete intents.current[intent];
   if(!r.ok){explain(r.status,r.error);return {ok:false,error:r.error};}
   if(typeof window!=="undefined")void import("../../../lib/billing-and-cashier/queue-events").then(m=>m.announceQueueChanged());
   return {ok:true,error:"",data:r.data};}finally{pending.current=false;setBusy(false);}
 },[explain]);
 const say:Say=(en,fr)=>lang==="fr"?fr:en;
  const title=typeof given==="string"?given:say(given[0],given[1]);
 const main=blocked==="signedout"?<><h1 className={over.title}>{say("Signed out","Déconnecté")}</h1><Note tone="warn" icon={LockIcon}>{say("You are signed out.","Vous êtes déconnecté.")}</Note><Bar><B icon={LogInIcon} primary href="/login">{say("Sign in again","Se reconnecter")}</B></Bar></>
  :blocked==="notallowed"||blocked==="off"?<><h1 className={over.title}>{say("Not allowed","Non autorisé")}</h1><Note tone="danger" icon={LockIcon}>{blocked==="off"?say("Dispensing is not switched on in this hospital. An administrator switches it on.","La dispensation n’est pas activée dans cet hôpital. Un administrateur l’active."):say("This is not part of the pharmacist's work.","Ceci ne fait pas partie du travail du pharmacien.")}</Note><Bar><B icon={HomeIcon} primary href="/workforce">{say("Back to the dashboard","Retour au tableau de bord")}</B></Bar></>
  :<>{bare?<h2>{title}</h2>:<h1 className={over.title}>{title}</h1>}<Fragment key={person}>{children}</Fragment></>;
 return <LangContext.Provider value={lang==="fr"?"fr":"en"}><IoContext.Provider value={{get,post,busy,blocked,toast:notice.say,fail:notice.fail}}>
  <Dw5 className={over.host}><div lang={lang} data-pharmacy-page={page}>
   {blocked==="offline"&&<div className="ph-off" role="status">{say("Offline. You can read, but nothing can be changed until the server is back.","Hors ligne. Vous pouvez lire, mais rien ne peut être modifié avant le retour du serveur.")}</div>}
   {bare?main:<div className="page cx" tabIndex={-1}>{main}</div>}
   <SavedNotice notice={notice} className={css.toast}/></div></Dw5>
 </IoContext.Provider></LangContext.Provider>;
}
export const isId=(v:unknown)=>uuid.test(s(v));
/** One list read; null until read, "failed" when it could not be read (never shown as an empty list). After an outage it is asked again by itself
 *  and stays "failed" until it answers. */
export function useRead<X=Row[]>(route:string|null,tick=0):X|null|"failed"{
 const {get}=useIo();const [v,setV]=useState<X|null|"failed">(null);
 useEffect(()=>{setV(null);if(!route)return;return keepReading<X>(()=>get<X>(route),{mayRetry:()=>get.mayRetry(route),onValue:x=>setV(()=>x),onFailed:()=>setV("failed")});},[get,route,tick]);
 return v;
}
export const rowsOf=(v:Row[]|null|"failed")=>Array.isArray(v)?v:null;
/** A list made from a read, keeping "not read yet" and "could not be read" apart from an empty list. */
export type Rows<R>=R[]|null|"failed";
export const fromRead=<R,T>(v:Rows<R>,make:(rows:R[])=>T[]):Rows<T>=>Array.isArray(v)?make(v):v;
/** The words of a read that failed; it is asked again by itself. */
export const NOT_READ:[string,string]=["This list could not be read. This does not mean it is empty. Trying again…","Cette liste n’a pas pu être lue. Cela ne signifie pas qu’elle est vide. Nouvel essai en cours…"];
/** The words of a card before its rows are known; null when they are. */
export function useUnread(){const {say}=useSay();return (v:unknown)=>v==="failed"?say(...NOT_READ):v===null||v===undefined?say("Loading…","Chargement…"):null;}

/** The page's drawer: one at a time, as in the drawing. */
export function useDrawer(){
 const [m,setM]=useState<Modal|null>(null),[err,setErr]=useState("");
 const open=useCallback((x:Modal)=>{setErr("");setM(x);},[]),close=useCallback(()=>{setErr("");setM(null);},[]);
 return {open,close,setErr,node:<Drawer m={m} onClose={close} err={err}/>};
}

/** A drawer form's own end: the error line (#ph-err) and the one wide action button, as the drawer draws them. */
export function Ok({err,icon:Icon,children,off,onClick}:{err:string;icon:LucideIcon;children:ReactNode;off?:string|false;onClick:()=>void}){
 const id=useId();
 return <>{isPaymentWait(err)?<div role="status"><Note tone="warn" icon={Banknote}>{err}</Note></div>:<div className={css.err} role="alert">{err}</div>}
  <button type="button" className={cx(css.b,css.p)} style={{width:"100%",justifyContent:"center",marginTop:10}} disabled={Boolean(off)} aria-describedby={off?id:undefined} onClick={onClick}><Icon aria-hidden="true"/><span>{children}</span></button>
  {off&&<span id={id} className={css.srOnly}>{off}</span>}</>;
}
