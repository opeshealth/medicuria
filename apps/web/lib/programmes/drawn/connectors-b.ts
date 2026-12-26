/**
 * Programme pages part B (labreview, lookup, mtest, plan, severe, outcome, outcomes): readings through existing programmes services.
 * - Care links (GET mal/links?page=MAL-F-Pnn): references to the owner records (lab M11, prescription M08/M09/M13, admission M04/M16); never a copy.
 * - Health ID requests (GET health-ids/requests): the request to OHN and the Health ID OHN issued. Medicuria never makes one up.
 * - Outcomes (GET mal/outcomes): every recorded case outcome with its case, newest first.
 * Read only: the drawn steps stay "not connected" until a service takes them with the fields the drawing asks for.
 * Kept apart from connectors.ts (merged into CONNECTORS at the end of that file) so two writers do not edit the same lines.
 */
import type {Conn,Item,Raw} from "./connectors.ts";

const str=(v:unknown)=>v===null||v===undefined?"":Array.isArray(v)?v.map(String).join(", "):typeof v==="object"?"":String(v);
const day=(v:unknown)=>{const x=str(v);return /^\d{4}-\d\d-\d\d/.test(x)?x.slice(0,10):x;};
const items=(b:unknown):Raw[]|null=>{if(!b||typeof b!=="object")return null;const x=(b as Raw).items;return Array.isArray(x)?x as Raw[]:null;};
const num=(v:unknown)=>typeof v==="number"?String(v):str(v);
const money=(amount:unknown,cur:unknown)=>amount===null||amount===undefined||amount===""?"":str(amount)+(cur?" "+str(cur):"");
/** An owner view answers {state:"READ", <key>:[...]}; any other state is not a list (never shown as empty). */
const read=(key:string)=>(b:unknown):Raw[]|null=>{const o=b as Raw|null;return o&&o.state==="READ"&&Array.isArray(o[key])?o[key] as Raw[]:null;};
const trend=(now:unknown,before:unknown)=>{const a=Number(now),b=Number(before);return Number.isFinite(a)&&Number.isFinite(b)?(a>b?"Up|En hausse":a<b?"Down|En baisse":"Stable|Stable"):"";};
const AUTH_STATE:Record<string,string>={DRAFT:"NEW",SUBMITTED:"SENT",APPROVED:"OK",DENIED:"REJECTED",EXPIRED:"CLOSED",CANCELLED:"CLOSED"};
const INTERVENTION_STATE:Record<string,string>={RECORDED:"DONE",VOIDED:"OFF"};
const short=(id:string)=>id.length>14?id.slice(0,8):id;

/** Stored status to drawn state, for these pages only (the shared STATE_MAP is not changed). */
const LINK_STATE:Record<string,string>={ACTIVE:"DONE",WITHDRAWN:"OFF"};
const HID_STATE:Record<string,string>={PENDING:"PENDING",ISSUED:"DONE",FAILED:"HELD"};
const OUTCOME_STATE:Record<string,string>={PROPOSED:"NEW",REVIEWED:"DONE",REJECTED:"REJECTED",SUPERSEDED:"OFF"};
/** The drawn outcome words; a stored outcome the drawing has no word for is shown as stored. */
export const OUTCOME_WORD:Record<string,string>={RECOVERED:"Cured|Guéri",TRANSFERRED_OUT:"Referred|Référé",LOST_TO_FOLLOW_UP:"Lost|Perdu de vue",DIED:"Died|Décédé",
 ON_TREATMENT:"On treatment|En traitement",UNKNOWN:"Unknown|Inconnu"};
const KIND_WORD:Record<string,string>={LAB_ORDER:"Lab order|Demande d'analyse",LAB_RESULT:"Lab result|Résultat d'analyse",PRESCRIPTION:"Prescription|Prescription",
 ADMINISTRATION:"Administration|Administration",DISPENSE:"Dispensing|Dispensation",ADMISSION:"Admit|Admettre",DISCHARGE:"Discharge|Sortie",REFERRAL:"Transfer|Transférer"};

const st=(v:unknown,map:Record<string,string>)=>{const k=str(v).toUpperCase();return k?(map[k]??k):"";};
function row(r:Raw,ref:string,state:string,v:string[],at?:unknown):Item{
 const id=str(r.id)||ref;const vals:Record<string,string>={};v.forEach((x,i)=>{vals["f"+i]=x;});
 return {id,ref:ref||short(id),st:state,v:vals,at:at?str(at):undefined,version:typeof r.version==="number"?r.version:undefined,raw:r,
  patientRef:typeof r.patientRef==="string"?r.patientRef:undefined};
}
const link=(page:string,f:(r:Raw)=>string[]):Conn=>({read:{path:"mal/links?page="+page,list:items,row:r=>row(r,str(r.targetRef),st(r.status,LINK_STATE),f(r),r.createdAt)}});
/** The whole number of the case, never a cut one: the page finds the patient by it (caseWords). */
const caseOf=(r:Raw)=>str(r.episodeRef)||str(r.caseId);
/** The same, short, for the reference printed beside the line. */
const caseRefOf=(r:Raw)=>str(r.episodeRef)||short(str(r.caseId));

export const PART_B:Record<string,Conn>={
 // MAL-F-P04: laboratory results the lab relay brought in (LAB_RESULT links): patient, test, result.
 labreview:{read:{path:"mal/links?page=MAL-F-P04",list:b=>items(b)?.filter(x=>str(x.kind)==="LAB_RESULT")??null,
  row:r=>row(r,str(r.targetRef),st(r.status,LINK_STATE),[str(r.patientRef),str(r.testCode),str(r.targetRef)+(r.targetVersion?" v"+str(r.targetVersion):"")],r.createdAt)}},
 // MAL-F-P03: test orders linked to the case (the result itself stays in the laboratory, M11).
 mtest:link("MAL-F-P03",r=>[str(r.patientRef),str(r.testCode),""]),
 // MAL-F-P07: prescription, administration and dispensing records linked to the case.
 plan:link("MAL-F-P07",r=>[str(r.caseId),"",KIND_WORD[str(r.kind)]?KIND_WORD[str(r.kind)]+" - "+str(r.targetRef):str(r.targetRef),""]),
 // MAL-F-P08: admission, discharge and referral records linked to the case.
 severe:link("MAL-F-P08",r=>[str(r.caseId),"",str(r.kind)==="ADMISSION"?"Admit|Admettre":str(r.kind)==="REFERRAL"?"Transfer|Transférer":KIND_WORD[str(r.kind)]??str(r.kind),str(r.targetRef)]),
 // Health ID requests sent to OHN; the Health ID column is only what OHN issued.
 lookup:{read:{path:"health-ids/requests",list:items,row:r=>row(r,str(r.healthId),st(r.status,HID_STATE),[str(r.healthId),str(r.patientRef),""],r.createdAt)}},
 // Every recorded outcome with its case.
 outcome:{read:{path:"mal/outcomes",list:items,row:r=>row(r,caseRefOf(r),st(r.status,OUTCOME_STATE),[caseOf(r),OUTCOME_WORD[str(r.outcome)]??str(r.outcome),day(r.outcomeDate),str(r.reason)],r.createdAt)}},
 outcomes:{read:{path:"mal/outcomes",list:items,row:r=>row(r,caseRefOf(r),st(r.status,OUTCOME_STATE),[caseOf(r),OUTCOME_WORD[str(r.outcome)]??str(r.outcome),str(r.sourceRef)],r.createdAt)}},
 // MAL-F-P01 breakdown by month (GET mal/overview/breakdown). The programmes service keeps no ward, so the unit column stays empty.
 mover:{read:{path:"mal/overview/breakdown",list:items,row:r=>row({...r,id:str(r.period)},str(r.period),"OPEN",[str(r.unit),num(r.feverCases),num(r.tested),num(r.positive),num(r.deaths),str(r.period)])}},
 // FIN-F-P08 payers (GET fin/receivables): billed = the payer's open and settled allocations on issued invoices; received = its settled allocations (billing M19).
 payer:{read:{path:"fin/receivables",list:read("payers"),row:r=>row({...r,id:str(r.payerRef)+"-"+str(r.currency)},str(r.payerRef),"ACTIVE",[str(r.payerRef),money(r.billedMinor,r.currency),money(r.receivedMinor,r.currency)],r.oldestIssued)}},
 // UHC-F-P06 pre-authorisations read live from insurance (M20), which keeps the request and the payer's answer.
 reserve:{read:{path:"uhc/preauthorisations",list:read("items"),row:r=>row(r,"",st(r.status,AUTH_STATE),[str(r.patientRef),str(r.coverageRef),money(r.approvedMinor??r.estimateMinor,r.currency),day(r.requestedTo)])}},
 // Surveillance board (GET sur/weekly): this week against the hospital's weekly threshold (a facility setting); trend against last week.
 sdash:{read:{path:"sur/weekly",list:items,row:r=>row({...r,id:str(r.conditionCode)},str(r.conditionCode),str(r.status),[str(r.labelEn||r.conditionCode),num(r.thisWeek),num(r.threshold),trend(r.thisWeek,r.lastWeek)])}},
 // MAL-F-P11 vaccinations (GET mal/interventions?kind=VACCINATION); the vaccine comes from the hospital's approved VACCINE list. No lot or next dose is stored yet.
 vaccine:{read:{path:"mal/interventions?kind=VACCINATION",list:items,row:r=>row(r,"",st(r.status,INTERVENTION_STATE),[str(r.patientRef),[str(r.productCode),str(r.quantity),str(r.unit)].filter(Boolean).join(" "),"",day(r.deliveredAt),"",""],r.deliveredAt)}}
};
