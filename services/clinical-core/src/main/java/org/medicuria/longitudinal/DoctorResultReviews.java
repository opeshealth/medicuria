package org.medicuria.longitudinal;

import java.sql.*;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.medicuria.imaging.api.ImagingOrderReads;
import org.medicuria.laboratory.api.LabOrderReads;
import org.medicuria.registration.api.PatientRecordNumbers;
import org.medicuria.safety.SafetyAudit;
import org.medicuria.safety.SafetySql;
import org.medicuria.security.TrustedAccessContext;

/**
 * What a doctor did after reading a result (V1172/R1172; 2-doctor.html, Results inbox: "What did you do?" and the tab Reviewed). One append-only row per doctor
 * and version of a result, with its audit row in the same transaction. It never replaces the clinical acknowledgement, which the laboratory and imaging
 * keep: the page asks them first and records here afterwards. No outbox event, because nothing is handed to another service.
 */
final class DoctorResultReviews {
 private DoctorResultReviews(){}
 static final String OPERATION="result.review.record";
 /** What the signed-in person must hold to review a result of each source: the same right its owner asks for the acknowledgement. */
 static final Map<String,String> NEEDS=Map.of("LAB","lab:order","LAB_CRITICAL","lab:critical_ack","IMAGING","imaging:request","BLOOD","lab:order");
 static final Set<String> READS=Set.of("lab:read","lab:order","imaging:read","imaging:request");
 /**
  * How a kept LAB review is named in the answer once a newer report of its order is out. Installed phones hide an order as soon as any LAB review of it
  * exists, whatever its version; under this name they show the order again. Only in the answer: the stored review stays LAB, and nobody can send this name.
  */
 static final String LAB_EARLIER="LAB_EARLIER";
 static final int MAX_ROWS=500,NAME=200;
 /** An order is looked for among the patient's newest this many, through the owner's public read. */
 private static final int ORDERS=5000;
 record Entry(String source,UUID sourceId,UUID versionRef,UUID patient,String resultName,boolean critical,String actionCode){}
 record Outcome(boolean replayed,UUID reviewId){}
 private static final String COLS="SELECT review_id,source,source_id,version_ref,patient_id,result_name,critical,action_code,reviewed_at FROM doctor_result_reviews ";

 private static Entry entry(ResultSet r)throws SQLException{
  return new Entry(r.getString(2),r.getObject(3,UUID.class),r.getObject(4,UUID.class),r.getObject(5,UUID.class),r.getString(6),r.getBoolean(7),r.getString(8));
 }
 /** Checked before any database work. */
 static void check(TrustedAccessContext a,Entry e){
  String need=NEEDS.get(e.source());
  if(need==null||e.sourceId()==null||e.resultName()==null||e.resultName().isBlank()||e.resultName().length()>NAME
   ||e.resultName().chars().anyMatch(ch->ch<0x20||ch==0x7f)||("LAB_CRITICAL".equals(e.source())&&!e.critical()))throw new DoctorDeskRefused("invalid_review");
  if(!a.capabilities().contains(need))throw new DoctorDeskRefused("permission_denied");
  // Outside the care scope and unknown answer the same, so nothing is learnt about a patient.
  if(e.patient()==null||!a.permittedPatientIds().contains(e.patient()))throw new DoctorDeskRefused("not_found");
  if(e.critical()&&e.actionCode()==null)throw new DoctorDeskRefused("action_required");
 }
 /** Records one review. The same command, or the same version reviewed before by this doctor, answers the stored row. */
 static Outcome record(Connection c,TrustedAccessContext a,UUID command,Entry e,Instant now)throws SQLException{
  check(a,e);
  SafetySql.one(c,"SELECT pg_advisory_xact_lock(hashtextextended(?,0))::text",r->1,"result-review|"+a.tenantId()+"|"+a.facilityId()+"|"+a.actorId()+"|"+e.sourceId());
  var prior=SafetySql.one(c,COLS+"WHERE tenant_id=? AND facility_id=? AND command_id=?",r->new Object[]{r.getObject(1,UUID.class),entry(r)},a.tenantId(),a.facilityId(),command);
  if(prior.isPresent()){
   if(!e.equals(prior.get()[1]))throw new DoctorDeskRefused("command_id_reused");
   return new Outcome(true,(UUID)prior.get()[0]);
  }
  var same=SafetySql.one(c,COLS+"WHERE tenant_id=? AND facility_id=? AND reviewed_by=? AND source=? AND source_id=? AND version_ref IS NOT DISTINCT FROM ?::uuid",
   r->r.getObject(1,UUID.class),a.tenantId(),a.facilityId(),a.actorId(),e.source(),e.sourceId(),e.versionRef());
  if(same.isPresent())return new Outcome(true,same.get());
  if(e.actionCode()!=null&&!DoctorDeskSettings.knows(DoctorDeskSettings.inForce(c,a),e.actionCode()))throw new DoctorDeskRefused("unknown_action");
  // The result must belong to this patient: asked of its owner's public read. A blood result lives in operations-core, out of this service's reach;
  // its id is kept as given and only ever filters this doctor's own list.
  boolean known=switch(e.source()){
   case "LAB","LAB_CRITICAL"->LabOrderReads.ordersFor(c,a.tenantId(),a.facilityId(),Set.of(e.patient()),Instant.EPOCH,null,ORDERS).stream().anyMatch(o->o.orderId().equals(e.sourceId()));
   case "IMAGING"->ImagingOrderReads.ordersFor(c,a.tenantId(),a.facilityId(),Set.of(e.patient()),Instant.EPOCH,null,ORDERS).stream().anyMatch(o->o.orderId().equals(e.sourceId()));
   default->true;
  };
  if(!known)throw new DoctorDeskRefused("not_found");
  UUID id=UUID.randomUUID();
  SafetySql.exec(c,"INSERT INTO doctor_result_reviews(tenant_id,facility_id,review_id,command_id,source,source_id,version_ref,patient_id,result_name,critical,action_code,reviewed_by,reviewed_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
   a.tenantId(),a.facilityId(),id,command,e.source(),e.sourceId(),e.versionRef(),e.patient(),e.resultName(),e.critical(),e.actionCode(),a.actorId(),now.truncatedTo(ChronoUnit.MICROS));
  SafetyAudit.record(c,a,e.patient(),"M05",OPERATION,command,"capability:"+NEEDS.get(e.source()),"OK",null);
  return new Outcome(false,id);
 }
 /** The signed-in doctor's own reviews of patients in their care scope, newest first; "truncated" says when older ones exist. */
 static Map<String,Object> mine(Connection c,TrustedAccessContext a)throws SQLException{
  if(READS.stream().noneMatch(a.capabilities()::contains))throw new DoctorDeskRefused("permission_denied");
  List<Map<String,Object>> rows=SafetySql.query(c,COLS+"WHERE tenant_id=? AND facility_id=? AND reviewed_by=? AND "+org.medicuria.registration.api.PatientScopeSql.permitted("doctor_result_reviews.patient_id",a.permittedPatientIds())+" ORDER BY reviewed_at DESC,review_id LIMIT "+(MAX_ROWS+1),r->{
   Entry e=entry(r);
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("reviewId",r.getString(1));m.put("source",e.source());m.put("sourceId",e.sourceId().toString());m.put("versionRef",e.versionRef()==null?null:e.versionRef().toString());m.put("unchangedReportRef",null);
   m.put("patientId",e.patient().toString());m.put("recordNumber",null);m.put("resultName",e.resultName());
   m.put("critical",e.critical());m.put("actionCode",e.actionCode());m.put("reviewedAt",r.getTimestamp(9).toInstant().toString());
   return m;
  },a.tenantId(),a.facilityId(),a.actorId(),org.medicuria.registration.api.PatientScopeSql.listed(c,a.permittedPatientIds()));
  var numbers=PatientRecordNumbers.of(c,rows.stream().map(m->UUID.fromString((String)m.get("patientId"))).toList());
  for(var m:rows)m.put("recordNumber",numbers.get(UUID.fromString((String)m.get("patientId"))));
  // Releasing a report gives the same values a new version. The laboratory says whether anything changed since the doctor read them.
  var lab=rows.stream().filter(m->"LAB".equals(m.get("source"))).toList();
  var ids=lab.stream().map(m->UUID.fromString((String)m.get("reviewId"))).toList();
  var orders=lab.stream().map(m->UUID.fromString((String)m.get("sourceId"))).toList();
  var readAt=lab.stream().map(m->Instant.parse((String)m.get("reviewedAt"))).toList();
  // A list that may hold nulls: an order read before any report has no version.
  List<UUID> versions=new ArrayList<>();
  for(var m:lab)versions.add(m.get("versionRef")==null?null:UUID.fromString((String)m.get("versionRef")));
  var released=LabOrderReads.unchangedReports(c,a.tenantId(),a.facilityId(),ids,orders,readAt);
  var later=LabOrderReads.laterReports(c,a.tenantId(),a.facilityId(),ids,orders,versions,readAt);
  for(var m:lab){
   UUID id=UUID.fromString((String)m.get("reviewId")),report=released.get(id),latest=later.get(id);
   if(report!=null)m.put("unchangedReportRef",report.toString());
   if(latest!=null&&!latest.equals(report))m.put("source",LAB_EARLIER);
  }
  boolean more=rows.size()>MAX_ROWS;
  Map<String,Object> out=new LinkedHashMap<>();
  out.put("items",more?rows.subList(0,MAX_ROWS):rows);out.put("truncated",more);
  return out;
 }
}
