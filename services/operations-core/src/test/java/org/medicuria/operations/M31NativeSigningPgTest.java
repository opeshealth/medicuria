package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.spec.X509EncodedKeySpec;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.DocumentPrintService.*;
import org.medicuria.operations.NativeSigningService.*;
import org.medicuria.operations.domain.*;
import static org.junit.jupiter.api.Assertions.*;

/** Native signatures on real PostgreSQL through the restricted runtime role. Synthetic people, keys and content only. */
final class M31NativeSigningPgTest {
 private static final UUID CELL=UUID.fromString("6e000000-0000-4000-8000-0000000000b1");
 private final UUID fac=UUID.randomUUID(),author=UUID.randomUUID(),signer=UUID.randomUUID(),second=UUID.randomUUID(),officer=UUID.randomUUID();
 private final OperationWorkflow.Actor maker=actor(fac,author,"m31:create","m31:read"),checker=actor(fac,signer,"m31:approve","m31:publish","m31:sign","m31:amend","m31:print","m31:read"),
  counter=actor(fac,second,"m31:sign","m31:read"),approver=actor(fac,officer,"m31:approve","m31:read");
 private final DataSource ds=new DriverManagerDataSource(System.getenv().getOrDefault("MEDICURIA_OPS_TEST_JDBC_URL","jdbc:postgresql://unset/unset"),
  System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
 private final OperationsStore store=new OperationsStore(new JdbcTemplate(ds),NativeSigningFixture.JSON,new DataSourceTransactionManager(ds),"medicuria_operations_runtime");
 private final DocumentPrintService service=new DocumentPrintService(store,new JdbcTemplate(ds));
 private final DocumentSigningService reviews=new DocumentSigningService(store,new JdbcTemplate(ds));
 private final SigningKeys keys=NativeSigningFixture.keys();
 private final NativeSigningService signing=new NativeSigningService(store,new JdbcTemplate(ds),keys);
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private static JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private static OperationWorkflow.Actor actor(UUID facility,UUID id,String...p){return new OperationWorkflow.Actor(id,CELL,facility,Set.of(p));}
 private static String code(Runnable r){return assertThrows(WorkflowViolation.class,r::run).getMessage();}
 private static CommandRequest cmd(){return new CommandRequest(UUID.randomUUID());}
 private static RevokeRequest reason(String r){return new RevokeRequest(r,UUID.randomUUID());}
 private static long count(String sql,Object...a){return admin().queryForObject("SELECT count(*) FROM medicuria_operations."+sql,Long.class,a);}
 private OperationWorkflow.Item next(OperationWorkflow.Item i,String action,OperationWorkflow.Actor a,Map<String,Object> f){
  return store.transition(a,"M31",i.id(),new OperationsApi.TransitionItem(action,i.version(),f,UUID.randomUUID()));
 }
 private OperationWorkflow.Item create(String type,Map<String,Object> f){return store.create(maker,"M31",new OperationsApi.NewItem(type,f,UUID.randomUUID()));}
 private OperationWorkflow.Item now(OperationWorkflow.Item i){return store.one(checker,"M31",i.id());}
 private OperationWorkflow.Item stored(String text){
  var t=create("TEMPLATE",Map.of("title","Letter"));
  t=store.saveTemplateDefinition(maker,t.id(),t.version(),UUID.randomUUID(),Map.of("schemaVersion","1.0","layout",Map.of("columns",1),"sections",List.of(Map.of("key","main",
   "title",Map.of("en","Summary","fr","Résumé"),"fields",List.of(Map.of("key","reason","type","textarea","label",Map.of("en","Reason","fr","Motif"),"required",true))))));
  t=next(next(t,"APPROVE",checker,Map.of()),"PUBLISH",checker,Map.of());
  String rc="RC-"+UUID.randomUUID().toString().substring(0,8);
  next(next(create("RETENTION_CODE",Map.of("title",rc,"retentionCode",rc,"retentionPeriodMonths",12,"reviewBasisRef","TEST-BASIS")),"APPROVE",checker,Map.of()),"PUBLISH",checker,Map.of());
  var d=create("DOCUMENT",Map.of("title","Letter 1","templateRef",t.id().toString(),"retentionCode",rc));
  service.saveContent(maker,d.id(),new SaveContent(Map.of("reason",text),"fr",d.version(),UUID.randomUUID()));
  return now(d);
 }
 private void save(OperationWorkflow.Actor a,SigningSettings v){signing.saveSettings(a,new SettingsRequest((Long)signing.settings(a).get("version"),v,UUID.randomUUID()));}
 private void defaults(){if((Long)signing.settings(approver).get("version")==0)save(approver,NativeSigningFixture.settings(0,List.of()));}
 private UUID key(OperationWorkflow.Actor a){
  defaults();
  UUID id=UUID.fromString((String)signing.request(a,cmd()).get("credentialId"));
  signing.decide(approver,id,new DecisionRequest(true,30,UUID.randomUUID()));return id;
 }
 private OperationWorkflow.Item reviewed(OperationWorkflow.Item d){reviews.review(checker,d.id(),new DocumentSigningService.ReviewRequest(d.version(),UUID.randomUUID()));return d;}
 private SignRequest by(OperationWorkflow.Actor a,OperationWorkflow.Item d){
  return new SignRequest(d.version(),(String)d.fields().get("contentDigest"),NativeSigningFixture.attest(a,"OTHER","SYNTHETIC_SIGN"),UUID.randomUUID());
 }
 private SignRequest with(OperationWorkflow.Item d,String attestation){return new SignRequest(d.version(),(String)d.fields().get("contentDigest"),attestation,UUID.randomUUID());}
 @SuppressWarnings("unchecked") private List<Map<String,Object>> list(OperationWorkflow.Item d){return (List<Map<String,Object>>)signing.documentSignatures(checker,d.id()).get("signatures");}
 private List<String> states(OperationWorkflow.Item d){return list(d).stream().map(s->s.get("role")+":"+s.get("status")).toList();}
 private OperationWorkflow.Item signed(){var d=reviewed(stored("Premier"));signing.signDocument(checker,d.id(),by(checker,d));return now(d);}

 @Test void aKeyIsActivatedByASecondPersonAndItsPrivateHalfIsNeverStoredInClear()throws Exception{
  ready();var first=cmd();var k=signing.request(checker,first);UUID id=UUID.fromString((String)k.get("credentialId"));
  assertEquals("REQUESTED",k.get("status"));assertEquals(k.get("credentialId"),signing.request(checker,first).get("credentialId"));
  assertEquals("signer_credential_exists",code(()->signing.request(checker,cmd())));
  assertEquals("second_person_required",code(()->signing.decide(checker,id,new DecisionRequest(true,30,UUID.randomUUID()))),"not by the signer, even with m31:approve");
  assertEquals("capability_denied",code(()->signing.decide(counter,id,new DecisionRequest(true,30,UUID.randomUUID()))));
  for(var bad:List.of(new DecisionRequest(true,366,UUID.randomUUID()),new DecisionRequest(true,null,UUID.randomUUID()),new DecisionRequest(false,3,UUID.randomUUID())))
   assertEquals("invalid_signing_request",code(()->signing.decide(approver,id,bad)));
  assertEquals("ACTIVE",signing.decide(approver,id,new DecisionRequest(true,30,UUID.randomUUID())).get("status"));
  assertEquals("signer_credential_decided",code(()->signing.decide(approver,id,new DecisionRequest(false,null,UUID.randomUUID()))));
  var row=admin().queryForMap("SELECT public_key,wrapped_key FROM medicuria_operations.m31_signer_credentials WHERE credential_id=?",id);
  assertThrows(GeneralSecurityException.class,()->KeyFactory.getInstance("Ed25519").generatePrivate(new java.security.spec.PKCS8EncodedKeySpec((byte[])row.get("wrapped_key"))));
  assertEquals(List.of(),((List<?>)signing.credentials(actor(UUID.randomUUID(),officer,"m31:approve")).get("credentials")),"another facility sees nothing");
  assertEquals(0,((List<?>)signing.credentials(counter).get("credentials")).size(),"another signer sees nothing");
  assertEquals("capability_denied",code(()->signing.request(maker,cmd())));
  assertEquals(2,count("m31_signing_audit_events a JOIN medicuria_operations.m31_signing_outbox o USING(event_id) WHERE a.subject_id=?",id));
 }
 @Test void aSignatureCoversTheStoredBytesAndVerifiesWithPublicMaterialOnly()throws Exception{
  ready();key(checker);var d=reviewed(stored("Ligne <1>"));var request=by(checker,d);
  var out=signing.signDocument(checker,d.id(),request);assertEquals("DOCUMENT_SIGNED",out.get("status"));
  assertEquals(out,signing.signDocument(checker,d.id(),request),"a repeated command signs once");assertEquals(1,count("m31_signatures WHERE subject_id=?",d.id()));
  assertEquals("idempotency_collision",code(()->signing.signDocument(checker,d.id(),new SignRequest(request.expectedVersion(),"f".repeat(64),request.attestation(),request.commandId()))));
  var s=list(d).getFirst();assertEquals("VALID",s.get("status"));assertEquals("SYNTHETIC_SIGN",s.get("privilege"));
  // the check repeated without any Medicuria code
  String bytes=admin().queryForObject("SELECT body_html FROM medicuria_operations.document_renditions WHERE item_id=?",String.class,d.id());
  String digest=HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes.getBytes(StandardCharsets.UTF_8)));
  assertTrue(((String)s.get("payload")).contains("\nsha256:"+digest+"\n"));
  var v=Signature.getInstance("Ed25519");v.initVerify(KeyFactory.getInstance("Ed25519").generatePublic(new X509EncodedKeySpec(Base64.getDecoder().decode((String)s.get("publicKey")))));
  v.update(((String)s.get("payload")).getBytes(StandardCharsets.UTF_8));assertTrue(v.verify(Base64.getDecoder().decode((String)s.get("signature"))));
  // the archive accepts it and the print names it as an internal signature
  assertNull(service.document(checker,d.id()).get("printRefusal"));var item=now(d);
  String page=(String)service.release(checker,d.id(),new PrintRequest(item.version(),item.version(),"Patient copy","ORIGINAL",UUID.randomUUID())).get("html");
  assertTrue(page.contains("Signature numérique interne")&&page.contains("native:"+s.get("signatureId")));
  for(String sql:List.of("UPDATE medicuria_operations.m31_signatures SET content_digest=content_digest","DELETE FROM medicuria_operations.m31_signatures","DELETE FROM medicuria_operations.m31_signer_credentials",
    "TRUNCATE medicuria_operations.m31_signature_revocations","UPDATE medicuria_operations.m31_signer_credentials SET public_key=wrap_iv"))
   assertThrows(DataAccessException.class,()->admin().execute(sql),sql);
 }
 @Test void theServerRefusesWithoutReviewPrivilegeKeyOrTrustedTime(){
  ready();defaults();var d=stored("Premier");
  assertEquals("document_not_reviewed",code(()->signing.signDocument(checker,d.id(),by(checker,d))));reviewed(d);
  assertEquals("signer_credential_missing",code(()->signing.signDocument(checker,d.id(),by(checker,d))));UUID key=key(checker);
  assertEquals("capability_denied",code(()->signing.signDocument(maker,d.id(),by(maker,d))));
  assertEquals("not_found",code(()->signing.signDocument(actor(UUID.randomUUID(),signer,"m31:sign"),d.id(),by(checker,d))));
  assertEquals("document_content_changed",code(()->signing.signDocument(checker,d.id(),new SignRequest(d.version(),"e".repeat(64),NativeSigningFixture.attest(checker,"SYNTHETIC_SIGN"),UUID.randomUUID()))));
  assertEquals("stale_version",code(()->signing.signDocument(checker,d.id(),new SignRequest(d.version()-1,(String)d.fields().get("contentDigest"),"x",UUID.randomUUID()))));
  assertEquals("signing_privilege_missing",code(()->signing.signDocument(checker,d.id(),with(d,NativeSigningFixture.attest(checker,"SYNTHETIC_OPERATE")))));
  Instant t=Instant.now();
  for(String bad:List.of("x","a.b.c",NativeSigningFixture.attest(NativeSigningFixture.STRANGER,checker,t,60,Map.of(),"SYNTHETIC_SIGN"),NativeSigningFixture.attest(counter,"SYNTHETIC_SIGN"),
    NativeSigningFixture.attest(NativeSigningFixture.M05,checker,t.minusSeconds(61),60,Map.of(),"SYNTHETIC_SIGN"),NativeSigningFixture.attest(NativeSigningFixture.M05,checker,t,3600,Map.of(),"SYNTHETIC_SIGN"),
    NativeSigningFixture.attest(NativeSigningFixture.M05,checker,t.plusSeconds(30),60,Map.of(),"SYNTHETIC_SIGN"),NativeSigningFixture.attest(NativeSigningFixture.M05,checker,t,60,Map.of("cell",UUID.randomUUID().toString()),"SYNTHETIC_SIGN"),
    NativeSigningFixture.attest(NativeSigningFixture.M05,checker,t,60,Map.of("facility",UUID.randomUUID().toString()),"SYNTHETIC_SIGN"),NativeSigningFixture.attest(NativeSigningFixture.M05,checker,t,60,Map.of("aud","other"),"SYNTHETIC_SIGN")))
   assertEquals("signing_attestation_invalid",code(()->signing.signDocument(checker,d.id(),with(d,bad))));
  var slow=new NativeSigningService(store,new JdbcTemplate(ds),keys,Clock.offset(Clock.systemUTC(),Duration.ofSeconds(-8)));
  assertEquals("signing_clock_fault",code(()->slow.signDocument(checker,d.id(),by(checker,d))));
  var off=new NativeSigningService(store,new JdbcTemplate(ds),NativeSigningFixture.unconfigured());
  assertEquals("native_signing_not_configured",code(()->off.signDocument(checker,d.id(),by(checker,d))));assertEquals("native_signing_not_configured",code(()->off.request(counter,cmd())));
  // a wrapping key that is not the one used at enrolment cannot open the signer's key
  var other=new NativeSigningService(store,new JdbcTemplate(ds),NativeSigningFixture.keys());
  assertEquals("native_signing_unavailable",code(()->other.signDocument(checker,d.id(),by(checker,d))));
  // a reference to a native signature that was never made is not evidence, and the external route does not accept the prefix either
  assertEquals("trusted_evidence_required",code(()->reviews.sign(checker,d.id(),new DocumentSigningService.SignRequest(d.version(),(String)d.fields().get("contentDigest"),"native:"+UUID.randomUUID(),UUID.randomUUID()))));
  signing.revokeKey(checker,key,reason("PRIVILEGE_ENDED"));assertEquals("signer_credential_missing",code(()->signing.signDocument(checker,d.id(),by(checker,d))));
  assertEquals(0,count("m31_signatures WHERE facility_id=?",fac));assertEquals("DOCUMENT_DRAFT",now(d).status());
 }
 @Test void anotherPersonMayCountersignTheVersionInForceAfterReadingIt(){
  ready();key(checker);key(counter);var d=signed();
  var review=new DocumentSigningService.ReviewRequest(d.version(),UUID.randomUUID());
  assertEquals("document_not_reviewed",code(()->signing.countersign(counter,d.id(),by(counter,d))));
  assertEquals("second_person_required",code(()->signing.reviewForCountersignature(checker,d.id(),review)));
  assertEquals("capability_denied",code(()->service.rendition(counter,d.id(),(String)d.fields().get("contentDigest"))));
  var seen=signing.reviewForCountersignature(counter,d.id(),review);assertEquals(seen,signing.reviewForCountersignature(counter,d.id(),review));
  assertEquals(seen.get("html"),service.rendition(counter,d.id(),(String)d.fields().get("contentDigest")).get("html"));
  var request=by(counter,d);var out=signing.countersign(counter,d.id(),request);assertEquals(out,signing.countersign(counter,d.id(),request));
  assertEquals("signature_already_recorded",code(()->signing.countersign(counter,d.id(),by(counter,d))));
  assertEquals(List.of("AUTHOR:VALID","COUNTERSIGN:VALID"),states(d));assertEquals(d.version(),now(d).version(),"the document does not change");
  // withdrawing the countersignature leaves the author signature and printing alone
  String id=(String)out.get("signatureId");
  assertEquals("not_found",code(()->signing.revokeSignature(actor(fac,UUID.randomUUID(),"m31:sign"),UUID.fromString(id),reason("SIGNED_IN_ERROR"))));
  signing.revokeSignature(counter,UUID.fromString(id),reason("SIGNED_IN_ERROR"));assertEquals("signature_already_revoked",code(()->signing.revokeSignature(counter,UUID.fromString(id),reason("WRONG_CONTENT"))));
  assertEquals(List.of("AUTHOR:VALID","COUNTERSIGN:REVOKED"),states(d));assertNull(service.document(checker,d.id()).get("printRefusal"));
 }
 @Test void revocationStopsPrintingAndAnAmendmentNeedsItsOwnSignature(){
  ready();UUID key=key(checker);var d=signed();String id=(String)list(d).getFirst().get("signatureId");
  signing.revokeSignature(approver,UUID.fromString(id),reason("WRONG_CONTENT"));
  assertEquals("document_signature_revoked",service.document(checker,d.id()).get("printRefusal"));
  assertEquals("document_signature_revoked",code(()->service.release(checker,d.id(),new PrintRequest(d.version(),d.version(),"x","ORIGINAL",UUID.randomUUID()))));
  service.saveContent(checker,d.id(),new SaveContent(Map.of("reason","Second"),"fr",d.version(),UUID.randomUUID()));var prepared=now(d);
  String lineage="LIN-"+UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.external_evidence (evidence_id,cell_id,facility_id,item_id,for_action,expected_version,evidence_kind,external_ref,issuer_ref,approver_id,valid_from,valid_until,digest_sha256) "+
   "VALUES(?,?,?,?,'AMEND',?,'document_lineage',?,'synthetic-issuer',?,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '1 hour',?)",UUID.randomUUID(),CELL,fac,d.id(),prepared.version(),lineage,officer,"b".repeat(64));
  reviews.amend(checker,d.id(),new DocumentSigningService.AmendRequest(prepared.version(),"fix",lineage,UUID.randomUUID()));
  var amended=now(d);assertEquals("document_version_superseded",service.document(checker,d.id()).get("printRefusal"));
  assertEquals("document_not_reviewed",code(()->signing.signDocument(checker,d.id(),by(checker,amended))));
  reviewed(amended);signing.signDocument(checker,d.id(),by(checker,amended));
  assertEquals(List.of("AUTHOR:VALID","AUTHOR:REVOKED"),states(d));assertNull(service.document(checker,d.id()).get("printRefusal"));
  // an ordinary end of the key keeps earlier signatures; a leak reported later does not
  signing.revokeKey(checker,key,reason("SIGNER_LEFT"));assertEquals("AUTHOR:VALID",states(d).getFirst());assertNull(service.document(checker,d.id()).get("printRefusal"));
  assertEquals("signer_credential_decided",code(()->signing.revokeKey(approver,key,reason("REPLACED"))));
  signing.revokeKey(approver,key,reason("KEY_COMPROMISE"));assertEquals("AUTHOR:KEY_COMPROMISED",states(d).getFirst());
  assertEquals("document_signature_revoked",service.document(checker,d.id()).get("printRefusal"));
 }
 @Test void verificationDetectsChangedEvidenceAndAnExpiredKeyCannotSign(){
  ready();UUID key=key(checker);var d=signed();
  var db=admin();
  db.execute("ALTER TABLE medicuria_operations.document_renditions DISABLE TRIGGER USER");
  try{db.update("UPDATE medicuria_operations.document_renditions SET body_html=body_html||' ' WHERE item_id=?",d.id());assertEquals(List.of("AUTHOR:INVALID"),states(d));}
  finally{db.update("UPDATE medicuria_operations.document_renditions SET body_html=left(body_html,-1) WHERE item_id=?",d.id());db.execute("ALTER TABLE medicuria_operations.document_renditions ENABLE TRIGGER USER");}
  assertEquals(List.of("AUTHOR:VALID"),states(d));
  db.execute("ALTER TABLE medicuria_operations.m31_signatures DISABLE TRIGGER USER");
  try{db.update("UPDATE medicuria_operations.m31_signatures SET privilege_code='FORGED' WHERE subject_id=?",d.id());assertEquals(List.of("AUTHOR:INVALID"),states(d));}
  finally{db.update("UPDATE medicuria_operations.m31_signatures SET privilege_code='SYNTHETIC_SIGN' WHERE subject_id=?",d.id());db.execute("ALTER TABLE medicuria_operations.m31_signatures ENABLE TRIGGER USER");}
  db.execute("ALTER TABLE medicuria_operations.m31_signer_credentials DISABLE TRIGGER USER");
  try{db.update("UPDATE medicuria_operations.m31_signer_credentials SET decided_at=clock_timestamp()-interval '2 days',valid_until=clock_timestamp()-interval '1 second' WHERE credential_id=?",key);}
  finally{db.execute("ALTER TABLE medicuria_operations.m31_signer_credentials ENABLE TRIGGER USER");}
  var fresh=reviewed(stored("Autre"));assertEquals("signer_credential_missing",code(()->signing.signDocument(checker,fresh.id(),by(checker,fresh))));
  assertEquals(List.of("AUTHOR:VALID"),states(d),"a signature made while the key was valid stays valid");
  key(checker);assertEquals("DOCUMENT_SIGNED",signing.signDocument(checker,fresh.id(),by(checker,fresh)).get("status"),"the replacement key is accepted");
 }
 @Test void concurrentSignaturesAndAKeyRevocationLeaveOneConsistentResult()throws Exception{
  ready();UUID key=key(checker);var d=reviewed(stored("Premier"));var codes=new ArrayList<String>();
  try(var pool=Executors.newFixedThreadPool(5)){
   var jobs=new ArrayList<Future<String>>();
   for(int i=0;i<4;i++)jobs.add(pool.submit(()->{try{return (String)signing.signDocument(checker,d.id(),by(checker,d)).get("status");}catch(WorkflowViolation e){return e.getMessage();}}));
   var revoke=pool.submit(()->signing.revokeKey(approver,key,reason("SIGNER_LEFT")));
   for(var j:jobs)codes.add(j.get(60,TimeUnit.SECONDS));
   revoke.get(60,TimeUnit.SECONDS);
  }
  long signed=Collections.frequency(codes,"DOCUMENT_SIGNED");assertTrue(signed<=1,codes.toString());
  assertEquals(signed,count("m31_signatures WHERE subject_id=?",d.id()));assertEquals(signed,count("document_versions WHERE item_id=?",d.id()));
  assertTrue(Set.of("DOCUMENT_SIGNED","stale_version","document_not_signable","signer_credential_missing").containsAll(codes),codes.toString());
 }
 @Test void theFacilityDecidesWhoSignsHowManyCountersignWhichProviderAndTheLetterhead(){
  ready();var blank=signing.settings(approver);assertEquals(0L,blank.get("version"));
  // without settings no privilege signs; a change applies at once, to this facility only
  signing.decide(approver,UUID.fromString((String)signing.request(checker,cmd()).get("credentialId")),new DecisionRequest(true,30,UUID.randomUUID()));
  var d=reviewed(stored("Premier"));assertEquals("signing_privilege_missing",code(()->signing.signDocument(checker,d.id(),by(checker,d))));
  assertEquals("capability_denied",code(()->signing.saveSettings(counter,new SettingsRequest(0L,NativeSigningFixture.settings(0,List.of()),UUID.randomUUID()))));
  var first=new SettingsRequest(0L,NativeSigningFixture.settings(1,List.of()),UUID.randomUUID());
  signing.saveSettings(approver,first);assertEquals(1L,signing.saveSettings(approver,first).get("version"),"a repeated command changes once");
  assertEquals("stale_version",code(()->signing.saveSettings(approver,new SettingsRequest(0L,first.settings(),UUID.randomUUID()))));
  assertEquals(0L,signing.settings(actor(UUID.randomUUID(),officer,"m31:approve")).get("version"));
  signing.signDocument(checker,d.id(),by(checker,d));assertEquals("document_countersignature_missing",service.document(checker,d.id()).get("printRefusal"));
  key(counter);var now=now(d);signing.reviewForCountersignature(counter,d.id(),new DocumentSigningService.ReviewRequest(now.version(),UUID.randomUUID()));
  signing.countersign(counter,d.id(),by(counter,now));assertNull(service.document(checker,d.id()).get("printRefusal"));
  var release=new PrintRequest(now.version(),now.version(),"x","ORIGINAL",UUID.randomUUID());
  String page=(String)service.release(checker,d.id(),release).get("html");assertTrue(page.contains("Hôpital synthétique")&&page.contains("Pied de page"));
  // the rule of a template goes before the general rule
  var e=reviewed(stored("Autre"));var rule=new SigningSettings.Rule(UUID.fromString((String)e.fields().get("templateRef")),List.of("CHIEF"),List.of(),0);
  save(approver,NativeSigningFixture.settings(0,List.of(rule)));assertEquals("signing_privilege_missing",code(()->signing.signDocument(checker,e.id(),by(checker,e))));
  // provider choice, and the longest validity of a key
  var b=new SigningSettings.Branding("B","B","","","","");
  save(approver,new SigningSettings(false,false,10,List.of(),List.of(),b));
  assertEquals("signature_provider_disabled",code(()->signing.signDocument(checker,e.id(),by(checker,e))));
  assertEquals("signature_provider_disabled",code(()->reviews.sign(checker,e.id(),new DocumentSigningService.SignRequest(e.version(),(String)e.fields().get("contentDigest"),"EXT-1",UUID.randomUUID()))));
  UUID open=UUID.fromString((String)signing.request(actor(fac,UUID.randomUUID(),"m31:sign"),cmd()).get("credentialId"));
  assertEquals("signer_key_validity_too_long",code(()->signing.decide(approver,open,new DecisionRequest(true,11,UUID.randomUUID()))));
  assertTrue(((String)service.release(checker,d.id(),release).get("html")).contains("Hôpital synthétique"),"a repeated print keeps its letterhead");
  for(var bad:List.of(new SigningSettings(true,true,366,List.of(),List.of(),b),new SigningSettings(false,true,9,List.of(),List.of(new SigningSettings.Rule(null,List.of(),List.of("X"),1)),b),
    new SigningSettings(true,true,9,List.of(),List.of(new SigningSettings.Rule(null,List.of(),List.of(),6)),b),new SigningSettings(true,true,9,List.of("a b"),List.of(),b)))
   assertEquals("invalid_signing_settings",code(()->save(approver,bad)));
  assertEquals(3,count("m31_signing_audit_events a JOIN medicuria_operations.m31_signing_outbox o USING(event_id) WHERE a.facility_id=? AND a.action='SIGNING_SETTINGS_CHANGED'",fac));
  assertThrows(DataAccessException.class,()->admin().execute("UPDATE medicuria_operations.m31_signing_settings SET settings=settings"));
 }
}
