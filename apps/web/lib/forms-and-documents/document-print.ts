/** M31-S06 document archive and print: bilingual strings and pure helpers (no I/O). Every decision shown here is made by the server. */
import {serverMessage} from "../clinical/server-message.ts";
export type Locale="en"|"fr";
export type PrintKind="ORIGINAL"|"COPY"|"REPRINT";
export type ArchiveRow={itemId:string;title:string;/** The patient the document is about, when it was written for one. */patientRef?:string|null;status:string;itemVersion:number;documentVersion:number|null;language:Locale|null;
 contentDigest:string|null;signatureRef:string|null;signedAt:string|null;
 accessScope:{facilityId:string;readPermission:string;printPermission:string;canPrint:boolean};
 retentionCode:string|null;retentionPeriodMonths:number|null;retentionCodeStatus:string|null;retentionBasisRef:string|null;retentionReviewAt:string|null;
 printCount:number;lastPrintedAt:string|null;printRefusal:string|null};
export type VersionRow={documentVersion:number;disposition:string;language:string|null;contentDigest:string;retentionCode:string|null;recordedAt:string};
export type PrintRow={printId:string;printSequence:number;documentVersion:number;printKind:PrintKind|null;copyNumber:number|null;purpose:string;printedBy:string;printedAt:string};
export type ArchiveDetail=ArchiveRow&{versions:VersionRow[];prints:PrintRow[];/** The usual reasons this hospital offers; another one may be typed. */printPurposes?:{code:string;en:string;fr:string}[]};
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
  done:"Print no. {n} (copy {c}) is recorded and the print window was opened. To print again, record another copy.",frame:"Authorized document",
  renderFailed:"The print is recorded, but the document could not be displayed for printing. Record a reprint to print it again.",
  uncertain:"The answer was not received. The print may already be recorded. Retry the same print: it will not be counted twice.",retrySame:"Retry the same print",
  refused:"This document cannot be printed: ",notDone:"Nothing was printed: ",
  document_not_signed:"no signed version is in force.",document_version_superseded:"that version has been replaced or is being amended.",document_not_printable:"this version has no verified language and rendering record.",
  document_signature_unverified:"no independent signature evidence is on record for this version.",document_signature_revoked:"its signature has been revoked.",document_countersignature_missing:"the countersignatures that the settings require are missing.",signature_provider_disabled:"the settings of this facility do not allow this kind of signature.",
  document_rendition_not_stored:"no authorized copy of its content is stored. It was signed from an external reference.",
  document_print_kind_invalid:"the first print and later prints must be labelled correctly. Review the print type and try again.",
  capability_denied:"you do not have the required permission.",stale_version:"the document changed. Review the refreshed details and try again.",not_found:"the document is not available in this facility.",
  signing:"Review and sign the stored document",signingIntro:"Open the stored document, read it, then sign it. Opening is recorded under your name. Only the content shown here can be signed, and any change needs a new review. Signing requires the signing permission and an independently verified signature.",
  openForSignature:"Open the document for signature",openAmendment:"Open the stored amended content",toSign:"Document to sign",toAmend:"Amended content to record",
  amendmentReason:"Amendment reason",previousRef:"Amendment evidence reference (issued independently)",signatureRefField:"Verified signature reference (issued independently)",
  notVerified:"The displayed content could not be checked against its SHA-256 digest. It cannot be signed or amended from here.",
  readToSign:"I have read the document shown above and I am signing this content.",readToAmend:"I have read the amended content shown above.",
  signAction:"Sign reviewed document",amendAction:"Record amendment",signed:"The document is signed.",amended:"The amendment is recorded. Open it again and sign it to put it into force.",
  notOpened:"Not opened: ",notRecorded:"Nothing was recorded: ",signUncertain:"The answer was not received. Submit again without changes to confirm; it will not be recorded twice.",
  document_not_signable:"the document is not awaiting a signature.",document_not_reviewed:"you have not opened this version for signature. Open it and read it first.",
  document_content_changed:"the content is not the one that was shown to you. Open the document again.",document_signature_digest_mismatch:"the signature evidence was issued for different content. Its SHA-256 must be the digest shown here.",
  document_amendment_not_stored:"No amended content is stored. Save it in the document workbench first.",document_signing_review_required:"open the stored document for signature first.",
  amendment_must_change_content:"the amended content is identical to the signed content.",invalid_document_digest:"no content has been stored for this document yet.",invalid_signing_request:"a required value is missing.",
  trusted_evidence_required:"no valid independent evidence with that reference is on record for this version.",
  content:"Document content",contentIntro:"Enter the content from the published template. Saving stores the exact document that will be signed and printed.",
  contentDocuments:"Drafts and signed documents",amendIntro:"This document is signed. Saving prepares the amended content only. To put it into force, open “Document signature and amendment”, record the amendment, then sign again. The digest is taken from the stored content.",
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
  done:"L'impression n° {n} (exemplaire {c}) est enregistrée et la fenêtre d'impression a été ouverte. Pour réimprimer, enregistrez un autre exemplaire.",frame:"Document autorisé",
  renderFailed:"L'impression est enregistrée, mais le document n'a pas pu être affiché pour l'impression. Enregistrez une réimpression pour l'imprimer à nouveau.",
  uncertain:"La réponse n'a pas été reçue. L'impression est peut-être déjà enregistrée. Relancez la même impression : elle ne sera pas comptée deux fois.",retrySame:"Relancer la même impression",
  refused:"Ce document ne peut pas être imprimé : ",notDone:"Rien n'a été imprimé : ",
  document_not_signed:"aucune version signée n'est en vigueur.",document_version_superseded:"cette version a été remplacée ou est en cours de modification.",document_not_printable:"cette version n'a pas de langue ni de rendu vérifiés.",
  document_signature_unverified:"aucune preuve de signature indépendante n'est enregistrée pour cette version.",document_signature_revoked:"sa signature a été révoquée.",document_countersignature_missing:"les contre-signatures exigées par les réglages manquent.",signature_provider_disabled:"les réglages de cet établissement n'autorisent pas ce type de signature.",
  document_rendition_not_stored:"aucune copie autorisée de son contenu n'est conservée. Il a été signé à partir d'une référence externe.",
  document_print_kind_invalid:"le premier exemplaire et les suivants doivent être correctement désignés. Vérifiez le type d'impression et réessayez.",
  capability_denied:"vous n'avez pas l'autorisation requise.",stale_version:"le document a changé. Vérifiez les détails actualisés et réessayez.",not_found:"le document n'est pas disponible dans cet établissement.",
  signing:"Relire et signer le document conservé",signingIntro:"Ouvrez le document conservé, lisez-le, puis signez-le. L'ouverture est enregistrée à votre nom. Seul le contenu affiché ici peut être signé, et toute modification exige une nouvelle relecture. La signature exige l'autorisation de signer et une signature vérifiée de façon indépendante.",
  openForSignature:"Ouvrir le document pour signature",openAmendment:"Ouvrir le contenu modifié conservé",toSign:"Document à signer",toAmend:"Contenu modifié à enregistrer",
  amendmentReason:"Motif de la modification",previousRef:"Référence de la preuve de modification (émise de façon indépendante)",signatureRefField:"Référence de signature vérifiée (émise de façon indépendante)",
  notVerified:"Le contenu affiché n'a pas pu être contrôlé avec son empreinte SHA-256. Il ne peut être ni signé ni modifié ici.",
  readToSign:"J'ai lu le document affiché ci-dessus et je signe ce contenu.",readToAmend:"J'ai lu le contenu modifié affiché ci-dessus.",
  signAction:"Signer le document relu",amendAction:"Enregistrer la modification",signed:"Le document est signé.",amended:"La modification est enregistrée. Rouvrez-la et signez-la pour la mettre en vigueur.",
  notOpened:"Non ouvert : ",notRecorded:"Rien n'a été enregistré : ",signUncertain:"La réponse n'a pas été reçue. Envoyez à nouveau sans rien modifier pour confirmer ; il n'y aura pas de doublon.",
  document_not_signable:"le document n'attend pas de signature.",document_not_reviewed:"vous n'avez pas ouvert cette version pour signature. Ouvrez-la et lisez-la d'abord.",
  document_content_changed:"le contenu n'est pas celui qui vous a été présenté. Rouvrez le document.",document_signature_digest_mismatch:"la preuve de signature a été émise pour un autre contenu. Son SHA-256 doit être l'empreinte affichée ici.",
  document_amendment_not_stored:"Aucun contenu modifié n'est conservé. Enregistrez-le d'abord dans l'atelier de documents.",document_signing_review_required:"ouvrez d'abord le document conservé pour signature.",
  amendment_must_change_content:"le contenu modifié est identique au contenu signé.",invalid_document_digest:"aucun contenu n'est encore conservé pour ce document.",invalid_signing_request:"une valeur requise est absente.",
  trusted_evidence_required:"aucune preuve indépendante valide portant cette référence n'est enregistrée pour cette version.",
  content:"Contenu du document",contentIntro:"Saisissez le contenu à partir du modèle publié. L'enregistrement conserve le document exact qui sera signé et imprimé.",
  contentDocuments:"Brouillons et documents signés",amendIntro:"Ce document est signé. L'enregistrement prépare seulement le contenu modifié. Pour le mettre en vigueur, ouvrez « Signature et modification de document », enregistrez la modification, puis signez à nouveau. L'empreinte provient du contenu conservé.",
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
export function reason(code:string,t:Record<string,string>):string{return t[code]||serverMessage(code,t===STRINGS.fr?"fr":"en");}
/** Kinds the server accepts next: the first print of a version is always the original, later ones never are. */
export function printKinds(printedBefore:boolean):PrintKind[]{return printedBefore?["COPY","REPRINT"]:["ORIGINAL"];}
/** A refusal (4xx) is final. Anything else leaves the outcome unknown, so the same command must be retried. */
export function uncertainOutcome(status:number|undefined):boolean{return !status||status<400||status>=500;}
/** Same-origin pages shown in a sandboxed frame; the server authorises each one and answers with a script-free policy. */
export const renditionSrc=(itemId:string,digest:string)=>"/api/operations/forms-and-documents/documents/"+encodeURIComponent(itemId)+"/renditions/"+encodeURIComponent(digest);
export const printSrc=(itemId:string,printId:string)=>"/api/operations/forms-and-documents/documents/"+encodeURIComponent(itemId)+"/print-releases/"+encodeURIComponent(printId);
/** SHA-256 of the exact text this browser was given, or null where the browser cannot compute it (nothing can then be signed). */
export async function sha256Hex(text:string):Promise<string|null>{
 try{return [...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text)))].map(b=>b.toString(16).padStart(2,"0")).join("");}
 catch{return null;}
}
/** The answer must be for the version and print the user confirmed, and carry the page it names. */
export function isRelease(v:unknown,itemId:string,body:PrintBody,digest:string|null):v is PrintRelease{
 const r=v as PrintRelease;
 return !!r&&typeof r==="object"&&r.itemId===itemId&&r.documentVersion===body.documentVersion&&r.printKind===body.printKind&&
  typeof r.printId==="string"&&r.contentDigest===digest&&Number.isSafeInteger(r.printSequence)&&
  typeof r.html==="string"&&r.html.includes('data-print-release="'+r.printId+'"');
}
