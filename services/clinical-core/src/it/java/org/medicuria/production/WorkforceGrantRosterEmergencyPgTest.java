package org.medicuria.production;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.*;
import org.medicuria.security.TrustedSessionAdmission;

/**
 * Emergency (break-glass) access through the production roster, on real PostgreSQL with the real identity break-glass files
 * (docs/specs/SPEC-emergency-access.md). Opt-in like the other production tests: MEDICURIA_CC_PG_TEST=1 and the admin connection.
 * The workforce feed is a minimal stand-in table; everything about emergency grants is the shipped SQL.
 */
class WorkforceGrantRosterEmergencyPgTest {
 private static final String PERM="clinical:emergency-patient-access";
 private static boolean on(){return "1".equals(System.getenv("MEDICURIA_CC_PG_TEST"));}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(System.getenv("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_CC_TEST_ADMIN_USER"),System.getenv("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static DataSource source(){
  return (DataSource)java.lang.reflect.Proxy.newProxyInstance(DataSource.class.getClassLoader(),new Class<?>[]{DataSource.class},(p,m,a)->{
   if(m.getName().equals("getConnection")&&(a==null||a.length==0))return admin();
   throw new UnsupportedOperationException(m.getName());});
 }
 private static void exec(String sql)throws SQLException{try(Connection c=admin();Statement s=c.createStatement()){s.execute(sql);}}
 private static Path identityDb(){
  Path p=Path.of("").toAbsolutePath();
  while(p!=null&&!Files.isDirectory(p.resolve("services/identity/db")))p=p.getParent();
  return Objects.requireNonNull(p,"repository root").resolve("services/identity/db");
 }

 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),facility=UUID.randomUUID();
 private final UUID doctor=UUID.randomUUID(),nurse=UUID.randomUUID(),own=UUID.randomUUID(),stranger=UUID.randomUUID(),other=UUID.randomUUID();
 private final Instant now=Instant.now();

 @BeforeAll static void schema()throws Exception{
  Assumptions.assumeTrue(on());
  exec("""
   DO $$ BEGIN
    IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_identity_bg_owner') THEN CREATE ROLE medicuria_identity_bg_owner NOLOGIN NOSUPERUSER NOBYPASSRLS; END IF;
    IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_identity_break_glass_runtime') THEN CREATE ROLE medicuria_identity_break_glass_runtime NOLOGIN NOINHERIT NOBYPASSRLS; END IF;
    IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_identity_grant_feed_reader') THEN CREATE ROLE medicuria_identity_grant_feed_reader NOLOGIN NOINHERIT NOBYPASSRLS; END IF;
   END $$;
   DROP SCHEMA IF EXISTS medicuria_identity CASCADE;
   CREATE SCHEMA medicuria_identity AUTHORIZATION medicuria_identity_bg_owner;
   GRANT USAGE ON SCHEMA medicuria_identity TO medicuria_identity_grant_feed_reader;
   CREATE TABLE medicuria_identity.workforce_grants_feed(cell_id uuid,facility_id uuid,actor_id uuid,permissions text[],active boolean,
    shift_from timestamptz,shift_until timestamptz,valid_until timestamptz);
   GRANT SELECT ON medicuria_identity.workforce_grants_feed TO medicuria_identity_grant_feed_reader;
   """);
  for(String f:List.of("break_glass_v1.sql","break_glass_care_scope_v1.sql"))exec("SET ROLE medicuria_identity_bg_owner;\n"+Files.readString(identityDb().resolve(f))+"\nRESET ROLE;");
 }
 @AfterAll static void drop()throws Exception{if(on())exec("DROP SCHEMA IF EXISTS medicuria_identity CASCADE");}

 @BeforeEach void seed()throws Exception{
  exec("INSERT INTO medicuria_identity.workforce_grants_feed SELECT '"+cell+"','"+facility+"',a,ARRAY['patient:read'],true,now()-interval '1 hour',now()+interval '8 hours',now()+interval '1 day' FROM unnest(ARRAY['"+doctor+"','"+nurse+"']::uuid[]) a;"
   +"SET ROLE medicuria_identity_bg_owner;SELECT set_config('medicuria.cell','"+cell+"',false);"
   +"INSERT INTO medicuria_identity.bg_eligible_permissions VALUES('"+cell+"','"+PERM+"');"
   +"INSERT INTO medicuria_identity.bg_authorities VALUES('"+cell+"','"+facility+"','"+doctor+"',true,false,true,now()+interval '1 day');RESET ROLE;");
 }
 private WorkforceGrantRoster roster(PatientCareScopePort care){return new WorkforceGrantRoster(source(),cell,tenant,care,Clock.systemUTC());}
 private TrustedSessionAdmission.VerifiedIdentity id(UUID actor){
  return new TrustedSessionAdmission.VerifiedIdentity("iss","aud",actor,tenant,facility,now.minusSeconds(60),now.plusSeconds(600),true,false);
 }
 private Set<UUID> patients(WorkforceGrantRoster r,UUID actor){return r.forVerifiedIdentity(id(actor)).orElseThrow().patientIds();}
 private String bg(String sql)throws SQLException{
  try(Connection c=admin();Statement s=c.createStatement()){
   s.execute("SET ROLE medicuria_identity_break_glass_runtime;SELECT set_config('medicuria.cell','"+cell+"',false);SELECT set_config('medicuria.facility','"+facility+"',false);");
   try(ResultSet r=s.executeQuery(sql)){r.next();return r.getString(1);}
  }
 }
 private void request(UUID grant,UUID actor,UUID patient)throws SQLException{
  bg("SELECT medicuria_identity.request_break_glass('"+grant+"','"+cell+"','"+facility+"','"+actor+"',ARRAY['"+PERM+"'],'unconscious patient, no care team on site','patient:"+patient+"')");
 }

 @Test void anEmergencyGrantOpensItsOnePatientAndNothingElse()throws Exception{
  var r=roster((i,t)->Set.of(own));
  assertEquals(Set.of(own),patients(r,doctor),"before the grant only the care team's patients");
  UUID grant=UUID.randomUUID();
  request(grant,doctor,stranger);
  assertEquals(Set.of(own,stranger),patients(r,doctor));
  assertFalse(patients(r,doctor).contains(other));
  assertEquals(Set.of("patient:read"),r.forVerifiedIdentity(id(doctor)).orElseThrow().capabilities(),"the grant adds a patient, never a permission");
  assertEquals(Set.of(own),patients(r,nurse),"another person is unaffected");
  assertEquals("1",bg("SELECT count(*) FROM medicuria_identity.break_glass_uses WHERE grant_id='"+grant+"' AND outcome='ALLOWED'"),"activity recorded");
  bg("SELECT medicuria_identity.revoke_break_glass('"+grant+"','"+cell+"','"+facility+"','"+doctor+"')");
  assertEquals(Set.of(own),patients(r,doctor),"ended at once");
 }
 @Test void aPersonNotAllowedToAskGetsNothing()throws Exception{
  assertThrows(SQLException.class,()->request(UUID.randomUUID(),nurse,stranger));
  assertEquals(Set.of(),patients(roster(PatientCareScopePort.UNCONFIGURED),nurse));
 }
 @Test void withoutTheCareScopeFileNormalAccessStillWorksAndNothingExtraOpens()throws Exception{
  UUID grant=UUID.randomUUID();
  request(grant,doctor,stranger);
  exec("ALTER FUNCTION medicuria_identity.break_glass_admit_patients(uuid,uuid,uuid,text) RENAME TO break_glass_admit_patients_off");
  try{assertEquals(Set.of(own),patients(roster((i,t)->Set.of(own)),doctor));}
  finally{exec("ALTER FUNCTION medicuria_identity.break_glass_admit_patients_off(uuid,uuid,uuid,text) RENAME TO break_glass_admit_patients");}
 }
}
