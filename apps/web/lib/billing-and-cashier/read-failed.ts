/**
 * What a billing page says when a list could not be read. "Not answering" is true only when nobody answered: a job without the right, a sign-in that
 * ended, rights that are still arriving and a service that is switched off are different things, with a different person who can help.
 * The French of each sentence is in components/billing-and-cashier/cx/words.ts.
 */
export type ReadFailure={kind:string;code?:string};
export const READ_FAILED={
 silent:"The billing service is not answering",
 offline:"No connection",
 signIn:"Your sign-in has ended. Sign in again.",
 arriving:"Your new rights are arriving. Wait a few seconds and open this page again.",
 shift:"You have no active work period in the system. The administrator or the person who keeps your roster opens it.",
 job:"Your job does not open this list. The administrator gives this right.",
 off:"Billing is not switched on at this hospital yet. The administrator does it.",
 setup:"A part of the billing setup is missing. The finance manager completes it in Billing setup."
} as const;
export function readFailed(f?:ReadFailure):string{
 const code=f?.code??"";
 // Switched off or not set up comes with a 503, like a service that is down.
 if(/^(?:module_not_authorized|billing_not_configured|service_token_not_configured)$/.test(code))return READ_FAILED.off;
 if(code==="workforce_grant_not_current")return READ_FAILED.arriving;
 if(code==="workforce_shift_inactive")return READ_FAILED.shift;
 switch(f?.kind){
  case "unauthorized":return READ_FAILED.signIn;
  case "forbidden":return code==="identity_denied"||code==="grant_expired"?READ_FAILED.signIn:READ_FAILED.job;
  case "offline":return READ_FAILED.offline;
  case "notconfigured":return READ_FAILED.setup;
  default:return READ_FAILED.silent;
 }
}
