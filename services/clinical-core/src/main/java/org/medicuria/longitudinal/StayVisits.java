package org.medicuria.longitudinal;

import java.sql.*;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.medicuria.facility.api.StayEnding;
import org.medicuria.facility.api.StayReads;
import org.medicuria.security.TrustedAccessContext;
import static org.medicuria.longitudinal.ClinicalCaseCore.*;

/**
 * Closes a visit when its stay ends and opens it again when a discharge is taken back, on the connection of the bed work, so that the visit, the bed
 * and the outcome change together. M04 has checked the right of the person; the case keeps the step in its own history like every other step.
 */
public final class StayVisits implements StayEnding {
 private static final String CLOSE="encounter.close",CANCEL=ClinicalCaseCore.CANCEL_DISCHARGE;
 private final LongitudinalJdbcPersistence persistence;
 public StayVisits(LongitudinalJdbcPersistence persistence){this.persistence=Objects.requireNonNull(persistence);}

 @Override public void closeVisit(Connection c,TrustedAccessContext a,UUID command,UUID patient,UUID encounter,Instant now)throws SQLException{
  step(c,a,command,patient,encounter,CLOSE,"",now,s->{
   // Leave ends with the stay. The discharge is not marked as authorised: this visit was closed by its outcome, not by a signature.
   s.onLeave=false;s.dischargeAt=micros(now);s.stage=Stage.DISCHARGED;
  },Set.of(Stage.DISCHARGED));
 }
 /** Takes back the end of a visit when the discharge was taken back. The plan the doctor wrote stays. */
 @Override public void reopenVisit(Connection c,TrustedAccessContext a,UUID command,UUID patient,UUID encounter,String reason,Instant now)throws SQLException{
  step(c,a,command,patient,encounter,CANCEL,reason,now,s->{
   ClinicalActionInput.require(s.stage==Stage.DISCHARGED||s.stage==Stage.DISCHARGE_PLANNED);
   s.stage=Stage.ACTIVE;s.dischargeAuthorized=false;s.dischargeAuthority="";s.dischargeAt=null; // the written plan stays, so the doctor can use it again
  },Set.of(Stage.ACTIVE));
 }
 private static Instant micros(Instant t){return t.truncatedTo(ChronoUnit.MICROS);}
 /**
  * Runs one step on the caller's connection. A visit already in the wanted stage is left alone. The id of the step is made from the bed command, so a
  * repeat is recognised.
  */
 private void step(Connection c,TrustedAccessContext a,UUID command,UUID patient,UUID encounter,String action,String reason,Instant now,
   java.util.function.Consumer<State> change,Set<Stage> done)throws SQLException{
  Scope scope=new Scope(a.tenantId(),a.facilityId(),patient,encounter);
  Long revision=LongitudinalJdbcPersistence.lockRevision(c,scope);
  if(revision==null)throw new SQLException("visit not found","02000");
  String stage=StayReads.now(c,scope.tenant(),scope.facility(),encounter).stage();
  if(stage!=null&&done.contains(Stage.valueOf(stage)))return;
  UUID own=UUID.nameUUIDFromBytes((action+"|"+command).getBytes(java.nio.charset.StandardCharsets.UTF_8));
  try{
   new ClinicalCaseCore(persistence.within(c)).execute(scope,new Actor(a.actorId(),Set.of("encounter.write")),new Command(own,revision,micros(now)),
    "encounter.write",action,"command="+command+"\nreason="+reason,change);
  }catch(IllegalStateException e){throw new SQLException("visit step refused","55000",e);}
 }
}
