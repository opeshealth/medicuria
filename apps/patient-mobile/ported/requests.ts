/* What the patient screens send, in the form portal-core accepts. No React here, so that it can be tested alone. */

/** The reason of a cancelled appointment. portal-core takes a code only (Rules.code): the words typed become one, as on the web portal
 * (apps/web/lib/patient-portal/words.ts toCode); nothing usable typed is the patient's own request. */
export function cancelReasonCode(typed: string): string {
 const code = typed.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
 const whole = (/^[0-9]/.test(code) ? 'R_' + code : code).slice(0, 64);
 return whole.length >= 2 ? whole : 'PATIENT_REQUEST';
}

/** The hospital takes payment at the cash desk only (setting m18.phonePayments off, the default). */
export function refusedPayment(code: string, locale: 'en' | 'fr'): string | null {
 if (code !== 'phone_payments_off') return null;
 return locale === 'fr' ? 'Cet hôpital n’accepte pas le paiement par téléphone. Payez à la caisse.' : 'This hospital does not take payment by phone. Pay at the cash desk.';
}
