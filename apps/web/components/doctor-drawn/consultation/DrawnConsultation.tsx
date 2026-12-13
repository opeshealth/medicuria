"use client";
/**
 * The doctor's consultation exactly as drawn (2-doctor.html <ONE> "the whole consultation on one screen", <JRN> step view, <RES> pause):
 * the patient bar (name, sex · age · MRN · reason, Urgent, the allergy, Full record, Step view), three columns (1 Triage, ✓ Vital signs,
 * ! Safety and background | 2 History and examination, 3 Diagnosis and plan | 4 Prescription, 5 Laboratory, 6 Imaging, 7 Blood, the send bar)
 * and the bottom bar (Notes, Tests, Diagnosis, Prescription; Refer, Document, Follow-up, Admit, Pause, Save draft, Sign and finish).
 * Styled only by the drawing's copied CSS (../drawing.module.css). Every action calls the real services through use-consultation.ts.
 * Drawn actions without a hospital service yet still open and work on screen; their final button shows the bilingual "nothing was saved" notice.
 */
import {useEffect,useId,useMemo,useRef,useState,type ReactNode} from "react";
import {Activity,ArrowRightLeft,BedDouble,CalendarPlus,Check,ChevronDown,ChevronLeft,ChevronRight,Circle,CircleCheck,ClipboardList,ClipboardPlus,Droplet,FileBadge,FlaskConical,HeartPulse,ListOrdered,Pause,Pill,Play,Plus,Printer,Radiation,Save,Scale,Search,Send,ShieldCheck,Signature,Stethoscope,Thermometer,TriangleAlert,User,Wind,X,type LucideIcon} from "lucide-react";
import d from "../drawing.module.css";
import {DrawnSidePanel} from "../DrawnSidePanel";
import {NOT_CONNECTED,NotConnectedForm,ncForms} from "../NotConnectedForm";
import {WORDS,fill,type Lang,type Words} from "./consultation-words";
import {composeBody,readCodeSystems,readConcepts,useConsultation,useFormulary,useImagingCatalog,useLabCatalog,type CatalogItem,type CodeSystem,type LabLine,type Sections,type Visit} from "./use-consultation";
import {usePatientIdentities} from "../../shared-pickers/pickers";
import {useCurrentStaff} from "../../app-shell/CurrentStaff";
import {CriticalAlert,CriticalAlerts} from "../../dashboards/kit/Kit";
import {ICD10_PRESETS} from "../../consultation/ConsultationDrawers";
import {notSavedMessage} from "../../consultation/drawer-commands";
import {notSentText} from "../../../lib/medication/send-to-pharmacy.mjs";
import {newsPointsOf,newsSign} from "../../../lib/triage-news.mjs";
import {protocolQuestions,SCREEN_OUTCOMES} from "../../../lib/imaging/screening";
import {stateLabel} from "../../../lib/clinical/server-message";
import {printElement} from "../../consultation/print-document";
import {PrintLetterhead,usePrintLetterhead} from "../../print/Letterhead";

type Kind="lab"|"img"|"blood"|"rx";
type RxLine={item:CatalogItem;dose:string;unit:[string,string];route:[string,string];freq:[string,string];days:string;qty:string;open:boolean};
const cx=(...c:(string|false|null|undefined)[])=>c.filter(Boolean).join(" ");
const PICK:Record<Kind,LucideIcon>={lab:FlaskConical,img:Radiation,blood:Droplet,rx:Pill};

/** One drawn numbered box (panelbox): the number, the icon, the bold title, an extra at the right, then the body. */
function Box({n,icon:I,title,extra,children,id}:{n:string;icon:LucideIcon;title:string;extra?:ReactNode;children:ReactNode;id?:string}){
 return <section className={d.panelbox} aria-labelledby={id}>
  <div className={d.pbHead}><span className={d.num} aria-hidden="true">{n}</span><span className={d.pbIcon}><I aria-hidden="true"/></span><h2 id={id} className={d.pbTitle}>{title}</h2>{extra}</div>
  {children}
 </section>;
}

/** The drawn search-and-pick: a search box with a scrolling drop-down of groups (All + one chip per group with its chosen count) and options. */
function Picker({kind,t,items,state,chosen,onToggle,disabledWhy}:{kind:Kind;t:Words;items:CatalogItem[];state:"loading"|"ok"|"failed";chosen:string[];onToggle:(it:CatalogItem)=>void;disabledWhy?:string}){
 const [q,setQ]=useState(""),[open,setOpen]=useState(false),[group,setGroup]=useState("");
 const id=useId(),wrap=useRef<HTMLDivElement>(null);
 const I=PICK[kind];
 const ph={lab:t.searchLab,img:t.searchImg,blood:t.searchBlood,rx:t.searchRx}[kind];
 useEffect(()=>{if(!open)return;const close=(e:MouseEvent)=>{if(!wrap.current?.contains(e.target as Node))setOpen(false);};document.addEventListener("mousedown",close);return()=>document.removeEventListener("mousedown",close);},[open]);
 const groups=[...new Set(items.map(i=>i.group))];
 const find=q.trim().toLowerCase(),sel=find?"":group;
 const shown=groups.filter(g=>!sel||g===sel).map(g=>[g,items.filter(i=>i.group===g&&(i.name+" "+g).toLowerCase().includes(find))] as const).filter(([,l])=>l.length);
 return <div className={d.picker} ref={wrap} onKeyDown={e=>{if(e.key==="Escape")setOpen(false);}}>
  <span className={d.pickIcon}><I aria-hidden="true"/></span>
  <input className={cx(d.in,d.pickInput)} placeholder={ph} aria-label={ph} autoComplete="off" role="combobox" aria-expanded={open} aria-controls={id}
   disabled={!!disabledWhy} aria-describedby={disabledWhy?id+"-why":undefined} value={q} onChange={e=>{setQ(e.target.value);setOpen(true);}} onFocus={()=>setOpen(true)}/>
  <span className={d.pickChevron}><ChevronDown aria-hidden="true"/></span>
  {disabledWhy&&<span id={id+"-why"} className="visually-hidden">{disabledWhy}</span>}
  {open&&!disabledWhy&&<div className={d.drop} id={id} role="listbox" aria-multiselectable="true" aria-label={ph}>
   <div className={d.dropBar}>
    <button type="button" className={cx(d.gbtn,sel===""&&d.gbtnOn)} aria-pressed={sel===""} onClick={()=>{setGroup("");setQ("");}}>{t.all}</button>
    {groups.map(g=>{const n=items.filter(i=>i.group===g&&chosen.includes(i.key)).length;return <button key={g} type="button" className={cx(d.gbtn,sel===g&&d.gbtnOn)} aria-pressed={sel===g} onClick={()=>{setGroup(g);setQ("");}}>{g}{n?` (${n})`:""}</button>;})}
   </div>
   {state==="loading"&&<div className={d.dropNone}>…</div>}
   {state==="failed"&&<div className={d.dropNone} role="status">{t.catalogFailed}</div>}
   {state==="ok"&&!items.length&&<div className={d.dropNone} role="status">{t.catalogEmpty}</div>}
   {state==="ok"&&items.length>0&&(shown.length?shown.map(([g,l])=><div key={g} role="group" aria-label={g}><div className={d.dropGroup} aria-hidden="true">{g}</div>
    {l.map(i=>{const on=chosen.includes(i.key);return <button key={i.key} type="button" role="option" aria-selected={on} className={cx(d.opt,on&&d.optOn)} onClick={()=>onToggle(i)}>
     <I aria-hidden="true"/><span className={d.optName}>{i.name}</span>{on?<Check aria-hidden="true"/>:<Plus aria-hidden="true"/>}</button>;})}</div>)
    :<div className={d.dropNone}>{t.nothing}</div>)}
  </div>}
 </div>;
}

/** A coded value chosen from the hospital's published code systems: the list, then the value (same reads as the prescribing form). */
function Coded({label,lang,value,onChange,systems}:{label:string;lang:Lang;value:[string,string];onChange:(v:[string,string])=>void;systems:CodeSystem[]|null}){
 const [concepts,setConcepts]=useState<{code:string;displayEn:string;displayFr:string|null}[]|null>(null);
 const sys=systems?.find(s=>s.systemUri===value[0])??null,id=useId();
 useEffect(()=>{let live=true;setConcepts(null);if(sys)void readConcepts(sys.id).then(c=>{if(live)setConcepts(c??[]);});return()=>{live=false;};},[sys?.id]);// eslint-disable-line react-hooks/exhaustive-deps
 return <div><label htmlFor={id}>{label}</label>
  <div style={{display:"flex",gap:4}}>
   <select className={d.in} aria-label={label+" — "+WORDS[lang].list} value={value[0]} onChange={e=>onChange([e.target.value,""])}><option value="">{WORDS[lang].list}</option>{systems?.map(s=><option key={s.id} value={s.systemUri}>{s.name}</option>)}</select>
   <select id={id} className={d.in} value={value[1]} disabled={!sys} onChange={e=>onChange([value[0],e.target.value])}><option value="">{WORDS[lang].choose}</option>
    {concepts?.map(c=><option key={c.code} value={c.code}>{lang==="fr"&&c.displayFr?c.displayFr:c.displayEn}</option>)}</select>
  </div></div>;
}

export function DrawnConsultation({visit,lang,urgent,reason,onPause,onAttendNext,onFinished,onRecord,onRefer,onDocument,onRecordVitals}:{visit:Visit;lang:Lang;urgent?:boolean;reason?:string|null;
 onPause:()=>void;onAttendNext:()=>Promise<string|null>;onFinished?:()=>void;onRecord:()=>void;onRefer:()=>void;onDocument:()=>void;onRecordVitals:()=>void}){
 const t=WORDS[lang],me=useCurrentStaff();
 const c=useConsultation(visit,me);
 const who=usePatientIdentities([visit.patient])[visit.patient];
 const lab=useLabCatalog(lang),imgCat=useImagingCatalog(lang),rxCat=useFormulary();
 const [systems,setSystems]=useState<CodeSystem[]|null>(null);
 useEffect(()=>{void readCodeSystems().then(setSystems);},[]);
 const head=usePrintLetterhead(lang);

 const [f,setF]=useState<Sections>({history:"",examination:"",plan:"",assessment:""});
 const [q,setQ]=useState(""),[units,setUnits]=useState("1");
 const [labSel,setLabSel]=useState<CatalogItem[]>([]),[imgSel,setImgSel]=useState<CatalogItem[]>([]),[rx,setRx]=useState<RxLine[]>([]);
 const [screen,setScreen]=useState<{outcome:string;answers:Record<string,string>}>({outcome:"",answers:{}});
 const [adding,setAdding]=useState(false),[busy,setBusy]=useState(""),[toast,setToast]=useState(""),[alerts,setAlerts]=useState<{key:string;title:string;detail:string}[]>([]);
 const [mode,setMode]=useState<"one"|"steps">("one"),[step,setStep]=useState(0);
 const [panel,setPanel]=useState<null|"admit"|{result:LabLine}>(null),[admitReason,setAdmitReason]=useState(""),[admitSaid,setAdmitSaid]=useState("");
 const [nc,setNc]=useState<null|"followUp">(null),[bloodSel,setBloodSel]=useState<CatalogItem[]>([]),[admitWard,setAdmitWard]=useState("");
 const bloodItems=useMemo<CatalogItem[]>(()=>ncForms(lang).blood.fields[0].options!.map(n=>({key:n,name:n,group:t.blood,raw:{}})),[lang,t.blood]);
 const [done,setDone]=useState<null|{signed:boolean;rx:boolean}>(null),[nextWhy,setNextWhy]=useState("");
 const seeded=useRef("");
 // The saved draft of this visit fills the drawn fields once (reload keeps what was written).
 useEffect(()=>{if(c.note&&seeded.current!==c.note.id){seeded.current=c.note.id;setF(c.note.sections);}},[c.note]);
 useEffect(()=>{if(c.signedNote&&!done)setDone({signed:true,rx:c.rxSent.length>0});},[c.signedNote]);// eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>{if(!toast)return;const tm=setTimeout(()=>setToast(""),2600);return()=>clearTimeout(tm);},[toast]);
 const resultsPanelRef=useRef<HTMLDivElement>(null);

 const name=who?.name??"—";
 const sex=who?.sex==="female"||who?.sex==="F"?t.female:who?.sex==="male"||who?.sex==="M"?t.male:t.sexNotRecorded;
 const female=sex===t.female,age=who?.age??null;
 const triage=typeof c.triage==="object"&&c.triage?c.triage:null;
 const complaint=reason??triage?.arrivalReason??null;
 const meta=[sex,age!==null?age+" "+t.years:null,t.mrn+" —",complaint].filter(Boolean).join(" · ");
 const latest=useMemo(()=>{const m:Record<string,{code:string;value:string|number;unit:string|null;takenAt:string}>={};
  for(const o of triage?.observations??[]){const k=newsSign(o.code);if(!m[k]||Date.parse(o.takenAt)>=Date.parse(m[k].takenAt))m[k]=o;}return m;},[triage]);
 const obs=(code:string)=>latest[newsSign(code)]??null;
 const dxOptions=ICD10_PRESETS.map(p=>p.code+" "+(lang==="fr"?p.fr:p.en));
 const dxValue=f.assessment&&dxOptions.includes(f.assessment)?f.assessment:"";
 const sentLab=Array.isArray(c.lab)?c.lab:[],sentImg=Array.isArray(c.img)?c.img:[];
 const anySent=sentLab.length+sentImg.length>0;
 const picking=!anySent||adding;
 const chosenCount=labSel.length+imgSel.length+bloodSel.length;
 const withResult=[...sentLab.filter(l=>l.results.length),...sentImg.filter(i=>i.versionId)];
 const unacked=sentLab.some(l=>l.results.length&&l.reportId&&!l.acknowledged)||sentImg.some(i=>i.versionId&&!i.acknowledged);
 const progress=[!!(f.history.trim()||f.examination.trim()),anySent,!!dxValue,rx.length>0||c.rxSent.length>0];
 const ids=useId();
 const say=(o:Parameters<typeof notSavedMessage>[0])=>setAlerts(a=>[...a.filter(x=>x.key!=="save"),{key:"save",title:t.notSaved,detail:notSavedMessage(o,lang)}]);

 async function saveDraft(silent=false):Promise<boolean>{
  const o=await c.saveNote(f,composeBody(f,{history:t.historyLabel,examination:t.examLabel,assessment:t.diagnosis,plan:t.plan}));
  if(o.kind!=="saved"){say(o);return false;}
  setAlerts(a=>a.filter(x=>x.key!=="save"));if(!silent)setToast(t.draftSaved);return true;
 }
 async function sendRequests(){
  if(!chosenCount){setToast(t.toastChoose);return;}
  if(imgSel.length&&!q.trim()){setToast(t.toastQuestion);return;}
  setBusy("send");
  try{
   if(bloodSel.length){setBloodSel([]);setToast(NOT_CONNECTED[lang]);if(!labSel.length&&!imgSel.length)return;}
   if(labSel.length){const o=await c.orderLab(labSel.map(l=>l.key));if(o.kind!=="saved"){say(o);return;}setLabSel([]);}
   for(const it of imgSel){
    const o=await c.orderImaging(it.raw,it.name,q,screen);
    if(o.kind!=="saved"){say(o);return;}
    setImgSel(s=>s.filter(x=>x.key!==it.key));
   }
   setQ("");setScreen({outcome:"",answers:{}});setAdding(false);await c.readResults();
  }finally{setBusy("");}
 }
 async function acknowledge(){setBusy("ack");try{if(!(await c.acknowledge()))setAlerts(a=>[...a,{key:"ack"+Date.now(),title:t.notSaved,detail:t.resultsFailed}]);}finally{setBusy("");}}
 async function signAndFinish(){
  if(!dxValue){setToast(t.toastDx);return;}
  if(!f.history.trim()&&!f.examination.trim()){setToast(t.toastWrite);return;}
  if(unacked){setToast(t.toastAck);return;}
  if(chosenCount){setToast(t.toastSendFirst);return;}
  const noDose=rx.find(r=>!r.dose.trim()||!r.unit[1]||!r.route[1]||!r.freq[1]||!r.qty.trim());
  if(noDose){setToast(fill(t.toastDose,{x:noDose.item.name}));setRx(l=>l.map(r=>r===noDose?{...r,open:true}:r));return;}
  setBusy("sign");
  try{
   if(!(await saveDraft(true)))return;
   // Prescriptions go to the pharmacy; the medication service checks allergy, interactions and dose and may hold one back.
   for(const r of rx){
    const res=await c.prescribe({formularyEntryId:r.item.key,formularyVersion:Number(r.item.raw.versionNo),priority:"routine",
     dose:{value:r.dose.trim(),unitSystem:r.unit[0],unitCode:r.unit[1]},route:{system:r.route[0],code:r.route[1]},frequency:{system:r.freq[0],code:r.freq[1]},asNeeded:false,
     dispenseQuantity:{value:r.qty.trim(),unitSystem:r.unit[0],unitCode:r.unit[1]},indicationText:(dxValue+(r.days.trim()?" — "+r.days.trim()+" "+t.days.toLowerCase():"")).slice(0,390)});
    if(res.kind==="failed"){setAlerts(a=>[...a,{key:"rx"+r.item.key,title:t.rxAlert+": "+r.item.name,detail:notSavedMessage(res.outcome,lang)}]);return;}
    if(res.kind==="held"){setAlerts(a=>[...a,{key:"rx"+r.item.key,title:t.rxAlert+": "+r.item.name,detail:notSentText(res.reason,lang==="fr")}]);setRx(l=>l.filter(x=>x!==r));return;}
    setRx(l=>l.filter(x=>x!==r));
   }
   const [code,...rest]=dxValue.split(" ");
   if(!(c.dx??[]).some(x=>x.code===code&&x.status==="ACTIVE")){const o=await c.recordDx(code,rest.join(" "));if(o.kind!=="saved"){say(o);return;}}
   const s=c.note?await c.sign(c.note.id,c.note.status):{signed:false};
   if(visit.ticketId){const fin=await c.finish(visit.ticketId);
    if(fin==="failed"){setAlerts(a=>[...a,{key:"finish",title:t.notSaved,detail:t.finishFailed}]);return;}}
   setDone({signed:s.signed,rx:rx.length>0||c.rxSent.length>0});onFinished?.();
  }finally{setBusy("");}
 }
 async function pause(){setBusy("pause");try{if(await saveDraft(true))onPause();}finally{setBusy("");}}
 async function next(){setBusy("next");try{const w=await onAttendNext();if(w)setNextWhy(w);}finally{setBusy("");}}
 async function admit(){
  if(!admitReason.trim())return;
  setBusy("admit");try{const o=await c.admit(admitReason);if(o.kind!=="saved"){say(o);return;}setAdmitSaid(t.admitSent);}finally{setBusy("");}
 }

 if(c.phase!=="ready")return <div className={d.root} data-drawn-consultation data-visit-status={c.phase}>
  <p className={d.small} role={c.phase==="loading"?"status":"alert"}>{c.phase==="loading"?t.loading:c.phase==="login"?t.login:c.phase==="denied"?t.denied:t.unavailable}</p>
  {c.phase==="unavailable"&&<button type="button" className={d.sm} onClick={c.retry}>{t.retry}</button>}
  {c.phase==="login"&&<a className={d.sm} href="/login">{t.signIn}</a>}
 </div>;

 const allergyPills=c.allergies.state==="failed"?<span className={cx(d.pill,d.warn)}><TriangleAlert aria-hidden="true"/>{t.allergyUnread}</span>
  :c.allergies.state==="ok"&&!c.allergies.items.length?<span className={cx(d.pill,d.ok)}><ShieldCheck aria-hidden="true"/>{t.noAllergy}</span>
  :c.allergies.items.map(a=><span key={a.label} className={cx(d.pill,d.urg)}><TriangleAlert aria-hidden="true"/>{t.allergy}: {a.label}</span>);
 const headBar=<div className={d.head}>
  <span className={d.avatar}><User aria-hidden="true"/></span>
  <div><h1 className={d.who} style={{display:"inline"}}>{name}</h1> <span className={d.meta}>{meta}</span></div>
  {urgent&&<span className={cx(d.pill,d.urg)}><TriangleAlert aria-hidden="true"/>{t.urgent}</span>}
  {allergyPills}
  <span className={d.spacer}/>
  <button type="button" className={d.sm} onClick={()=>{void saveDraft(true);onRecord();}}><User aria-hidden="true"/>{t.fullRecord}</button>
  <button type="button" className={d.sm} onClick={()=>setMode(m=>m==="one"?"steps":"one")} aria-pressed={mode==="steps"}><ListOrdered aria-hidden="true"/>{mode==="one"?t.stepView:t.onePage}</button>
 </div>;
 const triageRows:[string,string|null][]=[[t.complaint,complaint],[t.since,null],[t.stiff,null],[t.medicineTaken,null],...(female&&age!==null&&age>=12&&age<=55?[[t.pregnant,null] as [string,null]]:[]),
  [t.pain,obs("PAIN_SCORE")?String(obs("PAIN_SCORE")!.value)+" / 10":null]];
 const triageBox=<Box n="1" icon={ClipboardPlus} title={t.triage} id={ids+"tri"}>
  {triageRows.map(([k,v])=><div key={k} className={d.kv}><span className={d.g}>{k}</span>{v?<b>{v}</b>:<b><span aria-hidden="true">—</span><span className="visually-hidden">{t.notAsked}</span></b>}</div>)}
 </Box>;
 const bp=obs("BP_SYSTOLIC")&&obs("BP_DIASTOLIC")?obs("BP_SYSTOLIC")!.value+"/"+obs("BP_DIASTOLIC")!.value:null;
 const vit:[LucideIcon,string,string|null,boolean][]=[
  [Thermometer,t.temp,obs("BODY_TEMPERATURE")?obs("BODY_TEMPERATURE")!.value+" °C":null,!!obs("BODY_TEMPERATURE")&&newsPointsOf("BODY_TEMPERATURE",obs("BODY_TEMPERATURE")!.value)>0],
  [HeartPulse,t.bp,bp,!!obs("BP_SYSTOLIC")&&newsPointsOf("BP_SYSTOLIC",obs("BP_SYSTOLIC")!.value)>0],
  [Activity,t.pulse,obs("HEART_RATE")?String(obs("HEART_RATE")!.value):null,!!obs("HEART_RATE")&&newsPointsOf("HEART_RATE",obs("HEART_RATE")!.value)>0],
  [Activity,t.spo2,obs("SPO2")?obs("SPO2")!.value+"%":null,!!obs("SPO2")&&newsPointsOf(obs("SPO2")!.code,obs("SPO2")!.value)>0],
  [Wind,t.breaths,obs("RESPIRATORY_RATE")?String(obs("RESPIRATORY_RATE")!.value):null,!!obs("RESPIRATORY_RATE")&&newsPointsOf("RESPIRATORY_RATE",obs("RESPIRATORY_RATE")!.value)>0],
  [Scale,t.weight,obs("BODY_WEIGHT")?obs("BODY_WEIGHT")!.value+" kg":null,false]];
 const vitalsBox=<Box n="✓" icon={HeartPulse} title={t.vitals} id={ids+"vit"} extra={<><button type="button" className={d.recordLink} onClick={()=>{void saveDraft(true);onRecordVitals();}}><Plus aria-hidden="true"/> {t.record}</button></>}>
  <div className={d.vit}>{vit.map(([I,l,v,bad])=><div key={l} className={cx(d.vtile,bad&&d.vtileAlert)}><I aria-hidden="true"/><span className={d.vlab}>{l}<b>{v??"—"}</b></span></div>)}</div>
 </Box>;
 const safetyBox=<Box n="!" icon={TriangleAlert} title={t.safety} id={ids+"saf"}>
  <div style={{display:"flex",flexWrap:"wrap",gap:6,marginBottom:6}}>{allergyPills}</div>
  <div className={d.background}>{(c.dx??[]).filter(x=>x.status==="ACTIVE").map(x=>x.display||x.code).join(", ")||"—"}</div>
 </Box>;
 const ta=(k:keyof Sections,ph:string,cls:string)=><textarea className={cx(d.in,d.ta,cls)} placeholder={ph} aria-label={ph} value={f[k]} maxLength={4096}
  onChange={e=>setF(x=>({...x,[k]:e.target.value}))} onBlur={()=>{if(f[k]!==(c.note?.sections[k]??""))void saveDraft(true);}}/>;
 const historyBox=<Box n="2" icon={Stethoscope} title={t.history} id={ids+"his"}>{ta("history",t.historyPh,"")}{ta("examination",t.examPh,"")}</Box>;
 const dxBox=<Box n="3" icon={ClipboardList} title={t.dxPlan} id={ids+"dx"}>
  <select className={cx(d.in,d.dx)} aria-label={t.diagnosis} value={dxValue} onChange={e=>setF(x=>({...x,assessment:e.target.value}))}>
   <option value="">{t.dxPh}</option>{dxOptions.map(o=><option key={o} value={o}>{o}</option>)}</select>
  {ta("plan",t.planPh,d.taPlan)}
 </Box>;
 const count=(n:number)=>n?<span className={d.count}>{fill(t.chosen,{n})}</span>:undefined;
 const rxBox=<Box n="4" icon={Pill} title={t.prescription} id={ids+"rx"} extra={count(rx.length)}>
  <Picker kind="rx" t={t} items={rxCat.items} state={rxCat.state} chosen={rx.map(r=>r.item.key)}
   onToggle={it=>setRx(l=>l.some(r=>r.item.key===it.key)?l.filter(r=>r.item.key!==it.key):[...l,{item:it,dose:"",unit:["",""],route:["",""],freq:["",""],days:"",qty:"",open:true}])}/>
  {alerts.some(a=>a.key.startsWith("rx"))&&<CriticalAlerts label={t.rxAlert}>{alerts.filter(a=>a.key.startsWith("rx")).map(a=><CriticalAlert key={a.key} id={a.key} title={a.title} detail={a.detail}/>)}</CriticalAlerts>}
  {c.rxSent.map(o=><div key={o.orderId} className={d.chosenRow}><Pill aria-hidden="true"/><b className={d.chosenName}>{o.name||"—"}</b><span className={d.doseLine}>{stateLabel(o.status,lang)}</span></div>)}
  {rx.map(r=><div key={r.item.key}>
   <div className={d.chosenRow}><Pill aria-hidden="true"/><b className={d.chosenName}>{r.item.name}</b>
    <button type="button" className={d.doseLine} aria-expanded={r.open} onClick={()=>setRx(l=>l.map(x=>x===r?{...x,open:!x.open}:x))}>
     {r.dose&&r.unit[1]&&r.freq[1]?`${r.dose} ${r.unit[1]} · ${r.freq[1]}${r.days?" · "+r.days+" "+t.days.toLowerCase():""}`:t.setDose}</button>
    <button type="button" className={d.rowX} aria-label={fill(t.remove,{x:r.item.name})} onClick={()=>setRx(l=>l.filter(x=>x!==r))}><X aria-hidden="true"/></button></div>
   {r.open&&<div className={d.doseEdit}>
    <div><label>{t.dose}<input className={d.in} inputMode="decimal" value={r.dose} onChange={e=>setRx(l=>l.map(x=>x===r?{...x,dose:e.target.value}:x))}/></label></div>
    <Coded label={t.unit} lang={lang} systems={systems} value={r.unit} onChange={v=>setRx(l=>l.map(x=>x===r?{...x,unit:v}:x))}/>
    <Coded label={t.route} lang={lang} systems={systems} value={r.route} onChange={v=>setRx(l=>l.map(x=>x===r?{...x,route:v}:x))}/>
    <Coded label={t.often} lang={lang} systems={systems} value={r.freq} onChange={v=>setRx(l=>l.map(x=>x===r?{...x,freq:v}:x))}/>
    <div><label>{t.days}<input className={d.in} inputMode="numeric" value={r.days} onChange={e=>setRx(l=>l.map(x=>x===r?{...x,days:e.target.value}:x))}/></label></div>
    <div><label>{t.quantity}<input className={d.in} inputMode="decimal" value={r.qty} onChange={e=>setRx(l=>l.map(x=>x===r?{...x,qty:e.target.value}:x))}/></label></div>
   </div>}
  </div>)}
 </Box>;
 const resultState=(l:LabLine)=>l.results.length?<><b className={cx(d.resultState,/HIGH|LOW|CRIT|ABN|POS|^H$|^L$|^A$/i.test(l.results[0].flag)?d.resultBad:d.resultGood)}>{l.results[0].value}{l.results[0].unit?" "+l.results[0].unit:""}</b>
   <button type="button" className={cx(d.sm,d.view)} onClick={()=>setPanel({result:l})}>{t.view}</button></>
  :<span className={cx(d.pill,d.warn,d.requested)}>{t.requested}</span>;
 const sentLabList=sentLab.length?sentLab.map(l=><div key={l.orderId+l.testCode} className={d.chosenRow}><FlaskConical aria-hidden="true"/><span className={d.chosenName}>{l.name||c.names[l.testCode]||l.testCode}</span>{resultState(l)}</div>)
  :<div className={d.none}>{t.noneOrdered}</div>;
 const sentImgList=sentImg.length?sentImg.map(i=><div key={i.requestId} className={d.chosenRow}><Radiation aria-hidden="true"/><span className={d.chosenName}>{i.name}</span>
   {i.versionId?<b className={cx(d.resultState,i.critical?d.resultBad:d.resultGood)}>{stateLabel(i.critical?"CRITICAL":"FINAL",lang)}</b>:<span className={cx(d.pill,d.warn,d.requested)}>{t.requested}</span>}</div>)
  :<div className={d.none}>{t.noneOrdered}</div>;
 const chosenRows=(sel:CatalogItem[],set:(f:(s:CatalogItem[])=>CatalogItem[])=>void,I:LucideIcon)=>sel.map(v=><div key={v.key} className={d.chosenRow}><I aria-hidden="true"/><span className={d.chosenName}>{v.name}</span>
  <button type="button" className={d.rowX} aria-label={fill(t.remove,{x:v.name})} onClick={()=>set(s=>s.filter(x=>x.key!==v.key))}><X aria-hidden="true"/></button></div>);
 const toggle=(set:(f:(s:CatalogItem[])=>CatalogItem[])=>void)=>(it:CatalogItem)=>set(s=>s.some(x=>x.key===it.key)?s.filter(x=>x.key!==it.key):[...s,it]);
 const questions=imgSel.flatMap(it=>protocolQuestions(imgCat.protocols?.[String(it.raw.modalityCode)],lang));
 const labBox=<Box n="5" icon={FlaskConical} title={t.laboratory} id={ids+"lab"} extra={count(labSel.length)}>
  {picking?<><Picker kind="lab" t={t} items={lab.items} state={lab.state} chosen={labSel.map(x=>x.key)} onToggle={toggle(setLabSel)}/>{chosenRows(labSel,setLabSel,FlaskConical)}</>:sentLabList}
  {picking&&anySent&&sentLabList}
 </Box>;
 const imgBox=<Box n="6" icon={Radiation} title={t.imaging} id={ids+"img"} extra={count(imgSel.length)}>
  {picking?<><Picker kind="img" t={t} items={imgCat.items} state={imgCat.state} chosen={imgSel.map(x=>x.key)} onToggle={toggle(setImgSel)}/>{chosenRows(imgSel,setImgSel,Radiation)}
   {imgSel.length>0&&<textarea className={cx(d.in,d.ta,d.taQ)} placeholder={t.question} aria-label={t.question} value={q} onChange={e=>setQ(e.target.value)}/>}
   {/* AGENTS 5: the approved safety screening of the modality must be answered before an imaging request is sent (W3-02). */}
   {questions.map(qq=><label key={qq.code} className={d.units}>{qq.label}<input className={d.in} style={{width:"auto",flex:1}} value={screen.answers[qq.code]??""} onChange={e=>setScreen(s=>({...s,answers:{...s.answers,[qq.code]:e.target.value}}))}/></label>)}
   {imgSel.length>0&&<label className={d.units}>{lang==="fr"?"Résultat du dépistage de sécurité":"Safety screening outcome"}<select className={d.in} style={{width:"auto",flex:1,height:28}} value={screen.outcome} onChange={e=>setScreen(s=>({...s,outcome:e.target.value}))}>
    <option value="">{t.choose}</option>{SCREEN_OUTCOMES.map(o=><option key={o} value={o}>{stateLabel(o,lang)}</option>)}</select></label>}
  </>:sentImgList}
  {picking&&anySent&&sentImgList}
 </Box>;
 const bloodBox=<Box n="7" icon={Droplet} title={t.blood} id={ids+"blood"}>
  <Picker kind="blood" t={t} items={bloodItems} state="ok" chosen={bloodSel.map(x=>x.key)} onToggle={toggle(setBloodSel)}/>{chosenRows(bloodSel,setBloodSel,Droplet)}
 </Box>;
 const sendBar=picking?<button type="button" className={cx(d.sm,d.p,d.sendAll)} disabled={busy==="send"} aria-busy={busy==="send"||undefined} onClick={()=>void sendRequests()}><Send aria-hidden="true"/>
   {chosenCount?fill(chosenCount>1?t.sendNs:t.sendN,{n:chosenCount}):t.send}</button>
  :<div className={d.sentBar}>{withResult.length>0&&(unacked?<button type="button" className={cx(d.sm,d.p)} disabled={busy==="ack"} onClick={()=>void acknowledge()}>{t.ack}</button>
    :<span className={cx(d.pill,d.ok)}><Check aria-hidden="true"/>{t.reviewed}</span>)}
   <button type="button" className={d.sm} onClick={()=>setAdding(true)}>{t.more}</button></div>;
 const progressPills=[t.notes,t.tests,t.diagnosis,t.prescription].map((x,i)=><span key={x} className={cx(d.pill,progress[i]?d.progDone:d.progTodo)}>{progress[i]?<CircleCheck aria-hidden="true"/>:<Circle aria-hidden="true"/>}{x}
  <span className="visually-hidden">{progress[i]?" ✓":""}</span></span>);
 const nextBtn=<><button type="button" className={cx(d.sm,d.p,d.sign)} disabled={busy==="next"} aria-describedby={nextWhy?ids+"next":undefined} onClick={()=>void next()}><Play aria-hidden="true"/>{t.attendNext}</button>
  {nextWhy&&<span id={ids+"next"} role="status" className="visually-hidden">{nextWhy}</span>}</>;
 const actions=<>
  <button type="button" className={d.sm} disabled={!!busy} onClick={()=>void saveDraft(true).then(()=>onRefer())}><ArrowRightLeft aria-hidden="true"/>{t.refer}</button><button type="button" className={d.sm} disabled={!!busy} onClick={()=>void saveDraft(true).then(()=>onDocument())}><FileBadge aria-hidden="true"/>{t.document}</button><button type="button" className={d.sm} aria-haspopup="dialog" onClick={()=>setNc("followUp")}><CalendarPlus aria-hidden="true"/>{t.followUp}</button>
  <button type="button" className={d.sm} aria-haspopup="dialog" onClick={()=>{setAdmitSaid("");setPanel("admit");}}><BedDouble aria-hidden="true"/>{t.admit}</button>
  {!done&&<button type="button" className={d.sm} disabled={!!busy} onClick={()=>void pause()}><Pause aria-hidden="true"/>{t.pause}</button>}
  <button type="button" className={d.sm} disabled={!!busy||!!done} onClick={()=>void saveDraft()}><Save aria-hidden="true"/>{t.saveDraft}</button>
 </>;
 const finishedPill=done&&<span className={cx(d.pill,d.ok)} role="status"><Check aria-hidden="true"/>{done.signed?(done.rx?t.signed:t.signedNoRx):(lang==="fr"?"Terminé. La note attend la relecture d’un second clinicien avant votre signature.":"Finished. The note waits for a second clinician's review before you can sign it.")}</span>;
 const bottom=<div className={d.bar}>
  {done?finishedPill:progressPills}<span className={d.spacer}/>{actions}
  {done?nextBtn:<button type="button" className={cx(d.sm,d.p,d.sign)} disabled={busy==="sign"} aria-busy={busy==="sign"||undefined} onClick={()=>void signAndFinish()}><Signature aria-hidden="true"/>{t.signFinish}</button>}
 </div>;
 const otherAlerts=alerts.filter(a=>!a.key.startsWith("rx"));

 /* ---------- step view (<JRN>) ---------- */
 const stepBody=()=>{
  if(step===0)return <div className={d.grid2}>{triageBox}{vitalsBox}</div>;
  if(step===1)return <div className={d.stepCard}><h3>{t.history}</h3><div className={d.grid2}>{ta("history",t.historyLabel,"")}{ta("examination",t.examLabel,"")}</div><small className={d.small}>{t.savedAsType}</small></div>;
  if(step===2)return <><div className={d.grid3}>{labBox}{imgBox}{bloodBox}</div>
   <div className={d.right}><button type="button" className={d.sm} onClick={()=>{setLabSel([]);setImgSel([]);setStep(4);}}><FlaskConical aria-hidden="true"/>{t.noTests}</button>{picking&&sendBar}</div></>;
  if(step===3)return <div className={d.stepCard} ref={resultsPanelRef}><h3>{t.results}</h3>
   {!anySent?<small className={d.small}>{t.noTestsVisit}</small>:<>
    {!unacked&&withResult.length>0&&<div className={cx(d.pill,d.ok)} style={{marginBottom:10}}><Check aria-hidden="true"/>{t.reviewedByYou}</div>}
    <table className={d.tb}><thead><tr><th>{t.request}</th><th>{t.result}</th><th>{t.state}</th><th><span className="visually-hidden">{t.preview}</span></th></tr></thead>
     <tbody>{sentLab.map(l=><tr key={l.orderId+l.testCode}><td>{l.name||c.names[l.testCode]||l.testCode}</td><td>{l.results[0]?.value??"—"}</td><td>{stateLabel(l.results.length?"VERIFIED":l.status||"REQUESTED",lang)}</td>
      <td>{l.results.length>0&&<button type="button" className={cx(d.sm,d.view)} onClick={()=>setPanel({result:l})}>{t.preview}</button>}</td></tr>)}
      {sentImg.map(i=><tr key={i.requestId}><td>{i.name}</td><td>—</td><td>{stateLabel(i.versionId?"VERIFIED":i.state||"REQUESTED",lang)}</td><td/></tr>)}</tbody></table>
    {unacked&&<div className={d.right}><button type="button" className={cx(d.sm,d.p)} disabled={busy==="ack"} onClick={()=>void acknowledge()}>{t.ackAll}</button></div>}</>}
  </div>;
  if(step===4)return <div className={d.grid2}>{dxBox}{rxBox}</div>;
  const rows:[string,string][]=[[t.historyExam,(f.history||"—")+" / "+(f.examination||"—")],[t.testsPart,[...sentLab.map(l=>l.name||c.names[l.testCode]||l.testCode),...sentImg.map(i=>i.name)].join(", ")||t.none],
   [t.diagnosis,dxValue||"—"],[t.prescription,[...c.rxSent.map(o=>o.name),...rx.map(r=>r.item.name)].join(", ")||t.none],[t.plan,f.plan||"—"]];
  return <div className={d.stepCard}><h3>{done?t.finished:t.checkSign}</h3>
   <table className={d.tb}><thead><tr><th>{t.part}</th><th>{t.willSign}</th></tr></thead><tbody>{rows.map(r=><tr key={r[0]}><td>{r[0]}</td><td>{r[1]}</td></tr>)}</tbody></table>
   {done?<div className={d.right}>{finishedPill}{nextBtn}</div>
    :<div className={d.right}><button type="button" className={cx(d.sm,d.p,d.sign)} disabled={busy==="sign"} onClick={()=>void signAndFinish()}><Signature aria-hidden="true"/>{t.signFinish}</button></div>}
  </div>;
 };

 return <div className={d.root} data-drawn-consultation lang={lang}>
  {otherAlerts.length>0&&<CriticalAlerts label={t.notSaved}>{otherAlerts.map(a=><CriticalAlert key={a.key} id={a.key} title={a.title} detail={a.detail}/>)}</CriticalAlerts>}
  {mode==="one"?<div className={d.onepage} data-onepage>
   {headBar}
   <div className={d.cols}>
    <div className={d.col}>{triageBox}{vitalsBox}{safetyBox}</div>
    <div className={d.col}>{historyBox}{dxBox}</div>
    <div className={d.col}>{rxBox}{labBox}{imgBox}{bloodBox}{sendBar}</div>
   </div>
   {bottom}
  </div>:<div data-steps>
   {headBar}
   <ol className={d.steps} aria-label={t.stepView}>{t.steps.map((x,i)=><li key={x} style={{listStyle:"none"}}>
    <button type="button" className={cx(d.sm,d.step,i===step&&d.p,i<step&&d.stepDone)} style={{width:"100%"}} aria-current={i===step?"step":undefined} onClick={()=>setStep(i)}>
     {i<step?<Check aria-hidden="true"/>:<b aria-hidden="true">{i+1}</b>}{x}</button></li>)}</ol>
   {stepBody()}
   <div className={d.ends}>{step?<button type="button" className={d.sm} onClick={()=>setStep(step-1)}><ChevronLeft aria-hidden="true"/>{t.back}</button>:<span/>}
    <span className={d.f} style={{gap:10}}><button type="button" className={d.sm} disabled={!!busy||!!done} onClick={()=>void saveDraft()}><Save aria-hidden="true"/>{t.saveDraft}</button>
     {!done&&<button type="button" className={d.sm} disabled={!!busy} onClick={()=>void pause()}><Pause aria-hidden="true"/>{t.pauseNext}</button>}
     {step<5&&<button type="button" className={cx(d.sm,d.p)} onClick={()=>setStep(step+1)}>{fill(t.next,{x:t.steps[step+1]})}<ChevronRight aria-hidden="true"/></button>}</span></div>
  </div>}
  <p className={d.toast} role="status" aria-live="polite">{toast}</p>

  <DrawnSidePanel open={panel==="admit"} title={t.admitTitle} closeLabel={t.close} onClose={()=>setPanel(null)}>
   <form onSubmit={e=>{e.preventDefault();void admit();}}>
    <label className={d.label} htmlFor={ids+"ap"}>{t.patient}</label><input id={ids+"ap"} className={d.in} value={name} readOnly style={{marginBottom:12}}/>
    <label className={d.label} htmlFor={ids+"aw"}>{t.ward}</label><input id={ids+"aw"} className={d.in} maxLength={128} value={admitWard} onChange={e=>setAdmitWard(e.target.value)} style={{marginBottom:12}}/>
    <label className={d.label} htmlFor={ids+"ar"}>{t.reason}</label><input id={ids+"ar"} className={d.in} required maxLength={1024} value={admitReason} onChange={e=>setAdmitReason(e.target.value)} style={{marginBottom:12}}/>
    <button type="submit" className={cx(d.sm,d.p)} disabled={busy==="admit"||!!admitSaid}>{t.admitSend}</button>
    {admitSaid&&<p className={cx(d.pill,d.ok)} role="status" style={{marginTop:12,height:"auto",whiteSpace:"normal",padding:8}}>{admitSaid}</p>}
    {admitSaid&&admitWard.trim()&&<p className={cx(d.pill,d.warn)} data-not-connected style={{marginTop:8,height:"auto",whiteSpace:"normal",padding:8}}>{t.ward}: {NOT_CONNECTED[lang]}</p>}
   </form>
  </DrawnSidePanel>

  <NotConnectedForm open={nc==="followUp"} form={ncForms(lang).followUp} patient={name} lang={lang} onClose={()=>setNc(null)}/>

  <DrawnSidePanel open={!!panel&&typeof panel==="object"} title={t.previewTitle} closeLabel={t.close} onClose={()=>setPanel(null)} width={720}>
   {panel&&typeof panel==="object"&&<ResultPreview line={panel.result} t={t} lang={lang} head={head} patient={name}
    onReviewed={async()=>{await acknowledge();setPanel(null);}} onPrescribe={()=>{setPanel(null);setMode("one");}}
    onRepeat={()=>{const it=lab.items.find(i=>i.key===panel.result.testCode);if(it){setAdding(true);setLabSel(s=>s.some(x=>x.key===it.key)?s:[...s,it]);}setPanel(null);}}
    onNote={()=>{setPanel(null);setMode("one");}} onRecord={()=>{setPanel(null);onRecord();}}/>}
  </DrawnSidePanel>
 </div>;
}

/** The drawn result preview: letterhead, "Laboratory result report", the table, then "What you can do". */
function ResultPreview({line,t,lang,head,patient,onReviewed,onPrescribe,onRepeat,onNote,onRecord}:{line:LabLine;t:Words;lang:Lang;head:ReturnType<typeof usePrintLetterhead>;patient:string;
 onReviewed:()=>void;onPrescribe:()=>void;onRepeat:()=>void;onNote:()=>void;onRecord:()=>void}){
 const sheet=useRef<HTMLDivElement>(null);
 return <>
  <div className={d.sheet} ref={sheet}>
   <PrintLetterhead model={head} lang={lang}/>
   <p className={d.sheetTitle}>{t.labReport}</p>
   <p className={d.small} style={{textAlign:"center",marginBottom:10}}>{patient}</p>
   <table className={d.tb}><thead><tr><th>{t.analyte}</th><th>{t.result}</th><th>{t.unitCol}</th><th>{t.range}</th></tr></thead>
    <tbody>{line.results.map((r,i)=><tr key={i}><td>{r.analyte}</td><td>{r.value}</td><td>{r.unit||"—"}</td><td>{r.range||t.fromLab}</td></tr>)}</tbody></table>
  </div>
  <h3 className={d.h2} style={{fontSize:15,marginBottom:6}}>{t.whatYouCan}</h3>
  <div className={d.acts}>
   <button type="button" className={cx(d.sm,d.p)} disabled={line.acknowledged||!line.reportId} onClick={onReviewed}>{t.markReviewed}</button>
   <button type="button" className={d.sm} onClick={onPrescribe}>{t.prescribe}</button>
   <button type="button" className={d.sm} onClick={onRepeat}>{t.repeat}</button>
   <button type="button" className={d.sm} onClick={onNote}>{t.writeNote}</button>
   <button type="button" className={d.sm} onClick={onRecord}>{t.openRecord}</button>
   <button type="button" className={d.sm} onClick={()=>{if(sheet.current)printElement(sheet.current,t.labReport,lang);}}><Printer aria-hidden="true"/>{t.print}</button>
  </div>
 </>;
}
