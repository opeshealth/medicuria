package org.medicuria.registration;

import java.nio.charset.StandardCharsets;
import java.security.*;
import java.sql.Timestamp;
import java.sql.*;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/** M01 decisions 7 and 19 (V172 + R172) on a REAL PostgreSQL 18.6 as the restricted runtime role. Synthetic data only. */
final class PatientReversalAndProofPgIntegrationTest {
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private static final Set<String> CAPS=Set.of("patient:register","patient:read","patient:identity-review","patient:identity-verify","patient:merge-request","patient:merge-decide","patient:update","patient:identity-proof");
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID();
 private final Instant t0=Instant.now().truncatedTo(ChronoUnit.MICROS).minusSeconds(3600);
 private final TrustedAccessContext maker=who(fac,CAPS),checker=who(fac,CAPS),clerk=who(fac,Set.of("patient:identity-proof"));
 private TrustedAccessContext who(UUID f,Set<String> caps){return new TrustedAccessContext(tenant,f,UUID.randomUUID(),caps,Set.of());}
 private static void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i] instanceof Instant t?Timestamp.from(t):a[i]);s.executeUpdate();}}
 private String text(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){return r.next()?r.getString(1):null;}}}
 private long count(String sql,Object...a)throws SQLException{return Long.parseLong(text(sql,a));}
 private RegistrationJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 private PatientIdentityJdbc svc(TrustedAccessContext a){return new PatientIdentityJdbc(scoped(a));}
 private PatientMergeReversal rev(TrustedAccessContext a){return new PatientMergeReversal(scoped(a));}
 private static String refused(Runnable r){return assertThrows(PatientIdentityJdbc.Refused.class,r::run).code();}
 private void start()throws SQLException{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   for(UUID f:List.of(fac,fac2))exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,f,"R-"+f);
  }
 }
 private UUID register(TrustedAccessContext a,String name,LocalDate dob){
  var draft=new RegistrationDraft(name,dob,null,dob==null?RegistrationDraft.BirthInformation.UNKNOWN:RegistrationDraft.BirthInformation.KNOWN,"en",true,RegistrationDraft.AdministrativeSex.FEMALE);
  var cmd=new RegistrationCommand(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),new byte[32],draft,t0);
  assertEquals(RegistrationJdbc.State.COMMITTED,new RegistrationJdbc(scoped(a)).create(a,cmd,true,true,true,false,t0).state());
  return cmd.patientId();
 }
 private UUID register(String name){return register(maker,name,LocalDate.of(1990,5,17));}
 private void merge(UUID source,UUID target,Instant at){
  UUID req=UUID.randomUUID();svc(maker).requestMerge(maker,UUID.randomUUID(),req,source,target,"evidence-ref-merge",at);
  svc(checker).decideMerge(checker,UUID.randomUUID(),req,true,"CONFIRMED_SAME",at);
 }
 private String digest(UUID s){return (String)rev(checker).preview(checker,s).get("impactDigest");}
 private UUID propose(UUID s,Instant at){return rev(maker).request(maker,UUID.randomUUID(),UUID.randomUUID(),s,"evidence-ref-unmerge",digest(s),at).requestId();}
 private void diagnosis(UUID id,UUID patient,Instant at)throws SQLException{
  try(Connection c=admin()){exec(c,"INSERT INTO encounter_diagnoses(tenant_id,facility_id,diagnosis_id,command_id,encounter_id,patient_id,code_system,code,display,certainty,diagnosis_role,status,source,recorded_by,recorded_at) VALUES(?,?,?,?,?,?,'ICD-10','Z00','synthetic','CONFIRMED','PRIMARY','ACTIVE','CLINICIAN_ENTERED',?,?)",
   tenant,fac,id,UUID.randomUUID(),UUID.randomUUID(),patient,UUID.randomUUID(),at);}
 }

 @Test void aRejectedReversalIsProposedAgainAndNeedsAFreshApproval()throws Exception{
  start();UUID s=register("Again Source"),t=register("Again Target");merge(s,t,t0.plusSeconds(60));
  for(int i=0;i<2;i++){UUID r=propose(s,t0.plusSeconds(100+i*10));assertEquals("maker_checker_same_person",refused(()->rev(maker).decide(maker,UUID.randomUUID(),r,false,"NOT_ENOUGH",null,t0)));
   rev(checker).decide(checker,UUID.randomUUID(),r,false,"NOT_ENOUGH",null,t0.plusSeconds(105+i*10));}
  UUID third=propose(s,t0.plusSeconds(200));
  assertEquals("conflict",refused(()->propose(s,t0.plusSeconds(201))),"one open proposal at a time");
  UUID cmd=UUID.randomUUID();String d=digest(s);
  var pool=Executors.newFixedThreadPool(2);
  try{var a=pool.submit(()->rev(checker).decide(checker,cmd,third,true,"WRONG_PERSON",d,t0.plusSeconds(210)));var b=pool.submit(()->rev(checker).decide(checker,cmd,third,true,"WRONG_PERSON",d,t0.plusSeconds(210)));
   assertTrue(a.get().replayed()^b.get().replayed(),"a concurrent retry replays the first decision");}finally{pool.shutdown();}
  assertEquals("PROVISIONAL",text("SELECT identity_status FROM patient_master_index WHERE patient_id=?",s));
  assertEquals(2,count("SELECT count(*) FROM patient_unmerge_requests WHERE source_patient_id=? AND status='REJECTED'",s),"rejected requests stay");
  assertEquals(3,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='patient.unmerge.requested'",s));
  assertEquals(1,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='patient.unmerged'",s));
 }

 @Test void preMergeRecordsReturnAndLaterOnesWaitForTwoPeople()throws Exception{
  start();UUID s=register("Return Source"),t=register("Return Target");
  UUID before=UUID.randomUUID(),targetOwn=UUID.randomUUID(),after=UUID.randomUUID(),late=UUID.randomUUID();
  diagnosis(before,s,t0.plusSeconds(10));diagnosis(targetOwn,t,t0.plusSeconds(10));merge(s,t,t0.plusSeconds(60));diagnosis(after,t,t0.plusSeconds(90));
  String untouched=text("SELECT string_agg(to_jsonb(d)::text,'|' ORDER BY diagnosis_id) FROM encounter_diagnoses d WHERE tenant_id=? AND diagnosis_id<>?",tenant,late);
  UUID req=propose(s,t0.plusSeconds(100));String old=digest(s);
  var p=rev(checker).preview(checker,s);
  assertEquals("[{recordType=encounter_diagnoses, count=1}]",p.get("returning").toString());assertEquals(1,p.get("ambiguousTotal"));
  diagnosis(late,t,t0.plusSeconds(110));
  assertEquals("stale_impact_preview",refused(()->rev(checker).decide(checker,UUID.randomUUID(),req,true,"WRONG_PERSON",old,t0.plusSeconds(120))),"care given since the preview must be seen first");
  rev(checker).decide(checker,UUID.randomUUID(),req,true,"WRONG_PERSON",digest(s),t0.plusSeconds(120));
  assertEquals(untouched,text("SELECT string_agg(to_jsonb(d)::text,'|' ORDER BY diagnosis_id) FROM encounter_diagnoses d WHERE tenant_id=? AND diagnosis_id<>?",tenant,late),"no clinical record changed");
  assertEquals(s.toString(),text("SELECT patient_id::text FROM encounter_diagnoses WHERE diagnosis_id=?",before));
  var work=rev(maker).worklist(maker);assertEquals(2L,work.get("total"));
  var first=(Map<?,?>)((List<?>)work.get("items")).get(0);assertEquals(after.toString(),first.get("recordRef"));UUID item=UUID.fromString((String)first.get("itemId"));
  UUID item2=UUID.fromString((String)((Map<?,?>)((List<?>)work.get("items")).get(1)).get("itemId"));
  assertEquals("not_a_party",refused(()->rev(maker).propose(maker,UUID.randomUUID(),item,1,UUID.randomUUID(),"chart-review-0001",t0.plusSeconds(130))));
  UUID cmd=UUID.randomUUID();
  assertEquals(2,rev(maker).propose(maker,cmd,item,1,s,"chart-review-0001",t0.plusSeconds(130)).revision());
  assertTrue(rev(maker).propose(maker,cmd,item,1,s,"chart-review-0001",t0.plusSeconds(131)).replayed());
  assertEquals("command_id_reused",refused(()->rev(maker).propose(maker,cmd,item2,1,s,"chart-review-0001",t0.plusSeconds(131))));
  assertEquals("stale_revision",refused(()->rev(checker).propose(checker,UUID.randomUUID(),item,1,t,"chart-review-0002",t0.plusSeconds(132))));
  assertEquals("maker_checker_same_person",refused(()->rev(maker).confirm(maker,UUID.randomUUID(),item,2,true,"CHART_REVIEWED",t0.plusSeconds(133))));
  assertEquals(3,rev(checker).confirm(checker,UUID.randomUUID(),item,2,false,"NEEDS_MORE",t0.plusSeconds(134)).revision());
  rev(maker).propose(maker,UUID.randomUUID(),item,3,s,"chart-review-0003",t0.plusSeconds(135));
  rev(checker).confirm(checker,UUID.randomUUID(),item,4,true,"CHART_REVIEWED",t0.plusSeconds(136));
  assertEquals(1L,rev(maker).worklist(maker).get("total"));
  assertEquals(1,((List<?>)svc(maker).lineage(maker,s).get("attributions")).size());
  assertEquals(t.toString(),text("SELECT patient_id::text FROM encounter_diagnoses WHERE diagnosis_id=?",after),"the record itself still says where it was filed");
  assertEquals(1,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='patient.record.attribution_approved'",t));
  var outsider=who(fac2,CAPS);assertEquals(0L,rev(outsider).worklist(outsider).get("total"));assertEquals("not_found",refused(()->rev(outsider).preview(outsider,s)));
  try(Connection c=admin()){var e=assertThrows(SQLException.class,()->exec(c,"DELETE FROM patient_reversal_items WHERE item_id=?",item));assertEquals("23514",e.getSQLState());}
 }

 private void allergy(UUID id,UUID patient,Instant at)throws SQLException{
  try(Connection c=admin()){exec(c,"INSERT INTO allergy_intolerance_versions(tenant_id,facility_id,allergy_id,version,command_id,patient_id,intolerance_type,clinical_status,verification_status,substance_text,source_type,recorded_by,recorded_at,list_version,authorization_ref) VALUES(?,?,?,1,?,?,'allergy','active','confirmed','synthetic substance','PATIENT',?,?,1,'synthetic-auth-ref')",
   tenant,fac,id,UUID.randomUUID(),patient,UUID.randomUUID(),at);}
 }
 @SuppressWarnings("unchecked")
 private Set<String> chart(UUID patient){
  var reader=who(fac,Set.of("allergy:read"));
  var gate=new org.medicuria.safety.ModuleGate("M07",Map.of("MEDICURIA_M07_ENABLED","true","MEDICURIA_M07_AUTHORIZATION_REF","synthetic-auth-ref")::get);
  var m=new org.medicuria.allergy.AllergyJdbc(()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,reader);return c;},gate).summary(reader,patient,Instant.now());
  Set<String> out=new TreeSet<>();for(var e:(List<Map<String,Object>>)m.get("entries"))out.add((String)e.get("allergyId"));return out;
 }
 @Test void anAssignedRecordMovesToTheChartOfThePatientItIsAbout()throws Exception{
  start();UUID s=register("Chart Source"),t=register("Chart Target");merge(s,t,t0.plusSeconds(60));
  UUID after=UUID.randomUUID(),stays=UUID.randomUUID();allergy(after,t,t0.plusSeconds(90));allergy(stays,t,t0.plusSeconds(95));
  UUID req=propose(s,t0.plusSeconds(100));rev(checker).decide(checker,UUID.randomUUID(),req,true,"WRONG_PERSON",digest(s),t0.plusSeconds(120));
  assertEquals(Set.of(after.toString(),stays.toString()),chart(t),"an unclear record stays where it was filed until two people decide");assertEquals(Set.of(),chart(s));
  UUID item=null;for(var i:(List<?>)rev(maker).worklist(maker).get("items")){var x=(Map<?,?>)i;if((after+":1").equals(x.get("recordRef")))item=UUID.fromString((String)x.get("itemId"));}
  rev(maker).propose(maker,UUID.randomUUID(),item,1,s,"chart-review-0101",t0.plusSeconds(130));
  assertEquals(Set.of(),chart(s),"a proposal alone changes nothing");
  rev(checker).confirm(checker,UUID.randomUUID(),item,2,true,"CHART_REVIEWED",t0.plusSeconds(131));
  assertEquals(Set.of(after.toString()),chart(s),"the decided record is shown with the patient it is about");
  assertEquals(Set.of(stays.toString()),chart(t),"and no longer with the patient it was filed under");
  assertEquals(t.toString(),text("SELECT patient_id::text FROM allergy_intolerance_versions WHERE allergy_id=?",after),"the record itself is unchanged");
 }

 @Test void aChangedSurvivorOrALaterMergeBlocksTheReversal()throws Exception{
  start();UUID s=register("Lock Source"),t=register("Lock Target"),u=register("Lock Other");merge(s,t,t0.plusSeconds(60));
  UUID req=propose(s,t0.plusSeconds(100));
  svc(maker).changeDemographics(maker,UUID.randomUUID(),t,1,new RegistrationDraft("Lock Target Two",LocalDate.of(1990,5,17),null,RegistrationDraft.BirthInformation.KNOWN,"en",true,RegistrationDraft.AdministrativeSex.FEMALE),false,"SPELLING_FIX",t0.plusSeconds(110));
  assertEquals("stale_merge_basis",refused(()->rev(checker).decide(checker,UUID.randomUUID(),req,true,"WRONG_PERSON",digest(s),t0.plusSeconds(120))));
  merge(t,u,t0.plusSeconds(130));
  assertEquals("survivor_merged_elsewhere",refused(()->rev(checker).preview(checker,s)));
 }

 /** A new table that names a patient must be classified, or a reversal would silently leave its records out. */
 @Test void everyReadableTableThatNamesAPatientIsClassified()throws Exception{
  start();Set<String> known=new TreeSet<>(PatientMergeReversal.NOT_RECORDS);PatientMergeReversal.RECORDS.forEach(x->known.add(x.table()));known.add(PatientMergeReversal.ENCOUNTER.table());
  Set<String> actual=new TreeSet<>();
  try(Connection c=admin();ResultSet r=c.createStatement().executeQuery("SELECT c.relname FROM pg_class c JOIN pg_attribute a ON a.attrelid=c.oid AND a.attname='patient_id' AND NOT a.attisdropped WHERE c.relkind='r' AND c.relnamespace='public'::regnamespace AND has_table_privilege('medicuria_clinical_runtime',c.oid,'SELECT')")){while(r.next())actual.add(r.getString(1));}
  assertEquals(actual,known,"add the table to PatientMergeReversal.RECORDS or NOT_RECORDS");
 }

 private static final KeyPair KEYS=keys();
 private static KeyPair keys(){try{return KeyPairGenerator.getInstance("Ed25519").generateKeyPair();}catch(GeneralSecurityException e){throw new IllegalStateException(e);}}
 private PatientIdentityProofService proofs(TrustedAccessContext a){return new PatientIdentityProofService(scoped(a),IdentityProofSigner.ed25519("k1",KEYS.getPrivate()),(x,p,c,v,n)->c.equals("HOSPITAL_MRN")&&v.equals("MRN-1")?new UUID(1,1):null);}
 private static PatientIdentityProofService.Evidence ev(String kind,String ref,String name,LocalDate dob,String relation){return new PatientIdentityProofService.Evidence(kind,ref,name,dob,"HOSPITAL_MRN",name,relation,"DOCUMENT".equals(kind)?"PASSPORT":null);}

 @Test void aClerkObtainsASignedProofForAVerifiedPatient()throws Exception{
  start();Instant now=Instant.now();UUID p=register("Amina  Ngono");svc(checker).verifyIdentity(checker,UUID.randomUUID(),p,1,"national-id-check",t0);
  var good=ev("DEMOGRAPHICS",null,"amina ngono",LocalDate.of(1990,5,17),null);UUID cmd=UUID.randomUUID();
  assertEquals("permission_denied",refused(()->proofs(who(fac,Set.of("patient:read"))).issue(who(fac,Set.of("patient:read")),cmd,p,"BOOK",good,now)));
  assertEquals("evidence_mismatch",refused(()->proofs(clerk).issue(clerk,cmd,p,"BOOK",ev("DEMOGRAPHICS",null,"amina ngono",LocalDate.of(1990,5,18),null),now)));
  assertEquals("evidence_mismatch",refused(()->proofs(clerk).issue(clerk,cmd,p,"BOOK",ev("MRN",null,"MRN-2",null,null),now)));
  assertEquals("invalid_evidence",refused(()->proofs(clerk).issue(clerk,cmd,p,"BOOK",ev("GUARDIAN","guardian-doc-1",null,null,null),now)));
  var i=proofs(clerk).issue(clerk,cmd,p,"BOOK",good,now);
  assertEquals("VERIFIED",i.assurance());assertEquals(i.token(),proofs(clerk).issue(clerk,cmd,p,"BOOK",good,now.plusSeconds(5)).token(),"a retry returns the same proof");
  assertEquals("command_id_reused",refused(()->proofs(clerk).issue(clerk,cmd,p,"ARRIVAL",good,now)));
  assertEquals("proof_expired",refused(()->proofs(clerk).issue(clerk,cmd,p,"BOOK",good,now.plusSeconds(601))));
  String[] part=i.token().split("\\.");Signature s=Signature.getInstance("Ed25519");s.initVerify(KEYS.getPublic());s.update((part[0]+"."+part[1]+"."+part[2]).getBytes(StandardCharsets.US_ASCII));
  assertTrue(s.verify(Base64.getUrlDecoder().decode(part[3])));
  String body=new String(Base64.getUrlDecoder().decode(part[2]),StandardCharsets.UTF_8);
  for(UUID bound:List.of(fac,p,clerk.actorId(),maker.actorId(),checker.actorId(),i.proofId()))assertTrue(body.contains(bound.toString()));
  assertFalse(body.toLowerCase().contains("amina"),"the proof carries no name");
  assertEquals("VERIFIED",proofs(clerk).issue(clerk,UUID.randomUUID(),p,"BOOK",ev("MRN",null,"MRN-1",null,null),now).assurance());
  assertEquals("VERIFIED",proofs(clerk).issue(clerk,UUID.randomUUID(),p,"BOOK",ev("DOCUMENT","passport-check-1",null,null,null),now).assurance());
  assertEquals(3,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='patient.identity.proof_issued'",p));
  assertEquals(3,count("SELECT count(*) FROM patient_identity_events WHERE patient_id=? AND event_kind='IDENTITY_PROOF_ISSUED'",p));
  assertEquals("proof_issuer_not_configured",refused(()->new PatientIdentityProofService(scoped(clerk),null,PatientIdentityProofService.NO_IDENTIFIERS).issue(clerk,UUID.randomUUID(),p,"BOOK",good,now)));
  var outsider=who(fac2,CAPS);assertEquals("not_found",refused(()->proofs(outsider).issue(outsider,UUID.randomUUID(),p,"BOOK",good,now)));
  UUID t=register("Survivor One");merge(p,t,now);assertEquals("patient_merged",refused(()->proofs(clerk).issue(clerk,UUID.randomUUID(),p,"BOOK",good,now)));
  try(Connection c=admin()){assertEquals("23514",assertThrows(SQLException.class,()->exec(c,"UPDATE patient_identity_proofs SET valid_until=valid_until WHERE proof_id=?",i.proofId())).getSQLState());}
 }

 @Test void aMergeOrItsReversalRevokesTheProofsOfThePatientsItChanges()throws Exception{
  start();Instant now=Instant.now();var good=ev("DEMOGRAPHICS",null,"proof source",LocalDate.of(1990,5,17),null);
  UUID s=register("Proof Source"),t=register("Proof Target"),other=register("Proof Other");
  for(UUID p:List.of(s,t,other))svc(checker).verifyIdentity(checker,UUID.randomUUID(),p,1,"national-id-check",t0);
  UUID cmd=UUID.randomUUID();var before=proofs(clerk).issue(clerk,cmd,s,"BOOK",good,now);
  proofs(clerk).issue(clerk,UUID.randomUUID(),t,"BOOK",ev("DEMOGRAPHICS",null,"proof target",LocalDate.of(1990,5,17),null),now);
  proofs(clerk).issue(clerk,UUID.randomUUID(),other,"BOOK",ev("DEMOGRAPHICS",null,"proof other",LocalDate.of(1990,5,17),null),now);
  merge(s,t,now.plusSeconds(1));
  assertEquals("PATIENT_MERGED",text("SELECT string_agg(reason,',') FROM patient_identity_proof_revocations WHERE patient_id=?",s),"the absorbed record's proof is revoked with the merge");
  assertEquals(0,count("SELECT count(*) FROM patient_identity_proof_revocations WHERE patient_id IN (?,?)",t,other),"the survivor and other patients keep theirs");
  assertEquals("proof_revoked",refused(()->proofs(clerk).issue(clerk,cmd,s,"BOOK",good,now.plusSeconds(2))),"a lost response cannot bring a revoked proof back");
  assertEquals(1,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='patient.identity.proofs_revoked'",s));
  var later=proofs(clerk).issue(clerk,UUID.randomUUID(),t,"BOOK",ev("DEMOGRAPHICS",null,"proof target",LocalDate.of(1990,5,17),null),now.plusSeconds(3));
  UUID req=propose(s,now.plusSeconds(4));rev(checker).decide(checker,UUID.randomUUID(),req,true,"WRONG_PERSON",digest(s),now.plusSeconds(5));
  assertEquals(2,count("SELECT count(*) FROM patient_identity_proof_revocations WHERE patient_id=? AND reason='MERGE_REVERSED'",t),"every live proof of the survivor is revoked by the reversal");
  assertEquals(1,count("SELECT count(*) FROM patient_identity_proof_revocations WHERE proof_id=?",later.proofId()));
  assertEquals(0,count("SELECT count(*) FROM patient_identity_proof_revocations WHERE patient_id=?",other));
  try(Connection c=admin()){assertEquals("23514",assertThrows(SQLException.class,()->exec(c,"DELETE FROM patient_identity_proof_revocations WHERE proof_id=?",before.proofId())).getSQLState());}
 }

 @Test void aProvisionalPatientIsRecordedProvedByASecondPersonAndReconciled()throws Exception{
  start();Instant now=Instant.now();UUID baby=register(maker,"Baby of Synthetic",null),mother=register("Synthetic Mother"),unknown=register(maker,null,null);
  var svc=proofs(maker);var record=ev("PROVISIONAL_RECORD",null,null,null,null);
  assertEquals("provisional_reason_required",refused(()->proofs(clerk).issue(clerk,UUID.randomUUID(),unknown,"BOOK",record,now)));
  assertEquals("invalid_reason",refused(()->svc.recordReason(maker,UUID.randomUUID(),unknown,"UNIDENTIFIED",mother,null,t0)));
  UUID cmd=UUID.randomUUID();assertFalse(svc.recordReason(maker,cmd,baby,"NEWBORN",mother,null,t0).replayed());assertTrue(svc.recordReason(maker,cmd,baby,"NEWBORN",mother,null,t0).replayed());
  assertEquals("conflict",refused(()->svc.recordReason(maker,UUID.randomUUID(),baby,"UNDOCUMENTED",null,null,t0)));
  svc.recordReason(maker,UUID.randomUUID(),unknown,"UNIDENTIFIED",null,null,t0);
  assertEquals(2,((List<?>)svc.unreconciled(maker).get("items")).size());
  assertEquals("second_person_required",refused(()->svc.issue(maker,UUID.randomUUID(),unknown,"BOOK",record,now)),"the registrar cannot prove their own provisional registration");
  var i=proofs(clerk).issue(clerk,UUID.randomUUID(),baby,"BOOK",ev("GUARDIAN","mother-wristband-1",null,null,"MOTHER"),now);
  assertEquals("PROVISIONAL",i.assurance());assertTrue(i.validUntil().isBefore(now.plus(8,ChronoUnit.DAYS)));
  svc(checker).verifyIdentity(checker,UUID.randomUUID(),baby,1,"birth-notification",t0);merge(unknown,mother,t0.plusSeconds(60));
  assertEquals(0,((List<?>)svc.unreconciled(maker).get("items")).size(),"verification or a reviewed merge reconciles it");
  assertEquals(2,count("SELECT count(*) FROM patient_provisional_reasons WHERE tenant_id=?",tenant),"the reason stays on record");
 }
 @Test void anAdministratorChangesTheProofSettingsAndTheNextProofFollowsThem()throws Exception{
  start();Instant now=Instant.now();UUID p=register(maker,"Settings Synthetic",LocalDate.of(1990,5,17));
  var admin=who(fac,Set.of(IdentityProofSettings.CHANGE));var other=who(fac2,Set.of(IdentityProofSettings.CHANGE));
  assertEquals(0L,IdentityProofSettings.read(scoped(admin),admin).get("version"));
  var wanted=new IdentityProofSettings(0,30,2,5,15,"ARRIVAL","DEMOGRAPHICS,DOCUMENT","VOTER_CARD|Voter card|Carte d'électeur");
  assertEquals("permission_denied",refused(()->IdentityProofSettings.change(scoped(clerk),clerk,UUID.randomUUID(),wanted,"HOSPITAL_POLICY",now)));
  for(var bad:List.of(new IdentityProofSettings(0,366,2,5,15,"","MRN",""),new IdentityProofSettings(0,30,2,16,15,"","MRN",""),new IdentityProofSettings(0,30,2,5,15,"","",""),
    new IdentityProofSettings(0,30,2,5,15,"","DOCUMENT",""),new IdentityProofSettings(0,30,2,5,15,"SURGERY","MRN",""),new IdentityProofSettings(0,30,2,5,15,"","MRN","bad line")))
   assertEquals("invalid_settings",refused(()->IdentityProofSettings.change(scoped(admin),admin,UUID.randomUUID(),bad,"HOSPITAL_POLICY",now)));
  UUID cmd=UUID.randomUUID();
  assertEquals(1,IdentityProofSettings.change(scoped(admin),admin,cmd,wanted,"HOSPITAL_POLICY",now).revision());
  assertTrue(IdentityProofSettings.change(scoped(admin),admin,cmd,wanted,"HOSPITAL_POLICY",now).replayed());
  assertEquals("command_id_reused",refused(()->IdentityProofSettings.change(scoped(admin),admin,cmd,wanted,"OTHER_REASON",now)));
  assertEquals("stale_revision",refused(()->IdentityProofSettings.change(scoped(admin),admin,UUID.randomUUID(),wanted,"HOSPITAL_POLICY",now)));
  assertEquals(1,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='facility.identity_proof_settings.changed'",fac));
  assertEquals(0L,IdentityProofSettings.read(scoped(other),other).get("version"),"another facility keeps its own settings");
  assertEquals("evidence_kind_not_accepted",refused(()->proofs(clerk).issue(clerk,UUID.randomUUID(),p,"BOOK",ev("MRN",null,"MRN-1",null,null),now)));
  assertEquals("document_type_not_accepted",refused(()->proofs(clerk).issue(clerk,UUID.randomUUID(),p,"BOOK",ev("DOCUMENT","passport-check-1",null,null,null),now)));
  var voter=new PatientIdentityProofService.Evidence("DOCUMENT","voter-check-1",null,null,null,null,null,"VOTER_CARD");
  assertEquals("verified_identity_required",refused(()->proofs(clerk).issue(clerk,UUID.randomUUID(),p,"ARRIVAL",voter,now)));
  var i=proofs(clerk).issue(clerk,UUID.randomUUID(),p,"BOOK",voter,now);Instant at=now.truncatedTo(ChronoUnit.MICROS);
  assertEquals(at.plusSeconds(300),i.presentBy());assertEquals(at.plus(2,ChronoUnit.DAYS),i.validUntil());
  assertTrue(new String(Base64.getUrlDecoder().decode(i.token().split("\\.")[2]),StandardCharsets.UTF_8).contains("\"intakeMinutes\":15"));
  try(Connection c=admin()){assertEquals("23514",assertThrows(SQLException.class,()->exec(c,"DELETE FROM patient_identity_proof_settings WHERE facility_id=?",fac)).getSQLState());}
 }
 /** Reception desk settings (V1148 + R1148): defaults, administrator-only change, validation, replay, stale version, facility isolation, append-only. */
 @SuppressWarnings("unchecked")
 @Test void anAdministratorChangesTheReceptionSettingsAndEachFacilityKeepsItsOwn()throws Exception{
  start();Instant now=Instant.now();
  var admin=who(fac,Set.of(ReceptionSettings.CHANGE));var other=who(fac2,Set.of(ReceptionSettings.CHANGE));
  // Nothing stored: version 0 and the registered defaults, lists as {code,en,fr}.
  var first=ReceptionSettings.read(scoped(clerk),clerk);
  assertEquals(0L,first.get("version"));
  var settings=(List<Map<String,Object>>)first.get("settings");
  assertEquals(List.of(ReceptionSettings.BLOCKS,ReceptionSettings.FLOORS,ReceptionSettings.DEPARTMENTS,ReceptionSettings.LANGUAGE),settings.stream().map(e->e.get("key")).toList());
  assertEquals(Map.of("code","A","en","Block A","fr","Bloc A"),((List<Map<String,Object>>)settings.get(0).get("value")).get(0));
  assertEquals("fr",settings.get(3).get("value"));
  var wanted=new ReceptionSettings(0,"N|North wing|Aile nord","G|Ground|Rez-de-chaussée\n1|First|Premier","OPD|Outpatients|Consultations externes","en");
  // A clerk reads but may not change.
  assertEquals("permission_denied",refused(()->ReceptionSettings.change(scoped(clerk),clerk,UUID.randomUUID(),wanted,"HOSPITAL_POLICY",now)));
  for(var bad:List.of(new ReceptionSettings(0,"","G|Ground|RDC","OPD|Out|Ext","en"),new ReceptionSettings(0,"N|North","G|Ground|RDC","OPD|Out|Ext","en"),
    new ReceptionSettings(0,"N|North|Nord\nN|Again|Encore","G|Ground|RDC","OPD|Out|Ext","en"),new ReceptionSettings(0,"N|North|Nord","G|Ground|RDC","OPD|Out|Ext","de")))
   assertEquals("invalid_settings",refused(()->ReceptionSettings.change(scoped(admin),admin,UUID.randomUUID(),bad,"HOSPITAL_POLICY",now)));
  assertEquals("invalid_reason",refused(()->ReceptionSettings.change(scoped(admin),admin,UUID.randomUUID(),wanted,"bad reason",now)));
  UUID cmd=UUID.randomUUID();
  assertEquals(1,ReceptionSettings.change(scoped(admin),admin,cmd,wanted,"HOSPITAL_POLICY",now).revision());
  // A retry after a lost reply is a replay, not a second version.
  assertTrue(ReceptionSettings.change(scoped(admin),admin,cmd,wanted,"HOSPITAL_POLICY",now).replayed());
  assertEquals("command_id_reused",refused(()->ReceptionSettings.change(scoped(admin),admin,cmd,wanted,"OTHER_REASON",now)));
  assertEquals("stale_revision",refused(()->ReceptionSettings.change(scoped(admin),admin,UUID.randomUUID(),wanted,"HOSPITAL_POLICY",now)));
  assertEquals(1,count("SELECT count(*) FROM patient_reception_settings WHERE facility_id=?",fac));
  assertEquals(1,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='facility.reception_settings.changed'",fac));
  // Saved and read back.
  var after=ReceptionSettings.read(scoped(clerk),clerk);
  assertEquals(1L,after.get("version"));assertNotNull(after.get("changedAt"));
  var s2=(List<Map<String,Object>>)after.get("settings");
  assertEquals(List.of(Map.of("code","N","en","North wing","fr","Aile nord")),s2.get(0).get("value"));
  assertEquals(2,((List<?>)s2.get(1).get("value")).size());assertEquals("en",s2.get(3).get("value"));
  assertEquals(0L,ReceptionSettings.read(scoped(other),other).get("version"),"another facility keeps its own settings");
  try(Connection c=admin()){assertEquals("23514",assertThrows(SQLException.class,()->exec(c,"DELETE FROM patient_reception_settings WHERE facility_id=?",fac)).getSQLState());}
 }
}
