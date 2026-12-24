/** Message shown in place of an emergency list that has no rows to show, so that "refused", "signed out" and "unreachable" are never mistaken for an
 * empty department. */
import type {StateProps} from "../../kit";
import type {Read} from "../../../../lib/dashboards/triage.mjs";
import type {EmText,Lang} from "./emergency-text";

/** The state of one queue read as a message: loading, refused, signed out, switched off or unreachable; null when the read gave rows (or an honest empty list). */
export function phaseState(read:Read|undefined,t:EmText,lang:Lang,retry:()=>void):StateProps|null{
 const p=read?.phase??"loading";
 if(p==="loading")return {kind:"loading",message:t.loading,lang};
 if(p==="denied")return {kind:"denied",message:t.denied,lang};
 if(p==="login")return {kind:"login",message:t.signin,lang,action:<a href="/login">{lang==="fr"?"Se connecter":"Sign in"}</a>};
 if(p==="off")return {kind:"unavailable",message:t.off,lang};
 if(p==="unavailable")return {kind:"unavailable",message:t.unavailable,lang,onRetry:retry,retryLabel:t.retry};
 return null;
}
