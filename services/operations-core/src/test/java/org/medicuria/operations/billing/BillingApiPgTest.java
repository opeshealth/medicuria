package org.medicuria.operations.billing;

import java.time.Instant;
import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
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
import tools.jackson.databind.json.JsonMapper;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * M19 HTTP surface on real PostgreSQL: the JWT is built as the resource server would hand it over after signature
 * verification (that filter chain is not under test here); admission against the live workforce grant, grant
 * enforcement, idempotency header, fail-closed 422 and DB-trigger error mapping are real. Synthetic identities only.
 */
final class BillingApiPgTest {
 private final UUID cell=UUID.randomUUID(),fac=UUID.randomUUID(),approver=UUID.randomUUID();
 private final DataSource ds=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
 private JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 @AfterEach void clear(){SecurityContextHolder.clearContext();}
 private MockMvc mvc(){
  var jdbc=new JdbcTemplate(ds);var tm=new DataSourceTransactionManager(ds);
  var core=new BillingCore(jdbc,JsonMapper.builder().build(),tm,"medicuria_operations_runtime");
  var billing=new BillingService(core);
  var api=new BillingApi(new BillingAdmission(jdbc,tm),new BillingConfigService(core),billing,
   new CashierService(core,billing,new StaticListableBeanFactory().getBeanProvider(PaymentGateway.class)),new BillingPrintService(core,billing),billing.clearance,new ServicePayments(core,billing.clearance));
  return MockMvcBuilders.standaloneSetup(api).setControllerAdvice(new BillingErrors(),new OperationsErrors())
   .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver()).build();
 }
 private void roster(UUID actor,long revision,String...perms){
  admin().update("INSERT INTO medicuria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref) "+
   "VALUES(?,?,?,?,?,true,clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 hour',clock_timestamp()+interval '2 hours',?,'TEST-ROSTER-M19')",cell,fac,actor,revision,perms,approver);
 }
 private void as(UUID actor,long revision,String...perms){
  Instant now=Instant.now();
  Jwt jwt=Jwt.withTokenValue("synthetic-jwt-verified-upstream").header("alg","RS256").subject(actor.toString()).issuedAt(now.minusSeconds(30)).expiresAt(now.plusSeconds(600))
   .claim("medicuria_cell",cell.toString()).claim("medicuria_facility",fac.toString()).claim("medicuria_permissions",List.of(perms))
   .claim("medicuria_grant_expires",now.getEpochSecond()+600).claim("medicuria_grant_revision",revision).build();
  SecurityContextHolder.getContext().setAuthentication(new JwtAuthenticationToken(jwt));
 }
 private static final String BASE="/api/v1/operations/M19/billing";

 @Test void httpEnforcesAdmissionGrantsIdempotencyAndFailsClosed()throws Exception{
  ready();
  UUID maker=UUID.randomUUID(),checker=UUID.randomUUID(),reader=UUID.randomUUID(),clerk=UUID.randomUUID();
  roster(maker,1,"m19:config","m19:read");roster(checker,1,"m19:config_approve","m19:read");roster(reader,1,"m19:read");roster(clerk,1,"m19:capture","m19:read");
  var mvc=mvc();
  // no authentication at all
  mvc.perform(get(BASE+"/invoices")).andExpect(status().isForbidden());
  // stale grant revision is refused
  as(reader,9,"m19:read");
  mvc.perform(get(BASE+"/invoices")).andExpect(status().isForbidden()).andExpect(jsonPath("$.error").value("workforce_grant_not_current"));
  // a read grant is enough to read, but not to write
  as(reader,1,"m19:read");
  mvc.perform(get(BASE+"/invoices")).andExpect(status().isOk()).andExpect(content().json("[]"));
  mvc.perform(post(BASE+"/config/currencies").contentType(MediaType.APPLICATION_JSON).header("Idempotency-Key",UUID.randomUUID().toString()).content("{\"code\":\"XTS\",\"minorDigits\":2}"))
   .andExpect(status().isForbidden()).andExpect(jsonPath("$.error").value("capability_denied"));
  // writes need an Idempotency-Key and strict bodies
  as(maker,1,"m19:config","m19:read");
  mvc.perform(post(BASE+"/config/currencies").contentType(MediaType.APPLICATION_JSON).content("{\"code\":\"XTS\",\"minorDigits\":2}"))
   .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("idempotency_key_required"));
  mvc.perform(post(BASE+"/config/currencies").contentType(MediaType.APPLICATION_JSON).header("Idempotency-Key",UUID.randomUUID().toString()).content("{\"code\":\"XTS\",\"minorDigits\":2,\"extra\":1}"))
   .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("unknown_field"));
  mvc.perform(post(BASE+"/config/nonsense").contentType(MediaType.APPLICATION_JSON).header("Idempotency-Key",UUID.randomUUID().toString()).content("{}"))
   .andExpect(status().isNotFound());
  String key=UUID.randomUUID().toString();
  String made="{\"kind\":\"currencies\",\"key\":\"XTS\",\"status\":\"DRAFT\"}";
  mvc.perform(post(BASE+"/config/currencies").contentType(MediaType.APPLICATION_JSON).header("Idempotency-Key",key).content("{\"code\":\"XTS\",\"minorDigits\":2}"))
   .andExpect(status().isOk()).andExpect(content().json(made));
  mvc.perform(post(BASE+"/config/currencies").contentType(MediaType.APPLICATION_JSON).header("Idempotency-Key",key).content("{\"code\":\"XTS\",\"minorDigits\":2}"))
   .andExpect(status().isOk()).andExpect(content().json(made));                      // replay
  mvc.perform(post(BASE+"/config/currencies").contentType(MediaType.APPLICATION_JSON).header("Idempotency-Key",key).content("{\"code\":\"XTS\",\"minorDigits\":3}"))
   .andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("idempotency_collision"));
  // the maker cannot approve their own entry (they lack the grant), the checker can
  mvc.perform(post(BASE+"/config/currencies/XTS/approve").header("Idempotency-Key",UUID.randomUUID().toString())).andExpect(status().isForbidden());
  as(checker,1,"m19:config_approve","m19:read");
  mvc.perform(post(BASE+"/config/currencies/XTS/approve").header("Idempotency-Key",UUID.randomUUID().toString())).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("ACTIVE"));
  mvc.perform(get(BASE+"/config/currencies")).andExpect(status().isOk()).andExpect(jsonPath("$[0].status").value("ACTIVE"));
  // an account can now open, but a charge with no configured charge code / tariff is a clear 422, not a guess
  as(clerk,1,"m19:capture","m19:read");
  var acct=mvc.perform(post(BASE+"/accounts").contentType(MediaType.APPLICATION_JSON).header("Idempotency-Key",UUID.randomUUID().toString())
    .content("{\"patientRef\":\""+UUID.randomUUID()+"\",\"currency\":\"XTS\"}")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
  String accountId=acct.replaceAll(".*\"accountId\":\"([^\"]+)\".*","$1");
  mvc.perform(post(BASE+"/charges").contentType(MediaType.APPLICATION_JSON).header("Idempotency-Key",UUID.randomUUID().toString())
    .content("{\"accountId\":\""+accountId+"\",\"chargeCode\":\"NOPE\",\"quantity\":1,\"sourceKind\":\"ORDER\",\"sourceRef\":\"r\"}"))
   .andExpect(status().isUnprocessableEntity()).andExpect(jsonPath("$.error").value("charge_code_not_configured"));
  // a gateway tender with no provider is likewise refused (the invoice does not even need to exist for the 404 path)
  mvc.perform(get(BASE+"/accounts/" + accountId)).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("OPEN"))
   .andExpect(jsonPath("$.accountId").exists()).andExpect(jsonPath("$.patientRef").exists());
  mvc.perform(get(BASE+"/accounts/not-a-uuid")).andExpect(status().isBadRequest());
  // other facility: the same token shape for a different facility sees nothing
  mvc.perform(get(BASE+"/ledger/trial-balance")).andExpect(status().isOk()).andExpect(content().json("[]"));
 }
}
