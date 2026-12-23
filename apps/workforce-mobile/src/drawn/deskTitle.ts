/** Most specific first: "ward nurse" before "nurse", "paediatrician" before "doctor". */
const BY_TITLE: [RegExp, string][] = [
  [/director|directeur|directrice/, 'director'], [/kiosk|borne/, 'kiosk'],
  [/paed|pedia|pediatr/, 'pediatrician'], [/midwi|sage-?femme|matern/, 'maternity'], [/obstet|gyn/, 'obstetrician'],
  [/sonog|echog|ultraso/, 'sonographer'], [/radio|imag/, 'radiologist'], [/blood bank|banque de sang|transfus/, 'bloodbank'], [/labor|biolog/, 'lab'],
  [/pharm/, 'pharmacist'], [/triage/, 'nurse'], [/theatre|bloc|surg|chirurg|anaesth|anesth/, 'theatre'], [/emergency|urgenc/, 'emergency'],
  [/nurs|infirm|ward/, 'ward_nurse'], [/payroll|paie/, 'payroll'], [/human res|ressources hum|^hr\b/, 'hr'], [/insur|assur|referral/, 'insurance'],
  [/cashier|caiss/, 'cashier'], [/billing|factur/, 'billing'], [/account|financ|compta/, 'finance'], [/procure|achat|buyer|purchas/, 'buyer'],
  [/stock|store|magasin/, 'stock'], [/record|archiv/, 'records'], [/reception|accueil|registrar/, 'reception'], [/gate|secur|guard|gardien/, 'security'],
  [/maintenance|biomed|technic/, 'biomedical'], [/kitchen|cuisin|diet|nutrition/, 'kitchen'], [/programme|program/, 'programmes'],
  [/admin|informati|\bit\b/, 'admin'], [/doctor|physician|medecin|clinician|consultant/, 'doctor'],
];
export function deskForTitle(title: string | null | undefined): string | null {
  const t = (title ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return t ? BY_TITLE.find(([re]) => re.test(t))?.[1] ?? null : null;
}
