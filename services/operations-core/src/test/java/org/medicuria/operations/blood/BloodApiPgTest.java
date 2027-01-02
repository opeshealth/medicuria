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

/**
 * M15 HTTP + store + PostgreSQL (restricted runtime role, FORCE RLS, DB triggers). All identities, groups, test codes and policy rows are
 * SYNTHETIC test fixtures inserted by the admin connection standing in for the independent policy / laboratory authority; they are not clinical rules.
 */
final class BloodApiPgTest {
 private final UUID cell=UUID.randomUUID(),fac=UUID.randomUUID(),otherFac=UUID.randomUUID(),authority=UUID.randomUUID();
 private final UUID intake=UUID.randomUUID(),reviewer=UUID.randomUUID(),clinic=UUID.randomUUID(),issuer=UUID.randomUUID(),courier=UUID.randomUUID(),
  nurseA=UUID.randomUUID(),nurseB=UUID.randomUUID(),physician=UUID.randomUUID(),auditor=UUID.randomUUID(),patient=UUID.randomUUID();
 private static void pgOnly(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private DataSource runtime(){return new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));}
 private JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private MockMvc mvc(){
  var ds=runtime();var jdbc=new JdbcTemplate(ds);var tm=new DataSourceTransactionManager(ds);
  var store=new BloodStore(jdbc,tm,JsonMapper.builder().build(),"medicuria_operations_runtime");
  return MockMvcBuilders.standaloneSetup(new BloodApi(new WorkforceAdmission(jdbc,tm),store)).setControllerAdvice(new BloodErrors())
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
 private void rosterAll(){
  roster(intake,fac,"m15:read","m15:intake","m15:screen_review");
  roster(reviewer,fac,"m15:read","m15:screen_review","m15:discard","m15:return_review");
  roster(clinic,fac,"m15:read","m15:reserve");
  roster(issuer,fac,"m15:read","m15:issue","m15:return");
  roster(courier,fac,"m15:custody_receive");
  roster(nurseA,fac,"m15:read","m15:bedside_verify","m15:administer","m15:monitor");
  roster(nurseB,fac,"m15:read","m15:bedside_verify","m15:monitor");
  roster(physician,fac,"m15:read","m15:reaction_review","m15:monitor");
  roster(auditor,fac,"m15:read","m15:audit");
 }
 // synthetic policy fixtures (authority role stand-in)
 private void policyStorage(String code){
  admin().update("INSERT INTO medicuria_operations.blood_storage_locations (location_id,cell_id,facility_id,storage_code,approved_by,source_ref,valid_from,valid_until) VALUES(?,?,?,?,?,'synthetic-policy-ci',clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 day')",
   UUID.randomUUID(),cell,fac,code,authority);
 }
 private void policyScreening(String product,String test,String ok){
  admin().update("INSERT INTO medicuria_operations.blood_screening_policy (policy_id,cell_id,facility_id,product_code,test_code,accepted_result_code,approved_by,source_ref,valid_from,valid_until) VALUES(?,?,?,?,?,?,?,'synthetic-policy-ci',clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 day')",
   UUID.randomUUID(),cell,fac,product,test,ok,authority);
  // the facility's required screening tests (blood_screening_tests_required) follow the synthetic policy's tests, not the WHO defaults
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) SELECT ?,?,'M15','blood_screening_tests_required',"+
   "jsonb_build_array(jsonb_build_object('code',?::text,'en',?::text,'fr',?::text)),? WHERE NOT EXISTS (SELECT 1 FROM medicuria_operations.facility_settings "+
   "WHERE cell_id=? AND facility_id=? AND module_id='M15' AND setting_key='blood_screening_tests_required')",cell,fac,test,test,test,authority,cell,fac);
 }
 private UUID policyCompat(String product,String recipient,String unitGroup,boolean cross,String crossOk){
  UUID id=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.blood_compat_policy (policy_id,cell_id,facility_id,product_code,recipient_group_code,unit_group_code,crossmatch_required,crossmatch_accepted_result,approved_by,source_ref,valid_from,valid_until) VALUES(?,?,?,?,?,?,?,?,?,'synthetic-policy-ci',clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 day')",
   id,cell,fac,product,recipient,unitGroup,cross,crossOk,authority);
  return id;
 }
 private UUID grouping(UUID pat,String grp){
  UUID id=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.blood_patient_evidence (evidence_id,cell_id,facility_id,patient_ref,kind,group_code,external_ref,authority_issuer,approved_by,valid_from,valid_until) VALUES(?,?,?,?,'GROUPING',?,?,'synthetic-lab-ci',?,clock_timestamp()-interval '5 minutes',clock_timestamp()+interval '2 hours')",
   id,cell,fac,pat,grp,"LABGRP-"+id,authority);
  return id;
 }
 private UUID crossmatch(UUID pat,UUID unit,String result){
  UUID id=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.blood_patient_evidence (evidence_id,cell_id,facility_id,patient_ref,kind,unit_id,result_code,external_ref,authority_issuer,approved_by,valid_from,valid_until) VALUES(?,?,?,?,'CROSSMATCH',?,?,?,'synthetic-lab-ci',?,clock_timestamp()-interval '5 minutes',clock_timestamp()+interval '2 hours')",
   id,cell,fac,pat,unit,result,"LABXM-"+id,authority);
  return id;
 }
 private static String json(Map<String,Object> m){return JsonMapper.builder().build().writeValueAsString(m);}
 private static String field(String body,String key){var m=java.util.regex.Pattern.compile("\""+key+"\":\"?([^\",}]*)").matcher(body);return m.find()?m.group(1):null;}
 private Map<String,Object> intakeBody(String unitRef,String product,String grp,boolean withResults){
  var m=new LinkedHashMap<String,Object>();m.put("unitRef",unitRef);m.put("productCode",product);m.put("groupCode",grp);m.put("originRef","ORIGIN-SYN-1");
  m.put("expiresAt",Instant.now().plusSeconds(86400).toString());m.put("commandId",UUID.randomUUID());
  if(withResults)m.put("results",List.of(Map.of("testCode","T_ALPHA","resultCode","R-OK"),Map.of("testCode","T_BETA","resultCode","R-OK")));
  return m;
 }
 private Map<String,Object> act(String action,long version){
  var m=new LinkedHashMap<String,Object>();m.put("action",action);m.put("expectedVersion",version);m.put("commandId",UUID.randomUUID());return m;
 }
 private static final String U="/api/v1/operations/M15/units";
 private String create(MockMvc mvc,Map<String,Object> body)throws Exception{
  as(intake,fac,"m15:read","m15:intake");
  var r=mvc.perform(post(U).contentType("application/json").content(json(body))).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
  return field(r,"unitId");
 }
 private void step(MockMvc mvc,String id,UUID actor,String[] perms,Map<String,Object> body,int expected,String err)throws Exception{
  as(actor,fac,perms);
  var r=mvc.perform(post(U+"/"+id+"/actions").contentType("application/json").content(json(body))).andExpect(status().is(expected));
  if(err!=null)r.andExpect(jsonPath("$.error").value(err));
 }
 private static final String[] REV={"m15:read","m15:screen_review","m15:discard","m15:return_review"},CLIN={"m15:read","m15:reserve"},ISS={"m15:read","m15:issue","m15:return"},
  NA={"m15:read","m15:bedside_verify","m15:administer","m15:monitor"},NB={"m15:read","m15:bedside_verify","m15:monitor"},PH={"m15:read","m15:reaction_review","m15:monitor"};

 @Test void unconfiguredPolicyFailsClosedAndEmptyStatusIsHonest()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();
  as(clinic,fac,"m15:read","m15:reserve");
  mvc.perform(get("/api/v1/operations/M15/policy-status")).andExpect(status().isOk()).andExpect(jsonPath("$.storageLocations").value(0)).andExpect(jsonPath("$.screeningRules").value(0)).andExpect(jsonPath("$.compatibilityRules").value(0));
  String id=create(mvc,intakeBody("UNIT-NOPOL-"+UUID.randomUUID(),"PROD-SYN","GRP-1",true));
  var rev=act("SCREEN_REVIEW",1);rev.put("storageCode","STORE-1");
  step(mvc,id,reviewer,REV,rev,409,"screening_policy_not_configured");
  as(reviewer,fac,REV);
  mvc.perform(get(U+"/"+id)).andExpect(jsonPath("$.state").value("RECEIVED")).andExpect(jsonPath("$.version").value(1));
  // screening policy exists but storage still unconfigured -> still blocked, still RECEIVED
  policyScreening("PROD-SYN","T_ALPHA","R-OK");policyScreening("PROD-SYN","T_BETA","R-OK");
  step(mvc,id,reviewer,REV,rev,409,"storage_policy_not_configured");
 }


 private Map<String,Object> with(Map<String,Object> m,Object...kv){for(int i=0;i<kv.length;i+=2)m.put((String)kv[i],kv[i+1]);return m;}
 private String view(MockMvc mvc,UUID who,String[] perms,String id)throws Exception{
  as(who,fac,perms);return mvc.perform(get(U+"/"+id)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
 }
 private long audits(UUID unit){return admin().queryForObject("SELECT count(*) FROM medicuria_operations.blood_audit_events WHERE unit_id=?",Long.class,unit);}

 @Test void fullLifecycleWithIndependentChecksMismatchHardStopReactionAndTrace()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();
  policyStorage("STORE-A");policyScreening("PROD-L","T_ALPHA","R-OK");policyScreening("PROD-L","T_BETA","R-OK");
  policyCompat("PROD-L","GRP-R","GRP-U",true,"XM-OK");
  String ref="UNIT-LIFE-"+UUID.randomUUID();
  String id=create(mvc,intakeBody(ref,"PROD-L","GRP-U",true));UUID unit=UUID.fromString(id);
  var rev=with(act("SCREEN_REVIEW",1),"storageCode","STORE-A");
  step(mvc,id,intake,new String[]{"m15:read","m15:screen_review"},rev,409,"maker_checker_denied");
  step(mvc,id,clinic,CLIN,with(act("RESERVE",1),"patientRef",patient,"requestRef","REQ-1"),409,"invalid_state_transition");
  step(mvc,id,reviewer,REV,with(act("SCREEN_REVIEW",1),"storageCode","STORE-NOPE"),409,"storage_not_approved");
  step(mvc,id,reviewer,REV,rev,200,null);
  assertTrue(view(mvc,reviewer,REV,id).contains("\"state\":\"AVAILABLE\""));
  step(mvc,id,clinic,CLIN,with(act("RESERVE",2),"patientRef",patient,"requestRef","REQ-1"),409,"patient_grouping_evidence_required");
  UUID wrongPatient=UUID.randomUUID();grouping(wrongPatient,"GRP-OTHER");
  step(mvc,id,clinic,CLIN,with(act("RESERVE",2),"patientRef",wrongPatient,"requestRef","REQ-X"),409,"incompatible_unit");
  grouping(patient,"GRP-R");
  step(mvc,id,clinic,CLIN,with(act("RESERVE",2),"patientRef",patient,"requestRef","REQ-1"),409,"crossmatch_evidence_required");
  UUID bad=crossmatch(patient,unit,"XM-BAD");
  step(mvc,id,clinic,CLIN,with(act("RESERVE",2),"patientRef",patient,"requestRef","REQ-1"),409,"crossmatch_incompatible");
  admin().update("UPDATE medicuria_operations.blood_patient_evidence SET revoked_at=clock_timestamp() WHERE evidence_id=?",bad);
  UUID xm=crossmatch(patient,unit,"XM-OK");
  step(mvc,id,clinic,CLIN,with(act("RESERVE",2),"patientRef",patient,"requestRef","REQ-1"),200,null);
  assertTrue(view(mvc,clinic,CLIN,id).contains("\"state\":\"RESERVED\""));
  step(mvc,id,issuer,ISS,with(act("ISSUE",3),"receiverId",issuer,"transportRef","TR-1"),409,"custody_receiver_must_be_independent");
  step(mvc,id,issuer,ISS,with(act("ISSUE",3),"receiverId",UUID.randomUUID(),"transportRef","TR-1"),409,"custody_receiver_not_on_shift");
  admin().update("UPDATE medicuria_operations.blood_patient_evidence SET revoked_at=clock_timestamp() WHERE evidence_id=?",xm);
  step(mvc,id,issuer,ISS,with(act("ISSUE",3),"receiverId",courier,"transportRef","TR-1"),409,"evidence_revoked_or_expired");
  admin().update("UPDATE medicuria_operations.blood_patient_evidence SET revoked_at=NULL WHERE evidence_id=?",xm);
  step(mvc,id,issuer,ISS,with(act("ISSUE",3),"receiverId",courier,"transportRef","TR-1"),200,null);
  step(mvc,id,nurseA,NA,act("ADMINISTER",4),409,"bedside_checks_incomplete");
  step(mvc,id,nurseA,NA,with(act("BEDSIDE_CHECK",4),"scannedUnitRef",ref,"scannedPatientRef",patient),200,null);
  step(mvc,id,nurseA,NA,with(act("BEDSIDE_CHECK",5),"scannedUnitRef",ref,"scannedPatientRef",patient),409,"bedside_checker_must_be_independent");
  step(mvc,id,nurseA,NA,act("ADMINISTER",5),409,"bedside_checks_incomplete");
  step(mvc,id,nurseB,NB,with(act("BEDSIDE_CHECK",5),"scannedUnitRef",ref,"scannedPatientRef",patient),200,null);
  step(mvc,id,nurseB,NB,act("ADMINISTER",6),403,null);
  step(mvc,id,nurseA,NA,act("ADMINISTER",6),200,null);
  assertTrue(view(mvc,nurseA,NA,id).contains("\"state\":\"ADMINISTERED\""));
  step(mvc,id,nurseA,NA,with(act("RECORD_OBSERVATION",7),"observationCode","OBS-SYN","observationRef","OBSREF-1"),200,null);
  step(mvc,id,nurseA,NA,with(act("REPORT_REACTION",8),"observationCode","RXN-SYN"),400,"invalid_reaction_detail"); // a reaction is a structured report
  step(mvc,id,nurseA,NA,with(act("REPORT_REACTION",8),"reaction",Map.of("category","NOT_A_CATEGORY","severity","SEVERE","onsetAt",Instant.now().toString(),"transfusionStopped",true)),400,"invalid_reaction_detail");
  step(mvc,id,nurseA,NA,with(act("REPORT_REACTION",8),"reaction",Map.of("category","FEBRILE_NON_HAEMOLYTIC","severity","NON_SEVERE","signs",List.of("FEVER","CHILLS_RIGORS"),
   "onsetAt",Instant.now().minusSeconds(120).toString(),"transfusionStopped",true,"note","synthetic note")),200,null);
  assertEquals("FEBRILE_NON_HAEMOLYTIC",admin().queryForObject("SELECT reaction_category FROM medicuria_operations.blood_transfusion_events WHERE unit_id=? AND kind='REACTION'",String.class,unit));
  as(physician,fac,PH);
  mvc.perform(get("/api/v1/operations/M15/open-reactions")).andExpect(status().isOk()).andExpect(jsonPath("$[?(@.unitId=='"+id+"')].severity").value("NON_SEVERE"));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.blood_outbox WHERE unit_id=? AND event_type='REACTION_ESCALATION'",Long.class,unit));
  step(mvc,id,nurseA,NA,act("COMPLETE_TRANSFUSION",9),409,"reaction_review_pending");
  step(mvc,id,nurseA,PH,with(act("REVIEW_REACTION",9),"review",Map.of("imputability","PROBABLE")),403,null);
  step(mvc,id,physician,PH,with(act("REVIEW_REACTION",9),"observationCode","RXN-REVIEWED"),400,"invalid_reaction_detail");
  step(mvc,id,physician,PH,with(act("REVIEW_REACTION",9),"review",Map.of("imputability","PROBABLE")),200,null);
  as(physician,fac,PH);
  mvc.perform(get("/api/v1/operations/M15/open-reactions")).andExpect(status().isOk()).andExpect(jsonPath("$[?(@.unitId=='"+id+"')]").isEmpty());
  step(mvc,id,nurseA,NA,act("COMPLETE_TRANSFUSION",10),200,null);
  step(mvc,id,nurseA,NA,with(act("RECORD_OBSERVATION",11),"observationCode","OBS-LATE"),409,"invalid_state_transition");
  as(nurseA,fac,NA);
  mvc.perform(get(U+"/"+id+"/transfusion")).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(5));
  mvc.perform(get(U+"/"+id+"/trace")).andExpect(status().isForbidden());
  as(auditor,fac,"m15:read","m15:audit");
  var trace=mvc.perform(get(U+"/"+id+"/trace")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
  assertTrue(trace.contains("ADMINISTER")&&trace.contains(patient.toString()));
  assertEquals(audits(unit),admin().queryForObject("SELECT count(*) FROM medicuria_operations.blood_outbox WHERE unit_id=?",Long.class,unit),"audit and outbox written together");
  assertEquals(11L,audits(unit));
  var outbox=admin().queryForObject("SELECT string_agg(payload::text,' ') FROM medicuria_operations.blood_outbox WHERE unit_id=?",String.class,unit);
  assertFalse(outbox.contains(patient.toString()),"no patient reference in the outbox");
  // A reaction seen after the bag was finished waits on the doctor's list like the others, until it is reviewed.
  step(mvc,id,nurseA,NA,with(act("REPORT_REACTION",11),"reaction",Map.of("category","DELAYED_HAEMOLYTIC","severity","NON_SEVERE","onsetAt",Instant.now().minusSeconds(30).toString(),"transfusionStopped",false)),200,null);
  as(physician,fac,PH);
  mvc.perform(get("/api/v1/operations/M15/open-reactions")).andExpect(status().isOk()).andExpect(jsonPath("$[?(@.unitId=='"+id+"')].category").value("DELAYED_HAEMOLYTIC"));
  step(mvc,id,physician,PH,with(act("REVIEW_REACTION",12),"review",Map.of("imputability","POSSIBLE")),200,null);
  roster(auditor,otherFac,"m15:read");as(auditor,otherFac,"m15:read");
  mvc.perform(get(U+"/"+id)).andExpect(status().isNotFound());
  var rt=new JdbcTemplate(runtime());
  rt.execute("SELECT 1");
  assertThrows(Exception.class,()->rt.execute((org.springframework.jdbc.core.ConnectionCallback<Object>)c->{
   try(var st=c.createStatement()){
    st.execute("SELECT set_config('medicuria.cell','"+cell+"',false), set_config('medicuria.facility','"+fac+"',false)");
    st.executeUpdate("UPDATE medicuria_operations.blood_units SET state='AVAILABLE',version=version+1");
   }
   return null;}));
  assertThrows(Exception.class,()->rt.update("INSERT INTO medicuria_operations.blood_compat_policy (policy_id,cell_id,facility_id,product_code,recipient_group_code,unit_group_code,crossmatch_required,approved_by,source_ref,valid_from,valid_until) VALUES(gen_random_uuid(),?,?,'P','a','b',false,gen_random_uuid(),'x',now(),now()+interval '1 day')",cell,fac));
 }

 /** M15 settings form: a proposal does nothing until a DIFFERENT person approves it; approval writes the authority row, revocation needs a second person too. */
 @Test void policyProposalsNeedASecondPersonAndOnlyThenChangeTheAuthority()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();
  UUID maker=UUID.randomUUID(),checker=UUID.randomUUID();
  roster(maker,fac,"m15:read","m15:policy_propose","m15:policy_approve");roster(checker,fac,"m15:read","m15:policy_approve");
  String P="/api/v1/operations/M15/policy-proposals";var json=JsonMapper.builder().build();
  String cmd=UUID.randomUUID().toString();
  String body=json.writeValueAsString(Map.of("commandId",cmd,"kind","STORAGE","action","ADD","body",Map.of("storageCode","STORE-SYN-1"),"sourceRef","synthetic-committee-ci",
   "validFrom",Instant.now().minusSeconds(60).toString(),"validUntil",Instant.now().plusSeconds(86400).toString()));
  as(checker,fac,"m15:read","m15:policy_approve");
  mvc.perform(post(P).contentType("application/json").content(body)).andExpect(status().isForbidden());
  as(maker,fac,"m15:read","m15:policy_propose");
  String created=mvc.perform(post(P).contentType("application/json").content(body)).andExpect(status().isCreated()).andExpect(jsonPath("$.status").value("PROPOSED")).andReturn().getResponse().getContentAsString();
  String id=(String)json.readValue(created,Map.class).get("proposalId");
  mvc.perform(post(P).contentType("application/json").content(body)).andExpect(status().isCreated()).andExpect(jsonPath("$.proposalId").value(id));
  mvc.perform(get("/api/v1/operations/M15/policy-status")).andExpect(jsonPath("$.storageLocations").value(0));
  String decide=P+"/"+id+"/decision";
  as(maker,fac,"m15:read","m15:policy_propose","m15:policy_approve");
  mvc.perform(post(decide).contentType("application/json").content("{\"expectedVersion\":1,\"approve\":true}")).andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("second_person_required"));
  as(checker,fac,"m15:read","m15:policy_approve");
  mvc.perform(post(decide).contentType("application/json").content("{\"expectedVersion\":2,\"approve\":true}")).andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("stale_version"));
  mvc.perform(post(decide).contentType("application/json").content("{\"expectedVersion\":1,\"approve\":true}")).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("APPROVED"));
  mvc.perform(get("/api/v1/operations/M15/policy-status")).andExpect(jsonPath("$.storageLocations").value(1));
  assertEquals(checker,admin().queryForObject("SELECT approved_by FROM medicuria_operations.blood_storage_locations WHERE cell_id=? AND facility_id=? AND storage_code='STORE-SYN-1'",UUID.class,cell,fac));
  UUID loc=admin().queryForObject("SELECT location_id FROM medicuria_operations.blood_storage_locations WHERE cell_id=? AND facility_id=? AND storage_code='STORE-SYN-1'",UUID.class,cell,fac);
  // a compatibility rule needing a crossmatch must name the accepted result
  as(maker,fac,"m15:read","m15:policy_propose");
  mvc.perform(post(P).contentType("application/json").content(json.writeValueAsString(Map.of("commandId",UUID.randomUUID().toString(),"kind","COMPATIBILITY","action","ADD",
   "body",Map.of("productCode","P","recipientGroupCode","G1","unitGroupCode","G1","crossmatchRequired",true),"sourceRef","synthetic-committee-ci",
   "validFrom",Instant.now().toString(),"validUntil",Instant.now().plusSeconds(3600).toString())))).andExpect(status().isUnprocessableEntity());
  // revocation is a proposal as well
  String rv=mvc.perform(post(P).contentType("application/json").content(json.writeValueAsString(Map.of("commandId",UUID.randomUUID().toString(),"kind","STORAGE","action","REVOKE",
   "targetPolicyId",loc.toString(),"body",Map.of(),"sourceRef","synthetic-committee-ci")))).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
  as(checker,fac,"m15:read","m15:policy_approve");
  mvc.perform(post(P+"/"+json.readValue(rv,Map.class).get("proposalId")+"/decision").contentType("application/json").content("{\"expectedVersion\":1,\"approve\":true}")).andExpect(status().isOk());
  mvc.perform(get("/api/v1/operations/M15/policy-status")).andExpect(jsonPath("$.storageLocations").value(0));
  mvc.perform(get(P)).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(2));
  assertThrows(Exception.class,()->admin().update("DELETE FROM medicuria_operations.blood_policy_proposals WHERE proposal_id=?::uuid",id),"proposals are permanent");
 }

 @Test void idempotentReplayAndStaleVersionAndCollision()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();
  policyStorage("STORE-I");policyScreening("PROD-I","T_ALPHA","R-OK");
  var body=intakeBody("UNIT-IDEM-"+UUID.randomUUID(),"PROD-I","GRP-U",false);
  as(intake,fac,"m15:read","m15:intake");
  var r1=mvc.perform(post(U).contentType("application/json").content(json(body))).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
  var r2=mvc.perform(post(U).contentType("application/json").content(json(body))).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
  assertEquals(field(r1,"unitId"),field(r2,"unitId"));
  var changed=new LinkedHashMap<>(body);changed.put("originRef","ORIGIN-CHANGED");
  mvc.perform(post(U).contentType("application/json").content(json(changed))).andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("idempotency_collision"));
  var noKey=new LinkedHashMap<>(body);noKey.remove("commandId");
  mvc.perform(post(U).contentType("application/json").content(json(noKey))).andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("idempotency_key_required"));
  var expired=new LinkedHashMap<>(body);expired.put("commandId",UUID.randomUUID());expired.put("unitRef","UNIT-EXP-"+UUID.randomUUID());expired.put("expiresAt",Instant.now().minusSeconds(5).toString());
  mvc.perform(post(U).contentType("application/json").content(json(expired))).andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("unit_expired"));
  String id=field(r1,"unitId");
  var rs=with(act("RECORD_SCREENING",1),"results",List.of(Map.of("testCode","T_ALPHA","resultCode","R-OK")));
  String[] IN={"m15:read","m15:intake"};
  step(mvc,id,intake,IN,rs,200,null);
  step(mvc,id,intake,IN,rs,200,null);
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.blood_screening_results WHERE unit_id=?",Long.class,UUID.fromString(id)));
  step(mvc,id,intake,IN,act("RECORD_SCREENING",1),409,"stale_version");
  as(intake,fac,"m15:read","m15:intake","m15:discard");
  mvc.perform(get(U)).andExpect(status().isForbidden());
  step(mvc,id,intake,IN,act("NOPE",2),400,"invalid_blood_action");
 }

 @Test void screeningFailureQuarantinesReturnRequiresIndependentReviewAndDiscard()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();
  policyStorage("STORE-R");policyScreening("PROD-R","T_ALPHA","R-OK");
  String bad=create(mvc,with(intakeBody("UNIT-QUAR-"+UUID.randomUUID(),"PROD-R","GRP-U",false),"results",List.of(Map.of("testCode","T_ALPHA","resultCode","R-BAD"))));
  var rev=with(act("SCREEN_REVIEW",1),"storageCode","STORE-R");
  step(mvc,bad,reviewer,REV,rev,200,null);
  assertTrue(view(mvc,reviewer,REV,bad).contains("\"state\":\"QUARANTINED\""));
  step(mvc,bad,clinic,CLIN,with(act("RESERVE",2),"patientRef",patient,"requestRef","R"),409,"invalid_state_transition");
  step(mvc,bad,reviewer,REV,with(act("DISCARD",2),"reasonCode","SCREEN-FAIL"),200,null);
  step(mvc,bad,reviewer,REV,with(act("DISCARD",3),"reasonCode","AGAIN"),409,"invalid_state_transition");
  String missing=create(mvc,intakeBody("UNIT-MISS-"+UUID.randomUUID(),"PROD-R","GRP-U",false));
  step(mvc,missing,reviewer,REV,with(act("SCREEN_REVIEW",1),"storageCode","STORE-R"),409,"screening_incomplete");
  policyCompat("PROD-R","GRP-R","GRP-U",false,null);grouping(patient,"GRP-R");
  String ref="UNIT-RET-"+UUID.randomUUID();
  String id=create(mvc,with(intakeBody(ref,"PROD-R","GRP-U",false),"results",List.of(Map.of("testCode","T_ALPHA","resultCode","R-OK"))));
  step(mvc,id,reviewer,REV,with(act("SCREEN_REVIEW",1),"storageCode","STORE-R"),200,null);
  step(mvc,id,clinic,CLIN,with(act("RESERVE",2),"patientRef",patient,"requestRef","REQ-R"),200,null);
  step(mvc,id,clinic,CLIN,act("RELEASE_RESERVATION",3),200,null);
  step(mvc,id,clinic,CLIN,with(act("RESERVE",4),"patientRef",patient,"requestRef","REQ-R2"),200,null);
  step(mvc,id,issuer,ISS,with(act("ISSUE",5),"receiverId",courier,"transportRef","TR-R"),200,null);
  step(mvc,id,issuer,ISS,with(act("RETURN",6),"conditionCode","COND-SYN"),200,null);
  assertTrue(view(mvc,reviewer,REV,id).contains("\"state\":\"RETURNED\""));
  step(mvc,id,issuer,new String[]{"m15:read","m15:return_review"},with(act("RETURN_REVIEW",7),"reasonCode","QA-1","disposition","AVAILABLE","storageCode","STORE-R"),403,null);
  step(mvc,id,reviewer,REV,with(act("RETURN_REVIEW",7),"reasonCode","QA-1","disposition","AVAILABLE","storageCode","STORE-NOPE"),409,"storage_not_approved");
  step(mvc,id,reviewer,REV,with(act("RETURN_REVIEW",7),"reasonCode","QA-1","disposition","MAYBE"),400,"invalid_blood_action");
  step(mvc,id,reviewer,REV,with(act("RETURN_REVIEW",7),"reasonCode","QA-1","disposition","DISCARD"),200,null);
  assertTrue(view(mvc,reviewer,REV,id).contains("\"state\":\"DISCARDED\""));
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.blood_units SET state='AVAILABLE',version=version+1,storage_code='STORE-R' WHERE unit_id=?",UUID.fromString(id)));
  assertThrows(Exception.class,()->admin().update("DELETE FROM medicuria_operations.blood_audit_events WHERE unit_id=?",UUID.fromString(id)));
 }

 /** A test the hospital added without a screening rule: it is asked, a negative one lets the bag go on and a positive one holds it. */
 @Test void aRequiredTestWithoutARuleStillHoldsAPositiveBag()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();policyStorage("STORE-M");
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M15','blood_screening_tests_required','[{\"code\":\"MALARIA\",\"en\":\"Malaria\",\"fr\":\"Paludisme\"}]'::jsonb,?)",cell,fac,authority);
  policyScreening("PROD-M","T_ALPHA","R-OK");   // a rule for this test only; the hospital's own list above stays as it is
  for(String found:List.of("NEGATIVE","POSITIVE")){
   String id=create(mvc,with(intakeBody("UNIT-MAL-"+UUID.randomUUID(),"PROD-M","GRP-U",false),"results",List.of(Map.of("testCode","T_ALPHA","resultCode","R-OK"),Map.of("testCode","MALARIA","resultCode",found))));
   step(mvc,id,reviewer,REV,with(act("SCREEN_REVIEW",1),"storageCode","STORE-M"),200,null);
   assertTrue(view(mvc,reviewer,REV,id).contains("\"state\":\""+(found.equals("NEGATIVE")?"AVAILABLE":"QUARANTINED")+"\""));
  }
 }

 @Test void bedsideMismatchIsAHardStopForLaterChecksAndAdministration()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();
  policyStorage("STORE-H");policyScreening("PROD-H","T_ALPHA","R-OK");policyCompat("PROD-H","GRP-R","GRP-U",false,null);grouping(patient,"GRP-R");
  String ref="UNIT-HS-"+UUID.randomUUID();
  String id=create(mvc,with(intakeBody(ref,"PROD-H","GRP-U",false),"results",List.of(Map.of("testCode","T_ALPHA","resultCode","R-OK"))));
  step(mvc,id,reviewer,REV,with(act("SCREEN_REVIEW",1),"storageCode","STORE-H"),200,null);
  step(mvc,id,clinic,CLIN,with(act("RESERVE",2),"patientRef",patient,"requestRef","REQ-H"),200,null);
  step(mvc,id,issuer,ISS,with(act("ISSUE",3),"receiverId",courier,"transportRef","TR-H"),200,null);
  step(mvc,id,nurseA,NA,with(act("BEDSIDE_CHECK",4),"scannedUnitRef",ref,"scannedPatientRef",UUID.randomUUID()),409,"bedside_identity_mismatch");
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.blood_outbox WHERE unit_id=? AND event_type='BEDSIDE_MISMATCH_ESCALATION'",Long.class,UUID.fromString(id)));
  step(mvc,id,nurseA,NA,with(act("BEDSIDE_CHECK",5),"scannedUnitRef",ref,"scannedPatientRef",patient),409,"bedside_mismatch_unresolved");
  step(mvc,id,nurseB,NB,with(act("BEDSIDE_CHECK",5),"scannedUnitRef",ref,"scannedPatientRef",patient),409,"bedside_mismatch_unresolved");
  step(mvc,id,nurseA,NA,act("ADMINISTER",5),409,"bedside_mismatch_unresolved");
  assertEquals(0L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.blood_bedside_checks WHERE unit_id=? AND outcome='PASS'",Long.class,UUID.fromString(id)));
 }

 @Test void returnReviewerMustDifferFromReturner()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();
  // issuer additionally holds return_review in the roster, yet cannot review its own return
  roster(auditor,fac,"m15:read");
  UUID both=UUID.randomUUID();roster(both,fac,"m15:read","m15:return","m15:return_review","m15:issue");
  policyStorage("STORE-M");policyScreening("PROD-M","T_ALPHA","R-OK");policyCompat("PROD-M","GRP-R","GRP-U",false,null);grouping(patient,"GRP-R");
  String id=create(mvc,with(intakeBody("UNIT-MC-"+UUID.randomUUID(),"PROD-M","GRP-U",false),"results",List.of(Map.of("testCode","T_ALPHA","resultCode","R-OK"))));
  step(mvc,id,reviewer,REV,with(act("SCREEN_REVIEW",1),"storageCode","STORE-M"),200,null);
  step(mvc,id,clinic,CLIN,with(act("RESERVE",2),"patientRef",patient,"requestRef","REQ-M"),200,null);
  String[] BOTH={"m15:read","m15:return","m15:return_review","m15:issue"};
  step(mvc,id,both,BOTH,with(act("ISSUE",3),"receiverId",courier,"transportRef","TR-M"),200,null);
  step(mvc,id,both,BOTH,with(act("RETURN",4),"conditionCode","COND-SYN"),200,null);
  step(mvc,id,both,BOTH,with(act("RETURN_REVIEW",5),"reasonCode","QA","disposition","DISCARD"),409,"maker_checker_denied");
  // V1780: the hospital with one person on duty switched the second person off.
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M15','blood_release_needs_second_person','0'::jsonb,?)",cell,fac,authority);
  step(mvc,id,both,BOTH,with(act("RETURN_REVIEW",5),"reasonCode","QA","disposition","DISCARD"),200,null);
 }

 @Test void databaseRefusesIllegalTransitionsEvenForOwnerWrites()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();
  policyStorage("STORE-D");policyScreening("PROD-D","T_ALPHA","R-OK");policyCompat("PROD-D","GRP-R","GRP-U",false,null);grouping(patient,"GRP-R");
  String id=create(mvc,with(intakeBody("UNIT-DB-"+UUID.randomUUID(),"PROD-D","GRP-U",false),"results",List.of(Map.of("testCode","T_ALPHA","resultCode","R-OK"))));
  step(mvc,id,reviewer,REV,with(act("SCREEN_REVIEW",1),"storageCode","STORE-D"),200,null);
  step(mvc,id,clinic,CLIN,with(act("RESERVE",2),"patientRef",patient,"requestRef","REQ-D"),200,null);
  UUID unit=UUID.fromString(id);
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.blood_units SET state='ADMINISTERED',storage_code=NULL,version=version+1 WHERE unit_id=?",unit));
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.blood_units SET state='ISSUED',storage_code=NULL,version=version+1 WHERE unit_id=?",unit));
  assertTrue(view(mvc,clinic,CLIN,id).contains("\"state\":\"RESERVED\""));
 }

 // ---------- compatibility authority at the moment administration starts ----------
 private record Issued(String id,UUID unit,String ref,UUID grouping,UUID policy,UUID crossmatch){}
 /** A unit taken through the normal HTTP lifecycle with live evidence: RESERVED, version 3. A null result records no crossmatch. */
 private Issued reserved(MockMvc mvc,boolean required,String accepted,String result)throws Exception{
  String product="PROD-S-"+UUID.randomUUID(),ref="UNIT-START-"+UUID.randomUUID();
  policyStorage("STORE-S");policyScreening(product,"T_ALPHA","R-OK");
  UUID policy=policyCompat(product,"GRP-R","GRP-U",required,accepted),grouping=grouping(patient,"GRP-R");
  String id=create(mvc,with(intakeBody(ref,product,"GRP-U",false),"results",List.of(Map.of("testCode","T_ALPHA","resultCode","R-OK"))));
  UUID unit=UUID.fromString(id),xm=result==null?null:crossmatch(patient,unit,result);
  step(mvc,id,reviewer,REV,with(act("SCREEN_REVIEW",1),"storageCode","STORE-S"),200,null);
  step(mvc,id,clinic,CLIN,with(act("RESERVE",2),"patientRef",patient,"requestRef","REQ-S"),200,null);
  return new Issued(id,unit,ref,grouping,policy,xm);
 }
 private void issue(MockMvc mvc,Issued u,int expected,String err)throws Exception{
  step(mvc,u.id(),issuer,ISS,with(act("ISSUE",3),"receiverId",courier,"transportRef","TR-S"),expected,err);
 }
 /** Issued with two independent bedside checks passed: version 6. */
 private Issued issuedWithBothChecks(MockMvc mvc)throws Exception{
  var u=reserved(mvc,true,"XM-OK","XM-OK");
  issue(mvc,u,200,null);
  step(mvc,u.id(),nurseA,NA,with(act("BEDSIDE_CHECK",4),"scannedUnitRef",u.ref(),"scannedPatientRef",patient),200,null);
  step(mvc,u.id(),nurseB,NB,with(act("BEDSIDE_CHECK",5),"scannedUnitRef",u.ref(),"scannedPatientRef",patient),200,null);
  return u;
 }
 private record Reply(int status,String body){}
 private Reply administer(MockMvc mvc,Issued u,Map<String,Object> body)throws Exception{
  as(nurseA,fac,NA);
  var r=mvc.perform(post(U+"/"+u.id()+"/actions").contentType("application/json").content(json(body))).andReturn().getResponse();
  return new Reply(r.getStatus(),r.getContentAsString());
 }
 /** Independent read-back on the admin connection: committed rows only, never the API's own answer. */
 private String persisted(Issued u){
  return admin().queryForObject("SELECT 'unit='||b.state||'/v'||b.version||' reservation='||r.status"+
   "||' start='||(SELECT count(*) FROM medicuria_operations.blood_transfusion_events e WHERE e.unit_id=b.unit_id AND e.kind='START')"+
   "||' administerAudit='||(SELECT count(*) FROM medicuria_operations.blood_audit_events a WHERE a.unit_id=b.unit_id AND a.action='ADMINISTER')"+
   "||' administerOutbox='||(SELECT count(*) FROM medicuria_operations.blood_outbox o WHERE o.unit_id=b.unit_id AND o.event_type='ADMINISTER')"+
   "||' audits='||(SELECT count(*) FROM medicuria_operations.blood_audit_events a WHERE a.unit_id=b.unit_id)"+
   " FROM medicuria_operations.blood_units b JOIN medicuria_operations.blood_reservations r ON r.unit_id=b.unit_id WHERE b.unit_id=?",String.class,u.unit());
 }
 private static final String HELD="unit=ISSUED/v6 reservation=ISSUED start=0 administerAudit=0 administerOutbox=0 audits=6";
 private static final String STARTED="unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7";
 private static void evidence(String scenario,Object...facts){System.out.println("M15-READBACK "+scenario+" "+Arrays.toString(facts));}
 private void revoke(String table,String key,UUID id){
  assertEquals(1,admin().update("UPDATE medicuria_operations."+table+" SET revoked_at=clock_timestamp() WHERE "+key+"=?",id));
 }
 /** Lets a real validity end pass on the database clock, after issue and both bedside checks. */
 private void letExpire(String table,String key,UUID id)throws Exception{
  admin().update("UPDATE medicuria_operations."+table+" SET valid_until=clock_timestamp()+interval '300 milliseconds' WHERE "+key+"=?",id);
  for(int i=0;i<200;i++){
   if(Boolean.TRUE.equals(admin().queryForObject("SELECT valid_until<=clock_timestamp() FROM medicuria_operations."+table+" WHERE "+key+"=?",Boolean.class,id)))return;
   Thread.sleep(25);
  }
  fail("validity did not end");
 }
 private void refused(String scenario,MockMvc mvc,Issued u)throws Exception{refused(scenario,mvc,u,"evidence_revoked_or_expired");}
 private void refused(String scenario,MockMvc mvc,Issued u,String error)throws Exception{
  var start=act("ADMINISTER",6);
  Reply r=administer(mvc,u,start);String db=persisted(u);
  evidence(scenario,r.status(),field(r.body(),"error"),db);
  assertEquals(HELD,db,scenario);
  assertEquals(409,r.status(),scenario);
  assertEquals(error,field(r.body(),"error"));
  assertEquals(0L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.blood_commands WHERE command_id=?",Long.class,(UUID)start.get("commandId")),"a refused start leaves no command row");
  // the custody path stays open, so the held unit can go back for review
  step(mvc,u.id(),issuer,ISS,with(act("RETURN",6),"conditionCode","COND-SYN"),200,null);
 }

 @Test void administrationIsRefusedWhenTheCrossmatchExpiredAfterIssue()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();var u=issuedWithBothChecks(mvc);
  letExpire("blood_patient_evidence","evidence_id",u.crossmatch());
  refused("crossmatch-expired",mvc,u);
 }
 @Test void administrationIsRefusedWhenTheCrossmatchWasWithdrawnAfterIssue()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();var u=issuedWithBothChecks(mvc);
  revoke("blood_patient_evidence","evidence_id",u.crossmatch());
  refused("crossmatch-withdrawn",mvc,u);
  assertNotNull(admin().queryForObject("SELECT revoked_at FROM medicuria_operations.blood_patient_evidence WHERE evidence_id=?",java.sql.Timestamp.class,u.crossmatch()),"withdrawal record kept");
 }
 @Test void administrationIsRefusedWhenTheGroupingExpiredAfterIssue()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();var u=issuedWithBothChecks(mvc);
  letExpire("blood_patient_evidence","evidence_id",u.grouping());
  refused("grouping-expired",mvc,u);
 }
 @Test void administrationIsRefusedWhenTheCompatibilityPolicyWasWithdrawnAfterIssue()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();var u=issuedWithBothChecks(mvc);
  revoke("blood_compat_policy","policy_id",u.policy());
  refused("policy-withdrawn",mvc,u);
 }
 @Test void validAdministrationRecordsOneStartAndRetriesNeverAddAnother()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();var u=issuedWithBothChecks(mvc);
  roster(nurseA,otherFac,NA);as(nurseA,otherFac,NA);
  mvc.perform(post(U+"/"+u.id()+"/actions").contentType("application/json").content(json(act("ADMINISTER",6)))).andExpect(status().isNotFound());
  assertEquals(HELD,persisted(u),"another facility cannot start this unit");
  var start=act("ADMINISTER",6);
  // the same command delivered twice at once, then again
  var pool=java.util.concurrent.Executors.newFixedThreadPool(2);
  try{
   var a=pool.submit(()->administer(mvc,u,start));var b=pool.submit(()->administer(mvc,u,start));
   int s1=a.get(30,java.util.concurrent.TimeUnit.SECONDS).status(),s2=b.get(30,java.util.concurrent.TimeUnit.SECONDS).status();
   evidence("valid-start-delivered-twice-concurrently",s1,s2,persisted(u));
   assertEquals(200,s1);assertEquals(200,s2);
  }finally{pool.shutdownNow();}
  assertEquals(STARTED,persisted(u));
  assertEquals(200,administer(mvc,u,start).status());
  assertEquals(409,administer(mvc,u,act("ADMINISTER",6)).status(),"a new command cannot start the unit again");
  assertEquals(409,administer(mvc,u,act("ADMINISTER",7)).status());
  // a later withdrawal does not rewrite the recorded start, and a lost-response retry still reads that start back
  revoke("blood_patient_evidence","evidence_id",u.crossmatch());
  Reply late=administer(mvc,u,start);
  evidence("retry-after-later-withdrawal",late.status(),persisted(u));
  assertEquals(200,late.status());
  assertEquals(STARTED,persisted(u));
 }

 private static int pid(java.sql.Connection c)throws Exception{
  try(var s=c.createStatement();var rs=s.executeQuery("SELECT pg_backend_pid()")){rs.next();return rs.getInt(1);}
 }
 /** PostgreSQL's own answer to who waits for whom; returns the waiting backend, or 0 if the work finished without waiting. */
 private int waiterOn(int holder,java.util.concurrent.Future<?> work)throws Exception{
  for(int i=0;i<600;i++){
   var w=admin().queryForList("SELECT pid FROM pg_stat_activity WHERE ?=ANY(pg_blocking_pids(pid))",Integer.class,holder);
   if(!w.isEmpty())return w.getFirst();
   if(work.isDone())return 0;
   Thread.sleep(25);
  }
  throw new AssertionError("neither waiting nor finished");
 }
 private java.sql.Connection adminTx()throws Exception{
  var c=Objects.requireNonNull(admin().getDataSource()).getConnection();c.setAutoCommit(false);return c;
 }
 private void withdraw(java.sql.Connection c,UUID evidence)throws Exception{
  try(var s=c.prepareStatement("UPDATE medicuria_operations.blood_patient_evidence SET revoked_at=clock_timestamp() WHERE evidence_id=?")){
   s.setObject(1,evidence);assertEquals(1,s.executeUpdate());
  }
 }
 @Test void aStartThatRacesAWithdrawalInProgressWaitsForItAndIsRefused()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();var u=issuedWithBothChecks(mvc);
  var pool=java.util.concurrent.Executors.newSingleThreadExecutor();
  try(var lab=adminTx()){
   withdraw(lab,u.crossmatch());
   var start=pool.submit(()->administer(mvc,u,act("ADMINISTER",6)));
   int waiting=waiterOn(pid(lab),start);
   lab.commit();
   Reply r=start.get(30,java.util.concurrent.TimeUnit.SECONDS);String db=persisted(u);
   evidence("race-withdrawal-first","startWaitedForWithdrawal="+(waiting!=0),r.status(),db);
   assertEquals(HELD,db);
   assertEquals(409,r.status());
   assertTrue(waiting!=0,"the start must wait for the withdrawal to resolve");
  }finally{pool.shutdownNow();}
 }
 @Test void aWithdrawalTheLaboratoryRollsBackDoesNotBlockTheStart()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();var u=issuedWithBothChecks(mvc);
  var pool=java.util.concurrent.Executors.newSingleThreadExecutor();
  try(var lab=adminTx()){
   withdraw(lab,u.crossmatch());
   var start=pool.submit(()->administer(mvc,u,act("ADMINISTER",6)));
   waiterOn(pid(lab),start);
   lab.rollback();
   Reply r=start.get(30,java.util.concurrent.TimeUnit.SECONDS);
   evidence("race-withdrawal-rolled-back",r.status(),persisted(u));
   assertEquals(200,r.status());assertEquals(STARTED,persisted(u));
  }finally{pool.shutdownNow();}
 }
 @Test void aWithdrawalThatRacesAStartInProgressCommitsAfterItAndSeesIt()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();var u=issuedWithBothChecks(mvc);
  var pool=java.util.concurrent.Executors.newFixedThreadPool(2);
  try(var gate=adminTx();var lab=adminTx()){
   // Hold the start inside its own transaction: evidence checked, START inserted, audit insert waiting.
   try(var s=gate.createStatement()){s.execute("LOCK TABLE medicuria_operations.blood_audit_events IN SHARE MODE");}
   var start=pool.submit(()->administer(mvc,u,act("ADMINISTER",6)));
   int starter=waiterOn(pid(gate),start);
   assertTrue(starter!=0,"the start is paused before commit");
   // The withdrawal reports how many committed START rows it can see before it commits itself.
   var withdrawal=pool.submit(()->{
    withdraw(lab,u.crossmatch());
    try(var s=lab.prepareStatement("SELECT count(*) FROM medicuria_operations.blood_transfusion_events WHERE unit_id=? AND kind='START'")){
     s.setObject(1,u.unit());
     try(var rs=s.executeQuery()){rs.next();long seen=rs.getLong(1);lab.commit();return seen;}
    }
   });
   int waiting=waiterOn(starter,withdrawal);
   gate.commit();
   Reply r=start.get(30,java.util.concurrent.TimeUnit.SECONDS);
   long seen=withdrawal.get(30,java.util.concurrent.TimeUnit.SECONDS);
   Boolean ordered=admin().queryForObject("SELECT e.recorded_at<x.revoked_at FROM medicuria_operations.blood_transfusion_events e,medicuria_operations.blood_patient_evidence x "+
    "WHERE e.unit_id=? AND e.kind='START' AND x.evidence_id=?",Boolean.class,u.unit(),u.crossmatch());
   evidence("race-start-first","withdrawalWaitedForStart="+(waiting!=0),"startRowsCommittedBeforeWithdrawal="+seen,"startRecordedBeforeRevocation="+ordered,r.status(),persisted(u));
   assertEquals(200,r.status());assertEquals(STARTED,persisted(u));
   assertEquals(1L,seen,"the withdrawal must commit after the start it raced");
   assertTrue(waiting!=0,"the withdrawal must wait for the start to resolve");
   assertEquals(Boolean.TRUE,ordered);
  }finally{pool.shutdownNow();}
 }

 // ---------- contradictory laboratory results recorded after the reservation, without revoking the reserved row ----------
 private static final String XM_CONFLICT="crossmatch_incompatible",GRP_CONFLICT="patient_grouping_conflict";
 private void notIssued(String scenario,MockMvc mvc,Issued u,String error)throws Exception{
  issue(mvc,u,409,error);
  String db=persisted(u);evidence(scenario,error,db);
  assertEquals("unit=RESERVED/v3 reservation=ACTIVE start=0 administerAudit=0 administerOutbox=0 audits=3",db);
 }
 @Test void administrationIsRefusedWhenANewerIncompatibleCrossmatchExists()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();var u=issuedWithBothChecks(mvc);
  crossmatch(patient,u.unit(),"XM-BAD");
  refused("newer-incompatible-crossmatch",mvc,u,XM_CONFLICT);
 }
 @Test void anIncompatibleCrossmatchDoesNotBecomeCompatibleWhenItsValidityEnds()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();var u=issuedWithBothChecks(mvc);
  letExpire("blood_patient_evidence","evidence_id",crossmatch(patient,u.unit(),"XM-BAD"));
  refused("newer-incompatible-crossmatch-lapsed",mvc,u,XM_CONFLICT);
 }
 @Test void administrationIsRefusedWhenTheReservedCrossmatchIsCorrectedInPlace()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();var u=issuedWithBothChecks(mvc);
  admin().update("UPDATE medicuria_operations.blood_patient_evidence SET result_code='XM-BAD' WHERE evidence_id=?",u.crossmatch());
  refused("reserved-crossmatch-corrected",mvc,u,XM_CONFLICT);
 }
 @Test void administrationIsRefusedWhenANewerGroupingContradictsTheReservedOne()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();var u=issuedWithBothChecks(mvc);
  grouping(patient,"GRP-OTHER");
  refused("newer-contradictory-grouping",mvc,u,GRP_CONFLICT);
 }
 @Test void issueIsRefusedWhenANewerResultContradictsTheReservation()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();
  var u=reserved(mvc,true,"XM-OK","XM-OK");
  UUID bad=crossmatch(patient,u.unit(),"XM-BAD");
  notIssued("issue-newer-incompatible-crossmatch",mvc,u,XM_CONFLICT);
  revoke("blood_patient_evidence","evidence_id",bad);
  UUID other=grouping(patient,"GRP-OTHER");
  notIssued("issue-newer-contradictory-grouping",mvc,u,GRP_CONFLICT);
  // once the laboratory has resolved both discrepancies by withdrawing them, the unit can go out
  revoke("blood_patient_evidence","evidence_id",other);
  issue(mvc,u,200,null);
 }
 @Test void aRecordedCrossmatchCountsEvenWhenThePolicyDoesNotRequireOne()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();
  notIssued("issue-optional-crossmatch-incompatible",mvc,reserved(mvc,false,"XM-OK","XM-BAD"),XM_CONFLICT);
  notIssued("issue-optional-crossmatch-uninterpretable",mvc,reserved(mvc,false,null,"XM-OK"),XM_CONFLICT);
  issue(mvc,reserved(mvc,false,"XM-OK","XM-OK"),200,null);
  issue(mvc,reserved(mvc,false,null,null),200,null);
 }
 @Test void unrelatedSupersededOrAgreeingResultsDoNotBlockTheStart()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();var u=issuedWithBothChecks(mvc);
  var sibling=reserved(mvc,true,"XM-OK","XM-OK");
  crossmatch(patient,sibling.unit(),"XM-BAD");                    // same patient, another unit
  crossmatch(UUID.randomUUID(),u.unit(),"XM-BAD");                // same unit, another patient
  grouping(UUID.randomUUID(),"GRP-OTHER");                        // another patient
  crossmatch(patient,u.unit(),"XM-OK");grouping(patient,"GRP-R"); // repeats that agree
  revoke("blood_patient_evidence","evidence_id",crossmatch(patient,u.unit(),"XM-BAD")); // withdrawn by the laboratory
  UUID old=crossmatch(patient,u.unit(),"XM-BAD");                 // an earlier result whose validity has ended
  admin().update("UPDATE medicuria_operations.blood_patient_evidence SET valid_from=clock_timestamp()-interval '3 days',valid_until=clock_timestamp()-interval '1 hour' WHERE evidence_id=?",old);
  Reply r=administer(mvc,u,act("ADMINISTER",6));
  evidence("unrelated-results",r.status(),persisted(u));
  assertEquals(200,r.status());assertEquals(STARTED,persisted(u));
 }
 private void record(java.sql.Connection c,UUID unit,String code)throws Exception{
  UUID id=UUID.randomUUID();
  try(var s=c.prepareStatement("INSERT INTO medicuria_operations.blood_patient_evidence (evidence_id,cell_id,facility_id,patient_ref,kind,unit_id,result_code,group_code,external_ref,authority_issuer,approved_by,valid_from,valid_until) "+
   "VALUES(?,?,?,?,?,?,?,?,?,'synthetic-lab-ci',?,clock_timestamp(),clock_timestamp()+interval '2 hours')")){
   s.setObject(1,id);s.setObject(2,cell);s.setObject(3,fac);s.setObject(4,patient);s.setString(5,unit==null?"GROUPING":"CROSSMATCH");
   s.setObject(6,unit,java.sql.Types.OTHER);s.setString(7,unit==null?null:code);s.setString(8,unit==null?code:null);s.setString(9,"LABRACE-"+id);s.setObject(10,authority);
   assertEquals(1,s.executeUpdate());
  }
 }
 private void resultFirst(String scenario,boolean crossmatch)throws Exception{
  pgOnly();rosterAll();var mvc=mvc();var u=issuedWithBothChecks(mvc);
  var pool=java.util.concurrent.Executors.newSingleThreadExecutor();
  try(var lab=adminTx()){
   record(lab,crossmatch?u.unit():null,crossmatch?"XM-BAD":"GRP-OTHER");
   var start=pool.submit(()->administer(mvc,u,act("ADMINISTER",6)));
   int waiting=waiterOn(pid(lab),start);
   lab.commit();
   Reply r=start.get(30,java.util.concurrent.TimeUnit.SECONDS);String db=persisted(u);
   evidence(scenario,"startWaitedForResult="+(waiting!=0),r.status(),field(r.body(),"error"),db);
   assertEquals(HELD,db);assertEquals(409,r.status());
   assertEquals(crossmatch?XM_CONFLICT:GRP_CONFLICT,field(r.body(),"error"));
   assertTrue(waiting!=0,"the start must wait for the result being recorded");
  }finally{pool.shutdownNow();}
 }
 private void startFirst(String scenario,boolean crossmatch)throws Exception{
  pgOnly();rosterAll();var mvc=mvc();var u=issuedWithBothChecks(mvc);
  var pool=java.util.concurrent.Executors.newFixedThreadPool(2);
  try(var gate=adminTx();var lab=adminTx()){
   try(var s=gate.createStatement()){s.execute("LOCK TABLE medicuria_operations.blood_audit_events IN SHARE MODE");}
   var start=pool.submit(()->administer(mvc,u,act("ADMINISTER",6)));
   int starter=waiterOn(pid(gate),start);
   assertTrue(starter!=0,"the start is paused before commit");
   var result=pool.submit(()->{
    record(lab,crossmatch?u.unit():null,crossmatch?"XM-BAD":"GRP-OTHER");
    try(var s=lab.prepareStatement("SELECT count(*) FROM medicuria_operations.blood_transfusion_events WHERE unit_id=? AND kind='START'")){
     s.setObject(1,u.unit());
     try(var rs=s.executeQuery()){rs.next();long seen=rs.getLong(1);lab.commit();return seen;}
    }
   });
   int waiting=waiterOn(starter,result);
   gate.commit();
   Reply r=start.get(30,java.util.concurrent.TimeUnit.SECONDS);
   long seen=result.get(30,java.util.concurrent.TimeUnit.SECONDS);
   evidence(scenario,"resultWaitedForStart="+(waiting!=0),"startRowsCommittedBeforeResult="+seen,r.status(),persisted(u));
   assertEquals(200,r.status());assertEquals(STARTED,persisted(u));
   assertEquals(1L,seen,"the result must commit after the start it raced");
   assertTrue(waiting!=0,"the result must wait for the start to resolve");
  }finally{pool.shutdownNow();}
 }
 @Test void aStartThatRacesAnIncompatibleCrossmatchBeingRecordedWaitsAndIsRefused()throws Exception{resultFirst("race-crossmatch-first",true);}
 @Test void aStartThatRacesAContradictoryGroupingBeingRecordedWaitsAndIsRefused()throws Exception{resultFirst("race-grouping-first",false);}
 @Test void anIncompatibleCrossmatchThatRacesAStartCommitsAfterItAndSeesIt()throws Exception{startFirst("race-start-before-crossmatch",true);}
 @Test void aContradictoryGroupingThatRacesAStartCommitsAfterItAndSeesIt()throws Exception{startFirst("race-start-before-grouping",false);}
 /** The laboratory records the new row before withdrawing the old one, in one transaction: unit lock, then patient lock, as the start does. */
 @Test void aReplacementInOneTransactionRacingAStartNeverDeadlocks()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();var u=issuedWithBothChecks(mvc);
  var pool=java.util.concurrent.Executors.newSingleThreadExecutor();
  try(var lab=adminTx()){
   record(lab,u.unit(),"XM-BAD");
   var start=pool.submit(()->administer(mvc,u,act("ADMINISTER",6)));
   assertTrue(waiterOn(pid(lab),start)!=0);
   withdraw(lab,u.crossmatch());
   lab.commit();
   Reply r=start.get(30,java.util.concurrent.TimeUnit.SECONDS);
   evidence("race-replacement",r.status(),field(r.body(),"error"),persisted(u));
   assertEquals(409,r.status());assertEquals(HELD,persisted(u));
  }finally{pool.shutdownNow();}
 }

 /** W5-03: grouping and crossmatch typed by one person count only after a DIFFERENT person verifies them; then reserve works without any fixture evidence. */
 @Test void labResultsRecordedByOneVerifiedByAnotherUnlockReservation()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();var json=JsonMapper.builder().build();
  policyStorage("STORE-L");policyScreening("PROD-LAB","T_ALPHA","R-OK");policyScreening("PROD-LAB","T_BETA","R-OK");
  policyCompat("PROD-LAB","GRP-R","GRP-U",true,"XM-OK");
  String id=create(mvc,intakeBody("UNIT-LAB-"+UUID.randomUUID(),"PROD-LAB","GRP-U",true));
  step(mvc,id,reviewer,REV,with(act("SCREEN_REVIEW",1),"storageCode","STORE-L"),200,null);
  UUID pat=UUID.randomUUID();String L="/api/v1/operations/M15/lab-results";
  step(mvc,id,clinic,CLIN,with(act("RESERVE",2),"patientRef",pat,"requestRef","REQ-L"),409,"patient_grouping_evidence_required");
  String until=Instant.now().plusSeconds(7200).toString();
  String grouping=json.writeValueAsString(Map.of("commandId",UUID.randomUUID().toString(),"kind","GROUPING","patientRef",pat.toString(),"groupCode","GRP-R","sampleRef","SAMPLE-1","validUntil",until));
  as(reviewer,fac,REV);
  mvc.perform(post(L).contentType("application/json").content(grouping)).andExpect(status().isForbidden());
  as(intake,fac,"m15:read","m15:intake","m15:screen_review");
  String g=mvc.perform(post(L).contentType("application/json").content(grouping)).andExpect(status().isCreated()).andExpect(jsonPath("$.status").value("RECORDED")).andReturn().getResponse().getContentAsString();
  String gid=(String)json.readValue(g,Map.class).get("resultId");
  mvc.perform(post(L).contentType("application/json").content(grouping)).andExpect(status().isCreated()).andExpect(jsonPath("$.resultId").value(gid)); // replay
  // recorded but not verified: still no evidence
  step(mvc,id,clinic,CLIN,with(act("RESERVE",2),"patientRef",pat,"requestRef","REQ-L"),409,"patient_grouping_evidence_required");
  as(intake,fac,"m15:read","m15:intake","m15:screen_review");
  mvc.perform(post(L+"/"+gid+"/decision").contentType("application/json").content("{\"expectedVersion\":1,\"decision\":\"VERIFY\"}")).andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("second_person_required"));
  as(reviewer,fac,REV);
  mvc.perform(post(L+"/"+gid+"/decision").contentType("application/json").content("{\"expectedVersion\":2,\"decision\":\"VERIFY\"}")).andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("stale_version"));
  mvc.perform(post(L+"/"+gid+"/decision").contentType("application/json").content("{\"expectedVersion\":1,\"decision\":\"VERIFY\"}")).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("VERIFIED"));
  assertEquals(reviewer,admin().queryForObject("SELECT e.approved_by FROM medicuria_operations.blood_patient_evidence e JOIN medicuria_operations.blood_lab_results l ON l.evidence_id=e.evidence_id WHERE l.result_id=?::uuid",UUID.class,gid));
  step(mvc,id,clinic,CLIN,with(act("RESERVE",2),"patientRef",pat,"requestRef","REQ-L"),409,"crossmatch_evidence_required");
  as(intake,fac,"m15:read","m15:intake");
  String xm=mvc.perform(post(L).contentType("application/json").content(json.writeValueAsString(Map.of("commandId",UUID.randomUUID().toString(),"kind","CROSSMATCH","patientRef",pat.toString(),
   "unitId",id,"resultCode","XM-OK","sampleRef","SAMPLE-1","validUntil",until)))).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
  String xid=(String)json.readValue(xm,Map.class).get("resultId");
  as(reviewer,fac,REV);
  mvc.perform(post(L+"/"+xid+"/decision").contentType("application/json").content("{\"expectedVersion\":1,\"decision\":\"VERIFY\"}")).andExpect(status().isOk());
  step(mvc,id,clinic,CLIN,with(act("RESERVE",2),"patientRef",pat,"requestRef","REQ-L"),200,null);
  // withdrawing the verified crossmatch blocks the issue
  as(reviewer,fac,REV);
  mvc.perform(post(L+"/"+xid+"/decision").contentType("application/json").content("{\"expectedVersion\":2,\"decision\":\"REVOKE\",\"reasonCode\":\"WRONG_SAMPLE\"}")).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("REVOKED"));
  step(mvc,id,issuer,ISS,with(act("ISSUE",3),"receiverId",courier,"transportRef","TR-L"),409,"evidence_revoked_or_expired");
  assertThrows(Exception.class,()->admin().update("DELETE FROM medicuria_operations.blood_lab_results WHERE result_id=?::uuid",gid),"the record is permanent");
 }

 /** V1334: with a doctor's signed release the blood bank reserves only a unit the hospital's rules name; issue and both bedside checks stay. */
 @Test void emergencyReleaseUsesOnlyTheUnitsTheHospitalNamesAndKeepsTheBedsideChecks()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();
  policyStorage("STORE-E");policyScreening("PROD-E","T_ALPHA","R-OK");policyScreening("PROD-E","T_BETA","R-OK");
  String ref="UNIT-EMG-"+UUID.randomUUID();
  String id=create(mvc,intakeBody(ref,"PROD-E","GRP-U",true)),other=create(mvc,intakeBody("UNIT-EMG-"+UUID.randomUUID(),"PROD-E","GRP-V",true));
  for(String u:List.of(id,other))step(mvc,u,reviewer,REV,with(act("SCREEN_REVIEW",1),"storageCode","STORE-E"),200,null);
  var ds=runtime();var jdbc=new JdbcTemplate(ds);
  var requests=new BloodRequestStore(jdbc,new DataSourceTransactionManager(ds),JsonMapper.builder().build(),"medicuria_operations_runtime");
  var doctor=new org.medicuria.operations.domain.OperationWorkflow.Actor(physician,cell,fac,Set.of("m15:read","m15:request","m15:reaction_review"));
  UUID pat=UUID.randomUUID();
  var unsigned=requests.create(doctor,new BloodRequestStore.NewRequest(UUID.randomUUID(),pat,"PACKED_RED_CELLS",1,"EMERGENCY",null,"Massive bleeding, synthetic test",false,null,null));
  step(mvc,id,clinic,CLIN,with(act("RESERVE",2),"patientRef",pat,"requestRef",unsigned.requestId().toString()),409,"patient_grouping_evidence_required");
  var signed=requests.create(doctor,new BloodRequestStore.NewRequest(UUID.randomUUID(),pat,"PACKED_RED_CELLS",1,"EMERGENCY",null,"Massive bleeding, synthetic test",false,null,"Cannot wait, synthetic test"));
  assertEquals(physician,signed.emergencySignedBy());
  String req=signed.requestId().toString();
  step(mvc,id,clinic,CLIN,with(act("RESERVE",2),"patientRef",pat,"requestRef",req),409,"emergency_units_not_configured");
  as(clinic,fac,CLIN);assertTrue(mvc.perform(get("/api/v1/operations/M15/policy-status")).andReturn().getResponse().getContentAsString().contains("\"emergencyRules\":0"),"the screens can say that no unit is named");
  policyCompat("PROD-E","GROUP_NOT_KNOWN","GRP-U",false,null);
  step(mvc,other,clinic,CLIN,with(act("RESERVE",2),"patientRef",pat,"requestRef",req),409,"emergency_unit_not_allowed");
  step(mvc,id,clinic,CLIN,with(act("RESERVE",2),"patientRef",UUID.randomUUID(),"requestRef",req),409,"patient_grouping_evidence_required");
  step(mvc,id,clinic,CLIN,with(act("RESERVE",2),"patientRef",pat,"requestRef",req),200,null);
  assertTrue(view(mvc,clinic,CLIN,id).contains("\"emergencyRelease\":true"));
  // a crossmatch recorded since, without an accepted result, stops the issue
  UUID bad=crossmatch(pat,UUID.fromString(id),"XM-BAD");
  step(mvc,id,issuer,ISS,with(act("ISSUE",3),"receiverId",courier,"transportRef","TR-E"),409,"crossmatch_incompatible");
  admin().update("UPDATE medicuria_operations.blood_patient_evidence SET revoked_at=clock_timestamp() WHERE evidence_id=?",bad);
  step(mvc,id,issuer,ISS,with(act("ISSUE",3),"receiverId",courier,"transportRef","TR-E"),200,null);
  step(mvc,id,nurseA,NA,with(act("BEDSIDE_CHECK",4),"scannedUnitRef",ref,"scannedPatientRef",pat),200,null);
  step(mvc,id,nurseA,NA,act("ADMINISTER",5),409,"bedside_checks_incomplete");
  step(mvc,id,nurseB,NB,with(act("BEDSIDE_CHECK",5),"scannedUnitRef",ref,"scannedPatientRef",pat),200,null);
  step(mvc,id,nurseA,NA,act("ADMINISTER",6),200,null);
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.blood_emergency_releases SET reason='changed' WHERE request_id=?",signed.requestId()));
 }

 /** V1334: one person validates only while the hospital allows it; the row says so and another person confirms it afterwards. */
 @Test void onePersonValidatesALaboratoryResultOnlyWhenTheHospitalAllowsIt()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();var json=JsonMapper.builder().build();String L="/api/v1/operations/M15/lab-results";
  String[] both={"m15:read","m15:intake","m15:screen_review"};
  as(intake,fac,both);
  String made=mvc.perform(post(L).contentType("application/json").content(json.writeValueAsString(Map.of("commandId",UUID.randomUUID().toString(),"kind","GROUPING","patientRef",UUID.randomUUID().toString(),
   "groupCode","GRP-R","sampleRef","SAMPLE-ONE","validUntil",Instant.now().plusSeconds(7200).toString())))).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
  String rid=(String)json.readValue(made,Map.class).get("resultId"),D=L+"/"+rid+"/decision";
  mvc.perform(post(D).contentType("application/json").content("{\"expectedVersion\":1,\"decision\":\"VERIFY\"}")).andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("second_person_required"));
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M15','blood_lab_one_person_allowed','1'::jsonb,?)",cell,fac,authority);
  mvc.perform(post(D).contentType("application/json").content("{\"expectedVersion\":1,\"decision\":\"VERIFY\"}")).andExpect(status().isOk())
   .andExpect(jsonPath("$.status").value("VERIFIED")).andExpect(jsonPath("$.singlePerson").value(true));
  mvc.perform(post(D).contentType("application/json").content("{\"expectedVersion\":2,\"decision\":\"CONFIRM\"}")).andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("second_person_required"));
  as(reviewer,fac,REV);
  mvc.perform(post(D).contentType("application/json").content("{\"expectedVersion\":2,\"decision\":\"CONFIRM\"}")).andExpect(status().isOk()).andExpect(jsonPath("$.secondCheckedBy").value(reviewer.toString()));
  mvc.perform(post(D).contentType("application/json").content("{\"expectedVersion\":3,\"decision\":\"CONFIRM\"}")).andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("second_check_not_needed"));
 }
 /** A colleague with the second check releases a bag somebody else received; never their own, and not when the hospital keeps it to the reviewer. */
 @Test void aColleagueReleasesAScreenedBagNeverTheirOwn()throws Exception{
  // The person who received the bag also holds the second check: the refusal is then about their own bag, not about the right.
  pgOnly();roster(intake,fac,"m15:read","m15:intake","m15:screen_review","m15:second_check");rosterAll();var mvc=mvc();String[] tech={"m15:read","m15:intake","m15:second_check"};UUID colleague=UUID.randomUUID();
  roster(colleague,fac,tech);
  policyStorage("STORE-C");policyScreening("PROD-C","T_ALPHA","R-OK");policyScreening("PROD-C","T_BETA","R-OK");
  String id=create(mvc,intakeBody("UNIT-COL-"+UUID.randomUUID(),"PROD-C","GRP-1",true));
  step(mvc,id,intake,tech,with(act("SCREEN_REVIEW",1),"storageCode","STORE-C"),409,"maker_checker_denied");
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M15','blood_second_check_by_colleague','0'::jsonb,?)",cell,fac,authority);
  step(mvc,id,colleague,tech,with(act("SCREEN_REVIEW",1),"storageCode","STORE-C"),403,null);
  admin().update("UPDATE medicuria_operations.facility_settings SET value='1'::jsonb,version=version+1 WHERE cell_id=? AND facility_id=? AND setting_key='blood_second_check_by_colleague'",cell,fac);
  step(mvc,id,colleague,tech,with(act("SCREEN_REVIEW",1),"storageCode","STORE-C"),200,null);
  assertTrue(view(mvc,colleague,tech,id).contains("\"state\":\"AVAILABLE\""));
 }
 /** A colleague of the blood bank who holds the second check checks another person's result; their own only where the hospital lets one person do both. */
 @Test void aColleagueDoesTheSecondCheckNeverTheirOwn()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();String L="/api/v1/operations/M15/lab-results";
  String[] tech={"m15:read","m15:intake","m15:second_check"};UUID technician=UUID.randomUUID(),colleague=UUID.randomUUID();
  roster(technician,fac,tech);roster(colleague,fac,tech);
  as(technician,fac,tech);
  String made=mvc.perform(post(L).contentType("application/json").content(json(Map.of("commandId",UUID.randomUUID().toString(),"kind","GROUPING","patientRef",UUID.randomUUID().toString(),
   "groupCode","GRP-R","sampleRef","SAMPLE-TWO","validUntil",Instant.now().plusSeconds(7200).toString())))).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
  String D=L+"/"+field(made,"resultId")+"/decision",verify="{\"expectedVersion\":1,\"decision\":\"VERIFY\"}";
  mvc.perform(post(D).contentType("application/json").content(verify)).andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("second_person_required"));
  as(colleague,fac,tech);
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M15','blood_second_check_by_colleague','0'::jsonb,?)",cell,fac,authority);
  mvc.perform(post(D).contentType("application/json").content(verify)).andExpect(status().isForbidden());
  admin().update("UPDATE medicuria_operations.facility_settings SET value='1'::jsonb,version=version+1 WHERE cell_id=? AND facility_id=? AND setting_key='blood_second_check_by_colleague'",cell,fac);
  mvc.perform(post(D).contentType("application/json").content(verify)).andExpect(status().isOk()).andExpect(jsonPath("$.decidedBy").value(colleague.toString())).andExpect(jsonPath("$.singlePerson").value(false));
  mvc.perform(post(D).contentType("application/json").content("{\"expectedVersion\":2,\"decision\":\"REVOKE\",\"reasonCode\":\"WRONG_SAMPLE\"}")).andExpect(status().isForbidden());
  // One technician at night: with the hospital's choice, the second check is enough to validate one's own result; the row says so.
  as(technician,fac,tech);
  String own=mvc.perform(post(L).contentType("application/json").content(json(Map.of("commandId",UUID.randomUUID().toString(),"kind","GROUPING","patientRef",UUID.randomUUID().toString(),
   "groupCode","GRP-R","sampleRef","SAMPLE-NIGHT","validUntil",Instant.now().plusSeconds(7200).toString())))).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M15','blood_lab_one_person_allowed','1'::jsonb,?)",cell,fac,authority);
  mvc.perform(post(L+"/"+field(own,"resultId")+"/decision").contentType("application/json").content(verify)).andExpect(status().isOk()).andExpect(jsonPath("$.singlePerson").value(true));
 }

 /** The doctor cancels after a bag was kept: the bag is free for another patient at once, the blood bank is told, a retry changes nothing. */
 @Test void cancellingARequestFreesItsBagAndTellsTheBloodBank()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();UUID doctor=UUID.randomUUID();roster(doctor,fac,"m15:request");
  List<UUID> told=new ArrayList<>();
  org.medicuria.operations.api.SystemMessages messages=(by,module,command,to,title,text,locale)->{told.add(to);return UUID.randomUUID();};
  var ds=runtime();var requests=new BloodRequestStore(new JdbcTemplate(ds),new DataSourceTransactionManager(ds),JsonMapper.builder().build(),"medicuria_operations_runtime",messages);
  var asks=new org.medicuria.operations.domain.OperationWorkflow.Actor(doctor,cell,fac,Set.of("m15:request"));
  var made=requests.create(asks,new BloodRequestStore.NewRequest(UUID.randomUUID(),patient,"PACKED_RED_CELLS",1,"ROUTINE",null,"Planned, synthetic test",true,null,null));
  Issued bag=reserved(mvc,false,null,null);
  step(mvc,bag.id(),clinic,new String[]{"m15:read","m15:reserve"},act("RELEASE_RESERVATION",3),200,null);
  step(mvc,bag.id(),clinic,new String[]{"m15:read","m15:reserve"},with(act("RESERVE",4),"patientRef",patient,"requestRef",made.requestId().toString()),200,null);
  var cancel=new BloodRequestStore.Decision(UUID.randomUUID(),2,"CANCEL",null);
  assertThrows(RuntimeException.class,()->requests.decide(asks,made.requestId(),new BloodRequestStore.Decision(UUID.randomUUID(),1,"CANCEL",null)));
  assertEquals("RESERVED",admin().queryForObject("SELECT state FROM medicuria_operations.blood_units WHERE unit_id=?",String.class,bag.unit()),"a refused cancellation keeps the bag");
  assertEquals("CANCELLED",requests.decide(asks,made.requestId(),cancel).status());
  long before=audits(bag.unit());
  assertEquals("CANCELLED",requests.decide(asks,made.requestId(),cancel).status());
  assertEquals("AVAILABLE",admin().queryForObject("SELECT state FROM medicuria_operations.blood_units WHERE unit_id=?",String.class,bag.unit()));
  assertEquals(0L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.blood_reservations WHERE unit_id=? AND status='ACTIVE'",Long.class,bag.unit()));
  assertEquals(6L,before);assertEquals(before,audits(bag.unit()));
  assertEquals(List.of(clinic),told);
 }
 /** The group of one patient is found however many later results there are; another patient's and another facility's are not in the answer. */
 @Test void theResultsOfOnePatientAreReadDirectly()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();var json=JsonMapper.builder().build();String L="/api/v1/operations/M15/lab-results";UUID pat=UUID.randomUUID();
  as(intake,fac,"m15:read","m15:intake");
  for(UUID p:List.of(pat,UUID.randomUUID(),UUID.randomUUID()))mvc.perform(post(L).contentType("application/json").content(json.writeValueAsString(Map.of("commandId",UUID.randomUUID().toString(),"kind","GROUPING",
   "patientRef",p.toString(),"groupCode","GRP-R","sampleRef","S-"+p,"validUntil",Instant.now().plusSeconds(7200).toString())))).andExpect(status().isCreated());
  mvc.perform(get(L).param("limit","1").param("patientRef",pat.toString())).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1))
   .andExpect(jsonPath("$[0].patientRef").value(pat.toString())).andExpect(jsonPath("$[0].askedPatientRef").value(pat.toString()));
  mvc.perform(get(L).param("patientRef",UUID.randomUUID().toString())).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
  as(clinic,fac,"m15:request");mvc.perform(get(L).param("patientRef",pat.toString())).andExpect(status().isForbidden());
 }
 /** What the registry tells about two records of one person (V1810), as its relay stores it. */
 private void told(UUID closed,String kind,UUID kept,long revision){
  admin().update("INSERT INTO medicuria_operations.patient_facts(event_id,cell_id,facility_id,patient_ref,kind,kept_ref,revision,received_by) VALUES(?,?,?,?,?,?,?,?)",UUID.randomUUID(),cell,fac,closed,kind,kept,revision,authority);
 }
 /** Two records of one person with two different verified groups: no bag is kept until the laboratory settles it, or until the merge is undone. */
 @Test void aMergedRecordWithAnotherGroupStopsTheReservationUntilTheMergeIsUndone()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();UUID closed=UUID.randomUUID();String product="PROD-MG-"+UUID.randomUUID();
  policyStorage("STORE-MG");policyScreening(product,"T_ALPHA","R-OK");policyCompat(product,"GRP-R","GRP-U",false,null);
  grouping(patient,"GRP-R");grouping(closed,"GRP-OTHER");
  String id=create(mvc,with(intakeBody("UNIT-MG-"+UUID.randomUUID(),product,"GRP-U",false),"results",List.of(Map.of("testCode","T_ALPHA","resultCode","R-OK"))));
  step(mvc,id,reviewer,REV,with(act("SCREEN_REVIEW",1),"storageCode","STORE-MG"),200,null);
  told(closed,"MERGED",patient,2);
  step(mvc,id,clinic,CLIN,with(act("RESERVE",2),"patientRef",patient,"requestRef","REQ-MG"),409,GRP_CONFLICT);
  told(closed,"UNMERGED",patient,3);
  step(mvc,id,clinic,CLIN,with(act("RESERVE",2),"patientRef",patient,"requestRef","REQ-MG"),200,null);
 }
 /** A group known only under the closed record is not used by itself: the sample is grouped again under the record that was kept. */
 @Test void aGroupKnownOnlyUnderTheClosedRecordIsNotUsed()throws Exception{
  pgOnly();rosterAll();var mvc=mvc();UUID closed=UUID.randomUUID();String product="PROD-MC-"+UUID.randomUUID();
  policyStorage("STORE-MC");policyScreening(product,"T_ALPHA","R-OK");policyCompat(product,"GRP-R","GRP-U",false,null);grouping(closed,"GRP-R");
  String id=create(mvc,with(intakeBody("UNIT-MC-"+UUID.randomUUID(),product,"GRP-U",false),"results",List.of(Map.of("testCode","T_ALPHA","resultCode","R-OK"))));
  step(mvc,id,reviewer,REV,with(act("SCREEN_REVIEW",1),"storageCode","STORE-MC"),200,null);
  told(closed,"MERGED",patient,2);
  step(mvc,id,clinic,CLIN,with(act("RESERVE",2),"patientRef",patient,"requestRef","REQ-MC"),409,"patient_grouping_evidence_required");
 }
}
