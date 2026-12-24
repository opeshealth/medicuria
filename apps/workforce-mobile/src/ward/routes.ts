/** How a dose is given, in plain words: the same words as the web (apps/web/lib/medication/route-words.mjs). An unknown code is shown as it is, never guessed. */
import type { Coded } from './api';

const WORDS: Record<string, [string, string]> = {
  ORAL: ['by mouth', 'par voie orale'], PO: ['by mouth', 'par voie orale'],
  SUBLINGUAL: ['under the tongue', 'par voie sublinguale'], BUCCAL: ['inside the cheek', 'par voie buccale (dans la joue)'],
  OROMUCOSAL: ['in the mouth (rinse or spray, not swallowed)', 'dans la bouche (bain de bouche ou spray, sans avaler)'],
  GASTRIC_TUBE: ['by feeding tube', 'par sonde gastrique'],
  IV: ['into a vein', 'par voie intraveineuse'], INTRAVENOUS: ['into a vein', 'par voie intraveineuse'],
  IM: ['into a muscle', 'par voie intramusculaire'], INTRAMUSCULAR: ['into a muscle', 'par voie intramusculaire'],
  SC: ['under the skin', 'par voie sous-cutanée'], SUBCUTANEOUS: ['under the skin', 'par voie sous-cutanée'],
  INTRADERMAL: ['into the skin', 'par voie intradermique'], INTRAOSSEOUS: ['into the bone', 'par voie intra-osseuse'],
  INTRA_ARTICULAR: ['into a joint', 'par voie intra-articulaire'], EPIDURAL: ['epidural', 'par voie péridurale'],
  INTRATHECAL: ['spinal (intrathecal)', 'par voie intrathécale (rachidienne)'], SPINAL: ['spinal (intrathecal)', 'par voie intrathécale (rachidienne)'],
  INFILTRATION: ['by local infiltration', 'par infiltration locale'],
  INHALATION: ['by inhalation', 'par inhalation'], INHALED: ['by inhalation', 'par inhalation'], INH: ['by inhalation', 'par inhalation'],
  NASAL: ['in the nose', 'par voie nasale'], OPHTHALMIC: ['in the eye', 'dans l’œil'], OTIC: ['in the ear', 'dans l’oreille'],
  TOPICAL: ['on the skin', 'sur la peau'], TRANSDERMAL: ['by skin patch', 'par patch (voie transdermique)'],
  RECTAL: ['in the rectum', 'par voie rectale'], VAGINAL: ['in the vagina', 'par voie vaginale'], URETHRAL: ['in the urethra', 'par voie urétrale'],
};
export const routeWords = (route: Coded | null | undefined, lang: 'en' | 'fr'): string => {
  const code = route?.code.trim() ?? '';
  return (Object.hasOwn(WORDS, code.toUpperCase()) ? WORDS[code.toUpperCase()][lang === 'fr' ? 1 : 0] : '') || code;
};
/** "500 mg"; empty when the order gives no dose. */
export const doseText = (d: { doseValue?: string | null; unit?: Coded | null }): string => (d.doseValue ? `${d.doseValue} ${d.unit?.code ?? ''}`.trim() : '');
