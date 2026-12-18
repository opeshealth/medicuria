import type { IconName } from '../components/Icon';

/** Drawing 22 icon names (22-staff-phone-app.icons.svg) mapped to the app's one icon set (src/components/Icon.tsx). */
export const DRAWN_ICON: Record<string, IconName> = {
  home: 'home', list: 'list', user: 'profile', back: 'back', go: 'chevronRight', check: 'tick', plus: 'plus', bell: 'bell',
  pill: 'pill', pillw: 'pill', rx: 'pill', bed: 'bed', bed2: 'bed', bedw: 'bed', flask: 'flask', micro: 'flask', tube: 'flask',
  drop: 'drop', cash: 'cash', money: 'cash', bank: 'cash', cal: 'calendar', alert: 'alert', box: 'box', bag: 'box', meal: 'box',
  heart: 'heart', baby: 'heart', preg: 'heart', shield: 'shield', check2: 'shieldCheck', gate: 'door', file: 'records',
  receipt: 'records', note: 'edit', signw: 'edit', lock: 'lock', search: 'search', tasks: 'clipboard', scalpel: 'clipboard',
  eye: 'eye', swap: 'swap', undo: 'refresh', tag: 'card', chart: 'dashboard', hosp: 'dashboard', scale: 'dashboard',
  help: 'help', syr: 'syringe', thermo: 'thermometer', activity: 'pulse', hpulse: 'pulse', brain: 'pulse', wind: 'wind',
  camera: 'camera', steth: 'stethoscope', scan: 'scan', ribs: 'scan', probe: 'wave', wrench: 'settings', sliders: 'settings',
  people: 'users', clock: 'clock', x: 'close', globe: 'globe', folder: 'archive', amb: 'siren', smile: 'profile',
};

/** The drawing picks an icon from the words of a title (its ICONS table); same rules, same order. */
const BY_WORDS: [RegExp, string][] = [
  [/direct payment|take payment/i, 'cash'], [/receipt|invoice|statement/i, 'receipt'], [/refund|reversal|return/i, 'undo'],
  [/price|tariff|categor/i, 'tag'], [/check a doc|verif|quality|audit/i, 'check2'], [/report|overview|performance|hospital today|figures/i, 'chart'],
  [/^help/i, 'help'], [/find|search/i, 'search'], [/task|approval/i, 'tasks'], [/witness/i, 'eye'], [/room balance|handover|offline/i, 'swap'],
  [/dose|medic|pharm|dispens|prescri/i, 'pill'], [/ward|bed|handover|patients hosp/i, 'bed'], [/specimen|sample|prélèv|échantillon/i, 'tube'],
  [/lab|sample|specimen|result|collect|imag|echo|exam/i, 'flask'], [/blood|crossmatch|transfusion|vital/i, 'drop'],
  [/cash|payment|invoice|refund|claim|money/i, 'cash'], [/shift|leave|appointment|clinic|timetable|theatre/i, 'cal'],
  [/emergency|flag|casualt|incident|critical/i, 'alert'], [/stock|store|suppl|goods|meal|diet|transport|request/i, 'box'],
  [/antenatal|consult/i, 'heart'], [/access|staff badge|visitor|gate|privacy|session/i, 'shield'], [/lock|pin|sign out/i, 'lock'],
  [/patient|queue|arriv|walk|register|staff|directory|performance/i, 'user'], [/print|document|letter|card/i, 'file'],
  [/colour|color|guide|manual|about/i, 'help'], [/attendance|check-in code|code/i, 'clock'],
];

export function iconFor(text: string): IconName {
  const en = String(text).split('|')[0];
  const hit = BY_WORDS.find(([re]) => re.test(en));
  return DRAWN_ICON[hit ? hit[1] : 'file'] ?? 'records';
}

/** Icon shown beside a form field label (the drawing's fieldIcon rules, simplified to the same groups). */
export function fieldIconFor(label: string): IconName {
  const l = String(label).split('|')[0];
  if (/date|expir|from|^to$|due|day|month|week|time/i.test(l)) return 'calendar';
  if (/patient|name|who|told|witness|driver|donor|guardian|child|staff|wearer/i.test(l)) return 'profile';
  if (/phone|telephone/i.test(l)) return 'phone';
  if (/amount|fcfa|price|pay|cash/i.test(l)) return 'cash';
  if (/temperature|°c/i.test(l)) return 'thermometer';
  if (/pressure|pulse|heart/i.test(l)) return 'pulse';
  if (/photo|picture|image|file/i.test(l)) return 'camera';
  if (/medicine|dose|drug/i.test(l)) return 'pill';
  if (/reason|why|note|what|comment|explanation|summary|finding/i.test(l)) return 'edit';
  return 'list';
}
