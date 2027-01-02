/**
 * Register: reviews (Access reviews). Starting a review and keeping an access are recorded steps, added in ../bindings.ts; removing an access works at once.
 */
import {stateWord as word} from "../../../../components/reliability/state-words";
import {permissionCount} from "../model.ts";
import {facilityToday} from "../../../facility-profile";
import {row,s,arr,dateOnly,when,type Binding} from "./shared";
import {choices} from "./choices";
import {readPeople} from "../../access-people";
import {SPEC} from "../spec.ts";
import {grantList,post} from "./identity-calls";

/** Start a review: the person is chosen from those who hold an access. When the names cannot be read, the name is typed as before. */
export const reviewForm=async()=>{
 const drawn=SPEC.screens.reviews.f,[held,names]=await Promise.all([grantList("grants"),readPeople()]);
 const list=held.ok?(held.items as Record<string,unknown>[]).filter(r=>r.active).map(r=>names.get(s(r.actor_id).toLowerCase())).filter((n):n is string=>!!n):[];
 const opts=choices(list.map(n=>({id:n,en:n}))).opts;
 return {fields:opts?drawn.map(f=>f.k==="who"?{...f,type:"select" as const,opts}:f):drawn};
};

export const REVIEWS:Binding={
 read:()=>grantList("grants"),
 map:(r,ctx)=>row(s(r.actor_id),r.active?"OPEN":"CLOSED",
  {who:ctx.who(r.actor_id),grant:arr(r.permissions).map(x=>word(ctx.lang,x)).join(", "),used:"",due:dateOnly(r.shift_until,ctx.lang)},
  {short:{grant:permissionCount(arr(r.permissions).length)},title:ctx.who(r.actor_id),at:s(r.shift_until),
   log:r.revoked_at?[{at:when(r.revoked_at,ctx.lang),by:ctx.who(r.revoked_by),what:ctx.lang==="fr"?"Accès retiré":"Access removed",
     note:s(r.revocation_reason)||undefined}]:[]}),
 /* No read says when an access was last used: the drawn column "Last used" would be the same words on every line, so the list does not show it. */
 columns:["who","grant","due"],
 why:["The list shows the access held today. Removing an access works at once.",
  "La liste montre l’accès détenu aujourd’hui. Retirer un accès agit tout de suite."],
 acts:{revoke:{about:["This removes the whole access of this person now, not one permission.","Ceci retire maintenant tout l’accès de cette personne, pas une seule permission."],
  check:v=>{const at=s(v.at);return at&&at>facilityToday()?"at":s(v.why).trim().length>=5?null:"reason";},
  run:async (row,v)=>post("grants/revoke",{actorId:row.key,reason:s(v.why).trim()})
 }}
};
