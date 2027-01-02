package org.medicuria.integrationmanagement;

import java.nio.file.*;
import java.sql.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.integrationmanagement.IntegrationApplication.*;
import static org.medicuria.integrationmanagement.IntegrationStore.*;

/**
 * Integrations against a real database: partners, mappings and event types need a second person, scope is enforced, and
 * a replay never sends twice. Needs a PostgreSQL 18 admin login in the MEDICURIA_M35_TEST_* variables and
 * MEDICURIA_M35_PG_TEST=1; skipped without them.
 */
class IntegrationPgTest{
 private static final UUID CELL=UUID.fromString("35000000-0000-4000-8000-000000000001");
 private static final UUID FAC=UUID.fromString("35000000-0000-4000-8000-000000000002");
 private static final UUID CREATOR=UUID.fromString("35000000-0000-4000-8000-000000000003");
 private static final UUID CHECKER=UUID.fromString("35000000-0000-4000-8000-000000000004");
 private static final UUID APPROVER=UUID.fromString("35000000-0000-4000-8000-000000000005");
 private static final UUID ISSUER=UUID.fromString("35000000-0000-4000-8000-000000000006");
 private IntegrationStore store;private JdbcTemplate admin;
 private static UUID key(){return UUID.randomUUID();}
 private Actor actor(UUID user,String perm){return new Actor(user,CELL,FAC,Set.of(perm));}
 private static Map<String,Object> body(Reply r){
  @SuppressWarnings("unchecked")Map<String,Object> x=(Map<String,Object>)r.body();return x;
 }
 private static UUID id(Reply r){return UUID.fromString((String)body(r).get("id"));}
 private DriverManagerDataSource ds(String user,String pass){
  return new DriverManagerDataSource(System.getenv("MEDICURIA_M35_TEST_JDBC_URL"),user,pass);
 }
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M35_PG_TEST")));
  var root=ds(System.getenv("MEDICURIA_M35_TEST_ADMIN_USER"),
   System.getenv("MEDICURIA_M35_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(root);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_integration_runtime') "+
   "THEN CREATE ROLE medicuria_integration_runtime LOGIN NOINHERIT NOSUPERUSER "+
   "NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm35-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_integration CASCADE");
  try(Connection c=root.getConnection();Statement s=c.createStatement()){
   s.execute(Files.readString(Path.of("db","migration","V001__m35_partner_integration_control.sql")));
   s.execute(Files.readString(Path.of("db","migration","V002__m35_immutable_control_transitions.sql")));
   s.execute(Files.readString(Path.of("db","migration","V003__m35_replay_status_width.sql")));
   s.execute(Files.readString(Path.of("db","migration","V004__m35_source_event_type_integrity.sql")));
   s.execute(Files.readString(Path.of("db","migration","V005__m35_event_registry_delivery_dead_letters.sql")));
   s.execute(Files.readString(Path.of("db","migration","V006__m35_delivery_retry_schedule.sql")));s.execute(Files.readString(Path.of("db","migration","V008__m35_facility_settings.sql")));s.execute(Files.readString(Path.of("db","migration","V400__m35_facility_partner_types.sql")));s.execute(Files.readString(Path.of("db","migration","V404__m35_more_tries_and_a_partner_resumes.sql")));s.execute(Files.readString(Path.of("db","migration","V405__m35_second_person_of_connections_is_a_setting.sql")));
  }
  var runtime=ds("medicuria_integration_runtime","m35-ci-only");
  store=storeWith(runtime,List.of());
 }
 private IntegrationStore storeWith(DriverManagerDataSource runtime,List<OutboundAdapter> adapters){
  return new IntegrationStore(new JdbcTemplate(runtime),JsonMapper.builder().build(),
   new DataSourceTransactionManager(runtime),"medicuria_integration_runtime",adapters);
 }
 private UUID registerEvent(String type,String direction,UUID mapping,String adapter){
  UUID id=id(store.eventType(actor(CREATOR,"m35:event_type_create"),key(),
   new EventType(type,direction,mapping,adapter)));
  var r=store.eventTypeAction(actor(CHECKER,"m35:event_type_activate"),key(),id,"activate",new Version(1,null));
  assertEquals("ACTIVE",body(r).get("status"));
  return id;
 }
 private UUID approvedMapping(String code){
  UUID map=id(store.mapping(actor(CREATOR,"m35:mapping_create"),key(),
   new Mapping(code,"V1","c".repeat(64),"LIS","FHIR")));
  store.mappingAction(actor(CHECKER,"m35:mapping_validate"),key(),map,"validate",new Version(1,null));
  store.mappingAction(actor(APPROVER,"m35:mapping_approve"),key(),map,"approve",new Version(2,null));
  return map;
 }
 /** Quarantined message with an approved replay awaiting delivery. */
 private UUID[] approvedReplay(String partnerCode,String adapter,UUID mapping){
  UUID partner=enabledPartner(partnerCode);
  registerEvent("LAB_RESULT","INBOUND",mapping,adapter);
  UUID source=key();String digest="d".repeat(64);
  UUID att=proof(partnerCode,"SOURCE_MESSAGE",source,digest);
  UUID message=id(store.ingest(actor(CREATOR,"m35:message_ingest"),key(),
   new Ingest(partner,source,"LAB_RESULT",digest,att)));
  UUID replay=id(store.replay(actor(CREATOR,"m35:replay_request"),key(),new Replay(message,"TRANSIENT_FAILURE")));
  store.reviewReplay(actor(CHECKER,"m35:replay_review"),key(),replay,new Decision(1,true));
  return new UUID[]{message,replay};
 }
 private static OutboundAdapter adapter(String code,java.util.function.Supplier<OutboundAdapter.Result> f){
  return new OutboundAdapter(){public String code(){return code;}
   public Result send(Request r){return f.get();}};
 }
 private UUID proof(String partner,String type,UUID externalEvent,String hash){
  UUID p=key();
  admin.update("INSERT INTO medicuria_integration.partner_proofs(proof_id,cell_id,facility_id,"+
   "partner_code,proof_type,source_event_id,source_payload_sha256,source_event_type,"+
   "external_actor,issuer,valid_from,valid_until) VALUES(?,?,?,?,?,?,?,?,?,?,"+
   "clock_timestamp()-interval '2 minutes',clock_timestamp()+interval '2 hours')",
   p,CELL,FAC,partner,type,externalEvent,hash,
   "SOURCE_MESSAGE".equals(type)?"LAB_RESULT":null,ISSUER,"synthetic-kyb-authority");
  return p;
 }
 private UUID enabledPartner(String code){
  UUID id=id(store.partner(actor(CREATOR,"m35:partner_create"),key(),new Partner(code,"HOSPITAL")));
  UUID att=proof(code,"PARTNER_KYB",null,null);
  store.partnerAction(actor(CHECKER,"m35:partner_verify"),key(),id,"verify",new Version(1,att));
  var result=store.partnerAction(actor(APPROVER,"m35:partner_enable"),key(),id,"enable",new Version(2,null));
  assertEquals("ENABLED",body(result).get("status"));
  return id;
 }
 @Test void aPartnerTypeAddedByTheHospitalCanBeSaved(){
  // the shipped types stay in the list: other tests of this facility use them
  var types=java.util.stream.Stream.of("HOSPITAL","LABORATORY","PAYER","GOVERNMENT","VENDOR","INSURER_POOL")
   .map(c->java.util.Map.of("code",c,"en",c,"fr",c)).toList();
  assertEquals(200,store.changeSetting(actor(CREATOR,"m35:configure"),key(),"partner_types",
   new IntegrationStore.SettingChange(types,0L,"Hospital catalogue")).status());
  assertEquals(201,store.partner(actor(CREATOR,"m35:partner_create"),key(),new Partner("POOL_ONE","INSURER_POOL")).status());
 }
 @Test void partnerKYBMakerCheckerAndDbImmutableStates(){
  UUID id=id(store.partner(actor(CREATOR,"m35:partner_create"),key(),new Partner("CLINIC_A","HOSPITAL")));
  assertEquals("proof_unavailable",assertThrows(Problem.class,()->
   store.partnerAction(actor(CHECKER,"m35:partner_verify"),key(),id,"verify",
    new Version(1,key()))).code);
  UUID att=proof("CLINIC_A","PARTNER_KYB",null,null);
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->
   store.partnerAction(actor(CREATOR,"m35:partner_verify"),key(),id,"verify",
    new Version(1,att))).code);
  store.partnerAction(actor(CHECKER,"m35:partner_verify"),key(),id,"verify",new Version(1,att));
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->
   store.partnerAction(actor(CHECKER,"m35:partner_enable"),key(),id,"enable",
    new Version(2,null))).code);
  store.partnerAction(actor(APPROVER,"m35:partner_enable"),key(),id,"enable",new Version(2,null));
  // A suspended partner is enabled again with the same right and by the same rule.
  store.partnerAction(actor(CHECKER,"m35:partner_suspend"),key(),id,"suspend",new Version(3,null));
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->
   store.partnerAction(actor(CHECKER,"m35:partner_enable"),key(),id,"enable",new Version(4,null))).code);
  assertEquals("permission_denied",assertThrows(Problem.class,()->
   store.partnerAction(actor(APPROVER,"m35:partner_suspend"),key(),id,"enable",new Version(4,null))).code);
  assertEquals("ENABLED",body(store.partnerAction(actor(APPROVER,"m35:partner_enable"),key(),id,"enable",new Version(4,null))).get("status"));
  assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_integration.partners SET partner_code='IMPERSONATOR' WHERE id=?",id));
  assertThrows(DataAccessException.class,()->admin.update(
   "DELETE FROM medicuria_integration.audit_events"));
  assertEquals(17,admin.queryForObject("SELECT count(*) FROM pg_class c JOIN pg_namespace n "+
   "ON n.oid=c.relnamespace WHERE n.nspname='medicuria_integration' AND c.relkind='r' "+
   "AND c.relrowsecurity AND c.relforcerowsecurity",Integer.class));
 }
 @Test void apiAndAppsCannotIssueSecretsOrBypassIndependentApproval(){
  UUID partner=enabledPartner("CLINIC_B");
  UUID product=id(store.product(actor(CREATOR,"m35:api_create"),key(),
   new ApiProduct("FHIR_R4","V1","a".repeat(64))));
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->
   store.publish(actor(CREATOR,"m35:api_publish"),key(),product,new Version(1,null))).code);
  store.publish(actor(CHECKER,"m35:api_publish"),key(),product,new Version(1,null));
  UUID app=id(store.application(actor(CREATOR,"m35:app_request"),key(),
   new DeveloperApp(partner,product,"EHR_CONNECTOR")));
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->
   store.appAction(actor(CREATOR,"m35:app_review"),key(),app,"approve",new Version(1,null))).code);
  var approved=store.appAction(actor(CHECKER,"m35:app_review"),key(),app,"approve",new Version(1,null));
  assertEquals("APPROVED",body(approved).get("status"));
  assertEquals("NOT_ISSUED",admin.queryForObject(
   "SELECT credential_status FROM medicuria_integration.developer_apps WHERE id=?",String.class,app));
  assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_integration.developer_apps SET credential_status='ISSUED' WHERE id=?",app));
 }
 @Test void mappingsRequireTwoIndependentReviews(){
  UUID map=id(store.mapping(actor(CREATOR,"m35:mapping_create"),key(),
   new Mapping("LAB_LIS_HL7","V1","b".repeat(64),"LIS","FHIR")));
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->
   store.mappingAction(actor(CREATOR,"m35:mapping_validate"),key(),map,"validate",
    new Version(1,null))).code);
  store.mappingAction(actor(CHECKER,"m35:mapping_validate"),key(),map,"validate",new Version(1,null));
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->
   store.mappingAction(actor(CHECKER,"m35:mapping_approve"),key(),map,"approve",
    new Version(2,null))).code);
  var accepted=store.mappingAction(actor(APPROVER,"m35:mapping_approve"),key(),map,"approve",
   new Version(2,null));
  assertEquals("APPROVED",body(accepted).get("status"));
  assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_integration.mapping_versions SET contract_sha256=repeat('f',64) WHERE id=?",map));
 }
 @Test void signedMessageQuarantineAndReplayApprovalNeverDispatch(){
  UUID partner=enabledPartner("LAB_X");
  UUID source=key();String digest="a".repeat(64);
  UUID att=proof("LAB_X","SOURCE_MESSAGE",source,digest);
  registerEvent("LAB_RESULT","INBOUND",null,null);
  assertEquals("proof_unavailable",assertThrows(Problem.class,()->
   store.ingest(actor(CREATOR,"m35:message_ingest"),key(),
    new Ingest(partner,source,"FORGED_EVENT",digest,att))).code);
  var created=store.ingest(actor(CREATOR,"m35:message_ingest"),key(),
   new Ingest(partner,source,"LAB_RESULT",digest,att));
  UUID message=id(created);
  assertEquals("QUARANTINED",body(created).get("status"));
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->
   store.reviewMessage(actor(CREATOR,"m35:message_review"),key(),message,
    new Version(1,null))).code);
  UUID replay=id(store.replay(actor(CREATOR,"m35:replay_request"),key(),
   new Replay(message,"TRANSIENT_FAILURE")));
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->
   store.reviewReplay(actor(CREATOR,"m35:replay_review"),key(),replay,
    new Decision(1,true))).code);
  // The database refuses it too, even for a write that skips the Java check.
  assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_integration.replay_requests SET reviewed_by=requested_by,reviewed_at=clock_timestamp() WHERE id=?",replay));
  var review=store.reviewReplay(actor(CHECKER,"m35:replay_review"),key(),replay,
    new Decision(1,true));
  assertEquals(Boolean.FALSE,body(review).get("dispatched"));
  assertEquals(Boolean.FALSE,body(review).get("credentialsIssued"));
  var accepted=store.reviewMessage(actor(CHECKER,"m35:message_review"),key(),message,
    new Version(1,null));
  assertEquals("ACCEPTED",body(accepted).get("status"));
  assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_integration.messages SET payload_sha256=repeat('f',64) WHERE id=?",message));
 }
 @Test void scopeAndIdempotentCommandEnvelope(){
  var a=actor(CREATOR,"m35:partner_create");
  UUID requestKey=key();
  var body=new Partner("INSURANCE_B","PAYER");
  var first=store.partner(a,requestKey,body);
  var replay=store.partner(a,requestKey,body);
  assertEquals(id(first),id(replay));
  assertEquals("idempotency_collision",assertThrows(Problem.class,()->
   store.partner(a,requestKey,new Partner("OTHER","PAYER"))).code);
  var outsider=new Actor(CREATOR,CELL,key(),Set.of("m35:read"));
  assertTrue(store.list(outsider,"partners",50).isEmpty());
  assertEquals(0,new JdbcTemplate(ds("medicuria_integration_runtime","m35-ci-only"))
   .queryForObject("SELECT count(*) FROM medicuria_integration.partners",Integer.class));
  assertFalse(admin.queryForObject("SELECT has_table_privilege("+
   "'medicuria_integration_runtime','medicuria_integration.partner_proofs','INSERT')",Boolean.class));
 }

 @Test void unregisteredOrInactiveEventTypeIsRejectedByJavaAndDatabase(){
  UUID partner=enabledPartner("LAB_R");
  UUID source=key();String digest="e".repeat(64);
  UUID att=proof("LAB_R","SOURCE_MESSAGE",source,digest);
  assertEquals("event_type_not_registered",assertThrows(Problem.class,()->
   store.ingest(actor(CREATOR,"m35:message_ingest"),key(),
    new Ingest(partner,source,"LAB_RESULT",digest,att))).code);
  UUID draft=id(store.eventType(actor(CREATOR,"m35:event_type_create"),key(),
   new EventType("LAB_RESULT","INBOUND",null,null)));
  assertEquals("event_type_not_registered",assertThrows(Problem.class,()->
   store.ingest(actor(CREATOR,"m35:message_ingest"),key(),
    new Ingest(partner,source,"LAB_RESULT",digest,att))).code);
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->
   store.eventTypeAction(actor(CREATOR,"m35:event_type_activate"),key(),draft,"activate",
    new Version(1,null))).code);
  // Java bypassed: the PostgreSQL admission trigger still refuses the unregistered type.
  var ex=assertThrows(DataAccessException.class,()->admin.update(
   "INSERT INTO medicuria_integration.messages(id,cell_id,facility_id,partner_id,external_event_id,"+
   "event_type,payload_sha256,source_proof_id,received_by) VALUES(?,?,?,?,?,'LAB_RESULT',?,?,?)",
   key(),CELL,FAC,partner,source,digest,att,CREATOR));
  assertTrue(ex.getMessage().contains("m35_event_type_not_registered"));
  store.eventTypeAction(actor(CHECKER,"m35:event_type_activate"),key(),draft,"activate",new Version(1,null));
  assertEquals("QUARANTINED",body(store.ingest(actor(CREATOR,"m35:message_ingest"),key(),
   new Ingest(partner,source,"LAB_RESULT",digest,att))).get("status"));
  store.eventTypeAction(actor(CHECKER,"m35:event_type_activate"),key(),draft,"retire",new Version(2,null));
  assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_integration.event_types SET event_type='OTHER' WHERE id=?",draft));
 }
 @Test void eventTypeActivationRequiresApprovedMapping(){
  UUID draftMap=id(store.mapping(actor(CREATOR,"m35:mapping_create"),key(),
   new Mapping("LAB_MAP","V1","c".repeat(64),"LIS","FHIR")));
  UUID ev=id(store.eventType(actor(CREATOR,"m35:event_type_create"),key(),
   new EventType("LAB_RESULT","INBOUND",draftMap,null)));
  assertEquals("mapping_not_approved",assertThrows(Problem.class,()->
   store.eventTypeAction(actor(CHECKER,"m35:event_type_activate"),key(),ev,"activate",
    new Version(1,null))).code);
  var ex=assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_integration.event_types SET status='ACTIVE',version=2,activated_by=? WHERE id=?",CHECKER,ev));
  assertTrue(ex.getMessage().contains("m35_mapping_not_approved"));
  UUID ok=approvedMapping("LAB_MAP2");
  UUID ev2=id(store.eventType(actor(CREATOR,"m35:event_type_create"),key(),
   new EventType("LAB_ORDER","INBOUND",ok,null)));
  assertEquals("ACTIVE",body(store.eventTypeAction(actor(CHECKER,"m35:event_type_activate"),key(),ev2,
   "activate",new Version(1,null))).get("status"));
 }
 @Test void unconfiguredAdapterFailsClosedAndDeadLettersAfterThreeAttempts(){
  UUID[] ids=approvedReplay("LAB_D",null,null);
  var op=actor(CHECKER,"m35:replay_dispatch");
  for(int i=1;i<=3;i++){
   var r=body(store.dispatch(op,key(),new Dispatch(ids[1])));
   assertEquals("NOT_CONFIGURED",r.get("status"));
   assertEquals(i,r.get("attemptNo"));
   assertEquals(i==3,r.get("deadLettered"));
  }
  assertEquals("delivery_not_allowed",assertThrows(Problem.class,()->
   store.dispatch(op,key(),new Dispatch(ids[1]))).code);
  assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_integration.delivery_attempts "+
   "WHERE outcome='DELIVERED'",Integer.class));
  UUID letter=UUID.fromString(admin.queryForObject(
   "SELECT id::text FROM medicuria_integration.dead_letters WHERE replay_id=?",String.class,ids[1]));
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->
   store.resolveDeadLetter(actor(CHECKER,"m35:dead_letter_resolve"),key(),letter,
    new DeadLetterDecision(1,"DISCARDED"))).code);
  assertEquals("invalid_resolution",assertThrows(Problem.class,()->
   store.resolveDeadLetter(actor(APPROVER,"m35:dead_letter_resolve"),key(),letter,
    new DeadLetterDecision(1,"DELETE"))).code);
  assertEquals("RESOLVED",body(store.resolveDeadLetter(actor(APPROVER,"m35:dead_letter_resolve"),key(),
   letter,new DeadLetterDecision(1,"REPLAY_RECOMMENDED"))).get("status"));
  assertEquals("permission_denied",assertThrows(Problem.class,()->
   store.dispatch(actor(CHECKER,"m35:read"),key(),new Dispatch(ids[1]))).code);
  assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_integration.delivery_attempts SET outcome='DELIVERED'"));
  assertThrows(DataAccessException.class,()->admin.update(
   "DELETE FROM medicuria_integration.dead_letters"));
 }
 @Test void aMessageAlreadyAskedForIsNotAskedForTwice(){
  UUID[] ids=approvedReplay("LAB_TWICE",null,null);
  var asker=actor(CREATOR,"m35:replay_request");
  assertEquals("replay_already_asked",refused(()->store.replay(asker,key(),new Replay(ids[0],"OPERATOR_RETRY"))));
  // A second request made before this rule cannot be approved beside the first one.
  UUID old=key();
  admin.update("INSERT INTO medicuria_integration.replay_requests(id,cell_id,facility_id,message_id,reason_code,requested_by) VALUES(?,?,?,?,?,?)",
   old,CELL,FAC,ids[0],"OPERATOR_RETRY",CREATOR);
  assertEquals("replay_already_asked",refused(()->store.reviewReplay(actor(CHECKER,"m35:replay_review"),key(),old,new Decision(1,true))));
  store.reviewReplay(actor(CHECKER,"m35:replay_review"),key(),old,new Decision(1,false));
  // Three failed attempts and the advice to send again free the message.
  for(int i=0;i<3;i++)store.dispatch(actor(CHECKER,"m35:replay_dispatch"),key(),new Dispatch(ids[1]));
  UUID letter=UUID.fromString(admin.queryForObject("SELECT id::text FROM medicuria_integration.dead_letters WHERE replay_id=?",String.class,ids[1]));
  store.resolveDeadLetter(actor(APPROVER,"m35:dead_letter_resolve"),key(),letter,new DeadLetterDecision(1,"REPLAY_RECOMMENDED"));
  assertEquals("REQUESTED",body(store.replay(asker,key(),new Replay(ids[0],"OPERATOR_RETRY"))).get("status"));
 }
 /** The partner was suspended until the deadline: nothing was sent, so the message may be asked for and planned again, and is sent once. */
 @Test void aMessageWhosePlannedTriesRanOutOfTimeCanBeAskedForAgain(){
  var calls=new int[1];
  scheduled(List.of(adapter("AGAIN_ADAPTER",()->{calls[0]++;
   return new OutboundAdapter.Result(OutboundAdapter.Outcome.DELIVERED,"ACK:7",null);})));
  UUID[] ids=approvedReplay("LAB_AGAIN","AGAIN_ADAPTER",null);
  var asker=actor(CREATOR,"m35:replay_request");var op=actor(CHECKER,"m35:replay_dispatch");
  schedule(ids[1],60L);
  assertEquals("replay_already_asked",refused(()->store.replay(asker,key(),new Replay(ids[0],"OPERATOR_RETRY"))));
  clock.advance(61);
  assertEquals("EXPIRED",results(store.runDue(worker(W1),null)).get(0).get("result"));
  assertEquals("delivery_not_allowed",refused(()->store.schedule(op,key(),new ScheduleRequest(ids[1],null))));
  UUID next=id(store.replay(asker,key(),new Replay(ids[0],"OPERATOR_RETRY")));
  // The earlier request can no longer send beside the new one, and a third is refused.
  assertEquals("replay_already_asked",refused(()->store.dispatch(op,key(),new Dispatch(ids[1]))));
  assertEquals("replay_already_asked",refused(()->store.replay(asker,key(),new Replay(ids[0],"OPERATOR_RETRY"))));
  store.reviewReplay(actor(CHECKER,"m35:replay_review"),key(),next,new Decision(1,true));
  assertEquals("replay_already_asked",refused(()->store.dispatch(op,key(),new Dispatch(ids[1]))));
  schedule(next,null);
  assertEquals("COMPLETED",results(store.runDue(worker(W1),null)).get(0).get("result"));
  assertEquals(1,calls[0]);
  assertEquals("replay_already_asked",refused(()->store.dispatch(op,key(),new Dispatch(ids[1]))));
 }
 /** Trying the earlier request by hand after its time ran out makes it count again: no second request beside it. */
 @Test void aRequestTriedByHandAfterItsTimeRanOutCountsAgain(){
  scheduled(List.of());
  UUID[] ids=approvedReplay("LAB_HAND",null,null);
  schedule(ids[1],60L);clock.advance(61);store.runDue(worker(W1),null);
  store.dispatch(actor(CHECKER,"m35:replay_dispatch"),key(),new Dispatch(ids[1]));
  assertEquals("replay_already_asked",refused(()->store.replay(actor(CREATOR,"m35:replay_request"),key(),new Replay(ids[0],"OPERATOR_RETRY"))));
 }
 @Test void contractAdapterDeliversOnlyWithAckAndIsIdempotent(){
  var runtime=ds("medicuria_integration_runtime","m35-ci-only");
  var calls=new int[1];
  store=storeWith(runtime,List.of(adapter("TEST_PARTNER_ADAPTER",()->{
   calls[0]++;
   return calls[0]==1?new OutboundAdapter.Result(OutboundAdapter.Outcome.TRANSIENT_FAILURE,null,"PARTNER_BUSY")
    :new OutboundAdapter.Result(OutboundAdapter.Outcome.DELIVERED,"ACK:123",null);})));
  UUID[] ids=approvedReplay("LAB_E","TEST_PARTNER_ADAPTER",null);
  var op=actor(CHECKER,"m35:replay_dispatch");
  assertEquals("TRANSIENT_FAILURE",body(store.dispatch(op,key(),new Dispatch(ids[1]))).get("status"));
  UUID k=key();
  var done=store.dispatch(op,k,new Dispatch(ids[1]));
  assertEquals("DELIVERED",body(done).get("status"));
  var again=store.dispatch(op,k,new Dispatch(ids[1]));
  assertEquals(body(done).get("id"),body(again).get("id"));
  assertEquals(2,calls[0]);
  assertEquals("delivery_not_allowed",assertThrows(Problem.class,()->
   store.dispatch(op,key(),new Dispatch(ids[1]))).code);
  assertEquals(2,admin.queryForObject("SELECT count(*) FROM medicuria_integration.delivery_attempts",Integer.class));
  assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_integration.dead_letters",Integer.class));
  assertThrows(DataAccessException.class,()->admin.update(
   "INSERT INTO medicuria_integration.delivery_attempts(id,cell_id,facility_id,replay_id,message_id,attempt_no,"+
   "adapter_code,outcome,dispatched_by,error_code) VALUES(?,?,?,?,?,3,'X','NOT_CONFIGURED',?,'E1')",
   key(),CELL,FAC,ids[1],ids[0],CHECKER));
 }
 @Test void adapterWithoutAckThrowingOrPermanentFailureNeverCountsAsDelivered(){
  var runtime=ds("medicuria_integration_runtime","m35-ci-only");
  store=storeWith(runtime,List.of(adapter("NO_ACK_ADAPTER",()->
   new OutboundAdapter.Result(OutboundAdapter.Outcome.DELIVERED," ",null))));
  UUID[] ids=approvedReplay("LAB_F","NO_ACK_ADAPTER",null);
  var r=body(store.dispatch(actor(CHECKER,"m35:replay_dispatch"),key(),new Dispatch(ids[1])));
  assertEquals("PERMANENT_FAILURE",r.get("status"));
  assertEquals(Boolean.TRUE,r.get("deadLettered"));
 }
 @Test void throwingAdapterIsRecordedAsTransientFailure(){
  var runtime=ds("medicuria_integration_runtime","m35-ci-only");
  var throwing=storeWith(runtime,List.of(adapter("BOOM_ADAPTER",()->{throw new IllegalStateException("x");})));
  store=throwing;
  UUID[] ids2=approvedReplay("LAB_G","BOOM_ADAPTER",null);
  assertEquals("TRANSIENT_FAILURE",body(store.dispatch(actor(CHECKER,"m35:replay_dispatch"),key(),
   new Dispatch(ids2[1]))).get("status"));
 }
 @Test void dispatchRequiresApprovedReplayActiveMappingAndScope(){
  UUID mapping=approvedMapping("LAB_MAP3");
  UUID[] ids=approvedReplay("LAB_H",null,mapping);
  UUID partner=enabledPartner("LAB_I");
  UUID source=key();String digest="f".repeat(64);
  UUID att=proof("LAB_I","SOURCE_MESSAGE",source,digest);
  UUID message=id(store.ingest(actor(CREATOR,"m35:message_ingest"),key(),
   new Ingest(partner,source,"LAB_RESULT",digest,att)));
  UUID unreviewed=id(store.replay(actor(CREATOR,"m35:replay_request"),key(),new Replay(message,"RETRY")));
  assertEquals("delivery_not_allowed",assertThrows(Problem.class,()->
   store.dispatch(actor(CHECKER,"m35:replay_dispatch"),key(),new Dispatch(unreviewed))).code);
  var other=new Actor(CHECKER,CELL,key(),Set.of("m35:replay_dispatch"));
  assertEquals("not_found",assertThrows(Problem.class,()->
   store.dispatch(other,key(),new Dispatch(ids[1]))).code);
  assertEquals("NOT_CONFIGURED",body(store.dispatch(actor(CHECKER,"m35:replay_dispatch"),key(),
   new Dispatch(ids[1]))).get("status"));
 }

 // ---- V006 retry scheduler ----
 private static final class TestClock extends java.time.Clock{
  private final java.util.concurrent.atomic.AtomicReference<java.time.Instant> now=
   new java.util.concurrent.atomic.AtomicReference<>(java.time.Instant.now());
  void advance(long seconds){now.updateAndGet(x->x.plusSeconds(seconds));}
  public java.time.ZoneId getZone(){return java.time.ZoneOffset.UTC;}
  public java.time.Clock withZone(java.time.ZoneId z){return this;}
  public java.time.Instant instant(){return now.get();}
 }
 private final TestClock clock=new TestClock();
 private static final UUID W1=UUID.fromString("35000000-0000-4000-8000-0000000000a1");
 private static final UUID W2=UUID.fromString("35000000-0000-4000-8000-0000000000a2");
 private Actor worker(UUID id){return new Actor(id,CELL,FAC,Set.of("m35:delivery_worker"));}
 private IntegrationStore scheduled(List<OutboundAdapter> adapters){
  var rt=ds("medicuria_integration_runtime","m35-ci-only");
  store=new IntegrationStore(new JdbcTemplate(rt),JsonMapper.builder().build(),
   new DataSourceTransactionManager(rt),"medicuria_integration_runtime",adapters,clock,
   new IntegrationStore.Retry(30,900,60,3600),()->1.0);
  return store;
 }
 private UUID schedule(UUID replay,Long deadline){
  return id(store.schedule(actor(CHECKER,"m35:replay_dispatch"),key(),new ScheduleRequest(replay,deadline)));
 }
 @SuppressWarnings("unchecked")
 private List<Map<String,Object>> results(Map<String,Object> run){return (List<Map<String,Object>>)run.get("results");}
 private int attempts(UUID replay){
  return admin.queryForObject("SELECT count(*) FROM medicuria_integration.delivery_attempts WHERE replay_id=?",
   Integer.class,replay);
 }
 @Test void backoffIsExponentialCappedAndJittered(){
  var rt=ds("medicuria_integration_runtime","m35-ci-only");
  double[] j={0.0};
  var st=new IntegrationStore(new JdbcTemplate(rt),JsonMapper.builder().build(),
   new DataSourceTransactionManager(rt),"medicuria_integration_runtime",List.of(),clock,
   new IntegrationStore.Retry(30,100,60,3600),()->j[0]);
  assertEquals(15,st.backoffSeconds(1));assertEquals(30,st.backoffSeconds(2));
  j[0]=1.0;
  assertEquals(30,st.backoffSeconds(1));assertEquals(60,st.backoffSeconds(2));
  assertEquals(100,st.backoffSeconds(3));assertEquals(100,st.backoffSeconds(9));
  assertThrows(IllegalArgumentException.class,()->new IntegrationStore.Retry(30,10,60,3600));
  assertThrows(IllegalArgumentException.class,()->new IntegrationStore.Retry(30,100,60,86401));
 }
 @Test void transientFailuresRetryWithBackoffUntilDelivered(){
  var calls=new int[1];
  scheduled(List.of(adapter("RETRY_ADAPTER",()->++calls[0]<3
   ?new OutboundAdapter.Result(OutboundAdapter.Outcome.TRANSIENT_FAILURE,null,"PARTNER_BUSY")
   :new OutboundAdapter.Result(OutboundAdapter.Outcome.DELIVERED,"ACK:9",null))));
  UUID[] ids=approvedReplay("LAB_R1","RETRY_ADAPTER",null);
  schedule(ids[1],null);
  var w=worker(W1);
  var r1=results(store.runDue(w,new RunRequest(5))).get(0);
  assertEquals("PENDING",r1.get("result"));assertEquals(1,r1.get("attemptNo"));
  assertEquals(0,store.runDue(w,null).get("claimed"));
  clock.advance(29);
  assertEquals(0,store.runDue(w,null).get("claimed"));
  clock.advance(2);
  assertEquals("PENDING",results(store.runDue(w,null)).get(0).get("result"));
  clock.advance(59);
  assertEquals(0,store.runDue(w,null).get("claimed"));
  clock.advance(2);
  var r3=results(store.runDue(w,null)).get(0);
  assertEquals("COMPLETED",r3.get("result"));assertEquals(3,calls[0]);assertEquals(3,attempts(ids[1]));
  assertEquals(0,store.runDue(w,null).get("claimed"));
  assertEquals("COMPLETED",admin.queryForObject(
   "SELECT status FROM medicuria_integration.delivery_schedules WHERE replay_id=?",String.class,ids[1]));
  assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_integration.dead_letters",Integer.class));
 }
 @Test void exhaustionDeadLettersAtCapThreeAndBlocksManualDispatch(){
  scheduled(List.of(adapter("DOWN_ADAPTER",()->
   new OutboundAdapter.Result(OutboundAdapter.Outcome.TRANSIENT_FAILURE,null,"PARTNER_DOWN"))));
  UUID[] ids=approvedReplay("LAB_R2","DOWN_ADAPTER",null);
  schedule(ids[1],null);
  var w=worker(W1);
  String last=null;
  for(int i=0;i<3;i++){last=(String)results(store.runDue(w,null)).get(0).get("result");clock.advance(120);}
  assertEquals("DEAD_LETTERED",last);
  assertEquals(3,attempts(ids[1]));
  assertEquals(3,admin.queryForObject("SELECT attempt_count FROM medicuria_integration.dead_letters",Integer.class));
  clock.advance(3000);
  assertEquals(0,store.runDue(w,null).get("claimed"));
  assertEquals(3,attempts(ids[1]));
  assertEquals("delivery_not_allowed",assertThrows(Problem.class,()->
   store.dispatch(actor(CHECKER,"m35:replay_dispatch"),key(),new Dispatch(ids[1]))).code);
 }
 /** The hospital chose five tries: the message stops at the fifth, not at the third. */
 @Test void theNumberOfTriesIsASetting(){
  var cfg=new Actor(CHECKER,CELL,FAC,Set.of("m35:read","m35:configure"));
  assertEquals("invalid_setting_value",refused(()->store.changeSetting(cfg,key(),"delivery_max_attempts",set(13,0))));
  store.changeSetting(cfg,key(),"delivery_max_attempts",set(5,0));
  try{
   UUID[] ids=approvedReplay("LAB_FIVE",null,null);
   for(int i=1;i<=5;i++)assertEquals(i==5,body(store.dispatch(actor(CHECKER,"m35:replay_dispatch"),key(),new Dispatch(ids[1]))).get("deadLettered"));
   assertEquals("delivery_not_allowed",refused(()->store.dispatch(actor(CHECKER,"m35:replay_dispatch"),key(),new Dispatch(ids[1]))));
  }finally{store.changeSetting(cfg,key(),"delivery_max_attempts",set(3,1));}
 }
 @Test void deadlineStopsRetriesAndDeadLettersWithDeadlineReason(){
  scheduled(List.of(adapter("DOWN2_ADAPTER",()->
   new OutboundAdapter.Result(OutboundAdapter.Outcome.TRANSIENT_FAILURE,null,"PARTNER_DOWN"))));
  UUID[] ids=approvedReplay("LAB_R3","DOWN2_ADAPTER",null);
  schedule(ids[1],70L);
  var w=worker(W1);
  assertEquals("PENDING",results(store.runDue(w,null)).get(0).get("result"));
  clock.advance(31);
  assertEquals("DEAD_LETTERED",results(store.runDue(w,null)).get(0).get("result"));
  assertEquals(2,attempts(ids[1]));
  assertEquals("DEADLINE_EXCEEDED",admin.queryForObject(
   "SELECT reason_code FROM medicuria_integration.dead_letters",String.class));
  assertEquals(2,admin.queryForObject("SELECT attempt_count FROM medicuria_integration.dead_letters",Integer.class));
 }
 @Test void deadlineBeforeFirstAttemptExpiresWithoutDispatch(){
  var calls=new int[1];
  scheduled(List.of(adapter("NEVER_ADAPTER",()->{calls[0]++;
   return new OutboundAdapter.Result(OutboundAdapter.Outcome.DELIVERED,"A1",null);})));
  UUID[] ids=approvedReplay("LAB_R4","NEVER_ADAPTER",null);
  schedule(ids[1],10L);
  clock.advance(20);
  assertEquals("EXPIRED",results(store.runDue(worker(W1),null)).get(0).get("result"));
  assertEquals(0,calls[0]);assertEquals(0,attempts(ids[1]));
  assertEquals("invalid_deadline",assertThrows(Problem.class,()->
   store.schedule(actor(CHECKER,"m35:replay_dispatch"),key(),new ScheduleRequest(ids[1],86401L))).code);
 }
 @Test void blockedPreconditionsFailClosedWithoutConsumingAnAttempt(){
  var calls=new int[1];
  scheduled(List.of(adapter("BLK_ADAPTER",()->{calls[0]++;
   return new OutboundAdapter.Result(OutboundAdapter.Outcome.DELIVERED,"A2",null);})));
  UUID[] ids=approvedReplay("LAB_R5","BLK_ADAPTER",null);
  schedule(ids[1],3000L);
  UUID reg=UUID.fromString(admin.queryForObject("SELECT id::text FROM medicuria_integration.event_types",String.class));
  store.eventTypeAction(actor(CHECKER,"m35:event_type_activate"),key(),reg,"retire",new Version(2,null));
  var r=results(store.runDue(worker(W1),null)).get(0);
  assertEquals("BLOCKED",r.get("result"));assertEquals(0,calls[0]);assertEquals(0,attempts(ids[1]));
 }
 @Test void staleLeaseHolderCannotRecordAndCrashedClaimIsTakenOver(){
  var calls=new int[1];
  scheduled(List.of(adapter("LEASE_ADAPTER",()->{calls[0]++;
   return new OutboundAdapter.Result(OutboundAdapter.Outcome.DELIVERED,"A"+calls[0],null);})));
  UUID[] ids=approvedReplay("LAB_R6","LEASE_ADAPTER",null);
  schedule(ids[1],null);
  var c1=store.claimDue(worker(W1),5);
  assertEquals(1,c1.size());
  assertEquals(0,store.claimDue(worker(W2),5).size());
  clock.advance(61);
  var c2=store.claimDue(worker(W2),5);
  assertEquals(1,c2.size());assertEquals(c1.get(0).fence()+1,c2.get(0).fence());
  assertEquals("LEASE_LOST",store.process(worker(W1),c1.get(0),UUID.randomUUID()).get("result"));
  assertEquals(0,calls[0]);assertEquals(0,attempts(ids[1]));
  assertEquals("COMPLETED",store.process(worker(W2),c2.get(0),UUID.randomUUID()).get("result"));
  assertEquals(1,attempts(ids[1]));
 }
 @Test void leaseStolenDuringAdapterCallDiscardsTheLateResult(){
  var first=new boolean[]{true};
  scheduled(List.of(adapter("SLOW_ADAPTER",()->{
   if(first[0]){
    first[0]=false;
    clock.advance(61);
    store.claimDue(worker(W2),5);
   }
   return new OutboundAdapter.Result(OutboundAdapter.Outcome.DELIVERED,"ACK:SLOW",null);})));
  UUID[] ids=approvedReplay("LAB_R7","SLOW_ADAPTER",null);
  schedule(ids[1],null);
  var r=results(store.runDue(worker(W1),null)).get(0);
  assertEquals("LEASE_LOST",r.get("result"));
  assertEquals(0,attempts(ids[1]));
  assertEquals(2,admin.queryForObject("SELECT fence FROM medicuria_integration.delivery_schedules",Integer.class));
 }
 @Test void twoConcurrentWorkersDispatchAScheduleExactlyOnce() throws Exception{
  var entered=new java.util.concurrent.CountDownLatch(1);
  var release=new java.util.concurrent.CountDownLatch(1);
  var calls=new java.util.concurrent.atomic.AtomicInteger();
  scheduled(List.of(adapter("CONC_ADAPTER",()->{
   calls.incrementAndGet();entered.countDown();
   try{release.await(20,java.util.concurrent.TimeUnit.SECONDS);}catch(InterruptedException e){}
   return new OutboundAdapter.Result(OutboundAdapter.Outcome.DELIVERED,"ACK:C",null);})));
  UUID[] ids=approvedReplay("LAB_R8","CONC_ADAPTER",null);
  schedule(ids[1],null);
  var pool=java.util.concurrent.Executors.newFixedThreadPool(2);
  try{
   var f1=pool.submit(()->store.runDue(worker(W1),null));
   assertTrue(entered.await(20,java.util.concurrent.TimeUnit.SECONDS));
   var second=pool.submit(()->store.runDue(worker(W2),null)).get(20,java.util.concurrent.TimeUnit.SECONDS);
   assertEquals(0,second.get("claimed"));
   release.countDown();
   assertEquals("COMPLETED",results(f1.get(20,java.util.concurrent.TimeUnit.SECONDS)).get(0).get("result"));
  }finally{pool.shutdownNow();}
  assertEquals(1,calls.get());assertEquals(1,attempts(ids[1]));
 }
 @Test void scheduleGuardsPermissionsAndScope(){
  scheduled(List.of());
  UUID[] ids=approvedReplay("LAB_R9","NONE_ADAPTER",null);
  UUID sched=schedule(ids[1],null);
  assertEquals("delivery_not_allowed",assertThrows(Problem.class,()->schedule(ids[1],null)).code);
  assertEquals("delivery_not_allowed",assertThrows(Problem.class,()->
   store.dispatch(actor(CHECKER,"m35:replay_dispatch"),key(),new Dispatch(ids[1]))).code);
  assertEquals("permission_denied",assertThrows(Problem.class,()->
   store.runDue(actor(CHECKER,"m35:replay_dispatch"),null)).code);
  assertEquals("permission_denied",assertThrows(Problem.class,()->
   store.schedule(worker(W1),key(),new ScheduleRequest(ids[1],null))).code);
  assertEquals("invalid_limit",assertThrows(Problem.class,()->store.runDue(worker(W1),new RunRequest(51))).code);
  assertEquals(0,store.runDue(new Actor(W1,CELL,key(),Set.of("m35:delivery_worker")),null).get("claimed"));
  assertEquals(1,store.list(actor(CHECKER,"m35:read"),"delivery_schedules",10).size());
  assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_integration.delivery_schedules SET fence=fence+2,version=version+1"));
  assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_integration.delivery_schedules SET status='COMPLETED',version=version+1"));
  assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_integration.delivery_schedules SET deadline_at=deadline_at+interval '1 hour',version=version+1"));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_integration.delivery_schedules"));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_integration.delivery_schedules WHERE id=?",
   Integer.class,sched));
 }
 @Test void mappingDigestAndSchemaVersionAreValidatedAtTheBoundary(){
  var a=actor(CREATOR,"m35:mapping_create");
  assertEquals("invalid_sha256",assertThrows(Problem.class,()->store.mapping(a,key(),
   new Mapping("MAPX","V1","ABC","LIS","FHIR"))).code);
  assertEquals("invalid_mapping_version",assertThrows(Problem.class,()->store.mapping(a,key(),
   new Mapping("MAPX","v 1","c".repeat(64),"LIS","FHIR"))).code);
  assertEquals("invalid_sha256",assertThrows(Problem.class,()->store.ingest(
   actor(CREATOR,"m35:message_ingest"),key(),new Ingest(key(),key(),"LAB_RESULT","xyz",key()))).code);
 }
 @SuppressWarnings("unchecked") private static Map<String,Object> setting(Map<String,Object> view,String key){
  return ((List<Map<String,Object>>)view.get("settings")).stream().filter(x->key.equals(x.get("key"))).findFirst().orElseThrow();
 }
 private String refused(Runnable r){return assertThrows(Problem.class,r::run).code;}
 private static IntegrationStore.SettingChange set(Object v,long version){return new IntegrationStore.SettingChange(v,version,"Hospital decision");}
 @Test void facilitySettingsChangeRetriesDeadlineAndPartnerTypesForThisHospitalOnly(){
  var cfg=new Actor(CHECKER,CELL,FAC,Set.of("m35:read","m35:configure"));
  scheduled(List.of(adapter("SET_ADAPTER",()->new OutboundAdapter.Result(OutboundAdapter.Outcome.TRANSIENT_FAILURE,null,"PARTNER_BUSY"))));
  assertEquals(30L,((Number)setting(store.settings(cfg),"retry_base_seconds").get("value")).longValue());
  assertEquals("permission_denied",refused(()->store.changeSetting(actor(CHECKER,"m35:read"),key(),"retry_base_seconds",set(60,0))));
  assertEquals("invalid_setting_value",refused(()->store.changeSetting(cfg,key(),"retry_base_seconds",set(0,0))));
  assertEquals("setting_order_invalid",refused(()->store.changeSetting(cfg,key(),"retry_base_seconds",set(3600,0))));
  assertEquals("not_found",refused(()->store.changeSetting(cfg,key(),"max_attempts",set(9,0))));
  UUID cmd=key();store.changeSetting(cfg,cmd,"retry_base_seconds",set(90,0));
  assertEquals(1L,((Number)setting(body(store.changeSetting(cfg,cmd,"retry_base_seconds",set(90,0))),"retry_base_seconds").get("version")).longValue());
  assertEquals("stale_version",refused(()->store.changeSetting(cfg,key(),"retry_base_seconds",set(95,0))));
  store.changeSetting(cfg,key(),"default_deadline_seconds",set(600,0));
  UUID[] ids=approvedReplay("LAB_SET","SET_ADAPTER",null);schedule(ids[1],null);
  assertEquals(600L,admin.queryForObject("SELECT round(extract(epoch FROM deadline_at-created_at))::bigint FROM medicuria_integration.delivery_schedules",Long.class));
  var w=worker(W1);store.runDue(w,null);
  clock.advance(89);assertEquals(0,store.runDue(w,null).get("claimed"));
  clock.advance(2);assertEquals(1,store.runDue(w,null).get("claimed"));
  var maker=actor(CREATOR,"m35:partner_create");
  assertThrows(Problem.class,()->store.partner(maker,key(),new Partner("NGO_A","NGO")));
  store.changeSetting(cfg,key(),"partner_types",set(List.of(Map.of("code","NGO","en","Charity","fr","ONG")),0));
  store.partner(maker,key(),new Partner("NGO_A","NGO"));
  assertThrows(Problem.class,()->store.partner(maker,key(),new Partner("VENDOR_A","VENDOR")));
  var elsewhere=new Actor(CHECKER,CELL,UUID.randomUUID(),Set.of("m35:read"));
  assertEquals(30L,((Number)setting(store.settings(elsewhere),"retry_base_seconds").get("value")).longValue());
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin.update("DELETE FROM medicuria_integration.facility_setting_history"));
 }
 /** V405: one person does both steps only after two people switched the rule off; the access of an application never follows this choice. */
 @Test void onePersonDecidesOnlyAfterTwoPeopleSwitchedTheRuleOff(){
  var one=actor(CREATOR,"m35:configure");var other=actor(CHECKER,"m35:configure");
  UUID map=id(store.mapping(actor(CREATOR,"m35:mapping_create"),key(),new Mapping("ALONE_MAP","V1","c".repeat(64),"LIS","FHIR")));
  assertEquals("independent_checker_required",refused(()->store.mappingAction(actor(CREATOR,"m35:mapping_validate"),key(),map,"validate",new Version(1,null))));
  assertEquals(202,store.changeSetting(one,key(),"mapping_needs_second_person",set(0,0)).status());
  assertEquals("second_person_required",refused(()->store.changeSetting(one,key(),"mapping_needs_second_person",set(0,0))));
  assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_integration.facility_settings WHERE setting_key='mapping_needs_second_person'",Integer.class));
  assertEquals(200,store.changeSetting(other,key(),"mapping_needs_second_person",set(0,0)).status());
  store.mappingAction(actor(CREATOR,"m35:mapping_validate"),key(),map,"validate",new Version(1,null));
  store.mappingAction(actor(CREATOR,"m35:mapping_approve"),key(),map,"approve",new Version(2,null));
  assertEquals(2,admin.queryForObject("SELECT count(*) FROM medicuria_integration.audit_events WHERE action LIKE '%WITHOUT_SECOND_PERSON'",Integer.class));
  // The other rules stay on, and the database reads the setting, never the writer's stamp.
  UUID partner=id(store.partner(actor(CREATOR,"m35:partner_create"),key(),new Partner("ALONE_A","HOSPITAL")));
  UUID att=proof("ALONE_A","PARTNER_KYB",null,null);
  assertEquals("independent_checker_required",refused(()->store.partnerAction(actor(CREATOR,"m35:partner_verify"),key(),partner,"verify",new Version(1,att))));
 }
 /** The change history says who changed a setting, from which value to which and why, and never shows the changes of another hospital. */
 @Test @SuppressWarnings("unchecked") void settingHistoryTellsWhoChangedWhatInThisHospitalOnly(){
  // One data source for both: the store opens the transaction and names the hospital in it, the history reads on the same connection.
  var runtime=ds("medicuria_integration_runtime","m35-ci-only");store=storeWith(runtime,List.of());
  SettingHistory history=new SettingHistory(store,new JdbcTemplate(runtime),JsonMapper.builder().build());
  Actor manager=new Actor(CHECKER,CELL,FAC,Set.of("m35:read","m35:configure")),elsewhere=new Actor(CHECKER,CELL,key(),Set.of("m35:read"));
  store.changeSetting(manager,key(),"retry_base_seconds",new IntegrationStore.SettingChange(60,0L,"First value of the test"));
  store.changeSetting(manager,key(),"retry_base_seconds",new IntegrationStore.SettingChange(90,1L,"Second value of the test"));
  var items=(List<Map<String,Object>>)history.list(manager,null,null,null,0,50).get("items");
  assertEquals(2,items.size());
  var last=items.getFirst();
  assertEquals("retry_base_seconds",last.get("key"));assertEquals("CHANGED",last.get("step"));assertEquals(2L,((Number)last.get("version")).longValue());
  assertEquals(60L,((Number)last.get("previousValue")).longValue());assertEquals(90L,((Number)last.get("value")).longValue());
  assertEquals(manager.id().toString(),String.valueOf(last.get("actorId")));assertEquals("Second value of the test",last.get("reason"));assertNotNull(last.get("occurredAt"));
  assertNull(items.get(1).get("previousValue"),"before the first change the standard value was in force");
  var page=history.list(manager,java.time.Instant.parse("2000-01-01T00:00:00Z"),null,manager.id(),0,1);
  assertEquals(1,((List<?>)page.get("items")).size());assertEquals(1,page.get("nextOffset"));
  assertEquals(List.of(),history.list(manager,null,null,UUID.randomUUID(),0,50).get("items"),"another person changed nothing");
  assertEquals(List.of(),history.list(elsewhere,null,null,null,0,50).get("items"),"another hospital sees nothing");
 }
}
