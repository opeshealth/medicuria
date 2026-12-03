/** M06 refusal codes that staff may see, with their text. The BFF passes on these codes only; anything else from the clinical service stays a plain refusal. */
export const OBSERVATION_REASONS=Object.freeze({
 unknown_code:{en:"This observation code is not in the reviewed terminology.",fr:"Ce code d’observation n’est pas dans la terminologie validée."},
 unknown_unit:{en:"This unit is not reviewed for this observation code.",fr:"Cette unité n’est pas validée pour ce code d’observation."},
 terminology_unavailable:{en:"The reviewed terminology is unavailable, so codes cannot be checked. Use the downtime procedure.",fr:"La terminologie validée est indisponible : les codes ne peuvent pas être vérifiés. Suivez la procédure d’indisponibilité."},
 policy_unavailable:{en:"The reviewed limits are unavailable, so the value cannot be checked. Use the downtime procedure.",fr:"Les limites validées sont indisponibles : la valeur ne peut pas être vérifiée. Suivez la procédure d’indisponibilité."},
 unregistered_device:{en:"This device is not registered and active. Record the value as a manual entry.",fr:"Cet appareil n’est pas enregistré et actif. Enregistrez la valeur en saisie manuelle."},
 device_mapping_not_reviewed:{en:"This device has no reviewed mapping for this code and unit. Record the value as a manual entry.",fr:"Cet appareil n’a pas de correspondance validée pour ce code et cette unité. Enregistrez la valeur en saisie manuelle."},
 device_not_associated_with_patient:{en:"This device has no verified association with this patient for this measurement time. Record the value as a manual entry.",fr:"Cet appareil n’a pas d’association vérifiée avec ce patient à l’heure de la mesure. Enregistrez la valeur en saisie manuelle."},
 device_registry_unavailable:{en:"The device registry is unavailable, so device verification is not possible. Manual entry is still available.",fr:"Le registre des appareils est indisponible : la vérification par appareil est impossible. La saisie manuelle reste disponible."},
 receiving_clinician_required:{en:"This value is outside a reviewed critical limit and the encounter has no responsible clinician. Inform a clinician directly, assign one, then submit again.",fr:"Cette valeur dépasse une limite critique validée et la consultation n’a pas de clinicien responsable. Prévenez directement un clinicien, désignez-en un, puis soumettez à nouveau."},
 critical_escalation_unavailable:{en:"This value is outside a reviewed critical limit and the alert could not be confirmed. Inform the responsible clinician directly, then submit again.",fr:"Cette valeur dépasse une limite critique validée et l’alerte n’a pas pu être confirmée. Prévenez directement le clinicien responsable, puis soumettez à nouveau."},
 observation_quarantined:{en:"The value is held for review by a second person.",fr:"La valeur est retenue pour revue par une seconde personne."}
});
export const OBSERVATION_REASON_CODES=Object.freeze(Object.keys(OBSERVATION_REASONS));
/** The text for a refused response, or an empty string when the service gave no listed reason. */
export async function observationReason(response,lang){
 try{const code=(await response.json())?.code;return Object.hasOwn(OBSERVATION_REASONS,code)?OBSERVATION_REASONS[code][lang==="fr"?"fr":"en"]:"";}catch{return "";}
}
