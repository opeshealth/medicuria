/**
 * Registers: messages (Message templates and routing) and delivery (Delivery failures).
 */
import {call as operations} from "../../../facility-configuration/api";
import {stateWord as word} from "../../../../components/reliability/state-words";
import {noticeKind} from "../../../app-shell/notice-words";
import {fromThrown,s,row,stateOf,arr,plain,when,type R,type Binding} from "./shared";
import {opsPost,opsOnce} from "./operations-calls";

const routeKey=new Map<string,{roleKey:string;version:number}>();
const routeRaw=new Map<string,R>();

export const MESSAGE_ROUTES:Binding={
 read:async()=>{try{return {ok:true,items:await operations<unknown[]>("connectors/M37/role-routes")};}catch(e){return fromThrown(e);}},
 map:(r,ctx)=>{const k=s(r.roleKey)+":"+s(r.version);routeKey.set(k,{roleKey:s(r.roleKey),version:Number(r.version)});
  routeRaw.set(k,r);
  return row(k,stateOf(r.status),{purpose:word(ctx.lang,r.roleKey),fr:"",en:"",channel:"",to:String(arr(r.resourceIds).length),esc:s(r.escalationRef)},
   {title:word(ctx.lang,r.roleKey),by:ctx.who(r.proposedBy)});},
 why:["The list shows the routing of messages to each role and its escalation. A route is proposed on the notification settings screen with the people it reaches; Approve activates it, by someone other than who proposed it. Refuse (by someone other than the proposer) and Stop keep a reason; Change proposes the next version with the same people for a second person to approve. Message wording is kept in the message catalogue, so the drawn wording form has no step here.",
  "La liste montre l’acheminement des messages vers chaque rôle et son escalade. Un acheminement se propose sur l’écran des paramètres de notification avec les personnes visées ; Approuver l’active, par une autre personne que celle qui l’a proposé. Refuser (par une autre personne que celle qui a proposé) et Arrêter gardent un motif ; Modifier propose la version suivante avec les mêmes personnes, à approuver par une seconde personne. Le texte des messages est dans le catalogue des messages : le formulaire de texte dessiné n’a pas d’étape ici."],
 acts:{ok:{run:async row=>{const k=routeKey.get(row.key);return k?opsPost("connectors/M37/role-routes/activate",k):{ok:false,code:"not_found"};}},
  /* Refuse: a second person (never the proposer); Stop: status only, never deleted. Both keep the reason. */
  no:{check:v=>s(v.why).trim().length>=5?null:"reason",
   run:async (row,v)=>{const k=routeKey.get(row.key);return k?opsOnce("reject|"+row.key,"connectors/M37/role-routes/reject",
     {...k,reason:s(v.why).trim().slice(0,300)}):{ok:false,code:"not_found"};}},
  off:{check:v=>s(v.why).trim().length>=5?null:"reason",
   run:async (row,v)=>{const k=routeKey.get(row.key);return k?opsOnce("retire|"+row.key,"connectors/M37/role-routes/retire",
     {...k,reason:s(v.why).trim().slice(0,300)}):{ok:false,code:"not_found"};}},
  /* Change: proposes the next version with the same people and escalation; a second person approves it. */
  change:{check:v=>s(v.why).trim().length>=5?null:"reason",run:async (row,v)=>{const r=routeRaw.get(row.key);if(!r)return {ok:false,code:"not_found"};
   return opsPost("connectors/M37/role-routes",{roleKey:s(r.roleKey),resourceIds:arr(r.resourceIds),escalationRef:s(r.escalationRef),
     reason:s(v.why).trim().slice(0,300)});}}}
};

export const DELIVERY:Binding={
 read:async()=>{try{
  const [q,told]=await Promise.all([operations<R[]>("connectors/M37/queue?state=DEAD_LETTERED&limit=100"),
    operations<R[]>("connectors/M37/told-another-way").catch(()=>[] as R[])]);
  const by=new Map(told.map(x=>[s(x.item_id),x]));
  return {ok:true,items:q.map(x=>({...x,_told:by.get(s(x.item_id))??null}))};}catch(e){return fromThrown(e);}},
 map:(r,ctx)=>row(s(r.item_id),r._told?"CLOSED":"FAILED",
  {msg:noticeKind(plain(r.template_ref),ctx.lang),to:word(ctx.lang,r.channel),tries:s(r.delivery_attempts)+(r.max_attempts!=null?" / "+s(r.max_attempts):""),
   err:word(ctx.lang,r.last_error_code),owner:""},
  {title:noticeKind(plain(r.template_ref),ctx.lang)||word(ctx.lang,r.channel),at:s(r.dead_lettered_at??r.created_at),urgent:Boolean(r.escalated_at)&&!r._told,
   extra:r._told?[[ctx.lang==="fr"?"Informé autrement":"Told another way",s((r._told as R).how)]]:undefined,
   log:r._told?[{at:when((r._told as R).recorded_at,ctx.lang),by:ctx.who((r._told as R).actor_id),what:ctx.lang==="fr"?"Informé autrement":"Told another way",
     note:s((r._told as R).how)}]:[]}),
 why:["The list shows messages that could not be delivered after every attempt. Try again sends one back to the queue with a reason. Told another way records how the person was reached; the failed message is kept as evidence. The service does not record an owner.",
  "La liste montre les messages non remis après tous les essais. Réessayer en renvoie un dans la file avec un motif. Informé autrement enregistre comment la personne a été jointe ; le message en échec est gardé comme preuve. Le service n’enregistre pas de responsable."],
 acts:{again:{add:[{k:"reason",en:"Reason (8 to 200 characters)",fr:"Motif (8 à 200 caractères)",type:"text",opts:"",req:true}],
  check:v=>{const x=s(v.reason).trim();return x.length>=8&&x.length<=200?null:"reason";},
  run:async (row,v)=>opsPost("connectors/M37/"+row.key+"/redrive",{reason:s(v.reason).trim()})},
  call:{noReason:true,check:v=>{const x=s(v.how).trim();return x.length>=3&&x.length<=200?null:"how";},
   run:async (row,v)=>opsOnce("told|"+row.key,"connectors/M37/"+row.key+"/told-another-way",{how:s(v.how).trim()})}}
};
