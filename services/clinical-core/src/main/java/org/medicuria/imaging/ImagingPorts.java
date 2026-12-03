package org.medicuria.imaging;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.medicuria.security.TrustedAccessContext;

/**
 * The integration seams of M12. Each has a REFUSING default, used whenever the facility has not configured the adapter: no endpoint or credential exists in this repository.
 * Adapters: {@link M02AppointmentReader} (M02 appointment read) and {@link IhePacsViewer} (DICOMweb and IHE Invoke Image Display), {@link DicomModalityWorklist} (scheduled procedure steps).
 * The interface contract for the real adapters (M02 scheduling read, M35 PACS launch and modality worklist) is
 * docs/program/mega600/M12_PACS_AND_SCHEDULING_INTERFACE_CONTRACT_2026-11-08.md. DICOM/IHE identifiers cross these seams by REFERENCE only
 * (Accession Number, Study Instance UID): never pixel data, never study bytes.
 */
public final class ImagingPorts {
 private ImagingPorts(){}

 /** Scope A/B: read-only view of an M02 appointment. M12 never writes scheduling data and never models rooms or slots itself. */
 public interface SchedulingReadContract {
  /**
   * @param resourceRef the M02 imaging resource code; null when the slot is not on an imaging resource
   * @param active true only while the M02 appointment is confirmed or arrived, and not cancelled/no-show
   * @param fulfilled M02 already closed the visit as done: too late to link, but the acquisition can still be recorded
   */
  record AppointmentView(UUID appointmentId,UUID patientId,String resourceRef,Instant startsAt,Instant endsAt,boolean active,boolean fulfilled){}
  /** Empty when the appointment is unknown in the caller's scope. Throws {@link ImagingRefusal}("scheduling_unavailable") when M02 cannot be read. */
  Optional<AppointmentView> appointment(TrustedAccessContext actor,UUID appointmentId);
 }
 /** Default: M02 is not wired, so no booking can be linked (fail closed, never "assume available"). */
 public static final class RefusingSchedulingReadContract implements SchedulingReadContract {
  @Override public Optional<AppointmentView> appointment(TrustedAccessContext actor,UUID appointmentId){throw new ImagingRefusal("scheduling_unavailable");}
 }

 /** Scope C seam (M35 interface layer): launch the external, authorized PACS viewer. The outcome never carries image data. */
 public interface PacsViewerPort {
  /** @param externalIds approved PACS Patient IDs of this patient by issuer (V190); empty when the PACS files under the Medicuria patient UUID */
  record StudyReference(String accessionNumber,String studyInstanceUid,UUID patientId,Map<String,String> externalIds){
   public StudyReference{externalIds=Map.copyOf(externalIds);}
   public StudyReference(String accessionNumber,String studyInstanceUid,UUID patientId){this(accessionNumber,studyInstanceUid,patientId,Map.of());}
  }
  /**
   * @param launchReference opaque, short-lived reference minted by the PACS interface layer; present exactly when available
   * @param launchId the id of that launch (the token's jti), never the token; it goes into the audit event so the PACS log can be matched
   */
  record Outcome(boolean available,String reason,Optional<String> launchReference,Optional<String> launchId){
   public Outcome{if(launchReference.isPresent()!=available||launchId.isPresent()!=available)throw new IllegalArgumentException("a launch carries a reference and its id");}
   /** The launch reference is a bearer address: it never reaches a log through this object. */
   @Override public String toString(){return "PACS outcome "+reason;}
   public static Outcome unavailable(String reason){return new Outcome(false,reason,Optional.empty(),Optional.empty());}
  }
  Outcome launch(TrustedAccessContext actor,StudyReference study);
  /** Name of each credential of the facility and whether it is set; never a value. */
  default Map<String,Boolean> credentials(TrustedAccessContext actor){return Map.of();}
 }
 /** Default: PACS unavailable. S05 shows the unavailable status and keeps the study metadata; nothing is queued or invented. */
 public static final class RefusingPacsViewerPort implements PacsViewerPort {
  @Override public Outcome launch(TrustedAccessContext actor,StudyReference study){return Outcome.unavailable("pacs_adapter_not_configured");}
 }

 /** Publishes a scheduled examination as a DICOM Modality Worklist entry (IHE SWF RAD-4/RAD-5). Called after the booking has committed, never inside a transaction. Both calls are idempotent. */
 public interface ModalityWorklistPort {
  /** @param patientName null when the patient is not identified by name; the entry then shows an unknown name and the Patient ID stays decisive */
  record WorklistEntry(UUID requestId,String accessionNumber,UUID patientId,Map<String,String> externalIds,String patientName,LocalDate birthDate,org.medicuria.registration.RegistrationDraft.AdministrativeSex patientSex,String modalityCode,String procedureCode,String procedureDisplay,
    String resourceRef,Instant scheduledAt){
   public WorklistEntry{externalIds=Map.copyOf(externalIds);if(patientSex==null)patientSex=org.medicuria.registration.RegistrationDraft.AdministrativeSex.UNKNOWN;}
   @Override public String toString(){return "Worklist entry "+requestId;}
  }
  void publish(TrustedAccessContext actor,WorklistEntry entry);
  void withdraw(TrustedAccessContext actor,UUID requestId);
 }
 /** Default: refuses to publish. */
 public static final class RefusingModalityWorklistPort implements ModalityWorklistPort {
  @Override public void publish(TrustedAccessContext actor,WorklistEntry entry){throw new ImagingRefusal("worklist_adapter_not_configured");}
  @Override public void withdraw(TrustedAccessContext actor,UUID requestId){throw new ImagingRefusal("worklist_adapter_not_configured");}
 }
}
