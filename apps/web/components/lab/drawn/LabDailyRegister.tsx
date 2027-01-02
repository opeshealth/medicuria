"use client";
/**
 * The daily laboratory register on paper (Reports page): for one chosen hospital day, every validated value of the requests whose report was released
 * that day, with the time, the laboratory number, the patient, the test, the result and its flag, who requested it and who validated it. Printed by the
 * one print engine with the hospital's letterhead (printDocument); the print is recorded like every other paper.
 *
 * No new read: the validated requests (GET orders/status/VERIFIED, the newest REGISTER_ORDER_LIMIT) and the results of each (GET orders/{id}/results) are
 * reads the laboratory already holds. The day is chosen in the browser from the release time. When the list read is full, or the results of a request
 * could not be read, the paper says so in a warning box: it never passes for a complete register when it may not be one.
 */
import {useState} from "react";
import {Printer} from "lucide-react";
import {DateInput} from "../../ui/DateInput";
import {printDocument} from "../../print/PrintPreview";
import type {Cell,PrintDoc,Say} from "../../print/print-doc";
import {staffName as registeredName} from "../../notes/use-staff-names";
import {facilityDayOf,facilityToday,showTime} from "../../../lib/facility-profile";
import {NAMES_PER_READ,readNamesTogether} from "../../../lib/registry/names-together";
import {recordNumber} from "../../../lib/registry/patient-search";
import {rows,s,useLab,useStaffNames,useTestNames,whenDay,type Row} from "../lab-kit";
import {plainCode} from "../lab-text";
import {REGISTER_ORDER_LIMIT,labNumbers,ordersOfDay,registerLines,registerMoment,type RegisterDay} from "../lab-register";
import {pages as css,f} from "../lab-classes";
import {flagLetters,valueWords} from "./LabFlow";

/** How many requests are read at the same time. */
const TOGETHER=6;
const both=(en:string,fr:string):Say=>({en,fr});

export function DailyRegister(){
 const {lang,get}=useLab();const say=(en:string,fr:string)=>lang==="fr"?fr:en;
 const testNames=useTestNames(),staff=useStaffNames();
 const [day,setDay]=useState(()=>facilityToday()),[busy,setBusy]=useState(false),[err,setErr]=useState(""),[by,setBy]=useState<RegisterDay>("released");
 const print=async()=>{
  if(busy)return;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return setErr(say("Choose the day of the register.","Choisissez le jour du registre."));
  if(day>facilityToday())return setErr(say("Choose today or an earlier day.","Choisissez aujourd’hui ou un jour antérieur."));
  if(facilityDayOf(new Date())===null)return setErr(say("The hospital's time zone could not be read, so the day cannot be chosen. Try again in a moment.","Le fuseau horaire de l’hôpital n’a pas pu être lu : le jour ne peut pas être choisi. Réessayez dans un instant."));
  setBusy(true);setErr("");
  try{
   const page=await get<{orders:Row[]}>("orders/status/VERIFIED",true);
   if(!page)return setErr(say("The validated requests could not be read. Nothing was printed.","Les demandes validées n’ont pas pu être lues. Rien n’a été imprimé."));
   const all=rows(page.orders),mine=ordersOfDay(all,day,moment=>facilityDayOf(moment),by),received=by==="received";
   // The results of each request of the day, a few at a time; a request that could not be read is named on the paper.
   const resultsOf:Record<string,Row[]|null>={};
   for(let i=0;i<mine.length;i+=TOGETHER)await Promise.all(mine.slice(i,i+TOGETHER).map(async order=>{
    const read=await get<{results:Row[]}>("orders/"+s(order.orderId)+"/results",true);
    resultsOf[s(order.orderId)]=read?rows(read.results):null;
   }));
   // The patients' names from the patient register, as on every laboratory list; a name that was not given stays "not read", with the record number.
   const ids=[...new Set(mine.map(o=>s(o.patientId).toLowerCase()).filter(Boolean))],names:Record<string,string>={};
   for(let i=0;i<ids.length;i+=NAMES_PER_READ)await readNamesTogether(ids.slice(i,i+NAMES_PER_READ),answers=>{
    for(const [id,v] of Object.entries(answers))if(typeof v?.legalName==="string"&&v.legalName.trim())names[id]=v.legalName.trim();
   }).catch(()=>undefined);
   const {lines,unread}=registerLines(mine,resultsOf);
   const dayWords=whenDay(day);
   const table:Cell[][]=lines.map(({order,result})=>{
    const patient=s(order.patientId).toLowerCase(),flag=flagLetters(result),critical=s(result.interpretation).startsWith("CRITICAL");
    const verifier=s(result.verifiedByName)||(s(result.verifiedBy)?registeredName(staff,s(result.verifiedBy),lang):"");
    return [showTime(registerMoment(order,by),{part:"time"}),labNumbers(order)||null,
     {text:names[patient]??both("Name not read","Nom non lu"),note:recordNumber(patient)||null},
     {text:testNames(result.testCode),note:both(plainCode(s(result.analyteCode),"en"),plainCode(s(result.analyteCode),"fr"))},
     {text:both(valueWords(result,"en"),valueWords(result,"fr")),strong:true,...(critical?{tone:"critical" as const}:{alert:!!flag})},
     flag?{text:flag,strong:true,...(critical?{tone:"critical" as const}:{alert:true})}:null,
     s(order.outsideDoctorName)||(s(order.orderingClinicianId)?registeredName(staff,s(order.orderingClinicianId),lang):null),
     verifier||null];
   });
   const warnings:Say[]=[
    ...(received?[both("Only requests that are fully validated are listed. A sample received on this day whose results still wait is not in this register yet.","Seules les demandes entièrement validées figurent ici. Un échantillon reçu ce jour dont les résultats sont encore en attente n’est pas encore dans ce registre.")]:[]),
    ...(all.length>=REGISTER_ORDER_LIMIT?[both(`Only the ${REGISTER_ORDER_LIMIT} newest validated requests could be read. Results of this day from older requests may be missing: this register may be incomplete.`,`Seules les ${REGISTER_ORDER_LIMIT} demandes validées les plus récentes ont pu être lues. Des résultats de ce jour issus de demandes plus anciennes peuvent manquer : ce registre peut être incomplet.`)]:[]),
    ...(unread.length?[both(`The results of ${unread.length} request(s) could not be read and are missing here: ${unread.map(o=>labNumbers(o)||s(o.orderId).slice(0,8).toUpperCase()).join("; ")}.`,`Les résultats de ${unread.length} demande(s) n’ont pas pu être lus et manquent ici : ${unread.map(o=>labNumbers(o)||s(o.orderId).slice(0,8).toUpperCase()).join(" ; ")}.`)]:[])];
   const doc:PrintDoc={kind:"list",title:both("Daily laboratory register","Registre journalier du laboratoire"),department:both("Laboratory","Laboratoire"),date:dayWords,
    period:received?both("Validated results of the samples received on "+dayWords,"Résultats validés des échantillons reçus le "+dayWords):both("Results released on "+dayWords,"Résultats diffusés le "+dayWords),bilingual:true,orientation:"landscape",warnings,
    sections:[{type:"table",columns:[{label:received?both("Received","Reçu"):both("Released","Diffusé"),nowrap:true},{label:both("Lab number","N° de laboratoire"),nowrap:true},both("Patient","Patient"),both("Test","Analyse"),both("Result","Résultat"),both("Flag","Signal"),both("Requested by","Demandé par"),both("Validated by","Validé par")],
     rows:table,empty:received?both("No validated result for a sample received on this day.","Aucun résultat validé pour un échantillon reçu ce jour."):both("No result was released on this day.","Aucun résultat n’a été diffusé ce jour."),
     note:both(`${lines.length} result(s) of ${mine.length} request(s). H: high, L: low, HH or LL: critical, !: outside the reference range.`,`${lines.length} résultat(s) de ${mine.length} demande(s). H : élevé, L : bas, HH ou LL : critique, ! : hors de l’intervalle de référence.`)}],
    signs:"standard",record:{kind:"LAB_DAILY_REGISTER",ref:"LAB-REGISTER-"+day+(received?"-RECEIVED":""),title:"Daily laboratory register"},file:"laboratory-register-"+day+(received?"-received":"")};
   printDocument(doc,lang);
  }finally{setBusy(false);}
 };
 return <div className={css.bar} role="group" aria-label={say("Daily register","Registre journalier")} data-lab-daily-register="">
  <label htmlFor="lab-register-day">{say("Daily register of","Registre journalier du")}</label>
  <DateInput id="lab-register-day" type="date" className={css.input} max={facilityToday()} value={day} onChange={e=>{setDay(e.target.value);setErr("");}}/>
  <label htmlFor="lab-register-by">{say("Day of","Jour de")}</label>
  <select id="lab-register-by" className={css.input} value={by} onChange={e=>{setBy(e.target.value==="received"?"received":"released");setErr("");}}>
   <option value="released">{say("Release of the results","Diffusion des résultats")}</option>
   <option value="received">{say("Reception of the sample","Réception de l’échantillon")}</option>
  </select>
  <button type="button" className={css.chip} disabled={busy} aria-haspopup="dialog" onClick={()=>void print()}><Printer aria-hidden="true"/>{busy?say("Reading the results…","Lecture des résultats…"):say("Print the daily register","Imprimer le registre journalier")}</button>
  {err&&<p className={f.err} role="alert">{err}</p>}
 </div>;
}
