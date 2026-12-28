"use client";
/** Draws one document template on paper size from its sections and fields. */
import {ArrowLeft,FileCheck2,FileSearch,Languages,Printer,Workflow} from "lucide-react";
import {useState} from "react";
import {PROTOTYPE_CATALOG_LINKS} from "../../lib/app-shell/prototype-catalog.mjs";
import Link from "next/link";
import {moduleLabel,formReference} from "../../lib/app-shell/workforce-routes.mjs";
import type {ReactNode} from "react";
import {PrintMark,PrintText,frenchText} from "../../components/print-marks/PrintMark";
import {DocumentQrCode} from "../../components/print-marks/DocumentQrCode";
import {PrintFooter,PrintLetterhead,PrintWatermark,usePrintLetterhead} from "../../components/print/Letterhead";
import {paperOf} from "../../components/print/letterhead-model";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {InFrontDialog} from "../../components/dashboards/kit";
import {printDocument} from "../../components/print/PrintPreview";
import {PagePaper} from "../../components/print/PagePaper";
import {sectionsFrom} from "../../components/print/print-page";
import {proofPaper,proofSections} from "./proof-paper";
import "./document-print.css";

export type DocumentField={id:string;label:string;type:"table"|"text"|"identifier"|"money"|"date"|"datetime"|"measurement"|"textarea"|"tel"|"email";required:string;source:string;recordValue:boolean;columns?:string[]|null};
export type DocumentSection={id:string;title:string;fields:DocumentField[]};
export type DocumentTemplate={
 id:string;module:string;title:string;titleFr?:string|null;media:string;canonicalPrintCode:string|null;groupKeys:string[];audience:string;
 mediaPolicy:string;release:{mode:string;clinical:string;legal:string;signatures:string;retention:string;authorization:string;dataSource:string};
 language:{primary:string;secondary:string;translationStatus:string};
 sections:DocumentSection[];
};

type Lang="en"|"fr";
const pick=(lang:Lang)=>(en:string,fr:string)=>lang==="fr"?fr:en;
const requiredLabels:Record<string,readonly [string,string]>={a4:["A4 form","Formulaire A4"],a5:["A5 intended (A4 sample)","Prévu en A5 (épreuve A4)"],receipt:["Thermal receipt intended (A4 sample)","Prévu en ticket thermique (épreuve A4)"],label:["Printer label intended (A4 sample)","Prévu en étiquette (épreuve A4)"],card:["Identity card intended (A4 sample)","Prévu en carte d'identité (épreuve A4)"]};

/** An invented value that fits the kind of field, for the filled sample. No value comes from a real record. */
function sampleValueFor(field:DocumentField,lang:Lang):string{
 const hay=(field.id+" "+field.label).toLowerCase();
 if(field.type==="date")return "2026-12-08";
 if(field.type==="datetime")return "2026-12-08 09:40 WAT";
 if(field.type==="tel")return "+237 677 48 12 09";
 if(field.type==="email")return "exemple@hopital.example";
 if(field.type==="money")return "18,500 XAF";
 if(field.type==="measurement"){
  if(hay.includes("temp"))return "37.2 °C";
  if(hay.includes("bp")||hay.includes("pressure"))return "124 / 78 mmHg";
  if(hay.includes("weight"))return "71.4 kg";
  if(hay.includes("pulse")||hay.includes("heart"))return "76 bpm";
  return "13.8 g/dL (Ref: 12.0–16.0)";
 }
 if(field.type==="identifier"){
  if(hay.includes("mrn")||hay.includes("patient")||hay.includes("hospital"))return "MRN-2026-04182";
  if(hay.includes("visit")||hay.includes("encounter"))return "ENC-2026-11904";
  if(hay.includes("accession")||hay.includes("specimen"))return "LAB7K9M3P2Q4R";
  return "DOC-2026-00841";
 }
 if(hay.includes("patient")||hay.includes("name"))return "Amadou Bello (M · 42y)";
 if(hay.includes("doctor")||hay.includes("clinician")||hay.includes("author")||hay.includes("prescriber"))return "Dr. Nadine Eyenga (MD · Internal Medicine)";
 if(hay.includes("ward")||hay.includes("department")||hay.includes("unit")||hay.includes("clinic"))return lang==="fr"?"Médecine Interne · Unité B":"Internal Medicine · Ward B";
 if(hay.includes("allerg"))return lang==="fr"?"Pénicilline (Éruption cutanée sévère)":"Penicillin (Severe rash — documented)";
 if(hay.includes("diagnos"))return lang==="fr"?"Hypertension essentielle (I10) — Stable":"Essential hypertension (I10) — Stable";
 if(hay.includes("address"))return "Rue Joffre, Akwa, Douala";
 if(field.type==="textarea")return lang==="fr"
  ?"Évolution clinique favorable sous traitement standard. Constantes stables ; suivi ambulatoire programmé à 14 jours avec contrôle biologique complet."
  :"Clinically stable on current regimen. Vitals within normal limits; outpatient follow-up scheduled in 14 days with repeat metabolic panel.";
 return lang==="fr"?"Exemple vérifié (Spécimen clinique)":"Verified clinical specimen entry";
}

/** An invented value for one cell of a sample table, chosen by the words of the column. */
function sampleCellFor(column:string,rowIndex:number,lang:Lang):string{
 const c=column.toLowerCase();
 if(c.includes("date")||c.includes("time"))return rowIndex===0?"2026-12-08 09:15":"2026-12-08 09:40";
 if(c.includes("drug")||c.includes("med")||c.includes("item")||c.includes("test")||c.includes("analyte"))
  return rowIndex===0?"Amlodipine 5 mg Tab":"Complete Blood Count (CBC)";
 if(c.includes("dose")||c.includes("qty")||c.includes("result")||c.includes("value"))return rowIndex===0?"1 tablet PO":"13.8 g/dL";
 if(c.includes("freq")||c.includes("route")||c.includes("range")||c.includes("unit"))return rowIndex===0?"Once daily (OD)":"12.0–16.0 g/dL";
 if(c.includes("status")||c.includes("flag"))return rowIndex===0?(lang==="fr"?"Validé":"Verified"):(lang==="fr"?"Normal":"Normal");
 if(c.includes("amount")||c.includes("price")||c.includes("total"))return rowIndex===0?"6,500 XAF":"12,000 XAF";
 return rowIndex===0?(lang==="fr"?"Ligne 1":"Entry 1"):(lang==="fr"?"Ligne 2":"Entry 2");
}

/** One field of the paper. A table of more than six columns is drawn as cards, because it would not fit the paper's width. */
function DocumentCell({field,lang,sampleFilled}:{field:DocumentField;lang:Lang;sampleFilled:boolean}):ReactNode{
 const L=pick(lang),label=lang==="fr"?frenchText(field.label)??field.label:field.label;
 if(field.type==="table"){
  const columns=field.columns??[];
  if(columns.length>6)return <div className="syn-doc-complex-lineitems" role="group" aria-label={label+L(" item fields"," : rubriques")}>
    <p>{label} — {sampleFilled?L("sample structured line item","ligne structurée d'exemple"):L("unissued blank line item","ligne vierge non délivrée")}</p>
    {[0].map(row=><section key={row} className="syn-doc-lineitem-card" aria-label={L("Line item ","Ligne ")+(row+1)}>
      {columns.map((column,i)=><div key={i}><strong><PrintText text={column} locale={lang}/></strong><span>{sampleFilled?sampleCellFor(column,row,lang):"—"}</span></div>)}
    </section>)}
    <small>{L("The full medication/dose line must remain together; validated source values and units are required.","La ligne complète du médicament et de la dose doit rester groupée ; des valeurs et unités sources validées sont requises.")}</small>
   </div>;
  return <div className="syn-doc-table-wrap"><table className="syn-doc-table"><caption>{label} — {sampleFilled?L("sample structured table","tableau structuré d'exemple"):L("blank structured table","tableau structuré vierge")}</caption><thead><tr>{columns.map((col,i)=><th scope="col" key={i}><PrintText text={col} locale={lang}/></th>)}</tr></thead><tbody>{[0,1].map(i=><tr key={i}>{columns.map((col,j)=><td key={j}><span className={sampleFilled?"syn-doc-filled-cell":"syn-doc-empty-cell"} aria-label={sampleFilled?undefined:L("Blank field","Champ vide")}>{sampleFilled?sampleCellFor(col,i,lang):"—"}</span></td>)}</tr>)}</tbody></table></div>;
 }
 if(field.type==="textarea"){
  if(sampleFilled)return <div className="syn-doc-filled-multiline">{sampleValueFor(field,lang)}</div>;
  return <div className="syn-doc-blank-multiline" aria-label={L("Blank field: ","Champ vide : ")+label}><span>{L("Not entered — approved content required","Non saisi — contenu approuvé requis")}</span><span/><span/></div>;
 }
 if(sampleFilled)return <div className="syn-doc-filled">{sampleValueFor(field,lang)}</div>;
 return <div className="syn-doc-blank" aria-label={L("Blank field: ","Champ vide : ")+label}><span>—</span>{field.type==="money"&&<small>{L("Currency / tax rules: pending configuration","Devise et taxes : configuration en attente")}</small>}{field.type==="measurement"&&<small>{L("Unit and clinical validity: pending approval","Unité et validité clinique : approbation en attente")}</small>}</div>;
}
function FormSections({template,lang,sampleFilled}:{template:DocumentTemplate;lang:Lang;sampleFilled:boolean}){
 return <div className="syn-doc-sections">{template.sections.map((section,i)=><section className="syn-doc-section" key={section.id} id={"doc-section-"+section.id} aria-labelledby={"doc-section-heading-"+i}>
  <h2 id={"doc-section-heading-"+i}><span>{String(i+1).padStart(2,"0")}</span><PrintText text={section.title} locale={lang}/></h2>
  <div className="syn-doc-field-grid">{section.fields.map(field=><div key={field.id} data-document-field={field.id} className={"syn-doc-field"+(field.type==="table"||field.type==="textarea"?" is-wide":"")}><div className="syn-doc-field-label"><PrintText text={field.label} locale={lang}/></div><DocumentCell field={field} lang={lang} sampleFilled={sampleFilled && section.id!=="labRequest" && section.id!=="imagingRequest"}/></div>)}</div>
 </section>)}</div>;
}
/**
 * The notice that this sheet is a sample or a blank and not an issued document, with the extra lines its kind needs (consent, laboratory,
 * prescription, billing).
 */
function SafetyNotice({template,lang,sampleFilled}:{template:DocumentTemplate;lang:Lang;sampleFilled:boolean}){
 const L=pick(lang);
 const consent=template.groupKeys.includes("consent");
 const lab=template.groupKeys.includes("labResults")||template.groupKeys.includes("microbiology")||template.groupKeys.includes("pathology");
 const prescription=template.groupKeys.includes("prescription")||template.groupKeys.includes("medAdministration");
 const billing=template.groupKeys.includes("financeLines")||template.groupKeys.includes("payment");
 return <div className="syn-doc-safety">
  <strong>{sampleFilled?L("SAMPLE PREVIEW — NOT ISSUED","APERÇU AVEC DONNÉES D'EXEMPLE — NON DÉLIVRÉ"):L("BLANK SAMPLE TEMPLATE — NOT ISSUED OR VALID","MODÈLE VIERGE — NON DÉLIVRÉ NI VALIDE")}</strong>
  <p>{sampleFilled
   ?L("Showing example values to verify typography, table layout, and print alignment. Switch to Blank Template for unpopulated form review. Do not use for real patient care.","Affiche des valeurs d’exemple pour vérifier la typographie et l'alignement d'impression. Passez en Modèle vierge pour l'examen sans données. Ne pas utiliser pour des soins réels.")
   :L("This is a blank sample. No values, author signatures, medical orders, test results, payments or consent have been recorded. Do not use for real patient care or financial transactions.","Spécimen de présentation volontairement vierge et non authentifié. Aucune valeur, signature, prescription, résultat, paiement ou consentement n'est enregistré. Ne pas utiliser pour des soins réels ni des opérations financières.")}</p>
  {consent&&<p><strong>{L("Consent safeguard:","Protection du consentement :")}</strong> {L("The procedure-specific information, material risks, benefits, alternatives, capacity, interpreter, refusal rights and legal wording must be approved by the facility and discussed by an authorized practitioner. This empty form does not establish consent.","L'information propre à l'acte, les risques, bénéfices, alternatives, la capacité, l'interprète, le droit de refus et les mentions légales doivent être approuvés par l'établissement et expliqués par un praticien habilité. Ce formulaire vide n'établit aucun consentement.")}</p>}
  {lab&&<p><strong>{L("Diagnostic safeguard:","Protection diagnostique :")}</strong> {L("Units, methods, specimen source, reference intervals, result flags, critical value handling and licensed release/signature must be verified by the responsible laboratory before any result is issued.","Unités, méthodes, origine du prélèvement, valeurs de référence, alertes, gestion des valeurs critiques et validation signée doivent être vérifiées par le laboratoire responsable avant toute délivrance.")}</p>}
  {prescription&&<p><strong>{L("Medication safeguard:","Protection médicamenteuse :")}</strong> {L("Medication details, dosing, route, frequency, duration, allergy screening, clinical checks and prescriber authorization must come from current reviewed clinical records. Blank lines are not orders.","Médicament, posologie, voie, fréquence, durée, allergies, contrôles cliniques et autorisation du prescripteur doivent venir de dossiers cliniques à jour et relus. Les lignes vierges ne sont pas des prescriptions.")}</p>}
  {billing&&<p><strong>{L("Financial safeguard:","Protection financière :")}</strong> {L("Prices, taxes, legal numbering, settlement status and currency must come from authorized finance services and locally reviewed fiscal rules. This specimen is not a receipt or tax invoice.","Prix, taxes, numérotation légale, état du règlement et devise doivent venir des services financiers autorisés et des règles fiscales revues localement. Ce spécimen n'est ni un reçu ni une facture.")}</p>}
 </div>;
}
/** The preview of one template, blank or filled with sample values, in English or French on the hospital's letterhead. It issues nothing. */
export function DocumentRenderer({template}:{template:DocumentTemplate}){
 const [expanded,setExpanded]=useState(false);
 const [sampleFilled,setSampleFilled]=useState(true);
 const [lang,setLang]=useShellLanguage(),L=pick(lang),hospital=usePrintLetterhead(lang),paper=paperOf(template.media);
 // Most templates of the catalogue carry the English title in titleFr: that is no translation, so the reviewed print translation is used.
 const ownFr=template.titleFr?.trim(),titleFr=(ownFr&&ownFr!==template.title?ownFr:frenchText(template.title))??undefined;
 const title=lang==="fr"?titleFr??template.title:template.title;
 const titleNode=lang==="fr"&&titleFr?titleFr:<PrintText text={template.title} locale={lang}/>;
 const own=(s:string)=>lang==="fr"?frenchText(s)??s:s;
 /** The template on the hospital's paper, blank or with the sample values, marked as a sample on every page. */
 const samplePaper=()=>proofPaper({id:template.canonicalPrintCode??template.id,title,lang,media:template.media,status:sampleFilled?L("SAMPLE PREVIEW","APERÇU EXEMPLE"):L("UNISSUED SAMPLE","MODÈLE NON DÉLIVRÉ"),
  number:sampleFilled?"DOC-2026-00841":null,meta:[["Version",L("Template 1","Modèle 1")],...(formReference(template.id)?[[L("Form reference","Référence du formulaire"),formReference(template.id)] as [string,string]]:[])],
  warnings:[L("SAMPLE · UNISSUED · NO REAL PATIENT DATA · NOT VALID FOR CLINICAL OR FINANCIAL USE","MODÈLE · NON DÉLIVRÉ · AUCUNE DONNÉE PATIENT RÉELLE · NON VALABLE POUR UN USAGE CLINIQUE OU FINANCIER")],
  sections:[...proofSections(template.sections.map(s=>{
    const filled=sampleFilled&&s.id!=="labRequest"&&s.id!=="imagingRequest";
    return {title:own(s.title),fields:s.fields.map(f=>f.type==="table"?{label:own(f.label),columns:(f.columns??[]).map(own),rows:filled?[0,1].map(row=>(f.columns??[]).map(c=>sampleCellFor(c,row,lang))):undefined}:{label:own(f.label),value:filled?sampleValueFor(f,lang):null})};
   })),...sectionsFrom(<><SafetyNotice template={template} lang={lang} sampleFilled={sampleFilled}/><DocumentQrCode templateId={template.canonicalPrintCode??template.id} title={title} mode="sample" locale={lang}/></>).sections],
  signs:[{label:L("Verified sign-off","Signature vérifiée"),hint:L("Not signed.","Non signé.")}]});
 const print=()=>printDocument(samplePaper(),lang);
 return <div className="syn-doc-app" lang={lang}><PagePaper make={samplePaper} lang={lang}/>
  <a href="#syn-doc-paper" className="syn-doc-skip">{L("Skip to document","Aller au document")}</a>
  <div className="syn-doc-toolbar" aria-label={L("Template preview controls","Commandes de l'aperçu")}>
   <div><Link href="/documents"><ArrowLeft className="icon-md" aria-hidden="true"/>{L("All document templates","Tous les modèles")}</Link><span aria-hidden="true"> / </span><strong>{titleNode}</strong></div>
   <div className="syn-doc-toolbar-actions">
    <button type="button" className="button-secondary" aria-pressed={sampleFilled} data-doc-sample-toggle="true" onClick={()=>setSampleFilled(v=>!v)}>
     <FileCheck2 aria-hidden="true"/>
     {sampleFilled?L("Switch to Blank Template","Passer en modèle vierge"):L("Preview with Sample Data","Aperçu avec données d'exemple")}
    </button>
    <button type="button" className="button-secondary" onClick={()=>setLang(lang==="en"?"fr":"en")}><Languages aria-hidden="true"/>{L("Français","English")}</button>
    <button type="button" className="button-secondary" onClick={()=>setExpanded(true)} aria-haspopup="dialog" aria-expanded={expanded}><FileSearch aria-hidden="true"/>{L("About this template","À propos de ce modèle")}</button>
    <button type="button" className="button-primary" aria-haspopup="dialog" onClick={print}><Printer aria-hidden="true"/>{sampleFilled?L("Print sample preview","Imprimer l'aperçu"):L("Print blank sample","Imprimer le modèle vierge")}</button>
   </div>
  </div>
  <InFrontDialog open={expanded} onClose={()=>setExpanded(false)} title={L("About this template","À propos de ce modèle")} icon={FileSearch} lang={lang==="fr"?"fr":"en"} initialFocus="close">
  <section className="syn-doc-meta" aria-label={L("About this template","À propos de ce modèle")}><dl>
    {formReference(template.id)&&<div><dt>{L("Form reference","Référence du formulaire")}</dt><dd>{formReference(template.id)}</dd></div>}
    <div><dt>{L("Hospital area","Domaine de l'hôpital")}</dt><dd>{moduleLabel(template.module,lang)}</dd></div>
    <div><dt>{L("Paper or print size","Papier ou format d'impression")}</dt><dd>{requiredLabels[template.media]?.[lang==="fr"?1:0]??template.media}</dd></div>
    <div><dt>{L("Printer check","Contrôle de l'imprimante")}</dt><dd>{L("To be checked on each printer before use","À vérifier sur chaque imprimante avant usage")}</dd></div>
    <div><dt>{L("Language","Langue")}</dt><dd>{L("Bilingual EN / FR clinical template","Modèle clinique bilingue EN / FR")}</dd></div>
    <div><dt>{L("Use","Usage")}</dt><dd>{L("Sample only. A real document cannot be issued from here.","Exemple uniquement. Aucun document réel ne peut être délivré ici.")}</dd></div>
    <div><dt>{L("Keeping and sharing","Conservation et partage")}</dt><dd>{L("The hospital must set how long it is kept and who may receive it.","L'hôpital doit fixer la durée de conservation et les destinataires autorisés.")}</dd></div>
   </dl>
   <p>{L("Every sheet carries a code that identifies the template. Signatures are added only when the document is issued from a patient record.","Chaque feuille porte un code qui identifie le modèle. Les signatures ne sont ajoutées que lorsque le document est délivré depuis un dossier patient.")}</p>
  </section>
  </InFrontDialog>
  <main id="syn-doc-paper" className="syn-doc-paper mc-lh-paper print-marked" data-template-id={template.id} data-intended-media={template.media} aria-label={title+L(" printable sample"," : modèle imprimable")}>
   <PrintMark id={template.id} title={template.title} titleFr={titleFr} locale={lang}/>
   <PrintWatermark model={hospital}/>
   {/* Universal letterhead (owner's drawing): hospital identity from the M29 profile and M31 branding only, never a sample hospital. */}
   <PrintLetterhead model={hospital} paper={paper} lang={lang}/>
   <div className="syn-doc-sample-ribbon">{L("SAMPLE · UNISSUED · NO REAL PATIENT DATA · NOT VALID FOR CLINICAL OR FINANCIAL USE","MODÈLE · NON DÉLIVRÉ · AUCUNE DONNÉE PATIENT RÉELLE · NON VALABLE POUR UN USAGE CLINIQUE OU FINANCIER")}</div>
   <div className="syn-doc-heading">
    <div><h1>{titleNode}</h1><p>{L("Structured institutional clinical template with official Medicuria seal for hospital review and printing.","Modèle clinique institutionnel avec sceau officiel Medicuria pour relecture hospitalière et impression.")}</p></div>
    <div className="syn-doc-issue-box">
     <div><span>{L("Status","Statut")}</span><strong>{sampleFilled?L("SAMPLE PREVIEW","APERÇU EXEMPLE"):L("UNISSUED SAMPLE","MODÈLE NON DÉLIVRÉ")}</strong></div>
     <div><span>{L("Document No.","N° de document")}</span><strong>{sampleFilled?"DOC-2026-00841":L("Not assigned","Non attribué")}</strong></div>
     <div><span>Version</span><strong>{L("Template 1","Modèle 1")}</strong></div>
     <div><span>{L("Issue time","Date de délivrance")}</span><strong>{sampleFilled?"2026-12-08 09:40":L("Not issued","Non délivré")}</strong></div>
    </div>
   </div>
   <SafetyNotice template={template} lang={lang} sampleFilled={sampleFilled}/>
   <FormSections template={template} lang={lang} sampleFilled={sampleFilled}/>
   <footer className="syn-doc-sheet-footer">
    <div className="syn-doc-footer-verify">
     <div className="syn-doc-authority"><strong>{L("Verified sign-off","Signature vérifiée")}</strong><p>{L("Not signed. The author, their role and the hospital are added only when the document is issued from an approved record.","Non signé. L'auteur, sa fonction et l'hôpital ne sont ajoutés que lorsque le document est délivré depuis un dossier approuvé.")}</p></div>
     <DocumentQrCode templateId={template.canonicalPrintCode??template.id} title={title} mode="sample" locale={lang} compact={template.media==="receipt"||template.media==="label"||template.media==="card"}/>
    </div>
    <div className="syn-doc-footer-row"><span>Medicuria{formReference(template.id)&&" · "+formReference(template.id)} · {L("SAMPLE ONLY","MODÈLE UNIQUEMENT")}</span><span>{L("Retention: to be set by the hospital","Conservation : à fixer par l'hôpital")}</span><span>{L("Printable sample, not an issued document","Modèle imprimable, non délivré")}</span></div>
   </footer>
   <PrintFooter model={hospital} paper={paper} lang={lang}/>
  </main>
  <nav className="syn-doc-outside-nav" aria-label={L("Document navigation","Navigation des documents")}><Link href="/documents"><ArrowLeft className="icon-md" aria-hidden="true"/>{L("All document templates","Tous les modèles")}</Link>{PROTOTYPE_CATALOG_LINKS&&<Link href="/ui/catalog/workflows"><Workflow className="icon-md" aria-hidden="true"/>{L("Hospital workflow maps","Parcours hospitaliers")}</Link>}</nav>
 </div>;
}
