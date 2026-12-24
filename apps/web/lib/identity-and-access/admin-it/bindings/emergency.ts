/**
 * Register: emergency (Emergency access review). Closing after follow-up is a recorded step, added in ../bindings.ts.
 */
import {SCREENS,call as access} from "../../client";
import {s,stateOf,row,NOT_YOURS,joinWords,type Wire,type Binding} from "./shared";
import {post,screensList} from "./identity-calls";

const reviewState=(st:unknown)=>{const c=s(st).toUpperCase();return c==="PENDING"?"OPEN":c==="ACCEPTED"?"CLOSED":c==="ESCALATED"?"HELD":stateOf(c);};
const minutes=(a:unknown,b:unknown)=>{const x=Date.parse(s(a)),y=Date.parse(s(b));
 return Number.isNaN(x)||Number.isNaN(y)?"":String(Math.max(0,Math.round((y-x)/60000)));};
const review=(decision:"ACCEPTED"|"ESCALATED"):Wire=>({run:async (row,v)=>post("break-glass/"+row.key+"/review",{decision,note:s(v.why).trim()},SCREENS)});

export const EMERGENCY:Binding={
 // Who sees this list is written in the identity database, not in the sign-in: the page asks first what this person may do there.
 read:async()=>{
  const mine=await access<{emergencyAccess?:unknown}>("GET","my-authorities",{base:SCREENS});
  return mine.ok&&Array.isArray(mine.data.emergencyAccess)&&!mine.data.emergencyAccess.length?NOT_YOURS:screensList("break-glass");
 },
 map:(r,ctx)=>row(s(r.grant_id),reviewState(r.review_status),
  {who:ctx.who(r.actor_id),patient:ctx.patient(r.resource_ref),reason:s(r.reason),mins:minutes(r.granted_at,r.expires_at),
   did:joinWords(r.permissions,ctx.lang)},
  {title:ctx.who(r.actor_id),at:s(r.granted_at),urgent:Boolean(r.overdue)}),
 patientRefs:r=>[r.resource_ref],
 why:["Closing a case after follow-up has no service step yet.","Clore un dossier après suivi n’a pas encore d’étape côté service."],
 acts:{just:review("ACCEPTED"),mis:review("ESCALATED")}
};
