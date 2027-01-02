"use client";
/**
 * Orders & prescriptions as drawn (2-doctor.html, menu "Orders & prescriptions", 13 Dec 2026): head card with "New order", the four
 * "still open" tiles, All / Prescriptions / Laboratory / Imaging / Blood, the Orders list (Patient, Order, Ordered, Progress, Open), the
 * other order screens and the two charts.
 *
 * Reads (each gated by its own service; a refused or failed read is said, never shown as no orders):
 *  - prescriptions: the medication worklist (/api/medication/proxy/worklist);
 *  - laboratory: the open laboratory orders by status (/api/lab/proxy/orders/status/{REQUESTED…RECOLLECT_REQUIRED}) and those with a
 *    verified result (VERIFIED);
 *  - imaging: the imaging request worklist (/api/imaging/proxy/worklists/requests).
 *  - blood: the doctor's own requests (/api/blood-bank/proxy/requests), in the same list; the hospital's units open from More.
 * These are the lists the server lets this role read; a list of only the orders this doctor placed has no read yet. Progress is the drawn four
 * steps with one word; how far the pharmacy is comes from its dispenses (newest prescriptions first, at most DISPENSE_READS, and the page says so).
 * Open and Result open the order panel (drawn/OrderPanel). Where the four extra buttons stand is a hospital setting (doctorDesk.orderButtons).
 * What another department sent back (pharmacist question, returned or declined order, refused blood) is in ReturnedWork, above the list.
 */
import {useEffect,useMemo,useState} from "react";
import {api as bloodApi,type Unit as BloodUnit} from "../../../lib/blood-bank/client";
import Link from "next/link";
import {ChevronRight,ArrowLeftRight,Ban,BarChart3,Calendar,CircleCheck,ClipboardList,Clock,Droplet,Droplets,Eye,FileText,FlaskConical,Inbox,ListTree,MousePointerClick,Package,PieChart,Pill,Plus,Radiation,ScanLine,Send,Store,TestTube,User} from "lucide-react";
import {SOURCES,fullLists,imagingState,type MedicationOrder,type Result} from "../../../lib/dashboards/doctor.mjs";
import {LAB_ORDER_STATUSES} from "../../../lib/dashboards/diagnostics.mjs";
import {rowFacts} from "../../../lib/consultation/queue-row-words.mjs";
import {useModuleOn} from "../../../lib/app-shell/viewer-access";
import {stateLabel} from "../../../lib/clinical/server-message";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {useSidebarRoutes} from "../../app-shell/ShellControls";
import {patientLabel,usePatientIdentities} from "../../shared-pickers/pickers";
import {StateMessage} from "../kit";
import {DrawnCard,DrawnHead,DrawnStrip,DrawnTabs,DrawnTools,ThIcon,drawn} from "./DrawnPage";
import {Dw2Page} from "./Dw2Page";
import {HoldMedicineDrawer,TransfusionCheckDrawer} from "./drawn/DoctorOrderForms";
import {TransfusionRequestDrawer,type BloodRequest} from "./drawn/TransfusionRequestForm";
import {ReturnedCard,productWords,useReturnedWork} from "./ReturnedWork";
import {useCurrentStaff} from "../../app-shell/CurrentStaff";
import {CountRows,DrawnChart,DrawnCharts,NotConnected,drawnMore,shownPhase,useJsonRead,type ReadPhase} from "./DrawnMore";
import {PageMore,type MoreItem} from "./PageMore";
import {PrintRowsButton,searchedFor} from "../../drawn-support/PrintRowsButton";
import {STEP_WORDS,deskUnreadWords,progressOf,text,useDesk,type Kind as DeskKind} from "./desk";
import {OrderPanel,type Order} from "./drawn/OrderPanel";
import {OrderForPatient,PrescriptionPrint,type OrderKind} from "./drawn/OrderForPatient";
import {Drawer,Steps,Pill as StatePill,useToast,type Icon} from "./drawn/Kit";
import {orderSearch,parseOrderSearch} from "../../../lib/dashboards/order-search";

type Lang="en"|"fr";
type Kind=DeskKind;
type Tab="all"|Kind;
const TEXT={
 en:{title:"Orders & prescriptions",line:"Every order, and how far it has got.",newOrder:"New order",strip:"Orders still open",
  rxOpen:"Prescriptions still open",labOpen:"Laboratory still open",imgOpen:"Imaging still open",bloodOpen:"Blood still open",noCount:"No count yet",listFull:"This list is full: {which}. Older orders are not shown, and there are more than counted here. Look in the patient’s record.",
  tabs:"Order lists",all:"All",rx:"Prescriptions",lab:"Laboratory",img:"Imaging",blood:"Blood",list:"Orders",patient:"Patient",order:"Order",ordered:"Ordered",
  progress:"Progress",action:"Action",open:"Open",search:"Search this list",showing:"Showing {a}–{b} of {n}",none:"No order is open.",reading:"Reading orders…",
  failed:"Some orders could not be read. This does not mean there are none: {which}.",denied:"Your role cannot read: {which}.",off:"Not answering, or not switched on in this hospital: {which}.",
  rxWhat:"Medicine",labWhat:"Laboratory order",imgWhat:"Imaging request",bloodWhat:"Blood request",result:"Result",cancelled:"Cancelled",hold:"Hold or cancel a medicine",check:"Bedside transfusion check",transfuse:"Request a transfusion",toBank:"Send to blood bank",
  pharmacyPart:"How far the pharmacy is could be read for {a} of {n} prescriptions; the others show only that they were sent.",
  charts:"Order charts",byKind:"Orders by kind",howFar:"How far they have got",
  bloodLine:"Blood units held by this hospital. The blood bank screens stay gated until the hospital switches that module on.",unitsTitle:"Blood units",unit:"Unit",group:"Group",stateCol:"State",expires:"Expires",actionCol:"Action",bloodNone:"No blood unit is listed.",unitsCut:"Only the first 200 units are shown here; the blood bank screens list them all.",bloodFailed:"The blood units could not be read. This does not mean there are none."},
 fr:{title:"Demandes et ordonnances",line:"Chaque demande et son avancement.",newOrder:"Nouvelle demande",strip:"Demandes encore ouvertes",
  rxOpen:"Ordonnances encore ouvertes",labOpen:"Laboratoire encore ouvert",imgOpen:"Imagerie encore ouverte",bloodOpen:"Sang encore en attente",noCount:"Pas encore de chiffre",listFull:"Cette liste est pleine : {which}. Les demandes plus anciennes ne sont pas affichées, et il y en a plus que le compte indiqué. Regardez dans le dossier du patient.",
  tabs:"Listes de demandes",all:"Toutes",rx:"Prescriptions",lab:"Laboratoire",img:"Imagerie",blood:"Sang",list:"Demandes",patient:"Patient",order:"Demande",ordered:"Demandée",
  progress:"Progression",action:"Action",open:"Ouvrir",search:"Chercher dans la liste",showing:"Affichage de {a} à {b} sur {n}",none:"Aucune demande n’est ouverte.",reading:"Lecture des demandes…",
  failed:"Certaines demandes n’ont pas pu être lues. Cela ne signifie pas qu’il n’y en a aucune : {which}.",denied:"Votre rôle ne peut pas lire : {which}.",off:"Ne répond pas, ou n’est pas activé dans cet hôpital : {which}.",
  rxWhat:"Médicament",labWhat:"Demande de laboratoire",imgWhat:"Demande d’imagerie",bloodWhat:"Demande de sang",result:"Résultat",cancelled:"Annulée",hold:"Suspendre ou annuler un médicament",check:"Contrôle transfusionnel au lit",transfuse:"Demander une transfusion",toBank:"Envoyer à la banque de sang",
  pharmacyPart:"L’avancement à la pharmacie a pu être lu pour {a} ordonnances sur {n} ; les autres indiquent seulement qu’elles sont envoyées.",
  charts:"Graphiques des demandes",byKind:"Demandes par type",howFar:"Où elles en sont",
  bloodLine:"Unités de sang détenues par cet hôpital. Les écrans de la banque de sang restent désactivés tant que l’hôpital n’active pas ce module.",unitsTitle:"Unités de sang",unit:"Unité",group:"Groupe",stateCol:"État",expires:"Expiration",actionCol:"Action",bloodNone:"Aucune unité de sang n’est répertoriée.",unitsCut:"Seules les 200 premières poches sont affichées ici ; les écrans de la banque de sang les listent toutes.",bloodFailed:"Les unités de sang n’ont pas pu être lues. Cela ne signifie pas qu’il n’y en a aucune."},
} as const;
/** The menu item's other pages, in the drawn order; each shows only when the signed-in menu can open it. */
export const ORDER_SCREENS=Object.freeze(["M08-S01","M08-S04","M08-S02","M08-S05","M08-S06","M08-S07","M11-S02","M11-S01","M12-S02","M15-S03","M15-S05","M15-S06","M08-S03","M09-S01","M15-S04"]);
const MEDICATION=SOURCES.find(s=>s.id==="medication")!,LAB=SOURCES.find(s=>s.id==="labResults")!;
const field=(b:unknown,k:string)=>{const l=(b as Record<string,unknown>|null)?.[k];return Array.isArray(l)?l as Record<string,unknown>[]:[];};
const whole=(v:unknown)=>typeof v==="number"&&Number.isInteger(v)?v:null;
type RxRow=MedicationOrder&{version:number|null;by:string|null};
type LabRow=Result&{version:number|null;by:string|null;names:string|null};
/** The shared parsers check the rows; what only this page needs (version, who ordered, the tests' names) is added from the same answer. */
const parseMedication=(b:unknown):RxRow[]|null=>{
 const raw=new Map(field(b,"items").map(r=>[r?.orderId,r] as const));
 return (MEDICATION.parse(b) as MedicationOrder[]|null)?.map(o=>{const r=raw.get(o.id);return {...o,version:whole(r?.version),by:text(r?.prescriberId)??text(r?.orderedBy)};})??null;
};
const parseLab=(b:unknown):LabRow[]|null=>{
 const raw=new Map(field(b,"orders").map(r=>[r?.orderId,r] as const));
 return (LAB.parse(b) as Result[]|null)?.map(o=>{const r=raw.get(o.id),names=[r?.testNames,r?.testCodes].find(x=>Array.isArray(x)&&x.length>0) as unknown[]|undefined;
  return {...o,at:text(r?.requestedAt)??o.at,version:whole(r?.version),by:text(r?.orderingClinicianId),names:names?names.join(", "):null};})??null;
};
const LAB_URLS=[...LAB_ORDER_STATUSES,"VERIFIED"].map(s=>"/api/lab/proxy/orders/status/"+s);
const IMAGING_URL="/api/imaging/proxy/worklists/requests";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The imaging request worklist: requests not cancelled. A verified one is "Result ready". */
export function parseImagingRequests(body:unknown):Order[]|null{
 const items=body&&typeof body==="object"&&Array.isArray((body as {items?:unknown}).items)?(body as {items:unknown[]}).items:null;
 if(!items)return null;
 return items.flatMap(raw=>{
  const r=raw as Record<string,unknown>;
  if(!r||typeof r!=="object"||typeof r.requestId!=="string"||typeof r.patientId!=="string"||!UUID.test(r.requestId)||!UUID.test(r.patientId))return [];
  if(r.cancelledAt)return [];
  return [{key:"img"+r.requestId,kind:"img" as const,id:r.requestId.toLowerCase(),patientId:r.patientId.toLowerCase(),what:text(r.procedureDisplay)??text(r.modalityCode),status:imagingState(r),at:text(r.requestedAt)??text(r.createdAt),version:whole(r.version),by:text(r.requesterId)}];
 });
}
const fill=(s:string,v:Record<string,string|number>)=>s.replace(/\{(\w+)\}/g,(_,k)=>String(v[k]??""));
/** A blood request as the service answers it: who asked, and the blood bank's reason when it refused. */
type MyBlood=BloodRequest&{requestedBy?:string|null;refusalReason?:string|null};
/** GET /api/blood-bank/proxy/requests: a reader of the blood bank (m15:read, which the doctor holds) gets the whole facility's; the page keeps the doctor's own. */
export function parseBloodRequests(body:unknown):MyBlood[]|null{
 if(!Array.isArray(body))return null;
 return body.filter((r):r is MyBlood=>!!r&&typeof r==="object"&&typeof (r as BloodRequest).requestId==="string"&&typeof (r as BloodRequest).status==="string");
}
/** The drawn step icons (OSTEP) and the icon of each kind. */
const STEP_ICONS:Record<Kind,readonly Icon[]>={rx:[Send,Store,Package,CircleCheck],lab:[Send,Inbox,TestTube,FileText],img:[Send,Calendar,ScanLine,FileText],blood:[Send,TestTube,ArrowLeftRight,CircleCheck]};
const KIND_ICON:Record<Kind,Icon>={rx:Pill,lab:FlaskConical,img:Radiation,blood:Droplet};
const KINDS:readonly Kind[]=["rx","lab","img","blood"];
/** What the pharmacy did with a prescription, one read per prescription through the read a prescriber may use. */
const DISPENSE_READS=20;
/** null until the first reads have answered. */
function useDispenses(ids:readonly string[],again:number):Record<string,string|null>|null{
 const [found,setFound]=useState<Record<string,string|null>|null>(null);
 const key=ids.join(",");
 useEffect(()=>{
  if(!key)return;
  let live=true;
  void Promise.all(key.split(",").map(async id=>{
   try{
    const r=await fetch("/api/pharmacy/proxy/orders/"+id+"/dispenses",{headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store"});
    if(!r.ok)return null;
    const rows=await r.json() as unknown;
    if(!Array.isArray(rows))return null;
    // Newest first; a reservation that was given back says nothing about the order.
    const last=(rows as Record<string,unknown>[]).find(d=>text(d?.status)&&d.status!=="RESERVATION_RELEASED");
    return [id,last?String(last.status):null] as const;
   }catch{return null;}
  })).then(all=>{if(live)setFound(Object.fromEntries(all.filter((x):x is readonly [string,string|null]=>x!==null)));});
  return()=>{live=false;};
 },[key,again]);
 return found;
}
/** The search box also asks the server's order search (clinical-core /orders/search through the beds proxy) for the doctor's patients' orders whose
 *  test, medicine or procedure matches; a failed or refused search leaves the list's own filtering as it was. */
function useOrderSearch(query:string):Order[]{
 const [found,setFound]=useState<Order[]>([]);
 useEffect(()=>{
  const ask=orderSearch(query);
  if(!ask){setFound([]);return;}
  const ctl=new AbortController();
  const timer=setTimeout(()=>{void ask(ctl.signal)
   .then(r=>r.ok?r.json():null).then(b=>setFound(parseOrderSearch(b)??[])).catch(()=>{if(!ctl.signal.aborted)setFound([]);});},300);
  return()=>{clearTimeout(timer);ctl.abort();};
 },[query]);
 return found;
}

export function OrdersPage({lang:asked}:{lang?:Lang}){
 useFacilityProfile();
 const [shell]=useShellLanguage();
 const lang:Lang=asked??(shell==="fr"?"fr":"en"),t=TEXT[lang];
 const [form,setForm]=useState<"hold"|"tx"|"req"|"units"|null>(null),[chosen,setChosen]=useState<string|null>(null);
 /** The ordering form over the list: empty for "New order" (it asks for the patient), or an earlier order to make again. */
 const [ordering,setOrdering]=useState<{kind?:OrderKind;patient?:string;orderId?:string}|null>(null);
 /** The patient of the blood request to make again; "" asks for the patient. */
 const [bloodFor,setBloodFor]=useState("");
 const [toast,say]=useToast(),desk=useDesk(),blood=useModuleOn("M15"),medicines=useModuleOn("M08");
 /** The signed prescription whose paper is open. */
 const [printing,setPrinting]=useState<{patient:string;orderId:string}|null>(null);
 const [again,setAgain]=useState(0);
 // Every minute, not every half: this page reads some ten lists. Never behind an open form or order.
 useAutoRefresh(()=>setAgain(n=>n+1),!form&&!chosen&&!ordering&&!printing,60_000);
 const sidebar=useSidebarRoutes();
 const rx=useJsonRead<RxRow[]>(MEDICATION.url(new Date(0)),parseMedication,again);
 const l0=useJsonRead<LabRow[]>(LAB_URLS[0],parseLab,again),l1=useJsonRead<LabRow[]>(LAB_URLS[1],parseLab,again),l2=useJsonRead<LabRow[]>(LAB_URLS[2],parseLab,again),
  l3=useJsonRead<LabRow[]>(LAB_URLS[3],parseLab,again),l4=useJsonRead<LabRow[]>(LAB_URLS[4],parseLab,again),l5=useJsonRead<LabRow[]>(LAB_URLS[5],parseLab,again),l6=useJsonRead<LabRow[]>(LAB_URLS[6],parseLab,again);
 const img=useJsonRead<Order[]>(IMAGING_URL,parseImagingRequests,again);
 // Blood requests this doctor sent (operations-core M15 V600), rows of the same list as the other orders.
 const [bloodAgain,setBloodAgain]=useState(0);
 const bloodReqs=useJsonRead<MyBlood[]>("/api/blood-bank/proxy/requests?limit=200",parseBloodRequests,bloodAgain+again);
 const me=useCurrentStaff()?.toLowerCase()??null;
 const myBlood=useMemo(()=>(bloodReqs.data??[]).filter(b=>!!me&&b.requestedBy?.toLowerCase()===me),[bloodReqs.data,me]);
 // What other departments sent back to this doctor (pharmacy, laboratory, imaging, blood bank).
 const returned=useReturnedWork(rx.data);
 const labReads=[l0,l1,l2,l3,l4,l5,l6];
 // One failed, refused or signed-out status read makes the laboratory part incomplete: it is said, and no laboratory count is shown, even
 // when other status reads answered (their rows still show). A list is only "ready" when every status that is switched on answered.
 const labPhases=labReads.map(shownPhase);
 const labPhase:ReadPhase=labPhases.includes("failed")?"failed":labPhases.includes("login")?"login":labPhases.includes("denied")?"denied":labPhases.includes("reading")?"reading":labPhases.includes("ready")?"ready":"off";
 const labData=labReads.flatMap(r=>r.data??[]);
 const orders=useMemo<Order[]>(()=>{
  const out:Order[]=[
   ...(rx.data??[]).map(o=>({key:"rx"+o.id,kind:"rx" as const,id:o.id,patientId:o.patientId,what:o.medication,status:o.status,at:o.at,version:o.version,by:o.by})),
   ...labData.map(o=>({key:"lab"+o.id,kind:"lab" as const,id:o.id,patientId:o.patientId,what:o.names,status:o.status??"",at:o.at,version:o.version,by:o.by})),
   ...(img.data??[]),
   ...myBlood.map(b=>({key:"blood"+b.requestId,kind:"blood" as const,id:b.requestId.toLowerCase(),patientId:b.patientRef.toLowerCase(),what:productWords(b.product,lang)+" × "+b.units,status:b.status,at:b.createdAt??null,version:b.version,by:b.requestedBy??null,note:b.refusalReason??null,toSign:b.urgency==="EMERGENCY"&&!b.emergencySignedAt&&["REQUESTED","ACKNOWLEDGED","CROSSMATCHED","RESERVED"].includes(b.status)})),
  ];
  const seen=new Set<string>();
  return out.filter(o=>!seen.has(o.key)&&seen.add(o.key)).sort((a,b)=>(Date.parse(b.at??"")||0)-(Date.parse(a.at??"")||0));
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[rx.data,img.data,myBlood,lang,...labReads.map(r=>r.data)]);
 const phase:Record<Kind,ReadPhase>={rx:shownPhase(rx),lab:labPhase,img:shownPhase(img),blood:shownPhase(bloodReqs)};
 const sent=orders.filter(o=>o.kind==="rx"&&o.status==="AUTHORIZED").map(o=>o.id),pharmacy=useDispenses(sent.slice(0,DISPENSE_READS),again),dispenses=pharmacy??{};
 /** Where an order stands: a sent prescription goes on with what the pharmacy did. */
 const step=(o:Order)=>progressOf(o.kind,o.kind==="rx"&&o.status==="AUTHORIZED"?dispenses[o.id]??o.status:o.status);
 const stepWord=(o:Order)=>{const p=step(o);return p.word?.[lang==="fr"?1:0]??(p.stopped?t.cancelled:STEP_WORDS[o.kind][lang][Math.max(0,p.reached)]);};
 const ready=(k:Kind)=>phase[k]==="ready";
 const open=(k:Kind)=>orders.filter(o=>o.kind===k&&step(o).reached<3&&!step(o).stopped).length;
 const [tab,setTab]=useState<Tab>("all"),[query,setQuery]=useState("");
 const found=useOrderSearch(query);
 const who=usePatientIdentities([...orders,...found].map(o=>o.patientId));
 const name=(id:string)=>patientLabel(who[id]?{...who[id],age:null}:undefined,lang);
 const what=(o:Order)=>o.what??(o.kind==="rx"?t.rxWhat:o.kind==="lab"?t.labWhat:o.kind==="blood"?t.bloodWhat:t.imgWhat);
 const inTab=tab==="all"?orders:orders.filter(o=>o.kind===tab);
 const q=query.trim().toLocaleLowerCase();
 const local=inTab.filter(o=>!q||[name(o.patientId),what(o),t[o.kind],stepWord(o)].some(x=>x.toLocaleLowerCase().includes(q)));
 // A row found by the server and already in the list keeps the list's own row (it carries the version an action needs).
 const shown=!q?local:[...new Map([...found.filter(o=>tab==="all"||o.kind===tab),...local].map(o=>[o.key,o])).values()]
  .sort((a,b)=>(Date.parse(b.at??"")||0)-(Date.parse(a.at??"")||0));
 const kinds:Kind[]=tab==="all"?[...KINDS]:[tab];
 const failed=kinds.filter(k=>phase[k]==="failed"||phase[k]==="login"),denied=kinds.filter(k=>phase[k]==="denied"),off=kinds.filter(k=>phase[k]==="off");
 // Laboratory orders come one list per state; one full list is enough to say it.
 const full=new Set<Kind>(fullLists({medication:rx.data?.length??null,labResults:Math.max(0,...labReads.map(r=>r.data?.length??0)),imagingRequests:img.data?.length??null,blood:bloodReqs.data?.length??null}).map(k=>k==="medication"?"rx":k==="labResults"?"lab":k==="blood"?"blood":"img"));
 const cut=kinds.filter(k=>full.has(k));
 const reading=kinds.length>0&&kinds.every(k=>phase[k]==="reading");
 const anyReady=kinds.some(ready);
 const tile=(k:Kind)=>ready(k)?open(k):<span className={drawn.notYet}>{t.noCount}</span>;
 const newOrder:OrderKind|null=sidebar.includes(screenPath("M08-S03"))?"rx":sidebar.includes(screenPath("M11-S02"))?"lab":null;
 const progress=[...new Set(orders.map(stepWord))].map(w=>({key:w,label:w,value:orders.filter(o=>stepWord(o)===w).length}));
 // The four extra buttons: under More in the page head, or as buttons beside it when the hospital sets it (doctorDesk.orderButtons).
 // A step of a module the hospital switched off is not offered.
 const extras:MoreItem[]=[...(medicines?[{key:"hold",icon:Ban,label:t.hold,onClick:()=>setForm("hold")}]:[]),...(blood?[{key:"tx",icon:Droplets,label:t.check,onClick:()=>setForm("tx")},
  {key:"req",icon:Droplets,label:t.transfuse,onClick:()=>setForm("req")},{key:"bank",icon:Send,label:t.toBank,href:screenPath("M15-S03")}]:[])];
 const inHead=desk.orderButtons==="PAGE_HEAD",units:MoreItem={key:"units",icon:Droplet,label:t.unitsTitle,onClick:()=>setForm("units")};
 // The panel follows the list: after a change it shows the row as it was read again.
 const opened=chosen?[...orders,...found].find(o=>o.key===chosen)??null:null;
 return <Dw2Page data-drawn-orders="">
  <DrawnHead icon={ClipboardList} title={t.title} line={t.line} id="orders-title"
   actions={<>{newOrder&&<button type="button" className={"button-primary "+drawn.headAction} aria-haspopup="dialog" onClick={()=>setOrdering({kind:newOrder})}><Plus aria-hidden="true"/>{t.newOrder}</button>}
    {inHead&&extras.map(({key,icon:I=ChevronRight,label,onClick,href})=>href?<Link key={key} className={"button-secondary "+drawn.headMinor} href={href} prefetch={false}><I aria-hidden="true"/>{label}</Link>
     :<button key={key} type="button" className={"button-secondary "+drawn.headMinor} onClick={onClick}><I aria-hidden="true"/>{label}</button>)}
    <PrintRowsButton lang={lang} className={"button-secondary "+drawn.headMinor} disabled={!anyReady||!shown.length} make={()=>({title:t.title,filters:[tab==="all"?t.all:t[tab],searchedFor(query,lang)],
     warnings:[failed.length>0&&fill(t.failed,{which:failed.map(k=>t[k]).join(", ")}),off.length>0&&fill(t.off,{which:off.map(k=>t[k]).join(", ")}),denied.length>0&&fill(t.denied,{which:denied.map(k=>t[k]).join(", ")}),cut.length>0&&fill(t.listFull,{which:cut.map(k=>t[k]).join(", ")})],
     cols:[t.patient,t.order,lang==="fr"?"Type":"Kind",t.ordered,t.progress],rows:shown.map(o=>[{text:name(o.patientId),strong:true},what(o),t[o.kind],o.at?showTime(o.at):null,step(o).stopped?{text:stepWord(o),tone:"urgent" as const}:stepWord(o)])})}/>
    <PageMore items={[...(inHead?[]:extras),...(blood?[units]:[])]} screens={ORDER_SCREENS} lang={lang}/></>}/>
  {toast}
  {desk.unread&&<NotConnected>{deskUnreadWords(lang)}</NotConnected>}
  {form==="units"&&<Drawer title={t.unitsTitle} width={860} lang={lang} onClose={()=>setForm(null)}><BloodUnits lang={lang}/></Drawer>}
  {opened&&!form&&<OrderPanel key={opened.key} lang={lang} order={{...opened,dispense:dispenses[opened.id]??null}} what={what(opened)} who={who[opened.patientId]} mine={!!me&&opened.by?.toLowerCase()===me} desk={desk}
   onClose={()=>setChosen(null)} onChanged={m=>{setChosen(null);say(m);setAgain(n=>n+1);}} onOrderBlood={()=>{setBloodFor(opened.patientId);setChosen(null);setForm("req");}}
   onAgain={()=>{if(opened.kind==="blood")return;setOrdering({kind:opened.kind,patient:opened.patientId,orderId:opened.id});setChosen(null);}} onPrint={()=>{setPrinting({patient:opened.patientId,orderId:opened.id});setChosen(null);}}/>}
  {printing&&<PrescriptionPrint lang={lang} patient={printing.patient} orderId={printing.orderId} onClose={()=>setPrinting(null)}/>}
  {ordering&&<OrderForPatient lang={lang} kind={ordering.kind} patient={ordering.patient} orderId={ordering.orderId} onClose={()=>setOrdering(null)} onSent={m=>{say(m);setAgain(n=>n+1);}}/>}
  {form==="hold"&&<HoldMedicineDrawer lang={lang} onClose={()=>{setForm(null);setAgain(n=>n+1);}}/>}
  {form==="tx"&&<TransfusionCheckDrawer lang={lang} onClose={()=>setForm(null)}/>}
  {form==="req"&&<TransfusionRequestDrawer lang={lang} onClose={()=>{setForm(null);setBloodFor("");}} onSent={()=>setBloodAgain(n=>n+1)}
   patients={(bloodFor?[bloodFor]:[...new Set(orders.map(o=>o.patientId))]).map(id=>({id,label:name(id)}))}/>}
  <DrawnStrip label={t.strip} tiles={[
   {key:"rx",icon:Pill,label:t.rxOpen,value:tile("rx")},
   {key:"lab",icon:FlaskConical,label:t.labOpen,value:tile("lab")},
   {key:"img",icon:Radiation,label:t.imgOpen,value:tile("img")},
   {key:"blood",icon:Droplet,label:t.bloodOpen,value:tile("blood")},
  ]}/>
  <ReturnedCard lang={lang} reads={returned} onBloodSent={()=>setBloodAgain(n=>n+1)}/>
  <DrawnTabs idPrefix="ord" label={t.tabs} active={tab} onChange={setTab} tabs={[
   {key:"all",label:t.all,icon:ListTree,count:KINDS.some(ready)?orders.length:undefined},
   {key:"rx",label:t.rx,icon:Pill,count:ready("rx")?orders.filter(o=>o.kind==="rx").length:undefined},
   {key:"lab",label:t.lab,icon:FlaskConical,count:ready("lab")?orders.filter(o=>o.kind==="lab").length:undefined},
   {key:"img",label:t.img,icon:Radiation,count:ready("img")?orders.filter(o=>o.kind==="img").length:undefined},
   {key:"blood",label:t.blood,icon:Droplet,count:ready("blood")?orders.filter(o=>o.kind==="blood").length:undefined},
  ]}/>
  <div id={"ord-panel-"+tab} role="tabpanel" aria-labelledby={"ord-tab-"+tab}>
   <DrawnCard icon={ClipboardList} title={t.list} titleId="ord-list-h">
     <div aria-live="polite">
      {reading&&<StateMessage kind="loading" message={t.reading}/>}
      {failed.length>0&&<StateMessage kind="unavailable" lang={lang} onRetry={()=>setAgain(n=>n+1)} message={fill(t.failed,{which:failed.map(k=>t[k]).join(", ")})}/>}
      {/* A service that is off or silent is not a missing right. */off.length>0&&<StateMessage kind="unavailable" lang={lang} onRetry={()=>setAgain(n=>n+1)} message={fill(t.off,{which:off.map(k=>t[k]).join(", ")})}/>}
      {cut.length>0&&<StateMessage kind="unavailable" message={fill(t.listFull,{which:cut.map(k=>t[k]).join(", ")})}/>}
      {denied.length>0&&<StateMessage kind="unavailable" message={fill(t.denied,{which:denied.map(k=>t[k]).join(", ")})}/>}
     </div>
     {anyReady&&(!inTab.length?<p className={drawnMore.none}>{t.none}</p>:<>
      <DrawnTools query={query} onQuery={setQuery} searchLabel={t.search} showing={fill(t.showing,{a:shown.length?1:0,b:shown.length,n:Math.max(inTab.length,shown.length)})}/>
      <div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
       <caption className="visually-hidden">{t.list}</caption>
       <thead><tr><th scope="col"><ThIcon icon={User}/>{t.patient}</th><th scope="col"><ThIcon icon={ClipboardList}/>{t.order}</th><th scope="col"><ThIcon icon={Clock}/>{t.ordered}</th>
        <th scope="col"><ThIcon icon={ListTree}/>{t.progress}</th><th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
       <tbody>{shown.map(o=>{const w=who[o.patientId],p=step(o),K=KIND_ICON[o.kind],hasResult=p.reached===3&&(o.kind==="lab"||o.kind==="img"),word=hasResult?t.result:t.open;return <tr key={o.key}>
        <td data-primary="" data-label={t.patient}><span className={drawnMore.who}><span>{name(o.patientId)}</span>{w&&!w.loading&&<small>{rowFacts({administrativeSex:w.sex??null,ageYears:w.age,ageMonths:w.ageMonths,ageEstimated:w.ageEstimated},lang)}</small>}</span></td>
        <td data-label={t.order}><span className={drawnMore.who}><span><K aria-hidden="true" width={18} height={18}/> {what(o)}</span><small>{t[o.kind]}</small></span></td>
        <td data-time="" data-label={t.ordered}>{o.at?showTime(o.at):"—"}</td>
        <td data-label={t.progress}>{p.stopped?<StatePill tone="urg">{stepWord(o)}</StatePill>:<Steps steps={STEP_WORDS[o.kind][lang].map((label,i)=>({icon:STEP_ICONS[o.kind][i],label}))} reached={p.reached} word={stepWord(o)}/>}</td>
        <td data-action=""><button type="button" className={"button-primary "+drawn.rowAction} onClick={()=>setChosen(o.key)}
         aria-label={word+": "+what(o)+", "+name(o.patientId)}><Eye aria-hidden="true"/>{word}</button></td>
       </tr>;})}</tbody>
      </table></div>
     </>)}
     {kinds.includes("rx")&&pharmacy!==null&&sent.some(id=>!(id in dispenses))&&<p className={drawnMore.none}>{fill(t.pharmacyPart,{a:sent.filter(id=>id in dispenses).length,n:sent.length})}</p>}
   </DrawnCard>
  </div>
  {orders.length>0&&<DrawnCharts label={t.charts}>
   <DrawnChart icon={BarChart3} title={t.byKind} data-chart="kind"><CountRows label={t.byKind} rows={KINDS.filter(ready).map(k=>({key:k,label:t[k],value:orders.filter(o=>o.kind===k).length}))}/></DrawnChart>
   <DrawnChart icon={PieChart} title={t.howFar} data-chart="progress"><CountRows label={t.howFar} rows={progress}/></DrawnChart>
  </DrawnCharts>}
 </Dw2Page>;
}
/** The hospital's blood units (blood-bank units read), opened from More. The module gate stays with the blood bank: when it is off or the role
 *  may not read them, the read refuses and this says so. */
function BloodUnits({lang}:{lang:Lang}){
 const t=TEXT[lang];
 const [state,setState]=useState<{phase:"reading"|"ready"|"failed";rows:BloodUnit[]}>({phase:"reading",rows:[]});
 useEffect(()=>{let live=true;void bloodApi<BloodUnit[]>("GET","units",{query:{limit:200}}).then(r=>{if(!live)return;
  setState(r.ok&&Array.isArray(r.data)?{phase:"ready",rows:r.data}:{phase:"failed",rows:[]});});return()=>{live=false;};},[]);
 return <>
  <p>{t.bloodLine}</p>
  <div className={drawnMore.none}>
   <Link className="button-secondary" href={screenPath("M15-S03")} prefetch={false}><Droplet aria-hidden="true"/>{lang==="fr"?"Réservation du sang":"Blood reservation"}</Link>{" "}
   <Link className="button-secondary" href={screenPath("M15-S05")} prefetch={false}><Droplet aria-hidden="true"/>{lang==="fr"?"Délivrance du sang":"Blood issue"}</Link>{" "}
   <Link className="button-secondary" href={screenPath("M15-S06")} prefetch={false}><Droplet aria-hidden="true"/>{lang==="fr"?"Suivi de transfusion":"Transfusion follow-up"}</Link>{" "}
   <PrintRowsButton lang={lang} disabled={state.phase!=="ready"||!state.rows.length} make={()=>({title:t.unitsTitle,warnings:[state.rows.length>=200&&t.unitsCut],cols:[t.unit,t.group,t.stateCol,t.expires],
    rows:state.rows.map(u=>[{text:u.unitRef||u.unitId.slice(0,8),strong:true,note:u.productCode},u.groupCode,stateLabel(u.state,lang),u.expiresAt?showTime(u.expiresAt):null])})}/>
  </div>
  {state.phase==="reading"&&<StateMessage kind="loading" message={t.reading}/>}
  {state.phase==="failed"&&<StateMessage kind="unavailable" message={t.bloodFailed}/>}
  {state.rows.length>=200&&<p>{t.unitsCut}</p>}
  {state.phase==="ready"&&(state.rows.length===0?<p className={drawnMore.none}>{t.bloodNone}</p>:
   <div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
    <caption className="visually-hidden">{t.unitsTitle}</caption>
    <thead><tr><th scope="col"><ThIcon icon={Droplet}/>{t.unit}</th><th scope="col"><ThIcon icon={ListTree}/>{t.group}</th>
     <th scope="col"><ThIcon icon={Clock}/>{t.stateCol}</th><th scope="col"><ThIcon icon={Clock}/>{t.expires}</th>
     <th scope="col"><ThIcon icon={MousePointerClick}/>{t.actionCol}</th></tr></thead>
    <tbody>{state.rows.map(u=><tr key={u.unitId}>
     <td data-primary="" data-label={t.unit}>{u.unitRef||u.unitId.slice(0,8)}<small>{u.productCode}</small></td>
     <td data-label={t.group}>{u.groupCode}</td>
     <td data-label={t.stateCol}>{stateLabel(u.state,lang)}</td>
     <td data-time="" data-label={t.expires}>{u.expiresAt?showTime(u.expiresAt):"—"}</td>
     <td data-action=""><Link className={"button-primary "+drawn.rowAction} href={screenPath("M15-S03")} prefetch={false}><Droplet aria-hidden="true"/>{t.open}</Link></td>
    </tr>)}</tbody>
   </table></div>)}
 </>;
}
export default OrdersPage;
