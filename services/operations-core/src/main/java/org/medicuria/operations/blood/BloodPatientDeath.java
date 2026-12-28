package org.medicuria.operations.blood;

import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.api.PatientFactListener;
import org.medicuria.operations.domain.OperationWorkflow;

/** The registry says a patient has died: the blood bank is told of every request whose blood was not issued yet, also under a record that was merged, so that no bag stays reserved. */
@Service
public final class BloodPatientDeath implements PatientFactListener {
 private final BloodRequestStore store;private final JdbcTemplate jdbc;
 public BloodPatientDeath(BloodRequestStore store,JdbcTemplate jdbc){this.store=store;this.jdbc=jdbc;}
 @Override public void patientDied(OperationWorkflow.Actor relay,UUID eventId,UUID patient){
  for(UUID id:jdbc.queryForList("SELECT request_id FROM medicuria_operations.blood_requests WHERE cell_id=? AND facility_id=? AND patient_ref=ANY((SELECT medicuria_operations.patient_person(?,?,?))::uuid[]) AND status IN('REQUESTED','ACKNOWLEDGED','CROSSMATCHED','RESERVED')",
    UUID.class,relay.cell(),relay.facility(),relay.cell(),relay.facility(),patient))
   store.tellBank(relay,UUID.nameUUIDFromBytes((eventId+"|"+id).getBytes(java.nio.charset.StandardCharsets.UTF_8)),id,"The patient has died: cancel or release / Le patient est décédé : annuler ou libérer",
    "A death is recorded for the patient of blood request {ref}. Release the reserved bag; the doctor who asked cancels the request. / Un décès est enregistré pour le patient de la demande de sang {ref}. Libérez la poche réservée ; le médecin demandeur annule la demande.");
 }
}
