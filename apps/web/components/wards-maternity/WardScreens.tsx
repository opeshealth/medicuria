"use client";
/**
 * Ward pages of 14-wards-maternity.html that no M04 screen covers: Ward handover, Tests, imaging and blood, Registers and reports.
 * Their drawn head, buttons, columns and cards stay in place; no service lists handovers, ward orders or ward registers yet, so each shows one
 * honest "Not available yet" line and its buttons cannot be pressed (SpecPage). Contract sketches: docs/drawings/contracts-needed/14-wards-maternity.yaml.
 */
import {ORDER_WORD,word} from "./ward-words";
import {ArrowLeftRight,ChartColumn,Check,ClipboardList,FileText,FlaskConical,Package,Play,Printer,Plus,Users} from "lucide-react";
import {BedMark} from "../ui/BedMark";
import {useEffect,useState} from "react";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {Card,Empty,Head,SearchBox,Table} from "../drawn-work/DrawnWork";
import {bff} from "../../lib/clinical-bff";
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

type Ho={handoverId:string;receiverId?:string|null;patientId:string|null;status:string;situation:string|null;submittedAt:string|null};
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
 const rows=items.map(h=>({key:h.handoverId,cells:["—",h.patientId?patientLabel(who[h.patientId],l):"—","—",state(h.status),
  <button key="o" type="button" className="button-secondary b" aria-pressed={shown?.handoverId===h.handoverId} onClick={()=>{setMsg(null);setOpen(h.handoverId);}}><FileText aria-hidden="true"/><span>{tw(l,["Open","Ouvrir"])}</span></button>]}));
 const failed=l==="fr"?"Les relèves n'ont pas pu être lues pour votre rôle.":"Handovers could not be read for your role.";
 return <Card id="wh-detail" title={w("Handover detail")} actions={<div className="cx-row">
  {!waitsFor&&<button type="button" className="button-primary b" disabled={!toAccept||busy} title={toAccept?undefined:off} onClick={()=>void accept()}><Check aria-hidden="true"/>{w("Accept")}</button>}
  <button type="button" className="button-secondary b" disabled={!items.length} onClick={()=>window.print()}><Printer aria-hidden="true"/>{w("Print")}</button></div>}>
  <p className="fnote">{waitsFor?tw(l,["Waits for ","En attente de "])+staff(waitsFor)+".":w("Another person accepts.")}</p>{msg&&<p className="fnote" role="status">{msg}</p>}
  <h3>{w("Message")}</h3>{list===null?<Empty>{l==="fr"?"Chargement…":"Loading…"}</Empty>:list==="off"?<Empty>{failed}</Empty>:shown?.situation?<><p><b>{shown.patientId?patientLabel(who[shown.patientId],l):"—"}</b>{shown.submittedAt?" · "+showTime(shown.submittedAt):""}</p><p>{shown.situation}</p></>:<Empty>{w("Nothing here.")}</Empty>}
  <Table caption={w("Patients on this ward")} cols={[w("Bed"),w("Patient"),w("Alerts"),w("State"),""]} rows={rows}/>
  {items.length===100&&<p className="fnote">{tw(l,["Only the 100 latest are shown.","Seules les 100 dernières sont affichées."])}</p>}
 </Card>;
}

const tw=(l:"en"|"fr",x:[string,string])=>l==="fr"?x[1]:x[0];
type WardPatient={patientId:string;bed:string};
/** The patients holding a bed on the wards the bed service lets this user read (M04 occupancy and board reads). */
async function wardPatients():Promise<WardPatient[]|null>{
 const occ=await bff<{wards?:{wardId:string;name:string}[]}>("beds","GET","occupancy");
 if(!occ.ok||!Array.isArray(occ.data?.wards))return null;
 const out:WardPatient[]=[];
 const wards=occ.data.wards.slice(0,50),boards=await readBoards(wards.map(w=>w.wardId.toLowerCase()),id=>bff<{beds?:{bed:string;patientId?:string|null}[]}>("beds","GET","board/"+id));
 for(const [i,w] of wards.entries()){
  const beds=boards[i];if(!beds)return null;
  for(const x of beds)if(x.patientId)out.push({patientId:x.patientId.toLowerCase(),bed:w.name+" · "+x.bed});
 }
 return out;
}

/** Drawn "Tests, imaging and blood": the orders of the ward's patients, composed from the existing reads: the clinical order search (laboratory
 *  M11 and imaging M12, limited by the server to the reader's care scope and the module switches) and the blood bank requests (M15). A part
 *  the server refuses is said; nothing is invented. New order is offered to a job that may order laboratory tests.
 *  The drawn Send and Attach had no service behind them and saved nothing: an order is sent when it is saved, and files come with its result. */
const ORDER_COLS:[string,string][]=[["Patient record","Dossier"],["Kind","Type"],["What is asked","Demande"],["State","État"]];
/** Open orders of the patients in the ward: laboratory, imaging and blood. */
function WardOrders({l}:{l:"en"|"fr"}){
 type Row={key:string;what:string;where:string;state:string;patientId:string;bed:string;at:string};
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
   for(const o of found??[])if(o.kind!=="rx")out.push({key:o.key,what:o.what??"—",where:tw(l,o.kind==="lab"?["Laboratory","Laboratoire"]:["Imaging","Imagerie"]),state:word(l,ORDER_WORD,o.status),patientId:p.patientId,bed:p.bed,at:o.at??""});
   if(!seesBlood)return;
   const b=await fetch("/api/blood-bank/proxy/requests?"+new URLSearchParams({patientRef:p.patientId,limit:"50"}).toString(),{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}}).catch(()=>null);
   const blood=b&&b.status===200?await b.json().catch(()=>null) as {requestId?:string;product?:string;units?:number;status?:string;createdAt?:string}[]|null:null;
   if(!Array.isArray(blood))miss.add(tw(l,["Blood requests could not be read for your role.","Les demandes de sang n’ont pas pu être lues pour votre rôle."]));
   for(const x of Array.isArray(blood)?blood:[])if(typeof x?.requestId==="string")out.push({key:"bl"+x.requestId,what:(x.units??"")+" × "+(x.product??"").replace(/_/g," ").toLowerCase(),where:tw(l,["Blood bank","Banque de sang"]),state:word(l,ORDER_WORD,x.status),patientId:p.patientId,bed:p.bed,at:x.createdAt??""});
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
   <Table caption={w14(l,"Tests, imaging and blood")} cols={ORDER_COLS.map(c=>tw(l,c))}
    rows={(rows??[]).map(r=>({key:r.key,cells:[<span key="p"><b>{patientLabel(who[r.patientId],l)}</b><small> <BedMark/>{r.bed}</small></span>,r.where,r.what,r.state]}))}/>
   {rows===null?<Empty>{tw(l,["Loading…","Chargement…"])}</Empty>:rows.length===0?<Empty>{w14(l,"Nothing here.")}</Empty>:null}
  </section>
 </>;
}

/** Drawn "Registers and reports": Documents first (the printed inpatient list), then figures from the M04 ward register counts read
 *  (counts only; bed:read). */
function WardRegisters({l}:{l:"en"|"fr"}){
 type C={byWard:{wardId:string;ward:string;beds:number;occupied:number}[];bedStates:{free:number;occupied:number;outOfService:number};admissionStates:Record<string,number>;outcomes:Record<string,number>;days:number};
 const [c,setC]=useState<C|"failed"|null>(null);
 useEffect(()=>{let live=true;void bff<C>("beds","GET","ward-register-counts").then(r=>{if(live)setC(r.ok&&r.data&&Array.isArray(r.data.byWard)?r.data:"failed");});return()=>{live=false;};},[]);
 const d=typeof c==="object"&&c?c:null;
 const failed=c==="failed"?<Empty>{tw(l,["The ward figures could not be read for your role.","Les chiffres des services n’ont pas pu être lus pour votre rôle."])}</Empty>:c===null?<Empty>{tw(l,["Loading…","Chargement…"])}</Empty>:null;
 const STAGE:Record<string,[string,string]>={PLANNED:["Planned","Prévues"],ACTIVE:["In hospital","Hospitalisés"],DISCHARGE_PLANNED:["Discharge planned","Sortie prévue"],DISCHARGED:["Discharged","Sortis"]};
 return <>
  <Head variant="stock" icon={ChartColumn} title={w14(l,"Registers and reports")} sub={w14(l,"Documents first, then figures.")}/>
  <div className="cx-grid2">
   <Card id="wr-docs" title={w14(l,"Documents")}><div className="cx-row"><RegisterButtons l={l}/><PrintListButton l={l} source="inpatients" title={["Inpatients","Patients hospitalisés"]} cols={[["Bed","Lit"],["Patient","Patient"],["Alerts","Alertes"],["State","État"]]}/></div></Card>
   <Card id="wr-ward" title={w14(l,"By ward")}>{failed??<Table caption={w14(l,"By ward")} cols={[tw(l,["Ward","Service"]),tw(l,["Beds","Lits"]),tw(l,["Occupied","Occupés"])]} numeric={[1,2]}
    rows={d!.byWard.map(x=>({key:x.wardId,cells:[x.ward,String(x.beds),String(x.occupied)]}))}/>}</Card>
   <Card id="wr-beds" title={w14(l,"Bed states")}>{failed??<Table caption={w14(l,"Bed states")} cols={[tw(l,["State","État"]),tw(l,["Beds","Lits"])]} numeric={[1]}
    rows={[["free",["Free","Libres"]],["occupied",["Occupied","Occupés"]],["outOfService",["Out of service","Hors service"]]].map(([k,lab])=>({key:k as string,cells:[tw(l,lab as [string,string]),String(d!.bedStates[k as "free"])]}))}/>}</Card>
   <Card id="wr-adm" title={w14(l,"Admission states")}>{failed??<Table caption={w14(l,"Admission states")} cols={[tw(l,["State","État"]),tw(l,["Stays","Séjours"])]} numeric={[1]}
    rows={Object.entries(d!.admissionStates).map(([k,v])=>({key:k,cells:[tw(l,STAGE[k]??[k,k]),String(v)]}))}/>}</Card>
  </div>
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
    rows={(rows??[]).map(r=>({key:r.requestNo,cells:[r.requestNo,r.unitCode||"—",String(r.lineCount)+" "+tw(l,r.lineCount===1?["line","ligne"]:["lines","lignes"]),state(r.status),""]}))}/>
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
 const [turn,setTurn]=useState(0);useAutoRefresh(()=>setTurn(x=>x+1),rows!==null);
 const failed=()=>setRows(o=>Array.isArray(o)?o:"failed"); // a failed read keeps the beds shown
 useEffect(()=>{let live=true;void (async()=>{
  const occ=await bff<{wards?:{wardId:string;name:string}[]}>("beds","GET","occupancy");
  if(!occ.ok||!Array.isArray(occ.data?.wards)){if(live)failed();return;}
  const out:R[]=[];
  const ISO:Record<string,[string,string]>={CONTACT:["Contact isolation","Isolement contact"],DROPLET:["Droplet isolation","Isolement gouttelettes"],AIRBORNE:["Airborne isolation","Isolement air"]};
  const wards=occ.data.wards.slice(0,50),boards=await readBoards(wards.map(w=>w.wardId.toLowerCase()),id=>bff<{beds?:Bd[]}>("beds","GET","board/"+id));
  for(const [i,w] of wards.entries()){
   const beds=boards[i];if(!beds){if(live)failed();return;}
   for(const x of beds)if(x.patientId){
    const al:string[]=[];
    if(x.meta?.iso&&x.meta.iso!=="NONE")al.push(tw(l,ISO[x.meta.iso]??[x.meta.iso,x.meta.iso]));
    if(x.meta?.acuity&&x.meta.acuity!=="STANDARD")al.push(tw(l,x.meta.acuity==="CRITICAL"?["Critical","Critique"]:["High acuity","Soins renforcés"]));
    out.push({key:w.wardId+x.bed,bed:w.name+" · "+x.bed,patientId:x.patientId.toLowerCase(),encounterId:x.encounterId??null,alerts:al,status:x.status});
   }
  }
  if(live)setRows(out);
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
  {rows==="failed"&&<p className="fnote" role="status">{tw(l,["The ward boards could not be read for your role.","Les tableaux des services n’ont pas pu être lus pour votre rôle."])}</p>}
  <section className="cx-card cx-list" aria-label={tw(l,["Inpatients","Patients hospitalisés"])}>
   <div className="cx-bar fil"><SearchBox value={q} onChange={setQ} label={tw(l,["Search a bed or a patient","Rechercher un lit ou un patient"])}/>{Array.isArray(rows)&&<span className="cx-count">{shown.length} / {list.length}</span>}</div>
   {shown.length>0&&<Table caption={tw(l,["Inpatients","Patients hospitalisés"])} cols={[...cols.map(c=>tw(l,c)),""]} rows={shown.map(r=>({key:r.key,cells:[
     <span key="b"><BedMark/>{r.bed}</span>,<span key="p"><b>{patientLabel(who[r.patientId],l)}</b><SameNameNote is={same.get(r.patientId)} lang={l}/></span>,why(r),r.alerts.join(" · ")||"—",tw(l,ST[r.status]??ST.IN_SERVICE),
     <a key="o" className="button-secondary b" href={open(r)}><Play aria-hidden="true"/><span>{tw(l,["Open","Ouvrir"])}</span></a>]}))}/>}
   {rows===null?<Empty>{tw(l,["Loading…","Chargement…"])}</Empty>:shown.length===0&&rows!=="failed"?<Empty>{w14(l,"Nothing here.")}</Empty>:null}
  </section>
  <div className="cx-row"><ListButtons l={l} file="inpatients" title={["Inpatients","Patients hospitalisés"]} cols={cols} rows={Array.isArray(rows)?shown.map(r=>[r.bed,patientLabel(who[r.patientId],l),why(r),r.alerts.join(" · ")||"—",tw(l,ST[r.status]??ST.IN_SERVICE)]):undefined}/></div>
 </>;
}
