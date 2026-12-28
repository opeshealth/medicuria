/**
 * Blood bank registers (drawing 16) joined to the blood bank service (BFF /api/blood-bank/proxy). The service keeps units, laboratory results and
 * reactions, donors (V621) and blood requests (V600). Steps that need a coded reason, a staff member,
 * a scanned bag or a patient identifier the drawn form does not carry stay on the working screen (the "classic" link), never guessed.
 * M15 is a gated module: a 503 module_not_authorized reads as "not switched on", never as an empty list.
 */
import {isPatientNumber,patientNumberSearch,samePatientNumber} from "../../../lib/registry/patient-number.mjs";
import {cachedGetJson} from "../../../lib/request-cache.mjs";
import {allUnits,api,type LabResult,type Result,type Trace,type TxEvent,type OpenReaction,type Screening,type Unit} from "../../../lib/blood-bank/client";
import {bloodOptionsNow,pastValidity,readBloodOptions,reasonMissing,type BloodProduct} from "../../../lib/blood-bank/options";
import {b,day as utcDay,fromClient,str,upper,words} from "./connect-util";
import {decisionOf,patientGroupOf,REVIEW,SECOND_CHECK} from "./blood-second-check";
import {nameOf,personOf,staffNames} from "./staff-names";
import {PATIENT_KEY} from "./patient-lookup";
import {requestLog,unitLog} from "../../../lib/blood-bank/unit-history.mjs";
import {coded} from "../../blood-bank/unit-handoff";
import {findPatients} from "../../../lib/registry/find-patients";
import {paymentWords} from "../../../lib/payment-state";
import {clientIntents,keptCommands,requestIntent} from "../../../lib/uuid";
import {facilityClock,facilityDayOf,facilityInstant,showTime} from "../../../lib/facility-profile";
import type {ActResult,Bi,Choices,Connector,Connectors,Extra,Field,Input,RegRow,RelatedList} from "./types";

const base="/workforce/blood-bank";
const WHY_CODED:Bi=b("the blood bank service takes a coded reason (letters, digits and . _ : / -) and the unit's version, not a free note, and some steps also need a scanned bag or a named person. Use the working screen.",
 "le service de la banque de sang attend un motif codé (lettres, chiffres et . _ : / -) et la version de l’unité, pas une note libre ; certaines étapes demandent aussi un sac scanné ou une personne nommée. Utilisez l’écran de travail.");
/** The bag is kept longer than the hospital's reservation time: said on the line; a person of the blood bank frees it. */
const HOLD_ENDED:Bi=b("Reservation ended","Réservation terminée");
const unitRow=(u:Unit,st:string,v:Record<string,string>):RegRow=>({id:u.unitRef,key:u.unitId,st,version:u.version,raw:u,patientRef:u.reservation?.patientRef,
 // Reserved and not paid: said on the list, so the patient goes to the cashier before the bag is asked for.
 ...(u.paymentHolds===true?{mark:b(paymentWords(u,"lab",false),paymentWords(u,"lab",true))}:{}),
 ...(u.reservation?.holdEnded===true?{mark:HOLD_ENDED}:{}),
 v:{...v},at:u.receivedAt,log:[]});
/** The hospital day of a moment, so a bag collected or expiring near midnight shows the right day. */
const day=(v:unknown)=>str(v)?facilityDayOf(str(v))??utcDay(v):"";
const expired=(u:Unit)=>u.expired===true;
/** Every donor or request that matches, read 200 at a time with offset, so a long list is never cut at the first page without saying so. */
async function allPages<T>(route:string,query:Record<string,string>={}):Promise<Result<T[]>>{
 const out:T[]=[];
 for(let offset=0;;offset+=200){
  const r=await api<T[]>("GET",route,{query:{...query,limit:200,offset}});
  if(!r.ok)return r;
  if(!Array.isArray(r.data))return {ok:false,status:503,error:"invalid_response"};
  out.push(...r.data);
  if(r.data.length<200)return {ok:true,data:out,status:r.status};
 }
}
/** Letters compared without case, accents or double spaces, so "Ngo Bessala" finds "NGO  Bessala". */
const fold=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/\s+/g," ").trim();
/** The transfusion's own timeline (start, observations, reaction, review, end) as the record's history. */
const TX_WHAT:Record<string,Bi>={START:b("Transfusion started","Transfusion démarrée"),OBSERVATION:b("Observations recorded","Constantes notées"),REACTION:b("Reaction reported","Réaction signalée"),
 REACTION_REVIEW:b("Reaction reviewed","Réaction revue"),COMPLETE:b("Transfusion finished","Transfusion terminée")};
const timeline=async(row:RegRow)=>{
 const [r,names]=await Promise.all([api<TxEvent[]>("GET","transfusion/"+row.key),staffNames()]);
 if(!r.ok)return null;
 return {log:r.data.map(e=>({at:e.recordedAt,by:personOf(names,e.actorId),what:e.observationCode==="ESCALATED_TO_DOCTOR"?b("Doctor told","Médecin prévenu"):TX_WHAT[e.kind]??b(words(e.kind),words(e.kind)),
  note:[e.note??"",e.volumeMl!=null?e.volumeMl+" mL":""].filter(Boolean).join(" · ")||undefined}))};
};

/* ---------- Drawn create forms (V1260): each one is a call the blood bank service already checks. Nothing is guessed on the screen:
 * a unit is found by its exact number, a patient by the exact patient reference, a carrier among the staff on shift who may receive
 * custody. Grouping, crossmatch, compatibility, the independent receiver and the two bedside checks stay the service's checks. */
const fail=(error:string,status=400):ActResult=>({ok:false,error,status});
/** The history of a bag: the service's own trace of it. Only some jobs may read it, because it names patients; the others read that, never "nothing recorded". */
const unitHistory=async(row:RegRow)=>{
 const u=row.raw as Partial<Unit>|undefined;if(!u?.unitId)return {};
 const [r,names]=await Promise.all([api<Trace[]>("GET","trace/"+u.unitId),staffNames()]);
 if(!r.ok)return r.status===403?{unread:b("The history of a bag is shown only to the people who may read the blood bank's trace.","L’historique d’une poche n’est montré qu’aux personnes autorisées à lire la traçabilité de la banque de sang.")}:null;
 return {log:unitLog(r.data,id=>personOf(names,id))};
};
/** The screening results of a bag as lines: the test and its answer, in the words of the forms. null: they could not be read. */
const screeningLines=async(unitId:string):Promise<Extra|null>=>{
 const r=await api<Screening[]>("GET","screening/"+unitId);
 return r.ok&&Array.isArray(r.data)?r.data.map(x=>[TEST[upper(x.testCode)]??b(words(x.testCode),words(x.testCode)),RESULT[upper(x.resultCode)]??b(words(x.resultCode),words(x.resultCode))]):null;
};
/** Said on the release form when the results do not stand on it; true on the page of the bag as well. */
const READ_RESULTS:Bi=b("Read the screening results of this bag before you release it: they stand on its page.","Lisez les résultats du dépistage de cette poche avant de la libérer : ils figurent sur sa page.");
const RESULTS_UNREAD:[Bi,Bi]=[b("Screening results","Résultats du dépistage"),b("Could not be read","N’ont pas pu être lus")];
/** The page of a bag: its history, and what the service knows that the drawn columns do not carry (collection, origin, screening results). */
const unitFile=async(row:RegRow)=>{
 const u=row.raw as Partial<Unit>|undefined;if(!u?.unitId)return {};
 // The results already stand on a bag that waits for its second check (row.facts).
 const [history,tests]=await Promise.all([unitHistory(row),row.facts?Promise.resolve<Extra>([]):screeningLines(u.unitId)]);
 const extra:Extra=[...(u.collectedAt?[[b("Collected on","Prélevée le"),showTime(u.collectedAt,{part:"date"})] as [Bi,string]]:[]),
  ...(str(u.originRef)&&u.originRef!=="NOT_RECORDED"?[[b("Came from","Provenance"),str(u.originRef)] as [Bi,string]]:[]),
  ...(upper(u.state)==="RESERVED"&&u.reservation?.holdUntil?[[b("Kept until","Gardée jusqu’au"),showTime(u.reservation.holdUntil)] as [Bi,string]]:[]),...(tests??[RESULTS_UNREAD])];
 return {...(history??{unread:HISTORY_UNREAD}),extra};
};
const HISTORY_UNREAD:Bi=b("The history could not be read. This does not mean there is none.","L’historique n’a pas pu être lu. Cela ne veut pas dire qu’il n’y en a pas.");
/** What the person wrote, or null when it is longer than the service keeps (500): then it is refused with a sentence, never cut. */
const words500=(v:unknown):string|null=>{const x=str(v).trim();return x.length>500?null:x;};
const done=(r:{ok:true}|{ok:false;error:string;status:number}):ActResult=>r.ok?{ok:true}:{ok:false,error:r.error,status:r.status};
/** Typed codes (unit, sample, box, place) keep their letters; spaces become "-" because the service takes codes without spaces. */
const codeOf=(v:unknown)=>str(v).trim().replace(/\s+/g,"-");
const PRODUCT:Record<string,string>={"Whole blood":"WHOLE_BLOOD","Red cells":"PACKED_RED_CELLS","Plasma":"PLASMA","Platelets":"PLATELETS"};
const URGENCY:Record<string,string>={"Routine":"ROUTINE","Urgent":"URGENT","Life-threatening":"EMERGENCY"};
/** The products of this hospital (setting blood_request_products), the same list the doctor asks from; the four drawn ones until it was read once. */
const products=()=>bloodOptionsNow().products;
/** The service's product code as an option of the form, so the screen shows it in the reader's language. */
const productWord=(code:string)=>Object.keys(PRODUCT).find(k=>PRODUCT[k]===code)??(products().find(x=>x.code===code)?.en||words(code));
/** The product chosen on a form, as the service's code; undefined for a word that is no product. */
const productCodeOf=(v:unknown):string|undefined=>{const x=str(v);return products().find(p=>productWord(p.code)===x)?.code??PRODUCT[x];};
const productChoices=()=>products().map(x=>({v:productWord(x.code),l:b(x.en||words(x.code),x.fr||x.en||words(x.code))}));
/** What a bag may hold: the hospital's products, and the drawn components it does not let doctors ask for (whole blood of a donor is still received). */
const bagChoices=()=>[...productChoices(),...Object.keys(PRODUCT).filter(k=>!products().some(x=>x.code===PRODUCT[k])).map(k=>({v:k,l:b(k,productFr(PRODUCT[k]).replace(/^./,c=>c.toUpperCase()))}))];
const PRODUCT_FR:Record<string,string>={WHOLE_BLOOD:"sang total",PACKED_RED_CELLS:"globules rouges",PLASMA:"plasma",PLATELETS:"plaquettes"};
const productFr=(code:string)=>products().find(x=>x.code===code)?.fr||PRODUCT_FR[code]||words(code);
const DISCARD_REASON:Record<string,string>={"Expired":"EXPIRED","Broken":"BROKEN","Screening positive":"SCREENING_POSITIVE","Returned warm":"RETURNED_WARM"};
const PATIENT_REF=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
/** Which of these patients has the number read: each record is opened by its own reference. The blood bank may read a patient's record but may not search
 * the patient list, so the number on the request is compared with the patient the bag is kept for. Null when none, or more than one, has it. */
async function withNumber(v:unknown,ids:readonly (string|null|undefined)[]):Promise<string|null>{
 if(!isPatientNumber(v))return null;
 const hits:string[]=[];
 for(const id of new Set(ids.filter((x):x is string=>!!x).map(x=>x.toLowerCase()))){
  const r=await cachedGetJson("/api/registry/proxy/read/"+id,{ttlMs:0}).catch(()=>null);
  if(r?.status===200&&samePatientNumber((r.body as {patientNumber?:unknown}|null)?.patientNumber,v))hits.push(id);
 }
 return hits.length===1?hits[0]:null;
}
/** The patient named on the form: the patient reference scanned from the wristband, or the record number resolved through the M01
 * registry search; only an exact, single match is accepted (never a name guess, never the first of several). */
async function patientOf(v:unknown):Promise<string|null>{
 const x=str(v).trim();
 if(PATIENT_REF.test(x))return x.toLowerCase();
 if(x.length<2||x.length>80)return null;
 try{
  // The patient number (SPH-0000123, also 123), or the eight characters printed on papers made before the numbers.
  const hits=patientNumberSearch(x)?(await findPatients(x)).patients:/^[0-9a-f]{8}$/i.test(x)?(await findPatients(x)).patients.filter(p=>p.id.startsWith(x.toLowerCase())):[];
  const id=hits.length===1?hits[0].id:"";
  return PATIENT_REF.test(id)?id:null;
 }catch{return null;}
}
/** A date field as an instant: the start of the day (collection) or its end (expiry, validity), on the hospital clock. */
const dayAt=(v:unknown,hhmm:string)=>{const d=str(v);return /^\d{4}-\d{2}-\d{2}$/.test(d)?facilityInstant(d,hhmm)??new Date(d+"T"+hhmm).toISOString():null;};
const dayStart=(v:unknown)=>dayAt(v,"00:00");
const dayEnd=(v:unknown)=>dayAt(v,"23:59");
/** The unit with exactly this number (letters compared without case). */
async function unitByNumber(v:unknown):Promise<Unit|ActResult>{
 const want=codeOf(v).toUpperCase();
 if(!want)return fail("unit_number_required");
 // Asked by its number, so an old or a very busy blood bank finds it as surely as a new one.
 const r=/^[A-Z0-9_.:/-]{1,160}$/.test(want)?await allUnits({unitRef:want}):{ok:true as const,data:[] as Unit[],status:200};
 if(!r.ok)return {ok:false,error:r.error,status:r.status};
 const hit=r.data.filter(u=>u.unitRef.toUpperCase()===want);
 return hit.length===1?hit[0]:fail(hit.length?"unit_number_ambiguous":"unit_not_found",404);
}
const isUnit=(x:Unit|ActResult):x is Unit=>"unitId" in x;
/** The reason a person wrote, as the code the service keeps: "Poche percée, 2 cm" is Poche-percee-2-cm. */
const reasonOf=(v:unknown)=>coded(str(v)).replace(/[^A-Za-z0-9_.:/-]/g,"").slice(0,160);

/* ---------- The hospital's own blood rules in force (approved places, screening tests), offered in the forms instead of being typed. ---------- */
type Rule={kind:string;label:string;validFrom?:string|null;validUntil?:string|null;crossmatchAcceptedResult?:string};
/** null: the rules could not be read; the forms then ask in words and the service still checks. */
async function rulesInForce():Promise<Rule[]|null>{
 const r=await api<Rule[]>("GET","policy-rows"),now=Date.now();
 return r.ok&&Array.isArray(r.data)?r.data.filter(x=>(!x.validFrom||Date.parse(x.validFrom)<=now)&&(!x.validUntil||Date.parse(x.validUntil)>now)):null;
}
/** A new hospital: said above the list, before the first bag is stuck without a place, a test or a compatibility rule. Nothing is said when the rules were not read. */
const missingRules=(rules:Rule[]|null):{warn?:Bi}=>rules&&["STORAGE","SCREENING","COMPATIBILITY"].some(k=>!rules.some(x=>x.kind===k))
 ?{warn:b("The blood bank rules are not complete, so no bag can be released or given yet. Open the working screen, tab Blood bank rules: one person prepares them, another approves.",
  "Les règles de la banque de sang ne sont pas complètes : aucune poche ne peut encore être libérée ni donnée. Ouvrez l’écran de travail, onglet Règles de la banque de sang : une personne les prépare, une autre les approuve.")}:{};
const placesOf=(rules:Rule[]|null)=>rules?[...new Set(rules.filter(x=>x.kind==="STORAGE").map(x=>x.label))]:null;
const placeChoice=(rules:Rule[]|null):Choices[string]=>({list:placesOf(rules)?.map(v=>({v,l:b(v,v)}))??null,
 other:b("This place is not among the approved storage places of the blood bank.","Ce lieu ne figure pas parmi les lieux de stockage approuvés de la banque de sang."),
 unread:b("The approved storage places could not be read. Write the place; it is checked when you save.","Les lieux de stockage approuvés n’ont pas pu être lus. Écrivez le lieu ; il est vérifié à l’enregistrement.")});
/** The approved places as a question of a step, or a text when they could not be read. */
const placeField=(rules:Rule[]|null|undefined):Field=>{
 const list=placesOf(rules??null);
 return {k:"place",l:b("Storage","Stockage"),r:true,...(list?.length?{t:"select" as const,o:list.map(v=>({v,l:b(v,v)}))}:{t:"text" as const})};
};
/** The one approved place is written in the form of a new bag. */
const onePlace=(rules:Rule[]|null)=>{const l=placesOf(rules);return l?.length===1?{f4:l[0]}:{};};
/** The screening tests of a product, each with the result the hospital accepts. The service writes a rule as "PRODUCT · TEST = RESULT". */
const testsOf=(rules:Rule[]|null|undefined,product:string)=>{
 const out=new Map<string,string>();
 for(const x of rules??[]){const m=x.kind==="SCREENING"?/^(.+) · (.+) = (.+)$/.exec(x.label):null;if(m&&m[1]===product&&!out.has(m[2]))out.set(m[2],m[3]);}
 return out;
};
/** The tests asked for a bag: those of its screening rules and those the hospital requires (blood_screening_tests_required), because the service holds
 * the bag for either. A required test without a rule is asked as negative or positive. A product without any rule asks nothing: it needs its rules first. */
const testsAsked=(rules:Rule[]|null|undefined,required:readonly BloodProduct[]|undefined,product:string)=>{
 const out=testsOf(rules,product);
 if(out.size)for(const x of required??[])if(!out.has(x.code))out.set(x.code,"NEGATIVE");
 return out;
};
/** Said above the list: a required test that no screening rule names. Not a stop. */
const unruledTests=(rules:Rule[]|null,required:readonly BloodProduct[]|undefined):{warn?:Bi}=>{
 const products=[...new Set((rules??[]).flatMap(x=>{const m=x.kind==="SCREENING"?/^(.+) · .+ = .+$/.exec(x.label):null;return m?[m[1]]:[];}))];
 const left=(required??[]).flatMap(x=>{const on=products.filter(p=>!testsOf(rules,p).has(x.code));return on.length?[{x,on}]:[];});
 return left.length?{warn:b("No screening rule says which result is good for: "+left.map(({x,on})=>x.en+" ("+on.map(productWord).join(", ")+")").join("; ")+". A positive result holds the bag. Add the rule in the working screen, tab Blood bank rules.",
  "Aucune règle de dépistage ne dit quel résultat est bon pour : "+left.map(({x,on})=>x.fr+" ("+on.map(p=>PRODUCT_FR[p]??productFr(p)).join(", ")+")").join(" ; ")+". Un résultat positif retient la poche. Ajoutez la règle dans l’écran de travail, onglet Règles de la banque de sang.")}:{};
};
/** The other answer of a test: anything the hospital does not accept sends the bag to quarantine at the second check (service rule). */
const OPPOSITE:Record<string,string>={NEGATIVE:"POSITIVE",NEG:"POS",NON_REACTIVE:"REACTIVE","NON-REACTIVE":"REACTIVE",NOT_DETECTED:"DETECTED",ABSENT:"PRESENT"};
const RESULT:Record<string,Bi>={NEGATIVE:b("Negative","Négatif"),NEG:b("Negative","Négatif"),POSITIVE:b("Positive","Positif"),POS:b("Positive","Positif"),NON_REACTIVE:b("Non-reactive","Non réactif"),
 "NON-REACTIVE":b("Non-reactive","Non réactif"),REACTIVE:b("Reactive","Réactif"),NOT_DETECTED:b("Not detected","Non détecté"),DETECTED:b("Detected","Détecté"),ABSENT:b("Absent","Absent"),PRESENT:b("Present","Présent"),
 NOT_ACCEPTED:b("Any other result","Tout autre résultat")};
const TEST:Record<string,Bi>={HIV:b("HIV","VIH"),HBSAG:b("Hepatitis B (HBsAg)","Hépatite B (AgHBs)"),HCV:b("Hepatitis C","Hépatite C"),SYPHILIS:b("Syphilis","Syphilis"),MALARIA:b("Malaria","Paludisme")};
const testField=([test,accepted]:[string,string],required?:readonly BloodProduct[]):Field=>{
 const own=required?.find(x=>x.code===test);
 const other=OPPOSITE[upper(accepted)]??"NOT_ACCEPTED";
 return {k:"test:"+test,l:TEST[upper(test)]??(own?b(own.en,own.fr):b(words(test),words(test))),t:"select",r:true,o:[accepted,other].map(v=>({v,l:RESULT[upper(v)]??b(words(v),words(v))}))};
};

/* ---------- Keeping a bag for its patient. ---------- */
type OpenRequest={requestId:string;product:string;units:number;status:string;createdAt?:string};
/** Blood is still due on the request: it has none yet, or it asks for several bags. */
const stillDue=(x:OpenRequest)=>["REQUESTED","ACKNOWLEDGED","CROSSMATCHED"].includes(upper(x.status))||["RESERVED","ISSUED"].includes(upper(x.status))&&x.units>1;
/** Units a request waits for again because a bag of it came back: counted from the bags, as the service counts them (a bag released or returned is not
 * given). 0 while no bag of this request was returned. */
export const dueAgain=(x:{requestId:string;units:number;status:string},bags:readonly Unit[]):number=>{
 if(upper(x.status)!=="ISSUED")return 0;
 const own=bags.filter(u=>u.reservation?.requestRef===x.requestId),back=own.filter(u=>upper(u.reservation?.status)==="RETURNED").length;
 return back?Math.max(0,x.units-own.filter(u=>!["RELEASED","RETURNED"].includes(upper(u.reservation?.status))).length):0;
};
const dueMark=(n:number):{mark?:Bi}=>n>0?{mark:b(n+(n===1?" unit due again":" units due again"),n+(n===1?" poche de nouveau due":" poches de nouveau dues"))}:{};
/** Keeps a free bag for the patient's oldest open request of the same product. The service checks the group, the cross-match and the expiry before it is kept.
 * onlyDue: a request that already has its bag gets no second one by itself; a person who issues another bag (the first came back) may. */
async function keepFor(u:Unit,patient:string,onlyDue=false):Promise<{unit:Unit}|{refused:ActResult}>{
 const r=await api<OpenRequest[]>("GET","requests",{query:{patientRef:patient,limit:200}});
 if(!r.ok)return {refused:{ok:false,error:r.error,status:r.status}};
 const mine=(Array.isArray(r.data)?r.data:[]).filter(x=>x.product===u.productCode&&["REQUESTED","ACKNOWLEDGED","CROSSMATCHED","RESERVED","ISSUED"].includes(upper(x.status))&&(!onlyDue||stillDue(x)))
  .sort((x,y)=>Number(stillDue(y))-Number(stillDue(x))||str(x.createdAt).localeCompare(str(y.createdAt)))[0];
 if(!mine)return {refused:fail("blood_request_needed",409)};
 const kept=await unitStep(u,"RESERVE",{patientRef:patient,requestRef:mine.requestId});
 return kept.ok?{unit:kept.data as Unit}:{refused:done(kept)};
}
/** After the second check: the bags whose cross-match is now accepted are kept for the patient at once, as the page says ("the unit kept for the patient").
 * When something still misses (the group is not checked yet) nothing happens here; issuing the bag tries again and says why it cannot be given. */
async function keepChecked(x:LabResult){
 const l=await api<LabResult[]>("GET","lab-results",{query:{limit:200}});if(!l.ok)return;
 for(const m of l.data.filter(y=>y.kind==="CROSSMATCH"&&y.status==="VERIFIED"&&y.unitId&&y.patientRef===x.patientRef&&y.sampleRef===x.sampleRef&&Date.parse(y.validUntil)>Date.now())){
  const u=await api<Unit>("GET","unit/"+m.unitId);
  if(u.ok&&upper(u.data.state)==="AVAILABLE")await keepFor(u.data,x.patientRef,true);
 }
}
/** The bag number read at the bedside. Small letters typed for this same bag are not another bag: sent as typed they would be recorded as a mismatch
 * and stop the transfusion for good. Any other number is sent as read, so a wrong bag is still recorded; when the bank cannot be asked, nothing is sent. */
async function readOn(u:Unit,v:unknown):Promise<string|ActResult>{
 const typed=codeOf(v);
 if(typed===u.unitRef)return typed;
 const found=await unitByNumber(typed);
 if(isUnit(found))return found.unitId===u.unitId?u.unitRef:typed;
 return found.ok||found.status===404?typed:found;
}
/** The unit's reservation must be for the patient named on the form: a different patient stops here, before any call. */
const samePatient=(u:Unit,patient:string|null)=>!!patient&&u.reservation?.patientRef?.toLowerCase()===patient;
const unitStep=(u:Unit,action:string,extra:Record<string,unknown>={})=>sendOnce("action/"+u.unitId,{action,expectedVersion:u.version,...extra});
const reported=keptCommands();
/** Reports a suspected reaction. Its time is the first press: a retry after a lost answer repeats the same command instead of being refused as another one. */
const reactionStep=async(u:Unit,note:string)=>{
 const intent=u.unitId+"|"+u.version+"|"+note;
 const reaction=reported.of(intent,()=>({category:"NOT_YET_KNOWN",severity:"NOT_YET_GRADED",signs:[],onsetAt:new Date().toISOString(),transfusionStopped:true,note}));
 const r=await unitStep(u,"REPORT_REACTION",{reaction});
 reported.settle(intent,r.status);
 return r;
};

/** Runs a step whose reason the service keeps as a code. */
const withReason=async(input:Input,go:(reasonCode:string)=>ReturnType<typeof unitStep>):Promise<ActResult>=>{
 const code=reasonOf(input.why);
 return code?done(await go(code)):fail("reason_required");
};
const units:Connector={
 detail:unitFile,
 read:async()=>{
  const [all,rules]=await Promise.all([allUnits(),rulesInForce(),readBloodOptions()]);
  const r=fromClient(all,list=>list.map(u=>{
  const s=upper(u.state);
  const st=expired(u)&&["AVAILABLE","RESERVED"].includes(s)?"ALERT":s==="AVAILABLE"||s==="RESERVED"?"OK":s==="RECEIVED"||s==="QUARANTINED"?"HELD":s==="DISCARDED"?"CLOSED":s==="RETURNED"?"HELD"
   // The bag stays ADMINISTERED for good; its reservation says when the transfusion is over (as on the monitoring page).
   :s==="ADMINISTERED"&&upper(u.reservation?.status)==="COMPLETED"&&!u.reservation?.reactionOpen?"DONE":"PROGRESS";
  return unitRow(u,st,{f0:u.unitRef,f1:productWord(u.productCode),f2:u.groupCode,f3:day(u.expiresAt),f4:str(u.storageCode)});
 }));
  if(r.phase!=="ready")return r;
  return {...r,ctx:{rules,offered:{f1:bagChoices()},choices:{f4:placeChoice(rules)},start:onePlace(rules)}};
 },
 // What the service takes from the state of the bag: only a free bag is held; only a bag that came back returns to stock (a bag refused at screening never does);
 // a bag kept for a patient or already given is not destroyed here.
 offers:(row,step)=>{const s=upper((row.raw as Unit).state);return step==="a0"?s==="AVAILABLE":step==="a1"?s==="RETURNED":["RECEIVED","QUARANTINED","AVAILABLE","RETURNED"].includes(s);},
 act:{a0:async(row,input)=>withReason(input,reasonCode=>unitStep(row.raw as Unit,"QUARANTINE",{reasonCode})),
  a1:async(row,input)=>withReason(input,reasonCode=>unitStep(row.raw as Unit,"RETURN_REVIEW",{reasonCode,disposition:"AVAILABLE",storageCode:codeOf(input.place)})),
  a2:async(row,input)=>withReason(input,reasonCode=>unitStep(row.raw as Unit,"DISCARD",{reasonCode}))},
 actFields:(_,step,ctx)=>step==="a1"?[placeField((ctx as {rules?:Rule[]|null}|undefined)?.rules)]:[],
 // Add a unit (V1260): bag number, product, group and expiry as typed; the place is kept as the one intended at release; no origin on the form (NOT_RECORDED).
 rights:{create:"m15:intake",act:{a0:"m15:screen_review",a1:"m15:return_review",a2:"m15:discard"}},
 create:async(input:Input):Promise<ActResult>=>{
  const expiresAt=dayEnd(input.f3),productCode=productCodeOf(input.f1);
  if(!expiresAt||!productCode)return fail("invalid_blood_reference");
  return done(await sendOnce("receive",{unitRef:codeOf(input.f0),productCode,groupCode:str(input.f2),expiresAt,storageCode:codeOf(input.f4)||null}));
 },
 reasonAct:WHY_CODED,
 classic:base+"/blood-unit-inventory?classic=1",
};
/** A received unit is Held until its results are written, then waits for the second person. A quarantined one failed screening or was put
 * on hold: it can only be destroyed (service rule), so it reads Refused and never offers "Release to stock". */
const intakeState=(u:Unit)=>upper(u.state)==="QUARANTINED"?"REJECTED":(u.screeningResults??0)>0?"PENDING":"HELD";
const intake:Connector={
 detail:unitFile,
 read:async()=>{
  const [open,bags,rules,options]=await Promise.all([allUnits({open:"true"}),allPages<Donor>("donors",{awaitingIntake:"true"}),rulesInForce(),readBloodOptions()]);
  const r=fromClient(open,list=>list.filter(u=>["RECEIVED","QUARANTINED"].includes(upper(u.state))).map(u=>
   unitRow(u,intakeState(u),{f0:str(u.originRef)&&u.originRef!=="NOT_RECORDED"?str(u.originRef):u.unitRef,f1:day(u.collectedAt),f2:productWord(u.productCode),f3:u.groupCode,f4:str(u.storageCode)||str(u.intakeStorageCode)})));
  if(r.phase!=="ready")return r;
  // The person who releases a bag reads its results on the form, not only on another page. The first 40 bags that wait; the page of a bag always shows them.
  // Where they were not read, the form says so: a bag is never released in silence about its results.
  await Promise.all(r.rows.filter(x=>x.st==="PENDING").map(async(x,i)=>{const lines=i<40?await screeningLines(x.key):null;if(lines?.length)x.facts=lines;else x.warning={text:READ_RESULTS};}));
  // Bags just collected from donors and not received yet come first, as New. "fill" is what the Receive a unit form starts with for that bag:
  // the bag number and the collection day are not typed again; the blood group and the place are never guessed.
  const fromDonors:RegRow[]=(bags.ok?bags.data:[]).map(x=>({id:str(x.bagRef),key:x.donorId,st:"NEW",raw:x,at:x.updatedAt??null,log:[],
   v:{f0:str(x.bagRef),f1:x.updatedAt?facilityDayOf(x.updatedAt)??day(x.updatedAt):"",f2:"Whole blood",f3:"",f4:""}}));
  return {phase:"ready",...unruledTests(rules,options.screeningTests),...missingRules(rules),rows:[...fromDonors,...r.rows],ctx:{rules,required:options.screeningTests,offered:{f2:bagChoices()},choices:{f4:placeChoice(rules)},start:onePlace(rules),fill:Object.fromEntries(fromDonors.map(x=>[x.key,Object.fromEntries(Object.entries(x.v).filter(([,v])=>v))]))}};
 },
 // Release to stock (second person): goes to the place written at intake. The service checks the results against the hospital's rules, the
 // place, the expiry and that this is another person; a unit with an unaccepted result is quarantined instead and then reads Refused.
 act:{
  // Record screening results: one answer for each test the hospital's rules or its list of required tests ask for this product. The person who writes them cannot release the bag (service rule).
  a0:async(row,input,ctx)=>{
   const u=row.raw as Unit,c=ctx as {rules?:Rule[]|null;required?:readonly BloodProduct[]}|null|undefined,tests=testsAsked(c?.rules,c?.required,u.productCode);
   if(!tests.size)return fail("screening_policy_not_configured",409);
   return done(await unitStep(u,"RECORD_SCREENING",{results:[...tests.keys()].map(testCode=>({testCode,resultCode:str(input["test:"+testCode])}))}));
  },
  a1:async(row,input)=>{
   const u=row.raw as Unit,storageCode=str(u.intakeStorageCode)||codeOf(input.place);
   if(!storageCode)return fail("storage_not_approved",409);
   return done(await unitStep(u,"SCREEN_REVIEW",{storageCode}));
  },
  // Reject: the bag goes to quarantine and can then only be destroyed.
  a2:async(row,input)=>withReason(input,reasonCode=>unitStep(row.raw as Unit,"QUARANTINE",{reasonCode})),
 },
 actFields:(row,step,ctx)=>{
  const u=row.raw as Unit,c=ctx as {rules?:Rule[]|null;required?:readonly BloodProduct[]}|null|undefined,rules=c?.rules;
  return step==="a0"?[...testsAsked(rules,c?.required,u.productCode)].map(x=>testField(x,c?.required)):step==="a1"&&!str(u.intakeStorageCode)?[placeField(rules)]:[];
 },
 // Receive a unit (V1260): the service gives the local unit number and the expiry from the facility's shelf life for the product.
 // Release: the service takes the second-check right or the screening-review right (BloodStore.requireChecker); a reject needs the review right.
 rights:{create:"m15:intake",act:{a0:"m15:intake",a1:["m15:second_check","m15:screen_review"],a2:"m15:screen_review"}},
 create:async(input:Input):Promise<ActResult>=>{
  const collectedAt=dayStart(input.f1),productCode=productCodeOf(input.f2);
  if(!collectedAt||!productCode)return fail("invalid_blood_reference");
  return done(await sendOnce("receive",{originRef:codeOf(input.f0),collectedAt,productCode,groupCode:str(input.f3),storageCode:codeOf(input.f4)||null}));
 },
 reasonAct:WHY_CODED,classic:base+"/blood-unit-intake-and-screening?classic=1",
};
/** A laboratory result of the blood bank as a register row, with who recorded, decided and checked it. */
const MATCH:Record<string,string>={COMPATIBLE:"Compatible",INCOMPATIBLE:"Not compatible"};
const labRow=(x:LabResult,all:LabResult[],names:Map<string,string>):RegRow=>({id:x.sampleRef,key:x.resultId,version:x.version,raw:x,patientRef:x.patientRef,at:x.recordedAt,
 st:x.status==="RECORDED"?"PENDING":x.status==="VERIFIED"?"OK":x.status==="REJECTED"?"REJECTED":"CLOSED",
 v:{f0:"",f1:x.sampleRef,f2:patientGroupOf(x,all),f3:str(x.unitRef),f4:MATCH[str(x.resultCode)]??str(x.resultCode),f5:day(x.validUntil)},
 log:[{at:x.recordedAt,by:personOf(names,x.recordedBy),what:(x.kind==="GROUPING"?b("Blood group recorded","Groupe sanguin saisi"):b("Cross-match recorded","Épreuve de compatibilité saisie"))},
  ...(x.pastValidity===true?[{at:x.recordedAt,by:personOf(names,x.recordedBy),what:b("Sample used longer than the hospital's days. Reason: "+(x.pastValidityReason||"not given"),"Échantillon utilisé au-delà des jours prévus. Motif : "+(x.pastValidityReason||"non indiqué"))}]:[]),
  ...(x.decidedAt?[{at:x.decidedAt,by:personOf(names,x.decidedBy),what:(x.status==="VERIFIED"?x.singlePerson?b("Verified by the same person","Validé par la même personne"):b("Verified by a second person","Validé par une deuxième personne"):b("Decided","Décidé"))}]:[]),
  ...(x.secondCheckedAt?[{at:x.secondCheckedAt,by:personOf(names,x.secondCheckedBy),what:b("Second check done afterwards","Second contrôle fait après")}]:[])]});
/** Verifies or refuses a laboratory result at the version read; the service decides who may. */
const verify=async(row:RegRow,input:Input):Promise<ActResult>=>{
 if(input.answer==="WRONG"&&str(input.note).trim().length>300)return fail("text_over_300");
 const decided=decisionOf(input);if(!decided)return fail("lab_refusal_reason_required");
 const r=await api<unknown>("POST","lab-decision/"+row.key,{body:{expectedVersion:row.version,...decided}});
 // The result is saved: keeping the bag is a help of the same press and never turns a saved check into a failure.
 if(r.ok&&decided.decision==="VERIFY")await keepChecked(row.raw as LabResult).catch(()=>{});
 return r.ok?{ok:true}:{ok:false,error:r.error,status:r.status};
};
const compat:Connector={
 read:async()=>{
  const [list,names,open,asked,options]=await Promise.all([api<LabResult[]>("GET","lab-results",{query:{limit:200}}),staffNames(),allUnits({open:"true"}),allPages<BloodReq>("requests"),readBloodOptions()]);
  const bags=open.ok?open.data:[];
  const r=fromClient(list,l=>l.map(x=>{
   const bag=x.kind!=="CROSSMATCH"?undefined:bags.find(u=>u.unitId===x.unitId&&upper(u.state)==="RESERVED"&&u.reservation?.patientRef===x.patientRef),kept=!!bag;
   return {...labRow(x,l,names),raw:{...x,kept},...(bag?.reservation?.holdEnded===true?{mark:HOLD_ENDED}:{}),...(kept?{facts:[[b("Kept for the patient","Gardée pour le patient"),str(x.unitRef)]] as [Bi,string][]}:{})};
  }));
  if(r.phase!=="ready"||!list.ok)return r;
  // Requests that no cross-match answers yet come first, as New: the form then opens with their patient, who is not searched a second time.
  const waiting=(asked.ok?asked.data:[]).filter(q=>["REQUESTED","ACKNOWLEDGED"].includes(upper(q.status))&&!list.data.some(x=>x.kind==="CROSSMATCH"&&x.patientRef===q.patientRef
   &&["RECORDED","VERIFIED"].includes(x.status)&&str(x.recordedAt)>=str(q.createdAt))).map((q):RegRow=>({id:q.requestId.slice(0,8).toUpperCase(),key:q.requestId,st:"NEW",raw:q,patientRef:q.patientRef,at:q.createdAt??null,log:[],v:{f0:"",f1:"",f2:"",f3:"",f4:"",f5:""},
    facts:[[b("Asked for","Demandé"),b(q.units+" x "+productWord(q.product),q.units+" x "+productFr(q.product))]]}));
  const free=bags.filter(u=>upper(u.state)==="AVAILABLE"&&!expired(u)).sort((x,y)=>str(x.expiresAt).localeCompare(str(y.expiresAt)));
  const choices:Choices={f3:{list:open.ok?free.map(u=>({v:u.unitRef,l:b([u.groupCode,productWord(u.productCode),day(u.expiresAt)].join(" · "),[u.groupCode,productFr(u.productCode),day(u.expiresAt)].join(" · "))})):null,
   other:b("No free bag has this number.","Aucune poche libre ne porte ce numéro."),unread:b("The free bags could not be read. Write the number on the bag.","Les poches libres n’ont pas pu être lues. Écrivez le numéro de la poche.")}};
  return {...r,rows:[...waiting,...r.rows],ctx:{choices,
   // The last day the sample may be used, from the hospital's setting; an earlier day can be chosen.
   start:{f5:facilityDayOf(new Date(Date.now()+options.sampleValidityDays*86_400_000).toISOString())??""},fill:Object.fromEntries(waiting.map(x=>[x.key,{[PATIENT_KEY]:x.patientRef}]))}};
 },
 patientField:"f0",
 createFields:[{k:"longer",l:b("Why the sample can still be used, only when its end is later than the hospital's days","Pourquoi l’échantillon peut encore servir, seulement si sa fin dépasse les jours prévus par l’hôpital"),t:"text",r:false}],
 // Only a bag that is kept now can be freed.
 offers:(row,step)=>step!=="a1"||(row.raw as {kept?:boolean}).kept===true,
 act:{a0:verify,
  a1:async(row,input)=>{
   const u=await api<Unit>("GET","unit/"+str((row.raw as LabResult).unitId));if(!u.ok)return done(u);
   return withReason(input,reasonCode=>unitStep(u.data,"RELEASE_RESERVATION",{reasonCode}));
  }},
 actFields:(_,step)=>step==="a0"?SECOND_CHECK:[],
 // New cross-match: the patient's group and the crossmatch are two laboratory results; each counts only after a second person verifies it.
 rights:{create:"m15:intake",act:{a0:["m15:second_check","m15:screen_review"],a1:"m15:reserve"}},
 create:async(input:Input):Promise<ActResult>=>{
  const patientRef=await patientOf(input[PATIENT_KEY]||input.f0),validUntil=dayEnd(input.f5),sampleRef=codeOf(input.f1);
  if(!patientRef)return fail("patient_not_found_exactly");
  if(!validUntil||!sampleRef)return fail("invalid_blood_reference");
  // Past the hospital's days the reason goes with the results; the service refuses only where the hospital chose that, never for an emergency.
  const options=await readBloodOptions(),longer=str(input.longer).trim().slice(0,300);
  if(await reasonMissing(patientRef,validUntil,longer,options))return fail("blood_sample_reason_needed",409);
  const why=longer.length>=3&&pastValidity(validUntil,options.sampleValidityDays)?{pastValidityReason:longer}:{};
  const u=await unitByNumber(input.f3);if(!isUnit(u))return u;
  // The group of this sample is recorded once: a second bag, or a retry after the cross-match failed, does not write it again for another check.
  const before=await api<LabResult[]>("GET","lab-results",{query:{limit:200}});
  const known=before.ok&&before.data.some(x=>x.kind==="GROUPING"&&(x.status==="RECORDED"||x.status==="VERIFIED")&&x.patientRef.toLowerCase()===patientRef.toLowerCase()
   &&x.sampleRef===sampleRef&&x.groupCode===str(input.f2)&&Date.parse(x.validUntil)>=Date.parse(validUntil));
  if(!known){
   const g=await sendOnce("lab-results",{kind:"GROUPING",patientRef,groupCode:str(input.f2),sampleRef,validUntil,...why});
   if(!g.ok)return done(g);
  }
  // "Compatible" is written with the word the hospital's own rule accepts, when it has one word for it.
  const accepted=[...new Set((await rulesInForce()??[]).map(x=>x.crossmatchAcceptedResult).filter((x):x is string=>!!x))];
  return done(await sendOnce("lab-results",{kind:"CROSSMATCH",patientRef,unitId:u.unitId,resultCode:str(input.f4)!=="Compatible"?"INCOMPATIBLE":accepted.length===1?accepted[0]:"COMPATIBLE",sampleRef,validUntil,...why}));
 },
 classic:base+"/compatibility-and-reservation?classic=1",
};
/** Issue a unit: the reserved unit to an independent receiver on shift (the carrier), with the transport box. The service re-checks
 * grouping, crossmatch and compatibility at this moment. The issue time is the service's clock. A free bag whose
 * cross-match was accepted is first kept for the patient, in the same press. */
const giveOut=async(input:Input):Promise<ActResult>=>{
  const found=await unitByNumber(input.f0);if(!isUnit(found))return found;
  // The patient the bag is kept for; for a free bag, the patients whose request is open (only such a bag can be kept in this press).
  let patient=await withNumber(input.f1,[found.reservation?.patientRef])??await patientOf(input.f1);
  if(!patient&&upper(found.state)==="AVAILABLE"){const due=await allPages<BloodReq>("requests");
   if(due.ok)patient=await withNumber(input.f1,due.data.filter(q=>["REQUESTED","ACKNOWLEDGED"].includes(upper(q.status))).map(q=>q.patientRef));}
  if(!patient)return fail("patient_not_found_exactly");
  let u=found;
  if(upper(u.state)==="AVAILABLE"){const kept=await keepFor(u,patient);if("refused" in kept)return kept.refused;u=kept.unit;}
  if(!samePatient(u,patient))return fail("patient_does_not_match_reservation",409);
  const carrier=fold(str(input.f2));
  if(carrier.length<2)return fail("custody_receiver_required");
  const [rs,names]=await Promise.all([api<{receiverId:string}[]>("GET","custody-receivers"),staffNames()]);
  if(!rs.ok)return {ok:false,error:rs.error,status:rs.status};
  // The carrier's name as drawn, among the staff on shift who may take custody: the full name first, then every word typed; or the first
  // 8 characters of the staff reference. Two people who fit are never guessed between.
  const called=(x:{receiverId:string})=>fold(names.get(x.receiverId.toLowerCase())??"");
  const byRef=carrier.length>=8?rs.data.filter(x=>x.receiverId.toLowerCase().startsWith(carrier)):[];
  const full=rs.data.filter(x=>called(x)===carrier);
  const who=byRef.length?byRef:full.length?full:rs.data.filter(x=>{const n=called(x).split(" ");return carrier.split(" ").every(w=>n.includes(w));});
  if(who.length!==1)return fail(who.length?"custody_receiver_ambiguous":"custody_receiver_not_on_shift",409);
  return done(await unitStep(u,"ISSUE",{receiverId:who[0].receiverId,transportRef:codeOf(input.f4),...(str(input.unpaidWhy).trim()?{paymentOverrideReason:str(input.unpaidWhy).trim()}:{})}));
 };
const issue:Connector={
 detail:unitHistory,
 read:async()=>{
  const [open,names,on,rules]=await Promise.all([allUnits({open:"true"}),staffNames(),api<{receiverId:string}[]>("GET","custody-receivers"),rulesInForce()]);
  const carriers=on.ok?on.data.map(x=>({v:x.receiverId.toLowerCase(),n:names.get(x.receiverId.toLowerCase())??""})).filter(x=>x.n).sort((x,y)=>x.n.localeCompare(y.n)):null;
  const r=fromClient(open,list=>list.filter(u=>["RESERVED","ISSUED","RETURNED"].includes(upper(u.state))).map(u=>{
   const s=upper(u.state),x=u.reservation;
   const row=unitRow(u,s==="RESERVED"?"NEW":s==="ISSUED"?(x?.wardReceivedAt?"DONE":"SENT"):"HELD",{f0:u.unitRef,f1:"",f2:nameOf(names,x?.issueReceiver),f3:x?.issuedAt?showTime(x.issuedAt,{part:"time"}):"",f4:""});
   return {...row,log:x?.wardReceivedAt?[{at:x.wardReceivedAt,by:personOf(names,x.wardReceivedBy),what:b("Received on the ward","Réceptionnée dans le service")}]:[]};
  }));
  // The colleagues on shift who may take the bag are offered by name; one alone is written already.
  const choices:Choices={f2:{list:carriers?.map(x=>({v:x.n,l:b(x.n,x.n)}))??null,other:b("Nobody on shift who may take blood has this name.","Personne de service habilité à prendre le sang ne porte ce nom."),
   unread:b("The staff on shift could not be read. Write the full name.","Le personnel de service n’a pas pu être lu. Écrivez le nom complet.")}};
  return r.phase==="ready"?{...r,ctx:{rules,carriers,choices,start:carriers?.length===1?{f2:carriers[0].n}:{}}}:r;
 },
 // The service keeps its own time of issue; the drawn field starts with now.
 start:()=>({f3:facilityClock(new Date())}),
 // Receive on the ward (V1292): the nurse signs for the bag; the service and the database refuse the person who issued it.
 rights:{create:"m15:issue",act:{a0:"m15:issue",a1:"m15:custody_receive",a2:"m15:return",a3:"m15:return_review"}},
 act:{
  // Hand over from the line: the bag and the patient number are still read and compared, only the carrier is chosen instead of written.
  a0:async(row,input)=>{
   const u=await unitByNumber(input.bag);if(!isUnit(u))return u;
   return u.unitId===row.key?giveOut({f0:input.bag,f1:input.patient,f2:input.carrier,f4:input.box,unpaidWhy:input.unpaidWhy??""}):fail("bag_is_not_this_one",409);
  },
  a1:async(row:RegRow):Promise<ActResult>=>done(await unitStep(row.raw as Unit,"RECEIVE_ON_WARD")),
  a2:async(row,input)=>{const conditionCode=reasonOf(input.why).slice(0,80);return conditionCode?done(await unitStep(row.raw as Unit,"RETURN",{conditionCode})):fail("reason_required");},
  // Another person than the one who took it back decides (service rule): back to an approved place, or destroyed.
  a3:async(row,input)=>{
   const reasonCode=reasonOf(input.found);if(!reasonCode)return fail("reason_required");
   if(input.decision==="AVAILABLE"&&!codeOf(input.place))return fail("storage_not_approved",409);
   return done(await unitStep(row.raw as Unit,"RETURN_REVIEW",{reasonCode,disposition:str(input.decision),...(input.decision==="AVAILABLE"?{storageCode:codeOf(input.place)}:{})}));
  },
 },
 actFields:(_,step,ctx)=>{
  const c=ctx as {rules?:Rule[]|null;carriers?:{v:string;n:string}[]|null}|null|undefined;
  if(step==="a0")return [{k:"bag",l:b("Number on the bag","Numéro sur la poche"),t:"text",r:true},{k:"patient",l:b("Patient number on the request","Numéro du patient sur la demande"),t:"text",r:true},
   {k:"carrier",l:b("Carrier","Porteur"),r:true,...(c?.carriers?.length?{t:"select" as const,o:c.carriers.map(x=>({v:x.v,l:b(x.n,x.n)}))}:{t:"text" as const})},{k:"box",l:b("Transport box","Glacière de transport"),t:"text",r:true}];
  if(step==="a3")return [{k:"found",l:b("Condition of the bag","État de la poche"),t:"text",r:true},{k:"decision",l:b("Decision","Décision"),t:"select",r:true,o:[{v:"AVAILABLE",l:b("Back to stock","Remettre en stock")},{v:"DISCARD",l:b("Destroy","Éliminer")}]},
   {...placeField(c?.rules),l:b("Storage (when it goes back to stock)","Stockage (si elle retourne en stock)"),r:false}];
  return [];
 },
 create:giveOut,
 classic:base+"/blood-unit-issue-and-return?classic=1",
};
const verifyScreen:Connector={
 detail:unitHistory,
 read:async()=>fromClient(await allUnits({state:"ISSUED"}),list=>list.filter(u=>upper(u.state)==="ISSUED").map(u=>
  unitRow(u,(u.reservation?.bedsideChecksPassed??0)>=2?"OK":"PENDING",{f0:"",f1:u.unitRef,f2:"",f3:""}))),
 // The witness scans the bag and the wristband like the first nurse; the service refuses the same person twice.
 rights:{create:"m15:bedside_verify",act:{a0:"m15:bedside_verify"}},
 act:{a0:async(row,input)=>{
  const patient=await patientOf(input.patient);if(!patient)return fail("patient_not_found_exactly");
  const u=row.raw as Unit,bag=await readOn(u,input.unit);if(typeof bag!=="string")return bag;
  return done(await unitStep(u,"BEDSIDE_CHECK",{scannedUnitRef:bag,scannedPatientRef:patient}));
 }},
 actFields:(_,step)=>step==="a0"?[{k:"unit",l:b("Number on the bag","Numéro sur la poche"),t:"text",r:true},{k:"patient",l:b("Patient number on the wristband","Numéro du patient sur le bracelet"),t:"text",r:true}]:[],
 reasonAct:b("scan the bag and the wristband with “Witness confirms”: a number that does not match is recorded and stops the transfusion.","scannez la poche et le bracelet avec « Le témoin confirme » : un numéro qui ne correspond pas est enregistré et arrête la transfusion."),
 // Start a check: one bedside check by the signed-in nurse, with the bag number and patient reference as scanned. A second, different
 // person must pass the same check; a mismatch is recorded and stops the transfusion (service rule).
 create:async(input:Input):Promise<ActResult>=>{
  const patient=await patientOf(input.f0);if(!patient)return fail("patient_not_found_exactly");
  const u=await unitByNumber(input.f1);if(!isUnit(u))return u;
  return done(await unitStep(u,"BEDSIDE_CHECK",{scannedUnitRef:u.unitRef/* the one bag with this number, whatever letters were typed */,scannedPatientRef:patient}));
 },
 classic:base+"/bedside-transfusion-verification?classic=1",
};
const monitor:Connector={
 // The unit stays ADMINISTERED for good; its reservation says whether the transfusion is still running (COMPLETED = finished).
 read:async()=>fromClient(await allUnits({state:"ADMINISTERED"}),list=>list.filter(u=>upper(u.state)==="ADMINISTERED").map(u=>
  unitRow(u,u.reservation?.reactionOpen?"ALERT":upper(u.reservation?.status)==="COMPLETED"?"DONE":"PROGRESS",{f0:"",f1:u.unitRef,f2:"",f3:"",f4:""}))),
 detail:timeline,
 rights:{create:"m15:administer",act:{a0:"m15:monitor",a1:"m15:monitor",a2:"m15:monitor",a3:"m15:monitor"}},
 act:{
  a0:async(row,input)=>{const note=words500(input.why);return note===null?fail("text_over_500"):done(await unitStep(row.raw as Unit,"RECORD_OBSERVATION",{observationCode:"OBSERVATION",note}));},
  a1:async(row,input)=>{
   const volumeMl=Number(input.volume);if(!Number.isInteger(volumeMl)||volumeMl<1||volumeMl>2000)return fail("transfused_volume_invalid");
   return done(await unitStep(row.raw as Unit,"COMPLETE_TRANSFUSION",{volumeMl}));
  },
  // Suspected reaction: stop. Category and grade are left for the physician's review; the doctors are told by the service at once.
  a2:async(row,input)=>{const note=words500(input.why);return note===null?fail("text_over_500"):done(await reactionStep(row.raw as Unit,note));},
  // Escalate to doctor: a message to the doctor who asked for the blood and to the reviewers on shift, kept on the timeline. The line stays
  // urgent until a physician has reviewed the reaction (service rule), so it does not close here.
  a3:async(row,input)=>{const note=words500(input.why);return note===null?fail("text_over_500"):done(await unitStep(row.raw as Unit,"ESCALATE_REACTION",{note}));},
 },
 actFields:(_,step)=>step==="a1"?[{k:"volume",l:b("Volume given (mL)","Volume transfusé (mL)"),t:"number",r:true}]:[],
 // Start a transfusion: needs two passed bedside checks (service), then the observations before are kept as the first observation.
 create:async(input:Input):Promise<ActResult>=>{
  const patient=await patientOf(input.f0);if(!patient)return fail("patient_not_found_exactly");
  const u=await unitByNumber(input.f1);if(!isUnit(u))return u;
  if(!samePatient(u,patient))return fail("patient_does_not_match_reservation",409);
  const before=[str(input.f2).trim()?"Start "+str(input.f2).trim():"",str(input.f3).trim()].filter(Boolean).join(" · ");
  if(before.length>500)return fail("text_over_500");
  // The transfusion started but its first observations did not reach the service: pressing again writes only those, it does not start twice.
  if(before&&upper(u.state)==="ADMINISTERED"&&upper(u.reservation?.status)==="ADMINISTERED"){
   const seen=await api<TxEvent[]>("GET","transfusion/"+u.unitId);if(!seen.ok)return done(seen);
   const first=seen.data.find(e=>e.kind==="OBSERVATION");
   if(!first)return done(await unitStep(u,"RECORD_OBSERVATION",{observationCode:"PRE_TRANSFUSION",note:before}));
   if(first.observationCode==="PRE_TRANSFUSION"&&first.note===before)return {ok:true};
  }
  const started=await unitStep(u,"ADMINISTER");
  if(!started.ok)return done(started);
  return before?done(await unitStep({...u,version:(started.data as Unit|null)?.version??u.version+1},"RECORD_OBSERVATION",{observationCode:"PRE_TRANSFUSION",note:before})):{ok:true};
 },
 classic:base+"/transfusion-monitoring-and-reaction?classic=1",
};
const reactions:Connector={
 read:async()=>{const [list,names]=await Promise.all([api<OpenReaction[]>("GET","open-reactions"),staffNames()]);return fromClient(list,l=>l.map(x=>({id:x.unitRef,key:x.unitId,version:x.version,raw:x,patientRef:x.patientRef,at:x.reportedAt,
  // Reported means under investigation: the doctors were told at once, so there is no separate step to start it. What is left is the doctor's conclusion.
  st:"PROGRESS",v:{f0:"",f1:x.unitRef,f2:[x.category?words(x.category):"",x.severity?words(x.severity):""].filter(Boolean).join(" · "),f3:""},
  log:x.reportedAt?[{at:x.reportedAt,by:personOf(names,x.reportedBy),what:b("Reaction reported","Réaction signalée")}]:[]})));},
 detail:timeline,
 // Conclude: the review by a doctor who is not the one who reported it (service rule). The reason written is the conclusion.
 act:{a1:async(row,input)=>{const x=row.raw as OpenReaction,note=words500(input.why);if(note===null)return fail("text_over_500");return done(await sendOnce("action/"+x.unitId,{action:"REVIEW_REACTION",expectedVersion:x.version,
  review:{imputability:str(input.imputability),category:str(input.category)||null,severity:str(input.severity)||null,note}}));}},
 actFields:(_,step)=>step==="a1"?REVIEW:[],
 // Report a reaction on the running transfusion: category and grade are left for the physician's review (NOT_YET_KNOWN, NOT_YET_GRADED).
 rights:{create:"m15:monitor",act:{a1:"m15:reaction_review"}},
 create:async(input:Input):Promise<ActResult>=>{
  const patient=await patientOf(input.f0);if(!patient)return fail("patient_not_found_exactly");
  const u=await unitByNumber(input.f1);if(!isUnit(u))return u;
  if(!samePatient(u,patient))return fail("patient_does_not_match_reservation",409);
  const note="Signs: "+str(input.f2).trim()+"\nAction taken: "+str(input.f3).trim();
  if(note.length>500)return fail("text_over_500");
  return done(await reactionStep(u,note));
 },
 classic:base+"/transfusion-monitoring-and-reaction?classic=1",
};
/** One command id per intent (route + inputs + row version): a retry after a lost or 5xx answer resends the same id, so the service replays
 * the first answer instead of refusing with stale_version; a definite answer settles it. */
const sendOnce=async(route:string,body:Record<string,unknown>)=>{
 const intent=requestIntent("POST","M15/"+route,body);
 const r=await api<unknown>("POST",route,{body:{commandId:clientIntents.id(intent),...body}});
 clientIntents.settle(intent,r.status);
 return r;
};
const discards:Connector={
 detail:unitFile,
 read:async()=>fromClient(await allUnits({state:"DISCARDED"}),l=>l.filter(u=>upper(u.state)==="DISCARDED").map(u=>
  unitRow(u,"DONE",{f0:u.unitRef,f1:""}))),
 rights:{create:"m15:discard"},
 create:async(input:Input):Promise<ActResult>=>{
  const reasonCode=DISCARD_REASON[str(input.f1)];if(!reasonCode)return fail("invalid_blood_reference");
  const u=await unitByNumber(input.f0);if(!isUnit(u))return u;
  return done(await unitStep(u,"DISCARD",{reasonCode}));
 },
 reasonAct:WHY_CODED,
 classic:base+"/blood-unit-inventory?classic=1",
};
/** Donors and collection (V621, GET/POST M15/donors, POST M15/donors/{id}/step). Eligibility is judged by the service against the facility's donor limits. */
type Donor={donorId:string;donorRef:string;name:string;sex:string;ageYears:number;telephone?:string|null;screeningAnswers:string;haemoglobinGdl:number;status:string;registeredBy?:string|null;
 bagRef?:string|null;deferralReason?:string|null;version:number;createdAt?:string;updatedAt?:string;bagInUnits?:boolean};
const DONOR_ST:Record<string,string>={REGISTERED:"NEW",ELIGIBLE:"PROGRESS",COLLECTED:"DONE",DEFERRED:"REJECTED"};
/** One step of a donor's file, sent once per intent, with the reason when one was written. */
const donorStep=(action:string)=>async(row:RegRow,input:Input):Promise<ActResult>=>{
 const r=await sendOnce("donor-step/"+row.key,{expectedVersion:row.version,action,reason:str(input.why).trim()||null,...(codeOf(input.bag)?{bagRef:codeOf(input.bag)}:{})});
 return r.ok?{ok:true}:{ok:false,error:r.error,status:r.status};
};
/** What a donor's page also shows: why the donor was refused, who registered them, and the bag that was collected with the way to it. */
const donorFile=async(row:RegRow)=>{
 const x=row.raw as Donor,bag=str(x.bagRef);
 const [names,units]=await Promise.all([staffNames(),upper(x.status)==="COLLECTED"&&bag&&x.bagInUnits?allUnits():null]);
 const mine=units?.ok?units.data.filter(u=>u.unitRef===bag||u.originRef===bag):[];
 const related:RelatedList[]=upper(x.status)!=="COLLECTED"||!bag||units&&!units.ok&&units.status===403?[]:[{id:"bag",screen:x.bagInUnits?"units":"intake",title:b("Bag collected","Poche prélevée"),
  columns:[b("Bag number","Numéro de poche"),b("State","État")],none:b("This bag is not in the inventory.","Cette poche n’est pas dans l’inventaire."),
  rows:!x.bagInUnits?[{cells:[bag,b("Not received by the blood bank yet","Pas encore réceptionnée par la banque de sang")],ref:bag}]:units?.ok?mine.map(u=>({cells:[u.unitRef,bagState(u)],ref:u.unitRef})):null}];
 return {related,extra:str(x.deferralReason)?[[b("Why the donor was refused","Motif du refus"),str(x.deferralReason)]] as Extra:[],
  log:x.createdAt?[{at:x.createdAt,by:personOf(names,x.registeredBy),what:b("Donor registered","Donneur enregistré")}]:[]};
};
const donors:Connector={
 detail:donorFile,
 read:async()=>fromClient(await allPages<Donor>("donors"),l=>l.map(x=>({id:x.donorRef,key:x.donorId,st:DONOR_ST[upper(x.status)]??"NEW",version:x.version,raw:x,
  at:x.createdAt??null,log:[],v:{f0:x.name,f1:upper(x.sex)==="MALE"?"Male":"Female",f2:String(x.ageYears),f3:str(x.telephone),f4:x.screeningAnswers,f5:String(x.haemoglobinGdl),f6:str(x.bagRef)}}))),
 rights:{create:"m15:intake",act:{a0:"m15:intake",a1:"m15:intake",a2:"m15:intake"}},
 create:async(input:Input):Promise<ActResult>=>{
  const r=await sendOnce("donors",{name:str(input.f0).trim(),sex:str(input.f1)==="Male"?"MALE":"FEMALE",ageYears:Number(input.f2),
   telephone:str(input.f3).trim()||null,screeningAnswers:str(input.f4).trim(),haemoglobinGdl:Number(input.f5),bagRef:codeOf(input.f6)||null});
  return r.ok?{ok:true}:{ok:false,error:r.error,status:r.status};
 },
 // The bag number is optional when the donor is registered and the service refuses a collection without one: it is asked here when it is missing.
 actFields:(row,step)=>step==="a1"&&!str(row.v.f6).trim()?[{k:"bag",l:b("Bag number","Numéro de poche"),t:"text",r:true}]:[],
 act:{a0:donorStep("ELIGIBLE"),a1:donorStep("COLLECT"),a2:donorStep("DEFER")},
 // Correct details (V780): only the fields that changed are sent; sex, age, haemoglobin and answers only before eligibility (service rule).
 correct:async(row:RegRow,input:Input):Promise<ActResult>=>{
  const was=row.v,body:Record<string,unknown>={expectedVersion:row.version,reason:str(input.why).trim()};
  const changed=(k:string)=>str(input[k]).trim()!==str(was[k]).trim();
  if(changed("f0"))body.name=str(input.f0).trim();
  if(changed("f1"))body.sex=str(input.f1)==="Male"?"MALE":"FEMALE";
  if(changed("f2"))body.ageYears=Number(input.f2);
  if(changed("f3"))body.telephone=str(input.f3).trim();
  if(changed("f4"))body.screeningAnswers=str(input.f4).trim();
  if(changed("f5"))body.haemoglobinGdl=Number(input.f5);
  const r=await sendOnce("donor-correction/"+row.key,body);
  return r.ok?{ok:true}:{ok:false,error:r.error,status:r.status};
 },
 reasonAct:b("eligibility is checked by the service against the hospital's donor age and haemoglobin limits; collection uses the bag number written when the donor was registered, or asks for it.",
  "l’aptitude est vérifiée par le service selon les limites d’âge et d’hémoglobine de l’hôpital ; le prélèvement utilise le numéro de poche saisi à l’enregistrement du donneur, ou le demande."),
};
/** Ward and doctor blood requests (V600/V630, GET/POST M15/requests through the blood bank proxy). */
type BloodReq={requestId:string;patientRef:string;product:string;units:number;urgency:string;indication:string;status:string;version:number;requestedBy?:string;createdAt?:string;decidedAt?:string|null;decidedBy?:string|null;refusalReason?:string|null;
 haemoglobin?:number|null;consentRecorded?:boolean;requiredBy?:string|null;
 /** V1334: a doctor signed that the blood is given before the group and cross-match are known. */
 emergencyReason?:string|null;emergencySignedBy?:string|null;emergencySignedAt?:string|null;emergencyReviewedBy?:string|null;emergencyReviewedAt?:string|null;emergencyReviewOutcome?:string|null};
/** The emergency release of a request, as lines of its history. */
const releaseLog=(x:BloodReq,names:Map<string,string>)=>[
 ...(x.emergencySignedAt?[{at:x.emergencySignedAt,by:personOf(names,x.emergencySignedBy),what:b("Emergency release signed","Délivrance en urgence vitale signée"),note:x.emergencyReason??undefined}]:[]),
 ...(x.emergencyReviewedAt?[{at:x.emergencyReviewedAt,by:personOf(names,x.emergencyReviewedBy),what:x.emergencyReviewOutcome==="JUSTIFIED"?b("Emergency release reviewed: justified","Délivrance en urgence revue : justifiée"):b("Emergency release reviewed: not justified","Délivrance en urgence revue : non justifiée")}]:[])];
/** "Ward: ..." and "Prescriber: ..." as the drawn request form writes them under the indication (create below). */
const lineOf=(text:string,label:string)=>text.split("\n").find(l=>l.startsWith(label+": "))?.slice(label.length+2).trim()??"";
const indicationOf=(text:string)=>text.split("\n").filter(l=>!/^(Ward|Prescriber): /.test(l)).join("\n").trim();
const REQ_ST:Record<string,string>={REQUESTED:"NEW",ACKNOWLEDGED:"PROGRESS",CROSSMATCHED:"PROGRESS",RESERVED:"PROGRESS",ISSUED:"PROGRESS",CLOSED:"DONE",CANCELLED:"REJECTED",REFUSED:"REJECTED"};
/** The state of a bag in words, on the page of a donor or of a request. */
const BAG_STATE:Record<string,Bi>={RECEIVED:b("Being tested","En cours d’analyse"),QUARANTINED:b("Held: do not use","Bloquée : ne pas utiliser"),AVAILABLE:b("In stock","En stock"),RESERVED:b("Kept for the patient","Gardée pour le patient"),
 ISSUED:b("Issued","Délivrée"),ADMINISTERED:b("Transfused","Transfusée"),RETURNED:b("Returned: to check","Retournée : à vérifier"),DISCARDED:b("Destroyed","Éliminée")};
const bagState=(u:Unit):Bi=>BAG_STATE[upper(u.state)]??b(words(u.state),words(u.state));
const MATCH_STATE:Record<string,Bi>={RECORDED:b("Waiting for a second person","En attente d’une deuxième personne"),VERIFIED:b("Verified","Validée"),REJECTED:b("Refused","Refusée"),REVOKED:b("Withdrawn","Retirée")};
/** What was done for a request: the cross-matches of the patient since it was asked, and the bags kept or issued for it. A request without a cross-match
 * leads to the one to do, with the patient already chosen. A list this job may not read is left out. */
const requestFile=async(x:BloodReq):Promise<RelatedList[]>=>{
 const [tests,bags]=await Promise.all([api<LabResult[]>("GET","lab-results",{query:{limit:200}}),allUnits()]);
 const made=tests.ok?tests.data.filter(t=>t.kind==="CROSSMATCH"&&t.patientRef===x.patientRef&&str(t.recordedAt)>=str(x.createdAt)):null;
 const toDo=["REQUESTED","ACKNOWLEDGED"].includes(upper(x.status))&&!made?.some(t=>t.status==="RECORDED"||t.status==="VERIFIED");
 const denied=(r:Result<unknown>)=>!r.ok&&r.status===403;
 return [...(denied(tests)?[]:[{id:"matches",screen:"compat",title:b("Cross-matches","Épreuves de compatibilité"),columns:[b("Sample","Échantillon"),b("Bag","Poche"),b("Result","Résultat"),b("State","État")],none:b("No cross-match since this request.","Aucune épreuve depuis cette demande."),
   rows:made&&[...(toDo?[{cells:[b("Not done yet","Pas encore faite"),"","",""],ref:x.requestId.slice(0,8).toUpperCase()}]:[]),
    ...made.map(t=>({cells:[t.sampleRef,str(t.unitRef),t.resultCode==="COMPATIBLE"?b("Compatible","Compatible"):t.resultCode==="INCOMPATIBLE"?b("Not compatible","Non compatible"):words(str(t.resultCode)),MATCH_STATE[t.status]??words(t.status)],ref:t.resultId}))]}]),
  ...(denied(bags)?[]:[{id:"bags",screen:"units",title:b("Bags for this request","Poches de cette demande"),columns:[b("Bag number","Numéro de poche"),b("Blood group","Groupe sanguin"),b("State","État")],none:b("No bag is kept or issued yet.","Aucune poche réservée ni délivrée."),
   rows:bags.ok?bags.data.filter(u=>u.reservation?.requestRef===x.requestId&&["RESERVED","ISSUED","ADMINISTERED","RETURNED"].includes(upper(u.state))).map(u=>({cells:[u.unitRef,u.groupCode,bagState(u)],ref:u.unitRef})):null}])];
};
/** Decides a blood request; only a refusal carries a reason. */
const reqDecide=(action:string)=>async(row:RegRow,input?:Record<string,string|boolean>):Promise<ActResult>=>{
 const reason=action==="REFUSE"?str(input?.why).trim():undefined;
 const r=await sendOnce("request-decision/"+row.key,{expectedVersion:row.version,action,...(reason!==undefined?{reason}:{})});
 return r.ok?{ok:true}:{ok:false,error:r.error,status:r.status};
};
const requests:Connector={
 read:async()=>{const [list,names]=await Promise.all([allPages<BloodReq>("requests"),staffNames(),readBloodOptions()]);
  // The bags are read only when a request was issued. A job that may not read them, or a failed read, shows the request as before.
  const issued=list.ok&&list.data.some(x=>upper(x.status)==="ISSUED")?await allUnits():null,bags=issued?.ok?issued.data:[];
  const r=fromClient(list,l=>l.map(x=>({...dueMark(dueAgain(x,bags)),id:x.requestId.slice(0,8).toUpperCase(),key:x.requestId,st:REQ_ST[upper(x.status)]??"NEW",
  version:x.version,raw:x,patientRef:x.patientRef,at:x.createdAt??null,log:requestLog(x,id=>personOf(names,id),releaseLog(x,names)),
  v:{f0:"",f1:lineOf(x.indication,"Ward"),f2:productWord(x.product),f3:String(x.units),f4:Object.keys(URGENCY).find(k=>URGENCY[k]===x.urgency)??words(x.urgency),f5:indicationOf(x.indication),
   f6:lineOf(x.indication,"Prescriber")||nameOf(names,x.requestedBy),f7:String(x.consentRecorded===true)}})));
  return r.phase==="ready"?{...r,ctx:{offered:{f2:productChoices()}}}:r;},
 // What the doctor's form also sends and the drawn columns do not carry: the technician reads it on the opened request.
 detail:async(row:RegRow)=>{
  const x=row.raw as BloodReq,extra:[Bi,string][]=[];
  extra.push([b("Haemoglobin","Hémoglobine"),x.haemoglobin!=null?x.haemoglobin+" g/dL":"—"]);
  if(x.emergencySignedAt)extra.push([b("Emergency release","Délivrance en urgence vitale"),(x.emergencyReason??"")+" · "+showTime(x.emergencySignedAt)]);
  extra.push([b("Needed by","Nécessaire avant"),x.requiredBy?showTime(x.requiredBy):"—"]);
  return {extra,related:await requestFile(x)};
 },
 act:{a0:reqDecide("ACKNOWLEDGE"),a1:reqDecide("CLOSE"),a2:reqDecide("REFUSE")},
 reasonAct:b("a request is closed once its units are issued; only the person who asked can cancel it, from the patient record.","une demande se clôt une fois les poches délivrées ; seul le demandeur peut l’annuler, depuis le dossier du patient."),
 // Request blood: ward and prescriber travel with the indication. Consent is claimed only when the requester ticks "Transfusion consent
 // obtained" (owner decision 2026-12-19); while the hospital requires consent (M15 blood_request_consent_required) an unticked request is refused.
 patientField:"f0",
 rights:{create:"m15:request",act:{a0:"m15:reserve",a1:"m15:reserve",a2:"m15:reserve"}},
 create:async(input:Input):Promise<ActResult>=>{
  const patientRef=await patientOf(input[PATIENT_KEY]||input.f0);if(!patientRef)return fail("patient_not_found_exactly");
  const product=productCodeOf(input.f2),urgency=URGENCY[str(input.f4)];
  if(!product||!urgency)return fail("invalid_blood_action");
  const indication=[str(input.f5).trim(),"Ward: "+str(input.f1).trim(),"Prescriber: "+str(input.f6).trim()].join("\n");
  if(indication.length>1000)return fail("text_over_1000");
  return done(await sendOnce("requests",{patientRef,product,units:Number(input.f3),urgency,indication,consentRecorded:input.f7===true}));
 },
};

export const BLOOD:Connectors={donors,intake,units,requests,compat,issue,verify:verifyScreen,monitor,reactions,discards};
