"use client";
/**
 * The payroll registers served by hr-payroll-core V520-V522: bank file layouts and salary grades with steps.
 * The screens stay exactly as drawn in Registers.tsx (same head, columns, record cards and actions); this file only supplies
 * the rows, the record values and the calls. Every proposal is decided by a different person; the service and PostgreSQL refuse
 * a self-approval, and nothing is edited: a change is a new proposal.
 */
import {Check,FileText,Layers,Pencil,Printer,X} from "lucide-react";
import {useState} from "react";
import {call,showMoney} from "../../../lib/hr/client";
import {usePreview} from "../../drawn-support/DualPreview";
import {DwCard,DwEmpty,DwKv,DwPill,DwTable} from "../dw/Dw";
import {fmtTime} from "../ui";
import {NcForm,type NcKind} from "./forms";
import {Acts,Crumb,Failed,Loading,M24,PayBtn,PayForm,PayHead,Timeline,refusal,useApi,usePay,type Failure,type Page,type PayRow,type Values} from "./kit";
import {payHref} from "./routes";

export type Layout={id:string;bankName:string;columnOrder:string[];separator:string;testedWithBank:boolean;requiresBankTest:boolean;status:string;requestedBy:string;
 decidedBy?:string|null;decidedAt?:string|null;decisionNote?:string|null;retiredBy?:string|null;retiredAt?:string|null;retireReason?:string|null;version:number;createdAt:string;
 history?:{eventId:string;action:string;toStatus?:string|null;actorId?:string|null;occurredAt:string}[]};
export type Grade={id:string;code:string;nameEn:string;nameFr:string;baseAmount:string;stepAmount:string;maxStep:number;supersedesId?:string|null;reason?:string|null;status:string;
 requestedBy:string;decidedBy?:string|null;version:number;createdAt:string;steps?:{step:number;monthlyBase:string}[];
 earlier?:{id:string;baseAmount:string;stepAmount:string;status:string;decidedAt?:string|null}[];
 history?:{eventId:string;action:string;toStatus?:string|null;actorId?:string|null;occurredAt:string}[]};

const COLS:Record<string,[string,string]>={STAFF_NUMBER:["Staff number","Matricule"],NAME:["Name","Nom"],ACCOUNT:["Account","Compte"],AMOUNT:["Amount","Montant"],
 CURRENCY:["Currency","Devise"],REFERENCE:["Reference","Référence"],PERIOD:["Period","Période"]};
const SEP:Record<string,[string,string]>={SEMICOLON:["Semicolon","Point-virgule"],COMMA:["Comma","Virgule"],FIXED:["Fixed width","Largeur fixe"]};
const STATE:Record<string,[string,string]>={PROPOSED:["Waiting for approval","En attente d’approbation"],ACTIVE:["In use","En service"],REJECTED:["Refused","Refusé"],
 RETIRED:["No longer used","Retiré"],APPROVED:["In force","En vigueur"],SUPERSEDED:["Replaced","Remplacé"]};
const stateOf=(s:string):[string,string]=>STATE[s]??[s,s];
const tone=(s:string)=>s==="ACTIVE"||s==="APPROVED"?"ok":s==="PROPOSED"?"warn":s==="REJECTED"?"urg":"rou";

/** "Staff number, account; amount" in English or French words (or the codes) to the service's column codes. */
export function parseColumns(text:string):string[]|null{
 const words:Record<string,string>={};
 for(const [code,[en,fr]] of Object.entries(COLS)){words[code.toLowerCase()]=code;words[en.toLowerCase()]=code;words[fr.toLowerCase()]=code;}
 Object.assign(words,{matricule:"STAFF_NUMBER","staff no":"STAFF_NUMBER",month:"PERIOD",mois:"PERIOD",periode:"PERIOD",reference:"REFERENCE"});
 const out:string[]=[];
 for(const raw of text.split(/[\n,;]+/).map(x=>x.trim().toLowerCase()).filter(Boolean)){const c=words[raw];if(!c||out.includes(c))return null;out.push(c);}
 return out.length?out:null;
}

export type LiveRegister={rows:PayRow[];loading:boolean;failure:Failure|null;reload:()=>void;send:(kind:NcKind,v:Values)=>Promise<string|null>};

export function useLayoutRegister(on:boolean):LiveRegister|null{
 const {l,lang,t}=usePay();
 const d=useApi<Page<Layout>>(on?"bank-layouts":null,{page:0,size:100},[],true);
 if(!on)return null;
 const rows=(d.phase==="ready"?d.data?.items??[]:[]).map(x=>{
  const st=l(...stateOf(x.status));
  const cols=x.columnOrder.map(c=>l(...(COLS[c]??[c,c] as [string,string]))).join(", ");
  return {key:x.id,search:`${x.bankName} ${cols}`,status:{key:x.status,label:st,tone:tone(x.status)},plain:[x.bankName,cols,l(...(SEP[x.separator]??[x.separator,x.separator] as [string,string])),st],
   cells:[<b>{x.bankName}</b>,cols,l(...(SEP[x.separator]??[x.separator,x.separator] as [string,string])),<DwPill tone={tone(x.status)}>{st}</DwPill>,<PayBtn label={t("c.open")} icon={FileText} href={payHref("bank-layouts",x.id)}/>]} satisfies PayRow;
 });
 const send=async(kind:NcKind,v:Values)=>{
  if(kind!=="bankAdd")return t("nc.formOff");
  const columns=parseColumns(v.cols??"");
  if(!columns)return l(`Columns: use ${Object.values(COLS).map(c=>c[0]).join(", ")}, each once.`,`Colonnes : utilisez ${Object.values(COLS).map(c=>c[1]).join(", ")}, une seule fois chacune.`);
  const r=await call("POST","bank-layouts",{body:{bankName:v.bank.trim(),columns,separator:{semicolon:"SEMICOLON",comma:"COMMA",fixed:"FIXED"}[v.sep]??v.sep,testedWithBank:v.tested==="yes"}});
  if(r.ok){d.reload();return null;}return refusal(lang,r);
 };
 return {rows,loading:d.phase==="loading",failure:d.phase==="failed"?d.failure??null:null,reload:d.reload,send};
}

export function useGradeRegister(on:boolean):LiveRegister|null{
 const {l,lang,t}=usePay();
 const d=useApi<Page<Grade>>(on?"pay-grades":null,{page:0,size:100},[],true);
 if(!on)return null;
 const rows=(d.phase==="ready"?d.data?.items??[]:[]).map(g=>{
  const name=l(g.nameEn,g.nameFr);const st=l(...stateOf(g.status));
  return {key:g.id,search:`${g.code} ${g.nameEn} ${g.nameFr}`,status:{key:g.status,label:st,tone:tone(g.status)},plain:[`${g.code} ${name}`,"—",showMoney(g.baseAmount,lang),showMoney(g.stepAmount,lang),"—"],
   cells:[<><b>{g.code}</b> {name} {g.status!=="APPROVED"&&<DwPill tone={tone(g.status)}>{st}</DwPill>}</>,"—",showMoney(g.baseAmount,lang),showMoney(g.stepAmount,lang),"—",
    <PayBtn label={t("c.open")} icon={FileText} href={payHref("structures",g.id)}/>]} satisfies PayRow;
 });
 const send=async(kind:NcKind,v:Values)=>{
  if(kind!=="gradeNew")return t("nc.formOff");
  const r=await call("POST","pay-grades",{body:{code:v.code.trim().toUpperCase(),nameEn:v.en.trim(),nameFr:v.fr.trim(),baseAmount:v.base.trim(),stepAmount:v.step.trim()}});
  if(r.ok){d.reload();return null;}return refusal(lang,r);
 };
 return {rows,loading:d.phase==="loading",failure:d.phase==="failed"?d.failure??null:null,reload:d.reload,send};
}

/** The bank file layout record page as drawn: Put into use, Stop using, Correct details, Print, Attach; details, attachments, history. */
export function LayoutRecord({id}:{id:string}){
 const {t,l,lang,who}=usePay();
 const d=useApi<Layout>(`bank-layouts/${id}`,undefined,[],true);
 const prev=usePreview(lang);
 const [form,setForm]=useState<"putInUse"|"retire"|"attach"|null>(null);
 const title=l("Bank file layout","Format de fichier bancaire");
 if(d.phase==="failed"&&d.failure)return <><Crumb label={t("bank.title")} href={payHref("bank-layouts")} id={id}/><Failed failure={d.failure} onRetry={d.reload}/></>;
 const x=d.data;
 if(!x)return <Loading/>;
 const cols=x.columnOrder.map(c=>l(...(COLS[c]??[c,c] as [string,string]))).join(", ");
 const rows:[string,string][]=[[l("Bank","Banque"),x.bankName],[l("Columns in order","Colonnes dans l’ordre"),cols],[l("Separator","Séparateur"),l(...(SEP[x.separator]??[x.separator,x.separator] as [string,string]))],
  [l("Tested with the bank","Testé avec la banque"),x.testedWithBank?l("Yes","Oui"):l("No","Non")]];
 const decide=async(path:string,body:object)=>{const r=await call("POST",path,{body});if(r.ok){d.reload();return null;}return refusal(lang,r);};
 return <>
  <Crumb label={t("bank.title")} href={payHref("bank-layouts")} id={x.bankName}/>
  <PayHead title={`${title} ${x.bankName}`} sub={l(...stateOf(x.status))} icon={FileText} acts={<Acts>
   <PayBtn kind="p" label={l("Put into use","Mettre en service")} icon={Check} need={M24.payrollApprove} reason={x.status==="PROPOSED"?null:t("c.notPending")} onClick={()=>setForm("putInUse")}/>
   <PayBtn label={l("Stop using","Retirer")} icon={X} need={M24.payrollApprove} reason={x.status==="ACTIVE"?null:t("c.notPending")} onClick={()=>setForm("retire")}/>
   <PayBtn label={l("Correct details","Corriger")} icon={Pencil} reason={l("A layout is never edited: add a new one for this bank, then stop using this one.","Un format n’est jamais modifié : ajoutez-en un nouveau pour cette banque, puis retirez celui-ci.")}/>
   <PayBtn label={l("Print","Imprimer")} icon={Printer} onClick={()=>prev.open({title:`${title} ${x.bankName}`,sections:[{heading:l("Details","Détails"),rows}]})}/>
   <PayBtn label={l("Attach","Joindre")} icon={FileText} onClick={()=>setForm("attach")}/></Acts>}/>
  <DwCard title={l("Details","Détails")}><DwKv rows={rows}/></DwCard>
  <DwCard title={l("Attachments","Pièces jointes")}><DwEmpty>{l("No file.","Aucun fichier.")}</DwEmpty></DwCard>
  <DwCard title={l("History (added to, never edited)","Historique (ajouts seulement)")}><Timeline empty={l("Nothing recorded.","Rien d’enregistré.")}
   items={[...(x.history??[])].reverse().map(h=>({what:h.toStatus?`${h.action} → ${l(...stateOf(h.toStatus))}`:h.action,when:fmtTime(lang,h.occurredAt),by:who(h.actorId)}))}/></DwCard>
  {form==="putInUse"&&<NcForm kind="putInUse" onClose={()=>setForm(null)} onSend={async v=>v.ok==="1"?decide(`bank-layouts/${id}/decision`,{expectedVersion:x.version,approve:true}):l("Tick the box first.","Cochez d’abord la case.")}/>}
  {form==="retire"&&<PayForm title={l("Stop using","Retirer")} fields={[{name:"why",label:t("c.reason"),type:"area",required:true,maxLength:300}]} submit={l("Stop using","Retirer")} onClose={()=>setForm(null)}
   onSubmit={v=>decide(`bank-layouts/${id}/retire`,{expectedVersion:x.version,reason:v.why.trim()})}/>}
  {form==="attach"&&<NcForm kind="attach" onClose={()=>setForm(null)}/>}
  {prev.node}
 </>;
}

/** The grade record page as drawn: Propose a change; steps; staff on this grade. A proposal is approved or refused in Approvals (drawn "Grades" card). */
export function GradeRecord({id}:{id:string}){
 const {t,l,lang,who}=usePay();
 const d=useApi<Grade>(`pay-grades/${id}`,undefined,[],true);
 const [form,setForm]=useState<"gradeChange"|null>(null);
 if(d.phase==="failed"&&d.failure)return <><Crumb label={t("structures.title")} href={payHref("structures")} id={id}/><Failed failure={d.failure} onRetry={d.reload}/></>;
 const g=d.data;
 if(!g)return <Loading/>;
 const post=async(path:string,body:object)=>{const r=await call("POST",path,{body});if(r.ok){d.reload();return null;}return refusal(lang,r);};
 return <>
  <Crumb label={t("structures.title")} href={payHref("structures")} id={g.code}/>
  <PayHead title={`${l("Grade","Grade")} ${g.code} · ${l(g.nameEn,g.nameFr)}`} sub={l(...stateOf(g.status))} icon={Layers} acts={<Acts>
   <PayBtn kind="p" label={l("Propose a change","Proposer un changement")} icon={Pencil} need={M24.payrollPrepare} reason={g.status==="APPROVED"?null:t("c.notPending")} onClick={()=>setForm("gradeChange")}/>
</Acts>}/>
  <DwCard title={l("Steps","Échelons")}>{g.steps?.length?<DwTable label={l("Steps","Échelons")} keys={g.steps.map(s=>String(s.step))} cols={[l("Step","Échelon"),l("Monthly base","Base mensuelle")]}
   rows={g.steps.map(s=>[String(s.step),showMoney(s.monthlyBase,lang)])}/>:<DwKv rows={[[l("Step","Échelon"),"—"],[l("Monthly base","Base mensuelle"),"—"]]}/>}</DwCard>
  <DwCard title={l("Staff on this grade","Employés de ce grade")}><DwEmpty>—</DwEmpty></DwCard>
  <DwCard title={l("History","Historique")}><Timeline empty={l("Nothing recorded.","Rien d’enregistré.")}
   items={[...(g.history??[])].reverse().map(h=>({what:h.toStatus?`${h.action} → ${l(...stateOf(h.toStatus))}`:h.action,when:fmtTime(lang,h.occurredAt),by:who(h.actorId)}))}/></DwCard>
  {form==="gradeChange"&&<NcForm kind="gradeChange" code={g.code} onClose={()=>setForm(null)}
   onSend={v=>post(`pay-grades/${id}/changes`,{expectedVersion:g.version,baseAmount:v.base.trim(),stepAmount:v.step.trim()})}/>}
 </>;
}

/**
 * The drawn "Payment account change" form (accountNew) sends a two-person method change (V521): POST /staff/{id}/payment-method.
 * Only a mask (last four characters) is ever shown back; cash needs no account. Someone else approves it in Approvals.
 */
export function useAccountNewSend(onDone?:()=>void){
 const {lang,l}=usePay();
 return async(v:Values)=>{
  const method={BANK:"BANK",MOMO:"MOBILE_MONEY",CASH:"CASH"}[v.method]??v.method;
  const ref=(v.account??"").replace(/\s+/g,"");
  if(method!=="CASH"&&!/^[A-Za-z0-9._:/+=-]{8,120}$/.test(ref))return l("Enter the account reference: 8 to 120 letters, digits or . _ : / + = -, no spaces.","Saisissez la référence du compte : 8 à 120 lettres, chiffres ou . _ : / + = -, sans espace.");
  const r=await call("POST",`staff/${v.staff}/payment-method`,{body:method==="CASH"?{method}:{method,accountToken:ref,accountMask:`****${ref.slice(-4)}`}});
  if(r.ok){onDone?.();return null;}return refusal(lang,r);
 };
}
