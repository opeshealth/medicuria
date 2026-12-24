package org.medicuria.operations.blood;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.medicuria.operations.api.FacilitySettingValues;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * Blood donors and collection (M15, V621). A blood bank technician (m15:intake) registers a donor with screening answers and haemoglobin,
 * records eligibility against the facility's donor limits (settings M15 donor_min_age_years, donor_max_age_years,
 * donor_min_haemoglobin_male_g_l, donor_min_haemoglobin_female_g_l; the limits applied are stamped on the row and checked by the database),
 * records the collected bag, or defers the donor with a reason. Reading needs m15:read. One transaction writes the row, its append-only
 * event and an outbox row with opaque ids only. One command id per intent: a retry returns the same donor.
 */
@Service
public final class BloodDonorStore {
 private static final String ROLE="medicuria_operations_runtime";
 public record NewDonor(UUID commandId,String name,String sex,int ageYears,String telephone,String screeningAnswers,BigDecimal haemoglobinGdl,String bagRef){}
 public record Step(UUID commandId,long expectedVersion,String action,String bagRef,String reason){}
 /** "Correct details" (V780): the changed fields only (null = unchanged), with a reason. */
 public record Correction(UUID commandId,long expectedVersion,String name,String telephone,String sex,Integer ageYears,BigDecimal haemoglobinGdl,String screeningAnswers,String reason){}
 public record DonorView(UUID donorId,String donorRef,String name,String sex,int ageYears,String telephone,String screeningAnswers,
  BigDecimal haemoglobinGdl,String status,String bagRef,String deferralReason,Integer minAgeYears,Integer maxAgeYears,BigDecimal minHaemoglobinGdl,
  long version,UUID registeredBy,Instant createdAt,Instant updatedAt,boolean bagInUnits){}
 private final JdbcTemplate jdbc;
 private final TransactionTemplate tx;
 private final JsonMapper json;
 public BloodDonorStore(JdbcTemplate jdbc,PlatformTransactionManager manager,JsonMapper json,@Value("${medicuria.ops.db-runtime-role}")String role){
  if(!ROLE.equals(role))throw new IllegalStateException("blood_non_owner_runtime_required");
  this.jdbc=jdbc;this.tx=new TransactionTemplate(manager);this.json=json;
 }
 /** One transaction bound to the caller's cell and facility (row-level security), refused under any other database role. */
 private <T> T scoped(OperationWorkflow.Actor a,Supplier<T> op){
  return Objects.requireNonNull(tx.execute(s->{
   String user=jdbc.queryForObject("SELECT current_user",String.class);
   if(!ROLE.equals(user))throw new WorkflowViolation("database_role_denied");
   jdbc.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,a.cell().toString());
   jdbc.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,a.facility().toString());
   return op.get();
  }));
 }
 private static final String COLS="donor_id,donor_ref,display_name,sex,age_years,telephone,screening_answers,haemoglobin_g_dl,status,bag_ref,deferral_reason,"
  +"min_age_years,max_age_years,min_haemoglobin_g_dl,version,registered_by,created_at,updated_at,"
  // The donor's bag is already a unit of the blood bank (received under its own number or with it as origin).
  +"(blood_donors.bag_ref IS NOT NULL AND EXISTS(SELECT 1 FROM medicuria_operations.blood_units u WHERE u.cell_id=blood_donors.cell_id AND u.facility_id=blood_donors.facility_id"
  +" AND (u.unit_ref=blood_donors.bag_ref OR u.origin_ref=blood_donors.bag_ref))) AS bag_in_units";
 private static DonorView row(ResultSet rs,int n)throws SQLException{
  return new DonorView(rs.getObject("donor_id",UUID.class),rs.getString("donor_ref"),rs.getString("display_name"),rs.getString("sex"),rs.getInt("age_years"),
   rs.getString("telephone"),rs.getString("screening_answers"),rs.getBigDecimal("haemoglobin_g_dl"),rs.getString("status"),rs.getString("bag_ref"),
   rs.getString("deferral_reason"),(Integer)rs.getObject("min_age_years"),(Integer)rs.getObject("max_age_years"),rs.getBigDecimal("min_haemoglobin_g_dl"),
   rs.getLong("version"),rs.getObject("registered_by",UUID.class),rs.getTimestamp("created_at").toInstant(),rs.getTimestamp("updated_at").toInstant(),
   rs.getBoolean("bag_in_units"));
 }
 private DonorView one(OperationWorkflow.Actor a,UUID id){
  var l=jdbc.query("SELECT "+COLS+" FROM medicuria_operations.blood_donors WHERE cell_id=? AND facility_id=? AND donor_id=?",BloodDonorStore::row,a.cell(),a.facility(),id);
  if(l.isEmpty())throw new WorkflowViolation("not_found");
  return corrected(a,l).getFirst();
 }
 /** The latest correction of each field (V780, append-only) over the recorded values. One read for the whole page. */
 private List<DonorView> corrected(OperationWorkflow.Actor a,List<DonorView> l){
  if(l.isEmpty())return l;
  Map<UUID,Map<String,String>> fix=new HashMap<>();
  jdbc.query("SELECT DISTINCT ON (donor_id,field) donor_id,field,new_value FROM medicuria_operations.blood_donor_corrections WHERE cell_id=? AND facility_id=? "
   +"AND donor_id = ANY(?::uuid[]) ORDER BY donor_id,field,donor_version DESC",rs->{fix.computeIfAbsent(rs.getObject(1,UUID.class),k->new HashMap<>()).put(rs.getString(2),rs.getString(3));},
   a.cell(),a.facility(),l.stream().map(d->d.donorId().toString()).toArray(String[]::new));
  if(fix.isEmpty())return l;
  return l.stream().map(d->{var f=fix.get(d.donorId());if(f==null)return d;
   return new DonorView(d.donorId(),d.donorRef(),f.getOrDefault("NAME",d.name()),f.getOrDefault("SEX",d.sex()),f.containsKey("AGE")?Integer.parseInt(f.get("AGE")):d.ageYears(),
    f.containsKey("TELEPHONE")?f.get("TELEPHONE"):d.telephone(),f.getOrDefault("SCREENING_ANSWERS",d.screeningAnswers()),
    f.containsKey("HAEMOGLOBIN")?new BigDecimal(f.get("HAEMOGLOBIN")):d.haemoglobinGdl(),d.status(),d.bagRef(),d.deferralReason(),d.minAgeYears(),d.maxAgeYears(),
    d.minHaemoglobinGdl(),d.version(),d.registeredBy(),d.createdAt(),d.updatedAt(),d.bagInUnits());}).toList();
 }
 /** The append-only event of a step and its outbox row, in the transaction that changes the donor. */
 private void event(OperationWorkflow.Actor a,UUID id,long version,String action,UUID cmd){
  UUID evt=UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_operations.blood_donor_events(event_id,cell_id,facility_id,donor_id,donor_version,action,actor_id,command_id) VALUES(?,?,?,?,?,?,?,?)",
   evt,a.cell(),a.facility(),id,version,action,a.actor(),cmd);
  // Opaque ids and fixed codes only: no donor name, telephone or screening answers.
  String payload=json.writeValueAsString(Map.of("donorId",id.toString(),"module","M15","version",version,"action",action));
  jdbc.update("INSERT INTO medicuria_operations.blood_donor_outbox(event_id,cell_id,facility_id,event_type,payload) VALUES(?,?,?,?,?::jsonb)",
   evt,a.cell(),a.facility(),"BLOOD_DONOR_"+action,payload);
 }
 private static String text(String v,int min,int max){
  String s=v==null?"":v.strip();
  if(s.length()<min||s.length()>max||s.chars().anyMatch(c->c<32&&c!='\n'))throw new WorkflowViolation("invalid_blood_donor");
  return s;
 }

 /** Registers a donor with the screening answers and the haemoglobin. Needs m15:intake. Records only: whether they may give is decided by {@link #step}. */
 public DonorView register(OperationWorkflow.Actor a,NewDonor r){
  a.require("m15:intake");
  if(r==null||r.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  String name=text(r.name(),2,160),answers=text(r.screeningAnswers(),2,2000);
  String sex=r.sex()==null?"":r.sex().strip().toUpperCase(Locale.ROOT);
  if(!Set.of("MALE","FEMALE").contains(sex))throw new WorkflowViolation("invalid_blood_donor");
  if(r.ageYears()<1||r.ageYears()>120)throw new WorkflowViolation("invalid_blood_donor");
  String tel=r.telephone()==null||r.telephone().isBlank()?null:r.telephone().strip();
  if(tel!=null&&!tel.matches("[+0-9 ()-]{6,32}"))throw new WorkflowViolation("invalid_blood_donor");
  String bag0=r.bagRef()==null||r.bagRef().isBlank()?null:r.bagRef().strip();
  if(bag0!=null&&!bag0.matches("[A-Za-z0-9_.:/-]{2,40}"))throw new WorkflowViolation("invalid_blood_donor");
  BigDecimal hb=r.haemoglobinGdl();
  if(hb==null||hb.signum()<0||hb.compareTo(BigDecimal.valueOf(30))>0)throw new WorkflowViolation("invalid_blood_donor");
  return scoped(a,()->{
   var prior=jdbc.query("SELECT "+COLS+" FROM medicuria_operations.blood_donors WHERE cell_id=? AND facility_id=? AND registered_by=? AND command_id=?",
    BloodDonorStore::row,a.cell(),a.facility(),a.actor(),r.commandId());
   if(!prior.isEmpty())return prior.getFirst();
   if(bag0!=null&&!jdbc.queryForList("SELECT 1 FROM medicuria_operations.blood_donors WHERE cell_id=? AND facility_id=? AND bag_ref=?",a.cell(),a.facility(),bag0).isEmpty())
    throw new WorkflowViolation("bag_ref_taken");
   UUID id=UUID.randomUUID();
   String ref="DON-"+id.toString().substring(0,8).toUpperCase(Locale.ROOT);
   jdbc.update("INSERT INTO medicuria_operations.blood_donors(donor_id,cell_id,facility_id,donor_ref,display_name,sex,age_years,telephone,screening_answers,"
    +"haemoglobin_g_dl,bag_ref,registered_by,command_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),ref,name,sex,r.ageYears(),tel,answers,hb.setScale(1,java.math.RoundingMode.HALF_UP),bag0,a.actor(),r.commandId());
   event(a,id,1,"REGISTERED",r.commandId());
   return one(a,id);
  });
 }

 public List<DonorView> list(OperationWorkflow.Actor a,String status,int limit){return list(a,status,limit,false);}
 /** awaitingIntake: only collected bags that the blood bank has not received as a unit yet, oldest first (the intake page's incoming work). */
 public List<DonorView> list(OperationWorkflow.Actor a,String status,int limit,boolean awaitingIntake){return list(a,status,limit,awaitingIntake,0);}
 /** The same list read from a later page (offset), so callers can read every donor instead of the first page only. */
 public List<DonorView> list(OperationWorkflow.Actor a,String status,int limit,boolean awaitingIntake,int offset){
  a.require("m15:read");
  if(limit<1||limit>200)throw new WorkflowViolation("invalid_limit");
  if(offset<0)throw new WorkflowViolation("invalid_limit");
  if(status!=null&&!Set.of("REGISTERED","ELIGIBLE","COLLECTED","DEFERRED").contains(status))throw new WorkflowViolation("invalid_blood_donor");
  return scoped(a,()->corrected(a,jdbc.query("SELECT "+COLS+" FROM medicuria_operations.blood_donors WHERE cell_id=? AND facility_id=? AND (?::text IS NULL OR status=?::text)"
   +(awaitingIntake?" AND status='COLLECTED' AND NOT EXISTS(SELECT 1 FROM medicuria_operations.blood_units u WHERE u.cell_id=blood_donors.cell_id AND u.facility_id=blood_donors.facility_id"
    +" AND (u.unit_ref=blood_donors.bag_ref OR u.origin_ref=blood_donors.bag_ref)) ORDER BY created_at,donor_id LIMIT ? OFFSET ?"
    :" ORDER BY created_at DESC,donor_id DESC LIMIT ? OFFSET ?"),BloodDonorStore::row,a.cell(),a.facility(),status,status,limit,offset)));
 }

 /** ELIGIBLE (inside the facility limits, else refused with donor_not_eligible), COLLECT (needs a bag number) or DEFER (needs a reason). */
 public DonorView step(OperationWorkflow.Actor a,UUID id,Step s){
  a.require("m15:intake");
  if(s==null||s.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  String act=s.action()==null?"":s.action().strip().toUpperCase(Locale.ROOT);
  String to=switch(act){case "ELIGIBLE"->"ELIGIBLE";case "COLLECT"->"COLLECTED";case "DEFER"->"DEFERRED";default->throw new WorkflowViolation("invalid_blood_donor");};
  return scoped(a,()->{
   var replay=jdbc.queryForList("SELECT donor_version FROM medicuria_operations.blood_donor_events WHERE cell_id=? AND facility_id=? AND donor_id=? AND actor_id=? AND command_id=?",
    a.cell(),a.facility(),id,a.actor(),s.commandId());
   if(!replay.isEmpty())return one(a,id);
   var cur=jdbc.query("SELECT "+COLS+" FROM medicuria_operations.blood_donors WHERE cell_id=? AND facility_id=? AND donor_id=? FOR UPDATE",
    BloodDonorStore::row,a.cell(),a.facility(),id);
   if(cur.isEmpty())throw new WorkflowViolation("not_found");
   DonorView d=corrected(a,cur).getFirst();
   if(d.version()!=s.expectedVersion())throw new WorkflowViolation("stale_version");
   boolean ok=("REGISTERED".equals(d.status())&&Set.of("ELIGIBLE","DEFERRED").contains(to))||("ELIGIBLE".equals(d.status())&&Set.of("COLLECTED","DEFERRED").contains(to));
   if(!ok)throw new WorkflowViolation("invalid_state_transition");
   long v=d.version()+1;
   switch(to){
    // The limits used are stamped on the row, so the decision can still be explained after the hospital changes its settings.
    case "ELIGIBLE"->{
     long minAge=FacilitySettingValues.number(jdbc,a.cell(),a.facility(),"M15","donor_min_age_years");
     long maxAge=FacilitySettingValues.number(jdbc,a.cell(),a.facility(),"M15","donor_max_age_years");
     long minHbGl=FacilitySettingValues.number(jdbc,a.cell(),a.facility(),"M15","MALE".equals(d.sex())?"donor_min_haemoglobin_male_g_l":"donor_min_haemoglobin_female_g_l");
     BigDecimal minHb=BigDecimal.valueOf(minHbGl).movePointLeft(1);
     if(d.ageYears()<minAge||d.ageYears()>maxAge||d.haemoglobinGdl().compareTo(minHb)<0)throw new WorkflowViolation("donor_not_eligible");
     jdbc.update("UPDATE medicuria_operations.blood_donors SET status='ELIGIBLE',version=?,min_age_years=?,max_age_years=?,min_haemoglobin_g_dl=?"
      +" WHERE cell_id=? AND facility_id=? AND donor_id=?",v,(int)minAge,(int)maxAge,minHb,a.cell(),a.facility(),id);
    }
    case "COLLECTED"->{
     // The bag number given now, or the one written at registration.
     String bag=s.bagRef()!=null&&!s.bagRef().isBlank()?s.bagRef().strip():d.bagRef()==null?"":d.bagRef();
     if(!bag.matches("[A-Za-z0-9_.:/-]{2,40}"))throw new WorkflowViolation("invalid_blood_donor");
     if(!bag.equals(d.bagRef())&&!jdbc.queryForList("SELECT 1 FROM medicuria_operations.blood_donors WHERE cell_id=? AND facility_id=? AND bag_ref=?",a.cell(),a.facility(),bag).isEmpty())
      throw new WorkflowViolation("bag_ref_taken");
     jdbc.update("UPDATE medicuria_operations.blood_donors SET status='COLLECTED',version=?,bag_ref=? WHERE cell_id=? AND facility_id=? AND donor_id=?",
      v,bag,a.cell(),a.facility(),id);
    }
    default->{
     String why=text(s.reason(),3,500);
     jdbc.update("UPDATE medicuria_operations.blood_donors SET status='DEFERRED',version=?,deferral_reason=? WHERE cell_id=? AND facility_id=? AND donor_id=?",
      v,why,a.cell(),a.facility(),id);
    }
   }
   event(a,id,v,to,s.commandId());
   return one(a,id);
  });
 }
 /**
  * Correct details (V780): each changed field is an append-only correction row with its previous and new value and the reason; the donor
  * row moves its version by one, status unchanged. Clinical fields only while REGISTERED (before the limits were applied). m15:intake.
  * One command id per intent: a retry returns the donor as corrected.
  */
 public DonorView correct(OperationWorkflow.Actor a,UUID id,Correction c){
  a.require("m15:intake");
  if(c==null||c.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  String why=text(c.reason(),3,500);
  return scoped(a,()->{
   var replay=jdbc.queryForList("SELECT 1 FROM medicuria_operations.blood_donor_corrections WHERE cell_id=? AND facility_id=? AND donor_id=? AND actor_id=? AND command_id=?",
    a.cell(),a.facility(),id,a.actor(),c.commandId());
   if(!replay.isEmpty())return one(a,id);
   var cur=jdbc.query("SELECT "+COLS+" FROM medicuria_operations.blood_donors WHERE cell_id=? AND facility_id=? AND donor_id=? FOR UPDATE",
    BloodDonorStore::row,a.cell(),a.facility(),id);
   if(cur.isEmpty())throw new WorkflowViolation("not_found");
   DonorView d=corrected(a,cur).getFirst();
   if(d.version()!=c.expectedVersion())throw new WorkflowViolation("stale_version");
   Map<String,String[]> changes=new LinkedHashMap<>();
   if(c.name()!=null){String v=text(c.name(),2,160);if(!v.equals(d.name()))changes.put("NAME",new String[]{d.name(),v});}
   if(c.telephone()!=null){String v=c.telephone().isBlank()?null:c.telephone().strip();
    if(v!=null&&!v.matches("[+0-9 ()-]{6,32}"))throw new WorkflowViolation("invalid_blood_donor");
    if(!Objects.equals(v,d.telephone()))changes.put("TELEPHONE",new String[]{d.telephone(),v});}
   boolean clinical=false;
   if(c.sex()!=null){String v=c.sex().strip().toUpperCase(Locale.ROOT);if(!Set.of("MALE","FEMALE").contains(v))throw new WorkflowViolation("invalid_blood_donor");
    if(!v.equals(d.sex())){changes.put("SEX",new String[]{d.sex(),v});clinical=true;}}
   if(c.ageYears()!=null){if(c.ageYears()<1||c.ageYears()>120)throw new WorkflowViolation("invalid_blood_donor");
    if(c.ageYears()!=d.ageYears()){changes.put("AGE",new String[]{String.valueOf(d.ageYears()),String.valueOf(c.ageYears())});clinical=true;}}
   if(c.haemoglobinGdl()!=null){BigDecimal hb=c.haemoglobinGdl().setScale(1,java.math.RoundingMode.HALF_UP);
    if(hb.signum()<0||hb.compareTo(BigDecimal.valueOf(30))>0)throw new WorkflowViolation("invalid_blood_donor");
    if(hb.compareTo(d.haemoglobinGdl())!=0){changes.put("HAEMOGLOBIN",new String[]{d.haemoglobinGdl().toPlainString(),hb.toPlainString()});clinical=true;}}
   if(c.screeningAnswers()!=null){String v=text(c.screeningAnswers(),2,2000);if(!v.equals(d.screeningAnswers())){changes.put("SCREENING_ANSWERS",new String[]{d.screeningAnswers(),v});clinical=true;}}
   if(changes.isEmpty())throw new WorkflowViolation("nothing_to_correct");
   if(clinical&&!"REGISTERED".equals(d.status()))throw new WorkflowViolation("donor_correction_after_eligibility");
   long v=d.version()+1;
   for(var e:changes.entrySet())
    jdbc.update("INSERT INTO medicuria_operations.blood_donor_corrections(correction_id,cell_id,facility_id,donor_id,donor_version,field,previous_value,new_value,reason,actor_id,command_id) "
     +"VALUES(?,?,?,?,?,?,?,?,?,?,?)",UUID.randomUUID(),a.cell(),a.facility(),id,v,e.getKey(),e.getValue()[0],e.getValue()[1],why,a.actor(),c.commandId());
   jdbc.update("UPDATE medicuria_operations.blood_donors SET version=? WHERE cell_id=? AND facility_id=? AND donor_id=?",v,a.cell(),a.facility(),id);
   event(a,id,v,"CORRECTED",c.commandId());
   return one(a,id);
  });
 }
}
