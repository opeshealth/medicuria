package org.medicuria.medication;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.safety.SafetyRefused;

/**
 * M08 value types and shape validation. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 * The shape follows HL7 FHIR R4 MedicationRequest. A standard shapes the data here and never supplies a clinical value: there is no drug list, dose limit, unit table, route list or reason vocabulary in this
 * class. Codes are references (system + code) validated through M30 by {@link MedicationPorts.DrugReferencePort}. Numbers are exact decimals: no rounding, no unit conversion.
 */
public final class MedicationModel {
 private MedicationModel(){}
 public static final String MODULE="M08",ENTITY_TYPE="medication_order",INPUT_ACTIVE_ORDERS="medication.active_orders",INPUT_RECONCILED="medication.reconciled_history",RECON_ENTITY="medication_reconciliation";
 /** Facility-wide pharmacy, release and ward work. Held IN ADDITION to the capability of the action, as M11 does with lab:facility. Without it a session reaches only the patients of its own care list, and an empty list is no patient (PatientCareScopePort). */
 public static final String FACILITY="medication:facility";
 public static boolean inScope(org.medicuria.security.TrustedAccessContext a,UUID patient){return a.capabilities().contains(FACILITY)||a.permittedPatientIds().contains(patient);}
 public static final Set<String> PRIORITIES=Set.of("routine","urgent","asap","stat"),SOURCES=Set.of("REPORTED","PRESCRIBED","EXTERNAL"),DISPOSITIONS=Set.of("CONTINUE","CHANGE","STOP","UNRESOLVED"),
  STOP_OUTCOMES=Set.of("HANDOVER_DID_NOT_OCCUR","HANDOVER_OCCURRED","GIVEN_IN_ERROR");
 public static final Set<String> TRANSITIONS=Set.of("HOLD","COMPLETE","DISCONTINUE","CANCEL");
 private static final Pattern DECIMAL=Pattern.compile("^[0-9]{1,12}(\\.[0-9]{1,6})?$"),SYSTEM=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9:/_.\\-]{0,199}$"),CODE=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._\\-/%{}\\[\\]]{0,63}$");
 public static final Pattern REASON=Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$"),DIGEST=Pattern.compile("^[0-9a-f]{64}$");

 public record Coding(String system,String code){}
 /** value is an exact decimal, unit a coded reference. */
 public record Quantity(BigDecimal value,String unitSystem,String unitCode){
  public Map<String,Object> json(){Map<String,Object> m=new LinkedHashMap<>();m.put("value",value.stripTrailingZeros().toPlainString());m.put("unitSystem",unitSystem);m.put("unitCode",unitCode);return m;}
  public boolean sameUnit(Quantity o){return unitSystem.equals(o.unitSystem)&&unitCode.equals(o.unitCode);}
 }
 public record OrderInput(UUID patientId,UUID encounterId,UUID formularyEntryId,long formularyVersion,String priority,Quantity dose,Coding route,Coding frequency,boolean asNeeded,Quantity duration,Quantity dispense,UUID indicationDiagnosisId,String indicationText,Quantity weight){}
 /** controlled: the formulary marked the medicine as controlled when the order was written; false says nothing about older orders, whose names the database checks (V1390). */
 public record OrderContent(OrderInput in,String display,String formSystem,String formCode,boolean highAlert,boolean controlled){
  public OrderContent(OrderInput in,String display,String formSystem,String formCode,boolean highAlert){this(in,display,formSystem,formCode,highAlert,false);}
 }
 public record ReconLine(String sourceType,String sourceRef,UUID formularyEntryId,Long formularyVersion,String reportedText,String doseText,Instant lastDoseAt,boolean discrepancy,String discrepancyNote,String disposition){}

 /** A positive quantity written as a plain decimal. Refuses anything else and never rounds. */
 public static BigDecimal decimal(String s){
  if(s==null||!DECIMAL.matcher(s).matches())throw new SafetyRefused("invalid_quantity");
  BigDecimal v=new BigDecimal(s);
  if(v.signum()<=0)throw new SafetyRefused("invalid_quantity");
  return v;
 }
 public static Quantity quantity(String value,String system,String code){
  BigDecimal v=decimal(value);
  coding(system,code,"invalid_quantity");
  return new Quantity(v,system,code);
 }
 private static void coding(String system,String code,String refusal){if(system==null||code==null||!SYSTEM.matcher(system).matches()||!CODE.matcher(code).matches())throw new SafetyRefused(refusal);}
 private static String text(String v,int max,String refusal){
  if(v==null)return null;
  String t=v.strip();
  if(t.isEmpty()||t.length()>max||t.chars().anyMatch(ch->ch<32||ch==127))throw new SafetyRefused(refusal);
  return t;
 }
 public static String reason(String code){if(code==null||!REASON.matcher(code).matches())throw new SafetyRefused("reason_required");return code;}

 /** Checks the shape of an order: medicine, dose, route, frequency, priority, and a diagnosis or a written indication. Whether the dose is safe is decided by the rules, not here. */
 public static OrderInput validate(OrderInput o){
  if(o==null||o.patientId()==null||o.encounterId()==null||o.formularyEntryId()==null||o.formularyVersion()<1||o.dose()==null)throw new SafetyRefused("invalid_order");
  if(o.priority()==null||!PRIORITIES.contains(o.priority()))throw new SafetyRefused("invalid_order");
  if(o.route()==null||o.frequency()==null)throw new SafetyRefused("invalid_order");
  coding(o.route().system(),o.route().code(),"invalid_order");coding(o.frequency().system(),o.frequency().code(),"invalid_order");
  String indication=text(o.indicationText(),400,"invalid_order");
  if(o.indicationDiagnosisId()==null&&indication==null)throw new SafetyRefused("invalid_order");
  return new OrderInput(o.patientId(),o.encounterId(),o.formularyEntryId(),o.formularyVersion(),o.priority(),o.dose(),o.route(),o.frequency(),o.asNeeded(),o.duration(),o.dispense(),o.indicationDiagnosisId(),indication,o.weight());
 }
 /** Checks reconciliation lines. Each line names either a formulary entry with its version or the medicine in the patient's own words, never both; a discrepancy needs a note. */
 public static List<ReconLine> validateLines(List<ReconLine> in){
  if(in==null||in.isEmpty()||in.size()>50)throw new SafetyRefused("invalid_reconciliation");
  List<ReconLine> out=new ArrayList<>();
  for(ReconLine l:in){
   if(l==null||l.sourceType()==null||!SOURCES.contains(l.sourceType())||l.disposition()==null||!DISPOSITIONS.contains(l.disposition()))throw new SafetyRefused("invalid_reconciliation");
   boolean ref=l.formularyEntryId()!=null,version=l.formularyVersion()!=null&&l.formularyVersion()>=1;
   String reported=text(l.reportedText(),400,"invalid_reconciliation"),note=text(l.discrepancyNote(),400,"invalid_reconciliation");
   if(ref!=version||ref==(reported!=null)||(l.discrepancy()&&note==null))throw new SafetyRefused("invalid_reconciliation");
   out.add(new ReconLine(l.sourceType(),text(l.sourceRef(),128,"invalid_reconciliation"),l.formularyEntryId(),l.formularyVersion(),reported,text(l.doseText(),200,"invalid_reconciliation"),l.lastDoseAt(),l.discrepancy(),note,l.disposition()));
  }
  return List.copyOf(out);
 }

 /** Canonical request fingerprint for same-key-different-request detection. */
 public static String fingerprint(Object... parts){
  try{
   MessageDigest d=MessageDigest.getInstance("SHA-256");
   for(Object p:parts){d.update(String.valueOf(p).getBytes(StandardCharsets.UTF_8));d.update((byte)0);}
   return HexFormat.of().formatHex(d.digest());
  }catch(java.security.NoSuchAlgorithmException e){throw new SafetyRefused("unavailable");}
 }

 /** The FHIR R4 status for a lifecycle state. */
 public static String fhirStatus(String status){
  return switch(status){case "DRAFT"->"draft";case "AUTHORIZED"->"active";case "HELD"->"on-hold";case "COMPLETED"->"completed";case "DISCONTINUED"->"stopped";case "CANCELLED"->"cancelled";default->"unknown";};
 }
 private static Map<String,Object> quantityFhir(Quantity q){BigDecimal v=q.value().stripTrailingZeros();if(v.scale()<0)v=v.setScale(0);Map<String,Object> m=new LinkedHashMap<>();m.put("value",v);m.put("system",fhirSystem(q.unitSystem()));m.put("code",q.unitCode());return m;}
 private static final Pattern URI=Pattern.compile("^[A-Za-z][A-Za-z0-9+.\\-]*:.+$");
 /** Coding.system and Quantity.system are URIs in FHIR R4. A hospital list named by a plain label is written as this hospital's own URN; an address stays as it is. */
 public static String fhirSystem(String system){return system==null||URI.matcher(system).matches()?system:"urn:medicuria:code-system:"+system;}
 /** A FHIR R4 CodeableConcept. No name is stored beside these codes, so the code itself is the readable text; an empty property is left out, never written as null. */
 public static Map<String,Object> fhirConcept(String system,String code,String text){
  Map<String,Object> m=new LinkedHashMap<>();
  if(code!=null){Map<String,Object> g=new LinkedHashMap<>();if(system!=null)g.put("system",fhirSystem(system));g.put("code",code);if(text!=null)g.put("display",text);m.put("coding",List.of(g));}
  String words=text!=null?text:code;
  if(words!=null)m.put("text",words);
  return m;
 }
 private static Map<String,Object> concept(Coding c){return fhirConcept(c.system(),c.code(),null);}
 /**
  * The order as a FHIR R4 MedicationRequest. medicationReference points at the M30 entry and version. Quantity.value is a JSON number carrying the exact stored digits, as FHIR R4 decimal requires.
  */
 public static Map<String,Object> fhir(UUID orderId,String status,OrderContent c,UUID prescriber,Instant authoredOn){
  OrderInput o=c.in();
  Map<String,Object> r=new LinkedHashMap<>();
  r.put("resourceType","MedicationRequest");r.put("id",orderId.toString());r.put("identifier",List.of(Map.of("system","urn:medicuria:medication-order","value",orderId.toString())));r.put("status",fhirStatus(status));r.put("intent","order");r.put("priority",o.priority());
  r.put("medicationReference",Map.of("reference","urn:medicuria:m30:formulary-entry/"+o.formularyEntryId()+"/_version/"+o.formularyVersion(),"display",c.display()));
  r.put("subject",Map.of("reference","Patient/"+o.patientId()));r.put("encounter",Map.of("reference","Encounter/"+o.encounterId()));
  r.put("authoredOn",authoredOn.toString());r.put("requester",Map.of("reference","Practitioner/"+prescriber));
  if(o.indicationDiagnosisId()!=null)r.put("reasonReference",List.of(Map.of("reference","Condition/"+o.indicationDiagnosisId())));
  if(o.indicationText()!=null)r.put("reasonCode",List.of(Map.of("text",o.indicationText())));
  Map<String,Object> dosage=new LinkedHashMap<>();
  dosage.put("asNeededBoolean",o.asNeeded());
  dosage.put("timing",Map.of("code",concept(o.frequency())));
  dosage.put("route",concept(o.route()));
  dosage.put("doseAndRate",List.of(Map.of("doseQuantity",quantityFhir(o.dose()))));
  r.put("dosageInstruction",List.of(dosage));
  if(o.dispense()!=null||o.duration()!=null){
   Map<String,Object> d=new LinkedHashMap<>();
   if(o.dispense()!=null)d.put("quantity",quantityFhir(o.dispense()));
   if(o.duration()!=null)d.put("expectedSupplyDuration",quantityFhir(o.duration()));
   r.put("dispenseRequest",d);
  }
  return r;
 }
}
