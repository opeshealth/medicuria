/**
 * What each register of drawing 18 reads and which steps its service accepts. Reads and steps use the calls the existing workbenches use
 * (lib/nutrition/client, lib/specialty/client, lib/analytics/client, lib/statistics, the operations items proxy). A register or a step with no
 * service call yet has no entry: the screen then says "Not connected" with the reason written here. No row or value is invented.
 */
import {patientNumber,shownPatientNumber} from "../../lib/registry/patient-number.mjs";
import {call as nutrition,dietProblem,validCodes,wardDietRequest,type AwaitingMeal,type Incident,type Order,type Page,type Batch,type Tray,type WorklistRow,type AuditEvent,type Result as NResult} from "../../lib/nutrition/client";
import {allergenName,allergyWords,codesOfWords,excludedOf,recordedAllergies,type Recorded} from "../../lib/nutrition/allergens";
import {call as analytics,type Result as AResult} from "../../lib/analytics/client";
import {api as specialty,sessionMarker,type CommandAttempt,type Config as SpecConfig,type Row as SpecRow} from "../../lib/specialty/client";
import {bff} from "../../lib/clinical-bff";
import {call as hr} from "../../lib/hr/client";
import {loadArea} from "../../lib/statistics/client";
import {displayValue} from "../../lib/statistics/table.mjs";
import {dictionaries as statWords} from "../statistics/i18n";
import {facilityClock,facilityCurrencyCode,facilityDayOf,facilityInstant,facilityToday} from "../../lib/facility-profile";
import {codesFrom,readSettings} from "../../lib/settings/client";
import {stateLabel} from "../../lib/clinical/server-message";
import {equipmentState,faultOf,joined,pairOf,portionCount,said,specialDiets} from "../../lib/support-clinics/words-18";
import {closingStop,episodeLines,offlineFirst,plannedVisits,visitLabel,wristbandPatient,type Episode} from "../../lib/support-clinics/steps";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {setupWords} from "../../lib/support-clinics/setup-words";
import {bi,lg} from "./register/text";
import {codeWords,day,fail,failed,hhmm,http,itemsOf,short,str} from "./register/http";
import type {ActDef,ActResult,Both,Conn,Conns,Env,FieldDef,GoTo,ListResult,LogLine,Part,Row,Values} from "./register/types";
import {historyLines,machineParts,plainName,repairParts,type AssetHistory,type ProfileFacts} from "../../lib/support-clinics/equipment-profile";
import {batchParts,patientParts,trayHistory,trayParts,type PatientFile} from "../../lib/support-clinics/kitchen-file";
import {currencyDigits} from "../../lib/currency-words";
import {parseMajor} from "../../lib/billing-and-cashier/format";

const b=(en:string,fr:string):Both=>[en,fr];
/** The earlier nutrition screens open on their own (DrawnWithDetailed), so a link to one names that view. */
const detailed=(id:string)=>{const at=link(id);return at&&at+"?view=detailed";};
const link=(id:string)=>{try{return screenPath(id);}catch{return undefined;}};
function nFail(r:Extract<NResult<unknown>,{ok:false}>|Extract<AResult<unknown>,{ok:false}>):ListResult{
 const code=r.code;
 if(r.status===401)return {ok:false,phase:"login"};
 if(r.status===403||r.status===404)return {ok:false,phase:"denied"};
 if(r.kind==="notconfigured"||(r.status===503&&/not_authorized|not_enabled|gate/.test(code)))return {ok:false,phase:"off"};
 return {ok:false,phase:"unavailable",...(setupWords(code)?{why:[setupWords(code)!.en,setupWords(code)!.fr] as Both}:{})};
}
const act=(r:NResult<unknown>|AResult<unknown>):ActResult=>r.ok?{ok:true}:{ok:false,status:r.status,error:r.code||"request_failed",...("details" in r&&r.details?.length?{details:r.details}:{})};
/** A refusal decided before anything is sent (a choice that is no longer offered, a missing value). Nothing reaches the service. */
const bad=(error:string):ActResult=>({ok:false,status:400,error});
/** A second command of the same step (for example dispatch before deliver) gets its own key, derived from the step's key: a retry after a lost
 * reply sends the same two keys again, so the service replays both and nothing is done twice. */
const sub=(key:string,n:number)=>key.slice(0,-1)+((parseInt(key.slice(-1),16)+n)%16).toString(16);
const fd=(k:string,en:string,fr:string,type:FieldDef["type"],req=true,opts:readonly (readonly [string,string])[]=[]):FieldDef=>({k,en,fr,type,opts,req});
/** The same field with its usual answer already written (free to change), or put behind "More details". */
const usual=(f:FieldDef,init:FieldDef["init"]):FieldDef=>({...f,init});
const later=(f:FieldDef):FieldDef=>({...f,later:true});
/** The service's own codes as choices, shown as words; back() turns the chosen words into the code again. */
const words=(codes:readonly string[],group="")=>codes.map(c=>[codeWords(c),group?pairOf(group,c)[1]:codeWords(c)] as const);
const back=(v:string|undefined,codes:readonly string[])=>codes.find(c=>codeWords(c)===v)??"";
const upper=(v:string|undefined)=>(v??"").trim().toUpperCase();
const trim=(v:string|undefined)=>(v??"").trim();
/** A day and a time on the hospital clock, as the instant the service stores, whatever the clock of this device says. */
const instant=(d:string|undefined,t="00:00")=>{const at=/^\d{4}-\d{2}-\d{2}$/.test(d??"")?facilityInstant(d!,/^\d{2}:\d{2}/.test(t)?t.slice(0,5):"00:00"):null;if(at)return at;const x=new Date((d??"")+"T"+(t||"00:00"));return Number.isNaN(x.getTime())?"":x.toISOString();};
/** People of the staff directory who have an account, by the label shown in a choice. */
const staffPick=new Map<string,string>();
async function staffChoices(signal?:AbortSignal,only?:ReadonlySet<string>):Promise<(readonly [string,string])[]|null>{
 const r=await hr<{items:{userRef:string|null;displayName:string;role:string;left?:boolean}[]}>("GET","staff-directory",{signal});
 if(!r.ok||!Array.isArray(r.data?.items))return null;
 staffPick.clear();
 for(const x of r.data.items)if(x.userRef&&x.left!==true&&(!only||only.has(x.userRef)))staffPick.set([x.displayName,x.role].filter(Boolean).join(" · "),x.userRef);
 return [...staffPick.keys()].map(x=>[x,x] as const);
}

/** The signed-in person as written in those choices: usually the clinician who enrols. Empty when unknown, and the question is then asked. */
async function myChoice(signal?:AbortSignal):Promise<string>{
 const [me,all]=await Promise.all([hr<{employment?:{id?:string}|null}>("GET","me/profile",{signal}),hr<{items:{id?:string;userRef:string|null;displayName:string;role:string}[]}>("GET","staff-directory",{signal})]);
 const id=me.ok?me.data?.employment?.id:undefined,mine=id&&all.ok&&Array.isArray(all.data?.items)?all.data.items.find(x=>x.id===id&&x.userRef):undefined;
 return mine?[mine.displayName,mine.role].filter(Boolean).join(" · "):"";
}

/** Names of colleagues by account, read at most every five minutes: a register shows who did it, never the reference of an account. */
const staffNames=new Map<string,string>();
let staffRead=0;
async function readStaffNames(signal?:AbortSignal):Promise<void>{
 if(Date.now()-staffRead<300000)return;
 const r=await hr<{items:{id?:string;userRef:string|null;displayName:string}[]}>("GET","staff-directory",{signal});
 if(!r.ok||!Array.isArray(r.data?.items))return;
 staffNames.clear();staffRead=Date.now();
 for(const x of r.data.items)for(const ref of [x.userRef,x.id])if(ref)staffNames.set(ref,x.displayName);
}
const colleague=(ref:unknown):string=>str(ref)?staffNames.get(str(ref))??bi("Staff member","Membre du personnel"):"";

/* ---------- nutrition (M26) ---------- */
const NUT_WHY=b("The nutrition service did not give this list.","Le service de nutrition n'a pas fourni cette liste.");
const ORDER_STATE:Record<string,string>={PRESCRIBED:"PENDING",APPROVED:"ACTIVE",SUPERSEDED:"CLOSED",EXPIRED:"CLOSED",CANCELLED:"REJECTED",REVOKED:"REJECTED"};
const BATCH_STATE:Record<string,string>={DRAFT:"NEW",RELEASED:"PROGRESS",PREPARED:"READY",DISPATCH_APPROVED:"DONE",CANCELLED:"REJECTED"};
const TRAY_STATE:Record<string,string>={LOADED:"NEW",IN_TRANSIT:"NEW",DELIVERED:"DONE",ACKNOWLEDGED:"DONE",EXCEPTION:"ALERT",RETURNED:"REJECTED"};
const INC_STATE:Record<string,string>={OPEN:"OPEN",ESCALATED:"ALERT",RESOLVED:"DONE"};

/** A list of the nutrition service, a hundred lines at a time; the total is the service's own. */
async function nutList<T>(path:string,query:Record<string,string|number>,map:(x:T)=>Row,{signal,more=1}:Env,first?:(signal?:AbortSignal)=>Promise<void>):Promise<ListResult>{
 const rows:Row[]=[],seen=new Set<string>();let total=0;
 await Promise.all([readStaffNames(signal),first?.(signal)]);
 for(let page=0;page<more;page++){
  const r=await nutrition<Page<T>|T[]>("GET",path,{query:{...query,page},signal});
  if(!r.ok)return nFail(r);
  const items=Array.isArray(r.data)?r.data:r.data?.items;
  if(!Array.isArray(items))return {ok:false,phase:"unavailable"};
  // A line that moved to the next page meanwhile is shown once.
  for(const x of items.map(map))if(!seen.has(x.id)){seen.add(x.id);rows.push(x);}
  total=Array.isArray(r.data)?items.length:r.data.total;
  if(!((page+1)*100<total))return {ok:true,rows};
 }
 return {ok:true,rows,cut:"more",total};
}
/** How the pages of the kitchen write a day, a moment and a colleague. */
const kitchenSay={day:(v:string)=>dayShown(v),at:(v:string|null)=>v?[dayShown(facilityDayOf(v)),hhmm(v)].join(" "):"",name:colleague};
/** One record of the nutrition service as it is now; null when it could not be read. */
async function nutOne<T>(path:string,signal?:AbortSignal):Promise<T|null>{const [r]=await Promise.all([nutrition<T>("GET",path,{signal}),readStaffNames(signal)]);return r.ok?r.data:null;}
/** Patients whose own page showed an order that waits for approval: the worklist names approved orders only. */
const orderWaits=new Set<string>();
const patients:Conn={
 settled:["ACTIVE"],
 /** The patient's own orders, fasting and meals, from the same service. */
 parts:async(row,{signal})=>{const x=await nutOne<PatientFile>("worklist/"+encodeURIComponent(row.id),signal);
  if(x?.orders?.some(o=>o.status==="PRESCRIBED"))orderWaits.add(row.id);else if(x)orderWaits.delete(row.id);
  return x&&patientParts(x,kitchenSay);},
 /** A patient without a diet order needs one; the order he has, or one that waits for approval (a second is refused), is opened from the list of his orders. */
 goTo:row=>{const w=fastRaw.get(row.id);return w&&!w.orderId&&!orderWaits.has(row.id)?[{label:b("New diet order","Nouvelle prescription"),icon:"plus",screen:"orders",about:row.id}]:[];},
 why:NUT_WHY,actWhy:b("Fasting sent by the clinical record is changed in the clinical record; only a ward entry is updated here.","Le jeûne transmis par le dossier clinique se modifie dans le dossier clinique ; seule une saisie du service se modifie ici."),
 link:detailed("M26-S01"),
 /** Add: a ward fasting entry the clinical feed has not sent yet, for an admitted patient of the worklist. The diet itself is a diet order. */
 createFields:async env=>{
  const who=await worklistChoices(env.signal);
  if(!who)return null;
  return [
   fd("f0","Patient record","Dossier","select",true,who),
   fd("f4","Reason for fasting (for example: before surgery)","Motif du jeûne (par exemple : avant une opération)","text",true),
   fd("from","Fasting from","Jeûne à partir du","date",true),fd("fromTime","Time","Heure","time",true),
   fd("until","Fasting until (optional)","Jeûne jusqu'au (facultatif)","date",false),fd("untilTime","Time","Heure","time",false),
  ];
 },
 create:async(v,key)=>{
  const w=wardPatients.get(v.f0??"");
  if(!w)return bad("patient_required");
  const reason=code(v.f4??""),startsAt=instant(v.from,v.fromTime),endsAt=trim(v.until)?instant(v.until,v.untilTime):"";
  if(reason.length<2||!startsAt||(trim(v.until)&&!endsAt))return bad("invalid_fasting_instruction");
  return act(await nutrition("POST","fasting",{key,body:{patientRef:w.patientRef,reasonCode:reason,startsAt,endsAt:endsAt||null}}));
 },
 actFields:{a0:[fd("code","Reason for fasting","Motif du jeûne","text",true),fd("until","Fasting until","Jeûne jusqu'au","date",false),fd("untilTime","Time","Heure","time",false)]},
 acts:{
  /** Update fasting: only a ward entry is changed here; fasting sent by the clinical record is changed there. */
  a0:async(row,v,key)=>{
   const w=fastRaw.get(row.id);
   if(!w?.fastingRef||w.fastingOrigin!=="WARD"||w.fastingVersion==null)return bad("invalid_transition");
   const reason=code(v.code??""),endsAt=trim(v.until)?instant(v.until,v.untilTime):"";
   if(reason.length<2||!trim(v.why)||(trim(v.until)&&!endsAt))return bad("invalid_fasting_instruction");
   return act(await nutrition("POST","fasting/"+encodeURIComponent(w.fastingRef)+"/update",{key,body:{sourceVersion:w.fastingVersion,reasonCode:reason,endsAt:endsAt||null,reason:trim(v.why)}}));
  },
  /** Discharged: close the diet record with its reason. */
  a1:async(row,v,key)=>trim(v.why)?act(await nutrition("POST","patients/"+encodeURIComponent(row.id)+"/diet-closure",{key,body:{reason:trim(v.why)}})):bad("reason_required"),
 },
 list:env=>nutList<WorklistRow>("worklist",{sort:"ward",dir:"asc",page:0,size:100},w=>(fastRaw.set(w.patientRef,w),{
  id:w.patientRef,patientRef:w.patientRef,ref:w.bedCode?w.wardCode+" "+w.bedCode:shownPatientNumber(w.patientRef),state:w.hasException?"ALERT":"ACTIVE",urgent:w.hasException,at:w.mealUpdatedAt??undefined,
  values:{f0:w.patientLabel||"",f1:[w.wardCode,w.bedCode].filter(Boolean).join(" "),f2:dietNow(w),
   f3:joined([foods([...(w.restrictions??[]),...(w.excludedAllergens??[])]),w.allergyWords?.length?bi("Allergy: "+w.allergyWords.join(", "),"Allergie : "+w.allergyWords.join(", ")):""]," · "),f4:w.fastingReason?"Yes":"No"}}),env),
};
/** Restrictions and foods left out, in both languages. */
const foods=(codes:readonly string[])=>joined([...new Set(codes)].map(c=>bi(allergenName(c,"en"),allergenName(c,"fr"))));
/** A diet and its texture in words. */
const dietWords=(diet:string|null|undefined,texture:string|null|undefined)=>joined([said("diet",diet),texture&&texture!=="NONE"?said("texture",texture):""]);
/** The approved diet, and beside it what the ward wrote on the stay while no order answers it. */
function dietNow(w:WorklistRow):string{
 const order=dietWords(w.dietCategory,w.texture),ward=wardDietRequest(w);
 if(!ward)return order;
 return ward.ordered?joined([order,bi("Ward: "+ward.text,"Service : "+ward.text)]," · "):bi("Ward request, no diet order yet: "+ward.text,"Demande du service, pas encore de prescription : "+ward.text);
}
/** The worklist rows last read, by patient: the update step needs the ward fasting entry and its version. */
const fastRaw=new Map<string,WorklistRow>();
const history=async(path:string,row:Row,signal?:AbortSignal):Promise<LogLine[]|null>=>{
 const [r]=await Promise.all([nutrition<AuditEvent[]>("GET",path,{signal}),readStaffNames(signal)]);
 return r.ok&&Array.isArray(r.data)?r.data.map(e=>({at:e.occurredAt,by:colleague(e.actorId),what:bi(stateLabel(e.action,"en"),stateLabel(e.action,"fr"))})):null;
};
/** The diets, textures and meals the nutrition contract accepts (medicuria-m26-nutrition-v1.yaml, OrderRequest). */
const DIETS=["REGULAR","DIABETIC","RENAL","CARDIAC","LOW_SODIUM","HIGH_PROTEIN","CLEAR_LIQUID","FULL_LIQUID","PUREED","NIL_BY_MOUTH"] as const;
const TEXTURES=["NORMAL","SOFT_BITE_SIZED","MINCED_MOIST","PUREED","LIQUIDISED","NONE"] as const;
/** The admitted patients the nutrition service knows (its worklist), by the label shown in a choice. */
const wardPatients=new Map<string,WorklistRow>();
let wardRead=false;
const dayShown=(v:unknown)=>day(v).split("-").reverse().join("/");
const wLabel=(w:WorklistRow)=>[w.patientLabel,[w.wardCode,w.bedCode].filter(Boolean).join(" ")].filter(Boolean).join(" · ");
async function worklistChoices(signal?:AbortSignal){
 const rows:WorklistRow[]=[];
 // Every admitted patient can be chosen, not only the first hundred.
 for(let page=0;page<50;page++){
  const r=await nutrition<Page<WorklistRow>|WorklistRow[]>("GET","worklist",{query:{sort:"ward",dir:"asc",page,size:100},signal});
  if(!r.ok){wardPatients.clear();wardRead=false;return null;}
  const part=Array.isArray(r.data)?r.data:r.data?.items??[];
  rows.push(...part);
  if(Array.isArray(r.data)||!part.length||rows.length>=(r.data?.total??0))break;
 }
 wardRead=true;
 // Two patients who would read the same in the list are told apart by their number, so that one is never taken for the other.
 const same=new Map<string,number>();for(const w of rows)same.set(wLabel(w),(same.get(wLabel(w))??0)+1);
 wardPatients.clear();for(const w of rows)wardPatients.set((same.get(wLabel(w))??0)>1?wLabel(w)+" · "+shownPatientNumber(w.patientRef):wLabel(w),w);
 return [...wardPatients.keys()].map(x=>[x,x] as const);
}
/** The choice of one patient in the forms above, when a link names that patient (the home's "No diet order"). */
const forPatient=(about:string):Record<string,string>=>{const at=[...wardPatients].find(([,w])=>w.patientRef===about);return at?{f0:at[0]}:{};};
const orderRaw=new Map<string,Order>();
/** The meals of a diet, ticked. Nothing by mouth has none. */
const MEALS=["BREAKFAST","LUNCH","DINNER","SNACK"] as const;
const mealTicks=(init="BREAKFAST,LUNCH,DINNER"):FieldDef=>({...fd("meals","Meals","Repas","ticks",false,[["Breakfast","Petit-déjeuner"],["Lunch","Déjeuner"],["Dinner","Dîner"],["Snack","Collation"]]),vals:MEALS,init});
const mealsOf=(diet:string,ticked:string|undefined)=>diet==="NIL_BY_MOUTH"?[]:MEALS.filter(m=>(ticked??"").split(",").includes(m));
/** The allergies the approval is checked against, read again for one patient. Null: they could not be read. */
async function allergiesOf(patient:string,signal?:AbortSignal):Promise<Recorded|null>{
 const r=await nutrition<unknown>("GET","worklist/"+encodeURIComponent(patient),{signal});
 return r.ok?recordedAllergies(r.data):null;
}
/** The version of the allergies in words that the approval form showed last, by order: approving confirms exactly what was read. */
const wordsShown=new Map<string,number>();
/** The hospital lets the author approve their own diet order (diet_order_people = 1). Not read: another person is asked for, as drawn. */
export const dietOrderAlone=async():Promise<boolean>=>{const r=await readSettings("/api/nutrition/proxy/facility-settings");return r.ok&&r.view.settings.find(x=>x.key==="diet_order_people")?.value===1;};
const orders:Conn={
 alone:{a0:dietOrderAlone},
 settled:["ACTIVE"],
 why:NUT_WHY,link:detailed("M26-S02"),
 /** The prescriber is the person signed in: the service records them, so the form does not ask. A new order gets a new instruction
  * reference, as the order form of the nutrition workbench does. */
 createFields:async env=>{
  const who=await worklistChoices(env.signal);
  if(!who)return null;
  return [
   fd("f0","Patient record","Dossier","select",true,who),
   fd("f1","Diet","Régime","select",true,words(DIETS,"diet")),
   fd("f2","Texture","Texture","select",true,words(TEXTURES,"texture")),
   fd("f3","Restrictions (in words, separated by commas)","Restrictions (en mots, séparées par des virgules)","area",false),
   usual(fd("f4","From","À partir du","date",true),()=>facilityToday()),
   mealTicks(),
   fd("allergens","Other foods to leave out (in words, separated by commas)","Autres aliments à exclure (en mots, séparés par des virgules)","text",false),
  ];
 },
 create:async(v,key)=>{
  const w=wardPatients.get(v.f0??"");
  if(!w)return bad("patient_required");
  const diet=back(v.f1,DIETS),texture=back(v.f2,TEXTURES),meals=mealsOf(diet,v.meals),from=instant(v.f4),restrictions=codesOfWords(v.f3??"");
  if(!diet||!texture||!from)return bad("invalid_order");
  const problem=dietProblem(diet,texture,meals,restrictions);
  if(problem)return bad(problem);
  // Every recorded allergy is left out, whatever was typed: the list shown above the form.
  const excludedAllergens=excludedOf(recordedAllergies(w),codesOfWords(v.allergens??""));
  if(!validCodes(restrictions,20)||!validCodes(excludedAllergens,64))return bad("malformed_request");
  return act(await nutrition("POST","orders",{key,body:{patientRef:w.patientRef,clinicalOrderRef:sub(key,1),diet,texture,restrictions,
   excludedAllergens,mealTiming:meals,effectiveFrom:from}}));
 },
 /** The recorded allergies of the chosen patient, or plainly that they are not known. */
 createAbout:(v,lang)=>{
  if(!wardRead)return allergyWords(null,lang,dayShown);
  const w=wardPatients.get(v.f0??"");
  return w?allergyWords(recordedAllergies(w),lang,dayShown):null;
 },
 createFor:about=>forPatient(about),
 /** Approve and change both show the recorded allergies first; the change starts from the present diet. */
 actCheck:{
  a0:async(row,lang,{signal})=>{
   const known=row.patientRef?await allergiesOf(row.patientRef,signal):null;
   if(known?.state==="words")wordsShown.set(row.id,known.version);else wordsShown.delete(row.id);
   return allergyWords(known,lang,dayShown);
  },
  a1:async(row,lang,{signal})=>{
   const o=orderRaw.get(row.id);
   return {...allergyWords(row.patientRef?await allergiesOf(row.patientRef,signal):null,lang,dayShown),fields:[
    usual(fd("diet","Diet","Régime","select",true,words(DIETS,"diet")),o?codeWords(o.dietCategory):""),
    usual(fd("texture","Texture","Texture","select",true,words(TEXTURES,"texture")),o?codeWords(o.texture):""),mealTicks(o?.mealTiming.join(",")||undefined)]};
  },
 },
 actWhy:b("A diet order needs the patient, a coded diet and texture and the meal times; the order form of the nutrition workbench holds them.","Une prescription de régime demande le patient, un régime et une texture codés et les repas ; le formulaire du poste nutrition les contient."),
 list:env=>nutList<Order>("orders",{page:0,size:100},o=>{orderRaw.set(o.id,o);return {id:o.id,ref:o.id.slice(0,8).toUpperCase(),patientRef:o.patientRef,state:ORDER_STATE[o.status]??"PENDING",version:o.version,at:o.updatedAt,
  values:{f0:"",f1:said("diet",o.dietCategory),f2:said("texture",o.texture),f3:foods([...o.restrictions,...o.excludedAllergens]),f4:day(o.effectiveFrom),f5:colleague(o.prescriberId)}};},env),
 history:(row,{signal})=>history(`orders/${row.id}/history`,row,signal),
 acts:{
  a0:async(row,v,key)=>act(await nutrition("POST",`orders/${row.id}/approve`,{body:{expectedVersion:row.version,...(wordsShown.has(row.id)?{confirmedAllergyVersion:wordsShown.get(row.id)}:{})},key})),
  /** A changed diet is a new version of the order: the service supersedes the active one and the new one waits for its check again. */
  a1:async(row,v,key)=>{
   const o=orderRaw.get(row.id);
   if(!o)return bad("stale_version");
   const diet=back(v.diet,DIETS),texture=back(v.texture,TEXTURES);
   if(!diet||!texture)return bad("invalid_order");
   const mealTiming=mealsOf(diet,v.meals),problem=dietProblem(diet,texture,mealTiming,o.restrictions);
   if(problem)return bad(problem);
   // An allergy recorded since the first order is left out of the changed one too. Without a reading nothing is sent.
   const known=await allergiesOf(o.patientRef);
   if(!known)return bad("allergies_not_read");
   return act(await nutrition("POST",`orders/${row.id}/amend`,{key,body:{expectedVersion:row.version,reason:v.why,content:{patientRef:o.patientRef,clinicalOrderRef:o.clinicalOrderRef,
    diet,texture,restrictions:o.restrictions,excludedAllergens:excludedOf(known,o.excludedAllergens),mealTiming,...(o.specialInstructions?{specialInstructions:o.specialInstructions}:{}),
    effectiveFrom:o.effectiveFrom,...(o.effectiveTo?{effectiveTo:o.effectiveTo}:{})}}}));
  },
  a2:async(row,v,key)=>act(await nutrition("POST",`orders/${row.id}/cancel`,{body:{expectedVersion:row.version,reason:v.why},key})),
 },
};
/** A ward as chosen, or as typed when the wards could not be read. */
const wardCode=(v:string|undefined)=>upper(v).replace(/[^A-Z0-9_-]+/g,"_").slice(0,32);
/** The cut-off time the hospital proposes: some hours from now, on the same day. Nothing is proposed when that would be tomorrow. */
async function usualCutoff():Promise<string>{
 const r=await readSettings("/api/nutrition/proxy/facility-settings"),hours=r.ok?r.view.settings.find(x=>x.key==="meal_cutoff_hours")?.value:null;
 if(typeof hours!=="number")return "";
 const at=Date.now()+hours*3600000;
 return facilityDayOf(at)===facilityToday()?facilityClock(at):"";
}
const production:Conn={
 // The steps go to the jobs of the drawing: the kitchen makes the meal ready, the dietitian lets it leave. The service refuses the others in any case.
 jobs:{a3:["diet"]},
 // A meal is planned by the dietitian: the kitchen does not hold that right.
 createJobs:["diet"],
 parts:async(row,{signal})=>{
  const x=await nutOne<Batch>("batches/"+row.id,signal);
  if(x?.exceptions?.length)await worklistChoices(signal);
  return x&&batchParts(x,kitchenSay,p=>[...wardPatients.values()].find(w=>w.patientRef===p)?.patientLabel||bi("Patient "+shownPatientNumber(p),"Patient "+shownPatientNumber(p)));
 },
 quick:["a1","a3"],
 why:NUT_WHY,link:detailed("M26-S03"),
 actWhy:b("A meal plan is made for a ward, a date and a cut-off time in the nutrition workbench.","Un plan de repas se fait par service, date et heure limite dans le poste nutrition."),
 list:env=>nutList<Batch>("batches",{page:0,size:100},x=>({id:x.id,ref:x.wardCode+" "+x.mealDate,state:BATCH_STATE[x.status]??"NEW",version:x.version,at:x.updatedAt,
  values:{f0:said("meal",x.mealType),f1:x.wardCode,f2:String(portionCount(x.portions)),f3:specialDiets(x.portions),f4:hhmm(x.cutoffAt)}}),env),
 /** Portions and special diets are counted by the service from the approved orders of the ward; the plan names the meal, ward, day and cut-off. */
 createFields:async env=>{
  // The wards with patients to feed are the choices, and the cut-off comes from the hospital's setting. Either is asked in full when it cannot be read.
  const [who,cutoff]=await Promise.all([worklistChoices(env.signal),usualCutoff()]);
  const wards=who?[...new Set([...wardPatients.values()].map(w=>w.wardCode).filter(Boolean))].sort():[];
  return [
   fd("f0","Meal","Repas","select",true,[["Breakfast","Petit-déjeuner"],["Lunch","Déjeuner"],["Dinner","Dîner"],["Snack","Collation"]]),
   wards.length?fd("f1","Ward","Service","select",true,wards.map(x=>[x,x] as const)):fd("f1","Ward","Service","text",true),
   usual(fd("date","Meal date","Date du repas","date",true),facilityToday),
   usual(fd("f4","Cut-off","Heure limite","time",true),cutoff),
  ];
 },
 create:async(v,key)=>{
  const ward=wardCode(v.f1),cutoff=instant(v.date,v.f4);
  if(!ward||!v.date||!cutoff)return bad("invalid_batch");
  return act(await nutrition("POST","batches",{key,body:{wardCode:ward,mealDate:v.date,mealType:upper(v.f0),cutoffAt:cutoff}}));
 },
 acts:{
  a0:async(row,v,key)=>act(await nutrition("POST",`batches/${row.id}/release`,{body:{expectedVersion:row.version},key})),
  a1:async(row,v,key)=>act(await nutrition("POST",`batches/${row.id}/prepared`,{body:{expectedVersion:row.version},key})),
  a2:async(row,v,key)=>act(await nutrition("POST",`batches/${row.id}/dispatch-approval`,{body:{expectedVersion:row.version},key})),
  a3:async(row,v,key)=>act(await nutrition("POST",`batches/${row.id}/refresh`,{body:{expectedVersion:row.version},key})),
 },
};
/** The codes of the nutrition contract for a tray step (medicuria-m26-nutrition-v1.yaml, DeliverRequest and ExceptionRequest). */
const ID_METHODS=["WRISTBAND_SCAN","DUAL_VERBAL"] as const;
const INC_TYPES=["DIET_MISMATCH","ALLERGEN_RISK","MISSING_TRAY","LATE","REFUSED","OTHER"] as const;
const SEVERITIES=["LOW","MEDIUM","HIGH","CRITICAL"] as const;
const trayRaw=new Map<string,Tray>();
/** Meals allowed to leave the kitchen that have no tray yet, by the words shown in the choice. */
const mealPick=new Map<string,string>(),mealOf=new Map<string,string>();
const delivery:Conn={
 // Whoever brings the tray also stops a wrong one: the kitchen holds that right too. The dietitian reads this page.
 jobs:{a2:["nurse","kitchen"]},
 createJobs:["kitchen"],
 parts:async(row,{signal})=>{const x=await nutOne<Tray>("trays/"+row.id,signal);return x&&trayParts(x,kitchenSay);},
 history:async(row,{signal})=>{const x=await nutOne<Tray>("trays/"+row.id,signal);return x&&trayHistory(x,kitchenSay);},
 why:NUT_WHY,link:detailed("M26-S04"),
 actWhy:b("Delivery is confirmed at the bedside by scanning the patient's wristband; the delivery screen of the nutrition workbench does that.","La livraison se confirme au lit en lisant le bracelet du patient ; l'écran de livraison du poste nutrition le fait."),
 list:env=>nutList<Tray>("trays",{page:0,size:100},t=>{trayRaw.set(t.id,t);return {id:t.id,ref:t.trayCode,patientRef:t.patientLabel?undefined:t.patientRef,state:TRAY_STATE[t.status]??"NEW",version:t.version,urgent:t.status==="EXCEPTION",at:t.updatedAt,
  values:{f0:t.patientLabel||"",f1:said("meal",t.mealType),f2:dietWords(t.dietCategory,t.texture),f3:hhmm(t.deliveredAt??"")}};},env),
 createFields:async()=>{
  const r=await nutrition<Page<AwaitingMeal>|AwaitingMeal[]>("GET","trays/awaiting");
  if(!r.ok)return null;
  mealPick.clear();mealOf.clear();
  const shown:[string,string][]=[];
  for(const m of Array.isArray(r.data)?r.data:r.data?.items??[]){
   const both=joined([m.patientLabel,m.wardCode+" "+m.bedCode,said("meal",m.mealType),said("diet",m.dietCategory)]," · "),text=lg(both,"en");
   mealPick.set(text,m.id);mealOf.set(m.patientRef,text);shown.push([text,lg(both,"fr")]);
  }
  return [{...fd("meal","Meal to put on a tray","Repas à mettre sur un plateau","select",true,shown),none:["No meal may leave the kitchen yet. It appears here once the dietitian has allowed it on Meal production.","Aucun repas ne peut encore quitter la cuisine. Il apparaît ici quand le diététicien l'a autorisé dans Production des repas."]},fd("tray","Tray code","Code du plateau","text",true)];
 },
 create:async(v,key)=>{
  const meal=mealPick.get(v.meal??"");
  return meal?act(await nutrition("POST","trays",{key,body:{mealServiceId:meal,trayCode:upper(v.tray)}})):bad("meal_not_awaiting");
 },
 /** A patient of the home's list: the stopped tray that waits for its replacement, or else the meal that has no tray yet. */
 rowFor:(about,rows)=>rows.find(r=>r.state==="ALERT"&&trayRaw.get(r.id)?.patientRef===about),
 createFor:(about):Values=>{const meal=mealOf.get(about);return meal?{meal}:{};},
 /** The incident already says what was wrong; a replacement keeps no second reason. */
 noReason:["a3"],
 actFields:{
  a0:[fd("scan","Scan the wristband","Lisez le bracelet","text",true),fd("method","How the patient was identified","Identification du patient","select",true,words(ID_METHODS,"identity"))],
  a2:[fd("kind","What is wrong","Problème","select",true,words(INC_TYPES,"incidentType")),fd("severity","Severity","Gravité","select",true,words(SEVERITIES,"severity"))],
  a3:[fd("tray","New tray code","Code du nouveau plateau","text",true)],
 },
 acts:{
  /** A loaded tray is sent out first; the bedside check then compares the scanned wristband with the tray's patient (the service refuses a mismatch). */
  a0:async(row,v,key)=>{
   const t=trayRaw.get(row.id),patient=wristbandPatient(v.scan);
   if(!t)return bad("stale_version");
   if(!patient)return bad("wristband_not_read");
   let version=t.version;
   if(t.status==="LOADED"){
    const d=await nutrition<Tray>("POST",`trays/${t.id}/dispatch`,{key:sub(key,1),body:{expectedVersion:version}});
    if(!d.ok)return act(d);
    version=d.data.version;
   }
   return act(await nutrition("POST",`trays/${t.id}/deliver`,{key,body:{expectedVersion:version,scannedPatientRef:patient,identityMethod:back(v.method,ID_METHODS)}}));
  },
  a1:async(row,v,key)=>act(await nutrition("POST",`trays/${row.id}/return`,{key,body:{expectedVersion:row.version}})),
  a2:async(row,v,key)=>act(await nutrition("POST",`trays/${row.id}/exceptions`,{key,body:{expectedVersion:row.version,incidentType:back(v.kind,INC_TYPES),severity:back(v.severity,SEVERITIES),description:trim(v.why)}})),
  /** The stopped tray goes back and a new one is loaded for the same meal, in one step of the service, after the diet and allergy check. */
  a3:async(row,v,key)=>act(await nutrition("POST",`trays/${row.id}/replace`,{key,body:{expectedVersion:row.version,trayCode:upper(v.tray)}})),
 },
};
/** A drawn text turned into the service's code form (A-Z, 0-9, underscore; 2 to 40). */
const code=(t:string)=>t.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toUpperCase().replace(/[^A-Z0-9]+/g,"_").replace(/^_+|_+$/g,"").slice(0,40);
type MealChoice={id:string;label:string;fr:string;item:string};
/** The meals still planned or prepared in the open batches (the same choice the production screen gives), by their shown label. */
const mealChoice=new Map<string,MealChoice>();
/** Meals of the open kitchen batches, to choose from. */
async function plannedMeals(signal?:AbortSignal):Promise<MealChoice[]|null>{
 const r=await nutrition<Page<Batch>>("GET","batches",{query:{page:0,size:25},signal});
 if(!r.ok)return null;
 const open=(r.data?.items??[]).filter(x=>["DRAFT","RELEASED","PREPARED"].includes(x.status)).slice(0,12);
 const out:MealChoice[]=[];
 for(const b of open){
  const d=await nutrition<Batch>("GET",`batches/${b.id}`,{signal});
  if(!d.ok)continue;
  for(const l of d.data.lines??[]){
   if(!["PLANNED","PREPARED"].includes(l.status))continue;
   const patient=[l.patientLabel,l.bedCode].filter(Boolean).join(" · ");
   const both=joined([patient,b.wardCode,said("meal",b.mealType),dayShown(b.mealDate)]," · ");
   out.push({id:l.id,item:code(l.dietCategory)||"STANDARD",label:lg(both,"en"),fr:lg(both,"fr")});
  }
 }
 mealChoice.clear();for(const m of out)mealChoice.set(m.label,m);
 return out;
}
/** A line of GET /substitutions. The service writes its names in camelCase, like every other list of it. */
type Subst={id:string;mealServiceId:string;originalItemCode:string;substituteItemCode:string;substituteAllergens?:string[];reasonCode:string;status:string;version:number;
 createdAt?:string;patientRef?:string;wardCode?:string;bedCode?:string;mealType?:string;mealDate?:string};
/** The allergens of each proposed replacement, for the person who decides. */
const substAllergens=new Map<string,string[]>();
const SUBST_STATE:Record<string,string>={PROPOSED:"PENDING",APPROVED:"OK",REJECTED:"REJECTED"};
/** The hospital lets the person who proposed a replacement decide it (substitution_people = 1). Not read: another person is asked for, as drawn. */
const substitutionAlone=async():Promise<boolean>=>{const r=await readSettings("/api/nutrition/proxy/facility-settings");return r.ok&&r.view.settings.find(x=>x.key==="substitution_people")?.value===1;};
const subst:Conn={
 alone:{a0:substitutionAlone},
 // Proposed by the kitchen, decided by the dietitian.
 jobs:{},
 why:b("The nutrition service did not give the meal substitutions.","Le service de nutrition n'a pas fourni les remplacements de repas."),
 actWhy:b("A substitution is proposed from the meal batch in the nutrition workbench, where the planned meal is chosen.","Un remplacement se propose depuis le lot de repas du poste nutrition, où le repas prévu est choisi."),link:detailed("M26-S03"),
 list:env=>nutList<Subst>("substitutions",{page:0,size:100},x=>{substAllergens.set(x.id,x.substituteAllergens??[]);return {id:x.id,ref:[x.wardCode,x.bedCode].filter(Boolean).join(" ")||x.id.slice(0,8).toUpperCase(),patientRef:x.patientRef,state:SUBST_STATE[x.status]??"PENDING",version:x.version,at:x.createdAt,
  values:{f0:"",f1:joined([said("meal",x.mealType),x.mealDate?dayShown(x.mealDate):"",said("diet",x.originalItemCode)]," · "),f2:codeWords(x.substituteItemCode),f3:codeWords(x.reasonCode)}};},env),
 /** The planned meal already names its patient, so the patient is not asked a second time. */
 createFields:async env=>{
  const meals=await plannedMeals(env.signal);
  if(!meals)return null;
  return [
   {...fd("f1","Planned meal","Repas prévu","select",true,meals.map(m=>[m.label,m.fr] as const)),none:["No meal is planned yet. Plan it on Meal production first.","Aucun repas n'est encore prévu. Planifiez-le d'abord dans Production des repas."]},
   fd("f2","Replacement","Remplacement","text",true),
   fd("f3","Reason","Motif","area",true),
   fd("allergens","Allergens in the replacement (in words, separated by commas; write None if there are none)","Allergènes du remplacement (en mots, séparés par des virgules ; écrivez Aucun s'il n'y en a pas)","text",true),
  ];
 },
 create:async(v,key)=>{
  const meal=mealChoice.get(v.f1??"");
  if(!meal)return bad("meal_not_planned");
  // The same words as in a diet order, so that "peanuts" typed here is the peanut of the patient's allergy list.
  const typed=codesOfWords(v.allergens??""),allergens=typed.filter(x=>!["NONE","AUCUN","AUCUNE"].includes(x)),none=allergens.length<typed.length;
  if(!typed.length||(none&&allergens.length))return bad("allergens_required");
  return act(await nutrition("POST","substitutions",{key,body:{mealServiceId:meal.id,originalItemCode:meal.item,substituteItemCode:code(v.f2??""),
   substituteAllergens:allergens,reasonCode:code(v.f3??"")}}));
 },
 /** The person who decides reads what the replacement contains. The service still refuses one the patient is allergic to. */
 actCheck:{a0:async(row,lang)=>{const has=substAllergens.get(row.id)??[],fr=lang==="fr";
  return {notes:[has.length?(fr?"Allergènes du remplacement : ":"Allergens in the replacement: ")+has.map(c=>allergenName(c,lang)).join(", ")+".":fr?"Aucun allergène indiqué dans le remplacement.":"No allergen was named in the replacement."]};}},
 acts:{
  a0:async(row,v,key)=>act(await nutrition("POST",`substitutions/${row.id}/decision`,{body:{expectedVersion:row.version,approve:true,note:v.why??""},key})),
  a1:async(row,v,key)=>act(await nutrition("POST",`substitutions/${row.id}/decision`,{body:{expectedVersion:row.version,approve:false,note:v.why},key})),
 },
};
/** The meal an incident is about, by its tray, in words: the patient, the bed and the meal. */
const incidentMeal=new Map<string,string>();
async function readIncidentMeals(signal?:AbortSignal):Promise<void>{
 const r=await nutrition<Page<Tray>>("GET","trays",{query:{page:0,size:100},signal});
 if(!r.ok)return;
 for(const t of r.data?.items??[])incidentMeal.set(t.id,joined([t.patientLabel,[t.wardCode,t.bedCode].filter(Boolean).join(" "),said("meal",t.mealType)]," · "));
}
/** The tray an incident is about, by incident. */
const incidentTray=new Map<string,string>();
const kincident:Conn={
 // The kitchen reports and sends an incident higher; the dietitian settles it. The service refuses the others.
 jobs:{a0:["kitchen","chief"]},
 createJobs:["kitchen","nurse"],
 goTo:row=>{const t=incidentTray.get(row.id);return t?[{label:b("Open the tray","Ouvrir le plateau"),icon:"eye",screen:"delivery",record:t}]:[];},
 why:NUT_WHY,link:detailed("M26-S04"),
 actWhy:b("Escalating needs the role it goes to, chosen in the delivery screen of the nutrition workbench; reporting an incident starts from a tray there.","Signaler plus haut demande le rôle destinataire, choisi dans l'écran de livraison du poste nutrition ; un incident se déclare depuis un plateau.") ,
 list:env=>nutList<Incident>("incidents",{page:0,size:100},i=>(i.trayId&&incidentTray.set(i.id,i.trayId),{id:i.id,ref:i.id.slice(0,8).toUpperCase(),state:INC_STATE[i.status]??"OPEN",version:i.version,urgent:i.status==="ESCALATED",at:i.createdAt,
  values:{f0:i.description,f1:said("severity",i.severity),f2:incidentMeal.get(i.trayId??"")??said("incidentType",i.incidentType)}}),env,readIncidentMeals),
 /** An incident is reported on a tray (the service links it to the tray's meal and stops the tray); the trays still in play are the choices. */
 createFields:async env=>{
  const r=await nutrition<Page<Tray>|Tray[]>("GET","trays",{query:{page:0,size:100},signal:env.signal});
  if(!r.ok)return null;
  trayPick.clear();
  const shown:[string,string][]=[];
  for(const t of Array.isArray(r.data)?r.data:r.data?.items??[])
   if(["LOADED","IN_TRANSIT","DELIVERED"].includes(t.status)){
    const both=joined([t.trayCode,t.patientLabel,[t.wardCode,t.bedCode].filter(Boolean).join(" "),said("meal",t.mealType)]," · ");
    trayPick.set(lg(both,"en"),t);shown.push([lg(both,"en"),lg(both,"fr")]);
   }
  return [
   fd("f0","What happened","Ce qui s'est passé","area",true),
   fd("f1","Severity","Gravité","select",true,[["Low","Faible"],["High","Élevée"],["Critical","Critique"]]),
   {...fd("f2","Meal or ward","Repas ou service","select",true,shown),none:["No tray is on its way or delivered yet. An incident is reported about a tray.","Aucun plateau n'est encore parti ni servi. Un incident se signale sur un plateau."]},
   fd("kind","Kind of incident","Type d'incident","select",true,words(INC_TYPES,"incidentType")),
  ];
 },
 create:async(v,key)=>{
  const t=trayPick.get(v.f2??"");
  if(!t)return bad("tray_required");
  return act(await nutrition("POST",`trays/${t.id}/exceptions`,{key,body:{expectedVersion:t.version,incidentType:back(v.kind,INC_TYPES),severity:upper(v.f1),description:trim(v.f0)}}));
 },
 /** The person it goes to is chosen from the hospital's own list (nutrition settings): the service refuses anybody else, so nothing is typed. */
 actCheck:{a0:async(_row,lang)=>{
  const r=await readSettings("/api/nutrition/proxy/facility-settings"),list=r.ok?r.view.settings.find(x=>x.key==="incident_escalation_roles")?.value:null;
  const roles=Array.isArray(list)?(list as {code:string;en:string;fr:string}[]).filter(x=>x&&typeof x.code==="string"):[];
  if(!roles.length)return {notes:[],stop:lang==="fr"?"La liste des destinataires n'a pas pu être lue. Fermez et réessayez.":"The list of people to escalate to could not be read. Close and try again."};
  return {notes:[],fields:[{...fd("role","Escalate to","Destinataire","select",true,roles.map(x=>[x.en,x.fr] as const)),vals:roles.map(x=>x.code)}]};
 }},
 acts:{
  a0:async(row,v,key)=>{const role=trim(v.role);return !role?bad("role_required"):act(await nutrition("POST",`incidents/${row.id}/escalate`,{body:{expectedVersion:row.version,toRole:role},key}));},
  a1:async(row,v,key)=>act(await nutrition("POST",`incidents/${row.id}/resolve`,{body:{expectedVersion:row.version,note:v.why},key})),
 },
};
const trayPick=new Map<string,Tray>();

/* ---------- equipment (M23, through the operations items proxy) ---------- */
type Item={id:string;recordType:string;status:string;version:number;createdBy?:string;lastActor?:string;fields?:Record<string,string|number>};
const OPS_WHY=b("The operations service did not give the equipment records.","Le service des opérations n'a pas fourni les fiches d'équipement.");
const OPS_ACT=b("Each equipment step needs evidence the service checks (an inspection reference, a verified work order, a second person); the maintenance screens record it.","Chaque étape sur un équipement demande une preuve que le service contrôle (référence d'inspection, ordre vérifié, seconde personne) ; les écrans de maintenance la saisissent.");
/** Every machine and repair, a hundred at a time, newest change first: with one page only, a machine left the register as soon as others were newer. */
const OPS_PAGES=20;
async function items(signal?:AbortSignal):Promise<{ok:true;items:Item[];cut:boolean}|{ok:false;res:ListResult}>{
 const names=readStaffNames(signal),all=new Map<string,Item>();let cut=false;
 for(let page=0;page<OPS_PAGES;page++){
  const r=await http<unknown>("GET","/api/operations/proxy/M23/items?limit=100"+(page?"&offset="+page*100:""),{signal});
  if(!r.ok)return {ok:false,res:failed(r)};
  const list=itemsOf(r.data);
  if(!list)return {ok:false,res:{ok:false,phase:"unavailable"}};
  const before=all.size;
  for(const x of list)if(x&&typeof x.id==="string"&&!all.has(x.id))all.set(x.id,x as unknown as Item);
  cut=list.length>=100;
  if(!cut||all.size===before)break;
 }
 await names;
 opsAll=[...all.values()];
 return {ok:true,items:opsAll,cut};
}
/** Who can be given a repair now: the maintenance people on duty, as the service accepts them. When that list cannot be read, everyone is offered and
 *  the service decides. */
async function technicianChoices(signal?:AbortSignal){
 const r=await http<unknown>("GET","/api/operations/proxy/M23/maintenance/technicians",{signal}),l=r.ok?itemsOf(r.data):null;
 return staffChoices(signal,l?new Set(l.map(x=>str(x.actorRef))):undefined);
}
/** A fault of a room or of a thing that is not in the equipment register (a tap, a lamp, a door). The service keeps it as a facility request
 *  (M23 FACILITY_REQUEST) with its place: no machine is needed, so a fault can be reported while the register is still empty. */
const NOT_LISTED=["Not in the equipment list (room, tap, light, door)","Hors liste des équipements (salle, robinet, lampe, porte)"] as const;
const isFault=(i:Item|undefined):boolean=>i?.recordType==="FACILITY_REQUEST";
const FAULT_STATE:Record<string,string>={FACILITY_REQUESTED:"NEW",FACILITY_TRIAGED:"NEW",FACILITY_ASSIGNED:"PROGRESS",FACILITY_RESOLVED:"PENDING",FACILITY_CLOSED:"DONE",FACILITY_CANCELLED:"CLOSED"};
/** The usual kinds of such a fault (M23 facility_categories); the hospital's own list is read when the form opens. */
const FAULT_KINDS=["ELECTRICAL","PLUMBING","HVAC","MEDICAL_GAS","STRUCTURAL","CLEANING","OTHER"] as const;
/** Steps of a repair on a machine that a fault of a room does not have, and the reverse. */
const NOT_FOR_FAULT=["a1","a2","a4","a5","part","cost","paper"],ONLY_FOR_FAULT=["close","reopen","cancel"];
const faultStep=(id:string,en:string,fr:string,icon:string,from:string,to:string,second=false):ActDef=>({id,en,fr,icon,from:[from],to,by:["biomed","chief"],second,reason:false,confirm:false});
const FAULT_STEPS:readonly ActDef[]=[faultStep("close","Close the fault","Clore la panne","check","PENDING","DONE",true),faultStep("reopen","Not repaired yet","Pas encore réparée","refresh","PENDING","PROGRESS"),
 faultStep("cancel","Cancel this fault","Annuler cette panne","x","NEW","CLOSED")];
const NO_TECH=b("No maintenance person is on duty now.","Aucune personne de la maintenance n'est en service.");
/** The last equipment list read, for the choices of a form and the facts a step needs (the asset of a work order, its technician). */
let opsAll:Item[]=[];
/** The service keeps a place, an inspection and a disposal as one code without spaces or accents. Staff write words: they are joined when sent and
 *  shown as words again. */
const TYPED_REFS=["locationRef","inspectionRef","disposalRef","noticeRef","releaseRef"];
export const refOf=(words:string)=>words.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/œ/g,"oe").replace(/Œ/g,"OE").replace(/[’']/g," ").replace(/[^A-Za-z0-9_.:/\-\s]/g,"").trim().replace(/\s+/g,"_").slice(0,160);
const joinRefs=(o:Record<string,unknown>)=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,TYPED_REFS.includes(k)&&typeof v==="string"?refOf(v):v]));
const F=(i:Item,k:string)=>TYPED_REFS.includes(k)?str(i.fields?.[k]).replace(/_/g," "):str(i.fields?.[k]);
const ASSET_STATE:Record<string,string>={REGISTERED:"OFF",COMMISSIONED:"OK",ACTIVE:"OK",SERVICEABLE:"OK",MAINTENANCE:"ALERT",OUT_OF_SERVICE_HOLD:"ALERT",RETIRED:"OFF"};
const COMM_STATE:Record<string,string>={REGISTERED:"NEW",COMMISSIONED:"PENDING",ACTIVE:"OK",SERVICEABLE:"OK",MAINTENANCE:"ALERT",OUT_OF_SERVICE_HOLD:"ALERT",RETIRED:"CLOSED",COMMISSION_REJECTED:"REJECTED"};
const WORK_STATE:Record<string,string>={WORK_DRAFT:"NEW",WORK_OPEN:"NEW",WORK_ASSIGNED:"PROGRESS",WORK_HELD:"HELD",WORK_ESCALATED:"ALERT",WORK_COMPLETE_PENDING_VERIFICATION:"PENDING",WORK_VERIFIED:"DONE"};
const opsItem=(id:string)=>opsAll.find(x=>x.id===id);
/** A command of the operations service: the step's key is both the Idempotency-Key and the commandId the service records. */
async function opsPost(path:string,body:Record<string,unknown>,key:string):Promise<ActResult>{
 const r=await http<unknown>("POST","/api/operations/proxy/M23/"+path,{body:{...joinRefs(body),...(body.fields?{fields:joinRefs(body.fields as Record<string,unknown>)}:{}),commandId:key},key});
 return r.ok?{ok:true}:fail(r);
}
/** Only the values typed; an empty field is not sent (the service keeps what the record already holds). */
const clean=(o:Record<string,string|undefined>)=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,trim(v)]).filter(([,v])=>v));
const move=(row:Row,action:string,fields:Record<string,unknown>,key:string)=>opsPost("items/"+row.id+"/transitions",{action,expectedVersion:row.version,fields},key);
const assetLabel=(i:Item)=>[F(i,"title"),F(i,"serial")].filter(Boolean).join(" · ")||i.id.slice(0,8).toUpperCase();
const opsPick=new Map<string,Item>();
async function opsChoices(filter:(i:Item)=>boolean,label:(i:Item)=>string,signal?:AbortSignal){
 const r=await items(signal);
 if(!r.ok)return null;
 opsPick.clear();for(const i of r.items.filter(filter))opsPick.set(label(i),i);
 return [...opsPick.keys()].map(x=>[x,x] as const);
}
/** The codes of the M23 contract for a hold and a disposal (medicuria-m23-maintenance-v1.yaml). */
const HOLD_KINDS=["OUT_OF_SERVICE_HOLD","SAFETY_RECALL"] as const;
const HOLD_REASONS=["SUSPECTED_FAULT","FAILED_SAFETY_TEST","INTERNAL_SAFETY_CONCERN","MANUFACTURER_RECALL","REGULATOR_NOTICE"] as const;
const DISPOSAL=["SCRAP","RECYCLE","DONATE","RETURN_TO_SUPPLIER","TRANSFER"] as const;
/** A choice from the hospital's own list (M23 hold_reasons, disposal_methods), with the hospital's words; the usual list when it cannot be read.
 *  The form sends the code itself. */
async function hospitalChoice(key:string,usualCodes:readonly string[],f:FieldDef):Promise<FieldDef>{
 const r=await readSettings("/api/operations/proxy/M23/facility-settings"),list=codesFrom(r.ok?r.view:null,key,usualCodes);
 return {...f,opts:list.map(x=>[x.en??codeWords(x.code),x.fr??pairOf("equipment",x.code)[1]] as const),vals:list.map(x=>x.code)};
}
const WORK_SEVERITY:Record<string,string>={Low:"LOW",High:"HIGH",Unsafe:"CRITICAL"};
const REF=b("Inspection or test reference","Référence d'inspection ou d'essai");
const opsList=(pick:(all:Item[],signal?:AbortSignal)=>Row[])=>async({signal}:{signal?:AbortSignal}):Promise<ListResult>=>{
 const r=await items(signal);
 return r.ok?{ok:true,rows:pick(r.items),cut:r.cut?"end":undefined}:r.res;
};
const assetName=(all:Item[],id:string)=>{const a=all.find(x=>x.id===id);return a?F(a,"title"):"";};
/** The equipment and which of it is unsafe. Without every open safety hold no list is shown: it would call unsafe equipment accepted. The service gives
 *  100 at most. */
const equipmentList=(pick:(all:Item[],unsafe:ReadonlySet<string>)=>Row[])=>async({signal}:{signal?:AbortSignal}):Promise<ListResult>=>{
 const [r,h]=await Promise.all([items(signal),http<unknown>("GET","/api/operations/proxy/M23/maintenance/holds?activeOnly=true&limit=100",{signal})]);
 if(!r.ok)return r.res;
 if(!h.ok)return failed(h);
 const held=itemsOf(h.data);
 if(!held||held.length>=100)return {ok:false,phase:"unavailable"};
 return {ok:true,rows:pick(r.items,new Set(held.map(x=>str(x.assetRef)))),cut:r.cut?"end":undefined};
};
/** How many lines of each kind the page of a machine asks for. */
const FILE_LINES=100;
/** The whole file of a machine, read when its page opens. The blocks are kept for the hospital as a whole, so they are read once and sorted here. */
async function machineFile(asset:string,signal?:AbortSignal):Promise<ProfileFacts|null>{
 const machine=opsItem(asset);
 if(!machine)return null;
 const [h,s]=await Promise.all([http<AssetHistory>("GET","/api/operations/proxy/M23/maintenance/assets/"+asset+"/history?limit="+FILE_LINES,{signal}),
  http<unknown>("GET","/api/operations/proxy/M23/maintenance/holds?activeOnly=false&limit=100",{signal})]);
 const holds=s.ok?itemsOf(s.data):null;
 return {machine,today:facilityToday(),repairs:opsAll.filter(i=>i.recordType==="WORK_ORDER"&&F(i,"assetRef")===asset),holds:holds&&holds.filter(z=>str(z.assetRef)===asset),holdsCut:!!holds&&holds.length>=100,
  history:h.ok&&h.data&&typeof h.data==="object"?h.data:null,technician:colleague,dayOf:day,asked:FILE_LINES};
}
const machinePage:Pick<Conn,"parts"|"history">={
 parts:async(row,{signal})=>{const x=await machineFile(row.id,signal);return x&&machineParts(x) as Part[];},
 history:async(row,{signal})=>{const r=await http<AssetHistory>("GET","/api/operations/proxy/M23/maintenance/assets/"+row.id+"/history?limit="+FILE_LINES,{signal});return r.ok&&r.data?historyLines(r.data,colleague):null;},
};
/** From the page of a machine: what can be done next, each on the register that does it. */
const machineSteps=(from:string)=>(row:Row):GoTo[]=>{
 const i=opsItem(row.id);
 if(!i)return [];
 const out:GoTo[]=[];
 if(!["RETIRED","COMMISSION_REJECTED"].includes(i.status))out.push({label:b("Report a fault","Signaler une panne"),icon:"tool",screen:"work",about:row.id,right:"m23:create"});
 if(["REGISTERED","COMMISSIONED"].includes(i.status)&&from!=="commissioning")out.push({label:b("Commissioning","Mise en service"),icon:"certificate",screen:"commissioning",record:row.id});
 if(i.status==="MAINTENANCE"&&from!=="returns")out.push({label:b("Return to service or retirement","Remise en service ou retrait"),icon:"refresh",screen:"returns",record:row.id});
 if(from!=="assets")out.push({label:b("Machine file","Fiche de l’équipement"),icon:"device-desktop",screen:"assets",record:row.id});
 return out;
};
const RISK=["LOW","MEDIUM","HIGH","CRITICAL"] as const;
/** What the papers of a machine say beyond the drawn fields: optional, kept behind "More details". */
const purchaseFields=(i?:Item):FieldDef[]=>{const has=(k:string)=>i?F(i,k):"";return [
 later(usual(fd("maker","Maker","Fabricant","text",false),has("manufacturer"))),
 later({...usual(fd("risk","Risk level (sets how often it is serviced)","Niveau de risque (règle la fréquence d’entretien)","select",false,[["Low","Faible"],["Medium","Moyen"],["High","Élevé"],["Critical","Critique"]]),has("safetyClass")),vals:RISK}),
 later(usual(fd("supplier","Supplier","Fournisseur","text",false),has("supplierName"))),
 later(usual(fd("installed","Installed on","Installé le","date",false),day(has("installedOn")))),
 later(usual(fd("warranty","Warranty until","Garantie jusqu’au","date",false),day(has("warrantyExpiresOn")))),
];};
const purchaseSent=(v:Values)=>({manufacturer:plainName(v.maker??""),safetyClass:v.risk,supplierName:plainName(v.supplier??""),installedOn:v.installed,warrantyExpiresOn:v.warranty});
const assets:Conn={
 ...machinePage,goTo:machineSteps("assets"),
 rights:{a0:"m23:hold_place",a1:"m23:hold_release"},
 settled:["OK"],
 createFields:async()=>[fd("f0","Asset","Équipement","text"),fd("f1","Type","Type","text"),fd("f2","Serial","Série","text"),fd("f3","Location","Lieu","text"),fd("f4","Next maintenance","Prochain entretien","date"),...purchaseFields()],
 why:OPS_WHY,actWhy:OPS_ACT,link:link("M23-S01"),
 list:equipmentList((all,unsafe)=>all.filter(i=>i.recordType==="ASSET").map(i=>({id:i.id,ref:F(i,"serial")||i.id.slice(0,8).toUpperCase(),state:equipmentState(ASSET_STATE[i.status]??"OK",i.id,unsafe),version:i.version,
   values:{f0:F(i,"title"),f1:F(i,"model")||F(i,"manufacturer"),f2:F(i,"serial"),f3:F(i,"locationRef"),f4:day(F(i,"dueAt"))}}))),
 create:async(v,key)=>trim(v.f0)?opsPost("items",{recordType:"ASSET",fields:{...clean({title:v.f0,model:plainName(v.f1??""),serial:v.f2,locationRef:v.f3,...purchaseSent(v)}),...(v.f4?{dueAt:instant(v.f4)}:{})}},key):bad("invalid_asset"),
 actFields:{a0:[fd("kind","Kind of hold","Type de retenue","select",true,words(HOLD_KINDS,"equipment"))]},
 actCheck:{a0:async()=>({notes:[],fields:[await hospitalChoice("hold_reasons",HOLD_REASONS,fd("reasonCode","Why it is unsafe","Motif","select"))]})},
 acts:{
  /** An unsafe asset gets a safety hold (the service blocks its use until the hold is released); the reason written is the hold's notice. */
  a0:async(row,v,key)=>opsPost("maintenance/assets/"+row.id+"/holds",{kind:back(v.kind,HOLD_KINDS),reasonCode:trim(v.reasonCode),noticeRef:trim(v.why).slice(0,160)},key),
  /** Made safe releases every active hold on the asset, each with its own derived key. */
  a1:async(row,v,key)=>{
   const r=await http<Record<string,unknown>[]>("GET","/api/operations/proxy/M23/maintenance/holds?activeOnly=true&limit=100");
   if(!r.ok)return fail(r);
   const mine=(itemsOf(r.data)??[]).filter(h=>str(h.assetRef)===row.id);
   if(!mine.length)return bad("no_active_hold");
   for(const [n,h] of mine.entries()){
    const x=await opsPost("maintenance/holds/"+str(h.holdId)+"/release",{releaseRef:trim(v.why).slice(0,160)},n?sub(key,n):key);
    if(!x.ok)return x;
   }
   return {ok:true};
  },
 },
};
/** Accepting equipment is a decision of the person in charge of it (m23:activate); the technician who tested it is not offered a refused step. */
const COMMISSION_RIGHTS={a0:"m23:commission",a1:"m23:activate",a2:"m23:commission"};
const commissioning:Conn={
 ...machinePage,goTo:machineSteps("commissioning"),
 rights:COMMISSION_RIGHTS,
 why:OPS_WHY,actWhy:OPS_ACT,link:link("M23-S02"),
 // Unsafe equipment is shown as in the register; its own steps stay (it can still be refused, and the service accepts none that is unsafe).
 list:equipmentList((all,unsafe)=>all.filter(i=>i.recordType==="ASSET").map(i=>({id:i.id,ref:F(i,"serial")||i.id.slice(0,8).toUpperCase(),state:equipmentState(COMM_STATE[i.status]??"NEW",i.id,unsafe),stepsOf:COMM_STATE[i.status]??"NEW",version:i.version,
  values:{f0:F(i,"title"),f1:F(i,"supplierName"),f2:day(F(i,"warrantyExpiresOn")),f3:day(F(i,"installedOn")),f4:F(i,"inspectionRef")}}))),
 /** Commissioning registers the delivered asset with its supplier, warranty, installation and the reference of its acceptance tests. */
 create:async(v,key)=>trim(v.f0)?opsPost("items",{recordType:"ASSET",fields:clean({title:v.f0,supplierName:plainName(v.f1??""),warrantyExpiresOn:v.f2,installedOn:v.f3,inspectionRef:trim(v.f4).slice(0,160)})},key):bad("invalid_asset"),
 /** The service needs all three; what the registration already holds stands ready, so an equipment entered in full takes one press. */
 actCheck:{a0:async row=>{const i=opsItem(row.id),has=(k:string)=>i?F(i,k):"";return {notes:[],fields:[usual(fd("ref",REF[0],REF[1],"text",true),has("inspectionRef")),
  usual(fd("serial","Serial","Numéro de série","text",true),has("serial")),usual(fd("location","Location","Emplacement","text",true),has("locationRef")),...purchaseFields(i)]};}},
 acts:{
  /** The technician who records the acceptance tests confirms them by their reference (hospital setting commissioning_proof_by_records_office: the records office first). */
  a0:async(row,v,key)=>{const i=opsItem(row.id);return move(row,"COMMISSION",clean({inspectionRef:v.ref||(i?F(i,"inspectionRef"):""),serial:v.serial||(i?F(i,"serial"):""),locationRef:v.location||(i?F(i,"locationRef"):""),...purchaseSent(v)}),key);},
  a1:async(row,v,key)=>move(row,"ACTIVATE",{},key),
  a2:async(row,v,key)=>move(row,"REJECT_COMMISSIONING",{stepReason:trim(v.why).slice(0,500)},key),
 },
};
/** What a repair used and cost, written on the repair itself. The service keeps these as a reference: no stock is taken and nothing is paid. */
const PAPERS=["SUPPLIER_REPORT","ENGINEER_CERTIFICATE","MANUFACTURER_BULLETIN"] as const;
const OPEN_REPAIR=["PROGRESS","HELD","ALERT","PENDING"],anyRepair=[...OPEN_REPAIR,"DONE"];
/** Each stands on the card of what it adds to: parts, costs, papers. */
const extraStep=(id:string,en:string,fr:string,icon:string,from:readonly string[]):ActDef=>({id,en,fr,icon,from,to:"",by:["biomed"],second:false,reason:false,confirm:false,aside:true,part:id+"s"});
const REPAIR_STEPS:readonly ActDef[]=[extraStep("part","Add a part used","Ajouter une pièce","plus",OPEN_REPAIR),extraStep("cost","Add a cost","Ajouter un coût","cash",anyRepair),extraStep("paper","Add a service paper","Ajouter un document d’intervention","file-text",anyRepair)];
const repairPage:Pick<Conn,"parts"|"history"|"goTo">={
 parts:async(row,{signal})=>{const i=opsItem(row.id);if(isFault(i))return [];const x=i&&await machineFile(F(i,"assetRef"),signal);return x?repairParts(x,row.id) as Part[]:null;},
 goTo:row=>{const a=opsItem(F(opsItem(row.id)??{} as Item,"assetRef"));return a?[{label:b("Machine file","Fiche de l’équipement"),icon:"device-desktop",screen:"assets",record:a.id,part:"identity"}]:[];},
};
const work:Conn={
 ...repairPage,moreActs:[...REPAIR_STEPS,...FAULT_STEPS],rights:{part:"m23:pm_record",cost:"m23:pm_record",paper:"m23:pm_record",close:"m23:maintenance",reopen:"m23:maintenance",cancel:"m23:maintenance"},
 actFields:{part:[fd("part","Part","Pièce","text"),fd("lot","Lot number","Numéro de lot","text",false),fd("qty","Quantity","Quantité","number"),usual(fd("unit","Unit","Unité","text"),"PCS")]},
 /** A fault reported from the page of a machine: that machine stands ready. */
 createFor:(about):Values=>{const a=opsItem(about);return a?{f0:assetLabel(a)}:{};},
 quick:["a2","a5"],
 /** On work in progress the button closes the fault: findings and inspection in one form, one press. Waiting for parts stays beside it. */
 main:["a0","a3"],
 why:OPS_WHY,actWhy:OPS_ACT,link:link("M23-S03"),
 /** Faults of machines (work orders) and faults of rooms and things outside the register (facility requests), in one list. */
 list:opsList(all=>all.filter(i=>i.recordType==="WORK_ORDER"||isFault(i)).map(i=>(isFault(i)?{id:i.id,ref:i.id.slice(0,8).toUpperCase(),state:FAULT_STATE[i.status]??"NEW",version:i.version,urgent:F(i,"severity")==="CRITICAL",without:NOT_FOR_FAULT,
  values:{f0:F(i,"locationRef"),f1:faultOf(F(i,"title"),F(i,"description"),"",["FACILITY_RESOLVED","FACILITY_CLOSED"].includes(i.status)),f2:said("severity",F(i,"severity")),f3:colleague(F(i,"technicianRef")),f4:day(F(i,"dueAt"))}}
  :{id:i.id,ref:i.id.slice(0,8).toUpperCase(),state:WORK_STATE[i.status]??"NEW",version:i.version,urgent:F(i,"severity")==="CRITICAL"||i.status==="WORK_ESCALATED",without:ONLY_FOR_FAULT,
  values:{f0:assetName(all,F(i,"assetRef"))||F(i,"title"),f1:faultOf(F(i,"title"),F(i,"description"),assetName(all,F(i,"assetRef")),["WORK_COMPLETE_PENDING_VERIFICATION","WORK_VERIFIED"].includes(i.status)),f2:said("severity",F(i,"severity")),f3:colleague(F(i,"technicianRef")),f4:day(F(i,"dueAt"))}}))),
 createFields:async env=>{
  const assetsIn=await opsChoices(i=>i.recordType==="ASSET"&&i.status!=="RETIRED",assetLabel,env.signal);
  const techs=await technicianChoices(env.signal);
  if(!assetsIn)return null;
  return [
   // A machine of the register, or "not in the list": then the place is written and the service keeps a facility request (no assetRef needed).
   fd("f0","Asset","Équipement","select",true,[...assetsIn,NOT_LISTED]),
   fd("place","Place (room, ward) when it is not in the list","Lieu (salle, service) si hors liste","text",false),
   fd("f1","Fault","Panne","area",true),
   fd("f2","Severity","Gravité","select",true,[["Low","Faible"],["High","Élevée"],["Unsafe","Dangereux"]]),
   usual(fd("f4","Due","Échéance","date",true),facilityToday),
   later(techs?{...fd("f3","Technician","Technicien","select",false,techs),none:NO_TECH}:fd("f3","Technician","Technicien","text",false)),
  ];
 },
 create:async(v,key)=>{
  if(v.f0===NOT_LISTED[0]){
   // Not a machine of the register: the place and what is wrong are both required; the technician sorts it by kind when the work starts.
   if(!refOf(v.place??""))return bad("fault_place_required");
   if(!trim(v.f1))return bad("invalid_work_order");
   return opsPost("items",{recordType:"FACILITY_REQUEST",fields:{...clean({title:trim(v.f1).replace(/\s+/g," ").slice(0,160),locationRef:v.place,description:v.f1,severity:WORK_SEVERITY[v.f2??""]}),
    ...(v.f4?{dueAt:instant(v.f4)}:{})}},key);
  }
  const a=opsPick.get(v.f0??"");
  if(!a||!trim(v.f1)||!v.f4)return bad("invalid_work_order");
  return opsPost("items",{recordType:"WORK_ORDER",fields:{...clean({title:(F(a,"title")+": "+trim(v.f1)).slice(0,160),assetRef:a.id,description:v.f1,severity:WORK_SEVERITY[v.f2??""],
   technicianRef:staffPick.get(v.f3??"")}),dueAt:instant(v.f4)}},key);
 },
 actCheck:{
  cost:async()=>({notes:[],fields:[fd("amount","Amount","Montant","text"),usual(fd("currency","Currency","Devise","text"),()=>facilityCurrencyCode()??""),fd("centre","Charged to","Imputé à","text"),fd("note","Invoice or order number","Numéro de facture ou de commande","text",false)]}),
  paper:async()=>({notes:[],fields:[await hospitalChoice("service_document_kinds",PAPERS,fd("kind","Kind","Type","select")),fd("number","Number on the paper","Numéro du document","text"),fd("issuer","Issued by","Émis par","text")]}),
  a3:async row=>{const i=opsItem(row.id);return {fields:isFault(i)?[]:[usual(fd("ref",REF[0],REF[1],"text",true),i?F(i,"inspectionRef"):"")],notes:[]};},
  a0:async(row,lang)=>{
  const a=opsItem(row.id)&&opsItem(F(opsItem(row.id)!,"assetRef"));
  // A fault reported without a technician is given to one here; before, the step was refused and the person sent back.
  const techs=opsItem(row.id)&&!F(opsItem(row.id)!,"technicianRef")?await technicianChoices():null;
  // Usually the person who presses Start does the work; a name outside maintenance is refused by the service.
  const mine=techs?.length?await myChoice():"",me=techs?.some(x=>x[0]===mine)?mine:"";
  // The person who presses is written when they are in the maintenance list; otherwise a name is chosen: the only name of the list is never taken by itself.
  // A fault of a room is sorted by its kind (electricity, plumbing) when the work starts: the hospital's list.
  const f=opsItem(row.id),kind=f&&isFault(f)&&f.status==="FACILITY_REQUESTED"&&!F(f,"requestCategory")?[await hospitalChoice("facility_categories",FAULT_KINDS,fd("cat","Kind of fault","Type de panne","select"))]:[];
  return {fields:[...kind,...(techs?[{...usual(fd("tech","Technician","Technicien","select",true,techs),me),none:NO_TECH,ask:true}]:[])],
   notes:a&&offlineFirst(a.status)?[lang==="fr"?"L'équipement sera retiré du service pendant la réparation.":"The equipment is taken out of service during the repair."]:[]};
 }},
 acts:{
  part:async(row,v,key)=>{
   const n=Number(trim(v.qty).replace(",","."));
   if(!(n>0))return bad("invalid_quantity");
   return opsPost("maintenance/work-orders/"+row.id+"/parts",{...clean({partRef:refOf(v.part??""),lotRef:refOf(v.lot??""),unit:refOf(v.unit??"").slice(0,16)}),quantity:n},key);
  },
  cost:async(row,v,key)=>{
   const minor=parseMajor((v.amount??"").replace(/\s/g,""),currencyDigits(v.currency??""));
   if(minor===null)return bad("invalid_amount");
   return opsPost("maintenance/work-orders/"+row.id+"/costs",{amountMinor:minor,currency:upper(v.currency),...clean({costCentreRef:refOf(v.centre??""),noteRef:refOf(v.note??"")})},key);
  },
  paper:async(row,v,key)=>opsPost("maintenance/work-orders/"+row.id+"/service-references",{kind:trim(v.kind),externalRef:refOf(v.number??""),issuerName:trim(v.issuer)},key),
  /** A draft is opened against its asset, then given to its technician: two commands of one step. */
  a0:async(row,v,key)=>{
   const i=opsItem(row.id);
   if(!i)return bad("stale_version");
   let version=row.version??i.version;
   const technician=F(i,"technicianRef")||staffPick.get(v.tech??"");
   if(!technician)return bad("technician_required");
   if(isFault(i)){
    // No machine: the fault is sorted (kind and place), then given to its technician: two commands of one step.
    if(i.status==="FACILITY_REQUESTED"){
     const category=F(i,"requestCategory")||trim(v.cat);
     if(!category)return bad("fault_kind_required");
     const r=await http<{version:number}>("POST","/api/operations/proxy/M23/items/"+row.id+"/transitions",{key:sub(key,1),body:{action:"TRIAGE_REQUEST",expectedVersion:version,fields:{requestCategory:category,locationRef:refOf(F(i,"locationRef"))},commandId:sub(key,1)}});
     if(!r.ok)return fail(r);
     version=Number(r.data?.version??version+1);
    }
    return move({...row,version},"ASSIGN_REQUEST",{technicianRef:technician},key);
   }
   // The service opens work only on a machine out of use, so nobody treats a patient with it meanwhile.
   const asset=opsItem(F(i,"assetRef"));
   if(asset&&offlineFirst(asset.status)){
    const off=await move({id:asset.id,state:"",values:{},version:asset.version},"TAKE_OFFLINE",clean({description:(F(i,"description")||F(i,"title")).slice(0,500)}),sub(key,2));
    if(!off.ok)return off;
   }
   if(i.status==="WORK_DRAFT"){
    // A fault reported without a due day (from the ward) is due today; the service opens no work without one.
    const r=await http<{version:number}>("POST","/api/operations/proxy/M23/items/"+row.id+"/transitions",{key:sub(key,1),body:{action:"OPEN_WORK",expectedVersion:version,fields:F(i,"dueAt")?{}:{dueAt:instant(facilityToday())},commandId:sub(key,1)}});
    if(!r.ok)return fail(r);
    version=Number(r.data?.version??version+1);
   }
   return move({...row,version},"ASSIGN_WORK",{technicianRef:technician},key);
  },
  a1:async(row,v,key)=>move(row,"HOLD_FOR_PARTS",{stepReason:trim(v.why).slice(0,500)},key),
  a2:async(row,v,key)=>move(row,"PARTS_ARRIVED",{},key),
  /** Finishing records the technician's work against an inspection reference; the record is then signed by a second person. */
  a3:async(row,v,key)=>{const i=opsItem(row.id);if(isFault(i))return trim(v.why)?move(row,"RESOLVE_REQUEST",{description:trim(v.why)},key):bad("fault_work_required");return move(row,"COMPLETE_WORK",clean({inspectionRef:v.ref||(i?F(i,"inspectionRef"):""),description:v.why}),key);},
  a4:async(row,v,key)=>move(row,"ESCALATE_WORK",{stepReason:trim(v.why).slice(0,500)},key),
  a5:async(row,v,key)=>move(row,"RESUME_WORK",{},key),
  /** A repaired fault of a room is closed by another person, or sent back to its technician; one that was reported by mistake is cancelled. */
  close:async(row,v,key)=>move(row,"CLOSE_REQUEST",{},key),
  reopen:async(row,v,key)=>move(row,"REOPEN_REQUEST",{},key),
  cancel:async(row,v,key)=>move(row,"CANCEL_REQUEST",{},key),
 },
};
const execution:Conn={
 ...repairPage,
 why:OPS_WHY,actWhy:OPS_ACT,link:link("M23-S04"),
 list:opsList(all=>all.filter(i=>i.recordType==="WORK_ORDER"&&["WORK_COMPLETE_PENDING_VERIFICATION","WORK_VERIFIED"].includes(i.status)).map(i=>({id:i.id,ref:i.id.slice(0,8).toUpperCase(),state:i.status==="WORK_VERIFIED"?"DONE":"NEW",version:i.version,
  values:{f0:F(i,"title"),f1:F(i,"description"),f2:"",f3:"",f4:F(i,"inspectionRef")}}))),
 /** A maintenance record is written on a work order in progress: it completes the work with its findings and the calibration reference. */
 createFields:async env=>{
  const open=await opsChoices(i=>i.recordType==="WORK_ORDER"&&i.status==="WORK_ASSIGNED",i=>F(i,"title")||i.id.slice(0,8).toUpperCase(),env.signal);
  if(!open)return null;
  return [
   fd("f0","Work order","Ordre de travail","select",true,open),
   fd("f1","Findings","Constats","area",true),
   fd("f2","Parts used","Pièces utilisées","area",false),
   fd("f3","Calibration","Étalonnage","text",true),
   fd("f4","Tests after","Essais après","area",false),
  ];
 },
 create:async(v,key)=>{
  const w=opsPick.get(v.f0??"");
  if(!w)return bad("work_order_required");
  const text=[trim(v.f1),v.f2?"Parts: "+trim(v.f2):"",v.f4?"Tests: "+trim(v.f4):""].filter(Boolean).join(" | ").slice(0,2000);
  return move({id:w.id,state:"",values:{},version:w.version},"COMPLETE_WORK",clean({inspectionRef:v.f3,description:text}),key);
 },
 /** Signing is the independent verification: a person other than the technician, against a calibration the service holds as safe. */
 acts:{a0:async(row,v,key)=>{const r=await move(row,"VERIFY_WORK",{workOrderRef:row.id},key);return !r.ok&&r.error==="maker_checker_denied"?{...r,error:"another_person_must_sign"}:r;}},
};
/** The latest repair of an asset that a second person has verified. */
const repairOf=(asset:string)=>opsAll.filter(i=>i.recordType==="WORK_ORDER"&&i.status==="WORK_VERIFIED"&&F(i,"assetRef")===asset).at(0);
const returns:Conn={
 ...machinePage,goTo:machineSteps("returns"),
 /** The inspection written on the verified repair is shown ready; the person who returns the machine reads it, and may change it. */
 actCheck:{a0:async row=>{const w=repairOf(row.id);return {fields:[usual(fd("ref",REF[0],REF[1],"text",true),w?F(w,"inspectionRef"):"")],notes:[]};},
  a1:async()=>({notes:[],fields:[await hospitalChoice("disposal_methods",DISPOSAL,fd("method","Disposal","Élimination","select")),fd("disposal","Disposal evidence","Preuve d'élimination","text",false)]})},
 why:OPS_WHY,actWhy:OPS_ACT,link:link("M23-S05"),
 list:opsList(all=>all.filter(i=>i.recordType==="ASSET"&&["MAINTENANCE","OUT_OF_SERVICE_HOLD","RETIRED"].includes(i.status)).map(i=>({id:i.id,ref:F(i,"serial")||i.id.slice(0,8).toUpperCase(),state:i.status==="RETIRED"?"CLOSED":"PENDING",version:i.version,
  values:{f0:F(i,"title"),f1:F(i,"inspectionRef"),f2:codeWords(F(i,"conditionCode"))||F(i,"description"),f3:F(i,"disposalRef")}}))),
 /** Asking for a return takes an asset in service out for its checks; the safety tests and restrictions are written on it. */
 createFields:async env=>{
  const inService=await opsChoices(i=>i.recordType==="ASSET"&&i.status==="ACTIVE",assetLabel,env.signal);
  if(!inService)return null;
  return [
   fd("f0","Asset","Équipement","select",true,inService),
   fd("f1","Safety tests","Essais de sécurité","area",true),
   fd("f2","Restrictions","Restrictions","area",false),
   fd("f3","Disposal evidence","Preuve d'élimination","text",false),
  ];
 },
 create:async(v,key)=>{
  const a=opsPick.get(v.f0??"");
  if(!a)return bad("asset_required");
  const text=[trim(v.f1),v.f2?"Restrictions: "+trim(v.f2):""].filter(Boolean).join(" | ").slice(0,2000);
  return move({id:a.id,state:"",values:{},version:a.version},"TAKE_OFFLINE",clean({description:text,disposalRef:v.f3}),key);
 },
 acts:{
  /** Return to service names the verified work order of this asset (the latest one) and the inspection; a second person approves. */
  a0:async(row,v,key)=>{
   const w=repairOf(row.id);
   if(!w)return bad("maintenance_clearance_not_verified");
   return move(row,"RETURN_TO_SERVICE",{workOrderRef:w.id,inspectionRef:trim(v.ref)},key);
  },
  a1:async(row,v,key)=>{const i=opsItem(row.id);return move(row,"RETIRE",clean({disposalMethod:v.method,disposalRef:v.disposal||(i?F(i,"disposalRef"):"")}),key);},
 },
};

/* ---------- specialty clinics (M17) ---------- */
const CLINICS:Record<string,string>={obg:"OBGYN",ped:"PEDIATRICS_NEONATOLOGY",car:"CARDIOLOGY",den:"DENTISTRY",der:"DERMATOLOGY",end:"ENDOCRINOLOGY_CHRONIC",onc:"ONCOLOGY",reh:"REHABILITATION"};
const SPEC_STATE:Record<string,string>={REGISTERED:"NEW",ASSESSED:"PROGRESS",TREATMENT_FOLLOWUP:"PROGRESS",CLOSED:"DONE",CANCELLED:"REJECTED"};
/** Connects the drawn page of a clinic to the specialty service, for one package. */
function clinic(code:string,screen:string):Conn{
 return {
  /** The whole chart of the patient of the episode. */
  goTo:row=>row.patientRef?[{label:b("Open patient chart","Ouvrir le dossier du patient"),icon:"folder-open",screen,href:screenPath("M05-S01")+"?"+new URLSearchParams({patientId:row.patientRef}).toString()}]:[],
  why:b("The specialty service did not give the episodes of this clinic.","Le service des spécialités n'a pas fourni les épisodes de cette clinique."),
  actWhy:b("Enrolling and signing are done on the existing specialty screen, with a pathway the hospital approved.","L'inscription et la signature se font sur l'écran existant des spécialités, avec un parcours approuvé par l'hôpital."),link:link(screen),
  list:async({signal})=>{
   const r=await specialty<SpecRow[]>("GET","list",{query:{limit:100,package:code},signal});
   if(!r.ok)return failed(r);
   if(!Array.isArray(r.data))return {ok:false,phase:"unavailable"};
   return {ok:true,cut:r.data.length>=100?"end":undefined,rows:r.data.filter(x=>x.package_code===code).map(x=>({id:x.id,ref:x.id.slice(0,8).toUpperCase(),patientRef:x.patient_ref,state:SPEC_STATE[x.status]??"NEW",version:x.version,at:x.created_at,
    values:{f0:"",f1:"",f2:"",f3:short(x.responsible_clinician),f7:day(x.next_followup_due)}}))};
  },
  /** Enrolling names the patient, the clinic's approved pathway and the responsible clinician (the service requires all three). The sex is the
   * one recorded in the patient's registry record; the referral and team are kept as the enrolment's team note. */
  createFields:async env=>{
   pathwayPick.clear();   // before the reading: a failed one must not leave another clinic's pathways to choose
   const [staff,conf,me]=await Promise.all([staffChoices(env.signal),specialty<SpecConfig>("GET","config",{signal:env.signal}),myChoice(env.signal)]);
   if(!staff||!conf.ok)return null;
   for(const p of conf.data.pathways??[])if(p.package_code===code&&p.status==="APPROVED")pathwayPick.set(bi(p.label_en+" · v"+p.pathway_version,p.label_fr+" · v"+p.pathway_version),p.id);
   return [
    fd("f0","Patient record","Dossier","patient",true),
    later(fd("f2","Referral","Référence","text",false)),
    later(fd("f3","Team","Équipe","text",false)),
    // Shown in the reader's language; the stored pair is only what the form sends back.
    {...fd("pathway","Approved pathway","Parcours approuvé","select",true,[...pathwayPick.keys()].map(x=>[lg(x,"en"),lg(x,"fr")] as const)),vals:[...pathwayPick.keys()]},
    usual(fd("clinician","Responsible clinician","Clinicien responsable","select",true,staff),me),
    usual(fd("start","Episode start","Début de l'épisode","date",true),facilityToday),
   ];
  },
  /** Without an approved pathway nobody can be enrolled: said when the form opens, not after it is filled in. */
  createAbout:(_v,lang)=>pathwayPick.size?null:{notes:[],warn:lang==="fr"?"Aucun parcours approuvé n'a été trouvé pour cette clinique : aucun patient ne peut être inscrit. Il s'active sur l'écran existant des spécialités, sous Réglages des programmes."
   :"No approved pathway was found for this clinic, so no patient can be enrolled. The existing specialty screen switches it on, under Programme settings."},
  create:async(v,key)=>{
   const patientRef=trim(v.f0),pathwayId=pathwayPick.get(v.pathway??""),clinician=staffPick.get(v.clinician??"");
   if(!patientRef||!pathwayId||!clinician||!v.start)return bad("invalid_enrolment");
   const team=[trim(v.f3),v.f2?"Referral: "+trim(v.f2):""].filter(Boolean).join(" | ");
   if(team.length>240)return bad("text_over_240");
   return spec("enrol",{patientRef,packageCode:code,pathwayId,referralRef:null,responsibleClinician:clinician,teamNote:team||null,episodeStart:v.start},key);
  },
  actFields:{
   a0:[fd("content","Assessment","Évaluation","area",true)],
   a2:[fd("due","Next visit","Prochaine visite","date",true)],
  },
  /** Earlier assessments, treatments and visits, so the next clinician reads what was found and done. */
  history:async(row,env)=>{
   const d=await specialty<Episode>("GET","detail/"+row.id,{signal:env.signal});
   if(!d.ok)return null;
   if(!staffPick.size)await staffChoices(env.signal);
   const name=new Map([...staffPick].map(([label,id])=>[id,label]));
   return episodeLines(d.data,x=>name.get(x)??"");
  },
  actCheck:{a3:closingCheck,a4:closingCheck,
   a5:async(row,lang)=>{
    const d=await specialty<Episode>("GET","detail/"+row.id),open=d.ok?plannedVisits(d.data):[];
    if(!d.ok)return {notes:[],stop:lang==="fr"?"L'épisode n'a pas pu être lu.":"The episode could not be read."};
    if(!open.length)return {notes:[],stop:lang==="fr"?"Aucune visite n'est prévue.":"No visit is planned."};
    return {notes:[],fields:[{...fd("visit","Visit","Visite","select",true,open.map(x=>[visitLabel(x),visitLabel(x)] as const)),vals:open.map(x=>x.id)},
     {...fd("result","What happened","Résultat","select",true,[["Done","Faite"],["Missed","Manquée"]]),vals:["COMPLETED","MISSED"]}]};
   }},
  acts:{
   /** The first assessment signed moves the episode from registered to assessed (the service decides). */
   a0:async(row,v,key)=>spec("assess/"+row.id,{kindCode:"ASSESSMENT",content:{text:trim(v.content)},supersedesId:null},key),
   /** Treatment starts once, after the assessment; each treatment written is kept as its own record of the episode. */
   a1:async(row,v,key)=>{const s=await started(row,key);return s.ok?spec("assess/"+row.id,{kindCode:"TREATMENT",content:{text:trim(v.why)},supersedesId:null},key):s;},
   a2:async(row,v,key)=>{const s=await started(row,key);return s.ok?spec("followup/"+row.id,{dueOn:v.due,purposeCode:specCode(v.why)||"FOLLOW_UP"},key):s;},
   a3:async(row,v,key)=>closeEpisode(row,v,key,false),
   a4:async(row,v,key)=>closeEpisode(row,v,key,true),
   a5:async(row,v,key)=>spec("resolve/"+trim(v.visit),{result:v.result},key),
  },
 };
}
const pathwayPick=new Map<string,string>();
/** Before closing or transferring: what must be done first, and the hospital's own reasons as a list. */
const closingCheck:NonNullable<Conn["actCheck"]>[string]=async(row,lang)=>{
 const [conf,d]=await Promise.all([specialty<SpecConfig>("GET","config"),specialty<Episode>("GET","detail/"+row.id)]);
 if(!conf.ok||!d.ok)return {notes:[],stop:lang==="fr"?"L'épisode n'a pas pu être lu.":"The episode could not be read."};
 const reasons=(conf.data.closureReasons??[]).filter(x=>x.active);
 if(!reasons.length)return {notes:[],stop:lang==="fr"?"L'hôpital n'a pas encore enregistré de motif de clôture.":"The hospital has not recorded a closing reason yet."};
 return {notes:[],stop:closingStop(d.data,lang)??undefined,
  fields:[{...fd("closure","Closing reason","Motif de clôture","select",true,reasons.map(x=>[x.label_en,x.label_fr] as const)),vals:reasons.map(x=>x.code)}]};
};
const specCode=(t:string|undefined)=>code(t??"").replace(/^[^A-Z]+/,"").slice(0,64);
/** A specialty command: the step's key is the command attempt's key, so a retry replays it. */
async function spec(route:string,body:object,key:string):Promise<ActResult>{
 const attempt:CommandAttempt=Object.freeze({key,route,body:JSON.stringify(body),session:sessionMarker()});
 const r=await specialty<unknown>("POST",route,{body,attempt});
 return r.ok?{ok:true}:fail(r);
}
/** Moves an assessed episode into treatment and follow-up first (derived key), so the treatment or follow-up written lands on it. */
async function started(row:Row,key:string):Promise<ActResult>{
 const d=await specialty<{status:string;version:number}>("GET","detail/"+row.id);
 if(!d.ok)return fail(d);
 if(d.data.status!=="ASSESSED")return {ok:true};
 return spec("start/"+row.id,{expectedVersion:d.data.version},sub(key,1));
}
/** Closing needs a closure reason the hospital set (matched by code or label); a transfer goes to the facility named on the patient's referral. */
async function closeEpisode(row:Row,v:Record<string,string>,key:string,transfer:boolean):Promise<ActResult>{
 const [conf,d]=await Promise.all([specialty<SpecConfig>("GET","config"),specialty<{status:string;version:number;patient_ref:string}>("GET","detail/"+row.id)]);
 if(!conf.ok)return fail(conf);
 if(!d.ok)return fail(d);
 const typed=trim(v.closure).toLowerCase();
 const reason=(conf.data.closureReasons??[]).find(x=>x.active&&[x.code,x.label_en,x.label_fr].some(y=>y.toLowerCase()===typed));
 if(!reason)return bad("closure_reason_unknown");
 let facility:string|null=null;
 if(transfer){
  const r=await http<unknown>("GET","/api/referrals/proxy/list?limit=100");
  if(!r.ok)return fail(r);
  const mine=(itemsOf(r.data)??[]).filter(x=>str(x.patient_ref??x.patientRef)===d.data.patient_ref&&/^[0-9a-f-]{36}$/i.test(str(x.recipient_facility)));
  facility=mine.length?str(mine[mine.length-1].recipient_facility):null;
  if(!facility)return bad("no_referral_facility");
 }
 return spec("close/"+row.id,{expectedVersion:d.data.version,closureReasonCode:reason.code,transferFacility:facility,outcome:{text:trim(v.why)}},key);
}

/* ---------- statistics (analytics and the statistics proxy) ---------- */
const STAT_WHY=b("The statistics service did not give these figures.","Le service de statistiques n'a pas fourni ces chiffres.");
function periodOf(){const to=facilityToday();const d=new Date(to+"T12:00:00Z");d.setUTCDate(d.getUTCDate()-30);return {from:d.toISOString().slice(0,10),to};}
const noMore=b("The figures are read only; a figure is changed where it comes from.","Les chiffres sont en lecture seule ; un chiffre se corrige là où il naît.");
/** The name of a statistics area in both languages; a code is never shown to staff. */
const areaBi=(a:string):string=>{const k="area."+a.toLowerCase();const e=(statWords.en as Record<string,string>)[k],f=(statWords.fr as Record<string,string>)[k];return e?bi(e,f??e):codeWords(a);};
/** What a figure counts and its unit, in both languages. */
const COUNTED:Record<string,string>={PEOPLE:bi("People","Personnes"),VISITS:bi("Visits","Visites"),EVENTS:bi("Events","Événements"),ITEMS:bi("Items","Éléments"),BED_DAYS:bi("Bed-days","Journées-lit"),
 MONEY:bi("Money","Montant"),STOCK:bi("Stock","Stock"),COUNT:bi("Number","Nombre"),PERCENT:bi("Percent","Pourcentage"),RATIO:bi("Ratio","Rapport"),DAYS:bi("Days","Jours"),HOURS:bi("Hours","Heures"),
 MINUTES:bi("Minutes","Minutes"),AMOUNT:bi("Amount","Montant"),QUANTITY:bi("Quantity","Quantité")};
const counted=(k:string)=>COUNTED[k]??codeWords(k);
/** Joins values that may differ by language, one text for each language. */
const both=(sep:string,...v:string[])=>bi(v.map(x=>lg(x,"en")).filter(Boolean).join(sep),v.map(x=>lg(x,"fr")).filter(Boolean).join(sep));
/** The names of the figures of some areas, by their key; read once for each area. A figure whose name is not read keeps its key in words. */
const figureNames=new Map<string,string>(),figureAreas=new Set<string>();
const figureName=(k:string)=>figureNames.get(k)??codeWords(k.split(".").pop());
async function readFigures(areas:readonly string[],signal?:AbortSignal){
 const p=periodOf();
 await Promise.all([...new Set(areas.map(a=>a.toLowerCase()))].filter(a=>a&&!figureAreas.has(a)).map(async a=>{
  const r=await loadArea(a as never,{...p,signal});
  if(!r.ok)return;
  figureAreas.add(a);
  for(const x of [...r.data.indicators,...r.data.notCaptured])figureNames.set(x.key,bi(x.en,x.fr));
 }));
}
/** The figures to choose from, by area and name: nobody types a key. The key names its area too, so the area is not asked. */
async function figureField(k:string,en:string,fr:string,signal?:AbortSignal):Promise<FieldDef|null>{
 await readFigures(STAT_AREAS,signal);
 const l=[...figureNames].map(([key,name])=>[key,both(": ",areaBi(key.split(".")[0]),name)] as const).sort((a,b)=>a[1].localeCompare(b[1]));
 return l.length?{...fd(k,en,fr,"select",true,l.map(([,n])=>[lg(n,"en"),lg(n,"fr")] as const)),vals:l.map(([key])=>key)}:null;
}
/** Connects a drawn figures page to the statistics of its areas. */
function statConn(areas:string[],kind:"ops"|"clinical"|"finance"):Conn{
 return {why:STAT_WHY,actWhy:noMore,
  list:async({signal})=>{
   const p=periodOf(),out:Row[]=[];let ok=0,last:ListResult={ok:false,phase:"unavailable"};
   await Promise.all(areas.map(async a=>{
    const r=await loadArea(a as never,{...p,signal});
    if(!r.ok){last=nFail(r);return;}
    ok++;
    const ind=new Map(r.data.indicators.map(i=>[i.key,i]));
    for(const x of r.data.rows){
     // A sum of money is given for each currency, never as one total: that split is the total. Every other split stays on the statistics pages.
     const split=Object.keys(x.breakdown??{}),currency=x.breakdown?.currency;
     if(split.length&&!(split.length===1&&currency))continue;
     // A count comes both whole and by currency: only the whole one is listed, else the same line stands there twice.
     if(currency&&ind.get(x.indicator)?.unit!=="AMOUNT")continue;
     const i=ind.get(x.indicator),name=i?bi(i.en,i.fr):x.indicator,state=x.status==="OBSERVED"?"ACTIVE":"OFF",period=p.from.slice(8)+"/"+p.from.slice(5,7)+" - "+p.to.slice(8)+"/"+p.to.slice(5,7);
     const read={status:x.status,value:x.value??x.numerator??"",unit:i?.unit??"",dims:x.breakdown??{}} as Parameters<typeof displayValue>[0];
     const val=bi(displayValue(read,"en"),displayValue(read,"fr"));
     // A plain count has no denominator: its number stands under "Numerator", so that a counted figure is never shown as a dash.
     out.push({id:a+":"+x.indicator+(currency?":"+currency:""),ref:areaBi(a),state,at:r.data.cutoff,values:kind==="ops"?{f0:name,f1:val,f2:i?both(" · ",counted(i.counts),counted(i.unit)):"",f3:period,f4:r.data.cutoff?hhmm(r.data.cutoff):""}
      :kind==="clinical"?{f0:name,f1:x.numerator??(x.denominator==null?val:""),f2:x.denominator??"",f3:"",f4:period}
      // Under "Amount" a number that is not money says what it counts.
      :{f0:name,f1:x.status==="OBSERVED"&&i&&i.unit!=="AMOUNT"?both(" ",val,bi("("+lg(counted(i.counts),"en").toLowerCase()+")","("+lg(counted(i.counts),"fr").toLowerCase()+")")):val,f2:"",f3:period}});
    }
   }));
   return ok?{ok:true,rows:out}:last;
  }};
}
type Rep={id:string;reportKey:string;nameEn:string;nameFr:string;metricKeys:string[];requiredPermission:string;status:string;version:number;maxPeriodDays?:number};
/** Who may run a report: the permission the service checks, and its words. */
const MAY_RUN=[["m28:read_operations","Staff who read hospital activity","Personnel qui lit l'activité de l'hôpital"],["m28:read_clinical","Staff who read clinical figures","Personnel qui lit les chiffres cliniques"],
 ["m28:read_financial","Staff who read financial figures","Personnel qui lit les chiffres financiers"]] as const;
const mayRun=(p:string)=>{const x=MAY_RUN.find(m=>m[0]===p);return x?bi(x[1],x[2]):codeWords(p.split(":").pop());};
/** The approved indicators by key, with their names; empty when they could not be read. */
async function metricNames(signal?:AbortSignal):Promise<Map<string,string>>{
 const r=await analytics<Page<Metric>>("GET","metrics",{query:{size:100,status:"APPROVED"},signal});
 const l=!r.ok?[]:Array.isArray(r.data)?r.data as unknown as Metric[]:r.data?.items??[];
 return new Map(l.filter(x=>x.status==="APPROVED").map(x=>[x.metricKey,bi(x.nameEn,x.nameFr)]));
}
const catalogue:Conn={
 createJobs:["stat"],
 /** A report that may be run is as it should be: it is not work that waits. */
 settled:["ACTIVE","OFF"],
 why:b("The analytics service did not give the report catalogue.","Le service d'analyse n'a pas fourni le catalogue des rapports."),
 actWhy:b("Running a report needs a period and the report's own parameters; adding one goes through approval by a second person in the analytics workbench.","Lancer un rapport demande une période et ses paramètres ; en ajouter un passe par l'approbation d'une seconde personne dans le poste d'analyse."),
 list:async({signal})=>{
  const [r,names]=await Promise.all([analytics<Page<Rep>>("GET","reports",{query:{size:100},signal}),metricNames(signal)]);
  if(!r.ok)return nFail(r);
  const l=Array.isArray(r.data)?r.data as unknown as Rep[]:r.data?.items;
  if(!Array.isArray(l))return {ok:false,phase:"unavailable"};
  return {ok:true,rows:l.map(x=>({id:x.id,ref:x.maxPeriodDays?bi("Up to "+x.maxPeriodDays+" days",x.maxPeriodDays+" jours au plus"):"",state:x.status==="APPROVED"?"ACTIVE":/RETIRED|ARCHIVED/.test(x.status)?"OFF":"PENDING",version:x.version,
   values:{f0:bi(x.nameEn,x.nameFr),f1:mayRun(x.requiredPermission),f2:both(", ",...(x.metricKeys??[]).map(k=>names.get(k)??codeWords(k.split(".").pop()))),f3:""}}))};
 },
 /** A report lists the indicators it shows (their keys) and the permission a person needs to run it; it waits for a second person's approval. */
 createFields:async env=>{
  const names=await metricNames(env.signal),keys=[...names.keys()];
  return [
   fd("f0","Report","Rapport","text",true),
   {...fd("f1","Who may run it","Qui peut le lancer","select",true,MAY_RUN.map(m=>[m[1],m[2]] as const)),vals:MAY_RUN.map(m=>m[0]),init:MAY_RUN[0][0]},
   {...fd("f2","Indicators shown","Indicateurs présentés","ticks",true,keys.map(k=>[lg(names.get(k)!,"en"),lg(names.get(k)!,"fr")] as const)),vals:keys},
   usual(fd("maxDays","Longest period, in days","Période la plus longue, en jours","number",true),"31"),
  ];
 },
 create:async(v,key)=>{
  const name=trim(v.f0),reportKey=keyOf(name),metricKeys=(v.f2??"").split(/[\s,;]+/).map(x=>x.trim()).filter(Boolean),max=Number(v.maxDays);
  if(!/^[a-z][a-z0-9_.]{1,63}$/.test(reportKey)||!metricKeys.length||!Number.isInteger(max))return bad("invalid_report");
  return act(await analytics("POST","reports",{key,body:{reportKey,nameEn:name,nameFr:name,metricKeys,maxPeriodDays:max,requiredPermission:trim(v.f1)}}));
 },
 acts:{
  /** Runs the report over the period asked for; the run is queued and its figures are read on the results page offered above the list. */
  a0:async(row,v,key)=>!v.from||!v.to||v.to<v.from?bad("invalid_period"):act(await analytics("POST","reports/"+encodeURIComponent(row.id)+"/runs",{key,body:{periodStart:v.from,periodEnd:v.to}})),
  a1:async(row,v,key)=>act(await analytics("POST","reports/"+encodeURIComponent(row.id)+"/retirement",{key,body:{expectedVersion:row.version,reason:trim(v.why)}})),
 },
 actFields:{a0:[usual(fd("from","Period from","Période du","date",true),()=>periodOf().from),usual(fd("to","Period to","Période au","date",true),()=>periodOf().to)]},
 /** The run keeps no reason, so none is asked. */
 noReason:["a0"],
 also:{label:b("See the results of the reports","Voir les résultats des rapports"),href:screenPath("M28-S04")},
 jobs:{},
};
/** A drawn name as the service's key form: lower case letters, digits, dots and underscores (the same rule the indicator form uses). */
const keyOf=(name:string)=>name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"_").replace(/^[^a-z]+|_+$/g,"").slice(0,64);
type Exp={id:string;nameEn?:string;nameFr?:string;reportKey:string;periodStart:string;periodEnd:string;format:string;status:string;expiresAt?:string|null;version?:number};
type Run={id:string;reportKey:string;nameEn:string;nameFr:string;periodStart:string;periodEnd:string;status:string};
const runPick=new Map<string,string>();
const history_:Conn={
 createJobs:["stat"],
 why:b("The analytics service did not give the report exports.","Le service d'analyse n'a pas fourni les exports de rapports."),
 actWhy:b("An export is approved by a second person in the analytics workbench, which shows its purpose and file.","Un export est approuvé par une seconde personne dans le poste d'analyse, qui en montre le motif et le fichier."),
 list:async({signal})=>{
  // An export names its report by key: the name staff know comes from the catalogue.
  const [r,reps]=await Promise.all([analytics<Page<Exp>>("GET","exports",{query:{size:100},signal}),analytics<Page<Rep>>("GET","reports",{query:{size:100},signal})]);
  const named=new Map((reps.ok?Array.isArray(reps.data)?reps.data as unknown as Rep[]:reps.data?.items??[]:[]).map(x=>[x.reportKey,bi(x.nameEn,x.nameFr)]));
  if(!r.ok)return nFail(r);
  const l=Array.isArray(r.data)?r.data as unknown as Exp[]:r.data?.items;
  if(!Array.isArray(l))return {ok:false,phase:"unavailable"};
  return {ok:true,rows:l.map(x=>({id:x.id,ref:dayShown(x.periodStart)+" - "+dayShown(x.periodEnd),state:/PEND|REQUEST/.test(x.status)?"PENDING":/REJECT|DENIED/.test(x.status)?"REJECTED":/EXPIR/.test(x.status)?"CLOSED":"DONE",version:x.version,
   values:{f0:named.get(x.reportKey)??codeWords(x.reportKey.split(".").pop()),f1:dayShown(x.periodStart)+" - "+dayShown(x.periodEnd),f2:x.format,f3:dayShown(x.expiresAt)}}))};
 },
 /** An export is asked for on a finished run of a report; its scope is the purpose the second person reads before approving. The service
  * writes the file as CSV and sets its expiry. */
 createFields:async env=>{
  const r=await analytics<Page<Run>>("GET","runs",{query:{size:100,status:"SUCCEEDED"},signal:env.signal});
  if(!r.ok)return null;
  const l=Array.isArray(r.data)?r.data as unknown as Run[]:r.data?.items??[];
  runPick.clear();for(const x of l)runPick.set(x.id,both(" · ",bi(x.nameEn,x.nameFr),dayShown(x.periodStart)+" - "+dayShown(x.periodEnd)));
  return [
   {...fd("f0","Report","Rapport","select",true,[...runPick.values()].map(x=>[lg(x,"en"),lg(x,"fr")] as const)),vals:[...runPick.keys()]},
   fd("f1","What it is for","Motif de l'export","area",true),
   fd("f2","Format","Format","select",true,[["CSV","CSV"]]),
  ];
 },
 create:async(v,key)=>{
  const run=runPick.has(v.f0??"")?v.f0:"";
  if(!run)return bad("run_required");
  return act(await analytics("POST","runs/"+encodeURIComponent(run)+"/exports",{key,body:{format:v.f2||"CSV",purpose:trim(v.f1)}}));
 },
 acts:{
  a0:async(row,v,key)=>act(await analytics("POST","exports/"+encodeURIComponent(row.id)+"/decision",{key,body:{expectedVersion:row.version,approve:true,note:trim(v.why)}})),
  a1:async(row,v,key)=>act(await analytics("POST","exports/"+encodeURIComponent(row.id)+"/decision",{key,body:{expectedVersion:row.version,approve:false,note:trim(v.why)}})),
  /** The approved file goes to the person's computer; the service records who fetched it. */
  file:async(row,v,key)=>{
   const r=await analytics<{filename:string;content:string}>("POST","exports/"+encodeURIComponent(row.id)+"/download",{key,body:{}});
   if(!r.ok)return act(r);
   const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([r.data.content],{type:"text/csv;charset=utf-8"}));a.download=r.data.filename;
   document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
   return act(r);
  },
 },
 quick:["file"],
 moreActs:[{id:"file",en:"Download",fr:"Télécharger",icon:"download",from:["DONE"],to:"",by:["stat","chief","director"],second:false,reason:false,confirm:false}],
 jobs:{},
};
type SRep={id:string;reportType:string;periodStart:string;periodEnd:string;status:string;version:number;revisionNo?:number;submittedAt?:string|null;recipient?:string|null;totalRows?:number|null};
/** The names of the hospital's reports in both languages, by type; a type whose name was not read is shown in words. */
const reportNames=new Map<string,string>();
const reportName=(k:string)=>reportNames.get(k)??codeWords(k);
async function reports(signal?:AbortSignal):Promise<{ok:true;list:SRep[]}|{ok:false;res:ListResult}>{
 const [r]=await Promise.all([analytics<Page<SRep>>("GET","stat-reports",{query:{size:100},signal}),
  reportNames.size?null:analytics<{key:string;en:string;fr:string}[]>("GET","stat-report-types",{signal}).then(t=>{if(t.ok&&Array.isArray(t.data))for(const x of t.data)reportNames.set(x.key,bi(x.en,x.fr));})]);
 if(!r.ok)return {ok:false,res:nFail(r)};
 const l=Array.isArray(r.data)?r.data as unknown as SRep[]:r.data?.items;
 return Array.isArray(l)?{ok:true,list:l}:{ok:false,res:{ok:false,phase:"unavailable"}};
}
/** The submission routes of the statistics contract (StatReportService.ROUTES). */
const ROUTES=["DHIS2_ENTRY","DISTRICT_HANDOVER","EMAIL","PAPER","OTHER"] as const;
const REP_STATE:Record<string,string>={DRAFT:"NEW",RETURNED:"NEW",READY:"PENDING",APPROVED:"OK",SUBMITTED:"SENT",ACKNOWLEDGED:"DONE",SUPERSEDED:"CLOSED"};
/** The figures of a report, with its print and its file, are on the page of the monthly reports. */
const openReport=(row:Row):GoTo[]=>[{label:b("Open the report","Ouvrir le rapport"),icon:"eye",screen:"submissions",href:screenPath("M28-S24")+"?report="+encodeURIComponent(row.id)}];
const submissions:Conn={
 createJobs:["stat"],goTo:openReport,
 /** Another person approves the report afterwards, so sending it for approval needs no tick. */
 quick:["a0"],plain:["a0"],
 why:b("The analytics service did not give the statistical reports.","Le service d'analyse n'a pas fourni les rapports statistiques."),
 actWhy:b("Submitting needs the route and recipient, and the receipt needs its reference; the statistics workbench records them with the signed figures.","La transmission demande la voie et le destinataire, l'accusé sa référence ; le poste de statistiques les saisit avec les chiffres signés."),
 list:async({signal})=>{const r=await reports(signal);return r.ok?{ok:true,rows:r.list.map(x=>({id:x.id,ref:"",state:REP_STATE[x.status]??"NEW",version:x.version,
  values:{f0:reportName(x.reportType),f1:dayShown(x.periodStart)+" - "+dayShown(x.periodEnd),f2:x.totalRows!=null?x.totalRows?x.totalRows+bi(" figures"," chiffres"):bi("No figures yet","Aucun chiffre pour le moment"):""}}))}:r.res;},
 acts:{
  a0:async(row,v,key)=>act(await analytics("POST","stat-reports/"+encodeURIComponent(row.id)+"/ready",{body:{expectedVersion:row.version},key})),
  a1:async(row,v,key)=>act(await analytics("POST","stat-reports/"+encodeURIComponent(row.id)+"/decision",{body:{expectedVersion:row.version,approve:true,note:v.why??""},key})),
  a2:async(row,v,key)=>act(await analytics("POST","stat-reports/"+encodeURIComponent(row.id)+"/decision",{body:{expectedVersion:row.version,approve:false,note:v.why??""},key})),
  a3:async(row,v,key)=>act(await analytics("POST","stat-reports/"+encodeURIComponent(row.id)+"/submission",{key,body:{expectedVersion:row.version,route:back(v.route,ROUTES),recipient:trim(v.recipient),...(trim(v.receipt)?{receiptRef:trim(v.receipt)}:{})}})),
  a4:async(row,v,key)=>act(await analytics("POST","stat-reports/"+encodeURIComponent(row.id)+"/acknowledgement",{key,body:{expectedVersion:row.version,receiptRef:trim(v.why).slice(0,200)}})),
  /** A revision opens a new draft of the signed report; the signed one stays as it was. */
  a5:async(row,v,key)=>act(await analytics("POST","stat-reports/"+encodeURIComponent(row.id)+"/revision",{key,body:{expectedVersion:row.version,reason:trim(v.why)}})),
 },
 actFields:{a3:[fd("route","How it is sent","Mode d'envoi","select",true,words(ROUTES)),fd("recipient","Recipient","Destinataire","text",true),fd("receipt","Receipt reference (if known)","Référence d'accusé (si connue)","text",false)]},
 /** A report starts on the page that reads the hospital's figures into it; a report typed here would go out empty. The form opens at once there. */
 createHref:screenPath("M28-S24")+"?do=new",
 also:{label:b("See the reports that are due","Voir les rapports à produire"),href:screenPath("M28-S24")},
 jobs:{},
};
const archive:Conn={
 why:submissions.why,actWhy:noMore,goTo:openReport,
 list:async({signal})=>{const r=await reports(signal);return r.ok?{ok:true,rows:r.list.filter(x=>["SUBMITTED","ACKNOWLEDGED","SUPERSEDED"].includes(x.status)).map(x=>({id:x.id,ref:dayShown(x.periodStart)+" - "+dayShown(x.periodEnd),state:"CLOSED",version:x.version,
  values:{f0:reportName(x.reportType),f1:String(x.revisionNo??""),f2:dayShown(x.submittedAt),f3:str(x.recipient)}}))}:r.res;},
};
type Manual={id:string;area:string;periodStart:string;periodEnd:string;value:string;note?:string|null;status:string;indicatorKey:string;registerName?:string|null};
const areas:Conn={
 why:b("The analytics service did not give the paper register totals.","Le service d'analyse n'a pas fourni les totaux des registres papier."),
 actWhy:b("A paper register total names its ward, indicator and coverage; the statistics workbench takes them.","Le total d'un registre papier nomme son service, son indicateur et sa couverture ; le poste de statistiques les prend."),
 list:async({signal})=>{
  const r=await analytics<Page<Manual>>("GET","stat-manual-entries",{query:{size:100},signal});
  if(!r.ok)return nFail(r);
  const l=Array.isArray(r.data)?r.data as unknown as Manual[]:r.data?.items;
  if(!Array.isArray(l))return {ok:false,phase:"unavailable"};
  await readFigures(l.map(x=>x.area),signal);
  return {ok:true,rows:l.map(x=>{manualRaw.set(x.id,x);return {id:x.id,ref:figureName(x.indicatorKey),state:x.status==="REVIEWED"?"DONE":x.status==="REJECTED"?"REJECTED":"OPEN",values:{f0:areaBi(x.area),f1:dayShown(x.periodStart)+" - "+dayShown(x.periodEnd),f2:x.value,f3:str(x.note)}};})};
 },
 /** A paper register total names its area, indicator, period and register; what the register did not capture makes the coverage partial. */
 createFields:async env=>[
  await figureField("indicator","What was counted","Ce qui a été compté",env.signal)??fd("indicator","Indicator key","Clé de l'indicateur","text",true),
  usual(fd("from","Period from","Période du","date",true),()=>periodOf().from),
  usual(fd("to","Period to","Période au","date",true),()=>periodOf().to),
  fd("register","Paper register","Registre papier","text",true),
  fd("f2","Figure","Chiffre","number",true),
  fd("f3","Not captured","Non saisi","area",false),
 ],
 create:async(v,key)=>{
  const area=trim(v.indicator).split(".")[0];
  if(!area||!v.from||!v.to)return bad("invalid_manual_entry");
  return act(await analytics("POST","stat-manual-entries",{key,body:{area,indicatorKey:trim(v.indicator),periodStart:v.from,periodEnd:v.to,registerName:trim(v.register),
   value:trim(v.f2),coverage:trim(v.f3)?"PARTIAL":"FULL",...(trim(v.f3)?{note:trim(v.f3)}:{})}}));
 },
 actFields:{a0:[fd("figure","Figure","Chiffre","number",true)]},
 acts:{
  /** Another total of the same register, area, indicator and period; the reason is kept as its note. The first total stays as it was. */
  a0:async(row,v,key)=>{
   const x=manualRaw.get(row.id);
   if(!x)return bad("stale_version");
   return act(await analytics("POST","stat-manual-entries",{key,body:{area:x.area,indicatorKey:x.indicatorKey,periodStart:day(x.periodStart),periodEnd:day(x.periodEnd),
    registerName:str(x.registerName)||x.indicatorKey,value:trim(v.figure),coverage:"PARTIAL",note:trim(v.why)}}));
  },
  a1:async(row,v,key)=>act(await analytics("POST","stat-manual-entries/"+encodeURIComponent(row.id)+"/review",{key,body:{approve:true,note:""}})),
 },
 /** The service gives the check of a paper total to the director: nobody validates the figure they typed. */
 jobs:{a1:["director"]},
};
/** The statistics areas the registers of this drawing read (the same list as the operations, clinical and financial registers). */
const STAT_AREAS=["OUTPATIENT","INPATIENT","APPOINTMENTS","TRIAGE","MORTALITY","MATERNITY","LABORATORY","IMAGING","QUALITY","FINANCE"] as const;
const manualRaw=new Map<string,Manual>();
type Corr={id:string;area:string;indicatorKey:string;sourceRef?:string|null;issue:string;ownerService:string;status:string;version:number;raisedAt?:string|null};
const quality:Conn={
 why:b("The analytics service did not give the data checks.","Le service d'analyse n'a pas fourni les contrôles de données."),
 actWhy:b("A check is raised and closed with the figure it concerns and the resolution text; the statistics workbench records both.","Un contrôle se lève et se clôt avec le chiffre concerné et le texte de résolution ; le poste de statistiques enregistre les deux."),
 list:async({signal})=>{
  const r=await analytics<Page<Corr>>("GET","stat-corrections",{query:{size:100},signal});
  if(!r.ok)return nFail(r);
  const l=Array.isArray(r.data)?r.data as unknown as Corr[]:r.data?.items;
  if(!Array.isArray(l))return {ok:false,phase:"unavailable"};
  await readFigures(l.filter(x=>x.indicatorKey).map(x=>x.area),signal);
  return {ok:true,rows:l.map(x=>({id:x.id,ref:areaBi(x.area),state:x.status==="RESOLVED"?"DONE":x.status==="WITHDRAWN"?"CLOSED":x.status==="SENT"?"SENT":"OPEN",version:x.version,at:x.raisedAt??undefined,
   // The reference is shown when it is a record; the key of a figure is its name again.
   values:{f0:x.indicatorKey?figureName(x.indicatorKey):areaBi(x.area),f1:x.sourceRef&&x.sourceRef!==x.indicatorKey?x.sourceRef:areaBi(x.area),f2:x.issue,f3:x.ownerService}}))};
 },
 /** A check names the figure or record (a reference without spaces, so it cannot carry a name), the problem and the service asked to look. */
 createFields:async env=>[
  await figureField("figure","Figure to check","Chiffre à vérifier",env.signal)??fd("figure","Indicator key","Clé de l'indicateur","text",true),
  fd("f2","Problem","Problème","area",true),
  fd("f3","Asked of (department)","Demandé à (service)","text",true),
  later(fd("f1","Record reference, without a name","Référence du dossier, sans nom","text",false)),
  later(fd("f0","Note for the report","Note pour le rapport","text",false)),
 ],
 create:async(v,key)=>{
  // The key of the figure starts with its area; without a record, the figure itself is the reference.
  const figure=trim(v.figure),area=figure.split(".")[0];
  if(!area)return bad("invalid_correction");
  return act(await analytics("POST","stat-corrections",{key,body:{area,indicatorKey:figure,sourceRef:trim(v.f1)||figure,issue:trim(v.f2),ownerService:trim(v.f3),...(trim(v.f0)?{reportingNote:trim(v.f0)}:{})}}));
 },
 acts:{
  /** Ask for correction: the check goes to the service named, with the reason (OPEN to SENT). */
  a0:async(row,v,key)=>trim(v.why)?act(await analytics("POST","stat-corrections/"+encodeURIComponent(row.id)+"/request",{key,body:{expectedVersion:row.version,reason:trim(v.why)}})):bad("reason_required"),
  a1:async(row,v,key)=>act(await analytics("POST","stat-corrections/"+encodeURIComponent(row.id)+"/resolution",{key,body:{expectedVersion:row.version,resolution:trim(v.why),withdraw:false}})),
 }};
type Tpl={id:string;reportType:string;formName:string;revision:string;status?:string;cells?:number;mappedCells?:number;activations?:unknown[]};
const reportforms:Conn={
 why:b("The analytics service did not give the report forms.","Le service d'analyse n'a pas fourni les formulaires de rapport."),
 actWhy:b("A form version carries its full layout; the statistics workbench loads and activates it.","Une version de formulaire porte toute sa mise en page ; le poste de statistiques la charge et l'active."),
 list:async({signal})=>{
  const t=await analytics<unknown>("GET","stat-report-types",{signal});
  if(!t.ok)return nFail(t);
  const types=itemsOf(t.data);
  if(!types)return {ok:false,phase:"unavailable"};
  const rows:Row[]=[];let ok=false,bad:ListResult={ok:false,phase:"unavailable"};
  await Promise.all(types.map(async ty=>{
   const k=str(ty.key);if(!k)return;
   const r=await analytics<{items?:Tpl[]}|Tpl[]>("GET","stat-templates",{query:{reportType:k},signal});
   if(!r.ok){bad=nFail(r);return;}
   ok=true;
   const l=Array.isArray(r.data)?r.data:r.data?.items??[];
   for(const x of l)rows.push({id:x.id,ref:x.revision,state:x.status==="RETIRED"?"OFF":x.activations&&x.activations.length?"ACTIVE":"NEW",values:{f0:x.formName,f1:x.revision,f2:x.cells!=null?x.cells+" / "+(x.mappedCells??0):""}});
  }));
  return ok||!types.length?{ok:true,rows}:bad;
 },
 /** A new version is read from the ministry's file on its own page, which checks it and shows it before it is kept: nobody types a layout here. */
 createHref:screenPath("M28-S27"),
 acts:{
  /** Retire: the form version is taken out of use with its reason; the version itself is kept unchanged. */
  a0:async(row,v,key)=>trim(v.why)?act(await analytics("POST","stat-templates/"+encodeURIComponent(row.id)+"/retirement",{key,body:{reason:trim(v.why)}})):bad("reason_required"),
  /** From this month on, new reports use this version; reports already made keep theirs. */
  use:async(row,v,key)=>/^\d{4}-\d{2}-\d{2}$/.test(v.from??"")?act(await analytics("POST","stat-templates/"+encodeURIComponent(row.id)+"/activation",{key,body:{effectiveFrom:v.from.slice(0,7)}})):bad("invalid_effective_from"),
 },
 moreActs:[{id:"use",en:"Put in force",fr:"Mettre en vigueur",icon:"check",from:["NEW"],to:"ACTIVE",by:["stat"],second:false,reason:false,confirm:false}],
 actFields:{use:[fd("from","In force from the month of","En vigueur à partir du mois de","date",true)]},
};

/** A source of figures with the fields each of its entries carries. */
type Source={key:string;name:string;domain:string;fields:string[]};
const sourceOf=new Map<string,Source>();
/** What the fields of an entry are called on the form. A field that names or dates something cannot be added up. */
const addsUp=(f:string)=>!/(^|_)(id|ref|key|code|type|kind|status|state|currency|name|date|at|on|sex|unit|ward|reason)$/.test(f);
/**
 * The definition the service calculates, from the choices of the form: "source|COUNT" or "source|SUM|field", a condition "source|field" with its value,
 * and whether the figure is shared by all the entries. Source, domain, unit and currency follow from the choice; nobody is asked for them.
 */
export function indicatorFrom(v:Record<string,string|undefined>,sources:ReadonlyMap<string,Source>):{domain:string;unit:string;definition:Record<string,unknown>}|null{
 const [key,agg,field]=trim(v.f1).split("|"),src=sources.get(key),[whereKey,where]=trim(v.only).split("|"),value=trim(v.value),share=trim(v.f2)==="ALL";
 if(!src||agg!=="COUNT"&&!(agg==="SUM"&&field))return null;
 // A condition belongs to the same source and says its value; a share without a condition would always be 100 %.
 if(!!where!==!!value||where&&whereKey!==key||share&&!where)return null;
 const term=agg==="SUM"?{agg,field}:{agg},money=agg==="SUM"&&src.fields.includes("currency");
 const unit=share?"PERCENT":money?"AMOUNT":agg==="SUM"&&/minutes?$/.test(field)?"MINUTES":"COUNT";
 return {domain:src.domain,unit,definition:{schemaVersion:1,source:key,numerator:where?{...term,where:[{field:where,op:"eq",value}]}:term,
  ...(share?{denominator:term}:{}),...(money?{currencyField:"currency"}:{}),frequency:(v.f3||"MONTHLY").toUpperCase()}};
}
/** A definition's numerator and denominator in words, whether the service sends the definition as text or as an object. */
function termsOf(d:unknown):{f1:string;f2:string}{
 let x:unknown=d;
 if(typeof d==="string")try{x=JSON.parse(d);}catch{return {f1:d,f2:""};}
 const o=(x&&typeof x==="object"?x:{}) as Record<string,unknown>;
 const say=(t:unknown)=>{
  if(!t||typeof t!=="object")return "";
  const v=t as {agg?:string;field?:string;where?:{field?:string;value?:unknown}[]};
  const only=(Array.isArray(v.where)?v.where:[]).map(c=>codeWords(c.field).toLowerCase()+" = "+String(c.value??"")).join(", ");
  return bi((v.agg==="SUM"?"Sum of "+codeWords(v.field).toLowerCase():"Number of entries")+(only?" where "+only:""),
   (v.agg==="SUM"?"Somme de "+codeWords(v.field).toLowerCase():"Nombre de saisies")+(only?" où "+only:""));
 };
 return {f1:say(o.numerator),f2:say(o.denominator)};
}
type Metric={id:string;metricKey:string;nameEn:string;nameFr:string;domain:string;unit:string;definition?:unknown;status:string;version:number};
const METRIC_STATE:Record<string,string>={DRAFT:"PENDING",APPROVED:"ACTIVE",REJECTED:"REJECTED",RETIRED:"OFF"};
const DOMAIN:Record<string,string>={OPERATIONS:bi("Operations","Opérations"),CLINICAL:bi("Clinical","Clinique"),FINANCIAL:bi("Financial","Financier")};
const indicators:Conn={
 // The statistician keeps the indicators and another person approves them, as drawn.
 jobs:{},createJobs:["stat"],
 /** An indicator in use is as it should be: it is not work that waits. */
 settled:["ACTIVE","OFF"],
 why:b("The analytics service did not give the indicator definitions.","Le service d'analyse n'a pas fourni les définitions d'indicateurs."),
 actWhy:b("An indicator is defined with its source and formula in the analytics workbench; calculating one needs its period there.","Un indicateur se définit avec sa source et sa formule dans le poste d'analyse ; son calcul demande sa période."),
 list:async({signal})=>{
  const r=await analytics<Page<Metric>>("GET","metrics",{query:{size:100},signal});
  if(!r.ok)return nFail(r);
  const l=Array.isArray(r.data)?r.data as unknown as Metric[]:r.data?.items;
  if(!Array.isArray(l))return {ok:false,phase:"unavailable"};
  return {ok:true,rows:l.map(x=>({id:x.id,ref:DOMAIN[x.domain]??"",state:METRIC_STATE[x.status]??"PENDING",version:x.version,
   values:{f0:bi(x.nameEn,x.nameFr),...termsOf(x.definition),f3:""}}))};
 },
 createFields:async env=>{
  const r=await analytics<Record<string,unknown>[]>("GET","sources",{signal:env.signal});
  const l=r.ok?itemsOf(r.data)??(Array.isArray(r.data)?r.data:null):null;
  if(!l)return null;
  sourceOf.clear();
  for(const x of l)if(str(x.status)!=="SUSPENDED"){const key=str(x.sourceKey??x.source_key),f=x.requiredFields??x.required_fields;
   if(key)sourceOf.set(key,{key,name:str(x.name)||codeWords(key),domain:str(x.domain),fields:Array.isArray(f)?f.map(str).filter(Boolean):[]});}
  const all=[...sourceOf.values()],what:[string,string,string][]=[],only:[string,string,string][]=[];
  for(const x of all){
   what.push([x.key+"|COUNT",x.name+": number of entries",x.name+" : nombre de saisies"]);
   for(const f of x.fields){const w=codeWords(f).toLowerCase();if(addsUp(f))what.push([x.key+"|SUM|"+f,x.name+": sum of "+w,x.name+" : somme de "+w]);only.push([x.key+"|"+f,x.name+": "+w,x.name+" : "+w]);}
  }
  const choice=(k:string,en:string,fr:string,req:boolean,c:readonly (readonly [string,string,string])[]):FieldDef=>({...fd(k,en,fr,"select",req,c.map(x=>[x[1],x[2]] as const)),vals:c.map(x=>x[0])});
  return [
   fd("f0","Indicator","Indicateur","text",true),
   choice("f1","What is counted (numerator)","Ce qui est compté (numérateur)",true,what),
   choice("only","Only the entries where","Seulement les saisies dont",false,only),
   fd("value","is equal to","est égal à","text",false),
   usual(choice("f2","Shown as","Présenté comme",true,[["NUMBER","The number","Le nombre"],["ALL","A percentage of all entries (denominator)","Un pourcentage de toutes les saisies (dénominateur)"]]),"NUMBER"),
   usual({...fd("f3","How often","Fréquence","select",true,[["Weekly","Hebdomadaire"],["Monthly","Mensuelle"],["Quarterly","Trimestrielle"]]),vals:["WEEKLY","MONTHLY","QUARTERLY"]},"MONTHLY"),
   later(usual(fd("minCell","Smallest count shown","Plus petit effectif affiché","number",true),"5")),
   later(usual(fd("from","In use from","En usage à partir du","date",true),facilityToday)),
  ];
 },
 create:async(v,key)=>{
  const name=trim(v.f0),x=indicatorFrom(v,sourceOf);
  const metricKey=name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"_").replace(/^[^a-z]+|_+$/g,"").slice(0,64);
  if(!x||!/^[a-z][a-z0-9_.]{1,63}$/.test(metricKey))return bad("invalid_definition");
  return act(await analytics("POST","metrics",{key,body:{metricKey,nameEn:name,nameFr:name,minCell:Number(v.minCell),effectiveFrom:v.from,...x}}));
 },
 /** Calculate now: the analytics service computes the indicator over the period chosen (metricCompute, m28:compute). */
 actFields:{a2:[usual(fd("periodStart","Period from","Période du","date",true),()=>periodOf().from),usual(fd("periodEnd","Period to","Période au","date",true),()=>periodOf().to)]},
 acts:{
  a2:async(row,v,key)=>{
   const from=trim(v.periodStart),to=trim(v.periodEnd);
   if(!from||!to||to<from)return bad("invalid_period");
   return act(await analytics("POST","metrics/"+encodeURIComponent(row.id)+"/values",{key,body:{periodStart:from,periodEnd:to}}));
  },
  a0:async(row,v,key)=>act(await analytics("POST","metrics/"+encodeURIComponent(row.id)+"/decision",{body:{expectedVersion:row.version,approve:true,note:v.why??""},key})),
  a1:async(row,v,key)=>act(await analytics("POST","metrics/"+encodeURIComponent(row.id)+"/decision",{body:{expectedVersion:row.version,approve:false,note:v.why??""},key})),
  a3:async(row,v,key)=>act(await analytics("POST","metrics/"+encodeURIComponent(row.id)+"/retirement",{body:{expectedVersion:row.version,reason:trim(v.why)},key})),
 }};
type Sched={id:string;reportKey:string;nameEn:string;nameFr:string;everyMinutes:number;lookbackDays:number;nextRunAt:string;enabled:boolean;createdBy?:string};
const every=(m:number)=>m===1440?bi("Daily","Quotidienne"):m===10080?bi("Weekly","Hebdomadaire"):m>=40320&&m<=44640?bi("Monthly","Mensuelle"):bi(`Every ${m} minutes`,`Toutes les ${m} minutes`);
const schedules:Conn={
 // Only the statistician holds the right to stop or start a schedule.
 jobs:{a0:["stat"]},createJobs:["stat"],
 /** A schedule that runs, or was stopped on purpose, waits for nobody. */
 settled:["ACTIVE","OFF"],
 quick:["a1"],
 why:b("The analytics service did not give the report schedules.","Le service d'analyse n'a pas fourni les programmations de rapports."),
 actWhy:b("A schedule is set on an approved report; stopping one needs its reason.","Une programmation se règle sur un rapport approuvé ; l'arrêter demande son motif."),
 list:async({signal})=>{
  const r=await analytics<Page<Sched>>("GET","schedules",{query:{size:100},signal});
  if(!r.ok)return nFail(r);
  const l=Array.isArray(r.data)?r.data as unknown as Sched[]:r.data?.items;
  if(!Array.isArray(l))return {ok:false,phase:"unavailable"};
  return {ok:true,rows:l.map(x=>({id:x.id,ref:bi("Covers "+x.lookbackDays+" days",x.lookbackDays+" jours couverts"),state:x.enabled?"ACTIVE":"OFF",
   values:{f0:bi(x.nameEn,x.nameFr),f1:every(Number(x.everyMinutes)),f2:dayShown(x.nextRunAt),f3:""}}))};
 },
 /** A schedule is set on an approved report: how often it runs and how many days each run covers. The first run is one interval from now. */
 createFields:async env=>{
  const reps=await approvedReports(env.signal);
  if(!reps)return null;
  return [
   {...fd("f0","Report","Rapport","select",true,reps.map(x=>[x.nameEn,x.nameFr] as const)),vals:reps.map(x=>x.id)},
   fd("f1","How often","Fréquence","select",true,[["Daily","Quotidienne"],["Weekly","Hebdomadaire"],["Monthly","Mensuelle"]]),
   usual(fd("lookback","Days covered by each run","Jours couverts par chaque exécution","number",true),"31"),
  ];
 },
 create:async(v,key)=>{
  const rep=reportPick.get(v.f0??""),mins=EVERY[v.f1??""],look=Number(v.lookback);
  if(!rep||!mins||!Number.isInteger(look))return bad("invalid_schedule");
  return act(await analytics("POST","reports/"+encodeURIComponent(rep.id)+"/schedule",{key,body:{everyMinutes:mins,lookbackDays:look}}));
 },
 acts:{
  a0:async(row,v,key)=>act(await analytics("POST","schedules/"+encodeURIComponent(row.id)+"/enabled",{key,body:{enabled:false,reason:trim(v.why)}})),
  a1:async(row,v,key)=>act(await analytics("POST","schedules/"+encodeURIComponent(row.id)+"/enabled",{key,body:{enabled:true,reason:""}})),
 }};
/** How often, in the minutes the analytics service stores (a month is counted as 30 days). */
const EVERY:Record<string,number>={Daily:1440,Weekly:10080,Monthly:43200};
const reportPick=new Map<string,Rep>();
async function approvedReports(signal?:AbortSignal){
 const r=await analytics<Page<Rep>>("GET","reports",{query:{size:100,status:"APPROVED"},signal});
 if(!r.ok)return null;
 const l=Array.isArray(r.data)?r.data as unknown as Rep[]:r.data?.items??[];
 reportPick.clear();for(const x of l)if(x.status==="APPROVED")reportPick.set(x.id,x);
 return [...reportPick.values()];
}
export const CONNS_18:Conns={
 patients,orders,production,delivery,subst,kincident,
 assets,commissioning,work,execution,returns,
 obg:clinic(CLINICS.obg,"M17-S01"),ped:clinic(CLINICS.ped,"M17-S01"),car:clinic(CLINICS.car,"M17-S01"),den:clinic(CLINICS.den,"M17-S01"),
 der:clinic(CLINICS.der,"M17-S01"),end:clinic(CLINICS.end,"M17-S01"),onc:clinic(CLINICS.onc,"M17-S01"),reh:clinic(CLINICS.reh,"M17-S01"),
 indicators,
 schedules,
 operations:statConn(["outpatient","inpatient","appointments","triage"],"ops"),
 clinical:statConn(["mortality","maternity","laboratory","imaging","quality"],"clinical"),
 financial:statConn(["finance"],"finance"),
 catalogue,history:history_,areas,quality,submissions,archive,reportforms,
};
