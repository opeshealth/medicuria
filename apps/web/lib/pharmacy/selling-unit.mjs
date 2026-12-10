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

/** A medicine name followed by its selling unit. */
export function withSellingUnit(name, formulation, lang) {
  const label = sellingUnitLabel(formulation, lang);
  return label ? `${name} · ${label}` : String(name ?? "");
}
