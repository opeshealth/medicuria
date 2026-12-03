package org.medicuria.operations;

import java.util.*;
import java.util.concurrent.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.DocumentPrintService.SaveContent;
import org.medicuria.operations.DocumentSigningService.*;
import org.medicuria.operations.domain.*;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/** M31-S05 review, signature and amendment of stored content on real PostgreSQL through the restricted runtime role. Synthetic only. */
final class M31DocumentSigningPgTest {
 private static final UUID CELL=UUID.fromString("6e000000-0000-4000-8000-0000000000a1");
 private static final UUID A=UUID.fromString("6d200000-0000-4000-8000-0000000000a3");
 private static final UUID B=UUID.fromString("6d300000-0000-4000-8000-0000000000a4");
 private static final UUID ISSUER=UUID.fromString("6d400000-0000-4000-8000-0000000000a5");
 private final UUID fac=UUID.randomUUID();
 private final OperationWorkflow.Actor maker=actor(fac,A,"m31:create","m31:read");
 private final OperationWorkflow.Actor checker=actor(fac,B,"m31:approve","m31:publish","m31:retire","m31:sign","m31:amend","m31:print","m31:read");
 private final DataSource ds=new DriverManagerDataSource(System.getenv().getOrDefault("MEDICURIA_OPS_TEST_JDBC_URL","jdbc:postgresql://unset/unset"),
  System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
 private final OperationsStore store=new OperationsStore(new JdbcTemplate(ds),JsonMapper.builder().build(),
  new DataSourceTransactionManager(ds),"medicuria_operations_runtime");
 private final DocumentPrintService service=new DocumentPrintService(store,new JdbcTemplate(ds));
 private final DocumentSigningService signing=new DocumentSigningService(store,new JdbcTemplate(ds));
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private static JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private static OperationWorkflow.Actor actor(UUID facility,UUID id,String...p){return new OperationWorkflow.Actor(id,CELL,facility,Set.of(p));}
 private static String code(Runnable r){return assertThrows(WorkflowViolation.class,r::run).getMessage();}
 private static Map<String,Object> bi(String en,String fr){return Map.of("en",en,"fr",fr);}
 private static Map<String,Object> definition(){
  return Map.of("schemaVersion","1.0","layout",Map.of("columns",1),"sections",List.of(Map.of("key","main","title",bi("Summary","Résumé"),"fields",List.of(
   Map.of("key","reason","type","textarea","label",bi("Reason","Motif"),"required",true)))));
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
 private String evidence(OperationWorkflow.Item i,String action,String kind,Object digest){
  String ref="REF-"+UUID.randomUUID().toString().substring(0,8);
  admin().update("INSERT INTO medicuria_operations.external_evidence (evidence_id,cell_id,facility_id,item_id,for_action,expected_version,"+
   "evidence_kind,external_ref,issuer_ref,approver_id,valid_from,valid_until,digest_sha256) VALUES(?,?,?,?,?,?,?,?,'synthetic-issuer',?,"+
   "clock_timestamp()-interval '1 minute',clock_timestamp()+interval '1 hour',?)",
   UUID.randomUUID(),CELL,fac,i.id(),action,i.version(),kind,ref,ISSUER,digest);
  return ref;
 }
 private OperationWorkflow.Item draft(OperationWorkflow.Item tpl){
  return create("DOCUMENT",Map.of("title","Letter 1","templateRef",tpl.id().toString(),"retentionCode",retention()));
 }
 private Map<String,Object> save(OperationWorkflow.Actor a,OperationWorkflow.Item d,String lang,Map<String,Object> v){
  return service.saveContent(a,d.id(),new SaveContent(v,lang,d.version(),UUID.randomUUID()));
 }
 private static long count(String table,UUID item){
  return admin().queryForObject("SELECT count(*) FROM medicuria_operations."+table+" WHERE item_id=?",Long.class,item);
 }

 private OperationWorkflow.Item stored(String lang,String reason){
  var d=draft(template());save(maker,d,lang,Map.of("reason",reason));return current(d.id());
 }
 private Map<String,Object> review(OperationWorkflow.Actor a,OperationWorkflow.Item d){
  return signing.review(a,d.id(),new ReviewRequest(d.version(),UUID.randomUUID()));
 }
 private SignRequest signature(OperationWorkflow.Item d,String action,Object digest){
  return new SignRequest(d.version(),(String)digest,evidence(d,action,"verified_signature",digest),UUID.randomUUID());
 }
 private static long audits(UUID item,String action){
  return admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events a JOIN medicuria_operations.outbox o ON o.event_id=a.event_id "+
   "WHERE a.item_id=? AND a.action=?",Long.class,item,action);
 }

 @Test void theSignerIsHandedTheStoredBytesAndTheSignatureBindsTheirDigest(){
  ready();var d=stored("fr","Ligne 1\n<script>x</script>");
  String bytes=admin().queryForObject("SELECT body_html FROM medicuria_operations.document_renditions WHERE item_id=?",String.class,d.id());
  var open=new ReviewRequest(d.version(),UUID.randomUUID());
  var seen=signing.review(checker,d.id(),open);
  assertEquals(bytes,seen.get("html"));assertEquals(store.sha(bytes),seen.get("contentDigest"));assertEquals("fr",seen.get("language"));
  assertEquals(seen,signing.review(checker,d.id(),open));assertEquals(1,audits(d.id(),"REVIEW_FOR_SIGNATURE"));
  assertEquals(d.version(),current(d.id()).version(),"reviewing changes nothing");
  var request=signature(d,"SIGN",store.sha((String)seen.get("html")));
  var out=signing.sign(checker,d.id(),request);
  assertEquals("DOCUMENT_SIGNED",out.get("status"));
  assertEquals(out,signing.sign(checker,d.id(),request),"a repeated command signs once");
  assertEquals(1,audits(d.id(),"SIGN"));assertEquals(1,count("document_versions",d.id()));
  var version=admin().queryForMap("SELECT content_digest,signature_ref,actor_id,disposition FROM medicuria_operations.document_versions WHERE item_id=?",d.id());
  assertEquals(store.sha(bytes),version.get("content_digest"));assertEquals(request.signatureRef(),version.get("signature_ref"));assertEquals(B,version.get("actor_id"));
  assertNull(service.document(checker,d.id()).get("printRefusal"));
  assertEquals("idempotency_collision",code(()->signing.sign(checker,d.id(),new SignRequest(request.expectedVersion(),"f".repeat(64),request.signatureRef(),request.commandId()))));
 }
 @Test void signingIsRefusedWithoutAReviewByTheSameSignerOfTheCurrentContent(){
  ready();var d=stored("en","First");Object digest=d.fields().get("contentDigest");
  var signature=signature(d,"SIGN",digest);
  assertEquals("document_not_reviewed",code(()->signing.sign(checker,d.id(),signature)));
  review(actor(fac,ISSUER,"m31:sign"),d);
  assertEquals("document_not_reviewed",code(()->signing.sign(checker,d.id(),signature)),"another person's review does not count");
  review(checker,d);
  // what was displayed was not the stored content
  assertEquals("document_content_changed",code(()->signing.sign(checker,d.id(),signature(d,"SIGN","e".repeat(64)))));
  // the content changes after the review: the old request is stale and the new version needs its own review
  save(maker,d,"en",Map.of("reason","Second"));var changed=current(d.id());
  assertEquals("stale_version",code(()->signing.sign(checker,d.id(),signature)));
  assertEquals("document_content_changed",code(()->signing.sign(checker,d.id(),signature(changed,"SIGN",digest))));
  var next=signature(changed,"SIGN",changed.fields().get("contentDigest"));
  assertEquals("document_not_reviewed",code(()->signing.sign(checker,d.id(),next)));
  assertEquals("stale_version",code(()->review(checker,d)));
  // signature evidence issued for other bytes is refused and leaves nothing behind
  review(checker,changed);
  String other=evidence(changed,"SIGN","verified_signature","b".repeat(64));
  var mismatch=new SignRequest(changed.version(),next.contentDigest(),other,UUID.randomUUID());
  assertEquals("document_signature_digest_mismatch",code(()->signing.sign(checker,d.id(),mismatch)));
  assertEquals("trusted_evidence_required",code(()->signing.sign(checker,d.id(),new SignRequest(changed.version(),next.contentDigest(),"SIG-NONE",UUID.randomUUID()))));
  assertEquals("DOCUMENT_DRAFT",current(d.id()).status());assertEquals(0,count("document_versions",d.id()));assertEquals(0,audits(d.id(),"SIGN"));
  assertEquals("DOCUMENT_SIGNED",signing.sign(checker,d.id(),next).get("status"));
 }
 @Test void theStoredPageIsShownToItsAuthorAndToASignerWhoOpenedItForSignature(){
  ready();var d=stored("en","First");String digest=(String)d.fields().get("contentDigest");
  Object bytes=service.rendition(maker,d.id(),digest).get("html");assertEquals(digest,store.sha((String)bytes));
  var signer=actor(fac,B,"m31:sign","m31:read");
  assertEquals("capability_denied",code(()->service.rendition(signer,d.id(),digest)),"not before opening it for signature");
  review(signer,d);assertEquals(bytes,service.rendition(signer,d.id(),digest).get("html"));
  assertEquals("capability_denied",code(()->service.rendition(actor(fac,B,"m31:read"),d.id(),digest)));
  assertEquals("not_found",code(()->service.rendition(maker,d.id(),"f".repeat(64))));assertEquals("not_found",code(()->service.rendition(maker,d.id(),"x")));
  assertEquals("not_found",code(()->service.rendition(actor(UUID.randomUUID(),A,"m31:create"),d.id(),digest)));
 }
 @Test void contentThatWasNeverStoredCannotBeReviewedOrSigned(){
  ready();var bare=create("DOCUMENT",Map.of("title","Bare","templateRef",template().id().toString(),"contentDigest","a".repeat(64),
   "storageRef","s3-doc","retentionCode",retention(),"language","en"));
  assertEquals("document_rendition_not_stored",code(()->review(checker,bare)));
  assertEquals("document_rendition_not_stored",code(()->signing.sign(checker,bare.id(),signature(bare,"SIGN","a".repeat(64)))));
  var empty=draft(template());
  assertEquals("invalid_document_digest",code(()->review(checker,empty)));
  assertEquals(0,audits(bare.id(),"REVIEW_FOR_SIGNATURE"));assertEquals(0,count("document_versions",bare.id()));
 }
 @Test void theServerDecidesPermissionAndScope(){
  ready();var d=stored("en","First");var request=signature(d,"SIGN",d.fields().get("contentDigest"));
  assertEquals("capability_denied",code(()->review(maker,d)));
  assertEquals("capability_denied",code(()->signing.sign(maker,d.id(),request)));
  assertEquals("capability_denied",code(()->signing.amend(maker,d.id(),new AmendRequest(d.version(),"x","y",UUID.randomUUID()))));
  var elsewhere=actor(UUID.randomUUID(),B,"m31:sign","m31:amend");
  assertEquals("not_found",code(()->review(elsewhere,d)));assertEquals("not_found",code(()->signing.sign(elsewhere,d.id(),request)));
  assertEquals("not_found",code(()->signing.amend(elsewhere,d.id(),new AmendRequest(d.version(),"x","y",UUID.randomUUID()))));
  assertEquals("record_type_denied",code(()->review(checker,template())));
  assertEquals("invalid_signing_request",code(()->signing.sign(checker,d.id(),new SignRequest(d.version(),"typed","SIG",UUID.randomUUID()))));
  assertEquals(0,audits(d.id(),"REVIEW_FOR_SIGNATURE"));
 }
 @Test void anAmendmentTakesItsDigestFromTheStoredContentAndIsSignedAfterItsOwnReview(){
  ready();var d=stored("en","First");review(checker,d);
  signing.sign(checker,d.id(),signature(d,"SIGN",d.fields().get("contentDigest")));
  var signed=current(d.id());
  assertEquals("document_amendment_not_stored",code(()->signing.amend(checker,d.id(),
   new AmendRequest(signed.version(),"fix",evidence(signed,"AMEND","document_lineage","b".repeat(64)),UUID.randomUUID()))));
  save(checker,signed,"en",Map.of("reason","First"));var same=current(d.id());
  assertEquals("amendment_must_change_content",code(()->signing.amend(checker,d.id(),
   new AmendRequest(same.version(),"fix",evidence(same,"AMEND","document_lineage","b".repeat(64)),UUID.randomUUID()))));
  save(checker,same,"en",Map.of("reason","Second"));var prepared=current(d.id());
  assertEquals("document_not_signable",code(()->review(checker,prepared)));
  var request=new AmendRequest(prepared.version(),"fix",evidence(prepared,"AMEND","document_lineage","b".repeat(64)),UUID.randomUUID());
  var out=signing.amend(checker,d.id(),request);
  assertEquals(out,signing.amend(checker,d.id(),request));assertEquals(1,audits(d.id(),"AMEND"));
  String bytes=admin().queryForObject("SELECT body_html FROM medicuria_operations.document_renditions WHERE item_id=? ORDER BY item_version DESC LIMIT 1",String.class,d.id());
  assertEquals(store.sha(bytes),out.get("contentDigest"));assertTrue(bytes.contains("Second"));
  var amended=current(d.id());
  assertEquals("m31-document-rendition:"+d.id()+":"+prepared.version(),amended.fields().get("storageRef"));
  var resign=signature(amended,"RESIGN",out.get("contentDigest"));
  assertEquals("document_not_reviewed",code(()->signing.sign(checker,d.id(),resign)));
  var seen=review(checker,amended);
  assertEquals(bytes,seen.get("html"));assertEquals("fix",seen.get("amendmentReason"));
  var again=signing.sign(checker,d.id(),resign);assertEquals(again,signing.sign(checker,d.id(),resign));
  assertEquals(List.of("SIGNED","AMENDMENT","RESIGNED"),admin().queryForList("SELECT disposition FROM medicuria_operations.document_versions WHERE item_id=? ORDER BY document_version",String.class,d.id()));
 }
 @Test void concurrentSignaturesProduceOneSignedVersion()throws Exception{
  ready();var d=stored("en","First");review(checker,d);
  var requests=new ArrayList<SignRequest>();for(int i=0;i<4;i++)requests.add(signature(d,"SIGN",d.fields().get("contentDigest")));
  var codes=new ArrayList<String>();
  try(var pool=Executors.newFixedThreadPool(4)){
   var jobs=new ArrayList<Future<String>>();
   for(var r:requests)jobs.add(pool.submit(()->{try{return (String)signing.sign(checker,d.id(),r).get("status");}catch(WorkflowViolation e){return e.getMessage();}}));
   for(var j:jobs)codes.add(j.get(60,TimeUnit.SECONDS));
  }
  assertEquals(1,Collections.frequency(codes,"DOCUMENT_SIGNED"),codes.toString());
  assertEquals(1,count("document_versions",d.id()));assertEquals(1,audits(d.id(),"SIGN"));
 }
 @Test void theGenericTransitionRouteCannotSignOrAmendFromATypedDigest(){
  var api=new OperationsApi(null,null);
  for(String action:List.of("SIGN","RESIGN","AMEND"))assertEquals("document_signing_review_required",code(()->api.transition("M31",UUID.randomUUID(),
   new OperationsApi.TransitionItem(action,1,Map.of("contentDigest","a".repeat(64)),UUID.randomUUID()),null)));
 }
}
