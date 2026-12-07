"use client";
import {ArrowLeft,Blocks,FileSearch,Languages,Printer,Workflow} from "lucide-react";
import {useState} from "react";
import Link from "next/link";
import {moduleLabel,formReference} from "../../lib/app-shell/workforce-routes.mjs";
import type {ReactNode} from "react";
import {DOCUMENT_RELEASE} from "./document-runtime.mjs";
import {PrintMark,PrintText,frenchText} from "../../components/print-marks/PrintMark";
import {DocumentQrCode} from "../../components/print-marks/DocumentQrCode";
import {useLetterhead} from "../../components/print-bound/useLetterhead";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import "./document-print.css";

export type DocumentField={id:string;label:string;type:"table"|"text"|"identifier"|"money"|"date"|"datetime"|"measurement"|"textarea"|"tel"|"email";required:string;source:string;recordValue:boolean;columns?:string[]|null};
export type DocumentSection={id:string;title:string;fields:DocumentField[]};
export type DocumentTemplate={
 id:string;module:string;title:string;media:string;canonicalPrintCode:string|null;groupKeys:string[];audience:string;
 mediaPolicy:string;release:{mode:string;clinical:string;legal:string;signatures:string;retention:string;authorization:string;dataSource:string};
 language:{primary:string;secondary:string;translationStatus:string};
 sections:DocumentSection[];
};

type Lang="en"|"fr";
const pick=(lang:Lang)=>(en:string,fr:string)=>lang==="fr"?fr:en;
const requiredLabels:Record<string,readonly [string,string]>={a4:["A4 form","Formulaire A4"],a5:["A5 intended (A4 sample)","Prévu en A5 (épreuve A4)"],receipt:["Thermal receipt intended (A4 sample)","Prévu en ticket thermique (épreuve A4)"],label:["Printer label intended (A4 sample)","Prévu en étiquette (épreuve A4)"],card:["Identity card intended (A4 sample)","Prévu en carte d'identité (épreuve A4)"]};
function DocumentCell({field,lang}:{field:DocumentField;lang:Lang}):ReactNode{
 const L=pick(lang),label=lang==="fr"?frenchText(field.label)??field.label:field.label;
 if(field.type==="table"){
  const columns=field.columns??[];
  if(columns.length>6)return <div className="syn-doc-complex-lineitems" role="group" aria-label={label+L(" blank item fields"," : rubriques vierges")}>
    <p>{label} — {L("unissued blank line item","ligne vierge non délivrée")}</p>
    {[0].map(row=><section key={row} className="syn-doc-lineitem-card" aria-label={L("Blank line item ","Ligne vierge ")+(row+1)}>
      {columns.map((column,i)=><div key={i}><strong><PrintText text={column} locale={lang}/></strong><span>—</span></div>)}
    </section>)}
    <small>{L("The full medication/dose line must remain together; validated source values and units are required.","La ligne complète du médicament et de la dose doit rester groupée ; des valeurs et unités sources validées sont requises.")}</small>
   </div>;
  return <div className="syn-doc-table-wrap"><table className="syn-doc-table"><caption>{label} — {L("blank structured table","tableau structuré vierge")}</caption><thead><tr>{columns.map((col,i)=><th scope="col" key={i}><PrintText text={col} locale={lang}/></th>)}</tr></thead><tbody>{[0,1].map(i=><tr key={i}>{columns.map((_,j)=><td key={j}><span className="syn-doc-empty-cell" aria-label={L("Blank field","Champ vide")}>—</span></td>)}</tr>)}</tbody></table></div>;
 }
 if(field.type==="textarea")return <div className="syn-doc-blank-multiline" aria-label={L("Blank field: ","Champ vide : ")+label}><span>{L("Not entered — approved content required","Non saisi — contenu approuvé requis")}</span><span/><span/></div>;
 return <div className="syn-doc-blank" aria-label={L("Blank field: ","Champ vide : ")+label}><span>—</span>{field.type==="money"&&<small>{L("Currency / tax rules: pending configuration","Devise et taxes : configuration en attente")}</small>}{field.type==="measurement"&&<small>{L("Unit and clinical validity: pending approval","Unité et validité clinique : approbation en attente")}</small>}</div>;
}
function FormSections({template,lang}:{template:DocumentTemplate;lang:Lang}){
 return <div className="syn-doc-sections">{template.sections.map((section,i)=><section className="syn-doc-section" key={section.id} id={"doc-section-"+section.id} aria-labelledby={"doc-section-heading-"+i}>
  <h2 id={"doc-section-heading-"+i}><span>{String(i+1).padStart(2,"0")}</span><PrintText text={section.title} locale={lang}/></h2>
  <div className="syn-doc-field-grid">{section.fields.map(field=><div key={field.id} data-document-field={field.id} className={"syn-doc-field"+(field.type==="table"||field.type==="textarea"?" is-wide":"")}><div className="syn-doc-field-label"><PrintText text={field.label} locale={lang}/></div><DocumentCell field={field} lang={lang}/></div>)}</div>
 </section>)}</div>;
}
function SafetyNotice({template,lang}:{template:DocumentTemplate;lang:Lang}){
 const L=pick(lang);
 const consent=template.groupKeys.includes("consent");
 const lab=template.groupKeys.includes("labResults")||template.groupKeys.includes("microbiology")||template.groupKeys.includes("pathology");
 const prescription=template.groupKeys.includes("prescription")||template.groupKeys.includes("medAdministration");
 const billing=template.groupKeys.includes("financeLines")||template.groupKeys.includes("payment");
 return <div className="syn-doc-safety">
  <strong>{L("SAMPLE TEMPLATE — NOT ISSUED OR VALID","MODÈLE — NON DÉLIVRÉ NI VALIDE")}</strong>
  <p>{L("This is an intentionally blank, unauthenticated design specimen. No values, author signatures, medical orders, test results, payments or consent have been recorded. Do not use for real patient care or financial transactions.","Spécimen de présentation volontairement vierge et non authentifié. Aucune valeur, signature, prescription, résultat, paiement ou consentement n'est enregistré. Ne pas utiliser pour des soins réels ni des opérations financières.")}</p>
  {consent&&<p><strong>{L("Consent safeguard:","Protection du consentement :")}</strong> {L("The procedure-specific information, material risks, benefits, alternatives, capacity, interpreter, refusal rights and legal wording must be approved by the facility and discussed by an authorized practitioner. This empty form does not establish consent.","L'information propre à l'acte, les risques, bénéfices, alternatives, la capacité, l'interprète, le droit de refus et les mentions légales doivent être approuvés par l'établissement et expliqués par un praticien habilité. Ce formulaire vide n'établit aucun consentement.")}</p>}
  {lab&&<p><strong>{L("Diagnostic safeguard:","Protection diagnostique :")}</strong> {L("Units, methods, specimen source, reference intervals, result flags, critical value handling and licensed release/signature must be verified by the responsible laboratory before any result is issued.","Unités, méthodes, origine du prélèvement, valeurs de référence, alertes, gestion des valeurs critiques et validation signée doivent être vérifiées par le laboratoire responsable avant toute délivrance.")}</p>}
  {prescription&&<p><strong>{L("Medication safeguard:","Protection médicamenteuse :")}</strong> {L("Medication details, dosing, route, frequency, duration, allergy screening, clinical checks and prescriber authorization must come from current reviewed clinical records. Blank lines are not orders.","Médicament, posologie, voie, fréquence, durée, allergies, contrôles cliniques et autorisation du prescripteur doivent venir de dossiers cliniques à jour et relus. Les lignes vierges ne sont pas des prescriptions.")}</p>}
  {billing&&<p><strong>{L("Financial safeguard:","Protection financière :")}</strong> {L("Prices, taxes, legal numbering, settlement status and currency must come from authorized finance services and locally reviewed fiscal rules. This specimen is not a receipt or tax invoice.","Prix, taxes, numérotation légale, état du règlement et devise doivent venir des services financiers autorisés et des règles fiscales revues localement. Ce spécimen n'est ni un reçu ni une facture.")}</p>}
 </div>;
}
export function DocumentRenderer({template}:{template:DocumentTemplate}){
 const [expanded,setExpanded]=useState(false);
 const [lang,setLang]=useShellLanguage(),L=pick(lang),hospital=useLetterhead(lang);
 const title=lang==="fr"?frenchText(template.title)??template.title:template.title;
 return <div className="syn-doc-app" lang={lang}>
  <a href="#syn-doc-paper" className="syn-doc-skip">{L("Skip to document","Aller au document")}</a>
  <div className="syn-doc-toolbar" aria-label={L("Template preview controls","Commandes de l'aperçu")}>
   <div><Link href="/documents"><ArrowLeft className="icon-md" aria-hidden="true"/>{L("All document templates","Tous les modèles")}</Link><span aria-hidden="true"> / </span><strong><PrintText text={template.title} locale={lang}/></strong></div>
   <div className="syn-doc-toolbar-actions">
    <button type="button" onClick={()=>setLang(lang==="en"?"fr":"en")}><Languages aria-hidden="true"/>{L("Français","English")}</button>
    <button type="button" onClick={()=>setExpanded(v=>!v)} aria-expanded={expanded}><FileSearch aria-hidden="true"/>{expanded?L("Hide specification","Masquer la fiche"):L("Template specification","Fiche du modèle")}</button>
    <button type="button" className="syn-doc-print-btn" onClick={()=>window.print()}><Printer aria-hidden="true"/>{L("Print blank SAMPLE / Save PDF","Imprimer le MODÈLE vierge / PDF")}</button>
   </div>
  </div>
  {expanded&&<section className="syn-doc-meta" aria-label={L("Template status and source","Statut et source du modèle")}>
   <h2>{L("Template specification","Fiche du modèle")}</h2><dl>
    {formReference(template.id)&&<div><dt>{L("Template ID","Code du modèle")}</dt><dd>{formReference(template.id)}</dd></div>}
    <div><dt>{L("Module / owner","Module / responsable")}</dt><dd>{moduleLabel(template.module,lang)} · {L("policy owner pending assignment","responsable de la règle à désigner")}</dd></div>
    <div><dt>{L("Intended media","Support prévu")}</dt><dd>{requiredLabels[template.media]?.[lang==="fr"?1:0]??template.media}</dd></div>
    <div><dt>{L("Media calibration","Réglage du support")}</dt><dd>{L("To be checked on each printer before use","À vérifier sur chaque imprimante avant usage")}</dd></div>
    <div><dt>{L("Language","Langue")}</dt><dd>{L("French is a draft awaiting approval","Français provisoire en attente d'approbation")}</dd></div>
    <div><dt>{L("Generation rights","Droits de génération")}</dt><dd>{L("Sample only · real issuance prohibited","Modèle uniquement · délivrance réelle interdite")}</dd></div>
    <div><dt>{L("Retention and disclosure","Conservation et divulgation")}</dt><dd>{L("Retention rule required · server authorization required","Règle de conservation requise · autorisation du serveur requise")}</dd></div>
   </dl>
   <p>{L("A template verification QR code is embedded on every sheet to identify template code and provenance; live digital signatures and record-bound verification hashes are attached automatically when issued from a clinical record.","Un code QR de vérification est intégré sur chaque feuille pour identifier le modèle et sa provenance ; les signatures numériques et empreintes liées au dossier sont attachées automatiquement lors de la délivrance.")}</p>
  </section>}
  <main id="syn-doc-paper" className="syn-doc-paper print-marked" data-template-id={template.id} data-intended-media={template.media} aria-label={title+L(" blank printable sample"," : modèle vierge imprimable")}>
   <PrintMark id={template.id} title={template.title} locale={lang}/>
   <header className="syn-doc-letterhead">
    <div className="syn-doc-brand">{hospital.logo&&<img src={hospital.logo} alt="" className="syn-doc-logo"/>}<strong>Medicuria</strong><small>Africa medical intelligence synchronized.</small></div>
    <div className="syn-doc-facility">
     <strong>{hospital.name??L("[Hospital / Facility — Not configured]","[Établissement — non configuré]")}</strong>
     {hospital.lines.length?hospital.lines.map((line,i)=><span key={i}>{line}</span>):<span>{L("[Address · Telephone — not configured]","[Adresse · Téléphone — non configurés]")}</span>}
    </div>
   </header>
   <div className="syn-doc-sample-ribbon">{L("SAMPLE · UNISSUED · NO PATIENT DATA · NOT VALID FOR CLINICAL OR FINANCIAL USE","MODÈLE · NON DÉLIVRÉ · AUCUNE DONNÉE PATIENT · NON VALABLE POUR UN USAGE CLINIQUE OU FINANCIER")}</div>
   <div className="syn-doc-heading">
    <div><p className="syn-doc-kicker">{moduleLabel(template.module,lang)} · {template.canonicalPrintCode?L("Canonical output","Document de référence"):L("Supplementary candidate","Modèle complémentaire proposé")}{formReference(template.id)&&" · "+formReference(template.id)}</p><h1><PrintText text={template.title} locale={lang}/></h1><p>{L("Structured blank template for hospital review and printer testing.","Modèle vierge structuré pour relecture par l'hôpital et essais d'impression.")}</p></div>
    <div className="syn-doc-issue-box">
     <div><span>{L("Status","Statut")}</span><strong>{L("UNISSUED SAMPLE","MODÈLE NON DÉLIVRÉ")}</strong></div>
     <div><span>{L("Document No.","N° de document")}</span><strong>{L("Not assigned","Non attribué")}</strong></div>
     <div><span>Version</span><strong>{L("Template v1 / Source pending","Modèle v1 / source en attente")}</strong></div>
     <div><span>{L("Issue time","Date de délivrance")}</span><strong>{L("Not issued","Non délivré")}</strong></div>
    </div>
   </div>
   <SafetyNotice template={template} lang={lang}/>
   <FormSections template={template} lang={lang}/>
   <footer className="syn-doc-sheet-footer">
    <div className="syn-doc-footer-verify">
     <div className="syn-doc-authority"><strong>{L("Verified sign-off","Signature vérifiée")}</strong><p>{L("Not signed. Author, credentials, organization, effective source revision and cryptographic evidence must be provided by an authorized backend service.","Non signé. L'auteur, ses titres, l'organisation, la révision source et la preuve cryptographique doivent être fournis par un service autorisé.")}</p></div>
     <DocumentQrCode templateId={template.canonicalPrintCode??template.id} title={title} mode="sample" locale={lang} compact={template.media==="receipt"||template.media==="label"||template.media==="card"}/>
    </div>
    <div className="syn-doc-footer-row"><span>Medicuria{formReference(template.id)&&" · "+formReference(template.id)} · {L("SAMPLE ONLY","MODÈLE UNIQUEMENT")}</span><span>{L("Retention: facility policy pending","Conservation : règle de l'établissement en attente")}</span><span>{L("Printable sample, not an issued document","Modèle imprimable, non délivré")}</span></div>
   </footer>
   {hospital.footer&&<p className="syn-doc-hospital-footer">{hospital.footer}</p>}
  </main>
  <nav className="syn-doc-outside-nav" aria-label={L("Document navigation","Navigation des documents")}><Link href="/documents"><ArrowLeft className="icon-md" aria-hidden="true"/>{L("Back to full library","Retour à la bibliothèque")}</Link><Link href="/ui/catalog/components"><Blocks className="icon-md" aria-hidden="true"/>{L("Shared components","Composants partagés")}</Link><Link href="/ui/catalog/workflows"><Workflow className="icon-md" aria-hidden="true"/>{L("Hospital workflow maps","Parcours hospitaliers")}</Link></nav>
 </div>;
}
