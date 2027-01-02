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
 boolean platform;String cert;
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
   null,null,null,"ohn-assert","ohn-sign","ohn-peer",cert,"AGREEMENT-SYN-1",1,gate,List.of(scope),"Synthetic connection");
  return new ConnectionRequest(mode,profile,OHN,peer.base(),peer.base()+"/token",null,null,false,"medicuria-test",juris,org,ohnFacility,system,"event_publisher","event_publication",
   "event_subscriber","event_consumption",subscription,"ohn-client","ohn-sign","ohn-peer",cert,"AGREEMENT-SYN-1",1,gate,List.of(scope),"Synthetic connection");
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
 /** 23:30 UTC on the 14th is 00:30 on the 15th in Douala. */
 @Test void daysAreTheHospitalsAfterMidnight(){
  clock.now=Instant.parse("2026-12-14T23:30:00Z");
  assertEquals(LocalDate.parse("2026-12-14"),db.today(maker),"without a zone, UTC");
  db.zones(FacilityZones.fixed("Africa/Douala"));
  assertEquals(LocalDate.parse("2026-12-15"),db.today(maker));
  assertEquals(LocalDate.parse("2026-12-15"),db.scoped(maker,()->db.today(maker)));
 }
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
 /** Writes the PKCS#12 client certificate of the facility with keytool: valid from {@code startDays} from now, for {@code days} days. */
 void keystore(int startDays,int days)throws Exception{
  Path f=secretsDir.resolve(facility+".ohn-cert");Files.deleteIfExists(f);Files.writeString(secretsDir.resolve(facility+".ohn-cert-pass"),"synthetic-pass");
  Process p=new ProcessBuilder(Path.of(System.getProperty("java.home"),"bin","keytool").toString(),"-genkeypair","-alias","client","-keyalg","EC","-dname","CN=synthetic-client","-storetype","PKCS12",
   "-keystore",f.toString(),"-storepass","synthetic-pass","-startdate",(startDays<0?"":"+")+startDays+"d","-validity",String.valueOf(days)).redirectErrorStream(true).start();
  String out=new String(p.getInputStream().readAllBytes());
  assertEquals(0,p.waitFor(),out);
 }
 @SuppressWarnings("unchecked") String certState(){return String.valueOf(((Map<String,Object>)((List<Map<String,Object>>)g.connections(maker).get("revisions")).getFirst().get("certificate")).get("state"));}
 @Test void aRealConnectionNeedsAClientCertificateThatIsStillValid()throws Exception{
  build("AUTH-SYN");
  var c=b(g.createConnection(maker,k(),request("REAL","ohn_event","G1-SYN",DIAG)));var h=b(g.handshake(maker,k(),id(c),new Step(v(c))));
  assertEquals("NONE",certState());
  assertEquals("client_certificate_required",code(()->g.decideConnection(checker,k(),id(h),yes(h))));
  cert="ohn-cert";keystore(-10,5);
  var c2=b(g.createConnection(maker,k(),request("REAL","ohn_event","G1-SYN",DIAG)));var h2=b(g.handshake(maker,k(),id(c2),new Step(v(c2))));
  assertEquals("EXPIRED",certState());
  assertEquals("certificate_expired",code(()->g.decideConnection(checker,k(),id(h2),yes(h2))));
  Files.writeString(secretsDir.resolve(facility+".ohn-cert"),"not a keystore");
  assertEquals("UNREADABLE",certState());
  assertEquals("certificate_invalid",code(()->g.decideConnection(checker,k(),id(h2),yes(h2))));
  keystore(0,20);assertEquals("EXPIRING",certState());
  settings.change(maker,k(),"certificate_warning_days",new FacilitySettings.Change(7L,0L,"Synthetic: warn one week ahead"));
  assertEquals("VALID",certState());
  assertEquals("ACTIVE",b(g.decideConnection(checker,k(),id(h2),yes(h2))).get("status"));
  cert=null;
  var c3=b(g.createConnection(maker,k(),request("REAL","ohn_event","G1-SYN",DIAG)));var h3=b(g.handshake(maker,k(),id(c3),new Step(v(c3))));
  settings.change(maker,k(),"require_client_certificate",new FacilitySettings.Change(0L,0L,"Synthetic: certificate not issued yet"));
  assertEquals("ACTIVE",b(g.decideConnection(checker,k(),id(h3),yes(h3))).get("status"));
 }
 @Test void thePeopleWhoSetUpTheConnectionAreToldBeforeItsCertificateExpires()throws Exception{
  build("AUTH-SYN");cert="ohn-cert";keystore(0,40);
  var c=b(g.createConnection(maker,k(),request("REAL","ohn_event","G1-SYN",DIAG)));var h=b(g.handshake(maker,k(),id(c),new Step(v(c))));
  assertEquals("ACTIVE",b(g.decideConnection(checker,k(),id(h),yes(h))).get("status"));
  var sent=new ArrayList<String>();boolean[] up={true};
  var alerts=new CertificateAlerts(db,g,(a,command,recipient,title,severity,reference)->{if(up[0])sent.add(recipient+"|"+severity+"|"+title+"|"+command);return up[0];});
  assertEquals(0,alerts.check(worker),"a certificate with more than the warning days left is not announced");
  later(15*86400);assertEquals(3,alerts.check(worker),"the proposer, the approver and the administrator role are told once");
  assertTrue(sent.stream().anyMatch(m->m.startsWith(CertificateAlerts.ROLE+"|NORMAL|")));
  assertTrue(sent.stream().anyMatch(m->m.startsWith(maker.id()+"|NORMAL|OHN connection certificate is about to expire")));
  assertTrue(sent.stream().anyMatch(m->m.startsWith(checker.id()+"|NORMAL|")));
  later(86400);assertEquals(0,alerts.check(worker),"the same stage is not repeated");
  up[0]=false;later(20*86400);assertEquals(0,alerts.check(worker),"M37 is down: nothing is taken");
  up[0]=true;assertEquals(3,alerts.check(worker),"and the message is offered again when M37 is back");
  assertTrue(sent.stream().anyMatch(m->m.contains("|HIGH|OHN connection certificate expires within seven days")));
  settings.change(maker,k(),"certificate_notify",new FacilitySettings.Change(0L,0L,"Synthetic: messages switched off"));
  later(10*86400);assertEquals(0,alerts.check(worker),"the hospital switched the messages off");
  settings.change(maker,k(),"certificate_notify",new FacilitySettings.Change(1L,1L,"Synthetic: messages switched on"));
  assertEquals(3,alerts.check(worker));assertTrue(sent.stream().anyMatch(m->m.contains("|HIGH|OHN connection certificate has expired")));
  assertEquals(9,new HashSet<>(sent.stream().map(m->m.substring(m.lastIndexOf('|'))).toList()).size(),"each person and stage has its own command");
  // After a restart the same command ids are offered again, so M37 recognises them.
  var restarted=new ArrayList<String>();new CertificateAlerts(db,g,(a,command,recipient,title,severity,reference)->restarted.add(command.toString())).check(worker);
  assertTrue(sent.stream().filter(m->m.contains("has expired")).allMatch(m->restarted.contains(m.substring(m.lastIndexOf('|')+1))));
  keystore(0,400);later(-46*86400);assertEquals(0,alerts.check(worker),"a renewed certificate is quiet again");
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
 /** V106: the shipped list arrives as drafts, once, and one approval puts a condition in force with its ICD-10 codes. */
 @Test void theShippedNotifiableDiseasesArriveAsDraftsOnceAndAPersonApprovesThem(){
  var s=sur();
  int added=((Number)b(s.loadCatalogue(checker,k())).get("added")).intValue();
  assertTrue(added>10);assertEquals(0,((Number)b(s.loadCatalogue(maker,k())).get("added")).intValue());
  assertEquals("permission_denied",code(()->s.loadCatalogue(new Actor(k(),cell,facility,Set.of(Perm.SURVEILLANCE_READ)),k())));
  assertEquals(added,count("SELECT count(*) FROM "+T+"sur_conditions WHERE status='DRAFT'"));
  UUID cholera=admin.queryForObject("SELECT id FROM "+T+"sur_conditions WHERE code='IDSR-CHOLERA' AND cell_id=?",UUID.class,cell);
  var on=b(s.decideCondition(checker,k(),cholera,new Surveillance.Decision(1L,true,"Synthetic approval")));
  assertEquals("ACTIVE",on.get("status"));assertEquals(List.of("A00"),on.get("icdPrefixes"));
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
 // ---- malaria care pages (MAL-F-P01..P04, P07..P10, P12): references, approved code lists and two-person outcomes
 volatile OwnerRecords.Answer owner=OwnerRecords.Answer.FOUND;
 OwnerRecords owners(){return (a,kind,ref,patient)->ref!=null&&ref.startsWith("MISSING")?OwnerRecords.Answer.ABSENT:owner;}
 Care care(Surveillance s){return new Care(db,x,s,owners());}
 Map<String,Object> activeList(Care c,String programme,String purpose,String... codes){
  var l=b(c.proposeCodeList(maker,k(),new Care.CodeListRequest(programme,purpose,List.of(codes),"APP-SYN-LIST","Synthetic list")));
  assertEquals("second_person_required",code(()->c.decideCodeList(maker,k(),id(l),new Care.CodeListDecision(v(l),true,"Synthetic approval"))));
  return b(c.decideCodeList(checker,k(),id(l),new Care.CodeListDecision(v(l),true,"Synthetic approval")));
 }
 @Test void oneDecidesAloneOnlyWhereTheHospitalAllowedItWhenTheRecordWasMade(){
  var c=care(sur());var settings=new FacilitySettings(db);
  var before=b(c.proposeCodeList(maker,k(),new Care.CodeListRequest("MAL","TEST",List.of("SYN-A"),"APP-SYN-LIST","Synthetic list")));
  settings.change(maker,k(),"decision_second_person_required",new FacilitySettings.Change(0L,0L,"One surveillance officer on site"));
  // It is only asked for until another person agrees; the database refuses the value without that.
  assertThrows(DataAccessException.class,()->admin.update("INSERT INTO "+T+"facility_settings(cell_id,facility_id,setting_key,value,updated_by) VALUES(?,?,'decision_second_person_required','0'::jsonb,?)",cell,facility,maker.id()));
  @SuppressWarnings("unchecked") var wish=((List<Map<String,Object>>)settings.proposals(checker).get("items")).getFirst();
  settings.decide(checker,k(),UUID.fromString(String.valueOf(wish.get("proposalId"))),new FacilitySettings.ProposalDecision(true,null,null));
  assertEquals("second_person_required",code(()->c.decideCodeList(maker,k(),id(before),new Care.CodeListDecision(v(before),true,"Synthetic approval"))),"an older record keeps its rule");
  c.decideCodeList(checker,k(),id(before),new Care.CodeListDecision(v(before),false,"Synthetic refusal"));
  var alone=b(c.proposeCodeList(maker,k(),new Care.CodeListRequest("MAL","TEST",List.of("SYN-A"),"APP-SYN-LIST","Synthetic list")));
  settings.change(maker,k(),"decision_second_person_required",new FacilitySettings.Change(1L,1L,"Second officer hired"));
  assertEquals("ACTIVE",b(c.decideCodeList(maker,k(),id(alone),new Care.CodeListDecision(v(alone),true,"Synthetic approval"))).get("status"));
  assertEquals(1L,count("SELECT count(*) FROM "+T+"audit_events WHERE action='ACTIVATED' AND details->>'singlePerson'='true' AND aggregate_id='"+id(alone)+"'"),"the audit record says that one person did both steps");
  // The database writes the choice itself: a caller cannot claim it.
  var after=b(c.proposeCodeList(maker,k(),new Care.CodeListRequest("MAL","TEST",List.of("SYN-B"),"APP-SYN-LIST","Synthetic list")));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+T+"code_lists SET status='ACTIVE',approved_by=created_by,version=version+1 WHERE id=?",id(after)));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+T+"code_lists SET single_person_allowed=true WHERE id=?",id(after)));
 }
 /** The money check goes off only when another person agrees; the service and the database both keep that. */
 @Test void theMoneyCheckIsSwitchedOffByTwoPeopleAndThenOnePersonMayDecide(){
  var cov=new Coverage(db,owners());var settings=new FacilitySettings(db);String key="money_second_person_required";
  var month=LocalDate.now(ZoneId.of("Africa/Douala")).withDayOfMonth(1).minusMonths(2);
  assertThrows(DataAccessException.class,()->admin.update("INSERT INTO "+T+"facility_settings(cell_id,facility_id,setting_key,value,updated_by) VALUES(?,?,?,'0'::jsonb,?)",cell,facility,key,maker.id()));
  settings.change(maker,k(),key,new FacilitySettings.Change(0L,0L,"One finance officer on site"));
  assertEquals("request_pending",code(()->settings.change(maker,k(),key,new FacilitySettings.Change(0L,0L,"One finance officer on site"))));
  @SuppressWarnings("unchecked") var wish=((List<Map<String,Object>>)settings.proposals(maker).get("items")).getFirst();
  assertEquals(1L,wish.get("value"));assertEquals(true,wish.get("mine"));UUID id=UUID.fromString(String.valueOf(wish.get("proposalId")));
  assertEquals("second_person_required",code(()->settings.decide(maker,k(),id,new FacilitySettings.ProposalDecision(true,null,null))));
  var before=b(cov.proposeClose(maker,k(),new Coverage.CloseRequest(month,List.of("DOCUMENT|M19-SYN-1"),"Synthetic close")));
  UUID cmd=k();var yes=new FacilitySettings.ProposalDecision(true,null,null);
  settings.decide(checker,cmd,id,yes);settings.decide(checker,cmd,id,yes); // a retry after a lost answer changes nothing more
  assertEquals(1L,count("SELECT count(*) FROM "+T+"facility_setting_history WHERE setting_key=?",key));
  assertEquals("second_person_required",code(()->cov.decideClose(maker,k(),id(before),new Coverage.CloseDecision(v(before),false,"Synthetic refusal"))),"an older record keeps its rule");
  cov.decideClose(checker,k(),id(before),new Coverage.CloseDecision(v(before),false,"Synthetic refusal"));
  var alone=b(cov.proposeClose(maker,k(),new Coverage.CloseRequest(month,List.of("DOCUMENT|M19-SYN-1"),"Synthetic close")));
  settings.change(maker,k(),key,new FacilitySettings.Change(1L,1L,"Second officer hired")); // back on: one person is enough
  assertEquals("CLOSED",b(cov.decideClose(maker,k(),id(alone),new Coverage.CloseDecision(v(alone),true,"Synthetic close"))).get("status"));
  assertEquals(1L,count("SELECT count(*) FROM "+T+"audit_events WHERE action='CLOSED' AND details->>'singlePerson'='true' AND aggregate_id=?",id(alone)));
 }
 @Test void malariaCareLinksKeepReferencesAndNeedApprovedCodes(){
  var s=sur();var c=care(s);UUID patient=k();
  assertEquals(false,c.overview(maker).get("configured"));
  approvedCondition(s,"SYN-COND");UUID kase=accepted(s,"C1",patient);
  var triage=b(c.link(maker,k(),new Care.CareLinkRequest("MAL-F-P02",kase,patient,"TRIAGE","TRIAGE-SYN-1",null,null,"Synthetic triage link")));
  assertEquals("M03",triage.get("targetModule"));
  assertEquals("owner_record_not_found",code(()->c.link(maker,k(),new Care.CareLinkRequest("MAL-F-P02",kase,patient,"DIAGNOSIS","MISSING-1",null,null,"Synthetic missing record"))));
  owner=OwnerRecords.Answer.UNAVAILABLE;
  assertEquals("owner_unavailable",code(()->c.link(maker,k(),new Care.CareLinkRequest("MAL-F-P02",kase,patient,"DIAGNOSIS","ENC-1",null,null,"Synthetic owner down"))));
  owner=OwnerRecords.Answer.FOUND;
  assertEquals(1L,count("SELECT count(*) FROM "+T+"care_links"),"a refused check writes nothing");
  assertEquals("already_linked",code(()->c.link(maker,k(),new Care.CareLinkRequest("MAL-F-P02",kase,patient,"TRIAGE","TRIAGE-SYN-1",null,null,"Synthetic triage link"))));
  assertEquals("invalid_field",code(()->c.link(maker,k(),new Care.CareLinkRequest("MAL-F-P02",kase,patient,"ADMISSION","ADM-1",null,null,"Synthetic wrong page"))));
  assertEquals("patient_mismatch",code(()->c.link(maker,k(),new Care.CareLinkRequest("MAL-F-P08",kase,k(),"ADMISSION","ADM-1",null,null,"Synthetic other patient"))));
  assertEquals("code_list_not_approved",code(()->c.link(maker,k(),new Care.CareLinkRequest("MAL-F-P03",kase,patient,"LAB_ORDER","ORD-1",null,"SYN-RDT","Synthetic order link"))));
  activeList(c,"MAL","TEST","SYN-RDT","SYN-SMEAR");
  assertEquals("code_not_approved",code(()->c.link(maker,k(),new Care.CareLinkRequest("MAL-F-P03",kase,patient,"LAB_ORDER","ORD-1",null,"SYN-OTHER","Synthetic order link"))));
  c.link(maker,k(),new Care.CareLinkRequest("MAL-F-P03",kase,patient,"LAB_ORDER","ORD-1",null,"SYN-RDT","Synthetic order link"));
  for(var kind:List.of("PRESCRIPTION","ADMINISTRATION","DISPENSE"))c.link(maker,k(),new Care.CareLinkRequest("MAL-F-P07",kase,patient,kind,"REF-"+kind,1,null,"Synthetic care link"));
  var referral=b(c.link(maker,k(),new Care.CareLinkRequest("MAL-F-P08",kase,patient,"REFERRAL","REF-SYN-1",null,null,"Synthetic referral link")));
  var gone=b(c.withdraw(maker,k(),id(referral),new Care.Withdraw(v(referral),"Synthetic linked in error")));
  assertEquals("WITHDRAWN",gone.get("status"));assertEquals("invalid_transition",code(()->c.withdraw(maker,k(),id(gone),new Care.Withdraw(v(gone),"Synthetic again"))));
  assertEquals(6,((List<?>)c.links(maker,kase,null,null).get("items")).size());
  // P04: the M11 relay sends verified evidence; test, method, specimen and organism travel together and a correction supersedes.
  var reader=new Actor(k(),cell,facility,Set.of(Perm.SURVEILLANCE_COMMAND));
  Care.LabEvidence local=new Care.LabEvidence("RES-SYN-1",1,"ORD-1",patient,kase,"SYN-RDT","LOCAL","1","RDT","BLOOD","PF","POSITIVE","final",clock.now.minusSeconds(60),true);
  assertEquals("permission_denied",code(()->c.labEvidence(reader,k(),local)));
  assertEquals("invalid_field",code(()->c.labEvidence(maker,k(),new Care.LabEvidence("RES-SYN-1",1,"ORD-1",patient,kase,"SYN-RDT","LOCAL","1","RDT","BLOOD",null,"POSITIVE","final",clock.now,true))));
  assertEquals("code_list_not_approved",code(()->c.labEvidence(maker,k(),local)),"no approved code system list, nothing is accepted");
  activeList(c,"MAL","TEST_SYSTEM","SYN-RDT|SYN-SYSTEM|1");
  assertEquals("code_not_approved",code(()->c.labEvidence(maker,k(),local)),"the test system must be the approved one");
  Care.LabEvidence ev=new Care.LabEvidence("RES-SYN-1",1,"ORD-1",patient,kase,"SYN-RDT","SYN-SYSTEM","1","RDT","BLOOD","PF","POSITIVE","final",clock.now.minusSeconds(60),true);
  assertEquals("code_list_not_approved",code(()->c.labEvidence(maker,k(),ev)),"no approved organism map, nothing is accepted");
  activeList(c,"MAL","ORGANISM_MAP","SYN-A-PF|PF","SYN-A-PV|PV");
  assertEquals("invalid_field",code(()->c.proposeCodeList(maker,k(),new Care.CodeListRequest("MAL","TEST_SYSTEM",List.of("SYN-RDT|SYN-SYSTEM"),"APP-SYN","Synthetic short tuple"))));
  var e1=b(c.labEvidence(maker,k(),ev));UUID first=(UUID)e1.get("eventId");
  assertEquals("committed_local",state(first));assertEquals(id(e1),id(b(c.labEvidence(maker,k(),ev))),"the relay repeating itself adds nothing");
  var e2=b(c.labEvidence(maker,k(),new Care.LabEvidence("RES-SYN-1",2,"ORD-1",patient,kase,"SYN-RDT","SYN-SYSTEM","1","RDT","BLOOD","PV","POSITIVE","corrected",clock.now.minusSeconds(30),true)));
  assertEquals(first,admin.queryForObject("SELECT supersedes_event_id FROM "+T+"outbox_messages WHERE event_id=?",UUID.class,e2.get("eventId")));
  assertEquals("clinical.diagnostic.corrected.v1",admin.queryForObject("SELECT dataset FROM "+T+"outbox_messages WHERE event_id=?",String.class,e2.get("eventId")));
  assertEquals("newer_version_exists",code(()->c.labEvidence(maker,k(),new Care.LabEvidence("RES-SYN-1",1,"ORD-2",patient,kase,"SYN-RDT","SYN-SYSTEM","1","RDT","BLOOD","PF","POSITIVE","final",clock.now,true))));
  var o=c.overview(maker);assertEquals(true,o.get("configured"));assertNull(o.get("indicators"));assertEquals("G2",o.get("indicatorsBlockedBy"));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM "+T+"care_links"));
 }
 @Test void outcomesStayUnknownUntilReviewedAndNotifiedAttributionIsCorrected(){
  var s=sur();var c=care(s);UUID patient=k();approvedCondition(s,"SYN-COND");UUID kase=accepted(s,"O1",patient);
  assertEquals("UNKNOWN",((Map<?,?>)c.outcomes(maker,kase).get("current")).get("outcome"));
  assertEquals("invalid_field",code(()->c.proposeOutcome(maker,k(),kase,new Care.OutcomeRequest("RECOVERED","UNKNOWN",null,null,"Synthetic outcome"))));
  var k0=s.caseDetail(maker,kase);var k1=b(s.reviseCase(maker,k(),kase,new Surveillance.CaseRevision(v(k0),"CLASSIFY","SYN-confirmed",null,null,null,null,"Synthetic classification")));
  s.notifyCase(maker,k(),kase,new Surveillance.Notify(v(k1),"AREA-1",null,"Synthetic notification"));
  var p=b(c.proposeOutcome(maker,k(),kase,new Care.OutcomeRequest("DIED","ATTRIBUTED",LocalDate.of(2026,6,15),"DISCH-SYN-1","Synthetic outcome")));
  assertEquals("draft_exists",code(()->c.proposeOutcome(maker,k(),kase,new Care.OutcomeRequest("UNKNOWN","UNKNOWN",null,null,"Synthetic second"))));
  assertEquals("second_person_required",code(()->c.reviewOutcome(maker,k(),id(p),new Care.OutcomeReview(v(p),true,"Synthetic review"))));
  var r=b(c.reviewOutcome(checker,k(),id(p),new Care.OutcomeReview(v(p),true,"Synthetic review")));
  assertEquals("REVIEWED",r.get("status"));assertNotNull(r.get("eventId"));
  assertEquals("unknown>attributed",admin.queryForObject("SELECT (payload->>'previous_attribution')||'>'||(payload->>'new_attribution') FROM "+T+"outbox_messages WHERE event_id=?",String.class,r.get("eventId")));
  var p2=b(c.proposeOutcome(maker,k(),kase,new Care.OutcomeRequest("DIED","ATTRIBUTED",LocalDate.of(2026,6,15),"DISCH-SYN-1","Synthetic same attribution")));
  var r2=b(c.reviewOutcome(checker,k(),id(p2),new Care.OutcomeReview(v(p2),true,"Synthetic review")));
  assertNull(r2.get("eventId"),"an unchanged attribution sends nothing");
  assertEquals("SUPERSEDED",admin.queryForObject("SELECT status FROM "+T+"episode_outcomes WHERE id=?",String.class,id(r)));
 }
 @Test void preventionDeliveriesNeedAnApprovedProductAndTheObstetricEpisode(){
  var s=sur();var c=care(s);UUID patient=k();
  Care.InterventionRequest anc=new Care.InterventionRequest("ANTENATAL",patient,"M17-EP-SYN-1",null,"SYN-PROD","1","dose_unit","DELIVERED",null,clock.now.minusSeconds(60),"POL-SYN-1",true,"Synthetic delivery");
  assertEquals("code_list_not_approved",code(()->c.recordIntervention(maker,k(),anc)));
  activeList(c,"MAL","PRODUCT","SYN-PROD");
  owner=OwnerRecords.Answer.UNAVAILABLE;assertEquals("owner_unavailable",code(()->c.recordIntervention(maker,k(),anc)));owner=OwnerRecords.Answer.FOUND;
  assertEquals("invalid_field",code(()->c.recordIntervention(maker,k(),new Care.InterventionRequest("ANTENATAL",patient,null,null,"SYN-PROD","1","dose_unit","DELIVERED",null,clock.now,"POL-SYN-1",true,"Synthetic delivery"))));
  var d=b(c.recordIntervention(maker,k(),anc));
  assertEquals("programme.intervention.recorded.v1",admin.queryForObject("SELECT dataset FROM "+T+"outbox_messages WHERE event_id=?",String.class,d.get("eventId")));
  b(c.recordIntervention(maker,k(),new Care.InterventionRequest("CAMPAIGN",null,null,"ROUND-SYN-1","SYN-PROD","2","unit","NOT_DELIVERED","absent",clock.now,"POL-SYN-1",true,"Synthetic campaign")));
  assertEquals("second_person_required",code(()->c.voidIntervention(maker,k(),id(d),new Care.Withdraw(v(d),"Synthetic error"))));
  var vd=b(c.voidIntervention(checker,k(),id(d),new Care.Withdraw(v(d),"Synthetic error")));
  assertEquals("VOIDED",vd.get("status"));
  assertEquals("retract",admin.queryForObject("SELECT operation FROM "+T+"outbox_messages WHERE aggregate_ref=? AND aggregate_version=2",String.class,id(d).toString()));
  assertEquals(2,((List<?>)c.interventions(maker,null,null).get("items")).size());
 }

 // ---- coverage and finance (UHC-F-P01, P03, P09, P10, P11; FIN-F-P09, P11, P13)
 @Test void coverageRequestsAreDecidedByAnotherPersonWithTheAuthorityReference(){
  var cov=new Coverage(db,owners());UUID patient=k();
  assertEquals("invalid_field",code(()->cov.submit(maker,k(),new Coverage.ApplicationRequest("ENROLMENT",patient,"CSU-SYN",null,List.of("DOC-1"),null,null,"Synthetic enrolment"))));
  assertEquals("invalid_field",code(()->cov.submit(maker,k(),new Coverage.ApplicationRequest("ENROLMENT",patient,"CSU-SYN","Enrolment of a synthetic patient",List.of(),null,null,"Synthetic enrolment"))));
  var e=b(cov.submit(maker,k(),new Coverage.ApplicationRequest("ENROLMENT",patient,"CSU-SYN","Enrolment of a synthetic patient",List.of("DOC-1"),null,null,"Synthetic enrolment")));
  assertEquals("request_pending",code(()->cov.submit(maker,k(),new Coverage.ApplicationRequest("ENROLMENT",patient,"CSU-SYN","Enrolment of a synthetic patient",List.of("DOC-1"),null,null,"Synthetic enrolment"))));
  assertEquals("second_person_required",code(()->cov.review(maker,k(),id(e),new Coverage.ApplicationStep(v(e),"Synthetic review"))));
  var r=b(cov.review(checker,k(),id(e),new Coverage.ApplicationStep(v(e),"Synthetic review")));
  assertEquals("approval_reference_required",code(()->cov.decide(checker,k(),id(e),new Coverage.ApplicationDecision(v(r),true,null,"Synthetic decision"))));
  var ok=b(cov.decide(checker,k(),id(e),new Coverage.ApplicationDecision(v(r),true,"CSU-MEMBER-SYN-1","Synthetic decision")));
  assertEquals("APPROVED",ok.get("status"));assertEquals("invalid_transition",code(()->cov.ownerRecord(maker,k(),id(e),new Coverage.OwnerRecord(v(ok),"M19-SYN","Synthetic link"))));
  var sub=b(cov.submit(maker,k(),new Coverage.ApplicationRequest("SUBSIDY",patient,"FUND-SYN","Waiver for a synthetic patient",List.of(),150000L,"XAF","Synthetic subsidy")));
  var sr=b(cov.review(checker,k(),id(sub),new Coverage.ApplicationStep(v(sub),"Synthetic review")));
  var sd=b(cov.decide(checker,k(),id(sub),new Coverage.ApplicationDecision(v(sr),true,"COMMITTEE-SYN-4","Synthetic decision")));
  var linked=b(cov.ownerRecord(maker,k(),id(sub),new Coverage.OwnerRecord(v(sd),"M19-DISCOUNT-SYN-1","Synthetic M19 discount")));
  assertEquals("M19-DISCOUNT-SYN-1",linked.get("ownerRecordRef"));
  var g1=b(cov.submit(maker,k(),new Coverage.ApplicationRequest("GRIEVANCE",patient,"CSU-SYN","Coverage refused at the counter",List.of(),null,null,"Synthetic grievance")));
  var third=new Actor(k(),cell,facility,Perm.ALL);var gr=b(cov.review(checker,k(),id(g1),new Coverage.ApplicationStep(v(g1),"Synthetic independent review")));
  assertEquals("independent_reviewer_required",code(()->cov.decide(third,k(),id(g1),new Coverage.ApplicationDecision(v(gr),false,null,"Synthetic decision"))));
  assertEquals("REJECTED",b(cov.decide(checker,k(),id(g1),new Coverage.ApplicationDecision(v(gr),false,null,"Synthetic decision"))).get("status"));
  assertEquals(3,((List<?>)cov.applications(maker,null,patient,null).get("items")).size());
  assertEquals("permission_denied",code(()->cov.applications(new Actor(k(),cell,facility,Set.of(Perm.SURVEILLANCE_READ)),null,null,null)));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+T+"application_events SET reason='x'"));
  assertEquals(0L,((Number)x.inbox(maker,null,"coverage.eligibility.decided.v1",0,25).get("total")).longValue());
  assertEquals("unknown_dataset",code(()->x.inbox(maker,null,"claims.claim.submitted.v1",0,25)));
  assertEquals("unknown_dataset",code(()->x.inbox(maker,null,"no.such.v1",0,25)));
 }
 @Test void remittanceDifferencesWaitForASecondPersonAndCostSnapshotsSupersede(){
  var cov=new Coverage(db,owners());
  var rm=b(cov.recordRemittance(maker,k(),new Coverage.RemittanceRequest("PAYER-SYN","RA-SYN-1",LocalDate.of(2026,6,1),"XAF",
   List.of(new Coverage.RemittanceLine("CLM-1",1000L,1000L),new Coverage.RemittanceLine("CLM-2",2000L,1500L)),"Synthetic remittance")));
  assertEquals(1,((Number)rm.get("differences")).intValue());
  assertEquals("owner_record_not_found",code(()->cov.recordRemittance(maker,k(),new Coverage.RemittanceRequest("PAYER-SYN","RA-SYN-2",LocalDate.of(2026,6,1),"XAF",List.of(new Coverage.RemittanceLine("MISSING-CLM",1L,1L)),"Synthetic remittance"))));
  assertEquals("already_recorded",code(()->cov.recordRemittance(maker,k(),new Coverage.RemittanceRequest("PAYER-SYN","RA-SYN-1",LocalDate.of(2026,6,1),"XAF",List.of(new Coverage.RemittanceLine("CLM-1",1L,1L)),"Synthetic remittance"))));
  var line=admin.queryForMap("SELECT id,version FROM "+T+"remittance_lines WHERE claim_ref='CLM-2'");UUID lid=(UUID)line.get("id");
  var pr=b(cov.proposeLine(maker,k(),lid,new Coverage.LineProposal(1L,"DENIAL_APPEAL","M20-APPEAL-SYN-1","Synthetic appeal")));
  assertEquals("second_person_required",code(()->cov.decideLine(maker,k(),lid,new Coverage.LineDecision(v(pr),true,"Synthetic approval"))));
  assertEquals("RESOLVED",b(cov.decideLine(checker,k(),lid,new Coverage.LineDecision(v(pr),true,"Synthetic approval"))).get("status"));
  assertEquals(0L,((Number)cov.remittances(maker,null).get("differences")).longValue());
  var cc=b(cov.addCostCentre(maker,k(),new Coverage.CostCentreRequest("CC-SYN-LAB","Laboratory","Laboratoire","Synthetic cost centre")));
  Coverage.SnapshotRequest sq=new Coverage.SnapshotRequest(id(cc),LocalDate.of(2026,5,1),LocalDate.of(2026,6,1),"XAF",500000L,120000L,"BASIS-SYN-FLOOR","FIN-APP-SYN-1",List.of("M19-LEDGER-SYN"),"Synthetic snapshot");
  var s1=b(cov.draftSnapshot(maker,k(),sq));assertEquals("draft_exists",code(()->cov.draftSnapshot(maker,k(),sq)));
  assertEquals("second_person_required",code(()->cov.decideSnapshot(maker,k(),id(s1),new Coverage.SnapshotDecision(v(s1),true,"Synthetic approval"))));
  cov.decideSnapshot(checker,k(),id(s1),new Coverage.SnapshotDecision(v(s1),true,"Synthetic approval"));
  var s2=b(cov.draftSnapshot(maker,k(),sq));cov.decideSnapshot(checker,k(),id(s2),new Coverage.SnapshotDecision(v(s2),true,"Synthetic correction"));
  assertEquals("SUPERSEDED",admin.queryForObject("SELECT status FROM "+T+"cost_snapshots WHERE id=?",String.class,id(s1)));
  var c=care(sur());assertEquals("invalid_field",code(()->c.proposeCodeList(maker,k(),new Care.CodeListRequest("FIN","SHA_CROSSWALK",List.of("LAB"),"APP-SYN","Synthetic crosswalk"))));
  assertEquals("ambiguous_code",code(()->c.proposeCodeList(maker,k(),new Care.CodeListRequest("FIN","SHA_CROSSWALK",List.of("LAB|HC.4.1","LAB|HC.1"),"APP-SYN","Synthetic crosswalk"))));
  assertEquals("ACTIVE",activeList(c,"FIN","SHA_CROSSWALK","LAB|HC.4.1").get("status"));
 }
 // ---- owner reads (MAL-F-P13, FIN-F-P08) and the monthly close (FIN-F-P12)
 final Map<String,Object> ownerAnswers=new ConcurrentHashMap<>();
 OwnerReads ownerReads(){return (a,module,path)->Optional.ofNullable(ownerAnswers.get(module+" "+path));}
 static Map<String,Object> batch(String code,String unit,String status,String expiry,long onHand,long available){
  Map<String,Object> r=new HashMap<>();r.put("productCode",code);r.put("unit",unit);r.put("status",status);r.put("expiryDate",expiry);r.put("onHand",onHand);r.put("reserved",onHand-available);r.put("available",available);return r;
 }
 @SuppressWarnings("unchecked") static Map<String,Object> item(Map<String,Object> view,String code){
  return ((List<Map<String,Object>>)view.get("items")).stream().filter(i->code.equals(i.get("code"))).findFirst().orElseThrow();
 }
 @Test void commodityBalancesAreReadFromTheOwnersOnlyForApprovedCodesAndFailClosed(){
  var views=new OwnerViews(db,ownerReads());var c=care(sur());
  assertEquals("LIST_NOT_APPROVED",views.commodities(maker).get("state"),"nothing is shown before the commodity list is approved");
  activeList(c,"MAL","COMMODITY","RDT-PF","ACT-AL","LLIN","SP-IPT");
  LocalDate today=LocalDate.ofInstant(clock.now,ZoneOffset.UTC);
  assertEquals("UNAVAILABLE",views.commodities(maker).get("state"),"no owner answers");
  ownerAnswers.put("M13 "+OwnerViews.M13_STOCK,List.of(batch("RDT-PF","test","ACTIVE",today.plusDays(40).toString(),100,80),batch("RDT-PF","test","ACTIVE",today.plusDays(10).toString(),5,5),
   batch("RDT-PF","test","ACTIVE",today.minusDays(1).toString(),7,7),batch("RDT-PF","test","QUARANTINED",today.plusDays(90).toString(),9,9),
   batch("ACT-AL","tablet","ACTIVE",today.plusDays(90).toString(),10,10),batch("ACT-AL","pack","ACTIVE",today.plusDays(90).toString(),2,2),batch("PARACETAMOL","tablet","ACTIVE",today.plusDays(90).toString(),500,500)));
  assertEquals("UNAVAILABLE",views.commodities(maker).get("state"),"M22 still does not answer: no partial balance");
  assertTrue(((List<?>)views.commodities(maker).get("items")).isEmpty());
  ownerAnswers.put("M22 "+OwnerViews.M22_REORDER,List.of(Map.of("itemId","i1","sku","LLIN","usableAvailable",0,"reorderPoint",50,"belowReorderPoint",true),
   Map.of("itemId","i2","sku","RDT-PF","usableAvailable",300,"reorderPoint",100,"belowReorderPoint",false),Map.of("itemId","i3","sku","GLOVES","usableAvailable",1,"reorderPoint",5,"belowReorderPoint",true)));
  var v=views.commodities(maker);
  assertEquals("READ",v.get("state"));assertEquals(15L,((Number)v.get("staleAfterMinutes")).longValue());
  assertEquals(4,((List<?>)v.get("items")).size(),"only approved codes are shown");assertFalse(String.valueOf(v).contains("PARACETAMOL")||String.valueOf(v).contains("GLOVES"));
  var rdt=item(v,"RDT-PF");
  assertEquals(85L,((Number)rdt.get("pharmacyAvailable")).longValue(),"expired and quarantined batches are not available");
  assertEquals(7L,((Number)rdt.get("expiredOnHand")).longValue());assertEquals(9L,((Number)rdt.get("heldOnHand")).longValue());
  assertEquals(today.plusDays(10).toString(),rdt.get("nearestExpiry"));assertEquals(300L,((Number)rdt.get("storesUsable")).longValue());assertEquals("AVAILABLE",rdt.get("status"));
  assertEquals("UNIT_CONFLICT",item(v,"ACT-AL").get("status"));assertNull(item(v,"ACT-AL").get("pharmacyAvailable"),"two units are never added");
  assertEquals("STOCK_OUT",item(v,"LLIN").get("status"));assertEquals("NOT_STOCKED",item(v,"SP-IPT").get("status"));
  var full=new ArrayList<Object>();for(int i=0;i<600;i++)full.add(batch("RDT-PF","test","ACTIVE",today.plusDays(40).toString(),1,1));
  ownerAnswers.put("M13 "+OwnerViews.M13_STOCK,full);
  assertEquals("READ",views.commodities(maker).get("state"),"the pharmacy answers every batch or refuses: a long list is not a cut one");
  assertEquals(600L,((Number)item(views.commodities(maker),"RDT-PF").get("pharmacyAvailable")).longValue());
  // A batch saved under the entry id of the medicine is found through the codes the pharmacy gives with it; its last day is an expired day.
  var other=batch(k().toString().toUpperCase(Locale.ROOT),"test","ACTIVE",today.plusDays(40).toString(),20,20);other.put("medicineCodes",List.of(other.get("productCode"),"RDT-PF"));
  full.add(other);full.add(batch("RDT-PF","test","ACTIVE",today.toString(),3,3));
  var matched=item(views.commodities(maker),"RDT-PF");
  assertEquals(620L,((Number)matched.get("pharmacyAvailable")).longValue());assertEquals(3L,((Number)matched.get("expiredOnHand")).longValue(),"on its last day a batch is expired");
  ownerAnswers.put("M13 "+OwnerViews.M13_STOCK,Map.of("not","a list"));
  assertEquals("UNAVAILABLE",views.commodities(maker).get("state"));
  var stale=b(settings.change(maker,k(),"commodity_stale_minutes",new FacilitySettings.Change(5L,0L,"Synthetic setting")));assertNotNull(stale);
  assertEquals(5L,((Number)views.commodities(maker).get("staleAfterMinutes")).longValue());
  assertEquals("permission_denied",code(()->views.commodities(new Actor(k(),cell,facility,Set.of(Perm.FINANCE_READ)))));
 }
 static Map<String,Object> invoice(UUID id,long allocated,long settled,Instant issued){return Map.of("invoiceId",id.toString(),"status","ISSUED","payerAllocatedMinor",allocated,"payerSettledMinor",settled,"issuedAt",issued.toString());}
 static Map<String,Object> allocation(String payer,String claim,long amount,String status){Map<String,Object> m=new HashMap<>(Map.of("payerRef",payer,"amountMinor",amount,"currency","XAF","status",status));m.put("claimRef",claim);return m;}
 @SuppressWarnings("unchecked") @Test void payerAgeingBandsOpenAllocationsByIssueDateAndFailsClosed(){
  var views=new OwnerViews(db,ownerReads());
  assertEquals("UNAVAILABLE",views.payerAgeing(maker).get("state"));
  UUID i1=k(),i2=k(),i3=k(),i4=k();
  ownerAnswers.put("M19 "+OwnerViews.M19_ISSUED,List.of(invoice(i1,5000,0,clock.now.minus(Duration.ofDays(3))),invoice(i2,9000,2000,clock.now.minus(Duration.ofDays(45))),
   invoice(i3,4000,0,clock.now.minus(Duration.ofDays(200))),invoice(i4,0,0,clock.now.minus(Duration.ofDays(400)))));
  ownerAnswers.put("M19 "+OwnerViews.M19_ALLOCATIONS.formatted(i1),List.of(allocation("CSU","CLM-1",5000,"ALLOCATED")));
  ownerAnswers.put("M19 "+OwnerViews.M19_ALLOCATIONS.formatted(i2),List.of(allocation("CSU","CLM-2",7000,"ALLOCATED"),allocation("CSU","CLM-3",2000,"SETTLED")));
  assertEquals("UNAVAILABLE",views.payerAgeing(maker).get("state"),"one invoice's allocations are missing: no partial ageing");
  ownerAnswers.put("M19 "+OwnerViews.M19_ALLOCATIONS.formatted(i3),List.of(allocation("MUTUELLE-SYN",null,4000,"ALLOCATED")));
  var v=views.payerAgeing(maker);assertEquals("READ",v.get("state"));assertEquals(30L,((Number)v.get("bandDays")).longValue());
  var payers=(List<Map<String,Object>>)v.get("payers");assertEquals(2,payers.size());
  var csu=payers.stream().filter(p->"CSU".equals(p.get("payerRef"))).findFirst().orElseThrow();
  var bands=(List<Map<String,Object>>)csu.get("bands");
  assertEquals(5000L,((Number)bands.get(0).get("amountMinor")).longValue());assertEquals(7000L,((Number)bands.get(1).get("amountMinor")).longValue(),"settled allocations are not receivables");
  assertEquals(12000L,((Number)csu.get("openMinor")).longValue());assertEquals(7000L,((Number)csu.get("overdueMinor")).longValue());
  var mut=payers.stream().filter(p->"MUTUELLE-SYN".equals(p.get("payerRef"))).findFirst().orElseThrow();
  assertEquals(4000L,((Number)((List<Map<String,Object>>)mut.get("bands")).get(3).get("amountMinor")).longValue());assertEquals(1L,((Number)mut.get("claimRefsMissing")).longValue());
  settings.change(maker,k(),"ageing_bucket_days",new FacilitySettings.Change(60L,0L,"Synthetic setting"));
  var w=(List<Map<String,Object>>)views.payerAgeing(maker).get("payers");
  var csu60=(List<Map<String,Object>>)w.stream().filter(p->"CSU".equals(p.get("payerRef"))).findFirst().orElseThrow().get("bands");
  assertEquals(12000L,((Number)csu60.get(0).get("amountMinor")).longValue(),"bands follow the facility setting");
  // Days chosen here stay until somebody changes the list in billing; then two limits make three bands.
  ownerAnswers.put("M19 "+OwnerViews.M19_SETTINGS,Map.of("settings",List.of(Map.of("key","statistics_ageing_days","value",List.of(30,60,90),"version",0))));
  assertEquals(List.of(60L,120L,180L),views.payerAgeing(maker).get("ageLimits"));assertEquals("PROGRAMMES",views.payerAgeing(maker).get("agesFrom"));
  ownerAnswers.put("M19 "+OwnerViews.M19_SETTINGS,Map.of("settings",List.of(Map.of("key","statistics_ageing_days","value",List.of(15,90),"version",1))));
  assertEquals(List.of(15L,90L),views.payerAgeing(maker).get("ageLimits"));
  var csuBilling=(List<Map<String,Object>>)((List<Map<String,Object>>)views.payerAgeing(maker).get("payers")).stream().filter(p->"CSU".equals(p.get("payerRef"))).findFirst().orElseThrow().get("bands");
  assertEquals(3,csuBilling.size());assertEquals(7000L,((Number)csuBilling.get(1).get("amountMinor")).longValue());
  ownerAnswers.put("M19 "+OwnerViews.M19_ALLOCATIONS.formatted(i1),List.of(allocation("CSU","CLM-1",-1,"ALLOCATED")));
  assertEquals("UNREADABLE",views.payerAgeing(maker).get("state"));
  var many=new ArrayList<Object>();for(int i=0;i<OwnerViews.M19_PAGE;i++)many.add(invoice(k(),0,0,clock.now));
  ownerAnswers.put("M19 "+OwnerViews.M19_ISSUED,many);assertEquals("INCOMPLETE",views.payerAgeing(maker).get("state"));
  assertEquals("permission_denied",code(()->views.payerAgeing(new Actor(k(),cell,facility,Set.of(Perm.SURVEILLANCE_READ)))));
 }
 @Test void aMonthClosesWithItsReportsByTwoPeopleAndIsThenLocked(){
  var cov=new Coverage(db,owners());
  LocalDate month=LocalDate.ofInstant(clock.now,ZoneOffset.UTC).withDayOfMonth(1).minusMonths(2),current=LocalDate.ofInstant(clock.now,ZoneOffset.UTC).withDayOfMonth(1);
  var rm=b(cov.recordRemittance(maker,k(),new Coverage.RemittanceRequest("PAYER-SYN","RA-CLOSE-1",month.plusDays(4),"XAF",List.of(new Coverage.RemittanceLine("CLM-9",1000L,800L)),"Synthetic remittance")));
  UUID remittance=UUID.fromString(String.valueOf(((Map<?,?>)rm.get("remittance")).get("id")));
  var cc=b(cov.addCostCentre(maker,k(),new Coverage.CostCentreRequest("CC-SYN-CLOSE","Ward","Service","Synthetic cost centre")));
  var snap=b(cov.draftSnapshot(maker,k(),new Coverage.SnapshotRequest(id(cc),month,month.plusMonths(1),"XAF",1000L,0L,"BASIS-SYN","FIN-APP-SYN",List.of("M19-LEDGER-SYN"),"Synthetic snapshot")));
  List<String> reports=List.of("COST_SNAPSHOT|"+id(snap),"REMITTANCE|"+remittance,"DOCUMENT|M19-TB-SYN-"+month);
  assertEquals("period_not_ended",code(()->cov.proposeClose(maker,k(),new Coverage.CloseRequest(current,reports,"Synthetic close"))));
  assertEquals("invalid_field",code(()->cov.proposeClose(maker,k(),new Coverage.CloseRequest(month.plusDays(1),reports,"Synthetic close"))));
  assertEquals("invalid_field",code(()->cov.proposeClose(maker,k(),new Coverage.CloseRequest(month,List.of("LEDGER|x"),"Synthetic close"))));
  assertEquals("open_items_in_period",code(()->cov.proposeClose(maker,k(),new Coverage.CloseRequest(month,reports,"Synthetic close"))),"a draft snapshot and an open difference");
  cov.decideSnapshot(checker,k(),id(snap),new Coverage.SnapshotDecision(v(snap),true,"Synthetic approval"));
  var line=admin.queryForMap("SELECT id,version FROM "+T+"remittance_lines WHERE claim_ref='CLM-9'");UUID lid=(UUID)line.get("id");
  var pr=b(cov.proposeLine(maker,k(),lid,new Coverage.LineProposal(1L,"PARTIAL_ACCEPTED","M20-SYN-9","Synthetic partial")));
  cov.decideLine(checker,k(),lid,new Coverage.LineDecision(v(pr),true,"Synthetic approval"));
  assertEquals("report_not_in_period",code(()->cov.proposeClose(maker,k(),new Coverage.CloseRequest(month,List.of("REMITTANCE|"+k()),"Synthetic close"))));
  var p=b(cov.proposeClose(maker,k(),new Coverage.CloseRequest(month,reports,"Synthetic close")));
  assertEquals("PROPOSED",p.get("status"));assertEquals(3,((List<?>)p.get("reportRefs")).size());
  assertEquals("request_pending",code(()->cov.proposeClose(maker,k(),new Coverage.CloseRequest(month,reports,"Synthetic close"))));
  assertEquals("second_person_required",code(()->cov.decideClose(maker,k(),id(p),new Coverage.CloseDecision(v(p),true,"Synthetic close"))));
  assertEquals("permission_denied",code(()->cov.decideClose(new Actor(k(),cell,facility,Set.of(Perm.FINANCE_READ,Perm.FINANCE_COMMAND)),k(),id(p),new Coverage.CloseDecision(v(p),true,"Synthetic close"))));
  var closed=b(cov.decideClose(checker,k(),id(p),new Coverage.CloseDecision(v(p),true,"Synthetic close")));
  assertEquals("CLOSED",closed.get("status"));assertEquals(checker.id().toString(),String.valueOf(closed.get("closedBy")));
  assertEquals("period_locked",code(()->cov.recordRemittance(maker,k(),new Coverage.RemittanceRequest("PAYER-SYN","RA-CLOSE-2",month.plusDays(9),"XAF",List.of(new Coverage.RemittanceLine("CLM-10",1L,1L)),"Synthetic remittance"))));
  assertEquals("period_locked",code(()->cov.draftSnapshot(maker,k(),new Coverage.SnapshotRequest(id(cc),month,month.plusMonths(1),"XAF",2000L,0L,"BASIS-SYN","FIN-APP-SYN",List.of("M19-LEDGER-SYN"),"Synthetic correction"))));
  assertEquals("period_locked",code(()->cov.proposeClose(maker,k(),new Coverage.CloseRequest(month,reports,"Synthetic close"))));
  assertTrue(assertThrows(DataAccessException.class,()->admin.update("UPDATE "+T+"financial_closes SET decision_reason='edited',version=version+1 WHERE id=?",id(p))).getMessage().contains("programmes_period_locked"),"a closed month cannot change");
  assertTrue(assertThrows(DataAccessException.class,()->admin.update("UPDATE "+T+"cost_snapshots SET status='SUPERSEDED',version=version+1 WHERE id=?",id(snap))).getMessage().contains("programmes_period_locked"),"the database refuses a write in a locked month");
  assertTrue(assertThrows(DataAccessException.class,()->admin.update("INSERT INTO "+T+"remittances(id,cell_id,facility_id,payer_ref,remittance_ref,value_date,currency,total_minor,created_by,reason) VALUES(?,?,?,?,?,?,?,?,?,?)",
   k(),cell,facility,"P","RA-SQL",month.plusDays(2),"XAF",1L,maker.id(),"Synthetic direct write")).getMessage().contains("programmes_period_locked"));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM "+T+"financial_closes WHERE id=?",id(p)));
  var next=month.plusMonths(1);
  var r2=b(cov.recordRemittance(maker,k(),new Coverage.RemittanceRequest("PAYER-SYN","RA-CLOSE-3",next.plusDays(1),"XAF",List.of(new Coverage.RemittanceLine("CLM-11",5L,5L)),"Synthetic remittance")));
  assertNotNull(r2.get("remittance"),"the next month stays open");
  var p2=b(cov.proposeClose(maker,k(),new Coverage.CloseRequest(next,List.of("DOCUMENT|M19-TB-SYN-NEXT"),"Synthetic close")));
  assertEquals("REJECTED",b(cov.decideClose(checker,k(),id(p2),new Coverage.CloseDecision(v(p2),false,"Synthetic rejection"))).get("status"));
  assertEquals(2,((List<?>)cov.closes(maker).get("items")).size());
  assertEquals(2L,count("SELECT count(*) FROM "+T+"audit_events WHERE aggregate_type='FINANCIAL_CLOSE' AND aggregate_id=?",id(p)));
  assertEquals(2L,count("SELECT count(*) FROM "+T+"outbox WHERE aggregate_id=?",id(p)),"audit and outbox in the same transaction");
  var other=new Actor(k(),k(),k(),Perm.ALL);assertTrue(((List<?>)cov.closes(other).get("items")).isEmpty(),"another facility sees nothing");
 }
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
  // Biological sex has two values: anything else is refused before OHN is asked.
  for(String notASex:List.of("intersex","unknown","other","U"))
   assertEquals("invalid_field",code(()->h.match(maker,new HealthIds.Demographics("Ada","Synthetic",LocalDate.of(1990,1,1),notASex,null))),notASex);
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

 // ---- M01 merges told to OHN, OHN-04 decisions back as proposals
 static final String NOTICE=IdentityMerges.NOTICE,DECIDED=IdentityMerges.DECIDED;
 Map<String,Object> decided(String ref,int noticeVersion,int version,String kind,String decision,String survivor,String retired)throws Exception{
  Map<String,Object> e=new TreeMap<>(),p=new TreeMap<>(Map.of("notice_ref",ref,"notice_version",noticeVersion,"kind",kind,"decision",decision,"survivor_health_id",survivor,"retired_health_id",retired,"decided_at",clock.now.toString()));
  UUID event=k();
  e.put("schema_version","1.0.0");e.put("event_id",event.toString());e.put("event_type",DECIDED);e.put("source_system",OHN+"/ohn-04");e.put("source_record_ref","N1");e.put("aggregate_type","facility_merge_notice");e.put("aggregate_ref",ref);e.put("aggregate_version",version);
  e.put("operation","upsert");e.put("tenant_ref",org.toString());e.put("jurisdiction_ref",juris.toString());e.put("facility_ref",ohnFacility.toString());e.put("authority_epoch",1);e.put("purpose","IDENTITY");
  e.put("legal_basis_ref","LAW-SYN-1");e.put("policy_version","1");e.put("observed_at",clock.now.toString());e.put("recorded_at",clock.now.toString());e.put("correlation_id",event.toString());e.put("payload_digest",Domain.sha256(Domain.canonical(p)));e.put("payload",p);
  Signature s=Signature.getInstance("Ed25519");s.initSign(peerKeys.getPrivate());s.update(Domain.canonical(e).getBytes(java.nio.charset.StandardCharsets.UTF_8));
  e.put("signature_ref","ohn;ed25519;"+Base64.getEncoder().encodeToString(s.sign()));
  return e;
 }
 UUID linked(UUID patient,String hid){
  var l=b(g.proposeLink(maker,k(),new LinkRequest(patient,"OHN",hid,"ISSUER_CONFIRMED",null,List.of("ohn-resolve:SYN"),"Synthetic link")));
  g.decideLink(checker,k(),id(l),new LinkDecision(v(l),"APPROVE","Synthetic check"));return id(l);
 }
 @SuppressWarnings("unchecked") @Test void m01MergesAreToldToOhnOnceAndOhnDecisionsBecomeProposalsForASecondPerson()throws Exception{
  var merges=new IdentityMerges(db,x);
  connect("ohn_event",NOTICE,DECIDED);policy(NOTICE,"STATUTORY");policy(DECIDED,"STATUTORY");on(NOTICE);on(DECIDED);
  UUID kept=k(),gone=k(),lone=k(),other=k();String hk="HID-"+k(),hg="HID-"+k();
  linked(kept,hk);UUID goneLink=linked(gone,hg);
  var relay=new Actor(k(),cell,facility,Set.of(Perm.OUTBOX_COMMAND));
  // only the M01 relay may hand over; a pair without two OHN links is recorded and nothing leaves
  assertEquals("permission_denied",code(()->merges.handover(new Actor(k(),cell,facility,Set.of(Perm.IDENTITY_COMMAND)),k(),new IdentityMerges.Handover("MERGED",gone,kept,clock.now,true))));
  var skipped=b(merges.handover(relay,k(),new IdentityMerges.Handover("MERGED",lone,kept,clock.now,true)));
  assertEquals("NOT_APPLICABLE",skipped.get("status"));assertEquals("health_id_not_linked",skipped.get("skipReason"));
  assertEquals("NOT_APPLICABLE",b(merges.handover(relay,k(),new IdentityMerges.Handover("UNMERGED",other,kept,clock.now,true))).get("status"),"a reversal of an untold merge is not told");
  long before=count("SELECT count(*) FROM "+T+"outbox_messages");
  UUID mergeEvent=k();var handover=new IdentityMerges.Handover("MERGED",gone,kept,clock.now,true);
  var sent=merges.handover(relay,mergeEvent,handover);assertEquals(201,sent.status());
  assertEquals(201,merges.handover(relay,mergeEvent,handover).status(),"the same outbox event again is the same answer");
  assertEquals(before+1,count("SELECT count(*) FROM "+T+"outbox_messages"),"one notice for one merge");
  var n=b(sent);String ref=(String)n.get("noticeRef");
  assertTrue(ref.startsWith("m01-merge:"));assertFalse(ref.contains(gone.toString())||ref.contains(kept.toString()),"local patient numbers stay local");
  var msg=admin.queryForMap("SELECT dataset,aggregate_ref,aggregate_version,operation,payload::text AS payload FROM "+T+"outbox_messages WHERE event_id=?",UUID.fromString(String.valueOf(n.get("messageEventId"))));
  assertEquals(NOTICE,msg.get("dataset"));assertEquals(1,((Number)msg.get("aggregate_version")).intValue());
  assertTrue(String.valueOf(msg.get("payload")).contains(hg)&&String.valueOf(msg.get("payload")).contains(hk)&&!String.valueOf(msg.get("payload")).contains(gone.toString()));
  assertEquals("merge_already_told",b(merges.handover(relay,k(),handover)).get("skipReason"));
  x.send(worker);assertEquals(1,peer.bodies.stream().filter(s->s.contains("\"source_event_id\":\""+n.get("messageEventId")+"\"")).distinct().count(),"the notice leaves through the exchange");

  // the national decision: accepted. It proposes the unlink of the retired Health ID; it does not unlink.
  peer.feedback=List.of(delivery(decided(ref,1,1,"merge","accepted",hk,hg)));x.receive(worker);
  assertEquals(1,merges.applyDecisions(worker));assertEquals(0,merges.applyDecisions(worker));
  var link=admin.queryForMap("SELECT status,proposed_by FROM "+T+"identity_links WHERE id=?",goneLink);
  assertEquals("UNLINK_PROPOSED",link.get("status"));assertEquals(worker.id(),link.get("proposed_by"));
  assertEquals("APPLIED",admin.queryForObject("SELECT state FROM "+T+"inbox_messages WHERE dataset=?",String.class,DECIDED));
  var now=g.links(maker,gone).toString();assertTrue(now.contains("UNLINK_PROPOSED"));
  var proposal=((List<Map<String,Object>>)g.links(maker,gone).get("items")).getFirst();
  assertEquals("UNLINKED",b(g.decideLink(checker,k(),goneLink,new LinkDecision(v(proposal),"APPROVE","Checked by a person"))).get("status"),"a person approves the change");

  // the reversal is told with the Health IDs of the merge, as version 2; its acceptance proposes the Health ID again for the restored patient
  var rev=b(merges.handover(relay,k(),new IdentityMerges.Handover("UNMERGED",gone,kept,clock.now,true)));
  assertEquals("SENT",rev.get("status"));assertEquals(2,((Number)rev.get("noticeVersion")).intValue());
  peer.feedback=List.of(delivery(decided(ref,2,2,"reversal","accepted",hk,hg)));x.receive(worker);assertEquals(1,merges.applyDecisions(worker));
  assertEquals(1L,count("SELECT count(*) FROM "+T+"identity_links WHERE patient_ref=? AND external_identifier=? AND status='PROPOSED' AND proposed_by=?",gone,hg,worker.id()));
  assertEquals(0L,count("SELECT count(*) FROM "+T+"identity_links WHERE patient_ref=? AND status='LINKED'",gone),"a second person still approves");

  // a decision for a notice this facility never sent is refused and changes nothing
  peer.feedback=List.of(delivery(decided("m01-merge:"+k(),1,1,"merge","accepted",hk,hg)));x.receive(worker);
  assertEquals(0,merges.applyDecisions(worker));assertEquals(1L,count("SELECT count(*) FROM "+T+"inbox_messages WHERE dataset=? AND state='REFUSED'",DECIDED));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+T+"ohn_merge_notices SET retired_health_id='HID-x',version=version+1"));
  var stranger=new Actor(k(),cell,k(),Perm.ALL);assertEquals(0,((List<?>)merges.notices(stranger,null).get("items")).size(),"another facility sees nothing");
 }
 @Test void theOutcomeRegisterListsEveryOutcomeWithItsCase(){
  var s=sur();var c=care(s);UUID patient=k();approvedCondition(s,"SYN-COND");UUID kase=accepted(s,"OL1",patient);
  var p=b(c.proposeOutcome(maker,k(),kase,new Care.OutcomeRequest("UNKNOWN","UNKNOWN",null,null,"Synthetic outcome")));
  var all=(List<?>)c.allOutcomes(maker,null).get("items");
  var row=(Map<?,?>)all.stream().filter(x->id(p).equals(((Map<?,?>)x).get("id"))).findFirst().orElseThrow();
  assertEquals(patient,row.get("patientRef"));assertEquals(kase,row.get("caseId"));assertEquals("PROPOSED",row.get("status"));
  assertEquals(0,((List<?>)c.allOutcomes(maker,"REVIEWED").get("items")).stream().filter(x->id(p).equals(((Map<?,?>)x).get("id"))).count());
  assertEquals("invalid_field",code(()->c.allOutcomes(maker,"BOGUS")));
 }

 // ---- programmes part B: vaccination, overview breakdown, weekly board, payer billed/received, pre-authorisations
 @Test void vaccinationNeedsThePatientAndAVaccineFromTheApprovedVaccineList(){
  var s=sur();var c=care(s);UUID patient=k();
  Care.InterventionRequest vac=new Care.InterventionRequest("VACCINATION",patient,null,null,"SYN-VAC","1","dose","DELIVERED",null,clock.now.minusSeconds(60),"POL-SYN-1",true,"Synthetic vaccination");
  assertEquals("code_list_not_approved",code(()->c.recordIntervention(maker,k(),vac)));
  activeList(c,"MAL","PRODUCT","SYN-PROD");
  assertEquals("code_list_not_approved",code(()->c.recordIntervention(maker,k(),vac)),"the PRODUCT list does not stand for the VACCINE list");
  activeList(c,"MAL","VACCINE","SYN-VAC");
  assertEquals("invalid_field",code(()->c.recordIntervention(maker,k(),new Care.InterventionRequest("VACCINATION",null,null,null,"SYN-VAC","1","dose","DELIVERED",null,clock.now,"POL-SYN-1",true,"Synthetic vaccination"))));
  assertEquals("code_not_approved",code(()->c.recordIntervention(maker,k(),new Care.InterventionRequest("VACCINATION",patient,null,null,"SYN-PROD","1","dose","DELIVERED",null,clock.now,"POL-SYN-1",true,"Synthetic vaccination"))));
  var d=b(c.recordIntervention(maker,k(),vac));
  assertEquals("VACCINATION",d.get("kind"));assertNull(d.get("campaignRound"));
  assertEquals("vaccination",admin.queryForObject("SELECT payload->>'campaign_round' FROM "+T+"outbox_messages WHERE event_id=?",String.class,d.get("eventId")));
  assertEquals(1,((List<?>)c.interventions(maker,"VACCINATION",null).get("items")).size());
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+T+"interventions SET patient_ref=NULL,version=version+1 WHERE id=?",id(d)));
 }
 @SuppressWarnings("unchecked") @Test void breakdownAndWeeklyBoardCountTheCaseRecordAgainstTheFacilityThreshold(){
  var s=sur();approvedCondition(s,"SYN-COND");
  var o=new ProgrammeOverviews(db);
  for(int i=0;i<3;i++)accepted(s,"W"+i,k());
  var month=(List<Map<String,Object>>)o.malBreakdown(maker,null).get("items");
  assertEquals(1,month.size());assertEquals("2026-06",month.getFirst().get("period"));assertEquals(3L,((Number)month.getFirst().get("feverCases")).longValue());
  assertNull(month.getFirst().get("unit"));assertEquals(0L,((Number)month.getFirst().get("deaths")).longValue());
  assertEquals("invalid_field",code(()->o.malBreakdown(maker,25)));
  var week=o.weeklyCounts(maker);assertEquals(5L,((Number)week.get("threshold")).longValue());
  var row=((List<Map<String,Object>>)week.get("items")).stream().filter(r->"SYN-COND".equals(r.get("conditionCode"))).findFirst().orElseThrow();
  assertEquals(3L,((Number)row.get("thisWeek")).longValue());assertEquals("OPEN",row.get("status"));
  settings.change(maker,k(),"surveillance_weekly_threshold",new FacilitySettings.Change(3L,0L,"Synthetic threshold"));
  row=((List<Map<String,Object>>)o.weeklyCounts(maker).get("items")).stream().filter(r->"SYN-COND".equals(r.get("conditionCode"))).findFirst().orElseThrow();
  assertEquals("ALERT",row.get("status"),"the threshold follows the facility setting");
  assertEquals("permission_denied",code(()->o.weeklyCounts(new Actor(k(),cell,facility,Set.of(Perm.FINANCE_READ)))));
 }
 /** 23:30 UTC is 00:30 in Douala: the week and the month have already changed at the hospital. */
 @Test void theWeekAndTheMonthOfTheBoardsTurnAtMidnightInTheHospital(){
  var o=new ProgrammeOverviews(db,"Africa/Douala");
  clock.now=Instant.parse("2026-06-14T23:30:00Z");assertEquals("2026-06-15",o.weeklyCounts(maker).get("weekStart"));
  clock.now=Instant.parse("2026-06-30T23:30:00Z");assertEquals("2026-07-01",o.malBreakdown(maker,1).get("from"));
 }
 @SuppressWarnings("unchecked") @Test void payersCarryBilledAndReceivedAndPreauthorisationsAreReadFromInsurance(){
  var views=new OwnerViews(db,ownerReads());UUID i1=k();
  ownerAnswers.put("M19 "+OwnerViews.M19_ISSUED,List.of(invoice(i1,9000,2000,clock.now.minus(Duration.ofDays(5)))));
  ownerAnswers.put("M19 "+OwnerViews.M19_ALLOCATIONS.formatted(i1),List.of(allocation("CSU","CLM-1",7000,"ALLOCATED"),allocation("CSU","CLM-2",2000,"SETTLED")));
  var csu=((List<Map<String,Object>>)views.payerAgeing(maker).get("payers")).getFirst();
  assertEquals(9000L,((Number)csu.get("billedMinor")).longValue());assertEquals(2000L,((Number)csu.get("receivedMinor")).longValue());assertEquals(7000L,((Number)csu.get("openMinor")).longValue());
  assertEquals("UNAVAILABLE",views.preauthorisations(maker).get("state"));
  UUID auth=k();
  ownerAnswers.put("M20 "+OwnerViews.M20_AUTHORIZATIONS,List.of(Map.of("id",auth.toString(),"patient_ref",k().toString(),"status","SUBMITTED","estimate_minor",15000,"currency","XAF","requested_to","2026-07-01","version",2)));
  var p=views.preauthorisations(maker);assertEquals("READ",p.get("state"));
  var item=((List<Map<String,Object>>)p.get("items")).getFirst();
  assertEquals("SUBMITTED",item.get("status"));assertEquals(15000L,((Number)item.get("estimateMinor")).longValue());
  var many=new ArrayList<Object>();for(int i=0;i<OwnerViews.M20_PAGE;i++)many.add(Map.of("id",k().toString(),"status","DRAFT"));
  ownerAnswers.put("M20 "+OwnerViews.M20_AUTHORIZATIONS,many);assertEquals("INCOMPLETE",views.preauthorisations(maker).get("state"));
  assertEquals("permission_denied",code(()->views.preauthorisations(new Actor(k(),cell,facility,Set.of(Perm.SURVEILLANCE_READ)))));
 }

 /** Reception certification: identity links and their counts are the caller's facility only; another facility cannot decide one. */
 @Test void identityLinksAndCountsOfAnotherFacilityAreInvisibleAndUndecidable(){
  UUID patient=k();
  var l=b(g.proposeLink(maker,k(),new LinkRequest(patient,"NID-SYN","EXT-XFAC-1","ISSUER_CONFIRMED","CAND-X",List.of("EV-X"),"Issuer confirmed")));
  assertEquals(1L,g.linkCounts(new Actor(k(),cell,facility,Set.of(Perm.IDENTITY_READ))).get("proposed"),"the home facility counts the proposal");
  var other=new Actor(k(),cell,k(),Perm.ALL);
  assertEquals(0L,g.linkCounts(other).get("proposed"),"another facility counts nothing");
  assertEquals(0L,g.linkCounts(other).get("linked"));
  assertFalse(String.valueOf(g.links(other,null)).contains("EXT-XFAC-1"),"another facility lists nothing");
  assertFalse(String.valueOf(g.links(other,patient)).contains("EXT-XFAC-1"));
  assertNotEquals("NO_ERROR",code(()->g.decideLink(other,k(),id(l),new LinkDecision(v(l),"APPROVE","Wrong facility"))));
  assertEquals("PROPOSED",admin.queryForObject("SELECT status FROM "+T+"identity_links WHERE id=?",String.class,id(l)));
 }
 /** The change history says who changed a setting, from which value to which and why, and never shows the changes of another hospital. */
 @Test @SuppressWarnings("unchecked") void settingHistoryTellsWhoChangedWhatInThisHospitalOnly(){
  SettingHistory history=new SettingHistory(db);
  Actor manager=new Actor(k(),cell,facility,Perm.ALL),elsewhere=new Actor(k(),cell,k(),Perm.ALL);
  settings.change(manager,k(),"max_attempts",new FacilitySettings.Change(5L,0L,"First value of the test"));
  settings.change(manager,k(),"max_attempts",new FacilitySettings.Change(6L,1L,"Second value of the test"));
  var items=(List<Map<String,Object>>)history.list(manager,null,null,null,0,50).get("items");
  assertEquals(2,items.size());
  var last=items.getFirst();
  assertEquals("max_attempts",last.get("key"));assertEquals("CHANGED",last.get("step"));assertEquals(2L,((Number)last.get("version")).longValue());
  assertEquals(5L,((Number)last.get("previousValue")).longValue());assertEquals(6L,((Number)last.get("value")).longValue());
  assertEquals(manager.id().toString(),String.valueOf(last.get("actorId")));assertEquals("Second value of the test",last.get("reason"));assertNotNull(last.get("occurredAt"));
  assertNull(items.get(1).get("previousValue"),"before the first change the standard value was in force");
  var page=history.list(manager,Instant.parse("2000-01-01T00:00:00Z"),null,manager.id(),0,1);
  assertEquals(1,((List<?>)page.get("items")).size());assertEquals(1,page.get("nextOffset"));
  assertEquals(List.of(),history.list(manager,null,null,UUID.randomUUID(),0,50).get("items"),"another person changed nothing");
  assertEquals(List.of(),history.list(elsewhere,null,null,null,0,50).get("items"),"another hospital sees nothing");
 }
 /** V111: the second person for what leaves the hospital is a setting, switched off by two people and stamped on the record. */
 @Test void aSecondPersonForSharingIsASettingStampedOnTheRecord(){
  var settings=new FacilitySettings(db);String key="sharing_second_person_required";UUID first=k(),second=k();
  var old=b(g.proposeLink(maker,k(),new LinkRequest(first,"NID-SYN","EXT-SP-1","ISSUER_CONFIRMED","CAND-1",List.of("EV-1"),"Issuer confirmed")));
  settings.change(maker,k(),key,new FacilitySettings.Change(0L,0L,"One officer on site"));
  @SuppressWarnings("unchecked") var wish=((List<Map<String,Object>>)settings.proposals(maker).get("items")).getFirst();
  settings.decide(checker,k(),UUID.fromString(String.valueOf(wish.get("proposalId"))),new FacilitySettings.ProposalDecision(true,null,null));
  assertEquals("second_person_required",code(()->g.decideLink(maker,k(),id(old),new LinkDecision(v(old),"APPROVE","Same person"))),"an older record keeps its rule");
  var l=b(g.proposeLink(maker,k(),new LinkRequest(second,"NID-SYN","EXT-SP-2","ISSUER_CONFIRMED","CAND-2",List.of("EV-2"),"Issuer confirmed")));
  assertEquals("LINKED",b(g.decideLink(maker,k(),id(l),new LinkDecision(v(l),"APPROVE","One person does both"))).get("status"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_programmes.identity_links SET decided_by=proposed_by WHERE id=?",id(old)));
 }
 /** V111: the hospital picks the jobs that may be the second person. The right is still needed, a pick nobody holds or that gives oneself the decision is refused. */
 @Test void theHospitalPicksTheJobsThatMayBeTheSecondPerson(){
  UUID cell=maker.cell(),facility=maker.facility();
  var nobody=new SecondJobs(db,new JobHolders((c,f,j)->false));var jobs=new SecondJobs(db,new JobHolders((c,f,j)->true));
  Actor manager=new Actor(UUID.randomUUID(),cell,facility,Set.of(Perm.SETTINGS_MANAGE,Perm.IDENTITY_APPROVE));String director="JOB_HOSPITAL_DIRECTOR";
  assertEquals("BY_RIGHT",jobs.settings(manager).get("jobs"));
  assertEquals("picked_jobs_without_holder",code(()->nobody.choose(manager,k(),new SecondJobs.SecondJobsChange(director,0,"The director decides"))));
  assertEquals("job_holders_unavailable",code(()->new SecondJobs(db,new JobHolders(null)).choose(manager,k(),new SecondJobs.SecondJobsChange(director,0,"The director decides"))));
  assertEquals("invalid_second_jobs",code(()->jobs.choose(manager,k(),new SecondJobs.SecondJobsChange("JOB_CASHIER",0,"The director decides"))));
  assertEquals(200,jobs.choose(manager,k(),new SecondJobs.SecondJobsChange(director,0,"The director decides")).status());
  assertEquals("stale_version",code(()->jobs.choose(manager,k(),new SecondJobs.SecondJobsChange("BY_RIGHT",0,"Back to the right"))));
  assertEquals("own_access_forbidden",code(()->jobs.choose(manager,k(),new SecondJobs.SecondJobsChange("BY_RIGHT",1,"Back to the right"))));
  assertEquals(Set.of("JOB_DOCTOR"),SecondJobs.held(List.of("JOB_DOCTOR")));assertEquals(Set.of(),SecondJobs.held(null));
  for(Object wrong:List.of("JOB_DOCTOR",List.of("doctor"),List.of("JOB_DOCTOR","JOB_DOCTOR")))assertThrows(IllegalArgumentException.class,()->SecondJobs.held(wrong));
  var l=b(g.proposeLink(maker,k(),new LinkRequest(k(),"NID-SYN","EXT-SJ-1","ISSUER_CONFIRMED","CAND-3",List.of("EV-3"),"Issuer confirmed")));
  assertEquals("second_job_required",code(()->g.decideLink(checker,k(),id(l),new LinkDecision(v(l),"APPROVE","Checked"))));
  Actor picked=new Actor(UUID.randomUUID(),cell,facility,checker.grants(),Set.of(director));
  assertEquals("LINKED",b(g.decideLink(picked,k(),id(l),new LinkDecision(v(l),"APPROVE","Checked"))).get("status"));
  assertEquals(director,admin.queryForObject("SELECT second_jobs FROM medicuria_programmes.identity_links WHERE id=?",String.class,id(l)));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_programmes.second_job_picks SET jobs='BY_RIGHT'"));
 }
}
