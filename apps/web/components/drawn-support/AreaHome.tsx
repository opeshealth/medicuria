"use client";
/**
 * The drawn "My work" home of drawings 16 to 19 (blood bank and mortuary, referrals and transport, nutrition, programmes), 17 December 2026:
 * welcome card, Next item and two quick buttons, count tiles, Work waiting, Waiting by area, Latest activity; the hospital seal behind it with
 * flat glass cards. Markup and class names are the drawing's (.hero, .greet, .cx-kpis, .cx-card, .cx-tb, .bars, .tl) inside the scoped
 * sheet of components/drawn/Dw<n>.tsx. Every figure comes from a list the workbenches already read; a list that failed shows "Not read".
 */
import Link from "next/link";
import {useCallback,useEffect,useMemo,useState,type ComponentType,type CSSProperties,type ReactNode} from "react";
import {CircleCheck,Clock,Play,RotateCw,Eye} from "lucide-react";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {homeTime,showDate,useFacilityProfile} from "../../lib/facility-profile";
import {pressHref,recordOfItem} from "./one-press";
import {readTwice} from "../../lib/read-again.mjs";
import {setupWords} from "../../lib/support-clinics/setup-words";
import {rowsOf,supportHomeFor,type Area,type Data,type HomeSpec,type Item,type Tone} from "./area-homes";
import {W,type Lang} from "./support-text";
import {HOME_TEXT} from "../app-shell/RoleDashboard";
import css from "./support.module.css";

/** The drawing wrapper (Dw16 to Dw19) this home is drawn in. SupportHome16 to SupportHome19 each hand in their own, so one home loads one sheet. */
export type DrawingWrap=ComponentType<{children:ReactNode;className?:string}>;
type Phase="loading"|"ready"|"login"|"denied"|"off"|"unavailable";
type Read={phase:Phase;rows?:ReturnType<typeof rowsOf>;/** What the hospital still has to set up, when that is why the list is not given. */why?:{en:string;fr:string}};
const cx=(...c:(string|false|null|undefined)[])=>c.filter(Boolean).join(" ");
const href=(target:string)=>target.startsWith("/")?target:screenPath(target);

/** A read that has not answered within this time is shown as not read, with Try again, never as "…" for ever (W6, 18 Dec). */
const READ_TIMEOUT_MS=20000;
async function read(url:string):Promise<Read>{
 try{
  // A service is slow the first time: a read with no answer is asked once more by itself.
  const res=await readTwice(()=>fetch(url,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},signal:AbortSignal.timeout(READ_TIMEOUT_MS)}));
  let body:unknown=null;try{body=await res.json();}catch{body=null;}
  if(res.status===401)return {phase:"login"};
  if(res.status===403||res.status===404)return {phase:"denied"};
  const code=body&&typeof body==="object"&&"error" in body?String((body as {error:unknown}).error):"";
  if(res.status===503&&/not_authorized|not_enabled|gate/.test(code))return {phase:"off"};
  const rows=res.ok?rowsOf(body):null;
  return rows?{phase:"ready",rows}:{phase:"unavailable",why:setupWords(code)};
 }catch{return {phase:"unavailable"};}
}

export function useSupportHome(spec:HomeSpec){
 const [reads,setReads]=useState<Record<string,Read>>({}),[turn,setTurn]=useState(0);
 useEffect(()=>{
  let live=true;
  setReads({});
  spec.sources.forEach(s=>void read(s.url).then(r=>{if(live)setReads(prev=>({...prev,[s.id]:r}));}));
  return()=>{live=false;};
 },[spec,turn]);
 return {reads,reload:useCallback(()=>setTurn(n=>n+1),[])};
}

function Pill({tone,children}:{tone:Tone;children:ReactNode}){return <span className={cx("pill",tone,css[tone])}>{children}</span>;}

export function SupportHomeIn({Dw,workArea,user}:{Dw:DrawingWrap;workArea?:string|null;user?:string|null}){
 const spec=supportHomeFor(workArea);
 return spec?<SupportHomeView Dw={Dw} spec={spec} user={user}/>:null;
}

function SupportHomeView({Dw,spec,user}:{Dw:DrawingWrap;spec:HomeSpec;user?:string|null}){
 const [lang]=useShellLanguage();const l:Lang=lang==="fr"?"fr":"en",w=W[l];
 const {reads,reload}=useSupportHome(spec);
 const fp=useFacilityProfile() as {timeZone?:string|null;values?:{sealBase64?:string|null;sealMediaType?:string|null}};
 const seal=fp?.values?.sealBase64&&fp.values.sealMediaType?`url(data:${fp.values.sealMediaType};base64,${fp.values.sealBase64})`:null;
 const data=useMemo(()=>{const d:Data={};for(const s of spec.sources){const r=reads[s.id];if(r?.phase==="ready"&&r.rows)d[s.id]=r.rows;}return d;},[reads,spec]);
 const unread=spec.sources.filter(s=>!s.quiet&&reads[s.id]&&reads[s.id].phase!=="ready"&&reads[s.id].phase!=="loading");
 // A list that is not this job's is said above, and does not turn the figures of the other lists into "Not read".
 const failed=unread.filter(s=>reads[s.id].phase!=="denied"),missing=failed.length>0||unread.length>0&&!Object.keys(data).length;
 const loading=spec.sources.some(s=>!s.quiet&&(!reads[s.id]||reads[s.id].phase==="loading"));
 const areas=spec.areas.map(a=>({a,items:a.off?null:a.sources.every(id=>data[id])?a.pick(data):null}));
 const todo=areas.flatMap(({a,items})=>(items??[]).filter(i=>i.needs).map(i=>({a,i})));
 const names=usePatientNames(todo.map(x=>x.i.patientRef));
 const open=(a:Area)=>href(a.target);
 /** Straight to the form of this very item (?record=...&do=next), not to the list where it would have to be found again. */
 const act=(a:Area,i:Item)=>i.to??(a.listOnly?open(a):pressHref(open(a),recordOfItem(i.key)));
 // A job that may not read patient names (transport) gets a dash back: the row then says what it is about, never only a dash.
 const known=(i:Item)=>i.patientRef?names(i.patientRef).replace(/^—$/,""):"";
 const titleOf=(i:Item)=>known(i)||(i.title||i.ref||"")+(i.what?" · "+i.what[l]:"");
 const first=todo.find(x=>x.i.urgent)??todo[0];
 // With nothing waiting the main button is labelled with the first screen: the same area is not offered again beside it under the same name.
 const second=spec.areas.slice(0,2);
 const phaseWords=(p:Phase)=>p==="login"?w.login:p==="denied"?w.denied:p==="off"?w.off:w.unread;
 const latest=areas.flatMap(({a,items})=>(items??[]).filter(i=>i.at).map(i=>({a,i}))).sort((x,y)=>String(y.i.at).localeCompare(String(x.i.at))).slice(0,6);
 const bars=areas.map(({a,items})=>[a.label[l],(items??[]).filter(i=>i.needs).length] as [string,number]).filter(x=>x[1]);
 const barMax=Math.max(1,...bars.map(x=>x[1]));
 return <Dw className={cx("cx",css.glass)}>
  <div data-support-home={spec.id} data-role-home="true" style={seal?{"--hospital-seal":seal} as CSSProperties:undefined}>
   {/* The drawing has no visible page title: the one h1 still names the page "My work", as on the other drawn homes (UI rules 1.5, 2.1). */}
   <h1 id="my-work" className="visually-hidden">{HOME_TEXT[l].title}</h1>
   <div className="hero">
    <div className="greet"><span>{w.welcome}</span><b>{user||spec.role[l]}</b><span>{spec.role[l]} · {showDate(new Date(),l,fp?.timeZone??null)}</span></div>
    <Link className={cx("button-primary","b",css.lnk)} href={first?act(first.a,first.i):open(spec.areas[0])}><Play aria-hidden="true"/><span>{first?w.next:spec.areas[0].label[l]}</span></Link>
    {second.map(a=><Link key={a.id} className={cx("button-secondary","b",css.lnk)} href={open(a)}><a.icon aria-hidden="true"/><span>{a.label[l]}</span></Link>)}
    {spec.form&&<Link className={cx("button-secondary","b",css.lnk)} href={pressHref(href(spec.form.target))} data-home-form=""><spec.form.icon aria-hidden="true"/><span>{spec.form.label[l]}</span></Link>}
   </div>
   {unread.length>0&&<p className={cx(css.state,css.bad)} role="status">{[...new Set(unread.map(s=>reads[s.id].why?.[l]??phaseWords(reads[s.id].phase)))].join(" ")}{unread.some(s=>reads[s.id].phase!=="denied")&&<button type="button" className={cx("button-secondary",css.retry)} onClick={reload}><RotateCw aria-hidden="true"/>{w.retry}</button>}</p>}
   {loading&&!unread.length&&<p className="visually-hidden" role="status">{w.loading}</p>}
   <div className="cx-kpis" aria-busy={loading||undefined}>
    {/* The drawing's first card opens the work it counts: where the first item waits, or the first list when nothing waits. */}
    <Link href={first?act(first.a,first.i):open(spec.areas[0])} className={cx("cx-kpi","warn",css.kpiLink,css.gl)}><span><Clock aria-hidden="true"/></span><div><small>{w.waitingForMe}</small><b>{loading?"…":missing?w.notRead:todo.length}</b></div></Link>
    {areas.slice(0,3).map(({a,items})=><Link key={a.id} href={open(a)} className={cx("cx-kpi",css.kpiLink,css.gl)}><span><a.icon aria-hidden="true"/></span><div><small>{a.label[l]}</small><b>{a.off?<span title={w.notConnected}>—<span className="visually-hidden"> {w.notConnected}</span></span>:items?items.length:loading?"…":w.notRead}</b></div></Link>)}
   </div>
   <div className="stack">
    <div className={cx("cx-card",css.gl)}><div className="ch"><h2>{w.work}</h2></div>
     {todo.length?<div className="cx-tb"><table className="list-rows"><thead><tr><th scope="col">{w.what}</th><th scope="col">{w.where}</th><th scope="col">{w.state}</th><th scope="col"><span className="visually-hidden">{w.open}</span></th></tr></thead>
      <tbody>{todo.slice(0,8).map(({a,i})=><tr key={a.id+i.key} className={i.urgent?css.rurg:undefined}>
       <td data-l={w.what}><div><b>{titleOf(i)}</b>{i.ref&&i.ref!==titleOf(i)&&<small>{i.ref}</small>}</div></td>
       <td data-l={w.where}><div>{a.label[l]}</div></td>
       <td data-l={w.state}><div><Pill tone={i.tone}>{i.state[l]}</Pill></div></td>
       <td data-l={w.open}><div><Link className={cx("button-secondary","b",css.lnk)} href={act(a,i)}><Eye aria-hidden="true"/><span>{w.open}</span></Link></div></td></tr>)}</tbody></table></div>
     /* As drawn: with nothing waiting, the message alone, without the headings of an empty table. */
     :<div className="cx-empty">{!loading&&!missing&&<CircleCheck aria-hidden="true"/>}<b>{loading?w.loading:missing?w.notRead:w.nothing}</b></div>}
    </div>
    <div className="grid2">
     <div className={cx("cx-card",css.gl)}><div className="ch"><h2>{w.byArea}</h2></div>
      {bars.length?<div className="bars">{bars.map(([k,v])=><div key={k}><span>{k}</span><i><em style={{width:100*v/barMax+"%"}}/></i><b>{v}</b></div>)}</div>:<div className="cx-empty">{!loading&&!missing&&<CircleCheck aria-hidden="true"/>}<b>{loading?w.loading:missing?w.notRead:w.nothing}</b></div>}
     </div>
     <div className={cx("cx-card",css.gl)}><div className="ch"><h2>{w.latest}</h2></div>
      {latest.length?<ul className="tl">{latest.map(({a,i})=><li key={a.id+i.key}><b>{titleOf(i)} · {i.state[l]}</b><small>{homeTime(String(i.at))} · {a.label[l]}</small></li>)}</ul>:<div className="cx-empty">{!loading&&!missing&&<CircleCheck aria-hidden="true"/>}<b>{loading?w.loading:missing?w.notRead:(l==="fr"?"Rien pour l’instant.":"Nothing yet.")}</b></div>}
     </div>
    </div>
   </div>
  </div>
 </Dw>;
}
