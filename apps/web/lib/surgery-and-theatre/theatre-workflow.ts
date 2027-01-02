import {uuidV4} from "../uuid.ts";
/**
 * M14 surgery / theatre / anaesthesia / recovery: bilingual strings, API-error mapping and pure helpers (no I/O).
 * Built at the product owner's direction; M14 source is unknown (Issue #71). Authorisation and every clinical gate are decided
 * server-side; this module never decides readiness, and it contains NO clinical content (checklist items, fields and criteria
 * are facility configuration shown exactly as configured).
 */
export type Locale="en"|"fr";
export type ScreenId="M14-S01"|"M14-S02"|"M14-S03"|"M14-S04"|"M14-S05"|"M14-S06";
export const SCREENS:ScreenId[]=["M14-S01","M14-S02","M14-S03","M14-S04","M14-S05","M14-S06"];
export type CaseRow={caseId:string;patientRef:string;procedureCode:string;laterality:string;surgeonId:string;priority:string;roomCode:string|null;
 scheduledStart:string|null;scheduledEnd:string|null;state:string;version:number;signIn:string;readinessConfirmed:boolean;displacedAt?:string|null;
 /** The registry says the patient has died (V1810): the lists say so, a person cancels. */ patientDeceased?:boolean};
export type ConfigRow={kind:string;code:string;phase:string|null;labelEn:string;labelFr:string;requiresLaterality:boolean;status:string};
export type Row=Record<string,unknown>;
export type Details={case:Row;checklist:Row[];phaseStatus:Record<string,string>;consentProofs:Row[];exceptions:Row[];readiness:Row[];
 anaesthesia:Row[];intraop:Row[];outcome:Row|null;recovery:Row[];canRequestHandover:boolean;may?:Record<string,boolean>;handoverRequest:Row|null;handoverHistory:Row[];handover:Row|null;audit:Row[];
 /** Setting theatre_readiness_check in force; absent from an older service, where the check is always asked. */
 readinessCheckRequired?:boolean;
 /** Settings theatre_exception_before_confirmation and theatre_emergency_may_displace, and how an unusual case ended (V1331); absent from an older service. */
 exceptionBeforeConfirmation?:boolean;emergencyMayDisplace?:boolean;closure?:Row|null};

/** The SBAR parts of a recovery handover, in the order they are given. */
export const SBAR=["situation","background","assessment","recommendation"] as const;
export const LATERALITY=["LEFT","RIGHT","BILATERAL","MIDLINE","NOT_APPLICABLE"] as const;
export const PRIORITY=["ELECTIVE","URGENT","EMERGENCY"] as const;
export const STATES=["PROPOSED","BOOKED","PRE_OP_VERIFIED","IN_PROCEDURE","RECOVERY","COMPLETED","CANCELLED"] as const;

/** Configuration kinds each screen needs before it can be used. A missing kind is shown as "not configured" and the forms stay disabled. */
export const REQUIRES:Record<ScreenId,string[]>={
 "M14-S01":["ROOM"],"M14-S02":["PROCEDURE"],"M14-S03":["CHECKLIST_SIGN_IN","CHECKLIST_TIME_OUT"],"M14-S04":["MONITORING_FIELD"],
 "M14-S05":["COUNT_ITEM","CHECKLIST_SIGN_OUT"],"M14-S06":["RECOVERY_CRITERION","DESTINATION"]
};
export const STRINGS:Record<Locale,Record<string,string>>={
 en:{
  lang:"Language / Langue",loading:"Loading…",patient:"Patient",patientShort:"Patient",staffShort:"Staff",worklist:"Cases for this step",allStates:"All states",action:"Action",by:"By",externalToggle:"Patient not in the hospital list? Enter an external reference",staffHint:"The staff identifier from the workforce roster (36 characters).",retry:"Retry",refresh:"Refresh",cancel:"Cancel",confirm:"Confirm",busy:"Working…",none:"Nothing recorded yet.",
  forbidden:"Your job does not include this action.",
  unavailable:"The surgery service is unavailable right now. Nothing was changed. Try again.",signIn:"Sign in required.",
  banner:"Built at the product owner's direction. Source for this module was unknown and it is awaiting independent review; it is not clinically accepted. Clinical content is facility configuration; nothing is pre-filled.",
  notConfigured:"Not configured: an authorised configuration administrator must define and a second person approve the following before this screen can be used:",
  select:"Select…",selectCase:"Select a case",noCases:"No cases match.",case:"Case",patientRef:"Patient reference (external)",procedure:"Procedure",laterality:"Laterality",
  surgeon:"Surgeon identifier",priority:"Priority",resources:"Resource needs",room:"Room",start:"Start",end:"End",state:"State",version:"Version",
  submitBooking:"Submit booking",bookingDone:"Booking submitted (proposed). Case",openCase:"Open theatre case",schedule:"Book into room and time",
  cancelCase:"Cancel case",cancelReason:"Cancellation reason",cancelTitle:"Cancel this case?",
  cancelBody:"The case will be cancelled. All preparation records are kept and cannot be edited. This cannot be undone.",
  checklist:"Checklist",phase:"Phase",item:"Item",result:"Result",confirmed:"Confirmed",notApplicable:"Not applicable (note required)",note:"Note",record:"Record",
  phaseSIGN_IN:"Sign in",phaseTIME_OUT:"Time out",phaseSIGN_OUT:"Sign out",phaseStatus:"Phase status",
  statusOK:"Complete",statusINCOMPLETE:"Incomplete",statusNOT_CONFIGURED:"Not configured",
  identity:"I have confirmed the patient identity",confirmedSite:"Confirmed site",consentProof:"Consent proof (issued by the consent system)",
  noProof:"No valid consent proof is on file for this case. Consent is issued by an independent system; it cannot be entered here.",
  emergency:"Emergency exception",exceptionScope:"Waives",scopeCONSENT:"Consent",scopeCHECKLIST:"Checklist phase",reason:"Reason",rationale:"Rationale",
  recordException:"Record exception",approveException:"Approve (second person)",exceptionPending:"Pending independent approval",exceptionApproved:"Approved",
  useException:"Use approved consent exception",investigations:"Investigations",equipment:"Equipment",confirmReadiness:"Confirm readiness review",
  readinessTitle:"Confirm readiness?",readinessBody:"This records that identity, site and consent were checked. The case becomes pre-op verified.",
  startProcedure:"Start procedure",startTitle:"Start the procedure?",startBody:"The time-out phase must be complete. The case moves to in-procedure.",
  anaesthesia:"Anaesthesia entry",entryKind:"Entry type",ASSESSMENT:"Assessment",RECORD:"Record",field:"Field",value:"Value",observedAt:"Observed at",
  recordAnaesthesia:"Record anaesthesia entry",correctionOf:"Correction of entry (optional)",
  intraop:"Intra-operative record",team:"Team member",count:"Count",specimen:"Specimen",event:"Event",countItem:"Count item",before:"Count before incision",after:"Closing count",
  staffId:"Staff identifier",role:"Role",label:"Label",description:"Description",recordEvent:"Record",
  outcome:"Operative outcome",completedAt:"Completion time",summary:"Summary",recordOutcome:"Write the operation record",
  printOperativeSummary:"Print operative summary",outcomeTitle:"Record the operative outcome?",outcomeBody:"Counts and the sign-out phase must be complete. The case moves to recovery.",
  recovery:"Recovery",criterion:"Criterion",met:"Met",notMet:"Not met",observation:"Observation",assess:"Add observation",
  handover:"Handover",destination:"Destination",receiver:"Receiver name",receiverId:"Receiver on shift (staff identifier)",completeHandover:"Accept the patient",
  handoverTitle:"Send the handover request?",handoverBody:"The case stays in recovery until the designated staff member accepts it.",requestHandover:"Send handover",awaitingReceipt:"Awaiting receipt",acceptTitle:"Accept the patient?",acceptBody:"Confirm you received this patient at the stated destination. This completes the case.",legacyReceipt:"Historical handover without a receiver acknowledgement",
  audit:"Audit trail",done:"Recorded.",failed:"Not recorded: ",stale:"The case changed since you opened it. Refresh and review.",
  e_invalid_booking:"Something in the booking is missing. Fill in every field and choose the surgeon from the list.",e_invalid_time:"Enter a valid start and end time (end after start).",e_not_found:"Not found.",e_stale_version:"The case changed since you opened it. Refresh and review.",e_invalid_case_state:"The case is not in a state that allows this.",
  e_operations_answer_lost:"We do not know yet whether it was saved. Press again: it will not be recorded twice.",e_maker_checker_denied:"Another person must do this.",e_capability_denied:"You do not have permission for this.",
  e_procedure_not_configured:"This procedure is not configured or not approved.",e_room_not_configured:"This room is not configured or not approved.",
  e_m14_room_conflict:"The room is already booked for an overlapping time.",e_m14_room_turnover_conflict:"The room is taken at that time.",e_m14_scrub_and_circulating_differ:"Scrub and circulating are two people.",e_m14_team_role_not_configured:"This role is not one of the hospital's team roles.",e_m14_recovery_score_missing:"Record the recovery score first (needed: {n}).",e_m14_recovery_score_too_low:"Record the recovery score first (needed: {n}).",e_m14_consent_confirmation_note_required:"Write your confirmation.",e_m14_site_mismatch:"The confirmed site does not match the booked laterality.",
  e_m14_sign_in_not_complete:"Every point must be confirmed.",e_m14_gate_time_out_not_complete:"Every point must be confirmed aloud.",
  e_m14_gate_sign_out_not_complete:"Sign out is not done.",e_m14_consent_proof_invalid:"There is no valid, unrevoked consent proof for this case.",
  e_m14_consent_exception_not_approved:"The emergency exception has not been independently approved.",e_consent_basis_required:"Choose either a consent proof or an approved exception.",
  e_identity_confirmation_required:"Identity confirmation is required.",e_m14_counts_not_configured:"Counts are not configured, so the outcome cannot be recorded.",
  e_m14_completed_in_future:"The end of the operation cannot be in the future. Check the date and time.",
  e_m14_observed_in_future:"The time cannot be in the future. Check the date and time.",
  e_m14_counts_incomplete:"The counts are missing or wrong.",
  e_payment_required:"Waiting for payment: send the patient to the cashier.",e_payment_price_missing:"Waiting for the bill, or no price yet: try again in a minute, or ask the cashier.",e_invalid_payment_reason:"Write the reason (3 to 500 letters).",
  e_m14_displace_not_allowed:"Only an emergency can take a booked room, and only where the hospital allows it.",e_invalid_displace_reason:"Write why the emergency takes the room.",e_m14_case_waits_for_a_new_time:"An emergency took this room. Give the case a new time first.",e_invalid_closure:"Choose how the case ended.",e_m14_closure_wrong_case_state:"Record the end of the operation first, then close the case.",
  e_m14_readiness_check_required:"This hospital asks for the readiness check before theatre. The theatre nurse confirms the identity, the site, the consent and the sign-in list. The case did not change.",e_m14_gate_readiness_review_missing:"The readiness check is not done. The theatre nurse confirms it before the patient goes to theatre.",
  e_m14_team_missing:"Name the team before the operation starts.",e_m14_first_count_missing:"Do the first count of every item before the incision.",e_invalid_consent_giver:"Say who gave consent. For the next of kin, write their name and relationship.",e_count_discrepancy_note_required:"A count discrepancy needs a note.",
  e_m14_recovery_criteria_not_configured:"Recovery criteria are not configured.",e_m14_recovery_criteria_not_met:"Not every configured recovery criterion is met.",
  e_m14_destination_not_configured:"This destination is not configured or not approved.",e_m14_monitoring_field_not_configured:"This field is not configured or not approved.",e_m14_anaesthesia_chart_already_signed:"This anaesthesia chart is already signed.",
  e_m14_checklist_item_not_configured:"This checklist item is not configured for this phase.",e_m14_checklist_wrong_case_state:"Do the previous check first.",
  e_m14_exception_requires_open_emergency_case:"Only an open emergency-priority case can have an exception.",e_m14_emergency_reason_not_configured:"This emergency reason is not configured or not approved.",
  e_m14_laterality_required:"This procedure requires a laterality.",e_idempotency_collision:"This request id was already used for different content.",
  e_invalid_receiver:"Enter the receiving staff member’s identifier.",e_independent_receiver_required:"Select a different receiving staff member.",
  e_assigned_receiver_required:"Only the designated receiving staff member can acknowledge this handover.",e_stale_handover_request:"The handover request has changed. Refresh and review the current request.",
  incoming:"Handovers waiting for you",
  noIncoming:"No handover is waiting for you.",
  noReceivers:"No other staff member who can receive handovers is on shift. Ask the workforce administrator to update the roster.",
  shiftUntil:"on shift until",
  situation:"Situation",
  background:"Background",
  assessment:"Assessment",
  recommendation:"Recommendation",
  readBack:"Read-back: repeat the key points in your own words",
  receiptIdentity:"I checked the patient's identity against two identifiers and my questions were answered",
  reassign:"Reassign the handover",
  reassignReason:"Reason for reassignment (at least 8 characters)",
  receiverUnavailable:"The named receiver is no longer on shift. Reassign this handover.",
  e_m14_receiver_not_on_shift:"The receiver is not a current staff member on shift with permission to receive handovers. Choose another person.",
  e_m14_independent_receiver_required:"A person who sent this handover cannot receive it.",
  e_m14_stale_handover_request:"The handover request has changed. Refresh and review the current request.",
  e_invalid_sbar:"Complete all four parts of the handover (up to 1000 characters each).",
  e_invalid_reassign_reason:"Give a reason of 8 to 500 characters for the reassignment.",
  e_invalid_read_back:"Enter your read-back (up to 1000 characters).",
  e_decision_already_made:"A decision was already made."},
 fr:{
  lang:"Language / Langue",loading:"Chargement…",patient:"Patient",patientShort:"Patient",staffShort:"Personnel",worklist:"Dossiers pour cette étape",allStates:"Tous les états",action:"Action",by:"Par",externalToggle:"Patient absent de la liste de l’hôpital ? Saisissez une référence externe",staffHint:"L’identifiant du personnel dans le planning (36 caractères).",retry:"Réessayer",refresh:"Actualiser",cancel:"Annuler",confirm:"Confirmer",busy:"En cours…",none:"Rien d'enregistré.",
  forbidden:"Votre poste ne permet pas cette action.",
  unavailable:"Le service de chirurgie est indisponible. Rien n'a été modifié. Réessayez.",signIn:"Connexion requise.",
  banner:"Construit sur instruction du propriétaire du produit. La source de ce module était inconnue et il attend une revue indépendante ; il n'est pas accepté cliniquement. Le contenu clinique est une configuration de l'établissement ; rien n'est pré-rempli.",
  notConfigured:"Non configuré : un administrateur autorisé doit définir, et une seconde personne approuver, les éléments suivants avant d'utiliser cet écran :",
  select:"Choisir…",selectCase:"Choisir un dossier",noCases:"Aucun dossier.",case:"Dossier",patientRef:"Référence patient (externe)",procedure:"Intervention",laterality:"Latéralité",
  surgeon:"Identifiant du chirurgien",priority:"Priorité",resources:"Besoins en ressources",room:"Salle",start:"Début",end:"Fin",state:"État",version:"Version",
  submitBooking:"Soumettre la réservation",bookingDone:"Réservation soumise (proposée). Dossier",openCase:"Ouvrir le dossier opératoire",schedule:"Réserver salle et horaire",
  cancelCase:"Annuler le dossier",cancelReason:"Motif d'annulation",cancelTitle:"Annuler ce dossier ?",
  cancelBody:"Le dossier sera annulé. Tous les documents de préparation sont conservés et non modifiables. Action irréversible.",
  checklist:"Liste de contrôle",phase:"Phase",item:"Élément",result:"Résultat",confirmed:"Confirmé",notApplicable:"Non applicable (note requise)",note:"Note",record:"Enregistrer",
  phaseSIGN_IN:"Avant induction",phaseTIME_OUT:"Pause opératoire",phaseSIGN_OUT:"Avant sortie de salle",phaseStatus:"État de la phase",
  statusOK:"Complète",statusINCOMPLETE:"Incomplète",statusNOT_CONFIGURED:"Non configurée",
  identity:"J'ai confirmé l'identité du patient",confirmedSite:"Site confirmé",consentProof:"Preuve de consentement (émise par le système de consentement)",
  noProof:"Aucune preuve de consentement valide pour ce dossier. Le consentement est émis par un système indépendant ; il ne peut pas être saisi ici.",
  emergency:"Exception d'urgence",exceptionScope:"Levé",scopeCONSENT:"Consentement",scopeCHECKLIST:"Phase de la liste",reason:"Motif",rationale:"Justification",
  recordException:"Enregistrer l'exception",approveException:"Approuver (seconde personne)",exceptionPending:"En attente d'approbation indépendante",exceptionApproved:"Approuvée",
  useException:"Utiliser l'exception de consentement approuvée",investigations:"Examens",equipment:"Matériel",confirmReadiness:"Confirmer la revue de préparation",
  readinessTitle:"Confirmer la préparation ?",readinessBody:"Ceci enregistre que l'identité, le site et le consentement ont été vérifiés. Le dossier passe à pré-op vérifié.",
  startProcedure:"Démarrer l'intervention",startTitle:"Démarrer l'intervention ?",startBody:"La phase de pause opératoire doit être complète. Le dossier passe à en cours.",
  anaesthesia:"Entrée d'anesthésie",entryKind:"Type d'entrée",ASSESSMENT:"Évaluation",RECORD:"Enregistrement",field:"Champ",value:"Valeur",observedAt:"Observé à",
  recordAnaesthesia:"Enregistrer l'entrée d'anesthésie",correctionOf:"Correction de l'entrée (facultatif)",
  intraop:"Compte rendu per-opératoire",team:"Membre de l'équipe",count:"Comptage",specimen:"Prélèvement",event:"Événement",countItem:"Élément compté",before:"Compte initial",after:"Compte final",
  staffId:"Identifiant du personnel",role:"Rôle",label:"Étiquette",description:"Description",recordEvent:"Enregistrer",
  outcome:"Résultat opératoire",completedAt:"Heure de fin",summary:"Résumé",recordOutcome:"Rédiger",
  printOperativeSummary:"Imprimer le compte rendu opératoire",outcomeTitle:"Enregistrer le résultat opératoire ?",outcomeBody:"Les comptages et la phase de sortie doivent être complets. Le dossier passe en réveil.",
  recovery:"Réveil",criterion:"Critère",met:"Atteint",notMet:"Non atteint",observation:"Observation",assess:"Observation",
  handover:"Transmission",destination:"Destination",receiver:"Nom du receveur",receiverId:"Receveur en service (identifiant)",completeHandover:"Accepter le patient",
  handoverTitle:"Envoyer la demande de transmission ?",handoverBody:"Le dossier reste en réveil jusqu’à l’acceptation par le soignant désigné.",requestHandover:"Transmettre",awaitingReceipt:"En attente de réception",acceptTitle:"Accepter le patient ?",acceptBody:"Confirmez avoir reçu ce patient à la destination indiquée. Le dossier sera clôturé.",legacyReceipt:"Transmission historique sans accusé de réception du soignant",
  audit:"Journal d'audit",done:"Enregistré.",failed:"Non enregistré : ",stale:"Le dossier a changé depuis son ouverture. Actualisez et vérifiez.",
  e_invalid_booking:"Une information manque. Remplissez tous les champs et choisissez le chirurgien dans la liste.",e_invalid_time:"Saisissez des heures valides (fin après début).",e_not_found:"Introuvable.",e_stale_version:"Le dossier a changé depuis son ouverture. Actualisez et vérifiez.",e_invalid_case_state:"Le dossier n'est pas dans un état qui le permet.",
  e_operations_answer_lost:"Nous ne savons pas encore si c’est enregistré. Appuyez de nouveau : rien ne sera enregistré deux fois.",e_maker_checker_denied:"Une autre personne doit le faire.",e_capability_denied:"Vous n'avez pas l'autorisation requise.",
  e_procedure_not_configured:"Cette intervention n'est pas configurée ou approuvée.",e_room_not_configured:"Cette salle n'est pas configurée ou approuvée.",
  e_m14_room_conflict:"La salle est déjà réservée sur un horaire qui se chevauche.",e_m14_room_turnover_conflict:"La salle est prise à cette heure.",e_m14_scrub_and_circulating_differ:"Instrumentiste et circulant sont deux personnes.",e_m14_team_role_not_configured:"Ce rôle ne fait pas partie des rôles d'équipe de l'hôpital.",e_m14_recovery_score_missing:"Notez d'abord le score de réveil (requis : {n}).",e_m14_recovery_score_too_low:"Notez d'abord le score de réveil (requis : {n}).",e_m14_consent_confirmation_note_required:"Écrivez votre confirmation.",e_m14_site_mismatch:"Le site confirmé ne correspond pas à la latéralité réservée.",
  e_m14_sign_in_not_complete:"Chaque point doit être confirmé.",e_m14_gate_time_out_not_complete:"Chaque point doit être confirmé à voix haute.",
  e_m14_gate_sign_out_not_complete:"Contrôle de sortie non fait.",e_m14_consent_proof_invalid:"Aucune preuve de consentement valide et non révoquée pour ce dossier.",
  e_m14_consent_exception_not_approved:"L'exception d'urgence n'a pas été approuvée de manière indépendante.",e_consent_basis_required:"Choisissez une preuve de consentement ou une exception approuvée.",
  e_identity_confirmation_required:"La confirmation d'identité est requise.",e_m14_counts_not_configured:"Les comptages ne sont pas configurés : le résultat ne peut pas être enregistré.",
  e_m14_completed_in_future:"La fin de l’opération ne peut pas être dans le futur. Vérifiez la date et l’heure.",
  e_m14_observed_in_future:"L’heure ne peut pas être dans le futur. Vérifiez la date et l’heure.",
  e_m14_counts_incomplete:"Les comptes manquent ou sont faux.",
  e_payment_required:"En attente du paiement : envoyez le patient à la caisse.",e_payment_price_missing:"En attente de la facture, ou pas encore de prix : réessayez dans une minute, ou demandez à la caisse.",e_invalid_payment_reason:"Écrivez le motif (3 à 500 lettres).",
  e_m14_displace_not_allowed:"Seule une urgence peut prendre une salle réservée, et seulement si l’hôpital le permet.",e_invalid_displace_reason:"Écrivez pourquoi l’urgence prend la salle.",e_m14_case_waits_for_a_new_time:"Une urgence a pris cette salle. Donnez d’abord une nouvelle heure à ce dossier.",e_invalid_closure:"Choisissez l’issue du dossier.",e_m14_closure_wrong_case_state:"Enregistrez d’abord la fin de l’opération, puis clôturez le dossier.",
  e_m14_readiness_check_required:"Cet hôpital demande le contrôle de préparation avant le bloc. L’infirmier du bloc confirme l’identité, le site, le consentement et la liste d’entrée. Le dossier n’a pas changé.",e_m14_gate_readiness_review_missing:"Le contrôle de préparation n’est pas fait. L’infirmier du bloc le confirme avant l’entrée du patient au bloc.",
  e_m14_team_missing:"Nommez l’équipe avant le début de l’intervention.",e_m14_first_count_missing:"Faites le premier comptage de chaque élément avant l’incision.",e_invalid_consent_giver:"Indiquez qui a donné le consentement. Pour un proche, écrivez son nom et son lien de parenté.",e_count_discrepancy_note_required:"Un écart de comptage exige une note.",
  e_m14_recovery_criteria_not_configured:"Les critères de réveil ne sont pas configurés.",e_m14_recovery_criteria_not_met:"Tous les critères de réveil configurés ne sont pas atteints.",
  e_m14_destination_not_configured:"Cette destination n'est pas configurée ou approuvée.",e_m14_monitoring_field_not_configured:"Ce champ n'est pas configuré ou approuvé.",e_m14_anaesthesia_chart_already_signed:"Cette feuille d'anesthésie est déjà signée.",
  e_m14_checklist_item_not_configured:"Cet élément n'est pas configuré pour cette phase.",e_m14_checklist_wrong_case_state:"Faites d'abord le contrôle précédent.",
  e_m14_exception_requires_open_emergency_case:"Seul un dossier ouvert de priorité urgence peut avoir une exception.",e_m14_emergency_reason_not_configured:"Ce motif d'urgence n'est pas configuré ou approuvé.",
  e_m14_laterality_required:"Cette intervention exige une latéralité.",e_idempotency_collision:"Cet identifiant de requête a déjà servi pour un autre contenu.",
  e_invalid_receiver:"Saisissez l’identifiant du soignant destinataire.",e_independent_receiver_required:"Sélectionnez un autre soignant destinataire.",
  e_assigned_receiver_required:"Seul le soignant destinataire peut accuser réception de cette transmission.",e_stale_handover_request:"La demande de transmission a changé. Actualisez et vérifiez la demande en cours.",
  incoming:"Transmissions qui vous attendent",
  noIncoming:"Aucune transmission ne vous attend.",
  noReceivers:"Aucun autre soignant habilité à recevoir une transmission n’est en service. Demandez à l’administrateur du personnel de mettre à jour le planning.",
  shiftUntil:"en service jusqu’au",
  situation:"Situation",
  background:"Contexte",
  assessment:"Évaluation",
  recommendation:"Recommandation",
  readBack:"Relecture : reformulez les points essentiels",
  receiptIdentity:"J’ai vérifié l’identité du patient avec deux identifiants et mes questions ont reçu une réponse",
  reassign:"Réattribuer la transmission",
  reassignReason:"Motif de la réattribution (8 caractères au minimum)",
  receiverUnavailable:"Le soignant désigné n’est plus en service. Réattribuez cette transmission.",
  e_m14_receiver_not_on_shift:"Le destinataire n’est pas un soignant actif, en service et habilité à recevoir une transmission. Choisissez une autre personne.",
  e_m14_independent_receiver_required:"Une personne qui a envoyé cette transmission ne peut pas la recevoir.",
  e_m14_stale_handover_request:"La demande de transmission a changé. Actualisez et vérifiez la demande en cours.",
  e_invalid_sbar:"Remplissez les quatre parties de la transmission (1000 caractères au maximum chacune).",
  e_invalid_reassign_reason:"Indiquez un motif de réattribution de 8 à 500 caractères.",
  e_invalid_read_back:"Saisissez votre relecture (1000 caractères au maximum).",
  e_decision_already_made:"Une décision a déjà été prise."}
};

/** Localised message for a server error code; falls back to the generic failure text and never echoes server internals. */
export function errorText(code:string,locale:Locale,vars:Record<string,string|number|null|undefined>={}):string{
 const t=STRINGS[locale];
 const text=t["e_"+code];
 // {n} and similar are filled from vars (the needed recovery score); an unknown value reads as a dash, never as the placeholder.
 return text?text.replace(/\{(\w+)\}/g,(_,k:string)=>vars[k]==null?"—":String(vars[k])):t.failed+plainWords(code,locale);
}
/** Plain words for a server code this screen has no sentence for. Kept inside lib/surgery-and-theatre so the node test can import this file alone; the raw code is never shown. */
const PLAIN:Record<Locale,Record<"denied"|"invalid"|"changed"|"missing"|"other",string>>={
 en:{denied:"you do not have permission for this step.",invalid:"check the entries and try again.",changed:"the case changed. Refresh and review.",missing:"the record was not found. Refresh the list.",other:"try again. If it keeps happening, tell the theatre lead."},
 fr:{denied:"vous n'avez pas l'autorisation pour cette étape.",invalid:"vérifiez les saisies et réessayez.",changed:"le dossier a changé. Actualisez et vérifiez.",missing:"l'enregistrement est introuvable. Actualisez la liste.",other:"réessayez. Si cela se reproduit, prévenez le responsable du bloc."}
};
export function plainWords(code:string,locale:Locale):string{
 const w=PLAIN[locale]??PLAIN.en,c=code.toLowerCase();
 if(/forbidden|denied|capability|unauthori[sz]ed/.test(c))return w.denied;
 if(/invalid|required|too_long|missing_field/.test(c))return w.invalid;
 if(/conflict|stale|version|concurrent/.test(c))return w.changed;
 if(/not_found|unknown_case|no_such/.test(c))return w.missing;
 return w.other;
}
export function errorKind(e:unknown):"forbidden"|"unauthenticated"|"other"{
 const s=(e as {status?:number})?.status;
 if(s===401)return "unauthenticated";
 const m=e instanceof Error?e.message:"";
 return s===403||m==="capability_denied"||m==="forbidden"?"forbidden":"other";
}
/** Missing configuration kinds for a screen given the server's configStatus counts. */
export function missingConfig(screen:ScreenId,status:Record<string,number>|null):string[]{
 if(!status)return REQUIRES[screen];
 return REQUIRES[screen].filter(k=>!(Number(status[k])>0));
}
export function configLabel(c:ConfigRow,locale:Locale):string{return (locale==="fr"?c.labelFr:c.labelEn)+" ("+c.code+")";}
/** The checklist items of one phase from the approved configuration, in code order. */
export function itemsForPhase(config:ConfigRow[],phase:string):ConfigRow[]{
 return config.filter(c=>c.kind==="CHECKLIST_ITEM"&&c.phase===phase&&c.status==="ACTIVE").sort((a,b)=>a.code.localeCompare(b.code));
}
export function activeOf(config:ConfigRow[],kind:string):ConfigRow[]{
 return config.filter(c=>c.kind===kind&&c.status==="ACTIVE").sort((a,b)=>a.code.localeCompare(b.code));
}
/** Checklist items of a phase that have no response yet (display aid only; the server re-checks). */
export function pendingItems(config:ConfigRow[],responses:Row[],phase:string):ConfigRow[]{
 const done=new Set(responses.filter(r=>r.phase===phase).map(r=>String(r.itemCode)));
 return itemsForPhase(config,phase).filter(c=>!done.has(c.code));
}
export function validBookingInput(i:{patientRef:string;procedureCode:string;laterality:string;surgeonId:string;priority:string}):boolean{
 const uuid=/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
 return i.patientRef.trim().length>0&&i.patientRef.length<=160&&i.procedureCode.length>0&&(LATERALITY as readonly string[]).includes(i.laterality)
  &&(PRIORITY as readonly string[]).includes(i.priority)&&uuid.test(i.surgeonId.trim());
}
/** A local datetime-local value to an ISO instant, or null if invalid. */
export function toInstant(local:string):string|null{
 if(!local)return null;const d=new Date(local);return Number.isNaN(d.getTime())?null:d.toISOString();
}
export function fill(text:string,vars:Record<string,string>):string{return text.replace(/\{(\w+)\}/g,(_,k)=>vars[k]??"");}

/** JSON with sorted keys, so the same inputs always give the same text. */
export function stableJson(v:unknown):string{
 if(v===undefined)return "null";
 if(v===null||typeof v!=="object")return JSON.stringify(v)??"null";
 if(Array.isArray(v))return "["+v.map(stableJson).join(",")+"]";
 const o=v as Record<string,unknown>;
 return "{"+Object.keys(o).filter(k=>o[k]!==undefined).sort().map(k=>JSON.stringify(k)+":"+stableJson(o[k])).join(",")+"}";
}
/**
 * One command id per user intent (W3-08). The same step on the same address with the same inputs reuses its id until it
 * succeeds, so a retry after a timeout or an unclear answer cannot record the step twice. Changed inputs are a new intent.
 */
export function intentKeys(make:()=>string=()=>uuidV4()){
 const open=new Map<string,string>();
 return {
  key(path:string,body:unknown){const sig=path+"\u0000"+stableJson(body);let key=open.get(sig);if(!key){key=make();open.set(sig,key);}return {key,sig};},
  done(sig:string){open.delete(sig);},
 };
}

/** Configuration kinds the M14 service accepts (M14Service.KINDS), in the order an administrator sets them up. */
export const CONFIG_KINDS=["ROOM","PROCEDURE","CHECKLIST_ITEM","MONITORING_FIELD","COUNT_ITEM","RECOVERY_CRITERION","DESTINATION","EMERGENCY_REASON"] as const;
export const CONFIG_PHASES=["SIGN_IN","TIME_OUT","SIGN_OUT"] as const;
export const CONFIG_KIND_LABELS:Record<string,{en:string;fr:string}>={
 ROOM:{en:"Operating rooms",fr:"Salles d’opération"},PROCEDURE:{en:"Procedures",fr:"Interventions"},
 CHECKLIST_ITEM:{en:"Surgical safety checklist items",fr:"Éléments de la liste de contrôle de sécurité chirurgicale"},
 CHECKLIST_SIGN_IN:{en:"Checklist items for sign in",fr:"Éléments de la liste « avant induction »"},
 CHECKLIST_TIME_OUT:{en:"Checklist items for time out",fr:"Éléments de la liste « pause opératoire »"},
 CHECKLIST_SIGN_OUT:{en:"Checklist items for sign out",fr:"Éléments de la liste « avant sortie de salle »"},
 MONITORING_FIELD:{en:"Anaesthesia monitoring fields",fr:"Champs de surveillance anesthésique"},COUNT_ITEM:{en:"Count items (swabs, needles, instruments)",fr:"Éléments comptés (compresses, aiguilles, instruments)"},
 RECOVERY_CRITERION:{en:"Recovery discharge criteria",fr:"Critères de sortie du réveil"},DESTINATION:{en:"Destinations after recovery",fr:"Destinations après le réveil"},
 EMERGENCY_REASON:{en:"Emergency exception reasons",fr:"Motifs d’exception d’urgence"},
};
export function configKindLabel(kind:string,locale:Locale):string{return CONFIG_KIND_LABELS[kind]?.[locale]??kind;}
/** Code rule of M14Service: capital letter first, then capitals, digits or underscores. */
export const CONFIG_CODE=/^[A-Z][A-Z0-9_]{0,79}$/;

/** Pages of the case list, and how many finished cases are enough: the registers hold the full history. */
const CASE_PAGE=100,FINISHED_ENOUGH=50,MAX_PAGES=50;
/**
 * Every open case and the newest finished ones. The service lists open cases first, so reading stops soon after the finished ones begin.
 * `read` throws when a page cannot be read; a case that moved between two pages is kept once.
 */
export async function theatreCases(read:(path:string)=>Promise<CaseRow[]>):Promise<CaseRow[]>{
 const all=new Map<string,CaseRow>();
 for(let page=0;page<MAX_PAGES;page++){
  const found=await read("cases?limit="+CASE_PAGE+"&offset="+page*CASE_PAGE);
  const rows=Array.isArray(found)?found:[];
  for(const c of rows)if(!all.has(c.caseId))all.set(c.caseId,c);
  if(rows.length<CASE_PAGE||[...all.values()].filter(c=>c.state==="COMPLETED"||c.state==="CANCELLED").length>=FINISHED_ENOUGH)break;
 }
 return [...all.values()];
}

/**
 * Fence for theatre reads (SY-03). Each begin() aborts the previous read and starts a new epoch; a reply is used only while
 * current() is true, so a slow answer for case A can never be shown after the user has moved to case B.
 */
export class LoadFence{
 private epoch=0;private controller:AbortController|null=null;
 begin(){this.cancel();const mine=this.epoch,controller=new AbortController();this.controller=controller;return {signal:controller.signal,current:()=>mine===this.epoch};}
 cancel(){this.epoch++;this.controller?.abort();this.controller=null;}
}
/** True only when a case detail reply is the case that is selected now. */
const CASE_ID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
/** The readable print address of the operative summary (P13) for one case, offered only once the outcome is recorded (recovery or completed),
 * which is when the bound document can be issued at all. Anything else gives "" so no link is drawn. The print page re-reads and re-checks the case itself. */
export function operativeSummaryPrintPath(caseId:string,state:string,hasOutcome:boolean):string{
 return hasOutcome&&CASE_ID.test(caseId)&&(state==="RECOVERY"||state==="COMPLETED")?"/workforce/printables/theatre/operative-summary?ref="+caseId.toLowerCase():"";
}
export function detailMatches(details:unknown,selected:string):boolean{
 const id=details&&typeof details==="object"?(details as {case?:{caseId?:unknown}}).case?.caseId:undefined;
 return typeof id==="string"&&!!selected&&id.toLowerCase()===selected.toLowerCase();
}
