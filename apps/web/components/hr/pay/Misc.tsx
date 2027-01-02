"use client";
/** The smaller screens of 11-payroll.html: payslips, declarations and entries, reports, settings, notifications and help. */
import {noticeRef,ownWords} from "../../../lib/app-shell/notice-words";
import {BarChart3,Bell,Book,CalendarDays,Check,CheckCheck,Clock,Eye,FileBadge,HelpCircle,Lock,Notebook,Printer,ReceiptText as Receipt,Settings,Banknote,Undo2} from "lucide-react";
import Link from "next/link";
import {useCallback,useEffect,useRef,useState} from "react";
import {csrfHeader} from "../../../lib/clinical-bff";
import {call,showMoney} from "../../../lib/hr/client";
import type {Page} from "../../../lib/hr/client";
import {runState,runStateKey} from "../../../lib/hr/run-steps";
import {uuidV4} from "../../../lib/uuid";
import {StateMessage} from "../../dashboards/kit";
import {usePreview} from "../../drawn-support/DualPreview";
import {DwCard,DwKv,DwPill,DwWho} from "../dw/Dw";
import {fmtTime} from "../ui";
import {runPeriod,runTone,type Run} from "./data";
import {componentsDoc,payslipDoc,yearDoc} from "./docs";
import {useRunLines} from "./hooks";
import {Crumb,Failed,M24,PayBtn,PayHead,PayList,refusal,useApi,usePay,usePayRole,type PayRow} from "./kit";
import {DeclCell,DeptChart,FilingForm,MethodChart,MonthChart,useDeclarations} from "./Catalogue";
import {gridDoc,journalDoc,loansDoc,returnDoc,type AdvanceRow,type GradeRow,type JournalData,type ReturnData} from "./printouts";
import {advanceKind} from "./RegisterLive";
import {payHref} from "./routes";
import {PayMonths} from "../../office-reports/PayMonths";
import {useFacilityProfile} from "../../../lib/facility-profile";
import {whoChanges} from "../../../lib/facility-configuration/setting-rights.mjs";
import {payslipParts,type MyPayslips} from "../../../lib/hr/my-payslips";
import {M37PrefToggles} from "../../notifications/M37PrefToggles";
import {SettingProposals} from "../../operations/SettingProposals";

/* ---------------------------------------------------------------- payslips */
export function Payslips(){
 const {t,lang,caps}=usePay();
 const role=usePayRole();
 const data=useRunLines(undefined,6,role!=="staff"&&caps.phase!=="loading"); // the pay runs are never asked for a member of staff
 const prev=usePreview(lang);
 const mine=useApi<MyPayslips>(role==="staff"?"me/payslips":null);
 if(role==="staff"){
  const items=mine.phase==="ready"?(mine.data?.items??[]):[];
  const me=mine.phase==="ready"?mine.data?.staff:null;
  const who=me?`${me.familyName} ${me.givenName??""}`.trim():"";
  const rows:PayRow[]=items.map(p=>{const {run,line}=payslipParts(p,me,mine.data?.slipLanguage);return {key:p.id,search:`${runPeriod(run)} ${who} ${line.staffNumber}`,
   status:{key:runStateKey(run),label:runState(lang,run),tone:runTone(run.status)},
   plain:[runPeriod(run),`${who} ${line.staffNumber}`.trim(),showMoney(p.net,lang),runState(lang,run)],
   cells:[runPeriod(run),<DwWho name={who} sub={line.staffNumber}/>,showMoney(p.net,lang),<DwPill tone={runTone(run.status)}>{runState(lang,run)}</DwPill>,
    <PayBtn label={t("run.payslip")} icon={Printer} reason={null} onClick={()=>prev.open(payslipDoc(lang,run,line))}/>]};});
  return <>
  <PayHead title={t("payslips.title")} sub={t("payslips.sub")} icon={Receipt}/>
  <PayList title={t("payslips.title")} exportName="my-payslips" cols={[t("c.month"),t("c.employee"),t("c.net"),t("c.state"),""]} rows={rows}
   loading={mine.phase==="loading"} failure={mine.phase==="failed"?mine.failure??null:null} onRetry={mine.reload}/>
  {prev.node}
 </>;}
 const paid=(r:Run)=>["APPROVED","RECONCILED"].includes(r.status);
 const rows:PayRow[]=data.items.map(({run,line})=>({key:run.id+line.id,search:`${runPeriod(run)} ${line.familyName} ${line.staffNumber}`,
  status:{key:runStateKey(run),label:runState(lang,run),tone:runTone(run.status)},
  plain:[runPeriod(run),`${line.familyName} ${line.staffNumber}`,showMoney(line.net,lang),runState(lang,run)],
  cells:[runPeriod(run),<DwWho name={`${line.familyName} ${line.givenName??""}`.trim()} sub={line.staffNumber}/>,showMoney(line.net,lang),<DwPill tone={runTone(run.status)}>{runState(lang,run)}</DwPill>,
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
 const decls=useDeclarations();
 const printReturn=async(id:string,kind:"CNPS"|"TAX")=>{const x=await call<ReturnData>("GET",`runs/${id}/declaration-return`,{query:{kind}});if(!x.ok){setFail(true);return;}setFail(false);prev.open(returnDoc(lang,x.data));};
 const printJournal=async(id:string)=>{const x=await call<JournalData>("GET",`runs/${id}/journal`);if(!x.ok){setFail(true);return;}setFail(false);prev.open(journalDoc(lang,x.data));};
 const [filing,setFiling]=useState<Run|null>(null);
 const ds=decls.data?.items??[];
 const of=(r:Run,k:string)=>ds.find(d=>d.kind===k&&d.payMonth.slice(0,7)===r.periodStart.slice(0,7)&&d.status!=="REJECTED");
 const rows:PayRow[]=(runs.data?.items??[]).filter(r=>["APPROVED","RECONCILED"].includes(r.status)).map(r=>({key:r.id,search:runPeriod(r),
  plain:[runPeriod(r),of(r,"CNPS")?.amount??"—",of(r,"TAX")?.amount??"—"],
  cells:[runPeriod(r),<DeclCell key="c" d={of(r,"CNPS")}/>,<DeclCell key="t" d={of(r,"TAX")}/>,<div className="cx-row">
   <PayBtn label="CNPS" icon={Printer} onClick={()=>void printReturn(r.id,"CNPS")}/><PayBtn label={t("decl.tax")} icon={Printer} onClick={()=>void printReturn(r.id,"TAX")}/>
   <PayBtn label={t("decl.entry")} icon={Notebook} onClick={()=>void printJournal(r.id)}/>
   <PayBtn label={t("doc.components")} icon={Book} onClick={()=>void components(r.id)}/>
   {!(of(r,"CNPS")?.status==="FILED"&&of(r,"TAX")?.status==="FILED")&&<PayBtn label={t("decl.record")} icon={Check} need={M24.payrollPrepare} onClick={()=>setFiling(r)}/>}</div>]}));
 return <>
  <PayHead title={t("decl.title")} sub={t("decl.sub")} icon={FileBadge}/>
  {fail&&<ActionFailText/>}
  <PayList title={t("decl.title")} exportName="declarations" cols={[t("c.month"),"CNPS",t("decl.tax"),""]} rows={rows}
   loading={runs.phase==="loading"||decls.phase==="loading"} failure={runs.phase==="failed"?runs.failure:decls.phase==="failed"?decls.failure??null:null} onRetry={()=>{runs.reload();decls.reload();}}/>
  {filing&&<FilingForm month={filing.periodStart} currency={filing.currency} runId={filing.id} decls={ds} onClose={()=>setFiling(null)} onDone={decls.reload}/>}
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
 const [listFail,setListFail]=useState(false);
 const printList=async<T,>(path:string,open:(items:T[])=>void)=>{const x=await call<Page<T>>("GET",path,{query:{page:0,size:100}});setListFail(!x.ok);if(x.ok)open(x.data.items??[]);};
 return <>
  <PayHead title={t("reports.title")} sub={t("reports.sub")} icon={BarChart3}/>
  <DwCard title={t("run.documents")}><div className="cx-row">
   <PayBtn label={t("reports.grid")} icon={Printer} onClick={()=>void printList<GradeRow>("pay-grades",g=>prev.open(gridDoc(lang,g)))}/>
   <PayBtn label={t("reports.year")} icon={Printer} reason={runs.phase==="ready"&&done.length===0?t("reports.noRuns"):null} onClick={()=>prev.open(yearDoc(lang,done))}/>
   <PayBtn label={t("reports.loans")} icon={Printer} onClick={()=>void printList<AdvanceRow>("advances",a=>prev.open(loansDoc(lang,a.map(x=>({...x,kind:advanceKind(x.kind,lang)})))))}/></div>
   {listFail&&<ActionFailText/>}
   {runs.phase==="failed"&&runs.failure&&<Failed failure={runs.failure} onRetry={runs.reload}/>}</DwCard>
  <PayMonths/>
  <div className="grid3">
   <DwCard title={t("reports.byDept")}><DeptChart net/></DwCard><DwCard title={t("reports.cost")}><MonthChart/></DwCard><DwCard title={t("reports.methods")}><MethodChart/></DwCard></div>
  {prev.node}
 </>;
}

/* ---------------------------------------------------------------- settings */
/** Kept for later: no calculation reads these yet. The page says so and shows them without a way to change them. */
const NOT_USED=new Set(["cut","cur"]);
const SETTINGS:{id:string;icon:typeof Settings;en:string;fr:string;descEn?:string;descFr?:string;rows:{k:string;type:"number"|"toggle"|"select"|"lock"|"text";en:string;fr:string;unit?:[string,string];helpEn?:string;helpFr?:string}[]}[]=[
 {id:"cal",icon:CalendarDays,en:"Pay calendar",fr:"Calendrier de paie",rows:[
  {k:"day",type:"number",en:"Pay day of the month",fr:"Jour de paie",helpEn:"Shown on each payroll as the planned pay date.",helpFr:"Affiché sur chaque paie comme date de paiement prévue."},
  {k:"remind",type:"number",en:"Reminder before the pay day",fr:"Rappel avant le jour de paie",unit:["days","jours"],helpEn:"To whoever prepares pay, while no payroll of the month is sent for approval. 0: never.",helpFr:"À la personne qui prépare la paie, tant qu’aucune paie du mois n’est soumise. 0 : jamais."},
  {k:"cut",type:"number",en:"Changes accepted until day",fr:"Changements jusqu’au jour"},
  {k:"m13",type:"toggle",en:"Pay a 13th month",fr:"13e mois",helpEn:"No law orders it. The accountant confirms this and the three choices below.",helpFr:"Aucune loi ne l’impose. Le comptable confirme ce choix et les trois suivants."},
  {k:"m13month",type:"number",en:"Month of the 13th month (1 to 12)",fr:"Mois du 13e mois (1 à 12)",helpEn:"To be confirmed by the accountant.",helpFr:"À confirmer par le comptable."},
  {k:"m13base",type:"select",en:"Base of the 13th month",fr:"Base du 13e mois",helpEn:"To be confirmed by the accountant.",helpFr:"À confirmer par le comptable."},
  {k:"m13share",type:"toggle",en:"In proportion to the months worked",fr:"Au prorata des mois travaillés",helpEn:"To be confirmed by the accountant.",helpFr:"À confirmer par le comptable."},{k:"zone",type:"select",en:"Time zone",fr:"Fuseau horaire"},{k:"cur",type:"select",en:"Currency",fr:"Devise"}]},
 {id:"appr",icon:Check,en:"Approval",fr:"Approbation",rows:[
  {k:"steps",type:"select",en:"Approval steps for a run",fr:"Étapes d’approbation d’une paie"},{k:"self",type:"lock",en:"Nobody approves their own pay or change",fr:"Personne n’approuve sa propre paie ni son propre changement"}]},
 {id:"pay",icon:Banknote,en:"Payment methods",fr:"Modes de paiement",rows:[
  {k:"bank",type:"toggle",en:"Bank transfer file",fr:"Virement bancaire"},{k:"momo",type:"toggle",en:"Mobile money",fr:"Mobile money",helpEn:"A file only; no live link.",helpFr:"Fichier seulement."},
  {k:"cash",type:"toggle",en:"Cash with signature list",fr:"Espèces avec émargement"}]},
 {id:"work",icon:Clock,en:"Hours and limits",fr:"Heures et plafonds",descEn:"For the accountant to confirm.",descFr:"À confirmer par le comptable.",rows:[
  {k:"hours",type:"number",en:"Hours in a month",fr:"Heures par mois",unit:["hours","h"]},{k:"adv",type:"number",en:"Largest salary advance",fr:"Avance maximale",unit:["%","%"]},{k:"slip",type:"select",en:"Payslip language",fr:"Langue du bulletin"}]},
];
export function PaySettings(){
 const {t,l,lang,say}=usePay();
 const [sec,setSec]=useState(SETTINGS[0].id);
 const cur=SETTINGS.find(s=>s.id===sec)??SETTINGS[0];
 // Every drawn row is an M24 facility setting (GET/POST /api/v1/hr/facility-settings); the time zone is the facility's own setting, shown only.
 type Held={value:unknown;version:number};
 const [held,setHeld]=useState<Record<string,Held>|null>(null);
 /** The service's own word: Human Resources and the hospital director change these values, everybody else reads them. */
 const [mayEdit,setMayEdit]=useState<boolean|null>(null);
 const [draft,setDraft]=useState<Record<string,string>>({});
 const [why,setWhy]=useState("");const [busy,setBusy]=useState(false);const [err,setErr]=useState<string|null>(null);
 /** Reads the payroll settings kept by the HR service. */
 const load=useCallback((signal?:AbortSignal)=>void call<{canEdit?:boolean;settings?:{key?:string;value?:unknown;version?:number}[]}>("GET","facility-settings",{signal}).then(r=>{
  if(!signal?.aborted&&r.ok)setMayEdit(r.data?.canEdit===true);
  if(!signal?.aborted&&r.ok)setHeld(Object.fromEntries((r.data?.settings??[]).filter(x=>x?.key).map(x=>[x.key as string,{value:x.value,version:Number(x.version??0)}])));}).catch(()=>undefined),[]);
 useEffect(()=>{const ctl=new AbortController();load(ctl.signal);return()=>ctl.abort();},[load]);
 const SETTING_OF:Record<string,string>={day:"pay_day_of_month",cut:"payroll_cutoff_day",m13:"thirteenth_month_enabled",remind:"pay_day_reminder_days",m13month:"thirteenth_month_pay_month",m13base:"thirteenth_month_base",m13share:"thirteenth_month_prorata",steps:"pay_run_approval_steps",cur:"pay_currency",
  bank:"pay_bank_transfer_enabled",momo:"pay_mobile_money_enabled",cash:"cash_payment_allowed",hours:"pay_hours_per_month",adv:"advance_max_percent_of_base",slip:"payslip_language"};
 const OPTIONS:Record<string,[string,string,string][]>={steps:[["2","Officer, director","Gestionnaire, directeur"],["3","Officer, accountant, director","Gestionnaire, comptable, directeur"]],
  m13base:[["BASE","Latest base pay","Dernier salaire de base"],["AVERAGE","Average base pay of the year","Moyenne des salaires de base de l’année"]],
  slip:[["BOTH","English and French","Anglais et français"],["EN","English","Anglais"],["FR","French","Français"]]};
 const zone=useFacilityProfile().timeZone??"";
 const heldOf=(k:string)=>held&&SETTING_OF[k]?held[SETTING_OF[k]]?.value:undefined;
 const valOf=(k:string)=>draft[k]??(heldOf(k)===undefined?"":String(heldOf(k)));
 const set=(k:string,v:string)=>setDraft(d=>({...d,[k]:v}));
 const changed=Object.keys(draft).filter(k=>SETTING_OF[k]&&draft[k]!==String(heldOf(k)??""));
 const send=async()=>{
  if(!changed.length||busy)return;
  if(why.trim().length<3){setErr(t("c.reason"));return;}
  setBusy(true);setErr(null);
  for(const k of changed){
   const key=SETTING_OF[k],h=held?.[key];
   const num=typeof h?.value==="number";
   const r=await call("POST",`facility-settings/${key}`,{body:{value:num?Number(draft[k]):draft[k],expectedVersion:h?.version??0,reason:why.trim()}});
   if(!r.ok){setBusy(false);setErr(refusal(lang,r));load();return;}
  }
  setBusy(false);setDraft({});setWhy("");load();say(t("c.saved"));
 };
 return <>
  <PayHead title={t("settings.title")} sub={t("settings.sub")} icon={Settings}/>
  {err&&<div className="crit" role="alert"><b>{err}</b></div>}
  <div className="su">
   <nav className="su-nav" aria-label={t("settings.sections")}>{SETTINGS.map(s=><button key={s.id} type="button" aria-current={s.id===sec} onClick={()=>setSec(s.id)}><s.icon aria-hidden="true"/><span>{l(s.en,s.fr)}</span></button>)}</nav>
   <div className="su-body"><section className="cx-card su-panel"><header><h2>{l(cur.en,cur.fr)}</h2><p>{cur.descEn?l(cur.descEn,cur.descFr??""):""}</p></header>
    {cur.rows.map(r=>{
     const label=l(r.en,r.fr);
     const live=!NOT_USED.has(r.k)&&!!SETTING_OF[r.k]&&held!==null&&mayEdit!==false;
     return <div className="su-row" key={r.k}><div><b>{label}</b><small>{NOT_USED.has(r.k)?l("Not in use yet: shown only.","Pas encore utilisé : affiché seulement."):r.helpEn?l(r.helpEn,r.helpFr??""):""}</small></div>
      {r.type==="lock"?<span className="su-lock"><Lock aria-hidden="true"/>{t("settings.always")}</span>
       :r.type==="toggle"?<label className="su-sw"><input type="checkbox" disabled={!live} aria-label={label} checked={valOf(r.k)==="1"} onChange={e=>set(r.k,e.target.checked?"1":"0")}/><span/><em>{valOf(r.k)===""?"—":valOf(r.k)==="1"?l("Yes","Oui"):l("No","Non")}</em></label>
       :r.type==="select"?<select disabled={!live} aria-label={label} value={r.k==="zone"?zone:valOf(r.k)} onChange={e=>set(r.k,e.target.value)}>
         {r.k==="zone"?<option value={zone}>{zone||"—"}</option>:r.k==="cur"?<option value={valOf(r.k)}>{valOf(r.k)||"—"}</option>:(OPTIONS[r.k]??[]).map(o=><option key={o[0]} value={o[0]}>{l(o[1],o[2])}</option>)}</select>
       :<div className="su-in"><input disabled={!live} aria-label={label} inputMode="numeric" value={valOf(r.k)} placeholder="—" onChange={e=>set(r.k,e.target.value)}/>{r.unit&&<b>{l(r.unit[0],r.unit[1])}</b>}</div>}</div>;})}
   </section>
   <div className="su-bar"><span>{changed.length?l(`${changed.length} change(s) not sent`,`${changed.length} changement(s) non envoyé(s)`):t("settings.noChange")}</span>
    <input placeholder={t("settings.reasonFor")} aria-label={t("c.reason")} value={why} onChange={e=>setWhy(e.target.value)} maxLength={300}/>
    <PayBtn label={t("settings.discard")} icon={Undo2} reason={changed.length?null:t("settings.nothingToDiscard")} onClick={()=>{setDraft({});setErr(null);}}/>
    <PayBtn kind="p" label={t("c.sendApproval")} icon={Check} busy={busy} reason={mayEdit===false?whoChanges("m24:rules_manage",lang):changed.length?null:t("settings.noChange")} onClick={()=>void send()}/></div></div>
  </div>
  {/* Changes waiting for a second person (drawing 9-hr: "Change waiting for approval", "Approve change"). The service refuses the proposer
      (approver_must_be_independent) and the panel explains why the proposer's own buttons are refused. */}
  <SettingProposals base="/api/hr/proxy/facility-settings" lang={lang}/>
 </>;
}

/* ---------------------------------------------------------------- notifications */
type Note={id:string;title:string;urgent:boolean;read:boolean;at:string|null;link:string|null};
const str=(v:unknown)=>typeof v==="string"?v:null;
/** Titles of the system carry both languages: the reader sees one (lib/app-shell/notice-words.ts). */
function parseInbox(body:unknown,lang:"en"|"fr"):Note[]|null{
 const list=Array.isArray(body)?body:body&&typeof body==="object"?((body as {items?:unknown[]}).items??(body as {notifications?:unknown[]}).notifications??null):null;
 if(!Array.isArray(list))return null;
 return list.filter((x):x is Record<string,unknown>=>!!x&&typeof x==="object").map(x=>{
  const sev=String(str(x.severity)??str(x.priority)??"").toUpperCase(),link=str(x.deep_link)??str(x.deepLink);
  return {id:String(x.item_id??x.itemId??x.notificationId??x.id??""),title:ownWords(String(x.title??x.subject??x.template_ref??x.templateKey??x.message??""),lang,noticeRef(x)),urgent:["CRITICAL","HIGH","URGENT"].includes(sev),
   read:x.acknowledged===true||x.read===true||x.state==="ACKNOWLEDGED"||x.status==="ACKNOWLEDGED"||x.status==="READ",at:str(x.created_at)??str(x.createdAt),
   link:link&&/^\/workforce\/[A-Za-z0-9/_?=&.-]*$/.test(link)?link:null};
 }).filter(n=>n.id);
}
export function Notifications(){
 const {t,lang}=usePay();
 const [state,setState]=useState<{phase:"loading"|"ready"|"failed"|"denied";items:Note[]}>({phase:"loading",items:[]});
 const [again,setAgain]=useState(0);const [problem,setProblem]=useState("");
 const keys=useRef(new Map<string,string>());
 useEffect(()=>{
  const ctl=new AbortController();
  void fetch("/api/operations/proxy/connectors/M37/inbox",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},signal:ctl.signal})
   // 403: this job has no inbox of its own. That is a right, not a failed read, and trying again would not help.
   .then(async r=>{if(r.status===403){if(!ctl.signal.aborted)setState({phase:"denied",items:[]});return;}const items=r.ok?parseInbox(await r.json().catch(()=>null),lang):null;if(!ctl.signal.aborted)setState(items?{phase:"ready",items}:{phase:"failed",items:[]});})
   .catch(()=>{if(!ctl.signal.aborted)setState({phase:"failed",items:[]});});
  return()=>ctl.abort();
 },[again,lang]);
 const ack=useCallback(async(id:string)=>{
  let key=keys.current.get(id);if(!key){key=uuidV4();keys.current.set(id,key);}
  try{
   const r=await fetch("/api/operations/proxy/connectors/M37/"+encodeURIComponent(id)+"/acknowledge",{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":key,...csrfHeader()},credentials:"same-origin",body:"{}"});
   if(r.status>0&&r.status<500&&r.status!==401)keys.current.delete(id);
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
  {state.phase==="denied"?<StateMessage kind="denied" title={t("notes.noInbox")} message={t("notes.noInboxHint")}/>:<PayList title={t("notes.title")} exportName="notifications" cols={[t("c.when"),t("notes.message"),t("notes.priority"),""]} rows={rows}
   loading={state.phase==="loading"} failure={state.phase==="failed"?{ok:false,kind:"unavailable",status:0,code:"hr_unavailable",details:[]}:null} onRetry={()=>setAgain(x=>x+1)}/>}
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
