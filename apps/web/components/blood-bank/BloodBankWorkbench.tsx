"use client";
/**
 * Blood bank screens M15-S01 to M15-S06: inventory, intake and screening, compatibility and reservation, issue and return, bedside
 * verification, transfusion monitoring. Every read and action goes through the /api/blood-bank/proxy BFF. Nothing is assumed here: storage
 * locations, screening rules and compatibility rules are the hospital's own, and with no approved rule the service blocks the action.
 */
// The drawing's own sheet first, so this page's overrides come after it.
import {DeceasedNote} from "../registry/DeathMark";
import {PATIENT_DECEASED,saysDeceased} from "../../lib/registry/deceased-words";
import {stayOpen} from "../../lib/ui/forget-on-new-person";
import "../drawn/Dw16";
import "../drawn/Dw17";
import {useCallback,useEffect,useRef,useState} from "react";
import type {ReactElement,ReactNode} from "react";
import {Activity,Check,CheckCheck,CircleAlert,CircleCheck,CircleX,ClipboardCheck,Eye,FlaskConical,PackagePlus,Play,Plus,Printer,RotateCw,ScanLine,Send,ShieldAlert,Stethoscope,TestTube,Trash2,Undo2,Unlock,UserSearch} from "lucide-react";
import {Badge,FacilityDateTimeInput,Field,FormActions,FormError,FormSection,Panel,PatientBanner,RequiredNote,SearchFilterBar,StateMessage,TabList,TabPanel,WorklistTable,facilityInputToIso,isoToFacilityInput,InFrontDialog,useInFrontAwareConfirm,type Column,type Tone} from "../dashboards/kit";
import {PatientPicker,patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {colleague,staffName,useStaffNames} from "../notes/use-staff-names";
import {OutsideShell} from "../app-shell/ShellControls";
import {refusedMessage,serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {PAYMENT_REFUSALS,UNPAID_WHY,paymentKind,paymentWords} from "../../lib/payment-state";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {recordNumber} from "../../lib/registry/patient-search";
import {lateReactionPossible,allUnits,api,uuid,ref,type Unit,type Screening,type TxEvent,type Trace,type PolicyStatus,type LabResult,type OpenReaction} from "../../lib/blood-bank/client";
import {byRule,pastValidity,reasonMissing,useBloodOptions,validityWarning} from "../../lib/blood-bank/options";
import {productWords,readWristband,compareIdentity,shortRecord} from "../../lib/blood-bank/bedside";
import {createCommandIntents} from "../../lib/allergies/command-intent";
import {transfusionRecordPrintPath} from "../../lib/print-bound/source-links";
import {crossmatchSections,issueSections,reactionSections,useBloodSlip} from "./BloodBankWorkbenchPrint";
import {CATALOGUE_REGISTER,DrawnOrClassic} from "../drawn-support/register/DrawnOrClassic";
import {type Screen} from "../../lib/blood-bank/screens";
import {useMayRead} from "../../lib/app-shell/viewer-access";
import {useCapabilities} from "../ui/ActionButton";
import {BloodPolicySettings} from "./BloodPolicySettings";
import {EmergencyReleases} from "./EmergencyReleases";
import {clearUnit,coded,peekUnit} from "./unit-handoff";
import {patientNumberSearch} from "../../lib/registry/patient-number.mjs";
import {findPatients} from "../../lib/registry/find-patients";
import ui from "../lab/lab-workspace.module.css";
import styles from "./blood-bank.module.css";
export type {Screen};
type Locale="en"|"fr";
const TITLES:Record<Screen,{en:string;fr:string}>={
 "M15-S01":{en:"Blood unit inventory",fr:"Inventaire des unités de sang"},
 "M15-S02":{en:"Blood unit intake and screening",fr:"Réception et dépistage des unités"},
 "M15-S03":{en:"Compatibility and reservation",fr:"Compatibilité et réservation"},
 "M15-S04":{en:"Blood unit issue and return",fr:"Délivrance et retour des unités"},
 "M15-S05":{en:"Bedside transfusion verification",fr:"Vérification transfusionnelle au chevet"},
 "M15-S06":{en:"Transfusion monitoring and reaction",fr:"Surveillance transfusionnelle et réaction"},
};
const S02_RULES=["STORAGE","SCREENING"] as ("STORAGE"|"SCREENING")[],S03_RULES=["COMPATIBILITY"] as "COMPATIBILITY"[];
const ABO_RH_GROUPS=["O+","O-","A+","A-","B+","B-","AB+","AB-"] as const;
const UNIT_STATES=["RECEIVED","QUARANTINED","AVAILABLE","RESERVED","ISSUED","ADMINISTERED","RETURNED","DISCARDED"] as const;
const d={
 en:{language:"Language",needsAction:"Waiting at this step",all:"All units",tabs:"Units by state",work:"Units",rules:"Blood bank rules",search:"Search by unit, product, group or patient",
  retry:"Try again",loading:"Loading…",failedTitle:"The blood units could not be loaded",failed:"Nothing was changed. Check your connection, then try again.",stale:"The list could not be refreshed, so it may be out of date.",
  signin:"Your session has ended. Sign in with your hospital account to continue.",forbidden:"Your role does not give access to the blood bank.",
  empty:"Nothing waiting here.",noMatch:"No unit matches your search.",open:"Open",back:"Back to the list",state:"State",action:"Action",
  unit:"Unit",product:"Product",group:"Group",expiry:"Expires",expired:"Expired",expiresIn:"Expires in",hours:"h",days:"d",storage:"Storage",patient:"Patient",reservation:"Reservation",
  policyUnread:"The blood bank rules could not be read, so some actions may be refused.",
  notConfigured:"Not set up yet, so the related actions are blocked: ",storageRules:"approved storage locations",screeningRules:"screening rules",compatRules:"compatibility rules",
  intake:"Register a received unit",unitRef:"Unit number",productCode:"Product code",groupCode:"Blood group of the unit",origin:"Where the unit comes from (reference)",
  collected:"Collection time (optional)",expires:"Expiry time",firstResults:"Screening results, if already known",submitIntake:"Register unit",
  addResults:"Record screening results",screenTest:"Screening test",screenResult:"Result",screenHint:"Use the test and result codes of the hospital's screening rules.",rulesInForce:"Screening rules in force: ",
  addRow:"Add a test",removeRow:"Remove this test",recorded:"Results already recorded",review:"Review the screening and store the unit",reviewStorage:"Storage location",
  storageUnread:"The approved storage locations could not be read. Type the approved location; the service checks it.",choose:"Choose…",
  quarantineSection:"Quarantine or discard",quarantine:"Quarantine",discard:"Discard unit",reason:"Reason",
  reserveSection:"Reserve this unit for a patient",request:"Transfusion request reference",openRequest:"Blood request of this patient",noOpenRequest:"This patient has no open blood request. Write the reference of the paper request.",requestsUnread:"The blood requests could not be read. Write the request number shown on the Blood requests page.",otherRef:"Another reference",wardReceive:"Receive on the ward",wardReceived:"Received on the ward",wardReceiveNote:"Someone other than the person who issued the bag signs for it.",reserve:"Reserve unit",release:"Release reservation",
  issueSection:"Issue the unit",receiver:"Staff member receiving the unit",noReceivers:"No other staff member on shift may receive blood. The blood bank manager must give a ward nurse the right to receive blood, and a shift.",
  receiversUnread:"The list of staff on shift could not be read.",shiftUntil:"on shift until",transport:"Transport reference",issue:"Issue unit",
  returnSection:"Record the return of the unit",condition:"Condition of the unit on return",returnUnit:"Record return",
  returnReview:"Decide on the returned unit",disposition:"Decision",backToStock:"Return to stock",
  checkSection:"Bedside check",checkIntro:"Two different staff members must each pass the check before the transfusion starts.",checker:"Check",checkDone:"Passed",checkWaiting:"Waiting",
  scannedUnit:"Unit number scanned from the bag",scannedPatient:"Patient wristband code",check:"Record bedside check",administer:"Start transfusion",checks:"Bedside checks passed",
  mismatch:"STOP. The patient or the unit does not match. Do not transfuse. The mismatch has been recorded and escalated.",
  observeSection:"Record an observation",obsCode:"Observation",obsRef:"Observation record reference (optional)",observe:"Record observation",reaction:"Report a reaction",
  reviewReaction:"Record the reaction review",complete:"Complete transfusion",reactionOpen:"A reaction is open and escalated. The transfusion cannot be completed until a second person has reviewed it.",
  reactionOpenOne:"A reaction is open and escalated. The transfusion cannot be completed until it has been reviewed.",reactionOpenAny:"A reaction is open and escalated. The transfusion cannot be completed until it has been reviewed, by a second person unless your hospital lets one person do both.",
  timeline:"Transfusion timeline",trace:"Unit history",noEvents:"Nothing recorded yet.",step:"Step",from:"From",to:"To",time:"Time",what:"Event",
  invalid:"Check the values. References use letters, digits and . _ : / - only.",incompleteRows:"Fill in both the test and the result on each line, or remove the line.",
  confirmDiscard:"Discard this unit? This cannot be undone.",confirmQuarantine:"Quarantine this unit?",confirmReserve:"Reserve this unit for this patient?",confirmRelease:"Release this reservation?",whyLonger:"Why the sample can still be used",holdEnded:"Reservation ended",holdEndedTitle:"Reservations that have ended",holdEndedHelp:"These units were kept longer than the hospital allows. They stay with the patient until you free them.",keptUntil:"Kept until",freeUnit:"Free the unit",
  confirmIssue:"Issue this unit for this patient?",confirmReturn:"Record this unit as returned?",confirmAdminister:"Both bedside checks passed. Start the transfusion of this unit for this patient?",
  confirmReaction:"Report a transfusion reaction? It is escalated at once.",confirmComplete:"Record this transfusion as complete?",
  success:"Saved.",denied:"Not saved. ",changed:"This unit changed. It was refreshed: check it and try again.",
  labTab:"Laboratory results",labIntro:"A blood group or a crossmatch counts for a reservation only once it is verified. Type each value exactly as the laboratory reported it.",
  groupingSection:"Record a patient's blood group",crossmatchSection:"Record a crossmatch of this unit for the patient",patientGroup:"Patient's blood group",sampleRef:"Sample reference",
  validUntil:"Result valid until",xmResult:"Crossmatch result",xmHint:"Accepted results in the hospital's rules: ",xmNoRule:"No approved compatibility rule names an accepted result yet.",recordResult:"Record result",
  completeSection:"Complete the transfusion",volume:"Volume transfused (mL)",volumeHint:"Whole millilitres, as read at the bedside.",by:"By",
  labList:"Laboratory results",test:"Test",grouping:"Blood group",crossmatch:"Crossmatch",result:"Result",recordedBy:"Recorded by",alone:"Validated by the same person",secondCheck:"Confirm (second check)",confirmSecond:"Confirm this result as a second person? If it is wrong, withdraw it instead.",emergencyTag:"Emergency release: group and crossmatch not yet known",verify:"Verify",rejectResult:"Reject",withdraw:"Withdraw",
  decisionNote:"Reason for rejecting (needed to reject)",withdrawReason:"Reason for withdrawing a verified result",confirmVerify:"Verify this result? It will be used for reservations until it expires or is withdrawn.",
  confirmWithdraw:"Withdraw this verified result? A unit reserved on it can no longer be issued or transfused.",confirmReject:"Reject this result? It will not be used.",
  noLab:"No laboratory result is recorded yet.",labUnread:"The laboratory results could not be loaded. This does not mean there are none.",patientEvidence:"Laboratory results for this patient",
  verifiedGroup:"Verified blood group",verifiedXm:"Verified crossmatch with this unit",awaiting:"Waiting for verification",noneYet:"None yet",
  printCrossmatch:"Print crossmatch worksheet",printIssue:"Print issue slip",printReaction:"Print reaction report",printRecord:"Print transfusion monitoring record",
  scanWristband:"Scan the patient's wristband",scanHint:"Scan the barcode on the wristband with the scanner.",recordOnly:"This scan holds only the record number. Scan the wristband barcode, or choose the patient from the list.",
  unreadable:"The wristband could not be read. Scan again, or choose the patient from the list.",cannotScan:"Wristband cannot be scanned: choose the patient",useScan:"Scan the wristband instead",
  reservedFor:"Reserved for",scannedIs:"Identified at the bedside",identMatch:"Same patient",identMismatch:"DIFFERENT PATIENT: do not transfuse",
  reactionSection:"Report a transfusion reaction",category:"Reaction category",severity:"Severity",signs:"Signs observed",onset:"Onset time",stopped:"Was the transfusion stopped?",yes:"Yes",no:"No",
  noteOptional:"Note (optional)",reviewSection:"Review the reaction",imputability:"Imputability",finalCategory:"Confirmed category (optional)",finalSeverity:"Confirmed severity (optional)",
  openReactions:"Reactions waiting for review",openReactionsEmpty:"No reaction is waiting for review.",reactionsUnread:"The open reactions could not be loaded. This does not mean there are none.",
  reportedAt:"Reported",reviewOpen:"Review",invalidReaction:"Choose the category, the severity, the onset time and whether the transfusion was stopped.",invalidReview:"Choose the imputability.",
  invalidLab:"Choose the patient and fill in every value. Sample references use letters, digits and . _ : / - only; the validity must be in the future."},
 fr:{language:"Langue",needsAction:"En attente à cette étape",all:"Toutes les unités",tabs:"Unités par état",work:"Unités",rules:"Règles de la banque de sang",search:"Rechercher par unité, produit, groupe ou patient",
  retry:"Réessayer",loading:"Chargement…",failedTitle:"Les unités de sang n’ont pas pu être chargées",failed:"Rien n’a été modifié. Vérifiez votre connexion, puis réessayez.",stale:"La liste n’a pas pu être actualisée ; elle n’est peut-être plus à jour.",
  signin:"Votre session est terminée. Connectez-vous avec votre compte hospitalier pour continuer.",forbidden:"Votre rôle ne donne pas accès à la banque de sang.",
  empty:"Rien en attente ici.",noMatch:"Aucune unité ne correspond à votre recherche.",open:"Ouvrir",back:"Retour à la liste",state:"État",action:"Action",
  unit:"Unité",product:"Produit",group:"Groupe",expiry:"Expire",expired:"Expirée",expiresIn:"Expire dans",hours:"h",days:"j",storage:"Stockage",patient:"Patient",reservation:"Réservation",
  policyUnread:"Les règles de la banque de sang n’ont pas pu être lues ; certaines actions peuvent être refusées.",
  notConfigured:"Pas encore configuré ; les actions liées sont bloquées : ",storageRules:"lieux de stockage approuvés",screeningRules:"règles de dépistage",compatRules:"règles de compatibilité",
  intake:"Enregistrer une unité reçue",unitRef:"Numéro de l’unité",productCode:"Code du produit",groupCode:"Groupe sanguin de l’unité",origin:"Provenance de l’unité (référence)",
  collected:"Heure de prélèvement (facultatif)",expires:"Heure d’expiration",firstResults:"Résultats de dépistage, s’ils sont déjà connus",submitIntake:"Enregistrer l’unité",
  addResults:"Enregistrer les résultats de dépistage",screenTest:"Test de dépistage",screenResult:"Résultat",screenHint:"Utilisez les codes de test et de résultat des règles de dépistage de l’hôpital.",rulesInForce:"Règles de dépistage en vigueur : ",
  addRow:"Ajouter un test",removeRow:"Retirer ce test",recorded:"Résultats déjà enregistrés",review:"Revoir le dépistage et stocker l’unité",reviewStorage:"Lieu de stockage",
  storageUnread:"Les lieux de stockage approuvés n’ont pas pu être lus. Saisissez le lieu approuvé ; le service le vérifie.",choose:"Choisir…",
  quarantineSection:"Mettre en quarantaine ou éliminer",quarantine:"Mettre en quarantaine",discard:"Éliminer l’unité",reason:"Motif",
  reserveSection:"Réserver cette unité pour un patient",request:"Référence de la demande de transfusion",openRequest:"Demande de sang de ce patient",noOpenRequest:"Ce patient n’a aucune demande de sang ouverte. Écrivez la référence de la demande papier.",requestsUnread:"Les demandes de sang n’ont pas pu être lues. Écrivez le numéro affiché sur la page Demandes de sang.",otherRef:"Autre référence",wardReceive:"Réceptionner dans le service",wardReceived:"Réceptionnée dans le service",wardReceiveNote:"Une autre personne que celle qui a délivré la poche signe la réception.",reserve:"Réserver l’unité",release:"Libérer la réservation",
  issueSection:"Délivrer l’unité",receiver:"Membre du personnel qui reçoit l’unité",noReceivers:"Aucun autre membre du personnel en service ne peut recevoir du sang. Le responsable de la banque de sang doit donner à un infirmier le droit de recevoir du sang, ainsi qu’une période de service.",
  receiversUnread:"La liste du personnel en service n’a pas pu être lue.",shiftUntil:"en service jusqu’à",transport:"Référence de transport",issue:"Délivrer l’unité",
  returnSection:"Enregistrer le retour de l’unité",condition:"État de l’unité au retour",returnUnit:"Enregistrer le retour",
  returnReview:"Décider du sort de l’unité retournée",disposition:"Décision",backToStock:"Remettre en stock",
  checkSection:"Contrôle au chevet",checkIntro:"Deux membres du personnel différents doivent chacun réussir le contrôle avant le début de la transfusion.",checker:"Contrôle",checkDone:"Réussi",checkWaiting:"En attente",
  scannedUnit:"Numéro de l’unité scanné sur la poche",scannedPatient:"Code du bracelet du patient",check:"Enregistrer le contrôle au chevet",administer:"Débuter la transfusion",checks:"Contrôles au chevet réussis",
  mismatch:"STOP. Le patient ou l’unité ne correspond pas. Ne pas transfuser. L’écart a été enregistré et escaladé.",
  observeSection:"Enregistrer une observation",obsCode:"Observation",obsRef:"Référence de l’observation (facultatif)",observe:"Enregistrer l’observation",reaction:"Signaler une réaction",
  reviewReaction:"Enregistrer la revue de la réaction",complete:"Terminer la transfusion",reactionOpen:"Une réaction est ouverte et escaladée. La transfusion ne peut pas être terminée avant sa revue par une deuxième personne.",
  reactionOpenOne:"Une réaction est ouverte et escaladée. La transfusion ne peut pas être terminée avant sa revue.",reactionOpenAny:"Une réaction est ouverte et escaladée. La transfusion ne peut pas être terminée avant sa revue, par une deuxième personne sauf si votre hôpital laisse une seule personne faire les deux.",
  timeline:"Chronologie de la transfusion",trace:"Historique de l’unité",noEvents:"Rien d’enregistré pour l’instant.",step:"Étape",from:"De",to:"Vers",time:"Heure",what:"Événement",
  invalid:"Vérifiez les valeurs. Les références utilisent uniquement des lettres, des chiffres et . _ : / -.",incompleteRows:"Renseignez le test et le résultat sur chaque ligne, ou retirez la ligne.",
  confirmDiscard:"Éliminer cette unité ? Cette action est irréversible.",confirmQuarantine:"Mettre cette unité en quarantaine ?",confirmReserve:"Réserver cette unité pour ce patient ?",confirmRelease:"Libérer cette réservation ?",whyLonger:"Pourquoi l’échantillon peut encore servir",holdEnded:"Réservation terminée",holdEndedTitle:"Réservations terminées",holdEndedHelp:"Ces poches sont gardées plus longtemps que l’hôpital ne le prévoit. Elles restent réservées au patient jusqu’à ce que vous les libériez.",keptUntil:"Gardée jusqu’au",freeUnit:"Libérer la poche",
  confirmIssue:"Délivrer cette unité pour ce patient ?",confirmReturn:"Enregistrer le retour de cette unité ?",confirmAdminister:"Les deux contrôles au chevet sont réussis. Débuter la transfusion de cette unité pour ce patient ?",
  confirmReaction:"Signaler une réaction transfusionnelle ? Elle est escaladée aussitôt.",confirmComplete:"Enregistrer la fin de cette transfusion ?",
  success:"Enregistré.",denied:"Non enregistré. ",changed:"Cette unité a changé. Elle a été actualisée : vérifiez-la et réessayez.",
  labTab:"Résultats du laboratoire",labIntro:"Un groupe sanguin ou une épreuve de compatibilité ne compte pour une réservation qu’une fois validé. Saisissez chaque valeur exactement comme le laboratoire l’a rendue.",
  groupingSection:"Enregistrer le groupe sanguin d’un patient",crossmatchSection:"Enregistrer une épreuve de compatibilité de cette unité pour le patient",patientGroup:"Groupe sanguin du patient",sampleRef:"Référence de l’échantillon",
  validUntil:"Résultat valable jusqu’au",xmResult:"Résultat de l’épreuve de compatibilité",xmHint:"Résultats acceptés par les règles de l’hôpital : ",xmNoRule:"Aucune règle de compatibilité approuvée ne nomme encore de résultat accepté.",recordResult:"Enregistrer le résultat",
  completeSection:"Terminer la transfusion",volume:"Volume transfusé (mL)",volumeHint:"En millilitres entiers, tel que lu au chevet.",by:"Par",
  labList:"Résultats du laboratoire",test:"Analyse",grouping:"Groupe sanguin",crossmatch:"Épreuve de compatibilité",result:"Résultat",recordedBy:"Saisi par",alone:"Validé par la même personne",secondCheck:"Confirmer (second contrôle)",confirmSecond:"Confirmer ce résultat en tant que deuxième personne ? S’il est faux, retirez-le.",emergencyTag:"Délivrance en urgence vitale : groupage et épreuve de compatibilité pas encore connus",verify:"Valider",rejectResult:"Rejeter",withdraw:"Retirer",
  decisionNote:"Motif du rejet (obligatoire pour rejeter)",withdrawReason:"Motif du retrait d’un résultat validé",confirmVerify:"Valider ce résultat ? Il servira aux réservations jusqu’à son expiration ou son retrait.",
  confirmWithdraw:"Retirer ce résultat validé ? Une unité réservée sur cette base ne pourra plus être délivrée ni transfusée.",confirmReject:"Rejeter ce résultat ? Il ne sera pas utilisé.",
  noLab:"Aucun résultat de laboratoire n’est encore enregistré.",labUnread:"Les résultats du laboratoire n’ont pas pu être chargés. Cela ne signifie pas qu’il n’y en a pas.",patientEvidence:"Résultats du laboratoire pour ce patient",
  verifiedGroup:"Groupe sanguin validé",verifiedXm:"Épreuve de compatibilité validée avec cette unité",awaiting:"En attente de validation",noneYet:"Aucun pour l’instant",
  printCrossmatch:"Imprimer la fiche de compatibilité",printIssue:"Imprimer le bon de délivrance",printReaction:"Imprimer la déclaration de réaction",printRecord:"Imprimer la fiche de surveillance transfusionnelle",
  scanWristband:"Scanner le bracelet du patient",scanHint:"Scannez le code-barres du bracelet avec le lecteur.",recordOnly:"Cette lecture ne contient que le numéro de dossier. Scannez le code-barres du bracelet, ou choisissez le patient dans la liste.",
  unreadable:"Le bracelet n’a pas pu être lu. Scannez à nouveau, ou choisissez le patient dans la liste.",cannotScan:"Bracelet illisible : choisir le patient",useScan:"Scanner le bracelet à la place",
  reservedFor:"Réservée pour",scannedIs:"Identifié au chevet",identMatch:"Même patient",identMismatch:"PATIENT DIFFÉRENT : ne pas transfuser",
  reactionSection:"Signaler une réaction transfusionnelle",category:"Catégorie de réaction",severity:"Gravité",signs:"Signes observés",onset:"Heure de début",stopped:"La transfusion a-t-elle été arrêtée ?",yes:"Oui",no:"Non",
  noteOptional:"Note (facultatif)",reviewSection:"Revoir la réaction",imputability:"Imputabilité",finalCategory:"Catégorie confirmée (facultatif)",finalSeverity:"Gravité confirmée (facultatif)",
  openReactions:"Réactions en attente de revue",openReactionsEmpty:"Aucune réaction n’attend de revue.",reactionsUnread:"Les réactions ouvertes n’ont pas pu être chargées. Cela ne signifie pas qu’il n’y en a pas.",
  reportedAt:"Déclarée",reviewOpen:"Revoir",invalidReaction:"Choisissez la catégorie, la gravité, l’heure de début et si la transfusion a été arrêtée.",invalidReview:"Choisissez l’imputabilité.",
  invalidLab:"Choisissez le patient et renseignez chaque valeur. Les références de l’échantillon utilisent uniquement des lettres, des chiffres et . _ : / - ; la validité doit être dans le futur."}
} as const;
const reasons:Record<string,{en:string;fr:string}>={
 screening_policy_not_configured:{en:"No approved screening rule exists for this product.",fr:"Aucune règle de dépistage approuvée pour ce produit."},
 compatibility_policy_not_configured:{en:"No approved compatibility rule exists.",fr:"Aucune règle de compatibilité approuvée."},
 storage_policy_not_configured:{en:"No approved storage location exists.",fr:"Aucun lieu de stockage approuvé."},
 storage_not_approved:{en:"That storage location is not approved.",fr:"Ce lieu de stockage n’est pas approuvé."},
 incompatible_unit:{en:"This unit is not compatible under the approved rules.",fr:"Unité non compatible selon les règles approuvées."},
 patient_grouping_evidence_required:{en:"The laboratory must first confirm the patient's blood group.",fr:"Le laboratoire doit d’abord confirmer le groupe sanguin du patient."},
 crossmatch_evidence_required:{en:"The laboratory must first record the crossmatch.",fr:"Le laboratoire doit d’abord enregistrer l’épreuve de compatibilité."},
 crossmatch_incompatible:{en:"The crossmatch result is not compatible.",fr:"Le résultat de l’épreuve de compatibilité n’est pas compatible."},
 patient_grouping_conflict:{en:"The laboratory's blood group results for this patient disagree. The laboratory must resolve them.",fr:"Les résultats de groupage de ce patient se contredisent. Le laboratoire doit trancher."},
 maker_checker_denied:{en:"A different person must do this step.",fr:"Une autre personne doit réaliser cette étape."},
 bedside_checker_must_be_independent:{en:"A different staff member must do the second check.",fr:"Un autre membre du personnel doit faire le second contrôle."},
 bedside_checks_incomplete:{en:"Two passed checks by two different people are required.",fr:"Deux contrôles réussis par deux personnes différentes sont requis."},
 reaction_review_pending:{en:"The open reaction must be reviewed first.",fr:"La réaction ouverte doit d’abord être revue."},
 ward_receipt_already_recorded:{en:"This bag has already been received on the ward.",fr:"Cette poche a déjà été réceptionnée dans le service."},
 custody_receiver_must_be_independent:{en:"Another person than the one who issued the bag must do this.",fr:"Une autre personne que celle qui a délivré la poche doit le faire."},
 unit_expired:{en:"The unit has expired.",fr:"L’unité est expirée."},
 evidence_revoked_or_expired:{en:"The laboratory evidence or the rule was withdrawn or has expired.",fr:"La preuve du laboratoire ou la règle a été retirée ou a expiré."}
};
/** ISBT haemovigilance vocabulary offered on the reaction form. The service accepts exactly these codes and stores what staff choose. */
const REACTION_CATEGORIES:Record<string,{en:string;fr:string}>={
 FEBRILE_NON_HAEMOLYTIC:{en:"Febrile non-haemolytic reaction",fr:"Réaction fébrile non hémolytique"},ALLERGIC:{en:"Allergic reaction",fr:"Réaction allergique"},
 ANAPHYLACTIC:{en:"Anaphylactic reaction",fr:"Réaction anaphylactique"},ACUTE_HAEMOLYTIC:{en:"Acute haemolytic reaction",fr:"Réaction hémolytique aiguë"},
 DELAYED_HAEMOLYTIC:{en:"Delayed haemolytic reaction",fr:"Réaction hémolytique retardée"},TACO:{en:"Transfusion-associated circulatory overload (TACO)",fr:"Surcharge circulatoire post-transfusionnelle (TACO)"},
 TRALI:{en:"Transfusion-related acute lung injury (TRALI)",fr:"Œdème pulmonaire lésionnel post-transfusionnel (TRALI)"},TAD:{en:"Transfusion-associated dyspnoea (TAD)",fr:"Dyspnée associée à la transfusion (TAD)"},
 HYPOTENSIVE:{en:"Hypotensive reaction",fr:"Réaction hypotensive"},BACTERIAL_CONTAMINATION:{en:"Suspected bacterial contamination",fr:"Contamination bactérienne suspectée"},
 OTHER:{en:"Other",fr:"Autre"},NOT_YET_KNOWN:{en:"Not yet known",fr:"Pas encore connue"}};
const REACTION_SEVERITIES:Record<string,{en:string;fr:string}>={NON_SEVERE:{en:"Non-severe",fr:"Non grave"},SEVERE:{en:"Severe",fr:"Grave"},LIFE_THREATENING:{en:"Life-threatening",fr:"Pronostic vital engagé"},DEATH:{en:"Death",fr:"Décès"}};
const REACTION_SIGNS:Record<string,{en:string;fr:string}>={
 FEVER:{en:"Fever",fr:"Fièvre"},CHILLS_RIGORS:{en:"Chills or rigors",fr:"Frissons"},URTICARIA:{en:"Hives",fr:"Urticaire"},ITCHING:{en:"Itching",fr:"Prurit"},FLUSHING:{en:"Flushing",fr:"Bouffées vasomotrices"},
 ANGIOEDEMA:{en:"Swelling of lips, face or throat",fr:"Gonflement des lèvres, du visage ou de la gorge"},DYSPNOEA:{en:"Shortness of breath",fr:"Essoufflement"},WHEEZE:{en:"Wheeze",fr:"Sifflements respiratoires"},
 HYPOXIA:{en:"Low oxygen saturation",fr:"Saturation en oxygène basse"},HYPOTENSION:{en:"Low blood pressure",fr:"Tension artérielle basse"},HYPERTENSION:{en:"High blood pressure",fr:"Tension artérielle élevée"},
 TACHYCARDIA:{en:"Fast heart rate",fr:"Fréquence cardiaque rapide"},CHEST_PAIN:{en:"Chest pain",fr:"Douleur thoracique"},BACK_LOIN_PAIN:{en:"Back or loin pain",fr:"Douleur lombaire"},
 HAEMOGLOBINURIA:{en:"Dark or red urine",fr:"Urines foncées ou rouges"},NAUSEA_VOMITING:{en:"Nausea or vomiting",fr:"Nausées ou vomissements"},ANXIETY:{en:"Anxiety or sense of doom",fr:"Angoisse, sensation de mort imminente"},
 OTHER:{en:"Other",fr:"Autre"}};
const IMPUTABILITY:Record<string,{en:string;fr:string}>={DEFINITE:{en:"Certain",fr:"Certaine"},PROBABLE:{en:"Probable",fr:"Probable"},POSSIBLE:{en:"Possible",fr:"Possible"},
 UNLIKELY:{en:"Unlikely",fr:"Peu probable"},EXCLUDED:{en:"Excluded",fr:"Exclue"},NOT_ASSESSABLE:{en:"Cannot be assessed",fr:"Non évaluable"}};
const LAB_STATUS:Record<string,{en:string;fr:string}>={RECORDED:{en:"Waiting for verification",fr:"En attente de validation"},VERIFIED:{en:"Verified",fr:"Validé"},REJECTED:{en:"Rejected",fr:"Rejeté"},REVOKED:{en:"Withdrawn",fr:"Retiré"}};
const WITHDRAW_REASONS:Record<string,{en:string;fr:string}>={WRONG_PATIENT:{en:"Wrong patient",fr:"Mauvais patient"},WRONG_SAMPLE:{en:"Wrong or mislabelled sample",fr:"Échantillon erroné ou mal étiqueté"},
 TRANSCRIPTION_ERROR:{en:"Result entered wrongly",fr:"Résultat mal saisi"},RESULT_SUPERSEDED:{en:"Replaced by a newer result",fr:"Remplacé par un résultat plus récent"},OTHER:{en:"Other",fr:"Autre"}};
const labStatusTone=(s:string):Tone|undefined=>s==="VERIFIED"?"good":s==="RECORDED"?"warning":undefined;
type Form={unitRef:string;productCode:string;groupCode:string;origin:string;collected:string;expires:string;storage:string;reason:string;
 patient:string;request:string;receiver:string;transport:string;condition:string;disposition:string;scannedUnit:string;scannedPatient:string;obsCode:string;obsRef:string;
 grpPatient:string;grpCode:string;grpSample:string;grpUntil:string;xmResult:string;xmSample:string;xmUntil:string;labNote:string;labReason:string;wristband:string;
 rxCategory:string;rxSeverity:string;rxOnset:string;rxStopped:string;rxNote:string;rvImput:string;rvCategory:string;rvSeverity:string;rvNote:string;volume:string};
const initial:Form={unitRef:"",productCode:"",groupCode:"",origin:"",collected:"",expires:"",storage:"",reason:"",patient:"",request:"",receiver:"",transport:"",condition:"",disposition:"AVAILABLE",scannedUnit:"",scannedPatient:"",obsCode:"",obsRef:"",
 grpPatient:"",grpCode:"",grpSample:"",grpUntil:"",xmResult:"",xmSample:"",xmUntil:"",labNote:"",labReason:"",wristband:"",rxCategory:"",rxSeverity:"",rxOnset:"",rxStopped:"",rxNote:"",rvImput:"",rvCategory:"",rvSeverity:"",rvNote:"",volume:""};
type ScreenRow={testCode:string;resultCode:string};
const EMPTY_ROWS:ScreenRow[]=[{testCode:"",resultCode:""}];
// The unit states each workstation has work in. A screen opens on these so that waiting units are visible at once.
const WORK:Partial<Record<Screen,string[]>>={"M15-S02":["RECEIVED"],"M15-S03":["AVAILABLE","RESERVED"],"M15-S04":["RESERVED","ISSUED","RETURNED"],"M15-S05":["ISSUED"],"M15-S06":["ADMINISTERED"]};
/** The filled lines as results; null when a line is half filled or a code is not a valid reference. Empty lines are ignored. */
function screeningResults(lines:ScreenRow[]):ScreenRow[]|null{
 const filled=lines.map(r=>({testCode:r.testCode.trim(),resultCode:r.resultCode.trim()})).filter(r=>r.testCode||r.resultCode);
 return filled.length<=64&&filled.every(r=>ref.test(r.testCode)&&ref.test(r.resultCode))?filled:null;
}
const stateTone=(state:string):Tone|undefined=>state==="AVAILABLE"?"good":state==="QUARANTINED"||state==="RETURNED"?"warning":state==="DISCARDED"?undefined:"info";

/** The drawn register of the drawing (16-blood-bank-mortuary); the working screen below stays at ?classic=1 for the steps the drawn forms cannot carry yet. */
export function BloodBankWorkbench({screen}:{screen:Screen}){
 return <BloodScreen key={screen} screen={screen}/>;
}
/** A unit pressed on the dashboard opens its own form at once; when that form is closed the register is shown. */
function BloodScreen({screen}:{screen:Screen}){
 const [first,setFirst]=useState(()=>peekUnit(screen));
 useEffect(()=>{clearUnit();},[]);
 if(first)return <ClassicBloodBankWorkbench screen={screen} first={first} onLeave={()=>setFirst("")}/>;
 return <DrawnOrClassic id={CATALOGUE_REGISTER[screen]}><ClassicBloodBankWorkbench screen={screen}/></DrawnOrClassic>;
}
/** The patient a written number stands for: the same exact, single match as the "Issue a unit" form of the register. Never a guess. */
async function patientOfNumber(written:string):Promise<string>{
 const x=written.trim();if(uuid.test(x))return x.toLowerCase();
 if(x.length<2||x.length>80)return "";
 try{
  const hits=patientNumberSearch(x)?(await findPatients(x)).patients:/^[0-9a-f]{8}$/i.test(x)?(await findPatients(x)).patients.filter(p=>p.id.startsWith(x.toLowerCase())):[];
  return hits.length===1?hits[0].id.toLowerCase():"";
 }catch{return "";}
}
const ISSUE_CHECK={
 en:{bag:"Number read from the bag",patient:"Patient number, from the blood request",bagWrong:"The number does not match this bag. Nothing was issued.",patientWrong:"This bag is not reserved for the patient with this number, or the number was not found. Nothing was issued.",back:"Back to the register"},
 fr:{bag:"Numéro lu sur la poche",patient:"Numéro du patient, sur la demande de sang",bagWrong:"Le numéro ne correspond pas à cette poche. Rien n’a été délivré.",patientWrong:"Cette poche n’est pas réservée au patient portant ce numéro, ou le numéro est introuvable. Rien n’a été délivré.",back:"Retour au registre"}};
/** `first`: the unit whose form is opened at once, without the list behind it. `onLeave`: what closing that form does. */
function ClassicBloodBankWorkbench({screen,first="",onLeave}:{screen:Screen;first?:string;onLeave?:()=>void}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t=d[lang];
 // Confirmations asked while a unit is open in front of the page use that dialog's own bar (no stacked modal).
 const {ask,dialog,bridge}=useInFrontAwareConfirm(lang);
 const [form,setForm]=useState<Form>(initial),[screenRows,setScreenRows]=useState<ScreenRow[]>(EMPTY_ROWS),[formError,setFormError]=useState("");
 const [units,setUnits]=useState<Unit[]>([]),[policy,setPolicy]=useState<PolicyStatus|null>(null);
 const [selected,setSelected]=useState<Unit|null>(null);
 /** The unit whose issue was refused because it is not paid, and the reason to go on. */
 const [unpaid,setUnpaid]=useState({unit:"",why:""});
 const [screening,setScreening]=useState<Screening[]|null>(null),[events,setEvents]=useState<TxEvent[]|null>(null),[trace,setTrace]=useState<Trace[]|null>(null),[detailFor,setDetailFor]=useState("");
 const [tab,setTab]=useState(WORK[screen]?"WORK":"ALL"),[query,setQuery]=useState(""),[section,setSection]=useState<"work"|"lab"|"rules">("work");
 const [lab,setLab]=useState<LabResult[]|null|undefined>(undefined),[openRx,setOpenRx]=useState<OpenReaction[]|null|undefined>(undefined),[xmAccepted,setXmAccepted]=useState<string[]>([]);
 const [signs,setSigns]=useState<string[]>([]),[pickPatient,setPickPatient]=useState(false);
 // One command id per intent: a retry after a timeout replays the first result instead of acting twice (W1-09).
 const intents=useRef(createCommandIntents()).current;
 const [storage,setStorage]=useState<string[]|null|undefined>(undefined),[screenRules,setScreenRules]=useState<string[]>([]);
 const [receivers,setReceivers]=useState<{receiverId:string;shiftUntil:string}[]|null|undefined>(undefined);
 const staffList=useStaffNames();
 /** Who did a recorded step: the name, or plain words when it cannot be read; never a code. */
 const doneBy=(id:string|null|undefined)=>!id?"-":colleague(staffList,id)?.displayName??(lang==="fr"?"Nom non affiché":"Name not shown");
 /** The chosen patient's live blood requests, so the unit is joined to the request it answers instead of a typed number. null = not read. */
 const [asked,setAsked]=useState<{requestId:string;product:string;units:number;urgency:string;status:string;createdAt:string}[]|null|undefined>(undefined);
 const [typedRef,setTypedRef]=useState(false);
 const [state,setState]=useState<"loading"|"ready"|"signin"|"forbidden"|"error">("loading"),[stale,setStale]=useState(false);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState<{kind:"saved"|"problem";text:string}|null>(null),[stop,setStop]=useState(false);
 // The end of a sample's validity is written in from the hospital's setting (blood_sample_validity_days); another end can be chosen; a later one warns, or is refused where the hospital chose that (blood_sample_after_validity).
 const bloodOptions=useBloodOptions(),{sampleValidityDays}=bloodOptions,[longer,setLonger]=useState(""),[sampleEnd,setSampleEnd]=useState("");
 useEffect(()=>{setSampleEnd(isoToFacilityInput(new Date(Date.now()+sampleValidityDays*86_400_000)));},[sampleValidityDays]);
 useEffect(()=>{if(sampleEnd)setForm(s=>({...s,grpUntil:s.grpUntil||sampleEnd,xmUntil:s.xmUntil||sampleEnd}));},[sampleEnd]);
 const change=(k:keyof Form)=>(v:string)=>{setForm(s=>({...s,[k]:v}));setFormError("");};
 const explain=(code:string)=>reasons[code]?reasons[code][lang]:serverMessage(code,lang);
 const detailWanted=useRef("");
 // The history of a bag names patients: not asked for a job that may not read it, and the page says so. Quarantine belongs to the reviewer.
 const mayTrace=useMayRead("bloodTrace"),{can}=useCapabilities("operations",["m15:screen_review","m15:return_review"]);
 const loadDetail=useCallback(async(id:string)=>{
  detailWanted.current=id;
  const [s,e,tr]=await Promise.all([api<Screening[]>("GET","screening/"+id),api<TxEvent[]>("GET","transfusion/"+id),mayTrace?api<Trace[]>("GET","trace/"+id):Promise.resolve(null)]);
  // A slow answer for a unit that is no longer open is not shown under the next one.
  if(detailWanted.current!==id)return;
  setScreening(s.ok?s.data:null);setEvents(e.ok?e.data:null);setTrace(tr?.ok?tr.data:null);setDetailFor(id);
 },[mayTrace]);
 /** Counts every choice of a unit. A refresh or read that began before the last choice never puts the unit before back on the page. */
 const choices=useRef(0);
 /** Reads the units, the hospital's rules and what the open screen needs. A lost sign-in or connection keeps the units on screen, marked as out of date;
  * a refusal removes them. */
 const refresh=useCallback(async(keepId?:string)=>{
  const chosen=choices.current;
  const [list,pol,rules,rcv]=await Promise.all([
   allUnits(),
   api<PolicyStatus>("GET","policy"),
   screen==="M15-S02"||screen==="M15-S03"||screen==="M15-S04"?api<{kind:string;label:string;crossmatchAcceptedResult?:string}[]>("GET","policy-rows"):Promise.resolve(null),
   screen==="M15-S04"?api<{receiverId:string;shiftUntil:string}[]>("GET","custody-receivers"):Promise.resolve(null)]);
  const [labRows,reactions]=await Promise.all([screen==="M15-S03"?api<LabResult[]>("GET","lab-results",{query:{limit:200}}):Promise.resolve(null),
   screen==="M15-S06"?api<OpenReaction[]>("GET","open-reactions"):Promise.resolve(null)]);
  setLab(labRows===null?undefined:labRows.ok?labRows.data:null);setOpenRx(reactions===null?undefined:reactions.ok?reactions.data:null);
  if(!list.ok){
   if(list.status===401){setStale(true);setState(stayOpen("ready","signin"));}
   else if(list.status===403){setUnits([]);setSelected(null);setState("forbidden");}
   else{setStale(true);setState(s=>s==="ready"?"ready":"error");}
   return;
  }
  setUnits(list.data);setPolicy(pol.ok?pol.data:null);setStale(false);
  setReceivers(rcv===null?undefined:rcv.ok?rcv.data:null);
  setStorage(rules===null?undefined:rules.ok?[...new Set(rules.data.filter(r=>r.kind==="STORAGE").map(r=>r.label))]:null);
  setScreenRules(rules?.ok?rules.data.filter(r=>r.kind==="SCREENING").map(r=>r.label):[]);
  setXmAccepted(rules?.ok?[...new Set(rules.data.map(r=>r.crossmatchAcceptedResult).filter((x):x is string=>!!x))]:[]);
  if(keepId){
   // A unit that has just moved on to another step stays open so its new state can be read.
   let next=list.data.find(x=>x.unitId===keepId)??null;
   if(!next){const one=await api<Unit>("GET","unit/"+keepId);if(one.ok)next=one.data;}
   if(choices.current===chosen){setSelected(next);if(next)void loadDetail(next.unitId);}
  }
  setState("ready");
 },[screen,loadDetail]);
 useEffect(()=>{void refresh();},[refresh]);
 // The drawn pages say when the rules are missing; the address "?classic=1&section=rules" opens them directly.
 useEffect(()=>{if((screen==="M15-S02"||screen==="M15-S03")&&new URLSearchParams(window.location.search).get("section")==="rules")setSection("rules");},[screen]);
 useEffect(()=>{
  if(screen!=="M15-S03"||!uuid.test(form.patient)){setAsked(undefined);return;}
  let live=true;setAsked(undefined);setTypedRef(false);
  void api<{requestId:string;product:string;units:number;urgency:string;status:string;createdAt:string}[]>("GET","requests",{query:{patientRef:form.patient,limit:200}}).then(r=>{
   if(live)setAsked(r.ok&&Array.isArray(r.data)?r.data.filter(x=>["REQUESTED","ACKNOWLEDGED","CROSSMATCHED","RESERVED","ISSUED"].includes(x.status)):null);});
  return()=>{live=false;};
 },[screen,form.patient]);
 useAutoRefresh(()=>refresh(selected?.unitId),!busy);
 // Entries belong to one unit and one person: they are cleared on a new selection and after every saved step.
 const clearEntries=()=>{setForm({...initial,grpUntil:sampleEnd,xmUntil:sampleEnd});setLonger("");setScreenRows(EMPTY_ROWS);setFormError("");setSigns([]);setPickPatient(false);};
 const pick=(u:Unit|null)=>{choices.current++;clearEntries();intents.clear();setNotice(null);setStop(false);setSelected(u);setScreening(null);setEvents(null);setTrace(null);setDetailFor("");detailWanted.current="";if(u)void loadDetail(u.unitId);};
 /** Sends one intent. Its command id is kept until it succeeds, so a retry with the same values is the same command. */
 const post=async(route:string,body:Record<string,unknown>,keep?:string,intent?:string,commandField:"commandId"|null="commandId",preserve?:Partial<Form>)=>{
  if(busy)return;
  setBusy(true);setNotice(null);setStop(false);
  const key=intent??route;
  try{
   const r=await api<Unit>("POST",route,{body:commandField?{...body,[commandField]:intents.id(key,body)}:body});
   if(!r.ok){
    if(r.error==="bedside_identity_mismatch")setStop(true);
    else if(PAYMENT_REFUSALS[r.error]&&keep)setUnpaid(u=>({unit:keep,why:u.unit===keep?u.why:""}));
    if(r.error!=="bedside_identity_mismatch")setNotice({kind:"problem",text:r.error==="stale_version"?t.changed:reasons[r.error]?t.denied+explain(r.error):refusedMessage(t.denied,r.error,lang)});
    await refresh(keep);return;
   }
   intents.done(key);clearEntries();if(preserve)setForm(f=>({...f,...preserve}));setNotice({kind:"saved",text:t.success});await refresh(keep?(r.data.unitId??keep):undefined);
  }finally{setBusy(false);}
 };
 const sel=selected,res=sel?.reservation;
 const allergyStatus=usePatientAllergyStatus(res?.patientRef,lang);
 // Bedside identity: the wristband scan, or the patient chosen from the list when the wristband cannot be read. Never a typed reference.
 const wrist=readWristband(form.wristband);
 const bedsidePatient=pickPatient?(uuid.test(form.scannedPatient)?form.scannedPatient:""):(wrist.kind==="patient"?wrist.patientId:"");
 const identity=compareIdentity(res?.patientRef,bedsidePatient);
 const who=usePatientIdentities([...units.map(u=>u.reservation?.patientRef??""),res?.patientRef??"",uuid.test(form.patient)?form.patient:"",uuid.test(form.grpPatient)?form.grpPatient:"",bedsidePatient,
  ...(lab??[]).map(x=>x.patientRef),...(openRx??[]).map(x=>x.patientRef)].filter(Boolean));
 const patientName=(id:string)=>patientLabel(who[id],lang)+" · "+recordNumber(id);
 const unitWords=(u:Unit)=>`${t.unit} ${u.unitRef} · ${productWords(u.productCode,lang)} · ${u.groupCode}`;
 /** One action on the open unit. With a question, the dialog names the unit and the patient before anything is sent. */
 const act=async(action:string,fields:Record<string,unknown>={},confirmWith?:{label:string;question:string;patient?:string;extra?:string;danger?:boolean})=>{
  if(!sel)return;
  if(confirmWith){
   const patient=confirmWith.patient??res?.patientRef;
   const message=[confirmWith.question,unitWords(sel),patient?patientName(patient):"",confirmWith.extra??""].filter(Boolean).join(" · ");
   if(!await ask({title:confirmWith.label,message,confirmLabel:confirmWith.label,tone:confirmWith.danger?"danger":"primary"}))return;
  }
  void post("action/"+sel.unitId,{action,expectedVersion:sel.version,...fields},sel.unitId,`${action}:${sel.unitId}:${sel.version}`);
 };
 // Kept longer than the hospital's reservation time: a person decides, nothing is freed by itself.
 const ended=units.filter(u=>u.reservation?.holdEnded===true);
 const free=async(u:Unit)=>{
  if(!await ask({title:t.freeUnit,message:[t.confirmRelease,unitWords(u),u.reservation?patientName(u.reservation.patientRef):""].filter(Boolean).join(" · "),confirmLabel:t.freeUnit,tone:"primary"}))return;
  void post("action/"+u.unitId,{action:"RELEASE_RESERVATION",expectedVersion:u.version},undefined,`RELEASE_RESERVATION:${u.unitId}:${u.version}`);
 };
 const invalid=(message:string=t.invalid)=>setFormError(message);
 // Short texts the service keeps as codes: "Box 4" is sent as Box-4 instead of being refused.
 const reason=coded(form.reason),condition=coded(form.condition),transport=coded(form.transport),obsCode=coded(form.obsCode),obsRef=coded(form.obsRef);
 /** The bag number read at the bedside. Small letters typed for this same bag are not another bag, which would stop the transfusion for good; any other number is sent as read. */
 const bagRead=()=>{const typed=coded(form.scannedUnit),same=units.filter(u=>u.unitRef.toUpperCase()===typed.toUpperCase());return same.length===1&&same[0].unitId===sel?.unitId?same[0].unitRef:typed;};
 /** Whose blood is cross-matched with the open unit: the patient it is reserved for (after an emergency release), or the one chosen here. */
 const xmPatient=sel?.state==="RESERVED"?res?.patientRef??"":form.patient;
 // One possible answer is already chosen: the only colleague on shift who may take the blood, the only open request of the patient. Both can be changed.
 const receiver=form.receiver||(receivers?.length===1?receivers[0].receiverId:""),request=form.request||(!typedRef&&asked?.length===1?asked[0].requestId:"");
 /** Issues the open unit. From the dashboard the bag and the patient number are read and compared here, exactly as on the register's form, so the
  * extra question that only repeats them is not asked. The service checks group, cross-match and reservation again. */
 const check=ISSUE_CHECK[lang],[held,setHeld]=useState({bag:"",patient:""}),checking=useRef(false);
 const issue=async()=>{
  if(!sel||checking.current)return;
  if(!uuid.test(receiver)||!ref.test(transport)){invalid();return;}
  const fields={receiverId:receiver,transportRef:transport,...(unpaid.unit===sel.unitId&&unpaid.why.trim()?{paymentOverrideReason:unpaid.why.trim()}:{})};
  if(!first){void act("ISSUE",fields,{label:t.issue,question:t.confirmIssue,extra:`${t.receiver}: ${staffName(staffList,receiver,lang)}`});return;}
  if(held.bag.trim().toUpperCase()!==sel.unitRef.toUpperCase()){invalid(check.bagWrong);return;}
  checking.current=true;setBusy(true);
  const patient=await patientOfNumber(held.patient);
  checking.current=false;setBusy(false);
  if(!patient||patient!==res?.patientRef?.toLowerCase()){invalid(check.patientWrong);return;}
  void act("ISSUE",fields);
 };
 const word=(map:Record<string,{en:string;fr:string}>,code:string|null|undefined)=>code?(map[code]?.[lang]??stateLabel(code,lang)):"";
 const anyWord=(code:string|null|undefined)=>!code?"":word({...LAB_STATUS,...REACTION_CATEGORIES,...REACTION_SEVERITIES,...REACTION_SIGNS,...IMPUTABILITY},code);
 const {slip,node:slipPreview}=useBloodSlip(lang);
 const slipNames={patient:(id:string)=>patientName(id),staff:(id:string|null|undefined)=>id?staffName(staffList,id,lang):"",word:anyWord};
 /** A facility date-time entry as an instant; empty when it cannot be read. */
 const isoOf=(v:string)=>{if(!v)return "";const x=facilityInputToIso(v)||v;const d=new Date(x);return Number.isNaN(d.getTime())?"":d.toISOString();};
 const future=(iso:string)=>!!iso&&Date.parse(iso)>Date.now();
 const forPatient=(p:string)=>(lab??[]).filter(x=>x.patientRef===p);
 const verifiedGroup=(p:string)=>forPatient(p).find(x=>x.kind==="GROUPING"&&x.status==="VERIFIED"&&future(x.validUntil));
 /** The warning and its reason, under an end of validity later than the hospital's days. */
 const overdue=(value:string)=>{
  const until=isoOf(value);if(!until||!pastValidity(until,sampleValidityDays))return null;
  return <div className={ui.notice} role="status" data-past-validity=""><p>{validityWarning(bloodOptions)[lang]}</p>
   {bloodOptions.sampleAfterValidity==="WARN"&&field(t.whyLonger,<input value={longer} maxLength={300} onChange={e=>setLonger(e.target.value)}/>)}</div>;
 };
 const why=(until:string)=>pastValidity(until,sampleValidityDays)&&longer.trim().length>=3?{pastValidityReason:longer.trim()}:{};
 const recordGrouping=async()=>{
  const until=isoOf(form.grpUntil);
  const sample=coded(form.grpSample);
  if(!uuid.test(form.grpPatient)||!/^[A-Za-z0-9_.:/+-]{1,40}$/.test(form.grpCode)||!ref.test(sample)||!future(until)){invalid(t.invalidLab);return;}
  if(await reasonMissing(form.grpPatient,until,longer,bloodOptions)){invalid(serverMessage("blood_sample_reason_needed",lang));return;}
  void post("lab-results",{kind:"GROUPING",patientRef:form.grpPatient,groupCode:form.grpCode,sampleRef:sample,validUntil:until,...why(until)},undefined,"lab:grouping");
 };
 /** Records a crossmatch between the chosen unit and one patient, with its sample and end of validity. An end in the past is refused here and by the
  * service. */
 const recordCrossmatch=async()=>{
  if(!sel)return;
  const until=isoOf(form.xmUntil);
  const sample=coded(form.xmSample);
  if(!uuid.test(xmPatient)||!ref.test(form.xmResult)||!ref.test(sample)||!future(until)){invalid(t.invalidLab);return;}
  if(await reasonMissing(xmPatient,until,longer,bloodOptions)){invalid(serverMessage("blood_sample_reason_needed",lang));return;}
  void post("lab-results",{kind:"CROSSMATCH",patientRef:xmPatient,unitId:sel.unitId,resultCode:form.xmResult,sampleRef:sample,validUntil:until,...why(until)},sel.unitId,"lab:crossmatch:"+sel.unitId,"commandId",{patient:form.patient,request:form.request});
 };
 /** The laboratory's second look at a grouping or crossmatch: verify, confirm, reject or withdraw. A rejection needs a note, a withdrawal a coded
  * reason, and the person confirms unit and patient before it is sent. */
 const decideLab=async(r:LabResult,decision:"VERIFY"|"REJECT"|"REVOKE"|"CONFIRM")=>{
  if(decision==="REJECT"&&form.labNote.trim().length<3){invalid(t.decisionNote);return;}
  if(decision==="REVOKE"&&!WITHDRAW_REASONS[form.labReason]){invalid(t.withdrawReason);return;}
  const label=decision==="CONFIRM"?t.secondCheck:decision==="VERIFY"?t.verify:decision==="REJECT"?t.rejectResult:t.withdraw;
  const what=[r.kind==="GROUPING"?`${t.grouping}: ${r.groupCode}`:`${t.crossmatch}: ${t.unit} ${r.unitRef??"—"} · ${r.resultCode}`,patientName(r.patientRef),`${t.sampleRef}: ${r.sampleRef}`].join(" · ");
  if(!await ask({title:label,message:(decision==="CONFIRM"?t.confirmSecond:decision==="VERIFY"?t.confirmVerify:decision==="REJECT"?t.confirmReject:t.confirmWithdraw)+" "+what,confirmLabel:label,tone:decision==="VERIFY"||decision==="CONFIRM"?"primary":"danger"}))return;
  void post("lab-decision/"+r.resultId,{expectedVersion:r.version,decision,...(decision==="REJECT"?{note:form.labNote.trim()}:{}),...(decision==="REVOKE"?{reasonCode:form.labReason}:{})},undefined,undefined,null);
 };
 const printCrossmatch=(r:LabResult)=>{
  const u=units.find(x=>x.unitId===r.unitId)??(sel?.unitId===r.unitId?sel:null);
  if(!u)return;
  const out=crossmatchSections(lang,u,r,verifiedGroup(r.patientRef)??forPatient(r.patientRef).find(x=>x.kind==="GROUPING"),slipNames);
  slip("CROSSMATCH",out.sections,out.warning);
 };
 const reportReaction=()=>{
  const onset=isoOf(form.rxOnset);
  if(!REACTION_CATEGORIES[form.rxCategory]||!REACTION_SEVERITIES[form.rxSeverity]||!onset||!["yes","no"].includes(form.rxStopped)){invalid(t.invalidReaction);return;}
  void act("REPORT_REACTION",{reaction:{category:form.rxCategory,severity:form.rxSeverity,signs:[...signs].sort(),onsetAt:onset,transfusionStopped:form.rxStopped==="yes",note:form.rxNote.trim()||null}},
   {label:t.reaction,question:t.confirmReaction,extra:word(REACTION_CATEGORIES,form.rxCategory)+" · "+word(REACTION_SEVERITIES,form.rxSeverity),danger:true});
 };
 const reviewReaction=()=>{
  if(!IMPUTABILITY[form.rvImput]){invalid(t.invalidReview);return;}
  void act("REVIEW_REACTION",{review:{imputability:form.rvImput,category:form.rvCategory||null,severity:form.rvSeverity||null,note:form.rvNote.trim()||null}});
 };
 const openUnit=async(id:string)=>{
  const known=units.find(u=>u.unitId===id);
  if(known){pick(known);return;}
  const chosen=++choices.current,one=await api<Unit>("GET","unit/"+id);
  if(choices.current!==chosen)return;
  if(one.ok)pick(one.data);else setNotice({kind:"problem",text:t.failed});
 };
 // The unit pressed on the dashboard is read and opened once.
 useEffect(()=>{if(first)void openUnit(first);},[]); // eslint-disable-line react-hooks/exhaustive-deps -- once, for the unit this page was opened with
 const select=(label:string,k:keyof Form,options:Record<string,{en:string;fr:string}>|readonly string[],required=true)=>field(label,<select value={form[k]} required={required} onChange={e=>change(k)(e.target.value)}>
  <option value="">{t.choose}</option>{(Array.isArray(options)?options.map(o=>[o,o] as const):Object.entries(options).map(([c,l])=>[c,l[lang]] as const)).map(([c,l])=><option key={c} value={c}>{l}</option>)}</select>);
 const intake=()=>{
  const results=screeningResults(screenRows);
  if(!results){invalid(t.incompleteRows);return;}
  if(!ref.test(form.unitRef)||!ref.test(form.productCode)||!/^[A-Za-z0-9_.:/+-]{1,40}$/.test(form.groupCode)||!ref.test(form.origin)||!form.expires){invalid();return;}
  const expIso=facilityInputToIso(form.expires)||new Date(form.expires).toISOString();
  const colIso=form.collected?(facilityInputToIso(form.collected)||new Date(form.collected).toISOString()):null;
  void post("receive",{unitRef:form.unitRef,productCode:form.productCode,groupCode:form.groupCode,originRef:form.origin,collectedAt:colIso,expiresAt:expIso,results:results.length?results:null});
 };
 const loaded=!!sel&&detailFor===sel.unitId;
 const blocked=policy?[policy.storageLocations===0&&t.storageRules,policy.screeningRules===0&&t.screeningRules,policy.compatibilityRules===0&&t.compatRules].filter(Boolean) as string[]:[];
 const field=(label:string,child:ReactElement<Record<string,unknown>>,hint?:string)=><Field label={label} lang={lang} hint={hint}>{child}</Field>;
 const text=(label:string,k:keyof Form,required=true,hint?:string)=>field(label,<input value={form[k]} required={required} spellCheck={false} autoComplete="off" onChange={e=>change(k)(e.target.value)}/>,hint);
 const storageField=()=>storage===null?field(t.reviewStorage,<input value={form.storage} required autoComplete="off" onChange={e=>change("storage")(e.target.value)}/>,t.storageUnread)
  :field(t.reviewStorage,<select value={form.storage} required onChange={e=>change("storage")(e.target.value)}><option value="">{t.choose}</option>{(storage??[]).map(x=><option key={x} value={x}>{x}</option>)}</select>);
 const submit=(label:string,icon:ReactNode,secondary?:ReactNode)=><><FormError message={formError}/><FormActions primary={label} icon={icon} primaryClassName={ui.primary} busy={busy} secondary={secondary}/></>;
 const expiry=(u:Unit)=>{
  const hours=(new Date(u.expiresAt).getTime()-Date.now())/3600000;
  return <>{showTime(u.expiresAt)} {u.expired?<Badge tone="urgent">{t.expired}</Badge>:u.expiringSoon!==true||!Number.isFinite(hours)?null
   // The hospital's own warning days decide that it is said; the time left is only written out.
   :<Badge tone="warning">{hours<=72?`${t.expiresIn} ${Math.max(1,Math.ceil(hours))} ${t.hours}`:`${t.expiresIn} ${Math.ceil(hours/24)} ${t.days}`}</Badge>}</>;
 };
 const screeningLines=(legend:string,hint:boolean)=><FormSection legend={legend} note={hint?<>{t.screenHint}{screenRules.length>0&&<> {t.rulesInForce}{screenRules.join(" · ")}</>}</>:undefined}>
  {screenRows.map((row,idx)=><div key={idx} className={styles.line}>
   <Field label={t.screenTest} lang={lang}><input value={row.testCode} spellCheck={false} autoComplete="off" onChange={e=>{setFormError("");setScreenRows(screenRows.map((r,i)=>i===idx?{...r,testCode:e.target.value}:r));}}/></Field>
   <Field label={t.screenResult} lang={lang}><input value={row.resultCode} spellCheck={false} autoComplete="off" onChange={e=>{setFormError("");setScreenRows(screenRows.map((r,i)=>i===idx?{...r,resultCode:e.target.value}:r));}}/></Field>
   {screenRows.length>1&&<button type="button" className={ui.quiet} onClick={()=>setScreenRows(screenRows.filter((_,i)=>i!==idx))}><Trash2 aria-hidden="true"/>{t.removeRow}</button>}
  </div>)}
  <div><button type="button" className={ui.secondary} onClick={()=>setScreenRows([...screenRows,{testCode:"",resultCode:""}])}><Plus aria-hidden="true"/>{t.addRow}</button></div>
 </FormSection>;
 // Worklist: state tabs with counts, one search field, soonest expiry first.
 const work=WORK[screen];
 const inTab=(key:string)=>units.filter(u=>key==="ALL"||(key==="WORK"?work?.includes(u.state):u.state===key));
 const tabs=[...(work?[{key:"WORK",label:t.needsAction}]:[]),{key:"ALL",label:t.all},...UNIT_STATES.filter(st=>units.some(u=>u.state===st)).map(st=>({key:st as string,label:stateLabel(st,lang)}))];
 const activeTab=tabs.some(x=>x.key===tab)?tab:"ALL";
 const needle=query.trim().toLowerCase(),here=inTab(activeTab);
 const shown=here.filter(u=>!needle||[u.unitRef,productWords(u.productCode,lang),u.groupCode,stateLabel(u.state,lang),u.reservation?patientName(u.reservation.patientRef):""].join(" ").toLowerCase().includes(needle))
  .sort((a,b)=>a.expiresAt.localeCompare(b.expiresAt));
 const reservedFor=(u:Unit)=>u.reservation?<>{patientName(u.reservation.patientRef)}{saysDeceased(u)&&<> <Badge tone="urgent">{PATIENT_DECEASED[lang]}</Badge></>}</>:"—";
 const columns:Column<Unit>[]=[
  {key:"unit",label:t.unit,render:u=><span className={ui.accession}>{u.unitRef}</span>},
  {key:"product",label:t.product,render:u=>productWords(u.productCode,lang)},
  {key:"group",label:t.group,render:u=><strong>{u.groupCode}</strong>},
  {key:"state",label:t.state,render:u=><><Badge tone={stateTone(u.state)}>{stateLabel(u.state,lang)}</Badge>{u.reservation?.holdEnded===true&&<Badge tone="warning">{t.holdEnded}</Badge>}{u.paymentHolds===true&&<Badge tone="warning">{paymentWords(u,"lab",lang==="fr")}</Badge>}</>},
  {key:"expiry",label:t.expiry,render:expiry},
  {key:"storage",label:t.storage,render:u=>u.storageCode??"—"},
  {key:"patient",label:t.patient,render:reservedFor},
  {key:"action",label:t.action,render:u=><button type="button" className="button-open" aria-haspopup="dialog" onClick={()=>pick(u)}><Eye aria-hidden="true"/>{t.open}</button>},
 ];
 const retry=<button type="button" className={ui.secondary} onClick={()=>void refresh(sel?.unitId)}><RotateCw aria-hidden="true"/>{t.retry}</button>;
 const hasRules=screen==="M15-S02"||screen==="M15-S03";
 return <><section className={ui.root} lang={lang} data-workstation-state={state}>
  <header className={ui.head}><h1 data-screen-id={screen}>{TITLES[screen][lang]}</h1>
   <OutsideShell><label className={ui.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></header>
  {stop&&<p className={styles.stop} role="alert"><ShieldAlert aria-hidden="true"/>{t.mismatch}</p>}
  <div className={ui.messages} aria-live="polite">{notice&&state==="ready"&&<p className={ui.message} data-kind={notice.kind} role="status">{notice.kind==="saved"?<CircleCheck aria-hidden="true"/>:<CircleAlert aria-hidden="true"/>}{notice.text}</p>}</div>
  {state==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
  {state==="signin"&&<div role="alert"><StateMessage kind="login" message={t.signin} action={retry}/></div>}
  {state==="forbidden"&&<div role="alert"><StateMessage kind="denied" message={t.forbidden}/></div>}
  {state==="error"&&<div role="alert"><StateMessage kind="error" title={t.failedTitle} message={t.failed} action={retry}/></div>}
  {state==="ready"&&<fieldset className={ui.work} disabled={busy} aria-busy={busy}>
   {stale&&<StateMessage kind="unavailable" message={t.stale} action={retry}/>}
   {!policy&&<StateMessage kind="unavailable" message={t.policyUnread}/>}
   {blocked.length>0&&<div className={ui.notice} role="note"><p>{t.notConfigured}{blocked.join(", ")}</p>{hasRules&&section==="work"&&<button type="button" className={ui.secondary} onClick={()=>setSection("rules")}><ClipboardCheck aria-hidden="true"/>{t.rules}</button>}</div>}
   {policy?.emergencyRules===0&&policy.compatibilityRules>0&&(screen==="M15-S03"||screen==="M15-S05")&&<div className={ui.notice} role="note"><p>{serverMessage("emergency_units_not_configured",lang)}</p></div>}
   {hasRules&&!first&&<TabList tabs={[{key:"work" as const,label:t.work},...(screen==="M15-S03"?[{key:"lab" as const,label:t.labTab,count:(lab??[]).filter(x=>x.status==="RECORDED").length}]:[]),{key:"rules" as const,label:t.rules}]} active={section} onChange={setSection} label={TITLES[screen][lang]} idPrefix="m15-section"/>}
   {section==="lab"&&screen==="M15-S03"&&<TabPanel idPrefix="m15-section" tabKey="lab" active><div className={ui.stack}>
    <p className="form-note">{t.labIntro}</p>
    <EmergencyReleases lang={lang} patientName={patientName} staff={doneBy}/>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();recordGrouping();}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.groupingSection} columns={2}>
      <PatientPicker id="m15-grp-patient" lang={lang} label={t.patient} value={form.grpPatient} onChange={change("grpPatient")}/>
      {select(t.patientGroup,"grpCode",ABO_RH_GROUPS)}
      {text(t.sampleRef,"grpSample")}
      <FacilityDateTimeInput label={t.validUntil} lang={lang} required value={form.grpUntil} onChange={change("grpUntil")}/>{overdue(form.grpUntil)}
     </FormSection>
     {submit(t.recordResult,<TestTube aria-hidden="true"/>)}</form>
    <Panel title={t.labList}>
     {lab===null?<StateMessage kind="unavailable" message={t.labUnread} action={retry}/>:lab===undefined?<StateMessage kind="loading" message={t.loading}/>:!lab.length?<StateMessage kind="empty" message={t.noLab}/>:<>
      <FormSection legend={t.action} columns={2}>
       {field(t.decisionNote,<input value={form.labNote} maxLength={300} autoComplete="off" onChange={e=>change("labNote")(e.target.value)}/>)}
       {field(t.withdrawReason,<select value={form.labReason} onChange={e=>change("labReason")(e.target.value)}><option value="">{t.choose}</option>{Object.entries(WITHDRAW_REASONS).map(([c,l])=><option key={c} value={c}>{l[lang]}</option>)}</select>)}
      </FormSection>
      <FormError message={formError}/>
      <WorklistTable caption={t.labList} rows={lab} rowKey={x=>x.resultId} rowTone={x=>x.status==="RECORDED"?"warning":undefined} columns={[
       {key:"test",label:t.test,render:x=>x.kind==="GROUPING"?t.grouping:t.crossmatch},
       {key:"patient",label:t.patient,render:x=>patientName(x.patientRef)},
       {key:"result",label:t.result,render:x=>x.kind==="GROUPING"?<strong>{x.groupCode}</strong>:<>{t.unit} {x.unitRef??"—"} · <strong>{x.resultCode}</strong></>},
       {key:"sample",label:t.sampleRef,render:x=>x.sampleRef},
       {key:"until",label:t.validUntil,render:x=>showTime(x.validUntil)},
       {key:"status",label:t.state,render:x=><><Badge tone={labStatusTone(x.status)}>{word(LAB_STATUS,x.status)}</Badge>{x.singlePerson&&x.status==="VERIFIED"&&!x.secondCheckedAt&&<Badge tone="warning">{t.alone}</Badge>}</>},
       {key:"by",label:t.recordedBy,render:x=><>{doneBy(x.recordedBy)}<br/>{showTime(x.recordedAt)}</>},
       {key:"action",label:t.action,render:x=><div className={ui.rowActions}>
        {x.status==="RECORDED"&&<><button type="button" className={ui.primary} onClick={()=>void decideLab(x,"VERIFY")}><CheckCheck aria-hidden="true"/>{t.verify}</button>
         <button type="button" className={ui.secondary} onClick={()=>void decideLab(x,"REJECT")}><CircleX aria-hidden="true"/>{t.rejectResult}</button></>}
        {x.status==="VERIFIED"&&x.singlePerson&&!x.secondCheckedAt&&<button type="button" className={ui.primary} onClick={()=>void decideLab(x,"CONFIRM")}><CheckCheck aria-hidden="true"/>{t.secondCheck}</button>}
        {x.status==="VERIFIED"&&<button type="button" className={ui.danger} onClick={()=>void decideLab(x,"REVOKE")}><Undo2 aria-hidden="true"/>{t.withdraw}</button>}
        {x.kind==="CROSSMATCH"&&units.some(u=>u.unitId===x.unitId)&&<button type="button" className={ui.quiet} onClick={()=>printCrossmatch(x)}><Printer aria-hidden="true"/>{t.printCrossmatch}</button>}
       </div>}]}/></>}
    </Panel>
   </div></TabPanel>}
   {section==="rules"&&hasRules&&<TabPanel idPrefix="m15-section" tabKey="rules" active><BloodPolicySettings lang={lang} kinds={screen==="M15-S02"?S02_RULES:S03_RULES}/></TabPanel>}
   {!!first&&!sel&&(notice?.kind==="problem"?<StateMessage kind="error" message={notice.text} action={<button type="button" className={ui.secondary} onClick={onLeave}><Undo2 aria-hidden="true"/>{check.back}</button>}/>:<StateMessage kind="loading" message={t.loading}/>)}
   {!first&&(section==="work"||!hasRules)&&<div className={ui.stack}>
    {screen==="M15-S06"&&<Panel title={t.openReactions} tone={openRx?.length?"urgent":undefined}>
     {openRx===null?<StateMessage kind="unavailable" message={t.reactionsUnread} action={retry}/>:openRx===undefined?<StateMessage kind="loading" message={t.loading}/>:!openRx.length?<StateMessage kind="empty" message={t.openReactionsEmpty}/>
      :<WorklistTable caption={t.openReactions} rows={openRx} rowKey={x=>x.unitId} rowTone={x=>x.severity==="LIFE_THREATENING"||x.severity==="DEATH"||x.severity==="SEVERE"?"urgent":"warning"} clinical columns={[
       {key:"patient",label:t.patient,render:x=>patientName(x.patientRef)},
       {key:"unit",label:t.unit,render:x=><span className={ui.accession}>{x.unitRef}</span>},
       {key:"category",label:t.category,render:x=>word(REACTION_CATEGORIES,x.category)||"—"},
       {key:"severity",label:t.severity,render:x=>x.severity?<Badge tone={x.severity==="NON_SEVERE"?"warning":"urgent"}>{word(REACTION_SEVERITIES,x.severity)}</Badge>:"—"},
       {key:"stopped",label:t.stopped,render:x=>x.transfusionStopped==null?"—":x.transfusionStopped?t.yes:t.no},
       {key:"reported",label:t.reportedAt,render:x=>x.reportedAt?<>{showTime(x.reportedAt)}<br/>{doneBy(x.reportedBy)}</>:"—"},
       {key:"action",label:t.action,render:x=><button type="button" className={ui.primary} onClick={()=>void openUnit(x.unitId)}><Stethoscope aria-hidden="true"/>{t.reviewOpen}</button>}]}/>}
    </Panel>}
    {screen==="M15-S03"&&ended.length>0&&<Panel title={t.holdEndedTitle} tone="urgent">
     <p className="form-note">{t.holdEndedHelp}</p>
     <WorklistTable caption={t.holdEndedTitle} rows={ended} rowKey={u=>u.unitId} clinical columns={[
      {key:"unit",label:t.unit,render:u=><span className={ui.accession}>{u.unitRef}</span>},{key:"product",label:t.product,render:u=>productWords(u.productCode,lang)},{key:"group",label:t.group,render:u=><strong>{u.groupCode}</strong>},
      {key:"patient",label:t.patient,render:reservedFor},{key:"until",label:t.keptUntil,render:u=>u.reservation?.holdUntil?showTime(u.reservation.holdUntil):"—"},
      {key:"action",label:t.action,render:u=><button type="button" className={ui.secondary} disabled={busy} onClick={()=>void free(u)}><Unlock aria-hidden="true"/>{t.freeUnit}</button>}]}/>
    </Panel>}
    <TabList tabs={tabs.map(x=>({...x,count:inTab(x.key).length}))} active={activeTab} onChange={setTab} label={t.tabs} idPrefix="m15-units"/>
    <SearchFilterBar query={query} onQueryChange={setQuery} placeholder={t.search} totalCount={here.length} filteredCount={shown.length} lang={lang}/>
    <TabPanel idPrefix="m15-units" tabKey={activeTab} active>
     {shown.length?<WorklistTable caption={t.tabs} columns={columns} rows={shown} rowKey={u=>u.unitId} rowTone={u=>u.expired?"urgent":undefined} clinical/>:<StateMessage kind="empty" message={needle?t.noMatch:t.empty}/>}
    </TabPanel>
    {screen==="M15-S02"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();intake();}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.intake} columns={2}>
      {text(t.unitRef,"unitRef")}{text(t.productCode,"productCode")}
      {field(t.groupCode,<select value={form.groupCode} required onChange={e=>change("groupCode")(e.target.value)}><option value="">{t.choose}</option>{ABO_RH_GROUPS.map(g=><option key={g} value={g}>{g}</option>)}</select>)}
      {text(t.origin,"origin")}
      <FacilityDateTimeInput label={t.collected} lang={lang} value={form.collected} onChange={change("collected")}/>
      <FacilityDateTimeInput label={t.expires} lang={lang} required value={form.expires} onChange={change("expires")}/>
     </FormSection>
     {screeningLines(t.firstResults,true)}
     {submit(t.submitIntake,<PackagePlus aria-hidden="true"/>)}
    </form>}
   </div>}
   {/* The chosen unit opens in front of the list, with its patient banner, safety stop and messages repeated inside. */}
   <InFrontDialog open={sel!==null} onClose={()=>{pick(null);onLeave?.();}} lang={lang} busy={busy} size="wide" icon={TestTube}
    title={sel?`${TITLES[screen][lang]}: ${sel.unitRef}`:TITLES[screen][lang]} description={sel?unitWords(sel):undefined}>
   {sel&&<div className={ui.stack}>
    {bridge}
    {stop&&<p className={styles.stop} role="alert"><ShieldAlert aria-hidden="true"/>{t.mismatch}</p>}
    <div className={ui.messages} aria-live="polite">{notice&&<p className={ui.message} data-kind={notice.kind} role="status">{notice.kind==="saved"?<CircleCheck aria-hidden="true"/>:<CircleAlert aria-hidden="true"/>}{notice.text}</p>}</div>
    {res?.patientRef&&<DeceasedNote patient={res.patientRef} lang={lang}/>}
    {res?.patientRef&&<PatientBanner name={patientLabel(who[res.patientRef],lang)} identifier={first&&screen==="M15-S04"&&sel.state==="RESERVED"?undefined:recordNumber(res.patientRef)/* the number to compare is read from the request, not from this page */} demographics={unitWords(sel)} location={`${t.reservation}: ${stateLabel(res.status,lang)}`} allergy={allergyStatus} lang={lang}/>}
    <dl className={ui.facts}>
     <div><dt>{t.unit}</dt><dd className={ui.accession}>{sel.unitRef}</dd></div>
     <div><dt>{t.product}</dt><dd>{productWords(sel.productCode,lang)}</dd></div>
     <div><dt>{t.group}</dt><dd><strong>{sel.groupCode}</strong></dd></div>
     <div><dt>{t.state}</dt><dd><Badge tone={stateTone(sel.state)}>{stateLabel(sel.state,lang)}</Badge></dd></div>
     <div><dt>{t.expiry}</dt><dd>{expiry(sel)}</dd></div>
     <div><dt>{t.storage}</dt><dd>{sel.storageCode??"—"}</dd></div>
     {res&&<div><dt>{t.request}</dt><dd>{res.requestRef}</dd></div>}
     {res&&<div><dt>{t.checks}</dt><dd>{res.bedsideChecksPassed} / 2</dd></div>}
    </dl>
    {screen==="M15-S01"&&<>
     {["RECEIVED","QUARANTINED","AVAILABLE","RETURNED"].includes(sel.state)&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!ref.test(reason)){invalid();return;}void act("DISCARD",{reasonCode:reason},{label:t.discard,question:t.confirmDiscard,extra:reason,danger:true});}}>
      <FormSection legend={t.quarantineSection}>{text(t.reason,"reason")}
       <FormError message={formError}/>
       <div className="form-actions">
        {can("m15:screen_review")!==false&&["RECEIVED","AVAILABLE"].includes(sel.state)&&<button className={ui.secondary} type="button" disabled={busy} onClick={()=>{if(!ref.test(reason)){invalid();return;}void act("QUARANTINE",{reasonCode:reason},{label:t.quarantine,question:t.confirmQuarantine,extra:reason,danger:true});}}><ShieldAlert aria-hidden="true"/>{t.quarantine}</button>}
        <button className={ui.danger} type="submit" disabled={busy}><Trash2 aria-hidden="true"/>{t.discard}</button>
       </div></FormSection></form>}
     <Panel title={t.trace}>
      {!mayTrace?<StateMessage kind="denied" message={lang==="fr"?"L’historique d’une poche n’est montré qu’aux personnes autorisées à lire la traçabilité de la banque de sang.":"The history of a bag is shown only to the people who may read the blood bank's trace."}/>:!loaded?<StateMessage kind="loading" message={t.loading}/>:!trace?<StateMessage kind="unavailable" message={t.failed} action={retry}/>:!trace.length?<StateMessage kind="empty" message={t.noEvents}/>
       :<WorklistTable caption={t.trace} rows={trace} rowKey={x=>String(x.version)} columns={[
        {key:"step",label:t.step,render:x=>stateLabel(x.action,lang)},{key:"from",label:t.from,render:x=>x.fromState?stateLabel(x.fromState,lang):"—"},
        {key:"to",label:t.to,render:x=>stateLabel(x.toState,lang)},{key:"time",label:t.time,render:x=>showTime(x.occurredAt,{seconds:true})}]}/>}
     </Panel>
    </>}
    {screen==="M15-S02"&&sel.state==="RECEIVED"&&<>
     <Panel title={t.recorded}>
      {!loaded?<StateMessage kind="loading" message={t.loading}/>:!screening?<StateMessage kind="unavailable" message={t.failed} action={retry}/>:!screening.length?<StateMessage kind="empty" message={t.noEvents}/>
       :<WorklistTable caption={t.recorded} rows={screening} rowKey={x=>x.testCode} columns={[{key:"test",label:t.screenTest,render:x=>x.testCode},{key:"result",label:t.screenResult,render:x=>stateLabel(x.resultCode,lang)},{key:"time",label:t.time,render:x=>showTime(x.recordedAt)}]}/>}
     </Panel>
     <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();const results=screeningResults(screenRows);if(!results||!results.length){invalid(t.incompleteRows);return;}void act("RECORD_SCREENING",{results});}}>
      {screeningLines(t.addResults,true)}
      <FormError message={formError}/>
      <div className="form-actions"><button type="submit" className={ui.secondary} disabled={busy}><FlaskConical aria-hidden="true"/>{t.addResults}</button></div>
     </form>
     <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!ref.test(form.storage)){invalid();return;}void act("SCREEN_REVIEW",{storageCode:form.storage});}}>
      <FormSection legend={t.review}>{storageField()}</FormSection>
      <FormActions primary={t.review} icon={<ClipboardCheck aria-hidden="true"/>} primaryClassName={ui.primary} busy={busy}/></form>
    </>}
    {res?.emergencyRelease&&["RESERVED","ISSUED"].includes(sel.state)&&<div className={ui.notice} role="note"><p>{t.emergencyTag}</p></div>}
    {sel.paymentHolds===true&&<div className={ui.notice} role="note"><p>{PAYMENT_REFUSALS[paymentKind(sel)==="price"?"payment_price_missing":"payment_required"][lang==="fr"?1:0]}</p></div>}
    {screen==="M15-S03"&&<>
     {sel.state==="AVAILABLE"&&<FormSection legend={t.reserveSection}><PatientPicker id="m15-patient" lang={lang} label={t.patient} value={form.patient} onChange={change("patient")}/></FormSection>}
     {["AVAILABLE","RESERVED"].includes(sel.state)&&uuid.test(xmPatient)&&(()=>{
      const g=verifiedGroup(xmPatient),xms=forPatient(xmPatient).filter(x=>x.kind==="CROSSMATCH"&&x.unitId===sel.unitId);
      const xm=xms.find(x=>x.status==="VERIFIED"&&future(x.validUntil)),waiting=forPatient(xmPatient).filter(x=>x.status==="RECORDED"&&(x.kind==="GROUPING"||x.unitId===sel.unitId));
      return <Panel title={t.patientEvidence} description={patientName(xmPatient)}>
       {lab===null?<StateMessage kind="unavailable" message={t.labUnread} action={retry}/>:<dl className={ui.facts}>
        <div><dt>{t.verifiedGroup}</dt><dd>{g?<Badge tone="good">{g.groupCode}</Badge>:t.noneYet}</dd></div>
        <div><dt>{t.verifiedXm}</dt><dd>{xm?<Badge tone="good">{xm.resultCode}</Badge>:t.noneYet}</dd></div>
        {waiting.length>0&&<div><dt>{t.awaiting}</dt><dd>{waiting.map(w=>w.kind==="GROUPING"?`${t.grouping} ${w.groupCode}`:`${t.crossmatch} ${w.resultCode}`).join(" · ")}</dd></div>}
       </dl>}
       {xms.length>0&&<div className={ui.rowActions}>{xms.filter(x=>x.status!=="REJECTED").slice(0,1).map(x=><button key={x.resultId} type="button" className={ui.secondary} onClick={()=>printCrossmatch(x)}><Printer aria-hidden="true"/>{t.printCrossmatch}</button>)}</div>}
      </Panel>;})()}
     {/* Also for a reserved bag: after an emergency release the cross-match is done while the bag is already kept for the patient. */}
     {["AVAILABLE","RESERVED"].includes(sel.state)&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();recordCrossmatch();}}>
      <RequiredNote lang={lang}/>
      <FormSection legend={t.crossmatchSection} columns={2} note={xmAccepted.length?t.xmHint+xmAccepted.join(" · "):t.xmNoRule}>
       <p className="form-note field-wide">{t.patient}: {uuid.test(xmPatient)?patientName(xmPatient):t.choose}</p>
       {field(t.xmResult,<input value={form.xmResult} required list="m15-xm-accepted" spellCheck={false} autoComplete="off" onChange={e=>change("xmResult")(e.target.value)}/>)}
       <datalist id="m15-xm-accepted">{xmAccepted.map(x=><option key={x} value={x}/>)}</datalist>
       {text(t.sampleRef,"xmSample")}
       <FacilityDateTimeInput label={t.validUntil} lang={lang} required value={form.xmUntil} onChange={change("xmUntil")}/>{overdue(form.xmUntil)}
      </FormSection>
      {submit(t.recordResult,<TestTube aria-hidden="true"/>)}</form>}
     {sel.state==="AVAILABLE"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!uuid.test(form.patient)||!ref.test(request)){invalid();return;}void act("RESERVE",{patientRef:form.patient,requestRef:request},{label:t.reserve,question:t.confirmReserve,patient:form.patient});}}>
      <RequiredNote lang={lang}/>
      <FormSection legend={t.reserve}>
       {uuid.test(form.patient)&&<DeceasedNote patient={form.patient} lang={lang}/>}
       <p className="form-note">{t.patient}: {uuid.test(form.patient)?patientName(form.patient):t.choose}</p>
       {asked?.length&&!typedRef
        ?<>{field(t.openRequest,<select value={request} required onChange={e=>change("request")(e.target.value)}><option value="">{t.choose}</option>{asked.map(x=><option key={x.requestId} value={x.requestId}>{x.requestId.slice(0,8).toUpperCase()} · {stateLabel(x.product,lang)} · {x.units} · {stateLabel(x.urgency,lang)} · {showTime(x.createdAt)}</option>)}</select>)}
         <div><button type="button" className={ui.quiet} onClick={()=>{setTypedRef(true);change("request")("");}}>{t.otherRef}</button></div></>
        :<>{asked!==undefined&&!asked?.length&&<p className="form-note" role="status">{asked===null?t.requestsUnread:t.noOpenRequest}</p>}{text(t.request,"request")}</>}
      </FormSection>
      {submit(t.reserve,<Check aria-hidden="true"/>)}</form>}
     {sel.state==="RESERVED"&&<div className={ui.rowActions}><button className={ui.secondary} type="button" disabled={busy} onClick={()=>void act("RELEASE_RESERVATION",{},{label:t.release,question:t.confirmRelease})}><Unlock aria-hidden="true"/>{t.release}</button></div>}
    </>}
    {screen==="M15-S04"&&<>
     {sel.state==="RESERVED"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void issue();}}>
      <RequiredNote lang={lang}/>
      <FormSection legend={t.issueSection} columns={2} note={receivers===null?<span role="alert">{t.receiversUnread}</span>:receivers&&receivers.length===0?<span role="alert">{t.noReceivers}</span>:undefined}>
       {!!first&&<>{field(check.bag,<input value={held.bag} required spellCheck={false} autoComplete="off" onChange={e=>{setHeld({...held,bag:e.target.value});setFormError("");}}/>)}
        {field(check.patient,<input value={held.patient} required spellCheck={false} autoComplete="off" onChange={e=>{setHeld({...held,patient:e.target.value});setFormError("");}}/>)}</>}
       {field(t.receiver,<select value={receiver} required onChange={e=>change("receiver")(e.target.value)}><option value="">{t.choose}</option>{(receivers??[]).map(r=><option key={r.receiverId} value={r.receiverId}>{staffName(staffList,r.receiverId,lang)} ({t.shiftUntil} {showTime(r.shiftUntil)})</option>)}</select>)}{text(t.transport,"transport")}
       {unpaid.unit===sel.unitId&&field(UNPAID_WHY[lang==="fr"?1:0],<input value={unpaid.why} maxLength={500} autoComplete="off" onChange={e=>setUnpaid({unit:sel.unitId,why:e.target.value})}/>)}</FormSection>
      {submit(t.issue,<Send aria-hidden="true"/>)}</form>}
     {sel.state==="ISSUED"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!ref.test(condition)){invalid();return;}void act("RETURN",{conditionCode:condition},{label:t.returnUnit,question:t.confirmReturn,extra:condition});}}>
      <FormSection legend={t.returnSection}>{text(t.condition,"condition")}</FormSection>
      {submit(t.returnUnit,<Undo2 aria-hidden="true"/>)}</form>}
     {sel.state==="RETURNED"&&can("m15:return_review")===false&&<p className="form-note" role="status">{lang==="fr"?"Une personne autorisée à revoir les retours décide : remise en stock ou élimination. Votre poste ne le permet pas.":"A person who may review returned bags decides: back to stock or destroyed. Your job does not include it."}</p>}
     {sel.state==="RETURNED"&&can("m15:return_review")!==false&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!ref.test(reason)||(form.disposition==="AVAILABLE"&&!ref.test(form.storage))){invalid();return;}
       void act("RETURN_REVIEW",{reasonCode:reason,disposition:form.disposition,storageCode:form.disposition==="AVAILABLE"?form.storage:null},form.disposition==="DISCARD"?{label:t.discard,question:t.confirmDiscard,extra:reason,danger:true}:undefined);}}>
      <RequiredNote lang={lang}/>
      <FormSection legend={t.returnReview} columns={2}>
       {field(t.disposition,<select value={form.disposition} onChange={e=>change("disposition")(e.target.value)}><option value="AVAILABLE">{t.backToStock}</option><option value="DISCARD">{t.discard}</option></select>)}
       {text(t.reason,"reason")}
       {form.disposition==="AVAILABLE"&&storageField()}
      </FormSection>
      {submit(t.returnReview,<ClipboardCheck aria-hidden="true"/>)}</form>}
     {res?.issuedAt&&<div className={ui.rowActions}><button type="button" className={ui.secondary} onClick={()=>slip("ISSUE",issueSections(lang,sel,slipNames))}><Printer aria-hidden="true"/>{t.printIssue}</button></div>}
    </>}
    {(screen==="M15-S04"||screen==="M15-S05")&&sel.state==="ISSUED"&&(res?.wardReceivedAt
     ?<p className="form-note">{t.wardReceived}: {showTime(res.wardReceivedAt)} · {doneBy(res.wardReceivedBy)}</p>
     :<div className={ui.rowActions}><button className={ui.secondary} type="button" disabled={busy} onClick={()=>void act("RECEIVE_ON_WARD",{},{label:t.wardReceive,question:t.wardReceiveNote})}><PackagePlus aria-hidden="true"/>{t.wardReceive}</button></div>)}
    {screen==="M15-S05"&&sel.state==="ISSUED"&&<>
     <Panel title={t.checkSection} description={t.checkIntro}>
      <ul className={styles.checks}>{[1,2].map(n=>{const done=(res?.bedsideChecksPassed??0)>=n;return <li key={n} data-done={done||undefined}>{t.checker} {n} <Badge tone={done?"good":undefined}>{done?t.checkDone:t.checkWaiting}</Badge></li>;})}</ul>
     </Panel>
     <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!ref.test(coded(form.scannedUnit))||!uuid.test(bedsidePatient)){invalid(wrist.kind==="recordNumberOnly"?t.recordOnly:wrist.kind==="unreadable"?t.unreadable:t.invalid);return;}void act("BEDSIDE_CHECK",{scannedUnitRef:bagRead(),scannedPatientRef:bedsidePatient});}}>
      <RequiredNote lang={lang}/>
      <FormSection legend={t.check} columns={2}>{text(t.scannedUnit,"scannedUnit")}
       {pickPatient?<PatientPicker id="m15-bedside-patient" lang={lang} label={t.patient} value={form.scannedPatient} onChange={change("scannedPatient")}/>
        :field(t.scanWristband,<input value={form.wristband} required spellCheck={false} autoComplete="off" inputMode="none" onChange={e=>change("wristband")(e.target.value)}/>,
          wrist.kind==="recordNumberOnly"?t.recordOnly:wrist.kind==="unreadable"?t.unreadable:t.scanHint)}
       <div><button type="button" className={ui.quiet} onClick={()=>{setPickPatient(!pickPatient);setForm(f=>({...f,wristband:"",scannedPatient:""}));}}>{pickPatient?<ScanLine aria-hidden="true"/>:<UserSearch aria-hidden="true"/>}{pickPatient?t.useScan:t.cannotScan}</button></div>
       {res&&<dl className={ui.facts}>
        <div><dt>{t.reservedFor}</dt><dd>{patientName(res.patientRef)}</dd></div>
        <div><dt>{t.scannedIs}</dt><dd>{bedsidePatient?patientLabel(who[bedsidePatient],lang)+" · "+shortRecord(bedsidePatient):"—"}</dd></div>
        {identity!=="unknown"&&<div><dt>{t.state}</dt><dd><Badge tone={identity==="match"?"good":"urgent"} icon={identity==="match"?CircleCheck:ShieldAlert}>{identity==="match"?t.identMatch:t.identMismatch}</Badge></dd></div>}
       </dl>}
       <FormError message={formError}/>
       <div className="form-actions"><button type="submit" className={(res?.bedsideChecksPassed??0)<2?ui.primary:ui.secondary} disabled={busy}><CheckCheck aria-hidden="true"/>{t.check}</button></div>
      </FormSection></form>
     <div className={ui.rowActions}><button className={(res?.bedsideChecksPassed??0)>=2?ui.primary:ui.secondary} type="button" disabled={busy||(res?.bedsideChecksPassed??0)<2} onClick={()=>void act("ADMINISTER",{},{label:t.administer,question:t.confirmAdminister})}><Play aria-hidden="true"/>{t.administer}</button></div>
    </>}
    {screen==="M15-S06"&&sel.state==="ADMINISTERED"&&<>
     {res?.reactionOpen&&<div role="alert"><StateMessage kind="error" message={byRule(bloodOptions.reviewNeedsSecondPerson,t.reactionOpen,t.reactionOpenOne,t.reactionOpenAny)}/></div>}
     {res?.status!=="COMPLETED"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!ref.test(obsCode)||(obsRef&&!ref.test(obsRef))){invalid();return;}void act("RECORD_OBSERVATION",{observationCode:obsCode,observationRef:obsRef||null});}}>
      <RequiredNote lang={lang}/>
      <FormSection legend={t.observeSection} columns={2}>{text(t.obsCode,"obsCode")}{text(t.obsRef,"obsRef",false)}</FormSection>
      {submit(t.observe,<Activity aria-hidden="true"/>)}</form>}
     {res?.status==="ADMINISTERED"&&!res.reactionOpen&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();const v=Number(form.volume);if(!/^[0-9]{1,4}$/.test(form.volume)||v<1||v>2000){invalid();return;}void act("COMPLETE_TRANSFUSION",{volumeMl:v},{label:t.complete,question:t.confirmComplete,extra:v+" mL"});}}>
      <FormSection legend={t.completeSection}>{field(t.volume,<input type="number" inputMode="numeric" min={1} max={2000} step={1} required value={form.volume} onChange={e=>change("volume")(e.target.value)}/>,t.volumeHint)}</FormSection>
      {submit(t.complete,<CheckCheck aria-hidden="true"/>)}</form>}
     {/* After the end a reaction can still be reported, for the days the hospital allows. */}
     {!res?.reactionOpen&&(res?.status!=="COMPLETED"||lateReactionPossible(res))&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();reportReaction();}}>
      <FormSection legend={t.reactionSection} columns={2}>
       {select(t.category,"rxCategory",REACTION_CATEGORIES)}
       {select(t.severity,"rxSeverity",REACTION_SEVERITIES)}
       <FacilityDateTimeInput label={t.onset} lang={lang} required value={form.rxOnset} onChange={change("rxOnset")}/>
       {select(t.stopped,"rxStopped",{yes:{en:t.yes,fr:t.yes},no:{en:t.no,fr:t.no}})}
      </FormSection>
      <fieldset className="form-section"><legend>{t.signs}</legend><div className={styles.signs}>
       {Object.entries(REACTION_SIGNS).map(([c,l])=><label key={c}><input type="checkbox" checked={signs.includes(c)} onChange={e=>{setFormError("");setSigns(e.target.checked?[...signs,c]:signs.filter(x=>x!==c));}}/>{l[lang]}</label>)}
      </div></fieldset>
      <FormSection legend={t.noteOptional}>{field(t.noteOptional,<textarea value={form.rxNote} maxLength={500} rows={3} onChange={e=>change("rxNote")(e.target.value)}/>)}</FormSection>
      <FormError message={formError}/>
      <div className="form-actions"><button type="submit" className={ui.danger} disabled={busy}><ShieldAlert aria-hidden="true"/>{t.reaction}</button></div></form>}
     {res?.reactionOpen&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();reviewReaction();}}>
      <FormSection legend={t.reviewSection} columns={2}>
       {select(t.imputability,"rvImput",IMPUTABILITY)}
       {select(t.finalCategory,"rvCategory",REACTION_CATEGORIES,false)}
       {select(t.finalSeverity,"rvSeverity",REACTION_SEVERITIES,false)}
       {field(t.noteOptional,<textarea value={form.rvNote} maxLength={500} rows={3} onChange={e=>change("rvNote")(e.target.value)}/>)}
      </FormSection>
      {submit(t.reviewReaction,<Stethoscope aria-hidden="true"/>)}</form>}
    </>}
    {screen==="M15-S06"&&<div className={ui.rowActions}>
     {(()=>{const href=transfusionRecordPrintPath(sel.unitId,sel.state);return href?<a className={ui.secondary} href={href}><Printer aria-hidden="true"/>{t.printRecord}</a>:null;})()}
     {events?.some(x=>x.kind==="REACTION")&&<button type="button" className={ui.secondary} onClick={()=>slip("REACTION",reactionSections(lang,sel,events,slipNames))}><Printer aria-hidden="true"/>{t.printReaction}</button>}
    </div>}
    {screen==="M15-S06"&&<Panel title={t.timeline}>
     {!loaded?<StateMessage kind="loading" message={t.loading}/>:!events?<StateMessage kind="unavailable" message={t.failed} action={retry}/>:!events.length?<StateMessage kind="empty" message={t.noEvents}/>
      :<WorklistTable caption={t.timeline} rows={events.map((x,i)=>({...x,key:String(i)}))} rowKey={x=>x.key} columns={[
       {key:"what",label:t.what,render:x=>stateLabel(x.kind,lang)},
       {key:"code",label:t.obsCode,render:x=>x.kind==="REACTION"?[word(REACTION_CATEGORIES,x.reactionCategory),word(REACTION_SEVERITIES,x.reactionSeverity),x.reactionSigns?.map(c=>word(REACTION_SIGNS,c)).join(", "),
        x.transfusionStopped==null?"":t.stopped+" "+(x.transfusionStopped?t.yes:t.no),x.note].filter(Boolean).join(" · ")
        :x.kind==="REACTION_REVIEW"?[t.imputability+": "+word(IMPUTABILITY,x.imputability),word(REACTION_CATEGORIES,x.reactionCategory),word(REACTION_SEVERITIES,x.reactionSeverity),x.note].filter(Boolean).join(" · ")
        :x.kind==="COMPLETE"&&x.volumeMl!=null?t.volume+": "+x.volumeMl
        :x.observationCode??"—"},
       {key:"by",label:t.by,render:x=>doneBy(x.actorId)},
       {key:"time",label:t.time,render:x=>showTime(x.recordedAt,{seconds:true})}]}/>}
    </Panel>}
   </div>}
   </InFrontDialog>
  </fieldset>}
 </section>{dialog}{slipPreview}</>;
}
