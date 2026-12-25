package org.medicuria.nutrition;

import static org.medicuria.nutrition.Db.m;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.nutrition.Db.Reply;
import org.medicuria.nutrition.domain.Domain;
import org.medicuria.nutrition.domain.Domain.*;

/** Verified-contract consumption (feed) and M26-S02 dietary orders. */
@Service
public class OrderService {
 private final Db db;
 private final Safety safety;
 public OrderService(Db db){this.db=db;this.safety=new Safety(db);}

 // ------------------------------------------------------------------ clinical feed (consumed contracts)
 public record PatientContext(UUID sourceEventId,long identityVersion,String patientLabel,String wardCode,String bedCode,
   boolean admitted,Instant verifiedAt,
   /* The ward's own words for the diet and when they were written (V010): a request, never an order. Absent: the ward wrote none. */
   @JsonInclude(JsonInclude.Include.NON_NULL) String wardDiet,@JsonInclude(JsonInclude.Include.NON_NULL) Instant wardDietAt){
  public PatientContext(UUID sourceEventId,long identityVersion,String patientLabel,String wardCode,String bedCode,boolean admitted,Instant verifiedAt){
   this(sourceEventId,identityVersion,patientLabel,wardCode,bedCode,admitted,verifiedAt,null,null);
  }
 }
 public record Allergies(UUID sourceEventId,long sourceVersion,List<String> allergenCodes,Instant verifiedAt,
                         @JsonInclude(JsonInclude.Include.NON_NULL) String state,@JsonInclude(JsonInclude.Include.NON_NULL) List<String> allergyWords){
  public Allergies(UUID sourceEventId,long sourceVersion,List<String> allergenCodes,Instant verifiedAt,String state){
   this(sourceEventId,sourceVersion,allergenCodes,verifiedAt,state,null);
  }
  public Allergies(UUID sourceEventId,long sourceVersion,List<String> allergenCodes,Instant verifiedAt){
   this(sourceEventId,sourceVersion,allergenCodes,verifiedAt,null,null);
  }
 }
 public record FastingFeed(UUID sourceEventId,UUID patientRef,long sourceVersion,String status,String reasonCode,
   Instant startsAt,Instant endsAt,Instant verifiedAt){}

 private boolean consume(Actor a,UUID eventId,String kind){
  return db.jdbc.update("INSERT INTO medicuria_nutrition.consumed_events(cell_id,facility_id,source_event_id,kind) "+
   "VALUES (?,?,?,?) ON CONFLICT DO NOTHING",a.cell(),a.facility(),eventId,kind)==1;
 }
 private void requireFresh(Instant verifiedAt,Instant now){
  if(verifiedAt==null||verifiedAt.isAfter(now.plusSeconds(60)))throw new Violation("invalid_verified_at");
 }

 /**
  * Takes the patient's name, ward and bed from the clinical record. An older version is refused and a repeated event changes nothing. A move or a
  * discharge stops the meals not yet delivered.
  */
 public Reply feedPatient(Actor a,UUID cmd,UUID patient,PatientContext r){
  a.require(Perm.CLINICAL_FEED);
  return db.command(a,cmd,"FEED_PATIENT|"+patient,r,()->{
   requireFresh(r.verifiedAt(),db.clock.instant());
   if(r.patientLabel()==null||r.patientLabel().isBlank()||r.patientLabel().length()>120||r.identityVersion()<1
     ||(r.wardDiet()==null)!=(r.wardDietAt()==null)||(r.wardDiet()!=null&&(r.wardDiet().isBlank()||r.wardDiet().length()>200)))
    throw new Violation("invalid_patient_context");
   if(!consume(a,r.sourceEventId(),"PATIENT_CONTEXT"))return new Reply(200,m("status","already_applied"));
   List<Map<String,Object>> cur=db.rows("SELECT identity_version,ward_code,bed_code FROM medicuria_nutrition.patient_context WHERE patient_ref=? FOR UPDATE",patient);
   boolean moved=!cur.isEmpty()&&!(Objects.equals(r.wardCode(),cur.getFirst().get("wardCode"))&&Objects.equals(r.bedCode(),cur.getFirst().get("bedCode")));
   if(cur.isEmpty())
    db.jdbc.update("INSERT INTO medicuria_nutrition.patient_context(cell_id,facility_id,patient_ref,patient_label,ward_code,bed_code,"+
     "admitted,identity_version,verified_at,source_event_id,ward_diet,ward_diet_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",a.cell(),a.facility(),patient,
     r.patientLabel(),r.wardCode(),r.bedCode(),r.admitted(),r.identityVersion(),Timestamp(r.verifiedAt()),r.sourceEventId(),
     r.wardDiet(),r.wardDietAt()==null?null:Timestamp(r.wardDietAt()));
   else{
    if(((Number)cur.getFirst().get("identityVersion")).longValue()>=r.identityVersion())throw new Violation("stale_source_version");
    db.jdbc.update("UPDATE medicuria_nutrition.patient_context SET patient_label=?,ward_code=?,bed_code=?,admitted=?,identity_version=?,"+
     "verified_at=?,source_event_id=?,ward_diet=?,ward_diet_at=?,updated_at=clock_timestamp() WHERE patient_ref=?",r.patientLabel(),r.wardCode(),r.bedCode(),
     r.admitted(),r.identityVersion(),Timestamp(r.verifiedAt()),r.sourceEventId(),r.wardDiet(),r.wardDietAt()==null?null:Timestamp(r.wardDietAt()),patient);
    // bed move / discharge triggers review now, not at the door: undelivered meals planned for the old location are held
    if(!r.admitted()){reviewOpenMeals(a,cmd,patient,"PATIENT_DISCHARGED");endStay(a,cmd,patient);}
    else if(moved)reviewOpenMeals(a,cmd,patient,"PATIENT_MOVED");
   }
   db.audit(a,cmd,"PATIENT_CONTEXT",patient,"FEED_APPLIED",null,r.admitted()?"ADMITTED":"NOT_ADMITTED",r.identityVersion(),
    m("sourceEventId",r.sourceEventId().toString(),"locationChanged",moved));
   return new Reply(200,m("status","applied","identityVersion",r.identityVersion()));
  });
 }

 /** A discharge or a death ends the diet with the stay: nobody closes it by hand, and a later admission never starts on the diet of an earlier one. */
 private void endStay(Actor a,UUID cmd,UUID patient){
  for(Map<String,Object> o:db.rows("SELECT id,status,version FROM medicuria_nutrition.dietary_orders WHERE patient_ref=? AND status IN ('PRESCRIBED','APPROVED') FOR UPDATE",patient)){
   String from=(String)o.get("status"),to="APPROVED".equals(from)?"EXPIRED":"CANCELLED";
   db.jdbc.update("UPDATE medicuria_nutrition.dietary_orders SET status=?,status_reason='STAY_ENDED',version=version+1,updated_at=clock_timestamp() WHERE id=?",to,o.get("id"));
   db.audit(a,cmd,"ORDER",(UUID)o.get("id"),"EXPIRED".equals(to)?"EXPIRE":"CANCEL",from,to,((Number)o.get("version")).longValue()+1,m("trigger","STAY_ENDED"));
  }
  for(Map<String,Object> f:db.rows("UPDATE medicuria_nutrition.fasting_instructions SET status='COMPLETED',source_version=source_version+1,change_reason='STAY_ENDED',updated_at=clock_timestamp() "+
    "WHERE patient_ref=? AND origin='WARD' AND status='ACTIVE' RETURNING instruction_ref,source_version",patient))
   db.audit(a,cmd,"FASTING",(UUID)f.get("instructionRef"),"WARD_UPDATE","ACTIVE","COMPLETED",((Number)f.get("sourceVersion")).longValue(),m("trigger","STAY_ENDED"));
 }

 /**
  * Takes the patient's allergies from the clinical record. "Unknown" and "withdrawn" are not the same as "no known allergy" and stop open meals. The
  * same event with other content is refused.
  */
 public Reply feedAllergies(Actor a,UUID cmd,UUID patient,Allergies r){
  a.require(Perm.CLINICAL_FEED);
  return db.command(a,cmd,"FEED_ALLERGY|"+patient,r,()->{
   requireFresh(r.verifiedAt(),db.clock.instant());
   if(r.sourceEventId()==null||r.allergenCodes()==null)throw new Violation("invalid_allergy_feed");
   List<String> codes=Domain.codes(r.allergenCodes(),64,"allergen_codes");
   if(r.sourceVersion()<1)throw new Violation("invalid_source_version");
   String state=r.state()==null?(codes.isEmpty()?"NO_KNOWN":"LISTED"):r.state();
   if(!Set.of("LISTED","NO_KNOWN","UNKNOWN","WITHDRAWN").contains(state)
      || ("LISTED".equals(state) == codes.isEmpty()))throw new Violation("invalid_allergy_feed");
   boolean withdrawn="UNKNOWN".equals(state)||"WITHDRAWN".equals(state);
   // The words of a list without verified codes: shown to the people who write and approve the diet, never compared by the service.
   List<String> said=r.allergyWords();
   if(said!=null&&(!"WITHDRAWN".equals(state)||said.isEmpty()||said.size()>64||said.stream().anyMatch(w->w==null||w.isBlank()||w.length()>200)))
    throw new Violation("invalid_allergy_feed");
   // Serialize initial inserts as well as later updates for this patient in the current RLS scope.
   if(db.rows("SELECT 1 FROM medicuria_nutrition.patient_context WHERE patient_ref=? FOR UPDATE",patient).isEmpty())throw new Violation("patient_unknown");
   var current=db.rows("SELECT * FROM medicuria_nutrition.allergy_snapshots WHERE patient_ref=? FOR UPDATE",patient);
   String fingerprint=Db.sha(db.encode(said==null?List.of(patient,r.sourceVersion(),state,codes,r.verifiedAt()):List.of(patient,r.sourceVersion(),state,codes,r.verifiedAt(),said)));
   if(db.jdbc.update("INSERT INTO medicuria_nutrition.consumed_events(cell_id,facility_id,source_event_id,kind,allergy_fingerprint) "+
     "VALUES (?,?,?,'ALLERGY',?) ON CONFLICT DO NOTHING",a.cell(),a.facility(),r.sourceEventId(),fingerprint)==0){
    var event=db.one("SELECT kind,allergy_fingerprint FROM medicuria_nutrition.consumed_events WHERE source_event_id=?",r.sourceEventId());
    boolean identical=fingerprint.equals(event.get("allergyFingerprint"));
    // Pre-1.1 events had no fingerprint. Verify a retry against the stored snapshot when still current.
    if(!identical && event.get("allergyFingerprint")==null && "ALLERGY".equals(event.get("kind")) && !current.isEmpty()){
     var old=current.getFirst();
     identical=r.sourceEventId().equals(old.get("sourceEventId"))
       && r.sourceVersion()==((Number)old.get("sourceVersion")).longValue()
       && !withdrawn && codes.equals(old.get("allergenCodes")) && r.verifiedAt().equals(Instant.parse((String)old.get("verifiedAt")));
    }
    if(!identical)throw new Violation("source_event_conflict");
    return new Reply(200,m("status","already_applied"));
   }
   if(!current.isEmpty() && ((Number)current.getFirst().get("sourceVersion")).longValue()>=r.sourceVersion())
    throw new Violation("stale_source_version");
   db.jdbc.update("INSERT INTO medicuria_nutrition.allergy_snapshots(cell_id,facility_id,patient_ref,allergen_codes,no_known_allergies,"+
    "source_version,verified_at,source_event_id,withdrawal_state,allergy_words,allergy_words_version) VALUES (?,?,?,?,?,?,?,?,?,?,?) "+
    "ON CONFLICT(cell_id,facility_id,patient_ref) DO UPDATE SET allergen_codes=EXCLUDED.allergen_codes, "+
    "no_known_allergies=EXCLUDED.no_known_allergies, source_version=EXCLUDED.source_version, verified_at=EXCLUDED.verified_at, "+
    "source_event_id=EXCLUDED.source_event_id, withdrawal_state=EXCLUDED.withdrawal_state,allergy_words=EXCLUDED.allergy_words,"+
    "allergy_words_version=EXCLUDED.allergy_words_version,ward_news_at=NULL,updated_at=clock_timestamp()",
    a.cell(),a.facility(),patient,codes.toArray(new String[0]),"NO_KNOWN".equals(state),r.sourceVersion(),Timestamp(r.verifiedAt()),
    r.sourceEventId(),withdrawn?state:null,said==null?null:said.toArray(new String[0]),said==null?null:r.sourceVersion());
   db.audit(a,cmd,"ALLERGY_SNAPSHOT",patient,"FEED_APPLIED",null,state,r.sourceVersion(),
    m("sourceEventId",r.sourceEventId().toString(),"allergenCount",codes.size()));
   reviewOpenMeals(a,cmd,patient,withdrawn?"ALLERGY_UNKNOWN":null);
   return new Reply(200,m("status","applied","sourceVersion",r.sourceVersion()));
  });
 }

 /** The ward's news that a list already sent still stands: the version, the codes and the moment they were read from the patient's record. */
 public record AllergyNews(long sourceVersion,List<String> allergenCodes,Instant readAt){}
 /**
  * Notes that the allergy list of a patient in a bed was read again and is unchanged. It never changes a list: another version, other codes, an unknown
  * list or a patient who is not in a bed is refused, and the tray then waits for a check as before.
  */
 public Reply feedAllergyNews(Actor a,UUID cmd,UUID patient,AllergyNews r){
  a.require(Perm.CLINICAL_FEED);
  return db.command(a,cmd,"FEED_ALLERGY_NEWS|"+patient,r,()->{
   requireFresh(r.readAt(),db.clock.instant());
   if(r.allergenCodes()==null)throw new Violation("invalid_allergy_feed");
   var bed=db.rows("SELECT admitted FROM medicuria_nutrition.patient_context WHERE patient_ref=? FOR UPDATE",patient);
   if(bed.isEmpty())throw new Violation("patient_unknown");
   if(!Boolean.TRUE.equals(bed.getFirst().get("admitted")))throw new Violation("patient_not_admitted");
   var now=db.rows("SELECT * FROM medicuria_nutrition.allergy_snapshots WHERE patient_ref=? AND "+Safety.READABLE+" FOR UPDATE",patient);
   if(now.isEmpty()||((Number)now.getFirst().get("sourceVersion")).longValue()!=r.sourceVersion())throw new Violation("stale_source_version");
   if(!Set.copyOf(Domain.codes(r.allergenCodes(),64,"allergen_codes")).equals(Set.copyOf((List<?>)now.getFirst().get("allergenCodes"))))throw new Violation("source_event_conflict");
   db.jdbc.update("UPDATE medicuria_nutrition.allergy_snapshots SET ward_news_at=GREATEST(ward_news_at,?),updated_at=clock_timestamp() WHERE patient_ref=?",Timestamp(r.readAt()),patient);
   db.audit(a,cmd,"ALLERGY_SNAPSHOT",patient,"STILL_THE_SAME",null,"LISTED_AGAIN",r.sourceVersion(),m("readAt",r.readAt().toString()));
   return new Reply(200,m("status","applied","sourceVersion",r.sourceVersion()));
  });
 }

 /** Takes a fasting instruction from the clinical record. An active one is checked against the open meals at once. */
 public Reply feedFasting(Actor a,UUID cmd,UUID instruction,FastingFeed r){
  a.require(Perm.CLINICAL_FEED);
  return db.command(a,cmd,"FEED_FASTING|"+instruction,r,()->{
   requireFresh(r.verifiedAt(),db.clock.instant());
   if(r.sourceVersion()<1||r.startsAt()==null||r.patientRef()==null||
      !List.of("ACTIVE","REVOKED","COMPLETED").contains(r.status())||
      r.reasonCode()==null||!r.reasonCode().matches("[A-Z0-9_]{2,40}")||
      (r.endsAt()!=null&&!r.endsAt().isAfter(r.startsAt())))throw new Violation("invalid_fasting_instruction");
   if(!consume(a,r.sourceEventId(),"FASTING"))return new Reply(200,m("status","already_applied"));
   if(db.rows("SELECT 1 FROM medicuria_nutrition.patient_context WHERE patient_ref=?",r.patientRef()).isEmpty())throw new Violation("patient_unknown");
   List<Map<String,Object>> cur=db.rows("SELECT source_version,patient_ref FROM medicuria_nutrition.fasting_instructions WHERE instruction_ref=? FOR UPDATE",instruction);
   if(cur.isEmpty())
    db.jdbc.update("INSERT INTO medicuria_nutrition.fasting_instructions(cell_id,facility_id,instruction_ref,patient_ref,status,reason_code,"+
     "starts_at,ends_at,source_version,verified_at,source_event_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)",a.cell(),a.facility(),instruction,
     r.patientRef(),r.status(),r.reasonCode(),Timestamp(r.startsAt()),r.endsAt()==null?null:Timestamp(r.endsAt()),r.sourceVersion(),
     Timestamp(r.verifiedAt()),r.sourceEventId());
   else{
    if(!cur.getFirst().get("patientRef").equals(r.patientRef()))throw new Violation("invalid_fasting_instruction");
    if(((Number)cur.getFirst().get("sourceVersion")).longValue()>=r.sourceVersion())throw new Violation("stale_source_version");
    db.jdbc.update("UPDATE medicuria_nutrition.fasting_instructions SET status=?,reason_code=?,starts_at=?,ends_at=?,source_version=?,"+
     "verified_at=?,source_event_id=?,updated_at=clock_timestamp() WHERE instruction_ref=?",r.status(),r.reasonCode(),Timestamp(r.startsAt()),
     r.endsAt()==null?null:Timestamp(r.endsAt()),r.sourceVersion(),Timestamp(r.verifiedAt()),r.sourceEventId(),instruction);
   }
   db.audit(a,cmd,"FASTING",instruction,"FEED_APPLIED",null,r.status(),r.sourceVersion(),m("sourceEventId",r.sourceEventId().toString()));
   if("ACTIVE".equals(r.status()))reviewOpenMeals(a,cmd,r.patientRef(),null);
   return new Reply(200,m("status","applied","sourceVersion",r.sourceVersion()));
  });
 }
 static java.sql.Timestamp Timestamp(Instant i){return java.sql.Timestamp.from(i);}

 // ------------------------------------------------------------------ ward fasting entries and diet closure (drawing 18, S01)
 public record WardFasting(UUID patientRef,String reasonCode,Instant startsAt,Instant endsAt){}
 public record WardFastingUpdate(long sourceVersion,String reasonCode,Instant endsAt,String reason){}
 public record DietClosure(String reason){}
 private static String why(String r){
  if(r==null||r.isBlank()||r.strip().length()>500)throw new Violation("reason_required");
  return r.strip();
 }
 /** A ward nurse or dietician records fasting that the clinical feed has not sent yet. It is marked WARD and names who entered it. */
 public Reply recordFasting(Actor a,UUID cmd,WardFasting r){
  a.require(Perm.ORDER_PRESCRIBE);
  return db.command(a,cmd,"WARD_FASTING",r,()->{
   if(r==null||r.patientRef()==null||r.startsAt()==null||r.reasonCode()==null||!r.reasonCode().matches("[A-Z0-9_]{2,40}")||
      (r.endsAt()!=null&&!r.endsAt().isAfter(r.startsAt())))throw new Violation("invalid_fasting_instruction");
   List<Map<String,Object>> p=db.rows("SELECT admitted FROM medicuria_nutrition.patient_context WHERE patient_ref=? FOR SHARE",r.patientRef());
   if(p.isEmpty())throw new Violation("patient_unknown");
   if(!Boolean.TRUE.equals(p.getFirst().get("admitted")))throw new Violation("patient_not_admitted");
   UUID id=UUID.randomUUID();Instant now=db.clock.instant();
   db.jdbc.update("INSERT INTO medicuria_nutrition.fasting_instructions(cell_id,facility_id,instruction_ref,patient_ref,status,reason_code,"+
    "starts_at,ends_at,source_version,verified_at,source_event_id,origin,entered_by) VALUES (?,?,?,?,'ACTIVE',?,?,?,1,?,?,'WARD',?)",
    a.cell(),a.facility(),id,r.patientRef(),r.reasonCode(),Timestamp(r.startsAt()),r.endsAt()==null?null:Timestamp(r.endsAt()),
    Timestamp(now),cmd,a.id());
   db.audit(a,cmd,"FASTING",id,"WARD_RECORD",null,"ACTIVE",1,m("patientRef",r.patientRef().toString(),"reasonCode",r.reasonCode()));
   reviewOpenMeals(a,cmd,r.patientRef(),null);
   return new Reply(201,m("instructionRef",id.toString(),"status","ACTIVE","sourceVersion",1));
  });
 }
 /** Update fasting: a ward entry gets a new reason code or end time, with the reason for the change. Clinical-feed rows stay the feed's. */
 public Reply updateFasting(Actor a,UUID cmd,UUID instruction,WardFastingUpdate r){
  a.require(Perm.ORDER_PRESCRIBE);
  return db.command(a,cmd,"WARD_FASTING_UPDATE|"+instruction,r,()->{
   String reason=why(r.reason());
   List<Map<String,Object>> cur=db.rows("SELECT status,origin,source_version,starts_at FROM medicuria_nutrition.fasting_instructions WHERE instruction_ref=? FOR UPDATE",instruction);
   if(cur.isEmpty())throw new Violation("not_found");
   Map<String,Object> c=cur.getFirst();
   if(!"WARD".equals(c.get("origin"))||!"ACTIVE".equals(c.get("status")))throw new Violation("invalid_transition");
   long v=((Number)c.get("sourceVersion")).longValue();
   if(v!=r.sourceVersion())throw new Violation("stale_version");
   if(r.reasonCode()==null||!r.reasonCode().matches("[A-Z0-9_]{2,40}"))throw new Violation("invalid_fasting_instruction");
   Instant starts=Instant.parse((String)c.get("startsAt"));
   if(r.endsAt()!=null&&!r.endsAt().isAfter(starts))throw new Violation("invalid_fasting_instruction");
   db.jdbc.update("UPDATE medicuria_nutrition.fasting_instructions SET reason_code=?,ends_at=?,source_version=?,change_reason=?,updated_at=clock_timestamp() WHERE instruction_ref=?",
    r.reasonCode(),r.endsAt()==null?null:Timestamp(r.endsAt()),v+1,reason,instruction);
   db.audit(a,cmd,"FASTING",instruction,"WARD_UPDATE","ACTIVE","ACTIVE",v+1,m("reasonCode",r.reasonCode()));
   return new Reply(200,m("instructionRef",instruction.toString(),"status","ACTIVE","sourceVersion",v+1));
  });
 }
 /** Discharged: close. The patient's diet record leaves the worklist until a new admission; open ward fasting entries are completed. */
 public Reply closeDiet(Actor a,UUID cmd,UUID patient,DietClosure r){
  a.require(Perm.ORDER_PRESCRIBE);
  return db.command(a,cmd,"DIET_CLOSE|"+patient,r,()->{
   String reason=why(r==null?null:r.reason());
   List<Map<String,Object>> p=db.rows("SELECT identity_version FROM medicuria_nutrition.patient_context WHERE patient_ref=? FOR UPDATE",patient);
   if(p.isEmpty())throw new Violation("patient_unknown");
   long iv=((Number)p.getFirst().get("identityVersion")).longValue();
   if(!db.rows("SELECT 1 FROM medicuria_nutrition.diet_closures WHERE patient_ref=? AND identity_version=?",patient,iv).isEmpty())throw new Violation("invalid_transition");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_nutrition.diet_closures(id,cell_id,facility_id,patient_ref,identity_version,reason,closed_by) VALUES (?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),patient,iv,reason,a.id());
   int done=db.jdbc.update("UPDATE medicuria_nutrition.fasting_instructions SET status='COMPLETED',source_version=source_version+1,change_reason=?,updated_at=clock_timestamp() "+
    "WHERE patient_ref=? AND origin='WARD' AND status='ACTIVE'",reason,patient);
   db.audit(a,cmd,"DIET_RECORD",patient,"CLOSE","ACTIVE","CLOSED",iv,m("fastingCompleted",done));
   return new Reply(200,m("patientRef",patient.toString(),"status","CLOSED"));
  });
 }

 // ------------------------------------------------------------------ dietary orders (S02)
 public record OrderRequest(UUID patientRef,UUID clinicalOrderRef,String diet,String texture,List<String> restrictions,
   List<String> excludedAllergens,List<String> mealTiming,String specialInstructions,Instant effectiveFrom,Instant effectiveTo){}
 public record AmendRequest(long expectedVersion,String reason,OrderRequest content){}
 /** confirmedAllergyVersion: the version of the allergies in words that the person read and confirms (approval only). */
 public record TransitionRequest(long expectedVersion,String reason,@JsonInclude(JsonInclude.Include.NON_NULL) Long confirmedAllergyVersion){
  public TransitionRequest(long expectedVersion,String reason){this(expectedVersion,reason,null);}
 }

 /** Reads and checks the diet, texture, restrictions, allergens and meals of an order. */
 private OrderContent content(OrderRequest r){
  if(r==null||r.patientRef()==null||r.clinicalOrderRef()==null)throw new Violation("invalid_order");
  List<MealType> timing=new ArrayList<>(new TreeSet<>(Optional.ofNullable(r.mealTiming()).orElse(List.of())
   .stream().map(v->Domain.parse(MealType.class,v,"meal_timing")).toList()));
  OrderContent c=new OrderContent(Domain.parse(DietCategory.class,r.diet(),"diet"),Domain.parse(Texture.class,r.texture(),"texture"),
   Domain.codes(r.restrictions(),20,"restrictions"),Domain.codes(r.excludedAllergens(),64,"excluded_allergens"),
   timing,r.specialInstructions()==null?"":r.specialInstructions().strip(),r.effectiveFrom(),r.effectiveTo());
  Domain.validateOrder(c,db.clock.instant());
  return c;
 }
 /** Saves a diet order that waits for approval. The patient must be admitted and may have only one waiting order. */
 private void insertOrder(Actor a,UUID id,OrderRequest r,OrderContent c,UUID supersedes){
  List<Map<String,Object>> p=db.rows("SELECT admitted FROM medicuria_nutrition.patient_context WHERE patient_ref=? FOR SHARE",r.patientRef());
  if(p.isEmpty())throw new Violation("patient_unknown");
  if(!Boolean.TRUE.equals(p.getFirst().get("admitted")))throw new Violation("patient_not_admitted");
  if(!db.rows("SELECT 1 FROM medicuria_nutrition.dietary_orders WHERE patient_ref=? AND status='PRESCRIBED'",r.patientRef()).isEmpty())
   throw new Violation("pending_order_exists");
  db.jdbc.update("INSERT INTO medicuria_nutrition.dietary_orders(id,cell_id,facility_id,patient_ref,clinical_order_ref,status,diet_category,"+
   "texture,restrictions,excluded_allergens,meal_timing,special_instructions,effective_from,effective_to,prescriber_id,supersedes_id,version) "+
   "VALUES (?,?,?,?,?,'PRESCRIBED',?,?,?,?,?,?,?,?,?,?,1)",id,a.cell(),a.facility(),r.patientRef(),r.clinicalOrderRef(),
   c.diet().name(),c.texture().name(),c.restrictions().toArray(new String[0]),c.excludedAllergens().toArray(new String[0]),
   c.mealTiming().stream().map(Enum::name).toArray(String[]::new),c.specialInstructions(),Timestamp(c.effectiveFrom()),
   c.effectiveTo()==null?null:Timestamp(c.effectiveTo()),a.id(),supersedes);
 }

 public Reply prescribe(Actor a,UUID cmd,OrderRequest r){
  a.require(Perm.ORDER_PRESCRIBE);
  return db.command(a,cmd,"ORDER_PRESCRIBE",r,()->{
   OrderContent c=content(r);UUID id=UUID.randomUUID();
   insertOrder(a,id,r,c,null);
   db.audit(a,cmd,"ORDER",id,"PRESCRIBE",null,"PRESCRIBED",1,m("patientRef",r.patientRef().toString(),
    "diet",c.diet().name(),"texture",c.texture().name()));
   return new Reply(201,order(id));
  });
 }

 /** Changes an approved order by writing a new one that replaces it once approved. Until then the present order stays in force. */
 public Reply amend(Actor a,UUID cmd,UUID id,AmendRequest r){
  a.require(Perm.ORDER_AMEND);
  return db.command(a,cmd,"ORDER_AMEND|"+id,r,()->{
   Map<String,Object> cur=lock(id,r.expectedVersion());
   if(!"APPROVED".equals(cur.get("status")))throw new Violation("invalid_transition");
   if(r.reason()==null||r.reason().isBlank()||r.reason().length()>300)throw new Violation("reason_required");
   if(!cur.get("patientRef").equals(r.content().patientRef()))throw new Violation("patient_mismatch");
   OrderContent c=content(r.content());UUID nid=UUID.randomUUID();
   insertOrder(a,nid,r.content(),c,id);
   db.audit(a,cmd,"ORDER",nid,"AMEND_SUBMIT",null,"PRESCRIBED",1,m("supersedes",id.toString(),"reason",r.reason()));
   return new Reply(201,order(nid));
  });
 }

 /**
  * Puts a diet order in force. The allergies must be known, recent enough and all excluded by the order. Allergies known only in words cannot be compared
  * by the service: the person who approves reads them and confirms that version, and the words are kept on the order. The order it replaces is closed and its open
  * meals are stopped, in the same transaction.
  */
 public Reply approve(Actor a,UUID cmd,UUID id,TransitionRequest r){
  a.require(Perm.ORDER_APPROVE);
  return db.command(a,cmd,"ORDER_APPROVE|"+id,r,()->{
   Map<String,Object> cur=lock(id,r.expectedVersion());
   if(!"PRESCRIBED".equals(cur.get("status")))throw new Violation("invalid_transition");
   // Hospital setting diet_order_people: with 1 the author may approve alone. The answer is stamped on the order, so the database holds the same rule.
   boolean ownAllowed=FacilitySettings.number(FacilitySettings.current(db),"diet_order_people")<2;
   if(!ownAllowed&&a.id().equals(cur.get("prescriberId")))throw new Violation("approver_must_be_independent");
   UUID patient=(UUID)cur.get("patientRef");
   List<Map<String,Object>> al=db.rows("SELECT * FROM medicuria_nutrition.allergy_snapshots WHERE patient_ref=? AND "+Safety.READABLE+" FOR SHARE",patient);
   List<String> words=al.isEmpty()?null:Safety.words(al.getFirst());
   // Words count only where the hospital lets a person confirm them (allergies_in_words_accepted).
   if(al.isEmpty()||(words!=null&&!Safety.acceptsWords(db)))throw new Violation("allergy_reconciliation_required",List.of("ALLERGY_UNKNOWN"));
   if(Safety.allergiesAsOf(db,al.getFirst()).plus(java.time.Duration.ofHours(FacilitySettings.governed(db,"allergy_max_age_hours"))).isBefore(db.clock.instant()))
    throw new Violation("allergy_reconciliation_required",List.of("ALLERGY_OUTDATED"));
   @SuppressWarnings("unchecked") List<String> allergens=(List<String>)al.getFirst().get("allergenCodes");
   @SuppressWarnings("unchecked") List<String> excluded=(List<String>)cur.get("excludedAllergens");
   if(!excluded.containsAll(allergens))throw new Violation("allergen_not_excluded",
    allergens.stream().filter(x->!excluded.contains(x)).toList());
   // Refused with the words themselves, so that the screen can show what has to be confirmed. Another version than the one read counts as not confirmed.
   if(words!=null&&!al.getFirst().get("sourceVersion").toString().equals(String.valueOf(r.confirmedAllergyVersion())))
    throw new Violation("allergy_words_confirmation_required",words);
   Instant effTo=cur.get("effectiveTo")==null?null:Instant.parse((String)cur.get("effectiveTo"));
   if(effTo!=null&&!effTo.isAfter(db.clock.instant()))throw new Violation("invalid_effective_window");
   UUID sup=(UUID)cur.get("supersedesId");
   List<Map<String,Object>> existing=db.rows("SELECT id,version FROM medicuria_nutrition.dietary_orders WHERE patient_ref=? AND status='APPROVED' FOR UPDATE",patient);
   if(!existing.isEmpty()){
    UUID eid=(UUID)existing.getFirst().get("id");
    if(!eid.equals(sup))throw new Violation("approved_order_exists");
    long ev=((Number)existing.getFirst().get("version")).longValue();
    db.jdbc.update("UPDATE medicuria_nutrition.dietary_orders SET status='SUPERSEDED',version=version+1,updated_at=clock_timestamp() WHERE id=?",eid);
    db.audit(a,cmd,"ORDER",eid,"SUPERSEDE","APPROVED","SUPERSEDED",ev+1,m("supersededBy",id.toString()));
    holdMeals(a,cmd,eid,"ORDER_SUPERSEDED");
   }else if(sup!=null){
    // the order being amended was cancelled/revoked meanwhile: an amendment cannot silently reinstate it
    throw new Violation("amended_order_no_longer_current");
   }
   db.jdbc.update("UPDATE medicuria_nutrition.dietary_orders SET status='APPROVED',approver_id=?,own_approval_allowed=?,approved_at=clock_timestamp(),"+
    "reconciled_allergy_version=?,allergy_words_confirmed=?,reconciled_at=clock_timestamp(),version=version+1,updated_at=clock_timestamp() WHERE id=?",
    a.id(),ownAllowed,((Number)al.getFirst().get("sourceVersion")).longValue(),words==null?null:words.toArray(new String[0]),id);
   long v=r.expectedVersion()+1;
   db.audit(a,cmd,"ORDER",id,"APPROVE","PRESCRIBED","APPROVED",v,m("allergyVersion",al.getFirst().get("sourceVersion"),"confirmedInWords",words!=null));
   return new Reply(200,order(id));
  });
 }

 public Reply cancel(Actor a,UUID cmd,UUID id,TransitionRequest r){
  a.require(Perm.ORDER_CANCEL);return terminate(a,cmd,id,r,"CANCELLED","CANCEL");
 }
 public Reply revoke(Actor a,UUID cmd,UUID id,TransitionRequest r){
  a.require(Perm.ORDER_REVOKE);return terminate(a,cmd,id,r,"REVOKED","REVOKE");
 }
 /** Common end of an order (cancel or revoke), with a reason. Meals planned from an approved order are stopped. */
 private Reply terminate(Actor a,UUID cmd,UUID id,TransitionRequest r,String target,String action){
  return db.command(a,cmd,"ORDER_"+action+"|"+id,r,()->{
   if(r.reason()==null||r.reason().isBlank()||r.reason().length()>300)throw new Violation("reason_required");
   Map<String,Object> cur=lock(id,r.expectedVersion());
   OrderStatus from=OrderStatus.valueOf((String)cur.get("status"));
   if(!from.canMoveTo(OrderStatus.valueOf(target))||(target.equals("REVOKED")&&from!=OrderStatus.APPROVED))
    throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE medicuria_nutrition.dietary_orders SET status=?,status_reason=?,version=version+1,updated_at=clock_timestamp() WHERE id=?",
    target,r.reason(),id);
   db.audit(a,cmd,"ORDER",id,action,from.name(),target,r.expectedVersion()+1,m("reason",r.reason()));
   if(from==OrderStatus.APPROVED)holdMeals(a,cmd,id,"ORDER_"+target);
   return new Reply(200,order(id));
  });
 }

 /** Any not-yet-delivered meal built on this order is held immediately; undelivered trays go to EXCEPTION. */
 void holdMeals(Actor a,UUID cmd,UUID orderId,String reason){
  for(Map<String,Object> meal:db.rows("SELECT id,status,version FROM medicuria_nutrition.meal_services WHERE order_id=? "+
    "AND status IN ('PLANNED','PREPARED','DISPATCHED') FOR UPDATE",orderId))holdOne(a,cmd,meal,reason);
 }

 /**
  * Review trigger for bed moves, discharge, newly active fasting and changed allergy information (UI/UX M26 workflow).
  * With a forced reason every undelivered meal of the patient is held; otherwise the same pure time-of-use safety gate
  * used at plan/load/dispatch/delivery is applied and only meals that no longer pass are held (fail closed).
  */
 void reviewOpenMeals(Actor a,UUID cmd,UUID patient,String forcedReason){
  for(Map<String,Object> meal:db.rows("SELECT * FROM medicuria_nutrition.meal_services WHERE patient_ref=? "+
    "AND status IN ('PLANNED','PREPARED','DISPATCHED') FOR UPDATE",patient)){
   String reason=forcedReason;
   if(reason==null){
    List<String> block=safety.forMeal(a,meal);
    if(block.isEmpty())continue;
    reason=block.getFirst();
   }
   holdOne(a,cmd,meal,reason);
  }
 }

 /** Stops one meal and any tray of it that is loaded or on its way. */
 private void holdOne(Actor a,UUID cmd,Map<String,Object> meal,String reason){
  {
   UUID mid=(UUID)meal.get("id");long v=((Number)meal.get("version")).longValue()+1;
   db.jdbc.update("UPDATE medicuria_nutrition.meal_services SET status='HELD',hold_reason=?,version=version+1,updated_at=clock_timestamp() WHERE id=?",reason,mid);
   db.audit(a,cmd,"MEAL",mid,"HOLD",(String)meal.get("status"),"HELD",v,m("reason",reason));
   for(Map<String,Object> t:db.rows("SELECT id,status,version FROM medicuria_nutrition.trays WHERE meal_service_id=? AND status IN ('LOADED','IN_TRANSIT') FOR UPDATE",mid)){
    long tv=((Number)t.get("version")).longValue()+1;
    db.jdbc.update("UPDATE medicuria_nutrition.trays SET status='EXCEPTION',version=version+1,updated_at=clock_timestamp() WHERE id=?",t.get("id"));
    db.audit(a,cmd,"TRAY",(UUID)t.get("id"),"EXCEPTION",(String)t.get("status"),"EXCEPTION",tv,m("reason",reason));
   }
  }
 }

 // ------------------------------------------------------------------ persisted expiry (fenced sweep)
 public record SweepRequest(Integer limit){}
 static final int SWEEP_DEFAULT=100,SWEEP_MAX=500;

 /**
  * Persists EXPIRED for APPROVED orders whose effective window has ended. Read-time evaluation (Domain.evaluate, DIET_EXPIRED) stays the
  * authority and keeps failing closed whether or not this sweep has run; the sweep only makes the stored state and the holds match.
  * Fenced: rows are claimed FOR UPDATE SKIP LOCKED, so concurrent sweeps (or a racing revoke/cancel/supersede, which lock the same row) never
  * expire an order twice; a row that is no longer APPROVED is not selected. Idempotent: an expired order is never selected again.
  * Each expiry writes one audit event + outbox event (m26.order.expire) and holds undelivered meals/trays in the same transaction.
  */
 public Reply expireDue(Actor a,UUID cmd,SweepRequest r){
  a.require(Perm.ORDER_EXPIRE);
  int limit=r==null||r.limit()==null?SWEEP_DEFAULT:r.limit();
  if(limit<1||limit>SWEEP_MAX)throw new Violation("invalid_limit");
  return db.command(a,cmd,"ORDER_EXPIRY_SWEEP",new SweepRequest(limit),()->{
   java.sql.Timestamp now=Timestamp(db.clock.instant());
   List<Map<String,Object>> due=db.rows("SELECT id,version,effective_to FROM medicuria_nutrition.dietary_orders WHERE status='APPROVED' "+
    "AND effective_to IS NOT NULL AND effective_to<=? ORDER BY effective_to,id LIMIT ? FOR UPDATE SKIP LOCKED",now,limit);
   List<String> ids=new ArrayList<>();
   for(Map<String,Object> o:due){
    UUID id=(UUID)o.get("id");long v=((Number)o.get("version")).longValue()+1;
    int n=db.jdbc.update("UPDATE medicuria_nutrition.dietary_orders SET status='EXPIRED',status_reason='EFFECTIVE_WINDOW_ENDED',"+
     "version=version+1,updated_at=clock_timestamp() WHERE id=? AND status='APPROVED'",id);
    if(n!=1)continue;
    db.audit(a,cmd,"ORDER",id,"EXPIRE","APPROVED","EXPIRED",v,m("effectiveTo",o.get("effectiveTo"),"trigger","SWEEP"));
    holdMeals(a,cmd,id,"ORDER_EXPIRED");
    ids.add(id.toString());
   }
   long remaining=db.jdbc.queryForObject("SELECT count(*) FROM medicuria_nutrition.dietary_orders WHERE status='APPROVED' "+
    "AND effective_to IS NOT NULL AND effective_to<=?",Long.class,now);
   return new Reply(200,m("expired",ids.size(),"orderIds",ids,"remaining",remaining));
  });
 }

 private Map<String,Object> lock(UUID id,long expected){
  List<Map<String,Object>> r=db.rows("SELECT * FROM medicuria_nutrition.dietary_orders WHERE id=? FOR UPDATE",id);
  if(r.isEmpty())throw new Violation("not_found");
  if(((Number)r.getFirst().get("version")).longValue()!=expected)throw new Violation("stale_version");
  return r.getFirst();
 }
 private Map<String,Object> order(UUID id){return db.one("SELECT * FROM medicuria_nutrition.dietary_orders WHERE id=?",id);}

 public Map<String,Object> get(Actor a,UUID id){
  a.require(Perm.ORDER_READ);
  return db.scoped(a,()->order(id));
 }
 public List<Map<String,Object>> history(Actor a,UUID id){
  a.require(Perm.ORDER_READ);
  return db.scoped(a,()->{
   order(id);
   return db.rows("SELECT event_id,action,from_status,to_status,aggregate_version,actor_id,details,occurred_at FROM "+
    "medicuria_nutrition.audit_events WHERE aggregate_type='ORDER' AND aggregate_id=? ORDER BY occurred_at,event_id",id);
  });
 }
 /** Diet orders by patient and status, last changed first. */
 public Map<String,Object> list(Actor a,UUID patient,String status,int page,int size){
  a.require(Perm.ORDER_READ);
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  if(status!=null)Domain.parse(OrderStatus.class,status,"status");
  return db.scoped(a,()->{
   List<Object> args=new ArrayList<>();StringBuilder w=new StringBuilder(" WHERE true");
   if(patient!=null){w.append(" AND patient_ref=?");args.add(patient);}
   if(status!=null){w.append(" AND status=?");args.add(status);}
   long total=db.jdbc.queryForObject("SELECT count(*) FROM medicuria_nutrition.dietary_orders"+w,Long.class,args.toArray());
   args.add(size);args.add((long)page*size);
   return db.pageOf(db.rows("SELECT * FROM medicuria_nutrition.dietary_orders"+w+" ORDER BY updated_at DESC,id LIMIT ? OFFSET ?",args.toArray()),page,size,total);
  });
 }
}
