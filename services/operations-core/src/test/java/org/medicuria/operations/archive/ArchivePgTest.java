package org.medicuria.operations.archive;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.domain.OperationWorkflow.Actor;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/** Former system records (V1322) on real PostgreSQL with the restricted runtime role. Every value here is invented. */
final class ArchivePgTest {
 private final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),person=UUID.randomUUID();
 private DriverManagerDataSource ds;
 private JdbcTemplate admin;
 private ArchiveService service;

 @BeforeEach void ready(){
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
  ds=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
  admin=new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));
  service=new ArchiveService(new JdbcTemplate(ds),new DataSourceTransactionManager(ds),JsonMapper.builder().build(),"medicuria_operations_runtime");
  load("orders","STOCK","a","[7,\"Gants stériles\",900]");
  load("books","MONEY","b","[1,\"Caisse\",5]");
  load("users","GENERAL","c","[1,\"Someone\",0]");
 }
 private Actor actor(UUID f,String...permissions){return new Actor(person,cell,f,Set.of(permissions));}
 private Actor director(){return actor(facility,"gov:read");}
 private static ArchiveService.Ask ask(String q,String from,String to,String sort,String dir,int page,int size,String purpose){return new ArchiveService.Ask(q,from,to,sort,dir,page,size,purpose);}
 private static ArchiveService.Ask plain(){return ask(null,null,null,null,"desc",0,50,"VIEW");}
 private static void denied(String code,Runnable r){assertEquals(code,assertThrows(WorkflowViolation.class,r::run).getMessage());}

 /** Three rows: the first as given on 5 January, one of 6 January, and one without a date. */
 private void load(String key,String group,String digest,String first){
  UUID id=admin.queryForObject("INSERT INTO medicuria_operations.former_record_sets(cell_id,facility_id,set_key,set_group,name_en,name_fr,columns,row_count,date_from,date_to,source_file,source_digest,loaded_by) "+
   "VALUES(?,?,?,?,?,?,'[{\"key\":\"c1\",\"en\":\"No.\",\"fr\":\"N°\",\"type\":\"id\"},{\"key\":\"c2\",\"en\":\"Name\",\"fr\":\"Nom\",\"type\":\"text\"},{\"key\":\"c3\",\"en\":\"Amount\",\"fr\":\"Montant\",\"type\":\"number\"}]'::jsonb,3,'2024-01-05','2024-01-06','invented.xlsx',repeat(?,64),'test') RETURNING set_id",
   UUID.class,cell,facility,key,group,key+" "+digest,key+" "+digest,digest);
  row(id,1,"2024-01-05",first,"gants steriles caisse someone 900");
  row(id,2,"2024-01-06","[8,\"Seringue\",10000]","8 seringue 10000");
  row(id,3,null,"[9,null,null]","9");
 }
 private void row(UUID id,int no,String date,String fields,String words){
  admin.update("INSERT INTO medicuria_operations.former_record_rows(set_id,row_no,cell_id,facility_id,record_date,fields,search_text) VALUES(?,?,?,?,?::date,?::jsonb,?)",id,no,cell,facility,date,fields,words);
 }
 @SuppressWarnings("unchecked") private static List<Map<String,Object>> list(Map<String,Object> m,String k){return (List<Map<String,Object>>)m.get(k);}
 private List<Object> numbers(ArchiveService.Ask a){return list(service.rows(director(),"orders",a),"rows").stream().map(r->r.get("no")).toList();}
 private List<Object> keys(Actor a){return list(service.sets(a),"sets").stream().map(s->s.get("key")).toList();}

 @Test void eachReadRightOpensItsOwnGroup(){
  assertEquals(Set.of("orders","books","users"),Set.copyOf(keys(director())));
  assertEquals(3,keys(actor(facility,"m29:settings_manage")).size());
  assertEquals(List.of("orders"),keys(actor(facility,"m21:read")));
  assertEquals(List.of("orders"),keys(actor(facility,"m22:receive")));
  assertEquals(List.of("books"),keys(actor(facility,"m19:read")));
  denied("capability_denied",()->service.sets(actor(facility,"m22:read")));
  // A list of another group answers as if it did not exist.
  denied("not_found",()->service.rows(actor(facility,"m21:read"),"books",plain()));
  denied("not_found",()->service.rows(director(),"nothing-here",plain()));
 }
 @Test void wordsDatesSortAndPagesAreWorkedOutInTheDatabase(){
  assertEquals(List.of(2,1,3),numbers(plain()));
  assertEquals(List.of(1),numbers(ask("GANTS  Stériles",null,null,null,"desc",0,50,"VIEW")));
  assertEquals(List.of(),numbers(ask("gants seringue",null,null,null,"desc",0,50,"VIEW")));
  assertEquals(List.of(),numbers(ask("_",null,null,null,"desc",0,50,"VIEW")),"a sign is a sign, not a pattern");
  assertEquals(List.of(1),numbers(ask(null,"2024-01-01","2024-01-05",null,"desc",0,50,"VIEW")));
  assertEquals(List.of(1,2,3),numbers(ask(null,null,null,"c3","asc",0,50,"VIEW")),"900 before 10000, empty last");
  assertEquals(List.of(2,1,3),numbers(ask(null,null,null,"c3","desc",0,50,"VIEW")));
  Map<String,Object> second=service.rows(director(),"orders",ask(null,null,null,null,"desc",1,2,"VIEW"));
  assertEquals(3L,second.get("total"));assertEquals(1,list(second,"rows").size());
 }
 @Test void aWrongQuestionIsRefused(){
  denied("invalid_limit",()->service.rows(director(),"orders",ask(null,null,null,null,"desc",0,1001,"VIEW")));
  denied("invalid_range",()->service.rows(director(),"orders",ask(null,"2024-02-01","2024-01-01",null,"desc",0,50,"VIEW")));
  denied("invalid_range",()->service.rows(director(),"orders",ask(null,"yesterday",null,null,"desc",0,50,"VIEW")));
  denied("invalid_read_request",()->service.rows(director(),"orders",ask(null,null,null,"c1; DROP","desc",0,50,"VIEW")));
  denied("invalid_read_request",()->service.rows(director(),"orders",ask(null,null,null,null,"desc",0,50,"KEEP")));
 }
 @Test void everyPageGivenIsRecorded(){
  service.rows(director(),"orders",ask("Gants",null,"2024-01-31",null,"desc",0,50,"EXPORT"));
  Map<String,Object> r=admin.queryForMap("SELECT actor_id,purpose,words,date_to::text AS until,rows_given FROM medicuria_operations.former_record_reads WHERE facility_id=?",facility);
  assertEquals(person,r.get("actor_id"));assertEquals("EXPORT",r.get("purpose"));assertEquals("gants",r.get("words"));assertEquals("2024-01-31",r.get("until"));assertEquals(1,r.get("rows_given"));
 }
 @Test void theNewestLoadOfAListIsShownAndTheOlderOneStays(){
  load("orders","STOCK","d","[70,\"Later\",1]");
  assertEquals("orders d",list(service.sets(actor(facility,"m21:read")),"sets").getFirst().get("nameEn"));
  assertEquals(2,admin.queryForObject("SELECT count(*)::int FROM medicuria_operations.former_record_sets WHERE facility_id=? AND set_key='orders'",Integer.class,facility));
 }
 @Test void anotherHospitalSeesNothingAndNobodyChangesARecord(){
  assertEquals(List.of(),keys(actor(UUID.randomUUID(),"gov:read")));
  JdbcTemplate runtime=new JdbcTemplate(ds);
  for(String sql:List.of("DELETE FROM medicuria_operations.former_record_rows","UPDATE medicuria_operations.former_record_sets SET name_en='x'","DELETE FROM medicuria_operations.former_record_reads",
    "INSERT INTO medicuria_operations.former_record_rows SELECT * FROM medicuria_operations.former_record_rows"))assertThrows(DataAccessException.class,()->runtime.update(sql),sql);
  // The owner of the tables cannot change or remove a record either.
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_operations.former_record_sets SET name_en='x' WHERE facility_id=?",facility));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_operations.former_record_rows WHERE facility_id=?",facility));
 }
}
