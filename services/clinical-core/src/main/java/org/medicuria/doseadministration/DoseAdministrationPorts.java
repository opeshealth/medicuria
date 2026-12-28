package org.medicuria.doseadministration;

import java.math.BigDecimal;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import org.medicuria.doseadministration.DoseAdministrationModel.Coded;
import org.medicuria.medication.M30Content;
import org.medicuria.safety.ContentPin;
import org.medicuria.safety.SafetyRefused;
import org.medicuria.security.TrustedAccessContext;

/**
 * The things M09 reads but does not own. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 * {@link #unintegrated()} is used whenever the M30 and M36 connections are not configured: every call refuses or answers UNKNOWN. {@link #configured} supplies the real adapters.
 *
 * DEPENDENCY ON M08 (orders). dose_id is minted by the order/schedule owner, never by M09 and never at click time; this port is the only way a dose_id enters M09.
 * The implementation over M08 is MedicationDoseOrderAdapter (contract: docs/architecture/contracts/M08_DOSE_ISSUANCE_CONTRACT_2026-11-09.md). M09 has no foreign key to the order owner's table.
 */
public record DoseAdministrationPorts(DoseOrderPort orders,BedsideVerificationPort bedside,FormularyPort formulary,WitnessPinPort witnessPin){
 public DoseAdministrationPorts{Objects.requireNonNull(orders);Objects.requireNonNull(bedside);Objects.requireNonNull(formulary);Objects.requireNonNull(witnessPin);}
 /** Without the sign-in service's proof key: a witness confirms only from their own sign-in. */
 public DoseAdministrationPorts(DoseOrderPort orders,BedsideVerificationPort bedside,FormularyPort formulary){this(orders,bedside,formulary,NO_WITNESS_PIN);}

 /** What the order owner states about one dose. alertFlags null means "not known" and refuses; an empty set is an explicit statement that no flag applies. assessedPostRevision is the safety revision the order was last assessed at: null, or a value behind the patient's current revision, refuses as order_review_required. */
 public record DoseOrder(UUID doseId,UUID patientId,UUID orderId,long orderVersion,String orderStatus,Coded medication,String medicationVersion,String medicationDisplay,BigDecimal doseValue,Coded unit,Coded route,Instant scheduledAt,Set<String> alertFlags,UUID encounterId,Long assessedPostRevision,Instant prescribedAt){
  /** prescribedAt: when the order was first signed; null when the order owner does not say. No dose is recorded as given before it. */
  public DoseOrder(UUID doseId,UUID patientId,UUID orderId,long orderVersion,String orderStatus,Coded medication,String medicationVersion,String medicationDisplay,BigDecimal doseValue,Coded unit,Coded route,Instant scheduledAt,Set<String> alertFlags,UUID encounterId,Long assessedPostRevision){this(doseId,patientId,orderId,orderVersion,orderStatus,medication,medicationVersion,medicationDisplay,doseValue,unit,route,scheduledAt,alertFlags,encounterId,assessedPostRevision,null);}
  DoseOrder withoutPrescriptionTime(){return new DoseOrder(doseId,patientId,orderId,orderVersion,orderStatus,medication,medicationVersion,medicationDisplay,doseValue,unit,route,scheduledAt,alertFlags,encounterId,assessedPostRevision);}
 }
 public static final String ORDER_ACTIVE="ACTIVE";
 /** The order owner closed this dose because the prescriber gave a new time for it: nothing more is recorded on it. */
 public static final String DOSE_REPLACED="REPLACED";
 /** The order stopped because the patient died: only a dose that was given before the death is recorded on it. */
 public static final String ORDER_STOPPED_BY_DEATH="STOPPED_BY_DEATH";

 public interface DoseOrderPort {
  /** Called BEFORE the safety lock, without any lock, to learn which content to read from M30 and M36. Never decides: the locked order must agree with it. */
  Optional<DoseOrder> readDose(Connection c,TrustedAccessContext a,UUID doseId) throws SQLException;
  /** Called only AFTER the safety row is locked (architecture 22.1: safety rows, then orders, then dose rows); must lock the order on this same transaction. Empty = not in scope. */
  Optional<DoseOrder> lockDose(Connection c,TrustedAccessContext a,UUID doseId) throws SQLException;
  /** After lockDose, for a dose with ORDER_STOPPED_BY_DEATH: the last moment at which it can have been given. Empty = unknown, and nothing is recorded. */
  default Optional<Instant> stoppedByDeathAt(Connection c,TrustedAccessContext a,UUID doseId) throws SQLException {return Optional.empty();}
  /** Doses scheduled for a patient, for display on M09-S01 only. */
  List<DoseOrder> dueDoses(Connection c,TrustedAccessContext a,UUID patientId) throws SQLException;
  /** Doses of active orders scheduled at or before dueBy, for the staff worklist only (display, never a decision). patients null means facility-wide.
   * At most limit rows, earliest first. An order owner that cannot answer refuses, so the worklist never shows a partial list as complete. */
  default List<DoseOrder> dueInScope(Connection c,TrustedAccessContext a,Set<UUID> patients,Instant dueBy,int limit) throws SQLException {throw new SafetyRefused("dose_source_unavailable");}
  /** Signed ward orders of patients in a bed that have no dose to come, and the as-needed ones, for the round (display only). patients null means facility-wide. */
  default List<org.medicuria.medication.MedicationDoses.RoundOrder> withoutTimes(Connection c,TrustedAccessContext a,Set<UUID> patients,Instant now,int limit) throws SQLException {return List.of();}
 }
 public enum Verdict{MATCH,PATIENT_MISMATCH,PRODUCT_MISMATCH,UNKNOWN}
 public record Attestation(Verdict verdict,java.time.Duration remaining){}
 /** Wristband and product scan attestation (M36). UNKNOWN is never a pass. */
 public interface BedsideVerificationPort {
  Verdict verify(TrustedAccessContext a,UUID doseId,UUID patientId,String attestationRef,Coded medication);
  default Verdict verify(TrustedAccessContext a,DoseOrder order,String attestationRef){return verify(a,order.doseId(),order.patientId(),attestationRef,order.medication());}
  /** The verdict, and how much longer the scan may be relied on. Null: the port states no end. */
  default Attestation attest(TrustedAccessContext a,DoseOrder order,String attestationRef){return new Attestation(verify(a,order,attestationRef),null);}
  /** maxAge: the facility's setting for the age of a scan, or null for the deployment value. */
  default Attestation attest(TrustedAccessContext a,DoseOrder order,String attestationRef,java.time.Duration maxAge){return attest(a,order,attestationRef);}
  /** True when one scan may verify one dose only. */
  default boolean scanIsSingleUse(){return false;}
 }
 /** Proof from the sign-in service that a named person typed their own PIN to witness one check (WitnessPinProof). It never answers "yes" without a valid proof. */
 public interface WitnessPinPort {
  /** Refuses with witness_pin_refused, or returns a stable identifier of the proof (SHA-256, hexadecimal) that is stored so the proof serves once. */
  String verify(String proof,UUID witness,String requestHash,Instant now);
  /** Whether the sign-in service also states in this proof that the witness's approved job may witness doses. Asked only about a proof that verify accepted; false when it does not say so. */
  default boolean jobAttested(String proof){return false;}
 }
 public enum ContentStatus{APPROVED,WITHDRAWN,UNAVAILABLE}
 /** M30 versioned medication content (hazard H04). UNAVAILABLE is never a pass. */
 public interface FormularyPort {
  ContentStatus status(TrustedAccessContext a,Coded medication,String version);
  default ContentDecision decide(TrustedAccessContext a,Coded medication,String version){return new ContentDecision(status(a,medication,version),List.of());}
 }
 /** pins is the M30 content an APPROVED answer relied on. It is stored with the check and the dose record. */
 public record ContentDecision(ContentStatus status,List<ContentPin> pins){}

 /** The given order source with bedside verification and M30 content unintegrated: every dose is refused at the bedside and content checks until those adapters are reviewed. */
 public static DoseAdministrationPorts ordersOnly(DoseOrderPort orders){var u=unintegrated();return new DoseAdministrationPorts(orders,u.bedside(),u.formulary());}
 /** Without M30 content M09 stays closed. With content but no M36 scanner service, a dose can still be checked by hand (a stated reason and a second person, V161):
  *  the content check is the real one, every scan stays UNKNOWN and is refused, and DOWNTIME entry stays refused ({@link #bedsideAndContentIntegrated}). */
 public static DoseAdministrationPorts configured(DoseOrderPort orders,Optional<M30Content> content,Map<String,String> env,UUID cell,UUID tenant,Clock clock){
  if(content.isEmpty())return ordersOnly(orders);
  return new DoseAdministrationPorts(orders,M36BedsideVerification.configured(env,content.get(),cell,tenant,clock).orElse(NO_BEDSIDE),new M30DoseContent(content.get())).withWitnessPin(env);
 }
 /** Adds the bedside witness PIN when MEDICURIA_M09_WITNESS_PROOF_KEY_FILE names a readable key; otherwise the ports stay as they are. */
 public DoseAdministrationPorts withWitnessPin(Map<String,String> env){
  return WitnessPinProof.configured(env).map(w->new DoseAdministrationPorts(orders,bedside,formulary,w)).orElse(this);
 }
 private static final WitnessPinPort NO_WITNESS_PIN=(proof,witness,hash,now)->{throw new SafetyRefused("witness_pin_unavailable");};
 public boolean witnessPinConfigured(){return witnessPin!=NO_WITNESS_PIN;}
 private static final BedsideVerificationPort NO_BEDSIDE=(a,d,p,r,m)->Verdict.UNKNOWN;
 private static final FormularyPort NO_FORMULARY=(a,m,v)->ContentStatus.UNAVAILABLE;
 /** False while either the M36 bedside port or the M30 content port is still the shipped refusing stand-in. DOWNTIME entry is refused until both exist. */
 public boolean bedsideAndContentIntegrated(){return bedside!=NO_BEDSIDE&&formulary!=NO_FORMULARY;}
 public static DoseAdministrationPorts unintegrated(){
  return new DoseAdministrationPorts(new DoseOrderPort(){
   @Override public Optional<DoseOrder> readDose(Connection c,TrustedAccessContext a,UUID d){throw new SafetyRefused("dose_source_unavailable");}
   @Override public Optional<DoseOrder> lockDose(Connection c,TrustedAccessContext a,UUID d){throw new SafetyRefused("dose_source_unavailable");}
   @Override public List<DoseOrder> dueDoses(Connection c,TrustedAccessContext a,UUID p){throw new SafetyRefused("dose_source_unavailable");}
  },NO_BEDSIDE,NO_FORMULARY);
 }
}
