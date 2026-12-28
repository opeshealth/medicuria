/**
 * What the nutrition service knows about one patient, one batch of meals or one tray, sorted for the record's page (drawing 18). Pure: it only
 * puts what the service gave into rows and tables, in both languages; no figure is counted here.
 */
import {enumLabel,safetyLabel} from "../nutrition/i18n.ts";
import type {Batch,Tray} from "../nutrition/client.ts";
import type {Both,LogLine,Part} from "../../components/support-clinics/register/types.ts";
import {bi} from "../../components/support-clinics/register/text.ts";
import {joined,said} from "./words-18.ts";

const b=(en:string,fr:string):Both=>[en,fr];
/** A stored status, or a reason of the safety check, in words. */
const word=(group:string,code:string|null|undefined)=>code?bi(enumLabel("en",group,code),enumLabel("fr",group,code)):"";
const why=(code:string|null|undefined)=>code?bi(safetyLabel("en",code),safetyLabel("fr",code)):"";
const dietOf=(x:{dietCategory:string;texture:string})=>joined([said("diet",x.dietCategory),x.texture!=="NONE"?said("texture",x.texture):""]);

type FileOrder={id:string;status:string;dietCategory:string;texture:string;updatedAt:string};
type FileFast={status:string;reasonCode:string;startsAt:string;endsAt:string|null};
type FileMeal={mealDate:string;mealType:string;status:string;holdReason:string|null;dietCategory:string;texture:string};
/** GET worklist/{patient}. */
export type PatientFile={orders?:FileOrder[];fasting?:FileFast[];meals?:FileMeal[]};
export type Say={day:(v:string)=>string;at:(v:string|null)=>string;name:(id:string|null|undefined)=>string};
/** The name of a patient the list left out; the service gives only the reference with the reason. */
type Named=(patient:string)=>string;

export function patientParts(x:PatientFile,s:Say):Part[]{
 const orders=x.orders??[],fasting=x.fasting??[],meals=x.meals??[];
 return [
  {id:"orders",title:b("Diet orders","Prescriptions de régime"),none:b("No diet order yet.","Aucune prescription de régime."),
   table:{columns:[b("Diet","Régime"),b("State","État"),b("Date","Date")],rows:orders.map(o=>[dietOf(o),word("order",o.status),s.day(o.updatedAt)]),go:orders.map(o=>({screen:"orders",record:o.id}))}},
  {id:"fasting",title:b("Fasting","Jeûne"),none:b("No fasting recorded.","Aucun jeûne enregistré."),
   table:{columns:[b("Reason","Motif"),b("From","Du"),b("Until","Jusqu'au")],rows:fasting.map(f=>[f.reasonCode.replace(/_/g," ").toLowerCase().replace(/^./,c=>c.toUpperCase()),s.at(f.startsAt),s.at(f.endsAt)])}},
  {id:"meals",title:b("Meals","Repas"),none:b("No meal planned yet.","Aucun repas prévu."),
   table:{columns:[b("Meal","Repas"),b("Date","Date"),b("Diet","Régime"),b("State","État")],
    rows:meals.map(m=>[said("meal",m.mealType),s.day(m.mealDate),dietOf(m),joined([word("mealStatus",m.status),why(m.holdReason)]," · ")])}},
 ];
}

/** GET batches/{id}: who eats what, and who was left out and why. */
export function batchParts(x:Batch,s:Say,patient:Named):Part[]{
 const lines=x.lines??[],out=(x.exceptions??[]).filter(e=>!lines.some(l=>l.patientRef===e.patientRef));
 const done:[Both,string][]=[[b("Planned by","Prévu par"),s.name(x.plannedBy)],[b("Prepared by","Préparé par"),s.name(x.preparedBy)],[b("Allowed to leave by","Départ autorisé par"),s.name(x.dispatchApprovedBy)]];
 return [
  {id:"lines",title:b("Meals of this list","Repas de cette liste"),none:b("No patient on this list yet.","Aucun patient sur cette liste."),
   table:{columns:[b("Patient","Patient"),b("Bed","Lit"),b("Diet","Régime"),b("State","État")],
    rows:lines.map(l=>[l.patientLabel,l.bedCode,dietOf(l),joined([word("mealStatus",l.status),why(l.holdReason)]," · ")])}},
  ...(out.length?[{id:"left-out",title:b("Patients left out","Patients écartés"),table:{columns:[b("Patient","Patient"),b("Reason","Motif")],rows:out.map(e=>[patient(e.patientRef),joined(e.codes.map(why))])}}]:[]),
  {id:"who",title:b("Who did it","Qui l'a fait"),rows:done.filter(([,v])=>v)},
 ];
}

/** GET trays/{id}: how the patient was identified, and what went wrong. */
export function trayParts(x:Tray,s:Say):Part[]{
 const incidents=x.incidents??[],rows=([[b("Ward and bed","Service et lit"),[x.wardCode,x.bedCode].filter(Boolean).join(" ")],
  [b("How the patient was identified","Identification du patient"),said("identity",x.identityMethod)],[b("Delivered by","Livré par"),s.name(x.deliveredBy)]] as [Both,string][]).filter(([,v])=>v);
 return [
  {id:"delivery",title:b("Delivery","Livraison"),rows},
  ...(incidents.length?[{id:"incidents",title:b("Kitchen incidents","Incidents de cuisine"),table:{columns:[b("What happened","Ce qui s'est passé"),b("Severity","Gravité"),b("State","État")],
   rows:incidents.map(i=>[i.description||said("incidentType",i.incidentType),said("severity",i.severity),word("incident",i.status)]),go:incidents.map(i=>({screen:"kincident",record:i.id}))}}]:[]),
 ];
}
/** The steps of a tray, in the words staff use. */
const TRAY_STEP:Record<string,string>={LOAD:bi("Loaded","Chargé"),DISPATCH:bi("Left the kitchen","Parti de la cuisine"),DELIVER:bi("Delivered","Livré"),ACKNOWLEDGE:bi("Receipt confirmed","Réception confirmée"),
 EXCEPTION:bi("Stopped","Arrêté"),RETURN:bi("Returned","Retourné")};
export const trayHistory=(x:Tray,s:Say):LogLine[]=>(x.events??[]).map(e=>({at:e.occurredAt,by:s.name(e.actorId),what:TRAY_STEP[e.action]??word("tray",e.toStatus)}));
