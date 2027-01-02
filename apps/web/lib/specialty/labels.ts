/** EN/FR display text for the state and refusal codes M17 already returns. Display only:
 * no code is added, no decision is made here, and an unknown code is shown as it is, never hidden. */
import {LOST_CODE} from "../answer-lost.ts";
import {answerLostText} from "../clinical/server-message.ts";
import {PAYMENT_REFUSALS} from "../payment-state.ts";
export type Locale="en"|"fr";
type Pair={en:string;fr:string};
const p=(en:string,fr:string):Pair=>({en,fr});
/** Episode, follow-up and configuration states of V100/V101. Package and pathway PROPOSED share one label. */
export const STATUS_LABELS:Record<string,Pair>={
 REGISTERED:p("Registered","Inscrit"),ASSESSED:p("Assessed","Évalué"),TREATMENT_FOLLOWUP:p("Treatment and follow-up","Traitement et suivi"),
 CLOSED:p("Closed","Clôturé"),CANCELLED:p("Cancelled","Annulé"),
 SCHEDULED:p("Scheduled","Planifié"),COMPLETED:p("Completed","Réalisé"),MISSED:p("Missed","Manqué"),
 PROPOSED:p("Proposed","Proposé"),ACTIVE:p("Active","Actif"),SUSPENDED:p("Suspended","Suspendu"),
 APPROVED:p("Approved","Approuvé"),RETIRED:p("Retired","Retiré")
};
export function statusLabel(status:string|null|undefined,lang:Locale):string{
 if(!status)return "—";
 return Object.hasOwn(STATUS_LABELS,status)?STATUS_LABELS[status][lang]:status;
}
/** Every refusal code of specialty-core (SpecialtyStore, SpecialtyApplication), the M17 proxy route and the browser client. */
export const REFUSAL_LABELS:Record<string,Pair>={
 already_linked:p("This record is already linked to the episode.","Ce dossier est déjà lié à l'épisode."),
 payment_required:p(...PAYMENT_REFUSALS.payment_required),
 payment_price_missing:p(...PAYMENT_REFUSALS.payment_price_missing),
 payment_first_off:p("This hospital does not ask for the payment first. Record the session directly.","Cet hôpital ne demande pas le paiement d'abord. Notez directement la séance."),
 session_already_planned:p("The patient's session is already on the bill.","La séance du patient est déjà sur la facture."),
 session_not_planned:p("No session is waiting for this patient.","Aucune séance n'est en attente pour ce patient."),
 invalid_payment_reason:p("Write a reason of 3 to 500 characters.","Écrivez un motif de 3 à 500 caractères."),
 closure_reason_not_configured:p("This closure reason is not configured or not active.","Ce motif de clôture n'est pas configuré ou n'est pas actif."),
 content_too_large:p("The text is too long to be saved.","Le texte est trop long pour être enregistré."),
 db_role_denied:p("The specialty service is not correctly installed. Nothing was saved.","Le service de spécialité n'est pas correctement installé. Rien n'a été enregistré."),
 duplicate_configuration:p("This configuration already exists.","Cette configuration existe déjà."),
 followup_before_episode:p("The follow-up date is before the start of the episode.","La date de suivi précède le début de l'épisode."),
 grant_denied:p("Your access grant does not allow this.","Votre habilitation ne le permet pas."),
 grant_expired:p("Your access grant has expired. Sign in again.","Votre habilitation a expiré. Reconnectez-vous."),
 idempotency_collision:p("This request was already sent with different content. Nothing was changed.","Cette demande a déjà été envoyée avec un contenu différent. Rien n'a été modifié."),
 idempotency_key_required:p("The request could not be identified. Nothing was saved.","La demande n'a pas pu être identifiée. Rien n'a été enregistré."),
 identity_denied:p("Your identity could not be confirmed. Sign in again.","Votre identité n'a pas pu être confirmée. Reconnectez-vous."),
 independent_approver_required:p("A second person must approve this. You cannot approve your own proposal.","Une seconde personne doit approuver. Vous ne pouvez pas approuver votre propre proposition."),
 invalid_action:p("This action is not available.","Cette action n'est pas disponible."),
 invalid_code:p("A code is not in the expected format.","Un code n'a pas le format attendu."),
 invalid_episode:p("The episode details are not valid.","Les informations de l'épisode ne sont pas valides."),
 invalid_limit:p("The list size is not valid.","La taille de la liste n'est pas valide."),
 invalid_link:p("This link is not valid.","Ce lien n'est pas valide."),
 invalid_package:p("This package is not installed.","Ce programme n'est pas installé."),
 invalid_request:p("Some values are missing or not valid.","Certaines valeurs sont manquantes ou non valides."),
 invalid_status:p("This state filter is not valid.","Ce filtre d'état n'est pas valide."),
 invalid_transfer:p("The transfer facility is not valid.","L'établissement de transfert n'est pas valide."),
 invalid_transition:p("The episode is not in a state that allows this.","L'état de l'épisode ne permet pas cette action."),
 invalid_version:p("The record version is not valid.","La version du dossier n'est pas valide."),
 not_found:p("This record was not found, or your job does not open it.","Ce dossier est introuvable, ou votre poste ne permet pas de l’ouvrir."),
 open_followups:p("Follow-ups are still scheduled. Resolve them before closing.","Des suivis sont encore planifiés. Traitez-les avant de clôturer."),
 package_not_activated:p("This package is not active at this facility.","Ce programme n'est pas actif dans cet établissement."),
 pathway_not_approved:p("This pathway is not approved.","Ce parcours n'est pas approuvé."),
 patient_identity_unverified:p("Patient identity could not be verified by the identity service.","L'identité du patient n'a pas pu être vérifiée par le service d'identité."),
 permission_denied:p("Your role does not allow this action.","Votre rôle ne permet pas cette action."),
 record_owner_unverified:p("The owning service has not confirmed this record for this patient and episode.","Le service responsable n'a pas confirmé ce dossier pour ce patient et cet épisode."),
 referral_already_used:p("This referral already belongs to another specialty episode.","Cette référence appartient déjà à un autre épisode de spécialité."),
 stale_version:p("The record changed since you opened it. Reload it and check before trying again.","Le dossier a changé depuis son ouverture. Rechargez-le et vérifiez avant de réessayer."),
 malformed_request:p("The request was not understood. Nothing was saved.","La demande n'a pas été comprise. Rien n'a été enregistré."),
 internal_error:p("The specialty service could not finish the request. Check the record before you try again.","Le service de spécialité n'a pas pu terminer la demande. Vérifiez le dossier avant de réessayer."),
 integrity_violation:p("The record conflicts with existing data. Nothing was changed.","Le dossier est en conflit avec des données existantes. Rien n'a été modifié."),
 specialty_database_unavailable:p("The specialty records cannot be reached. Nothing was saved. Try again in a moment.","Les dossiers de spécialité sont injoignables. Rien n'a été enregistré. Réessayez dans un instant."),
 module_not_authorized:p("The specialty clinics are switched off in this hospital. Ask the administrator.","Les spécialités sont désactivées dans cet hôpital. Adressez-vous à l'administrateur."),
 specialty_not_configured:p("The specialty clinics are not set up in this hospital yet. Ask the administrator.","Les spécialités ne sont pas encore configurées dans cet hôpital. Adressez-vous à l'administrateur."),
 invalid_path:p("This address is not valid.","Cette adresse n'est pas valide."),
 route_denied:p("This action is not available.","Cette action n'est pas disponible."),
 csrf_denied:p("The session check failed. Reload the page and try again.","Le contrôle de session a échoué. Rechargez la page et réessayez."),
 unsupported_filter:p("This filter is not supported.","Ce filtre n'est pas pris en charge."),
 json_required:p("The request was not understood. Nothing was saved.","La demande n'a pas été comprise. Rien n'a été enregistré."),
 payload_too_large:p("The content is too large to be sent.","Le contenu est trop volumineux pour être envoyé."),
 invalid_json:p("The request was not understood. Nothing was saved.","La demande n'a pas été comprise. Rien n'a été enregistré."),
 specialty_upstream_unavailable:p("The specialty service gave no usable answer.","Le service de spécialité n'a pas donné de réponse exploitable."),
 response_too_large:p("The answer was too large to display.","La réponse était trop volumineuse pour être affichée."),
 specialty_protocol_error:p("The specialty service gave no usable answer.","Le service de spécialité n'a pas donné de réponse exploitable."),
 specialty_unavailable:p("Specialty service unavailable.","Service de spécialité indisponible."),
 offline:p("This device is offline. Nothing was sent.","Cet appareil est hors ligne. Rien n'a été envoyé."),
 command_attempt_mismatch:p("The request changed before it was sent. Nothing was sent.","La demande a changé avant l'envoi. Rien n'a été envoyé."),
 session_changed:p("The session changed. Sign in again and check the record.","La session a changé. Reconnectez-vous et vérifiez le dossier."),
 invalid_response:p("The specialty service gave no usable answer.","Le service de spécialité n'a pas donné de réponse exploitable."),
 request_failed:p("The request was refused.","La demande a été refusée."),
 command_in_progress:p("Another request is still being sent.","Une autre demande est en cours d'envoi."),
 command_outcome_unknown:p("An earlier request has no confirmed outcome. Resolve it first.","Une demande précédente n'a pas de résultat confirmé. Traitez-la d'abord."),
 record_context_mismatch:p("The answer did not match the selected episode. Nothing is shown.","La réponse ne correspond pas à l'épisode sélectionné. Rien n'est affiché.")
};
/** Text for a refusal. An unknown code keeps its code visible so support can trace it. */
export function refusalText(code:string|null|undefined,lang:Locale):string{
 if(code&&LOST_CODE.test(code))return answerLostText(lang);
 if(code&&Object.hasOwn(REFUSAL_LABELS,code))return REFUSAL_LABELS[code][lang];
 const shown=typeof code==="string"&&/^[a-z0-9_]{1,80}$/.test(code)?code:"unknown";
 return (lang==="fr"?"Demande refusée (code : ":"Request refused (code: ")+shown+")";
}
