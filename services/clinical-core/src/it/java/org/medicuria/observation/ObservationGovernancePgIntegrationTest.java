package org.medicuria.observation;

import java.math.BigDecimal;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.observation.ObservationPorts.*;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/** M06 policy + quarantine (V050 + R050) on a REAL PostgreSQL 18.6 as the restricted runtime role. Synthetic data only; no thresholds are seeded. */
final class ObservationGovernancePgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static final Set<String> ALL=Set.of("observation:policy_propose","observation:policy_review","observation:policy_read","observation.write","observation:quarantine_resolve","observation:quarantine_read");
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),tenant2=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID(),fac3=UUID.randomUUID();
 private final Instant now=Instant.now();
 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private String str(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getString(1);}}}
 private void fixtures()throws SQLException{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   for(UUID t:List.of(tenant,tenant2))exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",t,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"O1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"O2-"+fac2);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant2,cell,fac3,"O3-"+fac3);
  }
 }
 private TrustedAccessContext who(UUID t,UUID f,Set<String> caps){return new TrustedAccessContext(t,f,UUID.randomUUID(),caps,Set.of());}
 private TrustedAccessContext who(){return who(tenant,fac,ALL);}
 private BedOccupancyJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private ObservationGovernanceJdbc svc(TrustedAccessContext a){return new ObservationGovernanceJdbc(scoped(a),clear->{byte[] out=new byte[clear.length+16];for(int i=0;i<clear.length;i++)out[i]=(byte)(clear[i]^0x5A);return out;});}
 private UUID patient()throws Exception{UUID p=UUID.randomUUID();try(Connection c=admin()){exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,p,fac);}return p;}
 private static ObservationGovernanceJdbc.PolicyProposal range(PolicyKind k,String lo,String hi){
  return new ObservationGovernanceJdbc.PolicyProposal(k,"code-x","unit-x",lo==null?null:new BigDecimal(lo),hi==null?null:new BigDecimal(hi),null,null,"Synthetic governance record #1",null);
 }
 private static void refused(String code,Runnable r){var e=assertThrows(ObservationGovernanceJdbc.Refused.class,r::run);assertEquals(code,e.code());}

 /** The hospital asks for a second person at a measurement rule (observation.policy_second_person, V1220; off by default). */
 /** The audit rows of one policy, in order, found through the event that carries the same command id. */
 private String audited(UUID policy)throws SQLException{return str("SELECT string_agg(a.operation||' '||a.actor_id,',' ORDER BY a.audit_seq) FROM safety_command_audit a JOIN clinical_outbox o ON o.tenant_id=a.tenant_id AND o.correlation_id=a.command_id AND o.event_type=a.operation WHERE a.module='M06' AND a.outcome='OK' AND o.aggregate_id=?",policy);}
 private void askForASecondPerson()throws SQLException{
  try(Connection c=admin()){exec(c,"INSERT INTO clinical_workflow_rules(tenant_id,facility_id,rule_key,version,command_id,enabled,reason_code,changed_by,changed_at) VALUES(?,?,'observation.policy_second_person',1,gen_random_uuid(),true,'HOSPITAL_CHOICE',gen_random_uuid(),clock_timestamp())",tenant,fac);}
 }
 @Test void onePersonMayProposeAndActivateUnlessTheHospitalAsksForTwo()throws Exception{
  ready();fixtures();var me=who();var s=svc(me);
  var p=s.propose(me,UUID.randomUUID(),range(PolicyKind.CRITICAL,"5",null),now);
  s.activate(me,p.id(),"cited record read",now);
  assertEquals(1,s.active(tenant,fac,"code-x","unit-x").size());
  assertEquals("false",str("SELECT second_person_required::text FROM observation_policy_versions WHERE policy_id=?",p.id()),"the rule in force is stamped on the row");
  askForASecondPerson();
  var next=s.propose(me,UUID.randomUUID(),range(PolicyKind.CRITICAL,"6",null),now);
  refused("maker_checker",()->s.activate(me,next.id(),"mine",now));
  // The database refuses by itself: the runtime role writes the review without the Java check.
  try(Connection c=runtime()){
   c.setAutoCommit(false);ScopedDbTransaction.bind(c,me);
   assertThrows(SQLException.class,()->exec(c,"UPDATE observation_policy_versions SET status='REJECTED',reviewed_by=proposed_by,reviewed_at=clock_timestamp(),review_note='x' WHERE policy_id=?",next.id()));c.rollback();
  }
 }

 @Test void noThresholdIsSeededAndAPolicyStaysInertUntilADifferentPersonActivatesIt()throws Exception{
  ready();fixtures();askForASecondPerson();
  assertEquals(0L,count("SELECT count(*) FROM observation_policy_versions WHERE tenant_id=? AND facility_id=?",tenant,fac),"a new facility starts with no policy: nothing is seeded or defaulted");
  var maker=who();var checker=who();var s=svc(maker);UUID cmd=UUID.randomUUID();
  var p=s.propose(maker,cmd,range(PolicyKind.PLAUSIBILITY,"0","300"),now);assertFalse(p.replayed());
  assertTrue(s.propose(maker,cmd,range(PolicyKind.PLAUSIBILITY,"0","300"),now).replayed(),"idempotent by command id");
  refused("command_id_reused",()->s.propose(maker,cmd,range(PolicyKind.CRITICAL,"0","300"),now));
  assertEquals(0,svc(maker).active(tenant,fac,"code-x","unit-x").size(),"PROPOSED policies are never evaluated");
  refused("proposal_pending",()->s.propose(maker,UUID.randomUUID(),range(PolicyKind.PLAUSIBILITY,"1","299"),now));
  assertEquals(List.of(p.id()),s.waiting(maker).stream().map(ObservationGovernanceJdbc.Policy::policyId).toList(),"what waits is found without knowing its code");
  refused("maker_checker",()->s.activate(maker,p.id(),"self",now));
  var noCap=who(tenant,fac,Set.of("observation:policy_propose"));
  refused("permission_denied",()->svc(noCap).activate(noCap,p.id(),"x",now));
  svc(checker).activate(checker,p.id(),"reviewed against the cited record",now);
  var active=svc(maker).active(tenant,fac,"code-x","unit-x");
  assertEquals(1,active.size());assertEquals(PolicyKind.PLAUSIBILITY,active.get(0).kind());assertEquals(1,active.get(0).version());
  assertEquals(0,active.get(0).lower().compareTo(BigDecimal.ZERO));
  refused("policy_not_pending",()->svc(checker).activate(checker,p.id(),"again",now));
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='observation_policy.activated'",p.id()));
  assertEquals(0,svc(maker).active(tenant,fac,"code-x","other-unit").size(),"scoped to the exact code and unit");
 }

 @Test void aNewVersionRetiresTheOldOneAtomicallyAndHistoryIsKeptAndContentIsImmutable()throws Exception{
  ready();fixtures();var maker=who();var checker=who();var s=svc(maker);
  var v1=s.propose(maker,UUID.randomUUID(),range(PolicyKind.CRITICAL,"5",null),now);svc(checker).activate(checker,v1.id(),"ok",now);
  var v2=s.propose(maker,UUID.randomUUID(),range(PolicyKind.CRITICAL,"6",null),now);
  assertEquals(2,Integer.parseInt(str("SELECT version::text FROM observation_policy_versions WHERE policy_id=?",v2.id())));
  assertEquals(0,new BigDecimal("5").compareTo(svc(maker).active(tenant,fac,"code-x","unit-x").get(0).lower()),"v1 stays active until v2 is reviewed");
  svc(checker).activate(checker,v2.id(),"supersedes v1",now);
  var active=svc(maker).active(tenant,fac,"code-x","unit-x");assertEquals(1,active.size());assertEquals(2,active.get(0).version());
  assertEquals("RETIRED",str("SELECT status FROM observation_policy_versions WHERE policy_id=?",v1.id()));
  var history=s.history(maker,"code-x");assertEquals(2,history.size());assertEquals(2,history.get(0).version());
  try(Connection c=runtime()){
   c.setAutoCommit(false);ScopedDbTransaction.bind(c,maker);
   var e=assertThrows(SQLException.class,()->exec(c,"UPDATE observation_policy_versions SET lower_bound=1 WHERE policy_id=?",v2.id()));
   assertEquals("42501",e.getSQLState(),"content columns are not grantable to the runtime role");c.rollback();
  }
  try(Connection c=admin()){ // even the owner cannot rewrite content or delete
   var e=assertThrows(SQLException.class,()->exec(c,"UPDATE observation_policy_versions SET lower_bound=1 WHERE policy_id=?",v2.id()));assertEquals("23514",e.getSQLState());
   var d=assertThrows(SQLException.class,()->exec(c,"DELETE FROM observation_policy_versions WHERE policy_id=?",v2.id()));assertEquals("23514",d.getSQLState());
   var t=assertThrows(SQLException.class,()->exec(c,"UPDATE observation_policy_versions SET status='ACTIVE' WHERE policy_id=?",v1.id()));assertEquals("23514",t.getSQLState(),"RETIRED is final");
  }
  svc(checker).retire(checker,v2.id(),now);
  assertEquals(0,svc(maker).active(tenant,fac,"code-x","unit-x").size(),"retirement stops evaluation; nothing is substituted");
  refused("policy_not_active",()->svc(checker).retire(checker,v2.id(),now));
  // Each step is in the command audit once, with the person; the command id leads through the event to the policy. The refused step left nothing.
  assertEquals("observation_policy.proposed "+maker.actorId()+",observation_policy.activated "+checker.actorId()+",observation_policy.retired "+checker.actorId(),audited(v2.id()));
 }

 /** A limit on SPO2 judges the room-air and on-oxygen readings of the ward as it does at triage; other codes, units and kinds stay exact. */
 @Test void aLimitOnOxygenSaturationReachesTheWardReadings()throws Exception{
  ready();fixtures();var me=who();var s=svc(me);
  for(var k:List.of(PolicyKind.CRITICAL,PolicyKind.PLAUSIBILITY)){
   var p=s.propose(me,UUID.randomUUID(),new ObservationGovernanceJdbc.PolicyProposal(k,"SPO2","unit-x",new BigDecimal("5"),null,null,null,"Synthetic governance record #1",null),now);
   s.activate(me,p.id(),"cited record read",now);
  }
  for(var code:List.of("SPO2_ROOM_AIR","SPO2_ON_OXYGEN"))
   assertEquals(List.of(PolicyKind.CRITICAL),s.active(tenant,fac,code,"unit-x").stream().map(ActivePolicy::kind).toList(),code);
  assertEquals(2,s.active(tenant,fac,"SPO2","unit-x").size());
  assertEquals(0,s.active(tenant,fac,"SPO2_ROOM_AIR","other-unit").size());assertEquals(0,s.active(tenant,fac,"code-x","unit-x").size());
 }

 @Test void rejectionNeedsAReasonAndADifferentPersonAndInvalidShapesAreRefused()throws Exception{
  ready();fixtures();askForASecondPerson();var maker=who();var checker=who();var s=svc(maker);
  var p=s.propose(maker,UUID.randomUUID(),range(PolicyKind.PLAUSIBILITY,"0","10"),now);
  refused("review_note_required",()->svc(checker).reject(checker,p.id()," ",now));
  refused("maker_checker",()->s.reject(maker,p.id(),"mine",now));
  svc(checker).reject(checker,p.id(),"wrong source",now);
  assertEquals("REJECTED",str("SELECT status FROM observation_policy_versions WHERE policy_id=?",p.id()));
  assertEquals("observation_policy.proposed "+maker.actorId()+",observation_policy.rejected "+checker.actorId(),audited(p.id()));
  refused("policy_not_pending",()->svc(checker).activate(checker,p.id(),"x",now));
  refused("invalid_policy",()->s.propose(maker,UUID.randomUUID(),range(PolicyKind.PLAUSIBILITY,null,null),now));
  refused("invalid_policy",()->s.propose(maker,UUID.randomUUID(),range(PolicyKind.PLAUSIBILITY,"10","1"),now));
  refused("invalid_policy",()->s.propose(maker,UUID.randomUUID(),new ObservationGovernanceJdbc.PolicyProposal(PolicyKind.STALENESS,"c","u",BigDecimal.ONE,null,60,0,"source ref",null),now));
  refused("invalid_policy",()->s.propose(maker,UUID.randomUUID(),new ObservationGovernanceJdbc.PolicyProposal(PolicyKind.STALENESS,"c","u",null,null,0,0,"source ref",null),now));
  refused("invalid_policy",()->s.propose(maker,UUID.randomUUID(),new ObservationGovernanceJdbc.PolicyProposal(PolicyKind.PLAUSIBILITY,"c","u",BigDecimal.ZERO,null,null,null,"  ",null),now));
  var st=s.propose(maker,UUID.randomUUID(),new ObservationGovernanceJdbc.PolicyProposal(PolicyKind.STALENESS,"c","u",null,null,3600,120,"Synthetic staleness record",null),now);
  svc(checker).activate(checker,st.id(),"ok",now);
  var a=svc(maker).active(tenant,fac,"c","u").get(0);assertEquals(3600,a.maxAgeSeconds());assertEquals(120,a.maxFutureSkewSeconds());
  // the database enforces maker-checker independently of the Java code
  try(Connection c=admin()){
   var e=assertThrows(SQLException.class,()->exec(c,"INSERT INTO observation_policy_versions (tenant_id,facility_id,policy_id,command_id,policy_kind,observation_code,unit,version,lower_bound,source_ref,status,proposed_by,proposed_at,reviewed_by,reviewed_at) VALUES (?,?,?,?,'CRITICAL','d','d',1,1,'source ref','ACTIVE',?,now(),?,now())",tenant,fac,UUID.randomUUID(),UUID.randomUUID(),maker.actorId(),maker.actorId()));
   assertEquals("23514",e.getSQLState());
  }
 }

 @Test void policiesAreIsolatedByTenantAndFacility()throws Exception{
  ready();fixtures();var maker=who();var checker=who();var s=svc(maker);
  var p=s.propose(maker,UUID.randomUUID(),range(PolicyKind.CRITICAL,"1",null),now);svc(checker).activate(checker,p.id(),"ok",now);
  var otherFacility=who(tenant,fac2,ALL);var otherTenant=who(tenant2,fac3,ALL);
  assertEquals(0,svc(otherFacility).history(otherFacility,"code-x").size());
  assertEquals(0,svc(otherTenant).history(otherTenant,"code-x").size());
  assertEquals(0,svc(otherFacility).active(tenant,fac,"code-x","unit-x").size(),"forged scope arguments cannot widen what row security shows");
  refused("not_found",()->svc(otherTenant).activate(otherTenant,p.id(),"x",now));
  refused("not_found",()->svc(otherFacility).resolve(otherFacility,UUID.randomUUID(),true,"REVIEWED_OK",now));
  var forged=assertThrows(SQLException.class,()->{try(Connection c=runtime()){c.setAutoCommit(false);ScopedDbTransaction.bind(c,otherFacility);
   exec(c,"INSERT INTO observation_policy_versions (tenant_id,facility_id,policy_id,command_id,policy_kind,observation_code,unit,version,lower_bound,source_ref,status,proposed_by,proposed_at) VALUES (?,?,?,?,'CRITICAL','x','x',1,1,'source ref','PROPOSED',?,now())",tenant,fac,UUID.randomUUID(),UUID.randomUUID(),otherFacility.actorId());}});
  assertEquals("42501",forged.getSQLState());
  var spoofedActor=assertThrows(SQLException.class,()->{try(Connection c=runtime()){c.setAutoCommit(false);ScopedDbTransaction.bind(c,maker);
   exec(c,"INSERT INTO observation_policy_versions (tenant_id,facility_id,policy_id,command_id,policy_kind,observation_code,unit,version,lower_bound,source_ref,status,proposed_by,proposed_at) VALUES (?,?,?,?,'CRITICAL','y','y',1,1,'source ref','PROPOSED',?,now())",tenant,fac,UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID());}});
  assertEquals("42501",spoofedActor.getSQLState(),"proposed_by must be the bound actor");
 }

 @Test void concurrentActivationsLeaveExactlyOneActiveVersion()throws Exception{
  ready();fixtures();var maker=who();var checker1=who();var checker2=who();var s=svc(maker);
  var v1=s.propose(maker,UUID.randomUUID(),range(PolicyKind.CRITICAL,"5",null),now);
  var ex=Executors.newFixedThreadPool(2);var go=new CountDownLatch(1);List<Future<String>> out=new ArrayList<>();
  for(var who:List.of(checker1,checker2))out.add(ex.submit(()->{go.await();try{svc(who).activate(who,v1.id(),"race",now);return "ok";}catch(ObservationGovernanceJdbc.Refused r){return r.code();}}));
  go.countDown();List<String> results=new ArrayList<>();for(var f:out)results.add(f.get(20,TimeUnit.SECONDS));ex.shutdown();
  assertEquals(1,results.stream().filter("ok"::equals).count(),results.toString());
  assertEquals(1L,count("SELECT count(*) FROM observation_policy_versions WHERE status='ACTIVE' AND observation_code='code-x' AND tenant_id=? AND facility_id=?",tenant,fac));
 }

 @Test void quarantineHoldsOnlySealedPayloadIsIdempotentAndNeedsADifferentResolver()throws Exception{
  ready();fixtures();var capturer=who();var reviewer=who();var s=svc(capturer);UUID p=patient(),enc=UUID.randomUUID(),cmd=UUID.randomUUID();
  Map<String,String> inputs=Map.of("observationId",UUID.randomUUID().toString(),"code","code-x","unit","unit-x","value","123456.789","measuredAt","2020-01-01T00:00:00Z");
  var req=new QuarantineRequest(cmd,p,enc,"observation.capture_numeric","code-x","unit-x","IMPLAUSIBLE_VALUE",null,inputs,now);
  s.quarantine(capturer,req);s.quarantine(capturer,req);
  assertEquals(1L,count("SELECT count(*) FROM observation_quarantine WHERE command_id=?",cmd),"replay creates one row");
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE event_type='observation.quarantined' AND correlation_id=?",cmd));
  assertEquals(0L,count("SELECT count(*) FROM observation_quarantine WHERE position(convert_to('123456.789','UTF8') in sealed_payload)>0"),"the measured value is not stored in clear");
  refused("command_id_reused",()->s.quarantine(capturer,new QuarantineRequest(cmd,p,enc,"observation.capture_numeric","code-x","unit-x","IMPLAUSIBLE_VALUE",null,Map.of("value","1"),now)));
  refused("invalid_quarantine",()->s.quarantine(capturer,new QuarantineRequest(UUID.randomUUID(),p,enc,"observation.capture_numeric","c","u","bad reason",null,inputs,now)));
  var noSeal=new ObservationGovernanceJdbc(scoped(capturer),clear->clear);
  refused("seal_unavailable",()->noSeal.quarantine(capturer,new QuarantineRequest(UUID.randomUUID(),p,enc,"observation.capture_numeric","c","u","IMPLAUSIBLE_VALUE",null,inputs,now)));
  var noSealer=new ObservationGovernanceJdbc(scoped(capturer),null);
  refused("seal_unavailable",()->noSealer.quarantine(capturer,new QuarantineRequest(UUID.randomUUID(),p,enc,"observation.capture_numeric","c","u","IMPLAUSIBLE_VALUE",null,inputs,now)));
  refused("not_found",()->s.quarantine(capturer,new QuarantineRequest(UUID.randomUUID(),UUID.randomUUID(),enc,"observation.capture_numeric","c","u","IMPLAUSIBLE_VALUE",null,inputs,now)));
  var page=s.listOpen(capturer,null,10);assertEquals(1,page.rows().size());UUID id=page.rows().get(0).quarantineId();
  assertEquals("IMPLAUSIBLE_VALUE",page.rows().get(0).reason());
  refused("maker_checker",()->s.resolve(capturer,id,true,"REVIEWED_OK",now));
  refused("invalid_resolution",()->svc(reviewer).resolve(reviewer,id,true,"lowercase",now));
  var noCap=who(tenant,fac,Set.of("observation.write"));
  refused("permission_denied",()->svc(noCap).resolve(noCap,id,true,"REVIEWED_OK",now));
  svc(reviewer).resolve(reviewer,id,false,"CONFIRMED_ARTEFACT",now);
  assertEquals("DISCARDED",str("SELECT status FROM observation_quarantine WHERE quarantine_id=?",id));
  assertEquals(0,s.listOpen(capturer,null,10).rows().size());
  refused("quarantine_resolved",()->svc(reviewer).resolve(reviewer,id,true,"REVIEWED_OK",now));
  try(Connection c=admin()){
   var e=assertThrows(SQLException.class,()->exec(c,"UPDATE observation_quarantine SET reason_code='OTHER_REASON' WHERE quarantine_id=?",id));assertEquals("23514",e.getSQLState());
   var d=assertThrows(SQLException.class,()->exec(c,"DELETE FROM observation_quarantine WHERE quarantine_id=?",id));assertEquals("23514",d.getSQLState());
  }
 }

 @Test void quarantineListIsCursorPagedAndScopedAndRlsBlocksCrossFacility()throws Exception{
  ready();fixtures();var capturer=who();var s=svc(capturer);UUID p=patient(),enc=UUID.randomUUID();
  List<UUID> ids=new ArrayList<>();
  for(int i=0;i<5;i++){
   s.quarantine(capturer,new QuarantineRequest(UUID.randomUUID(),p,enc,"observation.capture_numeric","code-x","unit-x","STALE_MEASUREMENT",null,Map.of("value",""+i),now.plusMillis(i)));
  }
  var first=s.listOpen(capturer,null,2);assertEquals(2,first.rows().size());assertNotNull(first.nextCursor());
  var second=s.listOpen(capturer,first.nextCursor(),2);assertEquals(2,second.rows().size());assertNotNull(second.nextCursor());
  var third=s.listOpen(capturer,second.nextCursor(),2);assertEquals(1,third.rows().size());assertNull(third.nextCursor());
  Set<UUID> seen=new HashSet<>();for(var pg:List.of(first,second,third))pg.rows().forEach(r->seen.add(r.quarantineId()));assertEquals(5,seen.size(),"no row repeated or skipped");
  refused("invalid_page",()->s.listOpen(capturer,null,0));refused("invalid_page",()->s.listOpen(capturer,null,101));
  var other=who(tenant,fac2,ALL);
  assertEquals(0,svc(other).listOpen(other,null,10).rows().size());
  assertEquals(0,svc(other).listOpen(other,first.nextCursor(),10).rows().size(),"a foreign cursor reveals nothing");
  var writeless=who(tenant,fac,Set.of("observation:quarantine_read"));
  refused("permission_denied",()->svc(writeless).quarantine(writeless,new QuarantineRequest(UUID.randomUUID(),p,enc,"observation.capture_numeric","c","u","STALE_MEASUREMENT",null,Map.of(),now)));
 }
}
