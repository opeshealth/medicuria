/**
 * Staff accounts (owner order, 22 December 2026): "Administrator adds and human resources get a notification to approve."
 * The calls to the identity deployable (contract medicuria-staff-signin-v1.yaml) through /api/identity-and-access/workforce/, their words in
 * English and French, and the lists the screens show. The server decides everything; nothing here grants, approves or keeps a password.
 */
import {call as access,type Result} from "./client.ts";
import {uuidV4} from "../uuid.ts";

export type Lang="en"|"fr";
const BASE="/api/identity-and-access/workforce/";
export type Approver="HUMAN_RESOURCES"|"SECOND_ADMINISTRATOR";
export type StaffJob={code:string;name_en:string;name_fr:string;category:string;has_head_rights:boolean;password_only:boolean;permissions?:string[];head_permissions?:string[];clinical_steps:string[]};
export type AccountJob={assignment_id:string;code:string;name_en:string;name_fr:string;department_id?:string|null;department_head?:boolean;starts_at?:string;ends_at?:string|null;
 status:string;requested_by_name?:string|null;requested_at?:string;decision_note?:string|null;can_be_decided_by_you?:boolean;decision_block?:string|null};
export type StaffAccount={account_id:string;user_ref:string;staff_id:string;given_name:string;family_name:string;account_status:string;state:string;created_at?:string;decided_at?:string|null;
 decision_note?:string|null;approver?:Approver;created_by_name?:string|null;decided_by_name?:string|null;can_be_decided_by_you:boolean;decision_block?:string|null;jobs:AccountJob[];
 sign_in_locked?:boolean;one_time_password:"none"|"issued"|"expired"|"used";one_time_password_expires_at?:string|null;/** Given, not used, ends within 24 hours: the service says it, by its own clock. */one_time_password_ends_soon?:boolean;still_needed:{code:string}[]};
export type AccountList={accounts:StaffAccount[];approver:Approver;approvers:number;limit:number};
export type OneTimePassword={staff_id:string;one_time_password:string;expires_at:string};

/** One command id per intention, kept until a success or a definite refusal: a retry after a lost answer never makes a second person or job. */
const commands=new Map<string,string>();
const RETRY_AFTER_MS=1500;
const lostAnswer=(r:Result<unknown>)=>!r.ok&&r.code!=="offline"&&[0,502,503,504].includes(r.status);
async function send<T>(path:string,body:Record<string,unknown>):Promise<Result<T>>{
 const intent=path+"|"+JSON.stringify(body);
 let id=commands.get(intent);if(!id){id=uuidV4();commands.set(intent,id);}
 const ask=()=>access<T>("POST",path,{body:{...body,commandId:id},key:id,base:BASE});
 let r=await ask();
 // A lost answer says nothing about the work: the same command is sent once more, and the service answers what it did the first time.
 // A one-time password is left out: it is shown once, so only the person asks for it again.
 if(lostAnswer(r)&&!path.endsWith("/one-time-password")){await new Promise(done=>setTimeout(done,RETRY_AFTER_MS));r=await ask();}
 if(r.ok||(r.status>=400&&r.status<500&&r.status!==401&&r.status!==408&&r.status!==429))commands.delete(intent);
 return r;
}
export const readAccounts=()=>access<AccountList>("GET","staff-accounts",{base:BASE});
export const readAccount=(id:string)=>access<{account:StaffAccount}>("GET","staff-accounts/"+id,{base:BASE});
export const readJobs=()=>access<{jobs:StaffJob[]}>("GET","staff-jobs",{base:BASE});
export type NewAccount={givenName:string;familyName:string;staffId?:string;staffIdLetters?:string;departmentId:string;departmentName?:string;jobs:{code:string;head:boolean}[];startsAt?:string;endsAt?:string};
export const prepareAccount=(a:NewAccount)=>send<{account:StaffAccount}>("staff-accounts",a);
export const decideAccount=(id:string,approve:boolean,note?:string)=>send<{account:StaffAccount}>("staff-accounts/"+id+"/decision",{approve,...(note?{note}:{})});
export const addJob=(id:string,x:{job:{code:string;head:boolean};departmentId:string;departmentName?:string;startsAt?:string;endsAt?:string})=>send<{account:StaffAccount}>("staff-accounts/"+id+"/jobs",x);
export const decideJob=(id:string,approve:boolean,note?:string)=>send<{status:string;sessions_ended:boolean}>("staff-job-assignments/"+id+"/decision",{approve,...(note?{note}:{})});
export const endJob=(id:string,reason:string)=>send<{status:string;sessions_ended:boolean}>("staff-job-assignments/"+id+"/end",{reason});
/** The answer is the only time the password exists outside the server: the caller keeps it in the open window and nowhere else. */
export const issuePassword=(id:string)=>send<OneTimePassword>("staff-accounts/"+id+"/one-time-password",{});
/** For a person who cannot get in with their own password any more: it and the PIN stop working, and their sessions end. */
export const replacePassword=(id:string,reason:string)=>send<OneTimePassword>("staff-accounts/"+id+"/one-time-password",{reset:true,reason});
/** The PIN stops working; the password stays. The person signs in with their password and chooses a new PIN: nobody else ever sees one. */
export const resetPin=(id:string,reason:string)=>send<{account:StaffAccount}>("staff-accounts/"+id+"/pin-reset",{reason});
export const unlockAccount=(id:string,reason:string)=>send<{account:StaffAccount}>("staff-accounts/"+id+"/unlock",{reason});

/** A PIN reset helps only somebody who has their own password and a running job that signs in with a PIN. The server checks it again. */
export const canResetPin=(a:Pick<StaffAccount,"account_status"|"state"|"one_time_password"|"jobs">,jobs:readonly StaffJob[])=>a.account_status==="ACTIVE"&&a.state==="active"&&a.one_time_password==="used"
 &&!a.jobs.some(j=>j.status==="ACTIVE"&&jobs.find(x=>x.code===j.code)?.password_only===true);

type Two=readonly [string,string];
const say=(x:Two,l:Lang)=>x[l==="fr"?1:0];
const REFUSALS:Record<string,Two>={
 human_resources_approves:["Human Resources approve staff accounts in this hospital. You have prepared or can see this request, but you cannot approve it.","Dans cet hôpital, les ressources humaines approuvent les comptes du personnel. Vous pouvez voir cette demande, mais pas l’approuver."],
 second_administrator_approves:["A second administrator approves staff accounts in this hospital.","Dans cet hôpital, un second administrateur approuve les comptes du personnel."],
 maker_checker_required:["You prepared this request, or it is about yourself. Another person must decide it.","Vous avez préparé cette demande, ou elle vous concerne. Une autre personne doit la décider."],
 authority_denied:["Your job does not allow this step.","Votre poste ne permet pas cette étape."],
 forbidden:["Your job does not allow this step.","Votre poste ne permet pas cette étape."],
 name_required:["Give the first name and the family name.","Indiquez le prénom et le nom."],
 job_required:["Choose a job, five at most.","Choisissez un poste, cinq au plus."],
 unknown_job:["This job is not installed on this system. Reload the page and choose again.","Ce poste n’est pas installé sur ce système. Rechargez la page et choisissez de nouveau."],
 job_conflict:["This person already holds this job, or has asked for it.","Cette personne a déjà ce poste, ou il est déjà demandé."],
 staff_id_taken:["This staff ID already has an account.","Ce matricule a déjà un compte."],
 invalid_staff_id:["The staff ID from Human Resources is not valid. Correct it in the staff file.","Le matricule des ressources humaines n’est pas valable. Corrigez-le dans le dossier."],
 invalid_date:["A date is not valid.","Une date n’est pas valable."],
 invalid_dates:["The end must be after the start.","La fin doit être après le début."],
 too_many_permissions:["These jobs together give more rights than one account may hold. Choose fewer jobs.","Ces postes réunis donnent plus de droits qu’un compte ne peut en avoir. Choisissez moins de postes."],
 reason_required:["Give a reason of at least 5 characters.","Donnez un motif d’au moins 5 caractères."],
 not_found:["This request no longer exists.","Cette demande n’existe plus."],
 invalid_transition:["Someone has already decided this. The list is up to date again.","Quelqu’un a déjà décidé. La liste est de nouveau à jour."],
 request_expired:["The job ended before the request was decided. Prepare it again.","Le poste s’est terminé avant la décision. Préparez de nouveau la demande."],
 idempotency_conflict:["This was already sent with other details. Reload the page.","Ceci a déjà été envoyé avec d’autres détails. Rechargez la page."],
 account_not_active:["The account is not active.","Le compte n’est pas actif."],
 no_approved_job:["No job is approved yet, so no password can be given.","Aucun poste n’est encore approuvé : aucun mot de passe ne peut être donné."],
 already_active:["This person has already chosen their own password. Press New one-time password if they cannot sign in.","Cette personne a déjà choisi son mot de passe. Appuyez sur Nouveau mot de passe à usage unique si elle ne peut plus se connecter."],
 password_only:["This job signs in with a password only, so there is no PIN to reset.","Ce poste se connecte avec un mot de passe seulement : il n’y a pas de code à réinitialiser."],
 no_sign_in_yet:["No one-time password was given yet. Give that first.","Aucun mot de passe à usage unique n’a encore été donné. Commencez par là."],
 already_issued:["The password was made, but it could not be shown. Press again to make a new one; the first one stops working.","Le mot de passe a été créé, mais n’a pas pu être affiché. Appuyez de nouveau pour en créer un autre ; le premier ne marchera plus."],
 invalid_request:["Something in the form is not valid. Check it and try again.","Une valeur du formulaire n’est pas valable. Vérifiez et réessayez."],
 not_configured:["Staff accounts are not set up on this system.","Les comptes du personnel ne sont pas configurés sur ce système."],
 identity_not_configured:["Staff accounts are not set up on this system.","Les comptes du personnel ne sont pas configurés sur ce système."],
 identity_denied:["Sign in again, then retry.","Reconnectez-vous, puis réessayez."],
 csrf_denied:["Reload the page, then retry.","Rechargez la page, puis réessayez."],
 offline:["You are offline. Nothing was sent.","Vous êtes hors connexion. Rien n’a été envoyé."]
};
export const REFUSAL_CODES=Object.keys(REFUSALS);
/** True when the service gave no answer that can be read: the step may be done or not, so a screen never says "not done". */
export const noAnswer=(code:string)=>!Object.hasOwn(REFUSALS,code);
/** The heading and the advice for steps without an answer. */
export const noAnswerWords=(lang:Lang):Two=>lang==="fr"?["Sans réponse, peut-être déjà fait :","Regardez d’abord dans la liste, puis réessayez : rien n’est fait deux fois."]:["No answer, it may already be done:","Look in the list first, then try again: nothing is done twice."];
/** May this person start an account or a job? No only when the service listed their steps and preparing is not among them (Human Resources approve). */
export const mayPrepare=(held:readonly string[]|null)=>!held||held.includes("ONBOARD");
/** Why this reader may not decide a waiting request (decision_block), in the words of the same refusal: without them the page said "the service did not answer". */
const BLOCKS:Record<string,string>={YOU_PREPARED_IT:"maker_checker_required",IT_IS_YOURS:"maker_checker_required",HUMAN_RESOURCES_DECIDES:"human_resources_approves",SECOND_ADMINISTRATOR_DECIDES:"second_administrator_approves"};
export const refusalText=(lang:Lang,code:string)=>say(REFUSALS[BLOCKS[code]??code]??["The service did not answer. Try again: nothing is done twice.","Le service n’a pas répondu. Réessayez : rien n’est fait deux fois."],lang);

const STATES:Record<string,readonly [string,string,"ok"|"warn"|"urg"|"rou"]>={
 waiting_for_approval:["Waiting for approval","En attente d’approbation","warn"],refused:["Refused","Refusé","urg"],not_started:["Approved, starts later","Approuvé, commence plus tard","rou"],
 no_current_job:["No current job","Aucun poste en cours","warn"],ready_for_first_sign_in:["Approved, first sign-in to come","Approuvé, première connexion à venir","rou"],active:["Active","Actif","ok"],
 suspended:["Suspended","Suspendu","warn"],closed:["Closed","Fermé","rou"]};
export const accountState=(lang:Lang,s:string)=>{const x=STATES[s];return {text:x?say([x[0],x[1]],lang):s.replaceAll("_"," "),tone:x?.[2]??"rou" as const};};
const JOB_STATES:Record<string,readonly [string,string,"ok"|"warn"|"urg"|"rou"]>={PENDING:["Waiting for approval","En attente d’approbation","warn"],ACTIVE:["Active","Actif","ok"],NOT_STARTED:["Starts later","Commence plus tard","rou"],
 EXPIRED:["Past its end date","Date de fin passée","rou"],REJECTED:["Refused","Refusé","urg"],ENDED:["Ended","Terminé","rou"]};
export const jobState=(lang:Lang,s:string)=>{const x=JOB_STATES[s];return {text:x?say([x[0],x[1]],lang):s,tone:x?.[2]??"rou" as const};};
export const passwordState=(lang:Lang,s:string)=>say(({none:["Not given yet","Pas encore donné"],issued:["Given, not used yet","Donné, pas encore utilisé"],expired:["Ended before it was used","Expiré avant usage"],used:["Used: the person has their own password","Utilisé : la personne a son propre mot de passe"]} as Record<string,Two>)[s]??[s,s],lang);
export const jobName=(j:{name_en:string;name_fr:string},l:Lang)=>l==="fr"?j.name_fr:j.name_en;
export const approverName=(l:Lang,a:Approver|undefined)=>a==="SECOND_ADMINISTRATOR"?say(["a second administrator","un second administrateur"],l):say(["Human Resources","les ressources humaines"],l);

/** The steps of the clinical service, in words, and the screen that records each (screen ids resolved to an address by the page). */
export const CLINICAL_STEPS:Record<string,{text:Two;screen:string}>={
 PRACTITIONER_REGISTRATION:{text:["Register the person as a practitioner and have a second person check their licence","Inscrire la personne au registre des praticiens et faire vérifier son autorisation par une seconde personne"],screen:"M33-S04"},
 NOTE_SIGNING_AUTHORITY:{text:["Give the authority to sign clinical notes","Donner l’autorisation de signer les notes cliniques"],screen:"M33-S04"},
 MEDICATION_AUTHORITY:{text:["Give the authority to give and witness medicines","Donner l’autorisation d’administrer et d’attester les médicaments"],screen:"M33-S04"},
 RESULT_AUTHORITY:{text:["Give the authority to release laboratory results","Donner l’autorisation de valider les résultats de laboratoire"],screen:"M33-S04"},
 WARD_ASSIGNMENT:{text:["Place the person on their ward","Affecter la personne à son service d’hospitalisation"],screen:"M04-S04"}};

const AREAS:Record<string,Two>={patient:["Patients","Patients"],adt:["Admissions and beds","Admissions et lits"],bed:["Admissions and beds","Admissions et lits"],triage:["Triage","Triage"],consultation:["Consultations","Consultations"],
 clinical:["Clinical records","Dossiers cliniques"],observation:["Vital signs","Constantes"],allergy:["Allergies","Allergies"],medication:["Medicines","Médicaments"],maternity:["Maternity","Maternité"],
 nursing_task:["Nursing care","Soins infirmiers"],nursing_plan:["Nursing care","Soins infirmiers"],nursing_handover:["Nursing care","Soins infirmiers"],nursing_handover_note:["Nursing care","Soins infirmiers"],nursing_policy:["Nursing care","Soins infirmiers"],nursing_assignment:["Nursing care","Soins infirmiers"],
 lab:["Laboratory","Laboratoire"],imaging:["Imaging","Imagerie"],incident:["Incidents","Incidents"],death:["Death records","Décès"],attachment:["Documents","Documents"],documents:["Documents","Documents"],statistics:["Statistics","Statistiques"],authority:["Professional authorities","Autorisations professionnelles"],
 programmes:["Health programmes","Programmes de santé"],gov:["Governance","Gouvernance"],identity:["Accounts and access","Comptes et accès"],facility:["Hospital settings","Paramètres de l’hôpital"],ops:["Operations","Opérations"],
 m02:["Appointments and reception","Rendez-vous et accueil"],m14:["Operating theatre","Bloc opératoire"],m15:["Blood bank","Banque de sang"],m16:["Referrals","Références"],m17:["Specialty clinics","Consultations spécialisées"],m18:["Pharmacy","Pharmacie"],m19:["Billing and cash desk","Facturation et caisse"],
 m20:["Insurance","Assurances"],m21:["Purchasing","Achats"],m22:["Stores","Magasins"],m23:["Equipment and maintenance","Équipements et maintenance"],m24:["Human resources and pay","Ressources humaines et paie"],m25:["Transport and ambulances","Transport et ambulances"],m26:["Meals and diets","Repas et régimes"],
 m27:["Mortuary","Morgue"],m28:["Reports and figures","Rapports et chiffres"],m29:["Hospital settings","Paramètres de l’hôpital"],m30:["Clinical content","Contenu clinique"],m31:["Forms and documents","Formulaires et documents"],m32:["Privacy","Confidentialité"],m33:["Accounts and access","Comptes et accès"],
 m34:["Audit","Audit"],m35:["Links with other systems","Liens avec d’autres systèmes"],m36:["Devices","Appareils"],m37:["Messages","Messages"],m38:["Offline work","Travail hors ligne"],m39:["Hospital sites","Sites de l’hôpital"],m40:["Backup and recovery","Sauvegarde et reprise"]};
const LEVEL:Two[]=[["sees","consulte"],["sees and works","consulte et travaille"],["sees, works and approves","consulte, travaille et approuve"]];
const APPROVES=/approve|authori[sz]e|verify|validate|decide|publish|release|sign(?!al)/,READS=/(^|_|:)(read|view|list|inbox|see)(_|$)/;
/** What a job may do, area by area, in plain words. The exact rights stay on the server; an area without a name here is counted, not hidden. */
export function rightsInWords(permissions:readonly string[],lang:Lang):{area:string;level:string}[]{
 const by=new Map<string,{area:string;n:number}>();let other=0;
 for(const p of permissions){
  const [prefix,...rest]=p.split(":"),word=AREAS[prefix];
  if(!word){other++;continue;}
  const area=say(word,lang),verb=rest.join(":"),n=APPROVES.test(verb)?2:READS.test(verb)?0:1;
  const have=by.get(area);if(!have)by.set(area,{area,n});else have.n=Math.max(have.n,n);
 }
 const out=[...by.values()].sort((a,b)=>a.area.localeCompare(b.area,lang)).map(x=>({area:x.area,level:say(LEVEL[x.n],lang)}));
 if(other)out.push({area:say(["Other rights","Autres droits"],lang),level:String(other)});
 return out;
}
export const jobRights=(job:StaffJob|undefined,head:boolean)=>[...new Set([...(job?.permissions??[]),...(head?job?.head_permissions??[]:[])])];

const plain=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
/** The job whose name is the position HR gave the person, in either language; nothing when none or more than one fits. Only a proposal. */
export function proposedJob(position:string|null|undefined,jobs:readonly StaffJob[]):string{
 const p=plain(position??"");if(!p)return "";
 const same=jobs.filter(j=>[j.name_en,j.name_fr].some(n=>plain(n)===p));
 if(same.length===1)return same[0].code;
 const held=jobs.filter(j=>[j.name_en,j.name_fr].some(n=>{const w=plain(n);return w.length>4&&(" "+p+" ").includes(" "+w+" ");})).sort((a,b)=>b.name_en.length-a.name_en.length);
 return held.length===1?held[0].code:"";
}
export type HrPerson={id:string;staffId:string|null;staffNumber:string;givenName:string;familyName:string;status:string;departmentCode:string;positionTitle:string};
/** HR staff who still need an account: not left, not linked to one, and not already asked for. A refused person is offered again: the server frees their staff ID. */
export function withoutAccount(staff:readonly HrPerson[],linked:ReadonlySet<string>,accounts:readonly StaffAccount[]):HrPerson[]{
 const held=new Set(accounts.filter(a=>a.state!=="refused").map(a=>a.staff_id.toUpperCase()));
 return staff.filter(s=>s.status!=="TERMINATED"&&!linked.has(s.id)&&!(s.staffId&&held.has(s.staffId.toUpperCase())));
}
/** Requests this person may decide now: whole accounts, and single jobs added to an open account. */
export type Request={key:string;account:StaffAccount;job:AccountJob|null;at:string;/** Set when an open account waits for a change: opened again, or another job. */change?:AccountChange};
/** A change of an existing account that a second person decides (the identity service, workforce lifecycle). */
export type AccountChange={change_id:string;account_id:string;kind:string;roles?:string[]|null;reason?:string|null;status:string;proposed_at?:string|null;can_be_decided_by_you?:boolean;decision_block?:string|null};
export const readChanges=()=>access<{accountChanges:AccountChange[]}>("GET","lifecycle",{base:BASE});
export const waitingChanges=(list:readonly AccountChange[])=>list.filter(c=>c.status==="PROPOSED");
export const decideChange=(id:string,approve:boolean,note?:string)=>send<{status:string}>("account-changes/"+id+"/decision",{approve,...(note?{note}:{})});
/** The waiting changes of these accounts as requests. A change of an account that is not in the list has no name here and is left out. */
export const changeRequests=(accounts:readonly StaffAccount[],changes:readonly AccountChange[]):Request[]=>waitingChanges(changes).flatMap((c):Request[]=>{
 const a=accounts.find(x=>x.account_id===c.account_id);return a?[{key:c.change_id,account:a,job:null,at:c.proposed_at??"",change:c}]:[];});
/** What the change does, with the job by name; a job the list does not know stays unnamed. */
export function changeText(l:Lang,c:AccountChange,jobs:readonly StaffJob[]):string{
 if(c.kind==="REACTIVATE")return say(["Open the account again","Rouvrir le compte"],l);
 const names=(c.roles??[]).flatMap(code=>{const j=jobs.find(x=>x.code.toLowerCase()===code.toLowerCase());return j?[jobName(j,l)]:[];});
 return say(["Change the job","Changer le poste"],l)+(names.length?(l==="fr"?" : ":": ")+names.join(", "):"");
}
export function requestsWaiting(accounts:readonly StaffAccount[]):Request[]{
 return accounts.flatMap((a):Request[]=>a.state==="waiting_for_approval"?[{key:a.account_id,account:a,job:null,at:a.created_at??""}]
  :a.account_status==="ACTIVE"?a.jobs.filter(j=>j.status==="PENDING").map(j=>({key:j.assignment_id,account:a,job:j,at:j.requested_at??""})):[]).sort((x,y)=>x.at.localeCompare(y.at));
}
export const canDecide=(r:Request)=>r.change?r.change.can_be_decided_by_you===true:r.job?r.job.can_be_decided_by_you===true:r.account.can_be_decided_by_you;
export const blockOf=(r:Request)=>(r.change?r.change.decision_block:r.job?r.job.decision_block:r.account.decision_block)??null;
/** A job that may prescribe or that runs accounts: its request is opened and decided on its own, never in a group. A job whose rights were not read counts as one. */
export function openedAlone(r:Request,jobs:readonly StaffJob[]):boolean{
 if(r.change)return true;// what it gives back or replaces is read first
 return (r.job?[r.job]:r.account.jobs.filter(j=>j.status==="PENDING")).some(j=>{
  const job=jobs.find(x=>x.code===j.code);
  return !job?.permissions||job.password_only||jobRights(job,j.department_head===true).some(p=>/(^|[:_])prescribe$/.test(p)||p==="m33:account_onboard"||p==="m33:staff_account_approve");
 });
}
export const alone=(l:Lang)=>say(["May prescribe or manage accounts: open it and decide it on its own.","Peut prescrire ou gérer les comptes : ouvrez la demande et décidez-la séparément."],l);
/** Approved, and nobody has handed over a password that still works: the administrator's next step. */
export const waitsForPassword=(a:Pick<StaffAccount,"state"|"one_time_password">)=>["ready_for_first_sign_in","not_started"].includes(a.state)&&(a.one_time_password==="none"||a.one_time_password==="expired");
/** First passwords to give again: ended before use, or given and over within 24 hours. Only accounts that may be given one now. */
export const endedPasswords=(list:readonly StaffAccount[])=>list.filter(a=>waitsForPassword(a)&&a.one_time_password==="expired");
export const endingPasswords=(list:readonly StaffAccount[])=>list.filter(a=>["ready_for_first_sign_in","not_started"].includes(a.state)&&a.one_time_password==="issued"&&a.one_time_password_ends_soon===true);
/** One request after the other, each its own audited command. Nothing stops at a refusal; every refusal is reported by person. */
export async function oneByOne<T,R>(items:readonly T[],step:(x:T)=>Promise<Result<R>>,progress?:(done:number)=>void):Promise<{item:T;result:Result<R>}[]>{
 const out:{item:T;result:Result<R>}[]=[];
 for(const item of items){out.push({item,result:await step(item)});progress?.(out.length);}
 return out;
}
/** What Human Resources recorded and the person who prepares or approves an account checks against the document (drawing 15, onboarding). */
export type OnboardingIdentity={documentType:string|null;documentNumber:string|null;masked:boolean;employmentReference:string|null};
export const notRecorded=(lang:Lang)=>lang==="fr"?"Non renseigné":"Not recorded";
/** The kind of identity document in words. One that is not recorded is said so, never guessed. */
export const documentName=(lang:Lang,type:unknown)=>type==="NATIONAL_ID_CARD"?lang==="fr"?"Carte nationale":"National identity card":type==="PASSPORT"?lang==="fr"?"Passeport":"Passport":notRecorded(lang);
