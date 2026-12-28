"use client";
/**
 * The drawing's one dispense drawer (5-pharmacy.html, dispense()): "Give medicine", "Second check" or "Hand over", by where the prescription
 * stands. Every step is the pharmacy service's own command (the same routes as lib/pharmacy/dispense-in-one.mjs); the service may refuse
 * any of them and the refusal is shown on the drawer's error line. Safety stays on: the allergy read, the drug interaction screening and its
 * review (recorded before the release is requested), the controlled-medicine witness, and a different person for the second check.
 * An approved change of medicine is the one given: its product and its approval go with the reservation. A controlled medicine (or every one,
 * hospital setting SECOND_CHECK_SCOPE) stops for a second, different person, whom the service enforces; the others go straight to the hand-over, as drawn.
 * "Change medicine", "Ask the doctor", "Put on hold" and "Release reserved stock" are their own drawers, as drawn; the page that holds this drawer opens them.
 * Allergies that could not be read are checked by the person who gives the medicine, who ticks it; a changed medicine has its own allergy and
 * interaction check, read and answered here. The service asks for both again before the release; neither needs a second person.
 * An allergy on record holds the medicine until a person writes why it is given (hospital setting ALLERGY_HOLD, on by default); the reason is an audited note.
 */
import {createContext,useContext,useEffect,useRef,useState} from "react";
import {AlertTriangle,Banknote,CircleCheck,CircleSlash,FileText,Info,MessageCircleQuestion,Package,PauseCircle,Play,Printer,Replace,Send,ShieldCheck,Undo2,Users} from "lucide-react";
import {usePatientAllergyStatus} from "../../../lib/allergies/use-patient-allergy";
import {allergyGapWords,allergyWords} from "../../../lib/allergies/allergy-reading.mjs";
import {medicationCall} from "../../../lib/medication/client";
import {newDoseWords} from "../../../lib/pharmacy/changed-medicine.mjs";
import {isControlledName} from "../../../lib/pharmacy/controlled-names.mjs";
import {INTERACTION_ACK,type InteractionScreen} from "../../medication/InteractionPanel";
import {stateLabel,serverMessage} from "../../../lib/clinical/server-message";
import {uuidV4} from "../../../lib/uuid";
import {isBatchOf,mayBeBatchOf} from "../../../lib/pharmacy/medicine-codes.mjs";
import {usableBatch} from "../../record-detail/medicine-links.mjs";
import {allergyNotRead,releaseBody,substituteProblem,type SubstituteCheck} from "../../../lib/pharmacy/release-checks.mjs";
import {isExpired} from "../../../lib/pharmacy/expired-stock.mjs";
import {otherRuleWords,otherUnitWords,sameUnit} from "../../../lib/pharmacy/quantity-words.mjs";
import {PAYMENT_REFUSALS,paymentKind} from "../../../lib/payment-state";
import {WITNESS_WORDS} from "../../../lib/pharmacy/witness-words.mjs";
import {useCurrentStaff} from "../../app-shell/CurrentStaff";
import {FirstDayLink} from "../../facility-configuration/FirstDayLink";
import {controlOf} from "../../../lib/pharmacy/medicine-control.mjs";
import {staffName,useStaffNames} from "../../notes/use-staff-names";
import {facilityToday} from "../../../lib/facility-profile";
import {B,Check,Field,Note,Ok,PaymentTag,Tag,css,isId,s,monthYear,qty as num,useIo,useRead,useSay,type Row} from "./kit";
import {PhoneInput} from "../../ui/PhoneInput";
import {boxesToGive,receiverOf} from "./next-step";
import {DocPreview} from "./prints";
import {priorityOf,stageOf,statusOf,usePatientName,word,type MedicineNames} from "./data";
import {tooLong} from "../../../lib/clinical/kept-text.mjs";
import {askClearNumber} from "../../../lib/clear-number";
import {ageWords,doseLine,doseParts,pregnancyWords,splitOverBatches,stillToGive} from "../../../lib/pharmacy/dose-line.mjs";

type Config=Row[];
/** The viewer dispenses as a pharmacy technician, not as a pharmacist. It only words the screen: the service recognises and refuses by itself. */
export const PharmacyTechnician=createContext(false);
/** Codes of one hospital list in use (pharmacy settings); null while unread. */
export function codesOf(v:Config|null|"failed",key="DEFAULT"):string[]|null{
 if(!Array.isArray(v))return null;const body=v.find(r=>r.status==="ACTIVE"&&r.configKey===key)?.body;
 try{const x=(typeof body==="string"?JSON.parse(body):body) as {codes?:unknown}|undefined;return Array.isArray(x?.codes)?x.codes.map(String):[];}catch{return [];}
}
/** A yes/no rule of kind DISPENSING; `fallback` applies until the hospital has approved a version. */
export function ruleOf(v:Config|null|"failed",key:string,fallback:boolean):boolean{
 const body=Array.isArray(v)?v.find(r=>r.status==="ACTIVE"&&r.configKey===key)?.body:undefined;
 try{const x=(typeof body==="string"?JSON.parse(body):body) as {required?:unknown}|undefined;return typeof x?.required==="boolean"?x.required:fallback;}catch{return fallback;}
}
/** The side steps the drawing opens in their own drawer. */
export type CareKind="ask"|"hold"|"subst"|"release"|"notsupplied";
/** The start of the note that says why a medicine was given although an allergy is on record: the second person reads it. */
const ALLERGY_NOTE="Allergy on record / Allergie connue";
/** Refusals of this drawer that need the pharmacy's own words; the rest use the shared ones. */
const OWN:Record<string,[string,string]>={...WITNESS_WORDS,...PAYMENT_REFUSALS,
 // Refusals the counter meets on an ordinary day: each says what to do next instead of a support code.
 release_ticket_expired:["Too much time passed since this medicine was prepared. Press Release reserved stock, then give the medicine again from the queue.","Trop de temps a passé depuis la préparation. Appuyez sur Libérer le stock réservé, puis remettez le médicament depuis la file."],
 ticket_already_issued:["This medicine was already sent for release. Close and open it again from the queue.","Ce médicament a déjà été envoyé pour libération. Fermez et rouvrez-le depuis la file."],
 release_outcome_unknown:["The medication service did not answer. Do not hand over. Close, then open it again from the queue.","Le service des médicaments n’a pas répondu. Ne remettez pas. Fermez, puis rouvrez-le depuis la file."],
 release_decision_mismatch:["The answer does not belong to this medicine. Do not hand it over. It stands under Exceptions.","La réponse ne concerne pas ce médicament. Ne le remettez pas. Il figure dans Exceptions."],
 release_authorization_required:["This medicine is not released yet. Close and open it again from the queue.","Ce médicament n’est pas encore libéré. Fermez et rouvrez-le depuis la file."],
 already_handed_over:["This medicine was already handed over. Do not give it a second time.","Ce médicament a déjà été remis. Ne le remettez pas une seconde fois."],
 invalid_transition:["Somebody has already gone on with this. Close and open it again to see where it stands.","Quelqu’un a déjà poursuivi cette étape. Fermez et rouvrez pour voir où elle en est."],
 order_on_hold:["This prescription is on hold. Remove the hold first.","Cette ordonnance est en attente. Levez d’abord l’attente."],
 // An earlier check that nobody finished keeps its quantity at the prescribing service until it runs out (hospital setting, often an hour).
 release_quantity_exceeded:["An earlier check of this medicine is still open, although its stock was freed. It closes by itself. The stock is reserved: try again later, or call the doctor if the patient cannot wait.","Un contrôle précédent de ce médicament est encore ouvert, bien que son stock ait été libéré. Il se ferme tout seul. Le stock est réservé : réessayez plus tard, ou appelez le médecin si le patient ne peut pas attendre."],
 order_quantity_exceeded:["This is more than what is still to give. Close and open it again from the queue.","C’est plus que ce qui reste à remettre. Fermez et rouvrez depuis la file."],
 dispense_limit_exceeded:["This is more than is allowed for this medicine. Write a smaller quantity.","C’est plus que ce qui est autorisé pour ce médicament. Écrivez une quantité plus petite."],
 fefo_batch_insufficient:["The batch that expires first does not hold enough any more. Close and open it again from the queue.","Le lot qui périme en premier n’en contient plus assez. Fermez et rouvrez depuis la file."],
 no_eligible_stock:["No usable stock of this medicine is left in this place.","Il ne reste aucun stock utilisable de ce médicament à cet endroit."],
 unit_mismatch:["The unit does not match the prescription. Ask a pharmacist.","L’unité ne correspond pas à l’ordonnance. Demandez à un pharmacien."],
 physical_outcome_required:["Say whether it was handed over or not handed over.","Dites s’il a été remis ou non remis."],
 unresolved_exception:["A problem is still open for this medicine. Settle it under Exceptions first.","Un problème est encore ouvert pour ce médicament. Réglez-le d’abord dans Exceptions."],
 insufficient_unreserved_stock:["Not enough free stock: the rest is reserved for patients or already gone.","Stock libre insuffisant : le reste est réservé à des patients ou déjà sorti."],
 recipient_name_required:["Write the name of the person who collects the medicine.","Écrivez le nom de la personne qui retire le médicament."],
 release_reason_required:["Write why the stock is released.","Écrivez pourquoi le stock est libéré."],
 reservation_open:["Stock is still reserved for this prescription. Release it first.","Du stock est encore réservé pour cette ordonnance. Libérez-le d’abord."],
 order_cancelled_by_pharmacy:["The pharmacy cancelled this prescription. Nothing more is given until the doctor sends a new version.","La pharmacie a annulé cette ordonnance. Plus rien n’est remis avant une nouvelle version du médecin."],
 already_supplied:["The whole quantity was already given.","La quantité entière a déjà été remise."],
 already_recorded:["This was already recorded.","Ceci a déjà été enregistré."],
 not_handed_over:["This medicine was not handed over.","Ce médicament n’a pas été remis."],
 return_more_than_given:["This is more than what was given and not yet returned.","C’est plus que ce qui a été remis et pas encore rendu."],
 return_details_required:["Choose the patient and the condition of the medicine.","Choisissez le patient et l’état du médicament."],
 return_not_for_stock:["A damaged medicine, or one whose storage is not known, never goes back in stock.","Un médicament abîmé, ou dont la conservation est inconnue, ne retourne jamais en stock."],
 return_batch_mismatch:["This batch is not the one that was given.","Ce lot n’est pas celui qui a été remis."],
 release_approver_must_be_independent:["The person who prepared this medicine cannot check it. A different person must do it.","La personne qui a préparé ce médicament ne peut pas le contrôler. Une autre personne doit le faire."],
 outcome_unknown_use_status_lookup:["The release answer was lost. Look up its status under Exceptions first.","La réponse de libération a été perdue. Consultez d’abord son état dans Exceptions."],
 batch_recalled:["This batch was recalled. Do not hand it over. Record it as not handed over under Exceptions, then prepare another batch.","Ce lot a été rappelé. Ne le remettez pas. Consignez-le comme non remis dans Exceptions, puis préparez un autre lot."],
 batch_quarantined:["This batch is on hold. Do not hand it over until the hold is lifted, or prepare another batch.","Ce lot est mis en attente. Ne le remettez pas avant la levée de l’attente, ou préparez un autre lot."],
 batch_expired:["This batch has expired. Do not hand it over. Record it as not handed over under Exceptions, then prepare another batch.","Ce lot est périmé. Ne le remettez pas. Consignez-le comme non remis dans Exceptions, puis préparez un autre lot."],
 stop_requested:["The doctor asked to stop this prescription. It cannot be handed over.","Le médecin a demandé l’arrêt de cette ordonnance. Elle ne peut pas être remise."],
 medicine_code_ambiguous:["This product code names more than one medicine. Choose the exact medicine. For stock already saved with this code, ask the pharmacist to check the box and register it again under the exact medicine.","Ce code produit désigne plusieurs médicaments. Choisissez le médicament exact. Pour un stock déjà enregistré sous ce code, demandez au pharmacien de vérifier la boîte et de l’enregistrer à nouveau sous le médicament exact."],
 medicines_list_unavailable:["The medicines list could not be read, so the medicine of an older batch could not be checked. Try again in a moment.","La liste des médicaments n’a pas pu être lue ; le médicament d’un ancien lot n’a pas pu être vérifié. Réessayez dans un instant."],
 substitution_dose_required:["The dose and the quantity of the new medicine are missing. Open Change medicine and propose it again with both.","La dose et la quantité du nouveau médicament manquent. Ouvrez Changer de médicament et proposez-le de nouveau avec les deux."],
 controlled_by_name:["This medicine is always controlled. It cannot be written as not controlled.","Ce médicament est toujours contrôlé. Il ne peut pas être noté comme non contrôlé."],
 substitution_same_product:["This is the prescribed medicine. Choose a different one.","C’est le médicament prescrit. Choisissez-en un autre."],
 patient_deceased:["This patient is recorded as deceased. Nothing is released or handed over.","Ce patient est enregistré comme décédé. Rien n’est délivré ni remis."],
 // Set-up that a new hospital has not done yet: what is missing, and who puts it right.
 product_control_not_configured:["This medicine is not classified yet (controlled or not, largest quantity, unit), so it cannot be given. A pharmacist proposes it under First-day clinical set-up and a second authorised person approves it.","Ce médicament n’est pas encore classé (contrôlé ou non, quantité maximale, unité) ; il ne peut donc pas être remis. Un pharmacien le propose dans Mise en service clinique et une seconde personne autorisée l’approuve."],
 preparation_checks_not_configured:["The preparation checks are not set up yet. A pharmacist proposes them under First-day clinical set-up and a second authorised person approves them.","Les contrôles de préparation ne sont pas encore définis. Un pharmacien les propose dans Mise en service clinique et une seconde personne autorisée les approuve."],
 recipient_checks_not_configured:["The identity checks for the hand-over are not set up yet. A pharmacist proposes them under First-day clinical set-up and a second authorised person approves them.","Les vérifications d’identité pour la remise ne sont pas encore définies. Un pharmacien les propose dans Mise en service clinique et une seconde personne autorisée les approuve."],
 recipient_check_not_configured:["This identity check is not in the hospital’s list. Choose one from the list.","Cette vérification d’identité n’est pas dans la liste de l’hôpital. Choisissez-en une dans la liste."],
 movement_reasons_not_configured:["The reasons for this stock movement are not set up yet. A pharmacist proposes them under First-day clinical set-up and a second authorised person approves them.","Les motifs de ce mouvement de stock ne sont pas encore définis. Un pharmacien les propose dans Mise en service clinique et une seconde personne autorisée les approuve."],
 reason_not_configured:["This reason is not in the hospital’s list in use. Choose one from the list, or a pharmacist proposes it under Settings.","Ce motif n’est pas dans la liste en vigueur de l’hôpital. Choisissez-en un dans la liste, ou un pharmacien le propose dans Réglages."],
 facility_zone_not_configured:["The hospital’s time zone is not set, so the pharmacy cannot tell today’s date. An administrator sets it in the hospital settings.","Le fuseau horaire de l’hôpital n’est pas défini ; la pharmacie ne peut pas connaître la date du jour. Un administrateur le définit dans les paramètres de l’hôpital."],
 order_not_active:["The doctor stopped or changed this prescription. Reload the queue.","Le médecin a arrêté ou modifié cette ordonnance. Rechargez la file."],
};
export const refusalWords=(e:string,lang:"en"|"fr")=>OWN[e]?.[lang==="fr"?1:0]??serverMessage(e,lang);
/** The drawn reasons for giving less, by the service's code. */
const LESS:Record<string,[string,string]>={ALLERGY_DOCTOR_ASKED:["Allergy, doctor asked","Allergie, le médecin a demandé"],LOW_STOCK:["Low stock","Stock bas"],PATIENT_ASKED_PART:["Patient asked for part","Le patient n’en veut qu’une partie"],DOCTOR_CHANGED:["Doctor changed it","Le médecin a changé"]};
const QTY=/^[0-9]{1,14}([.][0-9]{1,4})?$/;

/** The patient in a drawer's title: the name appears there as soon as it is read. */
export function PatientOf({r}:{r:Row}){const {lang}=useSay();return <>{usePatientName(r,lang).title}</>;}

/** The question is saved but its message has not reached the doctor: say so, and send it again. */
function TellDoctor({id}:{id:string}){
 const {say}=useSay();const {post,busy}=useIo();const [state,setState]=useState("");
 if(state==="told")return <><br/>{say("The doctor has the message now.","Le médecin a maintenant le message.")}</>;
 return <><br/><span role="status">{state==="failed"?say("The message still did not leave. Call the doctor.","Le message n’est toujours pas parti. Appelez le médecin."):say("The doctor has not been told yet.","Le médecin n’a pas encore été prévenu.")}</span> <B icon={Send} off={busy&&say("Working…","En cours…")} onClick={()=>void post("questions/"+id.toLowerCase()+"/tell-doctor",{}).then(r=>setState(r.ok&&r.data?.doctorTold===true?"told":"failed"))}>{say("Tell the doctor","Prévenir le médecin")}</B></>;
}

/**
 * One prescription from check to handover: verify, prepare, second check, hand over. After each step the state is read again from the service, so a
 * repeat goes on where it stopped. Nothing can be done while the patient has no name here.
 */
export function DispenseDrawer({row,med,onDone,onLabel,onCare}:{row:Row;med:MedicineNames;onDone:(msg:string,/** Everything is ready: the hand-over of this same prescription may open at once. */handOverNow?:boolean)=>void;onLabel:(dispenseId:string)=>void;onCare:(kind:CareKind)=>void}){
 const {lang,say}=useSay();const {get,post,busy}=useIo();const technician=useContext(PharmacyTechnician);
 // Nothing is given, checked or handed over while the patient has no name on this drawer.
 const {title:patient,hold:nameHold}=usePatientName(row,lang);
 // A prescription recorded as "not supplied" can still be supplied: it starts again like a new one.
 const at=stageOf(row),stage=at==="Not supplied"?"To verify":at,orderRef=s(row.orderRef).toLowerCase();
 const me=useCurrentStaff(),staff=useStaffNames();
 const stock=useRead<Row[]>("stock");
 const prep=codesOf(useRead<Config>("config/PREPARATION_CHECKS"));
 const checks=codesOf(useRead<Config>("config/RECIPIENT_CHECKS"));
 const rules=useRead<Config>("config/DISPENSING"),controls=useRead<Config>("config/PRODUCT_CONTROL");
 const dispenseId=isId(row.latestDispenseId)?s(row.latestDispenseId).toLowerCase():"";
 const d=useRead<Row>(dispenseId?"dispenses/"+dispenseId:null);
 const disp=d&&d!=="failed"?d:null;
 // Stock is reserved already: the box and the quantity are the reserved ones. The free stock says nothing about them: it may be empty, or another batch.
 const reserved=stage!=="To verify";
 const parts=useRead<Row[]>(stage==="Ready to hand over"&&isId(orderRef)?"orders/"+orderRef+"/dispenses":null);
 const boxes=boxesToGive(disp,parts,orderRef);
 // What is given: before the reservation the approved change of medicine when there is one, afterwards the medicine that was reserved.
 const swapId=isId(row.approvedSubstitutionId)&&s(row.approvedSubstituteCode)?s(row.approvedSubstitutionId).toLowerCase():"";
 const prescribed=s(row.productCode),product=stage==="To verify"?(swapId?s(row.approvedSubstituteCode):prescribed):s(disp?.productCode)||prescribed;
 // The check of the changed medicine, made by the pharmacy service; read again when the service says that the result is a new one.
 const changeId=stage==="To verify"?swapId:isId(disp?.substitutionId)?s(disp?.substitutionId).toLowerCase():"";
 const [subRead,setSubRead]=useState(0),[subSeen,setSubSeen]=useState(""),[subReason,setSubReason]=useState("");
 const subCheck=useRead<SubstituteCheck>(changeId&&(stage==="To verify"||stage==="To prepare")?"substitutions/"+changeId+"/safety-check":null,subRead);
 const sub=subCheck&&subCheck!=="failed"?subCheck:null;
 // The questions of this prescription, so the doctor's answer is read before the medicine is given.
 const care=useRead<Row>(isId(orderRef)?"orders/"+orderRef+"/care":null);
 const questions=care&&care!=="failed"&&Array.isArray(care.questions)?care.questions as Row[]:[];
 // The dispense made in this drawer: pressing the button again after a refusal continues it instead of reserving twice.
 const made=useRef<string[]>([]),plan=useRef<{location:string;quantity:string}[]|null>(null),restLater=useRef(false);
 const allergy=usePatientAllergyStatus(s(row.patientRef)||null,lang);
 // The service reads the allergies by itself: its refusal shows the tick also when this screen could read them.
 const [unreadThere,setUnreadThere]=useState(false),[allergyAsked,setAllergyAsked]=useState(false);
 const allergyTick=!technician&&(stage==="To verify"||stage==="To prepare")&&(unreadThere||allergyNotRead(allergy));
 const [screen,setScreen]=useState<InteractionScreen|null|"failed">(null);
 useEffect(()=>{if(!isId(orderRef))return;let live=true;void medicationCall<InteractionScreen>("GET","interactionScreen/"+orderRef).then(r=>{if(live)setScreen(r.ok?r.data:"failed");});return()=>{live=false;};},[orderRef]);
 // The drawing's first line (age, sex, prescriber) and the instructions on the slip: from the patient registry and the prescription itself.
 const [person,setPerson]=useState<Row|null|"failed">(null),[rx,setRx]=useState<Row|null>(null),[rxFailed,setRxFailed]=useState(false);
 useEffect(()=>{const id=s(row.patientRef).toLowerCase();setPerson(null);if(!isId(id))return;let live=true;void fetch("/api/registry/proxy/read/"+id,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}}).then(async r=>{const v=r.ok?await r.json() as Row:null;if(live)setPerson(v&&typeof v==="object"?v:"failed");}).catch(()=>{if(live)setPerson("failed");});return()=>{live=false;};},[row.patientRef]);
 useEffect(()=>{setRx(null);if(!isId(orderRef))return;let live=true;void medicationCall<Row>("GET","prescription/"+orderRef).then(r=>{if(!live)return;if(r.ok&&r.data)setRx(r.data);else setRxFailed(true);});return()=>{live=false;};},[orderRef]);
 const personRead=person==="failed"?null:person;
 const age=ageWords(personRead?.dateOfBirth,facilityToday(),personRead?.estimatedAgeYears,lang);
 const sexCode=s(personRead?.administrativeSex),sex=!personRead?"—":sexCode==="male"?say("Male","Masculin"):sexCode==="female"?say("Female","Féminin"):say("Not recorded","Non enregistré");
 const [err,setErr]=useState("");
 const [allergyWhy,setAllergyWhy]=useState("");const allergyNoted=useRef("");
 // A part may have been given before: what is asked now is the rest.
 // For an approved change it is the rest of the quantity written with the new medicine, never the prescribed number.
 const owed=stage==="To verify"?(swapId?stillToGive(row.approvedQuantity,row.approvedSuppliedQuantity):stillToGive(row.quantity,row.suppliedQuantity)):num(row.quantity);
 const changedDose=stage==="To verify"?newDoseWords(swapId?row:null,lang):newDoseWords(disp,lang);
 const [qty,setQty]=useState(num(owed)),[picked,setPicked]=useState<string[]>([]),[ackInt,setAckInt]=useState(false),[reason,setReason]=useState("");
 const [who,setWho]=useState(""),[phone,setPhone]=useState("");
 const [toChosen,setTo]=useState<string|null>(null),[idc,setIdc]=useState(""),[wit,setWit]=useState(""),[ack,setAck]=useState(false),[c2,setC2]=useState(false);
 // Payment before the hand-over: the reason when it is given unpaid. The queue already says when payment is missing; the service may say it later.
 const [unpaid,setUnpaid]=useState(row.paymentHolds===true),[unpaidWhy,setUnpaidWhy]=useState("");
 // The second person's PIN is read once from its field and cleared after every try; it is never kept in state.
 const pinRef=useRef<HTMLInputElement>(null);
 const reviewCmd=useRef("");
 const [careMode,setCareMode]=useState<""|"counsel">(""),[careMsg,setCareMsg]=useState(""),[shortReason,setShortReason]=useState(""),[docSlip,setDocSlip]=useState(false);
 const heldActive=s(row.holdStatus)==="ACTIVE";
 // As the service reserves: active, not expired and not reserved. An expired batch is never offered, counted or used for its place.
 const today=facilityToday(),onShelf=(b:Row)=>usableBatch(b,today)&&Number(s(b.available)||"0")>0;
 // The service only gives a batch recorded in the unit of the prescription, so a batch in another unit is neither offered nor counted here.
 const canGive=(b:Row)=>onShelf(b)&&sameUnit(b.unit,row.unit);
 // FEFO: the batch that expires first with stock for this medicine; its location is where the stock is taken from.
 const batches=Array.isArray(stock)?stock.filter(b=>isBatchOf(b,product)&&canGive(b)).sort((a,b)=>(Boolean(b.useFirst)?1:0)-(Boolean(a.useFirst)?1:0)||s(a.expiryDate).localeCompare(s(b.expiryDate))):null;
 const fefo=batches?.[0];
 // Usable stock whose saved code could mean this medicine or another: it is never given on a guess, and the page says why.
 const unclear=!fefo&&Array.isArray(stock)&&stock.some(b=>mayBeBatchOf(b,product)&&canGive(b));
 // Boxes are on the shelf and every one is out of date: said in words, so nobody looks for a fault or gives one of them.
 const onlyExpired=!fefo&&!unclear&&Array.isArray(stock)&&stock.some(b=>isBatchOf(b,product)&&isExpired(b,today)&&Number(s(b.available)||"0")>0);
 // Boxes are on the shelf but were recorded in another unit (tablets, while prescriptions count units): the page says which, and what to do.
 const otherUnit=!fefo&&!unclear&&Array.isArray(stock)?stock.find(b=>isBatchOf(b,product)&&onShelf(b)&&!sameUnit(b.unit,row.unit)):undefined;
 const inStock=batches?batches.reduce((n,b)=>n+Number(s(b.available)||"0"),0):null;
 const refused=(e:string)=>setErr(e==="busy"?"":refusalWords(e,lang));
 const scr=screen&&screen!=="failed"?screen:null;
 const witnessNeeded=Boolean(disp?.witnessRequired);
 // Safety (on by default): any allergy on record holds the medicine, because the system cannot tell which medicines it concerns. The person goes on only with a written reason.
 const allergic=allergy.status==="present",allergyText=allergy.status==="present"?allergy.summary:"",givingNow=stage==="To verify"||stage==="To prepare";
 const allergyHeld=allergic&&givingNow&&(technician||ruleOf(rules,"ALLERGY_HOLD",true)),allergyOpen=!allergyHeld||(!technician&&allergyWhy.trim().length>=3);
 // Setting TECHNICIAN_MAY_DISPENSE, on unless the hospital switched it off.
 const techOff=technician&&!ruleOf(rules,"TECHNICIAN_MAY_DISPENSE",true);
 // Whether a second person must check: the medicine's own rule, the hospital's scope, or what the service stamped on the dispense.
 const control=Array.isArray(controls)?controls.find(r=>r.status==="ACTIVE"&&r.configKey===product)?.body:undefined;
 const controlBodyOf=(()=>{try{return typeof control==="string"?JSON.parse(control) as Row:control as Row|undefined;}catch{return undefined;}})(),controlled=controlBodyOf?.controlled===true||isControlledName(med(product));
 // The rule counts this medicine in another unit than the prescription: the service refuses every batch, so the page names the prescription and not the stock.
 const ruleUnit=s(controlBodyOf?.unit),otherRule=!sameUnit(ruleUnit,row.unit);
 const noStock=otherRule?otherRuleWords(s(row.unit),ruleUnit,lang):otherUnit?otherUnitWords(s(otherUnit.batchNo),s(otherUnit.unit),s(row.unit),lang):onlyExpired?say("Expired stock only. Do not give it.","Stock périmé seulement. Ne le remettez pas."):say("No usable batch in stock","Aucun lot utilisable en stock");
 // The rules of the medicines could not be read: the screen says so instead of leaving the controlled mark out. The service applies the rule by itself.
 const controlUnread=controls==="failed";
 // No rule in force for this medicine, under its entry or its product code: the service refuses to reserve it, so the drawer says it before anybody presses.
 const entry=med.entries.find(e=>e.id.toUpperCase()===product.toUpperCase()||e.code.toUpperCase()===product.toUpperCase());
 const rule=Array.isArray(controls)&&entry?controlOf(controls,entry):null,unclassified=rule?.state==="none";
 // The ward nurse for an admitted patient, the patient for an outpatient, as the medication service says; it can be changed. Not certain, or a controlled or witnessed medicine: it is asked.
 const to=receiverOf(toChosen,Boolean(disp)&&Array.isArray(controls)&&!controlled&&!witnessNeeded,rx?.admitted);
 const twoNeeded=controlled||(codesOf(rules,"SECOND_CHECK_SCOPE")??[]).includes("ALL")||disp?.secondPersonRequired===true;

 // Safety notes, as the drawing places them under the patient line.
 const safety=<>
  {allergy.status==="present"?<Note tone="danger" icon={AlertTriangle}><b>{say("Allergic to ","Allergique à ")}{allergy.summary}.</b> {say(`Check ${med(product)} against it before giving it, or ask the doctor.`,`Vérifiez ${med(product)} avant de le remettre, ou demandez au médecin.`)}</Note>
   :allergy.status==="none"?<Note tone="ok" icon={CircleCheck}>{say("Allergy check: nothing found.","Contrôle des allergies : rien trouvé.")}</Note>
   :<Note tone="warn" icon={AlertTriangle}>{allergyGapWords(allergy.why,lang)+(lang==="fr"?". Vérifiez-les avec le patient avant la remise.":". Check them with the patient before giving.")}</Note>}
  {allergyTick&&<Check label={say("I checked the allergies myself with the patient","J’ai vérifié les allergies moi-même avec le patient")} checked={allergyAsked} onChange={on=>{setAllergyAsked(on);setErr("");}}/>}
  {product!==prescribed&&<Note tone="warn" icon={Replace}><b>{say("Changed medicine: ","Médicament changé : ")}{med(prescribed)} → {med(product)}.</b> {changedDose?say("Dose of the new medicine: ","Dose du nouveau médicament : ")+changedDose+".":say("The dose of the new medicine was not written: propose the change again with its dose.","La dose du nouveau médicament n’a pas été écrite : proposez de nouveau le changement avec sa dose.")}</Note>}
  {changeId&&subCheck==="failed"&&<Note tone="warn" icon={AlertTriangle}>{say("The check of the new medicine could not be read. It cannot be given until it is read. Trying again…","Le contrôle du nouveau médicament n’a pas pu être lu. Il ne peut pas être remis avant sa lecture. Nouvel essai en cours…")}</Note>}
  {sub?.allergyState==="HAS_ALLERGIES"&&<Note tone="danger" icon={AlertTriangle}>{say("This patient has an allergy on record. Read it against the new medicine.","Une allergie est enregistrée pour ce patient. Comparez-la avec le nouveau médicament.")}</Note>}
  {sub?.status==="CLEAR"&&<Note tone="ok" icon={CircleCheck}>{say("New medicine: no interaction found with the patient’s other prescriptions.","Nouveau médicament : aucune interaction trouvée avec les autres ordonnances du patient.")}</Note>}
  {sub?.status==="NOT_CONFIGURED"&&<Note tone="warn" icon={Info}>{say("New medicine: no interaction list in this hospital. Nothing was checked.","Nouveau médicament : aucune liste d’interactions dans cet hôpital. Rien n’a été contrôlé.")}</Note>}
  {sub?.status==="NOT_COMPARABLE"&&<Note tone="warn" icon={Info}>{say("New medicine: not every medicine could be compared with the interaction list. Check it yourself.","Nouveau médicament : tous les médicaments n’ont pas pu être comparés à la liste des interactions. Vérifiez vous-même.")}</Note>}
  {sub?.findings.map((f,i)=><Note key={"sub"+i} tone={f.action==="BLOCK"?"danger":"warn"} icon={AlertTriangle}><b>{med(product)} + {f.with.map(w=>med(w.productCode)).join(", ")}</b>: {stateLabel(f.severity,lang)}.{f.action==="BLOCK"&&<> {refusalWords("substitute_interaction_contraindicated",lang)}</>}</Note>)}
  {sub?.overrideRequired&&!sub.blocked&&!technician&&<Field label={say("Reason to give the new medicine","Motif pour remettre le nouveau médicament")}><select value={subReason} onChange={e=>{setSubReason(e.target.value);setErr("");}}><option value="">{say("Choose…","Choisir…")}</option>{sub.overrideReasonCodes.map(c=><option key={c} value={c}>{stateLabel(c,lang)}</option>)}</select></Field>}
  {sub?.acknowledgementRequired&&!sub.blocked&&<Check label={say("I checked the new medicine for this patient","J’ai vérifié le nouveau médicament pour ce patient")} checked={subSeen===sub.digest} onChange={on=>{setSubSeen(on?sub.digest:"");setErr("");}}/>}
  {row.substitutionWaiting===true&&stage==="To verify"&&<Note icon={Users}>{say("A change of medicine waits for another person’s approval (Medication Review).","Un changement de médicament attend l’approbation d’une autre personne (Revue médicamenteuse).")}</Note>}
  {questions.map(q=><Note key={s(q.questionId)} tone={s(q.status)==="REPLIED"?"ok":"warn"} icon={MessageCircleQuestion}><b>{say("Asked the doctor: ","Demandé au médecin : ")}</b>{s(q.message)}<br/>{s(q.status)==="REPLIED"?<><b>{say("Answer from ","Réponse de ")}{staffName(staff,s(q.repliedBy),lang)}{say(": "," : ")}</b>{s(q.replyText)}</>:<>{say("No answer yet.","Pas encore de réponse.")}{!s(q.doctorToldAt)&&<TellDoctor id={s(q.questionId)}/>}</>}</Note>)}
  {screen==="failed"&&<Note tone="warn" icon={AlertTriangle}>{say("The interaction check could not be read. Nothing can be released until it is read.","Le contrôle des interactions n’a pas pu être lu. Rien ne peut être libéré avant sa lecture.")}</Note>}
  {scr?.status==="NOT_CONFIGURED"&&<Note icon={Info}><b>{say("Interaction:","Interaction :")}</b> {say("not configured in this hospital. Nothing was checked.","non configurée dans cet hôpital. Rien n’a été contrôlé.")}</Note>}
  {scr?.findings.map((f,i)=><Note key={i} tone={scr.blocked?"danger":"warn"} icon={AlertTriangle}><b>{med(prescribed)} + {f.with.map(w=>w.medication).join(", ")}</b>: {stateLabel(f.severity,lang)}.</Note>)}
  {scr&&stage!=="Ready to hand over"&&!scr.pharmacyReview&&(scr.acknowledgementRequired||(scr.status==="FINDINGS"&&!scr.overrideRequired&&!scr.blocked))&&<Check label={say("I reviewed this interaction","J’ai examiné cette interaction")} checked={ackInt} onChange={setAckInt}/>}
  {scr&&!scr.pharmacyReview&&scr.overrideRequired&&<Field label={say("Reason to continue","Motif pour continuer")}><select value={reason} onChange={e=>setReason(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{scr.overrideReasonCodes.map(c=><option key={c} value={c}>{stateLabel(c,lang)}</option>)}</select></Field>}
 </>;
 const review=async()=>{
  if(!scr||scr.status==="CLEAR"||scr.pharmacyReview)return true;
  const body:Record<string,unknown>={commandId:reviewCmd.current||(reviewCmd.current=uuidV4()),ifVersion:scr.orderVersion};
  if(scr.acknowledgementRequired)body.acknowledgement=INTERACTION_ACK;
  if(scr.overrideRequired)body.overrideReasonCode=reason;
  const r=await medicationCall<unknown>("POST","interactionReview/"+orderRef,body);
  if(r.ok)return true;if(r.status!==0&&r.status!==503)reviewCmd.current="";refused(r.error);return false;
 };
 const afterReview=async(id:string)=>{
  // Prescribed -> Checked -> Reserved: reserve stock, record the interaction review, ask for the release, record the preparation checks.
  for(let turn=0;turn<4;turn++){
   const x=await get<Row>("dispenses/"+id);if(!x){refused("unavailable");return false;}
   const st=s(x.status);
   if(st==="PREPARED"||st==="AUTHORIZED")return true;
   if(st==="RESERVED"){if(!await review())return false;const r=await post("dispenses/"+id+"/release-request",releaseBody({allergyRead:allergyTick&&allergyAsked,allergyReason:allergyHeld?allergyWhy:"",substitute:sub,digest:subSeen,reason:subReason}));
    if(!r.ok){
     // The person answers on this drawer and presses the button again: the reservation made is continued, nothing starts over.
     if(r.error==="allergy_unread_not_acknowledged")setUnreadThere(true);
     else if(r.error.startsWith("substitute_"))setSubRead(n=>n+1);
     refused(r.error);return false;
    }continue;}
   if(st==="RELEASE_REQUESTED"){const r=await post("dispenses/"+id+"/preparation",{checks:picked});if(!r.ok){refused(r.error);return false;}continue;}
   refused(st);return false;
  }
  return true;
 };
 // Asks for the release decision and reads it back: the service answers 200 for a refusal by the medication service too, so only AUTHORIZED is "ready".
 const releaseNow=async(id:string)=>{
  const r=await post("dispenses/"+id+"/release-consumption",{});if(!r.ok){refused(r.error);return false;}
  const x=await get<Row>("dispenses/"+id);if(!x){refused("unavailable");return false;}
  if(s(x.status)==="AUTHORIZED")return true;
  setErr(say("The medication service did not release this medicine. Close, then press Review in the queue: it says why, and puts the stock back so that you can start again.","Le service des médicaments n’a pas libéré ce médicament. Fermez, puis appuyez sur Examiner dans la file : le motif y est, et le stock y est remis en rayon pour recommencer."));return false;
 };

 // ---- Give medicine (To verify, To prepare) ----
 const give=async()=>{
  setErr("");
  if(nameHold)return setErr(nameHold);
  if(techOff)return refused("technician_dispensing_off");
  if(allergyHeld&&technician)return refused("allergy_needs_pharmacist");
  if(scr?.blocked)return setErr(say("An interaction on the hospital's list stops this prescription. It cannot be dispensed.","Une interaction de la liste de l’hôpital arrête cette prescription."));
  if(screen==="failed"||!scr)return setErr(say("The interaction check must be read first.","Le contrôle des interactions doit d’abord être lu."));
  if(!scr.pharmacyReview&&scr.status!=="CLEAR"&&(scr.overrideRequired?!reason:!ackInt))return setErr(say("Review the interaction first.","Examinez d’abord l’interaction."));
  if(allergyTick&&!allergyAsked)return setErr(say("The allergies could not be read. Ask the patient, then tick that you checked them.","Les allergies n’ont pas pu être lues. Interrogez le patient, puis cochez que vous les avez vérifiées."));
  if(changeId){
   const left=substituteProblem(subCheck,{digest:subSeen,reason:subReason,technician});
   if(left)return setErr(left==="unread"?say("The check of the new medicine must be read first.","Le contrôle du nouveau médicament doit d’abord être lu."):left==="blocked"?refusalWords("substitute_interaction_contraindicated",lang)
    :left==="pharmacist"?refusalWords("pharmacist_required",lang):left==="reason"?say("Choose the reason to give the new medicine.","Choisissez le motif pour remettre le nouveau médicament."):say("Read the check of the new medicine, then tick it.","Lisez le contrôle du nouveau médicament, puis cochez-le."));
  }
  // The quantity and its reason were settled when the stock was reserved: a prescription taken up again only goes on.
  const unclear=reserved?null:askClearNumber(qty,lang==="fr");if(unclear)return setErr(unclear);
  if(!reserved&&(!QTY.test(qty)||Number(qty)<=0||(inStock!==null&&Number(qty)>inStock)||Number(qty)>Number(owed||qty)))return setErr(say("Quantities must be whole numbers, not above what was asked or what is in stock.","Les quantités ne doivent dépasser ni la demande ni le stock."));
  if(allergic&&!allergyOpen)return setErr(say("Held: allergy. Write why it can be given, or ask the doctor.","Retenu : allergie. Écrivez pourquoi il peut être remis, ou demandez au médecin."));
  if(!reserved&&Number(qty)<Number(owed||qty)&&!shortReason&&ruleOf(rules,"PARTIAL_REASON_REQUIRED",true))return setErr(say("Choose the reason if you give less.","Choisissez le motif si vous donnez moins."));
   if(prep&&prep.some(c=>!picked.includes(c)))return setErr(say("Tick the preparation check.","Cochez le contrôle de préparation."));
  // The reason for giving it despite the allergy is written first, once, as an audited note of the prescription; without it nothing is reserved.
  if(allergyHeld&&allergyNoted.current!==allergyWhy.trim()){
   // The note keeps 1000 characters and the reason stands last: too long is refused here, before the note, so the reason is never the part that is lost.
   const note=ALLERGY_NOTE+" ("+allergyText+"): "+med(product)+". "+allergyWhy.trim(),over=say(tooLong("en","Reason",note,1000),tooLong("fr","Motif",note,1000));if(over)return setErr(over);
   const n=await post("orders/"+orderRef+"/notes",{note});
   if(!n.ok)return refused(n.error);allergyNoted.current=allergyWhy.trim();
  }
  if(stage==="To verify"){
   if(!fefo||otherRule)return setErr(noStock);
   // When the first batch does not hold enough, the rest is taken from the next one, one reservation for each batch. A medicine that needs a second
   // person is checked batch by batch: the first part goes now and the rest stays on the waiting list.
   if(!plan.current){
    const parts=splitOverBatches(qty,batches??[]);if(!parts)return setErr(noStock);
    const oneByOne=twoNeeded||controlUnread||rules==="failed";
    restLater.current=oneByOne&&parts.length>1;plan.current=oneByOne?parts.slice(0,1):parts;
   }
   while(made.current.length<plan.current.length){
    const i=made.current.length,part=plan.current[i],last=i===plan.current.length-1&&!restLater.current;
    const r=await post("dispenses",{orderRef,productCode:product,quantity:part.quantity,unit:s(row.unit),locationCode:part.location,substitutionId:swapId||null,partialReasonCode:last?shortReason||null:null,restFollows:!last});
    if(!r.ok){
     // What is reserved already can go on; the part that was refused stays on the waiting list.
     plan.current=i?plan.current.slice(0,i):null;if(!i)return refused(r.error);
     return setErr(refusalWords(r.error,lang)+" "+say("Press again to go on with what is reserved. The rest stays on the list.","Appuyez de nouveau pour continuer avec ce qui est réservé. Le reste demeure dans la liste."));
    }
    // The answer names the supply just made. Only without it the list is asked: a list that could not be read made the next press reserve a second time.
    const own=s(r.data?.dispenseId).toLowerCase(),list=isId(own)?null:await get<Row[]>("orders/"+orderRef+"/dispenses");
    // Only a dispense of this prescription: a list for another order is refused, never acted on.
    const id=isId(own)?own:s((Array.isArray(list)?list:[]).find(x=>x.status==="RESERVED"&&s(x.orderRef).toLowerCase()===orderRef&&!made.current.includes(s(x.dispenseId).toLowerCase()))?.dispenseId).toLowerCase();
    if(!id)return refused("unavailable");
    made.current=[...made.current,id];
   }
  }
  let toCheck=false;
  for(const id of stage==="To verify"?made.current:[dispenseId]){
   if(!await afterReview(id))return;
   // The service says whether this medicine needs a second person. Only its clear "no" goes on to the release here.
   const now=await get<Row>("dispenses/"+id);
   if(now?.secondPersonRequired===false){if(s(now.status)!=="AUTHORIZED"&&!await releaseNow(id))return;}
   else toCheck=true;
  }
  const rest=restLater.current?say(". The rest comes from the next batch and stays on the list",". Le reste vient du lot suivant et demeure dans la liste"):"";
  onDone((toCheck?say("Stock reserved. Sent for second check","Stock réservé. Envoyé au second contrôle"):say("Stock reserved. Ready to hand over","Stock réservé. Prêt à remettre"))+rest,!toCheck);
 };
 // ---- Second check (a different person takes the release decision) ----
 const second=async()=>{
  setErr("");if(nameHold)return setErr(nameHold);if(technician&&twoPeople)return refused("pharmacist_required");if(!c2)return setErr(say("Tick the check.","Cochez le contrôle."));
  if(!dispenseId)return refused("unavailable");
  if(s(disp?.status)==="RELEASE_REQUESTED"){if(!await afterReview(dispenseId))return;}
  if(await releaseNow(dispenseId))onDone(say("Released. Ready to hand over","Libéré. Prêt à remettre"));
 };
 // ---- Hand over ----
 const hand=async()=>{
  setErr("");
  if(nameHold)return setErr(nameHold);
  const pin=pinRef.current?.value??"";
  if(!to||!idc||(witnessNeeded&&(!wit.trim()||!pin))||!ack)return setErr(say("Fill who receives, the identity check"+(witnessNeeded?", the witness with staff ID and PIN":"")+" and tick the instructions.","Indiquez qui reçoit, la vérification d’identité"+(witnessNeeded?", le témoin avec identifiant et PIN":"")+" et cochez les instructions."));
  const other=to!=="The patient",name=who.trim();
  if(unpaidWhy.trim()&&(unpaidWhy.trim().length<3||unpaidWhy.trim().length>400))return setErr(say("Write why it is given unpaid (at least 3 letters).","Écrivez pourquoi il est remis sans paiement (au moins 3 lettres)."));
  if(other&&nameAsked&&name.length<2)return refused("recipient_name_required");
  // A quantity taken from several batches is handed over together: every supply of this prescription that is ready.
  const parts=witnessNeeded?null:await get<Row[]>("orders/"+orderRef+"/dispenses");
  if(!witnessNeeded&&!Array.isArray(parts))return refused("unavailable");
  const others=(parts??[]).filter(x=>s(x.status)==="AUTHORIZED"&&s(x.orderRef).toLowerCase()===orderRef&&s(x.dispenseId).toLowerCase()!==dispenseId&&x.witnessRequired!==true&&x.stopRequested!==true);
  for(const x of [...others,{dispenseId,quantity:s(disp?.quantity)||s(row.quantity)} as Row]){
   const r=await post("dispenses/"+s(x.dispenseId).toLowerCase()+"/handover",{recipientRef:to,recipientCheckCode:idc,quantity:s(x.quantity),instructionsAcknowledged:ack,witnessId:null,
    collectedBy:other?to==="Ward nurse"?"WARD_STAFF":"RELATIVE":"PATIENT",recipientName:other?name||null:null,recipientPhone:other?phone.trim()||null:null,...(unpaidWhy.trim()?{paymentOverrideReason:unpaidWhy.trim()}:{})},witnessNeeded?{witnessStaffId:wit.trim(),witnessPin:pin}:undefined);
   if(pinRef.current)pinRef.current.value="";
   if(!r.ok){if(PAYMENT_REFUSALS[s(r.error)])setUnpaid(true);return refused(r.error);}
  }
  onDone(say("Handed over","Remis"));onLabel(dispenseId);
 };

 // Setting RECIPIENT_NAME_REQUIRED: the name of a person who collects for the patient; for a controlled medicine unless the hospital chose otherwise.
 const nameRule=codesOf(rules,"RECIPIENT_NAME_REQUIRED")?.[0]??"CONTROLLED",nameAsked=nameRule==="ALWAYS"||(nameRule!=="NEVER"&&(controlled||witnessNeeded));
 const second_=stage==="Awaiting second check",ready=stage==="Ready to hand over";
 const pri=priorityOf(row),st=statusOf(row);
 const working=say("Working…","En cours…");
 const asked=Number(owed||"0"),short=allergic||(inStock!==null&&inStock<asked);
 // As prescribed: dose, way, times and days, then why and the weight the dose was worked out for. A part that is missing is said to be missing.
 const dose=doseLine(rx,lang),rxParts=doseParts(rx,lang);
 const doseNote=<p data-testid="rx-dose">{dose?<><b>{dose}</b><br/><small>{say("For: ","Pour : ")}{rxParts.indication||say("reason not stated","motif non précisé")} · {say("Weight: ","Poids : ")}{rxParts.weight||say("not recorded","non enregistré")}</small>{pregnancyWords(rx?.patientState,lang)&&<><br/><b data-pregnancy="">{pregnancyWords(rx?.patientState,lang)}</b></>}</>
  :rxFailed?say("The dose could not be read. Open the prescription before giving.","La dose n’a pas pu être lue. Ouvrez l’ordonnance avant de remettre."):say("Reading the prescription…","Lecture de l’ordonnance…")}</p>;
 // The boxes put aside for this patient, each with its batch: everything that this hand-over gives.
 const reservedLine=<div className={css.line} data-reserved=""><span><b>{med(product)}</b> · {say("asked","demandé")} {num(row.quantity)}{med.packs(product,row.quantity)&&<> · <b>{med.packs(product,row.quantity)}</b></>}
  {boxes.map(b=><small key={s(b.dispenseId)}><br/>{say("Reserved: batch ","Réservé : lot ")}<b>{s(b.batchNo)||"—"}</b> · {say("expires","expire")} {monthYear(b.expiryDate)} · {num(b.quantity)}{boxes.length>1||num(b.quantity)!==num(row.quantity)?med.packs(product,b.quantity)&&<> · <b>{med.packs(product,b.quantity)}</b></>:null}</small>)}
  {!boxes.length&&<small><br/>{d==="failed"||parts==="failed"?say("The reserved batch could not be read. Do not choose a box yet. Trying again…","Le lot réservé n’a pas pu être lu. Ne choisissez pas encore de boîte. Nouvel essai en cours…"):say("Reading the reserved batch…","Lecture du lot réservé…")}</small>}</span>
  <b>{boxes.length?num(boxes.reduce((n,b)=>n+Number(s(b.quantity)||"0"),0)):"—"}</b></div>;
 const line=reserved?reservedLine:<><div className={css.line}><span><b>{med(product)}</b> · {say("asked","demandé")} {num(row.quantity)}{med.packs(product,row.quantity)&&<> · <b>{med.packs(product,row.quantity)}</b></>}{owed!==num(row.quantity)&&<> · <b>{say("still to give","reste à remettre")} {num(owed)}</b></>}<br/><small>{!allergyOpen?say("Held: allergy","Retenu : allergie"):!batches?stock==="failed"?say("The stock could not be read. Trying again…","Le stock n’a pas pu être lu. Nouvel essai en cours…"):say("Reading the stock…","Lecture du stock…"):!fefo?unclear?refusalWords("medicine_code_ambiguous",lang):noStock:say(`Batch ${s(fefo.batchNo)} · expires ${monthYear(fefo.expiryDate)} · ${inStock} in stock (earliest expiry first)`,`Lot ${s(fefo.batchNo)} · expire ${monthYear(fefo.expiryDate)} · ${inStock} en stock (premier périmé, premier sorti)`)}</small></span>
  {!allergyOpen||(!fefo&&batches)?<Tag tone="Held" text={word(lang,"Held")}/>:<label className={css.f} style={{width:96}}>{say("Quantity","Quantité")}<input type="number" min={0} max={inStock===null?asked||undefined:Math.min(asked||inStock,inStock)} value={qty} onChange={e=>setQty(e.target.value)}/></label>}</div>{(allergyOpen&&(fefo||!batches))&&med.packs(product,qty)&&<p role="status" data-pack-words="" style={{margin:"0 0 var(--space-2)",overflowWrap:"anywhere"}}><b>{med.packs(product,qty)}</b></p>}</>;
 const careSubmit=async()=>{
  setErr("");
  if(careMsg.trim().length<3||careMsg.trim().length>200)return setErr(say("Write what to explain (3 to 200 letters).","Écrivez ce qu’il faut expliquer (3 à 200 lettres)."));
  const r=await post("counselling",{patientRef:s(row.patientRef).toLowerCase(),dispenseId:dispenseId||null,topic:careMsg.trim(),note:null});
  if(r.ok)onDone(say("Added to Counselling","Ajouté au Conseil"));else refused(r.error);
 };
 const actions=<><div className={css.bar} style={{marginTop:10}}>
  <B icon={MessageCircleQuestion} onClick={()=>onCare("ask")}>{say("Ask the doctor","Demander au médecin")}</B>
  {stage==="To verify"&&<B icon={CircleSlash} onClick={()=>onCare("notsupplied")}>{say("Not supplied","Non remis")}</B>}
  {second_||ready?<B icon={Undo2} off={busy&&working} onClick={()=>onCare("release")}>{say("Release reserved stock","Libérer le stock réservé")}</B>:<B icon={Replace} onClick={()=>onCare("subst")}>{say("Change medicine","Changer de médicament")}</B>}
  <B icon={heldActive?Play:PauseCircle} onClick={()=>onCare("hold")}>{heldActive?say("Remove hold","Lever l’attente"):say("Put on hold","Mettre en attente")}</B>
  <B icon={FileText} off={nameHold||""} onClick={()=>setDocSlip(true)}>{say("Patient instructions","Consignes au patient")}</B>
  <B icon={MessageCircleQuestion} onClick={()=>{setCareMode(careMode==="counsel"?"":"counsel");setErr("");}}>{say("Counselling needed","Conseil nécessaire")}</B></div>
  {careMode==="counsel"&&<><Field label={say("What to explain","Ce qu’il faut expliquer")}><input value={careMsg} maxLength={200} onChange={e=>{setCareMsg(e.target.value);setErr("");}}/></Field>
   <Ok err={err} icon={Send} off={busy&&working} onClick={()=>void careSubmit()}>{say("Add to Counselling","Ajouter au Conseil")}</Ok></>}</>;
 // The drawn reasons; the hospital's own approved list (setting PARTIAL_REASONS) replaces them. The allergy reason is offered only when there is an allergy, as drawn.
 const own=codesOf(rules,"PARTIAL_REASONS"),lessReasons=(own&&own.length?own:Object.keys(LESS)).filter(v=>v!=="ALLERGY_DOCTOR_ASKED"||allergic);
 let form;
 // Who prepared it, and whether this medicine needs somebody else now. The service refuses the preparer whatever is shown here.
 const preparedBy=s(disp?.preparedBy),twoPeople=disp?.secondPersonRequired!==false,samePerson=twoPeople&&!!me&&preparedBy.toLowerCase()===me.toLowerCase();
 const preparer=preparedBy?samePerson?say("Prepared by you.","Préparé par vous."):say("Prepared by ","Préparé par ")+staffName(staff,preparedBy,lang)+".":say("Prepared at the pharmacy.","Préparé à la pharmacie.");
 // Why it was given although an allergy is on record: the second person reads it before the release.
 const allergyNotes=(Array.isArray(disp?.notes)?disp.notes as Row[]:[]).filter(n=>s(n.note).startsWith(ALLERGY_NOTE));
 if(second_)form=<>
  {allergyNotes.map(n=><Note key={s(n.noteId)} tone="warn" icon={AlertTriangle}>{s(n.note)} · {staffName(staff,s(n.recordedBy),lang)}</Note>)}
  <Note tone={samePerson?"danger":twoPeople?"warn":""} icon={Users}>{preparer} {twoPeople?say("A different person must check before hand over.","Une autre personne doit contrôler avant la remise."):say("This medicine does not need a second person.","Ce médicament n’exige pas de seconde personne.")}</Note>
  <Field label={say("Second person","Seconde personne")}><select disabled aria-describedby="ph-second-why"><option>{say("You (signed in)","Vous (connecté)")}</option></select></Field><span id="ph-second-why" className={css.srOnly}>{say("The person signed in is recorded as the second person; for a medicine that needs two people the service refuses the person who prepared it.","La personne connectée est enregistrée comme seconde personne ; pour un médicament qui exige deux personnes, le service refuse celle qui a préparé.")}</span>
  <Check label={say("Right patient, medicine, dose and expiry checked","Bon patient, médicament, dose et péremption contrôlés")} checked={c2} onChange={setC2}/>
  <Ok err={err} icon={ShieldCheck} off={nameHold||(technician&&twoPeople?say("A pharmacist must check it","Un pharmacien doit le contrôler"):samePerson?say("Another person must check it","Une autre personne doit le contrôler"):busy&&say("Working…","En cours…"))} onClick={()=>void second()}>{say("Release for hand over","Libérer pour la remise")}</Ok></>;
 else if(ready)form=<>
  {/* Payment before the hand-over: the service decides again at that moment, so a payment made meanwhile is seen. */}
  {unpaid&&<><Note tone="warn" icon={Banknote}>{say(...PAYMENT_REFUSALS[paymentKind(row)==="price"?"payment_price_missing":"payment_required"])}</Note>
   <Field label={say("Give it unpaid: write the reason","Remettre sans paiement : écrivez le motif")}><input value={unpaidWhy} maxLength={400} onChange={e=>{setUnpaidWhy(e.target.value);setErr("");}}/></Field></>}
  {rx?.admitted===true&&<p data-ward="">{say("Admitted: ","Hospitalisé : ")}<b>{s(rx.ward)||say("ward not named","service non précisé")}</b></p>}
  <Field label={say("Received by","Reçu par")}><select value={to} onChange={e=>setTo(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{[["The patient","Le patient"],["A relative","Un proche"],["Ward nurse","Infirmier du service"]].map(([en,fr])=><option key={en} value={en}>{say(en,fr)}</option>)}</select></Field>
  {to&&to!=="The patient"&&<><Field label={nameAsked?say("Name of the person who collects *","Nom de la personne qui retire *"):say("Name of the person who collects","Nom de la personne qui retire")}><input value={who} maxLength={120} autoComplete="off" onChange={e=>{setWho(e.target.value);setErr("");}}/></Field>
   {to==="A relative"&&<Field label={say("Phone (if any)","Téléphone (le cas échéant)")}><PhoneInput value={phone} onValueChange={setPhone} maxLength={40}/></Field>}</>}
  <Field label={say("Identity check","Vérification d’identité")}><select value={idc} onChange={e=>setIdc(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{(checks??[]).map(c=><option key={c} value={c}>{stateLabel(c,lang)}</option>)}</select></Field>
  {checks&&!checks.length&&<><Note tone="warn" icon={AlertTriangle}>{refusalWords("recipient_checks_not_configured",lang)}</Note><FirstDayLink lang={lang}/></>}
  {witnessNeeded&&<><Note tone="warn" icon={Users}><b>{say("Witness (controlled medicine)","Témoin (médicament contrôlé)")}.</b> {say("A second nurse, pharmacist or doctor watches and types their own staff ID and PIN.","Un second infirmier, pharmacien ou médecin observe et saisit son propre identifiant et son PIN.")}</Note>
   <Field label={say("Witness staff ID","Identifiant du témoin")}><input id="ph-wit" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={64} value={wit} onChange={e=>{setWit(e.target.value);setErr("");}}/></Field>
   <Field label={say("Witness PIN","PIN du témoin")}><input id="ph-wpin" ref={pinRef} type="password" inputMode="numeric" autoComplete="off" data-lpignore="true" data-1p-ignore="" maxLength={256} defaultValue=""/></Field></>}
  <Check label={say("Instructions explained to the patient","Instructions expliquées au patient")} checked={ack} onChange={setAck}/>
  <Ok err={err} icon={Printer} off={nameHold||(!boxes.length&&say("Wait: the reserved batch is being read.","Attendez : le lot réservé est en cours de lecture."))||(busy&&working)} onClick={()=>void hand()}>{say("Hand over and print label","Remettre et imprimer l’étiquette")}</Ok></>;
 else form=<>
  {allergyHeld&&technician&&<Note tone="danger" icon={AlertTriangle}>{refusalWords("allergy_needs_pharmacist",lang)}</Note>}
  {allergyHeld&&!technician&&<Field label={say("Why it can be given despite the allergy (3 letters or more)","Pourquoi il peut être remis malgré l’allergie (3 lettres ou plus)")}><textarea rows={2} maxLength={600} value={allergyWhy} onChange={e=>{setAllergyWhy(e.target.value);setErr("");}}/></Field>}
  {!reserved&&Number(qty)<asked&&<Field label={short?say("Why not the full quantity","Pourquoi pas la quantité entière"):say("Reason if you give less","Motif si vous donnez moins")}><select value={shortReason} onChange={e=>setShortReason(e.target.value)}><option value="">{say("Choose…","Choisir…")}</option>{lessReasons.map(v=><option key={v} value={v}>{LESS[v]?say(...LESS[v]):stateLabel(v,lang)}</option>)}</select></Field>}
  {(prep??[]).map(c=><Check key={c} label={stateLabel(c,lang)} checked={picked.includes(c)} onChange={on=>setPicked(x=>on?[...x,c]:x.filter(v=>v!==c))}/>)}
  {prep&&!prep.length&&<Note tone="warn" icon={AlertTriangle}>{refusalWords("preparation_checks_not_configured",lang)}</Note>}
  {!reserved&&unclassified&&<Note tone="warn" icon={AlertTriangle}>{refusalWords("product_control_not_configured",lang)}{rule?.waiting&&<> {say("A proposal already waits for approval.","Une proposition attend déjà l’approbation.")}</>}</Note>}
  {((prep&&!prep.length)||(!reserved&&unclassified))&&<FirstDayLink lang={lang}/>}
  {controlUnread&&<Note tone="warn" icon={AlertTriangle}>{say("Whether this is a controlled medicine could not be read. Treat it as one: a second person may be needed. Trying again…","Impossible de lire si ce médicament est contrôlé. Traitez-le comme tel : une seconde personne peut être nécessaire. Nouvel essai en cours…")}</Note>}
  {twoNeeded&&<Note tone="warn" icon={Users}>{controlled?say("Controlled medicine: a second person must check.","Médicament contrôlé : une seconde personne doit contrôler."):say("A second person must check this medicine.","Une seconde personne doit contrôler ce médicament.")}</Note>}
  <Ok err={err} icon={twoNeeded?Users:Package} off={nameHold||(busy||Boolean(scr?.blocked)||(!reserved&&batches!==null&&!fefo)||(!reserved&&otherRule))&&(scr?.blocked?say("An interaction stops this prescription","Une interaction arrête cette prescription"):busy?working:noStock)} onClick={()=>void give()}>{twoNeeded?say("Send for second check","Envoyer au second contrôle"):say("Reserve stock and mark ready","Réserver le stock et marquer prêt")}</Ok></>;
 return <div data-testid="pharmacy-dispense-drawer">
  <p>{s(row.orderRef).slice(0,8).toUpperCase()} · {person==="failed"?say("Age and sex could not be read","L’âge et le sexe n’ont pas pu être lus"):<>{age||say("age not recorded","âge non enregistré")} · {sex}</>} · {isId(rx?.prescriberId)?staffName(staff,s(rx?.prescriberId),lang):"—"} · <Tag tone={pri} text={word(lang,pri)}/> <Tag tone={st} text={word(lang,st)}/>{s(row.paymentState)&&<> <PaymentTag r={row}/></>}</p>
  {techOff&&<Note tone="warn" icon={Users}>{refusalWords("technician_dispensing_off",lang)}</Note>}
  {nameHold&&<div role="status" data-patient-name-hold=""><Note tone="warn" icon={AlertTriangle}>{nameHold}</Note></div>}
  {safety}{line}{doseNote}{actions}{form}
  {docSlip&&<DocPreview docId="slip" lang={lang} onClose={()=>setDocSlip(false)} data={{med,person:()=>patient,today:facilityToday(),rx:{orderRef,patientLine:patient,prescriber:isId(rx?.prescriberId)?staffName(staff,s(rx?.prescriberId),lang):"",allergy:allergyWords(allergy,lang),items:[{medicine:med(product),dose:rxParts.dose,route:rxParts.route,frequency:rxParts.frequency,duration:rxParts.duration,how:rx?[doseLine(rx,"fr"),doseLine(rx,"en")].join(" · "):say("not read","non lu"),quantity:`${num(row.quantity)} ${s(row.unit)}`}]}}}/>}
 </div>;
}
export const drawerTitle=(stage:string,say:(en:string,fr:string)=>string)=>(stage==="Awaiting second check"?say("Second check","Second contrôle"):stage==="Ready to hand over"?say("Hand over","Transmettre"):say("Give medicine","Remettre le médicament"));
