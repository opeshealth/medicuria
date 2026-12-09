// EN/FR words for the codes the mobile screens show (audit OS-04 / PM-09). The server keeps and validates every code; these
// tables only decide what a person reads. A code missing from a table never reaches the screen as-is:
//  - names (services, care teams, operation and record types, document categories, relationships) fall back to the code
//    read as words, so two unknown entries can still be told apart;
//  - reasons (decline, refusal and queue reasons) fall back to one plain sentence in the screen language.
import type { Locale } from "./i18n.ts";

export type LabelKind = "service" | "team" | "operation" | "record" | "category" | "relationship" | "decline" | "reason";
type Table = Record<string, readonly [en: string, fr: string]>;

/** Care services and teams. Facilities configure their own codes; common specialty codes are named here. */
const CARE: Table = {
 GENERAL_MEDICINE: ["General medicine", "Médecine générale"], GENERAL_PRACTICE: ["General practice", "Médecine générale"],
 INTERNAL_MEDICINE: ["Internal medicine", "Médecine interne"], FAMILY_MEDICINE: ["Family medicine", "Médecine de famille"],
 CARDIOLOGY: ["Cardiology", "Cardiologie"], DERMATOLOGY: ["Dermatology", "Dermatologie"], DIABETES: ["Diabetes", "Diabétologie"],
 DIABETOLOGY: ["Diabetes", "Diabétologie"], ENDOCRINOLOGY: ["Endocrinology", "Endocrinologie"], GASTROENTEROLOGY: ["Gastroenterology", "Gastro-entérologie"],
 NEUROLOGY: ["Neurology", "Neurologie"], NEPHROLOGY: ["Nephrology", "Néphrologie"], PULMONOLOGY: ["Respiratory medicine", "Pneumologie"],
 RESPIRATORY: ["Respiratory medicine", "Pneumologie"], ONCOLOGY: ["Oncology", "Oncologie"], HAEMATOLOGY: ["Haematology", "Hématologie"],
 HEMATOLOGY: ["Haematology", "Hématologie"], RHEUMATOLOGY: ["Rheumatology", "Rhumatologie"], INFECTIOUS_DISEASES: ["Infectious diseases", "Maladies infectieuses"],
 PAEDIATRICS: ["Paediatrics", "Pédiatrie"], PEDIATRICS: ["Paediatrics", "Pédiatrie"], OBSTETRICS: ["Obstetrics", "Obstétrique"],
 GYNAECOLOGY: ["Gynaecology", "Gynécologie"], GYNECOLOGY: ["Gynaecology", "Gynécologie"], OBSTETRICS_GYNAECOLOGY: ["Obstetrics and gynaecology", "Gynécologie-obstétrique"],
 MATERNITY: ["Maternity", "Maternité"], ANTENATAL: ["Antenatal care", "Consultation prénatale"], SURGERY: ["Surgery", "Chirurgie"],
 GENERAL_SURGERY: ["General surgery", "Chirurgie générale"], ORTHOPAEDICS: ["Orthopaedics", "Orthopédie"], ORTHOPEDICS: ["Orthopaedics", "Orthopédie"],
 UROLOGY: ["Urology", "Urologie"], OPHTHALMOLOGY: ["Ophthalmology", "Ophtalmologie"], ENT: ["Ear, nose and throat", "ORL"],
 DENTISTRY: ["Dentistry", "Dentisterie"], DENTAL: ["Dental care", "Soins dentaires"], PSYCHIATRY: ["Psychiatry", "Psychiatrie"],
 MENTAL_HEALTH: ["Mental health", "Santé mentale"], PHYSIOTHERAPY: ["Physiotherapy", "Kinésithérapie"], NUTRITION: ["Nutrition", "Nutrition"],
 RADIOLOGY: ["Imaging", "Imagerie médicale"], IMAGING: ["Imaging", "Imagerie médicale"], LABORATORY: ["Laboratory", "Laboratoire"],
 PHARMACY: ["Pharmacy", "Pharmacie"], NURSING: ["Nursing", "Soins infirmiers"], VACCINATION: ["Vaccination", "Vaccination"],
 IMMUNISATION: ["Vaccination", "Vaccination"], EMERGENCY: ["Emergency", "Urgences"], OUTPATIENTS: ["Outpatient clinic", "Consultations externes"],
 BILLING: ["Billing", "Facturation"], RECEPTION: ["Reception", "Accueil"], RECORDS: ["Medical records", "Dossiers médicaux"]
};

/** Offline change types and record types used by the M38 contracts. */
const OPERATION: Table = {
 "note.add": ["Add a note", "Ajouter une note"], "vitals.add": ["Record vital signs", "Saisir les constantes"],
 "meds.give": ["Record a medicine given", "Enregistrer une administration"], "med.order": ["Medicine order", "Prescription de médicament"],
 "surgery.plan": ["Surgery plan", "Plan opératoire"], ATTENDANCE_CLOCK_IN: ["Clock in", "Pointage d’arrivée"], ATTENDANCE_CLOCK_OUT: ["Clock out", "Pointage de départ"]
};
const RECORD: Table = {
 note: ["Note", "Note"], NOTE: ["Note", "Note"], MESSAGE: ["Message", "Message"], DOCUMENT: ["Document", "Document"], TEMPLATE: ["Template", "Modèle"],
 ASSET: ["Equipment", "Équipement"], WORK_ORDER: ["Work order", "Ordre de travail"], VEHICLE: ["Vehicle", "Véhicule"], TRIP: ["Trip", "Trajet"],
 SUPPLIER: ["Supplier", "Fournisseur"], STOCK_ITEM: ["Stock item", "Article de stock"], REQUISITION: ["Requisition", "Demande d’approvisionnement"],
 CONFIGURATION: ["Configuration", "Configuration"], RETENTION_CODE: ["Retention rule", "Règle de conservation"]
};
const CATEGORY: Table = {
 LAB_RESULT: ["Laboratory result", "Résultat de laboratoire"], LABORATORY: ["Laboratory result", "Résultat de laboratoire"], IMAGING: ["Imaging report", "Compte rendu d’imagerie"],
 DISCHARGE_SUMMARY: ["Discharge summary", "Compte rendu de sortie"], LETTER: ["Letter", "Courrier"], PRESCRIPTION: ["Prescription", "Ordonnance"],
 VACCINATION: ["Vaccination record", "Carnet de vaccination"], IMMUNIZATION: ["Vaccination record", "Carnet de vaccination"], CONSULTATION: ["Consultation report", "Compte rendu de consultation"],
 REFERRAL: ["Referral", "Lettre d’orientation"], CERTIFICATE: ["Certificate", "Certificat"], INVOICE: ["Invoice", "Facture"]
};
const RELATIONSHIP: Table = {
 PARENT: ["Parent", "Parent"], MOTHER: ["Mother", "Mère"], FATHER: ["Father", "Père"], CHILD: ["Child", "Enfant"], GUARDIAN: ["Guardian", "Tuteur"],
 LEGAL_GUARDIAN: ["Legal guardian", "Tuteur légal"], SPOUSE: ["Spouse", "Conjoint"], PARTNER: ["Partner", "Partenaire"], SIBLING: ["Sibling", "Frère ou sœur"],
 CARER: ["Carer", "Aidant"], CAREGIVER: ["Carer", "Aidant"], DEPENDANT: ["Dependant", "Personne à charge"], DEPENDENT: ["Dependant", "Personne à charge"]
};
/** Why the hospital declined an appointment request. */
const DECLINE: Table = {
 NO_CAPACITY: ["No appointment is available in that period.", "Aucun rendez-vous n’est disponible sur cette période."],
 NO_SLOTS: ["No appointment is available in that period.", "Aucun rendez-vous n’est disponible sur cette période."],
 SERVICE_UNAVAILABLE: ["This service is not available at the moment.", "Ce service n’est pas disponible pour le moment."],
 REFERRAL_REQUIRED: ["A referral is needed for this service.", "Une lettre d’orientation est nécessaire pour ce service."],
 DUPLICATE_REQUEST: ["You already have a request for this service.", "Vous avez déjà une demande pour ce service."],
 DUPLICATE: ["You already have a request for this service.", "Vous avez déjà une demande pour ce service."],
 WRONG_SERVICE: ["This request belongs to another service. Contact the hospital.", "Cette demande relève d’un autre service. Contactez l’hôpital."],
 PATIENT_REQUEST: ["Declined at your request.", "Refusée à votre demande."], CLINICIAN_UNAVAILABLE: ["The clinician is not available.", "Le praticien n’est pas disponible."],
 CONTACT_HOSPITAL: ["Contact the hospital about this request.", "Contactez l’hôpital au sujet de cette demande."], OTHER: ["Contact the hospital for the reason.", "Contactez l’hôpital pour connaître le motif."]
};
/** Refusal and queue reasons from the offline runtime (packages/offline-device-sdk) and the offline service. */
const REASON: Table = {
 command_expired: ["Expired before it could be sent.", "Expirée avant l’envoi."], store_locked: ["The phone is locked. Sign in again.", "Le téléphone est verrouillé. Reconnectez-vous."],
 no_session: ["You are not signed in.", "Vous n’êtes pas connecté."], session_expired: ["Your session ended. Sign in again.", "Votre session est terminée. Reconnectez-vous."],
 session_not_valid: ["Your session is not valid. Sign in again.", "Votre session n’est pas valide. Reconnectez-vous."],
 device_revoked: ["This device was revoked.", "Cet appareil a été révoqué."], device_not_active: ["This device is not active.", "Cet appareil n’est pas actif."],
 device_not_enrolled: ["This device is not enrolled.", "Cet appareil n’est pas inscrit."], device_user_mismatch: ["This device is enrolled for another person.", "Cet appareil est inscrit pour une autre personne."],
 device_session_expired: ["The device session expired. Sign in again.", "La session de l’appareil a expiré. Reconnectez-vous."],
 operation_not_offline: ["This change type is not approved for offline use.", "Ce type de modification n’est pas approuvé pour l’usage hors ligne."],
 no_offline_contract: ["This change type is not approved for offline use.", "Ce type de modification n’est pas approuvé pour l’usage hors ligne."],
 contracts_not_loaded: ["Offline rules are not loaded yet. Sync first.", "Les règles hors ligne ne sont pas encore chargées. Synchronisez d’abord."],
 record_frozen: ["This record is frozen and cannot be changed.", "Ce dossier est gelé et ne peut pas être modifié."],
 record_type_mismatch: ["The record does not match this change type.", "Le dossier ne correspond pas à ce type de modification."],
 stale_epoch: ["The record changed hands since it was loaded. Sync and try again.", "Le dossier a changé de propriétaire depuis son chargement. Synchronisez et réessayez."],
 epoch_changed: ["The record changed hands since it was loaded. Sync and try again.", "Le dossier a changé de propriétaire depuis son chargement. Synchronisez et réessayez."],
 cross_scope_denied: ["This record belongs to another facility.", "Ce dossier appartient à un autre établissement."],
 payload_too_large: ["The change is too large.", "La modification est trop volumineuse."], request_too_large: ["The change is too large.", "La modification est trop volumineuse."],
 queue_entries_quota: ["The offline queue is full. Sync before adding more.", "La file hors ligne est pleine. Synchronisez avant d’en ajouter."],
 queue_bytes_quota: ["The offline queue is full. Sync before adding more.", "La file hors ligne est pleine. Synchronisez avant d’en ajouter."],
 lifetime_exceeds_contract: ["The change would stay on the phone longer than allowed.", "La modification resterait sur le téléphone plus longtemps qu’autorisé."],
 invalid_fields: ["A field is not accepted for this change type.", "Un champ n’est pas accepté pour ce type de modification."],
 invalid_payload: ["The value is not accepted.", "La valeur n’est pas acceptée."], invalid_operation: ["This change type is not accepted.", "Ce type de modification n’est pas accepté."],
 invalid_record_type: ["This record type is not accepted.", "Ce type de dossier n’est pas accepté."], invalid_record_key: ["This record is not accepted.", "Ce dossier n’est pas accepté."],
 invalid_base_version: ["The record version is not valid. Sync and try again.", "La version du dossier n’est pas valide. Synchronisez et réessayez."],
 invalid_base_epoch: ["The record version is not valid. Sync and try again.", "La version du dossier n’est pas valide. Synchronisez et réessayez."],
 safety_gate_required: ["A safety check is needed in the web console.", "Une vérification de sécurité est nécessaire dans la console web."],
 reason_required: ["A reason is required.", "Un motif est obligatoire."], idempotency_collision: ["Already sent with different content.", "Déjà envoyée avec un contenu différent."],
 crypto_unavailable: ["Secure storage on this phone is not available.", "Le stockage sécurisé de ce téléphone n’est pas disponible."],
 storage_unavailable: ["Storage on this phone is not available.", "Le stockage de ce téléphone n’est pas disponible."],
 secure_storage_unavailable: ["Secure storage on this phone is not available.", "Le stockage sécurisé de ce téléphone n’est pas disponible."],
 api_unavailable: ["The hospital service is not answering.", "Le service de l’hôpital ne répond pas."], network: ["No connection to the hospital.", "Pas de connexion avec l’hôpital."],
 busy: ["Another change is being saved. Try again.", "Une autre modification est en cours d’enregistrement. Réessayez."],
 retry_budget_spent: ["Sending stopped after several attempts.", "L’envoi s’est arrêté après plusieurs tentatives."],
 sync_suspended: ["Synchronization stopped.", "La synchronisation est arrêtée."], erase_pending: ["Local data is being erased.", "Les données locales sont en cours d’effacement."],
 grant_expired: ["The access grant has expired.", "L’autorisation d’accès a expiré."], forbidden: ["Your role does not allow this.", "Votre rôle ne le permet pas."],
 conflict: ["Conflict. It needs review in the web console.", "Conflit. Un examen est nécessaire dans la console web."]
};
const TABLES: Record<LabelKind, Table> = { service: CARE, team: CARE, operation: OPERATION, record: RECORD, category: CATEGORY, relationship: RELATIONSHIP, decline: DECLINE, reason: REASON };
const UNKNOWN_REASON: Record<Locale, string> = { en: "No further detail was given. Contact the hospital if you need the reason.", fr: "Aucun détail n’a été donné. Contactez l’hôpital si vous avez besoin du motif." };
const isReason = (k: LabelKind) => k === "decline" || k === "reason";

/** "GENERAL_MEDICINE" or "note.add" read as words; "—" for nothing. Used only when no label exists. */
export function codeWords(code: unknown): string {
 const w = String(code ?? "").replace(/[._-]+/g, " ").trim().toLowerCase();
 return w ? w.charAt(0).toUpperCase() + w.slice(1) : "—";
}

/** The EN/FR label of a code. Lookup is exact, then case-insensitive. Unknown names read as words; unknown reasons read
 * as a plain sentence, never the code. */
export function codeLabel(kind: LabelKind, code: unknown, locale: Locale): string {
 const raw = typeof code === "string" ? code.trim() : "";
 if (!raw) return isReason(kind) ? UNKNOWN_REASON[locale] : "—";
 const table = TABLES[kind];
 const hit = table[raw] ?? table[raw.toUpperCase()] ?? table[raw.toLowerCase()];
 if (hit) return hit[locale === "fr" ? 1 : 0];
 return isReason(kind) ? UNKNOWN_REASON[locale] : codeWords(raw);
}
