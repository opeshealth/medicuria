/** Words of the update and error messages. They work even when the rest of the app has failed. */
const en = {
  crashTitle: 'Something went wrong',
  crashBody: 'The app hit an unexpected problem. Your data is safe. Please try again.',
  tryAgain: 'Try again',
  configTitle: 'This app is not ready yet',
  configBody: 'The hospital’s address is missing from this copy of the app. Install the newest version, or ask the IT desk and give them the code below.',
  offline: 'No connection. Some information may be out of date.',
  networkError: 'Cannot reach the server. Check your connection and try again.',
  timeout: 'The server took too long to respond. Please try again.',
};
const fr: typeof en = {
  crashTitle: 'Un problème est survenu',
  crashBody: "L'application a rencontré un problème inattendu. Vos données sont en sécurité. Veuillez réessayer.",
  tryAgain: 'Réessayer',
  configTitle: 'Cette application n’est pas encore prête',
  configBody: 'L’adresse de l’hôpital manque dans cette copie de l’application. Installez la dernière version, ou contactez le service informatique en donnant le code ci-dessous.',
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
