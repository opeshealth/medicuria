package org.medicuria.longitudinal;

import org.medicuria.security.ClinicalAccessPolicy;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedClinicalAccessEvidence;
import java.time.Instant;
import java.util.*;
import org.medicuria.observation.ObservationAdmissionGuard;
import org.medicuria.observation.ObservationAlertJdbc;
import org.medicuria.observation.api.ObservationCorrectionQueue;
import org.medicuria.observation.ObservationPorts.*;
import static org.medicuria.longitudinal.ClinicalCaseCore.*;

/** M04-M06 application boundary. Caller identity/proof are trusted server-side dependencies only.
 * All data is read via the caller's scoped transactional adapter, never caller-supplied row IDs.
 * This class deliberately does not create a production database, OIDC verifier, or clinical policy.
 */
public final class LongitudinalAuthenticatedGateway {
  /** Closed workflow flags and identifiers only (no free text): which ADT step is waiting, the requested transfer ward and the ward of a recorded transfer. */
  public record CaseSummary(UUID encounterId,long revision,Stage stage,boolean onLeave,
                            boolean admissionRequested,boolean dischargeAuthorized,int notes,int observations,String auditHead,
                            boolean admissionApproved,boolean bedProposed,boolean transferRequested,boolean transferAccepted,
                            UUID transferDestination,UUID recordedTransferWard) {}
  private static final String TRANSFER_PREFIX="transfer-accepted:";
  /** The ward of the last recorded transfer, read from the stored location marker; anything else (free text) is never returned. */
  static UUID recordedTransferWard(String location){
    if(location==null||!location.startsWith(TRANSFER_PREFIX))return null;
    try{UUID id=UUID.fromString(location.substring(TRANSFER_PREFIX.length()));return id.toString().equals(location.substring(TRANSFER_PREFIX.length()))?id:null;}
    catch(IllegalArgumentException e){return null;}
  }
  public record AuditPage(List<AuditRow> rows,Long nextRevision) {}
  public record AuditRow(long revision,String operation,Instant at,String digest,UUID actor) {}
 public record NoteView(UUID id,Note.Status status,UUID author,String title,String body,boolean confidential,UUID parent,UUID signer,Instant signedAt,boolean cosignPending,Map<String,String> sections,boolean secondReviewRequired) {}
 /** sourceType is only the typed head (never the free-text detail); device is the staff-attested reference or null, not a registry fact; verifier is null until a second person decides. */
 public record ObservationView(UUID id,String code,String value,String unit,Instant measuredAt,Observation.Status status,UUID replaces,String sourceType,UUID verifier,String device,String interpretation,UUID author) {
  static ObservationView of(Observation o){return new ObservationView(o.id,o.code,o.value,o.unit,o.measuredAt,o.status,o.replaces,ObservationActions.sourceType(o),o.verifier,o.device==null||o.device.isEmpty()?null:o.device,ObservationActions.interpretation(o),o.author);}
 }
  /** author: who wrote the note; signedAt: when it was signed, null until then. */
  public record NoteIndexRow(UUID id,Note.Status status,String title,boolean confidential,UUID parent,boolean secondReviewRequired,UUID author,Instant signedAt) {}
  public record NoteIndexPage(List<NoteIndexRow> rows,UUID nextId) {}
  private final Persistence persistence;
  private final ClinicalCaseCore core;
  private final ObservationAdmissionGuard guard;
  private final QuarantineSink quarantine;
  private final AlertSink alerts;
  private final NoteSigningPolicy signing;
  /** The hospital's workflow rules (V513, V1219), set by the composition root; null keeps the two-person route everywhere. */
  private org.medicuria.workflowrules.WorkflowRules.Reader secondReviewRules;
  /** Wires the facility's workflow-rule reader, as the triage gateway is wired; without it no note is ever stamped exempt. */
  public LongitudinalAuthenticatedGateway workflowRules(org.medicuria.workflowrules.WorkflowRules.Reader reader){
    this.secondReviewRules=Objects.requireNonNull(reader);return this;
  }
  private org.medicuria.facility.api.OpenLabour labour=org.medicuria.facility.api.OpenLabour.UNKNOWN;
  /** Who says that a woman is in labour, so that maternity staff may request her admission. Without it nobody asks with the maternity right. */
  public LongitudinalAuthenticatedGateway openLabour(org.medicuria.facility.api.OpenLabour reads){this.labour=Objects.requireNonNull(reads);return this;}
  /** Records who read which part of a chart, in the transaction of the read. The deployed service sets it; a failure refuses the read. */
  @FunctionalInterface public interface ReadAudit {void record(java.sql.Connection chart,TrustedAccessContext reader,UUID patient,String operation) throws java.sql.SQLException;}
  private ReadAudit readAudit;
  private static final Map<String,String> READS=Map.of("encounter.read","chart:read","encounter.audit.read","chart_history:read","note.read","note:read","observation.read","observation:read");
  public LongitudinalAuthenticatedGateway readAudit(ReadAudit audit){this.readAudit=Objects.requireNonNull(audit);return this;}
  /** Whether the hospital switched this second-person rule off. No reader, or a rule that cannot be read, keeps the second person. */
  private boolean alone(TrustedAccessContext identity,org.medicuria.workflowrules.WorkflowRule rule){
    return secondReviewRules!=null&&!org.medicuria.workflowrules.WorkflowRules.enforced(secondReviewRules,identity,rule);
  }
  private static final Set<String> DECIDES_MEASUREMENT=Set.of("observation.verify","observation.reject","observation.verify_correction");
  /** What the note says to its reader: a note still open is not waiting for a review when its own author may sign it alone now. */
  private static boolean reviewNeeded(Note n,UUID reader,boolean exempt){
    return n.secondReviewRequired&&!(exempt&&!n.isImmutable()&&n.parent==null&&n.author.equals(reader));
  }
  /** Whether a new draft by this author is stamped exempt from the second review: the rule is off at this facility AND the author
   *  holds the separate single-sign capability (session and evidence intersection). An unreadable rule keeps the review. */
  private boolean singleSignatureExempt(TrustedAccessContext identity,Actor actor){
    if(secondReviewRules==null)return false;
    if(org.medicuria.workflowrules.WorkflowRules.enforced(secondReviewRules,identity,org.medicuria.workflowrules.WorkflowRule.NOTE_SECOND_REVIEW_REQUIRED))return false;
    return actor.capabilities().contains("note.single_sign");
  }
  public LongitudinalAuthenticatedGateway(Persistence persistence){
    this(persistence,ObservationAdmissionGuard.unconfigured(),null,ObservationAlertJdbc::record);
  }
  /** @param guard terminology / policy / device admission (see ObservationAdmissionGuard); @param quarantine where untrusted measurements are held
   *  (null: a quarantine decision refuses the command instead); @param alerts writes the local alert in the transaction that records the measurement */
  public LongitudinalAuthenticatedGateway(Persistence persistence,ObservationAdmissionGuard guard,QuarantineSink quarantine,
                                          AlertSink alerts){
    this(persistence,guard,quarantine,alerts,NoteSigningPolicy.denyAll());
  }
  /** Default observation wiring with an explicit M05 signing-authority policy. */
  public LongitudinalAuthenticatedGateway(Persistence persistence,NoteSigningPolicy signing){
    this(persistence,ObservationAdmissionGuard.unconfigured(),null,ObservationAlertJdbc::record,signing);
  }
  /** @param signing M05 signing-authority policy; the shorter constructors use {@link NoteSigningPolicy#denyAll()}, so nobody can sign until the hospital configures it */
  public LongitudinalAuthenticatedGateway(Persistence persistence,ObservationAdmissionGuard guard,QuarantineSink quarantine,
                                          AlertSink alerts,NoteSigningPolicy signing){
    this.signing=Objects.requireNonNull(signing);
    this.persistence=Objects.requireNonNull(persistence);this.core=new ClinicalCaseCore(persistence);
    this.guard=Objects.requireNonNull(guard);this.quarantine=quarantine;this.alerts=Objects.requireNonNull(alerts);
  }
  private Result observationCommand(TrustedAccessContext identity,Scope scope,Actor actor,Command command,String operation,
                                    Map<String,String> inputs,Instant now){
    return observationCommand(identity,scope,actor,command,operation,inputs,now,false);
  }
  private Result observationCommand(TrustedAccessContext identity,Scope scope,Actor actor,Command command,String operation,
                                    Map<String,String> inputs,Instant now,boolean reviewedRelease){
    // Drawing 21: a correction and its decision also go on the facility worklist, in the same transaction as the record (V962).
    boolean alone=DECIDES_MEASUREMENT.contains(operation)&&alone(identity,org.medicuria.workflowrules.WorkflowRule.OBSERVATION_VERIFICATION_SECOND_PERSON);
    if(!guard.consults(operation))return ObservationActions.run(core,scope,actor,command,operation,inputs,new ObservationActions.SourceProof(){
        @Override public String device(Observation o){return ObservationActions.SourceProof.NONE.device(o);}
        @Override public void commitWith(java.sql.Connection transaction){
          ObservationCorrectionQueue.project(transaction,scope.tenant(),scope.facility(),scope.patient(),scope.encounter(),actor.id(),command.id(),operation,inputs,now);
        }
      },in->{},alone);
    // Rehearse the command and store nothing. It proves authority, revision and state before any peer is asked, yields the facts the peers need, and releases
    // the patient record: no lock is held across a network call. The real command below fails on any revision change, so it acts on the same facts.
    var rehearsed=new State[1];var validated=new ArrayList<Map<String,String>>();
    Result rehearsal=ObservationActions.run(new ClinicalCaseCore(rehearsalOf(persistence,rehearsed)),scope,actor,command,operation,inputs,o->null,validated::add,alone);
    if(rehearsal.replay())return rehearsal;
    var in=validated.getFirst();
    Observation subject=subjectOf(rehearsed[0],in);
    try{
      var d=guard.evaluate(scope.tenant(),scope.facility(),scope.patient(),operation,in,now,reviewedRelease);
      var kept=new LinkedHashMap<String,String>();
      if(d.terminology()!=null)kept.put("system:terminology",d.terminology());
      boolean capture=guard.isCapture(operation);
      if(capture)kept.put("system:interpretation",d.unavailable()==null?d.interpretation():d.interpretation()+":"+d.unavailable());
      if(d.outcome()==ObservationAdmissionGuard.Outcome.REJECT)throw new ObservationAdmissionGuard.Refusal(d.reasonCode());
      if(d.outcome()==ObservationAdmissionGuard.Outcome.QUARANTINE)throw new ObservationAdmissionGuard.Quarantined(d,in);
      final ObservationAlert raised=alertOf(d,capture,command,scope,subject.id,rehearsed[0].responsible,now,kept);
      boolean claimed=guard.isDeviceClaim(operation)&&ObservationActions.sourceType(subject).equals("DEVICE_VERIFIED");
      var fresh=org.medicuria.safety.EvidenceFreshness.start();
      String device=claimed?guard.requireVerifiedDevice(new DeviceClaim(scope.tenant(),scope.facility(),scope.patient(),subject.device,subject.code,subject.unit,subject.measuredAt)):null;
      return ObservationActions.run(core,scope,actor,command,operation,inputs,new ObservationActions.SourceProof(){
        @Override public String device(Observation o){
          if(!claimed||!o.id.equals(subject.id)||!o.device.equals(subject.device))throw new ObservationAdmissionGuard.Refusal("DEVICE_REGISTRY_UNAVAILABLE");
          return device;
        }
        @Override public Map<String,String> captured(){return kept;}
        @Override public void commitWith(java.sql.Connection transaction){
          // Only a device claim rests on M36's answer. A measurement itself is never refused because a peer's answer has aged.
          try{if(claimed)fresh.use();fresh.require();}catch(org.medicuria.safety.SafetyRefused expired){throw new ObservationAdmissionGuard.Refusal("DEVICE_EVIDENCE_EXPIRED");}
          if(raised!=null)alerts.record(transaction,identity,raised);
          ObservationCorrectionQueue.project(transaction,scope.tenant(),scope.facility(),scope.patient(),scope.encounter(),actor.id(),command.id(),operation,inputs,now);
        }
      },x->{},alone);
    }catch(ObservationAdmissionGuard.Quarantined q){
      if(quarantine==null)throw new ObservationAdmissionGuard.Refusal(q.decision().reasonCode());
      quarantine.quarantine(identity,new QuarantineRequest(command.id(),scope.patient(),scope.encounter(),operation,
        q.inputs().get("code"),q.inputs().get("unit"),q.decision().reasonCode(),q.decision().policy()==null?null:q.decision().policy().policyId(),q.inputs(),now));
      throw q;
    }
  }
  /** The alert of an admitted measurement, or null. A critical one is also marked on the measurement ({@code kept}). */
  private static ObservationAlert alertOf(ObservationAdmissionGuard.Decision d,boolean capture,Command command,Scope scope,UUID measurement,UUID responsible,
                                          Instant now,Map<String,String> kept){
    if(d.outcome()==ObservationAdmissionGuard.Outcome.ADMIT_AND_ESCALATE){
      var alert=new ObservationAlert(UUID.randomUUID(),AlertKind.CRITICAL,d.unavailable(),command.id(),scope.patient(),scope.encounter(),measurement,
          d.direction(),d.policy().policyId(),d.policy().version(),responsible,now);
      kept.put("system:critical-alert","alert:"+alert.alertId()+" "+d.direction()+" policy:"+d.policy().policyId()+"/"+d.policy().version());
      return alert;
    }
    // The measurement may be critical and nothing could say so. A person has to look at it.
    return capture&&d.unavailable()!=null?new ObservationAlert(UUID.randomUUID(),AlertKind.INTERPRETATION_UNAVAILABLE,d.unavailable(),command.id(),
        scope.patient(),scope.encounter(),measurement,null,null,null,responsible,now):null;
  }
  /**
   * One set of vital signs: every reading is judged as if it were recorded alone, and the set is recorded in one step or not at all. A refused reading
   * refuses the set. Readings that must wait for a second person are held one by one, each as its own single capture, and the set is answered with their
   * names (409): nothing of it is in the record, and the form sends the others again as a new set. Every critical reading raises its own alert in the
   * transaction that records the set.
   */
  private Result vitalSigns(TrustedAccessContext identity,Scope scope,Actor actor,Command command,Map<String,String> inputs,Instant now){
    // Rehearsed first, as observationCommand does: the peers are asked with no lock held.
    var rehearsed=new State[1];var validated=new ArrayList<Map<String,String>>();
    Result rehearsal=ObservationActions.run(new ClinicalCaseCore(rehearsalOf(persistence,rehearsed)),scope,actor,command,VitalSignsSet.OPERATION,inputs,o->null,validated::add);
    if(rehearsal.replay())return rehearsal;
    var in=validated.getFirst();String measuredAt=in.get("measuredAt");
    var kept=new HashMap<UUID,Map<String,String>>();var raised=new ArrayList<ObservationAlert>();
    var held=new LinkedHashMap<VitalSignsSet.Reading,ObservationAdmissionGuard.Decision>();
    for(var reading:VitalSignsSet.decode(in.get("readings"))){
      if(!guard.consults(reading.operation()))continue;
      var d=guard.evaluate(scope.tenant(),scope.facility(),scope.patient(),reading.operation(),reading.capture(measuredAt),now,false);
      if(d.outcome()==ObservationAdmissionGuard.Outcome.REJECT)throw new ObservationAdmissionGuard.Refusal(d.reasonCode());
      if(d.outcome()==ObservationAdmissionGuard.Outcome.QUARANTINE){held.put(reading,d);continue;}
      var marks=new LinkedHashMap<String,String>();
      if(d.terminology()!=null)marks.put("system:terminology",d.terminology());
      marks.put("system:interpretation",d.unavailable()==null?d.interpretation():d.interpretation()+":"+d.unavailable());
      var alert=alertOf(d,true,command,scope,reading.id(),rehearsed[0].responsible,now,marks);
      if(alert!=null)raised.add(alert);
      kept.put(reading.id(),marks);
    }
    if(!held.isEmpty()){
      if(quarantine==null)throw new ObservationAdmissionGuard.Refusal(held.values().iterator().next().reasonCode());
      held.forEach((reading,d)->{
        // One held item has one command. It is derived from the set and the measurement, so the set sent again after a lost answer holds nothing twice.
        UUID single=UUID.nameUUIDFromBytes((command.id()+"|"+reading.id()).getBytes(java.nio.charset.StandardCharsets.UTF_8));
        quarantine.quarantine(identity,new QuarantineRequest(single,scope.patient(),scope.encounter(),reading.operation(),reading.code(),reading.unit(),
          d.reasonCode(),d.policy()==null?null:d.policy().policyId(),reading.capture(measuredAt),now));
      });
      throw new ObservationAdmissionGuard.SetHeld(held.keySet().stream().map(VitalSignsSet.Reading::id).toList());
    }
    return ObservationActions.run(core,scope,actor,command,VitalSignsSet.OPERATION,inputs,new ObservationActions.SourceProof(){
      @Override public String device(Observation o){return ObservationActions.SourceProof.NONE.device(o);}
      @Override public Map<String,String> captured(UUID observation){return kept.getOrDefault(observation,Map.of());}
      @Override public void commitWith(java.sql.Connection transaction){for(var alert:raised)alerts.record(transaction,identity,alert);}
    },x->{});
  }
  private static Observation subjectOf(State after,Map<String,String> in){return ClinicalCaseCore.observation(after,ClinicalActionInput.requiredId(in,"observationId"));}
  /** The same scoped, locked load, with the write kept in memory. */
  private static Persistence rehearsalOf(Persistence real,State[] next){
    return new Persistence(){
      @Override public <T> T transaction(Scope scope,java.util.function.Function<Tx,T> action){
        return real.transaction(scope,tx->action.apply(new Tx(){
          @Override public State loadLocked(){return tx.loadLocked();}
          @Override public java.sql.Connection connection(){return tx.connection();}
          @Override public void saveAtomically(State after,Event event,Receipt receipt){next[0]=after;}
        }));
      }
    };
  }
  private Actor authorize(TrustedAccessContext identity,TrustedClinicalAccessEvidence proof,Scope scope,
                          String capability,Instant now){
    if(identity==null||proof==null||scope==null||now==null||
       ClinicalAccessPolicy.authorize(identity,proof,scope.tenant(),scope.facility(),scope.patient(),capability,now)
         !=ClinicalAccessPolicy.Decision.ALLOWED)throw new SecurityException("clinical resource unavailable");
    // Additional action-specific grants must be authorized in BOTH current session and signed-off policy evidence.
    var intersection=new HashSet<>(identity.capabilities());intersection.retainAll(proof.authorizedOperations());
    return new Actor(identity.actorId(),intersection);
  }
  /** The right a command is taken with. Maternity staff without encounter.write may do one step of a visit: ask for the admission of a woman in labour.
   *  The labour is checked in the writing transaction; the approval stays with whoever may approve admissions. */
  static String capability(TrustedAccessContext identity,String op){
    if("encounter.request_admission".equals(op)&&!identity.capabilities().contains("encounter.write")&&identity.capabilities().contains("maternity:write"))return "maternity:write";
    return capability(op);
  }
  private void requireLabour(Persistence.Tx tx,Scope scope){
    try{
      if(tx.connection()!=null&&labour.of(tx.connection(),scope.tenant(),scope.facility(),scope.patient()))return;
    }catch(java.sql.SQLException e){throw new IllegalStateException("clinical persistence unavailable",e);}
    throw new SecurityException("clinical resource unavailable");
  }
  private static String capability(String op){
    if(EncounterActions.OPERATIONS.contains(op))return "encounter.write";
    if(NoteActions.OPERATIONS.contains(op))return "note.write";
    if(ObservationActions.isOperation(op) &&
       !Set.of("observation.timeline","observation.correction_lineage").contains(op))return "observation.write";
    throw new IllegalArgumentException("unsupported clinical action");
  }
  /**
   * Runs one command on a visit. The right and its evidence are checked first, and the time is always the server's. For a signature the signing right is
   * checked again inside the transaction, in case it was withdrawn in between.
   */
  public Result command(TrustedAccessContext identity,TrustedClinicalAccessEvidence proof,Scope scope,Command command,
                        String operation,Map<String,String> inputs,Instant serverNow){
    Objects.requireNonNull(command);Objects.requireNonNull(inputs);
    String cap=capability(identity,operation);
    Actor actor=authorize(identity,proof,scope,cap,serverNow);
    // The action timestamp must be supplied by the trusted server clock, not from a client request.
    if(!serverNow.equals(command.at()))throw new SecurityException("untrusted command timestamp");
    if(operation.startsWith("encounter."))return EncounterActions.run(core,scope,actor,command,operation,inputs,new EncounterActions.Alone(
        operation.endsWith("_admission")&&alone(identity,org.medicuria.workflowrules.WorkflowRule.ENCOUNTER_ADMISSION_SECOND_PERSON),
        operation.endsWith("_transfer")&&alone(identity,org.medicuria.workflowrules.WorkflowRule.ENCOUNTER_TRANSFER_SECOND_PERSON)),
        cap,tx->{if(cap.equals("maternity:write"))requireLabour(tx,scope);});
    if(operation.startsWith("note.")){
      // Signature operations need positive registry authority for the AUTHENTICATED actor, checked before any state change. The refusal has its own code: the person already
      // has access to the patient here, and must learn that it is their signing right and not the note.
      if(!signing.permits(identity,operation,serverNow))throw new NoteSigningPolicy.AuthorityMissing();
      // Asked again where the revision is written, so a privilege withdrawn since the first check cannot sign.
      return NoteActions.run(core,scope,actor,command,operation,inputs,tx->{
        if(!signing.permitsInTransaction(tx.connection(),identity,operation,serverNow))throw new NoteSigningPolicy.AuthorityMissing();
      },singleSignatureExempt(identity,actor));
    }
    if(operation.equals(VitalSignsSet.OPERATION))return vitalSigns(identity,scope,actor,command,inputs,serverNow);
    return observationCommand(identity,scope,actor,command,operation,inputs,serverNow);
  }
  /**
   * M06 quarantine re-entry: records a measurement that a DIFFERENT person released from quarantine. The caller (ObservationReentryService) supplies the
   * original command id and the exact reviewed inputs read back from the sealed quarantine row, never client values. Same authorization as a normal
   * capture (observation.write in the session AND the signed-off evidence); the staleness / plausibility holds are not re-applied, every other check is.
   * Only capture operations qualify. The result is an ordinary unverified capture that still needs independent verification.
   */
  public Result reenterReleased(TrustedAccessContext identity,TrustedClinicalAccessEvidence proof,Scope scope,Command command,
                                String operation,Map<String,String> reviewedInputs,Instant serverNow){
    Objects.requireNonNull(command);Objects.requireNonNull(reviewedInputs);
    if(!guard.isCapture(operation))throw new IllegalArgumentException("only capture operations can be re-entered");
    Actor actor=authorize(identity,proof,scope,"observation.write",serverNow);
    if(!serverNow.equals(command.at()))throw new SecurityException("untrusted command timestamp");
    return observationCommand(identity,scope,actor,command,operation,reviewedInputs,serverNow,true);
  }
  private State read(TrustedAccessContext identity,TrustedClinicalAccessEvidence proof,Scope scope,String cap,Instant now){
    authorize(identity,proof,scope,cap,now);
    return persistence.transaction(scope,tx->{
      // Shared: a chart asks for the summary, the notes and the vital signs of one visit at the same moment, and they must not queue behind each other.
      State s=tx.loadShared();
      if(s==null||!scope.equals(s.scope)||!ClinicalCaseCore.auditValid(s))
        throw new SecurityException("clinical resource unavailable");
      if(readAudit!=null)try{readAudit.record(tx.connection(),identity,scope.patient(),READS.get(cap));}
      catch(java.sql.SQLException e){throw new IllegalStateException("clinical read record unavailable",e);}
      return new State(s);
    });
  }
  public CaseSummary summary(TrustedAccessContext caller,TrustedClinicalAccessEvidence proof,Scope scope,Instant now){
    State s=read(caller,proof,scope,"encounter.read",now);
    return new CaseSummary(scope.encounter(),s.revision,s.stage,s.onLeave,s.admissionRequested,s.dischargeAuthorized,
      s.notes.size(),s.observations.size(),s.events.isEmpty()?"0".repeat(64):s.events.get(s.events.size()-1).hash(),
      s.admissionApproved,s.bedReservation!=null,s.transferRequested,s.transferAccepted,s.transferDestination,recordedTransferWard(s.location));
  }
  /** The steps of a visit. Needs encounter.audit.read; at most 100 lines a page. */
  public AuditPage history(TrustedAccessContext caller,TrustedClinicalAccessEvidence proof,Scope scope,
                           long afterRevision,int limit,Instant now){
    if(afterRevision<0||limit<1||limit>100)throw new IllegalArgumentException("invalid history page");
    State s=read(caller,proof,scope,"encounter.audit.read",now);
    List<Event> matches=s.events.stream().filter(e->e.revision()>afterRevision).limit(limit+1L).toList();
    boolean more=matches.size()>limit;
    var shown=more?matches.subList(0,limit):matches;
    return new AuditPage(shown.stream().map(e->new AuditRow(e.revision(),e.action(),e.at(),e.hash(),e.actor())).toList(),
      more?shown.get(shown.size()-1).revision():null);
  }
  /** One note. A confidential note needs note.read.confidential as well. */
  public NoteView note(TrustedAccessContext caller,TrustedClinicalAccessEvidence proof,Scope scope,UUID noteId,Instant now){
    Objects.requireNonNull(noteId);State s=read(caller,proof,scope,"note.read",now);
    Note n=ClinicalCaseCore.note(s,noteId);
    if(n.confidential)authorize(caller,proof,scope,"note.read.confidential",now);
    return new NoteView(n.id,n.status,n.author,n.title,n.body,n.confidential,n.parent,n.signer,n.signedAt,n.requiresCosign&&n.cosigner==null,Map.copyOf(n.sections),
      reviewNeeded(n,caller.actorId(),n.secondReviewRequired&&singleSignatureExempt(caller,authorize(caller,proof,scope,"note.read",now))));
  }
  /** Bounded note metadata listing; confidential notes must be omitted without explicit privilege. */
  public NoteIndexPage noteIndex(TrustedAccessContext caller,TrustedClinicalAccessEvidence proof,Scope scope,
                                 UUID afterId,int limit,Instant now){
    if(limit<1||limit>100)throw new IllegalArgumentException("invalid page");
    State s=read(caller,proof,scope,"note.read",now);
    boolean confidentialAllowed=ClinicalAccessPolicy.authorize(caller,proof,scope.tenant(),scope.facility(),
       scope.patient(),"note.read.confidential",now)==ClinicalAccessPolicy.Decision.ALLOWED;
    List<Note> candidates=s.notes.values().stream().filter(n->!n.confidential||confidentialAllowed)
      .filter(n->afterId==null||n.id.compareTo(afterId)>0).sorted(Comparator.comparing(n->n.id))
      .limit(limit+1L).toList();boolean more=candidates.size()>limit;
    List<Note> shown=more?candidates.subList(0,limit):candidates;
    boolean exempt=shown.stream().anyMatch(n->n.secondReviewRequired)&&singleSignatureExempt(caller,authorize(caller,proof,scope,"note.read",now));
    return new NoteIndexPage(shown.stream().map(n->new NoteIndexRow(n.id,n.status,n.title,n.confidential,n.parent,reviewNeeded(n,caller.actorId(),exempt),n.author,n.signedAt)).toList(),
      more?shown.get(shown.size()-1).id:null);
  }
  /** Patient-scoped correction history, including ancestors and descendants. No automatic interpretations. */
  public List<ObservationView> observationLineage(TrustedAccessContext caller,TrustedClinicalAccessEvidence proof,
                                                   Scope scope,UUID selected,Instant now){
    Objects.requireNonNull(selected);State s=read(caller,proof,scope,"observation.read",now);
    Actor a=authorize(caller,proof,scope,"observation.read",now);
    return ObservationActions.correctionLineage(s,scope,a,selected).stream().map(ObservationView::of).toList();
  }
  public record ObservationPage(List<ObservationView> rows,UUID nextCursor) {}
  /** Cursor-paged observation list for one code (afterId = last id of the previous page). */
  public ObservationPage observationPage(TrustedAccessContext caller,TrustedClinicalAccessEvidence proof,Scope scope,
                                         String code,UUID afterId,int limit,Instant now){
    State s=read(caller,proof,scope,"observation.read",now);
    Actor actor=authorize(caller,proof,scope,"observation.read",now);
    var page=ObservationActions.timelinePage(s,scope,actor,code,afterId,limit);
    return new ObservationPage(page.rows().stream().map(ObservationView::of).toList(),page.next());
  }
  /** The first page of several codes from one opening of the visit, in the order asked; each code goes on with its own cursor in observationPage. */
  public Map<String,ObservationPage> observationLists(TrustedAccessContext caller,TrustedClinicalAccessEvidence proof,Scope scope,
                                                      List<String> codes,int limit,Instant now){
    State s=read(caller,proof,scope,"observation.read",now);
    Actor actor=authorize(caller,proof,scope,"observation.read",now);
    var lists=new LinkedHashMap<String,ObservationPage>();
    for(String code:codes){
      var page=ObservationActions.timelinePage(s,scope,actor,code,null,limit);
      lists.put(code,new ObservationPage(page.rows().stream().map(ObservationView::of).toList(),page.next()));
    }
    return lists;
  }
  public List<ObservationView> observationTimeline(TrustedAccessContext caller,TrustedClinicalAccessEvidence proof,Scope scope,
                                                   String code,int limit,Instant now){
    State s=read(caller,proof,scope,"observation.read",now);
    Actor actor=authorize(caller,proof,scope,"observation.read",now);
    return ObservationActions.timeline(s,scope,actor,code,limit).stream().map(ObservationView::of).toList();
  }
}
