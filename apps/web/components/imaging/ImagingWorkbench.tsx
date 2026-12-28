"use client";
// The drawing's own sheet first, so this page's overrides come after it.
import {badgeTone} from "../../lib/status-colours";
import {SIGN_IN_AGAIN,stayOpen,useForgetOnNewPerson} from "../../lib/ui/forget-on-new-person";
import {serviceWords} from "../../lib/service-words";
import {DateInput} from "../ui/DateInput";
import "../drawn/Dw8";
import {OfferedImagingPicker} from "./OfferedImagingPicker";
import {FirstDayLink} from "../facility-configuration/FirstDayLink";
import {serverMessage as generalMessage,stateLabel,refusedWith} from "../../lib/clinical/server-message";
import {SESSION_RESET,samePersonReset} from "../../lib/ui/forget-on-new-person";
import {announceQueueChanged} from "../../lib/billing-and-cashier/queue-events";
import {imagingMessage} from "../../lib/imaging/messages";
const serverMessage=(code:unknown,lang:string)=>imagingMessage(code,lang)??generalMessage(code,lang);
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {isOutage,type ReadFailure} from "../app-shell/ListRead";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {facilityToday,useFacilityProfile} from "../../lib/facility-profile";
import {MoreDetails} from "../lab/MoreDetails";
import {imagingTime as showTime,useImagingSettings} from "../../lib/imaging/department-settings";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {useSearchParams} from "next/navigation";
import {screenLabel,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import type {FormEvent,MouseEvent as ReactMouseEvent,ReactNode} from "react";
import {Badge,CheckField,FacilityDateTimeInput,Field,FormActions,FormError,FormSection,Panel,PatientBanner,RequiredNote,StateMessage,TabList,TabPanel,WorklistTable,confirmAccessible,facilityInputToIso,facilityNowInput,InFrontDialog,useInFrontAwareConfirm} from "../dashboards/kit";
import type {Column,StateProps,TabItem,Tone} from "../dashboards/kit";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {setEncounterContext} from "../encounters/encounter-context";
import {setPatientHandoff} from "../encounters/patient-handoff";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {takeActivePatient} from "../../lib/patient-context/active-patient";
import {PatientContextBar} from "../encounters/PatientContext";
import {colleague,useStaffNames} from "../notes/use-staff-names";
import {api} from "../../lib/scheduling/client";
import {imaging,uuid,reason} from "../../lib/imaging/client";
import {uuidV4} from "../../lib/uuid";
import {ImagingSettings,ScannerWorklist,useImagingSettingsAccess} from "./ImagingCommissioning";
import {RecordLink} from "../record-detail/RecordDetail";
import {DETAIL_TEXT} from "../record-detail/record-detail-text";
import {recordPath} from "../record-detail/detail-routes.mjs";
import {imagingPrintPath} from "../../lib/imaging/print";
import {asksPregnancy,needsPregnancyReason,PREGNANCY_ANSWERS,protocolQuestions} from "../../lib/imaging/screening";
import {arrivalReviewWaits,reviewDecision,type ArrivalScreening} from "../../lib/imaging/arrival-safety";
import styles from "./imaging.module.css";
import {PaperSheetLine} from "../notes/PaperSheetLine";
import {withPaperLine} from "../../lib/clinical/paper-sheet";
import {CalendarPlus,ScanLine,Banknote,Check,CheckCheck,CircleAlert,ClipboardCheck,Clock,ExternalLink,FilePen,FileText,FolderOpen,Hash,LayoutDashboard,ListChecks,MousePointerClick,Printer,RefreshCw,Save,Send,ShieldCheck,Undo2,User,X,type LucideIcon} from "lucide-react";
import {PAYMENT_REFUSALS,paymentKind} from "../../lib/payment-state";
import {ThIcon} from "../dashboards/doctor/DrawnPage";
import {ImagingShell} from "../imaging-drawn/ImagingShell";
import {modalityWord} from "../imaging-drawn/imaging-drawn-text";
import {BookSlot} from "../imaging-drawn/BookSlot";
import {useMayRead} from "../../lib/app-shell/viewer-access";
import {AttachImages,DrawnActions,DrawnCheck,DrawnField,DrawnSection,EchoMeasurements,echoGroup,StudyRecordParts,type StoredMeasurement} from "../imaging-drawn/ReportKit";
import {NcField,NO_STORE_WHY,OrderExtras} from "../imaging-drawn/DrawnExtras";
import {fullAddress,linkAddress} from "../../lib/patient-context/plain-address.ts";
import {Card as DwCard,Head as DwHead} from "../drawn-work/DrawnWork";
/** FINAL-doctor.html (13 Dec): the drawn column icons of the imaging lists, by column key. */
const COL_ICON:Record<string,LucideIcon>={patient:User,exam:ScanLine,number:Hash,modality:LayoutDashboard,priority:CircleAlert,screening:ShieldCheck,state:ListChecks,action:MousePointerClick,time:Clock};
const I={size:20,"aria-hidden":true};
/** M12 imaging and radiology workflow screens S01-S07 on the canonical /workforce/clinical/M12-S0x routes (GATED BUILD, Issue #71).
 * Dark by default: the BFF answers 503 module_not_authorized until the module flag and authorization reference are configured, and 503 cell_not_integrated until a trusted cell exists.
 * No clinical content is shipped: screening questions, report templates and critical-finding definitions are governed configuration that is empty by default.
 * No image is displayed or interpreted here; the PACS viewer is an external, authorized integration surface.
 * Flow: request and screening (S02) -> schedule (S03) -> acquisition (S04) -> images (S05) -> report (S06) -> verification (S07) -> receipt by the requester (S01).
 * Every list loads when its screen opens and refreshes itself; a row opened on one screen is carried to the next step with its patient. */
export type Screen="M12-S01"|"M12-S02"|"M12-S03"|"M12-S04"|"M12-S05"|"M12-S06"|"M12-S07";
type Locale="en"|"fr";
type Row={requestId:string;procedureSystem?:string;accessionNumber:string;patientId:string;encounterId?:string;procedureCode:string;procedureDisplay:string;modalityCode:string;priority:string;screeningState:string;lifecycleState:string;version:number;cancelledAt:string|null;indication?:string;contrastRequired?:boolean;worklistStudyUid?:string;/** The latest report version was written by the person signed in. */reportByMe?:boolean;/** Safety questions at arrival: null when they were not asked. */arrivalScreening?:string|null;/** Not paid yet and not checked in (V1249). */paymentHolds?:boolean;paymentState?:string;arrivedAt?:string|null;screeningConfirmReason?:string|null};
type Acquisition={studyInstanceUid:string;outcome:string;numberOfSeries:number;numberOfInstances:number;contrastGiven?:boolean|null;contrastAgent?:string|null;contrastVolumeMl?:string|null;ctdiVolMgy?:string|null;dlpMgyCm?:string|null;dapGyCm2?:string|null;fluoroSeconds?:number|null};
type Report={versionId:string;versionNo:number;kind:string;status:string;findings:string;impression:string;comparison:string;criticalFinding:boolean;authorId:string;rowVersion:number;verifiedBy:string|null;amendmentReasonCode:string|null;amendsVersionId?:string|null;criticalDefinitionId?:string|null;returnReasonCode?:string|null};
type Detail=Row&{/** The safety questions asked at arrival and their reviews, oldest first. */arrivalScreenings?:ArrivalScreening[];screeningAnswers?:Record<string,unknown>;bookings:{bookingId:string;appointmentRef:string;resourceRef:string;startsAt:string;status:string}[];acquisition:Acquisition|null;reports:Report[];events:{seq:number;eventType:string;occurredAt:string;authorizationRef:string}[]};
type VerifyRow={patientId?:string;versionId:string;requestId:string;accessionNumber:string;versionNo:number;kind:string;authorId:string;submittedAt:string;criticalFinding:boolean;rowVersion:number};
type ResultRow={patientId?:string;requestId:string;versionId:string;versionNo:number;kind:string;accessionNumber:string;procedureDisplay:string;criticalFinding:boolean;verifiedAt:string;amendmentReasonCode:string|null};
/** V509: one critical finding to acknowledge, as GET critical-alerts lists it for this user (the service decides who sees it and who may acknowledge it). */
type Attempt={attemptId:string;methodCode:string;outcomeCode:string;attemptedBy:string;attemptedAt:string;reachedStaffId:string|null};
type AlertRow={alertId:string;requestId:string;reportVersionId:string;patientId:string;recipientId:string;accessionNumber:string;procedureDisplay:string;modalityCode:string;reportStatus:string;status:string;version:number;
 raisedAt:string;dueAt:string;ackMinutes:number;escalateToRole:string;escalatedAt:string|null;acknowledgedBy:string|null;acknowledgedAt:string|null;recipientIsMe:boolean;canAcknowledge:boolean;attempts:Attempt[]};
const ATTEMPT_METHODS=["PHONE","PAGER","IN_PERSON","SECURE_MESSAGE"],ATTEMPT_OUTCOMES=["REACHED","NO_ANSWER","LEFT_MESSAGE","WRONG_CONTACT"];
/** What the scan room heard from the patient, for the radiologist who decides. */
const ARRIVAL_WORDS:Record<string,[string,string]>={PREGNANCY:["Could be pregnant","Grossesse possible"],IMPLANT_OR_METAL:["Implant or metal in the body","Implant ou métal dans le corps"],KIDNEY_FUNCTION_CHECKED:["Kidney function checked","Fonction rénale vérifiée"],
 Yes:["Yes","Oui"],No:["No","Non"],"Not applicable":["Does not apply","Sans objet"],"Not needed":["Not needed","Non requise"]};
export function ArrivalAnswers({a,by,lang}:{a:ArrivalScreening;by:string;lang:Locale}){
 const w=(v:unknown)=>ARRIVAL_WORDS[String(v)]?.[lang==="fr"?1:0]??String(v),fr=lang==="fr",yn=(v:boolean|null|undefined)=>w(v?"Yes":"No");
 return <><h3>{fr?"Réponses à l’arrivée":"Answers at arrival"}</h3><p className="form-note">{by}{a.recordedAt?" · "+showTime(a.recordedAt):""}</p><dl className="kv">
  {Object.entries(a.answers??{}).map(([k,v])=><div key={k}><dt>{w(k)}</dt><dd>{w(v)}</dd></div>)}
  <div><dt>{fr?"Allergie au produit de contraste":"Allergy to contrast"}</dt><dd>{yn(a.allergyContrast)}</dd></div>
  <div><dt>{fr?"Allergie à un médicament":"Allergy to a medicine"}</dt><dd>{yn(a.allergyDrugs)}</dd></div>
  <div><dt>{fr?"Allergie au latex":"Allergy to latex"}</dt><dd>{yn(a.allergyLatex)}</dd></div>
  {a.allergyNote&&<div><dt>Note</dt><dd>{a.allergyNote}</dd></div>}</dl></>;
}
type ViewerAnswer={pacs:{available:boolean;reason:string;launchReference?:string};study:Record<string,unknown>};
type ConfigRow={configId:string;configKey:string;version:number;status:string;content?:Record<string,unknown>};
type Slot={appointmentId:string;status:string;patientRef?:string;startsAt:string;resourceCode:string;resourceType:string};
const dict={
 en:{language:"Language",loading:"Loading…",tryAgain:"Try again",notRead:"This list could not be read. This does not mean it is empty.",
  signin:"Your session has ended. Sign in again with your hospital account.",signinLink:"Sign in",forbidden:"Your role does not include this imaging step. Ask your administrator if you need it.",
  dark:"Imaging is not switched on for this hospital. An administrator can switch it on in the hospital settings.",
  denied:"Not done: ",ok:"Saved.",invalid:"Check the marked fields.",all:"All",search:"Search by patient, examination or examination number",modalityFilter:"Show modality",allModalities:"All modalities",
  nothingWaiting:"Nothing waiting.",noMatch:"No request matches this search.",
  number:"Examination no.",patient:"Patient",procedure:"Examination",modality:"Modality",priority:"Priority",screening:"Safety screening",state:"Status",action:"Action",cancelled:"Cancelled",
  open:"Open",openStudy:"Open study",writeReport:"Write report",reviewScreening:"Review screening",schedule:"Schedule",recordAcquisition:"Record acquisition",viewImages:"View images",
  drawnLine:"Imaging requests and their results. Critical results come first.",showing:"Showing {a}–{b} of {n}",
  requestsList:"Imaging requests",scheduleList:"Requests to schedule",acquireList:"Examinations to perform",studyList:"Studies with images",reportList:"Examinations to report",verifyList:"Reports to verify",
  resultsTab:"Results to confirm",resultsNote:"Open the report, then confirm that you have read it. An amended report needs a new confirmation.",
  criticalWaiting:"Critical findings waiting for your confirmation",criticalShort:"Critical finding",amended:"Amended",openResult:"Open report",acknowledge:"Confirm receipt",
  ackTitle:"Confirm receipt of this report?",ackBody:"You confirm that you have read the verified report of {study} for {patient}.",ackCritical:" It reports a critical finding: act on it now.",
  who:"Patient and visit",pickBoth:"Choose the patient and the visit.",exam:"Examination",otherExam:"Examination not in the list",procSystem:"Coding system",procCode:"Examination code",procDisplay:"Examination name",
  indication:"Clinical question",contrast:"Contrast required",yes:"Yes",no:"No",
  noProtocol:"The safety questions asked before an examination are not in force yet, so a request cannot be sent. A radiologist proposes them and the head radiologist approves them, on First-day clinical set-up.",pickModality:"Choose the modality to see its safety screening questions.",
  screenOutcome:"Screening result",cleared:"Cleared: every answer was checked and no risk was found",referred:"Needs review by a radiologist",notCleared:"Not cleared: a risk was found (review required)",unknownOutcome:"Unknown: an answer could not be obtained (review required)",
  answerEach:"Answer every safety question. Write what the patient or the record says; if it cannot be found out, write that.",chooseOutcome:"Choose the screening result. Nothing is cleared by default.",
  sendRequest:"Send imaging request",
  reviewTitle:"Screening waiting for review",approve:"Approve screening",decline:"Decline screening",reasonText:"Reason",reasonHint:"A few words, at least three letters.",
  declineTitle:"Decline this screening?",declineBody:"The examination {study} for {patient} cannot be scheduled after this.",
  day:"Appointment date",slot:"Imaging appointment",noSlot:"No confirmed imaging appointment for this patient on this date. Reception books it under Appointments. A patient who is already here can be checked in from the arrival queue without one, if the hospital allows it.",slotsFailed:"The appointments of this date could not be read. Nothing was changed.",
  book:"Link appointment",bookings:"Appointments",cancel:"Cancel request",cancelTitle:"Cancel this imaging request?",cancelBody:"The request {study} for {patient} will be cancelled. This cannot be undone.",close:"Close",
  study:"Study reference sent to the scanner",studyNote:"Taken from the scanner worklist: the scanner stores the images under this reference.",outcome:"Result",
  contrastGiven:"Contrast given",contrastRequiredNote:"This request needs contrast: say whether it was given.",contrastAgent:"Contrast agent (name and strength)",contrastVolume:"Contrast volume (mL)",
  dose:"Radiation dose (as shown on the scanner)",doseNote:"Copy the values from the scanner dose report. Leave empty when the examination uses no ionising radiation.",ctdi:"CTDIvol (mGy)",dlp:"DLP (mGy·cm)",dap:"Dose-area product (Gy·cm²)",fluoro:"Fluoroscopy time (seconds)",
  numberHint:"A number, up to 4 decimals.",notAnswered:"Not recorded",series:"Number of series",instances:"Number of images",performed:"Performed at",identity:"I checked the patient's identity at the scanner",confirmAcquisition:"Confirm acquisition",acquisition:"Acquisition",
  launch:"Open images in the viewer",noImages:"No images are recorded for this examination yet.",pacsUnavailable:"PACS unavailable. The study metadata below is preserved; no image data is held or shown by Medicuria.",pacsNote:"The external PACS viewer is an integration surface; Medicuria makes no claim of certified image interpretation.",
  launchUsed:"This viewer link was already issued and cannot be issued again. Select Open images in the viewer once more to get a new link.",
  viewerReady:"Open the study in the viewer (new tab)",viewerShort:"The link is for you and this study only and expires within minutes. Ask for it again if it has expired.",
  settingsTab:"Administrator settings",settingsDenied:"Your role cannot open the imaging settings.",
  technique:"Technique",comparison:"Comparison",findings:"Findings",impression:"Impression",template:"Report template",noTemplate:"No template",
  critical:"Critical finding: the doctor must be telephoned",criticalNote:"When the report is signed the requesting clinician is alerted at once and must acknowledge the finding after reading it back. If nobody acknowledges it in time it is escalated.",criticalDef:"Type of critical finding",none:"None",recorded:"Recorded type",
  amend:"Amendment",amendOf:"Amends verified version",amendReason:"Reason for the amendment",
  saveDraft:"Save draft",sign:"Sign and send for verification",draftOpen:"Draft in progress, version",
  signTitle:"Sign this report?",signBody:"You sign the report of {study} for {patient} and send it for verification.",signCritical:" It is flagged as a critical finding.",
  discardTitle:"Unsaved report",discard:"Discard the unsaved report to change request? Cancel to keep editing.",discardConfirm:"Discard",discardClose:"This report has text that is not saved. Close it and discard the text?",
  reports:"Report versions",noReport:"No report has been written yet.",author:"Author",verifiedBy:"Verified by",staffUnknown:"Staff member",returnReason:"Reason for return",
  sod:"The author may verify the report, unless your hospital asks for a second reader.",submitted:"Sent for verification",version:"Version",criticalTab:"Critical findings",
  verify:"Verify report",verifyTitle:"Verify this report?",verifyBody:"You verify the report of {study} for {patient}. It is then released to the requesting clinician.",verifyCritical:" It reports a critical finding: the requester will be asked to confirm receipt.",
  returnReport:"Return to author",print:"Print report",history:"History",next:"Next steps",chart:"Patient chart",followUp:"Order follow-up imaging",note:"Write a note",
  alertsTitle:"Critical findings to acknowledge",alertsNote:"A critical finding stays open until a clinician acknowledges it after reading it back. This is separate from confirming receipt of the report.",
  alertRaised:"Raised",alertDue:"Acknowledge by",alertEscalated:"Escalated",alertEscalatedTo:"Escalated to",alertForYou:"For you",alertNotYours:"You can see it; the doctor who asked, or a doctor caring for the patient, acknowledges it",
  ackAlert:"Acknowledge finding",ackAlertTitle:"Acknowledge this critical finding?",ackAlertBody:"You acknowledge the critical finding of {study} for {patient}.",
  readBack:"I read the finding back to the person who gave it and they confirmed it is correct",ackNoteLabel:"Note (optional)",ackNoteHint:"For example who gave the finding and what you did. Up to 300 characters.",
  attemptsTitle:"Communication attempts",noAttempts:"No attempt recorded yet.",logAttempt:"Record an attempt",attemptMethod:"How",attemptOutcome:"Result",attemptReached:"Clinician reached",chooseOne:"Choose…",saveAttempt:"Save attempt",
  method_PHONE:"Telephone",method_PAGER:"Pager",method_IN_PERSON:"In person",method_SECURE_MESSAGE:"Secure message",
  outcome_REACHED:"Reached",outcome_NO_ANSWER:"No answer",outcome_LEFT_MESSAGE:"Message left",outcome_WRONG_CONTACT:"Wrong contact"},
 fr:{language:"Langue",loading:"Chargement…",tryAgain:"Réessayer",notRead:"Cette liste n'a pas pu être lue. Cela ne signifie pas qu'elle est vide.",
  signin:"Votre session est terminée. Reconnectez-vous avec votre compte hospitalier.",signinLink:"Se connecter",forbidden:"Votre rôle ne comprend pas cette étape d'imagerie. Adressez-vous à votre administrateur si vous en avez besoin.",
  dark:"L'imagerie n'est pas activée pour cet hôpital. Un administrateur peut l'activer dans les paramètres de l'hôpital.",
  denied:"Non effectué : ",ok:"Enregistré.",invalid:"Vérifiez les champs signalés.",all:"Toutes",search:"Rechercher par patient, examen ou numéro d'examen",modalityFilter:"Afficher la modalité",allModalities:"Toutes les modalités",
  nothingWaiting:"Rien en attente.",noMatch:"Aucune demande ne correspond à cette recherche.",
  number:"N° d'examen",patient:"Patient",procedure:"Examen",modality:"Modalité",priority:"Priorité",screening:"Dépistage de sécurité",state:"État",action:"Action",cancelled:"Annulée",
  open:"Ouvrir",openStudy:"Ouvrir l'étude",writeReport:"Rédiger le compte rendu",reviewScreening:"Relire le dépistage",schedule:"Planifier",recordAcquisition:"Saisir l'acquisition",viewImages:"Voir les images",
  drawnLine:"Les demandes d'imagerie et leurs résultats. Les résultats critiques d'abord.",showing:"Affichage {a}–{b} sur {n}",
  requestsList:"Demandes d'imagerie",scheduleList:"Demandes à planifier",acquireList:"Examens à réaliser",studyList:"Études avec images",reportList:"Examens à interpréter",verifyList:"Comptes rendus à vérifier",
  resultsTab:"Résultats à confirmer",resultsNote:"Ouvrez le compte rendu, puis confirmez que vous l'avez lu. Un compte rendu rectifié exige une nouvelle confirmation.",
  criticalWaiting:"Découvertes critiques en attente de votre confirmation",criticalShort:"Découverte critique",amended:"Rectifié",openResult:"Ouvrir le compte rendu",acknowledge:"Confirmer la réception",
  ackTitle:"Confirmer la réception de ce compte rendu ?",ackBody:"Vous confirmez avoir lu le compte rendu vérifié de {study} pour {patient}.",ackCritical:" Il signale une découverte critique : agissez maintenant.",
  who:"Patient et séjour",pickBoth:"Choisissez le patient et le séjour.",exam:"Examen",otherExam:"Examen absent de la liste",procSystem:"Système de codage",procCode:"Code de l'examen",procDisplay:"Nom de l'examen",
  indication:"Question clinique",contrast:"Produit de contraste requis",yes:"Oui",no:"Non",
  noProtocol:"Les questions de sécurité posées avant un examen ne sont pas encore en vigueur : une demande ne peut pas être envoyée. Un radiologue les propose et le radiologue responsable du service les approuve, sur la page Mise en service clinique.",pickModality:"Choisissez la modalité pour voir ses questions de dépistage de sécurité.",
  screenOutcome:"Résultat du dépistage",cleared:"Validé : chaque réponse a été vérifiée, aucun risque trouvé",referred:"À relire par un radiologue",notCleared:"Non validé : un risque a été trouvé (relecture requise)",unknownOutcome:"Inconnu : une réponse n'a pas pu être obtenue (relecture requise)",
  answerEach:"Répondez à chaque question de sécurité. Notez ce que disent le patient ou le dossier ; si l'information est introuvable, notez-le.",chooseOutcome:"Choisissez le résultat du dépistage. Rien n'est validé par défaut.",
  sendRequest:"Envoyer la demande d'imagerie",
  reviewTitle:"Dépistages en attente de relecture",approve:"Approuver le dépistage",decline:"Refuser le dépistage",reasonText:"Motif",reasonHint:"Quelques mots, au moins trois lettres.",
  declineTitle:"Refuser ce dépistage ?",declineBody:"L'examen {study} pour {patient} ne pourra plus être planifié.",
  day:"Date du rendez-vous",slot:"Rendez-vous d'imagerie",noSlot:"Aucun rendez-vous d'imagerie confirmé pour ce patient à cette date. L’accueil le prend dans Rendez-vous. Un patient déjà présent peut être enregistré sans rendez-vous depuis la file d’arrivée, si l’hôpital le permet.",slotsFailed:"Les rendez-vous de cette date n'ont pas pu être lus. Rien n'a été modifié.",
  book:"Lier le rendez-vous",bookings:"Rendez-vous",cancel:"Annuler la demande",cancelTitle:"Annuler cette demande d'imagerie ?",cancelBody:"La demande {study} pour {patient} sera annulée. Cette action est définitive.",close:"Fermer",
  study:"Référence de l'étude envoyée au scanner",studyNote:"Reprise de la liste de travail du scanner : le scanner enregistre les images sous cette référence.",outcome:"Résultat",
  contrastGiven:"Produit de contraste administré",contrastRequiredNote:"Cette demande exige un produit de contraste : indiquez s'il a été administré.",contrastAgent:"Produit de contraste (nom et concentration)",contrastVolume:"Volume de contraste (mL)",
  dose:"Dose de rayonnement (telle qu'affichée par le scanner)",doseNote:"Recopiez les valeurs du rapport de dose du scanner. Laissez vide si l'examen n'utilise pas de rayonnement ionisant.",ctdi:"CTDIvol (mGy)",dlp:"PDL (mGy·cm)",dap:"Produit dose-surface (Gy·cm²)",fluoro:"Durée de scopie (secondes)",
  numberHint:"Un nombre, jusqu'à 4 décimales.",notAnswered:"Non renseigné",series:"Nombre de séries",instances:"Nombre d'images",performed:"Réalisé le",identity:"J'ai vérifié à nouveau l'identité du patient à l'appareil",confirmAcquisition:"Confirmer l'acquisition",acquisition:"Acquisition",
  launch:"Ouvrir les images dans la visionneuse",noImages:"Aucune image n'est encore enregistrée pour cet examen.",pacsUnavailable:"PACS indisponible. Les métadonnées de l'étude ci-dessous sont conservées ; Medicuria ne détient ni n'affiche aucune image.",pacsNote:"Le visualiseur PACS externe est une surface d'intégration ; Medicuria ne revendique aucune interprétation d'image certifiée.",
  launchUsed:"Ce lien de la visionneuse a déjà été émis et ne peut pas l'être de nouveau. Sélectionnez encore Ouvrir les images dans la visionneuse pour obtenir un nouveau lien.",
  viewerReady:"Ouvrir l'étude dans la visionneuse (nouvel onglet)",viewerShort:"Le lien est réservé à vous et à cette étude et expire en quelques minutes. Redemandez-le s'il a expiré.",
  settingsTab:"Paramètres administrateur",settingsDenied:"Votre rôle ne permet pas d’ouvrir les paramètres d’imagerie.",
  technique:"Technique",comparison:"Comparaison",findings:"Constatations",impression:"Conclusion",template:"Modèle de compte rendu",noTemplate:"Aucun modèle",
  critical:"Découverte critique : le médecin doit être appelé",criticalNote:"À la signature du compte rendu, le clinicien demandeur est alerté aussitôt et doit accuser réception de la découverte après l'avoir relue. Sans accusé de réception à temps, elle est escaladée.",criticalDef:"Type de découverte critique",none:"Aucun",recorded:"Type enregistré",
  amend:"Rectificatif",amendOf:"Rectifie la version vérifiée",amendReason:"Motif du rectificatif",
  saveDraft:"Enregistrer le brouillon",sign:"Signer et envoyer pour vérification",draftOpen:"Brouillon en cours, version",
  signTitle:"Signer ce compte rendu ?",signBody:"Vous signez le compte rendu de {study} pour {patient} et l'envoyez pour vérification.",signCritical:" Il est signalé comme découverte critique.",
  discardTitle:"Compte rendu non enregistré",discard:"Abandonner le compte rendu non enregistré pour changer de demande ? Annulez pour continuer la saisie.",discardConfirm:"Abandonner",discardClose:"Ce compte rendu contient du texte non enregistré. Le fermer et abandonner ce texte ?",
  reports:"Versions du compte rendu",noReport:"Aucun compte rendu n'a encore été rédigé.",author:"Auteur",verifiedBy:"Vérifié par",staffUnknown:"Membre du personnel",returnReason:"Motif du renvoi",
  sod:"L’auteur peut vérifier le compte rendu, sauf si votre hôpital demande un second lecteur.",submitted:"Envoyé pour vérification",version:"Version",criticalTab:"Découvertes critiques",
  verify:"Vérifier le compte rendu",verifyTitle:"Vérifier ce compte rendu ?",verifyBody:"Vous vérifiez le compte rendu de {study} pour {patient}. Il est ensuite transmis au clinicien demandeur.",verifyCritical:" Il signale une découverte critique : le demandeur devra en confirmer la réception.",
  returnReport:"Renvoyer à l'auteur",print:"Imprimer le compte rendu",history:"Historique",next:"Étapes suivantes",chart:"Dossier patient",followUp:"Demander une imagerie de suivi",note:"Rédiger une note",
  alertsTitle:"Découvertes critiques à prendre en compte",alertsNote:"Une découverte critique reste ouverte jusqu'à ce qu'un clinicien en accuse réception après l'avoir relue. Cela ne remplace pas la confirmation de réception du compte rendu.",
  alertRaised:"Signalée",alertDue:"Accusé de réception avant",alertEscalated:"Escaladée",alertEscalatedTo:"Escaladée vers",alertForYou:"Pour vous",alertNotYours:"Vous la voyez ; le médecin demandeur, ou un médecin qui suit le patient, en accuse réception",
  ackAlert:"Accuser réception",ackAlertTitle:"Accuser réception de cette découverte critique ?",ackAlertBody:"Vous accusez réception de la découverte critique de {study} pour {patient}.",
  readBack:"J'ai relu la découverte à la personne qui l'a transmise et elle a confirmé qu'elle est exacte",ackNoteLabel:"Note (facultative)",ackNoteHint:"Par exemple qui a transmis la découverte et ce que vous avez fait. 300 caractères au plus.",
  attemptsTitle:"Tentatives de communication",noAttempts:"Aucune tentative enregistrée.",logAttempt:"Enregistrer une tentative",attemptMethod:"Moyen",attemptOutcome:"Résultat",attemptReached:"Clinicien joint",chooseOne:"Choisir…",saveAttempt:"Enregistrer la tentative",
  method_PHONE:"Téléphone",method_PAGER:"Bip",method_IN_PERSON:"En personne",method_SECURE_MESSAGE:"Message sécurisé",
  outcome_REACHED:"Joint",outcome_NO_ANSWER:"Pas de réponse",outcome_LEFT_MESSAGE:"Message laissé",outcome_WRONG_CONTACT:"Mauvais contact"}
} as const;
type Text={[K in keyof typeof dict["en"]]:string};
const initialForm=()=>({request:"",patient:"",encounter:"",procSystem:"LOCAL",procCode:"",procDisplay:"",modality:"",priority:"ROUTINE",indication:"",contrast:false,screenOutcome:"",screenWhy:"",answers:{} as Record<string,string>,
  appointment:"",day:"",reasonText:"",outcome:"COMPLETED",series:"1",instances:"1",performed:"",machine:"",identity:false,contrastGiven:"",contrastAgent:"",contrastVolume:"",ctdi:"",dlp:"",dap:"",fluoro:"",unpaidWhy:"",findings:"",impression:"",comparison:"",critical:false,criticalDef:"",amends:"",amendReason:""});
type FormState=ReturnType<typeof initialForm>;
type MachineChoice={machineId:string;name:string;room:string;modalityCode:string;stateCode:string};
const reportKey=(f:Pick<FormState,"findings"|"impression"|"comparison"|"critical"|"criticalDef"|"amends"|"amendReason">)=>JSON.stringify([f.findings,f.impression,f.comparison,f.critical,f.criticalDef,f.amends,f.amendReason]);
const EMPTY_REPORT=reportKey(initialForm());
const blankReport={findings:"",impression:"",comparison:"",critical:false,criticalDef:"",amends:"",amendReason:""};
const SCREEN_OUTCOMES=["CLEARED","NOT_CLEARED","UNKNOWN","REFERRED_TO_REVIEWER"];
/** A recorded measurement, sent as a decimal string; empty means not recorded. */
const DECIMAL=/^[0-9]{1,8}([.][0-9]{1,4})?$/;
const decimalOk=(v:string)=>!v.trim()||DECIMAL.test(v.trim().replace(",","."));
const decimal=(v:string)=>v.trim().replace(",",".");
const screeningDone=(r:Row)=>r.screeningState==="CLEARED"||r.screeningState==="REVIEW_APPROVED";
const URGENCY:Record<string,number>={STAT:0,ASAP:1,URGENT:2,ROUTINE:3};
const priorityTone=(p:string):Tone|undefined=>badgeTone(p);
/** Most urgent first; the service order (longest waiting first) is kept inside one priority. */
const urgentFirst=<T extends {priority:string}>(rows:T[])=>rows.map((r,i)=>[r,i] as const).sort((a,b)=>(URGENCY[a[0].priority]??9)-(URGENCY[b[0].priority]??9)||a[1]-b[1]).map(x=>x[0]);
/** Staff write a reason in their own words; the service stores it as a code. */
const reasonCode=(words:string)=>words.normalize("NFD").replace(/[̀-ͯ]/g,"").toUpperCase().replace(/[^A-Z0-9]+/g,"_").replace(/^[_0-9]+|_+$/g,"").slice(0,64);
const reasonWords=(code:string|null|undefined,lang:string)=>code?stateLabel(code,lang):"—";
const fill=(text:string,values:Record<string,string>)=>text.replace(/\{(\w+)\}/g,(_,k:string)=>values[k]??"");
const stateKey=(r:Row)=>r.cancelledAt?"CANCELLED":r.lifecycleState;
/** A request opened on one imaging screen is handed to the next one in memory, never in the address. */
let carried:{id:string;expires:number}|null=null;
export const carry=(id:string)=>{carried={id,expires:Date.now()+60_000};};
export const takeCarried=()=>{const value=carried;carried=null;return value&&value.expires>=Date.now()?value.id:"";};
/** The last examination this person opened, for "Resume" on the home page. In memory only, and forgotten when somebody else signs in. */
let opened="";
export const rememberOpened=(id:string)=>{opened=id;};
export const lastOpenedRequest=()=>opened;
if(typeof window!=="undefined")window.addEventListener(SESSION_RESET,event=>{if(!samePersonReset(event))opened="";});
const plainClick=(event:ReactMouseEvent)=>!event.defaultPrevented&&event.button===0&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey;
/** Drawing 8 status tabs (.tabs, button.on, "Label n"), keeping the tab roles and arrow keys that the tab panels rely on. */
function ImTabs<K extends string>({tabs,active,onChange,label,idPrefix}:{tabs:readonly {key:K;label:string;count?:number;icon?:LucideIcon}[];active:K;onChange:(key:K)=>void;label:string;idPrefix:string}){
 const refs=useRef<(HTMLButtonElement|null)[]>([]);
 const move=(i:number)=>{const n=(i+tabs.length)%tabs.length,next=tabs[n];if(!next)return;onChange(next.key);refs.current[n]?.focus();};
 return <div role="tablist" aria-label={label} className="tabs">{tabs.map((tab,index)=>{const selected=tab.key===active,Ic=tab.icon;
  return <button key={tab.key} ref={el=>{refs.current[index]=el;}} type="button" role="tab" id={idPrefix+"-tab-"+tab.key} aria-selected={selected} aria-controls={idPrefix+"-panel-"+tab.key} tabIndex={selected?0:-1} className={selected?"on":undefined} onClick={()=>onChange(tab.key)}
   onKeyDown={e=>{const k=e.key;if(k==="ArrowRight"||k==="ArrowLeft"||k==="Home"||k==="End"){e.preventDefault();move(k==="ArrowRight"?index+1:k==="ArrowLeft"?index-1:k==="Home"?0:tabs.length-1);}}}>
   {Ic&&<Ic aria-hidden="true"/>}{tab.label}{tab.count!==undefined&&<> {tab.count}</>}</button>;})}</div>;
}
export function ImagingWorkbench({screen}:{screen:Screen}){
 // The menu opens the imaging settings at ?view=settings on the study screen (audit W5-10); there is no settings tab, so the page never repeats the sidebar.
 const address=useSearchParams();
 const settingsView=screen==="M12-S05"&&address?.get("view")==="settings";
 useFacilityProfile();const rules=useImagingSettings();
 const [lang,setLang]=useShellLanguage();const t:Text=dict[lang];
 // Questions asked while a record is open use that dialog's own bar (no stacked modal).
 const {ask,dialog,bridge}=useInFrontAwareConfirm(lang);
 const staffList=useStaffNames();
 const [f,setF]=useState(initialForm);
 const [rows,setRows]=useState<Row[]|null>(null),[queue,setQueue]=useState<VerifyRow[]|null>(null),[results,setResults]=useState<ResultRow[]|null>(null);
 const [alerts,setAlerts]=useState<AlertRow[]|null>(null),[ackFor,setAckFor]=useState(""),[readBack,setReadBack]=useState(false),[ackNote,setAckNote]=useState("");
 const [attemptFor,setAttemptFor]=useState(""),[attempt,setAttempt]=useState({method:"",outcome:"",reached:""});
 const focusAlert=useRef(address?.get("alert")??"");
 const [protocols,setProtocols]=useState<ConfigRow[]|null>(null),[definitions,setDefinitions]=useState<ConfigRow[]|null>(null),[templates,setTemplates]=useState<ConfigRow[]|null>(null);
 const [failures,setFailures]=useState<Record<string,ReadFailure|null>>({});
 const [loadedDetail,setDetail]=useState<Detail|null>(null),[viewer,setViewer]=useState<ViewerAnswer|null>(null);
 const mayBook=useMayRead("imagingBook"),mayVerify=useMayRead("imagingVerify"),mayAcquire=useMayRead("imagingAcquire"),maySchedule=useMayRead("imagingSchedule"),mayReport=useMayRead("imagingReport"),mayView=useMayRead("imagingViewer"),mayRequest=useMayRead("imagingRequest"),mayCancel=useMayRead("imagingCancel");
 const mayPropose=useMayRead("imagingDraft");
 /** The hospital has no examination list yet: the fields to type one are open. And the type of the examination chosen from the list. */
 const [typeByHand,setTypeByHand]=useState(false),[pickedType,setPickedType]=useState("");
 const [slots,setSlots]=useState<Slot[]|null>(null),[slotsFailure,setSlotsFailure]=useState<ReadFailure|null>(null);
 const [machines,setMachines]=useState<MachineChoice[]|null>(null);
 const [target,setTarget]=useState<{id:string;mode:"book"|"acquire"}|null>(null),[tried,setTried]=useState("");
 const [tab,setTab]=useState("all"),[search,setSearch]=useState(""),[modalityFilter,setModalityFilter]=useState("");
 const [state,setState]=useState<"open"|"signin"|"forbidden"|"dark"|"cell">("open");
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const pending=useRef(false),live=useRef(true),scopeEpoch=useRef(0),listEpoch=useRef(0),detailEpoch=useRef(0),reads=useRef<Record<string,number>>({}),selected=useRef(""),commands=useRef<Record<string,string>>({}),slotTicket=useRef(0);
 const arrival=useRef<{id:string;screen:Screen}|null>(null);
 const baseline=useRef(EMPTY_REPORT),current=useRef(f);current.current=f;
 const dirty=useRef(false);dirty.current=reportKey(f)!==baseline.current;
 const words=useRef(t);words.current=t;const locale=useRef(lang);locale.current=lang;
 const detail=loadedDetail?.requestId===f.request.trim().toLowerCase()?loadedDetail:null;
 const settingsAllowed=useImagingSettingsAccess(screen==="M12-S05"&&state==="open");
 const confirmDiscard=useCallback(async()=>{if(pending.current)return false;if(!dirty.current)return true;return confirmAccessible(words.current.discard,locale.current,{title:words.current.discardTitle,confirmLabel:words.current.discardConfirm,tone:"danger"});},[]);
 const resetReport=useCallback(()=>{dirty.current=false;baseline.current=EMPTY_REPORT;setF(previous=>({...previous,...blankReport}));},[]);
 const clearPrivate=useCallback(()=>{scopeEpoch.current++;listEpoch.current++;detailEpoch.current++;slotTicket.current++;reads.current={};selected.current="";dirty.current=false;baseline.current=EMPTY_REPORT;commands.current={};setF(initialForm());setDetail(null);setViewer(null);setRows(null);setQueue(null);setResults(null);setAlerts(null);setAckFor("");setReadBack(false);setAckNote("");setAttemptFor("");setProtocols(null);setDefinitions(null);setTemplates(null);setFailures({});setSlots(null);setTarget(null);setTried("");setTab("all");setSearch("");},[]);
 useEffect(()=>{live.current=true;return()=>{live.current=false;scopeEpoch.current++;listEpoch.current++;detailEpoch.current++;};},[]);
 const previousScreen=useRef(screen);useEffect(()=>{if(previousScreen.current!==screen){previousScreen.current=screen;arrival.current=null;clearPrivate();setState("open");setNotice("");}},[screen,clearPrivate]);
 const [seeded,setSeeded]=useState(false),opened=useRef(false);
 useEffect(()=>{
  if(screen!=="M12-S02")return;
  // The shared patient context: a patient handed over from the chart or a list is requested for at once, never searched for again.
  const handed=takeActivePatient();
  if(handed)setF(previous=>({...previous,patient:handed.patient,encounter:handed.encounter}));
  setSeeded(true);
 },[screen]);
 useEffect(()=>{const unload=(event:BeforeUnloadEvent)=>{if(dirty.current||pending.current){event.preventDefault();event.returnValue="";}};const click=(event:MouseEvent)=>{if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;if(!dirty.current&&!pending.current)return;const anchor=(event.target as Element|null)?.closest?.("a[href]");if(!(anchor instanceof HTMLAnchorElement)||anchor.hasAttribute("download")||anchor.target&&anchor.target!=="_self")return;const next=linkAddress(anchor);if(next.origin===location.origin&&next.pathname===fullAddress().pathname&&next.search===fullAddress().search&&next.hash)return;event.preventDefault();event.stopImmediatePropagation();void confirmDiscard().then(ok=>{if(ok){dirty.current=false;location.assign(anchor.href);}});};window.addEventListener("beforeunload",unload);document.addEventListener("click",click,true);return()=>{window.removeEventListener("beforeunload",unload);document.removeEventListener("click",click,true);};},[confirmDiscard]);
 const set=<K extends keyof FormState>(k:K)=>(v:FormState[K])=>{if(pending.current)return;if(k==="request")detailEpoch.current++;setF(previous=>({...previous,[k]:v}));};
 /** A refusal that concerns the whole screen (no session, no permission, imaging switched off) replaces its content. */
 const gate=useCallback((status:number,error:string,wholeScreen=false)=>{
  const next=error==="module_not_authorized"?"dark":error==="cell_not_integrated"?"cell":status===401?"signin":status===403&&wholeScreen?"forbidden":null;
  // The sign-in ended: the report and the command ids stay for the same person; only a page that never opened shows the sign-in message.
  if(next==="signin"){setState(stayOpen(opened.current?"open":"signin","signin"));if(opened.current)setNotice(SIGN_IN_AGAIN[locale.current==="fr"?"fr":"en"]);return true;}
  if(next){clearPrivate();setState(next);}
  return !!next;
 },[clearPrivate]);
 useForgetOnNewPerson(clearPrivate);
 // A list belongs to the person and the screen, not to the request opened in front of it: opening a request (scopeEpoch) never throws a list read away.
 // It did: a request carried from the previous step was opened while the list was still being read, and the page said "Loading" until the next
 // refresh, 30 seconds later (launch test of 28 December 2026).
 const readCurrent=useCallback(async<T,>(route:string)=>{const generation=listEpoch.current,ticket=(reads.current[route]??0)+1;reads.current[route]=ticket;const result=await imaging<T>("GET",route);return live.current&&generation===listEpoch.current&&reads.current[route]===ticket?result:null;},[]);
 /** One list read. A background refresh keeps the rows on screen when it fails; a refused settings list never closes the screen. */
 const read=useCallback(async<T,>(name:string,route:string,apply:(items:T[]|null)=>void,quiet:boolean,gated=true)=>{
  const r=await readCurrent<{items:T[]}>(route);if(!r)return;
  if(r.ok&&Array.isArray(r.data?.items)){opened.current=true;apply(r.data.items);setFailures(previous=>previous[name]?{...previous,[name]:null}:previous);return;}
  if(quiet)return;
  const failure=r.ok?{status:503,code:"invalid_response"}:{status:r.status,code:r.error};
  if(failure.status===401&&opened.current&&gated){gate(401,failure.code);return;}
  apply(null);
  if(!gated||!gate(failure.status,failure.code,true))setFailures(previous=>({...previous,[name]:failure}));
 },[readCurrent,gate]);
 const listName=screen==="M12-S02"?"screening":screen==="M12-S03"?"schedule":screen==="M12-S04"?"acquisition":"requests";
 const loadAll=useCallback(async(quiet=false)=>{
  const active=(apply:(items:ConfigRow[]|null)=>void)=>(items:ConfigRow[]|null)=>apply(items&&items.filter(x=>x.status==="ACTIVE"));
  const jobs:Promise<void>[]=[];
  if(screen==="M12-S07")jobs.push(read<VerifyRow>("queue","worklists/verification",setQueue,quiet));
  else jobs.push(read<Row>("rows","worklists/"+listName,setRows,quiet));
  if(screen==="M12-S01")jobs.push(read<ResultRow>("results","worklists/results",setResults,quiet));
  // Open critical findings: a refusal of this list (for example a role without imaging:read) never closes the screen.
  if(screen==="M12-S01")jobs.push(read<AlertRow>("alerts","critical-alerts?state=open",setAlerts,quiet,false));
  // The machine register, to name the machine used; a refusal of it never closes the screen.
  if(screen==="M12-S04")jobs.push(read<MachineChoice>("machines","worklists/machines",setMachines,quiet,false));
  if(screen==="M12-S02"&&!quiet)jobs.push(read<ConfigRow>("protocols","config/screening-protocols",active(setProtocols),false));
  if(screen==="M12-S06"&&!quiet)jobs.push(read<ConfigRow>("definitions","config/critical-finding-definitions",active(setDefinitions),false,false),read<ConfigRow>("templates","config/report-templates",active(setTemplates),false,false));
  await Promise.all(jobs);
 },[screen,listName,read]);
 // Background refresh of the open lists: notices, the selection and typed values stay.
 useAutoRefresh(()=>loadAll(true),state==="open");
 const open=useCallback(async(id:string,refresh=false)=>{
  if(pending.current&&!refresh)return;
  if(!uuid.test(id)){setNotice(words.current.invalid);return;}const requested=id.toLowerCase(),change=selected.current!==requested;
  if(change&&!refresh&&!(await confirmDiscard())){setF(previous=>({...previous,request:selected.current}));return;}
  if(change){resetReport();scopeEpoch.current++;}selected.current=requested;
  const generation=scopeEpoch.current,ticket=++detailEpoch.current;setF(previous=>({...previous,request:requested,...(change?{reasonText:""}:{})}));setDetail(null);setViewer(null);
  const r=await imaging<Detail>("GET","requests/"+requested);
  if(!live.current||ticket!==detailEpoch.current||generation!==scopeEpoch.current||selected.current!==requested)return;
  if(!r.ok){if(!gate(r.status,r.error)){selected.current="";resetReport();setF(previous=>({...previous,request:""}));setNotice(refusedWith(words.current.denied,r.error,serverMessage(r.error,locale.current)));}return;}
  if(!r.data||r.data.requestId!==requested||!uuid.test(r.data.patientId)||!Array.isArray(r.data.reports)||!Array.isArray(r.data.bookings)||!Array.isArray(r.data.events)){selected.current="";resetReport();setF(previous=>({...previous,request:""}));setNotice(words.current.notRead);return;}
  // The saved draft is brought into the editor, but never over text that is not saved yet.
  if(screen==="M12-S06"&&(change||reportKey(current.current)===baseline.current)){
   // A report sent back by the second reader is corrected from its own text, never written again from an empty page.
   const last=[...r.data.reports].sort((x,y)=>y.versionNo-x.versionNo)[0],d=r.data.reports.find(x=>x.status==="DRAFT")??(last?.status==="RETURNED"?last:undefined);
   const values=d?{findings:d.findings,impression:d.impression,comparison:d.comparison,critical:d.criticalFinding,criticalDef:d.criticalDefinitionId??"",amends:d.amendsVersionId??"",amendReason:reasonWords(d.amendmentReasonCode,lang).replace("—","")}:blankReport;
   baseline.current=reportKey(values);setF(previous=>({...previous,...values}));
  }
  setDetail(r.data);if(!refresh)setNotice("");
 },[screen,gate,confirmDiscard,resetReport]);
 // Pending work is shown when the screen opens; a request carried from the previous step is opened with its patient.
 useEffect(()=>{
  void loadAll();
  const fresh=takeCarried();if(fresh)arrival.current={id:fresh,screen};
  const id=arrival.current?.screen===screen?arrival.current.id:"";
  if(!id)return;
  if(screen==="M12-S03")setTarget({id,mode:"book"});else if(screen==="M12-S04")setTarget({id,mode:"acquire"});else void open(id);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once per screen; a language switch must not reload over typed values
 },[screen]);
 // A link to one alert (?alert=<id>, from the doctor's home or a message) opens its acknowledgement once the list is read.
 useEffect(()=>{const id=focusAlert.current.toLowerCase();if(!alerts||!uuid.test(id))return;focusAlert.current="";if(alerts.some(a=>a.alertId===id&&a.canAcknowledge)){setAckFor(id);setReadBack(false);setAckNote("");}},[alerts]);
 // The booking list holds only cleared requests. One opened from its own page to be cancelled is read by itself: it can be cancelled, not booked.
 const [single,setSingle]=useState<Row|null>(null);
 const identities=usePatientIdentities([...new Set([...(rows??[]),...(queue??[]),...(results??[]),...(alerts??[]),...(detail?[detail]:[]),...(single?[single]:[])].map(r=>r.patientId??"").concat(f.patient).filter(id=>uuid.test(id)))]);
 const who=(id:string|undefined)=>patientLabel(id?identities[id]:undefined,lang);
 const staff=(id:string|null)=>id?colleague(staffList,id)?.displayName??t.staffUnknown:"—";
 const studyName=(r:{procedureDisplay?:string;accessionNumber:string})=>r.procedureDisplay?r.procedureDisplay+" ("+r.accessionNumber+")":r.accessionNumber;
 const named=(r:{patientId?:string;procedureDisplay?:string;accessionNumber:string})=>({patient:who(r.patientId),study:studyName(r)});
 /** The command id of an action is kept until the service gives a definite answer, so a retry after an outage cannot act twice. */
 const run=async(route:string,body:Record<string,unknown>,after?:()=>Promise<void>|void):Promise<Record<string,unknown>|null>=>{
  if(pending.current)return null;pending.current=true;const generation=scopeEpoch.current;setBusy(true);setNotice("");
  const key=route+JSON.stringify(body),commandId=commands.current[key]??=uuidV4();
  try{
   const r=await imaging<Record<string,unknown>>("POST",route,{commandId,...body});
   if(r.ok||(r.status>0&&r.status<500&&r.status!==401))delete commands.current[key];
   if(!live.current||generation!==scopeEpoch.current)return null;
   if(!r.ok){if(!gate(r.status,r.error))setNotice(refusedWith(t.denied,r.error,serverMessage(r.error!=="separation_of_duties"||route.startsWith("reports/")?r.error:route.endsWith("/arrival-screening-review")||route.endsWith("/screening-review")?"screening_second_person":r.error,lang)));return null;}
   baseline.current=reportKey(current.current);setTried("");setNotice(t.ok);if(after)await after();
   await loadAll(true);
   if(detail&&generation===scopeEpoch.current&&selected.current===detail.requestId)await open(detail.requestId,true);
   return r.data??{};
  }finally{pending.current=false;if(live.current)setBusy(false);}
 };
 const invalid=(form:string)=>{setTried(form);setNotice(t.invalid);};
 const resetTarget=()=>{slotTicket.current++;arrival.current=null;setTarget(null);setSlots(null);setSlotsFailure(null);setTried("");setF(previous=>({...previous,appointment:"",day:"",modality:"",outcome:"COMPLETED",series:"1",instances:"1",performed:"",machine:"",identity:false,contrastGiven:"",contrastAgent:"",contrastVolume:"",ctdi:"",dlp:"",dap:"",fluoro:"",reasonText:"",unpaidWhy:""}));};
 const choose=(r:Row,mode:"book"|"acquire")=>{resetTarget();setNotice("");setTarget({id:r.requestId,mode});};
 const listedRow=rows?.find(r=>r.requestId===target?.id)??null,chosen=listedRow??(target?.mode==="book"&&single?.requestId===target.id?single:null);
 const alone=screen==="M12-S03"&&target?.mode==="book"&&rows&&!listedRow?target.id.toLowerCase():"";
 useEffect(()=>{
  if(!alone){setSingle(null);return;}
  let on=true;const generation=scopeEpoch.current;
  void imaging<Detail>("GET","requests/"+alone).then(r=>{
   if(!on||!live.current||generation!==scopeEpoch.current)return;
   if(r.ok&&r.data?.requestId===alone&&!r.data.cancelledAt&&["REQUESTED","SCHEDULED"].includes(r.data.lifecycleState)){setSingle(r.data);return;}
   if(!r.ok&&r.status!==401&&r.status!==403&&single?.requestId===alone)return; // a failed refresh keeps the open form
   setSingle(null);
   if(r.ok){setTarget(null);setNotice(locale.current==="fr"?"Cet examen est déjà annulé ou réalisé : il ne peut plus être programmé ni annulé.":"This examination is already cancelled or performed: it can no longer be booked or cancelled.");}
   else if(!gate(r.status,r.error))setNotice(refusedWith(words.current.denied,r.error,serverMessage(r.error,locale.current)));
  });
  return()=>{on=false;};
 },[alone,rows]); // eslint-disable-line react-hooks/exhaustive-deps -- read again with each refresh of the list, so its version is the current one
 const acquiredModality=chosen?.modalityCode||"";
 /** Projection radiography and mammography: a dose-area product, never a CT dose index or a fluoroscopy time. */
 const plainXray=["DX","CR","MG"].includes(acquiredModality);
 /** The machines that can have made this examination: in use, and of its kind. An X-ray room is registered as CR, DX or DR; each makes the X-rays asked under the others. */
 const kindOf=(code:string)=>["CR","DX","DR","XR"].includes(code)?"XR":code;
 const usable=(machines??[]).filter(m=>m.stateCode!=="OUT_OF_SERVICE"&&(!acquiredModality||kindOf(m.modalityCode)===kindOf(acquiredModality)));
 const loadSlots=async(day:string,patient:string)=>{
  const mine=++slotTicket.current;setF(previous=>({...previous,day,appointment:""}));setSlots(null);setSlotsFailure(null);
  const from=new Date(day+"T00:00:00");if(!day||Number.isNaN(from.getTime()))return;
  // The list gives 100 appointments at most: a full answer is read again in two halves, so a busy day hides nobody.
  const read=async(start:number,end:number):Promise<Awaited<ReturnType<typeof api<{items:Slot[]}>>>>=>{
   const got=await api<{items:Slot[]}>("GET","appointments/day",{query:{from:new Date(start).toISOString(),to:new Date(end).toISOString(),limit:100}});
   if(!got.ok||(got.data?.items?.length??0)<100||end-start<=900000)return got;
   const middle=start+Math.floor((end-start)/2),[a,b]=[await read(start,middle),await read(middle,end)];
   if(!a.ok||!b.ok)return a.ok?b:a;
   return {...a,data:{...a.data,items:[...new Map([...a.data.items,...b.data.items].map(x=>[JSON.stringify(x),x])).values()]}};
  };
  const r=await read(from.getTime(),from.getTime()+86400000);
  if(!live.current||mine!==slotTicket.current)return;
  if(r.ok&&Array.isArray(r.data?.items)){
   const own=r.data.items.filter(x=>x.resourceType==="IMAGING"&&x.patientRef?.toLowerCase()===patient&&(x.status==="CONFIRMED"||x.status==="ARRIVED"));
   setSlots(own);
   // The only appointment of the patient on that day is chosen; it can still be changed.
   if(own.length===1)setF(previous=>({...previous,appointment:own[0]!.appointmentId}));
  }
  else setSlotsFailure(r.ok?{status:503,code:"invalid_response"}:{status:r.status,code:r.error});
 };
 // The opened form starts from what is known: today for a booking; now, and the only machine of that kind, for a scan. Each is set once and can be changed.
 const formFor=chosen&&target?target.mode+chosen.requestId:"",machineSet=useRef("");
 useEffect(()=>{
  if(!formFor||!chosen){machineSet.current="";return;}
  if(target?.mode==="book")void loadSlots(facilityToday(),chosen.patientId.toLowerCase());
  else setF(previous=>previous.performed?previous:{...previous,performed:facilityNowInput()});
 },[formFor]); // eslint-disable-line react-hooks/exhaustive-deps -- once for each opened form; a refreshed list must not reset it
 useEffect(()=>{
  if(target?.mode!=="acquire"||!formFor||!machines||machineSet.current===formFor)return;
  machineSet.current=formFor;const only=usable.length===1&&usable[0]!.stateCode==="IN_SERVICE"?usable[0]!.machineId:"";
  if(only)setF(previous=>previous.machine?previous:{...previous,machine:only});
 },[formFor,machines]); // eslint-disable-line react-hooks/exhaustive-deps -- once for each opened form, when the machines are read
 const modalities=[...new Set(protocols?.map(p=>p.configKey)??[])];
 const protocol=protocols?.find(p=>p.configKey===f.modality);
 const questions=protocol?protocolQuestions(protocol.content,lang):[];
 /** The wording of a saved screening answer's question, from the approved protocol of that modality; the code read as words when it is not found. */
 const questionLabel=(modality:string,code:string)=>{const p=protocols?.find(x=>x.configKey===modality);return (p?protocolQuestions(p.content,lang).find(q=>q.code===code)?.label:undefined)??stateLabel(code,lang);};
 /** A governed item's name: its own label in the chosen language when the imaging lead gave one, otherwise its key read as words. */
 const configName=(x:ConfigRow)=>{const c=x.content??{};for(const k of [lang,"label","title","name","display"]){const v=c[k];if(typeof v==="string"&&v.trim())return v;}return stateLabel(x.configKey,lang);};
 // Requests of the open screen: the report and viewer steps only list examinations that have images.
 const listed=urgentFirst((rows??[]).filter(r=>screen!=="M12-S05"&&screen!=="M12-S06"||!r.cancelledAt&&["ACQUIRED","REPORTED","VERIFIED"].includes(r.lifecycleState)));
 const needle=search.trim().toLowerCase();
 const listedModalities=[...new Set(listed.map(r=>r.modalityCode).filter(Boolean))].sort();
 const byModality=modalityFilter&&listedModalities.includes(modalityFilter)?listed.filter(r=>r.modalityCode===modalityFilter):listed;
 const found=needle?byModality.filter(r=>[r.accessionNumber,r.procedureDisplay,who(r.patientId)].some(x=>x.toLowerCase().includes(needle))):byModality;
 const states=[...new Set(found.map(stateKey))];
 const criticalResults=(results??[]).filter(v=>v.criticalFinding),otherResults=(results??[]).filter(v=>!v.criticalFinding);
 const requestTabs:TabItem[]=[{key:"all",label:t.all,count:found.length},...states.map(s=>({key:s,label:stateLabel(s,lang),count:found.filter(r=>stateKey(r)===s).length})),
  ...(screen==="M12-S01"?[{key:"results",label:t.resultsTab,count:otherResults.length}]:[]),
];
 const activeTab=requestTabs.some(x=>x.key===tab)?tab:"all";
 const shown=activeTab==="all"?found:found.filter(r=>stateKey(r)===activeTab);
 /** The examination chosen is of a type whose safety questions are not in force: said beside it, never sent as another type. */
 const typeNotReady=!!pickedType&&!!f.procCode&&!!protocols?.length&&!modalities.includes(pickedType)&&(!f.modality||f.modality===pickedType);
 /** A report is only saved with a template in force for its type: said before the text is written, not after. */
 const templateMissing=screen==="M12-S06"&&!!detail&&!!templates&&!detail.reports.some(x=>x.status==="DRAFT")&&!templates.some(x=>x.configKey===detail.modalityCode);
 const askWhy=needsPregnancyReason(questions,f.answers,f.screenOutcome);
 const submitRequest=()=>{
  const answers=Object.fromEntries(questions.map(q=>[q.code,(f.answers[q.code]??"").trim()]).filter(([,a])=>a));
  // Safety screening is never defaulted: every question needs an answer and the result must be chosen (audit W3-02). The service checks both again.
  if(!uuid.test(f.patient)||!uuid.test(f.encounter)||!f.procCode.trim()||!f.procDisplay.trim()||!/^[A-Z]{1,4}$/.test(f.modality)||!f.indication.trim()
   ||!protocol||questions.some(q=>!(f.answers[q.code]??"").trim())||!SCREEN_OUTCOMES.includes(f.screenOutcome)||askWhy&&f.screenWhy.trim().length<3){invalid("request");return;}
  // Wrong-patient check: the dialog names the patient and the examination before the request is sent.
  const body={patientId:f.patient.toLowerCase(),encounterId:f.encounter.toLowerCase(),procedureSystem:f.procSystem,procedureCode:f.procCode.trim(),procedureDisplay:f.procDisplay.trim(),modalityCode:f.modality,
   priority:f.priority,indication:f.indication.trim(),contrastRequired:f.contrast,screeningOutcome:f.screenOutcome,screeningAnswers:answers,...(askWhy?{screeningConfirmReason:f.screenWhy.trim()}:{})};
  void confirmAccessible(who(f.patient)+" · "+f.procDisplay.trim()+" · "+stateLabel(f.priority,lang),lang,{title:t.sendRequest,confirmLabel:t.sendRequest,tone:"primary"})
   .then(ok=>{if(ok)void run("requests",body,()=>{setF(initialForm());announceQueueChanged();});});
 };
 const typedReason=reasonCode(f.reasonText),reasonOk=reason.test(typedReason);
 const closeDetail=()=>{resetReport();selected.current="";detailEpoch.current++;arrival.current=null;setDetail(null);setViewer(null);setF(previous=>({...previous,request:"",reasonText:""}));};
 /** The sheet's own Close button. Escape and the cross are asked by the dialog itself; this button asks the same before unsaved report text is dropped. */
 const closeAsking=async()=>{
  if(pending.current)return;
  if(dirty.current&&!(await ask({title:t.discardTitle,message:t.discardClose,confirmLabel:t.discardConfirm,tone:"danger"})))return;
  if(!pending.current)closeDetail();
 };
 const decide=async(r:Detail,decision:"APPROVED"|"DECLINED")=>{
  if(!reasonOk){invalid("review");return;}
  if(decision==="DECLINED"&&!(await ask({title:t.declineTitle,message:fill(t.declineBody,named(r)),confirmLabel:t.decline,tone:"danger"})))return;
  const answer=reviewDecision(r,decision==="APPROVED",typedReason);
  void run(answer.route,answer.body,closeDetail);
 };
 /** Links the request to an appointment, at the version read. */
 const book=(r:Row)=>{
  if(!uuid.test(f.appointment.trim())){invalid("book");return;}
  void run("requests/"+r.requestId+"/book",{appointmentRef:f.appointment.trim().toLowerCase(),expectedVersion:r.version},resetTarget);
 };
 /** Cancels the request after a confirmation that names it, with a reason. */
 const cancel=async(r:Row)=>{
  if(!reasonOk){invalid("cancel");return;}
  if(!(await ask({title:t.cancelTitle,message:fill(t.cancelBody,named(r)),confirmLabel:t.cancel,tone:"danger"})))return;
  void run("requests/"+r.requestId+"/cancel",{reasonCode:typedReason,expectedVersion:r.version},resetTarget);
 };
 /** Records that the examination was done. Identity must be confirmed, contrast answered where the request needs it, and the dose figures must be
  * numbers; they become part of the patient's radiation record. */
 const acquire=(r:Row)=>{
  const series=Number(f.series),instances=Number(f.instances),at=new Date(facilityInputToIso(f.performed)),fluoro=f.fluoro.trim()?Number(f.fluoro):null;
  const given=f.contrastGiven==="yes"?true:f.contrastGiven==="no"?false:null;
  if(!Number.isInteger(series)||series<0||!Number.isInteger(instances)||instances<0||Number.isNaN(at.getTime())||!f.identity||rules.machineRequired&&!f.machine
   ||r.contrastRequired&&given===null||given===true&&!f.contrastAgent.trim()||![f.contrastVolume,f.ctdi,f.dlp,f.dap].every(decimalOk)||fluoro!==null&&(!Number.isInteger(fluoro)||fluoro<0||fluoro>86400)){invalid("acquire");return;}
  // The study reference and modality come from the request and its worklist entry on the server; nothing is typed.
  void run("requests/"+r.requestId+"/acquire",{outcome:f.outcome,numberOfSeries:series,numberOfInstances:instances,performedAt:at.toISOString(),identityConfirmed:true,expectedVersion:r.version,
   ...(f.machine?{machineId:f.machine}:{}),...(given!==null?{contrastGiven:given}:{}),...(given&&f.contrastAgent.trim()?{contrastAgent:f.contrastAgent.trim()}:{}),...(given&&f.contrastVolume.trim()?{contrastVolumeMl:decimal(f.contrastVolume)}:{}),
   ...(f.ctdi.trim()?{ctdiVolMgy:decimal(f.ctdi)}:{}),...(f.dlp.trim()?{dlpMgyCm:decimal(f.dlp)}:{}),...(f.dap.trim()?{dapGyCm2:decimal(f.dap)}:{}),...(fluoro!==null?{fluoroSeconds:fluoro}:{}),...(f.unpaidWhy.trim().length>2?{paymentOverrideReason:f.unpaidWhy.trim()}:{})},resetTarget);
 };
 /** Opens the pictures in the viewer. An answer for a request that is no longer open is dropped. */
 const launch=async()=>{
  if(!detail||pending.current)return;pending.current=true;const generation=scopeEpoch.current,requested=detail.requestId;setBusy(true);setNotice("");
  try{
   // One launch command per study until a definite answer: a retry after a lost answer reuses it, so one launch is issued.
   const key="viewer-launch "+requested,commandId=commands.current[key]??=uuidV4();
   const r=await imaging<ViewerAnswer>("POST","requests/"+requested+"/viewer-launch",{commandId});
   if(r.ok||(r.status>0&&r.status<500&&r.status!==401))delete commands.current[key];
   if(!live.current||generation!==scopeEpoch.current||selected.current!==requested)return;
   if(!r.ok){if(!gate(r.status,r.error))setNotice(r.error==="viewer_launch_already_used"?t.launchUsed:refusedWith(t.denied,r.error,serverMessage(r.error,lang)));return;}
   setViewer(r.data);
  }finally{pending.current=false;if(live.current)setBusy(false);}
 };
 const reportBody=()=>({findings:f.findings,impression:f.impression,comparison:f.comparison,criticalFinding:f.critical,...(f.criticalDef.trim()?{criticalDefinitionId:f.criticalDef.trim().toLowerCase()}:{})});
 const reportValid=()=>{const d=f.criticalDef.trim();return d===""||(f.critical&&uuid.test(d));};
 const open1=detail?.reports.find(x=>x.status==="DRAFT");
 const reportNotOffered=screen==="M12-S06"&&detail?.modalityCode==="US"&&!open1&&!rules.sonographerPreliminaryReports&&!mayVerify;
 // Signed and waiting for the verifier: the report is shown as it was sent, never an empty editor that looks as if the text was lost (launch test of 28 December 2026, I4).
 const sentReport=screen==="M12-S06"&&!open1&&detail?[...detail.reports].sort((x,y)=>y.versionNo-x.versionNo)[0]?.status==="SUBMITTED":false;
 const othersDraft=!!open1&&rows?.find(r=>r.requestId===detail?.requestId)?.reportByMe===false;
 const unsaved=reportKey(f)!==baseline.current;
 const amendCode=reasonCode(f.amendReason);
 const draftValid=()=>reportValid()&&(!!open1||!f.amends||reason.test(amendCode)&&uuid.test(f.amends));
 /** Saves the text and says which version now holds it: a new draft starts at row version 1 and each change adds one. Null when it was not saved. */
 const saveText=async(d:Detail):Promise<{id:string;row:number}|null>=>{
  if(open1)return await run("reports/"+open1.versionId+"/edit",{...reportBody(),expectedRowVersion:open1.rowVersion})?{id:open1.versionId,row:open1.rowVersion+1}:null;
  const made=await run("requests/"+d.requestId+"/reports",{...reportBody(),...(f.amends?{amendsVersionId:f.amends.toLowerCase(),amendmentReasonCode:amendCode}:{})});
  return made&&typeof made.versionId==="string"?{id:made.versionId,row:1}:null;
 };
 const draft=()=>{
  if(!detail){setNotice(t.invalid);return;}
  if(!draftValid()){invalid("report");return;}
  void saveText(detail);
 };
 /** One press saves the text and signs it. If the text was changed elsewhere in between, the service refuses the older version and nothing is signed.
  * Only a critical finding is asked about again: it alerts the doctor at once. */
 const submitDraft=async()=>{
  if(!detail||pending.current||othersDraft){return;}
  if(!draftValid()){invalid("report");return;}
  if(!f.findings.trim()||!f.impression.trim()){invalid("sign");return;}
  if(f.critical&&!(await ask({title:t.signTitle,message:fill(t.signBody,named(detail))+t.signCritical,confirmLabel:t.sign,tone:"primary"})))return;
  const saved=open1&&!unsaved?{id:open1.versionId,row:open1.rowVersion}:await saveText(detail);
  if(!saved||selected.current!==detail.requestId)return;
  void run("reports/"+saved.id+"/submit",{expectedRowVersion:saved.row});
 };
 const verify=async(v:VerifyRow,d:Detail)=>{
  if(!(await ask({title:t.verifyTitle,message:fill(t.verifyBody,named(d))+(v.criticalFinding?t.verifyCritical:""),confirmLabel:t.verify,tone:"primary"})))return;
  void run("reports/"+v.versionId+"/verify",{expectedRowVersion:v.rowVersion},closeDetail);
 };
 const acknowledge=async(v:ResultRow)=>{
  if(!(await ask({title:t.ackTitle,message:fill(t.ackBody,named(v))+(v.criticalFinding?t.ackCritical:""),confirmLabel:t.acknowledge,tone:"primary"})))return;
  void run("reports/"+v.versionId+"/acknowledge",{});
 };
 /** The clinical acknowledgement of a critical finding: the read-back is ticked by the person; the service refuses it otherwise and checks who may acknowledge. */
 const ackAlert=async(a:AlertRow)=>{
  if(!readBack||ackNote.trim().length>300){invalid("ack");return;}
  if(!(await ask({title:t.ackAlertTitle,message:fill(t.ackAlertBody,named(a)),confirmLabel:t.ackAlert,tone:"primary"})))return;
  void run("critical-alerts/"+a.alertId+"/acknowledge",{readBackConfirmed:true,expectedVersion:a.version,...(ackNote.trim()?{note:ackNote.trim()}:{})},()=>{setAckFor("");setReadBack(false);setAckNote("");});
 };
 const saveAttempt=(a:AlertRow)=>{
  if(!ATTEMPT_METHODS.includes(attempt.method)||!ATTEMPT_OUTCOMES.includes(attempt.outcome)||(attempt.outcome==="REACHED")!==uuid.test(attempt.reached)){invalid("attempt");return;}
  void run("critical-alerts/"+a.alertId+"/attempts",{methodCode:attempt.method,outcomeCode:attempt.outcome,...(attempt.outcome==="REACHED"?{reachedStaffId:attempt.reached.toLowerCase()}:{})},()=>{setAttemptFor("");setAttempt({method:"",outcome:"",reached:""});});
 };
 const returnIt=(v:VerifyRow)=>{
  if(!reasonOk){invalid("return");return;}
  void run("reports/"+v.versionId+"/return",{reasonCode:typedReason,expectedRowVersion:v.rowVersion},closeDetail);
 };
 const applyTemplate=(id:string)=>{
  const content=templates?.find(x=>x.configId===id)?.content;if(!content)return;
  const part=(k:string)=>typeof content[k]==="string"?content[k] as string:"";
  setF(previous=>({...previous,findings:previous.findings||part("findings"),impression:previous.impression||part("impression"),comparison:previous.comparison||part("comparison")}));
 };
 const need=(form:string,ok:boolean)=>tried===form&&!ok?t.invalid:null;
 const submit=(fn:()=>unknown)=>(e:FormEvent)=>{e.preventDefault();void fn();};
 const secondary="button button-secondary";
 const again=<button type="button" className={secondary} onClick={()=>{setState("open");void loadAll();}}><RefreshCw {...I}/>{t.tryAgain}</button>;
 const unread=(name:string):StateProps=>{
  const failure=failures[name];
  if(!failure)return {kind:"loading",message:t.loading};
  return {kind:isOutage(failure)?"unavailable":"error",message:t.notRead,action:again};
 };
 const priorityBadge=(p:string)=><Badge tone={priorityTone(p)}>{stateLabel(p,lang)}</Badge>;
 const criticalBadge=<Badge tone="critical">{t.criticalShort}</Badge>;
 /** Hands the request to the next imaging step, so that it opens there with its patient. */
 const stepLink=(target:Screen,id:string,label:string,icon:ReactNode)=><Link href={screenPath(target)} onClick={event=>{if(plainClick(event))carry(id);}}>{icon}{label}</Link>;
 const requestTable=(caption:string,actionsFor:(r:Row)=>ReactNode)=>{
  const columns:Column<Row>[]=[
   {key:"patient",label:t.patient,render:r=>who(r.patientId)},
   {key:"exam",label:t.procedure,render:r=>r.procedureDisplay},
   {key:"number",label:t.number,render:r=>r.accessionNumber},
   {key:"modality",label:t.modality,render:r=>modalityWord(r.modalityCode,lang)},
   {key:"priority",label:t.priority,render:r=>priorityBadge(r.priority)},
   {key:"screening",label:t.screening,render:r=>stateLabel(r.screeningState,lang)},
   {key:"state",label:t.state,render:r=>r.cancelledAt?<Badge>{t.cancelled}</Badge>:stateLabel(r.lifecycleState,lang)},
   {key:"action",label:t.action,render:r=><div className={"row "+styles.actions}>{actionsFor(r)}<RecordLink href={recordPath("imagingRequest",r.requestId)} label={DETAIL_TEXT[lang].openRecord}/></div>}];
  return <DwCard icon={ScanLine} title={caption} id={"im-list-h-"+screen} flush>
   <div className="tools">
    <input id="im-search" className={styles.find} type="search" value={search} autoComplete="off" placeholder={t.search} aria-label={t.search} onChange={e=>setSearch(e.target.value)}/>
    <span className={styles.count} aria-live="polite">{t.showing.replace("{a}",shown.length?"1":"0").replace("{b}",String(shown.length)).replace("{n}",String(found.length))}</span>
   </div>
   {listedModalities.length>1&&<label className={styles.search} htmlFor="im-modality">{t.modalityFilter}<select id="im-modality" value={modalityFilter} onChange={e=>setModalityFilter(e.target.value)}><option value="">{t.allModalities}</option>{listedModalities.map(m=><option key={m} value={m}>{m}</option>)}</select></label>}
   <ImTabs tabs={requestTabs.map(x=>({key:x.key,label:x.label,count:x.count,icon:x.key==="all"?LayoutDashboard:x.key==="results"?FileText:ListChecks}))} active={activeTab} onChange={setTab} label={caption} idPrefix="im-list"/>
   {requestTabs.filter(x=>x.key!=="results"&&x.key!=="settings").map(x=><TabPanel key={x.key} idPrefix="im-list" tabKey={x.key} active={activeTab===x.key}>
    {!rows?<StateMessage {...unread("rows")}/>:!shown.length?<StateMessage kind="empty" message={needle?t.noMatch:t.nothingWaiting}/>:
    <div className="list-rows-wrap"><table className="list-rows"><caption className="visually-hidden">{caption}</caption>
     <thead><tr>{columns.map(col=><th key={col.key} scope="col"><ThIcon icon={COL_ICON[col.key]??ListChecks}/>{col.label}</th>)}</tr></thead>
     <tbody>{shown.map(r=><tr key={r.requestId} data-tone={r.priority==="STAT"&&!r.cancelledAt?"urgent":undefined}>{columns.map((col,i)=><td key={col.key} data-label={col.label} data-primary={i===0?"":undefined} data-action={col.key==="action"?"":undefined}>{col.render(r)}</td>)}</tr>)}</tbody>
    </table></div>}</TabPanel>)}
  </DwCard>;
 };
 const banner=(r:{patientId?:string;procedureDisplay?:string;accessionNumber:string},allergy:ReturnType<typeof usePatientAllergyStatus>)=><div className={styles.band}><PatientBanner name={who(r.patientId)} demographics={studyName(r)} allergy={allergy} lang={lang}/></div>;
 const activePatient=detail?.patientId??chosen?.patientId??(screen==="M12-S02"&&uuid.test(f.patient)?f.patient:null);
 const allergy=usePatientAllergyStatus(activePatient,lang);
 const requestFacts=detail&&<dl className="kv">
  <div><dt>{t.indication}</dt><dd>{detail.indication||"—"}</dd></div>
  <div><dt>{t.technique}</dt><dd>{detail.procedureDisplay} · {modalityWord(detail.modalityCode,lang)}{detail.contrastRequired!==undefined?" · "+t.contrast+": "+(detail.contrastRequired?t.yes:t.no):""}</dd></div>
  <div><dt>{t.priority}</dt><dd>{priorityBadge(detail.priority)}</dd></div>
  <div><dt>{t.state}</dt><dd>{detail.cancelledAt?t.cancelled:stateLabel(detail.lifecycleState,lang)} · {t.screening}: {stateLabel(detail.screeningState,lang)}</dd></div>
  {detail.acquisition&&<div><dt>{t.acquisition}</dt><dd>{stateLabel(detail.acquisition.outcome,lang)} · {t.series}: {detail.acquisition.numberOfSeries} · {t.instances}: {detail.acquisition.numberOfInstances}</dd></div>}
  {detail.acquisition&&<div><dt>{t.contrastGiven}</dt><dd>{detail.acquisition.contrastGiven==null?t.notAnswered:detail.acquisition.contrastGiven?[t.yes,detail.acquisition.contrastAgent,detail.acquisition.contrastVolumeMl&&detail.acquisition.contrastVolumeMl+" mL"].filter(Boolean).join(" · "):t.no}</dd></div>}
  {detail.acquisition&&<div><dt>{t.dose}</dt><dd>{[detail.acquisition.ctdiVolMgy&&t.ctdi+": "+detail.acquisition.ctdiVolMgy,detail.acquisition.dlpMgyCm&&t.dlp+": "+detail.acquisition.dlpMgyCm,detail.acquisition.dapGyCm2&&t.dap+": "+detail.acquisition.dapGyCm2,detail.acquisition.fluoroSeconds!=null&&t.fluoro+": "+detail.acquisition.fluoroSeconds].filter(Boolean).join(" · ")||t.notAnswered}</dd></div>}</dl>;
 /** The verified version on the doctor's list of results to confirm. The open report is a window in front of that list, so receipt is confirmed here, under the text that was read. */
 const waitingReceipt=(r:Report)=>screen==="M12-S01"&&r.status==="VERIFIED"?results?.find(v=>v.versionId===r.versionId):undefined;
 const reportText=(r:Report)=>{const waiting=waitingReceipt(r);return <article key={r.versionId} className={styles.version}><h3>{t.version} {r.versionNo}: {lang==="fr"?"Compte rendu":"Report"} <Badge tone={r.status==="VERIFIED"?"good":"info"}>{stateLabel(r.status,lang)}</Badge>{r.kind==="AMENDMENT"&&<Badge tone="warning">{t.amended}</Badge>}{r.criticalFinding&&criticalBadge}</h3>
  <dl className="kv"><div className={styles.wide}><dt>{t.comparison}</dt><dd>{r.comparison||"—"}</dd></div><div className={styles.wide}><dt>{t.findings}</dt><dd>{r.findings||"—"}</dd></div><div className={styles.wide}><dt>{t.impression}</dt><dd>{r.impression||"—"}</dd></div>
   <div><dt>{t.author}</dt><dd>{staff(r.authorId)}</dd></div>{r.verifiedBy&&<div><dt>{t.verifiedBy}</dt><dd>{staff(r.verifiedBy)}</dd></div>}
   {r.amendmentReasonCode&&<div><dt>{t.amendReason}</dt><dd>{reasonWords(r.amendmentReasonCode,lang)}</dd></div>}{r.returnReasonCode&&<div><dt>{t.returnReason}</dt><dd>{reasonWords(r.returnReasonCode,lang)}</dd></div>}</dl>
  {waiting&&<div className={"row "+styles.actions}><button type="button" className="button" disabled={busy} onClick={()=>void acknowledge(waiting)}><CheckCheck {...I}/>{t.acknowledge}</button></div>}</article>;};
 // Printing uses the hospital's catalogue form (P05, radiology report), only for a verified report; never a print of the workspace.
 const reportsList=detail&&<Panel title={t.reports} action={detail.reports.some(r=>r.status==="VERIFIED")?<a className={secondary} href={imagingPrintPath(detail.requestId)} target="_blank" rel="noopener"><Printer {...I}/>{t.print}</a>:undefined}>{!detail.reports.length?<StateMessage kind="empty" message={t.noReport}/>:detail.reports.map(reportText)}</Panel>;
 const historyList=detail&&detail.events.length>0&&<Panel title={t.history}><ul className={styles.list}>{detail.events.map(e=><li key={e.seq}><span>{stateLabel(e.eventType,lang)}</span><span>{e.occurredAt?showTime(e.occurredAt):"—"}</span></li>)}</ul></Panel>;
 const nextSteps=detail&&!detail.cancelledAt?(()=>{
  const pid=detail.patientId.toLowerCase(),eid=detail.encounterId&&uuid.test(detail.encounterId)?detail.encounterId.toLowerCase():"";
  const handoff=(event:ReactMouseEvent)=>{if(!plainClick(event))return;setPatientHandoff(pid);if(eid)setEncounterContext({patient:pid,encounter:eid});};
  const id=detail.requestId,imaged=["ACQUIRED","REPORTED","VERIFIED"].includes(detail.lifecycleState);
  return <Panel title={t.next} headingLevel={3}><div className={"row "+styles.actions}>
   {mayVerify&&!screeningDone(detail)&&screen!=="M12-S02"&&stepLink("M12-S02",id,t.reviewScreening,<ClipboardCheck {...I}/>)}
   {maySchedule&&screeningDone(detail)&&!imaged&&!detail.bookings.length&&stepLink("M12-S03",id,t.schedule,<CalendarPlus {...I}/>)}
   {mayAcquire&&screeningDone(detail)&&!imaged&&detail.bookings.length>0&&stepLink("M12-S04",id,t.recordAcquisition,<CheckCheck {...I}/>)}
   {mayView&&imaged&&screen!=="M12-S05"&&stepLink("M12-S05",id,t.viewImages,<ExternalLink {...I}/>)}
   {mayReport&&imaged&&detail.lifecycleState!=="VERIFIED"&&screen!=="M12-S06"&&screen!=="M12-S07"&&stepLink("M12-S06",id,t.writeReport,<FilePen {...I}/>)}
   <Link href={screenPath("M05-S01")} onClick={handoff}><FolderOpen {...I}/>{t.chart}</Link>
   {mayRequest&&screen!=="M12-S02"&&<Link href={screenPath("M12-S02")} onClick={handoff}><Send {...I}/>{t.followUp}</Link>}
   <Link href={screenPath("M05-S02")} onClick={handoff}><FileText {...I}/>{t.note}</Link></div></Panel>;
 })():null;
 const closeButton=<button type="button" className={secondary} onClick={()=>void closeAsking()}><X {...I}/>{t.close}</button>;
 // An opened request, booking, acquisition, study or report is shown in front of its list (a full-screen sheet on a phone).
 const sheet=(node:ReactNode,onClose:()=>void,about:{patientId?:string;procedureDisplay?:string;accessionNumber:string}|null)=>
  <InFrontDialog open={Boolean(node)} onClose={onClose} lang={lang} busy={busy} size="wide" icon={ScanLine}
   title={about?studyName(about):t.study} description={about?who(about.patientId):undefined}>
   {bridge}
   <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
   {node}
  </InFrontDialog>;
 const reasonField=(id:string,label:string,form:string,required:boolean)=><Field label={label} lang={lang} required={required} hint={t.reasonHint} error={need(form,reasonOk)}><input id={id} value={f.reasonText} maxLength={64} autoComplete="off" onChange={e=>set("reasonText")(e.target.value)}/></Field>;
 /** A part of the form that this examination rarely needs is folded; it opens by itself when it needs a correction. */
 const fold=(away:boolean,label:string,wrong:boolean,part:ReactNode)=>away?<MoreDetails lang={lang} label={label} show={wrong} className={styles.wide}>{part}</MoreDetails>:part;
 const verifying=detail&&queue?.find(v=>v.requestId===detail.requestId);
 const underReview=screen==="M12-S02"&&detail&&rows?.find(r=>r.requestId===detail.requestId);
 const queueShown=(queue??[]).filter(v=>tab!=="critical"||v.criticalFinding).sort((a,b)=>Number(b.criticalFinding)-Number(a.criticalFinding));
 const resultRow=(v:ResultRow)=><li key={v.versionId}>
  <span>{v.criticalFinding&&criticalBadge}{who(v.patientId)} · {studyName(v)} · {t.version} {v.versionNo}{v.kind==="AMENDMENT"&&<Badge tone="warning">{t.amended}{v.amendmentReasonCode?": "+reasonWords(v.amendmentReasonCode,lang):""}</Badge>} · {v.verifiedAt?showTime(v.verifiedAt):"—"}</span>
  <span className={"row "+styles.actions}><button type="button" className={secondary} disabled={busy} onClick={()=>void open(v.requestId)}><FileText {...I}/>{t.openResult}</button></span></li>;
 const word=(key:string)=>(t as Record<string,string>)[key]??stateLabel(key.replace(/^(method|outcome)_/,""),lang);
 const alertRow=(a:AlertRow)=><li key={a.alertId} className={styles.alert} data-alert-id={a.alertId}>
  <span>{criticalBadge}{a.escalatedAt&&<Badge tone="warning">{t.alertEscalated}</Badge>}{a.recipientIsMe&&<Badge tone="info">{t.alertForYou}</Badge>}{who(a.patientId)} · {studyName(a)} · {t.alertRaised} {showTime(a.raisedAt)} · {t.alertDue} {showTime(a.dueAt)}
   {a.escalatedAt&&<> · {t.alertEscalatedTo} {stateLabel(a.escalateToRole,lang)}</>}</span>
  {!a.canAcknowledge&&<span className={styles.helper}>{t.alertNotYours}</span>}
  <span className={"row "+styles.actions}>
   <button type="button" className={secondary} disabled={busy} onClick={()=>void open(a.requestId)}><FileText {...I}/>{t.openResult}</button>
   <button type="button" className={secondary} disabled={busy} aria-expanded={attemptFor===a.alertId} onClick={()=>{setAttemptFor(attemptFor===a.alertId?"":a.alertId);setAttempt({method:"",outcome:"",reached:""});}}><Clock {...I}/>{t.logAttempt}</button>
   {a.canAcknowledge&&<button type="button" className="button" disabled={busy} aria-expanded={ackFor===a.alertId} onClick={()=>{setAckFor(ackFor===a.alertId?"":a.alertId);setReadBack(false);setAckNote("");}}><ShieldCheck {...I}/>{t.ackAlert}</button>}</span>
  <details className={styles.attempts}><summary>{t.attemptsTitle} ({a.attempts.length})</summary>
   {!a.attempts.length?<p>{t.noAttempts}</p>:<ul>{a.attempts.map(x=><li key={x.attemptId}>{showTime(x.attemptedAt)} · {word("method_"+x.methodCode)} · {word("outcome_"+x.outcomeCode)}{x.reachedStaffId?" · "+staff(x.reachedStaffId):""} · {staff(x.attemptedBy)}</li>)}</ul>}</details>
  {attemptFor===a.alertId&&<form className={styles.inlineForm} onSubmit={submit(()=>saveAttempt(a))} noValidate>
   <Field label={t.attemptMethod} lang={lang} required error={need("attempt",ATTEMPT_METHODS.includes(attempt.method))}><select id={"im-att-m-"+a.alertId} value={attempt.method} onChange={e=>setAttempt(x=>({...x,method:e.target.value}))}><option value="">{t.chooseOne}</option>{ATTEMPT_METHODS.map(m=><option key={m} value={m}>{word("method_"+m)}</option>)}</select></Field>
   <Field label={t.attemptOutcome} lang={lang} required error={need("attempt",ATTEMPT_OUTCOMES.includes(attempt.outcome))}><select id={"im-att-o-"+a.alertId} value={attempt.outcome} onChange={e=>setAttempt(x=>({...x,outcome:e.target.value,reached:""}))}><option value="">{t.chooseOne}</option>{ATTEMPT_OUTCOMES.map(o=><option key={o} value={o}>{word("outcome_"+o)}</option>)}</select></Field>
   {attempt.outcome==="REACHED"&&<Field label={t.attemptReached} lang={lang} required error={need("attempt",uuid.test(attempt.reached))}><select id={"im-att-r-"+a.alertId} value={attempt.reached} onChange={e=>setAttempt(x=>({...x,reached:e.target.value}))}><option value="">{t.chooseOne}</option>{staffList.people.map(s=><option key={s.practitionerId} value={s.practitionerId}>{s.displayName}</option>)}</select></Field>}
   <FormActions primary={t.saveAttempt} icon={<Save {...I}/>} primaryClassName={secondary} busy={busy}/></form>}
  {ackFor===a.alertId&&a.canAcknowledge&&<form className={styles.inlineForm} onSubmit={submit(()=>ackAlert(a))} noValidate>
   <CheckField id={"im-readback-"+a.alertId} label={t.readBack} lang={lang} required checked={readBack} onChange={setReadBack} error={need("ack",readBack)}/>
   <Field label={t.ackNoteLabel} lang={lang} optional hint={t.ackNoteHint} error={need("ack",ackNote.trim().length<=300)}><textarea id={"im-acknote-"+a.alertId} value={ackNote} maxLength={300} rows={2} onChange={e=>setAckNote(e.target.value)}/></Field>
   <FormActions primary={t.ackAlert} icon={<ShieldCheck {...I}/>} primaryClassName="button" busy={busy}/></form>}
 </li>;
 const viewerLabels:Record<string,string>={accessionNumber:t.number,studyInstanceUid:t.study,numberOfSeries:t.series,numberOfInstances:t.instances,outcome:t.outcome};
 return <ImagingShell><section className={styles.root} lang={lang} data-real-screen-id={screen}>
  <DwHead icon={ScanLine} title={screenLabel(screen,lang)} sub={screen==="M12-S01"?t.drawnLine:undefined}
   actions={<OutsideShell><label className={styles.lang} htmlFor="im-lang">{t.language}<select id="im-lang" value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell>}/>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {state==="signin"&&<StateMessage kind="login" message={t.signin} action={<a href="/login">{t.signinLink}</a>}/>}
  {state==="forbidden"&&<StateMessage kind="denied" message={t.forbidden} action={again}/>}
  {state==="dark"&&<StateMessage kind="denied" message={t.dark} action={again}/>}
  {state==="cell"&&<div role="alert"><RefusalState kind="setup">{again}</RefusalState></div>}

  {state==="open"&&<fieldset disabled={busy} className={styles.scope}>
  {screen==="M12-S01"&&(alerts?alerts.length>0:!!failures.alerts)&&<Panel title={t.alertsTitle} description={t.alertsNote} tone="urgent">
   {!alerts?<StateMessage {...unread("alerts")}/>:<ul className={styles.list} aria-label={t.alertsTitle}>{alerts.map(alertRow)}</ul>}</Panel>}
  {screen==="M12-S01"&&criticalResults.length>0&&<Panel title={t.criticalWaiting} description={t.resultsNote} tone="urgent"><ul className={styles.list}>{criticalResults.map(resultRow)}</ul></Panel>}

  {screen==="M12-S01"&&requestTable(t.requestsList,r=><button type="button" className="button-open" onClick={()=>void open(r.requestId)}><FolderOpen {...I}/>{t.open}</button>)}
  {screen==="M12-S03"&&requestTable(t.scheduleList,r=><button type="button" className={secondary} disabled={!!r.cancelledAt} onClick={()=>choose(r,"book")}><CalendarPlus {...I}/>{t.schedule}</button>)}
  {screen==="M12-S04"&&requestTable(t.acquireList,r=><button type="button" className={secondary} disabled={!!r.cancelledAt} onClick={()=>choose(r,"acquire")}><CheckCheck {...I}/>{t.recordAcquisition}</button>)}
  {screen==="M12-S05"&&!settingsView&&requestTable(t.studyList,r=><button type="button" className={secondary} onClick={()=>void open(r.requestId)}><FolderOpen {...I}/>{t.openStudy}</button>)}
  {screen==="M12-S06"&&requestTable(t.reportList,r=><button type="button" className={secondary} onClick={()=>void open(r.requestId)}><FilePen {...I}/>{r.lifecycleState==="ACQUIRED"?t.writeReport:t.open}</button>)}

  {screen==="M12-S01"&&activeTab==="results"&&<TabPanel idPrefix="im-list" tabKey="results" active><Panel title={t.resultsTab} description={t.resultsNote}>
   {!results?<StateMessage {...unread("results")}/>:!otherResults.length?<StateMessage kind="empty" message={t.nothingWaiting}/>:<ul className={styles.list}>{otherResults.map(resultRow)}</ul>}</Panel></TabPanel>}

  {sheet(screen==="M12-S01"&&detail&&<>{banner(detail,allergy)}
   <Panel title={studyName(detail)} action={closeButton}>{requestFacts}
    {detail.bookings.length>0&&<><h3>{t.bookings}</h3><ul className={styles.list}>{detail.bookings.map(b=><li key={b.bookingId}><span>{b.startsAt?showTime(b.startsAt):"—"}{/* The room is kept by its scheduling id, which says nothing to a person. */}{uuid.test(b.resourceRef)?"":" · "+b.resourceRef}</span><Badge>{stateLabel(b.status,lang)}</Badge></li>)}</ul></>}</Panel>
   <OrderExtras lang={lang} onGo={()=>carry(detail.requestId)} orderHref={recordPath("imagingRequest",detail.requestId)}
    cancel={mayCancel&&!detail.cancelledAt&&!detail.acquisition} rebook={maySchedule&&!detail.cancelledAt&&!detail.acquisition&&detail.lifecycleState==="SCHEDULED"} amend={mayVerify&&detail.reports.some(r=>r.status==="VERIFIED")}/>
   <StudyRecordParts lang={lang} state={detail.cancelledAt?"CANCELLED":detail.lifecycleState} imaged={["ACQUIRED","REPORTED","VERIFIED"].includes(detail.lifecycleState)} verified={detail.reports.some(r=>r.status==="VERIFIED")} printHref={imagingPrintPath(detail.requestId)} pacsHref={mayView?screenPath("M12-S05"):undefined} onViewer={()=>carry(detail.requestId)} detail={detail as unknown as Record<string,unknown>}/>
   {reportsList}{nextSteps}{historyList}</>,closeDetail,detail)}

  {sheet(screen==="M12-S03"&&chosen&&target?.mode==="book"&&<>{banner(chosen,allergy)}
   <form key={"book"+chosen.requestId} className={"cx-form "+styles.form} noValidate onSubmit={submit(()=>book(chosen))}>
    <RequiredNote lang={lang}/>
    {!screeningDone(chosen)&&<StateMessage kind="unavailable" message={serverMessage("screening_pending",lang)} action={<div className={"row "+styles.actions}>{stepLink("M12-S02",chosen.requestId,t.reviewScreening,<ClipboardCheck {...I}/>)}</div>}/>}
    <FormSection legend={t.bookings} columns={2}>
     <Field label={t.day} lang={lang}><DateInput id="im-day" type="date" value={f.day} onChange={e=>void loadSlots(e.target.value,chosen.patientId.toLowerCase())}/></Field>
     <Field label={t.slot} lang={lang} required error={need("book",uuid.test(f.appointment.trim()))}><select id="im-slot" value={slots?.some(x=>x.appointmentId===f.appointment)?f.appointment:""} disabled={!slots?.length} onChange={e=>set("appointment")(e.target.value)}><option value="">—</option>
      {slots?.map(x=><option key={x.appointmentId} value={x.appointmentId}>{showTime(x.startsAt)} · {serviceWords(x.resourceCode,lang)} · {stateLabel(x.status,lang)}</option>)}</select></Field>
     <NcField lang={lang} kind="check" label={["Preparation explained to the patient","Préparation expliquée au patient"]} why={NO_STORE_WHY}/>
     {f.day&&!slots&&!slotsFailure&&<StateMessage kind="loading" message={t.loading}/>}{slots&&!slots.length&&<StateMessage kind="empty" message={t.noSlot}/>}
     {slotsFailure&&<StateMessage kind={isOutage(slotsFailure)?"unavailable":"error"} message={t.slotsFailed} action={<button type="button" className={secondary} onClick={()=>void loadSlots(f.day,chosen.patientId.toLowerCase())}><RefreshCw {...I}/>{t.tryAgain}</button>}/>}
    </FormSection>
    <FormActions primary={t.book} icon={<CalendarPlus {...I}/>} busy={busy} disabled={!screeningDone(chosen)} secondary={<button type="button" className={secondary} onClick={resetTarget}><X {...I}/>{t.close}</button>}/>
    {/* No appointment yet: a person who may book takes a free time here; it is booked and put on the examination with one press. */}
    {mayBook&&slots&&!slots.length&&<BookSlot lang={lang} patientId={chosen.patientId.toLowerCase()} modality={chosen.modalityCode} system={chosen.procedureSystem} code={chosen.procedureCode} disabled={busy||!screeningDone(chosen)}
     onBooked={async id=>{await run("requests/"+chosen.requestId+"/book",{appointmentRef:id,expectedVersion:chosen.version},resetTarget);}}/>}
    {/* Cancelling belongs to the job that asked for the examination. */}
    {mayCancel&&<FormSection legend={t.cancel}>
     {reasonField("im-rsn",t.reasonText,"cancel",false)}
     <div className={"row "+styles.actions}><button type="button" className="button button-danger" onClick={()=>void cancel(chosen)}><Undo2 {...I}/>{t.cancel}</button></div>
    </FormSection>}</form></>,resetTarget,chosen)}

  {sheet(screen==="M12-S04"&&chosen&&<>{banner(chosen,allergy)}
   <form key={chosen.requestId} className={"cx-form "+styles.form} noValidate onSubmit={submit(()=>acquire(chosen))}>
    <RequiredNote lang={lang}/>
    <FormSection legend={t.acquisition} columns={2}>
     <div className={styles.wide}><dl className="kv"><div className={styles.wide}><dt>{t.study}</dt><dd><code>{chosen.worklistStudyUid||t.notAnswered}</code> <span className={styles.helper}>{t.studyNote}</span></dd></div>
      <div><dt>{t.modality}</dt><dd>{acquiredModality?modalityWord(acquiredModality,lang):"—"}</dd></div></dl></div>
     <Field label={t.outcome} lang={lang} required><select id="im-out" value={f.outcome} onChange={e=>set("outcome")(e.target.value)}><option value="COMPLETED">{stateLabel("COMPLETED",lang)}</option><option value="PARTIAL">{stateLabel("PARTIAL",lang)}</option></select></Field>
     <Field label={t.series} lang={lang} required><input id="im-ser" type="number" min={0} max={10000} step={1} inputMode="numeric" value={f.series} onChange={e=>set("series")(e.target.value)}/></Field>
     <Field label={t.instances} lang={lang} required><input id="im-ins" type="number" min={0} max={1000000} step={1} inputMode="numeric" value={f.instances} onChange={e=>set("instances")(e.target.value)}/></Field>
     <FacilityDateTimeInput id="im-at" label={t.performed} lang={lang} required value={f.performed} onChange={set("performed")}/>
     {/* A walk-in who was not checked in meets the payment check here. */}
     {chosen.paymentHolds===true&&!chosen.arrivedAt&&<><p className="form-note" role="note"><Banknote size={16} aria-hidden="true"/> <strong>{PAYMENT_REFUSALS[paymentKind(chosen)==="price"?"payment_price_missing":"payment_required"][lang==="fr"?1:0]}</strong></p>
      <Field label={lang==="fr"?"Examiner sans paiement : écrivez le motif":"Scan unpaid: write the reason"} lang={lang}><input id="im-unpaid" value={f.unpaidWhy} maxLength={500} autoComplete="off" onChange={e=>set("unpaidWhy")(e.target.value)}/></Field></>}
     {chosen.arrivalScreening===null&&<p className="form-note" role="note"><strong>{lang==="fr"?"Les questions de sécurité n’ont pas été posées à l’arrivée.":"The safety questions were not asked at arrival."}</strong> {lang==="fr"?"Posez-les avant l’examen, dans la file des examens (Questions de sécurité).":"Ask them before the scan, in the scanning queue (Safety questions)."}</p>}
     <CheckField id="im-id" label={t.identity} lang={lang} required checked={f.identity} onChange={set("identity")} error={need("acquire",f.identity)}/>
     <Field label={lang==="fr"?"Appareil utilisé":"Machine used"} lang={lang} required={rules.machineRequired} error={need("acquire",!rules.machineRequired||!!f.machine)}
      hint={machines?.length===0?(lang==="fr"?"Aucun appareil enregistré. Ajoutez-les dans Salles et appareils.":"No machine is registered. Add them on Rooms and machines."):failures.machines?(lang==="fr"?"La liste des appareils n’a pas pu être lue.":"The machine list could not be read."):undefined}>
      <select id="im-mc" value={f.machine} onChange={e=>set("machine")(e.target.value)}><option value="">{t.notAnswered}</option>
       {usable.map(m=><option key={m.machineId} value={m.machineId}>{m.name} ({m.room})</option>)}</select></Field>
     <NcField lang={lang} label={["Consumable used","Consommable utilisé"]} why={["record it on Contrast and consumables","enregistrez-le dans Contraste et consommables"]}/>
    </FormSection>
    {fold(!chosen.contrastRequired,t.contrastGiven,tried==="acquire"&&f.contrastGiven==="yes"&&!(f.contrastAgent.trim()&&decimalOk(f.contrastVolume)),
    <FormSection legend={t.contrastGiven} columns={2} note={chosen.contrastRequired?t.contrastRequiredNote:undefined}>
     <Field label={t.contrastGiven} lang={lang} required={!!chosen.contrastRequired} error={need("acquire",!chosen.contrastRequired||!!f.contrastGiven)}><select id="im-cg" value={f.contrastGiven} onChange={e=>set("contrastGiven")(e.target.value)}><option value="">{t.notAnswered}</option><option value="yes">{t.yes}</option><option value="no">{t.no}</option></select></Field>
     {f.contrastGiven==="yes"&&<><Field label={t.contrastAgent} lang={lang} required error={need("acquire",!!f.contrastAgent.trim())}><input id="im-ca" value={f.contrastAgent} maxLength={120} autoComplete="off" onChange={e=>set("contrastAgent")(e.target.value)}/></Field>
      <Field label={t.contrastVolume} lang={lang} hint={t.numberHint} error={need("acquire",decimalOk(f.contrastVolume))}><input id="im-cv" inputMode="decimal" value={f.contrastVolume} maxLength={14} autoComplete="off" onChange={e=>set("contrastVolume")(e.target.value)}/></Field></>}
    </FormSection>)}
    {/* Ultrasound and MRI give no radiation dose: the figures are one press away. */}
    {fold(["US","MR"].includes(acquiredModality),t.dose,tried==="acquire"&&![f.ctdi,f.dlp,f.dap].every(decimalOk),
    <FormSection legend={t.dose} columns={2} note={t.doseNote}>
     {/* A plain X-ray has no CT dose and no fluoroscopy time: only the dose-area product is asked (launch test of 28 December 2026, I6). */}
     {!plainXray&&<Field label={t.ctdi} lang={lang} hint={t.numberHint} error={need("acquire",decimalOk(f.ctdi))}><input id="im-ctdi" inputMode="decimal" value={f.ctdi} maxLength={14} autoComplete="off" onChange={e=>set("ctdi")(e.target.value)}/></Field>}
     {!plainXray&&<Field label={t.dlp} lang={lang} hint={t.numberHint} error={need("acquire",decimalOk(f.dlp))}><input id="im-dlp" inputMode="decimal" value={f.dlp} maxLength={14} autoComplete="off" onChange={e=>set("dlp")(e.target.value)}/></Field>}
     <Field label={t.dap} lang={lang} hint={t.numberHint} error={need("acquire",decimalOk(f.dap))}><input id="im-dap" inputMode="decimal" value={f.dap} maxLength={14} autoComplete="off" onChange={e=>set("dap")(e.target.value)}/></Field>
     {!plainXray&&<Field label={t.fluoro} lang={lang}><input id="im-fl" type="number" min={0} max={86400} step={1} inputMode="numeric" value={f.fluoro} onChange={e=>set("fluoro")(e.target.value)}/></Field>}
    </FormSection>)}
    {/* The images are kept with the scan by whoever made it: no report is needed for the doctor to see them. */}
    <AttachImages lang={lang} requestId={chosen.requestId}/>
    <FormActions primary={t.confirmAcquisition} icon={<CheckCheck {...I}/>} busy={busy} secondary={<button type="button" className={secondary} onClick={resetTarget}><X {...I}/>{t.close}</button>}/></form></>,resetTarget,chosen)}

  {(screen==="M12-S03"||screen==="M12-S04")&&<ScannerWorklist key={screen} lang={lang}/>}

  {screen==="M12-S02"&&<>
   {/* The imaging room reviews the safety answers here; only a job that may ask for an examination gets the form, which the service would refuse. */}
   {!mayRequest&&<p className="form-note" role="note">{lang==="fr"?"Un médecin demande les examens depuis la consultation ; votre poste ne les demande pas. Les dépistages à relire sont ci-dessous.":"A doctor asks for examinations from the consultation; your job does not ask for them. The screenings to review are below."}</p>}
   {mayRequest&&<form className={"cx-form "+styles.form} noValidate onSubmit={submit(submitRequest)}>
    <RequiredNote lang={lang}/>
    {seeded&&<PatientContextBar idPrefix="im" lang={lang} patient={f.patient} encounter={f.encounter} lockVisit={false} disabled={busy}
     onChange={next=>{if(pending.current)return;setF(previous=>({...previous,patient:next.patient,encounter:next.encounter}));}}/>}
    {tried==="request"&&!(uuid.test(f.patient)&&uuid.test(f.encounter))&&<FormError message={t.pickBoth}/>}
    <FormSection legend={t.exam} columns={2}>
     <OfferedImagingPicker lang={lang} value={f.procCode} onPick={(e,display)=>{setF(previous=>({...previous,procSystem:"LOCAL",procCode:e.refCode,procDisplay:display.slice(0,200),modality:!protocols||modalities.includes(e.modalityCode)?e.modalityCode:""}));setPickedType(e.modalityCode);}} onNone={()=>setTypeByHand(true)}/>
     {typeNotReady&&<p className="form-note" role="status">{modalityWord(pickedType,lang)}{lang==="fr"?" : ":": "}{serverMessage("screening_protocol_not_configured",lang)}</p>}
     <Field label={t.modality} lang={lang} required error={need("request",!!f.modality)}><select id="im-mo" value={f.modality} onChange={e=>set("modality")(e.target.value)}><option value="">—</option>{modalities.map(m=><option key={m} value={m}>{modalityWord(m,lang)}{/* CR and DX are both X-ray: the code then tells them apart. */}{modalities.filter(x=>modalityWord(x,lang)===modalityWord(m,lang)).length>1?" ("+m+")":""}</option>)}</select></Field>
     <Field label={t.priority} lang={lang} required><select id="im-pr" value={f.priority} onChange={e=>set("priority")(e.target.value)}>{Object.keys(URGENCY).reverse().map(x=><option key={x} value={x}>{stateLabel(x,lang)}</option>)}</select></Field>
     <details className={styles.wide} open={typeByHand||tried==="request"&&(!f.procCode.trim()||!f.procDisplay.trim())}><summary>{t.otherExam}</summary>
      <div className="form-section" data-columns={2}>
       <Field label={t.procDisplay} lang={lang} required wide error={need("request",!!f.procDisplay.trim())}><input id="im-pd" value={f.procDisplay} maxLength={200} onChange={e=>set("procDisplay")(e.target.value)}/></Field>
       <Field label={t.procSystem} lang={lang} required><select id="im-ps" value={f.procSystem} onChange={e=>set("procSystem")(e.target.value)}>{["LOINC","SNOMED-CT","RADLEX","LOCAL"].map(x=><option key={x}>{x}</option>)}</select></Field>
       <Field label={t.procCode} lang={lang} required error={need("request",!!f.procCode.trim())}><input id="im-pc" value={f.procCode} maxLength={32} autoComplete="off" spellCheck={false} onChange={e=>set("procCode")(e.target.value)}/></Field></div></details>
     <Field label={t.indication} lang={lang} required wide error={need("request",!!f.indication.trim())}><textarea id="im-in" rows={3} maxLength={1000} value={f.indication} onChange={e=>set("indication")(e.target.value)}/></Field>
     <PaperSheetLine lang={lang} disabled={busy||!f.indication.trim()} onAdd={line=>set("indication")(withPaperLine(f.indication,line,true))}/>
     <CheckField id="im-co" label={t.contrast} lang={lang} checked={f.contrast} onChange={set("contrast")}/>
    </FormSection>
    <FormSection legend={t.screening} columns={2}>
     {!protocols?<StateMessage {...unread("protocols")}/>:!protocols.length?<StateMessage kind="empty" message={t.noProtocol}/>:!f.modality?<p className="form-note">{t.pickModality}</p>:
      <>{!!questions.length&&<p className="form-note">{t.answerEach}</p>}{questions.map((q,i)=><Field key={q.code} label={q.label} lang={lang} required error={need("request",!!(f.answers[q.code]??"").trim())}>{asksPregnancy(q)?<select id={"im-q"+i} value={f.answers[q.code]??""} onChange={e=>set("answers")({...f.answers,[q.code]:e.target.value})}><option value="">{t.notAnswered}</option>{PREGNANCY_ANSWERS.map(([k,en,fr])=><option key={k} value={k}>{lang==="fr"?fr:en}</option>)}</select>:<input id={"im-q"+i} value={f.answers[q.code]??""} maxLength={1000} autoComplete="off" onChange={e=>set("answers")({...f.answers,[q.code]:e.target.value})}/>}</Field>)}</>}
     <Field label={t.screenOutcome} lang={lang} required hint={t.chooseOutcome} error={need("request",SCREEN_OUTCOMES.includes(f.screenOutcome))}><select id="im-so" value={f.screenOutcome} onChange={e=>set("screenOutcome")(e.target.value)}>
      <option value="">{t.notAnswered}</option><option value="CLEARED">{t.cleared}</option><option value="NOT_CLEARED">{t.notCleared}</option><option value="UNKNOWN">{t.unknownOutcome}</option><option value="REFERRED_TO_REVIEWER">{t.referred}</option></select></Field>
     {askWhy&&<Field label={lang==="fr"?"Pourquoi l’examen est autorisé alors que la patiente est ou pourrait être enceinte":"Why the examination may go ahead although the patient is or may be pregnant"} lang={lang} required wide error={need("request",f.screenWhy.trim().length>=3)}><input id="im-why" value={f.screenWhy} maxLength={500} autoComplete="off" onChange={e=>set("screenWhy")(e.target.value)}/></Field>}
    </FormSection>
    <FormActions primary={t.sendRequest} icon={<Send {...I}/>} busy={busy} disabled={!protocols?.length}/></form>}

   <Panel title={t.reviewTitle}>
    {!rows?<StateMessage {...unread("rows")}/>:!listed.length?<StateMessage kind="empty" message={t.nothingWaiting}/>:<ul className={styles.list}>{listed.map(r=><li key={r.requestId}><span>{priorityBadge(r.priority)}{who(r.patientId)} · {studyName(r)}</span>
     <button type="button" className={secondary} onClick={()=>void open(r.requestId)}><ClipboardCheck {...I}/>{t.reviewScreening}</button></li>)}</ul>}</Panel>
   {sheet(underReview&&detail&&<>{banner(detail,allergy)}<form className={"cx-form "+styles.form} noValidate onSubmit={submit(()=>decide(detail,"APPROVED"))}>
    <Panel title={studyName(detail)} action={closeButton}>{requestFacts}
     <h3>{t.screening}</h3>{detail.screeningConfirmReason&&<p className="form-note"><strong>{lang==="fr"?"Autorisé malgré une grossesse possible :":"Cleared although pregnancy is possible:"}</strong> {detail.screeningConfirmReason}</p>}<dl className="kv">{Object.entries(detail.screeningAnswers??{}).map(([k,v])=><div key={k}><dt>{questionLabel(detail.modalityCode,k)}</dt><dd>{typeof v==="string"?v:JSON.stringify(v)}</dd></div>)}</dl>
     {arrivalReviewWaits(detail)&&<ArrivalAnswers a={detail.arrivalScreenings!.at(-1)!} by={staff(detail.arrivalScreenings!.at(-1)!.recordedBy??null)} lang={lang}/>}</Panel>
    <FormSection legend={t.reviewTitle}><NcField lang={lang} kind="check" label={["Allergy (contrast, drugs, latex)","Allergie (contraste, médicaments, latex)"]} why={["allergies are read from the patient record (banner above)","les allergies sont lues dans le dossier du patient (bandeau ci-dessus)"]}/>{reasonField("im-rc",lang==="fr"?"Motif et précautions":"Reason and precautions","review",true)}</FormSection>
    <FormActions primary={t.approve} icon={<Check {...I}/>} busy={busy} secondary={<button type="button" className="button button-danger" onClick={()=>void decide(detail,"DECLINED")}><X {...I}/>{t.decline}</button>}/></form></>,closeDetail,detail)}</>}

  {settingsView&&(settingsAllowed===null?<StateMessage kind="loading" message={t.loading}/>:settingsAllowed?<ImagingSettings lang={lang}/>:<StateMessage kind="denied" message={t.settingsDenied}/>)}
  {sheet(screen==="M12-S05"&&!settingsView&&detail&&<>{banner(detail,allergy)}<Panel title={studyName(detail)} description={t.pacsNote} action={closeButton}>{requestFacts}
   {!detail.acquisition&&<StateMessage kind="empty" message={t.noImages}/>}
   <div className={"row "+styles.actions}><button type="button" disabled={busy||!detail.acquisition} onClick={()=>void launch()}><ExternalLink {...I}/>{t.launch}</button></div>
   {viewer&&<div role="status" aria-live="polite" className={styles.stack}>{!viewer.pacs.available&&<StateMessage kind="unavailable" message={t.pacsUnavailable+" "+serverMessage(viewer.pacs.reason,lang)}/>}
    {viewer.pacs.available&&viewer.pacs.launchReference&&<p className={"row "+styles.actions}><a href={viewer.pacs.launchReference} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"><ExternalLink {...I}/>{t.viewerReady}</a><span className={styles.helper}>{t.viewerShort}</span></p>}
    <dl className="kv">{Object.entries(viewer.study).filter(([k])=>k in viewerLabels).map(([k,v])=><div key={k}><dt>{viewerLabels[k]}</dt><dd>{k==="outcome"?stateLabel(v,lang):String(v)}</dd></div>)}</dl></div>}
  </Panel>{nextSteps}</>,closeDetail,detail)}

  {/* Where only the radiologist writes ultrasound reports, nobody else is offered a new one; a draft already started is still finished. */}
  {sheet(reportNotOffered&&detail&&<>{banner(detail,allergy)}<Panel title={studyName(detail)} action={closeButton}>{requestFacts}
   <StateMessage kind="empty" message={serverMessage("sonographer_reports_off",lang)}/></Panel>{reportsList}{nextSteps}</>,closeDetail,detail)}
  {sheet(sentReport&&!reportNotOffered&&detail&&<>{banner(detail,allergy)}<Panel title={studyName(detail)} action={closeButton}>{requestFacts}
   <p className={styles.notice} role="status" data-report-sent="">{lang==="fr"?"Signé et envoyé pour vérification. Le compte rendu est affiché ci-dessous tel qu’il a été envoyé ; le vérificateur l’accepte ou vous le renvoie pour correction.":"Signed and sent for verification. The report is shown below as it was sent; the verifier accepts it or sends it back to you for correction."}</p></Panel>{reportsList}{nextSteps}</>,closeDetail,detail)}
  {sheet(screen==="M12-S06"&&!reportNotOffered&&!sentReport&&detail&&<>{banner(detail,allergy)}<form className="cx-form" noValidate onSubmit={submit(submitDraft)}>
   <Panel title={studyName(detail)} description={open1?t.draftOpen+" "+open1.versionNo+" · "+t.author+": "+staff(open1.authorId):undefined} action={closeButton}>{requestFacts}</Panel>
   {othersDraft&&open1&&<DrawnSection legend={lang==="fr"?"Brouillon d’un collègue":"A colleague's draft"}><p className="full note">{lang==="fr"?"Seul l’auteur peut finir ce brouillon. S’il est absent, reprenez-le : son texte est gardé à son nom et recopié dans votre compte rendu.":"Only the author can finish this draft. If they are away, take it over: their text is kept under their name and copied into your report."}</p>
    {reasonField("im-to",lang==="fr"?"Motif de la reprise":"Reason for taking over","takeover",true)}
    <button type="button" className="b s" disabled={busy} onClick={()=>{if(!reasonOk){invalid("takeover");return;}void run("reports/"+open1.versionId+"/return",{reasonCode:typedReason,expectedRowVersion:open1.rowVersion},()=>set("reasonText")(""));}}><Undo2 {...I}/>{lang==="fr"?"Reprendre ce brouillon":"Take over this draft"}</button></DrawnSection>}
   <p className="full note">{lang==="fr"?"* Champ obligatoire":"* Required field"}</p>
   {templateMissing&&<div className="full" role="status"><p className="note"><strong>{serverMessage("report_template_not_configured",lang)}</strong></p>{mayPropose&&<FirstDayLink lang={lang}/>}</div>}
   {!!templates?.length&&<DrawnSection legend={t.template}><DrawnField label={t.template} lang={lang}><select id="im-tp" value="" onChange={e=>applyTemplate(e.target.value)}><option value="">{t.noTemplate}</option>{templates.map(x=><option key={x.configId} value={x.configId}>{configName(x)}</option>)}</select></DrawnField></DrawnSection>}
   <DrawnSection legend={t.comparison}><DrawnField full label={t.comparison} lang={lang}><textarea id="im-cm" rows={3} maxLength={4000} value={f.comparison} onChange={e=>set("comparison")(e.target.value)}/></DrawnField></DrawnSection>
   {(()=>{const g=echoGroup(detail.modalityCode,detail.procedureDisplay);return g?<EchoMeasurements group={g} lang={lang} requestId={detail.requestId} acquired={!!detail.acquisition} saved={(detail as unknown as {measurements?:StoredMeasurement[]}).measurements} onSaved={()=>void open(detail.requestId,true)}/>:null;})()}
   <DrawnSection legend={t.findings}><DrawnField full label={t.findings} lang={lang} required error={need("sign",!!f.findings.trim())}><textarea id="im-fi" rows={8} maxLength={20000} value={f.findings} onChange={e=>set("findings")(e.target.value)}/></DrawnField>
    <PaperSheetLine lang={lang} disabled={busy} onAdd={line=>set("findings")(withPaperLine(f.findings,line))}/></DrawnSection>
   <DrawnSection legend={t.impression}><DrawnField full label={t.impression} lang={lang} required error={need("sign",!!f.impression.trim())}><textarea id="im-im" rows={4} maxLength={4000} value={f.impression} onChange={e=>set("impression")(e.target.value)}/></DrawnField></DrawnSection>
   <AttachImages lang={lang} requestId={detail.requestId}/>
   <DrawnSection legend={t.criticalShort} note={t.criticalNote}>
    <DrawnCheck id="im-cr" label={t.critical} lang={lang} checked={f.critical} onChange={v=>{if(!pending.current)setF(previous=>({...previous,critical:v,criticalDef:v?previous.criticalDef:""}));}}/>
    {f.critical&&<DrawnField label={t.criticalDef} lang={lang} error={need("report",reportValid())}><select id="im-cd" value={f.criticalDef} onChange={e=>set("criticalDef")(e.target.value)}><option value="">{t.none}</option>
     {f.criticalDef&&!definitions?.some(d=>d.configId===f.criticalDef)&&<option value={f.criticalDef}>{t.recorded}</option>}
     {definitions?.map(d=><option key={d.configId} value={d.configId}>{configName(d)}</option>)}</select></DrawnField>}
    {f.critical&&!definitions&&failures.definitions&&<StateMessage {...unread("definitions")}/>}
   </DrawnSection>
   {!open1&&detail.reports.some(r=>r.status==="VERIFIED")&&<DrawnSection legend={t.amend} columns={2}>
    <DrawnField label={t.amendOf} lang={lang}><select id="im-am" value={f.amends} onChange={e=>set("amends")(e.target.value)}><option value="">{t.none}</option>
     {detail.reports.filter(r=>r.status==="VERIFIED").map(r=><option key={r.versionId} value={r.versionId}>{t.version} {r.versionNo}</option>)}</select></DrawnField>
    <DrawnField label={t.amendReason} lang={lang} required={!!f.amends} hint={t.reasonHint} error={need("report",!f.amends||reason.test(amendCode))}><input id="im-ar" value={f.amendReason} maxLength={64} autoComplete="off" onChange={e=>set("amendReason")(e.target.value)}/></DrawnField>
   </DrawnSection>}
   <DrawnActions primary={t.sign} icon={<Send {...I}/>} disabled={busy||othersDraft} secondary={<button type="button" className="b s" disabled={busy} onClick={draft}><Save {...I}/>{t.saveDraft}</button>}/></form>{reportsList}{nextSteps}</>,closeDetail,detail)}

  {screen==="M12-S07"&&<><Panel title={t.verifyList} description={t.sod}>
   <TabList tabs={[{key:"all",label:t.all,count:queue?.length??0},{key:"critical",label:t.criticalTab,count:(queue??[]).filter(v=>v.criticalFinding).length,urgent:true}]} active={tab==="critical"?"critical":"all"} onChange={setTab} label={t.verifyList} idPrefix="im-queue"/>
   <TabPanel idPrefix="im-queue" tabKey={tab==="critical"?"critical":"all"} active>
    <WorklistTable caption={t.verifyList} clinical rows={queueShown} rowKey={v=>v.versionId} rowTone={v=>v.criticalFinding?"urgent":undefined}
     state={!queue?unread("queue"):!queueShown.length?{kind:"empty",message:t.nothingWaiting}:undefined}
     columns={[{key:"patient",label:t.patient,render:v=>who(v.patientId)},{key:"number",label:t.number,render:v=>v.accessionNumber},
      {key:"version",label:t.version,render:v=><>{v.versionNo}{v.kind==="AMENDMENT"&&<Badge tone="warning">{t.amended}</Badge>}{v.criticalFinding&&criticalBadge}</>},
      {key:"author",label:t.author,render:v=>staff(v.authorId)},{key:"submitted",label:t.submitted,render:v=>v.submittedAt?showTime(v.submittedAt):"—"},
      {key:"action",label:t.action,render:v=><button type="button" className={secondary} disabled={busy} onClick={()=>void open(v.requestId)}><FileText {...I}/>{t.openResult}</button>}]}/></TabPanel></Panel>
   {sheet(detail&&verifying&&<>{banner(detail,allergy)}<form className="cx-form" noValidate onSubmit={submit(()=>verify(verifying,detail))}>
    <Panel title={studyName(detail)} action={closeButton}>{requestFacts}{detail.reports.filter(r=>r.versionId===verifying.versionId).map(reportText)}</Panel>
    <DrawnSection legend={t.returnReport}>{reasonField("im-vr",t.returnReason,"return",false)}
     <div className={"row "+styles.actions}><button type="button" className="b s" disabled={busy} onClick={()=>returnIt(verifying)}><Undo2 {...I}/>{t.returnReport}</button></div></DrawnSection>
    <DrawnActions primary={t.verify} icon={<ShieldCheck {...I}/>} busy={busy} disabled={!detail.reports.some(r=>r.versionId===verifying.versionId)}/></form>{nextSteps}</>,closeDetail,detail)}</>}
  </fieldset>}
  {dialog}
 </section></ImagingShell>;
}
