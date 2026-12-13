/** Every visible word of the drawn Clinical documents page (2-doctor.html <GAP> 6, <ACT>/<TPL>, <DOCX>), English as drawn and French. */
export type Lang="en"|"fr";
const en={
 title:"Clinical documents",line:"Certificates, summaries and letters. A signed document cannot be changed, only amended.",lineShort:"Certificates, summaries and letters",
 newActions:"New document",newSick:"New sick certificate",newDischarge:"New discharge summary",newReferral:"New referral letter",newReport:"New medical report",
 whyNew:"Not available yet: there is no approved document template service to write sick certificates, discharge summaries, referral letters or medical reports to. Clinical notes are written in the consultation.",
 tabsLabel:"Document state",all:"All",draft:"Draft",signed:"Signed",
 list:"Documents",search:"Search this list",showing:"Showing {a}–{b} of {n}",nothingMatches:"Nothing matches.",nothingHere:"Nothing here.",
 number:"Number",document:"Document",patient:"Patient",date:"Date",state:"State",action:"Action",open:"Open",
 noNumber:"No document number is given by the service yet.",
 clinicalNote:"Clinical note",amendment:"amendment",
 reading:"Reading your documents…",readFailed:"Your documents could not be read. This does not mean there are none.",readDenied:"Your role cannot read clinical notes.",
 signin:"Your session has ended. Sign in again.",partial:"Some visits could not be read; part of the list is missing.",retry:"Try again",
 limited:"Only your notes waiting for signature and your consultations in progress are searched; older signed notes are not listed here yet.",
 charts:"Document charts",signedDraft:"Signed and draft",byKind:"By kind",documents:"documents",
 back:"Back",edit:"Edit",sign:"Sign",print:"Print",amend:"Amend",
 showFr:"Show in French",showEn:"Show in English",sendPatient:"Send to patient",
 whySend:"Not available yet: there is no service to send a signed document to the patient (portal, text message or handed-over copy).",
 editTitle:"Edit {x}",amendTitle:"Amend {x}",details:"Details",patientReq:"Patient *",textReq:"Text *",previewSign:"Preview and sign",saveDraft:"Save draft",
 whyPatient:"A document belongs to its patient's visit, so the patient cannot be changed here.",
 toastText:"Write the text",draftSaved:"Draft saved",signedToast:"Signed",
 signTitle:"Sign {x}",signWarn:"After signing, the text cannot be changed. You can only amend it.",pin:"Enter your PIN to sign *",signNow:"Sign now",
 whyPin:"Not available yet: signing is confirmed by your signed-in session; the service has no PIN check for signing a note.",
 whyNotAuthor:"Only the author of this draft can change or sign it.",
 opening:"Opening the document…",openFailed:"The document could not be opened. Try again.",openDenied:"You cannot open this document.",
 close:"Close",busy:"Working…",
};
type Words=typeof en;
const fr:Words={
 title:"Documents cliniques",line:"Certificats, comptes rendus et lettres. Un document signé ne se modifie pas, il s’amende.",lineShort:"Certificats, comptes rendus et lettres",
 newActions:"Nouveau document",newSick:"Nouveau certificat d’arrêt de travail",newDischarge:"Nouveau résumé de sortie",newReferral:"Nouvelle lettre de référence",newReport:"Nouveau rapport médical",
 whyNew:"Pas encore disponible : aucun service de modèles de documents approuvés n’enregistre les certificats d’arrêt de travail, résumés de sortie, lettres de référence ou rapports médicaux. Les notes cliniques s’écrivent dans la consultation.",
 tabsLabel:"État du document",all:"Tous",draft:"Brouillon",signed:"Signé",
 list:"Documents",search:"Rechercher dans cette liste",showing:"Affichage de {a} à {b} sur {n}",nothingMatches:"Aucun résultat.",nothingHere:"Rien ici.",
 number:"Numéro",document:"Document",patient:"Patient",date:"Date",state:"État",action:"Action",open:"Ouvrir",
 noNumber:"Le service ne donne pas encore de numéro de document.",
 clinicalNote:"Note clinique",amendment:"modification",
 reading:"Lecture de vos documents…",readFailed:"Vos documents n’ont pas pu être lus. Cela ne signifie pas qu’il n’y en a aucun.",readDenied:"Votre rôle ne permet pas de lire les notes cliniques.",
 signin:"Votre session est terminée. Reconnectez-vous.",partial:"Certaines consultations n’ont pas pu être lues ; une partie de la liste manque.",retry:"Réessayer",
 limited:"Seules vos notes en attente de signature et vos consultations en cours sont consultées ; vos notes signées plus anciennes ne sont pas encore listées ici.",
 charts:"Graphiques des documents",signedDraft:"Signés et brouillons",byKind:"Par type",documents:"documents",
 back:"Retour",edit:"Modifier",sign:"Signer",print:"Imprimer",amend:"Amender",
 showFr:"Afficher en français",showEn:"Afficher en anglais",sendPatient:"Envoyer au patient",
 whySend:"Pas encore disponible : aucun service n’envoie un document signé au patient (portail, SMS ou copie remise).",
 editTitle:"Modifier : {x}",amendTitle:"Amender : {x}",details:"Détails",patientReq:"Patient *",textReq:"Texte *",previewSign:"Aperçu et signature",saveDraft:"Enregistrer le brouillon",
 whyPatient:"Un document appartient à la consultation de son patient : le patient ne peut donc pas être changé ici.",
 toastText:"Écrivez le texte",draftSaved:"Brouillon enregistré",signedToast:"Signé",
 signTitle:"Signer {x}",signWarn:"Après la signature, le texte ne peut plus être modifié. Vous pourrez seulement l’amender.",pin:"Saisissez votre code PIN pour signer *",signNow:"Signer maintenant",
 whyPin:"Pas encore disponible : la signature est confirmée par votre session ouverte ; le service ne vérifie pas de code PIN pour signer une note.",
 whyNotAuthor:"Seul l’auteur de ce brouillon peut le modifier ou le signer.",
 opening:"Ouverture du document…",openFailed:"Le document n’a pas pu être ouvert. Réessayez.",openDenied:"Vous ne pouvez pas ouvrir ce document.",
 close:"Fermer",busy:"En cours…",
};
export const WORDS:Record<Lang,Words>={en,fr};
export type {Words};
export const fill=(s:string,v:Record<string,string|number>)=>s.replace(/\{(\w+)\}/g,(_,k:string)=>String(v[k]??""));

/** The printed sheet's fixed words, in the sheet's own language (the drawn "Show in French" switches only the sheet). */
export const SHEET={
 en:{patient:"Patient",record:"Record no.",sexAge:"Sex and age",date:"Date",carer:"Patient or carer",signedE:"Signed electronically",draft:"DRAFT, not signed",
  confidential:"Confidential medical document",notValid:"Not valid until signed",signedOn:"Signed {d}",page:"Medicuria · Page 1 of 1",clinicalNote:"Clinical note",
  female:"Female",male:"Male",notRecorded:"Not recorded",years:"years"},
 fr:{patient:"Patient",record:"N° dossier",sexAge:"Sexe et âge",date:"Date",carer:"Patient ou accompagnant",signedE:"Signé électroniquement",draft:"BROUILLON, non signé",
  confidential:"Document médical confidentiel",notValid:"Non valable sans signature",signedOn:"Signé le {d}",page:"Medicuria · Page 1 sur 1",clinicalNote:"Note clinique",
  female:"Féminin",male:"Masculin",notRecorded:"Non renseigné",years:"ans"},
} as const;
