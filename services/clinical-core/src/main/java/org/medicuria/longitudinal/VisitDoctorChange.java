package org.medicuria.longitudinal;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.medicuria.facility.api.VisitDoctor;
import org.medicuria.longitudinal.ClinicalCaseCore.Command;
import org.medicuria.longitudinal.ClinicalCaseCore.Scope;
import org.medicuria.longitudinal.ClinicalCaseCore.Stage;
import org.medicuria.security.TrustedAccessContext;

/**
 * The doctor chosen on the ward becomes the responsible doctor of the visit, through the same commands and the same right (encounter.assign) staff use, so
 * that results, lists and handovers reach that person. A visit that is planned or already ended is left alone, and so is the visit of a person who may
 * not assign: the ward's entry then stands beside it, and nobody gains the right to say where results go.
 */
public final class VisitDoctorChange implements VisitDoctor {
 private final LongitudinalAuthenticatedGateway gateway;private final LongitudinalHttpHandler.ClinicalEvidenceSource evidence;
 public VisitDoctorChange(LongitudinalAuthenticatedGateway gateway,LongitudinalHttpHandler.ClinicalEvidenceSource evidence){
  this.gateway=Objects.requireNonNull(gateway);this.evidence=Objects.requireNonNull(evidence);
 }
 @Override public boolean change(TrustedAccessContext a,UUID encounter,UUID patient,UUID doctor,Instant at){
  final Instant now=at.truncatedTo(ChronoUnit.MICROS);
  if(!a.capabilities().containsAll(Set.of("encounter.assign","encounter.read","encounter.write")))return false;
  try{
   var read=evidence.resolve(a,patient,"encounter.read",now);var write=evidence.resolve(a,patient,"encounter.write",now);
   if(read==null||read.isEmpty()||write==null||write.isEmpty())return false;
   Scope scope=new Scope(a.tenantId(),a.facilityId(),patient,encounter);
   var s=gateway.summary(a,read.get(),scope,now);
   if(s.stage()!=Stage.ACTIVE)return false;
   var who=Map.of("clinicianId",doctor.toString());long revision=s.revision();
   // Nobody answers for the visit yet: one command. It is refused without a change when somebody does.
   try{gateway.command(a,write.get(),scope,new Command(UUID.randomUUID(),revision,now),"encounter.assign_clinician",who,now);return true;}
   catch(IllegalStateException somebodyAnswersAlready){/* change the person below */}
   try{gateway.command(a,write.get(),scope,new Command(UUID.randomUUID(),revision,now),"encounter.join_team",who,now);revision++;}
   catch(IllegalStateException alreadyInTheTeam){/* only the change is left */}
   gateway.command(a,write.get(),scope,new Command(UUID.randomUUID(),revision,now),"encounter.change_responsible",who,now);return true;
  }catch(SecurityException denied){return false;}
  catch(IllegalStateException|IllegalArgumentException changedMeanwhile){throw new NotChanged();}
 }
}
