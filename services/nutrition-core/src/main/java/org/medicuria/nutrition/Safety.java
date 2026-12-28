package org.medicuria.nutrition;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import org.springframework.stereotype.Component;
import org.medicuria.nutrition.domain.Domain;
import org.medicuria.nutrition.domain.Domain.*;

/**
 * Loads time-of-use safety facts inside the caller's transaction and applies the pure domain gate.
 * The dietary order row is locked FOR SHARE so a concurrent revoke/supersede either completes first
 * (and is seen) or waits until this gate's transaction commits (and then holds the affected meals).
 */
@Component
public class Safety {
 /** Snapshots a person or the service can work with: verified codes, or a list without codes that came with its words for this very version. */
 static final String READABLE="(withdrawal_state IS NULL OR (withdrawal_state='WITHDRAWN' AND allergy_words_version=source_version))";
 /** The allergies in words of a READABLE snapshot; null when it has verified codes. */
 @SuppressWarnings("unchecked") static List<String> words(Map<String,Object> snapshot){return snapshot.get("withdrawalState")==null?null:(List<String>)snapshot.get("allergyWords");}
 /** Hospital setting: a person may confirm a diet against allergies that are known only in words. */
 static boolean acceptsWords(Db db){return FacilitySettings.number(FacilitySettings.current(db),"allergies_in_words_accepted")==1;}
 private final Db db;
 public Safety(Db db){this.db=db;}

 /** The start of a meal on the hospital's clock, from its four settings (07:00, 12:00, 15:00 and 18:00 unless changed). */
 static Instant nominalStart(Map<String,Object> settings,LocalDate d,MealType t,java.time.ZoneId zone){
  int hour=(int)FacilitySettings.number(settings,switch(t){case BREAKFAST->"breakfast_start_hour";case LUNCH->"lunch_start_hour";case SNACK->"snack_start_hour";case DINNER->"dinner_start_hour";});
  return d.atTime(hour,0).atZone(zone).toInstant();
 }

 /** The check before a step on a meal: the diet and the allergies cannot change until the transaction ends. orderId may be null (patient has no order). */
 public List<String> check(Actor a,UUID patient,UUID orderId,UUID mealServiceId,LocalDate date,MealType meal,boolean skipMealTiming){
  return check(patient,orderId,mealServiceId,date,meal,skipMealTiming," FOR SHARE");
 }
 /** The same rules for a list that only shows the reasons: nothing is locked. Never enough for a step on a meal, which calls {@link #check}. */
 List<String> shown(UUID patient,UUID orderId,LocalDate date,MealType meal,boolean skipMealTiming){
  return check(patient,orderId,null,date,meal,skipMealTiming,"");
 }
 private List<String> check(UUID patient,UUID orderId,UUID mealServiceId,LocalDate date,MealType meal,boolean skipMealTiming,String lock){
  Instant now=db.clock.instant();
  Map<String,Object> o=null;
  if(orderId!=null){
   List<Map<String,Object>> r=db.rows("SELECT * FROM medicuria_nutrition.dietary_orders WHERE id=? AND patient_ref=?"+lock,orderId,patient);
   if(!r.isEmpty())o=r.getFirst();
  }
  UUID current=null;
  List<UUID> cur=db.jdbc.query("SELECT id FROM medicuria_nutrition.dietary_orders WHERE patient_ref=? AND status='APPROVED'",
   (rs,n)->rs.getObject(1,UUID.class),patient);
  if(!cur.isEmpty())current=cur.getFirst();
  List<Map<String,Object>> al=db.rows("SELECT * FROM medicuria_nutrition.allergy_snapshots WHERE patient_ref=? AND "+READABLE+lock,patient);
  // Allergies in words count only for the diet a person confirmed against exactly this version; for anything else they are unknown, as before.
  if(!al.isEmpty()&&words(al.getFirst())!=null&&(o==null||o.get("allergyWordsConfirmed")==null||!Objects.equals(o.get("reconciledAllergyVersion"),al.getFirst().get("sourceVersion"))||!acceptsWords(db)))al=List.of();
  List<Fasting> fasting=db.jdbc.query("SELECT status,starts_at,ends_at FROM medicuria_nutrition.fasting_instructions WHERE patient_ref=?",
   (rs,n)->new Fasting(rs.getString(1),rs.getObject(2,java.time.OffsetDateTime.class).toInstant(),
    rs.getObject(3,java.time.OffsetDateTime.class)==null?null:rs.getObject(3,java.time.OffsetDateTime.class).toInstant()),patient);
  List<String> subst=new ArrayList<>();
  if(mealServiceId!=null)
   for(Map<String,Object> s:db.rows("SELECT substitute_allergens FROM medicuria_nutrition.substitutions WHERE meal_service_id=? AND status='APPROVED'",mealServiceId)){
    @SuppressWarnings("unchecked") List<String> l=(List<String>)s.get("substituteAllergens");
    subst.addAll(l);
   }
  Instant mealStart=nominalStart(FacilitySettings.current(db),date,meal,db.zone());
  @SuppressWarnings("unchecked") List<String> excl=o==null?null:(List<String>)o.get("excludedAllergens");
  @SuppressWarnings("unchecked") List<String> restr=o==null?null:(List<String>)o.get("restrictions");
  @SuppressWarnings("unchecked") List<String> timing=o==null||skipMealTiming?null:(List<String>)o.get("mealTiming");
  Long av=al.isEmpty()?null:((Number)al.getFirst().get("sourceVersion")).longValue();
  @SuppressWarnings("unchecked") List<String> codes=al.isEmpty()?null:(List<String>)al.getFirst().get("allergenCodes");
  Instant verified=al.isEmpty()?null:allergiesAsOf(db,al.getFirst());
  SafetyInput in=new SafetyInput(
   o==null?null:OrderStatus.valueOf((String)o.get("status")),
   o!=null&&Objects.equals(current,o.get("id")),
   o==null?null:Instant.parse((String)o.get("effectiveFrom")),
   o==null||o.get("effectiveTo")==null?null:Instant.parse((String)o.get("effectiveTo")),
   o==null||o.get("reconciledAllergyVersion")==null?null:((Number)o.get("reconciledAllergyVersion")).longValue(),
   excl,timing==null?null:timing.stream().map(MealType::valueOf).toList(),restr,
   o==null?null:DietCategory.valueOf((String)o.get("dietCategory")),
   o==null?null:Texture.valueOf((String)o.get("texture")),
   av,codes,verified,fasting,subst,meal,mealStart,now,
   java.time.Duration.ofHours(FacilitySettings.governed(db,"allergy_max_age_hours")),java.time.Duration.ofMinutes(FacilitySettings.governed(db,"meal_window_minutes")));
  return evaluateWithTiming(in,timing==null);
 }

 private List<String> evaluateWithTiming(SafetyInput in,boolean timingSkipped){return Domain.evaluate(in);}

 /**
  * The moment from which the age of a patient's allergies counts: the last check, or the ward's later news that the same list still stands, where the
  * hospital accepts it. A patient without a recorded list has no row, so news never replaces a first check.
  */
 static Instant allergiesAsOf(Db db,Map<String,Object> snapshot){
  Instant checked=Instant.parse((String)snapshot.get("verifiedAt"));
  if(snapshot.get("wardNewsAt")==null||!acceptsWardNews(db))return checked;
  Instant news=Instant.parse((String)snapshot.get("wardNewsAt"));
  return news.isAfter(checked)?news:checked;
 }
 static boolean acceptsWardNews(Db db){return FacilitySettings.number(FacilitySettings.current(db),"accept_daily_allergy_news")==1;}

 /** Convenience: gate for an existing meal service row (map from the generic mapper). */
 public List<String> forMeal(Actor a,Map<String,Object> meal){
  return check(a,(UUID)meal.get("patientRef"),(UUID)meal.get("orderId"),(UUID)meal.get("id"),
   LocalDate.parse((String)meal.get("mealDate")),MealType.valueOf((String)meal.get("mealType")),false);
 }
 static Timestamp ts(Instant i){return Timestamp.from(i);}
}
