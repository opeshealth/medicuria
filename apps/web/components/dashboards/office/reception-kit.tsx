"use client";
/** Shared parts and reads of the reception pages (4-reception.html): today's arrivals, the hospital's reception settings, list, card, form and print
 * preview. A change to a record is made by the page that uses it. */
import {mayBeSaved,sendSave,serviceOf} from "../../../lib/answer-lost";
import {rememberPatientNumbers} from "../../../lib/registry/patient-number.mjs";
import {Fragment,useCallback,useEffect,useState,type CSSProperties,type KeyboardEvent,type ReactNode} from "react";
import {ArrowDown,ArrowUp,ArrowUpDown,ChevronLeft,ChevronRight,Info,Meh,PieChart,Search,X} from "lucide-react";
import type {LucideIcon} from "lucide-react";
import {csrfHeader,newIntentKey} from "../../../lib/clinical-bff";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {confirmAccessible} from "../kit";
import "./reception-overrides.css";
import {deskReadPhase} from "../../../lib/dashboards/reception-read.mjs";
import {readTwice} from "../../../lib/read-again.mjs";
import {arrivalStage} from "../../../lib/consultation/arrivals.mjs";

/**
 * The reception drawing's kit (4-reception.html, 13 December 2026): page head, list with search, chips, sortable columns, pages and the
 * side panel of the chosen row, forms, notes, key-value facts, tabs, charts, pills and people, copied from its stylesheet (the cx- classes,
 * here rx-). Shared by the reception home (ReceptionDesk) and its drawn pages (ReceptionPages). Presentation and same-origin calls only:
 * every rule stays on the server.
 */
type Lang="en"|"fr";
export type KitText={retry:string;total:string;nothing:string};

/* Same-origin reads and commands. A read answers ready, denied (401/403/404) or failed; never an invented empty list. */
/** signedOut: the refusal was a 401, so a page can say "You are signed out" instead of "Not allowed". */
/** unlinked: human resources answered that this account has no staff record; it is not a lost connection. */
export type ReadState<T>={phase:"off"|"loading"|"denied"|"failed"|"unlinked";signedOut?:boolean}|{phase:"ready";data:T};
type Got<T>={ok:true;status:number;data:T}|{ok:false;status:number;code?:string};
/** Without a network there is nothing to wait for, so the read is not repeated. */
const offline=()=>typeof navigator!=="undefined"&&navigator.onLine===false;
/** A read without an answer is asked once more by itself: a service that has not been used for a while is slow the first time. */
export const getJson=<T,>(url:string):Promise<Got<T>>=>readTwice(()=>getOnce<T>(url),{stopped:offline});
async function getOnce<T>(url:string):Promise<Got<T>>{
 try{
  const res=await fetch(url,{cache:"no-store",credentials:"same-origin",headers:{Accept:"application/json"}});
  if(!res.ok){const e=await res.json().catch(()=>null) as {code?:unknown;error?:unknown}|null;return {ok:false,status:res.status,code:String(e?.code??e?.error??"")};}
  const data=await res.json() as T;rememberPatientNumbers(data);
  return {ok:true,status:res.status,data};
 }catch{return {ok:false,status:0};}
}
/** A command: CSRF double-submit header and one Idempotency-Key per intent (the caller keeps the key while it retries the same intent). */
export async function postJson<T>(url:string,body:unknown,key:string=newIntentKey()):Promise<{ok:true;status:number;data:T|null}|{ok:false;status:number;error:string}>{
 // A lost answer comes back as <service>_answer_lost, and the same press again is the same command (lib/answer-lost.ts).
 const r=await sendSave<T|null>(serviceOf(url),url,{body:body??{},key});
 return r.ok?{ok:true,status:r.status,data:r.data}:{ok:false,status:r.status,error:r.code};
}
/** One read of a same-origin address; null switches it off. Re-read every `every` ms while on. */
export function useRead<T>(url:string|null,every=0,accept:(v:unknown)=>v is T=(v):v is T=>v!==undefined&&v!==null){
 const [state,setState]=useState<ReadState<T>>({phase:url?"loading":"off"});
 const read=useCallback(async()=>{
  if(!url){setState({phase:"off"});return;}
  const r=await getJson<unknown>(url);
  setState(r.ok?(accept(r.data)?{phase:"ready",data:r.data}:{phase:"failed"}):deskReadPhase(r.status,r.code??""));
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[url]);
 useEffect(()=>{void read();},[read]);
 useAutoRefresh(()=>void read(),!!url&&every>0,every||60000);
 return {state,read};
}

/* The day's arrivals (M03): the read the home and the drawn arrival pages share. */
export type Answer={questionId:string;value:string;valueEn?:string;valueFr?:string};
export type Arrival={arrivalId:string;pointId:string;pointNameEn?:string;pointNameFr?:string;serviceDay?:string;queueNumber:number;channel:"SELF"|"GATE"|"TRIAGE"|"APPOINTMENT";identified:boolean;patientId:string|null;
 declaredName:string|null;declaredPhone?:string|null;answers:Answer[];state:string;admission:string|null;queueState:string|null;revision:number;recordedAt:string;
 /** The drawn step 2 of Confirm identity (V521): recorded with the ticket when staff confirm who the person is. */
 visitType?:string|null;paymentIntent?:string|null;payLaterReason?:string|null;
 /** The payment hold on the arrival itself, when the arrivals read carries it (AWAITING_PAYMENT | CLEARED | DEFERRED). */
 paymentState?:string|null;
 /** True when an emergency arrival goes on and pays later. */
 paymentDeferred?:boolean|null;
 /** Why the arrival left the queue (V1157): the desk's code, or the words written at the time. */
 removalReasonCode?:string|null;removalReason?:string|null;
 /** The appointment this arrival came from, and the patient it was booked for (only inside the viewer's care scope). */
 appointmentId?:string|null;appointmentPatientId?:string|null;
 /** The reason given when booking (V1160), when the point has no written question that holds it. */
 bookingReason?:string|null};
/** The active points the arrivals read names (registration needs no point administration rights). */
export type ActivePoint={pointId:string;nameEn:string;nameFr:string;department?:string|null};
/** Server-side day counts (uncapped; total/byHour/byChannel/byPoint exclude CANCELLED). Absent on older servers. */
export type DayCounts={total:number;byStage:Partial<Record<"TO_CONFIRM"|"AT_CASHIER"|"WAITING"|"CALLED"|"SEEN"|"REMOVED",number>>;byHour:Record<string,number>;
 byChannel:Partial<Record<"SELF"|"GATE"|"TRIAGE"|"APPOINTMENT",number>>;byPoint:{pointId:string;nameEn:string;nameFr:string;arrivals:number;queued:number;seen:number}[]};
export type Day={serviceDay?:string;arrivals:Arrival[];canIdentify:boolean;canRegister:boolean;points?:ActivePoint[];lastSevenDays?:{serviceDay:string;arrivals:number}[];
 /** True when the list was cut at the server's limit. */
 truncated?:boolean;counts?:DayCounts};
/** A count shown on a tile or sheet: the server count when present, else the list count, as "N+" when the list was cut. */
export function shownCount(day:Day,server:number|undefined,listCount:number):number|string{
 return typeof server==="number"?server:day.truncated?listCount+"+":listCount;
}
/** signedout: the server answered 401 (the session ended); denied: 403 or 404 (not this person's screen). */
export type DayState={kind:"off"|"loading"|"denied"|"signedout"|"failed"}|{kind:"ready";day:Day};
type Reply<V>={ok:true;status:number;data:V}|{ok:false;status:number;error:string};
const ARRIVALS="/api/clinical/triage/arrivals";
/** A change sent without a usable answer may be saved: its code says so, and the page never says "Not recorded" then. */
const LOST_ARRIVAL="triage_answer_lost";
/** A read of the arrivals is asked once more when no answer came; a change is sent once only. */
export const call=<V,>(path:string,body?:unknown):Promise<Reply<V>>=>body?callOnce<V>(path,body):readTwice(()=>callOnce<V>(path),{stopped:offline});
async function callOnce<V>(path:string,body?:unknown):Promise<Reply<V>>{
 // Without a network nothing is sent, so a change is truly not recorded.
 if(body&&typeof navigator!=="undefined"&&navigator.onLine===false)return {ok:false,status:0,error:"offline"};
 try{
  const res=await fetch(ARRIVALS+path,{method:body?"POST":"GET",cache:"no-store",credentials:"same-origin",
   headers:{Accept:"application/json",...(body?{"Content-Type":"application/json",...csrfHeader()}:{})},body:body?JSON.stringify(body):undefined});
  const value=await res.json() as {code?:unknown};
  const code=String(value?.code??"");
  return res.ok?{ok:true,status:res.status,data:value as V}:{ok:false,status:res.status,error:body&&mayBeSaved({status:res.status,code})?LOST_ARRIVAL:code};
 }catch{return {ok:false,status:0,error:body?LOST_ARRIVAL:""};}
}
/** A queue number as drawn on the lists, the ticket and the prints: G-012. */
export {ticketNo} from "../../../lib/consultation/ticket-no";
/** The reason for the visit: the first written answer (a yes/no answer is not a reason), else the reason given when booking. */
export function reason(a:Arrival,lang:Lang){
 const x=a.answers?.find(v=>v.value&&v.value!=="YES"&&v.value!=="NO");
 return x?(lang==="fr"?x.valueFr:x.valueEn)??x.value:a.bookingReason??"";
}
/** The day an arrival still waiting from before today came ("Yesterday" or its date); null for today's. Its number belongs to that day. */
export function earlierDay(a:Arrival,day:Day|null,lang:Lang):string|null{
 if(!day?.serviceDay||!a.serviceDay||a.serviceDay>=day.serviceDay)return null;
 const gap=Math.round((Date.parse(day.serviceDay)-Date.parse(a.serviceDay))/86_400_000);
 return gap===1?(lang==="fr"?"Hier":"Yesterday"):a.serviceDay.split("-").reverse().join("/");
}
export const initials=(n:string)=>n.split(/\s+/).filter(w=>/^\p{L}/u.test(w)).map(w=>w[0]).slice(0,2).join("").toUpperCase();

export function Head({icon:I,title,sub,acts}:{icon:LucideIcon;title:string;sub:string;acts?:ReactNode}){
 return <div className="cx-head"><div className="cx-title"><span className="cx-mark"><I aria-hidden="true"/></span><div><h1>{title}</h1><p>{sub}</p></div></div>
  {acts&&<div className="cx-acts">{acts}</div>}</div>;
}
export function Card({children,data}:{children:ReactNode;data?:string}){
 return <section className="cx-card" data-reception-card={data}>{children}</section>;
}
export function Chart({title,sub,children}:{title:string;sub:string;children:ReactNode}){
 return <section className="cx-card"><h2>{title}</h2><small>{sub}</small>{children}</section>;
}
export function Problem({text,retry,t}:{text:string;retry?:()=>void;t:KitText}){
 return <p className="g" role="status">{text}{retry&&<> · <button type="button" className="button-quiet" onClick={retry}>{t.retry}</button></>}</p>;
}
export function Empty({icon:I,title,sub}:{icon:LucideIcon;title:string;sub?:string}){
 return <div className="cx-empty"><I aria-hidden="true"/><b>{title}</b>{sub&&<span>{sub}</span>}</div>;
}
/** The drawing's note(): an icon and a sentence, in the plain, warning, urgent or done tone. */
export function Note({icon:I=Info,tone,children,role="note"}:{icon?:LucideIcon;tone?:"warn"|"urg"|"ok";children:ReactNode;role?:"note"|"status"|"alert"}){
 return <div className={"cx-note"+(tone==="warn"?" warn":tone==="urg"?" urg":tone==="ok"?" ok":"")} role={role}><I aria-hidden="true"/><span>{children}</span></div>;
}
/** A new hospital has no check-in point yet: nobody can be given a number until one exists. Says who creates it, with the way there when this person may. */
export function NoPointNote({lang,canManage}:{lang:Lang;canManage:boolean}){
 return <div data-reception-no-point=""><Note tone="warn">{lang==="fr"?"Aucun point d’enregistrement n’est ouvert : aucun numéro ne peut être donné. ":"No check-in point is open, so no queue number can be given. "}
  {canManage?<a href="/workforce?desk=points">{lang==="fr"?"Créer ou ouvrir un point d’enregistrement":"Create or open a check-in point"}</a>
   :lang==="fr"?"Demandez à l’administrateur d’en créer ou d’en ouvrir un.":"Ask the administrator to create or open one."}</Note></div>;
}
/** The drawing's kv(): labels on the left, values on the right. */
export function Kv({rows}:{rows:[string,ReactNode][]}){
 return <dl className="cx-kv">{rows.map(([k,v])=><Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>;
}
/** The drawing's row() and end(): a wrapping line of buttons. */
export function Row({children,end}:{children:ReactNode;end?:boolean}){
 return <div className={"cx-row"+(end?" end":"")}>{children}</div>;
}
/** The drawing's form(): a navy-bordered card, a title, an optional note, a grid of fields and Cancel / the main action at the end. */
export function FormCard({title,info,children,actions,data}:{title:string;info?:string;children:ReactNode;actions:ReactNode;data?:string}){
 return <UnsavedScope><div className="cx-form" data-reception-form={data}><h3>{title}</h3>{info&&<Note>{info}</Note>}<div className="cx-fields">{children}</div><Row end>{actions}</Row></div></UnsavedScope>;
}
/** One drawn field: the label above the control. `wide` spans the whole grid (textareas, check boxes). `id` is the control's: the words of `error`
 * then stand under it, and the control takes {@link wrongField} so that they are read out with it. */
export function Field({label,children,wide,check,id,error}:{label:ReactNode;children:ReactNode;wide?:boolean;check?:boolean;id?:string;error?:string}){
 if(id)return <label className={wide?"w":undefined}><span id={id+"-label"}>{label}</span>{children}{error&&<small id={id+"-error"} className="rc-wrong" data-reception-wrong={id}>{error}</small>}</label>;
 return <label className={(wide?"w ":"")+(check?"c":"")}>{check?<>{children}{label}</>:<>{label}{children}</>}</label>;
}
/** What a control of a {@link Field} with an id carries: its name without the words of the error, and the error when there is one. */
export const wrongField=(id:string,error?:string)=>({"aria-labelledby":id+"-label","aria-invalid":error?true as const:undefined,"aria-describedby":error?id+"-error":undefined});
/** Said once near the button when fields are marked: how many, whatever part of the page is in view. */
export const wrongCount=(lang:Lang,n:number)=>lang==="fr"?(n===1?"Un champ est à corriger : il est marqué en rouge.":n+" champs sont à corriger : ils sont marqués en rouge.")
 :n===1?"One field needs attention: it is marked in red.":n+" fields need attention: they are marked in red.";
/** Moves to the first field marked wrong inside `box` (a selector), once the marks are on the page. */
export function useFirstWrong(box:string):()=>void{
 const [turn,setTurn]=useState(0);
 useEffect(()=>{if(turn)document.querySelector<HTMLElement>(box+' .cx-fields [aria-invalid="true"]')?.focus();},[turn,box]);
 return useCallback(()=>setTurn(n=>n+1),[]);
}
export function Who({name,sub}:{name:string;sub:string}){
 return <div className="cx-who"><span className="cx-av" aria-hidden="true">{initials(name)||"—"}</span><span><b>{name}</b><small>{sub}</small></span></div>;
}
export function Pill({tone,children}:{tone:"ok"|"warn"|"urg"|"crit"|"info"|"off";children:ReactNode}){
 return <span className={"pill "+tone} data-tone={tone}>{children}</span>;
}
/** The drawing's tabs(): one line of tabs, the chosen one underlined. */
/** hooks: optional stable test hooks, one data-reception-tab value per tab key. */
export function Tabs<K extends string>({tabs,value,onChange,hooks}:{tabs:[K,string][];value:K;onChange:(k:K)=>void;hooks?:Partial<Record<K,string>>}){
 return <div className="cx-tabs" role="tablist">{tabs.map(([k,label])=><button key={k} type="button" role="tab" aria-selected={value===k} onClick={()=>onChange(k)} data-reception-tab={hooks?.[k]}>{label}</button>)}</div>;
}
export function Columns({rows,label}:{rows:[string,number][];label:string}){
 const m=Math.max(1,...rows.map(x=>x[1]));
 return <div className="cx-cols" role="img" aria-label={label+": "+rows.map(x=>x.join(" ")).join(", ")}>{rows.map(([n,v],k)=><div key={n} className={k===rows.length-1?"now":undefined} data-now={k===rows.length-1||undefined}>
  <em>{v||""}</em><i><b style={{height:Math.round(v/m*100)+"%"} as CSSProperties}/></i><span>{n}</span></div>)}</div>;
}
const PALETTE=["var(--navy)","var(--chart-steel-blue)","var(--chart-sky)","var(--success)","var(--warning)","var(--control-border)"];
export function Donut({rows,label,t}:{rows:[string,number][];label:string;t:KitText}){
 const total=rows.reduce((s,x)=>s+x[1],0);
 if(!total)return <Empty icon={PieChart} title={t.nothing}/>;
 let at=0;const stops=rows.map(([,v],k)=>{const a=at;at+=v/total*100;return `${PALETTE[k%6]} ${a}% ${at}%`;}).join(",");
 return <div className="cx-donut"><div className="ring" style={{background:`conic-gradient(${stops})`}} role="img" aria-label={label+": "+rows.map(x=>x.join(" ")).join(", ")}><div><b>{total}</b><small>{t.total}</small></div></div>
  <ul>{rows.map(([n,v],k)=><li key={n}><i style={{background:PALETTE[k%6]}}/><span>{n}</span><b>{v}</b><em>{Math.round(v/total*100)}%</em></li>)}</ul></div>;
}
export function HBars({rows,t}:{rows:[string,number][];t:KitText}){
 const m=Math.max(1,...rows.map(x=>x[1]));
 if(!rows.length)return <p className="g">{t.nothing}</p>;
 return <>{rows.map(([n,v],k)=><div key={n+k} className="cx-bar2"><span>{n}</span><i><b style={{width:Math.round(v/m*100)+"%"}}/></i><em>{v}</em></div>)}</>;
}
/** Counts of a list by a key, in first-seen order: the drawing's count(). */
export function countBy<R>(rows:R[],key:(r:R)=>string):[string,number][]{
 const m=new Map<string,number>();for(const r of rows){const k=key(r);m.set(k,(m.get(k)??0)+1);}return [...m];
}

const LT={en:{openRow:"Open details",search:"Search",searchLabel:"Search this list",of:"of",all:"All",noMatch:"Nothing matches",nothing:"Nothing here",changeSearch:"Change the search or the filter.",prev:"Previous",next:"Next",page:"Page",close:"Close",sortBy:"Sort by"},
 fr:{openRow:"Ouvrir le détail",search:"Rechercher",searchLabel:"Chercher dans la liste",of:"sur",all:"Tout",noMatch:"Aucun résultat",nothing:"Rien ici",changeSearch:"Modifiez la recherche ou le filtre.",prev:"Précédent",next:"Suivant",page:"Page",close:"Fermer",sortBy:"Trier par"}} as const;
/** One column: its heading, its cell and, when the drawing sorts by it, the sort key. */
/** inPanel: the open panel shows this too, so the list leaves the column out while the panel stands beside it (reception-overrides.css). */
export type Col<R>={t:string;f:(r:R)=>ReactNode;sort?:(r:R)=>string;inPanel?:boolean};
/**
 * The drawing's list(): search over the rows, chips with counts, column headings that sort, the patient-list table, pages of `per` rows and,
 * when `panel` is given, the chosen row's panel beside the list (Close puts it away). `onSearch` hands the search words to a server search
 * instead of filtering the rows on screen. The chosen row can be held by the page (`sel`/`onSel`) so a row button can open it.
 */
/** rowIds: put data-row=<key> on every row even without a side panel (stable test hook).
 *  empty: the page's own words for an empty list; without it an unsearched list says "Nothing here" and a searched one "Nothing matches", as drawn. emptyIsState: those words say
 *  loading, failed or not available, so the drawn second line ("Change the search or the filter.") is left out. It is also left out when nobody searched or filtered.
 *  noMatch: the page's own words when rows exist but the search or chip leaves none. initialQ: the words already in the search box on opening.
 *  chipTotals: the whole register's count per chip ("all" included) for a list that has only read its first rows; onChip then asks the server. */
export function List<R>({rows,cols,rowKey,chips,chipOf,urgent,search,empty,emptyIsState,lang,per=8,data,panel,sel,onSel,onSearch,total,rowIds,noMatch,initialQ,chipTotals,onChip}:{noMatch?:string;initialQ?:string;chipTotals?:Record<string,number>;onChip?:(c:string)=>void;rowIds?:boolean;emptyIsState?:boolean;rows:R[];cols:Col<R>[];rowKey:(r:R)=>string;chips?:[string,string][];chipOf?:(r:R)=>string;urgent?:(r:R)=>boolean;
 search:(r:R)=>string;empty?:string;lang:Lang;per?:number;data?:string;panel?:(r:R)=>ReactNode;sel?:string|null;onSel?:(k:string|null)=>void;onSearch?:(q:string)=>void;total?:number}){
 const t=LT[lang];
 const [q,setQ]=useState(initialQ??""),[chip,setChip]=useState("all"),[page,setPage]=useState(0),[sort,setSort]=useState(0),[own,setOwn]=useState<string|null>(null);
 const chosen=onSel?sel??null:own,choose=(k:string|null)=>{if(onSel)onSel(k);else setOwn(k);};
 const found=onSearch?rows:rows.filter(r=>!q||search(r).toLowerCase().includes(q.trim().toLowerCase()));
 const n=(c:string)=>chipTotals?chipTotals[c]??0:c==="all"?found.length:found.filter(r=>chipOf?.(r)===c).length;
 let shown=chip==="all"||!chipOf?found:found.filter(r=>chipOf(r)===chip);
 if(sort){const key=cols[Math.abs(sort)-1]?.sort,d=Math.sign(sort);if(key)shown=[...shown].sort((a,b)=>key(a).localeCompare(key(b))*d);}
 const pages=Math.max(1,Math.ceil(shown.length/per)),at=Math.min(page,pages-1),part=shown.slice(at*per,at*per+per);
 const picked=panel&&chosen?rows.find(r=>rowKey(r)===chosen):undefined;
 const open=(r:R)=>{if(panel)choose(rowKey(r));};
 const key=(e:KeyboardEvent<HTMLTableRowElement>,r:R)=>{if(e.key==="Enter"&&e.target===e.currentTarget){e.preventDefault();open(r);}};
 return <div className={"cx-split"+(picked?" two":"")} data-two={picked?true:undefined}>
  <div className="cx-card cx-list" data-reception-list={data}>
   <div className="cx-bar"><label className="cx-search"><Search aria-hidden="true"/><input value={q} onChange={e=>{setQ(e.target.value);setPage(0);onSearch?.(e.target.value);}} placeholder={t.search} aria-label={t.searchLabel} autoComplete="off"/></label>
    <span className="cx-count">{shown.length} {t.of} {total??rows.length}</span></div>
   {chips&&chipOf&&<div className="cx-chips">{[["all",t.all] as [string,string],...chips].map(([c,label])=><button key={c} type="button" aria-pressed={chip===c} onClick={()=>{setChip(c);setPage(0);onChip?.(c);}}>{label}<em>{n(c)}</em></button>)}</div>}
   {part.length===0?<div className="cx-empty"><Meh aria-hidden="true"/><b>{rows.length?noMatch??t.noMatch:empty||(q||chip!=="all"?t.noMatch:t.nothing)}</b>{!emptyIsState&&(q||chip!=="all")&&<span>{t.changeSearch}</span>}</div>
    :<div className="cx-tbwrap"><table className="list-rows cx-tb"><thead><tr>{cols.map((c,k)=><th key={c.t} scope="col" data-in-panel={picked&&c.inPanel||undefined} aria-sort={sort===k+1?"ascending":sort===-(k+1)?"descending":undefined}>{c.sort
     ?<button type="button" onClick={()=>setSort(sort===k+1?-(k+1):k+1)} aria-label={t.sortBy+" "+c.t}>{c.t}{sort===k+1?<ArrowUp aria-hidden="true"/>:sort===-(k+1)?<ArrowDown aria-hidden="true"/>:<ArrowUpDown aria-hidden="true"/>}</button>:c.t}</th>)}</tr></thead>
     <tbody>{part.map(r=><tr key={rowKey(r)} className={(rowKey(r)===chosen?"on":"")+(urgent?.(r)?" rurg":"")||undefined} data-on={rowKey(r)===chosen||undefined} data-urgent={urgent?.(r)||undefined} data-row={panel||rowIds?rowKey(r):undefined} tabIndex={panel?0:undefined} aria-label={panel?t.openRow+": "+search(r).replace(/\s+/g," ").trim():undefined}
      onClick={panel?e=>{if(!(e.target as HTMLElement).closest("a,button,input,select,label"))open(r);}:undefined} onKeyDown={panel?e=>key(e,r):undefined}>
      {cols.map(c=><td key={c.t} data-label={c.t} data-in-panel={picked&&c.inPanel||undefined}>{c.f(r)}</td>)}</tr>)}</tbody></table></div>}
   {pages>1&&<div className="cx-pages"><button type="button" className="button-secondary" disabled={at===0} onClick={()=>setPage(at-1)}><ChevronLeft aria-hidden="true"/><span>{t.prev}</span></button>
    <span>{t.page} {at+1} {t.of} {pages}</span><button type="button" className="button-secondary" disabled={at>=pages-1} onClick={()=>setPage(at+1)}><ChevronRight aria-hidden="true"/><span>{t.next}</span></button></div>}
  </div>
  {picked&&panel&&<aside className="cx-card cx-panel" data-reception-panel>
   <button type="button" className="button-secondary cx-x" onClick={()=>choose(null)}><X aria-hidden="true"/><span>{t.close}</span></button>
   {panel(picked)}</aside>}
 </div>;
}

/* ---------------- Reception hospital settings (registers/facility-settings.d/reception.json) ---------------- */
/** One pick-list entry: the stored code and its English and French words. */
export type ReceptionOption={code:string;en:string;fr:string};
/** stockRequestsScreen (m01.reception.stockRequestsScreen): show the real M22 stock request page, or hide the menu item.
 *  frenchWording (m01.reception.frenchWording): the corrected French, or the reception drawing's literal French where they differ. */
export type ReceptionSettings={blocks:ReceptionOption[];floors:ReceptionOption[];departments:ReceptionOption[];registrationLanguage:"en"|"fr";
 stockRequestsScreen:"STOCK_REQUESTS"|"HIDDEN";frenchWording:"CORRECTED"|"DRAWING";
 /** m01.reception.unsavedChangesWarning: ask before leaving a reception form with edits (default OFF). */
 unsavedChangesWarning:boolean;
 /** Display locales for dates and times (hospital setting; defaults fr-CM / en-CM). */
 displayLocaleFr:string;displayLocaleEn:string;
 /** V1156, what a page shows beyond the drawing: No answer on a called row, the panel's Visit type line, the pregnancy question on Review, the point
  *  list above the phone, the team's date and vacant shifts, the consent reminders on Tasks, the gate scan on My workday. All off as drawn. */
 noAnswerButton:boolean;panelVisitType:boolean;reviewQuestionRow:boolean;phonePointPicker:boolean;teamExtended:boolean;consentReminders:boolean;gateScan:boolean;
 /** The red Emergency pill and row edge: shown unless the hospital hides it, because it is a patient-safety cue. */
 emergencyMark:boolean;
 /** V1215, m01.reception.identityDocumentType: the identity document type must be chosen at registration (default). */
 identityDocumentRequired:boolean;
 /** Ward id and task kind (category code) of Add a task; empty: the form asks. */
 defaultTaskWard:string;defaultTaskKind:string;
 /** Message role key behind Records office; empty: not offered. */
 recordsOfficeRole:string;
 /** What a patient does before an appointment, printed on the slip. */
 preparation:{en:string;fr:string};
 /** True once the registry answered (or could not be read): a screen a setting can hide waits for it, so it never flashes the default. */
 loaded?:boolean};
const opt=(code:string,en:string,fr:string):ReceptionOption=>({code,en,fr});
/** The registered defaults, used until the registry serves reception-settings (and whenever it cannot be read). */
export const RECEPTION_DEFAULTS:ReceptionSettings={
 blocks:["A","B","C","D"].map(b=>opt(b,b,b)),
 floors:[opt("Ground floor","Ground floor","Rez-de-chaussée"),opt("1st floor","1st floor","1er étage"),opt("2nd floor","2nd floor","2e étage"),opt("3rd floor","3rd floor","3e étage")],
 departments:[opt("Outpatients","Outpatients","Consultations externes"),opt("Maternal and child health","Maternal and child health","Santé maternelle et infantile"),opt("Surgery","Surgery","Chirurgie"),
  opt("Emergency","Emergency","Urgences"),opt("Laboratory","Laboratory","Laboratoire"),opt("Pharmacy","Pharmacy","Pharmacie")],
 registrationLanguage:"fr",stockRequestsScreen:"STOCK_REQUESTS",frenchWording:"CORRECTED",unsavedChangesWarning:false,displayLocaleFr:"fr-CM",displayLocaleEn:"en-CM",
 noAnswerButton:false,panelVisitType:false,reviewQuestionRow:false,phonePointPicker:false,teamExtended:false,consentReminders:false,gateScan:false,emergencyMark:true,identityDocumentRequired:true,
 defaultTaskWard:"",defaultTaskKind:"",recordsOfficeRole:"RECORDS_OFFICE",
 preparation:{en:"Come 15 minutes early with an identity document and your insurance card.",fr:"Venez 15 minutes avant avec une pièce d’identité et votre carte d’assurance."}};
/** A list value as the settings service sends it: "code|en|fr" lines, or {code,en,fr} objects. Anything else: null (keep the default). */
function optionsOf(v:unknown):ReceptionOption[]|null{
 if(!Array.isArray(v)||!v.length)return null;
 const out=v.map(x=>{if(typeof x==="string"){const [c,e,f]=x.split("|");return c?opt(c.trim(),(e??c).trim(),(f??e??c).trim()):null;}
  const o=x as {code?:unknown;en?:unknown;fr?:unknown};return typeof o?.code==="string"?opt(o.code,String(o.en??o.code),String(o.fr??o.en??o.code)):null;});
 return out.every(Boolean)?out as ReceptionOption[]:null;
}
/** A BCP 47 tag the browser can format with; anything else keeps the default. */
const localeOk=(v:unknown,d:string)=>{if(typeof v!=="string"||!v)return d;try{return Intl.DateTimeFormat.supportedLocalesOf([v]).length?v:d;}catch{return d;}};
/** One read shared by every reception screen and helper, kept for a minute: a change on the settings page reaches an open desk without a reload.
 *  While a new read runs, and when it fails, the last values read stay. */
const SETTINGS_KEPT_MS=60_000;
let settingsRead:Promise<ReceptionSettings>|null=null,settingsAt=0,settingsLast:ReceptionSettings|null=null;
function readReceptionSettings():Promise<ReceptionSettings>{
 if(Date.now()-settingsAt>=SETTINGS_KEPT_MS){settingsRead=null;settingsAt=Date.now();}
 settingsRead??=getJson<{settings?:{key:string;value:unknown}[]}>("/api/registry/proxy/reception-settings").then(r=>{
  if(!r.ok||!Array.isArray(r.data.settings)){settingsRead=null;return settingsLast??{...RECEPTION_DEFAULTS,loaded:true};}
  const list=r.data.settings,val=(k:string)=>list.find(x=>x.key===k)?.value;
  // A text setting may be empty on purpose (no default ward); only a missing one takes the registered default.
  const words=(k:string,d:string)=>{const v=val("m01.reception."+k);return typeof v==="string"?v:d;};
  const lg=val("m01.reception.defaultRegistrationLanguage"),ss=val("m01.reception.stockRequestsScreen"),fw=val("m01.reception.frenchWording"),uw=val("m01.reception.unsavedChangesWarning");
  return settingsLast={loaded:true,blocks:optionsOf(val("m01.reception.pointBlocks"))??RECEPTION_DEFAULTS.blocks,floors:optionsOf(val("m01.reception.pointFloors"))??RECEPTION_DEFAULTS.floors,
   departments:optionsOf(val("m01.reception.pointDepartments"))??RECEPTION_DEFAULTS.departments,registrationLanguage:lg==="en"||lg==="fr"?lg:RECEPTION_DEFAULTS.registrationLanguage,
   stockRequestsScreen:ss==="HIDDEN"||ss==="STOCK_REQUESTS"?ss:RECEPTION_DEFAULTS.stockRequestsScreen,frenchWording:fw==="DRAWING"||fw==="CORRECTED"?fw:RECEPTION_DEFAULTS.frenchWording,
   unsavedChangesWarning:uw===true||uw==="ON",
   noAnswerButton:val("m01.reception.noAnswerButton")==="SHOWN",panelVisitType:val("m01.reception.panelVisitType")==="SHOWN",reviewQuestionRow:val("m01.reception.reviewQuestionRow")==="SHOWN",
   phonePointPicker:val("m01.reception.phonePointPicker")==="SHOWN",teamExtended:val("m01.reception.teamView")==="EXTENDED",consentReminders:val("m01.reception.consentRemindersOnTasks")==="SHOWN",
   gateScan:val("m01.reception.workdayGateScan")==="ON",emergencyMark:val("m01.reception.emergencyMark")!=="HIDDEN",identityDocumentRequired:val("m01.reception.identityDocumentType")!=="OPTIONAL",
   defaultTaskWard:words("defaultTaskWard",""),defaultTaskKind:words("defaultTaskKind",""),recordsOfficeRole:words("recordsOfficeRole",RECEPTION_DEFAULTS.recordsOfficeRole),
   preparation:{en:words("appointmentPreparationEn","")||RECEPTION_DEFAULTS.preparation.en,fr:words("appointmentPreparationFr","")||RECEPTION_DEFAULTS.preparation.fr},
   displayLocaleFr:localeOk(val("m01.facility.displayLocaleFr")??val("m01.reception.displayLocaleFr"),RECEPTION_DEFAULTS.displayLocaleFr),
   displayLocaleEn:localeOk(val("m01.facility.displayLocaleEn")??val("m01.reception.displayLocaleEn"),RECEPTION_DEFAULTS.displayLocaleEn)};});
 return settingsRead;
}
/** The hospital's reception settings (GET registry reception-settings), falling back to the registered defaults. */
export function useReceptionSettings():ReceptionSettings{
 const [s,setS]=useState<ReceptionSettings>(()=>settingsLast??RECEPTION_DEFAULTS);
 useEffect(()=>{
  let live=true;
  // The same values keep the same object, so an unchanged read redraws nothing under the person's hands.
  const read=()=>{if(document.visibilityState!=="hidden")void readReceptionSettings().then(v=>{if(live)setS(o=>JSON.stringify(o)===JSON.stringify(v)?o:v);});};
  void readReceptionSettings().then(v=>{if(live)setS(v);});
  const timer=window.setInterval(read,SETTINGS_KEPT_MS);
  return()=>{live=false;window.clearInterval(timer);};
 },[]);
 return s;
}
/** The locale every reception date, time and number is formatted with (hospital setting; fr-CM / en-CM by default). Speech keeps fr-FR. */
export function useDisplayLocale(lang:"en"|"fr"):string{
 const s=useReceptionSettings();
 return lang==="fr"?s.displayLocaleFr:s.displayLocaleEn;
}

/** EN/FR question asked before leaving a reception form with edits. */
export const UNSAVED_WORDS={en:"You have unsaved changes. Leave anyway?",fr:"Des modifications ne sont pas enregistrées. Quitter quand même ?"} as const;
/**
 * Leave-with-unsaved-changes warning (m01.reception.unsavedChangesWarning, default OFF). When ON and `dirty`, the browser asks on
 * reload/close (beforeunload), and an in-app link click (shell links included) asks in the shared dialog first. OFF: nothing changes.
 */
export function useUnsavedWarning(dirty:boolean,lang?:"en"|"fr"){
 const {unsavedChangesWarning:on}=useReceptionSettings();
 useEffect(()=>{
  if(!on||!dirty)return;
  let leaving=false,asking=false;
  const unload=(e:BeforeUnloadEvent)=>{if(leaving)return;e.preventDefault();e.returnValue="";};
  const click=(e:MouseEvent)=>{
   const a=(e.target as HTMLElement|null)?.closest?.("a[href]") as HTMLAnchorElement|null;
   if(leaving||!a||a.target==="_blank"||e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey)return;
   e.preventDefault();e.stopPropagation();
   if(asking)return;
   asking=true;
   const l=lang??(document.documentElement.lang.startsWith("fr")?"fr":"en"),leaveWords=l==="fr"?"Quitter la page":"Leave the page";
   document.documentElement.dataset.receptionUnsavedDialog="open";   // data-reception-unsaved-dialog hook while the question is shown
   void confirmAccessible(UNSAVED_WORDS[l],l,{title:leaveWords,confirmLabel:leaveWords,tone:"danger"}).then(leave=>{
    asking=false;delete document.documentElement.dataset.receptionUnsavedDialog;
    if(!leave)return;
    // The same link is followed again, so the app's own navigation runs; a link that is no longer on the page is opened by its address.
    leaving=true;
    if(a.isConnected)a.click();else window.location.assign(a.href);
    window.setTimeout(()=>{leaving=false;},1000);
   });
  };
  addEventListener("beforeunload",unload);document.addEventListener("click",click,true);
  return()=>{removeEventListener("beforeunload",unload);document.removeEventListener("click",click,true);};
 },[on,dirty,lang]);
}

/**
 * The reception drawing's literal French (docs/drawings/4-reception.html dictionary) for the few labels where the screens use corrected French.
 * Keys are the ReceptionPages dictionary keys. Applied only when the language is French and m01.reception.frenchWording is DRAWING.
 */
export const DRAWING_FRENCH:Readonly<Record<string,string>>={
 sevLow:"Bas",sevMedium:"Moyen",sevHigh:"Élevé",     // severity: the drawing keeps the masculine form
 known:"Connu",unknownB:"Inconnu",                   // date of birth is Known / Unknown
 arrived:"Arrivé",arrivedS:"Arrivé",born:"Né",       // queue column, appointment state, patients column
 openS:"Ouvrir",read:"Lire",done:"Terminé",          // slot Open, message Read and Done states
 to:"Au",block:"Bloquer",goneIn:"Parti dans",        // message To, slot Block, queue Gone in
};
/** A French dictionary with the drawing's words laid over it when the hospital chose DRAWING; any other case returns it unchanged. */
export function withFrenchWording<T extends Record<string,unknown>>(dict:T,lang:"en"|"fr",wording:ReceptionSettings["frenchWording"]):T{
 if(lang!=="fr"||wording!=="DRAWING")return dict;
 const out:Record<string,unknown>={...dict};
 for(const [k,v] of Object.entries(DRAWING_FRENCH))if(typeof out[k]==="string")out[k]=v;
 return out as T;
}

/**
 * The arrival's stage for reception: the shared arrivalStage, except that an arrival whose own payment hold says AWAITING_PAYMENT
 * is at the cashier even before its queue entry shows it. PAYMENT_UNREAD while billing has not said yet whether there is something to pay
 * ({@link paymentUnread}). Without paymentState and payment choice on the arrival this is arrivalStage unchanged.
 */
export function receptionStage(a:Arrival):string{
 const base=String(arrivalStage(a));
 // The arrival's own hold (paymentState, or admission AWAITING_PAYMENT) puts it at the cashier; older data falls back to the queue entry.
 const held=a.paymentState==="AWAITING_PAYMENT"||(a as {admission?:string|null}).admission==="AWAITING_PAYMENT";
 const stage=held&&!["IDENTITY","CANCELLED","REMOVED","COMPLETED","IN_CONSULTATION"].includes(base)?"AWAITING_PAYMENT":base;
 return paymentUnread(a)?"PAYMENT_UNREAD":stage;
}
/**
 * Billing opens the bill some seconds after a person is sent on. Until then the arrivals say nothing about payment, which is also what they say
 * once the bill is paid, so an unpaid person stood as "Waiting" (28 December 2026). The page therefore remembers what it saw: a person who has
 * just been sent on and about whom billing has said nothing is "being checked", for one minute at most. After that the service's own answer
 * stands, so a billing service that is down never keeps anybody here. "told": billing has answered once, and silence then means paid.
 */
const PAYMENT_ANSWER_MS=60_000,paymentWatch=new Map<string,"new"|"told"|number>();
/** This desk has just sent the person on: their payment is not known yet. */
export function expectPayment(arrivalId:string){if(!paymentWatch.has(arrivalId))paymentWatch.set(arrivalId,"new");}
export function paymentUnread(a:Arrival,now=Date.now()):boolean{
 if(a.state==="AWAITING_IDENTITY"){paymentWatch.set(a.arrivalId,"new");return false;}
 if(a.paymentState||a.admission==="AWAITING_PAYMENT"){paymentWatch.set(a.arrivalId,"told");return false;}
 // Nothing is asked first of an emergency, or of a person who may pay later; a person already in a queue was let through by the gate.
 if(a.state!=="REGISTERED"||a.queueState||a.paymentDeferred||!a.paymentIntent||a.paymentIntent==="EMERGENCY_PAY_LATER"||a.visitType==="EMERGENCY")return false;
 if(a.admission&&a.admission!=="AWAITING_TRIAGE")return false;
 const seen=paymentWatch.get(a.arrivalId);
 if(seen==="told")return false;
 if(typeof seen==="number"){if(now-seen<PAYMENT_ANSWER_MS)return true;paymentWatch.set(a.arrivalId,"told");return false;}
 // Never seen before by this page: only somebody who came in the last minute can still be waiting for billing.
 if(!seen&&!(Math.abs(now-Date.parse(a.recordedAt))<PAYMENT_ANSWER_MS)){paymentWatch.set(a.arrivalId,"told");return false;}
 paymentWatch.set(a.arrivalId,now);return true;
}

/**
 * Reception forms waiting for the answer of a save. A form's save button (data-reception-run, data-reception-save-*, type=submit) puts the
 * form here when clicked; {@link markSaved} clears the edited mark of every form here once the save answered 2xx. A failed save leaves the
 * form here and still edited, so leaving it still asks. Module-level because the save code sits above the form in the tree.
 */
const awaitingSave=new Set<()=>void>();
/** Call after a reception save answered 2xx (all of its steps): the forms whose save button was clicked are no longer edited. */
export function markSaved(){for(const clear of [...awaitingSave])clear();awaitingSave.clear();}
const SAVE_BUTTONS="[data-reception-run],[data-stock-draft],[data-reception-send-queue],[data-reception-save-patient],[data-reception-save-send],[data-reception-finish-rest],[data-reception-save-point],[data-reception-save],button[type=submit]";
/**
 * Wraps a reception form: any typing or choice marks it edited. Cancel (data-reception-form-cancel) clears the mark at once; a save button
 * clears it only when the save succeeds (the save code calls markSaved() after its 2xx answer); a failed save keeps it edited.
 * With m01.reception.unsavedChangesWarning ON, leaving while edited asks first (useUnsavedWarning). display:contents keeps the drawn layout.
 */
export function UnsavedScope({lang,children}:{lang?:"en"|"fr";children:ReactNode}){
 const [dirty,setDirty]=useState(false);
 useUnsavedWarning(dirty,lang);
 const clear=useCallback(()=>setDirty(false),[]);
 useEffect(()=>()=>{awaitingSave.delete(clear);},[clear]);   // a closed form waits for nothing
 return <div style={{display:"contents"}} data-reception-unsaved={dirty||undefined} onInput={()=>setDirty(true)} onChange={()=>setDirty(true)}
  onClickCapture={e=>{
   const el=e.target as HTMLElement;
   if(el.closest("[data-reception-form-cancel]")){awaitingSave.delete(clear);setDirty(false);}
   else if(el.closest(SAVE_BUTTONS))awaitingSave.add(clear);
  }}>{children}</div>;
}
