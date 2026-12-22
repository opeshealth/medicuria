package org.medicuria.medication;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.*;

/**
 * The prescriber reads the patient's recorded allergies, in words, before signing a prescription (V1211). The medicine is not compared with the
 * allergies: the hospital's medicine list carries names, not active ingredients, so a comparison would miss allergies without saying so. Until
 * ingredients are recorded, the person reads the list and says so, and what they read is kept on the order version.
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
 static boolean required(Connection c,TrustedAccessContext a,List<Allergy> list) throws SQLException {
  return !list.isEmpty()&&WorkflowRules.on(c,a,WorkflowRule.PRESCRIPTION_ALLERGIES_READ_BEFORE_SIGNING);
 }
 /** Under the patient lock, before anything is written. */
 static void enforce(boolean required,List<Allergy> list,String readDigest){
  if(readDigest!=null&&!readDigest.equals(digest(list)))throw new SafetyRefused(CHANGED);
  if(required&&readDigest==null)throw new SafetyRefused(NOT_ACKNOWLEDGED);
 }
 /** One row for each signed version of an order whose patient has a recorded allergy, also when the hospital does not ask for the confirmation. The database stamps the setting itself. */
 static void record(Connection c,TrustedAccessContext a,UUID command,UUID order,int version,UUID patient,List<Allergy> list,boolean confirmed,Instant now,String auth) throws SQLException {
  if(list.isEmpty())return;
  SafetySql.exec(c,"INSERT INTO medication_allergy_readings (tenant_id,facility_id,reading_id,command_id,order_id,order_version,patient_id,allergies,confirmed,read_by,read_at,authorization_ref) VALUES (?,?,?,?,?,?,?,?::jsonb,?,?,?,?)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),command,order,version,patient,SafetyJson.render(json(list)),confirmed,a.actorId(),now,auth);
 }
 /** The latest signing of this order, or null when none was recorded (no allergy then, or signed before this record existed). */
 static Map<String,Object> latest(Connection c,TrustedAccessContext a,UUID order) throws SQLException {
  return SafetySql.one(c,"SELECT order_version,allergies::text,confirmed,confirmation_required,read_by,read_at FROM medication_allergy_readings WHERE tenant_id=? AND order_id=? ORDER BY order_version DESC LIMIT 1",
   r->MedicationSupport.map("orderVersion",(long)r.getInt(1),"allergies",SafetyJson.parse(r.getString(2).getBytes(java.nio.charset.StandardCharsets.UTF_8)),"confirmed",r.getBoolean(3),"confirmationRequired",r.getBoolean(4),"readBy",r.getObject(5,UUID.class).toString(),"readAt",r.getTimestamp(6).toInstant().toString()),
   a.tenantId(),order).orElse(null);
 }
}
