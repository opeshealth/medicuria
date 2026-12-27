package org.medicuria.scheduling;

import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.scheduling.SchedulingApplication.*;
import static org.medicuria.scheduling.SchedulingStore.*;

/**
 * MEGA-600 M02: concurrency, isolation, lifecycle-coverage and permission negatives against the EXISTING scheduling store on a real
 * disposable PostgreSQL 18.6 as the restricted runtime role. Complements SchedulingPgIntegrationTest (which is sequential and
 * single-cell); nothing here reimplements scheduling. Synthetic data only.
 */
class SchedulingConcurrencyIsolationIntegrationTest{
 private static final UUID CELL=UUID.fromString("02100000-0000-4000-8000-000000000001");
 private static final UUID FAC=UUID.fromString("02100000-0000-4000-8000-000000000002");
 private static final UUID OTHER_CELL=UUID.fromString("02100000-0000-4000-8000-0000000000a1");
 private static final UUID OTHER_FAC=UUID.fromString("02100000-0000-4000-8000-0000000000a2");
 private static final UUID ACTOR=UUID.fromString("02100000-0000-4000-8000-000000000003");
 private static final UUID ISSUER=UUID.fromString("02100000-0000-4000-8000-000000000004");
 private static final UUID PATIENT=UUID.fromString("02100000-0000-4000-8000-000000000005");
 private SchedulingStore store;private JdbcTemplate admin;
 private static UUID key(){return UUID.randomUUID();}
 private Actor actor(String...permissions){return new Actor(ACTOR,CELL,FAC,Set.of(permissions));}
 private Actor stranger(String...permissions){return new Actor(UUID.randomUUID(),OTHER_CELL,OTHER_FAC,Set.of(permissions));}
 private DriverManagerDataSource ds(String user,String password){return new DriverManagerDataSource(System.getenv("MEDICURIA_M02_TEST_JDBC_URL"),user,password);}
 private static Map<String,Object> body(Reply r){@SuppressWarnings("unchecked") var b=(Map<String,Object>)r.body();return b;}
 private static UUID id(Reply r){return UUID.fromString((String)body(r).get("id"));}
 private Instant future(long seconds){return Instant.now().plusSeconds(seconds);}
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M02_PG_TEST")));
  var root=ds(System.getenv("MEDICURIA_M02_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M02_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(root);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_schedule_runtime') "+
   "THEN CREATE ROLE medicuria_schedule_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm02-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_schedule CASCADE");
  try(Connection c=root.getConnection();Statement s=c.createStatement()){
   try(var files=Files.list(Path.of("db","migration"))){for(Path file:files.filter(p->p.toString().endsWith(".sql")).sorted(java.util.Comparator.comparingInt(p->Integer.parseInt(p.getFileName().toString().replaceAll("^[VR](\\d+).*","$1")))).toList())s.execute(Files.readString(file));}
  }
  var runtime=ds("medicuria_schedule_runtime","m02-ci-only");
  store=new SchedulingStore(new JdbcTemplate(runtime),JsonMapper.builder().build(),new DataSourceTransactionManager(runtime),Clock.systemUTC(),"medicuria_schedule_runtime");
 }
 private UUID resource(){return id(store.resource(actor("m02:resource_write"),key(),new Resource("ROOM_"+key().toString().substring(0,8).toUpperCase(),"ROOM")));}
 private UUID slot(UUID res,int offset){return id(store.slot(actor("m02:slot_publish"),key(),new Slot(res,future(offset),future(offset+1800))));}
 private UUID proof(UUID cell,UUID facility,UUID patient){
  UUID id=key();
  admin.update("INSERT INTO medicuria_schedule.patient_proofs(proof_id,cell_id,facility_id,patient_ref,issuer,approved_by,valid_from,valid_until) "+
   "VALUES(?,?,?,?,'synthetic-patient-issuer',?,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '3 hours')",id,cell,facility,patient,ISSUER);
  return id;
 }
 private UUID proof(){return proof(CELL,FAC,PATIENT);}
 private static void code(String expected,org.junit.jupiter.api.function.Executable e){assertEquals(expected,assertThrows(Denied.class,e).code);}
 private long count(String sql,Object...args){return admin.queryForObject(sql,Long.class,args);}

 @Test void manyConcurrentBookingsOfOneSlotYieldExactlyOneActiveAppointment()throws Exception{
  UUID s=slot(resource(),3600);UUID p=proof();
  int n=12;var pool=Executors.newFixedThreadPool(n);var go=new CountDownLatch(1);List<Future<String>> out=new ArrayList<>();
  for(int i=0;i<n;i++)out.add(pool.submit(()->{go.await();try{store.book(actor("m02:book"),key(),new Booking(PATIENT,p,s));return "ok";}
   catch(DataAccessException e){return "conflict";}catch(Denied e){return e.code;}}));
  go.countDown();int ok=0;Set<String> others=new HashSet<>();for(var f:out){String r=f.get(60,TimeUnit.SECONDS);if(r.equals("ok"))ok++;else others.add(r);}
  pool.shutdown();
  assertEquals(1,ok,"exactly one booking wins; losers: "+others);
  assertTrue(Set.of("conflict","booking_conflict").containsAll(others),"losers fail as conflicts, not as server errors: "+others);
  assertEquals(1L,count("SELECT count(*) FROM medicuria_schedule.appointments WHERE slot_id=? AND status IN('REQUESTED','CONFIRMED','ARRIVED')",s));
  assertEquals(count("SELECT count(*) FROM medicuria_schedule.audit_events"),count("SELECT count(*) FROM medicuria_schedule.outbox"),"every committed change has its audit and outbox row, losers left none");
 }

 @Test void concurrentReschedulesIntoTheSameFreeSlotAdmitExactlyOne()throws Exception{
  UUID res=resource(),target=slot(res,40000);UUID p=proof();
  List<UUID> appts=new ArrayList<>();
  for(int i=0;i<6;i++)appts.add(id(store.book(actor("m02:book"),key(),new Booking(PATIENT,p,slot(res,3600+i*3600)))));
  var pool=Executors.newFixedThreadPool(6);var go=new CountDownLatch(1);List<Future<Boolean>> out=new ArrayList<>();
  for(UUID a:appts)out.add(pool.submit(()->{go.await();try{store.reschedule(actor("m02:book"),key(),a,new Move(1,target));return true;}catch(DataAccessException|Denied e){return false;}}));
  go.countDown();int ok=0;for(var f:out)if(f.get(60,TimeUnit.SECONDS))ok++;pool.shutdown();
  assertEquals(1,ok);
  assertEquals(1L,count("SELECT count(*) FROM medicuria_schedule.appointments WHERE slot_id=?",target));
 }

 @Test void cancelAndNoShowFreeTheSlotAndTerminalStatesAreFinal(){
  UUID res=resource(),s=slot(res,3600);UUID p=proof();
  UUID a1=id(store.book(actor("m02:book"),key(),new Booking(PATIENT,p,s)));
  assertEquals("CANCELLED",body(store.appointmentAction(actor("m02:cancel"),key(),a1,"cancel",new Version(1))).get("status"));
  code("invalid_transition",()->store.appointmentAction(actor("m02:confirm"),key(),a1,"confirm",new Version(2)));
  UUID a2=id(store.book(actor("m02:book"),key(),new Booking(PATIENT,p,s)));
  store.appointmentAction(actor("m02:confirm"),key(),a2,"confirm",new Version(1));
  assertEquals("NO_SHOW",body(store.appointmentAction(actor("m02:no_show"),key(),a2,"no-show",new Version(2))).get("status"));
  UUID a3=id(store.book(actor("m02:book"),key(),new Booking(PATIENT,p,s)));
  code("invalid_transition",()->store.appointmentAction(actor("m02:no_show"),key(),a3,"no-show",new Version(1)));
  code("invalid_transition",()->store.appointmentAction(actor("m02:arrive"),key(),a3,"arrive",new Version(1)));
  code("invalid_action",()->store.appointmentAction(actor("m02:confirm"),key(),a3,"delete",new Version(1)));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_schedule.appointments WHERE slot_id=? AND status IN('REQUESTED','CONFIRMED','ARRIVED')",s));
 }

 @Test void anotherCellOrFacilityCannotReadBookOrTransitionAnything()throws Exception{
  UUID res=resource(),s=slot(res,3600);UUID p=proof();
  UUID a=id(store.book(actor("m02:book"),key(),new Booking(PATIENT,p,s)));
  var other=stranger("m02:read","m02:book","m02:confirm","m02:cancel","m02:waitlist","m02:offer","m02:waitlist_accept","m02:slot_publish","m02:resource_write");
  for(String t:List.of("resources","slots","appointments","waitlist"))assertTrue(store.list(other,t,50).isEmpty(),t);
  code("not_found",()->store.appointmentAction(other,key(),a,"confirm",new Version(1)));
  code("not_found",()->store.reschedule(other,key(),a,new Move(1,s)));
  assertThrows(Exception.class,()->store.book(other,key(),new Booking(PATIENT,p,s)),"a slot and proof from another cell are unusable");
  code("not_found",()->store.slot(other,key(),new Slot(res,future(20000),future(21000))));
  assertEquals("REQUESTED",admin.queryForObject("SELECT status FROM medicuria_schedule.appointments WHERE id=?",String.class,a));
  // the same idempotency key in two cells is independent (no cross-cell replay)
  UUID shared=key();UUID r2=id(store.resource(actor("m02:resource_write"),shared,new Resource("SHARED_KEY",  "ROOM")));
  UUID r3=id(store.resource(stranger("m02:resource_write"),shared,new Resource("SHARED_KEY","ROOM")));
  assertNotEquals(r2,r3);
 }

 @Test void everyActionNeedsItsOwnPermissionAndNoBroaderGrantSubstitutes()throws Exception{
  UUID res=resource(),s=slot(res,3600);UUID p=proof();
  UUID a=id(store.book(actor("m02:book"),key(),new Booking(PATIENT,p,s)));
  code("permission_denied",()->store.book(actor("m02:read"),key(),new Booking(PATIENT,p,s)));
  code("permission_denied",()->store.appointmentAction(actor("m02:book"),key(),a,"confirm",new Version(1)));
  code("permission_denied",()->store.appointmentAction(actor("m02:confirm"),key(),a,"cancel",new Version(1)));
  code("permission_denied",()->store.resource(actor("m02:slot_publish"),key(),new Resource("NOPE","ROOM")));
  code("permission_denied",()->store.slot(actor("m02:resource_write"),key(),new Slot(res,future(30000),future(31000))));
  code("permission_denied",()->store.list(actor("m02:book"),"appointments",10));
  code("permission_denied",()->store.waitlist(actor("m02:book"),key(),new Wait(PATIENT,p,res)));
  code("permission_denied",()->store.offer(actor("m02:waitlist"),key(),UUID.randomUUID(),new Offer(1,s)));
  code("permission_denied",()->store.accept(actor("m02:offer"),key(),UUID.randomUUID(),new Version(1)));
  assertEquals("REQUESTED",admin.queryForObject("SELECT status FROM medicuria_schedule.appointments WHERE id=?",String.class,a));
 }

 @Test void cursorPagesWalkEveryRowOnceInStableOrderAndRefuseForgedCursors(){
  UUID res=resource();List<UUID> slots=new ArrayList<>();
  for(int i=0;i<7;i++)slots.add(slot(res,3600+i*3600));
  List<String> seen=new ArrayList<>();String cursor=null;int pages=0;
  do{
   var page=store.page(actor("m02:read"),"slots",3,cursor);
   @SuppressWarnings("unchecked") var items=(List<Map<String,Object>>)page.get("items");
   assertTrue(items.size()<=3);items.forEach(r->seen.add(String.valueOf(r.get("id"))));
   cursor=(String)page.get("nextCursor");pages++;
  }while(cursor!=null&&pages<10);
  assertEquals(3,pages);assertEquals(7,seen.size());assertEquals(7,new HashSet<>(seen).size(),"no row twice");
  assertEquals(seen,store.list(actor("m02:read"),"slots",100).stream().map(r->String.valueOf(r.get("id"))).toList(),"same order as the plain list");
  // a cursor is only a position: another cell reading with it sees none of this cell's rows
  var first=store.page(actor("m02:read"),"slots",3,null);String foreignCursor=(String)first.get("nextCursor");
  @SuppressWarnings("unchecked") var strangerItems=(List<Map<String,Object>>)store.page(stranger("m02:read"),"slots",3,foreignCursor).get("items");
  assertTrue(strangerItems.isEmpty());
  code("invalid_cursor",()->store.page(actor("m02:read"),"slots",3,"%%%not-base64%%%"));
  code("invalid_cursor",()->store.page(actor("m02:read"),"slots",3,"AAAAAAAAAAAAAAAAAAAAAAAA"));
  code("invalid_cursor",()->store.page(actor("m02:read"),"appointments",3,foreignCursor));
  code("permission_denied",()->store.page(actor("m02:book"),"slots",3,null));
  code("invalid_collection",()->store.page(actor("m02:read"),"audit_events",3,null));
  code("invalid_collection",()->store.page(actor("m02:read"),"slots",101,null));
  assertNull(store.page(actor("m02:read"),"resources",50,null).get("nextCursor"),"the last page carries no cursor");
 }

 @Test void appointmentPageCarriesSlotStartAndServiceAndStaysScoped(){
  UUID res=resource(),s=slot(res,7200);UUID p=proof();
  UUID a=id(store.book(actor("m02:book"),key(),new Booking(PATIENT,p,s)));
  @SuppressWarnings("unchecked") var items=(List<Map<String,Object>>)store.page(actor("m02:read"),"appointments",100,null).get("items");
  var row=items.stream().filter(r->a.toString().equals(String.valueOf(r.get("id")))).findFirst().orElseThrow();
  assertNotNull(row.get("starts_at"),"When column");assertNotNull(row.get("ends_at"));
  assertEquals(res.toString(),String.valueOf(row.get("resource_id")));
  assertEquals(admin.queryForObject("SELECT resource_code FROM medicuria_schedule.resources WHERE id=?",String.class,res),row.get("resource_code"),"Service column");
  assertNull(row.get("patient_ref"),"patient linkage only with m02:read_patient");
  @SuppressWarnings("unchecked") var strangerItems=(List<Map<String,Object>>)store.page(stranger("m02:read"),"appointments",100,null).get("items");
  assertTrue(strangerItems.stream().noneMatch(r->a.toString().equals(String.valueOf(r.get("id")))),"another cell or facility sees none of it");
  code("permission_denied",()->store.page(actor("m02:book"),"appointments",10,null));
 }

 @Test void boundedListsRejectUnknownCollectionsAndOversizedLimits(){
  code("invalid_collection",()->store.list(actor("m02:read"),"patient_proofs",10));
  code("invalid_collection",()->store.list(actor("m02:read"),"audit_events",10));
  code("invalid_collection",()->store.list(actor("m02:read"),"slots",0));
  code("invalid_collection",()->store.list(actor("m02:read"),"slots",101));
 }

 @Test void patientProofFromAnotherPatientOrFacilityCannotBeUsed()throws Exception{
  UUID res=resource(),s=slot(res,3600);
  UUID otherPatient=UUID.randomUUID();
  UUID proofOther=proof(CELL,FAC,otherPatient);
  code("evidence_unavailable",()->store.book(actor("m02:book"),key(),new Booking(PATIENT,proofOther,s)));
  UUID proofForeign=proof(OTHER_CELL,OTHER_FAC,PATIENT);
  code("evidence_unavailable",()->store.book(actor("m02:book"),key(),new Booking(PATIENT,proofForeign,s)));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_schedule.appointments"));
 }
}
