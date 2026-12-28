package org.medicuria.pharmacy;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import com.nimbusds.jose.*;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jwt.*;
import java.security.*;
import java.security.interfaces.RSAPublicKey;
import java.sql.*;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import java.util.Date;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.web.SecurityFilterChain;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;

/**
 * The relay against the real clinical-core schema (all migrations and overlays, read through the restricted reader role and the printed authority SQL) and the real M13 HTTP API with signed JWTs,
 * on PostgreSQL 18.6. M08's release authority is the labelled TEST DOUBLE of PharmacyPgIntegrationTest; synthetic data only, seeded straight into the M08 tables.
 */
@SpringBootTest(classes={Api.class,Platform.Errors.class,Db.class,SecondPersonService.class,ConfigService.class,StockService.class,DispenseService.class,ExceptionService.class,SupplyService.class,CountsCounsellingService.class,ReportsService.class,FeedRelayHttpPgIntegrationTest.Cfg.class},
 webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,properties={"medicuria.pharmacy.db-runtime-role=medicuria_pharmacy_runtime","medicuria.pharmacy.facility-zone=UTC"})
class FeedRelayHttpPgIntegrationTest {
 static final String ISSUER="https://issuer.synthetic.test",AUDIENCE="medicuria-pharmacy",READER_PW="m13-feed-reader-ci-only",UNIT="SYN-UNIT",LOC="SYN-LOC",SYSTEM="urn:synthetic:units",PROD_ACTOR="SYN-PROD-A";
 static final PgFixture.GateEnv ENV=new PgFixture.GateEnv();
 static final KeyPair KEYS;
 static{try{KeyPairGenerator g=KeyPairGenerator.getInstance("RSA");g.initialize(2048);KEYS=g.generateKeyPair();}catch(GeneralSecurityException e){throw new ExceptionInInitializerError(e);}}

 @Configuration(proxyBeanMethods=false) @EnableAutoConfiguration @EnableWebSecurity
 static class Cfg {
  @Bean Clock clock(){return Clock.systemUTC();}
  @Bean javax.sql.DataSource dataSource(){return PgFixture.runtime();}
  @Bean PharmacyModuleGate gate(){return new PharmacyModuleGate(ENV);}
  @Bean PharmacyPgIntegrationTest.FakeM08 authority(){return new PharmacyPgIntegrationTest.FakeM08();}
  @Bean FilterRegistrationBean<PharmacyModuleGate.Filter> gateFilter(PharmacyModuleGate g){return Platform.gateRegistration(g);}
  @Bean SecurityFilterChain chain(HttpSecurity http)throws Exception{
   http.csrf(AbstractHttpConfigurer::disable).sessionManagement(s->s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
    .authorizeHttpRequests(a->a.anyRequest().authenticated()).oauth2ResourceServer(o->o.jwt(Customizer.withDefaults()));
   return http.build();
  }
  @Bean JwtDecoder decoder(){
   NimbusJwtDecoder d=NimbusJwtDecoder.withPublicKey((RSAPublicKey)KEYS.getPublic()).build();
   d.setJwtValidator(Platform.Security.validator(ISSUER,AUDIENCE));
   return d;
  }
 }
 @LocalServerPort int port;
 @Autowired ConfigService config;@Autowired StockService stock;@Autowired DispenseService dispense;@Autowired ExceptionService exceptions;@Autowired SupplyService supply;@Autowired PharmacyPgIntegrationTest.FakeM08 m08;@Autowired Db db;

 UUID cell,tenant,fac;Actor maker,checker,pharm,second,feed;

 static String ccEnv(String n){return System.getenv("MEDICURIA_CC_TEST_"+n);}
 static boolean enabled(){return "1".equals(System.getenv("MEDICURIA_PHARMACY_PG_TEST"))&&ccEnv("ADMIN_JDBC_URL")!=null;}
 static Connection ccAdmin()throws SQLException{return DriverManager.getConnection(ccEnv("ADMIN_JDBC_URL"),ccEnv("ADMIN_USER"),ccEnv("ADMIN_PASSWORD"));}

 @BeforeAll static void schema()throws Exception{
  assumeTrue(enabled());
  PgFixture.applySchema();
  try(Connection c=ccAdmin();Statement s=c.createStatement()){
   s.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='"+FeedRelay.READER_ROLE+"') THEN CREATE ROLE "+FeedRelay.READER_ROLE+" LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '"+READER_PW+"';END IF;END $$");
   s.execute(FeedRelay.sourceAuthoritySql());
  }
 }
 @BeforeEach void scope(){
  assumeTrue(enabled());
  ENV.values.clear();ENV.enable();
  m08.safetyRevision=7;m08.ttl=Duration.ofMinutes(5);m08.loseConsume=false;m08.outcome=ReleaseAuthority.Outcome.AUTHORIZED;
  cell=UUID.randomUUID();tenant=UUID.randomUUID();fac=UUID.randomUUID();
  maker=actor(UUID.randomUUID(),Perm.ALL);checker=actor(UUID.randomUUID(),Perm.ALL);pharm=actor(UUID.randomUUID(),Perm.ALL);second=actor(UUID.randomUUID(),Perm.ALL);
  feed=actor(UUID.randomUUID(),Set.of(Perm.FEED));
 }
 Actor actor(UUID id,Set<String> grants){return new Actor(id,cell,fac,grants);}
 static UUID k(){return UUID.randomUUID();}

 String token(FeedRelay.Scope s)throws Exception{
  var claims=new JWTClaimsSet.Builder().issuer(ISSUER).audience(AUDIENCE).subject(feed.id().toString()).issueTime(Date.from(Instant.now().minusSeconds(5))).expirationTime(Date.from(Instant.now().plusSeconds(300)))
   .claim("medicuria_cell",s.cell().toString()).claim("medicuria_facility",s.facility().toString()).claim("medicuria_permissions",List.of(Perm.FEED)).claim("medicuria_grant_expires",Instant.now().plusSeconds(300).getEpochSecond()).build();
  var jwt=new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.RS256).build(),claims);
  jwt.sign(new RSASSASigner(KEYS.getPrivate()));
  return jwt.serialize();
 }
 FeedRelay relay(String base){
  FeedRelay.Tokens tokens=this::token;
  return new FeedRelay(()->PgFixture.runtime().getConnection(),()->DriverManager.getConnection(ccEnv("ADMIN_JDBC_URL"),FeedRelay.READER_ROLE,READER_PW),List.of(new FeedRelay.Scope(cell,tenant,fac)),
   new FeedRelay.Client(base,tokens),new PharmacyModuleGate(ENV),new FeedRelay.Policy(Duration.ofMinutes(5),50,60,Duration.ofMillis(1),Duration.ofMillis(1)),Clock.systemUTC());
 }
 FeedRelay relay(){return relay("http://127.0.0.1:"+port);}

 // ---- synthetic rows in the real M08 tables. Foreign keys and guards are bypassed only for this seeding connection, because the M08 write path is not under test here.
 void seed(Work w)throws Exception{try(Connection c=ccAdmin()){c.setAutoCommit(false);try(Statement s=c.createStatement()){s.execute("SET LOCAL session_replication_role=replica");}w.run(c);c.commit();}}
 interface Work{void run(Connection c)throws Exception;}
 UUID orderVersion(UUID order,UUID patient,UUID formulary,long version,String status,String quantity,Instant at)throws Exception{
  UUID event=UUID.randomUUID();
  seed(c->{
   try(PreparedStatement p=c.prepareStatement("INSERT INTO medication_orders(tenant_id,facility_id,order_id,patient_id,encounter_id,prescriber_id,current_version,status) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING")){
    p.setObject(1,tenant);p.setObject(2,fac);p.setObject(3,order);p.setObject(4,patient);p.setObject(5,UUID.randomUUID());p.setObject(6,UUID.randomUUID());p.setLong(7,version);p.setString(8,status);p.executeUpdate();
   }
   try(PreparedStatement p=c.prepareStatement("INSERT INTO medication_order_versions(tenant_id,facility_id,order_id,version,status,command_id,formulary_entry_id,formulary_version,medication_display,high_alert,priority,dose_value,dose_unit_system,dose_unit_code,route_system,route_code,frequency_system,frequency_code,as_needed,dispense_quantity_value,dispense_unit_system,dispense_unit_code,indication_text,recorded_by,recorded_at,authorization_ref) "+
     "VALUES(?,?,?,?,?,?,?,1,'SYN-DISPLAY',false,'routine',1,'urn:synthetic:units','SYN','urn:synthetic:route','SYN','urn:synthetic:freq','SYN',false,?::numeric,?,?,'SYN-INDICATION',?,now(),'SYNTHETIC-TEST-AUTH-0001')")){
    int i=1;p.setObject(i++,tenant);p.setObject(i++,fac);p.setObject(i++,order);p.setLong(i++,version);p.setString(i++,status);p.setObject(i++,UUID.randomUUID());p.setObject(i++,formulary);
    p.setString(i++,quantity);p.setString(i++,quantity==null?null:SYSTEM);p.setString(i++,quantity==null?null:UNIT);p.setObject(i,UUID.randomUUID());p.executeUpdate();
   }
   insertEvent(c,event,"medication_order",order,version,"medication.order.changed","{\"orderId\":\""+order+"\",\"patientId\":\""+patient+"\",\"version\":"+version+",\"status\":\""+status+"\"}",at);
  });
  return event;
 }
 UUID stopEvent(UUID order,UUID dispense,long revision)throws Exception{
  UUID event=UUID.randomUUID();
  seed(c->insertEvent(c,event,"medication_release",UUID.randomUUID(),revision,"medication.release.stop_requested","{\"ticketId\":\""+UUID.randomUUID()+"\",\"dispenseId\":\""+dispense+"\",\"orderId\":\""+order+"\",\"reasonCode\":\"SYN_REASON\"}",Instant.now()));
  return event;
 }
 void insertEvent(Connection c,UUID event,String aggregate,UUID id,long revision,String type,String payload,Instant at)throws SQLException{
  try(PreparedStatement p=c.prepareStatement("INSERT INTO clinical_outbox(tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload,created_at) VALUES(?,?,?,?,?,?,?,1,?,?::jsonb,?)")){
   int i=1;p.setObject(i++,tenant);p.setObject(i++,fac);p.setObject(i++,event);p.setString(i++,aggregate);p.setObject(i++,id);p.setLong(i++,revision);p.setString(i++,type);p.setObject(i++,UUID.randomUUID());p.setString(i++,payload);p.setTimestamp(i,Timestamp.from(at));p.executeUpdate();
  }
 }
 long m13Count(String sql,Object...args){return new JdbcTemplate(PgFixture.admin()).queryForObject(sql,Long.class,args);}
 String m13Scalar(String sql,Object...args){return new JdbcTemplate(PgFixture.admin()).queryForObject(sql,String.class,args);}
 String delivery(UUID event){return m13Scalar("SELECT status FROM medicuria_pharmacy.feed_deliveries WHERE source_event_id=?",event);}

 // ---- bringing a dispense to AUTHORIZED through the real M13 service
 void active(String kind,String key,Map<String,Object> b){
  Reply r=config.propose(maker,k(),kind,new ConfigService.Propose(key,b,"synthetic test citation"));
  config.review(checker,k(),UUID.fromString(((Map<?,?>)r.body()).get("configId").toString()),new ConfigService.Review(true,null));
 }
 UUID authorized(UUID order,String product)throws Exception{
  active("PRODUCT_CONTROL",product,Map.of("controlled",false,"witnessRequired",false,"maxDispenseQuantity","100","unit",UNIT));
  active("PREPARATION_CHECKS","DEFAULT",Map.of("codes",List.of("SYN_CHECK_A")));
  active("RECIPIENT_CHECKS","DEFAULT",Map.of("codes",List.of("SYN_ID_CHECK")));
  active("MOVEMENT_REASONS","RECEIPT",Map.of("codes",List.of("SYN_RECEIPT")));
  UUID batch=id(stock.createBatch(pharm,k(),new StockService.NewBatch(product,"B"+k().toString().substring(0,8),LocalDate.now(ZoneOffset.UTC).plusDays(30).toString(),UNIT)),"batchId");
  UUID mv=id(stock.proposeMovement(pharm,k(),new StockService.NewMovement("RECEIPT",batch,LOC,"10","SYN-SOURCE","SYN_RECEIPT")),"movementId");
  stock.decideMovement(second,k(),mv,new StockService.Decide(true,null));
  UUID d=id(dispense.reserve(pharm,k(),new DispenseService.Reserve(order,product,"2",UNIT,LOC,null,"LOW_STOCK")),"dispenseId");
  dispense.requestRelease(pharm,k(),d);
  dispense.prepare(pharm,k(),d,new DispenseService.Prepare(List.of("SYN_CHECK_A")));
  assertEquals("AUTHORIZED",((Map<?,?>)dispense.consume(pharm,k(),d).body()).get("status"));
  return d;
 }
 static String code(UUID formulary){return formulary.toString().toUpperCase(Locale.ROOT);}
 static UUID id(Reply r,String key){return UUID.fromString(((Map<?,?>)r.body()).get(key).toString());}
 DispenseService.Handover hand(){return new DispenseService.Handover("SYN-RECIPIENT","SYN_ID_CHECK","2",true,null,Instant.now().toString());}

 // ----------------------------------------------------------------------------------------------- tests
 /** Each refusal is told once to the medication service: not again on the next pass, again after "send again" was refused too, and later when that service was away. */
 @Test void aRefusedPrescriptionIsToldOncePerRefusal()throws Exception{
  List<String> told=Collections.synchronizedList(new ArrayList<>());var answer=new java.util.concurrent.atomic.AtomicInteger(503);
  var clinical=com.sun.net.httpserver.HttpServer.create(new java.net.InetSocketAddress("127.0.0.1",0),0);
  clinical.createContext("/",x->{told.add(x.getRequestURI().getPath()+" "+new String(x.getRequestBody().readAllBytes(),java.nio.charset.StandardCharsets.UTF_8));x.sendResponseHeaders(answer.get(),-1);x.close();});
  clinical.start();
  try{
   UUID order=UUID.randomUUID();UUID event=orderVersion(order,UUID.randomUUID(),UUID.randomUUID(),1,"AUTHORIZED","0.00001",Instant.now());
   FeedRelay r=relay().withPrescribers(new PrescriberNotices("http://127.0.0.1:"+clinical.getAddress().getPort(),this::token,Duration.ZERO,Clock.systemUTC()));
   r.runOnce();assertEquals("BLOCKED",delivery(event));assertEquals(1,told.size());
   answer.set(201);r.runOnce();r.runOnce();
   assertEquals(2,told.size(),"tried again after the outage, then never again");assertEquals(told.get(0),told.get(1),"the same command");
   assertTrue(told.get(0).startsWith("/api/v1/medication/orders/"+order+"/pharmacy-refusals "));assertTrue(told.get(0).contains("QUANTITY_NOT_REPRESENTABLE"));
   new JdbcTemplate(PgFixture.admin()).update("UPDATE medicuria_pharmacy.feed_deliveries SET status='PENDING',next_attempt_at=NULL WHERE source_event_id=?",event);
   r.runOnce();r.runOnce();
   assertEquals(3,told.size());assertNotEquals(told.get(1),told.get(2),"a new refusal");
  }finally{clinical.stop(0);}
 }
 /** Each "Not supplied" is told once: again with the same command after a lost answer, never after that, and a second record is told by itself. */
 @Test void whatWasNotSuppliedIsToldOncePerRecord()throws Exception{
  List<String> told=Collections.synchronizedList(new ArrayList<>());var answer=new java.util.concurrent.atomic.AtomicInteger(0);
  var clinical=com.sun.net.httpserver.HttpServer.create(new java.net.InetSocketAddress("127.0.0.1",0),0);
  // 0: the request arrives and the answer is lost
  clinical.createContext("/",x->{told.add(x.getRequestURI().getPath()+" "+new String(x.getRequestBody().readAllBytes(),java.nio.charset.StandardCharsets.UTF_8));if(answer.get()>0)x.sendResponseHeaders(answer.get(),-1);x.close();});
  clinical.start();
  try{
   UUID order=UUID.randomUUID();orderVersion(order,UUID.randomUUID(),UUID.randomUUID(),1,"AUTHORIZED","5",Instant.now());
   FeedRelay r=relay().withPrescribers(new PrescriberNotices("http://127.0.0.1:"+clinical.getAddress().getPort(),this::token,Duration.ZERO,Clock.systemUTC()));
   r.runOnce();assertEquals(0,told.size());
   UUID first=id(supply.notSupplied(pharm,k(),order,new SupplyService.NotSupplied("OUT_OF_STOCK",null)),"recordId");
   String noted="SELECT count(*) FROM medicuria_pharmacy.not_supplied_notices WHERE record_id=?";
   r.runOnce();int lost=told.size();assertTrue(lost>=1);assertEquals(0L,m13Count(noted,first),"no answer: still to be told");
   answer.set(201);r.runOnce();r.runOnce();
   assertEquals(lost+1,told.size(),"tried again after the lost answer, then never again");assertEquals(1,new HashSet<>(told).stream().map(t->commandOf(t)).distinct().count(),"the same command");
   assertEquals(1L,m13Count(noted,first));
   assertTrue(told.get(0).startsWith("/api/v1/medication/orders/"+order+"/pharmacy-refusals "));
   assertTrue(told.get(0).contains("OUT_OF_STOCK")&&told.get(0).contains("\"outcome\":\"NOT_SUPPLIED\""));
   supply.notSupplied(pharm,k(),order,new SupplyService.NotSupplied("NO_MONEY",null));
   r.runOnce();r.runOnce();
   assertEquals(lost+2,told.size());assertNotEquals(commandOf(told.get(0)),commandOf(told.getLast()),"a new record");
   // the review's cancellation reaches the doctor as a question, so it is not told twice
   dispense.reviewDecision(pharm,k(),order,new DispenseService.ReviewDecision("CANCEL","synthetic reason",null));
   r.runOnce();assertEquals(lost+2,told.size());
  }finally{clinical.stop(0);}
 }
 static String commandOf(String told){var m=java.util.regex.Pattern.compile("\"commandId\":\"([0-9a-f-]{36})\"").matcher(told);assertTrue(m.find());return m.group(1);}
 /** The note of who was told: one facility cannot see another's, and it is never changed or removed. */
 @Test void theNoteOfWhoWasToldIsScopedAndAddedOnly()throws Exception{
  var rights=new JdbcTemplate(PgFixture.admin()).queryForMap("SELECT c.relrowsecurity AND c.relforcerowsecurity AS forced,has_table_privilege('medicuria_pharmacy_runtime',c.oid,'SELECT') AND has_table_privilege('medicuria_pharmacy_runtime',c.oid,'INSERT') AS adds,"+
   "has_table_privilege('medicuria_pharmacy_runtime',c.oid,'UPDATE') OR has_table_privilege('medicuria_pharmacy_runtime',c.oid,'DELETE') AS changes FROM pg_class c WHERE c.oid='medicuria_pharmacy.not_supplied_notices'::regclass");
  assertEquals(true,rights.get("forced"));assertEquals(true,rights.get("adds"));assertEquals(false,rights.get("changes"));
  UUID order=UUID.randomUUID();orderVersion(order,UUID.randomUUID(),UUID.randomUUID(),1,"AUTHORIZED","5",Instant.now());relay().runOnce();
  UUID record=id(supply.notSupplied(pharm,k(),order,new SupplyService.NotSupplied("NO_MONEY",null)),"recordId");
  db.scoped(pharm,()->db.jdbc.update("INSERT INTO medicuria_pharmacy.not_supplied_notices(cell_id,facility_id,record_id) VALUES (?,?,?)",cell,fac,record));
  String seen="SELECT record_id FROM medicuria_pharmacy.not_supplied_notices WHERE record_id=?";
  assertEquals(1,db.scoped(pharm,()->db.rows(seen,record)).size());
  Actor elsewhere=new Actor(k(),cell,UUID.randomUUID(),Perm.ALL);
  assertEquals(0,db.scoped(elsewhere,()->db.rows(seen,record)).size());
 }
 @Test void anOrderCancelledAfterConsumeStopsTheAuthorizedDispenseThroughTheRelay()throws Exception{
  UUID order=UUID.randomUUID(),patient=UUID.randomUUID(),formulary=UUID.randomUUID();
  String product=formulary.toString().toUpperCase(Locale.ROOT);
  orderVersion(order,patient,formulary,1,"AUTHORIZED","5",Instant.now());
  assertEquals(1,relay().runOnce().delivered());
  UUID d=authorized(order,product);
  assertEquals("AUTHORIZED",m13Scalar("SELECT status FROM medicuria_pharmacy.dispenses WHERE dispense_id=?",d));

  UUID cancel=orderVersion(order,patient,formulary,2,"CANCELLED","5",Instant.now());
  UUID stop=stopEvent(order,d,3);
  var pass=relay().runOnce();
  assertEquals(2,pass.delivered(),pass.toString());
  assertEquals("DELIVERED",delivery(stop));assertEquals("DELIVERED",delivery(cancel));
  assertEquals("true",m13Scalar("SELECT stop_requested::text FROM medicuria_pharmacy.dispenses WHERE dispense_id=?",d));
  assertEquals("AUTHORIZED",m13Scalar("SELECT status FROM medicuria_pharmacy.dispenses WHERE dispense_id=?",d),"the stop blocks handover; it does not pretend the dispense never happened");
  assertEquals("CANCELLED",m13Scalar("SELECT status FROM medicuria_pharmacy.order_feed WHERE order_ref=?",order));
  assertEquals(1L,m13Count("SELECT count(*) FROM medicuria_pharmacy.dispense_exceptions WHERE dispense_id=? AND kind='STOP_REQUESTED' AND status='OPEN'",d));

  Violation v=assertThrows(Violation.class,()->dispense.handover(pharm,k(),d,hand()));
  assertEquals("stop_requested",v.code());
  assertEquals(0L,m13Count("SELECT count(*) FROM medicuria_pharmacy.handovers WHERE dispense_id=?",d),"no handover row");
 }

 @Test void orderContentIsCarriedExactlyAndNotDefaulted()throws Exception{
  UUID order=UUID.randomUUID(),patient=UUID.randomUUID(),formulary=UUID.randomUUID();
  orderVersion(order,patient,formulary,1,"AUTHORIZED","12.5000",Instant.now());
  relay().runOnce();
  var row=new JdbcTemplate(PgFixture.admin()).queryForMap("SELECT patient_ref::text p,product_code c,quantity::text q,unit u,unit_system s,unit_code x,priority r,status st,order_version v FROM medicuria_pharmacy.order_feed WHERE order_ref=?",order);
  assertEquals(patient.toString(),row.get("p"));assertEquals(formulary.toString().toUpperCase(Locale.ROOT),row.get("c"));
  assertEquals(0,new java.math.BigDecimal("12.5").compareTo(new java.math.BigDecimal((String)row.get("q"))));
  assertEquals(UNIT,row.get("u"));assertEquals(SYSTEM,row.get("s"));assertEquals(UNIT,row.get("x"));assertEquals("routine",row.get("r"));assertEquals("ACTIVE",row.get("st"));
 }

 @Test void draftsAndOrdersWithoutADispenseQuantityAreSkippedVisibly()throws Exception{
  UUID draft=orderVersion(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),1,"DRAFT","5",Instant.now());
  UUID none=orderVersion(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),1,"AUTHORIZED",null,Instant.now());
  var r=relay().runOnce();
  assertEquals(2,r.skipped());assertEquals(0,r.delivered());
  assertEquals("SKIPPED",delivery(draft));assertEquals("SKIPPED",delivery(none));
  assertEquals(0L,m13Count("SELECT count(*) FROM medicuria_pharmacy.order_feed WHERE cell_id=?",cell));
  var st=relay().status().getFirst();assertEquals(2,st.skipped());
  assertTrue(FeedRelay.healthy(relay().status(),Instant.now(),Duration.ofMinutes(15)),"a skipped order is not a failure");
 }

 /** A prescription without a quantity stays listed however old it is; only a newer version (completed or stopped) ends it. */
 @Test void anUnfinishedPrescriptionStaysListedUntilItIsCompletedOrStopped()throws Exception{
  var lists=new OrderDeliveryService(db,"");Instant longAgo=Instant.now().minus(Duration.ofDays(30));
  UUID completed=UUID.randomUUID(),stopped=UUID.randomUUID(),waiting=UUID.randomUUID(),patient=UUID.randomUUID(),formulary=UUID.randomUUID();
  for(UUID order:List.of(completed,stopped,waiting))orderVersion(order,patient,formulary,1,"AUTHORIZED",null,longAgo);
  relay().runOnce();
  var before=lists.list(pharm);
  assertEquals(3,((List<?>)before.get("quantityMissing")).size());assertEquals(3L,((Number)before.get("quantityMissingTotal")).longValue());
  orderVersion(completed,patient,formulary,2,"AUTHORIZED","5",Instant.now());orderVersion(stopped,patient,formulary,2,"CANCELLED",null,Instant.now());
  relay().runOnce();
  var after=lists.list(pharm);
  assertEquals(1,((List<?>)after.get("quantityMissing")).size());assertEquals(1L,((Number)after.get("quantityMissingTotal")).longValue());
  assertEquals(waiting.toString(),String.valueOf(((Map<?,?>)((List<?>)after.get("quantityMissing")).getFirst()).get("orderRef")));
  var administrator=lists.list(actor(UUID.randomUUID(),Set.of(Perm.ADMIN_REQUEST_HANDLE)));
  assertFalse(administrator.containsKey("quantityMissing"));assertFalse(administrator.containsKey("quantityMissingTotal"));
 }

 @Test void aQuantityM13CannotHoldExactlyIsBlockedNeverRoundedAndHoldsNothingElseBack()throws Exception{
  UUID order=UUID.randomUUID();
  UUID bad=orderVersion(order,UUID.randomUUID(),UUID.randomUUID(),1,"AUTHORIZED","1.23456",Instant.now());
  UUID good=orderVersion(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),1,"AUTHORIZED","2",Instant.now());
  var r=relay().runOnce();
  assertEquals(1,r.blocked());assertEquals(1,r.delivered());
  assertEquals("BLOCKED",delivery(bad));assertEquals("DELIVERED",delivery(good));
  // HND-02: the doctor who wrote it reads the refusal and its reason
  var asker=new Actor(UUID.randomUUID(),cell,fac,Set.of(Perm.READ));
  var told=dispense.orderDelivery(asker,order);
  assertEquals("REFUSED",told.get("state"));assertEquals("QUANTITY_NOT_REPRESENTABLE",told.get("reason"));
  assertEquals("not_found",assertThrows(Violation.class,()->dispense.orderDelivery(asker,UUID.randomUUID())).code());
  assertEquals(0L,m13Count("SELECT count(*) FROM medicuria_pharmacy.order_feed WHERE order_ref=?",order));
  var st=relay().status().getFirst();
  assertEquals(1,st.blocked());assertEquals("QUANTITY_NOT_REPRESENTABLE",st.lastError());
  assertTrue(FeedRelay.healthy(List.of(st),Instant.now(),Duration.ofMinutes(15)),"a refused order waits for a person; the relay itself works");
 }

 @Test void replayIsIdempotentAndAStaleVersionCountsAsDelivered()throws Exception{
  UUID order=UUID.randomUUID(),patient=UUID.randomUUID(),formulary=UUID.randomUUID();
  orderVersion(order,patient,formulary,3,"AUTHORIZED","5",Instant.now());
  assertEquals(1,relay().runOnce().delivered());
  assertEquals(0,relay().runOnce().captured(),"the overlap re-read adds nothing");
  UUID older=orderVersion(order,patient,formulary,2,"AUTHORIZED","5",Instant.now());
  assertEquals(1,relay().runOnce().delivered());
  assertEquals("DELIVERED",delivery(older));
  assertEquals("3",m13Scalar("SELECT order_version::text FROM medicuria_pharmacy.order_feed WHERE order_ref=?",order));
 }

 @Test void anEventThatAppearsBehindTheWatermarkIsCapturedWithinTheOverlap()throws Exception{
  UUID order=UUID.randomUUID(),patient=UUID.randomUUID(),formulary=UUID.randomUUID();
  orderVersion(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),1,"AUTHORIZED","1",Instant.now());
  relay().runOnce();
  UUID late=orderVersion(order,patient,formulary,1,"AUTHORIZED","5",Instant.now().minusSeconds(60));
  assertEquals(1,relay().runOnce().captured());
  assertEquals("DELIVERED",delivery(late));
 }

 @Test void outageLosesNothingAndAStopIsRetriedUntilDelivered()throws Exception{
  UUID order=UUID.randomUUID();
  UUID formulary=UUID.randomUUID();
  orderVersion(order,UUID.randomUUID(),formulary,1,"AUTHORIZED","5",Instant.now());
  relay().runOnce();
  UUID d=authorized(order,code(formulary));
  UUID stop=stopEvent(order,d,3);
  var down=relay("http://127.0.0.1:1").runOnce();
  assertTrue(down.retrying()>=1);assertEquals("PENDING",delivery(stop));
  assertEquals("false",m13Scalar("SELECT stop_requested::text FROM medicuria_pharmacy.dispenses WHERE dispense_id=?",d));
  var st=relay().status().getFirst();assertEquals(1,st.pending());assertEquals("M13_UNREACHABLE",st.lastError());
  assertFalse(FeedRelay.healthy(List.of(st),Instant.now().plusSeconds(3600),Duration.ofMinutes(15)),"an ageing stop must read unhealthy");
  Thread.sleep(10);
  assertEquals(1,relay().runOnce().delivered());
  assertEquals("true",m13Scalar("SELECT stop_requested::text FROM medicuria_pharmacy.dispenses WHERE dispense_id=?",d));
 }

 @Test void aStopForAnUnknownDispenseIsRetriedNotDroppedAndCanSucceedLater()throws Exception{
  UUID stop=stopEvent(UUID.randomUUID(),UUID.randomUUID(),3);
  assertTrue(relay().runOnce().retrying()>=1);
  assertEquals("PENDING",delivery(stop));
  assertEquals("NOT_FOUND",relay().status().getFirst().lastError());
 }

 @Test void aStopGoesBeforeAnOlderOrderBacklog()throws Exception{
  UUID order=UUID.randomUUID();
  UUID formulary=UUID.randomUUID();
  orderVersion(order,UUID.randomUUID(),formulary,1,"AUTHORIZED","5",Instant.now());
  relay().runOnce();
  UUID d=authorized(order,code(formulary));
  for(int i=0;i<3;i++)orderVersion(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),1,"AUTHORIZED","5",Instant.now().minusSeconds(10+i));
  UUID stop=stopEvent(order,d,3);
  var r=relay().runOnce();
  assertEquals(4,r.delivered(),r.toString());assertEquals("DELIVERED",delivery(stop));
  assertEquals(1L,m13Count("SELECT count(*) FROM medicuria_pharmacy.dispense_exceptions WHERE dispense_id=?",d));
 }

 @Test void concurrentRelaysDeliverEachEventOnce()throws Exception{
  UUID order=UUID.randomUUID();
  UUID formulary=UUID.randomUUID();
  orderVersion(order,UUID.randomUUID(),formulary,1,"AUTHORIZED","5",Instant.now());
  relay().runOnce();
  UUID d=authorized(order,code(formulary));
  UUID stop=stopEvent(order,d,3);
  for(int i=0;i<5;i++)orderVersion(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),1,"AUTHORIZED","5",Instant.now());
  ExecutorService pool=Executors.newFixedThreadPool(4);
  try{
   var go=new CountDownLatch(1);List<Future<FeedRelay.Summary>> fs=new ArrayList<>();
   for(int i=0;i<4;i++)fs.add(pool.submit(()->{go.await();return relay().runOnce();}));
   go.countDown();
   int delivered=0;for(var f:fs)delivered+=f.get(120,TimeUnit.SECONDS).delivered();
   assertEquals(6,delivered,"each event is delivered by exactly one relay");
  }finally{pool.shutdownNow();}
  assertEquals("DELIVERED",delivery(stop));
  assertEquals(1L,m13Count("SELECT count(*) FROM medicuria_pharmacy.inbox WHERE dispense_id=?",d),"one inbox row for the stop");
 }

 @Test void theRelayIsDarkByDefaultAndClosesWithTheGate()throws Exception{
  orderVersion(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),1,"AUTHORIZED","5",Instant.now());
  ENV.values.clear();
  var dark=relay().runOnce();
  assertTrue(dark.dark());assertEquals(0,dark.captured());
  assertEquals(0L,m13Count("SELECT count(*) FROM medicuria_pharmacy.feed_deliveries WHERE cell_id=?",cell));
  ENV.values.put(PharmacyModuleGate.ENABLED_ENV,"true");
  assertTrue(relay().runOnce().dark(),"both settings are needed");
  ENV.enable();
  assertFalse(relay().runOnce().dark());
 }

 @Test void healthIsFalseBeforeAnyCaptureAndWhenTheSourceCannotBeRead()throws Exception{
  var st=relay().status().getFirst();
  assertNull(st.lastCaptureAt());
  assertFalse(FeedRelay.healthy(List.of(st),Instant.now(),Duration.ofMinutes(15)),"never having captured is not healthy");
  relay().runOnce();
  assertTrue(FeedRelay.healthy(relay().status(),Instant.now(),Duration.ofMinutes(15)));
  FeedRelay.Tokens tokens=this::token;
  FeedRelay blind=new FeedRelay(()->PgFixture.runtime().getConnection(),()->{throw new SQLException("source down");},List.of(new FeedRelay.Scope(cell,tenant,fac)),
   new FeedRelay.Client("http://127.0.0.1:"+port,tokens),new PharmacyModuleGate(ENV),FeedRelay.Policy.standard(),Clock.systemUTC());
  blind.runOnce();
  var after=relay().status().getFirst();
  assertEquals("SOURCE_CAPTURE_FAILED",after.lastCaptureError());
  assertFalse(FeedRelay.healthy(List.of(after),Instant.now(),Duration.ofMinutes(15)),"an unreadable source is not an empty queue");
 }

 @Test void theSourceAuthorityIsNarrowAndFacilityScoped()throws Exception{
  UUID other=UUID.randomUUID();
  // an event of another facility in the same tenant, and an unrelated event type in this facility
  seed(c->{
   insertEvent(c,UUID.randomUUID(),"medication_order",UUID.randomUUID(),1,"medication.order.changed","{}",Instant.now());
   try(PreparedStatement p=c.prepareStatement("UPDATE clinical_outbox SET facility_id=? WHERE tenant_id=? AND facility_id=?")){p.setObject(1,other);p.setObject(2,tenant);p.setObject(3,fac);p.executeUpdate();}
   insertEvent(c,UUID.randomUUID(),"medication_release",UUID.randomUUID(),2,"medication.release.decision_recorded","{}",Instant.now());
  });
  assertEquals(0,relay().runOnce().captured(),"neither is visible");
  try(Connection c=DriverManager.getConnection(ccEnv("ADMIN_JDBC_URL"),FeedRelay.READER_ROLE,READER_PW);Statement s=c.createStatement()){
   SQLException denied=assertThrows(SQLException.class,()->s.executeQuery("SELECT correlation_id FROM clinical_outbox LIMIT 1"));
   assertEquals("42501",denied.getSQLState());
   denied=assertThrows(SQLException.class,()->s.executeQuery("SELECT medication_display FROM medication_order_versions LIMIT 1"));
   assertEquals("42501",denied.getSQLState(),"no clinical display text");
   denied=assertThrows(SQLException.class,()->s.executeUpdate("UPDATE clinical_outbox SET delivered_at=now()"));
   assertEquals("42501",denied.getSQLState());
  }
 }
}
