/** M18 (DOC-M18-01..06) read-only document renderers: pure helpers. No patient data, no issuance.
 * Structure comes from the hospital template catalog; wording from document-text.json (empty by default);
 * release is decided by the printable issuance gate, which can never return allowed:true from the UI. */
import texts from "./document-text.json";
import {checkPrintGate,type PrintEligibilityInput} from "../../app/ui/printables/issuance-gate";

export type Locale="en"|"fr";
export const M18_DOC_IDS=["DOC-M18-01","DOC-M18-02","DOC-M18-03","DOC-M18-04","DOC-M18-05","DOC-M18-06"] as const;
export type M18DocId=(typeof M18_DOC_IDS)[number];

export function isM18DocId(id:string):id is M18DocId{return (M18_DOC_IDS as readonly string[]).includes(id);}
export function parseLocale(v:string|string[]|undefined):Locale{return v==="fr"?"fr":"en";}
/** Configured text for a document and locale; "" when not configured (the default). Control characters stripped. */
export function configuredText(id:string,locale:Locale,part:"intro"|"footer"):string{
 const e=(texts as Record<string,unknown>)[id];
 if(!e||typeof e!=="object")return "";
 const v=(e as Record<string,unknown>)[part+(locale==="fr"?"Fr":"En")];
 return typeof v==="string"?[...v].filter(c=>c.charCodeAt(0)>=32||c==="\n").join("").trim():"";
}
export const NO_PRINT_EVIDENCE:PrintEligibilityInput={
 authenticated:false,tenantVerified:false,facilityVerified:false,resourceAuthorized:false,permittedDisclosure:false,
 currentServerVersion:false,sourceImmutable:false,templateVersionApproved:false,authorVerified:false,signerVerified:false,
 independentReviewCompleted:false,retentionPolicyResolved:false,clinicalApproval:false,jurisdictionVerified:false,
 qualityControlVerified:false,auditOutboxCommitted:false,serverIssueReceiptVerified:false,patientContextVerified:false,
 secondIdentifierChecked:false,paymentLedgerReconciled:false,prescriptionSafetyVerified:false,resultValidationCompleted:false,
 barcodePrinterValidated:false,nonceReplayProtected:false};
/** Release gate. The renderer has no evidence source, so every flag is false: always blocked. */
export function m18ReleaseGate(_id:M18DocId){
 return checkPrintGate({kind:"portal-document",context:"patient",status:"SAMPLE_ONLY"},NO_PRINT_EVIDENCE);
}
export const DOC_STRINGS:Record<Locale,Record<string,string>>={
 en:{title:"Patient portal documents",sample:"SAMPLE TEMPLATE - NOT ISSUED OR VALID",
  readonly:"Read-only blank specimen. It holds no patient data and cannot be issued, signed or sent from this screen.",
  gate:"Release status: blocked",blockers:"Unmet release requirements",
  notConfigured:"No facility-approved wording is configured for this document.",
  back:"All portal documents",portal:"Back to the patient portal",lang:"Language",blank:"blank",
  notFound:"This document is not available."},
 fr:{title:"Documents du portail patient",sample:"MODELE - NON DELIVRE NI VALIDE",
  readonly:"Specimen vierge en lecture seule. Il ne contient aucune donnee patient et ne peut etre ni delivre, ni signe, ni envoye depuis cet ecran.",
  gate:"Statut de delivrance : bloque",blockers:"Conditions de delivrance non remplies",
  notConfigured:"Aucun texte approuve par l'etablissement n'est configure pour ce document.",
  back:"Tous les documents du portail",portal:"Retour au portail patient",lang:"Langue",blank:"vide",
  notFound:"Ce document n'est pas disponible."}
};
