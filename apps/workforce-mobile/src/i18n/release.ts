const en = {
  crashTitle: 'Something went wrong',
  crashBody: 'The app hit an unexpected problem. Your data is safe. Please try again.',
  tryAgain: 'Try again',
  configTitle: 'App configuration error',
  configBody: 'This build is set to use an insecure or missing server address. Please install an updated version of the app or contact IT support.',
  offline: 'No connection. Some information may be out of date.',
  networkError: 'Cannot reach the server. Check your connection and try again.',
  timeout: 'The server took too long to respond. Please try again.',
};
const fr: typeof en = {
  crashTitle: 'Un problème est survenu',
  crashBody: "L'application a rencontré un problème inattendu. Vos données sont en sécurité. Veuillez réessayer.",
  tryAgain: 'Réessayer',
  configTitle: "Erreur de configuration de l'application",
  configBody: "Cette version utilise une adresse de serveur non sécurisée ou absente. Installez une version à jour de l'application ou contactez le support informatique.",
  offline: 'Pas de connexion. Certaines informations peuvent être périmées.',
  networkError: 'Serveur injoignable. Vérifiez votre connexion et réessayez.',
  timeout: 'Le serveur a mis trop de temps à répondre. Veuillez réessayer.',
};
export const release = { en, fr };
export type ReleaseStrings = typeof en;

/** Hook-free so it works in error boundaries and the API client, even if providers crashed. */
export function deviceLanguage(): 'en' | 'fr' {
  try {
    const loc = Intl.DateTimeFormat().resolvedOptions().locale || 'en';
    return loc.toLowerCase().startsWith('fr') ? 'fr' : 'en';
  } catch {
    return 'en';
  }
}

export function releaseStrings(lang?: 'en' | 'fr'): ReleaseStrings {
  return release[lang ?? deviceLanguage()] ?? en;
}
