"use client";
/** Reads which jobs write and approve the prescribing rules in this hospital, for the package and approval pages. Calls the content service through
 * lib/content/client. */
import {call} from "../../lib/content/client";
import {styles,useContent,useLoad} from "./ui";
/** The hospital's choice of who writes and approves the prescribing rule package, and the steps this person may take now. The service decides every step again. */
export type ApprovalRule={rulePackageApproval:"THREE_JOBS"|"MEDICAL_DIRECTORS";mayWrite:boolean;mayValidate:boolean;mayReviewClinical:boolean;mayReviewPolicy:boolean;mayRevoke:boolean;mayRetire:boolean;mayReadGovernance:boolean};
type Step=Exclude<keyof ApprovalRule,"rulePackageApproval">;
export function useApprovalRule(){
 const read=useLoad<ApprovalRule>(s=>call("GET","packages/approval-rule",{signal:s}),[]),rule=read.data??null;
 // Nothing is offered before the answer. When the answer cannot be read, the steps stay on the page and the service says why it refuses one.
 return {rule,may:(step:Step)=>rule?rule[step]:read.phase==="failed"};
}
export function ApprovalRuleNote({rule}:{rule:ApprovalRule|null}){
 const {t}=useContent();
 return rule?<p className={styles.hint}>{t(rule.rulePackageApproval==="MEDICAL_DIRECTORS"?"pk.who.MEDICAL_DIRECTORS":"pk.who.THREE_JOBS")}</p>:null;
}
