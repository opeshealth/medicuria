package org.medicuria.operations.blood;

import java.time.Instant;
import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.medicuria.operations.WorkforceAdmission;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** V600 doctor blood requests over HTTP, the restricted runtime role and FORCE RLS. All ids are SYNTHETIC. */
final class BloodRequestPgTest {
 private final UUID cell=UUID.randomUUID(),fac=UUID.randomUUID(),otherFac=UUID.randomUUID(),authority=UUID.randomUUID();
 private final UUID doctor=UUID.randomUUID(),doctor2=UUID.randomUUID(),bank=UUID.randomUUID(),patient=UUID.randomUUID();
 private static final String U="/api/v1/operations/M15/requests";
 private static void pgOnly(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private DataSource runtime(){return new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));}
 private JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private MockMvc mvc(){
  var ds=runtime();var jdbc=new JdbcTemplate(ds);var tm=new DataSourceTransactionManager(ds);
  var store=new BloodRequestStore(jdbc,tm,JsonMapper.builder().build(),"medicuria_operations_runtime");
  return MockMvcBuilders.standaloneSetup(new BloodRequestApi(new WorkforceAdmission(jdbc,tm),store)).setControllerAdvice(new BloodErrors())
   .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver()).build();
 }
 @AfterEach void clear(){SecurityContextHolder.clearContext();}
 private void as(UUID actor,UUID facility,String...perms){
  Instant now=Instant.now();
  Jwt jwt=Jwt.withTokenValue("synthetic-jwt-verified-upstream").header("alg","RS256").subject(actor.toString()).issuedAt(now.minusSeconds(30)).expiresAt(now.plusSeconds(600))
   .claim("medicuria_cell",cell.toString()).claim("medicuria_facility",facility.toString()).claim("medicuria_permissions",List.of(perms))
   .claim("medicuria_grant_expires",now.getEpochSecond()+600).claim("medicuria_grant_revision",1L).build();
  SecurityContextHolder.getContext().setAuthentication(new JwtAuthenticationToken(jwt));
 }
 private void roster(UUID actor,UUID facility,String...perms){
  admin().update("INSERT INTO medicuria_operations.workforce_grants (cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref) "+
   "VALUES(?,?,?,1,?,true,clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 hour',clock_timestamp()+interval '2 hours',?,'signed-workforce-m15-ci') ON CONFLICT(cell_id,facility_id,actor_id) DO NOTHING",
   cell,facility,actor,perms,authority);
 }
 private static final String[] DOC={"m15:request"},BANK={"m15:read","m15:reserve"};
 private void rosterAll(){roster(doctor,fac,DOC);roster(doctor2,fac,DOC);roster(bank,fac,BANK);roster(doctor,otherFac,DOC);}
 private static String json(Map<String,Object> m){return JsonMapper.builder().build().writeValueAsString(m);}
 private Map<String,Object> body(UUID cmd){
  var m=new LinkedHashMap<String,Object>();m.put("commandId",cmd);m.put("patientRef",patient);m.put("product","PACKED_RED_CELLS");m.put("units",2);
  m.put("urgency","URGENT");m.put("haemoglobin",6.8);m.put("indication","Symptomatic anaemia, synthetic test");m.put("consentRecorded",true);return m;
 }
 private static String field(String body,String key){var m=java.util.regex.Pattern.compile("\""+key+"\":\"?([^\",}]*)").matcher(body);return m.find()?m.group(1):null;}

 @Test void doctorRequestsRetryIsIdempotentBankSeesAndAcknowledges()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();UUID cmd=UUID.randomUUID();
  as(doctor,fac,DOC);
  String first=mvc.perform(post(U).contentType("application/json").content(json(body(cmd)))).andExpect(status().isCreated())
   .andExpect(jsonPath("$.status").value("REQUESTED")).andExpect(jsonPath("$.units").value(2)).andReturn().getResponse().getContentAsString();
  String id=field(first,"requestId");
  // lost reply: the same command returns the same request, no duplicate row, event or outbox
  mvc.perform(post(U).contentType("application/json").content(json(body(cmd)))).andExpect(status().isCreated()).andExpect(jsonPath("$.requestId").value(id));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.blood_requests WHERE request_id=?::uuid",Long.class,id));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.blood_request_events WHERE request_id=?::uuid",Long.class,id));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.blood_request_outbox o JOIN medicuria_operations.blood_request_events e USING(event_id) WHERE e.request_id=?::uuid",Long.class,id));
  // same command, different content: refused
  var changed=body(cmd);changed.put("units",3);
  mvc.perform(post(U).contentType("application/json").content(json(changed))).andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("idempotency_collision"));
  // outbox carries no patient and no free text
  String payload=admin().queryForObject("SELECT string_agg(o.payload::text,' ') FROM medicuria_operations.blood_request_outbox o JOIN medicuria_operations.blood_request_events e USING(event_id) WHERE e.request_id=?::uuid",String.class,id);
  assertFalse(payload.contains(patient.toString()));assertFalse(payload.contains("anaemia"));
  // another doctor without m15:read does not see it; the blood bank does
  as(doctor2,fac,DOC);
  mvc.perform(get(U)).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
  as(bank,fac,BANK);
  mvc.perform(get(U).param("status","REQUESTED")).andExpect(status().isOk()).andExpect(jsonPath("$[0].requestId").value(id));
  // the requester cannot acknowledge their own request (no m15:reserve) and a stale version is refused
  as(doctor,fac,DOC);
  mvc.perform(post(U+"/"+id+"/decision").contentType("application/json").content(json(Map.of("commandId",UUID.randomUUID(),"expectedVersion",1,"action","ACKNOWLEDGE"))))
   .andExpect(status().isForbidden());
  as(bank,fac,BANK);
  mvc.perform(post(U+"/"+id+"/decision").contentType("application/json").content(json(Map.of("commandId",UUID.randomUUID(),"expectedVersion",7,"action","ACKNOWLEDGE"))))
   .andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("stale_version"));
  UUID ack=UUID.randomUUID();
  mvc.perform(post(U+"/"+id+"/decision").contentType("application/json").content(json(Map.of("commandId",ack,"expectedVersion",1,"action","ACKNOWLEDGE"))))
   .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("ACKNOWLEDGED")).andExpect(jsonPath("$.version").value(2));
  mvc.perform(post(U+"/"+id+"/decision").contentType("application/json").content(json(Map.of("commandId",ack,"expectedVersion",1,"action","ACKNOWLEDGE"))))
   .andExpect(status().isOk()).andExpect(jsonPath("$.version").value(2));
  assertEquals(2L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.blood_request_events WHERE request_id=?::uuid",Long.class,id));
  // reload from the database: persisted
  as(doctor,fac,DOC);
  mvc.perform(get(U)).andExpect(jsonPath("$[0].status").value("ACKNOWLEDGED"));
 }

 @Test void otherFacilityAndWrongRoleAreRefusedAndHistoryIsAppendOnly()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();
  as(doctor,fac,DOC);
  String id=field(mvc.perform(post(U).contentType("application/json").content(json(body(UUID.randomUUID())))).andExpect(status().isCreated())
   .andReturn().getResponse().getContentAsString(),"requestId");
  as(doctor,otherFac,DOC);
  mvc.perform(get(U)).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
  mvc.perform(post(U+"/"+id+"/decision").contentType("application/json").content(json(Map.of("commandId",UUID.randomUUID(),"expectedVersion",1,"action","CANCEL"))))
   .andExpect(status().isNotFound());
  as(bank,fac,BANK);
  mvc.perform(post(U).contentType("application/json").content(json(body(UUID.randomUUID())))).andExpect(status().isForbidden());
  mvc.perform(post(U+"/"+id+"/decision").contentType("application/json").content(json(Map.of("commandId",UUID.randomUUID(),"expectedVersion",1,"action","CANCEL"))))
   .andExpect(status().isForbidden());
  as(doctor2,fac,DOC);
  mvc.perform(post(U+"/"+id+"/decision").contentType("application/json").content(json(Map.of("commandId",UUID.randomUUID(),"expectedVersion",1,"action","CANCEL"))))
   .andExpect(status().isForbidden());
  as(doctor,fac,DOC);
  var bad=body(UUID.randomUUID());bad.put("product","ICE");
  mvc.perform(post(U).contentType("application/json").content(json(bad))).andExpect(status().isBadRequest());
  mvc.perform(post(U+"/"+id+"/decision").contentType("application/json").content(json(Map.of("commandId",UUID.randomUUID(),"expectedVersion",1,"action","CANCEL"))))
   .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CANCELLED"));
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.blood_request_events SET action='REQUESTED' WHERE request_id=?::uuid",id));
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.blood_requests SET units=9 WHERE request_id=?::uuid",id));
 }

 /** V630: requiredBy, CROSSMATCH by the bank, RESERVED and ISSUED through the unit-action link, CLOSE; skipping a step is refused. */
 @Test void lifecycleCrossmatchReserveIssueCloseThroughTheUnitLink()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();
  as(doctor,fac,DOC);
  var b=body(UUID.randomUUID());b.put("requiredBy","2026-12-20T08:00:00Z");
  String id=field(mvc.perform(post(U).contentType("application/json").content(json(b))).andExpect(status().isCreated())
   .andExpect(jsonPath("$.requiredBy").exists()).andReturn().getResponse().getContentAsString(),"requestId");
  as(bank,fac,BANK);
  // ISSUED -> CLOSE cannot be reached from REQUESTED
  mvc.perform(post(U+"/"+id+"/decision").contentType("application/json").content(json(Map.of("commandId",UUID.randomUUID(),"expectedVersion",1,"action","CLOSE"))))
   .andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("invalid_state_transition"));
  mvc.perform(post(U+"/"+id+"/decision").contentType("application/json").content(json(Map.of("commandId",UUID.randomUUID(),"expectedVersion",1,"action","CROSSMATCH"))))
   .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CROSSMATCHED"));
  // the unit actions RESERVE and ISSUE advance the request inside their own transaction (runtime role, FORCE RLS)
  var ds=runtime();var jdbc=new JdbcTemplate(ds);var tx=new org.springframework.transaction.support.TransactionTemplate(new DataSourceTransactionManager(ds));
  var actor=new org.medicuria.operations.domain.OperationWorkflow.Actor(bank,cell,fac,Set.of(BANK));
  java.util.function.BiConsumer<UUID,String> unitAction=(p,to)->tx.executeWithoutResult(s->{
   jdbc.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,cell.toString());
   jdbc.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,fac.toString());
   BloodRequestStore.advanceFromUnit(jdbc,actor,id,p,to,UUID.randomUUID(),UUID.randomUUID());
  });
  assertThrows(Exception.class,()->unitAction.accept(UUID.randomUUID(),"RESERVED")); // another patient's unit
  unitAction.accept(patient,"RESERVED");
  unitAction.accept(patient,"RESERVED"); // second unit for the same request: no change
  unitAction.accept(patient,"ISSUED");
  mvc.perform(get(U).param("status","ISSUED")).andExpect(jsonPath("$[0].requestId").value(id)).andExpect(jsonPath("$[0].version").value(4));
  mvc.perform(post(U+"/"+id+"/decision").contentType("application/json").content(json(Map.of("commandId",UUID.randomUUID(),"expectedVersion",4,"action","CLOSE"))))
   .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CLOSED"));
  assertEquals(5L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.blood_request_outbox o JOIN medicuria_operations.blood_request_events e USING(event_id) WHERE e.request_id=?::uuid",Long.class,id));
  // the doctor cannot cancel a closed request; the database refuses a status jump too
  as(doctor,fac,DOC);
  mvc.perform(post(U+"/"+id+"/decision").contentType("application/json").content(json(Map.of("commandId",UUID.randomUUID(),"expectedVersion",5,"action","CANCEL"))))
   .andExpect(status().isConflict());
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.blood_requests SET status='REQUESTED',version=version+1 WHERE request_id=?::uuid",id));
 }

 /** V655: the blood bank says "Cannot supply" with a reason; the requester cannot; retry makes no duplicate; refused is final. */
 @Test void bloodBankRefusesWithReasonOnceAndItIsFinal()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();
  as(doctor,fac,DOC);
  String id=field(mvc.perform(post(U).contentType("application/json").content(json(body(UUID.randomUUID())))).andExpect(status().isCreated())
   .andReturn().getResponse().getContentAsString(),"requestId");
  // the requester holds no m15:reserve and cannot refuse
  mvc.perform(post(U+"/"+id+"/decision").contentType("application/json").content(json(Map.of("commandId",UUID.randomUUID(),"expectedVersion",1,"action","REFUSE","reason","No stock"))))
   .andExpect(status().isForbidden());
  as(bank,fac,BANK);
  // a reason is required
  mvc.perform(post(U+"/"+id+"/decision").contentType("application/json").content(json(Map.of("commandId",UUID.randomUUID(),"expectedVersion",1,"action","REFUSE"))))
   .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("refusal_reason_required"));
  UUID cmd=UUID.randomUUID();
  var refuse=json(Map.of("commandId",cmd,"expectedVersion",1,"action","REFUSE","reason","No compatible unit in stock, synthetic"));
  mvc.perform(post(U+"/"+id+"/decision").contentType("application/json").content(refuse))
   .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("REFUSED")).andExpect(jsonPath("$.refusalReason").value("No compatible unit in stock, synthetic"));
  // lost reply: same command, same answer, no second event
  mvc.perform(post(U+"/"+id+"/decision").contentType("application/json").content(refuse)).andExpect(status().isOk()).andExpect(jsonPath("$.version").value(2));
  assertEquals(2L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.blood_request_events WHERE request_id=?::uuid",Long.class,id));
  String payload=admin().queryForObject("SELECT string_agg(o.payload::text,' ') FROM medicuria_operations.blood_request_outbox o JOIN medicuria_operations.blood_request_events e USING(event_id) WHERE e.request_id=?::uuid",String.class,id);
  assertFalse(payload.contains("synthetic"),"no free text in the outbox");
  // final: no further step, and the database refuses a change of reason or status
  mvc.perform(post(U+"/"+id+"/decision").contentType("application/json").content(json(Map.of("commandId",UUID.randomUUID(),"expectedVersion",2,"action","ACKNOWLEDGE"))))
   .andExpect(status().isConflict());
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.blood_requests SET refusal_reason='changed',version=version+1 WHERE request_id=?::uuid",id));
  as(doctor,fac,DOC);
  mvc.perform(get(U)).andExpect(jsonPath("$[0].status").value("REFUSED"));
 }

 /** V1334: urgent requests, signed releases and refusals send a message; a retry sends no second one; the review is by another person, once. */
 @Test void urgentRequestsReleasesAndRefusalsAreToldAndTheReleaseIsReviewedByAnother()throws Exception{
  pgOnly();rosterAll();
  UUID senior=UUID.randomUUID(),reviewer=UUID.randomUUID();
  record Sent(UUID command,UUID to,String title,String body){}
  List<Sent> sent=new ArrayList<>();
  org.medicuria.operations.api.SystemMessages messages=(by,module,command,to,title,text,locale)->{sent.add(new Sent(command,to,title,text));return UUID.randomUUID();};
  var ds=runtime();var jdbc=new JdbcTemplate(ds);
  var store=new BloodRequestStore(jdbc,new DataSourceTransactionManager(ds),JsonMapper.builder().build(),"medicuria_operations_runtime",messages);
  var asks=new org.medicuria.operations.domain.OperationWorkflow.Actor(doctor,cell,fac,Set.of("m15:request"));
  var signs=new org.medicuria.operations.domain.OperationWorkflow.Actor(senior,cell,fac,Set.of("m15:request","m15:reaction_review"));
  var prepares=new org.medicuria.operations.domain.OperationWorkflow.Actor(bank,cell,fac,Set.of(BANK));
  var ordinary=new BloodRequestStore.NewRequest(UUID.randomUUID(),patient,"PACKED_RED_CELLS",1,"ROUTINE",null,"Planned, synthetic test",true,null,null);
  store.create(asks,ordinary);
  assertTrue(sent.isEmpty());
  var urgent=new BloodRequestStore.NewRequest(UUID.randomUUID(),patient,"PACKED_RED_CELLS",1,"EMERGENCY",null,"Bleeding, synthetic test",true,null,null);
  var made=store.create(asks,urgent);store.create(asks,urgent);
  assertEquals(1,sent.size());assertEquals(bank,sent.getFirst().to());assertFalse(sent.getFirst().body().contains(patient.toString()));
  // only a doctor signs
  assertThrows(RuntimeException.class,()->store.emergencyRelease(asks,made.requestId(),new BloodRequestStore.EmergencyRelease(UUID.randomUUID(),"Cannot wait")));
  var sign=new BloodRequestStore.EmergencyRelease(UUID.randomUUID(),"Cannot wait, synthetic test");
  assertEquals(senior,store.emergencyRelease(signs,made.requestId(),sign).emergencySignedBy());
  store.emergencyRelease(signs,made.requestId(),sign);
  assertEquals(2,sent.size());
  var review=new BloodRequestStore.EmergencyReview(UUID.randomUUID(),"JUSTIFIED",null);
  assertThrows(RuntimeException.class,()->store.emergencyReview(signs,made.requestId(),review));
  var other=new org.medicuria.operations.domain.OperationWorkflow.Actor(reviewer,cell,fac,Set.of("m15:screen_review"));
  assertEquals("JUSTIFIED",store.emergencyReview(other,made.requestId(),review).emergencyReviewOutcome());
  assertThrows(RuntimeException.class,()->store.emergencyReview(other,made.requestId(),new BloodRequestStore.EmergencyReview(UUID.randomUUID(),"NOT_JUSTIFIED","Other view")));
  store.decide(prepares,made.requestId(),new BloodRequestStore.Decision(UUID.randomUUID(),1,"REFUSE","No stock, synthetic test"));
  assertEquals(3,sent.size());assertEquals(doctor,sent.getLast().to());
  // Nobody of the blood bank is on shift: they are told all the same, and the doctor reads that they must call.
  admin().update("UPDATE medicuria_operations.workforce_grants SET shift_from=clock_timestamp()-interval '2 hours',shift_until=clock_timestamp()-interval '1 hour' WHERE cell_id=? AND actor_id=?",cell,bank);
  sent.clear();
  store.create(asks,new BloodRequestStore.NewRequest(UUID.randomUUID(),patient,"PACKED_RED_CELLS",1,"URGENT",null,"Bleeding at night, synthetic test",true,null,null));
  assertEquals(List.of(doctor,bank),sent.stream().map(Sent::to).toList());assertTrue(sent.getFirst().title().startsWith("Nobody of the blood bank is on shift"));
 }

 /** Another doctor ends the stay: the bank is told, the request is not changed, and only a request that is not issued yet counts. */
 @Test void theBankIsToldThatTheStayEnded()throws Exception{
  pgOnly();rosterAll();
  List<UUID> told=new ArrayList<>();
  org.medicuria.operations.api.SystemMessages messages=(by,module,command,to,title,text,locale)->{told.add(to);assertFalse(text.contains(patient.toString()));return UUID.randomUUID();};
  var ds=runtime();var store=new BloodRequestStore(new JdbcTemplate(ds),new DataSourceTransactionManager(ds),JsonMapper.builder().build(),"medicuria_operations_runtime",messages);
  var asks=new org.medicuria.operations.domain.OperationWorkflow.Actor(doctor,cell,fac,Set.of("m15:request"));
  var ends=new org.medicuria.operations.domain.OperationWorkflow.Actor(doctor2,cell,fac,Set.of("m15:request"));
  UUID id=store.create(asks,new BloodRequestStore.NewRequest(UUID.randomUUID(),patient,"PACKED_RED_CELLS",1,"ROUTINE",null,"Planned, synthetic test",true,null,null)).requestId();
  var end=new BloodStayEnd(null,store);
  assertEquals("REQUESTED",end.tellBank(ends,id,new BloodStayEnd.StayEnded(UUID.randomUUID())).status());
  assertEquals(List.of(bank),told);
  var reads=new org.medicuria.operations.domain.OperationWorkflow.Actor(doctor2,cell,fac,Set.of("m15:read"));
  assertThrows(RuntimeException.class,()->end.tellBank(reads,id,new BloodStayEnd.StayEnded(UUID.randomUUID())));
  store.decide(asks,id,new BloodRequestStore.Decision(UUID.randomUUID(),1,"CANCEL",null));
  assertThrows(RuntimeException.class,()->end.tellBank(ends,id,new BloodStayEnd.StayEnded(UUID.randomUUID())));
 }
}
