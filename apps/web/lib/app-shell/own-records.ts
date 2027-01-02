/**
 * The records the top search finds for a job whose work is not patients: the requests that wait for the hospital director, and the staff accounts of
 * the administrators. It reads only the lists the job already opens; each service still decides what this person may read, so nothing is widened.
 */
import {cachedGetJson} from "../request-cache.mjs";
import {screenPath} from "./workforce-routes.mjs";

export type RecordKind="approvals"|"accounts";
export type OwnRecord={id:string;title:string;detail:string;href:string;/** What a typed word is compared with. */words:string};
/** whole is false when a part of the list could not be read or the list was cut: then "nothing found" is not certain. */
export type OwnRecords={state:"ready"|"signin"|"denied"|"failed";whole:boolean;records:OwnRecord[]};

const DIRECTORS=new Set(["R38","R38A","R38D"]),ADMINISTRATORS=new Set(["R39","R43","R43C","R47"]);
export const isDirector=(profile:string|null|undefined)=>!!profile&&DIRECTORS.has(profile);
export const isAdministrator=(profile:string|null|undefined)=>!!profile&&ADMINISTRATORS.has(profile);
/** Which records this designed profile looks for; null for every other job, and when the area is known to be closed. */
export function recordsOf(profile:string|null|undefined,statuses:Readonly<Record<string,string|undefined>>):RecordKind|null{
 if(isDirector(profile))return "approvals";
 return isAdministrator(profile)&&statuses.M33!=="role"&&statuses.M33!=="off"?"accounts":null;
}
type Words={en:string;fr:string};
export const RECORD_WORDS:Record<RecordKind,{search:Words;heading:Words;none:Words;part:Words;failed:Words;signin:Words}>={
 approvals:{search:{en:"Find a request or a page",fr:"Trouver une demande ou une page"},heading:{en:"Requests waiting for a decision",fr:"Demandes en attente de décision"},
  none:{en:"No waiting request matches.",fr:"Aucune demande en attente ne correspond."},
  part:{en:"Some requests could not be read just now, so one may be missing here.",fr:"Certaines demandes n’ont pas pu être lues : il peut en manquer une ici."},
  failed:{en:"The waiting requests could not be read. Try again.",fr:"Les demandes en attente n’ont pas pu être lues. Réessayez."},
  signin:{en:"Your sign-in has ended. Sign in again.",fr:"Votre session est terminée. Reconnectez-vous."}},
 accounts:{search:{en:"Find staff (name or staff ID) or a page",fr:"Trouver un agent (nom ou matricule) ou une page"},heading:{en:"Staff accounts",fr:"Comptes du personnel"},
  none:{en:"No staff account matches.",fr:"Aucun compte du personnel ne correspond."},
  part:{en:"The list of accounts is not whole, so one may be missing here.",fr:"La liste des comptes n’est pas complète : il peut en manquer un ici."},
  failed:{en:"The staff accounts could not be read. Try again.",fr:"Les comptes du personnel n’ont pas pu être lus. Réessayez."},
  signin:{en:"Your sign-in has ended. Sign in again.",fr:"Votre session est terminée. Reconnectez-vous."}}};
const KINDS:Record<string,Words>={REQUISITION:{en:"Purchase",fr:"Achat"},STOCK_REQUEST:{en:"Stock request",fr:"Demande de stock"},DISCOUNT:{en:"Discount",fr:"Remise"},
 DEPOSIT_REFUND:{en:"Deposit refund",fr:"Remboursement d’acompte"},LEAVE:{en:"Leave",fr:"Congé"},PAYROLL_RUN:{en:"Payroll",fr:"Paie"},STAFF_START:{en:"Start of work",fr:"Prise de service"},STAFF_SUSPENSION:{en:"Suspension",fr:"Suspension"},STAFF_RETURN:{en:"Return from suspension",fr:"Retour de suspension"},STAFF_TRANSFER:{en:"Transfer",fr:"Mutation"},STAFF_LEAVING:{en:"End of employment",fr:"Fin d’emploi"},STAFF_REHIRE:{en:"Rehire",fr:"Réembauche"},
 PAY_CHANGE:{en:"Pay change",fr:"Changement de paie"},PAY_ADVANCE:{en:"Advance or deduction",fr:"Avance ou retenue"},FINAL_SETTLEMENT:{en:"Final settlement",fr:"Solde de tout compte"},PAY_GRADE:{en:"Salary grade",fr:"Échelon de salaire"},GRADE_ASSIGNMENT:{en:"Grade of a person",fr:"Échelon d’une personne"},BANK_LAYOUT:{en:"Bank file format",fr:"Format du fichier bancaire"},ALLOWANCE_TYPE:{en:"Allowance",fr:"Indemnité"},OVERTIME_RATE:{en:"Overtime rate",fr:"Taux d’heures supplémentaires"},
 PAYROLL_HELD_PAY:{en:"Pay of an approver",fr:"Paie d’un approbateur"},STOCK_DISPOSAL:{en:"Stock disposal",fr:"Destruction de stock"},OUTGOING_REPORT:{en:"Report to send",fr:"Rapport à envoyer"}};
const SOURCES:Record<RecordKind,{url:string;list:string}>={approvals:{url:"/api/operations/approvals-inbox",list:"items"},accounts:{url:"/api/identity-and-access/workforce/staff-accounts",list:"accounts"}};

type Row=Record<string,unknown>;
const text=(v:unknown)=>typeof v==="string"?v.trim():"";
const joined=(...v:string[])=>v.filter(Boolean).join(" ");
function approval(x:Row,lang:"en"|"fr"):OwnRecord|null{
 const id=text(x.id);if(!id)return null;
 const kind=KINDS[text(x.kind)]?.[lang]??"",title=text(x.title)||kind;
 return title?{id:text(x.source)+id,title,detail:kind===title?"":kind,href:"/workforce/analytics/director?view=approvals&key="+encodeURIComponent(id),
  words:joined(title,kind,text(x.reason),text(x.chosenSupplier))}:null;
}
function account(x:Row,lang:"en"|"fr"):OwnRecord|null{
 const id=text(x.account_id),staffId=text(x.staff_id),name=joined(text(x.given_name),text(x.family_name));
 if(!id||!(name||staffId))return null;
 const jobs=(Array.isArray(x.jobs)?x.jobs as Row[]:[]).map(j=>text(lang==="fr"?j.name_fr:j.name_en)).filter(Boolean);
 return {id,title:name||staffId,detail:[staffId,...jobs].filter(Boolean).join(" · "),href:screenPath("M33-S01")+"?record="+encodeURIComponent(id),words:joined(name,staffId,...jobs)};
}
type Get=(url:string,options:{signal?:AbortSignal;ttlMs?:number})=>Promise<{status:number;body:unknown}>;
export async function readOwnRecords(kind:RecordKind,lang:"en"|"fr",{signal,get=cachedGetJson as Get}:{signal?:AbortSignal;get?:Get}={}):Promise<OwnRecords>{
 const {url,list}=SOURCES[kind];
 let status=0,body:Row|null=null;
 try{const r=await get(url,{signal,ttlMs:30_000});status=r.status;body=r.body as Row|null;}catch{/* status 0: failed */}
 const rows=status===200&&Array.isArray(body?.[list])?body[list] as Row[]:null;
 if(!rows)return {state:status===401?"signin":status===403?"denied":"failed",whole:false,records:[]};
 const cut=Array.isArray(body?.unavailable)&&body.unavailable.length>0||typeof body?.limit==="number"&&rows.length>=body.limit;
 return {state:"ready",whole:!cut,records:rows.map(x=>kind==="approvals"?approval(x,lang):account(x,lang)).filter((x):x is OwnRecord=>!!x)};
}
const plain=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
/** The records that hold every word typed; accents and capitals do not matter. */
export function matchRecords(records:readonly OwnRecord[],raw:string,limit=6):OwnRecord[]{
 const words=plain(raw).split(/\s+/).filter(Boolean);
 return raw.trim().length<2?[]:records.filter(r=>{const all=plain(r.words);return words.every(w=>all.includes(w));}).slice(0,limit);
}
