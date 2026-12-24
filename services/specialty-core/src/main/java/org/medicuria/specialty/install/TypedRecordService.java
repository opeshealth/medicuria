package org.medicuria.specialty.install;

import java.time.*;
import java.util.*;
import static org.medicuria.specialty.install.PackageInstaller.*;
import static org.medicuria.specialty.install.TypedSubmissionValidator.*;

/** Review candidate: durable clinical record boundary, NOT a controller or a production bean.
 * A commissioned authority must hold a revocation-safe lease through DB commit, and a
 * binding must be independently commissioned. Installed-inactive is not an activation. */
public final class TypedRecordService {
 public static final String WRITE="m17:typed_record_write", RECEIPT="m17:typed_record_receipt";
 public enum Purpose {SUBMIT, RECEIPT}
 public record Binding(Scope scope,UUID id,UUID episode,UUID patient,String packageId,String packageCode,
   int revision,String digest,UUID installationId,UUID activationRef,String episodeStatus,byte[] definition){
  public Binding{definition=bounded(definition,MAX_DEFINITION);}
  @Override public byte[] definition(){return definition.clone();}
 }
 /** No clinical text is returned by command recovery. A receipt is not a note signature. */
 public record Receipt(Scope scope,UUID actor,UUID command,UUID binding,UUID episode,UUID patient,UUID record,
   String stage,int revision,String definitionDigest,String requestDigest,Instant recordedAt){
  public String status(){return "RECORDED";}
 }
 public record Outcome(Receipt receipt,boolean replay){}
 public record CommitProof(Scope scope,UUID actor,UUID assignment,UUID binding,UUID episode,UUID patient,UUID activationRef,
   String stage,int priorRevision,String definitionDigest,String requestDigest,String evidenceDigest,Instant checkedAt,Instant validUntil){}
 /** Held until commit/rollback has resolved. Real adapter must fence revocation and current
  * scope/activation/field-policy/owner revisions across services, not merely return a cached boolean.
  * close is non-throwing. No production implementation or fallback is supplied. */
 public interface Lease extends TypedSubmissionValidator.Authority,AutoCloseable {
  Context contextFor(Actor actor,Binding binding,TypedSubmissionValidator.Request request,int head,Instant now);
  boolean mayReadReceipt(Actor actor,Receipt receipt,Instant now);
  CommitProof prepareCommit(Actor actor,Binding binding,TypedSubmissionValidator.Request request,Context context,Validation validation,Instant now);
  @Override void close();
 }
 @FunctionalInterface public interface AuthorityPort {Lease open(Actor actor,UUID episode,Purpose purpose,Instant now);}
 public static final AuthorityPort UNCOMMISSIONED_RECORDS=(a,e,p,n)->{throw reject("typed_authority_not_commissioned");};
 @FunctionalInterface public interface TxWork<T>{T run(Transaction tx);}
 public interface Store {<T>T inScope(Actor actor,TxWork<T> work);}
 public interface Transaction {
  void lockCommand(UUID command);
  Optional<Receipt> receipt(UUID command);
  void lockStream(UUID episode,String stage);
  Binding binding(UUID episode);
  int head(Binding binding,String stage);
  boolean correctionAvailable(Binding binding,String stage,UUID target);
  Receipt append(Write write);
 }
 public record Write(Actor actor,Binding binding,TypedSubmissionValidator.Request request,Context context,
   CommitProof proof,byte[] exactRequest){
  public Write{exactRequest=bounded(exactRequest,TypedSubmissionValidator.MAX_BYTES);}
  @Override public byte[] exactRequest(){return exactRequest.clone();}
 }
 private final Store store;private final AuthorityPort authority;private final ReviewInventory inventory;private final Clock clock;
 public TypedRecordService(Store store,AuthorityPort authority,ReviewInventory inventory,Clock clock){
  this.store=Objects.requireNonNull(store);this.authority=Objects.requireNonNull(authority);this.inventory=Objects.requireNonNull(inventory);this.clock=Objects.requireNonNull(clock);
 }
 static void grant(Actor a,String perm,Instant now){if(a==null||!a.grants().contains(perm)||!a.grantExpires().isAfter(now))throw reject("typed_permission_denied");}
 private Lease open(Actor a,UUID episode,Purpose purpose){Lease l=authority.open(a,episode,purpose,clock.instant());if(l==null)throw reject("typed_authority_not_commissioned");return l;}
 /**
  * Saves one form of a specialty episode. Needs the write right and a current authority for this patient. The same command sent again returns its
  * receipt. The form must match the package version of the episode, and a screen that shows an older version is refused. Saved records are never
  * changed.
  */
 public Outcome submit(Actor actor,byte[] exactRequest){
  grant(actor,WRITE,clock.instant());byte[] bytes=bounded(exactRequest,TypedSubmissionValidator.MAX_BYTES);
  var request=TypedSubmissionValidator.decode(bytes);String hash=sha(bytes);
  if(!TypedDefinition.STAGES.contains(request.stage()))throw reject("typed_stage_identity");
  // Hold the external authority lease across the store's actual commit, not just validation.
  try(Lease lease=open(actor,request.episode(),Purpose.SUBMIT)){
   return store.inScope(actor,tx->{
    tx.lockCommand(request.commandId());grant(actor,WRITE,clock.instant());
    var old=tx.receipt(request.commandId());
    if(old.isPresent()){
     Receipt r=old.get();checkReceiptScope(actor,request.episode(),request.commandId(),r,lease);grant(actor,WRITE,clock.instant());
     if(!r.requestDigest().equals(hash))throw reject("typed_idempotency_collision");
     return new Outcome(r,true);
    }
    tx.lockStream(request.episode(),request.stage());
    Binding binding=tx.binding(request.episode());checkBinding(actor,binding,request);
    int head=tx.head(binding,request.stage());
    if(head<0||head==Integer.MAX_VALUE||head!=request.expectedContentRevision())throw reject("typed_stale_content_revision");
    if(request.supersedesId()!=null&&!tx.correctionAvailable(binding,request.stage(),request.supersedesId()))throw reject("typed_correction_target_denied");
    byte[] source=inventory.source(binding.packageId(),binding.revision());
    if(source==null)throw reject("typed_inventory_not_commissioned");
    var schema=TypedDefinition.compile(binding.definition(),source);
    if(!binding.digest().equals(schema.digest())||!binding.packageId().equals(schema.packageId())||!binding.packageCode().equals(schema.code())||binding.revision()!=schema.revision())throw reject("typed_binding_definition_mismatch");
    Context ctx=lease.contextFor(actor,binding,request,head,clock.instant());
    if(ctx==null||!actor.id().equals(ctx.actor())||!actor.scope().equals(ctx.scope())||!binding.patient().equals(ctx.patient())||!binding.episode().equals(ctx.episode())||ctx.expiresAt()==null||ctx.expiresAt().isAfter(actor.grantExpires()))throw reject("typed_authority_context_denied");
    Validation validation=new TypedSubmissionValidator(lease,clock).validate(schema,ctx,bytes);
    if(!hash.equals(validation.requestDigest())||!schema.digest().equals(validation.schemaDigest()))throw reject("typed_validation_digest_mismatch");
    CommitProof proof=lease.prepareCommit(actor,binding,request,ctx,validation,clock.instant());
    Instant now=clock.instant();grant(actor,WRITE,now);checkProof(actor,binding,request,ctx,hash,proof,now);
    Receipt saved=tx.append(new Write(actor,binding,request,ctx,proof,bytes));
    if(saved==null||!actor.scope().equals(saved.scope())||!actor.id().equals(saved.actor())||!request.commandId().equals(saved.command())||!binding.id().equals(saved.binding())||!binding.episode().equals(saved.episode())||!binding.patient().equals(saved.patient())||saved.record()==null||!request.stage().equals(saved.stage())||saved.revision()!=head+1||!hash.equals(saved.requestDigest())||!binding.digest().equals(saved.definitionDigest())||saved.recordedAt()==null||saved.recordedAt().isBefore(proof.checkedAt())||!saved.recordedAt().isBefore(proof.validUntil()))throw reject("typed_invalid_record_receipt");
    return new Outcome(saved,false);
   });
  }
 }
 /** Lookup is separate, scoped, explicitly authorized and never resubmits a command. */
 public Optional<Receipt> lookup(Actor actor,UUID episode,UUID command){
  grant(actor,RECEIPT,clock.instant());if(episode==null||command==null)throw reject("typed_lookup_invalid");
  try(Lease lease=open(actor,episode,Purpose.RECEIPT)){
   return store.inScope(actor,tx->{tx.lockCommand(command);grant(actor,RECEIPT,clock.instant());var found=tx.receipt(command);
    if(found.isPresent())checkReceiptScope(actor,episode,command,found.get(),lease);grant(actor,RECEIPT,clock.instant());return found;});
  }
 }
 private void checkReceiptScope(Actor a,UUID episode,UUID command,Receipt r,Lease lease){
  if(r==null||!a.scope().equals(r.scope())||!a.id().equals(r.actor())||!episode.equals(r.episode())||!command.equals(r.command())||!lease.mayReadReceipt(a,r,clock.instant()))throw reject("typed_receipt_denied");
 }
 /** The episode, patient and package of the form must be those of the episode, in a status where this form may be written. */
 static void checkBinding(Actor actor,Binding b,TypedSubmissionValidator.Request r){
  if(b==null||!actor.scope().equals(b.scope())||b.id()==null||b.installationId()==null||b.activationRef()==null||!r.episode().equals(b.episode())||!r.patient().equals(b.patient())||!r.packageCode().equals(b.packageCode())||!InstallCatalog.matches(b.packageId(),b.packageCode())||r.definitionRevision()!=b.revision()||!r.definitionDigest().equals(b.digest())||!sha(b.definition()).equals(b.digest()))throw reject("typed_episode_binding_denied");
  // This boundary records content ONLY. It cannot start treatment, sign notes or
  // advance a legacy episode. First-assessment transition requires the owner workflow.
  if(!("TREATMENT_FOLLOWUP".equals(b.episodeStatus())||("ASSESSED".equals(b.episodeStatus())&&"ASSESSMENT".equals(r.stage()))))throw reject("typed_episode_stage_denied");
 }
 /** The final authority must name exactly this person, episode, form and content, and still be valid at the moment of saving. */
 static void checkProof(Actor a,Binding b,TypedSubmissionValidator.Request r,Context c,String hash,CommitProof p,Instant now){
  if(p==null||!a.scope().equals(p.scope())||!a.id().equals(p.actor())||!Objects.equals(c.assignment(),p.assignment())||!b.id().equals(p.binding())||!b.episode().equals(p.episode())||!b.patient().equals(p.patient())||!b.activationRef().equals(p.activationRef())||!r.stage().equals(p.stage())||r.expectedContentRevision()!=p.priorRevision()||!b.digest().equals(p.definitionDigest())||!hash.equals(p.requestDigest())||!isDigest(p.evidenceDigest())||!current(p.checkedAt(),p.validUntil(),now)||p.validUntil().isAfter(c.expiresAt())||p.validUntil().isAfter(a.grantExpires())||p.validUntil().isAfter(p.checkedAt().plus(MAX_EVIDENCE_AGE)))throw reject("typed_commit_authority_denied");
 }
}
