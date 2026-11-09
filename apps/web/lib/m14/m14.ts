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
 scheduledStart:string|null;scheduledEnd:string|null;state:string;version:number;signIn:string;readinessConfirmed:boolean};
export type ConfigRow={kind:string;code:string;phase:string|null;labelEn:string;labelFr:string;requiresLaterality:boolean;status:string};
export type Row=Record<string,unknown>;
export type Details={case:Row;checklist:Row[];phaseStatus:Record<string,string>;consentProofs:Row[];exceptions:Row[];readiness:Row[];
 anaesthesia:Row[];intraop:Row[];outcome:Row|null;recovery:Row[];handover:Row|null;audit:Row[]};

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
  lang:"Language / Langue",loading:"Loading…",retry:"Retry",refresh:"Refresh",cancel:"Cancel",confirm:"Confirm",busy:"Working…",none:"Nothing recorded yet.",
  forbidden:"You do not have permission for this (the required m14 permission is missing).",
  unavailable:"The surgery service is unavailable right now. Nothing was changed. Try again.",signIn:"Sign in required.",
  banner:"Built at the product owner's direction. Source for this module was unknown (Issue #71) and it is awaiting independent review; it is not clinically accepted. Clinical content is facility configuration; nothing is pre-filled.",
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
  intraop:"Intra-operative record",team:"Team member",count:"Count",specimen:"Specimen",event:"Event",countItem:"Count item",before:"Before",after:"After",
  staffId:"Staff identifier",role:"Role",label:"Label",description:"Description",recordEvent:"Record",
  outcome:"Operative outcome",completedAt:"Completion time",summary:"Summary",recordOutcome:"Record operative outcome",
  outcomeTitle:"Record the operative outcome?",outcomeBody:"Counts and the sign-out phase must be complete. The case moves to recovery.",
  recovery:"Recovery",criterion:"Criterion",met:"Met",notMet:"Not met",observation:"Observation",assess:"Record assessment",
  handover:"Handover",destination:"Destination",receiver:"Receiver name",receiverId:"Receiver staff identifier (optional)",completeHandover:"Complete recovery handover",
  handoverTitle:"Complete the handover?",handoverBody:"Every configured recovery criterion must be met. The case is completed and its record becomes immutable.",
  audit:"Audit trail",done:"Recorded.",failed:"Not recorded: ",stale:"The case changed since you opened it. Refresh and review.",
  e_invalid_booking:"Check the booking fields (all required; surgeon id must be a UUID).",e_invalid_time:"Enter a valid start and end time (end after start).",e_not_found:"Not found.",e_stale_version:"The case changed since you opened it. Refresh and review.",e_invalid_case_state:"The case is not in a state that allows this.",
  e_maker_checker_denied:"A different person must do this.",e_capability_denied:"You do not have permission for this.",
  e_procedure_not_configured:"This procedure is not configured or not approved.",e_room_not_configured:"This room is not configured or not approved.",
  e_m14_room_conflict:"The room is already booked for an overlapping time.",e_m14_site_mismatch:"The confirmed site does not match the booked laterality.",
  e_m14_sign_in_not_complete:"The sign-in checklist is not complete (or not configured).",e_m14_gate_time_out_not_complete:"The time-out checklist is not complete (or not configured).",
  e_m14_gate_sign_out_not_complete:"The sign-out checklist is not complete (or not configured).",e_m14_consent_proof_invalid:"There is no valid, unrevoked consent proof for this case.",
  e_m14_consent_exception_not_approved:"The emergency exception has not been independently approved.",e_consent_basis_required:"Choose either a consent proof or an approved exception.",
  e_identity_confirmation_required:"Identity confirmation is required.",e_m14_counts_not_configured:"Counts are not configured, so the outcome cannot be recorded.",
  e_m14_counts_incomplete:"Every configured count item must be recorded.",e_count_discrepancy_note_required:"A count discrepancy needs a note.",
  e_m14_recovery_criteria_not_configured:"Recovery criteria are not configured.",e_m14_recovery_criteria_not_met:"Not every configured recovery criterion is met.",
  e_m14_destination_not_configured:"This destination is not configured or not approved.",e_m14_monitoring_field_not_configured:"This field is not configured or not approved.",
  e_m14_checklist_item_not_configured:"This checklist item is not configured for this phase.",e_m14_checklist_wrong_case_state:"This phase cannot be recorded in the current case state.",
  e_m14_exception_requires_open_emergency_case:"Only an open emergency-priority case can have an exception.",e_m14_emergency_reason_not_configured:"This emergency reason is not configured or not approved.",
  e_m14_laterality_required:"This procedure requires a laterality.",e_idempotency_collision:"This request id was already used for different content.",
  e_decision_already_made:"A decision was already made."},
 fr:{
  lang:"Language / Langue",loading:"Chargement…",retry:"Reessayer",refresh:"Actualiser",cancel:"Annuler",confirm:"Confirmer",busy:"En cours…",none:"Rien d'enregistre.",
  forbidden:"Vous n'avez pas l'autorisation requise (permission m14 manquante).",
  unavailable:"Le service de chirurgie est indisponible. Rien n'a ete modifie. Reessayez.",signIn:"Connexion requise.",
  banner:"Construit sur instruction du proprietaire du produit. La source de ce module etait inconnue (Issue #71) et il attend une revue independante ; il n'est pas accepte cliniquement. Le contenu clinique est une configuration de l'etablissement ; rien n'est pre-rempli.",
  notConfigured:"Non configure : un administrateur autorise doit definir, et une seconde personne approuver, les elements suivants avant d'utiliser cet ecran :",
  select:"Choisir…",selectCase:"Choisir un dossier",noCases:"Aucun dossier.",case:"Dossier",patientRef:"Reference patient (externe)",procedure:"Intervention",laterality:"Lateralite",
  surgeon:"Identifiant du chirurgien",priority:"Priorite",resources:"Besoins en ressources",room:"Salle",start:"Debut",end:"Fin",state:"Etat",version:"Version",
  submitBooking:"Soumettre la reservation",bookingDone:"Reservation soumise (proposee). Dossier",openCase:"Ouvrir le dossier operatoire",schedule:"Reserver salle et horaire",
  cancelCase:"Annuler le dossier",cancelReason:"Motif d'annulation",cancelTitle:"Annuler ce dossier ?",
  cancelBody:"Le dossier sera annule. Tous les documents de preparation sont conserves et non modifiables. Action irreversible.",
  checklist:"Liste de controle",phase:"Phase",item:"Element",result:"Resultat",confirmed:"Confirme",notApplicable:"Non applicable (note requise)",note:"Note",record:"Enregistrer",
  phaseSIGN_IN:"Avant induction",phaseTIME_OUT:"Pause operatoire",phaseSIGN_OUT:"Avant sortie de salle",phaseStatus:"Etat de la phase",
  statusOK:"Complete",statusINCOMPLETE:"Incomplete",statusNOT_CONFIGURED:"Non configuree",
  identity:"J'ai confirme l'identite du patient",confirmedSite:"Site confirme",consentProof:"Preuve de consentement (emise par le systeme de consentement)",
  noProof:"Aucune preuve de consentement valide pour ce dossier. Le consentement est emis par un systeme independant ; il ne peut pas etre saisi ici.",
  emergency:"Exception d'urgence",exceptionScope:"Leve",scopeCONSENT:"Consentement",scopeCHECKLIST:"Phase de la liste",reason:"Motif",rationale:"Justification",
  recordException:"Enregistrer l'exception",approveException:"Approuver (seconde personne)",exceptionPending:"En attente d'approbation independante",exceptionApproved:"Approuvee",
  useException:"Utiliser l'exception de consentement approuvee",investigations:"Examens",equipment:"Materiel",confirmReadiness:"Confirmer la revue de preparation",
  readinessTitle:"Confirmer la preparation ?",readinessBody:"Ceci enregistre que l'identite, le site et le consentement ont ete verifies. Le dossier passe a pre-op verifie.",
  startProcedure:"Demarrer l'intervention",startTitle:"Demarrer l'intervention ?",startBody:"La phase de pause operatoire doit etre complete. Le dossier passe a en cours.",
  anaesthesia:"Entree d'anesthesie",entryKind:"Type d'entree",ASSESSMENT:"Evaluation",RECORD:"Enregistrement",field:"Champ",value:"Valeur",observedAt:"Observe a",
  recordAnaesthesia:"Enregistrer l'entree d'anesthesie",correctionOf:"Correction de l'entree (facultatif)",
  intraop:"Compte rendu per-operatoire",team:"Membre de l'equipe",count:"Comptage",specimen:"Prelevement",event:"Evenement",countItem:"Element compte",before:"Avant",after:"Apres",
  staffId:"Identifiant du personnel",role:"Role",label:"Etiquette",description:"Description",recordEvent:"Enregistrer",
  outcome:"Resultat operatoire",completedAt:"Heure de fin",summary:"Resume",recordOutcome:"Enregistrer le resultat operatoire",
  outcomeTitle:"Enregistrer le resultat operatoire ?",outcomeBody:"Les comptages et la phase de sortie doivent etre complets. Le dossier passe en reveil.",
  recovery:"Reveil",criterion:"Critere",met:"Atteint",notMet:"Non atteint",observation:"Observation",assess:"Enregistrer l'evaluation",
  handover:"Transmission",destination:"Destination",receiver:"Nom du receveur",receiverId:"Identifiant du receveur (facultatif)",completeHandover:"Terminer la transmission du reveil",
  handoverTitle:"Terminer la transmission ?",handoverBody:"Chaque critere de reveil configure doit etre atteint. Le dossier est termine et devient immuable.",
  audit:"Journal d'audit",done:"Enregistre.",failed:"Non enregistre : ",stale:"Le dossier a change depuis son ouverture. Actualisez et verifiez.",
  e_invalid_booking:"Verifiez les champs (tous requis ; l'identifiant du chirurgien doit etre un UUID).",e_invalid_time:"Saisissez des heures valides (fin apres debut).",e_not_found:"Introuvable.",e_stale_version:"Le dossier a change depuis son ouverture. Actualisez et verifiez.",e_invalid_case_state:"Le dossier n'est pas dans un etat qui le permet.",
  e_maker_checker_denied:"Une autre personne doit effectuer cette action.",e_capability_denied:"Vous n'avez pas l'autorisation requise.",
  e_procedure_not_configured:"Cette intervention n'est pas configuree ou approuvee.",e_room_not_configured:"Cette salle n'est pas configuree ou approuvee.",
  e_m14_room_conflict:"La salle est deja reservee sur un horaire qui se chevauche.",e_m14_site_mismatch:"Le site confirme ne correspond pas a la lateralite reservee.",
  e_m14_sign_in_not_complete:"La liste « avant induction » est incomplete (ou non configuree).",e_m14_gate_time_out_not_complete:"La liste « pause operatoire » est incomplete (ou non configuree).",
  e_m14_gate_sign_out_not_complete:"La liste « avant sortie de salle » est incomplete (ou non configuree).",e_m14_consent_proof_invalid:"Aucune preuve de consentement valide et non revoquee pour ce dossier.",
  e_m14_consent_exception_not_approved:"L'exception d'urgence n'a pas ete approuvee de maniere independante.",e_consent_basis_required:"Choisissez une preuve de consentement ou une exception approuvee.",
  e_identity_confirmation_required:"La confirmation d'identite est requise.",e_m14_counts_not_configured:"Les comptages ne sont pas configures : le resultat ne peut pas etre enregistre.",
  e_m14_counts_incomplete:"Chaque element de comptage configure doit etre enregistre.",e_count_discrepancy_note_required:"Un ecart de comptage exige une note.",
  e_m14_recovery_criteria_not_configured:"Les criteres de reveil ne sont pas configures.",e_m14_recovery_criteria_not_met:"Tous les criteres de reveil configures ne sont pas atteints.",
  e_m14_destination_not_configured:"Cette destination n'est pas configuree ou approuvee.",e_m14_monitoring_field_not_configured:"Ce champ n'est pas configure ou approuve.",
  e_m14_checklist_item_not_configured:"Cet element n'est pas configure pour cette phase.",e_m14_checklist_wrong_case_state:"Cette phase ne peut pas etre enregistree dans l'etat actuel du dossier.",
  e_m14_exception_requires_open_emergency_case:"Seul un dossier ouvert de priorite urgence peut avoir une exception.",e_m14_emergency_reason_not_configured:"Ce motif d'urgence n'est pas configure ou approuve.",
  e_m14_laterality_required:"Cette intervention exige une lateralite.",e_idempotency_collision:"Cet identifiant de requete a deja servi pour un autre contenu.",
  e_decision_already_made:"Une decision a deja ete prise."}
};

/** Localised message for a server error code; falls back to the generic failure text and never echoes server internals. */
export function errorText(code:string,locale:Locale):string{
 const t=STRINGS[locale];
 return t["e_"+code]||t.failed+code.replaceAll("_"," ").slice(0,80);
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
