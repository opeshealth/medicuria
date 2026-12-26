package org.medicuria.observation;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;
import java.util.function.Function;
import org.junit.jupiter.api.Test;
import org.medicuria.longitudinal.ClinicalCaseCore;
import org.medicuria.longitudinal.ClinicalCaseCore.*;
import org.medicuria.longitudinal.LongitudinalAuthenticatedGateway;
import org.medicuria.observation.ObservationAdmissionGuard.Outcome;
import org.medicuria.observation.ObservationPorts.*;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedClinicalAccessEvidence;
import static org.junit.jupiter.api.Assertions.*;

/** M06 admission guard and gateway wiring. In-memory, synthetic, no database: proves fail-closed behaviour and that no threshold is invented. */
final class ObservationAdmissionTest {
 static final Instant NOW=Instant.parse("2026-11-08T10:00:00Z");
 static final UUID TENANT=UUID.randomUUID(),FACILITY=UUID.randomUUID(),PATIENT=UUID.randomUUID(),ENC=UUID.randomUUID(),A=UUID.randomUUID(),B=UUID.randomUUID();
 static final Set<String> CAPS=Set.of("encounter.write","observation.write","observation.read","observation.verify");

 private static Map<String,String> capture(String id,String code,String unit,String value,String measuredAt){
  return Map.of("observationId",id,"code",code,"unit",unit,"value",value,"measuredAt",measuredAt);
 }
 private static ActivePolicy policy(PolicyKind k,String lo,String hi,Integer age,Integer skew){
  return new ActivePolicy(UUID.randomUUID(),k,"c","u",1,lo==null?null:new BigDecimal(lo),hi==null?null:new BigDecimal(hi),age,skew);
 }
 private static ObservationAdmissionGuard withPolicies(ActivePolicy... p){return new ObservationAdmissionGuard(null,(t,f,c,u)->List.of(p),null);}
 private static ObservationAdmissionGuard.Decision eval(ObservationAdmissionGuard g,String op,Map<String,String> in){return g.evaluate(TENANT,FACILITY,op,in,NOW);}

 // ------------------------------------------------------------------------------------------------ guard
 @Test void unconfiguredGuardAdmitsEverythingExactlyAsBefore(){
  var g=ObservationAdmissionGuard.unconfigured();
  assertEquals(Outcome.ADMIT,eval(g,"observation.capture_numeric",capture("o","banana-code","banana","999999","2020-01-01T00:00:00Z")).outcome(),
   "no terminology source and no policy: nothing is refused, flagged or invented");
  assertEquals(Outcome.ADMIT,eval(g,"observation.attach_device",Map.of("observationId","o","device","anything")).outcome());
  assertEquals(Outcome.ADMIT,eval(g,"observation.verify",Map.of("observationId","o")).outcome());
 }
 @Test void configuredTerminologyRefusesUnknownCodeAndUnitAndAdmitsUninterpretedWhenUnavailable(){
  TerminologySource src=new TerminologySource(){
   public Lookup code(String c){return c.equals("known-code")?Lookup.KNOWN:Lookup.UNKNOWN;}
   public Lookup unit(String u){return u.equals("known-unit")?Lookup.KNOWN:Lookup.UNKNOWN;}
  };
  var g=new ObservationAdmissionGuard(src,null,null);
  assertEquals(Outcome.ADMIT,eval(g,"observation.capture_numeric",capture("o","known-code","known-unit","1","2026-11-08T09:59:00Z")).outcome());
  var badCode=eval(g,"observation.capture_numeric",capture("o","other","known-unit","1","2026-11-08T09:59:00Z"));
  assertEquals(Outcome.REJECT,badCode.outcome());assertEquals("UNKNOWN_CODE",badCode.reasonCode());
  assertEquals("UNKNOWN_UNIT",eval(g,"observation.capture_text",capture("o","known-code","banana","x","2026-11-08T09:59:00Z")).reasonCode());
  assertEquals("UNKNOWN_CODE",eval(g,"observation.capture_correction",capture("o","other","known-unit","1","2026-11-08T09:59:00Z")).reasonCode());
  TerminologySource down=new TerminologySource(){
   public Lookup code(String c){throw new SourceUnavailableException("terminology");}
   public Lookup unit(String u){throw new SourceUnavailableException("terminology");}
  };
  var failed=eval(new ObservationAdmissionGuard(down,null,null),"observation.capture_numeric",capture("o","known-code","known-unit","1","2026-11-08T09:59:00Z"));
  assertEquals(Outcome.ADMIT,failed.outcome());assertEquals("UNAVAILABLE",failed.interpretation());assertEquals("TERMINOLOGY_UNAVAILABLE",failed.unavailable());
  // a reviewed local limit still applies, and a value inside it is still not called interpreted
  var limited=new ObservationAdmissionGuard(down,(t,f,c,u)->List.of(policy(PolicyKind.CRITICAL,null,"20",null,null)),null);
  var breach=eval(limited,"observation.capture_numeric",capture("o","c","u","21","2026-11-08T09:59:00Z"));
  assertEquals(Outcome.ADMIT_AND_ESCALATE,breach.outcome());assertEquals("CRITICAL_HIGH",breach.interpretation());assertEquals("TERMINOLOGY_UNAVAILABLE",breach.unavailable());
  assertEquals("UNAVAILABLE",eval(limited,"observation.capture_numeric",capture("o","c","u","19","2026-11-08T09:59:00Z")).interpretation());
 }
 @Test void stalenessAndFutureDatingQuarantineOnlyAgainstAReviewedPolicy(){
  var g=withPolicies(policy(PolicyKind.STALENESS,null,null,3600,60));
  assertEquals(Outcome.ADMIT,eval(g,"observation.capture_numeric",capture("o","c","u","1","2026-11-08T09:30:00Z")).outcome());
  var stale=eval(g,"observation.capture_numeric",capture("o","c","u","1","2026-11-08T08:59:59Z"));
  assertEquals(Outcome.QUARANTINE,stale.outcome());assertEquals("STALE_MEASUREMENT",stale.reasonCode());
  var future=eval(g,"observation.capture_text",capture("o","c","u","x","2026-11-08T10:01:01Z"));
  assertEquals(Outcome.QUARANTINE,future.outcome());assertEquals("FUTURE_DATED_MEASUREMENT",future.reasonCode());
  assertEquals(Outcome.ADMIT,eval(withPolicies(),"observation.capture_numeric",capture("o","c","u","1","1999-01-01T00:00:00Z")).outcome(),"no policy: an old value is not judged");
 }
 @Test void plausibilityQuarantinesAndCriticalEscalatesButReferenceRangeNeverActs(){
  var plausible=policy(PolicyKind.PLAUSIBILITY,"0","1000",null,null);
  var critical=policy(PolicyKind.CRITICAL,"10","20",null,null);
  var range=policy(PolicyKind.REFERENCE_RANGE,"12","18",null,null);
  var g=withPolicies(plausible,critical,range);
  var implausible=eval(g,"observation.capture_numeric",capture("o","c","u","1000.5","2026-11-08T09:59:00Z"));
  assertEquals(Outcome.QUARANTINE,implausible.outcome());assertEquals("IMPLAUSIBLE_VALUE",implausible.reasonCode());assertSame(plausible,implausible.policy());
  var low=eval(g,"observation.capture_numeric",capture("o","c","u","9.9","2026-11-08T09:59:00Z"));
  assertEquals(Outcome.ADMIT_AND_ESCALATE,low.outcome());assertEquals("LOW",low.direction());assertSame(critical,low.policy());
  assertEquals("HIGH",eval(g,"observation.capture_numeric",capture("o","c","u","20.1","2026-11-08T09:59:00Z")).direction());
  assertEquals(Outcome.ADMIT,eval(g,"observation.capture_numeric",capture("o","c","u","11","2026-11-08T09:59:00Z")).outcome(),"outside the reference range only: recorded, never flagged or diagnosed");
  assertEquals(Outcome.ADMIT,eval(g,"observation.capture_numeric",capture("o","c","u","10","2026-11-08T09:59:00Z")).outcome(),"bounds are inclusive");
  assertEquals(Outcome.ADMIT,eval(g,"observation.capture_text",capture("o","c","u","anything","2026-11-08T09:59:00Z")).outcome(),"bounds apply to numeric measurements only");
  assertEquals(Outcome.ADMIT,eval(g,"observation.capture_numeric",capture("o","c","u","not-a-number","2026-11-08T09:59:00Z")).outcome(),"the aggregate refuses malformed numerics itself");
 }
 @Test void aReviewedReleaseSkipsTheQuarantineHoldsButKeepsTerminologyAndCriticalHandling(){
  var plausible=policy(PolicyKind.PLAUSIBILITY,"0","1000",null,null);
  var stale=policy(PolicyKind.STALENESS,null,null,60,0);
  var critical=policy(PolicyKind.CRITICAL,null,"20",null,null);
  var g=withPolicies(plausible,stale,critical);
  var in=capture("o","c","u","1500","2026-11-08T08:00:00Z");
  assertEquals(Outcome.QUARANTINE,g.evaluate(TENANT,FACILITY,"observation.capture_numeric",in,NOW,false).outcome(),"first pass: held");
  var released=g.evaluate(TENANT,FACILITY,"observation.capture_numeric",in,NOW,true);
  assertEquals(Outcome.ADMIT_AND_ESCALATE,released.outcome(),"released: the hold is not re-applied but a critical breach still escalates");
  assertEquals(Outcome.ADMIT,withPolicies(plausible,stale).evaluate(TENANT,FACILITY,"observation.capture_numeric",in,NOW,true).outcome());
  TerminologySource nothingKnown=new TerminologySource(){public Lookup code(String c){return Lookup.UNKNOWN;}public Lookup unit(String u){return Lookup.UNKNOWN;}};
  assertEquals("UNKNOWN_CODE",new ObservationAdmissionGuard(nothingKnown,null,null).evaluate(TENANT,FACILITY,"observation.capture_numeric",in,NOW,true).reasonCode(),"terminology is never bypassed");
  var down=new ObservationAdmissionGuard(null,(t,f,c,u)->{throw new SourceUnavailableException("policy store");},null);
  assertEquals("POLICY_UNAVAILABLE",down.evaluate(TENANT,FACILITY,"observation.capture_numeric",in,NOW,true).unavailable());
 }
 @Test void reenterReleasedOnlyAcceptsCapturesWithTheNormalWriteAuthority(){
  var store=new Store(scope);var rec=new Recorder();
  var gw=gateway(store,withPolicies(policy(PolicyKind.PLAUSIBILITY,"0","100",null,null)),rec);
  var in=capture(UUID.randomUUID().toString(),"c","u","101",NOW.minusSeconds(5).toString());
  var cmd=new Command(UUID.randomUUID(),store.current.revision,NOW);
  assertThrows(ObservationAdmissionGuard.Quarantined.class,()->gw.command(who(A),proof(A),scope,cmd,"observation.capture_numeric",in,NOW));
  assertEquals(0,store.current.observations.size());
  assertThrows(IllegalArgumentException.class,()->gw.reenterReleased(who(A),proof(A),scope,cmd,"observation.verify",Map.of("observationId",in.get("observationId")),NOW),"only captures re-enter");
  var noWrite=new TrustedAccessContext(TENANT,FACILITY,B,Set.of("observation.read"),Set.of(PATIENT));
  assertThrows(SecurityException.class,()->gw.reenterReleased(noWrite,proof(B),scope,cmd,"observation.capture_numeric",in,NOW),"observation.write is required in session and evidence");
  assertThrows(SecurityException.class,()->gw.reenterReleased(who(A),proof(A),scope,new Command(cmd.id(),cmd.expectedRevision(),NOW.plusSeconds(1)),"observation.capture_numeric",in,NOW),"client-supplied time is refused");
  var r=gw.reenterReleased(who(A),proof(A),scope,cmd,"observation.capture_numeric",in,NOW);
  assertFalse(r.replay());assertEquals(1,store.current.observations.size(),"recorded although the plausibility hold would apply to a fresh capture");
  var again=gw.reenterReleased(who(A),proof(A),scope,cmd,"observation.capture_numeric",in,NOW);
  assertTrue(again.replay());assertEquals(1,store.current.observations.size(),"same original command id replays, never duplicates");
 }
 @Test void aPolicyStoreFailureIsNeverReadAsNormal(){
  var g=new ObservationAdmissionGuard(null,(t,f,c,u)->{throw new SourceUnavailableException("policy store");},null);
  var d=eval(g,"observation.capture_numeric",capture("o","c","u","1","2026-11-08T09:59:00Z"));
  assertEquals(Outcome.ADMIT,d.outcome());assertEquals("UNAVAILABLE",d.interpretation());assertEquals("POLICY_UNAVAILABLE",d.unavailable());
  assertEquals("NOT_EVALUATED",eval(withPolicies(),"observation.capture_numeric",capture("o","c","u","1","2026-11-08T09:59:00Z")).interpretation());
  assertEquals("NO_CRITICAL_LIMIT_BREACHED",eval(withPolicies(policy(PolicyKind.CRITICAL,"0",null,null,null)),"observation.capture_numeric",capture("o","c","u","1","2026-11-08T09:59:00Z")).interpretation());
 }
 @Test void deviceReferencesAreCheckedAgainstTheRegistryWhenConfigured(){
  DeviceStatus[] status={DeviceStatus.REGISTERED_ACTIVE};boolean[] down={false};
  DeviceSourceRegistry reg=(t,f,d)->{if(down[0])throw new SourceUnavailableException("m36");return status[0];};
  var g=new ObservationAdmissionGuard(null,null,reg);var in=Map.of("observationId","o","device","dev-1");
  assertEquals(Outcome.ADMIT,eval(g,"observation.attach_device",in).outcome());
  status[0]=DeviceStatus.REVOKED;assertEquals("UNREGISTERED_DEVICE",eval(g,"observation.attach_device",in).reasonCode());
  status[0]=DeviceStatus.UNKNOWN;assertEquals(Outcome.REJECT,eval(g,"observation.attach_device",in).outcome());
  down[0]=true;assertEquals("DEVICE_REGISTRY_UNAVAILABLE",eval(g,"observation.attach_device",in).reasonCode());
 }

 // ------------------------------------------------------------------------------------------------ gateway wiring
 /** Minimal atomic in-memory store (test only). */
 static final class Store implements ClinicalCaseCore.Persistence {
  State current;
  Store(Scope s){current=new State(s);}
  @Override public synchronized <T> T transaction(Scope scope,Function<Tx,T> action){
   final State original=new State(current);final State[] written={null};
   Tx tx=new Tx(){
    public State loadLocked(){return new State(original);}
    public void saveAtomically(State next,Event e,Receipt r){written[0]=new State(next);}
   };
   T out=action.apply(tx);if(written[0]!=null)current=written[0];return out;
  }
 }
 static final class Recorder implements QuarantineSink,AlertSink {
  final List<QuarantineRequest> quarantined=new ArrayList<>();final List<ObservationAlert> notices=new ArrayList<>();boolean storeDown;
  public void quarantine(TrustedAccessContext a,QuarantineRequest r){quarantined.add(r);}
  public void record(java.sql.Connection c,TrustedAccessContext a,ObservationAlert n){if(storeDown)throw new SourceUnavailableException("alert store");notices.add(n);}
 }
 private static TrustedAccessContext who(UUID actor){return new TrustedAccessContext(TENANT,FACILITY,actor,CAPS,Set.of(PATIENT));}
 private static TrustedClinicalAccessEvidence proof(UUID actor){
  return new TrustedClinicalAccessEvidence(TENANT,FACILITY,actor,PATIENT,NOW.minusSeconds(60),NOW.plusSeconds(600),true,true,true,true,true,true,true,CAPS);
 }
 private final Scope scope=new Scope(TENANT,FACILITY,PATIENT,ENC);
 private Result send(LongitudinalAuthenticatedGateway gw,Store store,UUID actor,String op,Map<String,String> in){
  return gw.command(who(actor),proof(actor),scope,new Command(UUID.randomUUID(),store.current.revision,NOW),op,in,NOW);
 }
 private LongitudinalAuthenticatedGateway gateway(Store store,ObservationAdmissionGuard g,Recorder r){
  var gw=new LongitudinalAuthenticatedGateway(store,g,r,r);
  send(gw,store,A,"encounter.checkin",Map.of());send(gw,store,A,"encounter.activate",Map.of());return gw;
 }
 @Test void aQuarantinedMeasurementIsHeldOutsideTheCaseAndTheCommandIsRefused(){
  var store=new Store(scope);var rec=new Recorder();var gw=gateway(store,withPolicies(policy(PolicyKind.PLAUSIBILITY,"0","100",null,null)),rec);
  long before=store.current.revision;
  UUID id=UUID.randomUUID();
  var ex=assertThrows(ObservationAdmissionGuard.Quarantined.class,()->send(gw,store,A,"observation.capture_numeric",capture(id.toString(),"c","u","101",NOW.minusSeconds(5).toString())));
  assertEquals("IMPLAUSIBLE_VALUE",ex.decision().reasonCode());
  assertEquals(before,store.current.revision,"nothing was written to the case aggregate");
  assertTrue(store.current.observations.isEmpty());
  assertEquals(1,rec.quarantined.size());assertEquals("IMPLAUSIBLE_VALUE",rec.quarantined.get(0).reasonCode());assertEquals(PATIENT,rec.quarantined.get(0).patient());
  assertTrue(rec.notices.isEmpty(),"a quarantined value is not escalated");
  assertEquals(0,rec.quarantined.stream().filter(q->q.encounter()==null).count());
  // an in-bounds value is recorded normally
  send(gw,store,A,"observation.capture_numeric",capture(UUID.randomUUID().toString(),"c","u","100",NOW.minusSeconds(5).toString()));
  assertEquals(1,store.current.observations.size());
 }
 @Test void withoutASinkAQuarantineDecisionRefusesInstead(){
  var store=new Store(scope);var rec=new Recorder();
  var gw0=new LongitudinalAuthenticatedGateway(store,withPolicies(policy(PolicyKind.STALENESS,null,null,60,0)),null,rec);
  send(gw0,store,A,"encounter.checkin",Map.of());send(gw0,store,A,"encounter.activate",Map.of());
  var ex=assertThrows(ObservationAdmissionGuard.Refusal.class,()->send(gw0,store,A,"observation.capture_numeric",capture(UUID.randomUUID().toString(),"c","u","1","2026-11-08T08:00:00Z")));
  assertEquals("STALE_MEASUREMENT",ex.reason());assertTrue(store.current.observations.isEmpty());
 }
 @Test void aTerminologyRefusalLeavesNoTrace(){
  var store=new Store(scope);var rec=new Recorder();
  TerminologySource nothingKnown=new TerminologySource(){public Lookup code(String c){return Lookup.UNKNOWN;}public Lookup unit(String u){return Lookup.UNKNOWN;}};
  var gw=gateway(store,new ObservationAdmissionGuard(nothingKnown,null,null),rec);long before=store.current.revision;
  assertThrows(ObservationAdmissionGuard.Refusal.class,()->send(gw,store,A,"observation.capture_numeric",capture(UUID.randomUUID().toString(),"zz","banana","1",NOW.toString())));
  assertEquals(before,store.current.revision);assertTrue(rec.quarantined.isEmpty());
 }
 @Test void aCriticalResultAndItsAlertAreRecordedTogetherOrNotAtAll(){
  var store=new Store(scope);var rec=new Recorder();var crit=policy(PolicyKind.CRITICAL,"5",null,null,null);
  var gw=gateway(store,withPolicies(crit),rec);
  UUID id=UUID.randomUUID();rec.storeDown=true;
  assertThrows(SourceUnavailableException.class,()->send(gw,store,A,"observation.capture_numeric",capture(id.toString(),"c","u","4",NOW.minusSeconds(3).toString())));
  assertTrue(store.current.observations.isEmpty(),"the value never commits without its alert");
  rec.storeDown=false;
  send(gw,store,A,"observation.capture_numeric",capture(id.toString(),"c","u","4",NOW.minusSeconds(3).toString()));
  assertEquals(1,store.current.observations.size());assertEquals(1,rec.notices.size());
  var n=rec.notices.get(0);assertEquals("LOW",n.direction());assertEquals(PATIENT,n.patient());assertEquals(ENC,n.encounter());assertEquals(crit.policyId(),n.policyId());
  assertEquals(NOW,n.raisedAt());assertFalse(n.toString().contains("\"value\""),"the notice carries no measured value text");
  assertNull(n.recipient(),"nobody is responsible yet: the alert says so and the value is kept");assertEquals("CRITICAL_LOW",store.current.observations.get(id).metadata.get("system:interpretation"));
  // a value inside the limit raises none
  send(gw,store,A,"observation.capture_numeric",capture(UUID.randomUUID().toString(),"c","u","6",NOW.minusSeconds(3).toString()));
  assertEquals(1,rec.notices.size());
 }
 @Test void theDefaultGatewayStillAcceptsEverythingAndHasNoEscalationPath(){
  var store=new Store(scope);var gw=new LongitudinalAuthenticatedGateway(store);
  send(gw,store,A,"encounter.checkin",Map.of());send(gw,store,A,"encounter.activate",Map.of());
  send(gw,store,A,"observation.capture_numeric",capture(UUID.randomUUID().toString(),"anything","banana","1e9","2001-01-01T00:00:00Z"));
  assertEquals(1,store.current.observations.size());
 }
 @Test void anIdempotentReplayIsNotReJudgedByLaterPolicy(){
  var store=new Store(scope);var rec=new Recorder();
  boolean[] strict={false};
  PolicySource ps=(t,f,c,u)->strict[0]?List.of(policy(PolicyKind.STALENESS,null,null,60,0)):List.of();
  var gw=gateway(store,new ObservationAdmissionGuard(null,ps,null),rec);
  var cmd=new Command(UUID.randomUUID(),store.current.revision,NOW);var in=capture(UUID.randomUUID().toString(),"c","u","1",NOW.minusSeconds(3000).toString());
  var first=gw.command(who(A),proof(A),scope,cmd,"observation.capture_numeric",in,NOW);assertFalse(first.replay());
  strict[0]=true; // the same measurement would now be stale
  var again=gw.command(who(A),proof(A),scope,cmd,"observation.capture_numeric",in,NOW);
  assertTrue(again.replay());assertEquals(first.revision(),again.revision());assertTrue(rec.quarantined.isEmpty());
 }
 // ------------------------------------------------------------------------------------------------ one set of vital signs, one command
 /** The inputs of a set exactly as they arrive: through the decoder of the HTTP boundary. Each reading is code, value and optional context. */
 private static Map<String,String> set(UUID[] ids,String source,String... codeValue){
  var rows=new StringJoiner(",");
  for(int i=0;i<codeValue.length;i++){
   String[] x=codeValue[i].split("=");
   rows.add("{\"observationId\":\""+ids[i]+"\",\"kind\":\""+(x[0].equals("AVPU")?"categorical":"numeric")+"\",\"code\":\""+x[0]+"\",\"unit\":\"u\",\"value\":\""+x[1]+"\""
    +(x.length>2?",\"context\":\""+x[2]+"\"":"")+"}");
  }
  String json="{\"commandId\":\""+UUID.randomUUID()+"\",\"expectedRevision\":0,\"operation\":\"observation.capture_vitals\",\"inputs\":{\"measuredAt\":\""+NOW.minusSeconds(5)
   +"\",\"source\":\""+source+"\",\"readings\":["+rows+"]}}";
  return org.medicuria.longitudinal.LongitudinalStrictJson.decode(json.getBytes(java.nio.charset.StandardCharsets.UTF_8)).inputs();
 }
 private static UUID[] ids(int n){var out=new UUID[n];for(int i=0;i<n;i++)out[i]=UUID.randomUUID();return out;}
 private static final String VITALS="observation.capture_vitals";

 @Test void aSetOfVitalSignsIsOneStepOfTheRecordAndARepeatStoresNothingTwice(){
  var store=new Store(scope);var rec=new Recorder();var gw=gateway(store,withPolicies(),rec);
  long before=store.current.revision;int events=store.current.events.size();var ids=ids(3);
  var in=set(ids,"MANUAL_ENTRY:NEWS2=2","PULSE=80=sitting","TEMP=37.2","AVPU=A");
  var cmd=new Command(UUID.randomUUID(),before,NOW);
  var first=gw.command(who(A),proof(A),scope,cmd,VITALS,in,NOW);
  assertEquals(before+1,first.revision());assertEquals(events+1,store.current.events.size(),"one press, one event");
  assertEquals(3,store.current.observations.size());
  for(UUID id:ids){
   var o=store.current.observations.get(id);
   assertEquals(Observation.Status.PENDING,o.status,"waits for verification, as after the single steps");
   assertEquals("MANUAL_ENTRY:NEWS2=2",o.metadata.get("evidence-source"));assertEquals("NOT_EVALUATED",o.metadata.get("system:interpretation"));
  }
  assertEquals("sitting",store.current.observations.get(ids[0]).context);assertEquals("categorical",store.current.observations.get(ids[2]).kind);
  var again=gw.command(who(A),proof(A),scope,cmd,VITALS,in,NOW);
  assertTrue(again.replay());assertEquals(first.revision(),again.revision());assertEquals(3,store.current.observations.size());
  assertTrue(ClinicalCaseCore.auditValid(store.current));
 }
 @Test void aRefusedReadingRefusesTheWholeSet(){
  var store=new Store(scope);var rec=new Recorder();var gw=gateway(store,withPolicies(),rec);long before=store.current.revision;
  assertThrows(IllegalArgumentException.class,()->send(gw,store,A,VITALS,set(ids(2),"MANUAL_ENTRY","PULSE=80","TEMP=warm")));
  var one=UUID.randomUUID();
  assertThrows(IllegalArgumentException.class,()->send(gw,store,A,VITALS,set(new UUID[]{one,one},"MANUAL_ENTRY","PULSE=80","TEMP=37")),"one id, two readings");
  assertThrows(IllegalArgumentException.class,()->send(gw,store,A,VITALS,set(ids(1),"DEVICE_VERIFIED","PULSE=80")),"a device claim needs its own proof");
  assertThrows(IllegalArgumentException.class,()->set(ids(21),"MANUAL_ENTRY",Collections.nCopies(21,"PULSE=80").toArray(String[]::new)),"a set is bounded");
  assertThrows(IllegalArgumentException.class,()->set(ids(1),"MANUAL_ENTRY","PULSE=80=a\\u001fb"),"the separators cannot be written by a client");
  var noWrite=new TrustedAccessContext(TENANT,FACILITY,B,Set.of("observation.read"),Set.of(PATIENT));
  assertThrows(SecurityException.class,()->gw.command(noWrite,proof(B),scope,new Command(UUID.randomUUID(),before,NOW),VITALS,set(ids(1),"MANUAL_ENTRY","PULSE=80"),NOW));
  assertEquals(before,store.current.revision);assertTrue(store.current.observations.isEmpty());
 }
 @Test void heldReadingsAreNamedAndNothingOfTheSetIsRecorded(){
  var store=new Store(scope);var rec=new Recorder();var gw=gateway(store,withPolicies(policy(PolicyKind.PLAUSIBILITY,"0","100",null,null)),rec);
  long before=store.current.revision;var ids=ids(3);var in=set(ids,"MANUAL_ENTRY","PULSE=80","TEMP=370","RATE=16");
  var cmd=new Command(UUID.randomUUID(),before,NOW);
  var held=assertThrows(ObservationAdmissionGuard.SetHeld.class,()->gw.command(who(A),proof(A),scope,cmd,VITALS,in,NOW));
  assertEquals(List.of(ids[1]),held.observations());assertTrue(held.problem().contains("\"observation_set_held\"")&&held.problem().contains(ids[1].toString()));
  assertEquals(before,store.current.revision);assertTrue(store.current.observations.isEmpty());
  var q=rec.quarantined.getFirst();
  assertEquals(1,rec.quarantined.size());assertEquals("observation.capture_numeric",q.operation());assertEquals("370",q.inputs().get("value"));assertEquals("IMPLAUSIBLE_VALUE",q.reasonCode());
  // the same request after a lost answer: the held reading keeps its command, so the store keeps one row
  assertThrows(ObservationAdmissionGuard.SetHeld.class,()->gw.command(who(A),proof(A),scope,cmd,VITALS,in,NOW));
  assertEquals(q.commandId(),rec.quarantined.get(1).commandId());assertEquals(q.inputs(),rec.quarantined.get(1).inputs());
  // the reviewed item goes back in like any single reading
  gw.reenterReleased(who(A),proof(A),scope,new Command(q.commandId(),before,NOW),q.operation(),q.inputs(),NOW);
  assertEquals(1,store.current.observations.size());
 }
 @Test void everyCriticalReadingOfASetRaisesItsAlertInTheSameStep(){
  var store=new Store(scope);var rec=new Recorder();var gw=gateway(store,withPolicies(policy(PolicyKind.CRITICAL,"40","130",null,null)),rec);
  var ids=ids(3);long before=store.current.revision;rec.storeDown=true;
  assertThrows(SourceUnavailableException.class,()->send(gw,store,A,VITALS,set(ids,"MANUAL_ENTRY","PULSE=30","TEMP=80","RATE=180")));
  assertEquals(before,store.current.revision,"no value without its alert");
  rec.storeDown=false;send(gw,store,A,VITALS,set(ids,"MANUAL_ENTRY","PULSE=30","TEMP=80","RATE=180"));
  assertEquals(List.of("LOW","HIGH"),rec.notices.stream().map(ObservationAlert::direction).toList());
  assertEquals(List.of(ids[0],ids[2]),rec.notices.stream().map(ObservationAlert::observation).toList());
  assertEquals("CRITICAL_LOW",store.current.observations.get(ids[0]).metadata.get("system:interpretation"));
  assertEquals("NO_CRITICAL_LIMIT_BREACHED",store.current.observations.get(ids[1]).metadata.get("system:interpretation"));
 }
}
