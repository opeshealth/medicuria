/** Words and rules of the staff sign-in form: the same as the web form (apps/web/app/login) and the hospital's own first sign-in page. */
export type Method = 'PIN' | 'PASSWORD';

/** A PIN is 6 to 8 digits and a password has at least 8 characters, so what was typed says which it is, whatever choice is lit. */
export const methodOf = (typed: string, chosen: Method): Method => (/^\d{6,7}$/.test(typed) ? 'PIN' : /\D/.test(typed) ? 'PASSWORD' : chosen);

const en = {
  intro: 'Use your staff ID and your PIN. First time, or no PIN yet: choose Password and type the one-time password you were given.',
  staffId: 'Staff ID or email', pin: 'PIN', password: 'Password', signInWith: 'Sign in with',
  show: 'Show what I typed', hide: 'Hide what I typed', signIn: 'Sign in', working: 'Signing in…', opening: 'Opening…',
  needBoth: 'Type your staff ID or email, and your PIN or password.',
  webPage: 'Forgot your PIN? Use the web page instead',
  firstTitle: 'Set your PIN and password', firstIntro: 'This is your first sign-in. Choose your own password and a secret PIN. You will need them from now on; nobody else will know them.',
  pinTitle: 'Choose a new PIN', pinIntro: 'Your PIN was reset by the IT administrator. Choose a new secret PIN.',
  newPassword: 'New password', newPasswordHint: 'At least 8 characters. A short sentence is easy to remember.', newPassword2: 'New password again',
  newPin: 'Secret PIN', newPin2: 'Secret PIN again',
  newPinHint: (n: number) => `Exactly ${n} digits. Not all the same, not in a row such as 123456, and not your staff ID digits.`,
  fill: 'Fill this in.', passwordMismatch: 'The two passwords do not match.', pinMismatch: 'The two PINs do not match.', pinLength: (n: number) => `The PIN must have exactly ${n} digits.`,
  save: 'Save and sign in', saving: 'Saving…', startAgain: 'Start again',
};
export type SignInText = typeof en;
const fr: SignInText = {
  intro: 'Utilisez votre matricule et votre code PIN. Première fois, ou pas encore de PIN : choisissez Mot de passe et saisissez le mot de passe à usage unique reçu.',
  staffId: 'Matricule ou e-mail', pin: 'Code PIN', password: 'Mot de passe', signInWith: 'Se connecter avec',
  show: 'Afficher ma saisie', hide: 'Masquer ma saisie', signIn: 'Se connecter', working: 'Connexion en cours…', opening: 'Ouverture…',
  needBoth: 'Saisissez votre matricule ou e-mail, et votre code PIN ou mot de passe.',
  webPage: 'Code PIN oublié ? Utiliser la page web',
  firstTitle: 'Choisissez votre PIN et votre mot de passe', firstIntro: 'C’est votre première connexion. Choisissez votre propre mot de passe et un PIN secret. Ils vous serviront désormais ; personne d’autre ne les connaîtra.',
  pinTitle: 'Choisissez un nouveau PIN', pinIntro: 'Votre PIN a été réinitialisé par l’administrateur informatique. Choisissez un nouveau PIN secret.',
  newPassword: 'Nouveau mot de passe', newPasswordHint: 'Au moins 8 caractères. Une courte phrase se retient facilement.', newPassword2: 'Nouveau mot de passe, une seconde fois',
  newPin: 'PIN secret', newPin2: 'PIN secret, une seconde fois',
  newPinHint: (n) => `Exactement ${n} chiffres. Pas tous identiques, pas à la suite comme 123456, et pas les chiffres de votre matricule.`,
  fill: 'À renseigner.', passwordMismatch: 'Les deux mots de passe ne correspondent pas.', pinMismatch: 'Les deux PIN ne correspondent pas.', pinLength: (n) => `Le PIN doit avoir exactement ${n} chiffres.`,
  save: 'Enregistrer et se connecter', saving: 'Enregistrement…', startAgain: 'Recommencer',
};
export const SIGN_IN_TEXT = { en, fr };

export type SetUpValues = { new_password: string; new_password2: string; new_pin: string; new_pin2: string };
export const NO_VALUES: SetUpValues = { new_password: '', new_password2: '', new_pin: '', new_pin2: '' };

/** What the phone can tell before sending; the hospital's service checks everything again, and also refuses a weak password or PIN. */
export function checkSetUp(step: 'first' | 'pin', v: SetUpValues, pinLength: number, w: SignInText): Record<string, string> {
  const e: Record<string, string> = {};
  if (step === 'first') {
    if (!v.new_password) e.new_password = w.fill;
    else if (v.new_password !== v.new_password2) e.new_password2 = w.passwordMismatch;
  }
  if (!new RegExp(`^\\d{${pinLength}}$`).test(v.new_pin)) e.new_pin = v.new_pin ? w.pinLength(pinLength) : w.fill;
  else if (v.new_pin !== v.new_pin2) e.new_pin2 = w.pinMismatch;
  return e;
}
