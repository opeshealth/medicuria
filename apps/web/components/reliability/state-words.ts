/** Plain EN/FR words for server state codes on the platform screens (M33, M35, M37–M40).
 *  Display only: the codes sent to and compared with the server are unchanged. Unknown codes are
 *  turned into ordinary words ("DB_RESTORED" -> "Db restored") so no raw underscore code is shown. */
type Lang = "en" | "fr";
const W: Record<string, [string, string]> = {
  // The right asked for on the emergency access forms (break_glass_care_scope_v1).
  "CLINICAL:EMERGENCY-PATIENT-ACCESS": ["Open this patient’s record in an emergency", "Ouvrir le dossier de ce patient en urgence"],
  OK: ["Within policy", "Conforme"], SUCCEEDED: ["Succeeded", "Réussi"], READY: ["Ready", "Prêt"],
  CARE: ["Care", "Soins"], CARE_TEAM: ["Care team", "Équipe de soins"], TEACHING: ["Teaching", "Enseignement"], RESEARCH: ["Research", "Recherche"], CLINICAL_SUMMARY: ["Clinical summary", "Résumé clinique"],
  CONTACT_DETAILS: ["Contact details", "Coordonnées"], CLINICAL_RECORD: ["Clinical record", "Dossier clinique"], LABORATORY_RESULT: ["Laboratory result", "Résultat de laboratoire"], KEEP_THIS_RECORD: ["Keep this record", "Conserver ce dossier"],
  APPROVED: ["Approved", "Approuvé"], VERIFIED: ["Verified", "Vérifié"], HEALTHY: ["Healthy", "En bon état"],
  PASS: ["Passed", "Réussi"], RESOLVED: ["Resolved", "Résolu"], REOPENED: ["Reopened", "Rouvert"],
  QUEUED: ["Waiting to run", "En attente"], REQUESTED: ["Requested", "Demandé"], PENDING: ["Pending", "En attente"],
  RUNNING: ["Running", "En cours"], DRAFT: ["Draft", "Brouillon"], OPEN: ["Open", "Ouvert"], PLANNED: ["Planned", "Planifié"],
  RECORDED: ["Recorded", "Enregistré"], INFO: ["Information", "Information"], DEBUG: ["Detail", "Détail"],
  INCOMPLETE: ["Incomplete", "Incomplet"], STALE: ["Out of date", "Périmé"], DEGRADED: ["Degraded", "Dégradé"],
  WARN: ["Warning", "Avertissement"], ACKNOWLEDGED: ["Acknowledged", "Pris en compte"], MITIGATING: ["Being contained", "Atténuation en cours"],
  MITIGATED: ["Contained", "Atténué"], AUTHORIZED: ["Authorized", "Autorisé"], FENCED: ["Isolated", "Isolé"],
  DB_RESTORED: ["Database restored", "Base restaurée"], OBJECTS_RECONCILED: ["Files reconciled", "Fichiers rapprochés"],
  AUDIT_RECOVERED: ["Audit trail recovered", "Journal d’audit récupéré"], EFFECTS_RECONCILED: ["Effects reconciled", "Effets rapprochés"],
  VALIDATING: ["Being checked", "Vérification en cours"], UNKNOWN: ["Not yet known", "Pas encore connu"],
  FAILED: ["Failed", "Échec"], REJECTED: ["Rejected", "Rejeté"], EXPIRED: ["Expired", "Expiré"], SUSPENDED: ["Suspended", "Suspendu"],
  DOWN: ["Not responding", "Ne répond pas"], FAIL: ["Failed", "Échec"], ERROR: ["Error", "Erreur"],
  VERIFICATION_FAILED: ["Check failed", "Vérification échouée"], ABORTED: ["Stopped", "Arrêté"],
  ACTIVE: ["Active", "Actif"], INACTIVE: ["Inactive", "Inactif"], RETIRED: ["Retired", "Retiré"], REVOKED: ["Withdrawn", "Retiré"],
  CANCELLED: ["Cancelled", "Annulé"], COMPLETED: ["Completed", "Terminé"], DELIVERED: ["Delivered", "Remis"],
  SENT: ["Sent", "Envoyé"], DEAD_LETTER: ["Could not be delivered", "Non distribuable"], RETRY: ["Will retry", "Nouvel essai prévu"],
  SCHEDULED: ["Scheduled", "Planifié"], PROCESSED: ["Processed", "Traité"], RECEIVED: ["Received", "Reçu"],
  INBOUND: ["Incoming", "Entrant"], OUTBOUND: ["Outgoing", "Sortant"], PRIMARY: ["Main server", "Serveur principal"],
  REPLICA: ["Copy server", "Serveur copie"], STREAMING: ["Copying live", "Copie en direct"], CATCHUP: ["Catching up", "Rattrapage"],
};
/** The services and databases in the words of the hospital, for the health and backup pages; the server's own names stay unchanged. */
const PARTS: Record<string, [string, string]> = {
  "clinical": ["Patient care", "Soins aux patients"], "clinical-nutrition-delivery": ["Meal orders to the kitchen", "Régimes transmis à la cuisine"],
  "analytics": ["Reports and figures", "Rapports et chiffres"], "analytics-feed": ["Figures sent to the reports", "Chiffres transmis aux rapports"],
  "audit": ["Activity log", "Journal d’activité"], "audit-relay": ["Activity log transfer", "Transfert du journal d’activité"],
  "cell-lifecycle": ["Hospital set-up", "Mise en place de l’hôpital"], "clinical-content": ["Medicine and code lists", "Listes de médicaments et de codes"],
  "hr-payroll": ["Staff and pay", "Personnel et paie"], "insurance": ["Insurance", "Assurance"],
  "integration-management": ["Partners and devices", "Partenaires et appareils"], "nutrition": ["Kitchen and diets", "Cuisine et régimes"],
  "offline": ["Work without network", "Travail sans réseau"], "offline-sync": ["Work without network", "Travail sans réseau"], "operations": ["Stores, billing and theatre", "Magasin, facturation et bloc"],
  "pharmacy": ["Pharmacy", "Pharmacie"], "portal": ["Patient portal", "Portail des patients"], "privacy": ["Privacy and consent", "Confidentialité et consentement"],
  "programmes": ["Health programmes", "Programmes de santé"], "referrals": ["Referrals", "Références"], "reliability": ["System health", "Santé du système"],
  "scheduling": ["Appointments", "Rendez-vous"], "specialty": ["Specialty care", "Soins spécialisés"], "identity": ["Staff accounts", "Comptes du personnel"],
  "m07-nutrition-delivery": ["Meal orders to the kitchen", "Régimes transmis à la cuisine"], "m13-feed-relay": ["Prescriptions to the pharmacy", "Ordonnances transmises à la pharmacie"],
  "clinical-peer-tokens": ["Keys between the services", "Clés entre les services"], "m37-roster-token": ["Key to the staff roster", "Clé du planning de garde"],
  "staff-signin": ["Staff sign-in", "Connexion du personnel"],
};
const LONG_ID = /[-_ ]?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
/** "clinical-core" or a backup name ending in an identifier: the part of the system in plain words, never the identifier. */
export function partWord(lang: Lang, name: unknown): string {
  const key = String(name ?? "").replace(LONG_ID, "").replace(/-core$/, "").toLowerCase();
  const hit = PARTS[key];
  return hit ? hit[lang === "fr" ? 1 : 0] : stateWord(lang, key);
}
export function stateWord(lang: Lang, code: unknown): string {
  if (typeof code !== "string" || !code) return "—";
  const hit = W[code.toUpperCase()];
  if (hit) return hit[lang === "fr" ? 1 : 0];
  const words = code.replace(/[_.\-]+/g, " ").trim().toLowerCase();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "—";
}
