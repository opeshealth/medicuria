/** EN/FR text for M07-S01..S05. Pure data (no JSX) so the parity of the two languages is machine-checked by tests/m07_allergies_web.test.mjs. No clinical vocabulary lives here. */
export type Lang="en"|"fr";
const en={
 language:"Language",patient:"Patient",allergy:"Allergy entry",load:"Load",loading:"Loading...",reload:"Refresh",
 banner:"Allergy management is not yet enabled at your hospital. Allergy status is an explicit assessment: not assessed is never the same as no known allergies.",
 footer:"Allergy terms come from the hospital terminology list. Always record where the information came from.",
 signin:"Hospital sign-in required.",forbidden:"Your role cannot access these records.",offline:"You are offline. Nothing was sent.",
 ok:"The server accepted the action.",denied:"Action refused: ",invalid:"Check the entered values.",
 s01:"Allergy summary",s02:"Allergy entry",s03:"Allergy reconciliation",s04:"Allergy detail and history",s05:"Allergy status correction",
 navLabel:"Allergy screens",
 stateHeading:"Assessment status",
 state_NOT_ASSESSED:"Not assessed",state_UNKNOWN:"Unknown: assessment incomplete",state_NO_KNOWN_ALLERGIES:"Patient reports no known allergies (explicit assessment)",state_HAS_ALLERGIES:"Allergies or intolerances recorded",
 stateText_NOT_ASSESSED:"No allergy assessment has ever been recorded for this patient. This is NOT the same as no known allergies.",
 stateText_UNKNOWN:"An assessment was started but could not be completed. This is NOT the same as no known allergies.",
 stateText_NO_KNOWN_ALLERGIES:"A named person recorded that the patient reports no known allergies. Re-assess at each care transition.",
 stateText_HAS_ALLERGIES:"Review every entry, its source and its verification status.",
 listVersion:"List version",assessedBy:"Recorded by",assessedAt:"Recorded at",basis:"Basis",reviewSource:"Reviewed source",latestReview:"Latest review",
 entries:"Entries",noEntries:"No entries are recorded. See the assessment status above; an empty list does not mean there are no allergies.",
 colSubstance:"Substance (terminology reference)",colType:"Type / category",colReactions:"Reactions and severity",colCriticality:"Criticality",colClinical:"Clinical status",colVerification:"Verification",colSource:"Source",colRecorded:"Recorded",colVersion:"Version",colDetail:"Detail",
 system:"Terminology system",code:"Code",codeVersion:"Terminology version (optional)",display:"Display text",uncoded:"Substance name (free text, when no code is used)",
 type:"Type",category:"Category (optional)",criticality:"Criticality (optional)",verification:"Verification status",clinical:"Clinical status",onset:"Onset date (optional)",
 sourceType:"Source of information",sourceRef:"Source reference (optional)",reasonCode:"Reason code (e.g. DATA_ENTRY_ERROR)",none:"None",
 reactionsHeading:"Reactions (terminology references)",reactionSystem:"Reaction terminology system",reactionCode:"Reaction code",reactionDisplay:"Reaction display text",severity:"Severity",addReaction:"Add reaction",removeReaction:"Remove last reaction",
 startReconciliation:"Start reconciliation",recordAllergy:"Record allergy",requestCorrection:"Request status correction",submitCorrection:"Submit correction",
 assessHeading:"Record an explicit assessment",assessKind:"Assessment",kind_NO_KNOWN_ALLERGIES:"Patient reports no known allergies",kind_UNKNOWN:"Unknown: could not be completed",recordAssessment:"Record assessment",
 assessBlocked:"Live entries exist: close or resolve them through reconciliation before asserting no known allergies.",
 historyHeading:"Versions (nothing is overwritten)",reason:"Reason",
 correctionNote:"A correction adds a new version. Entered in error is final and removes the entry from every active list.",currentVersion:"Current version",newVerification:"Proposed verification status",newClinical:"Proposed clinical status",
 errorNoClinical:"An entry entered in error has no clinical status.",
 contextType:"Reconciliation context",contextRef:"Encounter (optional)",declared:"Resulting assessment",declaredReason:"Reason code (required when unknown)",
 lines:"Existing entries",disposition:"Decision for this entry",incoming:"Incoming entries to add",addIncoming:"Add incoming entry",removeIncoming:"Remove last incoming entry",
 prepare:"Submit for second-person confirmation",makerChecker:"Maker-checker: a different person must confirm. Nothing changes on the allergy list until then.",
 reconciliationsHeading:"Reconciliations",status:"Status",preparedBy:"Prepared by",decidedBy:"Decided by",confirm:"Confirm reconciliation",reject:"Reject",cancel:"Cancel (preparer only)",noReconciliations:"No reconciliations.",
 basisVersion:"Based on list version",
 disp_CONFIRM_CURRENT:"Still current",disp_RESOLVE:"Resolved",disp_REFUTE:"Refuted",disp_ENTER_IN_ERROR:"Entered in error",disp_ADD_INCOMING:"Add incoming",
 ctx_ADMISSION:"Admission",ctx_TRANSFER:"Transfer",ctx_DISCHARGE:"Discharge",
 rs_SUBMITTED:"Awaiting confirmation",rs_CONFIRMED:"Confirmed",rs_REJECTED:"Rejected",rs_CANCELLED:"Cancelled",
 src_PATIENT:"Patient",src_CAREGIVER:"Caregiver",src_CLINICIAN:"Clinician",src_EXTERNAL_RECORD:"External record",src_TRANSFER_DOCUMENT:"Transfer document",src_SYSTEM_DERIVED:"System (derived from entries)",
 basis_EXPLICIT:"Explicit assessment",basis_RECONCILIATION:"Reconciliation",basis_DERIVED_ENTRY_RECORDED:"Derived: entry recorded",basis_DERIVED_LAST_ENTRY_CLOSED:"Derived: last entry closed",
 contextHeading:"Patient and context",choose:"Select",allergyHint:"Choose the patient to list their current entries.",fromPrevious:"Entry chosen on the previous screen",selectedEntry:"Selected entry",
 sectionClassification:"Classification",sectionSubstance:"Substance",sectionSource:"Onset and source",substanceHint:"Type the substance name, or give a terminology system and code instead (not both).",reasonHint:"Capital letters, digits and underscores.",onsetShort:"Onset",
 e_module_not_authorized:"This module is switched off. It needs the written authorization of the independent reviewer.",
 e_cell_not_integrated:"No trusted clinical service is connected.",
 e_permission_denied:"Your role cannot do this.",e_maker_checker_violation:"A different person must confirm.",e_not_found:"Not found in your scope.",
 e_duplicate_active_entry:"A live entry with the same terminology reference already exists.",e_stale_version:"The entry changed since you opened it. Reload and review.",e_stale_basis:"The allergy list changed since this reconciliation was prepared. Prepare it again.",
 e_entry_closed:"This entry was entered in error and cannot change.",e_active_entries_exist:"Live entries exist, so no known allergies cannot be asserted.",e_unreviewed_entries:"Every live entry must be reviewed.",
 e_terminology_unconfigured:"No accepted terminology is configured. The reviewer must configure it first.",e_terminology_system_not_allowed:"This terminology system is not accepted.",e_uncoded_substance_not_allowed:"Uncoded substance text is not accepted by the configuration.",
 e_invalid_entry:"The entry is not valid.",e_reason_required:"A reason code is required.",e_no_change:"Nothing changed.",e_declared_state_conflict:"The resulting assessment contradicts the entries.",e_reconciliation_closed:"This reconciliation was already decided.",
 e_safety_registry_unconfigured:"The safety input registry is not configured.",e_lock_timeout:"The patient record is busy. Try again.",e_patient_merged:"This patient record was merged.",e_command_id_reused:"This command id was already used for something else.",
 e_unavailable:"The service is unavailable."
} as const;
type K=keyof typeof en;
const fr:Record<K,string>={
 language:"Langue",patient:"Patient",allergy:"Entrée d'allergie",load:"Charger",loading:"Chargement...",reload:"Actualiser",
 banner:"La gestion des allergies est une version sous réserve, désactivée jusqu'à la validation par le relecteur indépendant (Issue #71). Le statut allergique est une évaluation explicite : non évalué n'est jamais équivalent à aucune allergie connue.",
 footer:"Les termes d'allergie proviennent de la liste de terminologie de l'établissement. Indiquez toujours la source de l'information.",
 signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas cet accès.",offline:"Vous êtes hors ligne. Rien n'a été envoyé.",
 ok:"Le serveur a accepté l'action.",denied:"Action refusée : ",invalid:"Vérifiez les valeurs saisies.",
 s01:"Synthèse des allergies",s02:"Saisie d'une allergie",s03:"Rapprochement des allergies",s04:"Détail et historique d'une allergie",s05:"Correction du statut d'une allergie",
 navLabel:"Écrans allergies",
 stateHeading:"Statut de l'évaluation",
 state_NOT_ASSESSED:"Non évalué",state_UNKNOWN:"Inconnu : évaluation incomplète",state_NO_KNOWN_ALLERGIES:"Le patient déclare ne connaître aucune allergie (évaluation explicite)",state_HAS_ALLERGIES:"Allergies ou intolérances enregistrées",
 stateText_NOT_ASSESSED:"Aucune évaluation allergique n'a jamais été enregistrée pour ce patient. Ce n'est PAS équivalent à aucune allergie connue.",
 stateText_UNKNOWN:"Une évaluation a été commencée mais n'a pas pu être terminée. Ce n'est PAS équivalent à aucune allergie connue.",
 stateText_NO_KNOWN_ALLERGIES:"Une personne identifiée a enregistré que le patient déclare ne connaître aucune allergie. À réévaluer à chaque transition de soins.",
 stateText_HAS_ALLERGIES:"Vérifiez chaque entrée, sa source et son statut de vérification.",
 listVersion:"Version de la liste",assessedBy:"Enregistré par",assessedAt:"Enregistré le",basis:"Fondement",reviewSource:"Source examinée",latestReview:"Dernière revue",
 entries:"Entrées",noEntries:"Aucune entrée enregistrée. Voir le statut d'évaluation ci-dessus ; une liste vide ne signifie pas l'absence d'allergie.",
 colSubstance:"Substance (référence de terminologie)",colType:"Type / catégorie",colReactions:"Réactions et gravité",colCriticality:"Criticité",colClinical:"Statut clinique",colVerification:"Vérification",colSource:"Source",colRecorded:"Enregistrement",colVersion:"Version",colDetail:"Détail",
 system:"Système de terminologie",code:"Code",codeVersion:"Version de la terminologie (facultatif)",display:"Libellé affiché",uncoded:"Nom de la substance (texte libre, sans code)",
 type:"Type",category:"Catégorie (facultatif)",criticality:"Criticité (facultatif)",verification:"Statut de vérification",clinical:"Statut clinique",onset:"Date de début (facultatif)",
 sourceType:"Source de l'information",sourceRef:"Référence de la source (facultatif)",reasonCode:"Code du motif (ex. DATA_ENTRY_ERROR)",none:"Aucun",
 reactionsHeading:"Réactions (références de terminologie)",reactionSystem:"Système de terminologie de la réaction",reactionCode:"Code de la réaction",reactionDisplay:"Libellé de la réaction",severity:"Gravité",addReaction:"Ajouter une réaction",removeReaction:"Retirer la dernière réaction",
 startReconciliation:"Démarrer le rapprochement",recordAllergy:"Enregistrer l'allergie",requestCorrection:"Demander une correction de statut",submitCorrection:"Soumettre la correction",
 assessHeading:"Enregistrer une évaluation explicite",assessKind:"Évaluation",kind_NO_KNOWN_ALLERGIES:"Le patient déclare ne connaître aucune allergie",kind_UNKNOWN:"Inconnu : n'a pas pu être terminée",recordAssessment:"Enregistrer l'évaluation",
 assessBlocked:"Des entrées actives existent : clôturez-les par un rapprochement avant d'affirmer l'absence d'allergie connue.",
 historyHeading:"Versions (rien n'est écrasé)",reason:"Motif",
 correctionNote:"Une correction ajoute une nouvelle version. Saisie par erreur est définitif et retire l'entrée de toutes les listes actives.",currentVersion:"Version actuelle",newVerification:"Statut de vérification proposé",newClinical:"Statut clinique proposé",
 errorNoClinical:"Une entrée saisie par erreur n'a pas de statut clinique.",
 contextType:"Contexte du rapprochement",contextRef:"Séjour (facultatif)",declared:"Évaluation résultante",declaredReason:"Code du motif (obligatoire si inconnu)",
 lines:"Entrées existantes",disposition:"Décision pour cette entrée",incoming:"Entrées entrantes à ajouter",addIncoming:"Ajouter une entrée entrante",removeIncoming:"Retirer la dernière entrée entrante",
 prepare:"Soumettre à la confirmation d'une seconde personne",makerChecker:"Double contrôle : une autre personne doit confirmer. Rien ne change dans la liste avant.",
 reconciliationsHeading:"Rapprochements",status:"État",preparedBy:"Préparé par",decidedBy:"Décidé par",confirm:"Confirmer le rapprochement",reject:"Rejeter",cancel:"Annuler (préparateur uniquement)",noReconciliations:"Aucun rapprochement.",
 basisVersion:"Fondé sur la version de liste",
 disp_CONFIRM_CURRENT:"Toujours d'actualité",disp_RESOLVE:"Résolue",disp_REFUTE:"Réfutée",disp_ENTER_IN_ERROR:"Saisie par erreur",disp_ADD_INCOMING:"Ajouter l'entrée entrante",
 ctx_ADMISSION:"Admission",ctx_TRANSFER:"Transfert",ctx_DISCHARGE:"Sortie",
 rs_SUBMITTED:"En attente de confirmation",rs_CONFIRMED:"Confirmé",rs_REJECTED:"Rejeté",rs_CANCELLED:"Annulé",
 src_PATIENT:"Patient",src_CAREGIVER:"Aidant",src_CLINICIAN:"Clinicien",src_EXTERNAL_RECORD:"Dossier externe",src_TRANSFER_DOCUMENT:"Document de transfert",src_SYSTEM_DERIVED:"Système (déduit des entrées)",
 basis_EXPLICIT:"Évaluation explicite",basis_RECONCILIATION:"Rapprochement",basis_DERIVED_ENTRY_RECORDED:"Déduit : entrée enregistrée",basis_DERIVED_LAST_ENTRY_CLOSED:"Déduit : dernière entrée clôturée",
 contextHeading:"Patient et contexte",choose:"Choisir",allergyHint:"Choisissez le patient pour lister ses entrées actuelles.",fromPrevious:"Entrée choisie sur l'écran précédent",selectedEntry:"Entrée sélectionnée",
 sectionClassification:"Classification",sectionSubstance:"Substance",sectionSource:"Début et source",substanceHint:"Saisissez le nom de la substance, ou indiquez à la place un système et un code de terminologie (pas les deux).",reasonHint:"Majuscules, chiffres et traits de soulignement.",onsetShort:"Début",
 e_module_not_authorized:"Ce module est désactivé. Il requiert l'autorisation écrite du relecteur indépendant.",
 e_cell_not_integrated:"Aucun service clinique de confiance n'est connecté.",
 e_permission_denied:"Votre rôle ne permet pas cette action.",e_maker_checker_violation:"Une autre personne doit confirmer.",e_not_found:"Introuvable dans votre périmètre.",
 e_duplicate_active_entry:"Une entrée active avec la même référence de terminologie existe déjà.",e_stale_version:"L'entrée a changé depuis son ouverture. Rechargez et vérifiez.",e_stale_basis:"La liste a changé depuis la préparation de ce rapprochement. Préparez-le à nouveau.",
 e_entry_closed:"Cette entrée a été saisie par erreur et ne peut plus changer.",e_active_entries_exist:"Des entrées actives existent : aucune allergie connue ne peut être affirmée.",e_unreviewed_entries:"Chaque entrée active doit être examinée.",
 e_terminology_unconfigured:"Aucune terminologie acceptée n'est configurée. Le relecteur doit d'abord la configurer.",e_terminology_system_not_allowed:"Ce système de terminologie n'est pas accepté.",e_uncoded_substance_not_allowed:"Le texte de substance non codé n'est pas accepté par la configuration.",
 e_invalid_entry:"L'entrée n'est pas valide.",e_reason_required:"Un code de motif est requis.",e_no_change:"Rien n'a changé.",e_declared_state_conflict:"L'évaluation résultante contredit les entrées.",e_reconciliation_closed:"Ce rapprochement a déjà été décidé.",
 e_safety_registry_unconfigured:"Le registre des entrées de sécurité n'est pas configuré.",e_lock_timeout:"Le dossier du patient est occupé. Réessayez.",e_patient_merged:"Ce dossier patient a été fusionné.",e_command_id_reused:"Cet identifiant de commande a déjà servi pour autre chose.",
 e_unavailable:"Le service est indisponible."
};
export const dict:Record<Lang,Record<K,string>>={en:en as Record<K,string>,fr};
export type Key=K;
export function detectLang(stored:string|null,navigatorLanguage:string|undefined):Lang{
 if(stored==="fr"||stored==="en")return stored;
 return (navigatorLanguage??"").toLowerCase().startsWith("fr")?"fr":"en";
}
/** A stable refusal code to a sentence in the chosen language; unknown codes degrade to the code text, never to raw server detail. */
export function errorText(lang:Lang,code:string):string{
 const key=("e_"+code) as Key;
 const table=dict[lang] as Record<string,string>;
 return table[key]??code.replaceAll("_"," ");
}
export function label(lang:Lang,prefix:string,value:string|null|undefined):string{
 if(!value)return "";
 return (dict[lang] as Record<string,string>)[prefix+"_"+value]??value.replaceAll("_"," ").replaceAll("-"," ");
}
