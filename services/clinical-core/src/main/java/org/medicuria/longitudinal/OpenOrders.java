package org.medicuria.longitudinal;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.*;
import org.medicuria.imaging.api.ImagingOrderReads;
import org.medicuria.laboratory.api.LabOrderReads;
import org.medicuria.medication.api.MedicationOrderReads;
import org.medicuria.safety.SafetySql;
import org.medicuria.security.TrustedAccessContext;

/**
 * What is still open for a patient when a doctor is about to sign the discharge ({@link EncounterActions}, encounter.authorize_discharge): tests without a
 * result, results nobody marked as read, and the medicines of the visit that are not signed or still running. Information only: the discharge never asks for
 * it, is never refused because of it and needs no second person. Each kind keeps the permission of its own module; a kind that was not read is named in
 * "unavailable", so an empty list never stands for a list that could not be read.
 * Contract: contracts/openapi/medicuria-m05-doctor-desk-v1.json.
 */
final class OpenOrders {
 private OpenOrders(){}
 static final int MAX_ROWS=100;
 private record Line(String kind,UUID id,UUID visit,String state,String display,Instant at){}
 /** A result the signed-in doctor reviewed on the Results page counts as read, for the version reviewed (row-level security shows only their own reviews). */
 private static final String REVIEWED="SELECT source_id::text||'|'||coalesce(version_ref::text,'') FROM doctor_result_reviews WHERE tenant_id=? AND facility_id=? AND patient_id=? AND source=?";

 /** Needs the right to at least one of the three kinds. The orders of this visit come first, then the newest. */
 static Map<String,Object> list(Connection c,TrustedAccessContext a,OrderSearchHttpHandler.Gates gates,UUID patient,UUID encounter)throws SQLException{
  List<String> kinds=List.of("lab","imaging","medication");
  if(kinds.stream().noneMatch(k->may(a,k)))throw new DoctorDeskRefused("permission_denied");
  // Outside the care scope and unknown answer the same, so nothing is learnt about a patient.
  if(!a.permittedPatientIds().contains(patient))throw new DoctorDeskRefused("not_found");
  UUID t=a.tenantId(),f=a.facilityId();
  List<Line> lines=new ArrayList<>();List<Map<String,Object>> unavailable=new ArrayList<>();
  boolean more=false;
  for(String k:kinds){
   String why=!gates.on(k)?"module_not_authorized":may(a,k)?null:"forbidden";
   if(why!=null){unavailable.add(Map.of("kind",k,"reason",why));continue;}
   int before=lines.size(),read;
   switch(k){
    case "lab"->{var seen=reviewed(c,a,patient,"LAB");var rows=LabOrderReads.openFor(c,t,f,patient,MAX_ROWS+1);read=rows.size();
     for(var o:rows)if(!seen.contains(o.orderId()+"|"+o.version()))lines.add(new Line(k,o.orderId(),o.encounterId(),o.state(),o.display(),o.orderedAt()));}
    case "imaging"->{var seen=reviewed(c,a,patient,"IMAGING");var rows=ImagingOrderReads.openFor(c,t,f,patient,MAX_ROWS+1);read=rows.size();
     for(var o:rows)if(!seen.contains(o.orderId()+"|"+o.version()))lines.add(new Line(k,o.orderId(),o.encounterId(),o.state(),o.display(),o.orderedAt()));}
    default->{var rows=MedicationOrderReads.openFor(c,t,f,patient,encounter,MAX_ROWS+1);read=rows.size();
     for(var o:rows)lines.add(new Line(k,o.orderId(),o.encounterId(),o.state(),o.display(),o.orderedAt()));}
   }
   if(read>MAX_ROWS){more=true;if(lines.size()-before>MAX_ROWS)lines.removeLast();}
  }
  // This visit first, then the newest.
  lines.sort(Comparator.comparing((Line l)->!l.visit().equals(encounter)).thenComparing(Comparator.comparing(Line::at).reversed()).thenComparing(l->l.id().toString()));
  List<Map<String,Object>> items=new ArrayList<>();
  for(Line l:lines){
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("kind",l.kind());m.put("orderId",l.id().toString());m.put("state",l.state());m.put("display",l.display());m.put("orderedAt",l.at().toString());m.put("thisVisit",l.visit().equals(encounter));
   items.add(m);
  }
  Map<String,Object> out=new LinkedHashMap<>();
  out.put("patientId",patient.toString());out.put("encounterId",encounter.toString());out.put("items",items);out.put("truncated",more);out.put("unavailable",unavailable);
  return out;
 }
 private static boolean may(TrustedAccessContext a,String kind){return OrderSearchHttpHandler.READ_CAPS.get(kind).stream().anyMatch(a.capabilities()::contains);}
 private static Set<String> reviewed(Connection c,TrustedAccessContext a,UUID patient,String source)throws SQLException{
  return new HashSet<>(SafetySql.query(c,REVIEWED,r->r.getString(1),a.tenantId(),a.facilityId(),patient,source));
 }
}
