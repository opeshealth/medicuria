/** Words of the director's figures in English and French. */
import { useA11y } from '../a11y/A11yProvider';

const T = {
  en: {
    title: 'Hospital today', loading: 'Loading today’s figures…', retry: 'Try again', noRead: 'Your job does not include hospital statistics.',
    inpatient: 'Beds and admissions', triage: 'Emergency', surgery: 'Theatre', finance: 'Cash today', noData: 'No figure for today.',
    asOf: 'As of', notApplicable: 'Not offered', missing: 'Record missing', undefinedShare: 'No denominator', readOnly: 'Read only. Figures are totals for the facility; no patient is named.',
    claimsTitle: 'Insurance claims', claimsNone: 'No claims.', open: 'Open', hide: 'Hide', status: 'Status', total: 'Total', approved: 'Approved',
    service: 'Service date', submitted: 'Submitted', payerReplies: 'Payer replies', appeals: 'Appeals', settlement: 'Settlement', history: 'History',
    outcome: 'Outcome', remittance: 'Remittance', denied: 'Lines denied', recorded: 'Recorded', confirmed: 'Confirmed', none: 'None yet.', paymentRef: 'Payment ref.', ground: 'Ground', decision: 'Decision',
    claimsNoRead: 'Your job does not include insurance claims.', filterAll: 'All',
  },
  fr: {
    title: 'L’hôpital aujourd’hui', loading: 'Chargement des chiffres du jour…', retry: 'Réessayer', noRead: 'Votre poste n’inclut pas les statistiques de l’hôpital.',
    inpatient: 'Lits et admissions', triage: 'Urgences', surgery: 'Bloc opératoire', finance: 'Encaissements du jour', noData: 'Aucun chiffre pour aujourd’hui.',
    asOf: 'À', notApplicable: 'Non proposé', missing: 'Enregistrement manquant', undefinedShare: 'Pas de dénominateur', readOnly: 'Lecture seule. Totaux de l’établissement ; aucun patient n’est nommé.',
    claimsTitle: 'Demandes de remboursement', claimsNone: 'Aucune demande.', open: 'Ouvrir', hide: 'Masquer', status: 'Statut', total: 'Total', approved: 'Accordé',
    service: 'Date des soins', submitted: 'Envoyée', payerReplies: 'Réponses de l’assureur', appeals: 'Recours', settlement: 'Règlement', history: 'Historique',
    outcome: 'Résultat', remittance: 'Avis de paiement', denied: 'Lignes refusées', recorded: 'Enregistrée', confirmed: 'Confirmée', none: 'Rien pour l’instant.', paymentRef: 'Réf. paiement', ground: 'Motif', decision: 'Décision',
    claimsNoRead: 'Votre poste n’inclut pas les demandes de remboursement.', filterAll: 'Toutes',
  },
} as const;

export function useDirectorText() {
  const { language } = useA11y();
  return { ...T[language], lang: language };
}
