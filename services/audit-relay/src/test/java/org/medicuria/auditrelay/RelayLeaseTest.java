package org.medicuria.auditrelay;

import static org.junit.jupiter.api.Assertions.*;

import com.sun.net.httpserver.HttpServer;
import java.lang.reflect.Proxy;
import java.net.InetSocketAddress;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.*;

/** How long one worker holds a stream: renewed in time, not for every event, and given up as soon as another worker has it. Needs no database. */
class RelayLeaseTest{
 private static final int EVENTS=5;
 private final UUID stream=UUID.randomUUID();
 private final AtomicInteger sent=new AtomicInteger();
 private int delivered,renewed,released;
 /** False once another worker has taken the stream: the database then changes nothing for this one. */
 private volatile boolean holder=true;
 private volatile boolean losesItWhileSending;
 private volatile Duration sending=Duration.ZERO;
 private volatile Instant now=Instant.parse("2027-01-04T08:00:00Z");
 private final Clock clock=new Clock(){
  @Override public ZoneId getZone(){return ZoneOffset.UTC;}
  @Override public Clock withZone(ZoneId z){return this;}
  @Override public Instant instant(){return now;}
 };
 private HttpServer audit;

 @BeforeEach void start()throws Exception{
  audit=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
  audit.createContext("/api/v1/audit/ingest",x->{
   x.getRequestBody().readAllBytes();sent.incrementAndGet();now=now.plus(sending);
   if(losesItWhileSending)holder=false;
   x.sendResponseHeaders(201,-1);x.close();
  });
  audit.start();
 }
 @AfterEach void stop(){audit.stop(0);}

 /** The rows a statement of the relay reads, by its text. */
 private List<Object[]> rows(String sql){
  if(sql.startsWith("SELECT s.stream_id FROM"))return List.<Object[]>of(new Object[]{stream});
  if(sql.contains("fence=fence+1"))return List.<Object[]>of(new Object[]{1L});
  if(sql.contains("SET lease_owner=?,lease_until=? WHERE")){
   if(!holder)return List.of();
   renewed++;return List.<Object[]>of(new Object[]{1L});
  }
  if(sql.startsWith("SELECT source_id,"))return delivered>=EVENTS?List.of():List.<Object[]>of(new Object[]{UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),null,
   (long)delivered+1,"PATIENT_READ","SUCCESS","a".repeat(64),UUID.randomUUID(),Timestamp.from(now),"test-key","signature",0,null});
  return List.of();
 }
 private int update(String sql){
  if(sql.contains("SET lease_owner=NULL")){released++;return holder?1:0;}
  if(sql.contains("deliveries d SET status=?")){if(!holder)return 0;delivered++;return 1;}
  return 0;
 }
 private Connection open(){
  return proxy(Connection.class,(name,a)->name.equals("prepareStatement")?statement((String)a[0]):null);
 }
 private PreparedStatement statement(String sql){
  return proxy(PreparedStatement.class,(name,a)->name.equals("executeQuery")?result(rows(sql)):name.equals("executeUpdate")?(Object)update(sql):null);
 }
 private static ResultSet result(List<Object[]> rows){
  int[] at={-1};
  return proxy(ResultSet.class,(name,a)->name.equals("next")?(Object)(++at[0]<rows.size()):name.startsWith("get")?rows.get(at[0])[(Integer)a[0]-1]:null);
 }
 private interface Answer{Object to(String method,Object[] args);}
 private static <T> T proxy(Class<T> type,Answer answer){
  return type.cast(Proxy.newProxyInstance(type.getClassLoader(),new Class<?>[]{type},(p,m,a)->answer.to(m.getName(),a)));
 }
 private Relay.Summary pass()throws Exception{
  var source=new Registry.Source("test-source","test","audit_events","event_id","actor_id","action",null,null,"created_at",null,Map.of(),
   List.of("cell_id","facility_id"),List.of("medicuria.cell","medicuria.facility"));
  // The source is not connected: only the delivery of what already waits is looked at here.
  return new Relay(this::open,Map.of(),List.of(source),List.of(new Evidence.Scope(UUID.randomUUID(),UUID.randomUUID())),
   new Http.AuditClient("http://127.0.0.1:"+audit.getAddress().getPort(),s->"token"),
   new Evidence.Signer("test-key",java.security.KeyPairGenerator.getInstance("Ed25519").generateKeyPair().getPrivate()),
   Relay.Policy.standard(1000),clock).runOnce();
 }

 @Test void aQuickRunRenewsNothing()throws Exception{
  assertEquals(EVENTS,pass().delivered());
  assertEquals(EVENTS,sent.get());assertEquals(0,renewed);assertEquals(1,released);
 }
 @Test void aSlowRunRenewsBeforeTheSixtySecondsEnd()throws Exception{
  sending=Duration.ofSeconds(20);
  // Sent at 0, 20, 40, 60 and 80 seconds: renewed at 40 and at 80.
  assertEquals(EVENTS,pass().delivered());
  assertEquals(2,renewed);
 }
 @Test void aWorkerThatLostTheStreamStopsAtOnceAndCountsNothing()throws Exception{
  losesItWhileSending=true;
  var r=pass();
  assertEquals(1,sent.get(),"the same event is not sent again");
  assertEquals(0,r.delivered());assertEquals(0,delivered);
 }
}
