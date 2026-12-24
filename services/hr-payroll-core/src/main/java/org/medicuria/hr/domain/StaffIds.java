package org.medicuria.hr.domain;

import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Staff ID: PREFIX-NNNNNN-C (spec docs/specs/SPEC-staff-id-and-pin.md, D2). The prefix is the letters of the person's department
 * (setting staff_id_department_letters), or the hospital's staff_id_prefix when the department has none;
 * the number comes from the per-hospital counter; C is a Damm check digit over the six digits. The sign-in service
 * (services/staff-signin, StaffId) checks the same rule when someone types the ID.
 */
public final class StaffIds {
  public static final Pattern PREFIX = Pattern.compile("[A-Z]{2,6}");
  /** The shape of a generated ID; a typed old staff number may never take this shape. */
  public static final Pattern GENERATED = Pattern.compile("[A-Z]{2,6}-[0-9]{6}-[0-9]");
  /** The setting's value when every person gets the hospital's letters. */
  public static final String HOSPITAL = "HOSPITAL";
  /** The departments whose usual letters are not the first three of their name (the letters of the installed job accounts). */
  public static final String DEPARTMENT_LETTERS = "EMERGENCY=EMG,RECEPTION=RCP,BLOOD_BANK=BLB,HUMAN_RESOURCES=HR,INFORMATION_TECHNOLOGY=ICT,TRANSPORT=TRP,DOCTORS=MED";
  private static final String PAIR = "[A-Z0-9_-]{1,32}=[A-Z]{2,6}";
  public static final String DEPARTMENT_LETTERS_PATTERN = "(?:" + HOSPITAL + "|" + PAIR + "(?:, ?" + PAIR + ")*)";
  /** Staff numbers count up from here: the installed job accounts of sign-in hold the numbers below, with the same department letters. */
  public static final int FIRST_NUMBER = 1_001;
  private static final int[][] DAMM = {
    {0, 3, 1, 7, 5, 9, 8, 6, 4, 2}, {7, 0, 9, 2, 1, 5, 4, 8, 6, 3}, {4, 2, 0, 6, 8, 7, 1, 3, 5, 9},
    {1, 7, 5, 0, 9, 8, 3, 4, 2, 6}, {6, 1, 2, 3, 0, 4, 5, 9, 7, 8}, {3, 6, 7, 4, 2, 0, 9, 5, 8, 1},
    {5, 8, 6, 9, 7, 2, 0, 1, 3, 4}, {8, 9, 4, 5, 3, 6, 2, 0, 1, 7}, {9, 4, 3, 8, 6, 1, 7, 2, 0, 5},
    {2, 5, 8, 1, 4, 3, 6, 7, 9, 0}};

  private StaffIds() {}

  /** The letters a new staff ID starts with, for a person of this department. A change of department later never changes the ID. */
  public static String lettersFor(String departmentCode, String setting, String hospitalLetters) {
    if (departmentCode == null || HOSPITAL.equals(setting)) return hospitalLetters;
    for (String pair : setting.split(", ?")) {
      int at = pair.indexOf('=');
      if (at > 0 && pair.substring(0, at).equals(departmentCode)) return pair.substring(at + 1);
    }
    String letters = departmentCode.replaceAll("[^A-Z]", "");
    return letters.length() < 2 ? hospitalLetters : letters.substring(0, Math.min(3, letters.length()));
  }

  /** Must give the same ID as StaffId.format in the sign-in service, check digit included. */
  public static String format(String prefix, long sequence) {
    if (prefix == null || !PREFIX.matcher(prefix).matches()) throw new IllegalArgumentException("staff ID prefix must be 2 to 6 capital letters");
    if (sequence < 1 || sequence > 999_999) throw new IllegalArgumentException("staff ID sequence out of range");
    String digits = String.format(Locale.ROOT, "%06d", sequence);
    int interim = 0;
    for (int i = 0; i < digits.length(); i++) interim = DAMM[interim][digits.charAt(i) - '0'];
    return prefix + "-" + digits + "-" + interim;
  }
}
