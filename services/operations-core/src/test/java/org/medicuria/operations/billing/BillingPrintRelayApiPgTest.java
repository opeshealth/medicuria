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

/** HTTP surface of the M19 printables and relay administration: admission, grants, idempotency header and fail-closed mapping. */
final class BillingPrintRelayApiPgTest {
 private final BillingPgTest host=new BillingPgTest();
 private final UUID approverOfRoster=UUID.randomUUID();
 private final DataSource ds=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 @AfterEach void clear(){SecurityContextHolder.clearContext();}
 private MockMvc mvc(){
  var jdbc=new JdbcTemplate(ds);var tm=new DataSourceTransactionManager(ds);
  var core=new BillingCore(jdbc,JsonMapper.builder().build(),tm,"medicuria_operations_runtime");
  var billing=new BillingService(core);var adm=new BillingAdmission(jdbc,tm);
  var relay=new RelayService(core,new StaticListableBeanFactory(),new HttpsEventSink(),5,60,0,0,50);
  return MockMvcBuilders.standaloneSetup(new PrintApi(adm,new BillingPrintService(core,billing)),new RelayApi(adm,relay))
   .setControllerAdvice(new BillingErrors(),new OperationsErrors()).setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver()).build();
 }
 private UUID member(BillingPgTest.Fx f,String...perms){
  UUID actor=UUID.randomUUID();
  host.admin().update("INSERT INTO medicuria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref) "+
   "VALUES(?,?,?,1,?,true,clock_timestamp()-interval '1 hour',clock_timestamp()+interval '1 hour',clock_timestamp()+interval '2 hours',?,'TEST-ROSTER-M19')",f.cell,f.fac,actor,perms,approverOfRoster);
  return actor;
 }
 private void as(BillingPgTest.Fx f,UUID actor,String...perms){
  Instant now=Instant.now();
  Jwt jwt=Jwt.withTokenValue("verified-upstream").header("alg","RS256").subject(actor.toString()).issuedAt(now.minusSeconds(30)).expiresAt(now.plusSeconds(600))
   .claim("medicuria_cell",f.cell.toString()).claim("medicuria_facility",f.fac.toString()).claim("medicuria_permissions",List.of(perms))
   .claim("medicuria_grant_expires",now.getEpochSecond()+600).claim("medicuria_grant_revision",1L).build();
  SecurityContextHolder.getContext().setAuthentication(new JwtAuthenticationToken(jwt));
 }
 private static final String P="/api/v1/operations/M19/billing/print",R="/api/v1/operations/M19/billing/relay";
 private static String key(){return UUID.randomUUID().toString();}
 private static final MediaType JSON=MediaType.APPLICATION_JSON;

 @Test void printEndpointsEnforceAdmissionGrantsIdempotencyAndFailClosed()throws Exception{
  ready();var f=host.new Fx(false).configured();var mvc=mvc();
  UUID maker=member(f,"m19:config","m19:read"),checker=member(f,"m19:config_approve","m19:read"),printer=member(f,"m19:print","m19:read"),reader=member(f,"m19:read");
  UUID inv=f.issuedInvoice();
  mvc.perform(get(P+"/templates")).andExpect(status().isForbidden());
  as(f,reader,"m19:read");
  mvc.perform(post(P+"/templates").contentType(JSON).header("Idempotency-Key",key()).content("{\"docCode\":\"P10\",\"locale\":\"en\",\"issuerName\":\"X\"}"))
   .andExpect(status().isForbidden()).andExpect(jsonPath("$.error").value("capability_denied"));
  as(f,printer,"m19:print","m19:read");
  mvc.perform(post(P+"/invoices/"+inv).contentType(JSON).content("{\"locale\":\"en\"}")).andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("idempotency_key_required"));
  mvc.perform(post(P+"/invoices/"+inv).contentType(JSON).header("Idempotency-Key",key()).content("{\"locale\":\"en\"}"))
   .andExpect(status().isUnprocessableEntity()).andExpect(jsonPath("$.error").value("print_template_not_configured:P10:en"));
  as(f,maker,"m19:config","m19:read");
  String body=mvc.perform(post(P+"/templates").contentType(JSON).header("Idempotency-Key",key()).content("{\"docCode\":\"P10\",\"locale\":\"en\",\"issuerName\":\"Test Hospital\"}"))
   .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
  String id=JsonMapper.builder().build().readTree(body).get("templateId").asString();
  mvc.perform(post(P+"/templates").contentType(JSON).header("Idempotency-Key",key()).content("{\"docCode\":\"P10\",\"locale\":\"en\",\"issuerName\":\"X\",\"extra\":1}"))
   .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("unknown_field"));
  as(f,checker,"m19:config_approve","m19:read");
  mvc.perform(post(P+"/templates/"+id+"/approve").header("Idempotency-Key",key())).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("ACTIVE"));
  as(f,printer,"m19:print","m19:read");
  String k=key();
  String doc=mvc.perform(post(P+"/invoices/"+inv).contentType(JSON).header("Idempotency-Key",k).content("{\"locale\":\"en\"}"))
   .andExpect(status().isOk()).andExpect(jsonPath("$.copyNo").value(1)).andReturn().getResponse().getContentAsString();
  mvc.perform(post(P+"/invoices/"+inv).contentType(JSON).header("Idempotency-Key",k).content("{\"locale\":\"en\"}")).andExpect(status().isOk()).andExpect(content().json(doc));
  mvc.perform(post(P+"/invoices/"+inv).contentType(JSON).header("Idempotency-Key",k).content("{\"locale\":\"fr\"}")).andExpect(status().isConflict()).andExpect(jsonPath("$.error").value("idempotency_collision"));
  mvc.perform(post(P+"/invoices/not-a-uuid").contentType(JSON).header("Idempotency-Key",key()).content("{\"locale\":\"en\"}")).andExpect(status().isBadRequest());
  String docId=JsonMapper.builder().build().readTree(doc).get("documentId").asString();
  mvc.perform(get(P+"/documents/"+docId)).andExpect(status().isOk()).andExpect(jsonPath("$.duplicate").value(false));
  mvc.perform(get(P+"/documents").param("sourceType","INVOICE").param("sourceId",inv.toString())).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1));
 }

 @Test void remainingPrintablesEnforceGrantsIdempotencyAndFailClosedOverHttp()throws Exception{
  ready();var f=host.new Fx(false).configured();var mvc=mvc();
  UUID printer=member(f,"m19:print","m19:read"),reader=member(f,"m19:read");
  UUID unknown=UUID.randomUUID();
  String from=Instant.now().minusSeconds(3600).toString(),until=Instant.now().plusSeconds(3600).toString();
  String[][] byId={{"/shifts/"+unknown,"{\"locale\":\"en\"}"},{"/advance-acknowledgments/"+unknown,"{\"locale\":\"en\"}"},
   {"/credit-notes/"+unknown,"{\"locale\":\"en\"}"},{"/cash-authorizations/"+unknown,"{\"locale\":\"en\"}"},
   {"/charge-requests","{\"accountId\":\""+unknown+"\",\"locale\":\"en\"}"}};
  as(f,reader,"m19:read");
  for(String[] r:byId)mvc.perform(post(P+r[0]).contentType(JSON).header("Idempotency-Key",key()).content(r[1])).andExpect(status().isForbidden()).andExpect(jsonPath("$.error").value("capability_denied"));
  mvc.perform(post(P+"/daily-reports").contentType(JSON).header("Idempotency-Key",key()).content("{\"locale\":\"en\",\"from\":\""+from+"\",\"until\":\""+until+"\"}")).andExpect(status().isForbidden());
  as(f,printer,"m19:print","m19:read");
  for(String[] r:byId){
   mvc.perform(post(P+r[0]).contentType(JSON).content(r[1])).andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("idempotency_key_required"));
   mvc.perform(post(P+r[0]).contentType(JSON).header("Idempotency-Key",key()).content(r[1])).andExpect(status().isNotFound());
  }
  mvc.perform(post(P+"/shifts/not-a-uuid").contentType(JSON).header("Idempotency-Key",key()).content("{\"locale\":\"en\"}")).andExpect(status().isBadRequest());
  mvc.perform(post(P+"/daily-reports").contentType(JSON).header("Idempotency-Key",key()).content("{\"locale\":\"en\",\"from\":\""+until+"\",\"until\":\""+from+"\"}"))
   .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("invalid_period"));
  mvc.perform(post(P+"/daily-reports").contentType(JSON).header("Idempotency-Key",key()).content("{\"locale\":\"en\",\"from\":\""+from+"\",\"until\":\""+until+"\"}"))
   .andExpect(status().isUnprocessableEntity()).andExpect(jsonPath("$.error").value("print_template_not_configured:DOC-M19-09:en"));
  mvc.perform(post(P+"/daily-reports").contentType(JSON).header("Idempotency-Key",key()).content("{\"locale\":\"en\",\"from\":\""+from+"\",\"until\":\""+until+"\",\"x\":1}"))
   .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("unknown_field"));
  org.junit.jupiter.api.Assertions.assertEquals(0,f.count("m19_print_documents"));
 }

 @Test void relayAdministrationEnforcesGrantsAndMakerChecker()throws Exception{
  ready();var f=host.new Fx(false).configured();var mvc=mvc();
  UUID maker=member(f,"m19:config","m19:read"),checker=member(f,"m19:config_approve","m19:read"),ops=member(f,"m19:relay_admin","m19:read"),reader=member(f,"m19:read");
  as(f,maker,"m19:config","m19:read");
  mvc.perform(post(R+"/consumers").contentType(JSON).header("Idempotency-Key",key())
    .content("{\"consumerId\":\"c1\",\"kind\":\"INPROCESS\",\"eventPrefixes\":[\"m19.invoice.\"]}")).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("DRAFT"));
  mvc.perform(post(R+"/consumers/c1/approve").header("Idempotency-Key",key())).andExpect(status().isForbidden());
  as(f,checker,"m19:config_approve","m19:read");
  mvc.perform(post(R+"/consumers/c1/approve").header("Idempotency-Key",key())).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("ACTIVE"));
  as(f,reader,"m19:read");
  mvc.perform(get(R+"/consumers")).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1));
  mvc.perform(get(R+"/deliveries")).andExpect(status().isOk()).andExpect(content().json("[]"));
  mvc.perform(get(R+"/dead-letters")).andExpect(status().isOk()).andExpect(content().json("[]"));
  mvc.perform(post(R+"/deliveries/"+UUID.randomUUID()+"/requeue").header("Idempotency-Key",key())).andExpect(status().isForbidden()).andExpect(jsonPath("$.error").value("capability_denied"));
  as(f,ops,"m19:relay_admin","m19:read");
  mvc.perform(post(R+"/deliveries/"+UUID.randomUUID()+"/requeue").header("Idempotency-Key",key())).andExpect(status().isNotFound());
  mvc.perform(post(R+"/deliveries/"+UUID.randomUUID()+"/requeue")).andExpect(status().isBadRequest());
 }
}
