package org.synqoria.doseadministration;

import java.math.BigDecimal;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.*;
import org.synqoria.doseadministration.DoseAdministrationModel.Coded;
import org.synqoria.safety.SafetyRefused;
import org.synqoria.security.TrustedAccessContext;

/**
 * The three things M09 reads but does not own. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 * {@link #unintegrated()} is the only implementation shipped: every call refuses or answers UNKNOWN, so M09 cannot record a dose until the owning module is integrated and reviewed.
 *
 * DEPENDENCY ON M08 (orders). dose_id is minted by the order/schedule owner, never by M09 and never at click time; this port is the only way a dose_id enters M09.
 * No M08 implementation or open PR existed when this was built, so this interface is M09's stated NEED, not an agreed contract. The M08 owner must implement it (or the two must be reconciled)
 * before M09 can do anything, including a foreign key from the dose tables to the order owner's table.
 */
public record DoseAdministrationPorts(DoseOrderPort orders,BedsideVerificationPort bedside,FormularyPort formulary){
 public DoseAdministrationPorts{Objects.requireNonNull(orders);Objects.requireNonNull(bedside);Objects.requireNonNull(formulary);}

 /** What the order owner states about one dose. alertFlags null means "not known" and refuses; an empty set is an explicit statement that no flag applies. */
 public record DoseOrder(UUID doseId,UUID patientId,UUID orderId,long orderVersion,String orderStatus,Coded medication,String medicationVersion,String medicationDisplay,BigDecimal doseValue,Coded unit,Coded route,Instant scheduledAt,Set<String> alertFlags,UUID encounterId){}
 public static final String ORDER_ACTIVE="ACTIVE";

 public interface DoseOrderPort {
  /** Called only AFTER the safety row is locked (architecture 22.1: safety rows, then orders, then dose rows); must lock the order on this same transaction. Empty = not in scope. */
  Optional<DoseOrder> lockDose(Connection c,TrustedAccessContext a,UUID doseId) throws SQLException;
  /** Doses scheduled for a patient, for display on M09-S01 only. */
  List<DoseOrder> dueDoses(Connection c,TrustedAccessContext a,UUID patientId) throws SQLException;
 }
 public enum Verdict{MATCH,PATIENT_MISMATCH,PRODUCT_MISMATCH,UNKNOWN}
 /** Wristband and product scan attestation (M36). UNKNOWN is never a pass. */
 public interface BedsideVerificationPort { Verdict verify(TrustedAccessContext a,UUID doseId,UUID patientId,String attestationRef,Coded medication); }
 public enum ContentStatus{APPROVED,WITHDRAWN,UNAVAILABLE}
 /** M30 versioned medication content (hazard H04). UNAVAILABLE is never a pass. */
 public interface FormularyPort { ContentStatus status(TrustedAccessContext a,Coded medication,String version); }

 public static DoseAdministrationPorts unintegrated(){
  return new DoseAdministrationPorts(new DoseOrderPort(){
   @Override public Optional<DoseOrder> lockDose(Connection c,TrustedAccessContext a,UUID d){throw new SafetyRefused("dose_source_unavailable");}
   @Override public List<DoseOrder> dueDoses(Connection c,TrustedAccessContext a,UUID p){throw new SafetyRefused("dose_source_unavailable");}
  },(a,d,p,r,m)->Verdict.UNKNOWN,(a,m,v)->ContentStatus.UNAVAILABLE);
 }
}
