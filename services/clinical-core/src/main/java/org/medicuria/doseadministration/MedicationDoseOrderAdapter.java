package org.medicuria.doseadministration;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.*;
import org.medicuria.doseadministration.DoseAdministrationModel.Coded;
import org.medicuria.doseadministration.DoseAdministrationPorts.*;
import org.medicuria.medication.MedicationDoses;
import org.medicuria.safety.ModuleGate;
import org.medicuria.security.TrustedAccessContext;

/**
 * DoseOrderPort over M08's MedicationDoses, per docs/architecture/contracts/M08_DOSE_ISSUANCE_CONTRACT_2026-11-09.md. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 * MedicationDoses checks the M08 gate on every call, so M09 cannot read a dose unless M08 is also authorized. No capability is checked here: M09 has already checked its own.
 * Only AUTHORIZED maps to ACTIVE; HELD, COMPLETED, DISCONTINUED and CANCELLED pass through and M09 refuses them; STOPPED_BY_DEATH passes through and M09 accepts only a dose given before the death. This class decides nothing clinical.
 */
public final class MedicationDoseOrderAdapter implements DoseOrderPort {
 static final String FORMULARY_SYSTEM="urn:medicuria:m30:formulary-entry";
 private final MedicationDoses doses;
 public MedicationDoseOrderAdapter(ModuleGate m08Gate){
  // The two port methods read only on the caller's transaction; this connection source exists so that nothing else can open one.
  this.doses=new MedicationDoses(()->{throw new SQLException("the dose order adapter reads only on the caller's transaction");},m08Gate);
 }
 private static DoseOrder map(MedicationDoses.DoseView v){
  return new DoseOrder(v.doseId(),v.patientId(),v.orderId(),v.orderVersion(),"AUTHORIZED".equals(v.status())?DoseAdministrationPorts.ORDER_ACTIVE:v.status(),
   new Coded(FORMULARY_SYSTEM,v.formularyEntryId().toString()),String.valueOf(v.formularyVersion()),v.display(),v.doseValue(),new Coded(v.unitSystem(),v.unitCode()),new Coded(v.routeSystem(),v.routeCode()),v.scheduledAt(),v.alertFlags(),v.encounterId(),v.assessedPost(),v.prescribedAt());
 }
 @Override public Optional<DoseOrder> readDose(Connection c,TrustedAccessContext a,UUID doseId) throws SQLException {return doses.readDose(c,a,doseId).map(MedicationDoseOrderAdapter::map);}
 @Override public Optional<DoseOrder> lockDose(Connection c,TrustedAccessContext a,UUID doseId) throws SQLException {return doses.lockDose(c,a,doseId).map(MedicationDoseOrderAdapter::map);}
 @Override public Optional<java.time.Instant> stoppedByDeathAt(Connection c,TrustedAccessContext a,UUID doseId) throws SQLException {return doses.stoppedByDeathAt(c,a,doseId);}
 @Override public List<DoseOrder> dueInScope(Connection c,TrustedAccessContext a,Set<UUID> patients,java.time.Instant dueBy,int limit) throws SQLException {return doses.dueInScope(c,a,patients,dueBy,limit).stream().map(MedicationDoseOrderAdapter::map).toList();}
 @Override public List<MedicationDoses.RoundOrder> withoutTimes(Connection c,TrustedAccessContext a,Set<UUID> patients,java.time.Instant now,int limit) throws SQLException {return doses.withoutTimes(c,a,patients,now,limit);}
 @Override public List<DoseOrder> dueDoses(Connection c,TrustedAccessContext a,UUID patientId) throws SQLException {return doses.dueDoses(c,a,patientId).stream().map(MedicationDoseOrderAdapter::map).toList();}
}
