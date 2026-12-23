package org.medicuria.signin;

import java.util.Locale;
import java.util.Set;

/**
 * Passwords that are tried first everywhere, in English, French and on the keyboard. Asked only when somebody chooses a new password; a password
 * already in use keeps working. Capitals, spaces and signs make no difference, and up to four digits at the end neither, so Password2026! is
 * "password" too. A sentence that only contains such a word is fine.
 */
final class CommonPasswords {
  private CommonPasswords() {}

  private static final Set<String> WORDS = Set.of(
      "password", "passwort", "passw0rd", "p4ssword", "motdepasse", "monmotdepasse", "mypassword", "secret", "letmein", "welcome", "bienvenue", "bonjour",
      "iloveyou", "jetaime", "jesus", "jesuschrist", "dieu", "god", "amen", "football", "soleil", "princess", "princesse", "sunshine", "superman",
      "qwerty", "qwertyuiop", "azerty", "azertyuiop", "qwertz", "asdfghjkl", "qsdfghjklm", "zxcvbnm", "abc", "abcd", "abcdef", "abcdefgh",
      "admin", "administrator", "administrateur", "user", "utilisateur", "login", "test", "changeme", "default", "guest", "root",
      "medicuria", "hospital", "hopital", "doctor", "docteur", "medecin", "nurse", "infirmier", "infirmiere", "pharmacy", "pharmacie", "clinic", "clinique",
      "cameroon", "cameroun", "douala", "yaounde", "africa", "afrique", "computer", "ordinateur", "laptop", "qazwsx", "qazwsxedc", "a", "aa", "q", "x");

  /** True when this new password is one of the common ones, the person's own staff ID, one character repeated, or digits in a row. */
  static boolean refuses(char[] password, String staffId) {
    String plain = letters(new String(password));
    if (staffId != null && !letters(staffId).isEmpty() && plain.equals(letters(staffId))) return true;
    if (plain.length() >= CredentialStore.MIN_PASSWORD && plain.chars().distinct().count() == 1) return true;
    if (plain.matches("[0-9]+")) return "012345678901234567890123456789".contains(plain) || "987654321098765432109876543210".contains(plain);
    return WORDS.contains(plain) || WORDS.contains(plain.replaceFirst("[0-9]{1,4}$", "")) || plain.matches("(1q2w3e4r(5t)?(6y)?|1qaz2wsx(3edc)?|abc12345|a1b2c3d4)");
  }

  /** Small letters and digits only, accents removed. */
  private static String letters(String s) {
    return java.text.Normalizer.normalize(s, java.text.Normalizer.Form.NFD).toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
  }
}
