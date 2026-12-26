"use client";
/**
 * Drawn perioperative cards of 13-theatre.html, read from and written to the M14 service (V1076, contracts/openapi/medicuria-m14-periop-v1.json):
 *  - Readiness tab: "Anaesthesia assessment" (ASA, Airway, Last food, Planned anaesthesia, Blood reserved, Results seen; button "Assess").
 *  - Operation tab: "Operation record" (Procedure done, Findings, Blood loss (mL), Orders after the operation, Counted at closing).
 *  - Anaesthesia tab: "Medicine or fluid given" (Dose and route, Given by) and "Chart over time" from the recorded readings.
 * All records are add-only: "Correct details" writes a new row naming the one it corrects. Each opened form keeps one commandId,
 * so a retry after a lost reply replays instead of recording twice. The service checks every permission and case state.
 */
import {Activity,ClipboardCheck,FileText,PenLine,Syringe} from "lucide-react";
import {useRef,useState} from "react";
import {facilityClock,facilityDayOf,facilityInstant,showTime} from "../../lib/facility-profile";
import {Empty,Table} from "../drawn-work/DrawnWork";
import {FormDialog,Kv,pick,type FieldSpec,type L} from "../drawn-work/DrawnKit";
import {w13} from "../drawn-work/words13";
import {colleague,staffName,useStaffNames} from "../notes/use-staff-names";
import {useCurrentStaff} from "../app-shell/CurrentStaff";
import {cssdError,newCommand,post,useCssd} from "./cssd-data";
import {NowInput} from "./NowInput";
import {facilityInputToIso} from "../dashboards/kit";

type Assessment={assessmentId:string;asaClass:number;emergency:boolean;airway:string;lastFoodAt:string|null;plannedAnaesthesia:string;bloodReserved:boolean;resultsSeen:boolean;correctsId:string|null;recordedBy:string;recordedAt:string};
type OpNote={noteId:string;procedureDone:string;findings:string;bloodLossMl:number;postOpOrders:string;countedAtClosing:boolean;correctsId:string|null;correctionReason:string|null;recordedBy:string;recordedAt:string;signedBy?:string|null;signedAt?:string|null};
type Medication={entryId:string;kind:string;name:string;dose:string;route:string;givenAt:string;givenBy:string;correctsId:string|null;correctionReason:string|null;recordedAt:string;allergiesChecked?:boolean|null};

const PLANS:[string,string,string][]=[["GENERAL","General","Générale"],["SPINAL","Spinal","Rachianesthésie"],["EPIDURAL","Epidural","Péridurale"],["REGIONAL_BLOCK","Regional block","Bloc régional"],["LOCAL","Local","Locale"],["SEDATION","Sedation","Sédation"]];
const ROUTES:[string,string,string][]=[["IV","Into a vein (IV)","Intraveineuse (IV)"],["IM","Into a muscle (IM)","Intramusculaire (IM)"],["SC","Under the skin (SC)","Sous-cutanée (SC)"],["PO","By mouth","Par la bouche"],["INHALED","Inhaled","Inhalée"],["EPIDURAL","Epidural","Péridurale"],["SPINAL","Spinal","Rachidienne"],["INFILTRATION","Infiltration","Infiltration"],["OTHER","Other","Autre"]];
export const routeWord=(l:L,code:string)=>{const r=ROUTES.find(x=>x[0]===code);return r?pick(l,r[1],r[2]):code;};
const yes=(l:L,v:boolean)=>v?pick(l,"Yes","Oui"):pick(l,"No","Non");
const path=(caseId:string,leaf:string)=>"cases/"+encodeURIComponent(caseId)+"/"+leaf;
const refusal=(l:L,code:string)=>code==="m14_periop_wrong_case_state"?pick(l,"This cannot be recorded at this step of the case.","Ceci ne peut pas être noté à cette étape de l'intervention.")
 :code==="m14_allergy_check_missing"?pick(l,"Tick that the allergies were checked before giving the medicine.","Cochez que les allergies ont été vérifiées avant de donner le médicament.")
 :code.startsWith("invalid_")?pick(l,"Check the values.","Vérifiez les valeurs."):cssdError(l,code);
/** The latest row that no later row corrects. */
function current<T extends {correctsId:string|null}>(rows:T[],id:(r:T)=>string):T|undefined{
 const corrected=new Set(rows.map(r=>r.correctsId).filter(Boolean));
 return rows.find(r=>!corrected.has(id(r)));
}

/** Assessment before anaesthesia. A correction is a new entry that names the earlier one. */
export function AssessmentCard({caseId,lang,canRecord=true}:{caseId:string;lang:L;canRecord?:boolean}){
 const w=(s:string)=>w13(lang,s);
 const list=useCssd<{items:Assessment[]}>(path(caseId,"preop-assessments"));
 const [form,setForm]=useState<{command:string;corrects?:Assessment}|null>(null);
 const a=current(list.data?.items??[],r=>r.assessmentId);
 const plan=(c:string)=>{const p=PLANS.find(x=>x[0]===c);return p?(lang==="fr"?p[2]:p[1]):c;};
 const fields:FieldSpec[]=[
  {name:"asa",label:"ASA",type:"select",required:true,options:["1","2","3","4","5","6"].map(x=>[x,"ASA "+x] as [string,string]),value:a?String(a.asaClass):""},
  {name:"em",label:pick(lang,"Emergency (E)","Urgence (E)"),type:"checkbox",value:a?.emergency?"1":""},
  {name:"airway",label:w("Airway"),required:true,value:a?.airway},
  // An update keeps the last food already recorded: the new entry takes the place of the old one, and an empty time would lose the fasting time.
  {name:"foodDay",label:w("Last food"),type:"date",value:a?.lastFoodAt?facilityDayOf(a.lastFoodAt)??"":""},{name:"foodTime",label:w("Last food")+" · "+w("Time"),type:"time",value:a?.lastFoodAt?facilityClock(a.lastFoodAt):""},
  {name:"plan",label:w("Planned anaesthesia"),type:"select",required:true,options:PLANS.map(p=>[p[0],lang==="fr"?p[2]:p[1]] as [string,string]),value:a?.plannedAnaesthesia},
  {name:"blood",label:w("Blood reserved"),type:"checkbox",value:a?.bloodReserved?"1":""},
  {name:"seen",label:w("Results seen"),type:"checkbox",value:a?.resultsSeen?"1":""},
 ];
 return <>
  {list.phase==="loading"?<Empty icon={false}>{pick(lang,"Loading…","Chargement…")}</Empty>
   :list.phase!=="ready"?<Empty>{pick(lang,"The assessment could not be read.","L'évaluation n'a pas pu être lue.")}</Empty>
   :!a?<Empty>{w("Not assessed.")}</Empty>
   :<Kv rows={[["ASA",String(a.asaClass)+(a.emergency?"E":"")],[w("Airway"),a.airway],[w("Last food"),a.lastFoodAt?showTime(a.lastFoodAt):"—"],[w("Planned anaesthesia"),plan(a.plannedAnaesthesia)],
     [w("Blood reserved"),yes(lang,a.bloodReserved)],[w("Results seen"),yes(lang,a.resultsSeen)],[pick(lang,"Recorded","Noté"),showTime(a.recordedAt)]]}/>}
  {/* The anaesthetist assesses; the others read. */}
  {canRecord&&<div className="cx-row"><button type="button" className="button-secondary b" aria-haspopup="dialog" disabled={list.phase!=="ready"} onClick={()=>setForm({command:newCommand(),corrects:a})}>
   {a?<PenLine aria-hidden="true"/>:<ClipboardCheck aria-hidden="true"/>}<span>{a?w("Update assessment"):w("Assess")}</span></button></div>}
  {form&&<FormDialog title={w("Anaesthesia assessment")} ok={w("Save")} lang={lang} close={w("Close")} onClose={()=>setForm(null)} fields={fields}
   onSubmit={async v=>{
    // Hospital clock (M29 time zone); a day without a time, or a time without a day, is refused.
    if(!!v.foodDay!==!!v.foodTime)return w("Check the values.");
    const food=v.foodDay?facilityInstant(v.foodDay,v.foodTime):null;
    if(v.foodDay&&!food)return w("Check the values.");
    const err=await post(path(caseId,"preop-assessments"),{commandId:form.command,asaClass:Number(v.asa),emergency:v.em==="1",airway:v.airway,lastFoodAt:food,
     plannedAnaesthesia:v.plan,bloodReserved:v.blood==="1",resultsSeen:v.seen==="1",...(form.corrects?{correctsId:form.corrects.assessmentId}:{})});
    if(err)return refusal(lang,err);
    setForm(null);void list.reload();return null;
   }}/>}
 </>;
}

/** Operation note: write, sign, correct. A correction is a new entry that names the earlier one. */
export function OperativeNoteCard({caseId,lang,canRecord=true,first=true}:{caseId:string;lang:L;canRecord?:boolean;/** The first record may be written here (not while another form on the page asks for it). */first?:boolean}){
 const w=(s:string)=>w13(lang,s);
 const list=useCssd<{items:OpNote[]}>(path(caseId,"operative-notes"));
 const [form,setForm]=useState<{command:string;corrects?:OpNote}|null>(null);
 const n=current(list.data?.items??[],r=>r.noteId);
 const [signing,setSigning]=useState(false),[signMsg,setSignMsg]=useState("");
 const sign=async(note:OpNote)=>{
  setSigning(true);setSignMsg("");
  const err=await post(path(caseId,"operative-notes/"+encodeURIComponent(note.noteId)+"/sign"),{commandId:newCommand()});
  setSigning(false);
  if(err)setSignMsg(err==="m14_sign_own_record_only"?pick(lang,"Only the surgeon who wrote this record can sign it.","Seul le chirurgien qui a rédigé ce compte rendu peut le signer.")
   :err==="m14_record_already_signed"?pick(lang,"This record is already signed.","Ce compte rendu est déjà signé."):refusal(lang,err));
  void list.reload();
 };
 return <>
  {list.phase==="loading"?<Empty icon={false}>{pick(lang,"Loading…","Chargement…")}</Empty>
   :list.phase!=="ready"?<Empty>{pick(lang,"The operation record could not be read.","Le compte rendu n'a pas pu être lu.")}</Empty>
   :!n?<Empty>{w("Operation record missing.")}</Empty>
   :<Kv rows={[[w("Procedure done"),n.procedureDone],[w("Findings"),n.findings],[w("Blood loss (mL)"),String(n.bloodLossMl)],[w("Orders after the operation"),n.postOpOrders],
     [w("Counted at closing"),yes(lang,n.countedAtClosing)],[pick(lang,"Recorded","Noté"),showTime(n.recordedAt)+(n.correctionReason?" · "+n.correctionReason:"")],
     [w("Sign record"),n.signedAt?pick(lang,"Signed","Signé")+" · "+showTime(n.signedAt):pick(lang,"Not signed","Non signé")]]}/>}
  {canRecord&&(n||first)&&<div className="cx-row"><button type="button" className="button-secondary b" aria-haspopup="dialog" disabled={list.phase!=="ready"} onClick={()=>setForm({command:newCommand(),corrects:n})}>
   {n?<PenLine aria-hidden="true"/>:<FileText aria-hidden="true"/>}<span>{n?w("Correct details"):w("Write the operation record")}</span></button>
   {/* "Sign record" (V1077): the surgeon signs their own record, once; the service refuses anyone else. Corrections stay new rows. */}
   {n&&!n.signedAt&&<button type="button" className="button-primary b" disabled={signing} onClick={()=>void sign(n)}><PenLine aria-hidden="true"/><span>{w("Sign record")}</span></button>}</div>}
  {signMsg&&<p className="fnote" role="status">{signMsg}</p>}
  {form&&<FormDialog title={w("Operation record")} ok={w("Save")} lang={lang} close={w("Close")} onClose={()=>setForm(null)}
   fields={[{name:"done",label:w("Procedure done"),required:true,value:form.corrects?.procedureDone},{name:"findings",label:w("Findings"),type:"textarea",required:true,value:form.corrects?.findings},
    {name:"loss",label:w("Blood loss (mL)"),type:"number",required:true,min:0,max:20000,value:form.corrects?String(form.corrects.bloodLossMl):""},
    {name:"orders",label:w("Orders after the operation"),type:"textarea",required:true,value:form.corrects?.postOpOrders},
    {name:"counted",label:w("Counted at closing"),type:"checkbox",value:form.corrects?.countedAtClosing?"1":""},
    ...(form.corrects?[{name:"reason",label:pick(lang,"Reason for the correction","Motif de la correction"),type:"textarea" as const,required:true}]:[])]}
   onSubmit={async v=>{
    const loss=Number(v.loss);
    if(!/^\d{1,5}$/.test(v.loss)||loss>20000)return w("Check the blood loss.");
    if(form.corrects&&v.reason.length<8)return pick(lang,"Give the reason in at least 8 characters.","Indiquez le motif en 8 caractères au moins.");
    const err=await post(path(caseId,"operative-notes"),{commandId:form.command,procedureDone:v.done,findings:v.findings,bloodLossMl:loss,postOpOrders:v.orders,countedAtClosing:v.counted==="1",
     ...(form.corrects?{correctsId:form.corrects.noteId,correctionReason:v.reason}:{})});
    if(err)return refusal(lang,err);
    setForm(null);void list.reload();return null;
   }}/>}
 </>;
}

/**
 * The end of the operation in one form: the operation record, then the case moves to recovery. The record is saved first; when the case may not move yet
 * (a count or the sign-out is missing) it is kept and only the time is asked at the next press. The summary of the case is made from the record.
 */
export function FinishOperation({caseId,lang,counted,off,words,confirm,finish}:{caseId:string;lang:L;counted:boolean;off:boolean;words:{title:string;time:string;save:string};
 confirm:(run:()=>Promise<void>)=>void;finish:(completedAt:string,summary:string)=>Promise<void>}){
 const w=(s:string)=>w13(lang,s);
 const list=useCssd<{items:OpNote[]}>(path(caseId,"operative-notes"));
 const n=current(list.data?.items??[],r=>r.noteId);
 const [msg,setMsg]=useState(""),[busy,setBusy]=useState(false);
 // The same words sent again after a lost answer are the same command; changed words are a new one.
 const intent=useRef({sig:"",id:""});
 const save=(f:FormData)=>{
  const v=(k:string)=>String(f.get(k)??"").trim(),at=facilityInputToIso(v("at"));setMsg("");
  if(!at)return setMsg(w("Check the values."));
  if(!n){
   if([v("done"),v("findings"),v("orders")].some(x=>x.length<3))return setMsg(pick(lang,"Write the procedure done, the findings and the orders.","Écrivez l’acte réalisé, les constatations et les consignes."));
   if(!/^\d{1,5}$/.test(v("loss"))||Number(v("loss"))>20000)return setMsg(w("Check the blood loss."));
  }
  confirm(async()=>{
   setBusy(true);
   try{
    let done=n?.procedureDone??"",findings=n?.findings??"";
    if(!n){
     done=v("done");findings=v("findings");
     const body={procedureDone:done,findings,bloodLossMl:Number(v("loss")),postOpOrders:v("orders"),countedAtClosing:counted},sig=caseId+JSON.stringify(body);
     if(intent.current.sig!==sig)intent.current={sig,id:newCommand()};
     const err=await post(path(caseId,"operative-notes"),{commandId:intent.current.id,...body});
     if(err)return setMsg(refusal(lang,err));
     await list.reload();
    }
    await finish(at,(done+". "+findings).slice(0,2000));
   }finally{setBusy(false);}
  });
 };
 return <form className="cx-form" noValidate onSubmit={e=>{e.preventDefault();save(new FormData(e.currentTarget));}}>
  <h3>{words.title}</h3>
  <p className="fnote">{n?pick(lang,"The operation record is saved. Only the end of the operation is missing.","Le compte rendu est enregistré. Il ne manque que la fin de l’opération."):pick(lang,"Fields marked * are required.","Les champs marqués * sont obligatoires.")}</p>
  <div className="cx-fields">
   <NowInput name="at" label={words.time} lang={lang}/>
   {!n&&<>
    <label><span>{w("Blood loss (mL)")} *</span><input name="loss" type="number" min={0} max={20000} step={1} inputMode="numeric"/></label>
    <label className="w"><span>{w("Procedure done")} *</span><input name="done" type="text" maxLength={500} autoComplete="off"/></label>
    <label className="w"><span>{w("Findings")} *</span><textarea name="findings" rows={3} maxLength={4000}/></label>
    <label className="w"><span>{w("Orders after the operation")} *</span><textarea name="orders" rows={3} maxLength={4000}/></label></>}
  </div>
  {msg&&<p role="alert">{msg}</p>}
  <div className="cx-row"><button type="submit" className="button-primary b" disabled={off||busy||list.phase!=="ready"}><ClipboardCheck aria-hidden="true"/><span>{words.save}</span></button></div>
 </form>;
}

/** The consent paper: what is agreed, and the lines to sign. The signed paper is then recorded under Consent; printing it proves nothing. */
export function ConsentPaper({lang,surgeon}:{lang:L;surgeon:string}){
 const line=(en:string,fr:string)=><tr key={en}><th scope="row" style={{textAlign:"start"}}>{pick(lang,en,fr)}</th><td style={{height:44,minWidth:260,borderBlockEnd:"1px solid"}}/></tr>;
 return <>
  <p>{pick(lang,"Surgeon","Chirurgien")}: <b>{surgeon}</b></p>
  <p>{pick(lang,"The operation named above, its reason, its main risks and the other choices were explained to me in a language I understand. I could ask questions. I agree to this operation and to the anaesthesia it needs. I may change my mind before it starts.",
   "L’opération nommée ci-dessus, sa raison, ses principaux risques et les autres choix m’ont été expliqués dans une langue que je comprends. J’ai pu poser des questions. J’accepte cette opération et l’anesthésie nécessaire. Je peux changer d’avis avant le début.")}</p>
  <table><tbody>{line("Name of the person who agrees","Nom de la personne qui consent")}{line("Relationship, if not the patient","Lien avec le patient, si ce n’est pas le patient")}{line("Signature or thumbprint","Signature ou empreinte")}{line("Date and time","Date et heure")}
   {line("Signature of the surgeon","Signature du chirurgien")}{line("Name and signature of the witness","Nom et signature du témoin")}</tbody></table>
 </>;
}

/** Medicines given during the operation, with dose, route, time and who gave them. A correction is a new entry. */
export function MedicationCard({caseId,lang,canRecord}:{caseId:string;lang:L;canRecord:boolean}){
 const w=(s:string)=>w13(lang,s);
 const list=useCssd<{items:Medication[]}>(path(caseId,"medications"));
 const staff=useStaffNames(),me=useCurrentStaff();
 // Who gave it: the registered practitioners, or everybody with an account where the job may not read that register (the anaesthetist).
 // The person at the screen is always in the list and is chosen first.
 const givers=()=>{const known=staff.people.length?staff.people:staff.others??[];
  const list=me&&!known.some(p=>p.practitionerId.toLowerCase()===me.toLowerCase())?[{practitionerId:me,displayName:colleague(staff,me)?.displayName??pick(lang,"Myself","Moi-même")},...known]:known;
  return list.map(p=>[p.practitionerId,p.displayName] as [string,string]).sort((a,b)=>a[1].localeCompare(b[1]));};
 const myRef=()=>givers().find(g=>g[0].toLowerCase()===me?.toLowerCase())?.[0];
 // at: the time the form opens with. A correction keeps the time already recorded; a new entry starts at this moment and can be changed.
 const [form,setForm]=useState<{command:string;at:string;corrects?:Medication}|null>(null);
 const rows=list.data?.items??[];const corrected=new Set(rows.map(r=>r.correctsId).filter(Boolean));
 const name=(id:string)=>colleague(staff,id)?.displayName??"—";
 return <>
  {list.phase==="loading"?<Empty icon={false}>{pick(lang,"Loading…","Chargement…")}</Empty>
   :list.phase!=="ready"?<Empty>{pick(lang,"The medicines given could not be read.","Les médicaments donnés n'ont pas pu être lus.")}</Empty>
   :rows.length===0?<Empty>{w("Nothing recorded.")}</Empty>
   :<Table caption={w("Medicine or fluid given")} cols={[w("Time"),w("Medicine or fluid"),w("Dose and route"),w("Given by"),""]} rows={rows.map(m=>({key:m.entryId,cells:[
     showTime(m.givenAt),corrected.has(m.entryId)?<s key="n">{m.name}</s>:<b key="n">{m.name}{m.correctsId?" · "+pick(lang,"correction","correction"):""}</b>,m.dose+" · "+routeWord(lang,m.route),name(m.givenBy),
     canRecord&&!corrected.has(m.entryId)?<button key="c" type="button" className="button-secondary b" aria-haspopup="dialog" onClick={()=>setForm({command:newCommand(),at:m.givenAt,corrects:m})}><span>{w("Correct details")}</span></button>:(m.correctionReason??"")]}))}/>}
  {canRecord&&<div className="cx-row"><button type="button" className="button-secondary b" aria-haspopup="dialog" disabled={list.phase!=="ready"} onClick={()=>setForm({command:newCommand(),at:new Date().toISOString()})}><Syringe aria-hidden="true"/><span>{w("Medicine or fluid")}</span></button></div>}
  {form&&<FormDialog title={w("Medicine or fluid given")} ok={w("Save")} lang={lang} close={w("Close")} onClose={()=>setForm(null)}
   fields={[{name:"kind",label:pick(lang,"Kind","Type"),type:"select",required:true,options:[["MEDICINE",pick(lang,"Medicine","Médicament")],["FLUID",pick(lang,"Fluid","Soluté")]],value:form.corrects?.kind},
    {name:"name",label:w("Medicine or fluid"),required:true,value:form.corrects?.name},{name:"dose",label:pick(lang,"Dose","Dose"),required:true,value:form.corrects?.dose},
    {name:"route",label:pick(lang,"Route","Voie"),type:"select",required:true,options:ROUTES.map(r=>[r[0],pick(lang,r[1],r[2])] as [string,string]),value:form.corrects?.route},
    {name:"day",label:pick(lang,"Date","Date"),type:"date",required:true,value:facilityDayOf(form.at)??""},{name:"at",label:w("Time"),type:"time",required:true,value:facilityClock(form.at)},
    {name:"by",label:w("Given by"),type:"select",required:true,options:givers(),value:form.corrects?.givenBy??myRef()},
    // Drawn "Allergies checked" (V1315): ticked before a medicine; the service refuses a medicine without it while the hospital's setting is on (default).
    {name:"allergy",label:pick(lang,"Allergies checked before giving the medicine","Allergies vérifiées avant de donner le médicament"),type:"checkbox",value:form.corrects?.allergiesChecked?"1":""},
    ...(form.corrects?[{name:"reason",label:pick(lang,"Reason for the correction","Motif de la correction"),type:"textarea" as const,required:true}]:[])]}
   onSubmit={async v=>{
    const at=v.day&&v.at?facilityInstant(v.day,v.at):null;if(!at)return w("Check the values.");
    if(form.corrects&&v.reason.length<8)return pick(lang,"Give the reason in at least 8 characters.","Indiquez le motif en 8 caractères au moins.");
    const err=await post(path(caseId,"medications"),{commandId:form.command,kind:v.kind,name:v.name,dose:v.dose,route:v.route,givenAt:at,givenBy:v.by,
     ...(v.kind==="MEDICINE"?{allergiesChecked:v.allergy==="1"}:{}),
     ...(form.corrects?{correctsId:form.corrects.entryId,correctionReason:v.reason}:{})});
    if(err)return refusal(lang,err);
    setForm(null);void list.reload();return null;
   }}/>}
 </>;
}

/** The same medicines on the printed anaesthesia record. A corrected entry stays, struck through; a list that cannot be read is said, never left out. */
export function MedicationPaper({caseId,lang}:{caseId:string;lang:L}){
 const w=(s:string)=>w13(lang,s);
 const list=useCssd<{items:Medication[]}>(path(caseId,"medications")),staff=useStaffNames();
 const rows=list.data?.items??[],corrected=new Set(rows.map(r=>r.correctsId).filter(Boolean));
 if(list.phase==="loading")return <p>{pick(lang,"Loading…","Chargement…")}</p>;
 if(list.phase!=="ready")return <p role="alert"><b>{pick(lang,"The medicines given could not be read. This paper is not complete.","Les médicaments donnés n’ont pas pu être lus. Ce document n’est pas complet.")}</b></p>;
 if(rows.length===0)return <p>{w("Nothing recorded.")}</p>;
 return <table><thead><tr>{["Time","Medicine or fluid","Dose and route","Given by"].map(c=><th key={c}>{w(c)}</th>)}</tr></thead>
  <tbody>{rows.map(m=>{const old=corrected.has(m.entryId),cell=(v:string)=>old?<s>{v}</s>:v;return <tr key={m.entryId}><td>{showTime(m.givenAt)}</td>
   <td>{cell(m.name)}{old?" · "+pick(lang,"corrected","corrigé"):""}{m.correctsId?" · "+pick(lang,"correction","correction")+(m.correctionReason?": "+m.correctionReason:""):""}</td>
   <td>{cell(m.dose+" · "+routeWord(lang,m.route))}</td><td>{staffName(staff,m.givenBy,lang)}</td></tr>;})}</tbody></table>;
}

/** One reading of the anaesthesia record, with the label of its configured field. */
export type Reading={label:string;value:string;observedAt:string};
type Series={key:"pulse"|"sys"|"spo2";points:{t:number;v:number}[]};
/** Pulse, systolic pressure and oxygen from the readings, by the field label (a pressure is written 120/80). */
export function seriesOf(readings:Reading[]):Series[]{
 const pick3=(re:RegExp,parse:(v:string)=>number|null)=>readings.filter(r=>re.test(r.label)).map(r=>({t:Date.parse(r.observedAt),v:parse(r.value)})).filter((p):p is {t:number;v:number}=>Number.isFinite(p.t)&&p.v!=null&&Number.isFinite(p.v)).sort((a,b)=>a.t-b.t);
 const num=(v:string)=>{const n=Number(v.replace(",","."));return Number.isFinite(n)?n:null;};
 return [{key:"pulse",points:pick3(/pulse|heart|pouls|fréquence card|\bhr\b/i,num)},{key:"sys",points:pick3(/pressure|tension|\bbp\b|\bta\b/i,v=>{const m=/^(\d{2,3})\s*\/\s*\d{2,3}$/.exec(v.trim());return m?Number(m[1]):null;})},
  {key:"spo2",points:pick3(/spo2|oxygen|saturation|oxyg/i,num)}];
}
/** "Chart over time": pulse solid, systolic pressure long dashes, oxygen dots (the drawn legend). No reading: says so. */
export function VitalsChart({readings,lang}:{readings:Reading[];lang:L}){
 const w=(s:string)=>w13(lang,s);
 const s=seriesOf(readings);const all=s.flatMap(x=>x.points);
 if(all.length<2)return <Empty>{w("Nothing recorded.")}</Empty>;
 const t0=Math.min(...all.map(p=>p.t)),t1=Math.max(...all.map(p=>p.t)),W=600,H=180,pad=24;
 const x=(t:number)=>pad+(t1===t0?0:(t-t0)/(t1-t0))*(W-2*pad),y=(v:number)=>H-pad-(Math.min(Math.max(v,0),220)/220)*(H-2*pad);
 const dash={pulse:undefined,sys:"10 6",spo2:"2 5"} as const;
 return <figure className="vitals-chart">
  <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={w("Pulse, blood pressure and oxygen over time")} width="100%">
   <line x1={pad} y1={H-pad} x2={W-pad} y2={H-pad} stroke="currentColor" strokeWidth="1"/>
   {s.filter(x2=>x2.points.length>0).map(x2=><polyline key={x2.key} fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray={dash[x2.key]} points={x2.points.map(p=>x(p.t)+","+y(p.v)).join(" ")}/>)}
  </svg>
  <figcaption className="fnote"><Activity aria-hidden="true"/> {w("Solid: pulse. Long dashes: systolic pressure. Dots: oxygen.")} {showTime(new Date(t0))} – {showTime(new Date(t1))}</figcaption>
 </figure>;
}
