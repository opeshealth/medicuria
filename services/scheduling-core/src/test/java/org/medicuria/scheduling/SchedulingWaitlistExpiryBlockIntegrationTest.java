package org.medicuria.scheduling;
import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.scheduling.SchedulingApplication.*;
import static org.medicuria.scheduling.SchedulingStore.*;

/** M02 V008: waitlist priority / preferred window, offer expiry, slot block exceptions, appointment history. Real PostgreSQL, restricted runtime role, synthetic data. */
class SchedulingWaitlistExpiryBlockIntegrationTest{
 private static final UUID CELL=UUID.fromString("02800000-0000-4000-8000-000000000001");
 private static final UUID FAC=UUID.fromString("02800000-0000-4000-8000-000000000002");
 private static final UUID OTHER_FAC=UUID.fromString("02800000-0000-4000-8000-0000000000a2");
 private static final UUID ACTOR=UUID.fromString("02800000-0000-4000-8000-000000000003");
 private static final UUID ISSUER=UUID.fromString("02800000-0000-4000-8000-000000000004");
 private static final UUID PATIENT=UUID.fromString("02800000-0000-4000-8000-000000000005");
 private SchedulingStore store;private JdbcTemplate admin;
 private static UUID key(){return UUID.randomUUID();}
 private Actor actor(String...p){return new Actor(ACTOR,CELL,FAC,Set.of(p));}
 private Actor stranger(String...p){return new Actor(UUID.randomUUID(),CELL,OTHER_FAC,Set.of(p));}
 private DriverManagerDataSource ds(String u,String p){return new DriverManagerDataSource(System.getenv("MEDICURIA_M02_TEST_JDBC_URL"),u,p);}
 private static Map<String,Object> body(Reply r){@SuppressWarnings("unchecked") var b=(Map<String,Object>)r.body();return b;}
 private static UUID id(Reply r){return UUID.fromString((String)body(r).get("id"));}
 private Instant future(long s){return Instant.now().plusSeconds(s);}
 private static void code(String e,org.junit.jupiter.api.function.Executable x){assertEquals(e,assertThrows(Denied.class,x).code);}
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M02_PG_TEST")));
  var root=ds(System.getenv("MEDICURIA_M02_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M02_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(root);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_schedule_runtime') "+
   "THEN CREATE ROLE medicuria_schedule_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm02-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_schedule CASCADE");
  try(Connection c=root.getConnection();Statement s=c.createStatement()){
   try(var files=Files.list(Path.of("db","migration"))){for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted(java.util.Comparator.comparingInt(p->Integer.parseInt(p.getFileName().toString().replaceAll("^[VR](\\d+).*","$1")))).toList())s.execute(Files.readString(f));}
  }
  var rt=ds("medicuria_schedule_runtime","m02-ci-only");
  store=new SchedulingStore(new JdbcTemplate(rt),JsonMapper.builder().build(),new DataSourceTransactionManager(rt),Clock.systemUTC(),"medicuria_schedule_runtime");
 }
 private UUID resource(){return id(store.resource(actor("m02:resource_write"),key(),new Resource("ROOM_"+key().toString().substring(0,8).toUpperCase(),"ROOM")));}
 private UUID slot(UUID res,int off){return id(store.slot(actor("m02:slot_publish"),key(),new Slot(res,future(off),future(off+1800))));}
 private UUID proof(){
  UUID id=key();
  admin.update("INSERT INTO medicuria_schedule.patient_proofs(proof_id,cell_id,facility_id,patient_ref,issuer,approved_by,valid_from,valid_until) "+
   "VALUES(?,?,?,?,'synthetic-patient-issuer',?,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '3 hours')",id,CELL,FAC,PATIENT,ISSUER);
  return id;
 }
 private UUID wait(UUID res,Integer prio,Instant from,Instant until){return id(store.waitlist(actor("m02:waitlist"),key(),new Wait(PATIENT,proof(),res,prio,from,until)));}

 @Test void offerExpiryBlocksAcceptAndStaffEndTheOfferAsExpiredOnce()throws Exception{
  UUID res=resource(),s=slot(res,3600);UUID w=wait(res,2,null,null);
  assertEquals((short)2,admin.queryForObject("SELECT priority FROM medicuria_schedule.waitlist WHERE id=?",Short.class,w));
  var o=actor("m02:offer");
  code("invalid_offer_expiry",()->store.offer(o,key(),w,new Offer(1,s,future(-5))));
  code("invalid_offer_expiry",()->store.offer(o,key(),w,new Offer(1,s,future(40L*86400))));
  assertEquals(200,store.offer(o,key(),w,new Offer(1,s,future(2))).status());
  code("permission_denied",()->store.expireOffer(actor("m02:read"),key(),w,new Version(2)));
  Thread.sleep(2500);
  code("offer_expired",()->store.accept(actor("m02:waitlist_accept"),key(),w,new Version(2)));
  code("stale_version",()->store.expireOffer(o,key(),w,new Version(1)));
  code("not_found",()->store.expireOffer(stranger("m02:offer"),key(),w,new Version(2)));
  UUID k=key();
  assertEquals("EXPIRED",body(store.expireOffer(o,k,w,new Version(2))).get("status"));
  assertEquals("EXPIRED",body(store.expireOffer(o,k,w,new Version(2))).get("status"),"a retry after a lost reply replays the answer");
  assertEquals(s,admin.queryForObject("SELECT offered_slot_id FROM medicuria_schedule.waitlist WHERE id=?",UUID.class,w),"the row keeps what was offered");
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_schedule.audit_events WHERE aggregate_id=? AND action='OFFER_EXPIRED'",Long.class,w));
  code("invalid_transition",()->store.expireOffer(o,key(),w,new Version(3)));
  code("invalid_transition",()->store.offer(o,key(),w,new Offer(3,s)));
  code("invalid_transition",()->store.cancelWaitlist(actor("m02:waitlist"),key(),w,new Closure(3,"PATIENT_REQUEST")));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_schedule.waitlist SET status='WAITING',offered_slot_id=NULL,offer_expires_at=NULL,version=version+1 WHERE id=?",w),
   "the database refuses to reopen an expired entry");
 }
 @Test void staffMayEndALiveOfferEarlyAndTheSlotIsFreeAgain(){
  UUID res=resource(),s=slot(res,3600);UUID w=wait(res,2,null,null),next=wait(res,3,null,null);var o=actor("m02:offer");
  assertEquals(200,store.offer(o,key(),w,new Offer(1,s,future(86400))).status());
  code("slot_in_use",()->store.blockSlot(actor("m02:slot_block"),key(),s,new Block(1,"MAINTENANCE")));
  assertEquals("EXPIRED",body(store.expireOffer(o,key(),w,new Version(2))).get("status"));
  assertEquals("EXPIRED",store.record(actor("m02:read"),"waitlist",w).get("status"));
  assertEquals(200,store.offer(o,key(),next,new Offer(1,s)).status(),"the freed slot is offered to the next patient");
  assertEquals(200,store.accept(actor("m02:waitlist_accept"),key(),next,new Version(2)).status());
 }
 @Test void databaseRefusesEarlyReleaseAndPriorityRewrite()throws Exception{
  UUID res=resource(),s=slot(res,3600);UUID w=wait(res,null,null,null);
  assertEquals(200,store.offer(actor("m02:offer"),key(),w,new Offer(1,s,future(600))).status());
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_schedule.waitlist SET status='WAITING',offered_slot_id=NULL,offer_expires_at=NULL,version=version+1 WHERE id=?",w));
  UUID w2=wait(res,3,null,null);
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_schedule.waitlist SET priority=1,version=version+1 WHERE id=?",w2));
 }
 @Test void priorityAndPreferredWindowAreValidatedAndEnforcedOnOffer()throws Exception{
  UUID res=resource(),near=slot(res,3600),far=slot(res,5*86400);
  code("invalid_waitlist",()->store.waitlist(actor("m02:waitlist"),key(),new Wait(PATIENT,proof(),res,0,null,null)));
  code("invalid_waitlist",()->store.waitlist(actor("m02:waitlist"),key(),new Wait(PATIENT,proof(),res,10,null,null)));
  code("invalid_waitlist",()->store.waitlist(actor("m02:waitlist"),key(),new Wait(PATIENT,proof(),res,3,future(100),future(50))));
  UUID w=wait(res,1,future(86400),future(10*86400));
  code("outside_preferred_window",()->store.offer(actor("m02:offer"),key(),w,new Offer(1,near)));
  assertEquals(200,store.offer(actor("m02:offer"),key(),w,new Offer(1,far)).status());
 }
 @Test void slotBlockIsReasonedAuditedGuardedAndReversible()throws Exception{
  UUID res=resource(),s=slot(res,3600),s2=slot(res,7200),s3=slot(res,10800);var b=actor("m02:slot_block");
  code("permission_denied",()->store.blockSlot(actor("m02:slot_publish"),key(),s,new Block(1,"MAINTENANCE")));
  code("invalid_code",()->store.blockSlot(b,key(),s,new Block(1,"bad reason")));
  code("not_found",()->store.blockSlot(stranger("m02:slot_block"),key(),s,new Block(1,"MAINTENANCE")));
  code("stale_version",()->store.blockSlot(b,key(),s,new Block(9,"MAINTENANCE")));
  assertEquals("BLOCKED",body(store.blockSlot(b,key(),s,new Block(1,"MAINTENANCE"))).get("status"));
  assertEquals(0,((List<?>)store.availability(actor("m02:read"),res,Instant.now(),future(86400),50).get("slots")).stream().filter(x->((Map<?,?>)x).get("slotId").equals(s.toString())).count());
  code("slot_not_open",()->store.book(actor("m02:book"),key(),new Booking(PATIENT,proof(),s)));
  code("invalid_transition",()->store.blockSlot(b,key(),s,new Block(2,"MAINTENANCE")));
  assertEquals("OPEN",body(store.unblockSlot(b,key(),s,new Version(2))).get("status"));
  assertNull(admin.queryForObject("SELECT block_reason FROM medicuria_schedule.slots WHERE id=?",String.class,s));
  store.book(actor("m02:book"),key(),new Booking(PATIENT,proof(),s2));
  code("slot_in_use",()->store.blockSlot(b,key(),s2,new Block(1,"MAINTENANCE")));
  UUID w=wait(res,null,null,null);store.offer(actor("m02:offer"),key(),w,new Offer(1,s3));
  code("slot_in_use",()->store.blockSlot(b,key(),s3,new Block(1,"MAINTENANCE")));
  assertEquals(2L,admin.queryForObject("SELECT count(*) FROM medicuria_schedule.audit_events WHERE aggregate_id=? AND action IN('BLOCK','UNBLOCK')",Long.class,s));
 }
 @Test void historyIsScopedBoundedAndHidesStaffIdentityWithoutPatientRead()throws Exception{
  UUID res=resource(),s=slot(res,3600);
  UUID appt=id(store.book(actor("m02:book"),key(),new Booking(PATIENT,proof(),s)));
  store.appointmentAction(actor("m02:confirm"),key(),appt,"confirm",new Version(1));
  var h=store.history(actor("m02:read"),appt,50);
  @SuppressWarnings("unchecked") var ev=(List<Map<String,Object>>)h.get("events");
  assertEquals(List.of("REQUEST","CONFIRM"),ev.stream().map(e->((String)e.get("action")).toUpperCase().replace("CONFIRMED","CONFIRM")).toList());
  assertFalse(ev.get(0).containsKey("actor_id"));
  @SuppressWarnings("unchecked") var ev2=(List<Map<String,Object>>)store.history(actor("m02:read","m02:read_patient"),appt,50).get("events");
  assertTrue(ev2.get(0).containsKey("actor_id"));
  code("not_found",()->store.history(stranger("m02:read"),appt,50));
  code("permission_denied",()->store.history(actor("m02:book"),appt,50));
  code("invalid_limit",()->store.history(actor("m02:read"),appt,0));
 }
 @Test void slotsWaitlistAndResourcesReadByIdInScopeAndPatientFieldsNeedReadPatient(){
  UUID res=resource(),s=slot(res,7200);UUID w=wait(res,3,null,null);
  assertEquals(res,store.record(actor("m02:read"),"resources",res).get("id"));
  assertEquals("OPEN",store.record(actor("m02:read"),"slots",s).get("status"));
  var plain=store.record(actor("m02:read"),"waitlist",w);
  assertEquals("WAITING",plain.get("status"));
  assertFalse(plain.containsKey("patient_ref"),"patient reference is hidden without m02:read_patient");
  assertEquals(PATIENT,store.record(actor("m02:read","m02:read_patient"),"waitlist",w).get("patient_ref"));
  code("not_found",()->store.record(stranger("m02:read"),"waitlist",w));
  code("not_found",()->store.record(actor("m02:read"),"slots",UUID.randomUUID()));
  code("permission_denied",()->store.record(actor("m02:book"),"slots",s));
  code("invalid_collection",()->store.record(actor("m02:read"),"appointment_extra_slots",s));
 }

 @Test void waitingOrOfferedEntryIsCancelledWithAReasonOnceAndTheOfferIsWithdrawn(){
  UUID res=resource(),s=slot(res,10800);
  UUID waiting=wait(res,4,null,null),offered=wait(res,4,null,null);
  var c=actor("m02:waitlist");
  code("reason_required",()->store.cancelWaitlist(c,key(),waiting,new Closure(1,null)));
  code("invalid_code",()->store.cancelWaitlist(c,key(),waiting,new Closure(1,"not a code")));
  code("permission_denied",()->store.cancelWaitlist(actor("m02:read"),key(),waiting,new Closure(1,"PATIENT_REQUEST")));
  code("not_found",()->store.cancelWaitlist(stranger("m02:waitlist"),key(),waiting,new Closure(1,"PATIENT_REQUEST")));
  code("stale_version",()->store.cancelWaitlist(c,key(),waiting,new Closure(2,"PATIENT_REQUEST")));
  UUID k=key();
  var r=store.cancelWaitlist(c,k,waiting,new Closure(1,"PATIENT_REQUEST"));
  assertEquals("CANCELLED",body(r).get("status"));
  assertEquals(200,store.cancelWaitlist(c,k,waiting,new Closure(1,"PATIENT_REQUEST")).status(),"same key and body replays the answer");
  assertEquals("PATIENT_REQUEST",admin.queryForObject("SELECT cancel_reason FROM medicuria_schedule.waitlist WHERE id=?",String.class,waiting));
  code("invalid_transition",()->store.cancelWaitlist(c,key(),waiting,new Closure(2,"PATIENT_REQUEST")));
  assertEquals(200,store.offer(actor("m02:offer"),key(),offered,new Offer(1,s,future(3600))).status());
  assertEquals(200,store.cancelWaitlist(c,key(),offered,new Closure(2,"PATIENT_DECLINED")).status());
  assertNull(admin.queryForObject("SELECT offered_slot_id FROM medicuria_schedule.waitlist WHERE id=?",UUID.class,offered));
  assertNull(admin.queryForObject("SELECT offer_expires_at FROM medicuria_schedule.waitlist WHERE id=?",Timestamp.class,offered));
  code("invalid_transition",()->store.accept(actor("m02:waitlist_accept"),key(),offered,new Version(3)));
  assertEquals(2L,admin.queryForObject("SELECT count(*) FROM medicuria_schedule.audit_events WHERE aggregate_id IN (?,?) AND action='CANCELLED'",Long.class,waiting,offered));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_schedule.waitlist SET status='WAITING',cancel_reason=NULL,version=version+1 WHERE id=?",waiting),
   "the database refuses to reopen a cancelled entry");
 }
}
