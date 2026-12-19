"use client";
/** The smaller screens of 11-payroll.html: payslips, declarations and entries, reports, settings, notifications and help. */
import {BarChart3,Bell,Book,CalendarDays,Check,CheckCheck,CircleCheck,Clock,Eye,FileBadge,HelpCircle,Lock,Notebook,Printer,Receipt,Settings,Banknote} from "lucide-react";
import Link from "next/link";
import {useCallback,useEffect,useRef,useState} from "react";
import {csrfHeader} from "../../../lib/clinical-bff";
import {call,showMoney} from "../../../lib/hr/client";
import type {Page} from "../../../lib/hr/client";
import {enumLabel} from "../../../lib/hr/i18n";
import {uuidV4} from "../../../lib/uuid";
import {usePreview} from "../../drawn-support/DualPreview";
import {DwCard,DwKv,DwPill,DwWho} from "../dw/Dw";
import {fmtTime} from "../ui";
import {runPeriod,runTone,type Run} from "./data";
import {componentsDoc,payslipDoc,yearDoc} from "./docs";
import {useRunLines} from "./hooks";
import {Crumb,Failed,NotConnected,PayBtn,PayHead,PayList,useApi,usePay,usePayRole,type PayRow} from "./kit";
import {payHref} from "./routes";
import {payslipParts,type MyPayslips} from "../../../lib/hr/my-payslips";
import {M37PrefToggles} from "../../notifications/M37PrefToggles";

/* ---------------------------------------------------------------- payslips */
export function Payslips(){
 const {t,lang}=usePay();
 const role=usePayRole();
 const data=useRunLines(undefined,6);
 const prev=usePreview(lang);
 const mine=useApi<MyPayslips>(role==="staff"?"me/payslips":null);
 if(role==="staff"){
  const items=mine.phase==="ready"?(mine.data?.items??[]):[];
  const me=mine.phase==="ready"?mine.data?.staff:null;
  const who=me?`${me.familyName} ${me.givenName??""}`.trim():"";
  const rows:PayRow[]=items.map(p=>{const {run,line}=payslipParts(p,me);return {key:p.id,search:`${runPeriod(run)} ${who} ${line.staffNumber}`,
   status:{key:run.status,label:enumLabel(lang,"run",run.status),tone:runTone(run.status)},
   plain:[runPeriod(run),`${who} ${line.staffNumber}`.trim(),showMoney(p.net,lang),enumLabel(lang,"run",run.status)],
   cells:[runPeriod(run),<DwWho name={who} sub={line.staffNumber}/>,showMoney(p.net,lang),<DwPill tone={runTone(run.status)}>{enumLabel(lang,"run",run.status)}</DwPill>,
    <PayBtn label={t("run.payslip")} icon={Printer} reason={null} onClick={()=>prev.open(payslipDoc(lang,run,line))}/>]};});
  return <>
  <PayHead title={t("payslips.title")} sub={t("payslips.sub")} icon={Receipt}/>
  <PayList title={t("payslips.title")} exportName="my-payslips" cols={[t("c.month"),t("c.employee"),t("c.net"),t("c.state"),""]} rows={rows}
   loading={mine.phase==="loading"} failure={mine.phase==="failed"?mine.failure??null:null} onRetry={mine.reload}/>
 </>;}
 const paid=(r:Run)=>["APPROVED","RECONCILED"].includes(r.status);
 const rows:PayRow[]=data.items.map(({run,line})=>({key:run.id+line.id,search:`${runPeriod(run)} ${line.familyName} ${line.staffNumber}`,
  status:{key:run.status,label:enumLabel(lang,"run",run.status),tone:runTone(run.status)},
  plain:[runPeriod(run),`${line.familyName} ${line.staffNumber}`,showMoney(line.net,lang),enumLabel(lang,"run",run.status)],
  cells:[runPeriod(run),<DwWho name={`${line.familyName} ${line.givenName??""}`.trim()} sub={line.staffNumber}/>,showMoney(line.net,lang),<DwPill tone={runTone(run.status)}>{enumLabel(lang,"run",run.status)}</DwPill>,
   <PayBtn label={t("run.payslip")} icon={Printer} reason={paid(run)?null:t("run.afterApproval")} onClick={()=>prev.open(payslipDoc(lang,run,line))}/>]}));
 return <>
  <PayHead title={t("payslips.title")} sub={t("payslips.sub")} icon={Receipt}/>
  <PayList title={t("payslips.title")} exportName="payslips" cols={[t("c.month"),t("c.employee"),t("c.net"),t("c.state"),""]} rows={rows}
   loading={data.phase==="loading"} failure={data.phase==="failed"?data.failure:null} onRetry={data.reload} note={<p className="fnote">{t("payslips.recent")}</p>}/>
  {prev.node}
 </>;
}

/* ---------------------------------------------------------------- declarations and entries */
export function Declarations(){
 const {t,lang}=usePay();
 const runs=useApi<Page<Run>>("runs",{page:0,size:100},[],true);
 const prev=usePreview(lang);
 const [fail,setFail]=useState(false);
 const components=async(id:string)=>{
  const r=await call<Run>("GET",`runs/${id}`);
  if(!r.ok){setFail(true);return;}
  setFail(false);
  const d=componentsDoc(lang,r.data);
  if(d)prev.open(d);
 };
 const rows:PayRow[]=(runs.data?.items??[]).filter(r=>["APPROVED","RECONCILED"].includes(r.status)).map(r=>({key:r.id,search:runPeriod(r),
  plain:[runPeriod(r),"—","—"],
  cells:[runPeriod(r),"—","—",<div className="cx-row">
   <PayBtn label="CNPS" icon={Printer} reason={t("decl.off")}/><PayBtn label={t("decl.tax")} icon={Printer} reason={t("decl.off")}/>
   <PayBtn label={t("decl.entry")} icon={Notebook} reason={t("doc.entryOff")}/>
   <PayBtn label={t("doc.components")} icon={Book} onClick={()=>void components(r.id)}/>
   <PayBtn label={t("decl.record")} icon={Check} reason={t("decl.off")}/></div>]}));
 return <>
  <PayHead title={t("decl.title")} sub={t("decl.sub")} icon={FileBadge}/>
  <NotConnected reason={t("decl.off")}/>
  {fail&&<ActionFailText/>}
  <PayList title={t("decl.title")} exportName="declarations" cols={[t("c.month"),"CNPS",t("decl.tax"),""]} rows={rows}
   loading={runs.phase==="loading"} failure={runs.phase==="failed"?runs.failure:null} onRetry={runs.reload}/>
  {prev.node}
 </>;
}
function ActionFailText(){const {t}=usePay();return <div className="crit" role="alert"><b>{t("c.error")}</b></div>;}

/* ---------------------------------------------------------------- reports */
export function Reports(){
 const {t,lang}=usePay();
 const runs=useApi<Page<Run>>("runs",{page:0,size:100},[]);
 const prev=usePreview(lang);
 const done=(runs.data?.items??[]).filter(r=>["APPROVED","RECONCILED"].includes(r.status)).sort((a,b)=>a.periodEnd.localeCompare(b.periodEnd));
 return <>
  <PayHead title={t("reports.title")} sub={t("reports.sub")} icon={BarChart3}/>
  <DwCard title={t("run.documents")}><div className="cx-row">
   <PayBtn label={t("reports.grid")} icon={Printer} reason={t("nc.grades")}/>
   <PayBtn label={t("reports.year")} icon={Printer} reason={runs.phase==="ready"&&done.length===0?t("reports.noRuns"):null} onClick={()=>prev.open(yearDoc(lang,done))}/>
   <PayBtn label={t("reports.loans")} icon={Printer} reason={t("nc.advances")}/></div>
   {runs.phase==="failed"&&runs.failure&&<Failed failure={runs.failure} onRetry={runs.reload}/>}</DwCard>
  <div className="grid3">
   {(["reports.byDept","reports.cost","reports.methods"] as const).map(k=><DwCard key={k} title={t(k)}><NotConnected reason={t("reports.chartOff")}/></DwCard>)}</div>
  {prev.node}
 </>;
}

/* ---------------------------------------------------------------- settings */
const SETTINGS:{id:string;icon:typeof Settings;en:string;fr:string;descEn?:string;descFr?:string;rows:{k:string;type:"number"|"toggle"|"select"|"lock"|"text";en:string;fr:string;unit?:[string,string];helpEn?:string;helpFr?:string}[]}[]=[
 {id:"cal",icon:CalendarDays,en:"Pay calendar",fr:"Calendrier de paie",rows:[
  {k:"day",type:"number",en:"Pay day of the month",fr:"Jour de paie"},{k:"cut",type:"number",en:"Changes accepted until day",fr:"Changements jusqu’au jour"},
  {k:"m13",type:"toggle",en:"Pay a 13th month",fr:"13e mois"},{k:"zone",type:"select",en:"Time zone",fr:"Fuseau horaire"},{k:"cur",type:"select",en:"Currency",fr:"Devise"}]},
 {id:"appr",icon:Check,en:"Approval",fr:"Approbation",rows:[
  {k:"steps",type:"select",en:"Approval steps for a run",fr:"Étapes d’approbation d’une paie"},{k:"self",type:"lock",en:"Nobody approves their own pay or change",fr:"Personne n’approuve sa propre paie ni son propre changement"}]},
 {id:"pay",icon:Banknote,en:"Payment methods",fr:"Modes de paiement",rows:[
  {k:"bank",type:"toggle",en:"Bank transfer file",fr:"Virement bancaire"},{k:"momo",type:"toggle",en:"Mobile money",fr:"Mobile money",helpEn:"A file only; no live link.",helpFr:"Fichier seulement."},
  {k:"cash",type:"toggle",en:"Cash with signature list",fr:"Espèces avec émargement"}]},
 {id:"work",icon:Clock,en:"Hours and limits",fr:"Heures et plafonds",descEn:"For the accountant to confirm.",descFr:"À confirmer par le comptable.",rows:[
  {k:"hours",type:"number",en:"Hours in a month",fr:"Heures par mois",unit:["hours","h"]},{k:"adv",type:"number",en:"Largest salary advance",fr:"Avance maximale",unit:["%","%"]},{k:"slip",type:"select",en:"Payslip language",fr:"Langue du bulletin"}]},
];
export function PaySettings(){
 const {t,l}=usePay();
 const [sec,setSec]=useState(SETTINGS[0].id);
 const cur=SETTINGS.find(s=>s.id===sec)??SETTINGS[0];
 // Pay day, cut-off and 13th month are M24 facility settings (GET /api/v1/hr/facility-settings); the other rows are not settings yet.
 const [held,setHeld]=useState<Record<string,unknown>|null>(null);
 useEffect(()=>{const ctl=new AbortController();void call<{settings?:{key?:string;value?:unknown}[]}>("GET","facility-settings",{signal:ctl.signal}).then(r=>{
  if(!ctl.signal.aborted&&r.ok)setHeld(Object.fromEntries((r.data?.settings??[]).filter(x=>x?.key).map(x=>[x.key as string,x.value])));}).catch(()=>undefined);return()=>ctl.abort();},[]);
 const SETTING_OF:Record<string,string>={day:"pay_day_of_month",cut:"payroll_cutoff_day",m13:"thirteenth_month_enabled"};
 const heldOf=(k:string)=>held&&SETTING_OF[k]?held[SETTING_OF[k]]:undefined;
 return <>
  <PayHead title={t("settings.title")} sub={t("settings.sub")} icon={Settings}/>
  <NotConnected reason={t("settings.off")}/>
  <div className="su">
   <nav className="su-nav" aria-label={t("settings.sections")}>{SETTINGS.map(s=><button key={s.id} type="button" aria-current={s.id===sec} onClick={()=>setSec(s.id)}><s.icon aria-hidden="true"/><span>{l(s.en,s.fr)}</span></button>)}</nav>
   <div className="su-body"><section className="cx-card su-panel"><header><h2>{l(cur.en,cur.fr)}</h2><p>{cur.descEn?l(cur.descEn,cur.descFr??""):""}</p></header>
    <p className="su-note"><Eye aria-hidden="true"/>{t("settings.readOnly")}</p>
    {cur.rows.map(r=>{
     const label=l(r.en,r.fr);
     return <div className="su-row" key={r.k}><div><b>{label}</b><small>{r.helpEn?l(r.helpEn,r.helpFr??""):""}</small></div>
      {r.type==="lock"?<span className="su-lock"><Lock aria-hidden="true"/>{t("settings.always")}</span>
       :r.type==="toggle"?<label className="su-sw"><input type="checkbox" disabled aria-label={label} checked={heldOf(r.k)===1} readOnly/><span/><em>{heldOf(r.k)===undefined?"—":heldOf(r.k)===1?l("Yes","Oui"):l("No","Non")}</em></label>
       :r.type==="select"?<select disabled aria-label={label}><option>—</option></select>
       :<div className="su-in"><input disabled aria-label={label} value={heldOf(r.k)===undefined?"":String(heldOf(r.k))} placeholder="—" readOnly/>{r.unit&&<b>{l(r.unit[0],r.unit[1])}</b>}</div>}</div>;})}
   </section>
   <div className="su-bar"><span>{t("settings.noChange")}</span>
    <input disabled placeholder={t("settings.reasonFor")} aria-label={t("c.reason")}/>
    <PayBtn label={t("settings.discard")} icon={CircleCheck} reason={t("settings.nothingToDiscard")}/>
    <PayBtn kind="p" label={t("c.sendApproval")} icon={Check} reason={t("settings.off")}/></div></div>
  </div>
 </>;
}

/* ---------------------------------------------------------------- notifications */
type Note={id:string;title:string;urgent:boolean;read:boolean;at:string|null;link:string|null};
const str=(v:unknown)=>typeof v==="string"?v:null;
function parseInbox(body:unknown):Note[]|null{
 const list=Array.isArray(body)?body:body&&typeof body==="object"?((body as {items?:unknown[]}).items??(body as {notifications?:unknown[]}).notifications??null):null;
 if(!Array.isArray(list))return null;
 return list.filter((x):x is Record<string,unknown>=>!!x&&typeof x==="object").map(x=>{
  const sev=String(str(x.severity)??str(x.priority)??"").toUpperCase(),link=str(x.deep_link)??str(x.deepLink);
  return {id:String(x.item_id??x.itemId??x.notificationId??x.id??""),title:String(x.title??x.subject??x.template_ref??x.templateKey??x.message??""),urgent:["CRITICAL","HIGH","URGENT"].includes(sev),
   read:x.acknowledged===true||x.read===true||x.state==="ACKNOWLEDGED"||x.status==="ACKNOWLEDGED"||x.status==="READ",at:str(x.created_at)??str(x.createdAt),
   link:link&&/^\/workforce\/[A-Za-z0-9/_?=&.-]*$/.test(link)?link:null};
 }).filter(n=>n.id);
}
export function Notifications(){
 const {t,lang}=usePay();
 const [state,setState]=useState<{phase:"loading"|"ready"|"failed";items:Note[]}>({phase:"loading",items:[]});
 const [again,setAgain]=useState(0);const [problem,setProblem]=useState("");
 const keys=useRef(new Map<string,string>());
 useEffect(()=>{
  const ctl=new AbortController();
  void fetch("/api/operations/proxy/connectors/M37/inbox",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},signal:ctl.signal})
   .then(async r=>{const items=r.ok?parseInbox(await r.json().catch(()=>null)):null;if(!ctl.signal.aborted)setState(items?{phase:"ready",items}:{phase:"failed",items:[]});})
   .catch(()=>{if(!ctl.signal.aborted)setState({phase:"failed",items:[]});});
  return()=>ctl.abort();
 },[again]);
 const ack=useCallback(async(id:string)=>{
  let key=keys.current.get(id);if(!key){key=uuidV4();keys.current.set(id,key);}
  try{
   const r=await fetch("/api/operations/proxy/connectors/M37/"+encodeURIComponent(id)+"/acknowledge",{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":key,...csrfHeader()},credentials:"same-origin",body:"{}"});
   if(r.status>0&&r.status<500)keys.current.delete(id);
   return r.ok;
  }catch{return false;}
 },[]);
 const markAll=async()=>{
  setProblem("");let bad=0;
  for(const n of state.items.filter(x=>!x.read))if(!(await ack(n.id)))bad++;
  if(bad)setProblem(t("notes.partial"));
  setAgain(x=>x+1);
 };
 const rows:PayRow[]=state.items.map(n=>({key:n.id,search:n.title,status:{key:n.urgent?"U":n.read?"R":"N",label:n.urgent?t("c.urgent"):n.read?t("c.read"):t("c.new"),tone:n.urgent?"urg":n.read?"rou":"warn"},
  plain:[n.at?fmtTime(lang,n.at):"—",n.title,n.urgent?t("c.urgent"):n.read?t("c.read"):t("c.new")],
  cells:[n.at?fmtTime(lang,n.at):"—",<b>{n.title}</b>,<DwPill tone={n.urgent?"urg":n.read?"rou":"warn"}>{n.urgent?t("c.urgent"):n.read?t("c.read"):t("c.new")}</DwPill>,
   n.link?<Link className="button-secondary b" href={n.link} onClick={()=>void ack(n.id)}><Eye aria-hidden="true"/><span>{t("c.open")}</span></Link>:<PayBtn label={t("notes.ack")} icon={Eye} onClick={()=>void ack(n.id).then(()=>setAgain(x=>x+1))}/>]}));
 return <>
  <PayHead title={t("notes.title")} sub={t("notes.sub")} icon={Bell} acts={<>
   <PayBtn label={t("notes.settings")} icon={Settings} href={payHref("notifications","settings")}/>
   <PayBtn label={t("notes.markAll")} icon={CheckCheck} reason={state.items.some(x=>!x.read)?null:t("c.nothingWaiting")} onClick={()=>void markAll()}/></>}/>
  {problem&&<div className="crit" role="alert"><b>{problem}</b></div>}
  <PayList title={t("notes.title")} exportName="notifications" cols={[t("c.when"),t("notes.message"),t("notes.priority"),""]} rows={rows}
   loading={state.phase==="loading"} failure={state.phase==="failed"?{ok:false,kind:"unavailable",status:0,code:"hr_unavailable",details:[]}:null} onRetry={()=>setAgain(x=>x+1)}/>
 </>;
}
export function NotificationSettings(){
 const {t,lang}=usePay();
 return <>
  <Crumb label={t("notes.title")} href={payHref("notifications")} id={t("notes.settings")}/>
  <PayHead title={t("notes.settingsTitle")} sub={t("notes.settingsSub")} icon={Settings}/>
  <DwCard title={t("notes.canTurnOff")}><M37PrefToggles lang={lang==="fr"?"fr":"en"}/></DwCard>
  <DwCard title={t("notes.urgentOnes")}><p><Lock aria-hidden="true"/> {t("notes.urgentAlways")}</p></DwCard>
 </>;
}

/* ---------------------------------------------------------------- help */
export function PayHelp(){
 const {t}=usePay();
 return <>
  <PayHead title={t("help.title")} sub={t("help.sub")} icon={HelpCircle}/>
  <DwCard title={t("help.common")}><DwKv rows={[[t("help.runTitle"),t("help.runText")],[t("help.wrongTitle"),t("help.wrongText")],[t("help.slipTitle"),t("help.slipText")]]}/></DwCard>
 </>;
}
