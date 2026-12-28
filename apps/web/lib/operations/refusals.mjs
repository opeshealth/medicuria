/**
 * Plain EN/FR sentences for the refusal codes the operations service returns to the operations workbench. Display only: the codes
 * and the rules behind them are unchanged. A code without a sentence gets one safe sentence and the code as a support reference,
 * shown apart — staff never read a raw code as the message.
 */
const M={
 approver_must_be_independent:["The person who proposed this change cannot decide it. Another authorised person must decide. Nothing was saved.","L'auteur de la proposition ne peut pas en décider. Une autre personne autorisée doit décider. Rien n'a été enregistré."],
 invalid_setting_value:["This value or reason is not accepted. Check the allowed range and give a reason of 5 to 300 characters. Nothing was saved.","Cette valeur ou ce motif n'est pas accepté. Vérifiez la plage autorisée et indiquez un motif de 5 à 300 caractères. Rien n'a été enregistré."],
 decision_already_made:["Someone already decided this. Refresh the list.","Quelqu'un a déjà décidé. Actualisez la liste."],
 plan_decision_pending:["A version of this plan is already waiting for a decision. Decide it first.","Une version de ce plan attend déjà une décision. Décidez-la d'abord."],
 interval_exceeds_policy:["The interval is longer than the approved policy for this safety class. Nothing was saved.","L'intervalle dépasse la politique approuvée pour cette classe de sécurité. Rien n'a été enregistré."],
 calibration_interval_exceeds_policy:["The calibration interval is longer than the approved policy for this safety class. Nothing was saved.","L'intervalle d'étalonnage dépasse la politique approuvée pour cette classe de sécurité. Rien n'a été enregistré."],
 planner_lease_held:["The planner is already running. Try again in a few minutes.","Le planificateur est déjà en cours d'exécution. Réessayez dans quelques minutes."],
 plan_exists_use_new_version:["This equipment already has a plan. Propose a new version of that plan instead.","Cet équipement a déjà un plan. Proposez plutôt une nouvelle version de ce plan."],
 invalid_service_type:["Choose a service type from the list.","Choisissez un type d'intervention dans la liste."],
 asset_retired:["This equipment is retired and cannot be planned.","Cet équipement est retiré du service et ne peut pas être planifié."],
 plan_retired:["This plan is retired.","Ce plan est retiré."],
 invalid_interval:["Enter a service interval of 1 to 730 days.","Saisissez un intervalle d'entretien de 1 à 730 jours."],
 invalid_calibration_interval:["Enter a calibration interval of 1 to 1095 days.","Saisissez un intervalle d'étalonnage de 1 à 1095 jours."],
 calibration_not_in_service_type:["This service type has no calibration; leave the calibration interval empty.","Ce type d'intervention ne comporte pas d'étalonnage ; laissez l'intervalle d'étalonnage vide."],
 invalid_calendar_rule:["Choose what happens when the date falls on a weekend.","Choisissez ce qui se passe quand la date tombe un week-end."],
 patient_transfer_consent_required:["The patient's consent to the transfer is not confirmed for this trip. Enter its reference under Patient transfer consent once the hospital's consent record confirms it. A hospital that does not need this check switches it off in Hospital settings (transport supervisor). Nothing was saved.","Le consentement du patient au transfert n'est pas confirmé pour ce trajet. Saisissez sa référence sous le consentement au transfert une fois confirmé par le registre des consentements de l'hôpital. Un hôpital qui ne demande pas ce contrôle le désactive dans les paramètres de l'hôpital (responsable du transport). Rien n'a été enregistré."],
 receiving_facility_acceptance_required:["The receiving hospital's acceptance is not confirmed for this trip. Enter its reference once the receiving hospital has confirmed it. A hospital that does not need this check switches it off in Hospital settings (transport supervisor). Nothing was saved.","L'acceptation de l'hôpital receveur n'est pas confirmée pour ce trajet. Saisissez sa référence une fois confirmée par l'hôpital receveur. Un hôpital qui ne demande pas ce contrôle le désactive dans les paramètres de l'hôpital (responsable du transport). Rien n'a été enregistré."],
 vehicle_check_required:["This vehicle has no signed check that is recent enough. Record and sign one under Vehicle checks, then dispatch. Nothing was saved.","Ce véhicule n'a pas de contrôle signé assez récent. Faites et signez un contrôle dans Contrôles du véhicule, puis envoyez. Rien n'a été enregistré."],
 vehicle_out_of_service:["This vehicle is out of service. Choose another one, or return it to service first. Nothing was saved.","Ce véhicule est hors service. Choisissez-en un autre, ou remettez-le d'abord en service. Rien n'a été enregistré."],
 vehicle_fault_open:["A fault of this vehicle is not fixed yet. Choose another one, or mark the fault as fixed under Vehicle checks. Nothing was saved.","Une panne de ce véhicule n'est pas encore réparée. Choisissez-en un autre, ou marquez la panne comme réparée dans Contrôles du véhicule. Rien n'a été enregistré."],
 vehicle_check_required_reason:["This vehicle has no signed check that is recent enough. Choose another one. In this emergency it may still leave: write why under 'Emergency: why it leaves anyway'. Nothing was saved.","Ce véhicule n'a pas de contrôle signé assez récent. Choisissez-en un autre. Dans cette urgence, il peut quand même partir : écrivez pourquoi sous « Urgence : pourquoi il part quand même ». Rien n'a été enregistré."],
 vehicle_out_of_service_reason:["This vehicle is out of service. Choose another one. In this emergency it may still leave: write why under 'Emergency: why it leaves anyway'. Nothing was saved.","Ce véhicule est hors service. Choisissez-en un autre. Dans cette urgence, il peut quand même partir : écrivez pourquoi sous « Urgence : pourquoi il part quand même ». Rien n'a été enregistré."],
 vehicle_fault_open_reason:["A fault of this vehicle is not fixed yet. Choose another one. In this emergency it may still leave: write why under 'Emergency: why it leaves anyway'. Nothing was saved.","Une panne de ce véhicule n'est pas encore réparée. Choisissez-en un autre. Dans cette urgence, il peut quand même partir : écrivez pourquoi sous « Urgence : pourquoi il part quand même ». Rien n'a été enregistré."],
 invalid_vehicle_reason:["Write why the vehicle leaves anyway in 3 to 500 letters. Nothing was saved.","Écrivez pourquoi le véhicule part quand même, en 3 à 500 lettres. Rien n'a été enregistré."],
 workforce_grant_not_current:["Your new rights are arriving. Wait a few seconds and try again. Nothing was saved.","Vos nouveaux droits arrivent. Attendez quelques secondes et réessayez. Rien n'a été enregistré."],
 capability_denied:["Your role does not allow this action. Nothing was saved.","Votre rôle ne permet pas cette action. Rien n'a été enregistré."],
 permission_denied:["Your role does not allow this action. Nothing was saved.","Votre rôle ne permet pas cette action. Rien n'a été enregistré."],
 scope_denied:["This record belongs to another facility or unit. Nothing was saved.","Ce dossier relève d'un autre établissement ou service. Rien n'a été enregistré."],
 record_type_denied:["This kind of record cannot be used here. Nothing was saved.","Ce type de dossier ne peut pas être utilisé ici. Rien n'a été enregistré."],
 transition_denied:["This step is not allowed from the record's current status. Nothing was saved.","Cette étape n'est pas permise depuis le statut actuel du dossier. Rien n'a été enregistré."],
 maker_checker_denied:["This step must be done by a different person from the one who created the record. Nothing was saved.","Cette étape doit être faite par une autre personne que celle qui a créé le dossier. Rien n'a été enregistré."],
 stale_version:["Someone else changed this record. Refresh, check it, then try again. Nothing was saved.","Une autre personne a modifié ce dossier. Actualisez, vérifiez-le, puis réessayez. Rien n'a été enregistré."],
 not_found:["This record was not found. Refresh the list.","Ce dossier est introuvable. Actualisez la liste."],
 workforce_shift_inactive:["You are not on an active shift. Nothing was saved.","Vous n'êtes pas en service actif. Rien n'a été enregistré."],
 grant_expired:["Your access has expired. Sign in again.","Votre accès a expiré. Reconnectez-vous."],
 identity_denied:["Your hospital sign-in could not be checked. Sign in again.","Votre connexion hospitalière n'a pas pu être vérifiée. Reconnectez-vous."],
 csrf_denied:["Your session could not be confirmed. Reload the page and try again. Nothing was saved.","Votre session n'a pas pu être confirmée. Rechargez la page et réessayez. Rien n'a été enregistré."],
 idempotency_collision:["This request was already sent with different details. Nothing new was saved. Refresh and check the record.","Cette demande a déjà été envoyée avec d'autres informations. Rien de nouveau n'a été enregistré. Actualisez et vérifiez le dossier."],
 idempotency_result_superseded:["This request was already handled and the record has changed since. Refresh and check the record.","Cette demande a déjà été traitée et le dossier a changé depuis. Actualisez et vérifiez le dossier."],
 idempotency_key_required:["The request was incomplete. Nothing was saved; try again.","La demande était incomplète. Rien n'a été enregistré ; réessayez."],
 invalid_fields:["Some details are not valid. Check each field. Nothing was saved.","Certaines informations ne sont pas valides. Vérifiez chaque champ. Rien n'a été enregistré."],
 required_business_field_missing:["A required detail is missing. Fill in every required field. Nothing was saved.","Une information obligatoire manque. Remplissez chaque champ obligatoire. Rien n'a été enregistré."],
 title_required:["Enter a title. Nothing was saved.","Saisissez un titre. Rien n'a été enregistré."],
 invalid_reference:["One of the references is not valid. Nothing was saved.","L'une des références n'est pas valide. Rien n'a été enregistré."],
 untrusted_value_type:["One of the values is not of the expected kind. Nothing was saved.","L'une des valeurs n'est pas du type attendu. Rien n'a été enregistré."],
 trusted_evidence_required:["This step needs evidence confirmed by its independent source first. Nothing was saved.","Cette étape exige d'abord une preuve confirmée par sa source indépendante. Rien n'a été enregistré."],
 trusted_evidence_reference_required:["This step needs a confirmed evidence reference. Nothing was saved.","Cette étape exige une référence de preuve confirmée. Rien n'a été enregistré."],
 trusted_receipt_required:["This step needs a confirmed goods receipt. Nothing was saved.","Cette étape exige une réception de marchandises confirmée. Rien n'a été enregistré."],
 invalid_document_digest:["The document fingerprint does not match. Nothing was saved.","L'empreinte du document ne correspond pas. Rien n'a été enregistré."],
 invalid_template_definition:["The template is not complete or not valid. Nothing was saved.","Le modèle est incomplet ou non valide. Rien n'a été enregistré."],
 template_not_draft:["Only a draft template can be changed. Nothing was saved.","Seul un modèle en brouillon peut être modifié. Rien n'a été enregistré."],
 unsupported_document_language:["This document language is not offered. Nothing was saved.","Cette langue de document n'est pas proposée. Rien n'a été enregistré."],
 signature_provider_disabled:["Electronic signature is not switched on for this hospital. Nothing was saved.","La signature électronique n'est pas activée pour cet hôpital. Rien n'a été enregistré."],
 signature_cannot_be_client_declared:["A signature can only come from the signing service. Nothing was saved.","Une signature ne peut provenir que du service de signature. Rien n'a été enregistré."],
 movement_not_allowed:["This stock movement is not allowed here. Nothing was saved.","Ce mouvement de stock n'est pas permis ici. Rien n'a été enregistré."],
 invalid_stock_movement:["This stock movement is not valid. Nothing was saved.","Ce mouvement de stock n'est pas valide. Rien n'a été enregistré."],
 invalid_stock_quantity:["The quantity is not valid. Nothing was saved.","La quantité n'est pas valide. Rien n'a été enregistré."],
 negative_quantity:["The quantity cannot be below zero. Nothing was saved.","La quantité ne peut pas être négative. Rien n'a été enregistré."],
 negative_amount:["The amount cannot be below zero. Nothing was saved.","Le montant ne peut pas être négatif. Rien n'a été enregistré."],
 stale_stock_balance:["The stock balance changed meanwhile. Refresh and try again. Nothing was saved.","Le solde du stock a changé entre-temps. Actualisez et réessayez. Rien n'a été enregistré."],
 stock_balance_not_found:["No stock is recorded for this lot and bin. Nothing was saved.","Aucun stock n'est enregistré pour ce lot et cet emplacement. Rien n'a été enregistré."],
 overrelease_denied:["More is being released than is reserved. Nothing was saved.","La quantité libérée dépasse la quantité réservée. Rien n'a été enregistré."],
 unreserved_issue_denied:["Stock must be reserved before it is issued. Nothing was saved.","Le stock doit être réservé avant d'être délivré. Rien n'a été enregistré."],
 stock_not_released:["This stock has not been released for use. Nothing was saved.","Ce stock n'a pas été libéré pour l'utilisation. Rien n'a été enregistré."],
 lot_expired:["This lot has expired. Nothing was saved.","Ce lot est périmé. Rien n'a été enregistré."],
 return_provenance_required:["A return must name where the stock came from. Nothing was saved.","Un retour doit indiquer la provenance du stock. Rien n'a été enregistré."],
 signed_adjustment_review_required:["A stock adjustment needs a signed review by a second person. Nothing was saved.","Un ajustement de stock exige une revue signée par une seconde personne. Rien n'a été enregistré."],
 warranty_before_installation:["The warranty cannot end before the installation date. Nothing was saved.","La garantie ne peut pas finir avant la date d'installation. Rien n'a été enregistré."],
 invalid_work_severity:["Choose a work order severity from the list. Nothing was saved.","Choisissez une gravité d'ordre de travail dans la liste. Rien n'a été enregistré."],
 invalid_schedule:["The date or the schedule is not valid. A message can only be planned in the future, within the days the hospital allows. Nothing was saved.","La date ou le calendrier n'est pas valide. Un message ne se planifie que dans le futur, dans les jours autorisés par l'hôpital. Rien n'a été enregistré."],
 invalid_timezone:["The time zone is not valid. Nothing was saved.","Le fuseau horaire n'est pas valide. Rien n'a été enregistré."],
 unknown_module:["This work area is not available. Nothing was saved.","Ce domaine de travail n'est pas disponible. Rien n'a été enregistré."],
 database_role_denied:["The service is not set up correctly. Nothing was saved; tell the system administrator.","Le service n'est pas configuré correctement. Rien n'a été enregistré ; prévenez l'administrateur du système."],
 workforce_grant_source_not_integrated:["Staff shifts are not connected yet, so this cannot be checked. Nothing was saved.","Les gardes du personnel ne sont pas encore connectées : la vérification est impossible. Rien n'a été enregistré."],
 operations_unavailable:["The service is not available at the moment. Try again later.","Le service est indisponible pour le moment. Réessayez plus tard."],
 operations_upstream_unavailable:["The service is not available at the moment. Try again later.","Le service est indisponible pour le moment. Réessayez plus tard."],
 operations_identity_not_configured:["Hospital sign-in is not set up here. Tell the system administrator.","La connexion hospitalière n'est pas configurée ici. Prévenez l'administrateur du système."],
 route_denied:["This request is not offered here.","Cette demande n'est pas proposée ici."],
 payload_too_large:["The request is too large. Shorten the text and try again.","La demande est trop volumineuse. Raccourcissez le texte et réessayez."]
};
const CODE=/^[A-Za-z0-9_.:-]{1,80}$/;
// A save whose answer was lost (lib/answer-lost.ts) may be saved: never "Nothing was saved". The same words as lib/clinical/server-message.ts.
const LOST=/(?:^|_)answer_lost$/;
const LOST_WORDS=["We do not know yet whether it was saved. Press again: it will not be recorded twice.","Nous ne savons pas encore si c’est enregistré. Appuyez de nouveau : rien ne sera enregistré deux fois."];

/** The sentence for a refusal code, or null when there is none. */
export function operationsRefusal(code,lang="en"){
 const m=Object.prototype.hasOwnProperty.call(M,code)?M[code]:typeof code==="string"&&LOST.test(code)?LOST_WORDS:null;
 return m?m[lang==="fr"?1:0]:null;
}
/** Always a sentence: a known code's own one, else a safe sentence with the code as a support reference. */
export function operationsRefusalText(code,lang="en"){
 const known=operationsRefusal(code,lang);
 if(known)return known;
 const fr=lang==="fr";
 if(typeof code!=="string"||!CODE.test(code))return fr?"La demande n'a pas abouti.":"The request was not completed.";
 return (fr?"Cette demande a été refusée. Rien n'a été enregistré. Référence pour l'assistance : ":"This request was refused. Nothing was saved. Reference for support: ")+code;
}
