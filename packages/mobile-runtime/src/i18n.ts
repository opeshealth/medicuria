// Mobile-only strings, EN and FR. Patient portal wording is reused from the web dictionary (apps/web/lib/patient-portal/patient-i18n.ts), not duplicated.
export type Locale = "en" | "fr";

export const dict = {
 en: {
  syntheticOnly: "Test build connected to a synthetic stack. Not for real patient data.",
  signIn: "Sign in", signOut: "Sign out", signedInPortal: "Signed in.", signingIn: "Opening secure sign-in", checkActivation: "Check activation", retry: "Try again", refresh: "Refresh", loading: "Loading",
  status: {
   NOT_CONFIGURED: "This build has no sign-in configuration, so it stays locked.",
   SIGNED_OUT: "Sign in with your organization account to continue.",
   SIGNING_IN: "Complete sign-in in the browser.",
   ENROLLING: "Checking this device with the server.",
   AWAITING_VERIFICATION: "This device is registered but not active. A second authorized person must verify it.",
   NOT_ENROLLED: "This device is not enrolled for offline use.",
   READY: "Signed in and device active.",
   DEVICE_REVOKED: "This device was revoked. Local offline data was destroyed. Enroll the device again."
  },
  codeLabel: "One-time verification code", codeHelp: "Give this code to a different authorized person. They enter it in the web device console. It is shown only once.", codeExpires: "Expires", codeGone: "The code was shown when the device was registered. If it was lost or expired, request a new one in the web device console.",
  errorPrefix: "Reason", deviceId: "Device",
  errors: {
   signin_cancelled: "Sign-in was cancelled.", browser_unavailable: "The secure sign-in page could not be opened.", session_expired: "Your session ended. Sign in again.", no_session: "You are not signed in.",
   issuer_not_secure: "The sign-in service address is not secure, so sign-in is blocked.", issuer_unavailable: "The sign-in service cannot be reached.", issuer_mismatch: "The sign-in service did not identify itself correctly, so sign-in is blocked.",
   callback_invalid: "The answer from the sign-in page was not valid.", state_mismatch: "The sign-in answer did not match this request, so it was refused.", signin_refused: "Sign-in was refused.",
   token_unavailable: "The sign-in service did not give access to this service.", token_malformed: "The sign-in answer could not be read.", token_wrong_audience: "The access given is for another service.", token_expired: "The access given has already expired.",
   offline_not_entitled: "Your role does not include offline use on this device.", device_bound_to_other_user: "This device is enrolled for another person. It cannot be used with your account.",
   secure_storage_unavailable: "Secure storage on this device is not available.", device_registration_not_permitted: "Your role cannot register this device.", device_read_not_permitted: "Your role cannot check this device.",
   device_revoked: "This device was revoked.", device_not_found: "This device is no longer known to the hospital.", device_user_mismatch: "This device is enrolled for another person.",
   device_not_active: "This device is not active.", device_renewal_not_permitted: "Your role cannot renew this device session.", erase_incomplete: "Local data could not be fully erased. Contact support.",
   offline_runtime_unavailable: "Offline storage could not be started on this device.", offline_not_used: "This app does not keep health data on the phone for offline use.", network: "No connection to the hospital.", unavailable: "The hospital service is not answering."
  } as Record<string, string>,
  errorOther: "Something went wrong. Support code",
  nav: { S01: "Status", S02: "Pending", S03: "Conflicts", S04: "Transfers", S05: "History" },
  availability: "Local availability", ownerCell: "Owner cell", lastSync: "Last successful sync", never: "Never", limits: "Queue limit", referenceData: "Reference data loaded", noReference: "Not loaded. No offline change can be created.", syncNow: "Sync now", inspect: "Inspect pending changes",
  indicator: { NO_IDENTITY: "Not signed in", UNAVAILABLE: "Secure storage unavailable", LOCKED: "Locked", READY: "Ready", SYNCING: "Synchronizing", OFFLINE: "Offline", RETRY_LATER: "Will retry automatically", SUSPENDED: "Synchronization stopped", WIPED: "Local data erased" },
  counts: { queued: "On this device, not sent", submitted: "Sending", pendingDomain: "Received, not yet confirmed", applied: "Confirmed by the clinical system", duplicate: "Already received", conflicted: "Conflicts", denied: "Rejected", expired: "Expired" },
  state: {
   QUEUED: "On this device only. Not saved centrally.",
   SUBMITTED: "Being sent. The outcome is not known yet.",
   PENDING_DOMAIN: "Received by the server. The clinical system has not confirmed it, so do not treat it as saved.",
   APPLIED: "Confirmed by the clinical system.",
   DUPLICATE: "Already received. This is not a confirmation that it was applied.",
   CONFLICTED: "Conflict. It needs review.",
   DENIED: "Rejected.",
   EXPIRED: "Expired before it could be sent."
  },
  queueEmpty: "No pending changes.", record: "Record", action: "Action", localTime: "Created on device", idempotency: "Reference", state_: "Status", reason: "Reason", attempts: "Attempts", open: "Open", close: "Close",
  newChange: "New offline change", noOperations: "No change type is approved for offline use on this device.", operation: "Change type", chooseRecord: "Record", noRecords: "No authoritative record is available for this change type.", noRecordsYet: "No record for this change type has been found yet. Show more to continue.", showMore: "Show more", field: "Field name", value: "Value", queue: "Keep on device", queued: "Kept on this device. It is not saved centrally yet.", refused: "Not kept",
  readOnly: "Read-only on mobile. Decisions are made in the web console by an authorized reviewer.", noPermission: "Your role cannot view this list.", listEmpty: "Nothing to show.", unavailable: "Could not load this list.",
  conflictKind: "Kind", version: "Version", epoch: "Ownership epoch", headVersion: "Authoritative version", frozen: "Frozen",
  transferFrom: "Source", transferTo: "Destination", outcome: "Outcome", reviewer: "Reviewer", finalVersion: "Final version", evidence: "Evidence",
  patientNav: { S01: "Home", S02: "Records", S03: "Book", S04: "Visits", S05: "Messages", S06: "Write", S07: "Proxy", S08: "Bills", S09: "Settings" },
  identityBlocked: "Sign-in worked, but the hospital has not verified a patient identity for this account, so no health information can be shown.",
  moduleBlocked: "The patient portal is switched off for this hospital until its independent review is complete. No health information can be shown.",
  proxyManaged: "Proxy access is requested and revoked with hospital staff, who check the relationship evidence. Each request you make here is re-checked against the current grant and its expiry.",
  proxySubject: "Patient reference of the person you are acting for", proxyClear: "Act for myself", proxyInvalid: "Enter a valid patient reference.",
  paymentNote: "Started payments are confirmed by the billing authority. A payment is not complete until it appears here as confirmed.", appointmentId: "Appointment"
 },
 fr: {
  syntheticOnly: "Version de test connectée à un environnement synthétique. Ne pas utiliser avec de vraies données patient.",
  signIn: "Se connecter", signOut: "Se déconnecter", signedInPortal: "Connecté.", signingIn: "Ouverture de la connexion sécurisée", checkActivation: "Vérifier l’activation", retry: "Réessayer", refresh: "Actualiser", loading: "Chargement",
  status: {
   NOT_CONFIGURED: "Cette version n’a pas de configuration de connexion ; elle reste verrouillée.",
   SIGNED_OUT: "Connectez-vous avec le compte de votre organisation pour continuer.",
   SIGNING_IN: "Terminez la connexion dans le navigateur.",
   ENROLLING: "Vérification de cet appareil auprès du serveur.",
   AWAITING_VERIFICATION: "Cet appareil est enregistré mais inactif. Une seconde personne autorisée doit le vérifier.",
   NOT_ENROLLED: "Cet appareil n’est pas inscrit pour l’usage hors ligne.",
   READY: "Connecté et appareil actif.",
   DEVICE_REVOKED: "Cet appareil a été révoqué. Les données locales ont été détruites. Réinscrivez l’appareil."
  },
  codeLabel: "Code de vérification à usage unique", codeHelp: "Remettez ce code à une autre personne autorisée. Elle le saisit dans la console web des appareils. Il n’est affiché qu’une seule fois.", codeExpires: "Expire le", codeGone: "Le code a été affiché lors de l’enregistrement de l’appareil. S’il est perdu ou expiré, demandez-en un nouveau dans la console web des appareils.",
  errorPrefix: "Motif", deviceId: "Appareil",
  errors: {
   signin_cancelled: "La connexion a été annulée.", browser_unavailable: "La page de connexion sécurisée n’a pas pu s’ouvrir.", session_expired: "Votre session est terminée. Reconnectez-vous.", no_session: "Vous n’êtes pas connecté.",
   issuer_not_secure: "L’adresse du service de connexion n’est pas sécurisée : la connexion est bloquée.", issuer_unavailable: "Le service de connexion est injoignable.", issuer_mismatch: "Le service de connexion ne s’est pas identifié correctement : la connexion est bloquée.",
   callback_invalid: "La réponse de la page de connexion n’est pas valide.", state_mismatch: "La réponse de connexion ne correspond pas à cette demande : elle a été refusée.", signin_refused: "La connexion a été refusée.",
   token_unavailable: "Le service de connexion n’a pas donné accès à ce service.", token_malformed: "La réponse de connexion n’a pas pu être lue.", token_wrong_audience: "L’accès donné concerne un autre service.", token_expired: "L’accès donné a déjà expiré.",
   offline_not_entitled: "Votre rôle n’inclut pas l’usage hors ligne sur cet appareil.", device_bound_to_other_user: "Cet appareil est inscrit pour une autre personne. Il ne peut pas être utilisé avec votre compte.",
   secure_storage_unavailable: "Le stockage sécurisé de cet appareil n’est pas disponible.", device_registration_not_permitted: "Votre rôle ne peut pas inscrire cet appareil.", device_read_not_permitted: "Votre rôle ne peut pas vérifier cet appareil.",
   device_revoked: "Cet appareil a été révoqué.", device_not_found: "Cet appareil n’est plus connu de l’hôpital.", device_user_mismatch: "Cet appareil est inscrit pour une autre personne.",
   device_not_active: "Cet appareil n’est pas actif.", device_renewal_not_permitted: "Votre rôle ne peut pas renouveler la session de cet appareil.", erase_incomplete: "Les données locales n’ont pas pu être entièrement effacées. Contactez l’assistance.",
   offline_runtime_unavailable: "Le stockage hors ligne n’a pas pu démarrer sur cet appareil.", offline_not_used: "Cette application ne conserve pas de données de santé sur le téléphone pour l’usage hors ligne.", network: "Pas de connexion avec l’hôpital.", unavailable: "Le service de l’hôpital ne répond pas."
  } as Record<string, string>,
  errorOther: "Un problème est survenu. Code d’assistance",
  nav: { S01: "État", S02: "En attente", S03: "Conflits", S04: "Transferts", S05: "Historique" },
  availability: "Disponibilité locale", ownerCell: "Cellule propriétaire", lastSync: "Dernière synchronisation réussie", never: "Jamais", limits: "Limite de la file", referenceData: "Données de référence chargées", noReference: "Non chargées. Aucune modification hors ligne n’est possible.", syncNow: "Synchroniser", inspect: "Voir les modifications en attente",
  indicator: { NO_IDENTITY: "Non connecté", UNAVAILABLE: "Stockage sécurisé indisponible", LOCKED: "Verrouillé", READY: "Prêt", SYNCING: "Synchronisation en cours", OFFLINE: "Hors ligne", RETRY_LATER: "Nouvelle tentative automatique", SUSPENDED: "Synchronisation arrêtée", WIPED: "Données locales effacées" },
  counts: { queued: "Sur cet appareil, non envoyées", submitted: "Envoi en cours", pendingDomain: "Reçues, pas encore confirmées", applied: "Confirmées par le système clinique", duplicate: "Déjà reçues", conflicted: "Conflits", denied: "Rejetées", expired: "Expirées" },
  state: {
   QUEUED: "Sur cet appareil uniquement. Non enregistrée centralement.",
   SUBMITTED: "Envoi en cours. Le résultat n’est pas encore connu.",
   PENDING_DOMAIN: "Reçue par le serveur. Le système clinique ne l’a pas confirmée : ne la considérez pas comme enregistrée.",
   APPLIED: "Confirmée par le système clinique.",
   DUPLICATE: "Déjà reçue. Cela ne confirme pas qu’elle a été appliquée.",
   CONFLICTED: "Conflit. Un examen est nécessaire.",
   DENIED: "Rejetée.",
   EXPIRED: "Expirée avant l’envoi."
  },
  queueEmpty: "Aucune modification en attente.", record: "Dossier", action: "Action", localTime: "Créée sur l’appareil", idempotency: "Référence", state_: "État", reason: "Motif", attempts: "Tentatives", open: "Ouvrir", close: "Fermer",
  newChange: "Nouvelle modification hors ligne", noOperations: "Aucun type de modification n’est approuvé pour l’usage hors ligne sur cet appareil.", operation: "Type de modification", chooseRecord: "Dossier", noRecords: "Aucun dossier de référence n’est disponible pour ce type de modification.", noRecordsYet: "Aucun dossier trouvé pour l’instant pour ce type de modification. Affichez la suite pour continuer.", showMore: "Afficher plus", field: "Nom du champ", value: "Valeur", queue: "Conserver sur l’appareil", queued: "Conservée sur cet appareil. Elle n’est pas encore enregistrée centralement.", refused: "Non conservée",
  readOnly: "Lecture seule sur mobile. Les décisions sont prises dans la console web par un réviseur autorisé.", noPermission: "Votre rôle ne permet pas de voir cette liste.", listEmpty: "Rien à afficher.", unavailable: "Impossible de charger cette liste.",
  conflictKind: "Type", version: "Version", epoch: "Époque de propriété", headVersion: "Version de référence", frozen: "Gelé",
  transferFrom: "Source", transferTo: "Destination", outcome: "Résultat", reviewer: "Réviseur", finalVersion: "Version finale", evidence: "Preuve",
  patientNav: { S01: "Accueil", S02: "Dossier", S03: "Réserver", S04: "Visites", S05: "Messages", S06: "Écrire", S07: "Mandat", S08: "Factures", S09: "Réglages" },
  identityBlocked: "La connexion a réussi, mais l’hôpital n’a pas vérifié d’identité de patient pour ce compte ; aucune information de santé ne peut être affichée.",
  moduleBlocked: "Le portail patient est désactivé pour cet hôpital jusqu’à la fin de son examen indépendant. Aucune information de santé ne peut être affichée.",
  proxyManaged: "L’accès par mandat est demandé et révoqué auprès du personnel de l’hôpital, qui vérifie les preuves du lien. Chaque demande faite ici est revérifiée selon le mandat en cours et son expiration.",
  proxySubject: "Référence patient de la personne que vous représentez", proxyClear: "Agir pour moi-même", proxyInvalid: "Saisissez une référence patient valide.",
  paymentNote: "Les paiements commencés sont confirmés par l’autorité de facturation. Un paiement n’est terminé que lorsqu’il apparaît ici comme confirmé.", appointmentId: "Rendez-vous"
 }
} as const;
export type Dict = (typeof dict)[Locale];
