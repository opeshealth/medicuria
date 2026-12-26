package org.medicuria.triage;
import org.medicuria.security.*;
import java.time.Instant;
import java.util.*;

/** Patient-scoped bounded projections from protected aggregate store; NOT a broad facility-wide PHI search. */
public final class TriageAuthenticatedReadGateway {
 public enum View {CASE_SUMMARY,FACILITY_QUEUE,STATION_QUEUE,PENDING_HANDOVERS,MANUAL_ESCALATIONS,PENDING_REASSESSMENTS,SAFETY_HOLDS,CLINICIAN_WORKLIST,ARRIVALS_SINCE,CASE_HISTORY,AWAITING_PRIORITY,AWAITING_ASSIGNMENT,CONSULTATION_WAITING}
 public record Response(List<TriageReadService.Summary> summaries,List<TriageCase.Change> history){
  public Response{summaries=List.copyOf(summaries);history=List.copyOf(history);}
 }
 private final TriagePersistencePort port;
 private final TriageReadService reader=new TriageReadService();
 public TriageAuthenticatedReadGateway(TriagePersistencePort port){this.port=Objects.requireNonNull(port);}
 /**
  * Reads up to 50 cases of one patient as one view. Needs triage:read and current evidence.
  * A case whose audit chain does not verify fails the whole read.
  */
 public Response read(TrustedAccessContext identity,TrustedClinicalAccessEvidence proof,
  UUID patient,List<UUID> caseIds,View view,Instant trustedNow,UUID stationOrClinician,Instant after){
  if(view==null)throw new SecurityException("triage projection unavailable");
  bounded(identity,patient,caseIds,trustedNow);
  TriageAuthorization.require(identity,proof,identity.tenantId(),identity.facilityId(),patient,"triage:read",trustedNow);
  List<TriageCase> seen=new ArrayList<>();
  Response out=port.transaction(tx->{
   List<TriageCase> rows=verified(tx,identity,patient,caseIds);
   if(view==View.CASE_SUMMARY||view==View.CASE_HISTORY){if(caseIds.size()!=1||rows.size()!=1)throw new SecurityException("triage resource unavailable");var c=rows.get(0);return view==View.CASE_SUMMARY?new Response(List.of(reader.caseSummary(identity,proof,c,trustedNow)),List.of()):new Response(List.of(),reader.caseHistory(identity,proof,c,trustedNow));}
   List<TriageReadService.Summary> summaries=list(view,identity,proof,rows,trustedNow,stationOrClinician,after);
   seen.addAll(rows);
   return new Response(summaries,List.of());
  });
  if(OPEN_LISTS.contains(view))settle(seen);
  return out;
 }
 /** The lists of unfinished work. They are all chosen from the same open cases (V219 open_work). */
 public static final Set<View> OPEN_LISTS=Collections.unmodifiableSet(EnumSet.of(View.FACILITY_QUEUE,View.PENDING_HANDOVERS,View.MANUAL_ESCALATIONS,View.PENDING_REASSESSMENTS,View.SAFETY_HOLDS,
  View.AWAITING_PRIORITY,View.AWAITING_ASSIGNMENT,View.CONSULTATION_WAITING));
 /**
  * Every list of unfinished work of one patient, from one read of their cases: a board that shows several lists reads and decrypts each case once.
  * The rule for each list and each case is exactly that of {@link #read}.
  */
 public Map<View,List<TriageReadService.Summary>> readOpenLists(TrustedAccessContext identity,TrustedClinicalAccessEvidence proof,UUID patient,List<UUID> caseIds,Instant trustedNow){
  bounded(identity,patient,caseIds,trustedNow);
  TriageAuthorization.require(identity,proof,identity.tenantId(),identity.facilityId(),patient,"triage:read",trustedNow);
  List<TriageCase> seen=new ArrayList<>();
  Map<View,List<TriageReadService.Summary>> out=port.transaction(tx->{
   var rows=verified(tx,identity,patient,caseIds);seen.addAll(rows);
   var lists=new EnumMap<View,List<TriageReadService.Summary>>(View.class);
   for(var view:OPEN_LISTS)lists.put(view,list(view,identity,proof,rows,trustedNow,null,null));
   return lists;
  });
  settle(seen);
  return out;
 }
 private static void bounded(TrustedAccessContext identity,UUID patient,List<UUID> caseIds,Instant trustedNow){
  if(identity==null||patient==null||trustedNow==null||caseIds==null||caseIds.isEmpty()||caseIds.size()>50||caseIds.stream().anyMatch(Objects::isNull)||new HashSet<>(caseIds).size()!=caseIds.size())throw new SecurityException("triage projection unavailable");
 }
 /** The cases that exist; one whose audit chain does not verify fails the read. */
 private static List<TriageCase> verified(TriagePersistencePort.Unit tx,TrustedAccessContext identity,UUID patient,List<UUID> caseIds){
  List<TriageCase> rows=new ArrayList<>();
  for(var caseId:caseIds){
   var c=tx.loadShared(new TriagePersistencePort.Scope(identity.tenantId(),identity.facilityId(),patient,caseId));
   if(c==null)continue;
   if(!TriageAudit.verify(c))throw new SecurityException("triage audit unavailable");
   rows.add(c);
  }
  return rows;
 }
 private List<TriageReadService.Summary> list(View view,TrustedAccessContext identity,TrustedClinicalAccessEvidence proof,List<TriageCase> rows,Instant trustedNow,UUID stationOrClinician,Instant after){
  return switch(view){
    case FACILITY_QUEUE->reader.facilityQueue(identity,proof,rows,trustedNow);
    case STATION_QUEUE->reader.stationQueue(identity,proof,rows,trustedNow,stationOrClinician);
    case PENDING_HANDOVERS->reader.pendingHandovers(identity,proof,rows,trustedNow);
    case MANUAL_ESCALATIONS->reader.manualEscalations(identity,proof,rows,trustedNow);
    case PENDING_REASSESSMENTS->reader.pendingReassessments(identity,proof,rows,trustedNow);
    case SAFETY_HOLDS->reader.safetyHolds(identity,proof,rows,trustedNow);
    case CLINICIAN_WORKLIST->reader.clinicianWorklist(identity,proof,rows,trustedNow,stationOrClinician);
    case ARRIVALS_SINCE->reader.arrivalsSince(identity,proof,rows,trustedNow,after);
    case AWAITING_PRIORITY->reader.awaitingPriority(identity,proof,rows,trustedNow);
    case AWAITING_ASSIGNMENT->reader.awaitingAssignment(identity,proof,rows,trustedNow);
    case CONSULTATION_WAITING->reader.consultationWaiting(identity,proof,rows,trustedNow);
    default->throw new SecurityException("triage query unavailable");
  };
 }
 /** The list views filter on open_work (V219): finished cases found here are settled so later list reads skip them. */
 private void settle(List<TriageCase> seen){
  var finished=seen.stream().filter(c->!TriageReadService.openWork(c)).toList();
  if(!finished.isEmpty())try{port.settleOpenWork(finished);}catch(RuntimeException ignored){/* the flag stays TRUE: listed, never hidden */}
 }
 /**
  * One whole case for a patient-scoped read of what is recorded on it, under exactly the rule of the case summary ({@link View#CASE_SUMMARY}):
  * triage:read, current evidence for the patient, the caller's own tenant and facility, a verified audit chain. A case that does not exist, or
  * that the caller may not read, is refused in the same way (SecurityException), so the two cannot be told apart. Reads only.
  */
 public TriageCase readCase(TrustedAccessContext identity,TrustedClinicalAccessEvidence proof,UUID patient,UUID caseId,Instant trustedNow){
  if(identity==null||patient==null||caseId==null||trustedNow==null)throw new SecurityException("triage projection unavailable");
  TriageAuthorization.require(identity,proof,identity.tenantId(),identity.facilityId(),patient,"triage:read",trustedNow);
  return port.transaction(tx->{
   var c=tx.loadShared(new TriagePersistencePort.Scope(identity.tenantId(),identity.facilityId(),patient,caseId));
   if(c==null)throw new SecurityException("triage resource unavailable");
   if(!TriageAudit.verify(c))throw new SecurityException("triage audit unavailable");
   reader.caseSummary(identity,proof,c,trustedNow);
   return c;
  });
 }
 /** Annotations for explicit, patient-scoped case IDs (same bounds and audit-chain verification as {@link #read}). The policy may be null (no active policy). */
 public List<TriageReadService.Annotation> annotate(TrustedAccessContext identity,TrustedClinicalAccessEvidence proof,UUID patient,List<UUID> caseIds,
  Instant trustedNow,TriageAcuityPolicy policyOrNull,boolean overdueOnly){
  if(identity==null||patient==null||trustedNow==null||caseIds==null||caseIds.isEmpty()||caseIds.size()>50||caseIds.stream().anyMatch(Objects::isNull)||new HashSet<>(caseIds).size()!=caseIds.size())throw new SecurityException("triage projection unavailable");
  TriageAuthorization.require(identity,proof,identity.tenantId(),identity.facilityId(),patient,"triage:read",trustedNow);
  return port.transaction(tx->{
   List<TriageCase> rows=new ArrayList<>();
   for(var caseId:caseIds){var c=tx.loadShared(new TriagePersistencePort.Scope(identity.tenantId(),identity.facilityId(),patient,caseId));if(c!=null){if(!TriageAudit.verify(c))throw new SecurityException("triage audit unavailable");rows.add(c);}}
   return reader.annotations(identity,proof,rows,trustedNow,policyOrNull,overdueOnly);
  });
 }
}
