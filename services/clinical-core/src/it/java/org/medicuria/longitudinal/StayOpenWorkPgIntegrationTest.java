package org.medicuria.longitudinal;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.*;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.longitudinal.StayOpenWork.Choice;
import org.medicuria.longitudinal.api.StayWork;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Work still open when a stay ends (V1446) on the restricted runtime role with FORCE RLS: each line is cancelled or kept by a person, nothing by itself, a repeat
 * does nothing twice, and a refusal of the owner leaves the work open and says so. The owners are doubles; the laboratory's own part is in LabFollowersPgIntegrationTest.
 */
final class StayOpenWorkPgIntegrationTest {
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private static String str(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getString(1);}}}
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID(),doctor=UUID.randomUUID(),patient=UUID.randomUUID(),visit=UUID.randomUUID();
 private final Instant now=Instant.now();

 /** An owner that remembers what it was asked. */
 private static final class Owner implements StayWork {
  final String kind;final Map<UUID,Line> open=new LinkedHashMap<>();final List<UUID> asked=new ArrayList<>();String refuse;
  Owner(String kind){this.kind=kind;}
  UUID line(UUID visit,boolean cancellable){UUID id=UUID.randomUUID();open.put(id,new Line(id,visit,cancellable?"RESULT_AWAITED":"RESULT_NOT_READ","Synthetic "+kind,Instant.now(),cancellable));return id;}
  @Override public String kind(){return kind;}
  @Override public boolean on(){return true;}
  @Override public boolean mayRead(TrustedAccessContext a){return a.capabilities().contains(kind+":read");}
  @Override public boolean mayCancel(TrustedAccessContext a){return a.capabilities().contains(kind+":cancel");}
  @Override public List<Line> open(Connection c,TrustedAccessContext a,UUID p,UUID e,int limit){return List.copyOf(open.values());}
  @Override public void cancel(TrustedAccessContext a,UUID command,UUID id,Instant now){asked.add(command);if(refuse!=null)throw new NotCancelled(refuse);open.remove(id);}
 }
 private final Owner lab=new Owner("lab"),task=new Owner("task");
 private StayOpenWork work(){return new StayOpenWork(List.of(lab,task),a->()->{Connection c=DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;});}
 private TrustedAccessContext who(UUID facility,String...caps){return new TrustedAccessContext(tenant,facility,doctor,Set.of(caps),Set.of(patient));}
 private TrustedAccessContext me(){return who(fac,"adt:outcome:propose","lab:read","lab:cancel","task:read");}
 @SuppressWarnings("unchecked") private static List<Map<String,Object>> items(Map<String,Object> m){return (List<Map<String,Object>>)m.get("items");}
 private static String code(org.junit.jupiter.api.function.Executable e){return assertThrows(DoctorDeskRefused.class,e).code();}

 @BeforeEach void up()throws Exception{
  Assumptions.assumeTrue("1".equals(env("MEDICURIA_CC_PG_TEST")));
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   for(UUID f:List.of(fac,fac2))exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,f,"SW-"+f);
   exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,patient,fac);
  }
 }
 @Test void theListNamesEveryLineAndWhatThisPersonMayNotRead(){
  lab.line(UUID.randomUUID(),true);UUID mine=lab.line(visit,true);UUID back=lab.line(visit,false);task.line(visit,true);
  var out=work().list(me(),patient,visit);
  assertEquals(mine.toString(),items(out).getFirst().get("id"),"this visit first");
  for(var i:items(out))assertEquals("lab".equals(i.get("kind"))&&!back.toString().equals(i.get("id")),i.get("mayCancel"),"a result that is back can only be read, and a task needs its own right");
  assertEquals(List.of(Map.of("kind","task","reason","forbidden")),work().list(who(fac,"adt:outcome:confirm","lab:read"),patient,visit).get("unavailable"));
  assertEquals(4,lab.open.size()+task.open.size(),"looking cancels nothing");
 }
 @Test void eachLineIsDecidedAuditedAndARepeatDoesNothingTwice()throws Exception{
  UUID stop=lab.line(visit,true),keep=lab.line(visit,true),operation=UUID.randomUUID(),command=UUID.randomUUID();
  var choices=List.of(new Choice("lab",stop,true),new Choice("lab",keep,false),new Choice("theatre",operation,true));
  var first=work().decide(me(),command,patient,visit,choices,now);
  assertEquals(first,work().decide(me(),command,patient,visit,choices,now));
  assertEquals(1,lab.asked.size());assertTrue(lab.open.containsKey(keep));assertFalse(lab.open.containsKey(stop));
  Map<Object,Object> said=new HashMap<>();for(var i:items(first))said.put(i.get("id"),i.get("outcome"));
  assertEquals(Map.of(stop.toString(),"CANCELLED",keep.toString(),"KEPT",operation.toString(),"ASKED"),said);
  assertEquals("2",str("SELECT count(*) FROM safety_command_audit WHERE tenant_id=? AND command_id=?",tenant,command));
  assertEquals("command_id_reused",code(()->work().decide(me(),command,patient,visit,List.of(new Choice("lab",keep,true)),now)));
  assertNotNull(items(work().list(me(),patient,visit)).getFirst().get("keptAt"),"the next reader sees that it was kept on purpose");
 }
 @Test void workThatHasStartedStaysOpenAndABrokenConnectionIsFinishedByTheSameCommand(){
  UUID one=lab.line(visit,true);
  lab.refuse="order_state";
  var out=items(work().decide(me(),UUID.randomUUID(),patient,visit,List.of(new Choice("lab",one,true)),now)).getFirst();
  assertEquals("STAYS_OPEN",out.get("outcome"));assertEquals("order_state",out.get("reason"));assertTrue(lab.open.containsKey(one));
  lab.refuse="unavailable";UUID command=UUID.randomUUID();var again=List.of(new Choice("lab",one,true));
  assertEquals("NOT_DONE_YET",items(work().decide(me(),command,patient,visit,again,now)).getFirst().get("outcome"));
  lab.refuse=null;
  assertEquals("CANCELLED",items(work().decide(me(),command,patient,visit,again,now)).getFirst().get("outcome"));
  assertEquals(lab.asked.get(1),lab.asked.get(2),"the owner sees one command");
 }
 @Test void theWrongRightPatientOrFacilityIsRefusedAndNothingIsWritten()throws Exception{
  UUID one=lab.line(visit,true),t=task.line(visit,true);
  assertEquals("permission_denied",code(()->work().list(who(fac,"lab:read"),patient,visit)));
  assertEquals("not_found",code(()->work().list(me(),UUID.randomUUID(),visit)));
  assertEquals("permission_denied",code(()->work().decide(me(),UUID.randomUUID(),patient,visit,List.of(new Choice("lab",one,true),new Choice("task",t,true)),now)));
  assertEquals("no_longer_open",code(()->work().decide(me(),UUID.randomUUID(),patient,visit,List.of(new Choice("lab",UUID.randomUUID(),true)),now)));
  assertEquals("invalid_decision",code(()->work().decide(me(),UUID.randomUUID(),patient,visit,List.of(new Choice("lab",one,true),new Choice("lab",one,false)),now)));
  assertEquals("0",str("SELECT count(*) FROM stay_open_work_decisions WHERE tenant_id=?",tenant));assertTrue(lab.asked.isEmpty());
  work().decide(me(),UUID.randomUUID(),patient,visit,List.of(new Choice("lab",one,false)),now);
  assertNull(items(work().list(who(fac2,"adt:outcome:propose","lab:read"),patient,visit)).getFirst().get("keptAt"),"another facility sees no decision");
  try(Connection c=admin()){assertThrows(SQLException.class,()->exec(c,"UPDATE stay_open_work_decisions SET decision='CANCEL' WHERE tenant_id=?",tenant));}
 }
}
