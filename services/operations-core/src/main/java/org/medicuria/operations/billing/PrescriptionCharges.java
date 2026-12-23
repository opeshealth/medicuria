package org.medicuria.operations.billing;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * Keeps the charge of a prescription line equal to what the patient gets (V1335). While the line is open the patient owes the prescribed quantity;
 * once it is complete, stopped or not supplied, the patient owes what was handed over. Preparing or handing over never charges a second time:
 * a line charged here is left out when supplies are read. A different quantity or another medicine corrects the unpaid charge; a paid one goes
 * to the cashier's correction list. Nothing is priced here: {@link ChargeCaptureService#price} does that, with the hospital's own tariff.
 */
@Service
public class PrescriptionCharges {
 private static final String T="medicuria_operations.";
 /** One supply of the line. {@code live}: prepared or handed over, and not returned, refused or given in error. {@code back}: brought back for its money. */
 record Supply(UUID dispense,String product,BigDecimal quantity,boolean live,BigDecimal back){
  Supply(UUID dispense,String product,BigDecimal quantity,boolean live){this(dispense,product,quantity,live,BigDecimal.ZERO);}
 }
 /** {@code ended}: nothing more will be supplied. {@code paused}: the prescriber holds it, so nothing is decided about its charge now. */
 record Line(UUID ref,UUID patient,String product,BigDecimal quantity,boolean ended,boolean paused,Instant receivedAt,Instant changedAt,List<Supply> supplies){}
 private final BillingCore core;
 private final CancelledServices cancelled;
 public PrescriptionCharges(BillingCore core,CancelledServices cancelled){this.core=core;this.cancelled=cancelled;}

 /** What the patient owes of each medicine of the line. A substitute replaces the same quantity of the prescribed medicine. */
 static Map<String,BigDecimal> owed(Line l){
  Map<String,BigDecimal> out=new TreeMap<>();BigDecimal replaced=BigDecimal.ZERO;
  // What came back for its money is owed no more, also while the rest of the line is still to be supplied.
  for(Supply s:l.supplies())if(s.live()){
   out.merge(s.product(),s.quantity().subtract(s.back()),BigDecimal::add);
   replaced=replaced.add(s.product().equals(l.product())?s.back():s.quantity());
  }
  if(!l.ended()){
   BigDecimal open=l.quantity().subtract(replaced);
   if(open.signum()>0)out.merge(l.product(),open,BigDecimal::max);
  }
  return out;
 }

 /**
  * Brings the charges of one line in step. {@code fresh}: a line not charged yet may be charged now (the setting); a line already charged by
  * prescription is always followed to its end. A line whose supply was billed at preparation or handover stays billed that way. True when something changed.
  */
 boolean settle(UUID cell,UUID facility,Line l,boolean fresh){
  if(l.paused())return false;
  OperationWorkflow.Actor a=ChargeCaptureService.principal(cell,facility);
  return core.scoped(a,()->{
   core.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended('m19.prescription|'||?::text,0))::text",l.ref().toString());
   List<Map<String,Object>> items=core.jdbc.queryForList("SELECT source_ref,source_code,quantity,cancel_outcome,corrected_quantity FROM "+T+"m19_billable_items "+
    "WHERE cell_id=? AND facility_id=? AND prescription_ref=? AND by_prescription ORDER BY occurred_at DESC,captured_at DESC,source_ref",cell,facility,l.ref());
   if(items.isEmpty()){
    boolean back=suppliesBroughtBack(cell,facility,l);
    if(back||!fresh||suppliesBilled(cell,facility,l))return back;
   }
   Map<String,BigDecimal> owed=owed(l);
   Set<String> products=new TreeSet<>(owed.keySet());items.forEach(i->products.add((String)i.get("source_code")));
   boolean changed=false;int round=items.size();
   for(String product:products){
    BigDecimal want=owed.getOrDefault(product,BigDecimal.ZERO),billed=BigDecimal.ZERO;
    List<Map<String,Object>> mine=items.stream().filter(i->product.equals(i.get("source_code"))).toList();
    for(var i:mine)billed=billed.add(billed(i));
    for(var i:mine){
     BigDecimal over=billed.subtract(want);
     if(over.signum()<=0)break;
     if(billed(i).signum()<=0)continue;
     BigDecimal less=cancelled.reduce(cell,facility,(UUID)i.get("source_ref"),over,l.changedAt());
     // Being priced or paid in this very moment: the next reading of the line finishes it.
     if(less.signum()==0)throw new IllegalStateException("prescription_charge_busy");
     billed=billed.subtract(less);changed=true;
    }
    BigDecimal more=want.subtract(billed);
    if(more.signum()>0){
     UUID ref=round==0?l.ref():UUID.nameUUIDFromBytes(("m19-prescription|"+l.ref()+"|"+round).getBytes(StandardCharsets.UTF_8));
     round++;
     core.jdbc.update("INSERT INTO "+T+"m19_billable_items(cell_id,facility_id,source_kind,source_ref,source_code,source_label,patient_ref,quantity,occurred_at,prescription_ref,by_prescription) VALUES(?,?,'DISPENSE',?,?,?,?,?,?,?,true)",
      cell,facility,ref,product,product,l.patient(),more,java.sql.Timestamp.from(round==1?l.receivedAt():l.changedAt()),l.ref());
     changed=true;
    }
   }
   return changed;
  });
 }
 /** Supplies billed at preparation or handover and brought back for their money. An unpaid charge leaves whole, so what the patient kept is billed again. */
 private boolean suppliesBroughtBack(UUID cell,UUID facility,Line l){
  boolean changed=false;
  for(Supply s:l.supplies())if(s.live()&&s.back().signum()>0){
   var found=core.jdbc.queryForList("SELECT quantity,cancel_outcome,corrected_quantity FROM "+T+"m19_billable_items WHERE cell_id=? AND facility_id=? AND source_kind='DISPENSE' AND source_ref=?",cell,facility,s.dispense());
   if(found.isEmpty())continue;
   BigDecimal kept=billed(found.getFirst()),want=s.quantity().subtract(s.back()),over=kept.subtract(want);
   if(over.signum()<=0)continue;
   BigDecimal less=cancelled.reduce(cell,facility,s.dispense(),over,l.changedAt());
   if(less.signum()==0)throw new IllegalStateException("prescription_charge_busy");
   if(less.compareTo(over)>0)
    core.jdbc.update("INSERT INTO "+T+"m19_billable_items(cell_id,facility_id,source_kind,source_ref,source_code,source_label,patient_ref,quantity,occurred_at) VALUES(?,?,'DISPENSE',?,?,?,?,?,?)",
     cell,facility,UUID.nameUUIDFromBytes(("m19-kept-after-return|"+s.dispense()).getBytes(StandardCharsets.UTF_8)),s.product(),s.product(),l.patient(),less.subtract(over),java.sql.Timestamp.from(l.changedAt()));
   changed=true;
  }
  return changed;
 }
 private static BigDecimal billed(Map<String,Object> i){
  BigDecimal q=(BigDecimal)i.get("quantity"),less=(BigDecimal)i.get("corrected_quantity");
  if(i.get("cancel_outcome")==null)return q;
  return less==null?BigDecimal.ZERO:q.subtract(less);
 }
 private boolean suppliesBilled(UUID cell,UUID facility,Line l){
  if(l.supplies().isEmpty())return false;
  return Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM "+T+"m19_billable_items WHERE cell_id=? AND facility_id=? AND source_kind='DISPENSE' AND source_ref=ANY(?::uuid[]))",Boolean.class,
   cell,facility,l.supplies().stream().map(s->s.dispense().toString()).toArray(String[]::new)));
 }
 /** Which of these prescription lines are charged by prescription, so that their supplies are not charged again. */
 Set<UUID> chargedByPrescription(UUID cell,UUID facility,Collection<UUID> lines){
  if(lines.isEmpty())return Set.of();
  return new HashSet<>(core.scoped(ChargeCaptureService.principal(cell,facility),()->core.jdbc.queryForList("SELECT DISTINCT prescription_ref FROM "+T+"m19_billable_items WHERE cell_id=? AND facility_id=? AND by_prescription AND prescription_ref=ANY(?::uuid[])",
   UUID.class,cell,facility,lines.stream().map(UUID::toString).toArray(String[]::new))));
 }
}
