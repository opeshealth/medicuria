"use client";
/**
 * The drawing's own building blocks (1-cashier-billing-finance.html, <CSH> section), in React with the drawing's markup and class order,
 * so the drawing's own sheet (styles/drawn/1-cashier-billing-finance.css, loaded by Dw1) applies as drawn: head, kpis, list (search, chips with counts, sortable columns, pages, side panel),
 * the one form engine every workflow uses (fields, required check, Cancel / Save), note, kv, line, badge, who, tabs and the charts.
 * Data and every command come from the pages; nothing here invents a figure.
 */
import {DonutChart} from "../../ui/DonutChart";
import {pillOfState} from "../../../lib/status-colours";
import {SavedNotice,useSavedNotice} from "../../ui/SavedNotice";
import {DateInput} from "../../ui/DateInput";
import {LiveBox} from "../../shared-pickers/LiveBox";
import {useEffect,useMemo,useRef,useState} from "react";
import {flushSync} from "react-dom";
import type {CSSProperties,ReactNode} from "react";
import {ArrowDown,ArrowUp,ArrowUpDown,ChevronLeft,ChevronRight,Inbox,Info,LayoutList,Meh,Printer,Search,X} from "lucide-react";
import {printDocument} from "../../print/PrintPreview";
import {sectionsOf} from "../../print/print-page";
import {PrintListLink} from "../../print-lists/PrintListLink";
import {Dw1} from "../../drawn/Dw1";
import "./cx-overrides.css";
import {useW} from "./words";
import {READS} from "./refusal-words";
import {useBilling} from "../ui";
import {unreadAmount} from "../../../lib/billing-and-cashier/amount";
import {AMOUNT_WORDS} from "../../../lib/typed-amount";
import {useFacilityProfile} from "../../../lib/facility-profile";

export const cx=(...names:(string|false|null|undefined)[])=>names.filter(Boolean).join(" ");

/** A drawn button: button-primary for the main step ("p"), button-secondary otherwise. A disabled one says why to screen readers. */
export function Btn({label,icon,kind,onClick,disabled,reason,pressed,cls,type="button"}:{label:string;icon?:ReactNode;kind?:"p"|"";onClick?:()=>void;disabled?:boolean;reason?:string;pressed?:boolean;cls?:string;type?:"button"|"submit"}){
 const id=useRef("cxr"+Math.random().toString(36).slice(2,9)).current;
 return <button type={type} className={(kind==="p"?"button-primary":"button-secondary")+(cls?" "+cls:"")} onClick={onClick} disabled={disabled} aria-pressed={pressed} aria-describedby={disabled&&reason?id:undefined} title={disabled&&reason?reason:undefined}>
  {icon}<span>{label}</span>{disabled&&reason&&<span id={id} className="sr">{reason}</span>}</button>;
}

/** A page shell. On a home ("My work") page the hospital seal sits behind the screen and the cards are flat glass,
 *  as drawn 17 Dec 2026 (SHARED-STYLE .mc-glass): the seal is the facility setting, never on inner pages or print.
 *  Without an uploaded seal the home is plain, exactly as before. */
export function Page({children,home}:{children:ReactNode;home?:boolean}){
 const fp=useFacilityProfile();
 const seal=home&&fp.values.sealBase64&&fp.values.sealMediaType?`url(data:${fp.values.sealMediaType};base64,${fp.values.sealBase64})`:null;
 return <Dw1>{home?<div className={cx("cx-homepage",seal&&"mc-glass")} style={seal?{"--hospital-seal":seal} as CSSProperties:undefined}>{children}</div>:children}</Dw1>;
}

export function Head({icon,title,sub,children}:{icon:ReactNode;title:string;sub:ReactNode;children?:ReactNode}){
 return <div className="cx-head"><div className="cx-title"><span className="cx-mark" aria-hidden="true">{icon}</span><div><h1>{title}</h1><p>{sub}</p></div></div><div className="cx-acts">{children}</div></div>;
}

export type Kpi={t:string;v:ReactNode;icon:ReactNode;tone?:"ok"|"warn"|"urg";sub?:string;go?:()=>void};
export function Kpis({items}:{items:Kpi[]}){
 return <div className="cx-kpis">{items.map(k=>k.go
  ?<button type="button" key={k.t} className={cx("cx-kpi",k.tone)} onClick={k.go}><span aria-hidden="true">{k.icon}</span><div><small>{k.t}</small><b>{k.v}</b>{k.sub!==undefined&&<small>{k.sub}</small>}</div></button>
  :<div key={k.t} className={cx("cx-kpi",k.tone)}><span aria-hidden="true">{k.icon}</span><div><small>{k.t}</small><b>{k.v}</b>{k.sub!==undefined&&<small>{k.sub}</small>}</div></div>)}</div>;
}

export function Note({tone,icon,children}:{tone?:"warn"|"urg"|"ok";icon?:ReactNode;children:ReactNode}){
 return <div className={cx("cx-note",tone)} role={tone==="urg"?"alert":undefined}>{icon??<Info aria-hidden="true"/>}<span>{children}</span></div>;
}
export function KV({rows}:{rows:[string,ReactNode][]}){return <dl className="cx-kv">{rows.map(([a,b])=><FragmentKV key={a} a={a} b={b}/>)}</dl>;}
function FragmentKV({a,b}:{a:string;b:ReactNode}){return <><dt>{a}</dt><dd>{b}</dd></>;}
export function Line({a,b,t}:{a:ReactNode;b:ReactNode;t?:boolean}){return <div className={cx("cx-line",t&&"t")}><span>{a}</span><b>{b}</b></div>;}
export function Amount({label,children}:{label:string;children:ReactNode}){return <div className="cx-amount"><small>{label}</small><b>{children}</b></div>;}
export function Card({title,children,narrow,cls,label}:{title?:ReactNode;children:ReactNode;narrow?:boolean;cls?:string;label?:string}){
 return <section className={cx("cx-card",narrow&&"narrow",cls)} aria-label={label}>{title!==undefined&&<h2>{title}</h2>}{children}</section>;
}
export function Row({children,end,between}:{children:ReactNode;end?:boolean;between?:boolean}){return <div className={cx("cx-row",end&&"end",between&&"between")}>{children}</div>;}
export function Empty({icon,title,sub}:{icon?:ReactNode;title:string;sub?:string}){return <div className="cx-empty">{icon??<Inbox aria-hidden="true"/>}<b>{title}</b>{sub&&<span>{sub}</span>}</div>;}

/** Drawn state words and tones. The colour comes from the canonical status word — mapped from the service's stored
 *  code by the pages (stateWord) — under COLOURS.md (17 Dec 2026), never from the displayed (translated) text:
 *  solid red = act now (emergency), outlined red = urgent, amber = waiting, green = done or normal,
 *  blue = under way, grey = not live (draft, cancelled, closed). An unlisted word keeps amber. */
const OK=["Paid","Settled","Approved","Issued","Posted","Active","Eligible","Refunded","Accepted","Resolved","Yes"];
const CRIT=["Emergency","Critical"];
const URG=["Disputed","Rejected","Refused","Denied","Not eligible"];
const OFF=["Draft","Cancelled","Closed","Ended","Retired","Reversed","Expired","Not checked","Voided"];
const INFO=["Counted","Captured","Open","Submitted","Sent"];
/** Stored status codes of the insurance service (its labels are plain sentences, so the tone comes from the code itself, by the one list of lib/status-colours.ts). */
export function Badge({s,code}:{s:string;code?:unknown}){const w=useW();
 const tone=(code!=null?pillOfState(String(code)):undefined)??(CRIT.includes(s)?"crit":URG.includes(s)?"urg":OK.includes(s)?"ok":OFF.includes(s)?"off":INFO.includes(s)?"info":"warn");
 return <span className={cx("pill",tone)}>{w(s)}</span>;}

export function initials(n:string){return n.split(/\s+/).filter(Boolean).map(x=>x[0]).slice(0,2).join("").toUpperCase();}
export function Who({n,sub,sq,icon}:{n:string;sub?:ReactNode;sq?:boolean;icon?:ReactNode}){
 return <div className="cx-who"><span className={cx("cx-av",sq&&"sq")} aria-hidden="true">{icon??initials(n)}</span><span><b>{n}</b>{sub!==undefined&&<small>{sub}</small>}</span></div>;
}

export function Tabs<T extends string>({items,value,onChange,label}:{items:{key:T;label:string}[];value:T;onChange:(k:T)=>void;label:string}){
 const ref=useRef<HTMLDivElement>(null);
 const key=(e:React.KeyboardEvent,i:number)=>{if(e.key!=="ArrowRight"&&e.key!=="ArrowLeft")return;e.preventDefault();const n=(i+(e.key==="ArrowRight"?1:-1)+items.length)%items.length;onChange(items[n].key);ref.current?.querySelectorAll("button")[n]?.focus();};
 return <div className="cx-tabs" role="tablist" aria-label={label} ref={ref}>{items.map((t,i)=><button key={t.key} type="button" role="tab" aria-selected={value===t.key} tabIndex={value===t.key?0:-1} onKeyDown={e=>key(e,i)} onClick={()=>onChange(t.key)}>{t.label}</button>)}</div>;
}

/* ---------------- the one form engine ---------------- */
export type Field={k:string;label:string;type:"text"|"money"|"select"|"area"|"date"|"datetime"|"check"|"file"|"password"|"find";options?:{v:string;l:string}[];def?:string;optional?:boolean;wide?:boolean;disabled?:string;onFile?:(f:File)=>void;
 /** Type "select": why the list is empty, and who fills it. Shown under a list without a choice, so nobody meets a "Choose" that cannot be answered. */
 none?:string;
 /** Type "text" that searches while it is typed (the patient search): the entries found show under the box and the one chosen is written in the list field `k` beside it. */
 pick?:{k:string;options:{v:string;l:string}[];busy?:boolean};
 /** Type "find": a list too long for one drop-down. The words typed are searched on the service; null = it did not answer. */
 find?:(q:string)=>Promise<{options:{v:string;l:string}[];total:number}|null>};
export type FormDef={title:string;info?:ReactNode;ok:string;icon?:ReactNode;fields:Field[];live?:(v:Record<string,string>)=>ReactNode;
 /** "" = done (the form closes and "Saved" shows), "keep" = stay open, any other text = the reason it was refused (shown, form stays). */
 run:(v:Record<string,string>)=>Promise<string>|string;/** `all` may be changed: a field that follows another one; `was` holds the values before this change. */
 onChange?:(k:string,v:string,all:Record<string,string>,was:Record<string,string>)=>void;disabled?:string};
/** "find": what is typed is searched on the service, and the matches are chosen from the list under it. When there are more matches than are shown, it says so. */
function FindField({f,id,value,onChange,disabled,why,describedBy}:{f:Field;id:string;value:string;onChange:(v:string)=>void;disabled:boolean;why:ReactNode;describedBy?:string}){
 const w=useW();const [q,setQ]=useState("");const [s,setS]=useState<{state:"busy"|"done"|"failed";options:{v:string;l:string}[];total:number}>({state:"busy",options:[],total:0});
 const find=useRef(f.find);find.current=f.find;const chosen=useRef<{v:string;l:string}|null>(null);
 useEffect(()=>{if(disabled)return;let live=true;setS(o=>({...o,state:"busy"}));
  const t=setTimeout(()=>void Promise.resolve(find.current?.(q.trim())??null).catch(()=>null).then(r=>{if(live)setS(r?{state:"done",...r}:{state:"failed",options:[],total:0});}),q?250:0);
  return()=>{live=false;clearTimeout(t);};},[q,disabled]);
 // The item already chosen stays in the list while other words are typed.
 const options=chosen.current&&chosen.current.v===value&&!s.options.some(o=>o.v===value)?[chosen.current,...s.options]:s.options;
 const said=s.state==="failed"?w("The search is not answering"):s.state==="busy"?w("Searching…"):!s.options.length?w("Nothing matches"):s.total>s.options.length?s.options.length+" "+w("of")+" "+s.total+". "+w("Type more words to see the others."):"";
 return <div className="w cx-find"><label>{f.label}<input id={id+"-q"} className="in" type="search" autoComplete="off" maxLength={80} value={q} disabled={disabled} placeholder={w("Search by code or name")} aria-describedby={describedBy} onChange={e=>setQ(e.target.value)}/></label>
  <select id={id} className="in" aria-label={f.label} aria-describedby={id+"-said"} value={value} disabled={disabled} onChange={e=>{chosen.current=options.find(o=>o.v===e.target.value)??null;onChange(e.target.value);}}><option value="">{w("Choose")}</option>{options.map(o=><option key={o.v} value={o.v}>{o.l}</option>)}</select>
  <small id={id+"-said"} role="status">{said}</small>{why}</div>;
}
export function Form({d,onCancel,onDone}:{d:FormDef;onCancel:()=>void;onDone:(msg:string)=>void}){
 const w=useW();const {digits,lang}=useBilling();
 const init=()=>Object.fromEntries(d.fields.map(f=>[f.k,f.def??""]));
 const [v,setV]=useState<Record<string,string>>(init);
 const [busy,setBusy]=useState(false);const [err,setErr]=useState("");
 // A default that arrives later (a list read from the service) fills an untouched field; a field that still holds the earlier default follows the
 // new one, so a second item chosen never keeps the first one's price.
 const filled=useRef<Record<string,string>>({});
 const defs=d.fields.map(f=>f.k+"="+(f.def??"")).join("|");
 useEffect(()=>{const was=filled.current;filled.current=Object.fromEntries(d.fields.filter(f=>f.def!==undefined).map(f=>[f.k,f.def!]));
  setV(o=>{const n={...o};for(const f of d.fields){const same=was[f.k]!==undefined&&o[f.k]===was[f.k];if(f.def!==undefined?(o[f.k]===""||o[f.k]===undefined||same):same)n[f.k]=f.def??"";}return n;});},[defs]); // eslint-disable-line react-hooks/exhaustive-deps
 const set=(k:string,x:string)=>{setErr("");setV(o=>{const n={...o,[k]:x};d.onChange?.(k,x,n,o);return n;});};
 const empty=(f:Field)=>f.type==="select"&&!!f.none&&!f.options?.length;
 const required=()=>{for(const f of d.fields){if(f.optional||f.disabled)continue;const x=v[f.k]??"";if(f.type==="check"){if(x!=="1")return w("Tick:")+" "+f.label;}else if(!x)return w("Fill in:")+" "+f.label+(empty(f)?". "+f.none:"");else if(f.type==="money"&&!/^[\d\s.,]+$/.test(x))return f.label+" "+w("must be a number");}return "";};/* money fields: only digits, spaces, dots and commas, as drawn */
 /** A filled amount that cannot be read says how to write it, on every form: "Fill in: Amount" told nobody what was wrong with "25.000". */
 const amountSaid=(refused?:string)=>{const fill=w("Fill in:")+" ",label=unreadAmount(d.fields,v,digits,refused?.startsWith(fill)?refused.slice(fill.length):undefined);return label===null?"":label+": "+AMOUNT_WORDS[lang==="fr"?"fr":"en"];};
 const submit=async(e:React.FormEvent)=>{e.preventDefault();if(busy)return;const miss=required()||amountSaid();if(miss){setErr(miss);return;}setBusy(true);
  try{const r=await d.run(v);if(r==="keep"){setBusy(false);return;}if(r){setErr(amountSaid(r)||r);setBusy(false);return;}setBusy(false);onDone(w("Saved"));}catch{setBusy(false);setErr(w("The billing service is not answering"));}};
 const id=(k:string)=>"f_"+k;
 return <form className="cx-form" onSubmit={submit} noValidate>
  <h3>{d.title}</h3>{d.info&&<Note>{d.info}</Note>}
  <div className="cx-fields">{d.fields.map(f=>{
   const dis=!!f.disabled||!!d.disabled;const reason=f.disabled||d.disabled;
   const desc=dis&&reason?id(f.k)+"-why":undefined;
   const why=desc?<span id={desc} className="sr">{reason}</span>:null;
   if(f.type==="find")return <FindField key={f.k} f={f} id={id(f.k)} value={v[f.k]??""} onChange={x=>set(f.k,x)} disabled={dis} why={why} describedBy={desc}/>;
   if(f.type==="text"&&f.pick){const found=f.pick;return <label key={f.k} className={f.wide?"w":undefined}>{f.label}<LiveBox id={id(f.k)} className="in" label={f.label} listLabel={w("Patients")} value={v[f.k]??""} disabled={dis} describedBy={desc}
    busy={found.busy} chosen={v[found.k]??""} options={found.options} onType={x=>set(f.k,x)} onAsk={()=>set(f.k,v[f.k]??"")} onPick={x=>set(found.k,x)}/>{why}</label>;}
   if(f.type==="select")return <label key={f.k} className={f.wide?"w":undefined}>{f.label}<select id={id(f.k)} className="in" value={v[f.k]??""} disabled={dis} aria-describedby={desc??(empty(f)?id(f.k)+"-none":undefined)} onChange={e=>set(f.k,e.target.value)}><option value="">{w("Choose")}</option>{(f.options??[]).map(o=><option key={o.v} value={o.v}>{o.l}</option>)}</select>{empty(f)&&<small id={id(f.k)+"-none"}>{f.none}</small>}{why}</label>;
   if(f.type==="check")return <label key={f.k} className={cx("c","w")}><input id={id(f.k)} type="checkbox" checked={v[f.k]==="1"} disabled={dis} aria-describedby={desc} onChange={e=>set(f.k,e.target.checked?"1":"")}/>{f.label}{why}</label>;
   if(f.type==="file")return <label key={f.k}>{f.label}<input id={id(f.k)} className="in" type="file" disabled={dis} aria-describedby={desc} onChange={e=>{const x=e.target.files?.[0];set(f.k,x?.name??"");if(x)f.onFile?.(x);}}/>{why}</label>;
   if(f.type==="area")return <label key={f.k} className="w">{f.label}<textarea id={id(f.k)} className="in" value={v[f.k]??""} disabled={dis} aria-describedby={desc} maxLength={240} onChange={e=>set(f.k,e.target.value)}/>{why}</label>;
   return <label key={f.k} className={f.wide?"w":undefined}>{f.label}<DateInput id={id(f.k)} className="in" autoComplete="off" disabled={dis} aria-describedby={desc}
    type={f.type==="date"?"date":f.type==="datetime"?"datetime-local":f.type==="password"?"password":"text"} inputMode={f.type==="money"?"decimal":undefined}
    value={v[f.k]??""} onChange={e=>set(f.k,e.target.value)}/>{why}</label>;})}</div>
  {d.live?.(v)}
  {err&&<Note tone="urg">{err}</Note>}
  <div className={cx("cx-row","end")}><Btn label={w("Cancel")} icon={<X aria-hidden="true"/>} onClick={onCancel}/><Btn type="submit" kind="p" label={busy?w("Working…"):d.ok} icon={d.icon} disabled={busy||!!d.disabled} reason={d.disabled}/></div>
 </form>;
}

/** The drawn row of action buttons; the chosen one opens its form below (same engine for every workflow). The main action never closes
 * by a second press: it may already be open because the row was chosen. Cancel closes it. */
export type Act={id:string;label:string;icon:ReactNode;kind?:"p";form?:FormDef;onClick?:()=>void;disabled?:string};
export function Actions({items,open,setOpen,onDone}:{items:(Act|false|null|undefined)[];open:string|null;setOpen:(id:string|null)=>void;onDone:(msg:string)=>void}){
 const list=items.filter(Boolean) as Act[];const cur=list.find(a=>a.id===open&&a.form);
 if(!list.length)return null;
 return <><div className="cx-row">{list.map(a=><Btn key={a.id} label={a.label} icon={a.icon} kind={open===a.id||a.kind==="p"?"p":""} pressed={a.form?open===a.id:undefined}
  disabled={!!a.disabled} reason={a.disabled} onClick={()=>{if(a.onClick)a.onClick();else setOpen(open===a.id&&a.kind!=="p"?null:a.id);}}/>)}</div>
  {cur?.form&&<Form key={cur.id} d={cur.form} onCancel={()=>setOpen(null)} onDone={m=>{setOpen(null);onDone(m);}}/>}</>;
}

/** The toast the drawing shows after each step: show() for "Saved", fail() for a refusal, which stays until it is closed. */
export function useToast(){
 const notice=useSavedNotice();
 return {show:notice.say,fail:notice.fail,node:<SavedNotice notice={notice} className="toast"/>};
}

/* ---------------- the drawn list ---------------- */
/** `act`: the column of the row's button (the last one): as wide as its button, and without a label on a phone card. */
export type Col<T>={t:string;f:(r:T)=>ReactNode;sort?:(r:T)=>string|number;num?:boolean;act?:boolean};
/** A list the service searches, filters, sorts and pages: the rows given are the page to show, and the counts are the service's. */
export type ServerList={q:string;onQ:(q:string)=>void;chip:string;onChip:(k:string)=>void;counts?:Record<string,number>;sort:number;onSort:(n:number)=>void;
 page:number;onPage:(n:number)=>void;total:number;all?:number;hasNext:boolean;busy:boolean};
export function Pager({page,pages,hasNext,busy,onPage}:{page:number;pages:string|number;hasNext:boolean;busy?:boolean;onPage:(n:number)=>void}){const w=useW();
 return <div className="cx-pages"><Btn label={w("Previous")} icon={<ChevronLeft aria-hidden="true"/>} disabled={page===0||!!busy} reason={w("This is the first page")} onClick={()=>onPage(page-1)}/><span>{w("Page")} {page+1} {w("of")} {pages}</span><Btn label={w("Next")} icon={<ChevronRight aria-hidden="true"/>} disabled={!hasNext||!!busy} reason={w("This is the last page")} onClick={()=>onPage(page+1)}/></div>;
}
/**
 * A whole list on the clean list paper, from a table React drew out of sight with every row (the list on the screen shows twelve). Initials and icons are
 * left out, and so is a column that only holds buttons.
 */
function printTable(table:HTMLTableElement,title:string,lang:"en"|"fr",filters:string[],warnings:string[]){
 const copy=table.cloneNode(true) as HTMLTableElement;
 copy.querySelectorAll("[aria-hidden=true],.cx-av").forEach(x=>x.remove());
 // A state shown in red on the screen stays red on paper.
 copy.querySelectorAll(".pill.crit,.pill.urg").forEach(x=>x.setAttribute("data-alert",""));
 const body=[...copy.tBodies[0].rows],heads=copy.tHead!.rows[0].cells;
 for(let i=heads.length-1;i>=0;i--){
  const cells=body.map(r=>r.cells[i]);
  if(!cells.some(c=>c.querySelector("button,a")))continue;
  const bare=cells.every(c=>{const x=c.cloneNode(true) as HTMLElement;x.querySelectorAll("button,a.b,a[class^=button-]").forEach(b=>b.remove());return !x.textContent?.trim();});
  if(bare){heads[i].remove();cells.forEach(c=>c.remove());}
 }
 const whole=document.createElement("div");whole.append(copy);
 printDocument({kind:"list",title,filters,warnings,sections:sectionsOf(whole),record:{kind:"REGISTER_PRINT",title}},lang);
}
export function List<T>({printId,rows,total,cols,rowKey,search,chips,chipOf,chipIcons,panel,sel,onSel,empty,per=12,more,label,rowUrgent,server,loading,seek,startChip}:{
 rows:T[];total?:number;cols:Col<T>[];rowKey:(r:T)=>string;search:(r:T)=>string;chips?:{key:string;label:string}[];chipOf?:(r:T)=>string[];chipIcons?:Record<string,ReactNode>;
 panel?:(r:T)=>ReactNode;sel?:string|null;onSel?:(k:string|null)=>void;empty?:string;per?:number;
 /** The words typed are also searched on the service (useSeek): what it found for them is shown even when it is on a page not read yet. */
 seek?:{onQ:(q:string)=>void;q:string;hit:(r:T)=>boolean;busy:boolean;failed:boolean;more?:{has:boolean;load:()=>void;busy?:boolean}};
 /** The first read is still running: the list says so instead of saying it is empty. */
 loading?:boolean;
 /** The filter the list opens with, when a link of another page asked for it ("Disputes: 1" opens the disputed invoices). */
 startChip?:string;
 /** Rows that must be seen before anything routine (stored urgency, e.g. an emergency patient): a thin, even red edge, no side strip. */
 rowUrgent?:(r:T)=>boolean;
 /** Server paging: rows already read are shown 12 a page; "Next" on the last page reads the next server page, so every record stays reachable. */
 more?:{has:boolean;load:()=>void;all?:()=>void;busy?:boolean;failed?:boolean};label:string;server?:ServerList;
 /** The printable list with the same rows, for a list the service pages: what stands here is one page of it only. */
 printId?:string}){
 const w=useW();const {lang}=useBilling();const [printing,setPrinting]=useState(false);const paper=useRef<HTMLTableElement>(null);
 const [ownQ,setOwnQ]=useState("");const [ownChip,setOwnChip]=useState("All");const [ownSort,setOwnSort]=useState(0);const [page,setPage]=useState(0);
 useEffect(()=>{if(startChip)setOwnChip(startChip);},[startChip]);
 const q=server?server.q:ownQ,chip=server?server.chip:ownChip,sort=server?server.sort:ownSort;
 const setQ=server?server.onQ:(v:string)=>{setOwnQ(v);seek?.onQ(v);},setChip=server?server.onChip:setOwnChip,setSort=server?server.onSort:setOwnSort;
 const searched=useMemo(()=>rows.filter(r=>server||!q||!!seek&&seek.q===q.trim()&&seek.hit(r)||search(r).toLowerCase().includes(q.toLowerCase())),[rows,q,search,server,seek]);
 // A list the service does not search: typing reads the older rows too, so that a search never answers from the first page alone.
 const readAll=!server&&!seek&&q.trim().length>1&&more?.has?more.all:undefined,wants=!!readAll;
 useEffect(()=>{if(wants)readAll?.();},[wants]); // eslint-disable-line react-hooks/exhaustive-deps
 if(seek&&q.trim().length>1)more=seek.q===q.trim()?seek.more:undefined;
 const counted=useMemo(()=>chips&&!server?Object.fromEntries([["All",searched.length],...chips.map(ch=>[ch.key,searched.filter(r=>(chipOf?.(r)??[]).includes(ch.key)).length])]):{},[chips,chipOf,searched,server]);const counts=server?.counts??counted;
 let shown=!server&&chips&&chip!=="All"?searched.filter(r=>(chipOf?.(r)??[]).includes(chip)):searched;
 if(sort&&!server){const k=Math.abs(sort)-1,d=Math.sign(sort),g=cols[k].sort!;shown=[...shown].sort((a,b)=>{const x=g(a),z=g(b);return(x>z?1:x<z?-1:0)*d;});}
 const pages=Math.max(1,Math.ceil(shown.length/per));const pg=Math.min(page,pages-1);const part=server?rows:shown.slice(pg*per,pg*per+per);
 const selected=sel?rows.find(r=>rowKey(r)===sel):undefined;const all=total??rows.length;
 const canNext=pg<pages-1||!!more?.has;
 const next=()=>{if(pg<pages-1)setPage(pg+1);else if(more?.has){more.load();setPage(pg+1);}};
 const cut=!server&&(!!more?.has||all>rows.length);
 const print=()=>{
  // Drawn at once, read, and taken away: the cells keep the names and words this page already has.
  flushSync(()=>setPrinting(true));
  const n=shown.length,says=lang==="fr"?`Cette liste n’est pas complète : ${n} lignes imprimées. Les plus anciennes n’ont pas encore été lues.`:`This list is not complete: ${n} rows printed. The older ones have not been read yet.`;
  if(paper.current)printTable(paper.current,label,lang==="fr"?"fr":"en",[chip!=="All"?chips?.find(x=>x.key===chip)?.label??"":"",q.trim()].filter(Boolean),cut?[says]:[]);
  setPrinting(false);
 };
 // Where the panel stands under the list (a phone, a small tablet), the page goes to it: a tap otherwise only coloured the row.
 const side=useRef<HTMLElement>(null),pressed=useRef(false);
 const choose=(k:string)=>{pressed.current=true;onSel?.(k);if(k===sel)toPanel();};
 const toPanel=()=>{pressed.current=false;if(window.matchMedia("(max-width:1100px)").matches)side.current?.scrollIntoView({block:"start"});};
 useEffect(()=>{if(sel&&pressed.current&&side.current)toPanel();},[sel]);
 return <div className={cx("cx-split",selected&&panel&&"two")}><div className={cx("cx-card","cx-list")}>
  <div className="cx-bar"><label className="cx-search"><Search aria-hidden="true" size={16}/><input value={q} onChange={e=>{setQ(e.target.value);setPage(0);}} placeholder={w("Search")} aria-label={w("Search this list")} autoComplete="off"/></label><span className="cx-count" aria-live="polite">{server?server.total:shown.length} {w("of")} {server?server.all??server.total:all}</span>
   {printId?<PrintListLink list={printId}/>:!server&&<button type="button" className="button-secondary" aria-haspopup="dialog" disabled={!shown.length} onClick={print}><Printer aria-hidden="true"/><span>{w("Print list")}</span></button>}</div>
  {printing&&<div style={{display:"none"}}><table ref={paper}><thead><tr>{cols.filter(c=>!c.act).map(c=><th key={c.t} data-num={c.num?"":undefined}>{c.t}</th>)}</tr></thead>
   <tbody>{shown.map(r=><tr key={rowKey(r)}>{cols.filter(c=>!c.act).map(c=><td key={c.t}>{c.f(r)}</td>)}</tr>)}</tbody></table></div>}
  {wants&&!more?.busy&&<Note tone="warn">{w("The oldest records are not searched. Choose a period, or press Next on the last page to read more.")}</Note>}
  {seek?.failed&&q&&<Note tone="warn">{w("The search did not reach the older records. Only the list below is searched.")}</Note>}
  {chips&&<div className="cx-chips" role="group" aria-label={label}>{[{key:"All",label:w("All")},...chips].map(ch=><button key={ch.key} type="button" aria-pressed={chip===ch.key} onClick={()=>{setChip(ch.key);setPage(0);}}>{chipIcons?.[ch.key]??(chipIcons&&ch.key==="All"?<LayoutList aria-hidden="true"/>:null)}{ch.label}<em>{counts[ch.key]??0}</em></button>)}</div>}
  {part.length?<table className="list-rows cx-tb"><caption className="sr">{label}</caption><thead><tr>{cols.map((col,k)=><th key={col.t} scope="col" className={col.num?"n":undefined} aria-sort={sort===k+1?"ascending":sort===-(k+1)?"descending":undefined}>{col.sort?<button type="button" onClick={()=>setSort(sort===k+1?-(k+1):k+1)}>{col.t}{sort===k+1?<ArrowUp aria-hidden="true"/>:sort===-(k+1)?<ArrowDown aria-hidden="true"/>:<ArrowUpDown aria-hidden="true"/>}</button>:col.t}</th>)}</tr></thead>
   <tbody>{part.map(r=>{const k=rowKey(r);return <tr key={k} className={cx(k===sel&&"on",rowUrgent?.(r)&&"rurg")||undefined} {...(panel?{"data-row":k,tabIndex:0,"aria-selected":k===sel,onClick:()=>choose(k),onKeyDown:(e:React.KeyboardEvent)=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();choose(k);}}}:{})}>
    {cols.map(col=>col.act?<td key={col.t} data-action="">{col.f(r)}</td>:<td key={col.t} className={col.num?"n":undefined} data-l={col.t} data-label={col.t}>{col.f(r)}</td>)}</tr>;})}</tbody></table>
   :server?.busy||(q&&seek?.busy)||(wants&&more?.busy)||(loading&&!rows.length)?<Empty icon={<Search aria-hidden="true"/>} title={loading?w("Loading…"):w("Searching…")}/>
   :q||chip!=="All"?<Empty icon={<Meh aria-hidden="true"/>} title={rows.length||server?w("Nothing matches"):empty||w("Nothing matches")} sub={w("Change the search or the filter.")}/>
   /* A list that was not read is never called empty. */
   :more?.failed&&!rows.length?<Empty icon={<Meh aria-hidden="true"/>} title={w(READS.notRead[0])}/>
   /* Nobody searched or filtered: the list is simply empty, so it does not ask for another search. */
   :<Empty icon={<Meh aria-hidden="true"/>} title={empty||w("Nothing here")}/>}
  {server&&(server.hasNext||server.page>0)&&<Pager page={server.page} pages={Math.max(1,Math.ceil(server.total/per))} hasNext={server.hasNext} busy={server.busy} onPage={server.onPage}/>}
  {!server&&(pages>1||more?.has)&&<div className="cx-pages"><Btn label={w("Previous")} icon={<ChevronLeft aria-hidden="true"/>} disabled={pg===0} reason={w("This is the first page")} onClick={()=>setPage(pg-1)}/><span>{w("Page")} {pg+1} {w("of")} {more?.has?pages+"+":pages}</span><Btn label={w("Next")} icon={<ChevronRight aria-hidden="true"/>} disabled={!canNext||!!more?.busy} reason={w("This is the last page")} onClick={next}/></div>}
 </div>
 {selected&&panel&&<aside ref={side} className={cx("cx-card","cx-panel")} style={{scrollMarginTop:80}} aria-label={label}><span className="cx-x"><Btn label={w("Close")} icon={<X aria-hidden="true"/>} onClick={()=>onSel?.(null)}/></span>{panel(selected)}</aside>}
 </div>;
}

/* ---------------- charts (drawn: columns, donut, horizontal bars) ---------------- */
export const PALETTE=["var(--navy)","var(--chart-blue)","var(--chart-green)","var(--chart-ochre)","var(--chart-violet)","var(--danger)","var(--chart-teal-deep)","var(--chart-brown)","var(--control-border)"];
export function Chart({title,sub,children,wide}:{title:string;sub:string;children:ReactNode;wide?:boolean}){return <section className={cx("cx-card",wide&&"wide")}><h2>{title}</h2><small>{sub}</small>{children}</section>;}
export function Grid2({children,insight}:{children:ReactNode;insight?:boolean}){return <div className={cx("cx-grid2",insight&&"cx-insight")}>{children}</div>;}
export function HBars({rows,fmt,none}:{rows:[string,number][];fmt:(n:number)=>string;none:string}){
 if(!rows.length)return <p className="g" style={{color:"var(--muted)"}}>{none}</p>;
 const m=Math.max(1,...rows.map(r=>r[1]));
 return <>{rows.map(([n,v],k)=><div key={n} className="cx-bar2" role="img" aria-label={n+": "+fmt(v)}><span>{n}</span><i><b style={{width:Math.round(v/m*100)+"%",background:PALETTE[k%9]}}/></i><em>{fmt(v)}</em></div>)}</>;
}
export function Donut({rows,label,fmt,short,unit,none}:{rows:[string,number][];label:string;fmt:(n:number)=>string;short:(n:number)=>string;unit:string;none:string}){
 if(!rows.length)return <p style={{color:"var(--muted)"}}>{none}</p>;
 // The total in the middle is the total of every row, as before; the ring and the legend show the first nine.
 const t=rows.reduce((s,x)=>s+x[1],0)||1;
 return <DonutChart rows={rows.slice(0,9).map(([name,value])=>({name,value,text:fmt(value)}))} palette={PALETTE} label={label} centre={short(t)} unit={unit}/>;
}
export function Cols({rows,label,fmt,short,lastIsNow}:{rows:[string,number][];label:string;fmt:(n:number)=>string;short:(n:number)=>string;lastIsNow?:boolean}){
 const m=Math.max(1,...rows.map(r=>r[1]));
 return <div className="cx-cols" role="img" aria-label={label+": "+rows.map(r=>r[0]+" "+fmt(r[1])).join(", ")}>{rows.map(([n,v],k)=><div key={n} className={lastIsNow&&k===rows.length-1?"now":undefined}><em>{v?short(v):""}</em><i><b style={{height:Math.round(v/m*100)+"%"}}/></i><span>{n}</span></div>)}</div>;
}
