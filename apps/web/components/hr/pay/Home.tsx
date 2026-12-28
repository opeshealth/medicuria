"use client";
/** My work (11-payroll.html "home"): a role's own start page. Every figure is read from the payroll service; a part with no service says so. */
import {AlarmClockPlus,Banknote,Building2,Check,Clock,FileBadge,Landmark,Play,Plus,ReceiptText as Receipt,Search,Users,Wallet} from "lucide-react";
import {AddOvertime} from "./RegisterData";
import {useState} from "react";
import {call,showMoney} from "../../../lib/hr/client";
import type {Page} from "../../../lib/hr/client";
import {facilityToday,useFacilityProfile} from "../../../lib/facility-profile";
import {homeHasCheck,runState} from "../../../lib/hr/run-steps";
import {DwCard,DwEmpty,DwKv,DwPill} from "../dw/Dw";
import {runPeriod,runTone,type AccountChange,type Payment,type Run,type RuleSet} from "./data";
import {NcForm,type NcKind} from "./forms";
import {useAllAdjustments} from "./hooks";
import {Failed,Kpis,PayBtn,PayHead,refusal,useApi,usePay,usePayRole,type Values} from "./kit";
import {Payslips} from "./Misc";
import {payHref} from "./routes";
import {DeptChart} from "./Catalogue";
import {certDoc} from "./printouts";
import {usePreview} from "../../drawn-support/DualPreview";
import type {MyPayslips} from "../../../lib/hr/my-payslips";

const ROLE_TITLE={officer:["Payroll officer","Gestionnaire de paie"],accountant:["Accountant","Comptable"],director:["Hospital director","Directeur de l’hôpital"],hr:["HR manager","Responsable RH"],staff:["Staff member","Employé"]} as const;

export function PayHome(){
 const role=usePayRole(),{caps,t}=usePay();
 // Until the rights are known nothing is asked: the office figures are refused to a member of staff.
 if(caps.phase==="loading")return <p role="status">{t("c.loading")}</p>;
 return role==="staff"?<StaffHome/>:<OfficeHome role={role}/>;
}

function OfficeHome({role}:{role:Exclude<keyof typeof ROLE_TITLE,"staff">}){
  const {t,lang,l}=usePay();
  const zone=useFacilityProfile().timeZone??null;
  const runs=useApi<Page<Run>>("runs",{page:0,size:50},[],true);
  const adj=useAllAdjustments();
  const accts=useApi<Page<AccountChange>>("payment-account-changes",{status:"REQUESTED",size:1},[],true);
  const rules=useApi<RuleSet[]>("rule-sets",undefined,[]);
  const items=runs.data?.items??[];
  const last=[...items].filter(r=>r.status!=="REVERSED").sort((a,b)=>b.periodEnd.localeCompare(a.periodEnd)||b.runNo-a.runNo)[0];
  const pays=useApi<{items:Payment[]}>(last&&["APPROVED","RECONCILED"].includes(last.status)?`runs/${last.id}/payments`:null,undefined,[last?.version]);
  const submitted=items.filter(r=>r.status==="SUBMITTED").length;
  const pendAdj=adj.items.filter(a=>a.status==="REQUESTED").length;
  const pendAcc=accts.data?.total??0;
  const draftRules=(rules.data??[]).filter(x=>x.status==="DRAFT").length;
  const waiting=submitted+pendAdj+pendAcc+draftRules;
  const ready=runs.phase==="ready"&&adj.phase==="ready";
  // A figure that cannot be shown says why in words, never a bare dash: still loading, no payroll run yet, or not read.
  const missing=runs.phase==="loading"?"…":runs.phase==="ready"?l("No run yet","Aucune paie"):l("Not read","Non lu");
  const steps:[string,"done"|"todo"|"off"][]=[
   [t("home.s1"),ready&&pendAdj===0?"done":"todo"],[t("home.s2"),last?"done":"todo"],...(homeHasCheck(last)?[[t("home.s3"),last&&(last.checkedBy||["APPROVED","RECONCILED"].includes(last.status))?"done":"todo"] as [string,"done"|"todo"]]:[]),
   [t("home.s4"),last&&["APPROVED","RECONCILED"].includes(last.status)?"done":"todo"],
   [t("home.s5"),(pays.data?.items.length??0)>0?"done":"todo"],[t("home.s6"),last?.status==="RECONCILED"?"done":"todo"]];
  const attention:[string,number,string][]=[[t("approvals.runs"),submitted,"approvals"],[t("approvals.changes"),pendAdj,"approvals"],[t("approvals.accounts"),pendAcc,"approvals"],[t("approvals.rates"),draftRules,"approvals"]];
  return <>
   <h1 className="visually-hidden">{l("My work","Mon travail")}</h1>
   <div className="hero"><div className="greet"><span>{t("home.welcome")}</span><b>{l(ROLE_TITLE[role][0],ROLE_TITLE[role][1])}</b><span>{new Intl.DateTimeFormat(lang==="fr"?"fr-FR":"en-GB",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(facilityToday(zone)+"T12:00:00Z"))}</span></div>
    <PayBtn kind="p" label={last?t("home.openMonth"):t("home.runs")} icon={Play} href={last?payHref("runs",last.id):payHref("runs")}/>
    <PayBtn label={t("home.findStaff")} icon={Search} href={payHref("staff")}/>
    <PayBtn label={t("payslips.title")} icon={Receipt} href={payHref("payslips")}/></div>
   {runs.phase==="failed"&&runs.failure&&<Failed failure={runs.failure} onRetry={runs.reload}/>}
   <Kpis items={[
    {label:t("run.staffPaid"),value:last?last.staffCount:missing,icon:Users,href:payHref("staff")},
    {label:t("home.netLatest"),value:last?`${showMoney(last.totalNet,lang)} ${String(last.currency).trim()}`:missing,icon:Wallet,href:payHref("runs")},
    {label:t("run.employerCharges"),value:last&&last.totalEmployerCharges!==undefined?`${showMoney(last.totalEmployerCharges,lang)} ${String(last.currency).trim()}`:last?l("Not given","Non fourni"):missing,icon:Building2,href:payHref("declarations")},
    {label:t("home.waiting"),value:ready?waiting:runs.phase==="loading"||adj.phase==="loading"?"…":l("Not read","Non lu"),icon:Clock,tone:waiting>0?"warn":undefined,href:payHref("approvals")}]}/>
   <div className="home2"><div>
    <DwCard title={t("home.thisMonth")}>
     {/* Drawn as a plain table: the steps show at once; a state not yet read says so in its pill. */}<div className="cx-tb"><table className="list-rows" aria-label={t("home.thisMonth")}>
      <thead><tr><th scope="col">{t("home.step")}</th><th scope="col">{t("c.state")}</th></tr></thead>
      <tbody>{steps.map(([label,s],i)=><tr key={i}><td data-l={t("home.step")}><div><b>{i+1}.</b> {label}</div></td>
       <td data-l={t("c.state")}><div>{(runs.phase==="loading"||adj.phase==="loading")&&s!=="off"?<DwPill tone="rou">{t("c.loading")}</DwPill>:s==="done"?<DwPill tone="ok">{t("c.done")}</DwPill>:s==="off"?<DwPill tone="rou">{t("nc.title")}</DwPill>:<DwPill tone="warn">{t("c.toDo")}</DwPill>}</div></td></tr>)}</tbody></table></div>
    </DwCard>
    <DwCard title={t("home.costByDept")}><DeptChart/></DwCard>
   </div><div>
    <DwCard title={t("home.needs")}>
     {attention.filter(a=>a[1]>0).length===0?<DwEmpty>{t("c.nothingWaiting")}</DwEmpty>:attention.filter(a=>a[1]>0).map(([label,n,slug])=>
      <div className="due" key={label}><div><b>{label}</b><small>{n} {t("c.waiting").toLowerCase()}</small></div><PayBtn label={t("c.open")} icon={Check} href={payHref(slug)}/></div>)}
    </DwCard>
    <DwCard title={t("home.lastRun")}>
     {last?<DwKv rows={[[t("run.period"),runPeriod(last)],[t("c.net"),`${showMoney(last.totalNet,lang)} ${String(last.currency).trim()}`],[t("c.state"),runState(lang,last)]]}/>:<DwEmpty>{t("home.noRun")}</DwEmpty>}
     {last&&<p><DwPill tone={runTone(last.status)}>{runState(lang,last)}</DwPill></p>}
    </DwCard>
   </div></div>
  </>;
}

function StaffHome(){
 const {t,lang,l}=usePay();
 const [form,setForm]=useState<NcKind|null>(null);
 // "Change my account" asks for the caller's own account change (POST /me/payment-account); another person decides it.
 const me=useApi<{employment?:{id?:string}}>("me/profile");
 const myId=me.data?.employment?.id;
 // Salary certificate from the person's own approved payslips (GET /me/payslips), printed on the letterhead.
 const prev=usePreview(lang);
 const slips=useApi<MyPayslips>("me/payslips");
 const cert=()=>{const d=slips.data;if(!d?.staff)return;prev.open(certDoc(lang,{name:`${d.staff.givenName??""} ${d.staff.familyName}`.trim(),staffNumber:d.staff.staffNumber,signInId:d.staff.signInId},
  d.items.slice(0,3).map(p=>({period:String(p.periodStart).slice(0,7),gross:p.gross,net:p.net,currency:p.currency}))));};
 const sendMyAccount=async(v:Values)=>{
  const ref=(v.account??"").replace(/\s+/g,"");
  if(!/^[A-Za-z0-9._:/+=-]{8,120}$/.test(ref))return l("Enter the account reference: 8 to 120 letters, digits or . _ : / + = -, no spaces.","Saisissez la référence du compte : 8 à 120 lettres, chiffres ou . _ : / + = -, sans espace.");
  const r=await call("POST","me/payment-account",{body:{accountToken:ref,accountMask:`****${ref.slice(-4)}`}});
  if(r.ok){setForm(null);return null;}return refusal(lang,r);
 };
 /** The person's own advance; the service takes the person from the sign-in, and somebody else decides. */
 const sendMyAdvance=async(v:Values)=>{
  const r=await call("POST","me/advances",{body:{totalAmount:v.amount,monthlyAmount:v.monthly,firstMonth:`${v.first}-01`,reason:v.why}});
  if(r.ok){setForm(null);return null;}return refusal(lang,r);
 };
 const send=form==="accountNew"?sendMyAccount:form==="advanceAsk"?sendMyAdvance:undefined;
 return <>
  <PayHead title={t("home.myPay")} icon={Banknote}/>
  {slips.data?.linked===false&&<p role="note">{l("Your account is not linked to a staff record yet, so no pay is shown. Human Resources links it.","Votre compte n’est pas encore associé à un dossier du personnel : aucune paie n’est affichée. Les ressources humaines l’associent.")}</p>}
  <Payslips/>
  <DwCard title={t("home.myRequests")}>
   <div className="cx-row">
    <PayBtn kind="p" label={t("home.askAdvance")} icon={Plus} onClick={()=>setForm("advanceAsk")}/>
    <PayBtn label={l("Declare overtime","Déclarer des heures supplémentaires")} icon={AlarmClockPlus} onClick={()=>setForm("overtime")}/>
    <PayBtn label={t("home.changeAccount")} icon={Landmark} onClick={()=>setForm("accountNew")}/>
    <PayBtn label={t("staff.certificate")} icon={FileBadge} reason={slips.phase==="loading"?t("c.loading"):slips.phase==="failed"?refusal(lang,slips.failure!):!(slips.data?.items?.length)||!slips.data?.staff?t("staff.noRun"):null} onClick={cert}/></div>
  </DwCard>
  {prev.node}
  {form==="overtime"&&<AddOvertime mine onClose={()=>setForm(null)} onDone={()=>setForm(null)}/>}
  {form&&form!=="overtime"&&<NcForm kind={form} onClose={()=>setForm(null)} staffId={form==="accountNew"?myId:undefined} onSend={send}/>}
 </>;
}
