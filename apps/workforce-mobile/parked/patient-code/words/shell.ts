/** Words of the menu, the lock and sign-out in English and French. */
import { useA11y } from '../../../src/a11y/A11yProvider';

const en = {
  menu: 'Menu', closeMenu: 'Close menu', menuTitle: 'My screens', signOut: 'Sign out', signedOut: 'Signed out',
  menuRole: 'Your consoles', menuGeneral: 'General',
  lockNow: 'Lock screen',
  locked: 'Locked to protect patient data', unlockBio: 'Unlock with fingerprint or face',
  pin: 'PIN (4 to 6 digits)', setPin: 'Choose a PIN (4 to 6 digits)', unlockPin: 'Unlock with PIN', savePin: 'Save PIN and unlock',
  wrongPin: 'That PIN is not correct.', unlocked: 'Unlocked', screenLocked: 'Screen locked',
  bioPrompt: 'Unlock Medicuria',
  kioskTitle: 'Welcome. How can we help?', scanTicket: 'I have a ticket', scanTicketHint: 'Scan or type your ticket number',
  newVisit: 'New visit', newVisitHint: 'Tell us what brings you in', appointment: 'I have an appointment', appointmentHint: 'Check in for your booking',
  emergency: 'Emergency? Go straight to the emergency desk or tell any staff member now.',
  language: 'Français', languageLabel: 'Passer en français', exitKiosk: 'Exit kiosk',
  tabs: 'Main sections', current: 'current',
};
const fr: typeof en = {
  menu: 'Menu', closeMenu: 'Fermer le menu', menuTitle: 'Mes écrans', signOut: 'Se déconnecter', signedOut: 'Déconnecté',
  menuRole: 'Vos consoles', menuGeneral: 'Général',
  lockNow: 'Verrouiller l’écran',
  locked: 'Verrouillé pour protéger les données des patients', unlockBio: 'Déverrouiller par empreinte ou visage',
  pin: 'Code (4 à 6 chiffres)', setPin: 'Choisissez un code (4 à 6 chiffres)', unlockPin: 'Déverrouiller avec le code', savePin: 'Enregistrer et déverrouiller',
  wrongPin: 'Ce code est incorrect.', unlocked: 'Déverrouillé', screenLocked: 'Écran verrouillé',
  bioPrompt: 'Déverrouiller Medicuria',
  kioskTitle: 'Bienvenue. Comment pouvons-nous aider ?', scanTicket: 'J’ai un ticket', scanTicketHint: 'Scannez ou saisissez votre numéro de ticket',
  newVisit: 'Nouvelle visite', newVisitHint: 'Dites-nous ce qui vous amène', appointment: 'J’ai un rendez-vous', appointmentHint: 'Enregistrez votre arrivée',
  emergency: 'Urgence ? Allez directement au bureau des urgences ou prévenez tout membre du personnel.',
  language: 'English', languageLabel: 'Switch to English', exitKiosk: 'Quitter le kiosque',
  tabs: 'Sections principales', current: 'actuel',
};

export const g1 = { en, fr };

export function useT() {
  const { language } = useA11y();
  return g1[language] ?? en;
}
