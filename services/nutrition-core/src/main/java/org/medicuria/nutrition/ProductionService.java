package org.medicuria.nutrition;

import static org.medicuria.nutrition.Db.m;

import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.nutrition.Db.Reply;
import org.medicuria.nutrition.domain.Domain;
import org.medicuria.nutrition.domain.Domain.*;

/** M26-S03 meal production planning, controlled substitutions and dispatch approval. */
@Service
public class ProductionService {
 private final Db db;
 private final Safety safety;
 public ProductionService(Db db,Safety safety){this.db=db;this.safety=safety;}

 public record BatchRequest(String wardCode,LocalDate mealDate,String mealType,Instant cutoffAt){}
 public record Transition(long expectedVersion){}
 public record SubstitutionRequest(UUID mealServiceId,String originalItemCode,String substituteItemCode,
   List<String> substituteAllergens,String reasonCode){}
 public record Decision(long expectedVersion,boolean approve,String note){}

 private Map<String,Object> batchLock(UUID id,long expected){
  List<Map<String,Object>> r=db.rows("SELECT * FROM medicuria_nutrition.production_batches WHERE id=? FOR UPDATE",id);
  if(r.isEmpty())throw new Violation("not_found");
  if(((Number)r.getFirst().get("version")).longValue()!=expected)throw new Violation("stale_version");
  return r.getFirst();
 }
 private static String joinCodes(List<String> c){return String.join(",",c);}

 /**
  * Plans the meals of one ward for one mealtime. A patient whose diet, allergies or fasting do not allow a meal gets none and is listed as an exception
  * with the reasons. One plan for each ward, day and mealtime.
  */
 public Reply create(Actor a,UUID cmd,BatchRequest r){
  a.require(Perm.PLAN_MANAGE);
  return db.command(a,cmd,"BATCH_CREATE",r,()->{
   if(r==null||r.wardCode()==null||!r.wardCode().matches("[A-Z0-9_-]{1,32}")||r.mealDate()==null||r.cutoffAt()==null)
    throw new Violation("invalid_batch");
   MealType mt=Domain.parse(MealType.class,r.mealType(),"meal_type");
   if(!r.cutoffAt().isAfter(db.clock.instant()))throw new Violation("cutoff_passed");
   if(!db.rows("SELECT 1 FROM medicuria_nutrition.production_batches WHERE ward_code=? AND meal_date=? AND meal_type=? AND status<>'CANCELLED'",
     r.wardCode(),java.sql.Date.valueOf(r.mealDate()),mt.name()).isEmpty())throw new Violation("batch_already_planned");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_nutrition.production_batches(id,cell_id,facility_id,ward_code,meal_date,meal_type,status,cutoff_at,planned_by,version) "+
    "VALUES (?,?,?,?,?,?,'DRAFT',?,?,1)",id,a.cell(),a.facility(),r.wardCode(),java.sql.Date.valueOf(r.mealDate()),mt.name(),
    OrderService.Timestamp(r.cutoffAt()),a.id());
   List<Map<String,Object>> exceptions=planMeals(a,cmd,id,r.wardCode(),r.mealDate(),mt);
   refreshPortions(id,exceptions);
   db.audit(a,cmd,"BATCH",id,"CREATE",null,"DRAFT",1,m("ward",r.wardCode(),"mealType",mt.name(),"exceptions",exceptions.size()));
   return new Reply(201,detail(id));
  });
 }

 /**
  * Adds a meal for each patient now in the ward who has none for this mealtime. The patients whose diet, allergies or fasting do not allow a meal are
  * returned with the reasons.
  */
 private List<Map<String,Object>> planMeals(Actor a,UUID cmd,UUID batch,String ward,LocalDate date,MealType mt){
  List<Map<String,Object>> exceptions=new ArrayList<>();
  for(Map<String,Object> p:db.rows("SELECT pc.patient_ref FROM medicuria_nutrition.patient_context pc WHERE pc.ward_code=? AND pc.admitted AND NOT EXISTS("+
    "SELECT 1 FROM medicuria_nutrition.meal_services ms WHERE ms.patient_ref=pc.patient_ref AND ms.meal_date=? AND ms.meal_type=? AND ms.status<>'CANCELLED') "+
    "ORDER BY pc.bed_code,pc.patient_ref FOR SHARE OF pc",ward,java.sql.Date.valueOf(date),mt.name())){
   UUID patient=(UUID)p.get("patientRef");
   List<Map<String,Object>> o=db.rows("SELECT * FROM medicuria_nutrition.dietary_orders WHERE patient_ref=? AND status='APPROVED'",patient);
   UUID orderId=o.isEmpty()?null:(UUID)o.getFirst().get("id");
   List<String> block=safety.check(a,patient,orderId,null,date,mt,false);
   if(!block.isEmpty()){exceptions.add(m("patientRef",patient.toString(),"codes",block));continue;}
   UUID mid=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_nutrition.meal_services(id,cell_id,facility_id,batch_id,patient_ref,order_id,ward_code,bed_code,meal_date,"+
    "meal_type,diet_category,texture,status,version) SELECT ?,?,?,?,?,?,pc.ward_code,pc.bed_code,?,?,o.diet_category,o.texture,'PLANNED',1 "+
    "FROM medicuria_nutrition.patient_context pc,medicuria_nutrition.dietary_orders o WHERE pc.patient_ref=? AND o.id=?",
    mid,a.cell(),a.facility(),batch,patient,orderId,java.sql.Date.valueOf(date),mt.name(),patient,orderId);
   db.audit(a,cmd,"MEAL",mid,"PLAN",null,"PLANNED",1,m("batchId",batch.toString()));
  }
  return exceptions;
 }

 /**
  * Adds the patients who came to the ward, or whose diet was approved, after the plan was made. Allowed until the meals are cooked, also after the
  * closing time: a late patient still has to eat.
  */
 public Reply refresh(Actor a,UUID cmd,UUID id,Transition t){
  a.require(Perm.PLAN_MANAGE);
  return db.command(a,cmd,"BATCH_REFRESH|"+id,t,()->{
   Map<String,Object> b=batchLock(id,t.expectedVersion());
   if(!List.of("DRAFT","RELEASED").contains(b.get("status")))throw new Violation("invalid_transition");
   List<Map<String,Object>> now=planMeals(a,cmd,id,(String)b.get("wardCode"),LocalDate.parse((String)b.get("mealDate")),MealType.valueOf((String)b.get("mealType")));
   // Only a stopped meal keeps its earlier reason: a patient without a meal was just checked again.
   Set<String> held=new HashSet<>();
   for(Map<String,Object> h:db.rows("SELECT patient_ref FROM medicuria_nutrition.meal_services WHERE batch_id=? AND status='HELD'",id))held.add(h.get("patientRef").toString());
   for(Map<String,Object> x:existingExceptions(b))if(held.contains(String.valueOf(x.get("patientRef"))))now.add(x);
   refreshPortions(id,now);
   db.jdbc.update("UPDATE medicuria_nutrition.production_batches SET version=version+1,updated_at=clock_timestamp() WHERE id=?",id);
   db.audit(a,cmd,"BATCH",id,"REFRESH",(String)b.get("status"),(String)b.get("status"),t.expectedVersion()+1,m("exceptions",now.size()));
   return new Reply(200,detail(id));
  });
 }

 /** Counts again how many portions of each diet and texture to cook; stopped and cancelled meals are left out. */
 private void refreshPortions(UUID batch,List<Map<String,Object>> exceptions){
  List<String[]> live=db.jdbc.query("SELECT diet_category,texture FROM medicuria_nutrition.meal_services WHERE batch_id=? AND status NOT IN ('HELD','CANCELLED')",
   (rs,n)->new String[]{rs.getString(1),rs.getString(2)},batch);
  db.jdbc.update("UPDATE medicuria_nutrition.production_batches SET portions=?::jsonb,exceptions=?::jsonb,updated_at=clock_timestamp() WHERE id=?",
   db.encode(Domain.portions(live)),db.encode(exceptions),batch);
 }

 /** Re-evaluates every non-held line under the CURRENT clinical facts; unsafe lines are held, never shipped. */
 private int reevaluate(Actor a,UUID cmd,UUID batch,List<String> statuses,List<Map<String,Object>> exceptions){
  int live=0;
  String in="'"+String.join("','",statuses)+"'";
  // lock order ORDER -> MEAL (shared with revoke/supersede): take the share locks first, sorted
  db.rows("SELECT o.id FROM medicuria_nutrition.dietary_orders o WHERE o.id IN (SELECT order_id FROM medicuria_nutrition.meal_services "+
   "WHERE batch_id=?) ORDER BY o.id FOR SHARE",batch);
  for(Map<String,Object> meal:db.rows("SELECT * FROM medicuria_nutrition.meal_services WHERE batch_id=? AND status IN ("+in+") ORDER BY bed_code,id FOR UPDATE",batch)){
   List<String> block=safety.forMeal(a,meal);
   if(block.isEmpty()){live++;continue;}
   UUID mid=(UUID)meal.get("id");long v=((Number)meal.get("version")).longValue()+1;
   db.jdbc.update("UPDATE medicuria_nutrition.meal_services SET status='HELD',hold_reason=?,version=version+1,updated_at=clock_timestamp() WHERE id=?",
    block.getFirst(),mid);
   db.audit(a,cmd,"MEAL",mid,"HOLD",(String)meal.get("status"),"HELD",v,m("codes",joinCodes(block)));
   exceptions.add(m("patientRef",meal.get("patientRef").toString(),"codes",block));
  }
  return live;
 }
 @SuppressWarnings("unchecked")
 private List<Map<String,Object>> existingExceptions(Map<String,Object> b){
  return new ArrayList<>((List<Map<String,Object>>)b.get("exceptions"));
 }

 /**
  * Common part of a step: every meal is checked again for safety and an unsafe one is stopped. A plan with no meal left cannot go on. The caller writes
  * the plan's own status.
  */
 private Reply advance(Actor a,UUID cmd,UUID id,Transition t,BatchStatus target,String action,List<String> lineStatuses,String lineTarget){
  Map<String,Object> b=batchLock(id,t.expectedVersion());
  BatchStatus from=BatchStatus.valueOf((String)b.get("status"));
  if(!from.canMoveTo(target))throw new Violation("invalid_transition");
  List<Map<String,Object>> ex=existingExceptions(b);
  int live=lineStatuses.isEmpty()?0:reevaluate(a,cmd,id,lineStatuses,ex);
  if(!lineStatuses.isEmpty()&&live==0)throw new Violation("batch_empty");
  if(lineTarget!=null)
   for(Map<String,Object> meal:db.rows("SELECT id,status,version FROM medicuria_nutrition.meal_services WHERE batch_id=? AND status IN ("+
     "'"+String.join("','",lineStatuses)+"') FOR UPDATE",id)){
    db.jdbc.update("UPDATE medicuria_nutrition.meal_services SET status=?,version=version+1,updated_at=clock_timestamp() WHERE id=?",lineTarget,meal.get("id"));
    db.audit(a,cmd,"MEAL",(UUID)meal.get("id"),action,(String)meal.get("status"),lineTarget,((Number)meal.get("version")).longValue()+1,m("batchId",id.toString()));
   }
  refreshPortions(id,ex);
  return null;
 }

 /** Sends the plan to the kitchen, before its closing time only. */
 public Reply release(Actor a,UUID cmd,UUID id,Transition t){
  a.require(Perm.PLAN_RELEASE);
  return db.command(a,cmd,"BATCH_RELEASE|"+id,t,()->{
   Map<String,Object> b=batchLock(id,t.expectedVersion());
   if(!BatchStatus.DRAFT.name().equals(b.get("status")))throw new Violation("invalid_transition");
   if(Instant.parse((String)b.get("cutoffAt")).isBefore(db.clock.instant()))throw new Violation("cutoff_passed");
   advance(a,cmd,id,t,BatchStatus.RELEASED,"RELEASE",List.of("PLANNED"),null);
   db.jdbc.update("UPDATE medicuria_nutrition.production_batches SET status='RELEASED',released_by=?,version=version+1,updated_at=clock_timestamp() WHERE id=?",a.id(),id);
   db.audit(a,cmd,"BATCH",id,"RELEASE","DRAFT","RELEASED",t.expectedVersion()+1,m());
   return new Reply(200,detail(id));
  });
 }

 /** The kitchen reports the meals as cooked. Refused while a proposed substitution is not decided. */
 public Reply prepared(Actor a,UUID cmd,UUID id,Transition t){
  a.require(Perm.PREP_RECORD);
  return db.command(a,cmd,"BATCH_PREPARED|"+id,t,()->{
   batchLock(id,t.expectedVersion());
   if(!db.rows("SELECT 1 FROM medicuria_nutrition.substitutions s JOIN medicuria_nutrition.meal_services ms ON ms.id=s.meal_service_id "+
     "WHERE ms.batch_id=? AND s.status='PROPOSED'",id).isEmpty())throw new Violation("substitutions_pending");
   advance(a,cmd,id,t,BatchStatus.PREPARED,"PREPARE",List.of("PLANNED"),"PREPARED");
   db.jdbc.update("UPDATE medicuria_nutrition.production_batches SET status='PREPARED',prepared_by=?,version=version+1,updated_at=clock_timestamp() WHERE id=?",a.id(),id);
   db.audit(a,cmd,"BATCH",id,"PREPARE","RELEASED","PREPARED",t.expectedVersion()+1,m());
   return new Reply(200,detail(id));
  });
 }

 /** Allows the meals to leave the kitchen. The person who planned or cooked them only where the hospital lets one person do both (meal_dispatch_people, cooked_meal_release_people). */
 public Reply approveDispatch(Actor a,UUID cmd,UUID id,Transition t){
  a.require(Perm.DISPATCH_APPROVE);
  return db.command(a,cmd,"BATCH_DISPATCH|"+id,t,()->{
   Map<String,Object> b=batchLock(id,t.expectedVersion());
   // The answer of the setting is stamped on the batch, so the database holds the same rule.
   var rules=FacilitySettings.current(db);
   boolean ownAllowed=FacilitySettings.number(rules,"meal_dispatch_people")<2,cooked=a.id().equals(b.get("preparedBy")),cookAllowed=FacilitySettings.number(rules,"cooked_meal_release_people")<2;
   if((!ownAllowed&&a.id().equals(b.get("plannedBy")))||(cooked&&!cookAllowed))throw new Violation("dispatch_must_be_independent");
   advance(a,cmd,id,t,BatchStatus.DISPATCH_APPROVED,"DISPATCH",List.of("PREPARED"),"DISPATCHED");
   db.jdbc.update("UPDATE medicuria_nutrition.production_batches SET status='DISPATCH_APPROVED',dispatch_approved_by=?,dispatch_approved_at=clock_timestamp(),"+
    "own_dispatch_allowed=?,version=version+1,updated_at=clock_timestamp() WHERE id=?",a.id(),ownAllowed,id);
   // The history says whether the planner allowed their own meal out, and that the hospital let them.
   db.audit(a,cmd,"BATCH",id,"DISPATCH_APPROVE","PREPARED","DISPATCH_APPROVED",t.expectedVersion()+1,
    m("ownPlan",a.id().equals(b.get("plannedBy")),"ownPlanAllowed",ownAllowed,"ownCooking",cooked,"ownCookingAllowed",cookAllowed));
   return new Reply(200,detail(id));
  });
 }

 /** Cancels the plan and its meals that have not left the kitchen. */
 public Reply cancel(Actor a,UUID cmd,UUID id,Transition t){
  a.require(Perm.PLAN_MANAGE);
  return db.command(a,cmd,"BATCH_CANCEL|"+id,t,()->{
   Map<String,Object> b=batchLock(id,t.expectedVersion());
   BatchStatus from=BatchStatus.valueOf((String)b.get("status"));
   if(!from.canMoveTo(BatchStatus.CANCELLED))throw new Violation("invalid_transition");
   for(Map<String,Object> meal:db.rows("SELECT id,status,version FROM medicuria_nutrition.meal_services WHERE batch_id=? AND status IN ('PLANNED','PREPARED','HELD') FOR UPDATE",id)){
    db.jdbc.update("UPDATE medicuria_nutrition.meal_services SET status='CANCELLED',hold_reason=NULL,version=version+1,updated_at=clock_timestamp() WHERE id=?",meal.get("id"));
    db.audit(a,cmd,"MEAL",(UUID)meal.get("id"),"CANCEL",(String)meal.get("status"),"CANCELLED",((Number)meal.get("version")).longValue()+1,m("batchId",id.toString()));
   }
   db.jdbc.update("UPDATE medicuria_nutrition.production_batches SET status='CANCELLED',version=version+1,updated_at=clock_timestamp() WHERE id=?",id);
   db.audit(a,cmd,"BATCH",id,"CANCEL",from.name(),"CANCELLED",t.expectedVersion()+1,m());
   return new Reply(200,detail(id));
  });
 }

 // ---------------------------------------------------------------- controlled substitutions
 public Reply propose(Actor a,UUID cmd,SubstitutionRequest r){
  a.require(Perm.SUBST_PROPOSE);
  return db.command(a,cmd,"SUBST_PROPOSE",r,()->{
   if(r==null||r.mealServiceId()==null||r.originalItemCode()==null||r.substituteItemCode()==null||r.reasonCode()==null)throw new Violation("invalid_substitution");
   Domain.codes(List.of(r.originalItemCode(),r.substituteItemCode(),r.reasonCode()),3,"substitution");
   List<String> allergens=Domain.codes(r.substituteAllergens(),64,"substitute_allergens");
   List<Map<String,Object>> ms=db.rows("SELECT status FROM medicuria_nutrition.meal_services WHERE id=? FOR SHARE",r.mealServiceId());
   if(ms.isEmpty())throw new Violation("not_found");
   if(!List.of("PLANNED","PREPARED").contains(ms.getFirst().get("status")))throw new Violation("invalid_transition");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_nutrition.substitutions(id,cell_id,facility_id,meal_service_id,original_item_code,substitute_item_code,"+
    "substitute_allergens,reason_code,status,proposed_by,version) VALUES (?,?,?,?,?,?,?,?,'PROPOSED',?,1)",id,a.cell(),a.facility(),
    r.mealServiceId(),r.originalItemCode(),r.substituteItemCode(),allergens.toArray(new String[0]),r.reasonCode(),a.id());
   db.audit(a,cmd,"SUBSTITUTION",id,"PROPOSE",null,"PROPOSED",1,m("mealServiceId",r.mealServiceId().toString()));
   return new Reply(201,db.one("SELECT * FROM medicuria_nutrition.substitutions WHERE id=?",id));
  });
 }

 /**
  * Approves or rejects a substitute food. By the person who proposed it only where the hospital lets one person do both (substitution_people). An approval is refused when the allergies are unknown or the substitute
  * contains one of them.
  */
 public Reply decide(Actor a,UUID cmd,UUID id,Decision d){
  a.require(Perm.SUBST_DECIDE);
  return db.command(a,cmd,"SUBST_DECIDE|"+id,d,()->{
   List<Map<String,Object>> r=db.rows("SELECT * FROM medicuria_nutrition.substitutions WHERE id=? FOR UPDATE",id);
   if(r.isEmpty())throw new Violation("not_found");
   Map<String,Object> s=r.getFirst();
   if(((Number)s.get("version")).longValue()!=d.expectedVersion())throw new Violation("stale_version");
   if(!"PROPOSED".equals(s.get("status")))throw new Violation("invalid_transition");
   boolean own=a.id().equals(s.get("proposedBy")),ownAllowed=FacilitySettings.number(FacilitySettings.current(db),"substitution_people")<2;
   if(own&&!ownAllowed)throw new Violation("decider_must_be_independent");
   if(d.note()!=null&&d.note().length()>300)throw new Violation("invalid_note");
   if(d.approve()){
    Map<String,Object> meal=db.one("SELECT * FROM medicuria_nutrition.meal_services WHERE id=? FOR UPDATE",s.get("mealServiceId"));
    List<Map<String,Object>> al=db.rows("SELECT allergen_codes FROM medicuria_nutrition.allergy_snapshots WHERE patient_ref=? AND withdrawal_state IS NULL FOR SHARE",meal.get("patientRef"));
    if(al.isEmpty())throw new Violation("substitution_allergen_conflict",List.of("ALLERGY_UNKNOWN"));
    @SuppressWarnings("unchecked") List<String> patient=(List<String>)al.getFirst().get("allergenCodes");
    @SuppressWarnings("unchecked") List<String> subst=(List<String>)s.get("substituteAllergens");
    List<String> clash=subst.stream().filter(patient::contains).toList();
    if(!clash.isEmpty())throw new Violation("substitution_allergen_conflict",clash);
   }
   String to=d.approve()?"APPROVED":"REJECTED";
   db.jdbc.update("UPDATE medicuria_nutrition.substitutions SET status=?,decided_by=?,decided_at=clock_timestamp(),decision_note=?,own_decision_allowed=?,version=version+1 WHERE id=?",
    to,a.id(),d.note(),ownAllowed,id);
   db.audit(a,cmd,"SUBSTITUTION",id,d.approve()?"APPROVE":"REJECT","PROPOSED",to,d.expectedVersion()+1,m("ownProposal",own,"ownAllowed",ownAllowed));
   return new Reply(200,db.one("SELECT * FROM medicuria_nutrition.substitutions WHERE id=?",id));
  });
 }

 // ---------------------------------------------------------------- reads
 Map<String,Object> detail(UUID id){
  Map<String,Object> b=new LinkedHashMap<>(db.one("SELECT * FROM medicuria_nutrition.production_batches WHERE id=?",id));
  b.put("lines",db.rows("SELECT ms.id,ms.patient_ref,pc.patient_label,ms.bed_code,ms.diet_category,ms.texture,ms.status,ms.hold_reason,ms.version "+
   "FROM medicuria_nutrition.meal_services ms JOIN medicuria_nutrition.patient_context pc ON pc.patient_ref=ms.patient_ref "+
   "WHERE ms.batch_id=? ORDER BY ms.bed_code,ms.id",id));
  b.put("substitutions",db.rows("SELECT s.* FROM medicuria_nutrition.substitutions s JOIN medicuria_nutrition.meal_services ms ON ms.id=s.meal_service_id "+
   "WHERE ms.batch_id=? ORDER BY s.created_at,s.id",id));
  return b;
 }
 public Map<String,Object> get(Actor a,UUID id){
  a.require(Perm.WORKLIST_READ);
  return db.scoped(a,()->detail(id));
 }
 /** Meal plans by ward and status, newest day first. */
 public Map<String,Object> list(Actor a,String ward,String status,int page,int size){
  a.require(Perm.WORKLIST_READ);
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  if(status!=null)Domain.parse(BatchStatus.class,status,"status");
  return db.scoped(a,()->{
   List<Object> args=new ArrayList<>();StringBuilder w=new StringBuilder(" WHERE true");
   if(ward!=null){w.append(" AND ward_code=?");args.add(ward);}
   if(status!=null){w.append(" AND status=?");args.add(status);}
   long total=db.jdbc.queryForObject("SELECT count(*) FROM medicuria_nutrition.production_batches"+w,Long.class,args.toArray());
   args.add(size);args.add((long)page*size);
   return db.pageOf(db.rows("SELECT * FROM medicuria_nutrition.production_batches"+w+" ORDER BY meal_date DESC,ward_code,id LIMIT ? OFFSET ?",args.toArray()),page,size,total);
  });
 }
 /** Substitutions across meal batches (M26-S03 list), newest first, optionally by status. Patient reference only, no name. */
 public Map<String,Object> listSubstitutions(Actor a,String status,int page,int size){
  a.require(Perm.WORKLIST_READ);
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  if(status!=null&&!List.of("PROPOSED","APPROVED","REJECTED").contains(status))throw new Violation("invalid_status");
  return db.scoped(a,()->{
   List<Object> args=new ArrayList<>();StringBuilder w=new StringBuilder(" WHERE true");
   if(status!=null){w.append(" AND s.status=?");args.add(status);}
   long total=db.jdbc.queryForObject("SELECT count(*) FROM medicuria_nutrition.substitutions s"+w,Long.class,args.toArray());
   args.add(size);args.add((long)page*size);
   return db.pageOf(db.rows("SELECT s.id,s.meal_service_id,s.original_item_code,s.substitute_item_code,s.substitute_allergens,s.reason_code,s.status,"+
    "s.proposed_by,s.decided_by,s.decided_at,s.decision_note,s.version,s.created_at,m.batch_id,m.patient_ref,m.ward_code,m.bed_code,m.meal_date,m.meal_type"+
    " FROM medicuria_nutrition.substitutions s JOIN medicuria_nutrition.meal_services m ON m.id=s.meal_service_id AND m.cell_id=s.cell_id AND m.facility_id=s.facility_id"+
    w+" ORDER BY s.created_at DESC,s.id LIMIT ? OFFSET ?",args.toArray()),page,size,total);
  });
 }
}
