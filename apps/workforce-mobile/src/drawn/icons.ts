/** Chooses the drawing's icon for a page, a button, a form or a field. */
import type { IconName } from '../components/Icon';

/** Page names whose meaning the drawing's table below misses or gets wrong ("Report a fault" as a chart). Only icons of the drawing. */
const BY_MEANING: [RegExp, IconName][] = [
  [/^nursing round/i, 'bed'], [/^reports? to write/i, 'note'], [/rooms and machines|^sets to clean/i, 'wrench'], [/ambulance/i, 'amb'], [/^repeat and reject/i, 'undo'],
  [/\bfaults?\b|repair|maintenance|equipment|work orders|sterilis|devices/i, 'wrench'], [/^report an? /i, 'alert'], [/^critical|mass casualty|^recall|exceptions$/i, 'alert'],
  [/^reports? to verify|verif|screening review|^check round|inspection|commissioning|cover checks|three-way/i, 'check2'],
  [/phone screen|waiting room screen|check-in points|^scan|check-in code|barcode|picking/i, 'scan'], [/attendance|roll call|workday|on-call|expir/i, 'clock'],
  [/director’s account|^my profile/i, 'user'], [/staff badge/i, 'shield'], [/dose badges?|radiation dose/i, 'activity'], [/settings|setup|preferences/i, 'sliders'],
  [/accessibility|language/i, 'globe'], [/cold chain/i, 'thermo'], [/disposal|discards?$/i, 'undo'], [/clinical documents|documents|paper files|letters/i, 'folder'],
  [/colour guide/i, 'eye'], [/user manual|^about/i, 'help'], [/payslip|payroll|^pay changes|monthly run|declarations and journal|final settlement|grades and deductions|^changes this month|salary|month end|expenses|bank files/i, 'money'],
  [/bank rec/i, 'bank'], [/ledger|^charges|^waiting to pay/i, 'cash'], [/budgets?$/i, 'money'], [/get my ticket/i, 'receipt'], [/^messages$/i, 'note'], [/^accounts$/i, 'user'], [/^registers$/i, 'folder'], [/^controlled register/i, 'pill'],
  [/certifications|^authoris/i, 'check2'], [/issued vs/i, 'swap'], [/^payers/i, 'cash'], [/order imaging/i, 'ribs'],
  [/quotation|quotes|contracts?|purchase|reorder/i, 'bag'], [/^inventory|^items$|^kits|receiving|donations|adjustments|batch|issue notes|loans|reagents|unit inventory|^counts|count recon|consumables/i, 'box'],
  [/transfers?$|^admissions and/i, 'swap'], [/drug (info|inter)|counselling/i, 'pill'], [/donors|discards/i, 'drop'], [/growth|sick child|children|newborn|births?$/i, 'baby'],
  [/after birth|women in line|pregnancy|labour/i, 'preg'], [/vaccin/i, 'syr'], [/^studies|imaging requests|examinations?$|rooms and machines|scan(ning)?$|contrast|repeat and reject/i, 'ribs'],
  [/anaesthesia|^theatre|in theatre|booking and readiness|instrument sets/i, 'scalpel'], [/^resuscitation|^triage/i, 'hpulse'], [/kitchen|meal|diet/i, 'meal'],
  [/transport/i, 'amb'], [/roster|recruitment|team|staff (records|summary)|supplier profile|suppliers$|donor profile/i, 'people'], [/schedule|^follow-ups?$|training/i, 'cal'],
  [/surveillance|malaria|community/i, 'globe'], [/test catalog|sent out tests/i, 'flask'], [/^backups/i, 'folder'], [/doctor’s orders|^waiting for me|clearance|duplicate|\bmerge|corrections|follow-up$|^(access|privacy) requests|requests to approve/i, 'tasks'], [/^referrals/i, 'swap'],
  [/activity and dep/i, 'chart'], [/announcements/i, 'bell'], [/^(health and safety|conduct)/i, 'shield'], [/triage|nursing round/i, 'thermo'],
];
/** The drawing picks an icon from the words of a title (its ICONS table): same rules, same order. */
const BY_WORDS: [RegExp, IconName][] = [
  [/specimen|sample|prélèv|échantillon/i, 'tube'],
  [/direct payment|take payment/i, 'cash'], [/receipt|invoice|statement/i, 'receipt'], [/refund|reversal|return/i, 'undo'],
  [/price|tariff|categor/i, 'tag'], [/check a doc|verif|quality|audit/i, 'check2'], [/report|overview|performance|hospital today|figures/i, 'chart'],
  [/^help/i, 'help'], [/\bfind\b|search/i, 'search'], [/task|approval/i, 'tasks'], [/witness/i, 'eye'], [/room balance|handover|offline/i, 'swap'],
  [/dose|medic|pharm|dispens|prescri/i, 'pill'], [/\bwards?\b|\bbeds?\b|patients hosp/i, 'bed'], [/\blab(oratory|our)?\b|result|collect|imag|\becho|exam/i, 'flask'],
  [/blood|crossmatch|transfusion|vital/i, 'drop'], [/cash|payment|claim|money/i, 'cash'], [/shift|leave|appointment|clinic|timetable|theatre/i, 'cal'],
  [/emergency|flag|casualt|incident|critical/i, 'alert'], [/stock|\bstores?\b|suppl|goods|meal|diet|transport|request/i, 'box'],
  [/antenatal|consult/i, 'heart'], [/access|staff badge|visitor|\bgate\b|privacy|session/i, 'shield'], [/\block\b|\bpin\b|sign out/i, 'lock'],
  [/patient|queue|arriv|walk|register|staff|directory/i, 'user'],
];
const english = (text: string) => String(text).split('|')[0];
const pick = (table: [RegExp, IconName][], text: string) => table.find(([re]) => re.test(text))?.[1];
/** The icon of a page, in the menu, the bottom bar and beside its name. */
export const iconFor = (text: string): IconName => pick(BY_MEANING, english(text)) ?? pick(BY_WORDS, english(text)) ?? 'file';

/** What a button does, from its first words. A verb the drawing has no icon for (edit, delete, phone, send) uses the app's own. */
const BY_VERB: [RegExp, IconName][] = [
  [/^(emergency: skip|take payment|take a direct|part payment|defer payment|record payment|cash up|pay )/i, 'cash'],
  [/^(change|reset) pin|^lock |^block|trace and block/i, 'lock'], [/sign out$/i, 'logout'], [/phone call|^call (the doctor|a donor)/i, 'phone'],
  [/^call (a hearing|for interview)|^(re)?schedule|^book|^move to another day/i, 'cal'], [/^call (patient|again|next)/i, 'bell'],
  [/^record donation/i, 'box'], [/^start a resuscitation|^record readings/i, 'hpulse'], [/^record intervention/i, 'syr'], [/patient goes$/i, 'go'], [/partograph/i, 'activity'], [/^decide delivery/i, 'preg'],
  [/mother.s profile/i, 'user'], [/^put on a tray/i, 'meal'], [/^tray is back/i, 'undo'], [/^allow to leave/i, 'check'], [/^record the scan/i, 'scan'], [/^safety screening/i, 'check2'], [/^receive delivery/i, 'box'], [/^hand over$/i, 'swap'], [/^(last|next|previous) month/i, 'cal'],
  [/^new code/i, 'refresh'], [/^(add|new|create|register|enrol|open account)\b/i, 'plus'],
  [/repair|maintenance|\bfault|take this work|\bparts\b/i, 'wrench'], [/^report an? |^urgent help/i, 'alert'], [/hand ?over (the whole|shift|the result)|write handover/i, 'swap'],
  [/^check in or out|^time out/i, 'clock'], [/^issue invoice/i, 'receipt'], [/^sign in$|^readiness check|^second check|^bedside check|^recovery check|^postnatal check|^check$/i, 'check2'],
  [/^(edit|correct|change|update|amend|propose (a change|new)|adjust|write|decide change|ask to change)\b/i, 'edit'],
  [/^(delete|discard|destroy|record destruction)\b/i, 'bin'], [/^(return|send back|give back|undo|pay the refund|ask for a refund|raise a credit|record return|allow movements|take back)/i, 'undo'],
  [/^(remove|refuse|reject|cancel|withdraw|stop|end|not |no answer|did not|cannot|appeal lost|disable|the person stays|suspend|retire|patient did not|access stopped)/i, 'close'],
  [/^(search|find|trace|check (two|an)|look)\b/i, 'search'], [/^scan|wristband|barcode|^check (a )?(staff )?badge/i, 'scan'],
  [/^(send|submit|publish|pass on|hand to)\b/i, 'send'], [/^(reply|answer|ask|add a comment|record the insurer|tell)\b/i, 'message'],
  [/^(approve|accept|confirm|verify|validate|release|inspect|sign (the|document)|acknowledge|complete|finish|done|mark|gone in|let in|course passed|appeal won|hired|post entry|shortlist|post |enable|back in|put in|the service is back|use first|resolve|declared|care given|delivery is complete|count this|receive|decide|check in\b(?! or))/i, 'check'],
  [/^(put on hold|hold |set a unit aside)/i, 'lock'], [/^(pause|wait|resume)/i, 'clock'], [/^unit came back/i, 'undo'], [/^give to somebody/i, 'user'], [/^(record a|take the|record) donation/i, 'drop'], [/^test (the|this) unit/i, 'flask'], [/^investigate/i, 'alert'], [/^record control/i, 'check2'], [/^print/i, 'note'], [/^(close|freeze)/i, 'lock'], [/colour guide/i, 'eye'], [/manual|about/i, 'help'], [/^start|^go to/i, 'go'],
  [/^(issue|pick|receive goods|top up)/i, 'box'], [/transfer|swap|move /i, 'swap'], [/chart|the record$|full request/i, 'folder'],
];
/** Three buttons on which the drawing itself puts an icon of another meaning (an "undo" on a new code, a bell on a fault). */
const NOT_AS_DRAWN: [RegExp, IconName][] = [[/^new code/i, 'refresh'], [/^report a fault/i, 'wrench'], [/^leaving the department/i, 'go']];
type Worded = { key: string; label: string; target: { kind: string }; drawn: { icon?: IconName; form?: { title: string } } | null };
/** The icon of a button: the one drawn on it, else by what it does, else by what its form is about. A paper is always a paper. */
export function buttonIcon(b: Worded): IconName {
  const drawn = b.drawn?.icon, wrong = pick(NOT_AS_DRAWN, english(b.label));
  if (drawn) return wrong && b.target.kind !== 'doc' ? wrong : drawn;
  if (b.target.kind === 'doc') return 'file';
  const about = iconFor(b.drawn?.form?.title ?? b.label), own = iconFor(b.label);
  return pick(BY_VERB, english(b.label)) ?? (own !== 'file' ? own : about !== 'file' ? about : b.target.kind === 'form' ? 'note' : 'file');
}

/** The icon beside the name of a form: the same as on a button of that name. */
export const formIcon = (title: string): IconName => buttonIcon({ key: english(title), label: title, target: { kind: 'form' }, drawn: null });

/** The drawing's icon of each desk (DICON). */
const DESK: Record<string, IconName> = {
  admin: 'sliders', billing: 'receipt', biomedical: 'wrench', bloodbank: 'drop', buyer: 'bag', cashier: 'cash', director: 'hosp', doctor: 'steth',
  emergency: 'amb', finance: 'bank', hr: 'people', insurance: 'shield', kiosk: 'receipt', kitchen: 'meal', lab: 'micro', maternity: 'baby', nurse: 'thermo',
  obstetrician: 'preg', payroll: 'money', pediatrician: 'smile', pharmacist: 'rx', programmes: 'globe', radiologist: 'ribs', reception: 'people',
  records: 'folder', security: 'gate', sonographer: 'probe', stock: 'box', theatre: 'scalpel', ward_nurse: 'bed',
};
export const deskIcon = (desk: string): IconName => DESK[desk] ?? 'file';

/** Icon beside a form field label (the drawing's fieldIcon table). The first line keeps a word inside another word from deciding ("discount" is no box). */
const BY_FIELD: [RegExp, IconName][] = [
  [/^(policy|visit number|claim number|diagnosis|medical reason)|member number/i, 'note'], [/^(card )?valid until|^card valid|^wanted for/i, 'cal'], [/^search/i, 'search'], [/^(telephone|phone)\b|kin phone|who is calling/i, 'phone'], [/discount|account|FCFA/i, 'cash'], [/^came (from|by)/i, 'note'], [/weight|height/i, 'scale'], [/breathing|SpO₂/i, 'wind'], [/^pain\b/i, 'smile'],
  [/date|expir|from|^to$|due/i, 'cal'], [/patient|name|who|told|witness|driver|donor|collected|released|paid to|hand over/i, 'user'],
  [/quantity|number|count|item|batch|lot|bed|trays|images/i, 'box'], [/amount|method|cash|insurer/i, 'cash'], [/temperature/i, 'thermo'],
  [/pulse|blood|pressure/i, 'hpulse'], [/medic|dose|diet|substitute/i, 'pill'], [/priority|urgency|decision|critical|result|condition/i, 'alert'],
  [/password|pin|code/i, 'lock'],
];
export const fieldIconFor = (label: string, type?: string): IconName => (type && type !== 'date' && /^to$/i.test(english(label)) ? 'go' : null) ?? BY_FIELD.find(([re]) => re.test(english(label)))?.[1] ?? 'note';

/** Button colour from its words (the drawing's TONES): red undoes or refuses, outlined holds or sends back, dark blue confirms. */
export type ButtonTone = 'bad' | 'warn' | 'ok';
const TONES: [ButtonTone, RegExp][] = [
  ['bad', /^(cancel |remove|reject|refuse|delete|void|discard|stop|revoke|block)/i],
  ['warn', /^(emergency: skip|hold|put on hold|send back|return|postpone|skip|escalate|quarantine|recall|defer|query|report|suspend)/i],
  ['ok', /^(confirm|approve|accept|complete|finish|done|verify|validate|check in|sign off|sign and|release|receive|take payment|pay |collect payment|dispense|mark )/i],
];
export const toneFor = (label: string): ButtonTone | null => TONES.find(([, re]) => re.test(english(label)))?.[0] ?? null;

/** The colour of a line: red when it is marked urgent or its state is a danger, amber when its state asks for care. Never from words, so English and French always agree. */
export const rowTone = (row: { urgent?: boolean; status?: { tone?: string } }): 'bad' | 'warn' | null => (row.urgent || row.status?.tone === 'bad' ? 'bad' : row.status?.tone === 'warn' ? 'warn' : null);
