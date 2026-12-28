/**
 * Plain English and French sentences for the refusal codes a clinical or patient-access screen can get back from its server.
 * Wording only: the code itself is never changed, sent anywhere or used for a decision here.
 * Only codes whose meaning is the same on every screen are listed. A code that is not listed keeps a safe general sentence
 * and stays visible at the end so support can trace it; its clinical meaning is never guessed.
 */
type Lang="en"|"fr";
type Pair={en:string;fr:string};
const p=(en:string,fr:string):Pair=>({en,fr});

const NOT_UNDERSTOOD=p("The request was not understood. Nothing was saved.","La demande n’a pas été comprise. Rien n’a été enregistré.");
const CHANGED=p("The record changed since you opened it. Reload it and check before trying again.","Le dossier a changé depuis son ouverture. Rechargez-le et vérifiez avant de réessayer.");
const NO_ANSWER=p("The service gave no usable answer. Check the record before trying again.","Le service n’a pas donné de réponse exploitable. Vérifiez le dossier avant de réessayer.");
/** A service that did not answer. The name of a whole service with _unavailable is what the web server says when it gets no answer from it. */
const OUTAGE=/(_upstream_unavailable|_service_unavailable|_database_unavailable)$|^(analytics|audit|billing|content|evidence|fleet|hr|insurance|medication|notes|nursing|nutrition|offline|operations|pharmacy|portal|privacy|reliability|statistics|triage)_unavailable$/;
/** A save whose answer was lost (lib/answer-lost.ts). The next press is the same command, so the promise holds. */
const ANSWER_LOST=p("We do not know yet whether it was saved. Press again: it will not be recorded twice.","Nous ne savons pas encore si c’est enregistré. Appuyez de nouveau : rien ne sera enregistré deux fois.");
const IS_LOST=/(^|_)answer_lost$/;
export const answerLostText=(lang:string):string=>ANSWER_LOST[lang==="fr"?"fr":"en"];
/** A page's own sentence for a failed save, for example "Not completed: …". When the answer was lost it would be untrue, so the honest words replace all of it. */
export const unlessLost=(code:unknown,lang:string,notDone:string):string=>typeof code==="string"&&IS_LOST.test(code)?answerLostText(lang):notDone;
const NOT_REACHED=p("The service cannot be reached. Try again, and contact support if it continues.","Le service est injoignable. Réessayez et contactez l’assistance si le problème persiste.");
const NOT_SET_UP=p("This service is not set up on this deployment. An administrator must complete the setup.","Ce service n’est pas configuré sur ce déploiement. Un administrateur doit terminer la configuration.");
const ROLE=p("Your role does not allow this action.","Votre rôle ne permet pas cette action.");
const SESSION=p("The session check failed. Reload the page and try again.","Le contrôle de session a échoué. Rechargez la page et réessayez.");

const KNOWN:Record<string,Pair>={
 batch_and_expiry_required:p("Write the batch number and the expiry of the pack.","Écrivez le numéro de lot et la péremption de la boîte."),
 site_required:p("Choose where on the body the medicine was given.","Choisissez l’endroit du corps où le médicament a été donné."),
 admission_not_approved:p("The admission of this patient is not accepted yet. Ask for it with “Admit a patient”. Once the ward has accepted it, the bed can be given. Nothing was saved.","L’hospitalisation de ce patient n’est pas encore acceptée. Demandez-la avec « Admettre un patient ». Une fois acceptée par le service, le lit peut être attribué. Rien n’a été enregistré."),
 bed_out_of_service:p("This bed is out of service. Choose another free bed.","Ce lit est hors service. Choisissez un autre lit libre."),
 bed_occupant_changed:p("The patient shown has left this bed and another patient is in it now. Nothing was saved, and your text is still here. Go back to the list and open the right patient.","Le patient affiché a quitté ce lit et un autre patient l’occupe maintenant. Rien n’a été enregistré et votre texte est conservé. Revenez à la liste et ouvrez le bon patient."),
 encounter_not_in_bed:p("This patient has no bed yet. Place the patient in a bed first, then try again. Nothing was saved.","Ce patient n’a pas encore de lit. Placez d’abord le patient dans un lit, puis réessayez. Rien n’a été enregistré."),
 consent_withdrawn:p("This person has withdrawn sharing with family members in their portal, so you can no longer see their information here. Nothing was changed.","Cette personne a retiré le partage avec ses proches dans son portail : vous ne pouvez plus voir ses informations ici. Rien n’a été modifié."),
 patient_deceased:p("This patient is recorded as deceased, so nothing new can be opened or ordered. If this is wrong, the mark is corrected on the patient’s identity page. Nothing was saved.","Ce patient est enregistré comme décédé : rien de nouveau ne peut être ouvert ni prescrit. En cas d’erreur, la mention se corrige sur la page d’identité du patient. Rien n’a été enregistré."),
 no_discharge_to_cancel:p("No discharge is planned or signed for this patient. Nothing was changed.","Aucune sortie n’est prévue ni signée pour ce patient. Rien n’a été modifié."),
 invalid_icd10_code:p("This is not an ICD-10 code. It is a letter and two digits, then a point and one or two digits, for example B50.9. Nothing was saved.","Ce n’est pas un code CIM-10. Il s’écrit avec une lettre et deux chiffres, puis un point et un ou deux chiffres, par exemple B50.9. Rien n’a été enregistré."),
 witness_rules_need_second_person:p("The new policy asks for fewer witnesses. Another person must approve it. Nothing was changed.","La nouvelle règle demande moins de témoins. Une autre personne doit l’approuver. Rien n’a été modifié."),
 stay_ended:p("The bed is already free or the death is recorded, so the discharge cannot be cancelled. Nothing was changed.","Le lit est déjà libéré ou le décès est enregistré : la sortie ne peut plus être annulée. Rien n’a été modifié."),
 discharge_not_authorized:p("The doctor has not signed the discharge yet. Sign it, or record another outcome. Nothing was saved.","Le médecin n’a pas encore signé la sortie. Signez-la, ou enregistrez une autre issue. Rien n’a été enregistré."),
 report_empty:p("This report has no figures yet. Fill it on “Prepare and submit reports”, then send it. Nothing was sent.","Ce rapport n’a encore aucun chiffre. Remplissez-le dans « Préparer et transmettre les rapports », puis envoyez-le. Rien n’a été envoyé."),
 portal_closed:p("The hospital has closed the patient portal for now. Call the hospital, or try again later.","L’hôpital a fermé le portail patient pour le moment. Appelez l’hôpital ou réessayez plus tard."),
 appointment_requests_off:p("The hospital does not take appointment requests here at the moment. Call the hospital. Nothing was sent.","L’hôpital ne prend pas de demandes de rendez-vous ici pour le moment. Appelez l’hôpital. Rien n’a été envoyé."),
 booking_not_cancellable:p("This visit has already started or is over, so it cannot be cancelled here. Call the hospital.","Cette visite a déjà commencé ou est terminée : elle ne peut pas être annulée ici. Appelez l’hôpital."),
 booking_cancel_unavailable:p("The appointment could not be cancelled and is still booked. Try again, or call the hospital.","Le rendez-vous n’a pas pu être annulé et reste réservé. Réessayez ou appelez l’hôpital."),
 blood_bank_answer_lost:p("The answer did not arrive. It may be saved: look in the list before you press again.","La réponse n’est pas arrivée. C’est peut-être enregistré : regardez la liste avant d’appuyer de nouveau."),
 offline:p("This device is offline. Nothing was sent.","Cet appareil est hors ligne. Rien n’a été envoyé."),
 form_consent_missing:p("This hospital asks for the patient’s recorded consent before a referral leaves, and none is valid for this hospital. Choose the hospital from the list and ask the records office to issue the consent. Nothing was sent.","Cet hôpital demande le consentement enregistré du patient avant l’envoi d’une orientation, et aucun n’est valable pour l’hôpital choisi. Choisissez l’hôpital dans la liste et demandez au bureau des dossiers de délivrer le consentement. Rien n’a été envoyé."),
 doctor_referral_right_off:p("This hospital does not let doctors make a referral urgent, answer a received referral or close a referral. Ask the referral coordinator. Nothing was saved.","Cet hôpital ne permet pas au médecin de rendre une référence urgente, de répondre à une référence reçue ni de clôturer une référence. Adressez-vous au coordinateur des références. Rien n’a été enregistré."),
 hospital_on_medicuria:p("This hospital uses Medicuria and answers the referral itself. Nothing was saved.","Cet hôpital utilise Medicuria et répond lui-même à l’orientation. Rien n’a été enregistré."),
 outside_reply_required:p("Write the reply of the hospital first. The referral is still open.","Écrivez d’abord la réponse de l’hôpital. L’orientation reste ouverte."),
 aborted:p("The request was stopped before an answer arrived. Check the record before trying again.","La demande a été interrompue avant la réponse. Vérifiez le dossier avant de réessayer."),
 request_failed:p("The request was refused.","La demande a été refusée."),
 transfusion_consent_required:p("This hospital requires recorded transfusion consent before blood is requested. Tick “Transfusion consent obtained” once the patient has consented. Nothing was saved.","Cet hôpital exige un consentement transfusionnel enregistré avant toute demande de sang. Cochez « Consentement à la transfusion obtenu » une fois le consentement du patient recueilli. Rien n’a été enregistré."),
 patient_not_found_exactly:p("No single patient matches this record number or reference. Check it and try again. Nothing was saved.","Aucun patient unique ne correspond à ce numéro de dossier ou à cette référence. Vérifiez-le et réessayez. Rien n’a été enregistré."),
 administrative_sex_required:p("Select the patient’s sex: male or female. Nothing was saved.","Choisissez le sexe du patient : masculin ou féminin. Rien n’a été enregistré."),
 emergency_reason_required:p("Write why the blood cannot wait for the group and cross-match (3 characters or more). Nothing was saved.","Indiquez pourquoi le sang ne peut pas attendre le groupage et l’épreuve de compatibilité (3 caractères au moins). Rien n’a été enregistré."),
 emergency_units_not_configured:p("The hospital has not yet named the units that may be given when the blood group is not known. The blood bank adds them under Blood bank rules, as a compatibility rule with the recipient group GROUP_NOT_KNOWN.","L’hôpital n’a pas encore indiqué les poches utilisables quand le groupe sanguin est inconnu. La banque de sang les ajoute dans Règles de la banque de sang, comme règle de compatibilité avec le groupe du receveur GROUP_NOT_KNOWN."),
 emergency_unit_not_allowed:p("The hospital’s rules do not allow this unit when the blood group is not known. Choose another unit.","Les règles de l’hôpital n’autorisent pas cette poche quand le groupe sanguin est inconnu. Choisissez une autre poche."),
 emergency_release_used:p("All the units of this emergency request are already reserved. Ask the doctor for another request.","Toutes les poches de cette demande en urgence vitale sont déjà réservées. Demandez une nouvelle demande au médecin."),
 emergency_release_already_signed:p("The emergency release of this request is already signed.","La délivrance en urgence vitale de cette demande est déjà signée."),
 emergency_release_already_reviewed:p("This emergency release has already been reviewed.","Cette délivrance en urgence vitale a déjà été revue."),
 second_check_not_needed:p("This result does not wait for a second check. Reload the list.","Ce résultat n’attend pas de second contrôle. Rechargez la liste."),
 unit_expired:p("This blood unit has expired. Do not use it. Nothing was saved.","Cette poche de sang est périmée. Ne l’utilisez pas. Rien n’a été enregistré."),
 crossmatch_incompatible:p("STOP. The cross-match is not compatible. Do not give this unit to this patient.","STOP. L’épreuve de compatibilité n’est pas compatible. Ne donnez pas cette poche à ce patient."),
 incompatible_unit:p("This unit is not compatible with the patient’s blood group under the hospital’s rules.","Cette poche n’est pas compatible avec le groupe sanguin du patient selon les règles de l’hôpital."),
 crossmatch_evidence_required:p("The cross-match for this patient and this unit must first be recorded and checked by a second person.","L’épreuve de compatibilité entre ce patient et cette poche doit d’abord être enregistrée et contrôlée par une deuxième personne."),
 patient_grouping_evidence_required:p("The patient’s blood group must first be recorded and checked by a second person.","Le groupe sanguin du patient doit d’abord être enregistré et contrôlé par une deuxième personne."),
 patient_grouping_conflict:p("STOP. The blood group results of this patient disagree. The laboratory must resolve them first.","STOP. Les résultats de groupage de ce patient se contredisent. Le laboratoire doit d’abord trancher."),
 evidence_revoked_or_expired:p("The blood group, the cross-match or the rule used was withdrawn or has expired. Check with the blood bank.","Le groupe sanguin, l’épreuve de compatibilité ou la règle utilisée a été retiré ou a expiré. Vérifiez avec la banque de sang."),
 bedside_identity_mismatch:p("STOP. The patient or the bag does not match. Do not transfuse. The mismatch has been recorded.","STOP. Le patient ou la poche ne correspond pas. Ne pas transfuser. La discordance a été enregistrée."),
 bedside_mismatch_unresolved:p("STOP. A mismatch was recorded for this bag. Return it to the blood bank.","STOP. Une discordance a été enregistrée pour cette poche. Retournez-la à la banque de sang."),
 bedside_checker_must_be_independent:p("Another person must do the second bedside check.","Une autre personne doit faire le second contrôle au chevet."),
 bedside_checks_complete:p("Both bedside checks are already recorded.","Les deux contrôles au chevet sont déjà enregistrés."),
 bedside_checks_incomplete:p("Two passed bedside checks by two different people are needed before the transfusion starts.","Deux contrôles au chevet réussis par deux personnes différentes sont nécessaires avant de démarrer la transfusion."),
 reaction_already_open:p("A reaction is already reported for this transfusion.","Une réaction est déjà signalée pour cette transfusion."),
 no_open_reaction:p("No open reaction is recorded for this transfusion. Report the reaction first.","Aucune réaction ouverte n’est enregistrée pour cette transfusion. Signalez d’abord la réaction."),
 reaction_report_too_late:p("The time to report a reaction to this transfusion here is over. Tell the blood bank directly; an administrator can change the number of days in the blood bank settings.","Le délai pour signaler ici une réaction à cette transfusion est dépassé. Prévenez directement la banque de sang ; un administrateur peut changer le nombre de jours dans les paramètres de la banque de sang."),
 reaction_review_pending:p("A physician must review the open reaction first.","Un médecin doit d’abord revoir la réaction ouverte."),
 invalid_reaction_detail:p("The reaction details are incomplete. Write at least three characters.","Les détails de la réaction sont incomplets. Écrivez au moins trois caractères."),
 storage_not_approved:p("No approved storage place is written for this unit.","Aucun lieu de stockage approuvé n’est indiqué pour cette poche."),
 blood_product_not_offered:p("This hospital's blood bank does not offer this product. Choose another one from the list. Nothing was saved.","La banque de sang de cet hôpital ne propose pas ce produit. Choisissez-en un autre dans la liste. Rien n’a été enregistré."),
 blood_units_over_maximum:p("This is more units than this hospital allows in one request. Ask for fewer, or send a second request. Nothing was saved.","Ce nombre de poches dépasse celui que cet hôpital autorise par demande. Demandez-en moins, ou envoyez une deuxième demande. Rien n’a été enregistré."),
 blood_sample_reason_needed:p("The sample is used longer than this hospital's days for a sample. Write why it can still be used, then press again. Nothing was saved.","L’échantillon est utilisé plus longtemps que la durée prévue par cet hôpital. Écrivez pourquoi il peut encore servir, puis appuyez de nouveau. Rien n’a été enregistré."),
 blood_sample_validity_too_long:p("The sample cannot be used that long in this hospital. Choose an earlier end date. Nothing was saved.","Dans cet hôpital, l’échantillon ne peut pas servir aussi longtemps. Choisissez une date de fin plus proche. Rien n’a été enregistré."),
 screening_incomplete:p("A required screening result is missing.","Un résultat de dépistage obligatoire manque."),
 unit_not_found:p("No unit has this number.","Aucune poche ne porte ce numéro."),
 patient_does_not_match_reservation:p("STOP. This unit is not reserved for this patient.","STOP. Cette poche n’est pas réservée pour ce patient."),
 lab_refusal_reason_required:p("Say whether the result is right. To refuse it, write what is wrong (3 letters or more). Nothing was saved.","Indiquez si le résultat est juste. Pour le refuser, écrivez ce qui est faux (3 lettres au moins). Rien n’a été enregistré."),
 transfused_volume_invalid:p("Write the volume given: a whole number from 1 to 2000 mL. Nothing was saved.","Écrivez le volume transfusé : un nombre entier de 1 à 2000 mL. Rien n’a été enregistré."),
 custody_receiver_required:p("Write the name of the carrier.","Écrivez le nom du porteur."),
 custody_receiver_not_on_shift:p("No one on shift who may carry blood matches this name.","Personne en service et autorisé à porter le sang ne correspond à ce nom."),
 custody_receiver_ambiguous:p("Several people on shift match this name. Write the full name.","Plusieurs personnes en service correspondent à ce nom. Écrivez le nom complet."),
 custody_receiver_must_be_independent:p("Another person than the one who issued the bag must do this.","Une autre personne que celle qui a délivré la poche doit le faire."),
 ward_receipt_already_recorded:p("This bag has already been received on the ward.","Cette poche a déjà été réceptionnée dans le service."),
 pharmacist_required:p("A pharmacist must do this step. Nothing was saved.","Un pharmacien doit faire cette étape. Rien n’a été enregistré."),
 technician_dispensing_off:p("In this hospital a pharmacist gives the medicines. Ask a pharmacist to continue. Nothing was saved.","Dans cet hôpital, un pharmacien remet les médicaments. Demandez à un pharmacien de continuer. Rien n’a été enregistré."),
 allergy_needs_pharmacist:p("This patient has an allergy on record. A pharmacist must decide, or ask the doctor. Nothing was released.","Une allergie est enregistrée pour ce patient. Un pharmacien doit décider, ou demandez au médecin. Rien n’a été libéré."),
 allergy_status_unread:p("The patient’s allergies could not be read, so nothing was released. Try again, or ask a pharmacist.","Les allergies du patient n’ont pas pu être lues : rien n’a été libéré. Réessayez, ou demandez à un pharmacien."),
 order_review_required:p("The doctor must reassess this prescription first: the patient’s allergies or medicines changed after it was signed. Ask the doctor to open Medication reassessment. Nothing was released.","Le médecin doit d’abord réévaluer cette ordonnance : les allergies ou les médicaments du patient ont changé après sa signature. Demandez au médecin d’ouvrir la réévaluation des médicaments. Rien n’a été libéré."),
 interaction_content_unavailable:p("The hospital’s interaction list cannot be read, so the interactions were not checked and nothing was saved. Tell the pharmacist.","La liste d’interactions de l’hôpital est illisible : les interactions n’ont pas été contrôlées et rien n’a été enregistré. Prévenez le pharmacien."),
 config_not_readable:p("The service cannot read this version back, so it was not accepted and what is in force stays. Shorten the list or correct it, then send it again.","Le service ne peut pas relire cette version : elle n’a pas été acceptée et ce qui est en vigueur reste. Raccourcissez la liste ou corrigez-la, puis envoyez-la de nouveau."),
 allergy_match_reason_required:p("This medicine matches a recorded allergy. Read the patient's allergies, write why you go on, then try again. Nothing was saved.","Ce médicament correspond à une allergie enregistrée. Lisez les allergies du patient, écrivez pourquoi vous poursuivez, puis réessayez. Rien n’a été enregistré."),
 allergy_reason_required:p("This patient has an allergy on record. A pharmacist must write why the medicine can be given (3 letters or more), then continue. Nothing was released.","Une allergie est enregistrée pour ce patient. Un pharmacien doit écrire pourquoi le médicament peut être remis (3 lettres ou plus), puis continuer. Rien n’a été libéré."),
 allergy_unread_not_acknowledged:p("The patient’s allergies could not be read. Ask the patient, then tick “I checked the allergies myself” in Give medicine (Dispensing) and continue.","Les allergies du patient n’ont pas pu être lues. Interrogez le patient, puis cochez « J’ai vérifié les allergies moi-même » dans Remettre le médicament (Dispensation) et continuez."),
 substitute_check_not_acknowledged:p("The changed medicine has a check to read. Open Give medicine (Dispensing), read it, tick it and continue.","Le médicament changé a un contrôle à lire. Ouvrez Remettre le médicament (Dispensation), lisez-le, cochez-le et continuez."),
 substitute_check_changed:p("The check of the changed medicine has a new result. Read it again in Give medicine (Dispensing), tick it and continue.","Le contrôle du médicament changé a un nouveau résultat. Relisez-le dans Remettre le médicament (Dispensation), cochez-le et continuez."),
 substitute_interaction_contraindicated:p("An interaction on the hospital’s list stops the changed medicine. Choose another medicine or ask the doctor. Nothing was released.","Une interaction de la liste de l’hôpital arrête le médicament changé. Choisissez un autre médicament ou demandez au médecin. Rien n’a été libéré."),
 substitute_override_required:p("The changed medicine has an interaction. Choose the reason to continue in Give medicine (Dispensing).","Le médicament changé a une interaction. Choisissez le motif pour continuer dans Remettre le médicament (Dispensation)."),
 substitute_override_not_permitted:p("This reason is not on the hospital’s list. Choose another reason.","Ce motif n’est pas dans la liste de l’hôpital. Choisissez un autre motif."),
 substitute_check_unavailable:p("The interaction check of the changed medicine could not be read, so nothing was released. Try again in a moment.","Le contrôle des interactions du médicament changé n’a pas pu être lu : rien n’a été libéré. Réessayez dans un instant."),
 maker_checker_denied:p("Another person must do this.","Une autre personne doit le faire."),
 second_person_required:p("Another person must do this.","Une autre personne doit le faire."),
 donor_not_eligible:p("This donor is outside the hospital’s age or haemoglobin limits.","Ce donneur est hors des limites d’âge ou d’hémoglobine de l’hôpital."),
 invalid_blood_donor:p("Check the donor's details: name, age, haemoglobin, telephone and bag number.","Vérifiez les données du donneur : nom, âge, hémoglobine, téléphone et numéro de poche."),
 invalid_blood_reference:p("Check the numbers and dates. Numbers use letters, digits and . _ : / - only, and a collection date cannot be in the future.","Vérifiez les numéros et les dates. Les numéros utilisent uniquement des lettres, des chiffres et . _ : / -, et la date de prélèvement ne peut pas être dans le futur."),
 blood_integrity_conflict:p("Not saved. This bag number may already be in the blood bank: look for it in the list.","Non enregistré. Ce numéro de poche est peut-être déjà dans la banque de sang : cherchez-le dans la liste."),
 bag_ref_taken:p("This bag number is already used.","Ce numéro de poche est déjà utilisé."),
 mortuary_full:p("Every cold place is taken.","Toutes les places froides sont occupées."),
 mortuary_body_not_matched:p("No single body in the mortuary has this name. Write the mortuary number (MIN-…) with the name.","Aucun corps unique à la morgue ne porte ce nom. Écrivez le numéro de morgue (MIN-…) avec le nom."),
 mortuary_head_doctor_authorises:p("Another person has the right to authorise this release. The director does it only when nobody else can.","Une autre personne a le droit d’autoriser cette sortie. Le directeur ne le fait que si personne d’autre ne le peut."),
 mortuary_identity_required:p("This body is not identified. Record the identification first, or write why it may leave unidentified.","Ce corps n’est pas identifié. Enregistrez d’abord l’identification, ou écrivez pourquoi il peut sortir sans identité."),
 mortuary_police_clearance_required:p("This body was reported to the police. Ask for the release again and write the police or court clearance on it. Without it the body stays.","Ce corps a été signalé à la police. Redemandez la sortie en y inscrivant l’autorisation de la police ou du tribunal. Sans elle, le corps reste."),
 mortuary_release_not_authorised:p("No authorised release has this reference.","Aucune sortie autorisée ne porte cette référence."),
 mortuary_handover_exists:p("A handover is already recorded for this release.","Une remise est déjà enregistrée pour cette sortie."),
 death_confirmation_not_found:p("No signed death has this reference. Check the number. Nothing was saved.","Aucun décès signé ne porte cette référence. Vérifiez le numéro. Rien n’a été enregistré."),
 death_confirmation_unavailable:p("The signed deaths cannot be read, so the release was not saved. Try again.","Les décès signés ne peuvent pas être lus : la sortie n’a pas été enregistrée. Réessayez."),
 invalid_request:NOT_UNDERSTOOD,malformed_request:NOT_UNDERSTOOD,json_required:NOT_UNDERSTOOD,invalid_json:NOT_UNDERSTOOD,
 unsupported_media_type:NOT_UNDERSTOOD,idempotency_key_required:NOT_UNDERSTOOD,
 invalid_path:p("This address is not valid.","Cette adresse n’est pas valide."),
 route_denied:p("This action is not available.","Cette action n’est pas disponible."),
 unsupported_filter:p("This filter is not supported.","Ce filtre n’est pas pris en charge."),
 invalid_cursor:p("This page of the list is no longer valid. Load the list again.","Cette page de la liste n’est plus valide. Rechargez la liste."),
 payload_too_large:p("The content is too large to be sent.","Le contenu est trop volumineux pour être envoyé."),
 response_too_large:p("The answer was too large to display.","La réponse était trop volumineuse pour être affichée."),
 invalid_response:NO_ANSWER,
 not_found:p("Record not found, or outside your scope.","Dossier introuvable ou hors de votre périmètre."),
 forbidden:ROLE,permission_denied:ROLE,service_access_denied:ROLE,
 identity_denied:p("Your session is missing or has expired. Sign in with your hospital account.","Votre session est absente ou a expiré. Connectez-vous avec votre compte hospitalier."),
 csrf_denied:SESSION,origin_denied:SESSION,missing_origin:SESSION,invalid_origin:SESSION,
 workforce_shift_inactive:p("No active shift for this workspace. Check your shift with the person who manages your roster.","Aucune période de travail active pour cet espace. Vérifiez votre planning auprès de votre responsable."),
 module_not_authorized:p("This module is switched off on this deployment. An administrator must turn it on.","Ce module est désactivé sur ce déploiement. Un administrateur doit l’activer."),
 cell_not_integrated:NOT_SET_UP,
 own_access_denied:p("Nobody decides an access for themselves. Another person must do this step.","Personne ne décide d’un accès pour soi-même. Une autre personne doit faire cette étape."),
 own_access_statement_required:p("You are doing both steps. First tick that this access is not for yourself.","Vous faites les deux étapes. Cochez d’abord que cet accès n’est pas pour vous."),
 independent_checker_required:p("Another person must do this step.","Une autre personne doit faire cette étape."),
 answer_recorder_other_job:p("The hospital chose another job to record the insurer’s answer.","L’hôpital a choisi un autre poste pour enregistrer la réponse de l’assureur."),
 limit_on_a_refusal:p("A refusal has no limit. Remove the amount or choose Approved.","Un refus n’a pas de plafond. Retirez le montant ou choisissez Accordé."),
 invalid_amount:p("The amount is not valid.","Le montant n’est pas valable."),
 stale_revision:CHANGED,stale_version:CHANGED,revision_conflict:CHANGED,version_conflict:CHANGED,conflict:CHANGED,concurrent_modification:CHANGED,expected_version_mismatch:CHANGED,
 not_an_urgent_transfer:p("Only a patient sent to another hospital goes without the cashier. Record that in the patient’s record first.","Seul un patient transféré vers un autre hôpital part sans passer par la caisse. Notez-le d’abord dans son dossier."),
 night_release_closed:p("The ward releases an unpaid patient only at night, when the hospital allows it and in the hours it set. Now the cashier or hospital management does it.","Le service ne laisse sortir un patient qui n’a pas payé que la nuit, si l’hôpital le permet et aux heures qu’il a fixées. Pour l’instant, c’est la caisse ou la direction."),
 transfer_is_not_a_release:p("A transfer does not free the bed this way. Use the transfer for another bed, or record “Sent to another hospital” in the patient’s record.","Un transfert ne libère pas le lit ainsi. Utilisez le transfert pour un autre lit, ou notez « Transféré vers un autre hôpital » dans le dossier du patient."),
 death_already_recorded:p("The death of this patient is already signed. If it was signed by mistake, the records office corrects it first. Nothing was saved.","Le décès de ce patient est déjà signé. S’il a été signé par erreur, le bureau des dossiers le corrige d’abord. Rien n’a été enregistré."),
 visit_doctor_right_missing:p("Only a doctor changes the responsible doctor of a stay. Leave the doctor as it is, or ask a doctor. Nothing was saved.","Seul un médecin change le médecin responsable d’un séjour. Laissez le médecin tel quel ou demandez à un médecin. Rien n’a été enregistré."),
 visit_doctor_not_changed:p("The responsible doctor could not be changed now. Nothing was saved. Load the stay again and try once more.","Le médecin responsable n’a pas pu être changé maintenant. Rien n’a été enregistré. Rechargez le séjour et réessayez."),
 death_not_recorded:p("Record the death first. The bed is then freed without waiting for the cashier.","Enregistrez d’abord le décès. Le lit est alors libéré sans attendre la caisse."),
 invalid_payment_reason:p("Write the reason (3 to 500 letters).","Écrivez le motif (3 à 500 lettres)."),
 send_change_alone:p("Taking a check away waits for another person, so send that change on its own and save the other changes separately. Nothing was saved.","Le retrait d’un contrôle attend une autre personne : envoyez cette modification seule et enregistrez les autres à part. Rien n’a été enregistré."),
 payment_required:p("Waiting for payment: send the patient to the cashier.","En attente du paiement : envoyez le patient à la caisse."),
 payment_price_missing:p("Waiting for the bill, or no price yet: try again in a minute, or ask the cashier.","En attente de la facture, ou pas encore de prix : réessayez dans une minute, ou demandez à la caisse."),
 waiting_for_cashier:p("Waiting for the cashier: the bill is not settled. The bed is freed once the patient has paid, or once hospital management releases them.","En attente de la caisse : la facture n’est pas réglée. Le lit est libéré quand le patient a payé, ou quand la direction accorde la sortie."),
 billing_not_answering:p("Billing is not answering, so nobody can tell whether the patient has paid. The ward can go on by writing the reason.","La facturation ne répond pas : on ne sait pas si le patient a payé. Le service peut continuer en écrivant le motif."),
 financial_clearance_required:p("Discharge blocked: settle the patient's outstanding hospital balance or obtain an approved credit or exemption first.","Sortie bloquée : réglez d’abord le solde hospitalier du patient ou obtenez un crédit ou une exonération approuvé."),
};

const SUPPORT_CODE=/^[a-z0-9_.-]{1,80}$/i;

/** True when this code has its own plain sentence (not the general one). */
export function isKnownServerCode(code:unknown):boolean{
 if(typeof code!=="string")return false;
 return Object.hasOwn(KNOWN,code)||IS_LOST.test(code)||/(_not_configured|_not_deployed|_protocol_error)$/.test(code)||OUTAGE.test(code)||/^(stale_|.*_(conflict|stale|version_mismatch|revision_mismatch)$)/.test(code);
}

/** One plain sentence for a server refusal code, in the language of the screen. */
export function serverMessage(code:unknown,lang:string):string{
 const l:Lang=lang==="fr"?"fr":"en";
 const c=typeof code==="string"?code.trim():"";
 if(c&&Object.hasOwn(KNOWN,c))return KNOWN[c][l];
 if(IS_LOST.test(c))return ANSWER_LOST[l];
 if(/(_not_configured|_not_deployed)$/.test(c))return NOT_SET_UP[l];
 // Audit SY-14: any version or revision conflict says to reload and check, never a bare refusal.
 if(/^(stale_|.*_(conflict|stale|version_mismatch|revision_mismatch)$)/.test(c))return CHANGED[l];
 if(/_protocol_error$/.test(c))return NO_ANSWER[l];
 if(OUTAGE.test(c))return NOT_REACHED[l];
 const shown=SUPPORT_CODE.test(c)?c:"unknown";
 return l==="fr"
  ?"La demande n’a pas été acceptée. Vérifiez le dossier avant de réessayer. (code d’assistance : "+shown+")"
  :"The request was not accepted. Check the record before trying again. (support code: "+shown+")";
}

/** Why a write failed, after the form's own "Not saved" words; without them when the answer was lost, because it may be saved. */
export function refusedMessage(notSaved:string,code:unknown,lang:string):string{
 return refusedWith(notSaved,code,serverMessage(code,lang));
}
/** The same for a page with refusal sentences of its own: a lost answer gives only the sentence, never "Not saved" before it. */
export function refusedWith(notSaved:string,code:unknown,sentence:string):string{
 return (typeof code==="string"&&IS_LOST.test(code)?"":notSaved)+sentence;
}

/** The language the page is shown in: the shell keeps html[lang] in step with its language switch. Only for helpers that are given no language. */
export function pageLang():Lang{return typeof document!=="undefined"&&document.documentElement.lang==="fr"?"fr":"en";}

/**
 * Plain names for record states the server returns as codes (ACTIVE, DRAFT, HANDED_OVER …). These are word-for-word names of
 * workflow states, not clinical guidance. A state that is not listed is shown as its own words (underscores removed), unchanged in meaning.
 */
const STATES:Record<string,Pair>={
 PATIENT_DIED:p("The patient died","Le patient est décédé"),STAY_ENDED:p("The stay ended","Le séjour est terminé"),
 ALL:p("All","Tous"),
 ACTIVE:p("Active","Actif"),INACTIVE:p("Inactive","Inactif"),
 DRAFT:p("Draft","Brouillon"),PROPOSED:p("Proposed","Proposé"),APPROVED:p("Approved","Approuvé"),REJECTED:p("Rejected","Rejeté"),
 RETIRED:p("Retired","Retiré"),WITHDRAWN:p("Withdrawn","Retiré"),REVOKED:p("Revoked","Révoqué"),EXPIRED:p("Expired","Expiré"),
 PENDING:p("Pending","En attente"),PENDING_REVIEW:p("Pending review","En attente de revue"),SUBMITTED:p("Submitted","Soumis"),
 OPEN:p("Open","Ouvert"),CLOSED:p("Closed","Clôturé"),COMPLETED:p("Completed","Terminé"),CANCELLED:p("Cancelled","Annulé"),
 IN_PROGRESS:p("In progress","En cours"),PLANNED:p("Planned","Planifié"),READY:p("Ready","Prêt"),BLOCKED:p("Blocked","Bloqué"),
 PROVISIONAL:p("Provisional","Provisoire"),VERIFIED:p("Verified","Vérifié"),MERGED:p("Merged","Fusionné"),
 CONFIRMED:p("Confirmed","Confirmé"),UNKNOWN:p("Unknown","Inconnu"),KNOWN:p("Known","Connu"),
 REQUESTED:p("Requested","Demandé"),ACCEPTED:p("Accepted","Accepté"),DECLINED:p("Declined","Décliné"),REFUSED:p("Refused","Refusé"),
 AUTHORIZED:p("Authorized","Autorisé"),SIGNED:p("Signed","Signé"),AMENDED:p("Amended","Amendé"),
 ENTERED:p("Entered","Saisi"),ENTERED_IN_ERROR:p("Entered in error","Saisi par erreur"),
 SENT:p("Sent","Envoyé"),RECEIVED:p("Received","Reçu"),RETURNED:p("Returned","Retourné"),ISSUED:p("Issued","Délivré"),
 COLLECTED:p("Collected","Prélevé"),PROCESSED:p("Processed","Traité"),REPORTED:p("Reported","Rapporté"),
 RECOLLECT_REQUIRED:p("New collection required","Nouveau prélèvement requis"),
 HANDED_OVER:p("Handed over","Transmis"),NOT_HANDED_OVER:p("Not handed over","Non transmis"),
 BOOKED:p("Booked","Réservé"),ARRIVED:p("Arrived","Arrivé"),ATTENDED:p("Attended","Présent"),WAITING:p("Waiting","En attente"),
 CALLED:p("Called","Appelé"),OFFERED:p("Offered","Proposé"),ASSIGNED:p("Assigned","Attribué"),
 AVAILABLE:p("Available","Disponible"),RESERVED:p("Reserved","Réservé"),OCCUPIED:p("Occupied","Occupé"),
 OUT_OF_SERVICE:p("Out of service","Hors service"),IN_SERVICE:p("In service","En service"),
 ADMITTED:p("Admitted","Admis"),TRANSFERRED:p("Transferred","Transféré"),DISCHARGED:p("Discharged","Sorti"),
 DISCHARGE_PLANNED:p("Discharge planned","Sortie planifiée"),DECEASED:p("Deceased","Décédé"),
 ABSCONDED:p("Left without telling anyone","Parti sans prévenir"),TRANSFERRED_OUT:p("Sent to another hospital","Transféré vers un autre hôpital"),
 LEFT_AGAINST_ADVICE:p("Left against advice","Sorti contre avis médical"),
 ROUTINE:p("Routine","Routine"),URGENT:p("Urgent","Urgent"),EMERGENCY:p("Emergency","Urgence"),
 QUARANTINED:p("Quarantined","En quarantaine"),DISCARDED:p("Discarded","Éliminé"),HELD:p("Held","Suspendu"),
 ADMINISTERED:p("Administered","Administré"),OMITTED:p("Omitted","Omis"),PRESCRIBED:p("Prescribed","Prescrit"),
 NOT_PERFORMED:p("Not performed","Non réalisé"),PERFORMED:p("Performed","Réalisé"),
 NOT_APPLICABLE:p("Not applicable","Sans objet"),NONE:p("None","Aucun"),
 UNRESOLVED:p("Unresolved","Non résolu"),RESOLVED:p("Resolved","Résolu"),CURRENT:p("Current","Actuel"),
 STALE:p("Out of date","Périmé"),FULFILLED:p("Fulfilled","Exécuté"),
 ASSESSING:p("Assessment in progress","Évaluation en cours"),ASSESSED:p("Assessed","Évalué"),PRIORITIZED:p("Prioritized","Priorisé"),
 ADMISSION_CANCELLED:p("Admission cancelled","Admission annulée"),BED_CHANGE:p("Bed change","Changement de lit"),
 ASSIGNED_IN_ERROR:p("Assigned in error","Attribué par erreur"),
 ADMIT:p("Admit","Admettre"),TRANSFER:p("Transfer","Transférer"),DISCHARGE:p("Discharge","Autoriser la sortie"),
 SUSPECTED:p("Suspected","Suspecté"),RULED_OUT:p("Ruled out","Écarté"),
 PRIMARY:p("Primary","Principal"),SECONDARY:p("Secondary","Secondaire"),COMPLICATION:p("Complication","Complication"),
 PRELIMINARY:p("Preliminary","Préliminaire"),FINAL:p("Final","Définitif"),CORRECTED:p("Corrected","Corrigé"),INVALIDATED:p("Invalidated","Invalidé"),
 REFERENCE_RANGE:p("Reference range","Plage de référence"),PLAUSIBILITY:p("Plausibility","Plausibilité"),
 CRITICAL:p("Critical","Critique"),STALENESS:p("Staleness","Ancienneté"),
 ALLERGY:p("Allergy","Allergie"),INTOLERANCE:p("Intolerance","Intolérance"),FOOD:p("Food","Aliment"),MEDICATION:p("Medication","Médicament"),
 ENVIRONMENT:p("Environment","Environnement"),BIOLOGIC:p("Biologic","Produit biologique"),
 LOW:p("Low","Faible"),HIGH:p("High","Élevé"),UNABLE_TO_ASSESS:p("Unable to assess","Impossible à évaluer"),
 UNCONFIRMED:p("Unconfirmed","Non confirmé"),REFUTED:p("Refuted","Réfuté"),
 MILD:p("Mild","Léger"),MODERATE:p("Moderate","Modéré"),SEVERE:p("Severe","Sévère"),
 ASAP:p("As soon as possible","Dès que possible"),STAT:p("Immediate","Immédiat"),
 AMEND:p("Amendment","Amendement"),
 PRESUMED:p("Presumed","Présumé"),
 MANUAL_ENTRY:p("Manual entry","Saisie manuelle"),PARTIAL:p("Partial","Partiel"),CLEARED:p("Cleared","Validé"),
 QUANTITY:p("Number","Nombre"),TEXT:p("Text","Texte"),
 DENIED:p("Denied","Refusé"),RECONCILED:p("Reconciled","Rapproché"),NO_STOCK_EFFECT:p("No effect on stock","Sans effet sur le stock"),
 PRE_OP_VERIFIED:p("Pre-operative checks verified","Contrôles préopératoires vérifiés"),IN_PROCEDURE:p("In procedure","Intervention en cours"),
 RECOVERY:p("Recovery","Salle de réveil"),ELECTIVE:p("Elective","Programmé"),
 LEFT:p("Left","Gauche"),RIGHT:p("Right","Droite"),BILATERAL:p("Bilateral","Bilatéral"),MIDLINE:p("Midline","Médian"),
 SENDER:p("Sender","Expéditeur"),RECIPIENT:p("Recipient","Destinataire"),
 // The side a referral waits for.
 REFERRING:p("Referring team","Équipe d’origine"),RECEIVING:p("Receiving team","Équipe d’accueil"),
 // Reasons and checks of the pharmacy, reasons for prescribing despite a warning, and the kinds of nursing task.
 COUNT_GAIN:p("More found when counting","Excédent constaté au comptage"),COUNT_LOSS:p("Less found when counting","Manquant constaté au comptage"),
 EMR_FILE_CORRECTION:p("Corrected from the hospital’s own file","Corrigé d’après le fichier de l’hôpital"),
 OPENING_STOCK:p("Opening stock","Stock d’ouverture"),RETURN:p("Return","Retour"),
 SUPPLIER_DELIVERY:p("Delivery from the supplier","Livraison du fournisseur"),TRANSFER_IN:p("Received from another store","Reçu d’un autre magasin"),TRANSFER_OUT:p("Sent to another store","Envoyé à un autre magasin"),
 WARD_RETURN:p("Returned unused by a ward","Retourné non utilisé par un service"),RETURN_TO_SUPPLIER:p("Returned to the supplier","Retourné au fournisseur"),
 DAMAGED:p("Damaged or broken","Abîmé ou cassé"),LOST:p("Lost","Perdu"),STOCK_CORRECTION:p("Correction of an error","Correction d’une erreur"),
 // The reasons a stock count gives for a difference; approving the count makes movements with them.
 COUNT_VARIANCE:p("Count variance","Écart de comptage"),EXPIRED_WRITE_OFF:p("Expired write-off","Sortie pour péremption"),FOUND:p("Found","Retrouvé"),DATA_CORRECTION:p("Data correction","Correction de données"),
 // Storage places of the pharmacy (5-pharmacy.html).
 MAIN_SHELVES:p("Main shelves","Rayons principaux"),FRIDGE:p("Fridge","Réfrigérateur"),
 PRODUCT_CHECKED:p("Product checked","Produit vérifié"),LABEL_CHECKED:p("Label checked","Étiquette vérifiée"),
 NAME_CHECKED:p("Name checked","Nom vérifié"),BIRTH_DATE_CHECKED:p("Date of birth checked","Date de naissance vérifiée"),
 BENEFIT_OUTWEIGHS_RISK:p("The benefit outweighs the risk","Le bénéfice l’emporte sur le risque"),
 NO_SUITABLE_ALTERNATIVE:p("No suitable alternative","Pas d’alternative adaptée"),TOLERATED_BEFORE:p("Tolerated before","Déjà bien toléré"),
 OBSERVATION_ROUND:p("Observation round","Tour de surveillance"),MEDICATION_SUPPORT:p("Medication support","Aide à la prise des médicaments"),
 WOUND_CARE:p("Wound care","Soin de plaie"),MOBILISATION:p("Mobilisation","Mobilisation"),HYGIENE_AND_COMFORT:p("Hygiene and comfort","Hygiène et confort"),
 // The code of the one rule of the first rule package, which stays in force until two reviewers approve another.
 SYNTHETIC_HIGH_ALERT_NOTE:p("High-alert medicine","Médicament à haute surveillance"),
 LOADING:p("Loading","Chargement"),REFRESH_REQUIRED:p("Refresh required","Actualisation requise"),UNAVAILABLE:p("Unavailable","Indisponible"),
};

/** A state code as plain words in the language of the screen. Empty or missing values give a dash. */
export function stateLabel(code:unknown,lang:string):string{
 if(typeof code!=="string"||!code.trim())return "—";
 const key=code.trim().toUpperCase().replace(/[\s-]+/g,"_");
 if(Object.hasOwn(STATES,key))return STATES[key][lang==="fr"?"fr":"en"];
 // A code of an earlier set-up keeps its marker in the records; staff read the words without it.
 if(/^SYNTHETIC_./.test(key))return stateLabel(key.slice(10),lang);
 const words=code.trim().replace(/[_-]+/g," ").toLowerCase();
 return words.charAt(0).toUpperCase()+words.slice(1);
}

const OBSERVATION_STEPS:Record<string,Pair>={
 "observation.capture_numeric":p("Record numeric value","Enregistrer une valeur numérique"),
 "observation.capture_text":p("Record text value","Enregistrer une valeur en texte"),
 "observation.capture_categorical":p("Record coded value","Enregistrer une valeur codée"),
 "observation.capture_vitals":p("Record vital signs","Enregistrer les constantes"),
 "observation.capture_correction":p("Record correction","Enregistrer la correction"),
 "observation.add_metadata":p("Add details","Ajouter des détails"),
 "observation.attach_device":p("Attach device","Associer l’appareil"),
 "observation.attach_source":p("Attach source","Associer la source"),
 "observation.record_context":p("Record context","Enregistrer le contexte"),
 "observation.request_verification":p("Request verification","Demander la vérification"),
 "observation.request_recheck":p("Request recheck","Demander un nouveau contrôle"),
 "observation.verify":p("Verify","Vérifier"),
 "observation.verify_correction":p("Verify correction","Vérifier la correction"),
 "observation.reject":p("Reject","Rejeter"),
 "observation.invalidate":p("Invalidate","Invalider"),
};
/** The plain name of an observation step. A step that is not listed is shown as its own words. */
export function observationStep(operation:unknown,lang:string):string{
 if(typeof operation!=="string"||!operation)return "—";
 if(Object.hasOwn(OBSERVATION_STEPS,operation))return OBSERVATION_STEPS[operation][lang==="fr"?"fr":"en"];
 return stateLabel(operation.replace(/^observation\./,""),lang);
}
