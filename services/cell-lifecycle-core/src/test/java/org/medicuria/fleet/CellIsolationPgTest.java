package org.medicuria.fleet;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.stream.Stream;
import org.junit.jupiter.api.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.fleet.Db.Reply;
import org.medicuria.fleet.domain.Domain;
import org.medicuria.fleet.domain.Domain.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * Cross-cell isolation proof on real PostgreSQL. The restricted runtime role (non-owner, NOBYPASSRLS) is used for every probe.
 * Every relation of the medicuria_fleet schema is discovered from pg_class (no hard-coded table list, so tables added by future
 * migrations are covered automatically; all db/migration/V*.sql files are applied in order). "Cell" in this schema is the
 * management-plane scope (medicuria.cell + medicuria.facility GUCs). Opt-in: MEDICURIA_FLEET_PG_TEST=1.
 */
class CellIsolationPgTest {
 static final String SCHEMA="medicuria_fleet",RUNTIME="medicuria_fleet_runtime",RUNTIME_PW="m39-ci-only";
 /** Relations that are legitimately NOT cell-scoped (no cell_id/facility_id). Key = table, value = justification. Empty on purpose: every M39 table is cell-scoped; adding an entry here is a reviewed decision. */
 static final Map<String,String> NOT_CELL_SCOPED=Map.of();
 static String url,adminUrl,adminUser,adminPassword;
 JdbcTemplate admin;
 final UUID cellA=UUID.randomUUID(),facA=UUID.randomUUID(),cellB=UUID.randomUUID(),facB=UUID.randomUUID();
 Db db;ReleaseService releases;FleetService fleet;RoutingService routing;MigrationService migrations;Actor ops,approver,cm,cc;
 static final String DIGEST="d".repeat(64);

 @BeforeAll static void env(){
  assumeTrue("1".equals(System.getenv("MEDICURIA_FLEET_PG_TEST")),"set MEDICURIA_FLEET_PG_TEST=1 with disposable PostgreSQL");
  url=System.getenv("MEDICURIA_FLEET_TEST_JDBC_URL");adminUrl=System.getenv().getOrDefault("MEDICURIA_FLEET_TEST_ADMIN_JDBC_URL",url);
  adminUser=System.getenv("MEDICURIA_FLEET_TEST_ADMIN_USER");adminPassword=System.getenv("MEDICURIA_FLEET_TEST_ADMIN_PASSWORD");
 }
 static UUID k(){return UUID.randomUUID();}
 @SuppressWarnings("unchecked") static Map<String,Object> body(Reply r){return (Map<String,Object>)r.body();}
 static Reply ok(Reply r){assertTrue(r.status()<300,r.status()+" "+r.body());return r;}
 static UUID id(Map<String,Object> m){return m.get("id") instanceof UUID u?u:UUID.fromString((String)m.get("id"));}
 static long ver(Map<String,Object> m){return ((Number)m.get("version")).longValue();}
 static Actor actor(UUID plane,UUID unit,String... p){return new Actor(UUID.randomUUID(),plane,unit,Set.of(p),Set.of());}

 @BeforeEach void setUp()throws Exception{
  DriverManagerDataSource ads=new DriverManagerDataSource(adminUrl,adminUser,adminPassword);admin=new JdbcTemplate(ads);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='"+RUNTIME+"') THEN CREATE ROLE "+RUNTIME+" LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '"+RUNTIME_PW+"'; END IF; END $$");
  admin.execute("DROP SCHEMA IF EXISTS "+SCHEMA+" CASCADE");
  List<Path> files;try(Stream<Path> s=Files.list(Path.of("db","migration"))){files=s.filter(p->p.getFileName().toString().matches("V\\d+__.*\\.sql")).sorted().toList();}
  assertFalse(files.isEmpty());
  try(Connection c=ads.getConnection();Statement s=c.createStatement()){for(Path f:files)s.execute(Files.readString(f));}
  DriverManagerDataSource rds=new DriverManagerDataSource(url,RUNTIME,RUNTIME_PW);
  Clock clock=Clock.fixed(Instant.parse("2026-11-07T06:00:00Z"),ZoneOffset.UTC);
  db=new Db(new JdbcTemplate(rds),JsonMapper.builder().build(),new DataSourceTransactionManager(rds),clock,RUNTIME);
  releases=new ReleaseService(db);fleet=new FleetService(db,releases);routing=new RoutingService(db,"r".repeat(48));migrations=new MigrationService(db,routing,new CellFenceService(db));
  ops=actor(cellA,facA,Perm.TENANT_REQUEST,Perm.CELL_OPERATE,Perm.QUALIFY_RECORD,Perm.HEALTH_REPORT,Perm.ROUTE_MANAGE,Perm.FLEET_READ,Perm.RELEASE_MANAGE,Perm.ROLLOUT_OPERATE,Perm.MIGRATION_PLAN,Perm.MIGRATION_OPERATE);
  approver=actor(cellA,facA,Perm.TENANT_APPROVE,Perm.QUALIFY_COMPLETE,Perm.RELEASE_APPROVE,Perm.MIGRATION_APPROVE,Perm.FLEET_READ,Perm.ROUTE_READ);
  cm=actor(cellA,facA,Perm.CONFIG_MANAGE,Perm.FLEET_READ);cc=actor(cellA,facA,Perm.CONFIG_APPROVE,Perm.FLEET_READ);
 }

 // ---------------------------------------------------------------- seeding: cell A through the real services, cell B by a generic clone
 UUID[] liveCell(String key){
  Map<String,Object> p=body(ok(fleet.requestTenant(ops,k(),new FleetService.ProvisionRequest("req-"+key,key,"Synthetic Hospital "+key,"eu-west","STANDARD",20,List.of("clinical-core","operations"),"DEDICATED_DATABASE","IN_REGION_ONLY",Map.of("undo","drop-synthetic")))));
  p=body(ok(fleet.decideProvisioning(approver,k(),id(p),new FleetService.Decision(ver(p),true,null))));
  p=body(ok(fleet.applyProvisioning(ops,k(),id(p),new FleetService.ApplyRequest(ver(p),"OK",null))));
  UUID tenant=UUID.fromString(String.valueOf(p.get("tenantId")));
  UUID cell=admin.queryForObject("SELECT id FROM "+SCHEMA+".cells WHERE tenant_id=?",UUID.class,tenant);
  qualify(cell);
  Map<String,Object> c=fleet.cell(ops,cell);
  ok(fleet.transition(ops,k(),cell,new FleetService.Transition(ver(c),"ACTIVE","go live after qualification")));
  ok(fleet.reportHealth(ops,k(),cell,new FleetService.HealthReport("HEALTHY",Instant.parse("2026-11-07T06:00:00Z"),null)));
  return new UUID[]{tenant,cell};
 }
 void qualify(UUID cell){
  Map<String,Object> q=body(ok(fleet.startQualification(ops,k(),cell)));
  for(String c:Domain.QUALIFICATION_CHECKS)q=body(ok(fleet.recordCheck(ops,k(),id(q),new FleetService.CheckRequest(c,"PASS","ev-"+c,null))));
  ok(fleet.completeQualification(approver,k(),id(q),new FleetService.Complete(ver(q))));
 }
 void seedCellA(){
  UUID[] src=liveCell("acme");
  UUID route=id(body(ok(routing.createRoute(ops,k(),new RoutingService.RouteRequest("acme.prod",src[1])))));
  admin.update("INSERT INTO "+SCHEMA+".cells(id,cell_id,facility_id,tenant_id,cell_key,environment,region,tier,capacity_units,state,database_ref,credential_ref,created_by,version) "+
   "SELECT gen_random_uuid(),cell_id,facility_id,tenant_id,'acme-next','PROD',region,tier,capacity_units,'PROVISIONING','db/acme/next','cred/acme/next',created_by,1 FROM "+SCHEMA+".cells WHERE id=?",src[1]);
  UUID target=admin.queryForObject("SELECT id FROM "+SCHEMA+".cells WHERE cell_key='acme-next'",UUID.class);
  qualify(target);
  Map<String,Object> g=body(ok(migrations.plan(ops,k(),new MigrationService.Plan(src[1],target,route))));
  db.scoped(ops,()->{migrations.fences.issue(ops,k(),g,(String)g.get("routeKey"),src[1],1,1,"FENCED");return true;});
  Map<String,Object> m=body(ok(releases.createManifest(ops,k(),new ReleaseService.ManifestRequest("2026.11.1",DIGEST,1,3))));
  ok(releases.decideManifest(approver,k(),id(m),new ReleaseService.Decision(ver(m),true)));
  ok(releases.startRollout(ops,k(),new ReleaseService.RolloutRequest(id(m),List.of(List.of(src[1])))));
  Map<String,Object> cfg=body(ok(fleet.createConfig(cm,k(),src[1],new FleetService.ConfigRequest(Map.of("log_level","info"),"initial config"))));
  ok(fleet.decideConfig(cc,k(),id(cfg),new FleetService.ConfigDecision(ver(cfg),true,null)));
  // A second-person rule switched off by two people: the setting, its history and the request each get a row.
  var settings=new FacilitySettings(db);var off=new FacilitySettings.Change(0,0L,"One technician on site");
  ok(settings.change(cm,k(),"release_needs_second_person",off));ok(settings.change(cc,k(),"release_needs_second_person",off));
 }
 record Rel(String name,String kind,boolean rls,boolean force,boolean ownedByRuntime,List<String> cols,List<String> pk){}
 List<Rel> relations(){
  List<Rel> out=new ArrayList<>();
  for(Map<String,Object> r:admin.queryForList("SELECT c.oid,c.relname,c.relkind::text kind,c.relrowsecurity rls,c.relforcerowsecurity f,(c.relowner=(SELECT oid FROM pg_roles WHERE rolname=?)) own "+
    "FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=? AND c.relkind IN ('r','p','v','m','f') ORDER BY c.relname",RUNTIME,SCHEMA)){
   Object oid=r.get("oid");
   List<String> cols=admin.queryForList("SELECT attname FROM pg_attribute WHERE attrelid=?::oid AND attnum>0 AND NOT attisdropped",String.class,oid);
   List<String> pk=admin.queryForList("SELECT a.attname FROM pg_index i JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=ANY(i.indkey) WHERE i.indrelid=?::oid AND i.indisprimary AND a.atttypid='uuid'::regtype",String.class,oid);
   out.add(new Rel((String)r.get("relname"),(String)r.get("kind"),(Boolean)r.get("rls"),(Boolean)r.get("f"),(Boolean)r.get("own"),cols,pk));
  }
  return out;
 }
 /** Clones every cell-A row into cell B as the superuser with FK/user triggers off (replica role). RLS does not bind a superuser. Fresh ids for uuid primary-key columns. */
 void cloneCellAIntoB(List<Rel> rels)throws Exception{
  try(Connection c=DriverManager.getConnection(adminUrl,adminUser,adminPassword);Statement s=c.createStatement()){
   s.execute("SET session_replication_role=replica");
   for(Rel r:rels){
    if(!r.cols().contains("cell_id"))continue;
    StringBuilder patch=new StringBuilder("jsonb_build_object('cell_id','"+cellB+"','facility_id','"+facB+"'");
    for(String pk:r.pk())if(!pk.equals("cell_id")&&!pk.equals("facility_id"))patch.append(",'").append(pk).append("',gen_random_uuid()");
    patch.append(")");
    s.execute("INSERT INTO "+SCHEMA+"."+r.name()+" SELECT (jsonb_populate_record(NULL::"+SCHEMA+"."+r.name()+",to_jsonb(r)||"+patch+")).* FROM "+SCHEMA+"."+r.name()+" r WHERE cell_id='"+cellA+"'");
   }
   s.execute("SET session_replication_role=origin");
  }
 }
 long adminCount(String table,UUID cell){return admin.queryForObject("SELECT count(*) FROM "+SCHEMA+"."+table+" WHERE cell_id=?",Long.class,cell);}

 // ---------------------------------------------------------------- runtime probes
 /** Runs one statement as the restricted runtime role under the given scope, in a transaction that is always rolled back. Returns "ROWS:n" or "ERR:sqlstate:msg". */
 String probe(UUID cell,UUID facility,String tenants,String sql){
  try(Connection c=DriverManager.getConnection(url,RUNTIME,RUNTIME_PW)){
   c.setAutoCommit(false);
   try(Statement s=c.createStatement()){
    if(cell!=null)s.execute("SELECT set_config('medicuria.cell','"+cell+"',true)");
    if(facility!=null)s.execute("SELECT set_config('medicuria.facility','"+facility+"',true)");
    if(tenants!=null)s.execute("SELECT set_config('medicuria.tenants','"+tenants+"',true)");
    boolean rs=s.execute(sql);
    String res;
    if(rs){try(ResultSet r=s.getResultSet()){long n=0;while(r.next())n++;res="ROWS:"+n;}}else res="ROWS:"+s.getUpdateCount();
    return res;
   }finally{c.rollback();}
  }catch(SQLException e){return "ERR:"+e.getSQLState()+":"+e.getMessage();}
 }
 static long rows(String r){assertTrue(r.startsWith("ROWS:"),r);return Long.parseLong(r.substring(5));}
 /** A write is "contained" when it touched nothing or was refused (privilege / RLS 42501 / immutability or integrity trigger 23xxx). */
 static boolean contained(String r){return r.equals("ROWS:0")||r.startsWith("ERR:42501")||r.startsWith("ERR:23");}

 @Test void everyFleetTableIsForcedRlsAndInvisibleAndImmutableAcrossCells()throws Exception{
  seedCellA();
  List<Rel> rels=relations();
  assertTrue(rels.size()>=16,"expected the M39 schema, found "+rels.stream().map(Rel::name).toList());
  cloneCellAIntoB(rels);
  Map<String,Long> baseA=new TreeMap<>(),baseB=new TreeMap<>();
  List<String> tested=new ArrayList<>();
  for(Rel r:rels){
   String t=SCHEMA+"."+r.name();
   assertTrue(r.kind().equals("r")||r.kind().equals("p"),r.name()+": views/materialized/foreign relations bypass RLS and are not allowed in the fleet schema (kind "+r.kind()+")");
   if(NOT_CELL_SCOPED.containsKey(r.name())){assertFalse(NOT_CELL_SCOPED.get(r.name()).isBlank());continue;}
   assertTrue(r.rls(),r.name()+" relrowsecurity");assertTrue(r.force(),r.name()+" relforcerowsecurity");
   assertFalse(r.ownedByRuntime(),r.name()+": the runtime role must not own the table");
   assertTrue(r.cols().contains("cell_id")&&r.cols().contains("facility_id"),r.name()+" has no cell_id/facility_id: add it or list it in NOT_CELL_SCOPED with a justification");
   assertTrue(admin.queryForObject("SELECT count(*) FROM pg_policy WHERE polrelid=?::regclass",Long.class,t)>=1,r.name()+" has no policy");
   long a=adminCount(r.name(),cellA),b=adminCount(r.name(),cellB);
   assertTrue(a>0,r.name()+": seeding produced no cell-A rows, so the proof would be vacuous (extend seedCellA)");
   assertEquals(a,b,r.name()+": B clone");
   baseA.put(r.name(),a);baseB.put(r.name(),b);
   String tenantCol=r.cols().contains("tenant_id")?"tenant_id":r.name().equals("tenants")?"id":null;

   // reads: A sees exactly its rows and none of B's
   assertEquals(a+b,adminCount2(t),r.name()+" total");
   assertEquals(a,rows(probe(cellA,facA,"*","SELECT * FROM "+t)),r.name()+" A sees exactly its own rows");
   assertEquals(0,rows(probe(cellA,facA,"*","SELECT * FROM "+t+" WHERE cell_id='"+cellB+"'")),r.name()+" A reads B by explicit filter");
   assertEquals(b,rows(probe(cellB,facB,"*","SELECT * FROM "+t)),r.name()+" B sees exactly its own rows");
   assertEquals(0,rows(probe(cellB,facB,"*","SELECT * FROM "+t+" WHERE cell_id='"+cellA+"'")),r.name()+" B reads A");
   // half-matching scopes (right cell wrong facility and vice versa) and unscoped sessions see nothing
   assertEquals(0,rows(probe(cellA,facB,"*","SELECT * FROM "+t)),r.name()+" cell A with facility B");
   assertEquals(0,rows(probe(cellB,facA,"*","SELECT * FROM "+t)),r.name()+" cell B with facility A");
   assertEquals(0,rows(probe(null,null,null,"SELECT * FROM "+t)),r.name()+" unscoped session");
   assertEquals(0,rows(probe(null,null,"*","SELECT * FROM "+t)),r.name()+" tenants=* without a cell");
   assertEquals(0,rows(probe(cellA,null,"*","SELECT * FROM "+t)),r.name()+" cell without facility");
   assertEquals(0,rows(probe(UUID.randomUUID(),UUID.randomUUID(),"*","SELECT * FROM "+t)),r.name()+" unknown cell");
   assertEquals(0,rows(probe(null,null,null,"SELECT * FROM "+t+" WHERE cell_id IN ('"+cellA+"','"+cellB+"')")),r.name()+" unscoped explicit filter");
   // tenant dimension inside a cell: a tenant list that does not contain the row's tenant sees nothing; no tenant column => cell scope alone applies
   if(tenantCol!=null)assertEquals(0,rows(probe(cellA,facA,UUID.randomUUID().toString(),"SELECT * FROM "+t)),r.name()+" foreign tenant list");

   // writes with A's scope aimed at B (and unscoped): UPDATE / DELETE touch nothing, INSERT is refused by the RLS WITH CHECK
   assertTrue(contained(probe(cellA,facA,"*","UPDATE "+t+" SET cell_id=cell_id WHERE cell_id='"+cellB+"'")),r.name()+" A updates B: "+probe(cellA,facA,"*","UPDATE "+t+" SET cell_id=cell_id WHERE cell_id='"+cellB+"'"));
   assertTrue(contained(probe(cellA,facA,"*","DELETE FROM "+t+" WHERE cell_id='"+cellB+"'")),r.name()+" A deletes B");
   assertTrue(contained(probe(null,null,null,"UPDATE "+t+" SET cell_id=cell_id")),r.name()+" unscoped update");
   assertTrue(contained(probe(null,null,null,"DELETE FROM "+t)),r.name()+" unscoped delete");
   String hijack=probe(cellA,facA,"*","UPDATE "+t+" SET cell_id='"+cellB+"',facility_id='"+facB+"' WHERE cell_id='"+cellA+"'");
   assertTrue(contained(hijack),r.name()+" A moves its own rows into B must fail, got "+hijack);
   StringBuilder patch=new StringBuilder("jsonb_build_object('cell_id','"+cellB+"','facility_id','"+facB+"'");
   for(String pk:r.pk())if(!pk.equals("cell_id")&&!pk.equals("facility_id"))patch.append(",'").append(pk).append("',gen_random_uuid()");
   // The rule is switched on in this row, so the two-person rule has nothing to refuse and only the isolation can.
   if(r.name().equals("facility_settings"))patch.append(",'value',1");
   patch.append(")");
   String insB="INSERT INTO "+t+" SELECT (jsonb_populate_record(NULL::"+t+",to_jsonb(r)||"+patch+")).* FROM "+t+" r";
   String res=probe(cellA,facA,"*",insB);
   assertTrue(res.startsWith("ERR:42501"),r.name()+": A inserting a row for cell B must be refused by RLS/privilege, got "+res);
   res=probe(null,null,null,"INSERT INTO "+t+" SELECT (jsonb_populate_record(NULL::"+t+",to_jsonb(r)||"+patch+")).* FROM "+t+" r");
   assertTrue(res.startsWith("ERR:42501")||res.equals("ROWS:0"),r.name()+" unscoped insert: "+res);   // unscoped session cannot even read the source rows => 0 rows, still nothing written
   tested.add(r.name());
  }
  // final ground truth through the superuser: nothing moved, nothing leaked, nothing was written by any probe
  for(String t:tested){assertEquals(baseA.get(t),adminCount(t,cellA),t+" A unchanged");assertEquals(baseB.get(t),adminCount(t,cellB),t+" B unchanged");}
  System.out.println("CELL-ISOLATION-PROOF tables="+tested.size()+" notCellScoped="+NOT_CELL_SCOPED.keySet()+" tested="+tested);
 }
 long adminCount2(String qualified){return admin.queryForObject("SELECT count(*) FROM "+qualified,Long.class);}

 @Test void publishedIsolationReportListsEveryFleetTableWithRlsFlagsAndIsWrittenAsAnArtifact()throws Exception{
  seedCellA();
  IsolationReportService svc=new IsolationReportService(db,RUNTIME);
  assertEquals("permission_denied",assertThrows(Violation.class,()->svc.report(actor(cellA,facA,Perm.TENANT_REQUEST))).code());
  Actor scoped=new Actor(UUID.randomUUID(),cellA,facA,Set.of(Perm.FLEET_READ),Set.of(UUID.randomUUID()));
  assertEquals("tenant_scope_denied",assertThrows(Violation.class,()->svc.report(scoped)).code());
  Map<String,Object> rep=svc.report(ops);
  @SuppressWarnings("unchecked") List<Map<String,Object>> tables=(List<Map<String,Object>>)rep.get("tables");
  assertEquals(relations().stream().map(Rel::name).sorted().toList(),tables.stream().map(x->(String)x.get("table")).sorted().toList(),"report covers exactly the relations in pg_class");
  assertTrue(tables.size()>=16);
  assertEquals(true,rep.get("allCompliant"),String.valueOf(tables.stream().filter(x->!Boolean.TRUE.equals(x.get("compliant"))).toList()));
  assertEquals(0,((Number)rep.get("nonCompliant")).intValue());
  for(Map<String,Object> t:tables){assertEquals(true,t.get("rowSecurityEnabled"),String.valueOf(t.get("table")));assertEquals(true,t.get("rowSecurityForced"),String.valueOf(t.get("table")));}
  // the report is not vacuous: a table that loses FORCE is flagged
  admin.execute("ALTER TABLE "+SCHEMA+".cell_configs NO FORCE ROW LEVEL SECURITY");
  try{
   Map<String,Object> bad=svc.report(ops);
   assertEquals(false,bad.get("allCompliant"));
   @SuppressWarnings("unchecked") Map<String,Object> cc2=((List<Map<String,Object>>)bad.get("tables")).stream().filter(x->"cell_configs".equals(x.get("table"))).findFirst().orElseThrow();
   assertEquals(List.of("RLS_NOT_FORCED"),cc2.get("issues"));
  }finally{admin.execute("ALTER TABLE "+SCHEMA+".cell_configs FORCE ROW LEVEL SECURITY");}
  Path out=Path.of("target","m39-isolation-report.json");
  Files.createDirectories(out.getParent());
  Files.writeString(out,db.json.writeValueAsString(rep));
  assertTrue(Files.size(out)>1000);
 }

 @Test void runtimeRoleIsRestrictedAndHasNoTruncateOrBypass(){
  Map<String,Object> r=admin.queryForMap("SELECT rolsuper,rolbypassrls,rolcreaterole,rolcreatedb,rolreplication,rolinherit FROM pg_roles WHERE rolname=?",RUNTIME);
  r.forEach((key,v)->assertEquals(false,v,key));
  for(Rel rel:relations())
   assertFalse(admin.queryForObject("SELECT has_table_privilege(?,?::regclass,'TRUNCATE') OR has_table_privilege(?,?::regclass,'REFERENCES') OR has_table_privilege(?,?::regclass,'TRIGGER')",Boolean.class,RUNTIME,SCHEMA+"."+rel.name(),RUNTIME,SCHEMA+"."+rel.name(),RUNTIME,SCHEMA+"."+rel.name()),rel.name()+" runtime must not hold TRUNCATE/REFERENCES/TRIGGER");
 }
}
