"use client";
/** Blank proof of a printable document. It is marked as a sample, so a print of it can never pass for an issued document. */
import {ArrowLeft,Languages,Printer} from "lucide-react";
import Link from "next/link";
import {moduleLabel,formReference} from "../../../lib/app-shell/workforce-routes.mjs";
import type {PrintTemplate} from "./registry";
import {useFacilityProfile} from "../../../lib/facility-profile";
import {PrintFooter,PrintLetterhead,PrintWatermark,usePrintLetterhead} from "../../../components/print/Letterhead";
import {paperOf} from "../../../components/print/letterhead-model";
import {profileFor} from "./print-profiles";
import {PrintMark,PrintText,frenchText} from "../../../components/print-marks/PrintMark";
import {DocumentQrCode} from "../../../components/print-marks/DocumentQrCode";
import {printDocument} from "../../../components/print/PrintPreview";
import {PagePaper} from "../../../components/print/PagePaper";
import {sectionsFrom} from "../../../components/print/print-page";
import type {Cell,Section} from "../../../components/print/print-doc";
import {proofPaper,proofSections} from "../../documents/proof-paper";
import "./printable.css";
import {Dw1} from "../../../components/drawn/Dw1";
import bar from "./printable-bar.module.css";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";

type Locale="en"|"fr";
const ui={
 en:{
 sample:"SAMPLE · NOT VALID",notIssued:"Not issued / no clinical or financial authority",preview:"Blank template proof",
 facility:"Facility / legal issuer",location:"Address / telephone",patient:"Patient / subject",name:"Full legal name",identifier:"Local patient identifier",second:"Second approved identifier",birth:"Birth date or recorded estimated age",encounter:"Encounter / stay",decedent:"Decedent identity",billing:"Billing account / payer",department:"Department / cost centre",record:"Authorized source record",period:"Reporting period",role:"Responsible department",issuer:"Approved issuer",date:"Issue date / time",version:"Document/template version",status:"Status",source:"Source reference",
 noValue:"",review:"Independent review",signatures:"Authorization / signature evidence",signed:"Signature not captured",title:"Template document",columns:"Tabular entries",choose:"Choose language",patientWarning:"Patient identity and allergy/encounter context must originate from the permitted authoritative system.",notAForm:"Blank form only. Do not enter real patient, staff, supplier or payment details into this preview.",fieldWarning:"Clinical thresholds, dose units, reference intervals, fiscal rules and mandatory fields require review before real issuance.",context:"Document context",legal:"Consent/authorization warning",consentText:"No consent is given or recorded by this example. Institution-approved procedure explanation, alternatives, material risks, capacity and voluntary choice are required.",yes:"Agreed / accepted",no:"Declined / refused",notEvaluated:"Undetermined / not recorded",money:"Ledger reconciliation",moneyText:"No prices, taxes, totals, receipt amounts or payment confirmations are calculated or represented by this example.",labelText:"LABEL PROOF ONLY — No scanner-readable barcode, no verified printer media or issued patient label.",tableEmpty:"Blank line · no patient/financial value supplied",notSuitable:"Not valid for patient care, medication dispensing, billing, consent, identification, release, audit or legal certification.",print:"Print marked blank sample",back:"All document templates",template:"Template code",sheet:"Paper proof",signerNote:"An empty signature line is not a valid electronic or legal signature.",sourceNote:"All sections are proposed; local policy, bilingual terminology and qualified domain review remain pending.",generated:"Sample without an issue date",statusChoice:"No choice made",copy:"Copy template ID",afterNote:"is a structured blank sample. Printing it does not issue, sign, verify, audit or authorize any transaction.",printHelp:"Only the watermarked blank sample is printable. Clinical/financial issuance is disabled."
 },
 fr:{
 sample:"MODÈLE · NON VALIDE",notIssued:"Non délivré / aucune autorisation clinique ou financière",preview:"Épreuve de formulaire vierge",
 facility:"Établissement / émetteur légal",location:"Adresse / téléphone",patient:"Patient / sujet",name:"Nom légal",identifier:"Identifiant local du patient",second:"Deuxième identifiant approuvé",birth:"Naissance ou âge estimé déclaré",encounter:"Épisode de soins / séjour",decedent:"Identité du défunt",billing:"Compte de facturation / payeur",department:"Service / centre de coûts",record:"Document source autorisé",period:"Période",role:"Service responsable",issuer:"Émetteur autorisé",date:"Date et heure d'émission",version:"Version du modèle/document",status:"Statut",source:"Référence de source",
 noValue:"",review:"Contrôle indépendant",signatures:"Autorisation / preuve de signature",signed:"Aucune signature recueillie",title:"Modèle de document",columns:"Éléments tabulaires",choose:"Choisir la langue",patientWarning:"L'identité du patient et le contexte d'allergies et d'épisode de soins doivent provenir du système autorisé faisant autorité.",notAForm:"Formulaire vierge uniquement. Ne saisissez aucune donnée réelle du patient, personnel, fournisseur ou paiement.",fieldWarning:"Seuils cliniques, unités, intervalles de référence, fiscalité et champs obligatoires nécessitent validation.",context:"Contexte du document",legal:"Avertissement de consentement",consentText:"Cet exemple ne recueille aucun consentement. Une information approuvée sur l'acte, les risques, les alternatives, la capacité et le libre choix est nécessaire.",yes:"Accepté",no:"Refusé",notEvaluated:"Indéterminé",money:"Rapprochement comptable",moneyText:"Aucun prix, taxe, total ou paiement n'est calculé ni certifié par cet exemple.",labelText:"ÉPREUVE D'ÉTIQUETTE UNIQUEMENT — Aucun code-barres utilisable ni support imprimante validé.",tableEmpty:"Ligne vierge sans données réelles",notSuitable:"Non valable pour soins, médicaments, facturation, consentement, identification, délivrance, audit ou certification légale.",print:"Imprimer le modèle vierge marqué",back:"Tous les modèles",template:"Code du modèle",sheet:"Épreuve papier",signerNote:"Un trait de signature ne constitue pas une signature électronique ou légale valide.",sourceNote:"Traduction française provisoire : relecture par un locuteur natif et validation clinique locale en attente.",generated:"Modèle sans date de délivrance",statusChoice:"Aucun choix",copy:"Copier le code",afterNote:"est un modèle vierge structuré. Son impression ne délivre, ne signe, ne vérifie, n'audite et n'autorise aucune transaction.",printHelp:"Seul le modèle vierge marqué est imprimable. La délivrance clinique et financière reste bloquée."
 }
};
function isTableKind(kind:string,cols:readonly string[]){return cols.length>=3&&kind!=="survey";}
function contextFields(context:string,t:typeof ui.en){
 const common=[[t.facility,""],[t.issuer,""],[t.location,""]];
 if(context==="patient")return [...common,[t.name,""],[t.identifier,""],[t.second,""],[t.birth,""],[t.encounter,""]];
 if(context==="decedent")return [...common,[t.decedent,""],[t.identifier,""],[t.record,""]];
 if(context==="financial")return [...common,[t.billing,""],[t.record,""],[t.period,""]];
 return [...common,[t.department,""],[t.period,""],[t.record,""]];
}
function BlankFields({section,kind,locale}:{section:PrintTemplate["sections"][number];kind:string;locale:Locale}){
 if(kind==="checklist"||kind==="screening")return <div className="syn-doc-check-list">{section.fields.map((f,i)=><div key={i} className="syn-doc-check-row"><span><PrintText text={f} locale={locale}/></span><span className="syn-doc-choice-grid">{["Yes","No","N/A"].map(x=><span key={x}>□ <PrintText text={x} locale={locale}/></span>)}</span></div>)}</div>;
 return <div className="syn-doc-fields">{section.fields.map((field,i)=><div className={"syn-doc-field"+(/reason|findings|assessment|history|summary|description|plan|narrative|interpretation|risks|benefits|alternatives|instructions|outcome|disclosure|evidence|analysis|procedure|clinical|critical/i.test(field)?" is-narrative":"")} key={i}><span><PrintText text={field} locale={locale}/></span><div className="syn-doc-blank-line" aria-label={locale==="fr"?"Espace vide":"Blank field"} /></div>)}</div>;
}
function BlankTable({columns,rows,locale}:{columns:readonly string[];rows:number;locale:Locale}){
 return <div className="syn-doc-table-scroll"><table><caption>{locale==="fr"?"Tableau vierge — aucune donnée réelle":"Blank table — no real values"}</caption><thead><tr>{columns.map((h,i)=><th scope="col" key={i}><PrintText text={h} locale={locale}/></th>)}</tr></thead><tbody>{Array.from({length:rows},(_,r)=><tr key={r}>{columns.map((_,c)=><td key={c}><span className="syn-doc-cell-blank" aria-hidden="true"> </span></td>)}</tr>)}</tbody></table></div>;
}
export default function PrintablePreview({template}:{template:PrintTemplate}){
 const [locale,setLocale]=useShellLanguage();
 const t=ui[locale],p=profileFor(template);
 // Blank specimen only. An issued document prints the currency of its own record.
 const currency=useFacilityProfile().values.defaultCurrency;
 const hospital=usePrintLetterhead(locale),paper=paperOf(p.media);
 // Hospital name, address and telephone come only from the facility settings (letterhead). Nothing is invented when they are missing.
 const facilityName=hospital.name;
 const place=[hospital.address,[hospital.phone,hospital.email].filter(Boolean).join(" / ")].filter(Boolean).join(" · ")||null;
 const known:Record<string,string>={...(facilityName?{[t.facility]:facilityName}:{}),...(place?{[t.location]:place}:{})};
 const financial=["invoice","receipt","estimate","payslip","financial-statement","reconciliation","claim","purchase-order","goods-receipt"].includes(template.kind);
 const consent=template.kind==="consent";
 const paperName={"a4-portrait":"A4 portrait","a4-landscape":"A4 landscape","a5-proof":"A5 proof","label-proof":"A4 label proof","receipt-proof":"80mm thermal proof"}[p.media];
 // Labels written in both languages ("Subtotal / Sous-total"): the form says the one of its language.
 const oneOf=(both:string)=>both.split(" / ")[locale==="fr"?1:0],version=locale==="fr"?"Modèle 0.1":"Template 0.1";
 const own=(s:string)=>locale==="fr"?frenchText(s)??s:s,title=locale==="fr"?template.fr:template.en;
 /** The blank form on the hospital's paper, marked as a sample on every page. */
 const samplePaper=()=>{
  const boxes=template.kind==="checklist"||template.kind==="screening",table=isTableKind(template.kind,p.columns),blank:Cell={blank:true};
  const sections:Section[]=[{type:"facts",title:t.context,rows:contextFields(template.context,t).map(([label]):[string,Cell]=>[label,known[label]??blank])},
   ...template.sections.flatMap(s=>boxes?[{type:"table" as const,title:own(s.heading),columns:[{label:own("Safety / completion item"),width:70},...["Yes","No","N/A"].map(x=>({label:own(x),align:"center" as const,width:10}))],rows:s.fields.map(f=>[own(f),"□","□","□"])}]
    :proofSections([{title:own(s.heading),fields:s.fields.map(f=>({label:own(f)}))}])),
   ...(table?proofSections([{title:t.columns,fields:[{label:"",columns:p.columns.map(own)}]}]):[]),
   ...(financial?[{type:"totals" as const,title:t.money,rows:[["Currency / Devise",currency||"____"],["Subtotal / Sous-total","—"],["Taxes / Taxes","—"],["Discount / Remise","—"],["Amount due / Montant dû","—"],["Ledger source / Référence comptable","—"]].map(([label,value],i)=>({label:oneOf(label),value,strong:i===4}))},{type:"notes" as const,items:[t.moneyText]}]:[]),
   ...(consent?[{type:"text" as const,title:t.legal,text:t.consentText+"\n"+["□ "+t.yes,"□ "+t.no,"□ "+t.notEvaluated].join("     ")+"\n"+t.statusChoice}]:[]),
   {type:"notes",title:t.notSuitable,items:[own(p.safetyText),t.patientWarning,t.fieldWarning+" "+t.sourceNote,...(p.media==="label-proof"?[t.labelText]:[]),t.signerNote,t.generated]},
   ...sectionsFrom(<DocumentQrCode templateId={template.id} title={title} mode="sample" locale={locale} compact={p.media==="label-proof"||p.media==="receipt-proof"}/>).sections];
  return proofPaper({id:template.id,title,lang:locale,media:p.media,sections,status:t.sample,warnings:[t.notIssued],
   meta:[[t.version,version],...(formReference(template.id)?[[t.template,formReference(template.id)] as [string,string]]:[])],signs:p.signers.map(role=>({label:own(role),hint:t.signed+" · "+oneOf("Date and time / Date et heure")}))});
 };
 const printSample=()=>printDocument(samplePaper(),locale);
 return <div className="syn-doc-view" data-print-code={template.id}><PagePaper make={samplePaper} lang={locale}/>
  <Dw1><nav className={bar.bar} aria-label="Document actions"><div className="cx-card"><div className="cx-row between"><Link className="button-secondary" href="/ui/printables"><ArrowLeft aria-hidden="true"/>{t.back}</Link><span>{t.template}: <strong>{locale==="fr"?template.fr:template.en}</strong></span><div className="cx-chips bare" role="group" aria-label={t.choose}><Languages aria-hidden="true"/><button type="button" aria-pressed={locale==="en"} onClick={()=>setLocale("en")}>English</button><button type="button" aria-pressed={locale==="fr"} onClick={()=>setLocale("fr")}>Français</button></div><button type="button" className="button-primary" onClick={printSample}><Printer aria-hidden="true"/>{t.print}</button></div></div></nav></Dw1>
  <aside className="syn-doc-screen-warning" role="status"><strong>{t.notIssued}</strong><p>{t.notAForm} {t.printHelp}</p></aside>
  <div className="syn-doc-paper-wrap"><article className="syn-doc-sheet mc-lh-paper print-marked" lang={locale} data-media={p.media} aria-label={locale==="fr"?template.fr:template.en}>
   <PrintMark id={template.id} title={template.en} titleFr={template.fr} locale={locale}/>
   <PrintWatermark model={hospital}/>
   {/* Universal letterhead (owner's drawing); hospital identity from the settings only. The proof's own markings follow it unchanged. */}
   <PrintLetterhead model={hospital} paper={paper} lang={locale}/>
   <div className="syn-doc-head-meta"><strong>{t.sample}</strong>{formReference(template.id)&&<span>{t.template}: {formReference(template.id)}</span>}<span>{t.version}: {version}</span><span>{t.status}: {t.notIssued}</span></div>
   <section className="syn-doc-heading"><span className="syn-doc-category">{locale==="fr"?template.domainFr:template.domainEn} · {moduleLabel(template.module,locale)}</span><h1>{locale==="fr"?template.fr:template.en}</h1><p>{locale==="fr"?template.en:template.fr}</p><span className="syn-doc-status-badge">{t.sample}</span></section>
   <section className="syn-doc-context" aria-label={t.context}><h2>{t.context}</h2><dl>{contextFields(template.context,t).map(([label],i)=><div key={i}><dt>{label}</dt>{known[label]?<dd>{known[label]}</dd>:<dd aria-label={locale==="fr"?"Vide":"Blank"}></dd>}</div>)}</dl><p className="syn-doc-proof-hint">{t.patientWarning}</p></section>
   {template.sections.map(section=><section className="syn-doc-content-section" id={section.id} key={section.id}>
    <h2><PrintText text={section.heading} locale={locale}/></h2><BlankFields section={section} kind={template.kind} locale={locale}/>
   </section>)}
   {isTableKind(template.kind,p.columns)&&<section className="syn-doc-content-section syn-doc-record-table"><h2>{t.columns}</h2><BlankTable columns={p.columns} rows={["lab-result","prescription","mar","invoice","anesthesia","transfusion"].includes(template.kind)?5:3} locale={locale}/></section>}
   {financial&&<section className="syn-doc-content-section syn-doc-finance"><h2>{t.money}</h2><div className="syn-doc-money-grid"><div><span>{oneOf("Currency / Devise")}</span><span>{currency||"____"}</span></div>{["Subtotal / Sous-total","Taxes / Taxes","Discount / Remise","Amount due / Montant dû","Ledger source / Référence comptable"].map(x=><div key={x}><span>{oneOf(x)}</span><span className="syn-doc-missing">—</span></div>)}</div><p>{t.moneyText}</p></section>}
   {consent&&<section className="syn-doc-content-section syn-doc-consent"><h2>{t.legal}</h2><p>{t.consentText}</p><div className="syn-doc-consent-options"><span>□ {t.yes}</span><span>□ {t.no}</span><span>□ {t.notEvaluated}</span></div><p>{t.statusChoice}</p></section>}
   {p.media==="label-proof"&&<div className="syn-doc-notice-strong" role="note">{t.labelText}</div>}
   <section className="syn-doc-content-section syn-doc-signatures"><h2>{t.signatures}</h2><div className="syn-doc-footer-verify"><div className="syn-doc-signature-grid">{p.signers.map((role,i)=><div className="syn-doc-signer" key={i}><strong><PrintText text={role} locale={locale}/></strong><span className="syn-doc-signature-line" aria-hidden="true"/><small>{t.signed}</small><span className="syn-doc-date-line">{oneOf("Date and time / Date et heure")}: ______________</span></div>)}</div><DocumentQrCode templateId={template.id} title={locale==="fr"?template.fr:template.en} mode="sample" locale={locale} compact={p.media==="label-proof"||p.media==="receipt-proof"}/></div><p>{t.signerNote}</p></section>
   <section className="syn-doc-release-notice"><strong>{t.notSuitable}</strong><p><PrintText text={p.safetyText} locale={locale}/></p><p>{t.fieldWarning} {t.sourceNote}</p></section>
   <footer className="syn-doc-footer"><span>{formReference(template.id)&&formReference(template.id)+" · "}Medicuria · {version}</span><span>{t.sample}</span><span>{t.generated}</span></footer>
   <PrintFooter model={hospital} paper={paper} lang={locale}/>
  </article></div>
  <p className="syn-doc-after-note">Document {formReference(template.id)&&<code>{formReference(template.id)}</code>} {t.afterNote}</p>
 </div>;
}
