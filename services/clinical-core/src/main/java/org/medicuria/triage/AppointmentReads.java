package org.medicuria.triage;

import java.time.Clock;
import java.time.Instant;
import java.util.*;
import org.medicuria.safety.SafetyRefused;
import org.medicuria.safety.ServiceReader;
import org.medicuria.security.TrustedAccessContext;

/**
 * One M02 clinic appointment, read through the M02 API (GET /api/v1/scheduling/appointments/{id}) so that an appointment marked Arrived becomes an
 * arrival at a check-in point (V1157). M03 never reads an M02 table. The connection is the facility-bound M02 service credential this deployment
 * already holds ({@value #PREFIX}*, permissions m02:read and m02:read_patient). An outage is {@code scheduling_unavailable}, never "no appointment".
 */
@FunctionalInterface public interface AppointmentReads {
 /** reason is what the patient said when booking (null when not given); resourceCode is the M02 service the slot belongs to. */
 record View(UUID appointmentId,UUID patient,String status,String resourceCode,Instant startsAt,String reason){}
 /** Empty when M02 says this facility has no such appointment. */
 Optional<View> read(TrustedAccessContext actor,UUID appointment);

 String PREFIX="MEDICURIA_M12_SCHEDULING_";
 Set<String> PERMISSIONS=Set.of("m02:read","m02:read_patient");
 AppointmentReads UNCONFIGURED=(actor,appointment)->{throw unavailable();};
 private static ConsultationJdbc.Refused unavailable(){return new ConsultationJdbc.Refused("scheduling_unavailable");}

 static AppointmentReads configured(Map<String,String> env,UUID cell,UUID tenant,Clock clock){
  if(cell==null||tenant==null||env.keySet().stream().noneMatch(k->k.startsWith(PREFIX)))return UNCONFIGURED;
  try{return over(new ServiceReader.Https(env,PREFIX,PERMISSIONS,cell,tenant,clock));}
  catch(RuntimeException invalid){
   System.getLogger("m03.appointments").log(System.Logger.Level.WARNING,PREFIX+"* is incomplete or invalid: an appointment marked Arrived cannot become an arrival");
   return UNCONFIGURED;
  }
 }
 /** Reads over the M02 API. An answer that misses a field counts as an outage, not as "no appointment". */
 static AppointmentReads over(ServiceReader m02){
  return (actor,appointment)->{
   Object answer;
   try{answer=m02.get(actor,"/api/v1/scheduling/appointments/"+appointment).orElse(null);}
   catch(SafetyRefused outage){throw unavailable();}
   if(answer==null)return Optional.empty();
   if(!(answer instanceof Map<?,?> m)||!appointment.toString().equals(m.get("appointmentId"))||!(m.get("patientRef") instanceof String patient)
      ||!(m.get("status") instanceof String status)||!(m.get("resourceCode") instanceof String resource)||!(m.get("startsAt") instanceof String starts))throw unavailable();
   try{return Optional.of(new View(appointment,UUID.fromString(patient),status,resource,Instant.parse(starts),m.get("reason") instanceof String r&&!r.isBlank()?r:null));}
   catch(RuntimeException malformed){throw unavailable();}
  };
 }
}
