"use client";
/**
 * The consultation detail page (2-doctor.html, 17 Dec 2026): one visit of one patient, read only, with who did each step and when.
 * Built only on endpoints that exist: the encounter audit chain (arrival, doctor assigned, vitals, notes, sign-off), the note index and
 * the latest signed note, diagnoses, prescriptions and dispenses, laboratory orders and verified results, imaging requests and results.
 * A step whose actor or time no service returns says "Not connected" with the reason; the check code and the public verification link
 * have no service yet and say so. Contract still to build: docs/drawings/contracts-needed/2-doctor.yaml. Nothing here is typed or invented.
 */
import qr from "./qr-placeholder.module.css";
import {Fragment,useMemo,useRef} from "react";
import {ArrowLeft,ClipboardCheck,FlaskConical,HeartPulse,Pill,Printer,ScanLine,ShieldCheck,Stethoscope,StickyNote} from "lucide-react";
import {Dw2} from "../drawn/Dw2";
import {showDate,showTime} from "../../lib/facility-profile";
import {recordNumber} from "../../lib/registry/patient-search";
import {rowFacts} from "../../lib/consultation/queue-row-words.mjs";
import {NOT_RELEASED} from "../../lib/dashboards/doctor.mjs";
import {criticalGap} from "../../lib/lab/critical-check.mjs";
import {printDocument} from "../print/PrintPreview";
import {sectionsOf} from "../print/print-page";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {staffName,useStaffNames} from "../notes/use-staff-names";
import {
 codeWords,parseAudit,parseDiagnoses,parseDispenses,parseImaging,parseLabOrders,parseLabResults,parseMeds,parseNote,parseNoteIndex,stepOf,useParsed,useReads,VISIT_VITALS,vitalRows,
 type AuditRow,type Dispense,type LabResult,type StepKey
} from "./record-data";
import r from "./record.module.css";

type Lang="en"|"fr";
const T={
 en:{title:"Consultation of {d}",all:"All consultations",print:"Preview and print",consultation:"Consultation",vitals:"Vital signs",notes:"Doctor's notes",diagnosis:"Diagnosis",
  medicines:"Medicines ordered",lab:"Laboratory tests",imaging:"Imaging and tracings",steps:"Who did each step",verification:"Record and verification",
  step:"Step",by:"By",when:"When",medicine:"Medicine",status:"State",prescribedBy:"Prescribed by",dispensedBy:"Dispensed by",test:"Test",result:"Result",requestedBy:"Requested by",
  verifiedBy:"Verified by",study:"Study",reportedBy:"Reported and verified by",note:"Note",author:"Author",signedBy:"Signed by",none:"None recorded for this visit.",
  reading:"Reading…",denied:"Your role cannot read this.",failed:"Could not be read. This does not mean there is nothing.",
  nc:"Not connected: {r}",noActor:"the service does not return who did this",noTime:"the service does not return the time",
  auditNone:"Not recorded in this visit's audit",temp:"Temp °C",bp:"Blood pressure",pulse:"Pulse",spo2:"SpO₂",weight:"Weight",triage:"triage is read per queue entry, not per visit",
  seen:"no service records which doctor opened a result",
  sArrival:"Arrival at the visit",sTriage:"Triage",sStart:"Doctor assigned",sVitals:"Vital signs recorded",sNote:"Note written",sOrders:"Tests requested",sResults:"Results verified",
  sSeen:"Results seen by the doctor",sRx:"Prescribed",sDispense:"Dispensed",sSign:"Signed off",sAdmission:"Admission",sDischarge:"Discharge",
  checkCode:"Check code",link:"Verification link",noCode:"no service issues a consultation check code yet",noLink:"no public verify route exists yet",
  allVisits:"The service does not say which visit each order belongs to: all of this patient's orders are listed.",patient:"Patient",visit:"Visit",record:"Record state",
  signed:"Signed",unsigned:"Not signed yet",section:"Section"},
 fr:{title:"Consultation du {d}",all:"Toutes les consultations",print:"Aperçu et impression",consultation:"Consultation",vitals:"Constantes",notes:"Notes du médecin",diagnosis:"Diagnostic",
  medicines:"Médicaments prescrits",lab:"Examens de laboratoire",imaging:"Imagerie et tracés",steps:"Qui a fait chaque étape",verification:"Traçabilité et vérification",
  step:"Étape",by:"Par",when:"Quand",medicine:"Médicament",status:"État",prescribedBy:"Prescrit par",dispensedBy:"Délivré par",test:"Analyse",result:"Résultat",requestedBy:"Demandé par",
  verifiedBy:"Validé par",study:"Examen",reportedBy:"Interprété et validé par",note:"Note",author:"Auteur",signedBy:"Signée par",none:"Rien d’enregistré pour cette visite.",
  reading:"Lecture…",denied:"Votre rôle ne peut pas lire ceci.",failed:"Lecture impossible. Cela ne signifie pas qu’il n’y a rien.",
  nc:"Pas encore relié : {r}",noActor:"le service ne renvoie pas qui l’a fait",noTime:"le service ne renvoie pas l’heure",
  auditNone:"Non enregistré dans l’audit de cette visite",temp:"Temp °C",bp:"Tension artérielle",pulse:"Pouls",spo2:"SpO₂",weight:"Poids",triage:"le triage est lu par entrée de file, pas par visite",
  seen:"aucun service n’enregistre quel médecin a ouvert un résultat",
  sArrival:"Arrivée à la visite",sTriage:"Triage",sStart:"Médecin affecté",sVitals:"Constantes enregistrées",sNote:"Note rédigée",sOrders:"Analyses demandées",sResults:"Résultats vérifiés",
  sSeen:"Résultats vus par le médecin",sRx:"Prescrit",sDispense:"Dispensé",sSign:"Signé",sAdmission:"Admission",sDischarge:"Sortie",
  checkCode:"Code de vérification",link:"Lien de vérification",noCode:"aucun service ne délivre encore de code de contrôle de consultation",noLink:"il n’existe pas encore de route publique de vérification",
  allVisits:"Le service n’indique pas à quelle visite appartient chaque demande : toutes les demandes de ce patient sont listées.",patient:"Patient",visit:"Visite",record:"État du dossier",
  signed:"Signé",unsigned:"Pas encore signé",section:"Section"},
} as const;

const AUDIT_STEPS:{key:StepKey;label:keyof typeof T.en}[]=[
 {key:"arrival",label:"sArrival"},{key:"start",label:"sStart"},{key:"vitals",label:"sVitals"},{key:"note",label:"sNote"},{key:"signoff",label:"sSign"},{key:"admission",label:"sAdmission"},{key:"discharge",label:"sDischarge"},
];
const human=(k:string)=>k.replace(/[_-]+/g," ").replace(/^./,c=>c.toUpperCase());

export function ConsultationRecord({patientId,encounterId,lang,onBack}:{patientId:string;encounterId:string;lang:Lang;onBack?:()=>void}){
 const t=T[lang],p=patientId.toLowerCase(),e=encounterId.toLowerCase();
 const staff=useStaffNames(),identity=usePatientIdentities([patientId])[patientId];
 const base=`/api/clinical/longitudinal/${p}/${e}/`;
 const A=base+"audit?limit=100",NI=base+"note-index",DX=`/api/diagnoses/proxy/lineage/${e}`,MED=`/api/medication/proxy/patientOrders/${p}`,LAB=`/api/lab/proxy/patients/${p}/orders`;
 const IR=`/api/imaging/proxy/patients/${p}/requests`,IS=`/api/imaging/proxy/patients/${p}/results`;
 const obsUrls=VISIT_VITALS.map(([code])=>`${base}observations?code=${code}&limit=100`);
 const first=useReads([A,NI,DX,MED,LAB,IR,IS,...obsUrls]);
 const vitals=vitalRows(first,obsUrls),vitalPhases=obsUrls.map(u=>first[u]?.phase??"reading");
 const vitalsPhase=vitalPhases.includes("reading")?"reading":vitalPhases.includes("ready")?"ready":vitalPhases.every(x=>x==="denied")?"denied":"failed";
 const audit=useParsed(first,A,parseAudit),noteIx=useParsed(first,NI,parseNoteIndex),dx=useParsed(first,DX,parseDiagnoses),meds=useParsed(first,MED,parseMeds),
  labs=useParsed(first,LAB,parseLabOrders);
 const imaging=useMemo(()=>{const a=first[IR],b=first[IS];return a?.phase==="ready"||b?.phase==="ready"?parseImaging(a?.body,b?.body,p):null;},[first,p]);
 const imgPhase=first[IR]?.phase==="reading"||first[IS]?.phase==="reading"||!first[IR]?"reading":imaging?"ready":first[IR]?.phase==="denied"?"denied":"failed";
 const anyTagged=(meds.data??[]).some(m=>m.encounterId);
 const visitMeds=(meds.data??[]).filter(m=>!anyTagged||m.encounterId===e);
 const visitLabs=(labs.data??[]).filter(o=>o.encounterId===e);
 const visitImg=(imaging??[]).filter(i=>i.encounterId===e);
 const signed=(noteIx.data??[]).filter(n=>!n.confidential&&/SIGNED/i.test(n.status));
 // The note index comes in the order of its codes, not of time: the latest note is the one signed last.
 const latestSigned=signed.reduce<(typeof signed)[number]|null>((a,n)=>!a||(Date.parse(n.signedAt??"")||0)>=(Date.parse(a.signedAt??"")||0)?n:a,null);
 const second=useReads([...visitMeds.map(m=>`/api/pharmacy/proxy/orders/${m.orderId}/dispenses`),...visitLabs.map(o=>`/api/lab/proxy/orders/${o.orderId}/results`),
  ...(latestSigned?[`${base}notes/${latestSigned.id}`]:[])]);
 const note=useParsed(second,latestSigned?`${base}notes/${latestSigned.id}`:null,parseNote);
 const dispenses=(id:string)=>{const s=second[`/api/pharmacy/proxy/orders/${id}/dispenses`];return s?.phase==="ready"?parseDispenses(s.body):null;};
 const results=(id:string)=>{const s=second[`/api/lab/proxy/orders/${id}/results`];return s?.phase==="ready"?parseLabResults(s.body):null;};
 const ref=useRef<HTMLDivElement>(null);

 const words=(code:string)=>codeWords(code,lang);
 const nc=(why:string)=>t.nc.replace("{r}",why);
 const name=(id:string|null,why=t.noActor)=>id?staffName(staff,id,lang):nc(why);
 const when=(at:string|null)=>at?showTime(at):nc(t.noTime);
 const phaseWords=(ph:string)=>ph==="reading"?t.reading:ph==="denied"?t.denied:t.failed;

 // The step list: the audit chain gives arrival, assignment, vitals, notes and sign-off; orders, results and prescriptions come from their own services.
 const rows:{key:string;step:string;by:string;at:string}[]=[];
 const byStep=(k:StepKey):AuditRow[]=>(audit.data??[]).filter(a=>stepOf(a.operation)===k);
 rows.push({key:"arrival",step:t.sArrival,...(()=>{const a=byStep("arrival")[0];return audit.phase!=="ready"?{by:phaseWords(audit.phase),at:"—"}:a?{by:name(a.actor),at:when(a.at)}:{by:t.auditNone,at:"—"};})()});
 {const tr=audit.phase==="ready"?byStep("triage")[0]:undefined;rows.push({key:"triage",step:t.sTriage,...(tr?{by:name(tr.actor),at:when(tr.at)}:{by:nc(t.triage),at:"—"})});}
 for(const s of AUDIT_STEPS.slice(1)){
  const list=byStep(s.key);
  if(audit.phase!=="ready"){rows.push({key:s.key,step:t[s.label],by:phaseWords(audit.phase),at:"—"});continue;}
  if(!list.length){if(["admission","discharge"].includes(s.key))continue;rows.push({key:s.key,step:t[s.label],by:t.auditNone,at:"—"});continue;}
  list.forEach((a,i)=>rows.push({key:s.key+i,step:t[s.label],by:name(a.actor),at:when(a.at)}));
 }
 if(labs.phase==="ready"){visitLabs.forEach(o=>rows.push({key:"lo"+o.orderId,step:t.sOrders+": "+o.tests,by:name(o.by),at:when(o.at)}));
  visitLabs.forEach(o=>(results(o.orderId)??[]).forEach((x,i)=>rows.push({key:"lr"+o.orderId+i,step:t.sResults+": "+x.test,by:name(x.by),at:when(x.at)})));}
 else rows.push({key:"lab",step:t.sOrders,by:phaseWords(labs.phase),at:"—"});
 rows.push({key:"seen",step:t.sSeen,by:nc(t.seen),at:"—"});
 if(meds.phase==="ready"){visitMeds.forEach(m=>{rows.push({key:"rx"+m.orderId,step:t.sRx+": "+m.medication,by:name(m.prescriber),at:when(m.at)});
  (dispenses(m.orderId)??[]).forEach((d:Dispense,i)=>rows.push({key:"dp"+m.orderId+i,step:t.sDispense+": "+m.medication,by:name(d.by),at:when(d.at)}));});}
 else rows.push({key:"rx",step:t.sRx,by:phaseWords(meds.phase),at:"—"});

 const first0=(audit.data??[])[0]?.at??(latestSigned?note.data?.signedAt:null)??null;
 const date=first0?showDate(first0,lang):"—";
 const facts=identity&&!identity.loading?rowFacts({administrativeSex:identity.sex??null,ageYears:identity.age,ageMonths:identity.ageMonths,ageEstimated:identity.ageEstimated},lang):"";
 const state=(ph:string)=>ph==="ready"?null:<p className={r.state}>{phaseWords(ph)}</p>;

 const print=()=>{if(!ref.current)return;const warnings:string[]=[],sections=sectionsOf(ref.current,warnings);
  printDocument({kind:"document",title:t.title.replace("{d}",date),record:{kind:"CONSULTATION_RECORD",ref:e},sections,warnings,
   subject:[["Patient",identity?.name??"—"],[lang==="fr"?"N° de dossier":"Hospital number",recordNumber(patientId)],...(facts?[[lang==="fr"?"Sexe, âge":"Sex, age",facts] as [string,string]]:[]),...(identity?.dob?[[lang==="fr"?"Date de naissance":"Date of birth",showDate(identity.dob,lang,"UTC")] as [string,string]]:[])]},lang);};
 return <Dw2><div className={r.mv} data-consultation-record="">
  <div className={r.box+" "+r.top}>
   <div><h1>{t.title.replace("{d}",date)}</h1><div className="g">{patientLabel(identity,lang)}{facts?" · "+facts:""}</div></div>
   <div className={r.acts}>
    {onBack&&<button type="button" className="sm" onClick={onBack}><ArrowLeft size={16} aria-hidden="true"/>{t.all}</button>}
    <button type="button" className="sm p" disabled={!identity||!!identity.loading/* never a paper without its patient's name */} onClick={print}><Printer size={16} aria-hidden="true"/>{t.print}</button>
   </div>
  </div>
  <div ref={ref} className={r.mv}>
   <div className={r.two}>
    <section className={r.box} aria-label={t.consultation}><h2><Stethoscope aria-hidden="true"/>{t.consultation}</h2>
     <dl className={r.dl}>
      <dt>{t.visit}</dt><dd>{e.slice(0,8)}</dd>
      <dt>{t.diagnosis}</dt><dd>{dx.phase==="ready"?(dx.data??[]).filter(d=>d.status.toUpperCase()==="ACTIVE"&&d.certainty.toUpperCase()!=="RULED_OUT").map(d=>(d.code?d.code+" ":"")+d.display+(/^(SUSPECTED|PROVISIONAL)$/i.test(d.certainty)?" ("+words(d.certainty).toLocaleLowerCase(lang)+")":"")).join("; ")||t.none:phaseWords(dx.phase)}</dd>
      <dt>{t.record}</dt><dd>{noteIx.phase==="ready"?(signed.length?t.signed:t.unsigned):phaseWords(noteIx.phase)}</dd>
     </dl></section>
    <section className={r.box} aria-label={t.vitals}><h2><HeartPulse aria-hidden="true"/>{t.vitals}</h2>
     {vitalsPhase!=="ready"?state(vitalsPhase):!vitals.length?<p className={r.state}>{t.none}</p>:
      <div className={r.tw}><table className="tb list-rows"><thead><tr><th>{t.when}</th><th>{t.temp}</th><th>{t.bp}</th><th>{t.pulse}</th><th>{t.spo2}</th><th>{t.weight}</th></tr></thead>
       <tbody>{vitals.map(v=><tr key={v.at}><td>{showTime(v.at)}</td><td>{v.temp||"—"}</td><td>{v.sys||v.dia?(v.sys||"—")+"/"+(v.dia||"—"):"—"}</td><td>{v.pulse||"—"}</td><td>{v.spo2||"—"}</td><td>{v.weight||"—"}</td></tr>)}</tbody></table></div>}
     {vitalsPhase==="ready"&&vitalPhases.some(x=>x!=="ready")&&<p className={r.state}>{t.failed}</p>}</section>
   </div>
   <section className={r.box} aria-label={t.notes}><h2><StickyNote aria-hidden="true"/>{t.notes}</h2>
    {noteIx.phase!=="ready"?state(noteIx.phase):!(noteIx.data??[]).length?<p className={r.state}>{t.none}</p>:
     <div className={r.tw}><table className="tb list-rows"><thead><tr><th>{t.note}</th><th>{t.status}</th></tr></thead>
      <tbody>{(noteIx.data??[]).filter(n=>!n.confidential).map(n=><tr key={n.id}><td>{n.title||"—"}</td><td>{words(n.status)}</td></tr>)}</tbody></table></div>}
    {latestSigned&&(note.phase==="ready"&&note.data?<dl className={r.dl+" "+r.noteDl}>
     <dt>{t.author}</dt><dd>{name(note.data.author)}</dd><dt>{t.signedBy}</dt><dd>{name(note.data.signer)} · {when(note.data.signedAt)}</dd>
     {Object.entries(note.data.sections).map(([k,v])=><Fragment key={k}><dt>{human(k)}</dt><dd>{v}</dd></Fragment>)}
     {note.data.body&&!Object.keys(note.data.sections).length&&<><dt>{t.section}</dt><dd>{note.data.body}</dd></>}</dl>:state(note.phase))}
   </section>
   <section className={r.box} aria-label={t.medicines}><h2><Pill aria-hidden="true"/>{t.medicines}</h2>
    {meds.phase!=="ready"?state(meds.phase):!visitMeds.length?<p className={r.state}>{t.none}</p>:<>
     {!anyTagged&&<p className={r.state}>{t.allVisits}</p>}
     <div className={r.tw}><table className="tb list-rows"><thead><tr><th>{t.medicine}</th><th>{t.status}</th><th>{t.prescribedBy}</th><th>{t.dispensedBy}</th></tr></thead>
      <tbody>{visitMeds.map(m=>{const d=dispenses(m.orderId);return <tr key={m.orderId}><td>{m.medication}</td><td>{m.status?words(m.status):"—"}</td><td>{name(m.prescriber)}</td>
       <td>{d===null?"—":d.length?d.map(x=>name(x.by)).join("; "):t.none}</td></tr>;})}</tbody></table></div></>}
   </section>
   <section className={r.box} aria-label={t.lab}><h2><FlaskConical aria-hidden="true"/>{t.lab}</h2>
    {labs.phase!=="ready"?state(labs.phase):!visitLabs.length?<p className={r.state}>{t.none}</p>:
     <div className={r.tw}><table className="tb list-rows"><thead><tr><th>{t.test}</th><th>{t.result}</th><th>{t.requestedBy}</th><th>{t.verifiedBy}</th></tr></thead>
      <tbody>{visitLabs.flatMap(o=>{const res=results(o.orderId);return res&&res.length?res.map((x:LabResult,i)=><tr key={o.orderId+i}><td>{x.test}</td><td>{x.value}{criticalGap(x.raw,lang)&&<small><br/>{criticalGap(x.raw,lang)!.words}</small>}{o.unreleased&&<small data-not-released=""><br/>{NOT_RELEASED[lang]}</small>}</td><td>{name(o.by)}</td><td>{name(x.by)}</td></tr>)
       :[<tr key={o.orderId}><td>{o.tests}</td><td>{res===null?"—":words(o.status)}</td><td>{name(o.by)}</td><td>—</td></tr>];})}</tbody></table></div>}
   </section>
   <section className={r.box} aria-label={t.imaging}><h2><ScanLine aria-hidden="true"/>{t.imaging}</h2>
    {imgPhase!=="ready"?state(imgPhase):!visitImg.length?<p className={r.state}>{t.none}</p>:
     <div className={r.tw}><table className="tb list-rows"><thead><tr><th>{t.study}</th><th>{t.status}</th><th>{t.requestedBy}</th><th>{t.reportedBy}</th></tr></thead>
      <tbody>{visitImg.map(i=><tr key={i.requestId}><td>{i.study}</td><td>{i.state?words(i.state):"—"}</td><td>{i.requestedBy?name(i.requestedBy)+(i.requestedAt?" · "+showTime(i.requestedAt):""):nc(t.noActor)}</td><td>{i.by?name(i.by)+" · "+when(i.at):i.at?when(i.at):"—"}</td></tr>)}</tbody></table></div>}
   </section>
   <section className={r.box} aria-label={t.steps}><h2><ClipboardCheck aria-hidden="true"/>{t.steps}</h2>
    <div className={r.tw}><table className="tb list-rows"><thead><tr><th>{t.step}</th><th>{t.by}</th><th>{t.when}</th></tr></thead>
     <tbody>{rows.map(x=><tr key={x.key}><td>{x.step}</td><td>{x.by}</td><td>{x.at}</td></tr>)}</tbody></table></div>
   </section>
   <section className={r.box} aria-label={t.verification}><h2><ShieldCheck aria-hidden="true"/>{t.verification}</h2>
    <dl className={r.dl}><dt>{t.checkCode}</dt><dd>{nc(t.noCode)}</dd><dt>{t.link}</dt><dd>{nc(t.noLink)}</dd></dl>
    <div className={qr.qrRow} data-record-qr=""><span className={qr.qrCell}>
     <span role="img" aria-label={t.link} className={qr.qrBox}/><br/>
     <span className={"g "+qr.qrLine}>{nc(t.noLink)}</span></span></div>
   </section>
  </div>
 </div></Dw2>;
}
export default ConsultationRecord;
