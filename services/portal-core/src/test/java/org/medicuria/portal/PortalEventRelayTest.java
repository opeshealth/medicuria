package org.medicuria.portal;

import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/** Portal outbox relay (V340 + PortalOutboxDispatcher + PortalEventRelay). Config tests run everywhere; the PostgreSQL part runs with MEDICURIA_PORTAL_PG_TEST=1. */
class PortalEventRelayTest {
 private static final UUID CELL=UUID.fromString("18000000-0000-4000-8000-000000000001");
 private static final UUID FAC=UUID.fromString("18000000-0000-4000-8000-000000000002");
 private static final UUID SUBJECT=UUID.fromString("18000000-0000-4000-8000-000000000003");
 private final JsonMapper json=JsonMapper.builder().build();

 @Test void offWhenNoTargets(){assertFalse(new PortalEventRelay(json,Map.of()).enabled());}
 @Test void halfConfiguredFailsLoudly(){
  assertThrows(IllegalStateException.class,()->new PortalEventRelay(json,Map.of("MEDICURIA_PORTAL_EVENT_RELAY_TARGETS","https://clinical.example/x")));
 }
 @Test void targetsMustBeHttpsOrPrivateServiceName(){
  assertDoesNotThrow(()->PortalEventRelay.target("https://clinical.example/api/v1/clinical/portal-consent-events"));
  assertDoesNotThrow(()->PortalEventRelay.target("http://operations:8080/api/v1/operations/M37/portal-consent-events"));
  assertThrows(IllegalStateException.class,()->PortalEventRelay.target("http://operations.example.com/x"));
  assertThrows(IllegalStateException.class,()->PortalEventRelay.target("https://user@clinical.example/x"));
 }
 @Test void bodyCarriesTheEventAndItsPayloadAsAnObject(){
  var e=new PortalOutboxDispatcher.Event(UUID.randomUUID(),CELL,FAC,"m18.consent_choice.WITHDRAWN_SMS_MESSAGES",UUID.randomUUID(),
   "{\"subjectRef\":\""+SUBJECT+"\",\"consentCode\":\"SMS_MESSAGES\",\"given\":false}",1,"2026-12-19T10:00:00.000000Z");
  var m=json.readTree(new PortalEventRelay(json,Map.of()).body(e));
  assertEquals(SUBJECT.toString(),m.get("payload").get("subjectRef").asString());
  assertFalse(m.get("payload").get("given").asBoolean());
  assertEquals("2026-12-19T10:00:00.000000Z",m.get("createdAt").asString());
 }

 // ---------------------------------------------------------------- PostgreSQL
 private JdbcTemplate admin;private PortalOutboxDispatcher dispatcher;
 private void db()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_PORTAL_PG_TEST")));
  String url=System.getenv("MEDICURIA_PORTAL_TEST_JDBC_URL");
  var administrator=new DriverManagerDataSource(url,System.getenv("MEDICURIA_PORTAL_TEST_ADMIN_USER"),System.getenv("MEDICURIA_PORTAL_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(administrator);
  for(String r:List.of("medicuria_portal_runtime","medicuria_portal_dispatcher"))
   admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='"+r+"') THEN CREATE ROLE "+r+
    " LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm18-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_portal CASCADE");
  try(Connection c=administrator.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){
   for(Path f:files.sorted().toList())s.execute(Files.readString(f));
  }
  dispatcher=new PortalOutboxDispatcher(()->{Connection c=DriverManager.getConnection(url,"medicuria_portal_dispatcher","m18-ci-only");c.setAutoCommit(false);return c;},
   2,Duration.ofSeconds(1),Duration.ofSeconds(4));
 }
 private UUID event(String type,String payload){
  UUID id=UUID.randomUUID();
  admin.update("INSERT INTO medicuria_portal.audit_events(event_id,cell_id,facility_id,aggregate_type,aggregate_id,action,aggregate_version,actor_id,command_id,digest_sha256) "+
   "VALUES(?,?,?,?,?,?,1,?,?,repeat('a',64))",id,CELL,FAC,"consent_choice",UUID.randomUUID(),"X",UUID.randomUUID(),UUID.randomUUID());
  admin.update("INSERT INTO medicuria_portal.outbox(event_id,cell_id,facility_id,aggregate_id,event_type,payload) VALUES(?,?,?,?,?,?::jsonb)",
   id,CELL,FAC,UUID.randomUUID(),type,payload);
  return id;
 }
 @Test void deliversConsentEventsOnceAndOnlyThem()throws Exception{
  db();
  UUID consent=event("m18.consent_choice.WITHDRAWN_CARE_TEAM_READ","{\"subjectRef\":\""+SUBJECT+"\",\"consentCode\":\"CARE_TEAM_READ\",\"given\":false}");
  event("m18.account.INVITE","{}");
  List<PortalOutboxDispatcher.Event> seen=new ArrayList<>();
  var first=dispatcher.runOnce(UUID.randomUUID(),Instant.now(),10,30,seen::add);
  assertEquals(1,first.delivered());assertEquals(1,seen.size());assertEquals(consent,seen.getFirst().outboxId());
  assertTrue(seen.getFirst().payload().contains("CARE_TEAM_READ"));
  assertEquals(0,dispatcher.runOnce(UUID.randomUUID(),Instant.now(),10,30,seen::add).delivered());
  assertEquals(1,seen.size());
 }
 @Test void failedDeliveryIsRetriedThenDeadLetteredNeverMarkedDelivered()throws Exception{
  db();
  event("m18.consent_choice.GIVEN_SMS_MESSAGES","{\"subjectRef\":\""+SUBJECT+"\",\"consentCode\":\"SMS_MESSAGES\",\"given\":true}");
  PortalOutboxDispatcher.Sink down=e->{throw new java.io.IOException("down");};
  var r1=dispatcher.runOnce(UUID.randomUUID(),Instant.now(),10,30,down);
  assertEquals(1,r1.failed());assertEquals(0,r1.deadLettered());
  var r2=dispatcher.runOnce(UUID.randomUUID(),Instant.now().plusSeconds(10),10,30,down);
  assertEquals(1,r2.deadLettered());
  assertEquals(0L,admin.queryForObject("SELECT count(*) FROM medicuria_portal.outbox_dispatch WHERE delivered_at IS NOT NULL",Long.class));
 }
}
