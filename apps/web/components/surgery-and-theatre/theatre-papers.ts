/** What the papers of one operation say, for the one print engine (components/print): consent form, assessment, medicines given and times. */
import {showTime} from "../../lib/facility-profile";
import {pick,type L} from "../drawn-work/DrawnKit";
import {w13} from "../drawn-work/words13";
import type {Cell,Section} from "../print/print-doc";
import {paperTable} from "../nursing/NursePrintSheet";
import {current,planWord,routeWord,yes,type Assessment,type Medication} from "./PeriopCards";
import type {CaseTimes} from "./CaseIncidentsImplants";

type Read<T>={ok:true;data:T}|{ok:false};
/** The parts of a paper, and what could not be read: a paper with a part missing always says so. */
export type PaperPart={sections:Section[];warnings:string[]};

/** The consent paper: what is agreed, and the lines to fill and sign. The signed paper is then recorded under Consent; printing it proves nothing. */
export function consentPart(lang:L,surgeon:string):PaperPart&{signs:{label:string}[]}{
 const line=(en:string,fr:string):[string,Cell]=>[pick(lang,en,fr),{blank:true}];
 return {warnings:[],sections:[
  {type:"text",text:pick(lang,"The operation named above, its reason, its main risks and the other choices were explained to me in a language I understand. I could ask questions. I agree to this operation and to the anaesthesia it needs. I may change my mind before it starts.",
   "L’opération nommée ci-dessus, sa raison, ses principaux risques et les autres choix m’ont été expliqués dans une langue que je comprends. J’ai pu poser des questions. J’accepte cette opération et l’anesthésie nécessaire. Je peux changer d’avis avant le début.")},
  {type:"facts",columns:1,rows:[[pick(lang,"Surgeon","Chirurgien"),surgeon],line("Name of the person who agrees","Nom de la personne qui consent"),line("Relationship, if not the patient","Lien avec le patient, si ce n’est pas le patient"),
   line("Date and time","Date et heure"),line("Name of the witness","Nom du témoin")]}],
  signs:[{label:pick(lang,"Signature or thumbprint","Signature ou empreinte")},{label:pick(lang,"Signature of the surgeon","Signature du chirurgien")},{label:pick(lang,"Signature of the witness","Signature du témoin")}]};
}

/** The assessment before anaesthesia as recorded now. */
export function assessmentPart(lang:L,read:Read<{items:Assessment[]}>):PaperPart{
 const w=(s:string)=>w13(lang,s);
 if(!read.ok)return {sections:[],warnings:[pick(lang,"The assessment could not be read.","L'évaluation n'a pas pu être lue.")]};
 const a=current(read.data?.items??[],r=>r.assessmentId);
 return {warnings:[],sections:[a?{type:"facts",title:w("Anaesthesia assessment"),rows:[["ASA",String(a.asaClass)+(a.emergency?"E":"")],[w("Airway"),a.airway],[w("Last food"),a.lastFoodAt?showTime(a.lastFoodAt):null],[w("Planned anaesthesia"),planWord(lang,a.plannedAnaesthesia)],
  [w("Blood reserved"),yes(lang,a.bloodReserved)],[w("Results seen"),yes(lang,a.resultsSeen)],[pick(lang,"Recorded","Noté"),showTime(a.recordedAt)]]}:{type:"text",text:w("Not assessed.")}]};
}

/** The medicines given and the times, beside the readings of the anaesthesia record. A corrected entry stays on the paper and says that it was corrected. */
export function anaesthesiaPart(lang:L,medicines:Read<{items:Medication[]}>,times:Read<{current:CaseTimes|null}>,staff:(id:string)=>string):PaperPart{
 const w=(s:string)=>w13(lang,s),sections:Section[]=[],warnings:string[]=[];
 if(medicines.ok){
  const rows=medicines.data?.items??[],corrected=new Set(rows.map(r=>r.correctsId).filter(Boolean)),old=pick(lang,"corrected","corrigé");
  sections.push(paperTable([w("Time"),w("Medicine or fluid"),w("Dose and route"),w("Given by")],rows.map(m=>{const mark=corrected.has(m.entryId)?{note:old,old:true}:{};
   return [showTime(m.givenAt),{text:m.name,old:mark.old,note:mark.note??(m.correctsId?"correction"+(m.correctionReason?": "+m.correctionReason:""):undefined)},{text:m.dose+" · "+routeWord(lang,m.route),...mark},staff(m.givenBy)];}),w("Medicine or fluid given")));
 }else warnings.push(pick(lang,"The medicines given could not be read. This paper is not complete.","Les médicaments donnés n’ont pas pu être lus. Ce document n’est pas complet."));
 if(times.ok){const c=times.data?.current;
  sections.push({type:"facts",title:w("Times"),rows:[[w("Anaesthesia start"),c?showTime(c.anaesthesiaStart):null],[w("Incision"),c?.incision?showTime(c.incision):null],[w("Closure"),c?.closure?showTime(c.closure):null],[w("Anaesthesia end"),c?.anaesthesiaEnd?showTime(c.anaesthesiaEnd):null]]});
 }else warnings.push(pick(lang,"The times of this case could not be read.","Les horaires de cette intervention n'ont pas pu être lus."));
 return {sections,warnings};
}
