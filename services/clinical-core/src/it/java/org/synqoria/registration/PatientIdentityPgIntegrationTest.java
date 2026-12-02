package org.synqoria.registration;

import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.synqoria.facility.ScopedDbTransaction;
import org.synqoria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/** M01 identity lifecycle (V023 + R003) on a REAL PostgreSQL 18.6 as the restricted runtime role. Synthetic data only. */
final class PatientIdentityPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("SYNQORIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("SYNQORIA_CC_TEST_ADMIN_JDBC_URL"),env("SYNQORIA_CC_TEST_ADMIN_USER"),env("SYNQORIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("SYNQORIA_CC_TEST_JDBC_URL"),env("SYNQORIA_CC_TEST_DB_USER"),env("SYNQORIA_CC_TEST_DB_PASSWORD"));}
 private static final Set<String> ALL=Set.of("patient:register","patient:identity-review","patient:read","patient:update","patient:correct","patient:identity-verify","patient:merge-request","patient:merge-decide");
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),tenant2=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID(),fac3=UUID.randomUUID();
 private final Instant now=Instant.now();

 private void exec(Connection c,String sql,Object...args)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<args.length;i++)s.setObject(i+1,args[i]);s.executeUpdate();}}
 private long count(String sql,Object...args)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<args.length;i++)s.setObject(i+1,args[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private String str(String sql,Object...args)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<args.length;i++)s.setObject(i+1,args[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getString(1);}}}
 private void fixtures()throws SQLException{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   for(UUID t:List.of(tenant,tenant2))exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",t,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"F1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"F2-"+fac2);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant2,cell,fac3,"F3-"+fac3);
  }
 }
 private TrustedAccessContext who(UUID t,UUID f,Set<String> caps){return new TrustedAccessContext(t,f,UUID.randomUUID(),caps,Set.of());}
 private TrustedAccessContext who(Set<String> caps){return who(tenant,fac,caps);}
 private RegistrationJdbc.Connections scopedFor(TrustedAccessContext[] holder){
  return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,holder[0]);return c;};
 }
 private PatientIdentityJdbc svc(TrustedAccessContext a){return new PatientIdentityJdbc(scopedFor(new TrustedAccessContext[]{a}));}
 private static RegistrationDraft known(String name){return new RegistrationDraft(name,LocalDate.of(1990,5,17),null,RegistrationDraft.BirthInformation.KNOWN,"en",true);}
 private UUID register(TrustedAccessContext a,String name)throws Exception{
  var cmd=new RegistrationCommand(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),new byte[32],known(name),now);
  assertEquals(RegistrationJdbc.State.COMMITTED,new RegistrationJdbc(scopedFor(new TrustedAccessContext[]{a})).create(a,cmd,true,true,true,false,now).state());
  return cmd.patientId();
 }
 private static void refused(String code,Runnable r){var e=assertThrows(PatientIdentityJdbc.Refused.class,r::run);assertEquals(code,e.code());}

 @Test void demographicUpdateKeepsSupersededLineageAdvancesRevisionAndIsIdempotent()throws Exception{
  ready();fixtures();var reg=who(ALL);UUID p=register(reg,"Ada Lovelace");var s=svc(reg);UUID cmd=UUID.randomUUID();
  var o=s.changeDemographics(reg,cmd,p,1,known("Ada King"),false,"NAME_CHANGE_MARRIAGE",now);
  assertFalse(o.replayed());assertEquals(2L,o.revision());
  var again=s.changeDemographics(reg,cmd,p,1,known("Ada King"),false,"NAME_CHANGE_MARRIAGE",now);
  assertTrue(again.replayed());assertEquals(2L,again.revision());
  assertEquals(1L,count("SELECT count(*) FROM patient_demographic_history WHERE patient_id=?",p),"the replay wrote nothing");
  assertEquals("Ada Lovelace",str("SELECT legal_name FROM patient_demographic_history WHERE patient_id=? AND revision=1",p),"the superseded state is kept");
  assertEquals("Ada King",str("SELECT legal_name FROM patient_registration_demographics WHERE patient_id=?",p));
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='patient.demographics.updated'",p));
  refused("stale_revision",()->s.changeDemographics(reg,UUID.randomUUID(),p,1,known("Ada X"),false,"NAME_CHANGE_MARRIAGE",now));
  refused("command_id_reused",()->s.changeDemographics(reg,cmd,p,2,known("Other"),true,"DATA_ENTRY_ERROR",now));
  var read=s.read(reg,p);assertEquals(2L,read.get("revision"));assertEquals(1,((List<?>)read.get("history")).size());
 }

 @Test void commandIdReuseForADifferentEffectIsRefused()throws Exception{
  ready();fixtures();var reg=who(ALL);UUID p=register(reg,"Grace Hopper");var s=svc(reg);UUID cmd=UUID.randomUUID();
  s.changeDemographics(reg,cmd,p,1,known("Grace M Hopper"),false,"SPELLING_FIX",now);
  refused("command_id_reused",()->s.changeDemographics(reg,cmd,p,2,known("Grace Brewster"),true,"DATA_ENTRY_ERROR",now));
 }

 @Test void authorityIsPerOperationAndInputsAreValidated()throws Exception{
  ready();fixtures();var reg=who(ALL);UUID p=register(reg,"Alan Turing");
  var readOnly=who(Set.of("patient:read"));
  refused("permission_denied",()->svc(readOnly).changeDemographics(readOnly,UUID.randomUUID(),p,1,known("X Y"),false,"SPELLING_FIX",now));
  refused("permission_denied",()->svc(readOnly).verifyIdentity(readOnly,UUID.randomUUID(),p,1,"national-id-check-1",now));
  refused("permission_denied",()->svc(readOnly).requestMerge(readOnly,UUID.randomUUID(),UUID.randomUUID(),p,UUID.randomUUID(),"evidence-ref-0001",now));
  refused("permission_denied",()->svc(readOnly).decideMerge(readOnly,UUID.randomUUID(),UUID.randomUUID(),true,"CONFIRMED_SAME",now));
  var updateOnly=who(Set.of("patient:update"));
  refused("permission_denied",()->svc(updateOnly).changeDemographics(updateOnly,UUID.randomUUID(),p,1,known("X Y"),true,"DATA_ENTRY_ERROR",now));
  refused("invalid_reason",()->svc(reg).changeDemographics(reg,UUID.randomUUID(),p,1,known("X Y"),false,"bad reason; DROP",now));
  refused("invalid_evidence",()->svc(reg).verifyIdentity(reg,UUID.randomUUID(),p,1,"short",now));
  refused("implausible_birth_date",()->svc(reg).changeDemographics(reg,UUID.randomUUID(),p,1,new RegistrationDraft("A B",LocalDate.now().plusDays(3),null,RegistrationDraft.BirthInformation.KNOWN,"en",true),false,"SPELLING_FIX",now));
  assertEquals(1L,count("SELECT revision FROM patient_master_index WHERE patient_id=?",p),"no refusal changed anything");
 }

 @Test void verificationNeedsEvidenceAnotherPersonAndFreezesNameAndBirthDateAgainstPlainUpdates()throws Exception{
  ready();fixtures();var reg=who(ALL);UUID p=register(reg,"Marie Curie");
  refused("maker_checker_same_person",()->svc(reg).verifyIdentity(reg,UUID.randomUUID(),p,1,"national-id-check-1",now));
  var verifier=who(ALL);UUID cmd=UUID.randomUUID();
  var o=svc(verifier).verifyIdentity(verifier,cmd,p,1,"national-id-check-1",now);
  assertEquals(2L,o.revision());assertEquals("VERIFIED",str("SELECT identity_status FROM patient_master_index WHERE patient_id=?",p));
  assertTrue(svc(verifier).verifyIdentity(verifier,cmd,p,1,"national-id-check-1",now).replayed());
  refused("not_provisional",()->svc(verifier).verifyIdentity(verifier,UUID.randomUUID(),p,2,"national-id-check-2",now));
  refused("verified_requires_correction",()->svc(reg).changeDemographics(reg,UUID.randomUUID(),p,2,known("Maria Sklodowska"),false,"SPELLING_FIX",now));
  var languageOnly=new RegistrationDraft("Marie Curie",LocalDate.of(1990,5,17),null,RegistrationDraft.BirthInformation.KNOWN,"fr",true);
  assertEquals(3L,svc(reg).changeDemographics(reg,UUID.randomUUID(),p,2,languageOnly,false,"LANGUAGE_PREFERENCE",now).revision(),"non-identity fields stay updatable");
  assertEquals(4L,svc(reg).changeDemographics(reg,UUID.randomUUID(),p,3,known("Maria Sklodowska"),true,"LEGAL_NAME_CORRECTION",now).revision(),"a correction may change a verified name");
  assertEquals("CORRECTION",str("SELECT change_kind FROM patient_demographic_history WHERE patient_id=? AND revision=3",p));
  assertEquals(1L,count("SELECT count(*) FROM patient_identity_events WHERE patient_id=? AND event_kind='IDENTITY_VERIFIED' AND evidence_ref='national-id-check-1'",p));
 }

 @Test void theDatabaseItselfRefusesIllegalIdentityTransitionsWhateverTheApplicationDoes()throws Exception{
  ready();fixtures();var reg=who(ALL);UUID p=register(reg,"Isaac Newton"),q=register(reg,"Isaac Newtun");
  try(Connection c=runtime()){
   c.setAutoCommit(false);ScopedDbTransaction.bind(c,reg);
   // verification without an event
   assertThrows(SQLException.class,()->exec(c,"UPDATE patient_master_index SET identity_status='VERIFIED',revision=2 WHERE patient_id=?",p));
   c.rollback();ScopedDbTransaction.bind(c,reg);
   // merge without an approved request
   assertThrows(SQLException.class,()->exec(c,"UPDATE patient_master_index SET identity_status='MERGED',merged_into_patient_id=?,revision=2 WHERE patient_id=?",q,p));
   c.rollback();ScopedDbTransaction.bind(c,reg);
   // revision skip and key change
   assertThrows(SQLException.class,()->exec(c,"UPDATE patient_master_index SET revision=5 WHERE patient_id=?",p));
   c.rollback();ScopedDbTransaction.bind(c,reg);
   assertThrows(SQLException.class,()->exec(c,"UPDATE patient_master_index SET patient_id=? WHERE patient_id=?",UUID.randomUUID(),p));
   c.rollback();ScopedDbTransaction.bind(c,reg);
   // no DELETE, and the append-only tables take no UPDATE or DELETE
   assertThrows(SQLException.class,()->exec(c,"DELETE FROM patient_master_index WHERE patient_id=?",p));
   c.rollback();ScopedDbTransaction.bind(c,reg);
   assertThrows(SQLException.class,()->exec(c,"UPDATE patient_identity_events SET reason_code='FORGED_REASON'"));
   c.rollback();ScopedDbTransaction.bind(c,reg);
   assertThrows(SQLException.class,()->exec(c,"DELETE FROM patient_demographic_history"));
   c.rollback();
  }
  assertEquals("PROVISIONAL",str("SELECT identity_status FROM patient_master_index WHERE patient_id=?",p));
 }

 @Test void mergeIsNeverAutomaticNeedsEvidenceAndADifferentDecider()throws Exception{
  ready();fixtures();var reg=who(ALL);UUID dup=register(reg,"Jon Smith"),keep=register(reg,"John Smith");
  UUID request=UUID.randomUUID();var o=svc(reg).requestMerge(reg,UUID.randomUUID(),request,dup,keep,"duplicate-review-0001",now);
  assertEquals(1L,o.revision());
  assertEquals("PROVISIONAL",str("SELECT identity_status FROM patient_master_index WHERE patient_id=?",dup),"a request merges nothing");
  refused("conflict",()->svc(reg).requestMerge(reg,UUID.randomUUID(),UUID.randomUUID(),dup,keep,"duplicate-review-0002",now));
  refused("maker_checker_same_person",()->svc(reg).decideMerge(reg,UUID.randomUUID(),request,true,"CONFIRMED_SAME",now));
  var decider=who(ALL);UUID cmd=UUID.randomUUID();
  var done=svc(decider).decideMerge(decider,cmd,request,true,"CONFIRMED_SAME",now);
  assertEquals(2L,done.revision());
  assertEquals("MERGED",str("SELECT identity_status FROM patient_master_index WHERE patient_id=?",dup));
  assertEquals(keep.toString(),str("SELECT merged_into_patient_id::text FROM patient_master_index WHERE patient_id=?",dup));
  assertTrue(svc(decider).decideMerge(decider,cmd,request,true,"CONFIRMED_SAME",now).replayed());
  refused("already_decided",()->svc(decider).decideMerge(decider,UUID.randomUUID(),request,false,"NOT_SAME_PERSON",now));
  refused("patient_merged",()->svc(reg).changeDemographics(reg,UUID.randomUUID(),dup,2,known("Jon S"),false,"SPELLING_FIX",now));
  refused("patient_merged",()->svc(reg).verifyIdentity(who(ALL),UUID.randomUUID(),dup,2,"national-id-check-9",now));
  assertEquals(1L,count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='patient.merged'",dup));
  assertEquals(2L,count("SELECT count(*) FROM patient_identity_events WHERE patient_id=?",dup),"request + approval");
 }

 @Test void aRejectedMergeChangesNothingAndAStaleBasisBlocksApproval()throws Exception{
  ready();fixtures();var reg=who(ALL);var decider=who(ALL);UUID a=register(reg,"Ann One"),b=register(reg,"Anne One"),c3=register(reg,"Anna One");
  UUID r1=UUID.randomUUID();svc(reg).requestMerge(reg,UUID.randomUUID(),r1,a,b,"duplicate-review-0003",now);
  svc(decider).decideMerge(decider,UUID.randomUUID(),r1,false,"NOT_SAME_PERSON",now);
  assertEquals("PROVISIONAL",str("SELECT identity_status FROM patient_master_index WHERE patient_id=?",a));
  assertEquals("REJECTED",str("SELECT status FROM patient_merge_requests WHERE request_id=?",r1));
  UUID r2=UUID.randomUUID();svc(reg).requestMerge(reg,UUID.randomUUID(),r2,c3,b,"duplicate-review-0004",now);
  svc(reg).changeDemographics(reg,UUID.randomUUID(),c3,1,known("Anna Two"),false,"SPELLING_FIX",now);
  refused("stale_merge_basis",()->svc(decider).decideMerge(decider,UUID.randomUUID(),r2,true,"CONFIRMED_SAME",now));
  assertEquals("PROVISIONAL",str("SELECT identity_status FROM patient_master_index WHERE patient_id=?",c3),"failed approval rolled back completely");
  assertEquals("PENDING",str("SELECT status FROM patient_merge_requests WHERE request_id=?",r2));
  refused("same_patient",()->svc(reg).requestMerge(reg,UUID.randomUUID(),UUID.randomUUID(),a,a,"duplicate-review-0005",now));
 }

 @Test void concurrentUpdatesWithTheSameExpectedRevisionAdmitExactlyOne()throws Exception{
  ready();fixtures();var reg=who(ALL);UUID p=register(reg,"Concurrent Case");
  var pool=java.util.concurrent.Executors.newFixedThreadPool(8);var go=new java.util.concurrent.CountDownLatch(1);
  List<java.util.concurrent.Future<Boolean>> fs=new ArrayList<>();
  for(int i=0;i<8;i++){final int n=i;fs.add(pool.submit(()->{go.await();try{svc(reg).changeDemographics(reg,UUID.randomUUID(),p,1,known("Name "+n),false,"SPELLING_FIX",now);return true;}catch(PatientIdentityJdbc.Refused e){return false;}}));}
  go.countDown();int ok=0;for(var f:fs)if(f.get(60,java.util.concurrent.TimeUnit.SECONDS))ok++;pool.shutdown();
  assertEquals(1,ok);assertEquals(2L,count("SELECT revision FROM patient_master_index WHERE patient_id=?",p));
  assertEquals(1L,count("SELECT count(*) FROM patient_demographic_history WHERE patient_id=?",p));
  assertEquals(1L,count("SELECT count(*) FROM patient_identity_events WHERE patient_id=?",p),"the seven losers left nothing behind");
 }

 @Test void identityDataStaysInsideTenantAndFacilityScope()throws Exception{
  ready();fixtures();var reg=who(ALL);UUID p=register(reg,"Scope Case");
  for(var other:List.of(who(tenant,fac2,ALL),who(tenant2,fac3,ALL))){
   refused("not_found",()->svc(other).read(other,p));
   refused("not_found",()->svc(other).changeDemographics(other,UUID.randomUUID(),p,1,known("Hack Er"),false,"SPELLING_FIX",now));
   refused("not_found",()->svc(other).verifyIdentity(other,UUID.randomUUID(),p,1,"national-id-check-1",now));
   assertTrue(((List<?>)svc(other).page(other,10,null).get("items")).isEmpty());
  }
  assertEquals("Scope Case",str("SELECT legal_name FROM patient_registration_demographics WHERE patient_id=?",p));
 }

 @Test void cursorPagesWalkEveryPatientOnceAndRefuseForgedCursors()throws Exception{
  ready();fixtures();var reg=who(ALL);Set<String> made=new HashSet<>();for(int i=0;i<7;i++)made.add(register(reg,"Page "+i).toString());
  List<String> seen=new ArrayList<>();String cursor=null;int pages=0;
  do{var page=svc(reg).page(reg,3,cursor);for(var row:(List<?>)page.get("items"))seen.add((String)((Map<?,?>)row).get("patientId"));cursor=(String)page.get("nextCursor");pages++;}while(cursor!=null&&pages<10);
  assertEquals(3,pages);assertEquals(7,seen.size());assertEquals(made,new HashSet<>(seen));assertEquals(seen.stream().sorted().toList(),seen,"stable order");
  refused("invalid_cursor",()->svc(reg).page(reg,3,"%%%not-base64%%%"));
  refused("invalid_cursor",()->svc(reg).page(reg,3,"AAAAAAAAAAAAAAAAAAAAAAAA"));
  refused("invalid_limit",()->svc(reg).page(reg,0,null));
  refused("invalid_limit",()->svc(reg).page(reg,101,null));
  var none=who(Set.of("patient:update"));refused("permission_denied",()->svc(none).page(none,3,null));
 }

 @Test void duplicateCandidatesComeOnlyFromTheKeyedLookupInScope()throws Exception{
  ready();fixtures();var reg=who(ALL);UUID p=register(reg,"Dup Case");byte[] h=new byte[32];h[0]=7;
  try(Connection c=admin()){exec(c,"INSERT INTO patient_identity_lookup(tenant_id,facility_id,lookup_hmac,patient_id,candidate_revision) VALUES(?,?,?,?,1)",tenant,fac,h,p);}
  assertEquals(List.of(p),svc(reg).duplicateCandidates(reg,h,10));
  var other=who(tenant,fac2,ALL);assertTrue(svc(other).duplicateCandidates(other,h,10).isEmpty());
  refused("invalid_lookup",()->svc(reg).duplicateCandidates(reg,new byte[5],10));
 }

 @Test void aDemographicOrVerificationReplayMustMatchWhatWasRecorded()throws Exception{
  ready();fixtures();var reg=who(ALL);var other=who(ALL);UUID p=register(reg,"Bound One");
  UUID change=UUID.randomUUID();svc(reg).changeDemographics(reg,change,p,1,known("Bound Uno"),false,"SPELLING_FIX",now);
  refused("command_id_reused",()->svc(reg).changeDemographics(reg,change,p,1,known("Never Saved"),false,"SPELLING_FIX",now));
  refused("command_id_reused",()->svc(reg).changeDemographics(reg,change,p,1,known("Bound Uno"),false,"OTHER_REASON",now));
  refused("command_id_reused",()->svc(reg).changeDemographics(reg,change,p,2,known("Bound Uno"),false,"SPELLING_FIX",now));
  refused("command_id_reused",()->svc(other).changeDemographics(other,change,p,1,known("Bound Uno"),false,"SPELLING_FIX",now));
  UUID verify=UUID.randomUUID();svc(other).verifyIdentity(other,verify,p,2,"national-id-check-1",now);
  refused("command_id_reused",()->svc(other).verifyIdentity(other,verify,p,2,"national-id-check-2",now));
  // The change is still recognised after a verification and a later correction moved the record on.
  svc(reg).changeDemographics(reg,UUID.randomUUID(),p,3,known("Bound Corrected"),true,"LEGAL_NAME_CORRECTION",now);
  var again=svc(reg).changeDemographics(reg,change,p,1,known("Bound Uno"),false,"SPELLING_FIX",now);assertTrue(again.replayed());assertEquals(2L,again.revision());
  assertEquals("Bound Corrected",str("SELECT legal_name FROM patient_registration_demographics WHERE patient_id=?",p));
 }

 @Test void aDecisionReplayBelongsToTheRequestItDecided()throws Exception{
  ready();fixtures();var reg=who(ALL);var decider=who(ALL);UUID p=register(reg,"Decided Keep"),q=register(reg,"Decided Dup");
  UUID r1=UUID.randomUUID(),r2=UUID.randomUUID(),reject=UUID.randomUUID();
  svc(reg).requestMerge(reg,UUID.randomUUID(),r1,q,p,"duplicate-review-0010",now);
  svc(decider).decideMerge(decider,reject,r1,false,"NOT_SAME_PERSON",now);
  svc(reg).changeDemographics(reg,UUID.randomUUID(),q,1,known("Decided Dup Two"),false,"SPELLING_FIX",now); // the outbox takes one merge request event per patient revision
  svc(reg).requestMerge(reg,UUID.randomUUID(),r2,q,p,"duplicate-review-0011",now);
  refused("command_id_reused",()->svc(decider).decideMerge(decider,reject,r2,false,"NOT_SAME_PERSON",now));
  refused("command_id_reused",()->svc(decider).decideMerge(decider,reject,r1,false,"OTHER_REASON",now));
  assertTrue(svc(decider).decideMerge(decider,reject,r1,false,"NOT_SAME_PERSON",now).replayed());
  assertEquals("PENDING",str("SELECT status FROM patient_merge_requests WHERE request_id=?",r2));
 }

 @Test void concurrentRetriesOfOneDecisionAllReceiveTheSameResult()throws Exception{
  ready();fixtures();var reg=who(ALL);var decider=who(ALL);UUID a=register(reg,"Decide One"),b=register(reg,"Decide Two"),r=UUID.randomUUID(),cmd=UUID.randomUUID();
  svc(reg).requestMerge(reg,UUID.randomUUID(),r,a,b,"duplicate-review-0012",now);
  var pool=java.util.concurrent.Executors.newFixedThreadPool(8);var go=new java.util.concurrent.CountDownLatch(1);List<java.util.concurrent.Future<PatientIdentityJdbc.Outcome>> fs=new ArrayList<>();
  for(int i=0;i<8;i++)fs.add(pool.submit(()->{go.await();return svc(decider).decideMerge(decider,cmd,r,true,"CONFIRMED_SAME",now);}));
  go.countDown();pool.shutdown();int first=0;for(var f:fs){var o=f.get(60,java.util.concurrent.TimeUnit.SECONDS);assertEquals(2L,o.revision());if(!o.replayed())first++;}
  assertEquals(1,first);assertEquals(1L,count("SELECT count(*) FROM patient_identity_events WHERE command_id=?",cmd));
 }
}
