package org.medicuria.longitudinal;

import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.medicuria.longitudinal.api.LabourVisit;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.WorkflowRule;
import org.medicuria.workflowrules.WorkflowRules;
import static org.medicuria.longitudinal.ClinicalCaseCore.*;

/**
 * {@link LabourVisit} over the store of the visits, on the connection of the maternity register (as {@link StayVisits} does for the bed work).
 * Every step is one of the ordinary steps of a visit, with its ordinary rules ({@link EncounterActions}); only the person's right comes from the
 * maternity register instead of encounter.write. The ids of the steps are made from the labour's command, so nothing is written twice.
 */
public final class LabourVisits implements LabourVisit {
 /** More steps than any visit needs here (check in, start, request, approve, release another bed, propose). */
 private static final int MAX_STEPS=8;
 private final LongitudinalJdbcPersistence persistence;
 private final LongitudinalJdbcProvisioning provisioning;
 private final Duration reuse;
 /** {@code reuse}: the installation's hours for continuing an open visit, while the hospital has not chosen its own (as for a consultation). */
 public LabourVisits(LongitudinalJdbcPersistence persistence,LongitudinalJdbcProvisioning provisioning,Duration reuse){
  this.persistence=Objects.requireNonNull(persistence);this.provisioning=Objects.requireNonNull(provisioning);this.reuse=Objects.requireNonNull(reuse);
 }

 /** The id of the new visit of a labour: the same every time for the same command. */
 public static UUID visitFor(UUID command){return UUID.nameUUIDFromBytes(("medicuria.labour-visit|"+command).getBytes(StandardCharsets.UTF_8));}

 @Override public Admission admit(Connection c,TrustedAccessContext a,UUID command,UUID patient,UUID bed,String reason,Instant at)throws SQLException{
  Objects.requireNonNull(c);Objects.requireNonNull(a);Objects.requireNonNull(command);Objects.requireNonNull(patient);Objects.requireNonNull(bed);Objects.requireNonNull(at);
  // A visit's stored times keep microseconds.
  final Instant now=at.truncatedTo(ChronoUnit.MICROS);
  if(org.medicuria.registration.api.DeathMarks.deceased(c,a.tenantId(),patient))throw new Refused(org.medicuria.registration.api.DeathMarks.REFUSAL);
  // The hospital's rule: with a second person on admissions the request waits for whoever may approve it; without, the request is the decision.
  boolean alone=!WorkflowRules.on(c,a,WorkflowRule.ENCOUNTER_ADMISSION_SECOND_PERSON);
  Actor actor=new Actor(a.actorId(),alone?Set.of("encounter.write","encounter.admission.approve"):Set.of("encounter.write"));
  UUID visit=openVisit(c,a,patient,now);
  if(visit==null){
   visit=visitFor(command);
   provisioning.initializeWithin(c,new Scope(a.tenantId(),a.facilityId(),patient,visit),now);
  }
  Scope scope=new Scope(a.tenantId(),a.facilityId(),patient,visit);
  var store=persistence.within(c);
  try{
   for(int step=0;step<MAX_STEPS;step++){
    State s=store.transaction(scope,tx->tx.loadLocked());
    if(s==null||!scope.equals(s.scope))throw new Refused("visit_unavailable");
    String op;Map<String,String> in=Map.of();
    if(s.stage==Stage.PLANNED)op=s.checkedInAt==null?"encounter.checkin":"encounter.activate";
    else if(s.stage!=Stage.ACTIVE||s.onLeave)throw new Refused("visit_unavailable");
    else if(!s.admissionRequested){op="encounter.request_admission";in=Map.of("reason",reason);}
    else if(!s.admissionApproved){
     if(!alone)return new Admission(visit,false);
     op="encounter.approve_admission";}
    else if(s.bedReservation==null){op="encounter.propose_bed";in=Map.of("bedId",bed.toString());}
    else if(!bed.equals(s.bedReservation))op="encounter.release_bed_proposal"; // another bed was proposed before she went into labour
    else return new Admission(visit,true);
    UUID own=UUID.nameUUIDFromBytes((op+"|"+command+"|"+step).getBytes(StandardCharsets.UTF_8));
    EncounterActions.run(new ClinicalCaseCore(store),scope,actor,new Command(own,s.revision,now),op,in,new EncounterActions.Alone(alone,false));
   }
  }catch(SecurityException|IllegalStateException|IllegalArgumentException refused){
   // A rule of the visit refused a step, or the visit cannot be read: the labour is not saved with half an admission.
   throw new Refused("visit_unavailable");
  }
  throw new Refused("visit_unavailable");
 }

 /** Her visit in progress that was touched within the hours for continuing a visit, the most recent first; null when there is none. */
 private UUID openVisit(Connection c,TrustedAccessContext a,UUID patient,Instant now)throws SQLException{
  var chosen=org.medicuria.triage.api.ArrivalSettingReads.visitReuseHours(c);
  Duration window=chosen.isPresent()?Duration.ofHours(chosen.getAsInt()):reuse;
  return org.medicuria.facility.api.StayReads.visitInProgress(c,a.tenantId(),a.facilityId(),patient,now.minus(window));
 }
}
