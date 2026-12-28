/**
 * One prescription line of the consultation, worked out from what the prescriber chose and typed. Arithmetic and words only: the medicine service still
 * runs the allergy, interaction and dose checks on what is sent, and nothing here decides a dose. Whatever is not understood gives null, so the field
 * stays the prescriber's to fill.
 */
import {sellingUnit} from "../pharmacy/selling-unit.mjs";

const text = v => (typeof v === "string" ? v.trim() : "");
const number = v => { const s = text(v).replace(",", "."); return /^\d{1,6}(?:\.\d{1,4})?$/.test(s) ? Number(s) : NaN; };

/** The unit codes a published list may use for one written unit. The first one found in the hospital's list is used. */
const UNIT_CODES = {mg: ["MG"], g: ["G"], mcg: ["MCG", "UG"], ml: ["ML"], iu: ["IU", "UI"]};
const WRITTEN = {mg: "mg", g: "g", mcg: "mcg", "µg": "mcg", "μg": "mcg", ug: "mcg", ml: "ml", iu: "iu", ui: "iu"};

/**
 * The strength written in a medicine's name: "Amoxicillin 500 mg tabs" gives 500 mg. Only one plain strength is read. A name with two strengths, a
 * strength per volume ("125 mg/5 ml") or a percentage gives null: nothing is guessed.
 * @returns {{value:string,unit:string,codes:string[],words:string}|null}
 */
export function strengthOf(name) {
  const s = text(name);
  if (!s || /[+%]/.test(s)) return null;
  const found = [...s.matchAll(/(?<![\w.,/])(\d{1,5}(?:[.,]\d{1,3})?)\s?(mg|g|mcg|µg|μg|ug|ml|iu|ui)(?![\w/])/gi)];
  if (found.length !== 1 || /\d\s?(?:mg|g|mcg|µg|μg|ug|ml|iu|ui)\s?\//i.test(s)) return null;
  const unit = WRITTEN[found[0][2].toLowerCase()], value = found[0][1].replace(",", ".");
  if (!unit || !(Number(value) > 0)) return null;
  return {value, unit, codes: UNIT_CODES[unit], words: `${found[0][1]} ${unit === "iu" ? found[0][2].toUpperCase() : unit}`};
}

/** The codes of "so many times a day", as hospitals publish them. The first one found in the hospital's list is used. */
export const TIMES_CODES = Object.freeze({
  1: ["OD", "ONCE_DAILY", "QD", "DAILY"],
  2: ["BD", "BID", "TWICE_DAILY", "TWICE_A_DAY"],
  3: ["TDS", "TID", "THREE_TIMES_DAILY", "THREE_TIMES_A_DAY"],
  4: ["QDS", "QID", "FOUR_TIMES_DAILY", "FOUR_TIMES_A_DAY"],
});
// The words of a published code, not a hospital's choice: "every 8 hours" is three times in a day whatever the hospital.
const A_DAY = {};
for (const [n, codes] of [[6, ["EVERY_4_HOURS", "Q4H"]], [4, ["EVERY_6_HOURS", "Q6H"]], [3, ["EVERY_8_HOURS", "Q8H"]], [2, ["EVERY_12_HOURS", "Q12H"]], [1, ["AT_NIGHT", "NOCTE", "ON", "MANE"]]]) for (const c of codes) A_DAY[c] = n;
for (const [n, codes] of Object.entries(TIMES_CODES)) for (const c of codes) A_DAY[c] = Number(n);
const SINGLE = ["STAT", "ONCE"];

/** How many times a day a frequency code means; null when the code is not one of the known daily ones (weekly, as needed, a hospital's own code). */
export function timesADay(code) {
  const c = text(code).toUpperCase();
  return Object.hasOwn(A_DAY, c) ? A_DAY[c] : null;
}

// The calendar, not a hospital's choice: a week is seven days.
const DAYS = {};
for (const [n, codes] of [[1, ["D", "DAY", "DAYS"]], [7, ["WK", "WEEK", "WEEKS"]]]) for (const c of codes) DAYS[c] = n;
/** A duration in whole days; null when it is not written in days or weeks. */
export function daysOf(duration, unitCode) {
  const n = number(duration), per = DAYS[text(unitCode).toUpperCase()];
  return per && n > 0 && Number.isInteger(n) ? n * per : null;
}

const COUNTED = ["TABLET", "TAB", "TABLETS", "CAPSULE", "CAP", "CAPSULES", "SACHET", "AMPOULE", "VIAL", "SUPPOSITORY"];
/**
 * How many single ones (tablets, capsules, ampoules) one dose is: the dose itself when it is counted in tablets, or the dose divided by the strength of
 * the medicine when both are in the same unit. null otherwise.
 */
export function singlesPerDose(dose, doseUnit, strength) {
  const n = number(dose), unit = text(doseUnit).toUpperCase();
  if (!(n > 0)) return null;
  if (COUNTED.includes(unit)) return n;
  if (!strength || !strength.codes.includes(unit)) return null;
  const each = n / Number(strength.value);
  // A quarter of a tablet is the smallest part anybody cuts; anything else is not a count of tablets.
  return Number.isInteger(Math.round(each * 4 * 1e6) / 1e6) ? each : null;
}

/**
 * The single ones the whole treatment needs: dose x times a day x days, rounded up to a whole one. A single dose (STAT, ONCE) needs one dose.
 * null when a part is missing or not understood, and for "as needed": the prescriber then writes the quantity.
 */
export function singlesNeeded({dose, doseUnit, strength, frequency, duration, durationUnit, asNeeded}) {
  const each = singlesPerDose(dose, doseUnit, strength);
  if (each === null || asNeeded === true) return null;
  if (SINGLE.includes(text(frequency).toUpperCase())) return Math.ceil(each);
  const times = timesADay(frequency), days = daysOf(duration, durationUnit);
  if (!times || !days) return null;
  return Math.ceil(Math.round(each * times * days * 1e6) / 1e6);
}

/**
 * The packs the pharmacy hands over for a number of single ones: 21 tablets of a box of 20 are 2 boxes. The pharmacy, the stock and the bill count
 * packs as listed, so the number is rounded up. null when the medicine is not sold in a pack of several or the number is not a whole one above zero.
 * @returns {{packs:number,size:number,inAll:number}|null}
 */
export function packsFor(singles, formulation) {
  const u = sellingUnit(formulation), s = text(String(singles ?? "")), n = Number(s);
  if (!u || u.size < 2 || !/^\d{1,6}$/.test(s) || n < 1) return null;
  const packs = Math.ceil(n / u.size);
  return {packs, size: u.size, inAll: packs * u.size};
}

/** True when the quantity of this medicine is asked in single ones and the packs are worked out: sold in a pack of several, counted as the pharmacy counts. */
export function askedInSingles(formulation, dispenseUnit) {
  const u = sellingUnit(formulation), unit = text(dispenseUnit).toUpperCase();
  return Boolean(u && u.size > 1) && (unit === "" || unit === "UNIT");
}

/**
 * The boxes "morning, afternoon, evening, night": how many times a day, and how many each time. One order carries one dose and one frequency, so the
 * numbers must be the same at each time; `uneven` says they are not, and then nothing is written.
 * @param {string[]} boxes four typed numbers; an empty box or 0 is "not at this time"
 * @returns {{times:number,each:number|null,uneven:boolean,invalid:boolean}}
 */
export function dayBoxes(boxes) {
  // "0." is a number still being typed ("0.5"): it is read as the figures before the point, not as a mistake.
  const typed = (Array.isArray(boxes) ? boxes : []).slice(0, 4).map(v => text(v).replace(/(\d)[.,]$/, "$1"));
  const invalid = typed.some(v => v !== "" && Number.isNaN(number(v)));
  const given = typed.map(number).filter(n => n > 0);
  const uneven = given.some(n => n !== given[0]);
  return {times: invalid ? 0 : given.length, each: invalid || uneven || !given.length ? null : given[0], uneven: !invalid && uneven, invalid};
}

/** The dose one box of the day means: so many single ones of the medicine's strength ("1" of 500 mg is 500). Empty when there is no strength. */
export function doseOfBoxes(each, strength) {
  if (!strength || !(each > 0)) return "";
  return String(Math.round(each * Number(strength.value) * 10000) / 10000);
}

/** The boxes that show an order already written: TDS of 500 mg, with 500 mg tablets, is 1 · 1 · 1 · empty. Four empty boxes when it cannot be shown so. */
export function boxesOf(dose, doseUnit, strength, frequency) {
  const each = singlesPerDose(dose, doseUnit, strength), times = timesADay(frequency), empty = ["", "", "", ""];
  if (each === null || !times || times > 4) return empty;
  const at = {1: [0], 2: [0, 3], 3: [0, 1, 3], 4: [0, 1, 2, 3]}[times];
  return empty.map((_, i) => (at.includes(i) ? String(each) : ""));
}

/**
 * Every field of the prescription that is still missing or not a number, all at once, by the name of its box. Empty when the form can be sent.
 * @returns {("medicine"|"dose"|"unit"|"route"|"frequency"|"duration"|"durationUnit"|"quantity"|"dispenseUnit"|"indication")[]}
 */
export function missingFields(rx) {
  const out = [], has = k => text(rx?.[k]) !== "", amount = v => /^[0-9]{1,6}([.][0-9]{1,4})?$/.test(text(v)) && Number(text(v)) > 0;
  if (!has("entry") || !/^[1-9][0-9]*$/.test(text(rx?.version))) out.push("medicine");
  if (!amount(rx?.dose)) out.push("dose");
  if (!has("unitSystem") || !has("unitCode")) out.push("unit");
  if (!has("routeSystem") || !has("routeCode")) out.push("route");
  if (!has("freqSystem") || !has("freqCode")) out.push("frequency");
  // A duration is not required; when one is written it is a number with its unit, and a unit alone is not a duration.
  const unit = has("durationSystem") && has("durationUnit");
  if (has("duration") ? !amount(rx?.duration) : unit) out.push("duration");
  if (has("duration") && !unit) out.push("durationUnit");
  if (!amount(rx?.qty)) out.push("quantity");
  if (!has("qtyUnit") && !["", "UNIT"].includes(text(rx?.unitCode).toUpperCase())) out.push("dispenseUnit");
  if (!has("indication")) out.push("indication");
  return out;
}

/**
 * The boxes to show after the dose or the frequency changed: what the prescriber typed in them stays while it still says the same as the fields (so
 * "morning and afternoon" is not moved), otherwise they are written again from the fields.
 */
export function boxesFor(typed, dose, doseUnit, strength, frequency) {
  const b = dayBoxes(typed);
  if (b.each !== null && b.each === singlesPerDose(dose, doseUnit, strength) && b.times === timesADay(frequency)) return typed;
  return boxesOf(dose, doseUnit, strength, frequency);
}

/** The first of the wanted codes that a published list holds, written as the list writes it; empty when it holds none. */
export function heldCode(listed, wanted) {
  for (const want of Array.isArray(wanted) ? wanted : []) {
    const c = (Array.isArray(listed) ? listed : []).find(x => typeof x === "string" && x.toUpperCase() === String(want).toUpperCase());
    if (c) return c;
  }
  return "";
}

const FIELD = {
  medicine: ["Medicine", "Choose the medicine.", "Médicament", "Choisissez le médicament."],
  dose: ["Dose", "Write the dose as a number, for example 500.", "Dose", "Écrivez la dose en chiffres, par exemple 500."],
  unit: ["Unit", "Choose the unit of the dose.", "Unité", "Choisissez l’unité de la dose."],
  route: ["Route", "Choose how it is given.", "Voie", "Choisissez la voie."],
  frequency: ["Frequency", "Choose how often it is given.", "Fréquence", "Choisissez la fréquence."],
  duration: ["Duration", "Write the duration as a number, or leave the duration and its unit empty.", "Durée", "Écrivez la durée en chiffres, ou laissez la durée et son unité vides."],
  durationUnit: ["Duration unit", "Choose the unit of the duration (days, weeks).", "Unité de durée", "Choisissez l’unité de la durée (jours, semaines)."],
  quantity: ["Quantity", "Write the quantity to hand over as a number.", "Quantité", "Écrivez la quantité à remettre en chiffres."],
  dispenseUnit: ["Dispensing unit", "Choose the dispensing unit: what the pharmacy hands over (unit as sold: box, bottle), not the dose unit.", "Unité à délivrer", "Choisissez l’unité à délivrer : ce que la pharmacie remet (unité telle que vendue : boîte, flacon), pas l’unité de dose."],
  indication: ["Indication", "Write why it is prescribed, or press a diagnosis of this visit.", "Indication", "Écrivez pourquoi il est prescrit, ou appuyez sur un diagnostic de cette visite."],
};
/** The name of a field and what to do about it, for the line beside its box and for the list at the top. */
export function fieldWords(field, fr) {
  const w = Object.hasOwn(FIELD, field) ? FIELD[field] : null;
  return w ? {name: w[fr ? 2 : 0], ask: w[fr ? 3 : 1]} : {name: String(field), ask: ""};
}
/** "Complete the marked fields: Dose, Route, Quantity." Empty when nothing is missing. */
export function missingWords(missing, fr) {
  const names = (Array.isArray(missing) ? missing : []).map(k => fieldWords(k, fr).name);
  return names.length ? (fr ? "Complétez les champs marqués : " : "Complete the marked fields: ") + names.join(", ") + "." : "";
}
