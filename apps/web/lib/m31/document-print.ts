/** M31-S06 document archive and print: bilingual strings and pure helpers (no I/O). Every decision shown here is made by the server. */
export type Locale="en"|"fr";
export type PrintKind="ORIGINAL"|"COPY"|"REPRINT";
export type ArchiveRow={itemId:string;title:string;status:string;itemVersion:number;documentVersion:number|null;language:Locale|null;
 contentDigest:string|null;signatureRef:string|null;signedAt:string|null;
 accessScope:{facilityId:string;readPermission:string;printPermission:string;canPrint:boolean};
 retentionCode:string|null;retentionPeriodMonths:number|null;retentionCodeStatus:string|null;retentionBasisRef:string|null;retentionReviewAt:string|null;
 printCount:number;lastPrintedAt:string|null;printRefusal:string|null};
export type VersionRow={documentVersion:number;disposition:string;language:string|null;contentDigest:string;retentionCode:string|null;recordedAt:string};
export type PrintRow={printId:string;printSequence:number;documentVersion:number;printKind:PrintKind|null;copyNumber:number|null;purpose:string;printedBy:string;printedAt:string};
export type ArchiveDetail=ArchiveRow&{versions:VersionRow[];prints:PrintRow[]};
export type PrintBody={documentVersion:number;expectedVersion:number;printPurpose:string;printKind:PrintKind;commandId:string};
export type PrintRelease={printId:string;itemId:string;documentVersion:number;contentDigest:string;printSequence:number;printKind:PrintKind;copyNumber:number;printedAt:string;html:string};

export const STRINGS:Record<Locale,Record<string,string>>={
 en:{
  documents:"Documents",onlySigned:"Signed documents only",none:"No documents are available.",select:"Select a document.",previous:"Previous page",next:"Next page",
  loading:"Loading authorised details…",unavailable:"Details are unavailable right now. Try again.",retry:"Retry",
  version:"Document version",status:"Status",language:"Language",signature:"Signature reference",signedAt:"Signed",digest:"Content digest",
  access:"Access scope",accessText:"This facility only. Printing requires the print permission.",canPrint:"You may print.",cannotPrint:"You do not have permission to print documents.",
  retention:"Retention",months:"months",reviewAt:"Retention review from",basis:"Basis",printCount:"Prints of this version",lastPrint:"Last printed",
  DOCUMENT_DRAFT:"Draft",DOCUMENT_SIGNED:"Signed",DOCUMENT_AMENDED:"Amended, awaiting signature",SIGNED:"Signed",RESIGNED:"Signed after amendment",AMENDMENT:"Amendment",
  lineage:"Version history",prior:"Previous prints",noPrints:"No prints recorded yet.",recorded:"Recorded",sequence:"Print no.",kind:"Print type",purpose:"Print purpose (required)",purposeHead:"Purpose",by:"Printed by",printedAt:"Printed",
  ORIGINAL:"First print",COPY:"Additional copy",REPRINT:"Reprint (replaces a lost or damaged print)",copyNo:"copy",
  action:"Print authorized document",confirmTitle:"Confirm print",
  confirmBody:"This releases version {v} ({lang}) as: {kind}. The print is permanently recorded under your name and cannot be undone.",
  confirm:"Confirm and print",cancel:"Cancel",busy:"Preparing…",
  done:"Print no. {n} is recorded and the print window was opened.",again:"Open the print window again",frame:"Authorized document",
  renderFailed:"The print is recorded, but the document could not be displayed for printing. Use “Open the print window again”.",
  uncertain:"The answer was not received. The print may already be recorded. Retry the same print: it will not be counted twice.",retrySame:"Retry the same print",
  refused:"This document cannot be printed: ",notDone:"Nothing was printed: ",
  document_not_signed:"no signed version is in force.",document_version_superseded:"that version has been replaced or is being amended.",document_not_printable:"this version has no verified language and rendering record.",
  document_signature_unverified:"no independent signature evidence is on record for this version.",document_signature_revoked:"its signature has been revoked.",
  document_rendition_not_stored:"no authorized copy of its content is stored. It was signed from an external reference.",
  document_print_kind_invalid:"the first print and later prints must be labelled correctly. Review the print type and try again.",
  capability_denied:"you do not have the required permission.",stale_version:"the document changed. Review the refreshed details and try again.",not_found:"the document is not available in this facility.",
  content:"Document content",contentIntro:"Enter the content from the published template. Saving stores the exact document that will be signed and printed.",
  contentDocuments:"Drafts and signed documents",amendIntro:"This document is signed. Saving prepares the amended content only. To put it into force, record the amendment with the reference and digest below, then sign again.",
  save:"Save document draft",saved:"The document content is stored.",stored:"Stored document",storageRef:"Storage reference",contentUncertain:"The answer was not received. Save again without changes to confirm; it will not be saved twice.",contentFailed:"Not saved: ",
  invalid_document_content:"a value does not match the template.",required_document_field_missing:"a required field is empty.",
  document_template_not_published:"the template is not published.",document_template_definition_missing:"the template has no stored definition. Use a template made in the template editor.",document_content_frozen:"the document is awaiting signature and cannot be changed."},
 fr:{
  documents:"Documents",onlySigned:"Documents signés uniquement",none:"Aucun document disponible.",select:"Sélectionnez un document.",previous:"Page précédente",next:"Page suivante",
  loading:"Chargement des détails autorisés…",unavailable:"Les détails sont indisponibles. Réessayez.",retry:"Réessayer",
  version:"Version du document",status:"Statut",language:"Langue",signature:"Référence de signature",signedAt:"Signé le",digest:"Empreinte du contenu",
  access:"Périmètre d'accès",accessText:"Cet établissement uniquement. L'impression exige l'autorisation d'imprimer.",canPrint:"Vous pouvez imprimer.",cannotPrint:"Vous n'avez pas l'autorisation d'imprimer des documents.",
  retention:"Conservation",months:"mois",reviewAt:"Révision de conservation à partir du",basis:"Fondement",printCount:"Impressions de cette version",lastPrint:"Date de la dernière impression",
  DOCUMENT_DRAFT:"Brouillon",DOCUMENT_SIGNED:"Signé",DOCUMENT_AMENDED:"Modifié, en attente de signature",SIGNED:"Signé",RESIGNED:"Signé après modification",AMENDMENT:"Modification",
  lineage:"Historique des versions",prior:"Impressions précédentes",noPrints:"Aucune impression enregistrée.",recorded:"Enregistré le",sequence:"Impression n°",kind:"Type d'impression",purpose:"Motif d'impression (obligatoire)",purposeHead:"Motif",by:"Imprimé par",printedAt:"Imprimé le",
  ORIGINAL:"Premier exemplaire",COPY:"Copie supplémentaire",REPRINT:"Réimpression (remplace un exemplaire perdu ou endommagé)",copyNo:"exemplaire",
  action:"Imprimer le document autorisé",confirmTitle:"Confirmer l'impression",
  confirmBody:"La version {v} ({lang}) sera remise comme : {kind}. Cet événement d'impression est enregistré définitivement à votre nom et ne peut pas être annulé.",
  confirm:"Confirmer et imprimer",cancel:"Annuler",busy:"Préparation…",
  done:"L'impression n° {n} est enregistrée et la fenêtre d'impression a été ouverte.",again:"Rouvrir la fenêtre d'impression",frame:"Document autorisé",
  renderFailed:"L'impression est enregistrée, mais le document n'a pas pu être affiché pour l'impression. Utilisez « Rouvrir la fenêtre d'impression ».",
  uncertain:"La réponse n'a pas été reçue. L'impression est peut-être déjà enregistrée. Relancez la même impression : elle ne sera pas comptée deux fois.",retrySame:"Relancer la même impression",
  refused:"Ce document ne peut pas être imprimé : ",notDone:"Rien n'a été imprimé : ",
  document_not_signed:"aucune version signée n'est en vigueur.",document_version_superseded:"cette version a été remplacée ou est en cours de modification.",document_not_printable:"cette version n'a pas de langue ni de rendu vérifiés.",
  document_signature_unverified:"aucune preuve de signature indépendante n'est enregistrée pour cette version.",document_signature_revoked:"sa signature a été révoquée.",
  document_rendition_not_stored:"aucune copie autorisée de son contenu n'est conservée. Il a été signé à partir d'une référence externe.",
  document_print_kind_invalid:"le premier exemplaire et les suivants doivent être correctement désignés. Vérifiez le type d'impression et réessayez.",
  capability_denied:"vous n'avez pas l'autorisation requise.",stale_version:"le document a changé. Vérifiez les détails actualisés et réessayez.",not_found:"le document n'est pas disponible dans cet établissement.",
  content:"Contenu du document",contentIntro:"Saisissez le contenu à partir du modèle publié. L'enregistrement conserve le document exact qui sera signé et imprimé.",
  contentDocuments:"Brouillons et documents signés",amendIntro:"Ce document est signé. L'enregistrement prépare seulement le contenu modifié. Pour le mettre en vigueur, enregistrez la modification avec la référence et l'empreinte ci-dessous, puis signez à nouveau.",
  save:"Enregistrer le brouillon du document",saved:"Le contenu du document est conservé.",stored:"Document conservé",storageRef:"Référence de stockage",contentUncertain:"La réponse n'a pas été reçue. Enregistrez à nouveau sans rien modifier pour confirmer ; il n'y aura pas de doublon.",contentFailed:"Non enregistré : ",
  invalid_document_content:"une valeur ne correspond pas au modèle.",required_document_field_missing:"un champ obligatoire est vide.",
  document_template_not_published:"le modèle n'est pas publié.",document_template_definition_missing:"le modèle n'a pas de définition conservée. Utilisez un modèle créé dans l'éditeur de modèles.",document_content_frozen:"le document attend une signature et ne peut pas être modifié."}
};
export function fill(text:string,vars:Record<string,string>):string{
 return text.replace(/\{(\w+)\}/g,(_,k)=>vars[k]??"");
}
export function validPurpose(p:string):boolean{
 const t=p.trim();return t.length>=1&&t.length<=2048&&![...t].some(c=>c.charCodeAt(0)<32);
}
/** Staff wording for a server code; an unknown code is shown as it is rather than hidden. */
export function reason(code:string,t:Record<string,string>):string{return t[code]||code.replaceAll("_"," ");}
/** Kinds the server accepts next: the first print of a version is always the original, later ones never are. */
export function printKinds(printedBefore:boolean):PrintKind[]{return printedBefore?["COPY","REPRINT"]:["ORIGINAL"];}
/** A refusal (4xx) is final. Anything else leaves the outcome unknown, so the same command must be retried. */
export function uncertainOutcome(status:number|undefined):boolean{return !status||status<400||status>=500;}
/** The answer must be for the version and print the user confirmed, and carry the page it names. */
export function isRelease(v:unknown,itemId:string,body:PrintBody,digest:string|null):v is PrintRelease{
 const r=v as PrintRelease;
 return !!r&&typeof r==="object"&&r.itemId===itemId&&r.documentVersion===body.documentVersion&&r.printKind===body.printKind&&
  typeof r.printId==="string"&&r.contentDigest===digest&&Number.isSafeInteger(r.printSequence)&&
  typeof r.html==="string"&&r.html.includes('data-print-release="'+r.printId+'"');
}
