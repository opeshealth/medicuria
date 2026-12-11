import { useA11y } from '../a11y/A11yProvider';

const TEXT = {
  en: {
    title: 'Clinical notes', loading: 'Loading notes…', none: 'No notes for this visit yet.', retry: 'Retry', untitled: 'Untitled note',
    newNote: 'Write a note', noteTitle: 'Title', body: 'Note', save: 'Save draft', cancel: 'Cancel', open: 'Open', close: 'Close',
    reviewer: 'Reviewer staff ID', reviewerHint: 'A different clinician reviews the note before you sign it.',
    requestReview: 'Send for review', ready: 'Ready to sign', revise: 'Send back', comment: 'Comment for the author',
    sign: 'Sign note', signAmend: 'Sign amendment', amend: 'Amend', amendReason: 'Reason for amendment', amendText: 'Amended text',
    amendLine: 'Reason for amendment', error: 'Entered in error', errorReason: 'Reason', confirm: 'Confirm',
    confirmSign: 'Signing makes the note permanent. Sign now?', confirmError: 'Mark this signed note as entered in error?',
    saved: 'Saved.', confidential: 'Confidential', amendmentOf: 'Amendment', sections: 'Sections',
    status: { DRAFT: 'Draft', REVIEW: 'In review', READY: 'Ready to sign', SIGNED: 'Signed', AMENDED: 'Amended', ENTERED_IN_ERROR: 'Entered in error' } as Record<string, string>,
    noVisit: 'This patient has no open visit yet, so there are no notes.',
  },
  fr: {
    title: 'Notes cliniques', loading: 'Chargement des notes…', none: 'Aucune note pour cette visite.', retry: 'Réessayer', untitled: 'Note sans titre',
    newNote: 'Rédiger une note', noteTitle: 'Titre', body: 'Note', save: 'Enregistrer le brouillon', cancel: 'Annuler', open: 'Ouvrir', close: 'Fermer',
    reviewer: 'Identifiant du relecteur', reviewerHint: 'Un autre clinicien relit la note avant votre signature.',
    requestReview: 'Envoyer en relecture', ready: 'Prête à signer', revise: 'Renvoyer', comment: 'Commentaire pour l’auteur',
    sign: 'Signer la note', signAmend: 'Signer l’amendement', amend: 'Amender', amendReason: 'Motif de l’amendement', amendText: 'Texte amendé',
    amendLine: 'Motif de l’amendement', error: 'Saisie erronée', errorReason: 'Motif', confirm: 'Confirmer',
    confirmSign: 'La signature rend la note définitive. Signer maintenant ?', confirmError: 'Marquer cette note signée comme saisie erronée ?',
    saved: 'Enregistré.', confidential: 'Confidentielle', amendmentOf: 'Amendement', sections: 'Sections',
    status: { DRAFT: 'Brouillon', REVIEW: 'En relecture', READY: 'Prête à signer', SIGNED: 'Signée', AMENDED: 'Amendée', ENTERED_IN_ERROR: 'Saisie erronée' } as Record<string, string>,
    noVisit: 'Ce patient n’a pas encore de visite ouverte, donc aucune note.',
  },
} as const;

export function useNotesText() {
  const { language } = useA11y();
  return TEXT[language];
}
