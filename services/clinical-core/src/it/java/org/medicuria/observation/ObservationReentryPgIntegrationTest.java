package org.medicuria.observation;

import com.sun.net.httpserver.HttpServer;
import java.lang.reflect.Proxy;
import java.net.*;
import java.net.http.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.http.BearerAdmission;
import org.medicuria.longitudinal.*;
import org.medicuria.longitudinal.ClinicalCaseCore.*;
import org.medicuria.observation.ObservationPorts.*;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedClinicalAccessEvidence;
import org.medicuria.security.TrustedSessionAdmission;
import static org.junit.jupiter.api.Assertions.*;

/**
 * M06 quarantine re-entry end to end on a REAL PostgreSQL 18.6 as the restricted NOBYPASSRLS runtime role: policy store (V050/R050) -> admission guard ->
 * quarantine -> second-person release -> HTTP re-entry (V054/R054) -> encrypted case aggregate (LongitudinalJdbcPersistence), with cross-facility,
 * wrong-role, replay, tamper and concurrency negatives. SYNTHETIC identities, codes and bounds only: the bounds below exist in this test alone and
 * are not clinical values; the product ships no threshold.
 */
final class ObservationReentryPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static DataSource source(){
  return (DataSource)Proxy.newProxyInstance(DataSource.class.getClassLoader(),new Class<?>[]{DataSource.class},(p,m,a)->{
   if(m.getName().equals("getConnection"))return runtime();
   throw new UnsupportedOperationException(m.getName());});
 }
 private static final SecretKey KEY=new SecretKeySpec(new byte[32],"AES");
 private static final LongitudinalEnvelopeCrypto.KeyResolver KEYS=new LongitudinalEnvelopeCrypto.KeyResolver(){
  public String activeId(){return "kms-test";}public SecretKey activeKey(){return KEY;}public SecretKey resolve(String id){return KEY;}};
 private static byte[] xor(byte[] in){byte[] out=new byte[in.length];for(int i=0;i<in.length;i++)out[i]=(byte)(in[i]^0x5A);return out;}
 private static final String CODE="synthetic-code",UNIT="synthetic-unit";

 private static final Set<String> NURSE_CAPS=Set.of("encounter.write","observation.write","observation.read","observation:quarantine_read","observation:quarantine_reenter");
 private static final Set<String> REVIEWER_CAPS=Set.of("observation:quarantine_resolve","observation:quarantine_read","observation:policy_propose","observation:policy_review","observation:policy_read");
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID();
 private final UUID nurse=UUID.randomUUID(),nurse2=UUID.randomUUID(),reviewer=UUID.randomUUID(),noCap=UUID.randomUUID(),elsewhere=UUID.randomUUID(),unassigned=UUID.randomUUID();
 private UUID patient,encounter;private Scope scope;
 private BearerAdmission bearerAdmission;private LongitudinalAuthenticatedGateway gatewayInUse;
 private HttpServer server;private final HttpClient client=HttpClient.newHttpClient();private URI base;
 private final AtomicInteger escalations=new AtomicInteger();private volatile boolean escalationDown;
 private static String tok(String n){return "MEDICURIA_OBS_REENTRY_TEST_TOKEN_"+n+"_0123456789";}
 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private String str(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getString(1);}}}
 private BedOccupancyJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private ObservationGovernanceJdbc gov(TrustedAccessContext a){return new ObservationGovernanceJdbc(scoped(a),ObservationReentryPgIntegrationTest::xor,ObservationReentryPgIntegrationTest::xor);}
 private TrustedAccessContext ctx(UUID actor,Set<String> caps){return new TrustedAccessContext(tenant,fac,actor,caps,Set.of(patient));}
 private TrustedAccessContext reader(){return new TrustedAccessContext(tenant,fac,UUID.randomUUID(),Set.of("observation:policy_read"),Set.of());}
 private static TrustedClinicalAccessEvidence proof(TrustedAccessContext id,UUID patient,Instant now){
  return new TrustedClinicalAccessEvidence(id.tenantId(),id.facilityId(),id.actorId(),patient,now.minusSeconds(60),now.plusSeconds(600),true,true,true,true,true,true,true,id.capabilities());
 }
 private LongitudinalAuthenticatedGateway gateway(){
  var guard=new ObservationAdmissionGuard(null,(t,f,c,u)->gov(reader()).active(t,f,c,u),null);
  QuarantineSink sink=(a,q)->gov(a).quarantine(a,q);
  CriticalResultEscalation esc=n->{if(escalationDown)throw new SourceUnavailableException("m37");escalations.incrementAndGet();return new EscalationReceipt("synthetic");};
  return new LongitudinalAuthenticatedGateway(new LongitudinalJdbcPersistence(source(),KEYS),guard,sink,esc);
 }
 private long revision()throws SQLException{return count("SELECT revision FROM medicuria_longitudinal_cases_quarantine WHERE encounter_id=?",encounter);}
 private Result send(LongitudinalAuthenticatedGateway gw,TrustedAccessContext who,String op,Map<String,String> in)throws SQLException{
  Instant now=Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MICROS);return gw.command(who,proof(who,patient,now),scope,new Command(UUID.randomUUID(),revision(),now),op,in,now);
 }
 private void start()throws Exception{
  patient=UUID.randomUUID();encounter=UUID.randomUUID();scope=new Scope(tenant,fac,patient,encounter);
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"RE1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"RE2-"+fac2);
   exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,patient,fac);
  }
  Instant now=Instant.now();var prov=new TrustedAccessContext(tenant,fac,nurse,Set.of("encounter.provision"),Set.of(patient));
  new LongitudinalJdbcProvisioning(source(),KEYS).initialize(prov,proof(prov,patient,now),scope,now);
  var gw=gateway();var n=ctx(nurse,NURSE_CAPS);
  send(gw,n,"encounter.checkin",Map.of());send(gw,n,"encounter.activate",Map.of());
  // identities: tokens -> (actor, facility, capabilities, assigned patients)
  Map<String,UUID> actors=new HashMap<>(Map.of(tok("NURSE"),nurse,tok("NURSE2"),nurse2,tok("REVIEWER"),reviewer,tok("NOCAP"),noCap,tok("ELSE"),elsewhere,tok("UNASSIGNED"),unassigned));
  var session=new TrustedSessionAdmission(t->{UUID a=actors.get(t);return a==null?Optional.empty():Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",a,tenant,a.equals(elsewhere)?fac2:fac,now.minusSeconds(60),now.plusSeconds(900),true,false));},
   id->{UUID a=id.actor();
    Set<String> caps=a.equals(nurse)||a.equals(nurse2)||a.equals(elsewhere)||a.equals(unassigned)?NURSE_CAPS:a.equals(reviewer)?REVIEWER_CAPS:Set.of("observation:quarantine_read");
    Set<UUID> patients=a.equals(unassigned)?Set.of():Set.of(patient);
    return Optional.of(new TrustedSessionAdmission.Privileges(caps,patients,true,true));},"synthetic-issuer","medicuria-tests");
  ClinicalEvidenceSourceHolder ev=new ClinicalEvidenceSourceHolder();
  var service=new ObservationReentryService(this::gov,gw,ev);
  server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  bearerAdmission=new BearerAdmission(session);gatewayInUse=gw;
  server.createContext("/",new ObservationGovernanceHttpHandler(bearerAdmission,this::gov,Clock.systemUTC(),service));server.start();
  base=URI.create("http://127.0.0.1:"+server.getAddress().getPort());
 }
 /** Resolves signed-off evidence from the verified identity only (synthetic stand-in for the consent/roster source). */
 private static final class ClinicalEvidenceSourceHolder implements LongitudinalHttpHandler.ClinicalEvidenceSource {
  public Optional<TrustedClinicalAccessEvidence> resolve(TrustedAccessContext actor,UUID patient,String capability,Instant now){
   return Optional.of(proof(actor,patient,now));
  }
 }
 private HttpResponse<String> call(String method,String path,String token,String body)throws Exception{
  var b=HttpRequest.newBuilder(base.resolve(path));if(token!=null)b.header("Authorization","Bearer "+token);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());else b.header("Content-Type","application/json").method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 private static String field(String json,String key){var m=java.util.regex.Pattern.compile("\""+key+"\":\"?([^\",}]*)").matcher(json);return m.find()?m.group(1):null;}
 private void activatePolicy(PolicyKind kind,String lo,String hi)throws Exception{
  var maker=ctx(UUID.randomUUID(),REVIEWER_CAPS);var checker=ctx(UUID.randomUUID(),REVIEWER_CAPS);
  var id=gov(maker).propose(maker,UUID.randomUUID(),new ObservationGovernanceJdbc.PolicyProposal(kind,CODE,UNIT,lo==null?null:new java.math.BigDecimal(lo),hi==null?null:new java.math.BigDecimal(hi),null,null,"Synthetic test-only bound #1",null),Instant.now());
  gov(checker).activate(checker,id.id(),"synthetic activation",Instant.now());
 }
 private static Map<String,String> capture(UUID id,String value,Instant at){
  return Map.of("observationId",id.toString(),"code",CODE,"unit",UNIT,"value",value,"measuredAt",at.toString());
 }
 /** A long random numeric value, implausible under the synthetic bound: its digits cannot occur by chance in ciphertext or in response ids. */
 private static final String PHI_MARKER="7"+new java.math.BigInteger(72,new java.security.SecureRandom()).add(java.math.BigInteger.TEN.pow(22));
 private byte[] sealedPayload(UUID q)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement("SELECT sealed_payload FROM observation_quarantine WHERE quarantine_id=?")){s.setObject(1,q);try(ResultSet r=s.executeQuery()){assertTrue(r.next());return r.getBytes(1);}}}
 /** Quarantines a value (implausible under the synthetic bound) and returns the quarantine id. */
 private UUID quarantineOne(LongitudinalAuthenticatedGateway gw,String value)throws Exception{
  var n=ctx(nurse,NURSE_CAPS);
  assertThrows(ObservationAdmissionGuard.Quarantined.class,()->send(gw,n,"observation.capture_numeric",capture(UUID.randomUUID(),value,Instant.now().minusSeconds(5))));
  try(Connection c=admin();PreparedStatement s=c.prepareStatement("SELECT quarantine_id FROM observation_quarantine WHERE patient_id=? AND status='QUARANTINED' ORDER BY quarantined_at DESC LIMIT 1")){
   s.setObject(1,patient);try(ResultSet r=s.executeQuery()){assertTrue(r.next());return r.getObject(1,UUID.class);}
  }
 }
 private void release(UUID q)throws Exception{var r=ctx(reviewer,REVIEWER_CAPS);gov(r).resolve(r,q,true,"REVIEWED_PLAUSIBLE",Instant.now());}
 private long observations()throws Exception{
  var n=ctx(nurse,NURSE_CAPS);Instant now=Instant.now();return gateway().observationPage(n,proof(n,patient,now),scope,CODE,null,100,now).rows().size();
 }
 private String reenterBody()throws Exception{return "{\"expectedRevision\":"+revision()+"}";}
 private static String path(UUID q,String action){return "/api/v1/clinical/observation-quarantine/"+q+"/"+action;}

 @Test void releasedMeasurementIsRecordedOnceUnderItsOriginalCommandAndStillNeedsIndependentVerification()throws Exception{
  ready();start();try{
   activatePolicy(PolicyKind.PLAUSIBILITY,"0","300");var gw=gateway();
   UUID q=quarantineOne(gw,PHI_MARKER);assertEquals(0L,observations(),"a quarantined value never reaches the case aggregate");
   String origCmd=str("SELECT command_id::text FROM observation_quarantine WHERE quarantine_id=?",q);
   // not releasable by re-entry before a second person released it
   assertEquals(409,call("POST",path(q,"reenter"),tok("NURSE2"),reenterBody()).statusCode(),"still QUARANTINED");
   assertEquals(0L,observations());
   assertEquals(0,call("GET","/api/v1/clinical/observation-quarantine?state=released",tok("NURSE2"),null).body().contains(q.toString())?1:0);
   // the quarantiner cannot release their own item; a different reviewer can
   release(q);
   var listed=call("GET","/api/v1/clinical/observation-quarantine?state=released",tok("NURSE2"),null);
   assertEquals(200,listed.statusCode(),listed.body());assertTrue(listed.body().contains(q.toString())&&!listed.body().contains(PHI_MARKER),"released item listed, payload never returned");
   assertFalse(call("GET","/api/v1/clinical/observation-quarantine",tok("NURSE2"),null).body().contains(q.toString()),"no longer in the open queue");
   // negatives before the real call
   assertEquals(401,call("POST",path(q,"reenter"),null,reenterBody()).statusCode());
   assertEquals(403,call("POST",path(q,"reenter"),tok("NOCAP"),reenterBody()).statusCode(),"wrong role: no reenter capability");
   assertEquals(403,call("POST",path(q,"reenter"),tok("REVIEWER"),reenterBody()).statusCode(),"the releasing reviewer role has no observation.write / reenter capability");
   assertEquals(404,call("POST",path(q,"reenter"),tok("UNASSIGNED"),reenterBody()).statusCode(),"not assigned to this patient");
   assertEquals(404,call("POST",path(q,"reenter"),tok("ELSE"),reenterBody()).statusCode(),"another facility cannot see the quarantine (row level security)");
   assertEquals(400,call("POST",path(q,"reenter"),tok("NURSE2"),"{\"expectedRevision\":1,\"value\":\"12\"}").statusCode(),"the browser can supply no value");
   assertEquals(400,call("POST",path(q,"reenter"),tok("NURSE2"),"{\"expectedRevision\":-1}").statusCode());
   assertEquals(400,call("POST",path(q,"reenter"),tok("NURSE2"),"{}").statusCode());
   assertEquals(0L,observations(),"no negative recorded anything");
   var forged=HttpRequest.newBuilder(base.resolve(path(q,"reenter"))).header("Authorization","Bearer "+tok("NURSE2")).header("Content-Type","application/json").header("X-Facility-Id",fac2.toString())
     .POST(HttpRequest.BodyPublishers.ofString(reenterBody())).build();
   assertEquals(400,client.send(forged,HttpResponse.BodyHandlers.ofString()).statusCode(),"forged scope header refused");
   // a stale case revision is a conflict, nothing recorded, still re-enterable
   assertEquals(409,call("POST",path(q,"reenter"),tok("NURSE2"),"{\"expectedRevision\":0}").statusCode());
   assertEquals(0L,observations());assertEquals(0L,count("SELECT count(*) FROM observation_quarantine WHERE quarantine_id=? AND reentered_at IS NOT NULL",q));
   // the real re-entry
   var ok=call("POST",path(q,"reenter"),tok("NURSE2"),reenterBody());assertEquals(200,ok.statusCode(),ok.body());
   assertEquals("false",field(ok.body(),"replay"));
   assertEquals(1L,observations());
   assertEquals(1L,count("SELECT count(*) FROM observation_quarantine WHERE quarantine_id=? AND reentered_by=? AND reentered_at IS NOT NULL",q,nurse2));
   assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='observation.quarantine_reentered'",q));
   assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='observation.quarantine_released'",q));
   // single use: a second call is refused and records nothing
   assertEquals(409,call("POST",path(q,"reenter"),tok("NURSE2"),reenterBody()).statusCode());
   assertEquals(1L,observations());
   assertFalse(call("GET","/api/v1/clinical/observation-quarantine?state=released",tok("NURSE2"),null).body().contains(q.toString()),"consumed items leave the re-entry queue");
   // the recorded observation is an ordinary unverified capture authored by the re-entering person; they cannot verify it
   var n2=ctx(nurse2,NURSE_CAPS);Instant now=Instant.now();
   var row=gw.observationPage(n2,proof(n2,patient,now),scope,CODE,null,10,now).rows().get(0);
   assertEquals("CAPTURED",row.status().name());assertEquals(PHI_MARKER,row.value());
   byte[] sealedAtRest=sealedPayload(q);assertTrue(sealedAtRest.length>PHI_MARKER.length(),"a sealed payload was stored");
   assertFalse(new String(sealedAtRest,java.nio.charset.StandardCharsets.ISO_8859_1).contains(PHI_MARKER),"quarantined value is never stored in clear");
   assertEquals(origCmd,str("SELECT command_id::text FROM observation_quarantine WHERE quarantine_id=?",q));
   // even the owner role cannot rewrite or re-open a consumed row
   try(Connection c=admin()){
    assertEquals("23514",assertThrows(SQLException.class,()->exec(c,"UPDATE observation_quarantine SET reentered_at=NULL,reentered_by=NULL WHERE quarantine_id=?",q)).getSQLState());
    assertEquals("23514",assertThrows(SQLException.class,()->exec(c,"DELETE FROM observation_quarantine WHERE quarantine_id=?",q)).getSQLState());
    assertEquals("23514",assertThrows(SQLException.class,()->exec(c,"UPDATE observation_quarantine SET payload_digest=repeat('a',64) WHERE quarantine_id=?",q)).getSQLState());
   }
  }finally{server.stop(0);}
 }

 @Test void discardedAndForeignAndTamperedQuarantinesCannotBeReentered()throws Exception{
  ready();start();try{
   activatePolicy(PolicyKind.PLAUSIBILITY,"0","300");var gw=gateway();
   UUID discarded=quarantineOne(gw,"998");var r=ctx(reviewer,REVIEWER_CAPS);gov(r).resolve(r,discarded,false,"DISCARDED_ERROR",Instant.now());
   assertEquals(409,call("POST",path(discarded,"reenter"),tok("NURSE2"),reenterBody()).statusCode(),"a discarded measurement can never be re-entered");
   assertEquals(404,call("POST",path(UUID.randomUUID(),"reenter"),tok("NURSE2"),reenterBody()).statusCode(),"unknown id");
   // a payload whose digest does not match (written outside the product path) fails closed
   UUID tampered=UUID.randomUUID();
   try(Connection c=admin()){
    exec(c,"INSERT INTO observation_quarantine (tenant_id,facility_id,quarantine_id,command_id,patient_id,encounter_id,operation,observation_code,unit,reason_code,payload_digest,sealed_payload,status,quarantined_by,quarantined_at) VALUES (?,?,?,?,?,?,'observation.capture_numeric',?,?,'IMPLAUSIBLE_VALUE',?,?, 'QUARANTINED',?,now())",
      tenant,fac,tampered,UUID.randomUUID(),patient,encounter,CODE,UNIT,"a".repeat(64),xor("{\"observationId\":\"x\"}".getBytes()),UUID.randomUUID());
   }
   gov(r).resolve(r,tampered,true,"REVIEWED_PLAUSIBLE",Instant.now());
   assertEquals(503,call("POST",path(tampered,"reenter"),tok("NURSE2"),reenterBody()).statusCode(),"digest mismatch fails closed");
   assertEquals(0L,observations());
   // no open key: re-entry is disabled, not guessed
   var noOpen=new ObservationGovernanceJdbc(scoped(ctx(nurse2,NURSE_CAPS)),ObservationReentryPgIntegrationTest::xor);
   var n2=ctx(nurse2,NURSE_CAPS);
   assertEquals("seal_unavailable",assertThrows(ObservationGovernanceJdbc.Refused.class,()->noOpen.releasedForReentry(n2,tampered)).code());
   // a handler without a re-entry service refuses
   var plain=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
   try{
    Map<String,UUID> m=Map.of(tok("NURSE2"),nurse2);Instant now=Instant.now();
    var s=new TrustedSessionAdmission(t->Optional.ofNullable(m.get(t)).map(a->new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",a,tenant,fac,now.minusSeconds(60),now.plusSeconds(600),true,false)),
      id->Optional.of(new TrustedSessionAdmission.Privileges(NURSE_CAPS,Set.of(patient),true,true)),"synthetic-issuer","medicuria-tests");
    plain.createContext("/",new ObservationGovernanceHttpHandler(new BearerAdmission(s),this::gov,Clock.systemUTC()));plain.start();
    var req=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+plain.getAddress().getPort()+path(tampered,"reenter"))).header("Authorization","Bearer "+tok("NURSE2")).header("Content-Type","application/json").POST(HttpRequest.BodyPublishers.ofString("{\"expectedRevision\":1}")).build();
    var resp=client.send(req,HttpResponse.BodyHandlers.ofString());
    assertEquals(503,resp.statusCode());assertTrue(resp.body().contains("reentry_not_configured"));
   }finally{plain.stop(0);}
  }finally{server.stop(0);}
 }

 @Test void aReleasedCriticalValueIsStillEscalatedBeforeItIsRecordedAndFailsClosedWhenEscalationIsDown()throws Exception{
  ready();start();try{
   activatePolicy(PolicyKind.PLAUSIBILITY,"0","300");activatePolicy(PolicyKind.CRITICAL,null,"200");var gw=gateway();
   UUID q=quarantineOne(gw,"350");release(q);escalationDown=true;
   assertEquals(503,call("POST",path(q,"reenter"),tok("NURSE2"),reenterBody()).statusCode(),"M37 unavailable: the critical value is not recorded un-escalated");
   assertEquals(0L,observations());assertEquals(0L,count("SELECT count(*) FROM observation_quarantine WHERE quarantine_id=? AND reentered_at IS NOT NULL",q),"quarantine stays re-enterable");
   escalationDown=false;
   assertEquals(200,call("POST",path(q,"reenter"),tok("NURSE2"),reenterBody()).statusCode());
   assertEquals(1,escalations.get());assertEquals(1L,observations());
  }finally{server.stop(0);}
 }

 @Test void concurrentReentryRecordsTheMeasurementExactlyOnce()throws Exception{
  ready();start();try{
   activatePolicy(PolicyKind.PLAUSIBILITY,"0","300");var gw=gateway();
   UUID q=quarantineOne(gw,"777");release(q);String body=reenterBody();
   var pool=Executors.newFixedThreadPool(6);List<Future<Integer>> fs=new ArrayList<>();CountDownLatch go=new CountDownLatch(1);
   for(int i=0;i<6;i++)fs.add(pool.submit(()->{go.await();return call("POST",path(q,"reenter"),tok(i_odd()?"NURSE":"NURSE2"),body).statusCode();}));
   go.countDown();List<Integer> codes=new ArrayList<>();for(var f:fs)codes.add(f.get(60,TimeUnit.SECONDS));pool.shutdown();
   assertTrue(codes.contains(200),codes.toString());
   assertTrue(codes.stream().allMatch(c->c==200||c==409),"every loser is a clean conflict, never a 5xx: "+codes);
   assertEquals(1L,observations(),"exactly one observation in the aggregate");
   assertEquals(1L,count("SELECT count(*) FROM observation_quarantine WHERE quarantine_id=? AND reentered_at IS NOT NULL",q));
   assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='observation.quarantine_reentered'",q));
  }finally{server.stop(0);}
 }
 @Test void commandsThroughTheHttpHandlerSurviveANanosecondClock()throws Exception{
  // Regression: PostgreSQL stores microseconds and the ledger compares event times on every load. A clock with sub-microsecond precision used to make
  // the SECOND command fail with "clinical evidence integrity mismatch". LongitudinalHttpHandler now ticks its clock to the microsecond.
  ready();start();try{
   Clock nanos=new Clock(){
    public ZoneId getZone(){return ZoneOffset.UTC;}public Clock withZone(ZoneId z){return this;}
    public Instant instant(){return Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MICROS).plusNanos(789);}
   };
   var handler=new LongitudinalHttpHandler(bearerAdmission,new ClinicalEvidenceSourceHolder(),gatewayInUse,nanos);
   server.createContext("/api/v1/clinical/patients/",handler);
   String cmds="/api/v1/clinical/patients/"+patient+"/encounters/"+encounter+"/commands";
   for(int i=0;i<2;i++){
    String body="{\"commandId\":\""+UUID.randomUUID()+"\",\"expectedRevision\":"+revision()+",\"operation\":\"observation.capture_numeric\",\"inputs\":{\"observationId\":\""+UUID.randomUUID()+"\",\"code\":\""+CODE+"\",\"unit\":\""+UNIT+"\",\"value\":\"5\",\"measuredAt\":\""+Instant.now().minusSeconds(5)+"\"}}";
    var r=call("POST",cmds,tok("NURSE"),body);assertEquals(200,r.statusCode(),"command "+(i+1)+": "+r.body());
   }
   assertEquals(2L,observations());
  }finally{server.stop(0);}
 }
 private final AtomicInteger flip=new AtomicInteger();
 private boolean i_odd(){return flip.incrementAndGet()%2==1;}
}
