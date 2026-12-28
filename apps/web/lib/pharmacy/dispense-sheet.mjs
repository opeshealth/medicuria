/**
 * The whole prescription of one patient on one screen (owner, 28 December 2026: "we need to simplify prescription dispensing").
 * Every line shows the medicine, the dose in plain words, the quantity and the stock; one press gives a line, one press gives them all.
 *
 * Nothing is decided or skipped here. A line goes the short way only when no safety question is open for it: an allergy on record, an
 * interaction that was found, a controlled medicine, a second person, a change of medicine, a payment that is missing, a question to the
 * doctor and stock taken from two batches all keep their own step-by-step form (components/pharmacy/drawn/dispense.tsx). The short way runs
 * the pharmacy service's own commands in order (reserve, interaction review, release request, preparation checks, release, hand-over); the
 * service may refuse any of them, and then the line stops where it stands.
 */
import {strengthOf,singlesPerDose,singlesNeeded,timesADay,daysOf,packsFor,TIMES_CODES} from "../medication/rx-line.mjs";
import {doseLine} from "./dose-line.mjs";
import {isBatchOf} from "./medicine-codes.mjs";
import {sameUnit} from "./quantity-words.mjs";
import {allergyNotRead} from "./release-checks.mjs";

const text=v=>v===null||v===undefined?"":String(v).trim();
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const QTY=/^[0-9]{1,14}([.][0-9]{1,4})?$/;
/** "500 MG" or {value,unitCode} as [value,unit]; ["",""] when there is no amount. */
function amount(v){
 if(v&&typeof v==="object")return [text(v.value),text(v.unitCode)];
 const m=/^(\d+(?:[.,]\d+)?)(?:\s+(.+))?$/.exec(text(v));
 return m?[m[1].replace(",","."),text(m[2])]:["",""];
}

/**
 * What the queue row itself says: whether this prescription line may open on the one-screen sheet. Anything with an open question (an allergy on
 * record or not read, a missing payment, a change of medicine, a hold, a stop, a question to the doctor) opens its own form instead, as before.
 */
export function sheetFits(row){
 const r=row&&typeof row==="object"?row:{};
 return r.waiting!==false&&r.stopRequested!==true&&!text(r.orderStopId)&&text(r.holdStatus)!=="ACTIVE"
  &&["NO_KNOWN_ALLERGIES","NOT_ASSESSED"].includes(text(r.allergyState))&&r.allergyAfterOrder!==true&&r.paymentHolds!==true
  &&!text(r.approvedSubstitutionId)&&r.substitutionWaiting!==true&&text(r.questionStatus)!=="OPEN"&&!text(r.latestDispenseStatus)&&!text(r.notSuppliedReason);
}

const PARTS=[["morning","afternoon","evening","night"],["matin","midi","soir","coucher"]];
const AT={2:[0,2],3:[0,1,2],4:[0,1,2,3]};
const FRACTION={"0.25":"¼","0.5":"½","0.75":"¾"};
/** 1.5 reads "1½"; a number that is not a count of quarters is written as it is. */
function count(n){
 const whole=Math.floor(n),rest=FRACTION[String(Math.round((n-whole)*100)/100)];
 return rest?(whole?whole+rest:rest):String(n);
}
/**
 * The dose as the person at the counter says it: "1 morning, 1 evening, for 5 days". Only for a dose that is a count of single ones (tablets, or
 * a dose that divides by the strength in the medicine's name) taken one to four times a day; anything else gives "" and the screen shows the
 * prescription's own words (doseLine), which always stand beside these. Arithmetic and words only: nothing is prescribed here.
 */
export function plainDose(rx,medicineName,lang){
 if(!rx||typeof rx!=="object")return "";
 const fr=lang==="fr",[dose,unit]=amount(rx.dose),code=text(rx.frequency).toUpperCase();
 const each=singlesPerDose(dose,unit,strengthOf(medicineName));
 // "Every 8 hours" and "at night" are not "morning, afternoon, evening": only the plain "so many times a day" codes are put in the parts of the day.
 const daily=Object.entries(TIMES_CODES).find(([,codes])=>codes.includes(code)),times=daily?Number(daily[0]):null;
 if(each===null||!times||timesADay(code)!==times)return "";
 const n=count(each),parts=PARTS[fr?1:0];
 const day=times===1?n+(fr?" une fois par jour":" once a day"):AT[times].map(i=>n+" "+parts[i]).join(", ");
 const [d,du]=amount(rx.duration),days=daysOf(d,du);
 const long=days?(fr?`pendant ${days} jour${days>1?"s":""}`:`for ${days} day${days>1?"s":""}`):fr?"durée non précisée":"how long not stated";
 return day+(rx.asNeeded===true?(fr?" si besoin":" as needed"):"")+", "+long;
}
/** The prescription's own words, or what to say while it is not read. */
export function writtenDose(rx,lang){return doseLine(rx,lang)??"";}

/**
 * The single ones the treatment needs and the packs that hold them: "30 single ones for the treatment: 2 packs of 20". Empty when it cannot be
 * worked out from the dose, the times a day and the days. It informs; the quantity to give stays the prescribed one, which the person may change.
 */
export function treatmentNeeds(rx,medicineName,formulation,lang){
 if(!rx||typeof rx!=="object")return "";
 const fr=lang==="fr",[dose,unit]=amount(rx.dose),[d,du]=amount(rx.duration);
 const singles=singlesNeeded({dose,doseUnit:unit,strength:strengthOf(medicineName),frequency:text(rx.frequency),duration:d,durationUnit:du,asNeeded:rx.asNeeded===true});
 if(!singles)return "";
 const p=packsFor(singles,formulation);
 const one=fr?`${singles} à l’unité pour le traitement`:`${singles} single ${singles>1?"ones":"one"} for the treatment`;
 return p?one+(fr?` : ${p.packs} × ${p.size}`:`: ${p.packs} × ${p.size}`):one;
}

/** A batch that may be given today: in use, not out of date, with free stock, recorded in the unit of the prescription. */
function givable(b,unit,today){
 const expiry=text(b?.expiryDate);
 return text(b?.status)==="ACTIVE"&&(!today||!/^\d{4}-\d{2}-\d{2}$/.test(expiry)||expiry>today)&&Number(text(b?.available)||"0")>0&&sameUnit(b?.unit,unit);
}
/** The batches of a medicine that may be given, first to use first (marked "use first", then the earliest expiry), as the service reserves. */
export function batchesFor(stock,productCode,unit,today){
 return (Array.isArray(stock)?stock:[]).filter(b=>isBatchOf(b,productCode)&&givable(b,unit,today))
  .sort((a,b)=>(b.useFirst?1:0)-(a.useFirst?1:0)||text(a.expiryDate).localeCompare(text(b.expiryDate)));
}

/** The interaction screening needs only the person's own "nothing was checked" tick: no list in this hospital, nothing found, no reason asked. */
export function onlyUnchecked(screen){
 return Boolean(screen&&typeof screen==="object"&&!screen.pharmacyReview&&screen.status!=="CLEAR"&&!screen.blocked&&!screen.overrideRequired&&!(Array.isArray(screen.findings)&&screen.findings.length));
}

/**
 * Why a line cannot go the short way, as a code; "" when it can. The order is the order of what matters most to the person.
 * `f`: {nameHold, technicianOff, technician, allergy:{status,why}, allergyHold (true, false, or null while the rule is not read), screen (the
 * interaction screening, null while reading, "failed"), rulesRead, controlled, secondForAll, unclassified, otherRule, stock (null while reading,
 * "failed", or the list), batches (batchesFor), rxRead (true, false while reading, "failed")}.
 */
export function lineBlock(f){
 if(f.nameHold)return "name";
 if(f.technicianOff)return "technician";
 const a=f.allergy??{status:"unknown",why:"reading"};
 if(a.status==="unknown"&&a.why==="reading")return "allergy_reading";
 if(allergyNotRead(a))return "allergy_unread";
 // An allergy on record: the hold (hospital setting ALLERGY_HOLD, on by default) asks for a written reason, on the medicine's own form.
 if(a.status==="present"&&(f.allergyHold!==false||f.technician))return "allergy";
 if(f.screen==="failed")return "interaction_unread";
 if(!f.screen)return "interaction_reading";
 if(f.screen.blocked)return "interaction_stop";
 if(f.screen.overrideRequired&&!f.screen.pharmacyReview)return "interaction";
 if(Array.isArray(f.screen.findings)&&f.screen.findings.length)return "interaction";
 if(!f.rulesRead)return "rules_unread";
 if(f.controlled)return "controlled";
 if(f.secondForAll)return "second_person";
 if(f.unclassified)return "unclassified";
 if(f.rxRead==="failed")return "dose_unread";
 if(!f.rxRead)return "dose_reading";
 if(f.otherRule)return "unit";
 if(f.stock==="failed")return "stock_unread";
 if(!Array.isArray(f.stock))return "stock_reading";
 if(!Array.isArray(f.batches)||!f.batches.length)return "no_stock";
 return "";
}
/** Codes that only wait for a read: the line is not blocked, it is not ready yet. */
export const isWaiting=code=>/_reading$/.test(text(code));

/**
 * What is wrong with the quantity typed on a line, as a code; "" when it can be given. `partialReasonRequired` is the hospital setting
 * PARTIAL_REASON_REQUIRED. Stock taken from two batches keeps the step-by-step form, which reserves batch by batch.
 */
export function quantityProblem({quantity,owed,batches,partialReason,partialReasonRequired}){
 const q=text(quantity),n=Number(q),asked=Number(text(owed)||"0");
 if(!QTY.test(q)||!(n>0))return "quantity";
 if(asked>0&&n>asked)return "too_much";
 const all=(Array.isArray(batches)?batches:[]).reduce((sum,b)=>sum+Number(text(b.available)||"0"),0),first=Number(text(batches?.[0]?.available)||"0");
 if(n>all)return "not_enough";
 if(n>first)return "two_batches";
 if(asked>0&&n<asked&&partialReasonRequired&&!text(partialReason))return "partial_reason";
 return "";
}

const WORDS={
 name:["The patient has no name here yet.","Le patient n’a pas encore de nom ici."],
 technician:["Dispensing by a technician is switched off in this hospital.","La dispensation par un technicien est désactivée dans cet hôpital."],
 allergy_reading:["Reading the allergies…","Lecture des allergies…"],
 allergy_unread:["The allergies could not be read. Ask the patient: step by step.","Les allergies n’ont pas pu être lues. Interrogez le patient : pas à pas."],
 allergy:["Allergy on record: write why it can be given, step by step.","Allergie connue : écrivez pourquoi il peut être remis, pas à pas."],
 interaction_unread:["The interaction check could not be read.","Le contrôle des interactions n’a pas pu être lu."],
 interaction_reading:["Reading the interaction check…","Lecture du contrôle des interactions…"],
 interaction_stop:["An interaction on the hospital’s list stops this medicine.","Une interaction de la liste de l’hôpital arrête ce médicament."],
 interaction:["An interaction was found: review it step by step.","Une interaction a été trouvée : examinez-la pas à pas."],
 rules_unread:["The pharmacy’s rules are not read yet.","Les règles de la pharmacie ne sont pas encore lues."],
 controlled:["Controlled medicine: second person and witness, step by step.","Médicament contrôlé : seconde personne et témoin, pas à pas."],
 second_person:["A second person must check this medicine: step by step.","Une seconde personne doit contrôler ce médicament : pas à pas."],
 unclassified:["This medicine is not classified yet (controlled or not).","Ce médicament n’est pas encore classé (contrôlé ou non)."],
 dose_unread:["The dose could not be read. Open the prescription first.","La dose n’a pas pu être lue. Ouvrez d’abord l’ordonnance."],
 dose_reading:["Reading the prescription…","Lecture de l’ordonnance…"],
 unit:["The prescription is written in another unit than this medicine is counted in.","L’ordonnance est écrite dans une autre unité que celle de ce médicament."],
 stock_unread:["The stock could not be read.","Le stock n’a pas pu être lu."],
 stock_reading:["Reading the stock…","Lecture du stock…"],
 no_stock:["No usable batch in stock.","Aucun lot utilisable en stock."],
 quantity:["Write the quantity as a number above zero.","Écrivez la quantité en chiffres, au-dessus de zéro."],
 too_much:["This is more than what is still to give.","C’est plus que ce qui reste à remettre."],
 not_enough:["Not enough in stock for this quantity.","Stock insuffisant pour cette quantité."],
 two_batches:["The first batch does not hold enough: the rest comes from the next batch, step by step.","Le premier lot n’en contient pas assez : le reste vient du lot suivant, pas à pas."],
 partial_reason:["Choose the reason for giving less.","Choisissez le motif pour donner moins."],
 second_check:["Stock reserved. Sent for second check.","Stock réservé. Envoyé au second contrôle."],
 witness_required:["A witness must sign the hand-over: step by step.","Un témoin doit signer la remise : pas à pas."],
 stop_requested:["The doctor asked to stop this prescription. It cannot be handed over.","Le médecin a demandé l’arrêt de cette ordonnance. Elle ne peut pas être remise."],
 not_released:["The medication service did not release this medicine. Do not hand it over. It stands under Exceptions.","Le service des médicaments n’a pas libéré ce médicament. Ne le remettez pas. Il figure dans Exceptions."],
 unavailable:["The pharmacy service did not answer. Press again: it goes on where it stopped.","Le service de pharmacie n’a pas répondu. Appuyez de nouveau : il reprend où il s’est arrêté."],
};
/** The words of a code of this file; "" for a code that is the service's own refusal (the screen then uses the pharmacy's refusal words). */
export function sheetWords(code,lang){const w=Object.hasOwn(WORDS,text(code))?WORDS[text(code)]:null;return w?w[lang==="fr"?1:0]:"";}

/**
 * Gives one line from the reservation to the hand-over, reading the state before each step, and stops at the first refusal.
 * `io.get(route)` returns the data or null; `io.post(route,body)` returns {ok,error,data}; `io.review()` (only when the screening asks for the
 * person's tick) records the review and returns "" or the refusal.
 * `x`: {dispenseId (to go on after a stop), orderRef, productCode, quantity, unit, locationCode, partialReasonCode, releaseBody, checks, handover}.
 * A medicine that needs a second person or a witness is never released or handed over here: the run stops and says so.
 * Returns {done:true,dispenseId} or {done:false,dispenseId,stoppedAt,reason}; `reason` is a code of this file or the service's refusal.
 */
export async function giveLine(io,x){
 let id=text(x.dispenseId).toLowerCase();
 const order=text(x.orderRef).toLowerCase();
 const stop=(stoppedAt,reason)=>({done:false,dispenseId:id,stoppedAt,reason:text(reason)||"unavailable"});
 if(!id){
  const r=await io.post("dispenses",{orderRef:order,productCode:x.productCode,quantity:text(x.quantity),unit:x.unit,locationCode:x.locationCode,substitutionId:null,partialReasonCode:text(x.partialReasonCode)||null,restFollows:false});
  if(!r?.ok)return stop("dispenses",r?.error);
  id=text(r.data?.dispenseId).toLowerCase();
  if(!ID.test(id)){
   // Only a reservation of this prescription: a list for another order is never acted on.
   const list=await io.get("orders/"+order+"/dispenses");
   id=text((Array.isArray(list)?list:[]).find(d=>d?.status==="RESERVED"&&text(d.orderRef).toLowerCase()===order)?.dispenseId).toLowerCase();
  }
  if(!ID.test(id)){id="";return stop("read","unavailable");}
 }
 let asked="";
 // At most one pass for each state: a service that does not move the dispense forward ends the run instead of repeating a command.
 for(let turn=0;turn<6;turn++){
  const d=await io.get("dispenses/"+id);
  const st=d&&typeof d.status==="string"?d.status:"";
  if(!st)return stop("read","unavailable");
  if(st==="HANDED_OVER"||st==="RECONCILED")return {done:true,dispenseId:id};
  if(st===asked)return stop(st==="PREPARED"?"release-consumption":"read",st==="PREPARED"?"not_released":"unavailable");
  asked=st;
  let r;
  if(st==="RESERVED"){
   // The medication service releases only after the pharmacist reviewed the interaction screening of this prescription version.
   if(io.review){const no=await io.review();if(no)return stop("interaction-review",no);}
   r=await io.post("dispenses/"+id+"/release-request",x.releaseBody??{});
   if(!r?.ok)return stop("release-request",r?.error);
  }else if(st==="RELEASE_REQUESTED"){
   r=await io.post("dispenses/"+id+"/preparation",{checks:Array.isArray(x.checks)?x.checks:[]});
   if(!r?.ok)return stop("preparation",r?.error);
  }else if(st==="PREPARED"){
   // Only the service's clear "no second person" goes on to the release here.
   if(d.secondPersonRequired!==false)return stop("second-check","second_check");
   r=await io.post("dispenses/"+id+"/release-consumption",{});
   if(!r?.ok)return stop("release-consumption",r?.error);
  }else if(st==="AUTHORIZED"){
   if(d.stopRequested===true)return stop("handover","stop_requested");
   if(d.witnessRequired===true)return stop("handover","witness_required");
   r=await io.post("dispenses/"+id+"/handover",{...(x.handover??{}),quantity:text(d.quantity)||text(x.quantity),witnessId:null});
   if(!r?.ok)return stop("handover",r?.error);
  }else return stop("release-consumption",st==="DENIED"||st==="CONSUME_PENDING"?"not_released":st);
 }
 return stop("read","unavailable");
}

/** The presses and fields one prescription takes at the counter, the old way (two forms for each line) and on the sheet: counted, so it is tested. */
export function pressesFor({lines,preparationChecks,uncheckedTick,receiverKnown}){
 const n=Math.max(0,Number(lines)||0),checks=Math.max(0,Number(preparationChecks)||0),tick=uncheckedTick?1:0,to=receiverKnown?0:1;
 // Each line, the old way: Dispense, the checks, the tick, Reserve; then receiver, identity check, instructions, Hand over.
 const before=n*(1+checks+tick+1+to+1+1+1);
 // The sheet: Dispense once; the checks, the tick, receiver, identity check and instructions once; then one press for all.
 const after=n?1+checks+tick+to+1+1+1:0;
 return {before,after,formsBefore:n*2,formsAfter:n?1:0};
}
