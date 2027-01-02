/**
 * Plain English and French sentences for the refusal codes a clinical or patient-access screen can get back from its server.
 * Wording only: the code itself is never changed, sent anywhere or used for a decision here.
 * Only codes whose meaning is the same on every screen are listed. A code that is not listed keeps a safe general sentence
 * and stays visible at the end so support can trace it; its clinical meaning is never guessed.
 */
import {operationsRefusal} from "../operations/refusals.mjs";
type Lang="en"|"fr";
type Pair={en:string;fr:string};
const p=(en:string,fr:string):Pair=>({en,fr});

const NOT_UNDERSTOOD=p("Something in the form is missing or not accepted. Check what you typed and try again. Nothing was saved.","Une information manque ou n’est pas acceptée. Vérifiez votre saisie et réessayez. Rien n’a été enregistré.");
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
const NOT_SET_UP=p("This service is not set up yet in this hospital. Ask the administrator to finish the setup.","Ce service n’est pas encore configuré dans cet hôpital. Demandez à l’administrateur de terminer la configuration.");
const ROLE=p("Your role does not allow this action.","Votre rôle ne permet pas cette action.");
const SESSION=p("The session check failed. Reload the page and try again.","Le contrôle de session a échoué. Rechargez la page et réessayez.");

const OTHER_PERSON=p("You did the step before this one, so another person must do this one. Nothing was saved.","Vous avez fait l’étape précédente : une autre personne doit faire celle-ci. Rien n’a été enregistré.");
const WRONG_STEP=p("This has already moved to another step, so this action is no longer possible. Reload the page to see where it stands. Nothing was saved.","Cet élément est déjà passé à une autre étape : cette action n’est plus possible. Rechargez la page pour voir où il en est. Rien n’a été enregistré.");
const DONE=p("This is already done. Reload the page to see it.","C’est déjà fait. Rechargez la page pour le voir.");
const REASON=p("Write or choose the reason, then try again. Nothing was saved.","Écrivez ou choisissez le motif, puis réessayez. Rien n’a été enregistré.");
const SENT_TWICE=p("This was already sent with other details. Reload the page and check what is saved before trying again.","Cet envoi a déjà été fait avec d’autres informations. Rechargez la page et vérifiez ce qui est enregistré avant de réessayer.");
const SIGN_IN=p("Your access has to be checked again. Reload the page, or sign in again.","Votre accès doit être vérifié de nouveau. Rechargez la page ou reconnectez-vous.");

const KNOWN:Record<string,Pair>={
 // What the clinical, appointment and referral services refuse on an ordinary day (tests/refusals_say_what_to_do.test.mjs).
 maker_checker_violation:OTHER_PERSON,maker_checker:OTHER_PERSON,maker_checker_same_person:OTHER_PERSON,separation_of_duties:OTHER_PERSON,self_review_refused:OTHER_PERSON,
 self_receipt_refused:OTHER_PERSON,self_close_refused:OTHER_PERSON,self_record_refused:OTHER_PERSON,self_scan_refused:OTHER_PERSON,self_approval:OTHER_PERSON,
 self_approval_refused:OTHER_PERSON,independent_verification_required:OTHER_PERSON,independent_check_required:OTHER_PERSON,witness_same_as_actor:OTHER_PERSON,
 illegal_state:WRONG_STEP,invalid_transition:WRONG_STEP,invalid_state:WRONG_STEP,task_state:WRONG_STEP,order_state:WRONG_STEP,
 result_state:WRONG_STEP,specimen_state:WRONG_STEP,plan_state:WRONG_STEP,policy_not_pending:WRONG_STEP,policy_not_proposed:WRONG_STEP,
 policy_not_draft:WRONG_STEP,policy_not_active:WRONG_STEP,config_not_proposed:WRONG_STEP,config_not_active:WRONG_STEP,config_not_draft:WRONG_STEP,
 plan_not_draft:WRONG_STEP,plan_not_active:WRONG_STEP,revision_not_pending:WRONG_STEP,not_provisional:WRONG_STEP,quarantine_resolved:WRONG_STEP,
 quarantine_not_released:WRONG_STEP,proposal_open:WRONG_STEP,proposal_pending:WRONG_STEP,no_longer_open:WRONG_STEP,appointment_closed:WRONG_STEP,
 referral_terminal:WRONG_STEP,specimen_closed:WRONG_STEP,diagnosis_closed:WRONG_STEP,order_not_active:WRONG_STEP,formulary_entry_not_active:WRONG_STEP,
 ticket_already_decided:WRONG_STEP,notification_closed:WRONG_STEP,alert_closed:WRONG_STEP,request_cancelled:WRONG_STEP,not_review_required:WRONG_STEP,
 already_decided:DONE,already_recorded:DONE,already_released:DONE,already_revoked:DONE,already_withdrawn:DONE,
 already_accepted:DONE,already_arrived:DONE,already_ended:DONE,already_notified:DONE,already_acknowledged:DONE,
 already_answered:DONE,already_linked:DONE,already_listed:DONE,already_planned:DONE,already_started:DONE,
 already_reentered:DONE,already_consulted:DONE,already_sent_again:DONE,already_told_another_way:DONE,dose_already_recorded:DONE,
 scan_already_recorded:DONE,report_already_decided:DONE,report_already_exists:DONE,dispense_already_ticketed:DONE,action_already_recorded:DONE,
 reason_required:REASON,invalid_reason:REASON,invalid_reason_code:REASON,reason_not_allowed:REASON,review_note_required:REASON,
 gap_reason_required:REASON,invalid_override:REASON,interaction_override_required:REASON,
 command_id_reused:SENT_TWICE,idempotency_collision:SENT_TWICE,
 grant_expired:SIGN_IN,identity_proof_expired:SIGN_IN,identity_proof_replayed:SIGN_IN,invalid_identity_proof:SIGN_IN,identity_proof_not_for_you:SIGN_IN,
 patient_merged:p("This patient record was joined to another one. Open the record in use and continue there. Nothing was saved.","Ce dossier a été fusionné avec un autre. Ouvrez le dossier en usage et continuez-y. Rien n’a été enregistré."),
 patient_not_found:p("No patient matches. Check the name or the number, then search again.","Aucun patient ne correspond. Vérifiez le nom ou le numéro, puis recherchez de nouveau."),
 invalid_lookup:p("Type at least two letters of the name, or the whole number.","Saisissez au moins deux lettres du nom, ou le numéro complet."),
 implausible_birth_date:p("This date of birth is not possible. Check the day, the month and the year.","Cette date de naissance n’est pas possible. Vérifiez le jour, le mois et l’année."),
 verified_requires_correction:p("The identity of this patient is already verified. Use “Correct the identity” and write why.","L’identité de ce patient est déjà vérifiée. Utilisez la correction d’identité et écrivez pourquoi."),
 registration_refused:p("The patient was not registered: your job does not allow it, or the details were refused. Check them, or ask reception.","Le patient n’a pas été enregistré : votre poste ne le permet pas, ou les informations ont été refusées. Vérifiez-les ou adressez-vous à l’accueil."),
 encounter_unverified:p("The visit of this patient could not be checked. Reload the page and try again. Nothing was saved.","La visite de ce patient n’a pas pu être vérifiée. Rechargez la page et réessayez. Rien n’a été enregistré."),
 encounter_patient_mismatch:p("STOP. This visit belongs to another patient. Open the patient again from the list. Nothing was saved.","STOP. Cette visite appartient à un autre patient. Rouvrez le patient depuis la liste. Rien n’a été enregistré."),
 admission_not_requested:p("No admission is asked for this patient. The doctor asks for it first with “Admit a patient”.","Aucune hospitalisation n’est demandée pour ce patient. Le médecin la demande d’abord avec « Admettre un patient »."),
 patient_not_in_bed:p("This patient is not in a bed now. Reload the list.","Ce patient n’occupe pas de lit en ce moment. Rechargez la liste."),
 bed_occupied:p("Another patient is in this bed. Choose a free bed.","Un autre patient occupe ce lit. Choisissez un lit libre."),
 ward_closed:p("This ward is closed. Choose another ward.","Ce service est fermé. Choisissez un autre service."),
 differential_must_be_suspected:p("A possible other diagnosis is always “Suspected”. Choose Suspected, or record it as a diagnosis of its own.","Un diagnostic différentiel est toujours « Suspecté ». Choisissez Suspecté, ou notez-le comme un diagnostic à part."),
 invalid_differential:p("The main diagnosis of this line is no longer active. Reload the diagnoses and choose again.","Le diagnostic principal de cette ligne n’est plus actif. Rechargez les diagnostics et choisissez de nouveau."),
 prescriber_required:p("Only a prescriber changes the resuscitation status. Ask the doctor. Nothing was saved.","Seul un prescripteur modifie la décision de réanimation. Demandez au médecin. Rien n’a été enregistré."),
 action_required:p("This result is critical: choose what you do for the patient, then sign.","Ce résultat est critique : choisissez ce que vous faites pour le patient, puis signez."),
 unknown_action:p("This choice is no longer on the hospital’s list. Reload the page and choose again.","Ce choix ne figure plus sur la liste de l’hôpital. Rechargez la page et choisissez de nouveau."),
 plan_empty:p("This care plan has no goal and no care yet. Write at least one, then send it.","Ce plan de soins n’a encore ni objectif ni soin. Écrivez-en au moins un, puis envoyez-le."),
 revision_pending:p("A new version of this care plan already waits for a decision. Decide it first.","Une nouvelle version de ce plan de soins attend déjà une décision. Décidez-la d’abord."),
 open_tasks_exist:p("This care plan still has tasks to do. Finish or cancel them first.","Ce plan de soins a encore des tâches à faire. Terminez-les ou annulez-les d’abord."),
 verification_not_required:p("This task needs no second check. Reload the list.","Cette tâche n’a pas besoin d’un second contrôle. Rechargez la liste."),
 invalid_task_reference:p("One of the tasks belongs to another patient. Reload the handover and choose the tasks again.","Une des tâches appartient à un autre patient. Rechargez la transmission et choisissez de nouveau les tâches."),
 not_designated_receiver:p("This handover is addressed to another colleague. Only that person, or a colleague the hospital allows, receives it.","Cette transmission est adressée à un autre collègue. Seule cette personne, ou un collègue autorisé par l’hôpital, la reçoit."),
 not_sender:p("Only the person who wrote this handover can do this.","Seule la personne qui a écrit cette transmission peut le faire."),
 not_assignee:p("This task is given to another colleague. Ask them, or the head of the ward.","Cette tâche est confiée à un autre collègue. Adressez-vous à cette personne ou au responsable du service."),
 filter_required:p("Choose a ward or a person first.","Choisissez d’abord un service ou une personne."),
 invalid_recorded_at:p("The time cannot be in the future or before the patient’s arrival. Correct it. Nothing was saved.","L’heure ne peut pas être dans le futur ni avant l’arrivée du patient. Corrigez-la. Rien n’a été enregistré."),
 invalid_occurred_at:p("The time of the event cannot be in the future. Correct it. Nothing was saved.","L’heure de l’événement ne peut pas être dans le futur. Corrigez-la. Rien n’a été enregistré."),
 invalid_measure:p("This measurement is not possible. Check the number and the unit. Nothing was saved.","Cette mesure n’est pas possible. Vérifiez le nombre et l’unité. Rien n’a été enregistré."),
 invalid_dose_value:p("Write the dose as a number greater than zero. Nothing was saved.","Écrivez la dose sous forme d’un nombre supérieur à zéro. Rien n’a été enregistré."),
 dose_not_administered:p("This dose was not given, so no effect can be noted.","Cette dose n’a pas été donnée : aucun effet ne peut être noté."),
 dose_not_replaceable:p("This dose cannot be moved to another time any more. Reload the medication list.","Cette dose ne peut plus être déplacée à une autre heure. Rechargez la liste des médicaments."),
 new_time_not_allowed:p("This new time is not allowed for this dose. Choose a later time, before the next dose.","Cette nouvelle heure n’est pas permise pour cette dose. Choisissez une heure plus tardive, avant la dose suivante."),
 not_given_unconfirmed:p("First confirm that the dose was not given. Nothing was saved.","Confirmez d’abord que la dose n’a pas été donnée. Rien n’a été enregistré."),
 no_round_times:p("The times of the medication rounds are not set yet. Ask the head nurse or the administrator.","Les heures des tournées de médicaments ne sont pas encore réglées. Adressez-vous au major ou à l’administrateur."),
 order_not_as_needed:p("This medicine has fixed times. Record the dose on its time.","Ce médicament a des heures fixes. Notez la dose à son heure."),
 interaction_screening_not_acknowledged:p("Read the interaction check and tick that you have read it. Nothing was signed.","Lisez le contrôle des interactions et cochez que vous l’avez lu. Rien n’a été signé."),
 interaction_contraindicated:p("An interaction on the hospital’s list stops this medicine. Choose another medicine. Nothing was signed.","Une interaction de la liste de l’hôpital interdit ce médicament. Choisissez un autre médicament. Rien n’a été signé."),
 formulary_unavailable:p("The hospital’s list of medicines cannot be read, so the medicine was not checked. Try again in a moment.","La liste des médicaments de l’hôpital ne peut pas être lue : le médicament n’a pas été contrôlé. Réessayez dans un instant."),
 reconciliation_open:p("The list of the patient’s own medicines is still being checked. Finish it first.","La liste des médicaments habituels du patient est encore en cours de vérification. Terminez-la d’abord."),
 unresolved_lines:p("Decide every medicine on the list first: continue, change or stop.","Décidez d’abord de chaque médicament de la liste : continuer, modifier ou arrêter."),
 no_authorized_decision:p("The pharmacist has not released this medicine yet. Wait for the release.","Le pharmacien n’a pas encore libéré ce médicament. Attendez la libération."),
 quantity_exceeds_ticket:p("This is more than the quantity released. Correct the quantity.","C’est plus que la quantité libérée. Corrigez la quantité."),
 release_quantity_exceeded:p("This is more than the quantity prescribed. Correct the quantity.","C’est plus que la quantité prescrite. Corrigez la quantité."),
 ticket_binding_mismatch:p("STOP. This release is for another patient or another prescription. Nothing was given out.","STOP. Cette libération concerne un autre patient ou une autre ordonnance. Rien n’a été délivré."),
 no_open_stop:p("This medicine is not on hold any more. Reload the list.","Ce médicament n’est plus suspendu. Rechargez la liste."),
 condition_not_acceptable:p("The sample cannot be used as it is. Refuse it with a reason, and ask for a new one.","L’échantillon n’est pas utilisable en l’état. Refusez-le avec un motif et demandez-en un nouveau."),
 test_not_configured:p("This test is not in use in the hospital’s laboratory yet. Ask the laboratory. Nothing was requested.","Cet examen n’est pas encore en service au laboratoire de l’hôpital. Adressez-vous au laboratoire. Rien n’a été demandé."),
 configuration_empty:p("The laboratory has no test in use yet. The laboratory manager adds them in the laboratory settings.","Le laboratoire n’a encore aucun examen en service. Le responsable du laboratoire les ajoute dans les paramètres du laboratoire."),
 panel_definition_required:p("Write which tests belong to this group first.","Indiquez d’abord les examens de ce groupe."),
 no_verified_amendment:p("No validated correction exists for this report. Correct the result and have it validated first.","Aucune correction validée n’existe pour ce compte rendu. Corrigez le résultat et faites-le d’abord valider."),
 retirement_proposal_required:p("This hospital asks for a second person here. Send a request to withdraw it; another person approves.","Cet hôpital demande une seconde personne ici. Envoyez une demande de retrait ; une autre personne l’approuve."),
 supervisor_required:p("Only the head of the laboratory can do this.","Seul le responsable du laboratoire peut le faire."),
 validator_job_required:p("Your job is not one of those this hospital lets validate laboratory results.","Votre poste ne fait pas partie de ceux que cet hôpital autorise à valider les résultats de laboratoire."),
 invalid_match:p("Scan or type the sample number, and write how you checked it (3 letters or more).","Scannez ou saisissez le numéro de l’échantillon, et écrivez comment vous l’avez vérifié (3 lettres ou plus)."),
 invalid_receipt:p("Scan or type the number on the label of the tube.","Scannez ou saisissez le numéro écrit sur l’étiquette du tube."),
 machine_out_of_service:p("This machine is out of service. Choose another one. Nothing was saved.","Cet appareil est hors service. Choisissez-en un autre. Rien n’a été enregistré."),
 contrast_answer_required:p("Say whether contrast was given. Nothing was saved.","Indiquez si un produit de contraste a été injecté. Rien n’a été enregistré."),
 study_not_acquired:p("The images are not taken yet, so there is nothing to report.","Les images ne sont pas encore faites : il n’y a rien à interpréter."),
 viewer_session_refused:p("The images could not be opened. Open them again from the patient’s examination.","Les images n’ont pas pu être ouvertes. Rouvrez-les depuis l’examen du patient."),
 seal_unavailable:p("The values cannot be kept safely now, so nothing was saved. Tell the administrator.","Les valeurs ne peuvent pas être conservées en sécurité pour le moment : rien n’a été enregistré. Prévenez l’administrateur."),
 triage_busy:p("Triage is very busy. Wait a few seconds and try again.","Le triage est très sollicité. Attendez quelques secondes et réessayez."),
 day_step_not_in_plan:p("This step is no longer in the day plan. Reload the page.","Cette étape ne figure plus dans le programme de la journée. Rechargez la page."),
 restricted_source:p("The records behind this figure are protected and are not shown here.","Les dossiers derrière ce chiffre sont protégés et ne s’affichent pas ici."),
 encounter_requires_arrival:p("Mark the patient as arrived first, then open the visit.","Notez d’abord l’arrivée du patient, puis ouvrez la visite."),
 slot_not_open:p("This time is no longer free. Choose another time.","Cet horaire n’est plus libre. Choisissez un autre horaire."),
 slot_in_use:p("A patient is booked at this time. Move the appointment first.","Un patient a rendez-vous à cet horaire. Déplacez d’abord le rendez-vous."),
 invalid_visit_minutes:p("Check the length of a visit: it must fit in the working hours.","Vérifiez la durée d’une consultation : elle doit tenir dans les heures de travail."),
 resource_not_active:p("This room, clinic or person takes no appointments now. Choose another.","Cette salle, cette consultation ou cette personne ne prend pas de rendez-vous en ce moment. Choisissez-en une autre."),
 reminder_channel_unavailable:p("Reminders are not sent from here yet. Call the patient.","Les rappels ne partent pas encore d’ici. Appelez le patient."),
 proxy_consent_unavailable:p("The permission of the family member could not be checked. Nothing was saved.","L’autorisation du proche n’a pas pu être vérifiée. Rien n’a été enregistré."),
 roster_feed_unavailable:p("The staff roster cannot be read now. Try again in a moment.","Le planning du personnel ne peut pas être lu pour le moment. Réessayez dans un instant."),
 grant_denied:p("Your job does not allow this action. Ask your head of department.","Votre poste ne permet pas cette action. Adressez-vous à votre chef de service."),
 capacity_required:p("Say which bed or place you have for the patient.","Indiquez le lit ou la place disponible pour le patient."),
 transport_required:p("Choose how the patient travels.","Choisissez le moyen de transport du patient."),
 returned_advice_required:p("Add the advice letter of the receiving hospital first.","Joignez d’abord la lettre d’avis de l’hôpital receveur."),
 invalid_response_deadline:p("The time limit for the answer must be later than now.","Le délai de réponse doit être dans le futur."),
 message_required:p("Write the message first.","Écrivez d’abord le message."),
 validator_jobs_without_holder:p("Nobody in the hospital holds any of the ticked jobs now, so nobody could validate a result. Give somebody one of these jobs first, or tick a job that somebody holds.","Personne dans l’hôpital n’occupe actuellement un des postes cochés : personne ne pourrait valider un résultat. Attribuez d’abord un de ces postes, ou cochez un poste occupé."),
 self_grant_refused:p("Nobody gives a right to themselves. Another person must do this step.","Personne ne s’accorde un droit à soi-même. Une autre personne doit faire cette étape."),
 partial_reason_required:p("Write why only a part of the medicine is given.","Écrivez pourquoi une partie seulement du médicament est remise."),
 rule_evaluator_unconfigured:p("The automatic safety checks are not ready in this hospital yet, so nothing was signed. Tell the pharmacist or the administrator.","Les contrôles automatiques de sécurité ne sont pas encore prêts dans cet hôpital : rien n’a été signé. Prévenez le pharmacien ou l’administrateur."),
 safety_inputs_incomplete:p("The allergies, weight or other facts needed for the safety check are missing. Record them first.","Les allergies, le poids ou d’autres informations nécessaires au contrôle de sécurité manquent. Notez-les d’abord."),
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
 job_not_picked:p("Your job is not picked for this step. An administrator picks the jobs in the control panel.","Votre poste n’est pas choisi pour cette étape. Un administrateur choisit les postes dans le panneau de contrôle."),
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
 connection_settings_unavailable:NOT_REACHED,roster_feed_invalid:NOT_REACHED,m32_provider_unavailable:NOT_REACHED,override_governance_unavailable:ROLE,payload_invalid:NOT_UNDERSTOOD,input_not_registered:NOT_SET_UP,command_outcome_unavailable:ANSWER_LOST,
 unavailable:NOT_REACHED,database_unavailable:NOT_REACHED,roster_unavailable:NOT_REACHED,scheduling_unavailable:NOT_REACHED,visit_unavailable:NOT_REACHED,worklist_unavailable:NOT_REACHED,
 not_found:p("This record was not found, or your job does not open it. Check the number, or reload the list.","Ce dossier est introuvable, ou votre poste ne permet pas de l’ouvrir. Vérifiez le numéro ou rechargez la liste."),
 forbidden:ROLE,permission_denied:ROLE,service_access_denied:ROLE,
 identity_denied:p("Your session is missing or has expired. Sign in with your hospital account.","Votre session est absente ou a expiré. Connectez-vous avec votre compte hospitalier."),
 csrf_denied:SESSION,origin_denied:SESSION,missing_origin:SESSION,invalid_origin:SESSION,
 workforce_shift_inactive:p("No active shift for this workspace. Check your shift with the person who manages your roster.","Aucune période de travail active pour cet espace. Vérifiez votre planning auprès de votre responsable."),
 module_not_authorized:p("This part of Medicuria is switched off in this hospital. Ask the administrator.","Cette partie de Medicuria est désactivée dans cet hôpital. Adressez-vous à l’administrateur."),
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
 return Object.hasOwn(KNOWN,code)||operationsRefusal(code,"en")!==null||IS_LOST.test(code)||/(_not_configured|_not_deployed|_unconfigured|_protocol_error)$|^invalid_[a-z0-9_]+$/.test(code)||OUTAGE.test(code)||/^(stale_|.*_(conflict|stale|version_mismatch|revision_mismatch)$)/.test(code);
}

/** One plain sentence for a server refusal code, in the language of the screen. */
export function serverMessage(code:unknown,lang:string):string{
 const l:Lang=lang==="fr"?"fr":"en";
 const c=typeof code==="string"?code.trim():"";
 if(c&&Object.hasOwn(KNOWN,c))return KNOWN[c][l];
 if(IS_LOST.test(c))return ANSWER_LOST[l];
 // The stores, purchases, equipment and message services have their own list; any page that gets one of their codes says the same words.
 const operations=operationsRefusal(c,l);
 if(operations)return operations;
 if(/(_not_configured|_not_deployed|_unconfigured)$/.test(c))return NOT_SET_UP[l];
 // Every service names a detail it does not accept "invalid_" and the detail: the person checks the form.
 if(/^invalid_[a-z0-9_]+$/.test(c))return NOT_UNDERSTOOD[l];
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
