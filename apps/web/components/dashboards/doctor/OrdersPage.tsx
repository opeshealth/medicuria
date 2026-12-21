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
 * These are the lists the server lets this role read; a list of only the orders this doctor placed has no read yet. The Blood tab shows the
 * doctor's own requests (with the reason of a refusal), then the units held.
 * What another department sent back (pharmacist question, returned or declined order, refused blood) is in ReturnedWork, above the list.
 */
import {useEffect,useMemo,useState} from "react";
import {api as bloodApi,type Unit as BloodUnit} from "../../../lib/blood-bank/client";
import Link from "next/link";
import {BarChart3,ClipboardList,Ban,Droplets,Send,Clock,Droplet,FlaskConical,ListTree,MousePointerClick,PieChart,Pill,Plus,ScanLine,User} from "lucide-react";
import {SOURCES,imagingState,type MedicationOrder,type Result} from "../../../lib/dashboards/doctor.mjs";
import {LAB_ORDER_STATUSES} from "../../../lib/dashboards/diagnostics.mjs";
import {rowFacts} from "../../../lib/consultation/queue-row-words.mjs";
import {stateLabel} from "../../../lib/clinical/server-message";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {useSidebarRoutes} from "../../app-shell/ShellControls";
import {patientLabel,usePatientIdentities} from "../../shared-pickers/pickers";
import {PatientTaskLink} from "../../encounters/PatientTaskLink";
import {StateMessage} from "../kit";
import {DrawnCard,DrawnHead,DrawnStrip,DrawnTabs,DrawnTools,ThIcon,drawn} from "./DrawnPage";
import {Dw2Page} from "./Dw2Page";
import {HoldMedicineDrawer,TransfusionCheckDrawer} from "./drawn/DoctorOrderForms";
import {TransfusionRequestDrawer,type BloodRequest} from "./drawn/TransfusionRequestForm";
import {ReturnedCard,productWords,useReturnedWork} from "./ReturnedWork";
import {useCurrentStaff} from "../../app-shell/CurrentStaff";
import {CountRows,DrawnChart,DrawnCharts,OtherScreens,drawnMore,useJsonRead,type ReadPhase} from "./DrawnMore";
import {orderSearchUrl,parseOrderSearch} from "../../../lib/dashboards/order-search";

type Lang="en"|"fr";
type Kind="rx"|"lab"|"img";
type Tab="all"|Kind|"blood";
type Order={key:string;kind:Kind;id:string;patientId:string;what:string|null;status:string;at:string|null};
const TEXT={
 en:{title:"Orders & prescriptions",line:"Every order, and how far it has got.",newOrder:"New order",strip:"Orders still open",
  rxOpen:"Prescriptions still open",labOpen:"Laboratory still open",imgOpen:"Imaging still open",bloodOpen:"Blood still open",noCount:"No count yet",
  tabs:"Order lists",all:"All",rx:"Prescriptions",lab:"Laboratory",img:"Imaging",blood:"Blood",list:"Orders",patient:"Patient",order:"Order",ordered:"Ordered",
  progress:"Progress",action:"Action",open:"Open",search:"Search this list",showing:"Showing {a}–{b} of {n}",none:"No order is open.",reading:"Reading orders…",
  failed:"Some orders could not be read. This does not mean there are none: {which}.",denied:"Your role cannot read: {which}.",
  rxWhat:"Medicine",labWhat:"Laboratory order",imgWhat:"Imaging request",
  other:"Other orders & prescriptions screens",charts:"Order charts",byKind:"Orders by kind",howFar:"How far they have got",
  bloodLine:"Blood units held by this hospital. The blood bank screens stay gated until the hospital switches that module on.",bloodGo:"Open blood bank",reqTitle:"Your blood requests",reqProduct:"Product",reqNone:"You have no blood request.",reqWhy:"Reason",reqFailed:"Your blood requests could not be read. This does not mean there are none.",unitsTitle:"Blood units",unit:"Unit",group:"Group",stateCol:"State",expires:"Expires",actionCol:"Action",bloodNone:"No blood unit is listed.",bloodFailed:"The blood units could not be read. This does not mean there are none."},
 fr:{title:"Ordonnances et prescriptions",line:"Chaque demande, et où elle en est.",newOrder:"Nouvelle demande",strip:"Demandes encore ouvertes",
  rxOpen:"Prescriptions encore ouvertes",labOpen:"Laboratoire encore ouvert",imgOpen:"Imagerie encore ouverte",bloodOpen:"Sang encore ouvert",noCount:"Pas encore de chiffre",
  tabs:"Listes de demandes",all:"Toutes",rx:"Prescriptions",lab:"Laboratoire",img:"Imagerie",blood:"Sang",list:"Demandes",patient:"Patient",order:"Demande",ordered:"Demandée",
  progress:"Avancement",action:"Action",open:"Ouvrir",search:"Rechercher dans cette liste",showing:"Affichage de {a} à {b} sur {n}",none:"Aucune demande n’est ouverte.",reading:"Lecture des demandes…",
  failed:"Certaines demandes n’ont pas pu être lues. Cela ne signifie pas qu’il n’y en a aucune : {which}.",denied:"Votre rôle ne peut pas lire : {which}.",
  rxWhat:"Médicament",labWhat:"Demande de laboratoire",imgWhat:"Demande d’imagerie",
  other:"Autres écrans des ordonnances et prescriptions",charts:"Graphiques des demandes",byKind:"Demandes par type",howFar:"Où elles en sont",
  bloodLine:"Unités de sang détenues par cet hôpital. Les écrans de la banque de sang restent désactivés tant que l’hôpital n’active pas ce module.",bloodGo:"Ouvrir la banque de sang",reqTitle:"Vos demandes de sang",reqProduct:"Produit",reqNone:"Vous n’avez aucune demande de sang.",reqWhy:"Motif",reqFailed:"Vos demandes de sang n’ont pas pu être lues. Cela ne signifie pas qu’il n’y en a aucune.",unitsTitle:"Unités de sang",unit:"Unité",group:"Groupe",stateCol:"État",expires:"Expiration",actionCol:"Action",bloodNone:"Aucune unité de sang n’est répertoriée.",bloodFailed:"Les unités de sang n’ont pas pu être lues. Cela ne signifie pas qu’il n’y en a aucune."},
} as const;
/** The menu item's other pages, in the drawn order; each shows only when the signed-in menu can open it. */
export const ORDER_SCREENS=Object.freeze(["M08-S01","M08-S04","M08-S02","M08-S05","M08-S06","M08-S07","M11-S02","M11-S01","M12-S02","M15-S03","M15-S05","M15-S06","M08-S03","M09-S01","M15-S04"]);
const MEDICATION=SOURCES.find(s=>s.id==="medication")!,LAB=SOURCES.find(s=>s.id==="labResults")!;
const parseMedication=(b:unknown)=>MEDICATION.parse(b) as MedicationOrder[]|null;
const parseLab=(b:unknown)=>LAB.parse(b) as Result[]|null;
const LAB_URLS=[...LAB_ORDER_STATUSES,"VERIFIED"].map(s=>"/api/lab/proxy/orders/status/"+s);
const IMAGING_URL="/api/imaging/proxy/worklists/requests";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The imaging request worklist: requests not cancelled and not yet verified. */
export function parseImagingRequests(body:unknown):Order[]|null{
 const items=body&&typeof body==="object"&&Array.isArray((body as {items?:unknown}).items)?(body as {items:unknown[]}).items:null;
 if(!items)return null;
 return items.flatMap(raw=>{
  const r=raw as Record<string,unknown>;
  if(!r||typeof r!=="object"||typeof r.requestId!=="string"||typeof r.patientId!=="string"||!UUID.test(r.requestId)||!UUID.test(r.patientId))return [];
  if(r.cancelledAt||r.lifecycleState==="VERIFIED")return [];
  const text=(v:unknown)=>typeof v==="string"&&v.trim()?v.trim():null;
  return [{key:"img"+r.requestId,kind:"img" as const,id:r.requestId.toLowerCase(),patientId:r.patientId.toLowerCase(),what:text(r.procedureDisplay)??text(r.modalityCode),status:imagingState(r),at:text(r.requestedAt)??text(r.createdAt)}];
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
const SCREEN:Record<Kind,string>={rx:"M08-S05",lab:"M11-S01",img:"M12-S01"};
/** The search box also asks the server's order search (clinical-core /orders/search through the beds proxy) for the doctor's patients' orders whose
 *  test, medicine or procedure matches; a failed or refused search leaves the list's own filtering as it was. */
function useOrderSearch(query:string):Order[]{
 const [found,setFound]=useState<Order[]>([]);
 useEffect(()=>{
  const url=orderSearchUrl(query);
  if(!url){setFound([]);return;}
  const ctl=new AbortController();
  const timer=setTimeout(()=>{void fetch(url,{headers:{Accept:"application/json"},credentials:"same-origin",signal:ctl.signal})
   .then(r=>r.ok?r.json():null).then(b=>setFound(parseOrderSearch(b)??[])).catch(()=>{if(!ctl.signal.aborted)setFound([]);});},300);
  return()=>{clearTimeout(timer);ctl.abort();};
 },[query]);
 return found;
}

export function OrdersPage({lang:asked}:{lang?:Lang}){
 useFacilityProfile();
 const [shell]=useShellLanguage();
 const lang:Lang=asked??(shell==="fr"?"fr":"en"),t=TEXT[lang];
 const [form,setForm]=useState<"hold"|"tx"|"req"|null>(null);
 const sidebar=useSidebarRoutes();
 const rx=useJsonRead<MedicationOrder[]>(MEDICATION.url(new Date(0)),parseMedication);
 const l0=useJsonRead<Result[]>(LAB_URLS[0],parseLab),l1=useJsonRead<Result[]>(LAB_URLS[1],parseLab),l2=useJsonRead<Result[]>(LAB_URLS[2],parseLab),
  l3=useJsonRead<Result[]>(LAB_URLS[3],parseLab),l4=useJsonRead<Result[]>(LAB_URLS[4],parseLab),l5=useJsonRead<Result[]>(LAB_URLS[5],parseLab),l6=useJsonRead<Result[]>(LAB_URLS[6],parseLab);
 const img=useJsonRead<Order[]>(IMAGING_URL,parseImagingRequests);
 // Blood requests this doctor sent (operations-core M15 V600): open ones are those the blood bank has not yet acknowledged.
 const [bloodAgain,setBloodAgain]=useState(0);
 const bloodReqs=useJsonRead<MyBlood[]>("/api/blood-bank/proxy/requests?limit=200",parseBloodRequests,bloodAgain);
 const me=useCurrentStaff()?.toLowerCase()??null;
 const myBlood=(bloodReqs.data??[]).filter(b=>!!me&&b.requestedBy?.toLowerCase()===me);
 // What other departments sent back to this doctor (pharmacy, laboratory, imaging, blood bank).
 const returned=useReturnedWork(rx.data);
 const labReads=[l0,l1,l2,l3,l4,l5,l6];
 // One failed, refused or signed-out status read makes the laboratory part incomplete: it is said, and no laboratory count is shown, even
 // when other status reads answered (their rows still show). A list is only "ready" when every status that is switched on answered.
 const labPhases=labReads.map(r=>r.phase);
 const labPhase:ReadPhase=labPhases.includes("failed")?"failed":labPhases.includes("login")?"login":labPhases.includes("denied")?"denied":labPhases.includes("reading")?"reading":labPhases.includes("ready")?"ready":"off";
 const labData=labReads.flatMap(r=>r.data??[]);
 const orders=useMemo<Order[]>(()=>{
  const out:Order[]=[
   ...(rx.data??[]).map(o=>({key:"rx"+o.id,kind:"rx" as const,id:o.id,patientId:o.patientId,what:o.medication,status:o.status,at:o.at})),
   ...labData.map(o=>({key:"lab"+o.id,kind:"lab" as const,id:o.id,patientId:o.patientId,what:null,status:o.status??"",at:o.at})),
   ...(img.data??[]),
  ];
  const seen=new Set<string>();
  return out.filter(o=>!seen.has(o.key)&&seen.add(o.key)).sort((a,b)=>(Date.parse(b.at??"")||0)-(Date.parse(a.at??"")||0));
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[rx.data,img.data,...labReads.map(r=>r.data)]);
 const phase:Record<Kind,ReadPhase>={rx:rx.phase,lab:labPhase,img:img.phase};
 const ready=(k:Kind)=>phase[k]==="ready";
 const open=(k:Kind)=>orders.filter(o=>o.kind===k&&!(k==="lab"&&o.status==="VERIFIED")).length;
 const [tab,setTab]=useState<Tab>("all"),[query,setQuery]=useState("");
 const found=useOrderSearch(query);
 const who=usePatientIdentities([...[...orders,...found].map(o=>o.patientId),...myBlood.map(b=>b.patientRef.toLowerCase())]);
 const name=(id:string)=>patientLabel(who[id]?{...who[id],age:null}:undefined,lang);
 const what=(o:Order)=>o.what??(o.kind==="rx"?t.rxWhat:o.kind==="lab"?t.labWhat:t.imgWhat);
 const inTab=tab==="all"?orders:tab==="blood"?[]:orders.filter(o=>o.kind===tab);
 const q=query.trim().toLocaleLowerCase();
 const local=inTab.filter(o=>!q||[name(o.patientId),what(o),t[o.kind],stateLabel(o.status,lang)].some(x=>x.toLocaleLowerCase().includes(q)));
 const shown=!q||tab==="blood"?local:[...new Map([...local,...found.filter(o=>tab==="all"||o.kind===tab)].map(o=>[o.key,o])).values()]
  .sort((a,b)=>(Date.parse(b.at??"")||0)-(Date.parse(a.at??"")||0));
 const kinds:Kind[]=tab==="all"?["rx","lab","img"]:tab==="blood"?[]:[tab];
 const failed=kinds.filter(k=>phase[k]==="failed"||phase[k]==="login"),denied=kinds.filter(k=>phase[k]==="denied"||phase[k]==="off");
 const reading=kinds.length>0&&kinds.every(k=>phase[k]==="reading");
 const anyReady=kinds.some(ready);
 const tile=(k:Kind)=>ready(k)?open(k):<span className={drawn.notYet}>{t.noCount}</span>;
 const newOrder=sidebar.includes(screenPath("M08-S03"))?screenPath("M08-S03"):sidebar.includes(screenPath("M11-S02"))?screenPath("M11-S02"):null;
 const progress=[...new Set(orders.map(o=>o.status).filter(Boolean))].map(s=>({key:s,label:stateLabel(s,lang),value:orders.filter(o=>o.status===s).length}));
 return <Dw2Page data-drawn-orders="">
  <DrawnHead icon={ClipboardList} title={t.title} line={t.line} id="orders-title"
   actions={<>{newOrder&&<Link className={"button-primary "+drawn.headAction} href={newOrder} prefetch={false}><Plus aria-hidden="true"/>{t.newOrder}</Link>}
    <button type="button" className={"button-secondary "+drawn.headMinor} onClick={()=>setForm("hold")}><Ban aria-hidden="true"/>{lang==="fr"?"Suspendre ou annuler un médicament":"Hold or cancel a medicine"}</button>
    <button type="button" className={"button-secondary "+drawn.headMinor} onClick={()=>setForm("tx")}><Droplets aria-hidden="true"/>{lang==="fr"?"Contrôle transfusionnel au lit":"Bedside transfusion check"}</button>
    <button type="button" className={"button-secondary "+drawn.headMinor} onClick={()=>setForm("req")}><Droplets aria-hidden="true"/>Transfusion</button>
    <Link className={"button-secondary "+drawn.headMinor} href={screenPath("M15-S03")} prefetch={false}><Send aria-hidden="true"/>{lang==="fr"?"Envoyer à la banque de sang":"Send to blood bank"}</Link></>}/>
  {form==="hold"&&<HoldMedicineDrawer lang={lang} onClose={()=>setForm(null)}/>}
  {form==="tx"&&<TransfusionCheckDrawer lang={lang} onClose={()=>setForm(null)}/>}
  {form==="req"&&<TransfusionRequestDrawer lang={lang} onClose={()=>setForm(null)} onSent={()=>setBloodAgain(n=>n+1)}
   patients={[...new Set(orders.map(o=>o.patientId))].map(id=>({id,label:name(id)}))}/>}
  <DrawnStrip label={t.strip} tiles={[
   {key:"rx",icon:Pill,label:t.rxOpen,value:tile("rx")},
   {key:"lab",icon:FlaskConical,label:t.labOpen,value:tile("lab")},
   {key:"img",icon:ScanLine,label:t.imgOpen,value:tile("img")},
   {key:"blood",icon:Droplet,label:t.bloodOpen,value:bloodReqs.phase==="ready"?myBlood.filter(b=>b.status==="REQUESTED").length:<span className={drawn.notYet}>{t.noCount}</span>},
  ]}/>
  <ReturnedCard lang={lang} reads={returned} onBloodSent={()=>setBloodAgain(n=>n+1)}/>
  <DrawnTabs idPrefix="ord" label={t.tabs} active={tab} onChange={setTab} tabs={[
   {key:"all",label:t.all,icon:ListTree,count:(["rx","lab","img"] as Kind[]).some(ready)?orders.length:undefined},
   {key:"rx",label:t.rx,icon:Pill,count:ready("rx")?orders.filter(o=>o.kind==="rx").length:undefined},
   {key:"lab",label:t.lab,icon:FlaskConical,count:ready("lab")?orders.filter(o=>o.kind==="lab").length:undefined},
   {key:"img",label:t.img,icon:ScanLine,count:ready("img")?orders.filter(o=>o.kind==="img").length:undefined},
   {key:"blood",label:t.blood,icon:Droplet},
  ]}/>
  <div id={"ord-panel-"+tab} role="tabpanel" aria-labelledby={"ord-tab-"+tab}>
   <DrawnCard icon={ClipboardList} title={t.list} titleId="ord-list-h">
    {tab==="blood"?<BloodTab lang={lang} phase={bloodReqs.phase} requests={myBlood} name={name}/>:<>
     <div aria-live="polite">
      {reading&&<StateMessage kind="loading" message={t.reading}/>}
      {failed.length>0&&<StateMessage kind="unavailable" message={fill(t.failed,{which:failed.map(k=>t[k]).join(", ")})}/>}
      {denied.length>0&&<StateMessage kind="unavailable" message={fill(t.denied,{which:denied.map(k=>t[k]).join(", ")})}/>}
     </div>
     {anyReady&&(!inTab.length?<p className={drawnMore.none}>{t.none}</p>:<>
      <DrawnTools query={query} onQuery={setQuery} searchLabel={t.search} showing={fill(t.showing,{a:shown.length?1:0,b:shown.length,n:Math.max(inTab.length,shown.length)})}/>
      <div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
       <caption className="visually-hidden">{t.list}</caption>
       <thead><tr><th scope="col"><ThIcon icon={User}/>{t.patient}</th><th scope="col"><ThIcon icon={ClipboardList}/>{t.order}</th><th scope="col"><ThIcon icon={Clock}/>{t.ordered}</th>
        <th scope="col"><ThIcon icon={ListTree}/>{t.progress}</th><th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
       <tbody>{shown.map(o=>{const w=who[o.patientId];return <tr key={o.key}>
        <td data-primary="" data-label={t.patient}><span className={drawnMore.who}><span>{name(o.patientId)}</span>{w&&!w.loading&&<small>{rowFacts({administrativeSex:w.sex??null,ageYears:w.age},lang)}</small>}</span></td>
        <td data-label={t.order}><span className={drawnMore.who}><span>{what(o)}</span><small>{t[o.kind]}</small></span></td>
        <td data-time="" data-label={t.ordered}>{o.at?showTime(o.at):"—"}</td>
        <td data-label={t.progress}>{stateLabel(o.status,lang)}</td>
        <td data-action=""><PatientTaskLink screen={SCREEN[o.kind]} patient={o.patientId} order={o.kind==="img"?undefined:o.id} className={"button-primary "+drawn.rowAction}
         aria-label={t.open+": "+what(o)+", "+name(o.patientId)}><ClipboardList aria-hidden="true"/>{t.open}</PatientTaskLink></td>
       </tr>;})}</tbody>
      </table></div>
     </>)}
    </>}
   </DrawnCard>
  </div>
  <OtherScreens label={t.other} ids={ORDER_SCREENS} lang={lang}/>
  {orders.length>0&&<DrawnCharts label={t.charts}>
   <DrawnChart icon={BarChart3} title={t.byKind} data-chart="kind"><CountRows label={t.byKind} rows={[...(["rx","lab","img"] as Kind[]).filter(ready).map(k=>({key:k as string,label:t[k],value:orders.filter(o=>o.kind===k).length})),...(bloodReqs.phase==="ready"?[{key:"blood",label:t.blood,value:myBlood.length}]:[])]}/></DrawnChart>
   <DrawnChart icon={PieChart} title={t.howFar} data-chart="progress"><CountRows label={t.howFar} rows={progress}/></DrawnChart>
  </DrawnCharts>}
 </Dw2Page>;
}
/** Blood tab: first the doctor's own requests and how far each has got, with the blood bank's reason when it refused; then, as drawn, the hospital's blood units (blood-bank units read) with links into the gated blood-bank screens
 *  (M15-S03/S05/S06). The module gate stays off here: when M15 is not switched on, the read refuses and the tab says so;
 *  the links still open the gated screens, which answer honestly. No gate is enabled or invented. */
function BloodTab({lang,phase,requests,name}:{lang:Lang;phase:ReadPhase;requests:MyBlood[];name:(id:string)=>string}){
 const t=TEXT[lang];
 const [state,setState]=useState<{phase:"reading"|"ready"|"failed";rows:BloodUnit[]}>({phase:"reading",rows:[]});
 useEffect(()=>{let live=true;void bloodApi<BloodUnit[]>("GET","units",{query:{limit:200}}).then(r=>{if(!live)return;
  setState(r.ok&&Array.isArray(r.data)?{phase:"ready",rows:r.data}:{phase:"failed",rows:[]});});return()=>{live=false;};},[]);
 return <>
  <h3>{t.reqTitle}</h3>
  {phase==="reading"?<StateMessage kind="loading" message={t.reading}/>:phase==="denied"?<StateMessage kind="unavailable" message={fill(t.denied,{which:t.reqTitle})}/>:phase!=="ready"?<StateMessage kind="unavailable" message={t.reqFailed}/>
   :requests.length===0?<p className={drawnMore.none}>{t.reqNone}</p>:<div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
    <caption className="visually-hidden">{t.reqTitle}</caption>
    <thead><tr><th scope="col"><ThIcon icon={User}/>{t.patient}</th><th scope="col"><ThIcon icon={Droplet}/>{t.reqProduct}</th><th scope="col"><ThIcon icon={Clock}/>{t.ordered}</th>
     <th scope="col"><ThIcon icon={ListTree}/>{t.progress}</th><th scope="col"><ThIcon icon={ClipboardList}/>{t.reqWhy}</th></tr></thead>
    <tbody>{requests.map(b=><tr key={b.requestId}>
     <td data-primary="" data-label={t.patient}>{name(b.patientRef.toLowerCase())}</td>
     <td data-label={t.reqProduct}>{productWords(b.product,lang)} × {b.units}</td>
     <td data-time="" data-label={t.ordered}>{b.createdAt?showTime(b.createdAt):"—"}</td>
     <td data-label={t.progress}><span className={drawn.pill} data-tone={b.status==="REFUSED"?"urgent":"info"}>{stateLabel(b.status,lang)}</span></td>
     <td data-label={t.reqWhy}>{b.refusalReason||"—"}</td>
    </tr>)}</tbody>
   </table></div>}
  <h3>{t.unitsTitle}</h3>
  <p>{t.bloodLine}</p>
  <div className={drawnMore.none}>
   <Link className="button-secondary" href={screenPath("M15-S03")} prefetch={false}><Droplet aria-hidden="true"/>{t.bloodGo} (M15-S03)</Link>{" "}
   <Link className="button-secondary" href={screenPath("M15-S05")} prefetch={false}><Droplet aria-hidden="true"/>{t.bloodGo} (M15-S05)</Link>{" "}
   <Link className="button-secondary" href={screenPath("M15-S06")} prefetch={false}><Droplet aria-hidden="true"/>{t.bloodGo} (M15-S06)</Link>
  </div>
  {state.phase==="reading"&&<StateMessage kind="loading" message={t.reading}/>}
  {state.phase==="failed"&&<StateMessage kind="unavailable" message={t.bloodFailed}/>}
  {state.phase==="ready"&&(state.rows.length===0?<p className={drawnMore.none}>{t.bloodNone}</p>:
   <div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
    <caption className="visually-hidden">{t.blood}</caption>
    <thead><tr><th scope="col"><ThIcon icon={Droplet}/>{t.unit}</th><th scope="col"><ThIcon icon={ListTree}/>{t.group}</th>
     <th scope="col"><ThIcon icon={Clock}/>{t.stateCol}</th><th scope="col"><ThIcon icon={Clock}/>{t.expires}</th>
     <th scope="col"><ThIcon icon={MousePointerClick}/>{t.actionCol}</th></tr></thead>
    <tbody>{state.rows.slice(0,50).map(u=><tr key={u.unitId}>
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
