package org.medicuria.privacyclient;

import static org.junit.jupiter.api.Assertions.*;

import com.nimbusds.jose.*;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jwt.*;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.security.interfaces.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.Date;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.support.*;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.web.server.servlet.context.ServletWebServerApplicationContext;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.*;
import org.springframework.security.oauth2.jwt.*;
import org.medicuria.privacy.*;
import tools.jackson.databind.json.JsonMapper;

/** The client against the real privacy-core over HTTP, with signature-checked JWTs and real PostgreSQL. Synthetic subjects only. */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class PrivacyGateHttpIntegrationTest {
 static final UUID CELL=UUID.fromString("36000000-0000-4000-8000-000000000001"),FAC=UUID.fromString("36000000-0000-4000-8000-000000000002"),OTHER_FAC=UUID.fromString("36000000-0000-4000-8000-000000000003"),
  SUBJECT=UUID.fromString("36000000-0000-4000-8000-000000000004"),CREATOR=UUID.fromString("36000000-0000-4000-8000-000000000005"),CHECKER=UUID.fromString("36000000-0000-4000-8000-000000000006"),
  APPROVER=UUID.fromString("36000000-0000-4000-8000-000000000007"),SERVICE=UUID.fromString("36000000-0000-4000-8000-000000000008"),ISSUER=UUID.fromString("36000000-0000-4000-8000-000000000009");
 static final String PW=System.getenv().getOrDefault("MEDICURIA_PRIVACY_CLIENT_TEST_RUNTIME_PASSWORD","client-ci-only"),PATH="test.patient.read";
 static RSAPublicKey publicKey;
 RSAPrivateKey privateKey;ConfigurableApplicationContext app;String base;JdbcTemplate admin;PrivacyStore store;
 final Map<String,PrivacyGate.PathPolicy> policy=Map.of(PATH,new PrivacyGate.PathPolicy("CARE","HOSPITAL","READ"));
 static String env(String n){return System.getenv(n);}
 @Configuration(proxyBeanMethods=false)
 static class LocalVerification{
  @Bean static BeanDefinitionRegistryPostProcessor replaceDecoder(){
   return new BeanDefinitionRegistryPostProcessor(){
    @Override public void postProcessBeanDefinitionRegistry(BeanDefinitionRegistry r){
     r.removeBeanDefinition("decoder");
     r.registerBeanDefinition("decoder",BeanDefinitionBuilder.genericBeanDefinition(JwtDecoder.class,()->NimbusJwtDecoder.withPublicKey(publicKey).build()).getBeanDefinition());
    }
    @Override public void postProcessBeanFactory(org.springframework.beans.factory.config.ConfigurableListableBeanFactory f){}
   };
  }
 }
 @BeforeAll void start()throws Exception{
  Assumptions.assumeTrue("1".equals(env("MEDICURIA_PRIVACY_CLIENT_PG_TEST")));
  KeyPairGenerator g=KeyPairGenerator.getInstance("RSA");g.initialize(2048);KeyPair kp=g.generateKeyPair();publicKey=(RSAPublicKey)kp.getPublic();privateKey=(RSAPrivateKey)kp.getPrivate();
  var root=new DriverManagerDataSource(env("MEDICURIA_PRIVACY_CLIENT_TEST_JDBC_URL"),env("MEDICURIA_PRIVACY_CLIENT_TEST_ADMIN_USER"),env("MEDICURIA_PRIVACY_CLIENT_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(root);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_privacy_runtime') THEN CREATE ROLE medicuria_privacy_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD '"+PW+"';END IF;END $$");
  app=new SpringApplicationBuilder(PrivacyPlatform.class,LocalVerification.class).properties(Map.of("server.port","0","spring.datasource.url",env("MEDICURIA_PRIVACY_CLIENT_TEST_JDBC_URL"),"spring.datasource.username","medicuria_privacy_runtime","spring.datasource.password",PW,"spring.sql.init.mode","never","medicuria.privacy.db-runtime-role","medicuria_privacy_runtime",
   // Install default of facility setting m32.consentFollowup.dueHours (privacy-core application.yml is not on this classpath).
   "medicuria.privacy.consent-followup.default-due-hours","24")).run();
  base="http://127.0.0.1:"+((ServletWebServerApplicationContext)app).getWebServer().getPort();
  var runtime=new DriverManagerDataSource(env("MEDICURIA_PRIVACY_CLIENT_TEST_JDBC_URL"),"medicuria_privacy_runtime",PW);
  store=new PrivacyStore(new JdbcTemplate(runtime),JsonMapper.builder().build(),new DataSourceTransactionManager(runtime),Clock.systemUTC(),"medicuria_privacy_runtime");
 }
 @AfterAll void stop(){if(app!=null)app.close();}
 @BeforeEach void schema()throws Exception{
  Assumptions.assumeTrue("1".equals(env("MEDICURIA_PRIVACY_CLIENT_PG_TEST")));
  admin.execute("DROP SCHEMA IF EXISTS medicuria_privacy CASCADE");
  try(Connection c=admin.getDataSource().getConnection();Statement s=c.createStatement()){
   for(String v:List.of("V001__m32_consent_privacy_governance","V002__m32_evidence_revocation_advisory_fence","V003__m32_retention_erasure_legal_hold","V004__m32_directive_lifecycle_capture_fields","V006__m32_evidence_issuance",
     // V008: creating a directive closes the subject's open consent follow-ups (ConsentFollowups), so the table must exist.
     "V008__m32_consent_followups","V009__m32_care_consent_at_desk","V010__m32_care_consent_optional",
     // V013: every consent step asks person_rule_off whether the hospital wants a second person; it builds on V006, V011 and V012.
     "V011__m32_case_types_due_dates_breach_and_consent_giver","V012__m32_restriction_takes_effect_and_guardian_of_a_child","V013__m32_second_person_checks_are_settings"))s.execute(Files.readString(Path.of("../privacy-core/db/migration/"+v+".sql")));
  }
 }
 String token(UUID cell,UUID facility,List<String> grants)throws Exception{
  var c=new JWTClaimsSet.Builder().subject(SERVICE.toString()).claim("medicuria_cell",cell.toString()).claim("medicuria_facility",facility.toString()).claim("medicuria_permissions",grants)
   .claim("medicuria_grant_expires",Instant.now().getEpochSecond()+600).expirationTime(Date.from(Instant.now().plusSeconds(600))).build();
  SignedJWT j=new SignedJWT(new JWSHeader(JWSAlgorithm.RS256),c);j.sign(new RSASSASigner(privateKey));return j.serialize();
 }
 PrivacyGate gate(){return new PrivacyGate.Http(base,policy,(c,f)->token(c,f,List.of("m32:policy_evaluate")));}
 PrivacyGate.Evaluation at(UUID facility){return new PrivacyGate.Evaluation(CELL,facility,SUBJECT,PATH);}
 String denied(PrivacyGate g,PrivacyGate.Evaluation e){return assertThrows(PrivacyGate.Denied.class,()->g.require(e)).code();}
 private Rules.Actor a(UUID id,String p){return new Rules.Actor(id,CELL,FAC,Set.of(p));}
 private static UUID id(PrivacyStore.Reply r){@SuppressWarnings("unchecked")var m=(Map<String,Object>)r.body();return UUID.fromString((String)m.get("id"));}
 private static long ver(PrivacyStore.Reply r){@SuppressWarnings("unchecked")var m=(Map<String,Object>)r.body();return ((Number)m.get("version")).longValue();}
 PrivacyStore.Reply activeDirective(){
  UUID proof=UUID.randomUUID();
  admin.update("INSERT INTO medicuria_privacy.authority_evidence(proof_id,cell_id,facility_id,subject_ref,purpose,recipient,operation,source_ref,issuer,approved_by,valid_from,valid_until,digest_sha256) VALUES(?,?,?,?,'CARE','HOSPITAL','READ','SYNTHETIC-CLIENT-TEST','fixture-authority',?,clock_timestamp()-interval '5 minutes',clock_timestamp()+interval '2 hours',repeat('a',64))",proof,CELL,FAC,SUBJECT,ISSUER);
  var draft=store.create(a(CREATOR,"m32:directive_create"),UUID.randomUUID(),new Rules.Directive(SUBJECT,"CARE","HOSPITAL","READ",Instant.now().minusSeconds(30),Instant.now().plusSeconds(3600)));
  var verified=store.verify(a(CHECKER,"m32:directive_verify"),UUID.randomUUID(),id(draft),new Rules.Verification(1,proof));
  return store.activate(a(APPROVER,"m32:directive_activate"),UUID.randomUUID(),id(verified),new Rules.Version(ver(verified)));
 }
 @Test void activeDirectiveAllowsOverRealHttp(){activeDirective();assertDoesNotThrow(()->gate().require(at(FAC)));}
 @Test void noDirectiveIsDenied(){assertEquals("consent_denied",denied(gate(),at(FAC)));}
 @Test void revokedDirectiveIsDeniedOnTheNextCheck(){
  var active=activeDirective();gate().require(at(FAC));
  store.revoke(a(CHECKER,"m32:directive_revoke"),UUID.randomUUID(),id(active),new Rules.Version(ver(active)));
  assertEquals("consent_denied",denied(gate(),at(FAC)));
 }
 @Test void directiveInOneFacilityDoesNotAuthorizeAnother(){activeDirective();assertEquals("consent_denied",denied(gate(),at(OTHER_FAC)));}
 @Test void tokenWithoutTheGrantIsRefusedNotAllowed(){
  activeDirective();
  var g=new PrivacyGate.Http(base,policy,(c,f)->token(c,f,List.of("m32:read")));
  assertEquals("consent_unavailable",denied(g,at(FAC)));
 }
 @Test void forgedTokenIsRefused(){
  activeDirective();assertEquals("consent_unavailable",denied(new PrivacyGate.Http(base,policy,(c,f)->"forged.token.value"),at(FAC)));
 }
 @Test void unmappedPathIsRefusedEvenWithAnActiveDirective(){
  activeDirective();assertEquals("consent_not_configured",denied(gate(),new PrivacyGate.Evaluation(CELL,FAC,SUBJECT,"other.path")));
 }
 @Test void unreachableServiceIsRefused(){
  assertEquals("consent_unavailable",denied(new PrivacyGate.Http("http://127.0.0.1:1",policy,(c,f)->"t"),at(FAC)));
 }
 @Test void malformedOrAmbiguousAnswersAreRefused()throws Exception{
  for(String body:List.of("{}","{\"allowed\":\"true\"}","{\"allowed\":1}","not json","[]")){
   HttpServer s=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
   s.createContext("/",x->{byte[] b=body.getBytes(StandardCharsets.UTF_8);x.sendResponseHeaders(200,b.length);x.getResponseBody().write(b);x.close();});
   s.start();
   try{assertEquals("consent_unavailable",denied(new PrivacyGate.Http("http://127.0.0.1:"+s.getAddress().getPort(),policy,(c,f)->"t"),at(FAC)),body);}
   finally{s.stop(0);}
  }
 }
 @Test void unconfiguredEnvironmentRefusesEverything(){
  assertEquals("consent_not_configured",denied(PrivacyGate.fromEnvironment(Map.of()),at(FAC)));
  assertEquals("consent_not_configured",denied(PrivacyGate.fromEnvironment(Map.of("MEDICURIA_PRIVACY_BASE_URL",base)),at(FAC)));
 }
}
