package org.medicuria.triage;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.postgresql.ds.PGSimpleDataSource;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.http.BearerAdmission;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedClinicalAccessEvidence;
import org.medicuria.security.TrustedSessionAdmission;
import static org.junit.jupiter.api.Assertions.*;

/**
 * M03 acuity policy (V035 + R036) on a REAL PostgreSQL 18.6 as the restricted runtime role, driven through the real JDBC store, the HTTP handler
 * and the policy-enforcing triage gateway. Synthetic labels ("SYN-A", "SYN-B") only: they carry no clinical meaning and no scale is built in.
 */
final class TriageAcuityPolicyPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static PGSimpleDataSource runtimeSource(){var d=new PGSimpleDataSource();d.setUrl(env("MEDICURIA_CC_TEST_JDBC_URL"));d.setUser(env("MEDICURIA_CC_TEST_DB_USER"));d.setPassword(env("MEDICURIA_CC_TEST_DB_PASSWORD"));return d;}
 private static final SecretKey KEY=new SecretKeySpec(new byte[32],"AES");
 private static final TriageJdbcPersistence.KeyResolver KEYS=new TriageJdbcPersistence.KeyResolver(){
  public SecretKey activeKey(){return KEY;} public SecretKey resolve(String id){return KEY;} public String activeId(){return "kms-dev-test-01";}};
 private static final Set<String> GOV=Set.of("triage:policy_propose","triage:policy_review","triage:policy_read");
 private static final Set<String> CLIN=Set.of("triage:intake","triage:queue","triage:assess","triage:sign","triage:prioritize","triage:read");

 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID();
 private final Instant now=Instant.now();
 private HttpServer server;private final HttpClient client=HttpClient.newHttpClient();

 @AfterEach void stop(){if(server!=null){server.stop(0);server=null;}}
 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private void fixtures()throws SQLException{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"T1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"T2-"+fac2);
  }
 }
 private TrustedAccessContext who(UUID f,Set<String> caps){return new TrustedAccessContext(tenant,f,UUID.randomUUID(),caps,Set.of());}
 private BedOccupancyJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private TriageAcuityPolicyJdbc store(){return new TriageAcuityPolicyJdbc(this::scoped);}
 private static TriageAcuityPolicyJdbc.Proposal proposal(Integer interval){
  return new TriageAcuityPolicyJdbc.Proposal("Synthetic governance record #1",List.of(
   new TriageAcuityPolicyJdbc.LabelInput("SYN-A",1,"Synthetic A","Synthetique A",interval),
   new TriageAcuityPolicyJdbc.LabelInput("SYN-B",2,"Synthetic B","Synthetique B",null)));
 }
 private static void refused(String code,Runnable r){var e=assertThrows(TriageAcuityPolicyJdbc.Refused.class,r::run);assertEquals(code,e.code());}

 @Test void noScaleIsSeededAndAPolicyStaysInertUntilADifferentPersonActivatesIt()throws Exception{
  ready();fixtures();
  assertEquals(0L,count("SELECT count(*) FROM triage_acuity_policy_versions WHERE tenant_id=?",tenant),"nothing is seeded");
  var maker=who(fac,GOV);var checker=who(fac,GOV);var s=store();UUID cmd=UUID.randomUUID();
  var p=s.propose(maker,cmd,proposal(600),now);assertFalse(p.replayed());
  assertTrue(s.propose(maker,cmd,proposal(600),now).replayed(),"idempotent by command id");
  refused("command_id_reused",()->s.propose(maker,cmd,new TriageAcuityPolicyJdbc.Proposal("another source",proposal(1).labels()),now));
  assertTrue(s.active(maker).orElseThrow().standard(),"PROPOSED is never enforced: the standard levels stay");
  refused("proposal_pending",()->s.propose(maker,UUID.randomUUID(),proposal(null),now));
  refused("maker_checker",()->s.activate(maker,p.id(),"self",now));
  var noCap=who(fac,Set.of("triage:policy_propose"));
  refused("permission_denied",()->s.activate(noCap,p.id(),"x",now));
  refused("invalid_policy",()->s.propose(maker,UUID.randomUUID(),new TriageAcuityPolicyJdbc.Proposal("src ref",List.of()),now));
  refused("invalid_policy",()->s.propose(maker,UUID.randomUUID(),new TriageAcuityPolicyJdbc.Proposal("src ref",List.of(
   new TriageAcuityPolicyJdbc.LabelInput("X",1,"a","b",null),new TriageAcuityPolicyJdbc.LabelInput("Y",1,"a","b",null))),now));
  s.activate(checker,p.id(),"reviewed against the cited record",now);
  var act=s.active(maker).orElseThrow();
  assertEquals(1,act.version());assertEquals(2,act.labels().size());assertEquals("SYN-A",act.labels().get(0).code());assertEquals(600,act.labels().get(0).reassessAfterSeconds());
  refused("policy_not_pending",()->s.activate(checker,p.id(),"again",now));
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='triage_acuity_policy.activated'",p.id()));
  // a new version retires the old one atomically
  var p2=s.propose(maker,UUID.randomUUID(),proposal(null),now);s.activate(checker,p2.id(),null,now);
  assertEquals(2,s.active(maker).orElseThrow().version());
  assertEquals(1L,count("SELECT count(*) FROM triage_acuity_policy_versions WHERE tenant_id=? AND status='ACTIVE'",tenant));
  assertEquals(1L,count("SELECT count(*) FROM triage_acuity_policy_versions WHERE tenant_id=? AND status='RETIRED'",tenant));
  // reject needs a note and a different person
  var p3=s.propose(maker,UUID.randomUUID(),proposal(null),now);
  refused("review_note_required",()->s.reject(checker,p3.id(),"",now));
  refused("maker_checker",()->s.reject(maker,p3.id(),"no",now));
  s.reject(checker,p3.id(),"not clinically sourced",now);
  // facility isolation: the other facility sees no policy and cannot activate this one
  var other=who(fac2,GOV);assertTrue(s.active(other).orElseThrow().standard());
  refused("not_found",()->s.activate(other,p2.id(),"x",now));
  // database immutability (as the owner, bypassing RLS, the triggers still hold)
  try(Connection c=admin()){
   var e=assertThrows(SQLException.class,()->exec(c,"UPDATE triage_acuity_labels SET rank=9 WHERE policy_id=?",p.id()));assertEquals("23514",e.getSQLState());
   var e2=assertThrows(SQLException.class,()->exec(c,"UPDATE triage_acuity_policy_versions SET source_ref='tampered' WHERE policy_id=?",p.id()));assertEquals("23514",e2.getSQLState());
   var e3=assertThrows(SQLException.class,()->exec(c,"DELETE FROM triage_acuity_policy_versions WHERE policy_id=?",p.id()));assertEquals("23514",e3.getSQLState());
  }
 }

 /** The hospital's own choice for one rule, in one facility: two administrators, because switching off a second-person rule takes both. */
 private void onePersonAllowed(UUID facility,String rule)throws Exception{
  for(var admin:List.of(who(facility,Set.of("clinical:workflow_rules")),who(facility,Set.of("clinical:workflow_rules"))))try(Connection c=scoped(admin).open()){
   org.medicuria.workflowrules.WorkflowRules.change(c,admin,UUID.randomUUID(),rule,null,false,"STAFFING",now);c.commit();}
 }

 /** Rule triage.priority_policy_second_person (V1542): on until the hospital chooses; off, one person proposes and decides, and the row and the audit say so. */
 /** V1670: until a list is confirmed the published five levels answer, marked as standard; the hospital can switch them off, and a confirmed list replaces them. */
 @Test void theStandardLevelsAnswerMarkedAsSuchUntilTheHospitalConfirmsItsOwn()throws Exception{
  ready();fixtures();var maker=who(fac,GOV);var checker=who(fac,GOV);var s=store();
  var shipped=s.active(maker).orElseThrow();assertTrue(shipped.standard());
  assertEquals(List.of("P1","P2","P3","P4","P5"),shipped.labels().stream().map(TriageAcuityPolicy.Label::code).toList());
  assertEquals(Arrays.asList(null,900,1800,3600,7200),shipped.labels().stream().map(TriageAcuityPolicy.Label::reassessAfterSeconds).toList());
  assertTrue(shipped.reassessmentDueAt("P1",now).isEmpty(),"level 1 is never left alone: no time");
  assertEquals(0L,count("SELECT count(*) FROM triage_acuity_policy_versions WHERE tenant_id=?",tenant),"nobody appears to have approved them");
  onePersonAllowed(fac,"triage.standard_levels_until_confirmed");
  assertTrue(s.active(maker).isEmpty(),"switched off: nothing until a list is confirmed");
  assertTrue(s.active(who(fac2,GOV)).orElseThrow().standard(),"the other facility keeps its own choice");
  var p=s.propose(maker,UUID.randomUUID(),proposal(600),now);s.activate(checker,p.id(),"ok",now);
  assertFalse(s.active(maker).orElseThrow().standard());assertEquals(p.id(),s.active(maker).orElseThrow().policyId());
 }

 @Test void onePersonMayDecideThePrioritiesOnlyWhenTheHospitalAllowsIt()throws Exception{
  ready();fixtures();var me=who(fac,GOV);var s=store();
  var p=s.propose(me,UUID.randomUUID(),proposal(600),now);
  // While the rule is on the database refuses it too, even when the writer claims the stamp.
  try(Connection c=admin()){
   var e=assertThrows(SQLException.class,()->exec(c,"UPDATE triage_acuity_policy_versions SET status='ACTIVE',reviewed_by=proposed_by,reviewed_at=now(),single_person_allowed=true WHERE policy_id=?",p.id()));
   assertEquals("23514",e.getSQLState());assertTrue(e.getMessage().contains("triage_acuity_policy_second_person"),e.getMessage());
  }
  // The choice of another facility changes nothing here.
  onePersonAllowed(fac2,"triage.priority_policy_second_person");
  refused("maker_checker",()->s.activate(me,p.id(),"self",now));
  onePersonAllowed(fac,"triage.priority_policy_second_person");
  s.activate(me,p.id(),"self",now);
  assertEquals(1,s.active(me).orElseThrow().version());
  var p2=s.propose(me,UUID.randomUUID(),proposal(null),now);s.reject(me,p2.id(),"not needed",now);
  assertEquals(2L,count("SELECT count(*) FROM triage_acuity_policy_versions WHERE tenant_id=? AND reviewed_by=proposed_by AND single_person_allowed",tenant));
  assertEquals(2L,count("SELECT count(*) FROM safety_command_audit WHERE tenant_id=? AND actor_id=? AND operation='settings.acuity_policy_one_person'",tenant,me.actorId()));
 }

 @Test void gatewayFailsClosedWithoutPolicyAcceptsOnlyPolicyLabelsAndStampsTheVersionThenOverdueFollowsThePolicyInterval()throws Exception{
  ready();fixtures();
  var maker=who(fac,GOV);var checker=who(fac,GOV);var s=store();
  UUID patient=UUID.randomUUID(),caseId=UUID.randomUUID();
  var clin=new TrustedAccessContext(tenant,fac,UUID.randomUUID(),CLIN,Set.of(patient));
  var port=new TriageJdbcPersistence(runtimeSource(),KEYS);
  var coordinator=new TriageCommandCoordinator(port,TestPatientGates.ALLOW_ALL);
  var enforcing=new TriageAuthenticatedCommandGateway(coordinator,s).remindingReassessment(TriageEscalationRelay::remind);
  var scope=new TriagePersistencePort.Scope(tenant,fac,patient,caseId);
  java.util.function.Function<Integer,TriageCommand> cmd=rev->new TriageCommand(UUID.randomUUID(),clin.actorId(),rev==0?Instant.now():Instant.now().plusSeconds(5),rev,"Reviewed rationale");
  java.util.function.Supplier<TrustedClinicalAccessEvidence> proof=()->{Instant n=Instant.now();return new TrustedClinicalAccessEvidence(tenant,fac,clin.actorId(),patient,n.minusSeconds(600),n.plusSeconds(600),true,true,true,true,true,true,true,clin.capabilities());};
  coordinator.arrive(clin,proof.get(),scope,cmd.apply(0),null);
  int r=1;
  r=enforcing.execute(clin,proof.get(),scope,cmd.apply(r),TriageAuthenticatedCommandGateway.Input.reference("QUEUE_ENQUEUE",UUID.randomUUID())).revision();
  r=enforcing.execute(clin,proof.get(),scope,cmd.apply(r),TriageAuthenticatedCommandGateway.Input.simple("QUEUE_CALL")).revision();
  r=enforcing.execute(clin,proof.get(),scope,cmd.apply(r),TriageAuthenticatedCommandGateway.Input.simple("ASSESSMENT_BEGIN")).revision();
  r=enforcing.execute(clin,proof.get(),scope,cmd.apply(r),TriageAuthenticatedCommandGateway.Input.observation("OBSERVATION_RECORD",new TriageCase.Observation(UUID.randomUUID(),"obs","1","u",Instant.now().plusSeconds(2).truncatedTo(java.time.temporal.ChronoUnit.MICROS),clin.actorId(),null))).revision();
  r=enforcing.execute(clin,proof.get(),scope,cmd.apply(r),TriageAuthenticatedCommandGateway.Input.simple("ASSESSMENT_ATTEST")).revision();
  final int atPriority=r;
  // maker-checker: a second clinician (not the signer) sets the priority
  var clin2=new TrustedAccessContext(tenant,fac,UUID.randomUUID(),CLIN,Set.of(patient));
  java.util.function.Function<Integer,TriageCommand> cmd2=rev->new TriageCommand(UUID.randomUUID(),clin2.actorId(),Instant.now().plusSeconds(5),rev,"Reviewed rationale");
  java.util.function.Supplier<TrustedClinicalAccessEvidence> proof2=()->{Instant n=Instant.now();return new TrustedClinicalAccessEvidence(tenant,fac,clin2.actorId(),patient,n.minusSeconds(600),n.plusSeconds(600),true,true,true,true,true,true,true,clin2.capabilities());};
  // A label that is none of the standard levels is refused; with the standard levels off, every priority is.
  assertThrows(IllegalArgumentException.class,()->enforcing.execute(clin2,proof2.get(),scope,cmd2.apply(atPriority),TriageAuthenticatedCommandGateway.Input.text("CLINICIAN_PRIORITY_SET","SYN-A")));
  onePersonAllowed(fac,"triage.standard_levels_until_confirmed");onePersonAllowed(fac2,"triage.standard_levels_until_confirmed");
  var noPolicy=assertThrows(IllegalArgumentException.class,()->enforcing.execute(clin2,proof2.get(),scope,cmd2.apply(atPriority),TriageAuthenticatedCommandGateway.Input.text("CLINICIAN_PRIORITY_SET","SYN-A")));
  assertTrue(noPolicy.getMessage().contains("no active acuity policy"),"fail closed with no ACTIVE policy");
  var p=s.propose(maker,UUID.randomUUID(),proposal(1),now);s.activate(checker,p.id(),"ok",now);
  assertThrows(IllegalArgumentException.class,()->enforcing.execute(clin2,proof2.get(),scope,cmd2.apply(atPriority),TriageAuthenticatedCommandGateway.Input.text("CLINICIAN_PRIORITY_SET","NOT-A-LABEL")),"label outside the policy");
  assertEquals(0L,count("SELECT count(*) FROM medicuria_triage_secure_events_quarantine WHERE case_id=? AND revision>?",caseId,atPriority),"refusals write nothing");
  r=enforcing.execute(clin2,proof2.get(),scope,cmd2.apply(atPriority),TriageAuthenticatedCommandGateway.Input.text("CLINICIAN_PRIORITY_SET","SYN-A")).revision();
  var loaded=port.transaction(tx->tx.loadLocked(scope));
  assertEquals("SYN-A",loaded.clinicianPriority());
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='triage.reassessment.due' AND next_attempt_at IS NOT NULL AND delivered_at IS NULL",caseId),"the reminder is booked with the priority");
  assertEquals(p.id()+"@v1",loaded.metadata().get("priorityPolicy"),"the policy version is recorded in the audited state");
  // overdue: the policy interval for SYN-A is 1 second -> overdue later, never earlier; SYN-B has no interval -> never reported
  var policy=s.active(maker).orElseThrow();
  var reader=new TriageReadService();var ev=proof.get();
  var basis=TriageAcuityPolicy.reassessmentBasis(loaded).orElseThrow();
  assertTrue(reader.overdueReassessments(clin,ev,List.of(loaded),basis,policy).isEmpty(),"not yet due at the basis instant (+0s < 1s)");
  assertEquals(1,reader.overdueReassessments(clin,ev,List.of(loaded),basis.plusSeconds(2),policy).size());
  assertTrue(policy.reassessmentDueAt("SYN-B",basis).isEmpty(),"no interval defined: none assumed");
  assertTrue(reader.overdueReassessments(clin,ev,List.of(loaded),basis.plusSeconds(86400*30L),new TriageAcuityPolicy(UUID.randomUUID(),1,List.of(new TriageAcuityPolicy.Label("SYN-A",1,"a","b",null)))).isEmpty());
  // other facility has no policy -> an enforcing gateway there fails closed too
  var elsewhere=new TrustedAccessContext(tenant,fac2,UUID.randomUUID(),CLIN,Set.of());
  assertTrue(s.active(elsewhere).isEmpty());
 }

 private static String tok(String n){return "MEDICURIA_ACUITY_TEST_TOKEN_"+n+"_0123456789";}
 private HttpResponse<String> call(URI base,String method,String path,String token,String body)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve(path));if(token!=null)b.header("Authorization","Bearer "+token);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());else b.header("Content-Type","application/json").method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }

 @Test void httpGovernanceRoundTripWithMakerCheckerForgedScopeAndWrongRoleDenials()throws Exception{
  ready();fixtures();
  UUID maker=UUID.randomUUID(),checker=UUID.randomUUID(),reader=UUID.randomUUID(),nobody=UUID.randomUUID();
  Map<String,UUID> actors=Map.of(tok("MAKER"),maker,tok("CHECKER"),checker,tok("READER"),reader,tok("NOBODY"),nobody);Instant n=Instant.now();
  var session=new TrustedSessionAdmission(t->{UUID a=actors.get(t);return a==null?Optional.empty():Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",a,tenant,fac,n.minusSeconds(60),n.plusSeconds(600),true,false));},
   id->Optional.of(new TrustedSessionAdmission.Privileges(id.actor().equals(reader)?Set.of("triage:prioritize"):id.actor().equals(nobody)?Set.of("triage:read"):GOV,Set.of(),true,true)),"synthetic-issuer","medicuria-tests");
  server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  server.createContext("/",new TriageAcuityPolicyHttpHandler(new BearerAdmission(session),store(),Clock.systemUTC()));server.start();
  URI base=URI.create("http://127.0.0.1:"+server.getAddress().getPort());
  String cmd=UUID.randomUUID().toString();
  String body="{\"commandId\":\""+cmd+"\",\"sourceRef\":\"Synthetic governance record #2\",\"labels\":[{\"code\":\"SYN-A\",\"rank\":1,\"labelEn\":\"Synthetic A\",\"labelFr\":\"Synthetique A\",\"reassessAfterSeconds\":900},{\"code\":\"SYN-B\",\"rank\":2,\"labelEn\":\"Synthetic B\",\"labelFr\":\"Synthetique B\"}]}";
  assertEquals(401,call(base,"POST","/api/v1/triage/acuity-policy",null,body).statusCode());
  assertEquals(403,call(base,"POST","/api/v1/triage/acuity-policy",tok("NOBODY"),body).statusCode(),"wrong role");
  var r=call(base,"POST","/api/v1/triage/acuity-policy",tok("MAKER"),body);assertEquals(201,r.statusCode(),r.body());
  String id=java.util.regex.Pattern.compile("\"policyId\":\"([^\"]+)\"").matcher(r.body()).results().findFirst().orElseThrow().group(1);
  assertEquals(200,call(base,"POST","/api/v1/triage/acuity-policy",tok("MAKER"),body).statusCode(),"replay");
  assertEquals(422,call(base,"POST","/api/v1/triage/acuity-policy",tok("MAKER"),body.replace(cmd,UUID.randomUUID().toString()).replace("\"rank\":2","\"rank\":1")).statusCode(),"duplicate rank refused");
  assertTrue(call(base,"GET","/api/v1/triage/acuity-policy",tok("READER"),null).body().contains("\"standard\":true,\"sourceRef\":"),"a proposal changes nothing: the standard levels are named as such");
  assertEquals(409,call(base,"POST","/api/v1/triage/acuity-policy/"+id+"/activate",tok("MAKER"),"{}").statusCode(),"maker cannot self-approve");
  assertEquals(400,call(base,"POST","/api/v1/triage/acuity-policy/"+id+"/activate",tok("CHECKER"),"{\"tenantId\":\""+UUID.randomUUID()+"\"}").statusCode(),"forged scope field refused");
  var h=HttpRequest.newBuilder(base.resolve("/api/v1/triage/acuity-policy")).header("Authorization","Bearer "+tok("READER")).header("X-Facility-Id",fac2.toString()).GET().build();
  assertEquals(400,client.send(h,HttpResponse.BodyHandlers.ofString()).statusCode(),"forged scope header refused");
  assertEquals(200,call(base,"POST","/api/v1/triage/acuity-policy/"+id+"/activate",tok("CHECKER"),"{\"note\":\"reviewed\"}").statusCode());
  var g=call(base,"GET","/api/v1/triage/acuity-policy",tok("READER"),null);assertEquals(200,g.statusCode());
  assertTrue(g.body().contains("\"code\":\"SYN-A\"")&&g.body().contains("\"labelFr\":\"Synthetique A\"")&&g.body().contains("\"reassessAfterSeconds\":900")&&g.body().contains("\"versions\":[]")&&!g.body().contains("\"standard\""),g.body());
  assertEquals(403,call(base,"GET","/api/v1/triage/acuity-policy",tok("NOBODY"),null).statusCode());
  assertEquals(409,call(base,"POST","/api/v1/triage/acuity-policy/"+id+"/reject",tok("CHECKER"),"{\"note\":\"late\"}").statusCode(),"already decided");
  assertEquals(404,call(base,"POST","/api/v1/triage/acuity-policy/"+UUID.randomUUID()+"/reject",tok("CHECKER"),"{\"note\":\"x\"}").statusCode());
  assertEquals(405,call(base,"GET","/api/v1/triage/acuity-policy/"+id+"/activate",tok("CHECKER"),null).statusCode());
 }
}
