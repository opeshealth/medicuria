package org.medicuria.operations.domain;

import java.util.*;

/**
 * M22 fail-closed medication boundary. M22 is general (non-medication) stores; medication, IV fluids, medical gases
 * and sterile clinical consumables belong to the separately-authorised M13 and must never enter this ledger.
 * This guard is deliberately minimal: it does NOT define a pharmacy classification. It only
 *  (1) refuses any item flagged as medication or carrying a medication-like class, and
 *  (2) requires new items to declare a class from a small closed list of clearly non-medication store classes.
 * Items registered before this guard have no class and are treated as GENERAL_SUPPLIES (default safe),
 * but an explicit medication flag/class on them is still refused. Stable error codes:
 * m22_medication_item_refused, m22_stock_class_not_allowed, m22_stock_class_required.
 * The closed list is provisional pending reviewer decisions (docs/M22_MEDICATION_BOUNDARY_GUARD.md).
 */
public final class StockClassGuard {
 private StockClassGuard(){}
 public static final String DEFAULT_CLASS="GENERAL_SUPPLIES";
 public static final Set<String> NON_MEDICATION_CLASSES=Set.of(
  "GENERAL_SUPPLIES","HOUSEKEEPING","LINEN","STATIONERY","MAINTENANCE_SPARES","LABORATORY_SUPPLIES");
 private static final List<String> MEDICATION_TOKENS=List.of(
  "MEDIC","PHARM","DRUG","SYRINGE","DRESSING","IV_","INFUSION","GAS","NARCOTIC","CONTROLLED","VACCINE","STERILE");

 /**
  * Advisory only (never refuses): the medication-like tokens found in free text such as an item title or SKU.
  * Used by the read-only classification-review report so a reviewer can see items whose NAME looks clinical even though
  * the declared class is non-medication. It makes no classification decision.
  */
 public static List<String> advisoryTokens(String text){
  if(text==null)return List.of();
  String t=text.toUpperCase(Locale.ROOT);
  List<String> hits=new ArrayList<>();
  for(String tok:MEDICATION_TOKENS)if(t.contains(tok))hits.add(tok);
  return hits;
 }
 /** Regex (PostgreSQL ~) equivalent to {@link #advisoryTokens} for set-based scans. */
 public static String advisoryRegex(){return "("+String.join("|",MEDICATION_TOKENS)+")";}

 /** Guard for a persisted row read as jsonb text projections (fields->>'medication', fields->>'stockClass'). */
 public static void checkStored(String medicationText,String stockClass){
  Map<String,Object> m=new HashMap<>();
  if(medicationText!=null)m.put("medication","false".equals(medicationText)?Boolean.FALSE:medicationText);
  if(stockClass!=null)m.put("stockClass",stockClass);
  check(m,false);
 }

 /** Validates declared item fields. {@code registering} additionally requires an explicit class. */
 public static void check(Map<String,Object> fields,boolean registering){
  Objects.requireNonNull(fields);
  if(fields.containsKey("medication")&&!Boolean.FALSE.equals(fields.get("medication")))
   throw new WorkflowViolation("m22_medication_item_refused");
  Object cls=fields.get("stockClass");
  if(cls==null){
   if(registering)throw new WorkflowViolation("m22_stock_class_required");
   return;
  }
  String c=cls instanceof String s?s.trim().toUpperCase(Locale.ROOT):"";
  if(NON_MEDICATION_CLASSES.contains(c)&&cls.equals(c))return;
  for(String t:MEDICATION_TOKENS)if(c.contains(t))throw new WorkflowViolation("m22_medication_item_refused");
  throw new WorkflowViolation("m22_stock_class_not_allowed");
 }
}
