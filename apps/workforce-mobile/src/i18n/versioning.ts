/** Words about the app's version, in English and French. */
const en = {
  updateReady: 'Update ready',
  updateReadyBody: 'A new version of the app has been downloaded. Restart to use it. Any unsaved form will be lost.',
  restartNow: 'Restart now',
  later: 'Later',
  updateRequired: 'Update required',
  updateRequiredBody: 'This version of Medicuria is no longer supported. Please install the latest version to continue.',
  download: 'Update',
  currentVersion: 'Your version',
  newVersion: 'A new version is available',
  newVersionBody: 'Install the latest app from the download page for new features and fixes.',
  getApp: 'Update',
  dismiss: 'Dismiss',
};
const fr: typeof en = {
  updateReady: 'Mise à jour prête',
  updateReadyBody: "Une nouvelle version de l'application a été téléchargée. Redémarrez pour l'utiliser. Tout formulaire non enregistré sera perdu.",
  restartNow: 'Redémarrer',
  later: 'Plus tard',
  updateRequired: 'Mise à jour requise',
  updateRequiredBody: "Cette version d'Medicuria n'est plus prise en charge. Installez la dernière version pour continuer.",
  download: 'Mettre à jour',
  currentVersion: 'Votre version',
  newVersion: 'Une nouvelle version est disponible',
  newVersionBody: 'Installez la dernière application depuis la page de téléchargement pour profiter des nouveautés et corrections.',
  getApp: 'Mettre à jour',
  dismiss: 'Fermer',
};
export const versioning = { en, fr };
export type VersioningStrings = typeof en;
export function versioningStrings(lang: 'en' | 'fr'): VersioningStrings { return versioning[lang] ?? en; }
