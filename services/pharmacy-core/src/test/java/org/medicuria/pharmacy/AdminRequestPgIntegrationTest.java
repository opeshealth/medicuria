package org.medicuria.pharmacy;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.PlatformTransactionManager;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;

/** "Ask the administrator" against PostgreSQL as the restricted runtime role with FORCE RLS. SYNTHETIC data only. */
@SpringBootTest(classes={Db.class,AdminRequestService.class,AdminRequestPgIntegrationTest.Cfg.class},
 webEnvironment=SpringBootTest.WebEnvironment.NONE,properties={"medicuria.pharmacy.db-runtime-role=medicuria_pharmacy_runtime","medicuria.pharmacy.facility-zone=UTC"})
class AdminRequestPgIntegrationTest {
 static final PgFixture.GateEnv ENV=new PgFixture.GateEnv();
 @Configuration(proxyBeanMethods=false)
 static class Cfg {
  @Bean Clock clock(){return Clock.systemUTC();}
  @Bean javax.sql.DataSource dataSource(){return PgFixture.runtime();}
  @Bean JdbcTemplate jdbc(javax.sql.DataSource d){return new JdbcTemplate(d);}
  @Bean PlatformTransactionManager tx(javax.sql.DataSource d){return new DataSourceTransactionManager(d);}
  @Bean tools.jackson.databind.json.JsonMapper mapper(){return tools.jackson.databind.json.JsonMapper.builder().build();}
  @Bean PharmacyModuleGate gate(){return new PharmacyModuleGate(ENV);}
 }
 @Autowired AdminRequestService service;@Autowired Db db;
 UUID cell,fac;Actor asker,outsider,otherFacility;

 @BeforeAll static void schema()throws Exception{assumeTrue("1".equals(System.getenv("MEDICURIA_PHARMACY_PG_TEST")));PgFixture.applySchema();}
 @BeforeEach void scope(){
  assumeTrue("1".equals(System.getenv("MEDICURIA_PHARMACY_PG_TEST")));
  ENV.values.clear();ENV.enable();
  cell=UUID.randomUUID();fac=UUID.randomUUID();
  asker=new Actor(UUID.randomUUID(),cell,fac,Set.of(Perm.READ));
  outsider=new Actor(UUID.randomUUID(),cell,fac,Set.of(Perm.FEED));
  otherFacility=new Actor(UUID.randomUUID(),cell,UUID.randomUUID(),Set.of(Perm.READ));
 }

 @Test void requestIsStoredAuditedHandedOffAndReplayedOnRetry(){
  UUID key=UUID.randomUUID(),colleague=UUID.randomUUID();
  var body=new AdminRequestService.NewAdminRequest(colleague,"Give dispensing rights from Monday");
  Reply first=service.create(asker,key,body);
  Reply retry=service.create(asker,key,body);
  assertEquals(201,first.status());
  assertEquals(first.body(),retry.body(),"a retry after a lost reply makes no duplicate");
  List<Map<String,Object>> rows=service.list(asker);
  assertEquals(1,rows.size());
  assertEquals("SENT",rows.getFirst().get("status"));
  Long outbox=new JdbcTemplate(PgFixture.admin()).queryForObject("SELECT count(*) FROM "+Db.S+"outbox WHERE event_type='m13.admin_request.requested' AND cell_id=? AND facility_id=?",Long.class,cell,fac);
  Long audit=db.scoped(asker,()->db.jdbc.queryForObject("SELECT count(*) FROM "+Db.S+"audit_events WHERE aggregate_type='ADMIN_REQUEST'",Long.class));
  assertEquals(1L,outbox);assertEquals(1L,audit);
 }

 @Test void sameKeyDifferentRequestIsACollision(){
  UUID key=UUID.randomUUID();
  service.create(asker,key,new AdminRequestService.NewAdminRequest(UUID.randomUUID(),"Reset the PIN please"));
  Violation v=assertThrows(Violation.class,()->service.create(asker,key,new AdminRequestService.NewAdminRequest(UUID.randomUUID(),"Something else entirely")));
  assertEquals("idempotency_collision",v.getMessage());
 }

 @Test void wrongPermissionAndShortTextAreRefused(){
  assertThrows(Violation.class,()->service.create(outsider,UUID.randomUUID(),new AdminRequestService.NewAdminRequest(UUID.randomUUID(),"Give rights please")));
  assertThrows(Violation.class,()->service.create(asker,UUID.randomUUID(),new AdminRequestService.NewAdminRequest(UUID.randomUUID(),"no")));
 }

 @Test void anotherFacilityCannotSeeTheRequest(){
  service.create(asker,UUID.randomUUID(),new AdminRequestService.NewAdminRequest(UUID.randomUUID(),"Remove access for the night shift"));
  assertTrue(service.list(otherFacility).isEmpty());
 }
 @Test void anotherPersonClosesOnceTheAskerCannotAndClosingIsFinal(){
  Actor admin=new Actor(UUID.randomUUID(),cell,fac,Set.of(Perm.READ,Perm.CONFIG_REVIEW));
  Actor askerReviewer=new Actor(asker.id(),cell,fac,Set.of(Perm.READ,Perm.CONFIG_REVIEW));
  UUID id=Db.uuid(((Map<?,?>)service.create(asker,UUID.randomUUID(),new AdminRequestService.NewAdminRequest(UUID.randomUUID(),"Give night shift access")).body()).get("requestId"));
  assertEquals("self_approval_denied",assertThrows(Violation.class,()->service.close(askerReviewer,UUID.randomUUID(),id,new AdminRequestService.CloseAdminRequest("done it"))).getMessage());
  assertThrows(Violation.class,()->service.close(asker,UUID.randomUUID(),id,new AdminRequestService.CloseAdminRequest("done it")));
  UUID key=UUID.randomUUID();
  Reply first=service.close(admin,key,id,new AdminRequestService.CloseAdminRequest("Access given from Monday"));
  assertEquals(first.body(),service.close(admin,key,id,new AdminRequestService.CloseAdminRequest("Access given from Monday")).body());
  assertEquals("CLOSED",service.list(asker).getFirst().get("status"));
  assertEquals("invalid_transition",assertThrows(Violation.class,()->service.close(admin,UUID.randomUUID(),id,new AdminRequestService.CloseAdminRequest("again"))).getMessage());
 }
}
