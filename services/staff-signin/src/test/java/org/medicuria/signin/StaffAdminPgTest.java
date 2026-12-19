package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.sql.DriverManager;
import java.util.*;
import org.junit.jupiter.api.*;

/**
 * Drawing 15 staff account and role lifecycle on a real identity database (PostgreSQL 18, FORCE RLS) prepared as deploy/synthetic/init/
 * identity-init.sh does: m33_screens_v1.sql and m33_account_lifecycle_v1.sql applied, the screens login able to SET ROLE
 * medicuria_identity_m33_screens_runtime. Opt-in: MEDICURIA_IDENTITY_PG_TEST=1 with MEDICURIA_IDENTITY_TEST_JDBC_URL, the screens login
 * (MEDICURIA_IDENTITY_TEST_SCREENS_USER/_PASSWORD) and an owner login to seed authorities (MEDICURIA_IDENTITY_TEST_OWNER_USER/_PASSWORD).
 * Synthetic ids only.
 */
class StaffAdminPgTest {
  static String url, screensUser, screensPw, ownerUser, ownerPw;
  final UUID cell = UUID.randomUUID(), fac = UUID.randomUUID(), maker = UUID.randomUUID(), checker = UUID.randomUUID(), holder = UUID.randomUUID();
  final UUID account = UUID.randomUUID();
  StaffAdminController api;

  @BeforeAll static void env() {
    assumeTrue("1".equals(System.getenv("MEDICURIA_IDENTITY_PG_TEST")), "set MEDICURIA_IDENTITY_PG_TEST=1 with a prepared identity database");
    url = System.getenv("MEDICURIA_IDENTITY_TEST_JDBC_URL");
    screensUser = System.getenv("MEDICURIA_IDENTITY_TEST_SCREENS_USER"); screensPw = System.getenv("MEDICURIA_IDENTITY_TEST_SCREENS_PASSWORD");
    ownerUser = System.getenv("MEDICURIA_IDENTITY_TEST_OWNER_USER"); ownerPw = System.getenv("MEDICURIA_IDENTITY_TEST_OWNER_PASSWORD");
  }
  void owner(String sql, Object... a) throws Exception {
    try (var c = DriverManager.getConnection(url, ownerUser, ownerPw)) {
      try (var s = c.createStatement()) { s.execute("SELECT set_config('medicuria.cell','" + cell + "',false)"); }
      try (var s = c.prepareStatement(sql)) { for (int i = 0; i < a.length; i++) s.setObject(i + 1, a[i]); s.execute(); }
    }
  }
  <T> T ownerOne(Class<T> type, String sql, Object... a) throws Exception {
    try (var c = DriverManager.getConnection(url, ownerUser, ownerPw)) {
      try (var s = c.createStatement()) { s.execute("SELECT set_config('medicuria.cell','" + cell + "',false)"); }
      try (var s = c.prepareStatement(sql)) { for (int i = 0; i < a.length; i++) s.setObject(i + 1, a[i]); try (var r = s.executeQuery()) { r.next(); return r.getObject(1, type); } }
    }
  }
  @BeforeEach void seed() throws Exception {
    api = new StaffAdminController(() -> cell, auth -> "Bearer ok".equals(auth), url, screensUser, screensPw);
    // maker may onboard and change; checker may verify; both valid for a year. The account holder has no authority.
    owner("INSERT INTO medicuria_identity.m33_authorities VALUES(?,?,?,true,false,false,false,false,true,now()+interval '1 year')", cell, fac, maker);
    owner("INSERT INTO medicuria_identity.m33_authorities VALUES(?,?,?,false,true,false,false,false,true,now()+interval '1 year')", cell, fac, checker);
    owner("INSERT INTO medicuria_identity.m33_role_catalog VALUES(?,'nurse'),(?,'ward_lead')", cell, cell);
    owner("INSERT INTO medicuria_identity.workforce_accounts(account_id,cell_id,facility_id,subject_id,organization,evidence_ref,contact_ref,employment_ref,roles,status,expires_at,submitted_by,verified_by,verified_at) "
        + "VALUES(?,?,?,?,'Medicine','EVID-1','CONTACT-1','EMP-1',ARRAY['nurse'],'ACTIVE',now()+interval '1 year',?,?,now())", account, cell, fac, holder, maker, checker);
  }
  String status(org.springframework.http.ResponseEntity<String> r) { return r.getStatusCode().value() + " " + r.getBody(); }
  String acct() throws Exception { return ownerOne(String.class, "SELECT status FROM medicuria_identity.workforce_accounts WHERE account_id=?", account); }

  @Test void suspendIsImmediateReactivationNeedsASecondPersonAndNobodyActsOnThemselves() throws Exception {
    String a = account.toString(), f = fac.toString();
    assertTrue(status(api.changeAccount("Bearer ok", a, holder.toString(), f, UUID.randomUUID().toString(), "SUSPEND", "Own account test", null, null)).startsWith("403"));
    assertTrue(status(api.changeAccount("Bearer bad", a, maker.toString(), f, UUID.randomUUID().toString(), "SUSPEND", "Absent on leave", null, null)).startsWith("401"));
    String cmd = UUID.randomUUID().toString();
    assertEquals("200 {\"status\":\"APPLIED\"}", status(api.changeAccount("Bearer ok", a, maker.toString(), f, cmd, "SUSPEND", "Absent on leave", null, null)));
    assertEquals("200 {\"status\":\"APPLIED\"}", status(api.changeAccount("Bearer ok", a, maker.toString(), f, cmd, "SUSPEND", "Absent on leave", null, null)), "replay");
    assertEquals("SUSPENDED", acct());
    String re = UUID.randomUUID().toString();
    assertEquals("200 {\"status\":\"PROPOSED\"}", status(api.changeAccount("Bearer ok", a, maker.toString(), f, re, "REACTIVATE", "Back from leave", null, null)));
    assertEquals("SUSPENDED", acct(), "nothing given back before the second person");
    assertTrue(status(api.decideAccount("Bearer ok", re, maker.toString(), f, UUID.randomUUID().toString(), true, null)).startsWith("403"), "maker cannot approve");
    assertEquals("200 {\"status\":\"APPLIED\"}", status(api.decideAccount("Bearer ok", re, checker.toString(), f, UUID.randomUUID().toString(), true, null)));
    assertEquals("ACTIVE", acct());
    String job = UUID.randomUUID().toString();
    assertEquals("200 {\"status\":\"PROPOSED\"}", status(api.changeAccount("Bearer ok", a, maker.toString(), f, job, "CHANGE_JOB", "Promoted to ward lead", List.of("ward_lead"), "Surgery")));
    assertTrue(status(api.decideAccount("Bearer ok", job, checker.toString(), f, UUID.randomUUID().toString(), false, "no")).startsWith("422"), "refusal needs a note");
    assertEquals("200 {\"status\":\"REJECTED\"}", status(api.decideAccount("Bearer ok", job, checker.toString(), f, UUID.randomUUID().toString(), false, "Not yet confirmed by HR")));
    assertEquals("200 {\"status\":\"APPLIED\"}", status(api.changeAccount("Bearer ok", a, maker.toString(), f, UUID.randomUUID().toString(), "CLOSE", "Left the hospital", null, null)));
    assertEquals("CLOSED", acct());
    assertTrue(status(api.changeAccount("Bearer ok", a, maker.toString(), f, UUID.randomUUID().toString(), "SUSPEND", "Already closed", null, null)).startsWith("409"));
    // suspended, reactivation proposed, applied, job change proposed, refused, closed: six audit entries and six outbox rows.
    assertEquals(6L, ownerOne(Long.class, "SELECT count(*) FROM medicuria_identity.m33_outbox WHERE cell_id=? AND subject_ref=?", cell, account));
    assertEquals(6L, ownerOne(Long.class, "SELECT count(*) FROM medicuria_identity.m33_screens_audit WHERE cell_id=? AND subject_ref=?", cell, account));
    assertThrows(Exception.class, () -> owner("DELETE FROM medicuria_identity.workforce_accounts WHERE account_id=?", account));
  }

  @Test void aRoleIsApprovedByASecondPersonAndRetiredNeverDeleted() throws Exception {
    String f = fac.toString(), def = UUID.randomUUID().toString();
    assertEquals("200 {\"status\":\"SUBMITTED\"}", status(api.proposeRole("Bearer ok", maker.toString(), f, def, "midwife", "Midwife", "Deliveries and antenatal care", "Department", null, null)));
    assertTrue(status(api.decideRole("Bearer ok", def, maker.toString(), f, UUID.randomUUID().toString(), true, null)).startsWith("403"));
    assertEquals("200 {\"status\":\"ACTIVE\"}", status(api.decideRole("Bearer ok", def, checker.toString(), f, UUID.randomUUID().toString(), true, null)));
    assertEquals(1L, ownerOne(Long.class, "SELECT count(*) FROM medicuria_identity.m33_role_catalog WHERE cell_id=? AND role_code='midwife'", cell));
    assertEquals("200 {\"status\":\"RETIRED\"}", status(api.retireRole("Bearer ok", def, checker.toString(), f, UUID.randomUUID().toString(), "Merged into nurse role")));
    assertTrue(status(api.changeAccount("Bearer ok", account.toString(), maker.toString(), f, UUID.randomUUID().toString(), "CHANGE_JOB", "Move to midwifery", List.of("midwife"), null)).startsWith("422"),
        "a retired role cannot be given");
    assertThrows(Exception.class, () -> owner("DELETE FROM medicuria_identity.m33_role_definitions WHERE definition_id=?", UUID.fromString(def)));
  }
}
