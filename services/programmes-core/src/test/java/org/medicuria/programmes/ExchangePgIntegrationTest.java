package org.medicuria.programmes;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.security.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.*;
import org.medicuria.programmes.Db.Reply;
import org.medicuria.programmes.Domain.*;
import org.medicuria.programmes.Exchange.*;
import org.medicuria.programmes.Governance.*;
import tools.jackson.databind.json.JsonMapper;

/** Real PostgreSQL 18.6 (disposable, restricted runtime role, forced RLS) and the in-test peer. Opt-in: MEDICURIA_PROGRAMMES_PG_TEST=1. All records are SYNTHETIC. */
class ExchangePgIntegrationTest {
 static final String R="medicuria_programmes_runtime",PW="programmes-ci-only",T="medicuria_programmes.",DIAG="clinical.diagnostic.verified.v1",REPORT="report.snapshot.approved.v1",TASK="surveillance.task.assigned.v1";
 static final String OHN="ohn-synthetic";
 static class MutableClock extends Clock{volatile Instant now=Instant.now();public ZoneId getZone(){return ZoneOffset.UTC;}public Clock withZone(ZoneId z){return this;}public Instant instant(){return now;}}
 @TempDir Path secretsDir;
 MutableClock clock;Db db;SecretStore secrets;OhnClient ohn;Governance g;Exchange x;FacilitySettings settings;JdbcTemplate admin;TestPeer peer;DataSourceTransactionManager tm;JdbcTemplate runtime;
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),org=UUID.randomUUID(),juris=UUID.randomUUID(),ohnFacility=UUID.randomUUID(),system=UUID.randomUUID(),subscription=UUID.randomUUID();
 Actor maker,checker,worker;KeyPair peerKeys;
 volatile ConsentPort.Answer consent=ConsentPort.Answer.UNAVAILABLE;

 @BeforeAll static void env(){assumeTrue("1".equals(System.getenv("MEDICURIA_PROGRAMMES_PG_TEST")),"set MEDICURIA_PROGRAMMES_PG_TEST=1 with disposable PostgreSQL 18");}
 @BeforeEach void setUp()throws Exception{
  String url=System.getenv("MEDICURIA_PROGRAMMES_TEST_JDBC_URL");
  var ads=new DriverManagerDataSource(url,System.getenv("MEDICURIA_PROGRAMMES_TEST_ADMIN_USER"),System.getenv("MEDICURIA_PROGRAMMES_TEST_ADMIN_PASSWORD"));admin=new JdbcTemplate(ads);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='"+R+"') THEN CREATE ROLE "+R+" LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '"+PW+"'; END IF; END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_programmes_fence CASCADE");admin.execute("DROP SCHEMA IF EXISTS medicuria_programmes CASCADE");
  try(Connection c=ads.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){for(Path f:files.sorted().toList())s.execute(Files.readString(f));}
  var rds=new DriverManagerDataSource(url,R,PW);runtime=new JdbcTemplate(rds);tm=new DataSourceTransactionManager(rds);
  clock=new MutableClock();secrets=new SecretStore(secretsDir.toString());
  db=new Db(runtime,JsonMapper.builder().build(),tm,clock,R);build("");
  KeyPair own=KeyPairGenerator.getInstance("Ed25519").generateKeyPair();peerKeys=KeyPairGenerator.getInstance("Ed25519").generateKeyPair();
  Files.writeString(secretsDir.resolve(facility+".ohn-client"),"synthetic-secret");
  Files.writeString(secretsDir.resolve(facility+".ohn-sign"),Base64.getEncoder().encodeToString(own.getPrivate().getEncoded()));
  Files.writeString(secretsDir.resolve(facility+".ohn-peer"),Base64.getEncoder().encodeToString(peerKeys.getPublic().getEncoded()));
  maker=new Actor(UUID.randomUUID(),cell,facility,Perm.ALL);checker=new Actor(UUID.randomUUID(),cell,facility,Perm.ALL);worker=Actor.worker(cell,facility);
  peer=new TestPeer(false);
 }
 @AfterEach void tearDown(){if(peer!=null)peer.close();}
 boolean platform;
 void build(String authorization){
  ohn=new OhnClient(secrets,JsonMapper.builder().build(),clock,true);g=new Governance(db,secrets,ohn,authorization);settings=new FacilitySettings(db);
  x=new Exchange(db,ohn,secrets,g,(a,s,d,p)->consent,authorization);
 }
 static UUID k(){return UUID.randomUUID();}
 @SuppressWarnings("unchecked") static Map<String,Object> b(Reply r){return (Map<String,Object>)r.body();}
 static UUID id(Map<String,Object> m){return UUID.fromString(String.valueOf(m.get("id")));}
 static long v(Map<String,Object> m){return ((Number)m.get("version")).longValue();}
 static String code(Executable0 r){try{r.run();return "NO_ERROR";}catch(Violation e){return e.code();}catch(Exception e){throw new AssertionError(e);}}
 interface Executable0{void run()throws Exception;}
 long count(String sql,Object...a){return admin.queryForObject(sql,Long.class,a);}
 String state(UUID event){return admin.queryForObject("SELECT state FROM "+T+"outbox_messages WHERE event_id=?",String.class,event);}
 String hold(UUID event){return admin.queryForObject("SELECT hold_reason FROM "+T+"outbox_messages WHERE event_id=?",String.class,event);}
 void later(long seconds){clock.now=clock.now.plusSeconds(seconds);}
 static Decision yes(Map<String,Object> m){return new Decision(v(m),true,"Synthetic approval");}

 ConnectionRequest request(String mode,String profile,String gate,String... scope){
  if(platform)return new ConnectionRequest(mode,profile,OHN,peer.base(),peer.base()+"/idp-token",peer.base()+"/external-tokens","ohn-24",false,"medicuria-test",juris,org,ohnFacility,system,"health_exchange_sender","health_exchange",
   null,null,null,"ohn-assert","ohn-sign","ohn-peer",null,"AGREEMENT-SYN-1",1,gate,List.of(scope),"Synthetic connection");
  return new ConnectionRequest(mode,profile,OHN,peer.base(),peer.base()+"/token",null,null,false,"medicuria-test",juris,org,ohnFacility,system,"event_publisher","event_publication",
   "event_subscriber","event_consumption",subscription,"ohn-client","ohn-sign","ohn-peer",null,"AGREEMENT-SYN-1",1,gate,List.of(scope),"Synthetic connection");
 }
 Map<String,Object> connect(String profile,String... scope){
  var c=b(g.createConnection(maker,k(),request("SYNTHETIC",profile,null,scope)));
  c=b(g.handshake(maker,k(),id(c),new Step(v(c))));assertEquals("PASSED",c.get("handshakeStatus"),String.valueOf(c.get("handshakeCode")));
  return b(g.decideConnection(checker,k(),id(c),yes(c)));
 }
 void policy(String ds,String basis){
  var p=b(g.createPolicy(maker,k(),new PolicyRequest(ds,"PUBLIC_HEALTH",basis,"LAW-SYN-1","OHN","phi",List.copyOf(Domain.dataset(ds).fields()),"RET-SYN-1","APP-SYN-1",LocalDate.now(ZoneOffset.UTC).minusDays(2),null,"Synthetic policy")));
  g.decidePolicy(checker,k(),id(p),yes(p));
 }
 void on(String ds){g.setSwitch(maker,k(),ds,new SwitchRequest("REQUEST_ON",0L,"Synthetic request"));g.setSwitch(checker,k(),ds,new SwitchRequest("APPROVE_ON",1L,"Synthetic approval"));}
 void ready(String profile){connect(profile,DIAG,TASK);policy(DIAG,"STATUTORY");policy(TASK,"STATUTORY");on(DIAG);on(TASK);}
 static Map<String,Object> payload(String ds){Map<String,Object> p=new TreeMap<>();for(String f:Domain.dataset(ds).required())p.put(f,"SYN-"+f);return p;}
 Event event(UUID id,String record,int version,UUID supersedes){
  return new Event(id,DIAG,"1.0.0","medicuria-lis","R-"+record,"result",record,version,supersedes,supersedes==null?"upsert":"correct",clock.now,clock.now,k(),null,true,null,null,null,payload(DIAG));
 }
 UUID enqueue(String record,int version,UUID supersedes){UUID id=k();x.submit(maker,k(),event(id,record,version,supersedes));return id;}

 // ---- connection
 @Test void nothingIsConfiguredAndLocalWorkContinues(){
  assertEquals("NOT_CONFIGURED",g.connections(maker).get("state"));
  UUID e=enqueue("a",1,null);
  assertEquals(0,x.send(worker));assertEquals("committed_local",state(e));assertEquals("not_configured",hold(e));assertTrue(peer.bodies.isEmpty());
  assertEquals("NOT_CONFIGURED",x.outbox(maker,null,null,null,null,null,0,25).get("connection"));
 }
 @Test void connectionNeedsHandshakeAndASecondPerson(){
  var c=b(g.createConnection(maker,k(),request("SYNTHETIC","ohn_event",null,DIAG)));
  var draft=c;
  assertEquals("handshake_required",code(()->g.decideConnection(checker,k(),id(draft),yes(draft))));
  assertEquals("second_person_required",code(()->g.decideConnection(maker,k(),id(draft),yes(draft))));
  peer.publisherRole="other_role";
  var failed=b(g.handshake(maker,k(),id(c),new Step(v(c))));assertEquals("FAILED",failed.get("handshakeStatus"));assertEquals("denied_by_policy",failed.get("handshakeCode"));
  peer.publisherRole="event_publisher";
  var ok=b(g.handshake(maker,k(),id(c),new Step(v(failed))));assertEquals("PASSED",ok.get("handshakeStatus"));assertTrue(peer.stored.isEmpty(),"the handshake stores nothing at OHN");
  assertEquals("stale_version",code(()->g.decideConnection(checker,k(),id(draft),yes(draft))));
  var act=b(g.decideConnection(checker,k(),id(ok),yes(ok)));assertEquals("ACTIVE",act.get("status"));
  assertFalse(String.valueOf(act).contains("synthetic-secret"));assertEquals(true,((Map<?,?>)act.get("secretsSet")).get("secretRef"));
  var next=connect("ohn_event",DIAG);assertEquals(1,count("SELECT count(*) FROM "+T+"connections WHERE status='ACTIVE'"));assertEquals("RETIRED",admin.queryForObject("SELECT status FROM "+T+"connections WHERE id=?",String.class,id(act)));
  assertEquals("ACTIVE",next.get("status"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+T+"connections SET base_url='https://other.example.org',version=version+1 WHERE id=?",id(next)));
 }
 @Test void realDataStaysClosedWithoutGateEvidenceAndDeploymentAuthorization(){
  assertEquals("gate_evidence_required",code(()->g.createConnection(maker,k(),request("REAL","ohn_event",null,DIAG))));
  var c=b(g.createConnection(maker,k(),request("REAL","ohn_event","G1-SYN",DIAG)));var h=b(g.handshake(maker,k(),id(c),new Step(v(c))));
  assertEquals("real_data_not_authorized",code(()->g.decideConnection(checker,k(),id(h),yes(h))));
 }
 @Test void aDatasetStaysOffUntilTwoPeopleTurnItOn(){
  connect("ohn_event",DIAG);UUID e=enqueue("a",1,null);x.send(worker);assertEquals("dataset_off",hold(e));
  assertEquals("policy_not_configured",code(()->g.setSwitch(maker,k(),DIAG,new SwitchRequest("REQUEST_ON",0L,"Synthetic request"))));
  policy(DIAG,"STATUTORY");
  assertEquals("dataset_out_of_scope",code(()->g.setSwitch(maker,k(),TASK,new SwitchRequest("REQUEST_ON",0L,"Synthetic request"))));
  g.setSwitch(maker,k(),DIAG,new SwitchRequest("REQUEST_ON",0L,"Synthetic request"));
  assertEquals("second_person_required",code(()->g.setSwitch(maker,k(),DIAG,new SwitchRequest("APPROVE_ON",1L,"Synthetic approval"))));
  later(60);x.send(worker);assertEquals("dataset_off",hold(e));
  g.setSwitch(checker,k(),DIAG,new SwitchRequest("APPROVE_ON",1L,"Synthetic approval"));
  later(60);assertEquals(1,x.send(worker));assertEquals("received",state(e),"sent without any manual step");
  g.setSwitch(maker,k(),DIAG,new SwitchRequest("OFF",2L,"One person stops"));UUID e2=enqueue("b",1,null);x.send(worker);assertEquals("dataset_off",hold(e2));
 }
 @Test void consentDatasetsFailClosedAndStatutoryOnesDoNotAsk(){
  connect("ohn_event",DIAG);policy(DIAG,"CONSENT");on(DIAG);
  UUID none=enqueue("a",1,null);x.send(worker);assertEquals("consent_subject_missing",hold(none));
  UUID e=k();var base=event(e,"b",1,null);
  x.submit(maker,k(),new Event(e,DIAG,"1.0.0",base.sourceSystem(),base.sourceRecordRef(),"result","b",1,null,"upsert",clock.now,clock.now,k(),null,true,k(),null,null,payload(DIAG)));
  x.send(worker);assertEquals("consent_unavailable",hold(e));
  consent=ConsentPort.Answer.DENIED;later(60);x.send(worker);assertEquals("consent_denied",hold(e));
  consent=ConsentPort.Answer.ALLOWED;later(60);x.send(worker);assertEquals("received",state(e));
 }

 // ---- outbox
 @Test void theEnvelopeFollowsOhn24AndTheSpecificationAndIsSigned()throws Exception{
  ready("ohn_event");UUID e=enqueue("a",1,null);x.send(worker);
  @SuppressWarnings("unchecked") Map<String,Object> body=JsonMapper.builder().build().readValue(peer.stored.get(e.toString()),Map.class);
  assertEquals(TestPeer.FIELDS,body.keySet());assertEquals("phi",body.get("data_classification"));
  @SuppressWarnings("unchecked") Map<String,Object> env=(Map<String,Object>)body.get("payload");
  assertEquals(org.toString(),env.get("tenant_ref"));assertEquals(ohnFacility.toString(),env.get("facility_ref"));assertEquals(1,env.get("authority_epoch"));assertEquals(Domain.sha256(Domain.canonical(env.get("payload"))),env.get("payload_digest"));
  assertTrue(((String)env.get("signature_ref")).startsWith("ohn-sign;ed25519;"));
  assertEquals(1,count("SELECT count(*) FROM "+T+"receipts WHERE event_id=? AND source='TRANSPORT' AND status='received'",e));
  assertEquals("received",state(e),"a stored answer is not a business result");
 }
 @Test void eventsAreIdempotentOrderedAndImmutable(){
  UUID e=k();Event one=event(e,"a",1,null);x.submit(maker,k(),one);x.submit(maker,k(),one);assertEquals(1,count("SELECT count(*) FROM "+T+"outbox_messages"));
  var other=new Event(e,DIAG,"1.0.0",one.sourceSystem(),one.sourceRecordRef(),"result","a",1,null,"upsert",clock.now,clock.now,k(),null,true,null,null,null,new TreeMap<>(Map.of()){{putAll(payload(DIAG));put("status","other");}});
  assertEquals("event_digest_conflict",code(()->x.submit(maker,k(),other)));
  assertEquals("version_conflict",code(()->enqueue("a",1,null)));assertEquals("sequence_gap",code(()->enqueue("a",3,e)));
  assertEquals("not_found",code(()->enqueue("b",1,e)),"a correction names an event of the same record");
  enqueue("a",2,e);
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+T+"outbox_messages SET payload='{}',version=version+1 WHERE event_id=?",e));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM "+T+"outbox_messages WHERE event_id=?",e));
 }
 @Test void aRolledBackSourceChangeLeavesNoEvent(){
  assertThrows(IllegalStateException.class,()->db.scoped(maker,()->{x.enqueue(maker,k(),event(k(),"a",1,null));throw new IllegalStateException("source failed");}));
  assertEquals(0,count("SELECT count(*) FROM "+T+"outbox_messages"));
 }
 @Test void aLostAnswerResendsTheSameBytesOnce(){
  ready("ohn_event");UUID e=enqueue("a",1,null);UUID second=enqueue("a",2,e);
  peer.dropAnswer=true;x.send(worker);assertEquals("unknown",state(e));assertEquals("committed_local",state(second),"the next version waits");
  peer.dropAnswer=false;later(4000);x.send(worker);assertEquals("received",state(e));assertEquals("received",state(second));
  var sent=peer.bodies.stream().filter(s->s.contains("\"source_event_id\":\""+e+"\"")).toList();assertTrue(sent.size()>=2);assertEquals(1,new HashSet<>(sent).size(),"byte for byte the same");
  assertEquals(1,count("SELECT count(*) FROM "+T+"receipts WHERE event_id=? AND status='duplicate'",e));assertEquals(2,peer.stored.size());
 }
 @Test void outagesRetryWithoutLossThenQuarantineAndTwoPersonRedrive(){
  ready("ohn_event");settings.change(maker,k(),"max_attempts",new FacilitySettings.Change(2L,0L,"Synthetic limit"));settings.change(maker,k(),"max_redrives",new FacilitySettings.Change(1L,0L,"Synthetic limit"));
  UUID e=enqueue("a",1,null);peer.failWith=503;
  x.send(worker);assertEquals("retry_scheduled",state(e));assertEquals(0,x.send(worker),"the wait is respected");
  later(4000);x.send(worker);assertEquals("quarantined",state(e));
  @SuppressWarnings("unchecked") var ex=((List<Map<String,Object>>)x.exceptions(maker,"OPEN",0,25).get("items")).getFirst();assertEquals("attempts_exhausted",ex.get("failureCode"));
  var p=b(x.resolve(maker,k(),id(ex),new Resolution(v(ex),"PROPOSE","REDRIVE",null,"OHN is back")));
  assertEquals("second_person_required",code(()->x.resolve(maker,k(),id(p),new Resolution(v(p),"APPROVE",null,null,"Same person"))));
  x.resolve(checker,k(),id(p),new Resolution(v(p),"APPROVE",null,null,"Checked by another"));
  assertEquals("queued",state(e));x.send(worker);later(4000);x.send(worker);assertEquals("quarantined",state(e));
  @SuppressWarnings("unchecked") var ex2=((List<Map<String,Object>>)x.exceptions(maker,"OPEN",0,25).get("items")).getFirst();
  assertEquals("redrive_limit_reached",code(()->x.resolve(maker,k(),id(ex2),new Resolution(v(ex2),"PROPOSE","REDRIVE",null,"Again please"))));
  UUID rev=enqueue("a",2,e);peer.failWith=0;later(4000);x.send(worker);assertEquals("committed_local",state(rev),"an open exception holds the record");
  var c=b(x.resolve(maker,k(),id(ex2),new Resolution(v(ex2),"PROPOSE","REQUEST_REVISION","R-a-2","Newer revision exists")));x.resolve(checker,k(),id(c),new Resolution(v(c),"APPROVE",null,null,"Checked by another"));
  later(60);x.send(worker);assertEquals("received",state(rev),"an overdue-receipt alert does not hold later versions");
 }
 @Test void aStoppedPeerUsesNoAttemptAndPausesSending()throws Exception{
  ready("ohn_event");settings.change(maker,k(),"circuit_failures",new FacilitySettings.Change(2L,0L,"Synthetic limit"));
  UUID a=enqueue("a",1,null);enqueue("b",1,null);UUID c=enqueue("c",1,null);String base=peer.base();peer.close();
  later(400);assertEquals(2,x.send(worker),"the circuit opens after two failures");assertEquals("retry_scheduled",state(a));assertEquals("committed_local",state(c));assertEquals(0,count("SELECT sum(attempts) FROM "+T+"outbox_messages"));
  assertNotNull(x.outbox(maker,null,null,null,null,null,0,25).get("pausedUntil"));assertEquals(0,x.send(worker));assertNotNull(base);
 }
 @Test void aRedirectIsNotFollowedAndARefusalIsQuarantined(){
  ready("ohn_event");UUID e=enqueue("a",1,null);peer.redirect=true;x.send(worker);assertEquals("quarantined",state(e));
  assertEquals(1,count("SELECT count(*) FROM "+T+"exchange_exceptions WHERE failure_code='http_307'"));
 }
 @Test void twoWorkersSendEachMessageOnce()throws Exception{
  ready("ohn_event");for(int i=0;i<12;i++)enqueue("r"+i,1,null);
  try(var pool=Executors.newFixedThreadPool(4)){var l=new ArrayList<Future<Integer>>();for(int i=0;i<4;i++)l.add(pool.submit(()->x.send(worker)));for(var f:l)f.get();}
  x.send(worker);assertEquals(12,peer.stored.size());assertEquals(12,count("SELECT count(*) FROM "+T+"outbox_messages WHERE state='received'"));
  assertEquals(12,peer.bodies.stream().filter(s->!s.equals("{}")).count());
 }
 @Test void unknownCodesAreQuarantinedAndNeverGuessed(){
  ready("ohn_event");
  var m=b(g.createMapping(maker,k(),new MappingRequest(DIAG,"organism","medicuria-lis","urn:ohn:organism",LocalDate.now(ZoneOffset.UTC),"APP-SYN-2",List.of(new Line("SYN-A","TARGET-1")),"Synthetic map")));
  assertEquals("ambiguous_code",code(()->g.createMapping(maker,k(),new MappingRequest(DIAG,"organism","medicuria-lis","urn:ohn:organism",LocalDate.now(ZoneOffset.UTC),"APP-SYN-2",List.of(new Line("A","B"),new Line("A","C")),"Synthetic map"))));
  assertEquals("fixture_required",code(()->g.decideMapping(checker,k(),id(m),yes(m))));
  var bad=b(g.testMapping(maker,k(),id(m),new Fixture(v(m),List.of(new Line("SYN-A","WRONG")),List.of("NOPE"))));assertEquals("FAILED",bad.get("fixtureStatus"));
  var ok=b(g.testMapping(maker,k(),id(m),new Fixture(v(bad),List.of(new Line("SYN-A","TARGET-1")),List.of("NOPE"))));g.decideMapping(checker,k(),id(ok),yes(ok));
  UUID e=enqueue("a",1,null);x.send(worker);assertEquals("quarantined",state(e));assertEquals(1,count("SELECT count(*) FROM "+T+"exchange_exceptions WHERE failure_code='unknown_code'"));
  UUID f=k();var p=payload(DIAG);p.put("organism","SYN-A");var base=event(f,"b",1,null);
  x.submit(maker,k(),new Event(f,DIAG,"1.0.0",base.sourceSystem(),base.sourceRecordRef(),"result","b",1,null,"upsert",clock.now,clock.now,k(),null,true,null,null,null,p));x.send(worker);
  assertTrue(peer.stored.get(f.toString()).contains("\"organism\":\"TARGET-1\""));
 }

 // ---- report routes
 Event report(UUID route,int epoch,String period){var p=payload(REPORT);p.put("org_unit","UNIT-1");p.put("period",period);return new Event(k(),REPORT,"1.0.0","medicuria-report","REP-1","report","rep-"+UUID.randomUUID(),1,null,"upsert",clock.now,clock.now,k(),null,true,null,route,epoch,p);}
 Map<String,Object> route(String publisher,UUID replaces){return b(g.proposeRoute(maker,k(),new RouteRequest(REPORT,"MOH","UNIT-1",LocalDate.of(2026,1,1),LocalDate.of(2027,1,1),publisher,replaces,"APP-SYN-3","Synthetic route")));}
 @Test void oneRouteForOnePeriodAndAFencedEpochCannotReport(){
  connect("ohn_event",REPORT);policy(REPORT,"STATUTORY");on(REPORT);
  var r=route("OHN_PROXY",null);assertEquals("second_person_required",code(()->g.decideRoute(maker,k(),id(r),yes(r))));
  assertEquals("authority_epoch_conflict",code(()->x.submit(maker,k(),report(id(r),1,"2026-01-01/2026-02-01"))));
  g.decideRoute(checker,k(),id(r),yes(r));
  var clash=route("EXISTING_HMIS",null);assertEquals("route_overlap",code(()->g.decideRoute(checker,k(),id(clash),yes(clash))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+T+"report_routes SET status='ACTIVE',approved_by=?,version=version+1 WHERE id=?",k(),id(clash)));
  assertEquals("report_route_required",code(()->x.submit(maker,k(),report(id(r),1,"2027-01-01/2027-02-01"))));
  Event queued=report(id(r),1,"2026-01-01/2026-02-01");x.submit(maker,k(),queued);
  var next=route("EXISTING_HMIS",id(r));assertEquals(3,((Number)next.get("epoch")).intValue());g.decideRoute(checker,k(),id(next),yes(next));
  assertEquals("FENCED",admin.queryForObject("SELECT status FROM "+T+"report_routes WHERE id=?",String.class,id(r)));
  x.send(worker);assertEquals("quarantined",state(queued.eventId()));assertTrue(peer.stored.isEmpty(),"the old epoch never leaves");
  assertEquals("route_not_ohn",code(()->x.submit(maker,k(),report(id(next),3,"2026-01-01/2026-02-01"))));
 }

 // ---- inbox
 Map<String,Object> feedback(UUID event,String aggregate,int version,String change)throws Exception{
  Map<String,Object> e=new TreeMap<>(),p=payload(TASK);
  e.put("schema_version","1.0.0");e.put("event_id",event.toString());e.put("event_type",TASK);e.put("source_system",OHN+"/ohn-56");e.put("source_record_ref","T1");e.put("aggregate_type","task");e.put("aggregate_ref",aggregate);e.put("aggregate_version",version);
  e.put("operation","upsert");e.put("tenant_ref",org.toString());e.put("jurisdiction_ref",juris.toString());e.put("facility_ref","foreign".equals(change)?k().toString():ohnFacility.toString());e.put("authority_epoch",1);e.put("purpose","SURVEILLANCE");
  e.put("legal_basis_ref","LAW-SYN-1");e.put("policy_version","1");e.put("observed_at",clock.now.toString());e.put("recorded_at",clock.now.toString());e.put("correlation_id",event.toString());e.put("payload_digest",Domain.sha256(Domain.canonical(p)));e.put("payload",p);
  Signature s=Signature.getInstance("Ed25519");s.initSign(peerKeys.getPrivate());s.update(Domain.canonical(e).getBytes(java.nio.charset.StandardCharsets.UTF_8));
  e.put("signature_ref","ohn;ed25519;"+Base64.getEncoder().encodeToString(s.sign()));
  if("tamper".equals(change))e.put("purpose","OTHER");
  return e;
 }
 Map<String,Object> delivery(Map<String,Object> e){return peer.spec?Map.of("message_id",k().toString(),"envelope",e):Map.of("delivery_id",k().toString(),"event",Map.of("payload",e));}
 @SuppressWarnings("unchecked") List<Map<String,Object>> inbox(String st){return (List<Map<String,Object>>)x.inbox(maker,st,0,50).get("items");}
 @Test void feedbackIsVerifiedDeduplicatedAndRoutedToItsOwner()throws Exception{
  ready("ohn_event");UUID e=k();var first=feedback(e,"T1",1,"");
  peer.feedback=List.of(delivery(first));x.receive(worker);x.receive(worker);assertEquals(1,inbox(null).size());x.acknowledge(worker);assertEquals(1,peer.acks.size());
  var row=inbox("ROUTED").getFirst();assertEquals("SUR",row.get("ownerModule"));assertFalse(row.containsKey("payload"));
  var reader=new Actor(k(),cell,facility,Set.of(Perm.INBOX_READ,Perm.INBOX_BILLING));assertFalse(x.feedback(reader,id(row)).containsKey("payload"));assertTrue(x.feedback(maker,id(row)).containsKey("payload"));
  var now=x.feedback(maker,id(row));
  assertEquals("permission_denied",code(()->x.decideFeedback(reader,k(),id(row),new FeedbackDecision(v(now),"APPLIED","SUR-1","Not allowed here"))));
  assertEquals("invalid_field",code(()->x.decideFeedback(maker,k(),id(row),new FeedbackDecision(v(now),"APPLIED",null,"No owner record"))));
  assertEquals("APPLIED",b(x.decideFeedback(maker,k(),id(row),new FeedbackDecision(v(now),"APPLIED","SUR-TASK-1","Task opened"))).get("state"));
  peer.feedback=List.of(delivery(feedback(e,"T1",2,"")));x.receive(worker);assertEquals(1,count("SELECT count(*) FROM "+T+"exchange_exceptions WHERE failure_code='event_digest_conflict'"));assertEquals(1,inbox(null).size());
 }
 @Test void foreignTamperedStaleAndGappedFeedbackIsQuarantined()throws Exception{
  ready("ohn_event");
  peer.feedback=List.of(delivery(feedback(k(),"A",1,"foreign")),delivery(feedback(k(),"B",1,"tamper")),delivery(feedback(k(),"C",2,"")),delivery(Map.of("event_id","x")));x.receive(worker);x.acknowledge(worker);
  assertEquals(0,peer.acks.size());assertEquals(Set.of("foreign_scope","signature_not_verified","sequence_gap","invalid_envelope"),new HashSet<>(admin.queryForList("SELECT failure_code FROM "+T+"exchange_exceptions",String.class)));
  peer.feedback=List.of(delivery(feedback(k(),"C",1,"")));x.receive(worker);
  var ex=admin.queryForMap("SELECT id,version FROM "+T+"exchange_exceptions WHERE failure_code='sequence_gap'");UUID id=(UUID)ex.get("id");
  var p=b(x.resolve(maker,k(),id,new Resolution(1L,"PROPOSE","REDRIVE",null,"Version one arrived")));x.resolve(checker,k(),id,new Resolution(v(p),"APPROVE",null,null,"Checked by another"));
  assertEquals(2,inbox("ROUTED").size());
  peer.feedback=List.of(delivery(feedback(k(),"C",1,"")));x.receive(worker);assertEquals(1,count("SELECT count(*) FROM "+T+"inbox_messages WHERE failure_code='stale_version'"));
 }

 // ---- reconciliation
 RunRequest period(){return new RunRequest(DIAG,Instant.now().minusSeconds(3600),clock.now.minusSeconds(1));}
 @Test void ohn24ReconciliationProvesStorageAndRestoresALostEvent(){
  ready("ohn_event");UUID a=enqueue("a",1,null);enqueue("b",1,null);x.send(worker);later(5);
  var r=b(x.reconcile(maker,k(),period()));assertEquals("STORED_ONLY",r.get("status"));assertEquals(2,r.get("remoteCount"));assertEquals("received",state(a),"storage is not a business result");
  peer.stored.remove(a.toString());var lost=b(x.reconcile(maker,k(),period()));assertEquals("MISMATCH",lost.get("status"));assertEquals(2,peer.stored.size(),"the event is stored again");
  assertEquals(1,count("SELECT count(*) FROM "+T+"exchange_exceptions WHERE failure_code='reconciliation_receiver_had_lost_event'"));
  enqueue("c",1,null);later(5);assertEquals("MISMATCH",b(x.reconcile(maker,k(),period())).get("status"),"an undelivered message prevents the final state");
  peer.failWith=503;assertEquals("UNAVAILABLE",b(x.reconcile(maker,k(),period())).get("status"));
 }
 @Test void theSpecificationProfileReachesAppliedAndReconciled()throws Exception{
  peer.close();peer=new TestPeer(true);ready("health_exchange_v1");UUID a=enqueue("a",1,null);x.send(worker);assertEquals("received",state(a));
  x.pollReceipts(worker);assertEquals("applied",state(a));later(5);
  var r=b(x.reconcile(maker,k(),period()));assertEquals("RECONCILED",r.get("status"));assertEquals("reconciled",state(a));
  UUID c=enqueue("c",1,null);peer.specStatus="rejected";x.send(worker);x.pollReceipts(worker);assertEquals("rejected",state(c));
  peer.feedback=List.of(delivery(feedback(k(),"T1",1,"")));x.receive(worker);x.acknowledge(worker);assertEquals(0,peer.acks.size(),"the decision is acknowledged, not the delivery");
  var row=inbox("ROUTED").getFirst();x.decideFeedback(maker,k(),id(row),new FeedbackDecision(v(row),"REFUSED",null,"Not our unit"));x.acknowledge(worker);assertTrue(peer.acks.getFirst().contains("\"status\":\"rejected\""));
 }
 /** The OHN receiving side: private_key_jwt at the identity provider, exchange for a gateway token naming this facility, and feedback pages. */
 @Test void ohnPlatformTokensAndFeedbackPagesAreFollowed()throws Exception{
  peer.close();peer=new TestPeer(true);
  var ec=KeyPairGenerator.getInstance("EC");ec.initialize(new java.security.spec.ECGenParameterSpec("secp256r1"));var pair=ec.generateKeyPair();
  Files.writeString(secretsDir.resolve(facility+".ohn-assert"),Base64.getEncoder().encodeToString(pair.getPrivate().getEncoded()));
  peer.assertionKey=pair.getPublic();peer.organization=ohnFacility.toString();platform=true;
  ready("health_exchange_v1");UUID a=enqueue("a",1,null);x.send(worker);assertEquals("received",state(a));
  assertTrue(peer.jtis.size()>=1,"every token request carries a fresh assertion");
  peer.feedback=List.of(delivery(feedback(k(),"T1",1,"")));peer.secondPage=List.of(delivery(feedback(k(),"T2",1,"")));
  assertEquals(2,x.receive(worker));assertEquals(List.of("","cursor=page-2"),peer.cursors);
  // A gateway token for another facility is refused before anything is sent.
  peer.organization=k().toString();build("");UUID b=enqueue("b",1,null);x.send(worker);assertNotEquals("received",state(b));
  assertEquals("token_scope_mismatch",admin.queryForObject("SELECT last_code FROM "+T+"outbox_messages WHERE event_id=?",String.class,b));
 }
 @Test void automaticRunsCoverEachDatasetOnce(){
  ready("ohn_event");enqueue("a",1,null);x.send(worker);later(7200);x.autoReconcile(worker);x.autoReconcile(worker);
  assertEquals(List.of("STORED_ONLY"),admin.queryForList("SELECT status FROM "+T+"reconciliation_runs WHERE automatic",String.class));
 }

 // ---- identity links
 @Test void identityLinksNeedStrongAssuranceAndTwoPeople(){
  UUID patient=k();var weak=b(g.proposeLink(maker,k(),new LinkRequest(patient,"NID-SYN","EXT-0001","DEMOGRAPHIC_ONLY",null,List.of("EV-1"),"Looks alike")));
  assertEquals("assurance_too_weak",code(()->g.decideLink(checker,k(),id(weak),new LinkDecision(v(weak),"APPROVE","Approve weak"))));g.decideLink(checker,k(),id(weak),new LinkDecision(v(weak),"REJECT","Too weak"));
  var l=b(g.proposeLink(maker,k(),new LinkRequest(patient,"NID-SYN","EXT-0001","ISSUER_CONFIRMED","CAND-1",List.of("EV-1"),"Issuer confirmed")));
  assertEquals("second_person_required",code(()->g.decideLink(maker,k(),id(l),new LinkDecision(v(l),"APPROVE","Same person"))));
  var linked=b(g.decideLink(checker,k(),id(l),new LinkDecision(v(l),"APPROVE","Checked by another")));assertEquals("LINKED",linked.get("status"));
  assertThrows(DataAccessException.class,()->g.proposeLink(maker,k(),new LinkRequest(k(),"NID-SYN","EXT-0001","ISSUER_CONFIRMED",null,List.of("EV-2"),"Second patient")));
  var u=b(g.decideLink(checker,k(),id(l),new LinkDecision(v(linked),"PROPOSE_UNLINK","Wrong patient")));assertEquals("second_person_required",code(()->g.decideLink(checker,k(),id(l),new LinkDecision(v(u),"APPROVE","Same person"))));
  assertEquals("UNLINKED",b(g.decideLink(maker,k(),id(l),new LinkDecision(v(u),"APPROVE","Checked by another"))).get("status"));
  var reader=new Actor(k(),cell,facility,Set.of(Perm.IDENTITY_READ));assertFalse(String.valueOf(g.links(reader,null)).contains("EXT-0001"));
 }

 // ---- platform rules
 @Test void everyTableIsForcedAndAnotherFacilitySeesNothing(){
  assertEquals(0,count("SELECT count(*) FROM pg_class WHERE relnamespace='medicuria_programmes'::regnamespace AND relkind='r' AND NOT(relrowsecurity AND relforcerowsecurity)"));
  connect("ohn_event",DIAG);UUID e=enqueue("a",1,null);var other=new Actor(k(),cell,k(),Perm.ALL);
  assertEquals("NOT_CONFIGURED",g.connections(other).get("state"));assertEquals("not_found",code(()->x.message(other,e)));
  assertEquals(0L,runtime.queryForObject("SELECT count(*) FROM "+T+"outbox_messages",Long.class));assertThrows(DataAccessException.class,()->runtime.update("DELETE FROM "+T+"audit_events"));
  assertEquals(0,count("SELECT count(*) FROM medicuria_programmes_fence.m39_unfenced_tables()"));
 }
 @Test void commandsAreIdempotentAuditedAndNeedTheirOwnPermission(){
  UUID key=k();var q=request("SYNTHETIC","ohn_event",null,DIAG);var a=g.createConnection(maker,key,q);var c=g.createConnection(maker,key,q);assertEquals(id(b(a)),id(b(c)));assertEquals(1,count("SELECT count(*) FROM "+T+"connections"));
  assertEquals("idempotency_collision",code(()->g.createConnection(maker,key,request("SYNTHETIC","ohn_event",null,TASK))));
  assertEquals(1,count("SELECT count(*) FROM "+T+"audit_events WHERE aggregate_type='CONNECTION'"));assertEquals(1,count("SELECT count(*) FROM "+T+"outbox WHERE event_type='programmes.connection.drafted'"));
  var none=new Actor(k(),cell,facility,Set.of(Perm.OUTBOX_READ));
  for(Executable0 r:List.<Executable0>of(()->g.connections(none),()->g.createConnection(none,k(),q),()->g.policies(none),()->g.mappings(none),()->x.exceptions(none,null,0,25),()->x.inbox(none,null,0,25),()->x.runs(none,null),()->g.links(none,null),()->settings.view(none)))assertEquals("permission_denied",code(r));
 }
 @Test void settingsAreBoundedVersionedAndInForceAtOnce(){
  assertEquals("invalid_setting_value",code(()->settings.change(maker,k(),"max_attempts",new FacilitySettings.Change(0L,0L,"Too low"))));
  settings.change(maker,k(),"max_attempts",new FacilitySettings.Change(5L,0L,"Synthetic change"));assertEquals(5L,db.scoped(maker,()->FacilitySettings.current(db)).get("max_attempts"));
  assertEquals("stale_version",code(()->settings.change(maker,k(),"max_attempts",new FacilitySettings.Change(6L,0L,"Synthetic change"))));
  assertEquals("invalid_setting_value",code(()->{settings.change(maker,k(),"retry_base_seconds",new FacilitySettings.Change(3600L,0L,"Synthetic change"));settings.change(maker,k(),"retry_max_seconds",new FacilitySettings.Change(60L,0L,"Synthetic change"));}));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM "+T+"facility_setting_history"));
 }

 // ---- surveillance kernel (SUR-F-P02, P03, P04, P10)
 static final List<String> CLASSES=List.of("SYN-suspected","SYN-confirmed","SYN-discarded");
 Surveillance sur(){clock.now=Instant.parse("2026-06-15T10:00:00Z");return new Surveillance(db,x);}
 Map<String,Object> approvedCondition(Surveillance s,String code){
  var c=b(s.proposeCondition(maker,k(),new Surveillance.ConditionRequest(code,"Synthetic condition","Affection synthetique","DEF-SYN-1",CLASSES,24,List.of("MAL"),"APP-SYN-9","Synthetic definition")));
  assertEquals("second_person_required",code(()->s.decideCondition(maker,k(),id(c),new Surveillance.Decision(v(c),true,"Synthetic approval"))));
  return b(s.decideCondition(checker,k(),id(c),new Surveillance.Decision(v(c),true,"Synthetic approval")));
 }
 Map<String,Object> signal(Surveillance s,String source,UUID patient,String type,String rule){
  return b(s.raiseSignal(maker,k(),new Surveillance.SignalRequest(source,1,"SYN-COND",rule,patient,null,clock.now.minusSeconds(60),type,List.of("EV-"+source),true)));
 }
 UUID accepted(Surveillance s,String source,UUID patient){
  var g1=signal(s,source,patient,"MANUAL",null);
  var r=b(s.reviewSignal(maker,k(),id(g1),new Surveillance.Review(v(g1),"ACCEPT","Synthetic review")));
  return UUID.fromString(String.valueOf(r.get("caseId")));
 }
 @Test void signalsNeedAnApprovedConditionAndRuleAndNeverDuplicateACase(){
  var s=sur();UUID patient=k();
  assertEquals("condition_not_approved",code(()->signal(s,"S0",patient,"MANUAL",null)));
  approvedCondition(s,"SYN-COND");
  assertEquals("rule_not_approved",code(()->signal(s,"S1",patient,"LAB",null)));
  var first=signal(s,"S2",patient,"LAB","RULE-SYN-1");assertEquals(id(first),id(signal(s,"S2",patient,"LAB","RULE-SYN-1")),"a repeated feed adds nothing");
  assertEquals("invalid_field",code(()->s.reviewSignal(maker,k(),id(first),new Surveillance.Review(v(first),"DISMISS",""))));
  var dismissed=b(s.reviewSignal(maker,k(),id(first),new Surveillance.Review(v(first),"DISMISS","Synthetic other cause")));
  assertEquals("DISMISSED",dismissed.get("status"));
  UUID c1=accepted(s,"S3",patient),c2=accepted(s,"S4",patient);
  assertEquals(c1,c2,"one open episode per patient and condition");
  assertEquals(1,count("SELECT count(*) FROM "+T+"sur_cases"));
  assertEquals("under_review",s.caseDetail(maker,c1).get("state"));
  assertEquals("permission_denied",code(()->s.raiseSignal(new Actor(k(),cell,facility,Set.of(Perm.SURVEILLANCE_READ)),k(),
   new Surveillance.SignalRequest("S5",1,"SYN-COND",null,patient,null,clock.now,"MANUAL",List.of("E"),true))));
 }
 @Test void notificationLeavesThroughTheOutboxAndCorrectionsSupersedeIt(){
  var s=sur();approvedCondition(s,"SYN-COND");UUID c=accepted(s,"N1",k());
  var k0=s.caseDetail(maker,c);
  assertEquals("classification_required",code(()->s.notifyCase(maker,k(),c,new Surveillance.Notify(v(k0),"AREA-1",null,"Synthetic notification"))));
  assertEquals("unknown_code",code(()->s.reviseCase(maker,k(),c,new Surveillance.CaseRevision(v(k0),"CLASSIFY","SYN-other",null,null,null,null,"Synthetic classification"))));
  var k1=b(s.reviseCase(maker,k(),c,new Surveillance.CaseRevision(v(k0),"CLASSIFY","SYN-confirmed",null,null,null,null,"Synthetic classification")));
  assertEquals("confirmed",k1.get("state"));
  var sent=b(s.notifyCase(maker,k(),c,new Surveillance.Notify(v(k1),"AREA-1","PHONE-SYN-1","Synthetic notification")));
  UUID first=UUID.fromString((String)sent.get("eventId"));
  assertEquals("committed_local",state(first));
  assertEquals(Surveillance.CASE_DATASET,admin.queryForObject("SELECT dataset FROM "+T+"outbox_messages WHERE event_id=?",String.class,first));
  var k2=s.caseDetail(maker,c);
  assertEquals("already_notified",code(()->s.notifyCase(maker,k(),c,new Surveillance.Notify(v(k2),"AREA-1",null,"Synthetic notification"))));
  s.reviseCase(maker,k(),c,new Surveillance.CaseRevision(v(k2),"CORRECT",null,LocalDate.of(2026,6,10),null,null,null,"Synthetic onset correction"));
  assertEquals(2L,count("SELECT count(*) FROM "+T+"outbox_messages WHERE aggregate_ref=?",c.toString()));
  assertEquals("correct",admin.queryForObject("SELECT operation FROM "+T+"outbox_messages WHERE aggregate_ref=? AND aggregate_version=2",String.class,c.toString()));
  assertEquals(first,admin.queryForObject("SELECT supersedes_event_id FROM "+T+"outbox_messages WHERE aggregate_ref=? AND aggregate_version=2",UUID.class,c.toString()));
  var k3=s.caseDetail(maker,c);
  s.reviseCase(maker,k(),c,new Surveillance.CaseRevision(v(k3),"RETRACT",null,null,null,null,null,"Synthetic entered in error"));
  assertEquals("retract",admin.queryForObject("SELECT operation FROM "+T+"outbox_messages WHERE aggregate_ref=? AND aggregate_version=3",String.class,c.toString()));
  assertEquals("stale_version",code(()->s.reviseCase(maker,k(),c,new Surveillance.CaseRevision(v(k3),"REOPEN",null,null,null,null,null,"Synthetic reopen"))));
  assertTrue(count("SELECT count(*) FROM "+T+"sur_case_revisions WHERE case_id=?",c)>=6);
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+T+"sur_case_revisions SET reason='x' WHERE case_id=?",c));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM "+T+"sur_cases WHERE id=?",c));
 }
 @SuppressWarnings("unchecked")
 @Test void routineReportsCountCasesAttestZeroAndSupersedeLateRevisions(){
  connect("ohn_event",REPORT);policy(REPORT,"STATUTORY");on(REPORT);
  var r=route("OHN_PROXY",null);g.decideRoute(checker,k(),id(r),yes(r));
  var s=sur();approvedCondition(s,"SYN-COND");
  var roster=b(s.addRoster(maker,k(),new Surveillance.RosterRequest("WEEKLY-SYN","UNIT-1",LocalDate.of(2026,6,8),LocalDate.of(2026,6,15),Instant.parse("2026-06-16T12:00:00Z"),List.of("SYN-COND"),id(r),"Synthetic roster")));
  assertEquals("roster_exists",code(()->s.addRoster(maker,k(),new Surveillance.RosterRequest("WEEKLY-SYN","UNIT-1",LocalDate.of(2026,6,8),LocalDate.of(2026,6,15),Instant.parse("2026-06-16T12:00:00Z"),List.of("SYN-COND"),null,"Synthetic roster"))));
  assertEquals("zero_attestation_required",code(()->s.draftReport(maker,k(),new Surveillance.DraftRequest(id(roster),null,"Synthetic draft"))));
  var zero=b(s.draftReport(maker,k(),new Surveillance.DraftRequest(id(roster),true,"Synthetic zero report")));
  assertEquals("COMPLETE",zero.get("completeness"));assertEquals(0,((Number)zero.get("total")).intValue());
  assertEquals("second_person_required",code(()->s.decideReport(maker,k(),id(zero),new Surveillance.ReportDecision(v(zero),true,"APP-SYN-R1","Synthetic submit"))));
  var submitted=b(s.decideReport(checker,k(),id(zero),new Surveillance.ReportDecision(v(zero),true,"APP-SYN-R1","Synthetic submit")));
  assertEquals("SUBMITTED",submitted.get("status"));UUID e1=UUID.fromString(String.valueOf(submitted.get("eventId")));
  assertEquals(REPORT,admin.queryForObject("SELECT dataset FROM "+T+"outbox_messages WHERE event_id=?",String.class,e1));
  // A late case: an open signal makes the period incomplete, so zero is refused until it is reviewed.
  clock.now=Instant.parse("2026-06-12T10:00:00Z");
  var open=signal(s,"L1",k(),"MANUAL",null);
  assertEquals("zero_not_allowed",code(()->s.draftReport(maker,k(),new Surveillance.DraftRequest(id(roster),true,"Synthetic zero report"))));
  var cs=b(s.reviewSignal(maker,k(),id(open),new Surveillance.Review(v(open),"ACCEPT","Synthetic review")));UUID c=UUID.fromString(String.valueOf(cs.get("caseId")));
  var kk=s.caseDetail(maker,c);s.reviseCase(maker,k(),c,new Surveillance.CaseRevision(v(kk),"CLASSIFY","SYN-confirmed",null,null,null,null,"Synthetic classification"));
  var listed=(List<Map<String,Object>>)s.reports(maker,"MAL").get("items");assertEquals(0,((List<?>)s.reports(maker,"TB").get("items")).size(),"a programme sees only its own reports");assertEquals(Boolean.TRUE,listed.getFirst().get("stale"),"the submitted zero no longer matches the cases");
  var late=b(s.draftReport(maker,k(),new Surveillance.DraftRequest(id(roster),null,"Synthetic late revision")));
  assertEquals("COMPLETE",late.get("completeness"));assertEquals(1,((Number)late.get("total")).intValue());
  assertEquals(1,((Number)((Map<String,Object>)((Map<String,Object>)late.get("cells")).get("SYN-COND")).get("SYN-confirmed")).intValue());
  var second=b(s.decideReport(checker,k(),id(late),new Surveillance.ReportDecision(v(late),true,"APP-SYN-R2","Synthetic resubmit")));
  assertEquals("SUPERSEDED",admin.queryForObject("SELECT status FROM "+T+"sur_report_revisions WHERE id=?",String.class,id(zero)));
  UUID e2=UUID.fromString(String.valueOf(second.get("eventId")));
  assertEquals(e1,admin.queryForObject("SELECT supersedes_event_id FROM "+T+"outbox_messages WHERE event_id=?",UUID.class,e2));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+T+"sur_report_revisions SET total=5 WHERE id=?",id(late)));
 }

 // ---- OHN Health ID (OHN-02 issues, OHN-03 matches; Medicuria links and never invents)
 @Test void ohnHealthIdsAreFoundLinkedByTwoPeopleAndRequestedNeverInvented(){
  var h=new HealthIds(db,ohn,g);UUID patient=k(),other=k();String hid="HID-"+k();
  assertEquals("health_id_off",code(()->h.lookup(maker,new HealthIds.Lookup(hid))),"off by default");
  assertEquals("health_id_off",code(()->h.request(maker,k(),new HealthIds.IssueRequest(other,k(),k(),"fr","Synthetic request"))));
  settings.change(maker,k(),"health_id_link",new FacilitySettings.Change(1L,0L,"Synthetic switch on"));
  assertEquals("not_configured",code(()->h.lookup(maker,new HealthIds.Lookup(hid))));
  assertEquals("invalid_field",code(()->h.lookup(maker,new HealthIds.Lookup("12345"))));
  connect("ohn_event",DIAG);
  assertEquals("health_id_not_found",code(()->h.link(maker,k(),new HealthIds.LinkRequest(patient,hid,null,"Synthetic link"))));
  peer.healthIds.put(hid,k().toString());
  var link=b(h.link(maker,k(),new HealthIds.LinkRequest(patient,hid,null,"Synthetic link")));
  assertEquals("PROPOSED",link.get("status"));assertEquals("OHN",link.get("issuer"));assertEquals("ISSUER_CONFIRMED",link.get("assurance"));
  assertEquals("second_person_required",code(()->g.decideLink(maker,k(),id(link),new LinkDecision(v(link),"APPROVE","Same person"))));
  g.decideLink(checker,k(),id(link),new LinkDecision(v(link),"APPROVE","Synthetic check"));
  var match=h.match(maker,new HealthIds.Demographics("Ada","Synthetic",LocalDate.of(1990,1,1),"female",null));
  assertEquals(false,match.get("certain"));assertEquals(1,((List<?>)match.get("candidates")).size());
  assertEquals("health_id_already_linked",code(()->h.request(maker,k(),new HealthIds.IssueRequest(patient,k(),k(),"fr","Synthetic request"))));
  peer.failWith=503;
  var rq=b(h.request(maker,k(),new HealthIds.IssueRequest(other,k(),k(),"fr","Synthetic request")));
  assertEquals("request_pending",code(()->h.request(maker,k(),new HealthIds.IssueRequest(other,k(),k(),"fr","Synthetic request"))));
  assertEquals(0,h.sendRequests(worker));assertEquals("PENDING",admin.queryForObject("SELECT status FROM "+T+"health_id_requests WHERE id=?",String.class,id(rq)),"offline the request waits");
  peer.failWith=0;assertEquals(1,h.sendRequests(worker));assertEquals(0,h.sendRequests(worker));
  String issued=admin.queryForObject("SELECT health_id FROM "+T+"health_id_requests WHERE id=?",String.class,id(rq));
  assertTrue(issued.startsWith("HID-"));assertEquals(1,peer.issued.size(),"one issuance per request");
  assertEquals(1L,count("SELECT count(*) FROM "+T+"identity_links WHERE patient_ref=? AND issuer='OHN' AND external_identifier=? AND status='PROPOSED' AND proposed_by=?",other,issued,maker.id()));
  assertEquals(0L,count("SELECT count(*) FROM "+T+"identity_links WHERE patient_ref=? AND status='LINKED'",other),"a second person still approves");
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM "+T+"health_id_requests"));
 }
}
