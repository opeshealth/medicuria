package org.medicuria.wardlist;

import java.sql.*;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * M04 ward register counts behind the Registers and reports cards of 14-wards-maternity.html: beds and occupied beds per active ward, beds by
 * state (in service and free, occupied, out of service), stays by admission stage, and ward outcomes confirmed in the last {@code days} days.
 * Counts only, no patient identifiers. Reading needs bed:read. Row level security keeps it to the connection's facility.
 */
public final class WardRegisterCounts {
 private WardRegisterCounts(){}
 public static final String READ="bed:read";
 public static final int MAX_DAYS=90;
 public static void checkRead(TrustedAccessContext a,int days){
  if(!a.capabilities().contains(READ))throw new StayDetails.Refused("permission_denied");
  if(days<1||days>MAX_DAYS)throw new StayDetails.Refused("invalid_input");
 }
 /** All counts of the ward register, read in one transaction. Every bed state and outcome is present, with 0 when nothing was counted. */
 public static Map<String,Object> read(Connection c,TrustedAccessContext a,int days,Instant now)throws SQLException{
  checkRead(a,days);
  UUID t=a.tenantId(),f=a.facilityId();
  Map<String,Object> res=new LinkedHashMap<>();
  List<Map<String,Object>> wards=new ArrayList<>();
  try(PreparedStatement s=c.prepareStatement("SELECT w.ward_id,w.ward_name,count(b.bed_id) FILTER (WHERE b.status='IN_SERVICE'),"
    +"count(x.assignment_id) FROM ward_units w LEFT JOIN ward_beds b ON b.tenant_id=w.tenant_id AND b.facility_id=w.facility_id AND b.ward_id=w.ward_id "
    +"LEFT JOIN bed_assignments x ON x.tenant_id=b.tenant_id AND x.facility_id=b.facility_id AND x.bed_id=b.bed_id AND x.released_at IS NULL "
    +"WHERE w.tenant_id=? AND w.facility_id=? AND w.status='ACTIVE' GROUP BY w.ward_id,w.ward_name ORDER BY w.ward_name LIMIT 200")){
   s.setQueryTimeout(5);s.setObject(1,t);s.setObject(2,f);
   try(ResultSet r=s.executeQuery()){while(r.next()){Map<String,Object> m=new LinkedHashMap<>();
    m.put("wardId",r.getString(1));m.put("ward",r.getString(2));m.put("beds",r.getLong(3));m.put("occupied",r.getLong(4));wards.add(m);}}
  }
  res.put("byWard",wards);
  Map<String,Object> beds=new LinkedHashMap<>();
  try(PreparedStatement s=c.prepareStatement("SELECT count(*) FILTER (WHERE b.status='IN_SERVICE' AND x.assignment_id IS NULL),count(x.assignment_id),count(*) FILTER (WHERE b.status='OUT_OF_SERVICE') "
    +"FROM ward_beds b LEFT JOIN bed_assignments x ON x.tenant_id=b.tenant_id AND x.facility_id=b.facility_id AND x.bed_id=b.bed_id AND x.released_at IS NULL WHERE b.tenant_id=? AND b.facility_id=?")){
   s.setQueryTimeout(5);s.setObject(1,t);s.setObject(2,f);
   try(ResultSet r=s.executeQuery()){r.next();beds.put("free",r.getLong(1));beds.put("occupied",r.getLong(2));beds.put("outOfService",r.getLong(3));}
  }
  res.put("bedStates",beds);
  Map<String,Object> stages=new LinkedHashMap<>();
  for(String st:List.of("PLANNED","ACTIVE","DISCHARGE_PLANNED","DISCHARGED"))stages.put(st,0L);
  try(PreparedStatement s=c.prepareStatement("SELECT stage,count(*) FROM encounter_worklist_index WHERE tenant_id=? AND facility_id=? GROUP BY stage")){
   s.setQueryTimeout(5);s.setObject(1,t);s.setObject(2,f);
   try(ResultSet r=s.executeQuery()){while(r.next())stages.put(r.getString(1),r.getLong(2));}
  }
  res.put("admissionStates",stages);
  Map<String,Object> outcomes=new LinkedHashMap<>();
  for(String o:List.of("DISCHARGED","LEFT_AGAINST_ADVICE","DECEASED","ADMISSION_CANCELLED"))outcomes.put(o,0L);
  try(PreparedStatement s=c.prepareStatement("SELECT outcome,count(*) FROM encounter_outcomes WHERE tenant_id=? AND facility_id=? AND status='CONFIRMED' AND confirmed_at>=? GROUP BY outcome")){
   s.setQueryTimeout(5);s.setObject(1,t);s.setObject(2,f);s.setObject(3,OffsetDateTime.ofInstant(now.minusSeconds(86400L*days),ZoneOffset.UTC));
   try(ResultSet r=s.executeQuery()){while(r.next())outcomes.put(r.getString(1),r.getLong(2));}
  }
  res.put("outcomes",outcomes);res.put("days",days);res.put("asOf",now.toString());
  return res;
 }
}
