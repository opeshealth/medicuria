package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.medicuria.signin.CredentialStore.BlockResult;

/**
 * Drawing 15 "Device lost: block it" (V431): the device a person last signed in from is blocked, their sessions end, a retry is one event,
 * nobody blocks their own device, and Unblock lifts it. Sign-in database for real (opt-in like CredentialStorePgTest). Test values only.
 */
class DeviceBlockPgTest {
  private static String url, user, password;
  private final UUID cell = UUID.randomUUID(), supervisor = UUID.randomUUID(), admin = UUID.randomUUID();
  private final Instant t0 = Instant.parse("2026-12-19T08:00:00Z");
  private static final String PHONE = "a".repeat(64), LAPTOP = "b".repeat(64);
  private CredentialStore store;

  @BeforeAll static void env() {
    assumeTrue("1".equals(System.getenv("MEDICURIA_SIGNIN_PG_TEST")), "set MEDICURIA_SIGNIN_PG_TEST=1 with a disposable PostgreSQL");
    url = System.getenv("MEDICURIA_SIGNIN_TEST_JDBC_URL");
    user = System.getenv("MEDICURIA_SIGNIN_TEST_USER");
    password = System.getenv("MEDICURIA_SIGNIN_TEST_PASSWORD");
  }
  private Connection connect() throws Exception { return DriverManager.getConnection(url, user, password); }

  @BeforeEach void schema() throws Exception {
    try (var c = connect(); var s = c.createStatement()) {
      s.execute("DROP SCHEMA IF EXISTS medicuria_signin CASCADE");
      try (var files = Files.list(Path.of("db", "migration"))) {
        for (Path f : files.filter(x -> x.toString().endsWith(".sql")).sorted().toList()) s.execute(Files.readString(f));
      }
    }
    store = new CredentialStore(CredentialStore.scoped(this::connect, cell), new SecretHasher());
    store.saveSettings(cell, new CredentialStore.Settings(6, 5, 15, 10, true), supervisor, "pilot defaults for test");
  }
  private long count(String sql, Object... args) throws Exception {
    try (var c = CredentialStore.scoped(this::connect, cell).open(); var q = c.prepareStatement(sql)) {
      for (int i = 0; i < args.length; i++) q.setObject(i + 1, args[i]);
      try (var r = q.executeQuery()) { r.next(); return r.getLong(1); }
    }
  }

  @Test void theLastDeviceIsBlockedOnceSessionsEndAndUnblockLiftsIt() throws Exception {
    String id = StaffId.format("PPH", 7);
    UUID ref = UUID.randomUUID();
    store.createAccount(cell, id, ref, "first-time-test-pw".toCharArray(), supervisor);
    store.recordSignInEvent(cell, ref, id, true, "Chrome on Windows", null, LAPTOP, t0);
    store.recordSignInEvent(cell, ref, id, true, "Chrome on Android", null, PHONE, t0.plusSeconds(60));
    UUID cmd = UUID.randomUUID();
    assertEquals(BlockResult.DONE, store.blockDevice(cell, ref, null, "BLOCK", "Phone reported lost", admin, cmd, t0.plusSeconds(120)));
    assertEquals(BlockResult.REPLAYED, store.blockDevice(cell, ref, null, "BLOCK", "Phone reported lost", admin, cmd, t0.plusSeconds(121)), "a retry is one event");
    assertTrue(store.deviceBlocked(cell, PHONE));
    assertFalse(store.deviceBlocked(cell, LAPTOP), "only the last device is blocked");
    assertFalse(store.deviceBlocked(cell, null), "a browser with no device id is never blocked");
    assertEquals(Optional.of(t0.plusSeconds(120)), store.sessionsValidAfter(cell, ref), "the person's sessions end");
    assertEquals(1, count("SELECT count(*) FROM medicuria_signin.audit WHERE cell_id=? AND kind='DEVICE_BLOCKED'", cell));
    assertEquals(BlockResult.INVALID_TRANSITION, store.blockDevice(cell, ref, null, "BLOCK", "Phone reported lost again", admin, UUID.randomUUID(), t0.plusSeconds(130)));
    assertEquals(BlockResult.DONE, store.blockDevice(cell, ref, PHONE, "UNBLOCK", "Phone found at the ward desk", admin, UUID.randomUUID(), t0.plusSeconds(200)));
    assertFalse(store.deviceBlocked(cell, PHONE));
    assertEquals(1, count("SELECT count(*) FROM medicuria_signin.audit WHERE cell_id=? AND kind='DEVICE_UNBLOCKED'", cell));
  }

  @Test void nobodyBlocksTheirOwnDeviceAndEventsAreNeverEdited() throws Exception {
    UUID ref = UUID.randomUUID();
    String id = StaffId.format("PPH", 8);
    store.createAccount(cell, id, ref, "first-time-test-pw".toCharArray(), supervisor);
    store.recordSignInEvent(cell, ref, id, true, "Firefox on Linux", null, PHONE, t0);
    assertEquals(BlockResult.SELF_FORBIDDEN, store.blockDevice(cell, ref, null, "BLOCK", "Blocking my own phone", ref, UUID.randomUUID(), t0.plusSeconds(5)));
    assertEquals(BlockResult.NO_DEVICE, store.blockDevice(cell, UUID.randomUUID(), null, "BLOCK", "Unknown person device", admin, UUID.randomUUID(), t0.plusSeconds(6)));
    assertEquals(BlockResult.DONE, store.blockDevice(cell, ref, null, "BLOCK", "Phone reported lost", admin, UUID.randomUUID(), t0.plusSeconds(10)));
    try (var c = CredentialStore.scoped(this::connect, cell).open(); var s = c.createStatement()) {
      assertThrows(java.sql.SQLException.class, () -> s.executeUpdate("UPDATE medicuria_signin.device_block_events SET kind='UNBLOCK'"));
    }
  }
}
