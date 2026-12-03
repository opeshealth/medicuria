package org.medicuria.longitudinal;

import java.lang.reflect.Proxy;
import java.sql.*;
import java.time.*;
import java.util.*;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedClinicalAccessEvidence;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.longitudinal.ClinicalCaseCore.*;

/**
 * MEGA-600 M05 clinical documentation on a REAL disposable PostgreSQL 18.6 as the restricted runtime role (R002 overlay).
 * Drives the EXISTING NoteActions / EncounterActions / ClinicalCaseCore / LongitudinalJdbcPersistence; nothing is reimplemented.
 * Synthetic data only. Persistence of the shared aggregate is also covered by the M04 PR's LongitudinalPgIntegrationTest.
 */
final class NoteDocumentationPgIntegrationTest {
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

 private final UUID AUTHOR=UUID.randomUUID(),REVIEWER=UUID.randomUUID(),THIRD=UUID.randomUUID();
 private final Scope scope=new Scope(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID());
 private static final Set<String> ALL=Set.of("encounter.write","encounter.assign","encounter.discharge.authorize","note.write","note.sign","note.cosign","note.error.flag");
 private Actor author=new Actor(AUTHOR,ALL),reviewer=new Actor(REVIEWER,ALL),third=new Actor(THIRD,ALL);
 private Actor withoutCosign(UUID id){return new Actor(id,Set.of("encounter.write","note.write","note.sign","note.error.flag"));}
 private Actor withoutErrorFlag(UUID id){return new Actor(id,Set.of("encounter.write","note.write","note.sign","note.cosign"));}
 private final ClinicalCaseCore core=new ClinicalCaseCore(new LongitudinalJdbcPersistence(source(),KEYS));
 private int tick=0;

 private void provision(){
  Instant now=Instant.now();
  var id=new TrustedAccessContext(scope.tenant(),scope.facility(),AUTHOR,Set.of("encounter.provision"),Set.of(scope.patient()));
  var proof=new TrustedClinicalAccessEvidence(scope.tenant(),scope.facility(),AUTHOR,scope.patient(),now.minusSeconds(10),now.plusSeconds(60),true,true,true,true,true,true,true,Set.of("encounter.provision"));
  TestScopeSeed.seed(scope);
  new LongitudinalJdbcProvisioning(source(),KEYS).initialize(id,proof,scope,now);
 }
 private long revision()throws SQLException{
  try(Connection c=admin();PreparedStatement s=c.prepareStatement("SELECT revision FROM medicuria_longitudinal_cases_quarantine WHERE encounter_id=?")){s.setObject(1,scope.encounter());try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}
 }
 private long count(String sql,Object...args)throws SQLException{
  try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<args.length;i++)s.setObject(i+1,args[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}
 }
 private Command cmd()throws SQLException{return new Command(UUID.randomUUID(),revision(),Instant.parse("2026-10-31T09:00:00Z").plusSeconds(++tick));}
 private void enc(Actor who,String op,Map<String,String> arg)throws SQLException{EncounterActions.run(core,scope,who,cmd(),op,arg);}
 private void note(Actor who,String op,Map<String,String> arg)throws SQLException{NoteActions.run(core,scope,who,cmd(),op,arg);}
 private void activate()throws SQLException{provision();enc(author,"encounter.checkin",Map.of());enc(author,"encounter.activate",Map.of());}
 private State load(){State[] out=new State[1];new LongitudinalJdbcPersistence(source(),KEYS).transaction(scope,tx->{out[0]=tx.loadLocked();return null;});return out[0];}
 private static Map<String,String> n(UUID id,String...kv){Map<String,String> m=new LinkedHashMap<>();m.put("noteId",id.toString());for(int i=0;i<kv.length;i+=2)m.put(kv[i],kv[i+1]);return m;}
 private void signedNote(UUID id)throws SQLException{
  note(author,"note.create_draft",n(id));note(author,"note.write_draft",n(id,"body","Synthetic clinician authored observation."));
  note(author,"note.request_review",n(id,"reviewerId",REVIEWER.toString()));note(reviewer,"note.ready_to_sign",n(id));note(author,"note.sign",n(id));
 }

 @Test void theDraftReviewRevisionAndSigningLoopIsEnforcedAndPersisted()throws Exception{
  ready();activate();UUID id=UUID.randomUUID();
  note(author,"note.create_draft",n(id));
  assertThrows(IllegalStateException.class,()->note(author,"note.request_review",n(id,"reviewerId",REVIEWER.toString())),"an empty draft cannot be sent for review");
  note(author,"note.write_draft",n(id,"body","First draft of a synthetic clinical note."));
  assertThrows(IllegalStateException.class,()->note(reviewer,"note.write_draft",n(id,"body","Another author's text")),"only the author edits a draft");
  assertThrows(IllegalStateException.class,()->note(author,"note.request_review",n(id,"reviewerId",AUTHOR.toString())),"nobody reviews their own note");
  note(author,"note.request_review",n(id,"reviewerId",REVIEWER.toString()));
  assertThrows(IllegalStateException.class,()->note(author,"note.write_draft",n(id,"body","edit during review")),"no edits while under review");
  assertThrows(IllegalStateException.class,()->note(third,"note.reviewer_comment",n(id,"comment","not the reviewer")));
  note(reviewer,"note.reviewer_comment",n(id,"comment","Please clarify the timeline."));
  note(reviewer,"note.request_revision",n(id));
  note(author,"note.resume_draft",n(id));
  note(author,"note.write_draft",n(id,"body","Second draft with a clarified timeline."));
  note(author,"note.request_review",n(id,"reviewerId",REVIEWER.toString()));
  assertThrows(IllegalStateException.class,()->note(author,"note.ready_to_sign",n(id)),"the author cannot mark their own note ready");
  note(reviewer,"note.ready_to_sign",n(id));
  assertThrows(IllegalStateException.class,()->note(reviewer,"note.sign",n(id)),"only the author signs");
  assertThrows(SecurityException.class,()->note(new Actor(AUTHOR,Set.of("encounter.write","note.write")),"note.sign",n(id)),"signing needs the note.sign capability");
  note(author,"note.sign",n(id));
  State s=load();
  assertEquals(Note.Status.SIGNED,s.notes.get(id).status);assertEquals(AUTHOR,s.notes.get(id).signer);assertNotNull(s.notes.get(id).signedAt);
  assertTrue(auditValid(s));
  assertEquals(revision(),count("SELECT count(*) FROM medicuria_longitudinal_outbox_quarantine WHERE encounter_id=?",scope.encounter()));
 }

 @Test void aSignedNoteIsImmutableAndAnAmendmentKeepsTheOriginalBodyIntact()throws Exception{
  ready();activate();UUID id=UUID.randomUUID(),amend=UUID.randomUUID();signedNote(id);
  String original=load().notes.get(id).body;
  for(String op:List.of("note.write_draft","note.title_draft"))
   assertThrows(IllegalStateException.class,()->note(author,op,n(id,op.endsWith("title_draft")?"title":"body","overwrite")),op+" on a signed note");
  assertThrows(IllegalStateException.class,()->note(author,"note.request_review",n(id,"reviewerId",REVIEWER.toString())));
  note(author,"note.start_amendment",n(amend,"parentId",id.toString()));
  note(author,"note.update_amendment",n(amend,"body","Addendum: corrected the recorded onset time."));
  assertThrows(IllegalStateException.class,()->note(reviewer,"note.update_amendment",n(amend,"body","hijack")),"only the amendment author edits it");
  note(author,"note.sign_amendment",n(amend));
  State s=load();
  assertEquals(Note.Status.AMENDED,s.notes.get(id).status);assertEquals(Note.Status.SIGNED,s.notes.get(amend).status);assertEquals(id,s.notes.get(amend).parent);
  assertEquals(original,s.notes.get(id).body,"the original signed text is never overwritten");
  assertNotEquals(original,s.notes.get(amend).body);
  assertThrows(SecurityException.class,()->note(author,"note.start_amendment",n(UUID.randomUUID(),"parentId",UUID.randomUUID().toString())),"an amendment needs an existing signed parent");
 }

 @Test void coSignatureNeedsTheDesignatedReviewerAndTheCosignCapability()throws Exception{
  ready();activate();UUID id=UUID.randomUUID();signedNote(id);
  assertThrows(IllegalStateException.class,()->note(reviewer,"note.request_cosign",n(id,"reviewerId",THIRD.toString())),"only the signer requests a co-signature");
  assertThrows(IllegalStateException.class,()->note(author,"note.request_cosign",n(id,"reviewerId",AUTHOR.toString())),"no self co-signature");
  note(author,"note.request_cosign",n(id,"reviewerId",THIRD.toString()));
  assertThrows(IllegalStateException.class,()->note(reviewer,"note.cosign",n(id)),"only the designated co-signer");
  assertThrows(SecurityException.class,()->note(withoutCosign(THIRD),"note.cosign",n(id)),"the cosign capability is required");
  note(third,"note.cosign",n(id));
  State s=load();assertEquals(THIRD,s.notes.get(id).cosigner);assertNotNull(s.notes.get(id).cosignedAt);
  assertThrows(IllegalStateException.class,()->note(third,"note.cosign",n(id)),"a note is co-signed once");
 }

 @Test void enteredInErrorNeedsItsCapabilityKeepsTheContentAndEndsEditing()throws Exception{
  ready();activate();UUID id=UUID.randomUUID();signedNote(id);String body=load().notes.get(id).body;
  assertThrows(SecurityException.class,()->note(withoutErrorFlag(AUTHOR),"note.entered_in_error",n(id,"reason","wrong patient")));
  note(author,"note.entered_in_error",n(id,"reason","Recorded against the wrong patient"));
  State s=load();assertEquals(Note.Status.ENTERED_IN_ERROR,s.notes.get(id).status);assertEquals(body,s.notes.get(id).body,"content is retained for the record");
  assertEquals("Recorded against the wrong patient",s.notes.get(id).errorReason);
  assertThrows(IllegalStateException.class,()->note(author,"note.entered_in_error",n(id,"reason","again")));
  assertThrows(IllegalStateException.class,()->note(author,"note.start_amendment",n(UUID.randomUUID(),"parentId",id.toString())),"an erroneous note cannot be amended");
 }

 @Test void documentationRequiresAnActiveEncounterAndIsRefusedAfterClosure()throws Exception{
  ready();provision();UUID id=UUID.randomUUID();
  assertThrows(IllegalStateException.class,()->note(author,"note.create_draft",n(id)),"no note before the encounter is active");
  enc(author,"encounter.checkin",Map.of());enc(author,"encounter.activate",Map.of());enc(author,"encounter.assign_clinician",Map.of("clinicianId",AUTHOR.toString()));
  signedNote(id);
  enc(author,"encounter.submit_discharge_plan",Map.of("plan","Synthetic clinician-authored discharge plan"));
  enc(reviewer,"encounter.authorize_discharge",Map.of("authority","Verified responsible clinician attestation"));
  assertEquals(Stage.DISCHARGED,load().stage);
  assertThrows(IllegalStateException.class,()->note(author,"note.create_draft",n(UUID.randomUUID())),"no new note after closure");
  assertEquals(Note.Status.SIGNED,load().notes.get(id).status,"the signed record is untouched");
 }

 @Test void noteTextNeverAppearsInTheDatabaseAndAnotherScopeCannotReachTheNote()throws Exception{
  ready();activate();UUID id=UUID.randomUUID();
  note(author,"note.create_draft",n(id));note(author,"note.write_draft",n(id,"body","Synthetic body containing QUOKKA-PLAINTEXT-MARKER."));
  note(author,"note.set_section",n(id,"section","assessment","text","Synthetic section KANGAROO-PLAINTEXT-MARKER"));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_longitudinal_cases_quarantine WHERE position(convert_to('QUOKKA-PLAINTEXT-MARKER','UTF8') in encrypted_snapshot)>0 OR position(convert_to('KANGAROO-PLAINTEXT-MARKER','UTF8') in encrypted_snapshot)>0"));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_longitudinal_events_quarantine WHERE action LIKE '%PLAINTEXT%' OR state_digest LIKE '%PLAINTEXT%'"));
  Scope other=new Scope(scope.tenant(),scope.facility(),UUID.randomUUID(),scope.encounter());
  assertThrows(SecurityException.class,()->NoteActions.run(core,other,author,new Command(UUID.randomUUID(),0,Instant.now()),"note.write_draft",n(id,"body","cross-patient write")));
 }
}
