// What one unit of a dispensed quantity is, read from a medicine's pack note.
//
// A hospital price list gives each medicine one price and one pack note: "B/30" is a box of 30,
// "TAB/1" a single tablet. The price is for that pack, and billing multiplies it by the quantity
// handed over. So the quantity counts packs as listed: boxes for "B/30", tablets for "TAB/1".
// Nothing here changes a price or a quantity; it only puts the listed unit into words.
// A note that is not understood is returned as written rather than guessed.

const CONTAINERS = {
  B: {en: "box", fr: "boîte", frPer: "par boîte", box: true},
  TAB: {en: "tablet", fr: "comprimé", frPer: "au comprimé", plural: {en: "tablets", fr: "comprimés"}},
  TABS: {en: "tablet", fr: "comprimé", frPer: "au comprimé", plural: {en: "tablets", fr: "comprimés"}},
  AMP: {en: "ampoule", fr: "ampoule", frPer: "à l’ampoule", plural: {en: "ampoules", fr: "ampoules"}},
  VIAL: {en: "vial", fr: "flacon", frPer: "au flacon", plural: {en: "vials", fr: "flacons"}},
  TUBE: {en: "tube", fr: "tube", frPer: "au tube", plural: {en: "tubes", fr: "tubes"}},
  BTLE: {en: "bottle", fr: "bouteille", frPer: "à la bouteille", plural: {en: "bottles", fr: "bouteilles"}},
  TIN: {en: "tin", fr: "boîte métallique", frPer: "par boîte métallique", box: true},
  PKT: {en: "packet", fr: "paquet", frPer: "par paquet", box: true},
  CRAYON: {en: "stick", fr: "crayon", frPer: "au crayon", plural: {en: "sticks", fr: "crayons"}},
};

/** @returns {{container:string,size:number,perBox:boolean}|null} null when the note is not a plain "X/N" pack. */
export function sellingUnit(formulation) {
  const m = /^(?:pack\s+)?([A-Z]+)\/(\d{1,4})$/.exec(String(formulation ?? "").trim());
  if (!m || !CONTAINERS[m[1]]) return null;
  const size = Number(m[2]);
  if (size < 1) return null;
  return {container: m[1], size, perBox: Boolean(CONTAINERS[m[1]].box) || size > 1};
}

/** Plain words for the listed selling unit, or the note as written when it is not understood. */
export function sellingUnitLabel(formulation, lang) {
  const raw = String(formulation ?? "").trim(), u = sellingUnit(raw);
  if (!u) return raw;
  const c = CONTAINERS[u.container], fr = lang === "fr";
  if (c.box) return u.size === 1 ? (fr ? `vendu ${c.frPer}` : `sold per ${c.en}`) : (fr ? `vendu ${c.frPer} de ${u.size}` : `sold per ${c.en} of ${u.size}`);
  if (u.size === 1) return fr ? `vendu ${c.frPer}` : `sold per ${c.en}`;
  return fr ? `vendu par lot de ${u.size} ${c.plural.fr}` : `sold per pack of ${u.size} ${c.plural.en}`;
}

/** What several of a pack are called. The plural of "tablet" and the like is not here: a pack of several tablets is called a pack. */
const MANY = {B: ["boxes", "boîtes"], TIN: ["tins", "boîtes métalliques"], PKT: ["packets", "paquets"]};

/** The words of a pack of several ("box of 8", "pack of 30 tablets"), or null when it is sold one by one or the note is not understood. */
function severalPack(formulation, lang) {
  const u = sellingUnit(formulation);
  if (!u || u.size === 1) return null;
  const fr = lang === "fr", c = CONTAINERS[u.container], of = fr ? "de" : "of", what = c.box ? "" : ` ${c.plural[fr ? "fr" : "en"]}`;
  const one = c.box ? c[fr ? "fr" : "en"] : fr ? "lot" : "pack", many = c.box ? MANY[u.container][fr ? 1 : 0] : fr ? "lots" : "packs";
  return {size: u.size, one, many, pack: `${one} ${of} ${u.size}${what}`, packs: `${many} ${of} ${u.size}${what}`};
}

/**
 * What a typed quantity means in packs: "2 boxes of 14 = 28 in all". Prescribing, dispensing and stock all count packs as listed, so a tablet
 * count typed by mistake shows itself ("14 boxes of 14 = 196 in all"). Empty while the quantity is not a number above zero, or when the medicine
 * carries no pack note: nothing is guessed. A note that is not understood is repeated as written.
 */
export function quantityInPacks(quantity, formulation, lang) {
  const typed = String(quantity ?? "").trim(), raw = String(formulation ?? "").trim(), q = Number(typed), fr = lang === "fr";
  if (!/^\d+(?:\.\d+)?$/.test(typed) || !(q > 0)) return "";
  const show = v => (fr ? String(v).replace(".", ",") : String(v)), u = sellingUnit(raw);
  if (!u) return /^pack\s+(?!not stated)\S/i.test(raw) ? `${show(q)} × ${raw}` : "";
  const p = severalPack(raw, lang);
  if (!p) return `${show(q)} × ${CONTAINERS[u.container][fr ? "fr" : "en"]}`;
  return `${show(q)} ${q > 1 ? p.packs : p.pack} = ${show(Math.round(q * p.size * 10000) / 10000)} ${fr ? "au total" : "in all"}`;
}

/** The name of the quantity field for a medicine sold in a pack of several: "Boxes to hand over (box of 8)". Empty otherwise: the usual name stays. */
export function packFieldLabel(formulation, lang) {
  const p = severalPack(formulation, lang);
  return p ? `${p.many[0].toUpperCase()}${p.many.slice(1)} ${lang === "fr" ? "à remettre" : "to hand over"} (${p.pack})` : "";
}

/**
 * A count of single ones typed where packs are counted: how many packs hold it (rounded up), with the words of the button that writes it. Nothing is
 * changed by itself. Null when there is nothing to propose: not a whole number, already the same number, or not sold in a pack of several.
 */
export function singlesAsPacks(quantity, formulation, lang) {
  const typed = String(quantity ?? "").trim(), p = severalPack(formulation, lang), q = Number(typed);
  if (!p || !/^\d{1,6}$/.test(typed) || q < 1) return null;
  const packs = Math.ceil(q / p.size), name = packs > 1 ? p.many : p.one;
  if (packs === q) return null;
  return {packs: String(packs), words: lang === "fr" ? `Je voulais dire ${q} à l’unité : écrire ${packs} ${name}` : `I meant ${q} single ones: write ${packs} ${name}`};
}

/** The unit in which the pharmacy's rules, stock and prices count a medicine: one pack as it is sold. */
export const PACK_UNIT = "UNIT";

/** What to say when a quantity to hand over is written in another unit than the one the pharmacy counts. Nothing is converted. Empty when it fits. */
export function otherUnitAsked(unit, formulation, lang) {
  const u = String(unit ?? "").trim().toUpperCase();
  if (!u || u === PACK_UNIT) return "";
  const label = sellingUnit(formulation) ? ` (${sellingUnitLabel(formulation, lang)})` : "";
  return lang === "fr"
    ? `La pharmacie et la facture comptent ce médicament tel qu’il est vendu${label}. Dans une autre unité, la pharmacie peut le refuser et le prix peut être faux. Choisissez « unité ».`
    : `The pharmacy and the bill count this medicine as it is sold${label}. In another unit the pharmacy may refuse it and the price may be wrong. Choose "unit".`;
}

/** A medicine name followed by its selling unit. */
export function withSellingUnit(name, formulation, lang) {
  const label = sellingUnitLabel(formulation, lang);
  return label ? `${name} · ${label}` : String(name ?? "");
}
