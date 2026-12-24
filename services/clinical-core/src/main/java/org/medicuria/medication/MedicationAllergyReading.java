package org.medicuria.medication;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.*;

/**
 * The prescriber reads the patient's recorded allergies, in words, before signing a prescription (V1211). The hospital's medicine list carries names,
 * not active ingredients, so the comparison by name and family (MedicationAllergyMatch, V1357) can miss an allergy: the person still reads the list
 * and says so, and what they read is kept on the order version, with any match and the reason to go on.
 * An empty list means "no known allergies" only when that was recorded. When nobody ever assessed the allergies, the same person ticks once that
 * they know it (V1217); no second person is involved.
 * The digest identifies the exact list: an allergy added or changed after it was read makes the confirmation void.
 */
final class MedicationAllergyReading {
 private MedicationAllergyReading(){}
 static final String NOT_ACKNOWLEDGED="allergies_not_acknowledged",CHANGED="allergies_changed";
 record Allergy(UUID id,int version,String substance,String type,String criticality,String verificationStatus,boolean coded){
  Map<String,Object> json(){return MedicationSupport.map("allergyId",id.toString(),"version",(long)version,"substance",substance,"type",type,"criticality",criticality,"verificationStatus",verificationStatus,"coded",coded);}
 }
 static String digest(List<Allergy> list){
  return MedicationModel.fingerprint(list.stream().map(x->x.id()+"|"+x.version()).sorted().toArray());
 }
 static List<Object> json(List<Allergy> list){List<Object> out=new ArrayList<>();for(Allergy x:list)out.add(x.json());return out;}
 /** NOT_ASSESSED, UNKNOWN, NO_KNOWN_ALLERGIES or HAS_ALLERGIES: the same database function stamps it on the reading, so the service and the row agree. */
 static String status(Connection c,TrustedAccessContext a,UUID patient) throws SQLException {
  return SafetySql.one(c,"SELECT medication_allergy_status(?,?)",r->r.getString(1),a.tenantId(),patient).orElse("NOT_ASSESSED");
 }
 /** Nothing to ask only when "no known allergies" was recorded and the list is empty. */
 static boolean toRead(List<Allergy> list,String status){return !list.isEmpty()||!"NO_KNOWN_ALLERGIES".equals(status);}
 /** Nobody can say whether there is an allergy. */
 static boolean unknown(List<Allergy> list,String status){return list.isEmpty()&&Set.of("NOT_ASSESSED","UNKNOWN").contains(status);}
 /** True when the rules in force need an allergy status and the hospital does not let the prescriber go on without it, so a tick alone would not be enough. */
 static boolean statusMustBeRecorded(Connection c,TrustedAccessContext a,List<Allergy> list,String status) throws SQLException {
  if(!unknown(list,status)||MedicationUnknownInputs.allowed(c,a))return false;
  return MedicationConfig.activeRules(c,a.tenantId()).map(r->r.payload().get("requiredInputIds") instanceof List<?> ids&&ids.contains(MedicationUnknownInputs.ALLERGY_STATUS)).orElse(false);
 }
 static boolean required(Connection c,TrustedAccessContext a,List<Allergy> list,String status) throws SQLException {
  return toRead(list,status)&&WorkflowRules.on(c,a,WorkflowRule.PRESCRIPTION_ALLERGIES_READ_BEFORE_SIGNING);
 }
 /** Under the patient lock, before anything is written. */
 static void enforce(boolean required,List<Allergy> list,String readDigest){
  if(readDigest!=null&&!readDigest.equals(digest(list)))throw new SafetyRefused(CHANGED);
  if(required&&readDigest==null)throw new SafetyRefused(NOT_ACKNOWLEDGED);
 }
 /** One row for each signed version of an order whose patient has a recorded allergy or was never assessed, also when the hospital does not ask for the confirmation. The database stamps the setting itself. */
 static void record(Connection c,TrustedAccessContext a,UUID command,UUID order,int version,UUID patient,List<Allergy> list,String status,boolean confirmed,List<MedicationAllergyMatch.Match> matches,String matchReason,Instant now,String auth) throws SQLException {
  if(!toRead(list,status))return;
  SafetySql.exec(c,"INSERT INTO medication_allergy_readings (tenant_id,facility_id,reading_id,command_id,order_id,order_version,patient_id,allergies,confirmed,matched_allergies,match_reason,read_by,read_at,authorization_ref) VALUES (?,?,?,?,?,?,?,?::jsonb,?,?::jsonb,?,?,?,?)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),command,order,version,patient,SafetyJson.render(json(list)),confirmed,SafetyJson.render(MedicationAllergyMatch.json(matches)),matches.isEmpty()?null:matchReason,a.actorId(),now,auth);
 }
 /** True when the hospital asks for the reading and the list now holds an allergy, or a changed one, that was not on the list confirmed at the latest signing. */
 static boolean newSinceSigning(Connection c,TrustedAccessContext a,UUID order,List<Allergy> list) throws SQLException {
  if(list.isEmpty()||!WorkflowRules.on(c,a,WorkflowRule.PRESCRIPTION_ALLERGIES_READ_BEFORE_SIGNING))return false;
  Map<String,Object> read=latest(c,a,order);Set<String> seen=new HashSet<>();
  if(read!=null&&Boolean.TRUE.equals(read.get("confirmed")))for(Object o:(List<?>)read.get("allergies"))if(o instanceof Map<?,?> m)seen.add(m.get("allergyId")+"|"+m.get("version"));
  return !list.stream().allMatch(x->seen.contains(x.id()+"|"+x.version()));
 }
 /** The latest signing of this order, or null when none was recorded (no known allergies then, or signed before this record existed). */
 static Map<String,Object> latest(Connection c,TrustedAccessContext a,UUID order) throws SQLException {
  return SafetySql.one(c,"SELECT order_version,allergies::text,confirmed,confirmation_required,read_by,read_at,allergy_status,matched_allergies::text,match_reason FROM medication_allergy_readings WHERE tenant_id=? AND order_id=? ORDER BY order_version DESC LIMIT 1",
   r->MedicationSupport.map("orderVersion",(long)r.getInt(1),"allergies",SafetyJson.parse(r.getString(2).getBytes(java.nio.charset.StandardCharsets.UTF_8)),"confirmed",r.getBoolean(3),"confirmationRequired",r.getBoolean(4),"readBy",r.getObject(5,UUID.class).toString(),"readAt",r.getTimestamp(6).toInstant().toString(),"allergyStatus",r.getString(7),
    "matchedAllergies",SafetyJson.parse(r.getString(8).getBytes(java.nio.charset.StandardCharsets.UTF_8)),"matchReason",r.getString(9)),
   a.tenantId(),order).orElse(null);
 }
}
