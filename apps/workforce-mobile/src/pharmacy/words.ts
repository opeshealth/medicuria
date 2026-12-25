/** Units, reasons, packs and routes of the pharmacy in plain words, the same as on the web (apps/web/lib/pharmacy, lib/medication). No React Native here, so node can test it. */
export type Lang = 'en' | 'fr';
type Pair = [en: string, fr: string];

const WORDS: Record<string, Pair> = {
  // units and forms
  UNIT: ['Unit', 'Unité'], BOX: ['Box', 'Boîte'], TABLET: ['Tablet', 'Comprimé'], TAB: ['Tablet', 'Comprimé'], CAPSULE: ['Capsule', 'Gélule'], VIAL: ['Vial', 'Flacon'], AMPOULE: ['Ampoule', 'Ampoule'], AMP: ['Ampoule', 'Ampoule'],
  INHALER: ['Inhaler', 'Inhalateur'], SACHET: ['Sachet', 'Sachet'], TUBE: ['Tube', 'Tube'], BOTTLE: ['Bottle', 'Bouteille'], PACKET: ['Packet', 'Paquet'], PACK: ['Pack', 'Paquet'], SUPPOSITORY: ['Suppository', 'Suppositoire'], ML: ['mL', 'mL'],
  // reasons of a stock movement or a count
  COUNT_GAIN: ['More found when counting', 'Excédent constaté au comptage'], COUNT_LOSS: ['Less found when counting', 'Manquant constaté au comptage'], COUNT_VARIANCE: ['Difference found when counting', 'Écart constaté au comptage'],
  OPENING_STOCK: ['Opening stock', 'Stock d’ouverture'], SUPPLIER_DELIVERY: ['Delivery from the supplier', 'Livraison du fournisseur'], TRANSFER_IN: ['Received from another store', 'Reçu d’un autre magasin'], TRANSFER_OUT: ['Sent to another store', 'Envoyé à un autre magasin'],
  WARD_RETURN: ['Returned unused by a ward', 'Retourné non utilisé par un service'], RETURN: ['Return', 'Retour'], RETURN_TO_SUPPLIER: ['Returned to the supplier', 'Retourné au fournisseur'],
  DAMAGED: ['Damaged or broken', 'Abîmé ou cassé'], LOST: ['Lost', 'Perdu'], EXPIRED: ['Expired', 'Périmé'], STOCK_CORRECTION: ['Correction of an error', 'Correction d’une erreur'], MISCOUNT: ['Miscount', 'Erreur de comptage'], MISSING: ['Missing', 'Manquant'],
  NOT_RECORDED: ['Movement not recorded', 'Mouvement non enregistré'], EMR_FILE_CORRECTION: ['Corrected from the hospital’s own file', 'Corrigé d’après le fichier de l’hôpital'],
  // the state of a batch
  ACTIVE: ['In use', 'Utilisable'], QUARANTINED: ['Set aside', 'Isolé'], RECALLED: ['Recalled', 'Rappelé'],
};
const keyOf = (code: unknown) => String(code ?? '').trim().toUpperCase().replace(/[\s-]+/g, '_').replace(/^SYNTHETIC_/, '');
const known = (code: unknown): Pair | null => { const k = keyOf(code); return Object.hasOwn(WORDS, k) ? WORDS[k] : /S$/.test(k) && Object.hasOwn(WORDS, k.slice(0, -1)) ? WORDS[k.slice(0, -1)] : null; };
/** A code of the pharmacy as people read it. A word the hospital chose itself is shown as written, without underscores. */
export function pharmacyWord(code: unknown, lang: Lang): string {
  const w = known(code);
  if (w) return w[lang === 'fr' ? 1 : 0];
  const t = keyOf(code).replace(/_+/g, ' ').trim().toLowerCase();
  return t && t[0].toUpperCase() + t.slice(1);
}
/** The unit beside a quantity: "21 capsule". */
export const unitWord = (code: unknown, lang: Lang) => (keyOf(code) === 'ML' ? 'mL' : pharmacyWord(code, lang).toLowerCase());

/** Pack notes of the hospital's price list: "B/30" is a box of 30, "TAB/1" a single tablet. */
const PACKS: Record<string, { per: Pair; many?: Pair }> = {
  B: { per: ['box', 'par boîte'] }, TIN: { per: ['tin', 'par boîte métallique'] }, PKT: { per: ['packet', 'par paquet'] },
  TAB: { per: ['tablet', 'au comprimé'], many: ['tablets', 'comprimés'] }, TABS: { per: ['tablet', 'au comprimé'], many: ['tablets', 'comprimés'] }, AMP: { per: ['ampoule', 'à l’ampoule'], many: ['ampoules', 'ampoules'] }, VIAL: { per: ['vial', 'au flacon'], many: ['vials', 'flacons'] },
  TUBE: { per: ['tube', 'au tube'], many: ['tubes', 'tubes'] }, BTLE: { per: ['bottle', 'à la bouteille'], many: ['bottles', 'bouteilles'] }, CRAYON: { per: ['stick', 'au crayon'], many: ['sticks', 'crayons'] },
};
/** The form or pack of a medicine. A note that is not understood is shown as written; one that says nothing is left out. */
export function formWord(form: unknown, lang: Lang): string {
  const raw = String(form ?? '').trim(), fr = lang === 'fr';
  if (/^(?:pack )?not stated$|^to confirm$/i.test(raw)) return '';
  const m = /^(?:pack\s+)?([A-Z]+)\/(\d{1,4})$/.exec(raw), p = m && Object.hasOwn(PACKS, m[1]) ? PACKS[m[1]] : null, size = Number(m?.[2]);
  if (p && size > 0) {
    if (size === 1) return fr ? `vendu ${p.per[1]}` : `sold per ${p.per[0]}`;
    if (p.many) return fr ? `vendu par lot de ${size} ${p.many[1]}` : `sold per pack of ${size} ${p.many[0]}`;
    return fr ? `vendu ${p.per[1]} de ${size}` : `sold per ${p.per[0]} of ${size}`;
  }
  const w = known(raw);
  return w ? w[fr ? 1 : 0].toLowerCase() : raw;
}

/** How dangerous a recorded allergy is. */
const DANGER: Record<string, Pair> = { HIGH: ['high risk', 'risque élevé'], LOW: ['low risk', 'risque faible'], UNABLE_TO_ASSESS: ['risk not known', 'risque inconnu'] };
export const dangerWord = (code: unknown, lang: Lang): string => { const k = keyOf(code); return Object.hasOwn(DANGER, k) ? DANGER[k][lang === 'fr' ? 1 : 0] : pharmacyWord(code, lang).toLowerCase(); };

const ROUTES: Record<string, Pair> = {
  ORAL: ['by mouth', 'par voie orale'], PO: ['by mouth', 'par voie orale'], SUBLINGUAL: ['under the tongue', 'par voie sublinguale'], BUCCAL: ['inside the cheek', 'par voie buccale (dans la joue)'],
  OROMUCOSAL: ['in the mouth (rinse or spray, not swallowed)', 'dans la bouche (bain de bouche ou spray, sans avaler)'], GASTRIC_TUBE: ['by feeding tube', 'par sonde gastrique'],
  IV: ['into a vein', 'par voie intraveineuse'], INTRAVENOUS: ['into a vein', 'par voie intraveineuse'], IM: ['into a muscle', 'par voie intramusculaire'], INTRAMUSCULAR: ['into a muscle', 'par voie intramusculaire'],
  SC: ['under the skin', 'par voie sous-cutanée'], SUBCUTANEOUS: ['under the skin', 'par voie sous-cutanée'], INTRADERMAL: ['into the skin', 'par voie intradermique'], INTRAOSSEOUS: ['into the bone', 'par voie intra-osseuse'],
  INTRA_ARTICULAR: ['into a joint', 'par voie intra-articulaire'], EPIDURAL: ['epidural', 'par voie péridurale'], INTRATHECAL: ['spinal (intrathecal)', 'par voie intrathécale (rachidienne)'], SPINAL: ['spinal (intrathecal)', 'par voie intrathécale (rachidienne)'],
  INFILTRATION: ['by local infiltration', 'par infiltration locale'], INHALATION: ['by inhalation', 'par inhalation'], INHALED: ['by inhalation', 'par inhalation'], INH: ['by inhalation', 'par inhalation'], NASAL: ['in the nose', 'par voie nasale'],
  OPHTHALMIC: ['in the eye', 'dans l’œil'], OTIC: ['in the ear', 'dans l’oreille'], TOPICAL: ['on the skin', 'sur la peau'], TRANSDERMAL: ['by skin patch', 'par patch (voie transdermique)'], RECTAL: ['in the rectum', 'par voie rectale'],
  VAGINAL: ['in the vagina', 'par voie vaginale'], URETHRAL: ['in the urethra', 'par voie urétrale'], PARENTERAL: ['by injection (the prescriber chooses how)', 'par injection (le prescripteur précise la voie)'],
  OPHTHALMIC_OTIC: ['in the eye or ear (the prescriber chooses)', 'dans l’œil ou l’oreille (le prescripteur précise)'], TO_CONFIRM: ['route to confirm', 'voie à confirmer'],
};
/** The route in words, or as written when it is not known: never guessed. */
export const routeWord = (code: unknown, lang: Lang): string => { const k = keyOf(code); return Object.hasOwn(ROUTES, k) ? ROUTES[k][lang === 'fr' ? 1 : 0] : String(code ?? '').trim(); };

/** What the import of the price list wrote (its source, a price, a number) is not a permitted use of the medicine. */
export const permittedUse = (use: unknown): string => { const u = String(use ?? '').trim(); return /Selling price\b.*\d|^Stocked by this hospital|^Standard default, to be confirmed|^SYNTHETIC/i.test(u) ? '' : u; };

/** The drawn categories of "Stock by category", read from the medicine group the hospital approved. Another group stays under "All". */
const GROUPS: [string, RegExp][] = [
  ['Antibiotics', /antibiot|antibact|penicill|pénicill|cephalosporin|céphalosporin|macrolide|quinolone|aminoglycosid|aminosid/i],
  ['Pain', /analges|analgés|antalgi|pain|douleur|opioid|opioïd|nsaid|\bains\b|anti-?inflammato/i], ['Diabetes', /diabet|diabèt|insulin|hypoglyc/i],
];
export const stockGroups = (medicineClass: unknown): string[] => GROUPS.filter(([, re]) => re.test(String(medicineClass ?? ''))).map(([g]) => g);
