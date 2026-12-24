/**
 * The diagnosis search of the consultation. The hospital's own ICD list is asked first. A hospital that has loaded none, or whose list does not
 * answer the words, still gets the common diagnoses: the same short WHO ICD-10 list as the web page (apps/web ConsultationDrawers ICD10_PRESETS).
 */
import { searchConcepts } from '../doctor/consultEncounter';

export interface FoundDiagnosis { code: string; title: string; system: string }
const COMMON: [code: string, en: string, fr: string][] = [
  ['B50.9', 'Plasmodium falciparum malaria, unspecified', 'Paludisme à Plasmodium falciparum'],
  ['I10', 'Essential (primary) hypertension', 'Hypertension artérielle essentielle'],
  ['E11.9', 'Type 2 diabetes mellitus without complications', 'Diabète sucré de type 2 sans complication'],
  ['J18.9', 'Pneumonia, unspecified', 'Pneumonie, sans précision'],
  ['K35.8', 'Acute appendicitis, unspecified', 'Appendicite aiguë, sans précision'],
  ['D50.9', 'Iron deficiency anaemia', 'Anémie ferriprive'],
  ['N39.0', 'Urinary tract infection, site not specified', 'Infection des voies urinaires'],
  ['A09', 'Acute infectious gastroenteritis', 'Gastro-entérite aiguë infectieuse'],
  ['J45.9', 'Asthma, unspecified', 'Asthme, sans précision'],
  ['R07.9', 'Chest pain, unspecified', 'Douleur thoracique, sans précision'],
];
/** Accents and capitals do not matter: "diabete" finds "Diabète". */
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export async function findDiagnoses(words: string, lang: 'en' | 'fr'): Promise<FoundDiagnosis[]> {
  const found = await searchConcepts(words);
  if (found.length) return found;
  const q = plain(words.trim());
  return COMMON.filter((d) => plain(d.join(' ')).includes(q)).map(([code, en, fr]) => ({ code, title: lang === 'fr' ? fr : en, system: 'ICD-10' }));
}
