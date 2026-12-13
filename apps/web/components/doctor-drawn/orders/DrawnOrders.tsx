"use client";
/**
 * Orders & prescriptions exactly as drawn (2-doctor.html <WRK>/<FLW> "Every order, and how far it has got", <GAP4> header, <DOCX> list and
 * charts): Transfusion, the header with New order, the four "still open" tiles, All / Prescriptions / Laboratory / Imaging / Blood, the list
 * (Patient, Order, Ordered, Progress steps, Open or Result), the two charts, the drawn order panel (steps, reason, Cancel this order,
 * Ask the department, Stop this medicine, View result, Order again, Full record) and the drawn New order panel (Patient, Continue to the
 * consultation, where lab, imaging and prescriptions are ordered). Nothing links to the old order screens: the panels replace them.
 * Reads and commands are in use-orders.ts; drawn actions without a service are on and say plainly that nothing was saved (owner order 14 December 2026).
 */
import {useEffect,useId,useState} from "react";
import {useRouter} from "next/navigation";
import {ArrowRight,CalendarDays,CircleCheck,Circle,CircleStop,Clipboard,Clock,Droplet,Eye,FileText,FlaskConical,Inbox,LayoutGrid,Loader,MessageSquare,
 Package,Pill,Plus,Pointer,Radiation,Repeat,ScanLine,Send,Store,TestTube,TriangleAlert,User,X,type LucideIcon} from "lucide-react";
import d from "../drawing.module.css";
import p from "../results/page.module.css";
import {DrawnSidePanel} from "../DrawnSidePanel";
import {NOT_CONNECTED_LIST,NotYetForm,type NyForm} from "../results/not-yet";
import {Bars,Card,Chart,Disabled,List,Offline,PageHead,ReadLines,Ring,ScreenState,Steps,Tabs,Who,cx,facts,fill,useOnline,type Col,type Lang,type Phase} from "../results/kit";
import {readAllergies,type AllergyLine} from "../results/reads";
import {WORDS,type Words} from "./words";
import {readMyVisits,readRx,reasonCodeOf,useOrders,type OKind,type Order,type Progress,type Visit} from "./use-orders";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {usePatientIdentities,type PatientIdentity} from "../../shared-pickers/pickers";
import {useCurrentStaff} from "../../app-shell/CurrentStaff";
import {CriticalAlert,CriticalAlerts} from "../../dashboards/kit/Kit";
import {notSavedMessage,type Outcome} from "../../consultation/drawer-commands";
import {CLINICAL_WORKSPACE_ROUTE,clinicalWorkspaceSessionBoundary,handoffClinicalWorkspace} from "../../../lib/clinical-notes-and-diagnoses/clinical-workspace-entry";

type Tab="all"|OKind|"blood";
const KIND_ICON:Record<OKind,LucideIcon>={rx:Pill,lab:FlaskConical,img:Radiation};
const STEP_ICONS:Record<OKind,LucideIcon[]>={rx:[Send,Store,Package,CircleCheck],lab:[Send,Inbox,TestTube,FileText],img:[Send,CalendarDays,ScanLine,FileText]};
const SRC:Record<OKind,keyof Words>={rx:"srcRx",lab:"srcLab",img:"srcImg"};

/** resultsHref: where "View result" goes (the drawn results inbox route the caller wires). Without it the button says why it cannot be used. */
export function DrawnOrders({lang:asked,resultsHref}:{lang?:Lang;resultsHref?:string}={}){
 useFacilityProfile();
 const [shell]=useShellLanguage();
 const lang:Lang=asked??(shell==="fr"?"fr":"en"),w=WORDS[lang];
 const me=useCurrentStaff(),online=useOnline();
 const o=useOrders(me);
 const [tab,setTab]=useState<Tab>("all"),[open,setOpen]=useState<string|null>(null),[newOpen,setNewOpen]=useState(false),[toast,setToast]=useState("");
 const [form,setForm]=useState<"transfusion"|null>(null);
 useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(""),2600);return()=>clearTimeout(t);},[toast]);
 const who=usePatientIdentities(o.orders.map(x=>x.patientId));
 const name=(id:string)=>{const x=who[id];return x?.loading?w.loadingName:x?.name??w.nameUnknown;};
 const line=(id:string)=>facts(who[id]?.loading?undefined:who[id],w);
 const kinds:OKind[]=["rx","lab","img"];
 const ready=(k:OKind)=>o.phases[k]==="ready";
 const of=(k:OKind)=>o.orders.filter(x=>x.kind===k);
 const stillOpen=(k:OKind)=>of(k).filter(x=>!x.progress.end&&x.progress.step<3).length;
 const steps=(k:OKind)=>({rx:w.rxSteps,lab:w.labSteps,img:w.imgSteps}[k]);
 const kindWord=(k:OKind)=>({rx:w.rx,lab:w.lab,img:w.img}[k]);
 const progressWord=(x:Order)=>x.progress.end?w[x.progress.end]:steps(x.kind)[Math.max(0,x.progress.step)];
 const inTab=tab==="all"?o.orders:tab==="blood"?[]:of(tab);
 const tabKinds:OKind[]=tab==="all"?kinds:tab==="blood"?[]:[tab];
 const ph=tabKinds.map(k=>[k,o.phases[k]] as [OKind,Phase]);
 const failed=ph.filter(([,x])=>x==="failed"||x==="login"),denied=ph.filter(([,x])=>x==="denied"||x==="off");
 const allPh=kinds.map(k=>o.phases[k]);
 const whole:"reading"|"failed"|"denied"|"login"|null=allPh.every(x=>x==="reading")?"reading":allPh.every(x=>x==="denied")?"denied":allPh.every(x=>x==="login")?"login":allPh.every(x=>x==="failed"||x==="login"||x==="denied")?"failed":null;
 const words=(l:[OKind,Phase][])=>l.map(([k])=>w[SRC[k]] as string).join(", ");
 const ids=useId();
 const pill=(x:Order)=>x.progress.end==="cancelled"||x.progress.end==="stopped"?<span className={cx(d.pill,d.urg)}>{progressWord(x)}</span>
  :x.progress.end?<span className={cx(d.pill,d.warn)}>{progressWord(x)}</span>
  :<Steps steps={STEP_ICONS[x.kind].map((I,i)=>[I,steps(x.kind)[i]] as [LucideIcon,string])} at={x.progress.step} label={progressWord(x)}/>;
 const isResult=(x:Order)=>x.kind!=="rx"&&x.progress.step===3&&!x.progress.end;
 const cols:Col<Order>[]=[
  {key:"pt",label:w.patient,icon:User,primary:true,sort:x=>name(x.patientId),cell:x=><Who name={name(x.patientId)} line={line(x.patientId)}/>},
  {key:"or",label:w.order,icon:Clipboard,sort:x=>x.name,cell:x=>{const I=KIND_ICON[x.kind];return <span className={p.who}><span className={p.kindIcon} aria-hidden="true"><I/></span>
   <span><b className={d.n}>{x.name||({rx:w.rxWhat,lab:w.labWhat,img:w.imgWhat}[x.kind])}</b><small className={d.small}>{kindWord(x.kind)}</small></span></span>;}},
  {key:"at",label:w.ordered,icon:Clock,time:true,sort:x=>Date.parse(x.at??"")||0,cell:x=>x.at?showTime(x.at,{part:"time"}):"—"},
  {key:"pr",label:w.progress,icon:Loader,sort:x=>x.progress.end?-1:x.progress.step,cell:pill},
  {key:"a",label:w.action,icon:Pointer,action:true,cell:x=><button type="button" className={cx(d.sm,d.p,p.rowBtn)} onClick={()=>setOpen(x.key)}
   aria-label={(isResult(x)?w.result:w.open)+": "+(x.name||kindWord(x.kind))+", "+name(x.patientId)}><Eye aria-hidden="true"/>{isResult(x)?w.result:w.open}</button>},
 ];
 const progressRows=(()=>{const m=new Map<string,number>();for(const x of o.orders){const k=progressWord(x);m.set(k,(m.get(k)??0)+1);}return [...m.entries()];})();
 const openOrder=o.orders.find(x=>x.key===open)??null;
 const tile=(k:OKind|"blood",I:LucideIcon,label:string)=><div className={p.tileCard} key={k}><span className={d.ico} aria-hidden="true"><I/></span>
  <span><small className={d.small}>{label}</small>{k==="blood"?<><b aria-describedby={ids+"bt"}>—</b><span id={ids+"bt"} className="visually-hidden">{w.whyBloodTile}</span></>:<b>{ready(k)?stillOpen(k):"—"}</b>}</span></div>;

 return <div className={cx(d.root,p.page)} data-drawn-screen="orders">
  {!online&&<Offline text={w.offline}/>}
  <div className={p.topBar}><Disabled icon={Droplet} label={w.transfusion} why={w.whyTransfusion} onPress={()=>setForm("transfusion")}/></div>
  <PageHead icon={LayoutGrid} title={w.title} line={w.line} id="dor-title"
   actions={<button type="button" className={cx(d.sm,d.p)} onClick={()=>setNewOpen(true)}><Plus aria-hidden="true"/>{w.newOrder}</button>}/>
  {whole?<ScreenState kind={whole} w={w} onRetry={o.reload}/>:<>
   <section className={p.tiles} aria-label={w.tiles}>{tile("rx",Pill,w.rxOpen)}{tile("lab",FlaskConical,w.labOpen)}{tile("img",Radiation,w.imgOpen)}{tile("blood",Droplet,w.bloodOpen)}</section>
   <Tabs label={w.lists} active={tab} onChange={setTab} tabs={[
    {key:"all",label:w.all,icon:LayoutGrid,count:kinds.every(ready)?o.orders.length:undefined},
    {key:"rx",label:w.rx,icon:LayoutGrid,count:ready("rx")?of("rx").length:undefined},
    {key:"lab",label:w.lab,icon:FlaskConical,count:ready("lab")?of("lab").length:undefined},
    {key:"img",label:w.img,icon:LayoutGrid,count:ready("img")?of("img").length:undefined},
    {key:"blood",label:w.blood,icon:Droplet,note:w.whyBlood}]}/>
   <Card icon={LayoutGrid} title={w.list} id="dor-list">
    <ReadLines failed={failed.length?fill(w.readFailed,{x:words(failed)}):null} denied={denied.length?fill(w.readDenied,{x:words(denied)}):null}/>
    {inTab.length?<List caption={w.list} rows={inTab} cols={cols} rowKey={x=>x.key} onRow={x=>setOpen(x.key)}
     text={x=>[name(x.patientId),x.name,kindWord(x.kind),progressWord(x)].join(" ")} w={{search:w.search,showing:w.showing,nothing:w.nothingMatches,page:w.page,sort:w.sort}}/>
     :tab==="blood"?<p className={p.none} data-not-connected>{NOT_CONNECTED_LIST[lang]}</p>
     :!failed.length&&!denied.length&&<p className={p.none}>{w.nothingHere}</p>}
   </Card>
   {kinds.every(ready)&&<div className={p.charts}>
    <Chart icon={Pill} title={w.byKind}><Ring rows={kinds.map(k=>[kindWord(k),of(k).length] as [string,number]).filter(x=>x[1]>0)} label={w.ordersLabel} none={w.chartNone}/></Chart>
    <Chart icon={Loader} title={w.howFar}><Bars rows={progressRows} none={w.chartNone}/></Chart>
   </div>}
  </>}
  <DrawnSidePanel open={!!openOrder} title={openOrder?fill(w.panelTitle,{kind:kindWord(openOrder.kind),name:name(openOrder.patientId)}):""} closeLabel={w.close} onClose={()=>setOpen(null)} width={720}>
   {openOrder&&<OrderPanel key={openOrder.key} order={openOrder} w={w} lang={lang} me={me} who={who[openOrder.patientId]} name={name(openOrder.patientId)} resultsHref={resultsHref}
    cancel={o.cancel} again={o.orderLabAgain} onDone={(msg,close)=>{setToast(msg);if(close)setOpen(null);o.reload();}}/>}
  </DrawnSidePanel>
  <DrawnSidePanel open={newOpen} title={w.newOrder} closeLabel={w.close} onClose={()=>setNewOpen(false)} width={720}>
   {newOpen&&<NewOrder w={w} lang={lang} onToast={setToast}/>}
  </DrawnSidePanel>
  {form&&<NotYetForm open form={orderForms(lang).transfusion} patient={null} lang={lang} onClose={()=>setForm(null)}/>}
  <p className={d.toast} role="status" aria-live="polite">{toast}</p>
 </div>;
}
export default DrawnOrders;

function OrderPanel({order,w,lang,me,who,name,resultsHref,cancel,again,onDone}:{order:Order;w:Words;lang:Lang;me:string|null;who:PatientIdentity|undefined;name:string;resultsHref?:string;
 cancel:ReturnType<typeof useOrders>["cancel"];again:ReturnType<typeof useOrders>["orderLabAgain"];onDone:(msg:string,close:boolean)=>void}){
 const router=useRouter(),ids=useId();
 const [allergy,setAllergy]=useState<AllergyLine|null>(null),[rx,setRx]=useState<{state:"reading"|"failed"}|{state:"ready";version:number;status:string;progress:Progress;at:string|null}>({state:"reading"});
 const [reason,setReason]=useState(""),[busy,setBusy]=useState(""),[alert,setAlert]=useState(""),[attempt,setAttempt]=useState(0),[toast,setToast]=useState(""),[ask,setAsk]=useState(false);
 useEffect(()=>{let live=true;void readAllergies(order.patientId).then(x=>{if(live)setAllergy(x);});return()=>{live=false;};},[order.patientId]);
 useEffect(()=>{if(order.kind!=="rx")return;let live=true;setRx({state:"reading"});void readRx(order.id).then(x=>{if(live)setRx(x?{state:"ready",...x}:{state:"failed"});});return()=>{live=false;};},[order.kind,order.id,attempt]);
 useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(""),2600);return()=>clearTimeout(t);},[toast]);
 const I=KIND_ICON[order.kind];
 const progress=order.kind==="rx"&&rx.state==="ready"?rx.progress:order.progress;
 const status=order.kind==="rx"&&rx.state==="ready"?rx.status:order.status;
 const at=order.kind==="rx"&&rx.state==="ready"?rx.at??order.at:order.at;
 const steps={rx:w.rxSteps,lab:w.labSteps,img:w.imgSteps}[order.kind];
 const mine=!!me&&!!order.by&&me.toLowerCase()===order.by.toLowerCase();
 const ended=progress.end==="cancelled"||progress.end==="stopped";
 const dispensed=order.kind==="rx"&&progress.step===3;
 // What the service would refuse, said before the doctor writes a reason.
 const cancelWhy=order.kind==="rx"?(rx.state!=="ready"?w.whyNoVersion:!["DRAFT","AUTHORIZED","HELD"].includes(status)?w.whyCancelRx:"")
  :order.kind==="lab"?(!["REQUESTED","ACCEPTED"].includes(status)?w.whyCancelLab:"")
  :(order.version===null?w.whyNoVersion:!["REQUESTED","SCHEDULED"].includes(status)?w.whyCancelImg:"");
 const stopWhy=rx.state!=="ready"?w.whyNoVersion:!["AUTHORIZED","HELD"].includes(status)?w.whyStopDone:"";
 const send=async(stop:boolean)=>{
  if(!reason.trim()){setToast(w.needReason);document.getElementById(ids+"oc")?.focus();return;}
  const code=reasonCodeOf(reason);if(!code){setToast(w.needLetters);document.getElementById(ids+"oc")?.focus();return;}
  setBusy("cancel");setAlert("");
  try{const out:Outcome<true>=await cancel(order,code,stop,rx.state==="ready"?rx.version:null);
   if(out.kind==="saved")onDone(stop?w.toastStopped:w.toastCancelled,true);else setAlert(notSavedMessage(out,lang));}
  finally{setBusy("");}
 };
 const orderAgain=async()=>{setBusy("again");setAlert("");try{const out=await again(order);if(out.kind==="saved")onDone(w.toastAgain,true);else setAlert(notSavedMessage(out,lang));}finally{setBusy("");}};
 const allergyPill=!allergy?null:allergy.state==="ok"?<span className={cx(d.pill,d.urg)}><TriangleAlert aria-hidden="true"/>{fill(w.allergy,{x:allergy.items.join(", ")})}</span>
  :allergy.state==="none"?<span className={cx(d.pill,d.ok)}><TriangleAlert aria-hidden="true"/>{w.noAllergy}</span>
  :<span className={cx(d.pill,d.warn)}><TriangleAlert aria-hidden="true"/>{allergy.state==="failed"?w.allergyFailed:w.allergyNotAssessed}</span>;
 return <div data-wbox="">
  <div className={p.hdr}><Who name={name} line={facts(who?.loading?undefined:who,w)}/><span/>{allergyPill}</div>
  <div className={p.what}><b><I aria-hidden="true"/> {order.name||({rx:w.rxWhat,lab:w.labWhat,img:w.imgWhat}[order.kind])}</b>
   <small className={d.small}>{fill(mine?w.orderedByYou:w.orderedAt,{t:at?showTime(at,{part:"time"}):"—"})}</small></div>
  {order.kind==="rx"&&rx.state==="reading"&&<p className={d.g} role="status">{w.readingOrder}</p>}
  {order.kind==="rx"&&rx.state==="failed"&&<p role="alert" className={p.failed}>{w.orderFailed} <button type="button" className={d.sm} onClick={()=>setAttempt(n=>n+1)}>{w.tryAgain}</button></p>}
  <ol className={p.stepPills} aria-label={w.progress}>{steps.map((s,j)=>{const on=!ended&&j<=progress.step;return <li key={s} className={cx(d.pill,on?d.ok:p.stepOff)}>
   {on?<CircleCheck aria-hidden="true"/>:<Circle aria-hidden="true"/>}{s}<span className="visually-hidden">{on?" ✓":""}</span></li>;})}</ol>
  {alert&&<CriticalAlerts label={w.notRecordedTitle}><CriticalAlert id={ids+"al"} title={w.notRecordedTitle} detail={alert}/></CriticalAlerts>}
  {ended?<span className={cx(d.pill,d.urg)}>{progress.end==="stopped"?w.stopped:w.cancelled}</span>
   :progress.step<3||progress.end?<>
    <div className={p.field}><label className={d.label} htmlFor={ids+"oc"}>{w.reasonCancel}</label>
     <input id={ids+"oc"} className={d.in} value={reason} maxLength={200} onChange={e=>setReason(e.target.value)} disabled={!!cancelWhy} aria-describedby={cancelWhy?ids+"cw":undefined}/></div>
    <div className={cx(p.acts,p.actsTop)}>
     <button type="button" className={d.sm} disabled={!!cancelWhy||busy==="cancel"} aria-busy={busy==="cancel"||undefined} aria-describedby={cancelWhy?ids+"cw":undefined} onClick={()=>void send(false)}><X aria-hidden="true"/>{w.cancelOrder}</button>
     {cancelWhy&&<span id={ids+"cw"} className="visually-hidden">{cancelWhy}</span>}
     <Disabled icon={MessageSquare} label={w.askDept} why={w.whyAsk} onPress={()=>setAsk(true)}/>
    </div></>
   :dispensed?<>
    <div className={p.field}><label className={d.label} htmlFor={ids+"oc"}>{w.reasonStop}</label>
     <input id={ids+"oc"} className={d.in} value={reason} maxLength={200} onChange={e=>setReason(e.target.value)} disabled={!!stopWhy} aria-describedby={stopWhy?ids+"sw":undefined}/></div>
    <div className={cx(p.acts,p.actsTop)}>
     <button type="button" className={d.sm} disabled={!!stopWhy||busy==="cancel"} aria-busy={busy==="cancel"||undefined} aria-describedby={stopWhy?ids+"sw":undefined} onClick={()=>void send(true)}><CircleStop aria-hidden="true"/>{w.stopMed}</button>
     {stopWhy&&<span id={ids+"sw"} className="visually-hidden">{stopWhy}</span>}
    </div></>
   :<div className={cx(p.acts,p.actsTop)}>{resultsHref?<button type="button" className={cx(d.sm,d.p)} onClick={()=>router.push(resultsHref)}><Eye aria-hidden="true"/>{w.viewResult}</button>
     :<Disabled icon={Eye} label={w.viewResult} why={w.whyNoResults} className={d.p}/>}</div>}
  <div className={cx(p.acts,p.actsTop)}>
   {order.kind==="lab"?(order.encounterId&&order.testCodes.length?<button type="button" className={d.sm} disabled={busy==="again"} aria-busy={busy==="again"||undefined} onClick={()=>void orderAgain()}><Repeat aria-hidden="true"/>{w.orderAgain}</button>
    :<Disabled icon={Repeat} label={w.orderAgain} why={w.whyAgainNoVisit}/>)
    :<Disabled icon={Repeat} label={w.orderAgain} why={order.kind==="rx"?w.whyAgainRx:w.whyAgainImg}/>}
   <Disabled icon={User} label={w.record} why={w.whyRecord}/>
  </div>
  {ask&&<NotYetForm open form={orderForms(lang).ask} patient={name} lang={lang} onClose={()=>setAsk(false)}/>}
  <p className={d.toast} role="status" aria-live="polite">{toast}</p>
 </div>;
}

/** Drawn New order: the patient, the drawn note, Continue to the consultation. A visit is needed, so the list is the doctor's open visits. */
function NewOrder({w,lang,onToast}:{w:Words;lang:Lang;onToast:(s:string)=>void}){
 const router=useRouter(),ids=useId();
 const [state,setState]=useState<{phase:Phase;visits:Visit[]}>({phase:"reading",visits:[]}),[choice,setChoice]=useState(""),[attempt,setAttempt]=useState(0);
 useEffect(()=>{let live=true;setState({phase:"reading",visits:[]});void readMyVisits().then(x=>{if(live)setState(x);});return()=>{live=false;};},[attempt]);
 const who=usePatientIdentities(state.visits.map(v=>v.patientId));
 const many=(pid:string)=>state.visits.filter(v=>v.patientId===pid).length>1;
 const label=(v:Visit)=>{const x=who[v.patientId];const n=x?.loading?w.loadingName:x?.name??w.nameUnknown;const f=facts(x?.loading?undefined:x,w);
  return [n,f,many(v.patientId)&&v.startedAt?fill(w.visitStarted,{t:showTime(v.startedAt)}):""].filter(Boolean).join(" · ");};
 const why=state.phase==="reading"?w.visitsReading:state.phase==="denied"?w.visitsDenied:state.phase!=="ready"?w.visitsFailed:!state.visits.length?w.noVisit:"";
 const go=()=>{
  const v=state.visits.find(x=>x.encounterId===choice);
  if(!v){onToast(w.choosePatientFirst);document.getElementById(ids+"op")?.focus();return;}
  if(handoffClinicalWorkspace({patient:v.patientId,encounter:v.encounterId},clinicalWorkspaceSessionBoundary()))router.push(CLINICAL_WORKSPACE_ROUTE);
 };
 return <div data-wbox="">
  <div className={p.field}><label className={d.label} htmlFor={ids+"op"}>{w.patientLabel}</label>
   <select id={ids+"op"} className={d.in} value={choice} onChange={e=>setChoice(e.target.value)} aria-describedby={why?ids+"why":undefined}>
    <option value="">{w.choosePatient}</option>{state.visits.map(v=><option key={v.encounterId} value={v.encounterId}>{label(v)}</option>)}</select>
   {why&&<p id={ids+"why"} className={cx(d.small,p.panelNote)} role={state.phase==="failed"||state.phase==="login"?"alert":"status"}>{why}
    {(state.phase==="failed"||state.phase==="login")&&<> <button type="button" className={d.sm} onClick={()=>setAttempt(n=>n+1)}>{w.tryAgain}</button></>}</p>}
  </div>
  <small className={d.small}>{w.newNote}</small>
  <div className={cx(p.acts,p.actsTop)}><button type="button" className={cx(d.sm,d.p)} onClick={go}><ArrowRight aria-hidden="true"/>{w.continue}</button></div>
 </div>;
}

/** The orders page's drawn side forms with no service yet: Request a transfusion, Ask the department. */
function orderForms(lang:Lang):Record<"transfusion"|"ask",NyForm>{
 const fr=lang==="fr";
 return {
  transfusion:{title:fr?"Transfusion sanguine":"Blood transfusion",intro:fr?"Demander, vérifier, transfuser et surveiller le sang":"Request, check, give and monitor blood",
   submit:fr?"Envoyer à la banque de sang":"Send to blood bank",
   fields:[{label:"Patient",required:true},
    {label:fr?"Produit":"Product",kind:"select",options:fr?["Culot globulaire","Sang total","Plaquettes","Plasma"]:["Packed red cells","Whole blood","Platelets","Plasma"],required:true},
    {label:fr?"Unités":"Units",kind:"select",options:["1","2","3","4"],required:true},{label:fr?"Urgence":"Urgency",kind:"select",options:fr?["Routine","Urgent","Urgence vitale"]:["Routine","Urgent","Emergency"]},
    {label:fr?"Hémoglobine g/dL":"Haemoglobin g/dL",kind:"number"},{label:fr?"Pourquoi c’est nécessaire *":"Why it is needed *",kind:"area",required:true},
    {label:fr?"Le patient a consenti après explication des risques":"Patient consented after risks were explained",kind:"check",required:true}]},
  ask:{title:fr?"Demander au service":"Ask the department",submit:fr?"Envoyer la question":"Send the question",
   fields:[{label:fr?"Question":"Question",kind:"area",required:true}]},
 };
}
