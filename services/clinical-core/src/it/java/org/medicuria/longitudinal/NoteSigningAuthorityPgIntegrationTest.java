package org.medicuria.longitudinal;

import java.lang.reflect.Proxy;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Function;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.ProfessionalAuthorityJdbc;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedClinicalAccessEvidence;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.longitudinal.ClinicalCaseCore.*;

/**
 * M05 signing authority end to end on a REAL PostgreSQL 18.6 as the restricted runtime role: the production gate ({@link ProfessionalAuthorityJdbc#scopedRegistryGate}
 * over the V046 registry, FORCE RLS) wired into the real {@link LongitudinalAuthenticatedGateway} over {@link LongitudinalJdbcPersistence}.
 * The privilege code below is a SYNTHETIC TEST VALUE; it is not a hospital vocabulary. Synthetic data only.
 */
final class NoteSigningAuthorityPgIntegrationTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static DataSource source(){
  return (DataSource)Proxy.newProxyInstance(DataSource.class.getClassLoader(),new Class<?>[]{DataSource.class},(p,m,a)->{
   if(m.getName().equals("getConnection"))return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));
   throw new UnsupportedOperationException(m.getName());});
 }
 private static final SecretKey KEY=new SecretKeySpec(new byte[32],"AES");
 private static final LongitudinalEnvelopeCrypto.KeyResolver KEYS=new LongitudinalEnvelopeCrypto.KeyResolver(){
  public String activeId(){return "kms-test";}public SecretKey activeKey(){return KEY;}public SecretKey resolve(String id){return KEY;}};
 private static final String CODE="SYNTHETIC_TEST_SIGNER";
 private static final Set<String> CAPS=Set.of("encounter.write","note.write","note.read","note.sign","note.cosign","encounter.read");

 private final UUID AUTHOR=UUID.randomUUID(),REVIEWER=UUID.randomUUID(),CREDENTIALER=UUID.randomUUID();
 private final Scope scope=new Scope(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID());
 private final DataSource ds=source();
 private final LongitudinalAuthenticatedGateway gateway=new LongitudinalAuthenticatedGateway(new LongitudinalJdbcPersistence(ds,KEYS),
   new NoteSigningPolicy(ProfessionalAuthorityJdbc.scopedRegistryGate(ds),Map.of("note.sign",Set.of(CODE),"note.sign_amendment",Set.of(CODE),"note.cosign",Set.of(CODE))));
 private final Instant now=Instant.now().truncatedTo(java.time.temporal.ChronoUnit.SECONDS);

 private TrustedAccessContext id(UUID actor,Set<String> caps){return new TrustedAccessContext(scope.tenant(),scope.facility(),actor,caps,Set.of(scope.patient()));}
 private TrustedClinicalAccessEvidence proof(UUID actor){return new TrustedClinicalAccessEvidence(scope.tenant(),scope.facility(),actor,scope.patient(),now.minusSeconds(60),now.plusSeconds(600),true,true,true,true,true,true,true,CAPS);}
 private long revision()throws SQLException{
  try(Connection c=admin();PreparedStatement s=c.prepareStatement("SELECT revision FROM medicuria_longitudinal_cases_quarantine WHERE encounter_id=?")){s.setObject(1,scope.encounter());try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}
 }
 private void run(UUID actor,String op,Map<String,String> in)throws SQLException{
  gateway.command(id(actor,CAPS),proof(actor),scope,new Command(UUID.randomUUID(),revision(),now),op,in,now);
 }
 private static Map<String,String> n(UUID note,String...kv){Map<String,String> m=new LinkedHashMap<>();m.put("noteId",note.toString());for(int i=0;i<kv.length;i+=2)m.put(kv[i],kv[i+1]);return m;}
 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private UUID cell;
 private void activate()throws SQLException{
  cell=UUID.randomUUID();
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",scope.tenant(),cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",scope.tenant(),cell,scope.facility(),"S-"+scope.facility());
  }
  TestScopeSeed.seed(scope);
  new LongitudinalJdbcProvisioning(ds,KEYS).initialize(new TrustedAccessContext(scope.tenant(),scope.facility(),AUTHOR,Set.of("encounter.provision"),Set.of(scope.patient())),
   new TrustedClinicalAccessEvidence(scope.tenant(),scope.facility(),AUTHOR,scope.patient(),now.minusSeconds(60),now.plusSeconds(600),true,true,true,true,true,true,true,Set.of("encounter.provision")),scope,now);
  run(AUTHOR,"encounter.checkin",Map.of());run(AUTHOR,"encounter.activate",Map.of());
 }
 private ProfessionalAuthorityJdbc registry(TrustedAccessContext c){
  return new ProfessionalAuthorityJdbc(()->{Connection k=ds.getConnection();k.setAutoCommit(false);ScopedDbTransaction.bind(k,c);return k;});
 }
 private UUID credential(UUID practitioner){
  try(Connection c=admin()){return org.medicuria.facility.CredentialSeed.verified(c,scope.tenant(),scope.facility(),practitioner);}catch(SQLException e){throw new IllegalStateException(e);}
 }
 private UUID grant(UUID practitioner,String code,Instant from,Instant until){
  var c=id(CREDENTIALER,Set.of("authority:grant"));
  return registry(c).grant(c,UUID.randomUUID(),new ProfessionalAuthorityJdbc.Grant(practitioner,code,"credential-file:synthetic-0001",from,until,credential(practitioner)),now).grantId();
 }
 private void readyNote(UUID note)throws SQLException{
  run(AUTHOR,"note.create_draft",n(note));run(AUTHOR,"note.write_draft",n(note,"body","Synthetic narrative."));
  run(AUTHOR,"note.request_review",n(note,"reviewerId",REVIEWER.toString()));run(REVIEWER,"note.ready_to_sign",n(note));
 }
 private String status(UUID note){return gateway.note(id(AUTHOR,CAPS),proof(AUTHOR),scope,note,now).status().name();}

 @Test void aSignatureNeedsALiveRegistryGrantAndAnEmptyRegistryDeniesEverything()throws Exception{
  ready();activate();UUID note=UUID.randomUUID();readyNote(note);
  long rev=revision();
  // the registry ships empty: the author has every capability and the state machine allows signing, yet nothing is signed
  assertThrows(SecurityException.class,()->run(AUTHOR,"note.sign",n(note)));
  assertEquals(rev,revision(),"a refused signature commits nothing");
  assertEquals("READY",status(note));
  // a grant for ANOTHER practitioner, or for ANOTHER code, does not help
  grant(REVIEWER,CODE,now.minusSeconds(60),null);
  grant(AUTHOR,"SYNTHETIC_OTHER_CODE",now.minusSeconds(60),null);
  assertThrows(SecurityException.class,()->run(AUTHOR,"note.sign",n(note)));
  // an expired grant and a not-yet-valid grant do not help
  grant(AUTHOR,CODE,now.minusSeconds(3600),now.minusSeconds(60));
  assertThrows(SecurityException.class,()->run(AUTHOR,"note.sign",n(note)));
  grant(AUTHOR,CODE,now.plusSeconds(3600),null);
  assertThrows(SecurityException.class,()->run(AUTHOR,"note.sign",n(note)));
  assertEquals("READY",status(note));
  // a current grant allows the signature
  UUID live=grant(AUTHOR,CODE,now.minusSeconds(60),now.plusSeconds(3600));
  run(AUTHOR,"note.sign",n(note));
  assertEquals("SIGNED",status(note));
  // revoking the grant blocks the next signature (an amendment) immediately; the signed original is untouched
  var c=id(CREDENTIALER,Set.of("authority:grant"));
  registry(c).revoke(c,live,"SYNTHETIC_REVOKED",now);
  UUID amend=UUID.randomUUID();
  run(AUTHOR,"note.start_amendment",Map.of("noteId",amend.toString(),"parentId",note.toString()));
  run(AUTHOR,"note.update_amendment",Map.of("noteId",amend.toString(),"body","Synthetic correction"));
  assertThrows(SecurityException.class,()->run(AUTHOR,"note.sign_amendment",Map.of("noteId",amend.toString())));
  assertEquals("SIGNED",status(note),"parent not amended without authority");
 }

 /** The hospital administrator switches notes.signing_requires_second_review on or off (V509), as the settings screen does, on a scoped connection. */
 private void secondReview(boolean on)throws SQLException{
  var admin=id(CREDENTIALER,Set.of(org.medicuria.workflowrules.WorkflowRules.CHANGE));
  try(Connection c=ds.getConnection()){
   c.setAutoCommit(false);ScopedDbTransaction.bind(c,admin);
   org.medicuria.workflowrules.WorkflowRules.change(c,admin,UUID.randomUUID(),org.medicuria.workflowrules.WorkflowRule.NOTES_SIGNING_REQUIRES_SECOND_REVIEW.key(),null,on,"HOSPITAL_POLICY",now);
   c.commit();
  }
 }
 private State load(){State[] out=new State[1];new LongitudinalJdbcPersistence(ds,KEYS).transaction(scope,tx->{out[0]=tx.loadLocked();return null;});return out[0];}

 @Test void theAuthorSignsADraftAloneUntilTheFacilityRequiresASecondReview()throws Exception{
  ready();activate();grant(AUTHOR,CODE,now.minusSeconds(60),null);
  // Default (no saved rule): the author signs their own draft alone, and the note records it.
  UUID alone=UUID.randomUUID();
  run(AUTHOR,"note.create_draft",n(alone));run(AUTHOR,"note.write_draft",n(alone,"body","Synthetic narrative."));
  run(AUTHOR,"note.sign",n(alone));
  assertEquals("SIGNED",status(alone));
  State s=load();assertTrue(s.notes.get(alone).singleAuthorSigned,"stamped as signed alone");assertTrue(auditValid(s));
  // The registry gate still applies to a signature made alone: without a live grant nothing is signed.
  UUID noGrant=UUID.randomUUID();
  run(REVIEWER,"note.create_draft",n(noGrant));run(REVIEWER,"note.write_draft",n(noGrant,"body","Synthetic narrative."));
  assertThrows(SecurityException.class,()->run(REVIEWER,"note.sign",n(noGrant)));
  assertEquals("DRAFT",status(noGrant,REVIEWER));
  // Rule on: the same command from a draft is refused and commits nothing; the review path signs.
  secondReview(true);
  UUID reviewed=UUID.randomUUID();
  run(AUTHOR,"note.create_draft",n(reviewed));run(AUTHOR,"note.write_draft",n(reviewed,"body","Synthetic narrative."));
  long rev=revision();
  assertThrows(IllegalStateException.class,()->run(AUTHOR,"note.sign",n(reviewed)),"a second review is required");
  assertEquals(rev,revision(),"a refused signature commits nothing");
  run(AUTHOR,"note.request_review",n(reviewed,"reviewerId",REVIEWER.toString()));run(REVIEWER,"note.ready_to_sign",n(reviewed));
  run(AUTHOR,"note.sign",n(reviewed));
  assertEquals("SIGNED",status(reviewed));assertFalse(load().notes.get(reviewed).singleAuthorSigned);
  // Rule off again: a draft is signed alone at once (the next action reads the new value).
  secondReview(false);
  UUID again=UUID.randomUUID();
  run(AUTHOR,"note.create_draft",n(again));run(AUTHOR,"note.write_draft",n(again,"body","Synthetic narrative."));
  run(AUTHOR,"note.sign",n(again));
  assertEquals("SIGNED",status(again));
 }
 private String status(UUID note,UUID reader){return gateway.note(id(reader,CAPS),proof(reader),scope,note,now).status().name();}

 // ---- a privilege withdrawn while a signature is being made ----
 @FunctionalInterface private interface Step { void run()throws Exception; }
 private static void step(Step s){try{s.run();}catch(RuntimeException e){throw e;}catch(Exception e){throw new IllegalStateException(e);}}
 /** The real store with one synchronization point after the gateway's registry check and before the case row is locked, and one after the revision is written and before it commits. */
 private LongitudinalAuthenticatedGateway bracketed(Step afterRegistryCheck,Step beforeCommit){
  var real=new LongitudinalJdbcPersistence(ds,KEYS);
  Persistence store=new Persistence(){
   @Override public <T> T transaction(Scope sc,Function<Persistence.Tx,T> action){
    step(afterRegistryCheck);
    return real.transaction(sc,tx->{T out=action.apply(tx);step(beforeCommit);return out;});
   }
  };
  return new LongitudinalAuthenticatedGateway(store,new NoteSigningPolicy(ProfessionalAuthorityJdbc.scopedRegistryGate(ds),
    Map.of("note.sign",Set.of(CODE),"note.sign_amendment",Set.of(CODE),"note.cosign",Set.of(CODE))));
 }
 private void sign(LongitudinalAuthenticatedGateway gw,UUID actor,String op,UUID note)throws SQLException{
  gw.command(id(actor,CAPS),proof(actor),scope,new Command(UUID.randomUUID(),revision(),now),op,n(note),now);
 }
 private void revoke(UUID grant,Instant at){var c=id(CREDENTIALER,Set.of("authority:grant"));registry(c).revoke(c,grant,"SYNTHETIC_REVOKED",at);}
 private Note stored(UUID note){return new LongitudinalJdbcPersistence(ds,KEYS).transaction(scope,tx->tx.loadLocked()).notes.get(note);}
 private Instant revokedAt(UUID grant)throws SQLException{
  try(Connection c=admin();PreparedStatement s=c.prepareStatement("SELECT revoked_at FROM professional_authority_grants WHERE grant_id=?")){s.setObject(1,grant);try(ResultSet r=s.executeQuery()){r.next();return r.getTimestamp(1).toInstant();}}
 }
 /** Waits until a backend running this statement on the grant registry is blocked on a lock. */
 private static void awaitBlocked(String statement)throws Exception{
  long end=System.nanoTime()+TimeUnit.MILLISECONDS.toNanos(2500);
  try(Connection c=admin();PreparedStatement s=c.prepareStatement("SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() AND wait_event_type='Lock' AND query LIKE ?")){
   s.setString(1,"%professional_authority_grants%"+statement+"%");
   while(System.nanoTime()<end){try(ResultSet r=s.executeQuery()){r.next();if(r.getLong(1)>0)return;}Thread.sleep(20);}
  }
  fail("no backend blocked on: "+statement);
 }

 @Test void aRevocationCommittedBetweenTheRegistryCheckAndTheRevisionRefusesEverySignature()throws Exception{
  ready();activate();UUID note=UUID.randomUUID();readyNote(note);
  UUID first=grant(AUTHOR,CODE,now.minusSeconds(60),null);long before=revision();
  assertThrows(SecurityException.class,()->sign(bracketed(()->revoke(first,now),()->{}),AUTHOR,"note.sign",note));
  assertEquals("READY",status(note));assertEquals(before,revision(),"a refused signature commits nothing");
  // Another current grant still signs: one withdrawn grant does not cancel the rest.
  UUID second=grant(AUTHOR,CODE,now.minusSeconds(60),null),third=grant(AUTHOR,CODE,now.minusSeconds(60),null);
  sign(bracketed(()->revoke(second,now),()->{}),AUTHOR,"note.sign",note);assertEquals("SIGNED",status(note));
  // Cosignature and amendment signature are bracketed the same way; the signed original is untouched.
  run(AUTHOR,"note.request_cosign",n(note,"reviewerId",REVIEWER.toString()));
  UUID cosigner=grant(REVIEWER,CODE,now.minusSeconds(60),null);
  assertThrows(SecurityException.class,()->sign(bracketed(()->revoke(cosigner,now),()->{}),REVIEWER,"note.cosign",note));
  assertNull(stored(note).cosigner);
  UUID amend=UUID.randomUUID();
  run(AUTHOR,"note.start_amendment",Map.of("noteId",amend.toString(),"parentId",note.toString()));run(AUTHOR,"note.update_amendment",n(amend,"body","Synthetic correction"));
  assertThrows(SecurityException.class,()->sign(bracketed(()->revoke(third,now),()->{}),AUTHOR,"note.sign_amendment",amend));
  assertEquals("DRAFT",status(amend));assertEquals("SIGNED",status(note));
 }

 @Test void aSignatureWaitsForARevocationInProgressAndIsThenRefused()throws Exception{
  ready();activate();UUID note=UUID.randomUUID();readyNote(note);UUID live=grant(AUTHOR,CODE,now.minusSeconds(60),null);
  var pool=Executors.newSingleThreadExecutor();
  try(Connection revoking=ds.getConnection()){
   revoking.setAutoCommit(false);ScopedDbTransaction.bind(revoking,id(CREDENTIALER,Set.of("authority:grant")));
   var signing=new Future<?>[1];
   try(PreparedStatement s=revoking.prepareStatement("UPDATE professional_authority_grants SET revoked_by=?,revoked_at=clock_timestamp(),revoke_reason='SYNTHETIC_REVOKED' WHERE grant_id=?")){
    s.setObject(1,CREDENTIALER);s.setObject(2,live);assertEquals(1,s.executeUpdate());
   }
   signing[0]=pool.submit(()->{sign(gateway,AUTHOR,"note.sign",note);return null;});
   awaitBlocked("FOR SHARE");
   revoking.commit();
   var refused=assertThrows(ExecutionException.class,()->signing[0].get(20,TimeUnit.SECONDS));
   assertInstanceOf(SecurityException.class,refused.getCause());
  }finally{pool.shutdownNow();}
  assertEquals("READY",status(note));
 }

 @Test void aRevocationWaitsForASignatureBeingWrittenAndIsRecordedAfterIt()throws Exception{
  ready();activate();UUID note=UUID.randomUUID();
  run(AUTHOR,"note.create_draft",n(note));run(AUTHOR,"note.write_draft",n(note,"body","Synthetic narrative."));
  run(AUTHOR,"note.add_diagnosis",n(note,"code","SYNTHETIC-DX-1"));run(AUTHOR,"note.attach_reference",n(note,"reference","synthetic-attachment-1"));
  run(AUTHOR,"note.request_review",n(note,"reviewerId",REVIEWER.toString()));run(REVIEWER,"note.ready_to_sign",n(note));
  UUID live=grant(AUTHOR,CODE,now.minusSeconds(60),null);
  var pool=Executors.newSingleThreadExecutor();var revocation=new Future<?>[1];
  try{
   sign(bracketed(()->{},()->{
    revocation[0]=pool.submit(()->revoke(live,now.minusSeconds(5)));
    awaitBlocked("FOR NO KEY UPDATE");
   }),AUTHOR,"note.sign",note);
   revocation[0].get(20,TimeUnit.SECONDS);
  }finally{pool.shutdownNow();}
  Note signed=stored(note);
  assertEquals(Note.Status.SIGNED,signed.status);assertEquals(AUTHOR,signed.signer);
  assertFalse(revokedAt(live).isBefore(signed.signedAt),"the revocation is never dated before a signature it waited for");
  // The next signature is refused. With a new grant the amendment signs and the original keeps its text, diagnosis and attachment.
  UUID amend=UUID.randomUUID();
  run(AUTHOR,"note.start_amendment",Map.of("noteId",amend.toString(),"parentId",note.toString()));run(AUTHOR,"note.update_amendment",n(amend,"body","Synthetic correction"));
  assertThrows(SecurityException.class,()->run(AUTHOR,"note.sign_amendment",n(amend)));
  grant(AUTHOR,CODE,now.minusSeconds(60),null);run(AUTHOR,"note.sign_amendment",n(amend));
  Note original=stored(note);
  assertEquals(Note.Status.AMENDED,original.status);assertEquals("Synthetic narrative.",original.body);assertEquals(signed.signedAt,original.signedAt);assertEquals(AUTHOR,original.signer);
  assertTrue(original.diagnosisCodes.contains("SYNTHETIC-DX-1")&&original.references.contains("synthetic-attachment-1"));
  assertEquals("Synthetic correction",stored(amend).body);assertEquals(Note.Status.SIGNED,stored(amend).status);
 }

 @Test void registryGrantsAreFacilityScopedSoAnotherFacilitiesGrantNeverSigns()throws Exception{
  ready();activate();UUID note=UUID.randomUUID();readyNote(note);
  UUID otherFacility=UUID.randomUUID();
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",scope.tenant(),cell,otherFacility,"S-"+otherFacility);
   exec(c,"INSERT INTO professional_authority_grants(tenant_id,facility_id,grant_id,command_id,practitioner_id,privilege_code,evidence_ref,valid_from,granted_by,granted_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
     scope.tenant(),otherFacility,UUID.randomUUID(),UUID.randomUUID(),AUTHOR,CODE,"credential-file:synthetic-0002",Timestamp.from(now.minusSeconds(60)),CREDENTIALER,Timestamp.from(now));
  }
  assertThrows(SecurityException.class,()->run(AUTHOR,"note.sign",n(note)),"a grant in another facility is invisible under FORCE RLS");
  assertEquals("READY",status(note));
 }

 @Test void theDefaultGatewayAndARegistryOutageBothFailClosed()throws Exception{
  ready();activate();UUID note=UUID.randomUUID();readyNote(note);
  grant(AUTHOR,CODE,now.minusSeconds(60),null);
  var denyAll=new LongitudinalAuthenticatedGateway(new LongitudinalJdbcPersistence(ds,KEYS));
  assertThrows(SecurityException.class,()->denyAll.command(id(AUTHOR,CAPS),proof(AUTHOR),scope,new Command(UUID.randomUUID(),revision(),now),"note.sign",n(note),now),
   "an unconfigured gateway never signs even with a registry grant");
  DataSource broken=(DataSource)Proxy.newProxyInstance(DataSource.class.getClassLoader(),new Class<?>[]{DataSource.class},(p,m,a)->{throw new SQLException("down");});
  var gw=new LongitudinalAuthenticatedGateway(new LongitudinalJdbcPersistence(ds,KEYS),new NoteSigningPolicy(ProfessionalAuthorityJdbc.scopedRegistryGate(broken),Map.of("note.sign",Set.of(CODE))));
  assertThrows(SecurityException.class,()->gw.command(id(AUTHOR,CAPS),proof(AUTHOR),scope,new Command(UUID.randomUUID(),revision(),now),"note.sign",n(note),now));
  run(AUTHOR,"note.sign",n(note));
  assertEquals("SIGNED",status(note));
 }
}
