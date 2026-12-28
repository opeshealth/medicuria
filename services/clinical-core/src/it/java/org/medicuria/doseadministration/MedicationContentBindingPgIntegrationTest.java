package org.medicuria.doseadministration;

import java.math.BigDecimal;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.medicuria.allergy.*;
import org.medicuria.allergy.AllergyModel.*;
import org.medicuria.doseadministration.DoseAdministrationModel.*;
import org.medicuria.doseadministration.DoseAdministrationPorts.*;
import org.medicuria.medication.*;
import org.medicuria.medication.MedicationModel.*;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.doseadministration.DoseAdministrationPgFixture.*;
import static org.medicuria.safety.SafetyPgFixture.*;

/**
 * M08 and M09 over the real M30 and M36 adapters, on REAL PostgreSQL 18.6 as the restricted NOBYPASSRLS runtime role. Only the two peers' HTTP responses are stand-ins (MedicationContentPeers).
 * Synthetic identifiers, numbers and urn:synthetic:* codes only. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 */
final class MedicationContentBindingPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static final Set<String> PRESCRIBER=Set.of("medication:facility","medication:read","medication:prescribe","medication:assess","medication:authorize","medication:override","medication:lifecycle","medication:config:propose","medication:config:approve","medication:dose:issue");
 private static final Set<String> PHARMACY=Set.of("medication:facility","medication:release:request","medication:release:consume","medication:release:confirm","medication:release:read","medication:read");
 private final DoseAdministrationPgFixture m=new DoseAdministrationPgFixture();
 private final SafetyPgFixture fx=m.fx;
 private final ModuleGate m08=new ModuleGate("M08",Map.of("MEDICURIA_M08_ENABLED","true","MEDICURIA_M08_AUTHORIZATION_REF",AUTH)::get);
 private final ModuleGate m07=new ModuleGate("M07",Map.of("MEDICURIA_M07_ENABLED","true","MEDICURIA_M07_AUTHORIZATION_REF",AUTH)::get);
 private final MedicationContentPeers peers=new MedicationContentPeers(fx.now);
 private final Clock clock=Clock.fixed(fx.now,ZoneOffset.UTC);
 private final M30Content content=new M30Content(peers,MedicationContentPeers.KEY,clock);
 private final M30MedicationContent binding=new M30MedicationContent(content);
 private final DoseAdministrationPorts ports=new DoseAdministrationPorts(new MedicationDoseOrderAdapter(m08),new M36BedsideVerification(peers,content,MedicationContentPeers.SCAN_CODE,Duration.ofSeconds(300),clock),new M30DoseContent(content));
 private final TrustedAccessContext prescriber=fx.who(PRESCRIBER),pharmacy=fx.who(PHARMACY);

 private static void refused(String code,Runnable r){assertEquals(code,assertThrows(SafetyRefused.class,r::run).code());}
 private MedicationJdbc orders(TrustedAccessContext a){return new MedicationJdbc(fx.scoped(a),m08,binding,binding);}
 private DoseAdministrationJdbc m09(TrustedAccessContext a){return new DoseAdministrationJdbc(fx.scoped(a),m.on,ports);}
 private static long rev(UUID p)throws SQLException{return count("SELECT safety_revision FROM patient_safety_state WHERE patient_id=?",p);}
 private void setup()throws Exception{
  fx.base();fx.activateM07Config(true);   // first: it activates its own input registry
  fx.activate(SafetyGovernedConfig.REGISTRY,SafetyJson.parseObject("{\"inputs\":["
   +"{\"inputId\":\""+INPUT+"\",\"sourceModule\":\"M07\",\"sourceField\":\"allergy.status\",\"affectsDecisions\":[\"SYNTHETIC_DECISION\"],\"freshnessRuleRef\":null,\"asyncAllowed\":false},"
   +"{\"inputId\":\"medication.active_orders\",\"sourceModule\":\"M08\",\"sourceField\":\"medication.status\",\"affectsDecisions\":[\"SYNTHETIC_DECISION\"],\"freshnessRuleRef\":null,\"asyncAllowed\":false}]}"));
  m.activatePolicy(policyJson(true,DOWNTIME).replace(FLAG,MedicationDoses.HIGH_ALERT_FLAG));
  config(MedicationConfig.RELEASE_POLICY,"{\"ticketTtlSeconds\":600}");
  rulesBoundTo(MedicationContentPeers.KEY);
 }
 private void config(String kind,String payload)throws Exception{
  var maker=fx.who(PRESCRIBER);var checker=fx.who(PRESCRIBER);
  int v=fx.inTx(maker,c->MedicationConfig.propose(c,maker,kind,SafetyJson.parseObject(payload),"SYNTHETIC-EVIDENCE-0001",AUTH,fx.now));
  fx.inTx(checker,c->{MedicationConfig.approve(c,checker,kind,v,fx.now);return null;});
 }
 private void rulesBoundTo(String key)throws Exception{config(MedicationConfig.RULE_PACKAGE,"{\"requiredInputIds\":[\""+INPUT+"\"],\"rules\":[{\"m30PackageKey\":\""+key+"\"}],\"overrideReasonCodes\":[\"SYNTH_OVERRIDE\"]}");}
 private UUID assessed()throws Exception{UUID p=fx.patient();m.assess(p);return p;}
 private OrderInput input(UUID p,String dose,String route,String priority){
  return new OrderInput(p,UUID.randomUUID(),peers.entry,1,priority,new Quantity(new BigDecimal(dose),UNITS,"U1"),new Coding(ROUTES,route),new Coding("urn:synthetic:frequencies","F1"),false,null,new Quantity(new BigDecimal("10"),UNITS,"U1"),null,"Synthetic indication",null);
 }
 private UUID draft(UUID p,String dose,String route,String priority){return UUID.fromString((String)orders(prescriber).draft(prescriber,UUID.randomUUID(),input(p,dose,route,priority),fx.now).get("orderId"));}
 private UUID draft(UUID p){return draft(p,"7","R1","routine");}
 private Map<String,Object> authorize(UUID order,UUID p,String override)throws SQLException{return orders(prescriber).authorize(prescriber,UUID.randomUUID(),order,1,rev(p),override,"SCREENING_NOT_CONFIGURED",null,allergiesRead(p),fx.now);}
 /** What a prescriber who read the patient's allergies sends: nothing when none is recorded. */
 private String allergiesRead(UUID p){var m=orders(prescriber).allergyCheck(prescriber,p);return (String)m.get("allergyListDigest");}
 private record Dose(UUID order,int version,UUID patient,UUID dose){}
 @SuppressWarnings("unchecked") private Dose dose()throws Exception{
  UUID p=assessed(),o=draft(p);int v=((Long)authorize(o,p,null).get("version")).intValue();
  var issued=new MedicationDoses(fx.scoped(prescriber),m08).issue(prescriber,UUID.randomUUID(),o,v,List.of(fx.now),fx.now);
  return new Dose(o,v,p,UUID.fromString((String)((Map<String,Object>)((List<Object>)issued.get("doses")).get(0)).get("doseId")));
 }
 private CheckInput check(Dose d,String scan){return new CheckInput(d.dose(),d.patient(),d.version(),"SYNTHETIC_SCAN",scan,new Coded(MedicationDoseOrderAdapter.FORMULARY_SYSTEM,peers.entry.toString()),DOSE,UNIT,ROUTE);}
 private AdministerInput give(Dose d,DoseAdministrationJdbc.CheckResult ck){return new AdministerInput(d.dose(),d.patient(),ck.checkId(),d.version(),ck.safetyRevision(),new Coded(MedicationDoseOrderAdapter.FORMULARY_SYSTEM,peers.entry.toString()),DOSE,UNIT,ROUTE,SITE,fx.now,null,"REALTIME",null,null);}
 private String goodScan(Dose d){return peers.scan(d.patient(),MedicationContentPeers.GTIN,fx.now);}
 private static long records(UUID d)throws SQLException{return count("SELECT count(*) FROM medication_dose_records WHERE dose_id=?",d);}

 // ---------------------------------------------------------------- M08
 @Test @SuppressWarnings("unchecked") void authorizedOrderPinsItsContentAndReachesThePharmacy()throws Exception{
  ready();setup();UUID p=assessed(),o=draft(p);
  assertEquals("PASS",orders(prescriber).requestAssessment(prescriber,UUID.randomUUID(),o,1,fx.now).get("outcome"));
  UUID command=UUID.randomUUID();long basis=rev(p);
  var z=orders(prescriber).authorize(prescriber,command,o,1,basis,null,"SCREENING_NOT_CONFIGURED",null,allergiesRead(p),fx.now);
  var pins=(List<Map<String,Object>>)orders(prescriber).detail(new TrustedAccessContext(fx.tenant,fx.fac,prescriber.actorId(),PRESCRIBER,Set.of(p)),o).get("contentPins");
  assertEquals(4,pins.size(),"the assessment and the authorization each pin the package and the formulary entry");
  var used=pins.stream().filter(x->z.get("assessmentId").equals(x.get("assessmentId"))&&"RULE_PACKAGE".equals(x.get("subjectType"))).findFirst().orElseThrow();
  assertEquals(peers.packageActivation.toString(),used.get("activationId"));assertEquals(MedicationContentPeers.hash(peers.definition),used.get("definitionHash"));
  // a lost response: M30 is down when the caller retries, and the first answer still comes back
  peers.down=true;
  assertEquals(true,orders(prescriber).authorize(prescriber,command,o,1,basis,null,"SCREENING_NOT_CONFIGURED",null,allergiesRead(p),fx.now).get("replay"));
  peers.down=false;
  var release=new MedicationRelease(fx.scoped(pharmacy),m08);UUID dispense=UUID.randomUUID();int v=((Long)z.get("version")).intValue();
  orders(pharmacy).reviewInteractions(pharmacy,UUID.randomUUID(),o,v,"SCREENING_NOT_CONFIGURED",null,fx.now);   // pharmacy interaction review before release (no approved interaction list here)
  var t=release.issue(pharmacy,UUID.randomUUID(),o,dispense,v,p,"a".repeat(64),new Quantity(new BigDecimal("10"),UNITS,"U1"),fx.now);
  release.consume(pharmacy,UUID.randomUUID(),UUID.fromString((String)t.get("ticketId")),dispense,v,"a".repeat(64),fx.now);
  assertEquals(1L,count("SELECT count(*) FROM medication_release_decisions d JOIN medication_release_tickets k ON k.ticket_id=d.ticket_id WHERE k.order_id=? AND d.decision='AUTHORIZED_FOR_HANDOVER'",o));
  // stopping the order reaches the consumed release as an open stop
  orders(prescriber).transition(prescriber,UUID.randomUUID(),o,v,"HOLD","SYNTH_HOLD",fx.now,fx.now);
  assertEquals(1L,count("SELECT count(*) FROM medication_release_stops WHERE order_id=?",o));
 }
 @Test void everyWithdrawnUnreviewedOrUnreachablePackageRefusesAndLeavesTheDraft()throws Exception{
  ready();setup();UUID p=assessed(),o=draft(p);
  peers.entryStatus="WITHDRAWN";refused("formulary_entry_not_active",()->call(()->authorize(o,p,null)));refused("formulary_entry_not_active",()->draft(p));peers.entryStatus="APPROVED";
  peers.packageStatus="REVOKED";refused("rule_evaluator_unconfigured",()->call(()->authorize(o,p,null)));refused("rule_package_unconfigured",()->draft(p));peers.packageStatus="APPROVED";
  peers.approvalExpires=fx.now;refused("rule_evaluator_unconfigured",()->call(()->authorize(o,p,null)));peers.approvalExpires=fx.now.plusSeconds(86400);
  peers.hashOverride="b".repeat(64);refused("formulary_unavailable",()->call(()->authorize(o,p,null)));peers.hashOverride=null;
  peers.down=true;refused("formulary_unavailable",()->call(()->authorize(o,p,null)));peers.down=false;
  peers.flags="\"SYNTHETIC-OTHER\"";refused("formulary_entry_not_active",()->draft(p));peers.flags="\"NOT_HIGH_ALERT\"";
  rulesBoundTo("SYNTH-OTHER-PACKAGE");refused("rule_evaluator_unconfigured",()->call(()->authorize(o,p,null)));
  assertEquals("DRAFT",str("SELECT status FROM medication_orders WHERE order_id=?",o));
  assertEquals(0L,count("SELECT count(*) FROM medication_safety_assessments WHERE order_id=?",o));
  rulesBoundTo(MedicationContentPeers.KEY);assertEquals("AUTHORIZED",authorize(o,p,null).get("status"),"the valid control");
 }
 @Test void missingAllergyStatusAndARevisionChangeBothStopAuthorization()throws Exception{
  ready();setup();UUID unknown=fx.patient(),u=draft(unknown);
  assertEquals("INPUTS_INCOMPLETE",orders(prescriber).requestAssessment(prescriber,UUID.randomUUID(),u,1,fx.now).get("outcome"));
  // Without the doctor's own confirmation that the allergies are not known, the signature stays refused.
  long unknownRevision=rev(unknown);
  refused("safety_inputs_incomplete",()->orders(prescriber).authorize(prescriber,UUID.randomUUID(),u,1,unknownRevision,null,"SCREENING_NOT_CONFIGURED",null,null,fx.now));
  UUID p=assessed(),o=draft(p);long seen=(Long)orders(prescriber).requestAssessment(prescriber,UUID.randomUUID(),o,1,fx.now).get("safetyRevision");
  var nurse=fx.who(M07_CAPS);
  new AllergyJdbc(fx.scoped(nurse),m07).record(nurse,UUID.randomUUID(),p,allergy("S1",null),fx.now);
  refused("stale_revision",()->orders(prescriber).authorize(prescriber,UUID.randomUUID(),o,1,seen,null,"SCREENING_NOT_CONFIGURED",null,allergiesRead(p),fx.now));
  refused("rule_rejected",()->call(()->authorize(o,p,null)));   // looked at again, the newly recorded substance is a hard stop of the reviewed package
  UUID q=assessed(),free=draft(q);
  new AllergyJdbc(fx.scoped(nurse),m07).record(nurse,UUID.randomUUID(),q,allergy(null,"free text substance"),fx.now);
  refused("review_required",()->call(()->authorize(free,q,null)));
  assertEquals("OVERRIDDEN",authorize(free,q,"SYNTH_OVERRIDE").get("outcome"));
 }
 /** A formulary entry written with a group of routes (the hospital's list says PARENTERAL): the prescriber says which one, and that one is stored. */
 @Test @SuppressWarnings("unchecked") void anEntryWrittenWithARouteGroupTakesTheRouteThePrescriberChose()throws Exception{
  ready();setup();UUID p=assessed();
  peers.definition=peers.definition.replace("\"rules\":[","\"routeGroups\":{\"G1\":[\"R1\",\"R2\"]},\"rules\":[");peers.entryRoute="G1";
  var offered=orders(prescriber).entryRoutes(prescriber,peers.entry,1);
  assertEquals("G1",offered.get("entryRoute"));
  assertEquals(List.of("R1","R2"),((List<Map<String,Object>>)offered.get("choices")).stream().map(x->x.get("code")).toList(),"both are offered and none is marked as chosen");
  UUID o=draft(p,"7","R2","routine");assertEquals("AUTHORIZED",authorize(o,p,null).get("status"));
  assertEquals("R2",str("SELECT route_code FROM medication_order_versions WHERE order_id=? ORDER BY version DESC LIMIT 1",o),"the route the prescriber chose, not the group");
  refused("invalid_order",()->draft(p,"7","G1","routine"));   // the name of a group does not say how to give the medicine
  peers.entryRoute="R1";UUID other=draft(p,"7","R2","routine");
  refused("rule_rejected",()->call(()->authorize(other,p,null)));   // an entry with one route still refuses any other
  peers.definition=peers.definition.replace("[\"R1\",\"R2\"]","[]");peers.entryRoute="G1";UUID broken=draft(p,"7","R1","routine");
  refused("rule_evaluator_unconfigured",()->call(()->authorize(broken,p,null)));   // a broken list never opens every route
 }
 /** An active allergy recorded without a substance code is read by the prescribing path itself (MedicationJdbc.patientFacts, not the allergy feed) and is never skipped: the evaluation carries UNCODED_ALLERGY_NOT_EVALUATED as a WARNING, so authorization needs a reviewed override. */
 @Test void anActiveUncodedAllergyIsReportedAndNeverSilentlySkipped()throws Exception{
  ready();setup();UUID q=assessed(),o=draft(q);
  var nurse=fx.who(M07_CAPS);
  new AllergyJdbc(fx.scoped(nurse),m07).record(nurse,UUID.randomUUID(),q,allergy(null,"free text substance"),fx.now);
  assertEquals("REVIEW_REQUIRED",orders(prescriber).requestAssessment(prescriber,UUID.randomUUID(),o,1,fx.now).get("outcome"));
  assertEquals(1L,count("SELECT count(*) FROM medication_safety_assessments s, jsonb_array_elements(s.findings) f WHERE s.order_id=? AND f->>'code'='UNCODED_ALLERGY_NOT_EVALUATED' AND f->>'severity'='WARNING'",o));
  refused("review_required",()->call(()->authorize(o,q,null)));
  assertEquals("OVERRIDDEN",authorize(o,q,"SYNTH_OVERRIDE").get("outcome"));
  assertEquals(1L,count("SELECT count(*) FROM medication_safety_assessments s, jsonb_array_elements(s.findings) f WHERE s.order_id=? AND s.override_reason_code='SYNTH_OVERRIDE' AND f->>'code'='UNCODED_ALLERGY_NOT_EVALUATED'",o));
 }
 private static Entry allergy(String code,String text){return new Entry("allergy",null,null,"confirmed","active",code==null?null:SUBSTANCES,code,null,code==null?null:"Synthetic "+code,text,List.of(),null,"PATIENT",null,null);}
 @Test void hardSoftAndUndecidableRulesAndUnlistedCodes()throws Exception{
  ready();setup();UUID p=assessed();
  UUID over=draft(p,"101","R1","routine"),route=draft(p,"7","R2","routine"),soft=draft(p,"7","R1","urgent"),unknown=draft(p,"7","R1","stat");
  refused("rule_rejected",()->call(()->authorize(over,p,null)));refused("rule_rejected",()->call(()->authorize(over,p,"SYNTH_OVERRIDE")));
  refused("rule_rejected",()->call(()->authorize(route,p,null)));
  refused("review_required",()->call(()->authorize(soft,p,null)));
  refused("override_not_permitted",()->call(()->authorize(unknown,p,"SYNTH_OVERRIDE")));
  assertEquals("OVERRIDDEN",authorize(soft,p,"SYNTH_OVERRIDE").get("outcome"));
  refused("invalid_order",()->draft(p,"7","R9","routine"));
 }
 @Test void aNewVersionAndARollbackAffectLaterDecisionsOnlyAndPinsCannotBeChanged()throws Exception{
  ready();setup();UUID p=assessed(),first=draft(p,"60","R1","routine");authorize(first,p,null);
  UUID v1=peers.packageActivation,v1Package=peers.packageId;String v1Definition=peers.definition;
  peers.activate(2,MedicationContentPeers.definition(50));UUID v2=peers.packageActivation;
  UUID second=draft(p,"60","R1","routine");refused("rule_rejected",()->call(()->authorize(second,p,null)));
  peers.activate(1,v1Definition);peers.packageId=v1Package;UUID repin=peers.packageActivation;
  authorize(second,p,null);
  String sql="SELECT count(*) FROM medication_content_pins k JOIN medication_safety_assessments s ON s.assessment_id=k.decision_id WHERE s.order_id=? AND k.subject_type='RULE_PACKAGE' AND k.activation_id=? AND k.subject_version=1 AND k.subject_id=?";
  assertEquals(1L,count(sql,first,v1,v1Package));assertEquals(1L,count(sql+" AND k.previous_activation_id=?",second,repin,v1Package,v2));
  assertThrows(SQLException.class,()->fx.inTx(prescriber,c->{exec(c,"UPDATE medication_content_pins SET subject_version=9");return null;}));
  assertThrows(SQLException.class,()->fx.inTx(prescriber,c->{ContentPin.record(c,prescriber,ContentPin.ASSESSMENT,UUID.randomUUID(),List.of(new ContentPin("FORMULARY","SYNTH",UUID.randomUUID(),1,UUID.randomUUID(),null,null)),fx.now,AUTH);return null;}));
  var elsewhere=fx.who(fx.tenant,UUID.randomUUID(),PRESCRIBER);
  assertEquals(0L,(long)fx.inTx(elsewhere,c->SafetySql.one(c,"SELECT count(*) FROM medication_content_pins",r->r.getLong(1)).orElseThrow()));
 }

 // ---------------------------------------------------------------- decision 17: an order is pinned to its formulary version
 @Test void aRoutineNewVersionChangesNothingForAnExistingOrder()throws Exception{
  ready();setup();var d=dose();var a=m.nurse();
  var next=peers.newer("\"NOT_HIGH_ALERT\"");
  assertEquals(0,((List<?>)review().get("held")).size());assertEquals("AUTHORIZED",str("SELECT status FROM medication_orders WHERE order_id=?",d.order()));
  var ck=m09(a).check(a,UUID.randomUUID(),check(d,goodScan(d)),fx.now);
  assertEquals("ADMINISTERED",m09(a).administer(a,UUID.randomUUID(),give(d,ck),fx.now).outcome());
  assertEquals(1L,count("SELECT count(*) FROM medication_content_pins WHERE decision_kind='DOSE_RECORD' AND decision_id=? AND subject_id=? AND subject_version=1 AND activation_id=?",d.dose(),peers.entry,peers.entryActivation));
  refused("formulary_entry_not_active",()->draft(d.patient()));   // a new order needs the version in force
  assertNotEquals(peers.entry,next.id());
 }
 private Map<String,Object> review(){return orders(prescriber).contentReview(prescriber,UUID.randomUUID(),fx.now);}
 @Test @SuppressWarnings("unchecked") void aRecallOrASeriousRestrictionHoldsTheOrderWithoutChangingIt()throws Exception{
  ready();setup();
  for(String[] x:List.of(new String[]{"FORMULARY_RECALL"},new String[]{"FORMULARY_SERIOUS_RESTRICTION"})){
   peers.later.clear();peers.entryStatus="APPROVED";
   var d=dose();var a=m.nurse();var ck=m09(a).check(a,UUID.randomUUID(),check(d,goodScan(d)),fx.now);
   String before=str("SELECT dose_value||'/'||formulary_version||'/'||route_code FROM medication_order_versions WHERE order_id=? AND version=(SELECT max(version) FROM medication_order_versions v WHERE v.order_id=medication_order_versions.order_id)",d.order());
   if(x[0].equals("FORMULARY_RECALL"))peers.entryStatus="WITHDRAWN";
   else{peers.newer("\"NOT_HIGH_ALERT\",\"REASSESS_EXISTING_ORDERS\"");peers.newer("\"NOT_HIGH_ALERT\"");}   // a later routine version does not clear it
   refused("medication_withdrawn",()->m09(a).administer(a,UUID.randomUUID(),give(d,ck),fx.now));   // at once, before anyone ran the review
   peers.down=true;var out=review();peers.down=false;
   assertEquals(0L,out.get("checked"));assertTrue((Long)out.get("notChecked")>=1,"no answer is never read as no recall");
   assertEquals("AUTHORIZED",str("SELECT status FROM medication_orders WHERE order_id=?",d.order()));
   out=review();
   var mine=((List<Map<String,Object>>)out.get("held")).stream().filter(h->d.order().toString().equals(h.get("orderId"))).findFirst().orElseThrow();
   assertEquals(x[0],mine.get("reasonCode"));
   assertEquals("HELD/"+x[0],str("SELECT o.status||'/'||v.reason_code FROM medication_orders o JOIN medication_order_versions v ON v.order_id=o.order_id AND v.version=o.current_version WHERE o.order_id=?",d.order()));
   assertEquals(before,str("SELECT dose_value||'/'||formulary_version||'/'||route_code FROM medication_order_versions WHERE order_id=? AND version=(SELECT max(version) FROM medication_order_versions v WHERE v.order_id=medication_order_versions.order_id)",d.order()));
   int v=(int)count("SELECT current_version FROM medication_orders WHERE order_id=?",d.order());
   refused("formulary_entry_not_active",()->orders(prescriber).requestAssessment(prescriber,UUID.randomUUID(),d.order(),v,fx.now));   // it cannot be resumed on the stopped version
   assertTrue(((List<Map<String,Object>>)review().get("held")).stream().noneMatch(h->d.order().toString().equals(h.get("orderId"))),"a second review holds nothing twice");
  }
  var reader=fx.who(Set.of("medication:read"));refused("permission_denied",()->orders(reader).contentReview(reader,UUID.randomUUID(),fx.now));
 }

 // ---------------------------------------------------------------- decision 21: evidence is fresh immediately before the commit
 @Test void evidenceThatAgedBeforeTheCommitIsReadAgainAndNeverCommittedOld()throws Exception{
  ready();setup();var d=dose();var a=m.nurse();var nanos=new java.util.concurrent.atomic.AtomicLong();var slow=new java.util.concurrent.atomic.AtomicInteger();
  DoseAdministrationJdbc.Fault wait=p->{if(p.equals("after_lock")&&slow.getAndDecrement()>0)nanos.addAndGet(Duration.ofSeconds(6).toNanos());};
  var svc=new DoseAdministrationJdbc(fx.scoped(a),m.on,ports,wait);svc.ticks=nanos::get;
  slow.set(9);refused("evidence_expired",()->svc.check(a,UUID.randomUUID(),check(d,goodScan(d)),fx.now));
  assertEquals(6,slow.get(),"three attempts, then a refusal");
  assertEquals(0L,count("SELECT count(*) FROM medication_dose_checks WHERE dose_id=?",d.dose()));
  slow.set(1);var ck=svc.check(a,UUID.randomUUID(),check(d,goodScan(d)),fx.now);   // the second attempt reads again and commits
  slow.set(9);refused("evidence_expired",()->svc.administer(a,UUID.randomUUID(),give(d,ck),fx.now));assertEquals(0L,records(d.dose()));
  slow.set(0);UUID command=UUID.randomUUID();svc.administer(a,command,give(d,ck),fx.now);assertEquals(1L,records(d.dose()));
  slow.set(9);assertTrue(svc.administer(a,command,give(d,ck),fx.now).replayed(),"a replay is never refused for the age of evidence it does not use");
  // the scan itself ends: one second of its 300 is left, and two seconds pass
  var e=dose();var late=new DoseAdministrationJdbc(fx.scoped(a),m.on,ports,p->{if(p.equals("after_lock"))nanos.addAndGet(Duration.ofSeconds(2).toNanos());});late.ticks=nanos::get;
  refused("evidence_expired",()->late.check(a,UUID.randomUUID(),check(e,peers.scan(e.patient(),MedicationContentPeers.GTIN,fx.now.minusSeconds(299))),fx.now));
  late.check(a,UUID.randomUUID(),check(e,goodScan(e)),fx.now);
  // the facility's own scan age replaces the deployment value at once
  var g=dose();var chief=new TrustedAccessContext(a.tenantId(),a.facilityId(),a.actorId(),java.util.Set.of(FacilitySafetySettings.MANAGE),java.util.Set.of());
  FacilitySafetySettings.change(fx.scoped(chief),chief,UUID.randomUUID(),0,new FacilitySafetySettings.Values("TEAM_A","TEMPLATE_A",15,120,30),fx.now);
  refused("bedside_verification_unavailable",()->m09(a).check(a,UUID.randomUUID(),check(g,peers.scan(g.patient(),MedicationContentPeers.GTIN,fx.now.minusSeconds(60))),fx.now));
  m09(a).check(a,UUID.randomUUID(),check(g,peers.scan(g.patient(),MedicationContentPeers.GTIN,fx.now.minusSeconds(5))),fx.now);
  // M08 authorization
  UUID p=assessed(),o=draft(p);var m08svc=orders(prescriber);m08svc.ticks=()->nanos.getAndAdd(Duration.ofSeconds(6).toNanos());
  long basis=rev(p);refused("evidence_expired",()->m08svc.authorize(prescriber,UUID.randomUUID(),o,1,basis,null,"SCREENING_NOT_CONFIGURED",null,allergiesRead(p),fx.now));
  assertEquals("DRAFT",str("SELECT status FROM medication_orders WHERE order_id=?",o));
 }

 // ---------------------------------------------------------------- M09
 @Test void correctDoseIsRecordedOnceAndALostResponseReplays()throws Exception{
  ready();setup();var d=dose();var a=m.nurse();
  var ck=m09(a).check(a,UUID.randomUUID(),check(d,goodScan(d)),fx.now);
  var in=give(d,ck);UUID command=UUID.randomUUID();
  var lossy=new DoseAdministrationJdbc(fx.scoped(a),m.on,ports,point->{if(point.equals("after_commit"))throw new IllegalStateException("synthetic lost response");});
  assertThrows(RuntimeException.class,()->lossy.administer(a,command,in,fx.now));
  var again=m09(a).administer(a,command,in,fx.now);
  assertTrue(again.replayed());assertEquals("ADMINISTERED",again.outcome());assertEquals(1L,records(d.dose()));
  refused("dose_already_recorded",()->m09(a).administer(a,UUID.randomUUID(),in,fx.now));
  for(Object[] x:List.of(new Object[]{"DOSE_CHECK",ck.checkId()},new Object[]{"DOSE_RECORD",d.dose()}))
   assertEquals(1L,count("SELECT count(*) FROM medication_content_pins WHERE decision_kind=? AND decision_id=? AND subject_id=? AND activation_id=?",x[0],x[1],peers.entry,peers.entryActivation));
 }
 @Test void wrongPatientProductOldReusedAndUnverifiedScansAreRefused()throws Exception{
  ready();setup();var d=dose();var other=dose();var a=m.nurse();
  refused("wrong_patient",()->m09(a).check(a,UUID.randomUUID(),check(d,peers.scan(other.patient(),MedicationContentPeers.GTIN,fx.now)),fx.now));
  refused("wrong_medication",()->m09(a).check(a,UUID.randomUUID(),check(d,peers.scan(d.patient(),MedicationContentPeers.OTHER_GTIN,fx.now)),fx.now));
  String no="bedside_verification_unavailable";
  refused(no,()->m09(a).check(a,UUID.randomUUID(),check(d,peers.scan(d.patient(),MedicationContentPeers.GTIN,fx.now.minusSeconds(301))),fx.now));
  refused(no,()->m09(a).check(a,UUID.randomUUID(),check(d,peers.scan(d.patient(),"12345678",fx.now)),fx.now));
  refused(no,()->m09(a).check(a,UUID.randomUUID(),check(d,"SYNTHETIC-SCAN-0001"),fx.now));
  peers.associationState="ENDED";refused(no,()->m09(a).check(a,UUID.randomUUID(),check(d,goodScan(d)),fx.now));peers.associationState="ACTIVE";
  String used=goodScan(d);m09(a).check(a,UUID.randomUUID(),check(d,used),fx.now);
  peers.associatedPatient=other.patient();refused(no,()->m09(a).check(a,UUID.randomUUID(),check(other,used),fx.now));
  assertEquals(0L,records(d.dose())+records(other.dose()));
 }
 @Test void stoppedOrderWithdrawnContentAndNotGivenDoses()throws Exception{
  ready();setup();var d=dose();var a=m.nurse();
  var ck=m09(a).check(a,UUID.randomUUID(),check(d,goodScan(d)),fx.now);
  peers.entryStatus="WITHDRAWN";refused("medication_withdrawn",()->m09(a).administer(a,UUID.randomUUID(),give(d,ck),fx.now));
  peers.down=true;refused("content_unavailable",()->m09(a).administer(a,UUID.randomUUID(),give(d,ck),fx.now));peers.down=false;
  // a dose that is not given can still be documented when the content is withdrawn
  UUID command=UUID.randomUUID();var held=new NotGivenInput(d.dose(),d.patient(),d.version(),"HELD","SYNTHETIC_HOLD",null,null,fx.now);
  assertEquals("HELD",m09(a).recordNotGiven(a,command,held,fx.now).outcome());assertTrue(m09(a).recordNotGiven(a,command,held,fx.now).replayed());
  peers.entryStatus="APPROVED";
  var r=dose();assertEquals("REFUSED",m09(a).recordNotGiven(a,UUID.randomUUID(),new NotGivenInput(r.dose(),r.patient(),r.version(),"REFUSED","SYNTHETIC_REFUSE",null,null,fx.now),fx.now).outcome());
  var s=dose();var ready=m09(a).check(a,UUID.randomUUID(),check(s,goodScan(s)),fx.now);
  int stopped=((Long)orders(prescriber).transition(prescriber,UUID.randomUUID(),s.order(),s.version(),"DISCONTINUE","SYNTH_STOP",fx.now,fx.now).get("version")).intValue();
  refused("stale_version",()->m09(a).administer(a,UUID.randomUUID(),give(s,ready),fx.now));
  refused("order_not_active",()->m09(a).check(a,UUID.randomUUID(),check(new Dose(s.order(),stopped,s.patient(),s.dose()),goodScan(s)),fx.now));
  assertEquals(0L,records(s.dose()));
 }
 @Test void noPeerIsCalledWhileThePatientLockIsHeld()throws Exception{
  ready();setup();var d=dose();var a=m.nurse();var calls=new java.util.concurrent.atomic.AtomicInteger();
  String scan=goodScan(d);
  peers.onCall=()->{
   calls.incrementAndGet();
   try(Connection c=fx.scoped(a).open();Statement s=c.createStatement()){s.executeQuery("SELECT 1 FROM patient_safety_state WHERE patient_id='"+d.patient()+"' FOR UPDATE NOWAIT");c.rollback();}
   catch(SQLException e){throw new AssertionError("a peer was called under the patient lock",e);}
  };
  var ck=m09(a).check(a,UUID.randomUUID(),check(d,scan),fx.now);int atCheck=calls.get();
  assertTrue(atCheck>0);
  assertEquals("ADMINISTERED",m09(a).administer(a,UUID.randomUUID(),give(d,ck),fx.now).outcome());
  assertTrue(calls.get()>atCheck,"the content is read again for the record");
 }
 @Test void anOrderStoppedAfterTheContentWasReadIsRefusedUnderTheLock()throws Exception{
  ready();setup();var a=m.nurse();
  var d=dose();String scan=goodScan(d);stopDuringPeerCall(d);
  refused("stale_version",()->m09(a).check(a,UUID.randomUUID(),check(d,scan),fx.now));
  assertEquals(0L,count("SELECT count(*) FROM medication_dose_checks WHERE dose_id=?",d.dose()));
  var e=dose();var ck=m09(a).check(a,UUID.randomUUID(),check(e,goodScan(e)),fx.now);stopDuringPeerCall(e);
  refused("stale_version",()->m09(a).administer(a,UUID.randomUUID(),give(e,ck),fx.now));
  assertEquals(0L,records(e.dose()));
 }
 private void stopDuringPeerCall(Dose d){peers.onCall=()->{peers.onCall=()->{};orders(prescriber).transition(prescriber,UUID.randomUUID(),d.order(),d.version(),"DISCONTINUE","SYNTH_STOP",fx.now,fx.now);};}
 @Test void contentReadForAnotherMedicineVersionOrPatientOrNotAtAllIsNeverUsed()throws Exception{
  ready();setup();var d=dose();var other=dose();var a=m.nurse();String scan=goodScan(d);var real=ports.orders();
  var ck=m09(a).check(a,UUID.randomUUID(),check(d,scan),fx.now);
  java.util.function.UnaryOperator<DoseOrder> version=o->new DoseOrder(o.doseId(),o.patientId(),o.orderId(),o.orderVersion(),o.orderStatus(),o.medication(),"2",o.medicationDisplay(),o.doseValue(),o.unit(),o.route(),o.scheduledAt(),o.alertFlags(),o.encounterId(),o.assessedPostRevision());
  java.util.function.UnaryOperator<DoseOrder> patient=o->new DoseOrder(o.doseId(),other.patient(),o.orderId(),o.orderVersion(),o.orderStatus(),o.medication(),o.medicationVersion(),o.medicationDisplay(),o.doseValue(),o.unit(),o.route(),o.scheduledAt(),o.alertFlags(),o.encounterId(),o.assessedPostRevision());
  for(var change:List.of(version,patient)){
   var svc=new DoseAdministrationJdbc(fx.scoped(a),m.on,new DoseAdministrationPorts(seeing(real,change),ports.bedside(),ports.formulary()));
   refused("stale_version",()->svc.check(a,UUID.randomUUID(),check(d,scan),fx.now));refused("stale_version",()->svc.administer(a,UUID.randomUUID(),give(d,ck),fx.now));
  }
  var blind=new DoseAdministrationJdbc(fx.scoped(a),m.on,new DoseAdministrationPorts(seeing(real,o->{throw new SafetyRefused("unavailable");}),ports.bedside(),ports.formulary()));
  refused("content_unavailable",()->blind.check(a,UUID.randomUUID(),check(d,scan),fx.now));refused("content_unavailable",()->blind.administer(a,UUID.randomUUID(),give(d,ck),fx.now));
  assertEquals(0L,records(d.dose()));
  // a lost response still replays when the early read cannot answer
  UUID command=UUID.randomUUID();m09(a).administer(a,command,give(d,ck),fx.now);
  assertTrue(blind.administer(a,command,give(d,ck),fx.now).replayed());assertEquals(1L,records(d.dose()));
 }
 /** The real M08 port, except that the unlocked early read is changed. */
 private static DoseOrderPort seeing(DoseOrderPort real,java.util.function.UnaryOperator<DoseOrder> change){
  return new DoseOrderPort(){
   @Override public Optional<DoseOrder> readDose(Connection c,TrustedAccessContext a,UUID id)throws SQLException{return real.readDose(c,a,id).map(change);}
   @Override public Optional<DoseOrder> lockDose(Connection c,TrustedAccessContext a,UUID id)throws SQLException{return real.lockDose(c,a,id);}
   @Override public List<DoseOrder> dueDoses(Connection c,TrustedAccessContext a,UUID p)throws SQLException{return real.dueDoses(c,a,p);}
  };
 }
 @Test void outsideThePatientScopeTheAnswerIsNotFoundAndNoPeerIsAsked()throws Exception{
  ready();setup();var d=dose();UUID open=draft(d.patient()),own=assessed();var nurse=m.nurse();var ck=m09(nurse).check(nurse,UUID.randomUUID(),check(d,goodScan(d)),fx.now);String scan=goodScan(d);
  UUID done=UUID.randomUUID();var sent=input(d.patient(),"7","R1","routine");var first=orders(prescriber).draft(prescriber,done,sent,fx.now);
  var calls=new java.util.concurrent.atomic.AtomicInteger();peers.onCall=calls::incrementAndGet;peers.entryStatus="WITHDRAWN";
  var doctor=limited(prescriber,own);var ward=limited(nurse,own);long basis=rev(d.patient());
  refused("not_found",()->orders(doctor).draft(doctor,UUID.randomUUID(),input(d.patient(),"7","R1","routine"),fx.now));
  refused("not_found",()->orders(doctor).revise(doctor,UUID.randomUUID(),open,1,input(d.patient(),"7","R1","routine"),fx.now));
  refused("not_found",()->orders(doctor).requestAssessment(doctor,UUID.randomUUID(),open,1,fx.now));
  refused("not_found",()->orders(doctor).authorize(doctor,UUID.randomUUID(),open,1,basis,null,"SCREENING_NOT_CONFIGURED",null,fx.now));
  refused("not_found",()->orders(doctor).reassess(doctor,UUID.randomUUID(),d.order(),fx.now));
  refused("not_found",()->m09(ward).check(ward,UUID.randomUUID(),check(d,scan),fx.now));
  refused("not_found",()->m09(ward).administer(ward,UUID.randomUUID(),give(d,ck),fx.now));
  refused("not_found",()->m09(ward).check(ward,UUID.randomUUID(),check(new Dose(d.order(),d.version(),own,d.dose()),scan),fx.now));   // an own patient named with a dose of another one
  assertEquals(first.get("orderId"),orders(doctor).draft(doctor,done,sent,fx.now).get("orderId"),"the actor's own replay needs no content");
  assertEquals(0,calls.get(),"M30 and M36 are not asked");assertEquals(0L,records(d.dose()));
 }
 private static TrustedAccessContext limited(TrustedAccessContext a,UUID patient){
  var caps=new HashSet<>(a.capabilities());caps.remove("medication:facility");
  return new TrustedAccessContext(a.tenantId(),a.facilityId(),a.actorId(),caps,Set.of(patient));
 }
 /** A hospital without scanners: the reviewed content is used, the dose is checked by hand, and nothing else opens. */
 @Test void withContentButNoScannerADoseIsCheckedByHandWithASecondPersonAndScansStayRefused()throws Exception{
  ready();setup();var d=dose();var a=m.nurse();
  var noScanner=DoseAdministrationPorts.configured(new MedicationDoseOrderAdapter(m08),Optional.of(content),Map.of(),UUID.randomUUID(),fx.tenant,clock);
  var nurse=new DoseAdministrationJdbc(fx.scoped(a),m.on,noScanner);
  refused("bedside_verification_unavailable",()->nurse.check(a,UUID.randomUUID(),check(d,goodScan(d)),fx.now));
  var manual=new CheckInput(d.dose(),d.patient(),d.version(),"SYNTHETIC_MANUAL",null,new Coded(MedicationDoseOrderAdapter.FORMULARY_SYSTEM,peers.entry.toString()),DOSE,UNIT,ROUTE,"SCANNER_UNAVAILABLE");
  peers.entryStatus="WITHDRAWN";refused("medication_withdrawn",()->nurse.check(a,UUID.randomUUID(),manual,fx.now));peers.entryStatus="APPROVED";
  peers.down=true;refused("content_unavailable",()->nurse.check(a,UUID.randomUUID(),manual,fx.now));peers.down=false;
  var ck=nurse.check(a,UUID.randomUUID(),manual,fx.now);
  assertTrue(ck.witnessRequired());
  refused("witness_required",()->nurse.administer(a,UUID.randomUUID(),give(d,ck),fx.now));
  var second=m.nurse();
  new DoseAdministrationJdbc(fx.scoped(second),m.on,noScanner).witness(second,UUID.randomUUID(),new WitnessInput(d.dose(),d.patient(),"ADMINISTRATION",ck.checkId()),fx.now);
  assertEquals("ADMINISTERED",nurse.administer(a,UUID.randomUUID(),give(d,ck),fx.now).outcome());
  assertEquals(1L,records(d.dose()));
  // no content connection at all: as closed as before
  var closed=DoseAdministrationPorts.configured(new MedicationDoseOrderAdapter(m08),Optional.empty(),Map.of(),UUID.randomUUID(),fx.tenant,clock);
  var d2=dose();var manual2=new CheckInput(d2.dose(),d2.patient(),d2.version(),"SYNTHETIC_MANUAL",null,new Coded(MedicationDoseOrderAdapter.FORMULARY_SYSTEM,peers.entry.toString()),DOSE,UNIT,ROUTE,"SCANNER_UNAVAILABLE");
  refused("content_unavailable",()->new DoseAdministrationJdbc(fx.scoped(a),m.on,closed).check(a,UUID.randomUUID(),manual2,fx.now));
 }
 @Test void approvedDowntimeLateEntryIsAvailableOnlyWithBothConnections()throws Exception{
  ready();setup();var d=dose();var a=m.nurse();
  var late=new AdministerInput(d.dose(),d.patient(),null,d.version(),rev(d.patient()),new Coded(MedicationDoseOrderAdapter.FORMULARY_SYSTEM,peers.entry.toString()),DOSE,UNIT,ROUTE,SITE,fx.now.minusSeconds(1800),null,"DOWNTIME","SYNTHETIC_LATE",DOWNTIME);
  var closed=DoseAdministrationPorts.configured(new MedicationDoseOrderAdapter(m08),Optional.of(content),Map.of(),UUID.randomUUID(),fx.tenant,clock);
  assertFalse(closed.bedsideAndContentIntegrated());
  refused("downtime_entry_unavailable",()->new DoseAdministrationJdbc(fx.scoped(a),m.on,closed).administer(a,UUID.randomUUID(),late,fx.now));
  assertEquals("ADMINISTERED",m09(a).administer(a,UUID.randomUUID(),late,fx.now).outcome());
  assertEquals("NOT_EVALUATED",str("SELECT safety_snapshot_state FROM medication_dose_records WHERE dose_id=?",d.dose()));
 }
 private interface Call{Object run()throws Exception;}
 private static void call(Call c){try{c.run();}catch(RuntimeException e){throw e;}catch(Exception e){throw new IllegalStateException(e);}}
}
