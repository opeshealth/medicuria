"use client";
/**
 * One result as the doctor reads it: the laboratory result (2-doctor.html detail(), with the fields of the laboratory paper of 6-laboratory.html) and the
 * imaging report (8-imaging.html). Used by the result drawer of the inbox and by the Preview of the patient record, so both show the same thing, and by
 * the paper with the hospital's letterhead that either prints.
 *
 * Nothing is judged here: values, units, intervals, flags and states are those of the laboratory and imaging services. A value is never left out without
 * a sentence that says so, and a value the laboratory replaced stays on the page, marked.
 */
import {useEffect,useRef,useState,type ReactNode,type Ref} from "react";
import {AlertTriangle,ArrowDown,ArrowLeft,ArrowUp,Printer} from "lucide-react";
import {bff} from "../../../../lib/clinical-bff";
import {imaging} from "../../../../lib/imaging/client";
import {stateLabel} from "../../../../lib/clinical/server-message";
import {plainCode} from "../../../../lib/dashboards/plain-code";
import {criticalGap} from "../../../../lib/lab/critical-check.mjs";
import {populationText} from "../../../../lib/lab/test-list";
import {outsideDoctorTold,unreleasedIds} from "../../../../lib/lab/unreleased-values";
import {measurementLabel,measurementUnit} from "../../../../lib/imaging/echo-measurements";
import {recordNumber} from "../../../../lib/registry/patient-search";
import {rowFacts} from "../../../../lib/consultation/queue-row-words.mjs";
import {showDate,showTime} from "../../../../lib/facility-profile";
import {staffName,useStaffNames,type StaffList} from "../../../notes/use-staff-names";
import {PrintFooter,PrintLetterhead,PrintPatient,PrintTitle,PrintWatermark,usePrintLetterhead} from "../../../print/Letterhead";
import {printElement} from "../../../consultation/print-document";
import {emptyLineWord,notReported,type EmptyLine} from "../../../lab/lab-workflow";
import type {PatientIdentity} from "../../../shared-pickers/pickers";
import {fill,text} from "../desk";
import {Acts,Btn,Drawer,Ic,PatientWho,Pill,cx,type Lang,type Tone} from "./Kit";

const TEXT={
 en:{test:"Test",result:"Result",range:"Normal range",unit:"Unit",flag:"Flag",report:"Report",detail:"Detail",findings:"Findings",conclusion:"Conclusion",compared:"Compared with",earlier:"Earlier: ",noEarlier:"No earlier result",
  unverified:"{n} value(s) are not verified yet and are not shown.",none:"No verified value is recorded.",notEvaluated:"No range set",normal:"Normal",high:"High",low:"Low",outside:"Out of range",notDone:"Not done",early:"not yet validated",
  correcting:"The laboratory is correcting this value; the new one waits for validation",corrected:"Corrected by the laboratory: ",before:", value reported before: ",correctedPill:"Corrected",
  outsideLab:"Outside laboratory: ",reportNo:"report ",askedBy:"Requested by",unitAsking:"Service",priority:"Priority",why:"Clinical question",specimen:"Sample",sampleNo:"Sample number",asked:"Requested",collected:"Collected",received:"Received",released:"Released",version:"Report version",
  enteredBy:"Entered by ",validatedBy:"Validated by ",releasedBy:"Released by ",samePerson:"The same person entered and validated: ",signed:"Read and confirmed by ",comment:"Comment from the laboratory: ",replaces:"Corrected report. It replaces version {n}",
  told:"Critical value told to ",readBack:", read back",notTold:"Critical value: no doctor has confirmed it yet",orderUnread:"The details of the request (who asked, sample, times) could not be read. The values below are complete.",
  labTitle:"Laboratory result report",imgTitle:"Radiology report",usTitle:"Ultrasound report",otherTitle:"Result",dob:"Date of birth",patient:"Patient",mrn:"Hospital number",sexAge:"Sex, age",
  exam:"Examination",examNo:"Examination number",performed:"Performed",images:"Images",contrast:"Contrast",noContrast:"No contrast given",dose:"Dose",verified:"Verified",writtenBy:"Written by ",verifiedBy:"verified by ",versionWord:"version ",
  addendum:"Addendum",amendment:"Amended report",newer:"The imaging department has verified a newer version of this report. Open the full result to read it.",older:"Earlier version, replaced",measure:"Measurement",value:"Value",imgCritical:"Critical finding",
  back:"Back to the result",print:"Print",reading:"Reading the result…",failed:"The result could not be read here. Open the full result.",noReport:"No verified report yet.",notReleased:"Not released yet",heldValues:"Not released yet: {v}. The released report, version {n}, does not contain this.",someHeld:"with values not released yet",preview:"Preview"},
 fr:{test:"Examen",result:"Résultat",range:"Valeurs normales",unit:"Unité",flag:"Alerte",report:"Compte rendu",detail:"Détail",findings:"Description",conclusion:"Conclusion",compared:"Comparé à",earlier:"Avant : ",noEarlier:"Aucun résultat antérieur",
  unverified:"{n} valeur(s) ne sont pas encore validées et ne sont pas affichées.",none:"Aucune valeur validée n’est enregistrée.",notEvaluated:"Aucune norme définie",normal:"Normal",high:"Élevé",low:"Bas",outside:"Hors norme",notDone:"Non réalisé",early:"pas encore validé",
  correcting:"Le laboratoire corrige cette valeur ; la nouvelle attend la validation",corrected:"Corrigé par le laboratoire : ",before:", valeur rendue avant : ",correctedPill:"Corrigé",
  outsideLab:"Laboratoire extérieur : ",reportNo:"compte rendu ",askedBy:"Demandé par",unitAsking:"Service",priority:"Priorité",why:"Question clinique",specimen:"Échantillon",sampleNo:"Numéro d’échantillon",asked:"Demandé",collected:"Prélevé",received:"Reçu",released:"Libéré",version:"Version du compte rendu",
  enteredBy:"Saisi par ",validatedBy:"Validé par ",releasedBy:"Libéré par ",samePerson:"La même personne a saisi et validé : ",signed:"Lu et confirmé par ",comment:"Commentaire du laboratoire : ",replaces:"Compte rendu corrigé. Il remplace la version {n}",
  told:"Valeur critique signalée à ",readBack:", relue",notTold:"Valeur critique : aucun médecin ne l’a encore confirmée",orderUnread:"Les détails de la demande (demandeur, échantillon, heures) n’ont pas pu être lus. Les valeurs ci-dessous sont complètes.",
  labTitle:"Compte rendu d’analyses",imgTitle:"Compte rendu de radiologie",usTitle:"Compte rendu d’échographie",otherTitle:"Résultat",dob:"Date de naissance",patient:"Patient",mrn:"Numéro d’hôpital",sexAge:"Sexe, âge",
  exam:"Examen",examNo:"Numéro d’examen",performed:"Réalisé",images:"Images",contrast:"Produit de contraste",noContrast:"Aucun produit de contraste",dose:"Dose",verified:"Vérifié",writtenBy:"Rédigé par ",verifiedBy:"vérifié par ",versionWord:"version ",
  addendum:"Complément",amendment:"Compte rendu rectifié",newer:"L’imagerie a vérifié une version plus récente de ce compte rendu. Ouvrez le résultat complet pour la lire.",older:"Version antérieure, remplacée",measure:"Mesure",value:"Valeur",imgCritical:"Résultat critique",
  back:"Retour au résultat",print:"Imprimer",reading:"Lecture du résultat…",failed:"Le résultat n’a pas pu être lu ici. Ouvrez le résultat complet.",noReport:"Aucun compte rendu vérifié pour l’instant.",notReleased:"Pas encore libéré",heldValues:"Pas encore libéré : {v}. Le compte rendu libéré, version {n}, ne le contient pas.",someHeld:"avec des valeurs pas encore libérées",preview:"Aperçu"},
} as const;
type Row=Record<string,unknown>;
type T=(typeof TEXT)[Lang];
export type Fact=[string,string];
export type LabData={values:Row[];unverified:number;/** The verified values a correction replaced, by result id. */corrected:Record<string,Row>;/** The values a correction that nobody validated yet will replace. */correcting:string[];
 /** Lines the released report has no value for. */notReported:EmptyLine[];/** Reviewed answers of outside laboratories on this order. */outside:Row[];/** The laboratory's latest released report. */report:Row|null;/** Verified values that are not in that report, by result id: a correction or a late value still to be released. */unreleased:string[];
 /** The request and its samples; null when this person may not read it. */order:Row|null;/** What was done about its critical values; null when it could not be read. */critical:Row[]|null;/** Names of the tests, by code. */tests:Record<string,string>};
export type ImagingData={request:Row;/** The verified version to read. */study:Row;/** Verified versions this one replaced, newest first. */older:Row[];newer:boolean;alerts:Row[]};
const rowsOf=(b:unknown,k:string)=>Array.isArray((b as Row|null)?.[k])?(b as Record<string,Row[]>)[k]:[];
const show=(num:unknown,words:unknown)=>num!==null&&num!==undefined&&num!==""?String(num):text(words);

/** A critical value the laboratory has entered but not validated: the doctor was alerted about it, so it is shown, marked. */
const early=(v:Row)=>v.status==="ENTERED"&&String(v.interpretation??"").startsWith("CRITICAL_");
/** Null when the values or the reports could not be read: a part is never shown as the whole. The request, the calls and the names are extra. */
export async function readLab(orderId:string):Promise<LabData|null>{
 const [values,reports,order,critical]=await Promise.all([bff<Row>("lab","GET","orders/"+orderId+"/results"),bff<Row>("lab","GET","orders/"+orderId+"/reports"),bff<Row>("lab","GET","orders/"+orderId),bff<Row>("lab","GET","orders/"+orderId+"/critical")]);
 if(!values.ok||!reports.ok)return null;
 const all=rowsOf(values.data,"results"),last=[...rowsOf(reports.data,"reports")].sort((a,b)=>Number(b.reportVersion)-Number(a.reportVersion))[0];
 // One test alone is named by the title of the page; several are named above their own lines.
 const several=new Set(all.map(v=>v.testCode)).size>1,names=several?await bff<Row>("lab","GET","config/TEST"):null;
 return {values:all.filter(v=>v.status==="VERIFIED"||early(v)),unverified:all.filter(v=>v.status==="ENTERED"&&!early(v)).length,corrected:Object.fromEntries(all.filter(v=>v.status==="AMENDED").map(v=>[String(v.resultId),v])),
  correcting:all.filter(v=>v.status==="ENTERED"&&v.amendsResultId).map(v=>String(v.amendsResultId)),notReported:notReported(last),outside:rowsOf(values.data,"outsideResults"),report:last??null,unreleased:unreleasedIds(all,last),
  order:order.ok?order.data:null,critical:critical.ok?rowsOf(critical.data,"notifications"):null,
  tests:Object.fromEntries((names?.ok?rowsOf(names.data,"versions"):[]).filter(v=>v.status==="ACTIVE"&&text(v.display)).map(v=>[String(v.testCode),String(v.display)]))};
}
/** One verified report. With a version, exactly that one (the doctor signs for what is on the page); without, the latest. */
export async function readImaging(requestId:string,version?:string|null):Promise<ImagingData|"none"|null>{
 const r=await imaging<Row>("GET","requests/"+requestId);
 if(!r.ok)return null;
 const verified=rowsOf(r.data,"reports").filter(v=>v.status==="VERIFIED").sort((a,b)=>Number(b.versionNo)-Number(a.versionNo));
 const at=version===undefined?0:verified.findIndex(v=>String(v.versionId).toLowerCase()===version);
 if(version===undefined&&!verified.length)return "none";
 return at<0?null:{request:r.data,study:verified[at],older:verified.slice(at+1),newer:at>0,alerts:rowsOf(r.data,"criticalAlerts")};
}

/** Lines under column names. More than two columns do not fit a phone: there each line becomes a block with the column name beside each value (data-stack).
 * The roles keep it a table for a screen reader. `group` is a line over the whole width. */
export function Lines({head,rows}:{head:string[];rows:(ReactNode[]|{group:ReactNode})[]}){
 return <table className={cx.dl} role="table" data-stack={head.length>2?"":undefined}><thead role="rowgroup"><tr role="row">{head.map(h=><th key={h} scope="col" role="columnheader">{h}</th>)}</tr></thead>
  <tbody role="rowgroup">{rows.map((r,i)=><tr key={i} role="row">{Array.isArray(r)?r.map((c,j)=><td key={j} role="cell" data-label={head[j]}>{c}</td>):<td role="cell" colSpan={head.length} data-group=""><b>{r.group}</b></td>}</tr>)}</tbody></table>;
}

const WHY:Record<string,[string,string]>={WRONG_VALUE_TYPED:["wrong value typed","valeur mal saisie"],REPEATED_ANALYSIS:["repeated analysis","analyse répétée"],WRONG_PATIENT_SAMPLE:["wrong patient sample","échantillon du mauvais patient"],LATE_RESULT:["late result","résultat tardif"]};
const reason=(code:unknown,lang:Lang)=>{const w=WHY[String(code??"")];return w?w[lang==="fr"?1:0]:text(code)?plainCode(code,lang):"";};
const testOf=(r:Row,lang:Lang)=>text(r.analyteName)??stateLabel(r.analyteCode,lang);
const when=(v:unknown)=>text(v)?showTime(String(v)):"";
/** The registered name the service sent, otherwise the hospital's list of staff. */
const person=(name:unknown,id:unknown,names:StaffList,lang:Lang)=>text(name)??(text(id)?staffName(names,String(id),lang):"");
/** The value alone; a test that was not done, or was withdrawn, says so with its reason and never shows a bare code. */
const valueOf=(r:Row,t:T,lang:Lang)=>r.valueKind==="NOT_PERFORMED"?t.notDone+(reason(r.valueText,lang)?" ("+reason(r.valueText,lang)+")":""):show(r.valueNumeric,r.valueText)??stateLabel(r.valueKind,lang);
const tone=(i:string|null):Tone=>!i||i==="NOT_EVALUATED"?"grey":i.startsWith("CRITICAL")?"urg":i==="NORMAL"||i==="WITHIN_REFERENCE"?"ok":"warn";
/** Above or below its own interval. The service says in or out; which side is read from the same row's limits. */
const side=(r:Row,flag:string|null):"high"|"low"|null=>flag==="CRITICAL_HIGH"||flag==="HIGH"?"high":flag==="CRITICAL_LOW"||flag==="LOW"?"low":flag!=="OUTSIDE_REFERENCE"||r.valueNumeric==null?null
 :r.referenceUpper!=null&&Number(r.valueNumeric)>Number(r.referenceUpper)?"high":r.referenceLower!=null&&Number(r.valueNumeric)<Number(r.referenceLower)?"low":null;

/** Both limits count as inside, as the laboratory service compares them. */
const rangeWords=(r:Row)=>{const a=show(r.referenceLower,null),b=show(r.referenceUpper,null);return a&&b?a+" – "+b:b?"≤ "+b:a?"≥ "+a:"—";};
const flagWords=(r:Row,flag:string|null,t:T,lang:Lang)=>!flag||flag==="NOT_EVALUATED"?t.notEvaluated:flag==="WITHIN_REFERENCE"?t.normal:flag!=="OUTSIDE_REFERENCE"?plainCode(flag,lang):side(r,flag)==="high"?t.high:side(r,flag)==="low"?t.low:t.outside;
/** One stored value for a short line in a list: its name in words, the value, and its flag with the interval. */
export function valueLine(r:Row,lang:Lang):{test:string;value:string;note:string}{
 const t=TEXT[lang],flag=text(r.interpretation),not=r.valueKind==="NOT_PERFORMED";
 return {test:testOf(r,lang),value:valueOf(r,t,lang)+(!not&&text(r.unit)?" "+r.unit:""),note:not||!flag||flag==="NOT_EVALUATED"?"":flagWords(r,flag,t,lang)+(rangeWords(r)==="—"?"":" ("+rangeWords(r)+")")};
}

/** Who asked, the sample and the times: the block at the top of the laboratory paper. */
export function labFacts(d:LabData,lang:Lang,names:StaffList):Fact[]{
 const t=TEXT[lang],o=d.order;
 if(!o)return d.report?[[t.released,when(d.report.releasedAt)||"—"],[t.version,String(d.report.reportVersion??1)]]:[];
 const used=new Set([...d.values,...Object.values(d.corrected)].map(v=>v.specimenId)),mine=rowsOf(o,"specimens").filter(x=>used.has(x.specimenId));
 const of=(k:string,word:(v:unknown)=>string)=>[...new Set(mine.map(x=>word(x[k])).filter(Boolean))].join(", ")||"—";
 return [[t.askedBy,text(o.outsideDoctorName)??(person(null,o.orderingClinicianId,names,lang)||"—")],...(text(o.requestingUnit)?[[t.unitAsking,String(o.requestingUnit)] as Fact]:[]),[t.priority,plainCode(o.priority,lang)],...(text(o.indication)?[[t.why,String(o.indication)] as Fact]:[]),
  [t.specimen,of("specimenTypeCode",v=>text(v)?plainCode(v,lang):"")],[t.sampleNo,of("accessionNo",v=>text(v)??"")],[t.asked,when(o.requestedAt)||"—"],[t.collected,of("collectedAt",when)],[t.received,of("receivedAt",when)],
  [t.released,d.report?when(d.report.releasedAt)||"—":t.notReleased],...(d.report?[[t.version,String(d.report.reportVersion??1)] as Fact]:[])];
}
/** The values, then every remark that belongs to them, then who entered, validated and released them. `paper`: words only, without icons. */
export function LabReport({lang,data,names,paper}:{lang:Lang;data:LabData;names:StaffList;paper?:boolean}){
 const t=TEXT[lang],colon=lang==="fr"?" : ":": ";
 const range=(r:Row)=>{const who=populationText(r,lang,["referenceSex","referenceAgeFromDays","referenceAgeToDays"]),said=rangeWords(r);return who?<span>{said}<small>{who}</small></span>:said;};
 // Under a released report, each value that report does not contain is marked beside its flag and named above the table.
 const held=data.report?data.values.filter(r=>data.unreleased.includes(String(r.resultId))):[];
 const flagWord=(r:Row,flag:string|null)=>flagWords(r,flag,t,lang);
 const earlierOf=(r:Row)=>{const v=show(r.previousValueNumeric,r.previousValueText);return v?v+(text(r.previousUnit)?" "+r.previousUnit:"")+(text(r.previousObservedAt)?", "+showTime(String(r.previousObservedAt)):""):null;};
 const before=data.values.flatMap(r=>{const v=earlierOf(r);return v?[testOf(r,lang)+" "+v]:[];});
 // One earlier value stands in the drawn line under the table; several stand each under its own value, where they are compared.
 const inRow=before.length>1;
 const line=(r:Row):ReactNode[]=>{
  const flag=text(r.interpretation),way=side(r,flag),off=tone(flag)==="urg"||tone(flag)==="warn",words=flagWord(r,flag)+(early(r)?" · "+t.early:"")+(held.includes(r)?" · "+t.notReleased:"");
  const old=data.corrected[String(r.amendsResultId)],was=old?valueOf(old,t,lang):null,past=earlierOf(r);
  return [testOf(r,lang),<span key="v"><b data-off={off?"":undefined} className={off?cx.offRange:undefined}>{valueOf(r,t,lang)}</b>{was&&<small><s>{was}</s> {t.correctedPill.toLowerCase()}</small>}{inRow&&past&&<small>{t.earlier+past}</small>}</span>,
   range(r),text(r.unit)??"—",r.valueKind==="NOT_PERFORMED"?(held.includes(r)?t.notReleased:"—"):paper?<b key="f">{words}</b>:<Pill key="f" tone={tone(flag)} icon={tone(flag)==="urg"?AlertTriangle:way==="high"?ArrowUp:way==="low"?ArrowDown:undefined}>{words}</Pill>];};
 const codes=[...new Set(data.values.map(v=>String(v.testCode??"")))];
 const rows=codes.length>1?codes.flatMap(c=>[{group:data.tests[c]??plainCode(c,lang)},...data.values.filter(v=>String(v.testCode??"")===c).map(line)]):data.values.map(line);
 const warn=!paper&&<><Ic icon={AlertTriangle}/>{" "}</>;
 const list=(k:string,id:string)=>[...new Set(data.values.filter(r=>r.status==="VERIFIED"||k==="enteredByName").map(r=>person(r[k],r[id],names,lang)).filter(Boolean))].join(", ");
 const lastAt=(k:string)=>{const all=data.values.map(r=>text(r[k])).filter((x):x is string=>!!x).sort();return all.length?", "+showTime(all[all.length-1]):"";};
 const entered=list("enteredByName","enteredBy"),validated=list("verifiedByName","verifiedBy"),same=data.values.filter(r=>r.validatedBySamePerson===true),rep=data.report;
 const told=(data.critical??[]).filter(n=>data.values.some(v=>v.resultId===n.resultId));
 return <div data-result-report="lab">
  {!data.order&&<p className={cx.note} role="status">{t.orderUnread}</p>}
  {held.length>0&&<p className={cx.note} role="status" data-not-released="">{warn}<b>{fill(t.heldValues,{v:held.map(r=>testOf(r,lang)).join(", "),n:String(data.report?.reportVersion??1)})}</b></p>}
  {data.values.length?<Lines head={[t.test,t.result,t.range,t.unit,t.flag]} rows={rows}/>:data.outside.length?null:<p>{t.none}</p>}
  {/* The answer of an outside laboratory, in their words: no range of this hospital was compared with it. */}
  {data.outside.map(r=><p key={String(r.sendoutId)} className={cx.note} data-outside-result=""><b>{(text(r.testText)??"—")+": "}</b>{text(r.resultText)??"—"}<br/><small>{[t.outsideLab+(text(r.outsideLabName)??"—"),text(r.theirReportNo)?t.reportNo+r.theirReportNo:"",when(r.reviewedAt),text(r.comment)??""].filter(Boolean).join(" · ")}</small></p>)}
  {/* A corrected value names the value it replaced: the doctor may already have been told, or have acted on, the first one. */}
  {data.values.filter(r=>r.status==="VERIFIED"&&r.amendsResultId).map(r=>{const old=data.corrected[String(r.amendsResultId)],was=old?valueOf(old,t,lang):null,why=reason(r.amendmentReasonCode,lang);
   return <p key={"c"+String(r.resultId)} className={cx.note}>{warn}{t.corrected+testOf(r,lang)+(was?t.before+was+(old?.valueKind!=="NOT_PERFORMED"&&text(old?.unit)?" "+old?.unit:""):"")+(why?" ("+why+")":"")+(when(r.verifiedAt)?", "+when(r.verifiedAt):"")}</p>;})}
  {data.values.filter(r=>data.correcting.includes(String(r.resultId))).map(r=><p key={"p"+String(r.resultId)} className={cx.note}>{warn}{testOf(r,lang)+colon+t.correcting}</p>)}
  {/* Values no critical limit was compared with: no alert would have been raised for them. */}
  {data.values.map(r=>({r,g:criticalGap(r,lang)})).filter(x=>x.g).map(({r,g})=><p key={String(r.resultId)} className={cx.note}>{g!.warn&&warn}{testOf(r,lang)+colon+g!.words}</p>)}
  {data.notReported.length>0&&<p className={cx.note}>{[...new Set(data.notReported.map(l=>emptyLineWord(l,lang)))].map(w=>w+colon+data.notReported.filter(l=>emptyLineWord(l,lang)===w).map(l=>stateLabel(l.analyteCode,lang)).join(", ")).join(". ")}</p>}
  {data.unverified>0&&<p className={cx.note}>{fill(t.unverified,{n:data.unverified})}</p>}
  {rep&&text(rep.amendsReportId)&&<p className={cx.note}>{fill(t.replaces,{n:Number(rep.reportVersion??2)-1})+(reason(rep.amendmentReasonCode,lang)?" ("+reason(rep.amendmentReasonCode,lang)+")":"")}</p>}
  {(text(rep?.amendmentNote)||data.values.some(r=>text(r.acceptanceNote)))&&<p>{t.comment}<span data-as-written="" className={cx.asWritten}>{[text(rep?.amendmentNote),...data.values.map(r=>text(r.acceptanceNote)&&testOf(r,lang)+colon+r.acceptanceNote)].filter(Boolean).join("\n")}</span></p>}
  {told.map(n=><p key={"t"+String(n.notificationId)} className={cx.note}>{text(n.acknowledgedAt)?t.told+(outsideDoctorTold(n)??person(null,n.toldStaffId??n.acknowledgedBy,names,lang))+", "+when(n.acknowledgedAt)+(n.readBackConfirmed===true?t.readBack:""):t.notTold}</p>)}
  {!inRow&&data.values.length>0&&<p><small>{t.earlier+(before.length?before.join("; "):t.noEarlier)}</small></p>}
  <p data-signatures=""><small>{[entered&&t.enteredBy+entered,validated&&t.validatedBy+validated+lastAt("verifiedAt"),rep&&t.releasedBy+person(rep.releasedByName,rep.releasedBy,names,lang)+", "+when(rep.releasedAt)].filter(Boolean).join(" · ")}
   {same.length>0&&<><br/>{t.samePerson+same.map(r=>testOf(r,lang)).join(", ")}</>}
   {rep&&text(rep.acknowledgedAt)&&<><br/>{t.signed+person(rep.acknowledgedByName,rep.acknowledgedBy,names,lang)+", "+when(rep.acknowledgedAt)+(text(rep.acknowledgementNote)?" · "+rep.acknowledgementNote:"")}</>}</small></p>
 </div>;
}

const DOSE:[string,string,string][]=[["ctdiVolMgy","CTDIvol","mGy"],["dlpMgyCm","DLP","mGy·cm"],["dapGyCm2","DAP","Gy·cm²"]];
export function imagingFacts(d:ImagingData,lang:Lang,names:StaffList):Fact[]{
 const t=TEXT[lang],r=d.request,a=(r.acquisition??null) as Row|null;
 return [[t.askedBy,person(null,r.requesterId,names,lang)||"—"],[t.priority,plainCode(r.priority,lang)],[t.exam,text(r.procedureDisplay)??"—"],[t.examNo,text(r.accessionNumber)??"—"],[t.asked,when(r.createdAt)||"—"],[t.performed,when(a?.performedAt)||"—"],
  ...(a?.numberOfInstances!=null?[[t.images,String(a.numberOfInstances)] as Fact]:[]),[t.verified,when(d.study.verifiedAt)||"—"]];
}
/** The imaging report in the drawn order: question, how it was done, measurements, findings, conclusion, comparison, dose, who wrote and verified it. */
export function ImagingReport({lang,data,names}:{lang:Lang;data:ImagingData;names:StaffList}){
 const t=TEXT[lang],{request:r,study:v}=data,a=(r.acquisition??null) as Row|null,measures=rowsOf(r,"measurements");
 // Written text keeps its own lines: an addition below the first findings stays below them.
 const written=(x:unknown)=><span data-as-written="" className={cx.asWritten}>{text(x)??"—"}</span>;
 const contrast=a?.contrastGiven===true?[text(a.contrastAgent),text(a.contrastVolumeMl)&&a.contrastVolumeMl+" mL"].filter(Boolean).join(", ")||"—":a?.contrastGiven===false?t.noContrast:null;
 const dose=a?DOSE.flatMap(([k,name,unit])=>text(a[k])??(a[k]!=null?String(a[k]):null)?[name+" "+a[k]+" "+unit]:[]).join(", "):"";
 const by=(x:Row)=>[t.writtenBy+(person(null,x.authorId,names,lang)||"—"),t.verifiedBy+(person(null,x.verifiedBy,names,lang)||"—")+(when(x.verifiedAt)?", "+when(x.verifiedAt):""),t.versionWord+(x.versionNo??1)].join(" · ");
 const kind=(x:Row)=>x.kind==="ADDENDUM"?t.addendum:x.kind==="AMENDMENT"?t.amendment:null;
 return <div data-result-report="imaging">
  {data.newer&&<p className={cx.note} role="alert">{t.newer}</p>}
  {kind(v)&&<p><b>{kind(v)}</b>{reason(v.amendmentReasonCode,lang)?" ("+reason(v.amendmentReasonCode,lang)+")":""}</p>}
  {v.criticalFinding===true&&<p><Pill tone="urg" icon={AlertTriangle}>{t.imgCritical}</Pill></p>}
  <Lines head={[t.report,t.detail]} rows={[...(text(r.indication)?[[t.why,written(r.indication)]]:[]),[t.findings,written(v.findings)],[t.conclusion,<b key="c">{written(v.impression)}</b>],...(text(v.comparison)?[[t.compared,written(v.comparison)]]:[]),
   ...(contrast?[[t.contrast,contrast]]:[]),...(dose?[[t.dose,dose]]:[])]}/>
  {measures.length>0&&<><div className={cx.gap10}/><Lines head={[t.measure,t.value,t.unit]} rows={measures.map(x=>[measurementLabel(String(x.measurementCode),lang),<b key="v">{text(x.valueText)??"—"}</b>,measurementUnit(String(x.measurementCode),text(x.unitCode),lang)||"—"])}/></>}
  <p data-signatures=""><small>{by(v)}</small></p>
  {/* The versions this one replaced stay readable, marked: somebody may have acted on them. */}
  {data.older.map(x=><details key={String(x.versionId)}><summary>{t.older+" · "+t.versionWord+(x.versionNo??1)+(when(x.verifiedAt)?" · "+when(x.verifiedAt):"")}</summary>
   <Lines head={[t.report,t.detail]} rows={[[t.findings,written(x.findings)],[t.conclusion,written(x.impression)]]}/><p><small>{by(x)}</small></p></details>)}
 </div>;
}

/** The facts on the screen: name over value, four in a row, two on a phone. */
export function Facts({rows}:{rows:Fact[]}){return rows.length?<dl className={cx.resultFacts}>{rows.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>:null;}

/** The paper's own rules travel with it into the print frame, which carries no page style; only the text colour is used. */
const PAPER_CSS="[data-result-paper] table{width:100%;border-collapse:collapse;margin:12px 0 8px;font-size:12px}[data-result-paper] th,[data-result-paper] td{border-bottom:1px solid currentColor;padding:5px 6px;text-align:left;vertical-align:top;height:auto}"
 +"[data-result-paper] tr{break-inside:avoid}[data-result-paper] p{margin:6px 0;font-size:12px}[data-result-paper] small{font-size:11px;display:inline}[data-result-paper] td small{display:block}[data-result-paper] [data-as-written]{white-space:pre-line}[data-result-paper] [data-off]{text-decoration:underline}[data-result-paper] summary{font-size:12px}"
 +"[data-result-paper] p svg,[data-result-paper] td svg{width:12px;height:12px}[data-result-paper] [data-signatures]{margin-top:16px;break-inside:avoid}";
export type PaperWho={who:PatientIdentity|undefined;patientId:string};
/** The A4 paper: the hospital's letterhead, the patient and the request, the notes the screen shows, the result, the footer with its copy number and check code. */
export function ResultPaper({lang,title,number,date,who,patientId,facts,innerRef,children}:PaperWho&{lang:Lang;title:string;number?:string|null;date?:string|null;facts:Fact[];innerRef:Ref<HTMLDivElement>;children:ReactNode}){
 const t=TEXT[lang],head=usePrintLetterhead(lang),[at]=useState(()=>new Date().toISOString());
 const rows:Fact[]=[[t.patient,who?.name??"—"],[t.mrn,recordNumber(patientId)],[t.sexAge,who&&!who.loading?rowFacts({administrativeSex:who.sex??null,ageYears:who.age},lang)||"—":"—"],[t.dob,who?.dob?showDate(who.dob,lang,"UTC"):"—"],...facts];
 return <div className={cx.paperScroll}><div ref={innerRef} className={cx.sheet+" mc-lh-paper"} data-result-paper="" lang={lang}>
  <style>{PAPER_CSS}</style><PrintWatermark model={head}/><PrintLetterhead model={head} lang={lang}/><PrintTitle title={title} lang={lang} number={number} date={date} level="h3"/><PrintPatient rows={rows} lang={lang}/>
  {children}<PrintFooter model={head} lang={lang} printedAt={showTime(at,{zone:true})}/></div></div>;
}
/** The titles and the number of the paper of a result. */
export function paperHead(lang:Lang,lab:LabData|null,img:ImagingData|null,names:StaffList){
 const t=TEXT[lang];
 if(img)return {title:/^(US|ULTRASOUND|ECHO)/i.test(String(img.request.modalityCode??""))?t.usTitle:t.imgTitle,number:[text(img.request.accessionNumber),t.versionWord+(img.study.versionNo??1)].filter(Boolean).join(" · "),date:when(img.study.verifiedAt),facts:imagingFacts(img,lang,names)};
 if(!lab)return {title:t.otherTitle,number:null,date:null,facts:[] as Fact[]};
 const facts=labFacts(lab,lang,names),no=facts.find(([k])=>k===t.sampleNo)?.[1];
 return {title:t.labTitle,number:[no&&no!=="—"?no:"",lab.report?t.versionWord+(lab.report.reportVersion??1)+(lab.unreleased.length?" "+t.someHeld:""):t.notReleased].filter(Boolean).join(" · "),date:lab.report?when(lab.report.releasedAt):null,facts};
}
/** The two buttons above the paper. */
export function PaperActs({lang,paper,title,onBack}:{lang:Lang;paper:{current:HTMLElement|null};title:string;onBack:()=>void}){
 const t=TEXT[lang];
 return <Acts><Btn primary icon={Printer} onClick={()=>{if(paper.current)printElement(paper.current,title,lang);}}>{t.print}</Btn><Btn icon={ArrowLeft} onClick={onBack}>{t.back}</Btn></Acts>;
}

/** Preview of one result in the patient record: the whole result, then its paper. Reading here acknowledges nothing. `open`: the link to the full page. */
export function ResultPreview({lang,kind,id,name,who,patientId,open,onClose}:PaperWho&{lang:Lang;kind:"lab"|"imaging";/** Laboratory order or imaging request. */id:string;name:string;open?:ReactNode;onClose:()=>void}){
 const t=TEXT[lang],names=useStaffNames(),sheet=useRef<HTMLDivElement>(null);
 const [data,setData]=useState<{lab:LabData|null;img:ImagingData|null}|null>(null),[phase,setPhase]=useState<"reading"|"ready"|"failed"|"none">("reading"),[onPaper,setOnPaper]=useState(false);
 useEffect(()=>{let live=true;
  void (async()=>{
   const got=kind==="lab"?await readLab(id):await readImaging(id);
   if(!live)return;
   if(!got||got==="none"){setPhase(got==="none"?"none":"failed");return;}
   setData(kind==="lab"?{lab:got as LabData,img:null}:{lab:null,img:got as ImagingData});setPhase("ready");
  })();
  return()=>{live=false;};},[kind,id]);
 const head=paperHead(lang,data?.lab??null,data?.img??null,names),title=t.preview+" · "+name;
 const held=!!data?.lab?.unreleased.length&&<p><Pill tone="warn" icon={AlertTriangle}>{t.notReleased}</Pill></p>;
 const body=(paper:boolean)=><>{held}{data?.lab&&<LabReport lang={lang} data={data.lab} names={names} paper={paper}/>}{data?.img&&<ImagingReport lang={lang} data={data.img} names={names}/>}</>;
 if(onPaper)return <Drawer title={title} onClose={onClose} width={900} lang={lang}><PaperActs lang={lang} paper={sheet} title={title} onBack={()=>setOnPaper(false)}/>
  <ResultPaper lang={lang} {...head} who={who} patientId={patientId} innerRef={sheet}><p><b>{name}</b></p>{body(true)}</ResultPaper></Drawer>;
 return <Drawer title={title} onClose={onClose} width={860} lang={lang}>
  <PatientWho who={who} lang={lang} line={[who&&!who.loading?rowFacts({administrativeSex:who.sex??null,ageYears:who.age},lang):"",recordNumber(patientId)].filter(Boolean).join(" · ")}/>
  <p><b>{name}</b></p>
  {phase==="reading"&&<p role="status">{t.reading}</p>}{phase==="failed"&&<p role="alert">{t.failed}</p>}{phase==="none"&&<p>{t.noReport}</p>}
  {data&&<Facts rows={head.facts}/>}{body(false)}
  <Acts>{phase==="ready"&&<Btn icon={Printer} onClick={()=>setOnPaper(true)}>{t.print}</Btn>}{open}</Acts>
 </Drawer>;
}
