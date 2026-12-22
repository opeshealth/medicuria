"use client";
/** What the drawn pharmacy pages read from the pharmacy service, in the drawing's words. No sample data: a value the service does not give is "—". */
import {useEffect,useState} from "react";
import {uuid} from "../../../lib/clinical-bff";
import {readTwice} from "../../../lib/read-again.mjs";
import {readAllPages} from "../../../lib/pharmacy/formulary-pages.mjs";
import {quantityInPacks,sellingUnitLabel} from "../../../lib/pharmacy/selling-unit.mjs";
import {facilityDay} from "../../../lib/facility-format";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import type {Lang,Row} from "./kit";
import {s} from "./kit";

/** Medicine names for product references: one read of the formulary (the same read as the pharmacy screens). Every status is read so a
 * reference to a superseded version still shows its name; product codes (the pick list) come from APPROVED entries only. */
export type MedicineDetailInfo={permittedUse:string;route:string;formulation:string;restrictions:string[]};
type MedicineRead={names:Record<string,string>;details:Record<string,MedicineDetailInfo>};
let medicineRead:Promise<MedicineRead|null>|null=null;
function readMedicines(){
 if(!medicineRead)medicineRead=(async()=>{try{
  type Page={items?:{id:string;status?:string;productCode?:string;productDisplayEn?:string;formulation?:string;route?:string;permittedUse?:string;restrictions?:string[]}[];total?:number};
  const {items,complete}=await readAllPages<NonNullable<Page["items"]>[number]>(async page=>{
   const r=await readTwice(()=>fetch("/api/content/proxy/formulary?size=100&page="+page,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},signal:AbortSignal.timeout(15000)}).catch(()=>new Response(null,{status:503})));
   return r.ok?await r.json() as Page:null;});
  // An incomplete list still names what it holds, and is read again the next time a page asks.
  if(!complete)medicineRead=null;
  if(!items.length&&!complete)return null;
  const detailOfEntry=(e:NonNullable<Page["items"]>[number]):MedicineDetailInfo=>({permittedUse:s(e.permittedUse),route:s(e.route),formulation:s(e.formulation),restrictions:Array.isArray(e.restrictions)?e.restrictions.map(String).filter(Boolean):[]});
   return {names:Object.fromEntries(items.flatMap(e=>{const n=(e.productDisplayEn??e.productCode??"")+(e.formulation?" · "+e.formulation:"");return [[s(e.id).toLowerCase(),n],...(e.productCode&&s(e.status)==="APPROVED"?[[e.productCode.toLowerCase(),n]]:[])];})),
    details:Object.fromEntries(items.flatMap(e=>[[s(e.id).toLowerCase(),detailOfEntry(e)],...(e.productCode&&s(e.status)==="APPROVED"?[[e.productCode.toLowerCase(),detailOfEntry(e)]]:[])]))};
 }catch{medicineRead=null;return null;}})();
 return medicineRead;
}
export type MedicineNames=((code:unknown)=>string)&{list:{code:string;name:string}[];detailOf:(code:unknown)=>MedicineDetailInfo|null;
 /** A typed quantity in packs of this medicine ("2 × box of 14 (28 in all)"); empty when the medicine carries no pack note. */
 packs:(code:unknown,quantity:unknown)=>string};
export function useMedicineNames(lang:Lang):MedicineNames{
 const [names,setNames]=useState<Record<string,string>|null>(null);
 const [details,setDetails]=useState<Record<string,MedicineDetailInfo>|null>(null);
 useEffect(()=>{let live=true;void readMedicines().then(r=>{if(live){setNames(r?.names??{});setDetails(r?.details??{});}});return()=>{live=false;};},[]);
 const name=(code:unknown)=>{const k=s(code);if(!k)return "—";const n=names?.[k.toLowerCase()];if(n){const i=n.indexOf(" · ");return i<0?n:n.slice(0,i)+" · "+sellingUnitLabel(n.slice(i+3),lang);}return uuid.test(k)?(names===null?(lang==="fr"?"Lecture du nom…":"Reading the name…"):lang==="fr"?"Nom du médicament indisponible":"Medicine name unavailable"):k;};
 return Object.assign(name,{list:Object.entries(names??{}).filter(([k])=>!uuid.test(k)).map(([code,n])=>({code,name:n.split(" · ")[0]})),detailOf:(code:unknown)=>details?.[s(code).toLowerCase()]??null,packs:(code:unknown,quantity:unknown)=>quantityInPacks(quantity,details?.[s(code).toLowerCase()]?.formulation,lang)});
}

/** Where a prescription stands, in the drawing's status words (r.st), from the pharmacy service's dispense state. */
export type Stage="To verify"|"To prepare"|"Awaiting second check"|"Ready to hand over"|"Handed over"|"Exception";
export function stageOf(r:Row):Stage{
 const st=s(r.latestDispenseStatus);
 if(Boolean(r.stopRequested)||st==="CONSUME_PENDING"||st==="DENIED")return "Exception";
 if(st==="RESERVED")return "To prepare";
 if(st==="PREPARED"||st==="RELEASE_REQUESTED")return "Awaiting second check";
 if(st==="AUTHORIZED")return "Ready to hand over";
 if(st==="HANDED_OVER"||st==="RECONCILED")return "Handed over";
 return "To verify";
}
export const STAGE_FR:Record<string,string>={"To verify":"À vérifier","To prepare":"À préparer","Awaiting second check":"En attente de second contrôle","Ready to hand over":"Prêt à remettre","Handed over":"Remis","Stop requested":"Arrêt demandé","Outcome unknown":"Résultat inconnu","Denied":"Refusé","Exception":"Exception","Urgent":"Urgent","Normal":"Normal","Counselling":"Conseil","Waiting for stores":"En attente du magasin","Received":"Reçu",
 "Reconciled":"Rapproché","Open":"Ouverte","Proposed":"Proposé","Resolved":"Résolue","Approved":"Approuvé","Rejected":"Rejeté","Low":"Bas","Expiring":"Bientôt périmé","Expired":"Périmé","Quarantined":"En quarantaine","Recalled":"Rappelé","OK":"OK","Out of stock":"Rupture","In use":"En vigueur","Waiting for review":"En attente de revue","Held":"Retenu","Active":"Actif","Waiting":"En attente","Done":"Terminé","On hold":"En attente","Use first":"À utiliser en premier"};
export const word=(lang:Lang,en:string)=>lang==="fr"?STAGE_FR[en]??en:en;
/** The status shown in a queue row (the drawing: Stop requested when the doctor asked to stop). */
export function statusOf(r:Row):string{
 // The doctor's stop is shown before the pharmacy's own hold: it must never be hidden by it.
 if(Boolean(r.stopRequested))return "Stop requested";
 if(s(r.holdStatus)==="ACTIVE")return "On hold";
 const st=s(r.latestDispenseStatus);
 if(st==="CONSUME_PENDING")return "Outcome unknown";
 if(st==="DENIED")return "Denied";
 return stageOf(r);
}
/** The drawing's row action word (ACTWORD). */
export function actWord(r:Row):[string,string]{
 if(Boolean(r.stopRequested))return ["Stop","Arrêt"];
 if(s(r.holdStatus)==="ACTIVE")return ["Held","En attente"];
 const st=stageOf(r);
 if(st==="Awaiting second check")return ["Check","Vérifier"];
 if(st==="Ready to hand over")return ["Hand over","Transmettre"];
 if(st==="Handed over")return ["Label","Étiquette"];
 if(st==="Exception")return ["Review","Examiner"];
 return ["Dispense","Dispenser"];
}
/** Priority as the drawing groups it: STAT, ASAP and urgent are Urgent; the rest Normal. Counselling has no flag in the service. */
export const priorityOf=(r:Row)=>["stat","asap","urgent"].includes(s(r.priority).toLowerCase())?"Urgent":"Normal";
const URG=["stat","asap","urgent"];
const urgency=(r:Row)=>{const i=URG.indexOf(s(r.priority).toLowerCase());return i<0?URG.length:i;};
export const since=(r:Row)=>s(r.receivedAt)||s(r.authorizedAt)||s(r.createdAt);
/** sortedWaiting(): urgent first, then by time. */
export const sortedWaiting=(rows:Row[])=>rows.map((r,i)=>({r,i})).sort((a,b)=>urgency(a.r)-urgency(b.r)||(Date.parse(since(a.r))||9e15)-(Date.parse(since(b.r))||9e15)||a.i-b.i).map(x=>x.r);
export function useClock(){useFacilityProfile();return {time:(v:unknown)=>s(v)?showTime(s(v),{part:"time"}):"—",date:(v:unknown)=>s(v)?showTime(s(v),{part:"date"}):"—",isToday:(v:unknown)=>Boolean(s(v))&&facilityDay(s(v))===facilityDay(new Date())};}
/** The patient's name as the queue row gives it, else the registry name read. */
export const nameOf=(r:Row,names:(id:unknown)=>string)=>{const l=s(r.patientLabel);return l&&!uuid.test(l)?l:names(r.patientRef);};
/** Stock state of one batch row (the drawing's stockState). */
export function stockState(b:Row,today=new Date()):string{
 const st=s(b.status).toUpperCase();
 if(st==="QUARANTINED")return "Quarantined";
 if(st==="RECALLED")return "Recalled";
 const exp=Date.parse(s(b.expiryDate));
 if(!Number.isNaN(exp)&&exp<today.getTime())return "Expired";
 const n=Number(s(b.available)||"0");
 if(n<=0)return "Out of stock";
 const min=Number(s(b.reorderLevel)||"NaN");
 if(!Number.isNaN(min)&&n<min)return "Low";
 if(!Number.isNaN(exp)&&exp-today.getTime()<=90*864e5)return "Expiring";
 return "OK";
}
export const daysTo=(b:Row,today=new Date())=>{const e=Date.parse(s(b.expiryDate));return Number.isNaN(e)?null:Math.round((e-today.getTime())/864e5);};
