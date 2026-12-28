"use client";
/**
 * The address of a released laboratory report (P04) or a verified radiology report (P05). It shows and prints the real report: the same content and the
 * same paper as the result a doctor opens (dashboards/doctor/drawn/ResultReport.tsx). Nothing that was not released or verified is shown as a report.
 */
import {useCallback,useEffect,useState} from "react";
import {AlertTriangle,FileText,Printer} from "lucide-react";
import {STRINGS,load,validRef,type Reason} from "../../lib/print-bound/bindings";
import {plainCode} from "../../lib/dashboards/plain-code";
import {rowFacts} from "../../lib/consultation/queue-row-words.mjs";
import {recordNumber} from "../../lib/registry/patient-search";
import {Btn,Card,Head,Page,PatientWho,Pill,cx,useLang} from "../dashboards/doctor/drawn/Kit";
import {Facts,ImagingReport,LabReport,paperHead,readImaging,readLab,resultPaper,type ImagingData,type LabData} from "../dashboards/doctor/drawn/ResultReport";
import {useStaffNames} from "../notes/use-staff-names";
import {PagePaper} from "../print/PagePaper";
import {printDocument} from "../print/PrintPreview";
import {usePatientIdentities} from "../shared-pickers/pickers";

const TEXT={
 en:{noReport:"This examination has no verified report yet. Only a verified report is printed.",notReleased:"The laboratory has not released a report for this request yet. Only a released report is printed.",held:"Not released yet",
  changed:"The report changed after it was opened. Read the new one, then print again.",print:"Print",report:"Report"},
 fr:{noReport:"Cet examen n’a pas encore de compte rendu vérifié. Seul un compte rendu vérifié est imprimé.",notReleased:"Le laboratoire n’a pas encore libéré de compte rendu pour cette demande. Seul un compte rendu libéré est imprimé.",held:"Pas encore libéré",
  changed:"Le compte rendu a changé après son ouverture. Lisez le nouveau, puis imprimez.",print:"Imprimer",report:"Compte rendu"},
} as const;
type Got={k:"ready";lab:LabData|null;img:ImagingData|null};
type State={k:"loading"}|Got|{k:"refused";reason:Reason|"noReport"|"notReleased"};

async function readReport(code:"P04"|"P05",reference:string|null):Promise<Got|Extract<State,{k:"refused"}>>{
 if(!validRef(reference))return {k:"refused",reason:"badRef"};
 const ref=reference.toLowerCase();
 if(code==="P05"){
  const img=await readImaging(ref);
  if(img==="none")return {k:"refused",reason:"noReport"};
  if(img)return {k:"ready",lab:null,img};
 }else{
  const lab=await readLab(ref,true); // the paper names its test, never its code
  if(lab)return lab.report?{k:"ready",lab,img:null}:{k:"refused",reason:"notReleased"};
 }
 // The report could not be read: the same reads, asked again for the reason, so the page says why.
 const why=await load(code,ref,async url=>{const r=await fetch(url,{credentials:"same-origin",cache:"no-store"});return {status:r.status,body:await r.json().catch(()=>({})) as unknown};});
 return {k:"refused",reason:"reason" in why?why.reason:"unavailable"};
}

export function ResultPaperPage({code,reference}:{code:"P04"|"P05";reference:string|null}){
 const lang=useLang(),t=TEXT[lang],names=useStaffNames();
 const [state,setState]=useState<State>({k:"loading"}),[changed,setChanged]=useState(false),[busy,setBusy]=useState(false);
 const read=useCallback(()=>readReport(code,reference).catch(():State=>({k:"refused",reason:"unavailable"})),[code,reference]);
 useEffect(()=>{let live=true;setState({k:"loading"});setChanged(false);void read().then(next=>{if(live)setState(next);});return()=>{live=false;};},[read]);
 const patientOf=(g:Got)=>String((g.img?g.img.request.patientId:g.lab?.order?.patientId)??"");
 const nameOf=(g:Got)=>g.img?String(g.img.request.procedureDisplay??""):[...new Set((g.lab?.values??[]).map(v=>String(v.testCode??"")).filter(Boolean))].map(c=>g.lab?.tests[c]??plainCode(c,lang)).join(", ");
 const ready=state.k==="ready"?state:null,patientId=ready?patientOf(ready):"";
 const people=usePatientIdentities(patientId?[patientId]:[]),who=people[patientId]??people[patientId.toLowerCase()];
 const head=paperHead(lang,ready?.lab??null,ready?.img??null,names);
 const title=ready?head.title:t.report;
 const body=(g:Got,paper:boolean)=><>{!!g.lab?.unreleased.length&&<p data-not-released=""><Pill tone="warn" icon={AlertTriangle}>{t.held}</Pill></p>}
  {g.lab&&<LabReport lang={lang} data={g.lab} names={names} paper={paper}/>}{g.img&&<ImagingReport lang={lang} data={g.img} names={names}/>}</>;
 const paper=(g:Got)=>resultPaper({lang,...paperHead(lang,g.lab,g.img,names),who,patientId:patientOf(g),children:<><p><b>{nameOf(g)}</b></p>{body(g,true)}</>,
  record:{kind:g.img?"IMAGING_REPORT":"LAB_RESULT",ref:String(reference).toLowerCase(),version:Number(g.img?.study.versionNo??g.lab?.report?.reportVersion??1)||1,name:nameOf(g)}});
 // No paper without its patient's name or with a reference in place of a signer, only because a list was still on its way.
 const waiting=busy||!ready||!!patientId&&(!who||who.loading===true)||names.state==="loading";
 // A page left open can be out of date: the report is read again and only what is still current is printed.
 async function print(){
  if(!ready||waiting)return;
  setBusy(true);const next=await read();setBusy(false);
  const same=next.k==="ready"&&JSON.stringify(next)===JSON.stringify(ready);
  setState(next);setChanged(!same);
  if(same&&next.k==="ready")printDocument(paper(next),lang);
 }
 const refused=state.k==="refused"?(state.reason==="noReport"||state.reason==="notReleased"?t[state.reason]:STRINGS[lang][state.reason]):null;
 return <Page data-result-paper={code}>
  <PagePaper make={()=>ready&&!waiting?paper(ready):null} lang={lang}/>
  <Head id="result-paper" icon={FileText} title={title} line={ready?head.number??undefined:undefined} actions={ready?<Btn icon={Printer} primary busy={waiting} onClick={()=>void print()}>{t.print}</Btn>:undefined}/>
  {state.k==="loading"&&<p role="status">{STRINGS[lang].loading}…</p>}
  {refused&&<p role="alert">{refused}</p>}
  {changed&&ready&&<p role="alert">{t.changed}</p>}
  {ready&&<Card icon={FileText} title={nameOf(ready)||t.report} id="result-paper-report"><div className={cx.box} data-sheet="">
   <PatientWho who={who} lang={lang} line={[who&&!who.loading?rowFacts({administrativeSex:who.sex??null,ageYears:who.age,ageMonths:who.ageMonths,ageEstimated:who.ageEstimated},lang):"",patientId?recordNumber(patientId):""].filter(Boolean).join(" · ")}/>
   <Facts rows={head.facts}/>{body(ready,false)}
  </div></Card>}
 </Page>;
}
