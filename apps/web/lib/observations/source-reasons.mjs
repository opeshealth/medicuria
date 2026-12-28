/** M06 refusal codes that staff may see, with their text. The BFF passes on these codes only; anything else from the clinical service stays a plain refusal. */
export const OBSERVATION_REASONS=Object.freeze({
 unknown_code:{en:"This observation code is not in the reviewed terminology.",fr:"Ce code d’observation n’est pas dans la terminologie validée."},
 unknown_unit:{en:"This unit is not reviewed for this observation code.",fr:"Cette unité n’est pas validée pour ce code d’observation."},
 impossible_value:{en:"No living person can have this value. Measure again and retype it.",fr:"Cette valeur est impossible chez une personne vivante. Mesurez à nouveau et ressaisissez-la."},
 unregistered_device:{en:"This device is not registered and active. Record the value as a manual entry.",fr:"Cet appareil n’est pas enregistré et actif. Enregistrez la valeur en saisie manuelle."},
 device_mapping_not_reviewed:{en:"This device has no reviewed mapping for this code and unit. Record the value as a manual entry.",fr:"Cet appareil n’a pas de correspondance validée pour ce code et cette unité. Enregistrez la valeur en saisie manuelle."},
 device_not_associated_with_patient:{en:"This device has no verified association with this patient for this measurement time. Record the value as a manual entry.",fr:"Cet appareil n’a pas d’association vérifiée avec ce patient à l’heure de la mesure. Enregistrez la valeur en saisie manuelle."},
 device_registry_unavailable:{en:"The device registry is unavailable, so device verification is not possible. Manual entry is still available.",fr:"Le registre des appareils est indisponible : la vérification par appareil est impossible. La saisie manuelle reste disponible."},
 device_evidence_expired:{en:"The device check took too long to be relied on. Submit again.",fr:"La vérification de l’appareil a pris trop de temps pour être fiable. Soumettez à nouveau."},
 observation_quarantined:{en:"The value is held for review by a second person.",fr:"La valeur est retenue pour revue par une seconde personne."},
 observation_set_held:{en:"Some values are held for review by a second person.",fr:"Des valeurs sont retenues pour revue par une seconde personne."}
});
export const OBSERVATION_REASON_CODES=Object.freeze(Object.keys(OBSERVATION_REASONS));
/** The text for a refused response, or an empty string when the service gave no listed reason. */
export async function observationReason(response,lang){
 try{const code=(await response.json())?.code;return Object.hasOwn(OBSERVATION_REASONS,code)?OBSERVATION_REASONS[code][lang==="fr"?"fr":"en"]:"";}catch{return "";}
}
/** What the reviewed critical limits said when a value was captured. NO_CRITICAL_LIMIT_BREACHED is not "normal", and a missing answer is never shown as one. */
export const INTERPRETATIONS=Object.freeze({
 UNAVAILABLE:{en:"Interpretation unavailable",fr:"Interprétation indisponible"},
 NOT_EVALUATED:{en:"Not evaluated against a critical limit",fr:"Non évaluée par rapport à une limite critique"},
 NO_CRITICAL_LIMIT_BREACHED:{en:"No reviewed critical limit exceeded (this does not mean normal)",fr:"Aucune limite critique validée dépassée (cela ne veut pas dire normal)"},
 CRITICAL_LOW:{en:"CRITICAL: below the reviewed limit",fr:"CRITIQUE : sous la limite validée"},
 CRITICAL_HIGH:{en:"CRITICAL: above the reviewed limit",fr:"CRITIQUE : au-dessus de la limite validée"}
});
export const interpretationText=(value,lang)=>(Object.hasOwn(INTERPRETATIONS,value)?INTERPRETATIONS[value]:INTERPRETATIONS.UNAVAILABLE)[lang==="fr"?"fr":"en"];
/** Whether anyone was told. ACCEPTED is the messaging service's answer, not a person's. */
export const HANDOFFS=Object.freeze({
 NOT_SENT:{en:"Nobody was alerted: no message is sent for this item. Someone must look at it here.",fr:"Personne n’a été alerté : aucun message n’est envoyé pour cet élément. Quelqu’un doit le consulter ici."},
 PENDING:{en:"Nobody alerted yet: the message is not confirmed and is still being retried. Inform a clinician directly.",fr:"Personne n’a encore été alerté : le message n’est pas confirmé et les tentatives continuent. Prévenez directement un clinicien."},
 ACCEPTED:{en:"The messaging service accepted the alert. This is not an acknowledgement by a person.",fr:"Le service de messagerie a accepté l’alerte. Ce n’est pas une prise en compte par une personne."}
});
export const handoffText=(value,lang)=>(Object.hasOwn(HANDOFFS,value)?HANDOFFS[value]:HANDOFFS.PENDING)[lang==="fr"?"fr":"en"];
