/** Words of the access card scan in English and French. */
import { useA11y } from '../a11y/A11yProvider';

const en = {
  title: 'Scan access card', action: 'Scan access card',
  help: 'Scan the QR code on the patient’s access card, or type the code (AC-XXXX-XXXX).',
  code: 'Card code', holderName: 'Holder name (optional, first visit only)',
  scan: 'Scan with camera', stopScan: 'Stop scanning', redeem: 'Add to queue',
  cameraDenied: 'Camera access was refused. Type the code instead.',
  badCode: 'This card code is not valid. Check the characters and try again.',
  issued: 'Ticket issued', alreadyOpen: 'Already in the queue',
  ticket: 'Ticket', patient: 'Patient', position: 'Position in queue', needsDetails: 'New record: complete the patient’s details later.',
  takeVitals: 'Take vitals', another: 'Scan another card', error: 'Something went wrong. Try again.', notYet: 'Access cards cannot be scanned in Medicuria yet. Register the patient at reception.',
};

type Dict = typeof en;

const fr: Dict = {
  title: 'Scanner une carte d’accès', action: 'Scanner une carte d’accès',
  help: 'Scannez le QR code de la carte d’accès du patient ou saisissez le code (AC-XXXX-XXXX).',
  code: 'Code de la carte', holderName: 'Nom du titulaire (facultatif, première visite)',
  scan: 'Scanner avec la caméra', stopScan: 'Arrêter le scan', redeem: 'Ajouter à la file',
  cameraDenied: 'Accès à la caméra refusé. Saisissez le code.',
  badCode: 'Ce code de carte n’est pas valide. Vérifiez les caractères et réessayez.',
  issued: 'Ticket émis', alreadyOpen: 'Déjà dans la file',
  ticket: 'Ticket', patient: 'Patient', position: 'Position dans la file', needsDetails: 'Nouveau dossier : complétez les informations du patient plus tard.',
  takeVitals: 'Prendre les constantes', another: 'Scanner une autre carte', error: 'Une erreur est survenue. Réessayez.', notYet: 'Les cartes d’accès ne peuvent pas encore être scannées dans Medicuria. Enregistrez le patient à l’accueil.',
};

export function useT(): Dict {
  return useA11y().language === 'fr' ? fr : en;
}
