/**
 * The whole file of one machine, for its page in the equipment registers: identity, safety, repairs, planned services, calibration, parts, papers and
 * costs. Everything comes from the maintenance service (contract medicuria-m23-maintenance-v1.yaml); what it did not give is said, never filled in.
 */
import {amountText} from "../currency-words.ts";
import {bi} from "../../components/support-clinics/register/text.ts";

type Both=readonly [string,string];
type Rec=Record<string,unknown>;
export type Machine={id:string;status:string;fields?:Record<string,string|number>};
/** One part of the page. rows are label and value; a table has its own columns; go names the record a line opens. */
export type Part={id:string;title:Both;rows?:readonly (readonly [Both,string])[];
 table?:{columns:readonly Both[];rows:readonly (readonly string[])[];go?:readonly ({screen:string;record:string}|null)[]};
 none?:Both;note?:Both};
export type AssetHistory={events?:Rec[];occurrences?:Rec[];calibrations?:Rec[];parts?:Rec[];serviceDocuments?:Rec[];costs?:Rec[]};

const b=(en:string,fr:string):Both=>[en,fr];
const both=(x:Both)=>x[0]===x[1]?x[0]:bi(x[0],x[1]);
const text=(v:unknown)=>typeof v==="string"?v.trim():typeof v==="number"?String(v):"";
/** A reference is kept without spaces ("Ward_A"); staff read words. "-" is how the service keeps "none given". */
const ref=(v:unknown)=>{const s=text(v);return s==="-"?"":s.replace(/_/g," ");};
const dmy=(v:unknown,dayOf:(v:string)=>string)=>{const s=text(v),d=s.length>10?dayOf(s):s;return /^\d{4}-\d{2}-\d{2}/.test(d)?d.slice(8,10)+"/"+d.slice(5,7)+"/"+d.slice(0,4):"";};

const WORDS:Record<string,Both>={
 // states of a machine and of a repair
 REGISTERED:b("Registered, not tested yet","Enregistré, pas encore testé"),COMMISSIONED:b("Tested, waits for acceptance","Testé, en attente d’acceptation"),ACTIVE:b("In service","En service"),
 MAINTENANCE:b("Out of service for maintenance","Hors service pour maintenance"),RETIRED:b("Retired","Retiré"),COMMISSION_REJECTED:b("Refused at commissioning","Refusé à la mise en service"),
 WORK_DRAFT:b("Reported","Signalé"),WORK_OPEN:b("Open","Ouvert"),WORK_ASSIGNED:b("In progress","En cours"),WORK_HELD:b("Waiting for parts","En attente de pièces"),WORK_ESCALATED:b("Escalated","Escaladé"),
 WORK_COMPLETE_PENDING_VERIFICATION:b("Waiting for a second person","En attente d’une seconde personne"),WORK_VERIFIED:b("Done and checked","Terminé et vérifié"),
 // planned services
 PLANNED:b("Planned","Prévu"),WORK_LINKED:b("In progress","En cours"),COMPLETED:b("Done","Fait"),CANCELLED:b("Cancelled","Annulé"),
 PREVENTIVE:b("Preventive service","Entretien préventif"),CALIBRATION:b("Calibration","Étalonnage"),PREVENTIVE_AND_CALIBRATION:b("Service and calibration","Entretien et étalonnage"),
 // risk
 LOW:b("Low","Faible"),MEDIUM:b("Medium","Moyen"),HIGH:b("High","Élevé"),CRITICAL:b("Critical","Critique"),
 // papers
 SUPPLIER_REPORT:b("Supplier report","Rapport du fournisseur"),ENGINEER_CERTIFICATE:b("Engineer certificate","Certificat d’ingénieur"),MANUFACTURER_BULLETIN:b("Manufacturer bulletin","Bulletin du fabricant"),
 // why it was blocked
 OUT_OF_SERVICE_HOLD:b("Put out of use","Mis hors service"),SAFETY_RECALL:b("Safety recall","Rappel de sécurité"),SUSPECTED_FAULT:b("Suspected fault","Panne suspectée"),FAILED_SAFETY_TEST:b("Failed safety test","Essai de sécurité échoué"),
 INTERNAL_SAFETY_CONCERN:b("Internal safety concern","Doute sur la sécurité, signalé en interne"),MANUFACTURER_RECALL:b("Manufacturer recall","Rappel du fabricant"),REGULATOR_NOTICE:b("Regulator notice","Avis de l’autorité"),
};
/** Words of a stored code. A code from the hospital's own list is written plainly in both languages. */
export const said=(code:unknown):string=>{const c=text(code);if(!c)return "";return WORDS[c]?both(WORDS[c]):c.replace(/_/g," ").toLowerCase().replace(/^./,x=>x.toUpperCase());};

const STEP:Record<string,Both>={
 CREATE:b("Recorded","Enregistré"),COMMISSION:b("Tests recorded","Essais enregistrés"),ACTIVATE:b("Accepted and put into service","Accepté et mis en service"),REJECT_COMMISSIONING:b("Refused at commissioning","Refusé à la mise en service"),
 TAKE_OFFLINE:b("Taken out of service","Mis hors service"),RETURN_TO_SERVICE:b("Returned to service","Remis en service"),RETIRE:b("Retired","Retiré"),
 OPEN_WORK:b("Repair opened","Réparation ouverte"),ASSIGN_WORK:b("Repair given to a technician","Réparation confiée à un technicien"),COMPLETE_WORK:b("Repair finished","Réparation terminée"),VERIFY_WORK:b("Repair checked by a second person","Réparation vérifiée par une seconde personne"),
 HOLD_FOR_PARTS:b("Waiting for parts","En attente de pièces"),PARTS_ARRIVED:b("Parts arrived","Pièces reçues"),ESCALATE_WORK:b("Escalated","Escaladé"),RESUME_WORK:b("Repair resumed","Réparation reprise"),
 PM_CALIBRATION_RECORDED:b("Calibration recorded","Étalonnage enregistré"),PM_COST_REFERENCE_RECORDED:b("Cost recorded","Coût enregistré"),PM_PART_USAGE_RECORDED:b("Part used recorded","Pièce utilisée enregistrée"),PM_SERVICE_REFERENCE_RECORDED:b("Service paper recorded","Document d’intervention enregistré"),
 PM_HOLD_PLACED:b("Marked unsafe","Déclaré dangereux"),PM_HOLD_RELEASED:b("Made safe","Remis en état"),PM_HOLD_RELEASED_WITHOUT_SECOND_PERSON:b("Made safe by the same person","Remis en état par la même personne"),
 PM_OCCURRENCE_LINKED:b("Planned service started","Entretien prévu commencé"),PM_OCCURRENCE_COMPLETED:b("Planned service done","Entretien prévu terminé"),PM_OCCURRENCE_COMPLETED_WITHOUT_SECOND_PERSON:b("Planned service done, checked by the same person","Entretien prévu terminé, vérifié par la même personne"),PM_OVERDUE_ESCALATION:b("Late service signalled","Retard d’entretien signalé"),
 PM_PLAN_PROPOSED:b("Maintenance plan proposed","Plan d’entretien proposé"),PM_PLAN_APPROVED:b("Maintenance plan approved","Plan d’entretien approuvé"),PM_PLAN_DECIDED_WITHOUT_SECOND_PERSON:b("Maintenance plan decided by one person","Plan d’entretien décidé par une seule personne"),
};
/** The story of a machine, oldest first. A name only when the service gives the account (audit right); a step without words of its own is a change. */
export const historyLines=(h:AssetHistory,nameOf:(ref:unknown)=>string)=>(h.events??[]).map(e=>{
 const to=said(e.toStatus),from=said(e.fromStatus);
 return {at:text(e.occurredAt),by:e.actorId?nameOf(e.actorId):"",what:both(STEP[text(e.action)]??b("Record changed","Fiche modifiée")),...(to&&to!==from?{note:to}:{})};
}).reverse();

export type ProfileFacts={machine:Machine;today:string;
 /** Repairs of this machine, newest first. */
 repairs:readonly Machine[];
 /** Blocks placed on it, past ones included; null when they could not be read. */
 holds:readonly Rec[]|null;
 /** The hospital has more blocks than one reading gives: older ones of this machine may be missing. */
 holdsCut?:boolean;
 /** null when the history could not be read. */
 history:AssetHistory|null;
 technician:(ref:unknown)=>string;dayOf:(v:string)=>string;
 /** How many lines the history was asked for: a list that long may go on. */
 asked:number};

const NOT_READ=b("This part could not be read. It is not shown as empty.","Cette partie n’a pas pu être lue. Elle n’est pas présentée comme vide.");
function warrantyWords(day:string,today:string,shown:string):string{
 if(!day)return "";
 if(day<today)return both([shown+" (ended)",shown+" (terminée)"]);
 const left=Math.round((Date.parse(day+"T00:00:00Z")-Date.parse(today+"T00:00:00Z"))/86400000);
 return left<=60?both([shown+" ("+left+" days left)",shown+" (encore "+left+" jours)"]):shown;
}
/** The costs added up by currency, in the smallest unit; nothing when the list may be cut. */
export function costTotals(costs:readonly Rec[],asked:number):{currency:string;minor:number}[]{
 if(costs.length>=asked)return [];
 const sum=new Map<string,number>();
 for(const c of costs){const n=Number(c.amountMinor),cur=text(c.currency);if(Number.isSafeInteger(n)&&cur)sum.set(cur,(sum.get(cur)??0)+n);}
 return [...sum].map(([currency,minor])=>({currency,minor}));
}
const money=(minor:unknown,cur:unknown)=>{const en=amountText(minor,cur,"en"),fr=amountText(minor,cur,"fr");return en===fr?en:bi(en,fr);};

export function machineParts(x:ProfileFacts):Part[]{
 const f=x.machine.fields??{},h=x.history,when=(v:unknown)=>dmy(v,x.dayOf);
 const titleOf=(id:unknown)=>{const w=x.repairs.find(r=>r.id===text(id));return w?text(w.fields?.title):"";};
 const warranty=text(f.warrantyExpiresOn).slice(0,10);
 const cut=(n:number)=>n>=x.asked?b("Only the newest "+x.asked+" lines are shown.","Seules les "+x.asked+" lignes les plus récentes sont affichées."):undefined;
 const list=(id:string,title:Both,columns:Both[],rows:string[][]|undefined,none:Both,note?:Both,go?:({screen:string;record:string}|null)[]):Part=>
  rows===undefined?{id,title,none:NOT_READ}:{id,title,table:{columns,rows,go},none,note:note??cut(rows.length)};
 const active=x.holds?.filter(z=>z.active!==false&&!z.releasedAt)??[];
 const costs=h?.costs,totals=costs?costTotals(costs,x.asked):[];
 const line=(r:Rec)=>titleOf(r.workOrderRef);
 return [
  {id:"identity",title:b("Identity and purchase","Identité et achat"),rows:[
   [b("Maker","Fabricant"),text(f.manufacturer)],[b("Model","Modèle"),text(f.model)],[b("Serial","Numéro de série"),text(f.serial)],[b("Place","Lieu"),ref(f.locationRef)],
   [b("Risk level","Niveau de risque"),said(f.safetyClass)],[b("Supplier","Fournisseur"),text(f.supplierName)],[b("Installed on","Installé le"),when(f.installedOn)],
   [b("Warranty until","Garantie jusqu’au"),warrantyWords(warranty,x.today,when(warranty))]]},
  {id:"state",title:b("Commissioning and state","Mise en service et état"),rows:[
   [b("State","État"),said(x.machine.status)],[b("Inspection","Inspection"),ref(f.inspectionRef)],[b("Next maintenance","Prochain entretien"),when(f.dueAt)],[b("Condition","Condition"),said(f.conditionCode)],
   ...(x.machine.status==="RETIRED"?[[b("Disposal","Élimination"),said(f.disposalMethod)] as const,[b("Disposal evidence","Preuve d’élimination"),ref(f.disposalRef)] as const]:[])]},
  list("holds",b("Safety blocks","Blocages de sécurité"),[b("Since","Depuis"),b("Reason","Motif"),b("Note","Note"),b("Released","Levé le")],
   x.holds?.map(z=>[when(z.placedAt),said(z.reasonCode)||said(z.kind),ref(z.noticeRef),z.releasedAt?when(z.releasedAt):bi("Still blocked","Toujours bloqué")]),b("Never blocked as unsafe.","Jamais bloqué comme dangereux."),
   active.length?b("This machine is blocked: do not use it.","Cet équipement est bloqué : ne l’utilisez pas."):x.holdsCut?b("Older blocks may be missing from this list.","Des blocages plus anciens peuvent manquer dans cette liste."):undefined),
  list("repairs",b("Faults and repairs","Pannes et réparations"),[b("Fault","Panne"),b("Severity","Gravité"),b("Technician","Technicien"),b("Due","Échéance"),b("State","État")],
   x.repairs.map(r=>[text(r.fields?.title),said(r.fields?.severity),x.technician(r.fields?.technicianRef),when(r.fields?.dueAt),said(r.status)]),b("No fault was reported.","Aucune panne signalée."),undefined,x.repairs.map(r=>({screen:"work",record:r.id}))),
  list("planned",b("Planned maintenance","Entretiens prévus"),[b("Due","Échéance"),b("Service","Entretien"),b("State","État"),b("Done on","Fait le")],
   h?.occurrences?.map(o=>[when(o.dueAt),said(o.kind),said(o.state),when(o.completedAt)]),b("No maintenance plan covers this machine.","Aucun plan d’entretien ne couvre cet équipement.")),
  list("calibration",b("Calibration","Étalonnage"),[b("Done on","Fait le"),b("Next due","Prochaine échéance")],
   h?.calibrations?.map(c=>[when(c.performedAt),when(c.nextDueAt)]),b("No calibration is recorded.","Aucun étalonnage enregistré.")),
  list("parts",b("Parts used","Pièces utilisées"),[b("Part","Pièce"),b("Lot","Lot"),b("Quantity","Quantité"),b("Repair","Réparation"),b("Date","Date")],
   h?.parts?.map(p=>[ref(p.partRef),ref(p.lotRef),[text(p.quantity),text(p.unit)].filter(Boolean).join(" "),line(p),when(p.recordedAt)]),b("No part is recorded.","Aucune pièce enregistrée.")),
  list("papers",b("Service papers","Documents d’intervention"),[b("Kind","Type"),b("Number","Numéro"),b("Issued by","Émis par"),b("Repair","Réparation"),b("Date","Date")],
   h?.serviceDocuments?.map(p=>[said(p.kind),ref(p.externalRef),text(p.issuerName),line(p),when(p.recordedAt)]),b("No paper is recorded.","Aucun document enregistré.")),
  // Without the right to see costs the service leaves them out: the part is then not drawn, and not said to be empty.
  ...(h&&!costs?[]:[list("costs",b("Repair costs","Coûts des réparations"),[b("Date","Date"),b("Repair","Réparation"),b("Amount","Montant"),b("Charged to","Imputé à")],
   costs?.map(c=>[when(c.recordedAt),line(c),money(c.amountMinor,c.currency),ref(c.costCentreRef)]),b("No cost is recorded.","Aucun coût enregistré."),
   totals.length?b("Total: "+totals.map(t=>amountText(t.minor,t.currency,"en")).join(", "),"Total : "+totals.map(t=>amountText(t.minor,t.currency,"fr")).join(", ")):undefined)]),
 ];
}
/** The parts, papers and costs of one repair, on the page of that repair. */
export function repairParts(x:ProfileFacts,repair:string):Part[]{
 const only=(l:Rec[]|undefined)=>l?.filter(r=>text(r.workOrderRef)===repair);
 const h=x.history&&{...x.history,parts:only(x.history.parts),serviceDocuments:only(x.history.serviceDocuments),...(x.history.costs?{costs:only(x.history.costs)}:{})};
 // The service gives the newest lines of the machine, not of the repair: a full answer may leave out lines of an older repair, so no total is given.
 const full=(l:Rec[]|undefined)=>(l?.length??0)>=x.asked;
 const cut:Record<string,boolean>={parts:full(x.history?.parts),papers:full(x.history?.serviceDocuments),costs:full(x.history?.costs)};
 return machineParts({...x,history:h}).filter(p=>["identity","parts","papers","costs"].includes(p.id)).map(p=>cut[p.id]?{...p,
  none:b("None among the lines that were read.","Aucune parmi les lignes lues."),
  note:b("Only the newest "+x.asked+" lines of this equipment were read: older ones of this repair may be missing.","Seules les "+x.asked+" lignes les plus récentes de cet équipement ont été lues : des lignes plus anciennes de cette réparation peuvent manquer.")}:p);
}
/** A name the service accepts for a maker, model or supplier: letters without accents and simple signs. */
export const plainName=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/œ/g,"oe").replace(/Œ/g,"OE").replace(/[’']/g," ").replace(/[^A-Za-z0-9 ._/&()+-]/g," ").replace(/\s+/g," ").trim().slice(0,80);
