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
 * visit and finishes the remaining steps. It answers null when the caller is not allowed to read, open or start a visit, and also when a visit
 * could not be opened or found for any other reason (the patient register refuses the patient, the visit index cannot be read, a step fails):
 * starting a consultation never fails because of its visit. The consultation still starts and the chart asks which visit to use, as before.
 *
 * A stay in hospital is not a consultation visit: an open visit whose admission was approved is not continued when it is only found by looking
 * for the patient's open visits. (A visit has no stored class; the approved admission on its summary is what tells an inpatient stay apart.)
 * The visit that the ticket itself names is used whatever it is, because staff linked it.
 */
public final class ConsultationVisitOpener {
 private final LongitudinalJdbcProvisioning provisioning;
 private final LongitudinalAuthenticatedGateway gateway;
 private final LongitudinalHttpHandler.ClinicalEvidenceSource evidence;
 private final GatedPlacementGuard.PatientGate patients;
 private final Function<TrustedAccessContext,BedOccupancyJdbc.Connections> connections;
 private final Duration reuse;

 /** {@code reuse}: how recently an open visit must have been touched to be continued instead of opening a new one, while the hospital has not chosen
  *  its own hours (setting m03.consultation.visitReuseHours). */
 public ConsultationVisitOpener(LongitudinalJdbcProvisioning provisioning,LongitudinalAuthenticatedGateway gateway,LongitudinalHttpHandler.ClinicalEvidenceSource evidence,
   GatedPlacementGuard.PatientGate patients,Function<TrustedAccessContext,BedOccupancyJdbc.Connections> connections,Duration reuse){
  this.provisioning=Objects.requireNonNull(provisioning);this.gateway=Objects.requireNonNull(gateway);this.evidence=Objects.requireNonNull(evidence);
  this.patients=Objects.requireNonNull(patients);this.connections=Objects.requireNonNull(connections);
  if(reuse==null||reuse.isNegative()||reuse.compareTo(Duration.ofDays(30))>0)throw new IllegalArgumentException("visit reuse window");
  this.reuse=reuse;
 }

 /** The installation's value MEDICURIA_CONSULTATION_VISIT_REUSE_HOURS: 0 to 720, default 24. The hospital's own setting takes its place. */
 public static Duration reuseWindow(String hours){
  if(hours==null||hours.isBlank())return Duration.ofHours(24);
  if(!hours.strip().matches("[0-9]{1,3}")||Integer.parseInt(hours.strip())>720)throw new IllegalArgumentException("MEDICURIA_CONSULTATION_VISIT_REUSE_HOURS must be a whole number of hours from 0 to 720");
  return Duration.ofHours(Integer.parseInt(hours.strip()));
 }

 /** The id of the new visit for a ticket: the same every time, so a second attempt continues the first. */
 public static UUID visitFor(UUID ticket){return UUID.nameUUIDFromBytes(("medicuria.consultation-visit|"+ticket).getBytes(StandardCharsets.UTF_8));}

 public UUID open(TrustedAccessContext actor,UUID ticket,UUID patient,UUID ticketVisit,Instant at){return open(actor,ticket,patient,ticketVisit,Set.of(),at);}
 /** {@code finished}: visits whose consultation was finished for another arrival. The patient came back for something new, so those are not continued. */
 public UUID open(TrustedAccessContext actor,UUID ticket,UUID patient,UUID ticketVisit,Set<UUID> finished,Instant at){
  Objects.requireNonNull(actor);Objects.requireNonNull(ticket);Objects.requireNonNull(patient);Objects.requireNonNull(at);
  // A visit's stored times keep microseconds: the trusted time of every step here is one the database returns unchanged.
  final Instant now=at.truncatedTo(java.time.temporal.ChronoUnit.MICROS);
  try{
   var read=evidence.resolve(actor,patient,"encounter.read",now);
   if(read==null||read.isEmpty())return null;
   var candidates=new LinkedHashSet<UUID>();
   if(ticketVisit!=null)candidates.add(ticketVisit);
   for(UUID open:openVisits(actor,patient,now))if(!finished.contains(open))candidates.add(open);
   for(UUID candidate:candidates){
    UUID active=activate(actor,patient,candidate,read.get(),now,!candidate.equals(ticketVisit));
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
   return activate(actor,patient,fresh,read.get(),now,false);
  }catch(SecurityException denied){return null;}
  catch(RuntimeException failed){
   // The ticket still starts, without a visit. Only the kind of failure is logged: no patient, ticket or visit identifier.
   System.err.println("consultation visit not opened: "+failed.getClass().getSimpleName());
   return null;
  }
 }

 /**
  * Brings a planned visit to active (check in, then activate) and answers its id; null when it is closed, unreadable or the caller may not write it,
  * and, with {@code outpatientOnly}, when its admission was approved (an inpatient stay is not continued as a consultation visit).
  */
 private UUID activate(TrustedAccessContext actor,UUID patient,UUID visit,TrustedClinicalAccessEvidence read,Instant now,boolean outpatientOnly){
  Scope scope=new Scope(actor.tenantId(),actor.facilityId(),patient,visit);
  for(int attempt=0;attempt<6;attempt++){
   LongitudinalAuthenticatedGateway.CaseSummary s;
   try{s=gateway.summary(actor,read,scope,now);}
   catch(SecurityException|IllegalStateException unreadable){return null;}
   if(outpatientOnly&&s.admissionApproved())return null;
   if(s.stage()==Stage.ACTIVE){becomeResponsible(actor,patient,scope,s.revision(),now);return visit;}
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

 /**
  * Ends an outpatient visit when its consultation is finished, through the two commands staff use to end a visit (setting m03.consultation.closeVisitAtFinish).
  * It stays open when the patient is admitted or an admission is asked for, when a test of this visit has no result yet (it is then ended when the
  * patient comes back and the doctor finishes again), and when the caller may not authorize a discharge. Results that come later and amendments to notes
  * are still recorded on an ended visit. The consultation is already finished here: a failure only leaves the visit open, as before.
  */
 public void close(TrustedAccessContext actor,UUID patient,UUID visit,Instant at){
  final Instant now=at.truncatedTo(java.time.temporal.ChronoUnit.MICROS);
  // Both steps or none: a plan without its authorization would leave the visit half ended.
  if(visit==null||!actor.capabilities().contains("encounter.discharge.authorize"))return;
  try{
   var read=evidence.resolve(actor,patient,"encounter.read",now);var write=evidence.resolve(actor,patient,"encounter.write",now);
   if(read==null||read.isEmpty()||write==null||write.isEmpty())return;
   Scope scope=new Scope(actor.tenantId(),actor.facilityId(),patient,visit);
   var s=gateway.summary(actor,read.get(),scope,now);
   if(s.stage()!=Stage.ACTIVE||s.onLeave()||s.admissionRequested()||s.admissionApproved()||awaitsResult(actor,patient,visit))return;
   gateway.command(actor,write.get(),scope,new Command(UUID.randomUUID(),s.revision(),now),"encounter.submit_discharge_plan",Map.of("plan","Consultation finished"),now);
   gateway.command(actor,write.get(),scope,new Command(UUID.randomUUID(),s.revision()+1,now),"encounter.authorize_discharge",Map.of("authority","consultation.finished"),now);
  }catch(RuntimeException left){
   System.err.println("consultation visit left open: "+left.getClass().getSimpleName());
  }
 }
 /** Whether a laboratory or imaging order of this visit has no result yet. More orders than are read counts as waiting. */
 private boolean awaitsResult(TrustedAccessContext actor,UUID patient,UUID visit){
  final int max=OpenOrders.MAX_ROWS;
  return read(actor,c->{
   var lab=org.medicuria.laboratory.api.LabOrderReads.openFor(c,actor.tenantId(),actor.facilityId(),patient,max);
   var scans=org.medicuria.imaging.api.ImagingOrderReads.openFor(c,actor.tenantId(),actor.facilityId(),patient,max);
   return lab.size()==max||scans.size()==max||lab.stream().anyMatch(o->visit.equals(o.encounterId())&&"RESULT_AWAITED".equals(o.state()))
    ||scans.stream().anyMatch(o->visit.equals(o.encounterId())&&"RESULT_AWAITED".equals(o.state()));
  });
 }

 /**
  * The doctor who starts the consultation answers for the visit when nobody does yet. Without a responsible clinician a visit can never be given a
  * discharge plan, so it could not be closed, and an admitted patient was on no doctor's list. It is the same command staff use, for a caller who
  * holds encounter.assign; a visit that already has a responsible clinician keeps that person (the command is refused without a change).
  */
 private void becomeResponsible(TrustedAccessContext actor,UUID patient,Scope scope,long revision,Instant now){
  if(!actor.capabilities().contains("encounter.assign"))return;
  try{
   var write=evidence.resolve(actor,patient,"encounter.write",now);
   if(write==null||write.isEmpty())return;
   gateway.command(actor,write.get(),scope,new Command(UUID.randomUUID(),revision,now),"encounter.assign_clinician",Map.of("clinicianId",actor.actorId().toString()),now);
  }catch(SecurityException|IllegalStateException|IllegalArgumentException alreadyAnsweredFor){/* someone is responsible, or the visit changed meanwhile: the visit is used as it is */}
 }

 /**
  * A colleague took the consultation over: they answer for the visit when the doctor they took it from did. Same commands and same right
  * (encounter.assign) as staff use. An inpatient stay keeps its doctor: a stay is handed over at the handover. The consultation is already taken
  * over here, so a failure only leaves the visit with the first doctor, as before.
  */
 public void takeOver(TrustedAccessContext actor,UUID patient,UUID visit,UUID firstDoctor,Instant at){
  final Instant now=at.truncatedTo(java.time.temporal.ChronoUnit.MICROS);
  if(visit==null||firstDoctor==null||firstDoctor.equals(actor.actorId())||!actor.capabilities().contains("encounter.assign"))return;
  try{
   var read=evidence.resolve(actor,patient,"encounter.read",now);var write=evidence.resolve(actor,patient,"encounter.write",now);
   if(read==null||read.isEmpty()||write==null||write.isEmpty())return;
   Scope scope=new Scope(actor.tenantId(),actor.facilityId(),patient,visit);
   if(!firstDoctor.equals(read(actor,c->org.medicuria.facility.api.VisitDoctorReads.responsible(c,actor.tenantId(),actor.facilityId(),visit)).orElse(null)))return;
   var s=gateway.summary(actor,read.get(),scope,now);
   if(s.stage()!=Stage.ACTIVE||s.admissionRequested()||s.admissionApproved())return;
   var me=Map.of("clinicianId",actor.actorId().toString());long revision=s.revision();
   try{gateway.command(actor,write.get(),scope,new Command(UUID.randomUUID(),revision,now),"encounter.join_team",me,now);revision++;}
   catch(IllegalStateException alreadyInTheTeam){/* only the change of the responsible doctor is left */}
   gateway.command(actor,write.get(),scope,new Command(UUID.randomUUID(),revision,now),"encounter.change_responsible",me,now);
  }catch(RuntimeException left){
   System.err.println("consultation visit kept its first doctor: "+left.getClass().getSimpleName());
  }
 }

 /** The patient's open visits touched within the hospital's hours, or within the installation's while the hospital has not chosen. */
 private List<UUID> openVisits(TrustedAccessContext actor,UUID patient,Instant now){
  return read(actor,c->{
   var chosen=org.medicuria.triage.api.ArrivalSettingReads.visitReuseHours(c);
   Duration window=chosen.isPresent()?Duration.ofHours(chosen.getAsInt()):reuse;
   return SafetySql.query(c,"SELECT encounter_id FROM encounter_worklist_index WHERE patient_id=? AND stage IN ('PLANNED','ACTIVE') AND updated_at>=? "
    +"ORDER BY (stage='ACTIVE') DESC,updated_at DESC,encounter_id LIMIT 3",r->r.getObject(1,UUID.class),patient,now.minus(window));
  });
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
