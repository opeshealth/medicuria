package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.*;

/**
 * The HR service's leaving orders on two real databases: the identity database with staff_leaving_v1.sql and the sign-in database. Same
 * settings as StaffAccountPgTest, plus MEDICURIA_IDENTITY_TEST_LEAVING_USER and _PASSWORD. Invented people only.
 */
class LeavingAccessPgTest {
  static final String SECRET = "synthetic-leaving-secret-for-tests-only";
  static final String FIRST = "one time synthetic";
  String url, ownerUser, ownerPw, signUrl, signUser, signPw, leavingUser, leavingPw;
  final UUID cell = UUID.randomUUID(), fac = UUID.randomUUID(), person = UUID.randomUUID(), approver = UUID.randomUUID(), maker = UUID.randomUUID(),
      checker = UUID.randomUUID(), account = UUID.randomUUID();
  final String staffId = StaffId.format("STF", 77);
  CredentialStore store;
  LeavingAccessController api;

  Connection signIn() throws Exception { return DriverManager.getConnection(signUrl, signUser, signPw); }
  String owner(String sql, Object... a) throws Exception {
    try (var c = DriverManager.getConnection(url, ownerUser, ownerPw)) {
      try (var s = c.createStatement()) { s.execute("SELECT set_config('medicuria.cell','" + cell + "',false),set_config('medicuria.facility','" + fac + "',false)"); }
      try (var s = c.prepareStatement(sql)) {
        for (int i = 0; i < a.length; i++) s.setObject(i + 1, a[i]);
        if (!s.execute()) return null;
        try (var r = s.getResultSet()) { return r.next() ? r.getString(1) : null; }
      }
    }
  }
  @BeforeEach void seed() throws Exception {
    leavingUser = System.getenv("MEDICURIA_IDENTITY_TEST_LEAVING_USER");
    assumeTrue("1".equals(System.getenv("MEDICURIA_IDENTITY_PG_TEST")) && "1".equals(System.getenv("MEDICURIA_SIGNIN_PG_TEST")) && leavingUser != null,
        "set MEDICURIA_IDENTITY_PG_TEST=1, MEDICURIA_SIGNIN_PG_TEST=1 and MEDICURIA_IDENTITY_TEST_LEAVING_USER with prepared databases");
    leavingPw = System.getenv("MEDICURIA_IDENTITY_TEST_LEAVING_PASSWORD"); url = System.getenv("MEDICURIA_IDENTITY_TEST_JDBC_URL");
    ownerUser = System.getenv("MEDICURIA_IDENTITY_TEST_OWNER_USER"); ownerPw = System.getenv("MEDICURIA_IDENTITY_TEST_OWNER_PASSWORD");
    signUrl = System.getenv("MEDICURIA_SIGNIN_TEST_JDBC_URL"); signUser = System.getenv("MEDICURIA_SIGNIN_TEST_USER"); signPw = System.getenv("MEDICURIA_SIGNIN_TEST_PASSWORD");
    try (var c = signIn(); var s = c.createStatement()) {
      s.execute("DROP SCHEMA IF EXISTS medicuria_signin CASCADE");
      try (var files = Files.list(Path.of("db", "migration"))) { for (Path f : files.filter(x -> x.toString().endsWith(".sql")).sorted().toList()) s.execute(Files.readString(f)); }
      s.execute("INSERT INTO medicuria_signin.credentials(cell_id,staff_id,user_ref,password_hash,must_set_password,must_set_pin,created_by) VALUES('" + cell + "','" + staffId + "','" + person + "','"
          + new SecretHasher().hash(FIRST.toCharArray()) + "',true,true,'" + maker + "')");
    }
    store = new CredentialStore(CredentialStore.scoped(this::signIn, cell), new SecretHasher());
    store.saveSettings(cell, new CredentialStore.Settings(6, 5, 15, 10, true), maker, "defaults for the test");
    api = new LeavingAccessController(() -> cell, new LeavingAccessController.StoreSide(() -> store), SECRET, url, leavingUser, leavingPw);
  }
  void withAccount() throws Exception {
    owner("INSERT INTO medicuria_identity.m33_authorities VALUES(?,?,?,false,true,false,false,false,true,now()+interval '1 year')", cell, fac, checker);
    owner("INSERT INTO medicuria_identity.workforce_accounts(account_id,cell_id,facility_id,subject_id,organization,evidence_ref,contact_ref,employment_ref,roles,status,expires_at,submitted_by,verified_by,verified_at) "
        + "VALUES(?,?,?,?,'Medicine','EVID-1','CONTACT-1','EMP-1','{}','ACTIVE',now()+interval '1 year',?,?,now())", account, cell, fac, person, maker, checker);
  }
  String send(UUID order, String action, UUID by) { return send("Bearer " + SECRET, order, cell, action, by, null, staffId); }
  String send(String auth, UUID order, UUID home, String action, UUID by, String ref, String staff) {
    var r = api.order(auth, order.toString(), home.toString(), fac.toString(), action, by.toString(), ref, staff);
    return r.getStatusCode().value() + " " + r.getBody();
  }
  String accountStatus() throws Exception { return owner("SELECT status FROM medicuria_identity.workforce_accounts WHERE account_id=?", account); }
  boolean sessionsEnded() throws Exception { try (var c = signIn(); var s = c.createStatement(); var r = s.executeQuery("SELECT sessions_valid_after IS NOT NULL FROM medicuria_signin.credentials")) { r.next(); return r.getBoolean(1); } }

  @Test void aClosureEndsTheAccountAndTheSessionsAndARepeatedOrderIsTheSameOrder() throws Exception {
    withAccount();
    UUID order = UUID.randomUUID();
    assertEquals("200 {\"status\":\"CLOSED\"}", send(order, "CLOSE", approver));
    assertEquals("CLOSED", accountStatus()); assertTrue(sessionsEnded());
    assertEquals("200 {\"status\":\"CLOSED\"}", send(order, "CLOSE", approver));
    assertEquals("1", owner("SELECT count(*) FROM medicuria_identity.m33_account_changes WHERE account_id=?", account));
    assertEquals("200 {\"status\":\"CLOSED\"}", send(UUID.randomUUID(), "SUSPEND", approver), "a late suspension never reopens a closed account");
    assertEquals("CLOSED", accountStatus());
  }
  @Test void anAccountThatStillWaitsForApprovalKeepsTheOrderOpen() throws Exception {
    owner("INSERT INTO medicuria_identity.workforce_accounts(account_id,cell_id,facility_id,subject_id,organization,evidence_ref,contact_ref,employment_ref,roles,status,expires_at,submitted_by) "
        + "VALUES(?,?,?,?,'Medicine','EVID-1','CONTACT-1','EMP-1','{}','PENDING_VERIFICATION',now()+interval '1 year',?)", account, cell, fac, person, maker);
    assertTrue(send(UUID.randomUUID(), "CLOSE", approver).startsWith("409 "), "it could still be approved after the person has left");
  }
  @Test void comingBackIsOnlyAProposalThatASecondPersonApproves() throws Exception {
    withAccount();
    send(UUID.randomUUID(), "SUSPEND", approver); assertEquals("SUSPENDED", accountStatus());
    send(UUID.randomUUID(), "CLOSE", approver);
    UUID back = UUID.randomUUID();
    assertEquals("200 {\"status\":\"REOPEN_PROPOSED\"}", send(back, "REOPEN", approver));
    assertEquals("SUSPENDED", accountStatus(), "the proposal gives no access");
    String decide = "SELECT medicuria_identity.m33_decide_account_change(?,?,?,?,?,true,NULL)";
    owner("INSERT INTO medicuria_identity.m33_authorities VALUES(?,?,?,false,true,false,false,false,true,now()+interval '1 year')", cell, fac, approver);
    assertThrows(java.sql.SQLException.class, () -> owner(decide, UUID.randomUUID(), cell, fac, back, approver), "not the person who asked");
    assertEquals("APPLIED", owner(decide, UUID.randomUUID(), cell, fac, back, checker));
    assertEquals("ACTIVE", accountStatus());
  }
  @Test void aSignInWithoutAnAccountIsLockedAndSomebodyUnknownIsSaidToHaveNone() throws Exception {
    assertEquals("200 {\"status\":\"LOCKED\"}", send(UUID.randomUUID(), "CLOSE", approver));
    assertTrue(sessionsEnded());
    assertEquals(CredentialStore.Outcome.LOCKED, store.signIn(cell, staffId, CredentialStore.Method.PASSWORD, FIRST.toCharArray(), true, Instant.now()).outcome());
    assertEquals("200 {\"status\":\"NO_SIGN_IN\"}", send("Bearer " + SECRET, UUID.randomUUID(), cell, "CLOSE", approver, null, StaffId.format("STF", 78)));
    assertEquals("409 {\"error\":\"no_account\"}", send(UUID.randomUUID(), "REOPEN", approver));
  }
  @Test void onlyTheHrServiceForThisHospitalAndNeverForOneself() throws Exception {
    withAccount();
    assertEquals("401 {\"error\":\"unauthorized\"}", send("Bearer something-else", UUID.randomUUID(), cell, "CLOSE", approver, null, staffId));
    assertEquals("403 {\"error\":\"scope_denied\"}", send("Bearer " + SECRET, UUID.randomUUID(), UUID.randomUUID(), "CLOSE", approver, null, staffId));
    assertEquals("403 {\"error\":\"maker_checker_required\"}", send(UUID.randomUUID(), "CLOSE", person));
    assertEquals("400 {\"error\":\"invalid_request\"}", send(UUID.randomUUID(), "DELETE", approver));
    assertEquals("ACTIVE", accountStatus()); assertFalse(sessionsEnded());
    // The web server's login cannot use this way around an administrator's authority.
    try (var c = DriverManager.getConnection(url, System.getenv("MEDICURIA_IDENTITY_TEST_SCREENS_USER"), System.getenv("MEDICURIA_IDENTITY_TEST_SCREENS_PASSWORD")); var s = c.createStatement()) {
      assertThrows(java.sql.SQLException.class, () -> s.execute("SET ROLE medicuria_identity_leaving_runtime"));
    }
  }
}
