package org.medicuria.registration;

import java.sql.*;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import org.medicuria.registration.PatientIdentityJdbc.*;
import org.medicuria.security.TrustedAccessContext;
import static org.medicuria.registration.PatientIdentityJdbc.*;

/**
 * My workday at reception: the steps of the hospital's day plan (setting {@code m01.reception.dayPlan}) and which of them this person has
 * marked done today (table {@code patient_reception_day_steps}, V1156). The person is always the signed-in one and the day is the hospital's
 * own calendar day, given by the caller from its time zone; neither comes from the request. Rows are only added, so the row is the audit
 * record; its outbox event is written in the same transaction.
 */
final class ReceptionDayPlan {
 private ReceptionDayPlan(){}
 /** The front-desk permission: whoever may record arrivals works at the reception desk and keeps its day plan. */
 static final String DESK="consultation:arrival";

 /** {workDate, steps:[{time,en,fr,doneAt}]} in the order of the plan; doneAt is null while the step is still to do. */
 static Map<String,Object> read(RegistrationJdbc.Connections connections,TrustedAccessContext a,LocalDate day){
  need(a,DESK);
  return new PatientIdentityJdbc(connections).tx(c->{
   Map<String,Instant> done=new HashMap<>();
   try(PreparedStatement s=c.prepareStatement("SELECT step_time,done_at FROM patient_reception_day_steps WHERE actor_id=? AND work_date=?")){
    s.setQueryTimeout(5);bind(s,a.actorId(),day);
    try(ResultSet r=s.executeQuery()){while(r.next())done.put(r.getString(1),r.getTimestamp(2).toInstant());}
   }
   List<Map<String,Object>> steps=new ArrayList<>();
   for(var e:ReceptionSettings.current(c).dayPlan()){
    Map<String,Object> m=new LinkedHashMap<>();
    m.put("time",e.get("code"));m.put("en",e.get("en"));m.put("fr",e.get("fr"));m.put("doneAt",done.get(e.get("code")));steps.add(m);
   }
   Map<String,Object> out=new LinkedHashMap<>();out.put("workDate",day);out.put("steps",steps);
   return out;
  });
 }

 /**
  * Marks one step of today's plan done for the signed-in person. Pressing again, a retry after a lost reply and a second open tab all answer
  * as a replay and add nothing. A commandId already used for another step is {@code command_id_reused}; a time that is not in the plan now is
  * {@code day_step_not_in_plan}.
  */
 static boolean done(RegistrationJdbc.Connections connections,TrustedAccessContext a,UUID command,String time,LocalDate day,Instant now){
  need(a,DESK);
  return new PatientIdentityJdbc(connections).tx(c->{
   // One writer per person at a time, so two presses at the same moment cannot both add the step.
   try(PreparedStatement s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,0))")){
    s.setQueryTimeout(5);s.setString(1,"m01-reception-day|"+a.tenantId()+"|"+a.facilityId()+"|"+a.actorId());s.executeQuery().close();
   }
   try(PreparedStatement s=c.prepareStatement("SELECT step_time FROM patient_reception_day_steps WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){if(!r.getString(1).equals(time))throw new Refused("command_id_reused");return true;}}
   }
   try(PreparedStatement s=c.prepareStatement("SELECT 1 FROM patient_reception_day_steps WHERE actor_id=? AND work_date=? AND step_time=?")){
    s.setQueryTimeout(5);bind(s,a.actorId(),day,time);
    try(ResultSet r=s.executeQuery()){if(r.next())return true;}
   }
   ReceptionSettings now0=ReceptionSettings.current(c);
   Map<String,Object> step=now0.dayPlan().stream().filter(e->time.equals(e.get("code"))).findFirst().orElseThrow(()->new Refused("day_step_not_in_plan"));
   UUID id=UUID.randomUUID();
   exec(c,"INSERT INTO patient_reception_day_steps(tenant_id,facility_id,step_id,command_id,actor_id,work_date,step_time,step_en,step_fr,settings_version,done_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,command,a.actorId(),day,time,step.get("en"),step.get("fr"),now0.version(),now);
   exec(c,"INSERT INTO clinical_outbox(tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES(?,?,?,'reception_day_step',?,1,'facility.reception_day_step.done',1,?,jsonb_build_object('workDate',?::text,'stepTime',?::text))",
    a.tenantId(),a.facilityId(),UUID.randomUUID(),id,command,day.toString(),time);
   return false;
  });
 }
}
