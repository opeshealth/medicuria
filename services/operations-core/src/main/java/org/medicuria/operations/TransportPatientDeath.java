package org.medicuria.operations;

import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.api.PatientFactListener;
import org.medicuria.operations.api.SystemMessages;
import org.medicuria.operations.domain.OperationWorkflow;

/** The registry says a patient has died: everybody on shift who dispatches transport, or every dispatcher when nobody is on shift, is told of each request or trip that is not finished, also under a record that was merged. Nothing is cancelled. */
@Service
public final class TransportPatientDeath implements PatientFactListener {
 private static final System.Logger LOG=System.getLogger(TransportPatientDeath.class.getName());
 private final JdbcTemplate jdbc;private final SystemMessages messages;
 public TransportPatientDeath(JdbcTemplate jdbc,SystemMessages messages){this.jdbc=jdbc;this.messages=messages;}
 @Override public void patientDied(OperationWorkflow.Actor relay,UUID eventId,UUID patient){
  var open=jdbc.queryForList("SELECT c.id FROM medicuria_operations.transport_register_cases c WHERE c.cell_id=? AND c.facility_id=? AND c.patient_ref=ANY((SELECT medicuria_operations.patient_person(?,?,?))::uuid[]) AND c.screen IN('trequest','trips') "+
   "AND EXISTS(SELECT 1 FROM medicuria_operations.transport_register_transitions t WHERE t.screen=c.screen AND t.from_status=c.status)",UUID.class,relay.cell(),relay.facility(),relay.cell(),relay.facility(),patient);
  if(open.isEmpty())return;
  String holders="SELECT DISTINCT actor_id FROM medicuria_operations.workforce_grants WHERE cell_id=? AND facility_id=? AND active AND 'm25:dispatch'=ANY(permissions) AND valid_until>clock_timestamp()";
  var staff=jdbc.queryForList(holders+" AND shift_from<=clock_timestamp() AND shift_until>clock_timestamp()",UUID.class,relay.cell(),relay.facility());
  // The registry sends a death once: with nobody on shift, everybody who dispatches finds it at the next shift, as the blood bank does.
  if(staff.isEmpty())staff=jdbc.queryForList(holders,UUID.class,relay.cell(),relay.facility());
  if(staff.isEmpty())LOG.log(System.Logger.Level.ERROR,"transport_death_nobody_dispatches event="+eventId);
  for(UUID trip:open)for(UUID who:staff){
   String ref=trip.toString().substring(0,8).toUpperCase(java.util.Locale.ROOT);
   messages.sendToStaff(relay,"M25",UUID.nameUUIDFromBytes((eventId+"|"+trip+"|"+who).getBytes(java.nio.charset.StandardCharsets.UTF_8)),who,"The patient has died: cancel this trip / Le patient est décédé : annuler ce transport",
    "A death is recorded for the patient of transport "+ref+". Cancel it, or say what is still needed. / Un décès est enregistré pour le patient du transport "+ref+". Annulez-le ou dites ce qui reste nécessaire.","en");
  }
 }
}
