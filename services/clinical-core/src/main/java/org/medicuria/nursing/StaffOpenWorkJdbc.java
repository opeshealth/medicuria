package org.medicuria.nursing;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.facility.api.VisitDoctorReads;
import org.medicuria.laboratory.api.LabOrderReads;
import org.medicuria.longitudinal.api.ClinicalNoteWorkReads;
import org.medicuria.medication.api.MedicationOrderReads;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.persistence.TenantScopedPatientJdbc;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.triage.api.ConsultationWorkReads;

/**
 * A person who leaves (launch test, 28 December 2026): the work they still hold now, for the Leaving page of Human Resources. Counts only: no
 * title, no patient, no ward, so Human Resources sees how much is open and where, never whose. Each figure of another module is a query that
 * module publishes in its api package; the nursing figures are this module's own tables. A department task names the HR staff file; everything
 * else names the sign-in account, so a person without an account has only department tasks. Row level security keeps it to the caller's
 * facility. Needs {@link StaffTaskTotalsJdbc#READ} (hospital director, administrator), the right of the task counts of the staff file.
 * blocksCare marks the groups that stand between a patient and their care; hr-payroll-core keeps the same list and decides with its own.
 */
public final class StaffOpenWorkJdbc {
 private static final String TASKS="SELECT count(*) FROM nursing_tasks WHERE tenant_id=? AND facility_id=? AND status='ASSIGNED' AND (assigned_staff_id=? OR assigned_to=CAST(? AS uuid))";
 private static final String HANDOVERS_SENT="SELECT count(*) FROM nursing_handovers WHERE tenant_id=? AND facility_id=? AND sender_id=? AND status='SUBMITTED'";
 private static final String HANDOVERS_TO_ACCEPT="SELECT count(*) FROM nursing_handovers WHERE tenant_id=? AND facility_id=? AND receiver_id=? AND status='SUBMITTED'";
 private final TenantScopedPatientJdbc.Connections connections;
 public StaffOpenWorkJdbc(TenantScopedPatientJdbc.Connections connections){this.connections=Objects.requireNonNull(connections);}

 /** The open work of one staff member now. accountRef null: the person has no sign-in account, and only department tasks can be theirs. */
 public Map<String,Object> of(TrustedAccessContext a,UUID staffId,UUID accountRef,Instant now){
  NursingDb.need(a,StaffTaskTotalsJdbc.READ);
  if(staffId==null)throw new Refused("invalid_filter");
  return NursingDb.tx(connections::open,c->{
   List<Map<String,Object>> groups=new ArrayList<>();
   groups.add(group("NOTES_TO_SIGN",true,byAccount(c,a,ClinicalNoteWorkReads.NOTES_AWAITING_ACTOR,accountRef)));
   groups.add(group("RESULTS_TO_READ",true,byAccount(c,a,LabOrderReads.RESULTS_UNREAD_OF_ORDERER,accountRef)));
   groups.add(group("PATIENTS_OF_VISIT",true,byAccount(c,a,VisitDoctorReads.OPEN_VISITS_OF_DOCTOR,accountRef)));
   groups.add(group("PATIENTS_ON_WARD",true,byAccount(c,a,VisitDoctorReads.OPEN_STAYS_OF_WARD_DOCTOR,accountRef)));
   groups.add(group("CONSULTATIONS_OPEN",true,byAccount(c,a,ConsultationWorkReads.OPEN_CONSULTATIONS_OF_ACTOR,accountRef)));
   long tasks;
   try(PreparedStatement s=c.prepareStatement(TASKS)){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,staffId);s.setString(4,accountRef==null?null:accountRef.toString());
    try(ResultSet r=s.executeQuery()){r.next();tasks=r.getLong(1);}
   }
   groups.add(group("NURSING_TASKS",false,tasks));
   groups.add(group("HANDOVERS_SENT",false,byAccount(c,a,HANDOVERS_SENT,accountRef)));
   groups.add(group("HANDOVERS_TO_ACCEPT",false,byAccount(c,a,HANDOVERS_TO_ACCEPT,accountRef)));
   groups.add(group("PRESCRIPTIONS_ACTIVE",false,byAccount(c,a,MedicationOrderReads.ACTIVE_ORDERS_OF_PRESCRIBER,accountRef)));
   long blocking=0;for(var g:groups)if((Boolean)g.get("blocksCare"))blocking+=(Long)g.get("count");
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("staffId",staffId.toString());out.put("hasAccount",accountRef!=null);out.put("readAt",now.toString());out.put("blocking",blocking);out.put("groups",groups);
   return out;
  });
 }
 private static Map<String,Object> group(String key,boolean blocksCare,long count){
  Map<String,Object> g=new LinkedHashMap<>();g.put("key",key);g.put("count",count);g.put("blocksCare",blocksCare);return g;
 }
 /** One count: tenant, facility, the sign-in account. Nothing can name a person who has no account. */
 private static long byAccount(Connection c,TrustedAccessContext a,String sql,UUID accountRef)throws SQLException{
  if(accountRef==null)return 0;
  try(PreparedStatement s=c.prepareStatement(sql)){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,accountRef);
   try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}
  }
 }
}
