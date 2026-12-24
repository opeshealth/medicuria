/** Words of the menu, the lock and sign-out in English and French. */
import { useA11y } from '../a11y/A11yProvider';

const en = {
  menu: 'Menu', closeMenu: 'Close menu', menuTitle: 'My screens', signOut: 'Sign out', signedOut: 'Signed out',
  locked: 'Locked to protect patient data',
  pin: 'PIN (4 to 6 digits)', setPin: 'Choose a PIN (4 to 6 digits)', savePin: 'Save PIN and unlock',
  unlocked: 'Unlocked', screenLocked: 'Screen locked',
  bioPrompt: 'Unlock Medicuria',
  appointment: 'I have an appointment',
  emergency: 'Emergency? Go straight to the emergency desk or tell any staff member now.',
  language: 'Français', exitKiosk: 'Exit kiosk',
  tabs: 'Main sections', current: 'current',
};
const fr: typeof en = {
  menu: 'Menu', closeMenu: 'Fermer le menu', menuTitle: 'Mes écrans', signOut: 'Se déconnecter', signedOut: 'Déconnecté',
  locked: 'Verrouillé pour protéger les données des patients',
  pin: 'Code (4 à 6 chiffres)', setPin: 'Choisissez un code (4 à 6 chiffres)', savePin: 'Enregistrer et déverrouiller',
  unlocked: 'Déverrouillé', screenLocked: 'Écran verrouillé',
  bioPrompt: 'Déverrouiller Medicuria',
  appointment: 'J’ai un rendez-vous',
  emergency: 'Urgence ? Allez directement au bureau des urgences ou prévenez tout membre du personnel.',
  language: 'English', exitKiosk: 'Quitter le kiosque',
  tabs: 'Sections principales', current: 'actuel',
};

export const shellWords = { en, fr };

export function useT() {
  const { language } = useA11y();
  return shellWords[language] ?? en;
}
