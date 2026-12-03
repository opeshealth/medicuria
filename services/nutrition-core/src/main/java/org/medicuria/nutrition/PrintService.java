package org.medicuria.nutrition;

import static org.medicuria.nutrition.Db.m;

import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.nutrition.domain.Domain.*;

/**
 * Server-side data models for the dietary print templates HT-REH-001 (therapeutic diet order) and HT-REH-002 (meal distribution and tray
 * verification) of apps/web/app/ui/printables/catalog-reh.json. This is DATA ONLY: it never renders, signs, issues or sends a document.
 * The issuance gate stays authoritative (apps/web/app/ui/printables/issuance-gate.ts): both templates are BLANK_SPECIMEN_UNAPPROVED, so every
 * model is marked SAMPLE_ONLY and issuable=false with explicit blockers, whatever the order/tray state. Nothing here records a clinical or
 * legal approval. Fields M26 does not hold are returned as null with source NOT_HELD_BY_M26 (never invented). Labels equal the catalog field
 * names exactly; the binding is declared in apps/web/app/ui/printables/data-bindings-m26.json and checked by tests on both sides.
 */
@Service
public class PrintService {
 public static final String TEMPLATE_STATUS="BLANK_SPECIMEN_UNAPPROVED";
 public static final String WATERMARK="SAMPLE_ONLY";
 static final List<String> BLOCKERS=List.of("templateApprovalNotRecorded","clinicalApproval","independentReviewCompleted",
  "legalReviewNotRecorded","productionIssuanceServiceNotImplemented");
 private final Db db;
 private final Safety safety;
 private final ConsentEnforcement consent;
 public PrintService(Db db,Safety safety,ConsentEnforcement consent){this.db=db;this.safety=safety;this.consent=consent;}

 private static Map<String,Object> field(String label,Object value,String source){
  return m("label",label,"value",value,"source",value==null?"NOT_HELD_BY_M26":source);
 }
 private static Map<String,Object> section(String id,String heading,List<Map<String,Object>> fields){
  return m("id",id,"heading",heading,"fields",fields);
 }
 private static Map<String,Object> envelope(String templateId,String title,List<String> extraBlockers,Object sections){
  List<String> blockers=new ArrayList<>(BLOCKERS);blockers.addAll(extraBlockers);
  return m("templateId",templateId,"templateName",title,"templateStatus",TEMPLATE_STATUS,"watermark",WATERMARK,
   "issuable",false,"blockers",blockers,"sections",sections);
 }
 private static String str(Object o){return o==null?null:o.toString();}

 /** HT-REH-001 from one dietary order (m26:order_read). */
 public Map<String,Object> dietOrder(Actor a,UUID orderId){
  a.require(Perm.ORDER_READ);
  return db.scoped(a,()->{
   Map<String,Object> o=db.one("SELECT * FROM medicuria_nutrition.dietary_orders WHERE id=?",orderId);
   consent.require(a,(UUID)o.get("patientRef"),"nutrition.print.order");
   List<String> extra=new ArrayList<>();
   if(!"APPROVED".equals(o.get("status")))extra.add("ORDER_NOT_CURRENT_APPROVED:"+o.get("status"));
   var s01=section("s01","Diet",List.of(
    field("Approved diet code",m("dietCategory",o.get("dietCategory"),"texture",o.get("texture")),"dietary_orders"),
    field("Indication and duration",m("effectiveFrom",o.get("effectiveFrom"),"effectiveTo",o.get("effectiveTo"),
     "specialInstructions",o.get("specialInstructions")),"dietary_orders")));
   var s02=section("s02","Safety",List.of(
    field("Allergy and swallowing assessment",m("excludedAllergens",o.get("excludedAllergens"),"restrictions",o.get("restrictions"),
     "reconciledAllergyVersion",o.get("reconciledAllergyVersion")),"dietary_orders"),
    field("Religious/cultural preferences",null,null)));
   var s03=section("s03","Delivery",List.of(
    field("Kitchen notification and clinician",m("orderStatus",o.get("status"),"version",o.get("version"),
     "prescriberId",str(o.get("prescriberId")),"approverId",str(o.get("approverId")),"approvedAt",o.get("approvedAt")),"dietary_orders")));
   Map<String,Object> out=envelope("HT-REH-001","Therapeutic diet order",extra,List.of(s01,s02,s03));
   out.put("orderId",orderId.toString());
   return out;
  });
 }

 /** HT-REH-002 from one tray (m26:delivery_read). Includes the time-of-use safety gate result so a blocked meal is visibly blocked. */
 public Map<String,Object> trayVerification(Actor a,UUID trayId){
  a.require(Perm.DELIVERY_READ);
  return db.scoped(a,()->{
   Map<String,Object> t=db.one("SELECT * FROM medicuria_nutrition.trays WHERE id=?",trayId);
   Map<String,Object> meal=db.one("SELECT * FROM medicuria_nutrition.meal_services WHERE id=?",t.get("mealServiceId"));
   UUID patient=(UUID)meal.get("patientRef");
   consent.require(a,patient,"nutrition.print.tray");
   Map<String,Object> pc=db.one("SELECT patient_label,ward_code,bed_code FROM medicuria_nutrition.patient_context WHERE patient_ref=?",patient);
   Map<String,Object> o=db.one("SELECT status,diet_category,texture,restrictions,excluded_allergens FROM medicuria_nutrition.dietary_orders WHERE id=?",meal.get("orderId"));
   List<String> block=safety.forMeal(a,meal);
   List<String> extra=new ArrayList<>();
   for(String b:block)extra.add("SAFETY:"+b);
   boolean confirmed=patient.equals(t.get("identityConfirmedRef"));
   String ts=(String)t.get("status");
   var s01=section("s01","Meal",List.of(
    field("Date and ward",m("mealDate",meal.get("mealDate"),"mealType",meal.get("mealType"),"ward",meal.get("wardCode")),"meal_services"),
    field("Prescribed diet",m("dietCategory",o.get("dietCategory"),"texture",o.get("texture"),"orderStatus",o.get("status")),"dietary_orders")));
   var s02=section("s02","Verification",List.of(
    field("Patient and tray matching",m("patientLabel",pc.get("patientLabel"),"bed",pc.get("bedCode"),"trayCode",t.get("trayCode"),
     "identityMethod",t.get("identityMethod"),"identityConfirmedAtDelivery",confirmed),"trays"),
    field("Restrictions",m("restrictions",o.get("restrictions"),"excludedAllergens",o.get("excludedAllergens"),
     "safetyBlocks",block),"dietary_orders")));
   var s03=section("s03","Delivery",List.of(
    field("Time",m("dispatchedAt",t.get("dispatchedAt"),"deliveredAt",t.get("deliveredAt"),"acknowledgedAt",t.get("acknowledgedAt")),"trays"),
    field("Staff and unserved tray",m("dispatchedBy",str(t.get("dispatchedBy")),"deliveredBy",str(t.get("deliveredBy")),
     "acknowledgedBy",str(t.get("acknowledgedBy")),"trayStatus",ts,"unserved",!List.of("DELIVERED","ACKNOWLEDGED").contains(ts)),"trays")));
   Map<String,Object> out=envelope("HT-REH-002","Meal distribution and tray verification",extra,List.of(s01,s02,s03));
   out.put("trayId",trayId.toString());
   return out;
  });
 }
}
