"use client";
/**
 * The laboratory role's only frame (owner, 13 Dec 2026: "a total swap"): the drawn page title and line (6-laboratory.html page()), the
 * drawn side panel that holds every step of an order (accept, collect, receive or reject, enter, validate, release, the report and its
 * correction, the critical call, the patient panel, register sample), the drawn toast, and the refusal states. It is the only laboratory screen
 * there is, for the laboratory and for every other role that may open its work area (LabViewer says what the others get beside the drawing).
 * Every read and command still goes through /api/lab/proxy, with one command id per intent, so a retry after a lost answer does not act twice;
 * the laboratory service decides who may do what (second person for receipt and validation, critical acknowledgement).
 */
// The drawing's own sheet first, so this page's overrides come after it.
import {SIGN_IN_AGAIN,stayOpen} from "../../../lib/ui/forget-on-new-person";
import {SavedNotice,useSavedNotice} from "../../ui/SavedNotice";
import "../../drawn/Dw6";
import {createContext,useCallback,useContext,useEffect,useMemo,useRef,useState} from "react";
import {Clock4,QrCode,RotateCw,X} from "lucide-react";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {useFacilityProfile} from "../../../lib/facility-profile";
import {answerLostText,serverMessage,refusedWith} from "../../../lib/clinical/server-message";
import {LOST_CODE} from "../../../lib/answer-lost";
import {bff} from "../../../lib/clinical-bff";
import {uuidV4} from "../../../lib/uuid";
import {LabContext,type Lab} from "../lab-kit";
import {LAB_TEXT,type Lang} from "../lab-text";
import {clearLabTask,takeCriticalNotification,takeLabTask,type LabTask} from "../lab-workflow";
import {handOffActivePatient,takeActivePatient} from "../../../lib/patient-context/active-patient";
import {LAB_PAGE_TEXT,LAB_PAGE_ROUTES,type LabPage} from "../lab-pages-text";
import {LabDrawnPage} from "../LabDrawnPages";
import {ExpectedResultWorklist} from "../ExpectedResultWorklist";
import type {LabFlowPage} from "../lab-drawn-route";
import {CriticalPanel,OrderPanel,PatientPanel,RegisterPanel,Samples,Worklist} from "./LabFlow";
import {LabScanDialog} from "./SidePanel";
import {useKeepFocus} from "./use-keep-focus";
import {pages,f,drawnOverrides} from "../lab-classes";
import {Dw6} from "../../drawn/Dw6";
import {fullAddress} from "../../../lib/patient-context/plain-address.ts";
import {SHELL_SCAN_EVENT} from "../../app-shell/AppShell";

type Blocked=""|"off"|"setup"|"signin"|"denied";
type Step={kind:"order";id:string;reject?:boolean;correct?:boolean;bench?:boolean}|{kind:"critical";id:string}|{kind:"patient";id:string}|{kind:"register"}|null;
/** openOrder options: reject opens the Reject form at once (drawn row button "Reject"), correct the correction form, bench the work on the sample that has arrived. lastId: the id the service gave the last saved command.
 *  followUp: the drawn switch between the results and the awaited results. */
type Steps={openOrder:(id:string,open?:{reject?:boolean;correct?:boolean;bench?:boolean})=>void;openScan:()=>void;lastId:()=>string;followUp:boolean;toggleFollowUp:()=>void;openCritical:(id:string)=>void;openPatient:(id:string)=>void;/** The request panel; the patient (and visit) given here, or handed to this page, is already chosen in it. */openRegister:(who?:{patient:string;encounter?:string|null})=>void;close:()=>void;toast:(m:string)=>void;/** Where the page puts its More button: the end of the heading card. */headSlot:HTMLElement|null;changed:number};
const StepContext=createContext<Steps|null>(null);
export function useSteps():Steps{const x=useContext(StepContext);if(!x)throw new Error("Laboratory steps need LabDrawnScreen");return x;}

const HEAD:Record<Lang,Record<LabFlowPage,[string,string]>>={
 en:{samples:["Samples","From the doctor's request to the sample arriving on the bench."],worklist:["Bench worklist","Samples on the bench, STAT first, then longest waiting."],results:["Results","Validate, release, call critical values and correct a report."]},
 fr:{samples:["Échantillons","De la demande du médecin à l’arrivée de l’échantillon sur la paillasse."],worklist:["Liste de paillasse","Échantillons sur la paillasse, STAT d’abord, puis attente la plus longue."],results:["Résultats","Valider, libérer, signaler les valeurs critiques et corriger un compte rendu."]},
};
const ENTRY:Record<LabFlowPage,LabTask[]>={samples:["M11-S01","M11-S02","M11-S03","M11-S04"],worklist:["M11-S05","M11-S06"],results:["M11-S07","M11-S08","M11-S09"]};
const isFlow=(p:string):p is LabFlowPage=>p==="samples"||p==="worklist"||p==="results";

/** `start="register"`: the address of the laboratory request (M11-S02) opens its panel at once. */
export function LabDrawnScreen({page,start}:{page:LabFlowPage|LabPage;start?:"register"}){
 useFacilityProfile();
 const [lang]=useShellLanguage();const t=LAB_TEXT[lang];
 const [busy,setBusy]=useState(false),[blocked,setBlocked]=useState<Blocked>(""),[problem,setProblem]=useState("");
 const notice=useSavedNotice(),toast=notice.say;
 const [step,setStep]=useState<Step>(null),[changed,setChanged]=useState(0);
 const [followUp,setFollowUp]=useState(false);
 const savedId=useRef("");
 const lastLost=useRef(false),pending=useRef(false),commands=useRef<Record<string,string>>({});
 const opened=useRef(false);
 const refuse=useCallback((status:number,error:string)=>{
  if(error==="module_not_authorized"){setBlocked("off");return true;}
  if(error==="cell_not_integrated"){setBlocked("setup");return true;}
  if(status===401){if(opened.current){stayOpen("","signin");setProblem(SIGN_IN_AGAIN[lang==="fr"?"fr":"en"]);}else{clearLabTask();setBlocked("signin");}return true;}
  if(status===403&&error==="permission_denied"){clearLabTask();setBlocked("denied");return true;}
  return false;
 },[lang]);
 const get=useCallback(async<X,>(route:string,optional=false):Promise<X|null>=>{
  const r=await bff<X>("lab","GET",route);
  if(r.ok){opened.current=true;return r.data;}
  if(!(optional&&r.status===403))refuse(r.status,r.error);
  return null;
 },[refuse]);
 const lineWhy=useRef("");
 const post=useCallback(async(route:string,body:Record<string,unknown>={},how?:{line?:boolean}):Promise<boolean>=>{
  if(pending.current)return false;
  pending.current=true;lastLost.current=false;lineWhy.current="";setBusy(true);setProblem("");
  const intent=route+" "+JSON.stringify(body),commandId=commands.current[intent]??=uuidV4();
  try{
   const r=await bff<unknown>("lab","POST",route,{body:{commandId,...body},idempotencyKey:commandId});
   if(r.ok||(r.status>0&&r.status<500&&r.status!==401))delete commands.current[intent];
   if(r.ok){const id=(r.data as {id?:unknown}|null)?.id;savedId.current=typeof id==="string"?id.toLowerCase():"";
    // One line of several: the panel is keyed on `changed`, so drawing it anew here would empty every other line that was typed. The form reloads when it is done.
    if(!how?.line)setChanged(n=>n+1);return true;}
   lastLost.current=LOST_CODE.test(r.error);
   // A refused action is said beside the page; only a refused read closes it.
   if((r.status===403&&r.error==="permission_denied")||!refuse(r.status,r.error)){const words=refusedWith(t.notSaved+" ",r.error,t.errors[r.error]??serverMessage(r.error,lang));if(how?.line)lineWhy.current=words;else setProblem(words);}
   return false;
  }finally{pending.current=false;setBusy(false);}
 },[refuse,t,lang]);
 const notSavedText=useCallback(()=>lastLost.current?answerLostText(lang):t.notSaved,[t,lang]);
 // While a command is being saved, leaving the page is held back so the answer is not lost.
 useEffect(()=>{
  const hold=(event:MouseEvent)=>{if(pending.current&&(event.target as Element|null)?.closest?.("a[href]")){event.preventDefault();event.stopPropagation();}};
  const unload=(event:BeforeUnloadEvent)=>{if(pending.current){event.preventDefault();event.returnValue="";}};
  document.addEventListener("click",hold,true);window.addEventListener("beforeunload",unload);
  return()=>{document.removeEventListener("click",hold,true);window.removeEventListener("beforeunload",unload);};
 },[]);
 // A drawn confirmation (the drawing has none of its own; a command that cannot be undone still asks once).
 const [ask,setAsk]=useState<{title:string;message:string;ok:string;resolve:(v:boolean)=>void}|null>(null);
 const confirm=useCallback((request:Parameters<Lab["confirm"]>[0])=>new Promise<boolean>(resolve=>setAsk({title:String(request.title??""),message:String(request.message??""),ok:String(request.confirmLabel??""),resolve})),[]);
 const lineProblem=useCallback(()=>lineWhy.current,[]),reload=useCallback(()=>setChanged(n=>n+1),[]);
 const lab=useMemo<Lab>(()=>({lang,t,busy,get,post,lineProblem,reload,notSavedText,confirm,openSettings:()=>window.location.assign(LAB_PAGE_ROUTES.settings)}),[lang,t,busy,get,post,lineProblem,reload,notSavedText,confirm]);
 const [scanOpen,setScanOpen]=useState(false),[headSlot,setHeadSlot]=useState<HTMLElement|null>(null);
 // The patient handed to this page by the page before (chart, list, alert). Kept in memory for the request panel, never in the address.
 const handed=useRef<{patient:string;encounter?:string|null}|null>(null);
 const register=useCallback((who?:{patient:string;encounter?:string|null})=>{const known=who??handed.current;if(known)handOffActivePatient(known);setStep({kind:"register"});},[]);
 const steps=useMemo<Steps>(()=>({openOrder:(id,open)=>setStep({kind:"order",id,...open}),openScan:()=>setScanOpen(true),lastId:()=>savedId.current,followUp,toggleFollowUp:()=>setFollowUp(x=>!x),
  openCritical:id=>setStep({kind:"critical",id}),openPatient:id=>setStep({kind:"patient",id}),
  openRegister:register,close:()=>{setStep(null);setProblem("");},toast,changed,headSlot}),[toast,changed,followUp,headSlot,register]);
 // An order, a critical result or a patient handed over by the dashboard or another page, or an order named in the address, opens once.
 useEffect(()=>{
  if(!isFlow(page))return;
  const query=new URLSearchParams(fullAddress().search),asked=(query.get("order")??"").trim();
  // The dashboard's quick actions: ?register=1 opens the register panel and ?scan=1 the scan panel. These words and an order reference are
  // then taken out of the address, so reloading does not open the panel again and no reference stays in the history or in a shared link.
  const wanted=start==="register"||query.get("register")==="1",scan=query.get("scan")==="1";
  if(["register","scan","order"].some(k=>query.has(k))){for(const k of ["register","scan","order"])query.delete(k);const rest=query.toString();window.history.replaceState(window.history.state,"",fullAddress().pathname+(rest?"?"+rest:""));}
  const task=ENTRY[page].map(x=>takeLabTask(x)).find(Boolean);
  const critical=page==="results"?takeCriticalNotification():null;
  // Read last in the address and once in memory; the request panel then gets the same patient and visit.
  const patient=takeActivePatient();if(patient)handed.current={patient:patient.patient,encounter:patient.encounter||null};
  if(critical)setStep({kind:"critical",id:critical});
  // Pressed on "Enter result" or "Validate": the panel is about the sample that has arrived, also while another one of the order is awaited.
  else if(task?.order)setStep({kind:"order",id:task.order,bench:page!=="samples"});else if(/^[0-9a-f-]{36}$/i.test(asked))setStep({kind:"order",id:asked.toLowerCase(),bench:page!=="samples"});
  else if(wanted)register();else if(patient)setStep({kind:"patient",id:patient.patient});
  if(scan)setScanOpen(true);
 },[page,start,register]);
 // Both boxes keep Tab inside, close with Escape and give the focus back; a confirmation over a step is answered first (Escape means Cancel).
 const stepBox=useRef<HTMLDivElement>(null),askBox=useRef<HTMLDivElement>(null);
 useKeepFocus(!!step,stepBox,()=>{setStep(null);setProblem("");},!!ask||scanOpen);
 useKeepFocus(!!ask,askBox,()=>{ask?.resolve(false);setAsk(null);});
 // Drawn: the follow-up button swaps the whole Results page for the follow-up table, with its own title.
 const awaiting=(page==="results"||page==="samples")&&followUp;
 const [title,sub]=awaiting?(lang==="fr"?["Résultats que j’attends","Chaque analyse demandée reste ici jusqu’à l’arrivée de son compte rendu."]:["Results I am waiting for","Each ordered test stays here until its report arrives."]):isFlow(page)?HEAD[lang][page]:[LAB_PAGE_TEXT[lang].title[page],LAB_PAGE_TEXT[lang].sub[page]];
 const close=()=>{setStep(null);setProblem("");};
 // The drawing's top-bar "Scan barcode" (6-laboratory.html, modal "scan"): on every laboratory page, a scan or a typed sample number opens that order's step.
 const say=(en:string,fr:string)=>lang==="fr"?fr:en;
 // The drawn top bar's QR button (role-nav R15 bar.scanEvent) sends SHELL_SCAN_EVENT; it opens this dialog. Without that bar the button stays in the page title bar.
 const [topScan,setTopScan]=useState(false);
 useEffect(()=>{
  setTopScan(!!document.querySelector("[data-shell-scan]:not([aria-disabled])"));
  const open=()=>setScanOpen(true);
  window.addEventListener(SHELL_SCAN_EVENT,open);return()=>window.removeEventListener(SHELL_SCAN_EVENT,open);
 },[]);
 const scanButton=<button type="button" className={pages.chip} aria-haspopup="dialog" data-lab-scan onClick={()=>setScanOpen(true)}><QrCode aria-hidden="true"/>{say("Scan barcode","Scanner le code-barres")}</button>;
 return <LabContext.Provider value={lab}><StepContext.Provider value={steps}>
  <Dw6 className={drawnOverrides.host}><section className="page cx" lang={lang} data-lab-page={page} aria-busy={busy}>
   <div className={pages.bar} style={{margin:0,alignItems:"flex-start"}}><div><h1 className={drawnOverrides.title}>{title}</h1><div className={f.sub}>{sub}</div></div><span className={pages.spacer}/>
    {!blocked&&!topScan&&scanButton}<div ref={setHeadSlot} data-lab-head-slot/></div>
   <LabScanDialog open={scanOpen} lang={lang} onClose={()=>setScanOpen(false)} onOrder={id=>setStep({kind:"order",id,bench:page!=="samples"})}/>
   {blocked?<div role="alert" className={pages.w+" "+f.wr}><span><b>{t.blocked[blocked][0]}</b> {t.blocked[blocked][1]}</span>
     <button type="button" className={pages.chip} onClick={()=>{setBlocked("");setChanged(n=>n+1);}}><RotateCw aria-hidden="true"/>{t.retry}</button></div>
    :awaiting?<><div className={pages.bar}><button type="button" className={pages.chip} aria-pressed onClick={()=>setFollowUp(false)}><Clock4 aria-hidden="true"/>{LAB_PAGE_TEXT[lang].awaited}</button></div>
      <p className={pages.hint}>{say("This list belongs to the clinician who ordered the test. It stays empty for an account that may not order tests.","Cette liste est celle du clinicien qui a demandé l’analyse. Elle reste vide pour un compte qui ne peut pas demander d’analyses.")}</p></>
    :page==="samples"?<Samples/>:page==="worklist"?<Worklist/>:<LabDrawnPage page={page}/>}
   {step&&<div ref={stepBox} className={f.veil} onClick={e=>{if(e.target===e.currentTarget)close();}}>
    <div className={f.box} role="dialog" aria-modal="true" aria-labelledby="lab-step-title">
     <button type="button" className={f.close} aria-label={lang==="fr"?"Fermer":"Close"} onClick={close} autoFocus><X aria-hidden="true"/></button>
     {step.kind==="order"?<OrderPanel key={step.id+changed} id={step.id} problem={problem} reject={step.reject} correct={step.correct} bench={step.bench}/>:step.kind==="critical"?<CriticalPanel key={step.id+changed} id={step.id} problem={problem}/>
      :step.kind==="patient"?<PatientPanel id={step.id}/>:<RegisterPanel problem={problem}/>}
    </div></div>}
   {ask&&<div ref={askBox} className={f.veil}><div className={f.box} role="alertdialog" aria-modal="true" aria-labelledby="lab-ask-title"><h3 id="lab-ask-title">{ask.title}</h3><div className={f.m}>{ask.message}</div>
    <div className={f.acts}><button type="button" className={pages.chip+" "+pages.chipPrimary} autoFocus onClick={()=>{ask.resolve(true);setAsk(null);}}>{ask.ok}</button>
     <button type="button" className={pages.chip} onClick={()=>{ask.resolve(false);setAsk(null);}}>{lang==="fr"?"Annuler":"Cancel"}</button></div></div></div>}
   {!step&&problem&&<p className={pages.w+" "+f.wr} role="alert">{problem}</p>}
   <SavedNotice notice={notice} className={f.toast}/>
  </section></Dw6>
  {awaiting&&!blocked&&<section aria-label={LAB_PAGE_TEXT[lang].awaited}><ExpectedResultWorklist lang={lang}/></section>}
 </StepContext.Provider></LabContext.Provider>;
}
