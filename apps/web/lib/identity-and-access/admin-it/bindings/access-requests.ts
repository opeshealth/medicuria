/**
 * Register: requests (Access requests). Approve, Refuse and End now are taken by the identity service.
 * Request access asks it for the rights of one job, for a number of days, on top of what the person already has; another person decides.
 */
import {stateWord as word} from "../../../../components/reliability/state-words";
import {row,s,stateOf,arr,why5,type Binding,type R} from "./shared";
import {call as access,SCREENS} from "../../client";
import {readPeople} from "../../access-people";
import {readJobs} from "../../staff-accounts";
import {uuidV4} from "../../../uuid";
import {SPEC} from "../spec.ts";
import {choices} from "./choices";
import {refusal} from "./shared";
import {grantList,post,wfPost} from "./identity-calls";

const GRANT_STATE:Record<string,string>={PENDING:"SUBMITTED",APPROVED:"ACTIVE",REJECTED:"REJECTED"};
const DAY=86400000;
const days=(r:R)=>{const n=Math.ceil((Date.parse(s(r.valid_until))-Date.parse(s(r.shift_from)))/DAY);return n>0?String(n):"";};
/** Closed only when the service says that the access is no longer held; an older service does not say it, and then the state stays. */
const requestState=(r:R)=>{const st=s(r.status).toUpperCase();return st==="APPROVED"&&r.held===false?"CLOSED":GRANT_STATE[st]??stateOf(st);};

/** The people and jobs the open form offers, and the rights each job gives. */
let people=choices([]),jobs=choices([]),rights=new Map<string,string[]>();
/** The names of the jobs by the exact set of rights each gives. A request is named by its job only when its rights are exactly that job's: one right more
 * or less and the rights themselves are listed, so whoever decides is never told a wrong name. */
const rightsKey=(x:readonly unknown[])=>[...new Set(x.map(s))].sort().join("|");
let jobNames=new Map<string,readonly [string,string]>();
const wanted=(r:R,lang:"en"|"fr")=>{const name=jobNames.get(rightsKey(arr(r.permissions)));return name?name[lang==="fr"?1:0]:arr(r.permissions).map(x=>word(lang,x)).join(", ");};
/** The start and the end are fixed at the first press: sending the same request again after a lost reply is then the same request. */
const asked=new Map<string,{key:string;body:R}>();
const wholeDays=(v:unknown)=>{const n=Number(s(v).trim());return Number.isInteger(n)&&n>=1&&n<=365?n:0;};

export const REQUESTS:Binding={
 create:{
  load:async()=>{
   const [names,list,facts]=await Promise.all([readPeople(),readJobs(),access<{requestsAddToJob?:unknown}>("GET","my-authorities",{base:SCREENS})]);
   if(!names.size||!list.ok||!facts.ok)return {code:"list_not_read"};
   // On an older database an approved request would take the place of the person's job: it is then not offered.
   if(facts.data.requestsAddToJob!==true)return {code:"not_supported"};
   const give=list.data.jobs.filter(j=>j.permissions?.length);
   if(!give.length)return {code:"list_not_read"};
   people=choices([...names].map(([id,en])=>({id,en})));
   jobs=choices(give.map(j=>({id:j.code,en:j.name_en,fr:j.name_fr,also:j.code})));
   rights=new Map(give.map(j=>[j.code,j.permissions!]));
   return {fields:SPEC.screens.requests.f.map(f=>f.k==="who"?{...f,type:"select" as const,opts:people.opts}
    :f.k==="what"?{...f,en:"Job whose access is needed",fr:"Poste dont l’accès est requis",type:"select" as const,opts:jobs.opts}:f)};},
  check:v=>!people.idOf(v.who)||!jobs.idOf(v.what)?"choose_from_list":!wholeDays(v.days)?"days":why5(v),
  run:async v=>{
   const actorId=people.idOf(v.who),job=jobs.idOf(v.what),days=wholeDays(v.days),reason=s(v.why).trim().slice(0,500);
   const intent=JSON.stringify([actorId,job,days,reason]);
   let ask=asked.get(intent);
   if(!ask){const from=Date.now(),until=new Date(from+days*DAY).toISOString();
    ask={key:uuidV4(),body:{actorId,permissions:[...new Set(rights.get(job)??[])],shiftFrom:new Date(from).toISOString(),shiftUntil:until,validUntil:until,reason}};asked.set(intent,ask);}
   const r=await access<unknown>("POST","requests",ask);
   if(r.ok||(r.status>=400&&r.status<500&&r.status!==401))asked.delete(intent);
   return r.ok?{ok:true}:refusal(r);}
 },
 read:async()=>{
  const [list,jobList]=await Promise.all([grantList("requests"),readJobs().catch(()=>null)]);
  if(jobList?.ok)jobNames=new Map(jobList.data.jobs.filter(j=>j.permissions?.length).map(j=>[rightsKey(j.permissions!),[j.name_en,j.name_fr] as const]));
  return list;},
 map:(r,ctx)=>row(s(r.request_id),requestState(r),
  {who:ctx.who(r.actor_id),what:wanted(r,ctx.lang),why:s(r.reason),days:days(r)},
  {title:ctx.who(r.actor_id),at:s(r.created_at),by:ctx.who(r.requested_by)}),
 why:["Another person decides a request for access. Approved, it adds to the person’s job and ends by itself; it can be ended before.","Une autre personne décide d’une demande d’accès. Approuvée, elle s’ajoute au poste de la personne et prend fin d’elle-même ; on peut l’arrêter avant."],
 acts:{
  ok:{run:async row=>post("requests/"+row.key+"/decision",{decision:"approve"})},
  no:{noReason:true,run:async row=>post("requests/"+row.key+"/decision",{decision:"reject"})},
  end:{check:why5,run:async (row,v)=>wfPost("end|"+row.key,"access-requests/"+row.key+"/end",{reason:s(v.why).trim().slice(0,500)})}
 }
};
