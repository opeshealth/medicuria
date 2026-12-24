/**
 * What the patient reads on the label and the slip: how much, by which way, how often and for how long, exactly as prescribed.
 * A part the prescription does not state is said to be missing; nothing is worked out or filled in here.
 */
import {amountWords,frequencyWords} from "../consultation/prescription-paper.mjs";
import {routeWords} from "../medication/route-words.mjs";

const MISSING=["not stated on the prescription","non précisée sur l’ordonnance"];
const text=v=>v===null||v===undefined?"":String(v).trim();
/** "500 MG" or {value,unitCode} as {value,unitCode}; null when there is no amount. */
function amount(v){
 if(v&&typeof v==="object")return text(v.value)?v:null;
 const m=/^(\d+(?:\.\d+)?)(?:\s+(.+))?$/.exec(text(v));
 return m?{value:m[1],unitCode:m[2]??""}:null;
}
/** The parts in the patient's language; an empty text is a part the prescription does not state. */
export function doseParts(rx,lang){
 const r=rx&&typeof rx==="object"?rx:{},say=(v)=>{const a=amount(v);return a?amountWords(a,lang):text(v);};
 const every=frequencyWords(text(r.frequency),lang),needed=r.asNeeded===true&&text(r.frequency).toUpperCase()!=="PRN";
 const days=say(r.duration);
 return {dose:say(r.dose),route:text(r.route)?routeWords(r.route,lang):"",
  frequency:(every+(needed?(lang==="fr"?" si besoin":" as needed"):"")).trim(),
  duration:days?(lang==="fr"?"pendant ":"for ")+days:"",indication:text(r.indication),weight:say(r.weight)};
}
/** One line for the label. null: the prescription was not read, so nothing can be said about it. */
export function doseLine(rx,lang){
 if(!rx||typeof rx!=="object")return null;
 const p=doseParts(rx,lang),fr=lang==="fr",none=MISSING[fr?1:0];
 return [p.dose||(fr?"dose ":"dose ")+none,p.route,p.frequency||(fr?"fréquence ":"how often ")+none,p.duration||(fr?"durée ":"how long ")+none].filter(Boolean).join(", ");
}
/** Age in words: months under 2 years, because a dose of a baby depends on it. Empty when the date of birth is not known. */
export function ageWords(dateOfBirth,today,estimatedYears,lang){
 const b=/^(\d{4})-(\d{2})-(\d{2})/.exec(text(dateOfBirth)),t=/^(\d{4})-(\d{2})-(\d{2})/.exec(text(today)),fr=lang==="fr";
 if(b&&t){
  const months=(t[1]-b[1])*12+(t[2]-b[2])-(+t[3]<+b[3]?1:0);
  if(months<0)return "";
  if(months<24)return fr?months+" mois":months+(months===1?" month":" months");
  const years=Math.floor(months/12);return fr?years+" ans":years+" years";
 }
 const y=text(estimatedYears);return y?(fr?`environ ${y} ans`:`about ${y} years`):"";
}
/** What of the asked quantity is still to give, as a plain decimal. */
export function stillToGive(ordered,supplied){
 const o=Number(ordered),g=Number(supplied);
 return !Number.isFinite(o)||!Number.isFinite(g)||g<=0?text(ordered):String(Math.max(0,Math.round((o-g)*1e4)/1e4));
}
/**
 * How a quantity is taken from the batches of one place, first to expire first: [{location,quantity}] with one entry for each reservation.
 * The service picks the batch by itself; this only says how much each request may ask. null: not enough in stock.
 */
export function splitOverBatches(quantity,batches){
 let left=Math.round(Number(quantity)*1e4);const parts=[];
 if(!(left>0))return null;
 for(const b of batches){
  if(left<=0)break;
  const take=Math.min(left,Math.round(Number(b.available)*1e4));
  if(take>0){parts.push({location:String(b.locationCode??""),quantity:String(take/1e4)});left-=take;}
 }
 return left>0?null:parts;
}
/**
 * Pregnancy in words for the person who prescribes or dispenses. `state` is patientState of the medication service. "Not recorded" is said for a
 * woman of 12 to 55 years (the ages at which triage asks); a man, a small child and an older woman get no line.
 */
export function pregnancyWords(state,lang){
 const p=state&&typeof state==="object"?state:null,fr=lang==="fr";
 if(!p||!/^F/i.test(text(p.sex)))return "";
 if(p.pregnant===true)return (fr?"Enceinte":"Pregnant")+(text(p.dueDate)?(fr?", terme prévu le ":", due on ")+text(p.dueDate):"");
 if(typeof p.daysSinceDelivery==="number"&&p.daysSinceDelivery<730)return fr?`A accouché il y a ${p.daysSinceDelivery} jours : demandez si elle allaite`:`Gave birth ${p.daysSinceDelivery} days ago: ask if she is breastfeeding`;
 const y=p.ageYears;
 if(typeof y==="number"&&(y<12||y>55))return "";
 return fr?"Grossesse et allaitement : non enregistrés, demandez à la patiente":"Pregnancy and breastfeeding: not recorded, ask the patient";
}
/** The last measured weight as a plain kilogram value to propose, or "" when it is not in kilograms. */
export function weightInKg(value,unit){
 const v=text(value).replace(",",".");
 return /^kg$/i.test(text(unit).replace(/[\[\]]/g,""))&&/^\d{1,3}(\.\d{1,3})?$/.test(v)&&Number(v)>0?v:"";
}
