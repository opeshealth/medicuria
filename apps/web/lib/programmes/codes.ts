/** EN/FR words for the codes the programme pages show or offer. Display only: the value sent to the service never changes,
 * and a code with no entry (for example a code of a facility's own approved list) is shown as it is. */
import type {Lang} from "./pages";
const C:Record<string,[string,string]>={
 SYNTHETIC:["Synthetic (test)","Synthétique (essai)"],REAL:["Real data","Données réelles"],
 disabled:["Disabled","Désactivé"],ohn_event:["OHN events","Événements OHN"],health_exchange_v1:["Health exchange v1","Échange de santé v1"],
 STATUTORY:["Legal obligation","Obligation légale"],CONSENT:["Consent","Consentement"],
 committed_local:["Saved locally","Enregistré localement"],queued:["Waiting to send","En attente d'envoi"],transmitting:["Sending","Envoi en cours"],retry_scheduled:["Retry scheduled","Nouvel essai prévu"],
 unknown:["Unknown","Inconnu"],received:["Received","Reçu"],applied:["Applied","Appliqué"],rejected:["Rejected","Rejeté"],quarantined:["Quarantined","En quarantaine"],reconciled:["Reconciled","Rapproché"],
 under_review:["Under review","En revue"],suspected:["Suspected","Suspecté"],confirmed:["Confirmed","Confirmé"],indeterminate:["Indeterminate","Indéterminé"],discarded:["Discarded","Écarté"],retracted:["Retracted","Rétracté"],
 OPEN:["Open","Ouvert"],ROUTED:["Routed","Orienté"],DISMISSED:["Dismissed","Écarté"],PROPOSED:["Proposed","Proposé"],RESOLVED:["Resolved","Résolu"],APPLIED:["Applied","Appliqué"],REFUSED:["Refused","Refusé"],QUARANTINED:["Quarantined","En quarantaine"],
 DRAFT:["Draft","Brouillon"],ACTIVE:["Active","Actif"],REJECTED:["Rejected","Rejeté"],STOPPED:["Stopped","Arrêté"],RETIRED:["Retired","Retiré"],APPROVED:["Approved","Approuvé"],SUBMITTED:["Submitted","Soumis"],UNDER_REVIEW:["Under review","En revue"],WITHDRAWN:["Withdrawn","Retiré par le demandeur"],
 RECORDED:["Recorded","Enregistré"],VOIDED:["Voided","Annulé"],LINKED:["Linked","Lié"],UNLINK_PROPOSED:["Unlinking proposed","Dissociation proposée"],UNLINKED:["Unlinked","Dissocié"],
 OFF:["Off","Désactivé"],ON:["On","Activé"],REQUESTED:["Requested","Demandé"],PENDING:["Pending","En attente"],FAILED:["Failed","Échec"],PASSED:["Passed","Réussi"],UNKNOWN:["Unknown","Inconnu"],UNCONFIGURED:["Not configured","Non configuré"],
 READ:["Read","Lu"],UNAVAILABLE:["Unavailable","Indisponible"],RECEIVED:["Received","Reçu"],STORED_ONLY:["Stored only","Conservé seulement"],MISMATCH:["Mismatch","Écart"],MATCH:["Match","Concordance"],DIFFERENCE:["Difference","Écart"],
 REDRIVE:["Send again","Renvoyer"],REQUEST_REVISION:["Ask the source for a revision","Demander une révision à la source"],CLOSE:["Close","Clore"],
 MEDICURIA_DIRECT:["Medicuria direct","Medicuria direct"],OHN_PROXY:["Through OHN","Par OHN"],EXISTING_HMIS:["Existing health information system","Système d'information sanitaire existant"],
 female:["Female","Féminin"],male:["Male","Masculin"],intersex:["Intersex","Intersexe"],en:["English","Anglais"],fr:["French","Français"],
 ISSUER_CONFIRMED:["Confirmed by the issuer","Confirmé par l'émetteur"],DOCUMENT_VERIFIED:["Document checked","Document vérifié"],DEMOGRAPHIC_ONLY:["Demographics only","Données démographiques seulement"],
 MANUAL:["Manual","Manuel"],EVENT:["Event","Événement"],DIAGNOSIS:["Diagnosis","Diagnostic"],LAB:["Laboratory","Laboratoire"],true:["Yes","Oui"],false:["No","Non"],
 CLASSIFY:["Classify","Classer"],CORRECT:["Correct","Corriger"],RETRACT:["Retract","Rétracter"],REOPEN:["Reopen","Rouvrir"],
 COUNT:["Count","Nombre"],PERCENT:["Percentage","Pourcentage"],AMOUNT:["Amount","Montant"],
 RECOVERED:["Recovered","Guéri"],ON_TREATMENT:["On treatment","Sous traitement"],TRANSFERRED_OUT:["Transferred out","Transféré"],LOST_TO_FOLLOW_UP:["Lost to follow-up","Perdu de vue"],DIED:["Died","Décédé"],
 ATTRIBUTED:["Attributed to malaria","Imputé au paludisme"],NOT_ATTRIBUTED:["Not attributed","Non imputé"],DELIVERED:["Given","Donné"],NOT_DELIVERED:["Not given","Non donné"],
 TRIAGE:["Triage","Triage"],LAB_ORDER:["Laboratory order","Demande de laboratoire"],LAB_RESULT:["Laboratory result","Résultat de laboratoire"],PRESCRIPTION:["Prescription","Prescription"],ADMINISTRATION:["Administration","Administration"],DISPENSE:["Dispensing","Dispensation"],
 ADMISSION:["Admission","Admission"],DISCHARGE:["Discharge","Sortie"],REFERRAL:["Referral","Référence"],ANC_EPISODE:["Antenatal episode","Épisode prénatal"],
 REGISTRY:["Beneficiary registry","Registre des bénéficiaires"],AUTHORITY:["Authority","Autorité"],ELIGIBILITY:["Eligibility","Éligibilité"],TARIFF:["Tariff","Tarif"],
 OAUTH_CLIENT_CREDENTIALS:["OAuth client credentials","Identifiants client OAuth"],MTLS:["Client certificate (mutual TLS)","Certificat client (TLS mutuel)"],
 ENROLMENT:["Enrolment","Inscription"],SUBSIDY:["Subsidy","Subvention"],CONTRIBUTION:["Contribution","Cotisation"],GRIEVANCE:["Grievance","Réclamation"]
};
export function codeLabel(lang:Lang,value:string){return Object.hasOwn(C,value)?C[value][lang==="fr"?1:0]:value;}
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
/** One table or summary value as staff read it: words for known codes, Yes/No, and a short reference instead of a full identifier. */
export function cellText(lang:Lang,value:unknown):string{
 if(value===null||value===undefined||value==="")return "—";
 if(Array.isArray(value))return value.length?value.map(v=>cellText(lang,v)).join(", "):"—";
 if(typeof value==="object")return Object.entries(value as Record<string,unknown>).map(([k,v])=>k+": "+cellText(lang,v)).join(" · ")||"—";
 const text=String(value);
 return UUID.test(text)?text.slice(0,8):codeLabel(lang,text);
}
