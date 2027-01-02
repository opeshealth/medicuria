"use client";
/**
 * 11-payroll.html pieces held by hr-payroll-core V761: allowance types, overtime rates, statutory declarations (CNPS and tax, filed by a
 * second person) and the report charts. Same drawn markup as before (cx-card, DwTable, .bars, PayList); only the data is now live.
 */
import {Check,Plus,X} from "lucide-react";
import {useState} from "react";
import {call,showMoney,validMoney} from "../../../lib/hr/client";
import type {Page} from "../../../lib/hr/client";
import {departmentName} from "../../../lib/service-names";
import {DwCard,DwPill,DwTable} from "../dw/Dw";
import {Acts,ActionFail,M24,NotConnected,PayBtn,PayForm,useApi,useCommand,usePay,refusal,type FieldSpec} from "./kit";

export type CatalogueRow={id:string;code:string;nameEn:string;nameFr:string;usualAmount?:string;taxable?:boolean;cnpsCounted?:boolean;extraPercent?:string;band?:string|null;status:string;version:number};
export type Declaration={id:string;kind:string;payMonth:string;amount:string;currency:string;runId?:string|null;status:string;preparedBy:string;filedBy?:string|null;receiptRef?:string|null;version:number};
export type ReportSummary={latestRun:{id:string;periodStart:string;currency:string}|null;byDepartment:{code:string;name:string;people:number;gross:string;net:string}[];
 byMonth:{month:string;currency:string;people:number;gross:string;net:string}[];paymentMethods:{method:string;people:number}[];costSplit:{base:string;allowances:string;overtime:string;employerCharges:string}|null};

/** The kinds of overtime hours the pay run knows (OvertimeBands, V830). A rate without one is never used to pay anybody. */
export const OVERTIME_BANDS:readonly [string,string,string][]=[["FIRST_8","First overtime hours of the week (needed)","Premières heures supplémentaires de la semaine (nécessaire)"],["NEXT_8","Next overtime hours of the week","Heures supplémentaires suivantes de la semaine"],
 ["BEYOND_16","Overtime hours beyond those","Heures supplémentaires au-delà"],["NIGHT","Night","Nuit"],["SUNDAY_HOLIDAY","Sunday and public holidays","Dimanche et jours fériés"]];
const tone=(s:string)=>s==="APPROVED"||s==="FILED"?"ok":s==="PROPOSED"||s==="PREPARED"?"warn":"rou";
/** The client keeps one idempotency key per intent until a definite answer, so a retry after a lost reply makes no duplicate. */
const post=(path:string,body:unknown)=>call("POST",path,{body});

/** The drawing's bars(): label, bar, figure. */
export function PayBars({rows,fmt}:{rows:[string,number][];fmt?:(v:number)=>string}){
 const {l}=usePay();
 if(!rows.length)return <p className="fnote">{l("Nothing yet.","Rien pour le moment.")}</p>;
 const max=Math.max(1,...rows.map(r=>r[1]));
 return <div className="bars">{rows.map(([k,v])=><div key={k}><span>{k}</span><i><em style={{width:`${100*v/max}%`}}/></i><b>{fmt?fmt(v):v}</b></div>)}</div>;
}
export function useReportSummary(on=true){return useApi<ReportSummary>(on?"payroll-reports/summary":null,{months:6},[]);}

/** Home "Cost by department" and Reports "Net by department". */
export function DeptChart({net}:{net?:boolean}){
 const {lang}=usePay();
 const s=useReportSummary();
 if(s.phase==="failed")return <NotConnected reason={refusal(lang,s.failure!)??""}/>;
 return <PayBars rows={(s.data?.byDepartment??[]).map(d=>[departmentName(d.name,lang),Number(net?d.net:d.gross)])} fmt={v=>showMoney(v,lang)}/>;
}
/** "Where the cost goes": the latest approved run's payslip lines totalled by component on the server. */
export function MonthChart(){
 const {l,lang}=usePay();
 const s=useReportSummary(),c=s.data?.costSplit;
 if(s.phase==="failed")return <NotConnected reason={refusal(lang,s.failure!)??""}/>; // not read is never shown as nothing
 return <PayBars rows={c?[[l("Base","Base"),Number(c.base)],[l("Allowances","Primes"),Number(c.allowances)],[l("Overtime","Heures sup."),Number(c.overtime)],[l("Employer charges","Charges"),Number(c.employerCharges)]]:[]} fmt={v=>showMoney(v,lang)}/>;
}
export function MethodChart(){
 const {l,lang}=usePay();
 const s=useReportSummary();
 if(s.phase==="failed")return <NotConnected reason={refusal(lang,s.failure!)??""}/>;
 const name:Record<string,[string,string]>={BANK:["Bank","Banque"],MOBILE_MONEY:["Mobile money","Mobile money"],CASH:["Cash","Espèces"]};
 return <PayBars rows={(s.data?.paymentMethods??[]).map(m=>[name[m.method]?l(...name[m.method]):m.method,Number(m.people)])}/>;
}

/* ---------------------------------------------------------------- allowance types and overtime rates */
/** The drawn "New type" form (code, names, usual amount, taxable) sends an allowance type proposal; a second person puts it into use. */
export async function sendAllowanceType(v:Record<string,string>,lang:Parameters<typeof refusal>[0]):Promise<string|null>{
 if(!validMoney(v.amount??""))return refusal(lang,{ok:false,kind:"invalid",status:422,code:"invalid_amount",details:[]} as never);
 const r=await post("allowance-types",{code:v.code,nameEn:v.en,nameFr:v.fr,usualAmount:v.amount,taxable:v.taxable==="true"||v.taxable==="on"||v.taxable==="1",cnpsCounted:v.cnps==="1"});
 return refusal(lang,r);
}
export function CatalogueCard({kind,noPropose}:{kind:"allowance"|"overtime";noPropose?:boolean}){
 const {t,l,lang}=usePay();
 const path=kind==="allowance"?"allowance-types":"overtime-rates";
 const d=useApi<Page<CatalogueRow>>(path,{page:0,size:100},[],true);
 const cmd=useCommand();
 const [form,setForm]=useState<null|"new"|{row:CatalogueRow;decision:"REJECT"|"RETIRE"}>(null);
 /** Approves, refuses or retires one entry at the version read. The payroll service refuses the person who proposed it. */
 const decide=(x:CatalogueRow,decision:string,note?:string)=>post(`${path}/${x.id}/decision`,{expectedVersion:x.version,decision,...(note?{note}:{})});
 const stLabel=(s:string)=>({PROPOSED:l("Waiting for a second person","En attente d’une seconde personne"),APPROVED:l("In use","En service"),REJECTED:l("Refused","Refusé"),RETIRED:l("Stopped","Retiré")} as Record<string,string>)[s]??s;
 const when=(x:CatalogueRow)=>{const b=OVERTIME_BANDS.find(o=>o[0]===x.band);return b?l(b[1],b[2]):l("Not chosen: this rate pays nobody","Non choisi : ce taux ne paie personne");};
 const rows=(d.data?.items??[]).map(x=>[kind==="overtime"?<span key="w">{when(x)}<small>{x.code}</small></span>:x.code,l(x.nameEn,x.nameFr),
  ...(kind==="allowance"?[showMoney(x.usualAmount,lang),x.taxable?l("Yes","Oui"):l("No","Non"),x.cnpsCounted===false?l("No","Non"):l("Yes","Oui")]:[`+${x.extraPercent} %`]),
  <DwPill key="s" tone={tone(x.status)}>{stLabel(x.status)}</DwPill>,
  <Acts key="a">{x.status==="PROPOSED"&&<><PayBtn label={t("c.approve")} icon={Check} need={M24.rulesApprove} busy={cmd.busy} confirmFor={x.code} onClick={()=>void cmd.run(()=>decide(x,"APPROVE"),d.reload,t("c.approved"))}/>
   <PayBtn label={t("c.refuse")} icon={X} need={M24.rulesApprove} onClick={()=>setForm({row:x,decision:"REJECT"})}/></>}
   {x.status==="APPROVED"&&<PayBtn label={l("Stop using","Retirer")} icon={X} need={M24.rulesApprove} onClick={()=>setForm({row:x,decision:"RETIRE"})}/>}</Acts>]);
 const cols=kind==="allowance"?[l("Code","Code"),l("Name","Nom"),l("Usual amount","Montant usuel"),l("Taxable","Imposable"),l("Counts for CNPS","Compte pour la CNPS"),t("c.state"),""]:[l("When","Quand"),l("Name","Nom"),l("Extra","Majoration"),t("c.state"),""];
 const fields:FieldSpec[]=[
  ...(kind==="overtime"?[{name:"band",label:l("When","Quand"),type:"select" as const,required:true,options:OVERTIME_BANDS.map(([value,en,fr])=>({value,label:l(en,fr)})),
   hint:l("The pay run pays the other hours at the rate of the first overtime hours when they have none of their own.","La paie applique le taux des premières heures supplémentaires aux autres heures qui n’ont pas le leur.")}]:[]),
  {name:"code",label:l("Code","Code"),required:true,maxLength:32,hint:l("Letters, figures, - or _","Lettres, chiffres, - ou _")},
  {name:"nameEn",label:l("Name in English","Nom en anglais"),required:true,maxLength:120},
  {name:"nameFr",label:l("Name in French","Nom en français"),required:true,maxLength:120},
  ...(kind==="allowance"?[{name:"amount",label:l("Usual amount","Montant usuel"),required:true},
   {name:"taxable",label:l("Taxable","Imposable"),type:"select" as const,required:true,options:[{value:"yes",label:l("Yes","Oui")},{value:"no",label:l("No","Non")}],hint:l("No: no income tax, council surtax or housing fund is taken on it.","Non : ni IRPP, ni CAC, ni Crédit foncier n’est retenu dessus.")},
   {name:"cnps",label:l("Counts for CNPS","Compte pour la CNPS"),type:"select" as const,required:true,value:"yes",options:[{value:"yes",label:l("Yes","Oui")},{value:"no",label:l("No","Non")}],hint:l("No: no CNPS contribution is counted on it. Ask the accountant.","Non : aucune cotisation CNPS n’est comptée dessus. Demandez au comptable.")}]
   :[{name:"pct",label:l("Extra, percent","Majoration, pourcentage"),type:"number" as const,required:true,min:0,max:500}]),
  {name:"why",label:l("Why","Motif"),type:"area",maxLength:300}];
 return <DwCard title={kind==="allowance"?l("Allowance types","Types"):l("Rates","Taux")} extra={/* in the card head, never under the list */!noPropose?<PayBtn label={kind==="allowance"?l("Propose a type","Proposer un type"):l("Propose a rate","Proposer un taux")} icon={Plus} need={M24.rulesManage} onClick={()=>setForm("new")}/>:undefined}>
  <ActionFail failure={cmd.failure} onReload={()=>{d.reload();cmd.clear();}}/>
  {d.phase==="failed"&&d.failure?<NotConnected reason={refusal(lang,d.failure)??""}/>:null}
  <DwTable label={kind==="allowance"?l("Allowance types","Types"):l("Rates","Taux")} keys={(d.data?.items??[]).map(x=>x.id)} cols={cols} rows={rows}/>
  {form==="new"&&<PayForm title={kind==="allowance"?l("Propose an allowance type","Proposer un type de prime"):l("Propose an overtime rate","Proposer un taux")}
   intro={l("A second person puts it into use.","Une seconde personne le met en service.")} fields={fields} submit={t("c.send")} onClose={()=>setForm(null)}
   onSubmit={async v=>{
    if(kind==="allowance"&&!validMoney(v.amount??""))return l("Enter an amount.","Saisissez un montant.");
    const body=kind==="allowance"?{code:v.code,nameEn:v.nameEn,nameFr:v.nameFr,usualAmount:v.amount,taxable:v.taxable==="yes",cnpsCounted:v.cnps!=="no",reason:v.why}
     :{code:v.code,nameEn:v.nameEn,nameFr:v.nameFr,band:v.band,extraPercent:v.pct,reason:v.why};
    const r=await post(path,body);const why=refusal(lang,r);if(!why)d.reload();return why;}}/>}
  {form&&form!=="new"&&<PayForm title={form.decision==="REJECT"?t("c.refuse"):l("Stop using","Retirer")} fields={[{name:"note",label:t("c.reason"),type:"area",required:true,maxLength:300}]}
   submit={t("c.send")} onClose={()=>setForm(null)}
   onSubmit={async v=>{const r=await decide(form.row,form.decision,v.note);const why=refusal(lang,r);if(!why)d.reload();return why;}}/>}
 </DwCard>;
}

/* ---------------------------------------------------------------- declarations */
export function useDeclarations(){return useApi<Page<Declaration>>("declarations",{page:0,size:100},[],true);}
/** The CNPS or tax cell of a month: amount and its pill (Filed / waiting for the second person), or a dash. */
export function DeclCell({d}:{d?:Declaration}){
 const {l,lang}=usePay();
 if(!d)return <>—</>;
 return <>{showMoney(d.amount,lang)} <DwPill tone={tone(d.status)}>{d.status==="FILED"?l("Filed","Déclaré"):d.status==="PREPARED"?l("Waiting for a second person","En attente d’une seconde personne"):l("Refused","Refusé")}</DwPill></>;
}
/** Setting declaration_filing_two_person (default 0): read from the HR facility settings; unknown is treated as off, the service decides anyway. */
export function useTwoPersonFiling(){
 const d=useApi<{settings?:{key?:string;value?:unknown}[]}>("facility-settings",undefined,[]);
 return Number((d.data?.settings??[]).find(x=>x.key==="declaration_filing_two_person")?.value??0)===1;
}
/**
 * The drawn "Record filing" dialog (Which, Receipt number): one person, one step, the amount taken from the run by the service. When the
 * hospital switches on declaration_filing_two_person, the first person prepares (no receipt) and a different person records the receipt.
 */
export function FilingForm({month,currency,runId,decls,onClose,onDone}:{month:string;currency:string;runId:string;decls:Declaration[];onClose:()=>void;onDone:()=>void}){
 const {t,l,lang}=usePay();
 const two=useTwoPersonFiling();
 const live=(k:string)=>decls.find(d=>d.kind===k&&d.payMonth.slice(0,7)===month.slice(0,7)&&d.status!=="REJECTED");
 return <PayForm title={t("decl.record")} intro={two?l("A second person records the receipt number.","Une seconde personne note le numéro de quittance."):undefined}
  fields={[{name:"w",label:l("Which","Laquelle"),type:"select",required:true,options:[{value:"CNPS",label:"CNPS"},{value:"TAX",label:l("Tax","Impôts")}]},
   {name:"ref",label:l("Receipt number","Numéro de quittance"),required:!two,maxLength:120}]}
  submit={t("c.send")} onClose={onClose}
  onSubmit={async v=>{
   const cur=live(v.w);
   const ref=(v.ref??"").trim();
   let r;
   if(cur?.status==="FILED")return l("Already filed.","Déjà déclaré.");
   if(!cur)r=await post("declarations",{kind:v.w,month:month.slice(0,10),currency:currency.trim(),runId,...(ref&&!two?{receiptRef:ref}:{})});
   else{
    if(ref.length<2)return l("Enter the receipt number.","Saisissez le numéro de quittance.");
    r=await post(`declarations/${cur.id}/filing`,{expectedVersion:cur.version,filed:true,receiptRef:ref});
   }
   const why=refusal(lang,r);if(!why)onDone();return why;}}/>;
}
