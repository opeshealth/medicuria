/** M04 bed-authority browser BFF policy: documented routes only, canonical ids, no query parameters, no scope from the browser. */
const U="[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}";
const GET_PLACEMENT=new RegExp("^(placement|board|rounds|ward-setup)/"+U+"$","i");
// ward-details, round-frequency(-confirm|-withdraw): V482 ward setup; the round frequency is proposed by one person and confirmed by another.
const POST_ID=new RegExp("^(bed|assign|service|release|transfer|outcome|outcome-confirm|outcome-withdraw|consent|bed-meta|rounds|ward-details|round-frequency|round-frequency-confirm|round-frequency-withdraw)/"+U+"$","i");
// ADT workflow (census, throughput, length of stay, outcomes, admission consent): read routes take a bounded day window or a canonical id, never a query.
const GET_WORKLIST=new RegExp("^encounter-worklist(?:/"+U+")?$","i");
const GET_WORKLIST_PATIENT=new RegExp("^encounter-worklist-patient/"+U+"$","i");
/** The visits of a patient's whole chart, with those of the records merged into it: for reading. Screens that write ask encounter-worklist-patient. */
const GET_WORKLIST_CHART=new RegExp("^encounter-worklist-chart/"+U+"$","i");
/** V492 "My patients": the visits whose responsible clinician or care team is the signed-in clinician (the service takes the caller from the session, never from the browser). */
const GET_WORKLIST_MINE=new RegExp("^encounter-worklist-mine(?:/"+U+")?$","i");
/** M04 pending ADT steps: admissions awaiting a second person's approval, transfers awaiting acceptance (closed list, optional keyset cursor). */
/** The doctor's open hospital stays only (in a bed, or admitted and waiting for one), never the outpatient visits. */
const GET_WORKLIST_STAYS=new RegExp("^encounter-worklist-my-stays(?:/"+U+")?$","i");
const GET_WORKLIST_AWAITING=new RegExp("^encounter-worklist-awaiting/(admission|transfer|move)(?:/"+U+")?$","i");
/** V494 nurse shift assignments: the signed-in nurse's own (the service takes the nurse from the session, never from the browser), and a
 *  ward's assignments for the ward manager. Assigning and ending one need nursing_assignment:manage on the server. */
const GET_MY_ASSIGNMENTS="my-shift-assignments";
const NURSE_ASSIGNMENTS=new RegExp("^nurse-assignments/"+U+"$","i");
const NURSE_ASSIGNMENT_END=new RegExp("^nurse-assignment-end/"+U+"$","i");
const GET_ADT=new RegExp("^(?:census|outcomes-pending|(?:throughput|length-of-stay|outcomes-confirmed)/(?:[1-9]|[1-8][0-9]|90)|(?:outcome|consent)/"+U+")$","i");
const OPEN_ORDERS=new RegExp("^open-orders/("+U+")/("+U+")$","i");
/** Work still open when a stay ends (V1446): the lines, and cancel or keep for each. */
const STAY_WORK=new RegExp("^stay-work/("+U+")/("+U+")$","i");
/** One calendar year of the deaths register, and the civil registration of one signed death (V1330). */
const DEATHS_OF_YEAR=/^death-confirmations\/((?:19|20)[0-9]{2})$/;
const DEATH_CIVIL=new RegExp("^death-civil-registration/("+U+")$","i");
const FLUID_TOTALS=/^fluid-totals\/([1-9][0-9]{11,12})\/([1-9][0-9]{11,12})$/;
export function validSegments(parts:unknown):parts is string[]{
 return Array.isArray(parts)&&parts.length>=1&&parts.length<=3&&
  parts.every(x=>typeof x==="string"&&x.length>0&&x.length<=80&&/^[a-zA-Z0-9_-]+$/.test(x));
}
/**
 * Whether a browser may call this ward route with this method. Unknown routes are refused. The person's rights are checked by
 * clinical-core.
 */
export function policy(method:"GET"|"POST",route:string){
 // V660 ward list settings (m04.wards.leftListDays): read with bed:read, changed by an administrator (clinical:workflow_rules) on the server.
 if(route==="ward-list-settings")return true;
 // V661 ward task rules: list (bed:read), propose, decide by another person, retire (clinical:workflow_rules on the server).
 if(route==="ward-task-rules")return true;
 if(method==="POST"&&new RegExp("^ward-task-rules/"+U+"/(?:decision|retire)$","i").test(route))return true;
 // V700 ward fluid balance: the stay's intake and output chart (nursing_task:read), one entry or an entered-in-error mark (nursing_task:perform).
 if(new RegExp("^fluid-balance/"+U+"$","i").test(route))return true;
 // V820 stay details: summary, nurse on shift and history (nursing_task:read), a new revision (nursing_task:perform or medication:prescribe).
 if(new RegExp("^stay-details/"+U+"$","i").test(route))return true;
 // V822 discharge plan lines (nursing_task:read / perform or medication:prescribe); ward register counts, read only (bed:read).
 if(new RegExp("^discharge-plan/"+U+"$","i").test(route))return true;
 if(new RegExp("^cancel-discharge/"+U+"$","i").test(route))return method==="POST"; // V1240: a planned or signed discharge taken back while the patient is in the bed
 if(route==="ward-register-counts")return method==="GET";
 // Facility fluid totals for one period (nurse Reports "Fluids in, mL"): read only; path carries the bounds as epoch milliseconds.
 if(DEATHS_OF_YEAR.test(route))return method==="GET";
 if(DEATH_CIVIL.test(route))return method==="POST";
 if(FLUID_TOTALS.test(route))return method==="GET";
 // V801 transfer request details: reason, care during the move, escort (read: nursing_task:read; record: medication:prescribe or nursing_task:perform).
 if(new RegExp("^transfer-details/"+U+"$","i").test(route))return true;
 // V821 ward settings: read (bed:read); propose and decide by another person (clinical:workflow_rules on the server).
 if(route==="ward-observation-settings")return true;
 if(method==="POST"&&/^ward-observation-settings\/[1-9][0-9]{0,8}\/decision$/.test(route))return true;
 // Doctor order search (clinical-core OrderSearchHttpHandler): read only; the service keeps it to the caller's own patients and facility.
 if(route==="order-search")return method==="GET";
 // V1172/V1173 doctor desk: the doctor's own reviewed results, and the hospital's settings of the Orders and Results pages (change: clinical:workflow_rules on the server).
 if(route==="result-reviews"||route==="doctor-desk-settings")return true;
 // What is still open for a patient before a discharge is signed: read only, information only.
 if(OPEN_ORDERS.test(route))return method==="GET";
 if(STAY_WORK.test(route))return true;
 // V1163 admission requests: the list "Waiting for a bed" (encounter.worklist or bed:read), and the ward asked with the reason (encounter.write).
 if(route==="admission-requests")return method==="GET";
 if(new RegExp("^admission-request/"+U+"$","i").test(route))return method==="POST";
 // V1176 doctor's round of the day: when a doctor last saw each of the caller's stays (encounter.worklist); a ward round note was saved (encounter.write and medication:prescribe on the server).
 if(route==="doctor-rounds")return method==="GET";
 // The ward rounds and notes of one stay (bed:read on the server).
 if(new RegExp("^stay-rounds/"+U+"$","i").test(route))return method==="GET";
 if(new RegExp("^doctor-round/"+U+"$","i").test(route))return method==="POST";
 // V1164 bodies sent to the mortuary: read only (death:mortuary_read on the server), no cause of death.
 if(route==="death-confirmations/sent-to-mortuary")return method==="GET";
 // Deaths register (V518 GET, drawn 10-emergency "Deaths register"): read only; clinical-core lists only patients in the reader's care scope.
 return method==="GET"?route==="occupancy"||route==="death-confirmations"||route===GET_MY_ASSIGNMENTS||NURSE_ASSIGNMENTS.test(route)||GET_PLACEMENT.test(route)||GET_ADT.test(route)||GET_WORKLIST.test(route)||GET_WORKLIST_PATIENT.test(route)||GET_WORKLIST_CHART.test(route)||GET_WORKLIST_STAYS.test(route)||GET_WORKLIST_AWAITING.test(route)||GET_WORKLIST_MINE.test(route):route==="ward"||route==="death-confirmations"||POST_ID.test(route)||NURSE_ASSIGNMENTS.test(route)||NURSE_ASSIGNMENT_END.test(route);
}
/** The clinical-core address of an allowed ward route, or null. A new route is added here and in policy(). */
export function upstreamRoute(route:string){
 const base="/api/v1/clinical";
 if(route==="occupancy")return base+"/wards/occupancy";
 if(route==="ward-list-settings")return base+"/adt/ward-list-settings";
 if(route==="ward-task-rules")return base+"/adt/ward-task-rules";
 {const t=route.match(new RegExp("^ward-task-rules/("+U+")/(decision|retire)$","i"));if(t)return base+"/adt/ward-task-rules/"+t[1].toLowerCase()+"/"+t[2].toLowerCase();}
 {const f=route.match(new RegExp("^fluid-balance/("+U+")$","i"));if(f)return base+"/adt/encounters/"+f[1].toLowerCase()+"/fluid-balance";}
 if(route==="ward-observation-settings")return base+"/adt/ward-observation-settings";
 {const o=route.match(/^ward-observation-settings\/([1-9][0-9]{0,8})\/decision$/);if(o)return base+"/adt/ward-observation-settings/"+o[1]+"/decision";}
 {const d=route.match(new RegExp("^discharge-plan/("+U+")$","i"));if(d)return base+"/adt/encounters/"+d[1].toLowerCase()+"/discharge-plan";}
 {const d=route.match(new RegExp("^cancel-discharge/("+U+")$","i"));if(d)return base+"/adt/encounters/"+d[1].toLowerCase()+"/cancel-discharge";}
 if(route==="ward-register-counts")return base+"/adt/ward-register-counts";
 {const ft=route.match(FLUID_TOTALS);if(ft)return base+"/adt/fluid-balance/totals?from="+new Date(Number(ft[1])).toISOString()+"&to="+new Date(Number(ft[2])).toISOString();}
 {const d=route.match(new RegExp("^stay-details/("+U+")$","i"));if(d)return base+"/adt/encounters/"+d[1].toLowerCase()+"/stay-details";}
 {const d=route.match(new RegExp("^transfer-details/("+U+")$","i"));if(d)return base+"/adt/encounters/"+d[1].toLowerCase()+"/transfer-details";}
 if(route==="order-search")return base+"/orders/search";
 if(route==="result-reviews")return base+"/orders/result-reviews";
 {const o=route.match(OPEN_ORDERS);if(o)return base+"/orders/open/"+o[1].toLowerCase()+"/"+o[2].toLowerCase();}
 {const o=route.match(STAY_WORK);if(o)return base+"/orders/stay-work/"+o[1].toLowerCase()+"/"+o[2].toLowerCase();}
 if(route==="doctor-desk-settings")return base+"/orders/desk-settings";
 if(route==="ward")return base+"/wards";
 if(route==="death-confirmations")return base+"/death-confirmations";
 {const y=route.match(DEATHS_OF_YEAR);if(y)return base+"/death-confirmations?year="+y[1];}
 {const d=route.match(DEATH_CIVIL);if(d)return base+"/death-confirmations/"+d[1].toLowerCase()+"/civil-registration";}
 if(route==="death-confirmations/sent-to-mortuary")return base+"/death-confirmations/sent-to-mortuary";
 if(route==="admission-requests")return base+"/adt/admission-requests";
 if(route==="doctor-rounds")return base+"/adt/doctor-rounds";
 {const r=route.match(new RegExp("^stay-rounds/("+U+")$","i"));if(r)return base+"/adt/encounters/"+r[1].toLowerCase()+"/rounds";}
 {const r=route.match(new RegExp("^doctor-round/("+U+")$","i"));if(r)return base+"/adt/encounters/"+r[1].toLowerCase()+"/doctor-round";}
 {const q=route.match(new RegExp("^admission-request/("+U+")$","i"));if(q)return base+"/adt/encounters/"+q[1].toLowerCase()+"/admission-request";}
 if(route===GET_MY_ASSIGNMENTS)return base+"/nurse-assignments/mine";
 if(NURSE_ASSIGNMENTS.test(route))return base+"/wards/"+route.split("/")[1].toLowerCase()+"/nurse-assignments";
 if(NURSE_ASSIGNMENT_END.test(route))return base+"/nurse-assignments/"+route.split("/")[1].toLowerCase()+"/end";
 if(route==="census")return base+"/adt/census";
 if(route==="outcomes-pending")return base+"/adt/outcomes";
 if(GET_WORKLIST_AWAITING.test(route)){const [,kind,after]=route.split("/");return base+"/encounters/worklist?awaiting="+(kind.toLowerCase()==="admission"?"ADMISSION_APPROVAL":kind.toLowerCase()==="move"?"TRANSFER_MOVE":"TRANSFER_ACCEPTANCE")+(after?"&after="+after.toLowerCase():"");}
 if(GET_WORKLIST_MINE.test(route)){const after=route.split("/")[1];return base+"/encounters/worklist?assigned=me"+(after?"&after="+after.toLowerCase():"");}
 if(GET_WORKLIST_STAYS.test(route)){const after=route.split("/")[1];return base+"/encounters/worklist?assigned=me&inpatient=true&limit=200"+(after?"&after="+after.toLowerCase():"");}
 if(GET_WORKLIST_CHART.test(route))return base+"/encounters/worklist?patient="+route.split("/")[1].toLowerCase()+"&chart=true";
 if(GET_WORKLIST_PATIENT.test(route))return base+"/encounters/worklist?patient="+route.split("/")[1].toLowerCase();
 if(GET_WORKLIST.test(route)){const after=route.split("/")[1];return base+"/encounters/worklist"+(after?"?after="+after.toLowerCase():"");}
 const w=route.match(/^(throughput|length-of-stay|outcomes-confirmed)\/([0-9]{1,2})$/);
 if(w&&GET_ADT.test(route))return base+"/adt/"+w[1]+"/"+w[2];
 const m=route.match(new RegExp("^(placement|board|bed|assign|service|release|transfer|outcome|outcome-confirm|outcome-withdraw|consent|bed-meta|rounds|ward-setup|ward-details|round-frequency|round-frequency-confirm|round-frequency-withdraw)/("+U+")$","i"));
 if(!m)return null;
 const id=m[2].toLowerCase();
 switch(m[1]){
  case "placement":return base+"/encounters/"+id+"/bed";
  case "board":return base+"/wards/"+id+"/beds";
  case "bed":return base+"/wards/"+id+"/beds";
  case "bed-meta":return base+"/beds/"+id+"/meta";
  case "rounds":return base+"/wards/"+id+"/rounds";
  case "ward-setup":return base+"/wards/"+id+"/round-frequency";
  case "ward-details":return base+"/wards/"+id+"/details";
  case "round-frequency":return base+"/wards/"+id+"/round-frequency/proposals";
  case "round-frequency-confirm":return base+"/ward-round-frequency-proposals/"+id+"/confirm";
  case "round-frequency-withdraw":return base+"/ward-round-frequency-proposals/"+id+"/withdraw";
  case "assign":return base+"/beds/"+id+"/assignments";
  case "service":return base+"/beds/"+id+"/service";
  case "release":return base+"/bed-assignments/"+id+"/release";
  case "outcome":return base+"/adt/encounters/"+id+"/outcome";
  case "consent":return base+"/adt/encounters/"+id+"/consent";
  case "outcome-confirm":return base+"/adt/outcomes/"+id+"/confirm";
  case "outcome-withdraw":return base+"/adt/outcomes/"+id+"/withdraw";
  default:return base+"/encounters/"+id+"/bed-transfer";
 }
}
const ORDER_SEARCH_KEYS:Record<string,RegExp>={q:/^[^\u0000-\u001f\u007f]{0,100}$/,patient:new RegExp("^"+U+"$","i"),kind:/^(medication|lab|imaging)$/,from:/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,limit:/^(?:[1-9][0-9]?|1[0-9]{2}|200)$/};
/** Only the order search takes a query: its five closed keys, each once and well formed; patient ids are lower-cased. Every other route takes none.
 * Typed words are asked in the body of POST /api/beds/search/orders (inBody), like the patient search. */
export function scopedQuery(method:"GET"|"POST",search:URLSearchParams,route?:string,inBody=false){
 if(search.size===0)return new URLSearchParams();
 if(route!=="order-search"||method!=="GET"||search.has("q")&&!inBody)return null;
 const out=new URLSearchParams();
 for(const [k,v] of search){const re=ORDER_SEARCH_KEYS[k];if(!re||out.has(k)||!re.test(v))return null;out.set(k,k==="patient"?v.toLowerCase():v);}
 return out;
}
