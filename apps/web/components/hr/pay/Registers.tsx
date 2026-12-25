"use client";
/**
 * The payroll registers that no service holds yet: salary structures, allowances, overtime, advances and court deductions, part-month pay,
 * final settlement calculation, bank file layouts and pay questions. Each list and each record page is drawn in full (columns, buttons, forms,
 * documents) so a service can be connected without changing the screen. Nothing is shown as data and nothing is saved: every list says
 * "Not connected" with the reason, and its forms keep Save off. Print opens the paper preview of the record's own fields (values blank until a service holds them).
 * Drawing 11 gives allowances, overtime, advances and questions no edit form (record pages show only their decision actions, Print or Answer), so none is added.
 */
import {Check,CircleHelp,CalendarRange,Calculator,Gift,Landmark,Layers,MessageCircleQuestion,Paperclip,Pencil,Plus,Printer,Scale,Send,AlarmClockPlus,X,Undo2,FileText} from "lucide-react";
import Link from "next/link";
import {useState} from "react";
import {DwCard,DwEmpty,DwKv,DwTable} from "../dw/Dw";
import {usePreview} from "../../drawn-support/DualPreview";
import type {PaperSection} from "../../drawn-support/print-html";
import {NcForm,type NcKind} from "./forms";
import {PayAttachments,PAY_ATTACH_REGISTER} from "./Attachments";
import {Acts,Crumb,M24,NotConnected,PayBtn,PayHead,PayList,refusal,usePay} from "./kit";
import {payHref,type PaySlug} from "./routes";
import {gridDoc,type GradeRow} from "./printouts";
import {call,showMoney,type Page} from "../../../lib/hr/client";
import {CatalogueCard,sendAllowanceType} from "./Catalogue";
import {AddOvertime,GiveAllowance,useAllowanceRows,useOvertimeRows} from "./RegisterData";
import {actFits,needsApprover,NOT_PAID_OUT,shownFields} from "../../../lib/hr/pay-register";
import {LiveRegisterForm,hasLiveForm,liveAct,useLiveRecord,useLiveRows,type LiveAct} from "./RegisterLive";
import {PayForm} from "./kit";
import {useGradeRegister,useLayoutRegister} from "./PayRegistersLive";
import type {LucideIcon} from "lucide-react";
import type {PayKey} from "../../../lib/hr/pay-i18n";

type RegKey="structures"|"allowances"|"overtime"|"advances"|"part-month"|"settlement"|"bank-layouts"|"questions";
type Action={en:string;fr:string;icon:LucideIcon;kind?:"p"|"s";form?:NcKind;off?:PayKey;print?:1};
type Reg={slug:PaySlug;icon:LucideIcon;titleKey:"structures.title"|"allowances.title"|"overtime.title"|"advances.title"|"partMonth.title"|"settlement.title"|"bank.title"|"questions.title";
 sub:[string,string];cols:[string,string][];create:Action[];nc:PayKey;
 record:{en:string;fr:string;fields:[string,string][];acts:Action[];kind:"request"|"grade"|"register"|"question";extra?:"schedule"|"steps"}};
const f=(en:string,fr:string):[string,string]=>[en,fr];
const approveRefuse:Action[]=[{en:"Approve",fr:"Approuver",icon:Check,kind:"p",off:"nc.formOff" as const},{en:"Refuse",fr:"Refuser",icon:X,off:"nc.formOff" as const}];
const printAct:Action={en:"Print",fr:"Imprimer",icon:Printer,print:1};
const registerActs:Action[]=[{en:"Correct details",fr:"Corriger",icon:Pencil,form:"partCorrect"},printAct,{en:"Attach",fr:"Joindre",icon:Paperclip,form:"attach"}];

const REGS:Record<RegKey,Reg>={
 structures:{slug:"structures",icon:Layers,titleKey:"structures.title",sub:["Grades and steps. A change needs a second person.","Grades et échelons. Un changement exige une seconde personne."],
  cols:[f("Grade","Grade"),f("Job","Emploi"),f("Base","Base"),f("Per step","Par échelon"),f("Staff","Employés")],create:[{en:"Propose a new grade",fr:"Proposer un grade",icon:Plus,kind:"p",form:"gradeNew"}],nc:"nc.grades",
  record:{en:"Grade",fr:"Grade",kind:"grade",fields:[],extra:"steps",acts:[{en:"Propose a change",fr:"Proposer un changement",icon:Pencil,kind:"p",form:"gradeChange"}]}},
 allowances:{slug:"allowances",icon:Gift,titleKey:"allowances.title",sub:["Types, then who receives them.","Les types, puis les bénéficiaires."],
  cols:[f("Employee","Employé"),f("Allowance","Prime"),f("Amount","Montant"),f("State","État")],create:[{en:"New type",fr:"Nouveau type",icon:Plus,form:"typeNew"},{en:"Give an allowance",fr:"Attribuer",icon:Plus,kind:"p",form:"allowanceGive"}],nc:"nc.allowances",
  record:{en:"Allowance",fr:"Prime",kind:"request",fields:[f("Employee","Employé"),f("State","État"),f("Asked by","Demandé par"),f("Decided by","Décidé par"),f("Allowance","Prime"),f("Monthly amount","Montant")],acts:[...approveRefuse,printAct]}},
 overtime:{slug:"overtime",icon:AlarmClockPlus,titleKey:"overtime.title",sub:["Declared, approved by another person, then paid with the month.","Déclarées, approuvées, puis payées avec le mois."],
  cols:[f("Employee","Employé"),f("Date","Date"),f("Hours","Heures"),f("Rate","Taux"),f("Why","Motif"),f("State","État")],create:[{en:"Add overtime",fr:"Ajouter",icon:Plus,kind:"p",form:"overtime"}],nc:"nc.overtime",
  record:{en:"Overtime",fr:"Heures supplémentaires",kind:"request",fields:[f("Employee","Employé"),f("State","État"),f("Asked by","Demandé par"),f("Decided by","Décidé par"),f("Date","Date"),f("Hours","Heures"),f("Rate","Taux"),f("Why","Motif")],acts:[...approveRefuse,printAct]}},
 advances:{slug:"advances",icon:Scale,titleKey:"advances.title",sub:["Repaid from pay each month until nothing is left.","Retenues chaque mois jusqu’à solde."],
  cols:[f("Employee","Employé"),f("Kind","Type"),f("Total","Total"),f("Each month","Par mois"),f("Left","Reste"),f("State","État")],create:[{en:"New advance or deduction",fr:"Nouvelle avance ou saisie",icon:Plus,kind:"p",form:"loan"}],nc:"nc.advances",
  record:{en:"Advance or deduction",fr:"Avance ou saisie",kind:"request",extra:"schedule",fields:[f("Employee","Employé"),f("State","État"),f("Asked by","Demandé par"),f("Decided by","Décidé par"),f("Kind","Type"),f("Total","Total"),f("Each month","Par mois"),f("Left","Reste"),f("Reference","Référence")],
   acts:[...approveRefuse,{en:"Stop deduction",fr:"Arrêter la retenue",icon:X,kind:"p" as const,off:"nc.formOff" as const},printAct]}},
 "part-month":{slug:"part-month",icon:CalendarRange,titleKey:"partMonth.title",sub:["For people who start or leave during a month.","Entrées et sorties en cours de mois."],
  cols:[f("Staff member","Employé"),f("Monthly salary","Salaire mensuel"),f("Working days in the month","Jours ouvrables"),f("State","État")],create:[{en:"Add",fr:"Ajouter",icon:Plus,kind:"p",form:"partAdd"}],nc:"nc.partMonth",
  record:{en:"Part-month pay",fr:"Paie au prorata",kind:"register",fields:[f("Staff member","Employé"),f("Monthly salary","Salaire mensuel"),f("Working days in the month","Jours ouvrables"),f("Days worked","Jours travaillés"),f("Why","Motif"),f("Pay for the days worked","Paie des jours travaillés")],
   acts:[{en:"Check",fr:"Contrôler",icon:Check,kind:"p",form:"check"},{en:"Send back",fr:"Renvoyer",icon:Undo2,off:"nc.formOff" as const},...registerActs]}},
 settlement:{slug:"settlement",icon:Calculator,titleKey:"settlement.title",sub:["Worked out line by line from the figures entered.","Calculé ligne par ligne."],
  cols:[f("Staff member","Employé"),f("Monthly salary","Salaire"),f("Days worked, not yet paid","Jours non payés"),f("State","État")],create:[{en:"New settlement",fr:"Nouveau solde",icon:Plus,kind:"p",form:"settlementNew"}],nc:"nc.settlement",
  record:{en:"Final settlement calculation",fr:"Calcul du solde de tout compte",kind:"register",fields:[f("Staff member","Employé"),f("Monthly salary","Salaire"),f("Days worked, not yet paid","Jours non payés"),f("Leave days owed","Congés dus"),f("Notice pay","Préavis"),f("End of service pay","Indemnité de départ"),f("Advances still owed","Avances restantes"),f(NOT_PAID_OUT,"Avance ou prêt approuvé, non versé : non repris"),f("To pay, before tax","À payer, avant impôt"),f("Paid","Payé")],
   acts:[{en:"Check",fr:"Contrôler",icon:Check,kind:"p",form:"check"},{en:"Approve",fr:"Approuver",icon:Check,off:"nc.formOff" as const},{en:"Send back",fr:"Renvoyer",icon:Undo2,off:"nc.formOff" as const},{en:"Record the payment",fr:"Enregistrer le paiement",icon:Check,kind:"p",form:"settlementPaid"},...registerActs]}},
 "bank-layouts":{slug:"bank-layouts",icon:Landmark,titleKey:"bank.title",sub:["Each bank gets its own columns and order.","Chaque banque a son format."],
  cols:[f("Bank","Banque"),f("Columns in order","Colonnes dans l’ordre"),f("Separator","Séparateur"),f("State","État")],create:[{en:"Add a bank",fr:"Ajouter",icon:Plus,kind:"p",form:"bankAdd"}],nc:"nc.bank",
  record:{en:"Bank file layout",fr:"Format de fichier bancaire",kind:"register",fields:[f("Bank","Banque"),f("Columns in order","Colonnes dans l’ordre"),f("Separator","Séparateur"),f("Tested with the bank","Testé avec la banque")],
   acts:[{en:"Put into use",fr:"Mettre en service",icon:Check,kind:"p",form:"putInUse"},{en:"Stop using",fr:"Retirer",icon:X,off:"nc.formOff" as const},...registerActs]}},
 questions:{slug:"questions",icon:MessageCircleQuestion,titleKey:"questions.title",sub:["Staff ask, the payroll officer answers.","Les employés demandent, la paie répond."],
  cols:[f("Employee","Employé"),f("Month","Mois"),f("Question","Question"),f("State","État")],create:[{en:"Ask a question",fr:"Poser une question",icon:Plus,kind:"p",form:"ask"}],nc:"nc.questions",
  record:{en:"Question",fr:"Question",kind:"question",fields:[],acts:[{en:"Answer",fr:"Répondre",icon:Send,kind:"p",form:"answer"}]}},
};

/** A register list with no service behind it: the drawn head, tools and columns, the reason, and a link to the record layout. */
export function NcRegisterList({reg,children}:{reg:RegKey;children?:React.ReactNode}){
 const {t,l,lang}=usePay();
 const r=REGS[reg];
 const [form,setForm]=useState<NcKind|null>(null);
 const prev=usePreview(lang);
 const [gridFail,setGridFail]=useState<string|null>(null);
 /** The same salary grid document as on the Reports page. */
 const printGrid=async()=>{const x=await call<Page<GradeRow>>("GET","pay-grades",{query:{page:0,size:100}});setGridFail(refusal(lang,x));if(x.ok)prev.open(gridDoc(lang,x.data.items??[]));};
 const cols=[...r.cols.map(c=>l(c[0],c[1])),""];
 const ot=useOvertimeRows(reg==="overtime"),al=useAllowanceRows(reg==="allowances");
 const lv=useLiveRows(reg);
 const lay=useLayoutRegister(reg==="bank-layouts"),gr=useGradeRegister(reg==="structures");   // V520-V522
 const live=ot??al??lv??lay??gr;
 return <>
  <PayHead title={t(r.titleKey)} sub={l(r.sub[0],r.sub[1])} icon={r.icon} acts={<>{r.create.map(a=>
   <PayBtn key={a.en} kind={a.kind??"s"} label={l(a.en,a.fr)} icon={a.icon} need={M24.payrollPrepare} onClick={a.form?()=>setForm(a.form!):undefined}/>)}
   {reg==="structures"&&<PayBtn label={l("Print the grid","Imprimer la grille")} icon={Printer} onClick={()=>void printGrid()}/>}</>}/>
  {gridFail&&<p className="crit" role="alert">{gridFail}</p>}
  {reg==="allowances"&&<CatalogueCard kind="allowance" noPropose/>}
  {reg==="overtime"&&<CatalogueCard kind="overtime"/>}
  {children}
  {live?<PayList title={t(r.titleKey)} exportName={r.slug} cols={cols} rows={live.rows} loading={live.loading} failure={live.failure} onRetry={live.reload}/>
   :<PayList title={t(r.titleKey)} exportName={r.slug} cols={cols} rows={[]} notConnected={t(r.nc)}/>}
  {al?.node}
  {reg==="structures"&&prev.node}
  <p><Link className="lnk" href={payHref(r.slug,"layout")}>{t("nc.layout")}</Link></p>
  {form&&hasLiveForm(form,reg,false)&&<LiveRegisterForm kind={form} reg={reg} onClose={()=>setForm(null)} onDone={()=>lv?.reload()}/>}
  {form==="allowanceGive"&&<GiveAllowance onClose={()=>setForm(null)} onDone={()=>al?.reload()}/>}
  {form==="overtime"&&<AddOvertime onClose={()=>setForm(null)} onDone={()=>ot?.reload()}/>}
  {form&&form!=="allowanceGive"&&form!=="overtime"&&!hasLiveForm(form,reg,false)&&<NcForm kind={form} onClose={()=>setForm(null)} onSend={form==="typeNew"?v=>sendAllowanceType(v,lang):(lay??gr)?v=>(lay??gr)!.send(form,v):undefined}/>}
 </>;
}

/** The record page of a register, drawn with empty values. */
export function NcRecord({reg,id}:{reg:RegKey;id:string}){
 const {t,l}=usePay();
 const r=REGS[reg];
 const [form,setForm]=useState<NcKind|null>(null);
 const rec=r.record;
 const {lang}=usePay();
 const prev=usePreview(lang);
 /* Live registers (V525-V529): the record's values, schedule and history from hr-payroll-core, and its buttons send real commands. */
 const lr=useLiveRecord(reg,id);
 /* The record is named by its person, never by its long number. */
 const person=lr?.row?[lr.row.familyName,lr.row.givenName].filter(Boolean).join(" "):"";
 const title=person?`${l(rec.en,rec.fr)} · ${person}`:l(rec.en,rec.fr);
 const [dec,setDec]=useState<LiveAct|null>(null);
 const [decErr,setDecErr]=useState<string|null>(null);
 const val=(en:string)=>lr?.values[en]??"—";
 const runAct=async(act:LiveAct)=>{if(!lr)return;if(act.note){setDec(act);return;}setDecErr(await lr.send(act.path,act.body(lr.version,"")));};
 /* Paper preview of this record: its own drawn fields, with the values the payroll service holds; empty when it holds none (never sample data). */
 const paper=():PaperSection[]=>{
  const blank=(rows:[string,string][])=>rows.map(([en,fr])=>[l(en,fr),lr?.values[en]??null] as [string,string|null]);
  const main:PaperSection=rec.kind==="question"?{heading:l("Question","Question"),rows:blank([f("Employee","Employé"),f("Month","Mois"),f("Question","Question"),f("Answer","Réponse")])}
   :rec.kind==="grade"?{heading:l("Steps","Échelons"),rows:blank([f("Step","Échelon"),f("Monthly base","Base mensuelle")])}
   :{heading:rec.kind==="register"?l("Details","Détails"):l("Request","Demande"),rows:blank(shownFields(rec.fields,lr?.values))};
  const out=[main];
  if(rec.extra==="schedule")out.push({heading:l("Repayment schedule","Échéancier"),rows:lr?.schedule.length?lr.schedule.map(x=>[x.month.slice(0,7),`${l("Taken","Retenu")} ${showMoney(x.taken,lang)} · ${l("Left","Reste")} ${showMoney(x.left,lang)}`] as [string,string|null]):blank([f("Month","Mois"),f("Taken","Retenu"),f("Left","Reste")])});
  return out;
 };
 return <>
  <Crumb label={t(r.titleKey)} href={payHref(r.slug)} id={person||"—"}/>
  <PayHead title={title} sub={lr?.row?lr.values["State"]:lr?"":t("nc.recordSub")} icon={rec.kind==="question"?CircleHelp:FileText} acts={<Acts>{rec.acts.filter(a=>(a.form!=="settlementPaid"||!!lr?.status)&&actFits(reg,a.en,lr?.status,!!lr?.row?.paidOn)).map(a=>
   <PayBtn key={a.en} kind={a.kind??"s"} label={l(a.en,a.fr)} icon={a.icon} need={needsApprover(reg,a.en,lr?.status)?M24.payrollApprove:undefined} reason={a.off&&!(lr&&liveAct(reg,a.en,lr.status))?t(a.off):undefined}
    onClick={a.print?()=>prev.open({title,sections:paper(),warning:lr?undefined:t(r.nc)}):lr&&liveAct(reg,a.en,lr.status)?()=>void runAct(liveAct(reg,a.en,lr.status)!):a.form?()=>setForm(a.form!):undefined}/>)}</Acts>}/>
  {!lr&&<NotConnected reason={t(r.nc)}/>}
  {decErr&&<p role="alert">{decErr}</p>}
  {rec.kind==="question"?<><DwCard title={l("Question","Question")}><DwEmpty>{lr?.row?`${val("Employee")} · ${val("Month")} · ${val("Question")}`:"—"}</DwEmpty></DwCard><DwCard title={l("Answer","Réponse")}><DwEmpty>{lr?.row?.answer?String(lr.row.answer):l("Not answered yet.","Pas encore de réponse.")}</DwEmpty></DwCard></>
   :rec.kind==="grade"?<>
    <DwCard title={l("Steps","Échelons")}><DwKv rows={[[l("Step","Échelon"),"—"],[l("Monthly base","Base mensuelle"),"—"]]}/></DwCard>
    <DwCard title={l("Staff on this grade","Employés de ce grade")}><DwEmpty>—</DwEmpty></DwCard></>
   :<DwCard title={rec.kind==="register"?l("Details","Détails"):l("Request","Demande")}><DwKv rows={shownFields(rec.fields,lr?.values).map(([en,fr])=>[l(en,fr),val(en)] as [string,string])}/></DwCard>}
  {rec.extra==="schedule"&&<DwCard title={l("Repayment schedule","Échéancier")}>{lr?.schedule.length
   ?<DwTable label={l("Repayment schedule","Échéancier")} keys={lr.schedule.map(x=>x.month)} cols={[l("Month","Mois"),l("Taken","Retenu"),l("Left","Reste")]}
     rows={lr.schedule.map(x=>[x.month.slice(0,7),showMoney(x.taken,lang),showMoney(x.left,lang)])}/>
   :<DwKv rows={[[l("Month","Mois"),"—"],[l("Taken","Retenu"),"—"],[l("Left","Reste"),"—"]]}/>}</DwCard>}
  {rec.kind==="register"&&(lr?.row&&PAY_ATTACH_REGISTER[reg]?<PayAttachments register={PAY_ATTACH_REGISTER[reg]!} recordId={String(lr.row.id)} open={form==="attach"} onClose={()=>setForm(null)}/>
   :<DwCard title={l("Attachments","Pièces jointes")}><DwEmpty>{l("No file.","Aucun fichier.")}</DwEmpty></DwCard>)}
  <DwCard title={rec.kind==="register"?l("History (added to, never edited)","Historique (ajouts seulement)"):l("History","Historique")}>{lr?.history.length?<DwKv rows={lr.history.map((h,i)=>[String(i+1),h] as [string,string])}/>:<DwEmpty>{l("Nothing recorded.","Rien d’enregistré.")}</DwEmpty>}</DwCard>
  {form&&lr&&hasLiveForm(form,reg,true)&&<LiveRegisterForm kind={form} reg={reg} onClose={()=>setForm(null)} onDone={()=>setForm(null)} record={{row:lr.row,version:lr.version,send:lr.send}}/>}
  {form&&!(form==="attach"&&lr?.row&&PAY_ATTACH_REGISTER[reg])&&!(lr&&hasLiveForm(form,reg,true))&&<NcForm kind={form} code={id==="layout"?undefined:id} onClose={()=>setForm(null)}/>}
  {dec&&lr&&dec.note&&<PayForm title={l(dec.note[0],dec.note[1])} fields={[{name:"note",label:l(dec.note[0],dec.note[1]),type:"area",required:true,maxLength:300}]} submit={l("Send","Envoyer")}
   onClose={()=>setDec(null)} onSubmit={v=>lr.send(dec.path,dec.body(lr.version,v.note))}/>}
  {prev.node}
 </>;
}
export const NC_REGISTERS:RegKey[]=["structures","allowances","overtime","advances","part-month","settlement","bank-layouts","questions"];
