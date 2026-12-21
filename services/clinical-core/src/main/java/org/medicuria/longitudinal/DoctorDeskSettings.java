package org.medicuria.longitudinal;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.safety.ContentJson;
import org.medicuria.safety.SafetyAudit;
import org.medicuria.safety.SafetySql;
import org.medicuria.security.TrustedAccessContext;

/**
 * Hospital settings of the doctor's Orders and Results pages (V1173/R1173, registers/facility-settings.d/doctor-desk.json): where the extra order buttons and the
 * extra result lists open, the answers to "What did you do?", and the M37 role each department is reached by. Append-only versions with author, time and
 * reason; without a row the defaults apply, which follow the drawing (2-doctor.html). Every change writes its audit row in the same transaction.
 */
final class DoctorDeskSettings {
 private DoctorDeskSettings(){}
 static final String CHANGE="clinical:workflow_rules",OPERATION="doctor_desk.settings.change";
 static final Set<String> PLACES=Set.of("OTHER_SCREENS","PAGE_HEAD"),LISTS=Set.of("OTHER_SCREENS","TABS");
 private static final Pattern CODE=Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$");
 private static final int MAX_ACTIONS=30,MAX_WORDS=60;
 /** The five answers the drawing offers (DOES). */
 private static final String ACTIONS="""
  PATIENT_INFORMED|Patient informed|Patient informé
  TREATMENT_STARTED|Treatment started|Traitement commencé
  PATIENT_ADMITTED|Patient admitted|Patient hospitalisé
  REPEAT_ORDERED|Repeat test ordered|Nouveau test demandé
  HANDED_OVER|Handed to another doctor|Confié à un autre médecin""".stripIndent();
 record Values(String orderButtons,String resultLists,String reviewActions,String laboratoryRole,String imagingRole,String pharmacyRole,String bloodBankRole,long version){}
 static final Values DEFAULTS=new Values("OTHER_SCREENS","OTHER_SCREENS",ACTIONS,"LABORATORY","IMAGING","PHARMACY","BLOOD_BANK",0L);
 /** The members a change may carry; one that is absent keeps its value in force. */
 static final Set<String> MEMBERS=Set.of("orderButtons","resultLists","reviewActions","laboratoryRole","imagingRole","pharmacyRole","bloodBankRole");
 record Outcome(boolean replayed,long version){}
 private static final String COLS="SELECT order_buttons,result_lists,review_actions,laboratory_role,imaging_role,pharmacy_role,blood_bank_role,version,changed_at,changed_by,reason_code FROM doctor_desk_settings WHERE tenant_id=? AND facility_id=?";
 private static Values values(ResultSet r)throws SQLException{
  return new Values(r.getString(1),r.getString(2),r.getString(3),r.getString(4),r.getString(5),r.getString(6),r.getString(7),r.getLong(8));
 }
 /** The values in force, inside the caller's transaction. */
 static Values inForce(Connection c,TrustedAccessContext a)throws SQLException{
  return SafetySql.one(c,COLS+" ORDER BY version DESC LIMIT 1",DoctorDeskSettings::values,a.tenantId(),a.facilityId()).orElse(DEFAULTS);
 }
 /** The answers in force as {code,en,fr}, in the hospital's order. */
 static List<Map<String,Object>> actions(Values v){
  List<Map<String,Object>> out=new ArrayList<>();
  for(String line:v.reviewActions().split("\n")){
   String[] p=line.strip().split("\\|",-1);
   if(p.length==3){Map<String,Object> m=new LinkedHashMap<>();m.put("code",p[0]);m.put("en",p[1]);m.put("fr",p[2]);out.add(m);}
  }
  return out;
 }
 static boolean knows(Values v,String code){return code!=null&&actions(v).stream().anyMatch(m->code.equals(m.get("code")));}

 static Map<String,Object> view(Connection c,TrustedAccessContext a)throws SQLException{
  Values v=inForce(c,a);
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("orderButtons",v.orderButtons());m.put("resultLists",v.resultLists());m.put("reviewActions",actions(v));
  m.put("laboratoryRole",v.laboratoryRole());m.put("imagingRole",v.imagingRole());m.put("pharmacyRole",v.pharmacyRole());m.put("bloodBankRole",v.bloodBankRole());
  m.put("version",v.version());m.put("changedAt",null);m.put("changedBy",null);m.put("reasonCode",null);
  SafetySql.one(c,COLS+" AND version=?",r->{
   m.put("changedAt",r.getTimestamp(9).toInstant().toString());m.put("changedBy",r.getObject(10,UUID.class).toString());m.put("reasonCode",r.getString(11));return true;
  },a.tenantId(),a.facilityId(),v.version());
  return m;
 }

 private static String text(Map<String,Object> b,String k,String now){
  if(!b.containsKey(k))return now;
  if(!(b.get(k) instanceof String s))throw new DoctorDeskRefused("invalid_settings");
  return s.strip();
 }
 private static String words(Object v){
  if(!(v instanceof String s)||s.isBlank()||s.strip().length()>MAX_WORDS||s.contains("|")||s.chars().anyMatch(ch->ch<0x20||ch==0x7f))throw new DoctorDeskRefused("invalid_settings");
  return s.strip();
 }
 /** [{code,en,fr}] of the settings form as stored lines; codes once each. */
 private static String lines(Object raw){
  List<Map<String,Object>> rows;
  try{rows=ContentJson.objects(raw);}catch(IllegalArgumentException e){throw new DoctorDeskRefused("invalid_settings");}
  if(rows.isEmpty()||rows.size()>MAX_ACTIONS)throw new DoctorDeskRefused("invalid_settings");
  Set<String> codes=new HashSet<>();var out=new StringJoiner("\n");
  for(var r:rows){
   if(!r.keySet().equals(Set.of("code","en","fr"))||!(r.get("code") instanceof String code)||!CODE.matcher(code).matches()||!codes.add(code))throw new DoctorDeskRefused("invalid_settings");
   out.add(code+"|"+words(r.get("en"))+"|"+words(r.get("fr")));
  }
  return out.toString();
 }
 /** A new version. Same command and same result = replay; another content = command_id_reused; a version changed meanwhile = version_conflict. */
 static Outcome change(Connection c,TrustedAccessContext a,UUID command,long seen,Map<String,Object> body,String reasonCode,Instant now)throws SQLException{
  if(!a.capabilities().contains(CHANGE))throw new DoctorDeskRefused("permission_denied");
  if(seen<0||reasonCode==null||!CODE.matcher(reasonCode).matches())throw new DoctorDeskRefused("invalid_settings");
  // one writer per facility at a time, so versions stay gap-free
  SafetySql.one(c,"SELECT pg_advisory_xact_lock(hashtextextended(?,0))::text",r->1,"doctor-desk-settings|"+a.tenantId()+"|"+a.facilityId());
  Optional<Object[]> prior=SafetySql.one(c,COLS+" AND command_id=?",r->new Object[]{values(r),r.getObject(10,UUID.class),r.getString(11)},a.tenantId(),a.facilityId(),command);
  // A replay is compared against the version it was made on, not against what is in force now.
  Values base=prior.isEmpty()?inForce(c,a):seen==0?DEFAULTS:SafetySql.one(c,COLS+" AND version=?",DoctorDeskSettings::values,a.tenantId(),a.facilityId(),seen).orElse(DEFAULTS);
  Values next=new Values(text(body,"orderButtons",base.orderButtons()),text(body,"resultLists",base.resultLists()),
   body.containsKey("reviewActions")?lines(body.get("reviewActions")):base.reviewActions(),text(body,"laboratoryRole",base.laboratoryRole()),
   text(body,"imagingRole",base.imagingRole()),text(body,"pharmacyRole",base.pharmacyRole()),text(body,"bloodBankRole",base.bloodBankRole()),seen+1);
  if(!PLACES.contains(next.orderButtons())||!LISTS.contains(next.resultLists())||next.reviewActions().length()>4000
   ||!List.of(next.laboratoryRole(),next.imagingRole(),next.pharmacyRole(),next.bloodBankRole()).stream().allMatch(r->CODE.matcher(r).matches()))throw new DoctorDeskRefused("invalid_settings");
  if(prior.isPresent()){
   Object[] p=prior.get();
   if(!next.equals(p[0])||!a.actorId().equals(p[1])||!reasonCode.equals(p[2]))throw new DoctorDeskRefused("command_id_reused");
   return new Outcome(true,next.version());
  }
  if(base.version()!=seen)throw new DoctorDeskRefused("version_conflict");
  SafetySql.exec(c,"INSERT INTO doctor_desk_settings(tenant_id,facility_id,version,command_id,order_buttons,result_lists,review_actions,laboratory_role,imaging_role,pharmacy_role,blood_bank_role,reason_code,changed_by,changed_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
   a.tenantId(),a.facilityId(),next.version(),command,next.orderButtons(),next.resultLists(),next.reviewActions(),next.laboratoryRole(),next.imagingRole(),next.pharmacyRole(),next.bloodBankRole(),reasonCode,a.actorId(),now);
  SafetyAudit.record(c,a,null,"M05",OPERATION,command,"capability:"+CHANGE,"OK",null);
  return new Outcome(false,next.version());
 }
}
