"use client";
/**
 * Blood bank printables (W5-08). Builds the crossmatch worksheet, issue slip and reaction report of the blood bank catalogue from the live unit,
 * and prints that sheet alone through a hidden frame, so the workspace around it is never printed. Values come only from the blood bank service.
 */
import {useCallback} from "react";
import {useLetterhead} from "../print-bound/useLetterhead";
import catalog from "../../app/ui/printables/catalog-blo.json";
import {slipHtml,SLIP_TEMPLATE,type SlipKind,type SlipLang,type SlipSection} from "../../lib/blood-bank/print-slip";
import type {LabResult,TxEvent,Unit} from "../../lib/blood-bank/client";
import {showTime} from "../../lib/facility-profile";
import {PRINT_FRAME_SANDBOX} from "../consultation/print-document";

const L={
 en:{identity:"Identity",testing:"Testing",approval:"Approval",stock:"Unit",issue:"Issue",closure:"Handover",reaction:"Reaction",response:"Response",review:"Review",
  patient:"Patient",record:"Record number",sample:"Sample reference",unit:"Donor unit number",product:"Product",unitGroup:"Unit blood group",patientGroup:"Patient blood group (verified)",
  result:"Crossmatch result",validUntil:"Valid until",recordedBy:"Recorded by",recordedAt:"Recorded at",verifiedBy:"Verified by (second person)",verifiedAt:"Verified at",status:"Status",
  expiry:"Unit expiry",request:"Transfusion request",issuedAt:"Issued at",receiver:"Received by",checks:"Bedside checks passed",reservation:"Reservation status",
  category:"Reaction category",severity:"Severity",signs:"Signs observed",onset:"Onset",stopped:"Transfusion stopped",yes:"Yes",no:"No",note:"Note",reportedBy:"Reported by",reportedAt:"Reported at",
  imputability:"Imputability",reviewedBy:"Reviewed by",reviewedAt:"Reviewed at",notVerified:"NOT VERIFIED: this crossmatch has not been verified by a second person. It cannot be used to issue blood.",
  withdrawn:"WITHDRAWN: this result was withdrawn by the laboratory and must not be used.",reactionOpen:"Open: waiting for the physician's review"},
 fr:{identity:"Identité",testing:"Analyses",approval:"Validation",stock:"Unité",issue:"Délivrance",closure:"Remise",reaction:"Réaction",response:"Prise en charge",review:"Revue",
  patient:"Patient",record:"Numéro de dossier",sample:"Référence de l’échantillon",unit:"Numéro de l’unité",product:"Produit",unitGroup:"Groupe sanguin de l’unité",patientGroup:"Groupe sanguin du patient (validé)",
  result:"Résultat de l’épreuve de compatibilité",validUntil:"Valable jusqu’au",recordedBy:"Saisi par",recordedAt:"Saisi le",verifiedBy:"Validé par (deuxième personne)",verifiedAt:"Validé le",status:"Statut",
  expiry:"Expiration de l’unité",request:"Demande de transfusion",issuedAt:"Délivrée le",receiver:"Reçue par",checks:"Contrôles au chevet réussis",reservation:"Statut de la réservation",
  category:"Catégorie de réaction",severity:"Gravité",signs:"Signes observés",onset:"Début",stopped:"Transfusion arrêtée",yes:"Oui",no:"Non",note:"Note",reportedBy:"Déclarée par",reportedAt:"Déclarée le",
  imputability:"Imputabilité",reviewedBy:"Revue par",reviewedAt:"Revue le",notVerified:"NON VALIDÉ : cette épreuve de compatibilité n’a pas été validée par une deuxième personne. Elle ne permet pas de délivrer du sang.",
  withdrawn:"RETIRÉ : ce résultat a été retiré par le laboratoire et ne doit pas être utilisé.",reactionOpen:"Ouverte : en attente de la revue du médecin"},
} as const;
type Names={patient:(id:string)=>string;staff:(id:string|null|undefined)=>string;word:(code:string|null|undefined)=>string};
const time=(v:string|null|undefined)=>v?showTime(v):null;

function title(kind:SlipKind,lang:SlipLang){
 const t=(catalog as {id:string;en:string;fr:string}[]).find(x=>x.id===SLIP_TEMPLATE[kind]);
 return t?(lang==="fr"?t.fr:t.en):SLIP_TEMPLATE[kind];
}
export function crossmatchSections(lang:SlipLang,unit:Unit,xm:LabResult,grouping:LabResult|undefined,n:Names):{sections:SlipSection[];warning:string|null}{
 const t=L[lang];
 return {warning:xm.status==="REVOKED"?t.withdrawn:xm.status!=="VERIFIED"?t.notVerified:null,sections:[
  {heading:t.identity,rows:[[t.patient,n.patient(xm.patientRef)],[t.record,xm.patientRef.slice(0,8).toUpperCase()],[t.sample,xm.sampleRef],[t.unit,unit.unitRef],[t.product,unit.productCode],[t.unitGroup,unit.groupCode]]},
  {heading:t.testing,rows:[[t.patientGroup,grouping?.status==="VERIFIED"?grouping.groupCode:null],[t.result,n.word(xm.resultCode)],[t.validUntil,time(xm.validUntil)],[t.status,n.word(xm.status)]]},
  {heading:t.approval,rows:[[t.recordedBy,n.staff(xm.recordedBy)],[t.recordedAt,time(xm.recordedAt)],[t.verifiedBy,xm.status==="VERIFIED"||xm.status==="REVOKED"?n.staff(xm.decidedBy):null],[t.verifiedAt,xm.status==="VERIFIED"||xm.status==="REVOKED"?time(xm.decidedAt):null]]},
 ]};
}
export function issueSections(lang:SlipLang,unit:Unit,n:Names):SlipSection[]{
 const t=L[lang],r=unit.reservation;
 return [
  {heading:t.stock,rows:[[t.unit,unit.unitRef],[t.product,unit.productCode],[t.unitGroup,unit.groupCode],[t.expiry,time(unit.expiresAt)]]},
  {heading:t.issue,rows:[[t.patient,r?n.patient(r.patientRef):null],[t.record,r?r.patientRef.slice(0,8).toUpperCase():null],[t.request,r?.requestRef],[t.issuedAt,time(r?.issuedAt)]]},
  {heading:t.closure,rows:[[t.receiver,r?.issueReceiver?n.staff(r.issueReceiver):null],[t.reservation,r?n.word(r.status):null],[t.checks,r?String(r.bedsideChecksPassed)+" / 2":null]]},
 ];
}
export function reactionSections(lang:SlipLang,unit:Unit,events:TxEvent[],n:Names):SlipSection[]{
 const t=L[lang],r=unit.reservation;
 const rx=[...events].reverse().find(e=>e.kind==="REACTION"),rv=[...events].reverse().find(e=>e.kind==="REACTION_REVIEW");
 return [
  {heading:t.reaction,rows:[[t.patient,r?n.patient(r.patientRef):null],[t.record,r?r.patientRef.slice(0,8).toUpperCase():null],[t.unit,unit.unitRef+" · "+unit.productCode+" · "+unit.groupCode],
   [t.onset,time(rx?.reactionOnsetAt)],[t.category,n.word(rx?.reactionCategory)],[t.severity,n.word(rx?.reactionSeverity)],[t.signs,rx?.reactionSigns?.length?rx.reactionSigns.map(x=>n.word(x)).join(", "):null]]},
  {heading:t.response,rows:[[t.stopped,rx?.transfusionStopped==null?null:rx.transfusionStopped?t.yes:t.no],[t.note,rx?.note],[t.reportedBy,rx?n.staff(rx.actorId):null],[t.reportedAt,time(rx?.recordedAt)]]},
  {heading:t.review,rows:[[t.imputability,rv?n.word(rv.imputability):r?.reactionOpen?t.reactionOpen:null],[t.category,n.word(rv?.reactionCategory)],[t.severity,n.word(rv?.reactionSeverity)],
   [t.note,rv?.note],[t.reviewedBy,rv?n.staff(rv.actorId):null],[t.reviewedAt,time(rv?.recordedAt)]]},
 ];
}
/** Prints one sheet in a hidden frame and removes the frame afterwards. */
export function useBloodSlip(lang:SlipLang){
 const head=useLetterhead(lang);
 return useCallback((kind:SlipKind,sections:SlipSection[],warning?:string|null)=>{
  const html=slipHtml({kind,lang,title:title(kind,lang),hospital:{name:head.name,lines:head.lines,footer:head.footer},sections,printedAt:showTime(new Date().toISOString()),warning});
  const frame=document.createElement("iframe");
  frame.setAttribute("aria-hidden","true");frame.tabIndex=-1;
  Object.assign(frame.style,{position:"fixed",width:"0",height:"0",border:"0",right:"0",bottom:"0"});
  frame.setAttribute("sandbox",PRINT_FRAME_SANDBOX);
  frame.srcdoc=html;
  frame.onload=()=>{const w=frame.contentWindow;if(!w)return;w.addEventListener("afterprint",()=>frame.remove(),{once:true});w.focus();w.print();setTimeout(()=>frame.remove(),60000);};
  document.body.appendChild(frame);
 },[head,lang]);
}
