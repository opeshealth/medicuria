package org.medicuria.auditrelay;

import static org.junit.jupiter.api.Assertions.*;

import java.lang.reflect.Proxy;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;

/** A database that goes away: the worker gives up waiting, and says that it is not well when it lasts. Needs no database. */
class DatabaseAwayTest{
 /** A database that answers nothing, or refuses every connection while it is down. */
 private boolean down;
 private Connection open()throws SQLException{
  if(down)throw new SQLException("connection refused","08001");
  return fake(Connection.class);
 }
 private static <T> T fake(Class<T> type){
  return type.cast(Proxy.newProxyInstance(type.getClassLoader(),new Class<?>[]{type},(p,m,a)->{
   Class<?> r=m.getReturnType();
   if(r==PreparedStatement.class||r==ResultSet.class)return fake(r);
   return r==boolean.class?(Object)false:r==int.class?(Object)0:r==long.class?(Object)0L:null;
  }));
 }
 private Instant now=Instant.parse("2027-01-04T08:00:00Z");
 private final Clock clock=new Clock(){
  @Override public ZoneId getZone(){return ZoneOffset.UTC;}
  @Override public Clock withZone(ZoneId z){return this;}
  @Override public Instant instant(){return now;}
 };
 private static final Duration WAIT=Duration.ofSeconds(20);

 @Test void thePoolGivesUpOnADatabaseThatDoesNotAnswerAndAGivenValueWins(){
  var h=new com.zaxxer.hikari.HikariConfig();h.addDataSourceProperty("socketTimeout","25");
  RelayMain.limits(h);
  var p=h.getDataSourceProperties();
  assertEquals("10",p.getProperty("loginTimeout"));assertEquals("10",p.getProperty("connectTimeout"));
  assertEquals("true",p.getProperty("tcpKeepAlive"));assertEquals("25",p.getProperty("socketTimeout"));
  var other=new com.zaxxer.hikari.HikariConfig();RelayMain.limits(other);
  assertEquals("300",other.getDataSourceProperties().getProperty("socketTimeout"));
  assertEquals("7",org.postgresql.Driver.parseURL("jdbc:postgresql://db/x?socketTimeout=7",p).getProperty("socketTimeout"),"the address wins");
 }

 @Test void aWorkerWhoseOwnRecordsStayOutOfReachIsNotWellUntilOneGoodPass()throws Exception{
  var source=new Registry.Source("test-source","test","audit_events","event_id","actor_id","action",null,null,"created_at",null,Map.of(),
   List.of("cell_id","facility_id"),List.of("medicuria.cell","medicuria.facility"));
  var worker=new Relay(this::open,Map.of("test-source",this::open),List.of(source),List.of(new Evidence.Scope(UUID.randomUUID(),UUID.randomUUID())),
   new Http.AuditClient("https://audit.example",s->"token"),new Evidence.Signer("test-key",java.security.KeyPairGenerator.getInstance("Ed25519").generateKeyPair().getPrivate()),
   Relay.Policy.standard(25),clock);
  try(var health=new WorkerHealth(clock,-1)){
   worker.runOnce();assertTrue(worker.stateKept());health.round(worker.stateKept(),WAIT);
   down=true;
   for(int i=0;i<3;i++){worker.runOnce();assertFalse(worker.stateKept());health.round(worker.stateKept(),WAIT);}
   assertTrue(health.alive(),"a short fault is no reason to restart");
   now=now.plus(WorkerHealth.HUNG).plus(WAIT).plusSeconds(1);
   worker.runOnce();health.round(worker.stateKept(),WAIT);
   assertFalse(health.alive());
   down=false;
   worker.runOnce();assertTrue(worker.stateKept());health.round(worker.stateKept(),WAIT);
   assertTrue(health.alive(),"one good pass makes it well again");
  }
 }

 @Test void aSourceThatIsAwayIsAFinishedPass()throws Exception{
  var source=new Registry.Source("test-source","test","audit_events","event_id","actor_id","action",null,null,"created_at",null,Map.of(),
   List.of("cell_id","facility_id"),List.of("medicuria.cell","medicuria.facility"));
  var worker=new Relay(this::open,Map.of("test-source",()->{throw new SQLException("source away","08001");}),List.of(source),List.of(new Evidence.Scope(UUID.randomUUID(),UUID.randomUUID())),
   new Http.AuditClient("https://audit.example",s->"token"),new Evidence.Signer("test-key",java.security.KeyPairGenerator.getInstance("Ed25519").generateKeyPair().getPrivate()),
   Relay.Policy.standard(25),clock);
  worker.runOnce();
  assertTrue(worker.stateKept());
 }
}
