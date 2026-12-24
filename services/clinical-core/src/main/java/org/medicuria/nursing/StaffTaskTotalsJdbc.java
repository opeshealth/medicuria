package org.medicuria.nursing;

import java.sql.*;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.persistence.TenantScopedPatientJdbc;
import org.medicuria.security.TrustedAccessContext;

/**
 * Staff file (22 December 2026): how many tasks one person was given and finished in a period. Counts only: no title, no patient, no ward.
 * A department task (V1209) names the HR staff file; a ward's or a patient's task names the sign-in account, so both are matched when
 * the person has one. Row level security keeps it to the caller's facility. Needs {@link #READ} (hospital director, administrator).
 */
public final class StaffTaskTotalsJdbc {
 public static final String READ="nursing_task:staff_totals";
 private final TenantScopedPatientJdbc.Connections connections;
 public StaffTaskTotalsJdbc(TenantScopedPatientJdbc.Connections connections){this.connections=Objects.requireNonNull(connections);}

 /** The counts of one staff member. Given and finished count in the period; open and late count now. */
 public Map<String,Object> of(TrustedAccessContext a,UUID staffId,UUID accountRef,Instant from,Instant to,Instant now){
  NursingDb.need(a,READ);
  if(staffId==null)throw new Refused("invalid_filter");
  if(from==null||to==null||!from.isBefore(to)||Duration.between(from,to).compareTo(MyWorkTotalsJdbc.MAX_PERIOD)>0)throw new Refused("invalid_period");
  return NursingDb.tx(connections::open,c->{
   try(PreparedStatement s=c.prepareStatement("SELECT count(*) FILTER (WHERE assigned_at>=? AND assigned_at<?),"
     +"count(*) FILTER (WHERE status IN ('PERFORMED','REVIEWED') AND outcome_at>=? AND outcome_at<?),"
     +"count(*) FILTER (WHERE status='NOT_DONE' AND outcome_at>=? AND outcome_at<?),"
     +"count(*) FILTER (WHERE status='ASSIGNED'),count(*) FILTER (WHERE status='ASSIGNED' AND due_at<?) "
     +"FROM nursing_tasks WHERE tenant_id=? AND facility_id=? AND (assigned_staff_id=? OR assigned_to=CAST(? AS uuid))")){
    s.setQueryTimeout(5);
    Timestamp lo=Timestamp.from(from),hi=Timestamp.from(to);
    for(int i=1;i<=6;i+=2){s.setTimestamp(i,lo);s.setTimestamp(i+1,hi);}
    s.setTimestamp(7,Timestamp.from(now));s.setObject(8,a.tenantId());s.setObject(9,a.facilityId());s.setObject(10,staffId);
    s.setString(11,accountRef==null?null:accountRef.toString());
    try(ResultSet r=s.executeQuery()){
     r.next();
     Map<String,Object> out=new LinkedHashMap<>();
     out.put("from",from.toString());out.put("to",to.toString());
     out.put("assigned",r.getLong(1));out.put("done",r.getLong(2));out.put("notDone",r.getLong(3));out.put("openNow",r.getLong(4));out.put("lateNow",r.getLong(5));
     return out;
    }
   }
  });
 }
}
