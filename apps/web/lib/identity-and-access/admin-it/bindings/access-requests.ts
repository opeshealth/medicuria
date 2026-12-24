/**
 * Register: requests (Access requests). Approve, Refuse and End now are taken by the identity service. The drawn request form is only a note (with-steps.ts says why).
 */
import {stateWord as word} from "../../../../components/reliability/state-words";
import {row,s,stateOf,arr,why5,type Binding,type R} from "./shared";
import {grantList,post,wfPost} from "./identity-calls";

const GRANT_STATE:Record<string,string>={PENDING:"SUBMITTED",APPROVED:"ACTIVE",REJECTED:"REJECTED"};
const DAY=86400000;
const days=(r:R)=>{const n=Math.ceil((Date.parse(s(r.valid_until))-Date.parse(s(r.shift_from)))/DAY);return n>0?String(n):"";};
/** Closed only when the service says that the access is no longer held; an older service does not say it, and then the state stays. */
const requestState=(r:R)=>{const st=s(r.status).toUpperCase();return st==="APPROVED"&&r.held===false?"CLOSED":GRANT_STATE[st]??stateOf(st);};

export const REQUESTS:Binding={
 read:()=>grantList("requests"),
 map:(r,ctx)=>row(s(r.request_id),requestState(r),
  {who:ctx.who(r.actor_id),what:arr(r.permissions).map(x=>word(ctx.lang,x)).join(", "),why:s(r.reason),days:days(r)},
  {title:ctx.who(r.actor_id),at:s(r.created_at),by:ctx.who(r.requested_by)}),
 why:["Another person decides a request for access; it can be ended at any time.","Une autre personne décide d’une demande d’accès ; il peut être arrêté à tout moment."],
 acts:{
  ok:{run:async row=>post("requests/"+row.key+"/decision",{decision:"approve"})},
  no:{noReason:true,run:async row=>post("requests/"+row.key+"/decision",{decision:"reject"})},
  end:{check:why5,run:async (row,v)=>wfPost("end|"+row.key,"access-requests/"+row.key+"/end",{reason:s(v.why).trim().slice(0,500)})}
 }
};
