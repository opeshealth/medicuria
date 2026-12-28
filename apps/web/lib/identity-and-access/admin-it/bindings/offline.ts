/**
 * Registers of the offline service: sync (Offline and pending changes), conflicts (Sync conflicts) and transfers (Ownership transfer).
 */
import type {Bi} from "../spec-types.ts";
import {call as offline} from "../../../offline/client";
import {stateWord as word} from "../../../../components/reliability/state-words";
import {pageList,row,s,stateOf,arr,svcPost,type Binding} from "./shared";

const OFFLINE_WHY:Bi=["Offline steps are made on the offline screens with the service's own versions and reason codes; the drawn forms are not sent from here yet.",
 "Les étapes hors ligne se font sur les écrans hors ligne avec les versions et codes de motif du service ; les formulaires dessinés ne sont pas encore envoyés d’ici."];

const SYNC_STATE:Record<string,string>={PENDING:"QUEUED",RECEIVED:"QUEUED",ACCEPTED_PENDING_DOMAIN:"QUEUED",APPLIED:"DONE",CONFLICT:"HELD"};
const TRANSFER_STATE:Record<string,string>={PROPOSED:"DRAFT",FROZEN:"HELD",FENCED:"SUBMITTED",ABORTED:"REJECTED"};

export const SYNC:Binding={
 read:()=>pageList(offline("GET","commands",{query:{page:0,size:100}})),
 map:(r,ctx)=>row(s(r.id),SYNC_STATE[s(r.status)]??stateOf(r.status),
  {rec:s(r.deviceLabel)+" · "+word(ctx.lang,r.recordType),action:word(ctx.lang,r.operationType),at:"",key:s(r.clientCommandId),why:""},
  {title:word(ctx.lang,r.recordType),at:s(r.createdAt)}),
 why:OFFLINE_WHY
};

export const CONFLICTS:Binding={working:["solve"],
 read:()=>pageList(offline("GET","conflicts",{query:{page:0,size:100}})),
 map:(r,ctx)=>row(s(r.id),stateOf(r.status),{rec:word(ctx.lang,r.kind),local:s(r.localBaseVersion),main:s(r.authoritativeVersion),
   diff:arr(r.differingFields).join(", ")},{title:word(ctx.lang,r.kind)}),
 why:OFFLINE_WHY
};
const trVer=new Map<string,number>();

export const TRANSFERS:Binding={working:["create"],
 /* Freeze the source, Record fencing evidence, Switch and reconcile: the offline service's ownership transfer steps (versions from the list). */
 acts:{
  freeze:{noReason:true,run:async row=>svcPost(offline("POST","transfers/"+row.key+"/freeze",{body:{expectedVersion:trVer.get(row.key)??0}}))},
  fence:{noReason:true,add:[{k:"last",en:"Last source version",fr:"Dernière version de la source",type:"number",opts:"",req:true}],
   check:v=>s(v.ev).trim()&&/^\d{1,15}$/.test(s(v.last))?null:"ev",
   run:async (row,v)=>svcPost(offline("POST","transfers/"+row.key+"/fence",
     {body:{expectedVersion:trVer.get(row.key)??0,evidenceRef:s(v.ev).trim().slice(0,160),lastSourceVersion:Number(v.last)}}))},
  move:{noReason:true,run:async row=>svcPost(offline("POST","transfers/"+row.key+"/completion",{body:{expectedVersion:trVer.get(row.key)??0}}))}},
 read:()=>pageList(offline("GET","transfers",{query:{page:0,size:100}})),
 map:(r,ctx)=>(trVer.set(s(r.id),Number(r.version??0)),
  row(s(r.id),TRANSFER_STATE[s(r.status)]??stateOf(r.status),{src:s(r.fromOwner),dst:s(r.toOwner),why:word(ctx.lang,r.reason)},{title:s(r.fromOwner)+" → "+s(r.toOwner),
   /* The fencing evidence asks for this number, and the service refuses any other. */
   ...(r.currentHeadVersion!=null?{extra:[[ctx.lang==="fr"?"Dernière version de la source":"Last source version",s(r.currentHeadVersion)]] as [string,string][]}:{})})),
 why:OFFLINE_WHY
};
