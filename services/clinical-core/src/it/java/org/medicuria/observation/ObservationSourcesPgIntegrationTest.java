package org.medicuria.observation;

import com.sun.net.httpserver.HttpServer;
import java.lang.reflect.Proxy;
import java.math.BigDecimal;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.*;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import javax.sql.DataSource;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.function.Executable;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.http.BearerAdmission;
import org.medicuria.longitudinal.*;
import org.medicuria.longitudinal.ClinicalCaseCore.*;
import org.medicuria.medication.M30Content;
import org.medicuria.observation.ObservationPorts.*;
import org.medicuria.safety.*;
import org.medicuria.security.*;
import static org.junit.jupiter.api.Assertions.*;

/**
 * M06 with its three governed sources configured: M30 codes and units, M36 device provenance and M37 critical alerts, on a real PostgreSQL 18.6 as the restricted runtime role.
 * The peers answer in their published JSON shapes from memory. Every peer call also proves that nobody holds the patient's case row. SYNTHETIC identities, codes, units and bounds only.
 */
final class ObservationSourcesPgIntegrationTest {
 private static final String KEY_NAME="SYNTH-OBS-RULES",CODE="SYNTH-OBS",UNIT="/synth",OTHER_UNIT="/SYNTH",TWICE="SYNTH-TWICE";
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
 private static final Set<String> CAPS=Set.of("encounter.write","encounter.assign","observation.write","observation.read","observation.verify","observation.invalidate",
   "observation:policy_propose","observation:policy_review","observation:policy_read");
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID(),patient=UUID.randomUUID(),encounter=UUID.randomUUID();
 private final UUID nurse=UUID.randomUUID(),checker=UUID.randomUUID(),doctor=UUID.randomUUID(),doctor2=UUID.randomUUID();
 private final Scope scope=new Scope(tenant,fac,patient,encounter);
 private final Peers peers=new Peers();
 private LongitudinalAuthenticatedGateway gateway;

 /** M30, M36 and M37 in memory. */
 private final class Peers implements ServiceReader {
  boolean contentDown,devicesDown,alertsDown,loseAnswer;
  String packageStatus="APPROVED",hash,deviceState="ACTIVE",modelDecision="APPROVED",mappingDecision="APPROVED",associationState="ACTIVE",mappedUnit=UNIT,ends;
  boolean selfMapped,selfVerified,twoOpen;UUID associated=patient;Instant starts=Instant.now().minusSeconds(3600);
  final UUID device=UUID.randomUUID(),model=UUID.randomUUID(),pack=UUID.randomUUID(),author=UUID.randomUUID(),clinical=UUID.randomUUID(),policy=UUID.randomUUID();
  int calls;final Map<String,Map<String,Object>> messages=new LinkedHashMap<>();final Map<String,Integer> versions=new HashMap<>();Map<String,Object> answerOverride;
  final String definition="{\"schemaVersion\":1,\"codeRefs\":[{\"kind\":\"OBSERVATION_CODE\",\"system\":\"urn:synthetic:obs\",\"code\":\""+CODE+"\",\"units\":[\""+UNIT+"\"]},"
    +"{\"kind\":\"OBSERVATION_CODE\",\"system\":\"urn:synthetic:obs\",\"code\":\""+TWICE+"\",\"units\":[\""+UNIT+"\"]},{\"kind\":\"OBSERVATION_CODE\",\"system\":\"urn:synthetic:other\",\"code\":\""+TWICE+"\",\"units\":[\""+UNIT+"\"]},"
    +"{\"kind\":\"ROUTE\",\"system\":\"urn:synthetic:routes\",\"code\":\"R1\"}],\"rules\":[]}";
  private static String q(Object v){return v==null?"null":"\""+v+"\"";}
  private static Object json(String s){return ContentJson.parse(s.getBytes(StandardCharsets.UTF_8));}
  private void unlocked(TrustedAccessContext a){
   calls++;
   assertEquals(tenant,a.tenantId());assertEquals(fac,a.facilityId());
   try(Connection c=admin();PreparedStatement s=c.prepareStatement("SELECT 1 FROM medicuria_longitudinal_cases_quarantine WHERE encounter_id=? FOR UPDATE NOWAIT")){
    c.setAutoCommit(false);s.setObject(1,encounter);try(ResultSet r=s.executeQuery()){assertTrue(r.next());}c.rollback();
   }catch(SQLException e){throw new AssertionError("a peer was called while the patient record was locked",e);}
  }
  private String approval(String role,UUID who){return "{\"role\":"+q(role)+",\"decision\":\"APPROVE\",\"reviewerId\":"+q(who)+",\"expiresAt\":"+q(Instant.now().plusSeconds(3600))+",\"revokedAt\":null}";}
  @Override public Optional<Object> get(TrustedAccessContext a,String path){
   unlocked(a);
   if(path.startsWith("/api/v1/content/")?contentDown:devicesDown)throw new SafetyRefused("unavailable");
   try{
    if(path.equals("/api/v1/content/activations/active"))
     return Optional.of(json("{\"items\":[{\"id\":"+q(policy)+",\"subjectType\":\"RULE_PACKAGE\",\"subjectKey\":"+q(KEY_NAME)+",\"subjectId\":"+q(pack)+",\"status\":\"ACTIVE\",\"previousId\":null}]}"));
    if(path.equals("/api/v1/content/packages/"+pack)){
     String h=hash==null?HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(ContentJson.canonical(json(definition)).getBytes(StandardCharsets.UTF_8))):hash;
     return Optional.of(json("{\"id\":"+q(pack)+",\"packageKey\":"+q(KEY_NAME)+",\"versionNo\":3,\"status\":"+q(packageStatus)+",\"definition\":"+definition+",\"definitionHash\":"+q(h)+",\"validatedHash\":"+q(h)
       +",\"effectiveFrom\":"+q(Instant.now().minusSeconds(60))+",\"effectiveTo\":null,\"authorId\":"+q(author)+",\"approvals\":["+approval("CLINICAL",clinical)+","+approval("POLICY",policy)+"]}"));
    }
    String m36="/api/v1/operations/M36/";
    if(path.equals(m36+"devices/"+device))return Optional.of(json("{\"device_id\":"+q(device)+",\"model_id\":"+q(model)+",\"state\":"+q(deviceState)+"}"));
    if(path.equals(m36+"models?limit=200"))return Optional.of(json("[{\"model_id\":"+q(model)+",\"decision\":"+q(modelDecision)+"}]"));
    if(path.equals(m36+"devices/"+device+"/mappings"))
     return Optional.of(json("[{\"mapping_id\":"+q(pack)+",\"observation_code\":"+q(CODE)+",\"unit\":"+q(mappedUnit)+",\"decision\":"+q(mappingDecision)+",\"proposed_by\":"+q(author)+",\"decided_by\":"+q(selfMapped?author:clinical)+"}]"));
    if(path.equals(m36+"associations?deviceId="+device+"&limit=200")){
     String row="{\"association_id\":"+q(model)+",\"device_id\":"+q(device)+",\"patient_ref\":"+q(associated)+",\"state\":"+q(associationState)+",\"starts_at\":"+q(starts)+",\"ends_at\":"+q(ends)+",\"created_by\":"+q(author)+",\"verified_by\":"+q(selfVerified?author:clinical)+"}";
     return Optional.of(json("["+row+(twoOpen?","+row:"")+"]"));
    }
    return Optional.empty();
   }catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
  }
  /** M37's create command: one item per command id, 201 with the item, and 409 once the item moved on. */
  @Override public Reply post(TrustedAccessContext a,String path,Map<String,Object> body){
   unlocked(a);
   assertEquals("/api/v1/operations/M37/items",path);
   if(alertsDown)throw new SafetyRefused("unavailable");
   String command=(String)body.get("commandId");
   var before=messages.putIfAbsent(command,ContentJson.object(body.get("fields")));
   if(before!=null&&!before.equals(body.get("fields")))return new Reply(409,Map.of("error","idempotency_collision"));
   if(loseAnswer){loseAnswer=false;throw new SafetyRefused("unavailable");}
   if(before!=null&&versions.getOrDefault(command,1)!=1)return new Reply(409,Map.of("error","idempotency_result_superseded"));
   if(answerOverride!=null)return new Reply(201,answerOverride);
   return new Reply(201,Map.of("id",UUID.nameUUIDFromBytes(command.getBytes(StandardCharsets.UTF_8)).toString(),"module","M37","recordType","MESSAGE","facility",fac.toString(),"status","QUEUED","version",new BigDecimal(1),"fields",body.get("fields")));
  }
 }
 private static void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private static long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private TrustedAccessContext ctx(UUID actor){return new TrustedAccessContext(tenant,fac,actor,CAPS,Set.of(patient));}
 private static TrustedClinicalAccessEvidence proof(TrustedAccessContext id,UUID patient,Instant now){
  return new TrustedClinicalAccessEvidence(id.tenantId(),id.facilityId(),id.actorId(),patient,now.minusSeconds(60),now.plusSeconds(600),true,true,true,true,true,true,true,id.capabilities());
 }
 private ObservationGovernanceJdbc governance(TrustedAccessContext a){
  return new ObservationGovernanceJdbc(()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;},x->x,x->x);
 }
 private LongitudinalAuthenticatedGateway gateway(TerminologySource terms,DeviceSourceRegistry devices,CriticalResultEscalation alerts){
  PolicySource policies=(t,f,c,u)->{var r=new TrustedAccessContext(t,f,UUID.randomUUID(),Set.of("observation:policy_read"),Set.of());return governance(r).active(t,f,c,u);};
  return new LongitudinalAuthenticatedGateway(new LongitudinalJdbcPersistence(source(),KEYS),new ObservationAdmissionGuard(terms,policies,devices),(a,q)->governance(a).quarantine(a,q),alerts);
 }
 private long revision()throws SQLException{return count("SELECT revision FROM medicuria_longitudinal_cases_quarantine WHERE encounter_id=?",encounter);}
 private Result send(UUID who,String op,Map<String,String> in)throws SQLException{return send(who,new Command(UUID.randomUUID(),revision(),now()),op,in);}
 private Result send(UUID who,Command command,String op,Map<String,String> in){var a=ctx(who);return gateway.command(a,proof(a,patient,command.at()),scope,command,op,in,command.at());}
 private static Instant now(){return Instant.now().truncatedTo(ChronoUnit.MICROS);}
 private static Map<String,String> capture(UUID id,String code,String unit,String value,Instant at){return Map.of("observationId",id.toString(),"code",code,"unit",unit,"value",value,"measuredAt",at.toString());}
 private UUID captured(String value)throws SQLException{UUID id=UUID.randomUUID();send(nurse,"observation.capture_numeric",capture(id,CODE,UNIT,value,now().minusSeconds(5)));return id;}
 private static Map<String,String> of(UUID id,String...more){var m=new HashMap<String,String>();m.put("observationId",id.toString());for(int i=0;i<more.length;i+=2)m.put(more[i],more[i+1]);return m;}
 private static Map<String,String> with(Map<String,String> in,String k,String v){var m=new HashMap<>(in);m.put(k,v);return m;}
 private UUID invalidated(UUID id)throws SQLException{send(checker,"observation.invalidate",of(id,"reason","synthetic reason"));return id;}
 private Observation stored(UUID id){return new LongitudinalJdbcPersistence(source(),KEYS).transaction(scope,tx->tx.loadLocked()).observations.get(id);}
 private void refused(String reason,Executable e)throws SQLException{
  long revision=revision();
  assertEquals(reason,assertThrows(ObservationAdmissionGuard.Refusal.class,e).reason());
  assertEquals(revision,revision(),"nothing is recorded");
 }
 private void limit(String code)throws Exception{
  var maker=ctx(UUID.randomUUID());var reviewer=ctx(UUID.randomUUID());
  var id=governance(maker).propose(maker,UUID.randomUUID(),new ObservationGovernanceJdbc.PolicyProposal(PolicyKind.CRITICAL,code,UNIT,null,new BigDecimal("100"),null,null,"Synthetic test-only bound",null),Instant.now());
  governance(reviewer).activate(reviewer,id.id(),"synthetic activation",Instant.now());
 }
 @BeforeEach void start()throws Exception{
  Assumptions.assumeTrue("1".equals(env("MEDICURIA_CC_PG_TEST")));
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   for(UUID f:List.of(fac,fac2))exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,f,"SRC-"+f);
   exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,patient,fac);
  }
  Instant now=Instant.now();var prov=new TrustedAccessContext(tenant,fac,nurse,Set.of("encounter.provision"),Set.of(patient));
  new LongitudinalJdbcProvisioning(source(),KEYS).initialize(prov,proof(prov,patient,now),scope,now);
  gateway=gateway(null,null,new UnavailableEscalation());
  send(nurse,"encounter.checkin",Map.of());send(nurse,"encounter.activate",Map.of());
  gateway=gateway(new M30ObservationTerminology(new M30Content(peers,KEY_NAME,Clock.systemUTC())),new M36DeviceRegistry(peers,Clock.systemUTC()),new M37CriticalEscalation(peers));
 }

 @Test void onlyReviewedCodesWithTheirReviewedUnitsAreCapturedAndTheVersionIsKept()throws Exception{
  UUID id=captured("50");
  assertEquals("m30:"+KEY_NAME+"/3/"+peers.policy,stored(id).metadata.get("system:terminology"));
  String[][] wrong={{"SYNTH-UNKNOWN",UNIT,"UNKNOWN_CODE"},{"R1",UNIT,"UNKNOWN_CODE"},{TWICE,UNIT,"UNKNOWN_CODE"},{CODE,OTHER_UNIT,"UNKNOWN_UNIT"}};
  for(String[] w:wrong)for(String op:List.of("observation.capture_numeric","observation.capture_text","observation.capture_categorical"))
   refused(w[2],()->send(nurse,op,capture(UUID.randomUUID(),w[0],w[1],"50",now())));
  invalidated(id);
  refused("UNKNOWN_UNIT",()->send(nurse,"observation.capture_correction",with(capture(UUID.randomUUID(),CODE,OTHER_UNIT,"51",now()),"priorId",id.toString())));
  peers.packageStatus="RETIRED";refused("TERMINOLOGY_UNAVAILABLE",()->captured("50"));peers.packageStatus="APPROVED";
  peers.hash="0".repeat(64);refused("TERMINOLOGY_UNAVAILABLE",()->captured("50"));peers.hash=null;
  peers.contentDown=true;refused("TERMINOLOGY_UNAVAILABLE",()->captured("50"));peers.contentDown=false;
  captured("50");
 }

 @Test void aCommandTheRecordRefusesOrHasAlreadyAcceptedNeverReachesAPeer()throws Exception{
  var first=new Command(UUID.randomUUID(),revision(),now());var in=capture(UUID.randomUUID(),CODE,UNIT,"50",first.at().minusSeconds(5));
  assertFalse(send(nurse,first,"observation.capture_numeric",in).replay());
  int calls=peers.calls;long revision=revision();peers.contentDown=true;
  assertTrue(send(nurse,first,"observation.capture_numeric",in).replay());
  assertThrows(RuntimeException.class,()->send(nurse,new Command(UUID.randomUUID(),revision-1,now()),"observation.capture_numeric",capture(UUID.randomUUID(),CODE,UNIT,"50",now())));
  var stranger=new TrustedAccessContext(tenant,fac2,nurse,CAPS,Set.of(patient));Instant at=now();
  for(Scope s:List.of(scope,new Scope(tenant,fac2,patient,encounter)))
   assertThrows(RuntimeException.class,()->gateway.command(stranger,proof(stranger,patient,at),s,new Command(UUID.randomUUID(),revision,at),"observation.capture_numeric",capture(UUID.randomUUID(),CODE,UNIT,"50",at),at));
  assertEquals(calls,peers.calls);assertEquals(revision,revision());
 }

 @Test void deviceProvenanceNeedsAnActiveDeviceAReviewedMappingAndThisPatientsVerifiedAssociationAtEveryStep()throws Exception{
  String ref="m36:"+peers.device;
  UUID id=captured("50");
  for(String bad:List.of("SYNTH-SERIAL","m36:"+UUID.randomUUID()))refused("UNREGISTERED_DEVICE",()->send(nurse,"observation.attach_device",of(id,"device",bad)));
  send(nurse,"observation.attach_device",of(id,"device",ref));
  everyFailure(()->send(nurse,"observation.attach_source",of(id,"source","DEVICE_VERIFIED")));
  send(nurse,"observation.attach_source",of(id,"source","DEVICE_VERIFIED"));
  everyFailure(()->send(nurse,"observation.request_verification",of(id)));
  send(nurse,"observation.request_verification",of(id));
  everyFailure(()->send(checker,"observation.verify",of(id)));
  send(checker,"observation.verify",of(id));
  var o=stored(id);assertEquals(Observation.Status.VERIFIED,o.status);assertEquals(checker,o.verifier);
  for(String step:List.of("attach_source","request_verification","verify"))
   assertEquals(ref+" mapping:"+peers.pack+" association:"+peers.model,o.metadata.get("system:device-"+step),step);
  // a reading taken before the device was put on this patient is not this patient's device reading
  UUID early=UUID.randomUUID();send(nurse,"observation.capture_numeric",capture(early,CODE,UNIT,"50",peers.starts.minusSeconds(60).truncatedTo(ChronoUnit.MICROS)));
  send(nurse,"observation.attach_device",of(early,"device",ref));
  refused("DEVICE_NOT_ASSOCIATED_WITH_PATIENT",()->send(nurse,"observation.attach_source",of(early,"source","DEVICE_VERIFIED")));
  // the correction follows the same rules and the original measurement stays as it was
  UUID next=UUID.randomUUID();send(nurse,"observation.capture_correction",with(capture(next,CODE,UNIT,"55",now().minusSeconds(5)),"priorId",id.toString()));
  send(nurse,"observation.attach_device",of(next,"device",ref));send(nurse,"observation.attach_source",of(next,"source","DEVICE_VERIFIED"));send(nurse,"observation.request_verification",of(next));
  everyFailure(()->send(checker,"observation.verify_correction",of(next)));
  send(checker,"observation.verify_correction",of(next));
  var original=stored(id);assertEquals("50",original.value);assertEquals(Observation.Status.CORRECTED,original.status);assertEquals(checker,original.verifier);
  assertEquals(o.metadata,original.metadata);assertEquals(id,stored(next).replaces);
  invalidated(next);assertEquals("55",stored(next).value);assertEquals("synthetic reason",stored(next).invalidationReason);
 }
 private void everyFailure(Executable step)throws SQLException{
  peers.deviceState="DECOMMISSIONED";refused("UNREGISTERED_DEVICE",step);peers.deviceState="ACTIVE";
  peers.modelDecision="RETIRED";refused("UNREGISTERED_DEVICE",step);peers.modelDecision="APPROVED";
  peers.mappingDecision="PROPOSED";refused("DEVICE_MAPPING_NOT_REVIEWED",step);peers.mappingDecision="APPROVED";
  peers.selfMapped=true;refused("DEVICE_MAPPING_NOT_REVIEWED",step);peers.selfMapped=false;
  peers.mappedUnit=OTHER_UNIT;refused("DEVICE_MAPPING_NOT_REVIEWED",step);peers.mappedUnit=UNIT;
  peers.associated=UUID.randomUUID();refused("DEVICE_NOT_ASSOCIATED_WITH_PATIENT",step);peers.associated=patient;
  peers.associationState="ENDED";peers.ends=Instant.now().toString();refused("DEVICE_NOT_ASSOCIATED_WITH_PATIENT",step);peers.associationState="ACTIVE";peers.ends=null;
  peers.associationState="PENDING";refused("DEVICE_NOT_ASSOCIATED_WITH_PATIENT",step);peers.associationState="ACTIVE";
  peers.selfVerified=true;refused("DEVICE_NOT_ASSOCIATED_WITH_PATIENT",step);peers.selfVerified=false;
  peers.twoOpen=true;refused("DEVICE_NOT_ASSOCIATED_WITH_PATIENT",step);peers.twoOpen=false;
  peers.devicesDown=true;refused("DEVICE_REGISTRY_UNAVAILABLE",step);peers.devicesDown=false;
 }

 @Test void aCriticalValueReachesOneAlertForTheResponsibleClinicianOrIsNotRecorded()throws Exception{
  captured("500");assertTrue(peers.messages.isEmpty(),"without a reviewed active limit nothing is critical");
  limit(CODE);
  refused("RECEIVING_CLINICIAN_REQUIRED",()->captured("101"));assertTrue(peers.messages.isEmpty());
  send(nurse,"encounter.assign_clinician",Map.of("clinicianId",doctor.toString()));
  captured("100");assertTrue(peers.messages.isEmpty(),"the limit itself is not a breach");
  UUID id=UUID.randomUUID();var in=capture(id,CODE,UNIT,"101",now().minusSeconds(5));long revision=revision();
  peers.alertsDown=true;assertThrows(SourceUnavailableException.class,()->send(nurse,"observation.capture_numeric",in));peers.alertsDown=false;
  peers.answerOverride=Map.of("id",UUID.randomUUID().toString(),"module","M37","recordType","MESSAGE","facility",fac2.toString(),"fields",Map.of());
  assertThrows(SourceUnavailableException.class,()->send(nurse,"observation.capture_numeric",in));peers.answerOverride=null;
  peers.loseAnswer=true;assertThrows(SourceUnavailableException.class,()->send(nurse,"observation.capture_numeric",in));
  assertEquals(revision,revision(),"an alert that is not confirmed leaves the value unrecorded");assertNull(stored(id));
  // M37 delivered the message before the retry: the same alert is found again
  String command=peers.messages.keySet().iterator().next();peers.versions.put(command,2);
  send(nurse,"observation.capture_numeric",in);
  assertEquals(1,peers.messages.size());
  assertTrue(stored(id).metadata.get("system:critical-alert").startsWith("m37:command:"+command+" HIGH policy:"));
  var fields=peers.messages.get(command);
  assertEquals(Map.of("title","Critical observation awaiting acknowledgement","recipientRef",doctor.toString(),"templateRef","M06_CRITICAL_OBSERVATION","channel","internal","severity","CRITICAL",
    "escalationRef","m06:"+patient+"/"+encounter+"/"+id),fields,"identifiers only: no code, value or name leaves M06");
  // after a shift change the next critical value goes to the clinician who is responsible now
  send(nurse,"encounter.join_team",Map.of("clinicianId",doctor2.toString()));send(nurse,"encounter.change_responsible",Map.of("clinicianId",doctor2.toString()));
  UUID later=captured("102");
  assertEquals(2,peers.messages.size());assertTrue(peers.messages.values().stream().anyMatch(f->doctor2.toString().equals(f.get("recipientRef"))&&((String)f.get("escalationRef")).endsWith(later.toString())));
  // a correction that is itself critical raises its own alert and keeps the first one
  invalidated(later);UUID fixed=UUID.randomUUID();send(nurse,"observation.capture_correction",with(capture(fixed,CODE,UNIT,"103",now().minusSeconds(5)),"priorId",later.toString()));
  assertEquals(3,peers.messages.size());assertNotNull(stored(later).metadata.get("system:critical-alert"));
 }

 @Test void manualCaptureStaysAvailableAndTheAttachedEvidenceCannotBeEdited()throws Exception{
  peers.devicesDown=true;peers.alertsDown=true;
  UUID id=captured("50");
  send(nurse,"observation.attach_source",of(id,"source","MANUAL_ENTRY"));send(nurse,"observation.request_verification",of(id));send(checker,"observation.verify",of(id));
  assertEquals(Observation.Status.VERIFIED,stored(id).status);assertNull(stored(id).metadata.get("system:device-verify"));
  UUID open=captured("51");
  assertThrows(RuntimeException.class,()->send(nurse,"observation.remove_metadata",of(open,"key","system:terminology")));
  assertThrows(RuntimeException.class,()->send(nurse,"observation.add_metadata",of(open,"key","system:critical-alert","metadata","x")));
  // nothing configured: capture works as before and only the device claim is refused
  gateway=gateway(null,null,new UnavailableEscalation());
  UUID plain=UUID.randomUUID();send(nurse,"observation.capture_numeric",capture(plain,"SYNTH-ANY",UNIT,"50",now()));
  send(nurse,"observation.attach_device",of(plain,"device","SYNTH-SERIAL"));
  refused("DEVICE_REGISTRY_UNAVAILABLE",()->send(nurse,"observation.attach_source",of(plain,"source","DEVICE_VERIFIED")));
 }

 @Test void theRouteSaysWhichSourceRefused()throws Exception{
  limit(CODE);
  Instant start=Instant.now();
  var session=new TrustedSessionAdmission(t->Optional.of(new TrustedSessionAdmission.VerifiedIdentity("synthetic-issuer","medicuria-tests",nurse,tenant,fac,start.minusSeconds(60),start.plusSeconds(900),true,false)),
   i->Optional.of(new TrustedSessionAdmission.Privileges(CAPS,Set.of(patient),true,true)),"synthetic-issuer","medicuria-tests");
  var server=HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(),0),0);
  server.createContext("/",new LongitudinalHttpHandler(new BearerAdmission(session),(a,p,c,n)->Optional.of(proof(a,p,n)),gateway,Clock.tick(Clock.systemUTC(),Duration.ofNanos(1000))));
  server.start();
  try{
   answers(server,422,"unknown_code","SYNTH-UNKNOWN","50");
   answers(server,422,"receiving_clinician_required",CODE,"101");
   peers.contentDown=true;answers(server,422,"terminology_unavailable",CODE,"50");peers.contentDown=false;
   send(nurse,"encounter.assign_clinician",Map.of("clinicianId",doctor.toString()));
   peers.alertsDown=true;answers(server,503,"critical_escalation_unavailable",CODE,"101");peers.alertsDown=false;
   answers(server,200,"auditDigest",CODE,"101");
  }finally{server.stop(0);}
 }
 private void answers(HttpServer server,int status,String text,String code,String value)throws Exception{
  String body="{\"commandId\":\""+UUID.randomUUID()+"\",\"expectedRevision\":"+revision()+",\"operation\":\"observation.capture_numeric\",\"inputs\":{\"observationId\":\""+UUID.randomUUID()+"\",\"code\":\""+code+"\",\"unit\":\""+UNIT+"\",\"value\":\""+value+"\",\"measuredAt\":\""+now()+"\"}}";
  var r=HttpClient.newHttpClient().send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+server.getAddress().getPort()+"/api/v1/clinical/patients/"+patient+"/encounters/"+encounter+"/commands"))
    .header("Authorization","Bearer MEDICURIA_OBS_SOURCES_TEST_TOKEN_0123456789").header("Content-Type","application/json").POST(HttpRequest.BodyPublishers.ofString(body)).build(),HttpResponse.BodyHandlers.ofString());
  assertEquals(status,r.statusCode(),r.body());assertTrue(r.body().contains(text),r.body());
 }
}
