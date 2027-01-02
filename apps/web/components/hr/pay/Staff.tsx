"use client";
/** Staff pay files (11-payroll.html): the list with gross and net, and one person's pay file. Read from the staff register and the payroll runs. */
import {Check,DoorOpen,Eye,FileBadge,IdCard,Layers,Plus,Users,CircleUser,Printer,X} from "lucide-react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {useState} from "react";
import {certificateRefusal,hireDateText} from "../../../lib/hr/hire-date";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {call,showMoney} from "../../../lib/hr/client";
import {enumLabel} from "../../../lib/hr/i18n";
import {runState} from "../../../lib/hr/run-steps";
import {usePreview} from "../../drawn-support/DualPreview";
import {DwCard,DwEmpty,DwKv,DwPill,DwWho} from "../dw/Dw";
import {fmtDay,fmtTime} from "../ui";
import {requestTone,runPeriod,runTone,type AccountChange,type Run,type StaffRow} from "./data";
import {payslipDoc} from "./docs";
import {NcForm,type NcKind} from "./forms";
import {useAllAdjustments,useRunLines} from "./hooks";
import {Acts,Alert,Crumb,Failed,Loading,M24,PayBtn,PayHead,PayList,Timeline,useApi,useCommand,usePay,refusal,ActionFail,type Page,type PayRow} from "./kit";
import {GiveAllowance} from "./RegisterData";
import {advanceKind,LiveRegisterForm} from "./RegisterLive";
import {payHref} from "./routes";
import type {PayFile} from "../../../lib/hr/people/source";
import {allowanceMarks,allowanceMonths,lineName} from "../../../lib/hr/pay-items";
import {certDoc} from "./printouts";
import {idOf} from "../../../lib/hr/people/source";
import {departmentName,jobTitle} from "../../../lib/service-names";

type Contract={id:string;contractVersion:number;employerCode:string;countryCode:string;currency:string;payBasis:string;baseAmount:string;effectiveFrom:string;effectiveTo?:string|null;status:string};
type Detail=StaffRow&{contracts?:Contract[];history?:{eventId:string;action:string;fromStatus?:string|null;toStatus?:string|null;actorId?:string|null;occurredAt:string}[];classification?:string};

const METHODS=["BANK","MOMO","CASH"];
const METHOD_WORD:Record<string,[string,string]>={BANK:["Bank","Banque"],MOMO:["Mobile money","Mobile money"],CASH:["Cash","Espèces"]};
const METHOD_CHIP:Record<string,string>={BANK:"BANK",MOBILE_MONEY:"MOMO",CASH:"CASH"};

/** The department as people call it. The staff file only carries the code, which stays when the list of departments cannot be read. */
function useDepartmentWords(){
 const {lang}=usePay();
 const org=useApi<{departments?:{code:string;name:string}[]}>("organisation",undefined,[]);
 const names=new Map((org.data?.departments??[]).map(d=>[d.code,d.name]));
 return (code:string)=>departmentName(names.get(code)??code,lang);
}

export function StaffList(){
 const department=useDepartmentWords();
 const {t,lang}=usePay();
 const staff=useApi<Page<StaffRow>>("staff",{status:"ACTIVE",page:0,size:100},[],true);
 const lines=useRunLines(undefined,1);
 const last=lines.runs[0];
 const byStaff=new Map(lines.items.map(x=>[x.line.staffId,x.line]));
 const methods=useApi<{items:{staffId:string;method:string}[];counts:{method:string;people:number|string}[]}>("payment-methods",undefined,[],true);   // V521
 const methodOf=new Map((methods.data?.items??[]).map(m=>[m.staffId,METHOD_CHIP[m.method]??m.method]));
 const [chip,setChip]=useState<string|null>(null);
 const rows:PayRow[]=(staff.data?.items??[]).filter(s=>!chip||methodOf.get(s.id)===chip).map(s=>{
  const l=byStaff.get(s.id);
  const name=`${s.familyName} ${s.givenName}`;
  return {key:s.id,search:`${name} ${s.staffNumber} ${s.staffId??""} ${s.departmentCode} ${department(s.departmentCode)}`,
   plain:[`${name} ${idOf(s)}`,l?showMoney(l.gross,lang):"—",l?showMoney(l.net,lang):"—"],
   cells:[<DwWho name={name} sub={`${idOf(s)} · ${jobTitle(s.positionTitle,lang)} · ${department(s.departmentCode)}`}/>,l?showMoney(l.gross,lang):"—",l?<b>{showMoney(l.net,lang)}</b>:"—",
    <PayBtn label={t("c.open")} icon={Eye} href={payHref("staff",s.id)}/>]};
 });
 return <>
  <PayHead title={t("staff.title")} sub={t("staff.sub")} icon={Users}/>
  {last&&<p className="fnote">{t("staff.fromRun",{period:runPeriod(last),n:last.runNo})}</p>}
  {lines.phase==="failed"&&lines.failure&&<Failed failure={lines.failure} onRetry={lines.reload}/>}
  <PayList title={t("staff.title")} exportName="staff-pay" cols={[t("c.employee"),t("c.gross"),t("c.net"),""]} rows={rows}
   loading={staff.phase==="loading"} failure={staff.phase==="failed"?staff.failure:null} onRetry={staff.reload}
   top={<><div className="cx-chips" role="group" aria-label={t("c.method")}>
    <button type="button" aria-pressed={chip===null} onClick={()=>setChip(null)}>{t("c.all")}<em>{(staff.data?.items??[]).length}</em></button>
    {METHODS.map(m=>{const ready=methods.phase==="ready";const n=[...methodOf.values()].filter(x=>x===m).length;
     return <button key={m} type="button" aria-pressed={chip===m} disabled={!ready} title={ready?undefined:t("staff.methodOff")} onClick={()=>setChip(chip===m?null:m)}>{METHOD_WORD[m][lang==="fr"?1:0]}<em>{ready?n:"—"}</em></button>;})}</div>
    {methods.phase==="failed"&&<div className="cx-bar"><p className="fnote">{t("staff.methodOff")}</p></div>}</>}/>
 </>;
}

export function StaffRecord({id}:{id:string}){
 const {t,lang,who}=usePay();
 const router=useRouter();
 const s=useApi<Detail>(`staff/${id}`,undefined,[]);
 const acct=useApi<Page<AccountChange>>("payment-account-changes",{staffId:id,size:20},[]);
 const debts=useApi<Page<{id:string;kind:string;totalAmount:string;leftAmount:string}>>("advances",{staffId:id,status:"APPROVED",size:20},[]);
 const lines=useRunLines(id,6);
 // The CNPS and tax numbers of the pay file, and the allowances of the last months, asked or approved.
 const file=useApi<PayFile>(`staff/${id}/pay-file`,undefined,[]);
 const adj=useAllAdjustments(6);
 const allowances=adj.items.filter(a=>a.kind==="ALLOWANCE"&&a.staffId===id&&a.status!=="REJECTED");
 const monthOf=(periodId?:string)=>{const p=adj.periods.find(x=>x.id===periodId);return p?runPeriod(p):"";};
 const prev=usePreview(lang);
 const [form,setForm]=useState<NcKind|null>(null);
 // V737: approved grades for "Change grade or step"; the proposal is approved by another person (never the proposer or the person)
 const grades=useApi<Page<{id:string;code:string;nameEn:string;nameFr:string;maxStep?:number}>>(form==="stepChange"?"pay-grades":null,{status:"APPROVED",size:100},[form]);
 const gradeOptions=(grades.data?.items??[]).map(g=>[g.id,`${g.code} · ${lang==="fr"?g.nameFr:g.nameEn}`,g.maxStep] as [string,string,number?]);
 /** Proposes a salary grade and step for this person; it counts only after a second person approves. */
 const proposeGrade=async(v:Record<string,string>)=>{const r=await call("POST",`staff/${id}/grade-assignments`,{body:{gradeId:v.grade,step:Number(v.step)}});
  if(r.ok){setForm(null);assign.reload();return null;}return refusal(lang,r);};
 // the open grade proposal, decided by a second person (never the proposer or the person; refused by the service otherwise)
 const department=useDepartmentWords();
 const assign=useApi<{current?:{gradeCode:string;step:number;monthlyBase?:string}|null;proposed:{id:string;version:number;gradeCode:string;step:number}|null}>(`staff/${id}/grade-assignments`,undefined,[]);
 const open=assign.data?.proposed??null;
 const gradeCmd=useCommand();
 /** A refused decision says why, beside the two buttons. */
 const decideGrade=async(approve:boolean)=>{if(!open)return;await gradeCmd.run(()=>call("POST",`grade-assignments/${open.id}/decision`,{body:{expectedVersion:open.version,approve,note:approve?undefined:(lang==="fr"?"Refusé à la revue de paie":"Refused at pay review")}}),()=>assign.reload());};
 if(s.phase==="loading"&&!s.data)return <Loading/>;
 if(s.phase==="failed"&&s.failure&&!s.data)return <Failed failure={s.failure} onRetry={s.reload}/>;
 const d=s.data;
 if(!d)return null;
 const name=`${d.familyName} ${d.givenName}`;
 const contract=(d.contracts??[]).find(c=>c.status==="ACTIVE")??d.contracts?.[0];
 const latest=lines.items[0];
 // A grade pays nobody by itself: pay follows the approved contract. Nothing is changed here, it is only said.
 const held=(d.contracts??[]).find(c=>c.status==="ACTIVE"),grade=assign.data?.current;
 const gradeOnly=!!grade&&Number(grade.monthlyBase??0)>0&&(!held||Number(held.baseAmount)===0);
 const paid=(r:Run)=>["APPROVED","RECONCILED"].includes(r.status);
 const approved=(acct.data?.items??[]).filter(a=>a.status==="APPROVED");
 const slipRows:PayRow[]=lines.items.map(({run,line})=>({key:run.id+line.id,search:runPeriod(run),plain:[],
  cells:[runPeriod(run),showMoney(line.net,lang),<DwPill tone={runTone(run.status)}>{runState(lang,run)}</DwPill>,
   <PayBtn label={t("run.payslip")} icon={Printer} reason={paid(run)?null:t("run.afterApproval")} onClick={()=>prev.open(payslipDoc(lang,run,line))}/>]}));
 return <>
  <Crumb label={t("staff.title")} href={payHref("staff")} id={idOf(d)}/>
  <PayHead title={name} sub={`${jobTitle(d.positionTitle,lang)} · ${department(d.departmentCode)}`} icon={CircleUser} acts={<>
   <PayBtn kind="p" label={t("staff.changeGrade")} icon={Layers} need={M24.payrollPrepare} onClick={()=>setForm("stepChange")}/>
   <PayBtn label={t("staff.final")} icon={DoorOpen} need={M24.payrollPrepare} onClick={()=>setForm("settlementNew")}/></>}/>
  {gradeOnly&&<Alert title={lang==="fr"?"Ce grade ne paie personne sans contrat":"This grade pays nobody without a contract"}
   text={lang==="fr"?`Le grade ${grade.gradeCode}, échelon ${grade.step}, vaut ${showMoney(grade.monthlyBase,lang)} par mois, mais ${held?"le contrat approuvé porte un montant de 0":"aucun contrat n’est approuvé"}. Saisissez le salaire dans un contrat du dossier du personnel et faites-le approuver.`
    :`Grade ${grade.gradeCode}, step ${grade.step}, is worth ${showMoney(grade.monthlyBase,lang)} a month, but ${held?"the approved contract has an amount of 0":"no contract is approved"}. Write the salary in a contract of the staff file and have it approved.`}/>}
  <div className="stack"><div>
   <DwCard title={t("staff.calc")}>
    {lines.phase==="loading"&&!latest?<Loading/>:lines.phase==="failed"&&lines.failure?<Failed failure={lines.failure} onRetry={lines.reload}/>:!latest?<DwEmpty>{t("staff.noRun")}</DwEmpty>:<>
     <p className="fnote">{t("staff.fromRun",{period:runPeriod(latest.run),n:latest.run.runNo})}</p>
     <div className="cx-tb"><table className="list-rows" aria-label={t("staff.calc")}>
      <thead><tr><th scope="col">{t("run.line")}</th><th scope="col">{t("c.amount")}</th></tr></thead>
      <tbody>
       {latest.line.breakdown.filter(b=>b.kind!=="EMPLOYER_CONTRIBUTION").map((b,i)=><tr key={i}><td data-l={t("run.line")}><div>{lineName(lang,b)}</div></td><td data-l={t("c.amount")}><div>{b.kind==="EARNING"?"":"− "}{showMoney(b.amount,lang)}</div></td></tr>)}
       <tr><td data-l={t("run.line")}><div><b>{t("c.gross")}</b></div></td><td data-l={t("c.amount")}><div><b>{showMoney(latest.line.gross,lang)} {String(latest.line.currency).trim()}</b></div></td></tr>
       <tr><td data-l={t("run.line")}><div><b>{t("run.netToPay")}</b></div></td><td data-l={t("c.amount")}><div><b>{showMoney(latest.line.net,lang)} {String(latest.line.currency).trim()}</b></div></td></tr>
      </tbody></table></div>
     <Link className="lnk" href={payHref("runs",latest.run.id,"line",latest.line.id)}>{t("c.detail")}</Link></>}
   </DwCard>
   <DwCard title={t("staff.payslips")} extra={<PayBtn label={t("staff.certificate")} icon={FileBadge} reason={certificateRefusal(d,lang==="fr")??(lines.items.some(x=>paid(x.run))?null:t("staff.noRun"))}
    onClick={()=>prev.open(certDoc(lang,{name,staffNumber:d.staffNumber,signInId:d.staffId??null,position:jobTitle(d.positionTitle,lang),hireDate:fmtDay(d.hireDate)},
     lines.items.filter(x=>paid(x.run)).slice(0,3).map(x=>({period:runPeriod(x.run),gross:x.line.gross,net:x.line.net,currency:String(x.line.currency||x.run.currency)}))))}/>}>
    {lines.phase==="ready"&&slipRows.length===0?<DwEmpty>{t("payslips.none")}</DwEmpty>:
     <div className="cx-tb"><table className="list-rows" aria-label={t("staff.payslips")}>
      <thead><tr><th scope="col">{t("c.month")}</th><th scope="col">{t("c.net")}</th><th scope="col">{t("c.state")}</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
      <tbody>{slipRows.map(r=><tr key={r.key}>{r.cells.map((c,i)=><td key={i}><div>{c}</div></td>)}</tr>)}</tbody></table></div>}
   </DwCard>
  </div><div>
   <DwCard title={t("staff.numbers")}>
    <DwKv rows={[[t("staff.number"),d.staffNumber],[t("staff.id"),d.staffId??"—"],[t("staff.hired"),hireDateText(d,lang==="fr",fmtDay)],
     [t("staff.contract"),contract?`${showMoney(contract.baseAmount,lang)} ${String(contract.currency).trim()} · ${enumLabel(lang,"basis",contract.payBasis)}`:t("staff.noContract")],
     [t("staff.account"),approved[0]?.accountMask??t("c.unknown")],["CNPS · NIU",file.phase==="ready"?`${file.data?.registration?.cnpsNumber||t("c.unknown")} · ${file.data?.registration?.taxNumber||t("c.unknown")}`:file.phase==="loading"?t("c.loading"):t("c.unknown")]]}/>
    <Acts><PayBtn label={t("staff.askAccount")} icon={IdCard} href={`${screenPath("M24-S02")}?staffId=${d.id}`}/></Acts>
    <p className="fnote">{t("staff.accountNote")}</p>
    {/* A grade somebody proposed waits here for the second person; the page head keeps two steps. */}
    <ActionFail failure={gradeCmd.failure} onReload={()=>{assign.reload();gradeCmd.clear();}}/>
    {open&&<Acts>
     <PayBtn kind="p" busy={gradeCmd.busy} label={`${lang==="fr"?"Approuver le grade":"Approve grade"} ${open.gradeCode} · ${open.step}`} icon={Check} need={M24.payrollApprove} onClick={()=>void decideGrade(true)}/>
     <PayBtn busy={gradeCmd.busy} label={lang==="fr"?"Refuser le grade":"Refuse grade"} icon={X} need={M24.payrollApprove} onClick={()=>void decideGrade(false)}/></Acts>}
   </DwCard>
   <DwCard title={t("allowances.title")} extra={<PayBtn label={t("staff.addAllowance")} icon={Plus} need={M24.payrollPrepare} onClick={()=>setForm("allowanceGive")}/>}>{adj.phase==="failed"&&adj.failure?<Failed failure={adj.failure} onRetry={adj.reload}/>:adj.phase==="loading"&&!adj.items.length?<Loading/>:
    !allowances.length?<DwEmpty>{t("c.none")}</DwEmpty>:<DwKv rows={allowances.map(a=>[`${a.reason} · ${monthOf(a.periodId)} · ${allowanceMonths(lang,a)} · ${allowanceMarks(lang,{taxable:a.taxable,cnps:a.cnpsCounted})}`,
     <span key={a.id}>{showMoney(a.amount,lang)} <DwPill tone={requestTone(a.status)}>{enumLabel(lang,"adjst",a.status)}</DwPill></span>])}/>}</DwCard>
   <DwCard title={t("advances.title")}>{debts.phase==="failed"&&debts.failure?<Failed failure={debts.failure} onRetry={debts.reload}/>:debts.phase==="loading"&&!debts.data?<Loading/>:
    !(debts.data?.items??[]).length?<DwEmpty>{t("c.none")}</DwEmpty>:<DwKv rows={(debts.data?.items??[]).map(x=>[advanceKind(x.kind,lang),
     <Link key={x.id} className="lnk" href={payHref("advances",x.id)}>{`${showMoney(x.leftAmount,lang)} / ${showMoney(x.totalAmount,lang)}`}</Link>])}/>}</DwCard>
   <DwCard title={t("c.history")}><Timeline empty={t("run.nothingRecorded")} items={[...(d.history??[])].reverse().map(h=>({what:h.toStatus?`${h.action} → ${enumLabel(lang,"staff",h.toStatus)}`:h.action,when:fmtTime(lang,h.occurredAt),by:who(h.actorId)}))}/></DwCard>
  </div></div>
  {form==="stepChange"&&<NcForm kind={form} staffId={d.id} onClose={()=>setForm(null)} gradeOptions={gradeOptions} onSend={proposeGrade}/>}
  {form==="allowanceGive"&&<GiveAllowance staffId={d.id} onClose={()=>setForm(null)} onDone={adj.reload}/>}
  {/* A second person checks the settlement on its own page, so the list opens once it is saved. */}
  {form==="settlementNew"&&<LiveRegisterForm kind="settlementNew" reg="settlement" staffId={d.id} onClose={()=>setForm(null)} onDone={()=>router.push(payHref("settlement"))}/>}
  {prev.node}
 </>;
}
