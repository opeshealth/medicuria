package org.medicuria.operations.billing;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.domain.OperationWorkflow;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/**
 * The price list at the size of a real hospital (1,800 lines) on real PostgreSQL, as the restricted runtime role with FORCE row-level security:
 * every line is reachable, the search ignores accents, the counts are right and nothing is cut. Synthetic codes and prices only.
 */
final class PriceListPgTest {
 private static final int LINES=1800;
 private static DriverManagerDataSource ds(String url,String user,String pw){return new DriverManagerDataSource(System.getenv(url),System.getenv(user),System.getenv(pw));}
 private final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),maker=UUID.randomUUID();

 private record Fx(JdbcTemplate admin,BillingConfigService config,PriceListService prices){}
 private Fx fx(){
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
  var runtime=ds("MEDICURIA_OPS_TEST_JDBC_URL","MEDICURIA_OPS_TEST_DB_USER","MEDICURIA_OPS_TEST_DB_PASSWORD");
  var core=new BillingCore(new JdbcTemplate(runtime),JsonMapper.builder().build(),new DataSourceTransactionManager(runtime),"medicuria_operations_runtime");
  return new Fx(new JdbcTemplate(ds("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL","MEDICURIA_OPS_TEST_ADMIN_USER","MEDICURIA_OPS_TEST_ADMIN_PASSWORD")),new BillingConfigService(core),new PriceListService(core));
 }
 private OperationWorkflow.Actor actor(UUID id,UUID fac,String... p){return new OperationWorkflow.Actor(id,cell,fac,Set.of(p));}
 private OperationWorkflow.Actor reader(){return actor(UUID.randomUUID(),facility,"m19:read");}
 private BillingCore.Cmd cmd(OperationWorkflow.Actor a){return new BillingCore.Cmd(a,UUID.randomUUID());}
 private static Map<String,Object> m(Object... kv){Map<String,Object> r=new LinkedHashMap<>();for(int i=0;i<kv.length;i+=2)r.put((String)kv[i],kv[i+1]);return r;}

 private void add(Fx f,String kind,Map<String,Object> body){
  var made=f.config().create(cmd(actor(maker,facility,"m19:config")),kind,body);
  f.config().approve(cmd(actor(UUID.randomUUID(),facility,"m19:config_approve")),kind,(String)made.get("key"));
 }
 private void item(Fx f,Map<String,Object> code,long price){
  code.put("currency","XTS");code.put("revenueAccountCode","A_REV");add(f,"charge-codes",code);
  add(f,"tariff-prices",m("chargeCode",code.get("code"),"currency","XTS","unitPriceMinor",price,"effectiveFrom",Instant.now().minus(1,ChronoUnit.DAYS).toString(),"basisRef","TEST-TARIFF"));
 }
 private void ground(Fx f){
  add(f,"currencies",m("code","XTS","minorDigits",0));
  add(f,"ledger-accounts",m("code","A_REV","name","Test income","accountType","REVENUE","normalSide","CREDIT"));
 }
 /** 1,800 numbered lines, written straight to the tables by the test's administrator: two commands a line would only slow the test down. */
 private void fill(Fx f){
  UUID second=UUID.randomUUID();
  f.admin().update("INSERT INTO medicuria_operations.m19_charge_codes(cell_id,facility_id,code,description,currency,revenue_account_code,created_by) SELECT ?,?,'PRO-'||(1000+n),'Test procedure '||n,'XTS','A_REV',? FROM generate_series(1,?) n",cell,facility,maker,LINES);
  f.admin().update("UPDATE medicuria_operations.m19_charge_codes SET status='ACTIVE',approved_by=?,approved_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND status='DRAFT'",second,cell,facility);
  f.admin().update("INSERT INTO medicuria_operations.m19_tariff_prices(cell_id,facility_id,price_id,charge_code,currency,unit_price_minor,effective_from,basis_ref,created_by) SELECT ?,?,gen_random_uuid(),'PRO-'||(1000+n),'XTS',100*(n%7+1),clock_timestamp()-interval '1 day','TEST-TARIFF',? FROM generate_series(1,?) n",cell,facility,maker,LINES);
  f.admin().update("UPDATE medicuria_operations.m19_tariff_prices SET status='ACTIVE',approved_by=?,approved_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND status='DRAFT'",second,cell,facility);
 }
 private static PriceListService.Query q(String q,String group,String status,String sort,String dir,int limit,String after){return new PriceListService.Query(q,group,status,null,null,null,false,sort,dir,limit,after);}
 @SuppressWarnings("unchecked") private static List<Map<String,Object>> items(Map<String,Object> page){return (List<Map<String,Object>>)page.get("items");}
 private static List<Object> codes(Map<String,Object> page){return items(page).stream().map(x->x.get("chargeCode")).toList();}
 @SuppressWarnings("unchecked") private static Map<String,Long> counts(Map<String,Object> page,String of){return ((Map<String,Map<String,Long>>)page.get("counts")).get(of);}
 private static void refused(String code,int status,org.junit.jupiter.api.function.Executable e){var x=assertThrows(BillingException.class,e);assertEquals(code,x.getMessage());assertEquals(status,x.status());}

 @Test void everyLineOfALongListIsReachedInEveryOrderAndTheWholeListsAreNotCut(){
  Fx f=fx();ground(f);fill(f);var a=reader();
  for(String sort:List.of("code","name","price","state"))for(String dir:List.of("asc","desc")){
   Set<Object> seen=new HashSet<>();String after=null;int pages=0;List<Long> amounts=new ArrayList<>();
   do{
    var page=f.prices().page(a,q(null,null,null,sort,dir,200,after));
    assertEquals((long)LINES,page.get("total"));
    for(var x:items(page)){assertTrue(seen.add(x.get("priceId")),"a line came twice in order "+sort+" "+dir);amounts.add((Long)x.get("unitPriceMinor"));}
    after=(String)page.get("nextCursor");assertEquals(after!=null,page.get("hasMore"));pages++;
   }while(after!=null&&pages<50);
   assertEquals(LINES,seen.size());assertEquals(9,pages);
   if(sort.equals("price")){var sorted=new ArrayList<>(amounts);sorted.sort(dir.equals("asc")?Comparator.naturalOrder():Comparator.reverseOrder());assertEquals(sorted,amounts);}
  }
  assertEquals(LINES,f.config().list(a,"charge-codes").size());
  assertEquals(LINES,f.config().list(a,"tariff-prices").size());
  assertEquals(LINES,f.config().tariffPrices(a).size());
  var last=f.prices().page(a,q("procedure 1800",null,null,null,null,12,null));
  assertEquals(List.of("PRO-1800","PRO-2800"),codes(last));   // the number is looked for in the code and in the name
 }

 @Test void thePharmacyReadsMedicinePricesInForceAndNothingElseOfBilling(){
  Fx f=fx();ground(f);
  item(f,m("code","MED-101","description","Medicine one"),1500);add(f,"service-tariffs",m("sourceKind","DISPENSE","sourceCode","PROD-1","chargeCode","MED-101"));
  item(f,m("code","LAB-101","description","A test"),700);add(f,"service-tariffs",m("sourceKind","LAB_TEST","sourceCode","TEST-1","chargeCode","LAB-101"));
  // a proposed price is not a price yet
  f.config().create(cmd(actor(maker,facility,"m19:config")),"tariff-prices",m("chargeCode","MED-101","currency","XTS","unitPriceMinor",1900,"effectiveFrom",Instant.now().plus(5,ChronoUnit.DAYS).toString(),"basisRef","TEST-TARIFF"));
  var pharmacy=actor(UUID.randomUUID(),facility,"m19:medicine_price_read");
  for(var a:List.of(pharmacy,reader())){
   var rows=f.config().medicinePrices(a);assertEquals(1,rows.size());var one=rows.getFirst();
   // The currency carries the hospital's own name for it, because this job may not read the billing settings. Nothing else of billing.
   assertEquals(Set.of("productCode","amountMinor","currency","chargeCode","currencyNameEn","currencyNameFr"),one.keySet());
   assertEquals("XTS",one.get("currencyNameEn"));assertEquals("XTS",one.get("currencyNameFr"));
   assertEquals("PROD-1",one.get("productCode"));assertEquals(1500L,((Number)one.get("amountMinor")).longValue());assertEquals("XTS",String.valueOf(one.get("currency")).trim());
  }
  assertTrue(f.config().medicinePrices(actor(UUID.randomUUID(),UUID.randomUUID(),"m19:medicine_price_read")).isEmpty(),"another facility sees nothing");
  // the narrow grant opens no other read, and the laboratory's grant does not open this one
  assertThrows(RuntimeException.class,()->f.config().labTestPrices(pharmacy));assertThrows(RuntimeException.class,()->f.config().tariffPrices(pharmacy));
  assertThrows(RuntimeException.class,()->f.prices().page(pharmacy,q(null,null,null,null,null,12,null)));
  for(String other:List.of("m19:lab_price_read","m22:read"))assertThrows(RuntimeException.class,()->f.config().medicinePrices(actor(UUID.randomUUID(),facility,other)),other);
 }

 @Test void theSearchFindsCodeFrenchAndEnglishNamesWithoutAccentsAndNeverReadsAWildcard(){
  Fx f=fx();ground(f);var a=reader();
  item(f,m("code","IMA-101","description","Abdominal ultrasound","descriptionFr","\u00C9chographie de l\u2019abdomen","category","IMAGING","unit","EACH"),15000);
  item(f,m("code","THE-101","description","C\u0153lioscopie op\u00E9ratoire"),90000);
  item(f,m("code","X100","description","Test 50% share"),500);
  for(String words:List.of("echographie","\u00C9CHOGRAPHIE","abdomen echo","l'abdomen","ultrasound","ima-101"))
   assertEquals(List.of("IMA-101"),codes(f.prices().page(a,q(words,null,null,null,null,12,null))),words);
  assertEquals(List.of("THE-101"),codes(f.prices().page(a,q("coelioscopie operatoire",null,null,null,null,12,null))));
  assertEquals(List.of("X100"),codes(f.prices().page(a,q("50%",null,null,null,null,12,null))));
  assertEquals(0L,f.prices().page(a,q("%_%",null,null,null,null,12,null)).get("total"));
  assertEquals(1L,f.prices().configPage(a,"charge-codes","ECHOGRAPHIE","ACTIVE",12,null).get("total"));
 }

 @Test void theGroupComesFromTheRecordThenTheServiceThenTheCodeAndTheCountsFollowTheFilters(){
  Fx f=fx();ground(f);var a=reader();
  item(f,m("code","LAB-101","description","Recorded as imaging","category","IMAGING"),100);
  item(f,m("code","B1","description","Bed day"),200);add(f,"service-tariffs",m("sourceKind","BED","sourceCode","WARD-A","chargeCode","B1"));
  item(f,m("code","MAT-101","description","Delivery"),300);item(f,m("code","ZZZ","description","Certificate"),400);
  f.config().create(cmd(actor(maker,facility,"m19:config")),"tariff-prices",m("chargeCode","ZZZ","currency","XTS","unitPriceMinor",450,"effectiveFrom",Instant.now().plus(5,ChronoUnit.DAYS).toString(),"basisRef","TEST-TARIFF"));
  var all=f.prices().page(a,q(null,null,null,null,null,50,null));
  assertEquals(Map.of("IMAGING",1L,"WARD",1L,"MATERNITY",1L,"OTHER",2L),counts(all,"byGroup"));assertEquals(Map.of("ACTIVE",4L,"DRAFT",1L),counts(all,"byState"));
  assertEquals("PER_DAY",items(f.prices().page(a,q(null,"WARD",null,null,null,50,null))).getFirst().get("unit"));
  var other=f.prices().page(a,q(null,"OTHER","DRAFT",null,null,50,null));
  assertEquals(1L,other.get("total"));assertEquals(Map.of("ACTIVE",1L,"DRAFT",1L),counts(other,"byState"));
  // what can be charged now leaves the proposed price out; a service kind keeps its own items and names its services
  assertEquals(4L,f.prices().page(a,new PriceListService.Query(null,null,null,null,null,"XTS",true,null,null,50,null)).get("total"));
  var beds=items(f.prices().page(a,new PriceListService.Query(null,null,null,null,"BED",null,false,null,null,50,null)));
  assertEquals(List.of("WARD-A"),beds.getFirst().get("sourceCodes"));assertEquals(1,beds.size());
  assertEquals("Bed day",items(f.prices().configPage(a,"service-tariffs",null,null,50,null)).getFirst().get("charge_description"));
  assertEquals(1L,f.prices().configPage(a,"tariff-prices",null,"DRAFT",1,null).get("total"));
 }

 @Test void aNewItemGetsTheNextCodeItsUsualAccountAndIsNotCreatedTwice(){
  Fx f=fx();ground(f);var a=reader();
  assertEquals("LAB-100",f.prices().newItem(a,"LABORATORY",null).get("nextCode"));
  assertEquals("A_REV",f.prices().newItem(a,"LABORATORY",null).get("revenueAccountCode"),"the only income account there is");
  item(f,m("code","LAB-141","description","Full blood count","descriptionFr","Num\u00E9ration","category","LABORATORY","unit","EACH"),2500);
  var next=f.prices().newItem(a,"LABORATORY","numeration");
  assertEquals("LAB-142",next.get("nextCode"));
  assertEquals("LAB-141",((Map<?,?>)next.get("sameName")).get("chargeCode"));assertEquals(true,((Map<?,?>)next.get("sameName")).get("hasPrice"));
  assertNull(f.prices().newItem(a,"LABORATORY","Urea").get("sameName"));
  add(f,"ledger-accounts",m("code","A_REV2","name","Second income","accountType","REVENUE","normalSide","CREDIT"));
  assertNull(f.prices().newItem(a,"THEATRE",null).get("revenueAccountCode"),"two accounts and none used yet: the person chooses");
  // the new fields are checked by the service and by the database, and an approved code keeps them
  refused("invalid_category",400,()->f.config().create(cmd(actor(maker,facility,"m19:config")),"charge-codes",m("code","Q1","description","x","currency","XTS","revenueAccountCode","A_REV","category","SURGERY")));
  assertThrows(DataAccessException.class,()->f.admin().update("UPDATE medicuria_operations.m19_charge_codes SET description_fr='Autre' WHERE cell_id=? AND facility_id=? AND code='LAB-141'",cell,facility));
 }

 @Test void anotherFacilityAPersonWithoutTheRightAndABadCursorAreRefused(){
  Fx f=fx();ground(f);item(f,m("code","LAB-101","description","Mine"),100);
  var other=actor(UUID.randomUUID(),UUID.randomUUID(),"m19:read");
  assertEquals(0L,f.prices().page(other,q(null,null,null,null,null,50,null)).get("total"));
  assertEquals(0L,f.prices().configPage(other,"charge-codes",null,null,50,null).get("total"));
  assertNull(f.prices().newItem(other,"LABORATORY","Mine").get("sameName"));
  String mine=String.valueOf(items(f.prices().page(reader(),q(null,null,null,null,null,50,null))).getFirst().get("priceId"));
  refused("invalid_cursor",400,()->f.prices().page(other,q(null,null,null,null,null,50,mine)));
  refused("invalid_cursor",400,()->f.prices().page(reader(),q(null,null,null,null,null,50,"x")));
  refused("invalid_cursor",400,()->f.prices().configPage(reader(),"charge-codes",null,null,50,"NOPE"));
  refused("invalid_limit",400,()->f.prices().page(reader(),q(null,null,null,null,null,201,null)));
  refused("invalid_group",400,()->f.prices().page(reader(),q(null,"SURGERY",null,null,null,50,null)));
  var none=actor(UUID.randomUUID(),facility,"m19:config_read");
  assertThrows(RuntimeException.class,()->f.prices().page(none,q(null,null,null,null,null,50,null)));
  assertThrows(RuntimeException.class,()->f.prices().configPage(none,"charge-codes",null,null,50,null));
  assertEquals(Set.of("LAB-101"),f.config().tariffPrices(none).stream().map(x->x.get("chargeCode")).collect(Collectors.toSet()));
 }

 /** V1890: the words of an item in use change only by a proposal that another person approves; the read then gives the French name. */
 @Test void theWordsOfAnItemInUseAreChangedByTwoPeople(){
  Fx f=fx();ground(f);item(f,m("code","LAB-201","description","Blood count"),100);
  var proposer=actor(maker,facility,"m19:config","m19:config_approve");
  var words=m("description","Full blood count","descriptionFr","Num\u00e9ration formule sanguine","category","LABORATORY","unit","EACH");
  // a job without the right is refused, and nothing waits
  assertThrows(RuntimeException.class,()->f.config().proposeItemChange(cmd(reader()),"LAB-201",words));
  refused("not_found",404,()->f.config().proposeItemChange(cmd(proposer),"LAB-999",words));
  refused("invalid_category",400,()->f.config().proposeItemChange(cmd(proposer),"LAB-201",m("description","x","category","SURGERY")));
  assertTrue(f.config().itemChanges(reader()).isEmpty());
  // a repeated request makes no double
  var once=cmd(proposer);
  var first=f.config().proposeItemChange(once,"LAB-201",words);
  assertEquals(first,f.config().proposeItemChange(once,"LAB-201",words));
  assertEquals(1,f.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_charge_code_changes WHERE cell_id=? AND facility_id=?",Integer.class,cell,facility));
  refused("item_change_waiting",409,()->f.config().proposeItemChange(cmd(proposer),"LAB-201",m("description","Other words")));
  UUID id=UUID.fromString((String)first.get("changeId"));
  // nothing changed yet; the change waits, with the words in use
  var waits=f.config().itemChanges(reader());
  assertEquals(1,waits.size());assertEquals("Blood count",waits.getFirst().get("currentDescription"));assertEquals("Full blood count",waits.getFirst().get("description"));
  assertNull(items(f.prices().page(reader(),q("LAB-201",null,null,null,null,50,null))).getFirst().get("descriptionFr"));
  // another facility does not see it and cannot decide it
  assertTrue(f.config().itemChanges(actor(UUID.randomUUID(),UUID.randomUUID(),"m19:read")).isEmpty());
  refused("not_found",404,()->f.config().decideItemChange(cmd(actor(UUID.randomUUID(),UUID.randomUUID(),"m19:config_approve")),id,m("decision","APPROVE")));
  // the proposer cannot approve the own change: the service refuses, and so does the database
  refused("maker_checker_violation",403,()->f.config().decideItemChange(cmd(proposer),id,m("decision","APPROVE")));
  assertThrows(DataAccessException.class,()->f.admin().update("UPDATE medicuria_operations.m19_charge_code_changes SET status='APPROVED',decided_by=created_by,decided_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND change_id=?",cell,facility,id));
  assertThrows(RuntimeException.class,()->f.config().decideItemChange(cmd(reader()),id,m("decision","APPROVE")));
  refused("reason_required",400,()->f.config().decideItemChange(cmd(actor(UUID.randomUUID(),facility,"m19:config_approve")),id,m("decision","REFUSE")));
  // a second person approves, once; the item takes the words and the read gives the French name
  var second=cmd(actor(UUID.randomUUID(),facility,"m19:price_approve"));
  var done=f.config().decideItemChange(second,id,m("decision","APPROVE"));
  assertEquals("APPROVED",done.get("status"));assertEquals(done,f.config().decideItemChange(second,id,m("decision","APPROVE")));
  refused("invalid_state",409,()->f.config().decideItemChange(cmd(actor(UUID.randomUUID(),facility,"m19:config_approve")),id,m("decision","APPROVE")));
  var line=items(f.prices().page(reader(),q("LAB-201",null,null,null,null,50,null))).getFirst();
  assertEquals("Full blood count",line.get("description"));assertEquals("Num\u00e9ration formule sanguine",line.get("descriptionFr"));assertEquals("EACH",line.get("unit"));
  assertTrue(f.config().itemChanges(reader()).isEmpty());
  assertEquals(2,f.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_audit_events WHERE cell_id=? AND facility_id=? AND entity_type='CONFIG_m19_charge_code_changes' AND entity_id=?",Integer.class,cell,facility,id));
  // a decided change is closed, and the item is frozen again for anything no approved change says
  assertThrows(DataAccessException.class,()->f.admin().update("UPDATE medicuria_operations.m19_charge_code_changes SET description='Late' WHERE cell_id=? AND facility_id=? AND change_id=?",cell,facility,id));
  assertThrows(DataAccessException.class,()->f.admin().update("UPDATE medicuria_operations.m19_charge_codes SET description='Late' WHERE cell_id=? AND facility_id=? AND code='LAB-201'",cell,facility));
  refused("nothing_changed",409,()->f.config().proposeItemChange(cmd(proposer),"LAB-201",words));
  // a refused change leaves the item as it was
  var again=f.config().proposeItemChange(cmd(proposer),"LAB-201",m("description","Wrong name"));
  f.config().decideItemChange(cmd(actor(UUID.randomUUID(),facility,"m19:config_approve")),UUID.fromString((String)again.get("changeId")),m("decision","REFUSE","reason","Not our wording"));
  assertEquals("Full blood count",items(f.prices().page(reader(),q("LAB-201",null,null,null,null,50,null))).getFirst().get("description"));
 }
}
