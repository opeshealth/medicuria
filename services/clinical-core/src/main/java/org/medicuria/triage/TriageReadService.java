package org.medicuria.triage;
import org.medicuria.security.*;
import java.time.*;
import java.util.*;
import java.util.function.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
/** Security-filtered read projections only; not a cache, HTTP handler or authorized replacement for PostgreSQL RLS. */
public final class TriageReadService {
 public record Summary(UUID id,TriageCase.Stage stage,UUID station,UUID assignee,int revision,Instant arrivedAt,boolean paused,boolean safetyHold,boolean manuallyEscalated,String firstLook,String paymentState,Instant paymentCheckedAt,boolean emergency,String priorityCode,String consultationPoint,String arrivalChannel,Instant signedAt,String visitReason){
  /** Without what the patient said (older callers and tests). */
  public Summary(UUID id,TriageCase.Stage stage,UUID station,UUID assignee,int revision,Instant arrivedAt,boolean paused,boolean safetyHold,boolean manuallyEscalated,String firstLook,String paymentState,Instant paymentCheckedAt,boolean emergency,String priorityCode,String consultationPoint,String arrivalChannel,Instant signedAt){
   this(id,stage,station,assignee,revision,arrivedAt,paused,safetyHold,manuallyEscalated,firstLook,paymentState,paymentCheckedAt,emergency,priorityCode,consultationPoint,arrivalChannel,signedAt,null);}
  /** Without the arrival channel and the signing time (older callers and tests). */
  public Summary(UUID id,TriageCase.Stage stage,UUID station,UUID assignee,int revision,Instant arrivedAt,boolean paused,boolean safetyHold,boolean manuallyEscalated,String firstLook,String paymentState,Instant paymentCheckedAt,boolean emergency,String priorityCode,String consultationPoint){
   this(id,stage,station,assignee,revision,arrivedAt,paused,safetyHold,manuallyEscalated,firstLook,paymentState,paymentCheckedAt,emergency,priorityCode,consultationPoint,null,null,null);}
 }
 private Summary project(TriageCase c){return new Summary(c.id(),c.stage(),c.station(),c.assignee(),c.revision(),c.arrivedAt(),c.paused(),c.safetyHold(),c.escalationReason()!=null,
  c.metadata().get("firstLook"),c.metadata().get("paymentState"),c.metadata().containsKey("paymentCheckedAt")?Instant.parse(c.metadata().get("paymentCheckedAt")):null,TriageQueueService.emergency(c),c.clinicianPriority(),c.metadata().get("handoverDestination"),c.metadata().get("arrivalChannel"),ConsultationJdbc.triagedAt(c),visitReason(c.metadata()));}
 static final int VISIT_REASON_MAX=200;
 /** The labels the triage form writes in front of the nurse's answers, in both languages (web: lib/consultation/triage-rows.mjs). */
 private static final Pattern COMPLAINT_LINE=Pattern.compile("(?i)^(?:Main complaint|Motif principal)\\s*:\\s*(\\S.*)$");
 private static final Pattern ANSWER_LINE=Pattern.compile("(?iu)^(?:Arrived|Arriv\u00e9e|Main complaint|Motif principal|Since|Depuis|Danger signs|Signes de danger|Medicine taken|M\u00e9dicaments? pris|Allergies|Pregnant|Enceinte|Notes|Proposed priority|Priorit\u00e9 propos\u00e9e|Send to|Envoy\u00e9 \u00e0)\\s*:.*$");
 /** The complaint the nurse wrote on the triage form, or null when the note has none. */
 static String complaint(Map<String,String> metadata){
  return Objects.toString(metadata.get("assessmentNarrative"),"").lines().map(String::strip).map(COMPLAINT_LINE::matcher).filter(Matcher::matches).map(m->m.group(1).strip()).findFirst().orElse(null);
 }
 /** The first line of a note that carries none of the form's labels; null for the form's own note, whose first line says how the patient arrived. */
 private static String freeNote(Map<String,String> metadata){
  String note=Objects.toString(metadata.get("assessmentNarrative"),"").strip();
  return note.lines().map(String::strip).anyMatch(l->ANSWER_LINE.matcher(l).matches())?null:note.lines().findFirst().orElse(null);
 }
 /**
  * What the patient came for, as one short line for a list: the complaint the nurse wrote at triage, else the reason recorded at arrival, else the first
  * line of a note without the form's labels; null when none is recorded. How the patient arrived is never a reason.
  */
 static String visitReason(Map<String,String> metadata){
  for(String text:new String[]{complaint(metadata),metadata.get("arrivalReason"),freeNote(metadata)}){
   String line=Objects.toString(text,"").strip().lines().findFirst().orElse("").strip();
   if(line.isEmpty())continue;
   if(line.length()<=VISIT_REASON_MAX)return line;
   int end=Character.isHighSurrogate(line.charAt(VISIT_REASON_MAX-1))?VISIT_REASON_MAX-1:VISIT_REASON_MAX;
   return line.substring(0,end);
  }
  return null;
 }
 private boolean allowed(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,Instant now){
  if(c==null)return false;
  return ClinicalAccessPolicy.authorize(a,e,c.tenant(),c.facility(),c.patient(),"triage:read",now)==ClinicalAccessPolicy.Decision.ALLOWED;
 }
 private List<Summary> filter(TrustedAccessContext a,TrustedClinicalAccessEvidence e,Collection<TriageCase> rows,Instant now,Predicate<TriageCase> p){
  if(rows==null||now==null||a==null||e==null)throw new SecurityException("triage worklist unavailable");
  return rows.stream().filter(c->allowed(a,e,c,now)).filter(p).map(this::project)
    .sorted(Comparator.comparing(Summary::arrivedAt).thenComparing(Summary::id)).toList();
 }
 public Summary caseSummary(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,Instant now){if(!allowed(a,e,c,now))throw new SecurityException("triage resource unavailable");return project(c);}
 /** Whether a case can appear on any facility triage list (V219 open_work). Must cover every list view that filters on it: a case stays open until it is handed over or closed. */
 static boolean openWork(TriageCase c){
  return c.stage()==TriageCase.Stage.ARRIVED||c.stage()==TriageCase.Stage.WAITING||c.stage()==TriageCase.Stage.CALLED||c.stage()==TriageCase.Stage.ASSESSING
   ||c.stage()==TriageCase.Stage.ASSESSED||c.stage()==TriageCase.Stage.PRIORITIZED||c.stage()==TriageCase.Stage.ASSIGNED
   ||c.safetyHold()||c.escalationReason()!=null||c.metadata().containsKey("reassessmentRequestedAt")
   ||(c.metadata().containsKey("handoverRequestedAt")&&!c.metadata().containsKey("receiverAcknowledgedAt")&&c.stage()!=TriageCase.Stage.CLOSED);
 }
 public List<Summary> facilityQueue(TrustedAccessContext a,TrustedClinicalAccessEvidence e,Collection<TriageCase> rows,Instant now){return filter(a,e,rows,now,c->c.stage()==TriageCase.Stage.ARRIVED||c.stage()==TriageCase.Stage.WAITING||c.stage()==TriageCase.Stage.CALLED||c.stage()==TriageCase.Stage.ASSESSING);}
 /** Signed assessments with no priority yet. */
 public List<Summary> awaitingPriority(TrustedAccessContext a,TrustedClinicalAccessEvidence e,Collection<TriageCase> rows,Instant now){return filter(a,e,rows,now,c->c.stage()==TriageCase.Stage.ASSESSED);}
 /** Prioritised patients not yet assigned to a clinician. */
 public List<Summary> awaitingAssignment(TrustedAccessContext a,TrustedClinicalAccessEvidence e,Collection<TriageCase> rows,Instant now){return filter(a,e,rows,now,c->c.stage()==TriageCase.Stage.PRIORITIZED);}
 /** Assigned patients waiting for the receiving clinician, until the handover is finalised. */
 public List<Summary> consultationWaiting(TrustedAccessContext a,TrustedClinicalAccessEvidence e,Collection<TriageCase> rows,Instant now){return filter(a,e,rows,now,c->c.stage()==TriageCase.Stage.ASSIGNED);}
 // The triage board lists a patient from arrival until the assessment is signed: first look and queue entry happen on this list.
 public List<Summary> stationQueue(TrustedAccessContext a,TrustedClinicalAccessEvidence e,Collection<TriageCase> rows,Instant now,UUID station){if(station==null)throw new IllegalArgumentException("station required");return filter(a,e,rows,now,c->station.equals(c.station())&&(c.stage()==TriageCase.Stage.WAITING||c.stage()==TriageCase.Stage.CALLED));}
 public List<Summary> pendingHandovers(TrustedAccessContext a,TrustedClinicalAccessEvidence e,Collection<TriageCase> rows,Instant now){return filter(a,e,rows,now,c->c.metadata().containsKey("handoverRequestedAt")&&!c.metadata().containsKey("receiverAcknowledgedAt")&&c.stage()!=TriageCase.Stage.CLOSED);}
 public List<Summary> manualEscalations(TrustedAccessContext a,TrustedClinicalAccessEvidence e,Collection<TriageCase> rows,Instant now){return filter(a,e,rows,now,c->c.escalationReason()!=null);}
 public List<Summary> pendingReassessments(TrustedAccessContext a,TrustedClinicalAccessEvidence e,Collection<TriageCase> rows,Instant now){return filter(a,e,rows,now,c->c.metadata().containsKey("reassessmentRequestedAt"));}
 /** Cases whose reassessment interval, defined by the ACTIVE acuity policy for the case priority, has elapsed. Cases without a defined interval are never reported (no interval is assumed). */
 public List<Summary> overdueReassessments(TrustedAccessContext a,TrustedClinicalAccessEvidence e,Collection<TriageCase> rows,Instant now,TriageAcuityPolicy policy){
  if(policy==null)throw new IllegalArgumentException("acuity policy required");
  return filter(a,e,rows,now,c->reassessmentDueAt(c,policy).map(due->!due.isAfter(now)).orElse(false));
 }
 private static boolean ended(TriageCase c){return c.stage()==TriageCase.Stage.CLOSED||c.stage()==TriageCase.Stage.HANDED_OVER;}
 private static Optional<Instant> reassessmentDueAt(TriageCase c,TriageAcuityPolicy policy){
  if(policy==null||ended(c)||c.clinicianPriority()==null)return Optional.empty();
  return TriageAcuityPolicy.reassessmentBasis(c).flatMap(b->policy.reassessmentDueAt(c.clinicianPriority(),b));
 }
 /** Additive queue annotation (M03-S01): wait duration, the recorded priority code with its governed labels, and reassessment due/overdue. Derived only from the audited case and the ACTIVE policy; nothing is assumed when either is absent. */
 public record Annotation(UUID id,TriageCase.Stage stage,int revision,Instant arrivedAt,Long waitSeconds,String priorityCode,Integer priorityRank,String labelEn,String labelFr,Instant reassessmentDueAt,boolean overdue){}
 /**
  * Waiting time, priority label and reassessment time of each case.
  * Without an active policy there is no label and nothing is ever overdue.
  */
 public List<Annotation> annotations(TrustedAccessContext a,TrustedClinicalAccessEvidence e,Collection<TriageCase> rows,Instant now,TriageAcuityPolicy policyOrNull,boolean overdueOnly){
  if(rows==null||now==null||a==null||e==null)throw new SecurityException("triage worklist unavailable");
  return rows.stream().filter(c->allowed(a,e,c,now)).map(c->{
   Long wait=ended(c)?null:Long.valueOf(Math.max(0L,Duration.between(c.arrivedAt(),now).getSeconds()));
   var label=policyOrNull==null||c.clinicianPriority()==null?Optional.<TriageAcuityPolicy.Label>empty():policyOrNull.label(c.clinicianPriority());
   var due=reassessmentDueAt(c,policyOrNull);
   return new Annotation(c.id(),c.stage(),c.revision(),c.arrivedAt(),wait,c.clinicianPriority(),label.map(TriageAcuityPolicy.Label::rank).orElse(null),
     label.map(TriageAcuityPolicy.Label::labelEn).orElse(null),label.map(TriageAcuityPolicy.Label::labelFr).orElse(null),due.orElse(null),due.map(d->!d.isAfter(now)).orElse(false));
  }).filter(n->!overdueOnly||n.overdue()).sorted(Comparator.comparing(Annotation::arrivedAt).thenComparing(Annotation::id)).toList();
 }
 public List<Summary> safetyHolds(TrustedAccessContext a,TrustedClinicalAccessEvidence e,Collection<TriageCase> rows,Instant now){return filter(a,e,rows,now,TriageCase::safetyHold);}
 public List<Summary> clinicianWorklist(TrustedAccessContext a,TrustedClinicalAccessEvidence e,Collection<TriageCase> rows,Instant now,UUID clinician){if(clinician==null)throw new IllegalArgumentException("clinician required");return filter(a,e,rows,now,c->clinician.equals(c.assignee())&&c.stage()!=TriageCase.Stage.CLOSED);}
 public List<Summary> arrivalsSince(TrustedAccessContext a,TrustedClinicalAccessEvidence e,Collection<TriageCase> rows,Instant now,Instant from){if(from==null||from.isAfter(now))throw new IllegalArgumentException("window invalid");return filter(a,e,rows,now,c->!c.arrivedAt().isBefore(from));}
 public List<TriageCase.Change> caseHistory(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,Instant now){
  if(!allowed(a,e,c,now)||!TriageAudit.verify(c))throw new SecurityException("triage history unavailable");
  if(c.genesis()==null)return c.changes(); // Legacy synthetic aggregates have no arrival proof.
  var history=new ArrayList<TriageCase.Change>();history.add(c.genesis());history.addAll(c.changes());return List.copyOf(history);
 }
}
