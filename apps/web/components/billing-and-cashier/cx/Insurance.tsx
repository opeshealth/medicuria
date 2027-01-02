"use client";
/**
 * Cover & permission, Claims and Insurers & rules, as drawn (PAGES["Cover & permission"], ["Claims"], ["Insurers & rules"], their EXTRA
 * blocks and INSIGHT charts of 1-cashier-billing-finance.html), on the insurance service (M20) through its proxy. M20 is a gated module:
 * when it is not switched on the service refuses and the page says so; nothing here switches it on. A step recorded by one person is
 * confirmed by another (the service refuses the same person). Evidence files are fingerprinted (SHA-256) in the browser; the hospital
 * keeps the document itself.
 */
import {useCallback,useEffect,useState} from "react";
import {Archive,Checks as CheckCheck,Coins,Copy,Eraser,FileText,Gavel,Mail,Pause,Pencil,Plus,RefreshCw,Send,ShieldAlert,ShieldCheck,ShieldPlus,X,Building2} from "./icons";
import {call} from "../../../lib/billing-and-cashier/client";
import {bff} from "../../../lib/clinical-bff";
import {stateLabel} from "../../../lib/clinical/server-message";
import {api} from "../../../lib/insurance/client";
import {everyClaim} from "../../../lib/insurance/every-claim";
import {preparedClaims} from "../../../lib/insurance/prepared-claims";
import {digestEvidence} from "../../../lib/insurance/evidence";
import {payerRuleBody,insuranceRefusal,insuranceCodeLabel,claimWord,overAgreementText} from "../../../lib/insurance/settings";
import {toMinor,decimalsFor} from "../../../lib/billing-and-cashier/amount";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {useBilling} from "../ui";
import {Actions,Amount,Badge,Btn,Card,Chart,Donut,Grid2,HBars,Head,KV,Kpis,List,Note,Page,Tabs,Who,useToast} from "./Kit";
import type {Act,Col,Field} from "./Kit";
import {numv,str,useFmt,useGet} from "./data";
import type {Row as R} from "./data";
import {facilityInstant} from "../../../lib/facility-profile";
import {useMayRead,useMayReadAny} from "../../../lib/app-shell/viewer-access";
import {usePatientFind} from "./patient-find";
import {useW} from "./words";
import {confirmEnding} from "../../ui/confirm-ending";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** End of the chosen day on the hospital's clock, as the instant the service stores; Cameroon time until the hospital profile is read. */
const endOfDay=(d:string)=>d?facilityInstant(d,"23:59")??new Date(d+"T23:59:59+01:00").toISOString():"";
const short=(id:unknown)=>str(id).slice(0,8).toUpperCase();
const NO_COVER="No patient has an active cover yet. Register it first under Cover & permission.";
const NOT_KEPT="Not kept yet: the insurance service has no field for it.";

/** A GET on the insurance proxy with a reload; a refusal (the module switched off included) is kept for the drawn "not answering" note. */
export function useIns(route:string|null,query?:Record<string,string|number>,deps:unknown[]=[]){
 const [s,setS]=useState<{rows:R[];data?:R;failure?:string;loading:boolean}>({rows:[],loading:!!route});const q=JSON.stringify(query??{});
 useEffect(()=>{if(!route){setS({rows:[],loading:false});return;}let live=true;setS(o=>({...o,loading:true}));
  void api<R[]|R>("GET",route,{query:JSON.parse(q)}).then(r=>{if(!live)return;if(!r.ok){setS({rows:[],loading:false,failure:r.error});return;}
   setS({rows:Array.isArray(r.data)?r.data:[],data:Array.isArray(r.data)?undefined:r.data,loading:false});});
  return()=>{live=false;};},[route,q,...deps]); // eslint-disable-line react-hooks/exhaustive-deps
 return s;
}
/** The states a claim can have, as the list's chips name them. */
const CLAIM_STATES=["DRAFT","VALIDATED","SUBMITTED","ADJUDICATED","APPEALED","SETTLED","CANCELLED"];
/**
 * Every claim of the insurance service, read in parts of 100 until the list ends (lib/insurance/every-claim.ts). `cut`: the list was not read to its
 * end (an older service that gives only its newest 100, or more claims than a page reads); `partial`: a later part did not answer. Reads only.
 */
function useClaims(tick:number){
 const [s,setS]=useState<{rows:R[];failure?:string;loading:boolean;cut:boolean;partial:boolean}>({rows:[],loading:true,cut:false,partial:false});
 useEffect(()=>{let live=true;setS(o=>({...o,loading:true}));
  void everyClaim(part=>api<R[]>("GET","claims",{query:part})).then(r=>{if(!live)return;
   setS(r.ok?{rows:r.rows,loading:false,cut:r.cut,partial:r.partial}:{rows:[],loading:false,failure:r.error,cut:false,partial:false});});
  return()=>{live=false;};},[tick]);
 return s;
}
/** Who does a step of these pages, when the job of this person does not: the button is closed and the reason is written, instead of a refusal after a full form. */
const OFFICER="The insurance officer does this step.",ANSWERS="Your job does not record the insurer's answers. The hospital chooses who does it: the insurance officer or the finance manager.",
 CONFIRMS="Waiting for the head of the insurance office, who confirms the insurer's answer.",IN_USE="The finance manager puts an insurer in use, out of use or refuses it.";
/** The buttons, with the reason of a closed one written above them for everybody, not only for a screen reader. `said` is already written on the page. */
function Steps({items,said,...rest}:Parameters<typeof Actions>[0]&{said?:string}){
 const why=[...new Set(items.flatMap(a=>a&&a.disabled&&a.disabled!==said?[a.disabled]:[]))];
 return <>{why.map(x=><Note key={x}>{x}</Note>)}<Actions items={items} {...rest}/></>;
}
function usePost(){
 const {lang}=useBilling();
 return useCallback(async(route:string,body:object)=>{const r=await api<R>("POST",route,{body});return r.ok?{ok:true as const,data:r.data}:{ok:false as const,msg:insuranceRefusal(r.error,lang)};},[lang]);
}
/** The hospital's settings of these pages, among the M19 module settings: no answer, or no such setting, means the drawn default.
 *  insurance_code_systems keeps names the rules can store (its English label, e.g. "ICD-10"), because a setting code cannot hold a dash. */
function useInsuranceSettings(){
 const cfg=useGet<{settings?:{key?:string;value?:unknown}[]}>("settings");
 const value=(key:string)=>(cfg.data?.settings??[]).find(x=>x.key===key)?.value;
 const note=value("insurance_not_connected_note"),systems=value("insurance_code_systems");
 return {notConnected:!cfg.loading&&(note===undefined||numv(note)===1),
  systems:Array.isArray(systems)&&systems.length?systems.map(x=>str((x as R).en)).filter(Boolean):["ICD-10","Tariff","None"]};
}
/** The drawn note of the three insurance pages. Its first sentence ("a restricted module: off until...") is left out: the owner switched the module on. */
function NotConnected(){
 const w=useW();const {notConnected}=useInsuranceSettings();
 return notConnected?<Note tone="warn" icon={<ShieldAlert aria-hidden="true"/>}>{w("The system is not connected to insurers, so claims and permissions are sent outside it and recorded here.")}</Note>:null;
}
/** The one patient search of these pages, with the record chosen in the form's answers. */
function usePatientChoice(){
 const {search,fields,note,pick}=usePatientFind();
 /** The chosen patient's record id, or "" when none is chosen. A full record number typed in the box is taken as it is. */
 const chosen=(o:Record<string,string>)=>UUID.test(o.p.trim())?o.p.trim():UUID.test(str(o[pick]))?str(o[pick]):"";
 return {search,fields,note,chosen};
}
/** The visits of one patient for a form: from the visit list, or else from the billing accounts. When neither shows one to this person, the visit
 *  number is typed as before. The field is named after the patient, so a visit chosen for another patient is never sent. */
function useVisits(patient:string){
 const w=useW();const f=useFmt();const {lang}=useBilling();
 const [found,setFound]=useState<{patient:string;rows:{id:string;at:string;stage:string}[]}>({patient:"",rows:[]});
 useEffect(()=>{if(!patient)return;let live=true;void (async()=>{
   const of=(x:R,ref:string)=>str(x[ref]).toLowerCase()===patient.toLowerCase();
   const v=await bff<{items?:R[]}>("beds","GET","encounter-worklist-patient/"+patient);
   let rows=(v.ok?v.data?.items??[]:[]).filter(x=>of(x,"patientId")&&UUID.test(str(x.encounterId))).map(x=>({id:str(x.encounterId),at:str(x.startedAt)||str(x.updatedAt),stage:str(x.stage)}));
   if(!rows.length){const a=await call<R[]>("GET","accounts",{query:{limit:100}});
    const mine=(a.ok&&Array.isArray(a.data)?a.data:[]).filter(x=>of(x,"patientRef")&&UUID.test(str(x.encounterRef)));
    rows=[...new Map(mine.map(x=>[str(x.encounterRef),{id:str(x.encounterRef),at:str(x.createdAt),stage:""}])).values()];}
   if(live)setFound({patient,rows});})();
  return()=>{live=false;};},[patient]);
 const key="visit"+patient.slice(0,8),ready=!!patient&&found.patient===patient,rows=ready?found.rows:[];
 const field:Field=ready&&!rows.length?{k:key,label:w("Visit"),type:"text"}
  :{k:key,label:w("Visit"),type:"select",options:rows.map(x=>({v:x.id,l:[f.day(x.at),x.stage?stateLabel(x.stage,lang):"",short(x.id)].filter(Boolean).join(" · ")})),def:rows.length===1?rows[0].id:undefined};
 return {field,chosen:(o:Record<string,string>)=>str(o[key]).trim()};
}
/** The cover list holds the newest hundred. Past that, a patient search in the same form also finds an older cover. */
function useOlderCovers(newest:R[],tick:number){
 const w=useW();const find=usePatientFind();const [chosen,setChosen]=useState("");
 const on=newest.length>=100,who=on?chosen||(find.options.length===1?find.options[0].v:""):"";
 const more=useIns(who?"coverages":null,{limit:100,patientRef:who},[tick]);
 return {rows:[...newest,...more.rows.filter(m=>!newest.some(c=>c.id===m.id))],
  fields:on?find.fields.map(x=>({...x,k:"old-"+x.k,label:x.k==="p"?w("Find an older cover: patient name or number"):x.label,optional:true,...(x.pick?{pick:{...x.pick,k:"old-"+x.pick.k}}:{})})):[],
  note:on?find.note:null,
  onChange:(k:string,v:string)=>{if(k==="old-p"){setChosen("");find.search(v);}else if(k.startsWith("old-"))setChosen(v);}};
}
/** A file field that fingerprints the chosen file; the fingerprint is what the service keeps. */
function fileField(k:string,label:string,set:(sha:string)=>void,optional?:boolean):Field{
 return {k,label,type:"file",optional,onFile:f=>{set("");void digestEvidence(f).then(r=>set(r.ok?r.sha256:""));}};
}
function Gate({failure}:{failure?:string}){const w=useW();const {lang}=useBilling();if(!failure)return null;
 return <Note tone="urg">{failure==="insurance_unavailable"||failure==="request_failed"?w("The insurance service is not answering"):insuranceRefusal(failure,lang)}</Note>;}
const lbl=(s:unknown,lang:"en"|"fr")=>insuranceCodeLabel(s,lang);
const tally=(rows:R[],key:(r:R)=>string,val:(r:R)=>number=()=>1)=>Object.entries(rows.reduce<Record<string,number>>((m,r)=>{const k=key(r);m[k]=(m[k]??0)+val(r);return m;},{})).sort((a,b)=>b[1]-a[1]);

/* ------------------------------------------------------------------ Cover & permission */
export function CoverPermission(){
 const w=useW();const f=useFmt();const {lang,digits}=useBilling();const toast=useToast();const post=usePost();
 const [tab,setTab]=useState<"Patient cover"|"Prior permission">("Patient cover");const [tick,setTick]=useState(0);const [open,setOpen]=useState<string|null>(null);const [sel,setSel]=useState<string|null>(null);
 const [sha,setSha]=useState("");const [pick,setPick]=useState("");
 const payers=useIns("payers",{limit:100},[tick]);const covers=useIns("coverages",{limit:100},[tick]);const auths=useIns(tab==="Prior permission"?"authorizations":null,{limit:100},[tick]);
 const payerName=(id:unknown)=>str(payers.rows.find(p=>p.id===id)?.name)||"—";
 /** The drawn "Pays": the insurer's part, 100 minus the patient's share kept on the payer (V137). */
 const payerPays=(id:unknown)=>{const s=payers.rows.find(p=>p.id===id)?.patient_share_percent;return s==null||str(s)===""?"—":String(Math.round((100-Number(s))*100)/100)+"%";};
 const card=(cv:R)=>str(cv.card_ref)||str(cv.member_ref);
 const may=useMayReadAny(),no=(ok:boolean,why=OFFICER)=>ok?undefined:w(why);
 // Who records the insurer's answer is a setting of the hospital: the insurance service says whether it is this person. Not known counts as yes.
 const recorder=useIns("register-settings");const mayAnswer=recorder.data?.mayRecordAnswer!==false;
 const names=usePatientNames([...covers.rows,...auths.rows].map(r=>str(r.patient_ref)).filter(Boolean));
 const done=(m:string)=>{setTick(x=>x+1);setSha("");toast.show(m);};
 const active=payers.rows.filter(p=>p.status==="ACTIVE");
 const coverLabel=(cv:R)=>names(cv.patient_ref)+" · "+payerName(cv.payer_id)+" · "+str(cv.member_ref);
 const older=useOlderCovers(covers.rows,tick);const pickedCover=older.rows.find(cv=>cv.id===pick);
 const checks=useIns(pickedCover?"eligibility/"+str(pickedCover.id):null,{limit:50},[tick]);
 const rules=useIns(pickedCover?"rules/"+str(pickedCover.payer_id):null,undefined,[tick]);
 const selCover=tab==="Patient cover"?covers.rows.find(cv=>str(cv.id)===sel):undefined;
 const history=useIns(selCover?"eligibility/"+str(selCover.id):null,{limit:50},[tick]);
 // The drawn history is of every cover; a service without that list still gives the history of the chosen cover.
 const checksAll=useIns(tab==="Patient cover"?"eligibility":null,{limit:100},[tick]);
 const everyCover=!checksAll.failure;const answers=everyCover?checksAll.rows:history.rows;
 const coverOf=(e:R)=>covers.rows.find(cv=>cv.id===e.coverage_id)??selCover;
 const eligibilityOf=(cv:R)=>{const e=checksAll.rows.find(x=>x.coverage_id===cv.id);if(e)return <Badge s={lbl(e.decision,lang)} code={e.decision}/>;
  return everyCover&&!checksAll.loading&&checksAll.rows.length<100?<Badge s="Not checked"/>:"—";};
 const authDetail=useIns(tab==="Prior permission"&&sel?"authorization/"+sel:null,undefined,[tick]);
 const find=usePatientChoice();const visits=useVisits(str(pickedCover?.patient_ref));
 const reg:Act={id:"reg",disabled:no(may("coverAdd")),label:w("Register cover"),icon:<ShieldPlus aria-hidden="true"/>,kind:"p",
  form:{title:w("Register cover"),ok:w("Register"),onChange:(k,v)=>{if(k==="p")find.search(v);},live:()=>find.note,fields:[...find.fields,{k:"i",label:w("Insurer"),type:"select",options:active.map(p=>({v:str(p.id),l:str(p.name)})),none:payers.loading||payers.failure?undefined:w("No insurer is in use yet. Under Insurers & rules, the insurance officer adds it and the finance manager puts it in use.")},
   {k:"c",label:w("Card number"),type:"text",optional:true},{k:"to",label:w("Valid to"),type:"date",optional:true},{k:"pol",label:w("Policy number"),type:"text"},{k:"mem",label:w("Member number"),type:"text"},
   {k:"hold",label:w("Policy holder"),type:"text",optional:true},{k:"from",label:w("Cover from"),type:"date"}],
   run:async o=>{const patientRef=find.chosen(o);if(!patientRef)return w("Choose the patient from the list");if(o.to&&o.to<o.from)return w("That cover has ended");
    const r=await post("coverage-create",{patientRef,payerId:o.i,policyRef:o.pol.trim(),memberRef:o.mem.trim(),holderRef:o.hold.trim()||null,coverageFrom:o.from,coverageTo:o.to||null,cardRef:o.c.trim()||null});
    if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
 const units=(cur:string)=>decimalsFor(digits,cur);
 const pa:Act={id:"pa",disabled:no(may("insurerRequest")),label:w("New request"),icon:<Plus aria-hidden="true"/>,kind:"p",
  form:{title:w("Ask for permission"),ok:w("Save draft"),onChange:(k,v)=>{older.onChange(k,v);if(k==="p")setPick(v);if(k==="f")setSha("");},live:()=>older.note,
   fields:[...older.fields,{k:"p",label:w("Patient"),type:"select",options:older.rows.filter(cv=>cv.status==="ACTIVE").map(cv=>({v:str(cv.id),l:coverLabel(cv)})),none:covers.loading||covers.failure?undefined:w(NO_COVER)},
    {k:"i",label:w("Insurer"),type:"text",optional:true,disabled:w("Taken from the patient's cover.")},
    {k:"s",label:w("Service"),type:"select",options:rules.rows.filter(r=>r.rule_kind==="CODE"&&!r.retired_at).map(r=>({v:str(r.code_system)+"|"+str(r.code),l:str(r.description)||str(r.code)})),none:pickedCover&&!rules.loading&&!rules.failure?w("This insurer has no service codes yet. The insurance officer adds them under Insurers & rules, Add rule."):undefined},
    visits.field,{k:"q",label:w("Quantity"),type:"text",def:"1"},{k:"cost",label:w("Expected cost"),type:"money"},{k:"from",label:w("From"),type:"date"},{k:"to",label:w("To"),type:"date"},
    {k:"cs",label:w("Clinical support reference"),type:"text"},fileField("f",w("Clinical support file"),setSha),{k:"due",label:w("Answer expected by"),type:"date",optional:true}],
   run:async o=>{const cv=older.rows.find(x=>x.id===o.p);if(!cv)return w("Fill in:")+" "+w("Patient");
    const el=checks.rows.find(e=>e.decision==="ELIGIBLE"&&new Date(str(e.valid_until)).getTime()>Date.now());if(!el)return insuranceRefusal("eligibility_not_confirmed",lang);
    const visit=visits.chosen(o);if(!UUID.test(visit))return w("Enter the visit number (from the patient's record).");if(!/^\d{1,6}$/.test(o.q)||Number(o.q)<1)return w("Fill in:")+" "+w("Quantity");
    const m=toMinor(o.cost,units(str(cv.currency))??0);if(!m.ok||m.minor<0)return w("Fill in:")+" "+w("Expected cost");if(!sha)return w("Fill in:")+" "+w("Clinical support file");if(o.to<o.from)return insuranceRefusal("invalid_dates",lang);
    const [sys,code]=o.s.split("|");
    const r=await post("auth-create",{eligibilityId:el.id,encounterRef:visit,requestedFrom:o.from,requestedTo:o.to,services:[{codeSystem:sys,serviceCode:code,quantity:Number(o.q),estimatedMinor:m.minor}],
     clinicalSupportRef:o.cs.trim(),clinicalSupportSha256:sha,responseDueAt:o.due?endOfDay(o.due):null});if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
 const coverPanel=(cv:R)=>{
  const elig:Act={id:"elig",disabled:no(may("coverCheck")),label:w("Record eligibility"),icon:<ShieldCheck aria-hidden="true"/>,kind:"p",
   form:{title:w("Record the eligibility answer"),ok:w("Save"),onChange:k=>{if(k==="ev")setSha("");},fields:[{k:"a",label:w("Answer"),type:"select",options:["ELIGIBLE","NOT_ELIGIBLE","INCONCLUSIVE"].map(x=>({v:x,l:lbl(x,lang)}))},
    {k:"ref",label:w("Who said so, or reference"),type:"text"},fileField("ev",w("Evidence file"),setSha),{k:"a1",label:w("Confirmed from"),type:"date",optional:true},{k:"a2",label:w("Valid until"),type:"date"},{k:"ex",label:w("Exclusions"),type:"area",optional:true}],
    run:async o=>{if(!sha)return w("Fill in:")+" "+w("Evidence file");if(o.a==="ELIGIBLE"&&!o.a1)return w("Fill in:")+" "+w("Confirmed from");
     const r=await post("eligibility-record",{coverageId:cv.id,sourceResponseRef:o.ref.trim(),sourceResponseSha256:sha,decision:o.a,confirmedFrom:o.a1||null,confirmedTo:null,exclusions:o.ex.trim()||null,validUntil:endOfDay(o.a2)});
     if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
  const end:Act={id:"end",disabled:no(may("coverAdd")),label:w("End cover"),icon:<X aria-hidden="true"/>,form:{title:w("End this cover"),ok:w("End cover"),fields:[{k:"why",label:w("Why"),type:"area",optional:true},{k:"last",label:w("Last covered day"),type:"date"}],
   run:async o=>{const r=await post("coverage-end/"+str(cv.id),{expectedVersion:numv(cv.version),endDate:o.last,reason:o.why.trim()||null});if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
  const ended=cv.status==="ENDED";
  return <><Who n={names(cv.patient_ref)}/><KV rows={[[w("Insurer"),payerName(cv.payer_id)],[w("Card"),card(cv)],[w("Pays"),payerPays(cv.payer_id)],[w("Valid to"),str(cv.coverage_to)||"—"],[w("State"),<Badge key="s" s={lbl(cv.status,lang)} code={cv.status}/>],
   [w("Eligibility"),<Badge key="e" s={history.rows[0]?lbl(history.rows[0].decision,lang):w("Not checked")} code={history.rows[0]?history.rows[0].decision:"NOT_CHECKED"}/>]]}/>
   <Steps items={[!ended&&elig,!ended&&end]} open={open} setOpen={setOpen} onDone={done}/></>;};
 const authPanel=(a:R)=>{const v={expectedVersion:numv(a.version)};const s=str(a.status);
  const sub:Act={id:"psub",disabled:no(may("insurerRequest")),label:w("Mark submitted"),icon:<Send aria-hidden="true"/>,kind:"p",form:{title:w("Record that it was sent"),ok:w("Mark submitted"),icon:<Send aria-hidden="true"/>,
   fields:[{k:"r",label:w("Reference or courier slip"),type:"text",optional:true,disabled:w(NOT_KEPT)}],run:async()=>{const r=await post("auth-submit/"+str(a.id),v);if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
  const dec:Act={id:"pdec",disabled:no(mayAnswer,ANSWERS),label:w("Record decision"),icon:<Gavel aria-hidden="true"/>,kind:"p",form:{title:w("Record the insurer's decision"),ok:w("Save"),info:w("Confirmed by someone other than the person who prepared it."),onChange:k=>{if(k==="f")setSha("");},
   fields:[{k:"d",label:w("Decision"),type:"select",options:["APPROVED","DENIED"].map(x=>({v:x,l:lbl(x,lang)}))},{k:"r",label:w("Permission number or letter reference"),type:"text"},{k:"amt",label:w("Approved amount"),type:"money",optional:true},
    {k:"units",label:w("Units allowed"),type:"text",def:"1",optional:true},{k:"until",label:w("Valid until"),type:"date",optional:true},{k:"reason",label:w("Denial reason code, if denied"),type:"text",optional:true},fileField("f",w("Evidence file"),setSha)],
   run:async o=>{if(!sha)return w("Fill in:")+" "+w("Evidence file");const ok=o.d==="APPROVED";const m=toMinor(o.amt||"0",units(str(a.currency))??0);
    if(ok&&(!o.amt||!m.ok||!o.until))return w("Fill in:")+" "+w(!o.until?"Valid until":"Approved amount");if(!ok&&!/^[A-Za-z0-9_.-]{1,64}$/.test(o.reason.trim()))return w("Fill in:")+" "+w("Denial reason code, if denied");
    const r=await post("auth-decision/"+str(a.id),{...v,outcome:o.d,decisionRef:o.r.trim(),decisionSha256:sha,...(ok?{approvedMinor:m.ok?m.minor:0,limitUnits:o.units?Number(o.units):null,validUntil:endOfDay(o.until)}:{denialReasonCode:o.reason.trim()})});
    if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
  const exp:Act={id:"pexp",disabled:no(s==="APPROVED"?mayAnswer||may("insurerAnswer")||may("insuranceCancel"):may("insuranceCancel")),label:w(s==="APPROVED"?"Mark expired":"Cancel request"),icon:<X aria-hidden="true"/>,form:{title:w("Expire or cancel"),ok:w("Save"),
   fields:[{k:"k",label:w("What"),type:"select",options:[...(s==="APPROVED"?[{v:"expire",l:w("Expired")}]:[]),{v:"cancel",l:w("Cancelled")}]},{k:"why",label:w("Why"),type:"area",optional:true,disabled:w(NOT_KEPT)}],
   run:async o=>{const r=await post("auth-close/"+str(a.id)+"/"+o.k,v);if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
  // The list does not carry the services asked for; the request's own record does.
  const asked=((str(authDetail.data?.id)===str(a.id)?authDetail.data?.services:a.services) as R[]|undefined)??[];
  return <><Who n={names(a.patient_ref)} sub={short(a.id)}/><KV rows={[[w("Insurer"),payerName(a.payer_id)],[w("Service"),str(asked[0]?.service_code)||"—"],
   [w("Expected cost"),f.money(a.estimate_minor,a.currency)],[w("State"),<Badge key="s" s={lbl(s,lang)} code={s}/>],[w("Reference"),str(a.decision_ref)||"—"]]}/>
   <Steps items={[s==="DRAFT"&&sub,s==="SUBMITTED"&&dec,["DRAFT","APPROVED"].includes(s)&&exp]} open={open} setOpen={setOpen} onDone={done}/></>;};
 const coverCols:Col<R>[]=[{t:w("Patient"),f:cv=><Who n={names(cv.patient_ref)}/>,sort:cv=>names(cv.patient_ref)},{t:w("Insurer"),f:cv=>payerName(cv.payer_id),sort:cv=>payerName(cv.payer_id)},{t:w("Card"),f:cv=><code>{card(cv)}</code>},
  {t:w("Pays"),num:true,f:cv=>payerPays(cv.payer_id)},{t:w("Valid to"),f:cv=>str(cv.coverage_to)||"—",sort:cv=>str(cv.coverage_to)},{t:w("Eligibility"),f:eligibilityOf},{t:w("State"),f:cv=><Badge s={lbl(cv.status,lang)} code={cv.status}/>}];
 const authCols:Col<R>[]=[{t:w("Request"),f:a=><b>{short(a.id)}</b>},{t:w("Patient"),f:a=><Who n={names(a.patient_ref)}/>},{t:w("Insurer"),f:a=>payerName(a.payer_id)},
  {t:w("Service"),f:a=>str((a.services as R[]|undefined)?.[0]?.service_code)||"—"},{t:w("Cost"),num:true,f:a=>f.money(a.estimate_minor,a.currency)},{t:w("State"),f:a=><Badge s={lbl(a.status,lang)} code={a.status}/>}];
 const cur=str(auths.rows[0]?.currency);
 return <Page>
  <Head icon={<ShieldCheck aria-hidden="true"/>} title={w("Cover & permission")} sub={tab==="Patient cover"?w("Who is covered, and by whom"):w("Permission the insurer must give before some services")}>
   <Actions items={[tab==="Patient cover"?reg:pa]} open={open} setOpen={setOpen} onDone={done}/></Head>
  <Gate failure={payers.failure??covers.failure}/><NotConnected/>
  <Tabs label={w("Cover & permission")} items={[{key:"Patient cover",label:w("Patient cover")},{key:"Prior permission",label:w("Prior permission")}]} value={tab} onChange={k=>{setTab(k);setSel(null);setOpen(null);}}/>
  {tab==="Patient cover"?<>
   <List label={w("Patient cover")} rows={covers.rows} cols={coverCols} rowKey={cv=>str(cv.id)} search={cv=>names(cv.patient_ref)+" "+str(cv.member_ref)+" "+payerName(cv.payer_id)}
    chips={payers.rows.map(p=>({key:str(p.id),label:str(p.name)}))} chipOf={cv=>[str(cv.payer_id)]} sel={sel} onSel={k=>{setSel(k);setOpen(null);}} panel={coverPanel} empty={w("Nothing to show.")}/>
   {(everyCover||selCover)&&<Card title={w("Eligibility history")}><table className="list-rows cx-tb"><caption className="sr">{w("Eligibility history")}</caption>
    <thead><tr>{["Insurer","Card","Checked","Answer","Reference"].map(h=><th key={h} scope="col">{w(h)}</th>)}</tr></thead>
    <tbody>{answers.map(e=><tr key={str(e.id)}><td data-l={w("Insurer")}>{payerName(e.payer_id)}</td><td data-l={w("Card")}>{card(coverOf(e)??{})||"—"}</td><td data-l={w("Checked")}>{f.day(e.decided_at)||"—"}</td>
     <td data-l={w("Answer")}><Badge s={lbl(e.decision,lang)} code={e.decision}/></td><td data-l={w("Reference")}>{str(e.source_response_ref)||"—"}</td></tr>)}</tbody></table>
    {!answers.length&&<p style={{color:"var(--muted)"}}>{w("Nothing to show.")}</p>}</Card>}
   <Grid2 insight><Chart title={w("Patients covered, by insurer")} sub={w("Number")}><HBars rows={tally(covers.rows,cv=>payerName(cv.payer_id))} fmt={String} none={w("Nothing yet")}/></Chart>
    <Chart title={w("Cover state")} sub={w("Number")}><HBars rows={tally(covers.rows,cv=>lbl(cv.status,lang))} fmt={String} none={w("Nothing yet")}/></Chart></Grid2>
  </>:<>
   <Gate failure={auths.failure}/>
   <List label={w("Prior permission")} rows={auths.rows} cols={authCols} rowKey={a=>str(a.id)} search={a=>short(a.id)+" "+names(a.patient_ref)}
    chips={["DRAFT","SUBMITTED","APPROVED","DENIED"].map(k=>({key:k,label:lbl(k,lang)}))} chipOf={a=>[str(a.status)]} sel={sel} onSel={k=>{setSel(k);setOpen(null);}} panel={authPanel} empty={w("Nothing to show.")}/>
   <Grid2 insight><Chart title={w("Requests by state")} sub={w("Number")}><HBars rows={tally(auths.rows,a=>lbl(a.status,lang))} fmt={String} none={w("Nothing yet")}/></Chart>
    <Chart title={w("Amount asked, by insurer")} sub={cur}><HBars rows={tally(auths.rows.filter(a=>str(a.currency)===cur),a=>payerName(a.payer_id),a=>numv(a.estimate_minor))} fmt={n=>f.money(n,cur)} none={w("Nothing yet")}/></Chart></Grid2>
  </>}
  {toast.node}
 </Page>;
}

/* ------------------------------------------------------------------ Claims */
const FLOW=["DRAFT","VALIDATED","SUBMITTED","ADJUDICATED","SETTLED"];
/** After an approved write-off: how much went back to the patient's account, or that no invoice share carried this claim's number. */
export function WrittenOff({r}:{r:R}){
 const w=useW();const f=useFmt();
 return numv(r.released_minor)>0?<Note tone="ok">{w("Written off. Back on the patient's account:")+" "+f.money(r.released_minor,r.currency)}</Note>
  :<Note tone="warn">{w("Written off. No insurer share on an invoice carries this claim, so nothing was moved. If a share is still there, release it on the invoice.")}</Note>;
}
/** A claim the insurer decided at nothing: the confirmed decision, or the appeal after it, leaves no approved amount. */
const isDenied=(c:R)=>(c.status==="ADJUDICATED"||c.status==="APPEALED")&&c.approved_minor!=null&&numv(c.approved_minor)===0;
/** Claims to insurers by state, with the steps of the chosen one. The insurance service decides each step and keeps its history; the version read is
 * sent with every command. */
export function Claims(){
 const w=useW();const f=useFmt();const {lang,digits}=useBilling();const toast=useToast();const post=usePost();
 const [tick,setTick]=useState(0);const [open,setOpen]=useState<string|null>(null);const [sel,setSel]=useState<string|null>(null);const [sha,setSha]=useState("");
 const payers=useIns("payers",{limit:100},[tick]);const claims=useClaims(tick);const covers=useIns("coverages",{limit:100},[tick]);
 const approved=useIns("authorizations",{status:"APPROVED",limit:100},[tick]);
 const payerName=(id:unknown)=>str(payers.rows.find(p=>p.id===id)?.name)||"—";
 // The claims of the insurance officer's forms stand in the same list; their steps stay on that officer's pages.
 const forms=useIns("registers/claims",{limit:100},[tick]);const answered=useIns("registers/submissions",{limit:100},[tick]);
 const officer=preparedClaims(forms.rows,answered.rows);const older=useOlderCovers(covers.rows,tick);
 const insurerOf=(x:R)=>x.payer_id?payerName(x.payer_id):str(x.payer_word)||"—";
 const names=usePatientNames([...claims.rows,...older.rows,...officer].map(r=>str(r.patient_ref)).filter(Boolean));
 const picked=claims.rows.find(x=>str(x.id)===sel);const detail=useIns(picked?"claim/"+str(picked.id):null,undefined,[tick]);
 const rules=useIns(picked?"rules/"+str(picked.payer_id):null,undefined,[tick]);
 // The write-offs asked for: what still waits first, then the newest, so the first one of a claim is the one that counts.
 const writeoffs=useIns("claim-writeoffs",{limit:100},[tick]);
 /** Whether the hospital asks a second person for a step: true, false, or undefined while it cannot be read (the neutral words are then shown). */
 const rulesOf=useIns("register-settings");const second=(key:string)=>{const v=((rulesOf.data?.settings as R[]|undefined)??[]).find(x=>x.key===key)?.value;return typeof v==="boolean"?v:undefined;};
 const twoAnswer=second("claim_payment_answer_second_person"),twoWriteOff=second("claim_write_off_second_person");
 const done=(m:string)=>{setTick(x=>x+1);setSha("");toast.show(m);};
 const may=useMayReadAny(),no=(ok:boolean,why=OFFICER)=>ok?undefined:w(why);
 const [pick,setPick]=useState("");const visits=useVisits(str(older.rows.find(cv=>str(cv.id)===pick)?.patient_ref));
 const doc=(o:Record<string,string>)=>o.dref?.trim()&&sha?[{ref:o.dref.trim(),sha256:sha}]:null;
 const newClaim:Act={id:"newclaim",disabled:no(may("claimPrepare")),label:w("New claim"),icon:<Plus aria-hidden="true"/>,kind:"p",
  form:{title:w("New claim"),ok:w("Create draft"),onChange:(k,v)=>{older.onChange(k,v);if(k==="doc")setSha("");if(k==="a")setPick(v);},live:()=>older.note,fields:[...older.fields,{k:"a",label:w("Account with cover"),type:"select",options:older.rows.filter(cv=>cv.status==="ACTIVE"||cv.status==="ENDED").map(cv=>({v:str(cv.id),l:names(cv.patient_ref)+" · "+payerName(cv.payer_id)+(cv.status==="ENDED"?" · "+lbl("ENDED",lang)+" "+f.day(cv.coverage_to):"")})),none:covers.loading||covers.failure?undefined:w(NO_COVER)},
   visits.field,{k:"sd",label:w("Service date"),type:"date",optional:true},
   {k:"au",label:w("Approved permission"),type:"select",options:[{v:"",l:w("None needed")},...approved.rows.map(a=>({v:str(a.id),l:short(a.id)+" · "+names(a.patient_ref)+" · "+payerName(a.payer_id)}))],optional:true},{k:"dref",label:w("Supporting document"),type:"text"},fileField("doc",w("Supporting document")+" ("+w("file")+")",setSha)],
   run:async o=>{const visit=visits.chosen(o);if(!UUID.test(visit))return w("Enter the visit number (from the patient's record).");const ev=doc(o);if(!ev)return insuranceRefusal("evidence_required",lang);
    if(claims.rows.some(x=>x.encounter_ref===visit&&x.status!=="CANCELLED"))return w("This account already has a claim");
    const r=await post("claim-prepare",{encounterRef:visit,coverageId:o.a,authorizationIds:o.au?[o.au]:[],evidence:ev,...(o.sd?{serviceDate:o.sd}:{})});if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
 const panel=(cl:R)=>{const s=str(cl.status);const v={expectedVersion:numv(cl.version)};const id=str(cl.id);const cur=str(cl.currency);const dec=decimalsFor(digits,cur)??0;
  const d=str(detail.data?.id)===id?detail.data:undefined;const everyAnswer=((d?.adjudications as R[]|undefined)??[]);
  // An answer refused as wrongly recorded counts for nothing; it is only named while the correct one is awaited.
  const adj=everyAnswer.filter(a=>a.status!=="REFUSED");const wrongAnswer=s==="SUBMITTED"&&!adj.length?everyAnswer[everyAnswer.length-1]:undefined;
  const ownPart=cl.insurer_part_minor==null?"":" "+claimWord("insurerPart",lang)+" "+f.money(cl.insurer_part_minor,cur)+".";
  const appeals=((d?.appeals as R[]|undefined)??[]);
  const lastAdj=adj[adj.length-1];const recorded=adj.filter(a=>a.status==="RECORDED");const denied=isDenied(cl);
  // The drawn red reason: the decision and its denied line codes; after an appeal, only a refused appeal still has one.
  const lastAppeal=appeals.filter(a=>a.status==="DECIDED").pop();const codes=((lastAdj?.denied_lines as R[]|undefined)??[]).map(x=>str(x.code)).filter(Boolean).join(", ");
  const reason=lastAppeal?(lastAppeal.outcome==="UPHELD"?w("Appeal refused"):""):lastAdj&&lastAdj.outcome!=="PAID"?lbl(lastAdj.outcome,lang)+(codes?": "+codes:""):"";
  const simple=(aid:string,label:string,icon:React.ReactNode,route:string,title:string,ok:string,extra:Field[]=[],p?:boolean):Act=>({id:aid,label:w(label),icon,kind:p?"p":undefined,
   form:{title:w(title),ok:w(ok),fields:extra,run:async o=>{const r=await post(route,aid==="ccancel"?{...v,reason:str(o.why).trim()||null}:v);if(!r.ok)return r.msg;done(w("Saved"));return "";}}});
  const prep=simple("prep","Prepare and check",<Pencil aria-hidden="true"/>,"claim-validate/"+id,"Claim details","Save and check",[{k:"dx",label:w("Diagnosis code from the doctor"),type:"text",optional:true,disabled:w("Read from the visit by the insurance service.")}],true);
  prep.disabled=no(may("claimCheck"));
  prep.form!.info=w("The system checks the claim and lists what is wrong.");
  // A claim that fails the check is said so, line by line, beside the button: never "Saved".
  prep.form!.run=async()=>{const r=await post("claim-validate/"+id,v);if(!r.ok)return r.msg;
   const wrong=Array.isArray(r.data?.findings)?r.data.findings as R[]:[];
   const over=(x:R)=>overAgreementText(x,lang,n=>f.money(n,cur));
   // The claim passed and asks for more than was agreed: the hospital chose to be told, so it is said with both figures.
   const told=(Array.isArray(r.data?.warnings)?r.data.warnings as R[]:[]).map(over).filter(Boolean);
   if(!wrong.length&&told.length){done([w("Saved"),...told].join(". "));return "";}
   if(!wrong.length){done(w("Saved"));return "";}
   setTick(x=>x+1);
   return w("The claim did not pass the check:")+" "+wrong.map(x=>over(x)??lbl(x.kind,lang)+" ("+[str(x.codeSystem),str(x.code)].filter(Boolean).join(" / ")+")").join("; ");};
  const send=simple("send","Mark submitted",<Send aria-hidden="true"/>,"claim-submit/"+id,"Record that it was sent","Mark submitted",[{k:"r",label:w("Submission reference"),type:"text",optional:true,disabled:w(NOT_KEPT)}],true);
  const cancel=simple("ccancel","Cancel claim",<X aria-hidden="true"/>,"claim-cancel/"+id,"Cancel the claim","Cancel claim",[{k:"why",label:w("Why"),type:"area",optional:true}]);
  send.disabled=no(may("claimSend"));cancel.disabled=no(may("insuranceCancel"));
  const revise:Act={id:"revise",disabled:no(may("claimPrepare")),label:w("Revise"),icon:<Copy aria-hidden="true"/>,form:{title:w("Revise as a new version"),ok:w("Create version"),onChange:k=>{if(k==="doc")setSha("");},
   fields:[{k:"why",label:w("What changes"),type:"area",optional:true,disabled:w(NOT_KEPT)},{k:"dref",label:w("Supporting document"),type:"text"},fileField("doc",w("Supporting document")+" ("+w("file")+")",setSha)],
   run:async o=>{const ev=doc(o);if(!ev)return insuranceRefusal("evidence_required",lang);if(!d)return w("The claim is still being read. Try again.");const r=await post("claim-revise/"+id,{...v,authorizationIds:(((d?.versions as R[]|undefined)??[]).at(-1)?.authorization_ids as string[]|undefined)??[],evidence:ev});if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
  const adjAct:Act={id:"adj",disabled:no(may("claimAnswer")),label:w("Record adjudication"),icon:<Mail aria-hidden="true"/>,kind:"p",form:{title:w("Insurer's adjudication"),ok:w("Save"),info:w(twoAnswer===true?"Confirmed by a second person.":twoAnswer===false?"To be confirmed afterwards. The person who recorded it may do it.":"Confirmed by a second person, unless your hospital lets one person do both.")+ownPart,onChange:k=>{if(k==="f")setSha("");},
   fields:[{k:"d",label:w("Decision"),type:"select",options:["PAID","PARTIAL","DENIED"].map(x=>({v:x,l:lbl(x,lang)}))},{k:"amt",label:w("Amount approved"),type:"money"},{k:"rm",label:w("Remittance reference"),type:"text"},
    fileField("f",w("Insurer's answer file"),setSha),{k:"codes",label:w("Denied line codes"),type:"text",optional:true}],
   run:async o=>{const m=toMinor(o.amt,dec);if(!m.ok||m.minor<0)return w("Fill in:")+" "+w("Amount approved");if(!sha)return w("Fill in:")+" "+w("Insurer's answer file");
    const lines=o.codes.split(/[,\s]+/).filter(Boolean).map(code=>({code}));if(o.d!=="PAID"&&!lines.length)return w("Enter the denied line codes");
    const r=await post("adjudication/"+id,{...v,outcome:o.d,approvedMinor:m.minor,deniedLines:lines,remittanceRef:o.rm.trim(),responseSha256:sha});if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
  const confirm:Act={id:"confirm2",disabled:no(may("claimConfirm"),CONFIRMS),label:w("Confirm"),icon:<CheckCheck aria-hidden="true"/>,kind:"p",form:{title:w("Confirm the adjudication"),ok:w("Confirm"),info:w(twoAnswer===true?"A different person from the one who recorded it.":twoAnswer===false?"The person who recorded it may also confirm it.":"A different person from the one who recorded it, unless your hospital lets one person do both."),
   fields:[{k:"c",label:w("I have seen the insurer's answer"),type:"check"}],run:async o=>{if(o.c!=="1")return w("Fill in:")+" "+w("I have seen the insurer's answer");
    const r=await post("adjudication-confirm/"+str(recorded[0]?.id),{...v,claimId:id});if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
  const refuseAnswer:Act={id:"refuse2",disabled:may("claimConfirm")||may("claimAnswer")?undefined:claimWord("refuseWho",lang),label:w("Refuse"),icon:<X aria-hidden="true"/>,form:{title:claimWord("refuseTitle",lang),ok:w("Refuse"),icon:<X aria-hidden="true"/>,info:claimWord("refuseInfo",lang),
   fields:[{k:"why",label:w("Why"),type:"area"}],run:async o=>{const why=o.why.trim();if(!why)return w("Fill in:")+" "+w("Why");
    const r=await post("adjudication-refuse/"+str(recorded[0]?.id),{...v,claimId:id,reason:why});if(!r.ok)return r.msg;done(w("Refused"));return "";}}};
  const settle:Act={id:"settle",disabled:no(may("claimMoney"),"The finance manager or the insurance officer records the money received."),label:w("Record money"),icon:<Coins aria-hidden="true"/>,kind:"p",form:{title:w("Record the money received"),ok:w("Settle"),info:w("The amount must equal what was accepted."),
   fields:[{k:"amt",label:w("Amount received"),type:"money"},{k:"r",label:w("Bank reference"),type:"text"}],
   run:async o=>{const m=toMinor(o.amt,dec);if(!m.ok)return w("Fill in:")+" "+w("Amount received");const r=await post("settlement/"+id,{...v,paymentRef:o.r.trim(),amountMinor:m.minor});if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
  const grounds=rules.rows.filter(r=>r.rule_kind==="APPEAL_GROUND"&&r.code_system==="APPEAL"&&!r.retired_at);
  const appeal:Act={id:"appeal",disabled:no(may("claimAppeal")),label:w("Appeal"),icon:<Gavel aria-hidden="true"/>,form:{title:w("Appeal"),ok:w("Send appeal"),icon:<Gavel aria-hidden="true"/>,onChange:k=>{if(k==="doc")setSha("");},
   fields:[{k:"g",label:w("Insurer's appeal ground"),type:"select",options:grounds.map(r=>({v:str(r.code),l:str(r.description)||str(r.code)})),none:rules.loading||rules.failure?undefined:w("This insurer has no appeal grounds yet. The insurance officer adds them under Insurers & rules, Add rule.")},{k:"n",label:w("Decision appealed and why"),type:"area",optional:true,disabled:w(NOT_KEPT)},
    {k:"dref",label:w("Documents"),type:"text"},fileField("doc",w("Documents")+" ("+w("file")+")",setSha)],
   run:async o=>{const ev=doc(o);if(!ev)return insuranceRefusal("evidence_required",lang);const a=adj.filter(x=>x.status==="CONFIRMED").pop();if(!a)return insuranceRefusal("not_appealable",lang);
    const r=await post("appeal/"+id,{...v,adjudicationId:a.id,groundCode:o.g,evidence:ev});if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
  const appres:Act={id:"appres",disabled:no(may("appealAnswer")),label:w("Appeal outcome"),icon:<Gavel aria-hidden="true"/>,kind:"p",form:{title:w("Outcome of the appeal"),ok:w("Save"),info:ownPart.trim()||undefined,onChange:k=>{if(k==="f")setSha("");},
   fields:[{k:"d",label:w("Outcome"),type:"select",options:["OVERTURNED","PARTIAL","UPHELD"].map(x=>({v:x,l:lbl(x,lang)}))},{k:"amt",label:w("Amount now approved"),type:"money"},{k:"r",label:w("Reference"),type:"text"},fileField("f",w("Answer file"),setSha)],
   run:async o=>{const m=toMinor(o.amt,dec);if(!m.ok)return w("Fill in:")+" "+w("Amount now approved");if(!sha)return w("Fill in:")+" "+w("Answer file");const ap=appeals[appeals.length-1];if(!ap)return insuranceRefusal("not_found",lang);
    const r=await post("appeal-decision/"+str(ap.id),{...v,claimId:id,outcome:o.d,approvedMinor:m.minor,decisionRef:o.r.trim(),decisionSha256:sha});if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
  const writeoff:Act={id:"writeoff",disabled:no(may("insuranceCancel")),label:w("Write off"),icon:<Eraser aria-hidden="true"/>,form:{title:w("Write off a refused claim"),ok:w("Send for approval"),icon:<Send aria-hidden="true"/>,info:w(twoWriteOff===true?"Another person decides on Approvals.":twoWriteOff===false?"It is then decided on Approvals. You may decide it yourself.":"Another person decides on Approvals, unless your hospital lets one person do both.")+" "+w("Once approved, the claim is closed for good and the insurer's share goes back to what the patient owes."),
   fields:[{k:"why",label:w("Why"),type:"area"}],
   run:async o=>{const r=await post("claim-writeoff/"+id,{expectedVersion:numv(cl.version),reason:o.why.trim()});if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
  const asked=writeoffs.rows.find(x=>str(x.claim_id)===id);const waits=asked?.status==="REQUESTED";
  const at=FLOW.indexOf(s);
  return <><Who n={names(cl.patient_ref)} sub={short(id)+" · "+payerName(cl.payer_id)}/><Amount label={w("Claimed")}>{f.money(cl.total_minor,cur)}</Amount>
   <ol className="cx-steps">{FLOW.map((x,k)=><li key={x} className={k<at?"done":k===at?"now":undefined}>{lbl(x,lang)}</li>)}</ol>
   <KV rows={[[w("State"),<Badge key="s" s={lbl(s,lang)} code={s}/>],[w("Diagnosis"),str(cl.diagnosis_code)||"—"],[w("Version"),String(numv(cl.claim_version??cl.version)||1)],[w("Prepared by"),cl.prepared_by_me===true?w("You"):w("Another person")]]}/>
   {cl.share_waiting===true&&<Note tone="warn">{w("The insurer's part is not on the bill yet. It is tried again by itself.")}</Note>}
   {recorded.length>0&&<Note>{claimWord("recordedAmount",lang)+": "+lbl(recorded[0].outcome,lang)+" · "+f.money(recorded[0].approved_minor,cur)+" · "+str(recorded[0].remittance_ref)}</Note>}
   {wrongAnswer&&<Note tone="warn">{claimWord("refusedBefore",lang)+" "+str(wrongAnswer.refusal_reason)}</Note>}
   {reason&&<Note tone="urg">{reason}</Note>}
   {waits&&<Note tone="warn">{w(asked?.own_decision_allowed===true?"The write-off waits for a decision on Approvals. The person who asked may decide it too.":"The write-off waits for another person on Approvals.")}</Note>}
   {asked?.status==="REJECTED"&&s!=="CANCELLED"&&<Note tone="urg">{w("Write-off refused:")+" "+str(asked.decision_note)}</Note>}
   {asked?.status==="APPROVED"&&<WrittenOff r={asked}/>}
   <Steps items={[s==="DRAFT"&&prep,s==="VALIDATED"&&send,s==="SUBMITTED"&&!recorded.length&&adjAct,s==="SUBMITTED"&&recorded.length>0&&confirm,s==="SUBMITTED"&&recorded.length>0&&refuseAnswer,s==="ADJUDICATED"&&!denied&&settle,s==="ADJUDICATED"&&!!reason&&!waits&&appeal,
    s==="APPEALED"&&appres,(s==="DRAFT"||s==="VALIDATED")&&revise,(s==="DRAFT"||s==="VALIDATED")&&cancel,s==="ADJUDICATED"&&denied&&!waits&&writeoff]} open={open} setOpen={setOpen} onDone={done}/></>;};
 const officerPanel=(cl:R)=><><Who n={cl.patient_ref?names(cl.patient_ref):str(cl.patient_word)||"—"} sub={short(cl.id)+" · "+insurerOf(cl)}/><Amount label={w("Claimed")}>{f.money(cl.total_minor,cl.currency)}</Amount>
  <KV rows={[[w("State"),<Badge key="s" s={lbl(cl.status,lang)} code={cl.status}/>],[w("Diagnosis"),str(cl.diagnosis_code)||"—"]]}/>
  <Note>{w("Prepared by the insurance officer. Its next steps are on that officer's page.")} <a href="/workforce/insurance/claim-preparation">{w("Open claim preparation")}</a></Note></>;
 const rows=[...claims.rows,...officer];const cur=str(rows[0]?.currency);const sum=(l:R[])=>f.money(l.reduce((s,x)=>s+numv(x.total_minor),0),cur);
 const cols:Col<R>[]=[{t:w("Claim"),f:x=><b>{short(x.id)}</b>,sort:x=>str(x.id)},{t:w("Patient"),f:x=><Who n={x.patient_ref?names(x.patient_ref):str(x.patient_word)||"—"}/>,sort:x=>names(x.patient_ref)},{t:w("Insurer"),f:insurerOf,sort:insurerOf},
  {t:w("Diagnosis"),f:x=>str(x.diagnosis_code)||"—"},{t:w("Amount"),num:true,f:x=>f.money(x.total_minor,x.currency),sort:x=>numv(x.total_minor)},{t:w("State"),f:x=><Badge s={lbl(x.status,lang)} code={x.status}/>,sort:x=>str(x.status)}];
 return <Page>
  <Head icon={<FileText aria-hidden="true"/>} title={w("Claims")} sub={w("Create, check, send, adjudicate, confirm, settle, appeal")}><Actions items={[newClaim]} open={open} setOpen={setOpen} onDone={done}/></Head>
  <Gate failure={claims.failure}/><NotConnected/>
  {claims.cut&&<Note tone="warn">{w("Not every claim could be read: only the newest")+" "+claims.rows.length+" "+w("are shown.")}</Note>}
  {claims.partial&&<Note tone="warn">{w("Partial: not every claim could be read.")}</Note>}
  {forms.rows.length>=100&&<Note>{w("Only the newest 100 claims are shown.")}</Note>}
  {(forms.failure||answered.failure)&&<Note tone="warn">{w("The claims of the insurance officer could not be read.")}</Note>}
  <Kpis items={[{t:w("Drafts"),v:String(rows.filter(x=>x.status==="DRAFT").length),icon:<Pencil/>},{t:w("Claims sent, whole amount"),v:sum(rows.filter(x=>x.status==="SUBMITTED"||x.status==="APPEALED")),sub:claims.cut||claims.partial||forms.rows.length>=100?w("at least"):undefined,icon:<Send/>,tone:"warn"},
   {t:w("Denied"),v:claims.failure?"—":String(rows.filter(isDenied).length),icon:<X/>,tone:"urg"},{t:w("Settled"),v:sum(rows.filter(x=>x.status==="SETTLED")),icon:<CheckCheck/>,tone:"ok"}]}/>
  <List label={w("Claims")} rows={rows} cols={cols} rowKey={x=>str(x.id)} search={x=>short(x.id)+" "+names(x.patient_ref)+" "+str(x.patient_word)+" "+insurerOf(x)}
   chips={CLAIM_STATES.map(k=>({key:k,label:lbl(k,lang)}))} chipOf={x=>[str(x.status)]} sel={sel} onSel={k=>{setSel(k);setOpen(null);}} panel={x=>x.source==="REGISTER"?officerPanel(x):panel(x)} empty={w("Nothing to show.")}/>
  <Grid2 insight><Chart title={w("Claims by state")} sub={w("Amount")}><HBars rows={tally(rows.filter(x=>str(x.currency)===cur),x=>lbl(x.status,lang),x=>numv(x.total_minor))} fmt={n=>f.money(n,cur)} none={w("Nothing yet")}/></Chart>
   <Chart title={w("Claims by insurer")} sub={w("Share")}><Donut rows={tally(rows.filter(x=>str(x.currency)===cur),x=>payerName(x.payer_id),x=>numv(x.total_minor))} label={w("Claims by insurer")} fmt={n=>f.money(n,cur)} short={n=>f.short(n,cur)} unit={cur} none={w("Nothing yet")}/></Chart></Grid2>
  {toast.node}
 </Page>;
}

/* ------------------------------------------------------------------ Insurers & rules */
export function InsurersRules(){
 const w=useW();const {lang}=useBilling();const toast=useToast();const post=usePost();
 const [tick,setTick]=useState(0);const [open,setOpen]=useState<string|null>(null);const [sel,setSel]=useState<string|null>(null);
 const payers=useIns("payers",{limit:100},[tick]);const settings=useInsuranceSettings();
 const done=(m:string)=>{setTick(x=>x+1);toast.show(m);};
 /** The hospital may let one person take both steps (insurer_setup_second_person off); a second person is then not named. While it cannot be read, one is. */
 const registers=useIns("register-settings");const alone=((registers.data?.settings as R[]|undefined)??[]).find(x=>x.key==="insurer_setup_second_person")?.value===false;
 const st=(p:R)=>p.status==="ACTIVE"?"Active":p.status==="SUSPENDED"||p.status==="REFUSED"?"Ended":"Proposed";
 /** Approving a rule is the second person's right, not the one of the person who adds it. */
 const noApprove=useMayRead("insurerActivate")?undefined:w("Your job does not approve the rules of an insurer.");
 /** The insurance service asks the same right for a new insurer, its terms and its rules: without it the buttons are closed and say who does it. */
 const noAdd=useMayRead("insurerAdd")?undefined:w("Your job does not add insurers or change their rules. The insurance officer does it, and another person approves.");
 /** Putting an insurer in use, out of use, or refusing it asks the same right as approving its rules. */
 const noStatus=noApprove&&w(IN_USE);
 const newpay:Act={id:"newpay",disabled:noAdd,label:w("New insurer"),icon:<Plus aria-hidden="true"/>,kind:"p",form:{title:w("New insurer"),ok:w("Send for approval"),icon:<Send aria-hidden="true"/>,
  fields:[{k:"n",label:w("Name"),type:"text"},{k:"code",label:w("Code"),type:"text",optional:true},{k:"pct",label:w("Pays (%)"),type:"text",optional:true},{k:"days",label:w("Days to send a claim"),type:"text",optional:true}],
  run:async o=>{const n=o.n.trim();if(n.length<2||n.length>160)return w("Fill in:")+" "+w("Name");
   const pct=o.pct.trim().replace(",","."),days=o.days.trim();
   if(pct&&!(/^\d{1,3}(\.\d{1,2})?$/.test(pct)&&Number(pct)<=100))return w("Fill in:")+" "+w("Pays (%)");
   if(days&&!(/^\d{1,3}$/.test(days)&&Number(days)>=1&&Number(days)<=730))return w("Fill in:")+" "+w("Days to send a claim");
   // The service keeps the patient's share; the drawn "Pays (%)" is the insurer's part (100 minus it).
   const r=await post("payer-create",{name:n,code:o.code.trim()||null,patientSharePercent:pct?Math.round((100-Number(pct))*100)/100:null,claimDays:days?Number(days):null});
   if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
 /** The rules of every insurer, in the order of the insurers; one insurer whose rules are not read is said, never shown as having none. */
 const [allRules,setAllRules]=useState<{rows:R[];failure?:string}>({rows:[]});
 const payerIds=payers.rows.map(p=>str(p.id)).join(",");
 useEffect(()=>{let live=true;const ids=payerIds?payerIds.split(","):[];
  void Promise.all(ids.map(id=>api<R[]>("GET","rules/"+id))).then(all=>{if(!live)return;const bad=all.find(r=>!r.ok);
   setAllRules({rows:all.flatMap(r=>r.ok&&Array.isArray(r.data)?r.data:[]),failure:bad&&!bad.ok?bad.error:undefined});});
  return()=>{live=false;};},[payerIds,tick]);
 const inUse=(p:R,kind:string)=>allRules.rows.filter(r=>r.payer_id===p.id&&r.rule_kind===kind&&!r.retired_at&&r.review_status!=="REFUSED");
 const named=(rs:R[])=>rs.map(r=>str(r.description)||str(r.code));
 const needs=(p:R)=>[str(p.needs_authorization_note),named(inUse(p,"AUTH_REQUIRED").filter(r=>r.requires_authorization===true)).join(", ")].filter(Boolean).join(" · ")||"—";
 const payerName=(id:unknown)=>str(payers.rows.find(p=>p.id===id)?.name)||"—";
 // The setting's code systems, then those already in use, and the currency rule every claim needs, so nothing that could be added before is lost.
 const systems=[...new Set([...settings.systems,...allRules.rows.map(r=>str(r.code_system)).filter(x=>x&&x!=="APPEAL"),"CURRENCY"])].map(x=>({v:x,l:x==="CURRENCY"?w("Currency"):w(x)}));
 const terms=useIns(sel?"terms/"+sel:null,undefined,[tick,sel]);const termsOpen=terms.rows.find(t=>t.status==="PROPOSED");
 const pays=(p:R)=>p.patient_share_percent==null||str(p.patient_share_percent)===""?"—":String(Math.round((100-Number(p.patient_share_percent))*100)/100)+"%";
 const refuse:(p:R)=>Act=p=>({id:"rejectpayer",disabled:noStatus,label:w("Refuse"),icon:<X aria-hidden="true"/>,form:{title:w("Refuse"),ok:w("Refuse"),icon:<X aria-hidden="true"/>,
  fields:[{k:"why",label:w("Why"),type:"area"}],
  run:async o=>{const why=o.why.trim();if(!why)return w("Fill in:")+" "+w("Why");const r=await post("payer-refuse/"+str(p.id),{expectedVersion:numv(p.version),reason:why});if(!r.ok)return r.msg;done(w("Refused"));return "";}}});
 /** The chosen insurer: its terms, change of terms and suspension. New terms and an activation need a second person unless the
  * hospital lets one person do both; the insurance service enforces it. */
 const panel=(p:R)=>{const status=(target:"ACTIVE"|"SUSPENDED")=>({form:{title:w(target==="ACTIVE"?alone?"Activate":"Second person: activate":"Suspend this insurer"),ok:w(target==="ACTIVE"?"Activate":"Suspend"),
   fields:target==="SUSPENDED"?[{k:"why",label:w("Why"),type:"area" as const,optional:true}]:[],
   run:async(o:Record<string,string>)=>{const r=await post("payer-status/"+str(p.id),{expectedVersion:numv(p.version),target,reason:str(o.why).trim()||null});if(!r.ok)return r.msg;done(w("Saved"));return "";}}});
  const s=st(p);
  return <><h2>{str(p.name)}</h2><KV rows={[[w("Code"),str(p.payer_code)||"—"],[w("Pays"),pays(p)],[w("Permission needed for"),needs(p)],[w("Days to claim"),str(p.claim_days)||"—"],[w("State"),<Badge key="s" s={s}/>],[w("Appeal grounds"),named(inUse(p,"APPEAL_GROUND")).join(" · ")||"—"]]}/>
   {termsOpen&&termsOpen.payer_id===p.id&&<Note tone="warn">{w(alone?"Waiting for approval":"Waiting for a second person")}: {w("Insurer pays (%)")} {termsOpen.patient_share_percent==null?"—":String(Math.round((100-Number(termsOpen.patient_share_percent))*100)/100)} · {w("Days to send a claim")} {str(termsOpen.claim_days)||"—"} · {str(termsOpen.reason)}</Note>}
   <Steps said={noAdd} items={[{id:"rules",disabled:noAdd,label:w("Change rules"),icon:<Pencil aria-hidden="true"/>,kind:"p",form:{title:w("Change the rules"),ok:w("Send for approval"),icon:<Send aria-hidden="true"/>,
     fields:[{k:"pct",label:w("Insurer pays (%)"),type:"text",optional:true,def:p.patient_share_percent==null?"":String(Math.round((100-Number(p.patient_share_percent))*100)/100)},
      {k:"auth",label:w("Needs permission for"),type:"text",optional:true,def:str(p.needs_authorization_note)},{k:"days",label:w("Days to send a claim"),type:"text",optional:true,def:str(p.claim_days)},
      {k:"why",label:w("Why"),type:"area"}],
     run:async(o:Record<string,string>)=>{const pct=o.pct.trim().replace(",","."),days=o.days.trim();
      if(pct&&!(/^\d{1,3}(\.\d{1,2})?$/.test(pct)&&Number(pct)<=100))return w("Fill in:")+" "+w("Insurer pays (%)");
      if(days&&!(/^\d{1,3}$/.test(days)&&Number(days)>=1&&Number(days)<=730))return w("Fill in:")+" "+w("Days to send a claim");
      const r=await post("terms-propose/"+str(p.id),{patientSharePercent:pct?Math.round((100-Number(pct))*100)/100:null,claimDays:days?Number(days):null,needsAuthorization:o.auth.trim()||null,reason:o.why.trim()});
      if(!r.ok)return r.msg;done(w("Sent for approval"));return "";}}},
    termsOpen&&termsOpen.payer_id===p.id&&{id:"approveterms",disabled:noApprove,label:w(alone?"Approve":"Second person: approve"),icon:<CheckCheck aria-hidden="true"/>,kind:"p" as const,form:{title:w("Change the rules"),ok:w("Approve"),fields:[],
     run:async()=>{const r=await post("terms-decision/"+str(termsOpen.id),{decision:"APPROVED"});if(!r.ok)return r.msg;done(w("Saved"));return "";}}},
    termsOpen&&termsOpen.payer_id===p.id&&{id:"refuseterms",disabled:noApprove,label:w("Refuse"),icon:<X aria-hidden="true"/>,form:{title:w("Refuse"),ok:w("Refuse"),fields:[{k:"why",label:w("Why"),type:"area" as const}],
     run:async(o:Record<string,string>)=>{const r=await post("terms-decision/"+str(termsOpen.id),{decision:"REFUSED",reason:o.why.trim()});if(!r.ok)return r.msg;done(w("Refused"));return "";}}},
    s==="Active"&&{id:"susp",disabled:noStatus,label:w("Suspend"),icon:<Pause aria-hidden="true"/>,...status("SUSPENDED")},
    s==="Proposed"&&{id:"activate",disabled:noStatus,label:w(alone?"Activate":"Second person: activate"),icon:<CheckCheck aria-hidden="true"/>,kind:"p" as const,...status("ACTIVE")},
    s==="Proposed"&&refuse(p),
    s==="Ended"&&{id:"reactivate",disabled:noStatus,label:w("Reactivate"),icon:<RefreshCw aria-hidden="true"/>,...status("ACTIVE")}]} open={open} setOpen={setOpen} onDone={done}/></>;};
 /** The kinds of rule in words; the service keeps the codes. */
 const ruleWord=(k:string)=>k==="CODE"?w("Service the insurer covers"):k==="AUTH_REQUIRED"?w("Permission needed first"):k==="APPEAL_GROUND"?w("Reason for an appeal"):k;
 const addRule:Act={id:"addrule",disabled:noAdd,label:w("Add rule"),icon:<Plus aria-hidden="true"/>,kind:"p",form:{title:w("Add a payer rule"),ok:w("Send for approval"),info:w("An insurer already in use is suspended first: the finance manager does it, then puts it in use again."),icon:<Send aria-hidden="true"/>,
  fields:[{k:"p",label:w("Insurer"),type:"select",options:payers.rows.map(p=>({v:str(p.id),l:str(p.name)})),none:payers.loading||payers.failure?undefined:w("No insurer yet. Add one with New insurer.")},{k:"kind",label:w("Rule"),type:"select",options:["CODE","AUTH_REQUIRED","APPEAL_GROUND"].map(k=>({v:k,l:ruleWord(k)}))},
   {k:"system",label:w("Code system"),type:"select",options:systems,optional:true},{k:"code",label:w("Code"),type:"text"},{k:"description",label:w("Description"),type:"text",optional:true}],
  run:async o=>{if(o.kind!=="APPEAL_GROUND"&&!o.system)return w("Fill in:")+" "+w("Code system");const b=payerRuleBody(o.kind==="APPEAL_GROUND"?{...o,system:"APPEAL",auth:"true"}:{...o,auth:"true"});if(!b)return insuranceRefusal("invalid",lang);
   const r=await post("rule-add/"+o.p,b);if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
 const cols:Col<R>[]=[{t:w("Insurer"),f:p=><><b>{str(p.name)}</b><small>{str(p.payer_code)}</small></>},{t:w("Pays"),num:true,f:p=>pays(p)},{t:w("Permission needed for"),f:p=>needs(p)},{t:w("Days to claim"),num:true,f:p=>str(p.claim_days)||"—"},{t:w("State"),f:p=><Badge s={st(p)}/>}];
 const retireRule=async(r:R)=>{
  if(!await confirmEnding(lang,w("Retire"),[payerName(r.payer_id),ruleWord(str(r.rule_kind)),str(r.code)].filter(Boolean).join(" · "),lang==="fr"?"Cette règle ne s’applique plus aux demandes de cet assureur.":"This rule no longer applies to the claims of this insurer."))return;
  const x=await post("rule-retire/"+str(r.id),{});done(x.ok?w("Saved"):x.msg);};
 return <Page>
  <Head icon={<Building2 aria-hidden="true"/>} title={w("Insurers & rules")} sub={w(alone?"Insurers, their codes and rules.":"Insurers, their codes and rules. A second person activates.")}><Actions items={[newpay]} open={open} setOpen={setOpen} onDone={done}/></Head>
  {noAdd&&<Note>{noAdd}</Note>}
  <Gate failure={payers.failure??allRules.failure}/><NotConnected/>
  <List label={w("Insurers & rules")} rows={payers.rows} cols={cols} rowKey={p=>str(p.id)} search={p=>str(p.name)+" "+str(p.payer_code)} chips={["Active","Proposed","Ended"].map(k=>({key:k,label:w(k)}))} chipOf={p=>[st(p)]}
   sel={sel} onSel={k=>{setSel(k);setOpen(null);}} panel={panel} empty={w("Nothing to show.")}/>
  <Card title={w("Rules by insurer")}>
   <table className="list-rows cx-tb"><caption className="sr">{w("Rules by insurer")}</caption><thead><tr>{["Insurer","Rule","System","Code","Description","State",""].map(h=><th key={h} scope="col">{h?w(h):<span className="sr">{w("Action")}</span>}</th>)}</tr></thead>
    <tbody>{allRules.rows.map(r=><tr key={str(r.id)}><td data-l={w("Insurer")}>{payerName(r.payer_id)}</td><td data-l={w("Rule")}>{ruleWord(str(r.rule_kind))}</td><td data-l={w("System")}>{str(r.code_system)}</td><td data-l={w("Code")}><code>{str(r.code)}</code></td><td data-l={w("Description")}>{str(r.description)||"—"}</td>
     <td data-l={w("State")}><Badge s={r.retired_at?"Retired":r.review_status==="PROPOSED"?"Proposed":r.review_status==="REFUSED"?"Refused":"Active"}/></td>
     <td>{!r.retired_at&&r.review_status==="PROPOSED"&&<Btn label={w("Approve")} icon={<CheckCheck aria-hidden="true"/>} kind="p" disabled={!!noApprove} reason={noApprove} onClick={()=>void post("rule-review/"+str(r.id),{decision:"APPROVED"}).then(x=>done(x.ok?w("Saved"):x.msg))}/>}
      {!r.retired_at&&r.review_status!=="PROPOSED"&&r.review_status!=="REFUSED"&&<Btn label={w("Retire")} icon={<Archive aria-hidden="true"/>} disabled={!!noAdd} reason={noAdd} onClick={()=>void retireRule(r)}/>}</td></tr>)}</tbody></table>
   {!allRules.rows.length&&<p style={{color:"var(--muted)"}}>{w("Nothing to show.")}</p>}
   <Actions items={[addRule]} open={open} setOpen={setOpen} onDone={done}/>
  </Card>
  <Grid2 insight><Chart title={w("Share each insurer pays")} sub={w("Percent")}><HBars rows={payers.rows.filter(p=>p.patient_share_percent!=null&&str(p.patient_share_percent)!=="").map(p=>[str(p.name),Math.round((100-Number(p.patient_share_percent))*100)/100] as [string,number])} fmt={String} none={w("Nothing to show.")}/></Chart>
   <Chart title={w("Days allowed to claim")} sub={w("Days")}><HBars rows={payers.rows.filter(p=>p.claim_days!=null&&str(p.claim_days)!=="").map(p=>[str(p.name),Number(p.claim_days)] as [string,number])} fmt={String} none={w("Nothing to show.")}/></Chart></Grid2>
  {toast.node}
 </Page>;
}
