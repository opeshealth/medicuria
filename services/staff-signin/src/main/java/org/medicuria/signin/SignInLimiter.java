package org.medicuria.signin;

/**
 * What wrong tries do, per staff ID (owner order, 22 December 2026): they never pause and never lock an account, whatever the settings say, and
 * the right password or PIN is always accepted. Password and PIN failures count together and a success resets the count. From the fifth wrong
 * try in a row each answer, right or wrong, comes a little later. The database keeps the same rule (V439).
 *
 * <p>Only the lock of an administrator or of the leaving process refuses. Pure rules: the caller keeps {@link State} in the database.
 */
final class SignInLimiter {
  /** The wrong try in a row from which answers wait, the longest wait in seconds, and the highest count kept (V439). */
  static final int SLOW_FROM_TRY = 5, LONGEST_WAIT_SECONDS = 5, HIGHEST_COUNT = 18;
  private SignInLimiter() {}

  record State(int failures, boolean adminLocked) {
    static final State FRESH = new State(0, false);
    State afterFailure() { return new State(Math.min(failures, HIGHEST_COUNT - 1) + 1, adminLocked); }
  }

  /** 1 second at the fifth wrong try in a row, one more each time, at most 5. */
  static int waitSeconds(int failures) {
    return failures < SLOW_FROM_TRY ? 0 : Math.min(failures - SLOW_FROM_TRY + 1, LONGEST_WAIT_SECONDS);
  }
}
