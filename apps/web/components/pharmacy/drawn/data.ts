"use client";
/** What the drawn pharmacy pages read from the pharmacy service, in the drawing's words. No sample data: a value the service does not give is "—". */
import {useEffect,useState} from "react";
import {uuid} from "../../../lib/clinical-bff";
import {asRefresh,readTwice} from "../../../lib/read-again.mjs";
import {readAllPages} from "../../../lib/pharmacy/formulary-pages.mjs";
import {medicineLabel,type MedicineListState} from "../../../lib/pharmacy/medicine-names.mjs";
import {nextReadDelay} from "../../../lib/pharmacy/keep-reading.mjs";
import {quantityInPacks,sellingUnitLabel} from "../../../lib/pharmacy/selling-unit.mjs";
import {facilityDay} from "../../../lib/facility-format";
import {facilityToday,showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {expiresSoon,isExpired} from "../../../lib/pharmacy/expired-stock.mjs";
import {expiryWarningDays,useExpiryWarningDays} from "../../../lib/pharmacy/expiry-warning";
import {showDay} from "../../record-detail/medicine-links.mjs";
import {copiedName,holdForName,patientNameOf,patientTitle,rowName,withCopy,type PatientName} from "../../../lib/pharmacy/patient-name.mjs";
import {readShellLang} from "../../../lib/app-shell/lang-sync";
import {sexShort} from "../../../lib/registry/patient-search";
import {readNamesTogether} from "../../../lib/registry/names-together";
import type {Lang,Row} from "./kit";
import {s} from "./kit";

/** Medicine names for product references: one read of the formulary (the same read as the pharmacy screens). Every status is read so a
 * reference to a superseded version still shows its name; product codes (the pick list) come from APPROVED entries only. */
export type MedicineDetailInfo={permittedUse:string;route:string;formulation:string;restrictions:string[]};
/** A medicine to choose: `id` is the code prescriptions and batches carry. */
export type MedicineEntry={id:string;code:string;name:string};
type MedicineRead={names:Record<string,string>;details:Record<string,MedicineDetailInfo>;/** The entries in force, one line for each medicine: two medicines may share a product code. */entries:MedicineEntry[];state:MedicineListState};
const NOTHING_READ:MedicineRead={names:{},details:{},entries:[],state:"reading"};
let medicineRead:Promise<MedicineRead>|null=null;
/** Reads the whole formulary once for all pages. It keeps apart "refused", "incomplete" and "read". */
function readMedicines(){
 if(!medicineRead)medicineRead=(async():Promise<MedicineRead>=>{let refused=false;try{
  type Page={items?:{id:string;status?:string;productCode?:string;productDisplayEn?:string;formulation?:string;route?:string;permittedUse?:string;restrictions?:string[]}[];total?:number};
  const {items,complete}=await readAllPages<NonNullable<Page["items"]>[number]>(async page=>{
   const r=await readTwice(()=>fetch("/api/content/proxy/formulary?size=100&page="+page,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},signal:AbortSignal.timeout(15000)}).catch(()=>new Response(null,{status:503})));
   if(r.status===401||r.status===403)refused=true;
   return r.ok?await r.json() as Page:null;},{maxPages:400});
  // An incomplete list still names what it holds, and is read again.
  if(!complete)medicineRead=null;
  const detailOfEntry=(e:NonNullable<Page["items"]>[number]):MedicineDetailInfo=>({permittedUse:s(e.permittedUse),route:s(e.route),formulation:s(e.formulation),restrictions:Array.isArray(e.restrictions)?e.restrictions.map(String).filter(Boolean):[]});
  // Two medicines with the same name are told apart by their form.
  const inForce=items.filter(e=>s(e.status)==="APPROVED").map(e=>({id:s(e.id).toUpperCase(),code:s(e.productCode).toUpperCase(),name:s(e.productDisplayEn)||s(e.productCode),form:s(e.formulation)}));
  const entries=inForce.map(e=>({id:e.id,code:e.code,name:e.form&&inForce.some(o=>o.id!==e.id&&o.name===e.name)?e.name+" · "+e.form:e.name}));
   return {entries,state:complete?"ready":refused?"refused":"failed",names:Object.fromEntries(items.flatMap(e=>{const n=(e.productDisplayEn??e.productCode??"")+(e.formulation?" · "+e.formulation:"");return [[s(e.id).toLowerCase(),n],...(e.productCode&&s(e.status)==="APPROVED"?[[e.productCode.toLowerCase(),n]]:[])];})),
    details:Object.fromEntries(items.flatMap(e=>[[s(e.id).toLowerCase(),detailOfEntry(e)],...(e.productCode&&s(e.status)==="APPROVED"?[[e.productCode.toLowerCase(),detailOfEntry(e)]]:[])]))};
 }catch{medicineRead=null;return {...NOTHING_READ,state:"failed"};}})();
 return medicineRead;
}
/** The medicines list as the screens hold it. A list that could not be read whole is asked for again by itself; another person signing in starts afresh. */
function useMedicineBook():MedicineRead{
 const [book,setBook]=useState<MedicineRead>(NOTHING_READ);
 useEffect(()=>{
  let live=true,failures=0,timer:ReturnType<typeof setTimeout>|undefined;
  const run=()=>void readMedicines().then(r=>{if(!live)return;
   setBook(old=>r.state==="ready"?r:{state:r.state,names:{...old.names,...r.names},details:{...old.details,...r.details},entries:r.entries.length?r.entries:old.entries});
   if(r.state==="failed")timer=setTimeout(()=>asRefresh(run),nextReadDelay(failures++));});
  const onReset=()=>{medicineRead=null;setBook(NOTHING_READ);};
  run();window.addEventListener("medicuria:session-reset",onReset);
  return()=>{live=false;clearTimeout(timer);window.removeEventListener("medicuria:session-reset",onReset);};
 },[]);
 return book;
}
export type MedicineNames=((code:unknown)=>string)&{/** Whether the medicines list was read. */state:MedicineListState;/** Ids of the list entries, as the pharmacy carries them. */ids:string[];list:{code:string;name:string}[];/** The medicines to choose from when a batch or a change of medicine is saved. */entries:MedicineEntry[];detailOf:(code:unknown)=>MedicineDetailInfo|null;
 /** A typed quantity in packs of this medicine ("2 boxes of 14 = 28 in all"); empty when the medicine carries no pack note. */
 packs:(code:unknown,quantity:unknown)=>string};
export function useMedicineNames(lang:Lang):MedicineNames{

 // Every pharmacy page names its medicines here: they are drawn again when the hospital's days of warning are read (stockState).
 useExpiryWarningDays();
 const {names,details,entries,state}=useMedicineBook();
 const name=(code:unknown)=>{const n=medicineLabel(names,code,state,lang);if(!names[s(code).toLowerCase()])return n;const i=n.indexOf(" · ");return i<0?n:n.slice(0,i)+" · "+sellingUnitLabel(n.slice(i+3),lang);};
 return Object.assign(name,{state,entries,ids:Object.keys(names).filter(k=>uuid.test(k)).map(k=>k.toUpperCase()),list:Object.entries(names).filter(([k])=>!uuid.test(k)).map(([code,n])=>({code,name:n.split(" · ")[0]})),detailOf:(code:unknown)=>details[s(code).toLowerCase()]??null,packs:(code:unknown,quantity:unknown)=>quantityInPacks(quantity,details[s(code).toLowerCase()]?.formulation,lang)});
}

/** Where a prescription stands, in the drawing's status words (r.st), from the pharmacy service's dispense state. */
export type Stage="To verify"|"To prepare"|"Awaiting second check"|"Ready to hand over"|"Handed over"|"Not supplied"|"Exception";
/** Where a prescription stands for the pharmacist. A stop request or an unclear release always comes first, so it is never worked on as normal. */
export function stageOf(r:Row):Stage{
 const st=s(r.latestDispenseStatus);
 if(Boolean(r.stopRequested)||st==="CONSUME_PENDING"||st==="DENIED")return "Exception";
 if(st==="RESERVED")return "To prepare";
 if(st==="PREPARED"||st==="RELEASE_REQUESTED")return "Awaiting second check";
 if(st==="AUTHORIZED")return "Ready to hand over";
 // The service says whether something is still to give: a part supply waits for its rest, and "not supplied" is finished.
 if(r.waiting===false)return s(r.notSuppliedReason)?"Not supplied":"Handed over";
 if((st==="HANDED_OVER"||st==="RECONCILED")&&r.waiting!==true)return "Handed over";
 return "To verify";
}
/** Finished at the counter: given whole, or recorded as not supplied. */
export const isFinished=(r:Row)=>["Handed over","Not supplied"].includes(stageOf(r));
/** Given in part so far: the row says how much, and the rest is still owed. */
export const isPart=(r:Row)=>r.waiting===true&&Number(s(r.suppliedQuantity)||"0")>0;
/** How many prescriptions wait that the list does not carry (it holds at most 200); 0 when it is whole. */
export function notListed(rows:Row[]|null|undefined):number{
 const waiting=(rows??[]).filter(r=>r.waiting===true&&s(r.status)==="ACTIVE"),total=Number(s(waiting[0]?.waitingTotal)||"0");
 return Math.max(0,total-waiting.length);
}
export const STAGE_FR:Record<string,string>={"To verify":"À vérifier","To prepare":"À préparer","Awaiting second check":"En attente de second contrôle","Ready to hand over":"Prêt à remettre","Handed over":"Remis","Not supplied":"Non remis","Part given":"Remis en partie","Given in error":"Remis par erreur","Stop requested":"Arrêt demandé","Outcome unknown":"Résultat inconnu","Denied":"Refusé","Exception":"Exception","Urgent":"Urgent","Normal":"Normal","Counselling":"Conseil","Waiting for stores":"En attente du magasin","Received":"Reçu",
 "Reconciled":"Rapproché","Open":"Ouverte","Proposed":"Proposé","Resolved":"Résolue","Approved":"Approuvé","Rejected":"Rejeté","Low":"Bas","Expiring":"Bientôt périmé","Expired":"Périmé","Quarantined":"En quarantaine","Recalled":"Rappelé","OK":"OK","Empty":"Vide","Out of stock":"Rupture","In use":"En vigueur","Waiting for review":"En attente de revue","Held":"Retenu","Active":"Actif","Waiting":"En attente","Done":"Terminé","On hold":"En attente","Use first":"À utiliser en premier"};
export const word=(lang:Lang,en:string)=>lang==="fr"?STAGE_FR[en]??en:en;
/** The status shown in a queue row (the drawing: Stop requested when the doctor asked to stop). */
export function statusOf(r:Row):string{
 // The doctor's stop is shown before the pharmacy's own hold: it must never be hidden by it.
 if(Boolean(r.stopRequested))return "Stop requested";
 if(s(r.holdStatus)==="ACTIVE")return "On hold";
 const st=s(r.latestDispenseStatus);
 if(st==="CONSUME_PENDING")return "Outcome unknown";
 if(st==="DENIED")return "Denied";
 const stage=stageOf(r);
 return stage==="To verify"&&isPart(r)?"Part given":stage;
}
/** The drawing's row action word (ACTWORD). */
export function actWord(r:Row):[string,string]{
 if(Boolean(r.stopRequested))return ["Stop","Arrêt"];
 if(s(r.holdStatus)==="ACTIVE")return ["Held","En attente"];
 const st=stageOf(r);
 if(st==="Awaiting second check")return ["Check","Vérifier"];
 if(st==="Ready to hand over")return ["Hand over","Transmettre"];
 if(st==="Handed over")return ["Label","Étiquette"];
 if(st==="Not supplied")return ["Dispense","Dispenser"];
 if(st==="Exception")return ["Review","Examiner"];
 return ["Dispense","Dispenser"];
}
/** Priority as the drawing groups it: STAT, ASAP and urgent are Urgent; the rest Normal. Counselling has no flag in the service. */
export const priorityOf=(r:Row)=>["stat","asap","urgent"].includes(s(r.priority).toLowerCase())?"Urgent":"Normal";
const URG=["stat","asap","urgent"];
const urgency=(r:Row)=>{const i=URG.indexOf(s(r.priority).toLowerCase());return i<0?URG.length:i;};
export const since=(r:Row)=>s(r.receivedAt)||s(r.authorizedAt)||s(r.createdAt);
/** The pharmacy service's own word (paymentHolds) that this hospital's pay-first rule holds the row until the cashier is paid; nothing is worked out here.
 *  An urgent or emergency prescription is never counted, so it is never pushed down or passed over. */
export const waitsForPayment=(r:Row)=>r.paymentHolds===true&&urgency(r)===URG.length;
/** sortedWaiting(): urgent first; then those that can be served before those that wait for the cashier; then by time. */
export const sortedWaiting=(rows:Row[])=>rows.map((r,i)=>({r,i})).sort((a,b)=>urgency(a.r)-urgency(b.r)||Number(waitsForPayment(a.r))-Number(waitsForPayment(b.r))||(Date.parse(since(a.r))||9e15)-(Date.parse(since(b.r))||9e15)||a.i-b.i).map(x=>x.r);
export function useClock(){useFacilityProfile();return {time:(v:unknown)=>s(v)?showTime(s(v),{part:"time"}):"—",date:(v:unknown)=>s(v)?showTime(s(v),{part:"date"}):"—",isToday:(v:unknown)=>Boolean(s(v))&&facilityDay(s(v))===facilityDay(new Date())};}
/** The patient's present name from the patient record; the copy sent with the prescription only without it, and marked. */
export const nameOf=(r:Row,names:(id:unknown)=>string)=>rowName(r,names,readShellLang()==="fr"?"fr":"en");
/** Birth date and sex from the patient record, for the identity check. A birth date is a day: it never carries a time zone ("01/02/1986 UTC"). */
const facts=(v:{dateOfBirth?:unknown;administrativeSex?:unknown}|null|undefined,lang:Lang)=>
 [s(v?.dateOfBirth)?showDay(s(v?.dateOfBirth)):"",sexShort(s(v?.administrativeSex),lang)].filter(Boolean).join(" · ");
/**
 * Whose medicine an open drawer is about. The drawer may open before the names of the list are read (right after a reload), so it asks for this one
 * patient itself, asks again while the registry cannot answer, and holds every giving step (`hold`) until the name is there.
 */
export function usePatientName(r:Row,lang:Lang):{title:string;hold:string}{
 const copy=copiedName(r),id=s(r.patientRef).toLowerCase();
 const [read,setRead]=useState<{id:string;who:PatientName;record?:Parameters<typeof facts>[0]}|null>(null);
 useEffect(()=>{
  if(!uuid.test(id))return;
  const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined,failures=0;
  const told=(who:PatientName,record?:Parameters<typeof facts>[0])=>{if(controller.signal.aborted)return;setRead({id,who,record});if(who.state==="failed")timer=setTimeout(ask,nextReadDelay(failures++));};
  const ask=()=>void readNamesTogether([id],answers=>told(patientNameOf(answers[id]),answers[id]),{signal:controller.signal,ttlMs:30_000}).catch(()=>told(patientNameOf(undefined)));
  ask();
  return()=>{controller.abort();clearTimeout(timer);};
 },[id]);
 const mine=read?.id===id?read:null;
 const who=withCopy(!uuid.test(id)?patientNameOf(null):mine?.who??{state:"reading",name:""},copy);
 return {title:[patientTitle(who,id,lang),facts(mine?.record,lang)].filter(Boolean).join(" · "),hold:holdForName(who.state,lang)};
}
/** Stock state of one batch row (the drawing's stockState). today is the hospital's day; on its last day a batch is expired, as in the service. soonDays: the hospital's days of warning. */
export function stockState(b:Row,today=facilityToday(),soonDays=expiryWarningDays()):string{
 const st=s(b.status).toUpperCase();
 if(st==="QUARANTINED")return "Quarantined";
 if(st==="RECALLED")return "Recalled";
 if(isExpired(b,today))return "Expired";
 // The reorder level is the medicine's: an empty batch is not a shortage while other batches of the medicine are full.
 const n=Number(s(b.available)||"0"),all=typeof b.medicineAvailable==="number"?b.medicineAvailable:n;
 if(all<=0&&b.medicineAnyLeft!==true)return "Out of stock";
 // At or below the level, as the service and the medicines list count it. Nothing left in this unit is a shortage too, although another unit has stock.
 const min=Number(s(b.reorderLevel)||"NaN"),low=!Number.isNaN(min)&&all<=min;
 if(n<=0&&!(low&&all<=0))return "Empty";
 if(low)return "Low";
 if(expiresSoon(b.expiryDate,today,soonDays))return "Expiring";
 return "OK";
}
export const daysTo=(b:Row,today=new Date())=>{const e=Date.parse(s(b.expiryDate));return Number.isNaN(e)?null:Math.round((e-today.getTime())/864e5);};
