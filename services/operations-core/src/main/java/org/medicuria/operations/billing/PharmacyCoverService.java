package org.medicuria.operations.billing;

import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * Payment and cover of a pharmacy prescription (drawn Prescription detail card "Payment and cover"; contract
 * medicuria-operations-m19-pharmacy-cover-v1). Read only, m19:read. Cover: the APPROVED, unexpired credit or exemption on the patient's
 * OPEN account. Payment: the M19 charge of each given dispense or prescription line (DISPENSE billable item), and the state of its invoice. The pharmacy
 * never computes a price or a balance: every figure comes from here.
 */
@Service
public final class PharmacyCoverService {
 private final BillingCore core;
 public PharmacyCoverService(BillingCore core){this.core=Objects.requireNonNull(core);}

 /**
  * The cover on the patient's open account and one payment state for up to 20 dispenses or prescription lines. Partly paid when they differ
  * and any of them is paid. Needs m19:read.
  */
 public Map<String,Object> read(OperationWorkflow.Actor actor,UUID patient,List<UUID> dispenses){
  actor.require("m19:read");
  if(patient==null||dispenses==null||dispenses.size()>20)throw BillingException.bad("invalid_request");
  return core.scoped(actor,()->{
   Map<String,Object> out=new LinkedHashMap<>();
   List<Map<String,Object>> cover=core.jdbc.queryForList(
    "SELECT c.kind,c.basis_ref,c.limit_minor,c.valid_until::text AS valid_until,a.currency FROM medicuria_operations.m19_coverages c JOIN medicuria_operations.m19_accounts a "
    +"ON a.cell_id=c.cell_id AND a.facility_id=c.facility_id AND a.account_id=c.account_id WHERE a.cell_id=? AND a.facility_id=? AND a.patient_ref=? AND a.status='OPEN' "
    +"AND c.status='APPROVED' AND c.valid_until>clock_timestamp() ORDER BY c.decided_at DESC LIMIT 1",actor.cell(),actor.facility(),patient);
   out.put("coverage",cover.isEmpty()?null:Map.of("kind",cover.getFirst().get("kind"),"basisRef",cover.getFirst().get("basis_ref"),
    "limitMinor",cover.getFirst().get("limit_minor")==null?"":cover.getFirst().get("limit_minor"),"validUntil",cover.getFirst().get("valid_until")));
   long amount=0;String currency=null;Set<String> states=new TreeSet<>();
   for(UUID d:dispenses){
    List<Map<String,Object>> r=core.jdbc.queryForList(
     "SELECT b.status AS item_status,c.status AS charge_status,c.net_minor+c.tax_minor AS amount,c.currency,i.status AS invoice_status,i.total_minor,i.paid_minor "
     +"FROM medicuria_operations.m19_billable_items b LEFT JOIN medicuria_operations.m19_charges c ON c.cell_id=b.cell_id AND c.facility_id=b.facility_id AND c.charge_id=b.charge_id "
     +"LEFT JOIN medicuria_operations.m19_invoices i ON i.cell_id=c.cell_id AND i.facility_id=c.facility_id AND i.invoice_id=c.invoice_id "
     +"WHERE b.cell_id=? AND b.facility_id=? AND b.source_kind='DISPENSE' AND (b.source_ref=? OR (b.prescription_ref=? AND b.by_prescription)) AND b.patient_ref=? AND b.cancel_outcome IS DISTINCT FROM 'REMOVED'",actor.cell(),actor.facility(),d,d,patient);
    if(r.isEmpty()){states.add("NOT_CAPTURED");continue;}
    for(Map<String,Object> x:r){
    if(!"CHARGED".equals(x.get("item_status"))){states.add("UNPRICED");continue;}
    if("REVERSED".equals(x.get("charge_status"))){states.add("REVERSED");continue;}
    amount+=((Number)x.get("amount")).longValue();currency=String.valueOf(x.get("currency")).trim();
    Object inv=x.get("invoice_status");
    if(inv==null)states.add("UNPAID");
    else if("SETTLED".equals(inv))states.add("PAID");
    else if("ISSUED".equals(inv)&&((Number)x.get("paid_minor")).longValue()>0)states.add("PART_PAID");
    else states.add("UNPAID");
    }
   }
   // A prescription and its supplies are asked together and only one of them carries the charge.
   if(states.size()>1)states.remove("NOT_CAPTURED");
   String state=states.isEmpty()?null:states.size()==1?states.iterator().next():states.contains("PAID")||states.contains("PART_PAID")?"PART_PAID":states.iterator().next();
   out.put("paymentState",state);out.put("amountMinor",currency==null?null:amount);out.put("currency",currency);
   return out;
  });
 }
}
