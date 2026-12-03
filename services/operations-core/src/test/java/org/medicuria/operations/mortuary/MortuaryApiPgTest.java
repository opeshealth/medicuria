package org.medicuria.operations.mortuary;

import java.time.Instant;
import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.AfterEach;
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
import org.medicuria.operations.OperationsErrors;
import org.medicuria.operations.WorkforceAdmission;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * M27 HTTP controller layer (MortuaryApi + OperationsErrors) over the REAL authoritative workforce admission and the real store
 * on PostgreSQL 18.6 as the restricted runtime role. The JWT is placed in the security context the way the resource-server filter
 * would after signature verification (that filter chain is not under test here). Synthetic identities and references only.
 */
final class MortuaryApiPgTest {
 private final UUID cell=UUID.randomUUID(),fac=UUID.randomUUID(),otherFac=UUID.randomUUID();
 private final UUID intake=UUID.randomUUID(),officer=UUID.randomUUID(),receiver=UUID.randomUUID(),reviewer=UUID.randomUUID(),issuer=UUID.randomUUID(),authority=UUID.randomUUID();
 private static void pgOnly(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private DataSource runtime(){return new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));}
 private JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private MockMvc mvc(){
  var ds=runtime();var jdbc=new JdbcTemplate(ds);var tm=new DataSourceTransactionManager(ds);
  var store=new MortuaryStore(jdbc,tm,JsonMapper.builder().build(),"medicuria_operations_runtime");
  return MockMvcBuilders.standaloneSetup(new MortuaryApi(new WorkforceAdmission(jdbc,tm),store)).setControllerAdvice(new OperationsErrors())
   .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver()).build();
 }
 @AfterEach void clear(){SecurityContextHolder.clearContext();}
 private void as(UUID actor,UUID facility,long revision,String...perms){
  Instant now=Instant.now();
  Jwt jwt=Jwt.withTokenValue("synthetic-jwt-verified-upstream").header("alg","RS256").subject(actor.toString()).issuedAt(now.minusSeconds(30)).expiresAt(now.plusSeconds(600))
   .claim("medicuria_cell",cell.toString()).claim("medicuria_facility",facility.toString()).claim("medicuria_permissions",List.of(perms))
   .claim("medicuria_grant_expires",now.getEpochSecond()+600).claim("medicuria_grant_revision",revision).build();
  SecurityContextHolder.getContext().setAuthentication(new JwtAuthenticationToken(jwt));
 }
 private void roster(UUID actor,UUID facility,String...perms){
  admin().update("INSERT INTO medicuria_operations.workforce_grants (cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref) "+
   "VALUES(?,?,?,1,?,true,clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 hour',clock_timestamp()+interval '2 hours',?,'signed-workforce-m27-http-ci') ON CONFLICT(cell_id,facility_id,actor_id) DO NOTHING",
   cell,facility,actor,perms,authority);
 }
 private void evidence(UUID subject,UUID caseId,String action,long version,String kind,String ref,String storage,String recipient){
  UUID recv=Set.of("STORAGE_SAFE","CUSTODY_ACCEPTED").contains(kind)?receiver:null;
  admin().update("INSERT INTO medicuria_operations.mortuary_authority_evidence (proof_id,cell_id,facility_id,decedent_ref,case_id,for_action,expected_version,proof_kind,external_ref,authority_issuer,approved_by,valid_from,valid_until,digest_sha256,storage_code,receiving_staff_id,witness_staff_id,recipient_ref) "+
   "VALUES(?,?,?,?,?,?,?,?,?,'synthetic-authority-ci',?,clock_timestamp()-interval '5 minutes',clock_timestamp()+interval '2 hours',repeat('a',64),?,?,NULL,?)",
   UUID.randomUUID(),cell,fac,subject,caseId,action,version,kind,ref,issuer,storage,recv,recipient);
 }
 private static String json(Map<String,Object> m){return JsonMapper.builder().build().writeValueAsString(m);}
 private static String field(String body,String key){var m=java.util.regex.Pattern.compile("\""+key+"\":\"?([^\",}]*)").matcher(body);return m.find()?m.group(1):null;}
 private Map<String,Object> intakeBody(UUID subject,UUID command){
  var m=new LinkedHashMap<String,Object>();m.put("decedentRef",subject);m.put("intakeRef","INCOMING-HTTP-M27");m.put("deathRef","DEATH-HTTP-M27");m.put("originatingUnitRef","UNIT-ICU");
  m.put("authorizationRef","INTAKE-AUTH-HTTP");m.put("belongingsSealRef","BELONG-SEAL-HTTP");m.put("receivingStaffId",receiver);if(command!=null)m.put("commandId",command);return m;
 }
 private Map<String,Object> actionBody(String action,long version,String proof,UUID command){
  var m=new LinkedHashMap<String,Object>();m.put("action",action);m.put("expectedVersion",version);m.put("evidenceRef",proof);if(command!=null)m.put("commandId",command);return m;
 }

 @Test void httpIntakeIdentifyReadsAndNegativeSecurityCasesRunThroughRealAdmissionAndRls()throws Exception{
  pgOnly();
  roster(intake,fac,"m27:intake");roster(officer,fac,"m27:read","m27:identify");roster(reviewer,fac,"m27:read","m27:review");roster(receiver,fac,"m27:custody_receive");
  var mvc=mvc();UUID subject=UUID.randomUUID(),cmd=UUID.randomUUID();
  evidence(subject,null,"RECEIVE",0,"DEATH_CONFIRMED","DEATH-HTTP-M27",null,null);
  evidence(subject,null,"RECEIVE",0,"IDENTITY_ATTESTED","INCOMING-HTTP-M27",null,null);
  evidence(subject,null,"RECEIVE",0,"INTAKE_AUTHORIZED","INTAKE-AUTH-HTTP",null,null);
  evidence(subject,null,"RECEIVE",0,"BELONGINGS_SEALED","BELONG-SEAL-HTTP",null,null);

  as(intake,fac,1,"m27:intake");
  mvc.perform(post("/api/v1/operations/M27/cases").contentType("application/json").content(json(intakeBody(subject,null)))).andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("idempotency_key_required"));
  as(intake,fac,1,"m27:intake","m27:authorize");  // permission claim beyond the roster grant -> refused
  mvc.perform(post("/api/v1/operations/M27/cases").contentType("application/json").content(json(intakeBody(subject,cmd)))).andExpect(status().isForbidden()).andExpect(jsonPath("$.error").value("workforce_grant_not_current"));
  as(intake,fac,7,"m27:intake");                   // wrong grant revision -> refused
  mvc.perform(post("/api/v1/operations/M27/cases").contentType("application/json").content(json(intakeBody(subject,cmd)))).andExpect(status().isForbidden());
  as(intake,otherFac,1,"m27:intake");              // roster exists only for the home facility -> refused
  mvc.perform(post("/api/v1/operations/M27/cases").contentType("application/json").content(json(intakeBody(subject,cmd)))).andExpect(status().isForbidden());
  as(officer,fac,1,"m27:read","m27:identify");     // right facility, wrong permission for intake
  mvc.perform(post("/api/v1/operations/M27/cases").contentType("application/json").content(json(intakeBody(subject,cmd)))).andExpect(status().isForbidden());
  assertEquals(0L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.mortuary_cases WHERE decedent_ref=?",Long.class,subject),"refusals wrote nothing");

  as(intake,fac,1,"m27:intake");
  var created=mvc.perform(post("/api/v1/operations/M27/cases").contentType("application/json").content(json(intakeBody(subject,cmd)))).andExpect(status().isCreated()).andExpect(jsonPath("$.state").value("RECEIVED")).andExpect(jsonPath("$.version").value(1)).andReturn().getResponse().getContentAsString();
  String caseId=field(created,"caseId");assertNotNull(caseId);
  var replay=mvc.perform(post("/api/v1/operations/M27/cases").contentType("application/json").content(json(intakeBody(subject,cmd)))).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
  assertEquals(caseId,field(replay,"caseId"),"same commandId replays the same case");
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.mortuary_cases WHERE decedent_ref=?",Long.class,subject));
  var changed=intakeBody(subject,cmd);changed.put("deathRef","CHANGED-DEATH");
  mvc.perform(post("/api/v1/operations/M27/cases").contentType("application/json").content(json(changed))).andExpect(status().isConflict());

  // actions: validation, stale version, wrong permission, success
  as(officer,fac,1,"m27:read","m27:identify");
  String actions="/api/v1/operations/M27/cases/"+caseId+"/actions";
  mvc.perform(post(actions).contentType("application/json").content(json(actionBody("IDENTIFY",0,"ID-HTTP",UUID.randomUUID())))).andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("invalid_mortuary_action"));
  mvc.perform(post(actions).contentType("application/json").content(json(actionBody("IDENTIFY",1,"ID-HTTP",null)))).andExpect(status().isBadRequest());
  mvc.perform(post(actions).contentType("application/json").content(json(actionBody("IDENTIFY",1,"ID-HTTP-MISSING-PROOF",UUID.randomUUID())))).andExpect(status().isForbidden());
  evidence(subject,UUID.fromString(caseId),"IDENTIFY",1,"IDENTITY_VERIFIED","ID-HTTP",null,null);
  as(reviewer,fac,1,"m27:read","m27:review");
  mvc.perform(post(actions).contentType("application/json").content(json(actionBody("IDENTIFY",1,"ID-HTTP",UUID.randomUUID())))).andExpect(status().isForbidden());
  as(officer,fac,1,"m27:read","m27:identify");
  mvc.perform(post(actions).contentType("application/json").content(json(actionBody("IDENTIFY",5,"ID-HTTP",UUID.randomUUID())))).andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("stale_version"));
  mvc.perform(post(actions).contentType("application/json").content(json(actionBody("IDENTIFY",1,"ID-HTTP",UUID.randomUUID())))).andExpect(status().isOk()).andExpect(jsonPath("$.state").value("IDENTIFIED")).andExpect(jsonPath("$.version").value(2));
  mvc.perform(post(actions).contentType("application/json").content(json(actionBody("IDENTIFY",2,"ID-HTTP",UUID.randomUUID())))).andExpect(status().isForbidden());  // wrong state

  // reads
  String base="/api/v1/operations/M27/cases";
  mvc.perform(get(base)).andExpect(status().isOk());
  mvc.perform(get(base).param("limit","-1")).andExpect(status().is4xxClientError());
  mvc.perform(get(base+"/"+caseId)).andExpect(status().isOk()).andExpect(jsonPath("$.state").value("IDENTIFIED"));
  mvc.perform(get(base+"/"+caseId+"/custody")).andExpect(status().isOk());
  mvc.perform(get(base+"/"+caseId+"/holds")).andExpect(status().isForbidden());      // holds are for release reviewers only
  mvc.perform(get(base+"/"+caseId+"/audit")).andExpect(status().isForbidden());      // audit needs m27:audit
  as(reviewer,fac,1,"m27:read","m27:review");
  mvc.perform(get(base+"/"+caseId+"/holds")).andExpect(status().isOk()).andExpect(content().json("[]"));
  mvc.perform(get(base+"/"+caseId+"/approvals")).andExpect(status().isOk());
  mvc.perform(get(base+"/"+UUID.randomUUID())).andExpect(status().isNotFound());
  // IDOR: a grant in another facility cannot read this case even with the id
  roster(reviewer,otherFac,"m27:read","m27:review");
  as(reviewer,otherFac,1,"m27:read","m27:review");
  mvc.perform(get(base+"/"+caseId)).andExpect(status().is4xxClientError());
  mvc.perform(get(base+"/"+caseId+"/holds")).andExpect(status().is4xxClientError());
  assertEquals(2L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.mortuary_audit_events WHERE case_id=?",Long.class,UUID.fromString(caseId)));
 }
 @Test void mortalityReferenceIsReadOnlyScopedAndFailClosed()throws Exception{
  pgOnly();
  UUID reader=UUID.randomUUID(),clerk=UUID.randomUUID();
  roster(intake,fac,"m27:intake");roster(receiver,fac,"m27:custody_receive");
  roster(reader,fac,"m27:mortality_reference");roster(clerk,fac,"m27:read");
  roster(reader,otherFac,"m27:mortality_reference");
  var mvc=mvc();UUID subject=UUID.randomUUID();
  String url="/api/v1/operations/M27/decedents/"+subject+"/mortality-reference";
  as(reader,fac,1,"m27:mortality_reference");
  mvc.perform(get(url)).andExpect(status().isNotFound());                 // no case -> nothing inferred
  evidence(subject,null,"RECEIVE",0,"DEATH_CONFIRMED","DEATH-MR",null,null);
  evidence(subject,null,"RECEIVE",0,"IDENTITY_ATTESTED","INCOMING-MR",null,null);
  evidence(subject,null,"RECEIVE",0,"INTAKE_AUTHORIZED","INTAKE-AUTH-MR",null,null);
  evidence(subject,null,"RECEIVE",0,"BELONGINGS_SEALED","SEAL-MR",null,null);
  as(intake,fac,1,"m27:intake");
  var body=intakeBody(subject,UUID.randomUUID());body.put("intakeRef","INCOMING-MR");body.put("deathRef","DEATH-MR");body.put("authorizationRef","INTAKE-AUTH-MR");body.put("belongingsSealRef","SEAL-MR");
  mvc.perform(post("/api/v1/operations/M27/cases").contentType("application/json").content(json(body))).andExpect(status().isCreated());
  as(clerk,fac,1,"m27:read");                                              // m27:read does not grant the mortality reference
  mvc.perform(get(url)).andExpect(status().isForbidden());
  as(intake,fac,1,"m27:intake");
  mvc.perform(get(url)).andExpect(status().isForbidden());
  as(reader,fac,1,"m27:mortality_reference");
  var ok=mvc.perform(get(url)).andExpect(status().isOk()).andExpect(jsonPath("$.state").value("RECEIVED")).andExpect(jsonPath("$.deathProofCurrent").value(true)).andExpect(jsonPath("$.identityProofCurrent").value(true)).andReturn().getResponse().getContentAsString();
  assertFalse(ok.contains("DEATH-MR")||ok.contains("INCOMING-MR"),"no proof references or narrative leak");
  as(reader,otherFac,1,"m27:mortality_reference");                         // IDOR across facility
  mvc.perform(get(url)).andExpect(status().isNotFound());
  as(reader,fac,1,"m27:mortality_reference");
  mvc.perform(post(url)).andExpect(status().is4xxClientError());           // read-only
  admin().update("UPDATE medicuria_operations.mortuary_authority_evidence SET revoked_at=clock_timestamp() WHERE decedent_ref=? AND proof_kind='DEATH_CONFIRMED'",subject);
  mvc.perform(get(url)).andExpect(status().isOk()).andExpect(jsonPath("$.deathProofCurrent").value(false)).andExpect(jsonPath("$.identityProofCurrent").value(true));
 }
 @Test void releaseRecordSummaryAndTheUnconfiguredM01GateOverHttp()throws Exception{
  pgOnly();
  UUID officer2=UUID.randomUUID();
  roster(intake,fac,"m27:intake");roster(receiver,fac,"m27:custody_receive");
  roster(officer2,fac,"m27:read","m27:identify","m27:store");roster(reviewer,fac,"m27:read","m27:review");
  roster(reviewer,otherFac,"m27:read","m27:review");
  var mvc=mvc();UUID subject=UUID.randomUUID();
  String base="/api/v1/operations/M27/cases";
  evidence(subject,null,"RECEIVE",0,"DEATH_CONFIRMED","DEATH-HTTP-M27",null,null);
  evidence(subject,null,"RECEIVE",0,"IDENTITY_ATTESTED","INCOMING-HTTP-M27",null,null);
  evidence(subject,null,"RECEIVE",0,"INTAKE_AUTHORIZED","INTAKE-AUTH-HTTP",null,null);
  evidence(subject,null,"RECEIVE",0,"BELONGINGS_SEALED","BELONG-SEAL-HTTP",null,null);
  as(intake,fac,1,"m27:intake");
  String created=mvc.perform(post(base).contentType("application/json").content(json(intakeBody(subject,UUID.randomUUID())))).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
  String caseId=field(created,"caseId");
  evidence(subject,UUID.fromString(caseId),"IDENTIFY",1,"IDENTITY_VERIFIED","ID-HTTP",null,null);
  as(officer2,fac,1,"m27:read","m27:identify","m27:store");
  mvc.perform(post(base+"/"+caseId+"/actions").contentType("application/json").content(json(actionBody("IDENTIFY",1,"ID-HTTP",UUID.randomUUID())))).andExpect(status().isOk());
  evidence(subject,UUID.fromString(caseId),"STORE",2,"STORAGE_SAFE","SAFE-HTTP","BAY-HTTP-"+caseId.substring(0,8),null);
  var store=actionBody("STORE",2,"SAFE-HTTP",UUID.randomUUID());store.put("storageCode","BAY-HTTP-"+caseId.substring(0,8));store.put("receivingStaffId",receiver);store.put("sealRef","SEAL-HTTP");store.put("conditionCode","SEALED_OK");
  mvc.perform(post(base+"/"+caseId+"/actions").contentType("application/json").content(json(store))).andExpect(status().isOk()).andExpect(jsonPath("$.state").value("STORED"));

  // release-critical step with no M01 gate configured: refused, 503, nothing written
  evidence(subject,UUID.fromString(caseId),"REVIEW_RELEASE",3,"LEGAL_RELEASE","AUTH-HTTP",null,"RCPT-HTTP");
  evidence(subject,UUID.fromString(caseId),"REVIEW_RELEASE",3,"RECIPIENT_VERIFIED","RCPT-HTTP",null,"RCPT-HTTP");
  as(reviewer,fac,1,"m27:read","m27:review");
  var review=actionBody("REVIEW_RELEASE",3,null,UUID.randomUUID());review.put("authorityRef","AUTH-HTTP");review.put("recipientRef","RCPT-HTTP");
  mvc.perform(post(base+"/"+caseId+"/actions").contentType("application/json").content(json(review))).andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.error").value("patient_identity_gate_not_configured"));
  mvc.perform(get(base+"/"+caseId)).andExpect(status().isOk()).andExpect(jsonPath("$.state").value("STORED"));

  // P17 record: SAMPLE_ONLY, review permission, facility scoped
  var rec=mvc.perform(get(base+"/"+caseId+"/release-record")).andExpect(status().isOk()).andExpect(jsonPath("$.printId").value("P17"))
   .andExpect(jsonPath("$.documentStatus").value("SAMPLE_ONLY")).andExpect(jsonPath("$.issuable").value(false)).andExpect(jsonPath("$.signatureStatus").value("UNVERIFIED"))
   .andReturn().getResponse().getContentAsString();
  assertFalse(rec.contains("DEATH-HTTP-M27"),"the death record reference is not part of the record (custody evidence refs are, exactly as in the custody read)");
  mvc.perform(get(base+"/reports/summary")).andExpect(status().isOk()).andExpect(jsonPath("$.totalCases").value(1)).andExpect(jsonPath("$.byState.STORED").value(1));
  as(officer2,fac,1,"m27:read","m27:identify","m27:store");
  mvc.perform(get(base+"/"+caseId+"/release-record")).andExpect(status().isForbidden());
  mvc.perform(get(base+"/reports/summary")).andExpect(status().isForbidden());
  as(reviewer,otherFac,1,"m27:read","m27:review");
  mvc.perform(get(base+"/"+caseId+"/release-record")).andExpect(status().isNotFound());
  mvc.perform(get(base+"/reports/summary")).andExpect(status().isOk()).andExpect(jsonPath("$.totalCases").value(0));
  mvc.perform(post(base+"/"+caseId+"/release-record")).andExpect(status().is4xxClientError());
 }
}
