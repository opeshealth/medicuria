package org.medicuria.operations.mortuary;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;
import static org.medicuria.operations.mortuary.MortuaryModels.*;

/**
 * M27 transactional hospital-cell mortuary domain.
 * Identity, custody and release evidence is written by a distinct institutional
 * authority role, never by this API runtime. A single transaction owns aggregate,
 * immutable custody, two-person approval, idempotency, audit and outbox.
 */
@Service
public final class MortuaryStore {
 private static final String ROLE="medicuria_operations_runtime";
 private final JdbcTemplate jdbc;
 private final TransactionTemplate tx;
 private final JsonMapper json;
 private final PatientIdentityGate patientGate;
 private final Duration maxIdentityAge;
 private final Clock clock;
 /** Convenience constructor: no M01 gate is configured, so release-critical transitions are refused (fail closed). */
 public MortuaryStore(JdbcTemplate jdbc,PlatformTransactionManager manager,JsonMapper json,String role){
  this(jdbc,manager,json,role,PatientIdentityGate.notConfigured());
 }
 public MortuaryStore(JdbcTemplate jdbc,PlatformTransactionManager manager,JsonMapper json,String role,PatientIdentityGate patientGate){
  this(jdbc,manager,json,role,patientGate,15);
 }
 @Autowired
 public MortuaryStore(JdbcTemplate jdbc,PlatformTransactionManager manager,
  JsonMapper json,@Value("${medicuria.ops.db-runtime-role}")String role,PatientIdentityGate patientGate,
  @Value("${medicuria.ops.mortuary.patient-gate.max-age-seconds:15}")int maxAgeSeconds){
  this(jdbc,manager,json,role,patientGate,Duration.ofSeconds(maxAgeSeconds),Clock.systemUTC());
 }
 MortuaryStore(JdbcTemplate jdbc,PlatformTransactionManager manager,JsonMapper json,String role,PatientIdentityGate patientGate,
  Duration maxIdentityAge,Clock clock){
  if(!ROLE.equals(role))throw new IllegalStateException("mortuary_non_owner_runtime_required");
  if(maxIdentityAge==null||maxIdentityAge.isNegative()||maxIdentityAge.isZero()||maxIdentityAge.compareTo(Duration.ofMinutes(2))>0)
   throw new IllegalStateException("mortuary_patient_gate_max_age_invalid");
  this.jdbc=jdbc;this.tx=new TransactionTemplate(manager);this.json=json;
  this.patientGate=Objects.requireNonNull(patientGate);this.maxIdentityAge=maxIdentityAge;this.clock=Objects.requireNonNull(clock);
 }
 /** An M01 answer read BEFORE the case transaction (no row lock is held across the network call). */
 private record IdentityObservation(UUID decedentRef,PatientIdentityGate.Verdict verdict,Instant fetchedAt){}
 private static boolean releaseCritical(MortuaryWorkflow.Action action){
  return action==MortuaryWorkflow.Action.REVIEW_RELEASE||action==MortuaryWorkflow.Action.AUTHORIZE_RELEASE||action==MortuaryWorkflow.Action.HANDOVER;
 }
 /**
  * Phase 1 for release-critical steps: a short read-only scoped transaction (no lock) validates permission, scope, state and version with the
  * same pure decision as the real transaction and skips M01 entirely on an idempotent replay; then, with NO database transaction open, asks M01.
  * Residual TOCTOU: M01 is a separate service, so its answer can change between this read and the commit; the freshness window bounds it
  * and the observed status plus fetched-at go into the audit hash, but nothing can make the two services atomic.
  */
 private IdentityObservation observeIdentity(OperationWorkflow.Actor actor,UUID caseId,MortuaryWorkflow.Action action,Change req){
  record Pre(MortuaryWorkflow.Snapshot snapshot,boolean replay){}
  Pre pre=scoped(actor,()->{
   Long done=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.mortuary_commands WHERE cell_id=? AND facility_id=? AND actor_id=? "+
    "AND command_id=? AND case_id IS NOT NULL",Long.class,actor.cell(),actor.facility(),actor.actor(),req.commandId());
   if(done!=null&&done>0)return new Pre(null,true);
   var found=snapshots(actor,caseId,false);
   if(found.size()!=1)return new Pre(null,false);
   MortuaryWorkflow.decide(found.getFirst(),action,req.expectedVersion(),actor);
   return new Pre(found.getFirst(),false);
  });
  if(pre.replay()||pre.snapshot()==null)return null;
  UUID ref=pre.snapshot().decedentRef();
  PatientIdentityGate.Verdict verdict;
  try{verdict=patientGate.check(ref);}
  catch(RuntimeException e){verdict=PatientIdentityGate.Verdict.UNAVAILABLE;}
  if(verdict==null)verdict=PatientIdentityGate.Verdict.UNAVAILABLE;
  return new IdentityObservation(ref,verdict,clock.instant());
 }
 /** One transaction bound to the caller's cell and facility (row-level security), refused under any database role that is not the restricted one. */
 private <T> T scoped(OperationWorkflow.Actor actor,Supplier<T> operation){
  return Objects.requireNonNull(tx.execute(status->{
   String user=jdbc.queryForObject("SELECT current_user",String.class);
   Boolean restricted=jdbc.queryForObject(
    "SELECT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolinherit " +
    "AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication " +
    "FROM pg_roles WHERE rolname=current_user",Boolean.class);
   if(!ROLE.equals(user)||!Boolean.TRUE.equals(restricted))
    throw new WorkflowViolation("database_role_denied");
   jdbc.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,
    actor.cell().toString());
   jdbc.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,
    actor.facility().toString());
   return operation.get();
  }));
 }
 private static String code(String value){
  if(value==null||!value.matches("[A-Za-z0-9_.:/-]{1,160}"))
   throw new WorkflowViolation("invalid_mortuary_reference");
  return value;
 }
 private static UUID nonNull(UUID value){
  if(value==null)throw new WorkflowViolation("missing_required_identifier");
  return value;
 }
 private static String digest(String value){
  try{
   return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(
     value.getBytes(StandardCharsets.UTF_8)));
  }catch(NoSuchAlgorithmException e){throw new IllegalStateException("sha256_unavailable");}
 }
 private static String hashParts(String...values){
  StringBuilder b=new StringBuilder();
  for(String s:values){String v=s==null?"":s;b.append(v.length()).append(':').append(v);}
  return digest(b.toString());
 }
 private MortuaryWorkflow.Snapshot snapshot(ResultSet rs)throws SQLException{
  return new MortuaryWorkflow.Snapshot(rs.getObject("case_id",UUID.class),
   rs.getObject("cell_id",UUID.class),rs.getObject("facility_id",UUID.class),
   rs.getObject("decedent_ref",UUID.class),MortuaryWorkflow.State.valueOf(rs.getString("state")),
   rs.getLong("version"),rs.getString("current_storage"),
   rs.getObject("intake_actor",UUID.class),rs.getObject("last_actor",UUID.class));
 }
 private CaseView view(ResultSet rs)throws SQLException{
  var end=rs.getTimestamp("released_at");
  return new CaseView(rs.getObject("case_id",UUID.class),
   rs.getObject("decedent_ref",UUID.class),
   rs.getString("originating_unit_ref"),rs.getString("belongings_seal_ref"),
   rs.getObject("intake_receiving_staff",UUID.class),
   rs.getString("state"),rs.getLong("version"),
   rs.getString("current_storage"),rs.getTimestamp("received_at").toInstant(),
   end==null?null:end.toInstant());
 }
 private List<MortuaryWorkflow.Snapshot> snapshots(OperationWorkflow.Actor actor,UUID id,boolean lock){
  return jdbc.query("SELECT * FROM medicuria_operations.mortuary_cases " +
   "WHERE cell_id=? AND facility_id=? AND case_id=?"+(lock?" FOR UPDATE":""),
   (rs,i)->snapshot(rs),actor.cell(),actor.facility(),id);
 }
 private MortuaryWorkflow.Snapshot load(OperationWorkflow.Actor actor,UUID id,boolean lock){
  var found=snapshots(actor,id,lock);
  if(found.size()!=1)throw new WorkflowViolation("not_found");
  return found.getFirst();
 }
 private CaseView caseView(OperationWorkflow.Actor actor,UUID id){
  var found=jdbc.query("SELECT * FROM medicuria_operations.mortuary_cases "+
   "WHERE cell_id=? AND facility_id=? AND case_id=?",(rs,i)->view(rs),
   actor.cell(),actor.facility(),id);
  if(found.size()!=1)throw new WorkflowViolation("not_found");
  return found.getFirst();
 }
 /** Registers the command. Gives back the case it already produced (a retry), or null when it is new; the same id with another request is refused. */
 private UUID start(OperationWorkflow.Actor actor,UUID command,String hash){
  nonNull(command);
  jdbc.update("INSERT INTO medicuria_operations.mortuary_commands " +
   "(cell_id,facility_id,actor_id,command_id,request_sha256) VALUES(?,?,?,?,?) " +
   "ON CONFLICT(cell_id,facility_id,actor_id,command_id) DO NOTHING",
   actor.cell(),actor.facility(),actor.actor(),command,hash);
  var row=jdbc.queryForMap("SELECT request_sha256,case_id,result_version " +
   "FROM medicuria_operations.mortuary_commands " +
   "WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? FOR UPDATE",
   actor.cell(),actor.facility(),actor.actor(),command);
  if(!hash.equals(row.get("request_sha256")))throw new WorkflowViolation("idempotency_collision");
  if(row.get("case_id")!=null)return (UUID)row.get("case_id");
  return null;
 }
 /** Ties the command to its result, so a retry finds it. Called last, in the same transaction. */
 private void finish(OperationWorkflow.Actor actor,UUID cmd,UUID id,long version){
  if(jdbc.update("UPDATE medicuria_operations.mortuary_commands SET case_id=?,result_version=? " +
   "WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=? AND result_version IS NULL",
   id,version,actor.cell(),actor.facility(),actor.actor(),cmd)!=1)
   throw new WorkflowViolation("idempotency_collision");
 }
 private CaseView replay(OperationWorkflow.Actor actor,UUID id,long expected){
  var row=caseView(actor,id);
  if(row.version()!=expected)throw new WorkflowViolation("idempotency_result_superseded");
  return row;
 }
 private void proof(OperationWorkflow.Actor actor,UUID decedent,UUID id,String action,
                    long version,String kind,String external){
  proof(actor,decedent,id,action,version,kind,external,null,null,null,null);
 }
 private void proof(OperationWorkflow.Actor actor,UUID decedent,UUID id,String action,
                    long version,String kind,String external,String authorizedStorage,
                    UUID expectedReceiver,UUID expectedWitness,String expectedRecipient){
  String ref=code(external);
  String bay=authorizedStorage==null?null:code(authorizedStorage);
  String recipient=expectedRecipient==null?null:code(expectedRecipient);
  // A separately issued proof must bind the exact receiving custodian,
  // handover witness, verified recipient and physical bay at time of use.
  // V006 case/advisory fences serialize revocation against case operations.
  List<UUID> found=jdbc.query(
   "SELECT proof_id FROM medicuria_operations.mortuary_authority_evidence " +
   "WHERE cell_id=? AND facility_id=? AND decedent_ref=? " +
   "AND case_id IS NOT DISTINCT FROM ?::uuid AND for_action=? AND expected_version=? " +
   "AND proof_kind=? AND external_ref=? AND storage_code IS NOT DISTINCT FROM ?::varchar " +
   "AND receiving_staff_id IS NOT DISTINCT FROM ?::uuid " +
   "AND witness_staff_id IS NOT DISTINCT FROM ?::uuid " +
   "AND recipient_ref IS NOT DISTINCT FROM ?::varchar " +
   "AND approved_by<>? AND revoked_at IS NULL " +
   "AND valid_from<=clock_timestamp() AND valid_until>clock_timestamp()",
   (rs,i)->rs.getObject("proof_id",UUID.class),
   actor.cell(),actor.facility(),decedent,id,action,version,kind,ref,bay,
   expectedReceiver,expectedWitness,recipient,actor.actor());
  if(found.isEmpty())throw new WorkflowViolation("independent_mortuary_evidence_required");
 }
 /**
  * Revocation-safe legal death/identity revalidation at EVERY release transition.
  * A physician/civil registrar may withdraw identity/death proof after intake;
  * a valid first-time intake must not silently authorize a later release.
  * The advisory fence serializes independent intake-proof revocations, while the
  * locked case row serializes case-specific proof revisions.
  */
 private void freshIdentityForRelease(OperationWorkflow.Actor actor,
                                      MortuaryWorkflow.Snapshot item){
  jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?::text,27))",
   item.decedentRef().toString());
  Map<String,Object> refs=jdbc.queryForMap(
   "SELECT death_ref,intake_ref FROM medicuria_operations.mortuary_cases " +
   "WHERE cell_id=? AND facility_id=? AND case_id=?",
   actor.cell(),actor.facility(),item.caseId());
  proof(actor,item.decedentRef(),null,"RECEIVE",0,"DEATH_CONFIRMED",
   (String)refs.get("death_ref"));
  proof(actor,item.decedentRef(),null,"RECEIVE",0,"IDENTITY_ATTESTED",
   (String)refs.get("intake_ref"));
  Long current=jdbc.queryForObject(
   "SELECT count(*) FROM medicuria_operations.mortuary_authority_evidence " +
   "WHERE cell_id=? AND facility_id=? AND decedent_ref=? AND case_id=? " +
   "AND for_action='IDENTIFY' AND expected_version=1 " +
   "AND proof_kind='IDENTITY_VERIFIED' AND approved_by<>? " +
   "AND revoked_at IS NULL AND valid_from<=clock_timestamp() AND valid_until>clock_timestamp()",
   Long.class,actor.cell(),actor.facility(),item.decedentRef(),item.caseId(),actor.actor());
  if(current==null||current<1)
   throw new WorkflowViolation("mortuary_identity_proof_revoked");
 }
 /** Refuses every release step while a legal hold is active on the case. */
 private void noLegalHolds(OperationWorkflow.Actor actor,UUID id){
  Long active=jdbc.queryForObject(
   "SELECT count(*) FROM medicuria_operations.mortuary_legal_holds "+
   "WHERE cell_id=? AND facility_id=? AND case_id=? AND active",
   Long.class,actor.cell(),actor.facility(),id);
  if(active==null||active>0)throw new WorkflowViolation("mortuary_legal_hold_active");
 }
 /**
  * M01 identity check at every release-critical transition, after the legal-hold check and before any evidence is consumed.
  * Only a VERIFIED, un-merged identity passes. The call is bounded by the gate's own timeout; the answer is folded into the audit hash.
  */
 private String patientIdentityForRelease(MortuaryWorkflow.Snapshot item,IdentityObservation seen){
  if(seen==null||!seen.decedentRef().equals(item.decedentRef()))throw new WorkflowViolation("patient_identity_unavailable");
  PatientIdentityGate.Verdict verdict=seen.verdict();
  switch(verdict){
   case VERIFIED -> {
    Duration age=Duration.between(seen.fetchedAt(),clock.instant());
    Object set=org.medicuria.operations.FacilitySettings.stored(jdbc,item.cellId(),item.facilityId(),"M27","identity_max_age_seconds");
    Duration limit=set==null?maxIdentityAge:Duration.ofSeconds(((Number)set).longValue());
    if(age.isNegative()||age.compareTo(limit)>0)throw new WorkflowViolation("patient_identity_stale");
    return "|M01_IDENTITY_"+verdict.name()+"@"+seen.fetchedAt();
   }
   case PROVISIONAL -> throw new WorkflowViolation("patient_identity_not_verified");
   case MERGED -> throw new WorkflowViolation("patient_identity_merged");
   case ABSENT -> throw new WorkflowViolation("patient_identity_absent");
   case NOT_CONFIGURED -> throw new WorkflowViolation("patient_identity_gate_not_configured");
   default -> throw new WorkflowViolation("patient_identity_unavailable");
  }
 }
 /** Refuses a receiver or witness who is not on shift now with the right to take custody (m27:custody_receive). */
 private void receiverOnShift(OperationWorkflow.Actor actor,UUID id){
  nonNull(id);
  List<UUID> accepted=jdbc.query(
   "SELECT actor_id FROM medicuria_operations.workforce_grants "+
   "WHERE cell_id=? AND facility_id=? AND actor_id=? AND active "+
   "AND shift_from<=clock_timestamp() AND shift_until>clock_timestamp() "+
   "AND valid_until>clock_timestamp() AND 'm27:custody_receive'=ANY(permissions)",
   (rs,i)->rs.getObject("actor_id",UUID.class),actor.cell(),actor.facility(),id);
  if(accepted.size()!=1)throw new WorkflowViolation("custody_receiver_not_on_shift");
 }
 /** The audit row and the outbox event of one step, with the same event id. The outbox carries the case and its state, never the person's reference. */
 private void event(OperationWorkflow.Actor actor,UUID command,UUID id,long version,
                   String action,String previous,String next,String detailsHash){
  UUID evt=UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_operations.mortuary_audit_events "+
   "(event_id,cell_id,facility_id,case_id,case_version,action,from_state,to_state,"+
   "actor_id,command_id,evidence_hash) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
   evt,actor.cell(),actor.facility(),id,version,action,previous,next,
   actor.actor(),command,digest(detailsHash));
  String payload=json.writeValueAsString(Map.of("caseId",id.toString(),"module","M27",
   "version",version,"state",next));
  jdbc.update("INSERT INTO medicuria_operations.mortuary_outbox "+
   "(event_id,cell_id,facility_id,case_id,case_version,event_type,payload) "+
   "VALUES(?,?,?,?,?,?,?::jsonb)",
   evt,actor.cell(),actor.facility(),id,version,action,payload);
 }
 /** One line of the custody chain: who gave, who received, where, with which seal. Only ever added to. */
 private void custody(OperationWorkflow.Actor actor,UUID id,long version,String type,
                      String from,String to,UUID receiver,String ref,String seal,String condition,
                      UUID witness,String belongings){
  jdbc.update("INSERT INTO medicuria_operations.mortuary_custody_events "+
   "(event_id,cell_id,facility_id,case_id,case_version,event_type,from_storage,to_storage,"+
   "actor_id,receiving_staff_id,evidence_ref,seal_ref,condition_code,witness_staff_id,belongings_ref) "+
   "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
   UUID.randomUUID(),actor.cell(),actor.facility(),id,version,type,from,to,
   actor.actor(),receiver,code(ref),seal,condition,witness,belongings);
 }
 /**
  * Takes a person into the mortuary. Needs m27:intake and four independent proofs (death confirmed, identity, authorization, belongings sealed);
  * the receiver is another person, on shift. Writes the case, the first custody line, the audit and the outbox event.
  */
 public CaseView receive(OperationWorkflow.Actor actor,Intake req){
  actor.require("m27:intake");
  if(req==null)throw new WorkflowViolation("invalid_mortuary_intake");
  UUID deceased=nonNull(req.decedentRef()),cmd=nonNull(req.commandId());
  String intake=code(req.intakeRef()),death=code(req.deathRef());
  String origin=code(req.originatingUnitRef()),authorization=code(req.authorizationRef());
  String seal=code(req.belongingsSealRef());
  UUID receiver=nonNull(req.receivingStaffId());
  if(receiver.equals(actor.actor()))throw new WorkflowViolation("independent_intake_receiver_required");
  String hash=hashParts("RECEIVE",deceased.toString(),intake,death,origin,authorization,seal,
   receiver.toString());
  return scoped(actor,()->{
   UUID prior=start(actor,cmd,hash);
   if(prior!=null)return replay(actor,prior,1);
   // Synchronize intake against independent proof issuance/revocation.
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?::text,27))",
    deceased.toString());
   // Never create a death record from an unverified/administrative claim.
   proof(actor,deceased,null,"RECEIVE",0,"DEATH_CONFIRMED",death);
   proof(actor,deceased,null,"RECEIVE",0,"IDENTITY_ATTESTED",intake);
   proof(actor,deceased,null,"RECEIVE",0,"INTAKE_AUTHORIZED",authorization);
   proof(actor,deceased,null,"RECEIVE",0,"BELONGINGS_SEALED",seal);
   receiverOnShift(actor,receiver);
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.mortuary_cases "+
    "(case_id,cell_id,facility_id,decedent_ref,intake_ref,death_ref,originating_unit_ref,"+
    "intake_authorization_ref,belongings_seal_ref,intake_receiving_staff,state,version,intake_actor,last_actor) "+
    "VALUES(?,?,?,?,?,?,?,?,?,?,'RECEIVED',1,?,?)",
    id,actor.cell(),actor.facility(),deceased,intake,death,origin,authorization,seal,receiver,
    actor.actor(),actor.actor());
   custody(actor,id,1,"INTAKE",null,null,receiver,intake,seal,"SEALED",null,seal);
   event(actor,cmd,id,1,"RECEIVE",null,"RECEIVED",hash);
   finish(actor,cmd,id,1);
   return caseView(actor,id);
  });
 }
 /**
  * One step of a case (identify, store, transfer, review, authorize, hand over); {@link MortuaryWorkflow} names the right each needs. The three
  * release steps also need no legal hold and a fresh identity answer from M01. Review, authorization and handover are done by three different
  * people, none of them the one who took the person in, and a separate witness is present at handover.
  */
 public CaseView change(OperationWorkflow.Actor actor,UUID caseId,Change req){
  nonNull(caseId);
  if(req==null||req.expectedVersion()<1)throw new WorkflowViolation("invalid_mortuary_action");
  nonNull(req.commandId());
  final MortuaryWorkflow.Action action;
  try{action=MortuaryWorkflow.Action.valueOf(req.action());}
  catch(RuntimeException e){throw new WorkflowViolation("invalid_mortuary_action");}
  String hash=hashParts("CHANGE",caseId.toString(),action.name(),String.valueOf(req.expectedVersion()),
   req.evidenceRef(),req.storageCode(),
   req.receivingStaffId()==null?null:req.receivingStaffId().toString(),
   req.recipientRef(),req.authorityRef(),req.sealRef(),req.conditionCode(),
   req.witnessStaffId()==null?null:req.witnessStaffId().toString(),
   req.belongingsReleaseRef());
  // M01 is asked before the transaction starts, so no row stays locked while another service answers.
  final IdentityObservation seen=releaseCritical(action)?observeIdentity(actor,caseId,action,req):null;
  return scoped(actor,()->{
   UUID prior=start(actor,req.commandId(),hash);
   if(prior!=null){
    if(!prior.equals(caseId))throw new WorkflowViolation("idempotency_collision");
    return replay(actor,prior,req.expectedVersion()+1);
   }
   var before=load(actor,caseId,true);
   var decision=MortuaryWorkflow.decide(before,action,req.expectedVersion(),actor);
   String gateNote="";
   if(decision.releaseSafetyCritical()){
    noLegalHolds(actor,caseId);
    gateNote=patientIdentityForRelease(before,seen);
    freshIdentityForRelease(actor,before);
   }
   String from=before.state().name();
   String destination=before.currentStorage();
   UUID receiver=req.receivingStaffId();
   switch(action){
    case IDENTIFY -> proof(actor,before.decedentRef(),caseId,"IDENTIFY",before.version(),
      "IDENTITY_VERIFIED",req.evidenceRef());
    case STORE -> {
     destination=code(req.storageCode());
     code(req.sealRef());code(req.conditionCode());
     if(receiver!=null&&receiver.equals(actor.actor()))
      throw new WorkflowViolation("custody_receiver_must_be_independent");
     receiverOnShift(actor,receiver);
     proof(actor,before.decedentRef(),caseId,"STORE",before.version(),
      "STORAGE_SAFE",req.evidenceRef(),destination,receiver,null,null);
    }
    case TRANSFER -> {
     destination=code(req.storageCode());
     code(req.sealRef());code(req.conditionCode());
     MortuaryWorkflow.validateTransfer(before.currentStorage(),destination,actor.actor(),receiver);
     receiverOnShift(actor,receiver);
     proof(actor,before.decedentRef(),caseId,"TRANSFER",before.version(),
      "CUSTODY_ACCEPTED",req.evidenceRef(),destination,receiver,null,null);
    }
    case REVIEW_RELEASE -> {
     if(actor.actor().equals(before.intakeActor()))
      throw new WorkflowViolation("maker_checker_denied");
     proof(actor,before.decedentRef(),caseId,"REVIEW_RELEASE",before.version(),
      "LEGAL_RELEASE",req.authorityRef(),null,null,null,req.recipientRef());
     proof(actor,before.decedentRef(),caseId,"REVIEW_RELEASE",before.version(),
      "RECIPIENT_VERIFIED",req.recipientRef(),null,null,null,req.recipientRef());
     jdbc.update("INSERT INTO medicuria_operations.mortuary_release_reviews "+
      "(approval_id,cell_id,facility_id,case_id,stage,actor_id,authority_ref,recipient_ref,case_version) "+
      "VALUES(?,?,?,?, 'REVIEW',?,?,?,?)",
      UUID.randomUUID(),actor.cell(),actor.facility(),caseId,actor.actor(),
      code(req.authorityRef()),code(req.recipientRef()),before.version()+1);
    }
    case AUTHORIZE_RELEASE -> {
     // The authorization must name the same authority and recipient as the review, and the review's own proof must still be valid now.
     var reviews=jdbc.queryForList("SELECT actor_id,authority_ref,recipient_ref,case_version "+
      "FROM medicuria_operations.mortuary_release_reviews "+
      "WHERE cell_id=? AND facility_id=? AND case_id=? AND stage='REVIEW'",
      actor.cell(),actor.facility(),caseId);
     if(reviews.size()!=1)throw new WorkflowViolation("release_review_missing");
     var review=reviews.getFirst();
     MortuaryWorkflow.requireIndependentApprovers((UUID)review.get("actor_id"),
      actor.actor(),before.intakeActor());
     String authority=code(req.authorityRef()),recipient=code(req.recipientRef());
     if(!authority.equals(review.get("authority_ref"))||
        !recipient.equals(review.get("recipient_ref")))
      throw new WorkflowViolation("release_scope_mismatch");
     proof(actor,before.decedentRef(),caseId,"REVIEW_RELEASE",
      ((Number)review.get("case_version")).longValue()-1,"LEGAL_RELEASE",authority,null,null,null,recipient);
     proof(actor,before.decedentRef(),caseId,"AUTHORIZE_RELEASE",before.version(),
      "RELEASE_AUTHORIZATION",authority,null,null,null,recipient);
     proof(actor,before.decedentRef(),caseId,"AUTHORIZE_RELEASE",before.version(),
      "RECIPIENT_VERIFIED",recipient,null,null,null,recipient);
     jdbc.update("INSERT INTO medicuria_operations.mortuary_release_reviews "+
      "(approval_id,cell_id,facility_id,case_id,stage,actor_id,authority_ref,recipient_ref,case_version) "+
      "VALUES(?,?,?,?, 'AUTHORIZE',?,?,?,?)",
      UUID.randomUUID(),actor.cell(),actor.facility(),caseId,actor.actor(),authority,recipient,
      before.version()+1);
    }
    case HANDOVER -> {
     // Both approvals and their proofs are checked again here: a proof revoked after the approval stops the handover.
     var approvals=jdbc.queryForList(
      "SELECT actor_id,stage,authority_ref,recipient_ref,case_version "+
      "FROM medicuria_operations.mortuary_release_reviews "+
      "WHERE cell_id=? AND facility_id=? AND case_id=? ORDER BY stage",
      actor.cell(),actor.facility(),caseId);
     if(approvals.size()!=2)throw new WorkflowViolation("dual_release_approval_required");
     var auth=approvals.stream().filter(x->"AUTHORIZE".equals(x.get("stage"))).findFirst()
      .orElseThrow(()->new WorkflowViolation("dual_release_approval_required"));
     var review=approvals.stream().filter(x->"REVIEW".equals(x.get("stage"))).findFirst()
      .orElseThrow(()->new WorkflowViolation("dual_release_approval_required"));
     MortuaryWorkflow.requireIndependentApprovers((UUID)review.get("actor_id"),
      (UUID)auth.get("actor_id"),before.intakeActor());
     if(actor.actor().equals(review.get("actor_id"))||
        actor.actor().equals(auth.get("actor_id")))
      throw new WorkflowViolation("release_handover_separation_required");
     if(!code(req.authorityRef()).equals(auth.get("authority_ref"))||
        !code(req.recipientRef()).equals(auth.get("recipient_ref")))
      throw new WorkflowViolation("release_scope_mismatch");
     proof(actor,before.decedentRef(),caseId,"REVIEW_RELEASE",
      ((Number)review.get("case_version")).longValue()-1,"LEGAL_RELEASE",
      req.authorityRef(),null,null,null,req.recipientRef());
     proof(actor,before.decedentRef(),caseId,"AUTHORIZE_RELEASE",
      ((Number)auth.get("case_version")).longValue()-1,"RELEASE_AUTHORIZATION",
      req.authorityRef(),null,null,null,req.recipientRef());
     proof(actor,before.decedentRef(),caseId,"HANDOVER",before.version(),
      "RECIPIENT_VERIFIED",req.recipientRef(),null,null,null,req.recipientRef());
     UUID witness=nonNull(req.witnessStaffId());
     if(witness.equals(actor.actor())||witness.equals(before.intakeActor())||
        witness.equals(review.get("actor_id"))||witness.equals(auth.get("actor_id")))
      throw new WorkflowViolation("independent_handover_witness_required");
     receiverOnShift(actor,witness);
     proof(actor,before.decedentRef(),caseId,"HANDOVER",before.version(),
      "HANDOVER_RECEIPT",req.evidenceRef(),null,null,witness,req.recipientRef());
     proof(actor,before.decedentRef(),caseId,"HANDOVER",before.version(),
      "BELONGINGS_RELEASED",req.belongingsReleaseRef(),null,null,witness,req.recipientRef());
     destination=null;
    }
   }
   long version=before.version()+1;
   int changed=jdbc.update(
    "UPDATE medicuria_operations.mortuary_cases SET state=?,version=?,current_storage=?,"+
    "last_actor=?,updated_at=clock_timestamp(),released_at="+
    (action==MortuaryWorkflow.Action.HANDOVER?"clock_timestamp()":"released_at")+
    " WHERE case_id=? AND cell_id=? AND facility_id=? AND version=?",
    decision.next().name(),version,destination,actor.actor(),caseId,
    actor.cell(),actor.facility(),before.version());
   if(changed!=1)throw new WorkflowViolation("stale_version");
   if(action==MortuaryWorkflow.Action.STORE||action==MortuaryWorkflow.Action.TRANSFER)
    custody(actor,caseId,version,action.name(),before.currentStorage(),destination,receiver,
      req.evidenceRef(),code(req.sealRef()),code(req.conditionCode()),null,null);
   if(action==MortuaryWorkflow.Action.HANDOVER)
    custody(actor,caseId,version,"HANDOVER",before.currentStorage(),null,null,req.evidenceRef(),
      null,null,nonNull(req.witnessStaffId()),code(req.belongingsReleaseRef()));
   event(actor,req.commandId(),caseId,version,action.name(),from,decision.next().name(),hash+gateNote);
   finish(actor,req.commandId(),caseId,version);
   return caseView(actor,caseId);
  });
 }
 /** Cases, at most 100: those still in the mortuary first, so a person who stays long never falls off the list, then the released ones; last changed first. Needs m27:read. */
 public List<CaseView> list(OperationWorkflow.Actor actor,int limit){
  actor.require("m27:read");
  if(limit<1||limit>100)throw new WorkflowViolation("invalid_limit");
  return scoped(actor,()->jdbc.query("SELECT * FROM medicuria_operations.mortuary_cases "+
   "WHERE cell_id=? AND facility_id=? ORDER BY (released_at IS NOT NULL),updated_at DESC,case_id LIMIT ?",
   (rs,i)->view(rs),actor.cell(),actor.facility(),limit));
 }
 public CaseView one(OperationWorkflow.Actor actor,UUID caseId){
  actor.require("m27:read");
  return scoped(actor,()->caseView(actor,nonNull(caseId)));
 }
 /** Staff who can be named as receiving custodian or witness now. Same roster rule as receiverOnShift; the write re-checks it. */
 public List<CustodyReceiverView> custodyReceivers(OperationWorkflow.Actor actor){
  actor.require("m27:read");
  if(Collections.disjoint(actor.permissions(),List.of("m27:intake","m27:store","m27:transfer","m27:handover")))
   throw new WorkflowViolation("capability_denied");
  return scoped(actor,()->jdbc.query("SELECT actor_id,shift_until FROM medicuria_operations.workforce_grants "+
   "WHERE cell_id=? AND facility_id=? AND actor_id<>? AND active "+
   "AND shift_from<=clock_timestamp() AND shift_until>clock_timestamp() "+
   "AND valid_until>clock_timestamp() AND 'm27:custody_receive'=ANY(permissions) ORDER BY shift_until DESC,actor_id LIMIT 100",
   (rs,i)->new CustodyReceiverView(rs.getObject("actor_id",UUID.class),rs.getTimestamp("shift_until").toInstant()),
   actor.cell(),actor.facility(),actor.actor()));
 }
 /** Pending intakes: decedent references holding current independently issued intake proofs and no case. No proof reference is returned. */
 public List<IntakeCandidateView> intakeCandidates(OperationWorkflow.Actor actor){
  actor.require("m27:intake");
  return scoped(actor,()->jdbc.query("SELECT e.decedent_ref,count(DISTINCT e.proof_kind) n "+
   "FROM medicuria_operations.mortuary_authority_evidence e "+
   "WHERE e.cell_id=? AND e.facility_id=? AND e.for_action='RECEIVE' AND e.case_id IS NULL AND e.approved_by<>? "+
   "AND e.revoked_at IS NULL AND e.valid_from<=clock_timestamp() AND e.valid_until>clock_timestamp() "+
   "AND NOT EXISTS(SELECT 1 FROM medicuria_operations.mortuary_cases c WHERE c.cell_id=e.cell_id "+
   "AND c.facility_id=e.facility_id AND c.decedent_ref=e.decedent_ref) "+
   "GROUP BY e.decedent_ref ORDER BY e.decedent_ref LIMIT 100",
   (rs,i)->new IntakeCandidateView(rs.getObject("decedent_ref",UUID.class),rs.getLong("n")),
   actor.cell(),actor.facility(),actor.actor()));
 }
 private static final String EVIDENCE_OPTION_COLUMNS="SELECT for_action,proof_kind,external_ref,authority_issuer,valid_until,storage_code,"+
  "receiving_staff_id,witness_staff_id,recipient_ref FROM medicuria_operations.mortuary_authority_evidence ";
 private static EvidenceOptionView evidenceOption(java.sql.ResultSet rs)throws java.sql.SQLException{
  return new EvidenceOptionView(rs.getString("for_action"),rs.getString("proof_kind"),rs.getString("external_ref"),
   rs.getString("authority_issuer"),rs.getTimestamp("valid_until").toInstant(),rs.getString("storage_code"),
   rs.getObject("receiving_staff_id",UUID.class),rs.getObject("witness_staff_id",UUID.class),rs.getString("recipient_ref"));
 }
 /**
  * Current, unrevoked proofs issued for the next step of this case (its present version), plus the release authorization the
  * handover must repeat. Proofs this person approved are left out because they could not use them. Read only: picking a proof
  * changes nothing, and the step still re-checks it against the exact bay, receiver, witness and recipient.
  */
 public List<EvidenceOptionView> evidenceOptions(OperationWorkflow.Actor actor,UUID caseId){
  actor.require("m27:read");
  if(Collections.disjoint(actor.permissions(),List.of("m27:identify","m27:store","m27:transfer","m27:review","m27:authorize","m27:handover")))
   throw new WorkflowViolation("capability_denied");
  nonNull(caseId);
  return scoped(actor,()->{
   var current=load(actor,caseId,false);
   return jdbc.query(EVIDENCE_OPTION_COLUMNS+
    "WHERE cell_id=? AND facility_id=? AND decedent_ref=? AND case_id=? "+
    "AND (expected_version=? OR (for_action='AUTHORIZE_RELEASE' AND proof_kind='RELEASE_AUTHORIZATION')) "+
    "AND approved_by<>? AND revoked_at IS NULL AND valid_from<=clock_timestamp() AND valid_until>clock_timestamp() "+
    "ORDER BY proof_kind,valid_until DESC,external_ref LIMIT 100",
    (rs,i)->evidenceOption(rs),actor.cell(),actor.facility(),current.decedentRef(),caseId,current.version(),actor.actor());
  });
 }
 /** Current intake proofs of one decedent who has no case yet, for the intake form. Same exclusions as the step options. */
 public List<EvidenceOptionView> intakeEvidence(OperationWorkflow.Actor actor,UUID decedentRef){
  actor.require("m27:intake");
  nonNull(decedentRef);
  return scoped(actor,()->jdbc.query(EVIDENCE_OPTION_COLUMNS+
   "WHERE cell_id=? AND facility_id=? AND decedent_ref=? AND case_id IS NULL AND for_action='RECEIVE' AND expected_version=0 "+
   "AND approved_by<>? AND revoked_at IS NULL AND valid_from<=clock_timestamp() AND valid_until>clock_timestamp() "+
   "AND NOT EXISTS(SELECT 1 FROM medicuria_operations.mortuary_cases c WHERE c.cell_id=? AND c.facility_id=? AND c.decedent_ref=?) "+
   "ORDER BY proof_kind,valid_until DESC,external_ref LIMIT 100",
   (rs,i)->evidenceOption(rs),actor.cell(),actor.facility(),decedentRef,actor.actor(),actor.cell(),actor.facility(),decedentRef));
 }
 /** The whole custody chain of a case, in order. Needs m27:read. */
 public List<CustodyView> custodyHistory(OperationWorkflow.Actor actor,UUID id){
  actor.require("m27:read");
  return scoped(actor,()->{
   load(actor,nonNull(id),false);
   return jdbc.query("SELECT * FROM medicuria_operations.mortuary_custody_events "+
    "WHERE cell_id=? AND facility_id=? AND case_id=? ORDER BY case_version",
    (rs,i)->new CustodyView(rs.getLong("case_version"),rs.getString("event_type"),
      rs.getString("from_storage"),rs.getString("to_storage"),
      rs.getObject("actor_id",UUID.class),rs.getObject("receiving_staff_id",UUID.class),
      rs.getString("evidence_ref"),rs.getTimestamp("occurred_at").toInstant(),
      rs.getString("seal_ref"),rs.getString("condition_code"),
      rs.getObject("witness_staff_id",UUID.class),rs.getString("belongings_ref")),
    actor.cell(),actor.facility(),id);
  });
 }

 /** Only independently approved release reviewers can inspect administrative/court holds. */
 public List<HoldView> legalHolds(OperationWorkflow.Actor actor,UUID id){
  actor.require("m27:review");
  return scoped(actor,()->{
   load(actor,nonNull(id),false);
   return jdbc.query("SELECT hold_id,authority_ref,reason_code,active,ordered_at,rescinded_at "+
    "FROM medicuria_operations.mortuary_legal_holds "+
    "WHERE cell_id=? AND facility_id=? AND case_id=? ORDER BY ordered_at DESC LIMIT 100",
    (rs,i)->{
     var rescinded=rs.getTimestamp("rescinded_at");
     return new HoldView(rs.getObject("hold_id",UUID.class),
      rs.getString("authority_ref"),rs.getString("reason_code"),rs.getBoolean("active"),
      rs.getTimestamp("ordered_at").toInstant(),
      rescinded==null?null:rescinded.toInstant());
    },actor.cell(),actor.facility(),id);
  });
 }
 /** Who reviewed and who authorized the release. Needs m27:review. */
 public List<ApprovalView> approvals(OperationWorkflow.Actor actor,UUID id){
  actor.require("m27:review");
  return scoped(actor,()->{
   load(actor,nonNull(id),false);
   return jdbc.query("SELECT * FROM medicuria_operations.mortuary_release_reviews "+
    "WHERE cell_id=? AND facility_id=? AND case_id=? ORDER BY created_at",
    (rs,i)->new ApprovalView(rs.getString("stage"),rs.getObject("actor_id",UUID.class),
     rs.getLong("case_version"),rs.getTimestamp("created_at").toInstant()),
    actor.cell(),actor.facility(),id);
  });
 }
 /** The audit trail of a case, in order. Needs m27:audit. */
 public List<AuditView> audit(OperationWorkflow.Actor actor,UUID id){
  actor.require("m27:audit");
  return scoped(actor,()->{
   load(actor,nonNull(id),false);
   return jdbc.query("SELECT * FROM medicuria_operations.mortuary_audit_events "+
    "WHERE cell_id=? AND facility_id=? AND case_id=? ORDER BY case_version",
    (rs,i)->new AuditView(rs.getLong("case_version"),rs.getString("action"),
     rs.getString("from_state"),rs.getString("to_state"),
     rs.getObject("actor_id",UUID.class),rs.getTimestamp("occurred_at").toInstant()),
    actor.cell(),actor.facility(),id);
  });
 }
 /** Counts-only register report. Requires m27:review because it includes the number of active legal holds. */
 public SummaryView summary(OperationWorkflow.Actor actor){
  actor.require("m27:review");
  return scoped(actor,()->{
   Map<String,Long> byState=new LinkedHashMap<>();
   for(MortuaryWorkflow.State st:MortuaryWorkflow.State.values())byState.put(st.name(),0L);
   jdbc.query("SELECT state,count(*) n FROM medicuria_operations.mortuary_cases WHERE cell_id=? AND facility_id=? GROUP BY state",
    (RowCallbackHandler)rs->{byState.put(rs.getString("state"),rs.getLong("n"));},actor.cell(),actor.facility());
   long total=byState.values().stream().mapToLong(Long::longValue).sum();
   Long bays=jdbc.queryForObject("SELECT count(DISTINCT current_storage) FROM medicuria_operations.mortuary_cases "+
    "WHERE cell_id=? AND facility_id=? AND state<>'RELEASED' AND current_storage IS NOT NULL",
    Long.class,actor.cell(),actor.facility());
   Long holds=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.mortuary_legal_holds h "+
    "WHERE h.cell_id=? AND h.facility_id=? AND h.active",Long.class,actor.cell(),actor.facility());
   var oldest=jdbc.queryForObject("SELECT min(received_at) FROM medicuria_operations.mortuary_cases "+
    "WHERE cell_id=? AND facility_id=? AND state<>'RELEASED'",java.sql.Timestamp.class,actor.cell(),actor.facility());
   return new SummaryView(Instant.now(),total,byState,bays==null?0:bays,byState.get("RELEASE_REVIEWED"),
    holds==null?0:holds,oldest==null?null:oldest.toInstant());
  });
 }
 /**
  * P17 custody/release record data model (SAMPLE_ONLY, not issuable). Built from the same scoped rows as the case, custody and approval reads;
  * performs no write, issues no document and signs nothing.
  */
 public ReleaseRecordView releaseRecord(OperationWorkflow.Actor actor,UUID caseId){
  actor.require("m27:review");
  return scoped(actor,()->{
   CaseView c=caseView(actor,nonNull(caseId));
   List<CustodyView> custody=jdbc.query("SELECT * FROM medicuria_operations.mortuary_custody_events "+
    "WHERE cell_id=? AND facility_id=? AND case_id=? ORDER BY case_version",(rs,i)->new CustodyView(rs.getLong("case_version"),
     rs.getString("event_type"),rs.getString("from_storage"),rs.getString("to_storage"),rs.getObject("actor_id",UUID.class),
     rs.getObject("receiving_staff_id",UUID.class),rs.getString("evidence_ref"),rs.getTimestamp("occurred_at").toInstant(),
     rs.getString("seal_ref"),rs.getString("condition_code"),rs.getObject("witness_staff_id",UUID.class),rs.getString("belongings_ref")),
    actor.cell(),actor.facility(),caseId);
   List<ApprovalView> approvals=jdbc.query("SELECT * FROM medicuria_operations.mortuary_release_reviews "+
    "WHERE cell_id=? AND facility_id=? AND case_id=? ORDER BY created_at",(rs,i)->new ApprovalView(rs.getString("stage"),
     rs.getObject("actor_id",UUID.class),rs.getLong("case_version"),rs.getTimestamp("created_at").toInstant()),
    actor.cell(),actor.facility(),caseId);
   Long holds=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.mortuary_legal_holds "+
    "WHERE cell_id=? AND facility_id=? AND case_id=? AND active",Long.class,actor.cell(),actor.facility(),caseId);
   StringBuilder canon=new StringBuilder();
   canon.append(c.caseId()).append('|').append(c.decedentRef()).append('|').append(c.state()).append('|').append(c.version()).append('|')
    .append(c.originatingUnitRef()).append('|').append(c.belongingsSealRef()).append('|').append(c.receivedAt()).append('|').append(c.releasedAt());
   for(CustodyView e:custody)canon.append("|C").append(e.version()).append(e.eventType()).append(e.fromStorage()).append(e.toStorage())
    .append(e.actorId()).append(e.receivingStaffId()).append(e.evidenceRef()).append(e.sealRef()).append(e.conditionCode())
    .append(e.witnessStaffId()).append(e.belongingsRef()).append(e.occurredAt());
   for(ApprovalView a:approvals)canon.append("|A").append(a.stage()).append(a.actorId()).append(a.caseVersion()).append(a.createdAt());
   return new ReleaseRecordView("P17","SAMPLE_ONLY","SAMPLE_ONLY",false,
    List.of("TEMPLATE_SAMPLE_ONLY","LEGAL_REVIEW_PENDING","SIGNATURES_UNVERIFIED","RETENTION_POLICY_REQUIRED"),"UNVERIFIED",
    c.caseId(),c.decedentRef(),c.state(),c.version(),c.originatingUnitRef(),c.belongingsSealRef(),c.receivedAt(),c.releasedAt(),
    custody,approvals,holds==null?0:holds,digest(canon.toString()),Instant.now());
  });
 }
 /**
  * Read-only mortality reference for M01. Scope comes from the verified grant only. Reports
  * that M27 holds a case for the pseudonymous decedent reference and whether the independently
  * issued death and identity proofs are still unrevoked and unexpired. It does NOT confirm death
  * (adt:outcome:confirm-death is a separate authority) and fails closed: no case, other facility
  * or missing proof all yield not_found / false, never an inferred value.
  */
 public MortalityReferenceView mortalityReference(OperationWorkflow.Actor actor,UUID decedentRef){
  actor.require("m27:mortality_reference");
  nonNull(decedentRef);
  return scoped(actor,()->{
   var found=jdbc.query("SELECT case_id,decedent_ref,state,version,received_at,released_at,"+
    "death_ref,intake_ref FROM medicuria_operations.mortuary_cases "+
    "WHERE cell_id=? AND facility_id=? AND decedent_ref=?",
    (rs,i)->{
     var end=rs.getTimestamp("released_at");
     UUID id=rs.getObject("case_id",UUID.class);
     boolean death=currentProof(actor,decedentRef,"DEATH_CONFIRMED",rs.getString("death_ref"));
     boolean identity=currentProof(actor,decedentRef,"IDENTITY_ATTESTED",rs.getString("intake_ref"));
     return new MortalityReferenceView(decedentRef,id,rs.getString("state"),rs.getLong("version"),
      rs.getTimestamp("received_at").toInstant(),end==null?null:end.toInstant(),death,identity);
    },actor.cell(),actor.facility(),decedentRef);
   if(found.size()!=1)throw new WorkflowViolation("not_found");
   return found.getFirst();
  });
 }
 /** True while an intake proof with this reference is valid and not revoked. */
 private boolean currentProof(OperationWorkflow.Actor actor,UUID decedent,String kind,String ref){
  Long n=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.mortuary_authority_evidence "+
   "WHERE cell_id=? AND facility_id=? AND decedent_ref=? AND for_action='RECEIVE' "+
   "AND proof_kind=? AND external_ref=? AND revoked_at IS NULL "+
   "AND valid_from<=clock_timestamp() AND valid_until>clock_timestamp()",
   Long.class,actor.cell(),actor.facility(),decedent,kind,ref);
  return n!=null&&n>0;
 }
}
