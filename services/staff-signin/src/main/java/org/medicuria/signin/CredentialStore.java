package org.medicuria.signin;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.UUID;

/**
 * Staff credentials in PostgreSQL (spec D2–D8). Every refusal a person can see is the same {@link Outcome#REFUSED}, whether the
 * staff ID is unknown, malformed or the secret is wrong. Secrets arrive as char arrays, are hashed or checked, then wiped; they
 * never reach a log or the audit table.
 */
public final class CredentialStore {
  public interface Connections { Connection open() throws Exception; }

  /**
   * Connections that name their cell for the database row security (db/migration V003): every connection handed out has
   * medicuria.signin_cell set, so the session sees and writes only that cell. A deployment serves one cell.
   */
  public static Connections scoped(Connections raw, UUID cell) {
    java.util.Objects.requireNonNull(cell, "cell");
    return () -> {
      Connection c = raw.open();
      try (var q = c.prepareStatement("SELECT set_config('medicuria.signin_cell', ?, false)")) {
        q.setString(1, cell.toString());
        q.execute();
      } catch (Exception e) {
        c.close();
        throw e;
      }
      return c;
    };
  }

  public enum Method { PASSWORD, PIN }

  public enum Outcome { GRANTED, MUST_SET_PASSWORD_AND_PIN, MUST_SET_PIN, REFUSED, LOCKED, PIN_NOT_ALLOWED }

  public enum SetResult { OK, WRONG_CURRENT_SECRET, PASSWORD_TOO_SHORT, PIN_WRONG_LENGTH, PIN_DIGITS_ONLY, PIN_TOO_EASY, NOT_EXPECTED }

  public record Result(Outcome outcome, String staffId, UUID userRef) {}

  /** What a screen unlock answers (spec: the lock screen of the doctor and nurse drawings). Never why it was refused. */
  public enum UnlockOutcome { OK, REFUSED, SIGN_OUT }

  /** Install defaults of the two screen-lock hospital settings (registers/facility-settings.d/screen-lock.json, V004 column defaults): three PIN tries, then sign-out; the screen locks after five idle minutes. */
  public static final int DEFAULT_SCREEN_UNLOCK_TRIES = 3, DEFAULT_IDLE_LOCK = 5;

  /**
   * @param screenUnlockTries wrong PINs at the lock screen before the person must sign in again (1 to 10)
   * @param idleLockMinutes minutes without use before the screen locks itself (1 to 120)
   */
  public record Settings(int pinLength, int lockAfter, int lockMinutes, int adminLockAfter, boolean pinSignInEnabled, int screenUnlockTries, int idleLockMinutes) {
    public Settings {
      new PinPolicy(pinLength);
      limiter(lockAfter, lockMinutes, adminLockAfter);
      if (screenUnlockTries < 1 || screenUnlockTries > 10) throw new IllegalArgumentException("screenUnlockTries must be 1 to 10");
      if (idleLockMinutes < 1 || idleLockMinutes > 120) throw new IllegalArgumentException("idleLockMinutes must be 1 to 120");
    }
    public Settings(int pinLength, int lockAfter, int lockMinutes, int adminLockAfter, boolean pinSignInEnabled) {
      this(pinLength, lockAfter, lockMinutes, adminLockAfter, pinSignInEnabled, DEFAULT_SCREEN_UNLOCK_TRIES, DEFAULT_IDLE_LOCK);
    }
    SignInLimiter limiter() { return limiter(lockAfter, lockMinutes, adminLockAfter); }
    private static SignInLimiter limiter(int a, int m, int b) { return new SignInLimiter(a, Duration.ofMinutes(m), b); }
  }

  /** Minimum password length, per NIST SP 800-63B for a password used on its own. */
  public static final int MIN_PASSWORD = 8;

  private final Connections db;
  private final SecretHasher hasher;

  public CredentialStore(Connections db, SecretHasher hasher) {
    this.db = db;
    this.hasher = hasher;
  }

  // ---- settings ------------------------------------------------------------------------------------------------------------

  public void saveSettings(UUID cell, Settings s, UUID actor, String reason) throws Exception {
    requireReason(reason);
    try (var c = tx()) {
      long version = 1;
      try (var q = c.prepareStatement("SELECT version FROM medicuria_signin.settings WHERE cell_id=? FOR UPDATE")) {
        q.setObject(1, cell);
        try (var r = q.executeQuery()) { if (r.next()) version = r.getLong(1) + 1; }
      }
      update(c, """
          INSERT INTO medicuria_signin.settings(cell_id,pin_length,lock_after,lock_minutes,admin_lock_after,pin_signin_enabled,screen_unlock_tries,idle_lock_minutes,version,updated_by)
          VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(cell_id) DO UPDATE SET pin_length=EXCLUDED.pin_length,
          lock_after=EXCLUDED.lock_after,lock_minutes=EXCLUDED.lock_minutes,admin_lock_after=EXCLUDED.admin_lock_after,
          pin_signin_enabled=EXCLUDED.pin_signin_enabled,screen_unlock_tries=EXCLUDED.screen_unlock_tries,idle_lock_minutes=EXCLUDED.idle_lock_minutes,
          version=EXCLUDED.version,updated_by=EXCLUDED.updated_by,updated_at=clock_timestamp()""",
          cell, s.pinLength(), s.lockAfter(), s.lockMinutes(), s.adminLockAfter(), s.pinSignInEnabled(), s.screenUnlockTries(), s.idleLockMinutes(), version, actor);
      String json = String.format("{\"pin_length\":%d,\"lock_after\":%d,\"lock_minutes\":%d,\"admin_lock_after\":%d,\"pin_signin_enabled\":%b,\"screen_unlock_tries\":%d,\"idle_lock_minutes\":%d}",
          s.pinLength(), s.lockAfter(), s.lockMinutes(), s.adminLockAfter(), s.pinSignInEnabled(), s.screenUnlockTries(), s.idleLockMinutes());
      update(c, "INSERT INTO medicuria_signin.settings_history(change_id,cell_id,version,value,reason,actor_id) VALUES (?,?,?,?::jsonb,?,?)",
          UUID.randomUUID(), cell, version, json, reason.strip(), actor);
      audit(c, cell, null, "SETTINGS_CHANGED", null, actor, reason.strip(), Instant.now());
      c.commit();
    }
  }

  public Settings settings(UUID cell) throws Exception {
    try (var c = db.open()) { return settings(c, cell); }
  }

  public int settingsHistoryCount(UUID cell) throws Exception {
    try (var c = db.open(); var q = c.prepareStatement("SELECT count(*) FROM medicuria_signin.settings_history WHERE cell_id=?")) {
      q.setObject(1, cell);
      try (var r = q.executeQuery()) { r.next(); return r.getInt(1); }
    }
  }

  // ---- account creation -----------------------------------------------------------------------------------------------------

  /**
   * Creates the sign-in account for a staff ID that HR generated (spec D2: HR is the one place IDs are made), with an
   * administrator-issued one-time password. Refuses an ID that is not a well-formed generated staff ID or is already taken.
   */
  public void createAccount(UUID cell, String staffId, UUID userRef, char[] oneTimePassword, UUID actor) throws Exception {
    try {
      if (!StaffId.isValid(staffId)) throw new IllegalArgumentException("not a generated staff ID");
      if (oneTimePassword == null || oneTimePassword.length < MIN_PASSWORD) throw new IllegalArgumentException("one-time password too short");
      String hash = hasher.hash(oneTimePassword);
      try (var c = tx()) {
        settings(c, cell);
        update(c, "INSERT INTO medicuria_signin.credentials(cell_id,staff_id,user_ref,password_hash,must_set_password,pin_hash,must_set_pin,created_by) VALUES (?,?,?,?,true,NULL,true,?)",
            cell, staffId, userRef, hash, actor);
        audit(c, cell, staffId, "ACCOUNT_CREATED", null, actor, null, Instant.now());
        c.commit();
      }
    } finally {
      wipe(oneTimePassword);
    }
  }

  // ---- sign-in --------------------------------------------------------------------------------------------------------------

  /**
   * @param pinAllowedForRole false for roles that must use a password (admin and platform powers, spec D6).
   */
  public Result signIn(UUID cell, String typedId, Method method, char[] secret, boolean pinAllowedForRole, Instant now) throws Exception {
    try {
      var id = StaffId.normalise(typedId);
      if (id.isEmpty() || secret == null || secret.length == 0 || secret.length > 256) {
        hasher.verifyAgainstNothing(secret == null ? new char[0] : secret);
        return refused();
      }
      try (var c = tx()) {
        Settings s = settings(c, cell);
        var limiter = s.limiter();
        Row row = lockRow(c, cell, id.get());
        if (row == null) {
          hasher.verifyAgainstNothing(secret);
          return refused();
        }
        if (method == Method.PIN && (!s.pinSignInEnabled() || !pinAllowedForRole || row.passwordOnly)) return new Result(Outcome.PIN_NOT_ALLOWED, null, null);
        var state = row.state();
        if (limiter.status(state, now) != SignInLimiter.Status.OPEN) {
          audit(c, cell, row.staffId, "SIGNIN_DENIED", method.name(), null, null, now);
          c.commit();
          return new Result(Outcome.LOCKED, null, null);
        }
        String stored = method == Method.PIN ? row.pinHash : row.passwordHash;
        boolean ok = stored == null ? hasher.verifyAgainstNothing(secret) : hasher.verify(secret, stored);
        if (!ok) {
          var after = limiter.afterFailure(state, now);
          saveState(c, cell, row.staffId, after);
          audit(c, cell, row.staffId, "SIGNIN_DENIED", method.name(), null, null, now);
          var status = limiter.status(after, now);
          if (status == SignInLimiter.Status.ADMIN_LOCKED && !state.adminLocked()) audit(c, cell, row.staffId, "ACCOUNT_LOCKED", null, null, null, now);
          else if (status == SignInLimiter.Status.TEMPORARILY_LOCKED) audit(c, cell, row.staffId, "SIGNIN_LOCKED", null, null, null, now);
          c.commit();
          return refused();
        }
        saveState(c, cell, row.staffId, limiter.afterSuccess());
        Outcome outcome = row.mustSetPassword ? Outcome.MUST_SET_PASSWORD_AND_PIN : row.mustSetPin ? Outcome.MUST_SET_PIN : Outcome.GRANTED;
        if (outcome == Outcome.GRANTED) audit(c, cell, row.staffId, "SIGNIN_GRANTED", method.name(), null, null, now);
        c.commit();
        return new Result(outcome, row.staffId, row.userRef);
      }
    } finally {
      wipe(secret);
    }
  }

  /** First sign-in: the one-time password is checked again, then the person's own password and PIN replace it. */
  public SetResult completeFirstSignIn(UUID cell, String staffId, char[] oneTimePassword, char[] newPassword, char[] newPin, Instant now) throws Exception {
    try {
      try (var c = tx()) {
        Settings s = settings(c, cell);
        Row row = lockRow(c, cell, staffId);
        if (row == null || !row.mustSetPassword) return SetResult.NOT_EXPECTED;
        if (row.state().adminLocked() || !hasher.verify(oneTimePassword, row.passwordHash)) return SetResult.WRONG_CURRENT_SECRET;
        if (newPassword == null || newPassword.length < MIN_PASSWORD || Arrays.equals(newPassword, oneTimePassword)) return SetResult.PASSWORD_TOO_SHORT;
        SetResult pinCheck = pinCheck(s, newPin, staffId);
        if (pinCheck != SetResult.OK) return pinCheck;
        update(c, "UPDATE medicuria_signin.credentials SET password_hash=?,must_set_password=false,pin_hash=?,must_set_pin=false,updated_at=clock_timestamp() WHERE cell_id=? AND staff_id=?",
            hasher.hash(newPassword), hasher.hash(newPin), cell, staffId);
        audit(c, cell, staffId, "FIRST_SIGNIN_COMPLETED", null, null, null, now);
        c.commit();
        return SetResult.OK;
      }
    } finally {
      wipe(oneTimePassword); wipe(newPassword); wipe(newPin);
    }
  }

  /** After an administrator reset: the person proves their password, then sets a new PIN. */
  public SetResult setPinAfterReset(UUID cell, String staffId, char[] password, char[] newPin, Instant now) throws Exception {
    try {
      try (var c = tx()) {
        Settings s = settings(c, cell);
        Row row = lockRow(c, cell, staffId);
        if (row == null || row.mustSetPassword || !row.mustSetPin) return SetResult.NOT_EXPECTED;
        if (row.state().adminLocked() || !hasher.verify(password, row.passwordHash)) return SetResult.WRONG_CURRENT_SECRET;
        SetResult pinCheck = pinCheck(s, newPin, staffId);
        if (pinCheck != SetResult.OK) return pinCheck;
        update(c, "UPDATE medicuria_signin.credentials SET pin_hash=?,must_set_pin=false,updated_at=clock_timestamp() WHERE cell_id=? AND staff_id=?",
            hasher.hash(newPin), cell, staffId);
        audit(c, cell, staffId, "PIN_SET", null, null, null, now);
        c.commit();
        return SetResult.OK;
      }
    } finally {
      wipe(password); wipe(newPin);
    }
  }

  /**
   * The person changes their own PIN. The password is checked exactly as at sign-in (same lockout, same answer for an unknown ID),
   * so this page can never be used to guess passwords past the limit. Not for first sign-in or password-only accounts.
   */
  public SetResult changePin(UUID cell, String typedId, char[] password, char[] newPin, Instant now) throws Exception {
    try {
      var id = StaffId.normalise(typedId);
      if (id.isPresent()) {
        SetResult pinCheck = pinCheck(settings(cell), newPin, id.get());
        if (pinCheck != SetResult.OK) return pinCheck;
      }
      Result checked = signIn(cell, typedId, Method.PASSWORD, password == null ? null : password.clone(), true, now);
      if (checked.outcome() == Outcome.MUST_SET_PASSWORD_AND_PIN || checked.outcome() == Outcome.MUST_SET_PIN) return SetResult.NOT_EXPECTED;
      if (checked.outcome() != Outcome.GRANTED) return SetResult.WRONG_CURRENT_SECRET;
      try (var c = tx()) {
        Row row = lockRow(c, cell, checked.staffId());
        if (row == null || row.passwordOnly) return SetResult.NOT_EXPECTED;
        update(c, "UPDATE medicuria_signin.credentials SET pin_hash=?,updated_at=clock_timestamp() WHERE cell_id=? AND staff_id=?", hasher.hash(newPin), cell, row.staffId);
        audit(c, cell, row.staffId, "PIN_SET", null, null, null, now);
        c.commit();
        return SetResult.OK;
      }
    } finally {
      wipe(password); wipe(newPin);
    }
  }

  // ---- screen lock ----------------------------------------------------------------------------------------------------------

  /**
   * Unlocks the locked screen of a person who is still signed in, with that person's own PIN. The caller (the web server, over the
   * back channel) names the person by the user_ref of their verified session, never by what the browser typed.
   *
   * <p>Nothing is weaker than sign-in: wrong PINs count in the same failure counter, so they lock the account exactly as wrong
   * sign-ins do, and a success resets it as a sign-in does. On top of that, once the person has {@code screenUnlockTries} failures in
   * a row (or the account is locked, password-only, PIN sign-in is off, or the PIN still has to be set) the answer is
   * {@link UnlockOutcome#SIGN_OUT}: the screen cannot be unlocked and the person signs in again. Every attempt is audited without the PIN.
   */
  public UnlockOutcome unlockScreen(UUID cell, UUID userRef, char[] pin, Instant now) throws Exception {
    try {
      if (userRef == null || pin == null || pin.length == 0 || pin.length > 256) {
        hasher.verifyAgainstNothing(pin == null ? new char[0] : pin);
        return UnlockOutcome.REFUSED;
      }
      try (var c = tx()) {
        Settings s = settings(c, cell);
        Row row = lockRowByUserRef(c, cell, userRef);
        if (row == null) {
          hasher.verifyAgainstNothing(pin);
          return UnlockOutcome.SIGN_OUT;
        }
        var limiter = s.limiter();
        var state = row.state();
        if (!s.pinSignInEnabled() || row.passwordOnly || row.mustSetPassword || row.mustSetPin || row.pinHash == null
            || limiter.status(state, now) != SignInLimiter.Status.OPEN || state.failures() >= s.screenUnlockTries()) {
          hasher.verifyAgainstNothing(pin);
          audit(c, cell, row.staffId, "SCREEN_UNLOCK_DENIED", Method.PIN.name(), null, null, now);
          c.commit();
          return UnlockOutcome.SIGN_OUT;
        }
        if (!hasher.verify(pin, row.pinHash)) {
          var after = limiter.afterFailure(state, now);
          saveState(c, cell, row.staffId, after);
          audit(c, cell, row.staffId, "SCREEN_UNLOCK_DENIED", Method.PIN.name(), null, null, now);
          var status = limiter.status(after, now);
          if (status == SignInLimiter.Status.ADMIN_LOCKED && !state.adminLocked()) audit(c, cell, row.staffId, "ACCOUNT_LOCKED", null, null, null, now);
          else if (status == SignInLimiter.Status.TEMPORARILY_LOCKED) audit(c, cell, row.staffId, "SIGNIN_LOCKED", null, null, null, now);
          c.commit();
          return status != SignInLimiter.Status.OPEN || after.failures() >= s.screenUnlockTries() ? UnlockOutcome.SIGN_OUT : UnlockOutcome.REFUSED;
        }
        saveState(c, cell, row.staffId, limiter.afterSuccess());
        audit(c, cell, row.staffId, "SCREEN_UNLOCKED", Method.PIN.name(), null, null, now);
        c.commit();
        return UnlockOutcome.OK;
      }
    } finally {
      wipe(pin);
    }
  }

  // ---- bedside witness ------------------------------------------------------------------------------------------------------

  /** What a witness PIN check answers. Never why it was refused: an unknown staff ID, a wrong PIN and a locked account look the same. */
  public record WitnessResult(boolean verified, String staffId, UUID userRef) {
    static final WitnessResult REFUSED = new WitnessResult(false, null, null);
  }

  /**
   * A second staff member's own staff ID and PIN, typed at the bedside to witness a controlled medicine (contracts/openapi/medicuria-staff-signin-v1.yaml,
   * /internal/verify-witness). Exactly as strict as PIN sign-in, through the same verifier and the same failure counter: a wrong PIN counts toward the
   * account's lockout (lock_after, admin_lock_after), a locked account is refused, and a success resets the counter as a sign-in does. A password-only
   * account, PIN sign-in switched off, or a PIN not yet set is refused. An unknown or malformed ID costs the same hashing time as a real one.
   * Every attempt is audited (WITNESS_PIN_VERIFIED, WITNESS_PIN_DENIED, plus SIGNIN_LOCKED/ACCOUNT_LOCKED when the limit is reached) without the PIN.
   * The PIN array is wiped before this returns.
   */
  public WitnessResult verifyWitnessPin(UUID cell, String typedId, char[] pin, Instant now) throws Exception {
    try {
      var id = StaffId.normalise(typedId);
      if (id.isEmpty() || pin == null || pin.length == 0 || pin.length > 256) {
        hasher.verifyAgainstNothing(pin == null ? new char[0] : pin);
        return WitnessResult.REFUSED;
      }
      try (var c = tx()) {
        Settings s = settings(c, cell);
        var limiter = s.limiter();
        Row row = lockRow(c, cell, id.get());
        if (row == null) {
          hasher.verifyAgainstNothing(pin);
          return WitnessResult.REFUSED;
        }
        var state = row.state();
        if (!s.pinSignInEnabled() || row.passwordOnly || row.mustSetPassword || row.mustSetPin || row.pinHash == null
            || limiter.status(state, now) != SignInLimiter.Status.OPEN) {
          hasher.verifyAgainstNothing(pin);
          audit(c, cell, row.staffId, "WITNESS_PIN_DENIED", Method.PIN.name(), null, null, now);
          c.commit();
          return WitnessResult.REFUSED;
        }
        if (!hasher.verify(pin, row.pinHash)) {
          var after = limiter.afterFailure(state, now);
          saveState(c, cell, row.staffId, after);
          audit(c, cell, row.staffId, "WITNESS_PIN_DENIED", Method.PIN.name(), null, null, now);
          var status = limiter.status(after, now);
          if (status == SignInLimiter.Status.ADMIN_LOCKED && !state.adminLocked()) audit(c, cell, row.staffId, "ACCOUNT_LOCKED", null, null, null, now);
          else if (status == SignInLimiter.Status.TEMPORARILY_LOCKED) audit(c, cell, row.staffId, "SIGNIN_LOCKED", null, null, null, now);
          c.commit();
          return WitnessResult.REFUSED;
        }
        saveState(c, cell, row.staffId, limiter.afterSuccess());
        audit(c, cell, row.staffId, "WITNESS_PIN_VERIFIED", Method.PIN.name(), null, null, now);
        c.commit();
        return new WitnessResult(true, row.staffId, row.userRef);
      }
    } finally {
      wipe(pin);
    }
  }

  // ---- administrator actions ------------------------------------------------------------------------------------------------

  public void adminUnlock(UUID cell, String staffId, UUID actor, String reason) throws Exception {
    requireReason(reason);
    try (var c = tx()) {
      if (lockRow(c, cell, staffId) == null) throw new IllegalArgumentException("unknown staff ID");
      saveState(c, cell, staffId, SignInLimiter.State.FRESH);
      audit(c, cell, staffId, "ACCOUNT_UNLOCKED", null, actor, reason.strip(), Instant.now());
      c.commit();
    }
  }

  public void adminResetPin(UUID cell, String staffId, UUID actor, String reason) throws Exception {
    requireReason(reason);
    try (var c = tx()) {
      if (lockRow(c, cell, staffId) == null) throw new IllegalArgumentException("unknown staff ID");
      update(c, "UPDATE medicuria_signin.credentials SET pin_hash=NULL,must_set_pin=true,updated_at=clock_timestamp() WHERE cell_id=? AND staff_id=?", cell, staffId);
      audit(c, cell, staffId, "PIN_RESET", null, actor, reason.strip(), Instant.now());
      c.commit();
    }
  }

  /** Marks an account as password-only (spec D6) or lifts that; audited with the reason. */
  public void adminSetPasswordOnly(UUID cell, String staffId, boolean passwordOnly, UUID actor, String reason) throws Exception {
    requireReason(reason);
    try (var c = tx()) {
      if (lockRow(c, cell, staffId) == null) throw new IllegalArgumentException("unknown staff ID");
      update(c, "UPDATE medicuria_signin.credentials SET password_only=?,updated_at=clock_timestamp() WHERE cell_id=? AND staff_id=?", passwordOnly, cell, staffId);
      audit(c, cell, staffId, "PASSWORD_ONLY_CHANGED", null, actor, reason.strip(), Instant.now());
      c.commit();
    }
  }

  public boolean hasSettings(UUID cell) throws Exception {
    return exists("SELECT 1 FROM medicuria_signin.settings WHERE cell_id=?", cell);
  }

  public boolean hasAccountFor(UUID cell, UUID userRef) throws Exception {
    return exists("SELECT 1 FROM medicuria_signin.credentials WHERE cell_id=? AND user_ref=?", cell, userRef);
  }

  /** The highest six-digit number already used with this prefix, or 0. */
  public int highestSequence(UUID cell, String prefix) throws Exception {
    try (var c = db.open(); var q = c.prepareStatement(
        "SELECT coalesce(max(substring(staff_id from '-([0-9]{6})-')::int),0) FROM medicuria_signin.credentials WHERE cell_id=? AND staff_id LIKE ?")) {
      q.setObject(1, cell);
      q.setString(2, prefix + "-%");
      try (var r = q.executeQuery()) { r.next(); return r.getInt(1); }
    }
  }

  private boolean exists(String sql, Object... args) throws Exception {
    try (var c = db.open(); var q = c.prepareStatement(sql)) {
      for (int i = 0; i < args.length; i++) q.setObject(i + 1, args[i]);
      try (var r = q.executeQuery()) { return r.next(); }
    }
  }

  // ---- helpers --------------------------------------------------------------------------------------------------------------

  private record Row(String staffId, UUID userRef, String passwordHash, boolean mustSetPassword, String pinHash, boolean mustSetPin,
      int failures, Instant lockedUntil, boolean adminLocked, boolean passwordOnly) {
    SignInLimiter.State state() { return new SignInLimiter.State(failures, lockedUntil, adminLocked); }
  }

  private static Result refused() { return new Result(Outcome.REFUSED, null, null); }

  private static SetResult pinCheck(Settings s, char[] pin, String staffId) {
    return switch (new PinPolicy(s.pinLength()).check(pin == null ? null : new String(pin), staffId)) {
      case OK -> SetResult.OK;
      case WRONG_LENGTH -> SetResult.PIN_WRONG_LENGTH;
      case DIGITS_ONLY -> SetResult.PIN_DIGITS_ONLY;
      case TOO_EASY -> SetResult.PIN_TOO_EASY;
    };
  }

  private static void requireReason(String reason) {
    if (reason == null || reason.strip().length() < 5 || reason.strip().length() > 300) throw new IllegalArgumentException("a reason of 5 to 300 characters is required");
  }

  private Connection tx() throws Exception {
    Connection c = db.open();
    c.setAutoCommit(false);
    return c;
  }

  private static Settings settings(Connection c, UUID cell) throws SQLException {
    try (var q = c.prepareStatement("SELECT pin_length,lock_after,lock_minutes,admin_lock_after,pin_signin_enabled,screen_unlock_tries,idle_lock_minutes FROM medicuria_signin.settings WHERE cell_id=?")) {
      q.setObject(1, cell);
      try (var r = q.executeQuery()) {
        if (!r.next()) throw new IllegalStateException("sign-in settings are not configured for this hospital");
        return new Settings(r.getInt(1), r.getInt(2), r.getInt(3), r.getInt(4), r.getBoolean(5), r.getInt(6), r.getInt(7));
      }
    }
  }

  private static final String ROW_COLUMNS = "SELECT staff_id,user_ref,password_hash,must_set_password,pin_hash,must_set_pin,failures,locked_until,admin_locked,password_only FROM medicuria_signin.credentials ";

  private static Row lockRow(Connection c, UUID cell, String staffId) throws SQLException {
    try (var q = c.prepareStatement(ROW_COLUMNS + "WHERE cell_id=? AND staff_id=? FOR UPDATE")) {
      q.setObject(1, cell);
      q.setString(2, staffId);
      return row(q);
    }
  }

  private static Row lockRowByUserRef(Connection c, UUID cell, UUID userRef) throws SQLException {
    try (var q = c.prepareStatement(ROW_COLUMNS + "WHERE cell_id=? AND user_ref=? FOR UPDATE")) {
      q.setObject(1, cell);
      q.setObject(2, userRef);
      return row(q);
    }
  }

  private static Row row(PreparedStatement q) throws SQLException {
    try (ResultSet r = q.executeQuery()) {
      if (!r.next()) return null;
      Timestamp until = r.getTimestamp(8);
      return new Row(r.getString(1), r.getObject(2, UUID.class), r.getString(3), r.getBoolean(4), r.getString(5), r.getBoolean(6), r.getInt(7),
          until == null ? null : until.toInstant(), r.getBoolean(9), r.getBoolean(10));
    }
  }

  private static void saveState(Connection c, UUID cell, String staffId, SignInLimiter.State s) throws SQLException {
    update(c, "UPDATE medicuria_signin.credentials SET failures=?,locked_until=?,admin_locked=?,updated_at=clock_timestamp() WHERE cell_id=? AND staff_id=?",
        s.failures(), s.lockedUntil() == null ? null : Timestamp.from(s.lockedUntil()), s.adminLocked(), cell, staffId);
  }

  private static void audit(Connection c, UUID cell, String staffId, String kind, String method, UUID actor, String reason, Instant at) throws SQLException {
    update(c, "INSERT INTO medicuria_signin.audit(cell_id,staff_id,kind,method,actor_id,reason,occurred_at) VALUES (?,?,?,?,?,?,?)",
        cell, staffId, kind, method, actor, reason, Timestamp.from(at));
  }

  private static void update(Connection c, String sql, Object... args) throws SQLException {
    try (PreparedStatement p = c.prepareStatement(sql)) {
      for (int i = 0; i < args.length; i++) p.setObject(i + 1, args[i]);
      p.executeUpdate();
    }
  }

  private static void wipe(char[] secret) { if (secret != null) Arrays.fill(secret, '\0'); }
}
