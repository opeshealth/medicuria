package org.medicuria.portal;

import java.time.Duration;
import java.util.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * Tells the staff who answer the portal that a patient wrote or asked for something: one internal M37 message for each event, never SMS or e-mail.
 * The message goes to the role PATIENT_PORTAL_DESK; which jobs answer that role is the hospital's setting. It says what kind of request waits and
 * where, never who asked or what was written: that is read on the page itself, by someone allowed to open it. The outbox event id is the M37 command
 * id, so a retry after a lost answer finds the same message.
 *
 * OFF (with a warning at start) unless MEDICURIA_PORTAL_STAFF_NOTICES_TARGETS holds the address of the M37 compose route. The other settings are those
 * of {@link PortalEventRelay} under the prefix MEDICURIA_PORTAL_STAFF_NOTICES_. Its service client needs m37:create and nothing else.
 */
@Component
public final class PortalStaffNotices extends PortalEventRelay {
 static final String PREFIX="MEDICURIA_PORTAL_STAFF_NOTICES_",PAGE="/workforce/patient-portal/proxy-access-management";
 /** An older request was seen or answered long ago: switching the notices on must not flood the desk. */
 static final Duration MAX_AGE=Duration.ofDays(7);
 /** Event type to the words of the message, English then French. Staff actions are not listed: nobody is told of their own work. */
 private static final Map<String,String[]> WORDS=Map.of(
  "m18.thread.OPEN",new String[]{"A patient sent a new message","Un patient a envoyé un nouveau message","Patient messages","Messages des patients"},
  "m18.thread.POST",new String[]{"A patient answered a message","Un patient a répondu à un message","Patient messages","Messages des patients"},
  "m18.thread.ATTACH_FILE",new String[]{"A patient sent a file","Un patient a envoyé un fichier","Patient messages","Messages des patients"},
  "m18.appointment.REQUEST",new String[]{"A patient asks for an appointment","Un patient demande un rendez-vous","Booking requests","Demandes de rendez-vous"},
  "m18.appointment.CANCEL",new String[]{"A patient cancelled an appointment","Un patient a annulé un rendez-vous","Booking requests","Demandes de rendez-vous"},
  "m18.correction.OPEN",new String[]{"A patient reports a mistake in the record","Un patient signale une erreur dans son dossier","Correction requests","Demandes de correction"},
  "m18.proxy_request.REQUESTED",new String[]{"A patient asks for family access","Un patient demande un accès pour un proche","Family access","Accès des proches"},
  "m18.profile_request.REQUESTED",new String[]{"A patient asks to change personal details","Un patient demande à modifier ses informations","Family access","Accès des proches"});
 private final JsonMapper json;
 @Autowired public PortalStaffNotices(JsonMapper json,CellPlacements placements){this(json,System.getenv(),placements);}
 PortalStaffNotices(JsonMapper json,Map<String,String> env,CellPlacements placements){
  super(json,config(env,PREFIX),placements,"portal-staff-notices");this.json=json;
 }
 @Override protected PortalOutboxDispatcher dispatcher(PortalOutboxDispatcher.Connections connections){
  return new PortalOutboxDispatcher(connections,12,Duration.ofSeconds(5),Duration.ofMinutes(5),
   WORDS.keySet().stream().map(t->t.replace("_","\\_")).sorted().toList(),MAX_AGE);
 }
 @Override protected String offWarning(){return PREFIX+"* is not configured: staff get no message when a patient writes or asks for something in the portal";}
 @Override String body(PortalOutboxDispatcher.Event e){
  String[] w=WORDS.get(e.eventType());
  if(w==null)throw new IllegalStateException("staff_notice_unmapped_event");
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("commandId",e.outboxId().toString());m.put("recipientRef","role:PATIENT_PORTAL_DESK");m.put("link",PAGE);
  m.put("title",w[0]+" / "+w[1]);
  m.put("body","Open the page, then "+w[2]+", to read it and answer. / Ouvrez la page, puis "+w[3]+", pour lire et répondre.");
  m.put("severity","MEDIUM");m.put("locale","en");
  return json.writeValueAsString(m);
 }
 /** 409 with one of these codes: M37 already holds the message of this event, only its answer was lost. */
 @Override protected boolean taken(int status,String answer){
  return super.taken(status,answer)||status==409&&(answer.contains("\"idempotency_result_superseded\"")||answer.contains("\"idempotency_collision\""));
 }
}
