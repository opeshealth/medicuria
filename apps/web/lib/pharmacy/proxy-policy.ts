/**
 * M13 pharmacy browser BFF policy (GATED BUILD, Issue #71: DO NOT ENABLE until the independent sign-off).
 * Documented routes only, canonical lower-case ids, no query parameters but those of the counter sale, no scope from the browser. DARK by default: 503 module_not_authorized unless BOTH
 * MEDICURIA_M13_ENABLED=true and a well-formed MEDICURIA_M13_AUTHORIZATION_REF are set, and 503 cell_not_integrated until a trusted pharmacy origin is configured.
 * Routes mirror contracts/openapi/medicuria-m13-pharmacy-v1.json under /api/v1/pharmacy. Service-to-service feeds are not browser routes.
 * Governed configuration (M13-S03 settings form) is proposed, independently reviewed and retired here; the service enforces CONFIG_PROPOSE/CONFIG_REVIEW and the second person.
 */
const U="[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}";
const K="[A-Z_]{4,30}";
const GET_ROUTES:RegExp[]=[
 new RegExp("^config/"+K+"$"),
 // Whether a second person is needed, for each part of the pharmacy.
 new RegExp("^second-person$"),
 new RegExp("^queue$"),
 new RegExp("^orders/"+U+"/(dispenses|substitutions|questions|holds|notes|reviews|care|delivery)$"),
 // All earlier supplies of one patient (Patient History).
 new RegExp("^patients/"+U+"/dispenses$"),
 // How many supplies a record holds, before a merge closes it (contract medicuria-merge-check-v1).
 new RegExp("^merge-check/"+U+"$"),
 // Every substitution waiting for approval, and the prescriptions with a question for the doctor (references only).
 new RegExp("^substitutions$"),
 // The allergy and interaction check of one changed medicine.
 new RegExp("^substitutions/"+U+"/safety-check$"),
 new RegExp("^questions/open$"),
 new RegExp("^overdue-releases$"),
 new RegExp("^transfers$"),
 new RegExp("^dispenses$"),
 new RegExp("^dispenses/"+U+"$"),
 new RegExp("^dispenses/"+U+"/fhir$"),
 new RegExp("^exceptions$"),
 // Read-only: when the exceptions sweep last ran.
 new RegExp("^exceptions/sweep-status$"),
 new RegExp("^stock$"),
 new RegExp("^batches/"+U+"$"),
 new RegExp("^batches/"+U+"/dispenses$"),
 new RegExp("^movements$"),
 // Medicines at or below the hospital's approved reorder level.
 new RegExp("^low-stock$"),
 new RegExp("^supplier-returns$"),
 // Returns and claims with the supplier's answer: the pharmacy, and procurement with pharmacy.supplier.follow_up.
 new RegExp("^supplier-follow-up$"),
 new RegExp("^counts$"),
 new RegExp("^counts/"+U+"$"),
 new RegExp("^counselling$"),
 new RegExp("^reports/summary/(1|7|30)$"),
 // One chosen day of the hospital's calendar (the daily dispensing report of an earlier day).
 new RegExp("^reports/summary/day/\\d{4}-\\d{2}-\\d{2}$"),
 new RegExp("^admin-requests$"),
 // Prescriptions the pharmacy has not received, with the reason.
 new RegExp("^order-deliveries$"),
 // Medicines departments received or sent back that the stock does not show yet.
 new RegExp("^department-supplies$"),
 // The reasons for not supplying, the ward stock of one prescription, and the controlled medicines register between two dates.
 new RegExp("^not-supplied-reasons$"),
 new RegExp("^orders/"+U+"/ward-stock$"),
 /^controlled-register\/\d{4}-\d{2}-\d{2}\/\d{4}-\d{2}-\d{2}$/,
 new RegExp("^medicines/[A-Z0-9_.-]{1,80}/reference$"),
 new RegExp("^medicine-reference/(pending|active)$"),
 // Opening stock of medicines from Excel: the files sent in, the template, one file, its lines a hundred at a time, and all its lines for the print.
 new RegExp("^opening-stock$"),
 new RegExp("^opening-stock/template$"),
 new RegExp("^opening-stock/"+U+"$"),
 new RegExp("^opening-stock/"+U+"/lines/(0|[1-9][0-9]{0,4})$"),
 new RegExp("^opening-stock/"+U+"/printed$"),
 // Counter sale: the sales of the facility, one sale, and the search of the medicines that may be sold without a prescription.
 new RegExp("^counter-sales$"),
 new RegExp("^counter-sales/"+U+"$"),
 new RegExp("^counter-sales/medicines$"),
];
const POST_ROUTES:RegExp[]=[
 new RegExp("^config/"+K+"$"),
 new RegExp("^config/versions/"+U+"/(review|retire)$"),
 new RegExp("^second-person/(stock|settings|problems|supplier|reference)$"),
 new RegExp("^second-person/requests/"+U+"/decision$"),
 new RegExp("^orders/"+U+"/substitutions$"),
 new RegExp("^orders/"+U+"/(questions|holds|notes|reviews|not-supplied)$"),
 new RegExp("^dispenses/"+U+"/given-in-error$"),
 new RegExp("^ward-stock-uses$"),
 // "Check for overdue releases": it also sends again what the medication service was not told yet.
 new RegExp("^exceptions/sweep$"),
 // The doctor's answer: the service asks for pharmacy.question.reply and that this doctor may open the prescription.
 new RegExp("^questions/"+U+"/(reply|tell-doctor)$"),
 // The pharmacist writes what was done after the doctor stopped the prescription.
 new RegExp("^stops/"+U+"/confirmation$"),
 new RegExp("^holds/"+U+"/release$"),
 new RegExp("^batches/"+U+"/(use-first|return-to-supplier)$"),
 new RegExp("^transfers$"),
 new RegExp("^transfers/"+U+"/decision$"),
 new RegExp("^substitutions/"+U+"/decision$"),
 new RegExp("^dispenses$"),
 new RegExp("^dispenses/"+U+"/(reservation-release|preparation|release-request|release-consumption|status-lookup|handover|handover-confirmation|reconciliation)$"),
 new RegExp("^exceptions$"),
 new RegExp("^exceptions/"+U+"/(proposal|resolution|retry-stop)$"),
 new RegExp("^batches$"),
 new RegExp("^batches/"+U+"/(quarantine|quarantine-release|recall|supplier-claims)$"),
 new RegExp("^supplier-claims/"+U+"/decision$"),
 new RegExp("^supplier-follow-up/(returns|claims)/"+U+"/answer$"),
 new RegExp("^movements$"),
 new RegExp("^movements/"+U+"/decision$"),
 new RegExp("^counts$"),
 new RegExp("^counts/"+U+"/(submit|reasons|decision)$"),
 new RegExp("^counselling$"),
 new RegExp("^counselling/"+U+"/done$"),
 new RegExp("^admin-requests$"),
 new RegExp("^admin-requests/"+U+"/close$"),
 new RegExp("^order-deliveries/"+U+"/send-again$"),
 new RegExp("^department-supplies/"+U+"/(proposal|decision)$"),
 new RegExp("^medicines/[A-Z0-9_.-]{1,80}/(reference|relations)$"),
 new RegExp("^medicine-(reference|relations)/"+U+"/(decision|retire)$"),
 // Opening stock from Excel: the check of a file (writes nothing), sending it in, and the decision of a leader.
 new RegExp("^opening-stock$"),
 new RegExp("^opening-stock/check$"),
 new RegExp("^opening-stock/"+U+"/decision$"),
 // Counter sale: a new sale, handing it over, cancelling it, and the mark "sold without a prescription" on a medicine.
 new RegExp("^counter-sales$"),
 // The search is a body, so that no name or phone of a customer stands in an address or a log.
 new RegExp("^counter-sales/search$"),
 new RegExp("^counter-sales/"+U+"/(hand-over|cancel|return)$"),
 new RegExp("^counter-sales/medicines/[A-Z0-9_.-]{1,80}/mark$"),
 new RegExp("^counter-sales/marks/"+U+"/decision$"),
];
export const PHARMACY_UPSTREAM_BASE="/api/v1/pharmacy/";
const REF=/^[A-Za-z0-9][A-Za-z0-9:/_.-]{5,255}$/;
export type PharmacyModuleState="enabled"|"module_not_authorized";
/** Both settings are required; the literal string "true" only. Read on every request so revoking the reference closes the module without a restart. */
export function pharmacyModuleState(env:Record<string,string|undefined>):PharmacyModuleState{
 return env.MEDICURIA_M13_ENABLED==="true"&&typeof env.MEDICURIA_M13_AUTHORIZATION_REF==="string"&&REF.test(env.MEDICURIA_M13_AUTHORIZATION_REF)?"enabled":"module_not_authorized";
}
/** A medicine code may hold a dot ("AMOX-2.5"). A part never starts with one and never holds two, so no part can climb in the address. */
export function validSegments(parts:unknown):parts is string[]{
 return Array.isArray(parts)&&parts.length>=1&&parts.length<=4&&
  parts.every(x=>typeof x==="string"&&x.length>0&&x.length<=80&&/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(x)&&!x.includes(".."));
}
export function policy(method:"GET"|"POST",route:string){return (method==="GET"?GET_ROUTES:POST_ROUTES).some(r=>r.test(route));}
export function upstreamRoute(route:string){return PHARMACY_UPSTREAM_BASE+route;}
/** What may stand behind the "?", by route: only the lists of the counter sale take anything, each name once. Everything else is refused. No customer's name or phone is sent this way: the page searches the sales it has read. */
const QUERY:Record<string,Record<string,RegExp>>={
 "counter-sales/medicines":{q:/^[^\u0000-\u001f]{1,80}$/,all:/^true$/,codes:/^[A-Z0-9_.-]{1,80}(?:,[A-Z0-9_.-]{1,80}){0,99}$/},
 "counter-sales":{state:/^(?:WAITING_PAYMENT|PAID_READY|HANDED_OVER|CANCELLED|EXPIRED)$/,day:/^\d{4}-\d{2}-\d{2}$/,page:/^[1-9]\d{0,4}$/},
};
export function scopedQuery(method:"GET"|"POST",search:URLSearchParams,route=""){
 const out=new URLSearchParams();
 if(search.size===0)return out;
 const allowed=method==="GET"&&Object.hasOwn(QUERY,route)?QUERY[route]:null;
 if(!allowed)return null;
 for(const [name,value] of search){if(!Object.hasOwn(allowed,name)||out.has(name)||!allowed[name].test(value))return null;out.set(name,value);}
 return out;
}

/**
 * The most characters one answer may have. The service sends some lists whole, never cut (Db.whole, at most 10,000 rows): the stock with every
 * batch, and the active medicine reference. A hospital with a few thousand batches passes 1 MiB, and the home then said "could not be read".
 */
/**
 * The opening-stock routes that carry a file (as base64 in JSON): the most bytes of such a request. The hospital's own limit is lower and is the
 * service's to check (setting DISPENSING/OPENING_STOCK_MAX_KB, at most 8192 KiB, which is 11 MiB as base64). Every other request keeps 8 KiB.
 */
const OPENING_FILE=/^opening-stock(?:\/check)?$/;
export function requestLimit(method:"GET"|"POST",route:string):number{return method==="POST"&&OPENING_FILE.test(route)?12*1048576:8192;}
/** Checking or applying a file of some thousand lines is one transaction: the door waits a minute for it, and nine seconds for anything else. */
const OPENING_SLOW=/^opening-stock(?:\/check|\/template|\/[a-f0-9-]{36}\/(?:decision|printed))?$/;
export function answerWaitMs(route:string):number{return OPENING_SLOW.test(route)?60000:9000;}
const WHOLE_LISTS=/^(?:stock|opening-stock\/(?:check|template)|opening-stock\/[a-f0-9-]{36}\/printed|medicine-reference\/(?:pending|active)|config\/[A-Z_]{4,30}|(?:batches|patients)\/[a-f0-9-]{36}\/dispenses|controlled-register\/[0-9-]{10}\/[0-9-]{10})$/;
export function answerLimit(route:string):number{return WHOLE_LISTS.test(route)?12*1048576:1048576;}
