/**
 * What each register of drawing 18 reads and which steps its service accepts. Reads and steps use the calls the existing workbenches use
 * (lib/nutrition/client, lib/specialty/client, lib/analytics/client, lib/statistics, the operations items proxy). A register or a step with no
 * service call yet has no entry: the screen then says "Not connected" with the reason written here. No row or value is invented.
 */
import {patientNumber,shownPatientNumber} from "../../lib/registry/patient-number.mjs";
import {call as nutrition,dietProblem,validCodes,wardDietRequest,type AwaitingMeal,type Incident,type Order,type Page,type Batch,type Tray,type WorklistRow,type AuditEvent,type Result as NResult} from "../../lib/nutrition/client";
import {allergyWords,codesOfWords,excludedOf,recordedAllergies,type Recorded} from "../../lib/nutrition/allergens";
import {call as analytics,type Result as AResult} from "../../lib/analytics/client";
import {api as specialty,sessionMarker,type CommandAttempt,type Config as SpecConfig,type Row as SpecRow} from "../../lib/specialty/client";
import {bff} from "../../lib/clinical-bff";
import {call as hr} from "../../lib/hr/client";
import {loadArea} from "../../lib/statistics/client";
import {facilityToday} from "../../lib/facility-profile";
import {closingStop,episodeLines,offlineFirst,plannedVisits,visitLabel,wristbandPatient,type Episode} from "../../lib/support-clinics/steps";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {bi} from "./register/text";
import {codeWords,day,fail,failed,hhmm,http,itemsOf,short,str} from "./register/http";
import type {ActResult,Both,Conn,Conns,Env,FieldDef,ListResult,LogLine,Row,Values} from "./register/types";

const b=(en:string,fr:string):Both=>[en,fr];
const link=(id:string)=>{try{return screenPath(id);}catch{return undefined;}};
function nFail(r:Extract<NResult<unknown>,{ok:false}>|Extract<AResult<unknown>,{ok:false}>):ListResult{
 const code=r.code;
 if(r.status===401)return {ok:false,phase:"login"};
 if(r.status===403||r.status===404)return {ok:false,phase:"denied"};
 if(r.kind==="notconfigured"||(r.status===503&&/not_authorized|not_enabled|gate/.test(code)))return {ok:false,phase:"off"};
 return {ok:false,phase:"unavailable"};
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
const words=(codes:readonly string[])=>codes.map(c=>[codeWords(c),codeWords(c)] as const);
const back=(v:string|undefined,codes:readonly string[])=>codes.find(c=>codeWords(c)===v)??"";
const upper=(v:string|undefined)=>(v??"").trim().toUpperCase();
const trim=(v:string|undefined)=>(v??"").trim();
/** A calendar day and a clock time typed on this device, as the instant the service stores (the same reading the nutrition workbench makes). */
const instant=(d:string|undefined,t="00:00")=>{const x=new Date((d??"")+"T"+(t||"00:00"));return Number.isNaN(x.getTime())?"":x.toISOString();};
/** People of the staff directory who have an account, by the label shown in a choice. */
const staffPick=new Map<string,string>();
async function staffChoices(signal?:AbortSignal):Promise<(readonly [string,string])[]|null>{
 const r=await hr<{items:{userRef:string|null;displayName:string;role:string}[]}>("GET","staff-directory",{signal});
 if(!r.ok||!Array.isArray(r.data?.items))return null;
 staffPick.clear();
 for(const x of r.data.items)if(x.userRef)staffPick.set([x.displayName,x.role].filter(Boolean).join(" · "),x.userRef);
 return [...staffPick.keys()].map(x=>[x,x] as const);
}

/* ---------- nutrition (M26) ---------- */
const NUT_WHY=b("The nutrition service did not give this list.","Le service de nutrition n'a pas fourni cette liste.");
const ORDER_STATE:Record<string,string>={PRESCRIBED:"PENDING",APPROVED:"ACTIVE",SUPERSEDED:"CLOSED",EXPIRED:"CLOSED",CANCELLED:"REJECTED",REVOKED:"REJECTED"};
const BATCH_STATE:Record<string,string>={DRAFT:"NEW",RELEASED:"PROGRESS",PREPARED:"READY",DISPATCH_APPROVED:"DONE",CANCELLED:"REJECTED"};
const TRAY_STATE:Record<string,string>={LOADED:"NEW",IN_TRANSIT:"NEW",DELIVERED:"DONE",ACKNOWLEDGED:"DONE",EXCEPTION:"ALERT",RETURNED:"REJECTED"};
const INC_STATE:Record<string,string>={OPEN:"OPEN",ESCALATED:"ALERT",RESOLVED:"DONE"};

/** A list of the nutrition service, a hundred lines at a time; the total is the service's own. */
async function nutList<T>(path:string,query:Record<string,string|number>,map:(x:T)=>Row,{signal,more=1}:Env):Promise<ListResult>{
 const rows:Row[]=[],seen=new Set<string>();let total=0;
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
const patients:Conn={
 why:NUT_WHY,actWhy:b("Fasting sent by the clinical record is changed in the clinical record; only a ward entry is updated here.","Le jeûne transmis par le dossier clinique se modifie dans le dossier clinique ; seule une saisie du service se modifie ici."),
 link:link("M26-S01"),
 /** Add: a ward fasting entry the clinical feed has not sent yet, for an admitted patient of the worklist. The diet itself is a diet order. */
 createFields:async env=>{
  const who=await worklistChoices(env.signal);
  if(!who)return null;
  return [
   fd("f0","Patient record","Dossier","select",true,who),
   fd("f4","Fasting reason (code, for example PRE_OP)","Motif du jeûne (code, par exemple PRE_OP)","text",true),
   fd("from","Fasting from","Jeûne à partir du","date",true),fd("fromTime","Time","Heure","time",true),
   fd("until","Fasting until (optional)","Jeûne jusqu'au (facultatif)","date",false),fd("untilTime","Time","Heure","time",false),
  ];
 },
 create:async(v,key)=>{
  const w=wardPatients.get(v.f0??"");
  if(!w)return bad("patient_required");
  const code=upper(v.f4),startsAt=instant(v.from,v.fromTime),endsAt=trim(v.until)?instant(v.until,v.untilTime):"";
  if(!/^[A-Z0-9_]{2,40}$/.test(code)||!startsAt||(trim(v.until)&&!endsAt))return bad("invalid_fasting_instruction");
  return act(await nutrition("POST","fasting",{key,body:{patientRef:w.patientRef,reasonCode:code,startsAt,endsAt:endsAt||null}}));
 },
 actFields:{a0:[fd("code","Fasting reason (code)","Motif du jeûne (code)","text",true),fd("until","Fasting until","Jeûne jusqu'au","date",false),fd("untilTime","Time","Heure","time",false)]},
 acts:{
  /** Update fasting: only a ward entry is changed here; fasting sent by the clinical record is changed there. */
  a0:async(row,v,key)=>{
   const w=fastRaw.get(row.id);
   if(!w?.fastingRef||w.fastingOrigin!=="WARD"||w.fastingVersion==null)return bad("invalid_transition");
   const code=upper(v.code),endsAt=trim(v.until)?instant(v.until,v.untilTime):"";
   if(!/^[A-Z0-9_]{2,40}$/.test(code)||!trim(v.why)||(trim(v.until)&&!endsAt))return bad("invalid_fasting_instruction");
   return act(await nutrition("POST","fasting/"+encodeURIComponent(w.fastingRef)+"/update",{key,body:{sourceVersion:w.fastingVersion,reasonCode:code,endsAt:endsAt||null,reason:trim(v.why)}}));
  },
  /** Discharged: close the diet record with its reason. */
  a1:async(row,v,key)=>trim(v.why)?act(await nutrition("POST","patients/"+encodeURIComponent(row.id)+"/diet-closure",{key,body:{reason:trim(v.why)}})):bad("reason_required"),
 },
 list:env=>nutList<WorklistRow>("worklist",{sort:"ward",dir:"asc",page:0,size:100},w=>(fastRaw.set(w.patientRef,w),{
  id:w.patientRef,patientRef:w.patientRef,ref:w.bedCode?w.wardCode+" "+w.bedCode:shownPatientNumber(w.patientRef),state:w.hasException?"ALERT":"ACTIVE",urgent:w.hasException,at:w.mealUpdatedAt??undefined,
  values:{f0:w.patientLabel||"",f1:[w.wardCode,w.bedCode].filter(Boolean).join(" "),f2:dietNow(w),
   f3:[...(w.restrictions??[]),...(w.excludedAllergens??[])].map(codeWords).join(", "),f4:w.fastingReason?"Yes":"No"}}),env),
};
/** The approved diet, and beside it what the ward wrote on the stay while no order answers it. */
function dietNow(w:WorklistRow):string{
 const order=[codeWords(w.dietCategory),w.texture&&w.texture!=="NONE"?codeWords(w.texture):""].filter(Boolean).join(", "),ward=wardDietRequest(w);
 if(!ward)return order;
 return ward.ordered?bi(order+" · Ward: "+ward.text,order+" · Service : "+ward.text):bi("Ward request, no diet order yet: "+ward.text,"Demande du service, pas encore de prescription : "+ward.text);
}
/** The worklist rows last read, by patient: the update step needs the ward fasting entry and its version. */
const fastRaw=new Map<string,WorklistRow>();
const history=async(path:string,row:Row,signal?:AbortSignal):Promise<LogLine[]|null>=>{
 const r=await nutrition<AuditEvent[]>("GET",path,{signal});
 return r.ok&&Array.isArray(r.data)?r.data.map(e=>({at:e.occurredAt,by:short(e.actorId),what:codeWords(e.action)})):null;
};
/** The diets, textures and meals the nutrition contract accepts (medicuria-m26-nutrition-v1.yaml, OrderRequest). */
const DIETS=["REGULAR","DIABETIC","RENAL","CARDIAC","LOW_SODIUM","HIGH_PROTEIN","CLEAR_LIQUID","FULL_LIQUID","PUREED","NIL_BY_MOUTH"] as const;
const TEXTURES=["NORMAL","SOFT_BITE_SIZED","MINCED_MOIST","PUREED","LIQUIDISED","NONE"] as const;
/** The admitted patients the nutrition service knows (its worklist), by the label shown in a choice. */
const wardPatients=new Map<string,WorklistRow>();
let wardRead=false;
const dayShown=(v:string)=>day(v).split("-").reverse().join("/");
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
const orders:Conn={
 why:NUT_WHY,link:link("M26-S02"),
 /** The prescriber is the person signed in: the service records them, so the form does not ask. A new order gets a new instruction
  * reference, as the order form of the nutrition workbench does. */
 createFields:async env=>{
  const who=await worklistChoices(env.signal);
  if(!who)return null;
  return [
   fd("f0","Patient record","Dossier","select",true,who),
   fd("f1","Diet","Régime","select",true,words(DIETS)),
   fd("f2","Texture","Texture","select",true,words(TEXTURES)),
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
  a0:async(row,lang,{signal})=>allergyWords(row.patientRef?await allergiesOf(row.patientRef,signal):null,lang,dayShown),
  a1:async(row,lang,{signal})=>{
   const o=orderRaw.get(row.id);
   return {...allergyWords(row.patientRef?await allergiesOf(row.patientRef,signal):null,lang,dayShown),fields:[
    usual(fd("diet","Diet","Régime","select",true,words(DIETS)),o?codeWords(o.dietCategory):""),
    usual(fd("texture","Texture","Texture","select",true,words(TEXTURES)),o?codeWords(o.texture):""),mealTicks(o?.mealTiming.join(",")||undefined)]};
  },
 },
 actWhy:b("A diet order needs the patient, a coded diet and texture and the meal times; the order form of the nutrition workbench holds them.","Une prescription de régime demande le patient, un régime et une texture codés et les repas ; le formulaire du poste nutrition les contient."),
 list:env=>nutList<Order>("orders",{page:0,size:100},o=>{orderRaw.set(o.id,o);return {id:o.id,ref:o.id.slice(0,8).toUpperCase(),patientRef:o.patientRef,state:ORDER_STATE[o.status]??"PENDING",version:o.version,at:o.updatedAt,
  values:{f0:"",f1:codeWords(o.dietCategory),f2:codeWords(o.texture),f3:[...o.restrictions,...o.excludedAllergens].map(codeWords).join(", "),f4:day(o.effectiveFrom),f5:short(o.prescriberId)}};},env),
 history:(row,{signal})=>history(`orders/${row.id}/history`,row,signal),
 acts:{
  a0:async(row,v,key)=>act(await nutrition("POST",`orders/${row.id}/approve`,{body:{expectedVersion:row.version},key})),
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
const production:Conn={
 quick:["a1","a3"],
 why:NUT_WHY,link:link("M26-S03"),
 actWhy:b("A meal plan is made for a ward, a date and a cut-off time in the nutrition workbench.","Un plan de repas se fait par service, date et heure limite dans le poste nutrition."),
 list:env=>nutList<Batch>("batches",{page:0,size:100},x=>({id:x.id,ref:x.wardCode+" "+x.mealDate,state:BATCH_STATE[x.status]??"NEW",version:x.version,at:x.updatedAt,
  values:{f0:codeWords(x.mealType),f1:x.wardCode,f2:String(Object.values(x.portions??{}).reduce((a,n)=>a+Number(n||0),0)),f3:Object.entries(x.portions??{}).map(([k,n])=>codeWords(k)+" "+n).join(", "),f4:hhmm(x.cutoffAt)}}),env),
 /** Portions and special diets are counted by the service from the approved orders of the ward; the plan names the meal, ward, day and cut-off. */
 createFields:async()=>[
  fd("f0","Meal","Repas","select",true,[["Breakfast","Petit-déjeuner"],["Lunch","Déjeuner"],["Dinner","Dîner"]]),
  fd("f1","Ward","Service","text",true),
  usual(fd("date","Meal date","Date du repas","date",true),facilityToday),
  fd("f4","Cut-off","Heure limite","time",true),
 ],
 create:async(v,key)=>{
  const ward=code(v.f1??"").slice(0,32),cutoff=instant(v.date,v.f4);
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
 why:NUT_WHY,link:link("M26-S04"),
 actWhy:b("Delivery is confirmed at the bedside by scanning the patient's wristband; the delivery screen of the nutrition workbench does that.","La livraison se confirme au lit en lisant le bracelet du patient ; l'écran de livraison du poste nutrition le fait."),
 list:env=>nutList<Tray>("trays",{page:0,size:100},t=>{trayRaw.set(t.id,t);return {id:t.id,ref:t.trayCode,patientRef:t.patientLabel?undefined:t.patientRef,state:TRAY_STATE[t.status]??"NEW",version:t.version,urgent:t.status==="EXCEPTION",at:t.updatedAt,
  values:{f0:t.patientLabel||"",f1:codeWords(t.mealType),f2:[codeWords(t.dietCategory),t.texture&&t.texture!=="NONE"?codeWords(t.texture):""].filter(Boolean).join(", "),f3:hhmm(t.deliveredAt??"")}};},env),
 createFields:async()=>{
  const r=await nutrition<Page<AwaitingMeal>|AwaitingMeal[]>("GET","trays/awaiting");
  if(!r.ok)return null;
  mealPick.clear();mealOf.clear();
  for(const m of Array.isArray(r.data)?r.data:r.data?.items??[]){
   const text=[m.patientLabel,m.wardCode+" "+m.bedCode,codeWords(m.mealType),codeWords(m.dietCategory)].filter(Boolean).join(" · ");
   mealPick.set(text,m.id);mealOf.set(m.patientRef,text);
  }
  return [fd("meal","Meal to put on a tray","Repas à mettre sur un plateau","select",true,[...mealPick.keys()].map(x=>[x,x] as const)),fd("tray","Tray code","Code du plateau","text",true)];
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
  a0:[fd("scan","Scan the wristband","Lisez le bracelet","text",true),fd("method","How the patient was identified","Identification du patient","select",true,words(ID_METHODS))],
  a2:[fd("kind","What is wrong","Problème","select",true,words(INC_TYPES)),fd("severity","Severity","Gravité","select",true,words(SEVERITIES))],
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
const code=(t:string)=>t.trim().toUpperCase().replace(/[^A-Z0-9]+/g,"_").replace(/^_+|_+$/g,"").slice(0,40);
type MealChoice={id:string;patient:string;label:string;item:string};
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
   out.push({id:l.id,patient,item:code(l.dietCategory)||"STANDARD",label:[patient,b.wardCode,codeWords(b.mealType),b.mealDate].filter(Boolean).join(" · ")});
  }
 }
 mealChoice.clear();for(const m of out)mealChoice.set(m.label,m);
 return out;
}
type Subst={id:string;meal_service_id:string;original_item_code:string;substitute_item_code:string;reason_code:string;status:string;version:number;
 created_at?:string;patient_ref?:string;ward_code?:string;bed_code?:string;meal_type?:string;meal_date?:string};
const SUBST_STATE:Record<string,string>={PROPOSED:"PENDING",APPROVED:"OK",REJECTED:"REJECTED"};
const subst:Conn={
 why:b("The nutrition service did not give the meal substitutions.","Le service de nutrition n'a pas fourni les remplacements de repas."),
 actWhy:b("A substitution is proposed from the meal batch in the nutrition workbench, where the planned meal is chosen.","Un remplacement se propose depuis le lot de repas du poste nutrition, où le repas prévu est choisi."),link:link("M26-S03"),
 list:env=>nutList<Subst>("substitutions",{page:0,size:100},x=>({id:x.id,ref:x.id.slice(0,8).toUpperCase(),patientRef:x.patient_ref,state:SUBST_STATE[x.status]??"PENDING",version:x.version,at:x.created_at,
  values:{f0:[x.ward_code,x.bed_code].filter(Boolean).join(" / "),f1:[codeWords(x.meal_type??""),codeWords(x.original_item_code)].filter(Boolean).join(": "),f2:codeWords(x.substitute_item_code),f3:codeWords(x.reason_code)}}),env),
 createFields:async env=>{
  const meals=await plannedMeals(env.signal);
  if(!meals)return null;
  const who=[...new Map(meals.map(m=>[m.patient,m.patient])).keys()];
  return [
   {k:"f0",en:"Patient record",fr:"Dossier",type:"select",opts:who.map(x=>[x,x] as const),req:true},
   {k:"f1",en:"Planned meal",fr:"Repas prévu",type:"select",opts:meals.map(m=>[m.label,m.label] as const),req:true},
   {k:"f2",en:"Replacement",fr:"Remplacement",type:"text",opts:[],req:true},
   {k:"f3",en:"Reason",fr:"Motif",type:"area",opts:[],req:true},
   {k:"allergens",en:"Allergens in the replacement (codes separated by commas, or NONE)",fr:"Allergènes du remplacement (codes séparés par des virgules, ou NONE)",type:"text",opts:[],req:true},
  ];
 },
 create:async(v,key)=>{
  const meal=mealChoice.get(v.f1??"");
  if(!meal)return {ok:false,status:400,error:"meal_not_planned"};
  if(v.f0&&v.f0!==meal.patient)return {ok:false,status:400,error:"meal_patient_mismatch"};
  const allergens=(v.allergens??"").split(",").map(code).filter(Boolean);
  const none=allergens.length===1&&allergens[0]==="NONE";
  if(!allergens.length||(!none&&allergens.includes("NONE")))return {ok:false,status:400,error:"allergens_required"};
  return act(await nutrition("POST","substitutions",{key,body:{mealServiceId:meal.id,originalItemCode:meal.item,substituteItemCode:code(v.f2??""),
   substituteAllergens:none?[]:allergens,reasonCode:code(v.f3??"")}}));
 },
 acts:{
  a0:async(row,v,key)=>act(await nutrition("POST",`substitutions/${row.id}/decision`,{body:{expectedVersion:row.version,approve:true,note:v.why??""},key})),
  a1:async(row,v,key)=>act(await nutrition("POST",`substitutions/${row.id}/decision`,{body:{expectedVersion:row.version,approve:false,note:v.why},key})),
 },
};
const kincident:Conn={
 why:NUT_WHY,link:link("M26-S04"),
 actWhy:b("Escalating needs the role it goes to, chosen in the delivery screen of the nutrition workbench; reporting an incident starts from a tray there.","Signaler plus haut demande le rôle destinataire, choisi dans l'écran de livraison du poste nutrition ; un incident se déclare depuis un plateau.") ,
 list:env=>nutList<Incident>("incidents",{page:0,size:100},i=>({id:i.id,ref:i.id.slice(0,8).toUpperCase(),state:INC_STATE[i.status]??"OPEN",version:i.version,urgent:i.status==="ESCALATED",at:i.createdAt,
  values:{f0:i.description,f1:codeWords(i.severity),f2:short(i.mealServiceId)}}),env),
 /** An incident is reported on a tray (the service links it to the tray's meal and stops the tray); the trays still in play are the choices. */
 createFields:async env=>{
  const r=await nutrition<Page<Tray>|Tray[]>("GET","trays",{query:{page:0,size:100},signal:env.signal});
  if(!r.ok)return null;
  trayPick.clear();
  for(const t of Array.isArray(r.data)?r.data:r.data?.items??[])
   if(["LOADED","IN_TRANSIT","DELIVERED"].includes(t.status))trayPick.set([t.trayCode,t.patientLabel,[t.wardCode,t.bedCode].filter(Boolean).join(" "),codeWords(t.mealType)].filter(Boolean).join(" · "),t);
  return [
   fd("f0","What happened","Ce qui s'est passé","area",true),
   fd("f1","Severity","Gravité","select",true,[["Low","Faible"],["High","Élevée"],["Critical","Critique"]]),
   fd("f2","Meal or ward","Repas ou service","select",true,[...trayPick.keys()].map(x=>[x,x] as const)),
   fd("kind","Kind of incident","Type d'incident","select",true,words(INC_TYPES)),
  ];
 },
 create:async(v,key)=>{
  const t=trayPick.get(v.f2??"");
  if(!t)return bad("tray_required");
  return act(await nutrition("POST",`trays/${t.id}/exceptions`,{key,body:{expectedVersion:t.version,incidentType:back(v.kind,INC_TYPES),severity:upper(v.f1),description:trim(v.f0)}}));
 },
 actFields:{a0:[fd("role","Escalate to (role code)","Destinataire (code du rôle)","text",true)]},
 acts:{
  a0:async(row,v,key)=>{const role=code(v.role??"").replace(/[0-9]/g,"");return role.length<3?bad("role_required"):act(await nutrition("POST",`incidents/${row.id}/escalate`,{body:{expectedVersion:row.version,toRole:role},key}));},
  a1:async(row,v,key)=>act(await nutrition("POST",`incidents/${row.id}/resolve`,{body:{expectedVersion:row.version,note:v.why},key})),
 },
};
const trayPick=new Map<string,Tray>();

/* ---------- equipment (M23, through the operations items proxy) ---------- */
type Item={id:string;recordType:string;status:string;version:number;createdBy?:string;lastActor?:string;fields?:Record<string,string|number>};
const OPS_WHY=b("The operations service did not give the equipment records.","Le service des opérations n'a pas fourni les fiches d'équipement.");
const OPS_ACT=b("Each equipment step needs evidence the service checks (an inspection reference, a verified work order, a second person); the maintenance screens record it.","Chaque étape sur un équipement demande une preuve que le service contrôle (référence d'inspection, ordre vérifié, seconde personne) ; les écrans de maintenance la saisissent.");
async function items(signal?:AbortSignal):Promise<{ok:true;items:Item[]}|{ok:false;res:ListResult}>{
 const r=await http<unknown>("GET","/api/operations/proxy/M23/items",{signal});
 if(!r.ok)return {ok:false,res:failed(r)};
 const list=itemsOf(r.data);
 if(!list)return {ok:false,res:{ok:false,phase:"unavailable"}};
 const all=list.filter(x=>x&&typeof x.id==="string") as unknown as Item[];
 opsAll=all;
 return {ok:true,items:all};
}
/** The last equipment list read, for the choices of a form and the facts a step needs (the asset of a work order, its technician). */
let opsAll:Item[]=[];
const F=(i:Item,k:string)=>str(i.fields?.[k]);
const ASSET_STATE:Record<string,string>={REGISTERED:"OFF",COMMISSIONED:"OK",ACTIVE:"OK",SERVICEABLE:"OK",MAINTENANCE:"ALERT",OUT_OF_SERVICE_HOLD:"ALERT",RETIRED:"OFF"};
const COMM_STATE:Record<string,string>={REGISTERED:"NEW",COMMISSIONED:"PENDING",ACTIVE:"OK",SERVICEABLE:"OK",MAINTENANCE:"ALERT",OUT_OF_SERVICE_HOLD:"ALERT",RETIRED:"CLOSED",COMMISSION_REJECTED:"REJECTED"};
const WORK_STATE:Record<string,string>={WORK_DRAFT:"NEW",WORK_OPEN:"NEW",WORK_ASSIGNED:"PROGRESS",WORK_HELD:"HELD",WORK_ESCALATED:"ALERT",WORK_COMPLETE_PENDING_VERIFICATION:"PENDING",WORK_VERIFIED:"DONE"};
const opsItem=(id:string)=>opsAll.find(x=>x.id===id);
/** A command of the operations service: the step's key is both the Idempotency-Key and the commandId the service records. */
async function opsPost(path:string,body:Record<string,unknown>,key:string):Promise<ActResult>{
 const r=await http<unknown>("POST","/api/operations/proxy/M23/"+path,{body:{...body,commandId:key},key});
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
const WORK_SEVERITY:Record<string,string>={Low:"LOW",High:"HIGH",Unsafe:"CRITICAL"};
const REF=b("Inspection or test reference","Référence d'inspection ou d'essai");
const opsList=(pick:(all:Item[],signal?:AbortSignal)=>Row[])=>async({signal}:{signal?:AbortSignal}):Promise<ListResult>=>{
 const r=await items(signal);
 return r.ok?{ok:true,rows:pick(r.items)}:r.res;
};
const assetName=(all:Item[],id:string)=>{const a=all.find(x=>x.id===id);return a?F(a,"title"):"";};
const assets:Conn={
 why:OPS_WHY,actWhy:OPS_ACT,link:link("M23-S01"),
 list:opsList(all=>all.filter(i=>i.recordType==="ASSET").map(i=>({id:i.id,ref:F(i,"serial")||i.id.slice(0,8).toUpperCase(),state:ASSET_STATE[i.status]??"OK",version:i.version,
  values:{f0:F(i,"title"),f1:F(i,"model")||F(i,"manufacturer"),f2:F(i,"serial"),f3:F(i,"locationRef"),f4:day(F(i,"dueAt"))}}))),
 create:async(v,key)=>trim(v.f0)?opsPost("items",{recordType:"ASSET",fields:{...clean({title:v.f0,model:v.f1,serial:v.f2,locationRef:v.f3}),...(v.f4?{dueAt:instant(v.f4)}:{})}},key):bad("invalid_asset"),
 actFields:{a0:[fd("kind","Kind of hold","Type de retenue","select",true,words(HOLD_KINDS)),fd("reasonCode","Why it is unsafe","Motif","select",true,words(HOLD_REASONS))]},
 acts:{
  /** An unsafe asset gets a safety hold (the service blocks its use until the hold is released); the reason written is the hold's notice. */
  a0:async(row,v,key)=>opsPost("maintenance/assets/"+row.id+"/holds",{kind:back(v.kind,HOLD_KINDS),reasonCode:back(v.reasonCode,HOLD_REASONS),noticeRef:trim(v.why).slice(0,160)},key),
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
const commissioning:Conn={
 why:OPS_WHY,actWhy:OPS_ACT,link:link("M23-S02"),
 list:opsList(all=>all.filter(i=>i.recordType==="ASSET").map(i=>({id:i.id,ref:F(i,"serial")||i.id.slice(0,8).toUpperCase(),state:COMM_STATE[i.status]??"NEW",version:i.version,
  values:{f0:F(i,"title"),f1:F(i,"supplierName"),f2:day(F(i,"warrantyExpiresOn")),f3:day(F(i,"installedOn")),f4:F(i,"inspectionRef")}}))),
 /** Commissioning registers the delivered asset with its supplier, warranty, installation and the reference of its acceptance tests. */
 create:async(v,key)=>trim(v.f0)?opsPost("items",{recordType:"ASSET",fields:clean({title:v.f0,supplierName:v.f1,warrantyExpiresOn:v.f2,installedOn:v.f3,inspectionRef:trim(v.f4).slice(0,160)})},key):bad("invalid_asset"),
 actFields:{a0:[fd("ref",REF[0],REF[1],"text",false),fd("serial","Serial","Numéro de série","text",false),fd("location","Location","Emplacement","text",false)]},
 acts:{
  /** The acceptance tests are recorded against an inspection the biomedical service issued; the service checks that evidence. */
  a0:async(row,v,key)=>{const i=opsItem(row.id);return move(row,"COMMISSION",clean({inspectionRef:v.ref||(i?F(i,"inspectionRef"):""),serial:v.serial||(i?F(i,"serial"):""),locationRef:v.location||(i?F(i,"locationRef"):"")}),key);},
  a1:async(row,v,key)=>move(row,"ACTIVATE",{},key),
  a2:async(row,v,key)=>move(row,"REJECT_COMMISSIONING",{stepReason:trim(v.why).slice(0,500)},key),
 },
};
const work:Conn={
 quick:["a2","a5"],
 /** On work in progress the button closes the fault: findings and inspection in one form, one press. Waiting for parts stays beside it. */
 main:["a0","a3"],
 why:OPS_WHY,actWhy:OPS_ACT,link:link("M23-S03"),
 list:opsList(all=>all.filter(i=>i.recordType==="WORK_ORDER").map(i=>({id:i.id,ref:i.id.slice(0,8).toUpperCase(),state:WORK_STATE[i.status]??"NEW",version:i.version,urgent:F(i,"severity")==="CRITICAL"||i.status==="WORK_ESCALATED",
  values:{f0:assetName(all,F(i,"assetRef"))||F(i,"title"),f1:F(i,"description")||F(i,"title"),f2:codeWords(F(i,"severity")),f3:short(F(i,"technicianRef")),f4:day(F(i,"dueAt"))}}))),
 createFields:async env=>{
  const assetsIn=await opsChoices(i=>i.recordType==="ASSET"&&i.status!=="RETIRED",assetLabel,env.signal);
  const techs=await staffChoices(env.signal);
  if(!assetsIn)return null;
  return [
   fd("f0","Asset","Équipement","select",true,assetsIn),
   fd("f1","Fault","Panne","area",true),
   fd("f2","Severity","Gravité","select",true,[["Low","Faible"],["High","Élevée"],["Unsafe","Dangereux"]]),
   usual(fd("f4","Due","Échéance","date",true),facilityToday),
   later(techs?fd("f3","Technician","Technicien","select",false,techs):fd("f3","Technician","Technicien","text",false)),
  ];
 },
 create:async(v,key)=>{
  const a=opsPick.get(v.f0??"");
  if(!a||!trim(v.f1)||!v.f4)return bad("invalid_work_order");
  return opsPost("items",{recordType:"WORK_ORDER",fields:{...clean({title:(F(a,"title")+": "+trim(v.f1)).slice(0,160),assetRef:a.id,description:v.f1,severity:WORK_SEVERITY[v.f2??""],
   technicianRef:staffPick.get(v.f3??"")}),dueAt:instant(v.f4)}},key);
 },
 actCheck:{a3:async row=>{const i=opsItem(row.id);return {fields:[usual(fd("ref",REF[0],REF[1],"text",true),i?F(i,"inspectionRef"):"")],notes:[]};},
  a0:async(row,lang)=>{
  const a=opsItem(row.id)&&opsItem(F(opsItem(row.id)!,"assetRef"));
  // A fault reported without a technician is given to one here; before, the step was refused and the person sent back.
  const techs=opsItem(row.id)&&!F(opsItem(row.id)!,"technicianRef")?await staffChoices():null;
  return {fields:techs?.length?[fd("tech","Technician","Technicien","select",true,techs)]:[],
   notes:a&&offlineFirst(a.status)?[lang==="fr"?"L'équipement sera retiré du service pendant la réparation.":"The equipment is taken out of service during the repair."]:[]};
 }},
 acts:{
  /** A draft is opened against its asset, then given to its technician: two commands of one step. */
  a0:async(row,v,key)=>{
   const i=opsItem(row.id);
   if(!i)return bad("stale_version");
   let version=row.version??i.version;
   const technician=F(i,"technicianRef")||staffPick.get(v.tech??"");
   if(!technician)return bad("technician_required");
   // The service opens work only on a machine out of use, so nobody treats a patient with it meanwhile.
   const asset=opsItem(F(i,"assetRef"));
   if(asset&&offlineFirst(asset.status)){
    const off=await move({id:asset.id,state:"",values:{},version:asset.version},"TAKE_OFFLINE",clean({description:(F(i,"description")||F(i,"title")).slice(0,500)}),sub(key,2));
    if(!off.ok)return off;
   }
   if(i.status==="WORK_DRAFT"){
    const r=await http<{version:number}>("POST","/api/operations/proxy/M23/items/"+row.id+"/transitions",{key:sub(key,1),body:{action:"OPEN_WORK",expectedVersion:version,fields:{},commandId:sub(key,1)}});
    if(!r.ok)return fail(r);
    version=Number(r.data?.version??version+1);
   }
   return move({...row,version},"ASSIGN_WORK",{technicianRef:technician},key);
  },
  a1:async(row,v,key)=>move(row,"HOLD_FOR_PARTS",{stepReason:trim(v.why).slice(0,500)},key),
  a2:async(row,v,key)=>move(row,"PARTS_ARRIVED",{},key),
  /** Finishing records the technician's work against an inspection reference; the record is then signed by a second person. */
  a3:async(row,v,key)=>{const i=opsItem(row.id);return move(row,"COMPLETE_WORK",clean({inspectionRef:v.ref||(i?F(i,"inspectionRef"):""),description:v.why}),key);},
  a4:async(row,v,key)=>move(row,"ESCALATE_WORK",{stepReason:trim(v.why).slice(0,500)},key),
  a5:async(row,v,key)=>move(row,"RESUME_WORK",{},key),
 },
};
const execution:Conn={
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
 acts:{a0:async(row,v,key)=>move(row,"VERIFY_WORK",{workOrderRef:row.id},key)},
};
/** The latest repair of an asset that a second person has verified. */
const repairOf=(asset:string)=>opsAll.filter(i=>i.recordType==="WORK_ORDER"&&i.status==="WORK_VERIFIED"&&F(i,"assetRef")===asset).at(-1);
const returns:Conn={
 /** The inspection written on the verified repair is shown ready; the person who returns the machine reads it, and may change it. */
 actCheck:{a0:async row=>{const w=repairOf(row.id);return {fields:[usual(fd("ref",REF[0],REF[1],"text",true),w?F(w,"inspectionRef"):"")],notes:[]};}},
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
 actFields:{
  a1:[fd("method","Disposal","Élimination","select",true,words(DISPOSAL)),fd("disposal","Disposal evidence","Preuve d'élimination","text",false)],
 },
 acts:{
  /** Return to service names the verified work order of this asset (the latest one) and the inspection; a second person approves. */
  a0:async(row,v,key)=>{
   const w=repairOf(row.id);
   if(!w)return bad("maintenance_clearance_not_verified");
   return move(row,"RETURN_TO_SERVICE",{workOrderRef:w.id,inspectionRef:trim(v.ref)},key);
  },
  a1:async(row,v,key)=>{const i=opsItem(row.id);return move(row,"RETIRE",clean({disposalMethod:back(v.method,DISPOSAL),disposalRef:v.disposal||(i?F(i,"disposalRef"):"")}),key);},
 },
};

/* ---------- specialty clinics (M17) ---------- */
const CLINICS:Record<string,string>={obg:"OBGYN",ped:"PEDIATRICS_NEONATOLOGY",car:"CARDIOLOGY",den:"DENTISTRY",der:"DERMATOLOGY",end:"ENDOCRINOLOGY_CHRONIC",onc:"ONCOLOGY",reh:"REHABILITATION"};
const SPEC_STATE:Record<string,string>={REGISTERED:"NEW",ASSESSED:"PROGRESS",TREATMENT_FOLLOWUP:"PROGRESS",CLOSED:"DONE",CANCELLED:"REJECTED"};
/** Connects the drawn page of a clinic to the specialty service, for one package. */
function clinic(code:string,screen:string):Conn{
 return {
  why:b("The specialty service did not give the episodes of this clinic.","Le service des spécialités n'a pas fourni les épisodes de cette clinique."),
  actWhy:b("Enrolling and signing use the typed forms and the approved pathway of the specialty workbench.","L'inscription et la signature utilisent les formulaires typés et le parcours approuvé du poste des spécialités."),link:link(screen),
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
   const [staff,conf]=await Promise.all([staffChoices(env.signal),specialty<SpecConfig>("GET","config",{signal:env.signal})]);
   if(!staff||!conf.ok)return null;
   for(const p of conf.data.pathways??[])if(p.package_code===code&&p.status==="APPROVED")pathwayPick.set(bi(p.label_en,p.label_fr)+" · v"+p.pathway_version,p.id);
   return [
    fd("f0","Patient record","Dossier","patient",true),
    later(fd("f2","Referral","Référence","text",false)),
    later(fd("f3","Team","Équipe","text",false)),
    fd("pathway","Approved pathway","Parcours approuvé","select",true,[...pathwayPick.keys()].map(x=>[x,x] as const)),
    fd("clinician","Responsible clinician","Clinicien responsable","select",true,staff),
    usual(fd("start","Episode start","Début de l'épisode","date",true),facilityToday),
   ];
  },
  /** Without an approved pathway nobody can be enrolled: said when the form opens, not after it is filled in. */
  createAbout:(_v,lang)=>pathwayPick.size?null:{notes:[],warn:lang==="fr"?"Aucun parcours approuvé n'a été trouvé pour cette clinique : aucun patient ne peut être inscrit. Il se propose et s'approuve dans le poste des spécialités."
   :"No approved pathway was found for this clinic, so no patient can be enrolled. It is proposed and approved in the specialty workbench."},
  create:async(v,key)=>{
   const patientRef=trim(v.f0),pathwayId=pathwayPick.get(v.pathway??""),clinician=staffPick.get(v.clinician??"");
   if(!patientRef||!pathwayId||!clinician||!v.start)return bad("invalid_enrolment");
   const team=[trim(v.f3),v.f2?"Referral: "+trim(v.f2):""].filter(Boolean).join(" | ").slice(0,240);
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
     if(Object.keys(x.breakdown??{}).length)continue;
     const i=ind.get(x.indicator),name=i?bi(i.en,i.fr):x.indicator,state=x.status==="OBSERVED"?"ACTIVE":"OFF",period=p.from.slice(8)+"/"+p.from.slice(5,7)+" - "+p.to.slice(8)+"/"+p.to.slice(5,7);
     const val=x.value??x.numerator??"";
     out.push({id:a+":"+x.indicator,ref:a,state,at:r.data.cutoff,values:kind==="ops"?{f0:name,f1:val,f2:i?codeWords(i.counts)+" · "+codeWords(i.unit):"",f3:period,f4:r.data.cutoff?hhmm(r.data.cutoff):""}
      :kind==="clinical"?{f0:name,f1:x.numerator??"",f2:x.denominator??"",f3:"",f4:period}
      :{f0:name,f1:val,f2:"",f3:period}});
    }
   }));
   return ok?{ok:true,rows:out}:last;
  }};
}
type Rep={id:string;reportKey:string;nameEn:string;nameFr:string;metricKeys:string[];requiredPermission:string;status:string;version:number};
const catalogue:Conn={
 why:b("The analytics service did not give the report catalogue.","Le service d'analyse n'a pas fourni le catalogue des rapports."),
 actWhy:b("Running a report needs a period and the report's own parameters; adding one goes through approval by a second person in the analytics workbench.","Lancer un rapport demande une période et ses paramètres ; en ajouter un passe par l'approbation d'une seconde personne dans le poste d'analyse."),
 list:async({signal})=>{
  const r=await analytics<Page<Rep>>("GET","reports",{query:{size:100},signal});
  if(!r.ok)return nFail(r);
  const l=Array.isArray(r.data)?r.data as unknown as Rep[]:r.data?.items;
  if(!Array.isArray(l))return {ok:false,phase:"unavailable"};
  return {ok:true,rows:l.map(x=>({id:x.id,ref:x.reportKey,state:x.status==="APPROVED"?"ACTIVE":/RETIRED|ARCHIVED/.test(x.status)?"OFF":"PENDING",version:x.version,
   values:{f0:bi(x.nameEn,x.nameFr),f1:x.requiredPermission,f2:(x.metricKeys??[]).join(", "),f3:""}}))};
 },
 /** A report lists the indicators it shows (their keys) and the permission a person needs to run it; it waits for a second person's approval. */
 createFields:async()=>[
  fd("f0","Report","Rapport","text",true),
  fd("f1","Who may run it (permission)","Qui peut le lancer (permission)","text",true),
  fd("f2","Parameters (indicator keys, separated by commas)","Paramètres (clés d'indicateurs, séparées par des virgules)","area",true),
  fd("maxDays","Longest period, in days","Période la plus longue, en jours","number",true),
 ],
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
type Exp={id:string;reportKey:string;periodStart:string;periodEnd:string;format:string;status:string;expiresAt?:string|null;version?:number};
type Run={id:string;reportKey:string;nameEn:string;nameFr:string;periodStart:string;periodEnd:string;status:string};
const runPick=new Map<string,string>();
const history_:Conn={
 why:b("The analytics service did not give the report exports.","Le service d'analyse n'a pas fourni les exports de rapports."),
 actWhy:b("An export is approved by a second person in the analytics workbench, which shows its purpose and file.","Un export est approuvé par une seconde personne dans le poste d'analyse, qui en montre le motif et le fichier."),
 list:async({signal})=>{
  const r=await analytics<Page<Exp>>("GET","exports",{query:{size:100},signal});
  if(!r.ok)return nFail(r);
  const l=Array.isArray(r.data)?r.data as unknown as Exp[]:r.data?.items;
  if(!Array.isArray(l))return {ok:false,phase:"unavailable"};
  return {ok:true,rows:l.map(x=>({id:x.id,ref:x.reportKey,state:/PEND|REQUEST/.test(x.status)?"PENDING":/REJECT|DENIED/.test(x.status)?"REJECTED":/EXPIR/.test(x.status)?"CLOSED":"DONE",version:x.version,
   values:{f0:x.reportKey,f1:day(x.periodStart)+" - "+day(x.periodEnd),f2:x.format,f3:day(x.expiresAt)}}))};
 },
 /** An export is asked for on a finished run of a report; its scope is the purpose the second person reads before approving. The service
  * writes the file as CSV and sets its expiry. */
 createFields:async env=>{
  const r=await analytics<Page<Run>>("GET","runs",{query:{size:100,status:"SUCCEEDED"},signal:env.signal});
  if(!r.ok)return null;
  const l=Array.isArray(r.data)?r.data as unknown as Run[]:r.data?.items??[];
  runPick.clear();for(const x of l)runPick.set([bi(x.nameEn,x.nameFr),day(x.periodStart)+" - "+day(x.periodEnd)].join(" · "),x.id);
  return [
   fd("f0","Report","Rapport","select",true,[...runPick.keys()].map(x=>[x,x] as const)),
   fd("f1","Scope","Portée","area",true),
   fd("f2","Format","Format","select",true,[["CSV","CSV"]]),
  ];
 },
 create:async(v,key)=>{
  const run=runPick.get(v.f0??"");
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
async function reports(signal?:AbortSignal):Promise<{ok:true;list:SRep[]}|{ok:false;res:ListResult}>{
 const r=await analytics<Page<SRep>>("GET","stat-reports",{query:{size:100},signal});
 if(!r.ok)return {ok:false,res:nFail(r)};
 const l=Array.isArray(r.data)?r.data as unknown as SRep[]:r.data?.items;
 return Array.isArray(l)?{ok:true,list:l}:{ok:false,res:{ok:false,phase:"unavailable"}};
}
/** The submission routes of the statistics contract (StatReportService.ROUTES). */
const ROUTES=["DHIS2_ENTRY","DISTRICT_HANDOVER","EMAIL","PAPER","OTHER"] as const;
const typePick=new Map<string,string>();
const REP_STATE:Record<string,string>={DRAFT:"NEW",RETURNED:"NEW",READY:"PENDING",APPROVED:"OK",SUBMITTED:"SENT",ACKNOWLEDGED:"DONE",SUPERSEDED:"CLOSED"};
const submissions:Conn={
 /** Another person approves the report afterwards, so sending it for approval needs no tick. */
 quick:["a0"],plain:["a0"],
 why:b("The analytics service did not give the statistical reports.","Le service d'analyse n'a pas fourni les rapports statistiques."),
 actWhy:b("Submitting needs the route and recipient, and the receipt needs its reference; the statistics workbench records them with the signed figures.","La transmission demande la voie et le destinataire, l'accusé sa référence ; le poste de statistiques les saisit avec les chiffres signés."),
 list:async({signal})=>{const r=await reports(signal);return r.ok?{ok:true,rows:r.list.map(x=>({id:x.id,ref:x.reportType+" "+day(x.periodStart),state:REP_STATE[x.status]??"NEW",version:x.version,
  values:{f0:codeWords(x.reportType),f1:day(x.periodStart)+" - "+day(x.periodEnd),f2:x.totalRows!=null?x.totalRows?x.totalRows+bi(" figures"," chiffres"):bi("No figures yet","Aucun chiffre pour le moment"):""}}))}:r.res;},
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
 /** A report starts on the page that reads the hospital's figures into it; a report typed here would go out empty. */
 createHref:screenPath("M28-S24"),
 jobs:{},
};
const archive:Conn={
 why:submissions.why,actWhy:noMore,
 list:async({signal})=>{const r=await reports(signal);return r.ok?{ok:true,rows:r.list.filter(x=>["SUBMITTED","ACKNOWLEDGED","SUPERSEDED"].includes(x.status)).map(x=>({id:x.id,ref:x.reportType+" "+day(x.periodStart),state:"CLOSED",version:x.version,
  values:{f0:codeWords(x.reportType)+" "+day(x.periodStart),f1:String(x.revisionNo??""),f2:day(x.submittedAt),f3:str(x.recipient)}}))}:r.res;},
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
  return {ok:true,rows:l.map(x=>{manualRaw.set(x.id,x);return {id:x.id,ref:x.indicatorKey,state:x.status==="REVIEWED"?"DONE":x.status==="REJECTED"?"REJECTED":"OPEN",values:{f0:codeWords(x.area),f1:day(x.periodStart)+" - "+day(x.periodEnd),f2:x.value,f3:str(x.note)}};})};
 },
 /** A paper register total names its area, indicator, period and register; what the register did not capture makes the coverage partial. */
 createFields:async()=>[
  fd("f0","Area","Domaine","select",true,words(STAT_AREAS)),
  fd("indicator","Indicator key","Clé de l'indicateur","text",true),
  fd("from","Period from","Période du","date",true),
  fd("to","Period to","Période au","date",true),
  fd("register","Paper register","Registre papier","text",true),
  fd("f2","Figure","Chiffre","number",true),
  fd("f3","Not captured","Non saisi","area",false),
 ],
 create:async(v,key)=>{
  const area=back(v.f0,STAT_AREAS).toLowerCase();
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
  return {ok:true,rows:l.map(x=>({id:x.id,ref:x.indicatorKey,state:x.status==="RESOLVED"?"DONE":x.status==="WITHDRAWN"?"CLOSED":x.status==="SENT"?"SENT":"OPEN",version:x.version,at:x.raisedAt??undefined,
   values:{f0:codeWords(x.indicatorKey),f1:str(x.sourceRef)||codeWords(x.area),f2:x.issue,f3:x.ownerService}}))};
 },
 /** A check names the figure or record (a reference without spaces, so it cannot carry a name), the problem and the service asked to look. */
 createFields:async()=>[
  fd("f0","Check","Contrôle","text",false),
  fd("area","Area","Domaine","select",true,words(STAT_AREAS)),
  fd("f1","Record or figure (reference)","Dossier ou chiffre (référence)","text",true),
  fd("f2","Problem","Problème","area",true),
  fd("f3","Asked of","Demandé à","text",true),
 ],
 create:async(v,key)=>{
  const area=back(v.area,STAT_AREAS).toLowerCase();
  if(!area)return bad("invalid_correction");
  return act(await analytics("POST","stat-corrections",{key,body:{area,sourceRef:trim(v.f1),issue:trim(v.f2),ownerService:trim(v.f3),...(trim(v.f0)?{reportingNote:trim(v.f0)}:{})}}));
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
 /** A new version of a form is a draft with its full layout (the cells and their codes, as the JSON layout the statistics service reads). */
 createFields:async env=>{
  const t=await analytics<unknown>("GET","stat-report-types",{signal:env.signal});
  if(!t.ok)return null;
  typePick.clear();for(const x of itemsOf(t.data)??[])typePick.set(bi(str(x.en),str(x.fr))||str(x.key),str(x.key));
  return [
   fd("type","Report type","Type de rapport","select",true,[...typePick.keys()].map(x=>[x,x] as const)),
   fd("f0","Form","Formulaire","text",true),
   fd("f1","Version","Version","text",true),
   fd("f2","Cells and codes","Cellules et codes","area",true),
  ];
 },
 create:async(v,key)=>{
  const type=typePick.get(v.type??"");
  if(!type)return bad("invalid_template");
  let layout:unknown;
  try{layout=JSON.parse(trim(v.f2));}catch{return bad("invalid_layout");}
  return act(await analytics("POST","stat-templates",{key,body:{reportType:type,formName:trim(v.f0),revision:trim(v.f1),layout}}));
 },
 acts:{
  /** Retire: the form version is taken out of use with its reason; the version itself is kept unchanged. */
  a0:async(row,v,key)=>trim(v.why)?act(await analytics("POST","stat-templates/"+encodeURIComponent(row.id)+"/retirement",{key,body:{reason:trim(v.why)}})):bad("reason_required"),
  /** From this month on, new reports use this version; reports already made keep theirs. */
  use:async(row,v,key)=>/^\d{4}-\d{2}-\d{2}$/.test(v.from??"")?act(await analytics("POST","stat-templates/"+encodeURIComponent(row.id)+"/activation",{key,body:{effectiveFrom:v.from.slice(0,7)}})):bad("invalid_effective_from"),
 },
 moreActs:[{id:"use",en:"Put in force",fr:"Mettre en vigueur",icon:"check",from:["NEW"],to:"ACTIVE",by:["stat"],second:false,reason:false,confirm:false}],
 actFields:{use:[fd("from","In force from the month of","En vigueur à partir du mois de","date",true)]},
};

/** A numerator or denominator as written in the drawn form: "COUNT", "SUM field", optionally "WHERE field = value", or the service's JSON term. */
function term(t:string):Record<string,unknown>|null{
 const x=t.trim();
 if(x.startsWith("{")){try{const v=JSON.parse(x);return v&&typeof v==="object"&&!Array.isArray(v)?v:null;}catch{return null;}}
 const m=/^(COUNT|SUM\s+([a-z][a-z0-9_.]*))(?:\s+WHERE\s+([a-z][a-z0-9_.]*)\s*=\s*(.+))?$/i.exec(x);
 if(!m)return null;
 const out:Record<string,unknown>=m[2]?{agg:"SUM",field:m[2]}:{agg:"COUNT"};
 if(m[3])out.where=[{field:m[3],op:"eq",value:m[4].trim()}];
 return out;
}
type Metric={id:string;metricKey:string;nameEn:string;nameFr:string;domain:string;unit:string;definition?:string;status:string;version:number};
const METRIC_STATE:Record<string,string>={DRAFT:"PENDING",APPROVED:"ACTIVE",REJECTED:"REJECTED",RETIRED:"OFF"};
const indicators:Conn={
 why:b("The analytics service did not give the indicator definitions.","Le service d'analyse n'a pas fourni les définitions d'indicateurs."),
 actWhy:b("An indicator is defined with its source and formula in the analytics workbench; calculating one needs its period there.","Un indicateur se définit avec sa source et sa formule dans le poste d'analyse ; son calcul demande sa période."),
 list:async({signal})=>{
  const r=await analytics<Page<Metric>>("GET","metrics",{query:{size:100},signal});
  if(!r.ok)return nFail(r);
  const l=Array.isArray(r.data)?r.data as unknown as Metric[]:r.data?.items;
  if(!Array.isArray(l))return {ok:false,phase:"unavailable"};
  return {ok:true,rows:l.map(x=>({id:x.id,ref:x.metricKey,state:METRIC_STATE[x.status]??"PENDING",version:x.version,
   values:{f0:bi(x.nameEn,x.nameFr),f1:typeof x.definition==="string"?x.definition:"",f2:x.unit??"",f3:""}}))};
 },
 createFields:async env=>{
  const r=await analytics<Record<string,unknown>[]>("GET","sources",{signal:env.signal});
  const keys=r.ok&&Array.isArray(r.data)?r.data.filter(x=>str(x.status)!=="SUSPENDED").map(x=>str(x.source_key??x.sourceKey)).filter(Boolean):[];
  return [
   {k:"f0",en:"Indicator",fr:"Indicateur",type:"text",opts:[],req:true},
   {k:"f1",en:"Numerator",fr:"Numérateur",type:"area",opts:[],req:true},
   {k:"f2",en:"Denominator",fr:"Dénominateur",type:"area",opts:[],req:true},
   {k:"f3",en:"How often",fr:"Fréquence",type:"select",opts:[["Weekly","Hebdomadaire"],["Monthly","Mensuelle"],["Quarterly","Trimestrielle"]],req:true},
   {k:"source",en:"Source",fr:"Source",type:"select",opts:keys.map(x=>[x,x] as const),req:true},
   {k:"domain",en:"Domain",fr:"Domaine",type:"select",opts:[["Operations","Opérations"],["Clinical","Clinique"],["Financial","Financier"]],req:true},
   {k:"unit",en:"Unit",fr:"Unité",type:"select",opts:[["Count","Nombre"],["Ratio","Ratio"],["Percent","Pourcentage"],["Amount","Montant"],["Minutes","Minutes"]],req:true},
   {k:"minCell",en:"Smallest count shown",fr:"Plus petit effectif affiché",type:"number",opts:[],req:true},
   {k:"from",en:"In use from",fr:"En usage à partir du",type:"date",opts:[],req:true},
  ];
 },
 create:async(v,key)=>{
  const name=(v.f0??"").trim();
  const metricKey=name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"_").replace(/^[^a-z]+|_+$/g,"").slice(0,64);
  const numerator=term(v.f1??""),denominator=term(v.f2??"");
  if(!/^[a-z][a-z0-9_.]{1,63}$/.test(metricKey)||!numerator||!denominator)return {ok:false,status:400,error:"invalid_definition"};
  return act(await analytics("POST","metrics",{key,body:{metricKey,nameEn:name,nameFr:name,domain:(v.domain??"").toUpperCase(),unit:(v.unit??"").toUpperCase(),
   minCell:Number(v.minCell),effectiveFrom:v.from,definition:{schemaVersion:1,source:v.source,numerator,denominator,frequency:(v.f3??"").toUpperCase()}}}));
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
 quick:["a1"],
 why:b("The analytics service did not give the report schedules.","Le service d'analyse n'a pas fourni les programmations de rapports."),
 actWhy:b("A schedule is set on an approved report; stopping one needs its reason.","Une programmation se règle sur un rapport approuvé ; l'arrêter demande son motif."),
 list:async({signal})=>{
  const r=await analytics<Page<Sched>>("GET","schedules",{query:{size:100},signal});
  if(!r.ok)return nFail(r);
  const l=Array.isArray(r.data)?r.data as unknown as Sched[]:r.data?.items;
  if(!Array.isArray(l))return {ok:false,phase:"unavailable"};
  return {ok:true,rows:l.map(x=>({id:x.id,ref:x.reportKey,state:x.enabled?"ACTIVE":"OFF",
   values:{f0:bi(x.nameEn,x.nameFr),f1:every(Number(x.everyMinutes)),f2:day(x.nextRunAt),f3:""}}))};
 },
 /** A schedule is set on an approved report: how often it runs and how many days each run covers. The first run is one interval from now. */
 createFields:async env=>{
  const reps=await approvedReports(env.signal);
  if(!reps)return null;
  return [
   fd("f0","Report","Rapport","select",true,reps),
   fd("f1","How often","Fréquence","select",true,[["Daily","Quotidienne"],["Weekly","Hebdomadaire"],["Monthly","Mensuelle"]]),
   fd("lookback","Days covered by each run","Jours couverts par chaque exécution","number",true),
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
 reportPick.clear();for(const x of l)if(x.status==="APPROVED")reportPick.set(bi(x.nameEn,x.nameFr)+" ("+x.reportKey+")",x);
 return [...reportPick.keys()].map(x=>[x,x] as const);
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
