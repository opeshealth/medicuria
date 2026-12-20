package org.medicuria.consent;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/** V1140/R1140 portal CARE_TEAM_READ choice on a REAL PostgreSQL as the restricted runtime role (FORCE RLS). Synthetic ids only. */
final class PortalCareTeamChoicesPgIntegrationTest {
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private final UUID tenant=UUID.randomUUID(),fac=UUID.randomUUID(),relay=UUID.randomUUID(),doctor=UUID.randomUUID();
 private final Instant t0=Instant.parse("2026-12-19T08:00:00Z");

 private static synchronized void overlay()throws Exception{
  try(Connection c=admin();ResultSet r=c.createStatement().executeQuery("SELECT 1 FROM pg_policies WHERE policyname='portal_care_team_choices_select'")){
   if(!r.next())c.createStatement().execute(Files.readString(Path.of("db/runtime-authority/R1140__portal_care_team_choice_runtime_scope.sql")));
  }
 }
 private void ready()throws Exception{Assumptions.assumeTrue("1".equals(env("MEDICURIA_CC_PG_TEST")));overlay();}
 private TrustedAccessContext who(UUID actor,UUID f){return new TrustedAccessContext(tenant,f,actor,Set.of("encounter.read"),Set.of());}
 private PortalCareTeamChoices store(){return new PortalCareTeamChoices(a->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;});}
 private long openings(UUID patient)throws SQLException{
  try(Connection c=admin();PreparedStatement s=c.prepareStatement("SELECT count(*) FROM chart_openings_against_portal_choice WHERE tenant_id=? AND patient_id=?")){
   s.setObject(1,tenant);s.setObject(2,patient);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}
  }
 }

 @Test void unsetMeansAllowedAndNothingIsRecorded()throws Exception{
  ready();UUID p=UUID.randomUUID();
  assertFalse(store().openedAgainstChoice(who(doctor,fac),p,UUID.randomUUID()));
  assertEquals(0,openings(p));
 }
 @Test void withdrawalFlagsAndRecordsTheOpeningButNeverRefusesIt()throws Exception{
  ready();UUID p=UUID.randomUUID(),enc=UUID.randomUUID();
  assertEquals(PortalCareTeamChoices.Outcome.RECORDED,store().record(who(relay,fac),UUID.randomUUID(),p,false,t0));
  assertTrue(store().openedAgainstChoice(who(doctor,fac),p,enc));
  assertEquals(1,openings(p));
  try(Connection c=admin();PreparedStatement s=c.prepareStatement("SELECT opened_by,encounter_id FROM chart_openings_against_portal_choice WHERE tenant_id=? AND patient_id=?")){
   s.setObject(1,tenant);s.setObject(2,p);
   try(ResultSet r=s.executeQuery()){assertTrue(r.next());assertEquals(doctor,r.getObject(1,UUID.class));assertEquals(enc,r.getObject(2,UUID.class));}
  }
 }
 @Test void newestChoiceWinsAndRedeliveryChangesNothing()throws Exception{
  ready();UUID p=UUID.randomUUID(),withdrawn=UUID.randomUUID(),regiven=UUID.randomUUID();
  store().record(who(relay,fac),withdrawn,p,false,t0);
  assertEquals(PortalCareTeamChoices.Outcome.DUPLICATE,store().record(who(relay,fac),withdrawn,p,false,t0));
  store().record(who(relay,fac),regiven,p,true,t0.plusSeconds(60));
  assertFalse(store().openedAgainstChoice(who(doctor,fac),p,UUID.randomUUID()));
  assertEquals(0,openings(p));
 }
 @Test void anotherFacilityDoesNotSeeTheChoice()throws Exception{
  ready();UUID p=UUID.randomUUID();
  store().record(who(relay,fac),UUID.randomUUID(),p,false,t0);
  assertFalse(store().openedAgainstChoice(who(doctor,UUID.randomUUID()),p,UUID.randomUUID()));
 }
 @Test void choicesAndOpeningsAreAppendOnly()throws Exception{
  ready();UUID p=UUID.randomUUID();
  store().record(who(relay,fac),UUID.randomUUID(),p,false,t0);
  try(Connection c=admin()){
   assertThrows(SQLException.class,()->c.createStatement().executeUpdate("UPDATE portal_care_team_choices SET given=true WHERE patient_id='"+p+"'"));
   assertThrows(SQLException.class,()->c.createStatement().executeUpdate("DELETE FROM portal_care_team_choices WHERE patient_id='"+p+"'"));
  }
 }
 @Test void relayBodyParsing(){
  UUID e=UUID.randomUUID(),p=UUID.randomUUID();
  Map<String,Object> body=new HashMap<>(Map.of("eventId",e.toString(),"cellId",tenant.toString(),"facilityId",fac.toString(),
   "eventType","m18.consent_choice.WITHDRAWN_CARE_TEAM_READ","createdAt","2026-12-19T08:00:00.000000Z",
   "payload",Map.of("subjectRef",p.toString(),"consentCode","CARE_TEAM_READ","given",false)));
  var c=PortalConsentEventsHttpHandler.parse(body);
  assertEquals(p,c.patient());assertFalse(c.given());assertEquals(e,c.eventId());
  body.put("payload",Map.of("subjectRef",p.toString(),"consentCode","SMS_MESSAGES","given",false));
  assertNull(PortalConsentEventsHttpHandler.parse(body),"other consents are ignored here");
  body.put("eventType","m18.account.INVITE");
  assertThrows(IllegalArgumentException.class,()->PortalConsentEventsHttpHandler.parse(body));
 }
}
