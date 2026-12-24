package org.medicuria.signin;

import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;

/**
 * Two approved values of the settings page act in the identity database: how long an emergency access lasts and how often all access is reviewed
 * (services/identity/db/administration_settings_v1.sql). That is another database, so they are copied there: at the start and then every 15
 * seconds, and nothing is written when they are the same. The settings page stays the only place where they are changed. While a copy fails, the
 * identity database works with the values it had.
 */
final class AdministrationSettingsSync {
  private static final System.Logger LOG = System.getLogger("medicuria.signin");
  private final Supplier<UUID> cell;
  private final StaffAdminController identity;
  private final CredentialStore store;
  AdministrationSettingsSync(Supplier<UUID> cell, StaffAdminController identity, CredentialStore store) { this.cell = cell; this.identity = identity; this.store = store; }

  /** One copy; true when the identity database had other values. */
  boolean run() throws Exception {
    UUID c = cell.get();
    int[] v = store.accessValues(c);
    return "true".equals(identity.inTx(c, db -> {
      try (var s = db.prepareStatement("SELECT medicuria_identity.set_administration_settings(?,?,?)")) {
        s.setObject(1, c); s.setInt(2, v[0]); s.setInt(3, v[1]);
        try (var r = s.executeQuery()) { r.next(); return String.valueOf(r.getBoolean(1)); }
      }
    }));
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
    }, 0, 15, TimeUnit.SECONDS);
  }
}
