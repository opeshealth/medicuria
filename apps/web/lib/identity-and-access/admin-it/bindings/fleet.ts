/**
 * Registers of the hospital sites service: fleet (Sites and cells), provisioning (New hospital set-up) and rollout (Version rollout).
 */
import type {Bi} from "../spec-types.ts";
import {call as fleet} from "../../../fleet/client";
import {stateWord as word} from "../../../../components/reliability/state-words";
import {pageList,row,s,stateOf,svcPost,pick,arr,type Binding} from "./shared";

const FLEET_WHY:Bi=["Site steps are made on the hospital sites screens with the service's own versions and checks; the drawn forms are not sent from here yet.",
 "Les étapes des sites se font sur les écrans des sites hospitaliers avec les versions et contrôles du service ; les formulaires dessinés ne sont pas encore envoyés d’ici."];

/* The states of the hospital sites service in the words of the drawing. */
const CELL_STATE:Record<string,string>={LIVE:"ACTIVE",PROVISIONING:"DRAFT",QUALIFIED:"CHECKED",DRAINING:"HELD",FENCED:"HELD",MIGRATING:"HELD"};
const SETUP_STATE:Record<string,string>={REQUESTED:"SUBMITTED",APPLIED:"ACTIVE",ROLLED_BACK:"RETIRED"};
const ROLLOUT_STATE:Record<string,string>={CANARY:"OPEN",PROGRESSING:"OPEN",STOPPED:"CLOSED"};

export const FLEET:Binding={
 read:()=>pageList(fleet("GET","cells",{query:{page:0,size:100}})),
 map:(r,ctx)=>row(s(r.id),CELL_STATE[s(r.state)]??stateOf(r.state),
  {name:s(r.tenantName),place:word(ctx.lang,r.environment)+" · "+s(r.region),ver:s(r.releaseKey),cap:String(r.capacityUnits??""),qual:""},
  {title:s(r.tenantName)}),
 why:FLEET_WHY
};
const provVer=new Map<string,number>();

export const PROVISIONING:Binding={working:["create"],
 /* Approve and Refuse: the fleet service's decision (a second person, checked there). Install and check: the installer's result recorded in
    the fleet service; on OK it creates the hospital (tenant) and its cell, on Failed the failure code is kept. */
 acts:{
  ok:{noReason:true,run:async row=>svcPost(fleet("POST","provisioning-requests/"+row.key+"/decision",
     {body:{expectedVersion:provVer.get(row.key)??0,approve:true,reason:null}}))},
  no:{check:v=>s(v.why).trim().length>=5?null:"reason",
   run:async (row,v)=>svcPost(fleet("POST","provisioning-requests/"+row.key+"/decision",
     {body:{expectedVersion:provVer.get(row.key)??0,approve:false,reason:s(v.why).trim().slice(0,300)}}))},
  install:{noReason:true,add:[{k:"result",en:"Installer result",fr:"Résultat de l’installation",type:"select",opts:"OK|OK;Failed|Échec",req:true},
    {k:"fail",en:"Failure code (if failed)",fr:"Code d’échec (si échec)",type:"text",opts:"",req:false}],
   check:v=>{const r=pick(v.result,"OK|OK;Failed|Échec");return r==="OK"||(r==="FAILED"&&/^[a-z][a-z0-9_]{2,47}$/.test(s(v.fail).trim()))?null:"result";},
   run:async (row,v)=>{const r=pick(v.result,"OK|OK;Failed|Échec");
    return svcPost(fleet("POST","provisioning-requests/"+row.key+"/application",
      {body:{expectedVersion:provVer.get(row.key)??0,executorResult:r,failureCode:r==="FAILED"?s(v.fail).trim():null}}));}}},
 read:()=>pageList(fleet("GET","provisioning-requests",{query:{page:0,size:50}})),
 map:(r,ctx)=>(provVer.set(s(r.id),Number(r.version??0)),
  row(s(r.id),SETUP_STATE[s(r.status)]??stateOf(r.status),
   {name:s(r.tenantName),city:"",zone:"",lang:"",cur:"",seal:"",services:arr(r.serviceProfile).map(x=>word(ctx.lang,x)).join(", "),adminn:"",
    where:s(r.residencyPolicy)},{title:s(r.tenantName)})),
 why:FLEET_WHY
};
const rollVer=new Map<string,number>();

export const ROLLOUT:Binding={working:["create"],
 /* Roll out to all (advance to the next stage, gated by the service's evidence) and Roll back (stop with a reason): the fleet service's rollout. */
 acts:{
  all:{noReason:true,run:async row=>svcPost(fleet("POST","rollouts/"+row.key+"/advance",{body:{expectedVersion:rollVer.get(row.key)??0}}))},
  /* The drawing says "Roll back"; the service only stops (model.ts names the button so). */
  back:{about:["No further site gets this version. Sites that already have it stay on it.","Aucun autre site ne reçoit cette version. Les sites qui l’ont déjà la gardent."],
   check:v=>s(v.why).trim().length>=5?null:"reason",
   run:async (row,v)=>svcPost(fleet("POST","rollouts/"+row.key+"/stop",{body:{expectedVersion:rollVer.get(row.key)??0,reason:s(v.why).trim().slice(0,300)}}))}},
 read:()=>pageList(fleet("GET","rollouts",{query:{page:0,size:20}}),20),
 map:r=>(rollVer.set(s(r.id),Number(r.version??0)),
  row(s(r.id),ROLLOUT_STATE[s(r.status)]??stateOf(r.status),{ver:s(r.releaseKey),first:"",mig:"",gates:s(r.currentStage)&&s(r.stageCount)?s(r.currentStage)+" / "+s(r.stageCount):""},
   {title:s(r.releaseKey),/* The service stops only a running rollout. */...(s(r.status)==="COMPLETED"?{without:["back"]}:{})})),
 why:FLEET_WHY
};
