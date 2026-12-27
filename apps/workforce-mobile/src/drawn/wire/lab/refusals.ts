/**
 * What a refusal of the laboratory, imaging or blood bank service means, in the reader's language. The services answer with a code and
 * no sentence, and the form would otherwise say "somebody changed this record" to a patient who has not paid or a unit that does not match.
 */
import { ApiError } from '../../../api/client';
import { imagingCodes } from '../../../imaging/i18n';
import { labCodes } from '../../../lab/i18n';
import type { Bi } from '../../spec';
import type { FormWire, Lang, ScreenMap, SubmitArgs, Wire } from '../types';

export type Refusals = (code: string, lang: Lang) => string | undefined;
/** Said well by the form itself, which also knows whether the entry can be sent again. */
const GENERAL = new Set(['stale_version', 'conflict', 'not_found', 'permission_denied', 'forbidden', 'invalid_request']);
export const labRefusals: Refusals = (code, lang) => labCodes[lang][code] ?? (Object.hasOwn(LAB, code) ? LAB[code].split('|')[lang === 'fr' ? 1 : 0] : undefined);
export const imagingRefusals: Refusals = (code, lang) => imagingCodes[lang][code];

/** Laboratory answers that the older laboratory pages do not put into words. */
const LAB: Record<string, Bi> = {
  specimen_exists: 'A sample is already recorded for this request. Open the list again.|Un prélèvement est déjà enregistré pour cette demande. Rouvrez la liste.',
  test_not_configured: 'This test is not set up in the laboratory. Tell the laboratory manager.|Cet examen n’est pas configuré au laboratoire. Prévenez le responsable du laboratoire.',
};
const PERSON: Bi = 'Another person must do this step.|Une autre personne doit faire cette étape.';
const BLOOD: Record<string, Bi> = {
  second_person_required: PERSON, maker_checker_denied: PERSON,
  incompatible_unit: 'This unit does not suit the patient’s group. Do not use it.|Cette poche ne convient pas au groupe du patient. Ne l’utilisez pas.',
  crossmatch_incompatible: 'The crossmatch is not compatible. Do not use this unit.|L’épreuve de compatibilité est mauvaise. N’utilisez pas cette poche.',
  crossmatch_required: 'Do the crossmatch of this patient with this unit first.|Faites d’abord l’épreuve de compatibilité de ce patient avec cette poche.',
  crossmatch_evidence_required: 'The crossmatch of this patient with this unit must be done and checked first.|L’épreuve de compatibilité de ce patient avec cette poche doit d’abord être faite et vérifiée.',
  patient_grouping_evidence_required: 'The patient’s blood group must be recorded and checked first.|Le groupe sanguin du patient doit d’abord être enregistré et vérifié.',
  patient_grouping_conflict: 'The blood groups recorded for this patient disagree. Stop and test a new sample.|Les groupes enregistrés pour ce patient ne concordent pas. Arrêtez et testez un nouvel échantillon.',
  blood_request_patient_mismatch: 'This request is for another patient.|Cette demande concerne un autre patient.',
  lab_result_already_decided: 'This result was already checked.|Ce résultat a déjà été vérifié.', lab_result_expired: 'This result is too old. Test a new sample.|Ce résultat est trop ancien. Testez un nouvel échantillon.',
  evidence_revoked_or_expired: 'The group or the crossmatch was withdrawn or is too old. Test again.|Le groupe ou la compatibilité a été retiré ou est trop ancien. Refaites l’examen.',
  custody_receiver_not_on_shift: 'The person collecting the unit is not on duty now.|La personne qui retire la poche n’est pas de service.', custody_receiver_must_be_independent: 'Another person must collect the unit you issue.|Une autre personne doit retirer la poche que vous délivrez.',
  unit_expired: 'This unit has expired. Do not use it.|Cette poche est périmée. Ne l’utilisez pas.', storage_not_approved: 'This fridge is not approved for blood.|Ce réfrigérateur n’est pas approuvé pour le sang.',
  compatibility_policy_not_configured: 'The hospital has not set its blood group rules yet. Tell the head of the blood bank: this is done on a computer.|L’hôpital n’a pas encore réglé ses règles de compatibilité. Prévenez le responsable de la banque de sang : cela se fait sur un ordinateur.',
  storage_policy_not_configured: 'The hospital has not listed its blood fridges yet. Tell the head of the blood bank: this is done on a computer.|L’hôpital n’a pas encore inscrit ses réfrigérateurs à sang. Prévenez le responsable de la banque de sang : cela se fait sur un ordinateur.',
  screening_policy_not_configured: 'The hospital has not set its blood tests yet. Tell the head of the blood bank: this is done on a computer.|L’hôpital n’a pas encore réglé ses tests de dépistage. Prévenez le responsable de la banque de sang : cela se fait sur un ordinateur.',
  blood_sample_validity_too_long: 'In this hospital the sample cannot be used that long. Choose an earlier end.|Dans cet hôpital, l’échantillon ne peut pas servir aussi longtemps. Choisissez une fin plus proche.',
  screening_incomplete: 'Some test results of this unit are missing.|Il manque des résultats de dépistage pour cette poche.', invalid_state_transition: 'This unit has already moved to another step. Check the list.|Cette poche est déjà passée à une autre étape. Vérifiez la liste.',
  reaction_already_open: 'A reaction is already reported for this unit.|Une réaction est déjà signalée pour cette poche.', no_open_reaction: 'No reaction is open for this unit.|Aucune réaction n’est ouverte pour cette poche.',
  payment_required: 'Not paid yet: send the patient to the cashier.|Pas encore payé : envoyez le patient à la caisse.', payment_price_missing: 'No price yet: the cashier must price it.|Pas encore de prix : la caisse doit le fixer.',
  emergency_unit_not_allowed: 'This unit may not be given without a crossmatch, even in an emergency.|Cette poche ne peut pas être donnée sans épreuve de compatibilité, même en urgence.',
  emergency_units_not_configured: 'The hospital has not chosen its emergency units yet. Tell the head of the blood bank: this is done on a computer.|L’hôpital n’a pas encore choisi ses poches d’urgence. Prévenez le responsable de la banque de sang : cela se fait sur un ordinateur.',
  emergency_release_used: 'The emergency release of this request is already used.|La délivrance en urgence de cette demande est déjà utilisée.',
  second_check_not_needed: 'This result needs no second check.|Ce résultat ne demande pas de second contrôle.',
  reaction_review_pending: 'The reaction to this unit must be reviewed first.|La réaction à cette poche doit d’abord être étudiée.',
};
export const bloodRefusals: Refusals = (code, lang) => { const e = Object.hasOwn(BLOOD, code) ? BLOOD[code].split('|') : undefined; return e && (lang === 'fr' ? e[1] : e[0]); };

/** The same refusal with its words. A lost answer and a refusal without a known code pass through untouched. */
export function reword(e: unknown, say: Refusals, lang: Lang): unknown {
  if (!(e instanceof ApiError) || e.status < 400 || e.status >= 500) return e;
  const d = (e.data ?? {}) as { code?: unknown; error?: unknown }, code = String(d.code ?? d.error ?? '');
  const words = GENERAL.has(code) ? undefined : say(code, lang);
  // 422 is the refusal whose own sentence the form shows alone.
  return words ? new ApiError(422, words, e.data) : e;
}
/** Gives every form of these pages the words of its service. */
export function worded(map: ScreenMap, say: Refusals): ScreenMap {
  const form = <T extends Wire>(a: T): T => {
    if (!('submit' in a)) return a;
    const { submit } = a as FormWire;
    return { ...a, submit: async (x: SubmitArgs) => { try { return await submit(x); } catch (e) { throw reword(e, say, x.ctx.lang); } } } as T;
  };
  const all = <T extends Wire>(m: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(m).map(([k, a]) => [k, form(a)]));
  return Object.fromEntries(Object.entries(map).map(([k, w]) => [k, { ...w, ...(w.actions ? { actions: all(w.actions) } : {}), ...(w.rowActions ? { rowActions: all(w.rowActions) } : {}) }]));
}
