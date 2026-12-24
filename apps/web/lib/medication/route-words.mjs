// Plain words for a route code, in English and French, for the places that show an order: summaries, prints, the bedside round.
// This is display only. Which routes exist and which a medicine may be given by is the hospital's reviewed reference (the route terminology and the
// prescribing rule package); the prescriber's list takes its names from there. An unknown code is shown as itself, never guessed.
const WORDS = {
  ORAL: ["by mouth", "par voie orale"], PO: ["by mouth", "par voie orale"],
  SUBLINGUAL: ["under the tongue", "par voie sublinguale"],
  BUCCAL: ["inside the cheek", "par voie buccale (dans la joue)"],
  OROMUCOSAL: ["in the mouth (rinse or spray, not swallowed)", "dans la bouche (bain de bouche ou spray, sans avaler)"],
  GASTRIC_TUBE: ["by feeding tube", "par sonde gastrique"],
  IV: ["into a vein", "par voie intraveineuse"], INTRAVENOUS: ["into a vein", "par voie intraveineuse"],
  IM: ["into a muscle", "par voie intramusculaire"], INTRAMUSCULAR: ["into a muscle", "par voie intramusculaire"],
  SC: ["under the skin", "par voie sous-cutanée"], SUBCUTANEOUS: ["under the skin", "par voie sous-cutanée"],
  INTRADERMAL: ["into the skin", "par voie intradermique"],
  INTRAOSSEOUS: ["into the bone", "par voie intra-osseuse"],
  INTRA_ARTICULAR: ["into a joint", "par voie intra-articulaire"],
  EPIDURAL: ["epidural", "par voie péridurale"],
  INTRATHECAL: ["spinal (intrathecal)", "par voie intrathécale (rachidienne)"], SPINAL: ["spinal (intrathecal)", "par voie intrathécale (rachidienne)"],
  INFILTRATION: ["by local infiltration", "par infiltration locale"],
  INHALATION: ["by inhalation", "par inhalation"], INHALED: ["by inhalation", "par inhalation"], INH: ["by inhalation", "par inhalation"],
  NASAL: ["in the nose", "par voie nasale"],
  OPHTHALMIC: ["in the eye", "dans l’œil"],
  OTIC: ["in the ear", "dans l’oreille"],
  TOPICAL: ["on the skin", "sur la peau"],
  TRANSDERMAL: ["by skin patch", "par patch (voie transdermique)"],
  RECTAL: ["in the rectum", "par voie rectale"],
  VAGINAL: ["in the vagina", "par voie vaginale"],
  URETHRAL: ["in the urethra", "par voie urétrale"],
  // Written on a medicine in the formulary, never on an order: the prescriber says which one.
  PARENTERAL: ["by injection (the prescriber chooses how)", "par injection (le prescripteur précise la voie)"],
  OPHTHALMIC_OTIC: ["in the eye or ear (the prescriber chooses)", "dans l’œil ou l’oreille (le prescripteur précise)"],
  TO_CONFIRM: ["route to confirm in the formulary", "voie à confirmer dans le formulaire"],
};

/** The route in words, or the code as written when it is not known. */
export function routeWords(code, lang) {
  const raw = String(code ?? "").trim(), w = Object.hasOwn(WORDS, raw.toUpperCase()) ? WORDS[raw.toUpperCase()] : null;
  return w ? w[lang === "fr" ? 1 : 0] : raw;
}
