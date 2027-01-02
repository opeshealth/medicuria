"use client";
import {noteServiceTime,serviceNow} from "./service-clock";
import {PaperSheetLine} from "../notes/PaperSheetLine";
import {withPaperLine} from "../../lib/clinical/paper-sheet";
import {uuidV4} from "../../lib/uuid";
import {useCallback,useEffect,useMemo,useRef,useState,type MouseEvent} from "react";
import Link from "next/link";
import {OutsideShell} from "../app-shell/ShellControls";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {IfOpen} from "../app-shell/IfOpen";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {csrfHeader} from "../../lib/clinical-bff";
import {Badge,FacilityDateTimeInput,PatientBanner,StateMessage,calculateNews2,useConfirmDialog,type AvpuLevel} from "../dashboards/kit";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {setPatientHandoff} from "../encounters/patient-handoff";
import {takeActivePatient} from "../../lib/patient-context/active-patient";
import {isEncounterNavigation} from "../encounters/encounter-context";
import {usePatientIdentities,patientLabel} from "../shared-pickers/pickers";
import {Activity,Baby,Ban,BedDouble,CircleAlert,CircleCheck,ClipboardCheck,ClipboardList,CreditCard,FileText,HeartPulse,Info,MessagesSquare,PenLine,Play,RefreshCw,Save,Send,Siren,Stethoscope,TriangleAlert,Users} from "lucide-react";
import {VITAL_FIELDS,AVPU,bodyMassIndex,buildObservations,readDeepLink} from "../../lib/triage-vitals.mjs";
import {doctorRoomsFirst,roomLabel,roomWarning} from "../../lib/consultation-rooms.mjs";
import {arrivalPoint,commandLedger,observationSteps,defaultPoint,fill,outcomeTone,readHandoff,readOrder,recordedVitals,sendTriageSteps,signRefusal,staleChange,type HandoffKind,type RecordedObservation,type SignedStanding,type StepsResult,type TriageStep} from "../../lib/triage-handoff.mjs";
import {stepWords,triageStepOf} from "../../lib/triage/emergency-record.mjs";
import {SecondClinicianStep} from "./TriagePriorityPanel";
import {EscalationReminder} from "./EscalationReminder";
import {NEWS_NOT_FOR,newsApplies,noteWithPregnancy,pregnancyAsked,pregnancyInNote,type PregnancyAnswer} from "../../lib/triage-news.mjs";
import {GLUCOSE_UNITS,ageInMonths,glucoseToMmol} from "../../lib/triage/vital-range.mjs";
import {useTriageOptions} from "../../lib/triage/use-triage-options";
import {ConsultationAssignStep} from "./ConsultationAssignStep";
import {locateSignedCase,readRecordedAssessment,type RecordedAssessment} from "./signed-cases";
import {AcuityPolicyGovernance} from "./AcuityPolicyGovernance";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {ConsentCheckNotice} from "./ConsentCheckNotice";
import {consentUnanswered} from "../../lib/triage/consent-unanswered.mjs";
import styles from "./TriageAssessmentWorkspace.module.css";
import {fullAddress,pageRefreshed} from "../../lib/patient-context/plain-address.ts";
import {DrawnHead} from "../nursing/NursePage";

/**
 * M03-S03 triage assessment for the nurse: pick a case from the care-scope facility queue, start the assessment,
 * record the presenting complaint and vital signs, then sign. Uses only existing triage commands
 * (ASSESSMENT_BEGIN, ASSESSMENT_NARRATIVE, OBSERVATION_RECORD, ASSESSMENT_ATTEST). Priority is set by a second
 * clinician (maker-checker) and is never offered here.
 */
type Locale="en"|"fr";
type Row={patientId:string;caseId:string;stage:string;revision:number;arrivedAt:string;paused:boolean;safetyHold:boolean;manualEscalation:boolean;emergency?:boolean;firstLook?:string|null};
type VitalKey=typeof VITAL_FIELDS[number]["key"];
type Form={complaint:string;redFlags:string;takenAt:string;oxygen:string;avpu:string}&Record<VitalKey,string>;
const blank=():Form=>({complaint:"",redFlags:"",takenAt:"",oxygen:"",avpu:"",systolic:"",diastolic:"",heartRate:"",respRate:"",spo2:"",temperature:"",gcs:"",pain:"",glucose:"",weight:"",height:"",oxygenFlow:""});
const SCREEN="M03-S03";

const parseNum=(v:string)=>{
 const clean=v.trim().replace(",",".");
 if(!clean)return null;
 const n=Number(clean);
 return Number.isFinite(n)?n:null;
};

export const ASSESSMENT_TEXT={
 en:{title:"Triage assessment",lead:"Choose a patient from your triage queue, start the assessment, record the complaint and vital signs, then sign.",language:"Language",
  queue:"Your triage queue",pick:"Patient",pickNone:"Select a patient",arrived:"Arrival",retry:"Try again",
  loading:"Loading the triage queue…",empty:"No patient is waiting for triage.",signin:"Your session has ended. Sign in again.",denied:"You do not have access to the triage queue.",failed:"The triage queue could not be loaded. This does not mean nobody is waiting.",stale:"The queue could not be updated just now. The list below may be out of date.",
  hold:"Safety hold",paused:"Queue paused",escalated:"Escalated",
  stageCalled:"The patient has been called. Start the assessment to record findings.",begin:"Start assessment",
  stageOther:"Triage has not started for this patient. Press the button: the triage form opens on them.",
  stageSigned:"The assessment is signed. The priority can be set now.",
  complaintHeading:"Presenting complaint",complaint:"Presenting complaint and symptoms",complaintHint:"In the patient's words where possible. Up to 2000 characters.",
  vitalsHeading:"Vital signs",vitalsHint:"Fill in the measurements you took. Leave a field empty if it was not measured.",
  takenAt:"Time taken",takenAtHint:"Leave empty to use the current time.",
  systolic:"Blood pressure, systolic",diastolic:"Blood pressure, diastolic",heartRate:"Heart rate",respRate:"Respiratory rate",spo2:"Oxygen saturation (SpO2)",
  oxygen:"Breathing",oxygenNone:"Select",roomAir:"On room air",onOxygen:"On oxygen",
  temperature:"Temperature",gcs:"Glasgow Coma Scale (GCS)",avpu:"Consciousness (AVPU)",avpuNone:"Not assessed",avpuA:"A: Alert",avpuV:"V: Responds to voice",avpuP:"P: Responds to pain",avpuU:"U: Unresponsive",
  pain:"Pain score (0 none, 10 worst)",glucose:"Blood glucose",weight:"Weight",height:"Height",oxygenFlow:"Oxygen flow rate",range:"Accepted range: {range}",
  redFlags:"Red flags observed",redFlagsHint:"Danger signs you saw or were told about. Up to 500 characters. Saving again replaces the earlier complaint and red flags.",redFlagsPrefix:"Red flags: ",
  groupCirculation:"Circulation and breathing",groupNeuro:"Temperature, consciousness and pain",groupBody:"Glucose and body measurements",bmi:"Body mass index (calculated, not saved)",bmiNone:"Enter weight and height",
  declHeading:"A measurement could not be taken",declWhat:"Measurement",declWhy:"Reason",declChoose:"Choose",declRefused:"The patient refused",declEquipment:"Equipment not available",declUnable:"The patient could not cooperate",declNotIndicated:"Not appropriate for this patient",declOtherReason:"Another reason",declOtherText:"Reason in your words",declRecord:"Record as not taken",declDone:"Recorded as not taken. The doctor sees it with the reason.",declFailed:"It could not be recorded. Nothing was saved. Try again.",declMissing:"Choose the measurement and give the reason.",
  newsScore:"NEWS2: {total} · {band}",newsHeading:"NEWS2 early-warning score, shown as a guide only. A clinician sets the priority.",escSaveFirst:"Save the vital signs, then escalate from the record below.",escTitle:"Escalate this patient",escButton:"Escalate now",escDone:"Escalated. The patient is marked urgent in every queue, and the priority can be set now.",escReasonLabel:"Why you are escalating",escReasonHint:"Danger signs, the NEWS2 score, or what worries you. Up to 500 characters.",escReasonAuto:"NEWS2 {total}: {response}",escOther:"Escalate for another reason",escLost:"It is not confirmed that the escalation was recorded. Press again: it is not recorded twice. If it is urgent, call the doctor directly.",escFailed:"The escalation was not recorded. Try again; if it fails, call the doctor directly.",escalatedNow:"Escalated",escNeedReason:"Say why you are escalating.",newsExtreme:"Single parameter score ≥ 3",newsBands:{low:"Low risk",["low-medium"]:"Low-medium risk",medium:"Medium risk",high:"High risk"} as Record<string,string>,
  handoffLabel:"Next steps for this patient",toHandover:"Handover",toChart:"Consultation chart",toBeds:"Bed board",stageUnknown:"In triage",
  errFlow:"A flow rate applies only when the patient is on oxygen.",errArrival:"The time is before the patient arrived.",errComplaint:"Enter the presenting complaint with the red flags (2000 characters in total at most).",
  errRange:"Outside the accepted range. Check the value.",errNumber:"Enter a number.",errInteger:"Enter a whole number.",errPair:"Enter both systolic and diastolic, with diastolic lower than systolic.",
  errOxygen:"Say whether the patient is on room air or on oxygen.",errTime:"Enter a valid time that is not in the future.",errEmpty:"Enter the complaint or at least one vital sign.",
  save:"Save complaint and vital signs",saving:"Saving…",saved:"Saved to the patient's triage record.",
  signHeading:"Sign the assessment",signHint:"Signing confirms the documented complaint and vital signs. After signing, entries can only be added as an addendum.",sign:"Sign assessment",signing:"Signing…",signed:"Assessment signed.",signConfirm:"Sign the triage assessment for {name}? After signing, entries can only be added as an addendum.",
  checker:"Priority is set by a clinician. If your hospital requires a second clinician, the nurse who signed this assessment cannot also set it.",
  e401:"Your session has ended. Sign in again.",e404:"Your role cannot perform this step, or the patient is no longer in your care area.",e409:"The patient's record is not at a step that allows this. The queue has been updated.",
  e412:"Someone else updated this record. The queue has been updated; review before retrying.",e422:"The values were refused. Check them and try again.",e503:"The service is unavailable. Your entries are kept; try again.",
  partial:"Some entries were saved before the error. Review the updated queue before retrying.",
  signSend:"Sign and send to the doctor",signSendHeading:"Sign and send to the doctor",signSendConfirm:"Sign the triage assessment for {name} and send the patient to {point}? After signing, entries can only be added as an addendum.",
  point:"Consultation point",pointNone:"Select",doctors:"Doctors: {names}",thePoint:"the consultation point",patientStart:"This patient",patientMid:"this patient",
  sendHint:"The patient joins the doctor's queue at this point. If payment is still due, they join once it is confirmed; an emergency joins at once.",
  needPoint:"Choose the consultation point to send the patient to.",pointClosed:"That consultation point is closed. Choose another.",
  noPoint:"No consultation point is open, so the patient cannot be sent yet. You can still sign the assessment.",pointsFailed:"The consultation points could not be loaded. You can sign now and send the patient afterwards.",
  pointsLoading:"Loading the consultation points…",holdSign:"This patient is on a safety hold. The assessment cannot be signed until the hold is cleared.",
  saveFirst:"Save the complaint and vital signs before signing.",
  lost:"The answer did not arrive. Your entries are kept: press the button again, and nothing is recorded twice.",
  lostSign:"The answer did not arrive, so it is not known yet whether the assessment for {patient} was signed. Try again: it is never signed or sent twice.",
  staleGone:"This patient is no longer in your triage queue: someone else has signed or moved the record. Nothing was recorded from this screen.",
  staleStage:"Someone else changed this record: it is now at the step “{stage}”. Your last entry was not recorded. Check the record, then continue.",
  staleEdited:"Someone else added to this record while you were working. Your last entry was not recorded. Check it, then save or sign again.",
  gone:"This patient is no longer in your triage queue: someone else has signed or moved the record. Anything you had not saved was not recorded.",
  outHeading:"Assessment signed",outQueued:"Signed. {patient} is now waiting for {point}.",outHeldPayment:"Signed. {patient} will appear in {point}'s queue when payment is confirmed.",
  outHeldVitals:"Signed. {patient} will appear in {point}'s queue once the triage record has been checked. Nothing more is needed from you.",
  outHeldTriage:"Signed. {patient} will appear in {point}'s queue once the triage record has been read. Nothing more is needed from you.",
  outNone:"Signed. Not sent to a doctor yet.",outConsulted:"Signed. A doctor has already finished this patient's consultation; there is nothing to send.",outUnknown:"Signed.",outElsewhere:"Signed. {patient} already has a ticket at {point} and stays there.",
  outCashier:"Waiting for payment at the cashier.",
  whereChecking:"Checking where the patient is…",whereSent:"{patient} is waiting for {point}.",whereDoctor:"{patient} is with the doctor at {point}.",whereConsulted:"{patient} has been seen by the doctor. Nothing more is needed here.",whereNot:"{patient} is not in a doctor's queue yet.",
  whereHeldPayment:"{patient} will appear in {point}'s queue when payment is confirmed at the cashier.",whereHeldVitals:"{patient} will appear in {point}'s queue once the triage record has been checked.",whereHeldTriage:"{patient} will appear in {point}'s queue once the triage record has been read.",
  whereNotSure:"{patient} is not in a doctor's queue: not sent yet, or waiting for payment.",
  whereUnread:"Where the patient is could not be checked. Check again, or look at the signed assessments on the triage queue.",checkAgain:"Check again",
  sendToDoctor:"Send to the doctor",backToQueue:"Back to the triage queue",
  recHeading:"Recorded for this visit",recHint:"What is on the patient's triage record now. This is what you sign.",recLoading:"Loading what is recorded…",
  recEmpty:"Nothing is recorded for this visit yet. Save the complaint and vital signs first.",recFailed:"What is recorded could not be read. This does not mean nothing is recorded.",
  recNoComplaint:"No complaint recorded.",recNoVitals:"No vital sign recorded.",recArrival:"Reason given on arrival",recOther:"Other measurement",
  recAbnormal:"Outside the NEWS2 normal range",recNews:"From the latest recorded value of each sign.",recEarlier:"Earlier values ({n})",recCorrected:"corrected",recDeclined:"Not measured",
  stages:{ARRIVED:"Arrived",WAITING:"Waiting",CALLED:"Called",ASSESSING:"Being assessed",ASSESSED:"Assessment signed",PRIORITIZED:"Priority set",ASSIGNED:"Assigned",HANDED_OVER:"Handed over",CLOSED:"Closed"} as Record<string,string>},
 fr:{title:"Évaluation de triage",lead:"Choisissez un patient dans votre file de triage, commencez l'évaluation, saisissez le motif et les signes vitaux, puis signez.",language:"Langue",
  queue:"Votre file de triage",pick:"Patient",pickNone:"Sélectionner un patient",arrived:"Arrivée",retry:"Réessayer",
  loading:"Chargement de la file de triage…",empty:"Aucun patient n'attend le triage.",signin:"Votre session a expiré. Reconnectez-vous.",denied:"Vous n'avez pas accès à la file de triage.",failed:"La file de triage n'a pas pu être chargée. Cela ne signifie pas que personne n'attend.",stale:"La file n'a pas pu être mise à jour à l'instant. La liste ci-dessous n'est peut-être plus à jour.",
  hold:"Blocage de sécurité",paused:"File suspendue",escalated:"Escaladé",
  stageCalled:"Le patient a été appelé. Commencez l'évaluation pour saisir les constats.",begin:"Commencer l'évaluation",
  stageOther:"Le triage de ce patient n'a pas commencé. Appuyez sur le bouton\u00a0: la fiche de triage s'ouvre pour ce patient.",
  stageSigned:"L'évaluation est signée. La priorité peut être définie maintenant.",
  complaintHeading:"Motif de consultation",complaint:"Motif de consultation et symptômes",complaintHint:"Avec les mots du patient si possible. 2000 caractères maximum.",
  vitalsHeading:"Signes vitaux",vitalsHint:"Saisissez les mesures effectuées. Laissez vide ce qui n'a pas été mesuré.",
  takenAt:"Heure de la mesure",takenAtHint:"Laisser vide pour utiliser l'heure actuelle.",
  systolic:"Pression artérielle systolique",diastolic:"Pression artérielle diastolique",heartRate:"Fréquence cardiaque",respRate:"Fréquence respiratoire",spo2:"Saturation en oxygène (SpO2)",
  oxygen:"Respiration",oxygenNone:"Sélectionner",roomAir:"À l'air ambiant",onOxygen:"Sous oxygène",
  temperature:"Température",gcs:"Score de Glasgow (GCS)",avpu:"Conscience (AVPU)",avpuNone:"Non évaluée",avpuA:"A\u00a0: Alerte",avpuV:"V\u00a0: Réagit à la voix",avpuP:"P\u00a0: Réagit à la douleur",avpuU:"U\u00a0: Aréactif",
  pain:"Score de douleur (0 aucune, 10 maximale)",glucose:"Glycémie",weight:"Poids",height:"Taille",oxygenFlow:"Débit d'oxygène",range:"Plage acceptée\u00a0: {range}",
  redFlags:"Signes d'alarme observés",redFlagsHint:"Signes de danger observés ou rapportés. 500 caractères maximum. Un nouvel enregistrement remplace le motif et les signes d'alarme précédents.",redFlagsPrefix:"Signes d'alarme : ",
  groupCirculation:"Circulation et respiration",groupNeuro:"Température, conscience et douleur",groupBody:"Glycémie et mesures corporelles",bmi:"Indice de masse corporelle (calculé, non enregistré)",bmiNone:"Saisissez le poids et la taille",
  declHeading:"Une mesure n'a pas pu être prise",declWhat:"Mesure",declWhy:"Motif",declChoose:"Choisir",declRefused:"Le patient a refusé",declEquipment:"Matériel indisponible",declUnable:"Le patient n'a pas pu coopérer",declNotIndicated:"Non adaptée à ce patient",declOtherReason:"Autre motif",declOtherText:"Motif, avec vos mots",declRecord:"Enregistrer comme non prise",declDone:"Enregistrée comme non prise. Le médecin la voit avec le motif.",declFailed:"L'enregistrement a échoué. Rien n'a été enregistré. Réessayez.",declMissing:"Choisissez la mesure et indiquez le motif.",
  newsScore:"NEWS2\u00a0: {total} · {band}",newsHeading:"Score d'alerte précoce NEWS2, affiché à titre indicatif. Un clinicien définit la priorité.",escSaveFirst:"Enregistrez les signes vitaux, puis escaladez depuis le dossier ci-dessous.",escTitle:"Escalader ce patient",escButton:"Escalader maintenant",escDone:"Escalade enregistrée. Le patient est marqué urgent dans toutes les files et la priorité peut être définie maintenant.",escReasonLabel:"Pourquoi vous escaladez",escReasonHint:"Signes de danger, score NEWS2 ou ce qui vous inquiète. 500 caractères au plus.",escReasonAuto:"NEWS2 {total}\u00a0: {response}",escOther:"Escalader pour une autre raison",escLost:"Rien ne confirme que l’escalade est enregistrée. Appuyez de nouveau : elle ne sera pas enregistrée deux fois. En cas d’urgence, appelez directement le médecin.",escFailed:"L’escalade n’a pas été enregistrée. Réessayez\u00a0; en cas d’échec, appelez directement le médecin.",escalatedNow:"Escaladé",escNeedReason:"Indiquez pourquoi vous escaladez.",newsExtreme:"Paramètre isolé ≥ 3",newsBands:{low:"Risque faible",["low-medium"]:"Risque faible-modéré",medium:"Risque modéré",high:"Risque élevé"} as Record<string,string>,
  handoffLabel:"Étapes suivantes pour ce patient",toHandover:"Transmission",toChart:"Dossier consultation",toBeds:"Tableau des lits",stageUnknown:"Au triage",
  errFlow:"Un débit ne s'applique que si le patient est sous oxygène.",errArrival:"L'heure précède l'arrivée du patient.",errComplaint:"Saisissez le motif de consultation avec les signes d'alarme (2000 caractères au total au maximum).",
  errRange:"Hors de la plage acceptée. Vérifiez la valeur.",errNumber:"Saisissez un nombre.",errInteger:"Saisissez un nombre entier.",errPair:"Saisissez la systolique et la diastolique, la diastolique étant inférieure.",
  errOxygen:"Indiquez si le patient est à l'air ambiant ou sous oxygène.",errTime:"Saisissez une heure valide qui n'est pas dans le futur.",errEmpty:"Saisissez le motif ou au moins un signe vital.",
  save:"Enregistrer le motif et les signes vitaux",saving:"Enregistrement…",saved:"Enregistré dans le dossier de triage du patient.",
  signHeading:"Signer l'évaluation",signHint:"La signature confirme le motif et les signes vitaux saisis. Après signature, seul un addendum est possible.",sign:"Signer l'évaluation",signing:"Signature…",signed:"Évaluation signée.",signConfirm:"Signer l'évaluation de triage de {name}\u00a0? Après signature, seul un addendum est possible.",
  checker:"La priorité est définie par un clinicien. Si votre hôpital exige un second clinicien, l'infirmier ou l'infirmière qui a signé cette évaluation ne peut pas aussi la définir.",
  e401:"Votre session a expiré. Reconnectez-vous.",e404:"Votre rôle ne permet pas cette étape, ou le patient n'est plus dans votre secteur de soins.",e409:"Le dossier du patient n'est pas à une étape qui permet cette action. La file a été mise à jour.",
  e412:"Quelqu'un d'autre a modifié ce dossier. La file a été mise à jour\u00a0; vérifiez avant de réessayer.",e422:"Les valeurs ont été refusées. Vérifiez-les et réessayez.",e503:"Le service est indisponible. Vos saisies sont conservées\u00a0; réessayez.",
  partial:"Certaines saisies ont été enregistrées avant l'erreur. Vérifiez la file mise à jour avant de réessayer.",
  signSend:"Signer et envoyer au médecin",signSendHeading:"Signer et envoyer au médecin",signSendConfirm:"Signer l'évaluation de triage de {name} et envoyer le patient à {point}\u00a0? Après signature, seul un addendum est possible.",
  point:"Point de consultation",pointNone:"Sélectionner",doctors:"Médecins\u00a0: {names}",thePoint:"ce point de consultation",patientStart:"Ce patient",patientMid:"ce patient",
  sendHint:"Le patient rejoint la file du médecin de ce point. Si un paiement est encore dû, il la rejoint dès sa confirmation\u00a0; une urgence la rejoint aussitôt.",
  needPoint:"Choisissez le point de consultation où envoyer le patient.",pointClosed:"Ce point de consultation est fermé. Choisissez-en un autre.",
  noPoint:"Aucun point de consultation n'est ouvert\u00a0: le patient ne peut pas encore être envoyé. Vous pouvez tout de même signer l'évaluation.",pointsFailed:"Les points de consultation n'ont pas pu être chargés. Vous pouvez signer maintenant et envoyer le patient ensuite.",
  pointsLoading:"Chargement des points de consultation…",holdSign:"Ce patient fait l'objet d'un blocage de sécurité. L'évaluation ne peut pas être signée avant la levée du blocage.",
  saveFirst:"Enregistrez le motif et les signes vitaux avant de signer.",
  lost:"La réponse n'est pas arrivée. Vos saisies sont conservées\u00a0: appuyez de nouveau sur le bouton, rien n'est enregistré deux fois.",
  lostSign:"La réponse n'est pas arrivée\u00a0: on ne sait pas encore si l'évaluation de {patient} a été signée. Réessayez\u00a0: elle n'est jamais signée ni envoyée deux fois.",
  staleGone:"Ce patient n'est plus dans votre file de triage\u00a0: quelqu'un d'autre a signé ou déplacé le dossier. Rien n'a été enregistré depuis cet écran.",
  staleStage:"Quelqu'un d'autre a modifié ce dossier\u00a0: il est maintenant à l'étape «\u00a0{stage}\u00a0». Votre dernière saisie n'a pas été enregistrée. Vérifiez le dossier, puis continuez.",
  staleEdited:"Quelqu'un d'autre a complété ce dossier pendant votre saisie. Votre dernière saisie n'a pas été enregistrée. Vérifiez, puis enregistrez ou signez de nouveau.",
  gone:"Ce patient n'est plus dans votre file de triage\u00a0: quelqu'un d'autre a signé ou déplacé le dossier. Ce que vous n'aviez pas enregistré n'a pas été conservé.",
  outHeading:"Évaluation signée",outQueued:"Signé. {patient} est maintenant en attente pour {point}.",outHeldPayment:"Signé. {patient} apparaîtra dans la file de {point} dès que le paiement sera confirmé.",
  outHeldVitals:"Signé. {patient} apparaîtra dans la file de {point} dès que le dossier de triage aura été vérifié. Vous n'avez rien d'autre à faire.",
  outHeldTriage:"Signé. {patient} apparaîtra dans la file de {point} dès que le dossier de triage aura été lu. Vous n'avez rien d'autre à faire.",
  outNone:"Signé. Pas encore envoyé à un médecin.",outConsulted:"Signé. Un médecin a déjà terminé la consultation de ce patient\u00a0; il n'y a rien à envoyer.",outUnknown:"Signé.",outElsewhere:"Signé. {patient} a déjà un ticket à {point} et y reste.",
  outCashier:"En attente de paiement à la caisse.",
  whereChecking:"Vérification de l'emplacement du patient…",whereSent:"{patient} est en attente pour {point}.",whereDoctor:"{patient} est avec le médecin à {point}.",whereConsulted:"{patient} a été vu par le médecin. Vous n'avez rien d'autre à faire ici.",whereNot:"{patient} n'est pas encore dans la file d'un médecin.",
  whereHeldPayment:"{patient} apparaîtra dans la file de {point} dès que le paiement sera confirmé à la caisse.",whereHeldVitals:"{patient} apparaîtra dans la file de {point} dès que le dossier de triage aura été vérifié.",whereHeldTriage:"{patient} apparaîtra dans la file de {point} dès que le dossier de triage aura été lu.",
  whereNotSure:"{patient} n'est dans la file d'aucun médecin\u00a0: pas encore envoyé, ou en attente de paiement.",
  whereUnread:"L'emplacement du patient n'a pas pu être vérifié. Vérifiez de nouveau, ou consultez les évaluations signées dans la file de triage.",checkAgain:"Vérifier de nouveau",
  sendToDoctor:"Envoyer au médecin",backToQueue:"Retour à la file de triage",
  recHeading:"Enregistré pour cette visite",recHint:"Ce qui figure maintenant dans le dossier de triage du patient. C'est ce que vous signez.",recLoading:"Chargement de ce qui est enregistré…",
  recEmpty:"Rien n'est encore enregistré pour cette visite. Enregistrez d'abord le motif et les signes vitaux.",recFailed:"Ce qui est enregistré n'a pas pu être lu. Cela ne signifie pas que rien n'est enregistré.",
  recNoComplaint:"Aucun motif enregistré.",recNoVitals:"Aucun signe vital enregistré.",recArrival:"Motif indiqué à l'arrivée",recOther:"Autre mesure",
  recAbnormal:"Hors de la plage normale NEWS2",recNews:"D'après la dernière valeur enregistrée de chaque signe.",recEarlier:"Valeurs précédentes ({n})",recCorrected:"corrigée",recDeclined:"Non mesuré",
  stages:{ARRIVED:"Arrivé",WAITING:"En attente",CALLED:"Appelé",ASSESSING:"Évaluation en cours",ASSESSED:"Évaluation signée",PRIORITIZED:"Priorité définie",ASSIGNED:"Attribué",HANDED_OVER:"Transféré",CLOSED:"Clôturé"} as Record<string,string>}
} as const;

type T=typeof ASSESSMENT_TEXT.en|typeof ASSESSMENT_TEXT.fr;
const errText=(t:T,code?:string)=>!code?null:code==="range"?t.errRange:code==="integer"?t.errInteger:code==="pair"?t.errPair:code==="oxygen"?t.errOxygen:code==="time"?t.errTime:code==="flow"?t.errFlow:code==="arrival"?t.errArrival:code==="complaint"?t.errComplaint:code==="empty"?t.errEmpty:t.errNumber;
const outcomeText=(t:T,kind:HandoffKind)=>kind==="queued"?t.outQueued:kind==="heldPayment"?t.outHeldPayment:kind==="heldVitals"?t.outHeldVitals:kind==="heldTriage"?t.outHeldTriage:kind==="consulted"?t.outConsulted:kind==="none"?t.outNone:t.outUnknown;
const fmt=(n:number,lang:Locale)=>lang==="fr"?String(n).replace(".",","):String(n);
const OPEN=["ARRIVED","WAITING","CALLED","ASSESSING","ASSESSED"];
type Point={pointId:string;nameEn:string;nameFr:string;active:boolean;staff?:{role:string;displayName:string}[]};
type Step=TriageStep<(keyof Form)[]>;
type Target={patientId:string;caseId:string;revision:number;stage:string};
/** One signing press, kept whole so that "Try again" can repeat it after the patient has left the list. The name is read when it is shown. */
type SignTarget=Target&{pointId:string|null};
/** `elsewhere`: the patient already had a ticket at another point than the one asked for, and stays there. */
type Outcome={patientId:string;caseId:string;kind:HandoffKind;pointId:string|null;elsewhere:boolean};
/**
 * A message about the nurse's last action, kept as the names of its sentences so that it follows a change of language, and shown beside
 * the action that produced it: `at` is the start card, the save button or the sign card.
 */
type NoticeKey="saved"|"saveFirst"|"errEmpty"|"e401"|"e404"|"e409"|"e412"|"e422"|"e503"|"pointClosed"|"partial"|"lost"|"staleGone"|"staleEdited";
type NoticePart={key:NoticeKey}|{key:"staleStage";stage:string};
type NoticeAt="begin"|"save"|"sign";
type Notice={kind:"ok"|"error";at:NoticeAt;parts:NoticePart[]};
/** What is saved on the selected case, read back from the service. A record that could not be read is never shown as an empty one. */
type Recorded={caseId:string;state:"loading"|"unreadable"}|{caseId:string;state:"ready";record:RecordedAssessment;busy:boolean};
/** The NEWS2 points of one recorded value, as the kit scores it; 0 for a sign NEWS2 does not score. Shown with words, never colour alone. */
function newsPoints(sign:string,value:string):number{
 if(sign==="AVPU")return (AVPU as readonly string[]).includes(value)?calculateNews2({avpu:value as AvpuLevel}).total:0;
 const n=parseNum(value);
 if(n===null)return 0;
 return sign==="RESPIRATORY_RATE"?calculateNews2({respiratoryRate:n}).total:sign==="SPO2"?calculateNews2({spo2:n}).total:sign==="BP_SYSTOLIC"?calculateNews2({systolicBp:n}).total
  :sign==="HEART_RATE"?calculateNews2({heartRate:n}).total:sign==="BODY_TEMPERATURE"?calculateNews2({temperatureC:n}).total:0;
}
const READ={credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}} as const;
/** The case this tab is assessing, kept for this tab only so a reload reopens it (sessionStorage: cleared with the tab, never in the URL). */
const KEPT="medicuria.m03-s03.case";
function keepCase(caseId:string){try{if(caseId)sessionStorage.setItem(KEPT,caseId);else sessionStorage.removeItem(KEPT);}catch{/* storage off: a reload starts empty */}}
function keptCase():string{try{return sessionStorage.getItem(KEPT)??"";}catch{return "";}}
const CONSULTATION="/api/clinical/triage/consultation";
/** Longer than the web service waits for clinical-core, so its own answer normally arrives first. */
const REPLY_WAIT_MS=20_000;

export function TriageAssessmentWorkspace(){
 const [lang,setLang]=useShellLanguage();const locale=(lang==="fr"?"fr":"en") as Locale;const t=ASSESSMENT_TEXT[locale];
 useFacilityProfile();
 const [rows,setRows]=useState<Row[]|null>(null),[queueState,setQueueState]=useState<""|"login"|"denied"|"error">(""),[stale,setStale]=useState(false);
 /** Whether this session may send a patient to a consultation point, as the triage queue read says. clinical-core decides on every request. */
 const [canSend,setCanSend]=useState(false);
 const [points,setPoints]=useState<Point[]>([]),[pointsState,setPointsState]=useState<"idle"|"ready"|"failed">("idle");
 const [arrivals,setArrivals]=useState<unknown[]>([]);
 /** The point the nurse chose for one case. Until she chooses, the point of the arrival ticket or the only open point is offered. */
 const [chosen,setChosen]=useState<{caseId:string;pointId:string}|null>(null),[pointMissing,setPointMissing]=useState(false);
 const [outcome,setOutcome]=useState<Outcome|null>(null);
 /** Where the signed patient stands when the answer did not say: being read, read, or "unread" when it could not be checked. */
 const [standing,setStanding]=useState<SignedStanding|"checking"|"unread"|null>(null);
 /** Signing presses whose answer never arrived, one per patient: each stays until its own answer arrives. */
 const [lostSigns,setLostSigns]=useState<SignTarget[]>([]);
 /** The signed case the move form below takes. `focus` false: brought in by the screen itself, without moving the nurse. */
 const [sendCase,setSendCase]=useState<{caseId:string;token:number;focus?:boolean}|null>(null);
 const outcomeRef=useRef<HTMLElement>(null),pointRef=useRef<HTMLSelectElement>(null),goneRef=useRef<HTMLParagraphElement>(null);
 /** Reads are numbered: only the newest one started is shown, so a slow older answer never replaces a newer one. */
 const [queueOrder]=useState(readOrder),[locateOrder]=useState(readOrder),[recordedOrder]=useState(readOrder);
 const latestQueue=useRef<Promise<Row[]|null>|null>(null);
 const [recorded,setRecorded]=useState<Recorded|null>(null);
 /** The case and revision of the record on screen; `holdRecorded` while a save reads it itself before saying "Saved". */
 const recordedAt=useRef(""),holdRecorded=useRef(false);
 /** Unanswered commands, kept exactly as sent: a retry after a lost reply repeats the same request (same command id, same revision). */
 const [ledger]=useState(()=>commandLedger(()=>uuidV4()));
 /** Once the queue has been read, a failed refresh keeps the rows and the selected patient on screen and says the list may be out of date. */
 const loaded=useRef(false);
 const {ask,dialog}=useConfirmDialog(locale);
 const [caseId,setCaseId]=useState("");
 const [form,setForm]=useState<Form>(blank);
 const [errors,setErrors]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState<""|"begin"|"save"|"sign"|"escalate"|"decline">("");
 // A measurement recorded as not taken (MEASUREMENT_DECLINED, the reason required by the service); the doctor sees it with the reason.
 const [decline,setDecline]=useState<{caseId:string;code:string;why:string;other:string;missing:boolean;state:""|"done"|"failed"|"lost"}|null>(null);
 const [escalation,setEscalation]=useState<{caseId:string;state:"done"|"failed"|"lost"}|null>(null);
 const [notice,setNotice]=useState<Notice|null>(null);
 const noticeRef=useRef<HTMLParagraphElement>(null);
 /** An unchanged measurement keeps its id and time across retries, so a retry replays instead of recording it twice. */
 const measured=useRef(new Map<string,Record<string,string>>());
 const [signedCount,setSignedCount]=useState(0),[unchecked,setUnchecked]=useState(0);

 const loadQueue=useCallback(()=>{
  const turn=queueOrder.start();
  const fail=(state:"login"|"denied"|"error")=>{if(loaded.current)setStale(true);else{setRows([]);setQueueState(state);}return null;};
  const reading:Promise<Row[]|null>=(async()=>{
   try{
    const r=await fetch("/api/clinical/triage/facility-queue?view=FACILITY_QUEUE",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});noteServiceTime(r);
    const v=r.status===200?await r.json() as {items?:Row[];canSendToConsultation?:unknown}:null;
    // A newer read has started since: its answer is the one shown, and the one this caller receives.
    if(!queueOrder.newest(turn))return latestQueue.current;
    if(r.status!==200)return fail(r.status===401?"login":r.status===403||r.status===404?"denied":"error");
    if(!v||!Array.isArray(v.items))return fail("error");
    const open=v.items.filter(x=>OPEN.includes(x.stage));
    loaded.current=true;setRows(open);setUnchecked(consentUnanswered(v));setQueueState("");setStale(false);setCanSend(v.canSendToConsultation===true);return open;
   }catch{return queueOrder.newest(turn)?fail("error"):latestQueue.current;}
  })();
  latestQueue.current=reading;
  return reading;
 },[queueOrder]);
 const loadPoints=useCallback(async()=>{
  try{
   const r=await fetch(CONSULTATION+"/points",READ);
   const v=r.status===200?await r.json() as {points?:Point[]}:null;
   if(!v||!Array.isArray(v.points)){setPointsState("failed");return;}
   setPoints(doctorRoomsFirst(v.points.filter(p=>p&&p.active===true&&typeof p.pointId==="string")));setPointsState("ready");
  }catch{setPointsState("failed");}
 },[]);
 /** The patient's arrival ticket only preselects the point; when it cannot be read the nurse chooses. */
 const loadArrivals=useCallback(async()=>{
  try{
   const r=await fetch("/api/clinical/triage/arrivals",READ);
   const v=r.status===200?await r.json() as {arrivals?:unknown}:null;
   if(v&&Array.isArray(v.arrivals))setArrivals(v.arrivals);
  }catch{/* no preselection */}
 },[]);
 useEffect(()=>{if(canSend)void loadPoints();},[canSend,loadPoints]);
 useEffect(()=>{void (async()=>{
  // The patient (and triage case) handed over by the queue, intake or home, read once before the queue loads; older ?patient=&case= links are honoured and removed.
  const legacy=typeof window==="undefined"?null:readDeepLink(fullAddress().search);
  const handed=takeActivePatient(legacy?{patient:legacy.patientId,triageCase:legacy.caseId}:null);
  const refreshed=pageRefreshed();
  const open=await loadQueue();
  if(!open)return;
  // After a refresh this tab reopens on the patient it was assessing, if that case is still open (never across tabs, never in the address).
  // A typed or shared address, or the menu, opens nobody: the kept case is let go.
  if(!handed){if(!refreshed){keepCase("");return;}const kept=keptCase();const again=kept?open.find(r=>r.caseId===kept):undefined;if(again)setCaseId(again.caseId);return;}
  const matched=(handed.triageCase?open.find(r=>r.caseId===handed.triageCase&&r.patientId.toLowerCase()===handed.patient):undefined)
   ??open.find(r=>r.patientId.toLowerCase()===handed.patient);
  if(matched){setCaseId(matched.caseId);keepCase(matched.caseId);}
  // A case that is no longer open for assessment was handed over to be sent: the form below takes it once its list holds the case.
  else if(handed.triageCase)setSendCase({caseId:handed.triageCase,token:Date.now()});
 })();},[loadQueue]);

 useAutoRefresh(loadQueue,!busy);
 const row=rows?.find(r=>r.caseId===caseId)??null;
 const patientId=row?.patientId;
 useEffect(()=>{if(canSend&&patientId)void loadArrivals();},[canSend,patientId,loadArrivals]);
 /** Reads what is saved on a case. What was read before stays on screen while it is read again; another patient's record is never shown. */
 const loadRecorded=useCallback(async(ofPatient:string,ofCase:string)=>{
  const turn=recordedOrder.start();
  setRecorded(now=>now&&now.caseId===ofCase&&now.state==="ready"?{...now,busy:true}:{caseId:ofCase,state:"loading"});
  const read=await readRecordedAssessment(ofPatient,ofCase);
  if(!recordedOrder.newest(turn))return;
  if(read.state==="ready"){recordedAt.current=ofCase+":"+read.record.revision;setRecorded({caseId:ofCase,state:"ready",record:read.record,busy:false});}
  else{recordedAt.current="";setRecorded({caseId:ofCase,state:"unreadable"});}
 },[recordedOrder]);
 const assessing=row?.stage==="ASSESSING",rowCase=row?.caseId,rowRevision=row?.revision;
 // Read when a patient being assessed is chosen, and again whenever the record changes (a colleague's entry included).
 useEffect(()=>{
  if(!assessing||!patientId||!rowCase||rowRevision===undefined||holdRecorded.current)return;
  if(recordedAt.current===rowCase+":"+rowRevision)return;
  void loadRecorded(patientId,rowCase);
 },[assessing,patientId,rowCase,rowRevision,loadRecorded]);
 const pointName=(id:string|null)=>{const p=points.find(x=>x.pointId===id);return p?(locale==="fr"?p.nameFr:p.nameEn):t.thePoint;};
 /** Sign and send is offered when the session may send and a point is open. Otherwise the nurse signs only, as before. */
 const sendMode=canSend&&points.length>0;
 /** The points are still being read: signing waits, so that "sign only" is not offered to a nurse who is about to be able to send. */
 const pointsPending=canSend&&pointsState==="idle";
 const pointId=!sendMode||!row?"":chosen&&chosen.caseId===row.caseId&&points.some(p=>p.pointId===chosen.pointId)?chosen.pointId:defaultPoint(points,arrivalPoint(arrivals,row.patientId));
 const allergy=usePatientAllergyStatus(row?.patientId,locale);
 const set=(k:keyof Form)=>(e:{target:{value:string}})=>setForm(f=>({...f,[k]:e.target.value}));
 /** Shows a message beside the action it answers. Focus moves to it only where it marks itself (see noticeLine). */
 const say=(kind:"ok"|"error",at:NoticeAt,...parts:NoticePart[])=>{setNotice({kind,at,parts});requestAnimationFrame(()=>{const line=noticeRef.current;if(line?.hasAttribute("data-m03-focus"))line.focus();});};

 // TRI-14: NEWS2 is not made for pregnancy. The answer is the one of this form, else the one in the triage note already recorded for this visit.
 const [pregnancy,setPregnancy]=useState<{caseId:string;value:PregnancyAnswer}|null>(null);
 const who=usePatientIdentities((rows??[]).map(r=>r.patientId));
 const pregnantAsked=!!row&&pregnancyAsked(who[row.patientId]),savedNote=recorded&&row&&recorded.caseId===row.caseId&&recorded.state==="ready"?recorded.record.narrative??"":"";
 const pregnantAnswer:PregnancyAnswer=row&&pregnancy?.caseId===row.caseId?pregnancy.value:pregnancyInNote(savedNote);
 const newsPatient={age:row?who[row.patientId]?.age??null:null,pregnant:pregnantAnswer==="yes"};
 const newsPreview=useMemo(()=>{
  const respiratoryRate=parseNum(form.respRate);
  const spo2=parseNum(form.spo2);
  const systolicBp=parseNum(form.systolic);
  const heartRate=parseNum(form.heartRate);
  const temperatureC=parseNum(form.temperature);
  const onSupplementalOxygen=form.oxygen==="SUPPLEMENTAL_OXYGEN";
  const avpu=form.avpu?(form.avpu as AvpuLevel):undefined;
  const hasAny=respiratoryRate!==null||spo2!==null||systolicBp!==null||heartRate!==null||temperatureC!==null||onSupplementalOxygen||Boolean(avpu);
  if(!hasAny)return null;
  return calculateNews2({respiratoryRate,spo2,onSupplementalOxygen,systolicBp,heartRate,temperatureC,avpu});
 },[form.respRate,form.spo2,form.oxygen,form.systolic,form.heartRate,form.temperature,form.avpu]);

 const dirty=Object.values(form).some(v=>v!=="");
 const post=(target:Target)=>(text:string)=>fetch("/api/clinical/triage/commands/"+encodeURIComponent(target.patientId)+"/"+encodeURIComponent(target.caseId),{method:"POST",
  headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},cache:"no-store",credentials:"same-origin",redirect:"error",body:text,signal:AbortSignal.timeout(REPLY_WAIT_MS)});
 /**
  * Sends steps in order, each fenced on the revision the previous one returned, then reads the queue again. A step whose reply was lost
  * is kept exactly as sent (same command id, same revision) and repeated unchanged by the next press; nothing rebuilds a sent request.
  */
 async function run(target:Target,steps:Step[]){
  const result=await sendTriageSteps<(keyof Form)[]>({ledger,caseId:target.caseId,revision:target.revision,screen:SCREEN,steps,post:post(target),
   // Clear what is already on the record, so saving again after a later failure does not duplicate it.
   onStepDone:s=>{const done=s.tag;if(done?.length)setForm(f=>({...f,...Object.fromEntries(done.map(k=>[k,""]))}));}});
  return {result,fresh:await loadQueue()};
 }
 /** Says why a step was not recorded. A record changed by someone else has been read again and what changed is named; it is never resent silently. */
 function explain(result:Exclude<StepsResult<(keyof Form)[]>,{kind:"done"}>,target:Target,fresh:Row[]|null,at:NoticeAt,withPoint=false){
  const before:NoticePart[]=result.sent?[{key:"partial"}]:[];
  if(result.kind==="unreachable"){say("error",at,...before,{key:"lost"});return;}
  if(result.kind==="stale"){
   if(!fresh){say("error",at,...before,{key:"e412"});return;}
   const after=fresh.find(r=>r.caseId===target.caseId)??null,change=staleChange(target,after);
   say("error",at,...before,change==="gone"||!after?{key:"staleGone"}:change==="stage"?{key:"staleStage",stage:after.stage}:{key:"staleEdited"});return;
  }
  const key=signRefusal(result.status,withPoint);
  // A closed point leaves the list once it is read again; the nurse chooses another.
  if(key==="pointClosed"){setChosen(null);void loadPoints();}
  say("error",at,...before,{key});
 }
 async function begin(){if(busy||!row)return;setBusy("begin");setNotice(null);try{const {result,fresh}=await run(row,[{action:"ASSESSMENT_BEGIN"}]);if(result.kind!=="done")explain(result,row,fresh,"begin");}finally{setBusy("");}}
 async function save(e:React.FormEvent){
  e.preventDefault();if(busy||!row)return;setNotice(null);
  const built=buildObservations({...form,glucose:glucoseToMmol(form.glucose,options.glucoseUnit)},serviceNow(),()=>uuidV4(),row?.arrivedAt) as {errors:Record<string,string>;observations:Record<string,string>[]};
  const complaint=form.complaint.trim(),flags=form.redFlags.trim();
  const typed=flags?complaint+"\n"+t.redFlagsPrefix+flags:complaint;
  // The pregnancy answer stands in the triage note, where the doctor's screens read it; without a new complaint the recorded note is kept.
  const noted=pregnantAsked?noteWithPregnancy(typed||savedNote,pregnantAnswer,locale):typed||savedNote,narrative=typed||noted!==savedNote?noted:"";
  const errs={...built.errors};
  if(errs.form==="empty"&&narrative)delete errs.form;
  if(narrative.length>2000)errs.complaint="complaint";
  if(flags&&(!complaint||narrative.length>2000))errs.complaint="complaint";
  setErrors(errs);
  if(Object.keys(errs).length){
   say("error","save",{key:errs.form?"errEmpty":"e422"});
   // The first field in error takes focus; its own message is read with it.
   requestAnimationFrame(()=>document.querySelector<HTMLElement>('[data-m03-assessment] form [aria-invalid="true"]')?.focus());
   return;
  }
  setBusy("save");holdRecorded.current=true;
  try{
   const stable=built.observations.map(o=>{const key=[row?.caseId,o.code,o.value,form.takenAt].join("|");const kept=measured.current.get(key)??o;measured.current.set(key,kept);return kept;});
   const fieldsOf=(code:string):(keyof Form)[]=>code==="AVPU"?["avpu"]:code.startsWith("SPO2")?["spo2"]:VITAL_FIELDS.filter(f=>f.code===code).map(f=>f.key as keyof Form);
   const steps:Step[]=[...(narrative?[{action:"ASSESSMENT_NARRATIVE",extra:{text:narrative},tag:["complaint","redFlags"] as (keyof Form)[]}]:[]),...observationSteps(stable).map(st=>({...st,tag:stable.flatMap(o=>fieldsOf(o.code))}))];
   const {result,fresh}=await run(row,steps);
   if(result.kind==="done"){
    measured.current.clear();setForm(blank());setErrors({});
    // What was saved is read back before "Saved" is said, so the nurse sees it above the sign button and nothing moves under her afterwards.
    await loadRecorded(row.patientId,row.caseId);
    say("ok","sign",{key:"saved"});
   }else{
    explain(result,row,fresh,"save");
    if(result.sent)void loadRecorded(row.patientId,row.caseId);
   }
  }finally{holdRecorded.current=false;setBusy("");}
 }
 /** Records that a measurement was not taken, with the reason (owner request 2026-12-12, borrowed workflow: a missing value is never read as normal). */
 async function recordDeclined(){
  if(busy||!row)return;
  const d=decline&&decline.caseId===row.caseId?decline:null;
  const reason=d?(d.why==="other"?d.other.trim():d.why?(t as unknown as Record<string,string>)[d.why]??"":""):"";
  if(!d||!d.code||!reason){setDecline({caseId:row.caseId,code:d?.code??"",why:d?.why??"",other:d?.other??"",missing:true,state:""});return;}
  setBusy("decline");
  try{
   const {result}=await run(row,[{action:"MEASUREMENT_DECLINED",extra:{text:d.code,rationale:reason.slice(0,500)}}]);
   if(result.kind==="done"){setDecline({caseId:row.caseId,code:"",why:"",other:"",missing:false,state:"done"});await loadRecorded(row.patientId,row.caseId);}
   // A lost answer may be recorded: the same step is kept with its id and sent again by the next press.
   else setDecline({...d,missing:false,state:result.kind==="unreachable"?"lost":"failed"});
  }finally{setBusy("");}
 }
 /** Raises an escalation on the case (owner decision 2026-12-12): an urgent or emergency NEWS2 prompts it, and the nurse may escalate for any reason. */
 async function escalate(reason:string){
  const text=reason.trim().slice(0,500);
  if(busy||!row||!text)return;
  setBusy("escalate");setEscalation(null);
  try{
   const {result}=await run(row,[{action:"ESCALATION_RAISED",extra:{rationale:text}}]);
   setEscalation({caseId:row.caseId,state:result.kind==="done"?"done":result.kind==="unreachable"?"lost":"failed"});
  }finally{setBusy("");}
 }
 async function sign(){
  if(busy||!row)return;
  // Signing does not save: entries still in the form would be left out of the signed record.
  if(dirty){say("error","sign",{key:"saveFirst"});return;}
  if(pointsPending)return;
  if(sendMode&&!pointId){setPointMissing(true);requestAnimationFrame(()=>pointRef.current?.focus());return;}
  // The confirmation identifies the patient by name and age; the sentences after signing use the name alone. A name that is still
  // being read, or that the registry does not have, is never put in a sentence: the sentence then says "this patient".
  const known=who[row.patientId],label=known?.name?patientLabel(known,locale):t.patientMid,to=sendMode?pointId:null;
  if(!await ask({title:to?t.signSend:t.sign,message:fill(to?t.signSendConfirm:t.signConfirm,{name:label,point:pointName(to)}),confirmLabel:to?t.signSend:t.sign,tone:"primary"}))return;
  await attest({patientId:row.patientId,caseId:row.caseId,revision:row.revision,stage:row.stage,pointId:to});
 }
 /** Signs, and sends when a point is named. "Try again" after a lost reply calls it with the same target, which repeats the same request. */
 async function attest(target:SignTarget){
  if(busy)return;
  setBusy("sign");setNotice(null);
  try{
   const {result,fresh}=await run(target,[{action:"ASSESSMENT_ATTEST",...(target.pointId?{extra:{reference:target.pointId}}:{})}]);
   // Not known yet whether it was signed: this patient's card stays until an answer arrives. Signing another patient does not remove it.
   if(result.kind==="unreachable"){setLostSigns(l=>l.some(x=>x.caseId===target.caseId)?l:[...l,target]);return;}
   setLostSigns(l=>l.filter(x=>x.caseId!==target.caseId));
   if(result.kind!=="done"){explain(result,target,fresh,"sign",!!target.pointId);return;}
   const handoff=readHandoff(result.receipts[0]);
   // The service names the point of the patient's live ticket, which is not always the one asked for (the patient may already be with a doctor elsewhere).
   const elsewhere=handoff.kind==="queued"&&!!target.pointId&&handoff.pointId!==target.pointId;
   locateOrder.start();
   setOutcome({patientId:target.patientId,caseId:target.caseId,kind:handoff.kind,pointId:handoff.pointId,elsewhere});
   setStanding(null);setCaseId(c=>c===target.caseId?"":c);setPointMissing(false);setSignedCount(n=>n+1);
   // Signed and in no queue: the move form below takes the patient, so that one press sends. The nurse is not moved there.
   setSendCase(handoff.kind==="none"&&canSend?{caseId:target.caseId,token:Date.now(),focus:false}:null);
   requestAnimationFrame(()=>outcomeRef.current?.focus());
   // No handoff in the answer: the assessment is signed, and only the service says where the patient is. Nothing is claimed before it is read.
   // The same read says whether a patient kept at another point is waiting there or already with the doctor.
   if(handoff.kind==="unknown"||elsewhere)void locate(target,handoff.kind==="unknown");
  }finally{setBusy("");}
 }
 /** Reads where a signed patient stands: the service's handoff read, else the doctors' queues. `bring`: a patient found in no queue is put in the move form. */
 async function locate(signed:{patientId:string;caseId:string},bring:boolean){
  const turn=locateOrder.start();
  setStanding("checking");
  const found=await locateSignedCase(signed.patientId,signed.caseId,points);
  if(!locateOrder.newest(turn))return;
  // "In no queue" is said only when it was read; otherwise the nurse is told that it could not be checked.
  setStanding(found??"unread");
  if(bring&&canSend&&found&&(found.kind==="notSent"||found.kind==="notInQueue"))setSendCase({caseId:signed.caseId,token:Date.now(),focus:false});
 }
 function choosePatient(next:string){
  // A signing press still waiting for its answer keeps its request until "Try again" settles it.
  if(caseId&&!lostSigns.some(x=>x.caseId===caseId))ledger.forget(caseId);
  locateOrder.start();
  setCaseId(next);keepCase(next);setForm(blank());setErrors({});setNotice(null);setOutcome(null);setStanding(null);setPointMissing(false);setSendCase(null);
 }

 const options=useTriageOptions();
 const label=(r:Row)=>patientLabel(who[r.patientId],locale)+" · "+(t.stages[r.stage]??t.stageUnknown)+" · "+t.arrived+" "+showTime(r.arrivedAt)+(r.safetyHold?" · "+t.hold:"")+(r.manualEscalation?" · "+t.escalated:"");
 const vital=(key:VitalKey)=>{const f=VITAL_FIELDS.find(x=>x.key===key)!;const id="m03-s03-"+key;const err=errText(t,errors[key]);
  // The glucose meter's own unit (setting glucoseUnit); the record keeps mmol/L, shown beside it.
  const glucose=key==="glucose"&&options.glucoseUnit!=="MMOL_L",per=GLUCOSE_UNITS[options.glucoseUnit].per,unit=glucose?GLUCOSE_UNITS[options.glucoseUnit].word:f.unit,low=glucose?Math.ceil(f.min*per*100)/100:f.min,high=glucose?Math.floor(f.max*per*100)/100:f.max;
  return <div className={styles.field} key={key}>
   <label htmlFor={id}>{(t as unknown as Record<string,string>)[key]}</label>
   <div className={styles.measure}><input id={id} inputMode="decimal" autoComplete="off" value={form[key]} onChange={set(key)} aria-invalid={err?true:undefined} aria-describedby={id+"-hint"+(err?" "+id+"-err":"")}/>
    <span className={styles.unit} aria-hidden="true">{unit}</span></div>
   <span id={id+"-hint"} className={styles.hint}>{fill(t.range,{range:fmt(low,locale)+"–"+fmt(high,locale)+" "+unit})}{glucose&&form.glucose.trim()?" = "+glucoseToMmol(form.glucose,options.glucoseUnit).replace(".",locale==="fr"?",":".")+" mmol/L":""}</span>
   {err&&<span id={id+"-err"} className={styles.error}>{err}</span>}
  </div>;};
 const bmi=bodyMassIndex(form.weight,form.height);
 const calm=(Icon:typeof Info,text:string,role:"status"|"alert"="status")=><p className={styles.calm} role={role}><Icon aria-hidden="true"/>{text}</p>;
 const handoffClick=(patientId:string)=>(e:MouseEvent<HTMLAnchorElement>)=>{if(isEncounterNavigation(e))setPatientHandoff(patientId);};
 const caseQs=(r:Row)=>new URLSearchParams({patient:r.patientId,case:r.caseId}).toString();
 const retry=<button type="button" className={styles.secondary} onClick={()=>void loadQueue()}><RefreshCw aria-hidden="true"/>{t.retry}</button>;
 const doctors=points.find(p=>p.pointId===pointId)?.staff?.filter(x=>x.role==="DOCTOR").map(x=>x.displayName)??[];
 const standingNow=standing&&standing!=="checking"&&standing!=="unread"?standing:null;
 const inNoQueue=!!standingNow&&(standingNow.kind==="notSent"||standingNow.kind==="notInQueue");
 /** The patient still has to be sent: the answer said nobody was queued, or the place was read and the patient is in no queue. */
 const notSent=canSend&&!!outcome&&(outcome.kind==="none"||(outcome.kind==="unknown"&&inNoQueue));
 /** Green only once the patient is in a doctor's queue; signed-but-not-queued, held and unchecked are shown as a warning. */
 const tone=outcome?outcomeTone(outcome.kind,standingNow?.kind):"warning";
 /** The patient's name for a sentence, or null while it is being read or when the registry has none: the sentence then says "this patient". */
 const nameOf=(id:string)=>who[id]?.name??null;
 const whereText=(s:SignedStanding)=>s.kind==="waiting"?t.whereSent:s.kind==="withDoctor"?t.whereDoctor:s.kind==="heldPayment"?t.whereHeldPayment:s.kind==="heldVitals"?t.whereHeldVitals:s.kind==="heldTriage"?t.whereHeldTriage:s.kind==="consulted"?t.whereConsulted:s.kind==="notSent"?t.whereNot:t.whereNotSure;
 const standingPoint=standingNow&&"pointId" in standingNow?((locale==="fr"?standingNow.nameFr:standingNow.nameEn)||pointName(standingNow.pointId)):t.thePoint;
 const signCardShown=!!row&&row.stage==="ASSESSING"&&!lostSigns.some(x=>x.caseId===row.caseId);
 /** Where the message is shown: beside its action while that part of the screen is there, otherwise above the cards. */
 const noticeSlot=!notice?null:notice.at==="begin"&&row?.stage==="CALLED"?"begin":notice.at==="save"&&row?.stage==="ASSESSING"?"save":notice.at==="sign"&&signCardShown?"sign":"page";
 /**
  * The message in its slot. A refusal beside the pressed button is an alert and leaves focus on the button. "Saved", and a message
  * shown above the cards because its part of the screen has gone, take focus instead: the focus reads them, so they are not also alerts.
  */
 const noticeLine=(slot:"page"|NoticeAt)=>{
  if(!notice||noticeSlot!==slot)return null;
  const takesFocus=slot==="page"||notice.kind==="ok";
  return <p ref={noticeRef} tabIndex={-1} data-m03-notice={slot} data-m03-focus={takesFocus?"":undefined} role={notice.kind==="ok"?"status":takesFocus?undefined:"alert"} className={notice.kind==="error"?styles.alert:styles.ok}>
   {notice.kind==="error"?<CircleAlert aria-hidden="true"/>:<CircleCheck aria-hidden="true"/>}
   {notice.parts.map(part=>part.key==="staleStage"?fill(t.staleStage,{stage:t.stages[part.stage]??t.stageUnknown}):t[part.key]).join(" ")}</p>;
 };
 /** The chosen patient has left the queue without any action from this screen (a colleague signed or moved the record). */
 const gone=!!caseId&&rows!==null&&!row&&!notice&&outcome?.caseId!==caseId&&!lostSigns.some(x=>x.caseId===caseId);
 // The form the nurse was in has gone: the sentence that says why takes focus, unless she is working elsewhere on the page.
 useEffect(()=>{if(gone&&(!document.activeElement||document.activeElement===document.body))goneRef.current?.focus();},[gone]);

 return <section className={styles.root} lang={locale} aria-label={t.title} data-m03-assessment="M03-S03">
  <OutsideShell><label className={styles.lang}>{t.language}<select value={locale} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell>

  <DrawnHead icon={Users} title={t.title} sub={t.lead}/>

  <div className={styles.card} id="m03-s03-queue">
   <h2><Users aria-hidden="true"/>{t.queue}</h2>
   {stale&&<StateMessage kind="unavailable" message={t.stale} action={retry}/>}
   {rows!==null&&!queueState&&<ConsentCheckNotice count={unchecked} lang={locale==="fr"?"fr":"en"} onRetry={()=>void loadQueue()}/>}
   {rows===null?<StateMessage kind="loading" message={t.loading}/>:
    queueState?<StateMessage kind={queueState} message={queueState==="login"?t.signin:queueState==="denied"?t.denied:t.failed} action={queueState==="error"?retry:undefined}/>:
    rows.length===0?!unchecked&&<StateMessage kind="empty" message={t.empty}/>:
    <div className={styles.field}><label htmlFor="m03-s03-case">{t.pick}</label>
     <select id="m03-s03-case" value={caseId} onChange={e=>choosePatient(e.target.value)}>
      <option value="">{t.pickNone}</option>{rows.map(r=><option key={r.caseId} value={r.caseId}>{label(r)}</option>)}</select></div>}
  </div>

  {noticeLine("page")}
  {gone&&<p ref={goneRef} tabIndex={-1} className={styles.warn} role="status" data-m03-gone=""><TriangleAlert aria-hidden="true"/>{t.gone}</p>}

  {lostSigns.map(lost=><div key={lost.caseId} className={styles.card} data-m03-lost-sign="">
   <p className={styles.alert} role="alert"><CircleAlert aria-hidden="true"/>{fill(t.lostSign,{patient:nameOf(lost.patientId)??t.patientMid})}</p>
   <div className={styles.actions}><button type="button" className={styles.primary} disabled={!!busy} aria-busy={busy==="sign"||undefined} onClick={()=>void attest(lost)}><RefreshCw aria-hidden="true"/>{busy==="sign"?t.signing:t.retry}</button></div>
  </div>)}

  {outcome&&<section className={styles.card} ref={outcomeRef} tabIndex={-1} data-m03-outcome={outcome.kind} data-tone={tone} aria-labelledby="m03-s03-outcome">
   <h2 id="m03-s03-outcome">{tone==="ok"?<CircleCheck aria-hidden="true"/>:<PenLine aria-hidden="true"/>}{t.outHeading}</h2>
   <p className={tone==="ok"?styles.ok:styles.warn} role="status">{tone==="ok"?<CircleCheck aria-hidden="true"/>:<TriangleAlert aria-hidden="true"/>}{fill(outcome.elsewhere?t.outElsewhere:outcomeText(t,outcome.kind),{patient:nameOf(outcome.patientId)??t.patientStart,point:pointName(outcome.pointId)})}</p>
   {outcome.kind==="heldPayment"&&calm(CreditCard,t.outCashier)}
   {standing==="checking"&&calm(Info,t.whereChecking)}
   {standing==="unread"&&calm(TriangleAlert,t.whereUnread)}
   {standingNow&&!(outcome.elsewhere&&inNoQueue)&&calm(standingNow.kind==="heldPayment"?CreditCard:Info,fill(whereText(standingNow),{patient:nameOf(outcome.patientId)??t.patientStart,point:standingPoint}))}
   {/* One filled button: back to the queue once nothing is left to do here. While the patient still has to be sent, the filled button is the send button of the form below, which holds this patient. */}
   <div className={styles.actions}>
    {standing==="unread"&&<button type="button" className={styles.secondary} onClick={()=>void locate(outcome,outcome.kind==="unknown"&&!outcome.elsewhere)}><RefreshCw aria-hidden="true"/>{t.checkAgain}</button>}
    {notSent&&<button type="button" className={styles.secondary} onClick={()=>setSendCase({caseId:outcome.caseId,token:Date.now()})}><Send aria-hidden="true"/>{t.sendToDoctor}</button>}
    <Link className={notSent?styles.secondary:styles.primary} href={screenPath("M03-S01")}><Users aria-hidden="true"/>{t.backToQueue}</Link>
   </div>
  </section>}

  {row&&<>
   <PatientBanner
    name={patientLabel(who[row.patientId],locale)}
    demographics={`${t.arrived} ${showTime(row.arrivedAt)}`}
    allergy={allergy}
    lang={locale}
   />
   <nav className={styles.handoffBar} aria-label={t.handoffLabel}>
    <Link className={styles.handoffLink} href={`${screenPath("M03-S05")}?${caseQs(row)}`} onClick={handoffClick(row.patientId)}><MessagesSquare aria-hidden="true"/>{t.toHandover}</Link>
    <IfOpen screen="M05-S01"><Link className={styles.handoffLink} href={`${screenPath("M05-S01")}?${new URLSearchParams({patientId:row.patientId}).toString()}`} onClick={handoffClick(row.patientId)}><FileText aria-hidden="true"/>{t.toChart}</Link></IfOpen>
    <IfOpen screen="M04-S04"><Link className={styles.handoffLink} href={`${screenPath("M04-S04")}?${new URLSearchParams({patientId:row.patientId}).toString()}`} onClick={handoffClick(row.patientId)}><BedDouble aria-hidden="true"/>{t.toBeds}</Link></IfOpen>
   </nav>
   <div className={styles.badges}><Badge tone="info">{t.stages[row.stage]??t.stageUnknown}</Badge>{row.safetyHold&&<Badge tone="urgent">{t.hold}</Badge>}{row.paused&&<Badge tone="warning">{t.paused}</Badge>}{row.manualEscalation&&<Badge tone="urgent">{t.escalated}</Badge>}</div>
   {row.stage==="CALLED"&&<div className={styles.card}><p className={styles.calm}><Info aria-hidden="true"/>{t.stageCalled}</p>
    {noticeLine("begin")}
    <div className={styles.actions}><button type="button" className={styles.primary} disabled={!!busy} onClick={()=>void begin()}><Play aria-hidden="true"/>{busy==="begin"?t.saving:t.begin}</button></div></div>}
   {(row.stage==="ARRIVED"||row.stage==="WAITING")&&<div className={styles.card}>{calm(Info,t.stageOther)}
    <div className={styles.actions}><Link className={styles.primary} href={`${screenPath("M03-S03")}?${caseQs(row)}`} onClick={handoffClick(row.patientId)} data-m03-next-step={triageStepOf(row)?.step}><Users aria-hidden="true"/>{stepWords(triageStepOf(row)?.step??"held",locale)}</Link></div></div>}
   {row.stage==="ASSESSED"&&calm(CircleCheck,t.stageSigned)}
   {row.stage==="ASSESSING"&&<>
    <form className={styles.formStack} onSubmit={e=>void save(e)} noValidate>
     <div className={styles.card}><h2><ClipboardList aria-hidden="true"/>{t.complaintHeading}</h2>
       <PaperSheetLine lang={locale} disabled={!!busy} onAdd={(line,at)=>setForm(f=>({...f,complaint:withPaperLine(f.complaint,line,true),takenAt:row&&Date.parse(at)<Date.parse(row.arrivedAt)?row.arrivedAt:at}))}/>
      <div className={styles.field}><label htmlFor="m03-s03-complaint">{t.complaint}</label>
       <textarea id="m03-s03-complaint" rows={3} maxLength={2000} value={form.complaint} onChange={set("complaint")} aria-invalid={errors.complaint?true:undefined} aria-describedby={"m03-s03-complaint-hint"+(errors.complaint?" m03-s03-complaint-err":"")}/>
       <span id="m03-s03-complaint-hint" className={styles.hint}>{t.complaintHint}</span>{errors.complaint&&<span id="m03-s03-complaint-err" className={styles.error}>{errText(t,errors.complaint)}</span>}</div>
      <div className={styles.field}><label htmlFor="m03-s03-redflags">{t.redFlags}</label>
       <textarea id="m03-s03-redflags" rows={2} maxLength={500} value={form.redFlags} onChange={set("redFlags")} aria-describedby="m03-s03-redflags-hint"/>
       <span id="m03-s03-redflags-hint" className={styles.hint}>{t.redFlagsHint}</span></div></div>
     <div className={styles.card}><h2><Activity aria-hidden="true"/>{t.vitalsHeading}</h2><p className={styles.hint}>{t.vitalsHint}</p>
      {newsPreview&&!newsApplies(newsPatient)&&<p className={styles.hint} role="note">{NEWS_NOT_FOR[locale]}</p>}
      {newsPreview&&newsApplies(newsPatient)&&(
       <aside className={styles.newsBox} data-band={newsPreview.band} aria-live="polite">
        <div className={styles.newsTop}>
         <strong>{fill(t.newsScore,{total:String(newsPreview.total),band:t.newsBands[newsPreview.band]??newsPreview.band})}</strong>
         {newsPreview.hasExtremeSingleParameter&&<Badge tone="urgent">{t.newsExtreme}</Badge>}
        </div>
        <p className={styles.newsCue}>{newsPreview.clinicalResponse[locale]}</p>
        {(newsPreview.total>=5||newsPreview.hasExtremeSingleParameter)&&<p className={styles.newsCue}><Siren aria-hidden="true"/> {t.escSaveFirst}</p>}
        <p className={styles.hint}>{t.newsHeading}</p>
       </aside>
      )}
      <div className={styles.grid}>
       <div className={styles.field}><label htmlFor="m03-s03-time">{t.takenAt}</label>
        <FacilityDateTimeInput id="m03-s03-time" lang={locale} value={form.takenAt} onChange={v=>setForm(prev=>({...prev,takenAt:v}))}/>
        <span id="m03-s03-time-hint" className={styles.hint}>{t.takenAtHint}</span>{errors.takenAt&&<span id="m03-s03-time-err" className={styles.error}>{errText(t,errors.takenAt)}</span>}</div>
       {pregnantAsked&&<div className={styles.field}><label htmlFor="m03-s03-pregnant"><Baby aria-hidden="true"/> {locale==="fr"?"Enceinte ?":"Pregnant?"}</label>
        <select id="m03-s03-pregnant" value={pregnantAnswer} onChange={e=>setPregnancy({caseId:row.caseId,value:e.target.value as PregnancyAnswer})}>
         <option value="">{locale==="fr"?"Choisir":"Choose"}</option><option value="no">{locale==="fr"?"Non":"No"}</option><option value="yes">{locale==="fr"?"Oui":"Yes"}</option><option value="unknown">{locale==="fr"?"Ne sait pas":"Not known"}</option></select></div>}
      </div>
      <fieldset className={styles.group}><legend><HeartPulse aria-hidden="true"/>{t.groupCirculation}</legend><div className={styles.grid}>
       {vital("systolic")}{vital("diastolic")}{vital("heartRate")}{vital("respRate")}{vital("spo2")}
       <div className={styles.field}><label htmlFor="m03-s03-oxygen">{t.oxygen}</label>
        <select id="m03-s03-oxygen" value={form.oxygen} onChange={set("oxygen")} aria-invalid={errors.oxygen?true:undefined} aria-describedby={errors.oxygen?"m03-s03-oxygen-err":undefined}>
         <option value="">{t.oxygenNone}</option><option value="ROOM_AIR">{t.roomAir}</option><option value="SUPPLEMENTAL_OXYGEN">{t.onOxygen}</option></select>
        {errors.oxygen&&<span id="m03-s03-oxygen-err" className={styles.error}>{errText(t,errors.oxygen)}</span>}</div>
       {(form.oxygen==="SUPPLEMENTAL_OXYGEN"||form.oxygenFlow!=="")&&vital("oxygenFlow")}
      </div></fieldset>
      <fieldset className={styles.group}><legend><Activity aria-hidden="true"/>{t.groupNeuro}</legend><div className={styles.grid}>
       {vital("temperature")}
       <div className={styles.field}><label htmlFor="m03-s03-avpu">{t.avpu}</label>
        <select id="m03-s03-avpu" value={form.avpu} onChange={set("avpu")}><option value="">{t.avpuNone}</option>
         {AVPU.map(a=><option key={a} value={a}>{t[("avpu"+a) as "avpuA"]}</option>)}</select></div>
       {vital("gcs")}{vital("pain")}
      </div></fieldset>
      <fieldset className={styles.group}><legend><ClipboardList aria-hidden="true"/>{t.groupBody}</legend><div className={styles.grid}>
       {vital("glucose")}{vital("weight")}{vital("height")}
       <div className={styles.field}><span id="m03-s03-bmi-label">{t.bmi}</span>
        <output className={styles.derived} aria-labelledby="m03-s03-bmi-label">{bmi===null?t.bmiNone:fmt(bmi,locale)+" kg/m²"}</output></div>
      </div></fieldset>
      {(()=>{const d=decline&&decline.caseId===row.caseId?decline:null,setD=(patch:Partial<NonNullable<typeof decline>>)=>setDecline({caseId:row.caseId,code:d?.code??"",why:d?.why??"",other:d?.other??"",missing:false,state:"",...patch});
       const labels=t as unknown as Record<string,string>;
       return <details className={styles.group} data-m03-decline open={!!d&&(!!d.code||!!d.why||d.state!=="")||undefined}>
        <summary><Ban aria-hidden="true"/>{t.declHeading}</summary>
        <div className={styles.grid}>
         <div className={styles.field}><label htmlFor="m03-s03-decl-what">{t.declWhat}</label>
          <select id="m03-s03-decl-what" value={d?.code??""} onChange={e=>setD({code:e.target.value})} aria-invalid={d?.missing&&!d.code?true:undefined} aria-describedby={d?.missing&&!d.code?"m03-s03-decl-err":undefined}>
           <option value="">{t.declChoose}</option>
           {VITAL_FIELDS.filter(f=>f.key!=="oxygenFlow").map(f=><option key={f.code} value={f.code}>{labels[f.key]??f.code}</option>)}
           <option value="AVPU">{t.avpu}</option></select></div>
         <div className={styles.field}><label htmlFor="m03-s03-decl-why">{t.declWhy}</label>
          <select id="m03-s03-decl-why" value={d?.why??""} onChange={e=>setD({why:e.target.value})} aria-invalid={d?.missing&&!d.why?true:undefined} aria-describedby={d?.missing&&!d.why?"m03-s03-decl-err":undefined}>
           <option value="">{t.declChoose}</option>
           {(["declRefused","declEquipment","declUnable","declNotIndicated"] as const).map(k=><option key={k} value={k}>{t[k]}</option>)}
           <option value="other">{t.declOtherReason}</option></select></div>
         {d?.why==="other"&&<div className={styles.field}><label htmlFor="m03-s03-decl-other">{t.declOtherText}</label>
          <input id="m03-s03-decl-other" type="text" maxLength={500} value={d.other} onChange={e=>setD({why:"other",other:e.target.value})} aria-invalid={d.missing&&!d.other.trim()?true:undefined} aria-describedby={d.missing&&!d.other.trim()?"m03-s03-decl-err":undefined}/></div>}
        </div>
        <div className={styles.actions}><button type="button" className={styles.secondary} disabled={!!busy} aria-busy={busy==="decline"||undefined} onClick={()=>void recordDeclined()}><Ban aria-hidden="true"/>{t.declRecord}</button></div>
        {d?.missing&&<p id="m03-s03-decl-err" className={styles.error} role="alert">{t.declMissing}</p>}
        {d?.state==="done"&&<p className={styles.hint} role="status">{t.declDone}</p>}
        {d?.state==="failed"&&<p className={styles.error} role="alert">{t.declFailed}</p>}
        {d?.state==="lost"&&<p className={styles.error} role="alert">{t.lost}</p>}
       </details>;})()}
      <div className={styles.actions}><button type="submit" className={dirty?styles.primary:styles.secondary} disabled={!!busy} aria-busy={busy==="save"||undefined}><Save aria-hidden="true"/>{busy==="save"?t.saving:t.save}</button></div>
      {noticeLine("save")}
     </div>
    </form>
    <RecordedForVisit key={row.caseId} age={newsPatient.age} pregnant={newsPatient.pregnant} t={t} locale={locale} recorded={recorded&&recorded.caseId===row.caseId?recorded:null} onRetry={()=>void loadRecorded(row.patientId,row.caseId)}
     escalation={{escalated:row.manualEscalation===true||(escalation?.caseId===row.caseId&&escalation.state==="done"),failed:escalation?.caseId===row.caseId&&escalation.state==="failed",lost:escalation?.caseId===row.caseId&&escalation.state==="lost",busy:busy==="escalate",disabled:!!busy,onEscalate:reason=>void escalate(reason)}}/>
    {signCardShown&&<div className={styles.card} id="m03-s03-sign"><h2><PenLine aria-hidden="true"/>{sendMode||pointsPending?t.signSendHeading:t.signHeading}</h2><p className={styles.hint}>{t.signHint}</p>
     {/* The page has its own "Escalate now" above; here only the reminder, about the readings that are signed. */}
     <EscalationReminder key={row.caseId} months={ageInMonths(who[row.patientId])} lang={locale} className={styles.hint} escalated={row.manualEscalation===true||(escalation?.caseId===row.caseId&&escalation.state==="done")}
      readings={recorded&&recorded.caseId===row.caseId&&recorded.state==="ready"?recordedVitals(recorded.record.observations).flatMap(x=>x.latest?[{code:x.latest.code,unit:x.latest.unit??"",value:x.latest.value,label:readingName(t,x.sign)}]:[]):[]}/>
     {pointsPending&&<div id="m03-s03-sign-wait"><StateMessage kind="loading" message={t.pointsLoading}/></div>}
     {sendMode&&<div className={styles.field}><label htmlFor="m03-s03-send-point">{t.point}</label>
      <select id="m03-s03-send-point" ref={pointRef} required value={pointId} aria-invalid={pointMissing&&!pointId?true:undefined} aria-describedby={"m03-s03-send-point-hint"+(pointMissing&&!pointId?" m03-s03-send-point-err":"")}
       onChange={e=>{setChosen({caseId:row.caseId,pointId:e.target.value});setPointMissing(false);}}>
       <option value="">{t.pointNone}</option>{points.map(p=><option key={p.pointId} value={p.pointId}>{roomLabel(p,locale)}</option>)}</select>
      <span id="m03-s03-send-point-hint" className={styles.hint}>{t.sendHint}</span>
      {roomWarning(points,pointId,locale)&&<p className={styles.note} role="status" data-room-without-doctor=""><TriangleAlert aria-hidden="true"/>{roomWarning(points,pointId,locale)}</p>}
      {doctors.length>0&&<span className={styles.hint}>{fill(t.doctors,{names:doctors.join(", ")})}</span>}
      {pointMissing&&!pointId&&<span id="m03-s03-send-point-err" role="alert" className={styles.error}>{t.needPoint}</span>}</div>}
     {canSend&&pointsState==="ready"&&points.length===0&&<p className={styles.note} role="note"><Info aria-hidden="true"/>{t.noPoint}</p>}
     {canSend&&pointsState==="failed"&&<StateMessage kind="unavailable" message={t.pointsFailed} action={<button type="button" className={styles.secondary} onClick={()=>void loadPoints()}><RefreshCw aria-hidden="true"/>{t.retry}</button>}/>}
     <p className={styles.note} role="note"><Stethoscope aria-hidden="true"/>{t.checker}</p>
     {/* The reason a disabled sign button gives is written beside it and read with it. */}
     {row.safetyHold&&<p id="m03-s03-sign-hold" className={styles.warn} role="note"><TriangleAlert aria-hidden="true"/>{t.holdSign}</p>}
     {noticeLine("sign")}
     {/* One filled button at a time: saving comes first while the form holds entries, then signing. */}
     <div className={styles.actions}><button type="button" className={dirty?styles.secondary:styles.primary} disabled={!!busy||row.safetyHold||pointsPending} aria-describedby={row.safetyHold?"m03-s03-sign-hold":pointsPending?"m03-s03-sign-wait":undefined} aria-busy={busy==="sign"||undefined} onClick={()=>void sign()}>{sendMode||pointsPending?<Send aria-hidden="true"/>:<PenLine aria-hidden="true"/>}{busy==="sign"?t.signing:sendMode||pointsPending?t.signSend:t.sign}</button></div></div>}
   </>}
   {row.stage!=="ASSESSING"&&<p className={styles.note} role="note"><Stethoscope aria-hidden="true"/>{t.checker}</p>}
  </>}
  <SecondClinicianStep lang={locale} refreshKey={signedCount} onChanged={()=>setSignedCount(n=>n+1)}/>
  <ConsultationAssignStep lang={locale} refreshKey={signedCount} preselect={sendCase}/>
  {/* Governed acuity policy (maker/checker). Hidden for roles that cannot read the policy history. */}
  <AcuityPolicyGovernance lang={locale}/>
  {dialog}
 </section>;
}

/**
 * "Recorded for this visit": what is saved on the case, read back from the service and shown above the sign button, so that the nurse
 * signs a record she can see. The latest value of each vital sign with its unit and the hospital time it was taken, earlier and corrected
 * values behind a disclosure, and the same NEWS2 guide the form shows, flagged in words. Read only.
 */
/**
 * A short two-tone alert, once, when the urgent escalation prompt appears (owner request 2026-12-12, borrowed workflow: red and orange alerts
 * are heard, not only seen). Made in the browser, no sound file. The section is keyed on the case, so it sounds once per patient. A browser
 * that refuses sound stays silent; the alert line is still shown and read out.
 */
function AlertTone(){
 useEffect(()=>{
  try{
   const Ctx=window.AudioContext??(window as unknown as {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
   if(!Ctx)return;
   const ctx=new Ctx(),start=ctx.currentTime;
   for(const [i,hz] of [880,660].entries()){
    const osc=ctx.createOscillator(),gain=ctx.createGain();
    osc.type="sine";osc.frequency.value=hz;
    gain.gain.setValueAtTime(0.0001,start+i*0.22);gain.gain.exponentialRampToValueAtTime(0.2,start+i*0.22+0.02);gain.gain.exponentialRampToValueAtTime(0.0001,start+i*0.22+0.2);
    osc.connect(gain).connect(ctx.destination);osc.start(start+i*0.22);osc.stop(start+i*0.22+0.21);
   }
   const done=window.setTimeout(()=>void ctx.close().catch(()=>{}),800);
   return ()=>window.clearTimeout(done);
  }catch{/* no sound available: the visible alert stands alone */}
 },[]);
 return null;
}
/** The words of one recorded sign, as the form names it. */
function readingName(t:T,sign:string){const labels=t as unknown as Record<string,string>,field=sign==="SPO2"?"spo2":sign==="AVPU"?"avpu":VITAL_FIELDS.find(f=>f.code===sign||f.code.endsWith("_"+sign))?.key;return (field&&labels[field])||t.recOther;}
type Escalation={escalated:boolean;failed:boolean;/** No answer came: it may be recorded. */lost:boolean;busy:boolean;disabled:boolean;onEscalate:(reason:string)=>void};
function RecordedForVisit({t,locale,recorded,onRetry,escalation,age,pregnant}:{age:number|null;pregnant:boolean;t:T;locale:Locale;recorded:Recorded|null;onRetry:()=>void;escalation:Escalation}){
 const [other,setOther]=useState(false),[reason,setReason]=useState(""),[reasonMissing,setReasonMissing]=useState(false);
 const labels=t as unknown as Record<string,string>;
 const labelOf=(sign:string)=>readingName(t,sign);
 const shown=(sign:string,o:RecordedObservation)=>sign==="AVPU"?(labels["avpu"+o.value]??o.value)
  :(locale==="fr"?o.value.replace(".",","):o.value)+(o.unit?" "+o.unit:"")+(sign==="SPO2"?" · "+(o.code==="SPO2_ON_OXYGEN"?t.onOxygen:t.roomAir):"");
 const body=()=>{
  if(!recorded||recorded.state==="loading")return <StateMessage kind="loading" message={t.recLoading}/>;
  if(recorded.state!=="ready")return <StateMessage kind="unavailable" message={t.recFailed} onRetry={onRetry} retryLabel={t.retry}/>;
  const record=recorded.record,signs=recordedVitals(record.observations).filter(s=>s.latest),complaint=record.narrative?.trim()??"",arrival=record.arrivalReason?.trim()??"";
  if(!complaint&&!arrival&&signs.length===0&&record.declinedMeasurements.length===0)return <StateMessage kind="empty" message={t.recEmpty}/>;
  const latest=(sign:string)=>signs.find(s=>s.sign===sign)?.latest??null;
  const number=(sign:string)=>{const o=latest(sign);return o?parseNum(o.value):null;};
  const awareness=latest("AVPU")?.value;
  const scored={respiratoryRate:number("RESPIRATORY_RATE"),spo2:number("SPO2"),onSupplementalOxygen:latest("SPO2")?.code==="SPO2_ON_OXYGEN",systolicBp:number("BP_SYSTOLIC"),heartRate:number("HEART_RATE"),temperatureC:number("BODY_TEMPERATURE"),
   avpu:awareness&&(AVPU as readonly string[]).includes(awareness)?awareness as AvpuLevel:undefined};
  const applies=newsApplies({age,pregnant}),news=applies&&Object.values(scored).some(v=>v!==null&&v!==undefined&&v!==false)?calculateNews2(scored):null;
  const urgent=!!news&&(news.total>=5||news.hasExtremeSingleParameter);
  const earlier=signs.flatMap(s=>s.earlier.map(o=>({sign:s.sign,o})));
  return <>
   <div><p className={styles.recordedTerm}>{t.complaintHeading}</p><p className={styles.recordedText}>{complaint||t.recNoComplaint}</p></div>
   {arrival&&<div><p className={styles.recordedTerm}>{t.recArrival}</p><p className={styles.recordedText}>{arrival}</p></div>}
   <div><p className={styles.recordedTerm}>{t.vitalsHeading}</p>
    {signs.length===0?<p className={styles.recordedText}>{t.recNoVitals}</p>:<ul className={styles.recordedList}>{signs.map(s=>{const o=s.latest!,points=applies?newsPoints(s.sign,o.value):0;
     return <li key={s.sign} data-m03-recorded-sign={s.sign}>
      <span className={styles.recordedTerm}>{labelOf(s.sign)}</span>
      <span className={styles.recordedValue}>{shown(s.sign,o)}</span>
      <span className={styles.hint}><span className="visually-hidden">{t.takenAt} </span><time dateTime={o.takenAt}>{showTime(o.takenAt)}</time></span>
      {points>=3?<Badge tone="urgent" icon={TriangleAlert}>{t.newsExtreme}</Badge>:points>0?<Badge tone="warning" icon={TriangleAlert}>{t.recAbnormal}</Badge>:null}
     </li>;})}</ul>}
   </div>
   {!applies&&signs.length>0&&<p className={styles.hint} role="note">{NEWS_NOT_FOR[locale]}</p>}
   {news&&<aside className={styles.newsBox} data-band={news.band}>
    <div className={styles.newsTop}><strong>{fill(t.newsScore,{total:String(news.total),band:t.newsBands[news.band]??news.band})}</strong>{news.hasExtremeSingleParameter&&<Badge tone="urgent">{t.newsExtreme}</Badge>}</div>
    <p className={styles.newsCue}>{news.clinicalResponse[locale]}</p>
    <p className={styles.hint}>{t.recNews} {t.newsHeading}</p>
   </aside>}
   {/* Owner decision 2026-12-12: an urgent or emergency score asks the nurse to escalate at once; any other worry can be escalated with a reason. */}
   <div className={styles.escalate} data-escalate-prompt={urgent?"urgent":"offer"}>
    {escalation.escalated?<p className={styles.ok} role="status"><Siren aria-hidden="true"/>{t.escDone}</p>:<>
     {urgent&&news&&<><AlertTone/><p className={styles.escalateCue} role="alert"><Siren aria-hidden="true"/><strong>{t.escTitle}</strong></p></>}
     {urgent&&news&&!other?<div className={styles.actions}>
       <button type="button" className={styles.primary} disabled={escalation.disabled} aria-busy={escalation.busy||undefined}
        onClick={()=>escalation.onEscalate(fill(t.escReasonAuto,{total:String(news.total),response:news.clinicalResponse[locale]}))}><Siren aria-hidden="true"/>{t.escButton}</button>
       <button type="button" className={styles.secondary} disabled={escalation.disabled} onClick={()=>setOther(true)}><PenLine aria-hidden="true"/>{t.escOther}</button></div>
     :!other?<div className={styles.actions}><button type="button" className={styles.secondary} disabled={escalation.disabled} onClick={()=>setOther(true)}><Siren aria-hidden="true"/>{t.escOther}</button></div>
     :<form className={styles.field} onSubmit={e=>{e.preventDefault();if(!reason.trim()){setReasonMissing(true);return;}escalation.onEscalate(reason);}} noValidate>
       <label htmlFor="m03-s03-esc-reason">{t.escReasonLabel}</label>
       <textarea id="m03-s03-esc-reason" rows={2} maxLength={500} value={reason} onChange={e=>{setReason(e.target.value);setReasonMissing(false);}}
        aria-invalid={reasonMissing||undefined} aria-describedby={"m03-s03-esc-hint"+(reasonMissing?" m03-s03-esc-err":"")}/>
       <span id="m03-s03-esc-hint" className={styles.hint}>{t.escReasonHint}</span>
       {reasonMissing&&<span id="m03-s03-esc-err" className={styles.alert}>{t.escNeedReason}</span>}
       <div className={styles.actions}><button type="submit" className={styles.primary} disabled={escalation.disabled} aria-busy={escalation.busy||undefined}><Siren aria-hidden="true"/>{t.escButton}</button></div>
      </form>}
     {escalation.failed&&<p className={styles.alert} role="alert"><CircleAlert aria-hidden="true"/>{t.escFailed}</p>}
     {escalation.lost&&<p className={styles.alert} role="alert"><CircleAlert aria-hidden="true"/>{t.escLost}</p>}
    </>}
   </div>
   {record.declinedMeasurements.length>0&&<div><p className={styles.recordedTerm}>{t.recDeclined}</p>
    <ul className={styles.recordedPlain}>{record.declinedMeasurements.map((d,i)=><li key={i}>{labelOf(d.code)} · {d.reason}</li>)}</ul></div>}
   {earlier.length>0&&<details className={styles.recordedEarlier}><summary>{fill(t.recEarlier,{n:String(earlier.length)})}</summary>
    <ul>{earlier.map(({sign,o})=><li key={o.id}>{labelOf(sign)} · {shown(sign,o)} · <time dateTime={o.takenAt}>{showTime(o.takenAt)}</time>{o.corrected?" · "+t.recCorrected:""}</li>)}</ul></details>}
  </>;
 };
 const busy=!recorded||recorded.state==="loading"||(recorded.state==="ready"&&recorded.busy);
 return <section className={styles.card} aria-labelledby="m03-s03-recorded" data-m03-recorded={recorded?.state??"loading"}>
  <h2 id="m03-s03-recorded"><ClipboardCheck aria-hidden="true"/>{t.recHeading}</h2><p className={styles.hint}>{t.recHint}</p>
  <div className={styles.recorded} aria-busy={busy||undefined}>{body()}</div>
 </section>;
}
export default TriageAssessmentWorkspace;
