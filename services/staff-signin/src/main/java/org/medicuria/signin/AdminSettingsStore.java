package org.medicuria.signin;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;

/**
 * The drawing-15 Settings page store (V434): read the values in force, propose a change with a reason, and a second person approves or
 * refuses it; the page lists the changes.
 *
 * <p>Keys are the drawing's row keys. Three are the sign-in values already kept in medicuria_signin.settings: lock (screen locks after so many
 * idle minutes, idle_lock_minutes), try (wrong recovery codes before a code is closed, lock_after) and len (PIN length). Three more sign-in values rule
 * the adding of staff (V435, V436): otp (hours a one-time password works), pfx (letters before a staff ID given here) and appr (who approves a
 * new account: HUMAN_RESOURCES or SECOND_ADMINISTRATOR). hrs (V438) is the longest sign-in in hours. The others are in
 * medicuria_signin.admin_settings: ema (minutes an emergency access lasts) and rev (months between two reviews of all access), which
 * AdministrationSettingsSync copies to the identity database where they act, lang (default language) and tz (time zone).
 *
 * <p>Six values were stored and in force but had no way to be changed: unl (wrong PINs at the lock screen, V004), rcm, rcs and rci (minutes a
 * recovery code works, and whether a supervisor or the IT desk may issue one, V005), epr (the PIN is asked again before emergency access,
 * V432) and sp (a settings change needs a second person, V434). sp follows itself: while it is on, a second person approves switching it off.
 *
 * <p>drv (V442): the hospital director may review emergency accesses, never their own. On by default (V447); switching it off always takes two people. Copied to the identity database, where it acts.
 *
 * <p>erjobs (V447): the leadership jobs whose holders review emergency accesses; changing it always takes two people. Copied to the identity
 * database, where it acts (emergency_access_reviewers_v1.sql).
 *
 * <p>V445: tpm (sign-in tries a minute from one network address, never under 20), ejobs (jobs that may ask for emergency access) and erh (hours to review
 * one). While nobody has chosen, tpm is the number the server was installed with; the other two are first read from the identity database, where they act.
 *
 * <p>wit (V444): jobs that may witness a controlled medicine at the pharmacy. While nobody has chosen, the installed list applies. Only jobs of registered
 * staff, or named by the installation, are taken, and never none.
 *
 * <p>Three more rows of the page belong to other services, and the page reads and changes them there, so each value exists once: bk (the
 * nightly backup) and keep (days a backup is kept) in reliability-core, off (longest offline work) in offline-sync-core. Their old columns here
 * are kept and act on nothing. A change of them that was waiting for its second person can still be decided.
 *
 * <p>Every write is one transaction: the proposal or decision row, the values (on approval), the settings history row and the audit row
 * commit together or not at all. The database refuses an approval by the proposer unless the hospital allowed one person (V434 trigger).
 */
final class AdminSettingsStore {
  /** The drawing's keys, in the drawing's order. */
  static final List<String> KEYS = List.of("lock", "try", "len", "ema", "rev", "lang", "tz", "otp", "pfx", "appr", "hrs", "unl", "rcm", "rcs", "rci", "epr", "sp", "drv", "tpm", "ejobs", "erh", "wit", "erjobs");
  private static final Set<String> SIGNIN_KEYS = Set.of("lock", "try", "len", "otp", "pfx", "appr", "hrs", "unl", "rcm", "rcs", "rci", "epr");
  private static final Set<String> APPROVERS = Set.of("HUMAN_RESOURCES", "SECOND_ADMINISTRATOR");
  private static final Pattern PREFIX = Pattern.compile("[A-Z]{2,6}");
  private static final Pattern JOBS = Pattern.compile("JOB_[A-Z0-9_]+(,JOB_[A-Z0-9_]+)*");
  /**
   * erjobs (V447): the hospital picks who reviews emergency accesses among its leaders. Only these jobs of the job catalogue can be picked; a hospital
   * without one of them simply cannot pick it (the identity database keeps only jobs the hospital has, and never an empty list).
   */
  static final Set<String> REVIEW_LEADERS = Set.of("JOB_HOSPITAL_DIRECTOR", "JOB_MEDICAL_DIRECTOR", "JOB_PRIVACY_AUDIT_OFFICER", "JOB_WARD_MANAGER", "JOB_IT_ADMINISTRATOR");
  static final String DIRECTOR_JOB = "JOB_HOSPITAL_DIRECTOR";
  /** The lowest number of tries a minute: a whole hospital often shares one address, so a lower one would shut everybody out. */
  static final int LEAST_TRIES = 20, MOST_TRIES = 300;
  private static final Pattern TIME = Pattern.compile("([01][0-9]|2[0-3]):[0-5][0-9]");
  private static final Pattern ZONE = Pattern.compile("[A-Za-z_]+(/[A-Za-z_+-]+){1,2}");
  /** How many past changes the page shows; the answer also carries the full count so the screen never hides that there are more. */
  static final int LOG_LIMIT = 50;

  /** A refusal the screen words (error code for the HTTP answer). */
  static final class Refused extends Exception {
    final String code; final int status;
    Refused(String code, int status) { super(code, null, false, false); this.code = code; this.status = status; }
  }

  private final CredentialStore.Connections db;
  AdminSettingsStore(CredentialStore.Connections db) { this.db = Objects.requireNonNull(db); }

  /**
   * Checks one proposed value and returns it in its stored form, or throws invalid_value. The ranges are the database's own CHECKs
   * (V001, V004, V434, V435, V436, V438), so a value the page accepts is never refused later by the table.
   */
  static String check(String key, String raw) throws Refused {
    String v = raw == null ? "" : raw.strip();
    try {
      switch (key) {
        case "lock" -> range(v, 1, 600);
        case "try" -> range(v, 1, 20);
        case "len" -> range(v, 6, 8);
        case "ema" -> range(v, 5, 1440);
        case "rev" -> range(v, 1, 24);
        case "keep" -> range(v, 1, 3650);
        case "off" -> range(v, 1, 720);
        case "otp" -> range(v, 1, 336);
        case "hrs" -> range(v, 1, 24);
        case "unl" -> range(v, 1, 10);
        case "rcm" -> range(v, 5, 60);
        case "rcs", "rci", "epr", "sp", "drv" -> { if (!v.equals("true") && !v.equals("false")) throw new Refused("invalid_value", 422); }
        case "tpm" -> range(v, LEAST_TRIES, MOST_TRIES);
        case "erh" -> range(v, 1, 720);
        case "ejobs" -> {
          v = v.replaceAll("\\s*,\\s*", ",");
          if (v.length() > 1200 || !JOBS.matcher(v).matches()) throw new Refused("invalid_value", 422);
          v = String.join(",", new TreeSet<>(Arrays.asList(v.split(","))));
        }
        case "erjobs" -> {
          var jobs = new TreeSet<String>();
          for (String j : v.split(",")) if (!j.isBlank()) jobs.add(j.strip());
          if (jobs.isEmpty() || !REVIEW_LEADERS.containsAll(jobs)) throw new Refused("invalid_value", 422);
          v = String.join(",", jobs);
        }
        case "wit" -> {
          var jobs = new TreeSet<String>();
          for (String j : v.split(",")) if (!j.isBlank()) jobs.add(j.strip());
          if (jobs.isEmpty() || !WitnessJobs.allowed().containsAll(jobs)) throw new Refused("invalid_value", 422);
          v = String.join(",", jobs);
        }
        case "pfx" -> { if (!PREFIX.matcher(v).matches()) throw new Refused("invalid_value", 422); }
        case "appr" -> { if (!APPROVERS.contains(v)) throw new Refused("invalid_value", 422); }
        case "bk" -> { if (!TIME.matcher(v).matches()) throw new Refused("invalid_value", 422); }
        case "lang" -> { if (!v.equals("fr") && !v.equals("en")) throw new Refused("invalid_value", 422); }
        case "tz" -> { if (!ZONE.matcher(v).matches() || v.length() > 64 || !java.time.ZoneId.getAvailableZoneIds().contains(v)) throw new Refused("invalid_value", 422); }
        default -> throw new Refused("invalid_request", 400);
      }
    } catch (NumberFormatException e) { throw new Refused("invalid_value", 422); }
    return v;
  }
  private static void range(String v, int lo, int hi) throws Refused {
    int n = Integer.parseInt(v);
    if (n < lo || n > hi) throw new Refused("invalid_value", 422);
  }

  /** The values in force, by drawing key, as strings. Missing admin_settings row: the install defaults (the V434 column defaults). */
  Map<String, String> values(Connection c, UUID cell, boolean lock) throws SQLException {
    Map<String, String> m = new LinkedHashMap<>();
    try (var q = c.prepareStatement("SELECT idle_lock_minutes,lock_after,pin_length,one_time_password_hours,staff_account_id_prefix,staff_account_approver,session_max_hours,"
        + "screen_unlock_tries,recovery_code_minutes,recovery_supervisor_issues,recovery_it_desk_issues,emergency_access_pin_recheck "
        + "FROM medicuria_signin.settings WHERE cell_id=?" + (lock ? " FOR UPDATE" : ""))) {
      q.setObject(1, cell);
      try (var r = q.executeQuery()) {
        if (r.next()) { m.put("lock", r.getString(1)); m.put("try", r.getString(2)); m.put("len", r.getString(3));
          m.put("otp", r.getString(4)); m.put("pfx", r.getString(5)); m.put("appr", r.getString(6)); m.put("hrs", r.getString(7));
          m.put("unl", r.getString(8)); m.put("rcm", r.getString(9)); m.put("rcs", String.valueOf(r.getBoolean(10)));
          m.put("rci", String.valueOf(r.getBoolean(11))); m.put("epr", String.valueOf(r.getBoolean(12))); }
      }
    }
    // The admin row is made with its defaults the first time it is read inside a write, so the lock below always has a row to hold.
    if (lock) exec(c, "INSERT INTO medicuria_signin.admin_settings(cell_id) VALUES (?) ON CONFLICT(cell_id) DO NOTHING", cell);
    try (var q = c.prepareStatement("SELECT emergency_access_minutes,access_review_months,to_char(backup_time,'HH24:MI'),backup_keep_days,offline_hours,"
        + "default_language,time_zone,second_person_required FROM medicuria_signin.admin_settings WHERE cell_id=?" + (lock ? " FOR UPDATE" : ""))) {
      q.setObject(1, cell);
      try (var r = q.executeQuery()) {
        if (r.next()) {
          m.put("ema", r.getString(1)); m.put("rev", r.getString(2)); m.put("bk", r.getString(3)); m.put("keep", r.getString(4));
          m.put("off", r.getString(5)); m.put("lang", r.getString(6)); m.put("tz", r.getString(7)); m.put("_secondPerson", String.valueOf(r.getBoolean(8)));
        } else {
          m.put("ema", "30"); m.put("rev", "6"); m.put("bk", "02:00"); m.put("keep", "30"); m.put("off", "24"); m.put("lang", "fr");
          m.put("tz", "Africa/Douala"); m.put("_secondPerson", "true");
        }
        m.put("sp", m.get("_secondPerson"));
        String director = directorReviews(c, cell);
        if (director != null) m.put("drv", director);
        String reviewers = reviewJobs(c, cell);
        if (reviewers != null) {
          m.put("erjobs", reviewers);
          // Once the hospital has its list, the earlier switch only says whether the director is in it.
          if (director != null) m.put("drv", String.valueOf(Arrays.asList(reviewers.split(",")).contains(DIRECTOR_JOB)));
        }
        String witnesses = witnessJobs(c, cell);
        if (witnesses != null) m.put("wit", witnesses);
        for (var e : installedOnce(c, cell).entrySet()) if (e.getValue() != null) m.put(e.getKey(), e.getValue());
      }
    }
    return m;
  }

  /** The witness jobs in force: the hospital's choice, else the installed list. Null on a sign-in database without V444, where the setting is neither shown nor taken. */
  private static String witnessJobs(Connection c, UUID cell) throws SQLException {
    try (var q = c.prepareStatement("SELECT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='medicuria_signin.admin_settings'::regclass AND attname='pharmacy_witness_jobs' AND NOT attisdropped),"
        + "(SELECT to_jsonb(s)->>'pharmacy_witness_jobs' FROM medicuria_signin.admin_settings s WHERE cell_id=?)")) {
      q.setObject(1, cell);
      try (var r = q.executeQuery()) { return r.next() && r.getBoolean(1) ? r.getString(2) != null ? r.getString(2) : WitnessJobs.installed() : null; }
    }
  }
  String witnessJobs(UUID cell) throws Exception { try (Connection c = db.open()) { return witnessJobs(c, cell); } }
  /** The values of V445 by key; none on a sign-in database without it. ejobs and erh are null until they were read from the identity database once. */
  private static Map<String, String> installedOnce(Connection c, UUID cell) throws SQLException {
    Map<String, String> m = new LinkedHashMap<>();
    try (var q = c.prepareStatement("SELECT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='medicuria_signin.admin_settings'::regclass AND attname='sign_in_tries_per_minute' AND NOT attisdropped),"
        + "x.v->>'sign_in_tries_per_minute',x.v->>'emergency_access_jobs',x.v->>'emergency_review_hours' FROM (SELECT (SELECT to_jsonb(s) FROM medicuria_signin.admin_settings s WHERE cell_id=?) AS v) x")) {
      q.setObject(1, cell);
      try (var r = q.executeQuery()) {
        if (!r.next() || !r.getBoolean(1)) return m;
        m.put("tpm", r.getString(2) != null ? r.getString(2) : System.getenv().getOrDefault("MEDICURIA_SIGNIN_ATTEMPTS_PER_MINUTE", String.valueOf(LEAST_TRIES)));
        m.put("ejobs", r.getString(3)); m.put("erh", r.getString(4));
      }
    }
    return m;
  }
  /** The sign-in tries a minute the hospital chose, or null while the installed number is in force. */
  Integer triesPerMinute(UUID cell) throws Exception {
    try (Connection c = db.open(); var q = c.prepareStatement("SELECT (to_jsonb(s)->>'sign_in_tries_per_minute')::integer FROM medicuria_signin.admin_settings s WHERE cell_id=?")) {
      q.setObject(1, cell);
      try (var r = q.executeQuery()) { return r.next() ? (Integer) r.getObject(1) : null; }
    }
  }
  /** The jobs and hours of emergency access; a null value was never chosen here. Null on a sign-in database without V445. */
  Map<String, String> emergencyAccess(UUID cell) throws Exception {
    try (Connection c = db.open()) { var m = installedOnce(c, cell); return m.containsKey("tpm") ? m : null; }
  }
  /** Keeps what the identity database already had, only where nobody has chosen yet. It is no change of a value, so it makes no proposal. */
  void keepInstalledEmergencyAccess(UUID cell, String jobs, int hours) throws Exception {
    try (Connection c = db.open()) {
      exec(c, "INSERT INTO medicuria_signin.admin_settings(cell_id) VALUES (?) ON CONFLICT(cell_id) DO NOTHING", cell);
      exec(c, "UPDATE medicuria_signin.admin_settings SET emergency_access_jobs=COALESCE(emergency_access_jobs,?),emergency_review_hours=COALESCE(emergency_review_hours,?) WHERE cell_id=?", jobs, hours, cell);
    }
  }
  /** The jobs that review emergency accesses; null until they were read from the identity database once, and on a sign-in database without V447. */
  private static String reviewJobs(Connection c, UUID cell) throws SQLException {
    try (var q = c.prepareStatement("SELECT to_jsonb(s)->>'emergency_review_jobs' FROM medicuria_signin.admin_settings s WHERE cell_id=?")) {
      q.setObject(1, cell);
      try (var r = q.executeQuery()) { return r.next() ? r.getString(1) : null; }
    }
  }
  String reviewJobs(UUID cell) throws Exception { try (Connection c = db.open()) { return reviewJobs(c, cell); } }
  /** Whether this sign-in database can hold the list (V447). */
  boolean holdsReviewJobs() throws Exception {
    try (Connection c = db.open(); var q = c.prepareStatement("SELECT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='medicuria_signin.admin_settings'::regclass AND attname='emergency_review_jobs' AND NOT attisdropped)");
        var r = q.executeQuery()) { r.next(); return r.getBoolean(1); }
  }
  /** Keeps what the identity database already had, only where nobody has chosen yet. It is no change of a value, so it makes no proposal. */
  void keepInstalledReviewJobs(UUID cell, String jobs) throws Exception {
    try (Connection c = db.open()) {
      exec(c, "INSERT INTO medicuria_signin.admin_settings(cell_id) VALUES (?) ON CONFLICT(cell_id) DO NOTHING", cell);
      exec(c, "UPDATE medicuria_signin.admin_settings SET emergency_review_jobs=COALESCE(emergency_review_jobs,?) WHERE cell_id=?", jobs, cell);
    }
  }
  /** "true" or "false"; null on a sign-in database without V442, where the setting is neither shown nor taken. A hospital without a row yet has the
   * starting value of V447, on: every emergency access must have somebody who can review it. */
  private static String directorReviews(Connection c, UUID cell) throws SQLException {
    try (var q = c.prepareStatement("SELECT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='medicuria_signin.admin_settings'::regclass AND attname='director_reviews_emergency' AND NOT attisdropped),"
        + "(SELECT (to_jsonb(s)->>'director_reviews_emergency')::boolean FROM medicuria_signin.admin_settings s WHERE cell_id=?)")) {
      q.setObject(1, cell);
      try (var r = q.executeQuery()) { r.next(); return r.getBoolean(1) ? String.valueOf(r.getObject(2) == null || r.getBoolean(2)) : null; }
    }
  }
  /** Whether the hospital director may review emergency accesses; true until two administrators switch it off (V447). */
  boolean directorReviews(UUID cell) throws Exception {
    try (Connection c = db.open()) { return "true".equals(directorReviews(c, cell)); }
  }

  /** What a proposal would set this value to; null when it does not change it, or is not there. A proposal is never changed afterwards. */
  String proposedValue(UUID cell, UUID proposal, String key) throws Exception {
    try (Connection c = db.open(); var q = c.prepareStatement("SELECT changes->?->>'to' FROM medicuria_signin.settings_proposals WHERE cell_id=? AND proposal_id=?")) {
      q.setString(1, key); q.setObject(2, cell); q.setObject(3, proposal);
      try (var r = q.executeQuery()) { return r.next() ? r.getString(1) : null; }
    }
  }

  /** What the page reads: values, the change waiting (if any), the recent changes and their total count. */
  Map<String, Object> read(UUID cell) throws Exception {
    try (Connection c = db.open()) {
      c.setReadOnly(true);
      var v = values(c, cell, false);
      Map<String, Object> out = new LinkedHashMap<>();
      Map<String, String> shown = new LinkedHashMap<>();
      for (String k : KEYS) if (v.containsKey(k)) shown.put(k, v.get(k));
      out.put("values", shown);
      out.put("secondPersonRequired", Boolean.parseBoolean(v.get("_secondPerson")));
      out.put("pending", pending(c, cell));
      List<Map<String, Object>> log = new ArrayList<>();
      try (var q = c.prepareStatement("SELECT p.proposal_id,p.proposed_by,p.changes::text,p.reason,p.proposed_at,d.decided_by,d.approved,d.note,d.decided_at "
          + "FROM medicuria_signin.settings_proposals p LEFT JOIN medicuria_signin.settings_decisions d ON d.proposal_id=p.proposal_id "
          + "WHERE p.cell_id=? AND d.proposal_id IS NOT NULL ORDER BY d.decided_at DESC,p.proposal_id LIMIT " + LOG_LIMIT)) {
        q.setObject(1, cell);
        try (var r = q.executeQuery()) {
          while (r.next()) {
            Map<String, Object> e = new LinkedHashMap<>();
            e.put("proposalId", r.getString(1)); e.put("proposedBy", r.getString(2)); e.put("changes", new RawJson(r.getString(3)));
            e.put("reason", r.getString(4)); e.put("proposedAt", r.getTimestamp(5).toInstant().toString());
            e.put("decidedBy", r.getString(6)); e.put("approved", r.getBoolean(7)); e.put("note", r.getString(8));
            e.put("decidedAt", r.getTimestamp(9).toInstant().toString());
            log.add(e);
          }
        }
      }
      out.put("log", log);
      try (var q = c.prepareStatement("SELECT count(*) FROM medicuria_signin.settings_decisions WHERE cell_id=?")) {
        q.setObject(1, cell);
        try (var r = q.executeQuery()) { r.next(); out.put("logTotal", r.getLong(1)); }
      }
      return out;
    }
  }

  /** The newest proposal that has no decision yet, or null. "changes" is passed on as the JSON the database keeps. */
  private static Map<String, Object> pending(Connection c, UUID cell) throws SQLException {
    try (var q = c.prepareStatement("SELECT p.proposal_id,p.proposed_by,p.changes::text,p.reason,p.proposed_at FROM medicuria_signin.settings_proposals p "
        + "WHERE p.cell_id=? AND NOT EXISTS(SELECT 1 FROM medicuria_signin.settings_decisions d WHERE d.proposal_id=p.proposal_id) "
        + "ORDER BY p.proposed_at DESC LIMIT 1")) {
      q.setObject(1, cell);
      try (var r = q.executeQuery()) {
        if (!r.next()) return null;
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("proposalId", r.getString(1)); p.put("proposedBy", r.getString(2)); p.put("changes", new RawJson(r.getString(3)));
        p.put("reason", r.getString(4)); p.put("proposedAt", r.getTimestamp(5).toInstant().toString());
        return p;
      }
    }
  }

  /** JSON already written by PostgreSQL, passed through as it is. */
  record RawJson(String text) {}

  /**
   * Proposes a change: only values that differ from those in force, a reason of 5 to 300 characters, one change waiting at a time. When the
   * hospital allows one person (second_person_required off), the proposer's change is applied at once, still as a proposal and its decision.
   * Replay of the same command id answers the earlier result.
   */
  String propose(UUID cell, UUID actor, UUID command, Map<String, String> proposed, String reason) throws Exception {
    if (reason == null || reason.strip().length() < 5 || reason.length() > 300 || reason.chars().anyMatch(ch -> ch < 32)) throw new Refused("reason_required", 422);
    try (Connection c = db.open()) {
      c.setAutoCommit(false);
      try {
        try (var q = c.prepareStatement("SELECT proposal_id FROM medicuria_signin.settings_proposals WHERE cell_id=? AND proposed_by=? AND command_id=?")) {
          q.setObject(1, cell); q.setObject(2, actor); q.setObject(3, command);
          try (var r = q.executeQuery()) { if (r.next()) { c.rollback(); return "REPLAYED"; } }
        }
        exec(c, "SELECT pg_advisory_xact_lock(hashtextextended(?,0))", "signin-admin-settings:" + cell);
        var now = values(c, cell, true);
        if (!now.containsKey("lock")) throw new Refused("signin_settings_missing", 409);
        if (pending(c, cell) != null) throw new Refused("change_waiting", 409);
        var json = new StringBuilder("{");
        Map<String, String> changed = new LinkedHashMap<>();
        for (String k : KEYS) {
          if (!proposed.containsKey(k)) continue;
          if (!now.containsKey(k)) throw new Refused("invalid_request", 400);
          String v = check(k, proposed.get(k));
          if (v.equals(now.get(k))) continue;
          changed.put(k, v);
          if (json.length() > 1) json.append(',');
          json.append(EmergencyAccessOverviewController.json(k)).append(":{\"from\":").append(EmergencyAccessOverviewController.json(now.get(k)))
              .append(",\"to\":").append(EmergencyAccessOverviewController.json(v)).append('}');
        }
        if (changed.isEmpty()) throw new Refused("nothing_changed", 422);
        requireRecoveryIssuer(changed, now);
        // The director cannot be switched off while the director is the only job that reviews: somebody must always be able to review.
        if ("false".equals(changed.get("drv")) && !changed.containsKey("erjobs") && DIRECTOR_JOB.equals(now.get("erjobs"))) throw new Refused("invalid_value", 422);
        // Switching the director's review off can leave emergency accesses without a reviewer, so it always takes a second person, whatever the hospital chose.
        boolean single = !Boolean.parseBoolean(now.get("_secondPerson")) && !"false".equals(changed.get("drv")) && !changed.containsKey("erjobs");
        UUID id = UUID.randomUUID();
        Instant at = Instant.now();
        exec(c, "INSERT INTO medicuria_signin.settings_proposals(proposal_id,cell_id,command_id,proposed_by,changes,reason,single_person_allowed,proposed_at) "
            + "VALUES (?,?,?,?,?::jsonb,?,?,?)", id, cell, command, actor, json.append('}').toString(), reason.strip(), single, Timestamp.from(at));
        audit(c, cell, "SETTINGS_PROPOSED", actor, reason.strip(), at);
        String status = "PENDING";
        if (single) { decide(c, cell, id, actor, command, true, null, at); status = "APPLIED"; }
        c.commit();
        return status;
      } catch (Exception e) { c.rollback(); throw e; }
    }
  }

  /** Second person: approve (the values take effect) or refuse. Replay of the same command id answers REPLAYED. */
  String decide(UUID cell, UUID proposal, UUID actor, UUID command, boolean approve, String note) throws Exception {
    if (note != null && (note.length() > 300 || note.chars().anyMatch(ch -> ch < 32))) throw new Refused("invalid_request", 400);
    try (Connection c = db.open()) {
      c.setAutoCommit(false);
      try {
        try (var q = c.prepareStatement("SELECT 1 FROM medicuria_signin.settings_decisions WHERE cell_id=? AND decided_by=? AND command_id=?")) {
          q.setObject(1, cell); q.setObject(2, actor); q.setObject(3, command);
          try (var r = q.executeQuery()) { if (r.next()) { c.rollback(); return "REPLAYED"; } }
        }
        exec(c, "SELECT pg_advisory_xact_lock(hashtextextended(?,0))", "signin-admin-settings:" + cell);
        String status = decide(c, cell, proposal, actor, command, approve, note, Instant.now());
        c.commit();
        return status;
      } catch (SQLException e) {
        c.rollback();
        if (String.valueOf(e.getMessage()).contains("MAKER_CHECKER_VIOLATION")) throw new Refused("maker_checker_required", 403);
        throw e;
      } catch (Exception e) { c.rollback(); throw e; }
    }
  }

  /**
   * Runs inside the caller's transaction: writes the decision and its audit row, and on approval the new values. A proposal already decided is not
   * found.
   */
  private String decide(Connection c, UUID cell, UUID proposal, UUID actor, UUID command, boolean approve, String note, Instant at) throws Exception {
    String changes;
    try (var q = c.prepareStatement("SELECT p.changes::text FROM medicuria_signin.settings_proposals p WHERE p.cell_id=? AND p.proposal_id=? "
        + "AND NOT EXISTS(SELECT 1 FROM medicuria_signin.settings_decisions d WHERE d.proposal_id=p.proposal_id)")) {
      q.setObject(1, cell); q.setObject(2, proposal);
      try (var r = q.executeQuery()) { if (!r.next()) throw new Refused("not_found", 404); changes = r.getString(1); }
    }
    // The V434 trigger refuses an approval by the proposer here, before any value changes.
    exec(c, "INSERT INTO medicuria_signin.settings_decisions(proposal_id,cell_id,command_id,decided_by,approved,note,decided_at) VALUES (?,?,?,?,?,?,?)",
        proposal, cell, command, actor, approve, note == null || note.isBlank() ? null : note.strip(), Timestamp.from(at));
    if (!approve) {
      audit(c, cell, "SETTINGS_REFUSED", actor, note == null || note.isBlank() ? "refused" : note.strip(), at);
      return "REFUSED";
    }
    var now = values(c, cell, true);
    Map<String, String> to = new LinkedHashMap<>();
    try (var q = c.prepareStatement("SELECT key, value->>'to' FROM jsonb_each(?::jsonb)")) {
      q.setString(1, changes);
      try (var r = q.executeQuery()) { while (r.next()) to.put(r.getString(1), check(r.getString(1), r.getString(2))); }
    }
    boolean signin = to.keySet().stream().anyMatch(SIGNIN_KEYS::contains);
    if (signin) {
      int idle = Integer.parseInt(to.getOrDefault("lock", now.get("lock"))), tries = Integer.parseInt(to.getOrDefault("try", now.get("try"))),
          len = Integer.parseInt(to.getOrDefault("len", now.get("len"))), hours = Integer.parseInt(to.getOrDefault("otp", now.get("otp"))),
          shift = Integer.parseInt(to.getOrDefault("hrs", now.get("hrs")));
      String prefix = to.getOrDefault("pfx", now.get("pfx")), approver = to.getOrDefault("appr", now.get("appr"));
      requireRecoveryIssuer(to, now);
      int unlock = Integer.parseInt(to.getOrDefault("unl", now.get("unl"))), codeMinutes = Integer.parseInt(to.getOrDefault("rcm", now.get("rcm")));
      boolean supervisor = Boolean.parseBoolean(to.getOrDefault("rcs", now.get("rcs"))), itDesk = Boolean.parseBoolean(to.getOrDefault("rci", now.get("rci"))),
          pinAgain = Boolean.parseBoolean(to.getOrDefault("epr", now.get("epr")));
      long version;
      // admin_lock_after acts on nothing since V439 (wrong tries pause nobody), but the V001 CHECK keeps it above lock_after: it moves along.
      try (var q = c.prepareStatement("UPDATE medicuria_signin.settings SET idle_lock_minutes=?,lock_after=?,admin_lock_after=GREATEST(admin_lock_after,?+1),pin_length=?,one_time_password_hours=?,"
          + "staff_account_id_prefix=?,staff_account_approver=?,session_max_hours=?,"
          + "screen_unlock_tries=?,recovery_code_minutes=?,recovery_supervisor_issues=?,recovery_it_desk_issues=?,emergency_access_pin_recheck=?,version=version+1,updated_by=?,updated_at=clock_timestamp() WHERE cell_id=? RETURNING version")) {
        q.setInt(1, idle); q.setInt(2, tries); q.setInt(3, tries); q.setInt(4, len); q.setInt(5, hours); q.setString(6, prefix); q.setString(7, approver);
        q.setInt(8, shift); q.setInt(9, unlock); q.setInt(10, codeMinutes); q.setBoolean(11, supervisor); q.setBoolean(12, itDesk); q.setBoolean(13, pinAgain);
        q.setObject(14, actor); q.setObject(15, cell);
        try (var r = q.executeQuery()) { if (!r.next()) throw new Refused("signin_settings_missing", 409); version = r.getLong(1); }
      }
      exec(c, "INSERT INTO medicuria_signin.settings_history(change_id,cell_id,version,value,reason,actor_id) VALUES (?,?,?,?::jsonb,?,?)",
          UUID.randomUUID(), cell, version, String.format("{\"idle_lock_minutes\":%d,\"lock_after\":%d,\"pin_length\":%d,\"one_time_password_hours\":%d,"
              + "\"staff_account_id_prefix\":\"%s\",\"staff_account_approver\":\"%s\",\"session_max_hours\":%d,"
              + "\"screen_unlock_tries\":%d,\"recovery_code_minutes\":%d,\"recovery_supervisor_issues\":%b,\"recovery_it_desk_issues\":%b,\"emergency_access_pin_recheck\":%b,"
              + "\"proposal_id\":\"%s\"}", idle, tries, len, hours, prefix, approver, shift, unlock, codeMinutes, supervisor, itDesk, pinAgain, proposal),
          "approved settings change " + proposal, actor);
    }
    if (to.keySet().stream().anyMatch(k -> !SIGNIN_KEYS.contains(k))) {
      exec(c, "UPDATE medicuria_signin.admin_settings SET emergency_access_minutes=?,access_review_months=?,"
          + "default_language=?,time_zone=?,second_person_required=?,version=version+1,updated_by=?,updated_at=clock_timestamp() WHERE cell_id=?",
          Short.valueOf(to.getOrDefault("ema", now.get("ema"))), Short.valueOf(to.getOrDefault("rev", now.get("rev"))),
          // The old copies of the backup and offline values are no longer written: the backup service and the offline service keep their own.
          to.getOrDefault("lang", now.get("lang")), to.getOrDefault("tz", now.get("tz")),
          Boolean.parseBoolean(to.getOrDefault("sp", now.get("sp"))), actor, cell);
      if (to.containsKey("drv")) exec(c, "UPDATE medicuria_signin.admin_settings SET director_reviews_emergency=? WHERE cell_id=?", Boolean.parseBoolean(to.get("drv")), cell);
      if (to.containsKey("wit")) exec(c, "UPDATE medicuria_signin.admin_settings SET pharmacy_witness_jobs=? WHERE cell_id=?", to.get("wit"), cell);
      if (to.containsKey("tpm")) exec(c, "UPDATE medicuria_signin.admin_settings SET sign_in_tries_per_minute=? WHERE cell_id=?", Integer.valueOf(to.get("tpm")), cell);
      if (to.containsKey("ejobs")) exec(c, "UPDATE medicuria_signin.admin_settings SET emergency_access_jobs=? WHERE cell_id=?", to.get("ejobs"), cell);
      if (to.containsKey("erh")) exec(c, "UPDATE medicuria_signin.admin_settings SET emergency_review_hours=? WHERE cell_id=?", Integer.valueOf(to.get("erh")), cell);
      // The list and the earlier switch stay in step: the list decides, and the switch adds the director to it or takes the director out.
      if (to.containsKey("erjobs")) {
        exec(c, "UPDATE medicuria_signin.admin_settings SET emergency_review_jobs=?,director_reviews_emergency=? WHERE cell_id=?", to.get("erjobs"),
            Arrays.asList(to.get("erjobs").split(",")).contains(DIRECTOR_JOB), cell);
      } else if (to.containsKey("drv") && now.get("erjobs") != null) {
        var jobs = new TreeSet<>(Arrays.asList(now.get("erjobs").split(",")));
        if (Boolean.parseBoolean(to.get("drv"))) jobs.add(DIRECTOR_JOB); else jobs.remove(DIRECTOR_JOB);
        if (!jobs.isEmpty()) exec(c, "UPDATE medicuria_signin.admin_settings SET emergency_review_jobs=? WHERE cell_id=?", String.join(",", jobs), cell);
      }
    }
    audit(c, cell, "SETTINGS_CHANGED", actor, "approved settings change " + proposal, at);
    return "APPROVED";
  }

  /** Someone must be able to help a person who lost their sign-in (the V005 CHECK settings_recovery_issuer_check). */
  static void requireRecoveryIssuer(Map<String, String> to, Map<String, String> now) throws Refused {
    if ("false".equals(to.getOrDefault("rcs", now.get("rcs"))) && "false".equals(to.getOrDefault("rci", now.get("rci")))) throw new Refused("invalid_value", 422);
  }

  /** One row in the sign-in audit table, in the caller's transaction. The reason is cut to the length of the column. */
  static void audit(Connection c, UUID cell, String kind, UUID actor, String reason, Instant at) throws SQLException {
    exec(c, "INSERT INTO medicuria_signin.audit(cell_id,staff_id,kind,method,actor_id,reason,occurred_at) VALUES (?,?,?,?,?,?,?)",
        cell, null, kind, null, actor, reason.length() > 300 ? reason.substring(0, 300) : reason, Timestamp.from(at));
  }

  private static void exec(Connection c, String sql, Object... args) throws SQLException {
    try (PreparedStatement p = c.prepareStatement(sql)) {
      for (int i = 0; i < args.length; i++) p.setObject(i + 1, args[i]);
      p.execute();
    }
  }
}
