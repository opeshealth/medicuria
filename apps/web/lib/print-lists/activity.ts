/** The rows of the printed activity log. Pure: the reads are in components/print-lists/lists/activity.ts. */
import type {Cell,Lang,Sheet} from "../../components/print-lists/types.ts";
import {KINDS,RESULTS,kindOf,recordNumber,resultOf,sourceWords,specialActor,subjectIsStaff,whatOf,type ActivityPage,type Kind} from "../audit/activity.ts";
import {shownName,type People} from "../audit/people.ts";
import {showDateTime} from "../facility-format.ts";
import type {Clock} from "./wards.ts";

export type Covers={from:string;to:string;kind:""|Kind;person?:string|null;patient?:boolean};
export function activitySheet(log:ActivityPage,people:People,names:ReadonlyMap<string,string>,c:Clock,lang:Lang,covers:Covers):Sheet{
 const i=lang==="fr"?1:0,w=(en:string,fr:string)=>i?fr:en;
 const when=(v:string)=>showDateTime(v,{dateFormat:c.dateFormat,timeFormat:c.timeFormat},{seconds:true},c.zone);
 const department=(code:string|null)=>code?people.departments.get(code)??code:"";
 const rows:Cell[][]=log.items.filter(r=>!covers.kind||kindOf(r)===covers.kind).map(r=>{
  const p=people.byRef.get(r.actorRef.toLowerCase()),result=resultOf(r.outcome),about=r.subjectRef?.toLowerCase();
  return [when(r.occurredAt),specialActor(r.actorRef,lang)??shownName(people,r.actorRef,lang),p?.number??"",department(r.departmentCode)||p?.department||"",whatOf(r.action,lang),
   about?subjectIsStaff(r.source)?[shownName(people,about,lang),people.byRef.get(about)?.name?null:people.byRef.get(about)?.number].filter(Boolean).join(" · "):names.get(about)??(recordNumber(about)==="—"?w("Name not available","Nom non disponible"):w("No. ","N° ")+recordNumber(about)):"",
   {text:RESULTS[result][i],tone:result==="done"?"normal":"danger"},sourceWords(r.source,lang)];
 });
 const alerts:string[]=[];
 if(log.truncated)alerts.push(w("The period holds more lines than one paper takes: only the newest are printed. Choose a shorter period for the rest.","La période contient plus de lignes qu’un document n’en accepte : seules les plus récentes sont imprimées. Choisissez une période plus courte pour le reste."));
 if(!log.departmentsCurrent)alerts.push(w("The list of departments is being updated, so lines may be missing. Print again later.","La liste des services est en cours de mise à jour : des lignes peuvent manquer. Imprimez à nouveau plus tard."));
 return {cols:[{label:["When","Quand"],width:"13%",nowrap:true},{label:["Who","Qui"],width:"15%"},{label:["Staff ID","Matricule"],width:"9%",nowrap:true},{label:["Department","Service"],width:"12%"},{label:["What","Action"],width:"20%"},{label:["Patient or person concerned","Patient ou personne concernée"],width:"13%"},{label:["Result","Résultat"],width:"7%"},{label:["Recorded by","Enregistré par"],width:"11%"}],
  sections:[{rows}],
  facts:[[w("Period","Période"),covers.from+" → "+covers.to],[w("Covers","Couvre"),log.departments===null?w("The whole hospital","Tout l’hôpital"):log.departments.map(d=>department(d)).join(", ")||w("No department","Aucun service")],
   ...(covers.kind?[[w("Kind","Type"),KINDS[covers.kind][i]] as [string,string]]:[]),...(covers.person?[[w("Person","Personne"),covers.person] as [string,string]]:[]),...(covers.patient?[[w("Patient","Patient"),w("One patient’s record","Le dossier d’un patient")] as [string,string]]:[]),[w("Lines","Lignes"),String(rows.length)]],
  ...(alerts.length?{alerts}:{})};
}
