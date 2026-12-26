/**
 * Hospital settings browser proxy policy (app/api/hospital-settings/proxy). Two routes: the clinical service's workflow rules
 * (contracts/openapi/medicuria-clinical-workflow-rules-v1.json). GET lists every rule; POST names the rule in its body (the settings screen
 * posts every rule to this one path) and goes to /api/v1/clinical/workflow-rules/{ruleKey}. The other is the list of hand-offs
 * between services (contracts/openapi/medicuria-clinical-hand-offs-v1.json): GET lists them, POST names the event in its body. No query, no scope from the browser.
 */
const GET_ROUTES:RegExp[]=[new RegExp("^workflow-rules$"),new RegExp("^hand-offs$"),new RegExp("^director-notes$")];
const POST_ROUTES:RegExp[]=[new RegExp("^workflow-rules$"),new RegExp("^hand-offs$"),new RegExp("^director-notes$")];
/** A rule key: area, a dot, then the rule (for example triage.payment_before_consultation). */
export const RULE_KEY=/^[a-z][a-z0-9_]{1,30}\.[a-z][a-z0-9_]{2,62}$/;
export function policy(method:"GET"|"POST",route:string){return (method==="GET"?GET_ROUTES:POST_ROUTES).some(r=>r.test(route));}
/** The event a hand-off is sent again for. */
export const EVENT_ID=/^[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$/;
/** What a person can do about an undelivered hand-off. */
const HAND_OFF_ACTIONS=["send-again","told-another-way"];
/** The upstream path; a POST needs the rule key (or the event) from the body and is refused (null) without a valid one. */
export function upstreamRoute(method:"GET"|"POST",route:string,ruleKey?:string,action="send-again"):string|null{
 if(!policy(method,route))return null;
 if(route==="hand-offs"){
  if(method==="GET")return "/api/v1/clinical/hand-offs";
  return typeof ruleKey==="string"&&EVENT_ID.test(ruleKey)&&HAND_OFF_ACTIONS.includes(action)?"/api/v1/clinical/hand-offs/"+ruleKey.toLowerCase()+"/"+action:null;
 }
 // Signed notes for the hospital director: reading only. The patient is named in the body, never in the address.
 if(route==="director-notes")return "/api/v1/clinical/director-notes"+(method==="POST"&&action==="open"?"/open":"");
 if(method==="GET")return "/api/v1/clinical/workflow-rules";
 return typeof ruleKey==="string"&&RULE_KEY.test(ruleKey)?"/api/v1/clinical/workflow-rules/"+ruleKey:null;
}
