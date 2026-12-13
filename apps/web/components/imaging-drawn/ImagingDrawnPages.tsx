"use client";
/**
 * The imaging workspace as the owner drew it (8-imaging.html, radiology and echography, 13 December 2026), total replacement: the role
 * home (My work), the eight queues, the order record, the schedule, new order, patients, studies, registers, reports, help, the equipment,
 * money and records pages, the settings, every drawn form (vet, schedule, check in, safety screening, screening review, record scan,
 * report, verify, return, addendum or amendment, critical call, acknowledge, release, confirm receipt, cancel, no show, repeat or reject,
 * fault, work order, quality check, machine state, add machine, badge reading, stock use, review note, price change, approve, retire,
 * draft a version, image system connection) and the print preview of every drawn document. Every drawn control is on.
 *
 * Data: orders are read from the existing M12 service through the imaging BFF (worklists requests, screening, acquisition, verification,
 * and critical-alerts). Nothing else is invented: a list with no service yet is empty and says it is not connected. The drawn forms run on
 * screen with the drawing's own checks; their final step shows "Not connected to the hospital system yet: nothing was saved." and changes
 * nothing. M12 stays behind its gate (Issue #71): when it is not switched on, the page says so and reads nothing else.
 */
import {createContext,useCallback,useContext,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {TriangleAlert,ArrowLeft,ArrowUpDown,Ban,BookOpen,Banknote,CalendarDays,CalendarPlus,CalendarSync,Ban as UserOff,Check,ChevronDown,ChevronUp,ChartColumn,CheckCheck,CircleAlert,
 CircleHelp,ClipboardCheck,ClipboardList,Columns2,Contrast,Download,DoorOpen,Droplet,ExternalLink,Eye,FilePen,FilePlus,FileText,FileCog,Hand,History,IdCard,Image as ImageIcon,Inbox,
 Minus,Monitor,MessageSquare,Paperclip,Pencil,Phone,Play,Plug,Plus,Printer,Radiation,RefreshCw,Repeat,RotateCcw,Ruler,ScanLine,Search,Send,Settings,ShieldCheck,ShieldHalf,Signature,
 Tag,ToggleLeft,Undo2,Users,Wrench,X,ZoomIn,Archive,CircleDot,Route as RouteIcon,ListChecks,Hammer,User} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {facilityToday,showTime,useFacilityProfile} from "../../lib/facility-profile";
import {imaging} from "../../lib/imaging/client";
import {recordNumber} from "../../lib/registry/patient-search";
import {usePatientIdentities,type PatientIdentity} from "../shared-pickers/pickers";
import {StateMessage} from "../dashboards/kit";
import {Bars,Card,Cols,Head,cx,drawnCss as css,type Icon,type Lang} from "../drawn-work/DrawnWork";
import {CRIT,MODALITY,PRIORITY,PRIORITY_TONE,STATUS,STATUS_TONE,TITLES,imagingHref,IMAGING_PAGES,type Drawn,type ImagingPage,type Pri} from "./imaging-drawn-text";
import ix from "./imaging-drawn.module.css";

/** The drawn menu icons (Tabler in the drawing, the closest Lucide here). */
export const PAGE_ICON:Record<ImagingPage,Icon>={"request-queue":Inbox,"screening-review":ShieldCheck,"arrival-queue":DoorOpen,"scanning-queue":ScanLine,"reporting-queue":FileText,
 "verification-queue":Signature,"critical-findings":TriangleAlert,"results-to-release":Send,schedule:CalendarDays,"new-order":FilePlus,patients:Users,"studies-and-images":ImageIcon,
 "radiation-dose-log":Radiation,"repeat-and-reject":Repeat,registers:BookOpen,reports:ChartColumn,help:CircleHelp,"rooms-and-machines":Monitor,"maintenance-and-qc":Wrench,
 "staff-dose-badges":IdCard,"contrast-and-consumables":Droplet,"payment-and-cover":Banknote,tariffs:Tag,approvals:CheckCheck,"audit-trail":History,settings:Settings,"my-imaging-results":ClipboardList};
export const isImagingPage=(v:string):v is ImagingPage=>(IMAGING_PAGES as readonly string[]).includes(v);

type WFn=(en:string,fr:string)=>string;
const wOf=(lang:Lang):WFn=>(en,fr)=>lang==="fr"?fr:en;
export const NOT_CONNECTED={en:"Not connected to the hospital system yet: nothing was saved.",fr:"Pas encore relié au système de l'hôpital : rien n'a été enregistré."};
const LIST_NOT_CONNECTED={en:"Not connected to the hospital system yet: this list is empty until it is.",fr:"Pas encore relié au système de l'hôpital : cette liste reste vide jusque-là."};

// ---------------- reads ----------------
type Row={requestId:string;accessionNumber:string;patientId:string;procedureDisplay:string;modalityCode:string;priority:string;screeningState:string;lifecycleState:string;
 cancelledAt:string|null;indication?:string;requestedAt?:string;createdAt?:string;orderingPractitionerName?:string;contrastRequired?:boolean};
type VerifyRow={versionId:string;requestId:string;accessionNumber:string;kind:string;authorId:string;submittedAt:string;criticalFinding:boolean;patientId?:string};
type Attempt={outcomeCode:string;recipientName?:string;channel?:string;attemptedAt?:string};
type AlertRow={alertId:string;requestId:string;patientId:string;accessionNumber:string;procedureDisplay:string;modalityCode:string;status:string;raisedAt:string;attempts:Attempt[]};
type Source="requests"|"screening"|"acquisition"|"verification"|"alerts";
const SOURCES:Source[]=["requests","screening","acquisition","verification","alerts"];
const ROUTE:Record<Source,string>={requests:"worklists/requests",screening:"worklists/screening",acquisition:"worklists/acquisition",verification:"worklists/verification",alerts:"critical-alerts?state=all"};
type Gate="open"|"dark"|"cell"|"signin"|"forbidden";
type Lists={requests?:Row[]|null;screening?:Row[]|null;acquisition?:Row[]|null;verification?:VerifyRow[]|null;alerts?:AlertRow[]|null};

/** Reads the M12 worklists. A failed list is null (never shown as empty); a refusal of the whole module replaces the page. */
function useImaging(){
 const [lists,setLists]=useState<Lists>({});
 const [gate,setGate]=useState<Gate>("open");
 const load=useCallback(async()=>{
  const found=await Promise.all(SOURCES.map(s=>imaging<{items:unknown[]}>("GET",ROUTE[s])));
  const next:Lists={};let refused:Gate|null=null;
  found.forEach((r,i)=>{const s=SOURCES[i];
   if(r.ok&&Array.isArray(r.data?.items)){(next as Record<string,unknown>)[s]=r.data.items;return;}
   (next as Record<string,unknown>)[s]=null;
   if(r.ok||s==="alerts")return;
   refused??=r.error==="module_not_authorized"?"dark":r.error==="cell_not_integrated"?"cell":r.status===401?"signin":r.status===403&&s==="requests"?"forbidden":null;
  });
  setGate(refused??"open");setLists(next);
 },[]);
 useEffect(()=>{void load();},[load]);
 useAutoRefresh(()=>load(),gate==="open");
 return {lists,gate,load};
}
function GateMessage({gate,lang,onRetry}:{gate:Gate;lang:Lang;onRetry:()=>void}){
 const w=wOf(lang);
 if(gate==="dark")return <StateMessage kind="unavailable" lang={lang} title={w("Imaging is not switched on","L'imagerie n'est pas activée")} message={w("The imaging module is dark until the hospital configures its authorisation.","Le module reste inactif tant que l'hôpital n'a pas configuré son autorisation.")}/>;
 if(gate==="cell")return <StateMessage kind="unavailable" lang={lang} message={w("Imaging is not connected to this facility yet.","L'imagerie n'est pas encore reliée à cet établissement.")} onRetry={onRetry}/>;
 if(gate==="signin")return <StateMessage kind="login" lang={lang} message={w("Your session has ended. Sign in again with your staff ID and PIN.","Votre session est terminée. Reconnectez-vous avec votre matricule et votre code PIN.")}/>;
 return <StateMessage kind="denied" lang={lang} message={w("Your job does not include this screen.","Votre fonction ne donne pas accès à cet écran.")}/>;
}

// ---------------- one order, in the drawing's words ----------------
type Crit="Not communicated"|"Communicated"|"Acknowledged";
type Mod="XR"|"CT"|"US"|"OTHER";
type Ord={id:string;acc:string;patientId:string;exam:string;mod:Mod;pri:Pri;st:Drawn;question:string;screening:string;at:string|null;doctor:string;contrast:boolean;
 kind?:string;crit?:Crit;alertId?:string;critFlag?:boolean;attempts?:Attempt[];authorId?:string};
const modOf=(code:string):Mod=>/^(CT)$/i.test(code)?"CT":/^(US)$/i.test(code)?"US":/^(CR|DX|RF|MG|XA|DR|XR|PX|IO)$/i.test(code)?"XR":"OTHER";
const priOf=(p:string):Pri=>p==="STAT"?"Emergency":p==="ASAP"||p==="URGENT"?"Urgent":"Routine";
/** The drawn status from the service's own states. An order on the acquisition worklist is cleared for scanning: drawn "Ready". */
function drawnState(r:Row,ready:Set<string>):Drawn{
 if(r.cancelledAt)return "Cancelled";
 switch(r.lifecycleState){
  case "REQUESTED":return r.screeningState==="PENDING_REVIEW"?"Review":r.screeningState==="REVIEW_DECLINED"?"Returned":"To schedule";
  case "SCHEDULED":return ready.has(r.requestId)?"Ready":"Scheduled";
  case "ACQUIRED":return "To report";
  case "REPORTED":return "To verify";
  case "VERIFIED":return "Verified";
  default:return "To schedule";
 }
}
const critOf=(a:AlertRow):Crit=>a.status==="ACKNOWLEDGED"?"Acknowledged":(a.attempts??[]).some(x=>x.outcomeCode==="REACHED")?"Communicated":"Not communicated";
function ordersOf(l:Lists):Ord[]|null{
 if(!l.requests)return null;
 const ready=new Set((l.acquisition??[]).map(r=>r.requestId));
 const ver=new Map((l.verification??[]).map(v=>[v.requestId,v]));
 const alerts=new Map((l.alerts??[]).map(a=>[a.requestId,a]));
 return l.requests.map(r=>{const v=ver.get(r.requestId),a=alerts.get(r.requestId);
  return {id:r.requestId,acc:r.accessionNumber,patientId:r.patientId,exam:r.procedureDisplay||r.accessionNumber,mod:modOf(r.modalityCode),pri:priOf(r.priority),
   st:drawnState(r,ready),question:r.indication??"",screening:r.screeningState,at:r.requestedAt??r.createdAt??null,doctor:r.orderingPractitionerName??"",contrast:!!r.contrastRequired,
   kind:v?.kind,critFlag:v?.criticalFinding,authorId:v?.authorId,crit:a?critOf(a):undefined,alertId:a?.alertId,attempts:a?.attempts};});
}
const PRI:Record<Pri,number>={Emergency:0,Urgent:1,Routine:2};
const critOpen=(o:Ord)=>!!o.crit&&o.crit!=="Acknowledged";

/** The imaging role of this sign-in, from the job the server confirmed. A doctor opening My imaging results is the drawn ordering doctor. */
export type ImagingRole="reception"|"radiographer"|"sonographer"|"radiologist"|"head"|"doctor";
export const imagingRole=(profile:string|null|undefined):ImagingRole=>profile==="JOB-RADIOLOGIST-2"?"head":profile==="R19"||profile==="JOB-RADIOLOGIST"?"radiologist":profile==="R17"?"sonographer":profile==="R18"||profile==="JOB-RADIOGRAPHER"?"radiographer":"reception";

// ---------------- settings (drawn defaults; the second reader stays on) ----------------
type Settings={twoPerson:boolean;reviewerDiffers:boolean;ackByRequester:boolean;walkIn:boolean;payFirst:boolean;sonoPrelim:boolean;pacs:string;viewerUrl:string};
const SET_DEFAULT:Settings={twoPerson:true,reviewerDiffers:true,ackByRequester:false,walkIn:true,payFirst:false,sonoPrelim:true,pacs:"",viewerUrl:""};

// ---------------- the workspace: dialog, forms, documents, notice ----------------
type FieldT="text"|"select"|"check"|"area"|"number"|"date"|"time"|"file"|"note"|"url";
type Vals=Record<string,string|boolean|string[]>;
type Field={id:string;label:string;type?:FieldT;opts?:(string|[string,string])[];value?:string|boolean;req?:boolean;when?:(v:Vals)=>boolean};
type FormDef={title:string;fields:Field[];submit:string;icon:Icon;wide?:boolean;check?:(v:Vals)=>string|null|undefined;then?:(v:Vals)=>void};
type Box={kind:"form";def:FormDef}|{kind:"doc";doc:string;o?:Ord}|{kind:"find";q:string}|{kind:"notice";title:string};
type RecKind="Machine"|"Maint"|"QC"|"Badge"|"Item"|"Repeat"|"Tariff"|"Config";
type View={kind:"order";id:string}|{kind:"patient";id:string}|{kind:"rec";rec:RecKind}|null;
type Ctx={lang:Lang;w:WFn;role:ImagingRole;user:string|null;staffId:string|null;orders:Ord[]|null;lists:Lists;who:Record<string,PatientIdentity>;set:Settings;setSet:(s:Settings)=>void;
 form:(d:FormDef)=>void;doc:(kind:string,o?:Ord)=>void;find:(q:string)=>void;toast:(t:string)=>void;open:(v:View)=>void;view:View;resume:[ImagingPage|null,string]|null};
const WS=createContext<Ctx|null>(null);
const useWs=()=>useContext(WS)!;

function Workspace({profile,user,staffId=null,forceRole,children}:{profile:string|null;user:string|null;staffId?:string|null;forceRole?:ImagingRole;children:(c:Ctx,gate:Gate,reload:()=>void)=>ReactNode}){
 const [raw]=useShellLanguage();useFacilityProfile();
 const lang:Lang=raw==="fr"?"fr":"en";const w=wOf(lang);
 const role=forceRole??imagingRole(profile);
 const {lists,gate,load}=useImaging();
 const orders=useMemo(()=>ordersOf(lists),[lists]);
 const who=usePatientIdentities([...new Set((orders??[]).map(o=>o.patientId))]);
 const [box,setBox]=useState<Box|null>(null);
 const [note,setNote]=useState<string|null>(null);
 const [set,setSetRaw]=useState<Settings>(SET_DEFAULT);
 const [view,setView]=useState<View>(null);
 const [resume,setResume]=useState<Ctx["resume"]>(null);
 const timer=useRef<ReturnType<typeof setTimeout>>(undefined);
 const toast=useCallback((t:string)=>{setNote(t);clearTimeout(timer.current);timer.current=setTimeout(()=>setNote(null),3200);},[]);
 const ctx:Ctx={lang,w,role,user,staffId,orders,lists,who,set,
  setSet:s=>{setSetRaw(s);toast(NOT_CONNECTED[lang]);},
  form:def=>setBox({kind:"form",def}),doc:(doc,o)=>setBox({kind:"doc",doc,o}),find:q=>setBox({kind:"find",q}),toast,
  open:v=>{setBox(null);setView(v);if(v?.kind==="order")setResume([null,v.id]);if(typeof window!=="undefined")window.scrollTo(0,0);},view,resume};
 return <WS.Provider value={ctx}>
  {children(ctx,gate,()=>void load())}
  {box&&<Dialog box={box} onClose={()=>setBox(null)}/>}
  {note&&<div className={ix.toast} role="status">{note}</div>}
 </WS.Provider>;
}

function Dialog({box,onClose}:{box:Box;onClose:()=>void}){
 const c=useWs();const ref=useRef<HTMLDivElement>(null);
 useEffect(()=>{const el=ref.current;el?.querySelector<HTMLElement>("input,select,textarea,button:not([data-x])")?.focus();
  const k=(e:KeyboardEvent)=>{if(e.key==="Escape")onClose();};document.addEventListener("keydown",k);return ()=>document.removeEventListener("keydown",k);},[box,onClose]);
 const title=box.kind==="form"?box.def.title:box.kind==="doc"?c.w("Print preview","Aperçu avant impression"):box.kind==="find"?c.w("Results for “"+box.q+"”","Résultats pour « "+box.q+" »"):box.title;
 const wide=box.kind==="doc"||box.kind==="find"||(box.kind==="form"&&box.def.wide);
 return <div className={ix.veil} onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
  <div ref={ref} className={cx(ix.box,wide&&ix.wide)} role="dialog" aria-modal="true" aria-labelledby="imaging-box-title">
   <header className={ix.bh}><h2 id="imaging-box-title">{title}</h2><button type="button" data-x className={ix.x} onClick={onClose} aria-label={c.w("Close","Fermer")}><X aria-hidden="true"/></button></header>
   {box.kind==="form"?<FormBody def={box.def} onClose={onClose}/>:box.kind==="doc"?<Preview kind={box.doc} o={box.o}/>:box.kind==="find"?<FindResults q={box.q}/>:null}
  </div>
 </div>;
}

/** The drawing's form(): required fields, its own checks, then the notice. Nothing is saved. */
function FormBody({def,onClose}:{def:FormDef;onClose:()=>void}){
 const c=useWs();
 const [v,setV]=useState<Vals>(()=>Object.fromEntries(def.fields.filter(f=>f.type!=="note").map(f=>[f.id,f.type==="check"?!!f.value:f.type==="file"?[]:String(f.value??"")])));
 const [err,setErr]=useState(""),[bad,setBad]=useState<string|null>(null),[sent,setSent]=useState(false);
 const shown=def.fields.filter(f=>!f.when||f.when(v));
 const run=()=>{
  let e:string|null=null,b:string|null=null;
  for(const f of shown){if(f.type==="note")continue;const x=v[f.id];
   if(f.req&&(f.type==="check"?!x:f.type==="file"?!(x as string[]).length:!String(x).trim())){b??=f.id;e??=f.type==="check"?c.w("Confirm: "+f.label+".","Confirmez : "+f.label+"."):c.w(f.label+" is needed.",f.label+" : à renseigner.");}
   else if(f.type==="number"&&x!==""&&!(+x>=0)){b??=f.id;e??=c.w(f.label+" must be zero or more.",f.label+" : zéro ou plus.");}
  }
  e??=def.check?.(v)??null;
  setBad(b);setErr(e??"");if(e)return;
  if(def.then){def.then(v);return;}
  setSent(true);
 };
 const id=(f:Field)=>"imaging-f-"+f.id;
 return <>
  <div className={ix.form}>{shown.map(f=>{const l=f.label+(f.req?" *":"");const inv=bad===f.id?{"aria-invalid":true as const}:{};
   if(f.type==="note")return <p key={f.id} className={cx(ix.full,ix.note)}>{f.label}</p>;
   if(f.type==="check")return <label key={f.id} className={cx(ix.chk,ix.full)}><input id={id(f)} type="checkbox" checked={!!v[f.id]} disabled={sent} onChange={e=>setV({...v,[f.id]:e.target.checked})} {...inv}/> <span>{l}</span></label>;
   if(f.type==="select")return <label key={f.id}>{l}<select id={id(f)} value={String(v[f.id])} disabled={sent} onChange={e=>setV({...v,[f.id]:e.target.value})} {...inv}><option value="">{c.w("Choose…","Choisir…")}</option>
    {(f.opts??[]).map(o=>{const [a,b]=Array.isArray(o)?o:[o,o];return <option key={a} value={a}>{b}</option>;})}</select></label>;
   if(f.type==="area")return <label key={f.id} className={ix.full}>{l}<textarea id={id(f)} rows={3} value={String(v[f.id])} disabled={sent} onChange={e=>setV({...v,[f.id]:e.target.value})} {...inv}/></label>;
   if(f.type==="file")return <label key={f.id} className={ix.full}>{l}<input id={id(f)} type="file" multiple accept=".dcm,image/*" disabled={sent} onChange={e=>setV({...v,[f.id]:[...(e.target.files??[])].map(x=>x.name)})} {...inv}/></label>;
   return <label key={f.id}>{l}<input id={id(f)} type={f.type??"text"} value={String(v[f.id])} disabled={sent} min={f.type==="number"?0:undefined} step={f.type==="number"?"any":undefined} onChange={e=>setV({...v,[f.id]:e.target.value})} {...inv}/></label>;
  })}</div>
  <p className={ix.err} role="alert">{err}</p>
  {sent&&<p className={ix.notice} role="status">{NOT_CONNECTED[c.lang]}</p>}
  <div className={ix.rowLine}>{sent?<Btn primary icon={Check} label={c.w("Close","Fermer")} onClick={onClose}/>:<><Btn primary icon={def.icon} label={def.submit} onClick={run}/><Btn icon={X} label={c.w("Cancel","Annuler")} onClick={onClose}/></>}</div>
 </>;
}

function Btn({label,icon:I,onClick,primary,row}:{label:string;icon?:Icon;onClick:()=>void;primary?:boolean;row?:boolean}){
 return <button type="button" className={cx(primary?"button-primary":"button-secondary",row?css.rowBtn:css.btn)} onClick={onClick}>{I&&<I aria-hidden="true"/>}{label}</button>;
}
function Pill({tone,children}:{tone:string;children:ReactNode}){return <span className={cx(css.opill,(css as Record<string,string>)[tone])}>{children}</span>;}
function Kv({pairs}:{pairs:[string,ReactNode][]}){return <dl className={css.kv}>{pairs.map(([k,x])=><div key={k}><dt>{k}</dt><dd>{x===""||x==null?"—":x}</dd></div>)}</dl>;}
const when=(v:string|null|undefined)=>v?showTime(v):"—";

// ---------------- the drawn list (tabs with counts, search, sort, selected row, side, pages, charts) ----------------
type Act={label:string;icon:Icon;run:()=>void};
type Col<R>=[string,(r:R)=>ReactNode,(r:R)=>string|number];
type ListDef<R>={rows:R[]|null;notConnected?:boolean;cols:Col<R>[];key:(r:R)=>string;text:(r:R)=>string;tabs?:[string,(r:R)=>boolean][];act:(r:R)=>Act[];side:(r:R)=>ReactNode;emptySide?:ReactNode;after?:(all:R[])=>ReactNode;tools?:ReactNode};
function List<R>({d}:{d:ListDef<R>}){
 const c=useWs();const w=c.w;
 const [tab,setTab]=useState(0),[q,setQ]=useState(""),[sort,setSort]=useState<number|null>(null),[dir,setDir]=useState(1),[pg,setPg]=useState(1),[sel,setSel]=useState<string|null>(null);
 const all=d.rows??[];const tabs:[string,(r:R)=>boolean][]=[[w("All","Tout"),()=>true],...(d.tabs??[])];
 let rows=all.filter(tabs[Math.min(tab,tabs.length-1)][1]);const n=q.trim().toLowerCase();
 if(n)rows=rows.filter(r=>d.text(r).toLowerCase().includes(n));
 if(sort!=null)rows=rows.slice().sort((a,b)=>String(d.cols[sort][2](a)).localeCompare(String(d.cols[sort][2](b)),undefined,{numeric:true})*dir);
 const pages=Math.max(1,Math.ceil(rows.length/8)),at=Math.min(pg,pages);const picked=all.find(r=>d.key(r)===sel)??rows[0];
 const body=rows.slice((at-1)*8,at*8);
 return <>
  <div className={ix.tabs} role="group" aria-label={w("Status","Statut")}>{tabs.map(([l,f],i)=><button key={l} type="button" className={ix.tab} aria-pressed={tab===i} onClick={()=>{setTab(i);setPg(1);setSel(null);}}>{l} <b>{d.rows?all.filter(f).length:"—"}</b></button>)}</div>
  <div className={css.tools}>
   <label className={css.search}><Search aria-hidden="true"/><input value={q} placeholder={w("Search this list","Rechercher dans cette liste")} aria-label={w("Search this list","Rechercher dans cette liste")} onChange={e=>{setQ(e.target.value);setPg(1);}}/></label>
   <label className={ix.sortl}>{w("Sort","Trier")} <select className={css.select} value={sort??""} aria-label={w("Sort","Trier")} onChange={e=>setSort(e.target.value===""?null:+e.target.value)}><option value="">{w("As received","Ordre d'arrivée")}</option>{d.cols.map((col,i)=><option key={col[0]} value={i}>{col[0]}</option>)}</select></label>
   {d.tools}
  </div>
  <div className={css.split}>
   <div className={cx(css.card,css.flush)}>
    {d.rows===null&&!d.notConnected?<StateMessage kind="unavailable" lang={c.lang} message={w("This list could not be read. This does not mean it is empty.","Cette liste n'a pas pu être lue. Cela ne signifie pas qu'elle est vide.")}/>:
    <div className={ix.scroll}><table className={cx("list-rows",ix.list)}><thead><tr>{d.cols.map((col,i)=><th key={col[0]} scope="col"><button type="button" className={ix.sortBtn} onClick={()=>{setDir(sort===i?-dir:1);setSort(i);}}>{col[0]} {sort===i?(dir>0?<ChevronUp aria-hidden="true"/>:<ChevronDown aria-hidden="true"/>):<ArrowUpDown aria-hidden="true"/>}</button></th>)}<th scope="col">{w("Action","Action")}</th></tr></thead>
     <tbody>{body.length?body.map(r=>{const k=d.key(r);return <tr key={k} className={cx(ix.row,picked&&d.key(picked)===k&&ix.sel)} onClick={()=>setSel(k)}>
      {d.cols.map(col=><td key={col[0]} data-l={col[0]}>{col[1](r)}</td>)}
      <td className={ix.act} onClick={e=>e.stopPropagation()}>{d.act(r).map(a=><Btn key={a.label} row icon={a.icon} label={a.label} onClick={a.run}/>)}</td></tr>;})
      :<tr><td colSpan={d.cols.length+1} className={ix.empty}>{d.notConnected?LIST_NOT_CONNECTED[c.lang]:n||tab?w("Nothing matches this filter.","Rien ne correspond à ce filtre."):w("Nothing waiting.","Rien en attente.")}</td></tr>}</tbody></table></div>}
    <div className={ix.pager}><span>{rows.length?w(`Showing ${(at-1)*8+1}–${Math.min(at*8,rows.length)} of ${rows.length}`,`${(at-1)*8+1}–${Math.min(at*8,rows.length)} sur ${rows.length}`):w("0 records","0 enregistrement")}</span>
     <span>{Array.from({length:pages},(_,i)=><button key={i} type="button" className={ix.pageBtn} aria-current={at===i+1?"page":undefined} aria-label={w("Page ","Page ")+(i+1)} onClick={()=>setPg(i+1)}>{i+1}</button>)}</span></div>
   </div>
   <aside className={cx(css.card,css.side)}>{picked?d.side(picked):d.emptySide??<p>{w("Select a row to see it here.","Sélectionnez une ligne pour l'afficher ici.")}</p>}</aside>
  </div>
  {d.after?.(all)}
 </>;
}
const counts=<T,>(rows:T[],f:(r:T)=>string):[string,number][]=>{const m=new Map<string,number>();rows.forEach(r=>{const k=f(r);m.set(k,(m.get(k)??0)+1);});return [...m];};
const RING=["var(--navy)","var(--nav-selected-bg)","var(--chart-sky)","var(--chart-gold)","var(--danger)","var(--muted)"];
function Ring({title,data,id}:{title:string;data:[string,number][];id:string}){
 const tot=data.reduce((s,x)=>s+x[1],0)||1;let a=0;
 return <Card id={id} icon={ChartColumn} title={title}><div className={ix.ring}><svg viewBox="0 0 42 42" role="img" aria-label={title}>{data.length?data.map(([k,n],i)=>{const p=n/tot*100,o=25-a;a+=p;
  return <circle key={k} cx="21" cy="21" r="15.9" fill="none" stroke={RING[i%RING.length]} strokeWidth="6" strokeDasharray={`${p} ${100-p}`} strokeDashoffset={o}/>;}):<circle cx="21" cy="21" r="15.9" fill="none" stroke="var(--border)" strokeWidth="6"/>}</svg>
  <ul>{data.map(([k,n],i)=><li key={k}><i style={{background:RING[i%RING.length]}}/>{k}: {n}</li>)}</ul></div></Card>;
}
const BarsCard=({title,data,id}:{title:string;data:[string,number][];id:string})=><Card id={id} icon={ChartColumn} title={title}><Bars label={title} data={data}/></Card>;

// ---------------- order words, columns, next step ----------------
function useOrderKit(){
 const c=useWs();const {w,lang,role}=c;
 const st=(o:Ord)=><>{<Pill tone={STATUS_TONE[o.st]}>{STATUS[lang][o.st]}</Pill>}{o.kind==="AMENDMENT"&&<> <Pill tone="warn">{w("Amendment","Rectificatif")}</Pill></>}</>;
 const pri=(o:Ord)=><Pill tone={PRIORITY_TONE[o.pri]}>{PRIORITY[lang][o.pri]}</Pill>;
 const who=(o:Ord)=>{const p=c.who[o.patientId];const sex=p?.sex==="female"||p?.sex==="F"?w("Female","Féminin"):p?.sex==="male"||p?.sex==="M"?w("Male","Masculin"):w("Not recorded","Non renseigné");
  return <span><b>{p?.loading?w("Loading name…","Chargement du nom…"):p?.name??w("Name not known","Nom inconnu")}</b><small className={css.sub}>{recordNumber(o.patientId)} · {sex}{p?.age!=null?" · "+p.age+" "+w("y","ans"):""}</small></span>;};
 const pname=(o:Ord)=>c.who[o.patientId]?.name??recordNumber(o.patientId);
 const mod=(o:Ord)=>MODALITY[lang][o.mod];
 const can=(...r:ImagingRole[])=>r.includes(role);
 const mine=(o:Ord)=>role==="sonographer"?o.mod==="US":role==="radiographer"?o.mod!=="US":true;
 const F=useForms();
 type N=[string,Icon,(o:Ord)=>void];
 const next=(o:Ord):N|null=>{
  if(critOpen(o)&&o.crit==="Not communicated"&&can("radiologist","head"))return [w("Record call","Noter l'appel"),Phone,F.critCall];
  if(critOpen(o)&&o.crit==="Communicated"&&can("doctor"))return [w("Acknowledge","Accuser réception"),CheckCheck,F.critAck];
  if(o.st==="New"&&can("radiologist","head"))return [w("Vet order","Valider la demande"),ClipboardCheck,F.vet];
  if(o.st==="Returned"&&can("doctor"))return [w("Answer and resend","Répondre et renvoyer"),Send,F.resend];
  if(o.st==="To schedule"&&can("reception","head"))return [w("Schedule","Programmer"),CalendarPlus,F.sched];
  if(o.st==="Scheduled"&&can("reception","radiographer","sonographer")&&mine(o))return [w("Check in","Enregistrer l'arrivée"),DoorOpen,F.arrive];
  if(o.st==="Arrived"&&can("radiographer","sonographer")&&mine(o))return [w("Safety screening","Questionnaire de sécurité"),ShieldCheck,F.screen];
  if(o.st==="Review"&&can("radiologist","head"))return [w("Review screening","Revoir le questionnaire"),ShieldHalf,F.review];
  if(o.st==="Ready"&&can("radiographer","sonographer")&&mine(o))return [w("Record scan","Enregistrer l'examen réalisé"),ScanLine,F.acquire];
  if(o.st==="To report"&&can("radiologist","sonographer")&&(role!=="sonographer"||o.mod==="US"))return [o.mod==="US"&&role==="sonographer"?w("Measure and draft","Mesurer et rédiger"):w("Write report","Rédiger le compte rendu"),FilePen,F.report];
  if(o.st==="Draft"&&can("radiologist","sonographer")&&(role!=="sonographer"||o.mod==="US"))return [w("Finish report","Terminer le compte rendu"),FilePen,F.report];
  if(o.st==="To verify"&&can("radiologist","head"))return [w("Verify","Vérifier"),Signature,F.verify];
  if(o.st==="Verified"&&o.crit!=="Not communicated"&&can("reception","radiologist","head"))return [w("Release","Remettre"),Send,F.release];
  if(o.st==="Released"&&can("doctor"))return [w("Confirm receipt","Confirmer la réception"),CheckCheck,F.ack];
  return null;
 };
 const acts=(o:Ord):Act[]=>{const n=next(o);return [...(n?[{label:n[0],icon:n[1],run:()=>n[2](o)}]:[]),
  ...(o.st==="To verify"&&n&&n[2]!==F.verify&&can("radiologist","head")?[{label:w("Verify","Vérifier"),icon:Signature,run:()=>F.verify(o)}]:[]),
  {label:w("Open","Ouvrir"),icon:Eye,run:()=>c.open({kind:"order",id:o.id})}];};
 const orderCol:Col<Ord>=[w("Order","Demande"),o=><span><b>{o.acc}</b><small className={css.sub}>{when(o.at)}</small></span>,o=>o.acc];
 const patientCol:Col<Ord>=[w("Patient","Patient"),who,pname];
 const examCol:Col<Ord>=[w("Examination","Examen"),o=><span>{o.exam}<small className={css.sub}>{mod(o)}</small></span>,o=>o.exam];
 const priCol:Col<Ord>=[w("Priority","Priorité"),pri,o=>PRI[o.pri]];
 const slotCol:Col<Ord>=[w("Slot","Créneau"),()=>"—",()=>""];
 const stCol:Col<Ord>=[w("Status","Statut"),st,o=>o.st];
 const side=(o:Ord)=><>
  <h2>{pname(o)}</h2><p>{o.acc} · {o.exam}</p><p className={css.pills}>{st(o)} {pri(o)}</p>
  {critOpen(o)&&<div className={css.crit}><TriangleAlert aria-hidden="true"/>{w("Critical finding","Résultat critique")}: {CRIT[lang][o.crit!].toLowerCase()}</div>}
  <Kv pairs={[[w("Question","Question"),o.question],[w("Ordered by","Demandé par"),o.doctor],[w("Slot","Créneau"),o.st==="To schedule"?w("Not scheduled","Non programmé"):"—"],
   [w("Safety","Sécurité"),o.screening==="PENDING_REVIEW"?w("Needs radiologist review","À revoir par le radiologue"):o.screening==="CLEARED"||o.screening==="REVIEW_APPROVED"?w("Cleared","Validé"):w("Not yet screened","Questionnaire pas encore fait")],
   [w("Payment","Paiement"),w("Not connected yet","Pas encore relié")]]}/>
  <div className={ix.rowCol}>{acts(o).map((a,i)=><Btn key={a.label} primary={i===0} icon={a.icon} label={a.label} onClick={a.run}/>)}</div>
 </>;
 const text=(o:Ord)=>[o.acc,recordNumber(o.patientId),pname(o),o.exam,STATUS[lang][o.st],PRIORITY[lang][o.pri],o.doctor].join(" ");
 return {c,w,lang,role,st,pri,who,pname,mod,can,mine,next,acts,orderCol,patientCol,examCol,priCol,slotCol,stCol,side,text,F};
}

// ---------------- every drawn form ----------------
const ECHO:Record<string,[string,string,string,string][]>={
 Obstetric:[["Number of fetuses","Nombre de fœtus","",""],["Presentation","Présentation","",""],["Fetal heart rate","Fréquence cardiaque fœtale","bpm","bpm"],["Biparietal diameter","Diamètre bipariétal","mm","mm"],["Head circumference","Périmètre céphalique","mm","mm"],["Abdominal circumference","Périmètre abdominal","mm","mm"],["Femur length","Longueur fémorale","mm","mm"],["Estimated gestational age","Âge gestationnel estimé","weeks","semaines"],["Estimated fetal weight","Poids fœtal estimé","g","g"],["Placenta position","Position du placenta","",""],["Amniotic fluid index","Index de liquide amniotique","cm","cm"]],
 Abdominal:[["Liver span","Flèche hépatique","mm","mm"],["Gallbladder wall","Paroi vésiculaire","mm","mm"],["Common bile duct","Voie biliaire principale","mm","mm"],["Right kidney length","Longueur du rein droit","mm","mm"],["Left kidney length","Longueur du rein gauche","mm","mm"],["Spleen length","Longueur de la rate","mm","mm"],["Aorta diameter","Diamètre de l'aorte","mm","mm"],["Free fluid","Épanchement libre","",""]],
 "Cardiac echo":[["LV end-diastolic diameter","Diamètre télédiastolique du VG","mm","mm"],["LV end-systolic diameter","Diamètre télésystolique du VG","mm","mm"],["Ejection fraction","Fraction d'éjection","%","%"],["Septal thickness","Épaisseur septale","mm","mm"],["Left atrium","Oreillette gauche","mm","mm"],["TAPSE","TAPSE","mm","mm"],["Aortic valve","Valve aortique","",""],["Mitral valve","Valve mitrale","",""],["Pericardium","Péricarde","",""]],
 "Small parts":[["Right lobe / side","Lobe ou côté droit","mm","mm"],["Left lobe / side","Lobe ou côté gauche","mm","mm"],["Isthmus","Isthme","mm","mm"],["Nodules counted","Nodules comptés","",""],["Largest nodule","Plus grand nodule","mm","mm"],["Vascularity","Vascularisation","",""]],
 Doppler:[["Side examined","Côté examiné","",""],["Common femoral vein","Veine fémorale commune","",""],["Femoral vein","Veine fémorale","",""],["Popliteal vein","Veine poplitée","",""],["Calf veins","Veines du mollet","",""],["Flow with augmentation","Flux à la manœuvre","",""],["Reflux time","Durée du reflux","s","s"]]};
const ECHO_FR:Record<string,string>={Obstetric:"Obstétrique",Abdominal:"Abdominale","Cardiac echo":"Échocardiographie","Small parts":"Parties molles",Doppler:"Doppler"};
const TIMES=["08:00","08:30","09:00","09:30","10:00","10:30","11:00","11:30","14:00","14:30","15:00","15:30"];
function useForms(){
 const c=useWs();const {w,lang,set}=c;
 const pick=(en:string[],fr:string[]):[string,string][]=>en.map((e,i)=>[e,lang==="fr"?fr[i]:e]);
 const pri=pick(["Routine","Urgent","Emergency"],[PRIORITY.fr.Routine,PRIORITY.fr.Urgent,PRIORITY.fr.Emergency]);
 const reasons=pick(["Patient moved","Wrong positioning","Under-exposed","Over-exposed","Artefact","Contrast timing"],["Patient a bougé","Mauvais positionnement","Sous-exposé","Surexposé","Artefact","Temps d'injection"]);
 const pn=(o:Ord)=>c.who[o.patientId]?.name??recordNumber(o.patientId);
 const notConnectedOpts:[string,string][]=[];
 const f=(d:FormDef)=>c.form(d);
 return {
  neworder:()=>{const doc=c.role==="doctor";f({title:doc?w("New imaging order","Nouvelle demande d'imagerie"):w("Register an order (paper request or walk-in)","Enregistrer une demande (bon papier ou sans rendez-vous)"),icon:Send,submit:w("Send order","Envoyer la demande"),
   fields:[{id:"p",label:w("Patient","Patient"),type:"select",opts:[...new Map((c.orders??[]).map(o=>[o.patientId,[o.patientId,pn(o)+" · "+recordNumber(o.patientId)] as [string,string]])).values()],req:true},
    {id:"exam",label:w("Examination","Examen"),type:"select",opts:[...new Set((c.orders??[]).map(o=>o.exam))],req:true},{id:"pr",label:w("Priority","Priorité"),type:"select",opts:pri,req:true},
    ...(doc?[]:[{id:"doctor",label:w("Ordering doctor","Médecin prescripteur"),type:"text" as FieldT,req:true}]),{id:"contrast",label:w("Contrast required","Produit de contraste nécessaire"),type:"check"},
    {id:"q",label:w("Clinical question","Renseignement clinique"),type:"area",req:true}],
   check:x=>{const pt=c.who[String(x.p)];const ex=(c.orders??[]).find(o=>o.exam===x.exam);if(ex&&/obstetric|obst/i.test(ex.exam)&&(pt?.sex==="male"||pt?.sex==="M"))return w("An obstetric ultrasound is for a female patient.","Une échographie obstétricale concerne une patiente.");return (c.orders??[]).some(o=>o.patientId===x.p&&o.exam===x.exam&&["New","To schedule","Scheduled"].includes(o.st))?w("An open order for this patient and examination already exists.","Une demande ouverte existe déjà pour ce patient et cet examen."):null;}});},
  vet:(o:Ord)=>f({title:w("Vet and set protocol: ","Valider et fixer le protocole : ")+o.acc,icon:Check,submit:w("Save decision","Enregistrer la décision"),fields:[{id:"n",label:o.question||"—",type:"note"},
   {id:"dec",label:w("Decision","Décision"),type:"select",opts:pick(["Accept","Return to doctor"],["Accepter","Renvoyer au médecin"]),req:true},
   {id:"protocol",label:w("Protocol","Protocole"),type:"select",opts:[w("Standard ","Protocole standard ")+o.exam+w(" protocol","")]},{id:"pr",label:w("Priority","Priorité"),type:"select",opts:pri,value:o.pri,req:true},
   {id:"contrast",label:w("Contrast required","Produit de contraste nécessaire"),type:"check",value:o.contrast},{id:"note",label:w("Note or reason for return","Note ou motif du renvoi"),type:"area"}],
   check:x=>x.dec==="Accept"?(!x.protocol?w("Choose the protocol.","Choisissez le protocole."):null):!String(x.note).trim()?w("Give the reason for returning the order.","Donnez le motif du renvoi."):null}),
  resend:(o:Ord)=>f({title:w("Answer and resend ","Répondre et renvoyer ")+o.acc,icon:Send,submit:w("Resend","Renvoyer"),fields:[{id:"q",label:w("Clinical question","Renseignement clinique"),type:"area",value:o.question,req:true},{id:"note",label:w("Answer to imaging","Réponse à l'imagerie"),type:"area",req:true}]}),
  sched:(o:Ord)=>f({title:w("Schedule ","Programmer ")+o.acc,icon:CalendarPlus,submit:w("Book slot","Réserver le créneau"),fields:[{id:"machine",label:w("Room and machine","Salle et appareil"),type:"select",opts:notConnectedOpts,req:true},
   {id:"date",label:w("Date","Date"),type:"date",value:facilityToday(),req:true},{id:"time",label:w("Time","Heure"),type:"select",opts:TIMES,req:true},{id:"told",label:w("Preparation explained to the patient","Préparation expliquée au patient"),type:"check",req:true}],
   check:x=>String(x.date)<facilityToday()?w("Choose today or later.","Choisissez aujourd'hui ou plus tard."):null}),
  noshow:(o:Ord)=>f({title:w("Patient did not come","Patient absent"),icon:UserOff,submit:w("Mark no show","Marquer absent"),fields:[{id:"note",label:w("What was tried (call, message)","Ce qui a été tenté (appel, message)"),type:"area",req:true}]}),
  arrive:(o:Ord)=>{const p=c.who[o.patientId];f({title:w("Arrival and identity check: ","Arrivée et vérification d'identité : ")+o.acc,icon:DoorOpen,submit:w("Check in","Enregistrer l'arrivée"),fields:[
   {id:"n",label:`${pn(o)} · ${recordNumber(o.patientId)}${p?.age!=null?" · "+p.age+w(" years"," ans"):""}`,type:"note"},
   {id:"id1",label:w("Patient said their full name and it matches","Le patient a dit son nom complet et il correspond"),type:"check",req:true},
   {id:"id2",label:w("Date of birth or age matches","La date de naissance ou l'âge correspond"),type:"check",req:true},
   {id:"id3",label:w("Examination and side confirmed with the patient","Examen et côté confirmés avec le patient"),type:"check",req:true},
   {id:"prep",label:w("Preparation followed","Préparation respectée"),type:"select",opts:pick(["Yes","No","Not needed"],["Oui","Non","Non nécessaire"]),req:true}],
   check:()=>set.payFirst&&o.pri!=="Emergency"?w("Payment is required before the scan (hospital setting).","Le paiement est exigé avant l'examen (paramètre de l'hôpital)."):null});},
  screen:(o:Ord)=>{const p=c.who[o.patientId];const fem=p?.sex==="female"||p?.sex==="F";const preg=fem&&p?.age!=null&&p.age>=10&&p.age<=55&&o.mod!=="US";
   f({title:w("Safety screening: ","Questionnaire de sécurité : ")+o.acc,icon:ShieldCheck,submit:w("Save screening","Enregistrer le questionnaire"),fields:[
    ...(preg?[{id:"preg",label:w("Pregnancy","Grossesse"),type:"select" as FieldT,opts:pick(["Not pregnant (declared)","Not pregnant (test negative)","Pregnant","Unsure"],["Pas enceinte (déclaré)","Pas enceinte (test négatif)","Enceinte","Incertain"]),req:true}]
     :[{id:"n",label:w("Pregnancy question not applicable to this patient and examination.","Question de grossesse sans objet pour ce patient et cet examen."),type:"note" as FieldT}]),
    {id:"allergy",label:w("Allergy (contrast, drugs, latex)","Allergie (contraste, médicaments, latex)"),type:"select",opts:pick(["None known","Contrast allergy","Other allergy"],["Aucune connue","Allergie au contraste","Autre allergie"]),req:true},
    ...(o.contrast?[{id:"prior",label:w("Previous reaction to contrast","Réaction antérieure au contraste"),type:"select" as FieldT,opts:pick(["No","Yes"],["Non","Oui"]),req:true},
     {id:"creat",label:w("Creatinine (µmol/L)","Créatinine (µmol/L)"),type:"number" as FieldT,req:true},{id:"cdate",label:w("Date of that result","Date de ce résultat"),type:"date" as FieldT,value:facilityToday(),req:true},
     {id:"kidney",label:w("Known kidney disease or diabetes on metformin","Maladie rénale connue ou diabète sous metformine"),type:"select" as FieldT,opts:pick(["No","Yes"],["Non","Oui"]),req:true},
     {id:"consent",label:w("Contrast consent signed by patient or guardian","Consentement au contraste signé par le patient ou le tuteur"),type:"check" as FieldT,req:true}]
     :[{id:"n2",label:w("No contrast planned: renal result not needed.","Pas de contraste prévu : bilan rénal non nécessaire."),type:"note" as FieldT}]),
    {id:"result",label:w("Screening result","Résultat du questionnaire"),type:"select",opts:pick(["Cleared","Needs radiologist review"],["Validé","À revoir par le radiologue"]),req:true}],
    check:x=>{const risk=x.preg==="Pregnant"||x.preg==="Unsure"||x.allergy==="Contrast allergy"||x.prior==="Yes"||x.kidney==="Yes";return risk&&x.result==="Cleared"?w("A risk was declared: send it to the radiologist for review.","Un risque a été déclaré : envoyez-le au radiologue pour revue."):null;}});},
  review:(o:Ord)=>f({title:w("Screening review: ","Revue du questionnaire : ")+o.acc,icon:ShieldHalf,submit:w("Record decision","Enregistrer la décision"),fields:[{id:"n",label:w("The screening answers are read from the imaging service.","Les réponses du questionnaire sont lues dans le service d'imagerie."),type:"note"},
   {id:"dec",label:w("Decision","Décision"),type:"select",opts:pick(["Approve","Decline"],["Approuver","Refuser"]),req:true},{id:"note",label:w("Reason and precautions","Motif et précautions"),type:"area",req:true}],
   check:()=>set.reviewerDiffers&&c.user&&o.doctor&&o.doctor===c.user?w("The reviewer cannot be the person who ordered.","Le relecteur ne peut pas être le prescripteur."):null}),
  acquire:(o:Ord)=>f({title:w("Record scan: ","Enregistrer l'examen réalisé : ")+o.acc,icon:ScanLine,wide:true,submit:w("Save scan","Enregistrer l'examen"),fields:[
   {id:"machine",label:w("Machine used","Appareil utilisé"),type:"select",opts:notConnectedOpts,req:true},{id:"idok",label:w("I checked the patient's identity again at the machine","J'ai revérifié l'identité du patient à l'appareil"),type:"check",req:true},
   {id:"outcome",label:w("Outcome","Résultat"),type:"select",opts:pick(["Completed","Partial"],["Complet","Partiel"]),req:true},{id:"series",label:w("Number of series","Nombre de séries"),type:"number",value:"1",req:true},
   {id:"images",label:w("Number of images","Nombre d'images"),type:"number",req:true},{id:"files",label:w("Attach images","Joindre les images"),type:"file"},
   ...(o.mod==="CT"?[{id:"ctdi",label:"CTDIvol (mGy)",type:"number" as FieldT,req:true},{id:"dlp",label:w("DLP (mGy·cm)","PDL (mGy·cm)"),type:"number" as FieldT,req:true}]
    :o.mod==="US"?[{id:"n",label:w("Ultrasound: no radiation dose.","Échographie : pas de dose de rayonnement."),type:"note" as FieldT}]:[{id:"dap",label:w("Dose-area product (Gy·cm²)","Produit dose-surface (Gy·cm²)"),type:"number" as FieldT,req:true}]),
   ...(o.contrast?[{id:"cagent",label:w("Contrast agent","Produit de contraste"),type:"select" as FieldT,opts:notConnectedOpts,req:true},{id:"cvol",label:w("Volume given (mL)","Volume injecté (mL)"),type:"number" as FieldT,req:true},
    {id:"react",label:w("Reaction observed","Réaction observée"),type:"select" as FieldT,opts:pick(["None","Mild","Severe"],["Aucune","Légère","Sévère"]),req:true}]:[]),
   {id:"used",label:w("Consumable used","Consommable utilisé"),type:"select",opts:notConnectedOpts},{id:"rej",label:w("Rejected / repeated images","Images rejetées ou refaites"),type:"number",value:"0"},
   {id:"why",label:w("Reason for rejects","Motif des rejets"),type:"select",opts:reasons}],
   check:x=>!(+x.images>0)?w("Give the number of images.","Donnez le nombre d'images."):+x.rej>0&&!x.why?w("Give the reason for the rejected images.","Donnez le motif des images rejetées."):null}),
  report:(o:Ord)=>{const us=o.mod==="US";const groups=Object.keys(ECHO);
   f({title:(us?w("Echography measurements and report: ","Mesures et compte rendu d'échographie : "):w("Report: ","Compte rendu : "))+o.acc,icon:Signature,wide:true,submit:w("Save report","Enregistrer le compte rendu"),fields:[
    ...(us?[{id:"group",label:w("Echography type","Type d'échographie"),type:"select" as FieldT,opts:groups.map(g=>[g,lang==="fr"?ECHO_FR[g]:g] as [string,string]),req:true},
     ...groups.flatMap(g=>ECHO[g].map((m,i)=>({id:"m"+g+i,label:(lang==="fr"?m[1]:m[0])+(m[2]?` (${lang==="fr"?m[3]:m[2]})`:""),type:"text" as FieldT,when:(v:Vals)=>v.group===g})))]:[]),
    {id:"tpl",label:w("Report template","Modèle de compte rendu"),type:"select",opts:[w("General ","Compte rendu général ")+MODALITY[lang][o.mod]+w(" report","")],req:true},
    {id:"technique",label:w("Technique","Technique"),type:"area",value:o.exam+w(" performed with standard technique."," réalisé selon la technique standard."),req:true},
    {id:"findings",label:w("Findings","Résultats"),type:"area",req:true},{id:"impression",label:w("Impression","Conclusion"),type:"area",req:true},
    {id:"comparison",label:w("Comparison","Comparaison"),type:"area",value:w("No earlier study.","Pas d'examen antérieur.")},
    {id:"crit",label:w("Critical finding: the doctor must be telephoned","Résultat critique : le médecin doit être appelé"),type:"check"},
    {id:"send",label:set.twoPerson?w("Sign and send for verification (leave unticked to keep a draft)","Signer et envoyer pour vérification (laisser décoché pour garder un brouillon)"):w("Sign the report (leave unticked to keep a draft)","Signer le compte rendu (laisser décoché pour garder un brouillon)"),type:"check"}]});},
  verify:(o:Ord)=>f({title:w("Verify report: ","Vérifier le compte rendu : ")+o.acc,icon:Signature,submit:w("Verify and sign","Vérifier et signer"),fields:[
   {id:"n",label:w("The impression and its author are read from the imaging service.","La conclusion et son auteur sont lus dans le service d'imagerie."),type:"note"},
   {id:"read",label:w("I have reviewed the images and the report","J'ai relu les images et le compte rendu"),type:"check",req:true}],
   check:()=>set.twoPerson&&c.staffId&&o.authorId===c.staffId?w("You wrote this report. The hospital setting requires a different person to verify it.","Vous avez rédigé ce compte rendu. Le paramètre de l'hôpital exige qu'une autre personne le vérifie."):null}),
  ret:(o:Ord)=>f({title:w("Return to author","Renvoyer à l'auteur"),icon:Undo2,submit:w("Return","Renvoyer"),fields:[{id:"why",label:w("Reason for return","Motif du renvoi"),type:"area",req:true}]}),
  amend:(o:Ord)=>f({title:w("Change a verified report: ","Modifier un compte rendu vérifié : ")+o.acc,icon:FilePlus,submit:w("Start","Commencer"),fields:[
   {id:"n",label:w("The verified version is never edited. A new version is written and verified.","La version vérifiée n'est jamais modifiée. Une nouvelle version est rédigée et vérifiée."),type:"note"},
   {id:"kind",label:w("Type","Type"),type:"select",opts:pick(["Addendum","Amendment"],["Addendum","Rectificatif"]),req:true},{id:"reason",label:w("Reason","Motif"),type:"area",req:true}]}),
  critCall:(o:Ord)=>f({title:w("Critical finding call: ","Appel pour résultat critique : ")+o.acc,icon:Phone,submit:w("Record communication","Enregistrer la communication"),fields:[
   {id:"to",label:w("Person told","Personne informée"),type:"text",value:o.doctor,req:true},{id:"method",label:w("Method","Moyen"),type:"select",opts:pick(["Telephone","In person","Staff app message"],["Téléphone","En personne","Message dans l'application du personnel"]),req:true},
   {id:"time",label:w("Time","Heure"),type:"time",value:new Date().toTimeString().slice(0,5),req:true},{id:"readback",label:w("The person read the finding back","La personne a relu le résultat"),type:"check",req:true},
   {id:"note",label:w("Words said","Paroles dites"),type:"area",req:true}]}),
  critAck:(o:Ord)=>f({title:w("Acknowledge critical finding: ","Accuser réception du résultat critique : ")+o.acc,icon:CheckCheck,submit:w("Acknowledge","Accuser réception"),fields:[
   {id:"ok",label:w("I received this critical finding and will act on it","J'ai reçu ce résultat critique et j'agirai"),type:"check",req:true},{id:"plan",label:w("Action taken","Action entreprise"),type:"area",req:true}],
   check:()=>set.ackByRequester&&o.doctor&&c.user!==o.doctor?w("Only the ordering doctor may acknowledge.","Seul le médecin prescripteur peut accuser réception."):null}),
  release:(o:Ord)=>{if(o.crit==="Not communicated"){c.toast(w("Record the critical finding call before release.","Notez l'appel du résultat critique avant la remise."));return;}
   f({title:w("Release results: ","Remettre les résultats : ")+o.acc,icon:Send,submit:w("Release","Remettre"),fields:[
   {id:"n",label:w("Payment: not connected yet. The doctor receives the result even if payment is outstanding.","Paiement : pas encore relié. Le médecin reçoit le résultat même si le paiement est en attente."),type:"note"},
   {id:"to",label:w("Release to","Remettre à"),type:"select",opts:pick(["Ordering doctor","Ordering doctor and patient","Ordering doctor and patient's representative"],["Médecin prescripteur","Médecin prescripteur et patient","Médecin prescripteur et représentant du patient"]),req:true},
   {id:"collector",label:w("Name of the person collecting (patient copy)","Nom de la personne qui retire (copie du patient)"),type:"text",value:c.who[o.patientId]?.name??""},
   {id:"idok",label:w("Identity of the collector checked","Identité de la personne vérifiée"),type:"check",req:true}]});},
  ack:(o:Ord)=>f({title:w("Confirm receipt of the report","Confirmer la réception du compte rendu"),icon:CheckCheck,submit:w("Confirm","Confirmer"),fields:[{id:"ok",label:w("I have read the verified report","J'ai lu le compte rendu vérifié"),type:"check",req:true}]}),
  cancel:(o:Ord)=>f({title:w("Cancel ","Annuler ")+o.acc,icon:Ban,submit:w("Cancel order","Annuler la demande"),fields:[{id:"why",label:w("Reason","Motif"),type:"area",req:true}],
   check:()=>["To report","Draft","To verify","Verified","Released"].includes(o.st)?w("Images exist: it cannot be cancelled.","Des images existent : la demande ne peut pas être annulée."):null}),
  reject:(o:Ord)=>f({title:w("Repeat or reject: ","Reprise ou rejet : ")+o.acc,icon:Repeat,submit:w("Log it","Enregistrer"),fields:[{id:"reason",label:w("Reason","Motif"),type:"select",opts:reasons,req:true},{id:"note",label:w("Note","Note"),type:"area"}]}),
  attach:(o:Ord)=>f({title:w("Attach images to ","Joindre des images à ")+o.acc,icon:Paperclip,submit:w("Attach","Joindre"),fields:[{id:"files",label:w("Image files from the machine","Fichiers d'images de l'appareil"),type:"file"},{id:"n",label:w("Number of images","Nombre d'images"),type:"number",value:"1",req:true}],
   check:x=>!+x.n?w("Give the number of images.","Donnez le nombre d'images."):null}),
  tocashier:()=>c.toast(NOT_CONNECTED[lang]),
  wo:()=>f({title:w("Update work order","Mettre à jour le bon de travail"),icon:ClipboardCheck,submit:w("Save","Enregistrer"),fields:[{id:"st",label:w("State","État"),type:"select",opts:pick(["Open","Planned","Closed"],["Ouvert","Planifié","Clos"]),req:true},
   {id:"note",label:w("Work done or next step","Travail fait ou prochaine étape"),type:"area",req:true},{id:"back",label:w("Return the machine to service","Remettre l'appareil en service"),type:"check"}]}),
  qc:()=>f({title:w("Quality check: ","Contrôle qualité : ")+"—",icon:ClipboardCheck,submit:w("Record","Enregistrer"),fields:[{id:"res",label:w("Result","Résultat"),type:"select",opts:pick(["Passed","Failed"],["Conforme","Non conforme"]),req:true},
   {id:"value",label:w("Measured values or observation","Valeurs mesurées ou observation"),req:true},{id:"note",label:w("Action if failed","Action en cas d'échec"),type:"area"}],
   check:x=>x.res==="Failed"&&!String(x.note).trim()?w("Say what was done about the failure.","Dites ce qui a été fait après l'échec."):null}),
  mstate:()=>f({title:w("Change state of ","Changer l'état de ")+"—",icon:ToggleLeft,submit:w("Save","Enregistrer"),fields:[{id:"st",label:w("State","État"),type:"select",opts:pick(["In service","Restricted","Out of service"],["En service","Usage restreint","Hors service"]),req:true},{id:"why",label:w("Reason","Motif"),type:"area",req:true}]}),
  badgesend:()=>c.toast(NOT_CONNECTED[lang]),
  rnote:()=>f({title:w("Review note","Note de revue"),icon:MessageSquare,submit:w("Save","Enregistrer"),fields:[{id:"n",label:w("Note","Note"),type:"area",req:true}]}),
  tchange:()=>f({title:w("Ask finance for a price change","Demander aux finances un changement de prix"),icon:MessageSquare,submit:w("Send to finance","Envoyer aux finances"),fields:[{id:"p",label:w("Proposed cash price (FCFA)","Prix comptant proposé (FCFA)"),type:"number",req:true},{id:"why",label:w("Reason","Motif"),type:"area",req:true}]}),
  decide:()=>f({title:w("Approve ","Approuver ")+"—",icon:CheckCheck,submit:w("Save","Enregistrer"),fields:[{id:"d",label:w("Decision","Décision"),type:"select",opts:pick(["Approve","Reject"],["Approuver","Rejeter"]),req:true},{id:"note",label:w("Note","Note"),type:"area"}]}),
  retire:()=>f({title:w("Retire ","Retirer ")+"—",icon:Archive,submit:w("Retire","Retirer"),fields:[{id:"why",label:w("Reason","Motif"),type:"area",req:true}]}),
  fault:()=>f({title:w("Report a fault","Signaler une panne"),icon:CircleAlert,submit:w("Report","Signaler"),fields:[{id:"machine",label:w("Machine","Appareil"),type:"select",opts:notConnectedOpts,req:true},
   {id:"issue",label:w("What is wrong","Ce qui ne va pas"),type:"area",req:true},{id:"use",label:w("Can the machine still be used?","L'appareil peut-il encore servir ?"),type:"select",opts:pick(["In service","Restricted","Out of service"],["En service","Usage restreint","Hors service"]),req:true}]}),
  addmachine:()=>f({title:w("Add a room and machine","Ajouter une salle et un appareil"),icon:Plus,submit:w("Add","Ajouter"),fields:[{id:"n",label:w("Name","Nom"),req:true},{id:"room",label:w("Room","Salle"),req:true},
   {id:"type",label:w("Type","Type"),type:"select",opts:[["DX",MODALITY[lang].XR],["US",MODALITY[lang].US],["CT",MODALITY[lang].CT]],req:true},{id:"model",label:w("Model","Modèle"),req:true},{id:"serial",label:w("Serial number","Numéro de série"),req:true},{id:"ae",label:w("Scanner title","Titre de l'appareil")}]}),
  badge:()=>f({title:w("Enter a badge reading","Saisir un relevé de dosimètre"),icon:Plus,submit:w("Save","Enregistrer"),fields:[{id:"id",label:w("Badge","Dosimètre"),type:"select",opts:notConnectedOpts,req:true},{id:"v",label:w("Reading (mSv)","Relevé (mSv)"),type:"number",req:true},{id:"period",label:w("Period","Période"),req:true}]}),
  use:()=>f({title:w("Record use, wastage or count","Noter une utilisation, une perte ou un inventaire"),icon:Minus,submit:w("Save","Enregistrer"),fields:[{id:"id",label:w("Item","Article"),type:"select",opts:notConnectedOpts,req:true},
   {id:"kind",label:w("Movement","Mouvement"),type:"select",opts:pick(["Used","Wasted or expired","Counted (new quantity)"],["Utilisé","Perdu ou périmé","Compté (nouvelle quantité)"]),req:true},{id:"q",label:w("Quantity","Quantité"),type:"number",req:true},{id:"why",label:w("Order number or reason","Numéro de demande ou motif"),req:true}]}),
  newcfg:()=>f({title:w("Draft a configuration version","Rédiger une version de paramétrage"),icon:Plus,submit:w("Save draft","Enregistrer le brouillon"),fields:[{id:"kind",label:w("Kind","Nature"),type:"select",opts:pick(["Protocol","Report template","Screening questions","Critical finding list"],["Protocole","Modèle de compte rendu","Questionnaire de sécurité","Liste des résultats critiques"]),req:true},
   {id:"n",label:w("Name","Nom"),req:true},{id:"body",label:w("Content","Contenu"),type:"area",req:true}]}),
  pacsset:()=>f({title:w("Image system connection","Connexion au système d'images"),icon:Plug,submit:w("Save","Enregistrer"),fields:[{id:"pacs",label:w("Viewer address (https)","Adresse de la visionneuse (https)"),type:"url",value:set.pacs,req:true},{id:"viewerUrl",label:w("DICOM worklist address","Adresse de la liste de travail DICOM"),type:"url",value:set.viewerUrl}],
   check:x=>!/^https:\/\//.test(String(x.pacs))?w("Use an https address.","Utilisez une adresse https."):null}),
 };
}

// ---------------- the order record ----------------
const STEPS:[string,string,Drawn[]][]=[["Ordered","Demandé",["New","Returned"]],["Vetted","Validé",["To schedule"]],["Scheduled","Programmé",["Scheduled"]],["Arrived","Arrivé",["Arrived","Review"]],["Screened","Questionnaire fait",["Ready"]],
 ["Images","Images",["To report"]],["Report","Compte rendu",["Draft","To verify"]],["Verified","Vérifié",["Verified"]],["Released","Remis",["Released"]]];
function OrderRecord({id}:{id:string}){
 const k=useOrderKit();const {c,w,lang,F}=k;const [tool,setTool]=useState("Pan");
 const o=(c.orders??[]).find(x=>x.id===id);
 const back=<Btn icon={ArrowLeft} label={w("Back","Retour")} onClick={()=>c.open(null)}/>;
 if(!o)return <div className={css.page}><Head variant="imaging" icon={FileText} title={w("Order not found","Demande introuvable")} actions={back}/></div>;
 const doc=c.role==="doctor";const at=STEPS.findIndex(s=>s[2].includes(o.st));const n=k.next(o);const more:Act[]=[];
 const acquired=["To report","Draft","To verify","Verified","Released"].includes(o.st);
 if(!acquired&&o.st!=="Cancelled"&&!doc)more.push({label:w("Cancel order","Annuler la demande"),icon:Ban,run:()=>F.cancel(o)});
 if(o.st==="Scheduled"&&!doc)more.push({label:w("Reschedule","Reprogrammer"),icon:CalendarSync,run:()=>F.sched(o)},{label:w("No show","Absent"),icon:UserOff,run:()=>F.noshow(o)});
 if(o.st==="No show")more.push({label:w("Reschedule","Reprogrammer"),icon:CalendarSync,run:()=>F.sched(o)});
 if(o.st==="To verify"&&k.can("radiologist","head")&&n?.[2]!==F.verify)more.push({label:w("Verify","Vérifier"),icon:Signature,run:()=>F.verify(o)});
 if(o.st==="To verify"&&k.can("radiologist","head"))more.push({label:w("Return to author","Renvoyer à l'auteur"),icon:Undo2,run:()=>F.ret(o)});
 if(o.st==="Verified"&&k.can("radiologist"))more.push({label:w("Add addendum or amendment","Ajouter un addendum ou un rectificatif"),icon:FilePlus,run:()=>F.amend(o)});
 if(acquired&&k.can("radiographer","sonographer"))more.push({label:w("Log repeat or reject","Noter une reprise ou un rejet"),icon:Repeat,run:()=>F.reject(o)});
 const p=c.who[o.patientId];
 const docs:[string,string,boolean][]=[[w("Request form","Demande d'examen"),"request",true],[w("Appointment slip","Convocation"),"slip",o.st!=="To schedule"&&o.st!=="New"],[w("Work label (80 mm)","Étiquette (80 mm)"),"label",o.st!=="To schedule"&&o.st!=="New"],
  [w("Safety screening and consent","Questionnaire de sécurité et consentement"),"consent",!!o.screening],[o.mod==="US"?w("Echography report","Compte rendu d’échographie"):w("Radiology report","Compte rendu de radiologie"),"report",o.st==="Verified"||o.st==="Released"],
  [w("Critical finding record","Fiche de résultat critique"),"critrec",!!o.crit],[w("Results handover receipt","Reçu de remise des résultats"),"handover",o.st==="Released"],[w("Image copy (CD) release note","Bon de remise d'images (CD)"),"cd",o.st==="Released"],[w("Radiation dose record","Relevé de dose"),"doserec",acquired&&o.mod!=="US"],[w("Payment notice for cashier","Avis de paiement pour la caisse"),"paynote",true]];
 const tools:[string,string,Icon][]=[["Pan","Déplacer",Hand],["Zoom","Zoom",ZoomIn],["Window","Fenêtrage",Contrast],["Measure","Mesurer",Ruler],["Annotate","Annoter",Pencil],["Compare","Comparer",Columns2],["Invert","Inverser",CircleDot],["Cine","Ciné",Play]];
 return <div className={css.page}>
  <Head variant="imaging" icon={FileText} title={`${o.acc} · ${o.exam}`} sub={<>{k.pname(o)} · {recordNumber(o.patientId)}{p?.age!=null?` · ${p.age} ${w("years","ans")}`:""} · {k.st(o)} {k.pri(o)}</>}
   actions={<>{n&&<Btn primary icon={n[1]} label={n[0]} onClick={()=>n[2](o)}/>}{more.map(a=><Btn key={a.label} icon={a.icon} label={a.label} onClick={a.run}/>)}{back}</>}/>
  {critOpen(o)&&<div className={css.crit} role="alert"><TriangleAlert aria-hidden="true"/>{w("Critical finding: ","Résultat critique : ")}{CRIT[lang][o.crit!].toLowerCase()}. {w("It stays here until the ordering doctor acknowledges.","Il reste ici jusqu'à l'accusé de réception du médecin prescripteur.")}</div>}
  <ol className={ix.steps}>{STEPS.map(([en,fr],i)=><li key={en} className={cx(i<at&&ix.done,i===at&&ix.now)}>{i<at?<Check aria-hidden="true"/>:i+1+"."} {lang==="fr"?fr:en}</li>)}</ol>
  <div className={ix.two}>
   <Card id="o-order" icon={ClipboardList} title={w("Order","Demande")}><Kv pairs={[[w("Clinical question","Renseignement clinique"),o.question],[w("Ordered by","Demandé par"),o.doctor],[w("Ordered","Demandé le"),when(o.at)],[w("Protocol","Protocole"),""],[w("Contrast","Contraste"),o.contrast?w("Required","Nécessaire"):w("No","Non")],[w("Preparation","Préparation"),""]]}/></Card>
   <Card id="o-appt" icon={CalendarDays} title={w("Appointment and payment","Rendez-vous et paiement")}><Kv pairs={[[w("Date","Date"),o.st==="To schedule"?w("Not scheduled","Non programmé"):""],[w("Time","Heure"),""],[w("Room and machine","Salle et appareil"),""],[w("Cover","Prise en charge"),w("Not connected yet","Pas encore relié")],[w("Price","Prix"),""],[w("Payment","Paiement"),w("Not connected yet","Pas encore relié")]]}/></Card>
   <Card id="o-screen" icon={ShieldCheck} title={w("Safety screening","Questionnaire de sécurité")}>{o.screening?<Kv pairs={[[w("Result","Résultat"),o.screening==="PENDING_REVIEW"?w("Needs radiologist review","À revoir par le radiologue"):o.screening==="CLEARED"||o.screening==="REVIEW_APPROVED"?w("Cleared","Validé"):o.screening],
    [w("Pregnancy","Grossesse"),""],[w("Contrast or drug allergy","Allergie au contraste ou aux médicaments"),""],[w("Previous contrast reaction","Réaction antérieure au contraste"),""],[w("Renal function","Fonction rénale"),""],[w("Screened by","Questionnaire fait par"),""],[w("Radiologist decision","Décision du radiologue"),""]]}/>:<p>{w("Done at arrival, before scanning.","Fait à l'arrivée, avant l'examen.")}</p>}</Card>
   <Card id="o-scan" icon={ScanLine} title={w("Scan","Examen")}>{acquired?<Kv pairs={[[w("Performed","Réalisé le"),""],[w("By","Par"),""],[w("Outcome","Résultat"),""],[w("Radiation dose","Dose de rayonnement"),o.mod==="US"?w("No ionising radiation","Pas de rayonnement ionisant"):w("Not recorded","Non enregistré")],[w("Contrast","Contraste"),o.contrast?"":w("None given","Aucun")]]}/>:<p>{w("Not performed yet.","Pas encore réalisé.")}</p>}</Card>
  </div>
  {!(doc&&o.st!=="Verified")&&<Card id="o-images" icon={ImageIcon} title={w("Images","Images")}>{!acquired?<p>{w("No images yet. They are attached when the scan is recorded.","Pas encore d'images. Elles sont jointes à l'enregistrement de l'examen.")}</p>:<>
   <div className={ix.viewer}><div className={ix.vtools} role="group" aria-label={w("Viewer tools","Outils de la visionneuse")}>{tools.map(([en,fr,I])=><button key={en} type="button" className={ix.vtool} aria-pressed={tool===en} onClick={()=>{setTool(en);c.toast((lang==="fr"?fr:en)+w(" tool: to be built"," : outil à construire"));}}><I aria-hidden="true"/><span>{lang==="fr"?fr:en}</span></button>)}</div>
    <div className={ix.frame} role="img" aria-label={w("Abstract placeholder, not a medical image","Image de remplacement, pas une image médicale")}>{w("No image is shown: the image system is not connected yet.","Aucune image n'est affichée : le système d'images n'est pas encore relié.")}</div></div>
   <p>{w("Series and images: not connected yet.","Séries et images : pas encore relié.")} <span className={ix.note}><Hammer aria-hidden="true" width={14} height={14}/> {w("Viewer tools and file attach to be built","Outils de visionneuse et ajout de fichiers à construire")}</span></p>
   <div className={ix.rowLine}><Btn icon={ExternalLink} label={w("Open in hospital PACS viewer","Ouvrir dans la visionneuse PACS de l'hôpital")} onClick={()=>c.toast(c.set.pacs?NOT_CONNECTED[lang]:w("The hospital PACS address is not set (Settings). The study record is kept.","L'adresse PACS de l'hôpital n'est pas renseignée (Paramètres)."))}/><Btn icon={Paperclip} label={w("Attach images","Joindre des images")} onClick={()=>F.attach(o)}/></div></>}</Card>}
  {o.mod==="US"&&acquired&&!(doc&&o.st!=="Verified")&&<Card id="o-meas" icon={Ruler} title={w("Measurements","Mesures")}><table className={cx("list-rows",ix.list)}><thead><tr><th>{w("Measurement","Mesure")}</th><th>{w("Value","Valeur")}</th><th>{w("Unit","Unité")}</th></tr></thead><tbody><tr><td colSpan={3} className={ix.empty}>{LIST_NOT_CONNECTED[lang]}</td></tr></tbody></table><p className={ix.note}>{w("No normal ranges or interpretation are given by the drawing.","Le dessin ne donne ni valeurs normales ni interprétation.")}</p></Card>}
  <Card id="o-versions" icon={FileText} title={w("Report versions","Versions du compte rendu")}>{o.kind?<article className={ix.ver}><h3>{o.kind==="AMENDMENT"?w("Amendment","Rectificatif"):o.kind==="ADDENDUM"?"Addendum":w("Report","Compte rendu")} <Pill tone="warn">{STATUS[lang]["To verify"]}</Pill>{o.critFlag&&<Pill tone="urg">{w("Critical","Critique")}</Pill>}</h3><small>{w("Preliminary, not for release","Préliminaire, ne pas remettre")} · {w("author","auteur")} — · {w("verified by","vérifié par")} —</small><Kv pairs={[[w("Technique","Technique"),""],[w("Findings","Résultats"),""],[w("Impression","Conclusion"),""],[w("Comparison","Comparaison"),""]]}/></article>:<p>{w("No report yet.","Pas encore de compte rendu.")}</p>}</Card>
  {o.crit&&<Card id="o-crit" icon={Phone} title={w("Critical finding communication","Communication du résultat critique")}>{o.attempts?.length?
   <table className={cx("list-rows",ix.list)}><thead><tr><th>{w("When","Quand")}</th><th>{w("Told to","Informé")}</th><th>{w("Method","Moyen")}</th><th>{w("Read back","Relu")}</th></tr></thead><tbody>{o.attempts.map((a,i)=><tr key={i}><td>{when(a.attemptedAt)}</td><td>{a.recipientName??"—"}</td><td>{a.channel??"—"}</td><td>{a.outcomeCode==="REACHED"?w("Yes","Oui"):w("No","Non")}</td></tr>)}</tbody></table>
   :<p>{w("No call recorded yet.","Aucun appel noté.")}</p>}</Card>}
  {o.st==="Released"&&<Card id="o-rel" icon={Send} title={w("Release","Remise")}><Kv pairs={[[w("To","À"),""],[w("When","Quand"),""],[w("By","Par"),""],[w("Doctor receipt","Réception par le médecin"),w("Waiting","En attente")]]}/></Card>}
  <div className={ix.two}>
   <Card id="o-docs" icon={Printer} title={w("Documents","Documents")}><div className={ix.rowCol}>{docs.filter(d=>d[2]).map(([l,d])=><Btn key={d} icon={Printer} label={l} onClick={()=>c.doc(d,o)}/>)}</div></Card>
   <Card id="o-tl" icon={History} title={w("Timeline","Historique")}><ol className={ix.tl}><li><b>{STATUS[lang][o.st]}</b><small>{when(o.at)}</small></li></ol><p className={ix.note}>{LIST_NOT_CONNECTED[lang]}</p></Card>
  </div>
 </div>;
}

/** A drawn record page of a register with no service yet: its head, actions and cards as drawn, every value "—". It shows the layout and the workflow, never a record. */
function RecordPreview({rec}:{rec:RecKind}){
 const k=useOrderKit();const {c,w,F}=k;
 const tl=<Card id="r-tl" icon={History} title={w("Timeline","Historique")}><p className={ix.note}>{LIST_NOT_CONNECTED[c.lang]}</p></Card>;
 const tbl=(id:string,icon:Icon,title:string,head:string[])=><Card id={id} icon={icon} title={title}><table className={cx("list-rows",ix.list)}><thead><tr>{head.map(h=><th key={h}>{h}</th>)}<th></th></tr></thead><tbody><tr><td colSpan={head.length+1} className={ix.empty}>{LIST_NOT_CONNECTED[c.lang]}</td></tr></tbody></table></Card>;
 const kv=(id:string,icon:Icon,title:string,labels:string[])=><Card id={id} icon={icon} title={title}><Kv pairs={labels.map(l=>[l,""] as [string,ReactNode])}/></Card>;
 const D:Record<RecKind,{sub:string;acts:Act[];body:ReactNode}>={
  Machine:{sub:w("Room","Salle")+" · "+w("State","État"),acts:[{label:w("Report a fault","Signaler une panne"),icon:CircleAlert,run:F.fault},{label:w("Change state","Changer l'état"),icon:ToggleLeft,run:F.mstate}],
   body:<>{kv("r-m",Monitor,w("Machine","Appareil"),[w("Model","Modèle"),w("Serial","Numéro de série"),w("Type","Type"),w("Scanner title (worklist)","Titre de l'appareil (liste de travail)"),w("Next service","Prochaine maintenance")])}
    {tbl("r-wo",Wrench,w("Work orders","Bons de travail"),[w("Number","Numéro"),w("Issue","Problème"),w("State","État")])}{tbl("r-qc",ListChecks,w("Quality checks","Contrôles qualité"),[w("Check","Contrôle"),w("Due","Échéance"),w("Result","Résultat")])}{tl}</>},
  Maint:{sub:w("Machine","Appareil")+" · "+w("State","État"),acts:[{label:w("Update","Mettre à jour"),icon:ClipboardCheck,run:F.wo},{label:w("Print","Imprimer"),icon:Printer,run:()=>c.doc("maintrep")}],
   body:<>{kv("r-w",Wrench,w("Work order","Bon de travail"),[w("Kind","Nature"),w("Reported by","Signalé par"),w("Date","Date")])}{tl}</>},
  QC:{sub:w("Machine","Appareil")+" · "+w("State","État"),acts:[{label:w("Record result","Enregistrer le résultat"),icon:ClipboardCheck,run:F.qc},{label:w("Print","Imprimer"),icon:Printer,run:()=>c.doc("qcsheet")}],
   body:<>{kv("r-q",ListChecks,w("Check","Contrôle"),[w("Frequency","Fréquence"),w("Due","Échéance"),w("Result","Résultat"),w("By","Par")])}{tl}</>},
  Badge:{sub:c.role==="head"?w("Job","Fonction"):w("Another person's dose is private.","La dose d'une autre personne est confidentielle."),acts:[...(c.role==="head"?[{label:w("Enter reading","Saisir un relevé"),icon:Plus,run:F.badge}]:[]),{label:w("Send for reading","Envoyer en lecture"),icon:Send,run:F.badgesend}],
   body:<>{kv("r-b",IdCard,w("Readings","Relevés"),[w("Period","Période"),w("Month","Mois"),w("Year to date","Cumul de l'année"),w("State","État")])}{tl}</>},
  Item:{sub:w("Low","Bas")+" / "+"OK",acts:[{label:w("Record use or count","Noter une utilisation ou un inventaire"),icon:Minus,run:F.use},{label:w("Print stock sheet","Imprimer la fiche de stock"),icon:Printer,run:()=>c.doc("stocksheet")}],
   body:<>{kv("r-i",Droplet,w("Stock","Stock"),[w("On hand","En stock"),w("Minimum","Minimum"),w("Lot","Lot"),w("Expiry","Péremption")])}{tl}</>},
  Repeat:{sub:w("Order","Demande")+" · "+w("Modality","Modalité"),acts:[{label:w("Add review note","Ajouter une note de revue"),icon:MessageSquare,run:F.rnote}],
   body:<>{kv("r-r",Repeat,w("Entry","Entrée"),[w("Order","Demande"),w("Reason","Motif"),w("By","Par"),w("Date","Date")])}{tl}</>},
  Tariff:{sub:"Code",acts:[{label:w("Ask finance for a change","Demander un changement aux finances"),icon:MessageSquare,run:F.tchange}],
   body:<>{kv("r-t",Tag,w("Price","Prix"),[w("Cash","Comptant"),w("Insurance","Assurance"),w("Valid from","Valable depuis"),w("Preparation","Préparation")])}{tl}</>},
  Config:{sub:w("Kind","Nature")+" · "+w("State","État"),acts:[{label:w("Decide","Décider"),icon:CheckCheck,run:F.decide},{label:w("Retire","Retirer"),icon:Archive,run:F.retire}],
   body:<>{kv("r-c",FileCog,w("Version","Version"),[w("Drafted by","Rédigé par"),w("Content","Contenu")])}<p className={ix.note}>{w("Written by the clinical authority of the hospital. The drawing ships no clinical content.","Rédigé par l'autorité clinique de l'hôpital. Le dessin ne fournit aucun contenu clinique.")}</p>{tl}</>}};
 const d=D[rec];
 return <div className={css.page}><Head variant="imaging" icon={FileText} title="—" sub={d.sub} actions={<>{d.acts.map((a,i)=><Btn key={a.label} primary={i===0} icon={a.icon} label={a.label} onClick={a.run}/>)}<Btn icon={ArrowLeft} label={w("Back","Retour")} onClick={()=>c.open(null)}/></>}/>
  <p className={css.line} role="status">{LIST_NOT_CONNECTED[c.lang]}</p>{d.body}</div>;
}

function PatientRecord({id}:{id:string}){
 const k=useOrderKit();const {c,w}=k;const p=c.who[id];const os=(c.orders??[]).filter(o=>o.patientId===id);
 return <div className={css.page}>
  <Head variant="imaging" icon={User} title={p?.name??recordNumber(id)} sub={`${recordNumber(id)}${p?.age!=null?` · ${p.age} ${w("years","ans")}`:""}`} actions={<Btn icon={ArrowLeft} label={w("Back","Retour")} onClick={()=>c.open(null)}/>}/>
  <Card id="p-id" icon={User} title={w("Identity and cover","Identité et prise en charge")}><Kv pairs={[[w("Telephone","Téléphone"),""],[w("Cover","Prise en charge"),w("Not connected yet","Pas encore relié")],["Health ID",w("Issued by OHN, not recorded","Délivré par l'OHN, non enregistré")]]}/></Card>
  <Card id="p-hist" icon={History} title={w("Imaging history","Historique d'imagerie")}><table className={cx("list-rows",ix.list)}><thead><tr><th>{w("Order","Demande")}</th><th>{w("Examination","Examen")}</th><th>{w("Date","Date")}</th><th>{w("Status","Statut")}</th><th></th></tr></thead>
   <tbody>{os.map(o=><tr key={o.id}><td>{o.acc}</td><td>{o.exam}</td><td>{when(o.at)}</td><td>{k.st(o)}</td><td><Btn row icon={Eye} label={w("Open","Ouvrir")} onClick={()=>c.open({kind:"order",id:o.id})}/></td></tr>)}</tbody></table></Card>
  <Card id="p-rad" icon={Radiation} title={w("Cumulative recorded radiation examinations","Examens avec rayonnement enregistrés (cumul)")}><Kv pairs={[[w("X-ray and CT scans","Radiographies et scanners"),os.filter(o=>o.mod!=="US"&&["To report","Draft","To verify","Verified","Released"].includes(o.st)).length],[w("Ultrasound scans","Échographies"),os.filter(o=>o.mod==="US"&&["To report","Draft","To verify","Verified","Released"].includes(o.st)).length]]}/></Card>
 </div>;
}

// ---------------- print preview (paper, language, duplicate, print, export) ----------------
function Preview({kind,o}:{kind:string;o?:Ord}){
 const c=useWs();const prof=useFacilityProfile();const [lng,setLng]=useState<"b"|"f"|"e">("b");const [dup,setDup]=useState(false);const [copies,setCopies]=useState(0);
 const T=(f:string,e:string)=>lng==="f"?f:lng==="e"||f===e?e:f+" · "+e;
 const orders=c.orders??[];const pn=(x:Ord)=>c.who[x.patientId]?.name??recordNumber(x.patientId);
 const dt=(head:string[],rows:ReactNode[][])=><table className={ix.dt}><thead><tr>{head.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.length?rows.map((r,i)=><tr key={i}>{r.map((x,j)=><td key={j}>{x??""}</td>)}</tr>):<tr><td colSpan={head.length}>{T("Néant","None")}</td></tr>}</tbody></table>;
 const pr=(pairs:[string,ReactNode][])=>dt([T("Rubrique","Item"),T("Valeur","Value")],pairs.map(([a,b])=>[a,b||"—"]));
 const base=["N°","Date",T("Patient","Patient"),T("Examen","Examination")];const row=(x:Ord)=>[x.acc,when(x.at),pn(x),x.exam];
 const st=(x:Ord)=>T(STATUS.fr[x.st],STATUS.en[x.st]);
 const acquired=(x:Ord)=>["To report","Draft","To verify","Verified","Released"].includes(x.st);
 const C:Record<string,[string,string,ReactNode,string?]>={
  request:["Demande d’examen d’imagerie","Imaging request",o&&pr([[T("Examen","Examination"),o.exam],[T("Renseignement clinique","Clinical question"),o.question],[T("Priorité","Priority"),T(PRIORITY.fr[o.pri],PRIORITY.en[o.pri])],[T("Produit de contraste","Contrast"),o.contrast?T("Oui","Yes"):T("Non","No")],[T("Protocole","Protocol"),""]])],
  slip:["Convocation à l’examen","Appointment slip",o&&<>{pr([[T("N° examen","Accession"),o.acc],[T("Examen","Examination"),o.exam],[T("Date et heure","Date and time"),""],[T("Salle","Room"),""],[T("Préparation","Preparation"),""],[T("Prix","Price"),""]])}<p>{T("Présentez-vous 15 minutes avant, avec ce bon et vos anciens examens.","Arrive 15 minutes early with this slip and your earlier images.")}</p></>],
  label:["Étiquette","Work label",o&&pr([[o.acc,pn(o)],[recordNumber(o.patientId),o.exam]]),"T"],
  consent:["Questionnaire de sécurité et consentement","Safety screening and consent",<>{pr([[T("Grossesse","Pregnancy"),""],[T("Allergie","Allergy"),""],[T("Réaction antérieure au contraste","Previous contrast reaction"),""],[T("Fonction rénale","Renal function"),""],[T("Résultat","Result"),o?.screening??""]])}<p>{T("J’ai compris l’examen proposé et j’accepte qu’il soit réalisé. Je peux refuser.","I understand the proposed examination and agree to it. I may refuse.")}</p><p className={ix.note}>{T("Texte du consentement à approuver par l’hôpital.","Consent wording to be approved by the hospital.")}</p></>],
  report:[o?.mod==="US"?"Compte rendu d’échographie":"Compte rendu de radiologie",o?.mod==="US"?"Echography report":"Radiology report",<>{o?.kind==="AMENDMENT"&&<p><b>{T("COMPTE RENDU RECTIFIÉ","AMENDED REPORT")}</b></p>}<p><b>{T("Indication","Indication")}:</b> {o?.question}</p><p><b>{T("Technique","Technique")}:</b> —</p><p><b>{T("Résultats","Findings")}:</b> —</p><p><b>{T("Conclusion","Impression")}:</b> —</p><p><b>{T("Comparaison","Comparison")}:</b> —</p><p>{T("Rédigé par","Written by")} — · {T("vérifié par","verified by")} — · {T("version","version")} —</p><p>{T("Le texte du compte rendu vérifié n'est pas encore relié à cet aperçu.","The verified report text is not connected to this preview yet.")}</p></>],
  critrec:["Communication d’un résultat critique","Critical finding record",o&&dt([T("Heure","Time"),T("Informé","Told"),T("Moyen","Method"),T("Relu","Read back")],(o.attempts??[]).map(a=>[when(a.attemptedAt),a.recipientName??"—",a.channel??"—",a.outcomeCode==="REACHED"?T("Oui","Yes"):T("Non","No")]))],
  handover:["Reçu de remise des résultats","Results handover receipt",pr([[T("Remis à","Released to"),""],[T("Date","Date"),""],[T("Par","By"),""]]),"A5"],
  cd:["Bon de remise d’images","Image copy release note",<>{pr([[T("Support","Medium"),"CD / USB"],[T("Images","Images"),""],[T("Remis à","Released to"),""]])}<p>{T("La gravure du support reste à construire.","Writing the medium is to be built.")}</p></>,"A5"],
  qcsheet:["Fiche de contrôle qualité","Quality control sheet",pr([[T("Appareil","Machine"),""],[T("Contrôle","Check"),""],[T("Échéance","Due"),""],[T("Résultat","Result"),""],[T("Par","By"),""]])],
  maintrep:["Fiche d’intervention","Maintenance report",<>{pr([[T("Appareil","Machine"),""],[T("Panne ou travail","Fault or work"),""],[T("État","State"),""]])}{dt([T("Heure","Time"),T("Par","By"),T("Action","Action")],[])}</>],
  doserec:["Relevé de dose","Radiation dose record",o&&pr([[T("Examen","Examination"),o.exam],["Dose",""]]),"A5"],
  paynote:["Avis de paiement","Payment notice",o&&<>{pr([[T("Examen","Examination"),o.exam],[T("Montant","Amount"),""],[T("Couverture","Cover"),""],[T("Statut","Status"),T("Pas encore relié","Not connected yet")]])}<p>{T("À régler à la caisse. Ce document n’est pas un reçu.","Pay at the cashier. This is not a receipt.")}</p></>,"A5"],
  exreg:["Registre des examens","Examination register",dt([...base,"Images",T("Par","By")],orders.filter(acquired).map(x=>[...row(x),"—","—"])),"L"],
  reqreg:["Registre des demandes","Request register",dt([...base,T("Prescripteur","Doctor"),T("Statut","Status")],orders.map(x=>[...row(x),x.doctor||"—",st(x)])),"L"],
  ctreg:["Registre des produits de contraste","Contrast register",dt([...base,T("Produit, volume, lot, réaction","Agent, volume, lot, reaction")],[]),"L"],
  dosereg:["Registre des doses de rayonnement","Radiation dose register",dt([...base,"Dose"],orders.filter(x=>acquired(x)&&x.mod!=="US").map(x=>[...row(x),"—"])),"L"],
  critreg:["Registre des résultats critiques","Critical findings register",dt([...base,T("Statut","Status")],orders.filter(x=>x.crit).map(x=>[...row(x),T(CRIT.fr[x.crit!],CRIT.en[x.crit!])])),"L"],
  relreg:["Registre de remise des résultats","Results release register",dt([...base,T("Remis à","To"),T("Le","When")],[]),"L"],
  daily:["Activité journalière","Daily activity sheet",dt([...base,T("Statut","Status")],orders.filter(x=>x.at?.slice(0,10)===facilityToday()).map(x=>[...row(x),st(x)])),"L"],
  monthly:["Rapport mensuel d’imagerie","Monthly imaging report",dt([T("Examen","Examination"),T("Demandes","Orders"),T("Réalisés","Performed"),T("Vérifiés","Verified")],counts(orders,x=>x.exam).map(([e,n])=>[e,n,orders.filter(x=>x.exam===e&&acquired(x)).length,orders.filter(x=>x.exam===e&&x.st==="Verified").length]))],
  tat:["Délais de rendu","Turnaround report",dt([...base,T("Demandé","Ordered"),T("Vérifié","Verified")],[]),"L"],
  rejects:["Analyse des rejets et reprises","Repeat and reject analysis",<>{dt(["N°",T("Examen","Order"),T("Modalité","Modality"),T("Motif","Reason"),T("Par","By")],[])}<p>{T("Taux","Rate")}: —</p></>],
  badges:["Relevé des dosimètres du personnel","Staff dose statement",dt(["Badge",T("Porteur","Wearer"),T("Mois","Month"),T("Année","Year")],[])],
  stocksheet:["Fiche de stock contraste et consommables","Contrast and consumables stock sheet",dt([T("Article","Item"),T("En stock","On hand"),"Min",T("Lot","Lot"),T("Péremption","Expiry")],[])],
  tariffs:["Tarifs d’imagerie","Imaging tariff list",dt(["Code",T("Examen","Examination"),T("Comptant","Cash"),T("Assurance","Insurance")],[])],
  paylist:["État des paiements","Payment and cover status list",dt([...base,T("Montant","Amount"),T("Statut","Status")],[]),"L"],
  qcsum:["Synthèse des contrôles qualité","Machine and QC summary",dt([T("Appareil","Machine"),T("Contrôle","Check"),T("Échéance","Due"),T("Résultat","Result")],[])],
 };
 const d=C[kind]??C.request;
 const SIGN:Record<string,[string,string,string,string]>={request:["Médecin prescripteur","Ordering doctor","Imagerie","Imaging"],slip:["Accueil imagerie","Imaging reception","Patient","Patient"],consent:["Patient ou tuteur","Patient or guardian","Manipulateur","Technologist"],
  report:["Auteur","Author","Vérificateur","Verifier"],handover:["Remis par","Handed over by","Reçu par","Received by"],cd:["Remis par","Handed over by","Reçu par","Received by"]};
 const sign=SIGN[kind]??["Établi par","Prepared by","Signature et cachet","Signature and stamp"];const [paper,setPaper]=useState(d[3]??"");
 const ref=useRef<HTMLDivElement>(null);const v=prof.values;const p=o&&c.who[o.patientId];
 const copy=copies+1;
 const exportIt=()=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(['<!doctype html><meta charset="utf-8">'+(ref.current?.innerHTML??"")],{type:"text/html"}));a.download=kind+"-"+(o?.acc??facilityToday())+".html";a.click();c.toast(c.w("Exported","Exporté"));};
 return <>
  <div className={ix.pvbar}>
   <label>{c.w("Paper","Papier")}<select className={css.select} value={paper} onChange={e=>setPaper(e.target.value)}>{[["","A4"],["L",c.w("A4 landscape","A4 paysage")],["A5","A5"],["T","80 mm"]].map(([a,b])=><option key={a} value={a}>{b}</option>)}</select></label>
   <label>{c.w("Language","Langue")}<select className={css.select} value={lng} onChange={e=>setLng(e.target.value as "b"|"f"|"e")}>{[["b",c.w("French and English","Français et anglais")],["f",c.w("French","Français")],["e",c.w("English","Anglais")]].map(([a,b])=><option key={a} value={a}>{b}</option>)}</select></label>
   <label className={ix.chk}><input type="checkbox" checked={dup} onChange={e=>setDup(e.target.checked)}/> {c.w("Duplicate","Duplicata")}</label>
   <Btn primary icon={Printer} label={c.w("Print","Imprimer")} onClick={()=>{setCopies(copies+1);window.print();}}/>
   <Btn icon={Download} label={c.w("Export","Exporter")} onClick={exportIt}/>
  </div>
  <div className={ix.pv} ref={ref}><div className={cx(ix.sheet,paper==="L"&&ix.sheetL,paper==="A5"&&ix.sheetA5,paper==="T"&&ix.sheetT)}>
   {(dup||copy>1)&&<div className={ix.dup}>DUPLICATA<br/>DUPLICATE</div>}
   <header className={ix.sheetHead}><div><h3>{v.hospitalName??"—"}</h3><p>NIU : — · {T("Autorisation","Licence")} : —</p><p>{v.address??""}</p></div>{paper!=="T"&&<address>{v.phone??""}</address>}</header>
   <div className={ix.sheetTitle}><b>{T(d[0],d[1]).toUpperCase()}</b><dl><div><dt>N°</dt><dd>{o?.acc??"—"}</dd></div><div><dt>Date</dt><dd>{showTime(new Date())}</dd></div></dl></div>
   {o&&<div className={ix.whoGrid}>{([[T("Patient","Patient"),p?.name??"—"],[T("N° dossier","Record no."),recordNumber(o.patientId)],[T("Âge, sexe","Age, sex"),(p?.age??"—")+" · "+(p?.sex??"—")],["Health ID","—"],[T("Service","Department"),T("Imagerie","Imaging")],[T("Médecin","Doctor"),o.doctor||"—"]] as [string,ReactNode][]).map(([a,b])=><div key={a}><span>{a}</span><b>{b}</b></div>)}</div>}
   <div>{d[2]??<p>{T("Néant","None")}</p>}</div>
   {paper!=="T"&&<div className={ix.signs}><div><b>{T(sign[0],sign[1])}</b><span>{T("Nom, signature, date","Name, signature, date")}</span></div><div><b>{T(sign[2],sign[3])}</b><span>{T("Nom, signature, date","Name, signature, date")}</span></div></div>}
   <footer className={ix.foot}><b>{T("Scannez pour vérifier","Scan to verify")}</b><br/>{T("Confidentiel : informations médicales protégées.","Confidential: protected medical information.")} {T("Imprimé par","Printed by")} {c.user??"—"} · {T("Exemplaire","Copy")} {copy}</footer>
  </div></div>
 </>;
}

function FindResults({q}:{q:string}){
 const k=useOrderKit();const n=q.trim().toLowerCase();const hit=(k.c.orders??[]).filter(o=>k.text(o).toLowerCase().includes(n));
 return hit.length?<table className={cx("list-rows",ix.list)}><thead><tr><th>{k.w("Patient","Patient")}</th><th>{k.w("Examination","Examen")}</th><th>{k.w("Status","Statut")}</th><th></th></tr></thead>
  <tbody>{hit.map(o=><tr key={o.id}><td>{k.who(o)}</td><td>{o.exam}<small className={css.sub}>{o.acc}</small></td><td>{k.st(o)}</td><td><Btn row icon={Eye} label={k.w("Open","Ouvrir")} onClick={()=>k.c.open({kind:"order",id:o.id})}/></td></tr>)}</tbody></table>
  :<p>{k.w("No order matches.","Aucune demande ne correspond.")}</p>;
}

// ---------------- pages ----------------
type PageDef={head?:ReactNode;body:ReactNode};
const NC=<R,>(cols:Col<R>[],tabs:string[],side:(w:WFn)=>ReactNode):ListDef<R>=>({rows:[],notConnected:true,cols,key:()=>"",text:()=>"",tabs:tabs.map(t=>[t,()=>false]),act:()=>[],side:()=>null});
function usePages(page:ImagingPage):PageDef{
 const k=useOrderKit();const {c,w,lang,F}=k;const all=c.orders;
 const [regn,setRegn]=useState(0),[rtab,setRtab]=useState(0),[day,setDay]=useState(facilityToday());
 const byPri=(a:Ord[])=>a.slice().sort((x,y)=>PRI[x.pri]-PRI[y.pri]);
 const q=(f:(o:Ord)=>boolean)=>all?byPri(all.filter(f)):null;
 const qBase=(rows:Ord[]|null,tabs:[string,(o:Ord)=>boolean][],cols?:Col<Ord>[],after?:(a:Ord[])=>ReactNode):ListDef<Ord>=>({rows,cols:cols??[k.orderCol,k.patientCol,k.examCol,k.priCol,k.slotCol,k.stCol],key:o=>o.id,text:k.text,tabs,act:k.acts,side:k.side,
  after:after??(a=><div className={css.grid}><BarsCard id={page+"-mod"} title={w("This queue by modality","Cette file par modalité")} data={counts(a,k.mod)}/><Ring id={page+"-pri"} title={w("By priority","Par priorité")} data={counts(a,o=>PRIORITY[lang][o.pri])}/></div>)});
 const priTabs:[string,(o:Ord)=>boolean][]=[[PRIORITY[lang].Emergency,o=>o.pri==="Emergency"],[PRIORITY[lang].Urgent,o=>o.pri==="Urgent"],[PRIORITY[lang].Routine,o=>o.pri==="Routine"]];
 const modTabs:[string,(o:Ord)=>boolean][]=[[MODALITY[lang].XR,o=>o.mod==="XR"],["CT",o=>o.mod==="CT"],[MODALITY[lang].US,o=>o.mod==="US"]];
 const L=(d:ListDef<Ord>)=><List d={d}/>;
 const acquired=(o:Ord)=>["To report","Draft","To verify","Verified","Released"].includes(o.st);
 const printBtn=(label:string,doc:string,primary=false)=><Btn primary={primary} icon={Printer} label={label} onClick={()=>c.doc(doc)}/>;
 // lists whose service does not exist yet: drawn head, tabs, columns and side; empty and saying so
 type Any=Record<string,never>;
 const cols=(names:string[]):Col<Any>[]=>names.map(n=>[n,()=>"",()=>""]);
 const ncList=(names:string[],tabs:string[],after?:ReactNode,panel?:{pairs:string[];acts:Act[]})=>{const d=NC<Any>(cols(names),tabs,()=>null);
  const side=panel&&<><h2>—</h2><Kv pairs={panel.pairs.map(x=>[x,""] as [string,ReactNode])}/><div className={ix.rowCol}>{panel.acts.map((a,i)=><Btn key={a.label} primary={i===0} icon={a.icon} label={a.label} onClick={a.run}/>)}</div></>;
  return <List d={{...d,emptySide:side,after:after?()=>after:undefined}}/>;};
 const openRec=(rec:RecKind):Act=>({label:w("Open","Ouvrir"),icon:Eye,run:()=>c.open({kind:"rec",rec})});
 switch(page){
  case "request-queue":return {body:L(qBase(q(o=>o.st==="New"||o.st==="Returned"),[[w("New","Nouvelles"),o=>o.st==="New"],[w("Returned to doctor","Renvoyées au prescripteur"),o=>o.st==="Returned"],[w("Urgent or emergency","Urgent ou urgence vitale"),o=>o.pri!=="Routine"]]))};
  case "screening-review":return {body:L(qBase(q(o=>o.st==="Review"),priTabs))};
  case "arrival-queue":return {body:L(qBase(q(o=>["To schedule","Scheduled","Arrived"].includes(o.st)&&k.mine(o)),[[w("To schedule","À programmer"),o=>o.st==="To schedule"],[w("Expected","Attendus"),o=>o.st==="Scheduled"],[w("Arrived","Arrivés"),o=>o.st==="Arrived"]]))};
  case "scanning-queue":return {body:L(qBase(q(o=>o.st==="Ready"&&k.mine(o)),modTabs))};
  case "reporting-queue":return {body:L(qBase(q(o=>["To report","Draft"].includes(o.st)&&(c.role!=="sonographer"||o.mod==="US")),[[w("To report","À interpréter"),o=>o.st==="To report"],[w("My drafts","Mes brouillons"),o=>o.st==="Draft"],[MODALITY[lang].US,o=>o.mod==="US"]]))};
  case "verification-queue":return {body:L(qBase(q(o=>o.st==="To verify"),[[MODALITY[lang].US,o=>o.mod==="US"],[w("X-ray and CT","Radiographie et scanner"),o=>o.mod!=="US"],[w("Amendments","Rectificatifs"),o=>o.kind==="AMENDMENT"]]))};
  case "critical-findings":return {body:L(qBase(q(o=>!!o.crit),[[CRIT[lang]["Not communicated"],o=>o.crit==="Not communicated"],[w("Waiting acknowledgement","En attente d'accusé de réception"),o=>o.crit==="Communicated"],[CRIT[lang].Acknowledged,o=>o.crit==="Acknowledged"]],
   [k.orderCol,k.patientCol,k.examCol,[w("Communication","Communication"),o=><Pill tone={o.crit==="Acknowledged"?"ok":o.crit==="Communicated"?"warn":"urg"}>{CRIT[lang][o.crit!]}</Pill>,o=>o.crit??""],k.stCol]))};
  case "results-to-release":return {body:L(qBase(q(o=>o.st==="Verified"),[[w("Payment settled","Paiement réglé"),()=>false],[w("Payment outstanding","Paiement en attente"),()=>false]]))};
  case "studies-and-images":return {body:L(qBase(q(acquired),[...modTabs,[w("Not yet reported","Pas encore interprété"),o=>["To report","Draft"].includes(o.st)]],[k.orderCol,k.patientCol,k.examCol,[w("Images","Images"),()=>"—",()=>0],k.stCol]))};
  case "my-imaging-results":return {head:<Btn primary icon={FilePlus} label={w("New order","Nouvelle demande")} onClick={F.neworder}/>,body:L(qBase(q(o=>!!c.user&&o.doctor===c.user),[[w("Waiting","En attente"),o=>!["Released","Verified"].includes(o.st)],[w("To confirm","À confirmer"),o=>o.st==="Released"],[w("Returned to me","Renvoyées vers moi"),o=>o.st==="Returned"]]))};
  case "payment-and-cover":return {body:L({...qBase(q(o=>o.st!=="Cancelled"),[[w("Paid","Payé"),()=>false],[w("Insurance cover","Prise en charge assurance"),()=>false],[w("Not paid","Non payé"),()=>false],[w("Sent to cashier","Envoyé à la caisse"),()=>false]],
   [k.orderCol,k.patientCol,k.examCol,[w("Price","Prix"),()=>"—",()=>0],[w("Payment","Paiement"),()=><Pill tone="rou">{w("Not connected yet","Pas encore relié")}</Pill>,()=>""]],
   ()=><div className={css.grid}><BarsCard id="pay-amt" title={w("Amount by payment status","Montant par statut de paiement")} data={[]}/></div>),
   act:o=>[{label:w("Send to cashier","Envoyer à la caisse"),icon:Banknote,run:()=>F.tocashier()},{label:w("Open","Ouvrir"),icon:Eye,run:()=>c.open({kind:"order",id:o.id})}]})};
  case "schedule":{const times=["07:30","08:00","08:30","09:00","09:30","10:00","10:30","11:00","11:30","14:00","14:30","15:00","15:30"];const wait=q(o=>o.st==="To schedule");
   return {head:<label className={ix.sortl}>{w("Day","Jour")} <input className={ix.input} type="date" value={day} onChange={e=>setDay(e.target.value||facilityToday())}/></label>,body:<>
    <div className={cx(css.card,css.flush)}><div className={ix.scroll}><table className={cx("list-rows",ix.list,ix.sched)}><thead><tr><th>{w("Time","Heure")}</th></tr></thead><tbody>{times.map(t=><tr key={t}><td data-l={w("Time","Heure")}><b>{t}</b></td></tr>)}</tbody></table></div>
     <p className={cx(ix.note,css.line)}>{w("Rooms and machines: ","Salles et appareils : ")+LIST_NOT_CONNECTED[lang]}</p></div>
    <Card id="sched-wait" icon={History} title={w("Waiting to be scheduled","En attente de programmation")}>{wait===null?<p>{w("This list could not be read.","Cette liste n'a pas pu être lue.")}</p>:
     <table className={cx("list-rows",ix.list)}><thead><tr><th>{w("Patient","Patient")}</th><th>{w("Examination","Examen")}</th><th>{w("Priority","Priorité")}</th><th></th></tr></thead><tbody>{wait.length?wait.map(o=><tr key={o.id}><td>{k.who(o)}</td><td>{o.exam}</td><td>{k.pri(o)}</td>
      <td>{k.can("reception","head")?<Btn row icon={CalendarPlus} label={w("Schedule","Programmer")} onClick={()=>F.sched(o)}/>:<Btn row icon={Eye} label={w("Open","Ouvrir")} onClick={()=>c.open({kind:"order",id:o.id})}/>}</td></tr>):<tr><td colSpan={4} className={ix.empty}>{w("Nothing waiting.","Rien en attente.")}</td></tr>}</tbody></table>}</Card>
    <div className={css.grid}><BarsCard id="sched-booked" title={w("Booked slots by machine","Créneaux réservés par appareil")} data={[]}/></div></>};}
  case "new-order":return {body:<Card id="how-orders" icon={FilePlus} title={w("How orders arrive","Comment arrivent les demandes")}><p>{w(`A doctor's order from the consultation reaches the Request queue directly. Register here a paper request or a walk-in (setting: imaging without an appointment is ${c.set.walkIn?"on":"off"}).`,`La demande faite en consultation arrive directement dans les demandes à valider. Enregistrez ici un bon papier ou un patient sans rendez-vous (paramètre : imagerie sans rendez-vous ${c.set.walkIn?"activée":"désactivée"}).`)}</p>
   <div className={ix.rowLine}><Btn primary icon={FilePlus} label={c.role==="doctor"?w("New order","Nouvelle demande"):w("Register an order","Enregistrer une demande")} onClick={F.neworder}/></div></Card>};
  case "patients":{type P={id:string;os:Ord[]};const ps:P[]|null=all?[...new Map(all.map(o=>[o.patientId,{id:o.patientId,os:all.filter(x=>x.patientId===o.patientId)}])).values()]:null;
   const sex=(p:P)=>{const s=c.who[p.id]?.sex;return s==="female"||s==="F"?"F":s==="male"||s==="M"?"M":"";};const nm=(p:P)=>c.who[p.id]?.name??recordNumber(p.id);
   const sexW=(p:P)=>sex(p)==="F"?w("Female","Féminin"):sex(p)==="M"?w("Male","Masculin"):w("Not recorded","Non renseigné");
   return {body:<List<P> d={{rows:ps,key:p=>p.id,text:p=>nm(p)+" "+recordNumber(p.id),cols:[[w("Patient","Patient"),p=><span><b>{nm(p)}</b><small className={css.sub}>{recordNumber(p.id)}</small></span>,nm],[w("Sex","Sexe"),sexW,sexW],[w("Age","Âge"),p=>c.who[p.id]?.age??"—",p=>c.who[p.id]?.age??0],[w("Cover","Prise en charge"),()=>"—",()=>""],[w("Orders","Demandes"),p=>p.os.length,p=>p.os.length]],
    tabs:[[w("Female","Féminin"),p=>sex(p)==="F"],[w("Male","Masculin"),p=>sex(p)==="M"],[w("Insured","Assuré"),()=>false]],act:p=>[{label:w("Open","Ouvrir"),icon:Eye,run:()=>c.open({kind:"patient",id:p.id})}],
    side:p=><><h2>{nm(p)}</h2><Kv pairs={[[w("Number","Numéro"),recordNumber(p.id)],[w("Sex","Sexe"),sexW(p)],[w("Age","Âge"),c.who[p.id]?.age??""],[w("Telephone","Téléphone"),""],[w("Cover","Prise en charge"),w("Not connected yet","Pas encore relié")]]}/><div className={ix.rowCol}><Btn primary icon={Eye} label={w("Open","Ouvrir")} onClick={()=>c.open({kind:"patient",id:p.id})}/></div></>}}/>};}
  case "registers":{const R:[string,string,string,(o:Ord)=>boolean][]=[["Examination register","Registre des examens","exreg",acquired],["Request register","Registre des demandes","reqreg",()=>true],["Contrast register","Registre des produits de contraste","ctreg",()=>false],
    ["Radiation dose register","Registre des doses de rayonnement","dosereg",o=>acquired(o)&&o.mod!=="US"],["Critical findings register","Registre des résultats critiques","critreg",o=>!!o.crit],["Results release register","Registre de remise des résultats","relreg",o=>o.st==="Released"]];
   const r=R[regn];const name=lang==="fr"?r[1]:r[0];
   return {head:printBtn(w("Print ","Imprimer ")+name.toLowerCase(),r[2],true),body:L({...qBase(all?all.filter(r[3]):null,[[w("Today","Aujourd'hui"),o=>o.at?.slice(0,10)===facilityToday()],...modTabs],[[w("Date","Date"),o=>when(o.at),o=>o.at??""],[w("Order","Demande"),o=>o.acc,o=>o.acc],k.patientCol,[w("Examination","Examen"),o=>o.exam,o=>o.exam],k.stCol],()=>null),
    tools:<label className={ix.sortl}>{w("Register","Registre")} <select className={css.select} aria-label={w("Register","Registre")} value={regn} onChange={e=>setRegn(+e.target.value)}>{R.map((x,i)=><option key={x[0]} value={i}>{lang==="fr"?x[1]:x[0]}</option>)}</select></label>,
    act:o=>[{label:w("Open","Ouvrir"),icon:Eye,run:()=>c.open({kind:"order",id:o.id})}]})};}
  case "reports":{const a=all??[];const scans=a.filter(acquired);
   const RD:[string,string,[string,string,string][]][]=[["Activity","Activité",[["Daily activity sheet","Feuille d'activité journalière","daily"],["Examination register","Registre des examens","exreg"],["Request register","Registre des demandes","reqreg"],["Monthly imaging report","Rapport mensuel d’imagerie","monthly"]]],
    ["Turnaround","Délais",[["Turnaround report","Délais de rendu","tat"],["Results release register","Registre de remise des résultats","relreg"]]],
    ["Quality","Qualité",[["Repeat and reject analysis","Analyse des rejets et reprises","rejects"],["Critical findings register","Registre des résultats critiques","critreg"],["Machine and QC summary","Synthèse des contrôles qualité","qcsum"]]],
    ["Safety and dose","Sécurité et dose",[["Radiation dose register","Registre des doses","dosereg"],...(c.role==="head"?[["Staff dose statement","Relevé des dosimètres du personnel","badges"] as [string,string,string]]:[]),["Contrast register","Registre des produits de contraste","ctreg"],["Contrast and consumables stock sheet","Fiche de stock contraste et consommables","stocksheet"]]],
    ...(k.can("head","reception")?[["Money","Argent",[["Tariff list","Liste des tarifs","tariffs"],["Payment and cover status list","État des paiements","paylist"]]] as [string,string,[string,string,string][]]]:[])];
   const t=Math.min(rtab,RD.length-1);
   const charts:ReactNode[]=[<><BarsCard id="r1" title={w("Orders by examination","Demandes par examen")} data={counts(a,o=>o.exam)}/><Ring id="r2" title={w("Orders by modality","Demandes par modalité")} data={counts(a,k.mod)}/><Card id="r3" icon={ChartColumn} title={w("Orders by status","Demandes par statut")}><Cols label={w("Orders by status","Demandes par statut")} data={counts(a,o=>STATUS[lang][o.st])}/></Card></>,
    <><BarsCard id="r4" title={w("Open orders waiting at each step","Demandes ouvertes à chaque étape")} data={counts(a.filter(o=>!["Released","Cancelled"].includes(o.st)),o=>STATUS[lang][o.st])}/><Card id="r5" icon={ChartColumn} title={w("Orders by priority","Demandes par priorité")}><Cols label={w("Orders by priority","Demandes par priorité")} data={counts(a,o=>PRIORITY[lang][o.pri])}/></Card></>,
    <><BarsCard id="r6" title={w("Rejects by reason","Rejets par motif")} data={[]}/><Ring id="r7" title={w("Quality checks","Contrôles qualité")} data={[]}/></>,
    <><Ring id="r8" title={w("Screening results","Résultats des questionnaires")} data={counts(a.filter(o=>o.screening),o=>o.screening)}/><BarsCard id="r9" title={w("Scans with radiation","Examens avec rayonnement")} data={counts(scans.filter(o=>o.mod!=="US"),k.mod)}/></>,
    <><BarsCard id="r10" title={w("Value of orders by payment status","Valeur des demandes par statut de paiement")} data={[]}/></>];
   const tiles:[string,string,number|string,Icon][]=[["Orders","Demandes",a.length,Inbox],["Scans done","Examens réalisés",scans.length,ScanLine],["Verified or released","Vérifiés ou remis",a.filter(o=>o.st==="Verified"||o.st==="Released").length,Signature],["Rejects","Rejets","—",Repeat]];
   return {body:<>
    <ul className={css.tiles}>{tiles.map(([en,fr,n,I])=><li key={en} className={css.tile}><I aria-hidden="true"/><b>{n}</b><span>{lang==="fr"?fr:en}</span></li>)}</ul>
    <div className={ix.tabs} role="group" aria-label={w("Reports","Rapports")}>{RD.map((r,i)=><button key={r[0]} type="button" className={ix.tab} aria-pressed={t===i} onClick={()=>setRtab(i)}>{lang==="fr"?r[1]:r[0]}</button>)}</div>
    <Card id="rep-docs" icon={Printer} title={w("Documents","Documents")}><div className={ix.docs}>{RD[t][2].map(([en,fr,d])=><Btn key={d} icon={FileText} label={lang==="fr"?fr:en} onClick={()=>c.doc(d)}/>)}</div></Card>
    <div className={css.grid}>{charts[RD[t][0]==="Money"?4:t]}</div></>};}
  case "help":{const rows:[string,string,string][]=lang==="fr"?[["Demande","Médecin","Consultation, ou Nouvelle demande"],["Validation et protocole","Radiologue","Demandes à valider"],["Programmation","Accueil imagerie","File des arrivées, Planning"],["Arrivée et identité","Accueil ou manipulateur","File des arrivées"],["Questionnaire de sécurité","Manipulateur ou échographiste","File des arrivées"],["Revue du questionnaire","Radiologue","Revue des questionnaires"],["Examen et images","Manipulateur ou échographiste","Examens à réaliser"],["Compte rendu préliminaire","Radiologue ou échographiste","Comptes rendus à rédiger"],["Vérification","Un second radiologue","Comptes rendus à vérifier"],["Appel critique","Radiologue","Résultats critiques"],["Remise","Accueil ou radiologue","Résultats à remettre"],["Réception","Médecin prescripteur","Mes résultats d'imagerie"]]
    :[["Order","Doctor","Consultation, or New order"],["Vet and protocol","Radiologist","Request queue"],["Schedule","Imaging reception","Arrival queue, Schedule"],["Arrival and identity","Reception or technologist","Arrival queue"],["Safety screening","Radiographer or sonographer","Arrival queue"],["Screening review","Radiologist","Screening review"],["Scan and images","Radiographer or sonographer","Scanning queue"],["Preliminary report","Radiologist or sonographer","Reporting queue"],["Verification","A second radiologist","Verification queue"],["Critical call","Radiologist","Critical findings"],["Release","Reception or radiologist","Results to release"],["Receipt","Ordering doctor","My imaging results"]];
   return {body:<><Card id="help-chain" icon={RouteIcon} title={w("The chain","Le circuit")}><table className={cx("list-rows",ix.list)}><thead><tr><th>{w("Step","Étape")}</th><th>{w("Who","Qui")}</th><th>{w("Where","Où")}</th></tr></thead><tbody>{rows.map(r=><tr key={r[0]}>{r.map(x=><td key={x}>{x}</td>)}</tr>)}</tbody></table></Card>
    <Card id="help-not" icon={Hammer} title={w("Not built in the platform yet","Pas encore construit dans la plateforme")}><p>{w("Vetting, room scheduling inside imaging, arrival queue, image attach and viewer, echography forms, sonographer and reception jobs, critical call log, patient release, machines, QC, dose badges, repeat log, and every printed document except the verified radiology report.","La validation, la programmation par salle, la file des arrivées, l'ajout d'images et la visionneuse, les formulaires d'échographie, les fonctions d'échographiste et d'accueil, le journal des appels critiques, la remise au patient, les appareils, le contrôle qualité, les dosimètres, le journal des reprises et chaque document imprimé sauf le compte rendu de radiologie vérifié.")}</p></Card></>};}
  case "radiation-dose-log":return {head:printBtn(w("Print dose register","Imprimer le registre des doses"),"dosereg"),body:L({...qBase(q(o=>acquired(o)&&o.mod!=="US"),[[MODALITY[lang].XR,o=>o.mod==="XR"],["CT",o=>o.mod==="CT"],[w("Children","Enfants"),o=>(c.who[o.patientId]?.age??99)<16]],
   [k.orderCol,k.patientCol,[w("Examination","Examen"),o=>o.exam,o=>o.exam],["Dose",()=><Pill tone="urg">{w("Not recorded","Non enregistré")}</Pill>,()=>""],[w("By","Par"),()=>"—",()=>""]],a=><div className={css.grid}><BarsCard id="dose-type" title={w("Examinations by type","Examens par type")} data={counts(a,o=>o.exam)}/></div>),
   act:o=>[{label:w("Open","Ouvrir"),icon:Eye,run:()=>c.open({kind:"order",id:o.id})}]})};
  case "repeat-and-reject":return {head:printBtn(w("Print analysis","Imprimer l'analyse"),"rejects"),body:ncList([w("Entry","Entrée"),w("Order","Demande"),w("Modality","Modalité"),w("Reason","Motif"),w("By","Par")],[MODALITY[lang].XR,"CT",MODALITY[lang].US],
   <div className={css.grid}><BarsCard id="rj-r" title={w("By reason","Par motif")} data={[]}/><Ring id="rj-b" title={w("By radiographer","Par manipulateur")} data={[]}/></div>,{pairs:[w("Order","Demande"),w("Reason","Motif"),w("By","Par")],acts:[openRec("Repeat")]})};
  case "rooms-and-machines":return {head:c.role==="head"?<Btn primary icon={Plus} label={w("Add machine","Ajouter un appareil")} onClick={F.addmachine}/>:undefined,body:ncList([w("Machine","Appareil"),w("Room","Salle"),w("Type","Type"),w("Next service","Prochaine maintenance"),w("State","État")],[w("In service","En service"),w("Restricted","Usage restreint"),w("Out of service","Hors service")],undefined,{pairs:[w("State","État"),w("Room","Salle"),w("Serial","Numéro de série"),w("Scanner title","Titre de l'appareil"),w("Next service","Prochaine maintenance")],acts:[openRec("Machine"),{label:w("Report a fault","Signaler une panne"),icon:CircleAlert,run:F.fault}]})};
  case "maintenance-and-qc":return {head:<Btn primary icon={CircleAlert} label={w("Report a fault","Signaler une panne")} onClick={F.fault}/>,body:ncList([w("Record","Enregistrement"),w("Machine","Appareil"),w("What","Objet"),w("Date","Date"),w("State","État")],[w("Work orders open","Bons de travail ouverts"),w("QC due","Contrôles à faire"),w("Done","Fait"),w("Failed","Non conforme")],
   <div className={css.grid}><Ring id="mq-s" title={w("Records by state","Enregistrements par état")} data={[]}/><BarsCard id="mq-m" title={w("Records by machine","Enregistrements par appareil")} data={[]}/></div>,{pairs:[w("Machine","Appareil"),w("What","Objet"),w("State","État"),w("Date","Date")],acts:[openRec("Maint"),{label:w("Open","Ouvrir")+" · "+w("QC check","Contrôle qualité"),icon:Eye,run:()=>c.open({kind:"rec",rec:"QC"})},{label:w("Record result","Enregistrer le résultat"),icon:ClipboardCheck,run:F.qc},{label:w("Update","Mettre à jour"),icon:ClipboardCheck,run:F.wo},{label:w("Print","Imprimer"),icon:Printer,run:()=>c.doc("maintrep")}]})};
  case "staff-dose-badges":return {head:c.role==="head"?<><Btn primary icon={Plus} label={w("Enter readings","Saisir les relevés")} onClick={F.badge}/>{printBtn(w("Print statement","Imprimer le relevé"),"badges")}</>:undefined,
   body:ncList([w("Badge","Dosimètre"),w("Wearer","Porteur"),w("Job","Fonction"),w("Last month","Mois dernier"),w("This year","Cette année"),w("State","État")],[w("Worn","Porté"),w("Sent for reading","Envoyé en lecture")],<div className={css.grid}><BarsCard id="bd-y" title={w("Year to date, mSv","Cumul de l'année, mSv")} data={[]}/></div>,{pairs:[w("Badge","Dosimètre"),w("Period","Période"),w("Month","Mois"),w("Year","Année")],acts:[openRec("Badge")]})};
  case "contrast-and-consumables":return {head:<Btn primary icon={Minus} label={w("Record use or count","Noter une utilisation ou un inventaire")} onClick={F.use}/>,body:ncList([w("Item","Article"),w("Kind","Nature"),w("On hand","En stock"),w("Minimum","Minimum"),w("Lot and expiry","Lot et péremption"),w("State","État")],[w("Contrast","Produit de contraste"),w("Consumable","Consommable"),w("Low","Bas")],
   <div className={css.grid}><BarsCard id="st-h" title={w("On hand","En stock")} data={[]}/></div>,{pairs:[w("On hand","En stock"),w("Minimum","Minimum"),w("Lot","Lot"),w("Expiry","Péremption")],acts:[openRec("Item"),{label:w("Record use or count","Noter une utilisation ou un inventaire"),icon:Minus,run:F.use}]})};
  case "tariffs":return {head:printBtn(w("Print tariff list","Imprimer la liste des tarifs"),"tariffs"),body:ncList(["Code",w("Examination","Examen"),w("Group","Groupe"),w("Cash price","Prix comptant"),w("Insurance price","Prix assurance")],[MODALITY[lang].XR,"CT",w("Obstetric","Obstétrique"),w("Abdominal","Abdominale"),w("Cardiac echo","Échocardiographie"),w("Small parts","Parties molles"),"Doppler"],undefined,{pairs:[w("Cash","Comptant"),w("Insurance","Assurance"),w("From","Depuis")],acts:[openRec("Tariff")]})};
  case "approvals":return {head:<Btn primary icon={Plus} label={w("Draft a new version","Rédiger une nouvelle version")} onClick={F.newcfg}/>,body:ncList([w("Item","Rubrique"),w("Kind","Nature"),w("Drafted by","Rédigé par"),w("State","État")],[w("Waiting approval","En attente d'approbation"),w("Active","Actif"),w("Retired","Retiré")],undefined,{pairs:[w("Kind","Nature"),w("Drafted by","Rédigé par"),w("State","État")],acts:[openRec("Config"),{label:w("Decide","Décider"),icon:CheckCheck,run:F.decide}]})};
  case "audit-trail":return {body:ncList([w("When","Quand"),w("Who","Qui"),w("Action","Action")],[w("Orders","Demandes"),w("Other","Autre")],undefined,{pairs:[w("When","Quand"),w("Who","Qui"),w("Action","Action")],acts:[]})};
  case "settings":{const S:[keyof Settings,string,string][]=[["twoPerson","A report is verified by a different person from its author","Un compte rendu est vérifié par une autre personne que son auteur"],["reviewerDiffers","A risky screening is reviewed by someone other than the requester","Un questionnaire à risque est revu par une autre personne que le prescripteur"],
    ["ackByRequester","Only the ordering doctor may acknowledge","Seul le médecin prescripteur peut accuser réception"],["walkIn","Imaging without an appointment","Imagerie sans rendez-vous"],["payFirst","Payment before the scan (never for emergencies)","Paiement avant l'examen (jamais pour les urgences)"],["sonoPrelim","Sonographer writes preliminary echography reports","L'échographiste rédige les comptes rendus préliminaires d'échographie"]];
   return {body:<>
    <Card id="set-rules" icon={Settings} title={w("Workflow rules","Règles de circuit")}><div className={ix.rowCol}>{S.map(([key,en,fr])=><label key={key} className={ix.chk}><input type="checkbox" checked={!!c.set[key]} onChange={e=>c.setSet({...c.set,[key]:e.target.checked})}/> <span>{lang==="fr"?fr:en}</span></label>)}</div>
     <p className={ix.note}>{w("A verified report is never edited, whatever the settings say.","Un compte rendu vérifié n'est jamais modifié, quels que soient les paramètres.")}</p></Card>
    <Card id="set-pacs" icon={Plug} title={w("Image system (PACS) and scanners","Système d'images (PACS) et appareils")}><Kv pairs={[[w("Viewer address","Adresse de la visionneuse"),c.set.pacs||w("Not set","Non renseignée")],[w("DICOM worklist","Liste de travail DICOM"),c.set.viewerUrl||w("Not set","Non renseignée")],[w("Scanner time zone","Fuseau horaire des appareils"),useFacilityTz()]]}/>
     <div className={ix.rowLine}><Btn icon={Plug} label={w("Edit connection","Modifier la connexion")} onClick={F.pacsset}/><Btn icon={RefreshCw} label={w("Send worklist to scanners","Envoyer la liste aux appareils")} onClick={()=>c.toast(w("Worklist: no scanner address is set.","Liste de travail : aucune adresse d'appareil n'est renseignée."))}/></div></Card>
    <Card id="set-cfg" icon={FileCog} title={w("Rooms, protocols, templates and screening questions","Salles, protocoles, modèles et questionnaires de sécurité")}><div className={ix.rowLine}>
     <a className={cx("button-secondary",css.btn)} href={imagingHref("rooms-and-machines")}><Monitor aria-hidden="true"/>{TITLES[lang]["rooms-and-machines"][0]}</a>
     <a className={cx("button-secondary",css.btn)} href={imagingHref("approvals")}><CheckCheck aria-hidden="true"/>{TITLES[lang].approvals[0]}</a>
     <Btn icon={Plus} label={w("Draft a new version","Rédiger une nouvelle version")} onClick={F.newcfg}/></div></Card></>};}
 }
}
function useFacilityTz(){const p=useFacilityProfile();return p.timeZone??"Africa/Douala";}

function PageBody({page}:{page:ImagingPage}){
 const c=useWs();const d=usePages(page);const [title,sub]=TITLES[c.lang][page];
 return <div className={css.page}><Head variant="imaging" icon={PAGE_ICON[page]} title={title} sub={sub} actions={d.head}/>{d.body}</div>;
}

/** One drawn imaging page. */
export function ImagingDrawnPage({page,profile,user=null,staffId=null,order=null}:{page:ImagingPage;profile?:string|null;user?:string|null;staffId?:string|null;order?:string|null}){
 return <Workspace profile={profile??null} user={user} staffId={staffId} forceRole={page==="my-imaging-results"?"doctor":undefined}>{(c,gate,reload)=>gate!=="open"?<div className={css.page}><Head variant="imaging" icon={PAGE_ICON[page]} title={TITLES[c.lang][page][0]} sub={TITLES[c.lang][page][1]}/><GateMessage gate={gate} lang={c.lang} onRetry={reload}/></div>
  :<Routed page={page} order={order}/>}</Workspace>;
}
function Routed({page,order}:{page:ImagingPage|null;order:string|null}){
 const c=useWs();
 useEffect(()=>{if(order)c.open({kind:"order",id:order});// eslint-disable-next-line react-hooks/exhaustive-deps
 },[order]);
 if(c.view?.kind==="order")return <OrderRecord id={c.view.id}/>;
 if(c.view?.kind==="patient")return <PatientRecord id={c.view.id}/>;
 if(c.view?.kind==="rec")return <RecordPreview rec={c.view.rec}/>;
 return page?<PageBody page={page}/>:<Home/>;
}

// ---------------- the role home (My work) ----------------
const ROLE_TITLE:Record<Lang,Record<ImagingRole,string>>={en:{reception:"Imaging reception",radiographer:"Radiographer",sonographer:"Sonographer",radiologist:"Radiologist",head:"Head of imaging",doctor:"Ordering doctor"},
 fr:{reception:"Accueil imagerie",radiographer:"Manipulateur en radiologie",sonographer:"Échographiste",radiologist:"Radiologue",head:"Chef du service d'imagerie",doctor:"Médecin prescripteur"}};
const ROLE_QUEUES:Record<ImagingRole,ImagingPage[]>={reception:["request-queue","arrival-queue","results-to-release"],radiographer:["arrival-queue","scanning-queue"],
 sonographer:["arrival-queue","scanning-queue","reporting-queue"],radiologist:["request-queue","screening-review","reporting-queue","verification-queue","critical-findings"],
 head:["request-queue","screening-review","arrival-queue","scanning-queue","reporting-queue","verification-queue","critical-findings","results-to-release"],doctor:[]};
const IN_Q:Partial<Record<ImagingPage,(o:Ord,k:ReturnType<typeof useOrderKit>)=>boolean>>={"request-queue":o=>o.st==="New"||o.st==="Returned","screening-review":o=>o.st==="Review",
 "arrival-queue":(o,k)=>["To schedule","Scheduled","Arrived"].includes(o.st)&&k.mine(o),"scanning-queue":(o,k)=>o.st==="Ready"&&k.mine(o),"reporting-queue":(o,k)=>["To report","Draft"].includes(o.st)&&(k.role!=="sonographer"||o.mod==="US"),
 "verification-queue":o=>o.st==="To verify","critical-findings":o=>critOpen(o),"results-to-release":o=>o.st==="Verified"};
function Home(){
 const k=useOrderKit();const {c,w,lang,role,F}=k;const all=c.orders;
 const work=useMemo(()=>all?all.filter(o=>k.next(o)).sort((a,b)=>Number(critOpen(b))-Number(critOpen(a))||PRI[a.pri]-PRI[b.pri]):null,[all,k]);
 const today=useMemo(()=>new Intl.DateTimeFormat(lang==="fr"?"fr-FR":"en-GB",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:"Africa/Douala"}).format(new Date()),[lang]);
 const todays=(all??[]).filter(o=>o.at?.slice(0,10)===facilityToday());
 const tiles:[string,string,number|string,Icon,string][]=[...ROLE_QUEUES[role].map(p=>[TITLES[lang][p][0],p,all?all.filter(o=>IN_Q[p]!(o,k)).length:"—",PAGE_ICON[p],imagingHref(p)] as [string,string,number|string,Icon,string]),
  ...(role==="head"?[[TITLES[lang].approvals[0],"approvals","—",CheckCheck,imagingHref("approvals")],[TITLES[lang]["maintenance-and-qc"][0],"maintenance-and-qc","—",Wrench,imagingHref("maintenance-and-qc")]] as [string,string,number|string,Icon,string][]:[]),
  ...(role==="doctor"?[[TITLES[lang]["my-imaging-results"][0],"my-imaging-results",(all??[]).filter(o=>o.doctor===c.user&&o.st==="Released").length,ClipboardList,imagingHref("my-imaging-results")]] as [string,string,number|string,Icon,string][]:[])];
 const first=work?.[0];
 const takeNext=()=>{if(!first){c.toast(w("Nothing is waiting.","Rien n'attend."));return;}c.open({kind:"order",id:first.id});k.next(first)?.[2](first);};
 const findBox=()=>c.form({title:w("Find a patient or order","Rechercher un patient ou une demande"),icon:Search,submit:w("Find","Rechercher"),fields:[{id:"q",label:w("Name, patient number or order number","Nom, numéro de patient ou numéro de demande"),req:true}],
  then:x=>c.find(String(x.q))});
 const stages:Drawn[]=["New","To schedule","Scheduled","Ready","To report","To verify","Released"];
 return <div className={css.page} data-imaging-home={role}>
  <div className={ix.hero}>
   <div className={ix.greet}><span>{w("Welcome back,","Bon retour,")}</span><b>{c.user??""}</b><small>{ROLE_TITLE[lang][role]} · {w("Imaging","Imagerie")} · {today}</small></div>
   {role==="doctor"?<button type="button" className={cx("button-primary",css.btn,ix.heroBtn)} onClick={F.neworder}><FilePlus aria-hidden="true"/>{w("New order","Nouvelle demande")}</button>
    :<button type="button" className={cx("button-primary",css.btn,ix.heroBtn)} onClick={takeNext}><Play aria-hidden="true"/>{role==="reception"?w("Attend next","Recevoir le suivant"):w("Take next","Prendre le suivant")}</button>}
   <button type="button" className={cx("button-secondary",css.btn,ix.heroBtn)} onClick={findBox}><Search aria-hidden="true"/>{w("Find","Rechercher")}</button>
   <button type="button" className={cx("button-secondary",css.btn,ix.heroBtn)} onClick={()=>c.resume?c.open({kind:"order",id:c.resume[1]}):c.toast(w("Nothing to resume yet: open a record first.","Rien à reprendre : ouvrez d'abord un dossier."))}><RotateCcw aria-hidden="true"/>{w("Resume","Reprendre")}</button>
  </div>
  {(all??[]).some(critOpen)&&k.can("radiologist","head","doctor")&&<div className={css.crit} role="alert"><TriangleAlert aria-hidden="true"/>{w("A critical finding is waiting.","Un résultat critique est en attente.")} <Btn row icon={Eye} label={w("Open","Ouvrir")} onClick={()=>c.open({kind:"order",id:(all??[]).find(critOpen)!.id})}/></div>}
  <div className={css.tiles}>{tiles.map(([l,key,n,I,href])=><a key={key} className={cx(css.tile,ix.tileBtn)} href={href}><I aria-hidden="true"/><b>{n}</b><span>{l}</span></a>)}</div>
  <div className={css.split}>
   <Card flush id="home-queue" icon={ListChecks} title={w("My work queue","Ma file de travail")}>
    {work===null?<StateMessage kind="unavailable" lang={lang} message={w("This list could not be read. This does not mean it is empty.","Cette liste n'a pas pu être lue. Cela ne signifie pas qu'elle est vide.")}/>:
    <div className={ix.scroll}><table className={cx("list-rows",ix.list)}><thead><tr><th>{w("Patient","Patient")}</th><th>{w("Examination","Examen")}</th><th>{w("Priority","Priorité")}</th><th>{w("Status","Statut")}</th><th>{w("Next step","Étape suivante")}</th></tr></thead>
     <tbody>{work.length?work.slice(0,9).map(o=>{const n=k.next(o)!;return <tr key={o.id}><td>{k.who(o)}</td><td>{o.exam}<small className={css.sub}>{o.acc}</small></td><td>{k.pri(o)}</td><td>{k.st(o)}</td><td><Btn row icon={n[1]} label={n[0]} onClick={()=>n[2](o)}/></td></tr>;})
      :<tr><td colSpan={5} className={ix.empty}>{w("Nothing is waiting for you.","Rien ne vous attend.")}</td></tr>}</tbody></table></div>}
   </Card>
   <aside className={cx(css.card,css.side)}>{first?<><small className={css.sub}>{w("First in line","Premier de la file")}</small>{k.side(first)}</>:<><h2>{w("All clear","Rien en attente")}</h2><p>{w("Nothing is waiting for you.","Rien ne vous attend.")}</p></>}</aside>
  </div>
  <div className={css.grid}>
   <Card id="home-stage" icon={ChartColumn} title={w("Today's orders by stage","Demandes du jour par étape")}><Cols label={w("Today's orders by stage","Demandes du jour par étape")} data={stages.map(s=>[STATUS[lang][s],todays.filter(o=>o.st===s).length])}/></Card>
   <Ring id="home-mod" title={w("Orders by modality","Demandes par modalité")} data={counts(todays,k.mod)}/>
   <Card id="home-latest" icon={History} title={w("Latest activity","Activité récente")}><ul className={ix.actL}><li className={ix.empty}>{LIST_NOT_CONNECTED[lang]}</li></ul></Card>
  </div>
 </div>;
}

/** The drawn role home (My work), inside the shell's home. */
export function ImagingHome({user,profile}:{user:string|null;profile:string|null}){
 return <Workspace profile={profile} user={user}>{(c,gate,reload)=>gate!=="open"?<div className={css.page}><GateMessage gate={gate} lang={c.lang} onRetry={reload}/></div>:<Routed page={null} order={null}/>}</Workspace>;
}

