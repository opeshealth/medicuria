/**
 * Hospital settings browser proxy policy (app/api/hospital-settings/proxy). One route today: the clinical service's workflow rules
 * (contracts/openapi/medicuria-clinical-workflow-rules-v1.json). GET lists every rule; POST names the rule in its body (the settings screen
 * posts every rule to this one path) and goes to /api/v1/clinical/workflow-rules/{ruleKey}. No query, no scope from the browser.
 */
const GET_ROUTES:RegExp[]=[new RegExp("^workflow-rules$")];
const POST_ROUTES:RegExp[]=[new RegExp("^workflow-rules$")];
/** A rule key: area, a dot, then the rule (for example triage.payment_before_consultation). */
export const RULE_KEY=/^[a-z][a-z0-9_]{1,30}\.[a-z][a-z0-9_]{2,62}$/;
export function policy(method:"GET"|"POST",route:string){return (method==="GET"?GET_ROUTES:POST_ROUTES).some(r=>r.test(route));}
/** The upstream path; a POST needs the rule key from the body and is refused (null) without a valid one. */
export function upstreamRoute(method:"GET"|"POST",route:string,ruleKey?:string):string|null{
 if(!policy(method,route))return null;
 if(method==="GET")return "/api/v1/clinical/workflow-rules";
 return typeof ruleKey==="string"&&RULE_KEY.test(ruleKey)?"/api/v1/clinical/workflow-rules/"+ruleKey:null;
}
