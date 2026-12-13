"use client";
/**
 * The imaging workspace as the owner drew it (8-imaging.html, radiology and echography, 13 December 2026): the role home (My work), the
 * eight queues, the schedule, new order, patients, studies, registers, reports, help and the equipment, money and records pages.
 *
 * Data only from the existing M12 service through the imaging BFF (worklists requests, screening, acquisition and verification, and the
 * critical-finding list when that route is connected). Each order's drawn status is read from the service's own states; nothing is decided
 * here and every step is done on the existing imaging screens, which the service re-authorises. Drawn steps with no service yet (vetting,
 * arrival, release, machines, quality checks, dose and repeat logs, payment, tariffs) keep their drawn place: a button that cannot be
 * pressed and says why, a list with one honest line. No number is made up. M12 stays behind its gate (Issue #71): when it is not switched
 * on the page says so and reads nothing else.
 */
import Link from "next/link";
import {useCallback,useEffect,useMemo,useState,type ReactNode} from "react";
import {TriangleAlert,BookOpen,Banknote,CalendarDays,CalendarPlus,ChartColumn,CheckCheck,CircleHelp,ClipboardCheck,DoorOpen,Droplet,Eye,FilePen,FilePlus,FileText,
 History,IdCard,Image as ImageIcon,Inbox,Monitor,Phone,Play,Printer,Radiation,Repeat,RotateCcw,ScanLine,Search,Send,Settings,ShieldCheck,ShieldHalf,Signature,Tag,Users,Wrench} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {imaging} from "../../lib/imaging/client";
import {recordPath} from "../record-detail/detail-routes.mjs";
import {recordNumber} from "../../lib/registry/patient-search";
import {usePatientIdentities,type PatientIdentity} from "../shared-pickers/pickers";
import {StateMessage} from "../dashboards/kit";
import {carry} from "../imaging/ImagingWorkbench";
import {Bars,Card,Cols,Empty,GoButton,Head,Line,NotBuilt,Pager,SearchBox,SpecPage,Table,Tabs,Tiles,cx,drawnCss as css,type Icon,type Kpi,type Lang} from "../drawn-work/DrawnWork";
import {CRIT,IMAGING_PAGES,MISSING,MODALITY,PRIORITY,PRIORITY_TONE,SPEC_TEXT,STATUS,STATUS_TONE,T,TITLES,imagingHref,type Drawn,type ImagingPage,type ImagingText,type Pri} from "./imaging-drawn-text";

/** The drawn menu icons (Tabler in the drawing, the closest Lucide here). */
export const PAGE_ICON:Record<ImagingPage,Icon>={"request-queue":Inbox,"screening-review":ShieldCheck,"arrival-queue":DoorOpen,"scanning-queue":ScanLine,"reporting-queue":FileText,
 "verification-queue":Signature,"critical-findings":TriangleAlert,"results-to-release":Send,schedule:CalendarDays,"new-order":FilePlus,patients:Users,"studies-and-images":ImageIcon,
 "radiation-dose-log":Radiation,"repeat-and-reject":Repeat,registers:BookOpen,reports:ChartColumn,help:CircleHelp,"rooms-and-machines":Monitor,"maintenance-and-qc":Wrench,
 "staff-dose-badges":IdCard,"contrast-and-consumables":Droplet,"payment-and-cover":Banknote,tariffs:Tag,approvals:CheckCheck,"audit-trail":History,settings:Settings};
export const isImagingPage=(v:string):v is ImagingPage=>(IMAGING_PAGES as readonly string[]).includes(v);

// ---------------- reads ----------------
type Row={requestId:string;accessionNumber:string;patientId:string;procedureDisplay:string;modalityCode:string;priority:string;screeningState:string;lifecycleState:string;
 cancelledAt:string|null;indication?:string;requestedAt?:string;createdAt?:string};
type VerifyRow={versionId:string;requestId:string;accessionNumber:string;kind:string;authorId:string;submittedAt:string;criticalFinding:boolean;patientId?:string};
type Attempt={outcomeCode:string};
type AlertRow={alertId:string;requestId:string;patientId:string;accessionNumber:string;procedureDisplay:string;modalityCode:string;status:string;raisedAt:string;attempts:Attempt[]};
type Source="requests"|"screening"|"acquisition"|"verification"|"alerts";
const ROUTE:Record<Source,string>={requests:"worklists/requests",screening:"worklists/screening",acquisition:"worklists/acquisition",verification:"worklists/verification",alerts:"critical-alerts?state=all"};
type Gate="open"|"dark"|"cell"|"signin"|"forbidden";
type Lists={requests?:Row[]|null;screening?:Row[]|null;acquisition?:Row[]|null;verification?:VerifyRow[]|null;alerts?:AlertRow[]|null};

/** Reads the asked worklists. A failed list is null (never shown as empty); a refusal of the whole module replaces the page. */
function useImaging(sources:Source[]){
 const [lists,setLists]=useState<Lists>({});
 const [gate,setGate]=useState<Gate>("open");
 const key=sources.join(",");
 const load=useCallback(async()=>{
  const wanted=key?key.split(",") as Source[]:[];
  const found=await Promise.all(wanted.map(s=>imaging<{items:unknown[]}>("GET",ROUTE[s])));
  const next:Lists={};let refused:Gate|null=null;
  found.forEach((r,i)=>{const s=wanted[i];
   if(r.ok&&Array.isArray(r.data?.items)){(next as Record<string,unknown>)[s]=r.data.items;return;}
   (next as Record<string,unknown>)[s]=null;
   if(r.ok||s==="alerts")return;
   refused??=r.error==="module_not_authorized"?"dark":r.error==="cell_not_integrated"?"cell":r.status===401?"signin":r.status===403&&s==="requests"?"forbidden":null;
  });
  setGate(refused??"open");setLists(next);
 },[key]);
 useEffect(()=>{void load();},[load]);
 useAutoRefresh(()=>load(),gate==="open");
 return {lists,gate,load};
}
function GateMessage({gate,lang,onRetry}:{gate:Gate;lang:Lang;onRetry:()=>void}){
 const fr=lang==="fr";
 if(gate==="dark")return <StateMessage kind="unavailable" lang={lang} title={fr?"L'imagerie n'est pas activée":"Imaging is not switched on"} message={fr?"Le module reste inactif tant que l'hôpital n'a pas configuré son autorisation.":"The module is dark until the hospital configures its authorisation."}/>;
 if(gate==="cell")return <StateMessage kind="unavailable" lang={lang} message={fr?"L'imagerie n'est pas encore reliée à cet établissement.":"Imaging is not connected to this facility yet."} onRetry={onRetry}/>;
 if(gate==="signin")return <StateMessage kind="login" lang={lang} message={fr?"Votre session est terminée. Reconnectez-vous avec votre matricule et votre code PIN.":"Your session has ended. Sign in again with your staff ID and PIN."}/>;
 return <StateMessage kind="denied" lang={lang} message={fr?"Votre fonction ne donne pas accès à cet écran.":"Your job does not include this screen."}/>;
}

// ---------------- one order, in the drawing's words ----------------
type Crit="Not communicated"|"Communicated"|"Acknowledged";
type Ord={id:string;acc:string;patientId:string;exam:string;mod:"XR"|"CT"|"US"|"OTHER";pri:Pri;st:Drawn;question:string;screening:string;at:string|null;
 kind?:string;crit?:Crit;alertId?:string;critFlag?:boolean};
const modOf=(code:string):Ord["mod"]=>/^(CT)$/i.test(code)?"CT":/^(US)$/i.test(code)?"US":/^(CR|DX|RF|MG|XA|DR|XR|PX|IO)$/i.test(code)?"XR":"OTHER";
const priOf=(p:string):Pri=>p==="STAT"?"Emergency":p==="ASAP"||p==="URGENT"?"Urgent":"Routine";
/** The drawn status from the service's lifecycle and screening states (vetting, arrival and release do not exist yet, so New, Returned, Arrived, Ready, Draft and Released never show). */
function drawnState(r:Row):Drawn{
 if(r.cancelledAt)return "Cancelled";
 switch(r.lifecycleState){
  case "REQUESTED":return r.screeningState==="PENDING_REVIEW"?"Review":r.screeningState==="REVIEW_DECLINED"?"Declined":"To schedule";
  case "SCHEDULED":return "Scheduled";
  case "ACQUIRED":return "To report";
  case "REPORTED":return "To verify";
  case "VERIFIED":return "Verified";
  default:return "To schedule";
 }
}
const fromRow=(r:Row):Ord=>({id:r.requestId,acc:r.accessionNumber,patientId:r.patientId,exam:r.procedureDisplay||r.accessionNumber,mod:modOf(r.modalityCode),pri:priOf(r.priority),
 st:drawnState(r),question:r.indication??"",screening:r.screeningState,at:r.requestedAt??r.createdAt??null});
const critOf=(a:AlertRow):Crit=>a.status==="ACKNOWLEDGED"?"Acknowledged":(a.attempts??[]).some(x=>x.outcomeCode==="REACHED")?"Communicated":"Not communicated";
const PRI_ORDER:Record<Pri,number>={Emergency:0,Urgent:1,Routine:2};
const byPriority=(a:Ord[])=>a.map((o,i)=>[o,i] as const).sort((x,y)=>PRI_ORDER[x[0].pri]-PRI_ORDER[y[0].pri]||x[1]-y[1]).map(x=>x[0]);

/** The imaging role of this sign-in, from the job the server confirmed (radiographer R18, sonographer R17, radiologist R19, head JOB-RADIOLOGIST-2). */
export type ImagingRole="reception"|"radiographer"|"sonographer"|"radiologist"|"head";
export const imagingRole=(profile:string|null|undefined):ImagingRole=>profile==="JOB-RADIOLOGIST-2"?"head":profile==="R19"||profile==="JOB-RADIOLOGIST"?"radiologist":profile==="R17"?"sonographer":profile==="R18"||profile==="JOB-RADIOGRAPHER"?"radiographer":"reception";

type Step={label:string;icon:Icon;href?:string;screen?:"M12-S01"|"M12-S02"|"M12-S03"|"M12-S04"|"M12-S06"|"M12-S07";why?:string};
/** The one drawn next step of an order for this role. A step with a screen opens it with the order; a step with no service is shown, not pressable. */
function nextStep(o:Ord,role:ImagingRole,t:ImagingText,notBuilt:string):Step|null{
 const rad=role==="radiologist"||role==="head";
 if(o.crit==="Not communicated"&&rad)return {label:t.recordCall,icon:Phone,href:screenPath("M12-S01")+(o.alertId?"?alert="+o.alertId:"")};
 if(o.st==="Review"&&rad)return {label:t.reviewScreening,icon:ShieldHalf,screen:"M12-S02"};
 if(o.st==="To schedule"&&(role==="reception"||role==="head"))return {label:t.schedule,icon:CalendarPlus,screen:"M12-S03"};
 if(o.st==="Scheduled"&&(role==="reception"||role==="radiographer"&&o.mod!=="US"||role==="sonographer"&&o.mod==="US"))return {label:t.checkIn,icon:DoorOpen,why:notBuilt};
 if(o.st==="To report"&&(rad||role==="sonographer"&&o.mod==="US"))return {label:role==="sonographer"?t.measureDraft:t.writeReport,icon:FilePen,screen:"M12-S06"};
 if(o.st==="To verify"&&rad)return {label:t.verify,icon:Signature,screen:"M12-S07"};
 if(o.st==="Verified"&&o.crit!=="Not communicated"&&(role==="reception"||rad))return {label:t.release,icon:Send,why:notBuilt};
 return null;
}
function StepButton({step,o,primary,row}:{step:Step;o:Ord;primary?:boolean;row?:boolean}){
 if(step.why)return <NotBuilt row={row} primary={primary} icon={step.icon} label={step.label} why={step.why}/>;
 const href=step.href??screenPath(step.screen!);
 return <GoButton row={row} primary={primary} href={href} icon={step.icon} label={step.label} onClick={step.screen?()=>carry(o.id):undefined}/>;
}
const openHref=(o:Ord)=>recordPath("imagingRequest",o.id)??screenPath("M12-S01");

function useWords(){
 const [raw]=useShellLanguage();useFacilityProfile();
 const lang:Lang=raw==="fr"?"fr":"en";
 return {lang,t:T[lang]};
}
function Pill({tone,children,outline=true}:{tone:string;children:ReactNode;outline?:boolean}){return <span className={cx(outline?css.opill:css.pill,(css as Record<string,string>)[tone])}>{children}</span>;}
function Who({o,who,lang}:{o:Ord;who:PatientIdentity|undefined;lang:Lang}){
 const t=T[lang];
 const sex=who?.sex==="female"||who?.sex==="F"?t.female:who?.sex==="male"||who?.sex==="M"?t.male:t.notRecorded;
 return <span><b>{who?.loading?(lang==="fr"?"Chargement du nom…":"Loading name…"):who?.name??(lang==="fr"?"Nom inconnu":"Name not known")}</b>
  <small className={css.sub}>{recordNumber(o.patientId)} · {sex}{who?.age!=null?" · "+who.age+" "+t.years:""}</small></span>;
}
const when=(v:string|null)=>v?showTime(v):"—";

// ---------------- the order queues ----------------
type QueueDef={source:Source[];rows:(l:Lists)=>Ord[]|null;tabs:(t:ImagingText)=>{key:string;label:string;test?:(o:Ord)=>boolean;unknown?:string}[];
 cols?:"slot"|"images"|"crit";missing?:keyof (typeof MISSING)["en"]};
const reqs=(l:Lists,f:(o:Ord)=>boolean)=>l.requests?l.requests.map(fromRow).filter(f):null;
const withAlerts=(rows:Ord[],l:Lists)=>{const open=new Map((l.alerts??[]).map(a=>[a.requestId,a]));return rows.map(o=>{const a=open.get(o.id);return a?{...o,crit:critOf(a),alertId:a.alertId}:o;});};
const QUEUES:Partial<Record<ImagingPage,QueueDef>>={
 "request-queue":{source:[],rows:()=>[],missing:"request-queue",tabs:t=>[{key:"new",label:t.new},{key:"returned",label:t.returnedToDoctor},{key:"urgent",label:t.urgentOrEmergency}]},
 "screening-review":{source:["screening"],rows:l=>l.screening?l.screening.map(fromRow):null,tabs:t=>[{key:"Emergency",label:t.emergency,test:o=>o.pri==="Emergency"},{key:"Urgent",label:t.urgent,test:o=>o.pri==="Urgent"},{key:"Routine",label:t.routine,test:o=>o.pri==="Routine"}]},
 "arrival-queue":{source:["requests"],rows:l=>reqs(l,o=>o.st==="To schedule"||o.st==="Scheduled"),tabs:t=>[{key:"ts",label:t.toSchedule,test:o=>o.st==="To schedule"},{key:"ex",label:t.expected,test:o=>o.st==="Scheduled"},{key:"ar",label:t.arrived,test:()=>false,unknown:"arrival"}]},
 "scanning-queue":{source:["acquisition"],rows:l=>l.acquisition?l.acquisition.map(fromRow):null,tabs:t=>[{key:"XR",label:t.xray,test:o=>o.mod==="XR"},{key:"CT",label:t.ct,test:o=>o.mod==="CT"},{key:"US",label:t.ultrasound,test:o=>o.mod==="US"}]},
 "reporting-queue":{source:["requests"],rows:l=>reqs(l,o=>o.st==="To report"),tabs:t=>[{key:"tr",label:t.toReport,test:o=>o.st==="To report"},{key:"dr",label:t.myDrafts,unknown:"drafts"},{key:"US",label:t.ultrasound,test:o=>o.mod==="US"}]},
 "verification-queue":{source:["verification","requests"],rows:l=>{if(!l.verification)return null;const by=new Map((l.requests??[]).map(r=>[r.requestId,r]));
  return l.verification.map(v=>{const r=by.get(v.requestId);const base=r?fromRow(r):{id:v.requestId,acc:v.accessionNumber,patientId:v.patientId??"",exam:v.accessionNumber,mod:"OTHER" as const,pri:"Routine" as const,question:"",screening:"",at:null};
   return {...base,st:"To verify" as Drawn,kind:v.kind,critFlag:v.criticalFinding,at:v.submittedAt};});},
  tabs:t=>[{key:"US",label:t.ultrasound,test:o=>o.mod==="US"},{key:"XRCT",label:t.xrayAndCt,test:o=>o.mod==="XR"||o.mod==="CT"},{key:"AM",label:t.amendments,test:o=>o.kind==="AMENDMENT"}]},
 "critical-findings":{source:["alerts"],cols:"crit",rows:l=>l.alerts?l.alerts.map(a=>({id:a.requestId,acc:a.accessionNumber,patientId:a.patientId,exam:a.procedureDisplay||a.accessionNumber,mod:modOf(a.modalityCode),pri:"Routine" as Pri,st:"Verified" as Drawn,question:"",screening:"",at:a.raisedAt,crit:critOf(a),alertId:a.alertId})):null,
  tabs:t=>[{key:"nc",label:t.notCommunicated,test:o=>o.crit==="Not communicated"},{key:"wa",label:t.waitingAck,test:o=>o.crit==="Communicated"},{key:"ak",label:t.acknowledged,test:o=>o.crit==="Acknowledged"}]},
 "results-to-release":{source:["requests","alerts"],rows:l=>{const r=reqs(l,o=>o.st==="Verified");return r&&withAlerts(r,l);},tabs:t=>[{key:"ps",label:t.paymentSettled,unknown:"payment"},{key:"po",label:t.paymentOutstanding,unknown:"payment"}]},
 "studies-and-images":{source:["requests"],cols:"images",rows:l=>reqs(l,o=>o.st==="To report"||o.st==="To verify"||o.st==="Verified"),tabs:t=>[{key:"XR",label:t.xray,test:o=>o.mod==="XR"},{key:"CT",label:t.ct,test:o=>o.mod==="CT"},{key:"US",label:t.ultrasound,test:o=>o.mod==="US"},{key:"ny",label:t.notYetReported,test:o=>o.st==="To report"}]},
};
const PER_PAGE=8;

function OrderQueue({page,role}:{page:ImagingPage;role:ImagingRole}){
 const {lang,t}=useWords();const def=QUEUES[page]!;const [title,sub]=TITLES[lang][page];
 const {lists,gate,load}=useImaging(def.source);
 const rows=useMemo(()=>{const r=def.rows(lists);return r&&byPriority(r);},[def,lists]);
 const identities=usePatientIdentities([...new Set((rows??[]).map(o=>o.patientId))]);
 const [tab,setTab]=useState("all"),[q,setQ]=useState(""),[pg,setPg]=useState(1),[sel,setSel]=useState<string|null>(null);
 if(gate!=="open")return <div className={css.page}><Head variant="imaging" icon={PAGE_ICON[page]} title={title} sub={sub}/><GateMessage gate={gate} lang={lang} onRetry={()=>void load()}/></div>;
 const tabs=def.tabs(t);const current=tabs.find(x=>x.key===tab);
 const notYet=(k:keyof (typeof MISSING)["en"])=>t.notYet+(MISSING[lang][k]??"");
 const all=rows??[];
 const n=q.trim().toLowerCase();
 const shown=current?.unknown?[]:all.filter(o=>(!current?.test||current.test(o))&&(!n||[o.acc,o.exam,identities[o.patientId]?.name??"",recordNumber(o.patientId)].join(" ").toLowerCase().includes(n)));
 const pages=Math.max(1,Math.ceil(shown.length/PER_PAGE)),at=Math.min(pg,pages);
 const picked=shown.find(o=>o.id===sel)??shown[0];
 // The scanning queue holds orders cleared for acquisition: its drawn action records the scan on the acquisition screen.
 const step=(o:Ord):Step|null=>page==="scanning-queue"&&role!=="reception"?{label:t.recordScan,icon:ScanLine,screen:"M12-S04"}:nextStep(o,role,t,t.notBuilt);
 const cols=[t.order,t.patient,t.exam,...(def.cols==="crit"?[t.communication]:def.cols==="images"?[t.images]:[t.priority,t.slot]),t.status,t.action];
 const cells=(o:Ord):ReactNode[]=>{const s=step(o);return [
  <span key="o"><b>{o.acc}</b><small className={css.sub}>{when(o.at)}</small></span>,
  <Who key="p" o={o} who={identities[o.patientId]} lang={lang}/>,
  <span key="e">{o.exam}<small className={css.sub}>{MODALITY[lang][o.mod]}</small></span>,
  ...(def.cols==="crit"?[<Pill key="c" tone={o.crit==="Acknowledged"?"ok":o.crit==="Communicated"?"warn":"urg"}>{CRIT[lang][o.crit!]}</Pill>]
   :def.cols==="images"?["—"]:[<Pill key="r" tone={PRIORITY_TONE[o.pri]}>{PRIORITY[lang][o.pri]}</Pill>,"—"]),
  <Pill key="s" tone={STATUS_TONE[o.st]}>{STATUS[lang][o.st]}</Pill>,
  <span key="a" className={css.actions}>{s&&<StepButton row step={s} o={o}/>}<GoButton row href={openHref(o)} icon={Eye} label={t.open}/></span>];};
 return <div className={css.page}>
  <Head variant="imaging" icon={PAGE_ICON[page]} title={title} sub={sub}/>
  <Tabs label={t.status} active={tab} onChange={k=>{setTab(k);setPg(1);setSel(null);}} items={[{key:"all",label:t.all,count:rows?all.length:undefined},...tabs.map(x=>({key:x.key,label:x.label,count:rows&&!x.unknown&&x.test?all.filter(x.test).length:undefined}))]}/>
  <div className={css.tools}><SearchBox value={q} onChange={v=>{setQ(v);setPg(1);}} label={t.search}/></div>
  <div className={css.split}>
   <div className={cx(css.card,css.flush)}>
    {def.missing?<><Table caption={title} cols={cols} rows={[]}/><Empty>{notYet(def.missing)}</Empty></>
     :rows===null?<StateMessage kind="unavailable" lang={lang} message={lang==="fr"?"Cette liste n'a pas pu être lue. Cela ne signifie pas qu'elle est vide.":"This list could not be read. This does not mean it is empty."} onRetry={()=>void load()}/>
     :current?.unknown?<><Table caption={title} cols={cols} rows={[]}/><Empty>{notYet(current.unknown as keyof (typeof MISSING)["en"])}</Empty></>
     :shown.length===0?<><Table caption={title} cols={cols} rows={[]}/><Empty>{n||tab!=="all"?t.noMatch:t.nothingWaiting}</Empty></>
     :<Table caption={title} cols={cols} rows={shown.slice((at-1)*PER_PAGE,at*PER_PAGE).map(o=>({key:o.id+(o.alertId??""),cells:cells(o)}))}/>}
    <Pager lang={lang} page={at} pages={pages} total={shown.length} shown={[(at-1)*PER_PAGE+1,Math.min(at*PER_PAGE,shown.length)]} onPage={setPg}/>
   </div>
   <aside className={cx(css.card,css.side)} aria-label={t.firstInLine}>{picked?<OrderSide o={picked} who={identities[picked.patientId]} lang={lang} step={step(picked)} onPick={setSel} options={shown.slice((at-1)*PER_PAGE,at*PER_PAGE)}/>:<p>{t.selectRow}</p>}</aside>
  </div>
  {rows&&rows.length>0&&<div className={css.grid}>
   <Card id={page+"-mod"} icon={ChartColumn} title={t.byModality}><Bars label={t.byModality} data={count(rows,o=>MODALITY[lang][o.mod])}/></Card>
   <Card id={page+"-pri"} icon={ChartColumn} title={t.byPriority}><Bars label={t.byPriority} data={count(rows,o=>PRIORITY[lang][o.pri])}/></Card>
  </div>}
 </div>;
}
const count=<T,>(rows:T[],f:(r:T)=>string):[string,number][]=>{const m=new Map<string,number>();rows.forEach(r=>{const k=f(r);m.set(k,(m.get(k)??0)+1);});return [...m];};

/** The drawn side panel of a list: the selected order, its facts and its actions. */
function OrderSide({o,who,lang,step,onPick,options}:{o:Ord;who:PatientIdentity|undefined;lang:Lang;step:Step|null;onPick:(id:string)=>void;options:Ord[]}){
 const t=T[lang];
 return <div className={css.col}>
  {options.length>1&&<label className={css.filter}><span className="visually-hidden">{t.order}</span><select className={css.select} value={o.id} onChange={e=>onPick(e.target.value)}>{options.map(x=><option key={x.id} value={x.id}>{x.acc}</option>)}</select></label>}
  <h2>{who?.name??recordNumber(o.patientId)}</h2>
  <p>{o.acc} · {o.exam}</p>
  <p className={css.pills}><Pill tone={STATUS_TONE[o.st]}>{STATUS[lang][o.st]}</Pill><Pill tone={PRIORITY_TONE[o.pri]}>{PRIORITY[lang][o.pri]}</Pill></p>
  {o.crit&&o.crit!=="Acknowledged"&&<div className={css.crit}><TriangleAlert aria-hidden="true"/>{t.criticalShort}: {CRIT[lang][o.crit].toLowerCase()}</div>}
  <dl className={css.kv}>
   <div><dt>{t.question}</dt><dd>{o.question||"—"}</dd></div>
   <div><dt>{t.orderedBy}</dt><dd>—</dd></div>
   <div><dt>{t.slot}</dt><dd>{o.st==="To schedule"?t.notScheduled:"—"}</dd></div>
   <div><dt>{t.safety}</dt><dd>{o.screening==="PENDING_REVIEW"?t.needsReview:o.screening==="CLEARED"||o.screening==="REVIEW_APPROVED"?t.cleared:o.screening?t.notScreened:"—"}</dd></div>
   <div><dt>{t.payment}</dt><dd>{t.notRead}</dd></div>
  </dl>
  {step&&<StepButton step={step} o={o} primary/>}
  <GoButton href={openHref(o)} icon={Eye} label={t.open} primary={!step}/>
 </div>;
}

// ---------------- pages built from the requests list ----------------
function Schedule(){
 const {lang,t}=useWords();const [title,sub]=TITLES[lang].schedule;
 const {lists,gate,load}=useImaging(["requests"]);
 const waiting=lists.requests?byPriority(lists.requests.map(fromRow).filter(o=>o.st==="To schedule")):null;
 const identities=usePatientIdentities((waiting??[]).map(o=>o.patientId));
 if(gate!=="open")return <div className={css.page}><Head variant="imaging" icon={CalendarDays} title={title} sub={sub}/><GateMessage gate={gate} lang={lang} onRetry={()=>void load()}/></div>;
 return <div className={css.page}>
  <Head variant="imaging" icon={CalendarDays} title={title} sub={sub}/>
  <div className={cx(css.card,css.flush)}><Table caption={title} cols={[t.time]} rows={[]}/><Empty>{t.notYet+MISSING[lang].rooms}</Empty></div>
  <div className={css.grid2}>
   <Card id="sched-wait" title={t.waitingToSchedule}>{waiting===null?<Line>{lang==="fr"?"Cette liste n'a pas pu être lue.":"This list could not be read."}</Line>:waiting.length===0?<Line>{t.nothingWaiting}</Line>:
    <Table caption={t.waitingToSchedule} cols={[t.patient,t.exam,t.priority,""]} rows={waiting.map(o=>({key:o.id,cells:[<Who key="w" o={o} who={identities[o.patientId]} lang={lang}/>,o.exam,
     <Pill key="p" tone={PRIORITY_TONE[o.pri]}>{PRIORITY[lang][o.pri]}</Pill>,<GoButton key="s" row href={screenPath("M12-S03")} onClick={()=>carry(o.id)} icon={CalendarPlus} label={t.schedule}/>]}))}/>}</Card>
   <Card id="sched-booked" title={t.bookedByMachine}><Line>{t.notYet+MISSING[lang].rooms}</Line></Card>
  </div>
 </div>;
}

function NewOrder(){
 const {lang,t}=useWords();const [title,sub]=TITLES[lang]["new-order"];
 return <div className={css.page}>
  <Head variant="imaging" icon={FilePlus} title={title} sub={sub}/>
  <Card id="how-orders" title={t.howOrdersArrive}><p>{t.howOrdersArriveText}</p>
   <GoButton primary href={screenPath("M12-S02")} icon={FilePlus} label={t.registerOrder}/></Card>
 </div>;
}

function Patients(){
 const {lang,t}=useWords();const [title,sub]=TITLES[lang].patients;
 const {lists,gate,load}=useImaging(["requests"]);
 const orders=lists.requests?lists.requests.map(fromRow):null;
 const people=useMemo(()=>{if(!orders)return null;const m=new Map<string,Ord[]>();orders.forEach(o=>m.set(o.patientId,[...(m.get(o.patientId)??[]),o]));return [...m];},[orders]);
 const identities=usePatientIdentities((people??[]).map(([id])=>id));
 const [tab,setTab]=useState("all"),[q,setQ]=useState(""),[pg,setPg]=useState(1);
 if(gate!=="open")return <div className={css.page}><Head variant="imaging" icon={Users} title={title} sub={sub}/><GateMessage gate={gate} lang={lang} onRetry={()=>void load()}/></div>;
 const sexOf=(id:string)=>{const s=identities[id]?.sex;return s==="female"||s==="F"?"F":s==="male"||s==="M"?"M":"";};
 const all=people??[];const n=q.trim().toLowerCase();
 const shown=tab==="ins"?[]:all.filter(([id])=>(tab==="all"||sexOf(id)===tab)&&(!n||[(identities[id]?.name??""),recordNumber(id)].join(" ").toLowerCase().includes(n)));
 const pages=Math.max(1,Math.ceil(shown.length/PER_PAGE)),at=Math.min(pg,pages);
 return <div className={css.page}>
  <Head variant="imaging" icon={Users} title={title} sub={sub}/>
  <Tabs label={t.sex} active={tab} onChange={k=>{setTab(k);setPg(1);}} items={[{key:"all",label:t.all,count:people?all.length:undefined},{key:"F",label:t.female,count:people?all.filter(([id])=>sexOf(id)==="F").length:undefined},{key:"M",label:t.male,count:people?all.filter(([id])=>sexOf(id)==="M").length:undefined},{key:"ins",label:t.insured}]}/>
  <div className={css.tools}><SearchBox value={q} onChange={v=>{setQ(v);setPg(1);}} label={t.search}/></div>
  <div className={cx(css.card,css.flush)}>
   {people===null?<StateMessage kind="unavailable" lang={lang} message={lang==="fr"?"Cette liste n'a pas pu être lue. Cela ne signifie pas qu'elle est vide.":"This list could not be read. This does not mean it is empty."} onRetry={()=>void load()}/>
    :tab==="ins"?<><Table caption={title} cols={[t.patient,t.sex,t.age,t.cover,t.orders,t.action]} rows={[]}/><Empty>{t.notYet+MISSING[lang].payment}</Empty></>
    :shown.length===0?<><Table caption={title} cols={[t.patient,t.sex,t.age,t.cover,t.orders,t.action]} rows={[]}/><Empty>{n||tab!=="all"?t.noMatch:t.nothingWaiting}</Empty></>
    :<Table caption={title} cols={[t.patient,t.sex,t.age,t.cover,t.orders,t.action]} numeric={[2,4]} rows={shown.slice((at-1)*PER_PAGE,at*PER_PAGE).map(([id,os])=>({key:id,cells:[
     <span key="n"><b>{identities[id]?.name??"—"}</b><small className={css.sub}>{recordNumber(id)}</small></span>,
     sexOf(id)==="F"?t.female:sexOf(id)==="M"?t.male:t.notRecorded,identities[id]?.age??"—","—",os.length,<GoButton key="o" row href={openHref(os[0])} icon={Eye} label={t.open}/>]}))}/>}
   <Pager lang={lang} page={at} pages={pages} total={shown.length} shown={[(at-1)*PER_PAGE+1,Math.min(at*PER_PAGE,shown.length)]} onPage={setPg}/>
  </div>
 </div>;
}

function Registers(){
 const {lang,t}=useWords();const [title,sub]=TITLES[lang].registers;
 const {lists,gate,load}=useImaging(["requests"]);
 const orders=lists.requests?lists.requests.map(fromRow):null;
 const identities=usePatientIdentities((orders??[]).map(o=>o.patientId));
 const [tab,setTab]=useState("all"),[q,setQ]=useState(""),[pg,setPg]=useState(1),[book,setBook]=useState(0);
 if(gate!=="open")return <div className={css.page}><Head variant="imaging" icon={BookOpen} title={title} sub={sub}/><GateMessage gate={gate} lang={lang} onRetry={()=>void load()}/></div>;
 const todayKey=new Date().toISOString().slice(0,10);
 const tests:Record<string,(o:Ord)=>boolean>={today:o=>!!o.at&&o.at.slice(0,10)===todayKey,XR:o=>o.mod==="XR",CT:o=>o.mod==="CT",US:o=>o.mod==="US"};
 const all=orders??[];const n=q.trim().toLowerCase();
 const shown=all.filter(o=>(tab==="all"||tests[tab](o))&&(!n||[o.acc,o.exam,identities[o.patientId]?.name??""].join(" ").toLowerCase().includes(n)));
 const pages=Math.max(1,Math.ceil(shown.length/PER_PAGE)),at=Math.min(pg,pages);
 const cols=[t.date,t.order,t.patient,t.exam,t.status,t.action];
 return <div className={css.page}>
  <Head variant="imaging" icon={BookOpen} title={title} sub={sub} actions={<NotBuilt icon={Printer} label={t.printRegister} why={t.notBuilt}/>}/>
  <Tabs label={t.status} active={tab} onChange={k=>{setTab(k);setPg(1);}} items={[{key:"all",label:t.all,count:orders?all.length:undefined},
   {key:"today",label:t.today,count:orders?all.filter(tests.today).length:undefined},{key:"XR",label:t.xray,count:orders?all.filter(tests.XR).length:undefined},
   {key:"CT",label:t.ct,count:orders?all.filter(tests.CT).length:undefined},{key:"US",label:t.ultrasound,count:orders?all.filter(tests.US).length:undefined}]}/>
  <div className={css.tools}><SearchBox value={q} onChange={v=>{setQ(v);setPg(1);}} label={t.search}/>
   <label className={css.filter}>{t.register}<select className={css.select} value={book} onChange={e=>setBook(+e.target.value)}>{t.registerKinds.map((k,i)=><option key={k} value={i}>{k}</option>)}</select></label></div>
  <div className={cx(css.card,css.flush)}>
   {orders===null?<StateMessage kind="unavailable" lang={lang} message={lang==="fr"?"Cette liste n'a pas pu être lue. Cela ne signifie pas qu'elle est vide.":"This list could not be read. This does not mean it is empty."} onRetry={()=>void load()}/>
    :book>0?<><Table caption={title} cols={cols} rows={[]}/><Empty>{t.notYet+(lang==="fr"?"ce registre n'est pas encore construit.":"this register is not built yet.")}</Empty></>
    :shown.length===0?<><Table caption={title} cols={cols} rows={[]}/><Empty>{n||tab!=="all"?t.noMatch:t.nothingWaiting}</Empty></>
    :<Table caption={title} cols={cols} rows={shown.slice((at-1)*PER_PAGE,at*PER_PAGE).map(o=>({key:o.id,cells:[when(o.at),o.acc,<Who key="w" o={o} who={identities[o.patientId]} lang={lang}/>,o.exam,
     <Pill key="s" tone={STATUS_TONE[o.st]}>{STATUS[lang][o.st]}</Pill>,<GoButton key="o" row href={openHref(o)} icon={Eye} label={t.open}/>]}))}/>}
   <Pager lang={lang} page={at} pages={pages} total={book>0?0:shown.length} shown={[(at-1)*PER_PAGE+1,Math.min(at*PER_PAGE,shown.length)]} onPage={setPg}/>
  </div>
 </div>;
}

function Reports(){
 const {lang,t}=useWords();const [title,sub]=TITLES[lang].reports;
 const {lists,gate,load}=useImaging(["requests"]);
 const [tab,setTab]=useState(t.reportTabs[0]);
 const orders=lists.requests?lists.requests.map(fromRow):null;
 if(gate!=="open")return <div className={css.page}><Head variant="imaging" icon={ChartColumn} title={title} sub={sub}/><GateMessage gate={gate} lang={lang} onRetry={()=>void load()}/></div>;
 const v=(f:(o:Ord)=>boolean)=>orders?orders.filter(f).length:"—";
 const tiles:Kpi[]=[{key:"o",icon:Inbox,label:t.reportTiles[0],value:orders?orders.length:"—"},{key:"s",icon:ScanLine,label:t.reportTiles[1],value:v(o=>o.st==="To report"||o.st==="To verify"||o.st==="Verified")},
  {key:"v",icon:CheckCheck,label:t.reportTiles[2],value:v(o=>o.st==="Verified")},{key:"r",icon:Repeat,label:t.reportTiles[3],value:"—"}];
 return <div className={css.page}>
  <Head variant="imaging" icon={ChartColumn} title={title} sub={sub}/>
  <Tiles label={title} items={tiles}/>
  <Tabs label={title} active={tab} onChange={setTab} items={t.reportTabs.map(k=>({key:k,label:k}))}/>
  <Card id="rep-docs" icon={FileText} title={t.documents}><Table caption={t.documents} cols={[t.documents,""]} rows={t.docNames.map(d=>({key:d,cells:[d,<NotBuilt key="p" row icon={Printer} label={lang==="fr"?"Aperçu":"Preview"} why={t.notBuilt}/>]}))}/></Card>
  {tab!==t.reportTabs[0]?<Card id="rep-more" title={tab}><Line>{t.notYet+(lang==="fr"?"ces graphiques ne sont pas encore construits.":"these charts are not built yet.")}</Line></Card>:
  orders===null?<StateMessage kind="unavailable" lang={lang} message={lang==="fr"?"Cette liste n'a pas pu être lue.":"This list could not be read."} onRetry={()=>void load()}/>:
  <div className={css.grid}>
   <Card id="rep-exam" icon={ChartColumn} title={t.ordersByExam}><Bars label={t.ordersByExam} data={count(orders,o=>o.exam)}/></Card>
   <Card id="rep-mod" icon={ChartColumn} title={t.ordersByModality}><Bars label={t.ordersByModality} data={count(orders,o=>MODALITY[lang][o.mod])}/></Card>
   <Card id="rep-st" icon={ChartColumn} title={t.ordersByStatus}><Cols label={t.ordersByStatus} data={count(orders,o=>STATUS[lang][o.st])}/></Card>
  </div>}
 </div>;
}

function Help(){
 const {lang,t}=useWords();const [title,sub]=TITLES[lang].help;
 return <div className={css.page}>
  <Head variant="imaging" icon={CircleHelp} title={title} sub={sub}/>
  <Card id="help-chain" title={t.chain}><Table caption={t.chain} cols={[t.step,t.who,t.where]} rows={t.chainRows.map(r=>({key:r[0],cells:r}))}/></Card>
  <Card id="help-not" title={t.notBuiltYet}><p>{t.notBuiltList}</p></Card>
 </div>;
}

/** One drawn imaging page. */
export function ImagingDrawnPage({page,profile}:{page:ImagingPage;profile?:string|null}){
 const {lang,t}=useWords();const role=imagingRole(profile);
 if(QUEUES[page])return <OrderQueue page={page} role={role}/>;
 switch(page){
  case "schedule":return <Schedule/>;
  case "new-order":return <NewOrder/>;
  case "patients":return <Patients/>;
  case "registers":return <Registers/>;
  case "reports":return <Reports/>;
  case "help":return <Help/>;
  default:{
   const [title,sub]=TITLES[lang][page];const spec=SPEC_TEXT[lang][page]??{};
   const other=SPEC_TEXT[lang==="fr"?"en":"fr"][page]??{};
   const text={title,sub,missing:MISSING[lang][page]??"",...spec};
   const otherText={title:TITLES[lang==="fr"?"en":"fr"][page][0],sub:TITLES[lang==="fr"?"en":"fr"][page][1],missing:MISSING[lang==="fr"?"en":"fr"][page]??"",...other};
   return <SpecPage variant="imaging" lang={lang} notBuilt={t.notBuilt} spec={{icon:PAGE_ICON[page],actionIcons:[Printer],en:lang==="en"?text:otherText,fr:lang==="fr"?text:otherText}}/>;
  }
 }
}

// ---------------- the role home (My work) ----------------
const HOME_QUEUES:Record<ImagingRole,ImagingPage[]>={reception:["request-queue","arrival-queue","results-to-release"],radiographer:["arrival-queue","scanning-queue"],
 sonographer:["arrival-queue","scanning-queue","reporting-queue"],radiologist:["request-queue","screening-review","reporting-queue","verification-queue","critical-findings"],
 head:["request-queue","screening-review","arrival-queue","scanning-queue","reporting-queue","verification-queue","critical-findings","results-to-release"]};
const ROLE_TITLE:Record<Lang,Record<ImagingRole,string>>={en:{reception:"Imaging reception",radiographer:"Radiographer",sonographer:"Sonographer",radiologist:"Radiologist",head:"Head of imaging"},
 fr:{reception:"Accueil imagerie",radiographer:"Manipulateur en radiologie",sonographer:"Échographiste",radiologist:"Radiologue",head:"Chef du service d'imagerie"}};

export function ImagingHome({user,profile}:{user:string|null;profile:string|null}){
 const {lang,t}=useWords();const role=imagingRole(profile);
 const {lists,gate,load}=useImaging(["requests","screening","acquisition","verification","alerts"]);
 const orders=useMemo(()=>lists.requests?withAlerts(lists.requests.map(fromRow),lists):null,[lists]);
 const work=useMemo(()=>orders?byPriority(orders.filter(o=>nextStep(o,role,t,t.notBuilt))).sort((a,b)=>Number(b.crit==="Not communicated")-Number(a.crit==="Not communicated")):null,[orders,role,t]);
 const identities=usePatientIdentities((work??[]).map(o=>o.patientId));
 const today=useMemo(()=>new Intl.DateTimeFormat(lang==="fr"?"fr-FR":"en-GB",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:"Africa/Douala"}).format(new Date()),[lang]);
 if(gate!=="open")return <div className={css.page}><GateMessage gate={gate} lang={lang} onRetry={()=>void load()}/></div>;
 const counts:Partial<Record<ImagingPage,number|null>>={
  "request-queue":null,"screening-review":lists.screening?.length??null,"arrival-queue":orders?orders.filter(o=>o.st==="To schedule"||o.st==="Scheduled").length:null,
  "scanning-queue":lists.acquisition?.length??null,"reporting-queue":orders?orders.filter(o=>o.st==="To report").length:null,"verification-queue":lists.verification?.length??null,
  "critical-findings":lists.alerts?lists.alerts.filter(a=>a.status!=="ACKNOWLEDGED").length:null,"results-to-release":orders?orders.filter(o=>o.st==="Verified").length:null};
 const first=work?.[0];const firstStep=first?nextStep(first,role,t,t.notBuilt):null;
 const critOpen=(lists.alerts??[]).some(a=>a.status!=="ACKNOWLEDGED"&&critOf(a)==="Not communicated");
 const stages:Drawn[]=["To schedule","Scheduled","To report","To verify","Verified"];
 return <div className={css.page} data-imaging-home={role}>
  <div className={css.homeTop}>
   <div className={css.welcome}><p>{t.welcome}</p><h1>{user??""}</h1><small>{ROLE_TITLE[lang][role]} · {t.imaging} · {today}</small></div>
   {first&&firstStep&&!firstStep.why?<Link className={cx("button-primary",css.big)} href={firstStep.href??screenPath(firstStep.screen!)} onClick={firstStep.screen?()=>carry(first.id):undefined}><Play aria-hidden="true"/>{role==="reception"?t.attendNext:t.takeNext}</Link>
    :<button type="button" className={cx("button-primary",css.big)} disabled title={t.nothingForYou}><Play aria-hidden="true"/>{role==="reception"?t.attendNext:t.takeNext}</button>}
   <Link className={cx("button-secondary",css.big)} href={imagingHref("registers")}><Search aria-hidden="true"/>{t.find}</Link>
   <button type="button" className={cx("button-secondary",css.big)} disabled title={lang==="fr"?"Rien à reprendre : ouvrez d'abord un dossier.":"Nothing to resume yet: open a record first."}><RotateCcw aria-hidden="true"/>{t.resume}</button>
  </div>
  {critOpen&&<div className={css.crit} role="alert"><TriangleAlert aria-hidden="true"/>{t.critWaiting}<GoButton row href={imagingHref("critical-findings")} icon={Eye} label={t.open}/></div>}
  <Tiles label={t.myQueue} items={HOME_QUEUES[role].map(p=>({key:p,icon:PAGE_ICON[p],label:TITLES[lang][p][0],value:counts[p]??"—",href:imagingHref(p)}))}/>
  <div className={css.split}>
   <Card flush id="home-queue" icon={ClipboardCheck} title={t.myQueue}>
    {work===null?<StateMessage kind="unavailable" lang={lang} message={lang==="fr"?"Cette liste n'a pas pu être lue. Cela ne signifie pas qu'elle est vide.":"This list could not be read. This does not mean it is empty."} onRetry={()=>void load()}/>
     :work.length===0?<Empty>{t.nothingForYou}</Empty>
     :<Table caption={t.myQueue} cols={[t.patient,t.exam,t.priority,t.status,t.nextStep]} rows={work.slice(0,10).map(o=>{const s=nextStep(o,role,t,t.notBuilt)!;return {key:o.id,cells:[
      <Who key="w" o={o} who={identities[o.patientId]} lang={lang}/>,<span key="e">{o.exam}<small className={css.sub}>{o.acc}</small></span>,
      <Pill key="p" tone={PRIORITY_TONE[o.pri]}>{PRIORITY[lang][o.pri]}</Pill>,<Pill key="s" tone={STATUS_TONE[o.st]}>{STATUS[lang][o.st]}</Pill>,<StepButton key="n" row step={s} o={o}/>]};})}/>}
   </Card>
   <aside className={cx(css.card,css.side)} aria-label={t.firstInLine}>{first?<><small className={css.sub}>{t.firstInLine}</small><OrderSide o={first} who={identities[first.patientId]} lang={lang} step={firstStep} onPick={()=>undefined} options={[]}/></>
    :<><h2>{t.allClear}</h2><p>{t.nothingForYou}</p></>}</aside>
  </div>
  <div className={css.grid}>
   <Card id="home-stage" icon={ChartColumn} title={t.byStage}>{orders?<Cols label={t.byStage} data={stages.map(s=>[STATUS[lang][s],orders.filter(o=>o.st===s).length])}/>:<Line>{lang==="fr"?"Non lu.":"Not read."}</Line>}</Card>
   <Card id="home-mod" icon={ChartColumn} title={t.ordersByModality}>{orders?<Bars label={t.ordersByModality} data={count(orders,o=>MODALITY[lang][o.mod])}/>:<Line>{lang==="fr"?"Non lu.":"Not read."}</Line>}</Card>
   <Card id="home-latest" icon={History} title={t.latest}><Line>{t.notYet+MISSING[lang].latest}</Line></Card>
  </div>
 </div>;
}
