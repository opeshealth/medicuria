/**
 * The printed prescription (ordonnance): which orders of the patient are on it and what one line says.
 * Only signed orders that are in force are printed. A draft, held, stopped, cancelled or finished order, and one the pharmacy was told to stop,
 * never is. Display words only: a code that is not known here is shown as itself, never guessed.
 */
import {routeWords} from "../medication/route-words.mjs";

const FREQ={
 OD:["once a day","1 fois par jour"],ONCE_DAILY:["once a day","1 fois par jour"],BD:["twice a day","2 fois par jour"],BID:["twice a day","2 fois par jour"],TWICE_DAILY:["twice a day","2 fois par jour"],
 TDS:["three times a day","3 fois par jour"],TID:["three times a day","3 fois par jour"],THREE_TIMES_DAILY:["three times a day","3 fois par jour"],
 QDS:["four times a day","4 fois par jour"],QID:["four times a day","4 fois par jour"],FOUR_TIMES_DAILY:["four times a day","4 fois par jour"],
 EVERY_4_HOURS:["every 4 hours","toutes les 4 heures"],EVERY_6_HOURS:["every 6 hours","toutes les 6 heures"],EVERY_8_HOURS:["every 8 hours","toutes les 8 heures"],EVERY_12_HOURS:["every 12 hours","toutes les 12 heures"],
 AT_NIGHT:["at night","le soir au coucher"],WEEKLY:["once a week","1 fois par semaine"],PRN:["as needed","si besoin"],STAT:["at once, a single dose","immédiatement, dose unique"],ONCE:["a single dose","dose unique"],
};
/** one, many (English), one, many (French) */
const UNITS={
 MG:["mg","mg","mg","mg"],G:["g","g","g","g"],MCG:["micrograms","micrograms","microgrammes","microgrammes"],ML:["ml","ml","ml","ml"],
 UNIT:["unit","units","unité","unités"],TABLET:["tablet","tablets","comprimé","comprimés"],CAPSULE:["capsule","capsules","gélule","gélules"],BOTTLE:["bottle","bottles","flacon","flacons"],
 VIAL:["vial","vials","flacon","flacons"],AMPOULE:["ampoule","ampoules","ampoule","ampoules"],SACHET:["sachet","sachets","sachet","sachets"],BOX:["box","boxes","boîte","boîtes"],TUBE:["tube","tubes","tube","tubes"],DROP:["drop","drops","goutte","gouttes"],
 HOUR:["hour","hours","heure","heures"],H:["hour","hours","heure","heures"],DAY:["day","days","jour","jours"],D:["day","days","jour","jours"],
 WEEK:["week","weeks","semaine","semaines"],WK:["week","weeks","semaine","semaines"],MONTH:["month","months","mois","mois"],MO:["month","months","mois","mois"],
};
const own=(o,k)=>Object.hasOwn(o,k)?o[k]:null;
const text=v=>typeof v==="string"?v.trim():"";
export function frequencyWords(code,lang){const c=text(code),w=own(FREQ,c.toUpperCase());return w?w[lang==="fr"?1:0]:c;}
/** "7 days", "21 comprimés"; empty when the order does not say. */
export function amountWords(q,lang){
 if(!q||typeof q!=="object"||q.value==null||String(q.value).trim()==="")return "";
 const value=String(q.value),code=text(q.unitCode),w=own(UNITS,code.toUpperCase()),fr=lang==="fr",n=Number(value);
 return (fr?value.replace(".",","):value)+(code?" "+(w?w[(fr?2:0)+(fr?(Math.abs(n)>=2?1:0):(n===1?0:1))]:code):"");
}
/** The orders of the patient's list that may be on a paper: signed, in force and not stopped. The visit is known only from each order's own page. */
export function signedOrders(rows){return (Array.isArray(rows)?rows:[]).filter(r=>r&&typeof r==="object"&&r.status==="AUTHORIZED"&&r.openStop!==true);}
/** One line of the paper from the service's own reading of the order; null when it is no longer signed. */
export function paperLine(d,lang){
 if(!d||typeof d!=="object"||d.status!=="AUTHORIZED")return null;
 const fr=lang==="fr",f=d.fhir&&typeof d.fhir==="object"?d.fhir:{};
 const signed=(Array.isArray(d.versions)?d.versions:[]).filter(v=>v?.status==="AUTHORIZED"&&v.version===d.version).at(0)??(Array.isArray(d.versions)?d.versions:[]).filter(v=>v?.status==="AUTHORIZED").at(-1);
 const duration=amountWords(d.duration,lang),quantity=amountWords(d.dispenseQuantity,lang);
 const how=[amountWords(d.dose,lang),routeWords(d.route?.code,lang),frequencyWords(d.frequency?.code,lang)+(d.asNeeded===true?(fr?" si besoin":" as needed"):""),
  duration?(fr?"pendant ":"for ")+duration:(fr?"durée non précisée":"duration not stated")].filter(Boolean).join(", ");
 return {orderId:text(d.orderId),encounterId:text(d.encounterId).toLowerCase(),medication:text(f.medicationReference?.display)||text(d.medicationDisplay),how,
  quantity:quantity||(fr?"non précisée":"not stated"),prescriberId:text(d.authorizedBy)||text(d.prescriberId),signedAt:text(signed?.recordedAt)||null};
}
/**
 * Reads what the paper needs. "failed" when any part could not be read: a paper that silently lacks a medicine is worse than none.
 * @param get (route) => {ok,data}
 */
export async function readPaper(get,patientId,encounterId,lang){
 const list=await get("patientOrders/"+patientId);
 const rows=list.ok?(Array.isArray(list.data)?list.data:Array.isArray(list.data?.items)?list.data.items:Array.isArray(list.data?.orders)?list.data.orders:null):null;
 if(!rows)return "failed";
 const signed=signedOrders(rows),lines=[];
 for(let i=0;i<signed.length;i+=6){
  const part=await Promise.all(signed.slice(i,i+6).map(o=>get("detail/"+o.orderId)));
  if(part.some(r=>!r.ok))return "failed";
  for(const r of part){const line=paperLine(r.data,lang);if(line)lines.push(line);}
 }
 const here=String(encounterId).toLowerCase();
 return {visit:lines.filter(l=>l.encounterId===here),others:lines.filter(l=>l.encounterId!==here),
  waiting:rows.filter(r=>r?.status==="DRAFT").length,stopped:rows.filter(r=>r?.status==="HELD"||(r?.status==="AUTHORIZED"&&r.openStop===true)).length};
}
