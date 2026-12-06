/** Plain sentences for the refusal codes only the imaging service (M12) gives. Wording only: the code is never changed or used for a decision. */
type Pair={en:string;fr:string};
const p=(en:string,fr:string):Pair=>({en,fr});
const KNOWN:Record<string,Pair>={
 illegal_state:p("This request is not at the right step for this action. Reload the list and check its status.","Cette demande n’est pas à la bonne étape pour cette action. Rechargez la liste et vérifiez son état."),
 imaging_resource_not_configured:p("This imaging room is not yet approved for examinations. The facility administrator must configure it under Imaging rooms and devices, and a second person must approve it.","Cette salle d’imagerie n’est pas encore approuvée pour les examens. L’administrateur de l’établissement doit la configurer sous Salles et appareils d’imagerie, et une seconde personne doit l’approuver."),
 appointment_procedure_mismatch:p("This room is not approved for this examination type. Choose another appointment or ask the facility administrator to approve the examination for the room.","Cette salle n’est pas approuvée pour ce type d’examen. Choisissez un autre rendez-vous ou demandez à l’administrateur de l’établissement d’approuver l’examen pour cette salle."),
 appointment_not_found:p("The appointment was not found. Check it in scheduling.","Le rendez-vous est introuvable. Vérifiez-le dans le planning."),
 appointment_not_active:p("The appointment is no longer active. Choose a current appointment or book a new one in scheduling.","Le rendez-vous n’est plus actif. Choisissez un rendez-vous en cours ou réservez-en un nouveau dans le planning."),
 appointment_patient_mismatch:p("The appointment belongs to a different patient.","Le rendez-vous appartient à un autre patient."),
 appointment_not_usable:p("The appointment has no usable time or room. Correct it in scheduling.","Le rendez-vous n’a ni horaire ni salle exploitable. Corrigez-le dans le planning."),
 scheduling_unavailable:p("Scheduling cannot be reached, so the appointment could not be checked. Try again shortly.","Le planning est injoignable : le rendez-vous n’a pas pu être vérifié. Réessayez dans un instant."),
 screening_pending:p("The safety screening of this request has not been cleared or approved yet.","Le dépistage de sécurité de cette demande n’est pas encore validé ni approuvé."),
 screening_declined:p("The safety screening of this request was declined. The examination cannot be booked.","Le dépistage de sécurité de cette demande a été refusé. L’examen ne peut pas être réservé."),
 separation_of_duties:p("A report must be verified or returned by a different person from its author.","Un compte rendu doit être vérifié ou renvoyé par une autre personne que son auteur."),
 report_incomplete:p("Findings and impression must both be filled in before the report is submitted.","Les constatations et la conclusion doivent toutes deux être renseignées avant de soumettre le compte rendu."),
 report_already_decided:p("This report was already verified or returned.","Ce compte rendu a déjà été vérifié ou renvoyé."),
 invalid_booking:p("Choose the appointment to link.","Choisissez le rendez-vous à lier."),
 invalid_acquisition:p("Check the study reference, counts, time and the identity confirmation.","Vérifiez la référence d’étude, les nombres, l’heure et la confirmation d’identité."),
 invalid_reason:p("Give a reason code: capital letters, digits and underscores, at least 3.","Donnez un code de motif : majuscules, chiffres et traits de soulignement, au moins 3."),
 invalid_configuration:p("The configuration is not valid. Check the key and content.","La configuration n’est pas valide. Vérifiez la clé et le contenu."),
 viewer_launch_already_used:p("This viewer link was already issued. Open the viewer again to get a new one.","Ce lien du visualiseur a déjà été émis. Ouvrez de nouveau le visualiseur pour en obtenir un nouveau."),
};
export function imagingMessage(code:unknown,lang:string):string|null{
 return typeof code==="string"&&Object.hasOwn(KNOWN,code)?KNOWN[code][lang==="fr"?"fr":"en"]:null;
}
