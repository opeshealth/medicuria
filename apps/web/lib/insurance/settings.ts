/** M20 payer rule body exactly as insurance-core InsuranceStore.addRule validates it; null when out of bounds. */
const SYSTEM=/^[A-Za-z0-9_.-]{1,40}$/,CODE=/^[A-Za-z0-9_.-]{1,64}$/;
export const PAYER_RULE_KINDS=["CODE","AUTH_REQUIRED","APPEAL_GROUND"] as const;
export function payerRuleBody(f:Record<string,string>):Record<string,unknown>|null{
 const kind=f.kind,system=(f.system??"").trim(),code=(f.code??"").trim(),description=(f.description??"").trim();
 if(!(PAYER_RULE_KINDS as readonly string[]).includes(kind)||!SYSTEM.test(system)||!CODE.test(code)||description.length>240)return null;
 return {ruleKind:kind,codeSystem:system,code,description:description||null,requiresAuthorization:kind==="AUTH_REQUIRED"?f.auth!=="false":null};
}
/** Plain names, in both languages, of the record states and decisions the insurance service stores. The stored value is never changed. */
const CODE_LABELS:Record<string,[string,string]>={
 DRAFT:["Draft","Brouillon"],SUBMITTED:["Sent to payer","Envoyée au payeur"],APPROVED:["Approved","Approuvée"],DENIED:["Refused by payer","Refusée par le payeur"],EXPIRED:["Expired","Expirée"],
 CANCELLED:["Cancelled","Annulée"],VALIDATED:["Checked, ready to send","Vérifiée, prête à l'envoi"],ADJUDICATED:["Decided by payer","Décidée par le payeur"],APPEALED:["Under appeal","En recours"],
 SETTLED:["Settled","Réglée"],ELIGIBLE:["Eligible","Éligible"],NOT_ELIGIBLE:["Not eligible","Non éligible"],INCONCLUSIVE:["No clear answer","Sans réponse claire"],PAID:["Paid in full","Payée en totalité"],
 PARTIAL:["Paid in part","Payée en partie"],OVERTURNED:["Refusal reversed","Refus annulé"],UPHELD:["Refusal kept","Refus maintenu"],RECORDED:["Recorded, awaiting second person","Enregistrée, en attente d'une seconde personne"],
 CONFIRMED:["Confirmed","Confirmée"],ACTIVE:["In use","En service"],SUSPENDED:["Suspended","Suspendu"],
 ENDED:["Ended","Terminée"],REFUSED:["Refused","Refusée"],
 AUTHORIZATION_REQUIRED:["Prior authorization is required","Une autorisation préalable est requise"],CODE_NOT_CONFIGURED:["Code not accepted by this payer","Code non accepté par ce payeur"]
};
export function insuranceCodeLabel(code:unknown,lang:"en"|"fr"):string{
 if(code===null||code===undefined||code==="")return "—";
 const hit=CODE_LABELS[String(code)];
 return hit?hit[lang==="fr"?1:0]:String(code);
}
const REFUSALS:Record<string,[string,string]>={
 payment_already_in_billing:["Billing already has this payment, with another bank reference or amount: it was recorded, and only the save here did not finish. Press again with the same reference and amount as the first time. The bill shows them, under its payments.","La facturation a déjà ce paiement, avec une autre référence bancaire ou un autre montant : il a été enregistré, seul l'enregistrement ici n'a pas abouti. Recommencez avec la même référence et le même montant que la première fois. La facture les montre, dans ses paiements."],
 offline:["You are offline. Nothing was changed.","Vous êtes hors ligne. Rien n'a été modifié."],
 insurance_answer_lost:["We do not know yet whether it was saved. Press again: it will not be recorded twice.","Nous ne savons pas encore si c’est enregistré. Appuyez de nouveau : rien ne sera enregistré deux fois."],insurance_unavailable:["The insurance service did not answer. Nothing was changed. Try again.","Le service d'assurance n'a pas répondu. Rien n'a été modifié. Réessayez."],
 billing_ledger_unavailable:["Billing did not answer, so the amounts could not be read. Nothing was changed. Try again.","La facturation n'a pas répondu ; les montants n'ont pas pu être lus. Rien n'a été modifié. Réessayez."],
 permission_denied:["Your role does not allow this step.","Votre rôle ne permet pas cette étape."],
 grant_denied:["Your role does not allow this step.","Votre rôle ne permet pas cette étape."],
 grant_expired:["Your access has expired. Sign in again.","Votre accès a expiré. Reconnectez-vous."],
 independent_checker_required:["A different person must do this step. You cannot confirm what you recorded yourself.","Une autre personne doit faire cette étape. Vous ne pouvez pas confirmer ce que vous avez saisi vous-même."],
 answer_recorder_other_job:["The hospital chose another job to record the insurer's answer. Nothing was changed.","L'hôpital a choisi un autre poste pour enregistrer la réponse de l'assureur. Rien n'a été modifié."],
 own_access_forbidden:["This choice would give you more access yourself. Another person must propose and approve it.","Ce choix vous donnerait davantage d'accès. Une autre personne doit le proposer et l'approuver."],
 stale_version:["Someone else changed this record while you were working. Refresh and try again.","Une autre personne a modifié ce dossier pendant votre travail. Actualisez et réessayez."],
 invalid_transition:["This step is not possible for this record as it stands now. Refresh and check its status.","Cette étape n'est pas possible pour ce dossier dans sa situation actuelle. Actualisez et vérifiez son état."],
 not_found:["The record was not found. Check the ID.","Le dossier est introuvable. Vérifiez l'identifiant."],
 duplicate_entry:["This entry already exists.","Cette entrée existe déjà."],
 writeoff_already_waiting:["A write-off of this claim is already waiting for a decision.","Un abandon de cette demande attend déjà une décision."],
 partially_approved_cannot_write_off:["The insurer accepted a part of this claim, so it cannot be written off.","L'assureur a accepté une partie de cette demande ; elle ne peut pas être abandonnée."],
 reason_required:["Give the reason.","Indiquez le motif."],
 invalid_reason:["Give the reason, in 240 characters at most.","Indiquez le motif, en 240 caractères au plus."],
 payer_not_active:["This payer is not in use. Another authorised person must put it in use first.","Ce payeur n'est pas en service. Une autre personne autorisée doit d'abord le mettre en service."],
 payer_active_suspend_first:["Suspend the payer before changing its rules.","Suspendez le payeur avant de modifier ses règles."],
 payer_rules_not_configured:["This payer has no rules yet. Add them in the control panel, under Payer rules.","Ce payeur n'a pas encore de règles. Ajoutez-les dans le panneau de contrôle, sous Règles des payeurs."],
 payer_endpoint_not_configured:["No connection to this payer is set up, so nothing was sent.","Aucune liaison avec ce payeur n'est paramétrée ; rien n'a été envoyé."],
 code_not_configured:["A service code is not accepted by this payer. Add it in the control panel, under Payer rules, or correct the code.","Un code de service n'est pas accepté par ce payeur. Ajoutez-le dans le panneau de contrôle, sous Règles des payeurs, ou corrigez le code."],
 currency_not_configured:["The currency is not accepted by this payer. Add it in the control panel, under Payer rules.","La devise n'est pas acceptée par ce payeur. Ajoutez-la dans le panneau de contrôle, sous Règles des payeurs."],
 appeal_ground_not_configured:["This appeal ground is not accepted by this payer. Add it in the control panel, under Payer rules, or correct the code.","Ce motif de recours n'est pas accepté par ce payeur. Ajoutez-le dans le panneau de contrôle, sous Règles des payeurs, ou corrigez le code."],
 coverage_not_active:["This cover has ended. If the care was given while it ran, enter the service date.","Cette couverture est terminée. Si les soins ont été donnés pendant sa validité, indiquez la date de la prestation."],
 invalid_service_date:["The service date must lie within the cover and cannot be after today.","La date de la prestation doit se situer pendant la couverture et ne peut pas être après aujourd'hui."],
 eligibility_expired:["The eligibility decision has expired. Record a new one.","La décision d'éligibilité a expiré. Enregistrez-en une nouvelle."],
 eligibility_not_confirmed:["Eligibility is not confirmed for this cover.","L'éligibilité n'est pas confirmée pour cette couverture."],
 outside_confirmed_coverage:["The dates are outside the period confirmed by the payer.","Les dates sont en dehors de la période confirmée par le payeur."],
 authorization_reference_invalid:["An authorization ID is not valid for this claim.","Un identifiant d'autorisation n'est pas valable pour cette demande."],
 evidence_required:["Add at least one supporting document.","Ajoutez au moins une pièce justificative."],
 denied_lines_required:["List the refused lines for this decision.","Indiquez les lignes refusées pour cette décision."],
 limit_on_a_refusal:["A refusal has no limit. Remove the amount or choose Approved.","Un refus n'a pas de plafond. Retirez le montant ou choisissez Accordé."],
 bill_changed:["The bill changed: prepare again. Use Revise to take the bill as it is now.","La facture a changé : préparez de nouveau. Utilisez Réviser pour reprendre la facture actuelle."],
 validation_required:["Check the claim before sending it.","Vérifiez la demande avant de l'envoyer."],
 no_billable_charges:["Billing has no charges to claim for this visit.","La facturation n'a aucune prestation à réclamer pour cette visite."],
 not_appealable:["This decision cannot be appealed.","Cette décision ne peut pas faire l'objet d'un recours."],
 not_yet_expired:["This authorization has not reached its end date yet.","Cette autorisation n'a pas encore atteint sa date de fin."],
 nothing_to_settle:["There is nothing to settle on this claim.","Il n'y a rien à régler sur cette demande."],
 settlement_variance_refused:["The amount does not match the amount approved by the payer. Nothing was posted.","Le montant ne correspond pas au montant approuvé par le payeur. Rien n'a été enregistré."],
 invalid_amount:["The amount is not valid. Enter a whole number in the smallest currency unit.","Le montant n'est pas valable. Saisissez un nombre entier dans la plus petite unité de la devise."],
 invalid_adjudication_amount:["The approved amount does not fit this decision. Check it against the payer's answer.","Le montant approuvé ne correspond pas à cette décision. Vérifiez-le avec la réponse du payeur."],
 invalid_dates:["The dates are not valid. Check their order.","Les dates ne sont pas valables. Vérifiez leur ordre."]
};
/** Words of the claim steps, in both languages, kept beside the refusals they explain. */
const CLAIM_WORDS={
 refuseTitle:["Refuse the recorded answer","Refuser la réponse enregistrée"],
 refuseInfo:["Use it when the answer was recorded wrongly. It is kept with your reason; the correct answer is then recorded.","À utiliser quand la réponse a été mal enregistrée. Elle est conservée avec votre motif ; la bonne réponse est ensuite enregistrée."],
 refuseWho:["Refused by the person who confirms the insurer's answers or the one who records them.","Refusée par la personne qui confirme les réponses de l'assureur ou par celle qui les enregistre."],
 refusedBefore:["The last recorded answer was refused:","La dernière réponse enregistrée a été refusée :"],
 insurerPart:["Insurer's part of this claim:","Part de l'assureur pour cette demande :"],
 recordedAmount:["Recorded answer","Réponse enregistrée"]
} as const satisfies Record<string,readonly [string,string]>;
export function claimWord(key:keyof typeof CLAIM_WORDS,lang:"en"|"fr"):string{return CLAIM_WORDS[key][lang==="fr"?1:0];}
/** A claim that asks for more than the insurer agreed to, with both figures. Null when the finding is of another kind. */
export function overAgreementText(x:{kind?:unknown;claimed?:unknown;agreed?:unknown},lang:"en"|"fr",money:(minor:unknown)=>string):string|null{
 const fr=lang==="fr";
 if(x.kind==="OVER_AGREED_AMOUNT")return fr?`La demande dépasse le montant accordé par l'assureur : ${money(x.claimed)} demandés, ${money(x.agreed)} accordés.`:`The claim is above the amount the insurer agreed to: ${money(x.claimed)} claimed, ${money(x.agreed)} agreed.`;
 if(x.kind==="OVER_AGREED_QUANTITY")return fr?`La demande dépasse la quantité accordée par l'assureur : ${String(x.claimed)} demandés, ${String(x.agreed)} accordés.`:`The claim is above the quantity the insurer agreed to: ${String(x.claimed)} claimed, ${String(x.agreed)} agreed.`;
 return null;
}
/** What staff read when the insurance service refuses a step. A code with no plain text gives the general sentence, never the code. */
export function insuranceRefusal(code:string,lang:"en"|"fr"):string{
 const hit=REFUSALS[code];
 if(hit)return hit[lang==="fr"?1:0];
 return lang==="fr"?"L'action a été refusée. Rien n'a été modifié. Vérifiez les valeurs saisies et l'état du dossier.":"The action was refused. Nothing was changed. Check the values entered and the status of the record.";
}
