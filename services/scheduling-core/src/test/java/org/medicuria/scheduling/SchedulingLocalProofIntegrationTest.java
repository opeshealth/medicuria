package org.medicuria.scheduling;

import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.*;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.scheduling.SchedulingApplication.*;
import static org.medicuria.scheduling.SchedulingStore.*;

/** M02 V013: identity proofs signed by M01 and redeemed once, on a REAL PostgreSQL 18.6 as the restricted runtime role. Synthetic data only. */
class SchedulingLocalProofIntegrationTest {
 private static final Set<String> GRANTS=Set.of("m02:read","m02:read_patient","m02:resource_write","m02:slot_publish","m02:book","m02:waitlist","m02:offer","m02:waitlist_accept","m02:confirm","m02:arrive");
 private final UUID cell=UUID.randomUUID(),fac=UUID.randomUUID(),patient=UUID.randomUUID(),registrar=UUID.randomUUID(),verifier=UUID.randomUUID();
 private final Actor clerk=who(UUID.randomUUID()),other=who(UUID.randomUUID());
 private Actor who(UUID id){return new Actor(id,cell,fac,GRANTS);}
 private JdbcTemplate admin,run;private SchedulingStore store;private KeyPair keys;private IdentityProofVerifier proofs;
 private static UUID key(){return UUID.randomUUID();}
 private static String code(Executable x){return assertThrows(Denied.class,x::run).code;}
 private interface Executable{void run();}
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M02_PG_TEST")));
  String url=System.getenv("MEDICURIA_M02_TEST_JDBC_URL");
  var root=new DriverManagerDataSource(url,System.getenv("MEDICURIA_M02_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M02_TEST_ADMIN_PASSWORD"));admin=new JdbcTemplate(root);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_schedule_runtime') THEN CREATE ROLE medicuria_schedule_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm02-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_schedule CASCADE");
  try(Connection c=root.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted(java.util.Comparator.comparingInt(p->Integer.parseInt(p.getFileName().toString().replaceAll("^[VR](\\d+).*","$1")))).toList())s.execute(Files.readString(f));}
  var runtime=new DriverManagerDataSource(url,"medicuria_schedule_runtime","m02-ci-only");run=new JdbcTemplate(runtime);
  store=new SchedulingStore(run,JsonMapper.builder().build(),new DataSourceTransactionManager(runtime),Clock.systemUTC(),"medicuria_schedule_runtime");
  keys=KeyPairGenerator.getInstance("Ed25519").generateKeyPair();proofs=new IdentityProofVerifier(Map.of("k1",keys.getPublic()));
 }
 /** The exact format of clinical-core IdentityProofSigner and PatientIdentityProofService.payload. */
 private String token(UUID id,UUID facility,UUID actor,String purpose,boolean verified,Instant issued,Duration valid){return token(id,facility,actor,purpose,verified,issued,valid,"");}
 private String token(UUID id,UUID facility,UUID actor,String purpose,boolean verified,Instant issued,Duration valid,String more){
  try{
   Base64.Encoder b=Base64.getUrlEncoder().withoutPadding();
   String json="{\"v\":1,\"proofId\":\""+id+"\",\"facility\":\""+facility+"\",\"patient\":\""+patient+"\",\"patientRevision\":2,\"purpose\":\""+purpose+"\",\"actor\":\""+actor+"\",\"assurance\":\""+(verified?"VERIFIED":"PROVISIONAL")+"\",\"intakeMinutes\":30,\"evidenceKind\":\"DEMOGRAPHICS\",\"approvedBy\":\""+registrar+"\",\"coApprovedBy\":"+(verified?"\""+verifier+"\"":"null")+",\"issuedAt\":\""+issued+"\",\"presentBy\":\""+issued.plusSeconds(600)+"\",\"validUntil\":\""+issued.plus(valid)+"\""+more+"}";
   String head="m01p1.k1."+b.encodeToString(json.getBytes(StandardCharsets.UTF_8));
   Signature s=Signature.getInstance("Ed25519");s.initSign(keys.getPrivate());s.update(head.getBytes(StandardCharsets.US_ASCII));return head+"."+b.encodeToString(s.sign());
  }catch(GeneralSecurityException e){throw new IllegalStateException(e);}
 }
 private String token(Actor a,String purpose){return token(key(),fac,a.id(),purpose,true,Instant.now(),Duration.ofDays(30));}
 private UUID redeem(Actor a,String token){return UUID.fromString((String)((Map<?,?>)store.redeem(a,key(),proofs.verify(a,token,Instant.now())).body()).get("proofId"));}
 private static UUID id(Reply r){return UUID.fromString((String)((Map<?,?>)r.body()).get("id"));}
 private UUID resource(){return id(store.resource(clerk,key(),new Resource("ROOM_"+key().toString().substring(0,8).toUpperCase(),"ROOM")));}
 private UUID slot(UUID res,int h){return id(store.slot(clerk,key(),new Slot(res,Instant.now().plusSeconds(h*3600L),Instant.now().plusSeconds(h*3600L+1800))));}

 @Test void aClerkRedeemsTheProofOnceAndBooks(){
  String t=token(clerk,"BOOK");UUID k=key();var v=proofs.verify(clerk,t,Instant.now());
  Reply first=store.redeem(clerk,k,v);assertEquals(201,first.status());assertEquals(first.body(),store.redeem(clerk,k,v).body(),"the same command answers the same");
  assertEquals("identity_proof_replayed",code(()->store.redeem(clerk,key(),v)));
  UUID p=v.proofId(),res=resource(),s=slot(res,2);
  assertEquals(patient,store.selectPatient(clerk,new PatientSelection(p,"BOOK")).get("patientRef"));
  assertEquals("evidence_unavailable",code(()->store.book(other,key(),new Booking(patient,p,s))),"the proof belongs to the clerk it was issued to");
  assertEquals("evidence_unavailable",code(()->store.book(clerk,key(),new Booking(key(),p,s))));
  assertEquals("evidence_unavailable",code(()->store.waitlist(clerk,key(),new Wait(patient,p,res))),"a BOOK proof is not a WAITLIST proof");
  assertEquals(201,store.book(clerk,key(),new Booking(patient,p,s)).status());
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_schedule.audit_events WHERE aggregate_type='patient_proof' AND aggregate_id=? AND actor_id=?",Integer.class,p,clerk.id()));
 }
 @Test void aForgedForeignLateOrUnknownTokenIsRefused()throws Exception{
  Instant now=Instant.now();String t=token(clerk,"BOOK");
  assertEquals("invalid_identity_proof",code(()->proofs.verify(clerk,t.replace("m01p1.k1.","m01p1.k2."),now)));
  String changed=t.substring(0,30)+(t.charAt(30)=='A'?'B':'A')+t.substring(31);assertEquals("invalid_identity_proof",code(()->proofs.verify(clerk,changed,now)));
  assertEquals("identity_proof_not_for_you",code(()->proofs.verify(other,t,now)));
  assertEquals("identity_proof_not_for_you",code(()->proofs.verify(clerk,token(key(),key(),clerk.id(),"BOOK",true,now,Duration.ofDays(1)),now)));
  assertEquals("identity_proof_expired",code(()->proofs.verify(clerk,t,now.plusSeconds(601))));
  assertEquals("identity_proof_expired",code(()->proofs.verify(clerk,t,now.minusSeconds(120))));
  assertEquals("identity_proof_not_configured",code(()->new IdentityProofVerifier("").verify(clerk,t,now)));
  Path dir=Files.createTempDirectory("m02keys");Files.writeString(dir.resolve("k1.pem"),"-----BEGIN PUBLIC KEY-----\n"+Base64.getMimeEncoder().encodeToString(keys.getPublic().getEncoded())+"\n-----END PUBLIC KEY-----\n");
  assertEquals(patient,new IdentityProofVerifier(dir.toString()).verify(clerk,t,now).patient());
 }
 @Test void concurrentRedemptionsStoreOneProof()throws Exception{
  var v=proofs.verify(clerk,token(clerk,"BOOK"),Instant.now());var pool=Executors.newFixedThreadPool(6);
  try{List<Future<Boolean>> all=new ArrayList<>();for(int i=0;i<6;i++)all.add(pool.submit(()->{try{store.redeem(clerk,key(),v);return true;}catch(Denied d){assertEquals("identity_proof_replayed",d.code);return false;}}));
   int won=0;for(var f:all)if(f.get())won++;assertEquals(1,won);}finally{pool.shutdown();}
 }
 @Test void theSecondApproverRuleHoldsForBothLevels(){
  UUID s=slot(resource(),2);
  // Verified: two approvers, so the registrar may book and the verifier may confirm.
  Actor r=who(registrar),w=who(verifier);UUID p=redeem(r,token(r,"BOOK"));
  UUID appt=id(store.book(r,key(),new Booking(patient,p,s)));assertEquals(200,store.appointmentAction(w,key(),appt,"confirm",new Closure(1,null)).status());
  // Provisional: the registrar is the only approver and cannot use the proof.
  var own=proofs.verify(r,token(key(),fac,registrar,"BOOK",false,Instant.now(),Duration.ofDays(5)),Instant.now());
  assertThrows(DataAccessException.class,()->store.redeem(r,key(),own));
  UUID q=redeem(clerk,token(key(),fac,clerk.id(),"BOOK",false,Instant.now(),Duration.ofDays(5)));UUID s2=slot(resource(),3);
  UUID a2=id(store.book(clerk,key(),new Booking(patient,q,s2)));
  assertEquals("evidence_unavailable",code(()->store.appointmentAction(r,key(),a2,"confirm",new Closure(1,null))));
  assertEquals(200,store.appointmentAction(clerk,key(),a2,"confirm",new Closure(1,null)).status());
 }
 /** V572: a hospital with one person at the desk. The mark comes only from the proof M01 signed. */
 @Test void theRegistrarBooksAloneWhenM01SignedThatTheHospitalAllowsIt(){
  Actor r=who(registrar);String alone=",\"registrarAlone\":true";
  UUID p=redeem(r,token(key(),fac,registrar,"BOOK",false,Instant.now(),Duration.ofDays(5),alone));
  UUID appt=id(store.book(r,key(),new Booking(patient,p,slot(resource(),2))));
  assertEquals(200,store.appointmentAction(r,key(),appt,"confirm",new Closure(1,null)).status());
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_schedule.patient_proofs SET registrar_alone=false WHERE proof_id=?",p),"the mark is part of the proof");
  var verified=proofs.verify(r,token(key(),fac,registrar,"BOOK",true,Instant.now(),Duration.ofDays(5),alone),Instant.now());
  assertThrows(DataAccessException.class,()->store.redeem(r,key(),verified),"a verified identity always has its two people");
 }
 @Test void anExpiredProofIsReplacedAtArrivalButARevokedOneIsNot(){
  UUID p=redeem(clerk,token(clerk,"BOOK")),appt=id(store.book(clerk,key(),new Booking(patient,p,slot(resource(),2))));
  store.appointmentAction(clerk,key(),appt,"confirm",new Closure(1,null));
  admin.update("UPDATE medicuria_schedule.patient_proofs SET valid_until=clock_timestamp() WHERE proof_id=?",p);
  assertEquals("evidence_unavailable",code(()->store.appointmentAction(clerk,key(),appt,"arrive",new Closure(2,null))));
  redeem(clerk,token(clerk,"ARRIVAL"));
  admin.update("UPDATE medicuria_schedule.patient_proofs SET revoked_at=clock_timestamp() WHERE proof_id=?",p);
  assertEquals("evidence_unavailable",code(()->store.appointmentAction(clerk,key(),appt,"arrive",new Closure(2,null))),"a revoked identity needs a new booking");
  UUID p2=redeem(clerk,token(clerk,"BOOK")),a2=id(store.book(clerk,key(),new Booking(patient,p2,slot(resource(),4))));
  store.appointmentAction(clerk,key(),a2,"confirm",new Closure(1,null));
  admin.update("UPDATE medicuria_schedule.patient_proofs SET valid_until=clock_timestamp() WHERE proof_id=?",p2);
  redeem(clerk,token(clerk,"ARRIVAL"));
  assertEquals(200,store.appointmentAction(clerk,key(),a2,"arrive",new Closure(2,null)).status());
 }
 @Test void anOfferedWaitlistPlaceIsAcceptedByAColleague(){
  UUID res=resource(),s=slot(res,2),p=redeem(clerk,token(clerk,"WAITLIST"));
  assertEquals("evidence_unavailable",code(()->store.book(clerk,key(),new Booking(patient,p,s))));
  UUID w=id(store.waitlist(clerk,key(),new Wait(patient,p,res)));store.offer(other,key(),w,new Offer(1,s));
  assertEquals(200,store.accept(other,key(),w,new Version(2)).status());
 }
 @Test void theRuntimeRoleCannotStoreAnyOtherProofOrChangeOne(){
  String sql="INSERT INTO medicuria_schedule.patient_proofs(proof_id,cell_id,facility_id,patient_ref,issuer,approved_by,valid_from,valid_until) VALUES(?,?,?,?,'synthetic-patient-issuer',?,now(),now()+interval '1 hour')";
  assertThrows(DataAccessException.class,()->store.scoped(clerk,()->run.update(sql,key(),cell,fac,patient,registrar)));
  UUID p=redeem(clerk,token(clerk,"BOOK"));
  assertThrows(DataAccessException.class,()->store.scoped(clerk,()->run.update("UPDATE medicuria_schedule.patient_proofs SET valid_until=valid_until WHERE proof_id=?",p)));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_schedule.patient_proofs SET presented_by=? WHERE proof_id=?",key(),p));
 }
 @Test void anM01MergeOrReversalRevokesEveryProofOfThePatientOnceAndOnlyInThisFacility(){
  UUID p=redeem(clerk,token(clerk,"BOOK")),p2=redeem(clerk,token(clerk,"WAITLIST"));
  UUID appt=id(store.book(clerk,key(),new Booking(patient,p,slot(resource(),2))));
  Actor relay=new Actor(UUID.randomUUID(),cell,fac,Set.of("m02:proof_revoke"));UUID event=key(),k=key();
  assertEquals("permission_denied",code(()->store.revokePatientProofs(clerk,key(),new ProofRevocation(patient,"PATIENT_MERGED",event))),"a clerk cannot revoke");
  assertEquals("invalid_revocation",code(()->store.revokePatientProofs(relay,key(),new ProofRevocation(patient,"BECAUSE",event))));
  var first=store.revokePatientProofs(relay,k,new ProofRevocation(patient,"PATIENT_MERGED",event));
  assertEquals(Map.of("status","REVOKED","revoked",2),first.body());
  assertEquals(first.body(),store.revokePatientProofs(relay,k,new ProofRevocation(patient,"PATIENT_MERGED",event)).body(),"the same command answers the same");
  assertEquals(Map.of("status","DUPLICATE","revoked",0),store.revokePatientProofs(relay,key(),new ProofRevocation(patient,"PATIENT_MERGED",event)).body(),"a redelivered event changes nothing");
  assertEquals(2,admin.queryForObject("SELECT count(*) FROM medicuria_schedule.patient_proofs WHERE patient_ref=? AND revoked_at IS NOT NULL",Integer.class,patient));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_schedule.audit_events WHERE aggregate_id=? AND action='REVOKE_PATIENT_MERGED'",Integer.class,event));
  assertEquals("evidence_unavailable",code(()->store.appointmentAction(clerk,key(),appt,"confirm",new Closure(1,null))),"the booking needs a new proof");
  // Another facility's relay sees nothing of this one.
  Actor elsewhere=new Actor(UUID.randomUUID(),cell,UUID.randomUUID(),Set.of("m02:proof_revoke"));
  assertEquals(Map.of("status","REVOKED","revoked",0),store.revokePatientProofs(elsewhere,key(),new ProofRevocation(patient,"MERGE_REVERSED",key())).body());
 }
 @Test void aDeathMarkedByMistakeGivesReceptionWhatToBookAgainOnce(){
  UUID appt=id(store.book(clerk,key(),new Booking(patient,redeem(clerk,token(clerk,"BOOK")),slot(resource(),50))));
  store.waitlist(clerk,key(),new Wait(patient,redeem(clerk,token(clerk,"WAITLIST")),resource()));
  Actor relay=new Actor(UUID.randomUUID(),cell,fac,Set.of("m02:proof_revoke"));
  store.revokePatientProofs(relay,key(),new ProofRevocation(patient,"DECEASED",key()));
  assertEquals("CANCELLED",admin.queryForObject("SELECT status FROM medicuria_schedule.appointments WHERE id=?",String.class,appt));
  UUID event=key();
  assertEquals(Map.of("status","CORRECTED","revoked",0,"toRebook",2),store.revokePatientProofs(relay,key(),new ProofRevocation(patient,"DEATH_CORRECTED",event)).body());
  assertEquals(Map.of("status","DUPLICATE","revoked",0),store.revokePatientProofs(relay,key(),new ProofRevocation(patient,"DEATH_CORRECTED",event)).body());
  assertEquals(0,((Map<?,?>)store.revokePatientProofs(relay,key(),new ProofRevocation(patient,"DEATH_CORRECTED",key())).body()).get("toRebook"),"a second correction asks for nothing twice");
  var asked=admin.queryForList("SELECT reason FROM medicuria_schedule.follow_ups WHERE patient_ref=? AND status='OPEN'",String.class,patient);
  assertEquals(2,asked.size());for(String r:asked){assertTrue(r.contains("par erreur")&&r.contains("by mistake"),r);assertFalse(r.toLowerCase().contains("death")||r.toLowerCase().contains("décès"),r);}
  assertEquals("CANCELLED",admin.queryForObject("SELECT status FROM medicuria_schedule.appointments WHERE id=?",String.class,appt),"nothing is booked by itself");
 }
}
