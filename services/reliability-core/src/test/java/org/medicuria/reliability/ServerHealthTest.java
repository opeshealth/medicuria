package org.medicuria.reliability;

import static org.junit.jupiter.api.Assertions.*;

import com.sun.net.httpserver.HttpServer;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.time.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;
import org.medicuria.reliability.domain.Domain.*;
import org.springframework.transaction.*;

/** The live view of the server when parts of it do not answer: the database, a service, the restart rule. Needs no database. */
class ServerHealthTest {
 private static final Instant NOW=Instant.parse("2026-12-26T21:00:00Z");
 private static Actor actor(String...grants){return new Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of(grants));}
 /** A database whose every transaction ends as given, before any query. */
 private static Db database(Supplier<RuntimeException> refusal){
  return new Db(null,null,new PlatformTransactionManager(){
   public TransactionStatus getTransaction(TransactionDefinition d){throw refusal.get();}
   public void commit(TransactionStatus s){}
   public void rollback(TransactionStatus s){}
  },Clock.fixed(NOW,ZoneOffset.UTC),"medicuria_reliability_runtime");
 }
 private static ServerHealth health(Supplier<RuntimeException> refusal,ServerHealth.Probe...probes){
  return new ServerHealth(database(refusal),new BackupConfig("","",List.of()),List.of(probes));
 }
 private static RuntimeException down(){return new CannotCreateTransactionException("no connection");}

 @Test @SuppressWarnings("unchecked") void theMachineAndTheServicesAreStillShownWhenTheDatabaseIsDown(){
  Map<String,Object> v=health(ServerHealthTest::down).view(actor(Perm.SERVER_HEALTH_READ));
  assertEquals(Map.of("reachable",false),v.get("database"));
  assertNotNull(v.get("host"));assertEquals(List.of(),v.get("services"));assertEquals(NOW.toString(),v.get("serverTime"));
  Map<String,Object> errors=(Map<String,Object>)v.get("errors");
  for(String k:List.of("telemetryErrors","telemetryWarnings","openIncidents","failedBackups","failedCopies")){assertTrue(errors.containsKey(k),k);assertNull(errors.get(k),"never a zero that was not counted: "+k);}
 }
 @Test void theRightIsCheckedBeforeAnythingIsAskedAndWithoutTheDatabase(){
  AtomicBoolean asked=new AtomicBoolean();
  ServerHealth h=health(()->{asked.set(true);return down();});
  assertEquals("permission_denied",assertThrows(Violation.class,()->h.view(actor(Perm.HEALTH_READ))).getMessage());
  assertFalse(asked.get());
 }
 @Test void aRefusedDatabaseRoleOrAFaultOfOursIsNotCalledADatabaseThatIsDown(){
  Actor a=actor(Perm.SERVER_HEALTH_READ);
  assertEquals("database_role_denied",assertThrows(Violation.class,()->health(()->new Violation("database_role_denied")).view(a)).getMessage());
  assertThrows(IllegalStateException.class,()->health(()->new IllegalStateException("fault")).view(a));
 }
 @Test void aStoppedServiceKeepsTheTimeItLastWorkedAndOneNeverSeenUpHasNone()throws Exception{
  HttpServer s=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  s.createContext("/",x->{x.sendResponseHeaders(401,-1);x.close();});s.start();
  String url="http://127.0.0.1:"+s.getAddress().getPort()+"/";
  ServerHealth h=health(ServerHealthTest::down);
  var watched=new ServerHealth.Probe("audit-core",url);
  Map<String,Object> up=h.probe(watched).join();
  assertEquals(true,up.get("up"));assertEquals(NOW.toString(),up.get("lastUpAt"));
  s.stop(0);
  Map<String,Object> stopped=h.probe(watched).join(),never=h.probe(new ServerHealth.Probe("portal-core",url)).join();
  assertEquals(false,stopped.get("up"));assertEquals(NOW.toString(),stopped.get("lastUpAt"));
  assertTrue(never.containsKey("lastUpAt"));assertNull(never.get("lastUpAt"));
 }
 @Test void theRestartRuleIsToldOnlyWhenTheInstallationGaveIt(){
  assertEquals(true,ServerHealth.restarts("unless-stopped"));assertEquals(true,ServerHealth.restarts("always"));
  assertEquals(true,ServerHealth.restarts("on-failure:5"));assertEquals(false,ServerHealth.restarts("no"));
  assertNull(ServerHealth.restarts(""));assertNull(ServerHealth.restarts(null));assertNull(ServerHealth.restarts("perhaps"));
  ServerHealth h=health(ServerHealthTest::down);Actor a=actor(Perm.SERVER_HEALTH_READ);
  assertFalse(h.view(a).containsKey("automaticRestart"));
  h.automaticRestart=true;assertEquals(true,h.view(a).get("automaticRestart"));
 }
}
