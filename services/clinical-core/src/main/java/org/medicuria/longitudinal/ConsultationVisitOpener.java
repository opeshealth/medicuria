package org.medicuria.longitudinal;

import java.nio.charset.StandardCharsets;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.function.Function;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.facility.GatedPlacementGuard;
import org.medicuria.longitudinal.ClinicalCaseCore.Command;
import org.medicuria.longitudinal.ClinicalCaseCore.Scope;
import org.medicuria.longitudinal.ClinicalCaseCore.Stage;
import org.medicuria.safety.SafetySql;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedClinicalAccessEvidence;

/**
 * Opens the visit a consultation is written in, when the doctor starts it from the queue. The visit is, in order: the one already on the ticket, the
 * patient's visit that is planned or in progress and was touched within the reuse window, or a new one whose id is derived from the ticket. It is then
 * checked in and made active through the same commands and the same permissions a member of staff would use: nothing here writes a visit directly.
 *
 * Every step looks at what is stored before acting, so calling it again for the same ticket (a retried request, or a failure half way) finds the same
 * visit and finishes the remaining steps. It answers null when the caller is not allowed to read, open or start a visit; the consultation still
 * starts and the chart asks which visit to use, as before.
 */
public final class ConsultationVisitOpener {
 private final LongitudinalJdbcProvisioning provisioning;
 private final LongitudinalAuthenticatedGateway gateway;
 private final LongitudinalHttpHandler.ClinicalEvidenceSource evidence;
 private final GatedPlacementGuard.PatientGate patients;
 private final Function<TrustedAccessContext,BedOccupancyJdbc.Connections> connections;
 private final Duration reuse;

 /** {@code reuse}: how recently an open visit must have been touched to be continued instead of opening a new one. A hospital setting, not a constant. */
 public ConsultationVisitOpener(LongitudinalJdbcProvisioning provisioning,LongitudinalAuthenticatedGateway gateway,LongitudinalHttpHandler.ClinicalEvidenceSource evidence,
   GatedPlacementGuard.PatientGate patients,Function<TrustedAccessContext,BedOccupancyJdbc.Connections> connections,Duration reuse){
  this.provisioning=Objects.requireNonNull(provisioning);this.gateway=Objects.requireNonNull(gateway);this.evidence=Objects.requireNonNull(evidence);
  this.patients=Objects.requireNonNull(patients);this.connections=Objects.requireNonNull(connections);
  if(reuse==null||reuse.isNegative()||reuse.compareTo(Duration.ofDays(30))>0)throw new IllegalArgumentException("visit reuse window");
  this.reuse=reuse;
 }

 /** The setting MEDICURIA_CONSULTATION_VISIT_REUSE_HOURS: 0 to 720, default 24. */
 public static Duration reuseWindow(String hours){
  if(hours==null||hours.isBlank())return Duration.ofHours(24);
  if(!hours.strip().matches("[0-9]{1,3}")||Integer.parseInt(hours.strip())>720)throw new IllegalArgumentException("MEDICURIA_CONSULTATION_VISIT_REUSE_HOURS must be a whole number of hours from 0 to 720");
  return Duration.ofHours(Integer.parseInt(hours.strip()));
 }

 /** The id of the new visit for a ticket: the same every time, so a second attempt continues the first. */
 public static UUID visitFor(UUID ticket){return UUID.nameUUIDFromBytes(("medicuria.consultation-visit|"+ticket).getBytes(StandardCharsets.UTF_8));}

 public UUID open(TrustedAccessContext actor,UUID ticket,UUID patient,UUID ticketVisit,Instant now){
  Objects.requireNonNull(actor);Objects.requireNonNull(ticket);Objects.requireNonNull(patient);Objects.requireNonNull(now);
  try{
   var read=evidence.resolve(actor,patient,"encounter.read",now);
   if(read==null||read.isEmpty())return null;
   var candidates=new LinkedHashSet<UUID>();
   if(ticketVisit!=null)candidates.add(ticketVisit);
   candidates.addAll(openVisits(actor,patient,now));
   for(UUID candidate:candidates){
    UUID active=activate(actor,patient,candidate,read.get(),now);
    if(active!=null)return active;
   }
   UUID fresh=visitFor(ticket);
   if(!candidates.contains(fresh)&&!exists(actor,fresh)){
    var provision=evidence.resolve(actor,patient,"encounter.provision",now);
    if(provision==null||provision.isEmpty())return null;
    patients.requireActive(actor,patient);
    try{provisioning.initialize(actor,provision.get(),new Scope(actor.tenantId(),actor.facilityId(),patient,fresh),now);}
    catch(IllegalStateException raced){if(!exists(actor,fresh))throw raced;}
   }
   return activate(actor,patient,fresh,read.get(),now);
  }catch(SecurityException denied){return null;}
 }

 /** Brings a planned visit to active (check in, then activate) and answers its id; null when it is closed, unreadable or the caller may not write it. */
 private UUID activate(TrustedAccessContext actor,UUID patient,UUID visit,TrustedClinicalAccessEvidence read,Instant now){
  Scope scope=new Scope(actor.tenantId(),actor.facilityId(),patient,visit);
  for(int attempt=0;attempt<6;attempt++){
   LongitudinalAuthenticatedGateway.CaseSummary s;
   try{s=gateway.summary(actor,read,scope,now);}
   catch(SecurityException|IllegalStateException unreadable){return null;}
   if(s.stage()==Stage.ACTIVE)return visit;
   if(s.stage()!=Stage.PLANNED)return null;
   var write=evidence.resolve(actor,patient,"encounter.write",now);
   if(write==null||write.isEmpty())return null;
   // A planned visit is either waiting for check-in or checked in. The stored state decides which command is accepted; the other is refused
   // without a change, and the next round reads the state again. Two starts at once therefore finish with one check-in and one activation.
   try{gateway.command(actor,write.get(),scope,new Command(UUID.randomUUID(),s.revision(),now),"encounter.activate",Map.of(),now);continue;}
   catch(IllegalStateException|IllegalArgumentException notCheckedIn){/* check in first */}
   try{gateway.command(actor,write.get(),scope,new Command(UUID.randomUUID(),s.revision(),now),"encounter.checkin",Map.of(),now);}
   catch(IllegalStateException|IllegalArgumentException changedMeanwhile){/* read again */}
  }
  return null;
 }

 private List<UUID> openVisits(TrustedAccessContext actor,UUID patient,Instant now){
  return read(actor,c->SafetySql.query(c,"SELECT encounter_id FROM encounter_worklist_index WHERE patient_id=? AND stage IN ('PLANNED','ACTIVE') AND updated_at>=? "
    +"ORDER BY (stage='ACTIVE') DESC,updated_at DESC,encounter_id LIMIT 3",r->r.getObject(1,UUID.class),patient,now.minus(reuse)));
 }
 private boolean exists(TrustedAccessContext actor,UUID visit){
  return read(actor,c->SafetySql.one(c,"SELECT 1 FROM encounter_worklist_index WHERE encounter_id=?",r->1,visit).isPresent());
 }
 @FunctionalInterface private interface Work<T>{T run(java.sql.Connection c)throws SQLException;}
 private <T> T read(TrustedAccessContext actor,Work<T> work){
  try(var c=connections.apply(actor).open()){
   try{T out=work.run(c);c.commit();return out;}
   catch(SQLException|RuntimeException failure){c.rollback();throw failure;}
  }catch(SQLException failure){throw new IllegalStateException("visit index unavailable",failure);}
 }
}
