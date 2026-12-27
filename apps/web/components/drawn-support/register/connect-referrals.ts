/**
 * Referral registers (drawing 17) joined to the referral service (BFF /api/referrals/proxy). Connected: the lists (this hospital's own referrals,
 * page after page, and on the worklist and Acceptance also those other hospitals sent here), the history of an open record, and the two steps that need nothing but the referral's version: Sign the referral (authorize) and Send.
 * The other steps need an issued proof, a coded reason or an outcome the drawn form does not carry: they stay on the working screen.
 * Every write keeps its intent key in the browser until the service answers, so a retry after a lost reply never sends twice.
 */
import {api,type Detail,type History,type Page,type Row} from "../../../lib/referrals/client";
import {browserReferralIntents} from "../../../lib/referrals/intents";
import {hospitalName,hospitalNameOf,parseHospitals} from "../../../lib/referrals/hospitals.mjs";
import {b,day,phaseOf,str,upper,words,short} from "./connect-util";
import {facilityInstant} from "../../../lib/facility-profile";
import type {ActFn,ActResult,Bi,Choices,Connector,Connectors,Field,ReadResult,RegRow} from "./types";
import {withCases,type CaseAnswer,type CaseIO} from "./connect-cases";
import {withFollowers} from "./followed-by";
import {linkedPatient,withPatient} from "./patient-lookup";
import {nameOf,staffNames} from "./staff-names";
import {stateLabel} from "../../../lib/clinical/server-message";

type Scope={scope:string};
/** The command scope the referral service gave on its last page read (the same one the working screen uses for its writes). */
let lastScope="";
const base="/workforce/referrals/";
const WHY:Bi=b("this step needs an issued proof, a coded reason or a clinical outcome that the drawn form does not carry. Use the working screen.",
 "cette étape exige une preuve délivrée, un motif codé ou un résultat clinique que le formulaire dessiné ne porte pas. Utilisez l’écran de travail.");
const NO_CREATE:Bi=b("a referral is created for a registered patient with a coded reason and a destination; a typed record number is not enough.","une référence est créée pour un patient enregistré avec un motif codé et une destination ; un numéro de dossier saisi ne suffit pas.");

/** Every page of this hospital's referrals. The bound only stops an endless answer; reaching it is a failed read, never a short list. */
const PAGES=50;
/** The receiving hospital by its name, as on the referral itself. A list that could not be read leaves the hospital as it was recorded. */
const named=async():Promise<<T extends Row>(x:T)=>T>=>{
 const r=await api<unknown>("GET","hospitals"),list=r.ok?parseHospitals(r.data):null;
 return x=>({...x,recipient_facility:hospitalNameOf(list,x.recipient_facility)});
};
const page=async():Promise<ReadResult>=>{
 const rows:RegRow[]=[],name=await named();let after="",scope="";
 for(let i=0;i<PAGES;i++){
  const r=await api<Page>("GET","page",{query:after?{limit:100,after}:{limit:100}});
  if(!r.ok)return {phase:phaseOf(r.status,r.error)};
  if(r.commandScope)scope=lastScope=r.commandScope;
  rows.push(...r.data.items.map(x=>rowOf(name(x))));
  after=r.data.nextCursor??"";
  if(!after)return {phase:"ready",rows,ctx:{scope} as Scope};
 }
 return {phase:"unavailable"};
};
/** A referral another hospital sent here (V100), with what this hospital already told it (V563). */
type Incoming=Row&{direction:"RECEIVED";from_facility:string;received_at:string|null;receiver_answer:string|null;raised_urgency:string|null};
const incoming=(row:RegRow)=>(row.raw as {direction?:string}|undefined)?.direction==="RECEIVED";
const withIncoming=(conn:Connector,state:(r:Incoming)=>string|null,fields:(r:Incoming)=>Record<string,string>):Connector=>{
 const own=conn.read!;
 return {...conn,offers:(row,step)=>incoming(row)&&!!conn.act?.[step],
  read:async()=>{
   const [mine,theirs]=await Promise.all([own(),api<Incoming[]>("GET","received",{query:{limit:100}})]);
   if(mine.phase!=="ready")return mine;
   // An incoming referral that could not be read is never left out in silence: the list says it was not read.
   if(!theirs.ok)return {phase:phaseOf(theirs.status,theirs.error)};
   const rows=theirs.data.flatMap(r=>{const st=state(r);return st?[{...rowOf(r),st,v:fields(r)}]:[];});
   return {...mine,rows:[...rows,...mine.rows],...(theirs.data.length>=100?{cut:true}:{})};
  },
  detail:async row=>{
   if(!incoming(row))return conn.detail?conn.detail(row):{};
   const r=await api<{kind:string;message:string|null;recorded_by:string;recorded_at:string}[]>("GET","notices/"+row.key);
   return r.ok?{log:r.data.map(n=>({at:n.recorded_at,by:short(n.recorded_by),what:b(NOTICE[n.kind]?.[0]??words(n.kind),NOTICE[n.kind]?.[1]??words(n.kind)),note:n.message??undefined}))}:null;
  }};
};
const NOTICE:Record<string,[string,string]>={RECEIVED:["Received","Reçue"],INFORMATION_REQUEST:["More information asked","Informations demandées"],ACCEPTED:["Accepted","Acceptée"],
 DECLINED:["Refused","Refusée"],REMINDER:["Reminder","Rappel"],URGENT:["Marked urgent","Marquée urgente"]};
/** One notice to the hospital that sent the referral. Any other row of these lists keeps its step on the working screen. */
const tell=(body:(why:string)=>Record<string,unknown>):ActFn=>async(row,input):Promise<ActResult>=>{
 if(!incoming(row))return {ok:false,error:"use_working_screen",status:422};
 const r=await caseWrite("notice/"+row.key,body(str(input.why).trim()));
 return r.ok?{ok:true}:{ok:false,error:r.error,status:r.status};
};
/** Accepting an incoming referral names the receiving person and the bed or slot, as drawn, and when the patient is expected: the sending hospital reads all three. */
const ACCEPT:Field[]=[{k:"person",l:b("Receiving person","Personne qui reçoit"),t:"text",r:true},{k:"place",l:b("Bed or slot","Lit ou créneau"),t:"text",r:true},
 {k:"day",l:b("Expected on","Attendu le"),t:"date",r:true},{k:"time",l:b("At","À"),t:"time",r:true}];
const acceptIncoming:ActFn=async(row,input):Promise<ActResult>=>{
 if(!incoming(row))return {ok:false,error:"use_working_screen",status:422};
 const at=facilityInstant(str(input.day),str(input.time));
 if(!at)return {ok:false,error:"facility_time_zone_required",status:422};
 const r=await caseWrite("notice/"+row.key,{kind:"ACCEPTED",appointmentAt:at,message:str(input.person).trim()+" · "+str(input.place).trim()});
 return r.ok?{ok:true}:{ok:false,error:r.error,status:r.status};
};
/** The receiving hospital is chosen from the hospital's own list; another name may still be written. */
const hospitalChoices=(conn:Connector,field:string):Connector=>({...conn,read:async()=>{
 const [r,h]=await Promise.all([conn.read!(),api<unknown>("GET","hospitals")]);
 if(r.phase!=="ready")return r;
 const list=h.ok?parseHospitals(h.data):null;
 const choices:Choices={[field]:{list:list?list.filter(x=>x.active).map(x=>({v:hospitalName(x),l:b(hospitalName(x),hospitalName(x))})):null,
  other:b("This hospital is not on your list of receiving hospitals.","Cet hôpital n’est pas sur votre liste d’hôpitaux destinataires."),
  unread:b("The hospitals could not be read. Write the name carefully.","Les hôpitaux n’ont pas pu être lus. Écrivez le nom avec soin.")}};
 return {...r,ctx:{...((r.ctx as object|undefined)??{}),choices}};
}});
/** A follow-up names a referral that was sent; its number joins the two and brings the patient. */
const sentChoices=(conn:Connector):Connector=>({...conn,read:async()=>{
 const [r,forms]=await Promise.all([conn.read!(),io.list("rprep")]);
 if(r.phase!=="ready")return r;
 const list=forms.ok&&Array.isArray(forms.data)?(forms.data as Record<string,unknown>[]).filter(x=>upper(x.status)==="SENT").map(x=>{
  const f=(x.fields??{}) as Record<string,unknown>,l=[str(f.f1),str(f.f2)].filter(Boolean).join(" · ");
  return {v:short(x.id),l:b(l,l)};}):null;
 const choices:Choices={f0:{list,other:b("This number is not among the referrals sent: the follow-up will not be joined to one.","Ce numéro n’est pas parmi les références envoyées : le suivi ne sera lié à aucune."),
  unread:b("The referrals could not be read. Type the number carefully.","Les références n’ont pas pu être lues. Saisissez le numéro avec soin.")}};
 return {...r,ctx:{...((r.ctx as object|undefined)??{}),choices}};
}});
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
// Every row of this list was sent by this hospital. owner_side (REFERRING, RECEIVING) says who has the next step, not the direction.
const worklistFields=(raw:Row)=>({f0:"",f1:"Outgoing",f2:str(raw.recipient_facility),f3:words(str(raw.urgency)),f4:day(raw.response_deadline)});
const history=async(row:RegRow)=>{
 // The history names the person and says the states in the reader's language; a staff number or an English code says nothing.
 const [r,names]=await Promise.all([api<History[]>("GET","history/"+row.key,{query:{limit:100}}),staffNames()]);
 if(!r.ok)return null;
 const went=(h:History,l:string)=>[h.from_status,h.to_status].filter(Boolean).map(x=>stateLabel(x,l)).join(" → ");
 return {log:r.data.map(h=>({at:h.occurred_at,by:nameOf(names,h.actor_id),what:b(went(h,"en"),went(h,"fr")),note:h.reason_code?words(h.reason_code):undefined}))};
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
const DRAWN:Connectors={
 rprep:{...common,classic:base+"referral-preparation?classic=1",act:{a0:step("authorize"),a1:step("send")},
  read:as(s=>s==="DRAFT"?"NEW":s==="AUTHORIZED"?"PENDING":s==="REJECTED"?"REJECTED":"SENT",["DRAFT","AUTHORIZED","REJECTED","SENT"],()=>({}))},
 rworklist:{...common,classic:base+"referral-worklist?classic=1",
  one:async key=>{
   const [r,name]=await Promise.all([api<Detail>("GET","detail/"+key),named()]);
   if(!r.ok)return null;
   const raw=name(r.data),x=rowOf(raw);
   return {...x,st:worklistState(upper(raw.status)),v:{...x.v,...worklistFields(raw)}};
  },
  read:as(worklistState,null,(_x,raw)=>worklistFields(raw))},
 raccept:{...common,classic:base+"referral-acceptance-review?classic=1",
  read:as(s=>s==="SENT"?"PENDING":s==="REJECTED"?"REJECTED":"OK",["SENT","ACCEPTED","REJECTED"],(x)=>({f0:x.id,f1:"",f2:""}))},
 rhandover:{...common,classic:base+"transition-handover?classic=1",
  read:as(s=>s==="ACCEPTED"?"NEW":"SENT",["ACCEPTED","TRANSFERRED"],()=>({f0:"",f1:"",f2:"",f3:"",f4:""}))},
 rfollow:{...common,classic:base+"referral-follow-up-and-closure?classic=1",
  read:as(s=>s==="CLOSED"?"CLOSED":"OPEN",["TRANSFERRED","ATTENDED","CLOSED"],(_x,raw)=>({f1:["ATTENDED","CLOSED"].includes(upper(raw.status))?"Yes":"",f0:"",f2:"",f3:""}))},
} satisfies Record<string,Connector>;
/** The ambulance a departure asks for goes to the transport desk by itself. Until it is there, the row says so: the patient must not wait for nobody. */
const AMBULANCE:Record<string,Bi>={
 PENDING:b("Ambulance request on its way","Demande d’ambulance en cours d’envoi"),
 DEAD_LETTERED:b("Ambulance not requested: call the transport desk","Ambulance non demandée : appelez le service de transport"),
};
const withAmbulance=(conn:Connector):Connector=>({...conn,read:async()=>{
 const r=await conn.read!();
 return r.phase!=="ready"?r:{...r,rows:r.rows.map(x=>{
  const state=str((x.raw as {transport_state?:unknown}|undefined)?.transport_state),mark=AMBULANCE[state];
  return mark?{...x,mark}:state==="DELIVERED"?{...x,facts:[...(x.facts??[]),[b("Ambulance","Ambulance"),b("Requested at the transport desk","Demandée au service de transport")]]}:x;
 })};
}});
const NO_CONSENT:Bi=b("No recorded consent for this hospital: record it now or go on.","Aucun consentement enregistré pour cet hôpital : enregistrez-le maintenant ou continuez.");
const NO_CONSENT_REFUSED:Bi=b("No recorded consent for this hospital. This hospital asks for it before the referral leaves.","Aucun consentement enregistré pour cet hôpital. Votre hôpital le demande avant l’envoi de la référence.");
/** A referral form without the patient's recorded consent says so before it is signed or sent (V570). It goes anyway, unless the hospital chose to refuse it. An older service says nothing. */
const withConsent=(conn:Connector):Connector=>({...conn,read:async()=>{
 const r=await conn.read!();
 const lacks=(x:RegRow)=>(x.raw as {consent_missing?:unknown}|undefined)?.consent_missing===true;
 if(r.phase!=="ready"||!r.rows.some(lacks))return r;
 // Whoever may ask for a consent proof gets the button; the hospital's choice decides the words. Unread settings leave the plain warning.
 const s=await api<{settings?:{key?:string;value?:unknown}[];mayReadProofs?:boolean}>("GET","register-settings"),set=s.ok?s.data:null;
 const text=Array.isArray(set?.settings)&&set.settings.some(x=>x?.key==="referral_form_consent_required"&&x.value===true)?NO_CONSENT_REFUSED:NO_CONSENT;
 const link=set?.mayReadProofs===true?{l:b("Record the consent","Enregistrer le consentement"),href:base+"referral-preparation?classic=1"}:undefined;
 return {...r,rows:r.rows.map(x=>lacks(x)?{...x,warning:{text,link}}:x)};
}});
export const REFERRALS:Connectors={
 rworklist:{may:{create:"referralCreate",act:{a0:"referralReview",a1:"referralClose"}},quick:["a0"],...hospitalChoices(withPatient(withCases(withIncoming({...DRAWN.rworklist,act:{a0:tell(()=>({kind:"RECEIVED"}))}},
  r=>["CLOSED"].includes(upper(r.status))||r.receiver_answer==="DECLINED"?"CLOSED":r.received_at||r.receiver_answer||upper(r.status)!=="SENT"?"PROGRESS":"NEW",
  r=>({f0:"",f1:"Incoming",f2:str(r.from_facility),f3:words(str(r.raised_urgency)||str(r.urgency)),f4:day(r.response_deadline)})),"rworklist",io,{patient:linkedPatient}),"f0"),"f2")},
 // Its page also shows the other hospital's answer and the follow-up.
 rprep:{...withFollowers(hospitalChoices(withPatient(withConsent(withCases(DRAWN.rprep,"rprep",io,{patient:linkedPatient})),"f0"),"f1"),["raccept","rfollow"],io),may:{create:"referralCreate",act:{a0:"referralSign",a1:"referralSend",a2:"referralCancel"}}},
 raccept:{may:{create:"referralReview",act:{a0:"referralReview",a1:"referralReview"}},actFields:(row,step)=>step==="a0"&&incoming(row)?ACCEPT:[],...withCases(withIncoming({...DRAWN.raccept,act:{a0:acceptIncoming,a1:tell(why=>({kind:"DECLINED",message:why}))}},
  r=>upper(r.status)==="REJECTED"||r.receiver_answer==="DECLINED"?"REJECTED":r.receiver_answer==="ACCEPTED"||["ACCEPTED","TRANSFERRED","ATTENDED"].includes(upper(r.status))?"OK":upper(r.status)==="SENT"?"PENDING":null,
  r=>({f0:(short(r.id)+" "+str(r.from_facility)).trim(),f1:"",f2:""})),"raccept",io)},
 rhandover:{...withPatient(withAmbulance(withCases(DRAWN.rhandover,"rhandover",io,{patient:linkedPatient})),"f0"),may:{create:"referralTransfer",act:{a0:"referralTransfer",a1:"referralAttend"}}},
 rfollow:{...sentChoices(withCases(DRAWN.rfollow,"rfollow",io)),may:{create:"referralAttend",act:{a0:"referralAttend",a1:"referralEscalate",a2:"referralAnswer",a3:"referralClose"}}},
};
