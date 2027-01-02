"use client";
/**
 * The drawn register screens of drawings 16 and 17, in the drawings' own markup and class names inside the scoped sheets
 * (components/drawn/Dw16, Dw17): heading, state chips, search and sort, list, record page (details, attachments, history), forms, the
 * paper of a list or a record (Print preview first, then On screen). Nothing is invented: a screen whose service does not give the
 * register shows the drawn layout with a "Not connected" line and its steps disabled; a step with no service says why and never changes a row.
 */
import {DeceasedNote} from "../../registry/DeathMark";
import {PATIENT_DECEASED,saysDeceased} from "../../../lib/registry/deceased-words";
import {DateInput} from "../../ui/DateInput";
import {PhoneInput} from "../../ui/PhoneInput";
import Link from "next/link";
import {usePathname,useRouter,useSearchParams} from "next/navigation";
import {useCallback,useContext,useEffect,useMemo,useRef,useState,type ComponentType,type FormEvent,type ReactNode} from "react";
import {FilePlus2,CircleCheck,Download,Eye,Paperclip,Pencil,Plus,Printer,Search,TriangleAlert,RotateCw,Check} from "lucide-react";
import {Dw16} from "../../drawn/Dw16";
import {Dw17} from "../../drawn/Dw17";
import {shellClass} from "../../drawn-work/DrawnWork";
import {InFrontDialog} from "../../dashboards/kit";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {isKnownServerCode,serverMessage,refusedMessage} from "../../../lib/clinical/server-message";
import {LOST_CODE} from "../../../lib/answer-lost";
import {localiseDeep,useCurrencyCode} from "../../../lib/facility-currency";
import {showTime} from "../../../lib/facility-profile";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {useCapabilities} from "../../ui/ActionButton";
import {useLooksOnly,useMayRead,ViewerAccess,type ReadName} from "../../../lib/app-shell/viewer-access";
import {AREA_OF,screenHref} from "./routes";
import {fullAddress} from "../../../lib/patient-context/plain-address";
import {patientNumber} from "../../../lib/registry/patient-number.mjs";
import {PatientCombobox} from "../../shared-pickers/pickers";
import {NEW,isQuick,mayFill,pressDone} from "../one-press";
import {PATIENT_KEY} from "./patient-lookup";
import {PAYMENT_REFUSALS,UNPAID_WHY} from "../../../lib/payment-state";
import {usePreview} from "../DualPreview";
import {docFromList} from "../../print/print-adapters";
import {PrintListLink} from "../../print-lists/PrintListLink";
import {W,type Lang} from "../support-text";
import css from "../support.module.css";
import {CONNECTORS} from "./connectors";
import {iconOf} from "./icons";
import {SAID} from "./known-values";
import {specOf} from "./spec-lookup";
import {SPEC16} from "./spec16";
import {SPEC17} from "./spec17";
import {R,UNFIT_WHY,mayStillLeave,refusedWords} from "./text";
import {attachable,fileHref,listDocs,storeDoc,type DocList} from "./documents";
import {withOffered} from "./offered";
import type {ActResult,Bi,Choices,Connector,Extra,Field,Input,Phase,ReadResult,RegRow,RegScreen,RegSpec,RelatedList,Step} from "./types";

export const SPECS:Record<16|17,RegSpec>={16:SPEC16,17:SPEC17};

// Blood bank and mortuary (drawing 16) take the shared drawn shell class, so the drawing's heading and card rules apply.
const Dw16Shell=({children,className}:{children:ReactNode;className?:string})=><Dw16 className={className?shellClass+" "+className:shellClass}>{children}</Dw16>;
const DW:Record<16|17,ComponentType<{children:ReactNode;className?:string}>>={16:Dw16Shell,17:Dw17};
/** Words of the lists that belong to an open record. */
const RELATED={all:{en:"Open the register",fr:"Ouvrir le registre"},unread:{en:"This list could not be read. It is not shown as empty.",fr:"Cette liste n’a pas pu être lue. Elle n’est pas présentée comme vide."},
 cut:{en:"Only the newest records were read: older ones may be missing.",fr:"Seuls les dossiers les plus récents ont été lus : des plus anciens peuvent manquer."}} satisfies Record<string,Bi>;
const cx=(...c:(string|false|null|undefined)[])=>c.filter(Boolean).join(" ");
const pick=(b:Bi,l:Lang)=>b[l];
export const useLang=():Lang=>{const [lang]=useShellLanguage();return lang==="fr"?"fr":"en";};
const FALLBACK:Bi={en:"the service does not offer this step for this register yet.",fr:"le service ne propose pas encore cette étape pour ce registre."};
const toneOf=(spec:RegSpec,st:string)=>String(spec.states[st]?.tone??"rou");

export function Pill({spec,st,lang}:{spec:RegSpec;st:string;lang:Lang}){
 const s=spec.states[st];
 const tone=toneOf(spec,st);
 return <span className={cx("pill",tone,css[tone as "crit"|"info"|"off"])}>{s?s.l[lang]:st}</span>;
}

function csvDownload(name:string,rows:string[][]){
 const body="\uFEFF"+rows.map(r=>r.map(x=>{let v=String(x??"").replace(/\s+/g," ").trim();if(/^[=+\-@]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"';}).join(";")).join("\r\n");
 const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([body],{type:"text/csv"}));a.download=name+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}

type Dialog={kind:"create";fill?:Record<string,string>}|{kind:"act";step:Step;row:RegRow;/** The answer "not paid" to a step that ran on its press. */refused?:string;/** The refusal was about the vehicle, and an emergency may write why it leaves. */unfit?:boolean}|{kind:"correct";row:RegRow}|{kind:"attach";row:RegRow};
export type Loaded={phase:Phase|"unconnected";rows:RegRow[];ctx?:unknown;warn?:Bi;cut?:boolean};

const STALE:Bi={en:"The list could not be refreshed. What you see may be old.",fr:"La liste n’a pas pu être actualisée. Elle peut être ancienne."};
/** Reads a register through its connector. A screen with no read says so instead of showing an empty list. */
export function useRegisterRows(conn:Connector|undefined){
 const [state,setState]=useState<Loaded>({phase:conn?.read?"loading":"unconnected",rows:[]});
 const [turn,setTurn]=useState(0);
 /** A read nobody asked for: the rows stay on screen while it runs, and when it fails. */
 const quiet=useRef(false);
 useEffect(()=>{
  const read=conn?.read,own=quiet.current;quiet.current=false;
  if(!read){setState({phase:"unconnected",rows:[]});return;}
  let live=true;
  if(!own)setState(s=>({...s,phase:"loading"}));
  void read().then((r:ReadResult)=>{if(!live)return;if(own&&r.phase==="unavailable"){setState(s=>({...s,warn:STALE}));return;}setState(r.phase==="ready"?{phase:"ready",rows:r.rows,ctx:r.ctx,warn:r.warn,cut:r.cut}:{phase:r.phase,rows:[]});}).catch(()=>{if(live)setState(s=>own?{...s,warn:STALE}:{phase:"unavailable",rows:[]});});
  return()=>{live=false;};
 },[conn,turn]);
 return {state,reload:useCallback(()=>{quiet.current=false;setTurn(n=>n+1);},[]),refresh:useCallback(()=>{quiet.current=true;setTurn(n=>n+1);},[])};
}

export function RegisterScreen({id,recordKey}:{id:string;recordKey?:string|null}){
 const code=useCurrencyCode();
 const found=specOf(id);
 if(!found)return null;
 const spec=localiseDeep(found.spec,code),screen=spec.screens.find(s=>s.id===found.screen.id)??found.screen;
 return <RegisterView spec={spec} screen={screen} recordKey={recordKey??null}/>;
}

const LOOKS={blood:"M15",mortuary:"M27",insurance:"M20",referrals:"M16",transport:"M25"} as const;
function RegisterView({spec,screen:drawnScreen,recordKey}:{spec:RegSpec;screen:RegScreen;recordKey:string|null}){
 const lang=useLang(),r=R[lang],Dw=DW[spec.dw];
 const conn=CONNECTORS[drawnScreen.id];
 const {state,reload,refresh}=useRegisterRows(conn);
 const screen=useMemo(()=>withOffered(drawnScreen,state.ctx),[drawnScreen,state.ctx]);
 const {can,phase:rights}=useCapabilities("operations",[conn?.office?.right,conn?.rights?.create,...Object.values(conn?.rights?.act??{}).flat()]);
 /** Unknown rights leave the step to the service; only a right the person surely lacks hides it. */
 /** A person with reading rights only (the hospital director) sees the register without its steps. */
 const looks=useLooksOnly(LOOKS[AREA_OF[screen.id]]);
 /** A step with several rights is hidden only when the person surely lacks all of them. */
 const known=useContext(ViewerAccess),holds=(name?:ReadName)=>!name||known?.["read."+name]!=="role";
 const mayStep=(id:string)=>{const needs=conn?.rights?.act?.[id];return !needs||[needs].flat().some(n=>can(n)!==false);};
 const waits=conn?.waits,mayAnswer=useMayRead(waits?.may??"insurerAnswer"),[chosen,setChosen]=useState<{may:boolean;who:Bi}|null>(null);
 // Whose step it is can be the hospital's setting: the service says it. Until it answers, the person's own right decides.
 useEffect(()=>{let on=true;setChosen(null);void waits?.ask?.().then(x=>{if(on)setChosen(x);});return ()=>{on=false;};},[waits]);
 const waited=waits&&!(chosen?.may??mayAnswer)&&!looks?{...waits,who:chosen?.who??waits.who}:null;
 /** The step is another job's: the row says who is waited for instead of showing a button that would be refused. */
 const waitsFor=(x:RegRow)=>waited&&screen.acts.some(a=>waited.steps.includes(a.id)&&a.from.includes(x.st))?waited.who[lang]:null;
 const mayCreate=!looks&&!waited?.create&&holds(conn?.may?.create)&&can(conn?.rights?.create)!==false;
 const [tab,setTab]=useState("All"),[q,setQ]=useState(""),[sort,setSort]=useState("");
 const router=useRouter(),pathname=usePathname(),params=useSearchParams();
 // The open record is part of the address (?record=): the back button, a reload and a shared link land on the same page.
 const key=params.get("record")??recordKey;
 const [dialog,setDialog]=useState<Dialog|null>(null);
 const [notice,setNotice]=useState<{ok:boolean;text:string}|null>(null);
 useAutoRefresh(refresh,state.phase==="ready"&&!dialog);
 const [docTurn,setDocTurn]=useState(0);
 const preview=usePreview(lang);
 const names=usePatientNames(state.rows.map(x=>x.patientRef));
 const [extra,setExtra]=useState<{key:string;log?:RegRow["log"];extra?:Extra;unread?:Bi;related?:RelatedList[]}|null>(null);
 const Icon=iconOf(screen.icon);
 const cols=screen.f.slice(0,3);
 /** What the register's create form starts with for this row, when the connector gives it (a donor's bag waiting to be received). */
 const fillOf=(x:RegRow)=>(state.ctx as {fill?:Record<string,Record<string,string>>}|null|undefined)?.fill?.[x.key];
 /** The reader may only ask: the steps belong to the people who answer. */
 const ownOnly=(state.ctx as {ownOnly?:boolean}|null|undefined)?.ownOnly===true||looks;
 const [fetched,setFetched]=useState<RegRow|null>(null);
 /** The record of the address that its service does not know (any more). */
 const [missing,setMissing]=useState("");
 const inList=key?state.rows.find(x=>x.id===key||x.key===key)??null:null;
 const row=inList??(key&&fetched&&(fetched.id===key||fetched.key===key)?fetched:null);
 useEffect(()=>{
  if(!key||inList||state.phase!=="ready"||!conn?.one)return;
  let live=true;
  void conn.one(key).then(x=>{if(live){setFetched(x);if(!x)setMissing(key);}}).catch(()=>{if(live)setMissing(key);});
  return()=>{live=false;};
 },[key,inList,state.phase,conn]);
 useEffect(()=>{
  if(!row||!conn?.detail){setExtra(null);return;}
  let live=true;
  // A history that was not read is said: "Nothing recorded" would be a statement about the record.
  const failed=()=>{if(live)setExtra({key:row.key,unread:{en:R.en.historyUnread,fr:R.fr.historyUnread}});};
  void conn.detail(row).then(d=>{if(live&&d)setExtra({key:row.key,...d});else failed();}).catch(failed);
  return()=>{live=false;};
 },[row?.key,row?.version,conn]); // eslint-disable-line react-hooks/exhaustive-deps -- the row object changes on every read; its key and version are what matter

 /** The patient by name; a job that may not read names (transport) sees the patient number written on the record, never only a dash. */
 const shown=(x:RegRow,f:Field)=>(f.k===patientField(screen)&&x.patientRef?names(x.patientRef).replace(/^—$/,""):"")||show(x.v[f.k],f,lang);
 /** A list whose first column is only the number of another record (a claim, a request, an assignment) names the patient first: nobody knows a number by heart. */
 const who=(x:RegRow,f:Field)=>x.patientRef&&!patientField(screen)&&/^[0-9A-F]{8}\b/.test(shown(x,f))?names(x.patientRef).replace(/^—$/,""):"";
 /** The lines read with the record. The patient comes first where the drawn form has no field for the person. */
 const more=(x:RegRow):[string,string][]=>[...(x.patientRef&&!patientField(screen)?[[r.patient,names(x.patientRef)] as [string,string]]:[]),
  ...(x.facts??[]).map(([k,v])=>[k[lang],typeof v==="string"?v:v[lang]] as [string,string]),
  ...(extra?.key===x.key?(extra.extra??[]).map(([k,v])=>[k[lang],typeof v==="string"?v:v[lang]] as [string,string]):[])];
 /** Who did a step of the history, after its time. */
 const byWords=(by?:string|Bi)=>by?" · "+(typeof by==="string"?by:by[lang]):"";
 const text=(x:RegRow)=>[x.id,who(x,screen.f[0]),...screen.f.map(f=>shown(x,f)),spec.states[x.st]?.l[lang]??x.st].join(" ");
 const kinds=useMemo(()=>[...new Set(state.rows.map(x=>x.st))],[state.rows]);
 const list=useMemo(()=>{
  let a=state.rows.filter(x=>(tab==="All"||x.st===tab)&&(!q||text(x).toLowerCase().includes(q.toLowerCase())));
  if(sort==="name")a=[...a].sort((x,y)=>text(x).localeCompare(text(y)));
  return a;
 },[state.rows,tab,q,sort,names,lang]); // eslint-disable-line react-hooks/exhaustive-deps -- text() reads the same inputs
 /** The steps an office takes on a record nobody else can decide: shown also to a person who otherwise only reads. */
 const byOffice=(x:RegRow)=>conn?.office&&x.officeDecides&&can(conn.office.right)===true?screen.acts.filter(a=>a.from.includes(x.st)&&conn.office?.steps.includes(a.id)):[];
 const steps=(x:RegRow)=>byOffice(x).length?byOffice(x):ownOnly?[]:screen.acts.filter(a=>a.from.includes(x.st)&&mayStep(a.id)&&holds(conn?.may?.act?.[a.id])&&!waited?.steps.includes(a.id)&&conn?.offers?.(x,a.id)!==false);
 const open=(x:RegRow|null)=>{
  setNotice(null);
  const next=new URLSearchParams(params.toString());
  next.delete("do");
  if(x)next.set("record",x.id);else next.delete("record");
  const q=next.toString();
  router.push(pathname+(q?"?"+q:""));
 };

 /** A step that needs only the press runs at once; every other step opens its form. */
 const [running,setRunning]=useState(""),runningNow=useRef(false);
 const take=async(a:Step,x:RegRow)=>{
  const fn=conn?.act?.[a.id];
  setNotice(null);
  if(!fn||!isQuick(a,conn?.quick,!!conn?.actFields?.(x,a.id,state.ctx).length)){setDialog({kind:"act",step:a,row:x});return;}
  if(runningNow.current)return;
  // As in the form: offline before anything is sent, so nothing was saved and "it may be saved" would be wrong.
  if(navigator.onLine===false){setNotice({ok:false,text:r.offline});return;}
  runningNow.current=true;setRunning(x.key+a.id);
  try{
   const res=await fn(x,{},state.ctx);
   if(res.ok){setNotice({ok:true,text:a.l[lang]+": "+r.saved});reload();}
   // Not paid: the form opens, where the reason to go on can be written.
   else if(PAYMENT_REFUSALS[res.error])setDialog({kind:"act",step:a,row:x,refused:refusalText(res,lang)});
   // The vehicle is not fit and this is an emergency: the form opens, where the reason it leaves anyway can be written.
   else if(mayStillLeave(res.error))setDialog({kind:"act",step:a,row:x,refused:refusalText(res,lang),unfit:true});
   else{setNotice({ok:false,text:refusalText(res,lang)});if(res.error==="stale_version")reload();}
  }catch{setNotice({ok:false,text:r.notSaved});}
  finally{runningNow.current=false;setRunning("");}
 };
 const startNew=(x:RegRow)=>setDialog({kind:"create",fill:fillOf(x)});
 // A button elsewhere named this record and its form (?record=...&do=next): the form opens here without a second search. Read once, then left out of the address.
 const press=params.get("do"),pressed=useRef("");
 useEffect(()=>{
  if(!press){pressed.current="";return;}
  const mark=(key??"")+"|"+press;
  if(pressed.current===mark||state.phase==="loading"||rights==="loading")return;
  if(state.phase==="ready"&&press!==NEW&&key&&!row&&conn?.one&&missing!==key)return;
  pressed.current=mark;
  window.history.replaceState(null,"",pressDone(fullAddress().href));
  if(state.phase!=="ready"||looks)return;
  if(press===NEW){if(screen.create&&mayCreate)setDialog({kind:"create"});return;}
  if(!row){setNotice({ok:false,text:r.notWaiting});return;}
  const list=steps(row),step=list.find(a=>a.id===press)??list[0];
  if(!step){if(screen.create&&mayCreate&&fillOf(row))startNew(row);else setNotice({ok:true,text:r.nothingToDo});return;}
  // Nothing is saved by an address: a step that runs on its press waits for it, with the button in focus.
  if(isQuick(step,conn?.quick,!!conn?.actFields?.(row,step.id,state.ctx).length))document.querySelector<HTMLElement>('[data-step="'+step.id+'"]')?.focus();
  else setDialog({kind:"act",step,row});
 },[press,key,row,missing,state.phase,rights]); // eslint-disable-line react-hooks/exhaustive-deps -- the rest is read at that moment

 const said=(v:string|Bi)=>typeof v==="string"?v:v[lang];
 // The rows of the page as a clean list: what the reader filtered is said, and an urgent or waiting state keeps its colour.
 const printList=()=>{const title=screen.n[lang],tones:Record<string,"critical"|"urgent"|"attention"|"done">={crit:"critical",urg:"urgent",warn:"attention",ok:"done"};
  preview.open({title,doc:docFromList({title,filters:[tab==="All"?"":spec.states[tab]?.l[lang]??tab,q.trim()].filter(Boolean),columns:[...cols.map(f=>f.l[lang]),r.state],
   rows:list.map(x=>[{text:who(x,cols[0])||shown(x,cols[0])||x.id,note:who(x,cols[0])?shown(x,cols[0]):null},...cols.slice(1).map(f=>shown(x,f)),{text:spec.states[x.st]?.l[lang]??x.st,tone:tones[toneOf(spec,x.st)]}]),
   record:{kind:"REGISTER_PRINT",title},more:{status:W[lang].workingCopy,...(state.cut?{warnings:[RELATED.cut[lang]]}:{})}})});};
 const exportList=()=>csvDownload(screen.id,[[ "", ...cols.map(f=>f.l[lang]),r.state],...list.map(x=>[x.id,...cols.map(f=>shown(x,f)),spec.states[x.st]?.l[lang]??x.st])]);
 const printRecord=(x:RegRow)=>preview.open({title:screen.n[lang],sections:[
  {heading:r.details,rows:[[r.docNumber,x.id],...screen.f.map(f=>[f.l[lang],shown(x,f)] as [string,string]),
   ...more(x)]},
  ...(extra?.key===x.key?extra.related??[]:[]).map(l=>({heading:l.title[lang],rows:[...(l.cut?[["",RELATED.cut[lang]] as [string,string]]:[]),...(l.rows?.length?l.rows.map(c=>[said(c.cells[0]),c.cells.slice(1).map(said).filter(Boolean).join(" · ")] as [string,string]):[["",l.rows?l.none[lang]:RELATED.unread[lang]] as [string,string]])]})),
  {heading:r.history,rows:(extra?.key===x.key&&extra.log?extra.log:x.log??[]).map(l=>[(l.at?showTime(l.at):"")+byWords(l.by),l.what[lang]+(l.note?" : "+l.note:"")] as [string,string]).concat(extra?.key===x.key&&extra.unread?[["",extra.unread[lang]] as [string,string]]:[])}]});

 const head=(acts:ReactNode)=><div className="cx-head"><div className="cx-title"><span className="cx-mark"><Icon aria-hidden="true"/></span><div><h1>{screen.n[lang]}</h1><p>{screen.sub[lang]}</p></div></div><div className="cx-acts">{acts}</div></div>;
 const phaseLine=state.phase==="loading"?<p className={css.state} role="status">{r.loading}</p>
  :state.phase==="unconnected"?<p className={cx(css.state,css.bad)} role="status"><TriangleAlert aria-hidden="true" size={14}/> <b>{r.notConnected}.</b> {conn?.reasonRead?pick(conn.reasonRead,lang):r.noList}</p>
  :state.phase==="ready"?(state.warn?<p className={cx(css.state,css.bad)} role="alert"><TriangleAlert aria-hidden="true" size={14}/> {state.warn[lang]}{" "}
   <button type="button" className={cx("button-secondary",css.retry)} onClick={reload}><RotateCw aria-hidden="true"/>{r.retry}</button></p>:null)
  :<p className={cx(css.state,css.bad)} role="alert">{state.phase==="login"?r.login:state.phase==="denied"?r.denied:state.phase==="off"?r.off:r.unreadable}{" "}
   {state.phase==="unavailable"&&<button type="button" className={cx("button-secondary",css.retry)} onClick={reload}><RotateCw aria-hidden="true"/>{r.retry}</button>}</p>;
 const classic=conn?.classic&&!ownOnly?<Link className={cx("button-secondary","b",css.lnk)} href={conn.classic}><Eye aria-hidden="true"/><span>{r.workingScreen}</span></Link>:null;

 let body:ReactNode;
 if(key&&row){
  const acts=steps(row),log=extra?.key===row.key&&extra.log?extra.log:row.log??[];
  const stepBtn=(a:Step,i:number)=>{const I=iconOf(a.icon);return <button key={a.id} type="button" data-step={a.id} className={cx(i===0?"button-primary":"button-secondary","b")} disabled={!!running} aria-busy={running===row.key+a.id||undefined} onClick={()=>void take(a,row)}><I aria-hidden="true"/><span>{a.l[lang]}</span></button>;};
  body=<>
   <p className="crumb"><button type="button" className="lnk" onClick={()=>open(null)}>{screen.n[lang]}</button> / {row.id}</p>
   {head(<>
    <Pill spec={spec} st={row.st} lang={lang}/>{row.mark&&<span className="pill warn">{row.mark[lang]}</span>}{saysDeceased(row.raw)&&<span className="pill urg">{PATIENT_DECEASED[lang]}</span>}{waitsFor(row)&&<span className="pill info">{waitsFor(row)}</span>}
    {acts.map(stepBtn)}
    {screen.create&&mayCreate&&fillOf(row)&&<button type="button" className="button-primary b" onClick={()=>startNew(row)}><Plus aria-hidden="true"/><span>{screen.create.l[lang]}</span></button>}
    {screen.create&&conn?.correct&&!looks&&<button type="button" className="button-secondary b" onClick={()=>setDialog({kind:"correct",row})}><Pencil aria-hidden="true"/><span>{r.correct}</span></button>}
    <button type="button" className="button-secondary b" onClick={()=>printRecord(row)}><Printer aria-hidden="true"/><span>{r.print}</span></button>
    {classic}
   </>)}
   {notice&&<p className={cx(css.state,!notice.ok&&css.bad)} role="status">{notice.text}</p>}
   {row.patientRef&&<DeceasedNote patient={row.patientRef} lang={lang}/>}
   <RowWarning row={row} lang={lang}/>
   <div className="cx-card"><div className="ch"><h2>{r.details}</h2></div>
    <dl className="cx-kv">{[[r.docNumber,row.id] as [string,string],...screen.f.map(f=>[f.l[lang],shown(row,f)] as [string,string]),...more(row)].map(([k,v],i)=><div key={i} style={{display:"contents"}}><dt>{k}</dt><dd>{v||"—"}</dd></div>)}</dl>
   </div>
   {extra?.key===row.key&&extra.related?.map(l=><div className="cx-card" key={l.id} data-related={l.id}><div className="ch"><h2>{l.title[lang]}</h2>
    <Link className={cx("button-secondary","b",css.lnk)} href={screenHref(l.screen)}><Eye aria-hidden="true"/><span>{RELATED.all[lang]}</span></Link></div>
    {l.cut&&<p className={css.state} role="status">{RELATED.cut[lang]}</p>}
    {l.rows===null?<p className={cx(css.state,css.bad)} role="status">{RELATED.unread[lang]}</p>:!l.rows.length?<p className={css.state}>{l.none[lang]}</p>
     :<div className="cx-tb"><table className="list-rows"><thead><tr>{l.columns.map(c=><th key={c.en} scope="col">{c[lang]}</th>)}<th scope="col"><span className="visually-hidden">{r.open}</span></th></tr></thead>
      <tbody>{l.rows.map((x,i)=><tr key={i}>{x.cells.map((c,j)=><td key={j} data-l={l.columns[j][lang]}><div>{j?said(c)||"—":<b>{said(c)||"—"}</b>}</div></td>)}
       <td data-l={r.open}><div>{x.ref&&<Link className={cx("button-secondary","b",css.lnk)} href={screenHref(x.screen??l.screen)+"?record="+encodeURIComponent(x.ref)}><Eye aria-hidden="true"/><span>{r.open}</span></Link>}</div></td></tr>)}</tbody></table></div>}
   </div>)}
   <div className="cx-card"><div className="ch"><h2>{r.attachments}</h2>
    {!looks&&attachable(screen.id)&&<button type="button" className="button-secondary b" onClick={()=>setDialog({kind:"attach",row})}><Paperclip aria-hidden="true"/><span>{r.attach}</span></button>}</div>
    <Files screenId={screen.id} rowKey={row.key} turn={docTurn} lang={lang}/></div>
   <div className="cx-card"><div className="ch"><h2>{r.history}</h2></div>
    {log.length?<ul className="tl">{[...log].reverse().map((l,i)=><li key={i}><b>{l.what[lang]}</b><small>{l.at?showTime(l.at):""}{byWords(l.by)}</small>{l.note&&<span>{l.note}</span>}</li>)}</ul>
     :extra?.key===row.key&&extra.unread||conn?.detail&&extra?.key!==row.key?null:<div className="cx-empty"><CircleCheck aria-hidden="true"/><b>{r.none}</b></div>}
    {extra?.key===row.key&&extra.unread?<p className="note" role="status">{extra.unread[lang]}</p>:conn?.detail&&extra?.key!==row.key&&<p className="note" role="status">…</p>}</div>
  </>;
 }else{
  const create=screen.create;
  const CreateIcon=Plus;
  body=<>
   {head(<>
    {create&&mayCreate&&<button type="button" className="button-primary b" onClick={()=>setDialog({kind:"create"})}><CreateIcon aria-hidden="true"/><span>{create.l[lang]}</span></button>}
    <button type="button" className="button-secondary b" disabled={!list.length} onClick={printList}><Printer aria-hidden="true"/><span>{r.printList}</span></button>
    {screen.id==="units"&&<><PrintListLink list="blood-stock" className="button-secondary b" label={["Print blood stock","Imprimer le stock de sang"]}/><PrintListLink list="blood-products" className="button-secondary b" label={["Print blood products","Imprimer les produits sanguins"]}/></>}
    {classic}
   </>)}
   {phaseLine}
   {notice&&<p className={cx(css.state,!notice.ok&&css.bad)} role="status">{notice.text}</p>}
   <div className="cx-card">
    {kinds.length>0&&<div className="cx-chips">{["All",...kinds].map(s=><button key={s} type="button" aria-pressed={tab===s} onClick={()=>setTab(s)}>{s==="All"?r.all:spec.states[s]?.l[lang]??s}<em>{s==="All"?state.rows.length:state.rows.filter(x=>x.st===s).length}</em></button>)}</div>}
    <div className="cx-bar fil">
     <label className="cx-search"><Search aria-hidden="true"/><input type="search" value={q} onChange={e=>setQ(e.target.value)} placeholder={r.search} aria-label={r.searchAria}/></label>
     <label className="fsel">{r.sort}<select value={sort} onChange={e=>setSort(e.target.value)}><option value="">{r.asListed}</option><option value="name">{r.byName}</option></select></label>
     <span className="cx-count">{r.records(list.length,state.rows.length)}</span>
    </div>
    {list.length?<div className="cx-tb"><table className="list-rows"><thead><tr>{cols.map(f=><th key={f.k} scope="col">{f.l[lang]}</th>)}<th scope="col">{r.state}</th><th scope="col"><span className="visually-hidden">{r.open}</span></th></tr></thead>
     <tbody>{list.map(x=>{const a=steps(x)[0],A=a?iconOf(a.icon):null,waits=!a&&screen.create&&mayCreate&&!!fillOf(x);const urgent=["urg","crit"].includes(toneOf(spec,x.st));
      return <tr key={x.key} className={urgent?css.rurg:undefined}>
       {cols.map((f,i)=><td key={f.k} data-l={f.l[lang]}><div>{i===0?<><b>{who(x,f)||shown(x,f)||x.id}</b><small>{who(x,f)&&shown(x,f)!==x.id?shown(x,f)+" · "+x.id:x.id}</small></>:shown(x,f)}</div></td>)}
       <td data-l={r.state}><div><Pill spec={spec} st={x.st} lang={lang}/>{x.mark&&<span className="pill warn">{x.mark[lang]}</span>}{saysDeceased(x.raw)&&<span className="pill urg">{PATIENT_DECEASED[lang]}</span>}{waitsFor(x)&&<span className="pill info">{waitsFor(x)}</span>}</div></td>
       <td data-l={r.open}><div>
        <button type="button" className="button-secondary b" onClick={()=>open(x)}><Eye aria-hidden="true"/><span>{r.open}</span></button>
        {a&&A&&<button type="button" className="button-primary b" disabled={!!running} aria-busy={running===x.key+a.id||undefined} onClick={()=>void take(a,x)}><A aria-hidden="true"/><span>{a.l[lang]}</span></button>}
        {waits&&<button type="button" className="button-primary b" onClick={()=>startNew(x)}><Plus aria-hidden="true"/><span>{screen.create!.l[lang]}</span></button>}
       </div></td></tr>;})}</tbody></table></div>
     :state.phase==="ready"||state.phase==="unconnected"?<><div className="cx-tb"><table className="list-rows"><thead><tr>{cols.map(f=><th key={f.k} scope="col">{f.l[lang]}</th>)}<th scope="col">{r.state}</th></tr></thead><tbody/></table></div>
       <div className="cx-empty"><CircleCheck aria-hidden="true"/><b>{state.phase==="unconnected"?r.notConnected:r.nothing}</b></div></>:null}
   </div>
   <div className="listtools">
    <button type="button" className="button-secondary b" disabled={!list.length} onClick={exportList}><Download aria-hidden="true"/><span>{r.export}</span></button>
   </div>
  </>;
 }
 return <Dw><div className={css.reg} data-register={screen.id}>
  {body}
  {dialog&&<FormDialog key={dialog.kind+("row" in dialog?dialog.row.key:"")+("step" in dialog?dialog.step.id:"")} spec={spec} screen={screen} conn={conn} dialog={dialog} ctx={state.ctx} lang={lang} title1={"row" in dialog&&dialog.row.patientRef?names(dialog.row.patientRef).replace(/^—$/,""):undefined}
   facts={dialog.kind==="act"?[...screen.f.map(f=>[f.l[lang],shown(dialog.row,f)] as [string,string]),...(dialog.row.facts??[]).map(([k,v])=>[k[lang],typeof v==="string"?v:v[lang]] as [string,string])].filter(x=>x[1]):undefined}
   onClose={()=>setDialog(null)} onDone={(text)=>{setDialog(null);setNotice({ok:true,text});setDocTurn(n=>n+1);reload();}}/>}
  {preview.node}
 </div></Dw>;
}

/** What to know before the next step, with the page where it is put right. The step itself stays open. */
function RowWarning({row,lang}:{row:RegRow;lang:Lang}){
 const w=row.warning;
 return w?<p className="note" role="note" data-row-warning=""><TriangleAlert aria-hidden="true" size={14}/> {w.text[lang]}{w.link&&<> <Link className="button-secondary b" href={w.link.href}><FilePlus2 aria-hidden="true"/><span>{w.link.l[lang]}</span></Link></>}</p>:null;
}

/** The codes for a write that was sent and never answered. A list that could not be read before the write is another matter: nothing was sent then. */
const ANSWER_LOST=/^(?:operations|insurance|referrals?)_(?:upstream_)?unavailable$/;
/** Why a step or a new record was refused, in plain words. */
function refusalText(res:Extract<ActResult,{ok:false}>,lang:Lang):string{
 const r=R[lang],own=refusedWords(res.error,lang);
 if(own)return r.notSaved+own;
 // Every service has its own code for a save whose answer was lost: it may be saved, so never "Nothing was saved" (it was said of a vehicle that was saved).
 if(LOST_CODE.test(res.error))return r.answerLost;
 // The answer did not come back: the service may have saved it all the same, so "Not saved" would be a guess and invite a second record.
 if(ANSWER_LOST.test(res.error)&&(res.status===503||res.status===0&&(typeof navigator==="undefined"||navigator.onLine)))return r.answerLost;
 // No status: nothing was sent (a list needed first could not be read). It is "offline" only when the device is; otherwise the refusal says its own reason.
 if(res.status===0&&(res.error==="offline"||typeof navigator!=="undefined"&&navigator.onLine===false))return r.offline;
 return res.status===401?r.login:res.status===403&&!isKnownServerCode(res.error)?r.denied:res.error==="stale_version"?r.changed:
  // The mismatch itself was saved: "Not saved" would send the bag back to the bed.
  res.error==="bedside_identity_mismatch"?serverMessage(res.error,lang):refusedMessage(r.notSaved,res.error,lang);
}
const patientField=(s:RegScreen)=>s.f.find(f=>f.l.en==="Patient record"||f.l.en==="Name")?.k;
const show=(v:string|undefined,f:Field,lang:Lang)=>{
 if(v===undefined||v==="")return "";
 if(f.t==="check")return v==="true"?R[lang].yes:R[lang].no;
 if(f.t==="select"){const o=f.o?.find(x=>x.v===v)??f.drawn?.find(x=>x.v===v);return o?o.l[lang]:v;}
 if(f.t==="date"&&/^\d{4}-\d{2}-\d{2}/.test(v))return v.slice(8,10)+"/"+v.slice(5,7)+"/"+v.slice(0,4);
 return v;
};

function FormDialog({spec,screen,conn,dialog,ctx,lang,title1,facts,onClose,onDone}:{spec:RegSpec;screen:RegScreen;conn:Connector|undefined;dialog:Dialog;ctx:unknown;lang:Lang;/** The patient of the record, by name and number. */title1?:string;/** What the record says, for the person who checks it. */facts?:[string,string][];onClose:()=>void;onDone:(text:string)=>void}){
 const r=R[lang];
 const refused=dialog.kind==="act"?dialog.refused??"":"";
 // The step ran on its press and was refused (not paid, vehicle not fit): the form opens to ask for the reason to go on. What the service answered stands
 // at the top as a note about that press. The red error line is for what this form itself sends, so it is empty until the form was sent.
 const [err,setErr]=useState(""),[busy,setBusy]=useState(false);
 /** The last answer was "not paid": the reason to go on is then offered. */
 const [unpaid,setUnpaid]=useState(!!refused&&!(dialog.kind==="act"&&dialog.unfit));
 /** The last answer was "this vehicle is not fit", in an emergency: the reason it leaves anyway is then offered. */
 const [unfit,setUnfit]=useState(dialog.kind==="act"&&!!dialog.unfit);
 /** Another claim holds the same charge: the reason to claim it again is then offered (f9, kept on the record). */
 const [again,setAgain]=useState(false);
 const sending=useRef(false);
 const step=dialog.kind==="act"?dialog.step:null;
 const row=dialog.kind==="create"?null:dialog.row;
 const title=dialog.kind==="create"?screen.create!.l[lang]:dialog.kind==="act"?dialog.step.l[lang]:dialog.kind==="correct"?r.correct:r.attachFile;
 const fn:((f:Input)=>Promise<ActResult>)|undefined=dialog.kind==="create"?(conn?.create?i=>conn.create!(i,ctx):undefined)
  :dialog.kind==="act"?(conn?.act?.[dialog.step.id]?i=>conn.act![dialog.step.id]!(dialog.row,i,ctx):undefined)
  :dialog.kind==="correct"?(conn?.correct?i=>conn.correct!(dialog.row,i,ctx):undefined)
  :attachable(screen.id)?async(i:Input)=>storeDoc(screen.id,dialog.row.key,i.__file as unknown as File,String(i.note??"").trim()):undefined;
 const reason=dialog.kind==="create"?conn?.reasonCreate??conn?.reasonAct:dialog.kind==="act"?conn?.reasonAct:undefined;
 const why=fn?"":dialog.kind==="attach"?r.noAttach:dialog.kind==="correct"?r.noCorrect:(dialog.kind==="create"?r.noCreate:r.noStep)+pick(reason??FALLBACK,lang);
 const fields:Field[]=dialog.kind==="create"?[...screen.f,...(conn?.createFields??[])]:dialog.kind==="correct"?screen.f:dialog.kind==="act"?conn?.actFields?.(dialog.row,dialog.step.id,ctx)??[]:[];
 /** The tick is asked, unless the register says the press is the confirmation; the form then shows what is confirmed. */
 const plain=!!step&&!!conn?.plain?.includes(step.id),tick=!!step?.confirm&&!plain;
 // What the form starts with, and what is known about the chosen patient. A value the person wrote or changed is never replaced.
 const making=dialog.kind==="create",form=useRef<HTMLFormElement>(null),asked=useRef(0);
 const [given,setGiven]=useState<Record<string,string>>(()=>making?{...(conn?.start?.()??{}),...((ctx as {start?:Record<string,string>}|null|undefined)?.start??{}),...(dialog.fill??{})}:{});
 const fromPatient=useRef<string[]>([]),now=useRef(given);now.current=given;
 const [patient,setPatient]=useState(making?dialog.fill?.[PATIENT_KEY]??"":"")/* the patient of the line the form was opened from */,[typed,setTyped]=useState(making?dialog.fill?.[conn?.patientField??""]??"":"");
 /** What the person is told about the chosen patient, beside the fields that were filled in. */
 const [said,setSaid]=useState("");
 const write=(found:Record<string,string>)=>{
  const next={...now.current};
  for(const k of new Set([...fromPatient.current,...Object.keys(found)])){
   const box=form.current?.elements.namedItem(k),shown=box&&"value" in box?String(box.value):"";
   if(mayFill(shown,now.current[k]))next[k]=found[k]??"";
  }
  fromPatient.current=Object.keys(found);now.current=next;
  setGiven(next);
 };
 const choosePatient=(ref:string)=>{
  setPatient(ref);
  const turn=++asked.current;
  // Another person: what was known about the first one goes at once.
  write({});setSaid("");
  if(ref&&conn?.follow)void conn.follow(ref,ctx).then(({[SAID.en]:en,[SAID.fr]:french,...found})=>{if(turn===asked.current){write(found);setSaid((lang==="fr"?french:en)??"");}}).catch(()=>{});
 };
 const isMoney=(f:Field)=>!!conn?.money?.includes(f.k);
 const later=making?fields.filter(f=>conn?.later?.includes(f.k)):[],asks=fields.filter(f=>!later.includes(f));
 const field=(f:Field)=>making&&f.k===conn?.patientField
  ?<div key={f.k}><PatientCombobox id={"reg-"+screen.id+"-patient"} value={patient} onChange={choosePatient} lang={lang} label={f.l[lang]+(f.r?" *":"")}/>
   {!patient&&<details><summary>{r.notInHospital}</summary><label><span>{r.numberAsWritten}</span><input type="text" autoComplete="off" value={typed} onChange={e=>setTyped(e.target.value)}/></label></details>}</div>
  :<FieldInput key={f.k+"|"+(given[f.k]??"")} f={f} lang={lang} money={isMoney(f)} value={dialog.kind==="correct"?dialog.row.v[f.k]:making?given[f.k]:f.t==="select"&&f.o?.length===1?f.o[0].v/* one possible answer is not a question */:undefined}
   choices={making?(ctx as {choices?:Choices}|null|undefined)?.choices?.[f.k]:undefined}/>;
 const submit=async(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();
  if(sending.current)return;
  const fd=new FormData(e.currentTarget),input:Input={};
  fd.forEach((v,k)=>{input[k]=typeof v==="string"?v.trim():"";});
  for(const f of fields)if(f.t==="check")input[f.k]=fd.get(f.k)==="on";
  if(making&&conn?.patientField){input[conn.patientField]=patient?patientNumber(patient)||patient:typed.trim();input[PATIENT_KEY]=patient;}
  if(dialog.kind==="attach"){const file=e.currentTarget.elements.namedItem("file") as HTMLInputElement|null;if(!file?.files?.length){setErr(r.chooseFile);return;}(input as Record<string,unknown>).__file=file.files[0];}
  const miss=fields.find(f=>f.r&&f.t!=="check"&&!String(input[f.k]??"").trim());
  if(miss){setErr(r.fillIn+miss.l[lang]);return;}
  if(dialog.kind==="correct"&&!String(input.why??"").trim()){setErr(r.fillIn+r.correctWhy);return;}
  const bad=fields.find(f=>f.t==="number"&&!isMoney(f)&&input[f.k]!==""&&!(Number(input[f.k])>=0));
  if(bad){setErr(bad.l[lang]+": "+r.zero);return;}
  if(tick&&!input.ok){setErr(r.tickIt);return;}
  if(step?.reason&&!String(input.why??"").trim()){setErr(r.fillIn+r.reasonNote);return;}
  if(!fn)return;
  // Known to be offline before anything is sent: only then is "Nothing was saved" certain.
  if(navigator.onLine===false){setErr(r.offline);return;}
  sending.current=true;setBusy(true);setErr("");
  try{
   const res=await fn(input);
   if(res.ok){onDone(r.saved);return;}
   if(PAYMENT_REFUSALS[res.error])setUnpaid(true);
   if(mayStillLeave(res.error))setUnfit(true);
   if(res.error==="bill_already_claimed")setAgain(true);
   setErr(refusalText(res,lang));
  }catch{setErr(r.notSaved);}
  finally{sending.current=false;setBusy(false);}
 };
 return <InFrontDialog open onClose={onClose} title={title} icon={step?iconOf(step.icon):Plus} size="form" placement="side" lang={lang} busy={busy}>
  <div className={css.regForm}><form className="cx-form" noValidate ref={form} onSubmit={submit}>
   {row&&<p><b>{title1||show(row.v[screen.f[0].k],screen.f[0],lang)||row.id}</b></p>}
   {(step?.second&&facts||plain&&facts)&&<dl className="cx-kv">{facts.map(([k,v])=><div key={k} style={{display:"contents"}}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
   {step&&row&&<RowWarning row={row} lang={lang}/>}
   {step?.second&&!row?.onePerson&&<p className="fnote">{r.second}</p>}
   {dialog.kind==="attach"&&<p className="fnote">{fn?r.attachStored:r.attachNote}</p>}
   {why&&<p className={cx("note",css.notConnected)} role="status"><TriangleAlert aria-hidden="true" size={14}/> <b>{r.notConnected}.</b> {why}</p>}
   {refused&&dialog.kind==="act"&&<p className="note" role="status" data-refused-press=""><TriangleAlert aria-hidden="true" size={14}/> {lang==="fr"?"« "+dialog.step.l.fr+" » n’est pas encore fait : ":"“"+dialog.step.l.en+"” is not done yet: "}{refused.startsWith(r.notSaved)?refused.slice(r.notSaved.length):refused}</p>}
   {making&&<p className={said?"note":undefined} role="status">{said&&<><TriangleAlert aria-hidden="true" size={14}/> {said}</>}</p>}
   {asks.map(field)}
   {later.length>0&&<details><summary>{r.moreDetails}</summary>{later.map(field)}</details>}
   {dialog.kind==="correct"&&<label><span>{r.correctWhy} *</span><textarea name="why" rows={3}/></label>}
   {tick&&<label className="chk"><input type="checkbox" name="ok"/> {r.checked}</label>}
   {step?.reason&&<label><span>{r.reasonNote} *</span><textarea name="why" rows={3}/></label>}
   {unpaid&&<label><span>{UNPAID_WHY[lang==="fr"?1:0]}</span><textarea name="unpaidWhy" rows={2} maxLength={500}/></label>}
   {unfit&&<label><span>{UNFIT_WHY[lang]}</span><textarea name="unfitWhy" rows={2} minLength={3} maxLength={500}/></label>}
   {again&&<label><span>{r.againWhy}</span><textarea name="f9" rows={2} minLength={3} maxLength={300}/></label>}
   {dialog.kind==="attach"&&<label><span>{r.file} *</span><input type="file" name="file"/></label>}
   {dialog.kind==="attach"&&fn&&<label><span>{r.reasonNote}</span><textarea name="note" rows={2} maxLength={300}/></label>}
   <p id="ferr" role="alert">{err}</p>
   <button type="submit" className="button-primary b wide" disabled={busy||!fn}><Check aria-hidden="true"/><span>{dialog.kind==="create"?r.save:dialog.kind==="act"?dialog.step.l[lang]:dialog.kind==="correct"?r.save:r.attach}</span></button>
  </form></div>
 </InFrontDialog>;
}

/** Files kept for this record in the document store (blood bank registers only); other registers keep the drawn empty state. */
function Files({screenId,rowKey,turn,lang}:{screenId:string;rowKey:string;turn:number;lang:Lang}){
 const r=R[lang];
 const [docs,setDocs]=useState<DocList|null>(null);
 useEffect(()=>{
  if(!attachable(screenId)){setDocs(null);return;}
  let live=true;
  void listDocs(screenId,rowKey).then(d=>{if(live)setDocs(d);});
  return()=>{live=false;};
 },[screenId,rowKey,turn]);
 if(docs&&docs.phase!=="ready")return <p className="note" role="status">{docs.phase==="denied"?r.denied:r.filesUnread}</p>;
 const list=docs?.phase==="ready"?docs.documents:[];
 if(!list.length)return <div className="cx-empty"><CircleCheck aria-hidden="true"/><b>{r.noFile}</b>{docs?.phase==="ready"&&!docs.storeReady&&<span>{r.storeNotReady}</span>}</div>;
 return <ul className="tl">{list.map(d=><li key={d.documentId}><b><a href={fileHref(d.documentId)} download={d.fileName}><Download aria-hidden="true" size={14}/> {d.fileName}</a></b>
  <small>{showTime(d.uploadedAt)} · {Math.max(1,Math.round(d.sizeBytes/1024))} KB{d.retracted?" · "+r.retracted:""}</small></li>)}</ul>;
}

/** A text field with a list to choose from; another value is allowed and the reader is told what that means. */
function ChoiceInput({f,lang,value,choices}:{f:Field;lang:Lang;value?:string;choices:Choices[string]}){
 const [v,setV]=useState(value??""),id="choices-"+f.k,same=(x:string)=>x.trim().toUpperCase().replace(/\s+/g," ");
 const said=!choices.list?choices.unread:v.trim()&&!choices.list.some(c=>same(c.v)===same(v))?choices.other:choices.list.find(c=>same(c.v)===same(v))?.warn??null;
 return <><label><span>{f.l[lang]}{f.r?" *":""}</span><input name={f.k} type="text" list={id} autoComplete="off" value={v} onChange={e=>setV(e.target.value)} aria-describedby={id+"-note"}/></label>
  <datalist id={id}>{(choices.list??[]).map(c=><option key={c.v} value={c.v}>{c.l[lang]}</option>)}</datalist>
  <p id={id+"-note"} className="fnote" role="status">{said?said[lang]:""}</p></>;
}

/** A telephone field of a register form: the one phone box. The form reads its value by name, like every other field (a hidden input holds it). */
function TelInput({name,lang,value}:{name:string;lang:Lang;value:string}){
 const [v,setV]=useState(value);
 return <PhoneInput name={name} lang={lang} value={v} onValueChange={setV}/>;
}
function FieldInput({f,lang,value,choices,money}:{f:Field;lang:Lang;value?:string;choices?:Choices[string];money?:boolean}){
 if(choices)return <ChoiceInput f={f} lang={lang} value={value} choices={choices}/>;
 const label=<span>{f.l[lang]}{f.r?" *":""}</span>;
 if(f.t==="select")return <label>{label}<select name={f.k} defaultValue={value??""}><option value="">—</option>{(f.o??[]).map(o=><option key={o.v} value={o.v}>{o.l[lang]}</option>)}</select></label>;
 if(f.t==="area")return <label>{label}<textarea name={f.k} rows={3} defaultValue={value??""}/></label>;
 if(f.t==="check")return <label className="chk"><input type="checkbox" name={f.k} defaultChecked={value==="true"}/> {f.l[lang]}</label>;
 if(f.t==="tel")return <label>{label}<TelInput name={f.k} lang={lang} value={value??""}/></label>;
 if(money)return <label>{label}<input name={f.k} type="text" inputMode="decimal" autoComplete="off" maxLength={24} defaultValue={value??""}/></label>;
 return <label>{label}<DateInput name={f.k} type={f.t==="number"?"number":f.t} defaultValue={value??""} {...(f.t==="number"?{min:0,step:"any"}:{})}/></label>;
}


