package org.medicuria.specialty.install;

import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.*;
import static org.medicuria.specialty.install.PackageInstaller.*;

/** Standalone JDK check runner. Synthetic authorities and in-memory transaction fixture only.
 * No PostgreSQL, Spring, M30, SEDM or clinical execution is implied. */
public final class PackageInstallerLocalChecks {
 static final Instant NOW=Instant.parse("2026-12-04T20:00:00Z");
 static final Clock CLOCK=Clock.fixed(NOW,ZoneOffset.UTC);
 static final Scope SCOPE=new Scope(UUID.randomUUID(),UUID.randomUUID());
 static final Actor ACTOR=new Actor(SCOPE,UUID.randomUUID(),Set.of(PERMISSION),NOW.plusSeconds(300));
 static final UUID AUTHOR=UUID.randomUUID(),REVIEWER=UUID.randomUUID(),VERIFIER=UUID.randomUUID(),APPROVER=UUID.randomUUID(),INITIATOR=UUID.randomUUID();
 static final KeyPair KEY=key(),WRONG=key();
 static int passed=0;
 static KeyPair key(){try{return KeyPairGenerator.getInstance("Ed25519").generateKeyPair();}catch(Exception e){throw new IllegalStateException(e);}}
 static byte[] sign(byte[] bytes,KeyPair k){try{var s=Signature.getInstance("Ed25519");s.initSign(k.getPrivate());s.update(bytes);return Base64.getEncoder().encode(s.sign());}catch(Exception e){throw new IllegalStateException(e);}}
 static void test(String name,Runnable action){try{action.run();passed++;System.out.println("PASS\t"+name);}catch(Throwable e){System.err.println("FAIL\t"+name);e.printStackTrace();throw new AssertionError(name,e);}}
 static void check(boolean ok){if(!ok)throw new AssertionError();}
 static void refused(String code,Runnable action){try{action.run();throw new AssertionError("expected refusal "+code);}catch(Refused e){if(!code.equals(e.code))throw new AssertionError("expected "+code+" got "+e.code);}}
 static Path drafts=Path.of(System.getProperty("m17.review.fixtures","registers/m17-package-drafts-v1"));
 static byte[] reviewSource(String id,int ignoredRevision){
  String code=InstallCatalog.CODES.get(id);int revision=InstallCatalog.LEGACY.containsKey(code)?2:1;
  try{return Files.readAllBytes(drafts.resolve(id+"-r"+revision+".json"));}catch(java.io.IOException e){throw new IllegalStateException("missing synthetic test inventory",e);}
 }
 static Request synthetic(String id,String code,int rev,String pred){
  // Test-only complete structured schema from the exact pinned review inventory. Never commissioned.
  byte[] source=reviewSource(id,rev);
  var definition=TypedClinicalLocalChecks.candidate(source);
  definition.put("packageId",id);definition.put("packageCode",code);definition.put("definitionRevision",rev);definition.put("predecessorSha256",pred);
  byte[] d=TypedClinicalLocalChecks.bytes(definition);
  byte[] m=manifest("m17-compiled-"+id.toLowerCase(Locale.ROOT)+"-r"+rev,sha(d),d.length);
  return new Request(UUID.randomUUID(),id,code,rev,pred,d,m,sign(m,KEY),UUID.randomUUID(),UUID.randomUUID());
 }
 static Request initial(){return synthetic("M17-P09","OPHTHALMOLOGY",1,"");}
 static Evidence evidence(Actor a,Request r,String f,Instant n){
  byte[] der=KEY.getPublic().getEncoded();return new Evidence(new Trust(sha(der),der,n,n.plusSeconds(180),false),
   new Compilation(FORMAT,r.packageId(),r.packageCode(),r.revision(),r.predecessor(),r.digest(),sha("synthetic".getBytes(StandardCharsets.UTF_8)),true,n,n.plusSeconds(180)),
   new ClinicalReview(a.scope(),r.submissionId(),UUID.randomUUID(),"M17","specialty-"+r.packageCode(),"r"+r.revision(),r.digest(),AUTHOR,REVIEWER,VERIFIER,true,true,true,false,n,n.plusSeconds(180),n.plusSeconds(180)),
   new OperationApproval(a.scope(),r.operationId(),UUID.randomUUID(),APPROVER,INITIATOR,a.id(),f,true,false,n,n.plusSeconds(180),n));
 }
 static Evidence replaceTrust(Evidence e,Trust t){return new Evidence(t,e.compilation(),e.clinical(),e.operation());}
 static Evidence replaceCompilation(Evidence e,Compilation c){return new Evidence(e.trust(),c,e.clinical(),e.operation());}
 static Evidence replaceClinical(Evidence e,ClinicalReview c){return new Evidence(e.trust(),e.compilation(),c,e.operation());}
 static Evidence replaceOperation(Evidence e,OperationApproval o){return new Evidence(e.trust(),e.compilation(),e.clinical(),o);}
 static final class Memory implements Store {
  final List<Receipt> rows=new ArrayList<>();int appendCount=0;boolean failBeforeCommit=false,loseReply=false;
  @Override public synchronized <T>T inScope(Actor actor,Work<T> w){
   List<Receipt> saved=new ArrayList<>(rows);int count=appendCount;
   T result;
   try{result=w.run(new Transaction(){
    boolean commandLocked,packageLocked;
    public void lockCommand(UUID id){commandLocked=true;}
    public Optional<Receipt> receipt(UUID a,UUID c){check(commandLocked);return rows.stream().filter(r->r.scope().equals(actor.scope())&&r.actorId().equals(a)&&r.commandId().equals(c)).findFirst();}
    public void lockPackage(String c){check(commandLocked);packageLocked=true;}
    public Head head(String c){check(packageLocked);return rows.stream().filter(r->r.scope().equals(actor.scope())&&r.packageCode().equals(c)).max(Comparator.comparingInt(Receipt::revision)).map(r->new Head(r.revision(),r.definitionDigest())).orElseGet(()->InstallCatalog.LEGACY.containsKey(c)?new Head(1,InstallCatalog.LEGACY.get(c)):new Head(0,""));}
    public Receipt appendInactive(Write w){check(packageLocked);var r=w.request();Receipt v=new Receipt(UUID.randomUUID(),actor.scope(),actor.id(),r.commandId(),r.packageCode(),r.revision(),r.digest(),w.requestDigest(),NOW);rows.add(v);appendCount++;return v;}
   });if(failBeforeCommit)throw reject("synthetic_rollback");}catch(RuntimeException|Error ex){rows.clear();rows.addAll(saved);appendCount=count;throw ex;}
   if(loseReply){loseReply=false;throw reject("install_outcome_unknown");}return result;
  }
 }
 static PackageInstaller service(Memory m){return new PackageInstaller(m,PackageInstallerLocalChecks::evidence,CLOCK,PackageInstallerLocalChecks::reviewSource);}
 static void negative(String name,String code,UnaryOperator<Evidence> change){test(name,()->{Memory m=new Memory();var s=new PackageInstaller(m,(a,r,f,n)->change.apply(evidence(a,r,f,n)),CLOCK,PackageInstallerLocalChecks::reviewSource);refused(code,()->s.install(ACTOR,initial()));check(m.rows.isEmpty());});}
 static Request change(Request r,byte[] d,byte[] m,byte[] sig){return new Request(r.commandId(),r.packageId(),r.packageCode(),r.revision(),r.predecessor(),d,m,sig,r.submissionId(),r.operationId());}
 public static void main(String[] args)throws Exception{
  drafts=Path.of(args[0]);
  for(String id:new TreeSet<>(InstallCatalog.CODES.keySet())){
   String code=InstallCatalog.CODES.get(id);int rev=InstallCatalog.LEGACY.containsKey(code)?2:1;String pred=InstallCatalog.LEGACY.getOrDefault(code,"");
   test("synthetic_admission_"+id,()->{Memory m=new Memory();var r=synthetic(id,code,rev,pred);
    if(Set.of("M17-P02","M17-P19").contains(id)){refused("typed_owner_unresolved",()->service(m).install(ACTOR,r));check(m.rows.isEmpty());}
    else{var o=service(m).install(ACTOR,r);check(!o.replay()&&o.receipt().status().equals("INSTALLED_INACTIVE")&&o.receipt().revision()==rev&&m.rows.size()==1);}});
   test("exact_review_draft_refused_"+id,()->{try{byte[] d=Files.readAllBytes(drafts.resolve(id+"-r"+rev+".json"));var m=manifest("m17-compiled-"+id.toLowerCase(Locale.ROOT)+"-r"+rev,sha(d),d.length);refused("review_only_definition",()->new Request(UUID.randomUUID(),id,code,rev,pred,d,m,sign(m,KEY),UUID.randomUUID(),UUID.randomUUID()));}catch(java.io.IOException e){throw new IllegalStateException(e);}});
  }
  test("no_authority_default",()->{var m=new Memory();refused("installation_authority_not_commissioned",()->new PackageInstaller(m,UNCOMMISSIONED,CLOCK).install(ACTOR,initial()));check(m.rows.isEmpty());});
  test("missing_inventory_fails_closed",()->{var m=new Memory();refused("typed_inventory_not_commissioned",()->new PackageInstaller(m,PackageInstallerLocalChecks::evidence,CLOCK).install(ACTOR,initial()));check(m.rows.isEmpty());});
  test("signed_empty_schema_refused",()->{var m=new Memory();var r=initial();byte[] d="{}".getBytes(StandardCharsets.UTF_8);byte[] manifest=manifest(r.release(),sha(d),d.length);refused("typed_keys_mismatch",()->service(m).install(ACTOR,change(r,d,manifest,sign(manifest,KEY))));check(m.rows.isEmpty());});
  test("no_install_grant",()->{var m=new Memory();refused("installation_permission_denied",()->service(m).install(new Actor(SCOPE,ACTOR.id(),Set.of("m17:configure"),ACTOR.grantExpires()),initial()));check(m.rows.isEmpty());});
  test("expired_grant",()->{var m=new Memory();refused("installation_permission_denied",()->service(m).install(new Actor(SCOPE,ACTOR.id(),ACTOR.grants(),NOW),initial()));check(m.rows.isEmpty());});
  test("exact_replay",()->{var m=new Memory();var s=service(m);var r=initial();var first=s.install(ACTOR,r);var second=s.install(ACTOR,r);check(second.replay()&&first.receipt().equals(second.receipt())&&m.appendCount==1);});
  test("replay_stays_historical_without_authority",()->{var m=new Memory();var r=initial();var first=service(m).install(ACTOR,r);var replay=new PackageInstaller(m,UNCOMMISSIONED,CLOCK).install(ACTOR,r);check(replay.replay()&&replay.receipt().equals(first.receipt()));});
  test("same_key_different_request",()->{var m=new Memory();var r=initial();service(m).install(ACTOR,r);var altered=new Request(r.commandId(),r.packageId(),r.packageCode(),r.revision(),r.predecessor(),r.definition(),r.manifest(),r.signatureFile(),UUID.randomUUID(),r.operationId());refused("idempotency_collision",()->service(m).install(ACTOR,altered));check(m.appendCount==1);});
  test("new_key_same_revision",()->{var m=new Memory();service(m).install(ACTOR,initial());refused("stale_or_invalid_predecessor",()->service(m).install(ACTOR,initial()));check(m.appendCount==1);});
  test("next_revision_requires_reviewed_inventory",()->{var m=new Memory();var r=initial();service(m).install(ACTOR,r);var next=synthetic(r.packageId(),r.packageCode(),2,r.digest());refused("typed_definition_identity",()->service(m).install(ACTOR,next));check(m.appendCount==1);});
  test("skipped_revision",()->{var m=new Memory();var r=initial();refused("stale_or_invalid_predecessor",()->service(m).install(ACTOR,synthetic(r.packageId(),r.packageCode(),3,r.digest())));});
  test("legacy_rollback_refused",()->{var m=new Memory();refused("stale_or_invalid_predecessor",()->service(m).install(ACTOR,synthetic("M17-P03","CARDIOLOGY",1,"")));});
  test("wrong_legacy_digest",()->{var m=new Memory();refused("stale_or_invalid_predecessor",()->service(m).install(ACTOR,synthetic("M17-P03","CARDIOLOGY",2,"0".repeat(64))));});
  test("scope_isolated_chain",()->{var m=new Memory();var r=initial();var s=service(m);s.install(ACTOR,r);Actor other=new Actor(new Scope(SCOPE.cell(),UUID.randomUUID()),ACTOR.id(),ACTOR.grants(),ACTOR.grantExpires());var o=s.install(other,r);check(!o.replay()&&o.receipt().scope().equals(other.scope())&&m.rows.size()==2);});
  test("rollback_before_commit",()->{var m=new Memory();m.failBeforeCommit=true;var r=initial();refused("synthetic_rollback",()->service(m).install(ACTOR,r));check(m.rows.isEmpty());m.failBeforeCommit=false;check(!service(m).install(ACTOR,r).replay());});
  test("lost_commit_reply",()->{var m=new Memory();m.loseReply=true;var r=initial();refused("install_outcome_unknown",()->service(m).install(ACTOR,r));check(service(m).install(ACTOR,r).replay()&&m.appendCount==1);});
  test("tamper_definition",()->{var m=new Memory();var r=initial();byte[] d=r.definition();d[0]=' ';refused("release_manifest_mismatch",()->service(m).install(ACTOR,change(r,d,r.manifest(),r.signatureFile())));});
  test("tamper_manifest_resigned",()->{var m=new Memory();var r=initial();byte[] b=(new String(r.manifest(),StandardCharsets.UTF_8)+"\n").getBytes(StandardCharsets.UTF_8);refused("release_manifest_mismatch",()->service(m).install(ACTOR,change(r,r.definition(),b,sign(b,KEY))));});
  test("wrong_signature",()->{var m=new Memory();var r=initial();refused("release_signature_invalid",()->service(m).install(ACTOR,change(r,r.definition(),r.manifest(),sign(r.manifest(),WRONG))));});
  test("malformed_signature",()->{var m=new Memory();var r=initial();refused("release_signature_invalid",()->service(m).install(ACTOR,change(r,r.definition(),r.manifest(),new byte[]{'!'})));});
  test("bounded_definition",()->{var r=initial();refused("invalid_artifact_size",()->change(r,new byte[MAX_DEFINITION+1],r.manifest(),r.signatureFile()));});
  test("invalid_utf8",()->{var r=initial();refused("invalid_utf8",()->change(r,new byte[]{(byte)0xff},r.manifest(),r.signatureFile()));});
  test("package_id_code_mismatch",()->refused("invalid_package_identity",()->synthetic("M17-P09","CARDIOLOGY",1,"")));
  test("immutable_artifact_copy",()->{var r=initial();String before=r.digest();r.definition()[0]='!';r.manifest()[0]='!';r.signatureFile()[0]='!';check(before.equals(r.digest()));check(!service(new Memory()).install(ACTOR,r).replay());});
  negative("revoked_key","release_trust_denied",e->replaceTrust(e,new Trust(e.trust().fingerprint(),e.trust().publicKeyDer(),NOW,NOW.plusSeconds(60),true)));
  negative("wrong_key_pin","release_trust_denied",e->replaceTrust(e,new Trust("0".repeat(64),e.trust().publicKeyDer(),NOW,NOW.plusSeconds(60),false)));
  negative("expired_key","release_trust_stale",e->replaceTrust(e,new Trust(e.trust().fingerprint(),e.trust().publicKeyDer(),NOW,NOW,false)));
  negative("old_key_check","release_trust_stale",e->replaceTrust(e,new Trust(e.trust().fingerprint(),e.trust().publicKeyDer(),NOW.minusSeconds(31),NOW.plusSeconds(60),false)));
  negative("future_key_check","release_trust_stale",e->replaceTrust(e,new Trust(e.trust().fingerprint(),e.trust().publicKeyDer(),NOW.plusSeconds(1),NOW.plusSeconds(60),false)));
  negative("compiler_unavailable","compiler_evidence_denied",e->replaceCompilation(e,null));
  negative("compiler_review_only","compiler_evidence_denied",e->{var c=e.compilation();return replaceCompilation(e,new Compilation("medicuria.m17.review-definition.v1",c.packageId(),c.packageCode(),c.revision(),c.predecessor(),c.definitionDigest(),c.evidenceDigest(),true,NOW,NOW.plusSeconds(60)));});
  negative("compiler_wrong_digest","compiler_evidence_denied",e->{var c=e.compilation();return replaceCompilation(e,new Compilation(c.schema(),c.packageId(),c.packageCode(),c.revision(),c.predecessor(),"0".repeat(64),c.evidenceDigest(),true,NOW,NOW.plusSeconds(60)));});
  negative("compiler_failed","compiler_evidence_denied",e->{var c=e.compilation();return replaceCompilation(e,new Compilation(c.schema(),c.packageId(),c.packageCode(),c.revision(),c.predecessor(),c.definitionDigest(),c.evidenceDigest(),false,NOW,NOW.plusSeconds(60)));});
  for(String variation:List.of("scope","submission","module","workflow","version","digest","author","competency","executor","replaced","rejected","conditional","revoked","expired","competency_expired","stale"))negative("m30_"+variation,"clinical_review_denied",e->{var g=e.clinical();return replaceClinical(e,new ClinicalReview(variation.equals("scope")?new Scope(UUID.randomUUID(),SCOPE.facility()):g.scope(),variation.equals("submission")?UUID.randomUUID():g.submissionId(),g.decisionId(),variation.equals("module")?"M16":g.module(),variation.equals("workflow")?"other":g.workflow(),variation.equals("version")?"r99":g.versionLabel(),variation.equals("digest")?"0".repeat(64):g.materialDigest(),g.author(),variation.equals("author")?g.author():variation.equals("executor")?ACTOR.id():g.reviewer(),variation.equals("competency")?g.reviewer():g.competencyVerifier(),!variation.equals("replaced"),!variation.equals("rejected"),!variation.equals("conditional"),variation.equals("revoked"),variation.equals("stale")?NOW.minusSeconds(31):NOW,variation.equals("expired")?NOW:NOW.plusSeconds(60),variation.equals("competency_expired")?NOW:NOW.plusSeconds(60)));});
  for(String variation:List.of("scope","operation","executor","approver_executor","approver_initiator","approver_author","approver_reviewer","digest","unverified","revoked","future","expired","too_long","stale"))negative("operation_"+variation,"operation_approval_denied",e->{var o=e.operation();return replaceOperation(e,new OperationApproval(variation.equals("scope")?new Scope(UUID.randomUUID(),SCOPE.facility()):o.scope(),variation.equals("operation")?UUID.randomUUID():o.operationId(),o.approvalId(),variation.equals("approver_executor")?ACTOR.id():variation.equals("approver_initiator")?INITIATOR:variation.equals("approver_author")?AUTHOR:variation.equals("approver_reviewer")?REVIEWER:o.approver(),o.initiator(),variation.equals("executor")?UUID.randomUUID():o.executor(),variation.equals("digest")?"0".repeat(64):o.requestDigest(),!variation.equals("unverified"),variation.equals("revoked"),variation.equals("future")?NOW.plusSeconds(1):NOW,variation.equals("expired")?NOW:variation.equals("too_long")?NOW.plusSeconds(3601):NOW.plusSeconds(60),variation.equals("stale")?NOW.minusSeconds(31):NOW));});
  test("concurrent_identical_command",()->{Memory m=new Memory();var r=initial();var s=service(m);var pool=Executors.newFixedThreadPool(8);try{List<Future<Outcome>> all=new ArrayList<>();for(int i=0;i<24;i++)all.add(pool.submit(()->s.install(ACTOR,r)));Set<UUID> ids=new HashSet<>();int newCount=0;for(var f:all){var o=f.get(5,TimeUnit.SECONDS);ids.add(o.receipt().installId());if(!o.replay())newCount++;}check(ids.size()==1&&newCount==1&&m.appendCount==1);}catch(Exception e){throw new IllegalStateException(e);}finally{pool.shutdownNow();}});
  test("concurrent_different_commands_same_revision",()->{Memory m=new Memory();var s=service(m);var pool=Executors.newFixedThreadPool(6);try{List<Future<String>> all=new ArrayList<>();for(int i=0;i<12;i++)all.add(pool.submit(()->{try{s.install(ACTOR,initial());return "installed";}catch(Refused e){return e.code;}}));int ok=0;for(var f:all){String v=f.get(5,TimeUnit.SECONDS);if(v.equals("installed"))ok++;else check(v.equals("stale_or_invalid_predecessor"));}check(ok==1&&m.appendCount==1);}catch(Exception e){throw new IllegalStateException(e);}finally{pool.shutdownNow();}});
  System.out.println("TOTAL\t"+passed);
 }
}
