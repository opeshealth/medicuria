"use client";
/**
 * Ward pages of 14-wards-maternity.html that no M04 screen covers: Ward handover, Tests, imaging and blood, Registers and reports.
 * Their drawn head, buttons, columns and cards stay in place; no service lists handovers, ward orders or ward registers yet, so each shows one
 * honest "Not available yet" line and its buttons cannot be pressed (SpecPage). Contract sketches: docs/drawings/contracts-needed/14-wards-maternity.yaml.
 */
import {NO_WARDS,ORDER_WORD,word} from "./ward-words";
import {ArrowLeftRight,ChartColumn,Check,ClipboardList,FileText,FlaskConical,Package,Play,Printer,Plus,Users} from "lucide-react";
import {BedMark} from "../ui/BedMark";
import dynamic from "next/dynamic";
import Link from "next/link";
import {useEffect,useState} from "react";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {Card,Empty,Head,SearchBox,Table} from "../drawn-work/DrawnWork";
import {bff} from "../../lib/clinical-bff";
import {maternity} from "../../lib/maternity/client";
import {FixedReportBar,ReportBody} from "../reports/ReportParts";
import type {ReportDoc} from "../reports/report-model";
import {parseOrderSearch} from "../../lib/dashboards/order-search";
import {readBoards} from "../../lib/beds/read-boards";
import {handoverShown,mayAcceptHandover} from "../../lib/beds/ward-record";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {SameNameNote} from "../dashboards/kit";
import {sameNames} from "../../lib/registry/same-name";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {SpecPage,type PageSpec,type PageText} from "../drawn-work/DrawnWork";
import {w14} from "../drawn-work/words14";
import {WardShell} from "./WardShell";
import {WardRecordLink} from "../beds/WardRecordLink";
import {DualPreview} from "../drawn-support/DualPreview";
import type {WardResultOf} from "./WardResult";
import {MaternityDrawn} from "./MaternityDrawn";
import {wardViewPath} from "./ward-routes";
import {RegisterButtons,useStayFacts} from "./WardLists";
import {ListButtons} from "../drawn-support/ListButtons";
import {HANDOVER_CHANGED,PrintListButton,WardFormButton} from "./WardDialogs";
import {useWardNames} from "./use-ward-names";
import {useCurrentStaff} from "../app-shell/CurrentStaff";
import {showTime} from "../../lib/facility-profile";
import {nursingCall} from "../../lib/nursing/client";
import {uuidV4} from "../../lib/uuid";
import {mayRead,useMayRead} from "../../lib/app-shell/viewer-access";
import {failure,getRequestUnits,listRequests,type StockRequestSummary} from "../../lib/stock-requests/api";

/** Loaded when a result is opened. */
const WardResult=dynamic(()=>import("./WardResult").then(m=>m.WardResult),{ssr:false});

const fr=(t:PageText):PageText=>{
 const m=(s:string)=>w14("fr",s);
 return {...t,title:m(t.title),sub:m(t.sub),actions:t.actions?.map(m),kpis:t.kpis?.map(m),chips:t.chips?.map(m),tabs:t.tabs?.map(m),filters:t.filters?.map(m),
  lists:t.lists?.map(l=>({title:l.title?m(l.title):undefined,cols:l.cols.map(m)})),cards:t.cards?.map(m),empty:t.empty?m(t.empty):undefined,missing:t.missing};
};
const make=(icon:PageSpec["icon"],actionIcons:PageSpec["actionIcons"],en:PageText,frMissing:string,frSub?:string):PageSpec=>{const f=fr(en);return {icon,actionIcons,en,fr:{...f,sub:frSub??f.sub,missing:frMissing}};};

const SPECS:Record<"handover"|"orders"|"registers"|"stock",PageSpec>={
 stock:make(FileText,[Plus],{title:"Stock requests",sub:"What the ward asks the stock office for.",actions:["New request"],lists:[{cols:["Request","Item","State",""]}],
  missing:"ward stock requests are not yet listed here."},"les demandes de stock du service ne sont pas encore listées ici.","Ce que le service demande au magasin."),
 handover:make(FileText,[Plus],{title:"Ward handover",sub:"Risks, pending work and changes, written at the end of a shift.",actions:["Write handover"],lists:[{cols:["Ward","From","State",""]}],cards:["Patients on this ward"],
  // Handovers are saved and listed as nursing handover notes (V515) on the nursing handover screen.
  missing:"ward handovers are saved and listed as nursing handover notes on the nursing handover screen."},"les transmissions du service sont enregistrées et listées comme notes de relève sur l'écran de relève infirmière.","Risques, travail en attente et changements, écrits en fin de poste."),
 orders:make(FlaskConical,[Plus],{title:"Tests, imaging and blood",sub:"Ordered from the ward, with the result and its files.",actions:["New order"],lists:[{cols:["What","Where","State",""]}],
  missing:"the ward cannot list or place these orders yet (laboratory, imaging and blood bank screens hold them)."},"le service ne peut pas encore lister ni passer ces demandes (elles sont dans les écrans du laboratoire, de l'imagerie et de la banque de sang).","Demandées depuis le service, avec le résultat et ses fichiers."),
 registers:make(ClipboardList,[Printer],{title:"Registers and reports",sub:"Documents first, then figures.",actions:["Print list"],cards:["Documents","By ward","Bed states","Admission states"],
  missing:"no ward register or report service exists yet."},"aucun service de registre ou de rapport de service n'existe encore.","Documents d'abord, puis chiffres."),
};

/** Chooses the ward page that belongs to the address. */
export function WardViewScreen({view}:{view:"patients"|"handover"|"orders"|"registers"|"newborn"|"stock"}){
 const [lang]=useShellLanguage();const l=lang==="fr"?"fr":"en";
 if(view==="newborn")return <MaternityDrawn view="newborn"/>;
 if(view==="orders")return <div lang={l} data-ward-view={view}><WardShell><WardOrders l={l}/></WardShell></div>;
 if(view==="registers")return <div lang={l} data-ward-view={view}><WardShell><WardRegisters l={l}/></WardShell></div>;
 if(view==="patients")return <div lang={l} data-ward-view={view}><WardShell><WardInpatients l={l}/></WardShell></div>;
 if(view==="stock")return <div lang={l} data-ward-view={view}><WardShell><WardStock l={l}/></WardShell></div>;
 if(view==="handover")return <div lang={l} data-ward-view={view}><WardShell>
  <Head variant="stock" icon={ArrowLeftRight} title={w14(l,"Ward handover")} sub={w14(l,"One writes, the next shift accepts.")}/>
  <div className="cx-row"><WardFormButton k="handover" l={l}/></div><WardNotes l={l}/><HandoverDetail l={l}/></WardShell></div>;
 return <div lang={l} data-ward-view={view}><WardShell><SpecPage spec={SPECS[view]} lang={l} variant="stock" notBuilt={l==="fr"?"Non connecté : aucun service pour cette étape.":"Not connected: no service exists for this step yet."}/></WardShell></div>;
}

/** One ward handover or ward action, as "Write handover" and "Record action" save it (M10 handover note to the nurses). */
type WardNote={noteId:string;senderId:string;body:string;status:string;createdAt:string;acknowledgedBy:string|null};
/**
 * The drawn "Ward handover" list (Ward, From, State, Open) with its message and Accept: what the last shift wrote, for the next one. Read from M10
 * (handover-notes, scope=unit); the server decides who may read and refuses the author's own acceptance. The ward is the start of the message,
 * as the form writes it. At most the 100 latest are read, and the page says so when that limit is reached.
 */
export function WardNotes({l}:{l:"en"|"fr"}){
 const [notes,setNotes]=useState<WardNote[]|"denied"|"failed"|null>(null);const [turn,setTurn]=useState(0);
 const [open,setOpen]=useState<string|null>(null);const [busy,setBusy]=useState(false);const [msg,setMsg]=useState<string|null>(null);
 const [cmd]=useState(()=>new Map<string,string>());const staff=useWardNames();
 // The service refuses the writer's own acceptance, so the writer is not offered the button.
 const me=useCurrentStaff()?.toLowerCase()??null,mine=(x:WardNote)=>me!==null&&x.senderId.toLowerCase()===me;
 useEffect(()=>{const on=()=>setTurn(x=>x+1);window.addEventListener(HANDOVER_CHANGED,on);return()=>window.removeEventListener(HANDOVER_CHANGED,on);},[]);
 useEffect(()=>{let live=true;void nursingCall("GET","handover-notes",undefined,"scope=unit&limit=100").then(r=>{if(!live)return;
  setNotes(o=>r.ok&&Array.isArray(r.data.notes)?(r.data.notes as WardNote[]).filter(x=>typeof x?.noteId==="string"&&typeof x.body==="string"):Array.isArray(o)?o:!r.ok&&(r.status===401||r.status===403)?"denied":"failed");});return()=>{live=false;};},[turn]);
 useAutoRefresh(()=>setTurn(x=>x+1),!busy);
 const list=Array.isArray(notes)?notes:[];const shown=list.find(x=>x.noteId===open)??list.find(x=>x.status==="OPEN"&&!mine(x))??list.find(x=>x.status==="OPEN")??list[0];
 const wardOf=(b:string)=>{const i=b.indexOf(": ");return i>0&&i<=60?b.slice(0,i):"—";};
 const state=(s:string)=>s==="ACKNOWLEDGED"?tw(l,["Accepted","Acceptée"]):tw(l,["To accept","À accepter"]);
 const accept=async(x:WardNote)=>{
  if(!cmd.has(x.noteId))cmd.set(x.noteId,uuidV4());setBusy(true);setMsg(null);
  const r=await nursingCall("POST","handover-notes/"+x.noteId+"/acknowledge",{commandId:cmd.get(x.noteId)});setBusy(false);
  if(r.ok){cmd.delete(x.noteId);setTurn(k=>k+1);setMsg(tw(l,["Handover accepted.","Transmission acceptée."]));}
  else setMsg(r.status===401||r.status===403||r.status===409?tw(l,["You may not accept this handover: another person accepts, or it is already accepted.","Vous ne pouvez pas accepter cette transmission : une autre personne accepte, ou elle est déjà acceptée."]):tw(l,["Not accepted; try again.","Non acceptée ; réessayez."]));};
 const why=notes==="denied"?tw(l,["Ward handovers could not be read for your role.","Les transmissions du service n’ont pas pu être lues pour votre rôle."]):tw(l,["Ward handovers could not be read. This does not mean there is none.","Les transmissions du service n’ont pas pu être lues. Cela ne veut pas dire qu’il n’y en a pas."]);
 return <>
  <Card id="wh-notes" title={w14(l,"Ward handover")}>
   {typeof notes==="string"?<p className="fnote" role="alert">{why}</p>:notes===null?<Empty>{tw(l,["Loading…","Chargement…"])}</Empty>:list.length===0?<Empty>{w14(l,"Nothing here.")}</Empty>:
    <Table caption={w14(l,"Ward handover")} cols={[w14(l,"Ward"),w14(l,"From"),w14(l,"State"),""]} rows={list.map(x=>({key:x.noteId,urgent:x.status==="OPEN",cells:[wardOf(x.body),staff(x.senderId)+" · "+showTime(x.createdAt),state(x.status),
     <button key="o" type="button" className="button-secondary b" aria-pressed={shown?.noteId===x.noteId} onClick={()=>setOpen(x.noteId)}><FileText aria-hidden="true"/><span>{tw(l,["Open","Ouvrir"])}</span></button>]}))}/>}
   {list.length===100&&<p className="fnote">{tw(l,["Only the 100 latest are shown.","Seules les 100 dernières sont affichées."])}</p>}
  </Card>
  {shown&&<Card id="wh-note" title={wardOf(shown.body)+" · "+staff(shown.senderId)} actions={shown.status==="OPEN"&&!mine(shown)?<div className="cx-row"><button type="button" className="button-primary b" disabled={busy} aria-busy={busy} onClick={()=>void accept(shown)}><Check aria-hidden="true"/>{w14(l,"Accept")}</button></div>:undefined}>
   <p className="fnote">{w14(l,"Another person accepts.")}</p>{msg&&<p className="fnote" role="status">{msg}</p>}
   <p>{shown.body}</p>{shown.acknowledgedBy&&<p className="fnote">{tw(l,["Accepted by ","Acceptée par "])+staff(shown.acknowledgedBy)}</p>}
  </Card>}
 </>;
}

type Ho={handoverId:string;encounterId?:string|null;receiverId?:string|null;patientId:string|null;status:string;situation:string|null;submittedAt:string|null};
/** Drawn handover record (Accept by another person, Print, Message, Patients on this ward). The unit's handovers are read from M10
 *  (nursing handovers, scope=unit; nursing_handover:read on the server). Accept is offered to the person the handover was given to. */
function HandoverDetail({l}:{l:"en"|"fr"}){
 const w=(x:string)=>w14(l,x);
 const off=l==="fr"?"Aucune relève à accepter.":"No handover to accept.";
 const me=useCurrentStaff(),staff=useWardNames();
 const [list,setList]=useState<Ho[]|"off"|null>(null);
 const [turn,setTurn]=useState(0);const [busy,setBusy]=useState(false);const [msg,setMsg]=useState<string|null>(null);
 const [cmd]=useState(()=>new Map<string,string>());
 useEffect(()=>{
  let live=true;
  void (async()=>{try{
   const r=await fetch("/api/nursing/proxy/handovers?scope=unit&limit=100",{headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store",redirect:"error"});
   const j=r.status===200?await r.json().catch(()=>null):null;
   const rows=Array.isArray(j?.handovers)?j.handovers:Array.isArray(j?.data?.handovers)?j.data.handovers:null;
   if(live)setList(o=>rows?rows.filter((h:Ho)=>typeof h?.handoverId==="string"):Array.isArray(o)?o:"off");
  }catch{if(live)setList(o=>Array.isArray(o)?o:"off");}})();
  return()=>{live=false;};
 },[turn]);
 useAutoRefresh(()=>setTurn(x=>x+1),!busy);
 const items=Array.isArray(list)?list:[];
 const [open,setOpen]=useState<string|null>(null);
 const shown=handoverShown(items,open,me);
 // Only the person it was given to may accept: anybody else is told whom it waits for, instead of a button the service refuses.
 const toAccept=mayAcceptHandover(shown,me)?shown:undefined;
 const waitsFor=shown?.status==="SUBMITTED"&&!toAccept&&shown.receiverId?shown.receiverId:null;
 // Accept: the nursing handover acknowledge command (M10); the server accepts it only from the person it was given to.
 const accept=async()=>{
  if(!toAccept)return;
  const id=toAccept.handoverId;if(!cmd.has(id))cmd.set(id,uuidV4());
  setBusy(true);setMsg(null);
  const r=await nursingCall("POST","handovers/"+id+"/acknowledge",{commandId:cmd.get(id)});
  setBusy(false);
  if(r.ok){cmd.delete(id);setTurn(t=>t+1);setMsg(l==="fr"?"Relève acceptée.":"Handover accepted.");}
  else setMsg(r.status===403?(l==="fr"?"Vous ne pouvez pas accepter cette relève (une autre personne accepte).":"You may not accept this handover (another person accepts)."):(l==="fr"?"La relève n'a pas pu être acceptée. Réessayez.":"The handover could not be accepted. Try again."));
 };
 const who=usePatientIdentities(items.flatMap(h=>h.patientId?[h.patientId]:[]));
 const state=(st:string)=>st==="ACKNOWLEDGED"?(l==="fr"?"Acceptée":"Accepted"):st==="SUBMITTED"?(l==="fr"?"À accepter":"To accept"):st==="REJECTED"?(l==="fr"?"Refusée":"Refused"):st==="WITHDRAWN"?(l==="fr"?"Retirée":"Withdrawn"):st;
 // The bed the patient is in now and the alerts of that bed; a patient who has left the ward has neither.
 const facts=useStayFacts(l,items.flatMap(h=>h.encounterId?[h.encounterId]:[]),true,false);
 const factsOf=(h:Ho)=>h.encounterId?facts[h.encounterId.toLowerCase()]:undefined;
 const bedOf=(h:Ho)=>factsOf(h)?.bed??"—",alertsOf=(h:Ho)=>factsOf(h)?.alerts.join(" · ")||"—",nameOf=(h:Ho)=>h.patientId?patientLabel(who[h.patientId],l):"—";
 const [paper,setPaper]=useState(false);
 const rows=items.map(h=>({key:h.handoverId,cells:[factsOf(h)?.bed?<span key="b"><BedMark/>{bedOf(h)}</span>:"—",nameOf(h),alertsOf(h),state(h.status),
  <button key="o" type="button" className="button-secondary b" aria-pressed={shown?.handoverId===h.handoverId} onClick={()=>{setMsg(null);setOpen(h.handoverId);}}><FileText aria-hidden="true"/><span>{tw(l,["Open","Ouvrir"])}</span></button>]}));
 const failed=l==="fr"?"Les relèves n'ont pas pu être lues. Cela ne veut pas dire qu'il n'y en a pas. Rouvrez cette page.":"Handovers could not be read. This does not mean there is none. Open this page again.";
 return <Card id="wh-detail" title={w("Handover detail")} actions={<div className="cx-row">
  {!waitsFor&&<button type="button" className="button-primary b" disabled={!toAccept||busy} title={toAccept?undefined:off} onClick={()=>void accept()}><Check aria-hidden="true"/>{w("Accept")}</button>}
  <button type="button" className="button-secondary b" aria-haspopup="dialog" disabled={!items.length} onClick={()=>setPaper(true)}><Printer aria-hidden="true"/>{w("Print")}</button></div>}>
  <DualPreview lang={l} onClose={()=>setPaper(false)} content={paper&&shown?{title:w("Ward handover"),
   sections:[{heading:w("Message"),rows:[[w("Patient"),nameOf(shown)],[w("Bed"),bedOf(shown)],[tw(l,["Sent","Envoyée"]),shown.submittedAt?showTime(shown.submittedAt):"—"],[w("State"),state(shown.status)],[w("Message"),shown.situation]]}],
   table:{columns:[w("Bed"),w("Patient"),w("Alerts"),w("State")],rows:items.map(h=>[bedOf(h),nameOf(h),alertsOf(h),state(h.status)])}}:null}/>
  <p className="fnote">{waitsFor?tw(l,["Waits for ","En attente de "])+staff(waitsFor)+".":w("Another person accepts.")}</p>{msg&&<p className="fnote" role="status">{msg}</p>}
  <h3>{w("Message")}</h3>{list===null?<Empty>{l==="fr"?"Chargement…":"Loading…"}</Empty>:list==="off"?<Empty>{failed}</Empty>:shown?.situation?<><p><b>{shown.patientId?patientLabel(who[shown.patientId],l):"—"}</b>{shown.submittedAt?" · "+showTime(shown.submittedAt):""}</p><p>{shown.situation}</p></>:<Empty>{w("Nothing here.")}</Empty>}
  <Table caption={w("Patients on this ward")} cols={[w("Bed"),w("Patient"),w("Alerts"),w("State"),""]} rows={rows}/>
  {items.length===100&&<p className="fnote">{tw(l,["Only the 100 latest are shown.","Seules les 100 dernières sont affichées."])}</p>}
 </Card>;
}

const tw=(l:"en"|"fr",x:[string,string])=>l==="fr"?x[1]:x[0];
type WardPatient={patientId:string;encounterId:string|null;bed:string};
/** The patients holding a bed on the wards the bed service lets this user read (M04 occupancy and board reads). */
async function wardPatients():Promise<WardPatient[]|null>{
 const occ=await bff<{wards?:{wardId:string;name:string}[]}>("beds","GET","occupancy");
 if(!occ.ok||!Array.isArray(occ.data?.wards))return null;
 const out:WardPatient[]=[];
 const wards=occ.data.wards.slice(0,50),boards=await readBoards(wards.map(w=>w.wardId.toLowerCase()),id=>bff<{beds?:{bed:string;patientId?:string|null;encounterId?:string|null}[]}>("beds","GET","board/"+id));
 for(const [i,w] of wards.entries()){
  const beds=boards[i];if(!beds)return null;
  for(const x of beds)if(x.patientId)out.push({patientId:x.patientId.toLowerCase(),encounterId:x.encounterId??null,bed:w.name+" · "+x.bed});
 }
 return out;
}

/** Drawn "Tests, imaging and blood": the orders of the ward's patients, composed from the existing reads: the clinical order search (laboratory
 *  M11 and imaging M12, limited by the server to the reader's care scope and the module switches) and the blood bank requests (M15). A part
 *  the server refuses is said; nothing is invented. New order is offered to a job that may order laboratory tests.
 *  The drawn Send and Attach had no service behind them and saved nothing: an order is sent when it is saved, and files come with its result. */
const ORDER_COLS:[string,string][]=[["Patient record","Dossier"],["Kind","Type"],["What is asked","Demande"],["State","État"]];
/** Orders whose verified result can be read: laboratory and imaging both end in this state. */
const HAS_RESULT="VERIFIED";
/** Open orders of the patients in the ward: laboratory, imaging and blood. */
function WardOrders({l}:{l:"en"|"fr"}){
 type Row={key:string;what:string;where:string;state:string;patientId:string;encounterId:string|null;bed:string;at:string;result?:WardResultOf};
 const [result,setResult]=useState<WardResultOf|null>(null);
 const [rows,setRows]=useState<Row[]|null>(null);const [notes,setNotes]=useState<string[]>([]);const mayOrder=useMayRead("labOrder");
 const [turn,setTurn]=useState(0);useAutoRefresh(()=>setTurn(x=>x+1),rows!==null,120_000);
 useEffect(()=>{let live=true;void (async()=>{
  const pts=await wardPatients();
  if(!pts){if(live){setRows(o=>o??[]);setNotes([tw(l,["The ward boards could not be read for your role.","Les tableaux des services n’ont pas pu être lus pour votre rôle."])]);}return;}
  const out:Row[]=[];const miss=new Set<string>();
  const seesBlood=mayRead("bloodRequests");
  if(!seesBlood)miss.add(tw(l,["Blood requests are not shown to your job. The blood bank and the doctor follow them.","Les demandes de sang ne sont pas montrées à votre poste. La banque de sang et le médecin les suivent."]));
  // Four patients at a time: one after another kept the page on "Loading" for a full ward.
  const queue=pts.slice(0,60);
  if(pts.length>60)miss.add(tw(l,["Only the orders of the first 60 patients are shown.","Seules les demandes des 60 premiers patients sont affichées."]));
  const onePatient=async(p:WardPatient)=>{
   const r=await fetch("/api/beds/proxy/order-search?"+new URLSearchParams({patient:p.patientId,limit:"50"}).toString(),{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}}).catch(()=>null);
   const found=r&&r.status===200?parseOrderSearch(await r.json().catch(()=>null)):null;
   if(!found)miss.add(tw(l,["Laboratory and imaging orders could not be read for your role.","Les demandes de laboratoire et d’imagerie n’ont pas pu être lues pour votre rôle."]));
   if((found?.length??0)>=50)miss.add(tw(l,["Some patients have more orders than are shown here. Open the patient to see them all.","Certains patients ont plus de demandes que celles affichées. Ouvrez le patient pour les voir toutes."]));
   for(const o of found??[])if(o.kind!=="rx")out.push({key:o.key,what:o.what??"—",where:tw(l,o.kind==="lab"?["Laboratory","Laboratoire"]:["Imaging","Imagerie"]),state:word(l,ORDER_WORD,o.status),patientId:p.patientId,encounterId:p.encounterId,bed:p.bed,at:o.at??"",
    result:o.status.toUpperCase()===HAS_RESULT?{kind:o.kind==="lab"?"lab":"imaging",id:o.id,name:o.what??"—",patientId:p.patientId}:undefined});
   if(!seesBlood)return;
   const b=await fetch("/api/blood-bank/proxy/requests?"+new URLSearchParams({patientRef:p.patientId,limit:"50"}).toString(),{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}}).catch(()=>null);
   const blood=b&&b.status===200?await b.json().catch(()=>null) as {requestId?:string;product?:string;units?:number;status?:string;createdAt?:string}[]|null:null;
   if(!Array.isArray(blood))miss.add(tw(l,["Blood requests could not be read for your role.","Les demandes de sang n’ont pas pu être lues pour votre rôle."]));
   for(const x of Array.isArray(blood)?blood:[])if(typeof x?.requestId==="string")out.push({key:"bl"+x.requestId,what:(x.units??"")+" × "+(x.product??"").replace(/_/g," ").toLowerCase(),where:tw(l,["Blood bank","Banque de sang"]),state:word(l,ORDER_WORD,x.status),patientId:p.patientId,encounterId:p.encounterId,bed:p.bed,at:x.createdAt??""});
  };
  await Promise.all(Array.from({length:Math.min(4,queue.length)},async()=>{for(let p=queue.shift();p;p=queue.shift())await onePatient(p);}));
  out.sort((a,b)=>b.at.localeCompare(a.at));
  if(live){setRows(out);setNotes([...miss]);}
 })();return()=>{live=false;};},[l,turn]);
 const who=usePatientIdentities((rows??[]).map(r=>r.patientId));
 return <>
  <Head variant="stock" icon={FlaskConical} title={w14(l,"Tests, imaging and blood")} sub={tw(l,["Ordered from the ward and followed to the result.","Demandés du service, suivis au résultat."])}/>
  {/* div, not p: these buttons open a dialog, which may not stand inside a paragraph */}
  <div className="cx-row">{mayOrder&&<WardFormButton k="order" l={l}/>}
   <ListButtons l={l} file="ward-orders" title={["Tests, imaging and blood","Examens, imagerie et sang"]} cols={ORDER_COLS} rows={rows?rows.map(r=>[patientLabel(who[r.patientId],l)+" · "+r.bed,r.where,r.what,r.state]):undefined}/></div>
  {notes.map(n=><p key={n} className="fnote" role="status">{n}</p>)}
  <section className="cx-card cx-list" aria-label={w14(l,"Tests, imaging and blood")}>
   <Table caption={w14(l,"Tests, imaging and blood")} cols={[...ORDER_COLS.map(c=>tw(l,c)),""]}
    rows={(rows??[]).map(r=>({key:r.key,cells:[<span key="p"><b>{patientLabel(who[r.patientId],l)}</b><small> <BedMark/>{r.bed}</small></span>,r.where,r.what,r.state,
     // One next step: the result when there is one, else the patient the order is for.
     r.result?<button key="o" type="button" className="button-secondary b" aria-haspopup="dialog" onClick={()=>setResult(r.result!)}><FlaskConical aria-hidden="true"/><span>{tw(l,["See the result","Voir le résultat"])}</span></button>
      :<WardRecordLink key="o" patient={r.patientId} encounter={r.encounterId} bed={r.bed} lang={l} className="button-secondary b" label={tw(l,["Open patient","Ouvrir le patient"])}/>]}))}/>
   {rows===null?<Empty>{tw(l,["Loading…","Chargement…"])}</Empty>:rows.length===0?<Empty>{w14(l,"Nothing here.")}</Empty>:null}
  </section>
  {result&&<WardResult result={result} l={l} onClose={()=>setResult(null)}/>}
 </>;
}

/**
 * Drawn "Registers and reports": Documents first (the printed registers), then the figures. Now: beds and stays from the M04 ward register counts.
 * Over time (27 December 2026): admissions, discharges, transfers and deaths of each ward from the bed service's throughput, and how long the
 * patients who left had stayed. That service counts back from this moment (1 to 90 days), so the periods are "last 24 hours, 7, 30, 90 days";
 * the period before is the same count over twice the time, less this one, and is not given for 90 days. Births come from the maternity register
 * where the job may read it. Counts only; every rule stays in the service (bed:read).
 */
type FlowKey="admissions"|"discharged"|"deceased"|"transfersOut"|"absconded"|"sentElsewhere";
type Flow=Record<FlowKey,number>&{ward:string};
type Through={wards:Flow[];facility:Omit<Flow,"ward">};
type Stays={wards:{ward:string;encounters:number;medianHours:number}[];facility:{encounters:number;medianHours?:number}};
type WardNames={wards:{ward:string;name:string}[]};
const FLOWS:[FlowKey,[string,string]][]=[["admissions",["Admissions","Admissions"]],["discharged",["Discharges","Sorties"]],["transfersOut",["Moved to another bed or ward","Changements de lit ou de service"]],["sentElsewhere",["Sent to another hospital","Envoyés vers un autre hôpital"]],["absconded",["Left without telling anyone","Partis sans prévenir"]],["deceased",["Deaths","Décès"]]];
/** Hours as staff say them: "5 h", "2 d 4 h" (jours: "2 j 4 h"). */
const stayWords=(h:number|undefined,l:"en"|"fr")=>h===undefined||!Number.isFinite(h)?"—":h<48?Math.round(h)+" h":Math.floor(h/24)+(l==="fr"?" j ":" d ")+Math.round(h%24)+" h";
function WardRegisters({l}:{l:"en"|"fr"}){
 type C={byWard:{wardId:string;ward:string;beds:number;occupied:number}[];bedStates:{free:number;occupied:number;outOfService:number};admissionStates:Record<string,number>;outcomes:Record<string,number>;days:number};
 const [c,setC]=useState<C|"failed"|null>(null);
 const [days,setDays]=useState<"1"|"7"|"30"|"90">("7");
 const [flow,setFlow]=useState<{days:string;now:Through;double:Through|null;stays:Stays|null;names:Record<string,string>}|{days:string;failed:true}|null>(null);
 const [births,setBirths]=useState<string[]|null>(null);
 const mayMaternity=useMayRead("maternity");
 useEffect(()=>{let live=true;void bff<C>("beds","GET","ward-register-counts").then(r=>{if(live)setC(r.ok&&r.data&&Array.isArray(r.data.byWard)?r.data:"failed");});return()=>{live=false;};},[]);
 useEffect(()=>{let live=true;const n=Number(days);
  void Promise.all([bff<Through>("beds","GET","throughput/"+n),n*2<=90?bff<Through>("beds","GET","throughput/"+n*2):null,bff<Stays>("beds","GET","length-of-stay/"+n),bff<WardNames>("beds","GET","occupancy")]).then(([a,b,s,o])=>{
   if(!live)return;
   if(!a.ok||!a.data?.facility||!Array.isArray(a.data.wards)){setFlow({days,failed:true});return;}
   setFlow({days,now:a.data,double:b?.ok&&b.data?.facility?b.data:null,stays:s.ok&&s.data?.facility?s.data:null,names:o.ok&&Array.isArray(o.data?.wards)?Object.fromEntries(o.data.wards.map(w=>[w.ward,w.name])):{}});});
  return()=>{live=false;};},[days]);
 useEffect(()=>{if(!mayMaternity)return;let live=true;void maternity<{items:{bornAt:string}[]}>("GET","births").then(r=>{if(live)setBirths(r.ok&&Array.isArray(r.data?.items)?r.data.items.map(b=>b.bornAt):null);});return()=>{live=false;};},[mayMaternity]);
 const d=typeof c==="object"&&c?c:null,w=(e:string,f:string)=>tw(l,[e,f]);
 const LOST=w("The ward figures could not be read for your role.","Les chiffres des services n’ont pas pu être lus pour votre rôle."),BUSY=w("Loading…","Chargement…");
 const unread=c==="failed"?LOST:c===null?BUSY:undefined;
 const now=flow&&flow.days===days&&!("failed" in flow)?flow:null,flowUnread=now?undefined:flow&&flow.days===days?LOST:BUSY;
 const STAGE:Record<string,[string,string]>={PLANNED:["Planned","Prévues"],ACTIVE:["In hospital","Hospitalisés"],DISCHARGE_PLANNED:["Discharge planned","Sortie prévue"],DISCHARGED:["Discharged","Sortis"]};
 const BEDS:["free"|"occupied"|"outOfService",[string,string]][]=[["free",["Free","Libres"]],["occupied",["Occupied","Occupés"]],["outOfService",["Out of service","Hors service"]]];
 const PERIODS=[["1",w("Last 24 hours","24 dernières heures")],["7",w("Last 7 days","7 derniers jours")],["30",w("Last 30 days","30 derniers jours")],["90",w("Last 90 days","90 derniers jours")]] as const;
 const words=PERIODS.find(p=>p[0]===days)![1];
 const [asOf]=useState(()=>Date.now()),since=(at:string,from:number,to:number)=>{const t=Date.parse(at);return t>=asOf-from*86400000&&t<asOf-to*86400000;};
 /** The register answers its latest 200 births: further back than the oldest of them, no count is given. */
 const oldest=births&&births.length>=200?Math.min(...births.map(b=>Date.parse(b))):-Infinity;
 const born=(from:number,to:number)=>births&&asOf-from*86400000>=oldest?births.filter(b=>since(b,from,to)).length:null,n=Number(days);
 const nameOf=(x:{ward:string})=>now?.names[x.ward]||w("Ward without a name","Service sans nom"),stayOf=(x:Flow)=>stayWords(now?.stays?.wards.find(s=>s.ward===x.ward)?.medianHours,l);
 const wards=now?[...now.now.wards].sort((a,b)=>nameOf(a).localeCompare(nameOf(b))):[];
 const beds=d?d.bedStates.free+d.bedStates.occupied:0;
 const doc:ReportDoc={title:w("Ward report","Rapport des services"),period:words,file:"wards",
  figures:[{key:"occ",label:w("Beds occupied now","Lits occupés maintenant"),value:d?d.bedStates.occupied:null,note:d&&beds?Math.round(d.bedStates.occupied*100/beds)+" % "+w("of the beds in service","des lits en service"):undefined},
   {key:"free",label:w("Beds free now","Lits libres maintenant"),value:d?d.bedStates.free:null},
   ...FLOWS.filter(([k])=>k==="admissions"||k==="discharged"||k==="transfersOut"||k==="deceased").map(([k,label])=>({key:k,label:tw(l,label),value:now?now.now.facility[k]:null,before:now?.double?now.double.facility[k]-now.now.facility[k]:null})),
   {key:"stay",label:w("Usual length of stay","Durée habituelle de séjour"),value:now?.stays?stayWords(now.stays.facility.medianHours,l):null,note:w("Half of the patients who left stayed less","La moitié des patients sortis sont restés moins")},
   ...(mayMaternity?[{key:"births",label:w("Births","Naissances"),value:born(n,0),before:n<90?born(n*2,n):null}]:[])],
  charts:[{key:"flow",title:w("Movements of the period","Mouvements de la période"),unread:flowUnread,rows:now?FLOWS.map(([k,label])=>[tw(l,label),now.now.facility[k]] as [string,number]):[]},
   {key:"byward",title:w14(l,"By ward"),unread,note:w("Occupied beds now.","Lits occupés maintenant."),rows:(d?.byWard??[]).map(x=>[x.ward+" ("+x.occupied+" / "+x.beds+")",x.occupied] as [string,number])},
   {key:"beds",title:w14(l,"Bed states"),unread,rows:d?BEDS.map(([k,label])=>[tw(l,label),d.bedStates[k]] as [string,number]):[]},
   {key:"adm",title:w14(l,"Admission states"),unread,note:w("Every stay in the register, also those without a bed.","Tous les séjours du registre, aussi ceux sans lit."),rows:Object.entries(d?.admissionStates??{}).map(([k,v])=>[tw(l,STAGE[k]??[k,k]),v] as [string,number])}],
  detail:{title:w("Each ward in the period","Chaque service sur la période"),unread:flowUnread,head:[w("Ward","Service"),...FLOWS.map(([,label])=>tw(l,label)),w("Usual stay","Séjour habituel")],numeric:[1,2,3,4,5,6,7],
   rows:wards.map(x=>[nameOf(x),...FLOWS.map(([k])=>String(x[k])),stayOf(x)]),
   total:now&&wards.length?[w("Total","Total"),...FLOWS.map(([k])=>String(now.now.facility[k])),stayWords(now.stays?.facility.medianHours,l)]:undefined}};
 return <>
  <Head variant="stock" icon={ChartColumn} title={w14(l,"Registers and reports")} sub={w14(l,"Documents first, then figures.")}/>
  <Card id="wr-docs" title={w14(l,"Documents")}><div className="cx-row"><RegisterButtons l={l}/><PrintListButton l={l} source="inpatients" title={["Inpatients","Patients hospitalisés"]} cols={[["Bed","Lit"],["Patient","Patient"],["Alerts","Alertes"],["State","État"]]}/></div></Card>
  <FixedReportBar lang={l} items={PERIODS} value={days} onChange={setDays} words={words+" · "+w("counted back from now","comptés à partir de maintenant")} doc={doc} off={!now&&!d}/>
  <ReportBody lang={l} doc={doc}/>
 </>;
}

/** Drawn "Stock requests": the requests of the request units this user belongs to (M22 department requests; unit membership and m22:request
 *  are checked by the server). New request opens the drawn form. Columns as drawn: Request, Item (number of lines), State. */
function WardStock({l}:{l:"en"|"fr"}){
 const [rows,setRows]=useState<StockRequestSummary[]|null>(null);const [note,setNote]=useState<string|null>(null);
 const may=useMayRead("stockRequests");
 useEffect(()=>{if(!may){setRows([]);setNote(tw(l,["Your job may not send or read stock requests. Ask the head of the stock office.","Votre poste ne peut ni envoyer ni lire les demandes de stock. Adressez-vous au responsable du magasin."]));return;}
  let live=true;void (async()=>{
  try{
   const units=await getRequestUnits();
   const out:StockRequestSummary[]=(await Promise.all(units.slice(0,20).map(u=>listRequests({scope:"mine",unit:u.unitCode})))).flat();
   const seen=new Set<string>();
   if(live)setRows(out.filter(r=>!seen.has(r.requestNo)&&seen.add(r.requestNo)).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)));
  }catch(e){const f=failure(e);if(live){setRows([]);setNote(f.kind==="denied"?tw(l,["Stock requests could not be read for your role.","Les demandes de stock n’ont pas pu être lues pour votre rôle."]):tw(l,["The stock office service did not answer.","Le service du magasin n’a pas répondu."]));}}
 })();return()=>{live=false;};},[l,may]);
 const ST:Record<string,[string,string]>={DRAFT:["Draft","Brouillon"],HEAD_APPROVAL:["Waiting for the head","Attente du chef"],SUBMITTED:["Sent","Envoyée"],APPROVED:["Approved","Approuvée"],REJECTED:["Refused","Refusée"],
  PICKED:["Picked","Préparée"],ISSUED:["Issued","Délivrée"],PART_ISSUED:["Part issued","Partiellement délivrée"],RECEIVED:["Received","Reçue"],CANCELLED:["Cancelled","Annulée"]};
 const state=(s:string)=>tw(l,ST[s]??[s,s]);
 return <>
  <Head variant="stock" icon={Package} title={w14(l,"Stock requests")} sub={w14(l,"Ward supplies from the stock office.")}/>
  {may&&<div className="cx-row"><WardFormButton k="stock" l={l}/></div>}
  {note&&<p className="fnote" role="status">{note}</p>}
  <section className="cx-card cx-list" aria-label={w14(l,"Stock requests")}>
   <Table caption={w14(l,"Stock requests")} cols={[w14(l,"Reference"),w14(l,"Ward"),w14(l,"Item"),w14(l,"State"),""]}
    rows={(rows??[]).map(r=>({key:r.requestNo,cells:[r.requestNo,r.unitCode||"—",String(r.lineCount)+" "+tw(l,r.lineCount===1?["line","ligne"]:["lines","lignes"]),state(r.status),
     // The request itself: its items asked and received, its history, Confirm receipt, Print and Cancel.
     <Link key="o" className="button-secondary b" href={"/workforce/stock-requests/"+r.requestNo} data-ward-stock-open=""><FileText aria-hidden="true"/><span>{tw(l,["Open","Ouvrir"])}</span></Link>]}))}/>
   {rows===null?<Empty>{tw(l,["Loading…","Chargement…"])}</Empty>:rows.length===0&&!note?<Empty>{w14(l,"Nothing here.")}</Empty>:null}
  </section>
 </>;
}

/** Drawn "Inpatients" (By bed): Bed, Patient, Alerts, State, Open, for every occupied bed of the wards the bed service lets this user read
 *  (M04 occupancy and board; bed:read). Alerts are the bed's isolation and acuity markers; State is the bed state. Open goes to the drawn record. */
function WardInpatients({l}:{l:"en"|"fr"}){
 type Bd={bed:string;status:string;patientId?:string|null;encounterId?:string|null;meta?:{iso?:string;acuity?:string}|null};
 type R={key:string;bed:string;patientId:string;encounterId:string|null;alerts:string[];status:string};
 const [rows,setRows]=useState<R[]|"failed"|null>(null);const [q,setQ]=useState("");
 const [notRead,setNotRead]=useState<string[]>([]),[noWard,setNoWard]=useState(false);
 const [turn,setTurn]=useState(0);useAutoRefresh(()=>setTurn(x=>x+1),rows!==null);
 const failed=()=>setRows(o=>Array.isArray(o)?o:"failed"); // a failed read keeps the beds shown
 useEffect(()=>{let live=true;void (async()=>{
  const occ=await bff<{wards?:{wardId:string;name:string}[]}>("beds","GET","occupancy");
  if(!occ.ok||!Array.isArray(occ.data?.wards)){if(live)failed();return;}
  const out:R[]=[],unread:string[]=[];
  const ISO:Record<string,[string,string]>={CONTACT:["Contact isolation","Isolement contact"],DROPLET:["Droplet isolation","Isolement gouttelettes"],AIRBORNE:["Airborne isolation","Isolement air"]};
  const wards=occ.data.wards.slice(0,50),boards=await readBoards(wards.map(w=>w.wardId.toLowerCase()),id=>bff<{beds?:Bd[]}>("beds","GET","board/"+id));
  for(const [i,w] of wards.entries()){
   const beds=boards[i];if(!beds){unread.push(w.name);continue;} // one ward that was not read never hides the patients of the others
   for(const x of beds)if(x.patientId){
    const al:string[]=[];
    if(x.meta?.iso&&x.meta.iso!=="NONE")al.push(tw(l,ISO[x.meta.iso]??[x.meta.iso,x.meta.iso]));
    if(x.meta?.acuity&&x.meta.acuity!=="STANDARD")al.push(tw(l,x.meta.acuity==="CRITICAL"?["Critical","Critique"]:["High acuity","Soins renforcés"]));
    out.push({key:w.wardId+x.bed,bed:w.name+" · "+x.bed,patientId:x.patientId.toLowerCase(),encounterId:x.encounterId??null,alerts:al,status:x.status});
   }
  }
  if(!live)return;
  if(wards.length&&unread.length===wards.length){failed();return;}
  setNotRead(unread);setNoWard(!wards.length);setRows(out);
 })();return()=>{live=false;};},[l,turn]);
 const list=Array.isArray(rows)?rows:[];
 const who=usePatientIdentities(list.map(r=>r.patientId));
 // HAZ-24: two inpatients of the same name are both marked, also when a search shows only one of them.
 const same=sameNames(list.map(r=>r.patientId),id=>who[id]);
 const shown=list.filter(r=>!q.trim()||(r.bed+" "+patientLabel(who[r.patientId],l)).toLowerCase().includes(q.trim().toLowerCase()));
 // The bed service answers IN_SERVICE or OUT_OF_SERVICE for the bed; every row here is a bed with a patient in it.
 const ST:Record<string,[string,string]>={IN_SERVICE:["In bed","Au lit"],OUT_OF_SERVICE:["In bed; bed out of service","Au lit ; lit hors service"],OCCUPIED:["In bed","Au lit"],RESERVED:["Reserved","Réservé"],BLOCKED:["Blocked","Bloqué"],CLEANING:["Cleaning","Nettoyage"]};
 const facts=useStayFacts(l,list.flatMap(r=>r.encounterId?[r.encounterId]:[]),false);const why=(r:R)=>(r.encounterId&&facts[r.encounterId.toLowerCase()]?.reason)||"—";
 const cols:[string,string][]=[["Bed","Lit"],["Patient","Patient"],["Reason","Motif"],["Alerts","Alertes"],["State","État"]];
 const open=(r:R)=>wardViewPath("record")+"?"+new URLSearchParams({patientId:r.patientId,bed:r.bed,...(r.encounterId?{encounter:r.encounterId}:{})}).toString();
 return <>
  <Head variant="stock" icon={Users} title={tw(l,["Inpatients","Patients hospitalisés"])} sub={tw(l,["By bed.","Par lit."])}/>
  {rows==="failed"&&<p className="fnote" role="status">{tw(l,["The ward boards could not be read. This does not mean that nobody is in a bed. They are read again by themselves.","Les tableaux des services n’ont pas pu être lus. Cela ne veut pas dire qu’aucun lit n’est occupé. Ils sont relus automatiquement."])}</p>}
  {Array.isArray(rows)&&notRead.length>0&&<p className="fnote" role="status">{tw(l,["These wards could not be read, so their patients are not listed: ","Ces services n’ont pas pu être lus, leurs patients ne sont donc pas listés : "])+notRead.join(", ")}</p>}
  <section className="cx-card cx-list" aria-label={tw(l,["Inpatients","Patients hospitalisés"])}>
   <div className="cx-bar fil"><SearchBox value={q} onChange={setQ} label={tw(l,["Search a bed or a patient","Rechercher un lit ou un patient"])}/>{Array.isArray(rows)&&<span className="cx-count">{shown.length} / {list.length}</span>}</div>
   {shown.length>0&&<Table caption={tw(l,["Inpatients","Patients hospitalisés"])} cols={[...cols.map(c=>tw(l,c)),""]} rows={shown.map(r=>({key:r.key,cells:[
     <span key="b"><BedMark/>{r.bed}</span>,<span key="p"><b>{patientLabel(who[r.patientId],l)}</b><SameNameNote is={same.get(r.patientId)} lang={l}/></span>,why(r),r.alerts.join(" · ")||"—",tw(l,ST[r.status]??ST.IN_SERVICE),
     <a key="o" className="button-secondary b" href={open(r)}><Play aria-hidden="true"/><span>{tw(l,["Open","Ouvrir"])}</span></a>]}))}/>}
   {rows===null?<Empty>{tw(l,["Loading…","Chargement…"])}</Empty>:shown.length===0&&rows!=="failed"?notRead.length?null:<Empty>{noWard?NO_WARDS[l]:w14(l,"Nothing here.")}</Empty>:null}
  </section>
  <div className="cx-row"><ListButtons l={l} file="inpatients" title={["Inpatients","Patients hospitalisés"]} cols={cols} rows={Array.isArray(rows)?shown.map(r=>[r.bed,patientLabel(who[r.patientId],l),why(r),r.alerts.join(" · ")||"—",tw(l,ST[r.status]??ST.IN_SERVICE)]):undefined}/></div>
 </>;
}
