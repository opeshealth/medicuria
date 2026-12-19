/**
 * What each register of drawing 18 reads and which steps its service accepts. Reads and steps use the calls the existing workbenches use
 * (lib/nutrition/client, lib/specialty/client, lib/analytics/client, lib/statistics, the operations items proxy). A register or a step with no
 * service call yet has no entry: the screen then says "Not connected" with the reason written here. No row or value is invented.
 */
import {call as nutrition,type Incident,type Order,type Page,type Batch,type Tray,type WorklistRow,type AuditEvent,type Result as NResult} from "../../lib/nutrition/client";
import {call as analytics,type Result as AResult} from "../../lib/analytics/client";
import {api as specialty,type Row as SpecRow} from "../../lib/specialty/client";
import {loadArea} from "../../lib/statistics/client";
import {facilityToday} from "../../lib/facility-profile";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {bi} from "./register/text";
import {codeWords,day,failed,hhmm,http,itemsOf,short,str} from "./register/http";
import type {ActResult,Both,Conn,Conns,ListResult,LogLine,Row} from "./register/types";

const b=(en:string,fr:string):Both=>[en,fr];
const link=(id:string)=>{try{return screenPath(id);}catch{return undefined;}};
function nFail(r:Extract<NResult<unknown>,{ok:false}>|Extract<AResult<unknown>,{ok:false}>):ListResult{
 const code=r.code;
 if(r.status===401)return {ok:false,phase:"login"};
 if(r.status===403||r.status===404)return {ok:false,phase:"denied"};
 if(r.kind==="notconfigured"||(r.status===503&&/not_authorized|not_enabled|gate/.test(code)))return {ok:false,phase:"off"};
 return {ok:false,phase:"unavailable"};
}
const act=(r:NResult<unknown>|AResult<unknown>):ActResult=>r.ok?{ok:true}:{ok:false,status:r.status,error:r.code||"request_failed"};

/* ---------- nutrition (M26) ---------- */
const NUT_WHY=b("The nutrition service did not give this list.","Le service de nutrition n'a pas fourni cette liste.");
const ORDER_STATE:Record<string,string>={PRESCRIBED:"PENDING",APPROVED:"ACTIVE",SUPERSEDED:"CLOSED",EXPIRED:"CLOSED",CANCELLED:"REJECTED",REVOKED:"REJECTED"};
const BATCH_STATE:Record<string,string>={DRAFT:"NEW",RELEASED:"PROGRESS",PREPARED:"DONE",DISPATCH_APPROVED:"DONE",CANCELLED:"REJECTED"};
const TRAY_STATE:Record<string,string>={LOADED:"NEW",IN_TRANSIT:"NEW",DELIVERED:"DONE",ACKNOWLEDGED:"DONE",EXCEPTION:"ALERT",RETURNED:"REJECTED"};
const INC_STATE:Record<string,string>={OPEN:"OPEN",ESCALATED:"ALERT",RESOLVED:"DONE"};

async function nutList<T>(path:string,query:Record<string,string|number>,map:(x:T)=>Row,signal?:AbortSignal):Promise<ListResult>{
 const r=await nutrition<Page<T>|T[]>("GET",path,{query,signal});
 if(!r.ok)return nFail(r);
 const items=Array.isArray(r.data)?r.data:r.data?.items;
 return Array.isArray(items)?{ok:true,rows:items.map(map)}:{ok:false,phase:"unavailable"};
}
const patients:Conn={
 why:NUT_WHY,actWhy:b("The diet and fasting of a patient come to the nutrition service from the ward record and the care orders; they are not typed here.","Le régime et le jeûne d'un patient arrivent au service de nutrition depuis le dossier du patient et les prescriptions ; ils ne se saisissent pas ici."),
 link:link("M26-S01"),
 list:({signal})=>nutList<WorklistRow>("worklist",{sort:"ward",dir:"asc",page:0,size:100},w=>({
  id:w.patientRef,patientRef:w.patientRef,ref:w.bedCode?w.wardCode+" "+w.bedCode:w.patientRef.slice(0,8).toUpperCase(),state:w.hasException?"ALERT":"ACTIVE",urgent:w.hasException,at:w.mealUpdatedAt??undefined,
  values:{f0:w.patientLabel||"",f1:[w.wardCode,w.bedCode].filter(Boolean).join(" "),f2:[codeWords(w.dietCategory),w.texture&&w.texture!=="NONE"?codeWords(w.texture):""].filter(Boolean).join(", "),
   f3:[...(w.restrictions??[]),...(w.excludedAllergens??[])].map(codeWords).join(", "),f4:w.fastingReason?"Yes":"No"}}),signal),
};
const history=async(path:string,row:Row,signal?:AbortSignal):Promise<LogLine[]|null>=>{
 const r=await nutrition<AuditEvent[]>("GET",path,{signal});
 return r.ok&&Array.isArray(r.data)?r.data.map(e=>({at:e.occurredAt,by:short(e.actorId),what:codeWords(e.action)})):null;
};
const orders:Conn={
 why:NUT_WHY,link:link("M26-S02"),
 actWhy:b("A diet order needs the patient, a coded diet and texture and the meal times; the order form of the nutrition workbench holds them.","Une prescription de régime demande le patient, un régime et une texture codés et les repas ; le formulaire du poste nutrition les contient."),
 list:({signal})=>nutList<Order>("orders",{page:0,size:100},o=>({id:o.id,ref:o.id.slice(0,8).toUpperCase(),patientRef:o.patientRef,state:ORDER_STATE[o.status]??"PENDING",version:o.version,at:o.updatedAt,
  values:{f0:"",f1:codeWords(o.dietCategory),f2:codeWords(o.texture),f3:[...o.restrictions,...o.excludedAllergens].map(codeWords).join(", "),f4:day(o.effectiveFrom),f5:short(o.prescriberId)}}),signal),
 history:(row,{signal})=>history(`orders/${row.id}/history`,row,signal),
 acts:{
  a0:async(row,v,key)=>act(await nutrition("POST",`orders/${row.id}/approve`,{body:{expectedVersion:row.version},key})),
  a2:async(row,v,key)=>act(await nutrition("POST",`orders/${row.id}/cancel`,{body:{expectedVersion:row.version,reason:v.why},key})),
 },
};
const production:Conn={
 why:NUT_WHY,link:link("M26-S03"),
 actWhy:b("A meal plan is made for a ward, a date and a cut-off time in the nutrition workbench.","Un plan de repas se fait par service, date et heure limite dans le poste nutrition."),
 list:({signal})=>nutList<Batch>("batches",{page:0,size:100},x=>({id:x.id,ref:x.wardCode+" "+x.mealDate,state:BATCH_STATE[x.status]??"NEW",version:x.version,at:x.updatedAt,
  values:{f0:codeWords(x.mealType),f1:x.wardCode,f2:String(Object.values(x.portions??{}).reduce((a,n)=>a+Number(n||0),0)),f3:Object.entries(x.portions??{}).map(([k,n])=>codeWords(k)+" "+n).join(", "),f4:hhmm(x.cutoffAt)}}),signal),
 acts:{
  a0:async(row,v,key)=>act(await nutrition("POST",`batches/${row.id}/release`,{body:{expectedVersion:row.version},key})),
  a1:async(row,v,key)=>act(await nutrition("POST",`batches/${row.id}/prepared`,{body:{expectedVersion:row.version},key})),
 },
};
const delivery:Conn={
 why:NUT_WHY,link:link("M26-S04"),
 actWhy:b("Delivery is confirmed at the bedside by scanning the patient's wristband; the delivery screen of the nutrition workbench does that.","La livraison se confirme au lit en lisant le bracelet du patient ; l'écran de livraison du poste nutrition le fait."),
 list:({signal})=>nutList<Tray>("trays",{page:0,size:100},t=>({id:t.id,ref:t.trayCode,patientRef:t.patientLabel?undefined:t.patientRef,state:TRAY_STATE[t.status]??"NEW",version:t.version,urgent:t.status==="EXCEPTION",at:t.updatedAt,
  values:{f0:t.patientLabel||"",f1:codeWords(t.mealType),f2:[codeWords(t.dietCategory),t.texture&&t.texture!=="NONE"?codeWords(t.texture):""].filter(Boolean).join(", "),f3:""}}),signal),
};
type Subst={id:string;meal_service_id:string;original_item_code:string;substitute_item_code:string;reason_code:string;status:string;version:number;
 created_at?:string;patient_ref?:string;ward_code?:string;bed_code?:string;meal_type?:string;meal_date?:string};
const SUBST_STATE:Record<string,string>={PROPOSED:"PENDING",APPROVED:"OK",REJECTED:"REJECTED"};
const subst:Conn={
 why:b("The nutrition service did not give the meal substitutions.","Le service de nutrition n'a pas fourni les remplacements de repas."),
 actWhy:b("A substitution is proposed from the meal batch in the nutrition workbench, where the planned meal is chosen.","Un remplacement se propose depuis le lot de repas du poste nutrition, où le repas prévu est choisi."),link:link("M26-S03"),
 list:({signal})=>nutList<Subst>("substitutions",{page:0,size:100},x=>({id:x.id,ref:x.id.slice(0,8).toUpperCase(),patientRef:x.patient_ref,state:SUBST_STATE[x.status]??"PENDING",version:x.version,at:x.created_at,
  values:{f0:[x.ward_code,x.bed_code].filter(Boolean).join(" / "),f1:[codeWords(x.meal_type??""),codeWords(x.original_item_code)].filter(Boolean).join(": "),f2:codeWords(x.substitute_item_code),f3:codeWords(x.reason_code)}}),signal),
 acts:{
  a0:async(row,v,key)=>act(await nutrition("POST",`substitutions/${row.id}/decision`,{body:{expectedVersion:row.version,approve:true,note:v.why??""},key})),
  a1:async(row,v,key)=>act(await nutrition("POST",`substitutions/${row.id}/decision`,{body:{expectedVersion:row.version,approve:false,note:v.why},key})),
 },
};
const kincident:Conn={
 why:NUT_WHY,link:link("M26-S04"),
 actWhy:b("Escalating needs the role it goes to, chosen in the delivery screen of the nutrition workbench; reporting an incident starts from a tray there.","Signaler plus haut demande le rôle destinataire, choisi dans l'écran de livraison du poste nutrition ; un incident se déclare depuis un plateau.") ,
 list:({signal})=>nutList<Incident>("incidents",{page:0,size:100},i=>({id:i.id,ref:i.id.slice(0,8).toUpperCase(),state:INC_STATE[i.status]??"OPEN",version:i.version,urgent:i.status==="ESCALATED",at:i.createdAt,
  values:{f0:i.description,f1:codeWords(i.severity),f2:short(i.mealServiceId)}}),signal),
 acts:{a1:async(row,v,key)=>act(await nutrition("POST",`incidents/${row.id}/resolve`,{body:{expectedVersion:row.version,note:v.why},key}))},
};

/* ---------- equipment (M23, through the operations items proxy) ---------- */
type Item={id:string;recordType:string;status:string;version:number;createdBy?:string;lastActor?:string;fields?:Record<string,string|number>};
const OPS_WHY=b("The operations service did not give the equipment records.","Le service des opérations n'a pas fourni les fiches d'équipement.");
const OPS_ACT=b("Each equipment step needs evidence the service checks (an inspection reference, a verified work order, a second person); the maintenance screens record it.","Chaque étape sur un équipement demande une preuve que le service contrôle (référence d'inspection, ordre vérifié, seconde personne) ; les écrans de maintenance la saisissent.");
async function items(signal?:AbortSignal):Promise<{ok:true;items:Item[]}|{ok:false;res:ListResult}>{
 const r=await http<unknown>("GET","/api/operations/proxy/M23/items",{signal});
 if(!r.ok)return {ok:false,res:failed(r)};
 const list=itemsOf(r.data);
 return list?{ok:true,items:list.filter(x=>x&&typeof x.id==="string") as unknown as Item[]}:{ok:false,res:{ok:false,phase:"unavailable"}};
}
const F=(i:Item,k:string)=>str(i.fields?.[k]);
const ASSET_STATE:Record<string,string>={REGISTERED:"OFF",COMMISSIONED:"OK",ACTIVE:"OK",SERVICEABLE:"OK",OUT_OF_SERVICE_HOLD:"ALERT",RETIRED:"OFF"};
const COMM_STATE:Record<string,string>={REGISTERED:"NEW",COMMISSIONED:"PENDING",ACTIVE:"OK",SERVICEABLE:"OK",OUT_OF_SERVICE_HOLD:"ALERT",RETIRED:"CLOSED"};
const WORK_STATE:Record<string,string>={WORK_DRAFT:"NEW",WORK_OPEN:"NEW",WORK_ASSIGNED:"PROGRESS",WORK_COMPLETE_PENDING_VERIFICATION:"PENDING",WORK_VERIFIED:"DONE"};
const opsList=(pick:(all:Item[],signal?:AbortSignal)=>Row[])=>async({signal}:{signal?:AbortSignal}):Promise<ListResult>=>{
 const r=await items(signal);
 return r.ok?{ok:true,rows:pick(r.items)}:r.res;
};
const assetName=(all:Item[],id:string)=>{const a=all.find(x=>x.id===id);return a?F(a,"title"):"";};
const assets:Conn={
 why:OPS_WHY,actWhy:OPS_ACT,link:link("M23-S01"),
 list:opsList(all=>all.filter(i=>i.recordType==="ASSET").map(i=>({id:i.id,ref:F(i,"serial")||i.id.slice(0,8).toUpperCase(),state:ASSET_STATE[i.status]??"OK",version:i.version,
  values:{f0:F(i,"title"),f1:F(i,"model")||F(i,"manufacturer"),f2:F(i,"serial"),f3:"",f4:""}}))),
};
const commissioning:Conn={
 why:OPS_WHY,actWhy:OPS_ACT,link:link("M23-S02"),
 list:opsList(all=>all.filter(i=>i.recordType==="ASSET").map(i=>({id:i.id,ref:F(i,"serial")||i.id.slice(0,8).toUpperCase(),state:COMM_STATE[i.status]??"NEW",version:i.version,
  values:{f0:F(i,"title"),f1:F(i,"supplierName"),f2:day(F(i,"warrantyExpiresOn")),f3:day(F(i,"installedOn")),f4:F(i,"inspectionRef")}}))),
};
const work:Conn={
 why:OPS_WHY,actWhy:OPS_ACT,link:link("M23-S03"),
 list:opsList(all=>all.filter(i=>i.recordType==="WORK_ORDER").map(i=>({id:i.id,ref:i.id.slice(0,8).toUpperCase(),state:WORK_STATE[i.status]??"NEW",version:i.version,urgent:F(i,"severity")==="CRITICAL",
  values:{f0:assetName(all,F(i,"assetRef"))||F(i,"title"),f1:F(i,"description")||F(i,"title"),f2:codeWords(F(i,"severity")),f3:"",f4:day(F(i,"dueAt"))}}))),
};
const execution:Conn={
 why:OPS_WHY,actWhy:OPS_ACT,link:link("M23-S04"),
 list:opsList(all=>all.filter(i=>i.recordType==="WORK_ORDER"&&["WORK_COMPLETE_PENDING_VERIFICATION","WORK_VERIFIED"].includes(i.status)).map(i=>({id:i.id,ref:i.id.slice(0,8).toUpperCase(),state:i.status==="WORK_VERIFIED"?"DONE":"NEW",version:i.version,
  values:{f0:F(i,"title"),f1:F(i,"description"),f2:"",f3:"",f4:F(i,"inspectionRef")}}))),
};
const returns:Conn={
 why:OPS_WHY,actWhy:OPS_ACT,link:link("M23-S05"),
 list:opsList(all=>all.filter(i=>i.recordType==="ASSET"&&["OUT_OF_SERVICE_HOLD","RETIRED"].includes(i.status)).map(i=>({id:i.id,ref:F(i,"serial")||i.id.slice(0,8).toUpperCase(),state:i.status==="RETIRED"?"CLOSED":"PENDING",version:i.version,
  values:{f0:F(i,"title"),f1:F(i,"inspectionRef"),f2:codeWords(F(i,"conditionCode")),f3:F(i,"disposalRef")}}))),
};

/* ---------- specialty clinics (M17) ---------- */
const CLINICS:Record<string,string>={obg:"OBGYN",ped:"PEDIATRICS_NEONATOLOGY",car:"CARDIOLOGY",den:"DENTISTRY",der:"DERMATOLOGY",end:"ENDOCRINOLOGY_CHRONIC",onc:"ONCOLOGY",reh:"REHABILITATION"};
const SPEC_STATE:Record<string,string>={REGISTERED:"NEW",ASSESSED:"PROGRESS",TREATMENT_FOLLOWUP:"PROGRESS",CLOSED:"DONE",CANCELLED:"REJECTED"};
function clinic(code:string,screen:string):Conn{
 return {
  why:b("The specialty service did not give the episodes of this clinic.","Le service des spécialités n'a pas fourni les épisodes de cette clinique."),
  actWhy:b("Enrolling and signing use the typed forms and the approved pathway of the specialty workbench.","L'inscription et la signature utilisent les formulaires typés et le parcours approuvé du poste des spécialités."),link:link(screen),
  list:async({signal})=>{
   const r=await specialty<SpecRow[]>("GET","list",{query:{limit:100},signal});
   if(!r.ok)return failed(r);
   if(!Array.isArray(r.data))return {ok:false,phase:"unavailable"};
   return {ok:true,rows:r.data.filter(x=>x.package_code===code).map(x=>({id:x.id,ref:x.id.slice(0,8).toUpperCase(),patientRef:x.patient_ref,state:SPEC_STATE[x.status]??"NEW",version:x.version,at:x.created_at,
    values:{f0:"",f1:"",f2:"",f3:short(x.responsible_clinician),f7:day(x.next_followup_due)}}))};
  },
 };
}

/* ---------- statistics (analytics and the statistics proxy) ---------- */
const STAT_WHY=b("The statistics service did not give these figures.","Le service de statistiques n'a pas fourni ces chiffres.");
function periodOf(){const to=facilityToday();const d=new Date(to+"T12:00:00Z");d.setUTCDate(d.getUTCDate()-30);return {from:d.toISOString().slice(0,10),to};}
const noMore=b("The figures are read only; a figure is changed where it comes from.","Les chiffres sont en lecture seule ; un chiffre se corrige là où il naît.");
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
 }};
type Exp={id:string;reportKey:string;periodStart:string;periodEnd:string;format:string;status:string;expiresAt?:string|null};
const history_:Conn={
 why:b("The analytics service did not give the report exports.","Le service d'analyse n'a pas fourni les exports de rapports."),
 actWhy:b("An export is approved by a second person in the analytics workbench, which shows its purpose and file.","Un export est approuvé par une seconde personne dans le poste d'analyse, qui en montre le motif et le fichier."),
 list:async({signal})=>{
  const r=await analytics<Page<Exp>>("GET","exports",{query:{size:100},signal});
  if(!r.ok)return nFail(r);
  const l=Array.isArray(r.data)?r.data as unknown as Exp[]:r.data?.items;
  if(!Array.isArray(l))return {ok:false,phase:"unavailable"};
  return {ok:true,rows:l.map(x=>({id:x.id,ref:x.reportKey,state:/PEND|REQUEST/.test(x.status)?"PENDING":/REJECT|DENIED/.test(x.status)?"REJECTED":/EXPIR/.test(x.status)?"CLOSED":"DONE",
   values:{f0:x.reportKey,f1:day(x.periodStart)+" - "+day(x.periodEnd),f2:x.format,f3:day(x.expiresAt)}}))};
 }};
type SRep={id:string;reportType:string;periodStart:string;periodEnd:string;status:string;version:number;revisionNo?:number;submittedAt?:string|null;recipient?:string|null;totalRows?:number|null};
async function reports(signal?:AbortSignal):Promise<{ok:true;list:SRep[]}|{ok:false;res:ListResult}>{
 const r=await analytics<Page<SRep>>("GET","stat-reports",{query:{size:100},signal});
 if(!r.ok)return {ok:false,res:nFail(r)};
 const l=Array.isArray(r.data)?r.data as unknown as SRep[]:r.data?.items;
 return Array.isArray(l)?{ok:true,list:l}:{ok:false,res:{ok:false,phase:"unavailable"}};
}
const REP_STATE:Record<string,string>={DRAFT:"NEW",RETURNED:"NEW",READY:"PENDING",APPROVED:"OK",SUBMITTED:"SENT",ACKNOWLEDGED:"DONE",SUPERSEDED:"CLOSED"};
const submissions:Conn={
 why:b("The analytics service did not give the statistical reports.","Le service d'analyse n'a pas fourni les rapports statistiques."),
 actWhy:b("Submitting needs the route and recipient, and the receipt needs its reference; the statistics workbench records them with the signed figures.","La transmission demande la voie et le destinataire, l'accusé sa référence ; le poste de statistiques les saisit avec les chiffres signés."),
 list:async({signal})=>{const r=await reports(signal);return r.ok?{ok:true,rows:r.list.map(x=>({id:x.id,ref:x.reportType+" "+day(x.periodStart),state:REP_STATE[x.status]??"NEW",version:x.version,
  values:{f0:codeWords(x.reportType),f1:day(x.periodStart)+" - "+day(x.periodEnd),f2:x.totalRows!=null?String(x.totalRows):""}}))}:r.res;},
 acts:{
  a0:async(row,v,key)=>act(await analytics("POST","stat-reports/"+encodeURIComponent(row.id)+"/ready",{body:{expectedVersion:row.version},key})),
  a1:async(row,v,key)=>act(await analytics("POST","stat-reports/"+encodeURIComponent(row.id)+"/decision",{body:{expectedVersion:row.version,approve:true,note:v.why??""},key})),
  a2:async(row,v,key)=>act(await analytics("POST","stat-reports/"+encodeURIComponent(row.id)+"/decision",{body:{expectedVersion:row.version,approve:false,note:v.why??""},key})),
 }};
const archive:Conn={
 why:submissions.why,actWhy:noMore,
 list:async({signal})=>{const r=await reports(signal);return r.ok?{ok:true,rows:r.list.filter(x=>["SUBMITTED","ACKNOWLEDGED","SUPERSEDED"].includes(x.status)).map(x=>({id:x.id,ref:x.reportType+" "+day(x.periodStart),state:"CLOSED",version:x.version,
  values:{f0:codeWords(x.reportType)+" "+day(x.periodStart),f1:String(x.revisionNo??""),f2:day(x.submittedAt),f3:str(x.recipient)}}))}:r.res;},
};
type Manual={id:string;area:string;periodStart:string;periodEnd:string;value:string;note?:string|null;status:string;indicatorKey:string};
const areas:Conn={
 why:b("The analytics service did not give the paper register totals.","Le service d'analyse n'a pas fourni les totaux des registres papier."),
 actWhy:b("A paper register total names its ward, indicator and coverage; the statistics workbench takes them.","Le total d'un registre papier nomme son service, son indicateur et sa couverture ; le poste de statistiques les prend."),
 list:async({signal})=>{
  const r=await analytics<Page<Manual>>("GET","stat-manual-entries",{query:{size:100},signal});
  if(!r.ok)return nFail(r);
  const l=Array.isArray(r.data)?r.data as unknown as Manual[]:r.data?.items;
  if(!Array.isArray(l))return {ok:false,phase:"unavailable"};
  return {ok:true,rows:l.map(x=>({id:x.id,ref:x.indicatorKey,state:x.status==="REVIEWED"?"DONE":x.status==="REJECTED"?"REJECTED":"OPEN",values:{f0:codeWords(x.area),f1:day(x.periodStart)+" - "+day(x.periodEnd),f2:x.value,f3:str(x.note)}}))};
 }};
type Corr={id:string;area:string;indicatorKey:string;sourceRef?:string|null;issue:string;ownerService:string;status:string;version:number;raisedAt?:string|null};
const quality:Conn={
 why:b("The analytics service did not give the data checks.","Le service d'analyse n'a pas fourni les contrôles de données."),
 actWhy:b("A check is raised and closed with the figure it concerns and the resolution text; the statistics workbench records both.","Un contrôle se lève et se clôt avec le chiffre concerné et le texte de résolution ; le poste de statistiques enregistre les deux."),
 list:async({signal})=>{
  const r=await analytics<Page<Corr>>("GET","stat-corrections",{query:{size:100},signal});
  if(!r.ok)return nFail(r);
  const l=Array.isArray(r.data)?r.data as unknown as Corr[]:r.data?.items;
  if(!Array.isArray(l))return {ok:false,phase:"unavailable"};
  return {ok:true,rows:l.map(x=>({id:x.id,ref:x.indicatorKey,state:x.status==="RESOLVED"?"DONE":x.status==="WITHDRAWN"?"CLOSED":"OPEN",version:x.version,at:x.raisedAt??undefined,
   values:{f0:codeWords(x.indicatorKey),f1:str(x.sourceRef)||codeWords(x.area),f2:x.issue,f3:x.ownerService}}))};
 }};
type Tpl={id:string;reportType:string;formName:string;revision:string;cells?:number;mappedCells?:number;activations?:unknown[]};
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
   for(const x of l)rows.push({id:x.id,ref:x.revision,state:x.activations&&x.activations.length?"ACTIVE":"NEW",values:{f0:x.formName,f1:x.revision,f2:x.cells!=null?x.cells+" / "+(x.mappedCells??0):""}});
  }));
  return ok||!types.length?{ok:true,rows}:bad;
 }};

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
 acts:{
  a0:async(row,v,key)=>act(await analytics("POST","metrics/"+encodeURIComponent(row.id)+"/decision",{body:{expectedVersion:row.version,approve:true,note:v.why??""},key})),
  a1:async(row,v,key)=>act(await analytics("POST","metrics/"+encodeURIComponent(row.id)+"/decision",{body:{expectedVersion:row.version,approve:false,note:v.why??""},key})),
 }};
type Sched={id:string;reportKey:string;nameEn:string;nameFr:string;everyMinutes:number;lookbackDays:number;nextRunAt:string;enabled:boolean;createdBy?:string};
const every=(m:number)=>m===1440?bi("Daily","Quotidienne"):m===10080?bi("Weekly","Hebdomadaire"):m>=40320&&m<=44640?bi("Monthly","Mensuelle"):bi(`Every ${m} minutes`,`Toutes les ${m} minutes`);
const schedules:Conn={
 why:b("The analytics service did not give the report schedules.","Le service d'analyse n'a pas fourni les programmations de rapports."),
 actWhy:b("A schedule is set from the report in the analytics workbench; the service cannot stop one yet.","Une programmation se règle depuis le rapport dans le poste d'analyse ; le service ne sait pas encore l'arrêter."),
 list:async({signal})=>{
  const r=await analytics<Page<Sched>>("GET","schedules",{query:{size:100},signal});
  if(!r.ok)return nFail(r);
  const l=Array.isArray(r.data)?r.data as unknown as Sched[]:r.data?.items;
  if(!Array.isArray(l))return {ok:false,phase:"unavailable"};
  return {ok:true,rows:l.map(x=>({id:x.id,ref:x.reportKey,state:x.enabled?"ACTIVE":"OFF",
   values:{f0:bi(x.nameEn,x.nameFr),f1:every(Number(x.everyMinutes)),f2:day(x.nextRunAt),f3:""}}))};
 }};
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
