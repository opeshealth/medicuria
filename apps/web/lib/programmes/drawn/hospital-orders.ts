/**
 * A malaria test, treatment plan or severe case is ordered where the hospital orders everything: at the laboratory, on a prescription, or as an
 * admission. The programme line only keeps the reference (programmes-core Registers, step "order"). Here: which list to read for the chosen patient,
 * how its rows read in both languages, and the facts a person writes when a report was sent (step "sent"). Pure, so it is tested without a browser.
 */
import type {Raw} from "./connectors.ts";
import type {Field} from "./spec.generated.ts";

type Lang="en"|"fr";
const str=(v:unknown)=>typeof v==="string"?v:typeof v==="number"?String(v):"";
const obj=(v:unknown)=>(v&&typeof v==="object"&&!Array.isArray(v)?v:{}) as Raw;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export type OrderKind="test"|"medicine"|"stay";
const KINDS:Record<string,OrderKind>={mtest:"test",plan:"medicine",severe:"stay"};
export const orderKindOf=(screen:string):OrderKind|null=>KINDS[screen]??null;

/** The list the owner of the order already gives for one patient. */
export const orderList=(kind:OrderKind,patient:string)=>({
 test:"/api/lab/proxy/patients/"+patient+"/orders",
 medicine:"/api/medication/proxy/patientOrders/"+patient,
 stay:"/api/beds/proxy/encounter-worklist-patient/"+patient}[kind]);

export type OrderRow={id:string;what:string;at:string};
const GONE=/CANCEL|REJECT|ENTERED_IN_ERROR|DRAFT/i;
/** The rows a person may choose, newest first. `testName` puts the laboratory's test names in words. Null: the answer is not a list. */
export function orderRows(kind:OrderKind,body:unknown,testName:(row:Raw)=>string):OrderRow[]|null{
 const b=obj(body),list=Array.isArray(body)?body:[b.items,b.orders].find(Array.isArray) as unknown[]|undefined;
 if(!list)return null;
 return list.map(obj).filter(r=>!GONE.test(str(r.status))).map(r=>{
  if(kind==="test")return {id:str(r.orderId),what:testName(r),at:str(r.requestedAt)};
  if(kind==="stay")return {id:str(r.encounterId),what:"",at:str(r.startedAt)};
  const named=obj(obj(r.fhir).medicationReference);
  return {id:str(r.orderId)||str(r.id),what:str(r.medication)||str(named.display),at:str(r.signedAt)||str(r.updatedAt)};
 }).filter(r=>UUID.test(r.id)).sort((a,b)=>b.at.localeCompare(a.at));
}

export const ORDER_WORDS:Record<OrderKind,Record<Lang,{label:string;none:string;denied:string;go:string;missing:string;kept:string;add:string}>>={
 test:{en:{label:"Laboratory order",none:"No laboratory order for this patient yet. Order the test in the patient record, or ask the doctor.",denied:"Your job does not order laboratory tests. Ask the doctor to order it; this line waits for the order.",go:"Open the record to order",missing:"Not ordered yet",kept:"Ordered at the laboratory",add:"Choose the order"},
  fr:{label:"Demande au laboratoire",none:"Pas encore de demande d’analyse pour ce patient. Demandez l’analyse dans le dossier du patient, ou demandez au médecin.",denied:"Votre poste ne demande pas d’analyses. Demandez au médecin de la prescrire ; cette ligne attend la demande.",go:"Ouvrir le dossier pour demander",missing:"Pas encore demandé",kept:"Demandé au laboratoire",add:"Choisir la demande"}},
 medicine:{en:{label:"Prescription",none:"No prescription for this patient yet. Prescribe in the patient record, or ask the doctor.",denied:"Your job does not prescribe. Ask the doctor to prescribe; this line waits for the prescription.",go:"Open the record to prescribe",missing:"Not prescribed yet",kept:"Prescribed",add:"Choose the prescription"},
  fr:{label:"Prescription",none:"Pas encore de prescription pour ce patient. Prescrivez dans le dossier du patient, ou demandez au médecin.",denied:"Votre poste ne prescrit pas. Demandez au médecin de prescrire ; cette ligne attend la prescription.",go:"Ouvrir le dossier pour prescrire",missing:"Pas encore prescrit",kept:"Prescrit",add:"Choisir la prescription"}},
 stay:{en:{label:"Visit or stay",none:"No visit or stay for this patient yet. Admit in the patient record, or ask the doctor.",denied:"Your job does not admit patients. Ask the doctor to admit; this line waits for the admission.",go:"Open the record to admit",missing:"Not admitted yet",kept:"Visit or stay chosen",add:"Choose the stay"},
  fr:{label:"Visite ou séjour",none:"Pas encore de visite ni de séjour pour ce patient. Admettez dans le dossier du patient, ou demandez au médecin.",denied:"Votre poste n’admet pas de patients. Demandez au médecin d’admettre ; cette ligne attend l’admission.",go:"Ouvrir le dossier pour admettre",missing:"Pas encore admis",kept:"Visite ou séjour choisi",add:"Choisir le séjour"}}
};

/** The three facts of a report that a person sent: nothing leaves the hospital from these pages. */
export const SENT_FIELDS:Field[]=[
 {k:"sentBy",en:"Sent by",fr:"Envoyé par",type:"text",opts:[],req:true},
 {k:"sentOn",en:"Sent on",fr:"Envoyé le",type:"date",opts:[],req:true},
 {k:"sentWay",en:"How",fr:"Par quel moyen",type:"select",opts:["On paper|Sur papier","By telephone|Par téléphone","By message|Par message","By e-mail|Par courriel","On the ministry’s website|Sur le site du ministère"],req:true}];
const WAYS=["PAPER","PHONE","MESSAGE","EMAIL","ONLINE"];
/** What the step "sent" adds to its body; null while a fact is missing. */
export function sentBody(v:Record<string,string>):{sentBy:string;sentOn:string;sentWay:string}|null{
 const way=WAYS[SENT_FIELDS[2].opts.indexOf(v.sentWay??"")];
 return v.sentBy?.trim()&&v.sentOn&&way?{sentBy:v.sentBy.trim(),sentOn:v.sentOn,sentWay:way}:null;
}
/** Who sent it, when and how, as [name, day, way in both languages]; null when nobody has written it. */
export function sentOf(raw:Raw):[string,string,string]|null{
 const way=str(raw.sentWay??raw.drawnSentWay);
 return way?[str(raw.sentBy??raw.drawnSentBy),str(raw.sentOn??raw.drawnSentOn).slice(0,10),SENT_FIELDS[2].opts[WAYS.indexOf(way)]??way]:null;
}
/** The drawn fields that name a patient: they are chosen from the patient search, never typed. */
export const isPatientField=(f:Field)=>f.en==="Patient record";
