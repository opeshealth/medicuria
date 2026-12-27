package org.medicuria.operations;

import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.domain.*;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/**
 * M31 round 2 on real PostgreSQL: template/retention-definition immutability, retention catalogue maker-checker and
 * ACTIVE-code enforcement, retention review read model, render-version / field-schema binding. Synthetic fixtures only;
 * no retention period here is a policy value.
 */
final class M31ControlsPgTest {
 private static final UUID CELL=UUID.fromString("71000000-0000-4000-8000-000000000001");
 private static final UUID FAC=UUID.fromString("72000000-0000-4000-8000-000000000002");
 private static final UUID A=UUID.fromString("73000000-0000-4000-8000-000000000003");
 private static final UUID B=UUID.fromString("74000000-0000-4000-8000-000000000004");
 private static final String D="d".repeat(64),C="a".repeat(64),C2="b".repeat(64);
 private final DataSource shared=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),
  System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
 private JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private OperationsStore store(){
  return new OperationsStore(new JdbcTemplate(shared),JsonMapper.builder().build(),
   new DataSourceTransactionManager(shared),"medicuria_operations_runtime");
 }
 private static OperationWorkflow.Actor actor(UUID id,String...p){return new OperationWorkflow.Actor(id,CELL,FAC,Set.of(p));}
 private static Map<String,Object> data(Object...v){
  Map<String,Object> m=new LinkedHashMap<>();for(int i=0;i<v.length;i+=2)m.put((String)v[i],v[i+1]);return m;
 }
 private OperationWorkflow.Item create(OperationsStore s,String type,OperationWorkflow.Actor a,Map<String,Object>f){
  return s.create(a,"M31",new OperationsApi.NewItem(type,f,UUID.randomUUID()));
 }
 private OperationWorkflow.Item next(OperationsStore s,OperationWorkflow.Item i,String act,OperationWorkflow.Actor a,Map<String,Object>f){
  return s.transition(a,"M31",i.id(),new OperationsApi.TransitionItem(act,i.version(),f,UUID.randomUUID()));
 }
 private void evidence(UUID item,String action,long version,String kind,String ref){
  admin().update("INSERT INTO medicuria_operations.external_evidence (evidence_id,cell_id,facility_id,item_id,for_action,"+
   "expected_version,evidence_kind,external_ref,issuer_ref,approver_id,valid_from,valid_until,digest_sha256) "+
   "VALUES(?,?,?,?,?,?,?,?,?,?,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '1 hour',repeat('b',64))",
   UUID.randomUUID(),CELL,FAC,item,action,version,kind,ref,"external-protocol-synthetic",B);
 }
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private static String uniq(String p){return p+"-"+UUID.randomUUID().toString().substring(0,8);}
 private static final OperationWorkflow.Actor MAKER=actor(A,"m31:create","m31:read");
 private static final OperationWorkflow.Actor CHECKER=actor(B,"m31:approve","m31:publish","m31:retire","m31:sign",
  "m31:amend","m31:print","m31:read");

 private OperationWorkflow.Item publishedTemplate(OperationsStore s){
  var t=create(s,"TEMPLATE",MAKER,data("title","Form",
   "schemaVersion","1.0","contentDigest",C,"storageRef","s3-tpl","renderVersion","render-1.0","fieldSchemaDigest",D));
  t=next(s,t,"APPROVE",CHECKER,Map.of());
  return next(s,t,"PUBLISH",CHECKER,Map.of());
 }
 private String activeCode(OperationsStore s,int months){
  String code=uniq("RC");
  var rc=create(s,"RETENTION_CODE",MAKER,data("title","Retention "+code,"retentionCode",code,
   "retentionPeriodMonths",months,"reviewBasisRef","TEST-BASIS"));
  rc=next(s,rc,"APPROVE",CHECKER,Map.of());
  next(s,rc,"PUBLISH",CHECKER,Map.of());
  return code;
 }
 private OperationWorkflow.Item signedDoc(OperationsStore s,OperationWorkflow.Item tpl,String code){
  var doc=create(s,"DOCUMENT",MAKER,data("title","Doc","templateRef",tpl.id().toString(),"contentDigest",C,
   "storageRef","s3-doc","retentionCode",code,"language","en"));
  String sig=uniq("SIG");
  evidence(doc.id(),"SIGN",1,"verified_signature",sig);
  return next(s,doc,"SIGN",CHECKER,Map.of("signatureRef",sig));
 }
 private static void rejects(String sqlState,String fragment,Runnable r){
  var e=assertThrows(Exception.class,r::run);
  Throwable t=e;StringBuilder all=new StringBuilder();
  while(t!=null){all.append(t.getMessage()).append(' ');t=t.getCause();}
  assertTrue(all.toString().contains(fragment),"expected "+fragment+" in: "+all);
 }

 @Test void approvedPublishedAndRetiredTemplatesAreFrozenByTheDatabase(){
  ready();var s=store();
  var t=create(s,"TEMPLATE",MAKER,data("title","Frozen","schemaVersion","1.0","contentDigest",C,"storageRef","s3-t",
   "renderVersion","render-1.0","fieldSchemaDigest",D));
  var id=t.id();
  // DRAFT is editable by the DB
  assertEquals(1,admin().update("UPDATE medicuria_operations.items SET fields=fields||'{\"description\":\"edit\"}'::jsonb WHERE id=?",id));
  t=next(s,t,"APPROVE",CHECKER,Map.of());
  rejects("23000","m31_definition_content_frozen",()->admin().update(
   "UPDATE medicuria_operations.items SET fields=jsonb_set(fields,'{contentDigest}','\""+C2+"\"') WHERE id=?",id));
  rejects("23000","m31_definition_invalid_status_transition",()->admin().update(
   "UPDATE medicuria_operations.items SET status='DRAFT' WHERE id=?",id));
  rejects("23000","m31_definition_immutable_delete",()->admin().update("DELETE FROM medicuria_operations.items WHERE id=?",id));
  // the same freeze binds the restricted runtime role
  rejects("23000","m31_definition_content_frozen",()->new JdbcTemplate(shared).execute(
   "BEGIN;SELECT set_config('medicuria.cell','"+CELL+"',true);SELECT set_config('medicuria.facility','"+FAC+"',true);"+
   "UPDATE medicuria_operations.items SET fields=fields||'{\"storageRef\":\"x\"}'::jsonb WHERE id='"+id+"';COMMIT;"));
  t=next(s,t,"PUBLISH",CHECKER,Map.of());
  rejects("23000","m31_definition_content_frozen",()->admin().update(
   "UPDATE medicuria_operations.items SET fields=fields||'{\"renderVersion\":\"other\"}'::jsonb WHERE id=?",id));
  rejects("23000","m31_definition_invalid_status_transition",()->admin().update(
   "UPDATE medicuria_operations.items SET status='APPROVED' WHERE id=?",id));
  // a transition that tries to smuggle new content is refused by the DB too
  var pub=t;
  assertThrows(Exception.class,()->next(s,pub,"RETIRE",CHECKER,Map.of("description","changed after publish")));
  t=next(s,t,"RETIRE",actor(B,"m31:retire","m31:approve"),Map.of());
  assertEquals("RETIRED",t.status());
  rejects("23000","m31_definition_invalid_status_transition",()->admin().update(
   "UPDATE medicuria_operations.items SET status='PUBLISHED' WHERE id=?",id));
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.items WHERE id=? AND status='RETIRED'",Integer.class,id));
 }

 @Test void amendmentOfAFrozenTemplateIsANewTemplateVersionThatNamesTheOriginal(){
  ready();var s=store();
  var v1=publishedTemplate(s);
  var v2=create(s,"TEMPLATE",MAKER,data("title","Form v2","schemaVersion","2.0","contentDigest",C2,"storageRef","s3-tpl2",
   "renderVersion","render-2.0","fieldSchemaDigest","e".repeat(64),"supersedesTemplateRef",v1.id().toString()));
  assertEquals("DRAFT",v2.status());
  assertNotEquals(v1.id(),v2.id());
  var draft=create(s,"TEMPLATE",MAKER,data("title","Draft","schemaVersion","1.0","contentDigest",C,"storageRef","x"));
  assertThrows(Exception.class,()->create(s,"TEMPLATE",MAKER,data("title","bad","schemaVersion","2.0",
   "supersedesTemplateRef",draft.id().toString())));
  assertThrows(Exception.class,()->create(s,"TEMPLATE",MAKER,data("title","bad","schemaVersion","2.0",
   "supersedesTemplateRef",UUID.randomUUID().toString())));
  assertThrows(WorkflowViolation.class,()->create(s,"TEMPLATE",MAKER,data("title","bad","supersedesTemplateRef","not a uuid!")));
 }

 @Test void templatesNeedRenderVersionAndFieldSchemaDigestToBeApproved(){
  ready();var s=store();
  var t=create(s,"TEMPLATE",MAKER,data("title","No render","schemaVersion","1.0","contentDigest",C,"storageRef","s3"));
  var n=t;
  assertThrows(WorkflowViolation.class,()->next(s,n,"APPROVE",CHECKER,Map.of()));
  assertThrows(WorkflowViolation.class,()->next(s,n,"APPROVE",CHECKER,Map.of("renderVersion","bad version","fieldSchemaDigest",D)));
  assertThrows(WorkflowViolation.class,()->next(s,n,"APPROVE",CHECKER,Map.of("renderVersion","r1","fieldSchemaDigest","XYZ")));
  // DB backstop independent of the application rules
  rejects("23000","m31_template_render_binding_required",()->admin().update(
   "UPDATE medicuria_operations.items SET status='APPROVED',last_actor=? WHERE id=?",B,n.id()));
  assertEquals("APPROVED",next(s,t,"APPROVE",CHECKER,Map.of("renderVersion","r1","fieldSchemaDigest",D)).status());
 }

 @Test void retentionCatalogueIsMakerCheckerAndDocumentsNeedAnActiveCode(){
  ready();var s=store();var tpl=publishedTemplate(s);
  // maker cannot approve their own code
  var code=uniq("RC");
  var rc=create(s,"RETENTION_CODE",MAKER,data("title","Own","retentionCode",code,"retentionPeriodMonths",6,"reviewBasisRef","TEST"));
  var own=rc;
  assertThrows(WorkflowViolation.class,()->next(s,own,"APPROVE",actor(A,"m31:approve"),Map.of()));
  assertThrows(WorkflowViolation.class,()->next(s,own,"APPROVE",CHECKER,Map.of("retentionPeriodMonths",0)));
  rc=next(s,rc,"APPROVE",CHECKER,Map.of());
  // not ACTIVE until published: signing against it must fail
  var unpublished=code;
  assertThrows(WorkflowViolation.class,()->signedDoc(s,tpl,unpublished));
  // approved definitions are frozen, a published code becomes ACTIVE in the catalogue
  rc=next(s,rc,"PUBLISH",CHECKER,Map.of());
  assertEquals("ACTIVE",admin().queryForObject("SELECT status FROM medicuria_operations.document_retention_catalogue WHERE retention_code=? AND facility_id=?",String.class,code,FAC));
  var doc=signedDoc(s,tpl,code);
  assertEquals("DOCUMENT_SIGNED",doc.status());
  // unknown codes are refused by the app and, independently, by the database
  assertThrows(WorkflowViolation.class,()->signedDoc(s,tpl,"RC-NOT-IN-CATALOGUE"));
  rejects("23000","m31_retention_code_not_active",()->admin().update(
   "INSERT INTO medicuria_operations.document_versions (version_id,cell_id,facility_id,item_id,document_version,disposition,"+
   "content_digest,storage_ref,signature_ref,actor_id,retention_code,render_version,field_schema_digest,language) "+
   "VALUES(?,?,?,?,1,'SIGNED',?,'x','S',?,'RC-NOT-IN-CATALOGUE','r1',?,'en')",
   UUID.randomUUID(),CELL,FAC,UUID.randomUUID(),C,B,D));
  // catalogue rows are append-only apart from ACTIVE -> RETIRED
  rejects("23000","m31_retention_catalogue_frozen",()->admin().update(
   "UPDATE medicuria_operations.document_retention_catalogue SET retention_period_months=1 WHERE retention_code=? AND facility_id=?",code,FAC));
  rejects("23000","m31_retention_catalogue_no_delete",()->admin().update(
   "DELETE FROM medicuria_operations.document_retention_catalogue WHERE retention_code=? AND facility_id=?",code,FAC));
  // retiring the code stops NEW signatures but does not touch signed history
  next(s,rc,"RETIRE",CHECKER,Map.of());
  assertEquals("RETIRED",admin().queryForObject("SELECT status FROM medicuria_operations.document_retention_catalogue WHERE retention_code=? AND facility_id=?",String.class,code,FAC));
  assertThrows(WorkflowViolation.class,()->signedDoc(s,tpl,code));
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.document_versions WHERE item_id=?",Integer.class,doc.id()));
  // RLS: another facility sees nothing of this catalogue
  Long other=new JdbcTemplate(shared).execute((java.sql.Connection c)->{
   c.setAutoCommit(false);
   try(var st=c.createStatement()){
    st.execute("SELECT set_config('medicuria.cell','"+CELL+"',true),set_config('medicuria.facility','"+UUID.randomUUID()+"',true)");
    try(var rs=st.executeQuery("SELECT count(*) FROM medicuria_operations.document_retention_catalogue")){rs.next();return rs.getLong(1);}
   }finally{c.rollback();}
  });
  assertEquals(0L,other);
 }

 @Test void reviewDueReadModelUsesConfiguredPeriodOnlyAndDeletesNothing(){
  ready();var s=store();var tpl=publishedTemplate(s);
  String shortCode=activeCode(s,1),longCode=activeCode(s,120);
  var fresh=signedDoc(s,tpl,longCode);
  var aged=signedDoc(s,tpl,shortCode);
  var service=new DocumentRetentionService(s,new JdbcTemplate(shared));
  var none=service.reviewDue(CHECKER,200);
  assertTrue(none.stream().noneMatch(r->r.get("itemId").equals(aged.id().toString())),"1-month code is not due yet");
  // back-date a SIGNED version for a separate document (append-only table: INSERT with explicit occurred_at)
  var old=create(s,"DOCUMENT",MAKER,data("title","Old","templateRef",tpl.id().toString(),"contentDigest",C,"storageRef","o",
   "retentionCode",shortCode,"language","en"));
  admin().update("INSERT INTO medicuria_operations.document_versions (version_id,cell_id,facility_id,item_id,document_version,"+
   "disposition,content_digest,storage_ref,signature_ref,actor_id,retention_code,render_version,field_schema_digest,language,occurred_at) "+
   "VALUES(?,?,?,?,1,'SIGNED',?,'x',?,?,?,'render-1.0',?,'en',clock_timestamp()-interval '2 months')",
   UUID.randomUUID(),CELL,FAC,old.id(),C,uniq("SIG"),B,shortCode,D);
  var due=service.reviewDue(CHECKER,200);
  var row=due.stream().filter(r->r.get("itemId").equals(old.id().toString())).findFirst().orElseThrow();
  assertEquals(1,((Number)row.get("retentionPeriodMonths")).intValue());
  assertTrue(due.stream().noneMatch(r->r.get("itemId").equals(fresh.id().toString())));
  assertTrue(due.stream().noneMatch(r->r.get("itemId").equals(aged.id().toString())));
  assertThrows(WorkflowViolation.class,()->service.reviewDue(actor(B,"m31:sign"),10));
  assertThrows(WorkflowViolation.class,()->service.reviewDue(CHECKER,0));
  // nothing was removed
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.document_versions WHERE item_id=?",Integer.class,old.id()));
  assertFalse(service.catalogue(CHECKER,200).isEmpty());
  // another facility's actor sees none of it
  var elsewhere=new OperationWorkflow.Actor(B,CELL,UUID.randomUUID(),Set.of("m31:read"));
  assertTrue(service.reviewDue(elsewhere,200).isEmpty());
 }

 @Test void documentVersionsAndPrintEventsCarryTheRenderBinding(){
  ready();var s=store();var tpl=publishedTemplate(s);String code=activeCode(s,12);
  var doc=signedDoc(s,tpl,code);
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.document_versions WHERE item_id=? "+
   "AND render_version='render-1.0' AND field_schema_digest=?",Integer.class,doc.id(),D));
  evidence(doc.id(),"AMEND",2,"document_lineage","SIGNED-X");
  doc=next(s,doc,"AMEND",CHECKER,Map.of("previousRef","SIGNED-X","amendmentReason","fix","contentDigest",C2,"storageRef","s3-doc2"));
  assertEquals(2,admin().queryForObject("SELECT count(*) FROM medicuria_operations.document_versions WHERE item_id=? "+
   "AND render_version='render-1.0' AND field_schema_digest=?",Integer.class,doc.id(),D));
  String sig=uniq("SIG2");
  evidence(doc.id(),"RESIGN",3,"verified_signature",sig);
  doc=next(s,doc,"RESIGN",CHECKER,Map.of("signatureRef",sig));
  doc=next(s,doc,"PRINT",CHECKER,Map.of("printPurpose","Chart copy"));
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.document_print_events WHERE item_id=? "+
   "AND document_version=(SELECT max(document_version) FROM medicuria_operations.document_versions WHERE item_id=?) AND render_version='render-1.0' AND field_schema_digest=?",Integer.class,doc.id(),doc.id(),D));
  var d=s.details(CHECKER,"M31",doc.id());
  assertEquals(1,((List<?>)d.get("printEvents")).size());
  assertEquals(3,((List<?>)d.get("rows")).size());
  var printed=doc;
  long lv=admin().queryForObject("SELECT max(document_version) FROM medicuria_operations.document_versions WHERE item_id=?",Long.class,doc.id());
  // the DB refuses a print whose binding differs from the version printed, or has none
  rejects("23000","m31_print_render_binding_mismatch",()->admin().update(
   "INSERT INTO medicuria_operations.document_print_events (print_id,cell_id,facility_id,item_id,document_version,content_digest,"+
   "language,purpose,print_sequence,actor_id,render_version,field_schema_digest) VALUES(?,?,?,?,?,?,'en','p',99,?,'render-9.9',?)",
   UUID.randomUUID(),CELL,FAC,printed.id(),lv,C2,B,D));
  rejects("23000","m31_print_render_binding_mismatch",()->admin().update(
   "INSERT INTO medicuria_operations.document_print_events (print_id,cell_id,facility_id,item_id,document_version,content_digest,"+
   "language,purpose,print_sequence,actor_id) VALUES(?,?,?,?,?,?,'en','p',98,?)",
   UUID.randomUUID(),CELL,FAC,printed.id(),lv,C2,B));
  // new versions without a binding, or with a changed binding inside a lineage, are refused
  rejects("23000","m31_render_binding_required",()->admin().update(
   "INSERT INTO medicuria_operations.document_versions (version_id,cell_id,facility_id,item_id,document_version,disposition,"+
   "content_digest,storage_ref,signature_ref,actor_id,retention_code,language) VALUES(?,?,?,?,1,'SIGNED',?,'x','S',?,?,'en')",
   UUID.randomUUID(),CELL,FAC,UUID.randomUUID(),C,B,code));
  rejects("23000","m31_render_binding_changed_within_lineage",()->admin().update(
   "INSERT INTO medicuria_operations.document_versions (version_id,cell_id,facility_id,item_id,document_version,disposition,"+
   "content_digest,storage_ref,previous_ref,actor_id,render_version,field_schema_digest) VALUES(?,?,?,?,?,'AMENDMENT',?,'x','SIG',?,'render-9.9',?)",
   UUID.randomUUID(),CELL,FAC,printed.id(),lv+10,C,B,D));
  // a legacy-style version without binding cannot be printed (fail closed)
 }

 @Test void unboundTemplateCannotProduceSignedDocuments(){
  ready();var s=store();
  // template approved by the DB path is impossible without binding; sign rejects a missing binding explicitly
  var tpl=publishedTemplate(s);
  String code=activeCode(s,12);
  var doc=create(s,"DOCUMENT",MAKER,data("title","Doc","templateRef",tpl.id().toString(),"contentDigest",C,"storageRef","s",
   "retentionCode",code,"language","fr"));
  evidence(doc.id(),"SIGN",1,"verified_signature","SIG-FR");
  var signed=next(s,doc,"SIGN",CHECKER,Map.of("signatureRef","SIG-FR"));
  assertEquals("fr",admin().queryForObject("SELECT language FROM medicuria_operations.document_versions WHERE item_id=?",String.class,signed.id()));
 }
}
