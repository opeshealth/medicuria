package org.medicuria.signin;

import java.util.Map;

/** Every word on the sign-in pages, in English and French (UI rules section 6: plain hospital language). */
final class Text {
  private Text() {}

  private static final Map<String, String> EN = Map.ofEntries(
      Map.entry("title", "Sign in"),
      Map.entry("intro", "Sign in with your staff ID and your password or PIN."),
      Map.entry("staff_id", "Staff ID"),
      Map.entry("staff_id.hint", "As on your badge, for example PPH-000127-5. Capitals and dashes are optional."),
      Map.entry("method", "Sign in with"),
      Map.entry("method.password", "Password"),
      Map.entry("method.pin", "PIN"),
      Map.entry("secret", "Password or PIN"),
      Map.entry("submit", "Sign in"),
      Map.entry("help", "Forgot your password or PIN, or locked out? Ask an access administrator to reset it."),
      Map.entry("switch", "Français"),
      Map.entry("refused", "We could not sign you in. Check your staff ID and your password or PIN, then try again. After several wrong tries, sign-in pauses for a while. If PIN sign-in is not available for you, use your password. If you are still stuck, ask an access administrator."),
      Map.entry("summary", "Please correct the following:"),
      Map.entry("first.title", "Set your PIN and password"),
      Map.entry("first.intro", "This is your first sign-in. Choose your own password and a secret PIN. You will need them from now on; nobody else will know them."),
      Map.entry("first.current", "One-time password you were given"),
      Map.entry("new_password", "New password"),
      Map.entry("new_password.hint", "At least 8 characters. A short sentence is easy to remember."),
      Map.entry("new_password2", "New password again"),
      Map.entry("new_pin", "Secret PIN"),
      Map.entry("new_pin.hint", "Exactly {n} digits. Not all the same, not in a row such as 123456, and not your staff ID digits."),
      Map.entry("new_pin2", "Secret PIN again"),
      Map.entry("save", "Save and continue"),
      Map.entry("change.title", "Change my PIN"),
      Map.entry("change.intro", "Enter your staff ID and your password, then choose a new secret PIN. Your old PIN stops working straight away."),
      Map.entry("change.refused", "We could not change your PIN. Check your staff ID and your password, then try again. After several wrong tries, the account pauses for a while. If you are still stuck, ask an access administrator."),
      Map.entry("change.not_expected", "Your account does not use a PIN yet, or it signs in with a password only. Sign in to Medicuria first, or ask an access administrator."),
      Map.entry("change.done.title", "Your PIN is changed"),
      Map.entry("change.done.body", "Use your new PIN from your next sign-in. You can close this page and go back to Medicuria."),
      Map.entry("pin.title", "Choose a new PIN"),
      Map.entry("pin.intro", "Your PIN was reset by an access administrator. Confirm your password, then choose a new secret PIN."),
      Map.entry("pin.current", "Your password"),
      Map.entry("pw.mismatch", "The two passwords do not match."),
      Map.entry("pin.mismatch", "The two PINs do not match."),
      Map.entry("WRONG_CURRENT_SECRET", "This password is not right. Type it again."),
      Map.entry("PASSWORD_TOO_SHORT", "Use at least 8 characters, different from the one-time password."),
      Map.entry("PIN_WRONG_LENGTH", "The PIN must have exactly {n} digits."),
      Map.entry("PIN_DIGITS_ONLY", "Use digits only."),
      Map.entry("PIN_TOO_EASY", "This PIN is too easy to guess. Avoid repeated or consecutive digits and your staff ID digits."),
      Map.entry("slow.title", "Too many tries"),
      Map.entry("slow.body", "There have been too many sign-in tries from this device. Wait one minute, then try again."),
      Map.entry("required", "required"));

  private static final Map<String, String> FR = Map.ofEntries(
      Map.entry("title", "Connexion"),
      Map.entry("intro", "Connectez-vous avec votre identifiant d’agent et votre mot de passe ou votre PIN."),
      Map.entry("staff_id", "Identifiant d’agent"),
      Map.entry("staff_id.hint", "Comme sur votre badge, par exemple PPH-000127-5. Majuscules et tirets facultatifs."),
      Map.entry("method", "Se connecter avec"),
      Map.entry("method.password", "Mot de passe"),
      Map.entry("method.pin", "PIN"),
      Map.entry("secret", "Mot de passe ou PIN"),
      Map.entry("submit", "Se connecter"),
      Map.entry("help", "Mot de passe ou PIN oublié, ou compte bloqué ? Demandez à un administrateur des accès de le réinitialiser."),
      Map.entry("switch", "English"),
      Map.entry("refused", "Connexion impossible. Vérifiez votre identifiant d’agent et votre mot de passe ou PIN, puis réessayez. Après plusieurs erreurs, la connexion est suspendue un moment. Si la connexion par PIN ne vous est pas ouverte, utilisez votre mot de passe. Si le problème persiste, demandez à un administrateur des accès."),
      Map.entry("summary", "Veuillez corriger les points suivants :"),
      Map.entry("first.title", "Choisissez votre PIN et votre mot de passe"),
      Map.entry("first.intro", "C’est votre première connexion. Choisissez votre propre mot de passe et un PIN secret. Ils vous serviront désormais ; personne d’autre ne les connaîtra."),
      Map.entry("first.current", "Mot de passe à usage unique reçu"),
      Map.entry("new_password", "Nouveau mot de passe"),
      Map.entry("new_password.hint", "Au moins 8 caractères. Une courte phrase se retient facilement."),
      Map.entry("new_password2", "Nouveau mot de passe, encore"),
      Map.entry("new_pin", "PIN secret"),
      Map.entry("new_pin.hint", "Exactement {n} chiffres. Pas tous identiques, pas à la suite comme 123456, et pas les chiffres de votre identifiant."),
      Map.entry("new_pin2", "PIN secret, encore"),
      Map.entry("save", "Enregistrer et continuer"),
      Map.entry("change.title", "Changer mon PIN"),
      Map.entry("change.intro", "Saisissez votre identifiant d’agent et votre mot de passe, puis choisissez un nouveau PIN secret. L’ancien PIN cesse aussitôt de fonctionner."),
      Map.entry("change.refused", "Impossible de changer le PIN. Vérifiez votre identifiant d’agent et votre mot de passe, puis réessayez. Après plusieurs erreurs, le compte est suspendu un moment. Si le problème persiste, demandez à un administrateur des accès."),
      Map.entry("change.not_expected", "Votre compte n’utilise pas encore de PIN, ou se connecte uniquement par mot de passe. Connectez-vous d’abord à Medicuria, ou demandez à un administrateur des accès."),
      Map.entry("change.done.title", "Votre PIN est changé"),
      Map.entry("change.done.body", "Utilisez votre nouveau PIN dès votre prochaine connexion. Vous pouvez fermer cette page et revenir à Medicuria."),
      Map.entry("pin.title", "Choisissez un nouveau PIN"),
      Map.entry("pin.intro", "Votre PIN a été réinitialisé par un administrateur des accès. Confirmez votre mot de passe, puis choisissez un nouveau PIN secret."),
      Map.entry("pin.current", "Votre mot de passe"),
      Map.entry("pw.mismatch", "Les deux mots de passe ne correspondent pas."),
      Map.entry("pin.mismatch", "Les deux PIN ne correspondent pas."),
      Map.entry("WRONG_CURRENT_SECRET", "Ce mot de passe n’est pas le bon. Saisissez-le à nouveau."),
      Map.entry("PASSWORD_TOO_SHORT", "Utilisez au moins 8 caractères, différents du mot de passe à usage unique."),
      Map.entry("PIN_WRONG_LENGTH", "Le PIN doit avoir exactement {n} chiffres."),
      Map.entry("PIN_DIGITS_ONLY", "Utilisez uniquement des chiffres."),
      Map.entry("PIN_TOO_EASY", "Ce PIN est trop facile à deviner. Évitez les chiffres répétés ou qui se suivent, et ceux de votre identifiant."),
      Map.entry("slow.title", "Trop de tentatives"),
      Map.entry("slow.body", "Il y a eu trop de tentatives de connexion depuis cet appareil. Attendez une minute, puis réessayez."),
      Map.entry("required", "obligatoire"));

  static String t(String lang, String key) {
    String v = ("fr".equals(lang) ? FR : EN).get(key);
    if (v == null) throw new IllegalArgumentException("missing text " + key);
    return v;
  }
}
