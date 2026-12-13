"use client";
/**
 * The doctor's patient record exactly as drawn (2-doctor.html profile(), reached with "Full record"): the banner (person icon, full name,
 * sex · age · MRN, the allergy pill, Urgent, the patient QR code), the <FIN> strip (Status, Ward, Bed, Total bill, Still to pay), the <ICO>
 * action bar (Consult, Record vitals, Order lab, Order imaging, Prescribe, Issue document, Refer, Follow-up, Admit, Print summary) and the
 * twelve tabs (Summary … Bills & payments) with their cards and lists. <HIS>: the Consultations tab only counts and lists consultations;
 * writing happens on the consultation page (onConsult). <PRT>: Print summary and the statement of account print on the letterhead.
 *
 * Every value comes from use-record.ts (the old chart's reads). A drawn action with no path from here opens its drawn form; with no hospital service yet its final button says nothing was saved
 * for screen readers. Styling: ../drawing.module.css and ./record.module.css (copied from the drawing). No old screen component is rendered.
 */
import {useEffect,useId,useMemo,useState,type ReactNode} from "react";
import qrcode from "qrcode-generator";
import {Activity,ArrowRightLeft,BedDouble,Building2,CalendarClock,CalendarPlus,Check,CircleDashed,ClipboardCheck,ClipboardList,ClipboardPlus,Droplet,Eye,ExternalLink,FileBadge,
 FlaskConical,Hash,HeartPulse,LayoutDashboard,NotebookText,Pill,Play,Plus,Printer,Radiation,Receipt,Scale,Send,Shield,ShieldCheck,Stethoscope,Thermometer,
 TriangleAlert,User,Wallet,Wind,type LucideIcon} from "lucide-react";
import d from "../drawing.module.css";
import r from "./record.module.css";
import {DrawnSidePanel} from "../DrawnSidePanel";
import {NOT_CONNECTED,NotConnectedForm,ncForms} from "../NotConnectedForm";
import {WORDS,fill,type Lang,type Words} from "./words";
import {usePatientRecord,type ImgRow,type LabRow,type MedRow,type NoteRow,type Obs,type Phase} from "./use-record";
import {RecordList,ReadState,type Row} from "./RecordList";
import {None,Paper,PreviewSheet,Sec,Tb2} from "./RecordPapers";
import {usePatientIdentities} from "../../shared-pickers/pickers";
import {useCurrentStaff} from "../../app-shell/CurrentStaff";
import {staffName,useStaffNames} from "../../notes/use-staff-names";
import {CriticalAlert,CriticalAlerts} from "../../dashboards/kit/Kit";
import {usePrintLetterhead} from "../../print/Letterhead";
import {notSavedMessage} from "../../consultation/drawer-commands";
import {patientQrPayload,recordNumber,sinceText} from "../../../lib/consultation/patient-card.mjs";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {stateLabel} from "../../../lib/clinical/server-message";
import {formatMinor} from "../../../lib/billing-and-cashier/format";
import {referralReasonLabel} from "../../../lib/referrals/reason-codes";
import {VITAL_FIELDS} from "../../../lib/triage-vitals.mjs";

type Tab="summary"|"triage"|"consult"|"vitals"|"results"|"orders"|"problems"|"notes"|"visits"|"docs"|"admission"|"bills";
type Past={date:string;reason:string;dx:string;doctor:string;plan:string};
type Panel=null|"vitals"|"admit"|"summary"|"statement"|{lab:LabRow;test:string}|{img:ImgRow}|{rx:MedRow}|{note:NoteRow}|{past:Past};
const cx=(...c:(string|false|null|undefined)[])=>c.filter(Boolean).join(" ");
const TABS:[Tab,keyof Words,LucideIcon][]=[["summary","summary",LayoutDashboard],["triage","triage",ClipboardPlus],["consult","consultations",Stethoscope],["vitals","vitals",HeartPulse],
 ["results","results",ClipboardCheck],["orders","orders",Pill],["problems","problemsAllergies",ClipboardList],["notes","notes",NotebookText],["visits","visits",CalendarClock],
 ["docs","docsRefs",ArrowRightLeft],["admission","admission",BedDouble],["bills","bills",Receipt]];
const SIGNED=new Set(["SIGNED","AMENDED"]);
const flagged=(o?:{interpretation?:string}|null)=>!!o&&/HIGH|LOW|CRITICAL|ABNORMAL/i.test(o.interpretation??"");
/** The drawn status tones (st(): urgent words red, waiting words amber, done words green, the rest blue), from the service's code. */
function tone(code:string){
 const c=code.toUpperCase();
 if(/CRITICAL|URGENT|OVERDUE|HELD|REFUSED|EXPIRED|UNSIGNED|REJECTED|DECLINED/.test(c))return d.urg;
 if(/DRAFT|PENDING|AWAIT|DUE|REQUESTED|REVIEW|ORDERED|IN_PROGRESS|UNPAID|WAIT/.test(c))return d.warn;
 if(/SIGNED|VERIFIED|DONE|COMPLETE|ACTIVE|ACCEPTED|BOOKED|RELEASED|AVAILABLE|DISPENSED|FINAL|PAID|AUTHORI/.test(c))return d.ok;
 return d.rou;
}

/** A card (card(): 16px, the g4 head with its 32px icon tile and title, the action at the right). */
function Card({icon:I,title,action,children,id}:{icon:LucideIcon;title:ReactNode;action?:ReactNode;children:ReactNode;id?:string}){
 return <section className={r.card} aria-labelledby={id}>
  <div className={r.cardHead}><h2 id={id} className={r.cardTitle}><span className={r.cardIcon}><I aria-hidden="true"/></span>{title}</h2>{action}</div>
  {children}
 </section>;
}

export function DrawnPatientRecord({patient,encounter,lang,startPanel,onConsult,onBack:_onBack,onIssueDocument,onRefer,onFollowUp,onOpenReferral}:{
 patient:string;encounter:string|null;lang:Lang;onConsult:()=>void;
 /** Kept for the route; the drawing has no back button on this page (the sidebar and the browser go back). */
 onBack?:()=>void;
 /** Optional hand-overs the route may wire to the drawn document, referral and follow-up flows; without them the drawn form opens and says nothing was saved. */
 startPanel?:"vitals";onIssueDocument?:()=>void;onRefer?:()=>void;onFollowUp?:()=>void;onOpenReferral?:(referralId:string)=>void}){
 const t=WORDS[lang],ids=useId(),me=useCurrentStaff(),staff=useStaffNames();
 useFacilityProfile();
 const c=usePatientRecord(patient,encounter);
 const who=usePatientIdentities([patient])[patient];
 const head=usePrintLetterhead(lang);
 const [tab,setTab]=useState<Tab>("summary"),[panel,setPanel]=useState<Panel>(startPanel??null),[nc,setNc]=useState<string|null>(null),[admitWard,setAdmitWard]=useState(""),[toast,setToast]=useState("");
 const [busy,setBusy]=useState(""),[alerts,setAlerts]=useState<{key:string;title:string;detail:string}[]>([]);
 const [vf,setVf]=useState({temp:"",bp:"",hr:"",rr:"",spo2:"",wt:""}),[vMsg,setVMsg]=useState("");
 const [admitReason,setAdmitReason]=useState(""),[admitSaid,setAdmitSaid]=useState("");
 const [imgReport,setImgReport]=useState<Record<string,{findings:string;impression:string;critical:boolean}|"denied"|"failed"|"loading">>({});
 useEffect(()=>{if(!toast)return;const tm=setTimeout(()=>setToast(""),2600);return()=>clearTimeout(tm);},[toast]);

 /* ---------- facts ---------- */
 const name=who?.name??(who?.loading?t.nameLoading:t.nameUnknown);
 const sx=String(who?.sex??"").toLowerCase();
 const sex=sx==="female"||sx==="f"?t.female:sx==="male"||sx==="m"?t.male:t.sexNotRecorded;
 const age=who?.age??null,mrn=recordNumber(patient)??"—";
 const meta=[sex,age!==null?age+" "+t.years:null,t.mrn+" "+mrn].filter(Boolean).join(" · ");
 const qr=useMemo(()=>{const pl=patientQrPayload(patient);if(!pl)return null;const q=qrcode(0,"M");q.addData(pl);q.make();return q.createDataURL(4,0);},[patient]);
 const view=c.inView;
 const day=(iso:string|null|undefined)=>iso&&Number.isFinite(Date.parse(iso))?(showTime(iso,{part:"date"})===showTime(Date.now(),{part:"date"})?t.today:showTime(iso,{part:"date"})):"—";
 const hm=(iso:string|null|undefined)=>iso&&Number.isFinite(Date.parse(iso))?showTime(iso,{part:"time"}):"—";
 const person=(id:string|null|undefined)=>id?staffName(staff,id,lang):"—";
 const pill=(code:string,label?:string)=><span className={cx(d.pill,tone(code))}>{label??stateLabel(code,lang)}</span>;
 const dash=(why:string=t.whyNotRecorded)=><><span aria-hidden="true">—</span><span className="visually-hidden">{why}</span></>;
 const placement=c.placement.data,admitted=placement&&placement!=="none"?placement:null;
 const admittedDays=admitted?.assignedAt?Math.max(1,Math.floor((Date.now()-Date.parse(admitted.assignedAt))/86400000)+1):null;
 const bill=c.bill.data;
 const money=(minor:number)=>bill&&bill.digits!==null?formatMinor(minor,bill.digits,bill.currency,lang):"—";
 const female=sex===t.female;

 // Vital signs: every reading read for the visits (and the triage readings), latest first.
 const readings=useMemo(()=>{
  const all:Obs[]=[...(c.obs.data??[])];
  for(const o of c.triage.data?.observations??[])all.push({code:o.code,value:String(o.value),unit:o.unit??"",measuredAt:o.takenAt,status:"",interpretation:"",encounter:view??""});
  const seen=new Set<string>();
  return all.filter(o=>{const k=o.code+"|"+o.measuredAt+"|"+o.value;if(seen.has(k))return false;seen.add(k);return true;}).sort((a,b)=>(Date.parse(b.measuredAt)||0)-(Date.parse(a.measuredAt)||0));
 },[c.obs.data,c.triage.data,view]);
 const latestOf=(codes:string[],enc?:string|null)=>readings.find(o=>codes.includes(o.code)&&(!enc||o.encounter===enc))??null;
 const SPO2=["SPO2_ROOM_AIR","SPO2_ON_OXYGEN","SPO2"];
 const vit=(enc?:string|null)=>({temp:latestOf(["BODY_TEMPERATURE"],enc),sbp:latestOf(["BP_SYSTOLIC"],enc),dbp:latestOf(["BP_DIASTOLIC"],enc),hr:latestOf(["HEART_RATE"],enc),
  spo2:latestOf(SPO2,enc),rr:latestOf(["RESPIRATORY_RATE"],enc),wt:latestOf(["BODY_WEIGHT"],enc),pain:latestOf(["PAIN_SCORE"],enc)});
 const last=vit();
 const vitalRows=useMemo(()=>{
  const groups=new Map<string,Obs[]>();
  for(const o of readings){if(o.code==="PAIN_SCORE")continue;const k=o.encounter+"|"+o.measuredAt.slice(0,16);groups.set(k,[...(groups.get(k)??[]),o]);}
  return [...groups.entries()].map(([k,l])=>{const g=(codes:string[])=>l.find(o=>codes.includes(o.code))??null;
   return {k,at:l[0].measuredAt,temp:g(["BODY_TEMPERATURE"]),sbp:g(["BP_SYSTOLIC"]),dbp:g(["BP_DIASTOLIC"]),hr:g(["HEART_RATE"]),spo2:g(SPO2),wt:g(["BODY_WEIGHT"])};});
 },[readings]);
 const vitalsPhase:Phase=c.obs.phase==="ok"||readings.length?"ok":c.obs.phase;

 // Notes, consultations (<HIS>), diagnoses.
 const notes=c.notes.data??[];
 const dxOf=(enc:string)=>(c.dx.data??[]).filter(x=>x.encounter===enc&&x.status==="ACTIVE").map(x=>x.display||x.code).join(", ");
 const signedNote=(enc:string)=>notes.filter(n=>n.encounter===enc&&SIGNED.has(n.status)).sort((a,b)=>(Date.parse(b.signedAt??"")||0)-(Date.parse(a.signedAt??"")||0))[0]??null;
 const visitStart=(enc:string)=>c.visits.data?.find(v=>v.encounterId===enc)?.startedAt??null;
 const encs=[...new Set([...(view?[view]:[]),...(c.visits.data??[]).map(v=>v.encounterId),...notes.map(n=>n.encounter)])];
 const doneEncs=encs.filter(e=>signedNote(e));
 const viewDone=!!view&&doneEncs.includes(view);
 const viewOpen=!!view&&!viewDone&&(notes.some(n=>n.encounter===view)||!!c.queue.data?.startedBy);
 const reasonOf=(enc:string)=>enc===view?c.triage.data?.arrivalReason??"":"";
 const pastOf=(enc:string):Past=>{const n=signedNote(enc);return {date:day(n?.signedAt??visitStart(enc)),reason:reasonOf(enc),dx:dxOf(enc),doctor:person(n?.author),plan:n?.sections.plan??""};};

 // Results: each test of each laboratory order, and each imaging request.
 const lab=c.lab.data??[],img=c.img.data??[];
 const resultRows:Row[]=[
  ...lab.flatMap(o=>o.tests.map(ts=>{const res=(o.results??[]).filter(x=>!x.analyte||x.analyte===ts.code||o.tests.length===1);const first=res[0];
   const value=first?first.value+(first.unit?" "+first.unit:""):"—";const state=res.length?"VERIFIED":o.status||"REQUESTED";
   return {key:o.orderId+ts.code,text:[ts.name,value,day(o.requestedAt),stateLabel(state,lang),""],cells:[ts.name,first&&flagged({interpretation:first.flag})?<b className={r.bad}>{value}</b>:value,day(o.requestedAt),pill(state),
    res.length?<button type="button" className={cx(d.sm,r.rowCtl)} onClick={()=>setPanel({lab:o,test:ts.code})}><Eye aria-hidden="true"/>{t.preview}</button>:null]} as Row;})),
  ...img.map(x=>{const state=x.versionId?(x.critical?"CRITICAL":"VERIFIED"):x.state||"REQUESTED";
   return {key:x.requestId,text:[x.name,"—",day(x.verifiedAt),stateLabel(state,lang),""],cells:[x.name,dash(),day(x.verifiedAt),pill(state),
    x.versionId?<button type="button" className={cx(d.sm,r.rowCtl)} onClick={()=>openImg(x)}><Eye aria-hidden="true"/>{t.preview}</button>:null]} as Row;})];
 const resultsPhase:Phase=c.lab.phase==="ok"||c.img.phase==="ok"?"ok":c.lab.phase==="loading"||c.img.phase==="loading"?"loading":c.lab.phase==="denied"&&c.img.phase==="denied"?"denied":"failed";
 const resultsCols=[{label:t.test},{label:t.result},{label:t.date},{label:t.state},{label:t.preview,action:true}];
 function openImg(x:ImgRow){setPanel({img:x});if(!imgReport[x.requestId]||imgReport[x.requestId]==="failed"){setImgReport(m=>({...m,[x.requestId]:"loading"}));
  void c.readImagingReport(x.requestId).then(v=>setImgReport(m=>({...m,[x.requestId]:v})));}}

 const meds=c.meds.data??[];
 const medRows=(l:MedRow[]):Row[]=>l.map(m=>{const dose=[m.dose,m.freq].filter(Boolean).join(" · ")||"—";
  return {key:m.orderId,text:[m.name,dose,stateLabel(m.status,lang),""],cells:[m.name,dose,pill(m.status),<button key="p" type="button" className={cx(d.sm,r.rowCtl)} onClick={()=>setPanel({rx:m})}><Eye aria-hidden="true"/>{t.preview}</button>]};});
 const medCols=[{label:t.medicine},{label:t.dose},{label:t.state},{label:t.preview,action:true}];
 const problems=useMemo(()=>{const m=new Map<string,{display:string;status:string}>();
  for(const x of c.dx.data??[]){if(/ENTERED_IN_ERROR|REFUTED/i.test(x.status))continue;const k=(x.code||x.display).toLowerCase();if(!m.has(k)||x.status==="ACTIVE")m.set(k,{display:x.display||x.code,status:x.status});}
  return [...m.values()];},[c.dx.data]);
 const problemRows:Row[]=problems.map((x,i)=>({key:String(i),text:[x.display,stateLabel(x.status,lang)],cells:[x.display,pill(x.status)]}));
 const allergyItems=c.allergies.data??[];
 const allergyPills=(big?:boolean)=>c.allergies.phase==="loading"?<span className={cx(d.pill,d.rou)}>{t.allergyLoading}</span>
  :c.allergies.phase!=="ok"?<span className={cx(d.pill,d.warn)}><TriangleAlert aria-hidden="true"/>{t.allergyUnread}</span>
  :!allergyItems.length?<span className={cx(d.pill,d.ok)}><ShieldCheck aria-hidden="true"/>{t.noAllergy}</span>
  :<>{allergyItems.map((a,i)=><span key={i} className={cx(d.pill,d.urg)} style={big?{marginRight:6,marginBottom:6}:undefined}><TriangleAlert aria-hidden="true"/>{t.allergy}: {a.label}{a.reaction?" — "+a.reaction:""}</span>)}</>;

 /* ---------- commands ---------- */
 const why={visit:t.whyNoVisit,doc:t.whyNoDocument,refer:t.whyNoRefer,fu:t.whyNoFollowUp,blood:t.whyNoBlood,retri:t.whyNoRepeatTriage,allergy:t.whyNoAllergyAdd,
  round:t.whyNoWardRound,transfer:t.whyNoTransfer,discharge:t.whyNoDischarge,refOpen:t.whyNoReferralOpen,admitted:t.alreadyAdmitted,statement:t.whyNoStatement};
 void why;
 // Drawn controls with no hospital service yet open their drawn form; its final button says nothing was saved.
 const NC:Partial<Record<keyof typeof why,string>>={retri:"retriage",allergy:"allergy",round:"round",transfer:"transfer",discharge:"discharge",blood:"blood",statement:"statement",fu:"followUp",doc:"sendPatient"};
 const ncKey=(k:keyof typeof why,label:ReactNode)=>k==="visit"?(label===t.admit?"admit":"vitals"):NC[k]??"followUp";
 const off=(k:keyof typeof why,label:ReactNode,cls?:string,icon?:LucideIcon)=>{const I=icon;return <>
  <button type="button" className={cx(d.sm,cls)} aria-haspopup="dialog" onClick={()=>setNc(ncKey(k,label))}>{I&&<I aria-hidden="true"/>}{label}</button></>;};
 async function saveVitals(){
  setVMsg("");
  const num=(s:string)=>s.trim().replace(",",".");
  const field=(key:string)=>VITAL_FIELDS.find(f=>f.key===key)!;
  const out:{code:string;value:string;unit:string}[]=[];
  const check=(raw:string,key:string,label:string,code?:string)=>{const v=num(raw);if(!v)return true;const f=field(key),n=Number(v);
   if(!/^\d{1,3}(\.\d{1,2})?$/.test(v)||n<f.min||n>f.max){setVMsg(fill(t.vitalsOut,{x:label,min:f.min,max:f.max}));return false;}out.push({code:code??f.code,value:v,unit:f.unit});return true;};
  if(!check(vf.temp,"temperature",t.temperatureC))return;
  if(vf.bp.trim()){const m=/^\s*(\d{2,3})\s*\/\s*(\d{2,3})\s*$/.exec(vf.bp);
   if(!m||Number(m[2])>=Number(m[1])){setVMsg(t.vitalsBpShape);return;}
   if(!check(m[1],"systolic",t.bloodPressure)||!check(m[2],"diastolic",t.bloodPressure))return;}
  if(!check(vf.hr,"heartRate",t.pulseField)||!check(vf.rr,"respRate",t.breathingRate)||!check(vf.spo2,"spo2",t.spo2Pct,"SPO2_ROOM_AIR")||!check(vf.wt,"weight",t.weightKg))return;
  if(!out.length){setVMsg(t.vitalsNone);return;}
  setBusy("vitals");
  try{const o=await c.recordVitals(out);
   if(o.kind==="saved"){setVf({temp:"",bp:"",hr:"",rr:"",spo2:"",wt:""});setPanel(null);setToast(fill(t.vitalsSaved,{n:o.n}));return;}
   setVMsg(o.kind==="denied"?t.denied:o.kind==="unknown"?t.vitalsUnknown:o.kind==="partial"?t.vitalsPartial:notSavedMessage({kind:"refused",status:o.status,code:""},lang));
  }finally{setBusy("");}
 }
 async function admit(){
  if(!admitReason.trim()){setAdmitSaid("");setAlerts(a=>[...a.filter(x=>x.key!=="admit"),{key:"admit",title:t.notSaved,detail:t.admitNeedsReason}]);return;}
  setBusy("admit");
  try{const o=await c.admit(admitReason);
   if(o.kind!=="saved"){setAlerts(a=>[...a.filter(x=>x.key!=="admit"),{key:"admit",title:t.notSaved,detail:notSavedMessage(o,lang)}]);return;}
   setAlerts(a=>a.filter(x=>x.key!=="admit"));setAdmitSaid(t.admitSent);
  }finally{setBusy("");}
 }

 /* ---------- banner, strip, action bar, tabs ---------- */
 const statusValue=c.placement.phase==="loading"?t.reading:c.placement.phase!=="ok"?t.notRead:admitted?fill(t.admittedDay,{n:admittedDays??"—"}):t.outpatient;
 const billValue=(minor:number|undefined)=>c.bill.phase==="loading"?t.reading:c.bill.phase!=="ok"||minor===undefined?t.notRead:money(minor);
 const stat=(I:LucideIcon,label:string,value:ReactNode,cls?:string)=><div className={r.stat} key={label}><I aria-hidden="true"/><span><small>{label}</small><b className={cls}>{value}</b></span></div>;
 const banner=<div className={r.banner}>
  <span className={r.face}><User aria-hidden="true"/></span>
  <div><h1 className={r.name}>{name}</h1><div className={r.meta}>{meta}</div></div>
  {allergyPills()}
  {c.queue.data?.urgent&&<span className={cx(d.pill,d.urg)}><TriangleAlert aria-hidden="true"/>{t.urgent}</span>}
  <span className={r.spacer}/>
  {qr&&<img className={r.qr} src={qr} alt={t.qrAlt}/>}
 </div>;
 const strip=<div className={r.strip}><div className={r.stats} style={{gridTemplateColumns:"repeat(5,minmax(0,1fr))"}}>
  {stat(BedDouble,t.status,statusValue,admitted?r.bad:undefined)}
  {stat(Building2,t.ward,admitted?.ward??"—")}
  {stat(Hash,t.bed,admitted?.bed??"—")}
  {stat(Receipt,t.totalBill,billValue(bill?.chargesMinor))}
  {stat(Wallet,t.stillToPay,billValue(bill?.dueMinor),bill?(bill.dueMinor?r.bad:r.good):undefined)}
 </div></div>;
 const act=(key:string,I:LucideIcon,label:string,onClick:(()=>void)|null,whyKey?:keyof typeof why)=><span key={key} style={{display:"contents"}}>
  <button type="button" className={r.act} disabled={!onClick&&whyKey==="admitted"} aria-describedby={!onClick&&whyKey==="admitted"?ids+"a"+key:undefined} aria-haspopup={key==="vitals"||key==="admit"||key==="print"||!onClick?"dialog":undefined}
   onClick={onClick??(whyKey&&whyKey!=="admitted"?()=>setNc(key==="vitals"?"vitals":key==="admit"?"admit":ncKey(whyKey,label)):undefined)}><I aria-hidden="true"/>{label}</button>
  {!onClick&&whyKey==="admitted"&&<span id={ids+"a"+key} className="visually-hidden">{why[whyKey]}</span>}</span>;
 const openAdmit=()=>{setAdmitSaid("");setPanel("admit");};
 const actbar=<div className={r.actbar} role="group" aria-label={t.actions}>
  {act("consult",Stethoscope,t.consult,onConsult)}
  {act("vitals",HeartPulse,t.recordVitals,encounter?()=>{setVMsg("");setPanel("vitals");}:null,"visit")}
  {act("lab",FlaskConical,t.orderLab,onConsult)}
  {act("img",Radiation,t.orderImaging,onConsult)}
  {act("rx",Pill,t.prescribe,onConsult)}
  {act("doc",FileBadge,t.issueDocument,onIssueDocument??null,"doc")}
  {act("ref",ArrowRightLeft,t.refer,onRefer??null,"refer")}
  {act("fu",CalendarPlus,t.followUp,onFollowUp??(()=>setNc("followUp")),"fu")}
  {act("admit",BedDouble,t.admit,admitted?null:encounter?openAdmit:null,admitted?"admitted":"visit")}
  {act("print",Printer,t.printSummary,()=>setPanel("summary"))}
 </div>;
 const tabs=<div className={r.tabs} role="tablist" aria-label={t.tabs}>
  {TABS.map(([k,w,I])=><button key={k} type="button" role="tab" id={ids+"tab-"+k} aria-selected={tab===k} aria-controls={ids+"panel"} className={cx(r.tab,tab===k&&r.tabOn)} onClick={()=>setTab(k)}>
   <I aria-hidden="true"/>{k==="consult"?fill(t.consultations,{n:c.notes.phase==="ok"?doneEncs.length:"…"}):String(t[w])}</button>)}
 </div>;

 /* ---------- tab bodies ---------- */
 const vtiles=(v:ReturnType<typeof vit>)=><div className={r.vtiles}>
  {([[Thermometer,t.temperature,v.temp?.value,v.temp?.unit,flagged(v.temp)],[Activity,t.bloodPressure,v.sbp&&v.dbp?v.sbp.value+"/"+v.dbp.value:null,v.sbp?.unit,flagged(v.sbp)||flagged(v.dbp)],
    [HeartPulse,t.pulse,v.hr?.value,v.hr?.unit,flagged(v.hr)],[Wind,t.oxygen,v.spo2?.value,v.spo2?.unit,flagged(v.spo2)],[Wind,t.breathing,v.rr?.value,v.rr?.unit,flagged(v.rr)],
    [Scale,t.weight,v.wt?.value,v.wt?.unit,flagged(v.wt)]] as [LucideIcon,string,string|null|undefined,string|undefined,boolean][]).map(([I,l,val,u,bad])=>
   <div key={l} className={cx(r.vtile,bad&&r.vtileAlert)}><I aria-hidden="true"/><span><small>{l}</small><b>{val??"—"}</b> {val&&u?<span className={r.vunit}>{u}</span>:null}</span></div>)}
 </div>;
 const vitalCols=[{label:t.time},{label:t.tempC},{label:t.bloodPressure},{label:t.pulse},{label:t.spo2},{label:t.weight}];
 const vitalList=(rows:typeof vitalRows)=>rows.map(x=>{const when=day(x.at)===t.today?fill(t.todayAt,{time:hm(x.at)}):day(x.at);
  const v=(o:Obs|null,suffix="")=>o?o.value+suffix:"—";
  return {key:x.k,firstIcon:null,text:[when,v(x.temp),x.sbp&&x.dbp?x.sbp.value+"/"+x.dbp.value:"—",v(x.hr),v(x.spo2,"%"),v(x.wt," kg")],
   cells:[when,x.temp&&flagged(x.temp)?<b className={r.bad}>{x.temp.value}</b>:v(x.temp),x.sbp&&x.dbp?x.sbp.value+"/"+x.dbp.value:"—",v(x.hr),v(x.spo2,"%"),v(x.wt," kg")]} as Row;});
 const triageRows:[string,string|null][]=[[t.mainComplaint,c.triage.data?.arrivalReason??null],[t.sinceWhen,null],[t.stiffQ,null],[t.takenQ,null],
  ...(female&&age!==null&&age>=12&&age<=55?[[t.pregnantQ,null] as [string,null]]:[]),
  [t.painScore,latestOf(["PAIN_SCORE"],view)?String(latestOf(["PAIN_SCORE"],view)!.value)+" / 10":null],
  [t.acuityGiven,c.queue.data&&(c.queue.data.priorityEn||c.queue.data.priorityFr)?[(lang==="fr"?c.queue.data.priorityFr??c.queue.data.priorityEn:c.queue.data.priorityEn??c.queue.data.priorityFr),c.queue.data.queuedAt?hm(c.queue.data.queuedAt):null].filter(Boolean).join(" · "):null]];
 const triageList=<RecordList t={t} phase={c.triage.phase} cols={[{label:t.questionAsked},{label:t.answer}]}
  rows={triageRows.map(([k,v])=>({key:k,firstIcon:null,text:[k,v??""],cells:[k,v??dash(t.notAsked)]}))}/>;
 const resultsList=(limit?:number)=><>{c.lab.phase!=="ok"&&c.img.phase==="ok"&&<ReadState phase={c.lab.phase} t={t}/>}{c.img.phase!=="ok"&&c.lab.phase==="ok"&&<ReadState phase={c.img.phase} t={t}/>}
  <RecordList t={t} phase={resultsPhase} cols={resultsCols} rows={limit?resultRows.slice(0,limit):resultRows}/></>;
 const problemsList=<RecordList t={t} phase={c.dx.phase} cols={[{label:t.problem},{label:t.status}]} rows={problemRows}/>;
 const allergyBox=c.allergies.phase==="loading"?<ReadState phase="loading" t={t}/>:<div style={{display:"flex",flexWrap:"wrap",gap:6}}>{allergyPills(true)}</div>;

 const consultRows:Row[]=[
  ...(viewOpen&&view?[{key:"open",text:[day(visitStart(view)),reasonOf(view),t.inProgress,person(c.queue.data?.startedBy??notes.find(n=>n.encounter===view)?.author),""],
   cells:[day(visitStart(view)),reasonOf(view)||dash(),pill("IN_PROGRESS",t.inProgress),person(c.queue.data?.startedBy??notes.find(n=>n.encounter===view)?.author),
    <button key="c" type="button" className={cx(d.sm,d.p,r.rowCtl)} onClick={onConsult}><Play aria-hidden="true"/>{t.continue}</button>]} as Row]:[]),
  ...doneEncs.map(e=>{const p=pastOf(e);return {key:e,text:[p.date,p.reason,p.dx,p.doctor,""],cells:[p.date,p.reason||dash(),p.dx||dash(),p.doctor,
   e===view?pill("SIGNED",t.signed):<button key="v" type="button" className={cx(d.sm,r.rowCtl)} onClick={()=>setPanel({past:p})}><Eye aria-hidden="true"/>{t.view}</button>]} as Row;})];
 const docsCard=<Card icon={FileBadge} title={t.documents} id={ids+"docs"} action={onIssueDocument?<button type="button" className={d.sm} onClick={onIssueDocument}><Plus aria-hidden="true"/>{t.newDocument}</button>:off("doc",t.newDocument,undefined,Plus)}>
  <RecordList t={t} cols={[{label:t.document},{label:t.state},{label:t.preview,action:true}]} rows={[]} why={t.whyNoDocuments}/>
 </Card>;
 const refs=c.refs.data??[];
 const steps=(status:string)=>{const s=status.toUpperCase();
  if(s==="REJECTED")return pill("DECLINED",t.declined);
  if(s==="CANCELLED"||s==="WITHDRAWN")return <span className={cx(d.pill,r.trackOff)}>{t.cancelled}</span>;
  if(s==="CLOSED")return pill("DONE",t.closed);
  const n=s==="SENT"?1:s==="ACCEPTED"?3:s==="TRANSFERRED"||s==="ATTENDED"?4:0;
  return <>{t.steps.map((x,i)=><span key={x} className={cx(d.pill,r.track,i<n?d.ok:r.trackOff)}>{i<n&&<Check aria-hidden="true"/>}{x}</span>)}</>;};
 const refsCard=<Card icon={ArrowRightLeft} title={t.referrals} id={ids+"refs"} action={onRefer?<button type="button" className={d.sm} onClick={onRefer}><ArrowRightLeft aria-hidden="true"/>{t.refer}</button>:off("refer",t.refer,undefined,ArrowRightLeft)}>
  {c.refs.phase!=="ok"?<ReadState phase={c.refs.phase} t={t}/>:!refs.length?<small className={d.small}>{t.noReferral}</small>:refs.map(x=><div key={x.id} className={r.ref}>
   <b className={d.n}>{x.to||"—"}</b><small>{day(x.at)} · {x.reason?referralReasonLabel(x.reason,lang):"—"}</small>{steps(x.status)}{" "}
   {onOpenReferral?<button type="button" className={cx(d.sm,r.rowCtl)} onClick={()=>onOpenReferral(x.id)}><ExternalLink aria-hidden="true"/>{t.open}</button>
    :<button type="button" className={cx(d.sm,r.rowCtl)} onClick={onRefer}><ExternalLink aria-hidden="true"/>{t.open}</button>}
  </div>)}
 </Card>;
 const cover=c.cover.phase==="ok"?(c.cover.data!.length?t.insured+" · "+c.cover.data!.join(", "):t.noInsurance):c.cover.phase==="loading"?t.reading:t.notRead;
 const visitRows:Row[]=[...(c.visits.data??[]).map(v=>({key:v.encounterId,text:[day(v.startedAt),t.outpatientVisit,"",stateLabel(v.stage,lang)],
   cells:[day(v.startedAt),t.outpatientVisit,dash(t.whyClinicianUnknown),pill(v.stage)]} as Row)),
  ...(c.appts.data??[]).map(a=>({key:a.id,text:[day(a.startsAt),t.appointment,a.resource,stateLabel(a.status,lang)],cells:[day(a.startsAt),t.appointment+(a.resource?" · "+a.resource:""),dash(t.whyClinicianUnknown),pill(a.status)]} as Row))];

 const body=():ReactNode=>{switch(tab){
  case "summary":return <div className={r.grid2}>
   <Card icon={CalendarClock} title={t.today} id={ids+"s1"} action={<button type="button" className={d.sm} onClick={()=>setTab("triage")}><ClipboardPlus aria-hidden="true"/>{t.triageAnswers}</button>}>
    {c.triage.phase!=="ok"&&c.triage.phase!=="loading"?<ReadState phase={c.triage.phase} t={t}/>:<>
     <b className={r.todayN}>{c.triage.data?.arrivalReason||"—"}</b>
     <small className={d.small}>{[c.triage.data?.observations[0]?fill(t.triageAt,{time:hm(c.triage.data.observations.map(o=>o.takenAt).sort()[0])}):null,
      c.queue.data?(lang==="fr"?c.queue.data.priorityFr??c.queue.data.priorityEn:c.queue.data.priorityEn??c.queue.data.priorityFr):null,
      c.queue.data?.queuedAt&&sinceText(c.queue.data.queuedAt,Date.now(),lang)?fill(t.waitingFor,{x:String(sinceText(c.queue.data.queuedAt,Date.now(),lang)).replace(/ ago$|^il y a /,"")}):null].filter(Boolean).join(" · ")}</small></>}
   </Card>
   <Card icon={TriangleAlert} title={t.allergies} id={ids+"s2"}>{allergyBox}</Card>
   <Card icon={HeartPulse} title={t.latestVitals} id={ids+"s3"} action={<button type="button" className={d.sm} onClick={()=>setTab("vitals")}><Eye aria-hidden="true"/>{t.all}</button>}>
    {vitalsPhase==="ok"?vtiles(last):null}<RecordList t={t} phase={vitalsPhase} cols={vitalCols} rows={vitalList(vitalRows.slice(0,2))}/>
   </Card>
   <Card icon={ClipboardList} title={t.problems} id={ids+"s4"}>{problemsList}</Card>
   <Card icon={ClipboardCheck} title={t.recentResults} id={ids+"s5"} action={<button type="button" className={d.sm} onClick={()=>setTab("results")}><Eye aria-hidden="true"/>{t.all}</button>}>{resultsList(3)}</Card>
   <Card icon={Pill} title={t.currentMeds} id={ids+"s6"} action={<button type="button" className={d.sm} onClick={()=>setTab("orders")}><Eye aria-hidden="true"/>{t.all}</button>}>
    <RecordList t={t} phase={c.meds.phase} cols={medCols} rows={medRows(meds.filter(m=>/ACTIVE|AUTHORI|DISPENS|ORDERED|DRAFT/i.test(m.status)))}/>
   </Card>
  </div>;
  case "triage":return <Card icon={ClipboardPlus} title={t.triageAnswers} id={ids+"t"} action={off("retri",t.repeatTriage,undefined,ClipboardPlus)}>{triageList}</Card>;
  case "consult":return <Card icon={Stethoscope} id={ids+"c"} title={fill(t.consultTitle,{n:doneEncs.length})+(viewOpen?t.inProgressPart:"")}
   action={viewOpen||viewDone?undefined:<button type="button" className={cx(d.sm,d.p)} onClick={onConsult}><Stethoscope aria-hidden="true"/>{t.startConsult}</button>}>
   {c.notes.phase!=="ok"?<ReadState phase={c.notes.phase} t={t}/>:consultRows.length?<RecordList t={t} cols={[{label:t.date},{label:t.reason},{label:t.diagnosis},{label:t.doctor},{label:t.view,action:true}]} rows={consultRows}/>
    :<p className={d.g}>{t.noEarlier}</p>}
  </Card>;
  case "vitals":return <Card icon={HeartPulse} title={t.vitalSigns} id={ids+"v"} action={encounter?<button type="button" className={cx(d.sm,d.p)} aria-haspopup="dialog" onClick={()=>{setVMsg("");setPanel("vitals");}}><HeartPulse aria-hidden="true"/>{t.recordVitals}</button>
    :off("visit",t.recordVitals,d.p,HeartPulse)}>
   {vitalsPhase==="ok"?vtiles(last):null}<RecordList t={t} phase={vitalsPhase} cols={vitalCols} rows={vitalList(vitalRows)}/>
  </Card>;
  case "results":return <Card icon={ClipboardCheck} title={t.resultsTitle} id={ids+"r"}>{resultsList()}</Card>;
  case "orders":return <>
   <Card icon={Pill} title={t.prescriptions} id={ids+"o1"} action={<button type="button" className={cx(d.sm,d.p)} onClick={onConsult}><Pill aria-hidden="true"/>{t.prescribe}</button>}>
    <RecordList t={t} phase={c.meds.phase} cols={medCols} rows={medRows(meds)}/>
   </Card>
   <div className={r.gap}/>
   <Card icon={Send} title={t.order} id={ids+"o2"}>
    <div className={d.f} style={{gap:10,flexWrap:"wrap"}}>
     <button type="button" className={d.sm} onClick={onConsult}><FlaskConical aria-hidden="true"/>{t.labTest}</button>
     <button type="button" className={d.sm} onClick={onConsult}><Radiation aria-hidden="true"/>{t.imaging}</button>
     {off("blood",t.blood,undefined,Droplet)}
    </div>
   </Card></>;
  case "problems":return <div className={r.grid2}>
   <Card icon={ClipboardList} title={t.problems} id={ids+"p1"} action={<button type="button" className={d.sm} onClick={onConsult}><ClipboardList aria-hidden="true"/>{t.addDiagnosis}</button>}>{problemsList}</Card>
   <Card icon={TriangleAlert} title={t.allergies} id={ids+"p2"} action={off("allergy",t.addAllergy,undefined,TriangleAlert)}>{allergyBox}</Card>
  </div>;
  case "notes":return <Card icon={NotebookText} title={t.notes} id={ids+"n"}>
   <RecordList t={t} phase={c.notes.phase} cols={[{label:t.date},{label:t.note},{label:t.author},{label:t.state},{label:t.preview,action:true}]}
    rows={notes.map(n=>({key:n.id,firstIcon:null,text:[day(n.signedAt??visitStart(n.encounter)),n.title,person(n.author),stateLabel(n.status,lang),""],
     cells:[day(n.signedAt??visitStart(n.encounter)),n.title||"—",person(n.author),pill(n.status),<button key="p" type="button" className={cx(d.sm,r.rowCtl)} onClick={()=>setPanel({note:n})}><Eye aria-hidden="true"/>{t.preview}</button>]}))}/>
  </Card>;
  case "visits":return <Card icon={CalendarClock} title={t.visitsTitle} id={ids+"vi"} action={onFollowUp?<button type="button" className={d.sm} onClick={onFollowUp}><CalendarPlus aria-hidden="true"/>{t.bookFollowUp}</button>:off("fu",t.bookFollowUp,undefined,CalendarPlus)}>
   {c.visits.phase!=="ok"&&<ReadState phase={c.visits.phase} t={t}/>}{c.appts.phase!=="ok"&&<ReadState phase={c.appts.phase} t={t}/>}
   {(c.visits.phase==="ok"||c.appts.phase==="ok")&&<RecordList t={t} cols={[{label:t.date},{label:t.visit},{label:t.clinician},{label:t.state}]} rows={visitRows}/>}
  </Card>;
  case "docs":return <div className={r.grid2}>{docsCard}{refsCard}</div>;
  case "admission":return <Card icon={BedDouble} title={t.admission} id={ids+"ad"} action={admitted?<span className={d.f} style={{gap:8}}>{off("round",t.wardRound,undefined,BedDouble)}{off("transfer",t.transfer,undefined,ArrowRightLeft)}{off("discharge",t.discharge,d.p)}</span>
    :encounter?<button type="button" className={cx(d.sm,d.p)} aria-haspopup="dialog" onClick={openAdmit}><BedDouble aria-hidden="true"/>{t.admit}</button>:off("visit",t.admit,d.p,BedDouble)}>
   {c.placement.phase!=="ok"?<ReadState phase={c.placement.phase} t={t}/>:admitted?<>
    <div className={r.stats} style={{gridTemplateColumns:"repeat(4,minmax(0,1fr))"}}>{stat(Building2,t.ward,admitted.ward??"—")}{stat(BedDouble,t.bed,admitted.bed??"—")}
     {stat(CalendarClock,t.admitted,admitted.assignedAt?showTime(admitted.assignedAt,{part:"date"}):"—")}{stat(CircleDashed,t.days,String(admittedDays??"—"))}</div>
    <div className={r.gap12}/>
    <RecordList t={t} cols={[{label:t.item},{label:t.detail}]} rows={[[t.reason],[t.admittingDoctor],[t.nurseInCharge],[t.expectedDischarge]].map(([k])=>({key:k,firstIcon:null,text:[k,""],cells:[k,dash()]}))}/>
   </>:<p className={d.g}>{fill(t.notAdmitted,{name})}</p>}
  </Card>;
  case "bills":return <Card icon={Receipt} title={t.billsTitle} id={ids+"b"} action={c.bill.phase==="ok"?<button type="button" className={cx(d.sm,d.p)} aria-haspopup="dialog" onClick={()=>setPanel("statement")}><Printer aria-hidden="true"/>{t.printStatement}</button>
    :off("statement",t.printStatement,d.p,Printer)}>
   {c.bill.phase!=="ok"?<ReadState phase={c.bill.phase} t={t}/>:<>
    <div className={r.stats} style={{gridTemplateColumns:"repeat(4,minmax(0,1fr))"}}>{stat(Receipt,t.totalCharges,money(bill!.chargesMinor))}{stat(Check,t.paid,money(bill!.paidMinor),r.good)}
     {stat(Wallet,t.stillToPay,money(bill!.dueMinor),bill!.dueMinor?r.bad:r.good)}{stat(Shield,t.insurance,cover)}</div>
    <div className={r.gap12}/>
    <RecordList t={t} cols={[{label:t.date},{label:t.item},{label:t.amount},{label:t.state}]} rows={bill!.lines.map((l,i)=>({key:String(i),firstIcon:null,text:[day(l.date),l.item,money(l.amountMinor),l.paid?t.paid:t.unpaid],
     cells:[day(l.date),l.item||"—",money(l.amountMinor),pill(l.paid?"PAID":"UNPAID",l.paid?t.paid:t.unpaid)]}))}/>
    <small className={r.note}>{t.viewOnly}</small></>}
  </Card>;
 }};

 /* ---------- visit summary (<PRT> visitSummary) ---------- */
 const summary=()=>{
  const vv=vit(view),viewNotes=notes.filter(n=>n.encounter===view);
  const latestNote=viewNotes.find(n=>SIGNED.has(n.status))??viewNotes[0]??null,s=latestNote?.sections??{};
  const viewLab=lab.filter(o=>o.encounter===view),viewImg=img.filter(x=>x.encounter===view),viewMeds=meds.filter(m=>m.encounter===view);
  const ordered=[...viewLab.flatMap(o=>o.tests.map(x=>x.name)),...viewImg.map(x=>x.name)];
  const firstTri=(c.triage.data?.observations??[]).map(o=>o.takenAt).sort()[0];
  const signed=view?signedNote(view):null;
  const steps:[string,string,string][]=[
   ...(view&&visitStart(view)?[[hm(visitStart(view)),t.registered,"—"] as [string,string,string]]:[]),
   ...(c.triage.data?[[hm(firstTri),fill(t.triageEvent,{x:c.triage.data.arrivalReason||"—"}),"—"] as [string,string,string]]:[]),
   ...(c.queue.data?.startedBy||viewNotes.length?[["—",t.consultEvent,person(c.queue.data?.startedBy??viewNotes[0]?.author)] as [string,string,string]]:[]),
   ...(ordered.length?[[hm(viewLab.map(o=>o.requestedAt).sort()[0]),fill(t.requestsSent,{x:ordered.join(", ")}),"—"] as [string,string,string]]:[]),
   ...(viewLab.some(o=>o.results?.length)||viewImg.some(x=>x.versionId)?[[hm(viewImg.map(x=>x.verifiedAt??"").filter(Boolean).sort()[0]),t.resultsReceived,"—"] as [string,string,string]]:[]),
   ...(signed?[[hm(signed.signedAt),t.signedEvent,person(signed.author)] as [string,string,string]]:[])];
  const allergyText=c.allergies.phase!=="ok"?t.notRead:allergyItems.length?allergyItems.map(a=>a.label+(a.reaction?" — "+a.reaction:"")).join(", "):t.noneKnown;
  const statusText=c.placement.phase!=="ok"?t.notRead:admitted?fill(t.admittedPlace,{ward:admitted.ward??"—",bed:admitted.bed??"—"}):t.outpatientShort;
  const active=problems.filter(x=>x.status==="ACTIVE").map(x=>x.display);
  const dxText=view?dxOf(view):"";
  return <Paper t={t} lang={lang} head={head} title={t.summaryPaper} reference={mrn!=="—"?"SUM-"+mrn:null} signLeft={t.doctorSign}
   who={[[t.patient,name],[t.mrn,mrn],[t.statusLabel,statusText],[t.allergyLabel,allergyText],[sex,age!==null?age+" "+t.years:"—"]]} printed={printed}>
   <Sec title={t.stepByStep}>{steps.length?<Tb2 head={[t.time,t.what,t.by]} rows={steps}/>:<None>{t.noneDot}</None>}</Sec>
   <Sec title={t.triageAndVitals}><Tb2 head={[t.complaint,t.since,t.temp,t.bloodPressure,t.pulse,t.spo2,t.weight]} rows={[[c.triage.data?.arrivalReason||"—","—",
    vv.temp?vv.temp.value+" "+vv.temp.unit:"—",vv.sbp&&vv.dbp?vv.sbp.value+"/"+vv.dbp.value:"—",vv.hr?.value??"—",vv.spo2?vv.spo2.value+"%":"—",vv.wt?vv.wt.value+" "+vv.wt.unit:"—"]]}/></Sec>
   <Sec title={t.historyExam}>{s.history||s.examination?<><p>{s.history}</p><p>{s.examination}</p></>:<None>{t.notYetWritten}</None>}</Sec>
   <Sec title={t.dxPlan}>{dxText||s.plan?<><p><b>{dxText}</b></p><p>{s.plan}</p></>:<None>{t.notYetRecorded}</None>}</Sec>
   <Sec title={t.testsScans}>{ordered.length?<Tb2 head={[t.request,t.result]} rows={[...viewLab.flatMap(o=>o.tests.map(x=>{const f=(o.results??[])[0];return [x.name,f?f.value+(f.unit?" "+f.unit:""):t.waiting];})),
    ...viewImg.map(x=>[x.name,x.versionId?stateLabel(x.critical?"CRITICAL":"VERIFIED",lang):t.waiting])]}/>:<None>{t.noneRequested}</None>}</Sec>
   <Sec title={t.medsPrescribed}>{viewMeds.length?<Tb2 head={[t.medicine,t.dose,t.howOften,t.daysCol]} rows={viewMeds.map(m=>[m.name,m.dose||"—",m.freq||"—","—"])}/>:<None>{t.nonePrescribed}</None>}</Sec>
   <Sec title={t.admission}>{admitted?<p>{fill(t.admittedLine,{date:admitted.assignedAt?showTime(admitted.assignedAt,{part:"date"}):"—",ward:admitted.ward??"—",bed:admitted.bed??"—"})}</p>:<None>{c.placement.phase==="ok"?t.notAdmittedDot:t.notRead}</None>}</Sec>
   <Sec title={t.refsDocs}>{refs.length?<Tb2 head={[t.type,t.detail]} rows={refs.map(x=>[t.referral,(x.to||"—")+" · "+day(x.at)])}/>:<None>{t.noneDot}</None>}</Sec>
   <Sec title={t.problemsOnRecord}><p>{c.dx.phase!=="ok"?t.notRead:active.join(", ")||t.noneRecorded}</p></Sec>
  </Paper>;
 };
 /* ---------- statement of account (<PRT> statement) ---------- */
 const statement=()=>{
  if(!bill)return null;
  let bal=0;
  const rows=[...bill.lines].reverse().map(l=>{const pay=l.paid?l.amountMinor:0;bal+=l.amountMinor-pay;return [day(l.date),l.item||"—",money(l.amountMinor),pay?money(pay):"—",money(bal)];});
  return <Paper t={t} lang={lang} head={head} title={t.statementTitle} reference={mrn!=="—"?"STM-"+mrn:null} signLeft={t.cashierSign}
   who={[[t.patient,name],[t.mrn,mrn],[t.statusLabel,admitted?fill(t.admittedPlace,{ward:admitted.ward??"—",bed:admitted.bed??"—"}):t.outpatientShort],[sex,age!==null?age+" "+t.years:"—"]]} printed={printed}>
   <Sec title={t.chargesPayments}><Tb2 head={[t.date,t.item,t.charged,t.paid,t.balance]} rows={rows}/></Sec>
   <Sec title={t.summaryH}><Tb2 head={["",""]} rows={[[t.totalCharges,money(bill.chargesMinor)],[t.totalPaid,money(bill.paidMinor)],[<b key="a">{t.amountToPay}</b>,<b key="b">{money(bill.dueMinor)}</b>],
    [t.insurance,cover+(c.cover.data?.length?t.claimNotDeducted:"")]]}/></Sec>
  </Paper>;
 };

 const printed=fill(t.printedBy,{date:showTime(Date.now(),{part:"date"}),who:person(me)});
 const p=panel&&typeof panel==="object"?panel:null;
 const ir=p&&"img" in p?imgReport[p.img.requestId]:undefined;
 return <div className={cx(d.root,r.page)} data-drawn-record lang={lang}>
  {alerts.length>0&&<CriticalAlerts label={t.notSaved}>{alerts.map(a=><CriticalAlert key={a.key} id={a.key} title={a.title} detail={a.detail}/>)}</CriticalAlerts>}
  {banner}{strip}{actbar}{tabs}
  <div id={ids+"panel"} role="tabpanel" aria-labelledby={ids+"tab-"+tab}>{body()}</div>
  <p className={d.toast} role="status" aria-live="polite">{toast}</p>

  <DrawnSidePanel open={panel==="vitals"} title={t.recordVitalsTitle} closeLabel={t.close} onClose={()=>setPanel(null)}>
   <form className={r.form} onSubmit={e=>{e.preventDefault();void saveVitals();}} noValidate>
    <div><label className={d.label} htmlFor={ids+"vp"}>{t.patient}</label><input id={ids+"vp"} className={d.in} value={name} readOnly/></div>
    {([["temp",t.temperatureC,"decimal"],["bp",t.bloodPressure,"text"],["hr",t.pulseField,"numeric"],["rr",t.breathingRate,"numeric"],["spo2",t.spo2Pct,"numeric"],["wt",t.weightKg,"decimal"]] as [keyof typeof vf,string,"decimal"|"numeric"|"text"][]).map(([k,l,mode])=>
     <div key={k}><label className={d.label} htmlFor={ids+"v"+k}>{l}</label><input id={ids+"v"+k} className={d.in} inputMode={mode} autoComplete="off" value={vf[k]}
      aria-describedby={vMsg?ids+"vmsg":undefined} onChange={e=>setVf(x=>({...x,[k]:e.target.value}))}/></div>)}
    {vMsg&&<p id={ids+"vmsg"} className={cx(d.pill,d.warn,r.said)} role="alert">{vMsg}</p>}
    <button type="submit" className={cx(d.sm,d.p)} disabled={busy==="vitals"} aria-busy={busy==="vitals"||undefined}>{t.saveVitals}</button>
   </form>
  </DrawnSidePanel>

  <DrawnSidePanel open={panel==="admit"} title={t.admitTitle} closeLabel={t.close} onClose={()=>setPanel(null)}>
   <form className={r.form} onSubmit={e=>{e.preventDefault();void admit();}}>
    <div><label className={d.label} htmlFor={ids+"ap"}>{t.patient}</label><input id={ids+"ap"} className={d.in} value={name} readOnly/></div>
    <div><label className={d.label} htmlFor={ids+"aw"}>{t.ward}</label><input id={ids+"aw"} className={d.in} maxLength={128} value={admitWard} onChange={e=>setAdmitWard(e.target.value)}/></div>
    <div><label className={d.label} htmlFor={ids+"ar"}>{t.reason}</label><input id={ids+"ar"} className={d.in} required maxLength={1024} value={admitReason} onChange={e=>setAdmitReason(e.target.value)}/></div>
    <button type="submit" className={cx(d.sm,d.p)} disabled={busy==="admit"||!!admitSaid}>{t.admit}</button>
    {admitSaid&&<p className={cx(d.pill,d.ok,r.said)} role="status">{admitSaid}</p>}
    {admitSaid&&admitWard.trim()&&<p className={cx(d.pill,d.warn,r.said)} data-not-connected>{t.ward}: {NOT_CONNECTED[lang]}</p>}
   </form>
  </DrawnSidePanel>

  {nc&&<NotConnectedForm open form={ncForms(lang)[nc]??ncForms(lang).followUp} patient={name} lang={lang} onClose={()=>setNc(null)}/>}
  <DrawnSidePanel open={panel==="summary"} title={fill(t.summaryPanel,{name})} closeLabel={t.close} onClose={()=>setPanel(null)} width={860}>{panel==="summary"&&summary()}</DrawnSidePanel>
  <DrawnSidePanel open={panel==="statement"} title={fill(t.statementPanel,{name})} closeLabel={t.close} onClose={()=>setPanel(null)} width={860}>{panel==="statement"&&statement()}</DrawnSidePanel>

  <DrawnSidePanel open={!!p} width={720} closeLabel={t.close} onClose={()=>setPanel(null)}
   title={p?("lab" in p?t.labReport:"img" in p?t.imagingReport:"rx" in p?t.rxTitle:"note" in p?p.note.title||t.note:fill(t.pastTitle,{date:p.past.date})):""}>
   {p&&"lab" in p&&<PreviewSheet t={t} lang={lang} head={head} title={t.labReport} patient={name+" · "+t.mrn+" "+mrn}>
    <table className={d.tb}><thead><tr><th>{t.analyte}</th><th>{t.result}</th><th>{t.unit}</th><th>{t.range}</th></tr></thead>
     <tbody>{(p.lab.results??[]).filter(x=>!x.analyte||x.analyte===p.test||p.lab.tests.length===1).map((x,i)=><tr key={i}><td>{x.analyte||p.lab.tests.find(y=>y.code===p.test)?.name}</td>
      <td>{flagged({interpretation:x.flag})?<b className={r.bad}>{x.value}</b>:x.value}</td><td>{x.unit||"—"}</td><td>{x.range||t.fromLab}</td></tr>)}</tbody></table>
   </PreviewSheet>}
   {p&&"img" in p&&<PreviewSheet t={t} lang={lang} head={head} title={t.imagingReport} patient={name+" · "+t.mrn+" "+mrn}>
    {ir==="loading"||ir===undefined?<ReadState phase="loading" t={t}/>:ir==="denied"||ir==="failed"?<ReadState phase={ir} t={t}/>:
     <Tb2 head={[t.item,t.detail]} rows={[[t.study,p.img.name],[t.findings,ir.findings||"—"],[t.conclusion,<>{ir.impression||"—"}{ir.critical&&<> <span className={cx(d.pill,d.urg)}>{t.critical}</span></>}</>]]}/>}
   </PreviewSheet>}
   {p&&"rx" in p&&<PreviewSheet t={t} lang={lang} head={head} title={t.rxTitle} patient={name+" · "+t.mrn+" "+mrn}>
    <Tb2 head={[t.medicine,t.dose,t.howOften,t.state]} rows={[[p.rx.name,[p.rx.dose,p.rx.route].filter(Boolean).join(" · ")||"—",p.rx.freq||"—",stateLabel(p.rx.status,lang)]]}/>
   </PreviewSheet>}
   {p&&"note" in p&&<PreviewSheet t={t} lang={lang} head={head} title={p.note.title||t.note} patient={name+" · "+t.mrn+" "+mrn}>
    <Tb2 head={[t.item,t.detail]} rows={[[t.author,person(p.note.author)],[t.state,stateLabel(p.note.status,lang)],[t.date,day(p.note.signedAt??visitStart(p.note.encounter))],
     ...Object.entries(p.note.sections).filter(([,v])=>v.trim()).map(([k,v])=>[stateLabel(k,lang),v]),...(Object.keys(p.note.sections).length?[]:[[t.note,p.note.body||"—"]])]}/>
   </PreviewSheet>}
   {p&&"past" in p&&<>
    <Tb2 head={[t.item,t.detail]} rows={[[t.patient,name],[t.doctor,p.past.doctor],[t.reason,p.past.reason||"—"],[t.diagnosis,p.past.dx||"—"],[t.planTreatment,p.past.plan||"—"],[t.state,t.signed]]}/>
    <small className={r.note}>{t.signedCannotChange}</small></>}
  </DrawnSidePanel>
 </div>;
}
