/**
 * What belongs to an open record of the fleet or of the insurers (owner, 27 Dec: the page of a vehicle or an insurer shows everything about it).
 * Pure: it only sorts records the services already gave. A trip names its vehicle by the registration, a claim its insurer by the name, as the
 * registers write them.
 */
import type {Bi,RegRow,RelatedList} from "./types";

const b=(en:string,fr:string):Bi=>({en,fr});
/** One register as it was read: its lines, or why not. A list this job may not read is left out, never called broken. */
export type Read={phase:"ready";rows:RegRow[];warn?:Bi;cut?:boolean}|{phase:string};
const CUT=100;
export const samePlate=(a:string,c:string)=>{const p=(v:string)=>v.toUpperCase().replace(/[^A-Z0-9]/g,"");return !!p(a)&&p(a)===p(c);};
export const sameName=(a:string,c:string)=>{const p=(v:string)=>v.trim().replace(/\s+/g," ").toLowerCase();return !!p(a)&&p(a)===p(c);};
/** The registration written first on an assignment ("LT 123 AB · Hiace"). */
const plateOf=(v:string)=>v.split(" · ")[0]??"";
const sourceOf=(r:RegRow)=>String((r.raw as {source_case?:unknown}|undefined)?.source_case??"");
const dateOf=(r:RegRow,dayOf:(v:string)=>string)=>r.at?dayOf(r.at):"";

type Take={id:string;title:Bi;columns:Bi[];none:Bi;read:Read;mine:(r:RegRow)=>boolean;cells:(r:RegRow)=>(string|Bi)[];
 /** The register that shows this line; null when none does: the line then opens nothing. */
 on?:(r:RegRow)=>string|null};
function lists(takes:Take[]):RelatedList[]{
 return takes.filter(t=>t.read.phase!=="denied").map(({id,title,columns,none,read,mine,cells,on})=>"rows" in read
  ?{id,screen:id,title,columns,none,rows:read.rows.filter(mine).map(r=>{const at=on?on(r):id;return {cells:cells(r),...(at?{ref:r.id}:{}),...(at&&at!==id?{screen:at}:{})};}),...(read.warn||read.cut||read.rows.length>=CUT?{cut:true}:{})}
  :{id,screen:id,title,columns,none,rows:null});
}
const rawOf=(r:RegRow)=>(r.raw??{}) as {source?:unknown;status?:unknown;outcome?:unknown};
/** A claim that was sent stands on the register of the sent claims, and a cancelled one on none. */
const claimOn=(r:RegRow)=>{const c=rawOf(r),s=String(c.status??"").toUpperCase();return c.source==="REGISTER"||!s||["DRAFT","VALIDATED"].includes(s)?"claims":s==="CANCELLED"?null:"submissions";};
type Say=(screen:string,st:string)=>Bi;
type Tell=(screen:string,field:string,value:string)=>string|Bi;
export type FleetReads=Record<"assign"|"trips"|"checks"|"tripcost"|"exceptions",Read>;
/** The trips, checks, costs and delays of one vehicle. A cost and a delay name a trip: they belong to the vehicle that made it. */
export function ofVehicle(plate:string,reads:FleetReads,say:Say,tell:Tell,dayOf:(v:string)=>string):RelatedList[]{
 const rows=(r:Read)=>"rows" in r?r.rows:[];
 const given=rows(reads.assign).filter(r=>samePlate(plateOf(r.v.f1??""),plate)),jobs=new Set(given.map(r=>r.key));
 const refs=new Set(given.map(r=>r.id));
 const trips=rows(reads.trips).filter(r=>jobs.has(sourceOf(r))||refs.has((r.v.f0??"").trim().toUpperCase()));
 const own=new Set([...given,...trips].flatMap(r=>[r.id,r.key])),mine=(ref:string)=>own.has(ref.trim())||own.has(ref.trim().toUpperCase())||samePlate(ref,plate);
 const state=b("State","État"),date=b("Date","Date");
 return lists([
  {id:"assign",title:b("Trips given to this vehicle","Courses confiées à ce véhicule"),columns:[date,b("Crew","Équipage"),b("Route","Trajet"),b("Destination","Destination"),state],none:b("No trip was given to it.","Aucune course ne lui a été confiée."),
   read:reads.assign,mine:r=>jobs.has(r.key),cells:r=>[dateOf(r,dayOf),r.v.f2??"",r.v.f3??"",r.v.f4??"",say("assign",r.st)]},
  {id:"trips",title:b("Trips made","Courses effectuées"),columns:[date,b("Departure","Départ"),b("Arrival","Arrivée"),state],none:b("No trip is recorded.","Aucune course enregistrée."),
   read:reads.trips,mine:r=>trips.includes(r),cells:r=>[dateOf(r,dayOf),r.v.f1??"",r.v.f2??"",say("trips",r.st)]},
  {id:"checks",title:b("Checks and faults","Contrôles et pannes"),columns:[date,b("Fuel","Carburant"),b("Oxygen","Oxygène"),b("Faults","Pannes"),state],none:b("No check is recorded.","Aucun contrôle enregistré."),
   read:reads.checks,mine:r=>samePlate(r.v.f0??"",plate),cells:r=>[dateOf(r,dayOf),tell("checks","f1",r.v.f1??""),tell("checks","f2",r.v.f2??""),r.v.f4??"",say("checks",r.st)]},
  {id:"tripcost",title:b("Costs of its trips","Coûts de ses courses"),columns:[date,b("Kind","Type"),b("Amount","Montant"),b("Receipt","Reçu"),state],none:b("No cost is recorded.","Aucun coût enregistré."),
   read:reads.tripcost,mine:r=>own.has(r.v.f0??"")||own.has(String((r.raw as {tripId?:unknown}|undefined)?.tripId??"")),cells:r=>[dateOf(r,dayOf),tell("tripcost","f1",r.v.f1??""),r.v.amount??"",r.v.f3??"",say("tripcost",r.st)]},
  {id:"exceptions",title:b("Delays and incidents","Retards et incidents"),columns:[date,b("What happened","Ce qui s’est passé"),b("Delay (minutes)","Retard (minutes)"),state],none:b("No delay is recorded.","Aucun retard enregistré."),
   read:reads.exceptions,mine:r=>mine(r.v.f0??""),on:r=>rawOf(r).outcome?null:"exceptions",cells:r=>[dateOf(r,dayOf),r.v.f1??"",r.v.f2??"",say("exceptions",r.st)]},
 ]);
}
export type InsurerReads=Record<"eligibility"|"preauth"|"claims",Read>;
/** The covers, authorisation requests and claims of one insurer. The patients are named on those registers, not on the page of the insurer. */
export function ofInsurer(name:string,payerId:string,reads:InsurerReads,say:Say,tell:Tell,dayOf:(v:string)=>string):RelatedList[]{
 const mine=(r:RegRow)=>sameName(r.v.f1??"",name)||!!payerId&&String((r.raw as {payer_id?:unknown}|undefined)?.payer_id??"")===payerId;
 const state=b("State","État"),date=b("Date","Date");
 return lists([
  {id:"eligibility",title:b("Covers of patients","Prises en charge de patients"),columns:[b("Policy number","Numéro de police"),b("Valid from","Valable du"),b("Valid to","Valable au"),state],none:b("No cover names this insurer.","Aucune prise en charge ne porte cet assureur."),
   read:reads.eligibility,mine,cells:r=>[r.v.f2??"",r.v.f4??"",r.v.f5??"",say("eligibility",r.st)]},
  {id:"preauth",title:b("Authorisation requests","Demandes d’accord"),columns:[date,b("Services asked","Services demandés"),b("Estimate","Estimation"),state],none:b("No request was sent to it.","Aucune demande ne lui a été adressée."),
   read:reads.preauth,mine,cells:r=>[dateOf(r,dayOf),r.v.f2??"",r.v.amount??r.v.f4??"",say("preauth",r.st)]},
  {id:"claims",title:b("Claims","Demandes de remboursement"),columns:[date,b("Encounter","Consultation"),b("Total","Total"),state],none:b("No claim names this insurer.","Aucune demande de remboursement ne porte cet assureur."),
   read:reads.claims,mine,on:claimOn,cells:r=>[dateOf(r,dayOf),/^[0-9a-f-]{36}$/i.test(r.v.f2??"")?"":r.v.f2??"",r.v.amount??r.v.f5??"",say("claims",r.st)]},
 ]);
}
export type BodyReads=Record<"MOVE"|"RELEASE"|"HANDOVER",Read>;
type BodyRec={recordRef?:unknown;recordId?:unknown;intakeRef?:unknown;intakeRecordId?:unknown;releaseRecordId?:unknown;fields?:Record<string,unknown>;createdAt?:unknown;status?:unknown};
/** The moves, the release and the handover of one body. A move and a release name the body by its record; a handover names its release. */
export function ofBody(body:RegRow,reads:BodyReads,say:Say,dayOf:(v:string)=>string):RelatedList[]{
 const rec=(r:RegRow)=>(r.raw??{}) as BodyRec,field=(r:RegRow,k:string)=>String(rec(r).fields?.[k]??"");
 const mine=(r:RegRow)=>!!body.key&&rec(r).intakeRecordId===body.key||!!body.id&&rec(r).intakeRef===body.id;
 const released=("rows" in reads.RELEASE?reads.RELEASE.rows:[]).filter(mine),ids=new Set(released.map(r=>r.key)),refs=new Set(released.map(r=>r.id));
 const state=b("State","État"),date=b("Date","Date"),st=(r:RegRow)=>String(rec(r).status??"").toUpperCase();
 // A handover can only be told for a body whose releases were read.
 const handed:Read="rows" in reads.RELEASE?reads.HANDOVER:reads.RELEASE;
 return lists([
  {id:"storage",title:b("Moves of this body","Déplacements de ce corps"),columns:[date,b("From","De"),b("To","Vers"),state],none:b("No move is recorded.","Aucun déplacement enregistré."),
   read:reads.MOVE,mine,cells:r=>[dateOf(r,dayOf),field(r,"from"),field(r,"to"),say("storage",st(r))]},
  {id:"release",title:b("Release","Sortie"),columns:[date,b("Claimant","Demandeur"),b("Relationship","Lien"),state],none:b("No release was asked for.","Aucune sortie n’a été demandée."),
   read:reads.RELEASE,mine,cells:r=>[dateOf(r,dayOf),field(r,"claimant"),field(r,"relationship"),say("release",st(r))]},
  {id:"handover",title:b("Handover","Remise"),columns:[date,b("Handed to","Remis à"),b("Witness","Témoin"),state],none:b("The body was not handed over.","Le corps n’a pas été remis."),
   read:handed,mine:r=>ids.has(String(rec(r).releaseRecordId??""))||refs.has(field(r,"releaseReference").toUpperCase()),cells:r=>[dateOf(r,dayOf),field(r,"recipient"),field(r,"witness"),say("handover",st(r))]},
 ]);
}
