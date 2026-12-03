package org.medicuria.operations.devices;

import java.time.Instant;
import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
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

/** M36 HTTP layer over the REAL authoritative workforce admission (roster + revision + shift) and RLS as the runtime role. */
final class M36ApiPgTest {
 private final UUID cell=UUID.randomUUID(),fac=UUID.randomUUID(),maker=UUID.randomUUID(),checker=UUID.randomUUID(),authority=UUID.randomUUID();
 private static void pgOnly(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private DataSource runtime(){return new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));}
 private JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private MockMvc mvc(){
  var ds=runtime();var jdbc=new JdbcTemplate(ds);var tm=new DataSourceTransactionManager(ds);
  var svc=new M36Service(jdbc,tm,JsonMapper.builder().build(),"medicuria_operations_runtime");
  return MockMvcBuilders.standaloneSetup(new M36Api(new WorkforceAdmission(jdbc,tm),svc))
   .setControllerAdvice(new M36Errors(),new OperationsErrors())
   .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver()).build();
 }
 @AfterEach void clear(){SecurityContextHolder.clearContext();}
 private void roster(UUID actor,String...perms){
  admin().update("INSERT INTO medicuria_operations.workforce_grants (cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref) "+
   "VALUES(?,?,?,1,?,true,clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 hour',clock_timestamp()+interval '2 hours',?,'signed-workforce-m36-http-ci') ON CONFLICT(cell_id,facility_id,actor_id) DO NOTHING",
   cell,fac,actor,perms,authority);
 }
 private void as(UUID actor,String...perms){
  Instant now=Instant.now();
  Jwt jwt=Jwt.withTokenValue("synthetic-jwt-verified-upstream").header("alg","RS256").subject(actor.toString()).issuedAt(now.minusSeconds(30)).expiresAt(now.plusSeconds(600))
   .claim("medicuria_cell",cell.toString()).claim("medicuria_facility",fac.toString()).claim("medicuria_permissions",List.of(perms))
   .claim("medicuria_grant_expires",now.getEpochSecond()+600).claim("medicuria_grant_revision",1L).build();
  SecurityContextHolder.getContext().setAuthentication(new JwtAuthenticationToken(jwt));
 }
 private static String field(String body,String key){var m=java.util.regex.Pattern.compile("\""+key+"\":\"?([^\",}]*)").matcher(body);return m.find()?m.group(1):null;}

 @Test void onlyARosteredDiagnosticOperatorCanRequestAndTheGatewayPicksUpOverItsOwnRoute()throws Exception{
  pgOnly();UUID gwActor=UUID.randomUUID();
  roster(maker,"m36:read","m36:diagnose");roster(checker,"m36:read","m36:policy_decide");roster(gwActor,"m36:gateway");
  var mvc=mvc();String base="/api/v1/operations/M36/";
  as(gwActor,"m36:gateway");
  String gid=field(mvc.perform(post(base+"gateways").contentType(MediaType.APPLICATION_JSON)
   .content("{\"gatewayRef\":\"GW-HTTP\",\"locationRef\":\"LOC\",\"commandId\":\""+UUID.randomUUID()+"\"}")).andExpect(status().isCreated())
   .andReturn().getResponse().getContentAsString(),"gateway_id");
  String pk=Base64.getEncoder().encodeToString(java.security.KeyPairGenerator.getInstance("Ed25519").generateKeyPair().getPublic().getEncoded());
  String kid=field(mvc.perform(post(base+"gateways/"+gid+"/keys").contentType(MediaType.APPLICATION_JSON)
   .content("{\"publicKey\":\""+pk+"\",\"commandId\":\""+UUID.randomUUID()+"\"}")).andExpect(status().isCreated())
   .andReturn().getResponse().getContentAsString(),"key_id");
  as(maker,"m36:diagnose");
  String body="{\"commandId\":\""+UUID.randomUUID()+"\"}";
  mvc.perform(post(base+"gateways/"+gid+"/diagnostics").contentType(MediaType.APPLICATION_JSON).content(body))
   .andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("gateway_key_required"));
  as(checker,"m36:policy_decide");
  mvc.perform(post(base+"gateway-keys/"+kid+"/decision").contentType(MediaType.APPLICATION_JSON)
   .content("{\"decision\":\"APPROVE\",\"commandId\":\""+UUID.randomUUID()+"\"}")).andExpect(status().isOk());
  as(checker,"m36:read");
  mvc.perform(post(base+"gateways/"+gid+"/diagnostics").contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isForbidden());
  as(checker,"m36:read","m36:diagnose"); // a token cannot add a grant the roster does not hold
  mvc.perform(post(base+"gateways/"+gid+"/diagnostics").contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isForbidden());
  as(maker,"m36:read","m36:diagnose");
  mvc.perform(post(base+"gateways/"+gid+"/diagnostics").contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isCreated())
   .andExpect(jsonPath("$.state").value("REQUESTED")).andExpect(jsonPath("$.challenge").doesNotExist());
  mvc.perform(post(base+"gateways/"+gid+"/diagnostics/claim").contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isForbidden());
  as(gwActor,"m36:gateway");
  mvc.perform(post(base+"gateways/"+gid+"/diagnostics/claim").contentType(MediaType.APPLICATION_JSON)
   .content("{\"commandId\":\""+UUID.randomUUID()+"\"}")).andExpect(status().isOk()).andExpect(jsonPath("$.state").value("PICKED_UP"))
   .andExpect(jsonPath("$.challenge").isString());
  as(maker,"m36:read");
  mvc.perform(get(base+"gateways/"+gid+"/diagnostics")).andExpect(status().isOk()).andExpect(jsonPath("$[0].state").value("PICKED_UP"))
   .andExpect(jsonPath("$[0].status_code").isEmpty());
 }
 @Test void httpEnforcesGrantsMakerCheckerIdempotencyAndSafeErrors()throws Exception{
  pgOnly();
  roster(maker,"m36:read","m36:model_propose");roster(checker,"m36:read","m36:model_decide");
  var mvc=mvc();UUID cmd=UUID.randomUUID();
  String body="{\"vendorRef\":\"VENDOR-HTTP\",\"modelRef\":\"MODEL-HTTP\",\"protocolRef\":\"PROTO-HTTP\",\"commandId\":\""+cmd+"\"}";
  // no rostered permission for this action => 403 and nothing written
  as(checker,"m36:model_decide");
  mvc.perform(post("/api/v1/operations/M36/models").contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isForbidden());
  // missing idempotency key => 400
  as(maker,"m36:model_propose");
  mvc.perform(post("/api/v1/operations/M36/models").contentType(MediaType.APPLICATION_JSON)
   .content("{\"vendorRef\":\"V\",\"modelRef\":\"M\",\"protocolRef\":\"P\"}")).andExpect(status().isBadRequest())
   .andExpect(jsonPath("$.error").value("idempotency_key_required"));
  var created=mvc.perform(post("/api/v1/operations/M36/models").contentType(MediaType.APPLICATION_JSON).content(body))
   .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
  String id=field(created,"model_id");
  // identical replay returns the same row, a changed body under the same key conflicts
  var replay=mvc.perform(post("/api/v1/operations/M36/models").contentType(MediaType.APPLICATION_JSON).content(body))
   .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
  assertEquals(id,field(replay,"model_id"));
  mvc.perform(post("/api/v1/operations/M36/models").contentType(MediaType.APPLICATION_JSON)
   .content(body.replace("MODEL-HTTP","MODEL-OTHER"))).andExpect(status().isConflict())
   .andExpect(jsonPath("$.error").value("idempotency_collision"));
  // JWT may carry a subset of the roster but never more: maker holds no decide grant
  as(maker,"m36:model_propose","m36:model_decide");
  mvc.perform(post("/api/v1/operations/M36/models/"+id+"/decision").contentType(MediaType.APPLICATION_JSON)
   .content("{\"decision\":\"APPROVE\",\"commandId\":\""+UUID.randomUUID()+"\"}")).andExpect(status().isForbidden())
   .andExpect(jsonPath("$.error").value("workforce_grant_not_current"));
  // independent checker approves; the device catalogue is then usable
  as(checker,"m36:model_decide");
  mvc.perform(post("/api/v1/operations/M36/models/"+id+"/decision").contentType(MediaType.APPLICATION_JSON)
   .content("{\"decision\":\"APPROVE\",\"commandId\":\""+UUID.randomUUID()+"\"}")).andExpect(status().isOk())
   .andExpect(jsonPath("$.decision").value("APPROVED"));
  as(checker,"m36:read");
  mvc.perform(get("/api/v1/operations/M36/models")).andExpect(status().isOk()).andExpect(jsonPath("$[0].decision").value("APPROVED"));
  mvc.perform(get("/api/v1/operations/M36/devices?state=BOGUS")).andExpect(status().isBadRequest());
  mvc.perform(get("/api/v1/operations/M36/devices/" + UUID.randomUUID())).andExpect(status().isNotFound());
  mvc.perform(get("/api/v1/operations/M36/policy")).andExpect(status().isOk()).andExpect(jsonPath("$").isEmpty());
 }
}
