// People who leave the hospital: the words and the small rules of the screens. The HR service decides every command
// (contracts/openapi/medicuria-m24-leaving-v1.yaml).
export type LeavingStep={step:string;required:boolean;state:"DONE"|"NOT_NEEDED"|"OPEN";note:string|null;confirmedAt:string|null;confirmedByName:string|null};
export type LeavingAccess={state:"OPEN"|"CLOSES_LATER"|"NOT_CLOSED_YET"|"SUSPENDED"|"CLOSED"|"ASKING_AGAIN"|"ASKED_AGAIN";dueAt?:string;attempts?:number;lastError?:string|null;result?:string|null;confirmedAt?:string|null};
export type LeavingCase={id:string;staffId:string;staffNumber:string;signInId:string|null;givenName:string;familyName:string;department:string;positionTitle:string;reasonKind:string;reason:string;lastDay:string;
 status:string;recordedAt:string;secondPersonRequired:boolean;urgentAt:string|null;urgentReason:string|null;accessEndsAt:string|null;cancelReason:string|null;completedAt:string|null;steps:LeavingStep[];access:LeavingAccess;
 shiftsAfter:{startsAt:string;endsAt:string;shiftCode:string;department:string}[];leads:{department:string;post:"HEAD"|"ASSISTANT"}[];finalPayStatus:string|null;clinicalWork:{readable:boolean};
 can:Record<"decide"|"confirmSteps"|"urgent"|"vacateShifts"|"cancel"|"complete"|"askAccessAgain",boolean>};
export type LeavingRow=Pick<LeavingCase,"id"|"staffId"|"staffNumber"|"givenName"|"familyName"|"department"|"positionTitle"|"reasonKind"|"lastDay"|"status"|"urgentAt"|"accessEndsAt"|"access">&{stepsRequired:number;stepsDone:number};
type Words=[string,string];type Tone="ok"|"warn"|"urg"|"rou";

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
 leaving_employment_not_ended:["The last working day is not over yet.","Le dernier jour de travail n’est pas encore passé."],invalid_transition:["This was already done or is no longer possible. Open the page again.","C’est déjà fait ou ce n’est plus possible. Rouvrez la page."],
 change_already_open:["Another change of this person's file is waiting. Decide it first.","Une autre modification du dossier est en attente. Décidez-la d’abord."],permission_denied:["Your role does not allow this.","Votre rôle ne permet pas cette action."]};
/** The refusal in words, or null when the general HR words are enough. */
export function leavingRefusal(code:string,details:string[],fr:boolean):string|null{
 const w=REFUSALS[code];if(!w)return null;
 const i=fr?1:0;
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
