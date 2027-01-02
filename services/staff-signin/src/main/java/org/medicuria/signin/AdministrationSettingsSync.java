package org.medicuria.signin;

import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;

/**
 * Approved values of the settings page that act in the identity database: how long an emergency access lasts, how often all access is reviewed
 * (services/identity/db/administration_settings_v1.sql), who approves, and whether the director reviews emergency accesses (access_decisions_v1.sql), which
 * jobs may ask for one and by when it is reviewed (emergency_access_settings_v1.sql). That is another database, so they are copied there: at the start and then every 15
 * seconds, and nothing is written when they are the same. The settings page stays the only place where they are changed. While a copy fails, the
 * identity database works with the values it had.
 */
final class AdministrationSettingsSync {
  private static final System.Logger LOG = System.getLogger("medicuria.signin");
  private final Supplier<UUID> cell;
  private final StaffAdminController identity;
  private final CredentialStore store;
  /** When the picks are looked at next; only the one background thread uses it. */
  private long picksAt = System.nanoTime();
  AdministrationSettingsSync(Supplier<UUID> cell, StaffAdminController identity, CredentialStore store) { this.cell = cell; this.identity = identity; this.store = store; }

  /** One copy; true when the identity database had other values. */
  boolean run() throws Exception {
    UUID c = cell.get();
    int[] v = store.accessValues(c);
    return "true".equals(identity.inTx(c, db -> {
      try (var s = db.prepareStatement("SELECT medicuria_identity.set_administration_settings(?,?,?)")) {
        s.setObject(1, c); s.setInt(2, v[0]); s.setInt(3, v[1]);
        try (var r = s.executeQuery()) { r.next(); return String.valueOf(r.getBoolean(1) | deciders(db, c) | emergencyAccess(db, c) | reviewJobs(db, c)); }
      }
    }));
  }

  /** Who approves accounts and access, and whether the director reviews emergency accesses. An identity database without the function works as before. */
  private boolean deciders(java.sql.Connection db, UUID c) throws java.sql.SQLException {
    if (!"true".equals(StaffAdminController.one(db, "SELECT (to_regprocedure('medicuria_identity.set_access_deciders(uuid,text,boolean)') IS NOT NULL)::text"))) return false;
    try { return "true".equals(StaffAdminController.one(db, "SELECT medicuria_identity.set_access_deciders(?,?,?)::text", c, store.accountApprover(c), new AdminSettingsStore(store.connections()).directorReviews(c))); }
    catch (java.sql.SQLException e) { throw e; }
    catch (Exception e) { throw new java.sql.SQLException("settings not read", e); }
  }

  /**
   * Which jobs may ask for emergency access and the hours to review one. The first time, the values already in force there are kept on the settings page.
   * Without the function, or on an older sign-in database, nothing is copied.
   */
  private boolean emergencyAccess(java.sql.Connection db, UUID c) throws java.sql.SQLException {
    if (!"true".equals(StaffAdminController.one(db, "SELECT (to_regprocedure('medicuria_identity.set_emergency_access(uuid,integer,text)') IS NOT NULL)::text"))) return false;
    try {
      var settings = new AdminSettingsStore(store.connections());
      var chosen = settings.emergencyAccess(c);
      if (chosen == null) return false;
      if (chosen.get("ejobs") == null || chosen.get("erh") == null) {
        String[] now = StaffAdminController.one(db, "SELECT medicuria_identity.emergency_access_in_force(?)", c).split("\\|", 2);
        // No job may ask: that is an installer's own choice, which this page cannot hold. Nothing is taken over.
        if (now[1].isEmpty()) return false;
        settings.keepInstalledEmergencyAccess(c, now[1], Integer.parseInt(now[0]));
        chosen = settings.emergencyAccess(c);
      }
      return "true".equals(StaffAdminController.one(db, "SELECT medicuria_identity.set_emergency_access(?,?,?)::text", c, Integer.valueOf(chosen.get("erh")), chosen.get("ejobs")));
    } catch (java.sql.SQLException e) { throw e; }
    catch (Exception e) { throw new java.sql.SQLException("settings not read", e); }
  }

  /**
   * Which leadership jobs review an emergency access. The first time, the jobs already in force there are kept on the settings page and nothing is
   * written there. Without the function, or on a sign-in database without V447, nothing is copied and the identity database works as it did.
   */
  private boolean reviewJobs(java.sql.Connection db, UUID c) throws java.sql.SQLException {
    if (!"true".equals(StaffAdminController.one(db, "SELECT (to_regprocedure('medicuria_identity.set_emergency_review_jobs(uuid,text)') IS NOT NULL)::text"))) return false;
    try {
      var settings = new AdminSettingsStore(store.connections());
      if (!settings.holdsReviewJobs()) return false;
      String chosen = settings.reviewJobs(c);
      if (chosen == null) {
        String now = StaffAdminController.one(db, "SELECT medicuria_identity.emergency_review_jobs_in_force(?)", c);
        // The hospital has none of the starting jobs: nothing is taken over, and the people named in the identity database review as before.
        if (now != null && !now.isEmpty()) settings.keepInstalledReviewJobs(c, now);
        return false;
      }
      return "true".equals(StaffAdminController.one(db, "SELECT medicuria_identity.set_emergency_review_jobs(?,?)::text", c, chosen));
    } catch (java.sql.SQLException e) { throw e; }
    catch (Exception e) { throw new java.sql.SQLException("settings not read", e); }
  }

  /**
   * A job or an approved request that has reached its end: the identity database builds the person's access again from what is left, or closes it,
   * without waiting for their next sign-in. An identity database without the function works as before.
   */
  void renewEndedAccess() throws java.sql.SQLException {
    UUID c = cell.get();
    identity.inTx(c, db -> {
      if ("true".equals(StaffAdminController.one(db, "SELECT (to_regprocedure('medicuria_identity.renew_ended_access(uuid)') IS NOT NULL)::text")))
        StaffAdminController.one(db, "SELECT medicuria_identity.renew_ended_access(?)::text", c);
      return "";
    });
  }

  /**
   * Decisions whose picked jobs nobody holds any more: one notice a day to the administrators, by the hospital's own day. Looked at every
   * ten minutes; the identity database writes it once a day. Without picked_jobs_v1.sql nothing is told.
   */
  void tellEmptyPicks() throws Exception {
    if (System.nanoTime() - picksAt < 0) return;
    picksAt = System.nanoTime() + TimeUnit.MINUTES.toNanos(10);
    UUID c = cell.get();
    var day = java.time.LocalDate.now(java.time.ZoneId.of(store.timeZone(c)));
    identity.inTx(c, db -> {
      if ("true".equals(StaffAdminController.one(db, "SELECT (to_regprocedure('medicuria_identity.picked_job_notices(uuid,date)') IS NOT NULL)::text")))
        StaffAdminController.one(db, "SELECT medicuria_identity.picked_job_notices(?,?)::text", c, day);
      return "";
    });
  }

  /**
   * Starts the copy on its own background thread. Without the identity database nothing is copied and a warning is logged; a failed copy is tried
   * again at the next turn.
   */
  static void start(Supplier<UUID> cell, StaffAdminController identity, CredentialStore store) {
    if (!identity.configured()) { LOG.log(System.Logger.Level.WARNING, "the emergency access length and the access review are not copied: the identity database is not configured"); return; }
    var sync = new AdministrationSettingsSync(cell, identity, store);
    var timer = Executors.newSingleThreadScheduledExecutor(r -> { var t = new Thread(r, "administration-settings"); t.setDaemon(true); return t; });
    timer.scheduleWithFixedDelay(() -> {
      try { if (sync.run()) LOG.log(System.Logger.Level.INFO, "emergency access length and access review copied to the identity database"); }
      catch (Exception e) { LOG.log(System.Logger.Level.WARNING, "emergency access length and access review not copied this time (" + e.getClass().getSimpleName() + ")"); }
      try { sync.renewEndedAccess(); }
      catch (Exception e) { LOG.log(System.Logger.Level.WARNING, "ended access not renewed this time (" + e.getClass().getSimpleName() + ")"); }
      try { sync.tellEmptyPicks(); }
      catch (Exception e) { LOG.log(System.Logger.Level.WARNING, "decisions without anybody not checked this time (" + e.getClass().getSimpleName() + ")"); }
    }, 0, 15, TimeUnit.SECONDS);
  }
}
