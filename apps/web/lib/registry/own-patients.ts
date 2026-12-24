import {cachedGetJson} from "../request-cache.mjs";
import type {FoundPatient,PatientSearch} from "./find-patients.ts";
import {readNamesTogether,type NameRecord} from "./names-together.ts";
/**
 * The top search of a job that may not search the whole patient registry (the service gives that right to reception and the doctors): it looks
 * among the patients on the lists the job already reads for its own work, and nowhere else. It never sends the registry search, so nothing is
 * refused and nothing is widened: each list is still checked by its own service.
 */
export type OwnList="nurse"|"laboratory"|"billing";
type Source={url:string;list:string;id:string;name?:string};
const SOURCES:Record<OwnList,Source[]>={
 // The two lists of the nurse's Patients page: the triage queue and the nurse's beds this shift.
 nurse:[{url:"/api/clinical/triage/facility-queue?view=FACILITY_QUEUE",list:"items",id:"patientId"},{url:"/api/beds/proxy/my-shift-assignments",list:"patients",id:"patientId"}],
 // The list of the laboratory's Patients page: the patients of its orders.
 laboratory:[{url:"/api/lab/proxy/orders",list:"orders",id:"patientId"}],
 // The open accounts, which carry the name the billing service keeps for its own papers.
 billing:[{url:"/api/billing-and-cashier/proxy/worklists/patient-debt?kind=ALL&limit=200",list:"items",id:"patientRef",name:"patientName"}]};
/** The billing service answers at most this many accounts at once. */
const BILLING_LIMIT=200;
/** The most patients named for one search box (six reads of fifty). Beyond it the person is told the list is not whole. */
const MAX_NAMED=300;
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const AREA:Record<string,OwnList>={M03:"nurse",M04:"nurse",M10:"nurse",M11:"laboratory",M19:"billing"};
const MODULE:Record<OwnList,string[]>={nurse:["M03","M04"],laboratory:["M11"],billing:["M19"]};
const open=(s?:string)=>s==="available"||s==="check";
/** How the top search may look for patients: the registry, the lists of the job's own work, or not at all (null). */
export function patientSearchBy(statuses:Readonly<Record<string,string|undefined>>,area:string|null|undefined):"registry"|OwnList|null{
 // Only a clear "no" from the service changes the search; while the rights are unknown the registry is asked and answers for itself.
 if(statuses["read.patientSearch"]!=="role")return "registry";
 const own=area?AREA[area]:undefined;
 if(!own||!MODULE[own].some(m=>open(statuses[m])))return null;
 // Without the right to read names, a nursing or laboratory list could be searched by record number only: that is not a patient search.
 if(own==="billing"?statuses["read.billing"]==="role":statuses["read.patients"]==="role")return null;
 return own;
}
/** The words of the search button and box when it does not search the registry: they say what is searched. */
export const OWN_SEARCH_WORDS:Record<OwnList|"none",{en:string;fr:string}>={
 nurse:{en:"Search my patients (name or record number)",fr:"Rechercher mes patients (nom ou n° de dossier)"},
 laboratory:{en:"Search the laboratory’s patients (name or record number)",fr:"Rechercher les patients du laboratoire (nom ou n° de dossier)"},
 billing:{en:"Find a patient account (name or record number)",fr:"Trouver un compte patient (nom ou n° de dossier)"},
 none:{en:"Find a page",fr:"Trouver une page"}};

type Get=(url:string,options:{signal?:AbortSignal;ttlMs?:number})=>Promise<{status:number;body:unknown}>;
/** whole is false when a list could not be read or is longer than one read: then "nobody found" is not certain. */
export type OwnPatients={state:PatientSearch["state"];whole:boolean;patients:FoundPatient[]};
const text=(v:unknown)=>typeof v==="string"&&v.trim()?v.trim():null;
/** Every patient on the job's own lists, once, with the name this person may see. */
export async function readOwnPatients(kind:OwnList,{signal,get=cachedGetJson as Get,names=readNamesTogether}:{signal?:AbortSignal;get?:Get;names?:typeof readNamesTogether}={}):Promise<OwnPatients>{
 const answers=await Promise.all(SOURCES[kind].map(async s=>{
  try{const r=await get(s.url,{signal,ttlMs:30_000}),rows=(r.body as Record<string,unknown>|null)?.[s.list];return {s,status:r.status,rows:r.status===200&&Array.isArray(rows)?rows as Record<string,unknown>[]:null};}
  catch{return {s,status:0,rows:null};}
 }));
 const read=answers.filter(a=>a.rows);
 if(!read.length)return {state:answers.some(a=>a.status===401)?"signin":answers.every(a=>a.status===403)?"denied":"failed",whole:false,patients:[]};
 const known=new Map<string,string|null>();
 for(const {s,rows} of read)for(const row of rows!){const id=String(row?.[s.id]??"").toLowerCase();if(ID.test(id))known.set(id,known.get(id)??(s.name?text(row[s.name]):null));}
 const ids=[...known.keys()].slice(0,MAX_NAMED),who:Record<string,NameRecord|null|undefined>={};
 if(kind!=="billing"&&ids.length)await names(ids,a=>{Object.assign(who,a);},{signal});
 // A list the person has no right to is simply not theirs; one that failed, or was cut, leaves the answer incomplete.
 const whole=answers.every(a=>a.rows||a.status===403)&&known.size<=MAX_NAMED&&!(kind==="billing"&&read[0].rows!.length>=BILLING_LIMIT)
  &&(kind==="billing"||ids.every(id=>who[id]!==undefined));
 return {state:"ready",whole,patients:ids.map(id=>({id,name:text(who[id]?.legalName)??known.get(id)??null,dob:text(who[id]?.dateOfBirth),
  age:Number.isInteger(who[id]?.estimatedAgeYears)?Number(who[id]!.estimatedAgeYears):null,sex:text(who[id]?.administrativeSex)}))};
}
const plain=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
/** The patients whose name holds every word typed (accents and capitals do not matter), or whose record number starts with it. */
export function matchOwn(patients:readonly FoundPatient[],raw:string,limit=20):FoundPatient[]{
 const words=plain(raw).split(/\s+/).filter(Boolean),number=raw.trim().toLowerCase();
 if(number.length<2)return [];
 const byNumber=/^[0-9a-f-]{4,36}$/.test(number);
 return patients.filter(p=>(p.name!==null&&words.every(w=>plain(p.name!).includes(w)))||(byNumber&&p.id.startsWith(number))).slice(0,limit);
}
