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

  public enum Outcome { GRANTED, MUST_SET_PASSWORD_AND_PIN, MUST_SET_PIN, REFUSED, /** The right one-time password, after its end. Never answered for a wrong one, and not counted as a wrong try. */ ONE_TIME_PASSWORD_ENDED, LOCKED, PIN_NOT_ALLOWED, /** Not checked and not counted: earlier tries of this staff ID still wait. */ BUSY }

  public enum SetResult { OK, WRONG_CURRENT_SECRET, ONE_TIME_PASSWORD_ENDED, PASSWORD_TOO_SHORT, PASSWORD_TOO_COMMON, PIN_WRONG_LENGTH, PIN_DIGITS_ONLY, PIN_TOO_EASY, NOT_EXPECTED, BUSY }

  public record Result(Outcome outcome, String staffId, UUID userRef) {}

  /** What a screen unlock answers (spec: the lock screen of the doctor and nurse drawings). Never why it was refused. */
  public enum UnlockOutcome { OK, REFUSED, SIGN_OUT }

  /** Install defaults of the two screen-lock hospital settings (registers/facility-settings.d/screen-lock.json, V004 column defaults): three PIN tries, then sign-out; the screen locks after five idle minutes. */
  public static final int DEFAULT_SCREEN_UNLOCK_TRIES = 3, DEFAULT_IDLE_LOCK = 5;

  /**
   * @param screenUnlockTries wrong PINs at the lock screen before the person must sign in again (1 to 10)
   * @param idleLockMinutes minutes without use before the screen locks itself (1 to 120)
   * @param lockAfter wrong recovery codes before the code is closed. With lockMinutes and adminLockAfter it once paused accounts; no wrong
   *     try does that any more (V439)
   */
  public record Settings(int pinLength, int lockAfter, int lockMinutes, int adminLockAfter, boolean pinSignInEnabled, int screenUnlockTries, int idleLockMinutes) {
    public Settings {
      new PinPolicy(pinLength);
      if (lockAfter < 1 || lockMinutes < 1 || adminLockAfter <= lockAfter) throw new IllegalArgumentException("lockAfter and lockMinutes must be at least 1, adminLockAfter above lockAfter");
      if (screenUnlockTries < 1 || screenUnlockTries > 10) throw new IllegalArgumentException("screenUnlockTries must be 1 to 10");
      if (idleLockMinutes < 1 || idleLockMinutes > 120) throw new IllegalArgumentException("idleLockMinutes must be 1 to 120");
    }
    public Settings(int pinLength, int lockAfter, int lockMinutes, int adminLockAfter, boolean pinSignInEnabled) {
      this(pinLength, lockAfter, lockMinutes, adminLockAfter, pinSignInEnabled, DEFAULT_SCREEN_UNLOCK_TRIES, DEFAULT_IDLE_LOCK);
    }
  }

  /** Minimum password length, per NIST SP 800-63B for a password used on its own. */
  public static final int MIN_PASSWORD = 8;

  private final Connections db;
  private final SecretHasher hasher;

  /**
   * The person's workforce account status in the identity database (subject_id = user_ref). Empty when it cannot be read or there is no
   * account: sign-in then behaves as before. Only a positive SUSPENDED or CLOSED refuses, so one identity-database fault cannot lock the
   * hospital out.
   */
  @FunctionalInterface public interface AccountStatus { java.util.Optional<String> of(UUID cell, UUID userRef); }
  private volatile AccountStatus accountStatus = (cell, ref) -> java.util.Optional.empty();
  /** Plugs in the identity-database account status (AccountStatusReader). */
  public CredentialStore withAccountStatus(AccountStatus reader) { this.accountStatus = java.util.Objects.requireNonNull(reader); return this; }
  private boolean barred(UUID cell, UUID userRef) {
    if (userRef == null) return false;
    try {
      var st = accountStatus.of(cell, userRef);
      return st.isPresent() && ("SUSPENDED".equals(st.get()) || "CLOSED".equals(st.get()));
    } catch (RuntimeException e) {
      System.getLogger("medicuria.signin").log(System.Logger.Level.WARNING, "account status unreadable; sign-in continues as before");
      return false;
    }
  }
  /**
   * Ends every session of this person issued before now (V405 sessions_valid_after, read by the web server's session check). Used when
   * the account is suspended or closed. Returns false when the person has no credentials here.
   */
  public boolean endSessions(UUID cell, UUID userRef, Instant now) throws Exception { return endSessions(cell, userRef, now, "account suspended or closed"); }
  /** The same, with the reason written in the audit: also used when a job was given or taken away, so the next sign-in carries it. */
  public boolean endSessions(UUID cell, UUID userRef, Instant now, String why) throws Exception {
    try (var c = tx()) {
      Row row = lockRowByUserRef(c, cell, userRef);
      if (row == null) return false;
      update(c, "UPDATE medicuria_signin.credentials SET sessions_valid_after=? WHERE cell_id=? AND staff_id=?", Timestamp.from(now), cell, row.staffId);
      audit(c, cell, row.staffId, "SESSIONS_ENDED", null, null, why, now);
      c.commit();
      return true;
    }
  }

  public CredentialStore(Connections db, SecretHasher hasher) {
    this.db = db;
    this.hasher = hasher;
  }

  /** How an answer waits after repeated wrong tries (SignInLimiter.waitSeconds); tests give their own and wait for nothing. */
  interface Waits { void seconds(int n) throws InterruptedException; }
  private Waits waits = n -> { if (n > 0) Thread.sleep(Duration.ofSeconds(n)); };
  CredentialStore withWaits(Waits w) { waits = java.util.Objects.requireNonNull(w); return this; }

  /**
   * Tries with a name that has no account, counted in memory like the wrong tries of an account, so the wait does not tell which names exist.
   * Bounded: the names not used for the longest time are forgotten first.
   */
  private static final int UNKNOWN_NAMES = 10_000;
  private final java.util.Map<String, Integer> unknownTries = java.util.Collections.synchronizedMap(new java.util.LinkedHashMap<>(16, 0.75f, true) {
    @Override protected boolean removeEldestEntry(java.util.Map.Entry<String, Integer> e) { return size() > UNKNOWN_NAMES; }
  });
  private int unknownTry(String name) {
    return unknownTries.merge(typedName(name), 1, (a, b) -> Math.min(a + b, 1000));
  }
  private static String typedName(String typed) {
    String key = typed == null ? "" : typed.strip().toUpperCase(java.util.Locale.ROOT);
    return key.length() > 80 ? key.substring(0, 80) : key;
  }

  /** The cell-scoped sign-in database connections, for the drawing-15 settings store (AdminSettingsStore, V434). */
  Connections connections() { return db; }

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

  /** This hospital has no sign-in settings yet (the installation writes them). Its name is all the log says, so the cause can be read there. */
  static final class SignInSettingsMissing extends IllegalStateException {
    SignInSettingsMissing() { super("sign-in settings are not configured for this hospital"); }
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
   * The staff ID behind what the person typed: a staff ID as on the badge, or the login name (an email address, V437) of an account. Empty when it
   * is neither; the caller then answers exactly as for a wrong password, so nobody can find out which addresses have an account.
   */
  private java.util.Optional<String> accountId(UUID cell, String typed) throws Exception {
    if (typed == null || typed.indexOf('@') < 0) return StaffId.normalise(typed);
    String name = typed.strip().toLowerCase(java.util.Locale.ROOT);
    if (name.length() > 120) return java.util.Optional.empty();
    try (Connection c = db.open(); var q = c.prepareStatement("SELECT staff_id FROM medicuria_signin.credentials WHERE cell_id=? AND login_name=?")) {
      q.setObject(1, cell);
      q.setString(2, name);
      try (var r = q.executeQuery()) { return r.next() ? java.util.Optional.of(r.getString(1)) : java.util.Optional.empty(); }
    }
  }

  /**
   * @param pinAllowedForRole false for roles that must use a password (admin and platform powers, spec D6).
   */
  public Result signIn(UUID cell, String typedId, Method method, char[] secret, boolean pinAllowedForRole, Instant now) throws Exception {
    return signIn(cell, typedId, method, secret, pinAllowedForRole, null, now);
  }

  private final SignInTurns turns = new SignInTurns();
  /**
   * The same, with the SHA-256 of the device id cookie. The tries of one staff ID are checked one after the other, each after the wait of the one
   * before it. A device on which this person has signed in before has a line of its own, so the person is not held up there by tries from elsewhere.
   * {@link Outcome#BUSY} when too many already wait: the secret was not looked at.
   */
  public Result signIn(UUID cell, String typedId, Method method, char[] secret, boolean pinAllowedForRole, String deviceHash, Instant now) throws Exception {
    try {
      var id = accountId(cell, typedId);
      String name = id.orElseGet(() -> typedName(typedId));
      try (var turn = turns.enter("sign-in|" + cell + "|" + name + "|" + (knownDevice(cell, name, deviceHash) ? deviceHash : ""), waits)) {
        if (turn == null) return new Result(Outcome.BUSY, null, null);
        int[] wait = {0};
        Result r = checkSignIn(cell, typedId, id, method, secret, pinAllowedForRole, now, wait);
        turn.answerAfter(wait[0], waits); // after the transaction: no row lock and no connection is held meanwhile
        return r;
      }
    } finally {
      wipe(secret);
    }
  }

  /** Whether this person has signed in on this device before (sign_in_events, V431). Without a device id: no. */
  private boolean knownDevice(UUID cell, String staffId, String deviceHash) throws Exception {
    if (deviceHash == null) return false;
    try (var c = db.open(); var q = c.prepareStatement("SELECT 1 FROM medicuria_signin.sign_in_events e JOIN medicuria_signin.credentials k ON k.cell_id=e.cell_id AND k.user_ref=e.user_ref "
        + "WHERE e.cell_id=? AND e.device_hash=? AND e.succeeded AND k.staff_id=? LIMIT 1")) {
      q.setObject(1, cell); q.setString(2, deviceHash); q.setString(3, staffId);
      try (var r = q.executeQuery()) { return r.next(); }
    }
  }

  private Result checkSignIn(UUID cell, String typedId, java.util.Optional<String> id, Method method, char[] secret, boolean pinAllowedForRole, Instant now, int[] wait) throws Exception {
    try {
      if (id.isEmpty() || secret == null || secret.length == 0 || secret.length > 256) {
        hasher.verifyAgainstNothing(secret == null ? new char[0] : secret);
        wait[0] = SignInLimiter.waitSeconds(unknownTry(typedId));
        return refused();
      }
      try (var c = tx()) {
        Settings s = settings(c, cell);
        Row row = lockRow(c, cell, id.get());
        if (row == null) {
          hasher.verifyAgainstNothing(secret);
          wait[0] = SignInLimiter.waitSeconds(unknownTry(id.get()));
          return refused();
        }
        if (method == Method.PIN && (!s.pinSignInEnabled() || !pinAllowedForRole || row.passwordOnly)) return new Result(Outcome.PIN_NOT_ALLOWED, null, null);
        var state = row.state();
        wait[0] = SignInLimiter.waitSeconds(state.failures());
        if (state.adminLocked()) {
          audit(c, cell, row.staffId, "SIGNIN_DENIED", method.name(), null, null, now);
          c.commit();
          return new Result(Outcome.LOCKED, null, null);
        }
        String stored = method == Method.PIN ? row.pinHash : row.passwordHash;
        boolean ok = stored == null ? hasher.verifyAgainstNothing(secret) : hasher.verify(secret, stored);
        if (!ok) {
          var after = state.afterFailure();
          saveState(c, cell, row.staffId, after);
          wait[0] = SignInLimiter.waitSeconds(after.failures());
          audit(c, cell, row.staffId, "SIGNIN_DENIED", method.name(), null, null, now);
          c.commit();
          return refused();
        }
        if (barred(cell, row.userRef)) {
          // Right secret, but the workforce account is suspended or closed: the same refusal as any other, audited with why.
          audit(c, cell, row.staffId, "ACCOUNT_STATUS_REFUSED", method.name(), null, null, now);
          c.commit();
          return refused();
        }
        if (row.oneTimePasswordExpired(now)) {
          // Right one-time password, but too late. Only whoever holds it learns this; the count of wrong tries stays as it was. After the account
          // status, so a suspended or closed account keeps the ordinary refusal.
          audit(c, cell, row.staffId, "ONE_TIME_PASSWORD_EXPIRED", method.name(), null, null, now);
          c.commit();
          return new Result(Outcome.ONE_TIME_PASSWORD_ENDED, null, null);
        }
        saveState(c, cell, row.staffId, SignInLimiter.State.FRESH);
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
        if (row.oneTimePasswordExpired(now)) {
          audit(c, cell, staffId, "ONE_TIME_PASSWORD_EXPIRED", null, null, null, now);
          c.commit();
          return SetResult.ONE_TIME_PASSWORD_ENDED;
        }
        if (newPassword == null || newPassword.length < MIN_PASSWORD || Arrays.equals(newPassword, oneTimePassword)) return SetResult.PASSWORD_TOO_SHORT;
        if (CommonPasswords.refuses(newPassword, staffId)) return SetResult.PASSWORD_TOO_COMMON;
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
    return changePin(cell, typedId, password, newPin, null, now);
  }
  public SetResult changePin(UUID cell, String typedId, char[] password, char[] newPin, String deviceHash, Instant now) throws Exception {
    try {
      var id = accountId(cell, typedId);
      if (id.isPresent()) {
        SetResult pinCheck = pinCheck(settings(cell), newPin, id.get());
        if (pinCheck != SetResult.OK) return pinCheck;
      }
      Result checked = signIn(cell, typedId, Method.PASSWORD, password == null ? null : password.clone(), true, deviceHash, now);
      if (checked.outcome() == Outcome.BUSY) return SetResult.BUSY;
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
   * <p>Wrong PINs count in the same failure counter as wrong sign-ins and slow the answers in the same way; a success
   * resets it. A wrong PIN that makes {@code screenUnlockTries} failures in a row answers {@link UnlockOutcome#SIGN_OUT}: the person signs in
   * again. So does any PIN while the account is locked, password-only, without a PIN of its own, or PIN sign-in is off. Otherwise the
   * right PIN is always accepted, however many wrong ones came before. Every attempt is audited without the PIN.
   */
  public UnlockOutcome unlockScreen(UUID cell, UUID userRef, char[] pin, Instant now) throws Exception {
    return unlockScreen(cell, userRef, pin, null, now);
  }
  /** The same for one named session (V441): only that session's lock ends, a screen of the same person at another computer stays locked. */
  public UnlockOutcome unlockScreen(UUID cell, UUID userRef, char[] pin, String sessionId, Instant now) throws Exception {
    return pinCheck(cell, userRef, pin, now, "SCREEN_UNLOCKED", "SCREEN_UNLOCK_DENIED", sessionId);
  }

  /** The screen of one session was locked (V441). The lock is kept here, so it outlives the memory of the web server. */
  public void lockSession(UUID cell, UUID userRef, String sessionId, Instant now) throws Exception {
    try (var c = tx()) {
      try (var q = c.prepareStatement("INSERT INTO medicuria_signin.audit(cell_id,staff_id,kind,actor_id,reason,occurred_at) "
          + "SELECT ?,staff_id,'SCREEN_LOCKED',?,?,? FROM medicuria_signin.credentials WHERE cell_id=? AND user_ref=?")) {
        q.setObject(1, cell); q.setObject(2, userRef); q.setString(3, sessionId); q.setTimestamp(4, Timestamp.from(now)); q.setObject(5, cell); q.setObject(6, userRef);
        q.executeUpdate();
      }
      c.commit();
    }
  }

  /**
   * Whether the screen of this session is locked now. An unlock without a session id counts for every session of the person: the version before V441
   * wrote it that way. Somebody without a sign-in account has no PIN and so no kept lock.
   */
  public boolean sessionLocked(UUID cell, UUID userRef, String sessionId) throws Exception {
    try (var c = db.open(); var q = c.prepareStatement("SELECT 1 FROM medicuria_signin.audit l WHERE l.cell_id=? AND l.kind='SCREEN_LOCKED' AND l.reason=? AND l.actor_id=? "
        + "AND NOT EXISTS(SELECT 1 FROM medicuria_signin.audit u WHERE u.cell_id=l.cell_id AND u.staff_id=l.staff_id AND u.occurred_at>=l.occurred_at "
        + "AND u.kind='SCREEN_UNLOCKED' AND (u.reason=l.reason OR u.reason IS NULL)) LIMIT 1")) {
      q.setObject(1, cell); q.setString(2, sessionId); q.setObject(3, userRef);
      try (var r = q.executeQuery()) { return r.next(); }
    }
  }

  /**
   * PIN step-up before a sensitive action (V432): the same check, the same failure counter and the same SIGN_OUT rule as the screen
   * lock, audited as PIN_STEP_UP_GRANTED / PIN_STEP_UP_DENIED with the purpose as reason. Never stores the PIN.
   */
  public UnlockOutcome stepUpPin(UUID cell, UUID userRef, char[] pin, String purpose, Instant now) throws Exception {
    return pinCheck(cell, userRef, pin, now, "PIN_STEP_UP_GRANTED", "PIN_STEP_UP_DENIED", purpose);
  }

  /** The account of a typed staff ID, for a PIN step-up of somebody other than the session's person (the witness of a dose). Empty when unknown or not well formed. */
  public java.util.Optional<UUID> userRefOf(UUID cell, String typedStaffId) throws Exception {
    var id = accountId(cell, typedStaffId);
    if (id.isEmpty()) return java.util.Optional.empty();
    try (Connection c = db.open(); var q = c.prepareStatement("SELECT user_ref FROM medicuria_signin.credentials WHERE cell_id=? AND staff_id=?")) {
      q.setObject(1, cell);
      q.setString(2, id.get());
      try (var r = q.executeQuery()) { return r.next() ? java.util.Optional.ofNullable(r.getObject(1, UUID.class)) : java.util.Optional.empty(); }
    }
  }

  /** V432 hospital setting emergency_access_pin_recheck (default on). */
  public boolean emergencyAccessPinRecheck(UUID cell) throws Exception {
    try (Connection c = db.open(); var q = c.prepareStatement("SELECT emergency_access_pin_recheck FROM medicuria_signin.settings WHERE cell_id=?")) {
      q.setObject(1, cell);
      try (var r = q.executeQuery()) {
        if (!r.next()) throw new SignInSettingsMissing();
        return r.getBoolean(1);
      }
    }
  }

  private UnlockOutcome pinCheck(UUID cell, UUID userRef, char[] pin, Instant now, String okKind, String deniedKind, String reason) throws Exception {
    // One at a time as at sign-in, in lines of their own: only a signed-in session reaches these checks, so tries at the sign-in page never hold them up.
    try (var turn = turns.enter(okKind + "|" + cell + "|" + userRef, waits)) {
      if (turn == null) return UnlockOutcome.REFUSED; // not checked and not counted
      int[] wait = {0};
      UnlockOutcome o = checkPin(cell, userRef, pin, now, okKind, deniedKind, reason, wait);
      turn.answerAfter(wait[0], waits); // after the transaction, as at sign-in
      return o;
    } finally {
      wipe(pin);
    }
  }

  private UnlockOutcome checkPin(UUID cell, UUID userRef, char[] pin, Instant now, String okKind, String deniedKind, String reason, int[] wait) throws Exception {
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
        var state = row.state();
        wait[0] = SignInLimiter.waitSeconds(state.failures());
        if (!s.pinSignInEnabled() || row.passwordOnly || row.mustSetPassword || row.mustSetPin || row.pinHash == null
            || state.adminLocked()) {
          hasher.verifyAgainstNothing(pin);
          audit(c, cell, row.staffId, deniedKind, Method.PIN.name(), null, reason, now);
          c.commit();
          return UnlockOutcome.SIGN_OUT;
        }
        if (!hasher.verify(pin, row.pinHash)) {
          var after = state.afterFailure();
          saveState(c, cell, row.staffId, after);
          wait[0] = SignInLimiter.waitSeconds(after.failures());
          audit(c, cell, row.staffId, deniedKind, Method.PIN.name(), null, reason, now);
          c.commit();
          return after.failures() >= s.screenUnlockTries() ? UnlockOutcome.SIGN_OUT : UnlockOutcome.REFUSED;
        }
        if (barred(cell, row.userRef)) {
          audit(c, cell, row.staffId, "ACCOUNT_STATUS_REFUSED", Method.PIN.name(), null, reason, now);
          c.commit();
          return UnlockOutcome.SIGN_OUT;
        }
        saveState(c, cell, row.staffId, SignInLimiter.State.FRESH);
        audit(c, cell, row.staffId, okKind, Method.PIN.name(), null, reason, now);
        c.commit();
        return UnlockOutcome.OK;
      }
    } finally {
      wipe(pin);
    }
  }

  // ---- administrator actions ------------------------------------------------------------------------------------------------

  /** Ends every lock of the account and its count of wrong tries. Nothing is written when there is nothing to end, so a repeated call is safe. */
  public void adminUnlock(UUID cell, String staffId, UUID actor, String reason) throws Exception {
    requireReason(reason);
    try (var c = tx()) {
      Row row = lockRow(c, cell, staffId);
      if (row == null) throw new IllegalArgumentException("unknown staff ID");
      if (row.userRef.equals(actor)) throw new IllegalArgumentException("nobody unlocks their own account");
      if (row.state().equals(SignInLimiter.State.FRESH)) return;
      saveState(c, cell, staffId, SignInLimiter.State.FRESH);
      audit(c, cell, staffId, "ACCOUNT_UNLOCKED", null, actor, reason.strip(), Instant.now());
      c.commit();
    }
  }

  /** The person chooses a new PIN after their next sign-in with the password. An account without a PIN of its own to replace is left as it is. */
  public void adminResetPin(UUID cell, String staffId, UUID actor, String reason) throws Exception {
    requireReason(reason);
    try (var c = tx()) {
      Row row = lockRow(c, cell, staffId);
      if (row == null) throw new IllegalArgumentException("unknown staff ID");
      if (row.userRef.equals(actor)) throw new IllegalArgumentException("nobody resets their own PIN here");
      if (row.passwordOnly) throw new NotIssued("password_only");
      if (row.mustSetPin) return;
      update(c, "UPDATE medicuria_signin.credentials SET pin_hash=NULL,must_set_pin=true,updated_at=clock_timestamp() WHERE cell_id=? AND staff_id=?", cell, staffId);
      audit(c, cell, staffId, "PIN_RESET", null, actor, reason.strip(), Instant.now());
      c.commit();
    }
  }

  // ---- account recovery (drawing 22, G-S02) ---------------------------------------------------------------------------------

  /** Who hands out a recovery code: the person's supervisor, or the IT desk. A hospital setting says which of the two are allowed. */
  public enum RecoveryIssuer { SUPERVISOR, IT_DESK }

  /** What a recovery answers. Everything a stranger could probe (unknown ID, wrong or expired code) is the same {@link #REFUSED}. */
  public enum RecoverResult { OK, REFUSED, ACCOUNT_LOCKED, PASSWORD_TOO_SHORT, PASSWORD_TOO_COMMON, PIN_WRONG_LENGTH, PIN_DIGITS_ONLY, PIN_TOO_EASY }

  /**
   * Hospital settings (registers/facility-settings.d/account-recovery.json, V005 column defaults): how long a code works, and whether a
   * supervisor and the IT desk may issue one. The install defaults are in the migration, not here.
   */
  public record RecoverySettings(int codeMinutes, boolean supervisorIssues, boolean itDeskIssues) {
    public RecoverySettings {
      if (codeMinutes < 5 || codeMinutes > 60) throw new IllegalArgumentException("codeMinutes must be 5 to 60");
      if (!supervisorIssues && !itDeskIssues) throw new IllegalArgumentException("at least one issuer must be allowed");
    }
    boolean allows(RecoveryIssuer who) { return who == RecoveryIssuer.SUPERVISOR ? supervisorIssues : itDeskIssues; }
  }

  /** The code is shown once, to the person who issues it; only its hash is kept. */
  public record IssuedCode(String code, Instant expiresAt) {}

  private static final String CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  private final java.security.SecureRandom random = new java.security.SecureRandom();

  public RecoverySettings recoverySettings(UUID cell) throws Exception {
    try (var c = db.open(); var q = c.prepareStatement("SELECT recovery_code_minutes,recovery_supervisor_issues,recovery_it_desk_issues FROM medicuria_signin.settings WHERE cell_id=?")) {
      q.setObject(1, cell);
      try (var r = q.executeQuery()) {
        if (!r.next()) throw new SignInSettingsMissing();
        return new RecoverySettings(r.getInt(1), r.getBoolean(2), r.getBoolean(3));
      }
    }
  }

  /**
   * A supervisor or the IT desk issues a one-time code for a person who lost their PIN or password. The person is named by the
   * account's user_ref; nobody may issue a code for their own account. A new code closes the one before it. The reason is audited.
   */
  public IssuedCode issueRecoveryCode(UUID cell, UUID userRef, RecoveryIssuer kind, UUID issuer, String reason, Instant now) throws Exception {
    requireReason(reason);
    if (userRef == null || issuer == null || kind == null) throw new IllegalArgumentException("account, issuer and kind are required");
    if (issuer.equals(userRef)) throw new IllegalStateException("nobody issues a recovery code for their own account");
    try (var c = tx()) {
      RecoverySettings rs = recoverySettings(c, cell);
      if (!rs.allows(kind)) throw new IllegalStateException("this hospital does not let that kind of issuer give recovery codes");
      Row row = lockRowByUserRef(c, cell, userRef);
      if (row == null) throw new IllegalArgumentException("unknown account");
      update(c, "UPDATE medicuria_signin.recovery_codes SET closed_at=?,closed_how='REPLACED' WHERE cell_id=? AND staff_id=? AND closed_at IS NULL", Timestamp.from(now), cell, row.staffId);
      StringBuilder code = new StringBuilder(9);
      for (int i = 0; i < 8; i++) {
        if (i == 4) code.append('-');
        code.append(CODE_ALPHABET.charAt(random.nextInt(CODE_ALPHABET.length())));
      }
      Instant expires = now.plus(Duration.ofMinutes(rs.codeMinutes()));
      update(c, "INSERT INTO medicuria_signin.recovery_codes(cell_id,staff_id,code_hash,issuer_kind,issued_by,issued_at,expires_at) VALUES (?,?,?,?,?,?,?)",
          cell, row.staffId, codeHash(row.staffId, code.toString().replace("-", "")), kind.name(), // hashed as recover() normalises it: no dash
          issuer, Timestamp.from(now), Timestamp.from(expires));
      audit(c, cell, row.staffId, "RECOVERY_CODE_ISSUED", null, issuer, reason.strip(), now);
      c.commit();
      return new IssuedCode(code.toString(), expires);
    }
  }

  /**
   * The person types their staff ID, the code and a new PIN or password. A value of exactly the PIN length made of digits is a PIN;
   * anything else is a password (at least {@link #MIN_PASSWORD} characters). An account that signs in with a password only always
   * gets a password. The code is checked first and every refusal about it reads the same; after the hospital's number of wrong tries
   * the code is closed. A weak new secret does not use the code up. On success the code is closed, the sign-in lockout is cleared
   * (an account locked by an administrator stays locked) and the recovery is audited. Other sessions are ended by the caller's
   * session service from that audit entry; this store holds no sessions.
   */
  public RecoverResult recover(UUID cell, String typedId, String typedCode, char[] newSecret, Instant now) throws Exception {
    try {
      var id = accountId(cell, typedId);
      String code = typedCode == null ? "" : typedCode.replaceAll("[\\s-]", "").toUpperCase(java.util.Locale.ROOT);
      if (id.isEmpty() || code.length() != 8 || newSecret == null || newSecret.length == 0 || newSecret.length > 256) {
        hasher.verifyAgainstNothing(newSecret == null ? new char[0] : newSecret);
        return RecoverResult.REFUSED;
      }
      try (var c = tx()) {
        Settings s = settings(c, cell);
        Row row = lockRow(c, cell, id.get());
        if (row == null) { hasher.verifyAgainstNothing(newSecret); return RecoverResult.REFUSED; }
        String codeId = null, stored = null;
        int failures = 0;
        Instant expires = null;
        try (var q = c.prepareStatement("SELECT code_id,code_hash,expires_at,failures FROM medicuria_signin.recovery_codes WHERE cell_id=? AND staff_id=? AND closed_at IS NULL FOR UPDATE")) {
          q.setObject(1, cell);
          q.setString(2, row.staffId);
          try (var r = q.executeQuery()) {
            if (r.next()) { codeId = r.getString(1); stored = r.getString(2); expires = r.getTimestamp(3).toInstant(); failures = r.getInt(4); }
          }
        }
        if (codeId == null || now.isAfter(expires)) { hasher.verifyAgainstNothing(newSecret); return RecoverResult.REFUSED; }
        String given = codeHash(row.staffId, code);
        if (!java.security.MessageDigest.isEqual(given.getBytes(java.nio.charset.StandardCharsets.UTF_8), stored.getBytes(java.nio.charset.StandardCharsets.UTF_8))) {
          hasher.verifyAgainstNothing(newSecret);
          failures++;
          if (failures >= s.lockAfter()) update(c, "UPDATE medicuria_signin.recovery_codes SET failures=?,closed_at=?,closed_how='TRIES' WHERE code_id=?::uuid", failures, Timestamp.from(now), codeId);
          else update(c, "UPDATE medicuria_signin.recovery_codes SET failures=? WHERE code_id=?::uuid", failures, codeId);
          audit(c, cell, row.staffId, "RECOVERY_DENIED", null, null, null, now);
          c.commit();
          return RecoverResult.REFUSED;
        }
        if (row.adminLocked) return RecoverResult.ACCOUNT_LOCKED;
        String candidate = new String(newSecret);
        boolean asPin = !row.passwordOnly && candidate.length() == s.pinLength() && candidate.chars().allMatch(ch -> ch >= '0' && ch <= '9');
        if (asPin) {
          SetResult check = pinCheck(s, newSecret, row.staffId);
          if (check != SetResult.OK) return RecoverResult.valueOf(check.name());
          update(c, "UPDATE medicuria_signin.credentials SET pin_hash=?,must_set_pin=false,updated_at=clock_timestamp() WHERE cell_id=? AND staff_id=?",
              hasher.hash(newSecret), cell, row.staffId);
        } else {
          if (newSecret.length < MIN_PASSWORD) return RecoverResult.PASSWORD_TOO_SHORT;
          if (CommonPasswords.refuses(newSecret, row.staffId)) return RecoverResult.PASSWORD_TOO_COMMON;
          update(c, "UPDATE medicuria_signin.credentials SET password_hash=?,must_set_password=false,updated_at=clock_timestamp() WHERE cell_id=? AND staff_id=?",
              hasher.hash(newSecret), cell, row.staffId);
        }
        saveState(c, cell, row.staffId, SignInLimiter.State.FRESH);
        update(c, "UPDATE medicuria_signin.recovery_codes SET closed_at=?,closed_how='USED' WHERE code_id=?::uuid", Timestamp.from(now), codeId);
        // Sessions issued before now end at their next request (V405; read by the web server's session check).
        update(c, "UPDATE medicuria_signin.credentials SET sessions_valid_after=? WHERE cell_id=? AND staff_id=?", Timestamp.from(now), cell, row.staffId);
        audit(c, cell, row.staffId, "CREDENTIAL_RECOVERED", asPin ? Method.PIN.name() : Method.PASSWORD.name(), null, null, now);
        c.commit();
        return RecoverResult.OK;
      }
    } finally {
      wipe(newSecret);
    }
  }

  private static String codeHash(String staffId, String code) {
    try {
      byte[] d = java.security.MessageDigest.getInstance("SHA-256").digest((staffId + ":" + code).getBytes(java.nio.charset.StandardCharsets.UTF_8));
      return java.util.HexFormat.of().formatHex(d);
    } catch (java.security.NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  private static RecoverySettings recoverySettings(Connection c, UUID cell) throws SQLException {
    try (var q = c.prepareStatement("SELECT recovery_code_minutes,recovery_supervisor_issues,recovery_it_desk_issues FROM medicuria_signin.settings WHERE cell_id=?")) {
      q.setObject(1, cell);
      try (var r = q.executeQuery()) {
        if (!r.next()) throw new SignInSettingsMissing();
        return new RecoverySettings(r.getInt(1), r.getBoolean(2), r.getBoolean(3));
      }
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

  /**
   * When the person last recovered their account: sessions issued before this instant are no longer valid (V405). Empty when the
   * person has never recovered, or has no sign-in account here (one-click demo personas), so the caller keeps its other checks.
   */
  public java.util.Optional<Instant> sessionsValidAfter(UUID cell, UUID userRef) throws Exception {
    try (var c = db.open(); var q = c.prepareStatement("SELECT sessions_valid_after FROM medicuria_signin.credentials WHERE cell_id=? AND user_ref=?")) {
      q.setObject(1, cell);
      q.setObject(2, userRef);
      try (var r = q.executeQuery()) {
        if (!r.next()) return java.util.Optional.empty();
        Timestamp t = r.getTimestamp(1);
        return t == null ? java.util.Optional.empty() : java.util.Optional.of(t.toInstant());
      }
    }
  }

  /** What a renewal needs to know: may this session go on, does the person have a sign-in here, and the hospital's longest sign-in in hours. */
  public record SessionCheck(boolean allowed, boolean known, int maxHours) {}
  /**
   * Whether one running session may be renewed (V438). Refused when the person signed out of it, when it began before the account's sessions
   * were ended (recovery, suspension, closure, changed job, blocked device), when the account is locked, when
   * the workforce account is suspended or closed, and when it is older than the hospital's maximum. The answer never says which.
   * signedInAt is in whole seconds, so a session of the very second in which the sessions were ended is refused too.
   */
  public SessionCheck sessionCheck(UUID cell, UUID userRef, String sessionId, Instant signedInAt, Instant now) throws Exception {
    int hours;
    boolean allowed = false, known = false, open;
    try (var c = db.open()) {
      try (var q = c.prepareStatement("SELECT session_max_hours FROM medicuria_signin.settings WHERE cell_id=?")) {
        q.setObject(1, cell);
        try (var r = q.executeQuery()) {
          if (!r.next()) throw new SignInSettingsMissing();
          hours = r.getInt(1);
        }
      }
      try (var q = c.prepareStatement("SELECT 1 FROM medicuria_signin.audit WHERE cell_id=? AND kind='SIGNED_OUT' AND reason=? LIMIT 1")) {
        q.setObject(1, cell);
        q.setString(2, sessionId);
        try (var r = q.executeQuery()) { open = !r.next(); }
      }
      open = open && now.isBefore(signedInAt.plus(Duration.ofHours(hours)));
      try (var q = c.prepareStatement("SELECT admin_locked,sessions_valid_after FROM medicuria_signin.credentials WHERE cell_id=? AND user_ref=?")) {
        q.setObject(1, cell);
        q.setObject(2, userRef);
        try (var r = q.executeQuery()) {
          if (r.next()) {
            known = true;
            Timestamp after = r.getTimestamp(2);
            allowed = open && !r.getBoolean(1) && (after == null || !signedInAt.isBefore(after.toInstant()));
          } else allowed = open;
        }
      }
    }
    return new SessionCheck(allowed && !barred(cell, userRef), known, hours);
  }

  /** The person signed out of one session: an audit row that also stops its renewal. A repeated call adds nothing. */
  public void endSession(UUID cell, UUID userRef, String sessionId, Instant now) throws Exception {
    try (var c = tx()) {
      try (var q = c.prepareStatement("INSERT INTO medicuria_signin.audit(cell_id,staff_id,kind,reason,occurred_at) "
          + "SELECT ?,(SELECT staff_id FROM medicuria_signin.credentials WHERE cell_id=? AND user_ref=?),'SIGNED_OUT',?,? "
          + "WHERE NOT EXISTS(SELECT 1 FROM medicuria_signin.audit WHERE cell_id=? AND kind='SIGNED_OUT' AND reason=?)")) {
        q.setObject(1, cell); q.setObject(2, cell); q.setObject(3, userRef); q.setString(4, sessionId); q.setTimestamp(5, Timestamp.from(now));
        q.setObject(6, cell); q.setString(7, sessionId);
        q.executeUpdate();
      }
      c.commit();
    }
  }

  /** A job account was opened with one click (no staff ID, password or PIN): one audit row per session, naming the person. A repeated call adds nothing. */
  public void oneClickSignIn(UUID cell, UUID userRef, String sessionId, Instant now) throws Exception { oneClickSignIn(cell, userRef, sessionId, null, null, now); }
  /** The same, opened by a reviewer from their own sign-in: the row stands under the reviewer and names the account; one row for each opening id. */
  public void oneClickSignIn(UUID cell, UUID userRef, String sessionId, UUID openedBy, String openingId, Instant now) throws Exception {
    try (var c = tx()) {
      try (var q = c.prepareStatement("INSERT INTO medicuria_signin.audit(cell_id,staff_id,kind,actor_id,reason,occurred_at) "
          + "SELECT ?,(SELECT staff_id FROM medicuria_signin.credentials WHERE cell_id=? AND user_ref=?),'SIGNIN_GRANTED',?,?,? "
          + "WHERE NOT EXISTS(SELECT 1 FROM medicuria_signin.audit WHERE cell_id=? AND kind='SIGNIN_GRANTED' AND actor_id=? AND reason=?)")) {
        String reason = "one click " + sessionId + (openedBy == null ? "" : " account " + userRef + " opening " + openingId);
        UUID actor = openedBy == null ? userRef : openedBy;
        q.setObject(1, cell); q.setObject(2, cell); q.setObject(3, userRef); q.setObject(4, actor); q.setString(5, reason); q.setTimestamp(6, Timestamp.from(now));
        q.setObject(7, cell); q.setObject(8, actor); q.setString(9, reason);
        q.executeUpdate();
      }
      c.commit();
    }
  }

  /** One sign-in attempt in the person's history (V430). */
  public record SignInEvent(Instant at, boolean succeeded, String device, String address) {}

  /**
   * Records one sign-in attempt on a known account (V430), in its own transaction. A typed staff ID with no account records nothing
   * (nobody to show it to). Returns false when nothing was recorded; a failure here never blocks the sign-in itself (the caller ignores it).
   */
  public boolean recordSignInEvent(UUID cell, UUID userRef, String typedStaffId, boolean succeeded, String device, String address, Instant at) throws Exception {
    return recordSignInEvent(cell, userRef, typedStaffId, succeeded, device, address, null, at);
  }
  /** V431: the same, with the SHA-256 of the device id cookie (null when the browser sent none). */
  public boolean recordSignInEvent(UUID cell, UUID userRef, String typedStaffId, boolean succeeded, String device, String address, String deviceHash, Instant at) throws Exception {
    try (var c = db.open()) {
      UUID ref = userRef;
      var typed = typedStaffId == null ? java.util.Optional.<String>empty() : accountId(cell, typedStaffId);
      if (ref == null && typed.isPresent()) {
        try (var q = c.prepareStatement("SELECT user_ref FROM medicuria_signin.credentials WHERE cell_id=? AND staff_id=?")) {
          q.setObject(1, cell);
          q.setString(2, typed.get());
          try (var r = q.executeQuery()) { if (r.next()) ref = r.getObject(1, UUID.class); }
        }
      }
      if (ref == null) return false;
      update(c, "INSERT INTO medicuria_signin.sign_in_events(event_id,cell_id,user_ref,occurred_at,succeeded,device_label,client_address,device_hash) VALUES (?,?,?,?,?,?,?,?)",
          UUID.randomUUID(), cell, ref, Timestamp.from(at), succeeded, device, address, deviceHash);
      return true;
    }
  }

  // ---- V431 device blocks ------------------------------------------------------------------------------------------------------

  /** Whether the latest block event of this device is a BLOCK. A device with no id (null) is never blocked. */
  public boolean deviceBlocked(UUID cell, String deviceHash) throws Exception {
    if (deviceHash == null) return false;
    try (var c = db.open(); var q = c.prepareStatement("SELECT kind FROM medicuria_signin.device_block_events WHERE cell_id=? AND device_hash=? "
        + "ORDER BY occurred_at DESC,event_id LIMIT 1")) {
      q.setObject(1, cell); q.setString(2, deviceHash);
      try (var r = q.executeQuery()) { return r.next() && "BLOCK".equals(r.getString(1)); }
    }
  }

  /** A sign-in refused because its device is blocked: audited, never says why to the person. */
  public void auditBlockedDevice(UUID cell, String typedStaffId, Instant now) throws Exception {
    try (var c = tx()) {
      String staff = typedStaffId == null ? null : accountId(cell, typedStaffId).orElse(null);
      String known = null;
      if (staff != null) try (var q = c.prepareStatement("SELECT staff_id FROM medicuria_signin.credentials WHERE cell_id=? AND staff_id=?")) {
        q.setObject(1, cell); q.setString(2, staff);
        try (var r = q.executeQuery()) { if (r.next()) known = r.getString(1); }
      }
      audit(c, cell, known, "DEVICE_BLOCKED_REFUSED", null, null, null, now);
      c.commit();
    }
  }

  public enum BlockResult { DONE, REPLAYED, NO_DEVICE, SELF_FORBIDDEN, INVALID_TRANSITION }

  /**
   * Blocks (BLOCK) or unblocks (UNBLOCK) a device. The device is the one given, or else the device of the owner's latest successful sign-in.
   * One transaction: the event, its audit row and, for a block, the owner's sessions ended (V405 stamp). Same command id again: REPLAYED.
   * Nobody blocks or unblocks their own device (also a table check).
   */
  public BlockResult blockDevice(UUID cell, UUID owner, String deviceHash, String kind, String reason, UUID actor, UUID command, Instant now) throws Exception {
    if (!"BLOCK".equals(kind) && !"UNBLOCK".equals(kind)) throw new IllegalArgumentException("kind");
    if (owner != null && owner.equals(actor)) return BlockResult.SELF_FORBIDDEN;
    try (var c = tx()) {
      try (var q = c.prepareStatement("SELECT 1 FROM medicuria_signin.device_block_events WHERE cell_id=? AND actor_ref=? AND command_id=?")) {
        q.setObject(1, cell); q.setObject(2, actor); q.setObject(3, command);
        try (var r = q.executeQuery()) { if (r.next()) return BlockResult.REPLAYED; }
      }
      String hash = deviceHash;
      if (hash == null && owner != null) try (var q = c.prepareStatement("SELECT device_hash FROM medicuria_signin.sign_in_events WHERE cell_id=? AND user_ref=? "
          + "AND succeeded AND device_hash IS NOT NULL ORDER BY occurred_at DESC,event_id LIMIT 1")) {
        q.setObject(1, cell); q.setObject(2, owner);
        try (var r = q.executeQuery()) { if (r.next()) hash = r.getString(1); }
      }
      if (hash == null) return BlockResult.NO_DEVICE;
      try (var q = c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,0))")) { q.setString(1, "signin-device:" + cell + ":" + hash); q.executeQuery().close(); }
      String last = null;
      try (var q = c.prepareStatement("SELECT kind FROM medicuria_signin.device_block_events WHERE cell_id=? AND device_hash=? ORDER BY occurred_at DESC,event_id LIMIT 1")) {
        q.setObject(1, cell); q.setString(2, hash);
        try (var r = q.executeQuery()) { if (r.next()) last = r.getString(1); }
      }
      if ("BLOCK".equals(kind) == "BLOCK".equals(last)) return BlockResult.INVALID_TRANSITION;
      update(c, "INSERT INTO medicuria_signin.device_block_events(event_id,cell_id,device_hash,owner_ref,kind,reason,actor_ref,command_id,occurred_at) VALUES (?,?,?,?,?,?,?,?,?)",
          UUID.randomUUID(), cell, hash, owner, kind, reason.strip(), actor, command, Timestamp.from(now));
      Row row = owner == null ? null : lockRowByUserRef(c, cell, owner);
      if ("BLOCK".equals(kind) && row != null)
        update(c, "UPDATE medicuria_signin.credentials SET sessions_valid_after=? WHERE cell_id=? AND staff_id=?", Timestamp.from(now), cell, row.staffId);
      audit(c, cell, row == null ? null : row.staffId, "BLOCK".equals(kind) ? "DEVICE_BLOCKED" : "DEVICE_UNBLOCKED", null, actor, reason.strip(), now);
      c.commit();
      return BlockResult.DONE;
    }
  }

  /** The staff ID of the person's sign-in here; empty when they have none. */
  public java.util.Optional<String> staffIdOf(UUID cell, UUID userRef) throws Exception {
    try (var c = db.open(); var q = c.prepareStatement("SELECT staff_id FROM medicuria_signin.credentials WHERE cell_id=? AND user_ref=?")) {
      q.setObject(1, cell);
      q.setObject(2, userRef);
      try (var r = q.executeQuery()) { return r.next() ? java.util.Optional.of(r.getString(1)) : java.util.Optional.empty(); }
    }
  }

  /** The person's own last sign-in attempts, newest first (at most 30). */
  public java.util.List<SignInEvent> signInEvents(UUID cell, UUID userRef) throws Exception {
    try (var c = db.open(); var q = c.prepareStatement(
        "SELECT occurred_at,succeeded,device_label,client_address FROM medicuria_signin.sign_in_events WHERE cell_id=? AND user_ref=? ORDER BY occurred_at DESC,event_id LIMIT 30")) {
      q.setObject(1, cell);
      q.setObject(2, userRef);
      var out = new java.util.ArrayList<SignInEvent>();
      try (var r = q.executeQuery()) {
        while (r.next()) out.add(new SignInEvent(r.getTimestamp(1).toInstant(), r.getBoolean(2), r.getString(3), r.getString(4)));
      }
      return out;
    }
  }

  /** A short device label from a browser string: browser and system only, never the full string. */
  public static String deviceLabel(String userAgent) {
    String ua = userAgent == null ? "" : userAgent;
    String browser = ua.contains("Edg/") ? "Edge" : ua.contains("OPR/") ? "Opera" : ua.contains("Firefox/") ? "Firefox"
        : ua.contains("Chrome/") ? "Chrome" : ua.contains("Safari/") ? "Safari" : "Browser";
    String system = ua.contains("Android") ? "Android" : ua.contains("iPhone") || ua.contains("iPad") ? "iOS" : ua.contains("Windows") ? "Windows"
        : ua.contains("Mac OS") ? "macOS" : ua.contains("Linux") ? "Linux" : "unknown system";
    return browser + " on " + system;
  }

  // ---- one-time password of a new staff account (V435) ------------------------------------------------------------------------

  /** The value is in this answer only; the database holds its hash. */
  public record OneTimePassword(String value, Instant expiresAt) {}
  /** Why no one-time password was issued: already_issued (this command id), already_active (own password set) or staff_id_taken. */
  public static final class NotIssued extends Exception {
    public NotIssued(String code) { super(code, null, false, false); }
  }

  /**
   * Issues the one-time password of an approved account, or a new one when it was lost or has expired. The caller has checked, in the identity
   * database, that the issuer may do it and that the account is approved. The first issue creates the sign-in account; the next ones replace
   * the hash, so an earlier value stops working, and clear a lock that wrong attempts left. Refused once the person has set their own
   * password: recovery is another path. The hash, the issue record and the audit row (without the value) commit together. A repeated command
   * id is refused, because the value cannot be shown again.
   */
  public OneTimePassword issueOneTimePassword(UUID cell, String staffId, UUID userRef, boolean passwordOnly, UUID issuer, UUID command, Instant now) throws Exception {
    return issueOneTimePassword(cell, staffId, userRef, passwordOnly, issuer, command, null, now);
  }
  /**
   * With a reason, also for a person who already has their own password and cannot get in: their password and PIN stop working, a lock is
   * lifted, their sessions end, and they choose new ones at the next sign-in. The audit row holds the reason.
   */
  public OneTimePassword issueOneTimePassword(UUID cell, String staffId, UUID userRef, boolean passwordOnly, UUID issuer, UUID command, String resetReason, Instant now) throws Exception {
    if (resetReason != null) requireReason(resetReason);
    if (!StaffId.isValid(staffId)) throw new IllegalArgumentException("not a generated staff ID");
    if (userRef.equals(issuer)) throw new IllegalArgumentException("nobody issues a one-time password to themselves");
    char[] value = new char[14];
    for (int i = 0; i < value.length; i++) value[i] = CODE_ALPHABET.charAt(random.nextInt(CODE_ALPHABET.length()));
    String shown = new String(value), hash;
    try { hash = hasher.hash(value); } finally { wipe(value); }
    try (var c = tx()) {
      // One issue at a time for a command and for a person.
      for (String key : new String[] {"command:" + command, "person:" + userRef})
        try (var q = c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,0))")) { q.setString(1, "one-time-password:" + key); q.executeQuery().close(); }
      try (var q = c.prepareStatement("SELECT 1 FROM medicuria_signin.one_time_password_issues WHERE cell_id=? AND command_id=?")) {
        q.setObject(1, cell); q.setObject(2, command);
        try (var r = q.executeQuery()) { if (r.next()) throw new NotIssued("already_issued"); }
      }
      settings(c, cell);
      Instant expires;
      try (var q = c.prepareStatement("SELECT one_time_password_hours FROM medicuria_signin.settings WHERE cell_id=?")) {
        q.setObject(1, cell);
        try (var r = q.executeQuery()) { r.next(); expires = now.plus(Duration.ofHours(r.getInt(1))); }
      }
      Row row = lockRowByUserRef(c, cell, userRef);
      if (row == null) {
        if (lockRow(c, cell, staffId) != null) throw new NotIssued("staff_id_taken");
        update(c, "INSERT INTO medicuria_signin.credentials(cell_id,staff_id,user_ref,password_hash,must_set_password,pin_hash,must_set_pin,created_by,password_only,one_time_password_expires_at) VALUES (?,?,?,?,true,NULL,true,?,?,?)",
            cell, staffId, userRef, hash, issuer, passwordOnly, Timestamp.from(expires));
        audit(c, cell, staffId, "ACCOUNT_CREATED", null, issuer, null, now);
      } else {
        if (!row.staffId.equals(staffId)) throw new NotIssued("staff_id_taken");
        if (!row.mustSetPassword && resetReason == null) throw new NotIssued("already_active");
        update(c, "UPDATE medicuria_signin.credentials SET password_hash=?,one_time_password_expires_at=?,password_only=?,updated_at=clock_timestamp() WHERE cell_id=? AND staff_id=?",
            hash, Timestamp.from(expires), passwordOnly, cell, staffId);
        if (!row.mustSetPassword) update(c, "UPDATE medicuria_signin.credentials SET must_set_password=true,pin_hash=NULL,must_set_pin=true,sessions_valid_after=? WHERE cell_id=? AND staff_id=?",
            Timestamp.from(now), cell, staffId);
        if (row.adminLocked) audit(c, cell, staffId, "ACCOUNT_UNLOCKED", null, issuer, resetReason, now);
        saveState(c, cell, staffId, SignInLimiter.State.FRESH);
      }
      update(c, "INSERT INTO medicuria_signin.one_time_password_issues(cell_id,command_id,staff_id,issued_by,issued_at,expires_at) VALUES (?,?,?,?,?,?)",
          cell, command, staffId, issuer, Timestamp.from(now), Timestamp.from(expires));
      audit(c, cell, staffId, "ONE_TIME_PASSWORD_ISSUED", null, issuer, resetReason == null ? null : resetReason.strip(), now);
      c.commit();
      return new OneTimePassword(shown, expires);
    }
  }

  /** The staff ID each of these people signs in with; a person without credentials is left out. */
  public java.util.Map<UUID, String> staffIds(UUID cell, java.util.Collection<UUID> people) throws Exception {
    var out = new java.util.HashMap<UUID, String>();
    if (people.isEmpty()) return out;
    try (var c = db.open(); var q = c.prepareStatement("SELECT user_ref,staff_id FROM medicuria_signin.credentials WHERE cell_id=? AND user_ref=ANY(?)")) {
      q.setObject(1, cell);
      q.setArray(2, c.createArrayOf("uuid", people.toArray()));
      try (var r = q.executeQuery()) { while (r.next()) out.put(r.getObject(1, UUID.class), r.getString(2)); }
    }
    return out;
  }
  /** The sign-in half of an account's state, by person: is their own password set, and until when does the one-time password work, and does a lock refuse them. */
  public record FirstSignIn(boolean ownPasswordSet, Instant oneTimePasswordExpiresAt, boolean locked) {
    public FirstSignIn(boolean ownPasswordSet, Instant oneTimePasswordExpiresAt) { this(ownPasswordSet, oneTimePasswordExpiresAt, false); }
  }
  public java.util.Map<UUID, FirstSignIn> firstSignIns(UUID cell, java.util.Collection<UUID> people) throws Exception {
    var out = new java.util.HashMap<UUID, FirstSignIn>();
    if (people.isEmpty()) return out;
    try (var c = db.open(); var q = c.prepareStatement("SELECT user_ref,must_set_password,one_time_password_expires_at,admin_locked FROM medicuria_signin.credentials WHERE cell_id=? AND user_ref=ANY(?)")) {
      q.setObject(1, cell);
      q.setArray(2, c.createArrayOf("uuid", people.toArray()));
      try (var r = q.executeQuery()) {
        while (r.next()) {
          Timestamp t = r.getTimestamp(3);
          out.put(r.getObject(1, UUID.class), new FirstSignIn(!r.getBoolean(2), t == null ? null : t.toInstant(), r.getBoolean(4)));
        }
      }
    }
    return out;
  }

  /** Hospital setting identity.staff_account_id_prefix: for an account added without a staff ID from HR. */
  public String accountIdPrefix(UUID cell) throws Exception {
    try (var c = db.open(); var q = c.prepareStatement("SELECT staff_account_id_prefix FROM medicuria_signin.settings WHERE cell_id=?")) {
      q.setObject(1, cell);
      try (var r = q.executeQuery()) { if (!r.next()) throw new SignInSettingsMissing(); return r.getString(1); }
    }
  }
  /** The hospital's default language (fr or en), for messages written by the service itself. */
  public String defaultLanguage(UUID cell) throws Exception {
    try (var c = db.open(); var q = c.prepareStatement("SELECT default_language FROM medicuria_signin.admin_settings WHERE cell_id=?")) {
      q.setObject(1, cell);
      try (var r = q.executeQuery()) { return r.next() ? r.getString(1) : "fr"; }
    }
  }
  /** Hospital time zone (V434), for the times written in a message. */
  public String timeZone(UUID cell) throws Exception {
    try (var c = db.open(); var q = c.prepareStatement("SELECT time_zone FROM medicuria_signin.admin_settings WHERE cell_id=?")) {
      q.setObject(1, cell);
      try (var r = q.executeQuery()) { return r.next() ? r.getString(1) : "Africa/Douala"; }
    }
  }
  /** The approved length of an emergency access (minutes) and time between two reviews of all access (months); the column defaults without a row. */
  int[] accessValues(UUID cell) throws Exception {
    try (var c = db.open(); var q = c.prepareStatement("SELECT emergency_access_minutes,access_review_months FROM medicuria_signin.admin_settings WHERE cell_id=?")) {
      q.setObject(1, cell);
      try (var r = q.executeQuery()) { return r.next() ? new int[] {r.getInt(1), r.getInt(2)} : new int[] {30, 6}; }
    }
  }
  /** Hospital setting m33.staff.accountApprover (V436): who approves a new staff account or an added job. Stamped on the request. */
  public String accountApprover(UUID cell) throws Exception {
    try (var c = db.open(); var q = c.prepareStatement("SELECT staff_account_approver FROM medicuria_signin.settings WHERE cell_id=?")) {
      q.setObject(1, cell);
      try (var r = q.executeQuery()) { if (!r.next()) throw new SignInSettingsMissing(); return r.getString(1); }
    }
  }
  /** True when a sign-in account already uses this staff ID. */
  public boolean staffIdUsed(UUID cell, String staffId) throws Exception {
    return exists("SELECT 1 FROM medicuria_signin.credentials WHERE cell_id=? AND staff_id=?", cell, staffId);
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
      int failures, boolean adminLocked, boolean passwordOnly, Instant oneTimePasswordExpiresAt) {
    /** A one-time password handed over by an administrator has an end (V435); earlier accounts have none. It no longer matters once the person set their own. */
    boolean oneTimePasswordExpired(Instant now) { return mustSetPassword && oneTimePasswordExpiresAt != null && !now.isBefore(oneTimePasswordExpiresAt); }
    SignInLimiter.State state() { return new SignInLimiter.State(failures, adminLocked); }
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
        if (!r.next()) throw new SignInSettingsMissing();
        return new Settings(r.getInt(1), r.getInt(2), r.getInt(3), r.getInt(4), r.getBoolean(5), r.getInt(6), r.getInt(7));
      }
    }
  }

  private static final String ROW_COLUMNS = "SELECT staff_id,user_ref,password_hash,must_set_password,pin_hash,must_set_pin,failures,admin_locked,password_only,one_time_password_expires_at FROM medicuria_signin.credentials ";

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
      Timestamp otpEnd = r.getTimestamp(10);
      return new Row(r.getString(1), r.getObject(2, UUID.class), r.getString(3), r.getBoolean(4), r.getString(5), r.getBoolean(6), r.getInt(7),
          r.getBoolean(8), r.getBoolean(9), otpEnd == null ? null : otpEnd.toInstant());
    }
  }

  private static void saveState(Connection c, UUID cell, String staffId, SignInLimiter.State s) throws SQLException {
    update(c, "UPDATE medicuria_signin.credentials SET failures=?,admin_locked=?,updated_at=clock_timestamp() WHERE cell_id=? AND staff_id=?",
        s.failures(), s.adminLocked(), cell, staffId);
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
