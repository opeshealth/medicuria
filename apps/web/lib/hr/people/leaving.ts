// People who leave the hospital: the words and the small rules of the screens. The HR service decides every command
// (contracts/openapi/medicuria-m24-leaving-v1.yaml).
export type LeavingStep={step:string;required:boolean;state:"DONE"|"NOT_NEEDED"|"OPEN";note:string|null;confirmedAt:string|null;confirmedByName:string|null};
export type LeavingAccess={state:"OPEN"|"CLOSES_LATER"|"NOT_CLOSED_YET"|"SUSPENDED"|"CLOSED"|"ASKING_AGAIN"|"ASKED_AGAIN";dueAt?:string;attempts?:number;lastError?:string|null;result?:string|null;confirmedAt?:string|null};
export type LeavingCase={id:string;staffId:string;staffNumber:string;signInId:string|null;givenName:string;familyName:string;department:string;positionTitle:string;reasonKind:string;reason:string;lastDay:string;
 status:string;recordedAt:string;secondPersonRequired:boolean;urgentAt:string|null;urgentReason:string|null;accessEndsAt:string|null;cancelReason:string|null;completedAt:string|null;steps:LeavingStep[];access:LeavingAccess;
 shiftsAfter:{startsAt:string;endsAt:string;shiftCode:string;department:string}[];leads:{department:string;post:"HEAD"|"ASSISTANT"}[];finalPayStatus:string|null;accountRef?:string|null;clinicalWork:{readable:boolean;rule?:"WARN"|"BLOCK";remains?:boolean;recorded?:RecordedOpenWork|null};
 can:Record<"decide"|"confirmSteps"|"urgent"|"vacateShifts"|"cancel"|"complete"|"askAccessAgain",boolean>};
export type LeavingRow=Pick<LeavingCase,"id"|"staffId"|"staffNumber"|"givenName"|"familyName"|"department"|"positionTitle"|"reasonKind"|"lastDay"|"status"|"urgentAt"|"accessEndsAt"|"access">&{stepsRequired:number;stepsDone:number};
type Words=[string,string];type Tone="ok"|"warn"|"urg"|"rou";
/** One group of the open work of a person, as the clinical service counts it (GET /api/v1/clinical/nursing/staff-open-work). Counts only. */
export type OpenWorkGroup={key:string;count:number;blocksCare:boolean};
export type OpenWork={hasAccount:boolean;readAt:string;blocking:number;groups:OpenWorkGroup[]};
/** The list a person recorded on the case (POST /leavings/{id}/open-work). */
export type RecordedOpenWork={groups:OpenWorkGroup[];blocking:number;successorStaffId:string|null;successorName:string|null;note:string|null;recordedAt:string;recordedByName:string|null};
/** Each group: English, French, and the screen where that work is done (not filtered on the person: the screens have no such filter). */
export const OPEN_WORK:Record<string,[string,string,string|null]>={
 NOTES_TO_SIGN:["Notes waiting for their signature","Notes en attente de sa signature","/workforce/clinical-notes/note-signing-review"],
 RESULTS_TO_READ:["Laboratory results they asked for that nobody has read","Résultats de laboratoire demandés que personne n’a lus","/workforce/laboratory/laboratory-orders"],
 PATIENTS_OF_VISIT:["Patients whose visit names them as the doctor","Patients dont la visite les désigne comme médecin",null],
 PATIENTS_ON_WARD:["Admitted patients who have them as ward doctor","Patients hospitalisés dont ils sont le médecin du service",null],
 CONSULTATIONS_OPEN:["Consultations started and not closed","Consultations commencées et non terminées",null],
 NURSING_TASKS:["Tasks given to them and not done","Tâches confiées et non faites","/workforce/nursing/ward-nursing-worklist"],
 HANDOVERS_SENT:["Handovers they gave that nobody accepted","Transmissions données que personne n’a acceptées","/workforce/nursing/shift-handover"],
 HANDOVERS_TO_ACCEPT:["Handovers addressed to them and not accepted","Transmissions qui leur sont adressées et non acceptées","/workforce/nursing/shift-handover"],
 PRESCRIPTIONS_ACTIVE:["Prescriptions in force (for information)","Prescriptions en cours (pour information)","/workforce/prescriptions/medication-worklist"]};
export function openWorkUrl(staffId:string,accountRef:string|null|undefined):string{
 return "/api/nursing/proxy/staff-open-work?"+new URLSearchParams({staffId,...(accountRef?{accountRef}:{})}).toString();
}
/** A body without every figure is an unread list, never a list of zeros. */
export function parseOpenWork(body:unknown):OpenWork|null{
 const b=body as Record<string,unknown>|null;
 if(!b||typeof b!=="object"||!Array.isArray(b.groups)||b.groups.length===0||typeof b.readAt!=="string")return null;
 const groups:OpenWorkGroup[]=[];
 for(const g of b.groups as Record<string,unknown>[]){
  if(!g||typeof g.key!=="string"||typeof g.count!=="number"||!Number.isInteger(g.count)||g.count<0||typeof g.blocksCare!=="boolean")return null;
  groups.push({key:g.key,count:g.count,blocksCare:g.blocksCare});
 }
 return {hasAccount:b.hasAccount===true,readAt:b.readAt,blocking:groups.filter(g=>g.blocksCare).reduce((n,g)=>n+g.count,0),groups};
}
/** Whether the open work stands in the way of closing the case: nothing recorded is unknown, and unknown is never "none". */
export const openWorkRemains=(r:RecordedOpenWork|null|undefined)=>!r||(r.blocking>0&&!r.successorStaffId);

export const leavingListPath="/workforce/hr/list/leaving";
export const leavingPath=(id:string)=>`${leavingListPath}/${id}`;

export const LEAVING_REASONS:[string,...Words][]=[["RESIGNATION","Resignation","Démission"],["END_OF_CONTRACT","End of contract","Fin de contrat"],["RETIREMENT","Retirement","Retraite"],["DISMISSAL","Dismissal","Licenciement"],
 ["DEATH","Death","Décès"],["TRANSFER_OUT","Moves to another employer","Départ vers un autre employeur"],["OTHER","Other","Autre"]];
export const LEAVING_STATUS:Record<string,[...Words,Tone]>={REQUESTED:["Waiting for approval","En attente d’approbation","warn"],APPROVED:["Approved, in progress","Approuvé, en cours","rou"],REFUSED:["Refused","Refusé","urg"],
 CANCELLED:["Cancelled, the person stays","Annulé, la personne reste","rou"],COMPLETED:["Completed","Terminé","ok"]};
export const LEAVING_STEPS:Record<string,Words>={TASKS:["Tasks handed over","Tâches transmises"],ROSTER:["Future shifts given to somebody else or marked vacant","Gardes à venir confiées ou marquées vacantes"],
 HEAD_ROLE:["Head or assistant role ended and the director told","Rôle de chef ou d’adjoint terminé et directeur informé"],CLINICAL_WORK:["Open clinical work handed over","Travail clinique en cours transmis"],
 FINAL_PAY:["Leave balance and final pay sent to payroll","Solde de congés et solde de tout compte transmis à la paie"],EQUIPMENT:["Equipment, keys and badge returned","Matériel, clés et badge rendus"],
 DOCUMENTS:["Documents given to the person","Documents remis à la personne"]};
/** The state of the sign-in, in words. "Not closed yet" stays until the sign-in service has answered. */
export const LEAVING_ACCESS:Record<string,[...Words,Tone]>={OPEN:["Access open","Accès ouvert","rou"],CLOSES_LATER:["Access open until the last day","Accès ouvert jusqu’au dernier jour","rou"],
 NOT_CLOSED_YET:["Access not closed yet","Accès pas encore fermé","urg"],SUSPENDED:["Access suspended","Accès suspendu","warn"],CLOSED:["Access closed","Accès fermé","ok"],
 ASKING_AGAIN:["Asking for access again","Nouvelle demande d’accès en cours","warn"],ASKED_AGAIN:["New access waits for approval in Administration","Nouvel accès à approuver dans l’Administration","warn"]};
/** Why the closure has not been confirmed. Codes of the HR service and the sign-in service. */
export function accessProblem(code:string|null|undefined):Words|null{
 if(!code)return null;
 if(code==="sign_in_not_configured")return ["This installation has no link to the sign-in service. Close the account by hand in Administration now.","Cette installation n’est pas reliée au service de connexion. Fermez le compte à la main dans l’Administration maintenant."];
 if(code==="sign_in_unreachable")return ["The sign-in service did not answer. Medicuria tries again by itself.","Le service de connexion n’a pas répondu. Medicuria réessaie automatiquement."];
 return ["The sign-in service refused the closure. Medicuria tries again; tell the administrator.","Le service de connexion a refusé la fermeture. Medicuria réessaie ; prévenez l’administrateur."];
}
const REFUSALS:Record<string,Words>={decider_is_subject:["You cannot act on your own leaving.","Vous ne pouvez pas traiter votre propre départ."],approver_must_be_independent:["The person who recorded the leaving cannot approve it.","La personne qui a enregistré le départ ne peut pas l’approuver."],
 reason_required:["Write at least five letters.","Écrivez au moins cinq lettres."],leaving_shifts_remain:["This person still has shifts after the last day. Give them to somebody else or mark them vacant first.","Cette personne a encore des gardes après le dernier jour. Confiez-les ou marquez-les vacantes d’abord."],
 leaving_steps_open:["Some required steps are not confirmed yet: ","Des étapes obligatoires ne sont pas encore confirmées : "],leaving_access_not_closed:["The sign-in service has not confirmed that the access is closed.","Le service de connexion n’a pas confirmé la fermeture de l’accès."],
 leaving_open_work_remains:["Open clinical work remains and no successor is named. Read the open work, name who takes it over and record it: ","Du travail clinique reste en cours et aucun successeur n’est nommé. Lisez le travail en cours, nommez qui le reprend et enregistrez : "],
 leaving_employment_not_ended:["The last working day is not over yet.","Le dernier jour de travail n’est pas encore passé."],invalid_transition:["This was already done or is no longer possible. Open the page again.","C’est déjà fait ou ce n’est plus possible. Rouvrez la page."],
 change_already_open:["Another change of this person's file is waiting. Decide it first.","Une autre modification du dossier est en attente. Décidez-la d’abord."],permission_denied:["Your role does not allow this.","Votre rôle ne permet pas cette action."]};
/** The refusal in words, or null when the general HR words are enough. */
export function leavingRefusal(code:string,details:string[],fr:boolean):string|null{
 const w=REFUSALS[code];if(!w)return null;
 const i=fr?1:0;
 if(code==="leaving_open_work_remains")return w[i]+details.map(d=>d==="NOT_READ"?(fr?"la liste n’a pas été lue":"the list was not read"):OPEN_WORK[d]?.[i]??d).join(", ")+".";
 return code==="leaving_steps_open"?w[i]+details.map(d=>LEAVING_STEPS[d]?.[i]??d).join(", ")+".":w[i];
}
/** The hospital's date and hour, never the device's. Without the hospital's time zone the hour is not shown as if it were certain. */
export function hospitalMoment(iso:string|null|undefined,zone:string,fr:boolean):string{
 if(!iso)return "—";
 const d=new Date(iso);if(Number.isNaN(d.getTime()))return "—";
 return d.toLocaleString(fr?"fr-FR":"en-GB",{timeZone:zone||"UTC",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",hour12:false})+(zone?"":" UTC");
}
/** Days until the last working day, for "leaving soon"; negative when it has passed. */
export const daysLeft=(lastDay:string,today:string)=>Math.round((Date.parse(lastDay+"T00:00:00Z")-Date.parse(today+"T00:00:00Z"))/86_400_000);
