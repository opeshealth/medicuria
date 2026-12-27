package org.medicuria.operations;

import java.util.*;
import java.util.concurrent.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.DocumentPrintService.PrintRequest;
import org.medicuria.operations.DocumentPrintService.SaveContent;
import org.medicuria.operations.domain.*;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/** M31-S04/S06 stored rendition and controlled print release on real PostgreSQL through the restricted runtime role. Synthetic only. */
final class M31DocumentPrintPgTest {
 private static final UUID CELL=UUID.fromString("6d000000-0000-4000-8000-0000000000a1");
 private static final UUID A=UUID.fromString("6d200000-0000-4000-8000-0000000000a3");
 private static final UUID B=UUID.fromString("6d300000-0000-4000-8000-0000000000a4");
 private final UUID fac=UUID.randomUUID();
 private final OperationWorkflow.Actor maker=actor(fac,A,"m31:create","m31:read");
 private final OperationWorkflow.Actor checker=actor(fac,B,"m31:approve","m31:publish","m31:retire","m31:sign","m31:amend","m31:print","m31:read");
 private final DataSource ds=new DriverManagerDataSource(System.getenv().getOrDefault("MEDICURIA_OPS_TEST_JDBC_URL","jdbc:postgresql://unset/unset"),
  System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
 private final OperationsStore store=new OperationsStore(new JdbcTemplate(ds),JsonMapper.builder().build(),
  new DataSourceTransactionManager(ds),"medicuria_operations_runtime");
 private final DocumentPrintService service=new DocumentPrintService(store,new JdbcTemplate(ds));
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private static JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private static OperationWorkflow.Actor actor(UUID facility,UUID id,String...p){return new OperationWorkflow.Actor(id,CELL,facility,Set.of(p));}
 private static String code(Runnable r){return assertThrows(WorkflowViolation.class,r::run).getMessage();}
 private static Map<String,Object> bi(String en,String fr){return Map.of("en",en,"fr",fr);}
 private static Map<String,Object> definition(){
  return Map.of("schemaVersion","1.0","layout",Map.of("columns",2),"sections",List.of(Map.of("key","main","title",bi("Summary","Résumé"),"fields",List.of(
   Map.of("key","reason","type","textarea","label",bi("Reason","Motif"),"required",true),
   Map.of("key","count","type","number","label",bi("Count","Nombre"),"validation",Map.of("min",1,"max",9)),
   Map.of("key","code","type","text","label",bi("Code","Code"),"validation",Map.of("pattern","(a+)+b")),
   Map.of("key","seen","type","date","label",bi("Seen on","Vu le")),
   Map.of("key","agreed","type","checkbox","label",bi("Agreed","Accepté")),
   Map.of("key","route","type","select","label",bi("Route","Voie"),"options",List.of(Map.of("value","x","label",bi("Way X","Voie X"))))))));
 }
 private OperationWorkflow.Item next(OperationWorkflow.Item i,String action,OperationWorkflow.Actor a,Map<String,Object> f){
  return store.transition(a,"M31",i.id(),new OperationsApi.TransitionItem(action,i.version(),f,UUID.randomUUID()));
 }
 private OperationWorkflow.Item create(String type,Map<String,Object> f){return store.create(maker,"M31",new OperationsApi.NewItem(type,f,UUID.randomUUID()));}
 private OperationWorkflow.Item current(UUID id){return store.one(checker,"M31",id);}
 private OperationWorkflow.Item template(){
  var t=create("TEMPLATE",Map.of("title","Summary form"));
  t=store.saveTemplateDefinition(maker,t.id(),t.version(),UUID.randomUUID(),definition());
  return next(next(t,"APPROVE",checker,Map.of()),"PUBLISH",checker,Map.of());
 }
 private String retention(){
  String code="RC-"+UUID.randomUUID().toString().substring(0,8);
  var rc=create("RETENTION_CODE",Map.of("title",code,"retentionCode",code,"retentionPeriodMonths",12,"reviewBasisRef","TEST-BASIS"));
  next(next(rc,"APPROVE",checker,Map.of()),"PUBLISH",checker,Map.of());
  return code;
 }
 private String evidence(OperationWorkflow.Item i,String action,String kind){
  String ref="REF-"+UUID.randomUUID().toString().substring(0,8);
  admin().update("INSERT INTO medicuria_operations.external_evidence (evidence_id,cell_id,facility_id,item_id,for_action,expected_version,"+
   "evidence_kind,external_ref,issuer_ref,approver_id,valid_from,valid_until,digest_sha256) VALUES(?,?,?,?,?,?,?,?,'synthetic-issuer',?,"+
   "clock_timestamp()-interval '1 minute',clock_timestamp()+interval '1 hour',repeat('b',64))",
   UUID.randomUUID(),CELL,fac,i.id(),action,i.version(),kind,ref,B);
  return ref;
 }
 private OperationWorkflow.Item draft(OperationWorkflow.Item tpl){
  return create("DOCUMENT",Map.of("title","Letter <b>1</b>","templateRef",tpl.id().toString(),"retentionCode",retention()));
 }
 private Map<String,Object> save(OperationWorkflow.Actor a,OperationWorkflow.Item d,String lang,Map<String,Object> v){
  return service.saveContent(a,d.id(),new SaveContent(v,lang,d.version(),UUID.randomUUID()));
 }
 private OperationWorkflow.Item sign(OperationWorkflow.Item d){return next(d,"SIGN",checker,Map.of("signatureRef",evidence(d,"SIGN","verified_signature")));}
 private OperationWorkflow.Item signed(String lang){
  var d=draft(template());
  save(maker,d,lang,Map.of("reason","Line 1\n<script>x</script>","route","x","agreed","true"));
  return sign(current(d.id()));
 }
 private static PrintRequest req(OperationWorkflow.Item d,long version,String kind){return new PrintRequest(version,d.version(),"Chart copy",kind,UUID.randomUUID());}
 private static long count(String table,UUID item){
  return admin().queryForObject("SELECT count(*) FROM medicuria_operations."+table+" WHERE item_id=?",Long.class,item);
 }

 @Test void storedRenditionIsWhatIsSignedAndWhatIsReleased(){
  ready();var d=signed("fr");
  String digest=(String)d.fields().get("contentDigest");
  String stored=admin().queryForObject("SELECT body_html FROM medicuria_operations.document_renditions WHERE item_id=?",String.class,d.id());
  var out=service.release(checker,d.id(),req(d,d.version(),"ORIGINAL"));
  String html=(String)out.get("html");
  assertEquals(digest,out.get("contentDigest"));assertEquals(store.sha(stored),digest);
  assertTrue(html.contains(stored),"the released page carries the signed bytes unchanged");
  assertFalse(html.contains("<script>"));assertTrue(html.contains("&lt;script&gt;")&&html.contains("Letter &lt;b&gt;1&lt;/b&gt;"));
  for(String s:List.of("<html lang=\"fr\">","Résumé","Voie X","Oui","PREMIER EXEMPLAIRE","Chart copy",(String)d.fields().get("signatureRef"),digest))
   assertTrue(html.contains(s),s);
  assertEquals("ORIGINAL",out.get("printKind"));assertEquals(1L,out.get("copyNumber"));assertEquals(false,out.get("replayed"));
  assertEquals(1,count("document_print_events",d.id()));assertEquals(1,count("document_print_releases",d.id()));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events a JOIN medicuria_operations.outbox o "+
   "ON o.event_id=a.event_id WHERE a.item_id=? AND a.action='PRINT' AND a.actor_id=?",Long.class,d.id(),B));
 }
 /** The letterhead of a signed document is the hospital profile, as on every other print; the print settings serve only where it is empty. */
 @Test void theLetterheadIsTheHospitalProfile(){
  ready();var d=signed("en");
  admin().update("INSERT INTO medicuria_operations.facility_profile_versions(cell_id,facility_id,version,hospital_name,address,phone,default_currency,default_language,date_format,time_format,change_reason,command_id,request_digest,changed_fields,changed_by) "+
   "VALUES(?,?,1,'Synthetic profile hospital','1 Test Road','+000 000','XAF','en','DD/MM/YYYY','24H','synthetic',?,repeat('a',64),ARRAY['hospital_name'],?)",CELL,fac,UUID.randomUUID(),B);
  String html=(String)service.release(checker,d.id(),req(d,d.version(),"ORIGINAL")).get("html");
  for(String s:List.of("Synthetic profile hospital","1 Test Road","+000 000"))assertTrue(html.contains(s),s);
 }
 /** The portal's client gets a signed document of the named patient; every other question has the same answer. */
 @Test void thePortalReadsOnlySignedDocumentsOfTheNamedPatient(){
  ready();UUID patient=UUID.randomUUID();var portal=actor(fac,UUID.randomUUID(),"documents:patient_portal_read");
  var d=create("DOCUMENT",Map.of("title","Discharge letter","templateRef",template().id().toString(),"retentionCode",retention(),"patientRef",patient.toString()));
  save(maker,d,"en",Map.of("reason","Rest at home","route","x","agreed","true"));
  assertEquals("not_found",code(()->service.portalDocument(portal,patient,d.id())),"not signed yet");
  assertEquals(List.of(),service.portalDocuments(portal,patient));
  sign(current(d.id()));
  var out=service.portalDocument(portal,patient,d.id());
  assertEquals("Discharge letter",out.get("title"));assertTrue(((String)out.get("html")).contains("Rest at home"));
  assertEquals(1,service.portalDocuments(portal,patient).size());assertFalse(service.portalDocuments(portal,patient).getFirst().containsKey("html"));
  assertEquals("not_found",code(()->service.portalDocument(portal,UUID.randomUUID(),d.id())),"another patient");
  assertEquals("not_found",code(()->service.portalDocument(actor(UUID.randomUUID(),B,"documents:patient_portal_read"),patient,d.id())),"another facility");
  assertEquals("capability_denied",code(()->service.portalDocument(checker,patient,d.id())),"no staff right opens this door");
 }
 @Test void aRepeatedCommandReturnsTheSamePrintEvenAfterOthersHavePrinted(){
  ready();var d=signed("en");long v=d.version();
  var first=req(d,v,"ORIGINAL");
  var a=service.release(checker,d.id(),first);
  var b=service.release(checker,d.id(),req(current(d.id()),v,"COPY"));
  var c=service.release(checker,d.id(),req(current(d.id()),v,"REPRINT"));
  var replay=service.release(checker,d.id(),first);
  assertEquals(a.get("printId"),replay.get("printId"));assertEquals(a.get("html"),replay.get("html"));assertEquals(true,replay.get("replayed"));
  assertEquals(List.of(1L,2L,3L),List.of(a.get("copyNumber"),b.get("copyNumber"),c.get("copyNumber")));
  assertTrue(((String)b.get("html")).contains("ADDITIONAL COPY")&&((String)c.get("html")).contains("REPRINT"));
  assertEquals(3,count("document_print_events",d.id()));
  assertEquals("idempotency_collision",code(()->service.release(checker,d.id(),new PrintRequest(v,first.expectedVersion(),"Other",first.printKind(),first.commandId()))));
  // first print and later prints cannot be mislabelled
  assertEquals("document_print_kind_invalid",code(()->service.release(checker,d.id(),req(current(d.id()),v,"ORIGINAL"))));
  assertEquals("document_print_kind_invalid",code(()->{var e=signed("en");service.release(checker,e.id(),req(e,e.version(),"COPY"));}));
  assertEquals("stale_version",code(()->service.release(checker,d.id(),req(d,v,"COPY"))));
  assertEquals(3,count("document_print_events",d.id()));
  var view=service.document(checker,d.id());
  assertEquals(List.of("REPRINT","COPY","ORIGINAL"),((List<?>)view.get("prints")).stream().map(x->((Map<?,?>)x).get("printKind")).toList());
 }
 @Test void theRecordedPrintPageIsShownOnlyToItsPrinterForAShortTime(){
  ready();var d=signed("en");
  var a=service.release(checker,d.id(),req(d,d.version(),"ORIGINAL"));UUID print=UUID.fromString((String)a.get("printId"));
  assertEquals(a.get("html"),service.printed(checker,d.id(),print).get("html"));
  assertEquals(1,count("document_print_events",d.id()),"showing the page records no print");
  assertEquals("not_found",code(()->service.printed(actor(fac,UUID.randomUUID(),"m31:print"),d.id(),print)));
  assertEquals("capability_denied",code(()->service.printed(maker,d.id(),print)));
  assertEquals("not_found",code(()->service.printed(actor(UUID.randomUUID(),B,"m31:print"),d.id(),print)));
  assertEquals("not_found",code(()->service.printed(checker,d.id(),UUID.randomUUID())));
 }
 @Test void concurrentRepeatsOfOneCommandRecordOnePrint()throws Exception{
  ready();var d=signed("en");var r=req(d,d.version(),"ORIGINAL");
  try(var pool=Executors.newFixedThreadPool(4)){
   var jobs=new ArrayList<Future<Map<String,Object>>>();
   for(int i=0;i<4;i++)jobs.add(pool.submit(()->service.release(checker,d.id(),r)));
   Set<Object> ids=new HashSet<>();for(var j:jobs)ids.add(j.get(30,TimeUnit.SECONDS).get("printId"));
   assertEquals(1,ids.size());
  }
  assertEquals(1,count("document_print_events",d.id()));
 }
 @Test void concurrentReprintsAreSeparateNumberedAuditedCopies()throws Exception{
  ready();var d=signed("en");long v=d.version();
  service.release(checker,d.id(),req(d,v,"ORIGINAL"));
  var stale=req(current(d.id()),v,"REPRINT");
  try(var pool=Executors.newFixedThreadPool(4)){
   var jobs=new ArrayList<Future<Map<String,Object>>>();
   for(int i=0;i<4;i++)jobs.add(pool.submit(()->{
    for(int n=0;n<40;n++)try{return service.release(checker,d.id(),req(current(d.id()),v,"REPRINT"));}
     catch(WorkflowViolation e){if(!"stale_version".equals(e.getMessage()))throw e;}
    throw new AssertionError("never admitted");}));
   var copies=new TreeSet<Long>();
   for(var j:jobs){
    var out=j.get(60,TimeUnit.SECONDS);long copy=(Long)out.get("copyNumber");copies.add(copy);
    String mark="REPRINT – copy no. "+copy;
    assertEquals(3,((String)out.get("html")).split(java.util.regex.Pattern.quote(mark),-1).length-1,"title, page header and page footer carry "+mark);
   }
   assertEquals(new TreeSet<>(List.of(2L,3L,4L,5L)),copies);
  }
  assertEquals(5,count("document_print_events",d.id()));assertEquals(5,count("document_print_releases",d.id()));
  assertEquals(5L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events a JOIN medicuria_operations.outbox o "+
   "ON o.event_id=a.event_id WHERE a.item_id=? AND a.action='PRINT'",Long.class,d.id()));
  // a reprint prepared before the others, or without the print permission, adds nothing
  assertEquals("stale_version",code(()->service.release(checker,d.id(),stale)));
  assertEquals("capability_denied",code(()->service.release(maker,d.id(),req(current(d.id()),v,"REPRINT"))));
  assertEquals(5,count("document_print_events",d.id()));
 }
 @Test void draftAmendedRevokedAndUnstoredDocumentsAreRefused(){
  ready();var tpl=template();var d=draft(tpl);var id=d.id();
  save(maker,d,"en",Map.of("reason","First"));
  var draft=current(id);
  assertEquals("document_not_signed",code(()->service.release(checker,id,req(draft,2,"ORIGINAL"))));
  var s=sign(draft);long v1=s.version();
  var r=req(s,v1,"ORIGINAL");service.release(checker,id,r);
  // amended content is prepared against the original template even after it retires; the signed version stays printable meanwhile
  next(tpl,"RETIRE",checker,Map.of());
  assertEquals("capability_denied",code(()->save(maker,current(id),"en",Map.of("reason","Second"))));
  assertEquals("invalid_document_content",code(()->save(checker,current(id),"fr",Map.of("reason","Second"))));
  var prepared=save(checker,current(id),"en",Map.of("reason","Second"));
  assertEquals(s.fields().get("contentDigest"),current(id).fields().get("contentDigest"));
  assertNull(service.document(checker,id).get("printRefusal"));
  var signed=current(id);String lineage=evidence(signed,"AMEND","document_lineage");
  var amended=next(signed,"AMEND",checker,Map.of("previousRef",lineage,"amendmentReason","fix","contentDigest",prepared.get("contentDigest"),"storageRef",prepared.get("storageRef")));
  assertEquals("document_version_superseded",code(()->service.release(checker,id,req(amended,v1,"COPY"))));
  assertEquals("document_version_superseded",code(()->service.release(checker,id,r)),"a replay does not outlive the version it printed");
  assertEquals("document_content_frozen",code(()->save(checker,amended,"en",Map.of("reason","Third"))));
  var again=next(amended,"RESIGN",checker,Map.of("signatureRef",evidence(amended,"RESIGN","verified_signature")));
  assertEquals("document_version_superseded",code(()->service.release(checker,id,req(again,v1,"COPY"))));
  var second=service.release(checker,id,req(again,again.version(),"ORIGINAL"));
  assertTrue(((String)second.get("html")).contains("Second"));assertEquals(1L,second.get("copyNumber"));
  long before=count("document_print_events",id);
  admin().update("UPDATE medicuria_operations.external_evidence SET revoked_at=clock_timestamp() WHERE item_id=? AND external_ref=?",id,again.fields().get("signatureRef"));
  assertEquals("document_signature_revoked",code(()->service.release(checker,id,req(current(id),again.version(),"COPY"))));
  assertEquals("document_signature_revoked",service.document(checker,id).get("printRefusal"));
  assertEquals(before,count("document_print_events",id));
  // a signed document whose digest was typed by staff has no stored bytes: refused, and nothing is recorded
  var bare=create("DOCUMENT",Map.of("title","Bare","templateRef",template().id().toString(),"contentDigest","a".repeat(64),
   "storageRef","s3-doc","retentionCode",retention(),"language","en"));
  var bs=sign(bare);
  assertEquals("document_rendition_not_stored",code(()->service.release(checker,bs.id(),req(bs,bs.version(),"ORIGINAL"))));
  assertEquals(0,count("document_print_events",bs.id()));
 }
 @Test void theServerDecidesPermissionAndScope(){
  ready();var d=signed("en");var r=req(d,d.version(),"ORIGINAL");
  assertEquals("capability_denied",code(()->service.release(maker,d.id(),r)));
  assertEquals("capability_denied",code(()->service.archive(actor(fac,B,"m31:print"),null,10,0)));
  assertEquals("capability_denied",code(()->service.content(actor(fac,B,"m31:read","m31:print"),d.id())));
  var elsewhere=actor(UUID.randomUUID(),B,"m31:print","m31:read");
  assertEquals("not_found",code(()->service.release(elsewhere,d.id(),r)));
  assertEquals("not_found",code(()->service.document(elsewhere,d.id())));
  assertTrue(service.archive(elsewhere,null,100,0).isEmpty());
  assertEquals("invalid_print_request",code(()->service.release(checker,d.id(),new PrintRequest(d.version(),d.version()," ","ORIGINAL",UUID.randomUUID()))));
  assertEquals(0,count("document_print_events",d.id()));
  var listed=service.archive(maker,"DOCUMENT_SIGNED",10,0);
  assertEquals(1,listed.size());
  assertEquals(false,((Map<?,?>)listed.getFirst().get("accessScope")).get("canPrint"));
  assertEquals(12,listed.getFirst().get("retentionPeriodMonths"));
  assertEquals(1,service.archive(maker,null,10,0).size());assertTrue(service.archive(maker,null,10,1).isEmpty());
 }
 @Test void contentIsValidatedAgainstTheTemplateAndSavedOnce(){
  ready();var d=draft(template());
  assertEquals("required_document_field_missing",code(()->save(maker,d,"en",Map.of())));
  for(Map<String,Object> bad:List.<Map<String,Object>>of(Map.of("reason","x","unknown","y"),Map.of("reason","x","count","12"),Map.of("reason","x","count","NaN"),
    Map.of("reason","x","seen","31/12/2026"),Map.of("reason","x","route","z"),Map.of("reason",7),Map.of("reason","x\u0000"),Map.of("reason","x","code","a".repeat(60))))
   assertEquals("invalid_document_content",code(()->save(maker,d,"en",bad)),bad.toString());
  var c=new SaveContent(Map.of("reason","x","count","3","code","aab"),"en",d.version(),UUID.randomUUID());
  var one=service.saveContent(maker,d.id(),c);
  assertEquals(one,service.saveContent(maker,d.id(),c));
  assertEquals(1,count("document_renditions",d.id()));
  assertEquals(one,service.content(maker,d.id()));
  assertEquals(one.get("contentDigest"),current(d.id()).fields().get("contentDigest"));
  assertEquals("stale_version",code(()->save(maker,d,"en",Map.of("reason","y"))));
 }
 @Test void theDatabaseKeepsRenditionsAndReleasesAppendOnlyAndBound(){
  ready();var d=signed("en");service.release(checker,d.id(),req(d,d.version(),"ORIGINAL"));
  for(String sql:List.of("UPDATE medicuria_operations.document_renditions SET body_html='x' WHERE item_id=?","DELETE FROM medicuria_operations.document_renditions WHERE item_id=?",
    "UPDATE medicuria_operations.document_print_releases SET print_kind='COPY' WHERE item_id=?","DELETE FROM medicuria_operations.document_print_releases WHERE item_id=?"))
   assertTrue(assertThrows(Exception.class,()->admin().update(sql,d.id())).getMessage().contains("m31_append_only_record"),sql);
  String copy="INSERT INTO medicuria_operations.document_renditions SELECT cell_id,facility_id,item_id,item_version+50,template_ref,template_definition_version,"+
   "language,render_version,field_schema_digest,field_values,body_html||'x',content_digest,created_by,created_at FROM medicuria_operations.document_renditions WHERE item_id=?";
  assertTrue(assertThrows(Exception.class,()->admin().update(copy,d.id())).getMessage().contains("m31_rendition_digest_mismatch"));
  // a print event without its matching rendition cannot be turned into a release
  next(current(d.id()),"PRINT",checker,Map.of("printPurpose","x"));
  String forged="INSERT INTO medicuria_operations.document_print_releases(print_id,cell_id,facility_id,item_id,document_version,rendition_version,content_digest,print_kind,copy_number,actor_id,command_id,request_hash) "+
   "SELECT print_id,cell_id,facility_id,item_id,document_version,2,repeat('c',64),'COPY',2,actor_id,gen_random_uuid(),repeat('c',64) FROM medicuria_operations.document_print_events WHERE item_id=? AND print_sequence=2";
  assertTrue(assertThrows(Exception.class,()->admin().update(forged,d.id())).getMessage().contains("m31_print_release_mismatch"));
  // the restricted role sees nothing without its scope
  for(String t:List.of("document_renditions","document_print_releases"))
   assertEquals(0L,new JdbcTemplate(ds).queryForObject("SELECT count(*) FROM medicuria_operations."+t,Long.class));
 }
 @Test void theGenericTransitionRouteCannotRecordAPrintWithoutItsRendition(){
  var api=new OperationsApi(null,null);
  assertEquals("document_print_release_required",code(()->api.transition("M31",UUID.randomUUID(),
   new OperationsApi.TransitionItem("PRINT",1,Map.of(),UUID.randomUUID()),null)));
 }

 /** Reception certification: the "prints from this desk" summary counts only the caller's facility, even for the same person elsewhere. */
 @Test void thePrintSummaryOfAnotherFacilityCountsNothingFromThisOne(){
  ready();var d=signed("en");
  java.time.Instant from=java.time.Instant.now().minusSeconds(3600);
  service.release(checker,d.id(),req(d,d.version(),"ORIGINAL"));
  java.time.Instant to=java.time.Instant.now().plusSeconds(3600);
  var home=service.printSummary(checker,from,to);
  assertTrue(((Number)home.get("mineTotal")).longValue()>=1,"the home facility counts the print");
  var elsewhere=service.printSummary(actor(UUID.randomUUID(),B,"m31:read"),from,to);
  assertEquals(0L,((Number)elsewhere.get("mineTotal")).longValue(),"the same person at another facility counts none of it");
  assertEquals(0L,((Number)elsewhere.get("facilityTotal")).longValue(),"another facility's total excludes this facility's prints");
 }
}
