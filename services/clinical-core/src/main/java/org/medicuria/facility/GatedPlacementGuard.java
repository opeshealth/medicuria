package org.medicuria.facility;

import java.sql.*;
import java.time.Clock;
import java.util.Objects;
import java.util.UUID;
import org.medicuria.longitudinal.ClinicalCaseCore.Stage;
import org.medicuria.security.TrustedAccessContext;

/**
 * Fail-closed placement guard for the bed authority. A placement (or transfer) is allowed only if ALL of these hold, checked inside the placement
 * transaction after the bed is locked:
 * <ol>
 * <li>the acting staff member may place in this ward (ADMIT for a first placement, TRANSFER for a transfer): they hold a live ward grant or, while the
 *     hospital rule admission.ward_grant_required is off (default, V1222), no such grant of theirs was revoked. The caller has checked bed:assign;</li>
 * <li>the latest admission-consent evidence for the encounter is GRANTED and recorded for the same patient (a later WITHDRAWN/REFUSED blocks);</li>
 * <li>the case aggregate (through {@link EncounterAdmissionGateway}) confirms the encounter exists for that patient in this tenant/facility, is
 *     not on leave and, for a first placement, that it is ACTIVE, the admission is approved and the target bed is exactly the bed proposed on the encounter;</li>
 * <li>the bed is not held for another visit ({@link WardBoardJdbc#HOLDS_BED}); a transfer onto such a bed is refused too.</li>
 * </ol>
 * Nothing here decides clinical eligibility; it only refuses when the recorded facts are missing. There is no emergency or override path.
 */
public final class GatedPlacementGuard implements BedOccupancyJdbc.PlacementGuard {
 /** M01 identity gate (PatientExistence.requireActive): refuses a merged, unknown or other-facility/tenant patient before anything else. */
 @FunctionalInterface public interface PatientGate { void requireActive(TrustedAccessContext a,UUID patientId); PatientGate NONE=(a,p)->{}; }
 private final EncounterAdmissionGateway gateway;private final Clock clock;private final PatientGate patients;
 public GatedPlacementGuard(EncounterAdmissionGateway gateway,Clock clock){this(gateway,clock,PatientGate.NONE);}
 public GatedPlacementGuard(EncounterAdmissionGateway gateway,Clock clock,PatientGate patients){this.gateway=Objects.requireNonNull(gateway);this.clock=Objects.requireNonNull(clock);this.patients=Objects.requireNonNull(patients);}

 @Override public void check(Connection c,TrustedAccessContext a,Kind kind,UUID wardId,UUID bedId,UUID encounter,UUID patient) throws SQLException {
  recorded(c,a,kind,wardId,encounter,patient);
  EncounterAdmissionGateway.AdmissionFacts f;
  try{f=gateway.admissionOf(a,encounter,patient).orElse(null);}
  catch(RuntimeException e){throw new BedOccupancyJdbc.Refused("unavailable");}
  if(f==null)throw new BedOccupancyJdbc.Refused("encounter_unverified");
  if(!encounter.equals(f.encounterId())||!patient.equals(f.patientId()))throw new BedOccupancyJdbc.Refused("encounter_patient_mismatch");
  // A patient in a bed can be moved until the bed is freed, also with the discharge planned or signed: only the holder of an open stay is transferred.
  if(kind==Kind.ADMIT&&f.stage()!=Stage.ACTIVE||f.onLeave())throw new BedOccupancyJdbc.Refused("encounter_not_active");
  if(kind==Kind.ADMIT){
   if(!f.admissionApproved())throw new BedOccupancyJdbc.Refused("admission_not_approved");
   if(!bedId.equals(f.proposedBedId()))throw new BedOccupancyJdbc.Refused("bed_not_proposed");
  }
  requireNotHeld(c,a,bedId,encounter);
 }
 /**
  * The guard of a woman admitted in labour (MA7): everything above except the question to the visit. Her visit is admitted to this bed in the very
  * transaction of the placement ({@link org.medicuria.longitudinal.api.LabourVisit}), where the gateway, which reads on a connection of its own,
  * cannot see it yet. The patient, the death mark, the ward right, the consent rule and a bed held for another visit are checked as always.
  */
 public BedOccupancyJdbc.PlacementGuard forLabour(){
  return (c,a,kind,wardId,bedId,encounter,patient)->{recorded(c,a,kind,wardId,encounter,patient);requireNotHeld(c,a,bedId,encounter);};
 }
 /** The checks on what is recorded outside the visit: the patient, the death mark, the ward right and the consent to admission. */
 private void recorded(Connection c,TrustedAccessContext a,Kind kind,UUID wardId,UUID encounter,UUID patient) throws SQLException {
  try{patients.requireActive(a,patient);}
  catch(org.medicuria.registration.PatientIdentityJdbc.Refused r){
   throw new BedOccupancyJdbc.Refused(switch(r.code()){case "patient_merged","patient_not_found","permission_denied"->r.code();default->"unavailable";});
  }
  if(kind==Kind.ADMIT&&org.medicuria.registration.api.DeathMarks.deceased(c,a.tenantId(),patient))throw new BedOccupancyJdbc.Refused("patient_deceased");
  String privilege=kind==Kind.ADMIT?"ADMIT":"TRANSFER";
  // The database asks the same function again when the row is written, and stamps the rule on it.
  try(PreparedStatement s=c.prepareStatement("SELECT ward_placement_allowed(?,?,?,?,?,?)")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,wardId);s.setObject(4,a.actorId());s.setString(5,privilege);s.setTimestamp(6,Timestamp.from(clock.instant()));
   try(ResultSet r=s.executeQuery()){if(!r.next()||!r.getBoolean(1))throw new BedOccupancyJdbc.Refused("ward_privilege_required");}
  }
  // Consent to admission holds the bed only where the hospital asks for it (workflow rule admission.consent_required, off by default, V1216).
  boolean consentRequired;
  try(PreparedStatement s=c.prepareStatement("SELECT clinical_workflow_rule_on(?,?,'admission.consent_required')")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
   try(ResultSet r=s.executeQuery()){r.next();consentRequired=r.getBoolean(1);}
  }
  if(consentRequired)try(PreparedStatement s=c.prepareStatement("SELECT decision,patient_id FROM admission_consents WHERE encounter_id=? ORDER BY seq DESC LIMIT 1")){
   s.setQueryTimeout(5);s.setObject(1,encounter);
   try(ResultSet r=s.executeQuery()){
    if(!r.next()||!"GRANTED".equals(r.getString(1)))throw new BedOccupancyJdbc.Refused("consent_required");
    if(!patient.equals(r.getObject(2,UUID.class)))throw new BedOccupancyJdbc.Refused("encounter_patient_mismatch");
   }
  }
 }
 /** bed_reserved when the bed is held for another visit: the one the ward board names. Its reservation is released first, or another bed is chosen. */
 private static void requireNotHeld(Connection c,TrustedAccessContext a,UUID bed,UUID encounter) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT i.encounter_id FROM encounter_worklist_index i WHERE i.tenant_id=? AND i.facility_id=? AND i.proposed_bed_id=? AND "+
    WardBoardJdbc.HOLDS_BED+"ORDER BY i.updated_at,i.encounter_id LIMIT 1")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,bed);
   try(ResultSet r=s.executeQuery()){if(r.next()&&!encounter.equals(r.getObject(1,UUID.class)))throw new BedOccupancyJdbc.Refused("bed_reserved");}
  }
 }
}
