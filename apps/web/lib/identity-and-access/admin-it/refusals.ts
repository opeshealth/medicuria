/** What a refused form says on the administration pages, for the codes the shared words of AccessFrame do not know. English and French. */
import type {Bi} from "./spec-types.ts";

const FEE:Bi=["The fee cannot be saved: the hospital’s currency could not be read, or the amount has too many decimals.","Le tarif ne peut pas être enregistré : la monnaie de l’hôpital n’a pas pu être lue, ou le montant a trop de décimales."];
const ANOTHER:Bi=["Another person must do this: you prepared it.","Une autre personne doit le faire : vous l’avez préparé."];
const NO_RIGHT:Bi=["Your job does not allow this step.","Votre poste ne permet pas cette étape."];
const CHANGED:Bi=["Somebody changed this in the meantime. The list is read again; try once more.","Quelqu’un l’a modifié entre-temps. La liste est relue ; réessayez."];
export const SAYS:Record<string,Bi>={
 reason:["Give a reason of at least 5 characters.","Donnez un motif d’au moins 5 caractères."],
 evidence_length:["Write the restore exercise or the procedure followed, in 3 to 160 characters.","Écrivez l’exercice de restauration ou la procédure suivie, en 3 à 160 caractères."],
 at:["The service withdraws access at once: choose today, or leave the date for a later change.","Le service retire l’accès tout de suite : choisissez aujourd’hui."],
 closes_today:["The place is closed at once: choose today, or come back on the last day.","Le lieu est fermé tout de suite : choisissez aujourd’hui, ou revenez le dernier jour."],
 days:["Give a whole number of days, from 1 to 365.","Indiquez un nombre entier de jours, de 1 à 365."],
 dates:["The end must be after the start.","La fin doit être après le début."],
 no_time_zone:["The hospital’s time zone could not be read. Reload the page.","Le fuseau horaire de l’hôpital n’a pas pu être lu. Rechargez la page."],
 code:["Use letters, figures, points and hyphens only in the code.","N’utilisez que des lettres, chiffres, points et tirets dans le code."],
 code_used:["This code is already used in the hospital.","Ce code est déjà utilisé dans l’hôpital."],
 fee:FEE,
 no_earlier_version:["There is no earlier version to go back to.","Il n’y a pas de version précédente à remettre."],
 choose_from_list:["Choose from the list.","Choisissez dans la liste."],
 list_not_read:["A list this form needs could not be read. Nothing was sent. Try again.","Une liste nécessaire à ce formulaire n’a pas pu être lue. Rien n’a été envoyé. Réessayez."],
 no_procedures:["The hospital’s list of procedures is still empty, so no privilege can be asked for yet. It is filled in during installation, not on a page: ask the team that installs Medicuria.","La liste des actes de l’hôpital est encore vide : aucun privilège ne peut être demandé pour l’instant. Elle est remplie à l’installation, pas sur une page : adressez-vous à l’équipe qui installe Medicuria."],
 maker_checker_denied:ANOTHER,self_approval_denied:ANOTHER,second_person_required:ANOTHER,
 reopener_must_be_independent:["Another person must reopen it: you planned or approved this recovery.","Une autre personne doit rouvrir : vous avez planifié ou approuvé cette reprise."],
 replay_already_asked:["This message was already asked for. Nothing was sent twice.","Le renvoi de ce message est déjà demandé. Rien n’a été envoyé deux fois."],
 fence_version_mismatch:["This is not the last version of the source. The record shows the number, as Last source version.","Ce n’est pas la dernière version de la source. La fiche montre ce numéro : Dernière version de la source."],
 approved_mapping_required:["This device has no approved mapping yet. Propose one under Other forms; another person approves it.","Cet appareil n’a pas encore de correspondance approuvée. Proposez-en une sous Autres formulaires ; une autre personne l’approuve."],
 open_association_must_end_first:["This device is still linked to a patient. End the link first.","Cet appareil est encore lié à un patient. Terminez d’abord le lien."],
 self_review_denied:["You cannot review your own access.","Vous ne pouvez pas revoir votre propre accès."],
 permission_denied:NO_RIGHT,capability_denied:NO_RIGHT,
 stale_version:CHANGED,configuration_key_holder_changed:CHANGED,
 configuration_key_currently_published:["Another version of this is in use. Prepare a change of that version instead.","Une autre version est en service. Préparez plutôt un changement de cette version."],
 required_business_field_missing:["This draft lacks something the hospital needs before it is put in force. Prepare it again with this page’s form.","Il manque à ce brouillon un élément nécessaire à sa mise en service. Préparez-le de nouveau avec le formulaire de cette page."]
};
