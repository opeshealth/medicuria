/**
 * The words of a payroll run on its way. A hospital works with 2 steps (officer, director) or 3 (officer, a check by another person who may approve payroll, then the approval); the service stamps the
 * number on the run when it is sent, and says before that which number would be stamped today (nextApprovalSteps). Words only: who may act is
 * decided by the service.
 */
import {enumLabel,type Lang} from "./i18n.ts";
export type RunStep={status:string;approvalSteps?:number|null;nextApprovalSteps?:number|null;checkedBy?:string|null};
export const stepsOf=(r:RunStep)=>r.approvalSteps??r.nextApprovalSteps??null;
/** Sent, and the check of a 3-step run is still missing. */
export const waitsForCheck=(r:RunStep)=>r.status==="SUBMITTED"&&r.approvalSteps===3&&!r.checkedBy;
/** Word keys of the button that sends the run, and of the message after it. Without a known number neither names a person. */
export const sendWord=(r:RunStep)=>{const n=stepsOf(r);return n===3?"run.submit" as const:n===2?"run.submitDirector" as const:"run.submitPlain" as const;};
export const sentWord=(r:RunStep)=>{const n=stepsOf(r);return n===3?"run.submittedCheck" as const:n===2?"run.checked" as const:"run.submitted" as const;};
/** The month's list on the home page shows the check only where the hospital has one. */
export const homeHasCheck=(r:RunStep|undefined)=>!!r&&stepsOf(r)===3;
/** The state in words: with whom a sent run is. */
export function runState(lang:Lang,r:RunStep):string{
 if(r.status!=="SUBMITTED"||!r.approvalSteps)return enumLabel(lang,"run",r.status);
 if(waitsForCheck(r))return lang==="fr"?"À contrôler par une autre personne":"To be checked by another person";
 // Checked: the director, or the head of Human Resources where the director made the check.
 if(r.checkedBy)return lang==="fr"?"Contrôlée, à approuver":"Checked, waits for approval";
 return lang==="fr"?"Chez le directeur, à approuver":"With the director, to approve";
}
/** The filter chips of a list keep the two kinds of waiting apart. */
export const runStateKey=(r:RunStep)=>waitsForCheck(r)?"SUBMITTED:CHECK":r.status;
