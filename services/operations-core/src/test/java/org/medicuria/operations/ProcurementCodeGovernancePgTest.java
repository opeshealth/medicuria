package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;

import java.sql.*;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * M21 governed code references (V045) on real PostgreSQL with the restricted NOBYPASSRLS runtime role. Codes used here
 * (SYN-*) are meaningless synthetic test values, not a vocabulary.
 */
final class ProcurementCodeGovernancePgTest {
 private final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID();
 private final UUID officer=UUID.randomUUID(),approver=UUID.randomUUID(),maker=UUID.randomUUID(),checker=UUID.randomUUID();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private final DataSource ds=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),
  System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
 private JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private OperationsStore store(){
  return new OperationsStore(new JdbcTemplate(ds),JsonMapper.builder().build(),
   new DataSourceTransactionManager(ds),"medicuria_operations_runtime");
 }
 private ProcurementCodeService codes(){return new ProcurementCodeService(store(),new JdbcTemplate(ds));}
 private OperationWorkflow.Actor actor(UUID id,UUID c,UUID f,String...perms){return new OperationWorkflow.Actor(id,c,f,Set.of(perms));}
 private OperationWorkflow.Actor officer(){return actor(officer,cell,facility,"m21:create","m21:submit","m21:order","m21:read");}
 private OperationWorkflow.Actor approver(){return actor(approver,cell,facility,"m21:qualify","m21:approve","m21:read");}
 private OperationWorkflow.Actor maker(){return actor(maker,cell,facility,"m21:configure","m21:read");}
 private OperationWorkflow.Actor checker(){return actor(checker,cell,facility,"m21:configure","m21:read");}
 private static ProcurementCodeService.ProposalRequest on(String code){return new ProcurementCodeService.ProposalRequest(code,true,"Synthetic","Synthétique","Synthetic reason",UUID.randomUUID());}
 private static ProcurementCodeService.ProposalRequest off(String code){return new ProcurementCodeService.ProposalRequest(code,false,null,null,"Synthetic retire",UUID.randomUUID());}
 private static ProcurementCodeService.ActivationRequest go(){return new ProcurementCodeService.ActivationRequest("Synthetic activation",UUID.randomUUID());}
 private void active(String set,String code,int version){codes().propose(maker(),set,on(code));codes().activate(checker(),set,code,version,go());}
 private static void denied(String code,Runnable r){assertEquals(code,assertThrows(WorkflowViolation.class,r::run).getMessage());}
 private static Map<String,Object> data(Object...kv){Map<String,Object> m=new LinkedHashMap<>();for(int i=0;i<kv.length;i+=2)m.put((String)kv[i],kv[i+1]);return m;}
 private OperationWorkflow.Item create(OperationsStore s,String type,OperationWorkflow.Actor a,Map<String,Object> f){return s.create(a,"M21",new OperationsApi.NewItem(type,f,UUID.randomUUID()));}
 private OperationWorkflow.Item next(OperationsStore s,OperationWorkflow.Item i,String action,OperationWorkflow.Actor a,Map<String,Object> f){
  return s.transition(a,"M21",i.id(),new OperationsApi.TransitionItem(action,i.version(),f,UUID.randomUUID()));}
 private OperationWorkflow.Item supplier(OperationsStore s){
  String q="QUAL-"+UUID.randomUUID().toString().substring(0,8);
  var sup=create(s,"SUPPLIER",officer(),data("title","Synthetic supplier","registrationRef","RC-1","taxRef","NIU-1","qualificationRef",q));
  admin().update("INSERT INTO medicuria_operations.external_evidence (evidence_id,cell_id,facility_id,item_id,for_action,expected_version,evidence_kind,external_ref,issuer_ref,"+
   "approver_id,valid_from,valid_until,digest_sha256) VALUES(?,?,?,?,?,?,?,?,?,?,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '1 hour',repeat('c',64))",
   UUID.randomUUID(),cell,facility,sup.id(),"QUALIFY",1L,"supplier_qualified",q,"external-protocol-synthetic",approver);
  return next(s,sup,"QUALIFY",approver(),Map.of());
 }
 private OperationWorkflow.Item draft(OperationsStore s,UUID sup,String centre,Object...codes){
  var f=data("title","Synthetic purchase","supplierRef",sup.toString(),"amountMinor",1000,"currency","XAF","costCentre",centre);
  f.putAll(data(codes));
  var r=create(s,"REQUISITION",officer(),f);
  new ProcurementService(s,new JdbcTemplate(ds)).recordLines(officer(),r.id(),new ProcurementService.LinesRequest(List.of(new ProcurementService.LineInput(1,"Item",10,100)),UUID.randomUUID()));
  return r;
 }
 private String budget(){String c="CC-"+UUID.randomUUID().toString().substring(0,8);
  admin().update("INSERT INTO medicuria_operations.procurement_budgets (cell_id,facility_id,cost_centre,currency,limit_minor) VALUES(?,?,?,?,?)",cell,facility,c,"XAF",1_000_000L);return c;}
 private Connection runtime(UUID c,UUID f) throws SQLException{
  Connection k=DriverManager.getConnection(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
  if(c!=null)try(PreparedStatement p=k.prepareStatement("SELECT set_config('medicuria.cell',?,false),set_config('medicuria.facility',?,false)")){p.setString(1,c.toString());p.setString(2,f.toString());p.execute();}
  return k;
 }
 private static String state(Connection k,String sql,Object...args){
  try(PreparedStatement p=k.prepareStatement(sql)){for(int i=0;i<args.length;i++)p.setObject(i+1,args[i]);p.execute();return "ok";}
  catch(SQLException e){return e.getSQLState();}
 }
 @SuppressWarnings("unchecked") private static List<Map<String,Object>> sets(Map<String,Object> v){return (List<Map<String,Object>>)v.get("sets");}
 @SuppressWarnings("unchecked") private static List<Map<String,Object>> rows(Map<String,Object> v,String k){return (List<Map<String,Object>>)v.get(k);}
 private long count(String table){return admin().queryForObject("SELECT count(*) FROM medicuria_operations."+table+" WHERE cell_id=? AND facility_id=?",Long.class,cell,facility);}
 private static final String INSERT_ACTIVATION="INSERT INTO medicuria_operations.procurement_code_activations (proposal_id,cell_id,facility_id,code_set,code,version,activated_by,reason) VALUES (?,?,?,?,?,?,?,'x')";

 @Test void setsShipEmptyForceRlsAndRuntimeRoleIsRestricted(){
  ready();
  assertEquals(0L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.procurement_code_proposals p WHERE p.reason NOT LIKE 'Synthetic%' AND p.reason<>'x'",Long.class),"no shipped rows");
  var v=codes().view(maker());
  assertEquals(List.of("URGENCY","DEPARTMENT","DELIVERY_NEED","PAYMENT_TERMS"),sets(v).stream().map(s->s.get("codeSet")).toList());
  sets(v).forEach(s->{assertEquals(false,s.get("configured"));assertTrue(((List<?>)s.get("active")).isEmpty());});
  for(String t:List.of("procurement_code_proposals","procurement_code_activations","procurement_code_audit"))
   assertEquals(Boolean.TRUE,admin().queryForObject("SELECT relrowsecurity AND relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_operations' AND c.relname=?",Boolean.class,t));
  assertEquals(Boolean.FALSE,admin().queryForObject("SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname='medicuria_operations_runtime'",Boolean.class));
  assertEquals(0L,admin().queryForObject("SELECT count(*) FROM pg_class c JOIN pg_roles r ON r.oid=c.relowner WHERE r.rolname='medicuria_operations_runtime' AND c.relname LIKE 'procurement_code%'",Long.class));
 }

 @Test void makerCheckerHoldsInServiceAndDirectSqlWithAuditAndImmutability() throws Exception{
  ready();var g=codes();
  g.propose(maker(),"URGENCY",on("SYN-A"));
  assertTrue(rows(g.view(maker()),"sets").getFirst().get("active") instanceof List<?> l&&l.isEmpty(),"a proposal changes nothing in force");
  denied("maker_checker_denied",()->g.activate(maker(),"URGENCY","SYN-A",1,go()));
  UUID id=admin().queryForObject("SELECT proposal_id FROM medicuria_operations.procurement_code_proposals WHERE cell_id=? AND facility_id=?",UUID.class,cell,facility);
  try(Connection k=runtime(cell,facility)){
   assertEquals("23514",state(k,INSERT_ACTIVATION,id,cell,facility,"URGENCY","SYN-A",1,maker),"proposer refused by the trigger");
   assertEquals("23514",state(k,INSERT_ACTIVATION,id,cell,facility,"URGENCY","SYN-OTHER",1,checker),"activation must match its proposal");
  }
  g.activate(checker(),"URGENCY","SYN-A",1,go());
  assertEquals("SYN-A",((List<Map<String,Object>>)sets(g.view(maker())).getFirst().get("active")).getFirst().get("code"));
  assertEquals(2L,count("procurement_code_audit"));
  try(Connection k=runtime(cell,facility)){
   for(String t:List.of("procurement_code_proposals","procurement_code_activations","procurement_code_audit")){
    assertEquals("42501",state(k,"UPDATE medicuria_operations."+t+" SET reason='x'"));
    assertEquals("42501",state(k,"DELETE FROM medicuria_operations."+t));
   }
  }
  for(String t:List.of("procurement_code_proposals","procurement_code_activations","procurement_code_audit"))
   assertThrows(org.springframework.dao.DataAccessException.class,()->admin().update("DELETE FROM medicuria_operations."+t+" WHERE cell_id=?",cell),"owner stopped too");
  g.propose(maker(),"URGENCY",off("SYN-A"));
  g.propose(maker(),"URGENCY",on("SYN-A"));
  g.activate(checker(),"URGENCY","SYN-A",3,go());
  denied("code_version_superseded",()->g.activate(checker(),"URGENCY","SYN-A",2,go()));
 }

 @Test void validationReplayAndRetirement(){
  ready();var g=codes();
  denied("not_found",()->g.propose(maker(),"NOT_A_SET",on("SYN-A")));
  for(String bad:List.of("..","a/b","a b",".hidden"))denied("invalid_code_proposal",()->g.propose(maker(),"URGENCY",on(bad)));
  denied("invalid_code_proposal",()->g.propose(maker(),"URGENCY",new ProcurementCodeService.ProposalRequest("SYN-A",true,null,"x","r",null)));
  denied("code_not_active",()->g.propose(maker(),"URGENCY",off("SYN-NEVER")));
  g.propose(maker(),"URGENCY",on("SYN-A"));g.propose(maker(),"URGENCY",on("SYN-A"));
  assertEquals(1L,count("procurement_code_proposals"),"replay adds nothing");
  g.activate(checker(),"URGENCY","SYN-A",1,go());g.activate(checker(),"URGENCY","SYN-A",1,go());
  assertEquals(1L,count("procurement_code_activations"),"replay adds nothing");
  var other=actor(UUID.randomUUID(),cell,facility,"m21:configure","m21:read");
  denied("code_already_activated",()->codes().activate(other,"URGENCY","SYN-A",1,go()));
  denied("not_found",()->g.activate(checker(),"URGENCY","SYN-A",9,go()));
  g.propose(maker(),"URGENCY",off("SYN-A"));g.activate(checker(),"URGENCY","SYN-A",2,go());
  assertTrue(((List<?>)sets(g.view(maker())).getFirst().get("active")).isEmpty(),"highest activated version retires the code");
 }

 @Test void wrongRoleAndCrossFacilityAreRefused() throws Exception{
  ready();var g=codes();
  var clerk=actor(UUID.randomUUID(),cell,facility,"m21:read");
  assertThrows(WorkflowViolation.class,()->g.propose(clerk,"URGENCY",on("SYN-A")));
  assertThrows(WorkflowViolation.class,()->g.view(actor(UUID.randomUUID(),cell,facility,"m22:read")));
  active("URGENCY","SYN-A",1);
  assertThrows(WorkflowViolation.class,()->g.activate(clerk,"URGENCY","SYN-A",1,go()));
  UUID otherFacility=UUID.randomUUID();
  var foreign=actor(UUID.randomUUID(),cell,otherFacility,"m21:configure","m21:read");
  assertTrue(rows(g.view(foreign),"versions").isEmpty());
  denied("not_found",()->g.activate(foreign,"URGENCY","SYN-A",1,go()));
  try(Connection k=runtime(null,null)){
   try(ResultSet r=k.createStatement().executeQuery("SELECT count(*) FROM medicuria_operations.procurement_code_proposals")){r.next();assertEquals(0,r.getInt(1),"no scope, no rows");}
  }
  try(Connection k=runtime(cell,otherFacility)){
   assertEquals("42501",state(k,"INSERT INTO medicuria_operations.procurement_code_proposals (proposal_id,cell_id,facility_id,code_set,code,version,active,label_en,label_fr,reason,proposed_by) VALUES (?,?,?,'URGENCY','SYN-X',1,true,'a','b','x',?)",
    UUID.randomUUID(),cell,facility,maker),"forged scope refused by RLS");
  }
 }

 @Test void referencesFailClosedAtSubmitAndOrderAndStayOptionalWhileEmpty(){
  ready();var s=store();var sup=supplier(s).id();
  // empty sets: no code needed, and any referenced code is refused
  var plain=next(s,next(s,draft(s,sup,budget()),"SUBMIT",officer(),Map.of()),"APPROVE",approver(),Map.of());
  var ordered=next(s,plain,"ORDER",officer(),data("purchaseRef","PO-"+UUID.randomUUID()));
  assertEquals("ORDERED",ordered.status());
  var bogus=draft(s,sup,budget(),"urgencyCode","SYN-A");
  denied("code_not_active",()->next(s,bogus,"SUBMIT",officer(),Map.of()));
  // proposed but not activated is not active
  codes().propose(maker(),"URGENCY",on("SYN-A"));
  denied("code_not_active",()->next(s,bogus,"SUBMIT",officer(),Map.of()));
  codes().activate(checker(),"URGENCY","SYN-A",1,go());
  active("PAYMENT_TERMS","SYN-P",1);
  // configured: the field becomes required at its gate
  var missing=draft(s,sup,budget());
  denied("governed_code_required",()->next(s,missing,"SUBMIT",officer(),Map.of()));
  String cc=budget();
  var good=next(s,next(s,draft(s,sup,cc,"urgencyCode","SYN-A"),"SUBMIT",officer(),Map.of()),"APPROVE",approver(),Map.of());
  denied("governed_code_required",()->next(s,good,"ORDER",officer(),data("purchaseRef","PO-X")));
  denied("code_not_active",()->next(s,good,"ORDER",officer(),data("purchaseRef","PO-X","paymentTermsCode","SYN-NOPE")));
  assertEquals(0L,admin().queryForObject("SELECT committed_minor FROM medicuria_operations.procurement_budgets WHERE cell_id=? AND facility_id=? AND cost_centre=?",Long.class,cell,facility,cc),"refused order committed nothing");
  // retired after submit: refused at ORDER
  codes().propose(maker(),"URGENCY",off("SYN-A"));codes().activate(checker(),"URGENCY","SYN-A",2,go());
  denied("code_not_active",()->next(s,good,"ORDER",officer(),data("purchaseRef","PO-X","paymentTermsCode","SYN-P")));
  codes().propose(maker(),"URGENCY",on("SYN-B"));codes().activate(checker(),"URGENCY","SYN-B",1,go());
  var fresh=next(s,next(s,draft(s,sup,budget(),"urgencyCode","SYN-B"),"SUBMIT",officer(),Map.of()),"APPROVE",approver(),Map.of());
  var po=next(s,fresh,"ORDER",officer(),data("purchaseRef","PO-"+UUID.randomUUID(),"paymentTermsCode","SYN-P"));
  assertEquals("ORDERED",po.status());
  var doc=new ProcurementService(s,new JdbcTemplate(ds)).document(officer(),po.id(),"PO",null);
  assertEquals("SYN-P",doc.get("paymentTermsCode"));assertEquals("SYN-B",doc.get("urgencyCode"));
  assertEquals("BLANK_SPECIMEN_UNAPPROVED",doc.get("templateStatus"));
 }

 @Test void concurrentProposersAndActivatorsStayConsistent() throws Exception{
  ready();var g=codes();var pool=Executors.newFixedThreadPool(8);
  try{
   List<Callable<String>> makers=new ArrayList<>();
   for(int i=0;i<8;i++){int n=i;var a=actor(UUID.randomUUID(),cell,facility,"m21:configure","m21:read");
    makers.add(()->{try{g.propose(a,"DEPARTMENT",new ProcurementCodeService.ProposalRequest("SYN-D",true,"L"+n,"F"+n,"Synthetic "+n,null));return "ok";}catch(WorkflowViolation e){return e.getMessage();}});}
   for(var f:pool.invokeAll(makers))assertTrue(Set.of("ok","concurrent_conflict").contains(f.get()),f.get());
   var versions=admin().queryForList("SELECT version FROM medicuria_operations.procurement_code_proposals WHERE cell_id=? AND facility_id=? ORDER BY version",Integer.class,cell,facility);
   for(int i=0;i<versions.size();i++)assertEquals(i+1,versions.get(i),"versions contiguous and unique");
   int top=versions.getLast();
   List<Callable<String>> checkers=new ArrayList<>();
   for(int i=0;i<8;i++){var a=actor(UUID.randomUUID(),cell,facility,"m21:configure","m21:read");
    checkers.add(()->{try{g.activate(a,"DEPARTMENT","SYN-D",top,go());return "ok";}catch(WorkflowViolation e){return e.getMessage();}});}
   int ok=0;for(var f:pool.invokeAll(checkers)){String r=f.get();if("ok".equals(r))ok++;else assertTrue(Set.of("concurrent_conflict","code_already_activated","code_version_superseded","maker_checker_denied").contains(r),r);}
   assertEquals(1,ok,"exactly one activation wins");
   assertEquals(1L,count("procurement_code_activations"));
  }finally{pool.shutdownNow();}
 }
}
