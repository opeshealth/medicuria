"use client";
/**
 * Stock requests, as drawn (the shared department "Stock requests" layer of 1-cashier-billing-finance.html): the cash office's requests to the
 * stock office, by state, with search. The list is the stock request service's own (scope=mine: the departments this person belongs to), the
 * same requests the stock office approves, picks and issues; a request opens on its record page, where the receipt is confirmed.
 * The state words are the department words of lib/stock-requests, because "Issued" on an invoice is another word in French.
 */
import {useEffect,useState} from "react";
import {Package,Plus} from "./icons";
import {Btn,Head,List,Note,Page} from "./Kit";
import type {Col} from "./Kit";
import {useFmt} from "./data";
import {useW} from "./words";
import {useBilling} from "../ui";
import {useModuleOn} from "../../../lib/app-shell/viewer-access";
import {failure,listRequests,type Failure,type StockRequestSummary} from "../../../lib/stock-requests/api";
import {DEPT_STATUS,DEPT_TABS,DEPT_TONE,PRIORITY,PRIORITY_TONE,refusalText,type Tone} from "../../../lib/stock-requests/labels";

const BASE="/workforce/stock-requests";
const PILL:Record<Tone,string>={neutral:"off",info:"info",warning:"warn",good:"ok",urgent:"urg",critical:"crit"};
/** The list itself. It is read again every 30 seconds while the page is visible, and a failed read is shown as failed. */
export function StockRequests(){
 const w=useW();const f=useFmt();const {lang:shell}=useBilling();const lang=shell==="fr"?"fr":"en";const say=(en:string,fr:string)=>lang==="fr"?fr:en;
 const [s,setS]=useState<{rows:StockRequestSummary[];failure?:Failure}>({rows:[]});
 useEffect(()=>{let live=true;
  const read=()=>void listRequests({scope:"mine"}).then(rows=>{if(live)setS({rows});},e=>{if(live)setS({rows:[],failure:failure(e)});});
  read();
  // The stock office moves requests on: read again every 30 seconds while the page is visible.
  const id=setInterval(()=>{if(document.visibilityState==="visible")read();},30000);
  return()=>{live=false;clearInterval(id);};},[]);
 const pill=(tone:Tone,text:string)=><span className={"pill "+PILL[tone]}>{text}</span>;
 const stockOn=useModuleOn("M22");
 const toConfirm=(r:StockRequestSummary)=>r.status==="ISSUED"||r.status==="PART_ISSUED";
 const cols:Col<StockRequestSummary>[]=[
  {t:w("Request"),f:r=><><b><a href={BASE+"/"+r.requestNo}>{r.requestNo}</a></b><small>{f.day(r.createdAt)}</small></>,sort:r=>r.createdAt},
  {t:w("Items"),f:r=><>{r.firstTitle||w("No items")}{r.lineCount>1&&<small>{say(`and ${r.lineCount-1} more`,`et ${r.lineCount-1} de plus`)}</small>}</>},
  {t:w("Needed by"),f:r=>f.day(r.neededBy),sort:r=>r.neededBy},
  {t:w("Priority"),f:r=>pill(PRIORITY_TONE[r.priority],PRIORITY[lang][r.priority])},
  {t:w("Status"),f:r=>pill(DEPT_TONE[r.status],DEPT_STATUS[lang][r.status])},
  {t:say("Next step","Étape suivante"),f:r=><a className={toConfirm(r)?"b p":"b"} href={BASE+"/"+r.requestNo}>{toConfirm(r)?say("Confirm receipt","Confirmer la réception"):say("Open","Ouvrir")}</a>}];
 const problem=s.failure&&(s.failure.kind==="denied"?w("Your job does not send stock requests."):s.failure.kind==="refused"?refusalText(lang,s.failure.code):w("The stock office is not answering"));
 return <Page>
  <Head icon={<Package aria-hidden="true"/>} title={w("Stock requests")} sub={w("Requests sent to the stock office")}>
   {stockOn&&<Btn kind="p" label={w("New request")} icon={<Plus aria-hidden="true"/>} onClick={()=>{window.location.href=BASE+"/new";}}/>}</Head>
  {problem&&<Note tone="urg">{problem}</Note>}
  <List label={w("Stock requests")} rows={s.rows} cols={cols} rowKey={r=>r.requestNo} per={10} search={r=>[r.requestNo,r.firstTitle,r.requestedByName].filter(Boolean).join(" ")}
   chips={DEPT_TABS.filter(k=>k!=="HEAD_APPROVAL"||s.rows.some(r=>r.status===k)).map(k=>({key:k,label:DEPT_STATUS[lang][k]}))} chipOf={r=>[r.status]}
   empty={s.rows.length?w("No request matches this filter."):problem?undefined:w("No stock requests yet. Use New request to ask the stock office for items.")}/>
 </Page>;
}
