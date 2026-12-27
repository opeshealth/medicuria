package org.medicuria.portal;

import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import org.medicuria.portal.PatientPorts.*;
import org.medicuria.portal.PatientStore.*;
import org.medicuria.portal.Rules.*;

/** Real PostgreSQL tests for the patient screens. Synthetic ids only; the session/consent/slot/billing
 * seams are test doubles that exist only in this file. */
class PatientScreensPgTest {
 private static final UUID CELL=UUID.fromString("18000000-0000-4000-8000-000000000001");
 private static final UUID FAC=UUID.fromString("18000000-0000-4000-8000-000000000002");
 private static final UUID OTHER_FAC=UUID.fromString("18000000-0000-4000-8000-0000000000ff");
 private static final UUID PATIENT=UUID.fromString("18000000-0000-4000-8000-000000000003");
 private static final UUID STRANGER=UUID.fromString("18000000-0000-4000-8000-000000000004");
 private static final UUID CAREGIVER=UUID.fromString("18000000-0000-4000-8000-000000000005");
 private static final UUID A=UUID.fromString("18000000-0000-4000-8000-0000000000a1");
 private static final UUID B=UUID.fromString("18000000-0000-4000-8000-0000000000a2");
 private static final UUID C=UUID.fromString("18000000-0000-4000-8000-0000000000a3");
 private JdbcTemplate admin;private PortalStore store;private PatientStore ps;private DriverManagerDataSource runtime;
 private final AtomicBoolean consent=new AtomicBoolean(true);
 private UUID patientAcct,strangerAcct,caregiverAcct;
 private static UUID key(){return UUID.randomUUID();}
 private Actor who(UUID id){return new Actor(id,CELL,FAC,Rules.PERMISSIONS);}
 @SuppressWarnings("unchecked") private static Map<String,Object> body(PortalStore.Reply r){return (Map<String,Object>)r.body();}
 private static UUID rid(PortalStore.Reply r){return UUID.fromString((String)body(r).get("id"));}
 private static long ver(PortalStore.Reply r){return ((Number)body(r).get("version")).longValue();}
 private static String code(Runnable r){return assertThrows(Problem.class,r::run).code();}
 private PatientSession sess(UUID acct){return new PatientSession(acct,CELL,FAC);}
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_PORTAL_PG_TEST")));
  String url=System.getenv("MEDICURIA_PORTAL_TEST_JDBC_URL");
  var administrator=new DriverManagerDataSource(url,System.getenv("MEDICURIA_PORTAL_TEST_ADMIN_USER"),System.getenv("MEDICURIA_PORTAL_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(administrator);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_portal_runtime') "+
   "THEN CREATE ROLE medicuria_portal_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS "+
   "NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm18-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_portal CASCADE");
  try(Connection c=administrator.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){
   for(Path f:files.sorted(Comparator.comparingInt((Path f)->Integer.parseInt(f.getFileName().toString().replaceAll("^V(\\d+)__.*","$1")))).toList())s.execute(Files.readString(f));
  }
  runtime=new DriverManagerDataSource(url,"medicuria_portal_runtime","m18-ci-only");
  var jdbc=new JdbcTemplate(runtime);
  store=new PortalStore(jdbc,JsonMapper.builder().build(),new DataSourceTransactionManager(runtime),Clock.systemUTC(),"medicuria_portal_runtime");
  store.releaseConsentSource((c,f,s)->{}); // M32 consent granted for these synthetic releases
  consent.set(true);
  ps=new PatientStore(store,jdbc,Clock.systemUTC(),(c,f,s,a,sc)->consent.get(),
   (c,f,svc,from,to)->{throw new Problem("slots_unavailable");},
   new BillingSource(){
    public Map<String,Object> statement(UUID c,UUID f,UUID s){throw new Problem("billing_unavailable");}
    public Map<String,Object> startPayment(UUID c,UUID f,UUID s,String i,UUID k){throw new Problem("billing_unavailable");}});
  store.configure(who(A),key(),new ConfigValue("RELATIONSHIP","TEST_RELATIONSHIP",true));
  for(String sc:List.of("VIEW_RECORD","SEND_MESSAGES","MANAGE_APPOINTMENTS"))
   store.configure(who(A),key(),new ConfigValue("SCOPE",sc,true));
  store.configure(who(A),key(),new ConfigValue("SERVICE","TEST_SERVICE",true));
  store.configure(who(A),key(),new ConfigValue("TEAM","TEST_TEAM",true));
  patientAcct=activeAccount(PATIENT);strangerAcct=activeAccount(STRANGER);caregiverAcct=activeAccount(CAREGIVER);
 }
 private UUID activeAccount(UUID subject){
  var inv=store.invite(who(A),key(),new Invite(subject));
  var v=store.verifyAccount(who(B),key(),rid(inv),new Verification(1,"IDENTITY-EVIDENCE-"+subject));
  store.activateAccount(who(C),key(),rid(inv),new Version(ver(v)));
  return rid(inv);
 }
 private void proxyGrant(List<String> scopes){
  var g=store.createGrant(who(A),key(),new ProxyDraft(PATIENT,caregiverAcct,"TEST_RELATIONSHIP",scopes,"REL-EVIDENCE-1",
   Instant.now().minusSeconds(60),Instant.now().plusSeconds(3600)));
  var v=store.verifyGrant(who(B),key(),rid(g),new Verification(1,"VERIFICATION-REF-1"));
  store.activateGrant(who(C),key(),rid(g),new Version(ver(v)));
 }
 private PortalStore.Reply apptRequest(Instant start,Instant end){
  return ps.requestAppointment(sess(patientAcct),key(),new Appointment(null,"TEST_SERVICE",null,start,end,null));
 }
 private static Decision confirm(long v,String ref,Instant open,Instant close){
  return new Decision(v,true,ref,Instant.now().plusSeconds(3600),open,close,null,null,null);
 }

 @Test void defaultSeamsRefuse(){
  var d=new PatientPorts.Defaults();
  assertEquals("patient_identity_unverified",code(()->d.refusingPatientSession().resolve(null)));
  assertFalse(d.refusingConsent().permits(CELL,FAC,PATIENT,patientAcct,"VIEW_RECORD"));
  assertEquals("slots_unavailable",code(()->d.unavailableSlots().slots(CELL,FAC,"X",Instant.now(),Instant.now())));
  assertEquals("billing_unavailable",code(()->d.unavailableBilling().statement(CELL,FAC,PATIENT)));
  var api=new PatientApi(ps,j->{throw new RuntimeException("boom");},store,Clock.systemUTC(),null);
  assertEquals("patient_identity_unverified",code(()->api.home(null,null)));
  var nullApi=new PatientApi(ps,j->null,store,Clock.systemUTC(),null);
  assertEquals("patient_identity_unverified",code(()->nullApi.home(null,null)));
  var refusing=new PatientApi(ps,d.refusingPatientSession(),store,Clock.systemUTC(),null);
  assertEquals("patient_identity_unverified",code(()->refusing.record(null,null)));
 }
 @Test void formChoicesAreConfiguredCodesBehindTheSameAccessCheck(){
  assertEquals(List.of("TEST_SERVICE"),ps.services(sess(patientAcct),null));
  assertEquals(List.of("TEST_TEAM"),ps.teams(sess(patientAcct),null));
  assertThrows(Problem.class,()->ps.services(sess(strangerAcct),PATIENT));
  assertThrows(Problem.class,()->ps.teams(sess(strangerAcct),PATIENT));
 }
 /** What the administrator sets on the portal settings screen is what patients meet: closed portal, delay before results, no requests. */
 @Test void theHospitalsPortalSettingsAreObeyed(){
  var admin2=new PortalAdminStore(store,new JdbcTemplate(runtime),true,0,true,true);
  var rel=store.requestRelease(who(A),key(),new ReleaseRequest(PATIENT,"RESULT-REF-DELAY"));
  store.approveRelease(who(B),key(),rid(rel),new Version(1));
  assertEquals(1,((List<?>)ps.record(sess(patientAcct),null).get("items")).size());
  apply(admin2,"m18.resultsReleaseHours",24);
  assertEquals(0,((List<?>)ps.record(sess(patientAcct),null).get("items")).size());
  assertEquals("result_not_released",code(()->ps.openRecord(sess(patientAcct),null,"RESULT-REF-DELAY")));
  var tomorrow=new PortalStore(new JdbcTemplate(runtime),JsonMapper.builder().build(),new DataSourceTransactionManager(runtime),Clock.offset(Clock.systemUTC(),java.time.Duration.ofHours(25)),"medicuria_portal_runtime");
  assertEquals("ALLOWED",tomorrow.scoped(who(A),()->tomorrow.decide(who(A),patientAcct,PATIENT,"VIEW_RECORD","RESULT-REF-DELAY")));
  apply(admin2,"m18.patientAppointmentRequests",false);
  assertEquals(List.of(),ps.services(sess(patientAcct),null));
  assertEquals("appointment_requests_off",code(()->apptRequest(Instant.now().plusSeconds(60),Instant.now().plusSeconds(7200))));
  ps.touchSession(sess(patientAcct),"a".repeat(64),"Firefox");
  apply(admin2,"m18.portalOpen",false);
  assertEquals("portal_closed",code(()->ps.touchSession(sess(patientAcct),"a".repeat(64),"Firefox")));
 }
 /** Several reads of one page never wait for each other's write of the session; its last use is still kept, and a session signed out is still refused. */
 @Test void readsOfOneSessionDoNotWaitForEachOther()throws Exception{
  String hash="b".repeat(64),old="c".repeat(64),seen="SELECT last_seen>clock_timestamp()-interval '1 minute' FROM medicuria_portal.patient_sessions WHERE session_hash=?";
  ps.touchSession(sess(patientAcct),hash,"Firefox");
  try(Connection other=admin.getDataSource().getConnection();Statement s=other.createStatement()){
   other.setAutoCommit(false);
   s.execute("SELECT 1 FROM medicuria_portal.patient_sessions WHERE session_hash='"+hash+"' FOR UPDATE");
   assertTimeoutPreemptively(java.time.Duration.ofSeconds(5),()->ps.touchSession(sess(patientAcct),hash,"Firefox"));
   other.rollback();
  }
  admin.update("INSERT INTO medicuria_portal.patient_sessions(id,cell_id,facility_id,account_id,session_hash,device,first_seen,last_seen) "+
   "VALUES(?,?,?,?,?,'Firefox',clock_timestamp()-interval '2 hours',clock_timestamp()-interval '1 hour')",key(),CELL,FAC,patientAcct,old);
  ps.touchSession(sess(patientAcct),old,"Firefox");
  assertEquals(Boolean.TRUE,admin.queryForObject(seen,Boolean.class,old));
  admin.update("UPDATE medicuria_portal.patient_sessions SET ended_at=clock_timestamp(),ended_by=? WHERE session_hash=?",patientAcct,hash);
  assertEquals("patient_identity_unverified",code(()->ps.touchSession(sess(patientAcct),hash,"Firefox")));
 }
 /** M18 switched off in the control panel closes the patient side with the same answer as a closed portal; switched on again, the patient is back. */
 @Test void theModuleSwitchClosesThePatientSideToo(){
  var off=new AtomicBoolean(true);ps.moduleSwitch(off::get);
  var jwt=org.springframework.security.oauth2.jwt.Jwt.withTokenValue("t").header("alg","none").subject(patientAcct.toString()).claim("sid","s1").build();
  var api=new PatientApi(ps,j->sess(patientAcct),store,Clock.systemUTC(),null);
  assertEquals("portal_closed",code(()->api.profile(jwt)));
  assertEquals("portal_closed",code(()->api.record(jwt,null)));
  off.set(false);
  assertEquals(200,api.record(jwt,null).getStatusCode().value());
 }
 private void apply(PortalAdminStore settings,String name,Object value){
  var asked=settings.requestChange(who(A),key(),new PortalAdminStore.ChangeRequest(name,value,"Decided by the hospital"));
  settings.approve(who(B),key(),rid(asked),new PortalAdminStore.Decision(1,null));
 }
 /** The portal says "cancelled" only after scheduling cancelled the booking; a refusal leaves the appointment confirmed. */
 @Test void aConfirmedBookingIsCancelledAtSchedulingFirst(){
  UUID booking=UUID.randomUUID(),id=rid(apptRequest(Instant.now().plusSeconds(60),Instant.now().plusSeconds(7200)));
  ps.decide(who(B),key(),id,confirm(1,booking.toString(),Instant.now().plusSeconds(1800),Instant.now().plusSeconds(7200)));
  List<List<UUID>> asked=new ArrayList<>();String[] refusal={"booking_not_cancellable"};
  ps.bookingCancelSource((c,f,s,a)->{asked.add(List.of(s,a));if(refusal[0]!=null)throw new Problem(refusal[0]);});
  assertEquals("booking_not_cancellable",code(()->ps.cancelAppointment(sess(patientAcct),key(),null,id,new Cancel(2,"CHANGED_MIND"))));
  assertEquals("CONFIRMED",ps.appointment(sess(patientAcct),null,id).get("status"));
  assertThrows(Problem.class,()->ps.cancelAppointment(sess(strangerAcct),key(),null,id,new Cancel(2,"CHANGED_MIND")));
  assertThrows(Problem.class,()->ps.cancelAppointment(sess(strangerAcct),key(),PATIENT,id,new Cancel(2,"CHANGED_MIND")));
  assertEquals(1,asked.size(),"another person's request never reaches scheduling");
  refusal[0]=null;UUID k=key();
  assertEquals("CANCELLED",body(ps.cancelAppointment(sess(patientAcct),k,null,id,new Cancel(2,"CHANGED_MIND"))).get("status"));
  assertEquals("CANCELLED",body(ps.cancelAppointment(sess(patientAcct),k,null,id,new Cancel(2,"CHANGED_MIND"))).get("status"));
  assertEquals(List.of(List.of(PATIENT,booking),List.of(PATIENT,booking)),asked);
 }
 /** The desk moves, then cancels: the patient reads the new date, then "cancelled". The same change again writes nothing. */
 @Test void aBookingChangedAtTheDeskReachesThePatientOnce()throws Exception{
  UUID booking=UUID.randomUUID(),id=rid(apptRequest(Instant.now().plusSeconds(60),Instant.now().plusSeconds(7200)));
  Instant opens=Instant.now().plusSeconds(1800);
  ps.decide(who(B),key(),id,confirm(1,booking.toString(),opens,Instant.now().plusSeconds(7200)));
  Instant was=admin.queryForObject("SELECT starts_at FROM medicuria_portal.appointment_requests WHERE id=?",Timestamp.class,id).toInstant(),to=was.plusSeconds(86400),old=Instant.now().minusSeconds(600);
  List<BookingChanges.Change> feed=new ArrayList<>();
  var worker=new BookingChanges(store,new JdbcTemplate(runtime),Clock.systemUTC(),(c,f)->List.copyOf(feed),CELL,FAC);
  feed.add(new BookingChanges.Change(key(),booking,STRANGER,false,to,old));assertEquals(0,worker.runOnce(),"another patient's booking changes nothing");
  feed.set(0,new BookingChanges.Change(key(),booking,PATIENT,false,to,old));
  assertEquals(1,worker.runOnce());assertEquals(0,worker.runOnce());
  var row=admin.queryForMap("SELECT starts_at,checkin_opens_at,version,status FROM medicuria_portal.appointment_requests WHERE id=?",id);
  assertEquals(to,((Timestamp)row.get("starts_at")).toInstant());assertEquals(3L,row.get("version"));assertEquals("CONFIRMED",row.get("status"));
  assertEquals(86400,Math.round((((Timestamp)row.get("checkin_opens_at")).getTime()-opens.toEpochMilli())/1000d),"the check-in moves with the visit");
  feed.set(0,new BookingChanges.Change(key(),booking,PATIENT,true,to,Instant.now()));assertEquals(0,worker.runOnce(),"a fresh cancellation may be the patient's own");
  feed.set(0,new BookingChanges.Change(key(),booking,PATIENT,true,to,old));assertEquals(1,worker.runOnce());assertEquals(0,worker.runOnce());
  assertEquals("CANCELLED",ps.appointment(sess(patientAcct),null,id).get("status"));
  assertTrue(ps.notices(sess(patientAcct),null).stream().map(o->(Map<?,?>)o).anyMatch(n->"APPOINTMENT_CANCELLED".equals(n.get("kind"))&&id.toString().equals(n.get("targetId"))&&"URGENT".equals(n.get("priority"))),"the patient hears that the desk cancelled");
  assertEquals(2L,admin.queryForObject("SELECT count(*) FROM medicuria_portal.outbox WHERE aggregate_id=? AND event_type LIKE 'm18.appointment.BOOKING_%'",Long.class,id));
 }
 @Test void appointmentLifecycleAndCheckIn(){
  assertEquals("service_not_configured",code(()->ps.requestAppointment(sess(patientAcct),key(),
   new Appointment(null,"UNKNOWN_SERVICE",null,Instant.now().plusSeconds(60),Instant.now().plusSeconds(3600),null))));
  assertEquals("window_in_past",code(()->apptRequest(Instant.now().minusSeconds(7200),Instant.now().minusSeconds(3600))));
  var req=apptRequest(Instant.now().plusSeconds(60),Instant.now().plusSeconds(7200));
  assertEquals(201,req.status());
  UUID id=rid(req);
  assertEquals("invalid_transition",code(()->ps.checkIn(sess(patientAcct),key(),null,id,new Version(1))));
  Instant now=Instant.now();
  var confirmed=ps.decide(who(B),key(),id,confirm(1,"M02-REF-1",now.plusSeconds(1800),now.plusSeconds(7200)));
  assertEquals("CONFIRMED",body(confirmed).get("status"));
  assertEquals("invalid_transition",code(()->ps.decide(who(B),key(),id,new Decision(2,false,null,null,null,null,null,null,"NO_SLOT"))));
  assertEquals("checkin_not_eligible",code(()->ps.checkIn(sess(patientAcct),key(),null,id,new Version(2))));
  assertEquals(Boolean.FALSE,ps.appointment(sess(patientAcct),null,id).get("checkinEligible"));
  UUID id2=rid(apptRequest(Instant.now().plusSeconds(60),Instant.now().plusSeconds(7200)));
  ps.decide(who(B),key(),id2,confirm(1,"M02-REF-2",now.minusSeconds(60),now.plusSeconds(600)));
  assertEquals(Boolean.TRUE,ps.appointment(sess(patientAcct),null,id2).get("checkinEligible"));
  assertEquals("stale_version",code(()->ps.checkIn(sess(patientAcct),key(),null,id2,new Version(1))));
  assertEquals("CHECKED_IN",body(ps.checkIn(sess(patientAcct),key(),null,id2,new Version(2))).get("status"));
  assertEquals("invalid_transition",code(()->ps.cancelAppointment(sess(patientAcct),key(),null,id2,new Cancel(3,"CHANGED_MIND"))));
  assertEquals("CANCELLED",body(ps.cancelAppointment(sess(patientAcct),key(),null,id,new Cancel(2,"CHANGED_MIND"))).get("status"));
  assertEquals(2,ps.appointments(sess(patientAcct),null).size());
  assertEquals("not_found",code(()->ps.appointment(sess(strangerAcct),null,id)));
  assertEquals("no_live_proxy_grant",code(()->ps.appointment(sess(strangerAcct),PATIENT,id)));
  UUID id3=rid(apptRequest(Instant.now().plusSeconds(60),Instant.now().plusSeconds(7200)));
  assertEquals("DECLINED",body(ps.decide(who(B),key(),id3,new Decision(1,false,null,null,null,null,null,null,"NO_SLOT"))).get("status"));
  assertEquals("permission_denied",code(()->ps.decide(new Actor(B,CELL,FAC,Set.of("m18:read")),key(),id3,
   new Decision(2,false,null,null,null,null,null,null,"NO_SLOT"))));
 }
 @Test void idempotentReplay(){
  UUID k=key();
  Instant s=Instant.now().plusSeconds(60),e=Instant.now().plusSeconds(7200);
  var one=ps.requestAppointment(sess(patientAcct),k,new Appointment(null,"TEST_SERVICE",null,s,e,null));
  var two=ps.requestAppointment(sess(patientAcct),k,new Appointment(null,"TEST_SERVICE",null,s,e,null));
  assertEquals(one.body().toString(),two.body().toString());
  assertEquals(1,ps.appointments(sess(patientAcct),null).size());
  assertEquals("idempotency_collision",code(()->ps.requestAppointment(sess(patientAcct),k,
   new Appointment(null,"TEST_SERVICE",null,s,e.plusSeconds(5),null))));
 }
 @Test void replyIsRefusedUnlessThreadAndCareTeamMatch(){
  store.configure(who(A),key(),new ConfigValue("TEAM","OTHER_TEAM",true));
  UUID one=rid(ps.openThread(sess(patientAcct),key(),new NewThread(null,"TEST_TEAM","One","Hello one",List.of())));
  UUID two=rid(ps.openThread(sess(patientAcct),key(),new NewThread(null,"OTHER_TEAM","Two","Hello two",List.of())));
  UUID k=key();
  assertEquals("thread_team_mismatch",code(()->ps.post(sess(patientAcct),k,null,two,new PatientPost("TEST_TEAM","For one",List.of()))));
  assertEquals("thread_team_mismatch",code(()->ps.post(sess(patientAcct),key(),null,one,new PatientPost("OTHER_TEAM","For two",List.of()))));
  assertEquals("invalid_code",code(()->new PatientPost(null,"No team",List.of())));
  assertEquals("not_found",code(()->ps.post(sess(strangerAcct),key(),null,one,new PatientPost("TEST_TEAM","Not mine",List.of()))));
  for(UUID id:List.of(one,two)){
   assertEquals(1,admin.queryForObject("SELECT count(*)::int FROM medicuria_portal.messages WHERE thread_id=?",Integer.class,id));
   assertEquals(1L,admin.queryForObject("SELECT version FROM medicuria_portal.message_threads WHERE id=?",Long.class,id));
  }
  assertEquals(0,admin.queryForObject("SELECT count(*)::int FROM medicuria_portal.commands WHERE command_id=?",Integer.class,k));
  ps.post(sess(patientAcct),k,null,one,new PatientPost("TEST_TEAM","For one",List.of()));
  ps.post(sess(patientAcct),k,null,one,new PatientPost("TEST_TEAM","For one",List.of()));
  assertEquals(2,((List<?>)ps.thread(sess(patientAcct),null,one).get("messages")).size());
  assertEquals(1,((List<?>)ps.thread(sess(patientAcct),null,two).get("messages")).size());
 }
 /** Answered conversations stay open; however many there are, a patient without an answer stands above them, the newest message first. */
 @Test void aNewMessageIsNeverCutOffByOldAnsweredConversations(){
  List<UUID> answered=new ArrayList<>();
  for(int i=0;i<3;i++){
   UUID id=rid(ps.openThread(sess(patientAcct),key(),new NewThread(null,"TEST_TEAM","Old "+i,"Hello",List.of())));
   ps.reply(who(B),key(),id,new Post("Answered",List.of()));answered.add(id);
  }
  UUID first=rid(ps.openThread(sess(patientAcct),key(),new NewThread(null,"TEST_TEAM","First","Hello",List.of())));
  UUID second=rid(ps.openThread(sess(strangerAcct),key(),new NewThread(null,"TEST_TEAM","Second","Hello",List.of())));
  assertEquals(List.of(second,first),threads(2));
  // An old conversation the patient writes in again asks for an answer again.
  ps.post(sess(patientAcct),key(),null,answered.getFirst(),new PatientPost("TEST_TEAM","One more question",List.of()));
  assertEquals(List.of(answered.getFirst(),second,first),threads(3));
  // Once answered it gives its place back, and the limit holds.
  ps.reply(who(B),key(),second,new Post("Answered",List.of()));
  assertEquals(List.of(answered.getFirst(),first,second),threads(3));
  assertEquals(5,threads(100).size());
 }
 private List<UUID> threads(int limit){
  return store.listing(who(B),"message_threads",limit).stream().map(r->UUID.fromString(String.valueOf(((Map<?,?>)r).get("id")))).toList();
 }
 @Test void messagesThreadsReplyAndRead(){
  assertEquals("team_not_configured",code(()->ps.openThread(sess(patientAcct),key(),new NewThread(null,"NO_TEAM","Hi","Hello",List.of()))));
  var t=ps.openThread(sess(patientAcct),key(),new NewThread(null,"TEST_TEAM","Question","Hello team",List.of("ATTACH-REF-1")));
  UUID id=rid(t);
  ps.reply(who(B),key(),id,new Post("Reply from team",List.of()));
  var list=ps.threads(sess(patientAcct),null);
  assertEquals(1,list.size());
  assertEquals(1,((Number)((Map<?,?>)list.get(0)).get("unread")).intValue());
  assertEquals(2,((List<?>)ps.thread(sess(patientAcct),null,id).get("messages")).size());
  ps.markRead(sess(patientAcct),key(),null,id);
  assertEquals(0,((Number)((Map<?,?>)ps.threads(sess(patientAcct),null).get(0)).get("unread")).intValue());
  ps.post(sess(patientAcct),key(),null,id,new PatientPost("TEST_TEAM","Follow up",List.of()));
  assertEquals(3,((List<?>)ps.thread(sess(patientAcct),null,id).get("messages")).size());
  assertEquals("not_found",code(()->ps.thread(sess(strangerAcct),null,id)));
  // Staff read the conversation they answer; a role without the reply permission never reads message text.
  var staffView=ps.staffThread(who(B),id);
  assertEquals(3,((List<?>)staffView.get("messages")).size());
  assertEquals(PATIENT.toString(),staffView.get("subjectRef"));
  assertEquals("permission_denied",code(()->ps.staffThread(new Actor(B,CELL,FAC,Set.of("m18:read")),id)));
  assertEquals("not_found",code(()->ps.staffThread(new Actor(B,CELL,OTHER_FAC,Rules.PERMISSIONS),id)));
  assertEquals("too_many_attachments",code(()->new Post("x",List.of("AAA","BBB","CCC","DDD","EEE","FFF"))));
  assertEquals("invalid_text",code(()->new Post("   ",List.of())));
  assertThrows(Exception.class,()->new JdbcTemplate(runtime).execute("DELETE FROM medicuria_portal.messages"));
  assertThrows(Exception.class,()->admin.execute("UPDATE medicuria_portal.messages SET body='tampered'"));
 }
 @Test void recordVisibilityGoesThroughReleaseGateAndConsent(){
  assertTrue(((List<?>)ps.record(sess(patientAcct),null).get("items")).isEmpty());
  var pending=store.requestRelease(who(A),key(),new ReleaseRequest(PATIENT,"RESULT-REF-1"));
  assertTrue(((List<?>)ps.record(sess(patientAcct),null).get("items")).isEmpty());
  assertEquals("result_not_released",code(()->ps.openRecord(sess(patientAcct),null,"RESULT-REF-1")));
  var released=store.approveRelease(who(B),key(),rid(pending),new Version(1));
  assertEquals(1,((List<?>)ps.record(sess(patientAcct),null).get("items")).size());
  assertEquals(Boolean.TRUE,ps.openRecord(sess(patientAcct),null,"RESULT-REF-1").get("released"));
  consent.set(false);
  assertEquals("consent_unverified",code(()->ps.record(sess(patientAcct),null)));
  assertEquals("consent_unverified",code(()->ps.openRecord(sess(patientAcct),null,"RESULT-REF-1")));
  consent.set(true);
  store.withdrawRelease(who(B),key(),rid(pending),new Reasoned(ver(released),"PATIENT_REQUEST"));
  assertTrue(((List<?>)ps.record(sess(patientAcct),null).get("items")).isEmpty());
  assertEquals("result_not_released",code(()->ps.openRecord(sess(patientAcct),null,"RESULT-REF-1")));
 }
 /** The document archive on this side: one signed page of PATIENT. It is asked only after the portal allowed the opening. */
 private static final class Archive implements PortalDocumentPort {
  final UUID document=UUID.randomUUID();final List<UUID> asked=new ArrayList<>();Runnable meanwhile=()->{};
  public Map<String,Object> store(UUID c,UUID f,UUID t,UUID k,String n,String m,String b,String s){throw new Problem("document_store_not_configured");}
  public Map<String,Object> list(UUID c,UUID f,UUID t){throw new Problem("document_store_not_configured");}
  public PortalDocumentStore.FileBytes file(UUID c,UUID f,UUID d){throw new Problem("document_store_not_configured");}
  @Override public List<Map<String,Object>> signed(UUID c,UUID f,UUID subject){return List.of(Map.of("itemId",document.toString(),"title","Discharge letter"));}
  @Override public Map<String,Object> signed(UUID c,UUID f,UUID subject,UUID d){
   asked.add(subject);meanwhile.run();
   if(!subject.equals(PATIENT)||!d.equals(document))throw new Problem("document_store_unavailable");
   return Map.of("title","Discharge letter","language","en","signedAt","2026-12-20T10:00:00Z","html","<p>Rest at home</p>");
  }
 }
 private long opened(){return admin.queryForObject("SELECT count(*) FROM medicuria_portal.audit_events WHERE aggregate_type='release' AND action='OPENED'",Long.class);}
 /** A real page reaches the patient, and a relative only with the patient's consent in force; every opening is recorded, every doubt refused. */
 @Test void aReleasedDocumentIsReadByThePatientAndARelativeWithConsentOnly(){
  var jdbc=new JdbcTemplate(runtime);var archive=new Archive();String ref="m31-document:"+archive.document;
  var own=new PatientStore(store,jdbc,Clock.systemUTC(),new RecordedConsent(jdbc),null,null);own.documentStore(archive);
  assertEquals("result_not_released",code(()->own.openRecord(sess(patientAcct),null,ref)));
  var rel=store.requestRelease(who(A),key(),new ReleaseRequest(PATIENT,ref));
  assertEquals("result_not_released",code(()->own.openRecord(sess(patientAcct),null,ref)),"asked for is not approved");
  store.approveRelease(who(B),key(),rid(rel),new Version(1));
  assertEquals("Discharge letter",((Map<?,?>)((List<?>)own.record(sess(patientAcct),null).get("items")).getFirst()).get("title"));
  assertEquals(0,opened());assertEquals(List.of(),archive.asked);
  assertEquals("<p>Rest at home</p>",own.openRecord(sess(patientAcct),null,ref).get("html"));
  assertEquals(1,opened());
  // The wrong patient: neither in their own name nor in this patient's.
  assertEquals("result_not_released",code(()->own.openRecord(sess(strangerAcct),null,ref)));
  assertEquals("no_live_proxy_grant",code(()->own.openRecord(sess(strangerAcct),PATIENT,ref)));
  // The same account number at another facility is nobody.
  assertEquals("account_not_found",code(()->own.openRecord(new PatientSession(patientAcct,CELL,OTHER_FAC),null,ref)));
  // A relative: the grant alone is not enough, the patient's consent is.
  proxyGrant(List.of("VIEW_RECORD"));
  assertEquals("consent_unverified",code(()->own.openRecord(sess(caregiverAcct),PATIENT,ref)));
  own.chooseConsent(sess(patientAcct),key(),new ConsentChoice("FAMILY_SHARING",true));
  assertEquals("Discharge letter",own.openRecord(sess(caregiverAcct),PATIENT,ref).get("title"));
  assertEquals(2,opened());
  // Withdrawn while the page was being fetched: it is not shown and no opening is recorded.
  archive.meanwhile=()->{archive.meanwhile=()->{};own.chooseConsent(sess(patientAcct),key(),new ConsentChoice("FAMILY_SHARING",false));};
  assertEquals("consent_withdrawn",code(()->own.openRecord(sess(caregiverAcct),PATIENT,ref)));
  int before=archive.asked.size();
  assertEquals("consent_withdrawn",code(()->own.openRecord(sess(caregiverAcct),PATIENT,ref)));
  assertEquals("consent_withdrawn",code(()->own.record(sess(caregiverAcct),PATIENT)));
  assertEquals(before,archive.asked.size(),"a refused opening never reaches the archive");assertEquals(2,opened());
 }
 @Test void consentPortThatThrowsFailsClosed(){
  var bad=new PatientStore(store,new JdbcTemplate(runtime),Clock.systemUTC(),
   (c,f,s,a,sc)->{throw new IllegalStateException("m32 down");},null,null);
  assertEquals("consent_unverified",code(()->bad.record(sess(patientAcct),null)));
 }
 @Test void proxyScopeExpiryRevocationAndConsent(){
  var pending=store.requestRelease(who(A),key(),new ReleaseRequest(PATIENT,"RESULT-REF-9"));
  store.approveRelease(who(B),key(),rid(pending),new Version(1));
  assertEquals("no_live_proxy_grant",code(()->ps.record(sess(caregiverAcct),PATIENT)));
  assertTrue(((List<?>)ps.home(sess(caregiverAcct),null).get("proxySubjects")).isEmpty(),"no grant: nobody to act for");
  proxyGrant(List.of("VIEW_RECORD"));
  // The portal lists only the people this account was granted; there is no typed reference.
  var dependants=(List<?>)ps.home(sess(caregiverAcct),null).get("proxySubjects");
  assertEquals(1,dependants.size());
  assertEquals(PATIENT.toString(),((Map<?,?>)dependants.get(0)).get("patientId"));
  assertEquals("TEST_RELATIONSHIP",((Map<?,?>)dependants.get(0)).get("relationship"));
  assertTrue(((List<?>)ps.home(sess(strangerAcct),null).get("proxySubjects")).isEmpty());
  assertEquals(1,((List<?>)ps.record(sess(caregiverAcct),PATIENT).get("items")).size());
  assertEquals("scope_not_granted",code(()->ps.threads(sess(caregiverAcct),PATIENT)));
  assertEquals("scope_not_granted",code(()->ps.appointments(sess(caregiverAcct),PATIENT)));
  assertEquals("scope_not_granted",code(()->ps.bills(sess(caregiverAcct),PATIENT)));
  consent.set(false);
  assertEquals("consent_unverified",code(()->ps.record(sess(caregiverAcct),PATIENT)));
  consent.set(true);
  @SuppressWarnings("unchecked") var sections=(Map<String,Map<String,Object>>)ps.home(sess(caregiverAcct),PATIENT).get("sections");
  assertEquals(Boolean.TRUE,sections.get("VIEW_RECORD").get("allowed"));
  assertEquals(Boolean.FALSE,sections.get("SEND_MESSAGES").get("allowed"));
  UUID grantId=admin.queryForObject("SELECT id FROM medicuria_portal.proxy_grants LIMIT 1",UUID.class);
  long v=admin.queryForObject("SELECT version FROM medicuria_portal.proxy_grants WHERE id=?",Long.class,grantId);
  store.revokeGrant(who(B),key(),grantId,new Reasoned(v,"RELATIONSHIP_ENDED"));
  assertEquals("no_live_proxy_grant",code(()->ps.record(sess(caregiverAcct),PATIENT)));
 }
 @Test void externalAuthoritiesFailClosed(){
  assertEquals("slots_unavailable",code(()->ps.freeSlots(sess(patientAcct),null,"TEST_SERVICE",Instant.now(),Instant.now().plusSeconds(3600))));
  assertEquals("service_not_configured",code(()->ps.freeSlots(sess(patientAcct),null,"UNKNOWN_SERVICE",Instant.now(),Instant.now().plusSeconds(3600))));
  assertEquals("billing_unavailable",code(()->ps.bills(sess(patientAcct),null)));
  assertEquals("phone_payments_off",code(()->ps.startPayment(sess(patientAcct),UUID.randomUUID(),null,"INVOICE-REF-1")),"the phone never takes money unless the hospital switches it on");
  assertEquals("idempotency_key_required",code(()->ps.startPayment(sess(patientAcct),null,null,"INVOICE-REF-1")),"a payment never starts without a duplicate-request key");
 }
 @Test void preferencesAndCorrections(){
  assertNull(ps.preferences(sess(patientAcct),null).get("preferences"));
  assertEquals("stale_version",code(()->ps.savePreferences(sess(patientAcct),key(),
   new Preferences(null,3,"fr",List.of("SMS"),List.of()))));
  var created=ps.savePreferences(sess(patientAcct),key(),new Preferences(null,0,"fr",List.of("SMS","EMAIL"),List.of("HIDE_DETAILS")));
  assertEquals(201,created.status());
  assertEquals("stale_version",code(()->ps.savePreferences(sess(patientAcct),key(),new Preferences(null,0,"en",List.of(),List.of()))));
  ps.savePreferences(sess(patientAcct),key(),new Preferences(null,1,"en",List.of("EMAIL"),List.of()));
  @SuppressWarnings("unchecked") var p=(Map<String,Object>)ps.preferences(sess(patientAcct),null).get("preferences");
  assertEquals("en",p.get("languageCode"));assertEquals(2,((Number)p.get("version")).intValue());
  assertEquals("invalid_language",code(()->new Preferences(null,0,"EN us",List.of(),List.of())));
  // A correction starts from an item the patient was shown: an unreleased reference is refused.
  assertEquals("result_not_released",code(()->ps.requestCorrection(sess(patientAcct),key(),
   new Correction(null,"RECORD-FIELD-REF","The allergy listed is not mine."))));
  assertEquals("invalid_text",code(()->new Correction(null,"RECORD-FIELD-REF","  ")));
  var rel=store.requestRelease(who(A),key(),new ReleaseRequest(PATIENT,"RECORD-FIELD-REF"));
  store.approveRelease(who(B),key(),rid(rel),new Version(1));
  var c=ps.requestCorrection(sess(patientAcct),key(),new Correction(null,"RECORD-FIELD-REF","The allergy listed is not mine."));
  assertEquals("OPEN",body(c).get("status"));
  assertEquals(1,ps.corrections(sess(patientAcct),null).size());
  assertEquals("The allergy listed is not mine.",((Map<?,?>)ps.corrections(sess(patientAcct),null).get(0)).get("statementText"));
  assertEquals("ACCEPTED",body(store.resolveCorrection(who(B),key(),rid(c),new Resolution(1,true,"APPLIED"))).get("status"));
  assertEquals("no_live_proxy_grant",code(()->ps.preferences(sess(strangerAcct),PATIENT)));
 }
 @Test void suspendedAccountAndCrossFacilityIsolation(){
  long v=admin.queryForObject("SELECT version FROM medicuria_portal.accounts WHERE id=?",Long.class,strangerAcct);
  var susp=store.suspendAccount(who(B),key(),strangerAcct,new Reasoned(v,"SECURITY_REVIEW"));
  assertEquals("SUSPENDED",body(susp).get("status"));
  assertEquals("account_not_active",code(()->ps.appointments(sess(strangerAcct),null)));
  apptRequest(Instant.now().plusSeconds(60),Instant.now().plusSeconds(7200));
  ps.openThread(sess(patientAcct),key(),new NewThread(null,"TEST_TEAM","S","B",List.of()));
  var otherStaff=new Actor(B,CELL,OTHER_FAC,Rules.PERMISSIONS);
  assertTrue(store.listing(otherStaff,"message_threads",50).isEmpty());
  assertTrue(store.listing(otherStaff,"appointment_requests",50).isEmpty());
  assertEquals(1,store.listing(who(B),"appointment_requests",50).size());
  var foreign=new PatientSession(patientAcct,CELL,OTHER_FAC);
  assertEquals("account_not_found",code(()->ps.appointments(foreign,null)));
  for(String t:List.of("appointment_requests","message_threads","messages","patient_preferences")){
   assertEquals(Boolean.TRUE,admin.queryForObject("SELECT relforcerowsecurity FROM pg_class WHERE oid=('medicuria_portal."+t+"')::regclass",Boolean.class));
  }
  assertEquals(0L,new JdbcTemplate(runtime).queryForObject("SELECT count(*) FROM medicuria_portal.appointment_requests",Long.class));
 }
 @Test void auditAndOutboxWrittenWithEveryPatientMutation(){
  apptRequest(Instant.now().plusSeconds(60),Instant.now().plusSeconds(7200));
  ps.openThread(sess(patientAcct),key(),new NewThread(null,"TEST_TEAM","S","B",List.of()));
  ps.savePreferences(sess(patientAcct),key(),new Preferences(null,0,"fr",List.of(),List.of()));
  assertEquals(3L,admin.queryForObject("SELECT count(*) FROM medicuria_portal.audit_events WHERE actor_id=?",Long.class,patientAcct));
  assertEquals(3L,admin.queryForObject("SELECT count(*) FROM medicuria_portal.outbox o JOIN medicuria_portal.audit_events a USING(event_id) WHERE a.actor_id=?",Long.class,patientAcct));
  long before=admin.queryForObject("SELECT count(*) FROM medicuria_portal.audit_events",Long.class);
  assertThrows(Problem.class,()->ps.requestAppointment(sess(patientAcct),key(),new Appointment(null,"UNKNOWN_SERVICE",null,
   Instant.now().plusSeconds(60),Instant.now().plusSeconds(7200),null)));
  assertEquals(before,admin.queryForObject("SELECT count(*) FROM medicuria_portal.audit_events",Long.class));
 }

 @Test void noticesCareAndFamilyAreScopedViewsOfRealRows(){
  assertTrue(ps.notices(sess(patientAcct),null).isEmpty());
  assertTrue(ps.care(sess(patientAcct),null).isEmpty());
  UUID appt=rid(apptRequest(Instant.now().plusSeconds(60),Instant.now().plusSeconds(7200)));
  var care=ps.care(sess(patientAcct),null);
  assertEquals(1,care.size());
  assertEquals("AWAIT_CONFIRMATION",((Map<?,?>)care.get(0)).get("action"));
  Instant now=Instant.now();
  ps.decide(who(B),key(),appt,confirm(1,"M02-REF-N",now.minusSeconds(60),now.plusSeconds(600)));
  assertEquals("CHECK_IN",((Map<?,?>)ps.care(sess(patientAcct),null).get(0)).get("action"));
  UUID t=rid(ps.openThread(sess(patientAcct),key(),new NewThread(null,"TEST_TEAM","Question","Hello",List.of())));
  ps.reply(who(B),key(),t,new Post("Answer",List.of()));
  var kinds=ps.notices(sess(patientAcct),null).stream().map(o->((Map<?,?>)o).get("kind")).toList();
  assertTrue(kinds.contains("NEW_REPLY"));assertTrue(kinds.contains("APPOINTMENT_CONFIRMED"));
  ps.markRead(sess(patientAcct),key(),null,t);
  assertFalse(ps.notices(sess(patientAcct),null).stream().anyMatch(o->"NEW_REPLY".equals(((Map<?,?>)o).get("kind"))));
  // Another account sees nothing of this patient; a stranger naming the patient is refused section by section.
  assertTrue(ps.notices(sess(strangerAcct),null).isEmpty());
  assertTrue(ps.notices(sess(strangerAcct),PATIENT).isEmpty());
  // Family: the patient sees who acts for them; the proxy may not list the patient's other proxies.
  assertTrue(ps.family(sess(patientAcct),null).isEmpty());
  proxyGrant(List.of("VIEW_RECORD"));
  var fam=ps.family(sess(patientAcct),null);
  assertEquals(1,fam.size());
  assertEquals("ACTIVE",((Map<?,?>)fam.get(0)).get("state"));
  assertEquals(Boolean.TRUE,((Map<?,?>)fam.get(0)).get("evidenceOnFile"));
  assertFalse(fam.get(0).toString().contains("REL-EVIDENCE"));
  assertEquals("scope_not_granted",code(()->ps.family(sess(caregiverAcct),PATIENT)));
  // The proxy sees only the sections their grant allows: no appointment or message notices.
  assertTrue(ps.notices(sess(caregiverAcct),PATIENT).stream().noneMatch(o->String.valueOf(((Map<?,?>)o).get("kind")).startsWith("APPOINTMENT")));
  consent.set(false);
  assertTrue(ps.notices(sess(caregiverAcct),PATIENT).isEmpty());
 }
 
 @Test void markSeenProxyRequestAndHistory(){
  UUID appt=rid(apptRequest(Instant.now().plusSeconds(60),Instant.now().plusSeconds(7200)));
  assertEquals(1,ps.care(sess(patientAcct),null).size());
  UUID k=key();
  var seen=new CareSeen(null,"APPOINTMENT",appt);
  assertEquals(200,ps.markSeen(sess(patientAcct),k,seen).status());
  assertEquals(200,ps.markSeen(sess(patientAcct),k,seen).status());
  assertTrue(ps.care(sess(patientAcct),null).isEmpty());
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_portal.care_seen",Long.class));
  assertEquals("not_found",code(()->ps.markSeen(sess(strangerAcct),key(),new CareSeen(null,"APPOINTMENT",appt))));
  assertEquals("invalid_kind",code(()->new CareSeen(null,"MESSAGE",appt)));
  // history: cancelled request appears, live one does not
  ps.cancelAppointment(sess(patientAcct),key(),null,appt,new Cancel(1,"CHANGED_MIND"));
  assertEquals(1,ps.appointmentHistory(sess(patientAcct),null).size());
  assertEquals("no_live_proxy_grant",code(()->ps.appointmentHistory(sess(strangerAcct),PATIENT)));
  ps.zones(FacilityZones.fixed("Africa/Douala"));
  assertEquals(java.time.LocalDate.parse("2026-12-15"),ps.today(who(A),Instant.parse("2026-12-14T23:30:00Z")),"the hospital's day");
  // proxy request: patient asks, staff decide, the requester never decides, replay makes no duplicate
  var body=new ProxyRequest("Sarah Tamba","TEST_RELATIONSHIP","Birth certificate",List.of("VIEW_BILLING"),java.time.LocalDate.now().plusYears(1));
  UUID pk=key();
  UUID req=rid(ps.requestProxy(sess(patientAcct),pk,body));
  assertEquals(req,rid(ps.requestProxy(sess(patientAcct),pk,body)));
  assertEquals(1,ps.proxyRequests(sess(patientAcct)).size());
  assertTrue(ps.proxyRequests(sess(strangerAcct)).isEmpty());
  assertEquals("invalid_date",code(()->ps.requestProxy(sess(patientAcct),key(),
   new ProxyRequest("Sarah Tamba","TEST_RELATIONSHIP","Birth certificate",List.of("VIEW_BILLING"),java.time.LocalDate.now().minusDays(1)))));
  assertEquals("permission_denied",code(()->ps.decideProxy(new Actor(B,CELL,FAC,Set.of("m18:read")),key(),req,new ProxyDecision(1,true,null))));
  assertEquals("own_request",code(()->ps.decideProxy(who(patientAcct),key(),req,new ProxyDecision(1,true,null))));
  assertEquals("reason_required",code(()->ps.decideProxy(who(B),key(),req,new ProxyDecision(1,false," "))));
  assertEquals("ACCEPTED",body(ps.decideProxy(who(B),key(),req,new ProxyDecision(1,true,null))).get("status"));
  assertEquals("invalid_transition",code(()->ps.withdrawProxy(sess(patientAcct),key(),req,2)));
  assertTrue(admin.queryForObject("SELECT count(*) FROM medicuria_portal.audit_events WHERE aggregate_type='proxy_request'",Long.class)>=2);
  assertThrows(Exception.class,()->admin.update("DELETE FROM medicuria_portal.proxy_requests"));
 }
 @Test void patientRemovesAccessAtOnce(){
  proxyGrant(List.of("VIEW_RECORD"));
  var g=(Map<?,?>)ps.family(sess(patientAcct),null).get(0);
  UUID gid=UUID.fromString(String.valueOf(g.get("id")));long v=((Number)g.get("version")).longValue();
  assertEquals("not_found",code(()->ps.removeAccess(sess(strangerAcct),key(),gid,new Reasoned(v,"NO_LONGER_NEEDED"))));
  assertEquals("REVOKED",body(ps.removeAccess(sess(patientAcct),key(),gid,new Reasoned(v,"NO_LONGER_NEEDED"))).get("status"));
  assertEquals("REVOKED",((Map<?,?>)ps.family(sess(patientAcct),null).get(0)).get("state"));
  assertEquals("no_live_proxy_grant",code(()->ps.record(sess(caregiverAcct),PATIENT)));
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_portal.audit_events WHERE aggregate_id=? AND action='REVOKE' AND actor_id=?",Long.class,gid,patientAcct));
 }
 @Test void historyMergesSchedulingBookings(){
  UUID appt=rid(apptRequest(Instant.now().plusSeconds(60),Instant.now().plusSeconds(7200)));
  ps.cancelAppointment(sess(patientAcct),key(),null,appt,new Cancel(1,"CHANGED_MIND"));
  var first=ps.appointmentHistory(sess(patientAcct),null);
  assertEquals(1,first.size());
  assertEquals(Boolean.FALSE,((Map<?,?>)first.get(0)).get("schedulingRead"));
  ps.appointmentHistorySource((c,f,sub)->{assertEquals(PATIENT,sub);
   return List.of(Map.of("id","M02-OLD-1","serviceCode","TEST_SERVICE","status","ATTENDED","at","2026-01-02T08:00:00Z"));});
  var merged=ps.appointmentHistory(sess(patientAcct),null);
  assertEquals(2,merged.size());
  assertTrue(merged.stream().anyMatch(o->"SCHEDULING".equals(((Map<?,?>)o).get("source"))));
  assertEquals(Boolean.TRUE,((Map<?,?>)merged.get(0)).get("schedulingRead"));
  assertEquals("no_live_proxy_grant",code(()->ps.appointmentHistory(sess(strangerAcct),PATIENT)));
 }
 /** V561: a request for a copy of the record opens one case at the privacy service, however often it is sent or tried. */
 @Test void aRequestForACopyOpensOneCase(){
  var jdbc=new JdbcTemplate(runtime);var opened=new java.util.HashMap<UUID,UUID>();var up=new AtomicBoolean(false);
  var copies=new RecordCopyRequests(store,ps,jdbc,CELL,FAC,(c,f,subject,id)->{
   if(!up.get())throw new java.io.IOException("away");
   assertEquals(PATIENT,subject);return opened.computeIfAbsent(id,x->UUID.randomUUID());});
  UUID k=key();
  UUID id=rid(copies.request(sess(patientAcct),k,null));
  assertEquals(id,rid(copies.request(sess(patientAcct),k,null)),"the same request after a lost answer");
  assertEquals(id,rid(copies.request(sess(patientAcct),key(),null)),"a second press while the first waits");
  assertEquals("no_live_proxy_grant",code(()->copies.request(sess(strangerAcct),key(),PATIENT)));
  assertEquals(0,copies.runOnce());
  assertEquals("WAITING",admin.queryForObject("SELECT status FROM medicuria_portal.record_copy_requests",String.class));
  up.set(true);assertEquals(0,copies.runOnce(),"not before the pause has passed");
  admin.execute("UPDATE medicuria_portal.record_copy_requests SET next_attempt_at=now()-interval '1 second'");
  assertEquals(1,copies.runOnce());assertEquals(0,copies.runOnce());
  assertEquals(1,opened.size());
  assertEquals(opened.get(id),admin.queryForObject("SELECT privacy_case_id FROM medicuria_portal.record_copy_requests WHERE status='OPENED'",UUID.class));
  assertEquals(2,admin.queryForObject("SELECT count(*) FROM medicuria_portal.outbox o JOIN medicuria_portal.audit_events a USING(event_id) WHERE o.event_type LIKE 'm18.record_copy.%'",Integer.class));
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin.execute("DELETE FROM medicuria_portal.record_copy_requests"));
  assertEquals(Boolean.TRUE,copies.list(sess(patientAcct),null).get("available"));
  var off=new RecordCopyRequests(store,ps,jdbc,null,null,null);
  assertEquals(Boolean.FALSE,off.list(sess(patientAcct),null).get("available"));
  assertEquals("record_copy_unavailable",code(()->off.request(sess(patientAcct),key(),null)));
  assertEquals(0,off.runOnce());
 }
 @Test void profileRequestsAreAskedByThePatientAndDecidedByStaff(){
  assertEquals(Boolean.FALSE,ps.profile(sess(patientAcct)).get("actsForOthers"));
  UUID k=key();var body=new ProfileChange("CONTACT","+237 600 000 000",null);
  UUID id=rid(ps.requestProfileChange(sess(patientAcct),k,body));
  assertEquals(id,rid(ps.requestProfileChange(sess(patientAcct),k,body)));
  assertEquals(1,ps.profileRequests(sess(patientAcct)).size());
  assertTrue(ps.profileRequests(sess(strangerAcct)).isEmpty());
  assertEquals("not_found",code(()->ps.cancelProfileChange(sess(strangerAcct),key(),id,1)));
  assertEquals("invalid_code",code(()->new ProfileChange("SEX","x y",null)));
  assertEquals("own_request",code(()->ps.decideProfileChange(who(patientAcct),key(),id,new ProxyDecision(1,true,null))));
  assertEquals("DONE",body(ps.decideProfileChange(who(B),key(),id,new ProxyDecision(1,true,null))).get("status"));
  assertEquals("invalid_transition",code(()->ps.cancelProfileChange(sess(patientAcct),key(),id,2)));
  proxyGrant(List.of("VIEW_RECORD"));
  assertEquals(Boolean.TRUE,ps.profile(sess(caregiverAcct)).get("actsForOthers"));
 }
 /** V562: a death closes the account and the family's access, a mark taken back opens them again, and revisions may arrive in any order. */
 @Test void aRecordedDeathClosesTheAccessAndACorrectionOpensIt(){
  proxyGrant(List.of("VIEW_RECORD","SEND_MESSAGES"));
  Actor relay=new Actor(UUID.randomUUID(),CELL,FAC,Set.of("m18:death_mark"));
  assertEquals("permission_denied",code(()->store.markDeath(new Actor(A,CELL,FAC,Set.of("m18:read")),key(),new DeathMark(PATIENT,1,true,key()))));
  assertDoesNotThrow(()->ps.threads(sess(patientAcct),null));
  UUID event=key();var mark=new DeathMark(PATIENT,1,true,event);
  store.markDeath(relay,event,mark);store.markDeath(relay,event,mark);
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_portal.subject_death_marks",Integer.class));
  assertEquals("subject_deceased",code(()->ps.threads(sess(patientAcct),null)));
  assertEquals("subject_deceased",code(()->ps.profile(sess(patientAcct))));
  assertEquals("subject_deceased",code(()->ps.consents(sess(patientAcct))));
  assertEquals("subject_deceased",code(()->ps.family(sess(patientAcct),null)));
  assertEquals("subject_deceased",code(()->ps.threads(sess(caregiverAcct),PATIENT)));
  assertEquals(List.of(),ps.home(sess(caregiverAcct),null).get("proxySubjects"));
  assertDoesNotThrow(()->ps.threads(sess(caregiverAcct),null),"the caregiver's own account stays open");
  store.deathClosesAccess(false);assertDoesNotThrow(()->ps.threads(sess(caregiverAcct),PATIENT));store.deathClosesAccess(true);
  store.markDeath(relay,key(),new DeathMark(PATIENT,3,false,key()));
  store.markDeath(relay,key(),new DeathMark(PATIENT,2,true,key()));
  assertDoesNotThrow(()->ps.threads(sess(patientAcct),null),"the highest revision decides, not the last to arrive");
  assertDoesNotThrow(()->ps.threads(sess(caregiverAcct),PATIENT));
 }
}
