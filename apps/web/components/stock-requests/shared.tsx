"use client";
/**
 * Building blocks shared by the department stock request pages and the stock office pages: heading, pills, the load states,
 * the refusal banner (the one CriticalAlert) and the command runner that keeps one commandId per intent until the server answers.
 * Nothing here decides a rule; every status, number and refusal is the server's.
 */
import {answerLostText} from "../../lib/clinical/server-message";
import {useCallback,useEffect,useRef,useState,type ComponentType,type ReactNode} from "react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {showDay} from "../record-detail/medicine-links.mjs";
import {CriticalAlert,CriticalAlerts,StateMessage} from "../dashboards/kit";
import Link from "next/link";
import {RefreshCw,Users} from "lucide-react";
import {failure,getReceptionUnit,getRequest,getUnitDirectory,newCommandId,retryable,type Failure,type Priority,type RequestStatus,type StockRequest} from "../../lib/stock-requests/api";
import {DEPT_STATUS,DEPT_TONE,OFFICE_STATUS,OFFICE_TONE,PRIORITY,PRIORITY_TONE,refusalText,text,type Lang,type Text,type Tone} from "../../lib/stock-requests/labels";
import {pillClass,requestCss as css,type PillTone} from "../drawn-work/DrawnWork";

export {css};
export type Icon=ComponentType<{"aria-hidden"?:boolean|"true";size?:number}>;

export function useStockText():{lang:Lang;t:Text}{
 const [raw]=useShellLanguage();
 const lang:Lang=raw==="fr"?"fr":"en";
 return {lang,t:text(lang)};
}
/** Dates in the hospital's format: a date-only value (needed by) is never shifted by the time zone. */
export function useDates(){
 const profile=useFacilityProfile();
 return {
  day:(v:string|null|undefined)=>v?(/^\d{4}-\d{2}-\d{2}$/.test(v)?showDay(v,profile.values.dateFormat):showTime(v,{part:"date"})):"—",
  when:(v:string|null|undefined)=>v?showTime(v):"—",
 };
}

const TONE_PILL:Record<Tone,PillTone>={neutral:"idle",info:"info",warning:"waiting",good:"done",urgent:"urgent",critical:"critical"};
const cx=(...c:(string|false|null|undefined)[])=>c.filter(Boolean).join(" ");
export {cx};

export function Pill({tone,office,children}:{tone:Tone;office?:boolean;children:ReactNode}){
 return <span className={pillClass(TONE_PILL[tone])} data-office={office?"":undefined}>{children}</span>;
}
export function StatusPill({status,lang,office}:{status:RequestStatus;lang:Lang;office?:boolean}){
 return <Pill office={office} tone={office?OFFICE_TONE[status]:DEPT_TONE[status]}>{(office?OFFICE_STATUS:DEPT_STATUS)[lang][status]}</Pill>;
}
export function PriorityPill({priority,lang,office}:{priority:Priority;lang:Lang;office?:boolean}){
 return <Pill office={office} tone={PRIORITY_TONE[priority]}>{PRIORITY[lang][priority]}</Pill>;
}

export function PageHead({icon:I,title,sub,children}:{icon:Icon;title:ReactNode;sub?:ReactNode;children?:ReactNode}){
 return <div className={css.head}>
  <div className={css.title}><span className={css.mark}><I aria-hidden="true"/></span><div><h1>{title}</h1>{sub&&<p>{sub}</p>}</div></div>
  {children&&<div className={css.acts}>{children}</div>}
 </div>;
}

/**
 * The person is in no department that asks the stores: who can put that right and how, instead of a dead end. The way to the list
 * "Who may ask the stores" shows only when the service lets this person open it (the stores manager and whoever may read it).
 */
export function NoUnit({lang,t,onRetry}:{lang:Lang;t:Text;onRetry:()=>void}){
 const [opens,setOpens]=useState(false);
 useEffect(()=>{let live=true;getUnitDirectory().then(()=>{if(live)setOpens(true);},()=>{});return()=>{live=false;};},[]);
 return <section className={css.card} aria-labelledby="no-unit" role="status">
  <div className={css.cardHead}><h2 id="no-unit"><Users aria-hidden="true"/>{t.noUnitTitle}</h2></div>
  <p>{t.noUnit}</p>
  <ol className="help">{t.noUnitHow.map(x=><li key={x}>{x}</li>)}</ol>
  <div className={css.bar}>
   {opens&&<Link className={cx("button-primary",css.btn)} href="/workforce/stores/request-queue#request-unit-members"><Users aria-hidden="true"/>{t.noUnitOpen}</Link>}
   <button type="button" className={cx("button-secondary",css.btn)} onClick={onRetry}><RefreshCw aria-hidden="true"/>{t.noUnitAgain}</button>
  </div>
 </section>;
}

/** A read that failed: never shown as empty. "Not available yet" when the route is not connected. */
export function LoadProblem({f,lang,t,onRetry}:{f:Failure;lang:Lang;t:Text;onRetry?:()=>void}){
 if(f.kind==="notYet")return <StateMessage kind="unavailable" lang={lang} title={t.notYet} message={t.notYetList}/>;
 if(f.kind==="denied")return <StateMessage kind="denied" lang={lang} message={t.denied}/>;
 if(f.kind==="login")return <StateMessage kind="login" lang={lang} message={t.login}/>;
 if(f.kind==="notFound")return <StateMessage kind="error" lang={lang} message={refusalText(lang,"not_found")}/>;
 if(f.kind==="refused")return <StateMessage kind="error" lang={lang} message={refusalText(lang,f.code)} onRetry={onRetry}/>;
 return <StateMessage kind="unavailable" lang={lang} message={f.code==="module_not_authorized"?refusalText(lang,f.code):t.unavailable} onRetry={onRetry}/>;
}

/** A refused or failed action, in the platform's one critical alert. */
export function ActionProblem({f,lang,t,onReload}:{f:Failure|null;lang:Lang;t:Text;onReload?:()=>void}){
 if(!f)return null;
 const title=f.kind==="notYet"?t.notYetAction:f.kind==="denied"?t.denied:f.kind==="login"?t.login:f.code==="operations_answer_lost"?answerLostText(lang):f.kind==="unavailable"?refusalText(lang,"operations_unavailable"):refusalText(lang,f.code);
 const reload=onReload&&(f.code==="stale_version"||f.code==="invalid_transition"||f.code==="stale_stock_balance"||f.code==="idempotency_collision");
 return <div role="alert"><CriticalAlerts label={lang==="fr"?"Problème":"Problem"}>
  <CriticalAlert id={"stock-"+f.code} title={title} detail={reload?<button type="button" className={cx("button-secondary",css.btn)} onClick={onReload}>{t.reload}</button>:undefined}/>
 </CriticalAlerts></div>;
}

/**
 * Runs a write. The commandId of an intent is kept while the outcome is unknown (no reply: the retry is the same command and the
 * server answers with the first result) and replaced once the server has answered, refusal or success.
 */
export function useCommand(){
 const ids=useRef(new Map<string,string>());
 const [busy,setBusy]=useState<string|null>(null);
 const [problem,setProblem]=useState<Failure|null>(null);
 const run=useCallback(async<T,>(intent:string,send:(commandId:string)=>Promise<T>):Promise<T|null>=>{
  let id=ids.current.get(intent);
  if(!id){id=newCommandId();ids.current.set(intent,id);}
  setBusy(intent);setProblem(null);
  try{const out=await send(id);ids.current.delete(intent);return out;}
  catch(e){const f=failure(e);if(!retryable(f))ids.current.delete(intent);setProblem(f);return null;}
  finally{setBusy(null);}
 },[]);
 return {run,busy,problem,setProblem};
}

export type Loaded<T>={state:"loading"}|{state:"ok";value:T}|{state:"failed";f:Failure};
/** One stock request, read again on demand (after every write the server's answer replaces it). */
export function useStockRequest(requestNo:string){
 const [req,setReq]=useState<Loaded<StockRequest>>({state:"loading"});
 const load=useCallback(()=>{
  setReq(r=>r.state==="ok"?r:{state:"loading"});
  getRequest(requestNo).then(value=>setReq({state:"ok",value}),e=>setReq({state:"failed",f:failure(e)}));
 },[requestNo]);
 useEffect(load,[load]);
 return {req,load,set:(value:StockRequest)=>setReq({state:"ok",value})};
}

/** The front desk's unit code, null until it is read or when it cannot be: then nothing special to reception is shown. */
export function useReceptionUnit():string|null{
 const [code,setCode]=useState<string|null>(null);
 useEffect(()=>{let live=true;getReceptionUnit().then(v=>{if(live)setCode(v.unitCode);},()=>{});return()=>{live=false;};},[]);
 return code;
}

/** Who moved the request into a status, as the server's history names them (the last such event). */
export function actorOf(r:StockRequest,status:RequestStatus):string|null{
 for(let i=r.history.length-1;i>=0;i--){const h=r.history[i];if(h.toStatus===status)return h.actorName;}
 return null;
}
/** Short-lived confirmation after a write (polite live region). */
export function Done({message}:{message:string|null}){
 return <p className={css.hint} role="status" aria-live="polite">{message??""}</p>;
}
