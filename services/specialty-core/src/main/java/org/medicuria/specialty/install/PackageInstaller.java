package org.medicuria.specialty.install;

import java.nio.*;
import java.nio.charset.*;
import java.security.*;
import java.security.spec.X509EncodedKeySpec;
import java.time.*;
import java.util.*;

/** Candidate installation boundary. Not an HTTP endpoint or Spring bean. All authority ports
 * MUST be supplied by trusted, independently commissioned server adapters. No request-body
 * assertion is an approval. Installation never activates a clinical package. */
public final class PackageInstaller {
 public static final String PERMISSION="m17:install_definition"; // proposed, NOT granted by this patch
 public static final String FORMAT="medicuria.m17.compiled-definition.v1";
 public static final int MAX_DEFINITION=65536, MAX_MANIFEST=8192, MAX_SIGNATURE=1024;
 public static final Duration MAX_EVIDENCE_AGE=Duration.ofSeconds(30), MAX_OPERATION_LIFETIME=Duration.ofHours(1);
 public record Scope(UUID cell,UUID facility){public Scope{Objects.requireNonNull(cell);Objects.requireNonNull(facility);}}
 /** Created only by a verified server-side identity and commissioning adapter. */
 public record Actor(Scope scope,UUID id,Set<String> grants,Instant grantExpires){
  public Actor{Objects.requireNonNull(scope);Objects.requireNonNull(id);grants=Set.copyOf(grants);Objects.requireNonNull(grantExpires);}
 }
 public record Request(UUID commandId,String packageId,String packageCode,int revision,String predecessor,
   byte[] definition,byte[] manifest,byte[] signatureFile,UUID submissionId,UUID operationId){
  public Request{
   Objects.requireNonNull(commandId);Objects.requireNonNull(submissionId);Objects.requireNonNull(operationId);
   if(!InstallCatalog.matches(packageId,packageCode)||revision<1||revision>1_000_000||predecessor==null||!(predecessor.isEmpty()||isDigest(predecessor)))throw reject("invalid_package_identity");
   definition=bounded(definition,MAX_DEFINITION);manifest=bounded(manifest,MAX_MANIFEST);signatureFile=bounded(signatureFile,MAX_SIGNATURE);
   if(InstallCatalog.REVIEW_ONLY_DIGESTS.contains(sha(definition)))throw reject("review_only_definition");
   // Byte validation; the real compiler adapter must validate the entire schema and semantics.
   utf8(definition);utf8(manifest);utf8(signatureFile);
  }
  @Override public byte[] definition(){return definition.clone();}
  @Override public byte[] manifest(){return manifest.clone();}
  @Override public byte[] signatureFile(){return signatureFile.clone();}
  public String digest(){return sha(definition);}
  public String release(){return "m17-compiled-"+packageId.toLowerCase(Locale.ROOT)+"-r"+revision;}
 }
 public record Head(int revision,String digest){public Head{if(revision<0||digest==null||(revision==0?!digest.isEmpty():!isDigest(digest)))throw reject("invalid_installed_head");}}
 /** Server-owned release-key trust snapshot, independent of bundle contents. DER is PKIX Ed25519. */
 public record Trust(String fingerprint,byte[] publicKeyDer,Instant checkedAt,Instant validUntil,boolean revoked){
  public Trust{publicKeyDer=bounded(publicKeyDer,16384);}
  @Override public byte[] publicKeyDer(){return publicKeyDer.clone();}
 }
 /** Exact compiler result, obtained from a separately commissioned schema validation adapter.
  * Compiler evidence MUST bind package identity, exact bytes, field/owner/permission definitions,
  * dependency versions, negative test evidence, and the supported renderer/compiler ABI. */
 public record Compilation(String schema,String packageId,String packageCode,int revision,String predecessor,String definitionDigest,String evidenceDigest,boolean valid,Instant checkedAt,Instant validUntil){}
 /** Read from M30 governance via a verified service identity; not deserialized from a browser request.
  * Adapter must resolve current submission/decision/competency, standing rejection, conditions and revocation.
  * Conditions must be empty for this first installation contract. */
 public record ClinicalReview(Scope scope,UUID submissionId,UUID decisionId,String module,String workflow,String versionLabel,
   String materialDigest,UUID author,UUID reviewer,UUID competencyVerifier,boolean current,boolean approved,
   boolean unconditional,boolean revoked,Instant checkedAt,Instant decisionExpires,Instant competencyExpires){}
 /** Independent operation-bound approval from SEDM or approved institutional operation authority.
  * Must be verified against the exact request digest, authenticated executor and current key status. */
 public record OperationApproval(Scope scope,UUID operationId,UUID approvalId,UUID approver,UUID initiator,UUID executor,String requestDigest,
   boolean verified,boolean revoked,Instant approvedAt,Instant expiresAt,Instant checkedAt){}
 public record Evidence(Trust trust,Compilation compilation,ClinicalReview clinical,OperationApproval operation){}
 @FunctionalInterface public interface Authority {
  /** Must verify actual current authorities on every new install. No positive default implementation exists.
   * A distributed revocation/lease adapter remains a commissioning gate; this stores inactive material only. */
  Evidence inspect(Actor actor,Request request,String fingerprint,Instant now);
 }
 public static final Authority UNCOMMISSIONED=(a,r,f,n)->{throw reject("installation_authority_not_commissioned");};
 public record Receipt(UUID installId,Scope scope,UUID actorId,UUID commandId,String packageCode,int revision,
   String definitionDigest,String requestDigest,Instant installedAt){public String status(){return "INSTALLED_INACTIVE";}}
 public record Outcome(Receipt receipt,boolean replay){}
 public record Write(Actor actor,Request request,String requestDigest,Evidence evidence,Instant checkedAt){}
 @FunctionalInterface public interface Work<T>{T run(Transaction tx);}
 public interface Store {<T>T inScope(Actor actor,Work<T> work);}
 public interface Transaction {
  void lockCommand(UUID commandId);
  Optional<Receipt> receipt(UUID actor,UUID commandId);
  void lockPackage(String packageCode);
  Head head(String packageCode);
  Receipt appendInactive(Write write);
 }
 public static final class Refused extends RuntimeException {public final String code;Refused(String code){super(code);this.code=code;}}
 static Refused reject(String code){return new Refused(code);}
 /** Exact pinned review inventory, resolved by trusted deployment infrastructure, never request data. */
 @FunctionalInterface public interface ReviewInventory {byte[] source(String packageId,int revision);}
 public static final ReviewInventory NO_INVENTORY=(id,rev)->null;
 private final Store store;private final Authority authority;private final Clock clock;private final ReviewInventory inventory;
 public PackageInstaller(Store store,Authority authority,Clock clock){this(store,authority,clock,NO_INVENTORY);}
 public PackageInstaller(Store store,Authority authority,Clock clock,ReviewInventory inventory){this.store=Objects.requireNonNull(store);this.authority=Objects.requireNonNull(authority);this.clock=Objects.requireNonNull(clock);this.inventory=Objects.requireNonNull(inventory);}
 /**
  * Installs a signed specialty package, not yet in use. The same command sent again returns its receipt. The revision must follow the installed one, the
  * signature and the approvals must be valid now, and the content is compiled here. The clock is read again after each outside call, because an approval
  * may end while waiting.
  */
 public Outcome install(Actor actor,Request request){
  Objects.requireNonNull(actor);Objects.requireNonNull(request);requireGrant(actor,clock.instant());
  String fingerprint=fingerprint(actor,request);
  return store.inScope(actor,tx->{
   tx.lockCommand(request.commandId());requireGrant(actor,clock.instant());
   var old=tx.receipt(actor.id(),request.commandId());
   if(old.isPresent()){
    Receipt r=old.get();
    if(!r.scope().equals(actor.scope())||!r.actorId().equals(actor.id())||!r.commandId().equals(request.commandId())||!r.requestDigest().equals(fingerprint)||!r.definitionDigest().equals(request.digest())||!r.packageCode().equals(request.packageCode())||r.revision()!=request.revision())throw reject("idempotency_collision");
    return new Outcome(r,true); // historical outcome only, never renewed permission or activation
   }
   tx.lockPackage(request.packageCode());
   Head h=tx.head(request.packageCode());
   if(h.revision()+1!=request.revision()||!h.digest().equals(request.predecessor()))throw reject("stale_or_invalid_predecessor");
   Instant now=clock.instant();requireGrant(actor,now);
   Evidence proof=authority.inspect(actor,request,fingerprint,now);
   // Re-read local time AFTER the external calls and signature verification; do not use stale start time.
   if(proof==null)throw reject("installation_authority_not_commissioned");
   verifyRelease(request,proof.trust());
   now=clock.instant();requireGrant(actor,now);validateAuthority(actor,request,fingerprint,proof,now);
   // An external claim of compiler success is insufficient. Compile the exact signed bytes locally.
   byte[] reviewSource=inventory.source(request.packageId(),request.revision());
   if(reviewSource==null)throw reject("typed_inventory_not_commissioned");
   TypedDefinition.compileForAdmission(request,reviewSource);
   now=clock.instant();requireGrant(actor,now);validateAuthority(actor,request,fingerprint,proof,now);
   Receipt installed=tx.appendInactive(new Write(actor,request,fingerprint,proof,now));
   if(installed==null||!installed.scope().equals(actor.scope())||!installed.actorId().equals(actor.id())||!installed.commandId().equals(request.commandId())||!installed.requestDigest().equals(fingerprint)||!installed.definitionDigest().equals(request.digest())||installed.revision()!=request.revision()||!installed.packageCode().equals(request.packageCode()))throw reject("invalid_install_receipt");
   return new Outcome(installed,false);
  });
 }
 static void requireGrant(Actor a,Instant now){if(!a.grants().contains(PERMISSION)||!a.grantExpires().isAfter(now))throw reject("installation_permission_denied");}
 static byte[] bounded(byte[] value,int limit){if(value==null||value.length==0||value.length>limit)throw reject("invalid_artifact_size");return value.clone();}
 static String utf8(byte[] b){try{return StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(b)).toString();}catch(CharacterCodingException e){throw reject("invalid_utf8");}}
 static boolean isDigest(String d){return d!=null&&d.matches("[a-f0-9]{64}");}
 public static String sha(byte[] b){try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(b));}catch(NoSuchAlgorithmException e){throw new IllegalStateException(e);}}
 /** One hash over the person, the place and every field of the request. The approvals must name exactly this hash. */
 public static String fingerprint(Actor a,Request r){
  // All fields are validated UUIDs, fixed codes, numbers or hashes; delimiter cannot occur in them.
  return sha(String.join("|","medicuria.m17.install.v1",a.scope().cell().toString(),a.scope().facility().toString(),a.id().toString(),r.commandId().toString(),r.packageId(),r.packageCode(),Integer.toString(r.revision()),r.predecessor(),r.digest(),sha(r.manifest),sha(r.signatureFile),r.submissionId().toString(),r.operationId().toString()).getBytes(StandardCharsets.UTF_8));
 }
 /** Accept the exact single-artifact manifest emitted by existing SEDM json.MarshalIndent.
  * Fixed syntax and safe known identifiers eliminate permissive JSON parsing/duplicate-key ambiguity.
  * No new release-signature format or signer key is created. */
 public static byte[] expectedManifest(Request r){return manifest(r.release(),r.digest(),r.definition.length);}
 static byte[] manifest(String release,String digest,int size){
  return ("{\n  \"apiVersion\": \"deployment.medicuria.io/release-v1\",\n  \"release\": \""+release+"\",\n  \"artifacts\": [\n    {\n      \"path\": \"m17-package-definition.json\",\n      \"sha256\": \""+digest+"\",\n      \"size\": "+size+",\n      \"executable\": false\n    }\n  ]\n}").getBytes(StandardCharsets.UTF_8);
 }
 /** The key must be trusted and not revoked, and its signature must cover exactly the expected manifest. */
 static void verifyRelease(Request r,Trust trust){
  if(trust==null||trust.revoked()||!isDigest(trust.fingerprint())||!sha(trust.publicKeyDer).equals(trust.fingerprint()))throw reject("release_trust_denied");
  if(!MessageDigest.isEqual(r.manifest,expectedManifest(r)))throw reject("release_manifest_mismatch");
  try{
   String s=utf8(r.signatureFile).strip();byte[] sig=Base64.getDecoder().decode(s);
   if(sig.length!=64||!Base64.getEncoder().encodeToString(sig).equals(s))throw reject("invalid_signature_encoding");
   PublicKey pk=KeyFactory.getInstance("Ed25519").generatePublic(new X509EncodedKeySpec(trust.publicKeyDer));
   Signature verifier=Signature.getInstance("Ed25519");verifier.initVerify(pk);verifier.update(r.manifest);
   if(!verifier.verify(sig))throw reject("release_signature_invalid");
  }catch(GeneralSecurityException|IllegalArgumentException e){throw reject("release_signature_invalid");}
 }
 static boolean current(Instant checked,Instant expires,Instant now){return checked!=null&&expires!=null&&!checked.isAfter(now)&&!checked.isBefore(now.minus(MAX_EVIDENCE_AGE))&&expires.isAfter(now);}
 /**
  * The trust, the compilation, the clinical review and the approval of the operation must all be current and speak of exactly this request, with an
  * approver who is not the initiator.
  */
 static void validateAuthority(Actor a,Request r,String f,Evidence p,Instant n){
  Trust t=p.trust();Compilation c=p.compilation();ClinicalReview g=p.clinical();OperationApproval o=p.operation();
  if(t==null||t.revoked()||!current(t.checkedAt(),t.validUntil(),n))throw reject("release_trust_stale");
  if(c==null||!c.valid()||!FORMAT.equals(c.schema())||!r.packageId().equals(c.packageId())||!r.packageCode().equals(c.packageCode())||c.revision()!=r.revision()||!r.predecessor().equals(c.predecessor())||!r.digest().equals(c.definitionDigest())||!isDigest(c.evidenceDigest())||!current(c.checkedAt(),c.validUntil(),n))throw reject("compiler_evidence_denied");
  if(g==null||!a.scope().equals(g.scope())||!r.submissionId().equals(g.submissionId())||g.decisionId()==null||!"M17".equals(g.module())||!("specialty-"+r.packageCode()).equals(g.workflow())||!("r"+r.revision()).equals(g.versionLabel())||!r.digest().equals(g.materialDigest())||!g.current()||!g.approved()||!g.unconditional()||g.revoked()||g.author()==null||g.reviewer()==null||g.competencyVerifier()==null||g.author().equals(g.reviewer())||g.author().equals(g.competencyVerifier())||g.reviewer().equals(g.competencyVerifier())||a.id().equals(g.reviewer())||!current(g.checkedAt(),g.decisionExpires(),n)||!current(g.checkedAt(),g.competencyExpires(),n))throw reject("clinical_review_denied");
  if(o==null||!a.scope().equals(o.scope())||!r.operationId().equals(o.operationId())||o.approvalId()==null||o.approver()==null||o.initiator()==null||o.approver().equals(o.initiator())||!a.id().equals(o.executor())||a.id().equals(o.approver())||g.author().equals(o.approver())||g.reviewer().equals(o.approver())||!f.equals(o.requestDigest())||!o.verified()||o.revoked()||o.approvedAt()==null||o.expiresAt()==null||o.approvedAt().isAfter(n)||o.expiresAt().isAfter(o.approvedAt().plus(MAX_OPERATION_LIFETIME))||!current(o.checkedAt(),o.expiresAt(),n))throw reject("operation_approval_denied");
 }
}
