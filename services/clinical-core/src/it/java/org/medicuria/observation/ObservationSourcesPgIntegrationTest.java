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
 private final UUID nurse=UUID.randomUUID(),checker=UUID.randomUUID(),doctor=UUID.randomUUID();
 private final Scope scope=new Scope(tenant,fac,patient,encounter);
 private final Peers peers=new Peers();
 private LongitudinalAuthenticatedGateway gateway;

 /** M30, M36 and M37 in memory. */
 private final class Peers implements ServiceReader {
  boolean contentDown,devicesDown,alertsDown,loseAnswer,nobodyThere;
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
   if(path.startsWith("/api/v1/operations/connectors/M37/reached/")){
    if(alertsDown)throw new SafetyRefused("unavailable");
    String command=path.substring(path.lastIndexOf('/')+1);
    return messages.containsKey(command)?Optional.of(json("{\"itemId\":"+q(UUID.nameUUIDFromBytes(command.getBytes(StandardCharsets.UTF_8)))+",\"state\":"+q(nobodyThere?"QUEUED":"DELIVERED")+",\"reached\":"+!nobodyThere+"}")):Optional.empty();
   }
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
 private LongitudinalAuthenticatedGateway gateway(TerminologySource terms,DeviceSourceRegistry devices){
  PolicySource policies=(t,f,c,u)->{var r=new TrustedAccessContext(t,f,UUID.randomUUID(),Set.of("observation:policy_read"),Set.of());return governance(r).active(t,f,c,u);};
  return new LongitudinalAuthenticatedGateway(new LongitudinalJdbcPersistence(source(),KEYS),new ObservationAdmissionGuard(terms,policies,devices),(a,q)->governance(a).quarantine(a,q),ObservationAlertJdbc::record);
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
  gateway=gateway(null,null);
  send(nurse,"encounter.checkin",Map.of());send(nurse,"encounter.activate",Map.of());
  gateway=gateway(new M30ObservationTerminology(new M30Content(peers,KEY_NAME,Clock.systemUTC())),new M36DeviceRegistry(peers,Clock.systemUTC()));
 }

 @Test void onlyReviewedCodesWithTheirReviewedUnitsAreCapturedAndTheVersionIsKept()throws Exception{
  UUID id=captured("50");
  assertEquals("m30:"+KEY_NAME+"/3/"+peers.policy,stored(id).metadata.get("system:terminology"));
  String[][] wrong={{"SYNTH-UNKNOWN",UNIT,"UNKNOWN_CODE"},{"R1",UNIT,"UNKNOWN_CODE"},{TWICE,UNIT,"UNKNOWN_CODE"},{CODE,OTHER_UNIT,"UNKNOWN_UNIT"}};
  for(String[] w:wrong)for(String op:List.of("observation.capture_numeric","observation.capture_text","observation.capture_categorical"))
   refused(w[2],()->send(nurse,op,capture(UUID.randomUUID(),w[0],w[1],"50",now())));
  invalidated(id);
  refused("UNKNOWN_UNIT",()->send(nurse,"observation.capture_correction",with(capture(UUID.randomUUID(),CODE,OTHER_UNIT,"51",now()),"priorId",id.toString())));
  // M30 gives no usable answer: the measurement is kept, marked as not interpreted, and listed for a person to look at
  peers.packageStatus="RETIRED";uninterpreted(captured("50"));peers.packageStatus="APPROVED";
  peers.hash="0".repeat(64);uninterpreted(captured("50"));peers.hash=null;
  peers.contentDown=true;uninterpreted(captured("50"));peers.contentDown=false;
  assertEquals("NOT_EVALUATED",stored(captured("50")).metadata.get("system:interpretation"));assertEquals(3L,count("SELECT count(*) FROM observation_alerts WHERE tenant_id=?",tenant));
  assertEquals(0L,count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=? AND aggregate_type='observation_alert'",tenant),"no critical message is sent for a value nobody could interpret");
 }

 private void uninterpreted(UUID id)throws SQLException{
  var o=stored(id);assertEquals("UNAVAILABLE:TERMINOLOGY_UNAVAILABLE",o.metadata.get("system:interpretation"));assertNull(o.metadata.get("system:terminology"));
  assertEquals(1L,count("SELECT count(*) FROM observation_alerts WHERE observation_id=? AND kind='INTERPRETATION_UNAVAILABLE' AND reason_code='TERMINOLOGY_UNAVAILABLE' AND handoff_status='NOT_SENT' AND route='ON_DUTY_TEAM'",id));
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

 private static final Set<String> DUTY=Set.of(ObservationAlertJdbc.READ,ObservationAlertJdbc.ACK,ObservationAlertJdbc.ACT,ObservationAlertJdbc.ESCALATE);
 private TrustedAccessContext duty(UUID who){return new TrustedAccessContext(tenant,fac,who,DUTY,Set.of());}
 private ObservationAlertJdbc alerts(TrustedAccessContext a){return new ObservationAlertJdbc(()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;});}
 private ObservationAlertJdbc.Alert alert(UUID observation){return alerts(duty(doctor)).forObservation(duty(doctor),observation).rows().getFirst();}
 private static final class Ticking extends Clock{Instant now=Instant.now();public Instant instant(){return now;}public ZoneId getZone(){return ZoneOffset.UTC;}public Clock withZone(ZoneId z){return this;}}
 private final Ticking ticking=new Ticking();
 /** The real dispatcher role; only this tenant's events matter, and other tenants' pending ones are put out of the way first. */
 private org.medicuria.events.ClinicalOutboxRunner relay()throws SQLException{
  try(Connection c=admin()){exec(c,"UPDATE clinical_outbox SET delivered_at=transaction_timestamp() WHERE aggregate_type LIKE 'observation_alert%' AND delivered_at IS NULL AND dead_lettered_at IS NULL AND tenant_id<>?",tenant);}
  return CriticalAlertRelay.runner(peers,()->{Connection c=DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),"medicuria_outbox_dispatcher",env("MEDICURIA_HR_TEST_DB_PASSWORD"));c.setAutoCommit(false);return c;},this::alerts,ticking);
 }
 private void round(org.medicuria.events.ClinicalOutboxRunner r){ticking.now=(ticking.now.isBefore(Instant.now())?Instant.now():ticking.now).plusSeconds(180);r.runOnce();}
 private void refusedAlert(String code,Executable e){assertEquals(code,assertThrows(ObservationGovernanceJdbc.Refused.class,e).code());}

 @Test void aCriticalValueIsAlwaysKeptWithItsAlertAndSaysThatNobodyIsAlertedUntilM37Accepts()throws Exception{
  captured("500");assertEquals(0L,count("SELECT count(*) FROM observation_alerts WHERE tenant_id=?",tenant),"without a reviewed active limit nothing is critical");
  limit(CODE);var relay=relay();
  // no responsible clinician and M37 unreachable: the two reasons that used to refuse the value
  peers.alertsDown=true;UUID id=captured("101");
  assertEquals("101",stored(id).value);assertEquals("CRITICAL_HIGH",stored(id).metadata.get("system:interpretation"));assertTrue(stored(id).metadata.get("system:critical-alert").startsWith("alert:"+alert(id).alertId()+" HIGH policy:"));
  assertTrue(peers.messages.isEmpty(),"M37 is not part of the capture");
  for(int i=0;i<12;i++)round(relay);
  var a=alert(id);assertEquals("ON_DUTY_TEAM",a.route());assertNull(a.recipient());assertEquals("PENDING",a.handoff(),"nobody is reported as alerted");
  assertEquals(0L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND dead_lettered_at IS NOT NULL",a.alertId()),"an outage never ends the retries");
  peers.alertsDown=false;peers.loseAnswer=true;round(relay);assertEquals("PENDING",alert(id).handoff());
  peers.answerOverride=Map.of("id",UUID.randomUUID().toString(),"module","M37","recordType","MESSAGE","facility",fac2.toString(),"fields",Map.of());round(relay);assertEquals("PENDING",alert(id).handoff());peers.answerOverride=null;
  peers.versions.put(peers.messages.keySet().iterator().next(),2);round(relay);
  assertEquals("ACCEPTED",alert(id).handoff());assertEquals(1,peers.messages.size(),"every retry found the same message");
  assertEquals(Map.of("title","Critical observation awaiting acknowledgement","recipientRef","role:M06_ON_DUTY_TEAM","templateRef","M06_CRITICAL_OBSERVATION","channel","internal","severity","CRITICAL",
    "escalationRef","m06:"+patient+"/"+encounter+"/"+id),peers.messages.values().iterator().next(),"identifiers only: no code, value or name leaves M06");
  assertFalse(alert(id).resolved(),"accepted by M37 is not acknowledged by a person");
  send(nurse,"encounter.assign_clinician",Map.of("clinicianId",doctor.toString()));
  captured("100");assertEquals(1L,count("SELECT count(*) FROM observation_alerts WHERE tenant_id=?",tenant),"the limit itself is not a breach");
  ticking.now=Instant.now();   // the rounds above put the clock far ahead: without this the reminder is due before the first message went out
  UUID named=captured("102");round(relay);
  assertEquals("RESPONSIBLE_CLINICIAN",alert(named).route());assertTrue(peers.messages.values().stream().anyMatch(f->doctor.toString().equals(f.get("recipientRef"))&&((String)f.get("escalationRef")).endsWith(named.toString())));
  // a correction that is itself critical raises its own alert and keeps the first one
  invalidated(named);UUID fixed=UUID.randomUUID();send(nurse,"observation.capture_correction",with(capture(fixed,CODE,UNIT,"103",now().minusSeconds(5)),"priorId",named.toString()));
  assertNotEquals(alert(named).alertId(),alert(fixed).alertId());
 }

 @Test void anAlertThatM37HoldsIsNotReportedAsArrivedAndGoesToTheOnDutyTeam()throws Exception{
  limit(CODE);send(nurse,"encounter.assign_clinician",Map.of("clinicianId",doctor.toString()));
  var relay=relay();peers.nobodyThere=true;UUID id=captured("101");
  for(int i=0;i<12;i++)round(relay);
  var a=alert(id);assertEquals("PENDING",a.handoff(),"taken by M37, in nobody's inbox");
  assertEquals("ON_DUTY_TEAM",a.route(),"it did not reach the responsible doctor, so the team is called");
  assertEquals(2,peers.messages.size(),"one message for the doctor and one for the team, however often the relay asks");
  peers.nobodyThere=false;round(relay);round(relay);
  assertEquals("ACCEPTED",alert(id).handoff());assertEquals(2,peers.messages.size());
 }

 @Test void theFacilitySettingsApplyAtOnceAndAnOpenAlertIsSentAgain()throws Exception{
  var admin=new TrustedAccessContext(tenant,fac,doctor,Set.of(FacilitySafetySettings.MANAGE),Set.of());var svc=alerts(admin);
  assertEquals(0,svc.readSettings(admin).version());assertEquals(FacilitySafetySettings.DEFAULTS,svc.readSettings(admin).values());
  var values=new FacilitySafetySettings.Values("WARD_TEAM_A","WARD_TEMPLATE",6,30,45);UUID command=UUID.randomUUID();
  assertEquals("permission_denied",assertThrows(SafetyRefused.class,()->alerts(duty(doctor)).changeSettings(duty(doctor),UUID.randomUUID(),0,values,now())).code());
  var saved=svc.changeSettings(admin,command,0,values,now());assertEquals(1,saved.version());assertEquals(saved,svc.changeSettings(admin,command,0,values,now()));
  assertEquals("stale_version",assertThrows(SafetyRefused.class,()->svc.changeSettings(admin,UUID.randomUUID(),0,values,now())).code());
  assertThrows(SafetyRefused.class,()->new FacilitySafetySettings.Values("WARD_TEAM_A","WARD_TEMPLATE",0,30,null));
  var elsewhere=new TrustedAccessContext(tenant,fac2,doctor,Set.of(FacilitySafetySettings.MANAGE),Set.of());assertEquals(0,alerts(elsewhere).readSettings(elsewhere).version(),"another facility keeps its own");
  assertThrows(SQLException.class,()->{try(Connection c=admin()){exec(c,"UPDATE clinical_safety_settings SET reminder_minutes=7 WHERE tenant_id=?",tenant);}});
  assertEquals(1L,count("SELECT count(*) FROM safety_command_audit WHERE tenant_id=? AND operation='settings.change' AND outcome='OK'",tenant));
  limit(CODE);var relay=relay();UUID id=captured("101");round(relay);
  assertEquals("ACCEPTED",alert(id).handoff());var first=peers.messages.values().iterator().next();
  assertEquals("role:WARD_TEAM_A",first.get("recipientRef"));assertEquals("WARD_TEMPLATE",first.get("templateRef"));
  round(relay);assertEquals(1,peers.messages.size(),"not due yet");
  round(relay);round(relay);round(relay);assertTrue(peers.messages.size()>=2,"nobody resolved it, so it is sent again");assertNotNull(alert(id).escalatedAt());
  var a=alert(id);var who=duty(doctor);var acked=alerts(who).acknowledge(who,a.alertId(),UUID.randomUUID(),a.version(),now());
  alerts(who).act(who,a.alertId(),UUID.randomUUID(),acked.version(),"PATIENT_ASSESSED",null,now());
  round(relay);round(relay);int sent=peers.messages.size();for(int i=0;i<4;i++)round(relay);assertEquals(sent,peers.messages.size());
  assertEquals(0L,count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=? AND aggregate_type LIKE 'observation_alert%' AND delivered_at IS NULL",tenant),"a resolved alert ends its reminder");
 }

 @Test void theValueItsAlertAndTheOutboxEventCommitTogetherOrNotAtAll()throws Exception{
  limit(CODE);long revision=revision();
  var broken=new LongitudinalAuthenticatedGateway(new LongitudinalJdbcPersistence(source(),KEYS),new ObservationAdmissionGuard(null,(t,f,c,u)->{var r=new TrustedAccessContext(t,f,UUID.randomUUID(),Set.of("observation:policy_read"),Set.of());return governance(r).active(t,f,c,u);},null),null,
    (c,a,n)->{ObservationAlertJdbc.record(c,a,n);throw new SourceUnavailableException("synthetic failure after the alert");});
  var good=gateway;gateway=broken;assertThrows(SourceUnavailableException.class,()->captured("101"));gateway=good;
  assertEquals(revision,revision());assertEquals(0L,count("SELECT count(*) FROM observation_alerts WHERE tenant_id=?",tenant));assertEquals(0L,count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=? AND aggregate_type='observation_alert'",tenant));
  var command=new Command(UUID.randomUUID(),revision(),now());var in=capture(UUID.randomUUID(),CODE,UNIT,"101",command.at().minusSeconds(5));
  send(nurse,command,"observation.capture_numeric",in);assertTrue(send(nurse,command,"observation.capture_numeric",in).replay());
  assertEquals(1L,count("SELECT count(*) FROM observation_alerts WHERE tenant_id=?",tenant));assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=? AND event_type='observation.alert.raised'",tenant));
  assertEquals(1L,count("SELECT count(*) FROM safety_command_audit WHERE tenant_id=? AND module='M06' AND operation='observation.alert.raise'",tenant));
 }

 @Test void anAlertStaysOpenUntilAnAcknowledgementAndADocumentedActionBothExist()throws Exception{
  limit(CODE);send(nurse,"encounter.assign_clinician",Map.of("clinicianId",doctor.toString()));
  UUID id=captured("101");var a=alert(id);var who=duty(doctor);var svc=alerts(who);
  // V1219: a second person is asked for only where the hospital switched the rule on.
  try(Connection on=admin()){exec(on,"INSERT INTO clinical_workflow_rules(tenant_id,facility_id,rule_key,version,command_id,enabled,reason_code,changed_by,changed_at) VALUES(?,?,'observation.alert_second_person',1,gen_random_uuid(),true,'HOSPITAL_POLICY',gen_random_uuid(),now())",tenant,fac);}
  refusedAlert("acknowledger_is_recorder",()->alerts(duty(nurse)).acknowledge(duty(nurse),a.alertId(),UUID.randomUUID(),1,now()));
  refusedAlert("permission_denied",()->alerts(ctx(doctor)).acknowledge(ctx(doctor),a.alertId(),UUID.randomUUID(),1,now()));
  var elsewhere=new TrustedAccessContext(tenant,fac2,doctor,DUTY,Set.of(patient));
  refusedAlert("not_found",()->alerts(elsewhere).acknowledge(elsewhere,a.alertId(),UUID.randomUUID(),1,now()));assertTrue(alerts(elsewhere).open(elsewhere,null,25).rows().isEmpty());
  UUID ack=UUID.randomUUID();var acked=svc.acknowledge(who,a.alertId(),ack,1,now());
  assertFalse(acked.resolved());assertEquals(1,svc.open(who,null,25).rows().size(),"acknowledged only: still open");
  assertEquals(acked,svc.acknowledge(who,a.alertId(),ack,1,now()),"a retry is the same acknowledgement");
  refusedAlert("stale_version",()->svc.act(who,a.alertId(),UUID.randomUUID(),1,"PATIENT_ASSESSED",null,now()));
  refusedAlert("invalid_action",()->svc.act(who,a.alertId(),UUID.randomUUID(),2,"NORMAL",null,now()));
  refusedAlert("invalid_action",()->svc.act(who,a.alertId(),UUID.randomUUID(),2,"Not a code",null,now()));
  var sent=svc.escalate(who,a.alertId(),UUID.randomUUID(),2,now());assertEquals("ON_DUTY_TEAM",sent.route());assertEquals("PENDING",sent.handoff());assertNotNull(sent.escalatedAt());
  var done=svc.act(who,a.alertId(),UUID.randomUUID(),3,"PATIENT_ASSESSED",UUID.randomUUID(),now());
  assertTrue(done.resolved());assertTrue(svc.open(who,null,25).rows().isEmpty());
  refusedAlert("alert_resolved",()->svc.escalate(who,a.alertId(),UUID.randomUUID(),4,now()));
  // the other order works too: an action without an acknowledgement is just as open
  UUID second=captured("104");var b=alert(second);assertFalse(svc.act(who,b.alertId(),UUID.randomUUID(),1,"CARE_CHANGED",null,now()).resolved());assertEquals(1,svc.open(who,null,25).rows().size());
  // the recorder sees the alert of the own patient without the worklist capability
  assertEquals(1,alerts(ctx(nurse)).forObservation(ctx(nurse),second).rows().size());refusedAlert("permission_denied",()->alerts(ctx(nurse)).open(ctx(nurse),null,25));
  var stranger=new TrustedAccessContext(tenant,fac,nurse,CAPS,Set.of());assertTrue(alerts(stranger).forObservation(stranger,second).rows().isEmpty());
  assertEquals(5L,count("SELECT count(*) FROM clinical_outbox WHERE tenant_id=? AND aggregate_type='observation_alert' AND event_type<>'observation.alert.raised' OR tenant_id=? AND event_type='observation.alert.raised' AND aggregate_id=?",tenant,tenant,a.alertId()));
  // the database refuses what the service never sends
  for(String sql:List.of("UPDATE observation_alerts SET acknowledged_by=NULL,acknowledged_at=NULL,ack_command=NULL,version=version+1 WHERE alert_id=?","UPDATE observation_alerts SET direction='LOW',version=version+1 WHERE alert_id=?","DELETE FROM observation_alerts WHERE alert_id=?",
    "UPDATE observation_alerts SET recipient_id=NULL WHERE alert_id=?"))
   assertThrows(SQLException.class,()->{try(Connection c=admin()){exec(c,sql,a.alertId());}},sql);
 }

 @Test void manualCaptureStaysAvailableAndTheAttachedEvidenceCannotBeEdited()throws Exception{
  peers.devicesDown=true;
  UUID id=captured("50");
  send(nurse,"observation.attach_source",of(id,"source","MANUAL_ENTRY"));send(nurse,"observation.request_verification",of(id));send(checker,"observation.verify",of(id));
  assertEquals(Observation.Status.VERIFIED,stored(id).status);assertNull(stored(id).metadata.get("system:device-verify"));
  UUID open=captured("51");
  assertThrows(RuntimeException.class,()->send(nurse,"observation.remove_metadata",of(open,"key","system:terminology")));
  assertThrows(RuntimeException.class,()->send(nurse,"observation.add_metadata",of(open,"key","system:critical-alert","metadata","x")));
  // nothing configured: capture works as before and only the device claim is refused
  gateway=gateway(null,null);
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
   peers.contentDown=true;answers(server,200,"auditDigest",CODE,"50");peers.contentDown=false;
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
