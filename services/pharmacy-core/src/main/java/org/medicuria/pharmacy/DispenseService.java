package org.medicuria.pharmacy;

import static org.medicuria.pharmacy.Db.S;
import static org.medicuria.pharmacy.Db.m;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;
import org.medicuria.pharmacy.ReleaseAuthority.*;

/**
 * Dispensing lifecycle (architecture v2.1 section 22.2): reserve, request release, prepare, consume, hand over, reconcile. A reservation is never permission.
 * The M08 port is only called with no transaction open. H03: one handover per dispense id, and a lost response never produces a second ticket or a repeat dispense.
 */
@Service
public class DispenseService {
 /** quantity is the value of the FHIR-style {value,unitSystem,unitCode}; unit is the M13 stock label and must equal unitCode. M08 supplies both unit fields; none is ever inferred here. */
 public record OrderFeed(UUID patientRef,String patientLabel,long orderVersion,String productCode,String quantity,String unit,String unitSystem,String unitCode,String priority,String status,UUID sourceEventId,String sourceStatus){
  /** sourceStatus is the prescriber's own word for the order state; absent from an older relay. */
  public OrderFeed(UUID patientRef,String patientLabel,long orderVersion,String productCode,String quantity,String unit,String unitSystem,String unitCode,String priority,String status,UUID sourceEventId){this(patientRef,patientLabel,orderVersion,productCode,quantity,unit,unitSystem,unitCode,priority,status,sourceEventId,null);}
 }
 public record ConfirmStop(String whatWasDone){}
 /**
  * doseValue, doseUnitCode and quantity belong to the NEW medicine: how much of it the patient takes each time, and how much of it is given in all. Another
  * strength never keeps the old figures. They are asked for every change; the reply to a request without them is substitution_dose_required.
  */
 public record NewSubstitution(String substituteProductCode,String reason,String doseValue,String doseUnitCode,String quantity){
  public NewSubstitution(String substituteProductCode,String reason){this(substituteProductCode,reason,null,null,null);}
 }
 public record Decide(boolean approve){}
 /** restFollows: the rest of what the person asked comes from the next batch in the same action, so this part needs no "why less" reason. */
 public record Reserve(UUID orderRef,String productCode,String quantity,String unit,String locationCode,UUID substitutionId,String partialReasonCode,Boolean restFollows){
  public Reserve(UUID orderRef,String productCode,String quantity,String unit,String locationCode,UUID substitutionId,String partialReasonCode){this(orderRef,productCode,quantity,unit,locationCode,substitutionId,partialReasonCode,null);}
  public Reserve(UUID orderRef,String productCode,String quantity,String unit,String locationCode,UUID substitutionId){this(orderRef,productCode,quantity,unit,locationCode,substitutionId,null);}
 }
 /** hold: nothing is given until the answer is read; the pharmacist lifts the hold afterwards. */
 public record AskDoctor(String reasonCode,String message,UUID dispenseId,Boolean hold){
  public AskDoctor(String reasonCode,String message,UUID dispenseId){this(reasonCode,message,dispenseId,null);}
 }
 public record ReplyQuestion(String reply){}
 public record HoldOrder(String reason,UUID dispenseId){}
 public record ReleaseHold(String reason){}
 public record SaveNote(String note){}
 public record ReviewDecision(String decision,String note,UUID dispenseId){}
 public record Prepare(List<String> checks){}
 /** The drawn "Release reserved stock" asks why. Optional in the contract, so an older caller still works; the screen requires it. */
 public record ReleaseReservation(String reason){}
 /**
  * What the person who asks for the release says they checked. Every field is optional, so an older caller still works until one of them is needed; then
  * the refusal names it. allergyUnreadAcknowledged: the allergy record could not be read and they checked the allergies themselves.
  * allergyReason: why the medicine can be given although an allergy is on record (3 to 600 letters); kept in the audit record of the release.
  * substituteCheckDigest: the result of the changed medicine's check that they read ({@link #substituteCheck}).
  */
 public record ReleaseRequest(Boolean allergyUnreadAcknowledged,String substituteCheckDigest,String substituteOverrideReasonCode,String allergyReason){}
 /**
  * witnessId and witnessProof: the second person and the sign-in service's proof that they typed their own staff ID and PIN for this hand-over ({@link WitnessPin}).
  * occurredAt is the time of the workstation and is only noted in the audit record: the hand-over carries the time of this server.
  * collectedBy (PATIENT, RELATIVE, WARD_STAFF), recipientName and recipientPhone: who took the medicine; optional, so an older caller still works.
  */
 public record Handover(String recipientRef,String recipientCheckCode,String quantity,boolean instructionsAcknowledged,UUID witnessId,String occurredAt,String witnessProof,String collectedBy,String recipientName,String recipientPhone,String paymentOverrideReason){
  public Handover(String recipientRef,String recipientCheckCode,String quantity,boolean instructionsAcknowledged,UUID witnessId,String occurredAt,String witnessProof,String collectedBy,String recipientName,String recipientPhone){this(recipientRef,recipientCheckCode,quantity,instructionsAcknowledged,witnessId,occurredAt,witnessProof,collectedBy,recipientName,recipientPhone,null);}
  public Handover(String recipientRef,String recipientCheckCode,String quantity,boolean instructionsAcknowledged,UUID witnessId,String occurredAt,String witnessProof){this(recipientRef,recipientCheckCode,quantity,instructionsAcknowledged,witnessId,occurredAt,witnessProof,null,null,null);}
  public Handover(String recipientRef,String recipientCheckCode,String quantity,boolean instructionsAcknowledged,UUID witnessId,String occurredAt){this(recipientRef,recipientCheckCode,quantity,instructionsAcknowledged,witnessId,occurredAt,null);}
  /** The request a retry is compared with: after a lost reply the witness types the PIN again, and the new proof is still the same request. */
  Handover request(){return new Handover(recipientRef,recipientCheckCode,quantity,instructionsAcknowledged,witnessId,null,null,collectedBy,recipientName,recipientPhone,paymentOverrideReason);}
 }
 public record StopEvent(UUID sourceEventId,UUID dispenseId){}
 /** stopNumber: which stop of this supply the new check ended, counted from 1. */
 public record StopLift(UUID sourceEventId,UUID dispenseId,Integer stopNumber){}

  private static final Set<String> RELEASABLE=Set.of("RESERVED","RELEASE_REQUESTED","PREPARED","DENIED");
 /** The drawn give-less reasons (5-pharmacy.html: low stock, patient asked for part, doctor changed it, allergy doctor asked), as codes. */
 static final Set<String> DEFAULT_PARTIAL_REASONS=Set.of("LOW_STOCK","PATIENT_ASKED_PART","DOCTOR_CHANGED","ALLERGY_DOCTOR_ASKED");
 /** Governed configuration kind DISPENSING (V562), maker-checker like every pharmacy setting. Key PARTIAL_REASON_REQUIRED, body {"required":true|false};
  *  key PARTIAL_REASONS, body {"codes":[...]}. Until the hospital approves a version, the defaults apply: a reason is required, from {@link #DEFAULT_PARTIAL_REASONS}. */
 public static final String DISPENSING_KIND="DISPENSING",PARTIAL_REASON_REQUIRED="PARTIAL_REASON_REQUIRED",PARTIAL_REASONS_KEY="PARTIAL_REASONS",SECOND_CHECK_SCOPE="SECOND_CHECK_SCOPE",
  COUNSELLING_REQUIRED_FOR="COUNSELLING_REQUIRED_FOR",COUNSELLING_BLOCKS_HANDOVER="COUNSELLING_BLOCKS_HANDOVER",PRESCRIPTION_GROUP_MINUTES="PRESCRIPTION_GROUP_MINUTES",TECHNICIAN_MAY_DISPENSE="TECHNICIAN_MAY_DISPENSE",
  SUBSTITUTION_SECOND_PERSON="SUBSTITUTION_SECOND_PERSON",RECIPIENT_NAME_REQUIRED="RECIPIENT_NAME_REQUIRED",
  MEDICINES_WAIT_FOR_PAYMENT="MEDICINES_WAIT_FOR_PAYMENT";
 /**
  * When a change of medicine needs a second person. NOT_APPROVED_SUBSTITUTE (default): not when the hospital's own approved list names the two medicines
  * as substitutes. The allergy and interaction check of the medicine given runs before the release whatever is chosen here.
  */
 static final Set<String> SUBSTITUTION_RULES=Set.of("ALWAYS","NOT_APPROVED_SUBSTITUTE","NEVER");
 /** When the name of the person who collects is asked, if it is not the patient. Default: for a controlled medicine. */
 static final Set<String> RECIPIENT_NAME_RULES=Set.of("ALWAYS","CONTROLLED","NEVER");
 private static final Set<String> COLLECTORS=Set.of("PATIENT","RELATIVE","WARD_STAFF");
 /** The single code of a DISPENSING setting that carries one, or the default. */
 private String oneCode(String key,Set<String> known,String otherwise){
  Map<String,Object> body=dispensingSetting(key);
  return body!=null&&body.get("codes") instanceof List<?> l&&l.size()==1&&known.contains(String.valueOf(l.getFirst()))?String.valueOf(l.getFirst()):otherwise;
 }
 /** How much of the PRESCRIBED quantity one dispense covers. Different from its own quantity only for a changed medicine (V1580): 5 boxes of 1000 mg can cover 10 of 500 mg. */
 static final String COVERS="coalesce(%s.covers_quantity,%s.quantity)";
 /** What order "o" was given so far. A medicine handed to the wrong person does not count for the right one. */
 static final String SUPPLIED="(SELECT coalesce(sum("+COVERS.formatted("g","g")+"),0) FROM "+S+"dispenses g WHERE g.cell_id=o.cell_id AND g.facility_id=o.facility_id AND g.order_ref=o.order_ref AND g.status IN ('HANDED_OVER','RECONCILED') AND g.given_in_error_at IS NULL)";
 /** The last "not supplied" of order "o" for its present version, while nothing was reserved again since. */
 static final String NOT_SUPPLIED="(SELECT n.record_id FROM "+S+"not_supplied_records n WHERE n.cell_id=o.cell_id AND n.facility_id=o.facility_id AND n.order_ref=o.order_ref AND n.order_version=o.order_version "+
  "AND NOT EXISTS(SELECT 1 FROM "+S+"dispenses x WHERE x.cell_id=o.cell_id AND x.facility_id=o.facility_id AND x.order_ref=o.order_ref AND x.reserved_at>n.recorded_at) ORDER BY n.recorded_at DESC LIMIT 1)";
 /** The reason written when the pharmacy cancels a prescription. It is never in the hospital's list to choose from: only the review writes it. */
 static final String CANCELLED="PHARMACY_CANCELLED";
 private static final String STILL_TO_GIVE="("+SUPPLIED+"<o.quantity AND "+NOT_SUPPLIED+" IS NULL)";
 /** The most prescriptions the waiting list carries. What is over it is counted in waitingTotal, so the screen says that the list is cut. */
 static final int QUEUE_LIMIT=200,QUEUE_DONE_LIMIT=100;
 /** Marks the prescription as supplied when the whole quantity was handed over, and takes the mark away when it no longer is. */
 void settleSupplied(UUID order){
  db.jdbc.update("UPDATE "+S+"order_feed o SET supplied_at=CASE WHEN "+SUPPLIED+">=o.quantity THEN coalesce(o.supplied_at,?) END WHERE o.order_ref=?",db.ts(db.now()),order);
 }
 /** Who is put on the Counselling page when stock is reserved: a medicine new to the patient, a controlled medicine; NONE switches it off. Default: both. */
 static final Set<String> COUNSELLING_CASES=Set.of("NEW_MEDICINE","CONTROLLED","NONE"),DEFAULT_COUNSELLING=Set.of("NEW_MEDICINE","CONTROLLED");
 /** Orders of one patient that arrive within this time share a prescription number (display only). 0 gives every medicine its own number. */
 static final int DEFAULT_PRESCRIPTION_GROUP_MINUTES=60;
 /** How many days before its expiry date a batch is shown as expiring soon. Default 90. */
 public static final String MEDICINE_EXPIRY_WARNING_DAYS="MEDICINE_EXPIRY_WARNING_DAYS";
 static final int DEFAULT_EXPIRY_WARNING_DAYS=90;
 /** Which medicines need a second, different person before the release. Default as drawn (5-pharmacy.html): controlled medicines. ALL adds every medicine; a controlled one always needs it. */
 static final Set<String> SECOND_CHECK_SCOPES=Set.of("CONTROLLED","ALL");
 /** Does the hospital ask a second person for every medicine, not only for those that need a witness? */
 private boolean secondPersonForAll(){
  Map<String,Object> body=dispensingSetting(SECOND_CHECK_SCOPE);
  return body!=null&&body.get("codes") instanceof List<?> l&&l.contains("ALL");
 }
 /** Whether counselling must be done before the hand-over. Default off, as drawn: counselling never blocks the counter. */
 private boolean counsellingBlocksHandover(){
  Map<String,Object> body=dispensingSetting(COUNSELLING_BLOCKS_HANDOVER);
  return body!=null&&Boolean.TRUE.equals(body.get("required"));
 }
 /** Setting MEDICINES_WAIT_FOR_PAYMENT: an outpatient pays before the hand-over. On until the hospital approves a version that says no. */
 private boolean medicinesWaitForPayment(){
  Map<String,Object> body=dispensingSetting(MEDICINES_WAIT_FOR_PAYMENT);
  return body==null||!Boolean.FALSE.equals(body.get("required"));
 }
 /** Why a medicine may be given now ({@code basis}, stamped on the hand-over), or the refusal to answer with. */
 record PaymentGround(boolean required,String basis,String refusal){}
 /** The ground without a decision of the person at the counter. An urgent order, an admitted patient and an emergency never wait; nor does anybody when billing is silent. */
 static PaymentGround paymentGround(boolean asked,boolean urgent,MedicinePayments.Answer answer,UUID patient,Collection<UUID> refs){
  if(!asked)return new PaymentGround(false,"NOT_ASKED",null);
  if(urgent)return new PaymentGround(true,"PAYS_LATER",null);
  if(answer==null)return new PaymentGround(true,"NOT_ANSWERED",null);
  if(answer.later(patient,refs))return new PaymentGround(true,"PAYS_LATER",null);
  String state=paymentState(answer,refs);
  if(MedicinePayments.SETTLED.contains(state))return new PaymentGround(true,"SETTLED",null);
  // Neither billing nor the medication service could say who is admitted or an emergency: such a patient must not be refused.
  if(!answer.laterKnown())return new PaymentGround(true,"NOT_ANSWERED",null);
  return new PaymentGround(true,null,"NO_PRICE".equals(state)||"NOT_CHARGED".equals(state)?"payment_price_missing":"payment_required");
 }
 /** The prescription's own charge answers first; a supply billed when it was prepared answers under its own reference. */
 static String paymentState(MedicinePayments.Answer answer,Collection<UUID> refs){
  String state="NOT_CHARGED";
  for(UUID r:refs){String s=r==null?null:answer.states().get(r);if(s!=null&&!"NOT_CHARGED".equals(s))return s;}
  return state;
 }
 /** Asked before the transaction opens, so a slow billing service never holds a lock. */
 private PaymentGround paymentGround(Actor a,UUID dispense){
  record Facts(boolean asked,boolean urgent,UUID patient,UUID order){}
  Facts f=db.scoped(a,()->{
   Map<String,Object> o=db.one("SELECT o.order_ref,o.patient_ref,"+URGENT+" AS urgent FROM "+S+"dispenses d JOIN "+S+"order_feed o ON o.cell_id=d.cell_id AND o.facility_id=d.facility_id AND o.order_ref=d.order_ref WHERE d.dispense_id=?",dispense);
   return new Facts(medicinesWaitForPayment(),Boolean.TRUE.equals(o.get("urgent")),Db.uuid(o.get("patientRef")),Db.uuid(o.get("orderRef")));
  });
  List<UUID> refs=List.of(f.order(),dispense);
  MedicinePayments.Answer answer=f.asked()&&!f.urgent()?payments.read(a,refs,List.of(f.patient())):null;
  if(answer!=null&&!answer.laterKnown()&&!MedicinePayments.SETTLED.contains(paymentState(answer,refs)))answer=answer.with(f.patient(),authority.paysLater(a,f.order()));
  return paymentGround(f.asked(),f.urgent(),answer,f.patient(),refs);
 }
 /**
  * A pharmacy technician or assistant: may dispense but does not hold the pharmacist's own right to settle exceptions. A person who holds both jobs is a
  * pharmacist here. Recognised by what is missing, so a right that never arrives can only make somebody a technician, never a pharmacist.
  */
 static boolean technician(Actor a){return !a.grants().contains(Perm.EXCEPTION_RESOLVE);}
 /** The steps that stay with a pharmacist whatever the settings say. */
 static void pharmacistOnly(Actor a){if(technician(a))throw new Violation("pharmacist_required");}
 /** Setting TECHNICIAN_MAY_DISPENSE (default yes): the hospital can switch the technician's counter work off. It never adds a right to anybody. */
 private void technicianAllowed(Actor a){
  if(!technician(a))return;
  boolean off=db.scoped(a,()->{Map<String,Object> body=dispensingSetting(TECHNICIAN_MAY_DISPENSE);return body!=null&&Boolean.FALSE.equals(body.get("required"));});
  if(off)throw new Violation("technician_dispensing_off");
 }
 /**
  * Giving a medicine to a patient with an allergy on record is a pharmacist's decision. An allergy record that could not be read is never taken as
  * "no allergy": a technician is refused, and a pharmacist goes on alone once they say that they checked the allergies themselves.
  * A patient who was not assessed passes, with the warning the screen shows to everybody.
  */
 private AllergyRead allergyCheck(Actor a,UUID patient,boolean acknowledged){
  AllergyRead read=authority.allergyRead(a,patient);
  if(technician(a)&&"HAS_ALLERGIES".equals(read.state()))throw new Violation("allergy_needs_pharmacist");
  if(allergyUnread(read)){
   if(technician(a))throw new Violation("allergy_status_unread");
   if(!acknowledged)throw new Violation("allergy_unread_not_acknowledged");
  }
  return read;
 }
 private static boolean allergyUnread(AllergyRead read){return !Set.of("HAS_ALLERGIES","NO_KNOWN_ALLERGIES","NOT_ASSESSED").contains(read.state());}
 /** The patient's other prescriptions in force or on hold, as the prescribing service compares them. Call inside a transaction. */
 private List<Map<String,Object>> otherOrders(UUID order,UUID patient){
  return db.rows("SELECT order_ref,product_code FROM "+S+"order_feed WHERE patient_ref=? AND order_ref<>? AND (status='ACTIVE' OR source_status='HELD') ORDER BY order_ref",patient,order);
 }
 /** Reads the medicines list and the approved interaction list, so it is called with no transaction open. */
 private SubstituteCheck checkSubstitute(Actor a,String product,List<Map<String,Object>> orders,AllergyRead allergy){
  List<MedicineCodes.Entry> list=medicines.entries(a);
  List<SubstituteCheck.Other> others=orders.stream().map(o->{String code=(String)o.get("productCode");return new SubstituteCheck.Other(Db.uuid(o.get("orderRef")),code,MedicineCodes.match(list,code).codes());}).toList();
  return SubstituteCheck.of(product,MedicineCodes.match(list,product).codes(),others,authority.interactionList(a),allergy);
 }
 /** The allergy and interaction check of a proposed or approved change of medicine, for the person who decides or gives it. */
 public Map<String,Object> substituteCheck(Actor a,UUID id){
  a.require(Perm.READ);
  record Asked(String product,UUID patient,List<Map<String,Object>> others){}
  Asked asked=db.scoped(a,()->{
   Map<String,Object> s=db.one("SELECT v.order_ref,v.substitute_product_code,o.patient_ref FROM "+S+"substitution_approvals v JOIN "+S+"order_feed o ON o.cell_id=v.cell_id AND o.facility_id=v.facility_id AND o.order_ref=v.order_ref WHERE v.substitution_id=?",id);
   UUID patient=Db.uuid(s.get("patientRef"));
   return new Asked((String)s.get("substituteProductCode"),patient,otherOrders(Db.uuid(s.get("orderRef")),patient));
  });
  Map<String,Object> out=new LinkedHashMap<>(checkSubstitute(a,asked.product(),asked.others(),authority.allergyRead(a,asked.patient())).view());
  out.put("substitutionId",id);
  return out;
 }
 /** The cases in which counselling is required: the hospital's list, or the shipped default while it has none. */
 private Set<String> counsellingCases(){
  Map<String,Object> body=dispensingSetting(COUNSELLING_REQUIRED_FOR);
  if(body==null||!(body.get("codes") instanceof List<?> l)||l.isEmpty())return DEFAULT_COUNSELLING;
  Set<String> out=new HashSet<>();
  for(Object c:l)out.add(String.valueOf(c));
  return out;
 }
 private int prescriptionGroupMinutes(){
  Map<String,Object> body=dispensingSetting(PRESCRIPTION_GROUP_MINUTES);
  return body!=null&&body.get("minutes") instanceof Number n?n.intValue():DEFAULT_PRESCRIPTION_GROUP_MINUTES;
 }
 /**
  * The number of the prescription a new order belongs to. The prescribing service sends one order for each medicine and no number, so orders of the same
  * patient that arrive close together share one. The counter row is locked first: two orders arriving at once cannot get two numbers.
  */
 private long prescriptionNo(Actor a,UUID patient){
  db.jdbc.update("INSERT INTO "+S+"prescription_counters(cell_id,facility_id) VALUES (?,?) ON CONFLICT DO NOTHING",a.cell(),a.facility());
  long last=db.jdbc.queryForObject("SELECT last_no FROM "+S+"prescription_counters WHERE cell_id=? AND facility_id=? FOR UPDATE",Long.class,a.cell(),a.facility());
  int minutes=prescriptionGroupMinutes();
  if(minutes>0){
   var near=db.rows("SELECT prescription_no FROM "+S+"order_feed WHERE patient_ref=? AND prescription_no IS NOT NULL AND received_at>=? ORDER BY received_at DESC LIMIT 1",patient,db.ts(db.now().minusSeconds(minutes*60L)));
   if(!near.isEmpty())return ((Number)near.getFirst().get("prescriptionNo")).longValue();
  }
  db.jdbc.update("UPDATE "+S+"prescription_counters SET last_no=? WHERE cell_id=? AND facility_id=?",last+1,a.cell(),a.facility());
  return last+1;
 }
 /** The number as it is read and printed, for order_feed "o"; NULL for an order received before numbers existed. */
 static final String PRESCRIPTION_NUMBER="CASE WHEN o.prescription_no IS NULL THEN NULL ELSE 'P-'||lpad(o.prescription_no::text,greatest(4,length(o.prescription_no::text)),'0') END";
 /** When order "o" first reached the pharmacy; older rows take it from the audit trail. */
 static final String RECEIVED_AT="coalesce(o.received_at,(SELECT min(ev.recorded_at) FROM "+S+"audit_events ev WHERE ev.cell_id=o.cell_id AND ev.facility_id=o.facility_id AND ev.aggregate_id=o.order_ref AND ev.aggregate_type='ORDER_FEED' AND ev.action='RECEIVED'))";
 /** Read of the rule on a dispense "d": the stamp, or a controlled medicine reserved before the stamp existed. */
 private static final String SECOND_PERSON="(d.second_person_required OR d.witness_required OR EXISTS(SELECT 1 FROM "+S+"governed_config_versions pc WHERE pc.cell_id=d.cell_id AND pc.facility_id=d.facility_id AND pc.config_id=d.control_config_id AND pc.body->>'controlled'='true'))";
 /** Read of the witness rule on a dispense "d": a controlled medicine always needs one, also when it was reserved under a rule that did not say so (V568). */
 private static final String WITNESS="(d.witness_required OR EXISTS(SELECT 1 FROM "+S+"governed_config_versions wc WHERE wc.cell_id=d.cell_id AND wc.facility_id=d.facility_id AND wc.config_id=d.control_config_id AND wc.body->>'controlled'='true'))";
 /** The active version of one dispensing setting, or null when the hospital has none and the default applies. */
 private Map<String,Object> dispensingSetting(String key){
  var found=db.rows("SELECT body FROM "+S+"governed_config_versions WHERE kind=? AND config_key=? AND status='ACTIVE'",DISPENSING_KIND,key);
  return found.size()==1?db.map(found.getFirst().get("body")):null;
 }
 /** Must a reason be given when less than the ordered quantity is handed over? Yes, unless the hospital switched it off. */
 private boolean partialReasonRequired(){
  Map<String,Object> body=dispensingSetting(PARTIAL_REASON_REQUIRED);
  return body==null||!(body.get("required") instanceof Boolean r)||r;
 }
 /** Setting ALLERGY_HOLD, the same one the screen reads: on until the hospital approves a version that switches it off. */
 private boolean allergyReasonRequired(){
  Map<String,Object> body=dispensingSetting("ALLERGY_HOLD");
  return body==null||!(body.get("required") instanceof Boolean r)||r;
 }
 /** The reasons offered for giving less: the hospital's list, or the shipped default. */
 private Set<String> partialReasons(){
  Map<String,Object> body=dispensingSetting(PARTIAL_REASONS_KEY);
  if(body==null||!(body.get("codes") instanceof List<?> l)||l.isEmpty())return DEFAULT_PARTIAL_REASONS;
  Set<String> codes=new java.util.HashSet<>();
  for(Object c:l)if(c instanceof String s)codes.add(s);
  return codes.isEmpty()?DEFAULT_PARTIAL_REASONS:codes;
 }
 private static final Set<String> REVIEW_DECISIONS=Set.of("AUTHORIZE","HOLD","CANCEL","ASK");
 // The shapes M08 accepts for a Quantity (contract section 3). The code is capped at the width of the M13 unit column.
 private static final java.util.regex.Pattern UNIT_SYSTEM=java.util.regex.Pattern.compile("^[A-Za-z0-9][A-Za-z0-9:/_.\\-]{0,199}$"),UNIT_CODE=java.util.regex.Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._\\-/%{}\\[\\]]{0,19}$"),SOURCE_STATUS=java.util.regex.Pattern.compile("^[A-Z_]{1,20}$");
 private final Db db;
 private final SecondPersonService people;
 private final ReleaseAuthority authority;
 private final MedicineList medicines;
 private final WitnessPin witnesses;
 private final MedicinePayments payments;
 public DispenseService(Db db,ReleaseAuthority authority,org.springframework.beans.factory.ObjectProvider<MedicineList> medicines,org.springframework.beans.factory.ObjectProvider<WitnessPin> witnesses,org.springframework.beans.factory.ObjectProvider<MedicinePayments> payments,SecondPersonService people){
  this.people=people;
  this.payments=payments.getIfAvailable(()->MedicinePayments.NONE);
  this.db=db;this.authority=authority;this.medicines=medicines.getIfAvailable(()->MedicineList.NONE);this.witnesses=witnesses.getIfAvailable(()->WitnessPin.NONE);
 }

 private Map<String,Object> lock(UUID id){return db.one("SELECT * FROM "+S+"dispenses WHERE dispense_id=? FOR UPDATE",id);}
 private void move(UUID id,String to){db.jdbc.update("UPDATE "+S+"dispenses SET status=?,row_version=row_version+1 WHERE dispense_id=?",to,id);}

 // ------------------------------------------------------------------- consumed M08 contracts
 public Reply feedOrder(Actor a,UUID key,UUID order,OrderFeed b){
  a.require(Perm.FEED);
  Domain.code(b.productCode(),"invalid_code");Domain.text(b.patientLabel(),1,120,"invalid_text");Domain.text(b.unit(),1,20,"invalid_text");Domain.text(b.priority(),1,20,"invalid_text");
  // Contract section 3: the unit is exact and comes from M08. A missing system or a stock label that differs from the code refuses; nothing is defaulted or converted.
  if(b.unitSystem()==null||!UNIT_SYSTEM.matcher(b.unitSystem()).matches()||b.unitCode()==null||!UNIT_CODE.matcher(b.unitCode()).matches())throw new Violation("unit_system_required");
  if(!b.unitCode().equals(b.unit()))throw new Violation("unit_mismatch");
  BigDecimal q=Domain.qty(b.quantity());
  if(b.patientRef()==null||b.sourceEventId()==null||b.orderVersion()<1||!Set.of("ACTIVE","CANCELLED").contains(b.status()))throw new Violation("malformed_request");
  if(b.sourceStatus()!=null&&!SOURCE_STATUS.matcher(b.sourceStatus()).matches())throw new Violation("malformed_request");
  return db.command(a,key,"order.feed",List.of(order,b),()->{
   var cur=db.rows("SELECT order_version,status FROM "+S+"order_feed WHERE order_ref=? FOR UPDATE",order);
   if(!cur.isEmpty()&&((Number)cur.getFirst().get("orderVersion")).longValue()>=b.orderVersion())throw new Violation("stale_order_version");
   db.jdbc.update("INSERT INTO "+S+"order_feed(cell_id,facility_id,order_ref,patient_ref,patient_label,order_version,product_code,quantity,unit,unit_system,unit_code,priority,status,source_event_id,source_status,received_at,prescription_no) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) "+
    "ON CONFLICT (cell_id,facility_id,order_ref) DO UPDATE SET patient_ref=EXCLUDED.patient_ref,patient_label=EXCLUDED.patient_label,order_version=EXCLUDED.order_version,product_code=EXCLUDED.product_code,quantity=EXCLUDED.quantity,unit=EXCLUDED.unit,unit_system=EXCLUDED.unit_system,unit_code=EXCLUDED.unit_code,priority=EXCLUDED.priority,status=EXCLUDED.status,source_event_id=EXCLUDED.source_event_id,source_status=EXCLUDED.source_status,updated_at=clock_timestamp()",
    a.cell(),a.facility(),order,b.patientRef(),b.patientLabel(),b.orderVersion(),b.productCode(),q,b.unit(),b.unitSystem(),b.unitCode(),b.priority(),b.status(),b.sourceEventId(),b.sourceStatus(),
    db.ts(db.now()),cur.isEmpty()?prescriptionNo(a,b.patientRef()):null); // both are kept from the first version: a later version never changes them
   if(!cur.isEmpty())settleSupplied(order); // a new version may ask for more than was given, or for less
   // All row changes first, audits last: the audit chain head is one lock for the whole facility.
   List<Runnable> audits="ACTIVE".equals(b.status())?withdrawStop(a,key,order):!cur.isEmpty()&&"ACTIVE".equals(cur.getFirst().get("status"))?receiveStop(a,key,order,b,q):List.of();
   audits.forEach(Runnable::run);
   db.audit(a,key,"ORDER_FEED",order,"RECEIVED",null,b.status(),m("orderVersion",b.orderVersion()));
   return new Reply(200,m("orderRef",order,"orderVersion",b.orderVersion()));
  });
 }

 // ------------------------------------------------------------------- the doctor's stop before the release decision (05-H3)
 /** Reserved, asked for or prepared, but with no release: nothing can have left the pharmacy, so the reservation may be freed. The rows are locked. */
 private List<Map<String,Object>> beforeRelease(UUID order){
  return db.rows("SELECT * FROM "+S+"dispenses WHERE order_ref=? AND status IN ('RESERVED','RELEASE_REQUESTED','PREPARED','DENIED') ORDER BY dispense_id FOR UPDATE",order);
 }
 /**
  * The doctor held, cancelled or stopped an order the pharmacy still had to give. It stays on the queue as "Stop requested" until a pharmacist writes
  * what was done, and what is already reserved can no longer be released. A dispense that is already authorised is left to the medication service's own
  * stop message ({@link #stopRequested}), which two people settle. Nothing is opened when everything was already handed over. Returns the audits to write.
  */
 private List<Runnable> receiveStop(Actor a,UUID key,UUID order,OrderFeed b,BigDecimal ordered){
  List<Map<String,Object>> waiting=beforeRelease(order);
  boolean authorised=!db.rows("SELECT 1 FROM "+S+"dispenses WHERE order_ref=? AND status='AUTHORIZED'",order).isEmpty();
  BigDecimal given=db.jdbc.queryForObject("SELECT coalesce(sum(coalesce(covers_quantity,quantity)),0) FROM "+S+"dispenses WHERE order_ref=? AND status IN ('HANDED_OVER','RECONCILED') AND given_in_error_at IS NULL",BigDecimal.class,order);
  boolean somethingLeft=!"COMPLETED".equals(b.sourceStatus())&&!authorised&&given.compareTo(ordered)<0;
  if(waiting.isEmpty()&&!somethingLeft)return List.of();
  UUID stop=UUID.randomUUID();
  if(db.jdbc.update("INSERT INTO "+S+"order_stops(stop_id,cell_id,facility_id,order_ref,order_version,source_status,source_event_id,status) VALUES (?,?,?,?,?,?,?,'OPEN') ON CONFLICT DO NOTHING",
   stop,a.cell(),a.facility(),order,b.orderVersion(),b.sourceStatus(),b.sourceEventId())==0)return List.of();
  List<Runnable> audits=new ArrayList<>();
  for(Map<String,Object> d:waiting){
   UUID id=Db.uuid(d.get("dispenseId"));String status=(String)d.get("status");
   db.jdbc.update("UPDATE "+S+"dispenses SET stop_requested=true,row_version=row_version+1 WHERE dispense_id=?",id);
   audits.add(()->db.audit(a,key,"DISPENSE",id,"STOP_REQUESTED",status,status,m("stopId",stop.toString())));
  }
  audits.add(()->db.audit(a,key,"ORDER_STOP",stop,"RECEIVED",null,"OPEN",m("orderRef",order.toString(),"sourceStatus",b.sourceStatus()==null?"":b.sourceStatus())));
  return audits;
 }
 /** Frees the reserved stock of the given dispenses and closes them. Returns the audits to write after every row change. */
 private List<Runnable> freeReserved(Actor a,UUID key,List<Map<String,Object>> dispenses){
  List<Runnable> audits=new ArrayList<>();
  for(Map<String,Object> d:dispenses){
   UUID id=Db.uuid(d.get("dispenseId"));String from=(String)d.get("status");
   db.jdbc.update("UPDATE "+S+"release_tickets SET status='EXPIRED' WHERE dispense_id=? AND status='ISSUED'",id);
   unreserve(a,d);move(id,"RESERVATION_RELEASED");
   audits.add(()->db.audit(a,key,"DISPENSE",id,"RESERVATION_RELEASED",from,"RESERVATION_RELEASED",m("reason","ORDER_STOP")));
  }
  return audits;
 }
 /** The order is active again (a hold lifted by the doctor): the open stop closes by itself. What was reserved for the old version is freed, and the pharmacy starts again. */
 private List<Runnable> withdrawStop(Actor a,UUID key,UUID order){
  var open=db.rows("SELECT stop_id FROM "+S+"order_stops WHERE order_ref=? AND status='OPEN' FOR UPDATE",order);
  if(open.isEmpty())return List.of();
  UUID stop=Db.uuid(open.getFirst().get("stopId"));
  List<Runnable> audits=freeReserved(a,key,beforeRelease(order));
  db.jdbc.update("UPDATE "+S+"order_stops SET status='WITHDRAWN',closed_by=?,closed_at=?,row_version=row_version+1 WHERE stop_id=?",a.id(),db.ts(db.now()),stop);
  audits.add(()->db.audit(a,key,"ORDER_STOP",stop,"WITHDRAWN","OPEN","WITHDRAWN",m()));
  return audits;
 }
 /** Drawn "Confirm the stop": the pharmacist writes what was done; the reserved stock is freed and the doctor reads the answer on the prescription. */
 public Reply confirmStop(Actor a,UUID key,UUID id,ConfirmStop b){
  a.require(Perm.DISPENSE);pharmacistOnly(a);
  String done=Domain.text(b.whatWasDone(),3,1000,"invalid_text").strip();
  Reply reply=db.command(a,key,"order.stop.confirm",List.of(id,b),()->{
   UUID order=Db.uuid(db.one("SELECT order_ref FROM "+S+"order_stops WHERE stop_id=?",id).get("orderRef"));
   orderLocked(order); // the same first lock as the feed and a reservation
   if(!"OPEN".equals(db.one("SELECT status FROM "+S+"order_stops WHERE stop_id=? FOR UPDATE",id).get("status")))throw new Violation("invalid_transition");
   // A release whose answer was lost must be looked up first: only then is it known whether stock may be freed.
   if(!db.rows("SELECT 1 FROM "+S+"dispenses WHERE order_ref=? AND status='CONSUME_PENDING'",order).isEmpty())throw new Violation("outcome_unknown_use_status_lookup");
   List<Map<String,Object>> waiting=beforeRelease(order);
   List<Runnable> audits=freeReserved(a,key,waiting);
   db.jdbc.update("UPDATE "+S+"order_stops SET status='CONFIRMED',what_was_done=?,closed_by=?,closed_at=?,row_version=row_version+1 WHERE stop_id=?",done,a.id(),db.ts(db.now()),id);
   audits.forEach(Runnable::run);
   db.audit(a,key,"ORDER_STOP",id,"CONFIRMED","OPEN","CONFIRMED",m("orderRef",order.toString(),"reservationsReleased",waiting.size()));
   return new Reply(200,m("stopId",id,"orderRef",order,"status","CONFIRMED","reservationsReleased",waiting.size()));
  });
  endFreedTickets(a,Db.uuid(db.map(reply.body()).get("orderRef")));
  return reply;
 }

 /** Inbound stop instruction, deduplicated by source event. M08 sends this when an order is cancelled after consumption or a new safety fact arrives. */
 public Reply stopRequested(Actor a,UUID key,StopEvent b){
  a.require(Perm.FEED);
  if(b.sourceEventId()==null||b.dispenseId()==null)throw new Violation("malformed_request");
  return db.command(a,key,"stop.requested",b,()->{
   int fresh=db.jdbc.update("INSERT INTO "+S+"inbox(cell_id,facility_id,source_event_id,kind,dispense_id) VALUES (?,?,?,'STOP_REQUESTED',?) ON CONFLICT DO NOTHING",a.cell(),a.facility(),b.sourceEventId(),b.dispenseId());
   if(fresh==0)return new Reply(200,m("duplicate",true));
   String status=applyStop(a,key,b.dispenseId());
   return new Reply(200,m("dispenseId",b.dispenseId(),"stopRequested",true,"dispenseStatus",status,"handoverBlocked",!Set.of("HANDED_OVER","RECONCILED").contains(status)));
  });
 }
 /**
  * The order was checked again after the change that stopped this supply, and it passed: the stop ends by itself (V1581). Only while the supply still waits and nobody has
  * started to settle the stop; otherwise it is settled by two people as before. A lift that arrives before its stop is refused, so that the relay sends it again, and one
  * that arrives after a newer stop changes nothing.
  */
 public Reply stopLifted(Actor a,UUID key,StopLift b){
  a.require(Perm.FEED);
  if(b.sourceEventId()==null||b.dispenseId()==null||b.stopNumber()==null||b.stopNumber()<1)throw new Violation("malformed_request");
  return db.command(a,key,"stop.lifted",b,()->{
   int fresh=db.jdbc.update("INSERT INTO "+S+"inbox(cell_id,facility_id,source_event_id,kind,dispense_id) VALUES (?,?,?,'STOP_LIFTED',?) ON CONFLICT DO NOTHING",a.cell(),a.facility(),b.sourceEventId(),b.dispenseId());
   if(fresh==0)return new Reply(200,m("duplicate",true));
   // The exception first and then the supply, in the order the people who settle it take them.
   var open=db.rows("SELECT exception_id,status FROM "+S+"dispense_exceptions WHERE dispense_id=? AND kind='STOP_REQUESTED' AND status<>'RESOLVED' FOR UPDATE",b.dispenseId());
   Map<String,Object> d=lock(b.dispenseId());
   long stops=db.jdbc.queryForObject("SELECT count(*) FROM "+S+"inbox WHERE dispense_id=? AND kind='STOP_REQUESTED'",Long.class,b.dispenseId());
   if(stops<b.stopNumber())throw new Violation("stop_not_received");
   String status=(String)d.get("status");
   boolean lift=stops==b.stopNumber()&&open.size()==1&&"OPEN".equals(open.getFirst().get("status"))&&Set.of("CONSUME_PENDING","AUTHORIZED").contains(status);
   if(lift){
    UUID ex=Db.uuid(open.getFirst().get("exceptionId"));
    db.jdbc.update("UPDATE "+S+"dispense_exceptions SET status='RESOLVED',lifted_at=?,row_version=row_version+1 WHERE exception_id=?",db.ts(db.now()),ex);
    db.jdbc.update("UPDATE "+S+"dispenses SET stop_requested=false,row_version=row_version+1 WHERE dispense_id=?",b.dispenseId());
    db.audit(a,key,"EXCEPTION",ex,"LIFTED","OPEN","RESOLVED",m("dispenseId",b.dispenseId().toString(),"reason","SAFETY_RECHECK_PASSED"));
    db.audit(a,key,"DISPENSE",b.dispenseId(),"STOP_LIFTED",status,status,m("reason","SAFETY_RECHECK_PASSED"));
   }
   return new Reply(200,m("dispenseId",b.dispenseId(),"lifted",lift,"dispenseStatus",status));
  });
 }
 /**
  * Takes the dispense row lock that handover also takes, so a stop and a handover are always ordered. If the stop is first, handover refuses (here and in the database). If handover is first, the dispense is
  * recorded as handed over and the exception tells a person the handover happened before the stop. M08 sends a stop whatever the state, so every state is accepted and recorded. Returns the status at the moment of the stop.
  */
 private String applyStop(Actor a,UUID key,UUID id){
  String status=(String)lock(id).get("status");
  db.jdbc.update("UPDATE "+S+"dispenses SET stop_requested=true,row_version=row_version+1 WHERE dispense_id=?",id);
  openException(a,key,id,"STOP_REQUESTED",m("note","handover may have occurred until reconciled","dispenseStatusAtStop",status));
  db.audit(a,key,"DISPENSE",id,"STOP_REQUESTED",status,status,m());
  return status;
 }
 /** Opens an exception of one kind for a dispense. When the same one is already open nothing is added and nothing is audited twice. */
 void openException(Actor a,UUID key,UUID dispense,String kind,Map<String,Object> evidence){
  UUID ex=UUID.randomUUID();
  int n=db.jdbc.update("INSERT INTO "+S+"dispense_exceptions(exception_id,cell_id,facility_id,dispense_id,kind,status,evidence) VALUES (?,?,?,?,?,'OPEN',?::jsonb) ON CONFLICT DO NOTHING",ex,a.cell(),a.facility(),dispense,kind,db.encode(evidence));
  if(n==1)db.audit(a,key,"EXCEPTION",ex,"OPENED",null,"OPEN",m("kind",kind,"dispenseId",dispense.toString()));
 }

 // ------------------------------------------------------------------- M13-S02 substitution and reservation
 public Reply proposeSubstitution(Actor a,UUID key,UUID order,NewSubstitution b){
  a.require(Perm.RESERVE);
  String given=Domain.code(b.substituteProductCode(),"invalid_code");Domain.text(b.reason(),3,400,"invalid_text");
  // The dose and the quantity of the new medicine: never taken over from the old one.
  if(blank(b.doseValue())||blank(b.doseUnitCode())||blank(b.quantity()))throw new Violation("substitution_dose_required");
  BigDecimal dose=Domain.qty(b.doseValue()),quantity=Domain.qty(b.quantity());
  if(!UNIT_CODE.matcher(b.doseUnitCode()).matches())throw new Violation("invalid_code");
  List<MedicineCodes.Entry> list=medicines.entries(a);
  return db.command(a,key,"substitution.propose",List.of(order,b),()->{
   Map<String,Object> o=db.one("SELECT order_version,product_code,status FROM "+S+"order_feed WHERE order_ref=? FOR UPDATE",order);
   if(!"ACTIVE".equals(o.get("status")))throw new Violation("order_not_active");
   // Saved as the medicines-list entry in force, like a batch; a product code of two medicines is refused.
   String sub=MedicineCodes.toSave(list,given);
   if(MedicineCodes.match(list,(String)o.get("productCode")).codes().contains(sub))throw new Violation("substitution_same_product");
   // The name goes to the ward with the hand-over. Without the list nobody could read there what was given.
   MedicineCodes.Entry entry=MedicineCodes.named(list,sub);
   String name=entry==null?null:entry.display();
   if(name==null){if(medicines.connected()&&MedicineCodes.isEntryId(sub))throw new Violation("medicines_list_unavailable");name=sub;}
   UUID id=UUID.randomUUID();
   // Stamped now: a later change of the setting never changes a proposal, and the database enforces the same (V570).
   boolean alone=onePersonMaySubstitute(list,(String)o.get("productCode"),sub);
   db.jdbc.update("INSERT INTO "+S+"substitution_approvals(substitution_id,cell_id,facility_id,order_ref,order_version,original_product_code,substitute_product_code,reason,status,requested_by,single_person_allowed,new_dose_value,new_dose_unit_code,new_quantity,substitute_name) VALUES (?,?,?,?,?,?,?,?,'PROPOSED',?,?,?,?,?,?)",
    id,a.cell(),a.facility(),order,o.get("orderVersion"),o.get("productCode"),sub,b.reason(),a.id(),alone,dose,b.doseUnitCode(),quantity,name.length()>300?name.substring(0,300):name);
   db.audit(a,key,"SUBSTITUTION",id,"PROPOSED",null,"PROPOSED",m("singlePersonAllowed",alone,"newDose",dose.toPlainString()+" "+b.doseUnitCode(),"newQuantity",quantity.toPlainString()));
   return new Reply(201,m("substitutionId",id,"status","PROPOSED","singlePersonAllowed",alone));
  });
 }
 private static boolean blank(String v){return v==null||v.isBlank();}
 /** Setting SUBSTITUTION_SECOND_PERSON. "Approved substitute" is a line of the hospital's own list (medicine_relations), in either direction; anything not known asks for two people. */
 private boolean onePersonMaySubstitute(List<MedicineCodes.Entry> list,String original,String substitute){
  String rule=oneCode(SUBSTITUTION_SECOND_PERSON,SUBSTITUTION_RULES,"NOT_APPROVED_SUBSTITUTE");
  if(!"NOT_APPROVED_SUBSTITUTE".equals(rule))return "NEVER".equals(rule);
  List<String> from=MedicineCodes.match(list,original).codes(),to=MedicineCodes.match(list,substitute).codes();
  List<Object> args=new ArrayList<>(from);args.addAll(to);args.addAll(to);args.addAll(from);
  return !db.rows("SELECT 1 FROM "+S+"medicine_relations r WHERE r.kind='SUBSTITUTE' AND r.status='ACTIVE' AND ((r.product_code IN ("+marks(from.size())+") AND r.other_code IN ("+marks(to.size())+")) OR (r.product_code IN ("+marks(to.size())+") AND r.other_code IN ("+marks(from.size())+"))) LIMIT 1",args.toArray()).isEmpty();
 }
 /** Approves or refuses a change of medicine. The person who asked decides it only where the hospital allows one person, and then only as a pharmacist. */
 public Reply decideSubstitution(Actor a,UUID key,UUID id,Decide b){
  a.require(Perm.SUBSTITUTION_APPROVE);
  return db.command(a,key,"substitution.decide",List.of(id,b),()->{
   Map<String,Object> s=db.one("SELECT status,requested_by,single_person_allowed,new_quantity FROM "+S+"substitution_approvals WHERE substitution_id=? FOR UPDATE",id);
   if(a.id().equals(s.get("requestedBy"))){
    if(!Boolean.TRUE.equals(s.get("singlePersonAllowed")))throw new Violation("approver_must_be_independent");
    pharmacistOnly(a); // alone, only a pharmacist
   }
   if(!"PROPOSED".equals(s.get("status")))throw new Violation("invalid_transition");
   // Asked before doses were written with a change: it can be refused, and asked again with the dose.
   if(b.approve()&&s.get("newQuantity")==null)throw new Violation("substitution_dose_required");
   String to=b.approve()?"APPROVED":"REJECTED";
   db.jdbc.update("UPDATE "+S+"substitution_approvals SET status=?,decided_by=?,decided_at=? WHERE substitution_id=?",to,a.id(),db.ts(db.now()),id);
   db.audit(a,key,"SUBSTITUTION",id,to,"PROPOSED",to,m());
   return new Reply(200,m("substitutionId",id,"status",to));
  });
 }

 /**
  * Reserves on the earliest-expiring eligible batch (FEFO) with a unique dispense id. One dispense draws one batch: when the FEFO batch holds less than asked,
  * the refusal states what it holds and the pharmacist reserves that as a partial dispense under its own id (section 22.2). The order row lock makes the aggregate check race-free.
  */
 public Reply reserve(Actor a,UUID key,Reserve b){
  a.require(Perm.RESERVE);
  BigDecimal q=Domain.qty(b.quantity());
  String product=Domain.code(b.productCode(),"invalid_code"),location=Domain.code(b.locationCode(),"invalid_code");
  if(b.orderRef()==null)throw new Violation("malformed_request");
  // Every code that is certain to name this medicine, read before the transaction opens. The dispense keeps the prescribed code.
  List<MedicineCodes.Entry> list=medicines.entries(a);
  MedicineCodes.Match match=MedicineCodes.match(list,product);
  MedicineCodes.Entry named=MedicineCodes.named(list,product);
  // A substitution approved long ago for a product code that names two medicines: it cannot say which one was meant.
  if(match.ambiguous()&&!MedicineCodes.isEntryId(product))throw new Violation("medicine_code_ambiguous",List.of(product));
  return db.command(a,key,"reserve",b,()->{
   Map<String,Object> o=db.one("SELECT * FROM "+S+"order_feed WHERE order_ref=? FOR UPDATE",b.orderRef());
   if(!"ACTIVE".equals(o.get("status")))throw new Violation("order_not_active");
   // Cancelled by the pharmacy: nothing is given again until the doctor sends a new version of the prescription.
   if(cancelledByPharmacy(b.orderRef(),o.get("orderVersion")))throw new Violation("order_cancelled_by_pharmacy");
   if(!Objects.equals(o.get("unit"),b.unit()))throw new Violation("unit_mismatch");
   if(o.get("unitSystem")==null||!Objects.equals(o.get("unitCode"),b.unit()))throw new Violation("unit_system_required");
   long orderVersion=((Number)o.get("orderVersion")).longValue();
   BigDecimal ordered=new BigDecimal(o.get("quantity").toString()),newQuantity=null;
   if(!product.equals(o.get("productCode"))){
    if(b.substitutionId()==null)throw new Violation("substitution_required");
    Map<String,Object> s=db.one("SELECT status,order_ref,order_version,substitute_product_code,new_quantity FROM "+S+"substitution_approvals WHERE substitution_id=?",b.substitutionId());
    if(!"APPROVED".equals(s.get("status"))||!b.orderRef().equals(s.get("orderRef"))||orderVersion!=((Number)s.get("orderVersion")).longValue()||!product.equals(s.get("substituteProductCode")))
     throw new Violation("substitution_not_approved");
    // Approved before the dose of the new medicine was asked: it would be labelled with the old dose, so the change is asked again.
    if(s.get("newQuantity")==null)throw new Violation("substitution_dose_required");
    newQuantity=new BigDecimal(s.get("newQuantity").toString());
   }else if(b.substitutionId()!=null)throw new Violation("substitution_not_applicable");
   // Controlled-medicine classification and limits are governed configuration. No active version for the product refuses.
   Map<String,Object> control=productControl(match.codes());
   Map<String,Object> rule=db.map(control.get("body"));
   // A name on the fixed list is controlled whatever the rule says. When the name cannot be read, "not controlled" cannot be believed.
   boolean byName=named!=null&&named.controlledName(),controlled=byName||Boolean.TRUE.equals(rule.get("controlled"));
   if(!controlled&&list==null&&medicines.connected())throw new Violation("medicines_list_unavailable");
   if(!Objects.equals(rule.get("unit"),b.unit()))throw new Violation("unit_mismatch");
   if(q.compareTo(new BigDecimal((String)rule.get("maxDispenseQuantity")))>0)throw new Violation("dispense_limit_exceeded");
   BigDecimal used=db.jdbc.queryForObject("SELECT coalesce(sum(coalesce(covers_quantity,quantity)),0) FROM "+S+"dispenses WHERE order_ref=? AND status NOT IN ('DENIED','RESERVATION_RELEASED') AND given_in_error_at IS NULL",BigDecimal.class,b.orderRef());
   if(!db.rows("SELECT 1 FROM "+S+"order_holds WHERE order_ref=? AND status='ACTIVE'",b.orderRef()).isEmpty())throw new Violation("order_on_hold");
   // The share of the prescription this supply covers: its own quantity, or for a changed medicine the same part of the new quantity (V1580).
   BigDecimal covers=newQuantity==null?null:share(b.substitutionId(),q,newQuantity,ordered,used),counted=covers==null?q:covers;
   if(used.add(counted).compareTo(ordered)>0)throw new Violation("order_quantity_exceeded");
   boolean partial=used.add(counted).compareTo(ordered)<0;
   String partialReason=b.partialReasonCode()==null||b.partialReasonCode().isBlank()?null:Domain.code(b.partialReasonCode(),"invalid_code");
   if(partial){if(partialReason==null){if(!Boolean.TRUE.equals(b.restFollows())&&partialReasonRequired())throw new Violation("partial_reason_required");}else if(!partialReasons().contains(partialReason))throw new Violation("invalid_code");}
   List<Object> find=new ArrayList<>(match.codes());find.addAll(List.of(location,b.unit(),db.today()));
   // Returned or held medicines lie there: nothing is given from it (V573 refuses it too).
   if(Boolean.TRUE.equals(db.jdbc.queryForObject("SELECT "+S+"is_quarantine_place(?,?,?)",Boolean.class,a.cell(),a.facility(),location)))throw new Violation("batch_quarantined");
   var fefo=db.rows("SELECT s.batch_id,x.product_code,(s.on_hand-s.reserved) AS available FROM "+S+"stock_balances s JOIN "+S+"batches x ON x.cell_id=s.cell_id AND x.facility_id=s.facility_id AND x.batch_id=s.batch_id "+
    "WHERE x.product_code IN ("+marks(match.codes().size())+") AND s.location_code=? AND x.unit=? AND x.status='ACTIVE' AND x.expiry_date>? AND s.on_hand>s.reserved ORDER BY x.use_first DESC,x.expiry_date,x.batch_id LIMIT 1 FOR UPDATE OF s",find.toArray());
   if(fefo.isEmpty())throw noStock(match,location,b.unit());
   BigDecimal available=new BigDecimal(fefo.getFirst().get("available").toString());
   UUID batch=Db.uuid(fefo.getFirst().get("batchId"));
   if(available.compareTo(q)<0)throw new Violation("fefo_batch_insufficient",List.of(batch.toString(),available.toPlainString()));
   UUID id=UUID.randomUUID();
   UUID patient=Db.uuid(o.get("patientRef"));
   // Stamped now, so a later change of the setting never changes a dispense already under way, and the database can enforce it.
   boolean twoPeople=controlled||Boolean.TRUE.equals(rule.get("witnessRequired"))||secondPersonForAll();
   String digest=Db.sha(String.join("|",id.toString(),b.orderRef().toString(),Long.toString(orderVersion),patient.toString(),product,batch.toString(),q.toPlainString(),b.unit()));
   db.jdbc.update("INSERT INTO "+S+"dispenses(dispense_id,cell_id,facility_id,order_ref,order_version,patient_ref,product_code,batch_id,location_code,quantity,unit,unit_system,unit_code,substitution_id,control_config_id,witness_required,second_person_required,reservation_digest,status,reserved_by,partial_reason_code,counselling_blocks_handover,covers_quantity,controlled_by_name) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'RESERVED',?,?,?,?,?)",
    id,a.cell(),a.facility(),b.orderRef(),orderVersion,patient,product,batch,location,q,b.unit(),o.get("unitSystem"),o.get("unitCode"),b.substitutionId(),Db.uuid(control.get("configId")),controlled||Boolean.TRUE.equals(rule.get("witnessRequired")),twoPeople,digest,a.id(),partial?partialReason:null,counsellingBlocksHandover(),covers,byName);
   ledger(a,batch,location,"RESERVE",BigDecimal.ZERO,q,id);
   UUID counselling=needCounselling(a,id,b.orderRef(),patient,product,controlled);
   Object saved=fefo.getFirst().get("productCode");
   db.audit(a,key,"DISPENSE",id,"RESERVED",null,"RESERVED",product.equals(saved)?m("orderVersion",orderVersion):m("orderVersion",orderVersion,"batchCode",saved));
   if(counselling!=null)db.audit(a,key,"COUNSELLING",counselling,"RECORDED",null,"WAITING",m("patientRef",patient.toString()));
   return new Reply(201,m("dispenseId",id,"batchId",batch,"status","RESERVED","reservationDigest",digest));
  });
 }
 /**
  * How much of the prescribed quantity q of the changed medicine covers. The new quantity stands for everything that was still to give when the first box
  * of it was reserved; the last box covers exactly the rest, so nothing is left over by rounding.
  */
 private BigDecimal share(UUID substitution,BigDecimal q,BigDecimal newQuantity,BigDecimal ordered,BigDecimal used){
  Map<String,Object> so=db.one("SELECT coalesce(sum(quantity),0) AS given,coalesce(sum(coalesce(covers_quantity,quantity)),0) AS covered FROM "+S+"dispenses WHERE substitution_id=? AND status NOT IN ('DENIED','RESERVATION_RELEASED') AND given_in_error_at IS NULL",substitution);
  BigDecimal given=new BigDecimal(so.get("given").toString()),covered=new BigDecimal(so.get("covered").toString()),whole=ordered.subtract(used.subtract(covered));
  int left=given.add(q).compareTo(newQuantity);
  if(left>0||whole.compareTo(covered)<=0)throw new Violation("order_quantity_exceeded");
  if(left==0)return whole.subtract(covered);
  return whole.multiply(q).divide(newQuantity,4,java.math.RoundingMode.DOWN).max(new BigDecimal("0.0001"));
 }
 private static String marks(int n){return String.join(",",Collections.nCopies(n,"?"));}
 /**
  * The active rule of the medicine: the one of the code asked for, else the one saved under another code of the same medicine. Two such rules that
  * differ refuse: the hospital writes one for the medicine itself. No rule never means allowed.
  */
 private Map<String,Object> productControl(List<String> codes){
  List<Map<String,Object>> rules=db.rows("SELECT config_id,config_key,body FROM "+S+"governed_config_versions WHERE kind='PRODUCT_CONTROL' AND status='ACTIVE' AND config_key IN ("+marks(codes.size())+") ORDER BY config_key",codes.toArray());
  for(Map<String,Object> r:rules)if(codes.getFirst().equals(r.get("configKey")))return r;
  if(rules.isEmpty()||rules.stream().map(r->r.get("body")).distinct().count()>1)throw new Violation("product_control_not_configured",List.of("PRODUCT_CONTROL",codes.getFirst()));
  return rules.getFirst();
 }
 /** Why nothing can be given: usable stock saved with a code of two medicines, stock saved with a product code while the list could not be read, or no stock. */
 private Violation noStock(MedicineCodes.Match match,String location,String unit){
  String usable="SELECT x.product_code FROM "+S+"stock_balances s JOIN "+S+"batches x ON x.cell_id=s.cell_id AND x.facility_id=s.facility_id AND x.batch_id=s.batch_id "+
   "WHERE s.location_code=? AND x.unit=? AND x.status='ACTIVE' AND x.expiry_date>? AND s.on_hand>s.reserved ";
  if(match.ambiguous()&&!db.rows(usable+"AND x.product_code=? LIMIT 1",location,unit,db.today(),match.shared()).isEmpty())return new Violation("medicine_code_ambiguous",List.of(match.shared()));
  if(!match.read()&&medicines.connected()&&MedicineCodes.isEntryId(match.codes().getFirst())
   &&!db.rows(usable+"AND x.product_code !~ '^[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}$' LIMIT 1",location,unit,db.today()).isEmpty())return new Violation("medicines_list_unavailable");
  return new Violation("no_eligible_stock");
 }
 /**
  * Puts the patient on the Counselling page when the hospital's rule asks for it (setting COUNSELLING_REQUIRED_FOR). One record for an order: a second
  * part supply, or a new reservation after a release, does not ask again. The topic is a code; the screen writes it in the reader's language.
  */
 private UUID needCounselling(Actor a,UUID dispense,UUID order,UUID patient,String product,boolean controlled){
  Set<String> cases=counsellingCases();
  if(cases.contains("NONE"))return null;
  boolean asControlled=controlled&&cases.contains("CONTROLLED");
  if(!asControlled){
   if(!cases.contains("NEW_MEDICINE"))return null;
   // New to this patient: this pharmacy never handed it over to them before.
   if(!db.rows("SELECT 1 FROM "+S+"dispenses WHERE patient_ref=? AND product_code=? AND status IN ('HANDED_OVER','RECONCILED') LIMIT 1",patient,product).isEmpty())return null;
  }
  if(!db.rows("SELECT 1 FROM "+S+"counselling_records c JOIN "+S+"dispenses d ON d.cell_id=c.cell_id AND d.facility_id=c.facility_id AND d.dispense_id=c.dispense_id WHERE d.order_ref=? LIMIT 1",order).isEmpty())return null;
  UUID record=UUID.randomUUID();
  db.jdbc.update("INSERT INTO "+S+"counselling_records(record_id,cell_id,facility_id,patient_ref,dispense_id,topic,status,recorded_by) VALUES (?,?,?,?,?,?,'WAITING',?)",
   record,a.cell(),a.facility(),patient,dispense,asControlled?"CONTROLLED_MEDICINE":"NEW_MEDICINE",a.id());
  return record;
 }
 /** Adds one line to the stock ledger. Lines are only added; the balances follow from them. */
 void ledger(Actor a,UUID batch,String location,String type,BigDecimal onHand,BigDecimal reserved,UUID dispense){
  db.jdbc.update("INSERT INTO "+S+"stock_ledger(entry_id,cell_id,facility_id,batch_id,location_code,entry_type,on_hand_delta,reserved_delta,dispense_id,actor_id) VALUES (?,?,?,?,?,?,?,?,?,?)",
   UUID.randomUUID(),a.cell(),a.facility(),batch,location,type,onHand,reserved,dispense,a.id());
 }

 /**
  * Reservation release is a separate idempotent action from ticket expiry. A supply that is ready but was never collected (no money, the patient left) is
  * released here too: a reason is needed, the stock is free at once, and the prescribing service is told, so the medicine can be given later.
  */
 public Reply releaseReservation(Actor a,UUID key,UUID id){return releaseReservation(a,key,id,null);}
 /**
  * Puts reserved stock back when the medicine is not given. After the release a reason is required, and the prescribing service is told once the
  * transaction is saved.
  */
 public Reply releaseReservation(Actor a,UUID key,UUID id,ReleaseReservation b){
  a.require(Perm.RESERVE);
  String reason=b==null||b.reason()==null||b.reason().isBlank()?null:Domain.text(b.reason(),3,400,"invalid_text").strip();
  Reply reply=db.command(a,key,"reservation.release",reason==null?id:List.of(id,reason),()->{
   Map<String,Object> d=lock(id);
   String from=(String)d.get("status");
   boolean ready="AUTHORIZED".equals(from);
   if(!ready&&!RELEASABLE.contains(from))throw new Violation("invalid_transition");
   if(ready){
    // A stop from the doctor after the release is settled by two people, never here.
    if(Boolean.TRUE.equals(d.get("stopRequested")))throw new Violation("stop_requested");
    if(reason==null)throw new Violation("release_reason_required");
   }
   db.jdbc.update("UPDATE "+S+"release_tickets SET status='EXPIRED' WHERE dispense_id=? AND status='ISSUED'",id);
   unreserve(a,d);
   db.jdbc.update("UPDATE "+S+"dispenses SET status='RESERVATION_RELEASED',reservation_release_reason=?,not_given_by=?,row_version=row_version+1 WHERE dispense_id=?",reason,ready?a.id():null,id);
   db.audit(a,key,"DISPENSE",id,"RESERVATION_RELEASED",from,"RESERVATION_RELEASED",reason==null?m():m("reason",reason));
   return new Reply(200,ready?m("dispenseId",id,"status","RESERVATION_RELEASED","tellM08",true):m("dispenseId",id,"status","RESERVATION_RELEASED"));
  });
  Map<String,Object> out=new LinkedHashMap<>(db.map(reply.body()));
  if(out.remove("tellM08")!=null)out.put("m08Told",notGivenAtM08(a,key,id));
  else endFreedTickets(a,orderOf(a,id));
  return new Reply(reply.status(),out);
 }
 /**
  * Tells the prescribing service that a released supply never left the pharmacy (contract 4.5, HANDOVER_DID_NOT_OCCUR), so its quantity can be given later.
  * With no transaction open. A failure moves nothing: it is sent again by the sweep and before the next release of the same prescription.
  */
 boolean notGivenAtM08(Actor a,UUID key,UUID id){
  Map<String,Object> row=db.scoped(a,()->{
   Map<String,Object> d=lock(id);
   if(d.get("notGivenBy")==null||d.get("m08NotGivenConfirmedAt")!=null)return m("done",d.get("m08NotGivenConfirmedAt")!=null);
   db.jdbc.update("UPDATE "+S+"dispenses SET m08_not_given_attempted_at=? WHERE dispense_id=?",db.ts(db.now()),id);
   var ticket=db.rows("SELECT ticket_id FROM "+S+"release_tickets WHERE dispense_id=? AND status IN ('CONSUMED','CONSUMING')",id);
   return ticket.isEmpty()?m("done",false):m("ticket",ticket.getFirst().get("ticketId"),"by",d.get("notGivenBy"));
  });
  if(row.containsKey("done"))return Boolean.TRUE.equals(row.get("done"));
  try{authority.resolveStop(a,ReleaseAuthority.commandId(id,"stop-resolution"),Db.uuid(row.get("ticket")),id,false,Db.uuid(row.get("by")));}
  catch(RuntimeException unavailable){return false;}
  return db.scoped(a,()->{
   if(db.jdbc.update("UPDATE "+S+"dispenses SET m08_not_given_confirmed_at=? WHERE dispense_id=? AND m08_not_given_confirmed_at IS NULL",db.ts(db.now()),id)==1)
    db.audit(a,key,"DISPENSE",id,"M08_NOT_GIVEN_CONFIRMED",null,null,m());
   return true;
  });
 }
 /** Tells the prescribing service that a supply reached the wrong person. The hand-over itself is confirmed first: the correction refers to it. */
 boolean givenInErrorAtM08(Actor a,UUID key,UUID id){
  if(!confirmToM08(a,key,id))return false;
  Map<String,Object> row=db.scoped(a,()->{
   Map<String,Object> d=lock(id);
   if(d.get("givenInErrorAt")==null||d.get("m08GivenInErrorConfirmedAt")!=null)return m("done",d.get("m08GivenInErrorConfirmedAt")!=null);
   var ticket=db.rows("SELECT ticket_id FROM "+S+"release_tickets WHERE dispense_id=? AND status='CONSUMED'",id);
   return ticket.isEmpty()?m("done",false):m("ticket",ticket.getFirst().get("ticketId"),"by",db.one("SELECT recorded_by FROM "+S+"given_in_error_records WHERE dispense_id=?",id).get("recordedBy"));
  });
  if(row.containsKey("done"))return Boolean.TRUE.equals(row.get("done"));
  try{authority.givenInError(a,ReleaseAuthority.commandId(id,"given-in-error"),Db.uuid(row.get("ticket")),id,Db.uuid(row.get("by")));}
  catch(RuntimeException unavailable){return false;}
  return db.scoped(a,()->{
   if(db.jdbc.update("UPDATE "+S+"dispenses SET m08_given_in_error_confirmed_at=? WHERE dispense_id=? AND m08_given_in_error_confirmed_at IS NULL",db.ts(db.now()),id)==1)
    db.audit(a,key,"DISPENSE",id,"M08_GIVEN_IN_ERROR_CONFIRMED",null,null,m());
   return true;
  });
 }
 private UUID orderOf(Actor a,UUID dispense){return db.scoped(a,()->Db.uuid(db.one("SELECT order_ref FROM "+S+"dispenses WHERE dispense_id=?",dispense).get("orderRef")));}
 /**
  * Tells the prescribing service that the stock of a release it had not decided yet was put back (contract 4.6). Until it knows, the undecided ticket
  * counts against the prescription and a new supply is refused as too much. With no transaction open. A failure changes nothing here: the same call is made
  * again before the next release of this prescription, and it is safe to repeat. A ticket past its time no longer counts, so it is left alone.
  */
 private void endFreedTickets(Actor a,UUID order){
  List<Map<String,Object>> freed=db.scoped(a,()->db.rows("SELECT t.ticket_id,t.dispense_id FROM "+S+"release_tickets t JOIN "+S+"dispenses d ON d.cell_id=t.cell_id AND d.facility_id=t.facility_id AND d.dispense_id=t.dispense_id "+
   "WHERE d.order_ref=? AND d.status='RESERVATION_RELEASED' AND t.status='EXPIRED' AND t.expires_at>? ORDER BY t.issued_at DESC LIMIT 20",order,db.ts(db.now())));
  for(Map<String,Object> t:freed){
   UUID dispense=Db.uuid(t.get("dispenseId"));
   try{authority.reservationReleased(a,ReleaseAuthority.commandId(dispense,"reservation-release"),Db.uuid(t.get("ticketId")),dispense);}
   catch(Violation refused){} // this one stays as the prescribing service decided it; the others are still said
   catch(RuntimeException unavailable){return;} // no answer: all of it is sent again before the next release
  }
 }
 /** What the prescribing service was not told yet about this prescription: sent before a new release is asked, or its quantity would still count there. */
 private void tellPending(Actor a,UUID key,UUID dispense){
  List<Map<String,Object>> late=db.scoped(a,()->db.rows("SELECT x.dispense_id,x.not_given_by FROM "+S+"dispenses d JOIN "+S+"dispenses x ON x.cell_id=d.cell_id AND x.facility_id=d.facility_id AND x.order_ref=d.order_ref "+
   "WHERE d.dispense_id=? AND ((x.not_given_by IS NOT NULL AND x.m08_not_given_confirmed_at IS NULL) OR (x.given_in_error_at IS NOT NULL AND x.m08_given_in_error_confirmed_at IS NULL)) ORDER BY x.dispense_id LIMIT 5",dispense));
  for(Map<String,Object> x:late){if(x.get("notGivenBy")!=null)notGivenAtM08(a,key,Db.uuid(x.get("dispenseId")));else givenInErrorAtM08(a,key,Db.uuid(x.get("dispenseId")));}
  endFreedTickets(a,orderOf(a,dispense));
 }
 void unreserve(Actor a,Map<String,Object> d){
  ledger(a,Db.uuid(d.get("batchId")),(String)d.get("locationCode"),"UNRESERVE",BigDecimal.ZERO,new BigDecimal(d.get("quantity").toString()).negate(),Db.uuid(d.get("dispenseId")));
 }

 /** Records that the medicine was prepared. Refused unless every check on the hospital's list is ticked. */
 public Reply prepare(Actor a,UUID key,UUID id,Prepare b){
  a.require(Perm.DISPENSE);technicianAllowed(a);
  if(b.checks()==null||b.checks().size()>64)throw new Violation("malformed_request");
  return db.command(a,key,"prepare",List.of(id,b),()->{
   Map<String,Object> d=lock(id);
   if(!"RELEASE_REQUESTED".equals(d.get("status")))throw new Violation("invalid_transition");
   List<String> required=db.activeCodes("PREPARATION_CHECKS","DEFAULT","preparation_checks_not_configured");
   if(!new HashSet<>(b.checks()).containsAll(required))throw new Violation("preparation_checks_incomplete");
   db.jdbc.update("UPDATE "+S+"dispenses SET status='PREPARED',preparation_checks=?::text[],prepared_by=?,prepared_at=?,row_version=row_version+1 WHERE dispense_id=?",
    "{"+String.join(",",b.checks().stream().map(c->Domain.code(c,"invalid_code")).toList())+"}",a.id(),db.ts(db.now()),id);
   db.audit(a,key,"DISPENSE",id,"PREPARED","RELEASE_REQUESTED","PREPARED",m());
   return new Reply(200,m("dispenseId",id,"status","PREPARED"));
  });
 }

 // ------------------------------------------------------------------- M13-S03 release: remote calls happen with no transaction open
 public Reply requestRelease(Actor a,UUID key,UUID id){return requestRelease(a,key,id,null);}
 /** substitute: the medicine given instead of the prescribed one, or null; others: the patient's other prescriptions, read only for a substitute. */
 private record Asking(TicketRequest request,String substitute,List<Map<String,Object>> others){}
 /**
  * Asks the prescribing service (M08) for a release ticket for exactly this order version, patient, medicine and quantity. The allergy record is
  * checked first, and what this person accepted is kept in the audit. The calls are made outside the database transaction.
  */
 public Reply requestRelease(Actor a,UUID key,UUID id,ReleaseRequest b){
  a.require(Perm.RELEASE_REQUEST);
  if(key==null)throw new Violation("idempotency_key_required");
  technicianAllowed(a);
  authority.preflight(a);
  tellPending(a,key,id);
  Asking asking=db.scoped(a,()->{
   Map<String,Object> d=db.one("SELECT * FROM "+S+"dispenses WHERE dispense_id=?",id);
   if(!db.rows("SELECT 1 FROM "+S+"release_tickets WHERE dispense_id=?",id).isEmpty()&&!"CONSUME_PENDING".equals(d.get("status")))throw new Violation("ticket_already_issued");
   if(!"RESERVED".equals(d.get("status")))throw new Violation("invalid_transition");
   if(Boolean.TRUE.equals(d.get("stopRequested")))throw new Violation("stop_requested");
   if(d.get("unitSystem")==null||d.get("unitCode")==null)throw new Violation("unit_system_required");
   TicketRequest ticket=new TicketRequest(ReleaseAuthority.commandId(id,"issue"),id,Db.uuid(d.get("orderRef")),((Number)d.get("orderVersion")).longValue(),Db.uuid(d.get("patientRef")),(String)d.get("reservationDigest"),new Quantity(covered(d),(String)d.get("unitSystem"),(String)d.get("unitCode")));
   boolean changed=d.get("substitutionId")!=null;
   return new Asking(ticket,changed?(String)d.get("productCode"):null,changed?otherOrders(ticket.orderRef(),ticket.patientRef()):List.of());
  });
  TicketRequest request=asking.request();
  AllergyRead allergy=allergyCheck(a,request.patientRef(),b!=null&&Boolean.TRUE.equals(b.allergyUnreadAcknowledged()));
  // Kept in the audit record of the release: what could not be read or was found, and that this person went on.
  Map<String,Object> checked=new LinkedHashMap<>();
  if(allergyUnread(allergy))checked.put("allergyUnreadAcknowledged",true);
  if("HAS_ALLERGIES".equals(allergy.state())){
   String why=b==null||b.allergyReason()==null?"":b.allergyReason().trim();
   if(why.length()>600)throw new Violation("malformed_request");
   if(why.length()<3){if(db.scoped(a,this::allergyReasonRequired))throw new Violation("allergy_reason_required");}
   else checked.put("allergyReason",why);
  }
  if(asking.substitute()!=null){
   SubstituteCheck check=checkSubstitute(a,asking.substitute(),asking.others(),allergy);
   String reason=b==null?null:b.substituteOverrideReasonCode();
   check.enforce(b==null?null:b.substituteCheckDigest(),reason,technician(a));
   checked.put("substituteCheck",check.status());checked.put("substituteCheckDigest",check.digest());
   if(check.acknowledgementRequired())checked.put("substituteCheckAcknowledged",true);
   if(check.overrideRequired())checked.put("substituteOverrideReasonCode",reason);
  }
  Ticket t;
  // The derived command id makes a retry after a lost response a replay of the same ticket, so nothing is issued twice.
  try{t=authority.requestTicket(a,request);}catch(OutcomeUnknown e){throw new Violation("release_outcome_unknown",List.of(e.reason()));}
  if(t==null||!id.equals(t.dispenseId())||t.safetyRevision()<1||t.orderVersion()!=request.orderVersion()||!request.reservationDigest().equals(t.reservationDigest())||t.expiresAt()==null||!t.expiresAt().isAfter(db.now()))
   throw new Violation("release_ticket_invalid");
  return db.scoped(a,()->{
   Map<String,Object> d=lock(id);
   String from=(String)d.get("status");
   if(!"RESERVED".equals(from))throw new Violation("invalid_transition");
   if(!db.rows("SELECT 1 FROM "+S+"release_tickets WHERE dispense_id=?",id).isEmpty())throw new Violation("ticket_already_issued");
   db.jdbc.update("INSERT INTO "+S+"release_tickets(ticket_id,cell_id,facility_id,dispense_id,safety_revision,order_version,reservation_digest,expires_at,status) VALUES (?,?,?,?,?,?,?,?,'ISSUED')",
    t.ticketId(),a.cell(),a.facility(),id,t.safetyRevision(),t.orderVersion(),t.reservationDigest(),db.ts(t.expiresAt()));
   String to="RELEASE_REQUESTED";
   move(id,to);
   checked.put("ticketId",t.ticketId().toString());checked.put("safetyRevision",t.safetyRevision());
   db.audit(a,key,"DISPENSE",id,"RELEASE_TICKET_ISSUED",from,to,checked);
   return new Reply(201,m("dispenseId",id,"ticketId",t.ticketId(),"safetyRevision",t.safetyRevision(),"expiresAt",t.expiresAt().toString(),"status",to));
  });
 }

 /** The part of the prescription this dispense stands for, as the prescribing service counts it. */
 private static BigDecimal covered(Map<String,Object> d){return new BigDecimal((d.get("coversQuantity")==null?d.get("quantity"):d.get("coversQuantity")).toString());}
 private record Consuming(ConsumeRequest request,Reply earlier,boolean expired){}

 /**
  * Consumes the one-use ticket immediately before handover. An expired ticket is refused here and is not replaced: contract v1 gives one ticket per dispense id, so the
  * reservation is released and a new dispense id is used. Step one commits the intent, so a crash or lost response leaves CONSUME_PENDING: repeat attempts are refused
  * and the only way forward is a status lookup by dispense id or human reconciliation. Consumed tickets are never reopened.
  */
 public Reply consume(Actor a,UUID key,UUID id){
  a.require(Perm.RELEASE_CONSUME);
  if(key==null)throw new Violation("idempotency_key_required");
  technicianAllowed(a);
  authority.preflight(a); // an identity failure must surface before the intent commits, so it can never strand the dispense in CONSUME_PENDING
  Consuming step=db.scoped(a,()->{
   Map<String,Object> d=lock(id);
   String status=(String)d.get("status");
   if("AUTHORIZED".equals(status)||"DENIED".equals(status))return new Consuming(null,new Reply(200,decisionView(id)),false);
   if("CONSUME_PENDING".equals(status))throw new Violation("outcome_unknown_use_status_lookup");
   if(!"PREPARED".equals(status))throw new Violation("invalid_transition");
   if(Boolean.TRUE.equals(d.get("stopRequested")))throw new Violation("stop_requested");
   // The second check: the person who prepared a controlled medicine (or any medicine, when the hospital says so) never takes its release decision.
   // It is a pharmacist's check: a technician prepares such a medicine and hands it over, but never releases it.
   if(Boolean.TRUE.equals(db.one("SELECT "+SECOND_PERSON+" AS two_people FROM "+S+"dispenses d WHERE d.dispense_id=?",id).get("twoPeople"))){
    pharmacistOnly(a);
    if(a.id().equals(d.get("preparedBy")))throw new Violation("release_approver_must_be_independent");
   }
   var live=db.rows("SELECT ticket_id,safety_revision,order_version,reservation_digest,expires_at,status FROM "+S+"release_tickets WHERE dispense_id=? AND status='ISSUED' FOR UPDATE",id);
   if(live.isEmpty())throw new Violation("release_ticket_required");
   Map<String,Object> t=live.getFirst();
   UUID ticket=Db.uuid(t.get("ticketId"));
   if(!Instant.parse((String)t.get("expiresAt")).isAfter(db.now())){
    db.jdbc.update("UPDATE "+S+"release_tickets SET status='EXPIRED' WHERE ticket_id=?",ticket);
    db.audit(a,key,"DISPENSE",id,"RELEASE_TICKET_EXPIRED",status,status,m("ticketId",ticket.toString()));
    return new Consuming(null,null,true);
   }
   db.jdbc.update("UPDATE "+S+"release_tickets SET status='CONSUMING' WHERE ticket_id=?",ticket);
   db.jdbc.update("UPDATE "+S+"dispenses SET status='CONSUME_PENDING',release_checked_by=?,row_version=row_version+1 WHERE dispense_id=?",a.id(),id);
   db.audit(a,key,"DISPENSE",id,"RELEASE_CONSUME_STARTED",status,"CONSUME_PENDING",m("ticketId",ticket.toString()));
   return new Consuming(new ConsumeRequest(ReleaseAuthority.commandId(id,"consume"),ticket,id,((Number)t.get("safetyRevision")).longValue(),((Number)t.get("orderVersion")).longValue(),((String)t.get("reservationDigest")).trim()),null,false);
  });
  if(step.expired())throw new Violation("release_ticket_expired");
  if(step.earlier()!=null)return step.earlier();
  Decision decision;
  try{decision=authority.consume(a,step.request());}
  catch(RuntimeException e){ // any failure after the intent committed leaves the physical truth unknown: never retried, always reconciled
   db.scoped(a,()->{openException(a,key,id,"OUTCOME_UNKNOWN",m("note","response to consume-release was lost"));return true;});
   throw new Violation("outcome_unknown_use_status_lookup");
  }
  return record(a,key,id,step.request(),decision);
 }

 /**
  * Writes the answer of the prescribing service. An answer about another ticket, dispense or safety revision is not used: it opens an exception and
  * nothing is given.
  */
 private Reply record(Actor a,UUID key,UUID id,ConsumeRequest request,Decision decision){
  return db.scoped(a,()->{
   Map<String,Object> d=lock(id);
   if(!"CONSUME_PENDING".equals(d.get("status")))return new Reply(200,decisionView(id));
   // A denial may report the newer revision that caused it (contract section 5). An authorization must carry the exact revision the ticket is bound to.
   if(decision==null||decision.outcome()==null||!request.ticketId().equals(decision.ticketId())||!id.equals(decision.dispenseId())||(decision.outcome()==Outcome.AUTHORIZED&&decision.safetyRevision()!=request.safetyRevision())){
    openException(a,key,id,"OUTCOME_UNKNOWN",m("note","release decision did not match the consumed ticket and safety revision"));
    return new Reply(409,m("error","release_decision_mismatch","details",List.of()));
   }
   String outcome=decision.outcome().name();
   String denial=decision.outcome()==Outcome.DENIED?(decision.denialCode()==null?"DENIED_UNSPECIFIED":decision.denialCode()):null;
   db.jdbc.update("INSERT INTO "+S+"release_decisions(cell_id,facility_id,dispense_id,decision_id,ticket_id,outcome,safety_revision,denial_code,recorded_by) VALUES (?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),id,decision.decisionId(),request.ticketId(),outcome,request.safetyRevision(),denial,a.id());
   db.jdbc.update("UPDATE "+S+"release_tickets SET status=? WHERE ticket_id=?",decision.outcome()==Outcome.AUTHORIZED?"CONSUMED":"DENIED",request.ticketId());
   move(id,outcome);
   db.audit(a,key,"DISPENSE",id,"RELEASE_DECISION_"+outcome,"CONSUME_PENDING",outcome,m("safetyRevision",request.safetyRevision()));
   return new Reply(200,decisionView(id));
  });
 }
 private Map<String,Object> decisionView(UUID id){
  return db.one("SELECT d.dispense_id,d.status,r.outcome,r.safety_revision,r.denial_code,r.recorded_at FROM "+S+"dispenses d LEFT JOIN "+S+"release_decisions r ON r.cell_id=d.cell_id AND r.facility_id=d.facility_id AND r.dispense_id=d.dispense_id WHERE d.dispense_id=?",id);
 }

 /** After a lost response: asks M08 by dispense id. It never issues a new ticket and never infers success. */
 public Reply statusLookup(Actor a,UUID key,UUID id){
  a.require(Perm.RELEASE_READ);
  if(key==null)throw new Violation("idempotency_key_required");
  ConsumeRequest pending=db.scoped(a,()->{
   Map<String,Object> d=db.one("SELECT status FROM "+S+"dispenses WHERE dispense_id=?",id);
   if(!"CONSUME_PENDING".equals(d.get("status")))return new ConsumeRequest(null,null,id,0,0,"");
   Map<String,Object> t=db.one("SELECT ticket_id,safety_revision,order_version,reservation_digest FROM "+S+"release_tickets WHERE dispense_id=? AND status='CONSUMING'",id);
   return new ConsumeRequest(ReleaseAuthority.commandId(id,"consume"),Db.uuid(t.get("ticketId")),id,((Number)t.get("safetyRevision")).longValue(),((Number)t.get("orderVersion")).longValue(),((String)t.get("reservationDigest")).trim());
  });
  if(pending.ticketId()==null)return new Reply(200,db.scoped(a,()->decisionView(id)));
  Lookup found;
  try{found=authority.lookup(a,id);}catch(OutcomeUnknown e){throw new Violation("release_outcome_unknown",List.of(e.reason()));} // contract 4.3: unknown is never "no"
  if(found!=null&&(found.state()==LookupState.AUTHORIZED||found.state()==LookupState.DENIED))return record(a,key,id,pending,found.decision());
  if(found!=null&&found.state()==LookupState.STOP_REQUESTED)return db.scoped(a,()->{applyStop(a,key,id);return new Reply(200,decisionView(id));});
  return new Reply(200,m("dispenseId",id,"status","CONSUME_PENDING","releaseState",found==null?"ABSENT":found.state().name()));
 }

 // ------------------------------------------------------------------- M13-S04 physical handover
 public Reply handover(Actor a,UUID key,UUID id,Handover b){
  a.require(Perm.DISPENSE);technicianAllowed(a);
  Domain.text(b.recipientRef(),1,120,"invalid_text");
  Domain.code(b.recipientCheckCode(),"invalid_code");
  BigDecimal q=Domain.qty(b.quantity());
  if(!b.instructionsAcknowledged())throw new Violation("instructions_acknowledgement_required");
  if(b.occurredAt()!=null)try{Instant.parse(b.occurredAt());}catch(RuntimeException e){throw new Violation("invalid_text");}
  if(b.collectedBy()!=null&&!COLLECTORS.contains(b.collectedBy()))throw new Violation("invalid_code");
  String collector=b.recipientName()==null||b.recipientName().isBlank()?null:Domain.text(b.recipientName(),2,120,"invalid_text").strip();
  String phone=b.recipientPhone()==null||b.recipientPhone().isBlank()?null:Domain.text(b.recipientPhone(),3,40,"invalid_text").strip();
  String unpaidReason=b.paymentOverrideReason()==null||b.paymentOverrideReason().isBlank()?null:Domain.text(b.paymentOverrideReason().strip(),3,400,"invalid_text");
  PaymentGround ground=paymentGround(a,id);
  String stopped=authority.handoverRefusal(a,id); // asked with no transaction open; a death or a stop of a moment ago counts at once
  Reply reply=db.command(a,key,"handover",List.of(id,b.request()),()->{
   Instant occurred=db.now();
   // The prescription first, as everywhere: its "supplied" mark is written at the end.
   UUID order=Db.uuid(db.one("SELECT order_ref FROM "+S+"dispenses WHERE dispense_id=?",id).get("orderRef"));
   orderLocked(order);
   Map<String,Object> d=lock(id);
   if("HANDED_OVER".equals(d.get("status"))||"RECONCILED".equals(d.get("status")))throw new Violation("already_handed_over");
   if(!"AUTHORIZED".equals(d.get("status")))throw new Violation("release_authorization_required");
   if(stopped!=null)throw new Violation(stopped);
   if(Boolean.TRUE.equals(d.get("stopRequested")))throw new Violation("stop_requested");
   // Only when the hospital asked for it (stamped at the reservation); the database refuses the same (V565).
   if(Boolean.TRUE.equals(d.get("counsellingBlocksHandover"))&&!db.rows("SELECT 1 FROM "+S+"counselling_records c JOIN "+S+"dispenses x ON x.cell_id=c.cell_id AND x.facility_id=c.facility_id AND x.dispense_id=c.dispense_id WHERE x.order_ref=? AND c.status='WAITING' LIMIT 1",d.get("orderRef")).isEmpty())
    throw new Violation("counselling_waiting");
   // Payment before service. Inside the command, so a retry of a hand-over already done is answered as done.
   if(ground.refusal()!=null&&unpaidReason==null)throw new Violation(ground.refusal());
   String basis=ground.refusal()==null?ground.basis():"OVERRIDDEN",unpaid="OVERRIDDEN".equals(basis)?unpaidReason:null;
   // The batch was usable when it was reserved; it is read again now, with the same rule, because it may have expired or been recalled since.
   Map<String,Object> batch=db.one("SELECT status,expiry_date>? AS in_date FROM "+S+"batches WHERE batch_id=? FOR SHARE",db.today(),Db.uuid(d.get("batchId")));
   if("RECALLED".equals(batch.get("status")))throw new Violation("batch_recalled");
   if(!"ACTIVE".equals(batch.get("status")))throw new Violation("batch_quarantined");
   if(!Boolean.TRUE.equals(batch.get("inDate")))throw new Violation("batch_expired");
   if(new BigDecimal(d.get("quantity").toString()).compareTo(q)!=0)throw new Violation("handover_quantity_mismatch");
   if(!db.activeCodes("RECIPIENT_CHECKS","DEFAULT","recipient_checks_not_configured").contains(b.recipientCheckCode()))throw new Violation("recipient_check_not_configured");
   if(b.witnessId()==null&&Boolean.TRUE.equals(db.one("SELECT "+WITNESS+" AS needed FROM "+S+"dispenses d WHERE d.dispense_id=?",id).get("needed")))throw new Violation("witness_required");
   if(b.witnessId()!=null&&a.id().equals(b.witnessId()))throw new Violation("witness_must_be_independent");
   // A witness is never only a name in the request: they confirmed this hand-over themselves. The database asks for the same (V568).
   if(b.witnessId()!=null&&b.witnessProof()==null)throw new Violation("witness_not_confirmed");
   boolean nameNeeded=b.collectedBy()!=null&&!"PATIENT".equals(b.collectedBy())&&recipientNameRequired(id);
   if(nameNeeded&&collector==null)throw new Violation("recipient_name_required");
   String proof=b.witnessId()==null?null:witnesses.verify(b.witnessProof(),b.witnessId(),WitnessPin.requestHash(id,a.id()),occurred);
   db.jdbc.update("INSERT INTO "+S+"handovers(cell_id,facility_id,dispense_id,source,recipient_ref,recipient_check_code,quantity,instructions_acknowledged,witness_id,witness_proof_hash,actor_id,occurred_at,collected_by,recipient_name,recipient_phone,recipient_name_required,payment_required,payment_basis,payment_override_reason) VALUES (?,?,?,'NORMAL',?,?,?,true,?,?,?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),id,b.recipientRef(),b.recipientCheckCode(),q,b.witnessId(),proof,a.id(),db.ts(occurred),b.collectedBy(),collector,phone,nameNeeded,ground.required(),basis,unpaid);
   ledger(a,Db.uuid(d.get("batchId")),(String)d.get("locationCode"),"DISPENSE",q.negate(),q.negate(),id);
   db.jdbc.update("UPDATE "+S+"dispenses SET status='HANDED_OVER',handed_over_by=?,row_version=row_version+1 WHERE dispense_id=?",a.id(),id);
   settleSupplied(order);
   db.audit(a,key,"DISPENSE",id,"HANDED_OVER","AUTHORIZED","HANDED_OVER",handoverNotes(b,basis,unpaid));
   return new Reply(200,m("dispenseId",id,"status","HANDED_OVER"));
  });
  return new Reply(reply.status(),withConfirmation(a,key,id,reply));
 }
 /** Setting RECIPIENT_NAME_REQUIRED; "controlled" is read from the rule the supply was reserved under. */
 private boolean recipientNameRequired(UUID dispense){
  String rule=oneCode(RECIPIENT_NAME_REQUIRED,RECIPIENT_NAME_RULES,"CONTROLLED");
  if(!"CONTROLLED".equals(rule))return "ALWAYS".equals(rule);
  return !db.rows("SELECT 1 FROM "+S+"dispenses d LEFT JOIN "+S+"governed_config_versions c ON c.cell_id=d.cell_id AND c.facility_id=d.facility_id AND c.config_id=d.control_config_id WHERE d.dispense_id=? AND (d.controlled_by_name OR c.body->>'controlled'='true')",dispense).isEmpty();
 }
 /** For the audit record: who confirmed as witness and how, and the workstation's own time. */
 private static Map<String,Object> handoverNotes(Handover b,String basis,String unpaid){
  Map<String,Object> out=new LinkedHashMap<>();
  out.put("payment",basis);if(unpaid!=null)out.put("givenUnpaidBecause",unpaid);
  if(b.witnessId()!=null){out.put("witnessId",b.witnessId().toString());out.put("witnessConfirmedBy","PIN");}
  if(b.occurredAt()!=null)out.put("workstationTime",b.occurredAt());
  return out;
 }
 /** Adds m08Confirmed: does the prescribing service know of the handover yet? If not, the handover stands and is confirmed later. */
 private Map<String,Object> withConfirmation(Actor a,UUID key,UUID id,Reply reply){
  Map<String,Object> out=new LinkedHashMap<>(db.map(reply.body()));
  out.put("m08Confirmed",reply.status()==200&&confirmToM08(a,key,id));
  return out;
 }
 /** Contract 4.4, with no transaction open. The local handover is already durable, so a failure here is reported and retried, and never touches stock. */
 private boolean confirmToM08(Actor a,UUID key,UUID id){
  List<Map<String,Object>> pending=db.scoped(a,()->db.rows("SELECT t.ticket_id,h.actor_id,h.occurred_at,h.quantity,d.covers_quantity,d.unit_system,d.unit_code,v.substitute_name,v.new_dose_value,v.new_dose_unit_code FROM "+S+"handovers h JOIN "+S+"dispenses d ON d.cell_id=h.cell_id AND d.facility_id=h.facility_id AND d.dispense_id=h.dispense_id "+
   "LEFT JOIN "+S+"substitution_approvals v ON v.cell_id=d.cell_id AND v.facility_id=d.facility_id AND v.substitution_id=d.substitution_id "+
   "JOIN "+S+"release_tickets t ON t.cell_id=h.cell_id AND t.facility_id=h.facility_id AND t.dispense_id=h.dispense_id WHERE h.dispense_id=? AND h.source='NORMAL' AND t.status='CONSUMED' AND d.m08_handover_confirmed_at IS NULL",id));
  if(pending.isEmpty())return db.scoped(a,()->!db.rows("SELECT 1 FROM "+S+"dispenses WHERE dispense_id=? AND m08_handover_confirmed_at IS NOT NULL",id).isEmpty());
  Map<String,Object> h=pending.getFirst();
  try{authority.confirmHandover(a,ReleaseAuthority.commandId(id,"handover-confirmation"),Db.uuid(h.get("ticketId")),id,Db.uuid(h.get("actorId")),Instant.parse((String)h.get("occurredAt")),new Quantity(covered(h),(String)h.get("unitSystem"),(String)h.get("unitCode")),
   // The ward reads the medicine that was given and its own dose, not only the prescribed one.
   h.get("substituteName")==null?null:new ReleaseAuthority.ProductGiven((String)h.get("substituteName"),new BigDecimal(h.get("newDoseValue").toString()).stripTrailingZeros(),(String)h.get("newDoseUnitCode")));}
  catch(RuntimeException e){return false;}
  return db.scoped(a,()->{
   db.jdbc.update("UPDATE "+S+"dispenses SET m08_handover_confirmed_at=?,row_version=row_version+1 WHERE dispense_id=? AND m08_handover_confirmed_at IS NULL",db.ts(db.now()),id);
   db.audit(a,key,"DISPENSE",id,"M08_HANDOVER_CONFIRMED","HANDED_OVER","HANDED_OVER",m());
   return true;
  });
 }
 /** Retries the confirmation to M08 after a failure. Never moves stock and never repeats the handover. */
 public Reply retryConfirmation(Actor a,UUID key,UUID id){
  a.require(Perm.RELEASE_CONFIRM);
  if(key==null)throw new Violation("idempotency_key_required");
  db.scoped(a,()->db.one("SELECT dispense_id FROM "+S+"handovers WHERE dispense_id=?",id));
  return new Reply(200,m("dispenseId",id,"m08Confirmed",confirmToM08(a,key,id)));
 }
 /** Section 4.5 has one idempotent command per dispense. The peer authenticates the current caller,
  * while the message names the original resolver even when another shift retries it. */
 boolean resolveStopAtM08(Actor a,UUID key,UUID id){
  Map<String,Object> row=db.scoped(a,()->{
   Map<String,Object> d=lock(id);
   if(d.get("m08StopConfirmedAt")!=null)return m("confirmed",true);
   // The prescribing service already has the same answer for this supply: it was recorded as not given before the stop arrived.
   if(d.get("m08NotGivenConfirmedAt")!=null){
    db.jdbc.update("UPDATE "+S+"dispenses SET m08_stop_attempted_at=?,m08_stop_confirmed_at=? WHERE dispense_id=?",db.ts(db.now()),db.ts(db.now()),id);
    return m("confirmed",true);
   }
   // The local audit sequence orders resolutions even if their timestamps coincide. Older deployments
   // already wrote these audit events and the immutable physical handover, so they are recoverable too.
   var resolvers=db.rows("SELECT audit.actor_id FROM "+S+"audit_events audit JOIN "+S+"dispense_exceptions ex ON ex.cell_id=audit.cell_id AND ex.facility_id=audit.facility_id AND ex.exception_id=audit.aggregate_id "+
    "WHERE ex.dispense_id=? AND ex.kind='STOP_REQUESTED' AND ex.status='RESOLVED' AND audit.aggregate_type='EXCEPTION' AND audit.action='RESOLVED' ORDER BY audit.seq LIMIT 1",id);
   if(resolvers.isEmpty())throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE "+S+"dispenses SET m08_stop_attempted_at=? WHERE dispense_id=?",db.ts(db.now()),id);
   var ticket=db.rows("SELECT ticket_id FROM "+S+"release_tickets WHERE dispense_id=? AND status IN ('CONSUMED','CONSUMING')",id);
   boolean occurred=!db.rows("SELECT 1 FROM "+S+"handovers WHERE dispense_id=?",id).isEmpty();
   if(ticket.isEmpty()||(!occurred&&!"RESERVATION_RELEASED".equals(d.get("status"))))return m("confirmed",false);
   return m("ticket",ticket.getFirst().get("ticketId"),"resolvedBy",resolvers.getFirst().get("actorId"),"occurred",occurred);
  });
  if(row.containsKey("confirmed"))return Boolean.TRUE.equals(row.get("confirmed"));
  try{
   authority.resolveStop(a,ReleaseAuthority.commandId(id,"stop-resolution"),Db.uuid(row.get("ticket")),id,(boolean)row.get("occurred"),Db.uuid(row.get("resolvedBy")));
  }catch(RuntimeException unavailable){return false;}
  return db.scoped(a,()->{
   int changed=db.jdbc.update("UPDATE "+S+"dispenses SET m08_stop_confirmed_at=? WHERE dispense_id=? AND m08_stop_confirmed_at IS NULL",db.ts(db.now()),id);
   if(changed==1)db.audit(a,key,"DISPENSE",id,"M08_STOP_CONFIRMED",null,null,m("resolvedBy",row.get("resolvedBy"),"handoverOccurred",row.get("occurred")));
   return true;
  });
 }

 /** The batch of a supply, for the one-person rule. A supply that had a witness, or was reserved as controlled, keeps two people whatever the rules say today. */
 List<UUID> batchForOnePerson(UUID id){
  Map<String,Object> d=db.one("SELECT batch_id,witness_required OR controlled_by_name AS two FROM "+S+"dispenses WHERE dispense_id=?",id);
  if(Boolean.TRUE.equals(d.get("two")))throw new Violation("controlled_needs_two_people");
  return List.of(Db.uuid(d.get("batchId")));
 }
 /** Closes a completed dispense, with no unresolved exception: a different person from the one who handed over, unless the hospital says one is enough. */
 public Reply reconcile(Actor a,UUID key,UUID id){
  people.mayDecide(a,SecondPersonService.PROBLEMS,Perm.EXCEPTION_RESOLVE);
  var ask=people.ask(a,SecondPersonService.PROBLEMS);
  return db.command(a,key,"reconcile",id,()->{
   Map<String,Object> d=lock(id);
   if(!"HANDED_OVER".equals(d.get("status")))throw new Violation("invalid_transition");
   boolean both=people.check(a,ask,d.get("handedOverBy"),"reconciler_must_be_independent",()->batchForOnePerson(id));
   if(!db.rows("SELECT 1 FROM "+S+"dispense_exceptions WHERE dispense_id=? AND status<>'RESOLVED'",id).isEmpty())throw new Violation("unresolved_exception");
   db.jdbc.update("UPDATE "+S+"dispenses SET status='RECONCILED',reconciled_by=?,row_version=row_version+1 WHERE dispense_id=?",a.id(),id);
   db.audit(a,key,"DISPENSE",id,"RECONCILED","HANDED_OVER","RECONCILED",SecondPersonService.alone(both,m()));
   return new Reply(200,m("dispenseId",id,"status","RECONCILED"));
  });
 }

 // ------------------------------------------------------------------- reads
 // ------------------------------------------------------------------- order care: questions, holds, notes, review decisions (drawn pages)
 private Map<String,Object> orderLocked(UUID order){return db.one("SELECT order_ref,patient_ref,status FROM "+S+"order_feed WHERE order_ref=? FOR UPDATE",order);}
 /** Refuses a dispense that belongs to another order. */
 private void dispenseBelongs(UUID order,UUID dispense){
  if(dispense==null)return;
  Map<String,Object> d=db.one("SELECT order_ref FROM "+S+"dispenses WHERE dispense_id=?",dispense);
  if(!order.equals(Db.uuid(d.get("orderRef"))))throw new Violation("dispense_order_mismatch");
 }
 private static String holdReason(String question){String q=question.strip();return q.length()>400?q.substring(0,400):q;}
 /** Asks the doctor a question about an order and, if wanted, puts the order on hold in the same transaction. The doctor is told after it is saved. */
 public Reply askDoctor(Actor a,UUID key,UUID order,AskDoctor b){
  a.require(Perm.DISPENSE);
  String reason=Domain.code(b.reasonCode(),"invalid_code");Domain.text(b.message(),3,1000,"invalid_text");
  Reply asked=db.command(a,key,"order.ask",List.of(order,b),()->{
   Map<String,Object> o=orderLocked(order);
   if(!"ACTIVE".equals(o.get("status")))throw new Violation("order_not_active");
   dispenseBelongs(order,b.dispenseId());
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"order_questions(question_id,cell_id,facility_id,order_ref,dispense_id,patient_ref,reason_code,message,status,asked_by) VALUES (?,?,?,?,?,?,?,?, 'OPEN',?)",
    id,a.cell(),a.facility(),order,b.dispenseId(),Db.uuid(o.get("patientRef")),reason,b.message().strip(),a.id());
   boolean hold=Boolean.TRUE.equals(b.hold())&&db.rows("SELECT 1 FROM "+S+"order_holds WHERE order_ref=? AND status='ACTIVE' FOR UPDATE",order).isEmpty();
   if(hold)db.jdbc.update("INSERT INTO "+S+"order_holds(hold_id,cell_id,facility_id,order_ref,dispense_id,reason,status,held_by) VALUES (?,?,?,?,?,?, 'ACTIVE',?)",
    UUID.randomUUID(),a.cell(),a.facility(),order,b.dispenseId(),holdReason(b.message()),a.id());
   db.audit(a,key,"ORDER_QUESTION",id,"ASKED",null,"OPEN",m("reasonCode",reason,"dispenseId",b.dispenseId()==null?"":b.dispenseId().toString(),"held",hold));
   return new Reply(201,m("questionId",id,"orderRef",order,"status","OPEN","held",hold));
  });
  return withDoctorTold(a,key,asked);
 }
 /** The question is saved first; then the prescriber is told. The answer says whether the message left, so the pharmacist can send it again or call. */
 private Reply withDoctorTold(Actor a,UUID key,Reply asked){
  Map<String,Object> out=new LinkedHashMap<>(db.map(asked.body()));
  out.put("doctorTold",tellDoctor(a,key,Db.uuid(out.get("questionId"))));
  return new Reply(asked.status(),out);
 }
 /** "Tell the doctor again", for a question whose message did not leave. */
 public Map<String,Object> tellAgain(Actor a,UUID key,UUID question){
  a.require(Perm.DISPENSE);
  if(key==null)throw new Violation("idempotency_key_required");
  return m("questionId",question,"doctorTold",tellDoctor(a,key,question));
 }
 /** Tells the prescribing service about an open question. False when it cannot be reached; the question stays saved and can be sent again. */
 private boolean tellDoctor(Actor a,UUID key,UUID question){
  Map<String,Object> q=db.scoped(a,()->db.one("SELECT order_ref,status,doctor_told_at FROM "+S+"order_questions WHERE question_id=?",question));
  if(q.get("doctorToldAt")!=null)return true;
  if(!"OPEN".equals(q.get("status")))return false;
  try{authority.questionAsked(a,question,Db.uuid(q.get("orderRef")));}
  catch(RuntimeException unavailable){return false;}
  return db.scoped(a,()->{
   if(db.jdbc.update("UPDATE "+S+"order_questions SET doctor_told_at=?,row_version=row_version+1 WHERE question_id=? AND doctor_told_at IS NULL",db.ts(db.now()),question)==1)
    db.audit(a,key,"ORDER_QUESTION",question,"DOCTOR_TOLD",null,null,m());
   return true;
  });
 }
 /**
  * A person outside the pharmacy (doctor, ward nurse) reads the pharmacy side of one order only when the medication service lets that same person open
  * the prescription; otherwise the answer is "not found". The question is asked with no transaction open. Pharmacy staff read by their own permission.
  */
 void requireOrderRead(Actor a,UUID order){
  if(a.grants().contains(Perm.READ))return;
  if(!a.grants().contains(Perm.QUESTION_REPLY))a.require(Perm.ORDER_CARE_READ);
  if(!authority.prescriptionVisible(a,order))throw new Violation("not_found");
 }
 /** Which prescriptions have a question waiting for the doctor: references only. The text is read per order, under {@link #requireOrderRead}. */
 public List<Map<String,Object>> openQuestions(Actor a){
  if(!a.grants().contains(Perm.READ))a.require(Perm.QUESTION_REPLY);
  return db.scoped(a,()->db.rows("SELECT question_id,order_ref,asked_at FROM "+S+"order_questions WHERE status='OPEN' ORDER BY asked_at DESC LIMIT 500"));
 }
 /**
  * What the pharmacy did with one prescription, for the doctor and the ward: hold and reason, substitutions, questions and answers, stops and what was done.
  * No stock, batch or price. An order the pharmacy never received is "not found".
  */
 public Map<String,Object> orderCare(Actor a,UUID order){
  requireOrderRead(a,order);
  return db.scoped(a,()->{
   Map<String,Object> out=new LinkedHashMap<>(db.one("SELECT order_ref,patient_ref,order_version,product_code,status,source_status,received_at FROM "+S+"order_feed WHERE order_ref=?",order));
   out.put("holds",db.rows("SELECT hold_id,reason,status,held_by,held_at,released_by,released_at,release_reason FROM "+S+"order_holds WHERE order_ref=? ORDER BY held_at DESC LIMIT 20",order));
   out.put("substitutions",db.rows("SELECT substitution_id,order_version,original_product_code,substitute_product_code,substitute_name,new_dose_value,new_dose_unit_code,new_quantity,reason,status,requested_by,requested_at,decided_by,decided_at FROM "+S+"substitution_approvals WHERE order_ref=? ORDER BY requested_at DESC LIMIT 20",order));
   out.put("questions",db.rows("SELECT question_id,reason_code,message,status,asked_by,asked_at,reply_text,replied_by,replied_at,doctor_told_at FROM "+S+"order_questions WHERE order_ref=? ORDER BY asked_at DESC LIMIT 20",order));
   out.put("stops",db.rows("SELECT stop_id,source_status,status,received_at,what_was_done,closed_by,closed_at FROM "+S+"order_stops WHERE order_ref=? ORDER BY received_at DESC LIMIT 20",order));
   out.put("notSupplied",db.rows("SELECT record_id,order_version,reason_code,note,quantity,recorded_by,recorded_at FROM "+S+"not_supplied_records WHERE order_ref=? ORDER BY recorded_at DESC LIMIT 20",order));
   // Who took it is the pharmacy's own record; the doctor reads that it happened, why, and how much.
   out.put("givenInError",db.rows("SELECT dispense_id,quantity,reason,recorded_by,recorded_at FROM "+S+"given_in_error_records WHERE order_ref=? ORDER BY recorded_at DESC LIMIT 20",order));
   return out;
  });
 }
 /**
  * Whether the newest message of one prescription reached the pharmacy, for the doctor who wrote it (HND-02): "received", or "refused" with the reason. The
  * pharmacist sees the same refusal on the queue and can send it again; without this the doctor would wait for a pharmacy that has nothing.
  */
 public Map<String,Object> orderDelivery(Actor a,UUID order){
  requireOrderRead(a,order);
  return db.scoped(a,()->{
   var last=db.rows("SELECT d.kind,d.order_version,d.status,d.last_error,d.occurred_at,EXISTS (SELECT 1 FROM "+S+"order_feed o WHERE o.order_ref=d.order_ref AND o.order_version>=d.order_version) AS in_feed FROM "+S+"feed_deliveries d WHERE d.order_ref=? AND d.kind='ORDER' ORDER BY d.order_version DESC NULLS LAST,d.occurred_at DESC LIMIT 1",order);
   if(last.isEmpty())throw new Violation("not_found");
   var d=last.getFirst();boolean received=Boolean.TRUE.equals(d.get("inFeed"))||"DELIVERED".equals(d.get("status"));
   // SKIPPED without a quantity is not a refusal of the pharmacy, but the doctor has to act all the same.
   boolean refused=!received&&("BLOCKED".equals(d.get("status"))||"SKIPPED".equals(d.get("status"))&&"NO_DISPENSE_QUANTITY".equals(d.get("lastError")));
   return m("orderRef",order,"state",received?"RECEIVED":refused?"REFUSED":"WAITING","reason",refused?d.get("lastError"):null,"kind",d.get("kind"),"sentAt",d.get("occurredAt"));
  });
 }
 /** The prescriber's reply: from the doctor's own page (QUESTION_REPLY, on a prescription that doctor may open) or from the prescribing service (FEED). The pharmacist reads it on the order. */
 public Reply replyQuestion(Actor a,UUID key,UUID id,ReplyQuestion b){
  Domain.text(b.reply(),3,1000,"invalid_text");
  if(!a.grants().contains(Perm.FEED)){
   a.require(Perm.QUESTION_REPLY);
   UUID order=db.scoped(a,()->Db.uuid(db.one("SELECT order_ref FROM "+S+"order_questions WHERE question_id=?",id).get("orderRef")));
   if(!authority.prescriptionVisible(a,order))throw new Violation("not_found");
  }
  return db.command(a,key,"order.reply",List.of(id,b),()->{
   Map<String,Object> q=db.one("SELECT status FROM "+S+"order_questions WHERE question_id=? FOR UPDATE",id);
   if(!"OPEN".equals(q.get("status")))throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE "+S+"order_questions SET status='REPLIED',reply_text=?,replied_by=?,replied_at=?,row_version=row_version+1 WHERE question_id=?",b.reply().strip(),a.id(),db.ts(db.now()),id);
   db.audit(a,key,"ORDER_QUESTION",id,"REPLIED","OPEN","REPLIED",m());
   return new Reply(200,m("questionId",id,"status","REPLIED"));
  });
 }
 /** The questions to the doctor on one prescription, with the answers. For who may read that prescription; others get "not found". */
 public List<Map<String,Object>> questionsOf(Actor a,UUID order){
  requireOrderRead(a,order);
  return db.scoped(a,()->{db.one("SELECT order_ref FROM "+S+"order_feed WHERE order_ref=?",order);
   return db.rows("SELECT question_id,order_ref,dispense_id,patient_ref,reason_code,message,status,asked_by,asked_at,reply_text,replied_by,replied_at,doctor_told_at FROM "+S+"order_questions WHERE order_ref=? ORDER BY asked_at DESC LIMIT 100",order);});
 }
 /** Puts an order on hold with a reason. One active hold per order. */
 public Reply putHold(Actor a,UUID key,UUID order,HoldOrder b){
  a.require(Perm.DISPENSE);
  Domain.text(b.reason(),3,400,"invalid_text");
  return db.command(a,key,"order.hold",List.of(order,b),()->{
   orderLocked(order);dispenseBelongs(order,b.dispenseId());
   if(!db.rows("SELECT 1 FROM "+S+"order_holds WHERE order_ref=? AND status='ACTIVE' FOR UPDATE",order).isEmpty())throw new Violation("order_already_on_hold");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"order_holds(hold_id,cell_id,facility_id,order_ref,dispense_id,reason,status,held_by) VALUES (?,?,?,?,?,?, 'ACTIVE',?)",
    id,a.cell(),a.facility(),order,b.dispenseId(),b.reason().strip(),a.id());
   db.audit(a,key,"ORDER_HOLD",id,"HELD",null,"ACTIVE",m("dispenseId",b.dispenseId()==null?"":b.dispenseId().toString()));
   return new Reply(201,m("holdId",id,"orderRef",order,"status","ACTIVE"));
  });
 }
 /** Ends a hold. The person who placed it may, and any pharmacist. */
 public Reply releaseHold(Actor a,UUID key,UUID id,ReleaseHold b){
  a.require(Perm.DISPENSE);
  String reason=b==null||b.reason()==null||b.reason().isBlank()?null:Domain.text(b.reason(),3,400,"invalid_text");
  return db.command(a,key,"order.hold.release",List.of(id,b==null?new ReleaseHold(null):b),()->{
   Map<String,Object> h=db.one("SELECT status,order_ref,held_by FROM "+S+"order_holds WHERE hold_id=? FOR UPDATE",id);
   if(!"ACTIVE".equals(h.get("status")))throw new Violation("invalid_transition");
   // A technician lifts only their own hold: another person's hold may be a clinical decision.
   if(!a.id().equals(Db.uuid(h.get("heldBy"))))pharmacistOnly(a);
   db.jdbc.update("UPDATE "+S+"order_holds SET status='RELEASED',released_by=?,released_at=?,release_reason=?,row_version=row_version+1 WHERE hold_id=?",a.id(),db.ts(db.now()),reason,id);
   db.audit(a,key,"ORDER_HOLD",id,"RELEASED","ACTIVE","RELEASED",m());
   return new Reply(200,m("holdId",id,"orderRef",h.get("orderRef"),"status","RELEASED"));
  });
 }
 /** The holds on one prescription. For who may read that prescription; others get "not found". */
 public List<Map<String,Object>> holdsOf(Actor a,UUID order){
  requireOrderRead(a,order);
  return db.scoped(a,()->{db.one("SELECT order_ref FROM "+S+"order_feed WHERE order_ref=?",order);
   return db.rows("SELECT hold_id,order_ref,dispense_id,reason,status,held_by,held_at,released_by,released_at,release_reason FROM "+S+"order_holds WHERE order_ref=? ORDER BY held_at DESC LIMIT 100",order);});
 }
 /** A pharmacist note on the order, append only: notes are never edited or deleted (V011 trigger). */
 public Reply saveNote(Actor a,UUID key,UUID order,SaveNote b){
  a.require(Perm.DISPENSE);
  Domain.text(b.note(),1,1000,"invalid_text");
  return db.command(a,key,"order.note",List.of(order,b),()->{
   Map<String,Object> o=orderLocked(order);
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"order_notes(note_id,cell_id,facility_id,order_ref,patient_ref,note,recorded_by) VALUES (?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),order,Db.uuid(o.get("patientRef")),b.note().strip(),a.id());
   db.audit(a,key,"ORDER_NOTE",id,"SAVED",null,"SAVED",m());
   return new Reply(201,m("noteId",id,"orderRef",order,"recordedAt",db.now().toString()));
  });
 }
 /** The pharmacy notes on one prescription, newest first. */
 public List<Map<String,Object>> notesOf(Actor a,UUID order){
  a.require(Perm.READ);
  return db.scoped(a,()->{db.one("SELECT order_ref FROM "+S+"order_feed WHERE order_ref=?",order);
   return db.rows("SELECT note_id,order_ref,patient_ref,note,recorded_by,recorded_at FROM "+S+"order_notes WHERE order_ref=? ORDER BY recorded_at DESC LIMIT 100",order);});
 }
 /**
  * The drawn Medication Review decision. AUTHORIZE records the pharmacist's review (the release consumption itself stays the second-check
  * step in the dispense drawer); HOLD also puts the order on hold; CANCEL stops what is still to give ({@link #cancelRest}); ASK also asks the prescriber.
  * A note is required for every decision except AUTHORIZE, as drawn.
  */
 public Reply reviewDecision(Actor a,UUID key,UUID order,ReviewDecision b){
  a.require(Perm.DISPENSE);
  if(b.decision()==null||!REVIEW_DECISIONS.contains(b.decision()))throw new Violation("invalid_code");
  if("AUTHORIZE".equals(b.decision()))pharmacistOnly(a);
  String note=b.note()==null||b.note().isBlank()?null:Domain.text(b.note(),1,1000,"invalid_text");
  if(!"AUTHORIZE".equals(b.decision()))Domain.text(note,3,1000,"invalid_text");
  Reply decided=db.command(a,key,"order.review",List.of(order,b),()->{
   Map<String,Object> o=orderLocked(order);dispenseBelongs(order,b.dispenseId());
   UUID review=UUID.randomUUID(),question=UUID.randomUUID();
   if("HOLD".equals(b.decision())){
    if(!db.rows("SELECT 1 FROM "+S+"order_holds WHERE order_ref=? AND status='ACTIVE' FOR UPDATE",order).isEmpty())throw new Violation("order_already_on_hold");
    db.jdbc.update("INSERT INTO "+S+"order_holds(hold_id,cell_id,facility_id,order_ref,dispense_id,reason,status,held_by) VALUES (?,?,?,?,?,?, 'ACTIVE',?)",
     UUID.randomUUID(),a.cell(),a.facility(),order,b.dispenseId(),note,a.id());
   }
   boolean cancel="CANCEL".equals(b.decision()),tell=cancel||"ASK".equals(b.decision());
   List<String> notGiven=cancel?cancelRest(a,key,order,note):List.of();
   // The doctor reads why the prescription was cancelled in the same messages as a question, and can answer.
   if(tell)db.jdbc.update("INSERT INTO "+S+"order_questions(question_id,cell_id,facility_id,order_ref,dispense_id,patient_ref,reason_code,message,status,asked_by) VALUES (?,?,?,?,?,?,?,?, 'OPEN',?)",
     question,a.cell(),a.facility(),order,b.dispenseId(),Db.uuid(o.get("patientRef")),cancel?CANCELLED:"REVIEW",note,a.id());
   db.jdbc.update("INSERT INTO "+S+"medication_review_decisions(review_id,cell_id,facility_id,order_ref,dispense_id,decision,note,decided_by) VALUES (?,?,?,?,?,?,?,?)",
    review,a.cell(),a.facility(),order,b.dispenseId(),b.decision(),note,a.id());
   db.audit(a,key,"ORDER_REVIEW",review,b.decision(),null,b.decision(),m("dispenseId",b.dispenseId()==null?"":b.dispenseId().toString()));
   Map<String,Object> out=m("reviewId",review,"orderRef",order,"decision",b.decision(),"status",b.decision());
   if(tell)out.put("questionId",question);
   if(!notGiven.isEmpty())out.put("notGiven",notGiven);
   return new Reply(200,out);
  });
  Map<String,Object> said=db.map(decided.body());
  if(said.get("notGiven") instanceof List<?> l)for(Object id:l)notGivenAtM08(a,key,Db.uuid(id));
  if("CANCEL".equals(b.decision()))endFreedTickets(a,order);
  return said.get("questionId")==null?decided:withDoctorTold(a,key,decided);
 }
 /** The pharmacy cancelled this version of the prescription. */
 private boolean cancelledByPharmacy(UUID order,Object version){
  return !db.rows("SELECT 1 FROM "+S+"not_supplied_records WHERE order_ref=? AND order_version=? AND reason_code=? LIMIT 1",order,version,CANCELLED).isEmpty();
 }
 /**
  * Cancels what is still to give of a prescription: reserved stock goes back, the prescription leaves the waiting list, and {@link #reserve} refuses it
  * until the doctor sends a new version. What was handed over stays as it was written. Returns the released supplies the prescribing service must
  * hear about once this is saved.
  */
 private List<String> cancelRest(Actor a,UUID key,UUID order,String note){
  Map<String,Object> o=db.one("SELECT o.order_version,o.patient_ref,o.quantity,o.status,"+SUPPLIED+" AS supplied FROM "+S+"order_feed o WHERE o.order_ref=?",order);
  if(!"ACTIVE".equals(o.get("status")))throw new Violation("order_not_active");
  BigDecimal rest=new BigDecimal(o.get("quantity").toString()).subtract(new BigDecimal(o.get("supplied").toString()));
  if(rest.signum()<=0)throw new Violation("already_supplied");
  if(cancelledByPharmacy(order,o.get("orderVersion")))throw new Violation("order_cancelled_by_pharmacy");
  String why=holdReason(note);
  List<String> tell=new ArrayList<>();
  for(Map<String,Object> open:db.rows("SELECT dispense_id FROM "+S+"dispenses WHERE order_ref=? AND status IN ('RESERVED','RELEASE_REQUESTED','PREPARED','CONSUME_PENDING','AUTHORIZED','DENIED') ORDER BY dispense_id",order)){
   UUID id=Db.uuid(open.get("dispenseId"));
   Map<String,Object> d=lock(id);
   String from=(String)d.get("status");boolean ready="AUTHORIZED".equals(from);
   // The answer to the release was lost: whether it may be given is not known, so it is looked up first.
   if("CONSUME_PENDING".equals(from))throw new Violation("outcome_unknown_use_status_lookup");
   if(ready&&Boolean.TRUE.equals(d.get("stopRequested")))throw new Violation("stop_requested");
   db.jdbc.update("UPDATE "+S+"release_tickets SET status='EXPIRED' WHERE dispense_id=? AND status='ISSUED'",id);
   unreserve(a,d);
   db.jdbc.update("UPDATE "+S+"dispenses SET status='RESERVATION_RELEASED',reservation_release_reason=?,not_given_by=?,row_version=row_version+1 WHERE dispense_id=?",why,ready?a.id():null,id);
   db.audit(a,key,"DISPENSE",id,"RESERVATION_RELEASED",from,"RESERVATION_RELEASED",m("reason",why));
   if(ready)tell.add(id.toString());
  }
  db.jdbc.update("INSERT INTO "+S+"not_supplied_records(record_id,cell_id,facility_id,order_ref,order_version,patient_ref,reason_code,note,quantity,recorded_by) VALUES (?,?,?,?,?,?,?,?,?,?)",
   UUID.randomUUID(),a.cell(),a.facility(),order,o.get("orderVersion"),Db.uuid(o.get("patientRef")),CANCELLED,why,rest,a.id());
  db.audit(a,key,"ORDER_FEED",order,"NOT_SUPPLIED",null,"NOT_SUPPLIED",m("reasonCode",CANCELLED,"quantity",rest.toPlainString()));
  return tell;
 }
 /** The medication review decisions on one prescription, newest first. */
 public List<Map<String,Object>> reviewsOf(Actor a,UUID order){
  a.require(Perm.READ);
  return db.scoped(a,()->{db.one("SELECT order_ref FROM "+S+"order_feed WHERE order_ref=?",order);
   return db.rows("SELECT review_id,order_ref,dispense_id,decision,note,decided_by,decided_at FROM "+S+"medication_review_decisions WHERE order_ref=? ORDER BY decided_at DESC LIMIT 100",order);});
 }
 /** Releases whose promised time (the issued ticket expiry) has passed while the dispense still waits for its second check. */
 public List<Map<String,Object>> overdueReleases(Actor a){
  a.require(Perm.READ);
  return db.scoped(a,()->db.rows("SELECT d.dispense_id,d.order_ref,d.patient_ref,d.product_code,d.quantity,d.unit,d.status,d.status_changed_at,t.expires_at AS promised_at,t.ticket_id FROM "+S+"dispenses d JOIN "+S+"release_tickets t ON t.cell_id=d.cell_id AND t.facility_id=d.facility_id AND t.dispense_id=d.dispense_id AND t.status='ISSUED' WHERE d.status IN ('RELEASE_REQUESTED','PREPARED') AND t.expires_at<=? ORDER BY t.expires_at LIMIT 200",db.ts(db.now())));
 }

 /** The dispensing queue with payment and allergy state for each row. These are read from other services, outside the database transaction. */
 public List<Map<String,Object>> queue(Actor a){
  long asked=System.nanoTime();
  List<Map<String,Object>> rows=queueRows(a);
  payments(a,rows);
  // Queue flag (drawn chip Has allergy), read from the clinical allergy record per patient OUTSIDE the database transaction.
  // Fails closed: anything but an answer from the clinical service is UNKNOWN, never "no allergy".
  // A few patients side by side and within one time limit (AllergyReads): a slow clinical service must not cost the pharmacy its list.
  Map<UUID,AllergyRead> states=AllergyReads.read(authority,a,rows.stream().map(r->r.get("patientRef")).filter(Objects::nonNull).map(Db::uuid).toList(),AllergyReads.left((System.nanoTime()-asked)/1_000_000));
  for(Map<String,Object> r:rows){
   Object p=r.get("patientRef");
   AllergyRead read=p==null?AllergyRead.UNKNOWN:states.getOrDefault(Db.uuid(p),AllergyRead.UNKNOWN);
   String st=read.state();
   // Drawn reason on Medication Review: an allergy written after the doctor sent this version, and not reviewed by a pharmacist since.
   Instant changed=read.changedAt(),sent=instant(r.get("updatedAt")),reviewed=instant(r.get("reviewDecidedAt"));
   r.put("allergyChangedAt",changed==null?null:changed.toString());
   r.put("allergyAfterOrder","HAS_ALLERGIES".equals(st)&&changed!=null&&sent!=null&&changed.isAfter(sent)&&(reviewed==null||changed.isAfter(reviewed)));
   r.put("allergyState",st);
   r.put("allergyOnRecord","HAS_ALLERGIES".equals(st)?Boolean.TRUE:"NO_KNOWN_ALLERGIES".equals(st)?Boolean.FALSE:null);
  }
  return rows;
 }
 /**
  * What the queue says about payment, read outside the transaction for the prescriptions still to give: paymentState (billing's word, UNKNOWN when it
  * did not answer), paysLater, and paymentHolds when the hand-over would be refused now. While billing cannot say who pays later, nothing is marked as
  * held here: the hand-over itself asks the medication service.
  */
 private void payments(Actor a,List<Map<String,Object>> rows){
  List<Map<String,Object>> open=rows.stream().filter(r->Boolean.TRUE.equals(r.get("waiting"))&&r.get("orderRef")!=null&&r.get("patientRef")!=null).toList();
  if(open.isEmpty())return;
  boolean asked=db.scoped(a,this::medicinesWaitForPayment);
  Set<UUID> refs=new LinkedHashSet<>(),patients=new LinkedHashSet<>();
  for(Map<String,Object> r:open){refs.add(Db.uuid(r.get("orderRef")));if(r.get("latestDispenseId")!=null)refs.add(Db.uuid(r.get("latestDispenseId")));patients.add(Db.uuid(r.get("patientRef")));}
  MedicinePayments.Answer answer=payments.read(a,List.copyOf(refs),List.copyOf(patients));
  for(Map<String,Object> r:open){
   UUID patient=Db.uuid(r.get("patientRef"));boolean urgent=URGENT_WORDS.contains(String.valueOf(r.get("priority")).toUpperCase(Locale.ROOT));
   List<UUID> own=new ArrayList<>(List.of(Db.uuid(r.get("orderRef"))));if(r.get("latestDispenseId")!=null)own.add(Db.uuid(r.get("latestDispenseId")));
   r.put("paymentState",answer==null?MedicinePayments.UNKNOWN:paymentState(answer,own));
   r.put("paysLater",urgent||answer!=null&&answer.later(patient,own));
   r.put("paymentHolds",paymentGround(asked,urgent,answer,patient,own).refusal()!=null);
  }
 }
 private static Instant instant(Object v){return v==null?null:Instant.parse(v.toString());}
 /** The queue as this database knows it. A stopped order stays on it until the stop is settled. */
 private List<Map<String,Object>> queueRows(Actor a){
  a.require(Perm.READ);
  // A stopped order is no longer ACTIVE but stays on the queue until the stop is settled: by the pharmacist (order_stops) or, once released, by two people (exception).
  String liveException="SELECT e.exception_id FROM "+S+"dispense_exceptions e JOIN "+S+"dispenses x ON x.cell_id=e.cell_id AND x.facility_id=e.facility_id AND x.dispense_id=e.dispense_id WHERE e.kind='STOP_REQUESTED' AND e.status<>'RESOLVED' AND x.cell_id=o.cell_id AND x.facility_id=o.facility_id AND x.order_ref=o.order_ref";
  return db.scoped(a,()->disclosed(a,"QUEUE",db.rows("SELECT o.order_ref,o.patient_ref,o.patient_label,o.order_version,o.product_code,o.quantity,o.unit,o.priority,o.status,o.source_status,o.updated_at,"+
   RECEIVED_AT+" AS received_at,"+PRESCRIPTION_NUMBER+" AS prescription_number,"+
   "(CASE WHEN o.prescription_no IS NULL THEN 1 ELSE (SELECT count(*) FROM "+S+"order_feed i WHERE i.cell_id=o.cell_id AND i.facility_id=o.facility_id AND i.patient_ref=o.patient_ref AND i.prescription_no=o.prescription_no) END) AS prescription_items,"+
   "stop.stop_id AS order_stop_id,stop.received_at AS stop_received_at,(stop.stop_id IS NOT NULL OR EXISTS("+liveException+")) AS stop_requested,"+
   // The approved change of medicine for this version of the prescription: the dispense drawer gives this one. A newer proposal still waits for its approver.
   "sub.substitution_id AS approved_substitution_id,sub.substitute_product_code AS approved_substitute_code,sub.new_quantity AS approved_quantity,sub.new_dose_value AS approved_dose_value,sub.new_dose_unit_code AS approved_dose_unit_code,"+
   "(SELECT coalesce(sum(g.quantity),0) FROM "+S+"dispenses g WHERE g.cell_id=o.cell_id AND g.facility_id=o.facility_id AND g.substitution_id=sub.substitution_id AND g.status NOT IN ('DENIED','RESERVATION_RELEASED') AND g.given_in_error_at IS NULL) AS approved_supplied_quantity,"+
   "EXISTS(SELECT 1 FROM "+S+"substitution_approvals p WHERE p.cell_id=o.cell_id AND p.facility_id=o.facility_id AND p.order_ref=o.order_ref AND p.order_version=o.order_version AND p.status='PROPOSED') AS substitution_waiting,"+
   // waiting: still to give (or a stop to settle). A part supply stays here with what was given; a finished one only follows in the short list after it.
   "o.waiting,o.supplied_at,"+SUPPLIED+" AS supplied_quantity,"+
   "(SELECT n.reason_code FROM "+S+"not_supplied_records n WHERE n.cell_id=o.cell_id AND n.facility_id=o.facility_id AND n.record_id="+NOT_SUPPLIED+") AS not_supplied_reason,"+
   "(SELECT count(*) FROM "+S+"order_feed o WHERE o.status='ACTIVE' AND o.supplied_at IS NULL AND "+STILL_TO_GIVE+") AS waiting_total,"+
   "(SELECT count(*) FROM "+S+"dispenses d WHERE d.cell_id=o.cell_id AND d.facility_id=o.facility_id AND d.order_ref=o.order_ref) AS dispense_count,"+
   "latest.status AS latest_dispense_status,latest.dispense_id AS latest_dispense_id,latest.reserved_at AS latest_dispense_at,"+
   "(SELECT h.hold_id FROM "+S+"order_holds h WHERE h.cell_id=o.cell_id AND h.facility_id=o.facility_id AND h.order_ref=o.order_ref AND h.status='ACTIVE' ORDER BY h.held_at DESC LIMIT 1) AS hold_id,"+
   "(SELECT h.status FROM "+S+"order_holds h WHERE h.cell_id=o.cell_id AND h.facility_id=o.facility_id AND h.order_ref=o.order_ref AND h.status='ACTIVE' ORDER BY h.held_at DESC LIMIT 1) AS hold_status,"+
   "(SELECT h.reason FROM "+S+"order_holds h WHERE h.cell_id=o.cell_id AND h.facility_id=o.facility_id AND h.order_ref=o.order_ref AND h.status='ACTIVE' ORDER BY h.held_at DESC LIMIT 1) AS hold_reason,"+
   "(SELECT q.status FROM "+S+"order_questions q WHERE q.cell_id=o.cell_id AND q.facility_id=o.facility_id AND q.order_ref=o.order_ref ORDER BY q.asked_at DESC LIMIT 1) AS question_status,"+
   "(SELECT r.decision FROM "+S+"medication_review_decisions r WHERE r.cell_id=o.cell_id AND r.facility_id=o.facility_id AND r.order_ref=o.order_ref ORDER BY r.decided_at DESC LIMIT 1) AS review_decision,"+
   "(SELECT max(r.decided_at) FROM "+S+"medication_review_decisions r WHERE r.cell_id=o.cell_id AND r.facility_id=o.facility_id AND r.order_ref=o.order_ref) AS review_decided_at,"+
   // Queue flag (drawn chip Counselling): the patient has counselling waiting at the pharmacy.
   "EXISTS(SELECT 1 FROM "+S+"counselling_records c WHERE c.cell_id=o.cell_id AND c.facility_id=o.facility_id AND c.patient_ref=o.patient_ref AND c.status='WAITING') AS counselling_required "+
   // Urgent first, then the newest: when the list is cut, only the oldest routine work is left out, and waiting_total says so.
   "FROM ((SELECT o.*,true AS waiting FROM "+S+"order_feed o WHERE o.status='ACTIVE' AND o.supplied_at IS NULL AND "+STILL_TO_GIVE+" ORDER BY "+URGENT+" DESC,o.updated_at DESC,o.order_ref LIMIT "+QUEUE_LIMIT+") UNION ALL "+
   "(SELECT o.*,false AS waiting FROM "+S+"order_feed o WHERE o.status='ACTIVE' AND (o.supplied_at IS NOT NULL OR NOT "+STILL_TO_GIVE+") ORDER BY coalesce(o.supplied_at,o.updated_at) DESC,o.order_ref LIMIT "+QUEUE_DONE_LIMIT+") UNION ALL "+
   "(SELECT f.*,true AS waiting FROM "+S+"order_feed f WHERE f.status<>'ACTIVE' AND f.order_ref IN (SELECT t.order_ref FROM "+S+"order_stops t WHERE t.status='OPEN' UNION "+
   "SELECT x.order_ref FROM "+S+"dispense_exceptions e JOIN "+S+"dispenses x ON x.cell_id=e.cell_id AND x.facility_id=e.facility_id AND x.dispense_id=e.dispense_id WHERE e.kind='STOP_REQUESTED' AND e.status<>'RESOLVED') "+
   "ORDER BY f.updated_at LIMIT 200)) o "+
   "LEFT JOIN "+S+"order_stops stop ON stop.cell_id=o.cell_id AND stop.facility_id=o.facility_id AND stop.order_ref=o.order_ref AND stop.status='OPEN' "+
   "LEFT JOIN LATERAL (SELECT v.substitution_id,v.substitute_product_code,v.new_quantity,v.new_dose_value,v.new_dose_unit_code FROM "+S+"substitution_approvals v WHERE v.cell_id=o.cell_id AND v.facility_id=o.facility_id AND v.order_ref=o.order_ref AND v.order_version=o.order_version AND v.status='APPROVED' ORDER BY v.decided_at DESC,v.substitution_id LIMIT 1) sub ON true "+
   "LEFT JOIN LATERAL (SELECT d.status,d.dispense_id,d.reserved_at FROM "+S+"dispenses d "+
   "WHERE d.cell_id=o.cell_id AND d.facility_id=o.facility_id AND d.order_ref=o.order_ref "+
   "ORDER BY d.reserved_at DESC,d.dispense_id DESC LIMIT 1) latest ON true ORDER BY o.waiting DESC,"+URGENT+" DESC,o.updated_at DESC")));
 }
 /** The prescriber's urgent marks, for order "o". */
 private static final String URGENT="(upper(o.priority) IN ('STAT','ASAP','URGENT','EMERGENCY'))";
 private static final Set<String> URGENT_WORDS=Set.of("STAT","ASAP","URGENT","EMERGENCY");
 /** Showing patient names is a disclosure: it is audited with the list and the patients shown. Call inside the read transaction. */
 List<Map<String,Object>> disclosed(Actor a,String list,List<Map<String,Object>> rows){
  List<String> named=rows.stream()
   .filter(r->r.get("patientLabel")!=null&&r.get("patientRef")!=null&&!r.get("patientLabel").toString().equals(r.get("patientRef").toString()))
   .map(r->r.get("patientRef").toString()).distinct().sorted().toList();
  if(!named.isEmpty())db.audit(a,null,"PATIENT_LABELS",a.facility(),"DISCLOSED",null,null,Map.of("list",list,"patients",named));
  return rows;
 }
 /** Every dispense of one order, for those who may read the order. */
 public List<Map<String,Object>> dispensesOf(Actor a,UUID order){
  requireOrderRead(a,order);
  return db.scoped(a,()->db.rows("SELECT d.dispense_id,d.order_ref,d.order_version,d.product_code,d.batch_id,b.batch_no,b.expiry_date,d.location_code,d.quantity,d.unit,d.status,d.stop_requested,"+WITNESS+" AS witness_required,d.given_in_error_at,d.reserved_by,d.reserved_at FROM "+S+"dispenses d JOIN "+S+"batches b ON b.cell_id=d.cell_id AND b.facility_id=d.facility_id AND b.batch_id=d.batch_id WHERE d.order_ref=? ORDER BY d.reserved_at DESC LIMIT 100",order));
 }
 /** The dispenses of this facility, unfinished ones first, so release, handover and exception screens pick from a list. */
 public List<Map<String,Object>> dispenseList(Actor a){
  a.require(Perm.READ);
  return db.scoped(a,()->db.rows(DISPENSE_ROWS+"ORDER BY (d.status IN ('HANDED_OVER','RECONCILED','RESERVATION_RELEASED','DENIED')),coalesce(h.occurred_at,d.reserved_at) DESC LIMIT 500"));
 }
 /** Every dispense of one patient in this facility, newest first and never cut: "no earlier medicine given" must be true when the screen says it. */
 public List<Map<String,Object>> patientDispenses(Actor a,UUID patient){
  a.require(Perm.READ);
  return db.scoped(a,()->db.whole(DISPENSE_ROWS+"WHERE d.patient_ref=? ORDER BY coalesce(h.occurred_at,d.reserved_at) DESC,d.dispense_id",patient));
 }
 /** The quantity "d" is a part of: the prescribed one, or the quantity of the changed medicine. */
 private static final String ORDERED="coalesce((SELECT v.new_quantity FROM "+S+"substitution_approvals v WHERE v.cell_id=d.cell_id AND v.facility_id=d.facility_id AND v.substitution_id=d.substitution_id),o.quantity)";
 /** What was ordered, when and by whom it was handed over, and from which batch: the drawn "Given today", "(20 of 30)" and the medicine record. */
 private static final String DISPENSE_ROWS="SELECT d.dispense_id,d.order_ref,"+PRESCRIPTION_NUMBER+" AS prescription_number,d.patient_ref,d.product_code,d.quantity,"+ORDERED+" AS ordered_quantity,d.unit,d.status,d.stop_requested,d.given_in_error_at,d.partial_reason_code,d.reserved_by,d.reserved_at,d.prepared_by,"+
   "b.batch_no,b.expiry_date,h.actor_id AS handed_over_by,h.occurred_at AS handed_over_at,h.recipient_ref FROM "+S+"dispenses d "+
   "JOIN "+S+"order_feed o ON o.cell_id=d.cell_id AND o.facility_id=d.facility_id AND o.order_ref=d.order_ref "+
   "JOIN "+S+"batches b ON b.cell_id=d.cell_id AND b.facility_id=d.facility_id AND b.batch_id=d.batch_id "+
   "LEFT JOIN "+S+"handovers h ON h.cell_id=d.cell_id AND h.facility_id=d.facility_id AND h.dispense_id=d.dispense_id ";
 /**
  * Every substitution on a prescription still to be given, the ones waiting for approval first (drawn card "Substitutions waiting for approval").
  * requestedBy lets the screen say "Another person approves"; {@link #decideSubstitution} refuses the proposer whatever the screen shows.
  */
 public List<Map<String,Object>> substitutionList(Actor a){
  a.require(Perm.READ);
  return db.scoped(a,()->disclosed(a,"SUBSTITUTIONS",db.rows("SELECT v.substitution_id,v.order_ref,v.original_product_code,v.substitute_product_code,v.new_dose_value,v.new_dose_unit_code,v.new_quantity,v.reason,v.status,v.single_person_allowed,v.requested_by,v.requested_at,v.decided_by,v.decided_at,o.patient_ref,o.patient_label "+
   "FROM "+S+"substitution_approvals v JOIN "+S+"order_feed o ON o.cell_id=v.cell_id AND o.facility_id=v.facility_id AND o.order_ref=v.order_ref AND o.order_version=v.order_version AND o.status='ACTIVE' "+
   "ORDER BY (v.status<>'PROPOSED'),v.requested_at DESC LIMIT 200")));
 }
 public List<Map<String,Object>> substitutionsOf(Actor a,UUID order){
  requireOrderRead(a,order);
  return db.scoped(a,()->db.rows("SELECT substitution_id,order_ref,order_version,original_product_code,substitute_product_code,new_dose_value,new_dose_unit_code,new_quantity,reason,status,requested_at FROM "+S+"substitution_approvals WHERE order_ref=? ORDER BY requested_at DESC LIMIT 100",order));
 }
 /** One dispense with its tickets, decision, handover, holds and questions. */
 public Map<String,Object> detail(Actor a,UUID id){
  a.require(Perm.READ);
  return db.scoped(a,()->{
   Map<String,Object> out=new LinkedHashMap<>(db.one("SELECT d.dispense_id,d.order_ref,d.order_version,d.patient_ref,d.product_code,d.batch_id,b.batch_no,b.expiry_date,d.location_code,d.quantity,d.unit,d.substitution_id,"+WITNESS+" AS witness_required,d.reservation_digest,d.status,d.stop_requested,d.preparation_checks,d.prepared_by,d.handed_over_by,d.reconciled_by,d.reserved_by,d.reserved_at,d.partial_reason_code,d.reservation_release_reason,d.counselling_blocks_handover,d.release_checked_by,"+SECOND_PERSON+" AS second_person_required,"+PRESCRIPTION_NUMBER+" AS prescription_number,"+ORDERED+" AS ordered_quantity,sv.original_product_code,sv.new_dose_value,sv.new_dose_unit_code FROM "+S+"dispenses d LEFT JOIN "+S+"substitution_approvals sv ON sv.cell_id=d.cell_id AND sv.facility_id=d.facility_id AND sv.substitution_id=d.substitution_id JOIN "+S+"order_feed o ON o.cell_id=d.cell_id AND o.facility_id=d.facility_id AND o.order_ref=d.order_ref JOIN "+S+"batches b ON b.cell_id=d.cell_id AND b.facility_id=d.facility_id AND b.batch_id=d.batch_id WHERE d.dispense_id=?",id));
   out.put("tickets",db.rows("SELECT ticket_id,safety_revision,order_version,expires_at,status,issued_at FROM "+S+"release_tickets WHERE dispense_id=? ORDER BY issued_at DESC",id));
   out.put("decision",db.rows("SELECT outcome,safety_revision,denial_code,recorded_by,recorded_at FROM "+S+"release_decisions WHERE dispense_id=?",id));
   out.put("handover",db.rows("SELECT source,recipient_ref,collected_by,recipient_name,recipient_phone,recipient_check_code,quantity,witness_id,actor_id,occurred_at FROM "+S+"handovers WHERE dispense_id=?",id));
   out.put("givenInError",db.rows("SELECT reason,received_by,quantity,recorded_by,recorded_at FROM "+S+"given_in_error_records WHERE dispense_id=?",id));
   UUID orderRef=Db.uuid(out.get("orderRef"));
   out.put("holds",db.rows("SELECT hold_id,reason,status,held_by,held_at,released_by,released_at,release_reason FROM "+S+"order_holds WHERE order_ref=? ORDER BY held_at DESC LIMIT 20",orderRef));
   out.put("questions",db.rows("SELECT question_id,reason_code,message,status,asked_by,asked_at,reply_text,replied_by,replied_at,doctor_told_at FROM "+S+"order_questions WHERE order_ref=? ORDER BY asked_at DESC LIMIT 20",orderRef));
   out.put("notes",db.rows("SELECT note_id,note,recorded_by,recorded_at FROM "+S+"order_notes WHERE order_ref=? ORDER BY recorded_at DESC LIMIT 20",orderRef));
   out.put("reviews",db.rows("SELECT review_id,decision,note,decided_by,decided_at FROM "+S+"medication_review_decisions WHERE order_ref=? ORDER BY decided_at DESC LIMIT 20",orderRef));
   return out;
  });
 }

 /** FHIR R4 MedicationDispense shape. Product is an opaque reference (M30 owns terminology); the batch sits on a contained Medication because R4 has no lot element here. */
 public Map<String,Object> fhir(Actor a,UUID id){
  a.require(Perm.READ);
  return db.scoped(a,()->{
   Map<String,Object> d=db.one("SELECT d.dispense_id,d.order_ref,d.patient_ref,d.product_code,d.quantity,d.unit,d.unit_system,d.unit_code,d.status,d.stop_requested,d.prepared_at,b.batch_no,b.expiry_date,h.occurred_at,h.actor_id,h.recipient_ref FROM "+S+"dispenses d JOIN "+S+"batches b ON b.cell_id=d.cell_id AND b.facility_id=d.facility_id AND b.batch_id=d.batch_id LEFT JOIN "+S+"handovers h ON h.cell_id=d.cell_id AND h.facility_id=d.facility_id AND h.dispense_id=d.dispense_id WHERE d.dispense_id=?",id);
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("resourceType","MedicationDispense");
   out.put("id",id.toString());
   out.put("identifier",List.of(m("system","urn:medicuria:pharmacy:dispense","value",id.toString())));
   out.put("contained",List.of(m("resourceType","Medication","id","med","code",m("coding",List.of(m("system","urn:medicuria:pharmacy:product-code","code",d.get("productCode"))),"text",d.get("productCode")),"batch",m("lotNumber",d.get("batchNo"),"expirationDate",d.get("expiryDate")))));
   out.put("status",fhirStatus((String)d.get("status"),Boolean.TRUE.equals(d.get("stopRequested")),d.get("occurredAt")!=null));
   out.put("medicationReference",m("reference","#med"));
   out.put("subject",m("reference","Patient/"+d.get("patientRef")));
   out.put("authorizingPrescription",List.of(m("reference","MedicationRequest/"+d.get("orderRef"))));
   // A code needs its system and a property is never null (FHIR R4 Quantity qty-3, JSON format): without the pair only the printed unit is sent.
   Map<String,Object> quantity=m("value",new BigDecimal(d.get("quantity").toString()),"unit",d.get("unit"));
   if(d.get("unitSystem")!=null&&d.get("unitCode")!=null){
    String system=d.get("unitSystem").toString();
    quantity.put("system",system.matches("[A-Za-z][A-Za-z0-9+.\\-]*:.+")?system:"urn:medicuria:code-system:"+system);
    quantity.put("code",d.get("unitCode"));
   }
   out.put("quantity",quantity);
   if(d.get("preparedAt")!=null)out.put("whenPrepared",d.get("preparedAt"));
   if(d.get("occurredAt")!=null){
    out.put("whenHandedOver",d.get("occurredAt"));
    out.put("performer",List.of(m("actor",m("reference","Practitioner/"+d.get("actorId")))));
    if(d.get("recipientRef")!=null)out.put("receiver",List.of(m("display",d.get("recipientRef"))));
   }
   return out;
  });
 }
 /** The FHIR MedicationDispense status. A handover counts first, then a stop, then the local status. */
 static String fhirStatus(String status,boolean stop,boolean handed){
  if(handed)return "completed";
  if(stop)return "stopped";
  return switch(status){
   case "RESERVED","RELEASE_REQUESTED","PREPARED"->"preparation";
   case "CONSUME_PENDING","AUTHORIZED"->"in-progress";
   case "DENIED"->"declined";
   case "RESERVATION_RELEASED"->"cancelled";
   default->"unknown";
  };
 }
}
