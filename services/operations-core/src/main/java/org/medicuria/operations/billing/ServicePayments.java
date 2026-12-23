package org.medicuria.operations.billing;

import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.operations.api.FacilitySettingValues;
import org.medicuria.operations.api.ServicePaymentGate;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * Has the patient paid for this ordered service? One answer for the laboratory, imaging and the pharmacy (payment before service). The state only,
 * never an amount. Read-only. The part an insurer, a credit or an exemption covers counts as settled, by the same rule as {@link PaymentClearance}.
 */
@Service
public class ServicePayments implements ServicePaymentGate {
 private static final String T="medicuria_operations.";
 /** What a department asks about, the billed kind behind it, and the narrow right that reads it beside m19:clearance_read and m19:read. */
 private static final Map<String,String[]> KINDS=Map.of("MEDICINE",new String[]{"DISPENSE","m19:medicine_price_read"},"LAB_TEST",new String[]{"LAB_TEST","m19:lab_price_read"},"IMAGING",new String[]{"IMAGING",null},
  PROCEDURE,new String[]{PROCEDURE,null},TRANSFUSION,new String[]{TRANSFUSION,null},AMBULANCE,new String[]{AMBULANCE,null});
 /** The M19 settings that make a service of this database wait for its payment (V1336 reads the same ones). */
 private static final Map<String,String> WAITS=Map.of(PROCEDURE,"procedures_wait_for_payment",TRANSFUSION,"transfusions_wait_for_payment",AMBULANCE,"trips_wait_for_payment");
 static final int MOST=100;
 private final BillingCore core;
 private final PaymentClearance clearance;
 public ServicePayments(BillingCore core,PaymentClearance clearance){this.core=core;this.clearance=clearance;}

 /**
  * {@code refs}: laboratory order items, imaging requests, prescription lines (a supply's own reference also answers), theatre cases, reserved units or transport requests. {@code patients}: who is
  * asked about, to say who never waits: admitted now, or the last arrival was an emergency that pays later.
  * States: PAID, PART_PAID, NOT_PAID, INSURED, EXEMPT, NO_PRICE (on the cashier's list of services without a price) and NOT_CHARGED (billing does not hold it).
  */
 public Map<String,Object> states(OperationWorkflow.Actor a,String kind,List<UUID> refs,List<UUID> patients){
  String[] k=kind==null?null:KINDS.get(kind);
  if(k==null)throw BillingException.bad("invalid_kind");
  if(refs.isEmpty()||refs.size()>MOST||patients.size()>MOST)throw BillingException.bad("invalid_request");
  if(!a.permissions().contains("m19:clearance_read")&&(k[1]==null||!a.permissions().contains(k[1])))a.require("m19:read");
  return read(a,kind,refs,patients);
 }
 private Map<String,Object> read(OperationWorkflow.Actor a,String kind,List<UUID> refs,List<UUID> patients){
  String[] k=KINDS.get(kind);
  return core.scoped(a,()->{
   String[] ids=refs.stream().map(UUID::toString).toArray(String[]::new);
   List<Map<String,Object>> rows=core.jdbc.queryForList("SELECT b.source_ref,b.prescription_ref,b.status AS item_status,c.account_id,c.status AS charge_status,c.net_minor+c.tax_minor AS amount,i.status AS invoice_status,i.paid_minor "+
    "FROM "+T+"m19_billable_items b LEFT JOIN "+T+"m19_charges c ON c.cell_id=b.cell_id AND c.facility_id=b.facility_id AND c.charge_id=b.charge_id "+
    "LEFT JOIN "+T+"m19_invoices i ON i.cell_id=c.cell_id AND i.facility_id=c.facility_id AND i.invoice_id=c.invoice_id "+
    "WHERE b.cell_id=? AND b.facility_id=? AND b.source_kind=? AND b.status<>'VOID' AND b.cancel_outcome IS DISTINCT FROM 'REMOVED' AND (b.source_ref=ANY(?::uuid[]) OR b.prescription_ref=ANY(?::uuid[]))",
    a.cell(),a.facility(),k[0],ids,ids);
   Map<UUID,String> accounts=new HashMap<>();
   List<Map<String,Object>> items=new ArrayList<>();
   for(UUID ref:new LinkedHashSet<>(refs)){
    List<String> found=new ArrayList<>();
    for(var r:rows)if(ref.equals(r.get("source_ref"))||ref.equals(r.get("prescription_ref")))found.add(state(a,r,accounts));
    items.add(Map.of("ref",ref.toString(),"paymentState",together(found)));
   }
   String[] who=patients.stream().map(UUID::toString).toArray(String[]::new);
   List<String> later=who.length==0?List.of():core.jdbc.queryForList("SELECT p.ref::text FROM unnest(?::uuid[]) AS p(ref) WHERE "+
    "EXISTS(SELECT 1 FROM "+T+"m19_inpatient_stays s WHERE s.cell_id=? AND s.facility_id=? AND s.patient_ref=p.ref AND s.released_at IS NULL) OR "+
    "COALESCE((SELECT v.emergency FROM "+T+"m19_patient_arrivals v WHERE v.cell_id=? AND v.facility_id=? AND v.patient_ref=p.ref ORDER BY v.identified_at DESC,v.arrival_ref LIMIT 1),false)",
    String.class,who,a.cell(),a.facility(),a.cell(),a.facility());
   return Map.<String,Object>of("items",items,"paysLater",later.stream().distinct().sorted().toList());
  });
 }
 /** Charges reach billing on their own only when M19 is on and its capture is set up; otherwise nobody could ever pay for the service, and nothing waits. */
 java.util.function.BooleanSupplier inUse=ChargeCaptureWorker::inUse;
 @Override public Ground ask(OperationWorkflow.Actor a,String kind,UUID ref,UUID patient,boolean urgent,String reason){
  String why=reason==null||reason.isBlank()?null:reason.strip();
  if(why!=null&&(why.length()<3||why.length()>500||why.chars().anyMatch(c->c<32&&c!='\n')))throw new WorkflowViolation("invalid_payment_reason");
  if(core.scoped(a,()->FacilitySettingValues.number(core.jdbc,a.cell(),a.facility(),"M19",WAITS.get(kind)))!=1)return new Ground("NOT_ASKED",null,null);
  if(ref==null||patient==null)return new Ground("NOBODY_TO_BILL",null,null);
  if(urgent)return new Ground("PAYS_LATER",null,null);
  if(!inUse.getAsBoolean())return new Ground("BILLING_SILENT",null,null);
  Map<String,Object> answer=read(a,kind,List.of(ref),List.of(patient));
  String state=String.valueOf(((Map<?,?>)((List<?>)answer.get("items")).getFirst()).get("paymentState"));
  if(Set.of("PAID","INSURED","EXEMPT").contains(state))return new Ground("SETTLED",state,null);
  if(((List<?>)answer.get("paysLater")).contains(patient.toString()))return new Ground("PAYS_LATER",state,null);
  if(why!=null)return new Ground("OVERRIDE",state,why);
  throw new WorkflowViolation(Set.of("NO_PRICE","NOT_CHARGED").contains(state)?"payment_price_missing":"payment_required");
 }
 /** One charge. The bill it is on answers first; an open bill asks what covers the whole account. */
 private String state(OperationWorkflow.Actor a,Map<String,Object> r,Map<UUID,String> accounts){
  if(!"CHARGED".equals(r.get("item_status")))return "NO_PRICE";
  // Taken off the bill by a person, while the service itself still stands.
  if("REVERSED".equals(r.get("charge_status")))return "NOT_CHARGED";
  if("SETTLED".equals(r.get("invoice_status")))return "PAID";
  if(r.get("amount") instanceof Number n&&n.longValue()==0)return "EXEMPT";
  String account=accounts.computeIfAbsent((UUID)r.get("account_id"),x->clearance.derive(a,x).state());
  return switch(account){
   case "PAID"->"PAID";
   case "INSURED"->"INSURED";
   case "CREDIT","EXEMPT"->"EXEMPT";
   default->"ISSUED".equals(r.get("invoice_status"))&&r.get("paid_minor") instanceof Number p&&p.longValue()>0?"PART_PAID":"NOT_PAID";
  };
 }
 /** The charges of one service together: settled only when each of them is. */
 static String together(List<String> found){
  if(found.isEmpty())return "NOT_CHARGED";
  Set<String> s=new TreeSet<>(found);
  if(s.size()==1)return s.iterator().next();
  Set<String> open=new TreeSet<>(s);open.removeAll(Set.of("PAID","INSURED","EXEMPT"));
  if(open.isEmpty())return s.contains("PAID")?"PAID":"INSURED";
  if(s.size()>open.size()||open.contains("PART_PAID"))return "PART_PAID";
  return "NOT_PAID";
 }
}
