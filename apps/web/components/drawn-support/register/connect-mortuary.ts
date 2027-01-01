/**
 * Mortuary registers (drawing 16) joined to the mortuary service (operations proxy M27). Two sources, both kept:
 * - the drawn registers (V940, /M27/registers): intake, register (identification, police notice), custody moves, release review and the
 *   handover record, with every drawn step connected. Another person confirms a move only when the hospital asks for it (M27
 *   custody_move_second_person); a second person authorises or refuses a release (the service and the database refuse the asker and the checker). A handover is recorded only against an authorised release (REL-…), once.
 * - the evidence-based mortuary cases (V005-V211, /M27/cases), shown read-only alongside; their steps stay on the working screen.
 */
import {answerCode} from "../../../lib/answer-lost";
import {b,day as utcDay,getRows,short,str,upper} from "./connect-util";
import {clientIntents,requestIntent} from "../../../lib/uuid";
import {currencyCodeNow} from "../../../lib/facility-currency";
import {bff} from "../../../lib/clinical-bff";
import {readTwice} from "../../../lib/read-again.mjs";
import {facilityDayOf,facilityClock,facilityToday,facilityZone,showTime} from "../../../lib/facility-profile";
import {nameOf,staffNames} from "./staff-names";
import {ofBody,type BodyReads} from "./related";
import {facilityDayText,stateWords} from "./record-words";
import type {ActFn,ActResult,Bi,Choices,Connectors,Field,Input,ReadResult,RegRow} from "./types";

const PROXY="/api/operations/proxy/M27/";
/** The code of a save: when its answer was lost it may be saved, and the page must not say "Not saved" (lib/answer-lost.ts). */
const lost=(code:string)=>answerCode("operations","POST","",code);
const CASES=PROXY+"cases?limit=100";
const WHY:Bi=b("this row is an evidence-based mortuary case: its steps are signed by independently issued evidence on the working screen.",
 "cette ligne est un dossier de morgue fondé sur des preuves : ses étapes sont signées par des preuves délivrées, à l’écran de travail.");
type Rec=Record<string,unknown>;
/** The hospital day of a moment, so a body received near midnight shows the right day. */
const day=(v:unknown)=>str(v)?facilityDayOf(str(v))??utcDay(v):"";
type Kind="INTAKE"|"MOVE"|"RELEASE"|"HANDOVER";

function csrf(){
 if(typeof document==="undefined")return "";
 const pair=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return pair?decodeURIComponent(pair.split("=").slice(1).join("=")):"";
}
/** One command id per intent: a retry after a lost reply sends the same id, so the service makes no duplicate. */
async function send(route:string,body:Rec):Promise<ActResult>{
 const intent=requestIntent("POST","M27/"+route,body);
 try{
  const res=await fetch(PROXY+route,{method:"POST",credentials:"same-origin",cache:"no-store",
   headers:{Accept:"application/json","Content-Type":"application/json","x-synq-ops-csrf":csrf()},body:JSON.stringify({commandId:clientIntents.id(intent),...body})});
  clientIntents.settle(intent,res.status);
  if(res.ok)return {ok:true};
  let code="request_failed";try{const v=await res.json();if(v&&typeof v.error==="string")code=v.error;}catch{/* refusal with no body */}
  return {ok:false,error:lost(code),status:res.status};
 }catch{return {ok:false,error:lost("operations_unavailable"),status:0};}
}
const isReg=(row:RegRow)=>!!row.raw&&typeof row.raw==="object"&&"recordRef" in (row.raw as Rec);
/** One step of a drawn mortuary register. A case of the older workflow is refused here, because its steps belong to the working screen. */
const step=(action:string):ActFn=>async(row:RegRow,input:Input)=>{
 if(!isReg(row))return {ok:false,error:"mortuary_case_uses_working_screen",status:409};
 return send("registers/"+row.key+"/step",{expectedVersion:row.version,action,reason:str(input.why).trim()||null});
};
const fieldsOf=(r:Rec)=>(r.fields&&typeof r.fields==="object"?r.fields:{}) as Rec;
const regRow=(r:Rec,st:string,v:Record<string,string>):RegRow=>({id:str(r.recordRef),key:str(r.recordId),st,version:Number(r.version)||undefined,raw:r,
 at:str(r.createdAt)||null,v,log:[]});
const caseRow=(c:Rec,st:string,v:Record<string,string>):RegRow=>({id:short(c.caseId),key:str(c.caseId),st,version:Number(c.version)||undefined,raw:c,
 patientRef:str(c.decedentRef)||undefined,at:str(c.receivedAt)||null,v,log:[]});

const PAGE=200;
/** The service sends the newest 200 rows, bodies still held first: a full page may hide older ones, and that is said. */
const FULL=b("Only the latest 200 records are shown. Older ones are found by their number.","Seuls les 200 derniers dossiers sont affichés. Les plus anciens se trouvent par leur numéro.");
const PART_UNREAD=b("Part of this list could not be read, so records may be missing. Try again.","Une partie de cette liste n’a pas pu être lue : des dossiers peuvent manquer. Réessayez.");
async function registers(kind:Kind):Promise<ReadResult>{return getRows(PROXY+"registers?kind="+kind+"&limit="+PAGE,rows=>rows.map(r=>regRow(r,"",{})));}
/** The drawn rows of one register first, then the evidence-based cases (read-only). A part that cannot be read hides nothing else, and is said. */
async function both(kind:Kind,map:(r:Rec)=>RegRow|null,cases:((c:Rec,s:string)=>RegRow|null)|null):Promise<ReadResult>{
 const reg=await registers(kind);
 const rows:RegRow[]=[];let more=reg.phase==="ready"&&!!reg.cut,part=reg.phase!=="ready"&&reg.phase!=="denied";
 if(reg.phase==="ready")for(const x of reg.rows){const m=map(x.raw as Rec);if(m)rows.push(m);}
 if(cases){
  const c=await getRows(CASES,list=>list.map(x=>cases(x,upper(x.state))).filter((x):x is RegRow=>!!x));
  if(c.phase==="ready"){rows.push(...c.rows);more||=!!c.cut;}
  else if(reg.phase!=="ready")return reg;
  else part=c.phase!=="denied";
 }else if(reg.phase!=="ready")return reg;
 return {phase:"ready",rows,...(part?{warn:PART_UNREAD}:reg.phase==="ready"&&reg.rows.length>=PAGE?{warn:FULL}:{}),...(more||part?{cut:true}:{})};
}
const SEX:Record<string,string>={MALE:"Male",FEMALE:"Female"};
const IDENT=["IDENTIFIED","STORED","RELEASE_REVIEWED","RELEASE_AUTHORIZED","RELEASED"];
/** One record opened by its address (drawn record pages 16-S044..S047): the same state and fields as its row in the list, never a blank page. */
const oneWith=(map:(r:Rec)=>RegRow|null)=>async(key:string):Promise<RegRow|null>=>{
 try{const res=await fetch(PROXY+"registers/"+encodeURIComponent(key),{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
  return res.ok?map(await res.json() as Rec):null;}catch{return null;}
};
const WHAT:Record<string,Bi>={RECORDED:b("Recorded","Enregistré"),RECEIVE:b("Body received","Corps réceptionné"),REFUSE:b("Refused","Refusé"),
 IDENTIFY:b("Identification recorded","Identification enregistrée"),POLICE_NOTIFIED:b("Police notified","Police informée"),CONFIRM:b("Receiver confirmed","Le receveur a confirmé"),
 CHECK:b("Documents checked","Pièces vérifiées"),AUTHORISE:b("Release authorised by a second person","Sortie autorisée par une seconde personne"),SIGN:b("Handover signed","Remise signée")};
/** Details and history of a register record. When they cannot be read nothing is shown for them, and the record itself stays. */
const detail=async(row:RegRow)=>{
 if(!isReg(row))return {};
 try{const res=await fetch(PROXY+"registers/"+row.key+"/history",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
  if(!res.ok)return null;
  const l=await res.json() as Rec[],names=await staffNames();
  const r=row.raw as Rec;
  const extra:[Bi,string][]=[];
  const cur=currencyCodeNow()??"";
  if(str(r.storagePlace))extra.push([b("Storage place","Case"),str(r.storagePlace)]);
  if(r.daysHeld!=null)extra.push([b("Days held","Jours de conservation"),str(r.daysHeld)]);
  if(r.feesOwed!=null)extra.push([b("Storage fees owed","Frais de conservation dus"),[str(r.feesOwed),cur].join(" ").trim()]);
  if(str(r.deathConfirmationRef))extra.push([b("Death confirmation (clinical)","Constat de décès (clinique)"),short(r.deathConfirmationRef)]);
  if(r.dailyStorageFee!=null)extra.push([b("Daily storage fee","Frais journaliers"),[str(r.dailyStorageFee),currencyCodeNow()??""].join(" ").trim()]);
  if(str(r.decisionReason))extra.push([b("Reason","Motif"),str(r.decisionReason)]);
  if(str(r.policeNotifiedAt))extra.push([b("Police notified","Police informée"),showTime(str(r.policeNotifiedAt))]);
  return {log:l.map(e=>({at:str(e.occurredAt)||null,by:nameOf(names,str(e.actorId)),what:WHAT[upper(e.action)]??b(str(e.action),str(e.action))})),extra};
 }catch{return null;}
};
/** The page of a body also shows its moves, its release and its handover, from the registers this person may read. */
const bodyDetail=async(row:RegRow)=>{
 if(!isReg(row))return {};
 const [own,MOVE,RELEASE,HANDOVER]=await Promise.all([detail(row),...(["MOVE","RELEASE","HANDOVER"] as const).map(registers)] as const);
 return own&&{...own,related:ofBody(row,{MOVE,RELEASE,HANDOVER} as BodyReads,stateWords,facilityDayText)};
};
/**
 * The clinical death confirmation (clinical-core V518, read through the clinical BFF "beds" death-confirmations register, the last 90 days)
 * that the drawn "Death certificate number" names: its first 8 characters or the full id. An external certificate number (not a clinical
 * reference) is kept as written with no link (null). A clinical-looking reference that the register does not hold is refused ("none").
 */
async function deathConfirmation(written:string):Promise<string|null|"none"|"unread">{
 const w=written.trim().toLowerCase();
 if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?$/.test(w))return null;
 // The mortuary's own list first: the full register also shows the causes of death, and the attendant has no right to it (every release was refused).
 const find=async(route:string)=>{const r=await readTwice(()=>bff<{items?:Rec[]}>("beds","GET",route));
  return r.ok?{status:200,hit:(r.data.items??[]).filter(x=>str(x.confirmationId).toLowerCase().startsWith(w)).map(x=>str(x.confirmationId))}:{status:r.status,hit:[]};};
 const sent=await find("death-confirmations/sent-to-mortuary");
 if(sent.hit.length)return sent.hit.length===1?sent.hit[0]:"none";
 const all=await find("death-confirmations");
 if(all.status===200)return all.hit.length===1?all.hit[0]:"none";
 // Not in the list this person may read, and the full register is not theirs: no signed death was found.
 // Otherwise a list could not be read: the release is not saved without its link, and the person is told so.
 return sent.status===200&&all.status===403?"none":"unread";
}
const base="/workforce/mortuary/";
const regMap=(r:Rec)=>regRow(r,upper(r.status)!=="DONE"?upper(r.status):str(r.handedOverAt)?"DONE":upper(r.identification)==="IDENTIFIED"?"OK":"PROGRESS",
 {f0:str(r.identifiedName)||f(r,"name"),f1:str(r.recordRef),f2:day(r.createdAt),f3:str(r.storagePlace),f4:upper(r.identification)==="IDENTIFIED"?"Identified":"Unidentified"});
/** Launch test MO1: the day the body came, and what the death paper says. Asked after the drawn fields; the service keeps them with the intake. */
const INTAKE_MORE:Field[]=[
 {k:"dateReceived",l:b("Date received","Date de réception"),t:"date",r:true},
 {k:"dateOfDeath",l:b("Date of death","Date du décès"),t:"date",r:false},
 {k:"timeOfDeath",l:b("Time of death","Heure du décès"),t:"time",r:false},
 {k:"causeOfDeath",l:b("Cause of death, as written on the death paper","Cause du décès, telle qu’écrite sur le document de décès"),t:"text",r:false}];
/** Shown on the record and on its paper, only where something was written. */
const intakeFacts=(r:Rec):[Bi,string][]=>INTAKE_MORE.map(x=>[x.l,x.t==="date"&&f(r,x.k)?facilityDayText(f(r,x.k)):f(r,x.k)] as [Bi,string]).filter(x=>x[1]);
const intakeMap=(r:Rec):RegRow=>({...regRow(r,upper(r.status),{f0:f(r,"name"),f1:SEX[f(r,"sex")]??"",f2:f(r,"from"),f3:f(r,"authorisingDocument"),f4:f(r,"belongings"),
 f5:f(r,"identityEvidence"),f6:f(r,"timeReceived")}),facts:intakeFacts(r)});
const moveMap=(r:Rec):RegRow=>({...regRow(r,upper(r.status),{f0:f(r,"name"),f1:f(r,"from"),f2:f(r,"to"),f3:f(r,"sealNumber"),f4:f(r,"condition")}),onePerson:r.secondPersonRequired===false});
/** Release of a body nobody could identify: only by this reason, which the second person reads before they authorise. */
const UNIDENTIFIED:Field={k:"unidentifiedReason",l:b("Body not identified: why it may leave (only then)","Corps non identifié : pourquoi il peut sortir (dans ce cas seulement)"),t:"area",r:false};
const releaseMap=(r:Rec):RegRow=>({officeDecides:r.directorDecides===true,onePerson:r.secondPersonRequired===false,...regRow(r,upper(r.status),{f0:f(r,"name"),f1:f(r,"claimant"),f2:f(r,"relationship"),f3:f(r,"claimantDocument"),f4:f(r,"deathCertificateNumber"),
 f5:f(r,"policeClearance"),f6:f(r,"feesReceipt")}),
 ...(f(r,"unidentifiedReason")?{mark:b("Not identified","Non identifié")}:{}),
 facts:[...(str(r.intakeRef)?[[b("Mortuary number","Numéro de morgue"),str(r.intakeRef)] as [Bi,string]]:[]),
  ...(f(r,"unidentifiedReason")?[[b("Not identified: why it may leave","Non identifié : pourquoi il peut sortir"),f(r,"unidentifiedReason")] as [Bi,string]]:[])]});
const handoverMap=(r:Rec)=>regRow(r,upper(r.status),{f0:f(r,"name"),f1:f(r,"releaseReference"),f2:f(r,"recipient"),f3:f(r,"belongingsReturned"),f4:f(r,"witness"),f5:f(r,"time")});
const f=(r:Rec,k:string)=>str(fieldsOf(r)[k]);
/** Bodies the doctors sent (clinical V1164) that no intake names yet. They show first, as New; an unreadable list is said above the register and hides nothing. */
const deathRef=(id:unknown)=>"Death record "+str(id).slice(0,8).toUpperCase();
const EXPECTED_MORE=b("More bodies are expected than this list shows. Receive these first.","Plus de corps sont attendus que cette liste n’en montre. Réceptionnez d’abord ceux-ci.");
const EXPECTED_UNREAD=b("The list of expected bodies could not be read. Try again.","La liste des corps attendus n’a pas pu être lue. Réessayez.");
async function expected(known:RegRow[]):Promise<{rows:RegRow[];more:boolean}|null>{
 const r=await readTwice(()=>bff<{items?:Rec[];notShown?:number}>("beds","GET","death-confirmations/sent-to-mortuary"));
 // A job without the right to this list is told nothing: it is not a fault, and trying again would not help.
 if(!r.ok)return r.status===403?{rows:[],more:false}:null;
 const named=known.map(x=>(x.v.f3??"").toUpperCase());
 const rows=(r.data.items??[]).filter(x=>!named.some(n=>n.includes(str(x.confirmationId).slice(0,8).toUpperCase()))).map((x):RegRow=>({
  id:str(x.confirmationId).slice(0,8).toUpperCase(),key:str(x.confirmationId),st:"NEW",raw:{expected:true,...x},patientRef:str(x.patientId)||undefined,at:str(x.confirmedAt)||null,
  v:{f0:"",f1:SEX[upper(x.sex)]??"",f2:str(x.ward),f3:deathRef(x.confirmationId),f4:x.belongingsListed?"Listed by the ward":"",f5:"",f6:""},log:[]}));
 return {rows,more:Number(r.data.notShown)>0};
}
const isExpected=(row:RegRow)=>!!row.raw&&typeof row.raw==="object"&&(row.raw as Rec).expected===true;
/** Receive the body: an expected one is first written in the register (its command id is the death confirmation, so a retry makes no second one). */
/** A sex the hospital has not recorded is entered by the attendant from the examination of the body; the intake record keeps it under their name. */
const SEX_SEEN:Field={k:"sexSeen",l:b("Sex, from the examination of the body","Sexe, d’après l’examen du corps"),t:"select",r:true,o:[{v:"MALE",l:b("Male","Masculin")},{v:"FEMALE",l:b("Female","Féminin")}]};
/** Receives a body into the mortuary. For one announced by a ward, the signed death confirmation gives the document and origin; the sex must be known
 * before the body is received. */
const receive:ActFn=async(row,input,ctx)=>{
 if(!isExpected(row))return step("RECEIVE")(row,input,ctx);
 const x=row.raw as Rec,sex=upper(x.sex)||upper(input.sexSeen);
 if(sex!=="MALE"&&sex!=="FEMALE")return {ok:false,error:"sex_not_recorded",status:422};
 const who=await bff<{legalName:string|null}>("registry","GET","read/"+str(x.patientId)),name=who.ok?str(who.data.legalName).trim():"";
 // The hospital's clock, not the device's: HH:MM as the register expects.
 const zone=facilityZone(),time=new Intl.DateTimeFormat("en-GB",{hour:"2-digit",minute:"2-digit",hourCycle:"h23",...(zone?{timeZone:zone}:{})}).format(new Date());
 const fields:Record<string,string>={sex,from:str(x.ward)||"Hospital",authorisingDocument:deathRef(x.confirmationId),
  belongings:x.belongingsListed?"Listed by the ward":"Not listed by the ward",timeReceived:time,dateReceived:facilityToday(),...(name?{name,identityEvidence:"Hospital record "+str(x.recordNumber)}:{})};
 let made:Rec;
 try{
  const res=await fetch(PROXY+"registers",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json","Content-Type":"application/json","x-synq-ops-csrf":csrf()},
   body:JSON.stringify({commandId:str(x.confirmationId),kind:"INTAKE",fields})});
  const v=await res.json() as Rec;
  if(!res.ok)return {ok:false,error:lost(str(v.error)||"request_failed"),status:res.status};
  made=v;
 }catch{return {ok:false,error:lost("operations_unavailable"),status:0};}
 if(upper(made.status)==="DONE")return {ok:true};
 return send("registers/"+str(made.recordId)+"/step",{expectedVersion:Number(made.version),action:"RECEIVE",reason:null});
};

/** The hospital's time now, as the time field expects it (HH:MM). */
const timeNow=()=>facilityClock(new Date());
/** A body received and still here. "say" is what the name field needs so that the service finds exactly this body: its name, or its mortuary number when
 * nobody could name it or two bodies here bear the same name. */
type Body={say:string;ref:string;key:string;place:string;at:string|null};
/** null: the register could not be read; the name is then written, and the service still refuses a body it cannot match. */
async function bodiesHere():Promise<Body[]|null>{
 const r=await registers("INTAKE");if(r.phase!=="ready")return null;
 const here=r.rows.map(x=>x.raw as Rec).filter(x=>upper(x.status)==="DONE"&&!str(x.handedOverAt));
 const name=(x:Rec)=>(str(x.identifiedName)||f(x,"name")).trim(),same=(x:Rec)=>here.filter(y=>name(y).toLowerCase()===name(x).toLowerCase()).length;
 return here.map(x=>({say:name(x)&&same(x)===1?name(x):str(x.recordRef),ref:str(x.recordRef),key:str(x.recordId),place:str(x.storagePlace),at:str(x.createdAt)||null}));
}
const bodyChoice=(l:Body[]|null):Choices[string]=>({list:l?.map(x=>{const t=[x.ref,x.place].filter(Boolean).join(" · ");return {v:x.say,l:b(t,t)};})??null,
 other:b("No body here has this name. Choose from the list, or write the mortuary number.","Aucun corps présent ne porte ce nom. Choisissez dans la liste, ou écrivez le numéro de morgue."),
 unread:b("The mortuary register could not be read. Write the name, or the mortuary number.","Le registre de la morgue n’a pas pu être lu. Écrivez le nom, ou le numéro de morgue.")});
/** A line that waits for its form: it is not a record yet, so no step is offered on it, only the form that starts with what is known. */
const isWaiting=(row:RegRow)=>(row.raw as Rec|null|undefined)?.waiting===true;
const waitingRow=(key:string,id:string,at:string|null,v:Record<string,string>):RegRow=>({id,key,st:"NEW",raw:{waiting:true},at,v,log:[]});

/** Who the body is and how that was proved: the release later asks for both. */
const IDENTITY:Field[]=[{k:"identifiedName",l:b("Name of the deceased","Nom du défunt"),t:"text",r:true},
 {k:"identityEvidence",l:b("How the identity was confirmed (document, family member)","Comment l’identité a été confirmée (pièce, membre de la famille)"),t:"text",r:true}];
const identify:ActFn=async(row,input)=>isReg(row)?send("registers/"+row.key+"/step",{expectedVersion:row.version,action:"IDENTIFY",reason:null,
 name:str(input.identifiedName).trim(),identityEvidence:str(input.identityEvidence).trim()}):{ok:false,error:"mortuary_case_uses_working_screen",status:409};
export const MORTUARY:Connectors={
 register:{reasonAct:WHY,classic:base+"mortuary-register?classic=1",detail:bodyDetail,one:oneWith(regMap),
  rights:{act:{a0:"m27:identify",a1:"m27:review"}},
  act:{a0:identify,a1:step("POLICE_NOTIFIED")},
  actFields:(row,id)=>id==="a0"&&isReg(row)?IDENTITY:[],
  read:()=>both("INTAKE",r=>upper(r.status)!=="DONE"?null:regMap(r),
   (c,s)=>caseRow(c,s==="RECEIVED"?"PROGRESS":s==="RELEASED"?"DONE":"OK",{f0:"",f1:short(c.caseId),f2:day(c.receivedAt),f3:str(c.currentStorage),f4:IDENT.includes(s)?"Identified":"Unidentified"}))},
 mintake:{reasonAct:WHY,classic:base+"mortuary-intake?classic=1",detail,one:oneWith(intakeMap),
  rights:{create:"m27:intake",act:{a0:"m27:intake",a1:"m27:intake"}},
  act:{a0:receive,a1:step("REFUSE")},
  actFields:(row,id)=>id==="a0"&&isExpected(row)&&!SEX[upper((row.raw as Rec).sex)]?[SEX_SEEN]:[],
  createFields:INTAKE_MORE,
  start:()=>({f6:timeNow(),dateReceived:facilityToday()}),
  create:async(i:Input)=>{
   const got=str(i.dateReceived).trim(),died=str(i.dateOfDeath).trim(),at=str(i.timeOfDeath).trim();
   // Said here in plain words; the service refuses the same two things.
   if(at&&!died)return {ok:false,error:"death_time_without_day",status:422};
   if(died&&got&&died>got)return {ok:false,error:"death_after_received",status:422};
   return send("registers",{kind:"INTAKE",fields:{name:str(i.f0).trim(),sex:upper(i.f1),from:str(i.f2).trim(),authorisingDocument:str(i.f3).trim(),
    belongings:str(i.f4).trim(),identityEvidence:str(i.f5).trim(),timeReceived:str(i.f6).trim(),dateReceived:got,dateOfDeath:died,timeOfDeath:at,causeOfDeath:str(i.causeOfDeath).trim()}});
  },
  read:async()=>{
   const all=await both("INTAKE",intakeMap,
    c=>caseRow(c,"DONE",{f0:"",f1:"",f2:str(c.originatingUnitRef),f3:"",f4:"",f5:"",f6:day(c.receivedAt)}));
   if(all.phase!=="ready")return all;
   const due=await expected(all.rows);
   return due?{...all,rows:[...due.rows,...all.rows],...(due.more?{warn:all.warn??EXPECTED_MORE,cut:true}:{})}:{...all,warn:EXPECTED_UNREAD,cut:true};
  }},
 storage:{reasonAct:WHY,classic:base+"storage-and-custody-transfer?classic=1",detail,one:oneWith(moveMap),
  rights:{create:"m27:transfer",act:{a0:"m27:custody_receive"}},
  act:{a0:step("CONFIRM")},
  create:(i:Input)=>send("registers",{kind:"MOVE",fields:{name:str(i.f0).trim(),from:str(i.f1).trim(),to:str(i.f2).trim(),sealNumber:str(i.f3).trim(),condition:str(i.f4).trim()}}),
  // Bodies received that have no storage place yet stand first: "Move a body" then starts with the body, and with where it is when that is known.
  read:async()=>{
   const [all,here]=await Promise.all([both("MOVE",moveMap,
    (c,s)=>["IDENTIFIED","STORED"].includes(s)?caseRow(c,s==="IDENTIFIED"?"PENDING":"DONE",{f0:"",f1:"",f2:str(c.currentStorage),f3:str(c.belongingsSealRef),f4:""}):null),bodiesHere()]);
   if(all.phase!=="ready")return all;
   const moving=new Set(all.rows.filter(x=>x.st==="PENDING").map(x=>str((x.raw as Rec).intakeRef)));
   const due=(here??[]).filter(x=>!x.place&&!moving.has(x.ref));
   return {...all,rows:[...due.map(x=>waitingRow(x.key,x.ref,x.at,{f0:x.say,f1:"",f2:"",f3:"",f4:""})),...all.rows],
    ctx:{choices:{f0:bodyChoice(here)},fill:Object.fromEntries(due.map(x=>[x.key,{f0:x.say}]))}};
  }},
 release:{reasonAct:WHY,classic:base+"decedent-release-review?classic=1",detail,one:oneWith(releaseMap),
  rights:{create:"m27:review",act:{a0:"m27:review",a1:"m27:authorize",a2:"m27:authorize"}},
  // Nobody may authorise this release: the hospital director, who otherwise only reads here, decides it. The service says so for each release.
  office:{right:"gov:director",steps:["a1","a2"]},
  createFields:[UNIDENTIFIED],
  act:{a0:step("CHECK"),a1:step("AUTHORISE"),a2:step("REFUSE")},
  create:async(i:Input)=>{
   const dc=await deathConfirmation(str(i.f4));
   if(dc==="none")return {ok:false,error:"death_confirmation_not_found",status:422};
   if(dc==="unread")return {ok:false,error:"death_confirmation_unavailable",status:503};
   return send("registers",{kind:"RELEASE",deathConfirmationRef:dc,fields:{name:str(i.f0).trim(),claimant:str(i.f1).trim(),relationship:str(i.f2).trim(),claimantDocument:str(i.f3).trim(),
   deathCertificateNumber:str(i.f4).trim(),policeClearance:str(i.f5).trim(),feesReceipt:str(i.f6).trim(),
   ...(str(i.unidentifiedReason).trim()?{unidentifiedReason:str(i.unidentifiedReason).trim()}:{})}});
  },
  read:async()=>{
   const [all,here]=await Promise.all([both("RELEASE",releaseMap,
    (c,s)=>["RELEASE_REVIEWED","RELEASE_AUTHORIZED"].includes(s)?caseRow(c,s==="RELEASE_REVIEWED"?"PROGRESS":"OK",{f0:"",f1:"",f2:"",f3:"",f4:"",f5:"",f6:""}):null),bodiesHere()]);
   return all.phase==="ready"?{...all,ctx:{choices:{f0:bodyChoice(here)}}}:all;
  }},
 handover:{reasonAct:WHY,classic:base+"decedent-handover-record?classic=1",detail,one:oneWith(handoverMap),
  rights:{create:"m27:handover",act:{a0:"m27:handover"}},
  act:{a0:step("SIGN")},
  offers:row=>!isWaiting(row),
  start:()=>({f5:timeNow()}),
  create:(i:Input)=>send("registers",{kind:"HANDOVER",fields:{name:str(i.f0).trim(),releaseReference:str(i.f1).trim().toUpperCase(),recipient:str(i.f2).trim(),
   belongingsReturned:str(i.f3).trim(),witness:str(i.f4).trim(),time:str(i.f5).trim()}}),
  // Authorised releases whose body is still here stand first: the form starts with the body and the release. Who takes the body, what is returned and the
  // witness are always written at the handover; the authorised claimant is shown beside the line to compare.
  read:async()=>{
   const [all,rel]=await Promise.all([both("HANDOVER",handoverMap,
    (c,s)=>["RELEASE_AUTHORIZED","RELEASED"].includes(s)?caseRow(c,s==="RELEASED"?"DONE":"NEW",{f0:"",f1:"",f2:"",f3:"",f4:"",f5:""}):null),registers("RELEASE")]);
   // The releases could not be read: a body ready to leave may be missing from the top of the list, and that is said.
   if(all.phase!=="ready"||rel.phase!=="ready")return all.phase==="ready"&&rel.phase!=="denied"?{...all,warn:PART_UNREAD,cut:true}:all;
   const used=new Set(all.rows.map(x=>x.v.f1));
   const due=rel.rows.map(x=>x.raw as Rec).filter(x=>upper(x.status)==="OK"&&!used.has(str(x.recordRef)));
   return {...all,rows:[...due.map((x):RegRow=>({...waitingRow(str(x.recordId),str(x.recordRef),str(x.updatedAt)||null,{f0:f(x,"name"),f1:str(x.recordRef),f2:"",f3:"",f4:"",f5:""}),
     facts:[[b("Authorised claimant","Demandeur autorisé"),[f(x,"claimant"),f(x,"relationship")].filter(Boolean).join(" · ")]]})),...all.rows],
    ctx:{fill:Object.fromEntries(due.map(x=>[str(x.recordId),{f0:f(x,"name"),f1:str(x.recordRef)}]))}};
  }},
};
