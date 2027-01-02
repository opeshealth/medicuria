package org.medicuria.fleet;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.fleet.Db.Reply;
import org.medicuria.fleet.domain.Domain;
import org.medicuria.fleet.domain.Domain.*;
import tools.jackson.databind.json.JsonMapper;

/** Real PostgreSQL integration (disposable 18.x, restricted runtime role, forced RLS). Opt-in: MEDICURIA_FLEET_PG_TEST=1. No real infrastructure is touched: executors are simulated by test input. */
class FleetPgIntegrationTest {
 static String url,adminUrl,adminUser,adminPassword,runtimeUser="medicuria_fleet_runtime",runtimePassword="m39-ci-only";
 static final String ROUTING_KEY="r".repeat(48);
 static class MutableClock extends Clock {
  volatile Instant now=Instant.parse("2026-11-07T06:00:00Z");
  public ZoneId getZone(){return ZoneOffset.UTC;}public Clock withZone(ZoneId z){return this;}public Instant instant(){return now;}
 }
 MutableClock clock;Db db;ReleaseService releases;FleetService fleet;RoutingService routing;MigrationService migrations;CellFenceService fences;JdbcTemplate admin;DataSource runtimeDs;
 final UUID plane=UUID.randomUUID(),unit=UUID.randomUUID();
 Actor ops,approver,gateway;final UUID workerId=UUID.randomUUID();
 Actor worker(UUID cell){return new Actor(workerId,plane,unit,Set.of(Perm.FENCE_REPORT),Set.of(),cell);}

 static Actor actor(UUID plane,UUID unit,Set<UUID> tenants,String... p){return new Actor(UUID.randomUUID(),plane,unit,Set.of(p),tenants);}
 @BeforeAll static void env(){
  assumeTrue("1".equals(System.getenv("MEDICURIA_FLEET_PG_TEST")),"set MEDICURIA_FLEET_PG_TEST=1 with disposable PostgreSQL");
  url=System.getenv("MEDICURIA_FLEET_TEST_JDBC_URL");adminUrl=System.getenv().getOrDefault("MEDICURIA_FLEET_TEST_ADMIN_JDBC_URL",url);
  adminUser=System.getenv("MEDICURIA_FLEET_TEST_ADMIN_USER");adminPassword=System.getenv("MEDICURIA_FLEET_TEST_ADMIN_PASSWORD");
 }
 @BeforeEach void setUp()throws Exception{
  DriverManagerDataSource ads=new DriverManagerDataSource(adminUrl,adminUser,adminPassword);admin=new JdbcTemplate(ads);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_fleet_runtime') THEN CREATE ROLE medicuria_fleet_runtime LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '"+runtimePassword+"'; END IF; END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_fleet CASCADE");
  try(Connection c=ads.getConnection();Statement s=c.createStatement()){for(String f:List.of("V001__m39_fleet.sql","V002__cell_config_versions.sql","V003__cell_fence_orders.sql","V004__fence_report_exact_cell.sql","V006__m39_second_person_of_installations_is_a_setting.sql"))s.execute(Files.readString(Path.of("db","migration",f)));}
  DriverManagerDataSource rds=new DriverManagerDataSource(url,runtimeUser,runtimePassword);runtimeDs=rds;
  clock=new MutableClock();
  db=new Db(new JdbcTemplate(rds),JsonMapper.builder().build(),new DataSourceTransactionManager(rds),clock,"medicuria_fleet_runtime");
  releases=new ReleaseService(db);fleet=new FleetService(db,releases);routing=new RoutingService(db,ROUTING_KEY);fences=new CellFenceService(db);migrations=new MigrationService(db,routing,fences);
  ops=actor(plane,unit,Set.of(),Perm.TENANT_REQUEST,Perm.CELL_OPERATE,Perm.QUALIFY_RECORD,Perm.HEALTH_REPORT,Perm.ROUTE_MANAGE,Perm.FLEET_READ,Perm.RELEASE_MANAGE,Perm.ROLLOUT_OPERATE,Perm.MIGRATION_PLAN,Perm.MIGRATION_OPERATE);
  approver=actor(plane,unit,Set.of(),Perm.TENANT_APPROVE,Perm.QUALIFY_COMPLETE,Perm.RELEASE_APPROVE,Perm.MIGRATION_APPROVE,Perm.FLEET_READ,Perm.ROUTE_READ);
  gateway=actor(plane,unit,Set.of(),Perm.ROUTE_READ);
 }
 static UUID k(){return UUID.randomUUID();}
 @SuppressWarnings("unchecked") Map<String,Object> body(Reply r){return (Map<String,Object>)r.body();}
 Reply ok(Reply r){assertTrue(r.status()<300,r.status()+" "+r.body());return r;}
 static UUID id(Map<String,Object> m){return m.get("id") instanceof UUID u?u:UUID.fromString((String)m.get("id"));}
 static long ver(Map<String,Object> m){return ((Number)m.get("version")).longValue();}
 String code(Runnable r){try{r.run();return "NO_ERROR";}catch(Violation v){return v.code();}}
 long count(String sql,Object...a){return admin.queryForObject(sql,Long.class,a);}
 String state(UUID cell){return admin.queryForObject("SELECT state FROM medicuria_fleet.cells WHERE id=?",String.class,cell);}
 long epoch(UUID route){return count("SELECT placement_epoch FROM medicuria_fleet.routes WHERE id=?",route);}

 FleetService.ProvisionRequest prov(String key){
  return new FleetService.ProvisionRequest("req-"+key,key,"Synthetic Hospital "+key,"eu-west","STANDARD",20,List.of("clinical-core","operations"),"DEDICATED_DATABASE","IN_REGION_ONLY",Map.of("undo","drop-synthetic"));
 }
 /** request -> approve -> apply(OK); returns [tenantId, cellId] with the cell PROVISIONING */
 UUID[] provision(String key){
  Map<String,Object> p=body(ok(fleet.requestTenant(ops,k(),prov(key))));
  p=body(ok(fleet.decideProvisioning(approver,k(),id(p),new FleetService.Decision(ver(p),true,null))));
  p=body(ok(fleet.applyProvisioning(ops,k(),id(p),new FleetService.ApplyRequest(ver(p),"OK",null))));
  UUID tenant=UUID.fromString(String.valueOf(p.get("tenantId")));
  UUID cell=admin.queryForObject("SELECT id FROM medicuria_fleet.cells WHERE tenant_id=?",UUID.class,tenant);
  return new UUID[]{tenant,cell};
 }
 void qualify(UUID cell){
  Map<String,Object> q=body(ok(fleet.startQualification(ops,k(),cell)));
  for(String c:Domain.QUALIFICATION_CHECKS)q=body(ok(fleet.recordCheck(ops,k(),id(q),new FleetService.CheckRequest(c,"PASS","ev-"+c,null))));
  ok(fleet.completeQualification(approver,k(),id(q),new FleetService.Complete(ver(q))));
 }
 void activate(UUID cell){
  Map<String,Object> c=fleet.cell(ops,cell);
  ok(fleet.transition(ops,k(),cell,new FleetService.Transition(ver(c),"ACTIVE","go live after qualification")));
 }
 void healthy(UUID cell){ok(fleet.reportHealth(ops,k(),cell,new FleetService.HealthReport("HEALTHY",clock.instant(),null)));}
 UUID[] liveCell(String key){UUID[] t=provision(key);qualify(t[1]);activate(t[1]);healthy(t[1]);return t;}
 UUID route(String rk,UUID cell){return id(body(ok(routing.createRoute(ops,k(),new RoutingService.RouteRequest(rk,cell)))));}

 // ------------------------------------------------------------------ B02 provisioning
 @Test void provisioningIsMakerCheckerIdempotentAndDeduplicated(){
  Map<String,Object> p=body(ok(fleet.requestTenant(ops,k(),prov("acme"))));
  assertEquals("approver_must_be_independent",code(()->fleet.decideProvisioning(new Actor(ops.id(),plane,unit,Set.of(Perm.TENANT_APPROVE),Set.of()),k(),id(p),new FleetService.Decision(ver(p),true,null))));
  assertEquals("permission_denied",code(()->fleet.decideProvisioning(ops,k(),id(p),new FleetService.Decision(ver(p),true,null))));
  UUID key=k();
  Reply a=fleet.requestTenant(ops,key,prov("beta")),b=fleet.requestTenant(ops,key,prov("beta"));
  assertEquals(id(body(a)),id(body(b)),"an idempotent replay returns the same request");
  assertThrows(DataAccessException.class,()->fleet.requestTenant(ops,k(),prov("beta")),"a second request for the same tenant key is a duplicate");
  assertEquals("idempotency_collision",code(()->fleet.requestTenant(ops,key,prov("gamma"))));
  assertEquals(2L,count("SELECT count(*) FROM medicuria_fleet.provisioning_requests"));
  FleetService.ProvisionRequest bad=new FleetService.ProvisionRequest("req-bad","bad-one","X","eu-west","STANDARD",20,List.of("a-b"),"SHARED_SCHEMA","IN_REGION_ONLY",Map.of("u","1"));
  assertEquals("invalid_provisioning",code(()->fleet.requestTenant(ops,k(),bad)));            // shared storage is not an option
 }
 /** V006: one person does both steps only after two people switched the rule off; the stamp never comes from the writer. */
 @Test void onePersonDecidesOnlyAfterTwoPeopleSwitchedTheRuleOff(){
  FacilitySettings fs=new FacilitySettings(db);
  Actor it=new Actor(ops.id(),plane,unit,Set.of(Perm.TENANT_REQUEST,Perm.TENANT_APPROVE,Perm.RELEASE_MANAGE,Perm.CONFIG_MANAGE),Set.of()),director=actor(plane,unit,Set.of(),Perm.CONFIG_APPROVE);
  Map<String,Object> p=body(ok(fleet.requestTenant(it,k(),prov("alone"))));
  assertEquals("approver_must_be_independent",code(()->fleet.decideProvisioning(it,k(),id(p),new FleetService.Decision(ver(p),true,null))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_fleet.provisioning_requests SET status='APPROVED',approved_by=requested_by,single_person_allowed=true,version=version+1 WHERE id=?",id(p)));
  String key="installation_request_needs_second_person";var off=new FacilitySettings.Change(0,0L,"One technician on site");
  assertEquals("permission_denied",code(()->fs.change(approver,k(),key,off)));
  assertEquals(202,fs.change(it,k(),key,off).status());
  assertEquals("second_person_required",code(()->fs.change(it,k(),key,off)));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_fleet.facility_settings"));
  assertEquals(200,fs.change(director,k(),key,off).status());
  ok(fleet.decideProvisioning(it,k(),id(p),new FleetService.Decision(ver(p),true,null)));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_fleet.provisioning_requests WHERE id=? AND single_person_allowed",id(p)));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_fleet.audit_events WHERE action='APPROVE_WITHOUT_SECOND_PERSON'"));
  // Switching on takes one person; the history keeps both changes and is permanent.
  assertEquals(200,fs.change(it,k(),key,new FacilitySettings.Change(1,1L,"A second technician started")).status());
  assertEquals(2,((List<?>)new SettingHistory(db).list(it,null,null,null,0,50).get("items")).size());
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_fleet.facility_setting_history"));
 }
 @Test void executorFailureCreatesNothingAndRollbackIsRefusedOnceActive(){
  Map<String,Object> p=body(ok(fleet.requestTenant(ops,k(),prov("acme"))));
  p=body(ok(fleet.decideProvisioning(approver,k(),id(p),new FleetService.Decision(ver(p),true,null))));
  p=body(ok(fleet.applyProvisioning(ops,k(),id(p),new FleetService.ApplyRequest(ver(p),"FAILED","database_unreachable"))));
  assertEquals("FAILED",p.get("status"));assertEquals(0L,count("SELECT count(*) FROM medicuria_fleet.tenants"));assertEquals(0L,count("SELECT count(*) FROM medicuria_fleet.cells"));
  Map<String,Object> q=body(ok(fleet.requestTenant(ops,k(),prov("beta"))));
  q=body(ok(fleet.decideProvisioning(approver,k(),id(q),new FleetService.Decision(ver(q),true,null))));
  q=body(ok(fleet.applyProvisioning(ops,k(),id(q),new FleetService.ApplyRequest(ver(q),"OK",null))));
  Map<String,Object> rb=body(ok(fleet.rollbackProvisioning(ops,k(),id(q),new FleetService.RollbackRequest(ver(q),"Customer cancelled before go-live"))));
  assertEquals("ROLLED_BACK",rb.get("status"));assertEquals("RETIRED",admin.queryForObject("SELECT state FROM medicuria_fleet.cells",String.class));
  UUID[] live=liveCell("gamma");
  Map<String,Object> g=fleet.provisioningList(ops,"APPLIED",0,10).get("items") instanceof List<?> l?(Map<String,Object>)l.getFirst():null;
  assertEquals("irreversible",code(()->fleet.rollbackProvisioning(ops,k(),id(g),new FleetService.RollbackRequest(ver(g),"Too late to roll back"))));
  assertEquals("ACTIVE",state(live[1]));
 }

 // ------------------------------------------------------------------ B03 isolation
 @Test void tenantScopedOperatorsSeeOnlyTheirTenantAndPlatformOperationsAreDenied(){
  UUID[] a=liveCell("acme"),b=liveCell("beta");
  Actor scoped=actor(plane,unit,Set.of(a[0]),Perm.FLEET_READ,Perm.ROUTE_READ,Perm.ROUTE_MANAGE,Perm.CELL_OPERATE,Perm.QUALIFY_RECORD,Perm.RELEASE_MANAGE,Perm.TENANT_REQUEST);
  @SuppressWarnings("unchecked") List<Map<String,Object>> cells=(List<Map<String,Object>>)fleet.cells(scoped,null,null,0,50).get("items");
  assertEquals(1,cells.size());assertEquals("acme-prod",cells.getFirst().get("cellKey"));
  assertEquals("not_found",code(()->fleet.cell(scoped,b[1])));
  assertEquals(1,((List<?>)fleet.tenants(scoped,0,10).get("items")).size());
  assertEquals("tenant_scope_denied",code(()->fleet.requestTenant(scoped,k(),prov("evil"))));
  assertEquals("tenant_scope_denied",code(()->releases.createManifest(scoped,k(),new ReleaseService.ManifestRequest("r1","a".repeat(64),1,2))));
  assertEquals("not_found",code(()->routing.createRoute(scoped,k(),new RoutingService.RouteRequest("beta.example",b[1]))));
  assertEquals("not_found",code(()->fleet.transition(scoped,k(),b[1],new FleetService.Transition(1,"DRAINING","trying another tenant"))));
  Actor otherPlane=actor(UUID.randomUUID(),UUID.randomUUID(),Set.of(),Perm.FLEET_READ);
  assertEquals(0,((List<?>)fleet.cells(otherPlane,null,null,0,10).get("items")).size());       // a different management plane sees nothing
 }
 @Test void databaseNeverLetsTwoCellsShareADatabaseOrCredential(){
  UUID[] a=provision("acme");
  assertThrows(DataAccessException.class,()->admin.update("INSERT INTO medicuria_fleet.cells(id,cell_id,facility_id,tenant_id,cell_key,environment,region,tier,capacity_units,state,database_ref,credential_ref,created_by,version) "+
   "SELECT gen_random_uuid(),cell_id,facility_id,tenant_id,'acme-dr','DR',region,tier,capacity_units,'PROVISIONING',database_ref,'cred/other',created_by,1 FROM medicuria_fleet.cells WHERE id=?",a[1]));
  assertThrows(DataAccessException.class,()->admin.update("INSERT INTO medicuria_fleet.cells(id,cell_id,facility_id,tenant_id,cell_key,environment,region,tier,capacity_units,state,database_ref,credential_ref,created_by,version) "+
   "SELECT gen_random_uuid(),cell_id,facility_id,tenant_id,'acme-dr','DR',region,tier,capacity_units,'PROVISIONING','db/other',credential_ref,created_by,1 FROM medicuria_fleet.cells WHERE id=?",a[1]));
 }

 // ------------------------------------------------------------------ B04/B05 qualification and lifecycle
 @Test void qualificationNeedsAllEightPassingChecksAndAnIndependentCompleter(){
  UUID[] t=provision("acme");
  Map<String,Object> q=body(ok(fleet.startQualification(ops,k(),t[1])));
  assertEquals("duplicate_record",code(()->fleet.startQualification(ops,k(),t[1])));
  q=body(ok(fleet.recordCheck(ops,k(),id(q),new FleetService.CheckRequest("DATABASE","PASS","ev-1",null))));
  Map<String,Object> open=q;
  assertEquals("qualification_incomplete",code(()->fleet.completeQualification(approver,k(),id(open),new FleetService.Complete(ver(open)))));
  assertEquals("invalid_check",code(()->fleet.recordCheck(ops,k(),id(open),new FleetService.CheckRequest("DATABASE","PASS","",null))));
  assertThrows(DataAccessException.class,()->fleet.recordCheck(ops,k(),id(open),new FleetService.CheckRequest("DATABASE","PASS","ev-again",null)));    // one result per check
  for(String c:Domain.QUALIFICATION_CHECKS.subList(1,8))q=body(ok(fleet.recordCheck(ops,k(),id(q),new FleetService.CheckRequest(c,"PASS","ev-"+c,null))));
  Map<String,Object> full=q;
  assertEquals("completer_must_be_independent",code(()->fleet.completeQualification(new Actor(ops.id(),plane,unit,Set.of(Perm.QUALIFY_COMPLETE),Set.of()),k(),id(full),new FleetService.Complete(ver(full)))));
  assertEquals("invalid_transition",code(()->activate(t[1])));                                       // cannot go live before qualifying
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_fleet.cells SET state='ACTIVE' WHERE id=?",t[1]));
  ok(fleet.completeQualification(approver,k(),id(full),new FleetService.Complete(ver(full))));
  assertEquals("QUALIFIED",state(t[1]));
  activate(t[1]);assertEquals("ACTIVE",state(t[1]));
 }
 @Test void failedChecksFailTheCellAndTheDatabaseRefusesAFalsePass(){
  UUID[] t=provision("acme");
  Map<String,Object> q=body(ok(fleet.startQualification(ops,k(),t[1])));
  for(String c:Domain.QUALIFICATION_CHECKS)q=body(ok(fleet.recordCheck(ops,k(),id(q),new FleetService.CheckRequest(c,"BACKUP".equals(c)?"FAIL":"PASS","ev-"+c,null))));
  Map<String,Object> done=body(ok(fleet.completeQualification(approver,k(),id(q),new FleetService.Complete(ver(q)))));
  assertEquals("FAILED",done.get("status"));assertEquals("FAILED",state(t[1]));
  UUID[] u=provision("beta");Map<String,Object> q2=body(ok(fleet.startQualification(ops,k(),u[1])));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_fleet.qualifications SET status='PASSED',completed_by=gen_random_uuid(),completed_at=now() WHERE id=?",id(q2)));
 }
 @Test void lifecycleTransitionsFollowTheTableEvenInTheDatabase(){
  UUID[] t=liveCell("acme");
  Map<String,Object> c0=fleet.cell(ops,t[1]);Map<String,Object> c=c0;
  assertEquals("reason_required",code(()->fleet.transition(ops,k(),t[1],new FleetService.Transition(ver(c0),"DRAINING","no"))));
  assertEquals("invalid_transition",code(()->fleet.transition(ops,k(),t[1],new FleetService.Transition(ver(c0),"RETIRED","skip the drain and retire"))));
  assertEquals("invalid_transition",code(()->fleet.transition(ops,k(),t[1],new FleetService.Transition(ver(c0),"MIGRATING","manual migrate is not allowed"))));
  assertEquals("stale_version",code(()->fleet.transition(ops,k(),t[1],new FleetService.Transition(99,"DRAINING","stale version attempt"))));
  c=body(ok(fleet.transition(ops,k(),t[1],new FleetService.Transition(ver(c),"DRAINING","maintenance window"))));
  c=body(ok(fleet.transition(ops,k(),t[1],new FleetService.Transition(ver(c),"FENCED","isolating the cell"))));
  assertEquals("FENCED",c.get("state"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_fleet.cells SET state='QUALIFIED' WHERE id=?",t[1]));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_fleet.cells SET database_ref='db/stolen' WHERE id=?",t[1]));
 }

 // ------------------------------------------------------------------ B06 routing
 @SuppressWarnings("unchecked") Decision decision(Map<String,Object> m){
  return new Decision((String)m.get("routeKey"),UUID.fromString((String)m.get("cellId")),((Number)m.get("placementEpoch")).longValue(),((Number)m.get("directoryVersion")).longValue(),
   Instant.ofEpochSecond(((Number)m.get("issuedAt")).longValue()),Instant.ofEpochSecond(((Number)m.get("expiresAt")).longValue()));
 }
 @Test void routingLookupIsSignedHealthAwareAndFailsClosed(){
  UUID[] t=liveCell("acme");route("acme.prod",t[1]);
  Map<String,Object> r=routing.lookup(gateway,"acme.prod");
  assertTrue(Domain.verify(ROUTING_KEY,decision(r),(String)r.get("signature"),clock.instant()));
  assertEquals(1L,((Number)r.get("placementEpoch")).longValue());assertEquals(1L,((Number)r.get("directoryVersion")).longValue());
  assertEquals("not_found",code(()->routing.lookup(gateway,"missing.prod")));
  assertEquals("permission_denied",code(()->routing.lookup(ops,"acme.prod")));
  clock.now=clock.now.plusSeconds(1);ok(fleet.reportHealth(ops,k(),t[1],new FleetService.HealthReport("UNHEALTHY",clock.instant(),null)));
  assertEquals("route_unavailable",code(()->routing.lookup(gateway,"acme.prod")));                       // unhealthy: refuse
  clock.now=clock.now.plusSeconds(5);healthy(t[1]);assertDoesNotThrow(()->routing.lookup(gateway,"acme.prod"));
  clock.now=clock.now.plusSeconds(Domain.HEALTH_MAX_AGE_SECONDS+10);
  assertEquals("route_unavailable",code(()->routing.lookup(gateway,"acme.prod")));                       // stale health: refuse
  healthy(t[1]);assertDoesNotThrow(()->routing.lookup(gateway,"acme.prod"));
  Map<String,Object> c=fleet.cell(ops,t[1]);
  ok(fleet.transition(ops,k(),t[1],new FleetService.Transition(ver(c),"DRAINING","draining for maintenance")));
  assertEquals("route_unavailable",code(()->routing.lookup(gateway,"acme.prod")));                       // not ACTIVE: refuse
 }
 @Test void routingFenceReadsActualPostgresTargetVersionAndFreshHealthUnderRls(){
  UUID[] acme=liveCell("acme"),beta=liveCell("beta");
  route("acme.prod",acme[1]);route("beta.prod",beta[1]);
  Map<String,Object> f=routing.routingFence(gateway,"acme.prod");
  assertEquals("acme.prod",f.get("routeKey"));
  assertEquals(acme[1].toString(),f.get("cellId"));
  assertEquals(1L,((Number)f.get("placementEpoch")).longValue());
  assertEquals(2L,((Number)f.get("directoryVersion")).longValue());
  assertEquals("ACTIVE",f.get("cellState"));
  assertEquals("HEALTHY",f.get("health"));
  assertTrue(f.get("observedAt") instanceof String);
  assertEquals("permission_denied",code(()->routing.routingFence(ops,"acme.prod")));
  Actor acmeOperator=actor(plane,unit,Set.of(acme[0]),Perm.ROUTE_READ);
  assertEquals("not_found",code(()->routing.routingFence(acmeOperator,"beta.prod")));
  assertEquals("not_found",code(()->routing.routingFence(gateway,"missing.prod")));
  clock.now=clock.now.plusSeconds(1);
  ok(fleet.reportHealth(ops,k(),acme[1],new FleetService.HealthReport("UNHEALTHY",clock.instant(),null)));
  assertEquals("route_unavailable",code(()->routing.routingFence(gateway,"acme.prod")));
  healthy(acme[1]);
  assertDoesNotThrow(()->routing.routingFence(gateway,"acme.prod"));
  clock.now=clock.now.plusSeconds(Domain.HEALTH_MAX_AGE_SECONDS+10);
  assertEquals("route_unavailable",code(()->routing.routingFence(gateway,"acme.prod")));
 }

 @Test void routeSwitchesRefuseStaleEpochsCrossTenantTargetsAndNeverGoBackwards(){
  UUID[] a=liveCell("acme"),b=liveCell("beta");UUID route=route("acme.prod",a[1]);
  Map<String,Object> a2=body(ok(fleet.requestTenant(ops,k(),prov("acme-two"))));          // a second cell for the SAME tenant
  admin.update("INSERT INTO medicuria_fleet.cells(id,cell_id,facility_id,tenant_id,cell_key,environment,region,tier,capacity_units,state,database_ref,credential_ref,created_by,version) "+
   "SELECT gen_random_uuid(),cell_id,facility_id,tenant_id,'acme-dr','DR',region,tier,capacity_units,'ACTIVE','db/acme/dr','cred/acme/dr',created_by,1 FROM medicuria_fleet.cells WHERE id=?",a[1]);
  UUID dr=admin.queryForObject("SELECT id FROM medicuria_fleet.cells WHERE cell_key='acme-dr'",UUID.class);
  Map<String,Object> rt=routing.routes(ops,0,10).get("items") instanceof List<?> l?(Map<String,Object>)l.getFirst():null;
  assertEquals("stale_placement_epoch",code(()->routing.switchRoute(ops,k(),route,new RoutingService.Switch(ver(rt),7,dr,"failover to the DR cell"))));
  assertEquals("tenant_scope_denied",code(()->routing.switchRoute(ops,k(),route,new RoutingService.Switch(ver(rt),1,b[1],"cross tenant switch attempt"))));
  assertEquals("reason_required",code(()->routing.switchRoute(ops,k(),route,new RoutingService.Switch(ver(rt),1,dr,"no"))));
  ok(routing.switchRoute(ops,k(),route,new RoutingService.Switch(ver(rt),1,dr,"failover to the DR cell")));
  assertEquals(2L,epoch(route));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_fleet.routes SET placement_epoch=1 WHERE id=?",route));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_fleet.routes SET target_cell=? WHERE id=?",a[1],route));    // owner change without an epoch bump
  assertEquals(2L,count("SELECT directory_version FROM medicuria_fleet.directory_state"));
  assertNotNull(a2);
 }

 // ------------------------------------------------------------------ B07 releases
 static final String DIGEST="d".repeat(64);
 UUID approvedManifest(String key,int min,int max){
  Map<String,Object> m=body(ok(releases.createManifest(ops,k(),new ReleaseService.ManifestRequest(key,DIGEST,min,max))));
  assertEquals("approver_must_be_independent",code(()->releases.decideManifest(new Actor(ops.id(),plane,unit,Set.of(Perm.RELEASE_APPROVE),Set.of()),k(),id(m),new ReleaseService.Decision(ver(m),true))));
  ok(releases.decideManifest(approver,k(),id(m),new ReleaseService.Decision(ver(m),true)));
  return id(m);
 }
 @Test void canaryProgressionNeedsEvidenceHealthAndOrder(){
  UUID[] a=liveCell("acme"),b=liveCell("beta"),c=liveCell("gamma");UUID man=approvedManifest("2026.11.1",1,3);
  Map<String,Object> ro=body(ok(releases.startRollout(ops,k(),new ReleaseService.RolloutRequest(man,List.of(List.of(a[1]),List.of(b[1],c[1]))))));
  assertEquals("CANARY",ro.get("status"));
  assertThrows(DataAccessException.class,()->releases.startRollout(ops,k(),new ReleaseService.RolloutRequest(man,List.of(List.of(a[1])))),"only one active rollout");
  assertEquals("stage_not_open",code(()->releases.recordEvidence(ops,k(),id(ro),b[1],new ReleaseService.Evidence("DEPLOYED","dep-2",DIGEST))));       // no skipping the canary
  assertEquals("evidence_mismatch",code(()->releases.recordEvidence(ops,k(),id(ro),a[1],new ReleaseService.Evidence("DEPLOYED","dep-1","e".repeat(64)))));
  assertEquals("stage_incomplete",code(()->releases.advance(ops,k(),id(ro),new ReleaseService.Advance(ver(ro)))));
  clock.now=clock.now.plusSeconds(1);Map<String,Object> r1=body(ok(releases.recordEvidence(ops,k(),id(ro),a[1],new ReleaseService.Evidence("DEPLOYED","dep-1",DIGEST))));
  assertEquals("health_gate_failed",code(()->releases.advance(ops,k(),id(ro),new ReleaseService.Advance(ver(r1)))));          // no health observation after deployment yet
  clock.now=clock.now.plusSeconds(30);healthy(a[1]);
  Map<String,Object> r2=body(ok(releases.advance(ops,k(),id(ro),new ReleaseService.Advance(ver(r1)))));
  assertEquals("PROGRESSING",r2.get("status"));
  ok(releases.recordEvidence(ops,k(),id(ro),b[1],new ReleaseService.Evidence("DEPLOYED","dep-2",DIGEST)));
  ok(releases.recordEvidence(ops,k(),id(ro),c[1],new ReleaseService.Evidence("DEPLOYED","dep-3",DIGEST)));
  clock.now=clock.now.plusSeconds(30);healthy(b[1]);healthy(c[1]);
  Map<String,Object> cur=releases.rolloutDetail(ops,id(ro));
  Map<String,Object> done=body(ok(releases.advance(ops,k(),id(ro),new ReleaseService.Advance(ver(cur)))));
  assertEquals("COMPLETED",done.get("status"));assertEquals("2026.11.1",admin.queryForObject("SELECT release_key FROM medicuria_fleet.cells WHERE id=?",String.class,c[1]));
  assertEquals("rollout_stopped",code(()->releases.advance(ops,k(),id(ro),new ReleaseService.Advance(ver(done)))));
 }
 @Test void incompatibleSchemaBlocksTheRolloutAndUnhealthyOrFailedDeploymentsStopIt(){
  UUID[] a=liveCell("acme"),b=liveCell("beta");
  UUID old=approvedManifest("2026.11.0",5,6);
  Violation v=assertThrows(Violation.class,()->releases.startRollout(ops,k(),new ReleaseService.RolloutRequest(old,List.of(List.of(a[1])))));
  assertEquals("incompatible_release",v.code());assertEquals(List.of("acme-prod"),v.details());
  assertEquals(0L,count("SELECT count(*) FROM medicuria_fleet.rollouts"));
  UUID man=approvedManifest("2026.11.2",1,2);
  Map<String,Object> ro=body(ok(releases.startRollout(ops,k(),new ReleaseService.RolloutRequest(man,List.of(List.of(a[1]),List.of(b[1]))))));
  ok(releases.recordEvidence(ops,k(),id(ro),a[1],new ReleaseService.Evidence("DEPLOYED","dep-1",DIGEST)));
  Reply h=ok(fleet.reportHealth(ops,k(),a[1],new FleetService.HealthReport("UNHEALTHY",clock.instant(),null)));
  assertNotNull(body(h).get("rolloutStopped"));
  assertEquals("STOPPED",releases.rolloutDetail(ops,id(ro)).get("status"));
  assertEquals("rollout_stopped",code(()->releases.recordEvidence(ops,k(),id(ro),b[1],new ReleaseService.Evidence("DEPLOYED","dep-2",DIGEST))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_fleet.rollouts SET status='CANARY',stop_reason=NULL WHERE id=?",id(ro)));
  Map<String,Object> ro2=body(ok(releases.startRollout(ops,k(),new ReleaseService.RolloutRequest(man,List.of(List.of(b[1]))))));
  Map<String,Object> failed=body(ok(releases.recordEvidence(ops,k(),id(ro2),b[1],new ReleaseService.Evidence("FAILED","dep-fail",DIGEST))));
  assertEquals("STOPPED",failed.get("status"));
 }

 // ------------------------------------------------------------------ B08 migration
 UUID[] migrationFixture(){
  UUID[] src=liveCell("acme");UUID route=route("acme.prod",src[1]);
  UUID[] t=src;
  admin.update("INSERT INTO medicuria_fleet.cells(id,cell_id,facility_id,tenant_id,cell_key,environment,region,tier,capacity_units,state,database_ref,credential_ref,created_by,version) "+
   "SELECT gen_random_uuid(),cell_id,facility_id,tenant_id,'acme-next','PROD',region,tier,capacity_units,'PROVISIONING','db/acme/next','cred/acme/next',created_by,1 FROM medicuria_fleet.cells WHERE id=?",src[1]);
  UUID target=admin.queryForObject("SELECT id FROM medicuria_fleet.cells WHERE cell_key='acme-next'",UUID.class);
  qualify(target);
  return new UUID[]{t[0],src[1],target,route};
 }
 Map<String,Object> step(Map<String,Object> g,Actor who,String step,String evidence,String sd,String td,Long lag,Long epoch){
  return body(ok(migrations.step(who,k(),id(g),new MigrationService.StepRequest(ver(g),step,evidence,sd,td,lag,epoch))));
 }
 /** The worker side of one cell: confirms every order that is offered to it. */
 @SuppressWarnings("unchecked") List<Map<String,Object>> offered(UUID cell){return (List<Map<String,Object>>)fences.orders(worker(cell),cell).get("items");}
 static CellFenceService.FenceReceipt receipt(Map<String,Object> o,String state){
  return new CellFenceService.FenceReceipt(((Number)o.get("orderNo")).longValue(),(String)o.get("routeKey"),(UUID)o.get("targetCell"),((Number)o.get("placementEpoch")).longValue(),((Number)o.get("directoryVersion")).longValue(),state,7,"medicuria_cell_epoch_worker","2026-11-07T06:00:00+00:00");
 }
 void confirmAll(UUID cell){for(var o:offered(cell))ok(fences.confirm(worker(cell),k(),id(o),receipt(o,(String)o.get("desiredState"))));}
 static final String DG="a".repeat(64);
 Map<String,Object> upTo(Map<String,Object> g,String last){
  for(String s:List.of("COPY","CATCH_UP","FREEZE","FENCE","VERIFY")){
   if(s.equals("FENCE")){step(g,ops,s,"ev-"+s,DG,DG,100L,null);confirmAll((UUID)g.get("sourceCell"));}
   g=step(g,ops,s,"ev-"+s,DG,DG,100L,null);
   if(s.equals(last))return g;
  }
  return g;
 }
 @Test void migrationRunsEveryStepWithEvidenceAndSwitchesTheRouteWithANewEpoch(){
  UUID[] f=migrationFixture();
  Map<String,Object> g0=body(ok(migrations.plan(ops,k(),new MigrationService.Plan(f[1],f[2],f[3]))));
  Map<String,Object> g=g0;
  assertThrows(DataAccessException.class,()->migrations.plan(ops,k(),new MigrationService.Plan(f[1],f[2],f[3])),"one open migration per route");
  assertEquals("invalid_transition",code(()->migrations.step(ops,k(),id(g0),new MigrationService.StepRequest(ver(g0),"FREEZE","x",null,null,null,null))));    // no skipping
  assertEquals("evidence_required",code(()->migrations.step(ops,k(),id(g0),new MigrationService.StepRequest(ver(g0),"COPY","",null,null,null,null))));
  g=step(g,ops,"COPY","copy-job-1",null,null,null,null);
  Map<String,Object> copying=g;
  assertEquals("lag_too_high",code(()->migrations.step(ops,k(),id(copying),new MigrationService.StepRequest(ver(copying),"CATCH_UP",null,null,null,60000L,null))));
  g=step(g,ops,"CATCH_UP",null,null,null,100L,null);
  g=step(g,ops,"FREEZE",null,null,null,null,null);assertEquals("DRAINING",state(f[1]));
  assertEquals("FROZEN",step(g,ops,"FENCE","fence-ack",null,null,null,null).get("state"),"the first call only orders the fence");
  confirmAll(f[1]);
  g=step(g,ops,"FENCE","fence-ack",null,null,null,null);assertEquals("FENCED",state(f[1]));
  Map<String,Object> fenced=g;
  assertEquals("verification_failed",code(()->migrations.step(ops,k(),id(fenced),new MigrationService.StepRequest(ver(fenced),"VERIFY",null,DG,"b".repeat(64),null,null))));
  assertEquals("FENCED",state(f[1]),"a failed verification changes nothing");
  g=step(g,ops,"VERIFY",null,DG,DG,null,null);assertEquals("MIGRATING",state(f[1]));
  Map<String,Object> verified=g;
  assertEquals("permission_denied",code(()->migrations.step(ops,k(),id(verified),new MigrationService.StepRequest(ver(verified),"SWITCH",null,null,null,null,1L))));
  assertEquals("approver_must_be_independent",code(()->migrations.step(new Actor(ops.id(),plane,unit,Set.of(Perm.MIGRATION_APPROVE),Set.of()),k(),id(verified),new MigrationService.StepRequest(ver(verified),"SWITCH",null,null,null,null,1L))));
  assertEquals("stale_placement_epoch",code(()->migrations.step(approver,k(),id(verified),new MigrationService.StepRequest(ver(verified),"SWITCH",null,null,null,null,9L))));
  g=step(g,approver,"SWITCH",null,null,null,null,1L);
  assertEquals(2L,epoch(f[3]));assertEquals("ACTIVE",state(f[2]));assertEquals(f[2].toString(),admin.queryForObject("SELECT target_cell::text FROM medicuria_fleet.routes WHERE id=?",String.class,f[3]));
  Map<String,Object> switched=g;
  assertEquals("cell_fence_pending",code(()->migrations.step(ops,k(),id(switched),new MigrationService.StepRequest(ver(switched),"OBSERVE",null,null,null,null,null))),"the target databases have not accepted the new epoch");
  confirmAll(f[2]);
  g=step(g,ops,"OBSERVE",null,null,null,null,null);
  Map<String,Object> obs=g;
  assertEquals("health_gate_failed",code(()->migrations.step(ops,k(),id(obs),new MigrationService.StepRequest(ver(obs),"RETIRE",null,null,null,null,null))));   // the target must prove itself first
  clock.now=clock.now.plusSeconds(20);healthy(f[2]);
  g=step(g,ops,"RETIRE",null,null,null,null,null);
  assertEquals("RETIRED",g.get("state"));assertEquals("RETIRED",state(f[1]));
  Map<String,Object> done=g;
  assertEquals("irreversible",code(()->migrations.rollback(approver,k(),id(done),new MigrationService.Rollback(ver(done),"Too late to roll back now",2L))));
  assertDoesNotThrow(()->routing.lookup(gateway,"acme.prod"));
 }
 @Test void rollbackBeforeSwitchRestoresTheSourceAndAfterSwitchReversesTheRoute(){
  UUID[] f=migrationFixture();
  Map<String,Object> g=body(ok(migrations.plan(ops,k(),new MigrationService.Plan(f[1],f[2],f[3]))));
  g=upTo(g,"FENCE");assertEquals("FENCED",state(f[1]));
  Map<String,Object> rb=body(ok(migrations.rollback(ops,k(),id(g),new MigrationService.Rollback(ver(g),"Partner window cancelled",null))));
  assertEquals("ROLLED_BACK",rb.get("state"));assertEquals("ACTIVE",state(f[1]));assertEquals(1L,epoch(f[3]));
  Map<String,Object> g2=body(ok(migrations.plan(ops,k(),new MigrationService.Plan(f[1],f[2],f[3]))));
  g2=upTo(g2,"VERIFY");g2=step(g2,approver,"SWITCH",null,null,null,null,1L);
  Map<String,Object> sw=g2;
  assertEquals("permission_denied",code(()->migrations.rollback(ops,k(),id(sw),new MigrationService.Rollback(ver(sw),"Target cell misbehaving",2L))));       // after the switch an approver is needed
  assertEquals("stale_placement_epoch",code(()->migrations.rollback(approver,k(),id(sw),new MigrationService.Rollback(ver(sw),"Target cell misbehaving",1L))));
  Map<String,Object> back=body(ok(migrations.rollback(approver,k(),id(sw),new MigrationService.Rollback(ver(sw),"Target cell misbehaving",2L))));
  assertEquals("ROLLED_BACK",back.get("state"));assertEquals(3L,epoch(f[3]));assertEquals("ACTIVE",state(f[1]));assertEquals("FENCED",state(f[2]));
  assertEquals(f[1].toString(),admin.queryForObject("SELECT target_cell::text FROM medicuria_fleet.routes WHERE id=?",String.class,f[3]));
  assertEquals(0,offered(f[1]).size(),"the source is not reopened while the target may still accept writes");
  var stop=offered(f[2]);
  assertTrue(stop.size()==CellFenceService.DATABASES.size()&&stop.stream().allMatch(o->"FENCED".equals(o.get("desiredState"))&&Objects.equals(2L,o.get("placementEpoch"))),stop.toString());
  confirmAll(f[2]);
  assertTrue(offered(f[1]).stream().allMatch(o->"ACTIVE".equals(o.get("desiredState"))&&Objects.equals(3L,o.get("placementEpoch")))&&!offered(f[1]).isEmpty());
 }
 // ------------------------------------------------------------------ B08 the fence reaches the databases of the cell
 Map<String,Object> frozen(UUID[] f){return upTo(body(ok(migrations.plan(ops,k(),new MigrationService.Plan(f[1],f[2],f[3])))),"FREEZE");}
 static MigrationService.StepRequest fence(Map<String,Object> g){return new MigrationService.StepRequest(ver(g),"FENCE","ev-fence",null,null,null,null);}
 void declareDatabases(UUID cell,String names){
  Actor cm=actor(plane,unit,Set.of(),Perm.CONFIG_MANAGE),cc=actor(plane,unit,Set.of(),Perm.CONFIG_APPROVE);
  Map<String,Object> c=body(ok(fleet.createConfig(cm,k(),cell,new FleetService.ConfigRequest(Map.of(CellFenceService.DATABASES_KEY,names),"databases of this cell"))));
  ok(fleet.decideConfig(cc,k(),id(c),new FleetService.ConfigDecision(ver(c),true,null)));
 }
 @Test void theFenceStepWaitsForEveryDatabaseAndIsIdempotentAuditedAndTenantScoped(){
  UUID[] f=migrationFixture();Map<String,Object> g=frozen(f);
  UUID key=k();Reply first=migrations.step(ops,key,id(g),fence(g)),again=migrations.step(ops,key,id(g),fence(g));
  assertEquals(202,first.status());assertEquals(202,again.status());
  assertEquals(19L,count("SELECT count(*) FROM medicuria_fleet.cell_fence_orders"),"one order per fenced database, once");
  assertEquals(1L,count("SELECT count(*) FROM medicuria_fleet.audit_events WHERE action='CELL_FENCED_ORDERED'"));
  assertEquals("cell_fence_pending",code(()->migrations.step(ops,k(),id(g),fence(g))));
  assertEquals("DRAINING",state(f[1]));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_fleet.migrations SET state='FENCED' WHERE id=?",id(g)),"the database refuses it too");
  List<Map<String,Object>> orders=offered(f[1]);Map<String,Object> o=orders.getFirst();Actor worker=worker(f[1]);
  // the target cell belongs to the same tenant, so only the exact-cell limit separates the two workers
  Actor other=worker(f[2]);
  assertEquals("cell_scope_denied",code(()->fences.orders(other,f[1])));
  assertEquals("cell_scope_denied",code(()->fences.confirm(other,k(),id(o),receipt(o,"FENCED"))));
  assertEquals(403,Platform.Errors.status("cell_scope_denied").value());
  assertEquals("PENDING",admin.queryForObject("SELECT status FROM medicuria_fleet.cell_fence_orders WHERE id=?",String.class,id(o)));
  assertEquals("grant_denied",code(()->actor(plane,unit,Set.of(),Perm.FENCE_REPORT)),"no cell named");
  assertEquals("grant_denied",code(()->new Actor(k(),plane,unit,Set.of(Perm.FENCE_REPORT,Perm.ROUTE_READ),Set.of(),f[1])),"nothing beside it");
  assertEquals("grant_denied",code(()->new Actor(k(),plane,unit,Set.of(Perm.ROUTE_READ),Set.of(),f[1])),"a cell without the permission");
  assertThrows(DataAccessException.class,()->db.scoped(other,()->db.jdbc.update("UPDATE medicuria_fleet.cell_fence_orders SET status='CONFIRMED',confirmed_by=?,confirmed_at=now(),receipt='{}'::jsonb WHERE id=?",other.id(),id(o))),"the database refuses it too");
  assertEquals("permission_denied",code(()->fences.orders(ops,f[1])));
  assertEquals("completer_must_be_independent",code(()->fences.confirm(new Actor(ops.id(),plane,unit,Set.of(Perm.FENCE_REPORT),Set.of(),f[1]),k(),id(o),receipt(o,"FENCED"))));
  Actor foreign=new Actor(k(),plane,unit,Set.of(Perm.FENCE_REPORT),Set.of(UUID.randomUUID()),f[1]);
  assertEquals("not_found",code(()->fences.confirm(foreign,k(),id(o),receipt(o,"FENCED"))));
  assertEquals(0,((List<?>)fences.orders(foreign,f[1]).get("items")).size());
  assertEquals("evidence_mismatch",code(()->fences.confirm(worker,k(),id(o),receipt(o,"ACTIVE"))));
  assertEquals("evidence_mismatch",code(()->fences.confirm(worker,k(),id(o),receipt(orders.get(1),"FENCED"))),"the receipt of another order");
  UUID ck=k();ok(fences.confirm(worker,ck,id(o),receipt(o,"FENCED")));ok(fences.confirm(worker,ck,id(o),receipt(o,"FENCED")));ok(fences.confirm(worker,k(),id(o),receipt(o,"FENCED")));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_fleet.audit_events WHERE aggregate_type='CELL_FENCE_ORDER'"),"a repeated confirmation changes nothing");
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_fleet.cell_fence_orders SET status='PENDING',receipt=NULL,confirmed_by=NULL,confirmed_at=NULL WHERE id=?",id(o)));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_fleet.cell_fence_orders"));
  for(var x:offered(f[1]).subList(0,17))ok(fences.confirm(worker,k(),id(x),receipt(x,"FENCED")));
  Violation last=assertThrows(Violation.class,()->migrations.step(ops,k(),id(g),fence(g)));
  assertEquals(List.of("specialty-core"),last.details(),"eighteen of nineteen is not enough");
  Map<String,Object> rb=body(ok(migrations.rollback(ops,k(),id(g),new MigrationService.Rollback(ver(g),"One database is unreachable",null))));
  assertEquals("ROLLED_BACK",rb.get("state"));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_fleet.cell_fence_orders WHERE status='WITHDRAWN'"));
  assertTrue(offered(f[1]).size()==19&&offered(f[1]).stream().allMatch(x->"ACTIVE".equals(x.get("desiredState"))&&Objects.equals(1L,x.get("placementEpoch"))),"every database is reopened at the same epoch");
  assertEquals(0L,count("SELECT count(*) FROM medicuria_fleet.audit_events e LEFT JOIN medicuria_fleet.outbox x USING(event_id) WHERE x.event_id IS NULL"));
 }
 @Test void theDatabaseListComesFromTheApprovedConfigurationAndAnInvalidOneIsRefused(){
  UUID[] f=migrationFixture();
  declareDatabases(f[1],"clinical-core, referrals-core,audit-core");declareDatabases(f[2],"operations-core");
  Map<String,Object> g=frozen(f);
  ok(migrations.step(ops,k(),id(g),fence(g)));
  assertEquals(List.of("audit-core","clinical-core","referrals-core"),offered(f[1]).stream().map(x->x.get("databaseName")).toList());
  confirmAll(f[1]);Map<String,Object> v=step(step(g,ops,"FENCE","ev-fence",null,null,null,null),ops,"VERIFY",null,DG,DG,null,null);
  assertEquals("cell_databases_invalid",code(()->migrations.step(approver,k(),id(v),new MigrationService.StepRequest(ver(v),"SWITCH",null,null,null,null,1L))),"a hospital cell always has the clinical database");
  assertEquals(1L,epoch(f[3]),"nothing was switched");
 }
 @Test void theEpochWorkerFencesRealDatabasesAndAnUnreachableOneStopsTheMigration()throws Exception{
  UUID[] f=migrationFixture();UUID hospital=UUID.randomUUID();
  // Two small fenced service databases stand in for the two databases that this cell declares. Their fence is generated from the source that all services share.
  Map<String,String> schema=Map.of("clinical-core","medicuria_referral","audit-core","medicuria_audit"),service=Map.of("clinical-core","referrals-core","audit-core","audit-core"),names=new TreeMap<>();
  String password="m39-ci-only";
  for(String r:List.of("medicuria_referral_runtime","medicuria_audit_runtime","medicuria_cell_epoch_worker"))
   admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='"+r+"') THEN CREATE ROLE "+r+" LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS; END IF; END $$");
  admin.execute("ALTER ROLE medicuria_cell_epoch_worker PASSWORD '"+password+"'");
  try{
   for(String n:schema.keySet()){
    String name="m39_cell_"+UUID.randomUUID().toString().replace("-","").substring(0,12);admin.execute("CREATE DATABASE "+name);names.put(n,adminUrl.replaceFirst("/[A-Za-z0-9_-]+$","/"+name));
    List<Path> files;try(var s=Files.list(Path.of("..",service.get(n),"db","migration"))){files=new ArrayList<>(s.sorted().toList());}
    files.add(Path.of("db","cell-ingress","R001__cell_epoch_worker_authority.sql"));
    try(Connection c=DriverManager.getConnection(names.get(n),adminUser,adminPassword);Statement s=c.createStatement()){
     for(Path p:files)s.execute(Files.readString(p));
     s.execute("INSERT INTO "+schema.get(n)+"_fence.m39_cell_route_fence(route_key,cell_id,facility_id,placement_epoch,directory_version,state) VALUES ('acme.prod','"+f[1]+"','"+hospital+"',1,1,'ACTIVE')");
    }
   }
   declareDatabases(f[1],"clinical-core,audit-core");declareDatabases(f[2],"clinical-core,audit-core");
   Map<String,Object> g=frozen(f);ok(migrations.step(ops,k(),id(g),fence(g)));
   assertEquals(Map.of("audit-core","database_refused_08001"),epochWorker(f[1],names,password,"audit-core").runOnce());
   assertEquals("cell_fenced",write(names.get("clinical-core"),schema.get("clinical-core"),f[1],1));
   assertEquals("ok",write(names.get("audit-core"),schema.get("audit-core"),f[1],1));
   assertEquals(List.of("audit-core"),assertThrows(Violation.class,()->migrations.step(ops,k(),id(g),fence(g))).details());
   assertEquals(Map.of("audit-core","database_not_configured"),epochWorker(f[1],Map.of("clinical-core",names.get("clinical-core")),password,"").runOnce());
   assertEquals(Map.of(),epochWorker(f[1],names,password,"").runOnce());
   assertEquals("cell_fenced",write(names.get("audit-core"),schema.get("audit-core"),f[1],1));
   Map<String,Object> v=step(step(g,ops,"FENCE","ev-fence",null,null,null,null),ops,"VERIFY",null,DG,DG,null,null);
   Map<String,Object> sw=step(v,approver,"SWITCH",null,null,null,null,1L);
   assertEquals(Map.of(),epochWorker(f[2],names,password,"").runOnce());
   for(String n:names.keySet()){
    assertEquals("cell_placement_stale",write(names.get(n),schema.get(n),f[1],1),n);
    assertEquals("ok",write(names.get(n),schema.get(n),f[2],2),n);
   }
   Map<String,Object> obs=step(sw,ops,"OBSERVE",null,null,null,null,null);
   assertEquals("OBSERVING",obs.get("state"));
   ok(migrations.rollback(approver,k(),id(obs),new MigrationService.Rollback(ver(obs),"Target cell misbehaving",2L)));
   assertEquals(Map.of(),epochWorker(f[1],names,password,"").runOnce());
   assertEquals("ok",write(names.get("audit-core"),schema.get("audit-core"),f[2],2),"the source got nothing to apply before the target is fenced");
   assertEquals(Map.of(),epochWorker(f[2],names,password,"").runOnce());assertEquals(Map.of(),epochWorker(f[1],names,password,"").runOnce());
   for(String n:names.keySet()){
    assertEquals("cell_placement_stale",write(names.get(n),schema.get(n),f[2],2),n);
    assertEquals("ok",write(names.get(n),schema.get(n),f[1],3),n);
   }
  }finally{for(String n:names.values())admin.execute("DROP DATABASE "+n.substring(n.lastIndexOf('/')+1)+" WITH (FORCE)");}
 }
 /** A write as a process of that cell and epoch. No row matches, and the statement trigger decides. */
 String write(String db,String schema,UUID cell,long epoch)throws SQLException{
  Properties p=new Properties();p.setProperty("user",adminUser);p.setProperty("password",adminPassword);p.setProperty("options","-c app.m39_cell_id="+cell+" -c app.m39_cell_placements=acme.prod="+epoch);
  try(Connection c=DriverManager.getConnection(db,p);Statement s=c.createStatement()){
   String table;try(ResultSet r=s.executeQuery("SELECT c.oid::regclass::text FROM pg_class c WHERE c.relnamespace='"+schema+"'::regnamespace AND c.relkind='r' ORDER BY c.relname LIMIT 1")){r.next();table=r.getString(1);}
   s.execute("DELETE FROM "+table+" WHERE false");return "ok";
  }catch(SQLException e){return e.getMessage().replaceFirst("(?s)^ERROR: (\\w+).*","$1");}
 }
 /** The real worker against the real service; only the network between them is left out. The named database gets a closed port. */
 org.medicuria.fleet.edge.CellEpochWorkerAccess epochWorker(UUID cell,Map<String,String> urls,String password,String unreachable){
  Map<String,String> reach=new TreeMap<>(urls);if(reach.containsKey(unreachable))reach.put(unreachable,"jdbc:postgresql://127.0.0.1:1/none");
  JsonMapper json=JsonMapper.builder().build();
  return org.medicuria.fleet.edge.CellEpochWorkerAccess.worker(cell,reach,password,
   path->{assertEquals("cells/"+cell+"/fence-orders",path);return json.readValue(json.writeValueAsString(fences.orders(worker(cell),cell)),Map.class);},
   (path,key,b)->ok(fences.confirm(worker(cell),key,UUID.fromString(path.split("/")[1]),json.readValue(json.writeValueAsString(b),CellFenceService.FenceReceipt.class))));
 }

 // ------------------------------------------------------------------ B10 concurrency, privilege, audit
 @Test void concurrentDuplicateProvisioningAndRouteSwitchesHaveOneWinner() throws Exception{
  ExecutorService ex=Executors.newFixedThreadPool(4);CyclicBarrier barrier=new CyclicBarrier(4);List<Future<String>> fs=new ArrayList<>();
  for(int i=0;i<4;i++)fs.add(ex.submit(()->{barrier.await();try{fleet.requestTenant(ops,k(),prov("acme"));return "OK";}catch(RuntimeException e){return "REFUSED";}}));
  int okc=0;for(Future<String> f:fs)if(f.get().equals("OK"))okc++;
  assertEquals(1,okc);assertEquals(1L,count("SELECT count(*) FROM medicuria_fleet.provisioning_requests"));
  UUID[] a=liveCell("beta");UUID route=route("beta.prod",a[1]);
  admin.update("INSERT INTO medicuria_fleet.cells(id,cell_id,facility_id,tenant_id,cell_key,environment,region,tier,capacity_units,state,database_ref,credential_ref,created_by,version) "+
   "SELECT gen_random_uuid(),cell_id,facility_id,tenant_id,'beta-dr','DR',region,tier,capacity_units,'ACTIVE','db/beta/dr','cred/beta/dr',created_by,1 FROM medicuria_fleet.cells WHERE id=?",a[1]);
  UUID dr=admin.queryForObject("SELECT id FROM medicuria_fleet.cells WHERE cell_key='beta-dr'",UUID.class);
  CyclicBarrier b2=new CyclicBarrier(2);long v=count("SELECT version FROM medicuria_fleet.routes WHERE id=?",route);List<Future<String>> sw=new ArrayList<>();
  for(int i=0;i<2;i++)sw.add(ex.submit(()->{b2.await();try{routing.switchRoute(ops,k(),route,new RoutingService.Switch(v,1,dr,"concurrent failover request"));return "OK";}catch(Violation e){return e.code();}}));
  List<String> res=new ArrayList<>();for(Future<String> f:sw)res.add(f.get());Collections.sort(res);
  ex.shutdown();
  assertTrue(res.contains("OK"),res.toString());assertEquals(1,res.stream().filter("OK"::equals).count());
  assertEquals(2L,epoch(route));
 }
 @Test void leastPrivilegeImmutableAuditAndOutboxConsistency(){
  UUID[] t=liveCell("acme");route("acme.prod",t[1]);
  JdbcTemplate rt=new JdbcTemplate(runtimeDs);
  assertThrows(DataAccessException.class,()->rt.update("DELETE FROM medicuria_fleet.cells"));
  assertThrows(DataAccessException.class,()->rt.update("DELETE FROM medicuria_fleet.tenants"));
  assertThrows(DataAccessException.class,()->rt.update("UPDATE medicuria_fleet.audit_events SET action='X'"));
  assertThrows(DataAccessException.class,()->rt.update("DELETE FROM medicuria_fleet.cell_health"));
  assertEquals(0L,rt.queryForObject("SELECT count(*) FROM medicuria_fleet.cells",Long.class),"forced RLS: no scope, no rows");
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_fleet.cell_health SET status='HEALTHY'"));
  assertTrue(count("SELECT count(*) FROM medicuria_fleet.audit_events")>=10);
  assertEquals(count("SELECT count(*) FROM medicuria_fleet.audit_events"),count("SELECT count(*) FROM medicuria_fleet.outbox"));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_fleet.audit_events WHERE details::text ILIKE '%secret%' OR details::text ILIKE '%password%'"));
 }

 // ------------------------------------------------------------------ versioned cell configuration
 @Test void cellConfigurationIsVersionedMakerCheckerAppendOnlyAndTenantIsolated(){
  UUID[] a=liveCell("acme"),b=liveCell("beta");
  Actor cm=actor(plane,unit,Set.of(),Perm.CONFIG_MANAGE,Perm.CONFIG_APPROVE,Perm.FLEET_READ);
  Actor cc=actor(plane,unit,Set.of(),Perm.CONFIG_APPROVE,Perm.FLEET_READ);
  Map<String,Object> cfg=Map.of("log_level","info","limits",Map.of("max_sessions",200,"strict",true));
  assertEquals("permission_denied",code(()->fleet.createConfig(ops,k(),a[1],new FleetService.ConfigRequest(cfg,"initial config"))));
  assertEquals("invalid_config",code(()->fleet.createConfig(cm,k(),a[1],new FleetService.ConfigRequest(Map.of("db_password","x"),"initial config"))),"secrets are references only");
  assertEquals("invalid_config",code(()->fleet.createConfig(cm,k(),a[1],new FleetService.ConfigRequest(Map.of("list",List.of(1)),"initial config"))));
  assertEquals("reason_required",code(()->fleet.createConfig(cm,k(),a[1],new FleetService.ConfigRequest(cfg,""))));
  UUID cmd=k();FleetService.ConfigRequest req=new FleetService.ConfigRequest(cfg,"initial config");
  final Map<String,Object> v1d=body(ok(fleet.createConfig(cm,cmd,a[1],req)));
  assertEquals(id(v1d),id(body(fleet.createConfig(cm,cmd,a[1],req))),"idempotent replay");
  assertEquals(1,((Number)v1d.get("versionNo")).intValue());
  assertEquals("approver_must_be_independent",code(()->fleet.decideConfig(cm,k(),id(v1d),new FleetService.ConfigDecision(ver(v1d),true,null))));
  final Map<String,Object> v1=body(ok(fleet.decideConfig(cc,k(),id(v1d),new FleetService.ConfigDecision(ver(v1d),true,null))));
  assertEquals("APPROVED",v1.get("status"));
  Map<String,Object> v2=body(ok(fleet.createConfig(cm,k(),a[1],new FleetService.ConfigRequest(Map.of("log_level","debug"),"raise log level"))));
  v2=body(ok(fleet.decideConfig(cc,k(),id(v2),new FleetService.ConfigDecision(ver(v2),true,null))));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_fleet.cell_configs WHERE target_cell=? AND status='APPROVED'",a[1]));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_fleet.cell_configs WHERE target_cell=? AND status='SUPERSEDED'",a[1]));
  // rollback is a new version carrying version 1's content; history is never rewritten
  assertEquals("not_found",code(()->fleet.rollbackConfig(cm,k(),a[1],new FleetService.ConfigRollback(9,"restore the old one"))));
  Map<String,Object> v3=body(ok(fleet.rollbackConfig(cm,k(),a[1],new FleetService.ConfigRollback(1,"restore the old one"))));
  assertEquals(3,((Number)v3.get("versionNo")).intValue());assertEquals(1,((Number)v3.get("basedOnVersion")).intValue());
  assertEquals(v1.get("configHash"),v3.get("configHash"));
  v3=body(ok(fleet.decideConfig(cc,k(),id(v3),new FleetService.ConfigDecision(ver(v3),true,null))));
  assertEquals(3,fleet.configs(cm,a[1]).size());
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_fleet.cell_configs SET config='{\"x\":1}'::jsonb WHERE target_cell=? AND version_no=1",a[1]));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_fleet.cell_configs WHERE target_cell=?",a[1]));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_fleet.cell_configs SET status='DRAFT' WHERE target_cell=? AND version_no=1",a[1]));
  // upgrade fence: no configuration changes while the cell is draining / migrating / fenced
  Map<String,Object> cellB=fleet.cell(ops,b[1]);
  ok(fleet.transition(ops,k(),b[1],new FleetService.Transition(ver(cellB),"DRAINING","drain before upgrade")));
  assertEquals("cell_not_configurable",code(()->fleet.createConfig(cm,k(),b[1],new FleetService.ConfigRequest(cfg,"change during drain"))));
  // tenant isolation: a tenant-scoped operator cannot read, create or approve another tenant's configuration
  Actor scoped=actor(plane,unit,Set.of(a[0]),Perm.CONFIG_MANAGE,Perm.CONFIG_APPROVE,Perm.FLEET_READ);
  assertEquals("not_found",code(()->fleet.configs(scoped,b[1])));
  assertEquals("not_found",code(()->fleet.createConfig(scoped,k(),b[1],new FleetService.ConfigRequest(cfg,"cross tenant attempt"))));
  assertEquals(3,fleet.configs(scoped,a[1]).size());
  Actor otherPlane=actor(UUID.randomUUID(),UUID.randomUUID(),Set.of(),Perm.FLEET_READ);
  assertEquals("not_found",code(()->fleet.configs(otherPlane,a[1])));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_fleet.audit_events e LEFT JOIN medicuria_fleet.outbox o USING(event_id) WHERE o.event_id IS NULL"));
  assertEquals(1L,count("SELECT count(*) FROM pg_class WHERE relname='cell_configs' AND relrowsecurity AND relforcerowsecurity"));
 }
}
