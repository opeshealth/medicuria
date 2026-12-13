"use client";
import {useCallback,useEffect,useState,type CSSProperties,type KeyboardEvent,type ReactNode} from "react";
import {ArrowDown,ArrowUp,ArrowUpDown,ChevronLeft,ChevronRight,Frown,Info,PieChart,Search,X} from "lucide-react";
import type {LucideIcon} from "lucide-react";
import {csrfHeader,newIntentKey} from "../../../lib/clinical-bff";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import styles from "./office.module.css";

/**
 * The reception drawing's kit (4-reception.html, 13 December 2026): page head, list with search, chips, sortable columns, pages and the
 * side panel of the chosen row, forms, notes, key-value facts, tabs, charts, pills and people, copied from its stylesheet (the cx- classes,
 * here rx-). Shared by the reception home (ReceptionDesk) and its drawn pages (ReceptionPages). Presentation and same-origin calls only:
 * every rule stays on the server.
 */
type Lang="en"|"fr";
export type KitText={retry:string;total:string;nothing:string};

/* Same-origin reads and commands. A read answers ready, denied (401/403/404) or failed; never an invented empty list. */
export type ReadState<T>={phase:"off"|"loading"|"denied"|"failed"}|{phase:"ready";data:T};
export async function getJson<T>(url:string):Promise<{ok:true;data:T}|{ok:false;status:number}>{
 try{
  const res=await fetch(url,{cache:"no-store",credentials:"same-origin",headers:{Accept:"application/json"}});
  if(!res.ok)return {ok:false,status:res.status};
  return {ok:true,data:await res.json() as T};
 }catch{return {ok:false,status:0};}
}
/** A command: CSRF double-submit header and one Idempotency-Key per intent (the caller keeps the key while it retries the same intent). */
export async function postJson<T>(url:string,body:unknown,key:string=newIntentKey()):Promise<{ok:true;status:number;data:T|null}|{ok:false;status:number;error:string}>{
 try{
  const res=await fetch(url,{method:"POST",cache:"no-store",credentials:"same-origin",
   headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":key,...csrfHeader()},body:JSON.stringify(body??{})});
  let value:unknown=null;try{value=res.status===204?null:await res.json();}catch{value=null;}
  if(res.ok)return {ok:true,status:res.status,data:value as T|null};
  const e=value as {code?:unknown;error?:unknown}|null;
  return {ok:false,status:res.status,error:String(e?.code??e?.error??"")};
 }catch{return {ok:false,status:0,error:""};}
}
/** One read of a same-origin address; null switches it off. Re-read every `every` ms while on. */
export function useRead<T>(url:string|null,every=0,accept:(v:unknown)=>v is T=(v):v is T=>v!==undefined&&v!==null){
 const [state,setState]=useState<ReadState<T>>({phase:url?"loading":"off"});
 const read=useCallback(async()=>{
  if(!url){setState({phase:"off"});return;}
  const r=await getJson<unknown>(url);
  setState(r.ok?(accept(r.data)?{phase:"ready",data:r.data}:{phase:"failed"}):r.status===401||r.status===403||r.status===404?{phase:"denied"}:{phase:"failed"});
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[url]);
 useEffect(()=>{void read();},[read]);
 useAutoRefresh(()=>void read(),!!url&&every>0,every||60000);
 return {state,read};
}

/* The day's arrivals (M03): the read the home and the drawn arrival pages share. */
export type Answer={questionId:string;value:string;valueEn?:string;valueFr?:string};
export type Arrival={arrivalId:string;pointId:string;pointNameEn?:string;pointNameFr?:string;queueNumber:number;channel:"SELF"|"GATE"|"TRIAGE";identified:boolean;patientId:string|null;
 declaredName:string|null;declaredPhone?:string|null;answers:Answer[];state:string;admission:string|null;queueState:string|null;revision:number;recordedAt:string};
/** The active points the arrivals read names (registration needs no point administration rights). */
export type ActivePoint={pointId:string;nameEn:string;nameFr:string;department?:string|null};
export type Day={arrivals:Arrival[];canIdentify:boolean;canRegister:boolean;points?:ActivePoint[]};
export type DayState={kind:"off"|"loading"|"denied"|"failed"}|{kind:"ready";day:Day};
type Reply<V>={ok:true;status:number;data:V}|{ok:false;status:number;error:string};
const ARRIVALS="/api/clinical/triage/arrivals";
export async function call<V>(path:string,body?:unknown):Promise<Reply<V>>{
 try{
  const res=await fetch(ARRIVALS+path,{method:body?"POST":"GET",cache:"no-store",credentials:"same-origin",
   headers:{Accept:"application/json",...(body?{"Content-Type":"application/json",...csrfHeader()}:{})},body:body?JSON.stringify(body):undefined});
  const value=await res.json() as {code?:unknown};
  return res.ok?{ok:true,status:res.status,data:value as V}:{ok:false,status:res.status,error:String(value.code??"")};
 }catch{return {ok:false,status:0,error:""};}
}
/** The reason for the visit the person gave: the first written answer (a yes/no answer is not a reason). */
export function reason(a:Arrival,lang:Lang){
 const x=a.answers?.find(v=>v.value&&v.value!=="YES"&&v.value!=="NO");
 return x?(lang==="fr"?x.valueFr:x.valueEn)??x.value:"";
}
export const initials=(n:string)=>n.split(/\s+/).filter(w=>/^\p{L}/u.test(w)).map(w=>w[0]).slice(0,2).join("").toUpperCase();

export function Head({icon:I,title,sub,acts}:{icon:LucideIcon;title:string;sub:string;acts?:ReactNode}){
 return <div className={styles.rxHead}><div className={styles.rxTitle}><span className={styles.rxMark}><I aria-hidden="true"/></span><div><h1>{title}</h1><p>{sub}</p></div></div>
  {acts&&<div className={styles.rxActs}>{acts}</div>}</div>;
}
export function Card({children,data}:{children:ReactNode;data?:string}){
 return <section className={styles.rxCard} data-reception-card={data}>{children}</section>;
}
export function Chart({title,sub,children}:{title:string;sub:string;children:ReactNode}){
 return <section className={styles.rxCard}><h2>{title}</h2><small>{sub}</small>{children}</section>;
}
export function Problem({text,retry,t}:{text:string;retry?:()=>void;t:KitText}){
 return <p className={styles.rxG} role="status">{text}{retry&&<> · <button type="button" className={styles.rxRetry} onClick={retry}>{t.retry}</button></>}</p>;
}
export function Empty({icon:I,title,sub}:{icon:LucideIcon;title:string;sub?:string}){
 return <div className={styles.rxEmpty}><I aria-hidden="true"/><b>{title}</b>{sub&&<span>{sub}</span>}</div>;
}
/** The drawing's note(): an icon and a sentence, in the plain, warning, urgent or done tone. */
/** owner order 14 Dec: the drawn control is on. Where no hospital service is behind it, pressing it says so in words; nothing is saved. */
export const NOT_CONNECTED={en:"Not connected to the hospital system yet: nothing was saved.",fr:"Pas encore relié au système de l’hôpital : rien n’a été enregistré."} as const;
export function TellButton({icon:I,label,message,primary,data}:{icon:LucideIcon;label:string;message:string;primary?:boolean;data?:string}){
 const [said,setSaid]=useState(false);
 return <span className={styles.rxTell}><button type="button" className={primary?"button-primary":"button-secondary"} onClick={()=>setSaid(true)} data-reception-action={data} data-not-connected>
  <I aria-hidden="true"/><span>{label}</span></button>{said&&<span role="status" className={styles.rxSmall}>{message}</span>}</span>;
}
export function Note({icon:I=Info,tone,children,role="note"}:{icon?:LucideIcon;tone?:"warn"|"urg"|"ok";children:ReactNode;role?:"note"|"status"|"alert"}){
 return <div className={styles.rxNote+(tone==="warn"?" "+styles.rxWarn:tone==="urg"?" "+styles.rxUrg:tone==="ok"?" "+styles.rxOk:"")} role={role}><I aria-hidden="true"/><span>{children}</span></div>;
}
/** The drawing's kv(): labels on the left, values on the right. */
export function Kv({rows}:{rows:[string,ReactNode][]}){
 return <dl className={styles.rxKv}>{rows.map(([k,v])=><div key={k} className={styles.rxKvRow}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}
/** The drawing's row() and end(): a wrapping line of buttons. */
export function Row({children,end}:{children:ReactNode;end?:boolean}){
 return <div className={styles.rxRow+(end?" "+styles.rxRowEnd:"")}>{children}</div>;
}
/** The drawing's form(): a navy-bordered card, a title, an optional note, a grid of fields and Cancel / the main action at the end. */
export function FormCard({title,info,children,actions,data}:{title:string;info?:string;children:ReactNode;actions:ReactNode;data?:string}){
 return <div className={styles.rxForm} data-reception-form={data}><h3>{title}</h3>{info&&<Note>{info}</Note>}<div className={styles.rxFields}>{children}</div><Row end>{actions}</Row></div>;
}
/** One drawn field: the label above the control. `wide` spans the whole grid (textareas, check boxes). */
export function Field({label,children,wide,check}:{label:ReactNode;children:ReactNode;wide?:boolean;check?:boolean}){
 return <label className={(wide?styles.rxWide+" ":"")+(check?styles.rxCheck:"")}>{check?<>{children}{label}</>:<>{label}{children}</>}</label>;
}
export function Who({name,sub}:{name:string;sub:string}){
 return <div className={styles.rxWho}><span className={styles.rxAv} aria-hidden="true">{initials(name)||"—"}</span><span><b>{name}</b><small>{sub}</small></span></div>;
}
export function Pill({tone,children}:{tone:"ok"|"warn"|"urg";children:ReactNode}){
 return <span className={styles.rxPill} data-tone={tone}>{children}</span>;
}
/** The drawing's tabs(): one line of tabs, the chosen one underlined. */
export function Tabs<K extends string>({tabs,value,onChange}:{tabs:[K,string][];value:K;onChange:(k:K)=>void}){
 return <div className={styles.rxTabs} role="tablist">{tabs.map(([k,label])=><button key={k} type="button" role="tab" aria-selected={value===k} onClick={()=>onChange(k)}>{label}</button>)}</div>;
}
export function Columns({rows,label}:{rows:[string,number][];label:string}){
 const m=Math.max(1,...rows.map(x=>x[1]));
 return <div className={styles.rxCols} role="img" aria-label={label+": "+rows.map(x=>x.join(" ")).join(", ")}>{rows.map(([n,v],k)=><div key={n} data-now={k===rows.length-1||undefined}>
  <em>{v||""}</em><i><b style={{height:Math.round(v/m*100)+"%"} as CSSProperties}/></i><span>{n}</span></div>)}</div>;
}
const PALETTE=["var(--navy)","var(--chart-steel-blue)","var(--chart-sky)","var(--success)","var(--warning)","var(--control-border)"];
export function Donut({rows,label,t}:{rows:[string,number][];label:string;t:KitText}){
 const total=rows.reduce((s,x)=>s+x[1],0);
 if(!total)return <Empty icon={PieChart} title={t.nothing}/>;
 let at=0;const stops=rows.map(([,v],k)=>{const a=at;at+=v/total*100;return `${PALETTE[k%6]} ${a}% ${at}%`;}).join(",");
 return <div className={styles.rxDonut}><div className={styles.rxRing} style={{background:`conic-gradient(${stops})`}} role="img" aria-label={label+": "+rows.map(x=>x.join(" ")).join(", ")}><div><b>{total}</b><small>{t.total}</small></div></div>
  <ul>{rows.map(([n,v],k)=><li key={n}><i style={{background:PALETTE[k%6]}}/><span>{n}</span><b>{v}</b><em>{Math.round(v/total*100)}%</em></li>)}</ul></div>;
}
export function HBars({rows,t}:{rows:[string,number][];t:KitText}){
 const m=Math.max(1,...rows.map(x=>x[1]));
 if(!rows.length)return <p className={styles.rxG}>{t.nothing}</p>;
 return <>{rows.map(([n,v],k)=><div key={n+k} className={styles.rxBar2}><span>{n}</span><i><b style={{width:Math.round(v/m*100)+"%"}}/></i><em>{v}</em></div>)}</>;
}
/** Counts of a list by a key, in first-seen order: the drawing's count(). */
export function countBy<R>(rows:R[],key:(r:R)=>string):[string,number][]{
 const m=new Map<string,number>();for(const r of rows){const k=key(r);m.set(k,(m.get(k)??0)+1);}return [...m];
}

const LT={en:{search:"Search",searchLabel:"Search this list",of:"of",all:"All",noMatch:"Nothing matches",changeSearch:"Change the search or the filter.",prev:"Previous",next:"Next",page:"Page",close:"Close",sortBy:"Sort by"},
 fr:{search:"Rechercher",searchLabel:"Rechercher dans cette liste",of:"sur",all:"Tous",noMatch:"Aucun résultat",changeSearch:"Modifiez la recherche ou le filtre.",prev:"Précédent",next:"Suivant",page:"Page",close:"Fermer",sortBy:"Trier par"}} as const;
/** One column: its heading, its cell and, when the drawing sorts by it, the sort key. */
export type Col<R>={t:string;f:(r:R)=>ReactNode;sort?:(r:R)=>string};
/**
 * The drawing's list(): search over the rows, chips with counts, column headings that sort, the patient-list table, pages of `per` rows and,
 * when `panel` is given, the chosen row's panel beside the list (Close puts it away). `onSearch` hands the search words to a server search
 * instead of filtering the rows on screen. The chosen row can be held by the page (`sel`/`onSel`) so a row button can open it.
 */
export function List<R>({rows,cols,rowKey,chips,chipOf,search,empty,lang,per=8,data,panel,sel,onSel,onSearch,total}:{rows:R[];cols:Col<R>[];rowKey:(r:R)=>string;chips?:[string,string][];chipOf?:(r:R)=>string;
 search:(r:R)=>string;empty:string;lang:Lang;per?:number;data?:string;panel?:(r:R)=>ReactNode;sel?:string|null;onSel?:(k:string|null)=>void;onSearch?:(q:string)=>void;total?:number}){
 const t=LT[lang];
 const [q,setQ]=useState(""),[chip,setChip]=useState("all"),[page,setPage]=useState(0),[sort,setSort]=useState(0),[own,setOwn]=useState<string|null>(null);
 const chosen=onSel?sel??null:own,choose=(k:string|null)=>{if(onSel)onSel(k);else setOwn(k);};
 const found=onSearch?rows:rows.filter(r=>!q||search(r).toLowerCase().includes(q.trim().toLowerCase()));
 const n=(c:string)=>c==="all"?found.length:found.filter(r=>chipOf?.(r)===c).length;
 let shown=chip==="all"||!chipOf?found:found.filter(r=>chipOf(r)===chip);
 if(sort){const key=cols[Math.abs(sort)-1]?.sort,d=Math.sign(sort);if(key)shown=[...shown].sort((a,b)=>key(a).localeCompare(key(b))*d);}
 const pages=Math.max(1,Math.ceil(shown.length/per)),at=Math.min(page,pages-1),part=shown.slice(at*per,at*per+per);
 const picked=panel&&chosen?rows.find(r=>rowKey(r)===chosen):undefined;
 const open=(r:R)=>{if(panel)choose(rowKey(r));};
 const key=(e:KeyboardEvent<HTMLTableRowElement>,r:R)=>{if(e.key==="Enter"&&e.target===e.currentTarget){e.preventDefault();open(r);}};
 return <div className={styles.rxSplit} data-two={picked?true:undefined}>
  <div className={styles.rxCard+" "+styles.rxList} data-reception-list={data}>
   <div className={styles.rxBar}><label className={styles.rxSearch}><Search aria-hidden="true"/><input value={q} onChange={e=>{setQ(e.target.value);setPage(0);onSearch?.(e.target.value);}} placeholder={t.search} aria-label={t.searchLabel} autoComplete="off"/></label>
    <span className={styles.rxCount}>{shown.length} {t.of} {total??rows.length}</span></div>
   {chips&&chipOf&&<div className={styles.rxChips}>{[["all",t.all] as [string,string],...chips].map(([c,label])=><button key={c} type="button" aria-pressed={chip===c} onClick={()=>{setChip(c);setPage(0);}}>{label}<em>{n(c)}</em></button>)}</div>}
   {part.length===0?<div className={styles.rxEmpty}><Frown aria-hidden="true"/><b>{rows.length?t.noMatch:empty}</b>{rows.length>0&&<span>{t.changeSearch}</span>}</div>
    :<div className={styles.rxTbWrap}><table className={"list-rows "+styles.rxTb}><thead><tr>{cols.map((c,k)=><th key={c.t} aria-sort={sort===k+1?"ascending":sort===-(k+1)?"descending":undefined}>{c.sort
     ?<button type="button" className={styles.rxSort} onClick={()=>setSort(sort===k+1?-(k+1):k+1)} aria-label={t.sortBy+" "+c.t}>{c.t}{sort===k+1?<ArrowUp aria-hidden="true"/>:sort===-(k+1)?<ArrowDown aria-hidden="true"/>:<ArrowUpDown aria-hidden="true"/>}</button>:c.t}</th>)}</tr></thead>
     <tbody>{part.map(r=><tr key={rowKey(r)} data-on={rowKey(r)===chosen||undefined} data-row={panel?rowKey(r):undefined} tabIndex={panel?0:undefined}
      onClick={panel?e=>{if(!(e.target as HTMLElement).closest("a,button,input,select,label"))open(r);}:undefined} onKeyDown={panel?e=>key(e,r):undefined}>
      {cols.map(c=><td key={c.t} data-label={c.t}>{c.f(r)}</td>)}</tr>)}</tbody></table></div>}
   {pages>1&&<div className={styles.rxPages}><button type="button" className="button-secondary" disabled={at===0} onClick={()=>setPage(at-1)}><ChevronLeft aria-hidden="true"/><span>{t.prev}</span></button>
    <span>{t.page} {at+1} {t.of} {pages}</span><button type="button" className="button-secondary" disabled={at>=pages-1} onClick={()=>setPage(at+1)}><ChevronRight aria-hidden="true"/><span>{t.next}</span></button></div>}
  </div>
  {picked&&panel&&<aside className={styles.rxCard+" "+styles.rxPanel} data-reception-panel>
   <button type="button" className={"button-secondary "+styles.rxX} onClick={()=>choose(null)}><X aria-hidden="true"/><span>{t.close}</span></button>
   {panel(picked)}</aside>}
 </div>;
}
