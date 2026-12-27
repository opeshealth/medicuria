package org.medicuria.signin;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;

/**
 * The module switches (V443). One person switches; the state, the change and its audit row commit together. A module without a row is on.
 * The version of a module counts its own changes, the version of the list counts those of the whole hospital.
 */
final class ModuleSwitchStore {
  static final int LOG_LIMIT = 50;
  private final CredentialStore.Connections db;
  ModuleSwitchStore(CredentialStore.Connections db) { this.db = Objects.requireNonNull(db); }

  private record State(boolean on, long version, String by, String at, String reason) {}
  private static final State NEVER_SWITCHED = new State(true, 0, null, null, null);

  /** What a switch answers; replayed: this command was carried out before and nothing changed now. */
  record Switched(String id, boolean on, long version, long listVersion, boolean replayed) {}

  private static Map<String, State> states(Connection c, UUID cell) throws SQLException {
    Map<String, State> m = new HashMap<>();
    try (var q = c.prepareStatement("SELECT module_id,enabled,version,changed_by,changed_at,reason FROM medicuria_signin.module_switches WHERE cell_id=?")) {
      q.setObject(1, cell);
      try (var r = q.executeQuery()) {
        while (r.next()) m.put(r.getString(1), new State(r.getBoolean(2), r.getLong(3), r.getString(4), r.getTimestamp(5).toInstant().toString(), r.getString(6)));
      }
    }
    return m;
  }
  private static long listVersion(Connection c, UUID cell) throws SQLException {
    try (var q = c.prepareStatement("SELECT coalesce(max(seq),0) FROM medicuria_signin.module_switch_changes WHERE cell_id=?")) {
      q.setObject(1, cell);
      try (var r = q.executeQuery()) { r.next(); return r.getLong(1); }
    }
  }
  /** Version and list are read from one snapshot: a version said with an older list would keep the issuer from asking again. */
  private Connection snapshot() throws Exception {
    Connection c = db.open();
    try { c.setTransactionIsolation(Connection.TRANSACTION_REPEATABLE_READ); c.setAutoCommit(false); return c; }
    catch (SQLException e) { c.close(); throw e; }
  }

  /** Every module with its state, and the latest changes. */
  Map<String, Object> read(UUID cell) throws Exception {
    try (Connection c = snapshot()) {
      try {
        var states = states(c, cell);
        List<Map<String, Object>> modules = new ArrayList<>(), log = new ArrayList<>();
        for (var m : ModuleCatalog.all()) {
          State s = states.getOrDefault(m.id(), NEVER_SWITCHED);
          Map<String, Object> o = new LinkedHashMap<>();
          o.put("id", m.id()); o.put("on", m.alwaysOn() || s.on()); o.put("alwaysOn", m.alwaysOn()); o.put("version", s.version());
          o.put("changedAt", s.at()); o.put("changedBy", s.by()); o.put("reason", s.reason());
          modules.add(o);
        }
        try (var q = c.prepareStatement("SELECT seq,module_id,from_enabled,to_enabled,reason,actor,changed_at FROM medicuria_signin.module_switch_changes "
            + "WHERE cell_id=? ORDER BY seq DESC LIMIT " + LOG_LIMIT)) {
          q.setObject(1, cell);
          try (var r = q.executeQuery()) {
            while (r.next()) {
              Map<String, Object> o = new LinkedHashMap<>();
              o.put("version", r.getLong(1)); o.put("id", r.getString(2)); o.put("from", r.getBoolean(3)); o.put("to", r.getBoolean(4));
              o.put("reason", r.getString(5)); o.put("changedBy", r.getString(6)); o.put("changedAt", r.getTimestamp(7).toInstant().toString());
              log.add(o);
            }
          }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("version", listVersion(c, cell)); out.put("modules", modules); out.put("log", log);
        return out;
      } finally { c.rollback(); }
    }
  }

  /** For the issuer and the web server: what is off, and which permissions go with it. Names nobody. */
  Map<String, Object> off(UUID cell) throws Exception {
    try (Connection c = snapshot()) {
      try {
        var states = states(c, cell);
        List<String> off = new ArrayList<>();
        for (var m : ModuleCatalog.all()) if (!m.alwaysOn() && !states.getOrDefault(m.id(), NEVER_SWITCHED).on()) off.add(m.id());
        var rules = ModuleCatalog.rules(Set.copyOf(off));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("version", listVersion(c, cell)); out.put("off", off); out.put("prefixes", rules.off()); out.put("kept", rules.kept());
        return out;
      } finally { c.rollback(); }
    }
  }

  /** seen: the version of the module the person had on the screen. */
  Switched turn(UUID cell, UUID actor, UUID command, String id, boolean on, long seen, String why) throws Exception {
    var module = ModuleCatalog.find(id);
    if (module == null) throw new AdminSettingsStore.Refused("not_found", 404);
    String reason = why == null ? "" : why.strip();
    if (reason.length() < 5 || reason.length() > 300 || reason.chars().anyMatch(ch -> ch < 32)) throw new AdminSettingsStore.Refused("reason_required", 422);
    try (Connection c = db.open()) {
      c.setAutoCommit(false);
      try {
        // Before the replay is looked up: the same command sent twice at once waits here and then finds the first one.
        exec(c, "SELECT pg_advisory_xact_lock(hashtextextended(?,0))", "signin-module-switches:" + cell);
        Switched before = replay(c, cell, actor, command, id, on);
        if (before != null) { c.rollback(); return before; }
        if (module.alwaysOn()) throw new AdminSettingsStore.Refused("module_always_on", 409);
        State now = states(c, cell).getOrDefault(id, NEVER_SWITCHED);
        if (now.version() != seen) throw new AdminSettingsStore.Refused("stale_revision", 409);
        if (now.on() == on) throw new AdminSettingsStore.Refused("nothing_changed", 422);
        long version = now.version() + 1, seq = listVersion(c, cell) + 1;
        Timestamp at = Timestamp.from(Instant.now());
        exec(c, "INSERT INTO medicuria_signin.module_switch_changes(cell_id,seq,command_id,actor,module_id,from_enabled,to_enabled,module_version,reason,changed_at) "
            + "VALUES (?,?,?,?,?,?,?,?,?,?)", cell, seq, command, actor, id, now.on(), on, version, reason, at);
        exec(c, "INSERT INTO medicuria_signin.module_switches(cell_id,module_id,enabled,version,changed_by,changed_at,reason) VALUES (?,?,?,?,?,?,?) "
            + "ON CONFLICT(cell_id,module_id) DO UPDATE SET enabled=EXCLUDED.enabled,version=EXCLUDED.version,changed_by=EXCLUDED.changed_by,"
            + "changed_at=EXCLUDED.changed_at,reason=EXCLUDED.reason", cell, id, on, version, actor, at, reason);
        AdminSettingsStore.audit(c, cell, "MODULE_SWITCHED", actor, id + (on ? " on: " : " off: ") + reason, at.toInstant());
        c.commit();
        return new Switched(id, on, version, seq, false);
      } catch (Exception e) { c.rollback(); throw e; }
    }
  }

  private static Switched replay(Connection c, UUID cell, UUID actor, UUID command, String id, boolean on) throws Exception {
    try (var q = c.prepareStatement("SELECT module_id,to_enabled,module_version,seq FROM medicuria_signin.module_switch_changes WHERE cell_id=? AND actor=? AND command_id=?")) {
      q.setObject(1, cell); q.setObject(2, actor); q.setObject(3, command);
      try (var r = q.executeQuery()) {
        if (!r.next()) return null;
        if (!r.getString(1).equals(id) || r.getBoolean(2) != on) throw new AdminSettingsStore.Refused("idempotency_conflict", 409);
        return new Switched(id, on, r.getLong(3), r.getLong(4), true);
      }
    }
  }

  private static void exec(Connection c, String sql, Object... args) throws SQLException {
    try (PreparedStatement p = c.prepareStatement(sql)) {
      for (int i = 0; i < args.length; i++) p.setObject(i + 1, args[i]);
      p.execute();
    }
  }
}
