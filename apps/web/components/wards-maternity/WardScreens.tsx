"use client";
/**
 * Ward pages of 14-wards-maternity.html that no M04 screen covers: Ward handover, Tests, imaging and blood, Registers and reports.
 * Their drawn head, buttons, columns and cards stay in place; no service lists handovers, ward orders or ward registers yet, so each shows one
 * honest "Not available yet" line and its buttons cannot be pressed (SpecPage). Contract sketches: docs/drawings/contracts-needed/14-wards-maternity.yaml.
 */
import {Check,ClipboardList,FileText,FlaskConical,Printer,Plus} from "lucide-react";
import {useEffect,useState} from "react";
import {Card,Empty,Head,Table} from "../drawn-work/DrawnWork";
import {bff} from "../../lib/clinical-bff";
import {parseOrderSearch} from "../../lib/dashboards/order-search";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {SpecPage,type PageSpec,type PageText} from "../drawn-work/DrawnWork";
import {w14} from "../drawn-work/words14";
import {WardShell} from "./WardShell";
import {MaternityDrawn} from "./MaternityDrawn";
import type {WardView} from "./ward-routes";
import {PrintListButton,WardFormButton} from "./WardDialogs";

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
  missing:"no service stores or lists ward handovers yet."},"aucun service n'enregistre ni ne liste encore les transmissions de service.","Risques, travail en attente et changements, écrits en fin de poste."),
 orders:make(FlaskConical,[Plus],{title:"Tests, imaging and blood",sub:"Ordered from the ward, with the result and its files.",actions:["New order"],lists:[{cols:["What","Where","State",""]}],
  missing:"the ward cannot list or place these orders yet (laboratory, imaging and blood bank screens hold them)."},"le service ne peut pas encore lister ni passer ces demandes (elles sont dans les écrans du laboratoire, de l'imagerie et de la banque de sang).","Demandées depuis le service, avec le résultat et ses fichiers."),
 registers:make(ClipboardList,[Printer],{title:"Registers and reports",sub:"Documents first, then figures.",actions:["Print list"],cards:["Documents","By ward","Bed states","Admission states"],
  missing:"no ward register or report service exists yet."},"aucun service de registre ou de rapport de service n'existe encore.","Documents d'abord, puis chiffres."),
};

export function WardViewScreen({view}:{view:"handover"|"orders"|"registers"|"newborn"|"stock"}){
 const [lang]=useShellLanguage();const l=lang==="fr"?"fr":"en";
 if(view==="newborn")return <MaternityDrawn view="newborn"/>;
 if(view==="orders")return <div lang={l} data-ward-view={view}><WardShell><WardOrders l={l}/></WardShell></div>;
 if(view==="registers")return <div lang={l} data-ward-view={view}><WardShell><WardRegisters l={l}/></WardShell></div>;
 return <div lang={l} data-ward-view={view}><WardShell><SpecPage spec={SPECS[view]} lang={l} variant="stock" notBuilt={l==="fr"?"Non connecté : aucun service pour cette étape.":"Not connected: no service exists for this step yet."} extra={<>{view==="handover"&&<><p className="cx-row"><WardFormButton k="handover" l={l}/></p><HandoverDetail l={l}/></>}
  {view==="stock"&&<p className="cx-row"><WardFormButton k="stock" l={l}/></p>}
</>}/></WardShell></div>;
}

type Ho={handoverId:string;patientId:string|null;status:string;situation:string|null;submittedAt:string|null};
/** Drawn handover record (Accept by another person, Print, Message, Patients on this ward). The unit's handovers are read from M10
 *  (nursing handovers, scope=unit; nursing_handover:read on the server). Accepting is done per handover on the nursing handover screen,
 *  so Accept and Print stay off here. */
function HandoverDetail({l}:{l:"en"|"fr"}){
 const w=(x:string)=>w14(l,x);
 const off=l==="fr"?"Accepter et imprimer se font sur l'écran des relèves infirmières.":"Accepting and printing are done on the nursing handover screen.";
 const [list,setList]=useState<Ho[]|"off"|null>(null);
 useEffect(()=>{
  let live=true;
  void (async()=>{try{
   const r=await fetch("/api/nursing/proxy/handovers?scope=unit&limit=20",{headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store",redirect:"error"});
   const j=r.status===200?await r.json().catch(()=>null):null;
   const rows=Array.isArray(j?.handovers)?j.handovers:Array.isArray(j?.data?.handovers)?j.data.handovers:null;
   if(live)setList(rows?rows.filter((h:Ho)=>typeof h?.handoverId==="string"):"off");
  }catch{if(live)setList("off");}})();
  return()=>{live=false;};
 },[]);
 const items=Array.isArray(list)?list:[];
 const who=usePatientIdentities(items.flatMap(h=>h.patientId?[h.patientId]:[]));
 const latest=items[0];
 const state=(st:string)=>st==="ACKNOWLEDGED"?(l==="fr"?"Acceptée":"Accepted"):st==="SUBMITTED"?(l==="fr"?"À accepter":"To accept"):st==="REJECTED"?(l==="fr"?"Refusée":"Refused"):st==="WITHDRAWN"?(l==="fr"?"Retirée":"Withdrawn"):st;
 const rows=items.map(h=>({key:h.handoverId,cells:["—",h.patientId?patientLabel(who[h.patientId],l):"—","—",state(h.status),""]}));
 const failed=l==="fr"?"Les relèves n'ont pas pu être lues pour votre rôle.":"Handovers could not be read for your role.";
 return <Card id="wh-detail" title={w("Handover detail")} actions={<div className="cx-row">
  <button type="button" className="button-primary b" disabled aria-disabled="true" title={off}><Check aria-hidden="true"/>{w("Accept")}</button>
  <button type="button" className="button-secondary b" disabled aria-disabled="true" title={off}><Printer aria-hidden="true"/>{w("Print")}</button></div>}>
  <p className="fnote">{w("Another person accepts.")}</p>
  <h3>{w("Message")}</h3>{list===null?<Empty>{l==="fr"?"Chargement…":"Loading…"}</Empty>:list==="off"?<Empty>{failed}</Empty>:latest?.situation?<p>{latest.situation}</p>:<Empty>{w("Nothing here.")}</Empty>}
  <Table caption={w("Patients on this ward")} cols={[w("Bed"),w("Patient"),w("Alerts"),w("State"),""]} rows={rows}/>
 </Card>;
}

const tw=(l:"en"|"fr",x:[string,string])=>l==="fr"?x[1]:x[0];
type WardPatient={patientId:string;bed:string};
/** The patients holding a bed on the wards the bed service lets this user read (M04 occupancy and board reads). */
async function wardPatients():Promise<WardPatient[]|null>{
 const occ=await bff<{wards?:{wardId:string;name:string}[]}>("beds","GET","occupancy");
 if(!occ.ok||!Array.isArray(occ.data?.wards))return null;
 const out:WardPatient[]=[];
 for(const w of occ.data.wards.slice(0,50)){
  const b=await bff<{beds?:{bed:string;patientId?:string|null}[]}>("beds","GET","board/"+w.wardId.toLowerCase());
  if(!b.ok||!Array.isArray(b.data?.beds))return null;
  for(const x of b.data.beds)if(x.patientId)out.push({patientId:x.patientId.toLowerCase(),bed:w.name+" · "+x.bed});
 }
 return out;
}

/** Drawn "Tests, imaging and blood": the orders of the ward's patients, composed from the existing reads: the clinical order search (laboratory
 *  M11 and imaging M12, limited by the server to the reader's care scope and the module switches) and the blood bank requests (M15). A part
 *  the server refuses is said; nothing is invented. New orders are placed with the drawn buttons (laboratory order form, Send, Attach). */
function WardOrders({l}:{l:"en"|"fr"}){
 type Row={key:string;what:string;where:string;state:string;patientId:string;bed:string;at:string};
 const [rows,setRows]=useState<Row[]|null>(null);const [notes,setNotes]=useState<string[]>([]);
 useEffect(()=>{let live=true;void (async()=>{
  const pts=await wardPatients();
  if(!pts){if(live){setRows([]);setNotes([tw(l,["The ward boards could not be read for your role.","Les tableaux des services n’ont pas pu être lus pour votre rôle."])]);}return;}
  const out:Row[]=[];const miss=new Set<string>();
  for(const p of pts.slice(0,60)){
   const r=await fetch("/api/beds/proxy/order-search?"+new URLSearchParams({patient:p.patientId,limit:"50"}).toString(),{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}}).catch(()=>null);
   const found=r&&r.status===200?parseOrderSearch(await r.json().catch(()=>null)):null;
   if(!found)miss.add(tw(l,["Laboratory and imaging orders could not be read for your role.","Les demandes de laboratoire et d’imagerie n’ont pas pu être lues pour votre rôle."]));
   for(const o of found??[])if(o.kind!=="rx")out.push({key:o.key,what:o.what??"—",where:tw(l,o.kind==="lab"?["Laboratory","Laboratoire"]:["Imaging","Imagerie"]),state:o.status,patientId:p.patientId,bed:p.bed,at:o.at??""});
   const b=await fetch("/api/blood-bank/proxy/requests?"+new URLSearchParams({patientRef:p.patientId,limit:"50"}).toString(),{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}}).catch(()=>null);
   const blood=b&&b.status===200?await b.json().catch(()=>null) as {requestId?:string;product?:string;units?:number;status?:string;createdAt?:string}[]|null:null;
   if(!Array.isArray(blood))miss.add(tw(l,["Blood requests could not be read for your role.","Les demandes de sang n’ont pas pu être lues pour votre rôle."]));
   for(const x of Array.isArray(blood)?blood:[])if(typeof x?.requestId==="string")out.push({key:"bl"+x.requestId,what:(x.units??"")+" × "+(x.product??"").replace(/_/g," ").toLowerCase(),where:tw(l,["Blood bank","Banque de sang"]),state:String(x.status??""),patientId:p.patientId,bed:p.bed,at:x.createdAt??""});
  }
  out.sort((a,b)=>b.at.localeCompare(a.at));
  if(live){setRows(out);setNotes([...miss]);}
 })();return()=>{live=false;};},[l]);
 const who=usePatientIdentities((rows??[]).map(r=>r.patientId));
 return <>
  <Head variant="stock" icon={FlaskConical} title={w14(l,"Tests, imaging and blood")} sub={w14(l,"Ordered from the ward, with the result and its files.")}/>
  <p className="cx-row"><WardFormButton k="order" l={l}/><WardFormButton k="send" l={l}/><WardFormButton k="attach" l={l}/></p>
  {notes.map(n=><p key={n} className="fnote" role="status">{n}</p>)}
  <section className="cx-card cx-list" aria-label={w14(l,"Tests, imaging and blood")}>
   <Table caption={w14(l,"Tests, imaging and blood")} cols={[w14(l,"What"),w14(l,"Where"),w14(l,"State"),tw(l,["Patient","Patient"])]}
    rows={(rows??[]).map(r=>({key:r.key,cells:[r.what,r.where,r.state,r.bed+" · "+patientLabel(who[r.patientId],l)]}))}/>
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
  <Head variant="stock" icon={ClipboardList} title={w14(l,"Registers and reports")} sub={w14(l,"Documents first, then figures.")}/>
  <div className="cx-grid2">
   <Card id="wr-docs" title={w14(l,"Documents")}><p className="cx-row"><PrintListButton l={l} source="inpatients" title={["Inpatients","Patients hospitalisés"]} cols={[["Bed","Lit"],["Patient","Patient"],["Alerts","Alertes"],["State","État"]]}/></p></Card>
   <Card id="wr-ward" title={w14(l,"By ward")}>{failed??<Table caption={w14(l,"By ward")} cols={[tw(l,["Ward","Service"]),tw(l,["Beds","Lits"]),tw(l,["Occupied","Occupés"])]} numeric={[1,2]}
    rows={d!.byWard.map(x=>({key:x.wardId,cells:[x.ward,String(x.beds),String(x.occupied)]}))}/>}</Card>
   <Card id="wr-beds" title={w14(l,"Bed states")}>{failed??<Table caption={w14(l,"Bed states")} cols={[tw(l,["State","État"]),tw(l,["Beds","Lits"])]} numeric={[1]}
    rows={[["free",["Free","Libres"]],["occupied",["Occupied","Occupés"]],["outOfService",["Out of service","Hors service"]]].map(([k,lab])=>({key:k as string,cells:[tw(l,lab as [string,string]),String(d!.bedStates[k as "free"])]}))}/>}</Card>
   <Card id="wr-adm" title={w14(l,"Admission states")}>{failed??<Table caption={w14(l,"Admission states")} cols={[tw(l,["State","État"]),tw(l,["Stays","Séjours"])]} numeric={[1]}
    rows={Object.entries(d!.admissionStates).map(([k,v])=>({key:k,cells:[tw(l,STAGE[k]??[k,k]),String(v)]}))}/>}</Card>
  </div>
 </>;
}
