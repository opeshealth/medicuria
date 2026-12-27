/** EN/FR copy for phone dispensing and batch holds, and plain words for pharmacy-service refusal codes (same wording as the web workbench). */
import { useA11y } from '../a11y/A11yProvider';
import { ApiError } from '../api/client';
import { refusalCode } from './api';

const en = {
  allergies: 'Allergies', allergyLoading: 'Reading the allergy record…', allergyNoGrant: 'Your role cannot read allergies. Check the prescription with the prescriber if in doubt.',
  NOT_ASSESSED: 'Allergies have not been assessed for this patient.', NO_KNOWN_ALLERGIES: 'No known allergies (recorded).', UNKNOWN: 'Allergy status unknown (recorded).',
  dispenses: 'Dispensing', noDispense: 'Nothing reserved yet for this prescription.', remaining: 'Still to dispense',
  quantity: 'Quantity', location: 'Storage location', noLocation: 'No storage location holds stock of this medicine.',
  reserve: 'Reserve stock', reserveNote: 'The batch that expires first is chosen for you. Reserving is not permission to dispense.',
  reserveNoGrant: 'Your role cannot reserve stock. A pharmacy technician reserves it first.',
  allergyWhy: 'Allergy on record: why it can be given (3 letters or more)',
  requestRelease: 'Ask release', prepare: 'Prepare', prepChecks: 'Preparation checks',
  consume: 'Get decision', lookup: 'Check', handover: 'Confirm handover', retryConfirm: 'Resend',
  cancel: 'Cancel', cancelled: 'Reservation cancelled; the stock is back.',
  lessWhy: 'Why less is given', takenBy: 'Taken by', PATIENT: 'The patient', RELATIVE: 'A relative', WARD_STAFF: 'Ward staff', takerName: 'Name of the person who collects',
  recipient: 'Patient or person collecting', recipientCheck: 'Identity check done', instructions: 'Instructions given to the person collecting',
  witnessNeeded: 'This medicine needs a witness. Finish this hand-over on the pharmacy computer, where the witness types their own staff ID and PIN.',
  notSetUp: 'Not set up at this hospital yet:', prepNotSet: 'preparation checks', recipNotSet: 'recipient identity checks',
  stop: 'Stop requested: do not hand over.', denied: 'Release denied', done: 'Handed over',
  batch: 'Batch', expires: 'expires', step: 'Step done', noGrant: 'Your role does not allow this step.',
  RESERVED: 'Stock reserved', RELEASE_REQUESTED: 'Release requested – prepare', PREPARED: 'Prepared – awaiting release decision', CONSUME_PENDING: 'Outcome unknown',
  AUTHORIZED: 'Authorized for handover', DENIED: 'Release denied', HANDED_OVER: 'Handed over', RECONCILED: 'Reconciled', RESERVATION_RELEASED: 'Reservation cancelled',
  hold: 'Batch actions', reason: 'Reason (3 to 200 characters)', quarantine: 'Quarantine', recall: 'Recall batch', releaseHold: 'Release',
  holdNote: 'The hospital decides whether a different person releases a batch from quarantine. A controlled medicine always needs one.', close: 'Close', holdDone: 'Batch updated.',
  lowNoGrant: 'Your role cannot read the stores reorder report.',
};
type PharmacyText = typeof en;
const fr: PharmacyText = {
  allergies: 'Allergies', allergyLoading: 'Lecture du dossier d’allergies…', allergyNoGrant: 'Votre rôle ne permet pas de lire les allergies. En cas de doute, vérifiez avec le prescripteur.',
  NOT_ASSESSED: 'Les allergies de ce patient n’ont pas été évaluées.', NO_KNOWN_ALLERGIES: 'Aucune allergie connue (enregistré).', UNKNOWN: 'Statut allergique inconnu (enregistré).',
  dispenses: 'Dispensation', noDispense: 'Rien n’est encore réservé pour cette prescription.', remaining: 'Reste à délivrer',
  quantity: 'Quantité', location: 'Emplacement de stockage', noLocation: 'Aucun emplacement ne détient de stock de ce médicament.',
  reserve: 'Réserver le stock', reserveNote: 'Le lot qui périme en premier est choisi pour vous. La réservation n’est pas une autorisation de dispenser.',
  reserveNoGrant: 'Votre rôle ne permet pas de réserver le stock. Un préparateur le réserve d’abord.',
  allergyWhy: 'Allergie connue : pourquoi il peut être remis (3 lettres ou plus)',
  requestRelease: 'Demander l’accord', prepare: 'Préparer', prepChecks: 'Contrôles de préparation',
  consume: 'Lire la décision', lookup: 'Vérifier', handover: 'Confirmer la remise', retryConfirm: 'Renvoyer',
  cancel: 'Annuler', cancelled: 'Réservation annulée ; le stock est rendu.',
  lessWhy: 'Pourquoi remettre moins', takenBy: 'Remis à', PATIENT: 'Le patient', RELATIVE: 'Un proche', WARD_STAFF: 'Le personnel du service', takerName: 'Nom de la personne qui retire',
  recipient: 'Patient ou personne qui retire', recipientCheck: 'Vérification d’identité effectuée', instructions: 'Instructions données à la personne qui retire',
  witnessNeeded: 'Ce médicament exige un témoin. Terminez cette remise sur l’ordinateur de la pharmacie, où le témoin saisit son propre identifiant et son PIN.',
  notSetUp: 'Pas encore configuré dans cet établissement :', prepNotSet: 'contrôles de préparation', recipNotSet: 'vérifications d’identité du destinataire',
  stop: 'Arrêt demandé : ne remettez pas.', denied: 'Libération refusée', done: 'Remis',
  batch: 'Lot', expires: 'périme', step: 'Étape effectuée', noGrant: 'Votre rôle ne permet pas cette étape.',
  RESERVED: 'Stock réservé', RELEASE_REQUESTED: 'Libération demandée – à préparer', PREPARED: 'Préparé – en attente de décision', CONSUME_PENDING: 'Résultat inconnu',
  AUTHORIZED: 'Autorisé pour la remise', DENIED: 'Libération refusée', HANDED_OVER: 'Remis', RECONCILED: 'Rapproché', RESERVATION_RELEASED: 'Réservation annulée',
  hold: 'Actions sur le lot', reason: 'Motif (3 à 200 caractères)', quarantine: 'Isoler', recall: 'Rappeler le lot', releaseHold: 'Libérer',
  holdNote: 'L’hôpital décide si une autre personne sort un lot de quarantaine. Un médicament contrôlé l’exige toujours.', close: 'Fermer', holdDone: 'Lot mis à jour.',
  lowNoGrant: 'Votre rôle ne permet pas de lire le rapport de réapprovisionnement du magasin.',
};

export function usePharmacyText(): PharmacyText {
  const { language } = useA11y();
  return language === 'fr' ? fr : en;
}

const CODES: Record<string, [string, string]> = {
  payment_required: ['This patient has not paid for this medicine yet. Send them to the cash desk first, then hand it over. Nothing was handed over.', 'Ce patient n’a pas encore payé ce médicament. Envoyez-le d’abord à la caisse, puis remettez-le. Rien n’a été remis.'],
  payment_price_missing: ['This medicine has no price on the patient’s bill yet, so it cannot be paid. Ask billing to set the price, then the patient pays at the cash desk. Nothing was handed over.', 'Ce médicament n’a pas encore de prix sur la facture du patient : il ne peut pas être payé. Demandez à la facturation de fixer le prix, puis le patient paie à la caisse. Rien n’a été remis.'],
  counselling_waiting: ['The patient must first be told how to take this medicine. Record it under Counselling, then hand it over.', 'Il faut d’abord expliquer au patient comment prendre ce médicament. Notez-le dans Conseils, puis remettez-le.'],
  order_on_hold: ['This prescription is on hold. The hold must be lifted first.', 'Cette ordonnance est en attente. L’attente doit d’abord être levée.'],
  patient_deceased: ['This patient is recorded as deceased. Do not hand anything over.', 'Ce patient est enregistré comme décédé. Ne remettez rien.'],
  partial_reason_required: ['This is less than the prescription. Choose the reason, or prepare the full quantity.', 'C’est moins que l’ordonnance. Choisissez le motif, ou préparez la quantité complète.'],
  release_reason_required: ['A reason is needed. Do this on the pharmacy computer.', 'Un motif est nécessaire. Faites-le sur l’ordinateur de la pharmacie.'],
  recipient_name_required: ['The name of the person who collects is needed.', 'Le nom de la personne qui retire est nécessaire.'],
  witness_not_confirmed: ['The witness must confirm with their own staff ID and PIN. Finish on the pharmacy computer. Nothing was handed over.', 'Le témoin doit confirmer avec son propre identifiant et son code PIN. Terminez sur l’ordinateur de la pharmacie. Rien n’a été remis.'],
  witness_pin_refused: ['The witness could not be confirmed. Finish on the pharmacy computer. Nothing was handed over.', 'Le témoin n’a pas pu être confirmé. Terminez sur l’ordinateur de la pharmacie. Rien n’a été remis.'],
  witness_pin_unavailable: ['The witness cannot be confirmed at the moment. Nothing was handed over. Try again shortly on the pharmacy computer.', 'Le témoin ne peut pas être confirmé pour le moment. Rien n’a été remis. Réessayez sous peu sur l’ordinateur de la pharmacie.'],
  pharmacist_required: ['Only a pharmacist can do this step.', 'Seul un pharmacien peut faire cette étape.'],
  technician_dispensing_off: ['At this hospital only a pharmacist gives medicines.', 'Dans cet hôpital, seul un pharmacien remet les médicaments.'],
  allergy_needs_pharmacist: ['This patient has an allergy on record. A pharmacist must continue. Nothing was released.', 'Une allergie est enregistrée pour ce patient. Un pharmacien doit continuer. Rien n’a été libéré.'],
  allergy_status_unread: ['The patient’s allergies could not be read. Try again shortly, or a pharmacist continues. Nothing was released.', 'Les allergies du patient n’ont pas pu être lues. Réessayez sous peu, ou un pharmacien continue. Rien n’a été libéré.'],
  release_authority_unavailable: ['The prescribing service did not answer. Try again shortly.', 'Le service de prescription n’a pas répondu. Réessayez sous peu.'],
  release_ticket_invalid: ['The release no longer fits this medicine. Cancel the reservation and start again.', 'La libération ne correspond plus à ce médicament. Annulez la réservation et recommencez.'],
  medicine_code_ambiguous: ['Several medicines share this code. Do this on the pharmacy computer.', 'Plusieurs médicaments partagent ce code. Faites-le sur l’ordinateur de la pharmacie.'],
  substitution_on_computer: ['Another medicine was approved in place of this one. Prepare it on the pharmacy computer. Nothing was set aside.', 'Un autre médicament a été approuvé à la place de celui-ci. Préparez-le sur l’ordinateur de la pharmacie. Rien n’a été mis de côté.'],
  invalid_transition: ['This step does not fit the dispense’s current state. Reload.', 'Cette étape ne correspond pas à l’état actuel de la dispensation. Rechargez.'],
  order_not_active: ['This prescription is no longer active.', 'Cette prescription n’est plus active.'],
  batch_recalled: ['This batch was recalled. Do not hand it over. Record it as not handed over under Exceptions, then prepare another batch.', 'Ce lot a été rappelé. Ne le remettez pas. Consignez-le comme non remis dans Exceptions, puis préparez un autre lot.'],
  batch_quarantined: ['This batch is on hold. Do not hand it over until the hold is lifted, or prepare another batch.', 'Ce lot est mis en attente. Ne le remettez pas avant la levée de l’attente, ou préparez un autre lot.'],
  batch_expired: ['This batch has expired. Do not hand it over. Record it as not handed over under Exceptions, then prepare another batch.', 'Ce lot est périmé. Ne le remettez pas. Consignez-le comme non remis dans Exceptions, puis préparez un autre lot.'],
  stop_requested: ['A stop was requested for this prescription. Do not hand over.', 'Un arrêt a été demandé pour cette prescription. Ne remettez pas.'],
  release_authorization_required: ['The release has not been authorized yet.', 'La libération n’a pas encore été autorisée.'],
  release_ticket_required: ['Request the clinical release first.', 'Demandez d’abord la libération clinique.'],
  release_ticket_expired: ['The release ticket expired. Cancel the reservation and start again.', 'Le ticket de libération a expiré. Annulez la réservation et recommencez.'],
  ticket_already_issued: ['A release was already requested for this dispense.', 'Une libération a déjà été demandée pour cette dispensation.'],
  outcome_unknown_use_status_lookup: ['The release outcome is unknown. Use “Check release outcome”.', 'Le résultat de la libération est inconnu. Utilisez « Vérifier le résultat ».'],
  release_outcome_unknown: ['The prescribing service did not answer. Try again shortly.', 'Le service de prescription n’a pas répondu. Réessayez sous peu.'],
  already_handed_over: ['This dispense was already handed over.', 'Cette dispensation a déjà été remise.'],
  witness_required: ['This product needs a witness. Enter the witness before handing over.', 'Ce produit exige un témoin. Indiquez le témoin avant la remise.'],
  release_approver_must_be_independent: ['The person who prepared this medicine cannot check it. A different person must do it.', 'La personne qui a préparé ce médicament ne peut pas le contrôler. Une autre personne doit le faire.'],
  witness_must_be_independent: ['The witness must be a different person from the one handing over.', 'Le témoin doit être une autre personne que celle qui effectue la remise.'],
  handover_quantity_mismatch: ['The quantity handed over must equal the quantity reserved.', 'La quantité remise doit être égale à la quantité réservée.'],
  instructions_acknowledgement_required: ['Confirm that the instructions were given to the recipient.', 'Confirmez que les instructions ont été données au destinataire.'],
  order_review_required: ['The doctor must reassess this prescription first: the patient’s allergies or medicines changed after it was signed. Ask the doctor to open Medication reassessment. Nothing was released.', 'Le médecin doit d’abord réévaluer cette ordonnance : les allergies ou les médicaments du patient ont changé après sa signature. Demandez au médecin d’ouvrir la réévaluation des médicaments. Rien n’a été libéré.'],
  allergy_reason_required: ['This patient has an allergy on record. A pharmacist must write why the medicine can be given (3 letters or more), then continue. Nothing was released.', 'Une allergie est enregistrée pour ce patient. Un pharmacien doit écrire pourquoi le médicament peut être remis (3 lettres ou plus), puis continuer. Rien n’a été libéré.'],
  allergy_unread_not_acknowledged: ['The patient’s allergies could not be read. Ask the patient, then tick “I checked the allergies myself” in Give medicine (Dispensing) on a computer and continue.', 'Les allergies du patient n’ont pas pu être lues. Interrogez le patient, puis cochez « J’ai vérifié les allergies moi-même » dans Remettre le médicament (Dispensation) sur un ordinateur et continuez.'],
  substitute_check_not_acknowledged: ['The changed medicine has a check to read. Open Give medicine (Dispensing) on a computer, read it, tick it and continue.', 'Le médicament changé a un contrôle à lire. Ouvrez Remettre le médicament (Dispensation) sur un ordinateur, lisez-le, cochez-le et continuez.'],
  substitute_check_changed: ['The check of the changed medicine has a new result. Read it again in Give medicine (Dispensing) on a computer, tick it and continue.', 'Le contrôle du médicament changé a un nouveau résultat. Relisez-le dans Remettre le médicament (Dispensation) sur un ordinateur, cochez-le et continuez.'],
  substitute_interaction_contraindicated: ['An interaction on the hospital’s list stops the changed medicine. Choose another medicine or ask the doctor. Nothing was released.', 'Une interaction de la liste de l’hôpital arrête le médicament changé. Choisissez un autre médicament ou demandez au médecin. Rien n’a été libéré.'],
  substitute_override_required: ['The changed medicine has an interaction. Choose the reason to continue in Give medicine (Dispensing) on a computer.', 'Le médicament changé a une interaction. Choisissez le motif pour continuer dans Remettre le médicament (Dispensation) sur un ordinateur.'],
  substitute_override_not_permitted: ['This reason is not on the hospital’s list. Choose another reason.', 'Ce motif n’est pas dans la liste de l’hôpital. Choisissez un autre motif.'],
  substitute_check_unavailable: ['The interaction check of the changed medicine could not be read, so nothing was released. Try again in a moment.', 'Le contrôle des interactions du médicament changé n’a pas pu être lu : rien n’a été libéré. Réessayez dans un instant.'],
  preparation_checks_incomplete: ['Not every preparation check is ticked. Complete all of them.', 'Tous les contrôles de préparation ne sont pas cochés. Complétez-les tous.'],
  preparation_checks_not_configured: ['Preparation checks are not set up. An authorised person must add them under pharmacy settings.', 'Les contrôles de préparation ne sont pas définis. Une personne autorisée doit les ajouter dans les paramètres de la pharmacie.'],
  recipient_checks_not_configured: ['Recipient checks are not set up. An authorised person must add them under pharmacy settings.', 'Les contrôles du destinataire ne sont pas définis. Une personne autorisée doit les ajouter dans les paramètres de la pharmacie.'],
  recipient_check_not_configured: ['That recipient check is not in the hospital’s list.', 'Ce contrôle du destinataire n’est pas dans la liste de l’établissement.'],
  product_control_not_configured: ['Controlled-medicine rules for this product are not set in pharmacy settings.', 'Les règles de médicament contrôlé de ce produit ne sont pas définies dans les paramètres de la pharmacie.'],
  dispense_limit_exceeded: ['This is more than one dispense may hold for this product. Reduce the quantity.', 'C’est plus que le maximum par dispensation pour ce produit. Réduisez la quantité.'],
  order_quantity_exceeded: ['This would dispense more than the prescription allows. Reduce the quantity.', 'Cela dépasserait la quantité prescrite. Réduisez la quantité.'],
  no_eligible_stock: ['No eligible stock (in date, not quarantined or recalled) at this location.', 'Aucun stock admissible (non périmé, ni en quarantaine ni rappelé) à cet emplacement.'],
  fefo_batch_insufficient: ['The earliest-expiring batch does not hold enough. Reserve a smaller quantity.', 'Le lot qui périme en premier n’en contient pas assez. Réservez une quantité moindre.'],
  unit_mismatch: ['The unit does not match the prescription.', 'L’unité ne correspond pas à la prescription.'],
  unit_system_required: ['The prescription has no coded unit; it cannot be dispensed here.', 'La prescription n’a pas d’unité codée ; elle ne peut pas être dispensée ici.'],
  substitution_required: ['A different product needs an approved substitution.', 'Un autre produit exige une substitution approuvée.'],
  invalid_quantity: ['Enter a quantity above zero.', 'Saisissez une quantité supérieure à zéro.'],
  invalid_text: ['A text field is missing, too short or too long.', 'Un champ de texte est manquant, trop court ou trop long.'],
  invalid_code: ['One of the codes is not in the hospital’s list.', 'Un des codes n’est pas dans la liste de l’établissement.'],
  controlled_needs_two_people: ['A controlled medicine always needs a second person.', 'Un médicament contrôlé exige toujours une seconde personne.'],
  approver_must_be_independent: ['The person who quarantined this batch cannot release it. Ask a different authorised person.', 'La personne qui a mis ce lot en quarantaine ne peut pas l’en sortir. Demandez à une autre personne autorisée.'],
  idempotency_collision: ['This request was already used for different content. Reload and try again.', 'Cette demande a déjà servi pour un autre contenu. Rechargez et réessayez.'],
  idempotency_key_required: ['The request was not identified. Try again.', 'La demande n’était pas identifiée. Réessayez.'],
  malformed_request: ['The service refused the request as incomplete.', 'Le service a refusé la demande comme incomplète.'],
  not_found: ['Not found. It may have been completed already.', 'Introuvable. Elle a peut-être déjà été traitée.'],
};

/** A refusal code we know gets its plain words, whatever its status; other 403/503/network answers keep the gateway's wording; unknown codes are shown with the code. */
export function pharmacyError(e: unknown, lang: 'en' | 'fr'): string {
  const code = refusalCode(e), known = code ? CODES[code] : undefined;
  if (known) return known[lang === 'fr' ? 1 : 0];
  if (e instanceof ApiError && (e.status === 403 || e.status === 503 || e.status === 0)) return e.message;
  if (code) {
    return lang === 'fr' ? `Refusé par le service (${code}).` : `Refused by the service (${code}).`;
  }
  return e instanceof Error ? e.message : String(e);
}

const PLACES_AND_CHECKS: Record<string, [string, string]> = {
  PRODUCT_CHECKED: ['Product checked', 'Produit vérifié'], LABEL_CHECKED: ['Label checked', 'Étiquette vérifiée'],
  NAME_CHECKED: ['Name checked', 'Nom vérifié'], BIRTH_DATE_CHECKED: ['Date of birth checked', 'Date de naissance vérifiée'],
  LOW_STOCK: ['Low stock', 'Stock bas'], PATIENT_ASKED_PART: ['Patient asked for part', 'Le patient n’en veut qu’une partie'],
  DOCTOR_CHANGED: ['Doctor changed it', 'Le médecin a changé'], ALLERGY_DOCTOR_ASKED: ['Allergy, doctor asked', 'Allergie, le médecin a demandé'],
  MAIN_SHELVES: ['Main shelves', 'Rayons principaux'], FRIDGE: ['Fridge', 'Réfrigérateur'],
};
/** A check or a storage place as words, the same as on the web (apps/web/lib/clinical/server-message.ts). A place the hospital named itself is shown as written. */
export function codeWord(code: string, lang: 'en' | 'fr'): string {
  const key = code.trim().toUpperCase().replace(/[\s-]+/g, '_').replace(/^SYNTHETIC_/, '');
  if (Object.hasOwn(PLACES_AND_CHECKS, key)) return PLACES_AND_CHECKS[key][lang === 'fr' ? 1 : 0];
  if (!code.includes('_')) return code;
  const words = key.replace(/_+/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
