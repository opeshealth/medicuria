package org.medicuria.signin;

/** PIN rules (spec D4). The length is a hospital setting between 6 and 8; the default is 6. */
public record PinPolicy(int length) {
  public enum Result { OK, WRONG_LENGTH, DIGITS_ONLY, TOO_EASY }

  public PinPolicy {
    if (length < 6 || length > 8) throw new IllegalArgumentException("PIN length must be 6 to 8");
  }

  /** Refuses a wrong length, anything but digits, one repeated digit, a run up or down, and a PIN that is part of the person's own staff ID. */
  public Result check(String pin, String staffId) {
    if (pin == null || pin.length() != length) return Result.WRONG_LENGTH;
    for (int i = 0; i < pin.length(); i++) {
      char c = pin.charAt(i);
      if (c < '0' || c > '9') return Result.DIGITS_ONLY;
    }
    if (allSameStep(pin, 0) || allSameStep(pin, 1) || allSameStep(pin, 9)) return Result.TOO_EASY;
    if (staffId != null) {
      String idDigits = staffId.replaceAll("[^0-9]", "");
      if (!idDigits.isEmpty() && (idDigits.contains(pin) || pin.contains(idDigits.substring(0, Math.min(6, idDigits.length())))))
        return Result.TOO_EASY;
    }
    return Result.OK;
  }

  /** step 0: one digit repeated; step 1: rising run (wrapping 9 to 0); step 9: falling run. */
  private static boolean allSameStep(String pin, int step) {
    for (int i = 1; i < pin.length(); i++)
      if ((pin.charAt(i - 1) - '0' + step) % 10 != pin.charAt(i) - '0') return false;
    return true;
  }
}
