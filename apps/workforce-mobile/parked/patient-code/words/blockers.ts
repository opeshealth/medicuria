import { useA11y } from '../../../src/a11y/A11yProvider';

/** Strings for the go-live blocker fixes (patient home entries, back bar, pay poll cap, kiosk PIN, app-lock PIN). */
const en = {
  kioskSetup: 'Kiosk setup (staff)', deviceToken: 'Device token (Admin > Kiosks)', deviceTokenLabel: 'Device token', save: 'Save', pinDigits: '4 to 6 digits',
  yearOfBirth: 'Year of birth', fullName: 'Full name', female: 'Female', male: 'Male', ageYears: 'Age (years)',
  back: 'Back', backHint: 'Go to the previous screen',
  startVisit: 'Start a visit', startVisitHint: 'Check in and get a ticket',
  payNow: 'Pay my bill', payNowHint: 'Your bill is not paid yet',
  bookVisit: 'Book an appointment', notifications: 'Notifications', feedback: 'Give feedback',
  stillWaiting: 'We stopped checking automatically. If you approved on your phone, check again.',
  checkAgain: 'Check again',
  staffPin: 'Staff PIN', staffPinHint: 'Ask a staff member to enter the kiosk PIN', exitConfirm: 'Exit kiosk',
  cancel: 'Cancel', kioskPinWrong: 'That PIN is not correct.', kioskPinNotSet: 'No kiosk PIN is set on this device. Set one first from staff sign-in.',
  ticketNumber: 'Ticket number', find: 'Find', notFound: 'We could not find that. Please ask at reception.',
  yourTicket: 'Your ticket', getTicket: 'Get a ticket', ticketCreated: 'Your ticket is ready', newVisitDone: 'Start again',
  phoneOrCard: 'Phone number or access card code', kioskUnavailable: 'The kiosk is not available. Please go to reception.',
  pinAgain: 'Enter the same PIN again', pinMismatch: 'The two PINs do not match.',
  attemptsLeft: (n: number) => `${n} ${n === 1 ? 'attempt' : 'attempts'} left`,
  tooMany: 'Too many wrong PINs. You have been signed out.',
};
type Dict = Omit<typeof en, 'attemptsLeft'> & { attemptsLeft: (n: number) => string };
const fr: Dict = {
  kioskSetup: 'Configuration du kiosque (personnel)', deviceToken: "Jeton de l'appareil (Admin > Kiosques)", deviceTokenLabel: "Jeton de l'appareil", save: 'Enregistrer', pinDigits: '4 à 6 chiffres',
  yearOfBirth: 'Année de naissance', fullName: 'Nom complet', female: 'Femme', male: 'Homme', ageYears: 'Âge (années)',
  back: 'Retour', backHint: "Revenir à l'écran précédent",
  startVisit: 'Commencer une visite', startVisitHint: 'Enregistrez-vous et obtenez un ticket',
  payNow: 'Payer ma facture', payNowHint: "Votre facture n'est pas encore payée",
  bookVisit: 'Prendre rendez-vous', notifications: 'Notifications', feedback: 'Donner mon avis',
  stillWaiting: 'Nous avons arrêté la vérification automatique. Si vous avez validé sur votre téléphone, vérifiez à nouveau.',
  checkAgain: 'Vérifier à nouveau',
  staffPin: 'Code du personnel', staffPinHint: 'Demandez à un membre du personnel de saisir le code du kiosque', exitConfirm: 'Quitter le kiosque',
  cancel: 'Annuler', kioskPinWrong: 'Ce code est incorrect.', kioskPinNotSet: "Aucun code kiosque n'est défini sur cet appareil. Définissez-en un depuis la connexion du personnel.",
  ticketNumber: 'Numéro de ticket', find: 'Rechercher', notFound: "Nous n'avons rien trouvé. Veuillez demander à l'accueil.",
  yourTicket: 'Votre ticket', getTicket: 'Obtenir un ticket', ticketCreated: 'Votre ticket est prêt', newVisitDone: 'Recommencer',
  phoneOrCard: "Numéro de téléphone ou code de carte d'accès", kioskUnavailable: "Le kiosque n'est pas disponible. Veuillez aller à l'accueil.",
  pinAgain: 'Saisissez à nouveau le même code', pinMismatch: 'Les deux codes ne correspondent pas.',
  attemptsLeft: (n) => `${n} ${n === 1 ? 'essai restant' : 'essais restants'}`,
  tooMany: 'Trop de codes erronés. Vous avez été déconnecté.',
};

export const blockers = { en, fr };
export function useBT(): Dict {
  const { language } = useA11y();
  return blockers[language] ?? en;
}
