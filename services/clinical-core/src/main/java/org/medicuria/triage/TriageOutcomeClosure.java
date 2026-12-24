package org.medicuria.triage;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedClinicalAccessEvidence;

/**
 * Closes the triage case of a patient who has left the emergency department or died, once that outcome is confirmed, so no triage or doctor list
 * keeps showing somebody who is not there. The change is an ordinary audited change of the case (TRIAGE_CLOSED, with the outcome as its reason); a
 * repeat finds the case closed and changes nothing. An admitted patient's case is left to its handover.
 */
public final class TriageOutcomeClosure {
 /** The confirmed outcomes after which the patient is no longer in the department. */
 static final Set<String> GONE=Set.of("DISCHARGED","TRANSFERRED","DECEASED","DEAD_ON_ARRIVAL","LEFT_AGAINST_ADVICE","LEFT_UNSEEN","ABSCONDED");
 private final TriagePersistencePort database;
 public TriageOutcomeClosure(TriagePersistencePort database){this.database=Objects.requireNonNull(database);}

 /** The right to confirm the outcome was checked by the caller; the case itself is reached with the proof the caller already used to read it. */
 void close(TrustedAccessContext a,TrustedClinicalAccessEvidence proof,EmergencyCaseEvents.Event confirmed,Instant now){
  if(!"OUTCOME_CONFIRMED".equals(confirmed.kind())||!GONE.contains(confirmed.code()))return;
  var scope=new TriagePersistencePort.Scope(a.tenantId(),a.facilityId(),confirmed.patientId(),confirmed.caseId());
  // One command id for one confirmation, so its repeat is the same command.
  UUID command=UUID.nameUUIDFromBytes(("emergency-outcome-closes-triage|"+confirmed.eventId()).getBytes(StandardCharsets.UTF_8));
  database.transaction(unit->{
   var c=unit.loadLocked(scope);
   if(c==null||c.stage()==TriageCase.Stage.CLOSED)return null;
   var after=TriageMutation.change(a,proof,c,new TriageCommand(command,a.actorId(),now,c.revision(),confirmed.code()),EmergencyCaseEventHttpHandler.READ,"TRIAGE_CLOSED",d->{
    d.stage=TriageCase.Stage.CLOSED;d.escalation=null;d.hold=false;d.paused=false;
    d.metadata.remove("reassessmentRequestedAt");d.metadata("closureReason",confirmed.code(),500);
   });
   var last=after.changes().get(after.changes().size()-1);
   unit.update(c,after);unit.appendAuditAndOutbox(after,last);
   unit.saveReceipt(scope,new TriagePersistencePort.Receipt(command,TriageAudit.hash("emergency-outcome-closes-triage|"+confirmed.eventId()+"|"+confirmed.code()),after.revision(),last.digest(),last.at()));
   return null;
  });
 }
}
