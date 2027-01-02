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
import org.medicuria.pharmacy.DepartmentSupplyService.*;
import org.medicuria.pharmacy.Domain.*;
import org.medicuria.pharmacy.MedicineCodes.Entry;

/**
 * A medicine a department received leaves the pharmacy's stock once and comes back once (V1588); what is not certain waits for a pharmacist, and a
 * controlled medicine for two people. PostgreSQL as the restricted runtime role. SYNTHETIC data only; the medicines list is a TEST DOUBLE.
 */
@SpringBootTest(classes={Db.class,SecondPersonService.class,ConfigService.class,MedicineOpeningService.class,DepartmentSupplyService.class,DepartmentSupplyPgIntegrationTest.Cfg.class},
 webEnvironment=SpringBootTest.WebEnvironment.NONE,properties={"medicuria.pharmacy.db-runtime-role=medicuria_pharmacy_runtime","medicuria.pharmacy.facility-zone=UTC"})
class DepartmentSupplyPgIntegrationTest {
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
 @Autowired ConfigService config;@Autowired MedicineOpeningService opening;@Autowired DepartmentSupplyService supplies;@Autowired SecondPersonService people;@Autowired FakeList medicines;

 static final String P="medicuria_pharmacy.",HEAD_LINE="Medicine code*;Medicine (for reading, not loaded);Unit*;Batch / lot number*;Expiry date (DD/MM/YYYY)*;Quantity*;Unit cost;Location*;Note\r\n";
 UUID cell,fac;Actor system,head,director,pharmacist,both;String idB;

 @BeforeAll static void schema()throws Exception{assumeTrue("1".equals(System.getenv("MEDICURIA_PHARMACY_PG_TEST")));PgFixture.applySchema();}
 @BeforeEach void scope(){
  assumeTrue("1".equals(System.getenv("MEDICURIA_PHARMACY_PG_TEST")));
  ENV.values.clear();ENV.enable();
  cell=k();fac=k();
  system=actor(Set.of(Perm.DEPARTMENT_SUPPLY));
  head=actor(Set.of(Perm.READ,Perm.STOCK_APPROVE,Perm.CONFIG_REVIEW,Perm.CONFIG_PROPOSE));director=actor(Set.of(Perm.READ,Perm.CONFIG_REVIEW,Perm.CONFIG_PROPOSE));
  pharmacist=actor(Set.of(Perm.READ,Perm.STOCK_PROPOSE));both=actor(Set.of(Perm.READ,Perm.STOCK_PROPOSE,Perm.STOCK_APPROVE));
  idB=k().toString().toUpperCase(Locale.ROOT);
  medicines.list=List.of(new Entry(k().toString().toUpperCase(Locale.ROOT),"SYN-A","SYN_MED_A","Tablet","ORAL",true,true,"Synthetic medicine A","Médicament synthétique A"),
   new Entry(idB,"SYN-B","SYN_MED_B","Ampoule","IV",true,true,"Synthetic medicine B","Médicament synthétique B"));
  // Two batches of A, the second one expiring first.
  String lines="SYN_MED_A;;BOX;LOT-LATE;31/12/2099;20;;MAIN;\r\nSYN_MED_A;;BOX;LOT-SOON;30/06/2099;4;;MAIN;\r\nSYN_MED_B;;AMPOULE;LOT-B;31/12/2099;10;;MAIN;\r\n";
  var sent=opening.send(pharmacist,k(),new MedicineOpeningService.FileRequest("stock.csv",Base64.getEncoder().encodeToString((HEAD_LINE+lines).getBytes(StandardCharsets.UTF_8))));
  opening.decide(head,k(),UUID.fromString(((Map<?,?>)sent.body()).get("importId").toString()),new MedicineOpeningService.OpeningDecision("APPLY",null));
 }
 Actor actor(Set<String> grants){return new Actor(k(),cell,fac,grants);}
 static UUID k(){return UUID.randomUUID();}
 static String refused(Runnable r){return assertThrows(Violation.class,r::run).code();}
 static JdbcTemplate admin(){return new JdbcTemplate(PgFixture.admin());}
 static Told supply(UUID event,String code,String unit,String quantity){
  return new Told(event,"SUPPLY","WARD_A",code,"Synthetic medicine",unit,quantity,"SR-001",null,k(),"2026-12-30T08:00:00Z");
 }
 static Told back(UUID event,String code,String quantity,String to){
  return new Told(event,"RETURN","WARD_A",code,"Synthetic medicine","BOX",quantity,null,to,k(),"2026-12-30T10:00:00Z");
 }
 int onHand(String batch,String place){
  return admin().queryForObject("SELECT coalesce(sum(s.on_hand),0) FROM "+P+"stock_balances s JOIN "+P+"batches b ON b.cell_id=s.cell_id AND b.facility_id=s.facility_id AND b.batch_id=s.batch_id "
   +"WHERE s.cell_id=? AND s.facility_id=? AND b.batch_no=? AND s.location_code=?",BigDecimal.class,cell,fac,batch,place).intValueExact();
 }
 UUID batch(String no){return admin().queryForObject("SELECT batch_id FROM "+P+"batches WHERE cell_id=? AND facility_id=? AND batch_no=?",UUID.class,cell,fac,no);}
 static Proposal from(UUID batch,String place,String quantity,String note){return new Proposal(List.of(new Line(batch,place,quantity)),note);}

 @Test void whatADepartmentReceivedLeavesThePharmacyOnceTheSoonestBatchFirst(){
  UUID event=k();Told t=supply(event,"SYN_MED_A","box","6");
  assertEquals("permission_denied",refused(()->supplies.told(pharmacist,t)),"no member of staff says this");
  assertEquals("SETTLED",supplies.told(system,t).get("state"));
  assertEquals(0,onHand("LOT-SOON","MAIN"));assertEquals(18,onHand("LOT-LATE","MAIN"));
  assertEquals("SETTLED",supplies.told(system,t).get("state"));
  assertEquals(18,onHand("LOT-LATE","MAIN"),"the same message again takes nothing");
  assertEquals("idempotency_collision",refused(()->supplies.told(system,new Told(event,"SUPPLY","WARD_A","SYN_MED_A","Synthetic medicine","box","7","SR-001",null,t.toldBy(),t.occurredAt()))));
  // Another hospital sees none of it.
  assertEquals(List.of(),supplies.list(new Actor(k(),cell,k(),Set.of(Perm.READ))).get("waiting"));
  assertThrows(RuntimeException.class,()->admin().update("UPDATE "+P+"department_supplies SET quantity=1 WHERE supply_id=?",event),"what was settled is never changed");
 }
 @Test void aReceiptThePharmacyCannotCoverWaitsForThePharmacistAndIsNeverLost(){
  UUID event=k();
  Map<String,Object> said=supplies.told(system,supply(event,"SYN_MED_A","BOX","30"));
  assertEquals("TO_SETTLE",said.get("state"));assertEquals("NOT_ENOUGH",said.get("waitReason"));
  assertEquals(4,onHand("LOT-SOON","MAIN"));assertEquals(20,onHand("LOT-LATE","MAIN"));
  assertEquals(1,((List<?>)supplies.list(pharmacist).get("waiting")).size());
  assertEquals("reason_required",refused(()->supplies.propose(pharmacist,k(),event,from(batch("LOT-LATE"),"MAIN","20",null))));
  assertEquals("more_than_department_said",refused(()->supplies.propose(pharmacist,k(),event,from(batch("LOT-LATE"),"MAIN","31",null))));
  assertEquals("insufficient_unreserved_stock",refused(()->supplies.propose(pharmacist,k(),event,from(batch("LOT-LATE"),"MAIN","21","Ten boxes came from the donation"))));
  supplies.propose(both,k(),event,from(batch("LOT-LATE"),"MAIN","20","Ten boxes came from the donation"));
  assertEquals(20,onHand("LOT-LATE","MAIN"),"nothing moves before the second person");
  assertEquals("approver_must_be_independent",refused(()->supplies.decide(both,k(),event,new Decision(true,null))));
  supplies.decide(head,k(),event,new Decision(true,null));
  assertEquals(0,onHand("LOT-LATE","MAIN"));
  assertEquals("invalid_transition",refused(()->supplies.decide(head,k(),event,new Decision(true,null))));
  // A name nobody knows, and a unit that is not the unit of the batch, wait too.
  assertEquals("MEDICINE_UNKNOWN",supplies.told(system,supply(k(),null,null,"1")).get("waitReason"));
  assertEquals("UNIT_UNCLEAR",supplies.told(system,supply(k(),"SYN_MED_A","TABLET","1")).get("waitReason"));
 }
 @Test void aControlledMedicineAlwaysWaitsForTwoPeople(){
  for(String key:List.of(idB,"SYN_MED_B")){
   var made=config.propose(head,k(),"PRODUCT_CONTROL",new ConfigService.Propose(key,Map.of("controlled",true,"witnessRequired",true,"maxDispenseQuantity","10","unit","AMPOULE"),"synthetic test citation"));
   config.review(director,k(),UUID.fromString(((Map<?,?>)made.body()).get("configId").toString()),new ConfigService.Review(true,null));
  }
  UUID event=k();
  assertEquals("CONTROLLED",supplies.told(system,supply(event,"SYN_MED_B","AMPOULE","2")).get("waitReason"));
  assertEquals(10,onHand("LOT-B","MAIN"));
  supplies.propose(both,k(),event,from(batch("LOT-B"),"MAIN","2",null));
  // Whatever the hospital chose for the stock of other medicines.
  assertThrows(Violation.class,()->supplies.decide(both,k(),event,new Decision(true,null)));
  assertEquals(10,onHand("LOT-B","MAIN"));
  supplies.decide(head,k(),event,new Decision(true,null));
  assertEquals(8,onHand("LOT-B","MAIN"));
 }
 /** Found by the review: the batch of another medicine could be named, which also let one person settle a controlled medicine. */
 @Test void onlyABatchOfTheSameMedicineIsNamedAndOnePersonNeverSettlesAControlledOne(){
  UUID asked=UUID.fromString(((Map<?,?>)people.change(head,k(),"stock",new SecondPersonService.Change(false,0L,"There is one pharmacist here")).body()).get("requestId").toString());
  people.answer(director,k(),asked,new SecondPersonService.Answer(true));
  for(String key:List.of(idB,"SYN_MED_B")){
   var made=config.propose(head,k(),"PRODUCT_CONTROL",new ConfigService.Propose(key,Map.of("controlled",true,"witnessRequired",true,"maxDispenseQuantity","10","unit","AMPOULE"),"synthetic test citation"));
   config.review(director,k(),UUID.fromString(((Map<?,?>)made.body()).get("configId").toString()),new ConfigService.Review(true,null));
  }
  UUID controlled=k(),plain=k(),unknown=k(),named=k();
  supplies.told(system,supply(controlled,"SYN_MED_B","AMPOULE","2"));
  assertEquals("batch_of_another_medicine",refused(()->supplies.propose(both,k(),controlled,from(batch("LOT-LATE"),"MAIN","2",null))));
  supplies.told(system,supply(plain,"SYN_MED_A","BOX","30"));
  assertEquals("batch_of_another_medicine",refused(()->supplies.propose(both,k(),plain,from(batch("LOT-B"),"MAIN","2","The rest was given before"))));
  // One person settles an ordinary medicine alone where the hospital says so.
  supplies.propose(both,k(),plain,from(batch("LOT-LATE"),"MAIN","20","Ten boxes came from the donation"));
  supplies.decide(both,k(),plain,new Decision(true,null));
  assertEquals(0,onHand("LOT-LATE","MAIN"));
  // A medicine nobody knows: the pharmacist says which batch it was, and somebody else agrees.
  supplies.told(system,supply(unknown,"NOT_IN_THE_LIST","BOX","1"));supplies.propose(both,k(),unknown,from(batch("LOT-SOON"),"MAIN","1",null));
  supplies.decide(both,k(),unknown,new Decision(true,null));
  assertEquals(3,onHand("LOT-SOON","MAIN"));
  supplies.told(system,supply(named,null,"BOX","1"));supplies.propose(both,k(),named,from(batch("LOT-SOON"),"MAIN","1",null));
  assertEquals("approver_must_be_independent",refused(()->supplies.decide(both,k(),named,new Decision(true,null))));
  supplies.decide(head,k(),named,new Decision(true,null));
  assertEquals(2,onHand("LOT-SOON","MAIN"));
 }
 @Test void whatComesBackGoesToQuarantineInItsBatchOrWaitsForACount(){
  supplies.told(system,supply(k(),"SYN_MED_A","BOX","3"));
  assertEquals(1,onHand("LOT-SOON","MAIN"));
  UUID event=k();Told t=back(event,"SYN_MED_A","2","QUARANTINE");
  assertEquals("SETTLED",supplies.told(system,t).get("state"));supplies.told(system,t);
  assertEquals(2,onHand("LOT-SOON","QUARANTINE"));assertEquals(1,onHand("LOT-SOON","MAIN"));
  // More than this department still has of it: the batch is not known.
  assertEquals("BATCH_NOT_KNOWN",supplies.told(system,back(k(),"SYN_MED_A","2","QUARANTINE")).get("waitReason"));
  UUID count=k();
  assertEquals("TO_COUNT",supplies.told(system,back(count,"SYN_MED_A","1","COUNT")).get("waitReason"));
  supplies.propose(pharmacist,k(),count,from(batch("LOT-SOON"),"MAIN","1",null));
  supplies.decide(head,k(),count,new Decision(true,null));
  assertEquals(2,onHand("LOT-SOON","MAIN"));
 }
}
