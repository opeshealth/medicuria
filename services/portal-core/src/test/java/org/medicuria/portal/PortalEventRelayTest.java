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

 private static Map<String,String> clients(String targets,String endpoint,String ids,String audiences,String secrets){
  return Map.of("MEDICURIA_PORTAL_EVENT_RELAY_TARGETS",targets,"MEDICURIA_PORTAL_DISPATCHER_JDBC_URL","jdbc:postgresql://db/portal","MEDICURIA_PORTAL_DISPATCHER_USER","medicuria_portal_dispatcher",
   "MEDICURIA_PORTAL_DISPATCHER_PASSWORD_FILE","/run/pw","MEDICURIA_PORTAL_EVENT_RELAY_TOKEN_ENDPOINT",endpoint,"MEDICURIA_PORTAL_EVENT_RELAY_CLIENT_IDS",ids,
   "MEDICURIA_PORTAL_EVENT_RELAY_AUDIENCES",audiences,"MEDICURIA_PORTAL_EVENT_RELAY_CLIENT_SECRET_FILES",secrets);
 }
 @Test void everyTargetNeedsItsOwnClient(){
  String two="https://clinical.example/a,https://operations.example/b",endpoint="https://issuer.example/token";
  assertEquals(2,PortalEventRelay.config(clients(two,endpoint,"a,b","x,y","/s/a,/s/b")).orElseThrow().clients().size());
  assertThrows(IllegalStateException.class,()->PortalEventRelay.config(clients(two,endpoint,"a","x,y","/s/a,/s/b")));
  assertThrows(IllegalStateException.class,()->PortalEventRelay.config(clients(two,endpoint,"a,b","x,","/s/a,/s/b")));
  assertThrows(IllegalStateException.class,()->PortalEventRelay.config(clients(two,"http://issuer.example/token","a,b","x,y","/s/a,/s/b")));
 }
 /** Chart and SMS sender on this machine: each keeps the event ids it took, as the real receivers do. */
 private static final class Receivers implements AutoCloseable{
  final com.sun.net.httpserver.HttpServer server;final Set<String> away=java.util.concurrent.ConcurrentHashMap.newKeySet();
  final Map<String,Set<String>> kept=new java.util.concurrent.ConcurrentHashMap<>();final List<String> calls=Collections.synchronizedList(new ArrayList<>());
  volatile int tokens;
  Receivers()throws Exception{
   server=com.sun.net.httpserver.HttpServer.create(new java.net.InetSocketAddress("127.0.0.1",0),0);
   server.createContext("/token",x->{
    String form=new String(x.getRequestBody().readAllBytes()),who=new String(Base64.getDecoder().decode(x.getRequestHeaders().getFirst("Authorization").substring(6)));
    boolean good=form.contains("medicuria_facility="+FAC)&&form.contains("medicuria_cell="+CELL)&&(who.equals("chart:secret-chart")&&form.contains("audience=clinical&")||who.equals("sms:secret-sms")&&form.contains("audience=operations&"));
    tokens++;answer(x,good&&!away.contains("token")?200:401,"{\"access_token\":\""+who.split(":")[0]+"-token\",\"expires_in\":900}");
   });
   for(String name:List.of("chart","sms"))server.createContext("/"+name,x->{
    String body=new String(x.getRequestBody().readAllBytes());
    int status=!("Bearer "+name+"-token").equals(x.getRequestHeaders().getFirst("Authorization"))?403:away.contains(name)?503:200;
    calls.add(name+" "+status);
    if(status==200)kept.computeIfAbsent(name,k->java.util.concurrent.ConcurrentHashMap.newKeySet()).add(body.replaceAll(".*\"eventId\":\"([^\"]+)\".*","$1"));
    answer(x,status,"{}");
   });
   server.start();
  }
  private static void answer(com.sun.net.httpserver.HttpExchange x,int status,String body)throws java.io.IOException{
   byte[] b=body.getBytes();x.sendResponseHeaders(status,b.length);x.getResponseBody().write(b);x.close();}
  java.net.URI at(String path){return java.net.URI.create("http://127.0.0.1:"+server.getAddress().getPort()+path);}
  int kept(String name){return kept.getOrDefault(name,Set.of()).size();}
  @Override public void close(){server.stop(0);}
 }
 private PortalOutboxDispatcher.Sink sink(Receivers r,Path dir)throws Exception{
  Files.writeString(dir.resolve("chart"),"secret-chart\n");Files.writeString(dir.resolve("sms"),"secret-sms");
  var config=new PortalEventRelay.Config(List.of(r.at("/chart"),r.at("/sms")),"jdbc:postgresql://db/portal","u",dir,null,r.at("/token"),
   List.of(new PortalEventRelay.Client("chart","clinical",dir.resolve("chart")),new PortalEventRelay.Client("sms","operations",dir.resolve("sms"))));
  return new PortalEventRelay(json,Map.of()).sink(java.net.http.HttpClient.newHttpClient(),config);
 }
 private static PortalOutboxDispatcher.Event choice(){
  return new PortalOutboxDispatcher.Event(UUID.randomUUID(),CELL,FAC,"m18.consent_choice.WITHDRAWN_CARE_TEAM_READ",UUID.randomUUID(),
   "{\"subjectRef\":\""+SUBJECT+"\",\"consentCode\":\"CARE_TEAM_READ\",\"given\":false}",1,"2026-12-19T10:00:00.000000Z");
 }
 @Test void eachReceiverGetsTheChoiceWithItsOwnTokenAndARepeatAddsNothing(@org.junit.jupiter.api.io.TempDir Path dir)throws Exception{
  try(Receivers r=new Receivers()){
   var sink=sink(r,dir);var e=choice();
   sink.publish(e);sink.publish(e);
   assertEquals(1,r.kept("chart"));assertEquals(1,r.kept("sms"));
   assertEquals(List.of("chart 200","sms 200","chart 200","sms 200"),r.calls);
   assertEquals(2,r.tokens,"one token per receiver, kept until it runs out");
  }
 }
 @Test void aReceiverThatIsAwayGetsTheChoiceLaterAndHoldsNobodyBack(@org.junit.jupiter.api.io.TempDir Path dir)throws Exception{
  try(Receivers r=new Receivers()){
   var sink=sink(r,dir);var e=choice();
   r.away.add("chart");
   assertThrows(PortalOutboxDispatcher.Waiting.class,()->sink.publish(e));
   assertEquals(0,r.kept("chart"));assertEquals(1,r.kept("sms"),"the SMS sender already knows");
   r.away.clear();sink.publish(e);
   assertEquals(1,r.kept("chart"));assertEquals(1,r.kept("sms"));
   r.away.add("token");
   var f=choice();sink.publish(f);   // the tokens held are still good
   assertEquals(2,r.kept("chart"));
  }
 }
 @Test void noSignInOrNoSecretFileMeansWaiting(@org.junit.jupiter.api.io.TempDir Path dir)throws Exception{
  try(Receivers r=new Receivers()){
   var sink=sink(r,dir);r.away.add("token");
   assertThrows(PortalOutboxDispatcher.Waiting.class,()->sink.publish(choice()));
   r.away.clear();Files.delete(dir.resolve("chart"));
   assertThrows(PortalOutboxDispatcher.Waiting.class,()->sink.publish(choice()));
   assertEquals(1,r.kept("sms"));assertEquals(0,r.kept("chart"));
  }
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
   for(Path f:files.sorted(java.util.Comparator.comparingInt(f->Integer.parseInt(f.getFileName().toString().replaceAll("^V(\\d+)__.*$","$1")))).toList())s.execute(Files.readString(f));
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
 /** Two workers share the dispatch table: each takes its own events, and the staff notices leave out what is older than their limit. */
 @Test void theStaffNoticesTakeOnlyRecentPatientRequestsAndLeaveChoicesAlone()throws Exception{
  db();
  String url=System.getenv("MEDICURIA_PORTAL_TEST_JDBC_URL");
  var notices=new PortalStaffNotices(json,Map.of(),CellPlacements.from(k->null)).dispatcher(()->{Connection c=DriverManager.getConnection(url,"medicuria_portal_dispatcher","m18-ci-only");c.setAutoCommit(false);return c;});
  UUID message=event("m18.thread.OPEN","{}"),family=event("m18.proxy_request.REQUESTED","{}"),choice=event("m18.consent_choice.GIVEN_SMS_MESSAGES","{}");
  event("m18.thread.REPLY","{}");
  List<UUID> staff=new ArrayList<>(),relay=new ArrayList<>();
  assertEquals(0,notices.runOnce(UUID.randomUUID(),Instant.now().plus(Duration.ofDays(8)),10,30,e->staff.add(e.outboxId())).delivered(),"a week old: no longer announced");
  dispatcher.runOnce(UUID.randomUUID(),Instant.now(),10,30,e->relay.add(e.outboxId()));
  notices.runOnce(UUID.randomUUID(),Instant.now(),10,30,e->staff.add(e.outboxId()));
  assertEquals(List.of(choice),relay);assertEquals(Set.of(message,family),new HashSet<>(staff));assertEquals(2,staff.size());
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
 /** Every choice made before the relay was switched on is handed over at its first runs, and one that waits long is still there: never dead-lettered. */
 @Test void earlierChoicesCatchUpAndAWaitingChoiceIsNeverGivenUp()throws Exception{
  db();
  List<UUID> made=new ArrayList<>();
  for(int i=0;i<25;i++)made.add(event("m18.consent_choice.WITHDRAWN_SMS_MESSAGES","{\"subjectRef\":\""+SUBJECT+"\",\"consentCode\":\"SMS_MESSAGES\",\"given\":false}"));
  Instant at=Instant.now();
  for(int i=0;i<30;i++){var r=dispatcher.runOnce(UUID.randomUUID(),at=at.plusSeconds(10),10,5,e->{throw new PortalOutboxDispatcher.Waiting("away");});assertEquals(0,r.deadLettered());}
  assertEquals(0L,admin.queryForObject("SELECT count(*) FROM medicuria_portal.outbox_dispatch WHERE dead_lettered_at IS NOT NULL",Long.class));
  Set<UUID> seen=new HashSet<>();
  for(int i=0;i<5;i++)dispatcher.runOnce(UUID.randomUUID(),at=at.plusSeconds(10),10,30,e->seen.add(e.outboxId()));
  assertEquals(new HashSet<>(made),seen);
 }
}
