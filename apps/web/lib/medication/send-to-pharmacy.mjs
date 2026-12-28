/**
 * "Prescribe" as one action: after the draft is saved, authorise it straight away so the pharmacy sees it (owner, 2026-12-10:
 * a doctor prescribes and the pharmacy receives it; extra approval steps are hospital settings, not fixed gates).
 * Nothing is skipped: the medication service still runs its own allergy, dose-rule and interaction checks inside "authorize"
 * and refuses when one fails. This only removes the second screen and the extra clicks.
 *
 * Returns {sent:true} when the order is AUTHORIZED, else {sent:false,reason} with the order left as the draft it was:
 *  not_permitted          the signed-in person may prescribe but not authorise (the hospital kept the two apart)
 *  interaction_blocked    an interaction on the hospital's approved list stops the prescription
 *  interaction_override   an interaction needs a reason; `reasons` is the hospital's list, options.interactionReason the same prescriber's choice
 *  rule_reason_needed   a safety rule asks for a reason (also: an allergy written in words); `reasons` is the hospital's list, options.ruleReason the choice
 *  reason_list_empty   a reason is needed and the hospital has approved none yet
 *  reason_not_permitted   the account may sign, but not go on past a safety check
 *  allergies_not_acknowledged / allergies_changed   the allergies were not read, or changed after they were read
 *  allergy_match_reason_required   the medicine matches a recorded allergy; `matches` names it, and options.allergyMatchReason is the same prescriber's answer
 *  interaction_not_acknowledged   the hospital has no interaction list and the prescriber has not ticked that they checked the interactions
 *  inputs_unknown   safety information is missing; `unknown` names it, and the same prescriber may go on by naming it back (options.acceptedUnknown)
 *  any service code       independent_check_required (high-alert medicine), rule_rejected, ...
 * `allergiesReadDigest` says which allergy list the prescriber read and confirmed (AllergyReading); the service compares it with the list as it is now.
 * `call(method,route,body)` is the medication client; `commandId` identifies this send, so a retry is the same command.
 */
export const INTERACTION_ACK="SCREENING_NOT_CONFIGURED";
/**
 * Signs a saved prescription so that the pharmacy receives it. The order's version is read first, then its interaction screening. It
 * stops with a reason when an answer of the prescriber is missing. An order that is already signed counts as sent, so a retry is safe.
 */
export async function sendToPharmacy(call,orderId,commandId,allergiesReadDigest,interactionTicked=false,{acceptedUnknown=[],newId,allergyMatchReason="",ruleReason="",interactionReason=""}={}){
 const detail=await call("GET","detail/"+orderId);
 if(!detail.ok)return {sent:false,reason:detail.error||"unavailable"};
 if(detail.data?.status==="AUTHORIZED")return {sent:true};
 const version=detail.data?.version,revision=detail.data?.currentRevision;
 if(!Number.isInteger(version)||!Number.isInteger(revision))return {sent:false,reason:"unavailable"};
 const screen=await call("GET","interactionScreen/"+orderId);
 if(!screen.ok)return {sent:false,reason:screen.status===403?"not_permitted":screen.error||"unavailable"};
 if(screen.data?.blocked)return {sent:false,reason:"interaction_blocked"};
 // A reason is only passed on when the hospital's list still has it. None is ever chosen on the prescriber's behalf.
 const listed=codes=>Array.isArray(codes)?codes.filter(c=>typeof c==="string"&&c):null;
 const ixCodes=listed(screen.data?.overrideReasonCodes),ruleCodes=listed(screen.data?.ruleOverrideReasonCodes);
 const ixWhy=screen.data?.overrideRequired&&ixCodes?.includes(interactionReason)?interactionReason:"",ruleWhy=ruleCodes?.includes(ruleReason)?ruleReason:"";
 if(screen.data?.overrideRequired&&!ixWhy)return ixCodes?.length===0?{sent:false,reason:"reason_list_empty"}:{sent:false,reason:"interaction_override",...(ixCodes?{reasons:ixCodes}:{})};
 // With no approved interaction list the prescriber says so with a tick. It is never sent on their behalf: without the tick the order waits as a draft.
 if(screen.data?.acknowledgementRequired&&interactionTicked!==true)return {sent:false,reason:"interaction_not_acknowledged"};
 // The medicine matches a recorded allergy by name or family: the prescriber says why they go on. Never answered on their behalf.
 const why=String(allergyMatchReason??"").trim(),matches=Array.isArray(detail.data?.allergyMatches)?detail.data.allergyMatches:[];
 if(matches.length&&detail.data?.allergyMatchReasonRequired===true&&!why)return {sent:false,reason:"allergy_match_reason_required",matches};
 const body={commandId,ifVersion:version,basisRevision:revision,...(screen.data?.acknowledgementRequired?{interactionAcknowledgement:INTERACTION_ACK}:{}),...(allergiesReadDigest?{allergiesReadDigest}:{}),...(matches.length&&why?{allergyMatchReason:why}:{}),...(acceptedUnknown.length?{acceptedUnknownInputs:[...acceptedUnknown]}:{}),...(ruleWhy?{overrideReasonCode:ruleWhy}:{}),...(ixWhy?{interactionOverrideReasonCode:ixWhy}:{})};
 const done=await call("POST","authorize/"+orderId,body);
 if(done.ok)return {sent:true};
 // Something could not be checked: ask the service what exactly, so the prescriber can answer. It is never accepted on their behalf.
 if(newId&&["safety_inputs_incomplete","review_required"].includes(done.error)){
  const seen=await call("POST","assess/"+orderId,{commandId:newId(),ifVersion:version});
  const unknown=seen.ok&&seen.data?.doctorMayProceed===true&&Array.isArray(seen.data.unknownInputs)?seen.data.unknownInputs:[];
  if(unknown.some(id=>!acceptedUnknown.includes(id)))return {sent:false,reason:"inputs_unknown",unknown};
 }
 // A safety rule asks why: the prescriber picks one of the hospital's reasons, then sends the same draft again.
 if(done.error==="review_required"&&ruleCodes)return ruleCodes.length?{sent:false,reason:"rule_reason_needed",reasons:ruleCodes}:{sent:false,reason:"reason_list_empty"};
 return {sent:false,reason:done.status===403?(ruleWhy||ixWhy?"reason_not_permitted":"not_permitted"):done.error||"unavailable"};
}
/**
 * True when the prescriber must choose the dispensing unit: none was chosen and the dose is in another unit than UNIT. The pharmacy's rules, stock and prices
 * count a medicine as it is sold (UNIT: one box, one bottle), so neither "20 mg" nor "9 tablets" of a dose may become the quantity to hand over.
 */
export const dispenseUnitNeeded=(doseUnit,dispenseUnit)=>!String(dispenseUnit??"").trim()&&!["","UNIT"].includes(String(doseUnit??"").trim().toUpperCase());
/** What to tell the prescriber when the order stayed a draft. */
export function notSentText(reason,fr){
 // The signing was sent and its answer was lost (lib/answer-lost.ts): the pharmacy may have it, so it is not called a draft. The next press reads the order first.
 if(/(?:^|_)answer_lost$/.test(String(reason??"")))return fr?"Nous ne savons pas encore si la pharmacie a reçu cette prescription. Envoyez de nouveau : elle ne sera pas envoyée deux fois. Si le formulaire est fermé, ouvrez Ordonnances et prescriptions.":"We do not know yet whether the pharmacy received this prescription. Send again: it will not be sent twice. If the form is closed, open Orders and prescriptions.";
 const text={
  not_permitted:["Saved as a draft. Your account can prescribe but not authorise; someone who can authorise must send it to the pharmacy.","Enregistrée comme brouillon. Votre compte peut prescrire mais pas autoriser ; une personne habilitée doit l’envoyer à la pharmacie."],
  interaction_blocked:["Saved as a draft, not sent: an interaction on the hospital's list stops this prescription.","Enregistrée comme brouillon, non envoyée : une interaction de la liste de l’hôpital arrête cette prescription."],
  interaction_content_unavailable:["Saved as a draft, not sent: the hospital's interaction list cannot be read, so the interactions were not checked. Tell the pharmacist, then send it again. Until then use the hospital's paper prescription.","Enregistrée comme brouillon, non envoyée : la liste d’interactions de l’hôpital est illisible, les interactions n’ont donc pas été contrôlées. Prévenez le pharmacien, puis envoyez de nouveau. En attendant, utilisez l’ordonnance papier de l’hôpital."],
  interaction_not_acknowledged:["Not sent yet: this hospital has no interaction list, so nothing was checked. Tick \"I checked the interactions with the patient's other medicines\", then send again. If the form is closed, open Orders and prescriptions.","Pas encore envoyée : l’hôpital n’a pas de liste d’interactions, rien n’a été vérifié. Cochez « J’ai vérifié les interactions avec les autres médicaments du patient », puis envoyez de nouveau. Si le formulaire est fermé, ouvrez Ordonnances et prescriptions."],
  inputs_unknown:["Not sent yet: safety information is missing. Read the line that names it, tick it to go on, then send again. If the form is closed, open Orders and prescriptions.","Pas encore envoyée : une information de sécurité manque. Lisez la ligne qui la nomme, cochez-la pour poursuivre, puis envoyez de nouveau. Si le formulaire est fermé, ouvrez Ordonnances et prescriptions."],
  interaction_override:["Not sent yet: an interaction needs a reason. Choose it below, then send again. If the form is closed, open Orders and prescriptions, More, Medication safety review.","Pas encore envoyée : une interaction exige un motif. Choisissez-le ci-dessous, puis envoyez de nouveau. Si le formulaire est fermé, ouvrez Ordonnances et prescriptions, Plus, Revue de sécurité médicamenteuse."],
  rule_reason_needed:["Not sent yet: a safety check asks for your reason. Read what it found below, choose the reason, then send again. If the form is closed, open Orders and prescriptions, More, Medication safety review.","Pas encore envoyée : un contrôle de sécurité demande votre motif. Lisez ci-dessous ce qu’il a trouvé, choisissez le motif, puis envoyez de nouveau. Si le formulaire est fermé, ouvrez Ordonnances et prescriptions, Plus, Revue de sécurité médicamenteuse."],
  reason_list_empty:["Saved as a draft, not sent: a safety check needs a doctor's reason, but the hospital's list of reasons is still empty. Ask the pharmacist to add the reasons (Medication safety review, tab Medication settings) and the head pharmacist to approve them. Then send it again from here. Until then use the hospital's paper prescription.","Enregistrée comme brouillon, non envoyée : un contrôle de sécurité exige le motif du médecin, mais la liste des motifs de l’hôpital est encore vide. Demandez au pharmacien d’ajouter les motifs (Revue de sécurité médicamenteuse, onglet Paramètres des médicaments) et au pharmacien responsable de les approuver. Renvoyez-la ensuite d’ici. En attendant, utilisez l’ordonnance papier de l’hôpital."],
  reason_not_permitted:["Saved as a draft, not sent: a safety check needs a reason, and your account may not go on past it. Ask a doctor who may, or choose another medicine.","Enregistrée comme brouillon, non envoyée : un contrôle de sécurité exige un motif, et votre compte ne permet pas de passer outre. Demandez à un médecin habilité, ou choisissez un autre médicament."],
  override_not_permitted:["Saved as a draft, not sent: this safety check does not accept that reason, or no longer needs one. Send again to see what it asks now, or choose another medicine.","Enregistrée comme brouillon, non envoyée : ce contrôle de sécurité n’accepte pas ce motif, ou n’en demande plus. Envoyez de nouveau pour voir ce qu’il demande, ou choisissez un autre médicament."],
  independent_check_required:["Saved as a draft, not sent: this is a high-alert medicine and a second person must check it first.","Enregistrée comme brouillon, non envoyée : médicament à haut risque, une deuxième personne doit d’abord le vérifier."],
  review_required:["Saved as a draft, not sent: a safety rule needs a reason. Open Orders and prescriptions to give it.","Enregistrée comme brouillon, non envoyée : une règle de sécurité exige un motif. Ouvrez Ordonnances et prescriptions pour le donner."],
  rule_rejected:["Saved as a draft, not sent: a safety rule refuses this prescription. Change it or cancel it.","Enregistrée comme brouillon, non envoyée : une règle de sécurité refuse cette prescription. Modifiez-la ou annulez-la."],
  allergies_not_acknowledged:["Saved as a draft, not sent: the patient's allergies were not confirmed. Open Orders and prescriptions, read the box Recorded allergies and tick its line.","Enregistrée comme brouillon, non envoyée : les allergies du patient n’ont pas été confirmées. Ouvrez Ordonnances et prescriptions, lisez le cadre Allergies enregistrées et cochez sa ligne."],
  allergy_match_reason_required:["Not sent yet: this medicine matches a recorded allergy. Read the line that names it, write why you go on, then send again. If the form is closed, open Orders and prescriptions.","Pas encore envoyée : ce médicament correspond à une allergie enregistrée. Lisez la ligne qui la nomme, écrivez pourquoi vous poursuivez, puis envoyez de nouveau. Si le formulaire est fermé, ouvrez Ordonnances et prescriptions."],
  allergies_changed:["Saved as a draft, not sent: the patient's allergies changed after you read them. Open Orders and prescriptions, read them again and confirm.","Enregistrée comme brouillon, non envoyée : les allergies du patient ont changé depuis votre lecture. Ouvrez Ordonnances et prescriptions, relisez-les et confirmez."],
  safety_inputs_incomplete:["Saved as a draft, not sent: the patient's safety information is incomplete. Open Allergies, record the allergy status (also when there is none), check the weight, then send it from Orders and prescriptions.","Enregistrée comme brouillon, non envoyée : les informations de sécurité du patient sont incomplètes. Ouvrez Allergies, enregistrez le statut allergique (même sans allergie), vérifiez le poids, puis envoyez-la depuis Ordonnances et prescriptions."],
  // A hospital that has not finished its set-up: trying again does not help, so the words name who completes it.
  rule_package_unconfigured:["Saved as a draft, not sent: the hospital's prescribing safety rules are not set up yet. Ask the pharmacist to complete it, then send the prescription from Orders and prescriptions.","Enregistrée comme brouillon, non envoyée : les règles de sécurité de prescription de l’hôpital ne sont pas encore configurées. Demandez au pharmacien de le compléter, puis envoyez la prescription depuis Ordonnances et prescriptions."],
  rule_evaluator_unconfigured:["Saved as a draft, not sent: the hospital's prescribing safety rules are not set up yet. Ask the pharmacist to complete it, then send the prescription from Orders and prescriptions.","Enregistrée comme brouillon, non envoyée : les règles de sécurité de prescription de l’hôpital ne sont pas encore configurées. Demandez au pharmacien de le compléter, puis envoyez la prescription depuis Ordonnances et prescriptions."],
  safety_registry_unconfigured:["Saved as a draft, not sent: the hospital's list of required safety information is not set up yet. Ask the pharmacist to complete it, then send the prescription from Orders and prescriptions.","Enregistrée comme brouillon, non envoyée : la liste des informations de sécurité exigées par l’hôpital n’est pas encore configurée. Demandez au pharmacien de le compléter, puis envoyez la prescription depuis Ordonnances et prescriptions."],
 }[reason]??["Saved as a draft, but it could not be sent to the pharmacy just now. Open Orders and prescriptions to send it.","Enregistrée comme brouillon, mais l’envoi à la pharmacie a échoué. Ouvrez Ordonnances et prescriptions pour l’envoyer."];
 return text[fr?1:0];
}
