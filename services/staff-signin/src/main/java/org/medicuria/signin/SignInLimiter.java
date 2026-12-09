package org.medicuria.signin;

import java.time.Duration;
import java.time.Instant;

/**
 * Lockout per staff ID (spec D5). Password and PIN failures count together. Every {@code lockAfter} failures in a row lock the
 * account for {@code lockFor}; {@code adminLockAfter} failures lock it until an administrator unlocks it. A success resets the
 * count. Pure rules: the caller keeps {@link State} in the database so a restart clears nothing.
 */
public record SignInLimiter(int lockAfter, Duration lockFor, int adminLockAfter) {
  public enum Status { OPEN, TEMPORARILY_LOCKED, ADMIN_LOCKED }

  public record State(int failures, Instant lockedUntil, boolean adminLocked) {
    public static final State FRESH = new State(0, null, false);
  }

  public SignInLimiter {
    if (lockAfter < 1) throw new IllegalArgumentException("lockAfter must be at least 1");
    if (lockFor == null || lockFor.isZero() || lockFor.isNegative()) throw new IllegalArgumentException("lockFor must be positive");
    if (adminLockAfter <= lockAfter) throw new IllegalArgumentException("adminLockAfter must be above lockAfter");
  }

  public Status status(State s, Instant now) {
    if (s.adminLocked()) return Status.ADMIN_LOCKED;
    if (s.lockedUntil() != null && now.isBefore(s.lockedUntil())) return Status.TEMPORARILY_LOCKED;
    return Status.OPEN;
  }

  public State afterFailure(State s, Instant now) {
    int failures = s.failures() + 1;
    if (s.adminLocked() || failures >= adminLockAfter) return new State(failures, s.lockedUntil(), true);
    Instant until = failures % lockAfter == 0 ? now.plus(lockFor) : s.lockedUntil();
    return new State(failures, until, false);
  }

  public State afterSuccess() { return State.FRESH; }

  public State afterAdminUnlock() { return State.FRESH; }
}
