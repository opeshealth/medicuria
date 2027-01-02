/**
 * Insurance registers (drawing 17) joined to the insurance service (BFF /api/insurance/proxy): payers, coverages, authorizations and claims.
 * Connected: the lists, Send to payer (authorization submit), Check the claim (claim validate), and the payer's Suspend / Reactivate
 * (payer status; the service refuses a Reactivate by the person who created the payer or changed its rules since it was last in use).
 * Payer answers, adjudication, appeals and payer set-up carry files with a fingerprint, codes and amounts the drawn forms do not have: they stay
 * on the working screen. M20 is a gated module: a 503 module_not_authorized reads as "not switched on".
 */
import {api,type Row} from "../../../lib/insurance/client";
import {b,day,first,phaseOf,short,str,upper} from "./connect-util";
import {withFollowers} from "./followed-by";
import {ofInsurer,type Read} from "./related";
import {answerWords,facilityDayText,moneyText,stateWords} from "./record-words";
import type {ActFn,ActResult,Bi,Choices,Connector,Connectors,Field,Input,ReadResult,RegRow} from "./types";
import {amountOf,withCases,type CaseIO} from "./connect-cases";
import {linkedPatient,withPatient} from "./patient-lookup";
import {UNREAD_CLAIMS,billOf,claimFields,claimedOf,coverOf,eligibilityFields,inForce,major,notFollowed,paidAnswer,unpaidPart} from "./known-values";
import {currencyCodeNow} from "../../../lib/facility-currency";
import {typedMajor} from "../../../lib/typed-amount";
import {facilityToday} from "../../../lib/facility-profile";

const base="/workforce/insurance";
const WHY:Bi=b("this step records a payer decision, adjudication or appeal with a document fingerprint, codes and amounts that the drawn form does not carry. Use the working screen.",
 "cette étape enregistre une décision du payeur, une adjudication ou un recours avec l’empreinte d’un document, des codes et des montants que le formulaire dessiné ne porte pas. Utilisez l’écran de travail.");
const NO_CREATE:Bi=b("the service creates this record from a registered patient, a registered payer and coded services; typed names and numbers are not enough.",
 "le service crée ce dossier à partir d’un patient enregistré, d’un payeur enregistré et de services codés ; des noms et numéros saisis ne suffisent pas.");
type Ctx={payers:Record<string,string>;/** The names of the insurers in use, to choose from. */active?:string[];
 /** Insurers saved and not in use (new, or suspended): named in the list with what that means, so a saved insurer is never missing without a word. */waiting?:string[]};
/** New, waiting to be put in use (the service's DRAFT) or suspended: saved, and no record can be joined to it. A refused insurer is closed for good. */
const notInUse=(p:Row)=>["DRAFT","SUSPENDED"].includes(upper(p.status));
const payerName=(c:Ctx,id:unknown)=>c.payers[str(id)]||(str(id)?short(id):"");
const money=(minor:unknown,cur:unknown)=>str(minor)!==""&&Number.isFinite(Number(minor))?moneyText(minor,str(cur)):"";

/** A read as long as its limit may leave older records out: the rows kept from it are then not all of them. */
const full=(list:unknown)=>Array.isArray(list)&&list.length>=100;
async function load(route:string,map:(r:Row,c:Ctx)=>RegRow|null):Promise<ReadResult>{
 const [list,payers]=await Promise.all([api<Row[]>("GET",route,{query:{limit:100}}),api<Row[]>("GET","payers",{query:{limit:100}})]);
 if(!list.ok)return {phase:phaseOf(list.status,list.error)};
 const c:Ctx={payers:{}};
 if(payers.ok&&Array.isArray(payers.data)){
  for(const p of payers.data)c.payers[str(p.id)]=first(p,["name","display_name","payer_name","code"]);
  c.active=payers.data.filter(p=>upper(p.status)==="ACTIVE").map(p=>c.payers[str(p.id)]).filter(Boolean);
  c.waiting=payers.data.filter(notInUse).map(p=>c.payers[str(p.id)]).filter(n=>n&&!c.active!.includes(n));
 }
 return {phase:"ready",rows:(Array.isArray(list.data)?list.data:[]).filter(r=>r.source!=="REGISTER").map(r=>map(r,c)).filter((x):x is RegRow=>!!x),ctx:c,cut:full(list.data)};
}
const base_=(r:Row,st:string,v:Record<string,string>,at?:unknown):RegRow=>({id:short(r.id),key:str(r.id),st,version:Number(r.version)||undefined,raw:r,patientRef:str(r.patient_ref)||undefined,at:str(at)||str(r.updated_at)||str(r.created_at)||null,v,log:[]});
const authState=(s:string)=>s==="DRAFT"?"NEW":s==="SUBMITTED"?"SENT":s==="APPROVED"?"OK":["DENIED","REJECTED"].includes(s)?"REJECTED":["CANCELLED","EXPIRED","CLOSED"].includes(s)?"CLOSED":"PROGRESS";
/** An answered claim (ADJUDICATED, the service's word) was paid short when the payer approved less than the total: that is what an appeal is for. */
const paidShort=(r:Row)=>upper(r.status)==="ADJUDICATED"&&Number(r.approved_minor)<Number(r.total_minor);
/** A checked claim (VALIDATED) waits to be sent to the insurer; no second person is needed for that. */
const claimState=(s:string)=>s==="DRAFT"?"NEW":s==="VALIDATED"?"QUEUED":s==="SUBMITTED"?"SENT":["PAID","SETTLED"].includes(s)?"DONE":["DENIED","PARTIALLY_PAID","REJECTED"].includes(s)?"ALERT":s.includes("APPEAL")?"SENT":["CANCELLED","CLOSED"].includes(s)?"CLOSED":"PROGRESS";

/** A step that needs only the version of the row; the insurance service checks the state and the right. */
const post=(path:(r:RegRow)=>string):ActFn=>async(row):Promise<ActResult>=>{
 const r=await api<unknown>("POST",path(row),{body:{expectedVersion:row.version}});
 return r.ok?{ok:true}:{ok:false,error:r.error,status:r.status};
};
const common={reasonAct:WHY,reasonCreate:NO_CREATE};
const payerStatus=(target:"ACTIVE"|"SUSPENDED"):ActFn=>async(row):Promise<ActResult>=>{
 const r=await api<unknown>("POST","payer-status/"+row.key,{body:{expectedVersion:row.version,target}});
 return r.ok?{ok:true}:{ok:false,error:r.error,status:r.status};
};

/** A new payer is proposed with the drawn terms (V137); a second person activates it (Reactivate). The service keys the retry, so a lost reply makes no duplicate. */
const createPayer=async(input:Record<string,string|boolean>):Promise<ActResult>=>{
 const name=str(input.f0).trim(),share=str(input.f3).trim().replace(",",".");
 if(name.length<2||name.length>160)return {ok:false,error:"invalid_name",status:400};
 if(share&&!(/^\d{1,3}(\.\d{1,2})?$/.test(share)&&Number(share)<=100))return {ok:false,error:"invalid_percent",status:400};
 const r=await api<unknown>("POST","payer-create",{body:{name,plan:str(input.f1).trim()||null,covers:str(input.f2).trim()||null,
  patientSharePercent:share?Number(share):null,exclusions:str(input.f4).trim()||null}});
 return r.ok?{ok:true}:{ok:false,error:r.error,status:r.status};
};
/** A new insurer is saved "Not in use". The record says what puts it in use, and where it is corrected or refused: the service keeps those steps
 * (accepted codes, change of terms, refusal) on the insurer's set-up. */
const NEW_PAYER:RegRow["warning"]={text:b("New insurer, not in use yet: no cover, request or claim can be joined to it. To put it in use, write at least one code it accepts in the insurer's set-up; then a person who may put insurers in use presses Reactivate (another person than the one who added it, unless the hospital lets one person do both). Its patient share is corrected, and a wrong insurer is refused, in the set-up.",
  "Nouvel assureur, pas encore en service : aucune prise en charge, demande ou facture ne peut lui être liée. Pour le mettre en service, écrivez au moins un code qu’il accepte dans le paramétrage de l’assureur ; puis une personne autorisée à mettre les assureurs en service appuie sur Réactiver (une autre personne que celle qui l’a ajouté, sauf si l’hôpital permet à une seule personne de faire les deux). Son ticket modérateur se corrige, et un assureur erroné se refuse, dans le paramétrage."),
 link:{l:b("Open the insurer's set-up","Ouvrir le paramétrage de l’assureur"),href:base+"/payers-and-plans?classic=1"}};
/** The state of an insurer as the page says it: in use, refused for good, otherwise not in use (new or suspended). */
export const payerState=(x:Row)=>["ACTIVE","IN_USE"].includes(upper(x.status))||x.active===true?"ACTIVE":upper(x.status)==="REFUSED"?"REJECTED":"OFF";
const payers:Connector={...common,classic:base+"/payers-and-plans?classic=1",act:{a0:payerStatus("SUSPENDED"),a1:payerStatus("ACTIVE")},create:createPayer,
 // Putting an insurer in use belongs to the job that holds that right: whoever added it reads who is waited for, not an empty record.
 waits:{may:"insurerActivate",steps:["a1"],who:b("Waiting to be put in use by an authorised person","En attente de mise en service par une personne autorisée")},
 read:async()=>{
  const r=await api<Row[]>("GET","payers",{query:{limit:100}});
  if(!r.ok)return {phase:phaseOf(r.status,r.error)};
  return {phase:"ready",cut:full(r.data),rows:(Array.isArray(r.data)?r.data:[]).map(x=>({...base_(x,payerState(x),
   {f0:first(x,["name","display_name","payer_name","code"]),f1:first(x,["plan","plan_name"]),f2:first(x,["covers","coverage_summary"]),f3:str(x.patient_share_percent??x.patient_share),f4:first(x,["exclusions"])}),
   ...(upper(x.status)==="DRAFT"?{mark:b("New","Nouveau"),warning:NEW_PAYER}:{})}))};
 }};
const eligibility:Connector={...common,classic:base+"/payer-eligibility-review?classic=1",
 read:()=>load("coverages",(r,c)=>{
  const s=upper(r.status);
  return base_(r,["ACTIVE","ELIGIBLE","VERIFIED"].includes(s)?"OK":["INACTIVE","INELIGIBLE","EXPIRED","TERMINATED"].includes(s)?"REJECTED":"NEW",
   {f0:"",f1:payerName(c,r.payer_id),f2:first(r,["policy_ref","policy_number"]),f3:first(r,["holder_ref","member_ref"]),f4:day(r.coverage_from),f5:day(r.coverage_to)});
 })};
const preauth:Connector={...common,classic:base+"/payer-authorization-request?classic=1",act:{a0:post(r=>"auth-submit/"+r.key)},
 read:()=>load("authorizations",(r,c)=>base_(r,authState(upper(r.status)),{f0:"",f1:payerName(c,r.payer_id),f2:"",f3:"",f4:money(r.estimate_minor,r.currency),f5:""}))};
const tracking:Connector={...common,classic:base+"/authorization-tracking?classic=1",
 read:()=>load("authorizations",(r,c)=>{
  const s=upper(r.status);
  return ["SUBMITTED","APPROVED","DENIED","EXPIRED"].includes(s)?base_(r,s==="SUBMITTED"?"PROGRESS":"DONE",{f0:short(r.id),f1:day(r.response_due_at),f2:money(r.approved_minor,r.currency),f3:day(r.valid_to)}):null;
 })};
const claims:Connector={...common,classic:base+"/claim-preparation?classic=1",act:{a0:post(r=>"claim-validate/"+r.key)},
 read:()=>load("claims",(r,c)=>{
  const s=upper(r.status);
  return ["DRAFT","VALIDATED"].includes(s)?base_(r,claimState(s),{f0:"",f1:payerName(c,r.payer_id),f2:first(r,["encounter_ref","visit_ref"]),f3:"",f4:"",f5:money(r.total_minor,r.currency),f6:""}):null;
 })};
const submissions:Connector={...common,classic:base+"/claim-submission-and-adjudication?classic=1",
 read:()=>load("claims",(r)=>{
  const s=upper(r.status);
  return ["DRAFT","VALIDATED","CANCELLED"].includes(s)?null:base_(r,paidShort(r)?"ALERT":s==="ADJUDICATED"?"DONE":claimState(s),
   {f0:short(r.id),f1:str(r.claim_version),f2:day(r.submitted_at),f3:"",f4:s==="SETTLED"?money(r.approved_minor,r.currency):""});
 })};
const appeals:Connector={...common,classic:base+"/claim-appeal-and-settlement?classic=1",
 read:()=>load("claims",(r)=>{
  const s=upper(r.status);
  return ["DENIED","PARTIALLY_PAID","REJECTED","APPEALED","APPEAL_SUBMITTED"].includes(s)||paidShort(r)||s.includes("APPEAL")?base_(r,s.includes("APPEAL")?"SENT":"NEW",{f0:short(r.id),f1:"",f2:"",f3:money(r.total_minor,r.currency)}):null;
 })};

/** Drawn register cases (V537): what the drawn forms record when the payer workflow needs coded values they do not carry. */
const io:CaseIO={
 list:screen=>api<Row[]>("GET","registers/"+screen,{query:{limit:100}}),
 steps:id=>api<Row[]>("GET","register-steps/"+id),
 create:body=>api<Row>("POST","register-create",{body}),
 step:(id,body)=>api<Row>("POST","register-step/"+id,{body}),
};
const pf=linkedPatient;
/** "Record covered" makes the cover the cashier and the claim read, when the patient, the insurer and the dates are known. The record says which. */
const eligibilityCases=withCases(eligibility,"eligibility",io,{patient:pf});
const eligibilityWithCover:Connector={...eligibilityCases,detail:async row=>{
 const d=await eligibilityCases.detail!(row);
 if(row.st!=="OK"||(row.raw as Row|undefined)?.source!=="REGISTER")return d;
 const label=b("Cover for the cashier","Prise en charge pour la caisse");
 const no=b("Not made: the patient or the insurer was not recognised, or the dates are not valid. Add it on the working screen.","Non créée : patient ou assureur non reconnu, ou dates non valides. Ajoutez-la sur l’écran de travail.");
 const r=row.patientRef?await api<Row[]>("GET","coverages",{query:{limit:100,patientRef:row.patientRef}}):null;
 if(r&&!r.ok)return d;
 const made=(r?.data??[]).some(c=>str(c.policy_ref)===row.v.f2&&day(c.coverage_from)===day(row.v.f4)&&day(c.coverage_to)===day(row.v.f5));
 return {...(d??{}),extra:[[label,made?"\u2713 "+row.v.f2:"\u2014 "+(typeof document!=="undefined"&&document.documentElement.lang==="fr"?no.fr:no.en)]]};
}};
const registered=(row:RegRow)=>(row.raw as Row|undefined)?.source==="REGISTER";
const ISO_DAY=/^\d{4}-\d{2}-\d{2}$/;
/** What stops a cover check: its validity is not two dates in order, or (today given) the hospital's day is outside it. The service refuses the same. */
export function coverFault(from:unknown,to:unknown,today:string|null):"invalid_dates"|"cover_not_valid_today"|null{
 const first_=str(from).trim(),last=str(to).trim();
 if(!ISO_DAY.test(first_)||!ISO_DAY.test(last)||last<first_)return "invalid_dates";
 return today&&ISO_DAY.test(today)&&(today<first_||today>last)?"cover_not_valid_today":null;
}
const COVER_FAULT:Record<"invalid_dates"|"cover_not_valid_today",Bi>={
 invalid_dates:b("“Valid to” is before “Valid from”, or a date is missing: this check cannot be recorded as covered. Record it as not covered, then check again with the right dates.",
  "« Valable jusqu’au » est avant « Valable du », ou une date manque : cette vérification ne peut pas être enregistrée comme couverte. Enregistrez-la comme non couverte, puis vérifiez à nouveau avec les bonnes dates."),
 cover_not_valid_today:b("This cover is not valid today: it cannot be recorded as covered. Record it as not covered; check again on a day inside its validity.",
  "Cette prise en charge n’est pas valable aujourd’hui : elle ne peut pas être enregistrée comme couverte. Enregistrez-la comme non couverte ; vérifiez à nouveau un jour compris dans sa validité.")};
/** A cover check is saved only with its dates in order, and "Record covered" is offered only while the hospital's day lies inside them. */
const coverDates=(conn:Connector):Connector=>({...conn,
 create:conn.create&&(async(input,ctx)=>coverFault(input.f4,input.f5,null)?{ok:false,error:"invalid_dates",status:400}:conn.create!(input,ctx)),
 offers:(row,step)=>conn.offers?.(row,step)!==false&&!(step==="a0"&&registered(row)&&!!coverFault(row.v.f4,row.v.f5,facilityToday())),
 read:async()=>{
  const r=await conn.read!(),today=facilityToday();
  return r.phase!=="ready"?r:{...r,rows:r.rows.map(x=>{const fault=x.st==="NEW"&&registered(x)?coverFault(x.v.f4,x.v.f5,today):null;return fault?{...x,warning:{text:COVER_FAULT[fault]}}:x;})};
 }});
/** The payer's answer: approved or refused, and the limit it gives. */
const LIMIT:Field={k:"limit",l:b("Approved limit","Plafond accordé"),t:"number",r:false};
const ANSWER:Field[]=[{k:"outcome",l:b("Answer","Réponse"),t:"select",r:true,o:[{v:"APPROVED",l:b("Approved","Accordé")},{v:"REFUSED",l:b("Refused","Refusé")}]},LIMIT];
const limit=(input:Input)=>{const m=amountOf(input,"limit");return "error" in m?m:m.amountMinor===null?{}:{amountMinor:m.amountMinor,currency:m.currency};};
const answer=(input:Input)=>{
 const outcome=str(input.outcome),m=limit(input);
 // A refusal gives no limit: an amount beside it is a slip, and is not dropped in silence.
 return "error" in m?m:outcome==="REFUSED"&&"amountMinor" in m?{error:"limit_on_a_refusal"}:{outcome,...m};
};
const PAID:Field={k:"paid",l:b("Amount paid by the insurer","Montant payé par l’assureur"),t:"text",r:false};
/** The amount paid goes in front of the note as a plain figure ("25000"); one that cannot be read for certain is refused, never kept as typed. */
const paidText=(input:Input)=>str(input.paid).trim()?typedMajor(str(input.paid),currencyCodeNow()):"";
const paidNote=(step:string,input:Input)=>{const p=step==="a1"?paidText(input):"";return p?p+" · "+str(input.why).trim():null;};
const BANK_REF:Field={k:"bankRef",l:b("Bank reference of the payment","Référence bancaire du paiement"),t:"text",r:false};
/** Under "Paid in full": only when it is not the whole claim, for a patient who pays a part. */
const PAID_ALL:Field={k:"paid",l:b("Amount paid, when it is not the whole claim","Montant payé, s’il n’est pas celui de toute la demande"),t:"text",r:false};
/** The money the insurer paid goes to billing as a figure, with its bank reference; the service posts it on the patient's bill. */
const paidCheck=(step:string,input:Input):Record<string,unknown>|{error:string}=>{
 if(step!=="a0"&&step!=="a1")return {};
 if(step==="a1"&&paidText(input)===null)return {error:"invalid_amount"};
 const m=amountOf(input,"paid");if("error" in m)return m;
 const ref=str(input.bankRef).trim();
 return {...(m.amountMinor===null?{}:{amountMinor:m.amountMinor,currency:m.currency}),...(ref?{paymentRef:ref}:{})};
};
/** Why a charge that another claim holds was claimed again. */
const againFact=async(row:RegRow):Promise<[Bi,string][]>=>row.v.f9?[[b("Claimed again because","Demandé de nouveau parce que"),row.v.f9]]:[];
const moneyPlace=async(row:RegRow):Promise<[Bi,Bi][]>=>Number((row.raw as Row|undefined)?.settled_minor)>0?[[b("Insurer's money","Argent de l’assureur"),
 (x=>b("Posted to billing on the patient's bill: "+x,"Porté en facturation sur la facture du patient : "+x))(moneyText((row.raw as Row).settled_minor,(row.raw as Row).claim_currency??currencyCodeNow()))]]
 :row.st==="SENT"?[[b("Insurer's money","Argent de l’assureur"),b("Recorded with the answer: it is then posted to billing on the patient's bill.","Enregistré avec la réponse : il est alors porté en facturation sur la facture du patient.")]]
 :[[b("Insurer's money","Argent de l’assureur"),
 b("Not settled by this record. The billing office settles the insurer's share on the invoice.","Non réglé par ce dossier. Le bureau de facturation règle la part de l’assureur sur la facture.")]];
/** The insurers to choose from: those in use, then those saved and not in use yet, named as such and with what choosing one means. */
export const insurerChoices=(active:readonly string[],waiting:readonly string[]):NonNullable<Choices[string]["list"]>=>[
 ...active.map(n=>({v:n,l:b(n,n)})),
 ...waiting.map(n=>({v:n,l:b(n+" (not in use yet)",n+" (pas encore en service)"),
  warn:b("This insurer is saved and not in use yet: the record will not be joined to it. It is put in use under Payers and plans.","Cet assureur est enregistré mais pas encore en service : le dossier ne lui sera pas lié. Il se met en service dans Assureurs et régimes.")}))];
/** The insurer is chosen from the hospital's own list; the only one in use is already written. */
const payerChoices=(conn:Connector):Connector=>({...conn,read:async()=>{
 const r=await conn.read!();
 if(r.phase!=="ready")return r;
 const c=(r.ctx??{}) as Partial<Ctx>,active=c.active;
 const choices:Choices={f1:{list:active?insurerChoices(active,c.waiting??[]):null,
  other:b("This insurer is not in the hospital's list (Payers and plans): the record will not be joined to an insurer. Choose one from the list, or add it there first.","Cet assureur n’est pas dans la liste de l’hôpital (Assureurs et régimes) : le dossier ne sera pas lié à un assureur. Choisissez-en un dans la liste, ou ajoutez-le d’abord."),
  unread:b("The insurers could not be read. Write the name carefully.","Les assureurs n’ont pas pu être lus. Écrivez le nom avec soin.")}};
 return {...r,ctx:{...c,choices,start:active?.length===1?{f1:active[0]}:{}}};
}});
const coversOf=async(patient:string)=>{const r=await api<Row[]>("GET","coverages",{query:{limit:100,patientRef:patient}});return r.ok&&Array.isArray(r.data)?r.data:[];};
/** The patient's bill, for a claim. Only the person's own right to read bills gives it; without it the form is filled in by hand as before. */
async function patientBill(patient:string):Promise<Record<string,unknown>|null>{
 const get=async(path:string)=>{
  try{const res=await fetch("/api/billing-and-cashier/proxy/"+path,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});return res.ok?await res.json() as unknown:null;}catch{return null;}
 };
 const list=await get("accounts?limit=200"),bill=billOf(Array.isArray(list)?list as Record<string,unknown>[]:[],patient);
 return bill?await get("accounts/"+encodeURIComponent(str(bill.accountId))) as Record<string,unknown>|null:null;
}
const decimals=()=>{const c=currencyCodeNow()?.trim().toUpperCase()??"";return /^[A-Z]{3}$/.test(c)?{currency:c,digits:new Intl.NumberFormat("en",{style:"currency",currency:c}).resolvedOptions().maximumFractionDigits??0}:null;};
const eligibilityKnown=async(patient:string)=>eligibilityFields(coverOf(await coversOf(patient),facilityToday()));
/** Only a cover in force names the insurer to ask or to bill. */
const coverNow=(covers:Row[])=>{const now=inForce(covers,facilityToday());return now.length===1?coverOf(now,facilityToday()):null;};
const preauthKnown=async(patient:string):Promise<Record<string,string>>=>{const c=coverNow(await coversOf(patient));return c?.payer?{f1:c.payer}:{};};
const claimKnown=async(patient:string)=>{
 const [covers,auths,bill,made,sent,asked]=await Promise.all([coversOf(patient),api<Row[]>("GET","authorizations",{query:{limit:100}}),patientBill(patient),
  ...["claims","submissions","appeals"].map(s=>io.list(s).then(listOf,()=>null))]),m=decimals();
 // Without the three lists nobody knows what is claimed already: the bill is filled in as before and the person is told to look.
 const claimed=made&&sent&&asked?claimedOf(made,sent,asked,patient):null;
 const approvals=auths.ok&&Array.isArray(auths.data)?auths.data.filter(a=>upper(a.status)==="APPROVED"&&str(a.patient_ref).toLowerCase()===patient.toLowerCase()):[];
 const found=claimFields({cover:coverNow(covers),bill:m?bill:null,approvals,digits:m?.digits??0,currency:m?.currency??"",claimed:claimed??[]});
 return claimed||!found.f4?found:{...found,...UNREAD_CLAIMS};
};
const waitingRow=(c:Row,st:string,v:Record<string,string>,mark:Bi):RegRow=>({id:short(c.id),key:str(c.id),st,raw:c,at:str(c.updated_at)||null,log:[],patientRef:str(c.patient_ref)||undefined,v,mark});
const listOf=(r:{ok:boolean;data?:unknown})=>r.ok&&Array.isArray(r.data)?r.data as Row[]:null;
/** Claims approved for sending that no submission follows yet stand first: "Record a submission" starts with the claim, the version and today. */
const claimsToSend=(conn:Connector):Connector=>({...conn,read:async()=>{
 const [r,claims,sent]=await Promise.all([conn.read!(),io.list("claims"),io.list("submissions")]);
 const all=listOf(claims),done=listOf(sent);
 if(r.phase!=="ready"||!all||!done)return r;
 const rows=(notFollowed(all,"OK",done) as Row[]).map(c=>waitingRow(c,"OK",{f0:short(c.id),f1:"1",f2:"",f3:"",f4:""},b("To send","À envoyer")));
 return {...r,rows:[...rows,...r.rows],ctx:{...((r.ctx as object|undefined)??{}),fill:Object.fromEntries(rows.map(x=>[x.key,{f0:x.v.f0,f1:"1",f2:facilityToday()}]))}};
}});
/** Claims the insurer refused or paid in part, with no appeal yet: "New appeal" starts with the claim and what was not paid, when it is known. */
const claimsToAppeal=(conn:Connector):Connector=>({...conn,read:async()=>{
 const [r,claims,sent,asked]=await Promise.all([conn.read!(),io.list("claims"),io.list("submissions"),io.list("appeals")]);
 const all=listOf(claims),answers=listOf(sent),done=listOf(asked);
 if(r.phase!=="ready"||!all||!answers||!done)return r;
 const taken=new Set(done.map(x=>str(x.source_case))),m=decimals(),seen=new Set<string>(),fill:Record<string,Record<string,string>>={},rows:RegRow[]=[];
 for(const s of answers){
  const of=str(s.source_case);
  if(!of||seen.has(of))continue;
  seen.add(of);   // newest first: the last answer of a claim is the one that counts
  if(upper(s.status)!=="ALERT"||taken.has(of))continue;
  const claim=all.find(c=>str(c.id)===of),part=m?amountOf({paid:paidAnswer(s.answer_note).paid},"paid"):null;
  // The amount paid is asked with the answer and kept on that step; a submission recorded with its amount keeps it on the record.
  const known=s.amount_minor==null&&part&&"amountMinor" in part&&part.amountMinor!==null?{...s,amount_minor:part.amountMinor,currency:part.currency}:s;
  const left=m?unpaidPart(claim,known,m.digits):"";
  rows.push({...waitingRow({...s,id:of,screen:"claims"} as Row,"ALERT",{f0:short(of),f1:"",f2:"",f3:left},b("Not appealed yet","Pas encore de recours")),patientRef:str(claim?.patient_ref??s.patient_ref)||undefined});
  fill[of]={f0:short(of),...(left?{f3:left}:{})};
 }
 return {...r,rows:[...rows,...r.rows],ctx:{...((r.ctx as object|undefined)??{}),fill}};
}});
/** The claim an answer or an appeal is about is chosen from the claims approved for sending; its number joins the two. */
const claimChoices=(conn:Connector):Connector=>({...conn,read:async()=>{
 const [r,claims]=await Promise.all([conn.read!(),io.list("claims")]);
 if(r.phase!=="ready")return r;
 const list=claims.ok&&Array.isArray(claims.data)?(claims.data as Row[]).filter(c=>c.status==="OK").map(c=>{
  const f=(c.fields??{}) as Record<string,unknown>,l=[str(f.f0),str(f.f1),money(c.amount_minor,c.currency)].filter(Boolean).join(" · ");
  return {v:short(c.id),l:b(l,l)};}):null;
 const choices:Choices={f0:{list,other:b("This number is not among the claims approved for sending: the record will not be joined to a claim.","Ce numéro n’est pas parmi les demandes approuvées pour l’envoi : le dossier ne sera pas lié à une demande."),
  unread:b("The claims could not be read. Type the number carefully.","Les demandes n’ont pas pu être lues. Saisissez le numéro avec soin.")}};
 return {...r,ctx:{...((r.ctx as object|undefined)??{}),choices}};
}});
/** The limit that came with the insurer's answer is kept beside the record, not in the field typed at the start: the list and the record show it. */
const withLimit=(conn:Connector):Connector=>({...conn,read:async()=>{
 const r=await conn.read!(),m=decimals();
 if(r.phase!=="ready"||!m)return r;
 return {...r,rows:r.rows.map(x=>{const raw=(x.raw??{}) as Row;
  return registered(x)&&!x.v.f2&&raw.amount_minor!=null&&str(raw.currency).trim()===m.currency?{...x,v:{...x.v,f2:major(raw.amount_minor,m.digits)}}:x;})};
}});
/** What the insurer answered and paid stands in the record's own fields, not only in its history. */
export const withAnswer=(conn:Connector):Connector=>({...conn,read:async()=>{
 const r=await conn.read!();
 return r.phase!=="ready"?r:{...r,rows:r.rows.map(x=>{
  const raw=(x.raw??{}) as Row,a=paidAnswer(raw.answer_note);
  return raw.screen!=="submissions"||!str(raw.answer_note)?x:{...x,v:{...x.v,f3:x.v.f3||a.why,f4:x.v.f4||a.paid}};})};
}});
/** Who records what the insurer answered; the officer who asked is not that person (15-I01). */
const FINANCE=b("Waiting for the finance manager","En attente du responsable financier");
const OFFICER=b("Waiting for the insurance officer","En attente du chargé d’assurance");
/** Who records the insurer's answer is a hospital setting (insurer_answer_recorder). The service decides; the page only offers the step to that job. */
const ANSWER_WHO:Record<string,Bi>={FINANCE_MANAGER:FINANCE,INSURANCE_OFFICER:OFFICER,
 EITHER:b("Waiting for the finance manager or the insurance officer","En attente du responsable financier ou du chargé d’assurance")};
const askAnswer=async()=>{
 const r=await api<{mayRecordAnswer?:unknown;settings?:{key:string;value:unknown}[]}>("GET","register-settings");
 if(!r.ok||typeof r.data?.mayRecordAnswer!=="boolean")return null;
 return {may:r.data.mayRecordAnswer,who:ANSWER_WHO[str(r.data.settings?.find(s=>s.key==="insurer_answer_recorder")?.value)]??FINANCE};
};
/** "Another person must do this" stands on a step only while the hospital asks for it: `key` holds `alone` when one person may do both. Not read: it stands. */
const onePersonWhen=(key:string,alone:boolean)=>(conn:Connector):Connector=>({...conn,read:async()=>{
 const [r,s]=await Promise.all([conn.read!(),api<{settings?:{key:string;value:unknown}[]}>("GET","register-settings").catch(()=>null)]);
 const one=!!s?.ok&&s.data?.settings?.find(x=>x.key===key)?.value===alone;
 return one&&r.phase==="ready"?{...r,rows:r.rows.map(x=>({...x,onePerson:true}))}:r;
}});
const claimChecker=onePersonWhen("claim_second_person_required",false);
/** The write-off of an appeal follows the general rule of the registers. */
const appealChecker=onePersonWhen("register_single_person_allowed",true);
/** Every claim, whatever became of it: the register of claims shows only those still to be sent. */
const everyClaim=withCases({read:()=>load("claims",(r,c)=>{
 const s=upper(r.status);
 return base_(r,paidShort(r)?"ALERT":s==="ADJUDICATED"?"DONE":claimState(s),{f1:payerName(c,r.payer_id),f2:first(r,["encounter_ref","visit_ref"]),f5:money(r.total_minor,r.currency)},r.submitted_at);
})},"claims",io);
/** The page of an insurer: the covers, the requests and the claims that name it. */
const insurerFile=async(row:RegRow)=>{
 const read=async(id:"eligibility"|"preauth"|"claims"):Promise<Read>=>{const r=await (id==="claims"?everyClaim:INSURANCE[id]).read!().catch(()=>({phase:"unavailable"} as const));
  return r.phase!=="ready"?r:{...r,rows:r.rows.map(x=>{const c=(x.raw??{}) as Row,minor=c.amount_minor;return minor==null?x:{...x,v:{...x.v,amount:moneyText(minor,c.currency)}};})};};
 const [eligibility_,preauth_,claims_]=await Promise.all([read("eligibility"),read("preauth"),read("claims")]);
 return {related:ofInsurer(row.v.f0,row.key,{eligibility:eligibility_,preauth:preauth_,claims:claims_},stateWords,answerWords,facilityDayText)};
};
export const INSURANCE:Connectors={payers:{...payers,detail:insurerFile,may:{create:"insurerAdd",act:{a0:"insurerActivate",a1:"insurerActivate"}}},
 eligibility:{may:{create:"coverCheck",act:{a0:"coverCheck",a1:"coverCheck"}},...withPatient(payerChoices(coverDates(eligibilityWithCover)),"f0"),follow:eligibilityKnown},
 preauth:{waits:{may:"insurerAnswer",steps:["a1","a2"],who:FINANCE,ask:askAnswer},may:{create:"insurerRequest",act:{a0:"insurerRequest"}},...withPatient({...payerChoices(withFollowers(withCases(preauth,"preauth",io,{amountField:"f4",patient:pf,more:(step,input)=>step==="a1"?limit(input):{}}),["tracking"],io)),actFields:(row,step)=>step==="a1"&&registered(row)?[LIMIT]:[]},"f0"),plain:["a0"],follow:preauthKnown,start:()=>({f5:facilityToday()}),money:["f4","limit"]},
 // Chasing the payer records no answer: the officer who asked does it. Only the answer (a1) waits for the job the hospital chose.
 tracking:{waits:{may:"insurerAnswer",steps:["a1"],create:true,who:FINANCE,ask:askAnswer},may:{act:{a0:"insurerRequest"}},...withLimit(withCases(tracking,"tracking",io,{amountField:"f2",more:(step,input)=>step==="a1"?answer(input):{}})),actFields:(row,step)=>step==="a1"&&registered(row)?ANSWER:[],money:["f2","limit"]},
 // The finance manager reads the claims and the appeals; writing, checking and sending them is the insurance officer's work.
 claims:{waits:{may:"claimSend",steps:["a0","a1","a2"],create:true,who:OFFICER},...withPatient(payerChoices(claimChecker(withFollowers(withCases(claims,"claims",io,{amountField:"f5",patient:pf,facts:againFact}),["submissions","appeals"],io))),"f0"),plain:["a0"],later:["f6"],follow:claimKnown,money:["f5"]},
 submissions:{waits:{may:"claimAnswer",steps:["a0","a1","a2"],create:true,who:OFFICER},...claimsToSend(claimChoices(withAnswer(withCases(submissions,"submissions",io,{amountField:"f4",facts:moneyPlace,note:paidNote,more:paidCheck})))),later:["f3","f4"],start:()=>({f1:"1",f2:facilityToday()}),actFields:(row,step)=>!registered(row)?[]:step==="a1"?[PAID,BANK_REF]:step==="a0"?[PAID_ALL,BANK_REF]:[],money:["f4","paid"]},
 appeals:{waits:{may:"claimSend",steps:["a0","a1","a2"],create:true,who:OFFICER},...claimsToAppeal(claimChoices(appealChecker(withCases(appeals,"appeals",io,{amountField:"f3"})))),plain:["a0"],money:["f3"]}};
