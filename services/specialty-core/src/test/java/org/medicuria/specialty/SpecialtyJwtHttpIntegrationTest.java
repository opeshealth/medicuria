package org.medicuria.specialty;
import java.net.URI;
import java.net.http.*;
import java.nio.file.*;
import java.security.*;
import java.security.interfaces.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import com.nimbusds.jose.*;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jwt.*;
import org.junit.jupiter.api.*;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.web.SecurityFilterChain;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/** Controller-level tests with REAL signed JWTs against PostgreSQL as the restricted runtime role. Synthetic data only. */
@SpringBootTest(classes={SpecialtyApi.class,SpecialtyPlannedSessions.class,SpecialtyApplication.Errors.class,SpecialtyJwtHttpIntegrationTest.Cfg.class},
 webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,properties={"medicuria.specialty.role=medicuria_specialty_runtime"})
class SpecialtyJwtHttpIntegrationTest{
 static final String ISSUER="https://issuer.synthetic.test",AUDIENCE="medicuria-specialty";
 static final UUID CELL=UUID.fromString("17300000-0000-4000-8000-000000000001"),FAC=UUID.fromString("17300000-0000-4000-8000-000000000002"),
  MAKER=UUID.fromString("17300000-0000-4000-8000-000000000003"),CHECKER=UUID.fromString("17300000-0000-4000-8000-000000000004");
 static KeyPair KEYS,OTHER;
 static{
  try{KeyPairGenerator g=KeyPairGenerator.getInstance("RSA");g.initialize(2048);KEYS=g.generateKeyPair();OTHER=g.generateKeyPair();}
  catch(GeneralSecurityException e){throw new ExceptionInInitializerError(e);}
 }
 @Configuration(proxyBeanMethods=false) @EnableAutoConfiguration @EnableWebSecurity
 static class Cfg{
  @Bean Clock clock(){return Clock.systemUTC();}
  @Bean javax.sql.DataSource dataSource(){
   return new DriverManagerDataSource(System.getenv("MEDICURIA_M17_TEST_JDBC_URL"),"medicuria_specialty_runtime","m17-ci-only");
  }
  @Bean SpecialtyStore store(javax.sql.DataSource ds){
   return new SpecialtyStore(new JdbcTemplate(ds),JsonMapper.builder().build(),new DataSourceTransactionManager(ds),
    new SpecialtyApplication.PatientVerifier.FailClosed(),"medicuria_specialty_runtime");
  }
  @Bean SecurityFilterChain chain(HttpSecurity http)throws Exception{
   http.csrf(AbstractHttpConfigurer::disable).sessionManagement(s->s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
    .authorizeHttpRequests(a->a.anyRequest().authenticated()).oauth2ResourceServer(o->o.jwt(Customizer.withDefaults()));
   return http.build();
  }
  @Bean JwtDecoder decoder(){
   NimbusJwtDecoder d=NimbusJwtDecoder.withPublicKey((RSAPublicKey)KEYS.getPublic()).build();
   d.setJwtValidator(SpecialtyApplication.Security.validator(ISSUER,AUDIENCE));
   return d;
  }
 }
 @LocalServerPort int port;
 final HttpClient client=HttpClient.newHttpClient();
 JdbcTemplate admin;
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M17_PG_TEST")));
  var adminDb=new DriverManagerDataSource(System.getenv("MEDICURIA_M17_TEST_JDBC_URL"),System.getenv("MEDICURIA_M17_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M17_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(adminDb);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_specialty_runtime') THEN CREATE ROLE medicuria_specialty_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm17-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_specialty CASCADE");
  try(Connection c=adminDb.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){
   for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted().toList())s.execute(Files.readString(f));
  }
 }
 String token(KeyPair key,String issuer,String audience,UUID subject,List<String> permissions,long grant,long exp)throws Exception{
  return token(key,issuer,audience,subject,permissions,grant,exp,FAC);
 }
 String token(KeyPair key,String issuer,String audience,UUID subject,List<String> permissions,long grant,long exp,UUID facility)throws Exception{
  var claims=new JWTClaimsSet.Builder().issuer(issuer).audience(audience).subject(subject.toString())
   .issueTime(java.util.Date.from(Instant.now().minusSeconds(5))).expirationTime(java.util.Date.from(Instant.now().plusSeconds(exp)))
   .claim("medicuria_cell",CELL.toString()).claim("medicuria_facility",facility.toString()).claim("medicuria_permissions",permissions)
   .claim("medicuria_grant_expires",Instant.now().getEpochSecond()+grant);
  var jwt=new SignedJWT(new JWSHeader(JWSAlgorithm.RS256),claims.build());
  jwt.sign(new RSASSASigner(key.getPrivate()));
  return jwt.serialize();
 }
 String good(UUID subject,String...p)throws Exception{return token(KEYS,ISSUER,AUDIENCE,subject,List.of(p),600,600);}
 HttpResponse<String> call(String method,String path,String bearer,String body)throws Exception{
  var b=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+path));
  if(bearer!=null)b.header("Authorization","Bearer "+bearer);
  if(body==null)b.method(method,HttpRequest.BodyPublishers.noBody());
  else b.header("Content-Type","application/json").header("Idempotency-Key",UUID.randomUUID().toString()).method(method,HttpRequest.BodyPublishers.ofString(body));
  return client.send(b.build(),HttpResponse.BodyHandlers.ofString());
 }
 @Test void worklistAndEpisodeDetailUseCalendarDatesAndKeepEventInstants()throws Exception{
  UUID episode=UUID.randomUUID(),control=UUID.randomUUID(),patient=UUID.randomUUID(),pathway=UUID.randomUUID();
  admin.update("INSERT INTO medicuria_specialty.pathways(id,cell_id,facility_id,package_code,pathway_code,pathway_version,label_en,label_fr,protocol_ref,proposed_by) VALUES(?,?,?,'REHABILITATION','TEST_CALENDAR',1,'Test','Test','SYNTHETIC',?)",pathway,CELL,FAC,MAKER);
  String insert="INSERT INTO medicuria_specialty.episodes(id,cell_id,facility_id,patient_ref,package_code,pathway_id,responsible_clinician,episode_start,enrolled_by,created_at) VALUES(?,?,?,?,'REHABILITATION',?,?,DATE '2026-05-29',?,TIMESTAMPTZ '2026-05-29 10:30:00+00')";
  for(UUID episodeId:List.of(episode,control))admin.update(insert,episodeId,CELL,FAC,patient,pathway,CHECKER,MAKER);
  String writer=good(MAKER,"m17:assess","m17:advance","m17:followup");
  String target="/api/v1/specialty/episodes/"+episode;
  assertEquals(201,call("POST",target+"/assessments",writer,"{\"kindCode\":\"BASELINE\",\"content\":{\"note\":\"Synthetic baseline\"}}").statusCode());
  assertEquals(200,call("POST",target+"/start-treatment",writer,"{\"expectedVersion\":2}").statusCode());
  assertEquals(201,call("POST",target+"/followups",writer,"{\"dueOn\":\"2026-06-01\",\"purposeCode\":\"REVIEW\"}").statusCode());
  String reader=good(CHECKER,"m17:read");
  var mapper=JsonMapper.builder().build();
  var list=call("GET","/api/v1/specialty/episodes?package=REHABILITATION",reader,null);
  assertEquals(200,list.statusCode());
  var rows=mapper.readTree(list.body());
  assertEquals(2,rows.size());
  for(var row:rows){
   assertEquals("2026-05-29",row.get("episode_start").asString());
   if(episode.toString().equals(row.get("id").asString()))assertEquals("2026-06-01",row.get("next_followup_due").asString());
   else assertTrue(row.get("next_followup_due").isNull());
   assertEquals(Instant.parse("2026-05-29T10:30:00Z"),Instant.parse(row.get("created_at").asString()));
  }
  var detail=call("GET","/api/v1/specialty/episodes/"+episode,reader,null);
  assertEquals(200,detail.statusCode());
  var chart=mapper.readTree(detail.body());
  assertEquals("2026-05-29",chart.get("episode_start").asString());
  assertEquals("2026-06-01",chart.at("/followups/0/due_on").asString());
  assertEquals(Instant.parse("2026-05-29T10:30:00Z"),Instant.parse(chart.get("created_at").asString()));
  String otherFacility=token(KEYS,ISSUER,AUDIENCE,CHECKER,List.of("m17:read"),600,600,UUID.randomUUID());
  var unrelated=call("GET","/api/v1/specialty/episodes?package=REHABILITATION",otherFacility,null);
  assertEquals(200,unrelated.statusCode());
  assertTrue(mapper.readTree(unrelated.body()).isEmpty());
  assertEquals(404,call("GET",target,otherFacility,null).statusCode());
 }
 @Test void specialtyLinkEndpointRequiresTheOwningServiceForPatientAndEpisode()throws Exception{
  UUID episode=UUID.randomUUID(),patient=UUID.randomUUID(),pathway=UUID.randomUUID(),ref=UUID.randomUUID();
  admin.update("INSERT INTO medicuria_specialty.pathways(id,cell_id,facility_id,package_code,pathway_code,pathway_version,label_en,label_fr,protocol_ref,proposed_by) VALUES(?,?,?,'CARDIOLOGY','SYNTH_PATH',1,'Test','Essai','SYNTHETIC',?)",pathway,CELL,FAC,MAKER);
  admin.update("INSERT INTO medicuria_specialty.episodes(id,cell_id,facility_id,patient_ref,package_code,pathway_id,responsible_clinician,episode_start,enrolled_by) VALUES(?,?,?,?,'CARDIOLOGY',?,?,current_date,?)",episode,CELL,FAC,patient,pathway,CHECKER,MAKER);
  String endpoint="/api/v1/specialty/episodes/"+episode+"/order-links";
  String body=JsonMapper.builder().build().writeValueAsString(java.util.Map.of("ownerModule","M11","linkKind","RESULT","externalRef",ref));
  assertEquals(403,call("POST",endpoint,good(CHECKER,"m17:read"),body).statusCode());
  var unverified=call("POST",endpoint,good(CHECKER,"m17:link"),body);
  assertEquals(422,unverified.statusCode());assertTrue(unverified.body().contains("record_owner_unverified"));
  assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_specialty.order_links",Integer.class));
  // Provision one disposable lab service principal with the same narrow column grants as the owner handoff.
  String password=UUID.randomUUID().toString();
  admin.execute("CREATE ROLE m17_http_lab LOGIN NOINHERIT PASSWORD '"+password+"'");
  try{
   admin.execute("GRANT USAGE ON SCHEMA medicuria_specialty TO m17_http_lab");
   admin.execute("GRANT SELECT ON medicuria_specialty.correlation_issuers TO m17_http_lab");
   admin.execute("GRANT INSERT(cell_id,facility_id,patient_ref,episode_id,owner_module,link_kind,external_ref,source_revision,expires_at) ON medicuria_specialty.record_correlations TO m17_http_lab");
   admin.update("INSERT INTO medicuria_specialty.correlation_issuers VALUES('m17_http_lab'::regrole,'m17_http_lab',?,?,'M11',true)",CELL,FAC);
   var lab=new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_M17_TEST_JDBC_URL"),"m17_http_lab",password));
   lab.update("INSERT INTO medicuria_specialty.record_correlations(cell_id,facility_id,patient_ref,episode_id,owner_module,link_kind,external_ref,source_revision,expires_at) VALUES(?,?,?,?,'M11','RESULT',?,1,now()+interval '2 minutes')",CELL,FAC,patient,episode,ref);
   assertEquals(201,call("POST",endpoint,good(CHECKER,"m17:link"),body).statusCode());
   String read=call("GET","/api/v1/specialty/episodes/"+episode,good(CHECKER,"m17:read"),null).body();
   assertTrue(read.contains("\"owner_verified\":true"),read);
  }finally{admin.execute("DROP OWNED BY m17_http_lab");admin.execute("DROP ROLE m17_http_lab");}
 }

 @Test void configurationFlowEnforcesEachPermissionAndIndependentApproval()throws Exception{
  String body="{\"packageCode\":\"CARDIOLOGY\",\"protocolRef\":\"SYNTHETIC-PROTOCOL\"}";
  assertEquals(403,call("POST","/api/v1/specialty/config/packages",good(MAKER,"m17:read"),body).statusCode());
  var created=call("POST","/api/v1/specialty/config/packages",good(MAKER,"m17:configure","m17:approve_config"),body);
  assertEquals(201,created.statusCode(),created.body());
  assertTrue(created.headers().firstValue("Cache-Control").orElse("").contains("no-store"));
  String id=created.body().replaceAll(".*\"id\":\"([^\"]+)\".*","$1");
  // This hospital asks for a second person (V112, off as shipped).
  String two="{\"value\":false,\"expectedVersion\":0,\"reason\":\"Two specialists here\"}";
  assertEquals(403,call("POST","/api/v1/specialty/config/one-person",good(MAKER,"m17:configure"),two).statusCode());
  assertEquals(200,call("POST","/api/v1/specialty/config/one-person",good(CHECKER,"m17:approve_config"),two).statusCode());
  assertEquals(403,call("POST","/api/v1/specialty/config/packages/"+id+"/approve",good(MAKER,"m17:approve_config"),"{\"expectedVersion\":1}").statusCode(),"proposer cannot approve");
  assertEquals(403,call("POST","/api/v1/specialty/config/packages/"+id+"/approve",good(CHECKER,"m17:configure"),"{\"expectedVersion\":1}").statusCode(),"configure is not approve");
  assertEquals(200,call("POST","/api/v1/specialty/config/packages/"+id+"/approve",good(CHECKER,"m17:approve_config"),"{\"expectedVersion\":1}").statusCode());
  assertEquals(200,call("GET","/api/v1/specialty/config",good(CHECKER,"m17:read"),null).statusCode());
  assertEquals(403,call("GET","/api/v1/specialty/config",good(CHECKER,"m17:enrol"),null).statusCode());
  var enrol=call("POST","/api/v1/specialty/episodes",good(CHECKER,"m17:enrol"),"{\"patientRef\":\""+UUID.randomUUID()+"\",\"packageCode\":\"CARDIOLOGY\",\"pathwayId\":\""+UUID.randomUUID()+"\",\"responsibleClinician\":\""+UUID.randomUUID()+"\",\"episodeStart\":\"2026-11-08\"}");
  assertEquals(422,enrol.statusCode(),"production verifier is fail-closed: "+enrol.body());
  assertEquals(0L,admin.queryForObject("SELECT count(*) FROM medicuria_specialty.episodes",Long.class));
 }
 @Test void forgedExpiredAndMisbehavingTokensNeverReachTheStore()throws Exception{
  String body="{\"packageCode\":\"CARDIOLOGY\",\"protocolRef\":\"SYNTHETIC-PROTOCOL\"}";
  String p="/api/v1/specialty/config/packages";
  assertEquals(401,call("POST",p,null,body).statusCode());
  assertEquals(401,call("POST",p,"not.a.jwt",body).statusCode());
  assertEquals(401,call("POST",p,token(OTHER,ISSUER,AUDIENCE,MAKER,List.of("m17:configure"),600,600),body).statusCode(),"other key");
  assertEquals(401,call("POST",p,token(KEYS,"https://evil.example",AUDIENCE,MAKER,List.of("m17:configure"),600,600),body).statusCode(),"issuer");
  assertEquals(401,call("POST",p,token(KEYS,ISSUER,"other",MAKER,List.of("m17:configure"),600,600),body).statusCode(),"audience");
  assertEquals(401,call("POST",p,token(KEYS,ISSUER,AUDIENCE,MAKER,List.of("m17:configure"),600,-60),body).statusCode(),"expired");
  assertEquals(401,call("POST",p,token(KEYS,ISSUER,AUDIENCE,MAKER,List.of("m17:configure"),-10,600),body).statusCode(),"expired grant");
  assertEquals(401,call("POST",p,token(KEYS,ISSUER,AUDIENCE,MAKER,List.of("m17:configure"),3600,600),body).statusCode(),"grant too long");
  assertEquals(403,call("POST",p,token(KEYS,ISSUER,AUDIENCE,MAKER,List.of("m17:root"),600,600),body).statusCode(),"unknown permission");
  var alg=new PlainJWT(new JWTClaimsSet.Builder().issuer(ISSUER).audience(AUDIENCE).subject(MAKER.toString()).expirationTime(java.util.Date.from(Instant.now().plusSeconds(600))).build()).serialize();
  assertEquals(401,call("POST",p,alg,body).statusCode(),"alg none");
  assertEquals(0L,admin.queryForObject("SELECT count(*) FROM medicuria_specialty.package_activations",Long.class));
 }
}
