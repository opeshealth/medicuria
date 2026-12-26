package org.medicuria.operations;

import java.util.*;
import java.util.concurrent.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.domain.*;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/** M31 designer storage and e-signature port on real PostgreSQL through the restricted runtime role. Synthetic fixtures only. */
final class M31TemplateDesignerPgTest {
 private static final UUID CELL=UUID.fromString("6c000000-0000-4000-8000-0000000000a1");
 private static final UUID A=UUID.fromString("6c200000-0000-4000-8000-0000000000a3");
 private static final UUID B=UUID.fromString("6c300000-0000-4000-8000-0000000000a4");
 private final UUID fac=UUID.randomUUID(),fac2=UUID.randomUUID();
 private DataSource ds;
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private DataSource runtime(){
  if(ds==null)ds=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),
   System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
  return ds;
 }
 private JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private OperationsStore store(){
  return new OperationsStore(new JdbcTemplate(runtime()),JsonMapper.builder().build(),
   new DataSourceTransactionManager(runtime()),"medicuria_operations_runtime");
 }
 private OperationWorkflow.Actor actor(UUID facility,UUID id,String...p){return new OperationWorkflow.Actor(id,CELL,facility,Set.of(p));}
 private OperationWorkflow.Actor maker(){return actor(fac,A,"m31:create","m31:read","m31:sign");}
 private OperationWorkflow.Actor checker(){return actor(fac,B,"m31:approve","m31:publish","m31:read");}
 private static Map<String,Object> definition(String label){
  return Map.of("schemaVersion","1.0","layout",Map.of("columns",2),"sections",List.of(Map.of("key","main","title",Map.of("en","Main","fr","Principal"),
   "fields",List.of(Map.of("key","reason","type","text","label",Map.of("en",label,"fr","Motif"),"required",true,"binding","document.reason")))));
 }
 private OperationWorkflow.Item template(OperationsStore s){
  return s.create(maker(),"M31",new OperationsApi.NewItem("TEMPLATE",Map.of("title","Synthetic template"),UUID.randomUUID()));
 }
 private OperationWorkflow.Item saved(OperationsStore s,OperationWorkflow.Item t,String label){
  return s.saveTemplateDefinition(maker(),t.id(),t.version(),UUID.randomUUID(),definition(label));
 }
 private static String code(Runnable r){return assertThrows(WorkflowViolation.class,r::run).getMessage();}

 @Test void saveDerivesDigestsAndEnablesApprovalWithoutClientDigests(){
  ready();var s=store();var t=template(s);
  var after=saved(s,t,"Reason");
  assertEquals(t.version()+1,after.version());
  assertTrue(((String)after.fields().get("contentDigest")).matches("[a-f0-9]{64}"));
  assertEquals(M31TemplateDefinitions.RENDER_VERSION,after.fields().get("renderVersion"));
  assertEquals("m31-template-definition:"+t.id()+":"+after.version(),after.fields().get("storageRef"));
  assertEquals("1.0",after.fields().get("schemaVersion"));
  var read=s.templateDefinition(maker(),t.id());
  assertEquals(after.version(),read.definitionVersion());assertEquals(after.fields().get("contentDigest"),read.contentDigest());
  var approved=s.transition(checker(),"M31",t.id(),new OperationsApi.TransitionItem("APPROVE",after.version(),Map.of(),UUID.randomUUID()));
  assertEquals("APPROVED",approved.status());
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events a JOIN medicuria_operations.outbox o ON o.event_id=a.event_id WHERE a.item_id=? AND a.action='SAVE_DEFINITION'",Long.class,t.id()));
 }
 @Test void digestIsStableForEquivalentKeyOrderAndChangesWithContent(){
  Map<String,Object> a=new LinkedHashMap<>();a.put("schemaVersion","1");a.put("sections",List.of(Map.of("key","s","title",Map.of("en","E","fr","F"),"fields",List.of(Map.of("key","f","type","text","label",Map.of("en","E","fr","F"))))));
  Map<String,Object> b=new LinkedHashMap<>();b.put("sections",a.get("sections"));b.put("schemaVersion","1");
  var mapper=JsonMapper.builder().build();
  var pa=M31TemplateDefinitions.parse(a,mapper::writeValueAsString);
  assertEquals(pa.contentDigest(),M31TemplateDefinitions.parse(b,mapper::writeValueAsString).contentDigest());
  b.put("schemaVersion","2");
  assertNotEquals(pa.contentDigest(),M31TemplateDefinitions.parse(b,mapper::writeValueAsString).contentDigest());
 }
 @Test void invalidDefinitionsAreRefused(){
  var mapper=JsonMapper.builder().build();
  var f=(java.util.function.Consumer<Map<String,Object>>)d->assertEquals("invalid_template_definition",code(()->M31TemplateDefinitions.parse(d,mapper::writeValueAsString)));
  var good=definition("R");
  f.accept(Map.of());
  var extra=new HashMap<>(good);extra.put("contentDigest","x");f.accept(extra);
  f.accept(Map.of("schemaVersion","1","sections",List.of()));
  f.accept(Map.of("schemaVersion","1","sections",List.of(Map.of("key","a","title",Map.of("en","A"),"fields",List.of(Map.of("key","f","type","text","label",Map.of("en","E","fr","F")))))));
  f.accept(Map.of("schemaVersion","1","sections",List.of(Map.of("key","a","title",Map.of("en","A","fr","A"),"fields",List.of(Map.of("key","f","type","signature","label",Map.of("en","E","fr","F")))))));
  f.accept(Map.of("schemaVersion","1","sections",List.of(Map.of("key","a","title",Map.of("en","A","fr","A"),"fields",List.of(Map.of("key","f","type","select","label",Map.of("en","E","fr","F")))))));
  var dup=Map.of("key","f","type","text","label",Map.of("en","E","fr","F"));
  f.accept(Map.of("schemaVersion","1","sections",List.of(Map.of("key","a","title",Map.of("en","A","fr","A"),"fields",List.of(dup,dup)))));
 }
 @Test void replayReturnsSameResultAndStaleVersionIsRefused(){
  ready();var s=store();var t=template(s);UUID command=UUID.randomUUID();
  var first=s.saveTemplateDefinition(maker(),t.id(),t.version(),command,definition("Reason"));
  var replay=s.saveTemplateDefinition(maker(),t.id(),t.version(),command,definition("Reason"));
  assertEquals(first.version(),replay.version());
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.template_definitions WHERE item_id=?",Long.class,t.id()));
  assertEquals("idempotency_collision",code(()->s.saveTemplateDefinition(maker(),t.id(),t.version(),command,definition("Different"))));
  assertEquals("stale_version",code(()->s.saveTemplateDefinition(maker(),t.id(),t.version(),UUID.randomUUID(),definition("Other"))));
 }
 @Test void concurrentSavesProduceOneWinner() throws Exception{
  ready();var s=store();var t=template(s);
  try(var pool=Executors.newFixedThreadPool(4)){
   List<Future<String>> results=new ArrayList<>();
   for(int i=0;i<4;i++){final int n=i;results.add(pool.submit(()->{
    try{s.saveTemplateDefinition(maker(),t.id(),t.version(),UUID.randomUUID(),definition("L"+n));return "ok";}
    catch(WorkflowViolation e){return e.getMessage();}
   }));}
   List<String> codes=new ArrayList<>();
   for(var r:results)codes.add(r.get(60,TimeUnit.SECONDS));
   assertEquals(1,Collections.frequency(codes,"ok"),codes.toString());
   assertEquals(3,Collections.frequency(codes,"stale_version"),codes.toString());
  }
 }
 @Test void approvedTemplateCannotBeRedesignedAndRowsAreImmutable(){
  ready();var s=store();var t=template(s);var after=saved(s,t,"Reason");
  var approved=s.transition(checker(),"M31",t.id(),new OperationsApi.TransitionItem("APPROVE",after.version(),Map.of(),UUID.randomUUID()));
  assertEquals("template_not_draft",code(()->s.saveTemplateDefinition(maker(),t.id(),approved.version(),UUID.randomUUID(),definition("Late"))));
  var jdbc=new JdbcTemplate(runtime());
  assertThrows(RuntimeException.class,()->admin().update("UPDATE medicuria_operations.template_definitions SET render_version='x' WHERE item_id=?",t.id()));
  assertThrows(RuntimeException.class,()->admin().update("DELETE FROM medicuria_operations.template_definitions WHERE item_id=?",t.id()));
  assertThrows(RuntimeException.class,()->admin().update("INSERT INTO medicuria_operations.template_definitions(cell_id,facility_id,item_id,definition_version,definition,content_digest,field_schema_digest,render_version,created_by) "+
   "VALUES(?,?,?,99,'{}'::jsonb,repeat('a',64),repeat('a',64),'r',?)",CELL,fac,t.id(),A));
  assertEquals(0,jdbc.queryForList("SELECT 1 FROM medicuria_operations.template_definitions WHERE item_id=?",t.id()).size(),"no scope set means no rows");
 }
 @Test void wrongRoleAndOtherFacilityAreRefused(){
  ready();var s=store();var t=template(s);var after=saved(s,t,"Reason");
  assertThrows(RuntimeException.class,()->s.saveTemplateDefinition(actor(fac,B,"m31:read"),t.id(),after.version(),UUID.randomUUID(),definition("X")));
  assertThrows(RuntimeException.class,()->s.templateDefinition(actor(fac,B,"m21:read"),t.id()));
  assertEquals("not_found",code(()->s.templateDefinition(actor(fac2,B,"m31:read"),t.id())));
  assertThrows(WorkflowViolation.class,()->s.saveTemplateDefinition(actor(fac2,A,"m31:create","m31:read"),t.id(),after.version(),UUID.randomUUID(),definition("X")));
 }
 private OperationWorkflow.Item document(OperationsStore s,Map<String,Object> extra){
  Map<String,Object> f=new HashMap<>(Map.of("title","Synthetic document"));f.putAll(extra);
  return s.create(maker(),"M31",new OperationsApi.NewItem("DOCUMENT",f,UUID.randomUUID()));
 }
 /** A draft with stored content that the maker has been handed for signature. */
 private OperationWorkflow.Item reviewed(OperationsStore s,String lang){
  var t=saved(s,template(s),"Reason");
  for(String step:List.of("APPROVE","PUBLISH"))t=s.transition(checker(),"M31",t.id(),new OperationsApi.TransitionItem(step,t.version(),Map.of(),UUID.randomUUID()));
  var d=document(s,Map.of("templateRef",t.id().toString()));
  var jdbc=new JdbcTemplate(runtime());
  new DocumentPrintService(s,jdbc).saveContent(maker(),d.id(),new DocumentPrintService.SaveContent(Map.of("reason","x"),lang,d.version(),UUID.randomUUID()));
  new DocumentSigningService(s,jdbc).review(maker(),d.id(),new DocumentSigningService.ReviewRequest(d.version()+1,UUID.randomUUID()));
  return s.one(maker(),"M31",d.id());
 }
 private M31TemplateApi api(OperationsStore s,ESignatureProvider p){return new M31TemplateApi(null,s,p,new UsualTemplates(s,new JdbcTemplate(runtime())));}
 @Test void signatureRequestFailsClosedWithoutProviderAndChangesNothing(){
  ready();var s=store();var d=reviewed(s,"en");
  assertEquals("esignature_provider_not_configured",code(()->api(s,new ESignatureProvider.NotConfigured()).requestSignature(maker(),d.id())));
  assertEquals(d.version(),admin().queryForObject("SELECT version FROM medicuria_operations.items WHERE id=?",Long.class,d.id()));
  assertEquals("DOCUMENT_DRAFT",admin().queryForObject("SELECT status FROM medicuria_operations.items WHERE id=?",String.class,d.id()));
 }
 @Test void signatureRequestPassesExactDigestAndCannotCompleteSigning(){
  ready();var s=store();var d=reviewed(s,"fr");Object digest=d.fields().get("contentDigest");
  List<ESignatureProvider.SignatureRequest> seen=new ArrayList<>();
  var reply=api(s,r->{seen.add(r);return new ESignatureProvider.Accepted("EXT-REF-1");}).requestSignature(maker(),d.id());
  assertEquals("PENDING_EXTERNAL_SIGNATURE",reply.get("state"));
  assertEquals(digest,seen.getFirst().contentDigest());assertEquals("fr",seen.getFirst().language());assertEquals(A,seen.getFirst().signerActorId());
  assertEquals("DOCUMENT_DRAFT",admin().queryForObject("SELECT status FROM medicuria_operations.items WHERE id=?",String.class,d.id()));
  assertEquals(0L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.document_versions WHERE item_id=?",Long.class,d.id()));
 }
 @Test void signatureRequestRefusesInvalidStatesRolesAndProviderReplies(){
  ready();var s=store();var ok=new ESignatureProvider.NotConfigured();
  var noDigest=document(s,Map.of());
  assertEquals("invalid_document_digest",code(()->api(s,ok).requestSignature(maker(),noDigest.id())));
  var t=template(s);
  assertEquals("record_type_denied",code(()->api(s,ok).requestSignature(maker(),t.id())));
  var typed=document(s,Map.of("contentDigest","c".repeat(64),"language","en"));
  assertEquals("document_rendition_not_stored",code(()->api(s,ok).requestSignature(maker(),typed.id())));
  var d=reviewed(s,"en");
  assertEquals("document_not_reviewed",code(()->api(s,ok).requestSignature(actor(fac,B,"m31:sign"),d.id())));
  assertThrows(RuntimeException.class,()->api(s,ok).requestSignature(actor(fac,B,"m31:read"),d.id()));
  assertThrows(WorkflowViolation.class,()->api(s,ok).requestSignature(actor(fac2,A,"m31:sign"),d.id()));
  assertEquals("esignature_provider_invalid_response",code(()->api(s,r->new ESignatureProvider.Accepted(" ")).requestSignature(maker(),d.id())));
 }
}
