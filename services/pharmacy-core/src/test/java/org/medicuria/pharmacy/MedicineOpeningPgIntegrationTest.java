package org.medicuria.pharmacy;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.PlatformTransactionManager;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;
import org.medicuria.pharmacy.MedicineCodes.Entry;

/**
 * The opening stock of medicines from a file: the check writes nothing, a second person applies it through the pharmacy's own register, a controlled
 * medicine always has that second person, the hospital's pick of leaders decides who applies, the same file enters once, another hospital sees
 * nothing, and 5,000 lines are applied in one transaction. PostgreSQL as the restricted runtime role. SYNTHETIC data only; the medicines list is a TEST DOUBLE.
 */
@SpringBootTest(classes={Db.class,SecondPersonService.class,ConfigService.class,MedicineOpeningService.class,MedicineOpeningPgIntegrationTest.Cfg.class},
 webEnvironment=SpringBootTest.WebEnvironment.NONE,properties={"medicuria.pharmacy.db-runtime-role=medicuria_pharmacy_runtime","medicuria.pharmacy.facility-zone=UTC"})
class MedicineOpeningPgIntegrationTest {
 static final class FakeList implements MedicineList {
  volatile List<Entry> list=List.of();
  @Override public boolean connected(){return true;}
  @Override public List<Entry> entries(Actor a){return list;}
 }
 static final PgFixture.GateEnv ENV=new PgFixture.GateEnv();
 @Configuration(proxyBeanMethods=false)
 static class Cfg {
  @Bean Clock clock(){return Clock.systemUTC();}
  @Bean javax.sql.DataSource dataSource(){return PgFixture.runtime();}
  @Bean JdbcTemplate jdbc(javax.sql.DataSource d){return new JdbcTemplate(d);}
  @Bean PlatformTransactionManager tx(javax.sql.DataSource d){return new DataSourceTransactionManager(d);}
  @Bean tools.jackson.databind.json.JsonMapper mapper(){return tools.jackson.databind.json.JsonMapper.builder().build();}
  @Bean PharmacyModuleGate gate(){return new PharmacyModuleGate(ENV);}
  @Bean FakeList medicineList(){return new FakeList();}
 }
 @Autowired ConfigService config;@Autowired SecondPersonService people;@Autowired MedicineOpeningService opening;@Autowired FakeList medicines;

 static final String HEAD="Medicine code*;Medicine (for reading, not loaded);Unit*;Batch / lot number*;Expiry date (DD/MM/YYYY)*;Quantity*;Unit cost;Location*;Note\r\n";
 static final String A="SYN_MED_A",B="SYN_MED_B",P="medicuria_pharmacy.";
 static final Set<String> PHARMACIST=Set.of(Perm.READ,Perm.STOCK_PROPOSE,Perm.DISPENSE),HEAD_PHARMACIST=Set.of(Perm.READ,Perm.STOCK_APPROVE,Perm.CONFIG_REVIEW,Perm.CONFIG_PROPOSE),
  DIRECTOR=Set.of(Perm.READ,Perm.CONFIG_REVIEW,Perm.CONFIG_PROPOSE,Perm.ADMIN_REQUEST_HANDLE,Perm.STATISTICS_READ),TECHNICIAN=Set.of(Perm.READ,Perm.DISPENSE);
 UUID cell,fac;Actor sender,head,director,technician;String idA,idB;

 @BeforeAll static void schema()throws Exception{assumeTrue("1".equals(System.getenv("MEDICURIA_PHARMACY_PG_TEST")));PgFixture.applySchema();}
 @BeforeEach void scope(){
  assumeTrue("1".equals(System.getenv("MEDICURIA_PHARMACY_PG_TEST")));
  ENV.values.clear();ENV.enable();
  cell=k();fac=k();
  sender=actor(PHARMACIST);head=actor(HEAD_PHARMACIST);director=actor(DIRECTOR);technician=actor(TECHNICIAN);
  idA=k().toString().toUpperCase(Locale.ROOT);idB=k().toString().toUpperCase(Locale.ROOT);
  medicines.list=List.of(new Entry(idA,"SYN-A",A,"Tablet","ORAL",true,true,"Synthetic medicine A","M\u00e9dicament synth\u00e9tique A"),
   new Entry(idB,"SYN-B",B,"Ampoule","IV",true,true,"Synthetic medicine B","M\u00e9dicament synth\u00e9tique B"));
  // No hospital list of receipt reasons at all: the reason of an opening stock file is built in (V1584).
 }
 Actor actor(Set<String> grants){return new Actor(k(),cell,fac,grants);}
 static UUID k(){return UUID.randomUUID();}
 @SuppressWarnings("unchecked") static Map<String,Object> body(Reply r){return (Map<String,Object>)r.body();}
 static UUID id(Reply r,String key){return UUID.fromString(body(r).get(key).toString());}
 static String refused(Runnable r){return assertThrows(Violation.class,r::run).code();}
 static JdbcTemplate admin(){return new JdbcTemplate(PgFixture.admin());}
 int count(String table,String where,Object...args){
  Object[] all=new Object[args.length+2];all[0]=cell;all[1]=fac;System.arraycopy(args,0,all,2,args.length);
  return admin().queryForObject("SELECT count(*)::int FROM "+P+table+" WHERE cell_id=? AND facility_id=?"+(where.isEmpty()?"":" AND "+where),Integer.class,all);
 }
 BigDecimal onHand(String product,String batch,String place){
  return admin().queryForObject("SELECT coalesce(sum(s.on_hand),0) FROM "+P+"stock_balances s JOIN "+P+"batches b ON b.cell_id=s.cell_id AND b.facility_id=s.facility_id AND b.batch_id=s.batch_id "
   +"WHERE s.cell_id=? AND s.facility_id=? AND b.product_code=? AND b.batch_no=? AND s.location_code=?",BigDecimal.class,cell,fac,product,batch,place);
 }
 void active(String kind,String key,Map<String,Object> b){
  UUID c=id(config.propose(head,k(),kind,new ConfigService.Propose(key,b,"synthetic test citation")),"configId");
  config.review(director,k(),c,new ConfigService.Review(true,null));
 }
 static MedicineOpeningService.FileRequest file(String name,String lines){
  return new MedicineOpeningService.FileRequest(name,Base64.getEncoder().encodeToString((HEAD+lines).getBytes(StandardCharsets.UTF_8)));
 }
 static MedicineOpeningService.OpeningDecision apply(){return new MedicineOpeningService.OpeningDecision("APPLY",null);}
 @SuppressWarnings("unchecked") static List<Map<String,Object>> rows(Map<String,Object> check){return (List<Map<String,Object>>)check.get("rows");}

 @Test void theCheckWritesNothingAndAnotherPersonAppliesThroughTheRegister(){
  var bad=file("first.csv",A+";;TABLET;LOT-1;31/12/2099;100;25;MAIN;\r\nNOT_ON_LIST;;TABLET;LOT-9;31/12/2099;5;;MAIN;\r\n"+B+";;;;;;;;\r\n"+A+";;TABLET;LOT-0;01/01/2020;5;;MAIN;\r\n");
  Map<String,Object> check=opening.check(sender,bad);
  assertEquals(3,check.get("rowCount"));assertEquals(2,check.get("errorLines"));assertEquals(1,check.get("notFilled"),"the medicine nobody filled is left out");
  assertEquals(List.of("medicine_not_on_list"),rows(check).get(0).get("errors"),"the lines with an error come first; the medicine must be added to the medicines list first");
  assertEquals(List.of("batch_expired"),rows(check).get(1).get("errors"));
  assertEquals("permission_denied",refused(()->opening.check(technician,bad)));
  assertEquals("opening_file_has_errors",refused(()->opening.send(sender,k(),bad)));
  assertEquals(0,count("opening_imports",""));assertEquals(0,count("batches",""));assertEquals(0,count("movement_requests",""));

  var good=file("first.csv",A+";;TABLET;LOT-1;31/12/2099;100;25;MAIN;\r\n"+A+";;TABLET;LOT-1;31/12/2099;20;25;WARD-1;second place\r\n"+B.toLowerCase(Locale.ROOT)+";;AMPOULE;LOT-7;2099-06-30;12,5;;MAIN;\r\n");
  UUID sendKey=k();
  Reply sent=opening.send(sender,sendKey,good);
  UUID id=id(sent,"importId");
  assertEquals("WAITING",body(sent).get("state"));
  assertEquals(id,id(opening.send(sender,sendKey,good),"importId"),"a button pressed twice is one sending");
  assertEquals(Boolean.TRUE,body(opening.send(sender,k(),good)).get("alreadySent"),"the same file is sent in once");
  assertEquals(1,count("opening_imports",""));assertEquals(3,count("opening_import_lines",""));
  assertEquals(0,count("batches",""),"nothing enters the stock before the decision");
  assertEquals("approver_must_be_independent",refused(()->opening.decide(sender,k(),id,apply())),"two people as shipped");
  assertEquals("permission_denied",refused(()->opening.decide(technician,k(),id,apply())));
  assertEquals("permission_denied",refused(()->opening.decide(director,k(),id,apply())),"the director is not picked as shipped");
  assertEquals("malformed_request",refused(()->opening.decide(head,k(),id,new MedicineOpeningService.OpeningDecision(null,null))),"a body without a decision is never read as a refusal");

  UUID applyKey=k();
  assertEquals("APPLIED",body(opening.decide(head,applyKey,id,apply())).get("state"));
  assertEquals("APPLIED",body(opening.decide(head,applyKey,id,apply())).get("state"),"the same command answers its first answer");
  assertEquals("invalid_transition",refused(()->opening.decide(head,k(),id,apply())));
  assertEquals(2,count("batches",""),"LOT-1 is one batch in two places");
  assertEquals(0,new BigDecimal("100").compareTo(onHand(idA,"LOT-1","MAIN")));
  assertEquals(0,new BigDecimal("20").compareTo(onHand(idA,"LOT-1","WARD-1")));
  assertEquals(0,new BigDecimal("12.5").compareTo(onHand(idB,"LOT-7","MAIN")));
  // The register: one receipt for each line, asked by the sender and approved by the head pharmacist, each with its ledger entry.
  assertEquals(3,count("movement_requests","movement_type='RECEIPT' AND status='APPROVED' AND proposed_by=? AND decided_by=? AND reason_code='OPENING_STOCK' AND reason_config_id IS NULL AND source_ref LIKE 'OPENING MED-%'",sender.id(),head.id()));
  assertEquals(3,count("stock_ledger","entry_type='RECEIPT' AND actor_id=? AND movement_id IS NOT NULL",head.id()));
  assertEquals(1,count("audit_events","aggregate_type='OPENING_STOCK' AND action='SENT' AND aggregate_id=?",id));
  assertEquals(1,count("audit_events","aggregate_type='OPENING_STOCK' AND action='APPLIED' AND aggregate_id=?",id));
  assertEquals("HEAD_PHARMACIST",admin().queryForObject("SELECT decided_as FROM "+P+"opening_imports WHERE import_id=?",String.class,id));

  // A second file adds to a batch the pharmacy holds, and refuses the same lot under another date.
  Map<String,Object> more=opening.check(sender,file("second.csv",A+";;TABLET;LOT-1;31/12/2099;5;;MAIN;\r\n"+A+";;TABLET;LOT-1;30/11/2099;5;;WARD-2;\r\n"));
  assertEquals(2,more.get("errorLines"));assertEquals(List.of("loaded_before"),rows(more).get(0).get("errors"),"the same batch and place came with the first file");
  assertEquals(List.of("batch_exists_other_expiry"),rows(more).get(1).get("errors"));assertEquals("ADD_TO_BATCH",rows(more).get(0).get("action"));
  assertEquals(0,opening.check(sender,file("third.csv",A+";;TABLET;LOT-1;31/12/2099;5;;WARD-9;\r\n")).get("errorLines"),"another place of the batch is a new line");

  // Another hospital sees nothing of it.
  Actor elsewhere=new Actor(k(),cell,k(),HEAD_PHARMACIST);
  assertEquals(List.of(),opening.list(elsewhere).get("items"));
  assertEquals("not_found",refused(()->opening.one(elsewhere,id)));
  assertEquals(1,((List<?>)opening.list(head).get("items")).size());
  assertEquals(3,((List<?>)opening.lines(head,id,0).get("rows")).size());
 }

 @Test void aControlledMedicineAlwaysHasItsSecondPerson(){
  active("PRODUCT_CONTROL",idB,Map.of("controlled",true,"witnessRequired",true,"maxDispenseQuantity","10","unit","AMPOULE"));
  // The hospital says one person is enough for stock: one asks, another agrees.
  Actor first=actor(HEAD_PHARMACIST),second=actor(HEAD_PHARMACIST),alone=actor(Set.of(Perm.READ,Perm.STOCK_PROPOSE,Perm.STOCK_APPROVE));
  UUID asked=id(people.change(first,k(),"stock",new SecondPersonService.Change(false,0L,"There is one pharmacist here")),"requestId");
  people.answer(second,k(),asked,new SecondPersonService.Answer(true));

  Reply plain=opening.send(alone,k(),file("plain.csv",A+";;TABLET;LOT-1;31/12/2099;100;;MAIN;\r\n"));
  assertEquals("APPLIED",body(plain).get("state"),"one person sends and applies an ordinary medicine");
  assertEquals("UPLOADER",body(plain).get("decidedAs"));
  assertEquals(1,count("movement_requests","proposed_by=decided_by AND single_person_allowed AND proposed_by=?",alone.id()));
  assertEquals(0,new BigDecimal("100").compareTo(onHand(idA,"LOT-1","MAIN")));

  var controlled=file("controlled.csv",A+";;TABLET;LOT-2;31/12/2099;10;;MAIN;\r\n"+B+";;AMPOULE;LOT-7;31/12/2099;30;;SAFE;\r\n");
  Map<String,Object> check=opening.check(alone,controlled);
  assertEquals(1,check.get("controlledLines"));assertEquals(Boolean.TRUE,check.get("secondPersonRequired"),"whatever the hospital's rule says");
  Reply sent=opening.send(alone,k(),controlled);
  UUID id=id(sent,"importId");
  assertEquals("WAITING",body(sent).get("state"));
  assertEquals(Boolean.FALSE,body(sent).get("mayApply"));
  assertEquals("controlled_needs_two_people",refused(()->opening.decide(alone,k(),id,apply())));
  assertEquals(0,count("batches","batch_no IN ('LOT-2','LOT-7')"),"a refused attempt leaves nothing behind");
  assertEquals("APPLIED",body(opening.decide(first,k(),id,apply())).get("state"));
  // The controlled register reads this row: who entered it and the second person.
  assertEquals(1,count("movement_requests","proposed_by=? AND decided_by=? AND location_code='SAFE' AND status='APPROVED'",alone.id(),first.id()));
  assertEquals(0,new BigDecimal("30").compareTo(onHand(idB,"LOT-7","SAFE")));
 }

 @Test void theHospitalPicksTheLeadersAndTheDatabaseHoldsThePick(){
  assertEquals("invalid_configuration",refused(()->config.propose(head,k(),"DISPENSING",new ConfigService.Propose(MedicineOpeningService.APPROVERS,Map.of("codes",List.of("FINANCE_MANAGER")),"synthetic test citation"))));
  active("DISPENSING",MedicineOpeningService.APPROVERS,Map.of("codes",List.of("HOSPITAL_DIRECTOR")));
  UUID id=id(opening.send(sender,k(),file("pick.csv",A+";;TABLET;LOT-1;31/12/2099;100;;MAIN;\r\n")),"importId");
  assertEquals(List.of("HOSPITAL_DIRECTOR"),opening.list(sender).get("approverJobs"));
  assertEquals("permission_denied",refused(()->opening.decide(head,k(),id,apply())),"the head pharmacist is no longer picked");
  assertEquals("refusal_reason_required",refused(()->opening.decide(director,k(),id,new MedicineOpeningService.OpeningDecision("REFUSE",null))));
  // The database refuses what the service would never write: a job that is not picked, and the sender under a leader's name.
  for(Object[] wrong:new Object[][]{{head.id(),"HEAD_PHARMACIST"},{sender.id(),"HOSPITAL_DIRECTOR"},{sender.id(),"UPLOADER"}})
   assertThrows(org.springframework.dao.DataAccessException.class,()->admin().update("UPDATE "+P+"opening_imports SET state='APPLIED',decided_by=?,decided_at=now(),decided_as=? WHERE import_id=?",wrong[0],wrong[1],id),
    wrong[1]+" is refused by the database");
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin().update("DELETE FROM "+P+"opening_imports WHERE import_id=?",id),"a file is never deleted");
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin().update("UPDATE "+P+"opening_import_lines SET quantity=1 WHERE import_id=?",id),"its lines are never changed");
  assertEquals("APPLIED",body(opening.decide(director,k(),id,apply())).get("state"));
  Map<String,Object> row=admin().queryForMap("SELECT decided_as,approver_jobs,single_person_allowed FROM "+P+"opening_imports WHERE import_id=?",id);
  assertEquals("HOSPITAL_DIRECTOR",row.get("decided_as"));assertEquals("HOSPITAL_DIRECTOR",row.get("approver_jobs"),"the pick as the database read it");
  assertEquals(Boolean.FALSE,row.get("single_person_allowed"));
  assertEquals(1,count("movement_requests","proposed_by=? AND decided_by=?",sender.id(),director.id()));

  // The sender takes a file back without a reason; the same file may then come again.
  var again=file("again.csv",A+";;TABLET;LOT-5;31/12/2099;1;;MAIN;\r\n");
  UUID first=id(opening.send(sender,k(),again),"importId");
  assertEquals("REFUSED",body(opening.decide(sender,k(),first,new MedicineOpeningService.OpeningDecision("REFUSE",null))).get("state"));
  assertNotEquals(first,id(opening.send(sender,k(),again),"importId"));
  // A list without the reason changes nothing for a file, and the built-in reason is nobody else's: the database takes it only for the lines of a file.
  active("MOVEMENT_REASONS","RECEIPT",Map.of("codes",List.of("SUPPLIER_DELIVERY")));
  assertEquals("WAITING",body(opening.send(sender,k(),file("later.csv",A+";;TABLET;LOT-6;31/12/2099;1;;MAIN;\r\n"))).get("state"));
  UUID batch=admin().queryForObject("SELECT batch_id FROM "+P+"batches WHERE cell_id=? AND facility_id=? AND batch_no='LOT-1'",UUID.class,cell,fac);
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin().update("INSERT INTO "+P+"movement_requests(movement_id,cell_id,facility_id,movement_type,batch_id,location_code,quantity,source_ref,reason_code,reason_config_id,status,proposed_by) "
   +"VALUES (?,?,?,'RECEIPT',?,'MAIN',5,'by hand','OPENING_STOCK',NULL,'PROPOSED',?)",k(),cell,fac,batch,sender.id()));
 }

 @Test void theSameListSavedAgainNeverCountsTheStockTwice(){
  String line=A+";;TABLET;LOT-1;31/12/2099;100;;MAIN;\r\n";
  opening.decide(head,k(),id(opening.send(sender,k(),file("first.csv",line)),"importId"),apply());
  // Other bytes, the same batch and place.
  var again=file("saved-again.csv",A+";;TABLET;LOT-1;31/12/2099;100;;MAIN;saved again\r\n");
  assertEquals("opening_file_has_errors",refused(()->opening.send(sender,k(),again)));
  active("DISPENSING",MedicineOpeningService.SAME_LINE_ONCE,Map.of("required",false));
  Map<String,Object> warned=opening.check(sender,again);
  assertEquals(0,warned.get("errorLines"));assertEquals(1,warned.get("linesLoadedBefore"),"allowed here, and still said");
  UUID waits=id(opening.send(sender,k(),again),"importId");
  active("DISPENSING",MedicineOpeningService.SAME_LINE_ONCE,Map.of("required",true));
  assertEquals("opening_stock_loaded_before",refused(()->opening.decide(head,k(),waits,apply())),"it waited while the rule changed");
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin().update("UPDATE "+P+"opening_imports SET state='APPLIED',decided_by=?,decided_at=now(),decided_as='HEAD_PHARMACIST' WHERE import_id=?",head.id(),waits),"the database refuses it too");
  assertEquals(0,new BigDecimal("100").compareTo(onHand(idA,"LOT-1","MAIN")));
  active("DISPENSING",MedicineOpeningService.SAME_LINE_ONCE,Map.of("required",false));
  assertEquals("APPLIED",body(opening.decide(head,k(),waits,apply())).get("state"));
  assertEquals(0,new BigDecimal("200").compareTo(onHand(idA,"LOT-1","MAIN")),"this hospital lets a later file add");
 }

 @Test void aPersonWithoutAnyRightIsRefusedAndNotAnsweredWithAnError(){
  assertEquals("permission_denied",refused(()->opening.list(new Actor(k(),cell,fac,Set.of(Perm.DISPENSE)))));
 }

 @Test void anyJobOfTheCatalogueCanBePickedAndIsReadFromTheToken(){
  active("DISPENSING",MedicineOpeningService.APPROVERS,Map.of("codes",List.of("JOB_FINANCE_MANAGER")));
  UUID id=id(opening.send(sender,k(),file("jobs.csv",A+";;TABLET;LOT-1;31/12/2099;100;;MAIN;\r\n")),"importId");
  Actor finance=new Actor(k(),cell,fac,Set.of(Perm.STATISTICS_READ),null,null,Set.of("JOB_FINANCE_MANAGER"));
  Actor other=new Actor(k(),cell,fac,Set.of(Perm.READ,Perm.STOCK_APPROVE),null,null,Set.of("JOB_CASHIER"));
  assertEquals("permission_denied",refused(()->opening.decide(other,k(),id,apply())));
  assertEquals("APPLIED",body(opening.decide(finance,k(),id,apply())).get("state"));
  assertEquals("JOB_FINANCE_MANAGER",admin().queryForObject("SELECT decided_as FROM "+P+"opening_imports WHERE import_id=?",String.class,id));
 }

 /**
  * The largest file the shipped settings take. Sending in writes the lines as one batch of inserts; applying writes five statements for the whole
  * file (batches, receipt requests, their approval, ledger entries, the file's own row), so the transaction does not grow by one round trip for each
  * line. It must end well inside the 60 seconds the web door waits.
  */
 @Test void fiveThousandLinesAreAppliedInOneTransaction(){
  List<Entry> list=new ArrayList<>();
  for(int i=0;i<250;i++)list.add(new Entry(k().toString().toUpperCase(Locale.ROOT),"SYN-"+i,"SYN_MED_"+i,"Tablet","ORAL",true,true,"Synthetic medicine "+i,null));
  medicines.list=List.copyOf(list);
  StringBuilder lines=new StringBuilder(5000*48);
  for(int i=0;i<5000;i++)lines.append("SYN_MED_").append(i%250).append(";;TABLET;LOT-").append(i/250).append(";31/12/2099;").append(1+i%40).append(";15;MAIN;\r\n");
  var big=file("big.csv",lines.toString());
  long started=System.nanoTime();
  Map<String,Object> check=opening.check(sender,big);
  assertEquals(5000,check.get("rowCount"));assertEquals(0,check.get("errorLines"));assertEquals(2000,check.get("rowsShown"));
  UUID id=id(opening.send(sender,k(),big),"importId");
  assertEquals("APPLIED",body(opening.decide(head,k(),id,apply())).get("state"));
  long seconds=Duration.ofNanos(System.nanoTime()-started).toSeconds();
  assertTrue(seconds<60,"check, sending and applying 5,000 lines took "+seconds+" s");
  assertEquals(5000,count("batches",""));assertEquals(5000,count("movement_requests","status='APPROVED'"));assertEquals(5000,count("stock_ledger","entry_type='RECEIPT'"));
  assertEquals(5000,count("stock_balances","on_hand>0"));
  assertEquals(1,count("audit_events","aggregate_type='OPENING_STOCK' AND action='APPLIED'"),"one audit record for the file, which names its lines by the file");
 }
}
