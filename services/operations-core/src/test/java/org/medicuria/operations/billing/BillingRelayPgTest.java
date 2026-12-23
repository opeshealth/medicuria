package org.medicuria.operations.billing;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.medicuria.operations.billing.EventSink.Envelope;
import org.medicuria.operations.billing.RelayService.Leased;
import org.medicuria.operations.billing.RelayService.Scope;
import static org.junit.jupiter.api.Assertions.*;

/** M19 outbox relay on real PostgreSQL: fan-out, at-least-once, lease + fence, backoff, dead letter, requeue, idempotent consumer. */
final class BillingRelayPgTest {
 private final BillingPgTest host=new BillingPgTest();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}

 /** Recording in-test sink. */
 static final class Rec implements EventSink {
  final List<Envelope> seen=new CopyOnWriteArrayList<>();
  volatile Result next=Result.ok();
  volatile boolean throwAfterRecording;
  @Override public Result deliver(Envelope e){seen.add(e);if(throwAfterRecording)throw new IllegalStateException("simulated crash after accept");return next;}
  long distinctEvents(){return seen.stream().map(Envelope::eventId).distinct().count();}
 }
 private BillingPgTest.Fx fx(){return host.new Fx(false).configured();}
 private RelayService relay(BillingPgTest.Fx f,Map<String,?> sinks,int max,int lease,int base,int cap){
  return new RelayService(f.core,new StaticListableBeanFactory(new HashMap<String,Object>(sinks)),new HttpsEventSink(),max,lease,base,cap,50);
 }
 private void consumer(BillingPgTest.Fx f,RelayService r,String id,String... prefixes){
  r.createConsumer(f.c(f.maker),f.m("consumerId",id,"kind","INPROCESS","eventPrefixes",List.of(prefixes)));
  r.approveConsumer(f.c(f.approver),id);
 }
 private long outbox(BillingPgTest.Fx f,boolean published){
  return host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_outbox WHERE cell_id=? AND facility_id=? AND (published_at IS NOT NULL)=?",Long.class,f.cell,f.fac,published);
 }
 private Scope scope(BillingPgTest.Fx f){return new Scope(f.cell,f.fac);}
 private String state(BillingPgTest.Fx f,UUID delivery){
  return host.admin().queryForObject("SELECT state FROM medicuria_operations.m19_relay_deliveries WHERE delivery_id=?",String.class,delivery);
 }
 private static BillingException code(String expected,org.junit.jupiter.api.function.Executable e){
  BillingException x=assertThrows(BillingException.class,e);
  assertTrue(x.getMessage().startsWith(expected),"expected "+expected+" got "+x.getMessage());return x;
 }

 @Test void withoutAnApprovedConsumerNothingIsSentAndNothingIsPublished(){
  ready();var f=fx();var rec=new Rec();var r=relay(f,Map.of("c1",rec),5,60,0,0);
  f.issuedInvoice();
  long total=outbox(f,false);assertTrue(total>0);
  var st=r.runScope(scope(f),"w1");
  assertEquals(0,st.fannedOut());assertEquals(0,st.leased());assertTrue(rec.seen.isEmpty());assertEquals(total,outbox(f,false));
  // a DRAFT consumer (not yet approved by someone else) does not receive anything either
  r.createConsumer(f.c(f.maker),f.m("consumerId","c1","kind","INPROCESS","eventPrefixes",List.of("m19.")));
  assertEquals(0,r.runScope(scope(f),"w1").fannedOut());
  // maker cannot approve their own consumer; wrong grant is denied; invalid prefixes are rejected
  var self=f.actor("m19:config","m19:config_approve");
  r.createConsumer(f.c(self),f.m("consumerId","c2","kind","INPROCESS","eventPrefixes",List.of("m19.")));
  code("maker_checker_violation",()->r.approveConsumer(f.c(self),"c2"));
  assertThrows(org.medicuria.operations.domain.WorkflowViolation.class,()->r.requeue(f.c(f.clerk),UUID.randomUUID()));
  code("invalid_eventPrefixes",()->r.createConsumer(f.c(f.maker),f.m("consumerId","c3","kind","INPROCESS","eventPrefixes",List.of("other."))));
  code("endpoint_and_secret_required",()->r.createConsumer(f.c(f.maker),f.m("consumerId","c4","kind","HTTPS","eventPrefixes",List.of("m19."))));
  code("invalid_endpointUrl",()->r.createConsumer(f.c(f.maker),f.m("consumerId","c5","kind","HTTPS","endpointUrl","http://example.com/x","secretEnv","MEDICURIA_M19_RELAY_SECRET_SOME","eventPrefixes",List.of("m19."))));
 }

 @Test void deliversEveryMatchingEventOnceAndStampsPublishedOnlyWhenAllConsumersHaveIt(){
  ready();var f=fx();var a=new Rec();var b=new Rec();var r=relay(f,Map.of("ca",a,"cb",b),5,60,0,0);
  consumer(f,r,"ca","m19.");consumer(f,r,"cb","m19.invoice.");
  f.issuedInvoice();
  long all=outbox(f,false);long invoiceEvents=host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_outbox WHERE facility_id=? AND event_type LIKE 'm19.invoice.%'",Long.class,f.fac);
  b.next=EventSink.Result.retry("down");   // cb fails: events it should get are not published yet
  var st=r.runScope(scope(f),"w1");
  assertEquals(all+invoiceEvents,st.fannedOut());
  assertEquals(all,a.seen.size());assertEquals(invoiceEvents,b.seen.size());
  assertEquals(all-invoiceEvents,outbox(f,true),"only events nobody else still owes are published");
  b.next=EventSink.Result.ok();
  r.runScope(scope(f),"w1");
  assertEquals(0,outbox(f,false));
  // nothing more is sent on later passes
  int before=a.seen.size()+b.seen.size();
  var again=r.runScope(scope(f),"w1");
  assertEquals(0,again.leased());assertEquals(before,a.seen.size()+b.seen.size());
  // every payload is the stored one, with a stable event id
  for(Envelope e:a.seen){
    assertEquals("m19.",e.eventType().substring(0,4));assertNotNull(e.payload().get("entityId"));
    assertEquals(f.fac,e.facility());assertEquals(f.cell,e.cell());
  }
 }

 @Test void atLeastOnceCrashAfterAcceptRedeliversWithHigherFenceAndTheIdempotentConsumerRunsTheEffectOnce(){
  ready();var f=fx();var rec=new Rec();var r=relay(f,Map.of("c1",rec),5,60,0,0);
  consumer(f,r,"c1","m19.invoice.issued");
  f.issuedInvoice();
  AtomicInteger effects=new AtomicInteger();
  EventSink idem=e->{r.consumeOnce(e,()->{effects.incrementAndGet();return null;});return rec.next;};
  var r2=relay(f,Map.of("c1",idem),5,60,0,0);
  rec.next=EventSink.Result.retry("timeout_after_accept");   // consumer applied the event but the acknowledgement was lost
  var first=r2.runScope(scope(f),"w1");
  assertEquals(1,first.leased());assertEquals(1,first.retried());assertEquals(1,effects.get());
  rec.next=EventSink.Result.ok();
  var second=r2.runScope(scope(f),"w1");
  assertEquals(1,second.delivered(),"the event is delivered again");
  assertEquals(1,effects.get(),"but the effect ran once: inbox row and effect share one transaction");
  assertEquals(1,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_consumer_inbox WHERE facility_id=?",Long.class,f.fac));
  assertEquals(2,host.admin().queryForObject("SELECT max(attempts) FROM medicuria_operations.m19_relay_deliveries WHERE facility_id=?",Integer.class,f.fac));
  assertEquals(2L,host.admin().queryForObject("SELECT max(fence) FROM medicuria_operations.m19_relay_deliveries WHERE facility_id=?",Long.class,f.fac));
  // a thrown sink is a retry, never a lost event
  var thrower=new Rec();thrower.throwAfterRecording=true;
  var f2=fx();var r3=relay(f2,Map.of("t",thrower),5,60,0,0);consumer(f2,r3,"t","m19.invoice.issued");f2.issuedInvoice();
  assertEquals(1,r3.runScope(scope(f2),"w1").retried());assertEquals(0,outbox(f2,true));
 }

 @Test void leaseAndFenceKeepAStaleWorkerFromChangingAnything(){
  ready();var f=fx();var rec=new Rec();var r=relay(f,Map.of("c1",rec),5,60,0,0);
  consumer(f,r,"c1","m19.invoice.issued");
  f.issuedInvoice();
  r.fanOut(scope(f));
  List<Leased> a=r.claim(scope(f),"worker-A");
  assertEquals(1,a.size());assertEquals(1L,a.getFirst().envelope().fence());
  UUID d=a.getFirst().envelope().deliveryId();
  // while A holds an unexpired lease nobody else can take it
  assertTrue(r.claim(scope(f),"worker-B").isEmpty());
  // A stalls; its lease expires; B takes over with a higher fence
  host.admin().update("UPDATE medicuria_operations.m19_relay_deliveries SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE delivery_id=?",d);
  List<Leased> b=r.claim(scope(f),"worker-B");
  assertEquals(1,b.size());assertEquals(2L,b.getFirst().envelope().fence());assertEquals(2,b.getFirst().envelope().attempt());
  // A wakes up and reports success with its old fence: ignored
  assertFalse(r.complete(a.getFirst(),EventSink.Result.ok()));
  assertEquals("LEASED",state(f,d));assertEquals(0,outbox(f,true));
  assertFalse(r.complete(a.getFirst(),EventSink.Result.retry("late")));
  assertFalse(r.complete(a.getFirst(),EventSink.Result.permanent("late")));
  assertEquals("LEASED",state(f,d));
  // B (current fence, right owner) completes; a wrong owner with the right fence would also be refused
  assertFalse(r.complete(new Leased(b.getFirst().scope(),b.getFirst().envelope(),"worker-C"),EventSink.Result.ok()));
  assertTrue(r.complete(b.getFirst(),EventSink.Result.ok()));
  assertEquals("DELIVERED",state(f,d));assertEquals(1,outbox(f,true));
  // delivered is final and the fence can never go down
  assertThrows(DataIntegrityViolationException.class,()->host.admin().update("UPDATE medicuria_operations.m19_relay_deliveries SET state='PENDING',delivered_at=NULL WHERE delivery_id=?",d));
  assertThrows(DataIntegrityViolationException.class,()->host.admin().update("DELETE FROM medicuria_operations.m19_relay_deliveries WHERE delivery_id=?",d));
 }

 @Test void fenceCannotMoveBackwardInTheDatabase(){
  ready();var f=fx();var r=relay(f,Map.of("c1",new Rec()),5,60,0,0);consumer(f,r,"c1","m19.invoice.issued");
  f.issuedInvoice();r.fanOut(scope(f));var l=r.claim(scope(f),"w").getFirst();
  assertThrows(DataIntegrityViolationException.class,()->host.admin().update("UPDATE medicuria_operations.m19_relay_deliveries SET fence=0 WHERE delivery_id=?",l.envelope().deliveryId()));
 }

 @Test void retriesBackOffThenDeadLetterAndARequeueIsAuditedAndKeepsHistory(){
  ready();var f=fx();var rec=new Rec();var r=relay(f,Map.of("c1",rec),3,60,5,3600);
  consumer(f,r,"c1","m19.invoice.issued");
  f.issuedInvoice();
  rec.next=EventSink.Result.retry("http_503");
  var s1=r.runScope(scope(f),"w");assertEquals(1,s1.retried());
  UUID d=host.admin().queryForObject("SELECT delivery_id FROM medicuria_operations.m19_relay_deliveries WHERE facility_id=?",UUID.class,f.fac);
  // backoff: not due again immediately (base 5s, attempt 1 -> 5s)
  assertEquals(0,r.runScope(scope(f),"w").leased());
  Double wait=host.admin().queryForObject("SELECT extract(epoch FROM next_attempt_at-clock_timestamp()) FROM medicuria_operations.m19_relay_deliveries WHERE delivery_id=?",Double.class,d);
  assertTrue(wait>2&&wait<=5.5,"backoff of about 5 seconds, was "+wait);
  host.admin().update("UPDATE medicuria_operations.m19_relay_deliveries SET next_attempt_at=clock_timestamp() WHERE delivery_id=?",d);
  assertEquals(1,r.runScope(scope(f),"w").retried());
  Double wait2=host.admin().queryForObject("SELECT extract(epoch FROM next_attempt_at-clock_timestamp()) FROM medicuria_operations.m19_relay_deliveries WHERE delivery_id=?",Double.class,d);
  assertTrue(wait2>7&&wait2<=10.5,"doubled to about 10 seconds, was "+wait2);
  host.admin().update("UPDATE medicuria_operations.m19_relay_deliveries SET next_attempt_at=clock_timestamp() WHERE delivery_id=?",d);
  var s3=r.runScope(scope(f),"w");assertEquals(1,s3.dead());
  assertEquals("DEAD",state(f,d));assertEquals(3,rec.seen.size());assertEquals(0,outbox(f,true));
  assertEquals(1,r.deadLetters(f.maker).size());assertEquals("http_503",r.deadLetters(f.maker).getFirst().get("reason"));
  // dead deliveries are not retried by the worker
  assertEquals(0,r.runScope(scope(f),"w").leased());
  // requeue needs its own grant, is idempotent, audited, and keeps the dead-letter history
  var admin=f.actor("m19:relay_admin","m19:read");
  code("not_found",()->r.requeue(f.c(admin),UUID.randomUUID()));
  var key=f.c(admin);
  assertEquals("PENDING",r.requeue(key,d).get("state"));
  assertEquals("PENDING",r.requeue(key,d).get("state"));   // same key: replay, not a second requeue
  assertEquals(1,host.admin().queryForObject("SELECT requeue_count FROM medicuria_operations.m19_relay_deliveries WHERE delivery_id=?",Integer.class,d));
  assertEquals(0,host.admin().queryForObject("SELECT attempts FROM medicuria_operations.m19_relay_deliveries WHERE delivery_id=?",Integer.class,d));
  assertEquals(1,host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_audit_events WHERE entity_id=? AND action='REQUEUED'",Long.class,d));
  assertEquals(1,r.deadLetters(f.maker).size(),"history is kept");
  code("invalid_state",()->r.requeue(f.c(admin),d));   // not dead any more
  rec.next=EventSink.Result.ok();
  assertEquals(1,r.runScope(scope(f),"w").delivered());
  assertEquals(1,outbox(f,true));
  assertThrows(DataIntegrityViolationException.class,()->host.admin().update("DELETE FROM medicuria_operations.m19_relay_dead_letters WHERE facility_id=?",f.fac));
 }

 @Test void permanentAnswersAndExhaustedExpiredLeasesAreDeadLetteredImmediately(){
  ready();var f=fx();var rec=new Rec();var r=relay(f,Map.of("c1",rec),2,60,0,0);
  consumer(f,r,"c1","m19.invoice.issued");
  f.issuedInvoice();
  rec.next=EventSink.Result.permanent("http_400");
  assertEquals(1,r.runScope(scope(f),"w").dead());
  assertEquals(1,r.deadLetters(f.maker).size());assertEquals(1,rec.seen.size());
  // a worker that leases the last allowed attempt and then dies: the expired lease is reaped into the dead letter, not retried forever
  var f2=fx();var r2=relay(f2,Map.of("c1",new Rec()),1,60,0,0);consumer(f2,r2,"c1","m19.invoice.issued");f2.issuedInvoice();
  r2.fanOut(scope(f2));var l=r2.claim(scope(f2),"dies").getFirst();
  host.admin().update("UPDATE medicuria_operations.m19_relay_deliveries SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE delivery_id=?",l.envelope().deliveryId());
  assertTrue(r2.claim(scope(f2),"other").isEmpty());
  assertEquals("DEAD",state(f2,l.envelope().deliveryId()));
  assertEquals("lease_expired_attempts_exhausted",r2.deadLetters(f2.maker).getFirst().get("reason"));
 }

 @Test void facilitiesAreIsolatedAndScopesAreDiscoveredWithoutPayloads(){
  ready();var f1=fx();var f2=fx();var s1=new Rec();var s2=new Rec();
  var r1=relay(f1,Map.of("c1",s1),5,60,0,0);var r2=relay(f2,Map.of("c1",s2),5,60,0,0);
  consumer(f1,r1,"c1","m19.invoice.issued");consumer(f2,r2,"c1","m19.invoice.issued");
  f1.issuedInvoice();f2.issuedInvoice();f2.issuedInvoice();
  List<Scope> found=r1.scopes(500);
  assertTrue(found.contains(scope(f1))&&found.contains(scope(f2)));
  r1.runScope(scope(f1),"w");
  assertEquals(1,s1.seen.size());assertEquals(0,s2.seen.size());
  s1.seen.forEach(e->assertEquals(f1.fac,e.facility()));
  r2.runScope(scope(f2),"w");   // f2's consumer config is read under f2's own scope
  assertEquals(2,s2.seen.size());
  // a consumer of one facility cannot see the other's deliveries or config
  assertEquals(0,r1.deliveries(f1.maker,"DELIVERED").stream().filter(m->!m.get("consumerId").equals("c1")).count());
  assertEquals(1,r1.deliveries(f1.maker,"DELIVERED").size());assertEquals(2,r2.deliveries(f2.maker,"DELIVERED").size());
  // a scope with no pending work disappears from discovery
  assertFalse(r1.scopes(500).contains(scope(f1)));
  // retired consumers receive nothing new
  r1.retireConsumer(f1.c(f1.maker),"c1");
  f1.issuedInvoice();
  assertEquals(0,r1.runScope(scope(f1),"w").fannedOut());
  assertFalse(r1.scopes(500).contains(scope(f1)));
 }

 @Test void concurrentWorkersNeverDeliverTheSameAttemptTwice(){
  ready();var f=fx();var rec=new Rec();var r=relay(f,Map.of("c1",rec),5,60,0,0);
  consumer(f,r,"c1","m19.invoice.issued");
  for(int i=0;i<12;i++)f.issuedInvoice();
  r.fanOut(scope(f));
  ExecutorService pool=Executors.newFixedThreadPool(4);
  List<Future<?>> fs=new ArrayList<>();
  for(int w=0;w<4;w++){String owner="w"+w;fs.add(pool.submit(()->{for(int i=0;i<6;i++)r.runScope(scope(f),owner);}));}
  for(Future<?> x:fs)assertDoesNotThrow(()->x.get(60,TimeUnit.SECONDS));
  pool.shutdown();
  assertEquals(12,rec.distinctEvents());assertEquals(12,rec.seen.size(),"no failures, so exactly one attempt per delivery");
  assertEquals(12,outbox(f,true));
 }

 @Test void signedHttpsDeliveryCarriesTheIdempotencyKeyAndFailsClosedWithoutASecret(){
  ready();var f=fx();
  List<Map<String,String>> got=new CopyOnWriteArrayList<>();
  AtomicInteger status=new AtomicInteger(200);
  Map<String,String> env=new HashMap<>(Map.of("MEDICURIA_M19_RELAY_SECRET_TEST","s3cret-test-only"));
  try{
   HttpServer srv=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
   srv.createContext("/hook",ex->{
    byte[] body=ex.getRequestBody().readAllBytes();
    Map<String,String> h=new HashMap<>();
    ex.getRequestHeaders().forEach((k,v)->h.put(k.toLowerCase(),v.getFirst()));h.put("body",new String(body,StandardCharsets.UTF_8));got.add(h);
    ex.sendResponseHeaders(status.get(),-1);ex.close();
   });
   srv.start();
   try{
    var r=new RelayService(f.core,new StaticListableBeanFactory(),new HttpsEventSink(env::get,Duration.ofSeconds(5)),3,60,0,0,50);
    String url="http://127.0.0.1:"+srv.getAddress().getPort()+"/hook";
    r.createConsumer(f.c(f.maker),f.m("consumerId","hook","kind","HTTPS","endpointUrl",url,"secretEnv","MEDICURIA_M19_RELAY_SECRET_TEST","eventPrefixes",List.of("m19.invoice.issued")));
    r.approveConsumer(f.c(f.approver),"hook");
    f.issuedInvoice();
    // 1) server error -> retried, not published
    status.set(503);
    assertEquals(1,r.runScope(scope(f),"w").retried());
    host.admin().update("UPDATE medicuria_operations.m19_relay_deliveries SET next_attempt_at=clock_timestamp() WHERE facility_id=?",f.fac);
    // 2) success, signed
    status.set(204);
    assertEquals(1,r.runScope(scope(f),"w").delivered());
    assertEquals(2,got.size());
    Map<String,String> h=got.get(1);
    UUID ev=host.admin().queryForObject("SELECT event_id FROM medicuria_operations.m19_relay_deliveries WHERE facility_id=?",UUID.class,f.fac);
    assertEquals(ev.toString(),h.get("idempotency-key"));assertEquals(ev.toString(),h.get("x-m19-event-id"));assertEquals("m19.invoice.issued",h.get("x-m19-event-type"));
    assertEquals("2",h.get("x-m19-fence"));assertEquals("2",h.get("x-m19-attempt"));
    Mac mac=Mac.getInstance("HmacSHA256");mac.init(new SecretKeySpec("s3cret-test-only".getBytes(StandardCharsets.UTF_8),"HmacSHA256"));
    assertEquals("sha256="+HexFormat.of().formatHex(mac.doFinal(h.get("body").getBytes(StandardCharsets.UTF_8))),h.get("x-m19-signature"));
    assertEquals(1,outbox(f,true));
    // 3) a 4xx answer is permanent (dead letter), a missing secret sends nothing at all
    var f2=fx();var r2=new RelayService(f2.core,new StaticListableBeanFactory(),new HttpsEventSink(k->null,Duration.ofSeconds(5)),2,60,0,0,50);
    r2.createConsumer(f2.c(f2.maker),f2.m("consumerId","hook","kind","HTTPS","endpointUrl",url,"secretEnv","MEDICURIA_M19_RELAY_SECRET_TEST","eventPrefixes",List.of("m19.invoice.issued")));
    r2.approveConsumer(f2.c(f2.approver),"hook");f2.issuedInvoice();
    int before=got.size();
    assertEquals(1,r2.runScope(scope(f2),"w").retried());
    assertEquals("signing_secret_not_configured",host.admin().queryForObject("SELECT last_error FROM medicuria_operations.m19_relay_deliveries WHERE facility_id=?",String.class,f2.fac));
    assertEquals(before,got.size(),"nothing was sent without a signing secret");
    var f3=fx();var r3=new RelayService(f3.core,new StaticListableBeanFactory(),new HttpsEventSink(env::get,Duration.ofSeconds(5)),3,60,0,0,50);
    r3.createConsumer(f3.c(f3.maker),f3.m("consumerId","hook","kind","HTTPS","endpointUrl",url,"secretEnv","MEDICURIA_M19_RELAY_SECRET_TEST","eventPrefixes",List.of("m19.invoice.issued")));
    r3.approveConsumer(f3.c(f3.approver),"hook");f3.issuedInvoice();status.set(400);
    assertEquals(1,r3.runScope(scope(f3),"w").dead());
    // 4) an unreachable endpoint is a retry, not a lost event
    srv.stop(0);
    var f4=fx();var r4=new RelayService(f4.core,new StaticListableBeanFactory(),new HttpsEventSink(env::get,Duration.ofSeconds(2)),3,60,0,0,50);
    r4.createConsumer(f4.c(f4.maker),f4.m("consumerId","hook","kind","HTTPS","endpointUrl",url,"secretEnv","MEDICURIA_M19_RELAY_SECRET_TEST","eventPrefixes",List.of("m19.invoice.issued")));
    r4.approveConsumer(f4.c(f4.approver),"hook");f4.issuedInvoice();
    assertEquals(1,r4.runScope(scope(f4),"w").retried());assertEquals(0,outbox(f4,true));
   }finally{srv.stop(0);}
  }catch(java.io.IOException|java.security.GeneralSecurityException e){throw new AssertionError(e);}
 }

 @Test void eventsGoOnlyToListedHostsAndOnlyWithARelaySecret(){
  assertFalse(HttpsEventSink.reachable(java.net.URI.create("https://192.0.2.7/x"),null),"nobody is listed");
  assertFalse(HttpsEventSink.reachable(java.net.URI.create("https://192.0.2.8/x"),"192.0.2.7"));
  assertTrue(HttpsEventSink.reachable(java.net.URI.create("https://192.0.2.7/x")," 192.0.2.7 , accounts.hospital.example"));
  assertFalse(HttpsEventSink.reachable(java.net.URI.create("https://127.0.0.1/x"),"127.0.0.1"));
  assertFalse(HttpsEventSink.reachable(java.net.URI.create("https://a:b@192.0.2.7/x"),"192.0.2.7"));
  assertFalse(HttpsEventSink.reachable(java.net.URI.create("http://192.0.2.7/x"),"192.0.2.7"));
  ready();var f=fx();
  code("invalid_secretEnv",()->relay(f,Map.of(),3,60,0,0).createConsumer(f.c(f.maker),f.m("consumerId","x","kind","HTTPS","endpointUrl","https://example.com/hook","secretEnv","OTHER_VALUE","eventPrefixes",List.of("m19."))));
 }

 @Test void insecureOrIncompleteHttpsConsumersAreRefusedByTheDatabase(){
  ready();var f=fx();var r=relay(f,Map.of(),3,60,0,0);
  code("invalid_endpointUrl",()->r.createConsumer(f.c(f.maker),f.m("consumerId","x","kind","HTTPS","endpointUrl","http://example.com/hook","secretEnv","MEDICURIA_M19_RELAY_SECRET_S","eventPrefixes",List.of("m19."))));
  code("invalid_kind",()->r.createConsumer(f.c(f.maker),f.m("consumerId","x","kind","FTP","eventPrefixes",List.of("m19."))));
  code("endpoint_not_allowed",()->r.createConsumer(f.c(f.maker),f.m("consumerId","x","kind","INPROCESS","endpointUrl","https://example.com","eventPrefixes",List.of("m19."))));
  assertEquals(0,f.count("m19_relay_consumers"));
 }
}
