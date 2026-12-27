import type { Phase } from '../../../packages/mobile-runtime/src/portal';

/* EN/FR wording of the ported patient screens (from apps/workforce-mobile/src/patient/i18n.ts, reworded where the Medicuria
 * portal works differently: OIDC sign-in, appointment check-in, the hospital's queue number). */
const en = {
 goodMorning: 'Good morning', goodAfternoon: 'Good afternoon', goodEvening: 'Good evening', welcome: 'Welcome',
 visitInProgress: 'Visit today', yourTicket: 'Your number', openTicket: 'Opens your number and visit progress',
 noTicket: 'No visit number today', noTicketHint: 'When the hospital gives you a number, it shows here. You can check in to a confirmed appointment from Visits.',
 called: 'You are being called', recalled: 'You are being called again', goTo: 'Go to', door: 'Door', stageTriage: 'Nurse check', stageConsult: 'Doctor',
 calledAt: 'Called at', notCalled: 'Not called yet. Stay nearby; this screen updates when you refresh it.',
 checkIn: 'Check in', bookVisit: 'Book a visit', results: 'Results', medicines: 'Medicines', payBill: 'Bills', feedback: 'Feedback',
 notifications: 'Notifications', healthId: 'Health ID', profile: 'Profile', settings: 'Display settings', family: 'Family', consents: 'Consents',
 records: 'Records', messages: 'Messages', register: 'Create an account', editProfile: 'Edit my details', roomChanged: 'Room changes',
 back: 'Back', refresh: 'Refresh', loading: 'Loading', retry: 'Try again',
 ticketTitle: 'Your visit', aheadNotShown: 'The number of people ahead of you is not available from the hospital yet.',
 appointmentsTitle: 'Your appointments', noAppointments: 'You have no appointments.', appointment: 'Appointment',
 starts: 'Starts', window: 'Asked for', status: 'Status', service: 'Service', checkinWindow: 'Check-in open', checkinNow: 'Check in now',
 checkinNotYet: 'Check-in opens at the time shown by the hospital.', checkedIn: 'You are checked in. Wait to be called.',
 cancel: 'Cancel this appointment', cancelReason: 'Reason (optional)', confirmCancel: 'Yes, cancel', keep: 'Keep it', cancelled: 'The appointment is cancelled.',
 declined: 'Declined', bookHint: 'To ask for a new appointment, use the Visits tab.', noBooking: 'This hospital does not take online requests for a visit at the moment. Please call or come to the reception.',
 billsTitle: 'Bills', billsEmpty: 'You have no invoices.', invoice: 'Invoice', amount: 'Amount', yourShare: 'Your share', noAmount: 'Amount not available',
 paid: 'Paid', unpaid: 'To pay', startPayment: 'Pay this invoice', receipt: 'Receipt', receiptDesk: 'Ask the hospital cashier for a printed copy.',
 paymentStarted: 'Payment started. The receipt is issued once the hospital confirms the payment; the invoice then shows as paid.',
 profileTitle: 'Profile', language: 'Language of messages', channels: 'How the hospital may contact you', noPrefs: 'You have not saved any preference yet.',
 save: 'Save', saved: 'Saved.', en: 'English', fr: 'Français', sms: 'Text message', email: 'Email', push: 'App notification',
 displayTitle: 'Display settings', textSize: 'Text size', normal: 'Normal', large: 'Large', larger: 'Larger', highContrast: 'High contrast', on: 'On', off: 'Off',
 displayNote: 'Kept on this phone only.',
 notAvailable: 'Not available yet',
 notAvailableBody: {
  healthId: 'Your Health ID is issued by the national health network. This app cannot show it yet; ask the hospital reception.',
  register: 'Accounts are opened by the hospital. Ask the reception desk to invite you, then sign in with Medicuria.',
  feedback: 'The hospital has not connected patient feedback to the portal yet. You can write to your care team in Messages.',
  notifications: 'Notifications are not connected yet. New messages from your care team appear in Messages.',
  editProfile: 'Your personal details are changed by the hospital. A correction request is available in the web patient portal.',
  roomChanged: 'Room changes are not sent to the app yet. Follow the screens and staff in the waiting area.',
  consents: 'Your consents are not shown in the app yet. Ask the hospital for a copy.',
  queue: 'The hospital queue is not connected to the portal yet, so your number cannot be shown here.',
  billing: 'Bills are not connected to the portal at this hospital yet. Ask the cashier.'
 },
 phase: { signin: 'Sign in again to continue.', identity: 'Your identity could not be confirmed. Contact the hospital.', not_authorized: 'The portal is not open at this hospital yet.',
  forbidden: 'You are not allowed to see this.', external: 'This hospital service is not connected yet.', unavailable: 'The portal could not be reached. Try again later.',
  offline: 'You are offline.', error: 'Something went wrong. Try again.' } as Record<Phase, string>,
 maybeSent: 'This may have been sent. Refresh before trying again.', failure: 'The request was not accepted. Contact the hospital if this happens again.',
 more: 'More', account: 'Account'
};
type Copy = typeof en;
const fr: Copy = {
 goodMorning: 'Bonjour', goodAfternoon: 'Bon après-midi', goodEvening: 'Bonsoir', welcome: 'Bienvenue',
 visitInProgress: 'Visite du jour', yourTicket: 'Votre numéro', openTicket: 'Ouvre votre numéro et l’avancement de la visite',
 noTicket: 'Pas de numéro de passage aujourd’hui', noTicketHint: 'Quand l’hôpital vous attribue un numéro, il s’affiche ici. Vous pouvez vous enregistrer pour un rendez-vous confirmé depuis Visites.',
 called: 'Vous êtes appelé', recalled: 'Vous êtes appelé de nouveau', goTo: 'Rendez-vous à', door: 'Porte', stageTriage: 'Accueil infirmier', stageConsult: 'Médecin',
 calledAt: 'Appelé à', notCalled: 'Pas encore appelé. Restez à proximité ; cet écran se met à jour quand vous l’actualisez.',
 checkIn: 'S’enregistrer', bookVisit: 'Prendre rendez-vous', results: 'Résultats', medicines: 'Médicaments', payBill: 'Factures', feedback: 'Avis',
 notifications: 'Notifications', healthId: 'Identifiant santé', profile: 'Profil', settings: 'Affichage', family: 'Famille', consents: 'Consentements',
 records: 'Documents', messages: 'Messages', register: 'Créer un compte', editProfile: 'Modifier mes informations', roomChanged: 'Changements de salle',
 back: 'Retour', refresh: 'Actualiser', loading: 'Chargement', retry: 'Réessayer',
 ticketTitle: 'Votre visite', aheadNotShown: 'Le nombre de personnes avant vous n’est pas encore fourni par l’hôpital.',
 appointmentsTitle: 'Vos rendez-vous', noAppointments: 'Vous n’avez aucun rendez-vous.', appointment: 'Rendez-vous',
 starts: 'Début', window: 'Demandé pour', status: 'État', service: 'Service', checkinWindow: 'Enregistrement ouvert', checkinNow: 'M’enregistrer maintenant',
 checkinNotYet: 'L’enregistrement ouvre à l’heure indiquée par l’hôpital.', checkedIn: 'Vous êtes enregistré. Attendez d’être appelé.',
 cancel: 'Annuler ce rendez-vous', cancelReason: 'Motif (facultatif)', confirmCancel: 'Oui, annuler', keep: 'Le garder', cancelled: 'Le rendez-vous est annulé.',
 declined: 'Refusé', bookHint: 'Pour demander un nouveau rendez-vous, utilisez l’onglet Visites.', noBooking: 'Cet hôpital ne prend pas de demandes de rendez-vous en ligne pour le moment. Appelez l’accueil ou venez sur place.',
 billsTitle: 'Factures', billsEmpty: 'Vous n’avez aucune facture.', invoice: 'Facture', amount: 'Montant', yourShare: 'Votre part', noAmount: 'Montant non disponible',
 paid: 'Payée', unpaid: 'À payer', startPayment: 'Payer cette facture', receipt: 'Reçu', receiptDesk: 'Demandez une copie imprimée à la caisse de l’hôpital.',
 paymentStarted: 'Paiement lancé. Le reçu est émis lorsque l’hôpital confirme le paiement ; la facture apparaît alors comme payée.',
 profileTitle: 'Profil', language: 'Langue des messages', channels: 'Comment l’hôpital peut vous joindre', noPrefs: 'Vous n’avez encore enregistré aucune préférence.',
 save: 'Enregistrer', saved: 'Enregistré.', en: 'English', fr: 'Français', sms: 'SMS', email: 'Courriel', push: 'Notification de l’application',
 displayTitle: 'Affichage', textSize: 'Taille du texte', normal: 'Normale', large: 'Grande', larger: 'Très grande', highContrast: 'Contraste élevé', on: 'Activé', off: 'Désactivé',
 displayNote: 'Conservé sur ce téléphone uniquement.',
 notAvailable: 'Pas encore disponible',
 notAvailableBody: {
  healthId: 'Votre identifiant santé est délivré par le réseau national de santé. Cette application ne peut pas encore l’afficher ; adressez-vous à l’accueil.',
  register: 'Les comptes sont ouverts par l’hôpital. Demandez une invitation à l’accueil, puis connectez-vous avec Medicuria.',
  feedback: 'L’hôpital n’a pas encore relié les avis des patients au portail. Vous pouvez écrire à votre équipe soignante dans Messages.',
  notifications: 'Les notifications ne sont pas encore reliées. Les nouveaux messages de votre équipe soignante apparaissent dans Messages.',
  editProfile: 'Vos informations personnelles sont modifiées par l’hôpital. Une demande de correction est possible sur le portail patient web.',
  roomChanged: 'Les changements de salle ne sont pas encore envoyés à l’application. Suivez les écrans et le personnel de la salle d’attente.',
  consents: 'Vos consentements ne sont pas encore affichés dans l’application. Demandez-en une copie à l’hôpital.',
  queue: 'La file d’attente de l’hôpital n’est pas encore reliée au portail : votre numéro ne peut pas s’afficher ici.',
  billing: 'Les factures ne sont pas encore reliées au portail dans cet hôpital. Adressez-vous à la caisse.'
 },
 phase: { signin: 'Reconnectez-vous pour continuer.', identity: 'Votre identité n’a pas pu être confirmée. Contactez l’hôpital.', not_authorized: 'Le portail n’est pas encore ouvert dans cet hôpital.',
  forbidden: 'Vous n’êtes pas autorisé à voir ceci.', external: 'Ce service de l’hôpital n’est pas encore connecté.', unavailable: 'Le portail est injoignable. Réessayez plus tard.',
  offline: 'Vous êtes hors connexion.', error: 'Un problème est survenu. Réessayez.' } as Record<Phase, string>,
 maybeSent: 'Cet envoi a peut-être abouti. Actualisez avant de réessayer.', failure: 'La demande n’a pas été acceptée. Contactez l’hôpital si cela se reproduit.',
 more: 'Plus', account: 'Compte'
};
export const COPY = { en, fr };
export type { Copy };
export type NotAvailableTopic = keyof Copy['notAvailableBody'];
