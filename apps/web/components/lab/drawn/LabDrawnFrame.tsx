"use client";
/**
 * The laboratory role's only frame (owner, 13 Dec 2026: "a total swap"): the drawn page title and line (6-laboratory.html page()), the
 * drawn side panel that holds every step of an order (accept, collect, receive or reject, enter, validate, release, the report and its
 * correction, the critical call, the patient panel, register sample), the drawn toast, and the refusal states. It replaces the older laboratory workbench
 * for the laboratory: no older laboratory screen, tab or panel is rendered under it.
 * Every read and command still goes through /api/lab/proxy, with one command id per intent, so a retry after a lost answer does not act twice;
 * the laboratory service decides who may do what (second person for receipt and validation, critical acknowledgement).
 */
import {createContext,useCallback,useContext,useEffect,useMemo,useRef,useState} from "react";
import {QrCode,RotateCw,ScanLine,X} from "lucide-react";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {useFacilityProfile} from "../../../lib/facility-profile";
import {serverMessage} from "../../../lib/clinical/server-message";
import {bff} from "../../../lib/clinical-bff";
import {uuidV4} from "../../../lib/uuid";
import {LabContext,type Lab} from "../lab-kit";
import {LAB_TEXT,type Lang} from "../lab-text";
import {clearLabTask,takeCriticalNotification,takeLabTask,type LabTask} from "../lab-workflow";
import {LAB_PAGE_TEXT,LAB_PAGE_ROUTES,type LabPage} from "../lab-pages-text";
import {LabDrawnPage} from "../LabDrawnPages";
import {ExpectedResultWorklist} from "../ExpectedResultWorklist";
import type {LabFlowPage} from "../lab-drawn-route";
import {CriticalPanel,OrderPanel,PatientPanel,RegisterPanel,Samples,Worklist} from "./LabFlow";
import {pages,f,drawnOverrides} from "../lab-classes";
import {Dw6} from "../../drawn/Dw6";
import {SHELL_SCAN_EVENT} from "../../app-shell/AppShell";

type Blocked=""|"off"|"setup"|"signin"|"denied";
type Step={kind:"order";id:string}|{kind:"critical";id:string}|{kind:"patient";id:string}|{kind:"register"}|null;
type Steps={openOrder:(id:string)=>void;openCritical:(id:string)=>void;openPatient:(id:string)=>void;openRegister:()=>void;close:()=>void;toast:(m:string)=>void;changed:number};
const StepContext=createContext<Steps|null>(null);
export function useSteps():Steps{const x=useContext(StepContext);if(!x)throw new Error("Laboratory steps need LabDrawnScreen");return x;}

const HEAD:Record<Lang,Record<LabFlowPage,[string,string]>>={
 en:{samples:["Samples","From the doctor's request to the sample arriving on the bench."],worklist:["Bench worklist","Samples on the bench, STAT first, then longest waiting."],results:["Results","Validate, release, call critical values and correct a report."]},
 fr:{samples:["Échantillons","De la demande du médecin à l’arrivée de l’échantillon sur la paillasse."],worklist:["Liste de paillasse","Échantillons sur la paillasse, STAT d’abord, puis attente la plus longue."],results:["Résultats","Valider, libérer, signaler les valeurs critiques et corriger un compte rendu."]},
};
const ENTRY:Record<LabFlowPage,LabTask[]>={samples:["M11-S01","M11-S02","M11-S03","M11-S04"],worklist:["M11-S05","M11-S06"],results:["M11-S07","M11-S08","M11-S09"]};
const isFlow=(p:string):p is LabFlowPage=>p==="samples"||p==="worklist"||p==="results";

export function LabDrawnScreen({page}:{page:LabFlowPage|LabPage}){
 useFacilityProfile();
 const [lang]=useShellLanguage();const t=LAB_TEXT[lang];
 const [busy,setBusy]=useState(false),[blocked,setBlocked]=useState<Blocked>(""),[problem,setProblem]=useState(""),[toastText,setToastText]=useState("");
 const [step,setStep]=useState<Step>(null),[changed,setChanged]=useState(0);
 const pending=useRef(false),commands=useRef<Record<string,string>>({}),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const toast=useCallback((m:string)=>{setToastText(m);clearTimeout(timer.current);timer.current=setTimeout(()=>setToastText(""),2600);},[]);
 const refuse=useCallback((status:number,error:string)=>{
  if(error==="module_not_authorized"){setBlocked("off");return true;}
  if(error==="cell_not_integrated"){setBlocked("setup");return true;}
  if(status===401){clearLabTask();setBlocked("signin");return true;}
  if(status===403&&error==="permission_denied"){clearLabTask();setBlocked("denied");return true;}
  return false;
 },[]);
 const get=useCallback(async<X,>(route:string,optional=false):Promise<X|null>=>{
  const r=await bff<X>("lab","GET",route);
  if(r.ok)return r.data;
  if(!(optional&&r.status===403))refuse(r.status,r.error);
  return null;
 },[refuse]);
 const post=useCallback(async(route:string,body:Record<string,unknown>={}):Promise<boolean>=>{
  if(pending.current)return false;
  pending.current=true;setBusy(true);setProblem("");
  const intent=route+" "+JSON.stringify(body),commandId=commands.current[intent]??=uuidV4();
  try{
   const r=await bff<unknown>("lab","POST",route,{body:{commandId,...body},idempotencyKey:commandId});
   if(r.ok||(r.status>0&&r.status<500))delete commands.current[intent];
   if(r.ok){setChanged(n=>n+1);return true;}
   if(!refuse(r.status,r.error))setProblem(t.notSaved+" "+(t.errors[r.error]??serverMessage(r.error,lang)));
   return false;
  }finally{pending.current=false;setBusy(false);}
 },[refuse,t,lang]);
 // While a command is being saved, leaving the page is held back so the answer is not lost.
 useEffect(()=>{
  const unload=(event:BeforeUnloadEvent)=>{if(pending.current){event.preventDefault();event.returnValue="";}};
  window.addEventListener("beforeunload",unload);return()=>window.removeEventListener("beforeunload",unload);
 },[]);
 // A drawn confirmation (the drawing has none of its own; a command that cannot be undone still asks once).
 const [ask,setAsk]=useState<{title:string;message:string;ok:string;resolve:(v:boolean)=>void}|null>(null);
 const confirm=useCallback((request:Parameters<Lab["confirm"]>[0])=>new Promise<boolean>(resolve=>setAsk({title:String(request.title??""),message:String(request.message??""),ok:String(request.confirmLabel??""),resolve})),[]);
 const lab=useMemo<Lab>(()=>({lang,t,busy,get,post,confirm,openSettings:()=>window.location.assign(LAB_PAGE_ROUTES.settings)}),[lang,t,busy,get,post,confirm]);
 const steps=useMemo<Steps>(()=>({openOrder:id=>setStep({kind:"order",id}),openCritical:id=>setStep({kind:"critical",id}),openPatient:id=>setStep({kind:"patient",id}),
  openRegister:()=>setStep({kind:"register"}),close:()=>{setStep(null);setProblem("");},toast,changed}),[toast,changed]);
 // An order handed over by the dashboard or another page, or named in the address, opens on its step once.
 useEffect(()=>{
  if(!isFlow(page))return;
  const asked=new URLSearchParams(window.location.search).get("order")??"";
  const handed=ENTRY[page].map(x=>takeLabTask(x)).find(Boolean);
  const critical=page==="results"?takeCriticalNotification():null;
  if(critical)setStep({kind:"critical",id:critical});else if(handed?.order)setStep({kind:"order",id:handed.order});else if(/^[0-9a-f-]{36}$/i.test(asked))setStep({kind:"order",id:asked.toLowerCase()});
 },[page]);
 const [title,sub]=isFlow(page)?HEAD[lang][page]:[LAB_PAGE_TEXT[lang].title[page],LAB_PAGE_TEXT[lang].sub[page]];
 const close=()=>{setStep(null);setProblem("");};
 // The drawing's top-bar "Scan barcode" (6-laboratory.html, modal "scan"): on every laboratory page, a scan or a typed sample number opens that order's step.
 const [scanOpen,setScanOpen]=useState(false),[scanCode,setScanCode]=useState(""),[scanErr,setScanErr]=useState(""),[scanning,setScanning]=useState(false);
 const say=(en:string,fr:string)=>lang==="fr"?fr:en;
 // The drawn top bar's QR button (role-nav R15 bar.scanEvent) sends SHELL_SCAN_EVENT; it opens this dialog. Without that bar the button stays in the page title bar.
 const [topScan,setTopScan]=useState(false);
 useEffect(()=>{
  setTopScan(!!document.querySelector("[data-shell-scan]:not([aria-disabled])"));
  const open=()=>{setScanOpen(true);setScanErr("");};
  window.addEventListener(SHELL_SCAN_EVENT,open);return()=>window.removeEventListener(SHELL_SCAN_EVENT,open);
 },[]);
 const scanButton=<button type="button" className={pages.chip} aria-haspopup="dialog" data-lab-scan onClick={()=>{setScanOpen(true);setScanErr("");}}><QrCode aria-hidden="true"/>{say("Scan barcode","Scanner le code-barres")}</button>;
 const findSample=async()=>{
  const wanted=scanCode.trim().toUpperCase();if(!wanted||scanning)return;
  setScanning(true);setScanErr("");
  type R=Record<string,unknown>;const list=(x:unknown):R[]=>Array.isArray(x)?x as R[]:[];const str=(x:unknown)=>typeof x==="string"?x:"";
  const bench=await get<{specimens:R[]}>("worklist",true);
  let order=str(list(bench?.specimens).find(x=>str(x.accessionNo).toUpperCase()===wanted)?.orderId);
  if(!order){const all=await get<{orders:R[]}>("orders",true);order=str(list(all?.orders).find(o=>list(o.specimens).some(x=>str(x.accessionNo).toUpperCase()===wanted))?.orderId);}
  setScanning(false);
  if(order){setScanOpen(false);setScanCode("");setStep({kind:"order",id:order});}
  else setScanErr(say("No sample with this number was found.","Aucun échantillon avec ce numéro n’a été trouvé."));
 };
 return <LabContext.Provider value={lab}><StepContext.Provider value={steps}>
  <Dw6 className={drawnOverrides.host}><section className="page cx" lang={lang} data-lab-page={page} aria-busy={busy}>
   <div className={pages.bar} style={{margin:0,alignItems:"flex-start"}}><div><h2>{title}</h2><div className={f.sub}>{sub}</div></div><span className={pages.spacer}/>
    {!blocked&&!topScan&&scanButton}</div>
   {scanOpen&&<div className={f.veil} onClick={e=>{if(e.target===e.currentTarget)setScanOpen(false);}}>
    <div className={f.box} role="dialog" aria-modal="true" aria-labelledby="lab-scan-title">
     <button type="button" className={f.close} aria-label={say("Close","Fermer")} onClick={()=>setScanOpen(false)}><X aria-hidden="true"/></button>
     <h3 id="lab-scan-title">{say("Scan barcode","Scanner le code-barres")}</h3>
     <div className={f.m} style={{height:200,display:"flex",alignItems:"center",justifyContent:"center",color:"#526174"}}><ScanLine aria-hidden="true" style={{width:90,height:90}}/></div>
     <label htmlFor="lab-scan-code">{say("Or type the sample number","Ou saisissez le numéro de l’échantillon")}</label>
     <input id="lab-scan-code" className={f.in} value={scanCode} placeholder="LAB-26-104" autoComplete="off" spellCheck={false} autoFocus onChange={e=>setScanCode(e.target.value)}
      onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();void findSample();}}}/>
     {scanErr&&<p className={pages.err} role="alert">{scanErr}</p>}
     <div className={f.acts}><button type="button" className={pages.chip+" "+pages.chipPrimary} disabled={scanning||!scanCode.trim()} onClick={()=>void findSample()}><QrCode aria-hidden="true"/>{say("Find sample","Trouver l’échantillon")}</button></div>
    </div></div>}
   {blocked?<div role="alert" className={pages.w+" "+f.wr}><span><b>{t.blocked[blocked][0]}</b> {t.blocked[blocked][1]}</span>
     <button type="button" className={pages.chip} onClick={()=>{setBlocked("");setChanged(n=>n+1);}}><RotateCw aria-hidden="true"/>{t.retry}</button></div>
    :page==="samples"?<Samples/>:page==="worklist"?<Worklist/>:<LabDrawnPage page={page}/>}
   {step&&<div className={f.veil} onClick={e=>{if(e.target===e.currentTarget)close();}}>
    <div className={f.box} role="dialog" aria-modal="true" aria-labelledby="lab-step-title">
     <button type="button" className={f.close} aria-label={lang==="fr"?"Fermer":"Close"} onClick={close} autoFocus><X aria-hidden="true"/></button>
     {step.kind==="order"?<OrderPanel key={step.id+changed} id={step.id} problem={problem}/>:step.kind==="critical"?<CriticalPanel key={step.id+changed} id={step.id} problem={problem}/>
      :step.kind==="patient"?<PatientPanel id={step.id}/>:<RegisterPanel problem={problem}/>}
    </div></div>}
   {ask&&<div className={f.veil}><div className={f.box} role="alertdialog" aria-modal="true" aria-labelledby="lab-ask-title"><h3 id="lab-ask-title">{ask.title}</h3><div className={f.m}>{ask.message}</div>
    <div className={f.acts}><button type="button" className={pages.chip+" "+pages.chipPrimary} autoFocus onClick={()=>{ask.resolve(true);setAsk(null);}}>{ask.ok}</button>
     <button type="button" className={pages.chip} onClick={()=>{ask.resolve(false);setAsk(null);}}>{lang==="fr"?"Annuler":"Cancel"}</button></div></div></div>}
   {!step&&problem&&<p className={pages.w+" "+f.wr} role="alert">{problem}</p>}
   <div aria-live="polite">{toastText&&<div className={f.toast} role="status">{toastText}</div>}</div>
  </section></Dw6>
  {page==="results"&&!blocked&&<section aria-label={LAB_PAGE_TEXT[lang].awaited}><h3>{LAB_PAGE_TEXT[lang].awaited}</h3><ExpectedResultWorklist lang={lang}/></section>}
 </StepContext.Provider></LabContext.Provider>;
}
