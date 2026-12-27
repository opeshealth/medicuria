"use client";
/**
 * The printable report of "My reports" (2-doctor.html, last layer: the paper sheet with fourteen sections, 17 December 2026). The report types
 * keep the sections the drawing gives them and are numbered again from 1. Patients are written by record number, sex and age only. Every
 * section says so when its list could not be read or is not the whole list; nothing is guessed. The "By when" words and the review target are
 * hospital settings (V1177). Also here: the two other printouts, today's patient list and the handover sheet.
 */
import {Fragment,type ReactNode,type Ref} from "react";
import {ClipboardList,FileText,ListChecks} from "lucide-react";
import {PrintFooter,PrintLetterhead,PrintWatermark,usePrintLetterhead} from "../../../print/Letterhead";
import {usePatientIdentities} from "../../../shared-pickers/pickers";
import {recordNumber} from "../../../../lib/registry/patient-search";
import {rowFacts,waitPhrase} from "../../../../lib/consultation/queue-row-words.mjs";
import {queueAcuity} from "../../../../lib/dashboards/doctor.mjs";
import {stateLabel} from "../../../../lib/clinical/server-message";
import {showDate,showTime} from "../../../../lib/facility-profile";
import {useModuleOn} from "../../../../lib/app-shell/viewer-access";
import {useStaffDirectory} from "../../../../lib/hr/staff-directory";
import {INCIDENT_CATEGORIES,INCIDENT_SEVERITIES,incidentNo} from "../../../../lib/nursing/incidents";
import {documentNo,useDocumentTitles} from "../../../../lib/clinical-documents/own-documents";
import qr from "../../../encounters/qr-placeholder.module.css";
import {cx,fill,type Lang} from "./Kit";
import type {ByWhen,Listed,Order,ReportData} from "./report-data";

/** The drawing's report types (TYPES), in its order, with the sections each one keeps. */
export type SectionKey="about"|"summary"|"matters"|"figures"|"register"|"waiting"|"wards"|"results"|"rx"|"lab"|"img"|"blood"|"referrals"|"follow"|"safety"|"documents"|"limits"|"sign";
const ALL:readonly SectionKey[]=["about","summary","matters","figures","register","waiting","wards","results","rx","lab","img","blood","referrals","follow","safety","documents","limits","sign"];
export const REPORT_TYPES=[["all","Consolidated report (everything)","Rapport consolidé (tout)",ALL],["gen","General report","Rapport général",["about","summary","matters","figures","limits","sign"]],
 ["cons","Consultations","Consultations",["about","register","waiting","limits","sign"]],["rx","Prescriptions","Prescriptions",["about","rx","limits","sign"]],
 ["lab","Laboratory orders and results","Examens de laboratoire et résultats",["about","results","lab","limits","sign"]],["img","Imaging","Imagerie",["about","img","limits","sign"]],
 ["blood","Blood requests","Demandes de sang",["about","blood","limits","sign"]],["ward","Inpatients","Patients hospitalisés",["about","wards","limits","sign"]],
 ["ref","Referrals and follow-ups","Orientations et suivis",["about","referrals","follow","limits","sign"]],["safe","Safety and matters needing action","Sécurité et points à traiter",["about","matters","safety","limits","sign"]],
 ["doc","Documents","Documents",["about","documents","limits","sign"]]] as const satisfies readonly (readonly [string,string,string,readonly SectionKey[]])[];
export type ReportType=typeof REPORT_TYPES[number][0];

const TEXT={
 en:{sheetTitle:"Clinical activity report",consolidated:"Consolidated clinical report",generalTitle:"General report",about:"About this report",summary:"Summary",matters:"Matters needing action",figures:"Activity figures and what they mean",register:"Consultation register",
  waiting:"Patients waiting to be seen",wards:"Patients on the wards",results:"Results awaiting review",rx:"Prescriptions",lab:"Laboratory orders",img:"Imaging orders",blood:"Blood requests",referrals:"Referrals",follow:"Follow-ups due today",
  safety:"Patient safety and handover",documents:"Documents",limits:"Limits of this report",sign:"Certification",
  item:"Item",detail:"Detail",preparedBy:"Prepared by",preparedFor:"Prepared for",preparedForValue:"Medical Director; available to health inspectors",period:"Period covered",until:"up to the time of printing",
  sourceWord:"Source",sourceValue:"Patient queue, consultations, orders, results, ward list, referrals, follow-ups, incidents and documents",confidential:"Confidentiality",confidentialValue:"Patients are identified by record number, sex and age only",
  sumQueue:"Patients waiting: {waiting}, of them urgent: {urgent}. Your consultations still open: {open}. The longest current wait is {longest}.",sumPeriod:"In the period, patients seen: {seen}, notes signed: {signed}.",
  sumWards:"Patients under your care on the wards: {stays}. Results to review: {results}, of them critical: {critical}. Orders and prescriptions made in the period: {orders}.",sumMatters:"Matters needing action, listed below: {n}.",
  matter:"Matter",position:"Position now",responsible:"Responsible",byWhen:"By when",AT_ONCE:"At once",TODAY:"Today",END_OF_SHIFT:"Before end of shift",HOSPITAL_POLICY:"Per hospital policy",
  mCritical:"Critical result: {what}, patient {who}",notReviewed:"No review recorded yet",mTask:"Overdue task: {what}, patient {who}",mTaskWard:"Overdue task: {what}",lateBy:"Late by {t}",mDocument:"Unsigned document: {what} {no}",
  mConsult:"Consultation not finished, patient {who}",startedAt:"Started {t}",mIncident:"Incident {no}: {what}, patient {who}",harm:"Harm: {h}, under review",lead:"Department lead",nothing:"Nothing outstanding.",
  measure:"Measure",number:"Number",counted:"How it is counted",patient:"Patient",reason:"Reason for visit",acuity:"Acuity",wait:"Waiting",urgent:"Urgent",routine:"Routine",notGiven:"Not given",noneWaiting:"No patient waiting.",
  bed:"bed {b}",stayLine:"{who}{place}, day {d}.",diagnosis:"Diagnosis: {d}.",noDiagnosis:"No diagnosis is recorded.",unreadDiagnosis:"The diagnosis could not be read.",unreadPlace:"place could not be read",noWard:"No inpatient.",
  test:"Test or study",received:"Received",flag:"Flag",critical:"Critical",normal:"—",noResult:"No result waiting.",raised:"{n} requests were raised.",order:"Order",orderedAt:"Ordered at",
  noRx:"No medicine prescribed.",noLab:"No laboratory test ordered.",noImg:"No imaging ordered.",noBlood:"No blood requested.",units:"{n} units",
  refLine:"{who} was referred on {d}: {why} ({state}).",noRef:"No referral.",purpose:"Purpose",due:"Due",noFollow:"None due.",
  incidentLine:"Incident {no}: {what}, patient {who}, {d}. Harm: {h}. Review: {state}.",noPatient:"none named",noIncident:"No incident reported.",handLine:"Handover {no} of {d} from {from}: {n} patients, {state}.",noHandover:"No handover in the period.",
  document:"Document",date:"Date",state:"State",noDocument:"No document.",untitled:"Untitled note",consultation:"Consultation",noRegister:"No signed consultation is dated in this period.",
  limitsText:"This report shows the position at the time of printing: the queue, the wards, the results to review, the tasks and the follow-ups are those of now, also when an earlier day is chosen. It does not include financial figures or the work of other doctors. A blank section means nothing was recorded, not that nothing happened.",
  limitsUnread:"Could not be read, and so not stated: {list}.",limitsPart:"Longer than one report can list, so only a part is shown: {list}.",unread:"This list could not be read. This does not mean it is empty.",part:"Only a part of this list is shown; the figures above count all of it.",
  certify:"I confirm that this report reflects the records under my care on the date above.",doctor:"Physician · date and time",director:"Medical Director",directorLine:"Name, date and stamp",comments:"Director’s comments:",checkCode:"Check code",
  male:"male",female:"female",notRecorded:"sex not recorded",years:"{n} years",today:"Today’s patient list",handover:"Clinical handover sheet",bedCol:"Bed",tasks:"Your tasks",diagnosisCol:"Diagnosis",reportNo:"Report number"},
 fr:{sheetTitle:"Rapport d’activité clinique",consolidated:"Rapport clinique consolidé",generalTitle:"Rapport général",about:"À propos de ce rapport",summary:"Résumé",matters:"Points à traiter",figures:"Chiffres d’activité et leur signification",register:"Registre des consultations",
  waiting:"Patients en attente",wards:"Patients hospitalisés",results:"Résultats à examiner",rx:"Prescriptions",lab:"Examens de laboratoire demandés",img:"Examens d’imagerie demandés",blood:"Demandes de sang",referrals:"Orientations",follow:"Suivis prévus aujourd’hui",
  safety:"Sécurité des patients et transmissions",documents:"Documents",limits:"Limites de ce rapport",sign:"Certification",
  item:"Élément",detail:"Détail",preparedBy:"Établi par",preparedFor:"Destinataire",preparedForValue:"Directeur médical ; à la disposition des inspecteurs de la santé",period:"Période couverte",until:"jusqu’à l’heure d’impression",
  sourceWord:"Sources",sourceValue:"File d’attente, consultations, demandes, résultats, liste des hospitalisés, orientations, suivis, incidents et documents",confidential:"Confidentialité",confidentialValue:"Les patients sont désignés par numéro de dossier, sexe et âge seulement",
  sumQueue:"Patients en attente : {waiting}, dont urgents : {urgent}. Vos consultations encore ouvertes : {open}. L’attente la plus longue est de {longest}.",sumPeriod:"Sur la période, patients vus : {seen}, notes signées : {signed}.",
  sumWards:"Patients hospitalisés sous votre responsabilité : {stays}. Résultats à examiner : {results}, dont critiques : {critical}. Demandes et prescriptions faites sur la période : {orders}.",sumMatters:"Points à traiter, listés plus bas : {n}.",
  matter:"Point",position:"Situation actuelle",responsible:"Responsable",byWhen:"Échéance",AT_ONCE:"Immédiatement",TODAY:"Aujourd’hui",END_OF_SHIFT:"Avant la fin du poste",HOSPITAL_POLICY:"Selon la règle de l’hôpital",
  mCritical:"Résultat critique : {what}, patient {who}",notReviewed:"Aucun examen enregistré",mTask:"Tâche en retard : {what}, patient {who}",mTaskWard:"Tâche en retard : {what}",lateBy:"Retard de {t}",mDocument:"Document non signé : {what} {no}",
  mConsult:"Consultation non terminée, patient {who}",startedAt:"Commencée le {t}",mIncident:"Incident {no} : {what}, patient {who}",harm:"Dommage : {h}, en cours d’examen",lead:"Responsable du service",nothing:"Rien à traiter.",
  measure:"Mesure",number:"Nombre",counted:"Comment c’est compté",patient:"Patient",reason:"Motif de la visite",acuity:"Priorité",wait:"Attente",urgent:"Urgent",routine:"Normal",notGiven:"Non attribuée",noneWaiting:"Aucun patient en attente.",
  bed:"lit {b}",stayLine:"{who}{place}, jour {d}.",diagnosis:"Diagnostic : {d}.",noDiagnosis:"Aucun diagnostic n’est enregistré.",unreadDiagnosis:"Le diagnostic n’a pas pu être lu.",unreadPlace:"place non lue",noWard:"Aucun patient hospitalisé.",
  test:"Examen",received:"Reçu",flag:"Alerte",critical:"Critique",normal:"—",noResult:"Aucun résultat en attente.",raised:"{n} demandes ont été faites.",order:"Demande",orderedAt:"Demandé le",
  noRx:"Aucun médicament prescrit.",noLab:"Aucun examen de laboratoire demandé.",noImg:"Aucun examen d’imagerie demandé.",noBlood:"Aucune demande de sang.",units:"{n} unités",
  refLine:"{who} a été référé le {d} : {why} ({state}).",noRef:"Aucune orientation.",purpose:"Objet",due:"Prévu le",noFollow:"Aucun suivi prévu.",
  incidentLine:"Incident {no} : {what}, patient {who}, {d}. Dommage : {h}. Examen : {state}.",noPatient:"aucun désigné",noIncident:"Aucun incident déclaré.",handLine:"Transmission {no} du {d} par {from} : {n} patients, {state}.",noHandover:"Aucune transmission sur la période.",
  document:"Document",date:"Date",state:"État",noDocument:"Aucun document.",untitled:"Note sans titre",consultation:"Consultation",noRegister:"Aucune consultation signée n’est datée de cette période.",
  limitsText:"Ce rapport montre la situation au moment de l’impression : la file, les hospitalisés, les résultats à examiner, les tâches et les suivis sont ceux de maintenant, même si un jour passé est choisi. Il ne contient ni chiffres financiers ni travail d’autres médecins. Une section vide signifie que rien n’a été enregistré, non que rien ne s’est passé.",
  limitsUnread:"N’a pas pu être lu, donc non indiqué : {list}.",limitsPart:"Trop long pour un seul rapport, une partie seulement est affichée : {list}.",unread:"Cette liste n’a pas pu être lue. Cela ne signifie pas qu’elle est vide.",part:"Une partie seulement de cette liste est affichée ; les chiffres ci-dessus la comptent en entier.",
  certify:"Je confirme que ce rapport correspond aux dossiers sous ma responsabilité à la date ci-dessus.",doctor:"Médecin · date et heure",director:"Directeur médical",directorLine:"Nom, date et cachet",comments:"Commentaires du directeur :",checkCode:"Code de vérification",
  male:"homme",female:"femme",notRecorded:"sexe non renseigné",years:"{n} ans",today:"Liste des patients du jour",handover:"Fiche de relève",bedCol:"Lit",tasks:"Vos tâches",diagnosisCol:"Diagnostic",reportNo:"Numéro du rapport"},
} as const;
type W={[K in keyof typeof TEXT.en]:string};
const s=(v:unknown)=>typeof v==="string"?v.trim():"";

/** A patient on paper: record number, sex, age. Never a name. */
function usePaperPatient(ids:readonly string[],lang:Lang){
 const t:W=TEXT[lang],who=usePatientIdentities([...ids]);
 return (id:string|null|undefined)=>{if(!id)return "—";const p=who[id];
  const sex=p?.sex==="male"?t.male:p?.sex==="female"?t.female:p&&!p.loading?t.notRecorded:"";
  return recordNumber(id)+(sex||p?.age!=null?" ("+[sex,p?.age!=null?fill(t.years,{n:p.age}):""].filter(Boolean).join(", ")+")":"");};
}
function PaperTable({cols,rows,none}:{cols:readonly string[];rows:readonly (readonly ReactNode[])[];none:string}){
 if(!rows.length)return <p>{none}</p>;
 return <table className={cx.dl}><thead><tr>{cols.map(c=><th key={c} scope="col">{c}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{c}</td>)}</tr>)}</tbody></table>;
}

/** The paper's own rules travel with it into the print frame, which carries no page style; only the text colour is used. */
const PAPER_CSS="[data-paper] table{width:100%;border-collapse:collapse;margin:6px 0 10px}[data-paper] th,[data-paper] td{border-bottom:1px solid currentColor;padding:4px 8px;text-align:left;vertical-align:top}"
 +"[data-paper] tr{break-inside:avoid}[data-paper] h2,[data-paper] h3{text-align:center}[data-paper] h4{break-after:avoid}[data-comment-line]{height:26px;border-bottom:1px solid currentColor}"
 +"[data-paper] [data-signs]{display:grid;grid-template-columns:1fr 1fr;gap:28px;margin-top:34px}";
export type Figure={key:string;label:string;value:string|null;how:string};
export type SheetInput={data:ReportData;type:ReportType;figures:readonly Figure[];periodWords:string;check:string|null;number:string;checkQr:string|null};

export function ReportSheet({input,lang,innerRef}:{input:SheetInput;lang:Lang;innerRef?:Ref<HTMLDivElement>}){
 const {data:d,type,figures,periodWords,check,number,checkQr}=input;
 const t:W=TEXT[lang],head=usePrintLetterhead(lang),directory=useStaffDirectory();
 const booking=useModuleOn("M02"),kept:readonly SectionKey[]=REPORT_TYPES.find(x=>x[0]===type)![3].filter(k=>booking||k!=="follow"); // no follow-ups while appointments are switched off
 const typeName=REPORT_TYPES.find(x=>x[0]===type)![lang==="fr"?2:1];
 const me=directory.find(d.me);
 const drafts=d.drafts.rows;
 const titles=useDocumentTitles(kept.includes("documents")||kept.includes("register")||kept.includes("matters")?[...d.documents.rows,...drafts]:[]);
 const titleOf=(id:string)=>titles[id.toLowerCase()]?.title||t.untitled;
 const waiting=d.queue.rows.filter(e=>e.state==="WAITING"||e.state==="CALLED"),open=d.queue.rows.filter(e=>e.state==="IN_CONSULTATION"&&!!d.me&&e.startedBy===d.me);
 const ids=[...waiting,...open,...d.wards.rows,...d.results.rows,...d.rx.rows,...d.lab.rows,...d.img.rows,...d.documents.rows].map(x=>x.patientId.toLowerCase());
 const more=[...d.blood.rows.map(x=>x.patientRef),...d.referrals.rows.map(x=>s(x.patient_ref)),...d.follow.rows.map(x=>x.patientId??""),...d.incidents.rows.map(x=>x.patientId??""),...d.tasks.rows.map(x=>s(x.patientId))].filter(Boolean).map(x=>x.toLowerCase());
 const who=usePaperPatient([...ids,...more],lang);
 const minutes=(at:string|null)=>at?Math.max(0,Math.floor((d.now.getTime()-Date.parse(at))/60000)):null;
 const wait=(at:string|null)=>waitPhrase(minutes(at),lang)||"—";
 const acuity=(e:typeof waiting[number])=>queueAcuity({emergency:e.emergency,priorityCode:e.priorityCode||null,priorityLabelEn:e.priorityEn||null,priorityLabelFr:e.priorityFr||null});
 const acuityWord=(e:typeof waiting[number])=>(lang==="fr"?e.priorityFr:e.priorityEn)||(acuity(e)==="urgent"?t.urgent:acuity(e)==="routine"?t.routine:t.notGiven);
 const urgent=waiting.filter(e=>acuity(e)==="urgent"),longest=waiting.map(e=>e.queuedAt).filter((x):x is string=>!!x).sort()[0]??null;
 const critical=d.results.rows.filter(r=>r.critical);
 const rules=d.totals.data?.rules,by=(k:ByWhen|undefined)=>k?t[k]:"—";
 const category=(c:string)=>(INCIDENT_CATEGORIES.find(x=>x.code===c)?.[lang]??c).toLocaleLowerCase(lang),harm=(c:string)=>(INCIDENT_SEVERITIES.find(x=>x.code===c)?.[lang]??c).toLocaleLowerCase(lang);
 const mine=me?.displayName??"—";
 const review=d.incidents.rows.filter(i=>i.status!=="CLOSED"),late=d.tasks.rows.filter(x=>x.overdue===true);
 const matters:(readonly [string,string,string,string])[]=[
  ...critical.map(r=>[fill(t.mCritical,{what:r.procedure??r.modality??t.test,who:who(r.patientId)}),t.notReviewed,mine,by(rules?.criticalResultBy)] as const),
  ...late.map(x=>{const what=(s(x.description)||s(x.categoryDisplay)),p=s(x.patientId).toLowerCase();return [p?fill(t.mTask,{what,who:who(p)}):fill(t.mTaskWard,{what}),
   fill(t.lateBy,{t:typeof x.overdueSeconds==="number"?waitPhrase(Math.max(1,Math.floor(x.overdueSeconds/60)),lang):"—"}),mine,by(rules?.overdueTaskBy)] as const;}),
  ...drafts.map(x=>[fill(t.mDocument,{what:titleOf(x.noteId),no:documentNo(x.documentNumber)}),stateLabel(x.status??"DRAFT",lang),mine,by(rules?.unsignedDocumentBy)] as const),
  ...open.map(e=>[fill(t.mConsult,{who:who(e.patientId)}),e.startedAt?fill(t.startedAt,{t:showTime(e.startedAt,{zone:true})}):"—",mine,by(rules?.openConsultationBy)] as const),
  ...review.map(i=>[fill(t.mIncident,{no:incidentNo(i),what:category(i.category),who:i.patientId?who(i.patientId.toLowerCase()):t.noPatient}),fill(t.harm,{h:harm(i.severity)}),t.lead,by(rules?.incidentBy)] as const)];
 const n=(ready:boolean,v:number)=>ready?String(v):"—",tot=d.totals.data?.totals;
 const orders=d.rx.rows.length+d.lab.rows.length+d.img.rows.length+d.blood.rows.length,ordersRead=d.rx.ready||d.lab.ready||d.img.ready||d.blood.ready;
 const SOURCES:[SectionKey,Listed<unknown>][]=[["waiting",d.queue],["wards",d.wards],["results",d.results],["rx",d.rx],["lab",d.lab],["img",d.img],["blood",d.blood],["referrals",d.referrals],["follow",d.follow],["documents",d.documents],["register",d.documents]];
 const matterReads:[string,Listed<unknown>][]=[[t.waiting,d.queue],[t.results,d.results],[t.tasks,d.tasks],[t.documents,d.drafts],[t.safety,d.incidents]];
 const listed=SOURCES.filter(([k])=>kept.includes(k));
 const unread=[...new Set([...listed.filter(([,l])=>!l.ready).map(([k])=>t[k]),...(kept.includes("matters")||kept.includes("safety")?matterReads.filter(([,l])=>!l.ready).map(x=>x[0]):[]),...(kept.includes("figures")?figures.filter(f=>f.value===null).map(f=>f.label):[])])];
 const partial=[...new Set([...listed.filter(([,l])=>l.ready&&!l.complete).map(([k])=>t[k]),...(kept.includes("matters")?matterReads.filter(([,l])=>l.ready&&!l.complete).map(x=>x[0]):[])])];
 /** A list that was not read says so, never "none"; a list cut short says so after its rows. */
 const of=(l:Listed<unknown>,body:ReactNode)=>!l.ready?<p>{t.unread}</p>:<>{body}{!l.complete&&<p>{t.part}</p>}</>;
 const orderSection=(l:Listed<Order>,none:string)=>of(l,<><p>{fill(t.raised,{n:l.rows.length})}</p><PaperTable cols={[t.patient,t.order,t.orderedAt,t.position]} none={none} rows={l.rows.map(o=>[who(o.patientId),o.what||"—",showTime(o.at,{zone:true}),stateLabel(o.status,lang)])}/></>);
 const dx=(encounter:string)=>{const v=d.diagnoses[encounter.toLowerCase()];return v===undefined?"…":v==="unread"?t.unreadDiagnosis:v.length?v.join("; "):t.noDiagnosis;};
 // One handover is one sending, whatever the number of patients in it.
 const sends=new Map<string,{no:string;at:string;from:string;n:number;state:string}>();
 for(const h of d.handovers.rows){const key=s(h.sendId)||s(h.handoverId),x=sends.get(key);if(x)x.n++;else sends.set(key,{no:typeof h.number==="number"?"HO-"+h.number:"",at:s(h.submittedAt),from:directory.find(s(h.submittedBy)||s(h.senderId))?.displayName??"—",n:1,state:stateLabel(s(h.status),lang)});}
 const sections:Record<SectionKey,()=>ReactNode>={
  about:()=><PaperTable cols={[t.item,t.detail]} none="" rows={[[t.preparedBy,[mine,me?.role].filter(Boolean).join(", ")],[t.preparedFor,t.preparedForValue],[t.period,periodWords+", "+t.until],[t.sourceWord,t.sourceValue],[t.confidential,t.confidentialValue]]}/>,
  summary:()=><><p>{fill(t.sumPeriod,{seen:tot?.patientsSeen??"—",signed:tot?.consultationsSigned??"—"})}</p><p>{fill(t.sumQueue,{waiting:n(d.queue.ready,waiting.length),urgent:n(d.queue.ready,urgent.length),open:n(d.queue.ready,open.length),longest:d.queue.ready&&longest?wait(longest):"—"})}</p>
   <p>{fill(t.sumWards,{stays:n(d.wards.ready,d.wards.rows.length),results:n(d.results.ready,d.results.rows.length),critical:n(d.results.ready,critical.length),orders:n(ordersRead,orders)})}</p><p><b>{fill(t.sumMatters,{n:matterReads.every(([,l])=>l.ready)?matters.length:matters.length?matters.length+"+":"—"})}</b></p></>,
  // "Nothing outstanding" is written only when every list behind it was read in full; otherwise the lists that are missing are named.
  matters:()=>{const lost=matterReads.filter(([,l])=>!l.ready).map(x=>x[0]),cut=matterReads.filter(([,l])=>l.ready&&!l.complete).map(x=>x[0]);
   return <>{(matters.length>0||!(lost.length+cut.length))&&<PaperTable cols={[t.matter,t.position,t.responsible,t.byWhen]} none={t.nothing} rows={matters}/>}
    {lost.length>0&&<p>{fill(t.limitsUnread,{list:lost.join(", ")})}</p>}{cut.length>0&&<p>{fill(t.limitsPart,{list:cut.join(", ")})}</p>}</>;},
  figures:()=><PaperTable cols={[t.measure,t.number,t.counted]} none="" rows={figures.map(f=>[f.label,f.value??"—",f.how])}/>,
  register:()=>of(d.documents,<PaperTable cols={[t.date,t.patient,t.consultation,t.diagnosisCol]} none={t.noRegister} rows={d.signedVisits.map(x=>[showDate(x.signedAt??x.writtenAt,lang),who(x.patientId.toLowerCase()),titleOf(x.noteId),dx(x.encounterId)])}/>),
  waiting:()=>of(d.queue,<PaperTable cols={[t.patient,t.reason,t.acuity,t.wait]} none={t.noneWaiting} rows={waiting.map(e=>[who(e.patientId),e.reason||"—",acuityWord(e),wait(e.queuedAt)])}/>),
  wards:()=>of(d.wards,d.wards.rows.length?d.wards.rows.map(w=>{const place=w.place==="unread"?", "+t.unreadPlace:w.place?", "+[w.place.ward,w.place.bed?fill(t.bed,{b:w.place.bed}):""].filter(Boolean).join(", "):"";
    const from=w.place!=="unread"&&w.place?.assignedAt||w.startedAt,days=from?Math.floor((d.now.getTime()-Date.parse(from))/86400000)+1:null,v=dx(w.encounterId);
    return <p key={w.encounterId}><b>{fill(t.stayLine,{who:who(w.patientId),place,d:days??"—"})}</b> {v===t.unreadDiagnosis||v===t.noDiagnosis||v==="…"?v:fill(t.diagnosis,{d:v})}</p>;}):<p>{t.noWard}</p>),
  results:()=>of(d.results,<PaperTable cols={[t.patient,t.test,t.received,t.flag]} none={t.noResult} rows={d.results.rows.map(r=>[who(r.patientId),r.procedure??r.modality??(r.source==="imaging"?t.img:t.lab),r.at?showTime(r.at,{zone:true}):"—",r.critical?t.critical:t.normal])}/>),
  rx:()=>orderSection(d.rx,t.noRx),lab:()=>orderSection(d.lab,t.noLab),img:()=>orderSection(d.img,t.noImg),
  blood:()=>of(d.blood,<><p>{fill(t.raised,{n:d.blood.rows.length})}</p><PaperTable cols={[t.patient,t.order,t.orderedAt,t.position]} none={t.noBlood}
   rows={d.blood.rows.map(b=>[who(b.patientRef.toLowerCase()),stateLabel(b.product,lang)+" · "+fill(t.units,{n:b.units}),showTime(b.createdAt,{zone:true}),stateLabel(b.status,lang)])}/></>),
  referrals:()=>of(d.referrals,d.referrals.rows.length?d.referrals.rows.map(r=><p key={s(r.id)}>{fill(t.refLine,{who:who(s(r.patient_ref).toLowerCase()),d:showDate(s(r.created_at),lang),why:stateLabel(s(r.reason_code),lang),state:stateLabel(s(r.status),lang)})}</p>):<p>{t.noRef}</p>),
  follow:()=>of(d.follow,<PaperTable cols={[t.patient,t.purpose,t.due,t.position]} none={t.noFollow} rows={d.follow.rows.map(f=>[who(f.patientId),f.purpose||"—",showDate(f.due+"T12:00:00Z",lang),stateLabel(f.state,lang)])}/>),
  safety:()=><>{of(d.incidents,d.incidents.rows.length?d.incidents.rows.map(i=><p key={i.id}>{fill(t.incidentLine,{no:incidentNo(i),what:category(i.category),who:i.patientId?who(i.patientId.toLowerCase()):t.noPatient,d:i.createdAt?showDate(i.createdAt,lang):"—",h:harm(i.severity),state:stateLabel(i.status,lang)})}</p>):<p>{t.noIncident}</p>)}
   {of(d.handovers,sends.size?[...sends].map(([k,h])=><p key={k}>{fill(t.handLine,{no:h.no,d:h.at?showTime(h.at,{zone:true}):"—",from:h.from,n:h.n,state:h.state.toLocaleLowerCase(lang)})}</p>):<p>{t.noHandover}</p>)}</>,
  documents:()=>of(d.documents,<PaperTable cols={[t.number,t.document,t.patient,t.date,t.state]} none={t.noDocument} rows={d.documents.rows.map(x=>[documentNo(x.documentNumber),titleOf(x.noteId),who(x.patientId.toLowerCase()),showDate(x.signedAt??x.writtenAt,lang),x.status?stateLabel(x.status,lang):"—"])}/>),
  limits:()=><><p>{t.limitsText}</p>{unread.length>0&&<p>{fill(t.limitsUnread,{list:unread.join(", ")})}</p>}{partial.length>0&&<p>{fill(t.limitsPart,{list:partial.join(", ")})}</p>}</>,
  sign:()=><><p>{t.certify}</p>
   <div className={cx.signs} data-signs=""><span><b>{mine}</b><br/>{t.doctor}</span><span><b>{t.director}</b><br/>{t.directorLine}</span></div>
   <p>{t.comments}</p><div data-comment-line=""/><div data-comment-line=""/>
   <div className={qr.qrRow} data-report-check=""><span className={qr.qrCell}>{checkQr?<img src={checkQr} alt={t.checkCode+" "+check} className={qr.qrBox}/>:<span aria-hidden="true" className={qr.qrBox}/>}<br/>
    <span className={"g "+qr.qrLine}>{t.checkCode}: {check?check.slice(0,16):"—"}</span></span></div></>,
 };
 return <div ref={innerRef} className={cx.sheet+" mc-lh-paper"} data-paper="" data-report-sheet="">
  <style>{PAPER_CSS}</style>
  <PrintWatermark model={head}/><PrintLetterhead model={head} lang={lang}/>
  <p>{t.reportNo}: <b>{number}</b></p>
  <h2 className={cx.sheetTitle}><FileText aria-hidden="true"/>{type==="all"?t.consolidated:type==="gen"?t.generalTitle:t.sheetTitle+" · "+typeName}</h2>
  <h3>{[me?.department,periodWords].filter(Boolean).join(" · ")}</h3>
  {kept.map((k,i)=><Fragment key={k}><h4>{i+1+". "+t[k]}</h4>{sections[k]()}</Fragment>)}
  <PrintFooter model={head} lang={lang} printedAt={showTime(d.now,{zone:true})} printedBy={me?.displayName??null}/>
 </div>;
}

/** "Today's patient list" (Patient, Reason, Acuity) and the "Clinical handover sheet" (Bed, Patient, Diagnosis), as drawn. */
export function OtherPrintout({kind,data:d,lang,innerRef}:{kind:"queue"|"hand";data:ReportData;lang:Lang;innerRef?:Ref<HTMLDivElement>}){
 const t:W=TEXT[lang],head=usePrintLetterhead(lang),directory=useStaffDirectory();
 const list=d.queue.rows.filter(e=>e.state!=="DONE");
 const who=usePatientIdentities(kind==="queue"?list.map(e=>e.patientId):d.wards.rows.map(w=>w.patientId));
 // These two sheets stay with the care team, so they carry the name: the drawing prints it on both.
 const patient=(id:string)=><><b>{who[id]?.name??"—"}</b><br/>{[recordNumber(id),who[id]&&!who[id].loading?rowFacts({administrativeSex:who[id].sex??null,ageYears:who[id].age},lang):""].filter(Boolean).join(" · ")}</>;
 const dx=(e:string)=>{const v=d.diagnoses[e];return v===undefined?"…":v==="unread"?t.unreadDiagnosis:v.length?v.join("; "):t.noDiagnosis;};
 return <div ref={innerRef} className={cx.sheet+" mc-lh-paper"} data-paper="" data-report-printout={kind}>
  <style>{PAPER_CSS}</style>
  <PrintWatermark model={head}/><PrintLetterhead model={head} lang={lang}/>
  <h2 className={cx.sheetTitle}>{kind==="queue"?<ListChecks aria-hidden="true"/>:<ClipboardList aria-hidden="true"/>}{kind==="queue"?t.today:t.handover}</h2><h3>{showTime(d.now,{zone:true})}</h3>
  {kind==="queue"?(d.queue.ready?<PaperTable cols={[t.patient,t.reason,t.acuity]} none={t.noneWaiting} rows={list.map(e=>[patient(e.patientId),e.reason||"—",(lang==="fr"?e.priorityFr:e.priorityEn)||(e.emergency?t.urgent:t.notGiven)])}/>:<p>{t.unread}</p>)
   :d.wards.ready?<PaperTable cols={[t.bedCol,t.patient,t.diagnosisCol]} none={t.noWard} rows={d.wards.rows.map(w=>[w.place==="unread"||!w.place?t.unreadPlace:[w.place.ward,w.place.bed].filter(Boolean).join(" · "),patient(w.patientId),dx(w.encounterId)])}/>:<p>{t.unread}</p>}
  <PrintFooter model={head} lang={lang} printedAt={showTime(d.now,{zone:true})} printedBy={directory.find(d.me)?.displayName??null}/>
 </div>;
}
