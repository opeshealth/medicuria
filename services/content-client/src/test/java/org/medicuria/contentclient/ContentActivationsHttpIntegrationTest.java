package org.medicuria.contentclient;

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
import org.springframework.security.oauth2.jwt.*;
import org.medicuria.content.Platform;
import org.medicuria.contentclient.ContentActivations.*;

/** The client against the real clinical-content-core over HTTP on real PostgreSQL. Activation rows are synthetic and carry no content. */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class ContentActivationsHttpIntegrationTest {
 static final UUID CELL=UUID.fromString("37000000-0000-4000-8000-000000000001"),FAC=UUID.fromString("37000000-0000-4000-8000-000000000002"),OTHER=UUID.fromString("37000000-0000-4000-8000-000000000003"),
  SERVICE=UUID.fromString("37000000-0000-4000-8000-000000000004"),ACTIVATOR=UUID.fromString("37000000-0000-4000-8000-000000000005");
 static final String PW=System.getenv().getOrDefault("MEDICURIA_CONTENT_CLIENT_TEST_RUNTIME_PASSWORD","client-ci-only");
 static final Subject FORMULARY=new Subject(SubjectType.FORMULARY,"SYNTHETIC-FORMULARY"),RULES=new Subject(SubjectType.RULE_PACKAGE,"SYNTHETIC-RULES");
 static RSAPublicKey publicKey;
 RSAPrivateKey privateKey;ConfigurableApplicationContext app;String base;
 static String env(String n){return System.getenv(n);}
 Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CONTENT_CLIENT_TEST_JDBC_URL"),env("MEDICURIA_CONTENT_CLIENT_TEST_ADMIN_USER"),env("MEDICURIA_CONTENT_CLIENT_TEST_ADMIN_PASSWORD"));}
 void exec(String sql)throws Exception{try(Connection c=admin();Statement s=c.createStatement()){s.execute(sql);}}
 @Configuration(proxyBeanMethods=false)
 static class LocalVerification{
  @Bean static BeanDefinitionRegistryPostProcessor replaceDecoder(){
   return new BeanDefinitionRegistryPostProcessor(){
    @Override public void postProcessBeanDefinitionRegistry(BeanDefinitionRegistry r){
     r.removeBeanDefinition("contentJwtDecoder");
     r.registerBeanDefinition("contentJwtDecoder",BeanDefinitionBuilder.genericBeanDefinition(JwtDecoder.class,()->NimbusJwtDecoder.withPublicKey(publicKey).build()).getBeanDefinition());
    }
    @Override public void postProcessBeanFactory(org.springframework.beans.factory.config.ConfigurableListableBeanFactory f){}
   };
  }
 }
 @BeforeAll void start()throws Exception{
  Assumptions.assumeTrue("1".equals(env("MEDICURIA_CONTENT_CLIENT_PG_TEST")));
  KeyPairGenerator g=KeyPairGenerator.getInstance("RSA");g.initialize(2048);KeyPair kp=g.generateKeyPair();publicKey=(RSAPublicKey)kp.getPublic();privateKey=(RSAPrivateKey)kp.getPrivate();
  exec("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_content_runtime') THEN CREATE ROLE medicuria_content_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD '"+PW+"';END IF;END $$");
  app=new SpringApplicationBuilder(Platform.class,LocalVerification.class).properties(Map.of("server.port","0","spring.datasource.url",env("MEDICURIA_CONTENT_CLIENT_TEST_JDBC_URL"),"spring.datasource.username","medicuria_content_runtime","spring.datasource.password",PW,"spring.sql.init.mode","never","medicuria.content.db-runtime-role","medicuria_content_runtime","medicuria.content.facility-zone","UTC")).run();
  base="http://127.0.0.1:"+((ServletWebServerApplicationContext)app).getWebServer().getPort();
 }
 @AfterAll void stop(){if(app!=null)app.close();}
 @BeforeEach void schema()throws Exception{
  Assumptions.assumeTrue("1".equals(env("MEDICURIA_CONTENT_CLIENT_PG_TEST")));
  exec("DROP SCHEMA IF EXISTS medicuria_content CASCADE");
  try(var files=Files.list(Path.of("../clinical-content-core/db/migration"))){for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted().toList())exec(Files.readString(f));}
 }
 String token(UUID cell,UUID facility,List<String> grants)throws Exception{
  var c=new JWTClaimsSet.Builder().subject(SERVICE.toString()).claim("medicuria_cell",cell.toString()).claim("medicuria_facility",facility.toString()).claim("medicuria_permissions",grants).claim("medicuria_grant_expires",Instant.now().getEpochSecond()+600).expirationTime(Date.from(Instant.now().plusSeconds(600))).build();
  SignedJWT j=new SignedJWT(new JWSHeader(JWSAlgorithm.RS256),c);j.sign(new RSASSASigner(privateKey));return j.serialize();
 }
 ContentActivations client(){return new ContentActivations(base,(c,f)->token(c,f,List.of("m30:activation_read")),Clock.systemUTC());}
 UUID activate(UUID facility,Subject s,long version,UUID previous)throws Exception{
  UUID id=UUID.randomUUID();
  try(Connection c=admin();PreparedStatement p=c.prepareStatement("INSERT INTO medicuria_content.activations(id,cell_id,facility_id,subject_type,subject_key,subject_id,status,activated_by,previous_id,version) VALUES(?,?,?,?,?,?,'ACTIVE',?,?,?)")){
   p.setObject(1,id);p.setObject(2,CELL);p.setObject(3,facility);p.setString(4,s.type().name());p.setString(5,s.key());p.setObject(6,UUID.randomUUID());p.setObject(7,ACTIVATOR);p.setObject(8,previous);p.setLong(9,version);p.executeUpdate();
  }
  return id;
 }
 void supersede(UUID id)throws Exception{exec("UPDATE medicuria_content.activations SET status='SUPERSEDED',end_reason='SYNTHETIC' WHERE id='"+id+"'");}
 String refused(Runnable r){return assertThrows(Refused.class,r::run).code();}
 Map<Subject,Pin> pin(Subject... s){return client().pinForDecision(CELL,FAC,Set.of(s));}

 @Test void pinsTheActiveVersionOverRealHttp()throws Exception{
  UUID id=activate(FAC,FORMULARY,3,null);
  Pin p=pin(FORMULARY).get(FORMULARY);
  assertEquals(id,p.activationId());assertEquals(3,p.version());assertEquals("FORMULARY:SYNTHETIC-FORMULARY@"+id+"#3",p.reference());
 }
 @Test void anEarlierDecisionKeepsItsVersionAfterANewActivation()throws Exception{
  UUID first=activate(FAC,FORMULARY,1,null);
  Pin before=pin(FORMULARY).get(FORMULARY);
  supersede(first);UUID second=activate(FAC,FORMULARY,2,first);
  Pin after=pin(FORMULARY).get(FORMULARY);
  assertEquals(first,before.activationId());assertEquals(1,before.version());
  assertEquals(second,after.activationId());assertEquals(2,after.version());
 }
 @Test void oneDecisionPinsEverySubjectOrNone()throws Exception{
  activate(FAC,FORMULARY,1,null);
  assertEquals("no_active_content",refused(()->pin(FORMULARY,RULES)));
  activate(FAC,RULES,1,null);
  assertEquals(2,pin(FORMULARY,RULES).size());
 }
 @Test void nothingActiveMeansNoPin(){assertEquals("no_active_content",refused(()->pin(FORMULARY)));}
 @Test void supersededContentIsNotPinned()throws Exception{
  supersede(activate(FAC,FORMULARY,1,null));assertEquals("no_active_content",refused(()->pin(FORMULARY)));
 }
 @Test void anotherFacilitysActivationIsInvisible()throws Exception{
  activate(OTHER,FORMULARY,1,null);assertEquals("no_active_content",refused(()->pin(FORMULARY)));
 }
 @Test void tokenWithoutTheGrantIsRefused()throws Exception{
  activate(FAC,FORMULARY,1,null);
  var c=new ContentActivations(base,(x,f)->token(x,f,List.of("m30:package_read")),Clock.systemUTC());
  assertEquals("content_unavailable",refused(()->c.pinForDecision(CELL,FAC,Set.of(FORMULARY))));
 }
 @Test void forgedTokenIsRefused()throws Exception{
  activate(FAC,FORMULARY,1,null);
  var c=new ContentActivations(base,(x,f)->"forged.token.value",Clock.systemUTC());
  assertEquals("content_unavailable",refused(()->c.pinForDecision(CELL,FAC,Set.of(FORMULARY))));
 }
 @Test void unreachableServiceIsRefused(){
  var c=new ContentActivations("http://127.0.0.1:1",(x,f)->"t",Clock.systemUTC());
  assertEquals("content_unavailable",refused(()->c.pinForDecision(CELL,FAC,Set.of(FORMULARY))));
 }
 @Test void malformedOrAmbiguousAnswersAreRefused()throws Exception{
  String good="{\"id\":\""+UUID.randomUUID()+"\",\"subjectType\":\"FORMULARY\",\"subjectKey\":\"SYNTHETIC-FORMULARY\",\"subjectId\":\""+UUID.randomUUID()+"\",\"status\":\"ACTIVE\",\"version\":1}";
  for(String body:List.of("{}","[]","not json","{\"items\":{}}","{\"items\":[{\"subjectType\":\"FORMULARY\",\"subjectKey\":\"SYNTHETIC-FORMULARY\",\"status\":\"ACTIVE\"}]}","{\"items\":["+good+","+good+"]}",good.replace("\"status\":\"ACTIVE\"","\"status\":\"SUSPENDED\"").transform(x->"{\"items\":["+x+"]}"))){
   HttpServer s=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
   s.createContext("/",x->{byte[] b=body.getBytes(StandardCharsets.UTF_8);x.sendResponseHeaders(200,b.length);x.getResponseBody().write(b);x.close();});
   s.start();
   try{var c=new ContentActivations("http://127.0.0.1:"+s.getAddress().getPort(),(x,f)->"t",Clock.systemUTC());assertEquals("content_unavailable",refused(()->c.pinForDecision(CELL,FAC,Set.of(FORMULARY))),body);}
   finally{s.stop(0);}
  }
 }
 @Test void unconfiguredClientIsRefused(){
  assertEquals("content_not_configured",refused(()->new ContentActivations(null,(x,f)->"t",Clock.systemUTC())));
  assertEquals("content_not_configured",refused(()->new ContentActivations("http://h",null,Clock.systemUTC())));
 }
}
