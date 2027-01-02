"use client";
/** Monthly payroll (11-payroll.html: the run list, a run, and one person's line of the run). Connected to the payroll service: periods, calculate, submit, decide, reverse, export. */
import {facilityCurrencyCode,facilityToday} from "../../../lib/facility-profile";
import {ArrowLeft,Book,Calculator,CalendarPlus,Check,FileDown,Notebook,Printer,ReceiptText as Receipt,RefreshCw,Send,Trash2,Undo2,Landmark,Eye,X,CalendarDays,Banknote,Users,Building2,Wallet} from "lucide-react";
import {useRouter} from "next/navigation";
import {useMemo,useState} from "react";
import {call,showMoney} from "../../../lib/hr/client";
import {enumLabel} from "../../../lib/hr/i18n";
import {runState,runStateKey,sendWord,sentWord,waitsForCheck} from "../../../lib/hr/run-steps";
import type {Key as HrKey} from "../../../lib/hr/i18n";
import {compareAmounts,sumAmounts} from "../../../lib/hr/pay-money";
import {usePreview} from "../../drawn-support/DualPreview";
import {DwCard,DwKv,DwPill,DwWho} from "../dw/Dw";
import {fmtDay,fmtTime} from "../ui";
import {monthDays,onlyOldRates,payHome,runPeriod,runTone,type PayPreview,type RuleSet,type Adjustment,type Line,type Period,type Run} from "./data";
import {componentsDoc,payslipDoc,registerDoc,summaryDoc} from "./docs";
import {journalDoc,type JournalData} from "./printouts";
import {Acts,ActionFail,Alert,Crumb,Failed,Kpis,Loading,M24,NotConnected,PayBtn,PayForm,PayHead,PayList,Timeline,useApi,useCommand,usePay,refusal,type FieldSpec,type Page,type PayRow,type TimelineItem} from "./kit";
import {payHref} from "./routes";
import {allowanceMarks,allowanceMonths,lineName,notInstructed} from "../../../lib/hr/pay-items";

const cur=(x:{currency?:string})=>String(x.currency??"").trim();

/* ---------------------------------------------------------------- list */
export function RunsList({embedded,acts=true}:{embedded?:boolean;acts?:boolean}){
 const {t,lang}=usePay();
 const router=useRouter();
 const runs=useApi<Page<Run>>("runs",{page:0,size:100},[],true);
 const periods=useApi<{items:Period[]}>("periods",undefined,[]);
 const rules=useApi<RuleSet[]>("rule-sets",undefined,[]);
 // A new month opens with the codes of the latest month, or of the pay rules when it is the first: codes that match nothing pay nobody.
 const newMonth=()=>{const last=[...(periods.data?.items??[])].sort((a,b)=>b.periodEnd.localeCompare(a.periodEnd))[0],home=payHome(rules.data??[]);
  const d=last?monthDays(last.periodEnd,1):monthDays(facilityToday());
  return {employer:last?.employerCode??home.employer,country:last?.countryCode??home.country,currency:last?String(last.currency).trim():home.currency||facilityCurrencyCode()||"",start:d.start,end:d.end};};
 const [dlg,setDlg]=useState<null|"calc"|"period"|"preview">(null);
 const [seen,setSeen]=useState<PayPreview|null>(null);
 const fr=lang==="fr";
 // Said before anybody starts: a month that only rates of the old meaning cover is refused by the service.
 const blocked=(p:Period)=>onlyOldRates(p,rules.data??[]);
 const cmd=useCommand();
 const open=(periods.data?.items??[]).filter(p=>p.status==="OPEN");
 const rows:PayRow[]=(runs.data?.items??[]).map(r=>({key:r.id,search:`${runPeriod(r)} ${r.employerCode} ${r.runNo}`,
  status:{key:runStateKey(r),label:runState(lang,r),tone:runTone(r.status)},
  plain:[`${r.employerCode} · ${t("run.no",{n:r.runNo})}`,runPeriod(r),String(r.staffCount),`${showMoney(r.totalNet,lang)} ${cur(r)}`,runState(lang,r)],
  cells:[<><b>{r.employerCode} · {r.countryCode}</b><small>{t("run.no",{n:r.runNo})}</small></>,<>{runPeriod(r)}{r.plannedPayDate&&<small>{payDayWord(fr)}: {fmtDay(r.plannedPayDate)}</small>}</>,String(r.staffCount),<b>{showMoney(r.totalNet,lang)} {cur(r)}</b>,
   <DwPill tone={runTone(r.status)}>{runState(lang,r)}</DwPill>,
   <PayBtn label={t("c.open")} icon={Eye} href={payHref("runs",r.id)}/>]}));
 const oldWords=fr?"Les taux approuvés ont un autre sens : proposez-les de nouveau et faites-les approuver.":"The approved rates have another meaning: propose them again and have them approved.";
 const stopped=open.filter(blocked);
 const previewBtn=<PayBtn label={fr?"Aperçu":"Preview"} icon={Eye} need={M24.payrollPrepare} onClick={()=>setDlg("preview")} reason={periods.phase==="ready"&&open.length===0?t("runs.noOpenPeriod"):null}/>;
 const calcReason=periods.phase==="ready"&&open.length===0?t("runs.noOpenPeriod"):open.length>0&&stopped.length===open.length?oldWords:null;
 const calcFields:FieldSpec[]=[{name:"period",label:t("c.month"),type:"select",required:true,
  options:open.map(p=>({value:p.id,label:`${runPeriod(p)} · ${p.employerCode} · ${p.countryCode}`,...(blocked(p)?{off:oldWords}:{})}))}];
 const periodFields:FieldSpec[]=[
  {name:"employer",label:t("run.employer"),required:true,maxLength:32,hint:t("run.codeHint")},
  {name:"country",label:t("run.country"),required:true,maxLength:2,hint:t("run.codeHint")},
  {name:"currency",label:t("run.currency"),required:true,maxLength:3,hint:t("run.codeHint")},
  {name:"start",label:t("run.start"),type:"date",required:true},{name:"end",label:t("run.end"),type:"date",required:true}];
 return <>
  {!embedded&&<PayHead title={t("runs.title")} sub={t("runs.sub")} icon={CalendarDays} acts={<>
   <PayBtn kind="p" label={t("runs.calculate")} icon={Calculator} need={M24.payrollPrepare} onClick={()=>setDlg("calc")}
    reason={calcReason}/>
   {previewBtn}
   <PayBtn label={t("runs.newPeriod")} icon={CalendarPlus} need={M24.payrollPrepare} onClick={()=>setDlg("period")}/></>}/>}
  {embedded&&acts&&<Acts><PayBtn kind="p" label={t("runs.calculate")} icon={Calculator} need={M24.payrollPrepare} onClick={()=>setDlg("calc")} reason={calcReason}/>
   {previewBtn}
   <PayBtn label={t("runs.newPeriod")} icon={CalendarPlus} need={M24.payrollPrepare} onClick={()=>setDlg("period")}/></Acts>}
  <ActionFail failure={cmd.failure} onReload={()=>{runs.reload();cmd.clear();}}/>
  {stopped.length>0&&<Alert title={`${fr?"Paie impossible pour":"No payroll possible for"} ${stopped.map(runPeriod).join(", ")}`}
   text={`${oldWords} ${fr?"Un aperçu reste possible.":"A preview stays possible."}`} acts={<PayBtn label={t("ded.title")} icon={Landmark} href={payHref("deductions")}/>}/>}
  {seen&&<PreviewCard p={seen} onClose={()=>setSeen(null)}/>}
  <PayList title={t("runs.title")} exportName="payroll-runs" cols={[t("runs.run"),t("c.month"),t("c.staff"),t("c.net"),t("c.state"),""]} rows={rows}
   loading={runs.phase==="loading"} failure={runs.phase==="failed"?runs.failure:null} onRetry={runs.reload}/>
  {dlg==="preview"&&<PayForm title={fr?"Aperçu d’une paie":"Preview a payroll"} intro={fr?"Les chiffres sont calculés et affichés. Rien n’est enregistré, envoyé ni payé.":"The figures are worked out and shown. Nothing is kept, sent or paid."}
   fields={[{...calcFields[0],options:open.map(p=>({value:p.id,label:`${runPeriod(p)} · ${p.employerCode} · ${p.countryCode}`}))}]} submit={fr?"Afficher":"Show"} onClose={()=>setDlg(null)}
   onSubmit={async v=>{const r=await call<PayPreview>("GET",`periods/${v.period}/preview`);if(r.ok){setSeen(r.data);return null;}return refusal(lang,r);}}/>}
  {dlg==="calc"&&<PayForm title={t("runs.calculate")} fields={calcFields} submit={t("runs.calcSubmit")} onClose={()=>setDlg(null)}
   offReason={open.length===0?t("runs.noOpenPeriod"):undefined}
   onSubmit={async v=>{const r=await call<Run>("POST",`periods/${v.period}/runs`,{body:{}});if(r.ok){runs.reload();router.push(payHref("runs",r.data.id));return null;}return refusal(lang,r);}}/>}
  {dlg==="period"&&<PayForm title={t("runs.newPeriod")} intro={t("runs.periodIntro")} initial={newMonth()} fields={periodFields} submit={t("c.save")} onClose={()=>setDlg(null)}
   onSubmit={async v=>{
    const employer=v.employer.trim().toUpperCase(),country=v.country.trim().toUpperCase(),currency=v.currency.trim().toUpperCase();
    if(!/^[A-Z0-9_-]{1,32}$/.test(employer)||!/^[A-Z]{2}$/.test(country)||!/^[A-Z]{3}$/.test(currency))return t("run.codeHint");
    if(v.end<v.start)return t("run.endBefore");
    const r=await call("POST","periods",{body:{employerCode:employer,countryCode:country,currency,periodStart:v.start,periodEnd:v.end}});
    if(r.ok){periods.reload();return null;}
    return refusal(lang,r);}}/>}
 </>;
}

/** The figures of a month that were only worked out. The page forgets them when it is closed. */
function PreviewCard({p,onClose}:{p:PayPreview;onClose:()=>void}){
 const {t,lang}=usePay();
 const fr=lang==="fr",c=String(p.currency).trim();
 const cols=[t("c.employee"),t("c.gross"),t("run.deductions"),t("c.net")];
 return <DwCard title={`${fr?"Aperçu":"Preview"} · ${runPeriod(p)} · ${fr?"non enregistré":"not kept"}`} extra={<PayBtn label={fr?"Fermer":"Close"} icon={X} onClick={onClose}/>}>
  {p.oldMeaning.length>0&&<Alert title={fr?"Ces chiffres ne sont pas justes":"These figures are not right"} text={fr?`Les taux approuvés (version ${p.ruleVersion}) ont un autre sens pour ${p.oldMeaning.join(", ")}. Proposez-les de nouveau et faites-les approuver avant de payer.`
   :`The approved rates (version ${p.ruleVersion}) have another meaning for ${p.oldMeaning.join(", ")}. Propose them again and have them approved before anybody is paid.`}/>}
  <DwKv rows={[[t("c.gross"),`${showMoney(p.totalGross,lang)} ${c}`],[t("run.netToPay"),`${showMoney(p.totalNet,lang)} ${c}`],[t("run.employerCharges"),`${showMoney(p.totalEmployerCharges,lang)} ${c}`],[t("run.staffPaid"),String(p.staffCount)],
   ...(p.plannedPayDate?[[payDayWord(fr),fmtDay(p.plannedPayDate)] as [string,string]]:[]),...(p.thirteenthMonthBase?[[fr?"13e mois":"13th month",fr?"compris":"included"] as [string,string]]:[])]}/>
  <div className="cx-tb"><table className="list-rows" aria-label={fr?"Aperçu":"Preview"}><thead><tr>{cols.map(x=><th key={x} scope="col">{x}</th>)}</tr></thead>
   <tbody>{p.lines.map(x=><tr key={x.staffId}><td data-l={cols[0]}><div><DwWho name={[x.familyName,x.givenName].filter(Boolean).join(" ")} sub={x.staffNumber}/></div></td><td data-l={cols[1]}><div>{showMoney(x.gross,lang)}</div></td>
    <td data-l={cols[2]}><div>{showMoney(x.totalDeductions,lang)}</div></td><td data-l={cols[3]}><div><b>{showMoney(x.net,lang)}</b></div></td></tr>)}</tbody></table></div>
  {(p.leftOut?.people??[]).length>0&&<Timeline items={(p.leftOut?.people??[]).map(x=>({what:leftOutWords(x,t,lang)}))} empty=""/>}
 </DwCard>;
}
const payDayWord=(fr:boolean)=>fr?"Date de paiement prévue":"Planned pay date";
/** Why somebody is not in a run, and the approved grade that waits for a contract. */
function leftOutWords(x:NonNullable<Run["leftOut"]>["people"][number],t:ReturnType<typeof usePay>["t"],lang:string){
 const why=`${x.familyName} (${x.staffNumber}): ${t("run.warnLeftOut",{why:t(LEFT_OUT[x.status]??"run.why.ACTIVE")})}`;
 if(!(Number(x.gradeAmount??0)>0))return why;
 return `${why} ${lang==="fr"?`Le grade ${x.gradeCode} (${showMoney(x.gradeAmount,lang)}) ne paie pas sans contrat approuvé.`:`Grade ${x.gradeCode} (${showMoney(x.gradeAmount,lang)}) pays nothing without an approved contract.`}`;
}

/* ---------------------------------------------------------------- one run */
/** Why somebody who has not left has no line in the run. */
const LEFT_OUT:Record<string,"run.why.SUSPENDED"|"run.why.ONBOARDING"|"run.why.ACTIVE">={SUSPENDED:"run.why.SUSPENDED",ONBOARDING:"run.why.ONBOARDING",ACTIVE:"run.why.ACTIVE"};
export function RunDetail({id}:{id:string}){
 const {t,lang,who,hrt,say}=usePay();
 const router=useRouter();
 const run=useApi<Run>(`runs/${id}`,undefined,[],true);
 const r=run.data;
 const adj=useApi<{items:Adjustment[]}>(r?.periodId?`periods/${r.periodId}/adjustments`:null,undefined,[r?.version]);
 const periods=useApi<{items:Period[]}>("periods",undefined,[]);
 const cmd=useCommand();
 const [notPaidHere,setNotPaidHere]=useState(false);
 const [dlg,setDlg]=useState<null|"refuse"|"reverse">(null);
 const [file,setFile]=useState<{filename:string;content:string}|null>(null);
 const prev=usePreview(lang);
 const period=(periods.data?.items??[]).find(p=>p.id===r?.periodId);
 if(run.phase==="loading"&&!r)return <Loading/>;
 if(run.phase==="failed"&&run.failure&&!r)return <Failed failure={run.failure} onRetry={run.reload}/>;
 if(!r)return null;
 const c=cur(r),lines=r.lines??[],paid=["APPROVED","RECONCILED"].includes(r.status);
 const label=`${t("run.no",{n:r.runNo})} · ${runPeriod(r)} · ${showMoney(r.totalNet,lang)} ${c}`;
 const step=(path:string,body:Record<string,unknown>,msg:string,after?:()=>void)=>cmd.run(()=>call<Run>("POST",`runs/${r.id}/${path}`,{body}),()=>{after?.();run.reload();},msg);
 const pendingAdj=(adj.data?.items??[]).filter(a=>a.status==="REQUESTED");
 const warnings:string[]=[
  ...lines.filter(l=>{const k=compareAmounts(l.net,"0");return k!==null&&k<=0;}).map(l=>`${l.familyName} (${l.staffNumber}): ${t("run.warnNothing")}`),
  ...lines.filter(l=>{const d2=sumAmounts([l.totalDeductions,l.totalDeductions]);return d2!==null&&compareAmounts(d2,l.gross)===1;}).map(l=>`${l.familyName} (${l.staffNumber}): ${t("run.warnHalf")}`),
  ...(r.leftOut?.people??[]).map(x=>leftOutWords(x,t,lang)),
  ...(r.leftOut?.advancesNotPaidOut?[t("run.warnAdvances",{n:r.leftOut.advancesNotPaidOut})]:[]),
  ...(pendingAdj.length?[t("run.warnAdj",{n:pendingAdj.length})]:[]),
 ];
 const waits=(l:Line)=>r.heldPayWaiting===true&&l.staffId===r.heldStaffId;
 const heldLine=lines.find(waits),heldName=heldLine?[heldLine.familyName,heldLine.givenName].filter(Boolean).join(" "):t("run.heldSomeone");
 const lineRows:PayRow[]=lines.map(l=>({key:l.id,search:`${l.familyName} ${l.givenName??""} ${l.staffNumber}`,
  plain:[`${l.familyName} ${l.staffNumber}`,`${showMoney(l.gross,lang)}`,`${showMoney(l.totalDeductions,lang)}`,`${showMoney(l.net,lang)}`],
  cells:[<DwWho name={[l.familyName,l.givenName].filter(Boolean).join(" ")} sub={l.staffNumber}/>,showMoney(l.gross,lang),showMoney(l.totalDeductions,lang),<b>{showMoney(l.net,lang)}</b>,
   <Acts><PayBtn label={t("c.detail")} icon={Eye} href={payHref("runs",r.id,"line",l.id)}/>
    <PayBtn label={t("run.payslip")} icon={Printer} reason={!paid?t("run.afterApproval"):waits(l)?t("run.heldShort"):null} onClick={()=>prev.open(payslipDoc(lang,r,l))}/></Acts>]}));
 const history:TimelineItem[]=[
  {what:t("run.h.calculated"),when:r.createdAt?fmtTime(lang,r.createdAt):undefined,by:who(r.preparedBy)},
  ...(r.submittedBy||r.submittedAt?[{what:t("run.h.submitted"),when:r.submittedAt?fmtTime(lang,r.submittedAt):undefined,by:who(r.submittedBy)}]:[]),
  ...(r.checkedBy||r.checkedAt?[{what:t("run.h.checked"),when:r.checkedAt?fmtTime(lang,r.checkedAt):undefined,by:who(r.checkedBy)}]:[]),
  ...(r.approvedBy||r.approvedAt?[{what:r.status==="REJECTED"?t("run.h.rejected"):t("run.h.approved"),when:r.approvedAt?fmtTime(lang,r.approvedAt):undefined,by:who(r.approvedBy),note:r.status==="REJECTED"?r.decisionNote:undefined}]:[]),
  ...(r.heldApprovedBy?[{what:t("run.h.heldApproved"),when:r.heldApprovedAt?fmtTime(lang,r.heldApprovedAt):undefined,by:who(r.heldApprovedBy)}]:[]),
  ...(r.reversedBy||r.reversedAt?[{what:t("run.h.reversed"),when:r.reversedAt?fmtTime(lang,r.reversedAt):undefined,by:who(r.reversedBy),note:r.decisionNote}]:[]),
 ];
 const comp=componentsDoc(lang,r);
 const v=r.variance;
 return <>
  <Crumb label={t("runs.title")} href={payHref("runs")} id={t("run.no",{n:r.runNo})}/>
  <PayHead title={`${t("run.payroll")} ${runPeriod(r)}`} sub={[r.employerCode,r.countryCode,...(r.plannedPayDate?[`${payDayWord(lang==="fr")}: ${fmtDay(r.plannedPayDate)}`]:[]),...(r.thirteenthMonthBase?[lang==="fr"?"avec le 13e mois":"with the 13th month"]:[])].join(" · ")} icon={CalendarDays} acts={<>
   <DwPill tone={runTone(r.status)}>{runState(lang,r)}</DwPill>
   {r.status==="CALCULATED"&&<><PayBtn kind="p" label={t(sendWord(r))} icon={Send} need={M24.payrollPrepare} busy={cmd.busy} confirmFor={label} onClick={()=>void step("submit",{expectedVersion:r.version},t(sentWord(r)))}/>
    <PayBtn label={t("run.delete")} icon={Trash2} reason={t("run.deleteOff")}/></>}
   {/* A 3-step run is checked first, then approved by another person; a 2-step run is approved at once. */}
   {r.status==="SUBMITTED"&&r.approvalSteps===3&&!r.checkedBy&&<><PayBtn kind="p" label={t("run.check")} icon={Check} need={M24.payrollApprove} busy={cmd.busy} confirmFor={label} reason={r.preparedByMe===true?t("run.selfPrepared"):null}
     onClick={()=>void step("check",{expectedVersion:r.version},t("run.submitted"))}/>
    <PayBtn label={t("run.sendBack")} icon={Undo2} need={M24.payrollApprove} onClick={()=>setDlg("refuse")}/></>}
   {r.status==="SUBMITTED"&&!(r.approvalSteps===3&&!r.checkedBy)&&<><PayBtn kind="p" label={t("run.approve")} icon={Check} need={M24.payrollApprove} busy={cmd.busy} confirmFor={label} reason={r.preparedByMe===true?t("run.selfPrepared"):r.checkedByMe===true?t("run.selfChecked"):r.ownPayUnknown===true&&!notPaidHere?t("run.sayNotPaid"):null}
     onClick={()=>void step("decision",{expectedVersion:r.version,approve:true,...(r.ownPayUnknown===true?{notPaidHere}:{})},r.paysMe===true?t("run.approvedOwnHeld"):t("c.approved"))}/>
    <PayBtn label={t("run.sendBack")} icon={Undo2} need={M24.payrollApprove} reason={r.preparedByMe===true?t("run.selfPrepared"):r.checkedByMe===true?t("run.selfChecked"):null} onClick={()=>setDlg("refuse")}/></>}
   {(r.status==="REJECTED"||r.status==="REVERSED")&&period?.status==="OPEN"&&<PayBtn kind="p" label={t("run.recalc")} icon={RefreshCw} need={M24.payrollPrepare} busy={cmd.busy}
     onClick={()=>void cmd.run(()=>call<Run>("POST",`periods/${r.periodId}/runs`,{body:{}}),d=>router.push(payHref("runs",d.id)),t("run.recalculated"))}/>}
   {r.status==="APPROVED"&&<>{r.paymentFile!==false&&<PayBtn kind="p" label={t("run.makeFile")} icon={FileDown} need={M24.exportRun} busy={cmd.busy}
     onClick={()=>void cmd.run(()=>call<{filename:string;content:string;leftOut?:string[]}>("POST",`runs/${r.id}/export`,{body:{}}),d=>{setFile(d);downloadCsv(d);say(d.leftOut?.length?t("run.fileMadeSome",{who:notInstructed(d.leftOut,lines)}):t("run.fileMade"));})}/>}
    <PayBtn label={t("run.reverse")} icon={Undo2} need={M24.payrollApprove} onClick={()=>setDlg("reverse")}/></>}
  </>}/>
  <ActionFail failure={cmd.failure} onReload={()=>{run.reload();cmd.clear();}}/>
  {(r.status==="REJECTED"||r.status==="REVERSED")&&r.decisionNote&&<Alert title={t("run.sentBack")} text={r.decisionNote}/>}
  {/* Said before the press: a person who checks can neither approve nor send back afterwards. */}
  {waitsForCheck(r)&&r.preparedByMe!==true&&<p className="fnote">{t("run.checkerNote")}</p>}
  {r.status==="SUBMITTED"&&r.paysMe===true&&(r.approvalSteps!==3||!!r.checkedBy)&&<p className="fnote" role="status">{t("run.paysMe")}</p>}
  {r.status==="SUBMITTED"&&r.ownPayUnknown===true&&r.preparedByMe!==true&&(r.approvalSteps!==3||!!r.checkedBy)&&<label className="fnote"><input type="checkbox" checked={notPaidHere} onChange={e=>setNotPaidHere(e.target.checked)}/> {t("run.notPaidHere")}</label>}
  {r.status==="APPROVED"&&r.heldPayWaiting===true&&<Alert title={t("run.heldTitle",{who:heldName})} text={r.heldPayIsMine===true?t("run.heldMine"):t("run.heldText")}
   acts={<PayBtn kind="p" label={t("run.heldApprove")} icon={Check} need={M24.payrollApprove} busy={cmd.busy} confirmFor={heldLine?`${heldName} · ${showMoney(heldLine.net,lang)} ${c}`:heldName}
    reason={r.heldPayIsMine===true?t("run.heldOwn"):r.preparedByMe===true?t("run.selfPrepared"):null} onClick={()=>void step("held-pay/approval",{expectedVersion:r.version},t("run.heldApproved"))}/>}/>}
  <Kpis items={[
   {label:t("c.gross"),value:r.totalGross!==undefined?`${showMoney(r.totalGross,lang)} ${c}`:"—",icon:Banknote},
   {label:t("run.netToPay"),value:`${showMoney(r.totalNet,lang)} ${c}`,icon:Wallet,tone:"ok"},
   {label:t("run.staffPaid"),value:r.staffCount,icon:Users},
   {label:t("run.employerCharges"),value:r.totalEmployerCharges!==undefined?`${showMoney(r.totalEmployerCharges,lang)} ${c}`:"—",icon:Building2},
  ]}/>
  {warnings.length>0&&<DwCard title={t("run.checkBefore")}><Timeline items={warnings.map(w=>({what:w}))} empty=""/></DwCard>}
  <DwCard title={hrt("pa.var.title")}>
   <p className="fnote">{hrt("pa.var.intro")}</p>
   {!v||!v.previousRunId?<p>{hrt("pa.var.none")}</p>:<>
    <DwKv rows={[
     [hrt("pa.var.previous"),`${fmtDay(v.previousPeriodStart)} → ${fmtDay(v.previousPeriodEnd)}`],
     ...(v.currencyChanged?[]:[
      [hrt("pa.var.grossDelta"),`${showMoney(v.totalGrossDelta,lang)} ${c}`] as [string,string],[hrt("pa.var.netDelta"),`${showMoney(v.totalNetDelta,lang)} ${c}`] as [string,string]]),
     [hrt("pa.var.staffDelta"),String(v.staffCountDelta??"—")]]}/>
    {v.currencyChanged&&<NotConnected reason={hrt("pa.var.currencyChanged")}/>}
    {!v.currencyChanged&&v.lines.length===0&&<p>{hrt("pa.var.noLines")}</p>}
    {v.lines.length>0&&<div className="cx-tb"><table className="list-rows" aria-label={hrt("pa.var.title")}>
     <thead><tr><th scope="col">{t("c.employee")}</th><th scope="col">{t("c.state")}</th><th scope="col">{hrt("pa.var.prevNet")}</th><th scope="col">{hrt("pa.var.curNet")}</th><th scope="col">{hrt("pa.var.delta")}</th></tr></thead>
     <tbody>{v.lines.map(v=><tr key={v.staffId}><td data-l={t("c.employee")}><div>{v.staffNumber??"—"}</div></td><td data-l={t("c.state")}><div>{hrt(("pa.var."+v.kind) as HrKey)}</div></td>
      <td data-l={hrt("pa.var.prevNet")}><div>{showMoney(v.previousNet,lang)}</div></td><td data-l={hrt("pa.var.curNet")}><div>{showMoney(v.net,lang)}</div></td><td data-l={hrt("pa.var.delta")}><div><b>{showMoney(v.netDelta,lang)}</b></div></td></tr>)}</tbody></table></div>}
    {v.truncated&&<p className="fnote">{hrt("pa.var.truncated")}</p>}</>}
  </DwCard>  <PayList title={t("run.lines")} exportName={`payroll-${runPeriod(r)}`} cols={[t("c.employee"),t("c.gross"),t("run.deductions"),t("c.net"),""]} rows={lineRows}/>
  <DwCard title={t("run.documents")}>
   <div className="cx-row">
    <PayBtn label={t("doc.register")} icon={Book} onClick={()=>prev.open(registerDoc(lang,r))}/>
    <PayBtn label={t("doc.summary")} icon={Printer} onClick={()=>prev.open(summaryDoc(lang,r))}/>
    <PayBtn label={t("doc.components")} icon={Receipt} reason={comp?null:t("doc.noComponents")} onClick={()=>comp&&prev.open(comp)}/>
    <PayBtn label={t("doc.entry")} icon={Notebook} reason={paid?null:t("run.afterApproval")} busy={cmd.busy}
     onClick={()=>void cmd.run(()=>call<JournalData>("GET",`runs/${r.id}/journal`),d=>prev.open(journalDoc(lang,d)))}/>
   </div></DwCard>
  {file&&<p><button type="button" className="button-secondary b" onClick={()=>downloadCsv(file)}><FileDown aria-hidden="true"/><span>{t("run.download")}: {file.filename}</span></button></p>}
  {paid&&<PayBtn kind="p" label={t("run.payFiles")} icon={Landmark} href={payHref("payments",r.id)}/>}
  <DwCard title={hrt("pa.auth.title")}><DwKv rows={[
   [hrt("pa.auth.preparedBy"),who(r.preparedBy)??hrt("pa.auth.pending")],[hrt("pa.auth.submittedBy"),who(r.submittedBy)??hrt("pa.auth.pending")],
   [hrt("pa.auth.decidedBy"),who(r.approvedBy)??hrt("pa.auth.pending")],...(r.reversedBy?[[hrt("pa.auth.reversedBy"),who(r.reversedBy)??"—"] as [string,string]]:[])]}/></DwCard>  <DwCard title={t("run.adjustments")}>
   {adj.phase==="failed"&&adj.failure?<Failed failure={adj.failure} onRetry={adj.reload}/>:(adj.data?.items??[]).length===0?<p>{t("c.none")}</p>:
    <ul className="tl">{(adj.data?.items??[]).map(a=><li key={a.id}><b>{enumLabel(lang,"adj",a.kind)} · {showMoney(a.amount,lang)} {c}</b>
     <small>{[a.familyName,a.staffNumber].filter(Boolean).join(" · ")} · {enumLabel(lang,"adjst",a.status)}{a.kind==="ALLOWANCE"?` · ${allowanceMonths(lang,a)} · ${allowanceMarks(lang,{taxable:a.taxable,cnps:a.cnpsCounted})}`:""}</small><span>{a.reason}</span></li>)}</ul>}
  </DwCard>
  <DwCard title={t("c.history")}><Timeline items={[...history].reverse()} empty={t("run.nothingRecorded")}/></DwCard>
  {dlg==="refuse"&&<PayForm title={t("run.sendBack")} fields={[{name:"why",label:t("run.whatMustChange"),type:"area",required:true,maxLength:300}]} submit={t("c.save")} onClose={()=>setDlg(null)}
   onSubmit={async v=>{const x=await call("POST",`runs/${r.id}/decision`,{body:{expectedVersion:r.version,approve:false,note:v.why.trim()}});if(x.ok){run.reload();return null;}return refusal(lang,x);}}/>}
  {dlg==="reverse"&&<PayForm title={t("run.reverse")} intro={t("run.reverseIntro")} fields={[{name:"why",label:t("c.reason"),type:"area",required:true,maxLength:300}]} submit={t("run.reverseSubmit")} onClose={()=>setDlg(null)}
   onSubmit={async v=>{const x=await call("POST",`runs/${r.id}/reversal`,{body:{expectedVersion:r.version,reason:v.why.trim()}});if(x.ok){run.reload();return null;}return refusal(lang,x);}}/>}
  {prev.node}
 </>;
}

function downloadCsv(d:{filename:string;content:string}){
 const url=URL.createObjectURL(new Blob([d.content],{type:"text/csv;charset=utf-8"}));
 const a=document.createElement("a");a.href=url;a.download=d.filename;a.rel="noopener";document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
}

/* ---------------------------------------------------------------- one person's line */
export function RunLine({runId,lineId}:{runId:string;lineId:string}){
 const {t,lang}=usePay();
 const run=useApi<Run>(`runs/${runId}`,undefined,[]);
 const prev=usePreview(lang);
 const r=run.data;
 const line:Line|undefined=useMemo(()=>(r?.lines??[]).find(l=>l.id===lineId),[r,lineId]);
 if(run.phase==="loading"&&!r)return <Loading/>;
 if(run.phase==="failed"&&run.failure&&!r)return <Failed failure={run.failure} onRetry={run.reload}/>;
 if(!r||!line)return <><Crumb label={t("runs.title")} href={payHref("runs")} id={runId}/><NotConnected reason={t("c.notFound")}/></>;
 const c=cur(line)||cur(r),name=[line.familyName,line.givenName].filter(Boolean).join(" ");
 const paid=["APPROVED","RECONCILED"].includes(r.status);
 const rows:PayRow[]=[
  ...line.breakdown.filter(b=>b.kind!=="EMPLOYER_CONTRIBUTION").map((b,i)=>({key:`b${i}`,search:b.code,plain:[],cells:[lineName(lang,b),`${b.kind==="EARNING"?"":"− "}${showMoney(b.amount,lang)}`]})),
 ];
 return <>
  <Crumb label={`${t("run.payroll")} ${runPeriod(r)}`} href={payHref("runs",r.id)} id={name}/>
  <PayHead title={name} sub={`${line.staffNumber} · ${t("run.no",{n:r.runNo})}`} icon={Receipt} acts={<>
   <PayBtn label={t("run.backToRun")} icon={ArrowLeft} href={payHref("runs",r.id)}/>
   <PayBtn label={t("run.payFile")} icon={Eye} href={payHref("staff",line.staffId)}/>
   <PayBtn label={t("run.payslip")} icon={Printer} reason={!paid?t("run.afterApproval"):r.heldPayWaiting===true&&line.staffId===r.heldStaffId?t("run.heldShort"):null} onClick={()=>prev.open(payslipDoc(lang,r,line))}/></>}/>
  <DwCard title={t("run.calculation")}>
   <div className="cx-tb"><table className="list-rows" aria-label={t("run.calculation")}>
    <thead><tr><th scope="col">{t("run.line")}</th><th scope="col">{t("c.amount")}</th></tr></thead>
    <tbody>
     {rows.map(x=><tr key={x.key}><td data-l={t("run.line")}><div>{x.cells[0]}</div></td><td data-l={t("c.amount")}><div>{x.cells[1]}</div></td></tr>)}
     <tr><td data-l={t("run.line")}><div><b>{t("c.gross")}</b></div></td><td data-l={t("c.amount")}><div><b>{showMoney(line.gross,lang)} {c}</b></div></td></tr>
     <tr><td data-l={t("run.line")}><div>{t("run.deductions")}</div></td><td data-l={t("c.amount")}><div>− {showMoney(line.totalDeductions,lang)} {c}</div></td></tr>
     <tr><td data-l={t("run.line")}><div><b>{t("run.netToPay")}</b></div></td><td data-l={t("c.amount")}><div><b>{showMoney(line.net,lang)} {c}</b></div></td></tr>
    </tbody></table></div>
  </DwCard>
  {prev.node}
 </>;
}
