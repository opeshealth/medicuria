/** Words of the nursing pages inside theatre, in English and French. */
import { useA11y } from '../a11y/A11yProvider';

/** Words for the in-theatre nursing screens. Error codes reuse the theatre wording (src/theatre/i18n.ts) plus the count codes below. */
const en = {
  title: 'In theatre now', caseTitle: 'Operation record', none: 'No operation is in progress.', open: 'Open',
  anaesthesia: 'Anaesthetic record', entryKind: 'Entry type', kinds: { RECORD: 'Record', ASSESSMENT: 'Assessment' } as Record<string, string>,
  field: 'Field', value: 'Value', noFields: 'No monitoring field is configured. An administrator must set them up.', recordEntry: 'Record entry',
  noEntries: 'No anaesthetic entry yet.', correction: 'Correction',
  counts: 'Swab, needle and instrument counts', item: 'Item', before: 'Before', after: 'After', note: 'Note (required when the counts differ)',
  noItems: 'No count item is configured. The operation cannot be closed until counts are configured.', recordCount: 'Record count',
  notCounted: 'Not counted', matches: 'Matches', differs: 'Does not match',
  countBad: 'The count does not match', countBadBody: 'Check swabs, needles and instruments, then record a matching count before the case is closed.',
  confirmCount: 'Record this count?', confirmEntry: 'Record this entry?', wholeNumbers: 'Enter whole numbers (0 or more).',
  onlyInProcedure: 'Entries can be recorded while the case is open.',
  codes: {
    count_discrepancy_note_required: 'A count discrepancy needs a note.', invalid_count: 'Enter whole numbers (0 or more).',
    invalid_value: 'Enter a value (up to 500 characters).', invalid_field: 'Choose a field.', invalid_item: 'Choose an item.',
  } as Record<string, string>,
};
export type PeriopStrings = typeof en;

const fr: PeriopStrings = {
  title: 'Au bloc maintenant', caseTitle: 'Dossier per-opératoire', none: 'Aucune intervention en cours.', open: 'Ouvrir',
  anaesthesia: 'Feuille d’anesthésie', entryKind: 'Type d’entrée', kinds: { RECORD: 'Enregistrement', ASSESSMENT: 'Évaluation' },
  field: 'Champ', value: 'Valeur', noFields: 'Aucun champ de surveillance configuré. Un administrateur doit les définir.', recordEntry: 'Enregistrer l’entrée',
  noEntries: 'Aucune entrée d’anesthésie.', correction: 'Correction',
  counts: 'Comptage des compresses, aiguilles et instruments', item: 'Élément', before: 'Avant', after: 'Après', note: 'Note (obligatoire si les comptages diffèrent)',
  noItems: 'Aucun élément de comptage configuré. Le dossier ne peut pas être clôturé sans comptages configurés.', recordCount: 'Enregistrer le comptage',
  notCounted: 'Non compté', matches: 'Concordant', differs: 'Non concordant',
  countBad: 'Le comptage ne concorde pas', countBadBody: 'Vérifiez les compresses, les aiguilles et les instruments, puis enregistrez un comptage concordant avant la clôture.',
  confirmCount: 'Enregistrer ce comptage ?', confirmEntry: 'Enregistrer cette entrée ?', wholeNumbers: 'Saisissez des nombres entiers (0 ou plus).',
  onlyInProcedure: 'Les entrées s’enregistrent tant que le dossier est ouvert.',
  codes: {
    count_discrepancy_note_required: 'Un écart de comptage exige une note.', invalid_count: 'Saisissez des nombres entiers (0 ou plus).',
    invalid_value: 'Saisissez une valeur (500 caractères au plus).', invalid_field: 'Choisissez un champ.', invalid_item: 'Choisissez un élément.',
  },
};

export function usePeriopT(): PeriopStrings {
  const { language } = useA11y();
  return language === 'fr' ? fr : en;
}
