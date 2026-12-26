/** The timeline of a staff file in words. The service sends two lists (GET /staff/{id}): "changes" (kind, effectiveDate, status, reason) and
 *  "history" (action, occurredAt). Neither carries a word a person can read, so the words are here, in English and French. */
type Item=Record<string,any>;
export type Line={title:string;sub:string;note?:string};
const WORDS:Record<string,readonly [string,string]>={
 ACTIVATE:["Started work","Prise de service"],SUSPEND:["Suspension","Suspension"],REINSTATE:["Return to work","Réintégration"],TRANSFER:["Transfer","Mutation"],TERMINATE:["Left the hospital","Départ de l’hôpital"],REHIRE:["Hired again","Réembauche"],
 ONBOARD:["File opened","Dossier ouvert"],EDIT_DETAILS:["Details changed","Informations modifiées"],HIRE_DATE:["Hire date recorded","Date d’embauche enregistrée"],
 LINK_ACCOUNT:["Sign-in account linked","Compte de connexion relié"],SET_DEPARTMENT:["Department recorded","Service enregistré"]};
const STATES:Record<string,readonly [string,string]>={REQUESTED:["waiting for approval","en attente d’approbation"],SCHEDULED:["approved, not yet started","approuvé, pas encore commencé"],REJECTED:["refused","refusé"],CANCELLED:["cancelled","annulé"]};
const word=(k:unknown,fr:boolean)=>(WORDS[String(k)]??["Staff file changed","Dossier modifié"])[fr?1:0];
/** dayOf turns a moment into the hospital's day; show writes a day the way the page writes dates. applied: only what really happened (the career). */
export function staffTimeline(changes:Item[]|undefined,history:Item[]|undefined,o:{fr:boolean;dayOf:(at:string)=>string;show:(day:string)=>string;applied?:boolean}):Line[]{
 const mine=(changes??[]).filter(c=>!o.applied||c.status==="APPLIED");
 // A change that was applied also stands in the history: it is written once, with its reason.
 const kinds=new Set(mine.map(c=>String(c.kind)));
 const lines=[...mine.map(c=>({day:String(c.effectiveDate??"").slice(0,10),title:word(c.kind,o.fr)+(STATES[c.status]?` · ${STATES[c.status][o.fr?1:0]}`:""),note:c.reason?String(c.reason):undefined})),
  ...(o.applied?[]:(history??[]).filter(h=>!kinds.has(String(h.action))).map(h=>({day:h.occurredAt?o.dayOf(String(h.occurredAt)):"",title:word(h.action,o.fr),note:undefined})))];
 return lines.sort((a,b)=>b.day.localeCompare(a.day)).map(({day,title,note})=>({title,sub:day?o.show(day):"—",note}));
}
const PAPERS:Record<string,readonly [string,string]>={LICENCE:["Licence","Autorisation"],REGISTRATION:["Registration","Inscription à l’Ordre"],QUALIFICATION:["Qualification","Diplôme"],
 CERTIFICATE:["Certificate","Certificat"],VERIFIED:["Verified","Vérifié"],PENDING:["To verify","À vérifier"],REJECTED:["Refused","Refusé"],WITHDRAWN:["Withdrawn","Retiré"],EXPIRED:["Expired","Expiré"]};
/** The kind or the state of a licence, a qualification or a certificate, in words. */
export const paperWord=(code:unknown,fr:boolean)=>PAPERS[String(code)]?.[fr?1:0]??String(code??"—");
