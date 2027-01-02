"use client";
/**
 * The drawn screens of drawings 18 and 21, built from the drawing's own markup and class names (.cx-head, .cx-card, .cx-chips, .cx-bar, table.list-rows,
 * .pill, .cx-kv, .tl, .hero, .cx-kpis, .su) inside the scoped sheet of components/drawn/Dw18.tsx and Dw21.tsx. Every row comes from a service through
 * a connection (connections-18.ts, connections-21.ts); a register or step with no service says "Not connected" and the reason. No sample value exists.
 */
import {useCapabilities} from "../../ui/ActionButton";
import {SavedNotice,useSavedNotice} from "../../ui/SavedNotice";
import Link from "next/link";
import {useCallback,useEffect,useMemo,useRef,useState,type ComponentType,type CSSProperties,type ReactNode} from "react";
import {CircleCheck,Clock,Eye,RotateCw,Search} from "lucide-react";
import {Dw18} from "../../drawn/Dw18";
import {Dw21} from "../../drawn/Dw21";
import {usePreview} from "../../drawn-support/DualPreview";
import {PrintListLink} from "../../print-lists/PrintListLink";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {showDate,showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {noticeRef,ownWords} from "../../../lib/app-shell/notice-words";
import {HOME_TEXT} from "../../app-shell/RoleDashboard";
import {FormDialog,type FormSpec} from "./FormDialog";
import {icon} from "./icons";
import {placeButtons} from "./buttons";
import {http,itemsOf,newKey,refusal,str} from "./http";
import {pick,wordsFor,type Words} from "./words";
import {lg} from "./text";
import {useLooksOnly,type ActsName} from "../../../lib/app-shell/viewer-access";
import type {ActCheck,ActDef,Both,Conn,Conns,DrawnSpec,FieldDef,GoTo,Lang,Part,Phase,Row,ScreenDef,SettingToggle,Tone} from "./types";
import {NEW,isQuick,pressDone,pressFor,pressHref} from "../../drawn-support/one-press";
import {fullAddress} from "../../../lib/patient-context/plain-address";
import {RegisterReport,rowInPeriod,useOfficePeriod} from "../../office-reports/OfficeReports";
import {OW} from "../../office-reports/words";
import css from "./register.module.css";

const DW:Record<18|21,ComponentType<{children:ReactNode;className?:string}>>={18:Dw18,21:Dw21};
/** Registers whose whole list is one of the printable lists; "Print list" beside it prints the rows shown. */
const WHOLE_LIST:Record<string,[string,string,string]>={assets:["equipment","Print all equipment","Imprimer tous les équipements"],patients:["diets","Print diets of all inpatients","Imprimer les régimes de tous les hospitalisés"]};
const cx=(...c:(string|false|null|undefined)[])=>c.filter(Boolean).join(" ");

export type WorkspaceProps={
 dw:18|21;spec:DrawnSpec;conns:Conns;
 /** A register id of the spec, or home, reports, notices, help, settings. */
 screen:string;recordId?:string|null;role?:string|null;
 /** ?do= of the address: the form to open on this record ("next", a step) or for a new one ("new"). */
 press?:string|null;
 /** ?for= of the address: the item (a patient, a meal) a new record is about. */
 about?:string|null;
 /** The signed-in person, greeted by name on My work. */
 user?:string|null;
 href:(screen:string,record?:string)=>string;
 settingsWhy:readonly [string,string];
 /** Settings toggles a service stores, by row key (optional). */
 toggles?:Record<string,SettingToggle>;
 /** The part whose rights a register's steps need: a person who only reads it is offered none. */
 looks?:(screen:string)=>ActsName|null;
};
type Read={phase:"loading"|"ready"|"noconn"|Phase;rows:Row[];cut?:"more"|"end";total?:number;mayCreate?:boolean;why?:Both};
const empty:Read={phase:"loading",rows:[]};

/* ---------- reading ---------- */
function useRead(conn:Conn|undefined){
 const [turn,setTurn]=useState(0),[more,setMore]=useState(1);
 const [read,setRead]=useState<Read>(empty),timed=useRef(false);
 useEffect(()=>{
  const quiet=timed.current;timed.current=false;
  if(!conn?.list){setRead({phase:"noconn",rows:[]});return;}
  const ac=new AbortController();
  if(!quiet)setRead(r=>({phase:"loading",rows:r.rows}));
  void conn.list({signal:ac.signal,more}).then(r=>{if(!ac.signal.aborted)setRead(old=>r.ok?{phase:"ready",rows:r.rows,cut:r.cut,total:r.total,mayCreate:r.mayCreate}:quiet&&old.phase==="ready"&&r.phase!=="denied"&&r.phase!=="login"?old:{phase:r.phase,rows:[],why:r.why});});
  return()=>ac.abort();
 },[conn,turn,more]);
 /** The timed read: the rows stay on screen while it runs and when it fails. */
 const again=()=>{timed.current=true;setTurn(n=>n+1);};
 return {read,reload:useCallback(()=>setTurn(n=>n+1),[]),again,readMore:()=>setMore(n=>n+1)};
}
function useMulti(ids:readonly string[],conns:Conns){
 const [data,setData]=useState<Record<string,Read>>({});
 const [turn,setTurn]=useState(0);
 const key=ids.join(",");
 useEffect(()=>{
  const ac=new AbortController();
  setData({});
  for(const id of key?key.split(","):[]){
   const c=conns[id];
   if(!c?.list){setData(d=>({...d,[id]:{phase:"noconn",rows:[]}}));continue;}
   void c.list({signal:ac.signal}).then(r=>{if(!ac.signal.aborted)setData(d=>({...d,[id]:r.ok?{phase:"ready",rows:r.rows,cut:r.cut,total:r.total}:{phase:r.phase,rows:[],why:r.why}}));});
  }
  return()=>ac.abort();
 },[key,conns,turn]);
 return {data,reload:useCallback(()=>setTurn(n=>n+1),[])};
}
const phaseWords=(p:Phase|"loading"|"ready"|"noconn",w:Words)=>p==="login"?w.login:p==="denied"?w.denied:p==="off"?w.off:w.unread;

/* ---------- small parts ---------- */
function Pill({spec,state,lang}:{spec:DrawnSpec;state:string;lang:Lang}){
 const d=spec.st[state]??[state,state,"rou" as Tone];
 return <span className={cx("pill",d[2],css[d[2]])}>{pick([d[0],d[1]],lang)}</span>;
}
const toneOf=(spec:DrawnSpec,state:string):Tone=>spec.st[state]?.[2]??"rou";
/** The second line under a name; a service may give it in both languages. */
const refOf=(r:Row,lang:Lang)=>lg(r.ref??r.id,lang);
const dmy=(v:string)=>/^\d{4}-\d{2}-\d{2}/.test(v)?v.slice(8,10)+"/"+v.slice(5,7)+"/"+v.slice(0,4):v;
function show(f:FieldDef,v:string|undefined,lang:Lang):string{
 if(!v)return "-";
 v=lg(v,lang);
 if(f.type==="date")return dmy(v);
 if(f.type==="select"){const o=f.opts.find(x=>x[0]===v);return o?pick(o,lang):v;}
 return v;
}
const actsFor=(scr:ScreenDef,row:Row,conn:Conn|undefined,role:string|null|undefined,can:(right:string|undefined)=>boolean|null)=>[...scr.acts,...(conn?.moreActs??[])].filter(a=>a.from.includes(row.stepsOf??row.state)&&!row.without?.includes(a.id)&&can(conn?.rights?.[a.id])!==false&&
 // A page opened without the job in its address offers every step, and the service decides.
 (!conn?.jobs||!role||(conn.jobs[a.id]??a.by).includes(role)));
function csv(name:string,rows:string[][]){
 const cell=(x:string)=>{let v=x.replace(/\s+/g," ").trim();if(/^[=+\-@]/.test(v))v="'"+v;return "\""+v.replace(/"/g,"\"\"")+"\"";};
 const blob=new Blob(["\ufeff"+rows.map(r=>r.map(cell).join(";")).join("\r\n")],{type:"text/csv;charset=utf-8"});
 const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name+".csv";document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function Head({title,sub,ic,acts}:{title:string;sub:string;ic:string;acts?:ReactNode}){
 const I=icon(ic);
 return <div className="cx-head"><div className="cx-title"><span className="cx-mark"><I aria-hidden="true"/></span><div><h1>{title}</h1><p>{sub}</p></div></div>{acts&&<div className="cx-acts">{acts}</div>}</div>;
}
function Card({title,extra,children}:{title:ReactNode;extra?:ReactNode;children:ReactNode}){
 return <div className="cx-card"><div className="ch"><h2>{title}</h2>{extra}</div>{children}</div>;
}
const Empty=({text}:{text:string})=><div className="cx-empty"><CircleCheck aria-hidden="true"/><b>{text}</b></div>;
function Btn({label,ic,kind="s",onClick,off,href}:{label:string;ic:string;kind?:"p"|"s";onClick?:()=>void;off?:string|null;href?:string}){
 const I=icon(ic),k=kind==="p"?"button-primary":"button-secondary";
 if(href&&!off)return <Link className={cx(k,"b",css.lnk)} href={href}><I aria-hidden="true"/><span>{label}</span></Link>;
 return <button type="button" className={cx(k,"b")} onClick={onClick} disabled={!!off} title={off??undefined}><I aria-hidden="true"/><span>{label}</span></button>;
}
function Bars({items}:{items:[string,number][]}){
 const m=Math.max(1,...items.map(x=>x[1]));
 return <div className="bars">{items.map(([k,v])=><div key={k}><span>{k}</span><i><em style={{width:100*v/m+"%"}}/></i><b>{v}</b></div>)}</div>;
}
function ReadNote({read,w,reason,retry,name}:{read:Read;w:Words;reason:string;retry:()=>void;name?:string}){
 if(read.phase==="ready")return null;
 if(read.phase==="loading")return <p className={css.state} role="status">{w.loading}</p>;
 if(read.phase==="noconn")return <div className="cx-note warn" role="status"><b>{w.notConnected}</b><span>{reason}</span></div>;
 // A list that is not this job's is a plain fact: no warning colour and nothing to try again.
 if(read.phase==="denied")return <p className={css.state} role="status">{name?name+": ":""}{w.denied}</p>;
 return <p className={cx(css.state,css.bad)} role="status">{name?name+": ":""}{read.why?pick(read.why,w===wordsFor("fr")?"fr":"en"):phaseWords(read.phase,w)} <button type="button" className="button-secondary b" onClick={retry}><RotateCw aria-hidden="true"/><span>{w.retry}</span></button></p>;
}

/** The further parts of a record's file: label and value, or a table that turns into cards on a phone. An empty part says so. */
function Parts({parts,lang,w,href,extra}:{parts:readonly Part[];lang:Lang;w:Words;href:(screen:string,record?:string)=>string;extra:(id:string)=>ReactNode}){
 return <>{parts.map(x=><Card key={x.id} title={pick(x.title,lang)} extra={extra(x.id)}>
  {x.note&&<p className={css.state} role="status">{pick(x.note,lang)}</p>}
  {x.rows&&<dl className="cx-kv">{x.rows.map(([k,v])=><div key={k[0]} style={{display:"contents"}}><dt>{pick(k,lang)}</dt><dd>{lg(v,lang)||w.notRecorded}</dd></div>)}</dl>}
  {x.table&&x.table.rows.length>0&&<div className="cx-tb"><table className="list-rows"><thead><tr>{x.table.columns.map(c=><th key={c[0]} scope="col">{pick(c,lang)}</th>)}{x.table.go&&<th scope="col"><span className="visually-hidden">{w.open}</span></th>}</tr></thead>
   <tbody>{x.table.rows.map((r,i)=>{const to=x.table?.go?.[i];return <tr key={i}>{r.map((v,j)=><td key={j} data-l={pick(x.table!.columns[j],lang)}><div>{lg(v,lang)||"-"}</div></td>)}
    {x.table?.go&&<td data-l={w.open}><div>{to&&<Btn ic="eye" label={w.open} href={href(to.screen,to.record)}/>}</div></td>}</tr>;})}</tbody></table></div>}
  {!x.rows&&!x.table?.rows.length&&x.none&&<p className={css.state} role="status">{pick(x.none,lang)}</p>}
 </Card>)}</>;
}
/** The most patients named on one register, asked for fifty at a time. */
const LIST_NAMES=2000;
/* ---------- one register: list and record ---------- */
function RegisterScreen(p:WorkspaceProps&{id:string;lang:Lang;w:Words}){
 const {spec,conns,id,lang,w,href}=p;
 const scr=spec.screens[id],conn=conns[id];
 const looks=useLooksOnly(p.looks?.(id));
 const {read,reload,again,readMore}=useRead(conn);
 const names=usePatientNames(read.rows.flatMap(r=>[r.patientRef,...Object.values(r.refs??{})]),LIST_NAMES);
 const formTurn=useRef(0);   // the form open now: an answer for one closed meanwhile is dropped
 const [tab,setTab]=useState("All"),[q,setQ]=useState(""),[sortName,setSortName]=useState(false),[form,setForm]=useState<FormSpec|null>(null);
 useAutoRefresh(again,!!conn?.list&&!form&&read.phase!=="loading"&&read.phase!=="denied");
 const notice=useSavedNotice();
 const keys=useRef(new Map<string,string>());
 const preview=usePreview(lang);
 const [history,setHistory]=useState<Row["log"]|null|undefined>(undefined);
 const [parts,setParts]=useState<readonly Part[]|null|undefined>(undefined);
 const selected=p.recordId?read.rows.find(r=>r.id===p.recordId)??null:null;
 // A line opened by its address may be further down the list: the next pages are read until it is found.
 const seek=!!p.recordId&&!selected&&read.phase==="ready"&&read.cut==="more";
 useEffect(()=>{if(seek)readMore();},[seek,read.rows.length]);// eslint-disable-line react-hooks/exhaustive-deps
 const total=read.total??read.rows.length;
 useEffect(()=>{
  setHistory(undefined);
  if(!selected)return;
  if(selected.log){setHistory(selected.log);return;}
  if(!conn?.history){setHistory(null);return;}
  const ac=new AbortController();
  void conn.history(selected,{signal:ac.signal}).then(h=>{if(!ac.signal.aborted)setHistory(h);});
  return()=>ac.abort();
 },[selected?.id,selected?.version,conn]);// eslint-disable-line react-hooks/exhaustive-deps
 // The rest of the file is read again after a step (the list is then a new one), without emptying the page meanwhile.
 useEffect(()=>{setParts(undefined);},[selected?.id,conn]);
 useEffect(()=>{
  if(!selected||!conn?.parts)return;
  const ac=new AbortController();
  void conn.parts(selected,{signal:ac.signal}).then(x=>{if(!ac.signal.aborted)setParts(x);},()=>{if(!ac.signal.aborted)setParts(null);});
  return()=>ac.abort();
 },[selected,conn]);
 const titleOf=(r:Row)=>r.patientRef?names(r.patientRef):lg(r.values[scr.f[0].k]||"",lang)||refOf(r,lang);
 const cols=scr.f.slice(0,3);
 const cell=(f:FieldDef,r:Row)=>r.refs?.[f.k]?names(r.refs[f.k]):show(f,r.values[f.k],lang);
 const text=(r:Row)=>(refOf(r,lang)+" "+titleOf(r)+" "+Object.values(r.refs??{}).map(names).join(" ")+" "+Object.values(r.values).map(v=>lg(v,lang)).join(" ")).toLowerCase();
 const order=Object.keys(spec.st);
 const kinds=[...new Set(read.rows.map(r=>r.state))].sort((a,b)=>order.indexOf(a)-order.indexOf(b));
 let rows=read.rows.filter(r=>(tab==="All"||r.state===tab)&&(!q||text(r).includes(q.toLowerCase())));
 if(sortName)rows=[...rows].sort((a,b)=>titleOf(a).localeCompare(titleOf(b)));
 const stateName=(s:string)=>pick([spec.st[s]?.[0]??s,spec.st[s]?.[1]??s],lang);
 const keyFor=(intent:string)=>{let k=keys.current.get(intent);if(!k){k=newKey();keys.current.set(intent,k);}return k;};
 const off=(step?:unknown)=>step?null:conn?.actWhy?pick(conn.actWhy,lang):pick(conn?.why??["",""],lang);

 /** A new record is offered only to a job whose right the service accepts. */
 const mayMake=read.mayCreate!==false&&(!conn?.createJobs||!p.role||conn.createJobs.includes(p.role));
 const openCreate=(about="")=>{
  if(!scr.create||!mayMake)return;
  const label=pick([scr.create.en,scr.create.fr],lang);
  const show=(fields:readonly FieldDef[])=>setForm({title:label,fields,initial:about?conn?.createFor?.(about):undefined,about:conn?.createAbout,submit:w.save,off:off(conn?.create),
   run:async v=>{const r=await conn!.create!(v,keyFor("create|"+id+"|"+JSON.stringify(v)));
    if(!r.ok)return refusal(r.error,lang,r.details);
    keys.current.clear();setForm(null);reload();notice.say(w.saved);return null;}});
  if(!conn?.create||!conn.createFields){show(scr.f);return;}
  void conn.createFields({}).then(f=>show(f??scr.f),()=>show(scr.f));
 };
 const asksReason=(a:ActDef)=>a.reason&&!conn?.noReason?.includes(a.id);
 const asksTick=(a:ActDef)=>a.confirm&&!(conn?.plain?.includes(a.id)&&!a.second);
 /** The step a row's own button takes: the first one that works. A step no service takes is never put forward when another one is. */
 const goTo:readonly GoTo[]=selected&&!looks?conn?.goTo?.(selected)??[]:[];
 const {can}=useCapabilities("operations",[...Object.values(conn?.rights??{}),...goTo.flatMap(g=>g.right??[])]);
 const goHref=(g:GoTo)=>g.href??(g.about?pressFor(href(g.screen),g.about):href(g.screen,g.record));
 const mainOf=(row:Row)=>{const l=actsFor(scr,row,conn,p.role,can).filter(a=>!a.aside),works=l.filter(a=>conn?.acts?.[a.id]);
  return works.find(a=>conn?.main?.includes(a.id))??works[0]??l[0];};
 /** Where a step that runs on another screen opens, with this record already chosen there. */
 const elsewhere=(a:ActDef,row:Row)=>conn?.acts?.[a.id]?undefined:conn?.openAt?.(row,a.id)??undefined;
 /** A step that asks nothing runs on its press; every other step opens its form. */
 const running=useRef(false),[busy,setBusy]=useState("");
 const take=async(a:ActDef,row:Row)=>{
  const step=conn?.acts?.[a.id];
  if(!step||!isQuick({id:a.id,reason:asksReason(a),confirm:asksTick(a),second:a.second},conn?.quick,!!conn?.actFields?.[a.id]?.length||!!conn?.actCheck?.[a.id])){openAct(a,row);return;}
  if(running.current)return;
  running.current=true;setBusy(row.id);
  try{
   const r=await step(row,{},keyFor("act|"+id+"|"+row.id+"|"+a.id+"|{}"));
   if(r.ok){keys.current.clear();reload();notice.say(pick([a.en,a.fr],lang)+": "+w.saved);}
   else{if(r.status===409)reload();const ask=conn?.askWhen?.[a.id];if(ask?.error===r.error)openAct(a,row,ask.check);else notice.fail(refusal(r.error,lang,r.details));}
  }finally{running.current=false;setBusy("");}
 };
 const openAct=(a:ActDef,row:Row,ask?:NonNullable<Conn["actCheck"]>[string])=>{
  const step=conn?.acts?.[a.id];
  const check=step&&(ask??conn?.actCheck?.[a.id]),fields=conn?.actFields?.[a.id]??[],mine=++formTurn.current;
  if(check){
   const told=(c:ActCheck)=>{if(mine===formTurn.current)setForm(f=>f&&{...f,notes:c.notes,fields:[...fields,...(c.fields??[])],stop:c.stop??null,warn:c.warn??null});};
   void check(row,lang,{}).then(told,()=>told({notes:[],stop:w.unread}));
  }
  setForm({title:pick([a.en,a.fr],lang),intro:titleOf(row),fields,stop:check?w.checking:null,reason:asksReason(a),confirm:asksTick(a),second:a.second,secondMaybe:conn?.secondBySetting?.includes(a.id),submit:pick([a.en,a.fr],lang),off:off(step),
   run:async v=>{const r=await step!(row,v,keyFor("act|"+id+"|"+row.id+"|"+a.id+"|"+JSON.stringify(v)));
    if(!r.ok){if(r.status===409)reload();return refusal(r.error,lang,r.details);}
    keys.current.clear();setForm(null);reload();notice.say(w.saved);return null;}});
  if(a.second)void conn?.alone?.[a.id]?.().then(yes=>{if(yes&&mine===formTurn.current)setForm(f=>f&&{...f,second:false});},()=>undefined);
 };
 const openEdit=(row:Row)=>{
  const step=conn?.acts?.edit;
  setForm({title:w.correct,fields:scr.f,initial:row.values,reason:true,reasonLabel:w.correctionReason,submit:w.save,off:off(step),
   run:async v=>{
    const changed=scr.f.filter(f=>(v[f.k]??"")!==(row.values[f.k]??""));
    if(!changed.length)return w.nothingChanged;
    const r=await step!(row,v,keyFor("edit|"+id+"|"+row.id+"|"+JSON.stringify(v)));
    if(!r.ok)return refusal(r.error,lang,r.details);
    keys.current.clear();setForm(null);reload();notice.say(w.saved);return null;}});
 };

 // A button elsewhere named this record and its form (?record=...&do=next): the form opens here without a second search. Read once, then left out of
 // the address. Nothing is saved by an address: the person still presses the form's button.
 const pressed=useRef("");
 useEffect(()=>{
  if(!p.press){pressed.current="";return;}
  const mark=(p.recordId??"")+"|"+p.press;
  // While the line is still looked for on the next pages, the press waits: spent now, its form would never open.
  if(pressed.current===mark||read.phase==="loading"||seek)return;
  pressed.current=mark;
  window.history.replaceState(null,"",pressDone(fullAddress().href));
  if(read.phase!=="ready"||looks)return;
  if(p.press===NEW){
   const there=p.about?conn?.rowFor?.(p.about,read.rows):undefined,main=there&&mainOf(there);
   if(there&&main&&conn?.acts?.[main.id])openAct(main,there);
   else if(!conn?.createHref&&conn?.create)openCreate(p.about??"");
   return;
  }
  if(!selected)return;
  const step=actsFor(scr,selected,conn,p.role,can).find(a=>a.id===p.press)??mainOf(selected);
  if(step&&conn?.acts?.[step.id])openAct(step,selected);
 },[p.press,p.recordId,read.phase,selected?.id]);// eslint-disable-line react-hooks/exhaustive-deps -- the rest is read at that moment

 const listPreview=()=>preview.open({title:pick(scr.n,lang)+(tab==="All"?"":" · "+stateName(tab))+(q.trim()?" · "+q.trim():""),landscape:true,warning:read.cut?w.onlyFirst(read.rows.length):null,
  table:{columns:[...cols.map(c=>lang==="fr"?c.fr:c.en),w.state],rows:rows.map(r=>[...cols.map((c,i)=>i?cell(c,r):titleOf(r)),stateName(r.state)])}});
 const recordPreview=(r:Row)=>preview.open({title:pick(scr.n,lang)+" · "+refOf(r,lang),sections:[
  {heading:w.details,rows:scr.f.map((f,i)=>[lang==="fr"?f.fr:f.en,i===0?titleOf(r):cell(f,r)] as [string,string])},
  {heading:w.state,rows:[[w.state,stateName(r.state)]]},
  // A paper whose further parts were not read says so: a blocked machine must not look free of blocks.
  ...(conn?.parts&&!parts?[{heading:w.file,rows:[["",w.partsUnread] as [string,string]]}]:[]),
  ...(parts??[]).map(x=>({heading:pick(x.title,lang),rows:[...(x.note?[["",pick(x.note,lang)] as [string,string]]:[]),...(x.rows?x.rows.map(([k,v])=>[pick(k,lang),lg(v,lang)] as [string,string]):x.table?.rows.length
   ?x.table.rows.map(c=>[lg(c[0],lang)||"-",c.slice(1).map((v,i)=>v?pick(x.table!.columns[i+1],lang)+": "+lg(v,lang):"").filter(Boolean).join(" · ")] as [string,string]):[[pick(x.title,lang),x.none?pick(x.none,lang):""] as [string,string]])]})),
  ...(history&&history.length?[{heading:w.history,rows:history.map(l=>[[showTime(l.at),lg(l.by,lang)].filter(Boolean).join(" · "),lg(l.what,lang)+(l.note?" : "+l.note:"")] as [string,string])}]:[])]});
 const exportCsv=()=>csv(id,[[...cols.map(c=>lang==="fr"?c.fr:c.en),w.state],...rows.map(r=>[...cols.map((c,i)=>i?cell(c,r):titleOf(r)),stateName(r.state)])]);

 const createBtn=scr.create&&!looks&&mayMake?<Btn kind="p" ic="plus" label={pick([scr.create.en,scr.create.fr],lang)} onClick={()=>openCreate()} href={conn?.createHref}/>:null;
 const dialogs=<>{form&&<FormDialog form={form} lang={lang} onClose={()=>{formTurn.current++;setForm(null);}}/>}{preview.node}<SavedNotice notice={notice} className={css.toast}/></>;

 if(p.recordId){
  if(read.phase!=="ready")return <><ReadNote read={read} w={w} reason={conn?pick(conn.why,lang):""} retry={reload}/>{dialogs}</>;
  if(seek)return <p className={css.state} role="status">{w.loading}</p>;
  if(!selected)return <><Empty text={w.notWaiting}/><Btn ic="arrow-back-up" label={pick(scr.n,lang)} href={href(id)}/>{dialogs}</>;
  const acts=looks?[]:actsFor(scr,selected,conn,p.role,can);
  const placed=placeButtons<{key:string;main?:boolean;part?:string;node:ReactNode}>([
   ...acts.map((a,i)=>{const main=i===0&&!a.aside;return {key:a.id,main,part:a.part,node:<Btn key={a.id} kind={main?"p":"s"} ic={a.icon} label={pick([a.en,a.fr],lang)} off={busy===selected.id?w.loading:null} href={elsewhere(a,selected)} onClick={()=>void take(a,selected)}/>};}),
   ...goTo.filter(g=>can(g.right)!==false).map(g=>({key:g.label[0],part:g.part,node:<Btn key={g.label[0]} ic={g.icon} label={pick(g.label,lang)} href={goHref(g)}/>})),
   // Only where the service keeps a correction: a form that can never be saved is not offered.
   ...(scr.create&&!looks&&!!conn?.acts?.edit?[{key:"edit",node:<Btn key="edit" ic="pencil" label={w.correct} onClick={()=>openEdit(selected)}/>}]:[]),
   {key:"print",node:<Btn key="print" ic="printer" label={w.print} off={conn?.parts&&parts===undefined?w.loading:null/* the paper of a half-read file would say that the rest could not be read */} onClick={()=>recordPreview(selected)}/>},
  ],conn?.parts&&parts===undefined?undefined:(parts??[]).map(x=>x.id));
  const onCard=(l:readonly {node:ReactNode}[])=>l.length?<div className="cx-acts">{l.map(x=>x.node)}</div>:undefined;
  return <>
   <p className="crumb"><Link className="lnk" href={href(id)}>{pick(scr.n,lang)}</Link> / {refOf(selected,lang)}</p>
   <Head title={titleOf(selected)} sub={refOf(selected,lang)+(selected.by?" · "+w.by+" "+selected.by:"")} ic={scr.icon}
    acts={<><Pill spec={spec} state={selected.state} lang={lang}/>
     {placed.head.map(x=>x.node)}</>}/>
   {acts.some(a=>!conn?.acts?.[a.id]&&!elsewhere(a,selected))&&<div className="cx-note warn" role="status"><b>{w.notConnected}</b><span>{off(undefined)}{conn?.link&&<> <Link className="lnk" href={conn.link}>{w.openRecord}</Link></>}</span></div>}
   {selected.waits&&<div className="cx-note" role="status"><span>{pick(selected.waits,lang)}</span></div>}
   <Card title={w.details} extra={onCard(placed.details)}><dl className="cx-kv">{scr.f.map((f,i)=><div key={f.k} style={{display:"contents"}}><dt>{lang==="fr"?f.fr:f.en}</dt><dd>{i===0?titleOf(selected):cell(f,selected)}</dd></div>)}</dl></Card>
   {conn?.parts&&(parts===undefined?<p className={css.state} role="status">{w.loading}</p>:parts===null?<p className={cx(css.state,css.bad)} role="status">{w.partsUnread} <button type="button" className="button-secondary b" onClick={reload}><RotateCw aria-hidden="true"/><span>{w.retry}</span></button></p>
    :<Parts parts={parts} lang={lang} w={w} href={href} extra={x=>onCard(placed.onCard(x))}/>)}
   <Card title={w.history}>{history===undefined?<p className={css.state} role="status">{w.loading}</p>
    :history&&history.length?<ul className="tl">{[...history].reverse().map((l,i)=><li key={i}><b>{lg(l.what,lang)}</b><small>{[showTime(l.at),lg(l.by,lang)].filter(Boolean).join(" · ")}</small>{l.note&&<span>{l.note}</span>}</li>)}</ul>
    :<div className="cx-note warn" role="status"><b>{w.notConnected}</b><span>{history===null?(lang==="fr"?"Ce service ne fournit pas l'historique de cet enregistrement.":"This service does not give the history of this record."):w.nothingHere}</span></div>}</Card>
   {dialogs}
  </>;
 }

 return <>
  <Head title={pick(scr.n,lang)} sub={pick(scr.sub,lang)} ic={scr.icon} acts={<>{createBtn}
   {read.phase==="ready"&&<Btn ic="printer" label={w.printList} onClick={()=>{if(!rows.length){notice.fail(w.nothingToPrint);return;}listPreview();}}/>}
   {p.dw===18&&WHOLE_LIST[id]&&<PrintListLink list={WHOLE_LIST[id][0]} className="button-secondary b" label={[WHOLE_LIST[id][1],WHOLE_LIST[id][2]]}/>}</>}/>
  {scr.note&&<div className="crit" role="alert"><Eye aria-hidden="true"/><div><b>{w.rule}</b><span>{pick(scr.note,lang)}</span></div></div>}
  <ReadNote read={read} w={w} reason={conn?pick(conn.why,lang):""} retry={reload}/>
  {conn?.also&&<p><Link className="lnk" href={conn.also.href}>{pick(conn.also.label,lang)}</Link></p>}
  {conn?.link&&read.phase==="noconn"&&<p><Link className="lnk" href={conn.link}>{w.openRecord}</Link></p>}
  <div className="cx-card">
   {read.rows.length>0&&<div className={cx("cx-chips")}>{["All",...kinds].map(s=><button key={s} type="button" aria-pressed={tab===s} onClick={()=>setTab(s)}>{s==="All"?w.all:stateName(s)}<em>{s==="All"?total:read.rows.filter(r=>r.state===s).length}</em></button>)}</div>}
   <div className="cx-bar fil">
    <label className="cx-search"><Search aria-hidden="true"/><input value={q} onChange={e=>setQ(e.target.value)} placeholder={w.search} aria-label={w.searchLabel}/></label>
    <label className="fsel">{w.sort}<select value={sortName?"name":""} onChange={e=>setSortName(e.target.value==="name")}><option value="">{w.asListed}</option><option value="name">{w.byName}</option></select></label>
    <span className="cx-count">{rows.length} / {total}</span>
   </div>
   {rows.length?<div className="cx-tb"><table className="list-rows"><thead><tr>
    {cols.map(c=><th key={c.k} scope="col">{lang==="fr"?c.fr:c.en}</th>)}<th scope="col">{w.state}</th><th scope="col"><span className="visually-hidden">{w.open}</span></th></tr></thead>
    <tbody>{rows.map(r=>{const a0=looks?undefined:mainOf(r);return <tr key={r.id} className={r.urgent||toneOf(spec,r.state)==="urg"?css.rurg:undefined}>
     {cols.map((c,i)=><td key={c.k} data-l={lang==="fr"?c.fr:c.en}><div>{i?cell(c,r):<><b>{titleOf(r)}</b><small>{refOf(r,lang)}</small></>}</div></td>)}
     <td data-l={w.state}><div><Pill spec={spec} state={r.state} lang={lang}/></div></td>
     <td data-l={w.open}><div><Btn ic="eye" label={w.open} href={href(id,r.id)}/>{a0&&<Btn kind="p" ic={a0.icon} label={pick([a0.en,a0.fr],lang)} off={busy===r.id?w.loading:null} href={elsewhere(a0,r)} onClick={()=>void take(a0,r)}/>}</div></td></tr>;})}</tbody></table></div>
   :read.phase==="ready"?<Empty text={w.nothingHere}/>:read.phase==="noconn"?<Empty text={w.notConnected}/>:null}
  </div>
  {read.cut&&<p className={css.state} role="status">{read.total?w.firstOf(read.rows.length,read.total):w.onlyFirst(read.rows.length)}{read.cut==="more"&&<> <button type="button" className="button-secondary b" disabled={read.phase==="loading"} onClick={readMore} data-register-more><span>{read.total?w.nextLines:w.showMore}</span></button></>}</p>}
  {read.phase==="ready"&&<div className="listtools"><Btn ic="download" label={w.export} onClick={()=>{/* An empty list is not exported as an empty file: the drawing says so instead. */if(!rows.length){notice.fail(w.nothingToExport);return;}exportCsv();notice.say(w.downloaded);}}/></div>}
  {dialogs}
 </>;
}

/* ---------- my work ---------- */
function Home(p:WorkspaceProps&{lang:Lang;w:Words}){
 const {spec,conns,lang,w,href}=p;
 const person=spec.people.find(x=>x.id===p.role)??spec.people[0];
 const ids=useMemo(()=>person.menu.filter(m=>spec.screens[m]),[person,spec]);
 const {data,reload}=useMulti(ids,conns);
 const fp=useFacilityProfile() as {timeZone?:string|null;values?:{sealBase64?:string|null;sealMediaType?:string|null}};
 const seal=fp?.values?.sealBase64&&fp.values.sealMediaType?"url(data:"+fp.values.sealMediaType+";base64,"+fp.values.sealBase64+")":null;
 const loading=ids.some(i=>!data[i]||data[i].phase==="loading");
 const {can}=useCapabilities("operations",ids.flatMap(id=>Object.values(conns[id]?.rights??{})));
 const todo=ids.flatMap(id=>(data[id]?.rows??[]).filter(r=>!spec.done.includes(r.state)&&!conns[id]?.settled?.includes(r.state)&&actsFor(spec.screens[id],r,conns[id],p.role,can).some(a=>!a.aside)).map(r=>({id,r})));
 const names=usePatientNames(todo.map(x=>x.r.patientRef));
 /** The form of this very item: on its register, or on the screen where its step runs. */
 const goTo=(id:string,r:Row)=>(conns[id]?.acts?null:conns[id]?.openAt?.(r))??pressHref(href(id),r.id);
 const title=(id:string,r:Row)=>r.patientRef?names(r.patientRef):lg(r.values[spec.screens[id].f[0].k]||"",lang)||refOf(r,lang);
 const unread=ids.filter(i=>data[i]&&data[i].phase!=="ready"&&data[i].phase!=="loading"&&data[i].phase!=="noconn"&&data[i].phase!=="denied");
 // Lists the service does not give this job: said once in plain words, and never the target of the large buttons.
 const denied=ids.filter(i=>data[i]?.phase==="denied"),usable=ids.filter(i=>!denied.includes(i));
 const notConn=ids.filter(i=>data[i]?.phase==="noconn");
 // With nothing waiting the large button already opens the first list: that list is not offered a second time beside it.
 const first=todo[0],lists=usable.length?usable:ids,two=(first?lists:lists.slice(1)).slice(0,2);
 const count=(id:string)=>{const d=data[id];return !d||d.phase==="loading"?"…":d.phase==="ready"?d.total??d.rows.length+(d.cut?"+":""):d.phase==="noconn"?w.notConnected:d.phase==="denied"?w.notGiven:w.notRead;};
 const latest=ids.flatMap(id=>(data[id]?.rows??[]).filter(r=>r.at).map(r=>({id,r}))).sort((a,b)=>String(b.r.at).localeCompare(String(a.r.at))).slice(0,6);
 const bars=ids.map(id=>[pick(spec.screens[id].n,lang),todo.filter(x=>x.id===id).length] as [string,number]).filter(x=>x[1]);
 return <div style={seal?{"--hospital-seal":seal} as CSSProperties:undefined} className={css.glass}>
  {/* The drawing has no visible page title: the one h1 still names the page, as on the other drawn homes. */}
  <h1 className="visually-hidden">{HOME_TEXT[lang].title}</h1>
  <div className="hero">
   <div className="greet"><span>{w.welcome}</span><b>{p.user||pick([person.en,person.fr],lang)}</b><span>{pick([person.en,person.fr],lang)} · {showDate(new Date(),lang,fp.timeZone??null)}</span></div>
   <Btn kind="p" ic="player-play" label={first?w.next:pick(spec.screens[usable[0]??ids[0]].n,lang)} href={first?goTo(first.id,first.r):href(usable[0]??ids[0])}/>
   {two.map(id=><Btn key={id} ic={spec.screens[id].icon} label={pick(spec.screens[id].n,lang)} href={href(id)}/>)}
  </div>
  {unread.map(id=><p key={id} className={cx(css.state,css.bad)} role="status">{pick(spec.screens[id].n,lang)}: {data[id].why?pick(data[id].why!,lang):phaseWords(data[id].phase,w)} <button type="button" className="button-secondary b" onClick={reload}><RotateCw aria-hidden="true"/><span>{w.retry}</span></button></p>)}
  {denied.length>0&&<p className={css.state} role="status">{w.notYours}{denied.map(i=>pick(spec.screens[i].n,lang)).join(", ")}</p>}
  {notConn.length>0&&<div className="cx-note warn" role="status"><b>{w.notConnected}</b><span>{notConn.map(i=>pick(spec.screens[i].n,lang)).join(", ")}</span></div>}
  {loading&&<p className="visually-hidden" role="status">{w.loading}</p>}
  <div className="cx-kpis">
   {/* The drawing's first card opens the work it counts: the first waiting item, or the first list when nothing waits. */}
   <Link href={first?goTo(first.id,first.r):href(usable[0]??ids[0])} className={cx("cx-kpi","warn",css.lnk)}><span><Clock aria-hidden="true"/></span><div><small>{w.waitingForMe}</small><b>{loading?"…":unread.length&&!todo.length?w.notRead:todo.length}</b></div></Link>
   {ids.slice(0,3).map(id=>{const I=icon(spec.screens[id].icon);return <Link key={id} href={href(id)} className={cx("cx-kpi",css.lnk)}><span><I aria-hidden="true"/></span><div><small>{pick(spec.screens[id].n,lang)}</small><b>{count(id)}</b></div></Link>;})}
  </div>
  <div className="stack">
   <Card title={w.work}><div className="cx-tb"><table className="list-rows"><thead><tr><th scope="col">{w.what}</th><th scope="col">{w.where}</th><th scope="col">{w.state}</th><th scope="col"><span className="visually-hidden">{w.open}</span></th></tr></thead>
    <tbody>{todo.length?todo.slice(0,8).map(({id,r})=><tr key={id+r.id} className={r.urgent||toneOf(spec,r.state)==="urg"?css.rurg:undefined}>
     <td data-l={w.what}><div><b>{title(id,r)}</b><small>{refOf(r,lang)}</small></div></td>
     <td data-l={w.where}><div>{pick(spec.screens[id].n,lang)}</div></td>
     <td data-l={w.state}><div><Pill spec={spec} state={r.state} lang={lang}/></div></td>
     <td data-l={w.open}><div><Btn ic="eye" label={w.open} href={goTo(id,r)}/></div></td></tr>)
     :<tr><td colSpan={4}><Empty text={loading?w.loading:unread.length?w.notRead:w.nothingWaiting}/></td></tr>}</tbody></table></div></Card>
   <div className="grid2">
    <Card title={w.byArea}>{bars.length?<Bars items={bars}/>:!loading&&!unread.length?<Empty text={w.nothingWaiting}/>:null}</Card>
    <Card title={w.latest}>{latest.length?<ul className="tl">{latest.map(({id,r})=><li key={id+r.id}><b>{title(id,r)} · {pick([spec.st[r.state]?.[0]??r.state,spec.st[r.state]?.[1]??r.state],lang)}</b><small>{showTime(String(r.at))} · {pick(spec.screens[id].n,lang)}</small></li>)}</ul>:!loading&&!unread.length?<Empty text={lang==="fr"?"Rien pour l’instant.":"Nothing yet."}/>:null}</Card>
   </div>
  </div>
 </div>;
}

/* ---------- reports ---------- */
function Reports(p:WorkspaceProps&{lang:Lang;w:Words}){
 const {spec,conns,lang,w}=p;
 const person=spec.people.find(x=>x.id===p.role)??spec.people[0];
 const ids=useMemo(()=>person.menu.filter(m=>spec.screens[m]),[person,spec]);
 const {data,reload}=useMulti(ids,conns);
 const preview=usePreview(lang),period=useOfficePeriod("all");
 const stateName=(s:string)=>pick([spec.st[s]?.[0]??s,spec.st[s]?.[1]??s],lang);
 const doc=(id:string)=>{
  const scr=spec.screens[id],cols=scr.f.slice(0,3),rows=data[id]?.rows??[];
  preview.open({title:w.copyOf+" · "+pick(scr.n,lang),landscape:true,table:{columns:["N°",...cols.map(c=>lang==="fr"?c.fr:c.en),w.state],rows:rows.map(r=>[refOf(r,lang),...cols.map(c=>show(c,r.values[c.k],lang)),stateName(r.state)])}});
 };
 return <>
  <Head title={w.reports} sub={w.reportsSub} ic="chart-bar"/>
  <RegisterReport period={period} lang={lang} sources={ids.map(id=>{const d=data[id];return {id,name:pick(spec.screens[id].n,lang),phase:d?.phase,rows:(d?.rows??[]).map(r=>({state:stateName(r.state),at:r.at})),
   cut:!!d?.cut||(d?.total??0)>(d?.rows.length??0)};})}>
  <div className="grid3">{ids.map(id=>{const d=data[id],scr=spec.screens[id];
   const counts=d?.phase==="ready"?Object.keys(spec.st).map(k=>[stateName(k),d.rows.filter(r=>r.state===k&&rowInPeriod(r.at,period.range)).length] as [string,number]).filter(x=>x[1]):[];
   return <Card key={id} title={pick(scr.n,lang)} extra={<Btn ic="printer" label={w.register} onClick={()=>doc(id)} off={d?.phase==="ready"?null:d?.phase==="noconn"?w.notConnected:w.notRead}/>}>
    {!d||d.phase==="loading"?<p className={css.state} role="status">{w.loading}</p>
     :d.phase==="noconn"?<div className="cx-note warn" role="status"><b>{w.notConnected}</b><span>{pick(conns[id].why,lang)}</span></div>
     :d.phase==="denied"?<p className={css.state} role="status">{w.denied}</p>
     :d.phase!=="ready"?<p className={cx(css.state,css.bad)} role="status">{d.why?pick(d.why,lang):phaseWords(d.phase,w)} <button type="button" className="button-secondary b" onClick={reload}><RotateCw aria-hidden="true"/><span>{w.retry}</span></button></p>
     :counts.length?<Bars items={counts}/>:<Empty text={period.range?OW[lang].nothing:w.nothingHere}/>}</Card>;})}</div>
  </RegisterReport>
  {preview.node}
 </>;
}

/* ---------- help ---------- */
function Help(p:WorkspaceProps&{lang:Lang;w:Words}){
 const {spec,lang,w}=p;
 const person=spec.people.find(x=>x.id===p.role)??spec.people[0];
 return <><Head title={w.help} sub={w.helpSub} ic="help-circle"/>
  <Card title={w.common}><dl className="cx-kv">{person.menu.filter(m=>spec.screens[m]).map(id=><div key={id} style={{display:"contents"}}><dt>{pick(spec.screens[id].n,lang)}</dt><dd>{pick(spec.screens[id].sub,lang)}</dd></div>)}</dl></Card></>;
}

/* ---------- notifications (the M37 inbox the bell reads) ---------- */
type Note={id:string;title:string;urgent:boolean;read:boolean;at:string;link?:string};
function Notifications(p:WorkspaceProps&{lang:Lang;w:Words}){
 const {lang,w}=p;
 const [notes,setNotes]=useState<Note[]|null>(null),[phase,setPhase]=useState<"loading"|"ready"|Phase>("loading"),[turn,setTurn]=useState(0),[busy,setBusy]=useState(false);
 useEffect(()=>{
  const ac=new AbortController();
  setPhase("loading");
  void (async()=>{
   let r=await http<unknown>("GET","/api/operations/proxy/connectors/M37/inbox",{signal:ac.signal});
   if(!r.ok&&r.status===404)r=await http<unknown>("GET","/api/operations/proxy/connectors/M37/queue",{signal:ac.signal});
   if(ac.signal.aborted)return;
   if(!r.ok){setPhase(r.status===401?"login":r.status===403||r.status===404?"denied":"unavailable");setNotes(null);return;}
   const list=itemsOf(r.data);
   if(!list){setPhase("unavailable");return;}
   setNotes(list.filter(x=>(x.item_id??x.itemId??x.notificationId??x.id)!=null).map(x=>{
    const sev=str(x.severity||x.priority).toUpperCase(),status=str(x.state||x.status).toUpperCase();
    return {id:str(x.item_id??x.itemId??x.notificationId??x.id),title:ownWords(str(x.title||x.subject||x.template_ref||x.templateKey||x.message),lang==="fr"?"fr":"en",noticeRef(x))||"-",urgent:["URGENT","CRITICAL","HIGH"].includes(sev),
     read:x.acknowledged===true||x.read===true||status==="ACKNOWLEDGED"||status==="READ",at:str(x.created_at||x.createdAt),link:str(x.deep_link||x.deepLink)||undefined};}));
   setPhase("ready");
  })();
  return()=>ac.abort();
 },[turn,lang]);
 const keys=useRef(new Map<string,string>());
 const ackAll=async()=>{
  if(busy||!notes)return;
  setBusy(true);
  for(const n of notes.filter(x=>!x.read)){
   const k=keys.current.get(n.id)??newKey();keys.current.set(n.id,k);
   const r=await http("POST","/api/operations/proxy/connectors/M37/"+encodeURIComponent(n.id)+"/acknowledge",{body:{},key:k});
   if(r.ok||(r.status>0&&r.status<500&&r.status!==401))keys.current.delete(n.id);
  }
  setBusy(false);setTurn(t=>t+1);
 };
 return <>
  <Head title={w.notifications} sub={w.notificationsSub} ic="bell" acts={<>
   <Btn ic="settings" label={w.settingsWord} off={p.settingsWhy[lang==="fr"?1:0]}/>
   <Btn ic="checks" label={w.markAllRead} onClick={()=>void ackAll()} off={notes&&notes.some(n=>!n.read)&&!busy?null:w.nothingWaiting}/></>}/>
  {phase!=="ready"&&phase!=="loading"&&<p className={cx(css.state,css.bad)} role="status">{phaseWords(phase,w)} <button type="button" className="button-secondary b" onClick={()=>setTurn(t=>t+1)}><RotateCw aria-hidden="true"/><span>{w.retry}</span></button></p>}
  {phase==="loading"&&<p className={css.state} role="status">{w.loading}</p>}
  {phase==="ready"&&<div className="cx-card">{notes&&notes.length?<div className="cx-tb"><table className="list-rows"><thead><tr><th scope="col">{w.when}</th><th scope="col">{w.message}</th><th scope="col">{w.priority}</th><th scope="col"><span className="visually-hidden">{w.open}</span></th></tr></thead>
   <tbody>{notes.map(n=><tr key={n.id} className={n.urgent?css.rurg:undefined}><td data-l={w.when}><div>{n.at?showTime(n.at):"-"}</div></td><td data-l={w.message}><div><b>{n.title}</b></div></td>
    <td data-l={w.priority}><div>{n.urgent?<span className="pill urg">{w.urgent}</span>:<span className={cx("pill",n.read?"rou":"warn")}>{n.read?w.read:w.newWord}</span>}</div></td>
    <td data-l={w.open}><div>{n.link&&<Btn ic="eye" label={w.open} href={n.link}/>}</div></td></tr>)}</tbody></table></div>:<Empty text={w.noNotification}/>}</div>}
 </>;
}

/* ---------- settings ---------- */
function Settings(p:WorkspaceProps&{lang:Lang;w:Words}){
 const {spec,lang,w}=p;
 const [sec,setSec]=useState(spec.settings[0]?.id);
 const cur=spec.settings.find(s=>s.id===sec)??spec.settings[0];
 const I=icon("settings"),why=pick(p.settingsWhy,lang);
 const toggles=p.toggles??{};
 const live=cur.rows.some(r=>r.type==="toggle"&&toggles[r.k]);
 /** Only the drawing's setters (chief, director) may change settings; others read them. The service checks the job again on every write. */
 const canSet=!!p.role&&spec.setters.includes(p.role);
 const [vals,setVals]=useState<Record<string,{on:boolean;version:number;secondPerson?:boolean;pending?:{id:string;on:boolean;reason:string}|null}|"failed">>({});
 const [draft,setDraft]=useState<Record<string,boolean>>({});
 const [reason,setReason]=useState("");
 const [busy,setBusy]=useState(false);
 const [msg,setMsg]=useState<string|null>(null);
 const [turn,setTurn]=useState(0);
 useEffect(()=>{
  const ac=new AbortController();
  for(const [k,t] of Object.entries(toggles))void t.read(ac.signal).then(r=>{if(!ac.signal.aborted)setVals(v=>({...v,[k]:r.ok?{on:r.on,version:r.version,secondPerson:r.secondPerson,pending:r.pending}:"failed"}));});
  return()=>ac.abort();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[turn]);
 const changed=Object.keys(draft).filter(k=>{const v=vals[k];return typeof v==="object"&&v.on!==draft[k];});
 const approval=Object.values(vals).some(v=>typeof v==="object"&&v.secondPerson);
 const proposals=Object.entries(vals).flatMap(([k,v])=>typeof v==="object"&&v.pending&&toggles[k]?.decide?[{k,p:v.pending}]:[]);
 const decide=async(k:string,id:string,approve:boolean)=>{
  setBusy(true);setMsg(null);
  const r=await toggles[k].decide!(id,approve);
  setBusy(false);if(!r.ok){setMsg(refusal(r.error,lang,r.details));return;}
  setTurn(x=>x+1);
 };
 const save=async()=>{
  if(!changed.length||reason.trim().length<3)return;
  setBusy(true);setMsg(null);
  for(const k of changed){const v=vals[k];if(typeof v!=="object")continue;
   const r=await toggles[k].write(draft[k],v.version,reason.trim(),newKey());
   if(!r.ok){setMsg(refusal(r.error,lang,r.details));setBusy(false);return;}
  }
  setBusy(false);setDraft({});setReason("");setTurn(x=>x+1);
 };
 return <>
  <div className="cx-head"><div className="cx-title"><span className="cx-mark"><I aria-hidden="true"/></span><div><h1>{w.settingsWord}</h1><p>{w.settingsSub}</p></div></div></div>
  {!live&&<div className="cx-note warn" role="status"><b>{w.notConnected}</b><span>{why}</span></div>}
  {msg&&<div className="cx-note warn" role="alert"><span>{msg}</span></div>}
  {!canSet&&<div className="cx-note" role="status"><span>{w.readOnly}</span></div>}
  {proposals.map(({k,p})=>{const row=spec.settings.flatMap(s=>s.rows).find(r=>r.k===k);return <div key={p.id} className="cx-note" role="status">
   <b>{row?pick(row.label,lang):k}: {p.on?(lang==="fr"?"activer":"switch on"):(lang==="fr"?"désactiver":"switch off")}</b><span>{p.reason}</span>
   <span className="cx-row"><button type="button" className="button-primary b" disabled={busy} onClick={()=>void decide(k,p.id,true)}><span>{lang==="fr"?"Approuver":"Approve"}</span></button>
   <button type="button" className="button-secondary b" disabled={busy} onClick={()=>void decide(k,p.id,false)}><span>{lang==="fr"?"Refuser":"Refuse"}</span></button></span></div>;})}
  <div className="su"><nav className="su-nav" aria-label={w.settingsSections}>{spec.settings.map(s=>{const SI=icon(s.icon);return <button key={s.id} type="button" aria-current={s===cur} onClick={()=>setSec(s.id)}><SI aria-hidden="true"/><span>{pick(s.name,lang)}</span></button>;})}</nav>
   <div className="su-body"><section className="cx-card su-panel"><header><h2>{pick(cur.name,lang)}</h2></header>
    {cur.rows.map(r=><div key={r.k} className="su-row"><div><b>{pick(r.label,lang)}</b>{toggles[r.k]?.note&&<p className="fnote">{pick(toggles[r.k].note!,lang)}</p>}</div>
     {r.type==="lock"?<span className="su-lock">{w.alwaysOn}</span>
      :r.type==="toggle"&&toggles[r.k]?(()=>{const v=vals[r.k];const on=draft[r.k]??(typeof v==="object"?v.on:false);
       return <label className="su-in"><input type="checkbox" role="switch" checked={on} disabled={typeof v!=="object"||busy||!canSet||!!toggles[r.k].readOnly} aria-label={pick(r.label,lang)}
        onChange={e=>{const x=e.currentTarget.checked;setDraft(d=>({...d,[r.k]:x}));}}/>{v==="failed"?<b>{w.settingsNone}</b>:v===undefined?<b>…</b>:null}</label>;})()
      :r.type==="chips"?<div className="su-chips">{(r.chips??[]).map(c=><span key={c[0]}>{pick(c,lang)}<button type="button" disabled aria-label={(lang==="fr"?"Retirer ":"Remove ")+pick(c,lang)} title={w.chipsOff}>×</button></span>)}</div>
      :<div className="su-in"><input type="text" disabled value="" placeholder={w.settingsNone} aria-label={pick(r.label,lang)}/>{r.unit&&<b>{pick(r.unit,lang)}</b>}</div>}</div>)}
   </section>
   {live?<div className="su-bar"><span>{changed.length?changed.length+" "+w.unsaved:w.noUnsaved}</span><input value={reason} onChange={e=>setReason(e.currentTarget.value)} maxLength={512} placeholder={w.reasonForChange} aria-label={w.reasonForChange}/>
    <button type="button" className="button-secondary b" disabled={!changed.length||busy} title={changed.length?undefined:w.nothingToDiscard} onClick={()=>{setDraft({});setReason("");}}><span>{w.discard}</span></button>
    <button type="button" className="button-primary b" disabled={!changed.length||reason.trim().length<3||busy} title={changed.length?(reason.trim().length<3?w.reasonForChange:undefined):w.changeFirst} onClick={()=>void save()}><span>{approval?w.sendForApproval:w.save}</span></button></div>
   :<div className="su-bar"><span>{w.settingsNone}</span><input disabled placeholder={w.reasonForChange} aria-label={w.reasonForChange}/>
    <button type="button" className="button-secondary b" disabled title={w.nothingToDiscard}><span>{w.discard}</span></button>
    <button type="button" className="button-primary b" disabled title={why}><span>{w.sendForApproval}</span></button></div>}</div></div>
 </>;
}

/* ---------- entry ---------- */
export function Workspace(p:WorkspaceProps){
 const [shellLang]=useShellLanguage();
 const lang:Lang=shellLang==="fr"?"fr":"en",w=wordsFor(lang);
 const Dw=DW[p.dw];
 useEffect(()=>{document.documentElement.lang=lang;},[lang]);
 /* The drawn offline banner: shown while the browser reports no network, with the line saying entries wait on this device. */
 const [offline,setOffline]=useState(false);
 useEffect(()=>{const on=()=>setOffline(!navigator.onLine);on();window.addEventListener("online",on);window.addEventListener("offline",on);
  return()=>{window.removeEventListener("online",on);window.removeEventListener("offline",on);};},[]);
 const sub=p.screen;
 return <Dw className={css.root}>
  {offline&&<div className="cx-note warn" role="status"><b>{w.offlineBanner}</b><span>{w.offlineQueue}</span></div>}
  {sub==="home"?<Home {...p} lang={lang} w={w}/>
   :sub==="reports"?<Reports {...p} lang={lang} w={w}/>
   :sub==="help"?<Help {...p} lang={lang} w={w}/>
   :sub==="notices"?<Notifications {...p} lang={lang} w={w}/>
   :sub==="settings"?<Settings {...p} lang={lang} w={w}/>
   :p.spec.screens[sub]?<RegisterScreen {...p} id={sub} lang={lang} w={w}/>
   :<Empty text={w.nothingHere}/>}
 </Dw>;
}
