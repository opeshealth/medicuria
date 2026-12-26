package org.medicuria.allergy;

import java.sql.*;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.allergy.AllergyModel.*;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.safety.SafetyPgFixture.*;

/**
 * M07 (V052/R052) over the shared platform on a REAL PostgreSQL 18.6 as the restricted NOBYPASSRLS runtime role. SYNTHETIC identifiers and urn:synthetic:* terminology only:
 * no clinical vocabulary is used or implied. Covers dark-by-default, the three assessment states, append-only corrections, maker-checker in the database, replay,
 * IDOR/forged scope, rollback, the M26 projection, and concurrency including the R01 pairing against a stub dependent writer.
 */
final class AllergyPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private final SafetyPgFixture fx=new SafetyPgFixture();
 private final ModuleGate on=new ModuleGate("M07",Map.of("MEDICURIA_M07_ENABLED","true","MEDICURIA_M07_AUTHORIZATION_REF",AUTH)::get);
 private AllergyJdbc svc(TrustedAccessContext a){return new AllergyJdbc(fx.scoped(a),on);}
 private TrustedAccessContext clinician(){return fx.who(M07_CAPS);}
 private static Entry e(String code){return new Entry("allergy",null,"high","confirmed","active",SUBSTANCES,code,null,"Synthetic "+code,null,List.of(new Reaction(MANIFESTATIONS,"R1","Synthetic reaction","moderate")),null,"PATIENT",null,null);}
 private static Entry withStatus(Entry b,String verification,String clinical,String reason){
  return new Entry(b.type(),b.category(),b.criticality(),verification,clinical,b.substanceSystem(),b.substanceCode(),b.substanceVersion(),b.substanceDisplay(),b.substanceText(),b.reactions(),b.onsetOn(),b.sourceType(),b.sourceRef(),reason);
 }
 private static void refused(String code,Runnable r,String why){var x=assertThrows(SafetyRefused.class,r::run,why);assertEquals(code,x.code(),why);}
 private static void refused(String code,Runnable r){var x=assertThrows(SafetyRefused.class,r::run);assertEquals(code,x.code());}
 private void setup()throws Exception{fx.base();fx.activateM07Config(true);}
 @SuppressWarnings("unchecked") private static Map<String,Object> m(Object o){return (Map<String,Object>)o;}
 @SuppressWarnings("unchecked") private static List<Object> l(Object o){return (List<Object>)o;}
 private Map<String,Object> summary(TrustedAccessContext a,UUID p){return svc(a).summary(a,p,fx.now);}
 private static long rev(UUID p)throws SQLException{return count("SELECT safety_revision FROM patient_safety_state WHERE patient_id=?",p);}

 @Test void recipientProjectionIsAtomicAppendOnlyAndAbsentFromSharedOutbox() throws Exception {
  ready();setup();var a=clinician();UUID p=fx.patient();
  svc(a).record(a,UUID.randomUUID(),p,e("S1"),fx.now);
  Map<String,Object> first=svc(a).feed(a,p,fx.now);
  String joined="""
    SELECT count(*) FROM m07_nutrition_feed_events n JOIN clinical_outbox o
      ON (o.tenant_id,o.facility_id,o.event_id)=(n.tenant_id,n.facility_id,n.outbox_event_id)
    WHERE n.tenant_id=? AND n.facility_id=? AND n.patient_id=? AND n.list_version=?
      AND n.projection=?::jsonb AND o.aggregate_id=n.patient_id AND o.aggregate_revision=n.list_version
      AND o.event_type='allergy.list_changed' AND o.schema_version=1
      AND o.payload - ARRAY['patientId','listVersion','assessmentState','safetyRevision']='{}'::jsonb
    """;
  assertEquals(1,count(joined,a.tenantId(),a.facilityId(),p,1,SafetyJson.render(first)));
  assertEquals(List.of("SYNTH_ONE"),m(first.get("feed")).get("allergenCodes"));
  try(Connection c=fx.scoped(a).open()){
   assertEquals("42501",assertThrows(SQLException.class,()->c.createStatement().executeQuery(
     "SELECT projection FROM m07_nutrition_feed_events")).getSQLState());
  }
  try(Connection c=admin()){
   assertEquals("55000",assertThrows(SQLException.class,()->exec(c,
     "UPDATE m07_nutrition_feed_events SET list_version=list_version WHERE patient_id=?",p)).getSQLState());
  }
  try(Connection c=fx.scoped(a).open()){
   assertEquals("42501",assertThrows(SQLException.class,()->exec(c,
     "INSERT INTO m07_nutrition_feed_events(tenant_id,facility_id,outbox_event_id,patient_id,list_version,projection) "+
     "VALUES (?,?,?,?,?,?::jsonb)",fx.tenant,fx.fac2,UUID.randomUUID(),p,1,SafetyJson.render(first))).getSQLState());
  }
  // The table itself refuses a version that nutrition could not act on, and an unexplained or code-carrying withdrawal.
  Map<String,Object> voided=Map.of("sourceEventId",UUID.randomUUID().toString(),"sourceVersion",1L,"allergenCodes",List.of(),"verifiedAt",fx.now.toString(),"state","WITHDRAWN");
  var coded=new HashMap<String,Object>(voided);coded.put("allergenCodes",List.of("SYNTH_ONE"));
  for(Map<String,Object> bad:List.<Map<String,Object>>of(Map.of("feedStatus","NOT_FEEDABLE","reason","UNMAPPED_ENTRY"),Map.of("feedStatus","READY","feed",voided),
    Map.of("feedStatus","READY","feed",voided,"reason","free text"),Map.of("feedStatus","READY","feed",coded,"reason","UNMAPPED_ENTRY"))){
   try(Connection c=admin()){
    assertEquals("23514",assertThrows(SQLException.class,()->exec(c,"INSERT INTO m07_nutrition_feed_events(tenant_id,facility_id,outbox_event_id,patient_id,list_version,projection) VALUES(?,?,?,?,1,?::jsonb)",
      fx.tenant,fx.fac,UUID.randomUUID(),p,SafetyJson.render(bad))).getSQLState());
   }
  }
  // A failed projection write rolls back its upstream clinical change and shared outbox event as well.
  UUID unassessed=fx.patient();
  UUID syntheticEvent=UUID.randomUUID();
  try(Connection c=admin()){
   exec(c,"INSERT INTO clinical_outbox(tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) "+
     "VALUES(?,?,?,'test_fixture',?,1,'test_fixture',1,?,'{}')",fx.tenant,fx.fac,syntheticEvent,unassessed,UUID.randomUUID());
   exec(c,"INSERT INTO m07_nutrition_feed_events(tenant_id,facility_id,outbox_event_id,patient_id,list_version,projection) VALUES(?,?,?,?,1,?::jsonb)",
     fx.tenant,fx.fac,syntheticEvent,unassessed,SafetyJson.render(Map.of("feedStatus","READY","feed",voided,"reason","UNMAPPED_ENTRY")));
  }
  refused("conflict",()->svc(a).assess(a,UUID.randomUUID(),unassessed,"UNKNOWN","SYNTHETIC_REASSESSMENT","CLINICIAN",null,fx.now));
  assertEquals(0,count("SELECT count(*) FROM allergy_list_state WHERE patient_id=?",unassessed));
  assertEquals(0,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='allergy.list_changed'",unassessed));
  assertEquals(1,rev(unassessed));
 }

 @Test void darkByDefaultAndEnablingNeedsBothFlagAndAuthorizationReference()throws Exception{
  ready();setup();var a=clinician();UUID p=fx.patient();
  List<Map<String,String>> insufficient=List.of(Map.of(),Map.of("MEDICURIA_M07_ENABLED","true"),Map.of("MEDICURIA_M07_AUTHORIZATION_REF",AUTH),
   Map.of("MEDICURIA_M07_ENABLED","TRUE","MEDICURIA_M07_AUTHORIZATION_REF",AUTH),Map.of("MEDICURIA_M07_ENABLED","1","MEDICURIA_M07_AUTHORIZATION_REF",AUTH),
   Map.of("MEDICURIA_M07_ENABLED","true","MEDICURIA_M07_AUTHORIZATION_REF","  "),Map.of("MEDICURIA_M07_ENABLED","true","MEDICURIA_M07_AUTHORIZATION_REF","x"),
   Map.of("MEDICURIA_M07_ENABLED","false","MEDICURIA_M07_AUTHORIZATION_REF",AUTH));
  for(var env:insufficient){
   var off=new AllergyJdbc(fx.scoped(a),new ModuleGate("M07",env::get));
   refused("module_not_authorized",()->off.record(a,UUID.randomUUID(),p,e("S1"),fx.now));
   refused("module_not_authorized",()->off.assess(a,UUID.randomUUID(),p,"NO_KNOWN_ALLERGIES",null,"PATIENT",null,fx.now));
   refused("module_not_authorized",()->off.summary(a,p,fx.now));
   refused("module_not_authorized",()->off.feed(a,p,fx.now));
   refused("module_not_authorized",()->off.correct(a,UUID.randomUUID(),UUID.randomUUID(),1,withStatus(e("S1"),"confirmed","resolved","SYNTHETIC_REASON"),fx.now));
   refused("module_not_authorized",()->off.decideReconciliation(a,UUID.randomUUID(),UUID.randomUUID(),"CONFIRM",null,fx.now));
  }
  assertEquals(0L,count("SELECT count(*) FROM allergy_intolerance_versions WHERE patient_id=?",p));assertEquals(0L,count("SELECT count(*) FROM safety_command_audit WHERE patient_id=?",p),"a disabled module leaves no trace");
  assertEquals(1L,rev(p));
  var r=svc(a).record(a,UUID.randomUUID(),p,e("S1"),fx.now);assertEquals(1,r.version());
  assertEquals(AUTH,str("SELECT authorization_ref FROM allergy_intolerance_versions WHERE allergy_id=?",r.allergyId()),"the authorization reference is recorded on the ledger row");
  assertEquals(AUTH,str("SELECT authorization_ref FROM safety_revision_log WHERE patient_id=? AND safety_revision=2",p));
  assertEquals(AUTH,str("SELECT authorization_ref FROM safety_command_audit WHERE patient_id=? AND outcome='OK' LIMIT 1",p));
 }

 @Test void theHospitalsOwnListsComeBeforeTheShippedOnes()throws Exception{
  ready();fx.base();var a=clinician();UUID p=fx.patient();
  // the shipped names do not know this system: still refused, never "any system is fine"
  refused("terminology_system_not_allowed",()->svc(a).record(a,UUID.randomUUID(),p,e("S1"),fx.now));
  fx.activate(SafetyGovernedConfig.M07_TERMINOLOGY,SafetyPgFixture.terminologyPayload(false));
  fx.activateRegistry();
  var uncoded=new Entry("allergy",null,null,"confirmed","active",null,null,null,null,"free text substance",List.of(),null,"PATIENT",null,null);
  refused("uncoded_substance_not_allowed",()->svc(a).record(a,UUID.randomUUID(),p,uncoded,fx.now));
  assertEquals("NOT_FEEDABLE",svc(a).feed(a,p,fx.now).get("feedStatus"));assertEquals("NOT_ASSESSED",svc(a).feed(a,p,fx.now).get("reason"));
  refused("not_found",()->svc(a).feed(a,UUID.randomUUID(),fx.now));
  assertEquals(0L,count("SELECT count(*) FROM allergy_intolerance_versions WHERE patient_id=?",p));assertEquals(1L,rev(p));
  // no rows, no revision: the refusals were audited independently
  assertTrue(count("SELECT count(*) FROM safety_command_audit WHERE patient_id=? AND outcome='REFUSED'",p)>=2);
 }

 /** V1402: with nothing approved by the hospital, an allergy in words and "no known allergies" are recorded under the shipped lists. */
 @Test void allergiesAreRecordedFromTheFirstDay()throws Exception{
  ready();fx.base();var a=clinician();UUID p=fx.patient(),q=fx.patient();
  var words=new Entry("allergy",null,null,"confirmed","active",null,null,null,null,"free text substance",List.of(),null,"PATIENT",null,null);
  svc(a).record(a,UUID.randomUUID(),p,words,fx.now);
  // a medicine chosen from the hospital's own published list is accepted too
  var chosen=new Entry("allergy","medication",null,"confirmed","active","urn:medicuria:hospital-medicines","MED-1",null,"Amoxicillin",null,List.of(),null,"PATIENT",null,null);
  svc(a).record(a,UUID.randomUUID(),p,chosen,fx.now);
  svc(a).assess(a,UUID.randomUUID(),q,"NO_KNOWN_ALLERGIES",null,"PATIENT",null,fx.now);
  assertEquals(2L,count("SELECT count(*) FROM safety_revision_log WHERE patient_id=? AND registry_version=1000000",p));
  assertEquals(1L,count("SELECT count(*) FROM safety_revision_log WHERE patient_id=? AND registry_version=1000000",q));
 }

 @Test void notAssessedNoKnownAllergiesUnknownAndHasAllergiesAreDistinctExplicitStates()throws Exception{
  ready();setup();var a=clinician();UUID p=fx.patient();var s=svc(a);
  var s0=summary(a,p);
  assertEquals("NOT_ASSESSED",s0.get("assessmentState"));assertEquals(0L,s0.get("listVersion"));assertTrue(l(s0.get("entries")).isEmpty());assertNull(s0.get("assessment"));
  assertEquals("NOT_FEEDABLE",s.feed(a,p,fx.now).get("feedStatus"),"not assessed is never an empty (none) feed");
  assertEquals(0L,count("SELECT count(*) FROM allergy_list_state WHERE patient_id=?",p),"absence of rows is the NOT_ASSESSED state; nothing is invented");
  // UNKNOWN needs a reason and is still not a negative
  refused("invalid_assessment",()->s.assess(a,UUID.randomUUID(),p,"UNKNOWN",null,"PATIENT",null,fx.now));
  refused("invalid_assessment",()->s.assess(a,UUID.randomUUID(),p,"NOT_ASSESSED",null,"PATIENT",null,fx.now));
  refused("invalid_assessment",()->s.assess(a,UUID.randomUUID(),p,"NO_KNOWN_ALLERGIES",null,"SYSTEM_DERIVED",null,fx.now));
  var unk=s.assess(a,UUID.randomUUID(),p,"UNKNOWN","PATIENT_UNABLE_TO_COMMUNICATE","CLINICIAN",null,fx.now);
  assertEquals("UNKNOWN",summary(a,p).get("assessmentState"));assertEquals(1L,unk.listVersion());
  assertEquals("UNKNOWN",m(s.feed(a,p,fx.now).get("feed")).get("state"));
  // explicit, attributed no-known-allergies act
  var nka=s.assess(a,UUID.randomUUID(),p,"NO_KNOWN_ALLERGIES",null,"PATIENT","INTERVIEW-0001",fx.now);
  var s1=summary(a,p);assertEquals("NO_KNOWN_ALLERGIES",s1.get("assessmentState"));assertEquals(2L,s1.get("listVersion"));
  var asm=m(s1.get("assessment"));assertEquals("EXPLICIT",asm.get("basis"));assertEquals("PATIENT",asm.get("sourceType"));assertEquals("INTERVIEW-0001",asm.get("sourceRef"));assertEquals(a.actorId().toString(),asm.get("recordedBy"));
  var feed=s.feed(a,p,fx.now);assertEquals("READY",feed.get("feedStatus"));assertEquals(List.of(),m(feed.get("feed")).get("allergenCodes"),"an empty list only ever comes from the explicit act");
  // an entry ends the "none" claim; "none" cannot be asserted over a live entry
  var rec=s.record(a,UUID.randomUUID(),p,e("S1"),fx.now);assertEquals("HAS_ALLERGIES",rec.assessmentState());assertEquals(3L,rec.listVersion());
  var s2=summary(a,p);assertEquals("HAS_ALLERGIES",s2.get("assessmentState"));assertEquals("DERIVED_ENTRY_RECORDED",m(s2.get("assessment")).get("basis"));assertEquals(1,l(s2.get("entries")).size());
  refused("active_entries_exist",()->s.assess(a,UUID.randomUUID(),p,"NO_KNOWN_ALLERGIES",null,"PATIENT",null,fx.now));
  refused("active_entries_exist",()->s.assess(a,UUID.randomUUID(),p,"UNKNOWN","SOME_REASON","PATIENT",null,fx.now));
  // the assessment ledger keeps every act, linked to its predecessor
  assertEquals(3L,count("SELECT count(*) FROM allergy_assessments WHERE patient_id=?",p));
  assertEquals(2L,count("SELECT count(*) FROM allergy_assessments WHERE patient_id=? AND supersedes_assessment_id IS NOT NULL",p));
  // the platform sees the same explicit state
  assertEquals("HAS_ALLERGIES",str("SELECT state FROM safety_input_state WHERE patient_id=? AND input_id='m07.allergy_status'",p));
  assertEquals(4L,rev(p));
  // a snapshot with NKA is complete; with UNKNOWN it is reported missing
  UUID q=fx.patient();s.assess(a,UUID.randomUUID(),q,"UNKNOWN","NOT_YET_ASKED","CLINICIAN",null,fx.now);
  assertEquals(List.of("m07.allergy_status"),fx.inTx(a,c->PatientSafetyState.lockAndRead(c,a,q,List.of("m07.allergy_status"),fx.now)).missingInputIds());
 }

 /** V1236: a merge moves no row, so the kept record's reads, its state and its safety revision have to follow the pointer, and go back with a reversal. */
 @Test void theAllergiesOfAMergedRecordCountForTheKeptRecordAndLeaveWithAReversal()throws Exception{
  ready();setup();var a=clinician();UUID closed=fx.patient(),kept=fx.patient();
  var entry=svc(a).record(a,UUID.randomUUID(),closed,e("S1"),fx.now);
  svc(a).assess(a,UUID.randomUUID(),kept,"NO_KNOWN_ALLERGIES",null,"PATIENT",null,fx.now);long before=rev(kept);
  var caps=Set.of("patient:merge-request","patient:merge-decide");var maker=fx.who(caps);var checker=fx.who(caps);
  var follow=new org.medicuria.registration.api.MergedRecords(){
   @Override public void changed(Connection c,TrustedAccessContext x,UUID command,UUID patient,UUID other,java.time.Instant now)throws SQLException{new AllergyJdbc(fx.scoped(x),new ModuleGate("M07",Map.of("MEDICURIA_M07_ENABLED","true","MEDICURIA_M07_AUTHORIZATION_REF",AUTH)::get)).recordsChanged(c,x,command,patient,other,now);}
   @Override public void committed(TrustedAccessContext x,UUID command,UUID patient,java.time.Instant now){}
  };
  UUID request=UUID.randomUUID();var t1=fx.now.truncatedTo(java.time.temporal.ChronoUnit.MICROS).plusSeconds(1);
  new org.medicuria.registration.PatientIdentityJdbc(fx.scoped(maker)::open).requestMerge(maker,UUID.randomUUID(),request,closed,kept,"evidence-ref-merge",t1);
  new org.medicuria.registration.PatientIdentityJdbc(fx.scoped(checker)::open,follow).decideMerge(checker,UUID.randomUUID(),request,true,"CONFIRMED_SAME",t1);
  assertEquals("HAS_ALLERGIES",summary(a,kept).get("assessmentState"));assertEquals(1,l(summary(a,kept).get("entries")).size());
  assertEquals("HAS_ALLERGIES",str("SELECT medication_allergy_status(?,?)",fx.tenant,kept));
  assertEquals("HAS_ALLERGIES",str("SELECT state FROM safety_input_state WHERE patient_id=? AND input_id='m07.allergy_status'",kept));
  assertEquals(before+1,rev(kept),"prescriptions already signed are assessed again");
  refused("active_entries_exist",()->svc(a).assess(a,UUID.randomUUID(),kept,"NO_KNOWN_ALLERGIES",null,"PATIENT",null,fx.now));
  // Corrected from the kept record's chart; the entry stays with the record it was filed under. A correction that changes nothing is refused.
  refused("no_change",()->svc(a).correct(a,UUID.randomUUID(),entry.allergyId(),1,withStatus(e("S1"),"confirmed","active","SYNTHETIC_REASON"),fx.now.plusSeconds(2)));
  svc(a).correct(a,UUID.randomUUID(),entry.allergyId(),1,withStatus(e("S1"),"unconfirmed","active","SYNTHETIC_REASON"),fx.now.plusSeconds(2));
  assertEquals(1L,count("SELECT count(DISTINCT patient_id) FROM allergy_intolerance_versions WHERE allergy_id=?",entry.allergyId()));
  var t2=t1.plusSeconds(60);
  var preview=new org.medicuria.registration.PatientMergeReversal(fx.scoped(maker)::open);UUID undo=UUID.randomUUID();
  preview.request(maker,UUID.randomUUID(),undo,closed,"evidence-ref-unmerge",(String)preview.preview(maker,closed).get("impactDigest"),t2);
  var decide=new org.medicuria.registration.PatientMergeReversal(fx.scoped(checker)::open,follow);
  decide.decide(checker,UUID.randomUUID(),undo,true,"WRONG_PERSON",(String)decide.preview(checker,closed).get("impactDigest"),t2);
  assertEquals("UNKNOWN",summary(a,kept).get("assessmentState"),"somebody asks this patient again");assertTrue(l(summary(a,kept).get("entries")).isEmpty());
  assertEquals("HAS_ALLERGIES",summary(a,closed).get("assessmentState"));assertEquals(1,l(summary(a,closed).get("entries")).size());
 }

 @Test void entryShapeAndTerminologyReferencesAreValidatedAndDuplicatesUseSystemCodeAndVersionNotCodeAlone()throws Exception{
  ready();setup();var a=clinician();UUID p=fx.patient();var s=svc(a);
  Entry base=e("S1");
  refused("invalid_entry",()->s.record(a,UUID.randomUUID(),p,new Entry("food",null,null,"confirmed","active",SUBSTANCES,"S1",null,null,null,List.of(),null,"PATIENT",null,null),fx.now));
  refused("invalid_entry",()->s.record(a,UUID.randomUUID(),p,new Entry("allergy",null,null,"confirmed","inactive",SUBSTANCES,"S1",null,null,null,List.of(),null,"PATIENT",null,null),fx.now),"new entries start active");
  refused("invalid_entry",()->s.record(a,UUID.randomUUID(),p,new Entry("allergy",null,null,"entered-in-error",null,SUBSTANCES,"S1",null,null,null,List.of(),null,"PATIENT",null,null),fx.now));
  refused("invalid_entry",()->s.record(a,UUID.randomUUID(),p,new Entry("allergy",null,null,"refuted","active",SUBSTANCES,"S1",null,null,null,List.of(),null,"PATIENT",null,null),fx.now));
  refused("invalid_entry",()->s.record(a,UUID.randomUUID(),p,new Entry("allergy",null,null,"confirmed","active",SUBSTANCES,null,null,null,null,List.of(),null,"PATIENT",null,null),fx.now),"half a reference");
  refused("invalid_entry",()->s.record(a,UUID.randomUUID(),p,new Entry("allergy",null,null,"confirmed","active",SUBSTANCES,"S1",null,null,"also text",List.of(),null,"PATIENT",null,null),fx.now),"coded or text, never both");
  refused("invalid_entry",()->s.record(a,UUID.randomUUID(),p,new Entry("allergy",null,null,"confirmed","active",SUBSTANCES,"bad code!",null,null,null,List.of(),null,"PATIENT",null,null),fx.now));
  refused("invalid_entry",()->s.record(a,UUID.randomUUID(),p,new Entry("allergy",null,null,"confirmed","active",SUBSTANCES,"S1",null,null,null,List.of(),null,"SYSTEM_DERIVED",null,null),fx.now),"no machine source for a clinical assertion");
  refused("invalid_entry",()->s.record(a,UUID.randomUUID(),p,new Entry("allergy",null,null,"confirmed","active",SUBSTANCES,"S1",null,null,null,List.of(),LocalDate.now().plusDays(3),"PATIENT",null,null),fx.now),"future onset");
  refused("invalid_entry",()->s.record(a,UUID.randomUUID(),p,new Entry("allergy",null,null,"confirmed","active",SUBSTANCES,"S1",null,"bad\u0007display",null,List.of(),null,"PATIENT",null,null),fx.now));
  refused("invalid_entry",()->s.record(a,UUID.randomUUID(),p,new Entry("allergy",null,null,"confirmed","active",SUBSTANCES,"S1",null,null,null,List.of(new Reaction(MANIFESTATIONS,"R1",null,"catastrophic")),null,"PATIENT",null,null),fx.now),"severity is the FHIR value set");
  refused("terminology_system_not_allowed",()->s.record(a,UUID.randomUUID(),p,new Entry("allergy",null,null,"confirmed","active","urn:other:system","S1",null,null,null,List.of(),null,"PATIENT",null,null),fx.now));
  refused("terminology_system_not_allowed",()->s.record(a,UUID.randomUUID(),p,new Entry("allergy",null,null,"confirmed","active",SUBSTANCES,"S1",null,null,null,List.of(new Reaction("urn:other:system","R1",null,null)),null,"PATIENT",null,null),fx.now));
  refused("permission_denied",()->{var ro=fx.who(Set.of("allergy:read"));svc(ro).record(ro,UUID.randomUUID(),p,base,fx.now);});
  assertEquals(0L,count("SELECT count(*) FROM allergy_intolerance_versions WHERE patient_id=?",p));
  // uncoded text is accepted only because this synthetic configuration allows it
  var txt=s.record(a,UUID.randomUUID(),p,new Entry("intolerance",null,null,"unconfirmed","active",null,null,null,null,"synthetic free text",List.of(),null,"CAREGIVER",null,null),fx.now);
  assertEquals(1,txt.version());
  var first=s.record(a,UUID.randomUUID(),p,base,fx.now);
  refused("duplicate_active_entry",()->s.record(a,UUID.randomUUID(),p,base,fx.now));
  var v2=new Entry("allergy",null,"high","confirmed","active",SUBSTANCES,"S1","2026-synthetic",null,null,List.of(),null,"PATIENT",null,null);
  assertNotNull(s.record(a,UUID.randomUUID(),p,v2,fx.now).allergyId(),"same code, different terminology version is NOT collapsed by code alone");
  var otherType=new Entry("intolerance",null,null,"confirmed","active",SUBSTANCES,"S1",null,null,null,List.of(),null,"PATIENT",null,null);
  assertNotNull(s.record(a,UUID.randomUUID(),p,otherType,fx.now).allergyId(),"an intolerance is a different entry from an allergy to the same substance");
  // after the first is resolved, the same reference may be recorded again
  s.correct(a,UUID.randomUUID(),first.allergyId(),1,withStatus(base,"confirmed","resolved","SYNTHETIC_RESOLVED"),fx.now);
  assertNotNull(s.record(a,UUID.randomUUID(),p,base,fx.now).allergyId());
  // reactions are stored as references; display is bounded text, never a vocabulary
  assertEquals(MANIFESTATIONS,str("SELECT reactions->0->>'system' FROM allergy_intolerance_versions WHERE allergy_id=?",first.allergyId()));
 }

 @Test void commandsAreIdempotentAndReusedIdsAreRefused()throws Exception{
  ready();setup();var a=clinician();UUID p=fx.patient();var s=svc(a);UUID cmd=UUID.randomUUID();
  var r1=s.record(a,cmd,p,e("S1"),fx.now);var r2=s.record(a,cmd,p,e("S1"),fx.now);
  assertFalse(r1.replayed());assertTrue(r2.replayed());assertEquals(r1.allergyId(),r2.allergyId());assertEquals(r1.safetyRevision(),r2.safetyRevision());assertEquals(r1.listVersion(),r2.listVersion());
  assertEquals(1L,count("SELECT count(*) FROM allergy_intolerance_versions WHERE command_id=?",cmd));assertEquals(2L,rev(p),"replay never increments again");
  refused("command_id_reused",()->s.record(a,cmd,p,e("S2"),fx.now));
  refused("command_id_reused",()->s.assess(a,cmd,p,"UNKNOWN","SOME_REASON","PATIENT",null,fx.now));
  UUID other=fx.patient();refused("command_id_reused",()->s.record(a,cmd,other,e("S1"),fx.now));
  UUID ac=UUID.randomUUID();UUID q=fx.patient();var as1=s.assess(a,ac,q,"UNKNOWN","SOME_REASON","PATIENT",null,fx.now);
  var as2=s.assess(a,ac,q,"UNKNOWN","SOME_REASON","PATIENT",null,fx.now);assertTrue(as2.replayed());assertEquals(as1.assessmentId(),as2.assessmentId());assertEquals(as1.safetyRevision(),as2.safetyRevision());
  refused("command_id_reused",()->s.assess(a,ac,q,"UNKNOWN","DIFFERENT_REASON","PATIENT",null,fx.now));
  refused("command_id_reused",()->s.record(a,ac,q,e("S1"),fx.now));
  // correction replay
  UUID cc=UUID.randomUUID();var fix=withStatus(e("S1"),"confirmed","inactive","SYNTHETIC_REASON");
  var c1=s.correct(a,cc,r1.allergyId(),1,fix,fx.now);var c2=s.correct(a,cc,r1.allergyId(),1,fix,fx.now);
  assertTrue(c2.replayed());assertEquals(c1.version(),c2.version());assertEquals(c1.safetyRevision(),c2.safetyRevision());
  assertEquals(2L,count("SELECT count(*) FROM allergy_intolerance_versions WHERE allergy_id=?",r1.allergyId()));
 }

 @Test void correctionsAreAppendOnlyVersionedAndEnteredInErrorIsTerminal()throws Exception{
  ready();setup();var a=clinician();UUID p=fx.patient();var s=svc(a);
  var r=s.record(a,UUID.randomUUID(),p,e("S1"),fx.now);UUID id=r.allergyId();
  var second=s.record(a,UUID.randomUUID(),p,e("S2"),fx.now).allergyId();
  refused("stale_version",()->s.correct(a,UUID.randomUUID(),id,5,withStatus(e("S1"),"confirmed","inactive","SYNTHETIC_REASON"),fx.now));
  refused("reason_required",()->s.correct(a,UUID.randomUUID(),id,1,withStatus(e("S1"),"confirmed","inactive",null),fx.now));
  refused("no_change",()->s.correct(a,UUID.randomUUID(),id,1,withStatus(e("S1"),"confirmed","active","SYNTHETIC_REASON"),fx.now));
  refused("invalid_entry",()->s.correct(a,UUID.randomUUID(),id,1,withStatus(e("S1"),"entered-in-error","active","SYNTHETIC_REASON"),fx.now),"FHIR ait-2: no clinicalStatus when entered-in-error");
  refused("not_found",()->s.correct(a,UUID.randomUUID(),UUID.randomUUID(),1,withStatus(e("S1"),"confirmed","inactive","SYNTHETIC_REASON"),fx.now));
  long lv=r.listVersion();
  var c1=s.correct(a,UUID.randomUUID(),id,1,withStatus(e("S1"),"refuted","active","SYNTHETIC_REFUTED"),fx.now);
  assertEquals(2,c1.version());assertTrue(c1.listVersion()>lv,"list_version strictly increases");
  var c2=s.correct(a,UUID.randomUUID(),id,2,withStatus(e("S1"),"entered-in-error",null,"SYNTHETIC_WRONG_PATIENT"),fx.now);assertEquals(3,c2.version());
  refused("entry_closed",()->s.correct(a,UUID.randomUUID(),id,3,withStatus(e("S1"),"confirmed","active","SYNTHETIC_REASON"),fx.now));
  var hist=s.history(a,id,fx.now);var versions=l(hist.get("versions"));
  assertEquals(3,versions.size());assertEquals("confirmed",m(versions.get(0)).get("verificationStatus"));assertEquals("refuted",m(versions.get(1)).get("verificationStatus"));assertNull(m(versions.get(2)).get("clinicalStatus"));
  assertEquals("SYNTHETIC_WRONG_PATIENT",m(versions.get(2)).get("reasonCode"));assertEquals(a.actorId().toString(),m(versions.get(2)).get("recordedBy"));
  assertEquals(3L,count("SELECT count(*) FROM allergy_intolerance_versions WHERE allergy_id=?",id),"nothing was overwritten or deleted");
  // the database itself refuses to rewrite history, for the runtime role and for the owner
  var rt=fx.who(M07_CAPS);
  for(String sql:List.of("UPDATE allergy_intolerance_versions SET verification_status='confirmed' WHERE allergy_id=?","DELETE FROM allergy_intolerance_versions WHERE allergy_id=?"))
   try(Connection c=fx.scoped(rt).open()){assertThrows(SQLException.class,()->exec(c,sql,id));}
  try(Connection c=admin()){assertThrows(SQLException.class,()->exec(c,"UPDATE allergy_intolerance_versions SET substance_code='S9' WHERE allergy_id=?",id));assertThrows(SQLException.class,()->exec(c,"DELETE FROM allergy_assessments WHERE patient_id=?",p));}
  // and refuses a version after entered-in-error even by direct insert
  try(Connection c=admin()){assertThrows(SQLException.class,()->exec(c,"INSERT INTO allergy_intolerance_versions (tenant_id,facility_id,allergy_id,version,command_id,patient_id,intolerance_type,verification_status,clinical_status,substance_system,substance_code,source_type,reason_code,recorded_by,recorded_at,list_version,authorization_ref) VALUES (?,?,?,4,?,?,'allergy','confirmed','active',?,'S1','PATIENT','SYNTHETIC_REASON',?,now(),9,?)",
   fx.tenant,fx.fac,id,UUID.randomUUID(),p,SUBSTANCES,UUID.randomUUID(),AUTH));}
  // the live second entry is untouched; closing the LAST live entry returns the list to UNKNOWN (never to "none")
  assertEquals("HAS_ALLERGIES",summary(a,p).get("assessmentState"));
  var c3=s.correct(a,UUID.randomUUID(),second,1,withStatus(e("S2"),"confirmed","resolved","SYNTHETIC_RESOLVED"),fx.now);
  assertEquals("UNKNOWN",c3.assessmentState());var sum=summary(a,p);assertEquals("UNKNOWN",sum.get("assessmentState"));
  assertEquals("DERIVED_LAST_ENTRY_CLOSED",m(sum.get("assessment")).get("basis"));assertEquals("LAST_ENTRY_CLOSED",m(sum.get("assessment")).get("reasonCode"));
  assertEquals("UNKNOWN",m(s.feed(a,p,fx.now).get("feed")).get("state"));
  // a resolved entry can recur; the list returns to HAS_ALLERGIES
  assertEquals("HAS_ALLERGIES",s.correct(a,UUID.randomUUID(),second,2,withStatus(e("S2"),"confirmed","active","SYNTHETIC_RECURRENCE"),fx.now).assessmentState());
 }

 private AllergyModel.ReconInput recon(String ctx,String declared,String reason,List<Line> lines){return new ReconInput(ctx,UUID.randomUUID(),declared,reason,"EXTERNAL_RECORD","TRANSFER-0001",lines);}

 @Test void reconciliationIsMakerCheckerWithStaleBasisProtectionAndOneAtomicApply()throws Exception{
  ready();setup();var maker=clinician();var checker=clinician();UUID p=fx.patient();var sm=svc(maker);var sc=svc(checker);
  var keep=sm.record(maker,UUID.randomUUID(),p,e("S1"),fx.now).allergyId();var drop=sm.record(maker,UUID.randomUUID(),p,e("S2"),fx.now).allergyId();
  long lvBefore=((Number)summary(maker,p).get("listVersion")).longValue();long revBefore=rev(p);
  // every live entry must be reviewed
  refused("unreviewed_entries",()->sm.prepareReconciliation(maker,UUID.randomUUID(),p,recon("ADMISSION","HAS_ALLERGIES",null,List.of(new Line("CONFIRM_CURRENT",keep,1,null,null))),fx.now));
  refused("stale_basis",()->sm.prepareReconciliation(maker,UUID.randomUUID(),p,recon("ADMISSION","HAS_ALLERGIES",null,List.of(new Line("CONFIRM_CURRENT",keep,9,null,null),new Line("CONFIRM_CURRENT",drop,1,null,null))),fx.now));
  refused("reason_required",()->sm.prepareReconciliation(maker,UUID.randomUUID(),p,recon("ADMISSION","HAS_ALLERGIES",null,List.of(new Line("CONFIRM_CURRENT",keep,1,null,null),new Line("REFUTE",drop,1,null,null))),fx.now));
  refused("declared_state_conflict",()->sm.prepareReconciliation(maker,UUID.randomUUID(),p,recon("ADMISSION","NO_KNOWN_ALLERGIES",null,List.of(new Line("CONFIRM_CURRENT",keep,1,null,null),new Line("CONFIRM_CURRENT",drop,1,null,null))),fx.now));
  refused("duplicate_active_entry",()->sm.prepareReconciliation(maker,UUID.randomUUID(),p,recon("ADMISSION","HAS_ALLERGIES",null,List.of(new Line("CONFIRM_CURRENT",keep,1,null,null),new Line("CONFIRM_CURRENT",drop,1,null,null),new Line("ADD_INCOMING",null,null,null,e("S1")))),fx.now));
  refused("permission_denied",()->{var ro=fx.who(Set.of("allergy:read","allergy:reconcile:check"));svc(ro).prepareReconciliation(ro,UUID.randomUUID(),p,recon("ADMISSION","HAS_ALLERGIES",null,List.of()),fx.now);});
  Entry incoming=e("S3");UUID prep=UUID.randomUUID();
  var lines=List.of(new Line("CONFIRM_CURRENT",keep,1,null,null),new Line("RESOLVE",drop,1,"SYNTHETIC_NO_LONGER_PRESENT",null),new Line("ADD_INCOMING",null,null,null,incoming));
  var in=recon("ADMISSION","HAS_ALLERGIES",null,lines);
  var prepared=sm.prepareReconciliation(maker,prep,p,in,fx.now);assertEquals("SUBMITTED",prepared.status());assertEquals(lvBefore,prepared.basisListVersion());
  assertTrue(sm.prepareReconciliation(maker,prep,p,in,fx.now).replayed());
  assertEquals(lvBefore,((Number)summary(maker,p).get("listVersion")).longValue(),"nothing changes until a checker confirms");assertEquals(revBefore,rev(p));
  refused("conflict",()->sm.prepareReconciliation(maker,UUID.randomUUID(),p,new ReconInput("ADMISSION",in.contextRef(),"HAS_ALLERGIES",null,"EXTERNAL_RECORD","TRANSFER-0001",lines),fx.now));
  // maker-checker: the maker cannot confirm or reject; a checker without the capability cannot either
  var noCheckCap=fx.who(Set.of("allergy:read","allergy:reconcile"));
  refused("permission_denied",()->svc(noCheckCap).decideReconciliation(noCheckCap,UUID.randomUUID(),prepared.reconciliationId(),"CONFIRM",null,fx.now));
  // V1219: a second person is asked for only where the hospital switched the rule on.
  try(Connection on=admin()){exec(on,"INSERT INTO clinical_workflow_rules(tenant_id,facility_id,rule_key,version,command_id,enabled,reason_code,changed_by,changed_at) VALUES(?,?,'allergy.reconciliation_second_person',1,gen_random_uuid(),true,'HOSPITAL_POLICY',gen_random_uuid(),now())",fx.tenant,fx.fac);}
  var sameActorAsChecker=new TrustedAccessContext(fx.tenant,fx.fac,maker.actorId(),M07_CAPS,Set.of());
  refused("maker_checker_violation",()->svc(sameActorAsChecker).decideReconciliation(sameActorAsChecker,UUID.randomUUID(),prepared.reconciliationId(),"CONFIRM",null,fx.now));
  refused("maker_checker_violation",()->svc(sameActorAsChecker).decideReconciliation(sameActorAsChecker,UUID.randomUUID(),prepared.reconciliationId(),"REJECT","SYNTHETIC_REASON",fx.now));
  assertEquals("SUBMITTED",str("SELECT status FROM allergy_reconciliations WHERE reconciliation_id=?",prepared.reconciliationId()));
  // direct SQL as the maker: the database refuses (checker = maker), and a forged decided_by is refused by the row policy
  try(Connection c=fx.scoped(sameActorAsChecker).open()){assertThrows(SQLException.class,()->exec(c,"UPDATE allergy_reconciliations SET status='CONFIRMED',decided_by=?,decided_at=now(),decision_command_id=?,applied_list_version=99 WHERE reconciliation_id=?",maker.actorId(),UUID.randomUUID(),prepared.reconciliationId()));}
  try(Connection c=fx.scoped(checker).open()){assertThrows(SQLException.class,()->exec(c,"UPDATE allergy_reconciliations SET status='CONFIRMED',decided_by=?,decided_at=now(),decision_command_id=?,applied_list_version=99 WHERE reconciliation_id=?",UUID.randomUUID(),UUID.randomUUID(),prepared.reconciliationId()),"decided_by must be the acting identity");}
  try(Connection c=fx.scoped(checker).open()){assertThrows(SQLException.class,()->exec(c,"UPDATE allergy_reconciliations SET declared_state='NO_KNOWN_ALLERGIES' WHERE reconciliation_id=?",prepared.reconciliationId()),"content is immutable (and not even granted)");}
  assertEquals(0L,count("SELECT count(*) FROM allergy_reconciliations WHERE status<>'SUBMITTED' AND patient_id=?",p));
  // the checker confirms: one list version, one safety revision, all changes atomic
  UUID dec=UUID.randomUUID();var done=sc.decideReconciliation(checker,dec,prepared.reconciliationId(),"CONFIRM",null,fx.now);
  assertEquals("CONFIRMED",done.status());assertEquals(lvBefore+1,done.listVersion());assertEquals(revBefore+1,done.safetyRevision());assertEquals(revBefore+1,rev(p));
  var sum=summary(checker,p);assertEquals(lvBefore+1,((Number)sum.get("listVersion")).longValue());assertEquals("RECONCILIATION",m(sum.get("assessment")).get("basis"));
  Map<String,String> byCode=new HashMap<>();for(Object o:l(sum.get("entries"))){var en=m(o);byCode.put((String)m(en.get("substance")).get("code"),en.get("clinicalStatus")+"/"+en.get("version")+"/"+en.get("reconciliationId"));}
  assertTrue(byCode.get("S1").startsWith("active/1/null"));assertTrue(byCode.get("S2").startsWith("resolved/2/"+prepared.reconciliationId()));assertTrue(byCode.get("S3").startsWith("active/1/"+prepared.reconciliationId()));
  assertEquals(1L,count("SELECT count(DISTINCT list_version) FROM allergy_intolerance_versions WHERE reconciliation_id=?",prepared.reconciliationId()),"all applied rows share one list version");
  assertEquals(2L,count("SELECT count(*) FROM allergy_intolerance_versions WHERE reconciliation_id=?",prepared.reconciliationId()));
  assertEquals(checker.actorId().toString(),str("SELECT decided_by::text FROM allergy_reconciliations WHERE reconciliation_id=?",prepared.reconciliationId()));
  assertEquals(maker.actorId().toString(),str("SELECT prepared_by::text FROM allergy_reconciliations WHERE reconciliation_id=?",prepared.reconciliationId()));
  assertTrue(sc.decideReconciliation(checker,dec,prepared.reconciliationId(),"CONFIRM",null,fx.now).replayed(),"decision replay");
  refused("reconciliation_closed",()->sc.decideReconciliation(checker,UUID.randomUUID(),prepared.reconciliationId(),"CONFIRM",null,fx.now));
  refused("command_id_reused",()->sc.decideReconciliation(checker,dec,prepared.reconciliationId(),"REJECT","SYNTHETIC_REASON",fx.now));
  try(Connection c=admin()){assertThrows(SQLException.class,()->exec(c,"UPDATE allergy_reconciliations SET status='REJECTED' WHERE reconciliation_id=?",prepared.reconciliationId()));assertThrows(SQLException.class,()->exec(c,"INSERT INTO allergy_reconciliation_lines (tenant_id,facility_id,reconciliation_id,line_no,allergy_id,observed_version,disposition) VALUES (?,?,?,50,?,1,'CONFIRM_CURRENT')",fx.tenant,fx.fac,prepared.reconciliationId(),keep));}
  assertEquals("1,2,3",str("SELECT string_agg(aggregate_revision::text,',' ORDER BY aggregate_revision) FROM clinical_outbox WHERE aggregate_type='allergy_list' AND aggregate_id=?",p));
 }

 @Test void staleBasisRejectRollbackAndCancel()throws Exception{
  ready();setup();var maker=clinician();var checker=clinician();UUID p=fx.patient();var sm=svc(maker);var sc=svc(checker);
  var a1=sm.record(maker,UUID.randomUUID(),p,e("S1"),fx.now).allergyId();
  var lines=List.of(new Line("CONFIRM_CURRENT",a1,1,null,null));
  var prep=sm.prepareReconciliation(maker,UUID.randomUUID(),p,recon("TRANSFER","HAS_ALLERGIES",null,lines),fx.now);
  // the list changes after the maker looked: the confirmation is voided, nothing is applied
  sm.record(maker,UUID.randomUUID(),p,e("S2"),fx.now);
  long lv=((Number)summary(maker,p).get("listVersion")).longValue();long rv=rev(p);long outbox=count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=?",p);
  refused("stale_basis",()->sc.decideReconciliation(checker,UUID.randomUUID(),prep.reconciliationId(),"CONFIRM",null,fx.now));
  assertEquals(lv,((Number)summary(maker,p).get("listVersion")).longValue());assertEquals(rv,rev(p));assertEquals(outbox,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=?",p));assertEquals("SUBMITTED",str("SELECT status FROM allergy_reconciliations WHERE reconciliation_id=?",prep.reconciliationId()));
  refused("invalid_decision",()->sc.decideReconciliation(checker,UUID.randomUUID(),prep.reconciliationId(),"REJECT",null,fx.now));
  assertEquals("REJECTED",sc.decideReconciliation(checker,UUID.randomUUID(),prep.reconciliationId(),"REJECT","SYNTHETIC_STALE",fx.now).status());
  assertEquals(rv,rev(p),"a rejection changes no allergy data and no revision");
  // atomic rollback after partial work: declared state invalid only at apply time (the NKA claim meets a live entry that is not part of the lines)
  UUID q=fx.patient();var b1=sm.record(maker,UUID.randomUUID(),q,e("S1"),fx.now).allergyId();
  var prep2=sm.prepareReconciliation(maker,UUID.randomUUID(),q,recon("DISCHARGE","NO_KNOWN_ALLERGIES",null,List.of(new Line("RESOLVE",b1,1,null,null))),fx.now);
  sc.decideReconciliation(checker,UUID.randomUUID(),prep2.reconciliationId(),"CONFIRM",null,fx.now);   // resolves the entry and asserts none: allowed
  assertEquals("NO_KNOWN_ALLERGIES",summary(maker,q).get("assessmentState"));
  // cancel is the maker's alone
  var prep3=sm.prepareReconciliation(maker,UUID.randomUUID(),q,recon("DISCHARGE","NO_KNOWN_ALLERGIES",null,List.of()),fx.now);
  refused("permission_denied",()->sc.decideReconciliation(checker,UUID.randomUUID(),prep3.reconciliationId(),"CANCEL",null,fx.now));
  assertEquals("CANCELLED",sm.decideReconciliation(maker,UUID.randomUUID(),prep3.reconciliationId(),"CANCEL",null,fx.now).status());
  var list=m(sm.reconciliations(maker,q,fx.now));assertEquals(2,l(list.get("reconciliations")).size());
 }

 @Test void databaseInvariantsHoldEvenAgainstDirectSql()throws Exception{
  ready();setup();var a=clinician();UUID p=fx.patient();var s=svc(a);
  s.record(a,UUID.randomUUID(),p,e("S1"),fx.now);
  // NKA over a live entry: refused at commit whatever the write order
  try(Connection c=fx.scoped(a).open()){
   exec(c,"INSERT INTO allergy_assessments (tenant_id,facility_id,assessment_id,command_id,patient_id,kind,basis,source_type,recorded_by,recorded_at,list_version,safety_revision,authorization_ref) VALUES (?,?,?,?,?,'NO_KNOWN_ALLERGIES','EXPLICIT','PATIENT',?,now(),3,9,?)",fx.tenant,fx.fac,UUID.randomUUID(),UUID.randomUUID(),p,a.actorId(),AUTH);
   String asm=null;
   try(PreparedStatement q=c.prepareStatement("SELECT assessment_id::text FROM allergy_assessments WHERE patient_id=? AND kind='NO_KNOWN_ALLERGIES'")){q.setObject(1,p);try(ResultSet r=q.executeQuery()){r.next();asm=r.getString(1);}}
   exec(c,"UPDATE allergy_list_state SET list_version=list_version+1,assessment_state='NO_KNOWN_ALLERGIES',assessment_id=?::uuid WHERE patient_id=?",asm,p);
   assertThrows(SQLException.class,c::commit);
  }
  // assessments: the explicit NKA act cannot be system derived; UNKNOWN needs a reason; HAS_ALLERGIES cannot be explicit
  for(String bad:List.of("'NO_KNOWN_ALLERGIES','DERIVED_ENTRY_RECORDED','SYSTEM_DERIVED'","'UNKNOWN','EXPLICIT','PATIENT'","'HAS_ALLERGIES','EXPLICIT','PATIENT'")){
   try(Connection c=admin()){assertThrows(SQLException.class,()->exec(c,"INSERT INTO allergy_assessments (tenant_id,facility_id,assessment_id,command_id,patient_id,kind,basis,source_type,recorded_by,recorded_at,list_version,safety_revision,authorization_ref) VALUES (?,?,?,?,?,"+bad+",?,now(),77,9,?)",fx.tenant,fx.fac,UUID.randomUUID(),UUID.randomUUID(),p,UUID.randomUUID(),AUTH));}
  }
  // FHIR ait-1/ait-2 and coded/text shape are table constraints, not only service rules
  for(String bad:List.of("'confirmed',NULL,'urn:x','C1',NULL","'entered-in-error','active','urn:x','C1',NULL","'confirmed','active',NULL,NULL,NULL","'confirmed','active','urn:x',NULL,NULL","'confirmed','active','urn:x','C1','text'")){
   try(Connection c=admin()){assertThrows(SQLException.class,()->exec(c,"INSERT INTO allergy_intolerance_versions (tenant_id,facility_id,allergy_id,version,command_id,patient_id,intolerance_type,verification_status,clinical_status,substance_system,substance_code,substance_text,source_type,recorded_by,recorded_at,list_version,authorization_ref) VALUES (?,?,?,1,?,?,'allergy',"+bad+",'PATIENT',?,now(),50,?)",fx.tenant,fx.fac,UUID.randomUUID(),UUID.randomUUID(),p,UUID.randomUUID(),AUTH));}
  }
  // version skipping and head tampering
  try(Connection c=admin()){assertThrows(SQLException.class,()->exec(c,"INSERT INTO allergy_intolerance_versions (tenant_id,facility_id,allergy_id,version,command_id,patient_id,intolerance_type,verification_status,clinical_status,substance_system,substance_code,source_type,reason_code,recorded_by,recorded_at,list_version,authorization_ref) VALUES (?,?,?,3,?,?,'allergy','confirmed','active','urn:x','C1','PATIENT','SYNTHETIC_REASON',?,now(),50,?)",fx.tenant,fx.fac,UUID.randomUUID(),UUID.randomUUID(),p,UUID.randomUUID(),AUTH));}
  try(Connection c=fx.scoped(a).open()){assertThrows(SQLException.class,()->exec(c,"UPDATE allergy_list_state SET list_version=list_version+5 WHERE patient_id=?",p));}
  try(Connection c=fx.scoped(a).open()){assertThrows(SQLException.class,()->exec(c,"DELETE FROM allergy_list_state WHERE patient_id=?",p));}
  assertEquals("HAS_ALLERGIES",summary(a,p).get("assessmentState"));
 }

 @Test void theM26ProjectionIsMonotonicDeterministicAndNeverInventsAnEmptyList()throws Exception{
  ready();setup();var a=clinician();UUID p=fx.patient();var s=svc(a);
  var r1=s.record(a,UUID.randomUUID(),p,e("S1"),fx.now);var f1=s.feed(a,p,fx.now);
  assertEquals("READY",f1.get("feedStatus"));var feed1=m(f1.get("feed"));
  assertEquals(Set.of("sourceEventId","sourceVersion","allergenCodes","verifiedAt"),feed1.keySet(),"exactly the M26 AllergyFeed properties (additionalProperties:false)");
  assertEquals(List.of("SYNTH_ONE"),feed1.get("allergenCodes"));assertEquals(r1.listVersion(),feed1.get("sourceVersion"));
  assertEquals(feed1,m(s.feed(a,p,fx.now).get("feed")),"deterministic: re-pulling the same version is an M26 idempotent already_applied");
  s.record(a,UUID.randomUUID(),p,e("S2"),fx.now);var feed2=m(s.feed(a,p,fx.now).get("feed"));
  assertEquals(List.of("SYNTH_ONE","SYNTH_TWO"),feed2.get("allergenCodes"));assertTrue(((Number)feed2.get("sourceVersion")).longValue()>((Number)feed1.get("sourceVersion")).longValue());assertNotEquals(feed1.get("sourceEventId"),feed2.get("sourceEventId"));
  for(Object code:l(feed2.get("allergenCodes")))assertTrue(AllergyFeedProjection.M26_CODE.matcher((String)code).matches());
  // refuted entries are excluded by the governed policy; excluding EVERYTHING must not become "none"
  UUID id1=l(summary(a,p).get("entries")).stream().map(o->m(o)).filter(x->"S1".equals(m(x.get("substance")).get("code"))).map(x->UUID.fromString((String)x.get("allergyId"))).findFirst().orElseThrow();
  UUID id2=l(summary(a,p).get("entries")).stream().map(o->m(o)).filter(x->"S2".equals(m(x.get("substance")).get("code"))).map(x->UUID.fromString((String)x.get("allergyId"))).findFirst().orElseThrow();
  s.correct(a,UUID.randomUUID(),id1,1,withStatus(e("S1"),"refuted","active","SYNTHETIC_REFUTED"),fx.now);
  assertEquals(List.of("SYNTH_TWO"),m(s.feed(a,p,fx.now).get("feed")).get("allergenCodes"));
  s.correct(a,UUID.randomUUID(),id2,1,withStatus(e("S2"),"confirmed","inactive","SYNTHETIC_INACTIVE"),fx.now);
  var withdrawal=s.feed(a,p,fx.now);assertEquals("READY",withdrawal.get("feedStatus"));assertEquals("UNKNOWN",m(withdrawal.get("feed")).get("state"));
  // an included entry without a governed mapping (coded or free text) sends a blocking version rather than being dropped or sending nothing
  var b=e("S1");var text=new Entry(b.type(),null,b.criticality(),b.verificationStatus(),b.clinicalStatus(),null,null,null,null,"Synthetic free text",b.reactions(),null,"PATIENT",null,null);
  for(Entry unmappable:List.of(e("S9"),text)){
   UUID q=fx.patient();s.assess(a,UUID.randomUUID(),q,"NO_KNOWN_ALLERGIES",null,"PATIENT",null,fx.now);
   s.record(a,UUID.randomUUID(),q,unmappable,fx.now);
   var unmapped=s.feed(a,q,fx.now);assertEquals("READY",unmapped.get("feedStatus"));assertEquals("UNMAPPED_ENTRY",unmapped.get("reason"));
   var sent=m(unmapped.get("feed"));assertEquals("WITHDRAWN",sent.get("state"));assertEquals(List.of(),sent.get("allergenCodes"));assertEquals(2L,sent.get("sourceVersion"));
   assertEquals(1,count("SELECT count(*) FROM m07_nutrition_feed_events WHERE patient_id=? AND list_version=2 AND projection=?::jsonb",q,SafetyJson.render(unmapped)));
   // The kitchen reads what cannot be translated in the words of the record; a person there confirms the diet against them (M26 V015).
   assertEquals(List.of(unmappable.substanceText()!=null?unmappable.substanceText():unmappable.substanceDisplay()),sent.get("allergyWords"));
  }
  // a code map approved later reaches nutrition with the next confirmed reconciliation, under a new version and event id
  UUID w=fx.patient();var blocked=s.record(a,UUID.randomUUID(),w,e("S9"),fx.now);var before=m(s.feed(a,w,fx.now).get("feed"));
  fx.activate(SafetyGovernedConfig.M07_FEED_CODE_MAP,Map.of("consumer","M26","mappings",List.of(Map.of("system",SUBSTANCES,"code","S9","feedCode","SYNTH_NINE"))));
  var maker=clinician();var checker=clinician();
  var prepared=svc(maker).prepareReconciliation(maker,UUID.randomUUID(),w,recon("ADMISSION","HAS_ALLERGIES",null,List.of(new Line("CONFIRM_CURRENT",blocked.allergyId(),1,null,null))),fx.now);
  svc(checker).decideReconciliation(checker,UUID.randomUUID(),prepared.reconciliationId(),"CONFIRM",null,fx.now);
  var verified=m(s.feed(a,w,fx.now).get("feed"));
  assertEquals(List.of("SYNTH_NINE"),verified.get("allergenCodes"));assertFalse(verified.containsKey("state"));assertEquals(blocked.listVersion()+1,verified.get("sourceVersion"));assertNotEquals(before.get("sourceEventId"),verified.get("sourceEventId"));
  // pure-logic checks of the projection rules
  var head=new AllergyFeedProjection.HeadView("HAS_ALLERGIES",4,fx.now);
  var pol=feedPolicyPayload();var map=feedMapPayload();
  assertEquals("REASSESSMENT_REQUIRED",AllergyFeedProjection.project(fx.tenant,p,head,List.of(),pol,map).reason());
  var unconfigured=AllergyFeedProjection.project(fx.tenant,p,head,List.of(),null,map);
  assertEquals("FEED_UNCONFIGURED",unconfigured.reason());assertEquals("WITHDRAWN",unconfigured.feed().get("state"));
  assertEquals("NOT_ASSESSED",AllergyFeedProjection.project(fx.tenant,p,null,List.of(),pol,map).reason());
  assertTrue(AllergyFeedProjection.project(fx.tenant,p,new AllergyFeedProjection.HeadView("NO_KNOWN_ALLERGIES",2,fx.now),List.of(),pol,map).ready());
  assertEquals("UNKNOWN",AllergyFeedProjection.project(fx.tenant,p,new AllergyFeedProjection.HeadView("UNKNOWN",2,fx.now),List.of(),null,null).feed().get("state"));
 }

 @Test void outboxEventsAreTransactionalOrderedAndMinimal()throws Exception{
  ready();setup();var a=clinician();UUID p=fx.patient();var s=svc(a);
  s.record(a,UUID.randomUUID(),p,e("S1"),fx.now);s.assess(a,UUID.randomUUID(),fx.patient(),"UNKNOWN","SOME_REASON","PATIENT",null,fx.now);
  var id=UUID.fromString((String)m(l(summary(a,p).get("entries")).get(0)).get("allergyId"));
  s.correct(a,UUID.randomUUID(),id,1,withStatus(e("S1"),"confirmed","inactive","SYNTHETIC_REASON"),fx.now);
  assertEquals("1,2",str("SELECT string_agg(aggregate_revision::text,',' ORDER BY aggregate_revision) FROM clinical_outbox WHERE aggregate_type='allergy_list' AND aggregate_id=?",p),"list versions are strictly +1 per patient");
  assertEquals("2,3",str("SELECT string_agg(aggregate_revision::text,',' ORDER BY aggregate_revision) FROM clinical_outbox WHERE aggregate_type='patient_safety' AND aggregate_id=?",p));
  var payload=SafetyJson.parseObject(str("SELECT payload::text FROM clinical_outbox WHERE aggregate_type='allergy_list' AND aggregate_id=? AND aggregate_revision=2",p));
  assertEquals(Set.of("patientId","listVersion","assessmentState","safetyRevision"),payload.keySet(),"no allergen, no reaction, no code in the event");
  // refusals leave no event, no row and no revision
  s.record(a,UUID.randomUUID(),p,e("S2"),fx.now);
  long ev=count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=?",p),rv=rev(p),vs=count("SELECT count(*) FROM allergy_intolerance_versions WHERE patient_id=?",p);
  refused("duplicate_active_entry",()->s.record(a,UUID.randomUUID(),p,e("S2"),fx.now));
  assertEquals(ev,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=?",p));assertEquals(rv,rev(p));assertEquals(vs,count("SELECT count(*) FROM allergy_intolerance_versions WHERE patient_id=?",p));
 }

 @Test void idorForgedScopeWrongRoleAndAuditAreEnforced()throws Exception{
  ready();setup();var a=clinician();UUID p=fx.patient();var s=svc(a);
  var r=s.record(a,UUID.randomUUID(),p,e("S1"),fx.now);
  var otherFacility=fx.who(fx.tenant,fx.fac2,M07_CAPS);var otherTenant=fx.who(fx.tenant2,fx.fac3,M07_CAPS);
  for(var x:List.of(otherFacility,otherTenant)){
   var sx=svc(x);
   refused("not_found",()->sx.summary(x,p,fx.now));refused("not_found",()->sx.record(x,UUID.randomUUID(),p,e("S2"),fx.now));refused("not_found",()->sx.feed(x,p,fx.now));
   refused("not_found",()->sx.correct(x,UUID.randomUUID(),r.allergyId(),1,withStatus(e("S1"),"confirmed","inactive","SYNTHETIC_REASON"),fx.now));
   refused("not_found",()->sx.history(x,r.allergyId(),fx.now));refused("not_found",()->sx.assess(x,UUID.randomUUID(),p,"UNKNOWN","SOME_REASON","PATIENT",null,fx.now));
   refused("not_found",()->sx.decideReconciliation(x,UUID.randomUUID(),UUID.randomUUID(),"REJECT","SYNTHETIC_REASON",fx.now));
  }
  assertEquals(1L,count("SELECT count(*) FROM allergy_intolerance_versions WHERE patient_id=?",p),"the intruders changed nothing");
  // wrong role
  var nurse=fx.who(Set.of("allergy:read"));var sn=svc(nurse);
  refused("permission_denied",()->sn.record(nurse,UUID.randomUUID(),p,e("S2"),fx.now));refused("permission_denied",()->sn.assess(nurse,UUID.randomUUID(),p,"UNKNOWN","SOME_REASON","PATIENT",null,fx.now));
  refused("permission_denied",()->sn.feed(nurse,p,fx.now));refused("permission_denied",()->sn.correct(nurse,UUID.randomUUID(),r.allergyId(),1,withStatus(e("S1"),"confirmed","inactive","SYNTHETIC_REASON"),fx.now));
  refused("permission_denied",()->svc(fx.who(Set.of())).summary(fx.who(Set.of()),p,fx.now));
  assertNotNull(sn.summary(nurse,p,fx.now));
  // forged scope: a runtime transaction bound to another tenant sees nothing of this patient's allergy data
  for(String table:List.of("allergy_intolerance_versions","allergy_assessments","allergy_list_state","patient_safety_state","safety_revision_log")){
   try(Connection c=fx.scoped(otherTenant).open();PreparedStatement q=c.prepareStatement("SELECT count(*) FROM "+table+" WHERE patient_id=?")){q.setObject(1,p);try(ResultSet rs=q.executeQuery()){rs.next();assertEquals(0L,rs.getLong(1),table);}}
  }
  try(Connection c=fx.scoped(otherTenant).open();PreparedStatement q=c.prepareStatement("SELECT count(*) FROM safety_command_audit WHERE tenant_id<>?")){q.setObject(1,fx.tenant2);try(ResultSet rs=q.executeQuery()){rs.next();assertEquals(0L,rs.getLong(1),"an intruder sees only its own audit rows (its probes), never another tenant's");}}
  assertTrue(count("SELECT count(*) FROM safety_command_audit WHERE tenant_id=? AND patient_id IS NULL AND outcome='REFUSED' AND detail_code='not_found'",fx.tenant2)>=1,"probes of foreign patients are audited under the prober's own scope without storing the probed id");
  // audit: OK rows for commands and reads, REFUSED rows for denials (independent transaction), chain intact
  assertTrue(count("SELECT count(*) FROM safety_command_audit WHERE patient_id=? AND outcome='OK' AND operation='allergy.record'",p)==1);
  assertTrue(count("SELECT count(*) FROM safety_command_audit WHERE patient_id=? AND outcome='OK' AND operation='allergy.read.summary'",p)>=1,"reads are audited");
  assertTrue(count("SELECT count(*) FROM safety_command_audit WHERE patient_id=? AND outcome='REFUSED' AND detail_code='permission_denied'",p)>=4,"denials are audited even though their transaction rolled back");
  try(Connection c=admin()){assertNull(SafetyAudit.firstBreak(c,fx.tenant,fx.fac,p));}
  // a merged patient is refused
  UUID other=fx.patient();
  try(Connection c=admin()){c.setAutoCommit(false);exec(c,"SET LOCAL session_replication_role = replica");exec(c,"UPDATE patient_master_index SET identity_status='MERGED',merged_into_patient_id=?,revision=2 WHERE patient_id=?",p,other);c.commit();}
  refused("patient_merged",()->s.record(a,UUID.randomUUID(),other,e("S1"),fx.now));
  refused("patient_merged",()->s.assess(a,UUID.randomUUID(),other,"UNKNOWN","SOME_REASON","PATIENT",null,fx.now));
 }

 @Test void concurrentWritersStayConsistentAndNoKnownAllergiesNeverCoexistsWithALiveEntry()throws Exception{
  ready();setup();var a=clinician();var pool=Executors.newFixedThreadPool(4);
  // same patient, different substances: both succeed with distinct consecutive list versions
  UUID p=fx.patient();var b=new CyclicBarrier(2);List<Future<Long>> fs=new ArrayList<>();
  for(String code:List.of("S1","S2"))fs.add(pool.submit(()->{b.await(10,TimeUnit.SECONDS);return svc(a).record(a,UUID.randomUUID(),p,e(code),fx.now).listVersion();}));
  Set<Long> got=new TreeSet<>();for(var f:fs)got.add(f.get(30,TimeUnit.SECONDS));assertEquals(new TreeSet<>(List.of(1L,2L)),got);
  // same patient, same substance: exactly one wins
  UUID q=fx.patient();var b2=new CyclicBarrier(2);List<Future<String>> gs=new ArrayList<>();
  for(int i=0;i<2;i++)gs.add(pool.submit(()->{b2.await(10,TimeUnit.SECONDS);try{svc(a).record(a,UUID.randomUUID(),q,e("S1"),fx.now);return "ok";}catch(SafetyRefused x){return x.code();}}));
  List<String> out=new ArrayList<>();for(var f:gs)out.add(f.get(30,TimeUnit.SECONDS));Collections.sort(out);assertEquals(List.of("duplicate_active_entry","ok"),out);
  // NKA assertion racing a new entry: either order is valid, the combination never is
  for(int i=0;i<15;i++){
   UUID r=fx.patient();var b3=new CyclicBarrier(2);
   var f1=pool.submit(()->{b3.await(10,TimeUnit.SECONDS);try{svc(a).assess(a,UUID.randomUUID(),r,"NO_KNOWN_ALLERGIES",null,"PATIENT",null,fx.now);return "nka";}catch(SafetyRefused x){return x.code();}});
   var f2=pool.submit(()->{b3.await(10,TimeUnit.SECONDS);try{svc(a).record(a,UUID.randomUUID(),r,e("S1"),fx.now);return "entry";}catch(SafetyRefused x){return x.code();}});
   String o1=f1.get(30,TimeUnit.SECONDS),o2=f2.get(30,TimeUnit.SECONDS);
   assertEquals("entry",o2);assertTrue(o1.equals("nka")||o1.equals("active_entries_exist"),o1);
   String state=str("SELECT assessment_state FROM allergy_list_state WHERE patient_id=?",r);assertEquals("HAS_ALLERGIES",state,"the entry always wins the final state");
   assertEquals(0L,count("SELECT count(*) FROM allergy_list_state WHERE patient_id=? AND assessment_state='NO_KNOWN_ALLERGIES'",r));
  }
  pool.shutdown();
 }

 @Test void r01FiftyPairedAllergyWritesAndStubDependentDecisionsNeverSeeAStaleState()throws Exception{
  ready();setup();var a=clinician();UUID p=fx.patient();var pool=Executors.newFixedThreadPool(2);
  svc(a).assess(a,UUID.randomUUID(),p,"UNKNOWN","SOME_REASON","PATIENT",null,fx.now);
  for(int i=0;i<50;i++){
   var barrier=new CyclicBarrier(2);final int n=i;
   // allergy writer: flips the explicit state; the dependent writer (stub for M08) decides under the lock and records what it saw
   Future<?> writer=pool.submit(()->{barrier.await(10,TimeUnit.SECONDS);svc(a).assess(a,UUID.randomUUID(),p,n%2==0?"NO_KNOWN_ALLERGIES":"UNKNOWN","SOME_REASON","PATIENT",null,fx.now);return null;});
   Future<long[]> dependent=pool.submit(()->{barrier.await(10,TimeUnit.SECONDS);return fx.inTx(a,c->{
    var snap=PatientSafetyState.lockAndRead(c,a,p,List.of("m07.allergy_status"),fx.now);
    long headVersion;String headState;
    try(PreparedStatement q=c.prepareStatement("SELECT list_version,assessment_state FROM allergy_list_state WHERE patient_id=?")){q.setObject(1,p);try(ResultSet r=q.executeQuery()){r.next();headVersion=r.getLong(1);headState=r.getString(2);}}
    // what the guard saw in the platform must be exactly what the module state says in the same locked view
    assertEquals(headVersion,snap.inputs().get(0).entityVersion());assertEquals(headState,snap.inputs().get(0).state());
    return new long[]{snap.safetyRevision(),headVersion};});});
   writer.get(30,TimeUnit.SECONDS);long[] seen=dependent.get(30,TimeUnit.SECONDS);
   assertTrue(seen[0]>=2&&seen[1]>=1);
  }
  pool.shutdown();assertEquals(52L,rev(p));
 }
}
