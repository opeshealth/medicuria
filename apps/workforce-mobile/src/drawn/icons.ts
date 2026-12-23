import type { IconName } from '../components/Icon';

/** The drawing picks an icon from the words of a title (its ICONS table): same rules, same order. */
const BY_WORDS: [RegExp, IconName][] = [
  [/specimen|sample|prélèv|échantillon/i, 'tube'],
  [/direct payment|take payment/i, 'cash'], [/receipt|invoice|statement/i, 'receipt'], [/refund|reversal|return/i, 'undo'],
  [/price|tariff|categor/i, 'tag'], [/check a doc|verif|quality|audit/i, 'check2'], [/report|overview|performance|hospital today|figures/i, 'chart'],
  [/^help/i, 'help'], [/find|search/i, 'search'], [/task|approval/i, 'tasks'], [/witness/i, 'eye'], [/room balance|handover|offline/i, 'swap'],
  [/dose|medic|pharm|dispens|prescri/i, 'pill'], [/ward|bed|patients hosp/i, 'bed'], [/lab|result|collect|imag|echo|exam/i, 'flask'],
  [/blood|crossmatch|transfusion|vital/i, 'drop'], [/cash|payment|claim|money/i, 'cash'], [/shift|leave|appointment|clinic|timetable|theatre/i, 'cal'],
  [/emergency|flag|casualt|incident|critical/i, 'alert'], [/stock|store|suppl|goods|meal|diet|transport|request/i, 'box'],
  [/antenatal|consult/i, 'heart'], [/access|staff badge|visitor|gate|privacy|session/i, 'shield'], [/lock|pin|sign out/i, 'lock'],
  [/patient|queue|arriv|walk|register|staff|directory/i, 'user'],
];
const english = (text: string) => String(text).split('|')[0];
export const iconFor = (text: string): IconName => BY_WORDS.find(([re]) => re.test(english(text)))?.[1] ?? 'file';

/** The drawing's icon of each desk (DICON). */
const DESK: Record<string, IconName> = {
  admin: 'sliders', billing: 'receipt', biomedical: 'wrench', bloodbank: 'drop', buyer: 'bag', cashier: 'cash', director: 'hosp', doctor: 'steth',
  emergency: 'amb', finance: 'bank', hr: 'people', insurance: 'shield', kiosk: 'receipt', kitchen: 'meal', lab: 'micro', maternity: 'baby', nurse: 'thermo',
  obstetrician: 'preg', payroll: 'money', pediatrician: 'smile', pharmacist: 'rx', programmes: 'globe', radiologist: 'ribs', reception: 'people',
  records: 'folder', security: 'gate', sonographer: 'probe', stock: 'box', theatre: 'scalpel', ward_nurse: 'bed',
};
export const deskIcon = (desk: string): IconName => DESK[desk] ?? 'file';

/** Icon beside a form field label (the drawing's fieldIcon table). */
const BY_FIELD: [RegExp, IconName][] = [
  [/date|expir|from|^to$|due/i, 'cal'], [/patient|name|who|told|witness|driver|donor|collected|released|paid to|hand over/i, 'user'],
  [/quantity|number|count|item|batch|lot|bed|trays|images/i, 'box'], [/amount|method|cash|insurer/i, 'cash'], [/temperature/i, 'thermo'],
  [/pulse|blood|pressure/i, 'hpulse'], [/medic|dose|diet|substitute/i, 'pill'], [/priority|urgency|decision|critical|result|condition/i, 'alert'],
  [/password|pin|code/i, 'lock'],
];
export const fieldIconFor = (label: string): IconName => BY_FIELD.find(([re]) => re.test(english(label)))?.[1] ?? 'note';

/** Button colour from its words (the drawing's TONES): red undoes or refuses, outlined holds or sends back, dark blue confirms. */
export type ButtonTone = 'bad' | 'warn' | 'ok';
const TONES: [ButtonTone, RegExp][] = [
  ['bad', /^(cancel |remove|reject|refuse|delete|void|discard|stop|revoke|block)/i],
  ['warn', /^(emergency: skip|hold|put on hold|send back|return|postpone|skip|escalate|quarantine|recall|defer|query|report|suspend)/i],
  ['ok', /^(confirm|approve|accept|complete|finish|done|verify|validate|check in|sign off|sign and|release|receive|take payment|pay |collect payment|dispense|mark )/i],
];
export const toneFor = (label: string): ButtonTone | null => TONES.find(([, re]) => re.test(english(label)))?.[0] ?? null;

/** Lines coloured by their words (the drawing's BAD, WARN and NONE): red for danger, amber for what needs care, in both languages. */
const BAD = /priority red|priorité rouge|allerg|penicill|pénicill|SpO₂ ?[5-8]\d ?%|critical|critique|severe|sévère|urgent|expired|expiré|overdue|en retard|out of use|hors service|red flag|signal d’alerte|rejected|refusé|recall|rappel de lot/i;
const WARN = /priority (yellow|orange)|priorité (jaune|orange)|\bdue\b|to pay\b|à payer|waiting|en attente|low stock|stock faible|on hold|expires|expire|\blate\b|retard|to take|à prendre|to clean|à nettoyer/i;
/** Words that sound like a danger and say there is none. "Not urgent" and the like are added to the drawing's list. */
const NONE = /no food allergy|aucune allergie|no known|none known|aucune connue|no allerg|not urgent|non urgent|not critical|non critique|not overdue/i;
export const flagOf = (text: string): 'bad' | 'warn' | null => (NONE.test(text) ? null : BAD.test(text) ? 'bad' : WARN.test(text) ? 'warn' : null);
