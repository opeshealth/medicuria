/**
 * Referral registers (drawing 17) joined to the referral service (BFF /api/referrals/proxy). Connected: the lists (one read of the referral page),
 * the history of an open record, and the two steps that need nothing but the referral's version: Sign the referral (authorize) and Send.
 * The other steps need an issued proof, a coded reason or an outcome the drawn form does not carry: they stay on the working screen.
 * Every write keeps its intent key in the browser until the service answers, so a retry after a lost reply never sends twice.
 */
import {api,type Detail,type History,type Page,type Row} from "../../../lib/referrals/client";
import {browserReferralIntents} from "../../../lib/referrals/intents";
import {b,day,phaseOf,str,upper,words,short} from "./connect-util";
import type {ActFn,ActResult,Bi,Connector,Connectors,ReadResult,RegRow} from "./types";
import {withCases,patientUuid,type CaseAnswer,type CaseIO} from "./connect-cases";

type Scope={scope:string};
/** The command scope the referral service gave on its last page read (the same one the working screen uses for its writes). */
let lastScope="";
const base="/workforce/referrals/";
const WHY:Bi=b("this step needs an issued proof, a coded reason or a clinical outcome that the drawn form does not carry. Use the working screen.",
 "cette étape exige une preuve délivrée, un motif codé ou un résultat clinique que le formulaire dessiné ne porte pas. Utilisez l’écran de travail.");
const NO_CREATE:Bi=b("a referral is created for a registered patient with a coded reason and a destination; a typed record number is not enough.","une référence est créée pour un patient enregistré avec un motif codé et une destination ; un numéro de dossier saisi ne suffit pas.");

const page=async():Promise<ReadResult>=>{
 const r=await api<Page>("GET","page",{query:{limit:100}});
 if(!r.ok)return {phase:phaseOf(r.status,r.error)};
 if(r.commandScope)lastScope=r.commandScope;
 return {phase:"ready",rows:r.data.items.map(rowOf),ctx:{scope:r.commandScope??""} as Scope};
};
const OWN:Record<string,string>={OUTGOING:"Outgoing",INCOMING:"Incoming",SENDER:"Outgoing",RECIPIENT:"Incoming"};
function rowOf(x:Row):RegRow{
 return {id:short(x.id),key:x.id,st:x.status,version:x.version,raw:x,patientRef:x.patient_ref,at:x.updated_at,
  v:{f0:"",f1:x.recipient_facility,f2:words(x.reason_code),f3:"",f4:"",f5:"",urgency:str(x.urgency)?words(str(x.urgency)):"",deadline:day(x.response_deadline),owner:OWN[upper(x.owner_side)]??""},log:[]};
}
const as=(st:(s:string)=>string,only:string[]|null,map:(x:RegRow,raw:Row)=>Record<string,string>)=>async()=>{
 const r=await page();
 if(r.phase!=="ready")return r;
 return {...r,rows:r.rows.filter(x=>!only||only.includes(upper((x.raw as Row).status))).map(x=>({...x,st:st(upper((x.raw as Row).status)),v:{...x.v,...map(x,x.raw as Row)}}))};
};
const worklistState=(s:string)=>["DRAFT","AUTHORIZED"].includes(s)?"NEW":["CLOSED","CANCELLED","WITHDRAWN"].includes(s)?"CLOSED":s==="REJECTED"?"ALERT":"PROGRESS";
const worklistFields=(raw:Row)=>({f0:"",f1:OWN[upper(raw.owner_side)]??"",f2:str(raw.recipient_facility),f3:words(str(raw.urgency)),f4:day(raw.response_deadline)});
const history=async(row:RegRow)=>{
 const r=await api<History[]>("GET","history/"+row.key,{query:{limit:100}});
 if(!r.ok)return null;
 return {log:r.data.map(h=>({at:h.occurred_at,by:short(h.actor_id),what:b(words(h.from_status)+" → "+words(h.to_status),words(h.from_status)+" → "+words(h.to_status)),note:h.reason_code?words(h.reason_code):undefined}))};
};
/** The command ledger of the referral service: the same begin / send / finish the working screen uses. */
const step=(name:"authorize"|"send"):ActFn=>async(row,_input,ctx):Promise<ActResult>=>{
 const scope=(ctx as Scope|undefined)?.scope??"";
 try{
  const route="action/"+row.key+"/"+name,body={expectedVersion:row.version,proofId:null};
  const ledger=browserReferralIntents(scope);
  const intent=await ledger.begin(route,body);
  const r=await api<{status?:string}>("POST",route,{body,command:{key:intent.key,scope}});
  if(r.ok||(r.status>=400&&r.status<500))await ledger.finish(intent.key);
  return r.ok?{ok:true}:{ok:false,error:r.error,status:r.status};
 }catch(e){return {ok:false,error:e instanceof Error?e.message:"referral_storage_unavailable",status:0};}
};
const common={detail:history,reasonAct:WHY,reasonCreate:NO_CREATE};

/** Drawn register cases (V500) through the same command ledger: one intent key per write until the service answers. */
const caseWrite=async(route:string,body:Record<string,unknown>):Promise<CaseAnswer>=>{
 if(!lastScope){const p=await page();if(p.phase!=="ready")return {ok:false,error:"referral_scope_unavailable",status:0};}
 try{
  const ledger=browserReferralIntents(lastScope);
  const intent=await ledger.begin(route,body);
  const r=await api<unknown>("POST",route,{body,command:{key:intent.key,scope:lastScope}});
  if(r.ok||(r.status>=400&&r.status<500))await ledger.finish(intent.key);
  return r.ok?{ok:true,data:r.data}:{ok:false,error:r.error,status:r.status};
 }catch(e){return {ok:false,error:e instanceof Error?e.message:"referral_storage_unavailable",status:0};}
};
const io:CaseIO={
 list:screen=>api<unknown>("GET","registers/"+screen,{query:{limit:100}}),
 steps:id=>api<unknown>("GET","register-steps/"+id),
 create:body=>caseWrite("register-create",body),
 step:(id,body)=>caseWrite("register-step/"+id,body),
};
const pf=patientUuid("f0");
const DRAWN:Connectors={
 rprep:{...common,classic:base+"referral-preparation?classic=1",act:{a0:step("authorize"),a1:step("send")},
  read:as(s=>s==="DRAFT"?"NEW":s==="AUTHORIZED"?"PENDING":s==="REJECTED"?"REJECTED":"SENT",["DRAFT","AUTHORIZED","REJECTED","SENT"],()=>({}))},
 rworklist:{...common,classic:base+"referral-worklist?classic=1",
  one:async key=>{
   const r=await api<Detail>("GET","detail/"+key);
   if(!r.ok)return null;
   const x=rowOf(r.data);
   return {...x,st:worklistState(upper(r.data.status)),v:{...x.v,...worklistFields(r.data)}};
  },
  read:as(worklistState,null,(_x,raw)=>worklistFields(raw))},
 raccept:{...common,classic:base+"referral-acceptance-review?classic=1",
  read:as(s=>s==="SENT"?"PENDING":s==="REJECTED"?"REJECTED":"OK",["SENT","ACCEPTED","REJECTED"],()=>({f0:"",f1:"",f2:""}))},
 rhandover:{...common,classic:base+"transition-handover?classic=1",
  read:as(s=>s==="ACCEPTED"?"NEW":"SENT",["ACCEPTED","TRANSFERRED"],()=>({f0:"",f1:"",f2:"",f3:"",f4:""}))},
 rfollow:{...common,classic:base+"referral-follow-up-and-closure?classic=1",
  read:as(s=>s==="CLOSED"?"CLOSED":"OPEN",["TRANSFERRED","ATTENDED","CLOSED"],(_x,raw)=>({f1:["ATTENDED","CLOSED"].includes(upper(raw.status))?"Yes":"",f0:"",f2:"",f3:""}))},
} satisfies Record<string,Connector>;
export const REFERRALS:Connectors={
 rworklist:withCases(DRAWN.rworklist,"rworklist",io,{patient:pf}),
 rprep:withCases(DRAWN.rprep,"rprep",io,{patient:pf}),
 raccept:withCases(DRAWN.raccept,"raccept",io),
 rhandover:withCases(DRAWN.rhandover,"rhandover",io,{patient:pf}),
 rfollow:withCases(DRAWN.rfollow,"rfollow",io),
};
