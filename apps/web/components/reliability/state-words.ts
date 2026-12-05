/** Plain EN/FR words for server state codes on the platform screens (M33, M35, M37–M40).
 *  Display only: the codes sent to and compared with the server are unchanged. Unknown codes are
 *  turned into ordinary words ("DB_RESTORED" -> "Db restored") so no raw underscore code is shown. */
type Lang = "en" | "fr";
const W: Record<string, [string, string]> = {
  OK: ["Within policy", "Conforme"], SUCCEEDED: ["Succeeded", "Réussi"], READY: ["Ready", "Prêt"],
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
export function stateWord(lang: Lang, code: unknown): string {
  if (typeof code !== "string" || !code) return "—";
  const hit = W[code.toUpperCase()];
  if (hit) return hit[lang === "fr" ? 1 : 0];
  const words = code.replace(/[_.\-]+/g, " ").trim().toLowerCase();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "—";
}
