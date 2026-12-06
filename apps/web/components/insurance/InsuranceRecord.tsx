"use client";
import {showTime} from "../../lib/facility-profile";
import {insuranceCodeLabel} from "../../lib/insurance/settings";
import type {Row} from "../../lib/insurance/client";
import {text} from "./InsuranceShared";
import type {FormContext} from "./InsuranceForms";
import styles from "./insurance.module.css";

const labels={
 en:{patient:"Patient",payer:"Payer",status:"Status",version:"Record version",policy:"Policy reference",member:"Member reference",holder:"Policy holder",from:"Covered from",to:"Covered to",
  requested:"Requested period",estimate:"Estimate",approved:"Approved",limit:"Approved units",support:"Clinical support",due:"Payer response due",submitted:"Sent",receipt:"Payer receipt",decisionRef:"Decision reference",
  denial:"Refusal reason",validUntil:"Valid until",serviceDate:"Date of service",total:"Total",services:"Requested services",service:"Service",quantity:"Quantity",versions:"Retained versions",documents:"Documents",
  validations:"Checks",findings:"Findings",decisions:"Payer decisions",remittance:"Remittance",appeals:"Appeals",ground:"Ground",outcome:"Outcome",settlement:"Settlement",payment:"Payment reference",amount:"Amount",date:"Date",
  passed:"Passed",failed:"Not passed",created:"Created"},
 fr:{patient:"Patient",payer:"Payeur",status:"État",version:"Version du dossier",policy:"Référence de la police",member:"Référence du membre",holder:"Titulaire",from:"Couvert du",to:"Couvert au",
  requested:"Période demandée",estimate:"Estimation",approved:"Approuvé",limit:"Unités approuvées",support:"Justificatif clinique",due:"Réponse du payeur attendue",submitted:"Envoyée",receipt:"Accusé du payeur",decisionRef:"Référence de la décision",
  denial:"Motif de refus",validUntil:"Valide jusqu'au",serviceDate:"Date de service",total:"Total",services:"Services demandés",service:"Service",quantity:"Quantité",versions:"Versions conservées",documents:"Pièces",
  validations:"Vérifications",findings:"Constats",decisions:"Décisions du payeur",remittance:"Remise",appeals:"Recours",ground:"Motif",outcome:"Résultat",settlement:"Règlement",payment:"Référence du paiement",amount:"Montant",date:"Date",
  passed:"Réussie",failed:"Non réussie",created:"Créé"}};
const list=(v:unknown)=>Array.isArray(v)?v as Record<string,unknown>[]:[];
const when=(v:unknown)=>v?showTime(text(v)):"—";

function Table({title,head,rows}:{title:string;head:string[];rows:string[][]}){
 if(!rows.length)return null;
 return <><h3>{title}</h3><div className={styles.tableWrap}><table className={styles.table}><thead><tr>{head.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
  <tbody>{rows.map((r,i)=><tr key={i}>{r.map((c,n)=><td key={n}>{c}</td>)}</tr>)}</tbody></table></div></>;
}

/** The selected record in plain words: names, dates and references; never internal identifiers or digests. */
export function InsuranceRecord({x,record:r}:{x:FormContext;record:Row}){
 const t=labels[x.lang],name=(c:unknown)=>insuranceCodeLabel(c,x.lang);
 const money=(v:unknown)=>x.money(v,r.currency);
 const fact=(key:string,label:string,show:(v:unknown)=>string=text):[string,string]|null=>r[key]===undefined||r[key]===null||r[key]===""?null:[label,show(r[key])];
 const facts:([string,string]|null)[]=[
  [t.patient,x.patientName(r.patient_ref)],[t.payer,x.payerName(r.payer_id)],fact("status",t.status,name),fact("version",t.version),
  fact("policy_ref",t.policy),fact("member_ref",t.member),fact("holder_ref",t.holder),fact("coverage_from",t.from,x.day),fact("coverage_to",t.to,x.day),
  r.requested_from?[t.requested,x.day(r.requested_from)+" – "+x.day(r.requested_to)]:null,fact("estimate_minor",t.estimate,money),
  fact("total_minor",t.total,money),fact("approved_minor",t.approved,money),fact("limit_units",t.limit),
  fact("service_date",t.serviceDate,x.day),fact("clinical_support_ref",t.support),fact("response_due_at",t.due,when),
  fact("submitted_at",t.submitted,when),fact("receipt_ref",t.receipt),fact("decision_ref",t.decisionRef),
  fact("denial_reason_code",t.denial),fact("valid_until",t.validUntil,when),fact("created_at",t.created,when)];
 const settlement=r.settlement as Record<string,unknown>|null|undefined;
 return <>
  <dl>{facts.filter((f):f is [string,string]=>f!==null).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
  <Table title={t.services} head={[t.service,t.quantity,t.estimate]} rows={list(r.services).map(s=>[text(s.code_system)+" · "+text(s.service_code),text(s.quantity),money(s.estimated_minor)])}/>
  <Table title={t.versions} head={[t.version,t.total,t.documents,t.date]} rows={list(r.versions).map(v=>[text(v.claim_version),money(v.total_minor),list(v.evidence).map(e=>text(e.ref)).join(", ")||"—",when(v.created_at)])}/>
  <Table title={t.validations} head={[t.version,t.outcome,t.findings,t.date]} rows={list(r.validations).map(v=>[text(v.claim_version),v.outcome==="PASSED"?t.passed:v.outcome==="FAILED"?t.failed:name(v.outcome),
   list(v.findings).map(f=>name(f.kind)+" "+text(f.code)).join("; ")||"—",when(v.validated_at)])}/>
  <Table title={t.decisions} head={[t.outcome,t.approved,t.remittance,t.status,t.date]} rows={list(r.adjudications).map(a=>[name(a.outcome),money(a.approved_minor),text(a.remittance_ref),name(a.status),when(a.recorded_at)])}/>
  <Table title={t.appeals} head={[t.ground,t.status,t.outcome,t.approved,t.date]} rows={list(r.appeals).map(a=>[text(a.ground_code),name(a.status),name(a.outcome),money(a.approved_minor),when(a.created_at)])}/>
  {settlement&&<Table title={t.settlement} head={[t.payment,t.amount]} rows={[[text(settlement.payment_ref),money(settlement.amount_minor)]]}/>}
 </>;
}
