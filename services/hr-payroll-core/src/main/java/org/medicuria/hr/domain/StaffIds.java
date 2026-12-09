package org.medicuria.hr.domain;

import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Staff ID: PREFIX-NNNNNN-C (spec docs/specs/SPEC-staff-id-and-pin.md, D2). The prefix is the hospital's staff_id_prefix setting;
 * the number comes from the per-hospital counter; C is a Damm check digit over the six digits. The sign-in service
 * (services/staff-signin, StaffId) checks the same rule when someone types the ID.
 */
public final class StaffIds {
  public static final Pattern PREFIX = Pattern.compile("[A-Z]{2,6}");
  /** The shape of a generated ID; a typed old staff number may never take this shape. */
  public static final Pattern GENERATED = Pattern.compile("[A-Z]{2,6}-[0-9]{6}-[0-9]");
  private static final int[][] DAMM = {
    {0, 3, 1, 7, 5, 9, 8, 6, 4, 2}, {7, 0, 9, 2, 1, 5, 4, 8, 6, 3}, {4, 2, 0, 6, 8, 7, 1, 3, 5, 9},
    {1, 7, 5, 0, 9, 8, 3, 4, 2, 6}, {6, 1, 2, 3, 0, 4, 5, 9, 7, 8}, {3, 6, 7, 4, 2, 0, 9, 5, 8, 1},
    {5, 8, 6, 9, 7, 2, 0, 1, 3, 4}, {8, 9, 4, 5, 3, 6, 2, 0, 1, 7}, {9, 4, 3, 8, 6, 1, 7, 2, 0, 5},
    {2, 5, 8, 1, 4, 3, 6, 7, 9, 0}};

  private StaffIds() {}

  public static String format(String prefix, long sequence) {
    if (prefix == null || !PREFIX.matcher(prefix).matches()) throw new IllegalArgumentException("staff ID prefix must be 2 to 6 capital letters");
    if (sequence < 1 || sequence > 999_999) throw new IllegalArgumentException("staff ID sequence out of range");
    String digits = String.format(Locale.ROOT, "%06d", sequence);
    int interim = 0;
    for (int i = 0; i < digits.length(); i++) interim = DAMM[interim][digits.charAt(i) - '0'];
    return prefix + "-" + digits + "-" + interim;
  }
}
