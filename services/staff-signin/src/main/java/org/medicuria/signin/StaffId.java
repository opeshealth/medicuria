package org.medicuria.signin;

import java.util.Locale;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Staff ID: PREFIX-NNNNNN-C (spec D2). The prefix is a hospital setting, never hard-coded here. The sequence comes from the
 * database. C is a Damm check digit over the six sequence digits, which catches every single wrong digit and every swap of
 * two neighbouring digits, so most typing mistakes are refused before any account lookup.
 */
public final class StaffId {
  private static final Pattern PREFIX = Pattern.compile("[A-Z]{2,6}");
  private static final Pattern LOOSE = Pattern.compile("([A-Z]{2,6})(\\d{6})(\\d)");
  private static final int[][] DAMM = {
    {0, 3, 1, 7, 5, 9, 8, 6, 4, 2}, {7, 0, 9, 2, 1, 5, 4, 8, 6, 3}, {4, 2, 0, 6, 8, 7, 1, 3, 5, 9},
    {1, 7, 5, 0, 9, 8, 3, 4, 2, 6}, {6, 1, 2, 3, 0, 4, 5, 9, 7, 8}, {3, 6, 7, 4, 2, 0, 9, 5, 8, 1},
    {5, 8, 6, 9, 7, 2, 0, 1, 3, 4}, {8, 9, 4, 5, 3, 6, 2, 0, 1, 7}, {9, 4, 3, 8, 6, 1, 7, 2, 0, 5},
    {2, 5, 8, 1, 4, 3, 6, 7, 9, 0}};

  private StaffId() {}

  public static boolean isValidPrefix(String prefix) {
    return prefix != null && PREFIX.matcher(prefix).matches();
  }

  /** Builds an ID from the prefix and the number. It throws when the number does not fit in six digits. */
  public static String format(String prefix, long sequence) {
    if (!isValidPrefix(prefix)) throw new IllegalArgumentException("staff ID prefix must be 2 to 6 capital letters");
    if (sequence < 1 || sequence > 999_999) throw new IllegalArgumentException("staff ID sequence out of range");
    String digits = String.format(Locale.ROOT, "%06d", sequence);
    return prefix + "-" + digits + "-" + damm(digits);
  }

  public static boolean isValid(String id) {
    return normalise(id).filter(n -> n.equals(id)).isPresent();
  }

  /** Accepts lower case, spaces around it and missing dashes. Never throws; anything doubtful is empty. */
  public static Optional<String> normalise(String typed) {
    if (typed == null || typed.length() > 40) return Optional.empty();
    String compact = typed.strip().replace("-", "").toUpperCase(Locale.ROOT);
    var m = LOOSE.matcher(compact);
    if (!m.matches()) return Optional.empty();
    if (damm(m.group(2)) != m.group(3).charAt(0) - '0') return Optional.empty();
    return Optional.of(m.group(1) + "-" + m.group(2) + "-" + m.group(3));
  }

  /** Damm check digit: each digit moves to another row of the table, and the last row is the check digit. */
  private static int damm(String digits) {
    int interim = 0;
    for (int i = 0; i < digits.length(); i++) interim = DAMM[interim][digits.charAt(i) - '0'];
    return interim;
  }
}
