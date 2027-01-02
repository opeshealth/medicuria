package org.medicuria.triage;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.postgresql.ds.PGSimpleDataSource;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.http.BearerAdmission;
import org.medicuria.registration.PatientRegistryHttpHandler;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedClinicalAccessEvidence;
import org.medicuria.security.TrustedSessionAdmission;
import static org.junit.jupiter.api.Assertions.*;

/**
 * M03 synthetic triage flow regression, end to end over loopback HTTP on a REAL PostgreSQL 18.6 as the restricted NOBYPASSRLS non-owner runtime role:
 * emergency intake (provisional patient + case) -> queue -> call -> assessment -> attestation -> priority from a governed policy -> queue annotations
 * (wait duration, priority label) -> overdue reassessment exposure -> reassessment -> assignment -> handover -> close.
 *
 * The acuity policy below ("SYN-A", "SYN-B") is SYNTHETIC TEST CONFIGURATION supplied by this test through the maker-checker store. It carries no clinical
 * meaning, is not a shipped default, and the product still refuses every priority command until a facility governs and activates its own policy.
 */
final class TriageSyntheticFlowPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static PGSimpleDataSource runtimeSource(){var d=new PGSimpleDataSource();d.setUrl(env("MEDICURIA_CC_TEST_JDBC_URL"));d.setUser(env("MEDICURIA_CC_TEST_DB_USER"));d.setPassword(env("MEDICURIA_CC_TEST_DB_PASSWORD"));return d;}
 private static final SecretKey KEY=new SecretKeySpec(new byte[]{1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32},"AES");
 private static final TriageJdbcPersistence.KeyResolver KEYS=new TriageJdbcPersistence.KeyResolver(){
  public SecretKey activeKey(){return KEY;} public SecretKey resolve(String id){if(!"kms-dev-test-01".equals(id))throw new SecurityException("unknown key");return KEY;} public String activeId(){return "kms-dev-test-01";}};
 private static final byte[] FP_KEY=new byte[]{9,8,7,6,5,4,3,2,1,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,34};
 private static final Set<String> NURSE=Set.of("patient:register","patient:identity-review","triage:emergency-intake","triage:intake","triage:queue","triage:assess","triage:sign","triage:prioritize","triage:handover","triage:read");
 private static final Set<String> GOV=Set.of("triage:policy_propose","triage:policy_review","triage:policy_read");
 private static final int INTERVAL_SECONDS=3;

 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID(),station=UUID.randomUUID();
 private final UUID nurse=UUID.randomUUID(),receiver=UUID.randomUUID(),intakeOnly=UUID.randomUUID(),noRead=UUID.randomUUID(),stranger=UUID.randomUUID();
 private final Map<String,TrustedAccessContext> people=new ConcurrentHashMap<>();
 private HttpServer server;private final HttpClient client=HttpClient.newHttpClient();private URI base;

 @AfterEach void stop(){if(server!=null){server.stop(0);server=null;}}
 private static String tok(String n){return "MEDICURIA_FLOW_TEST_TOKEN_"+n+"_0123456789";}
 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private static String field(String json,String key){var m=java.util.regex.Pattern.compile("\""+key+"\":\"?([^\",}]*)").matcher(json);return m.find()?m.group(1):null;}
 private TrustedAccessContext who(UUID f,UUID a,Set<String> caps,Set<UUID> patients){return new TrustedAccessContext(tenant,f,a,caps,patients);}
 private BedOccupancyJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private TriageAcuityPolicyJdbc store(){return new TriageAcuityPolicyJdbc(this::scoped);}

 private void start()throws Exception{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"SF1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"SF2-"+fac2);
  }
  people.put(tok("NURSE"),who(fac,nurse,NURSE,Set.of()));
  people.put(tok("RECEIVER"),who(fac,receiver,Set.of("triage:receive","triage:read"),Set.of()));
  people.put(tok("INTAKEONLY"),who(fac,intakeOnly,Set.of("triage:intake","triage:read","patient:register","patient:identity-review","triage:emergency-intake"),Set.of()));
  people.put(tok("NOREAD"),who(fac,noRead,Set.of("triage:queue","triage:assess"),Set.of()));
  people.put(tok("STRANGER"),who(fac2,stranger,NURSE,Set.of()));
  Instant now=Instant.now();
  var session=new TrustedSessionAdmission(t->{var a=people.get(t);return a==null?Optional.empty():Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",a.actorId(),a.tenantId(),a.facilityId(),now.minusSeconds(60),now.plusSeconds(900),true,false));},
   id->people.values().stream().filter(a->a.actorId().equals(id.actor())).findFirst().map(a->new TrustedSessionAdmission.Privileges(a.capabilities(),a.permittedPatientIds(),true,true)),"synthetic-issuer","medicuria-tests");
  var bearer=new BearerAdmission(session);
  TriageCommandHttpHandler.ClinicalEvidenceSource ev=(a,p,cap,n)->Optional.of(new TrustedClinicalAccessEvidence(a.tenantId(),a.facilityId(),a.actorId(),p,n.minusSeconds(60),n.plusSeconds(600),true,true,true,true,true,true,true,a.capabilities()));
  var clock=Clock.systemUTC();
  var port=new TriageJdbcPersistence(runtimeSource(),KEYS);
  var coordinator=new TriageCommandCoordinator(port,TestPatientGates.ALLOW_ALL);
  var enforcing=new TriageAuthenticatedCommandGateway(coordinator,store());
  var reader=new TriageAuthenticatedReadGateway(port);
  var posture=new PatientRegistryHttpHandler.Posture(){
   public boolean facilityActive(TrustedAccessContext a){return true;}
   public boolean shiftValid(TrustedAccessContext a,Instant n){return true;}
   public boolean grantsCurrent(TrustedAccessContext a,Instant n){return true;}};
  var intake=new EmergencyIntakeHttpHandler(bearer,new EmergencyIntakeService(port,coordinator,FP_KEY),posture,clock);
  var cmds=new TriageCommandHttpHandler(bearer,ev,enforcing,clock);
  var lists=new TriageWorklistHttpHandler(bearer,ev,reader,clock);
  var notes=new TriageQueueAnnotationHttpHandler(bearer,ev,reader,store()::active,clock);
  server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  var staffCell=new org.medicuria.production.StaffCellHttpHandler(bearer,runtimeSource(),org.medicuria.production.ConsentEvidencePort.UNCONFIGURED,clock);
  var policies=new TriageAcuityPolicyHttpHandler(bearer,store(),clock);
  server.createContext("/",x->{String p=x.getRequestURI().getRawPath();
   if(org.medicuria.production.StaffCellHttpHandler.handles(p)){staffCell.handle(x);return;}
   if(p.equals("/api/v1/triage/acuity-policy")){policies.handle(x);return;}
   if(p.equals(EmergencyIntakeHttpHandler.PATH))intake.handle(x);else if(p.endsWith("/commands"))cmds.handle(x);
   else if(p.contains("/views/"))lists.handle(x);else notes.handle(x);});
  server.start();base=URI.create("http://127.0.0.1:"+server.getAddress().getPort());
 }
 private HttpResponse<String> call(String method,String path,String token,String body,String...headers)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve(path));if(token!=null)b.header("Authorization","Bearer "+token);
  for(int i=0;i<headers.length;i+=2)b.header(headers[i],headers[i+1]);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());else b.header("Content-Type","application/json").method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 private static String cmd(int rev,String action,String extra){return "{\"commandId\":\""+UUID.randomUUID()+"\",\"expectedRevision\":"+rev+",\"action\":\""+action+"\""+extra+"}";}
 private int step(String root,String token,int rev,String action,String extra)throws Exception{
  var r=call("POST",root+"/commands",token,cmd(rev,action,extra));assertEquals(200,r.statusCode(),action+" "+r.body());
  int next=Integer.parseInt(field(r.body(),"revision"));assertEquals(rev+1,next,action);return next;
 }
 /** This hospital offers no priority before it confirmed a list (V1670 switched off). */
 private void noStandardLevels()throws Exception{
  var admin=who(fac,UUID.randomUUID(),Set.of("clinical:workflow_rules"),Set.of());
  try(Connection c=scoped(admin).open()){org.medicuria.workflowrules.WorkflowRules.change(c,admin,UUID.randomUUID(),"triage.standard_levels_until_confirmed",null,false,"HOSPITAL_POLICY",Instant.now());c.commit();}
 }
 private void activateSyntheticPolicy()throws Exception{
  var maker=who(fac,UUID.randomUUID(),GOV,Set.of());var checker=who(fac,UUID.randomUUID(),GOV,Set.of());var s=store();
  var p=s.propose(maker,UUID.randomUUID(),new TriageAcuityPolicyJdbc.Proposal("SYNTHETIC TEST CONFIGURATION - not a clinical policy",List.of(
   new TriageAcuityPolicyJdbc.LabelInput("SYN-A",1,"Synthetic A","Synthetique A",INTERVAL_SECONDS),
   new TriageAcuityPolicyJdbc.LabelInput("SYN-B",2,"Synthetic B","Synthetique B",null))),Instant.now());
  s.activate(checker,p.id(),"synthetic test activation by a second person",Instant.now());
 }

 /** Spawn the real Node clinical adapters; the address translation reaches this worker's Java HTTP socket. */
 private String bridge(String phase,String... ids)throws Exception{
  List<String> args=new ArrayList<>(List.of("node","../../tests/m03_triage_bff_pg.mjs",phase,base.toString(),
      tenant.toString(),fac.toString(),nurse.toString(),receiver.toString(),station.toString(),tok("NURSE"),tok("RECEIVER")));
  args.addAll(List.of(ids));
  var child=new ProcessBuilder(args).redirectErrorStream(true).start();
  try{
   assertTrue(child.waitFor(90,TimeUnit.SECONDS),"Node triage bridge timed out in "+phase);
   String output=new String(child.getInputStream().readAllBytes(),java.nio.charset.StandardCharsets.UTF_8);
   assertEquals(0,child.exitValue(),output);return output.strip();
  }finally{if(child.isAlive())child.destroyForcibly();}
 }

 @Test void webBridgeIntakeReplayAndReceivingHandoverShareOneCommittedCase()throws Exception{
  ready();start();activateSyntheticPolicy();
  // The synthetic identity provider grants each distinct actor only its own fixture privileges.
  for(String key:List.of("NURSE","RECEIVER")){
   people.compute(tok(key),(t,a)->{
    var caps=new HashSet<>(a.capabilities());caps.addAll(Set.of("patient:read","patient:view"));
    return who(a.facilityId(),a.actorId(),caps,Set.of());
   });
  }
  String receipt=bridge("intake");
  UUID patient=UUID.fromString(field(receipt,"patientId")),kase=UUID.fromString(field(receipt,"caseId"));
  assertEquals(1,count("SELECT count(*) FROM m03_emergency_intakes WHERE patient_id=? AND case_id=?",patient,kase));
  assertEquals(1,count("SELECT count(*) FROM patient_master_index WHERE tenant_id=? AND patient_id=?",tenant,patient));
  assertEquals(1,count("SELECT count(*) FROM medicuria_triage_secure_cases_quarantine WHERE case_id=?",kase));
  // Assignment to the patient's scope is external to emergency registration.
  for(String key:List.of("NURSE","RECEIVER"))
   people.compute(tok(key),(t,a)->who(a.facilityId(),a.actorId(),a.capabilities(),Set.of(patient)));
  String accepted=bridge("handover",patient.toString(),kase.toString());
  assertEquals(kase.toString(),field(accepted,"caseId"));
  long revisions=Long.parseLong(field(accepted,"revision"));
  assertEquals(revisions,count("SELECT count(*) FROM medicuria_triage_secure_events_quarantine WHERE case_id=?",kase));
  assertTrue(count("SELECT count(*) FROM medicuria_triage_secure_outbox_quarantine WHERE case_id=?",kase)>=revisions);
 }

 @Test void syntheticTriageFlowRunsEndToEndOnTheRestrictedRoleWithNegativeAndConcurrencyCases()throws Exception{
  ready();start();
  // the runtime role is the proof boundary: non-owner, no BYPASSRLS, not superuser, and the triage tables force RLS
  try(Connection c=runtime();Statement s=c.createStatement();ResultSet r=s.executeQuery("SELECT rolsuper,rolbypassrls,(SELECT count(*) FROM pg_class WHERE relname='medicuria_triage_secure_cases_quarantine' AND pg_get_userbyid(relowner)=current_user) AS owns,(SELECT relforcerowsecurity FROM pg_class WHERE relname='medicuria_triage_secure_cases_quarantine') AS forced FROM pg_roles WHERE rolname=current_user")){
   assertTrue(r.next());assertFalse(r.getBoolean("rolsuper"));assertFalse(r.getBoolean("rolbypassrls"));assertEquals(0,r.getInt("owns"));assertTrue(r.getBoolean("forced"));
  }
  assertTrue(count("SELECT current_setting('server_version_num')::int")>=180006L,"PostgreSQL 18.6 or newer");
  Instant before=Instant.now().minusSeconds(5).truncatedTo(java.time.temporal.ChronoUnit.SECONDS);
  // ---- M03-S02: emergency intake (provisional identity + case, one transaction)
  String intakeBody="{\"commandId\":\""+UUID.randomUUID()+"\",\"arrivalMode\":\"WALK_IN\",\"birthInformation\":\"UNKNOWN\",\"language\":\"en\"}";
  assertEquals(403,call("POST",EmergencyIntakeHttpHandler.PATH,tok("NOREAD"),intakeBody).statusCode(),"wrong role cannot open an emergency intake");
  var created=call("POST",EmergencyIntakeHttpHandler.PATH,tok("NURSE"),intakeBody);assertEquals(201,created.statusCode(),created.body());
  UUID patient=UUID.fromString(field(created.body(),"patientId")),kase=UUID.fromString(field(created.body(),"caseId"));
  for(var k:List.of("NURSE","RECEIVER","INTAKEONLY","NOREAD"))people.compute(tok(k),(t,a)->who(a.facilityId(),a.actorId(),a.capabilities(),Set.of(patient)));
  people.compute(tok("STRANGER"),(t,a)->who(a.facilityId(),a.actorId(),a.capabilities(),Set.of(patient)));// patient granted, but another facility
  String root="/api/v1/triage/patients/"+patient+"/cases/"+kase;String nurseTok=tok("NURSE");
  int rev=1;
  // ---- before any policy exists, with the standard levels off: priority is refused (fail closed), nothing is written
  noStandardLevels();
  rev=step(root,nurseTok,rev,"QUEUE_ENQUEUE",",\"reference\":\""+station+"\"");
  rev=step(root,nurseTok,rev,"QUEUE_CALL","");
  rev=step(root,nurseTok,rev,"ASSESSMENT_BEGIN","");
  String obs="{\"id\":\""+UUID.randomUUID()+"\",\"code\":\"syn-obs\",\"value\":\"1\",\"unit\":\"syn-unit\",\"takenAt\":\""+Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MICROS)+"\"}";
  rev=step(root,nurseTok,rev,"OBSERVATION_RECORD",",\"observation\":"+obs);
  rev=step(root,nurseTok,rev,"ASSESSMENT_NARRATIVE",",\"text\":\"Synthetic presenting concern recorded by the nurse\"");
  rev=step(root,nurseTok,rev,"ASSESSMENT_ATTEST","");
  long eventsBeforePriority=count("SELECT count(*) FROM medicuria_triage_secure_events_quarantine WHERE case_id=?",kase);
  assertEquals(422,call("POST",root+"/commands",nurseTok,cmd(rev,"CLINICIAN_PRIORITY_SET",",\"text\":\"SYN-A\"")).statusCode(),"no ACTIVE acuity policy -> refused");
  var noPolicy=call("POST","/api/v1/triage/patients/"+patient+"/queue-annotations",nurseTok,"{\"caseIds\":[\""+kase+"\"]}");
  assertEquals(200,noPolicy.statusCode(),noPolicy.body());
  assertTrue(noPolicy.body().startsWith("{\"policy\":null,")&&noPolicy.body().contains("\"priority\":null")&&noPolicy.body().contains("\"overdue\":false")&&noPolicy.body().contains("\"reassessmentDueAt\":null"),"no policy: nothing assumed: "+noPolicy.body());
  assertTrue(Long.parseLong(field(noPolicy.body(),"waitSeconds"))>=0,"wait duration is derived from arrival");
  // ---- synthetic policy supplied as TEST CONFIGURATION through maker-checker
  activateSyntheticPolicy();
  assertEquals(422,call("POST",root+"/commands",nurseTok,cmd(rev,"CLINICIAN_PRIORITY_SET",",\"text\":\"NOT-A-LABEL\"")).statusCode(),"label outside the policy");
  assertEquals(404,call("POST",root+"/commands",tok("INTAKEONLY"),cmd(rev,"CLINICIAN_PRIORITY_SET",",\"text\":\"SYN-A\"")).statusCode(),"wrong role cannot set priority");
  assertEquals(eventsBeforePriority,count("SELECT count(*) FROM medicuria_triage_secure_events_quarantine WHERE case_id=?",kase),"refusals wrote nothing");
  String priorityCmd=cmd(rev,"CLINICIAN_PRIORITY_SET",",\"text\":\"SYN-A\"");
  var set=call("POST",root+"/commands",nurseTok,priorityCmd);assertEquals(200,set.statusCode(),set.body());
  var replay=call("POST",root+"/commands",nurseTok,priorityCmd);assertEquals(200,replay.statusCode());assertTrue(replay.body().contains("\"replay\":true"),"idempotent replay");
  rev++;
  // ---- M03-S01 additive: priority label + wait duration beside the pinned eight views
  String ann="/api/v1/triage/patients/"+patient+"/queue-annotations",over="/api/v1/triage/patients/"+patient+"/overdue-reassessments";String ids="{\"caseIds\":[\""+kase+"\"]}";
  var a1=call("POST",ann,nurseTok,ids);assertEquals(200,a1.statusCode(),a1.body());
  assertTrue(a1.body().contains("\"code\":\"SYN-A\"")&&a1.body().contains("\"labelEn\":\"Synthetic A\"")&&a1.body().contains("\"labelFr\":\"Synthetique A\"")&&a1.body().contains("\"overdue\":false"),a1.body());
  assertTrue(a1.body().contains("\"reassessmentDueAt\":\"20"),"due time follows the governed interval");
  assertTrue(call("POST",over,nurseTok,ids).body().endsWith("\"cases\":[]}"),"not overdue yet");
  var view=call("POST","/api/v1/triage/patients/"+patient+"/views/ARRIVALS_SINCE",nurseTok,"{\"caseIds\":[\""+kase+"\"],\"after\":\""+before+"\"}");
  assertEquals(200,view.statusCode(),view.body());
  assertEquals(Set.of("caseId","stage","revision","station","assignee","arrivedAt","paused","safetyHold","manualEscalation"),new TreeSet<>(java.util.regex.Pattern.compile("\"(\\w+)\":").matcher(view.body().substring(view.body().indexOf('[')+1,view.body().lastIndexOf(']'))).results().map(m->m.group(1)).toList()),"the pinned worklist member set is unchanged");
  Thread.sleep((INTERVAL_SECONDS+1)*1000L);
  var a2=call("POST",over,nurseTok,ids);assertEquals(200,a2.statusCode(),a2.body());
  assertTrue(a2.body().contains(kase.toString())&&a2.body().contains("\"overdue\":true"),"overdue exposed over HTTP: "+a2.body());
  // ---- M03-S04: reassessment resets the clock
  rev=step(root,nurseTok,rev,"REASSESSMENT_REQUESTED",",\"rationale\":\"Synthetic reassessment reason\"");
  rev=step(root,nurseTok,rev,"REASSESSMENT_STARTED","");
  rev=step(root,nurseTok,rev,"REASSESSMENT_DOCUMENTED",",\"text\":\"Synthetic reassessment note\"");
  rev=step(root,nurseTok,rev,"REASSESSMENT_COMPLETED","");
  assertTrue(call("POST",over,nurseTok,ids).body().endsWith("\"cases\":[]}"),"completed reassessment restarts the interval");
  // ---- M03-S05: assignment and handover with a different receiving person
  rev=step(root,nurseTok,rev,"CLINICIAN_ASSIGNMENT",",\"reference\":\""+receiver+"\"");
  rev=step(root,nurseTok,rev,"HANDOVER_DESTINATION",",\"text\":\"Synthetic destination\"");
  rev=step(root,nurseTok,rev,"HANDOVER_REQUEST","");
  var pend=call("POST","/api/v1/triage/patients/"+patient+"/views/PENDING_HANDOVERS",nurseTok,ids);assertTrue(pend.body().contains(kase.toString()));
  assertEquals(404,call("POST",root+"/commands",nurseTok,cmd(rev,"HANDOVER_ACCEPT","")).statusCode(),"the requester cannot accept their own handover");
  rev=step(root,nurseTok,rev,"HANDOVER_NOTE",",\"text\":\"Synthetic handover note\"");
  String recTok=tok("RECEIVER");
  rev=step(root,recTok,rev,"HANDOVER_ACCEPT","");
  rev=step(root,recTok,rev,"RECEIVER_ACKNOWLEDGEMENT","");
  rev=step(root,nurseTok,rev,"HANDOVER_FINALIZED","");
  rev=step(root,nurseTok,rev,"TRIAGE_CLOSED",",\"rationale\":\"Synthetic closure\"");
  var closed=call("POST",ann,nurseTok,ids);assertTrue(closed.body().contains("\"stage\":\"CLOSED\"")&&closed.body().contains("\"waitSeconds\":null")&&closed.body().contains("\"overdue\":false"),closed.body());
  assertEquals(rev,(int)count("SELECT max(revision) FROM medicuria_triage_secure_events_quarantine WHERE case_id=?",kase));
  assertEquals((long)rev,count("SELECT count(*) FROM medicuria_triage_secure_events_quarantine WHERE case_id=?",kase),"one audited event per revision, arrival included");
  assertEquals(1L,count("SELECT count(*) FROM m03_emergency_intakes WHERE case_id=? AND patient_id=?",kase,patient));
  assertTrue(count("SELECT count(*) FROM medicuria_triage_secure_outbox_quarantine WHERE case_id=?",kase)>=(long)rev,"transactional outbox rows");
  // ---- negative security
  String fresh=cmd(rev,"QUEUE_CALL","");
  assertEquals(404,call("POST",root+"/commands",tok("STRANGER"),fresh).statusCode(),"other facility: IDOR on the case id");
  var foreign=call("POST",ann,tok("STRANGER"),ids);
  assertTrue(foreign.statusCode()==404||foreign.statusCode()==200&&foreign.body().endsWith("\"cases\":[]}"),"other facility never sees the case: "+foreign.body());
  assertEquals(404,call("POST",ann,tok("NOREAD"),ids).statusCode(),"no triage:read");
  assertEquals(404,call("POST","/api/v1/triage/patients/"+UUID.randomUUID()+"/queue-annotations",nurseTok,ids).statusCode(),"patient outside the session scope");
  assertEquals(401,call("POST",ann,null,ids).statusCode());
  for(String h:List.of("X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Capabilities","X-Clinical-Evidence","Origin","Cookie"))
   assertEquals(400,call("POST",ann,nurseTok,ids,h,UUID.randomUUID().toString()).statusCode(),"forged "+h);
  for(String bad:List.of("{\"caseIds\":[\""+kase+"\"],\"tenantId\":\""+tenant+"\"}","{\"caseIds\":[]}","{\"caseIds\":[\"not-a-uuid\"]}","{\"caseIds\":[\""+kase+"\",\""+kase+"\"]}","{}","{\"caseIds\":\""+kase+"\"}"))
   assertEquals(422,call("POST",ann,nurseTok,bad).statusCode(),bad);
  assertEquals(405,call("GET",ann,nurseTok,null).statusCode());
  assertEquals(404,call("POST",ann+"/x",nurseTok,ids).statusCode());
  // ---- concurrency: two commands at one revision on a second case admit exactly one
  var c2=call("POST",EmergencyIntakeHttpHandler.PATH,nurseTok,"{\"commandId\":\""+UUID.randomUUID()+"\",\"arrivalMode\":\"REFERRAL\",\"birthInformation\":\"UNKNOWN\",\"language\":\"fr\"}");
  UUID p2=UUID.fromString(field(c2.body(),"patientId")),k2=UUID.fromString(field(c2.body(),"caseId"));
  people.compute(nurseTok,(t,a)->who(a.facilityId(),a.actorId(),a.capabilities(),Set.of(patient,p2)));
  String root2="/api/v1/triage/patients/"+p2+"/cases/"+k2;
  var pool=Executors.newFixedThreadPool(6);var go=new CountDownLatch(1);List<Future<Integer>> fs=new ArrayList<>();
  for(int i=0;i<6;i++){String body=cmd(1,"QUEUE_ENQUEUE",",\"reference\":\""+station+"\"");fs.add(pool.submit(()->{go.await();return call("POST",root2+"/commands",nurseTok,body).statusCode();}));}
  go.countDown();int ok=0,stale=0;for(var f:fs){int s=f.get(60,TimeUnit.SECONDS);if(s==200)ok++;else if(s==412||s==409)stale++;else fail("unexpected "+s);}pool.shutdown();
  assertEquals(1,ok,"exactly one writer wins the revision");assertEquals(5,stale);
  assertEquals(2L,count("SELECT count(*) FROM medicuria_triage_secure_events_quarantine WHERE case_id=?",k2),"arrival + one enqueue");
  // ---- RLS: the restricted role sees nothing outside its bound scope, with the case present
  try(Connection c=runtime()){
   c.setAutoCommit(false);
   try(Statement s=c.createStatement();ResultSet r=s.executeQuery("SELECT count(*) FROM medicuria_triage_secure_cases_quarantine")){r.next();assertEquals(0L,r.getLong(1),"no scope -> zero rows");}
   c.rollback();
  }
 }
}
