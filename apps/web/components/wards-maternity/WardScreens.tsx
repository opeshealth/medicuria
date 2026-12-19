"use client";
/**
 * Ward pages of 14-wards-maternity.html that no M04 screen covers: Ward handover, Tests, imaging and blood, Registers and reports.
 * Their drawn head, buttons, columns and cards stay in place; no service lists handovers, ward orders or ward registers yet, so each shows one
 * honest "Not available yet" line and its buttons cannot be pressed (SpecPage). Contract sketches: docs/drawings/contracts-needed/14-wards-maternity.yaml.
 */
import {Check,ClipboardList,FileText,FlaskConical,Printer,Plus} from "lucide-react";
import {useEffect,useState} from "react";
import {Card,Empty,Table} from "../drawn-work/DrawnWork";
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
 return <div lang={l} data-ward-view={view}><WardShell><SpecPage spec={SPECS[view]} lang={l} variant="stock" notBuilt={l==="fr"?"Non connecté : aucun service pour cette étape.":"Not connected: no service exists for this step yet."} extra={<>{view==="handover"&&<><p className="cx-row"><WardFormButton k="handover" l={l}/></p><HandoverDetail l={l}/></>}
  {view==="orders"&&<p className="cx-row"><WardFormButton k="order" l={l}/><WardFormButton k="send" l={l}/><WardFormButton k="attach" l={l}/></p>}
  {view==="stock"&&<p className="cx-row"><WardFormButton k="stock" l={l}/></p>}
  {view==="registers"&&<p className="cx-row"><PrintListButton l={l} title={["Inpatients","Patients hospitalisés"]} cols={[["Bed","Lit"],["Patient","Patient"],["Alerts","Alertes"],["State","État"]]}/></p>}</>}/></WardShell></div>;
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
