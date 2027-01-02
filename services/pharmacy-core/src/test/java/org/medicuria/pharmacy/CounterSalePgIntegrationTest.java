package org.medicuria.pharmacy;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.PlatformTransactionManager;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;
import org.medicuria.pharmacy.MedicineCodes.Entry;

/**
 * Sale without a prescription: only a marked medicine, never a controlled one, paid before it is handed over, one bill whatever is pressed twice, stock
 * that open sales hold and expired sales free, and nothing seen by another hospital. PostgreSQL as the restricted runtime role. SYNTHETIC data only;
 * the medicines list and billing are TEST DOUBLES.
 */
@SpringBootTest(classes={Db.class,SecondPersonService.class,ConfigService.class,MedicineOpeningService.class,CounterSaleService.class,CounterSalePgIntegrationTest.Cfg.class},
 webEnvironment=SpringBootTest.WebEnvironment.NONE,properties={"medicuria.pharmacy.db-runtime-role=medicuria_pharmacy_runtime","medicuria.pharmacy.facility-zone=UTC"})
class CounterSalePgIntegrationTest {
 static final class FakeList implements MedicineList {
  volatile List<Entry> list=List.of();
  @Override public boolean connected(){return true;}
  @Override public List<Entry> entries(Actor a){return list;}
 }
 /** Billing as its contract says: one bill for a sale, an unpaid bill can be cancelled, a paid one cannot. */
 static final class FakeBilling implements CounterSaleBilling {
  final Map<UUID,Bill> bills=new ConcurrentHashMap<>();volatile boolean silent,answerLost,twoPeople;volatile List<String> noPrice=List.of();volatile int made,single,together;volatile String refusal;final Set<UUID> asked=ConcurrentHashMap.newKeySet();
  private void up(){if(silent)throw new Violation(UNAVAILABLE);}
  private static Bill with(Bill b,String state){return new Bill(state,b.invoiceId(),b.invoiceNumber(),b.currency(),b.totalMinor(),b.lines(),b.cancellationAsked());}
  void now(UUID sale,String state){bills.computeIfPresent(sale,(k,b)->with(b,state));}
  @Override public boolean connected(){return true;}
  @Override public synchronized Bill tell(Actor actor,UUID sale,String name,String phone,List<Line> lines){
   up();
   if(refusal!=null)throw new Violation(refusal);
   if(!noPrice.isEmpty())throw new Violation(PRICE_MISSING,noPrice);
   if(!bills.containsKey(sale)){
    made++;
    bills.put(sale,new Bill(NOT_PAID,"INV-"+made,"INV-"+made,"XAF",lines.stream().mapToLong(l->l.quantity()*500L).sum(),lines.stream().map(l->new Priced(l.lineNo(),500L,l.quantity()*500L)).toList(),false));
   }
   if(answerLost)throw new Violation(UNAVAILABLE);
   return bills.get(sale);
  }
  private Bill told(UUID sale){Bill b=bills.get(sale);return b==null||!asked.contains(sale)?b:new Bill(b.state(),b.invoiceId(),b.invoiceNumber(),b.currency(),b.totalMinor(),b.lines(),true);}
  @Override public Bill read(Actor actor,UUID sale){up();single++;return told(sale);}
  @Override public Map<UUID,Bill> readAll(Actor actor,List<UUID> sales){up();together++;Map<UUID,Bill> out=new HashMap<>();for(UUID s:sales)if(bills.containsKey(s))out.put(s,told(s));return out;}
  @Override public Bill cancel(Actor actor,UUID sale,String reason){
   up();
   Bill b=bills.get(sale);
   if(b!=null&&(PAID.equals(b.state())||PART_PAID.equals(b.state())))throw new Violation(ALREADY_PAID);
   if(twoPeople&&b!=null&&!CANCELLED.equals(b.state()))throw new Violation(NEEDS_SECOND);
   now(sale,CANCELLED);
   return bills.get(sale);
  }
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
  @Bean FakeBilling billing(){return new FakeBilling();}
 }
 @Autowired ConfigService config;@Autowired MedicineOpeningService opening;@Autowired CounterSaleService sales;@Autowired FakeList medicines;@Autowired FakeBilling billing;

 static final String P="medicuria_pharmacy.",HEAD_LINE="Medicine code*;Medicine (for reading, not loaded);Unit*;Batch / lot number*;Expiry date (DD/MM/YYYY)*;Quantity*;Unit cost;Location*;Note\r\n";
 static final Set<String> HEAD_PHARMACIST=Set.of(Perm.READ,Perm.STOCK_APPROVE,Perm.CONFIG_REVIEW,Perm.CONFIG_PROPOSE);
 UUID cell,fac;Actor head,director,pharmacist,technician,cashier;String idA,idB;

 @BeforeAll static void schema()throws Exception{assumeTrue("1".equals(System.getenv("MEDICURIA_PHARMACY_PG_TEST")));PgFixture.applySchema();}
 @BeforeEach void scope(){
  assumeTrue("1".equals(System.getenv("MEDICURIA_PHARMACY_PG_TEST")));
  ENV.values.clear();ENV.enable();
  billing.bills.clear();billing.silent=false;billing.answerLost=false;billing.twoPeople=false;billing.noPrice=List.of();billing.made=0;billing.single=0;billing.together=0;billing.refusal=null;billing.asked.clear();
  cell=k();fac=k();
  head=actor(HEAD_PHARMACIST);director=actor(Set.of(Perm.READ,Perm.CONFIG_REVIEW,Perm.CONFIG_PROPOSE));pharmacist=actor(Set.of(Perm.READ,Perm.STOCK_PROPOSE,Perm.DISPENSE,Perm.EXCEPTION_RESOLVE));
  technician=actor(Set.of(Perm.READ,Perm.DISPENSE));cashier=new Actor(k(),cell,fac,Set.of(Perm.READ),null,null,Set.of("JOB_CASHIER"));
  idA=k().toString().toUpperCase(Locale.ROOT);idB=k().toString().toUpperCase(Locale.ROOT);
  medicines.list=List.of(new Entry(idA,"SYN-A","SYN_MED_A","Tablet","ORAL",true,true,"Synthetic medicine A","Médicament synthétique A"),
   new Entry(idB,"SYN-B","SYN_MED_B","Ampoule","IV",true,true,"Synthetic medicine B","Médicament synthétique B"));
  // Two batches of A, the second one expiring first.
  stock("SYN_MED_A;;BOX;LOT-LATE;31/12/2099;20;;MAIN;\r\nSYN_MED_A;;BOX;LOT-SOON;30/06/2099;4;;MAIN;\r\nSYN_MED_B;;AMPOULE;LOT-B;31/12/2099;10;;MAIN;\r\n");
 }
 Actor actor(Set<String> grants){return new Actor(k(),cell,fac,grants);}
 static UUID k(){return UUID.randomUUID();}
 @SuppressWarnings("unchecked") static Map<String,Object> map(Object o){return (Map<String,Object>)o;}
 static Map<String,Object> body(Reply r){return map(r.body());}
 static UUID id(Reply r,String key){return UUID.fromString(body(r).get(key).toString());}
 static String refused(Runnable r){return assertThrows(Violation.class,r::run).code();}
 static JdbcTemplate admin(){return new JdbcTemplate(PgFixture.admin());}
 void stock(String lines){
  Reply sent=opening.send(pharmacist,k(),new MedicineOpeningService.FileRequest("stock.csv",Base64.getEncoder().encodeToString((HEAD_LINE+lines).getBytes(StandardCharsets.UTF_8))));
  opening.decide(head,k(),id(sent,"importId"),new MedicineOpeningService.OpeningDecision("APPLY",null));
 }
 void active(String kind,String key,Map<String,Object> b){
  UUID c=id(config.propose(head,k(),kind,new ConfigService.Propose(key,b,"synthetic test citation")),"configId");
  config.review(director,k(),c,new ConfigService.Review(true,null));
 }
 void mark(String product){sales.mark(pharmacist,k(),product,new CounterSaleService.Mark(true,"Needs no prescription"));}
 static CounterSaleService.NewSale sale(String product,String quantity){return new CounterSaleService.NewSale("Synthetic Customer","600000000",List.of(new CounterSaleService.NewLine(product,quantity,null)));}
 int count(String table,String where,Object...args){
  Object[] all=new Object[args.length+2];all[0]=cell;all[1]=fac;System.arraycopy(args,0,all,2,args.length);
  return admin().queryForObject("SELECT count(*)::int FROM "+P+table+" WHERE cell_id=? AND facility_id=? AND "+where,Integer.class,all);
 }
 int onHand(String batch){
  return admin().queryForObject("SELECT coalesce(sum(s.on_hand),0) FROM "+P+"stock_balances s JOIN "+P+"batches b ON b.cell_id=s.cell_id AND b.facility_id=s.facility_id AND b.batch_id=s.batch_id "
   +"WHERE s.cell_id=? AND s.facility_id=? AND b.batch_no=?",BigDecimal.class,cell,fac,batch).intValueExact();
 }

 @Test void aSaleIsPaidThenHandedOverAndOnlyThenTheStockGoesDown(){
  assertEquals("counter_sale_not_marked",refused(()->sales.create(technician,k(),sale(idA,"6"))));
  mark(idA);
  assertEquals("permission_denied",refused(()->sales.create(cashier,k(),sale(idA,"6"))),"this job does not sell");
  assertEquals("counter_sale_too_many",refused(()->sales.create(technician,k(),sale(idA,"11"))),"10 as shipped");
  assertEquals("quantity_not_whole",refused(()->sales.create(technician,k(),sale(idA,"1.5"))));
  UUID key=k();
  Reply made=sales.create(technician,key,sale(idA,"6"));
  UUID id=id(made,"saleId");
  assertEquals("WAITING_PAYMENT",body(made).get("state"));assertEquals(3000L,map(body(made).get("billing")).get("totalMinor"));
  assertEquals(id,id(sales.create(technician,key,sale(idA,"6")),"saleId"),"a button pressed twice is one sale");
  assertEquals(1,billing.made);assertEquals(1,count("counter_sales","true"));
  assertEquals("idempotency_collision",refused(()->sales.create(technician,key,sale(idA,"5"))));
  assertEquals("counter_sale_not_paid",refused(()->sales.handOver(technician,k(),id)));
  assertEquals(24,onHand("LOT-LATE")+onHand("LOT-SOON"),"nothing left the stock");

  billing.now(id,CounterSaleBilling.PAID);
  assertEquals("PAID_READY",sales.one(technician,id).get("state"));
  UUID handKey=k();
  assertEquals("HANDED_OVER",body(sales.handOver(technician,handKey,id)).get("state"));
  assertEquals("HANDED_OVER",body(sales.handOver(technician,handKey,id)).get("state"),"the same command answers its first answer");
  assertEquals("counter_sale_already_handed_over",refused(()->sales.handOver(technician,k(),id)));
  assertEquals("counter_sale_already_handed_over",refused(()->sales.cancel(technician,k(),id,new CounterSaleService.Cancel("Brought back"))));
  assertEquals(0,onHand("LOT-SOON"),"the batch that expires first goes first");assertEquals(18,onHand("LOT-LATE"));
  assertEquals(2,count("stock_ledger","entry_type='COUNTER_SALE' AND counter_sale_id=? AND actor_id=?",id,technician.id()));
  assertEquals(1,count("audit_events","aggregate_type='COUNTER_SALE' AND action='HANDED_OVER' AND aggregate_id=?",id));
  assertEquals(2,((List<?>)sales.one(technician,id).get("batches")).size(),"the slip names the batches");
  assertThrows(DataAccessException.class,()->admin().update("UPDATE "+P+"counter_sales SET state='CANCELLED' WHERE sale_id=?",id));
  assertThrows(DataAccessException.class,()->admin().update("DELETE FROM "+P+"counter_sales WHERE sale_id=?",id));
  assertThrows(DataAccessException.class,()->admin().update("UPDATE "+P+"counter_sale_lines SET quantity=1 WHERE sale_id=?",id));

  Map<String,Object> list=sales.list(technician,"HANDED_OVER",LocalDate.now(ZoneOffset.UTC).toString(),"customer",1);
  assertEquals(1,((List<?>)list.get("items")).size());assertEquals("6",map(list.get("totals")).get("quantity"));
  Actor elsewhere=new Actor(k(),cell,k(),HEAD_PHARMACIST);
  assertEquals(List.of(),sales.list(elsewhere,null,null,null,null).get("items"));
  assertEquals("not_found",refused(()->sales.one(elsewhere,id)));
 }

 @Test void aControlledMedicineIsNeverMarkedOrSold(){
  mark(idB);
  UUID open=id(sales.create(technician,k(),sale(idB,"1")),"saleId");
  billing.now(open,CounterSaleBilling.PAID);
  active("PRODUCT_CONTROL",idB,Map.of("controlled",true,"witnessRequired",true,"maxDispenseQuantity","10","unit","AMPOULE"));
  assertEquals("counter_sale_controlled",refused(()->sales.create(technician,k(),sale(idB,"1"))));
  assertEquals("counter_sale_controlled",refused(()->sales.handOver(technician,k(),open)),"also when it became controlled after the sale");
  assertEquals(10,onHand("LOT-B"));
  sales.mark(pharmacist,k(),idB,new CounterSaleService.Mark(false,"It is controlled now"));
  assertEquals("counter_sale_controlled",refused(()->sales.mark(pharmacist,k(),idB,new CounterSaleService.Mark(true,"Needs no prescription"))));
  assertThrows(DataAccessException.class,()->admin().update("INSERT INTO "+P+"counter_sale_marks(mark_id,cell_id,facility_id,product_code,sold,reason,state,second_person_needed,marker_jobs,asked_by,asked_as,command_id) "
   +"VALUES (?,?,?,?,true,'by hand','IN_FORCE',false,'',?,'JOB_PHARMACIST',?)",k(),cell,fac,idB,pharmacist.id(),k()),"the database refuses it too");
 }

 @Test void openSalesHoldStockAndAnUnpaidOneFreesItWhenItsTimeIsOver(){
  mark(idA);
  UUID first=id(sales.create(technician,k(),sale(idA,"10")),"saleId");
  sales.create(technician,k(),sale(idA,"10"));
  assertEquals("counter_sale_stock_missing",refused(()->sales.create(technician,k(),sale(idA,"5"))),"4 are left: the open sales hold 20 of 24");
  timeIsOver(first);
  billing.silent=true;
  sales.list(technician,null,null,null,null);
  assertEquals("WAITING_PAYMENT",sales.one(technician,first).get("state"),"while billing is silent the sale keeps its stock: it may have been paid");
  billing.silent=false;
  assertEquals("WAITING_PAYMENT",body(sales.create(technician,k(),sale(idA,"5"))).get("state"));
  assertEquals("EXPIRED",sales.one(technician,first).get("state"));
  assertEquals(CounterSaleBilling.CANCELLED,billing.bills.get(first).state());
 }

 /** The guard lets nobody move the date, so the test does it with the triggers off. */
 static void timeIsOver(UUID sale){
  admin().execute("SET session_replication_role=replica; UPDATE "+P+"counter_sales SET created_at=created_at-interval '2 days',expires_at=expires_at-interval '2 days' WHERE sale_id='"+sale+"'; SET session_replication_role=DEFAULT");
 }

 @Test void aSaleStaysOpenUntilItsBillIsCancelledAndThenIsNeverHandedOver(){
  mark(idA);
  billing.twoPeople=true;
  UUID id=id(sales.create(technician,k(),sale(idA,"10")),"saleId");
  assertEquals(CounterSaleBilling.NEEDS_SECOND,refused(()->sales.cancel(technician,k(),id,new CounterSaleService.Cancel("The customer left"))));
  assertEquals("WAITING_PAYMENT",sales.one(technician,id).get("state"),"nothing is cancelled yet");
  sales.create(technician,k(),sale(idA,"10"));
  assertEquals("counter_sale_stock_missing",refused(()->sales.create(technician,k(),sale(idA,"5"))),"it still holds its stock");
  timeIsOver(id);
  sales.list(technician,null,null,null,null);
  assertEquals("WAITING_PAYMENT",sales.one(technician,id).get("state"),"never expired while its bill can be paid");
  billing.now(id,CounterSaleBilling.PAID);
  assertEquals("PAID_READY",sales.one(technician,id).get("state"),"paid late: it can be handed over");
  // The cashier's leader gave the money back and the bill is cancelled; the pharmacy has not read it since.
  billing.now(id,CounterSaleBilling.CANCELLED);
  billing.silent=true;
  assertEquals(CounterSaleBilling.UNAVAILABLE,refused(()->sales.handOver(technician,k(),id)),"without an answer nothing leaves the pharmacy");
  billing.silent=false;
  assertEquals("counter_sale_closed",refused(()->sales.handOver(technician,k(),id)));
  assertEquals("CANCELLED",sales.one(technician,id).get("state"));
  assertEquals(24,onHand("LOT-LATE")+onHand("LOT-SOON"));
  assertEquals("WAITING_PAYMENT",body(sales.create(technician,k(),sale(idA,"5"))).get("state"),"its stock is free again");

  // A sale whose bill was cancelled at billing, cancelled here afterwards: it is closed, without a refusal.
  billing.twoPeople=false;
  UUID gone=id(sales.create(technician,k(),sale(idA,"1")),"saleId");
  billing.now(gone,CounterSaleBilling.CANCELLED);
  assertEquals("CANCELLED",body(sales.cancel(technician,k(),gone,new CounterSaleService.Cancel("The customer left"))).get("state"));
 }

 @Test void aLostAnswerIsRepairedAndARefusalHoldsNothing(){
  mark(idA);
  billing.answerLost=true;
  UUID key=k();
  Reply lost=sales.create(technician,key,sale(idA,"2"));
  UUID id=id(lost,"saleId");
  assertEquals(Boolean.FALSE,map(body(lost).get("billing")).get("reached"));assertEquals(Boolean.FALSE,body(lost).get("mayHandOver"));
  billing.answerLost=false;
  assertEquals("INV-1",map(sales.one(technician,id).get("billing")).get("invoiceNumber"));
  assertEquals(1,billing.made,"never a second bill");

  billing.noPrice=List.of(idA);
  UUID noPrice=k();
  Violation refusal=assertThrows(Violation.class,()->sales.create(technician,noPrice,sale(idA,"2")));
  assertEquals("counter_sale_price_missing",refusal.code());assertEquals(List.of(idA),refusal.details());
  assertEquals("counter_sale_price_missing",refused(()->sales.create(technician,noPrice,sale(idA,"2"))),"pressed again: the same answer");
  assertEquals(1,count("counter_sales","state='CANCELLED' AND billing_refusal='counter_sale_price_missing'"));
  billing.noPrice=List.of();

  assertEquals("CANCELLED",body(sales.cancel(technician,k(),id,new CounterSaleService.Cancel("The customer left"))).get("state"));
  UUID paid=id(sales.create(technician,k(),sale(idA,"1")),"saleId");
  billing.now(paid,CounterSaleBilling.PAID);
  assertEquals("counter_sale_paid",refused(()->sales.cancel(technician,k(),paid,new CounterSaleService.Cancel("The customer left"))));
  billing.now(paid,CounterSaleBilling.CANCELLED);
  assertEquals("CANCELLED",sales.one(technician,paid).get("state"),"the cashier gave the money back");
 }

 @Test void oneListIsOneQuestionToBilling(){
  mark(idA);
  List<UUID> ids=new ArrayList<>();
  for(int i=0;i<6;i++)ids.add(id(sales.create(technician,k(),sale(idA,"1")),"saleId"));
  billing.now(ids.getFirst(),CounterSaleBilling.PAID);billing.asked.add(ids.getLast());
  billing.single=0;billing.together=0;
  Map<String,Object> list=sales.list(technician,null,null,null,null);
  assertEquals(1,billing.together);assertEquals(0,billing.single,"never one question for each sale");
  Map<UUID,Map<String,Object>> shown=new HashMap<>();
  for(Object o:(List<?>)list.get("items"))shown.put(UUID.fromString(map(o).get("saleId").toString()),map(o));
  assertEquals("PAID_READY",shown.get(ids.getFirst()).get("state"));
  assertEquals(Boolean.TRUE,shown.get(ids.getLast()).get("cancellationAsked"));assertEquals(Boolean.FALSE,shown.get(ids.getLast()).get("mayCancel"),"asked for already");
  assertEquals(Boolean.FALSE,shown.get(ids.get(1)).get("cancellationAsked"));
  // Sales whose time is over are asked together too, and end.
  timeIsOver(ids.get(1));timeIsOver(ids.get(2));
  billing.single=0;billing.together=0;
  sales.list(technician,null,null,null,null);
  assertEquals(0,billing.single);assertEquals(2,billing.together,"one for the overdue sales, one for the page");
  assertEquals("EXPIRED",sales.one(technician,ids.get(1)).get("state"));assertEquals("EXPIRED",sales.one(technician,ids.get(2)).get("state"));
 }

 @Test void noRefusalOfBillingHoldsStockForEver(){
  mark(idA);
  billing.refusal="invalid_lines";
  assertEquals("invalid_lines",refused(()->sales.create(technician,k(),sale(idA,"10"))));
  assertEquals(1,count("counter_sales","state='CANCELLED' AND billing_refusal='invalid_lines'"),"refused at the first question: no bill, and the sale ends");
  billing.refusal=null;billing.silent=true;
  UUID unheard=id(sales.create(technician,k(),sale(idA,"10")),"saleId");
  billing.silent=false;billing.refusal="invalid_lines";
  assertEquals("WAITING_PAYMENT",sales.one(technician,unheard).get("state"),"after a lost answer there may be a bill");
  timeIsOver(unheard);
  sales.list(technician,null,null,null,null);
  assertEquals("CANCELLED",sales.one(technician,unheard).get("state"));
  billing.refusal=null;
  assertEquals("WAITING_PAYMENT",body(sales.create(technician,k(),sale(idA,"10"))).get("state"));
  assertEquals("WAITING_PAYMENT",body(sales.create(technician,k(),sale(idA,"10"))).get("state"),"all the stock is free again");
 }

 static CounterSaleService.Return back(int line,String quantity){return new CounterSaleService.Return(List.of(new CounterSaleService.ReturnLine(line,quantity)),"The wrong medicine was sold");}
 int onHandAt(String place){
  return admin().queryForObject("SELECT coalesce(sum(on_hand),0) FROM "+P+"stock_balances WHERE cell_id=? AND facility_id=? AND location_code=?",BigDecimal.class,cell,fac,place).intValueExact();
 }
 UUID handedOver(String quantity){
  UUID id=id(sales.create(technician,k(),sale(idA,quantity)),"saleId");
  billing.now(id,CounterSaleBilling.PAID);
  sales.handOver(technician,k(),id);
  return id;
 }

 @Test void whatComesBackGoesToQuarantineAndNeverToTheShelf(){
  mark(idA);
  UUID open=id(sales.create(technician,k(),sale(idA,"1")),"saleId");
  assertEquals("counter_sale_not_handed_over",refused(()->sales.giveBack(technician,k(),open,back(1,"1"))));
  UUID id=handedOver("6");
  int shelf=onHandAt("MAIN");
  assertEquals(Boolean.TRUE,sales.one(technician,id).get("mayReturn"));
  assertEquals("permission_denied",refused(()->sales.giveBack(cashier,k(),id,back(1,"1"))));
  Violation much=assertThrows(Violation.class,()->sales.giveBack(technician,k(),id,back(1,"7")));
  assertEquals("counter_sale_return_too_much",much.code());assertEquals(List.of(idA,"6"),much.details());
  assertEquals("malformed_request",refused(()->sales.giveBack(technician,k(),id,back(2,"1"))),"the sale has one line");
  UUID key=k();
  Map<String,Object> part=body(sales.giveBack(technician,key,id,back(1,"4")));
  sales.giveBack(technician,key,id,back(1,"4"));
  assertEquals("4",map(((List<?>)part.get("lines")).getFirst()).get("returnedQuantity"));assertEquals(Boolean.TRUE,part.get("mayReturn"));
  assertEquals(4,onHandAt("QUARANTINE"),"a button pressed twice is one return");assertEquals(shelf,onHandAt("MAIN"),"the shelf is as it was");
  Map<String,Object> rest=body(sales.giveBack(technician,k(),id,back(1,"2")));
  assertEquals("HANDED_OVER",rest.get("state"));assertEquals(Boolean.FALSE,rest.get("mayReturn"));assertEquals(2,((List<?>)rest.get("returns")).size());
  assertEquals(2,((List<?>)rest.get("batches")).size(),"what was given stays as it was");
  assertEquals(6,onHandAt("QUARANTINE"));
  assertEquals("counter_sale_return_too_much",refused(()->sales.giveBack(technician,k(),id,back(1,"1"))));
  assertEquals(2,count("audit_events","aggregate_type='COUNTER_SALE' AND action='RETURNED' AND aggregate_id=?",id));

  // The database refuses what the service would never write.
  UUID other=handedOver("2");
  String insert="INSERT INTO "+P+"counter_sale_returns(return_id,cell_id,facility_id,sale_id,line_no,quantity,location_code,reason,returned_by,returned_as,command_id,return_jobs,days_allowed) VALUES (?,?,?,?,1,?,?,'by hand',?,?,?,'',1)";
  assertThrows(DataAccessException.class,()->admin().update(insert,k(),cell,fac,other,1,"MAIN",technician.id(),"JOB_PHARMACIST",k()),"not a quarantine place");
  assertThrows(DataAccessException.class,()->admin().update(insert,k(),cell,fac,other,3,"QUARANTINE",technician.id(),"JOB_PHARMACIST",k()),"more than was sold");
  assertThrows(DataAccessException.class,()->admin().update(insert,k(),cell,fac,other,1,"QUARANTINE",technician.id(),"JOB_CASHIER",k()),"a job that is not picked");
  assertThrows(RuntimeException.class,()->admin().update(insert,k(),cell,fac,other,1,"QUARANTINE",technician.id(),"JOB_PHARMACIST",k()),"a return without its stock entry");
  assertThrows(DataAccessException.class,()->admin().update("DELETE FROM "+P+"counter_sale_returns WHERE sale_id=?",id));
 }

 @Test void theHospitalSaysWhoTakesAReturnAndForHowLong(){
  mark(idA);
  UUID late=handedOver("2"),id=handedOver("2");
  admin().execute("SET session_replication_role=replica; UPDATE "+P+"counter_sales SET handed_over_at=handed_over_at-interval '7 days' WHERE sale_id='"+late+"'; SET session_replication_role=DEFAULT");
  assertEquals("counter_sale_return_too_late",refused(()->sales.giveBack(technician,k(),late,back(1,"1"))),"7 days as shipped");
  assertEquals(Boolean.FALSE,sales.one(technician,late).get("mayReturn"));
  active("DISPENSING",CounterSaleService.RETURN_DAYS,Map.of("count",10));
  assertEquals("HANDED_OVER",body(sales.giveBack(technician,k(),late,back(1,"1"))).get("state"));
  active("DISPENSING",CounterSaleService.RETURNERS,Map.of("codes",List.of("JOB_CASHIER")));
  assertEquals("permission_denied",refused(()->sales.giveBack(technician,k(),id,back(1,"1"))));
  assertEquals("HANDED_OVER",body(sales.giveBack(cashier,k(),id,back(1,"1"))).get("state"));
  // Nobody picked again: the jobs that sell.
  active("DISPENSING",CounterSaleService.RETURNERS,Map.of("codes",List.of()));
  assertEquals("permission_denied",refused(()->sales.giveBack(cashier,k(),id,back(1,"1"))));
  active("DISPENSING",CounterSaleService.RETURNS_ON,Map.of("required",false));
  assertEquals("counter_sale_returns_off",refused(()->sales.giveBack(technician,k(),id,back(1,"1"))));
  assertEquals("invalid_configuration",refused(()->config.propose(head,k(),"DISPENSING",new ConfigService.Propose(CounterSaleService.RETURN_DAYS,Map.of("count",366),"synthetic test citation"))));
  assertEquals("invalid_configuration",refused(()->config.propose(head,k(),"DISPENSING",new ConfigService.Propose(CounterSaleService.SELLERS,Map.of("codes",List.of()),"synthetic test citation"))),"somebody sells");
 }

 @Test void theSearchLooksInEverySaleWithoutAccentsAndTheMarksAreReadByCode(){
  mark(idA);
  UUID id=id(sales.create(technician,k(),new CounterSaleService.NewSale("Éva Synthétique","600 000 001",List.of(new CounterSaleService.NewLine(idA,"1",null)))),"saleId");
  sales.create(technician,k(),sale(idA,"1"));
  for(String q:List.of("eva","SYNTHETIQUE Éva","600000001","eva medicine"))
   assertEquals(List.of(id.toString()),((List<?>)sales.list(technician,null,null,q,1).get("items")).stream().map(x->map(x).get("saleId").toString()).toList(),q);
  assertEquals(0,((List<?>)sales.list(technician,null,null,"eva 100%",1).get("items")).size(),"a sign is a sign, not a wildcard");
  List<?> marks=(List<?>)sales.medicines(pharmacist,null,false,idA+","+idB).get("items");
  assertEquals(2,marks.size(),"also the one that is not marked");
  for(Object o:marks)assertEquals(idA.equals(map(o).get("productCode")),map(o).get("sold"));
  assertEquals("malformed_request",refused(()->sales.medicines(pharmacist,null,false,String.join(",",java.util.stream.IntStream.range(0,101).mapToObj(i->"X"+i).toList()))));
 }

 @Test void theSettingsOfTheHospitalDecide(){
  active("DISPENSING",CounterSaleService.MARK_SECOND_PERSON,Map.of("required",true));
  Reply asked=sales.mark(pharmacist,k(),idA,new CounterSaleService.Mark(true,"Needs no prescription"));
  assertEquals(202,asked.status());
  UUID mark=id(asked,"markId");
  assertEquals("counter_sale_not_marked",refused(()->sales.create(technician,k(),sale(idA,"1"))));
  assertEquals("approver_must_be_independent",refused(()->sales.decideMark(pharmacist,k(),mark,new CounterSaleService.MarkDecision(true,null))));
  assertEquals("permission_denied",refused(()->sales.decideMark(technician,k(),mark,new CounterSaleService.MarkDecision(true,null))));
  assertEquals("IN_FORCE",body(sales.decideMark(head,k(),mark,new CounterSaleService.MarkDecision(true,null))).get("state"));

  active("DISPENSING",CounterSaleService.PAY_FIRST,Map.of("required",false));
  UUID id=id(sales.create(technician,k(),sale(idA,"1")),"saleId");
  assertEquals("HANDED_OVER",body(sales.handOver(technician,k(),id)).get("state"),"this hospital hands over before the payment");
  active("DISPENSING",CounterSaleService.NAME_REQUIRED,Map.of("required",true));
  assertEquals("counter_sale_name_required",refused(()->sales.create(technician,k(),new CounterSaleService.NewSale(null,null,List.of(new CounterSaleService.NewLine(idA,"1",null))))));
  active("DISPENSING",CounterSaleService.SELLERS,Map.of("codes",List.of("JOB_CASHIER")));
  assertEquals("permission_denied",refused(()->sales.create(technician,k(),sale(idA,"1"))));
  assertEquals("WAITING_PAYMENT",body(sales.create(cashier,k(),sale(idA,"1"))).get("state"));
  active("DISPENSING",CounterSaleService.ON,Map.of("required",false));
  assertEquals("counter_sales_off",refused(()->sales.create(cashier,k(),sale(idA,"1"))));
  assertEquals("invalid_configuration",refused(()->config.propose(head,k(),"DISPENSING",new ConfigService.Propose(CounterSaleService.MAX_QUANTITY,Map.of("count",0),"synthetic test citation"))));
 }
}
