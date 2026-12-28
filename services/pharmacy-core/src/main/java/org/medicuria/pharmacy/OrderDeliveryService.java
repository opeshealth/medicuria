package org.medicuria.pharmacy;

import static org.medicuria.pharmacy.Db.S;
import static org.medicuria.pharmacy.Db.m;

import java.time.Duration;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;

/**
 * Prescriptions the doctor sent and the pharmacy has not received (HND-02): refused by the pharmacy service, or waiting longer than the set time. The
 * pharmacist and the hospital administrator see them with the reason and send them again. Sending again only puts the delivery back in line: the feed
 * relay reads the prescription afresh from the medication service and the pharmacy checks it as any other. The audit event is in the same transaction.
 */
@Service
public class OrderDeliveryService {
 static final int DEFAULT_LATE_MINUTES=15;
 private final Db db;private final int lateMinutes;
 /** Installation setting MEDICURIA_HAND_OFF_LATE_MINUTES, the same one the clinical service reads. A value outside 1..1440 is the default. */
 public OrderDeliveryService(Db db,@Value("${MEDICURIA_HAND_OFF_LATE_MINUTES:}")String late){this.db=db;this.lateMinutes=minutes(late);}
 static int minutes(String raw){
  try{int n=raw==null||raw.isBlank()?DEFAULT_LATE_MINUTES:Integer.parseInt(raw.trim());return n<1||n>1440?DEFAULT_LATE_MINUTES:n;}
  catch(NumberFormatException e){return DEFAULT_LATE_MINUTES;}
 }
 /** A refused or late version that the pharmacy has since received in a newer one is settled and not listed. */
 private static final String NOT_RECEIVED="d.status IN ('PENDING','BLOCKED') AND NOT EXISTS (SELECT 1 FROM "+S+"order_feed o WHERE o.cell_id=d.cell_id AND o.facility_id=d.facility_id AND o.order_ref=d.order_ref AND o.order_version>=d.order_version)";
 private static final int MOST_LISTED=200;
 /**
  * Prescriptions whose newest version has no quantity to give (V572): the doctor who wrote them fills it. However old, one stays until a newer version exists: completed with
  * its quantity, stopped or finished. V1583 finds the newer version by index. The cashier lists those of the last week (BillingGaps).
  */
 private static final String WITHOUT_QUANTITY=" FROM "+S+"feed_deliveries d WHERE d.status='SKIPPED' AND d.last_error='NO_DISPENSE_QUANTITY' "+
  "AND NOT EXISTS (SELECT 1 FROM "+S+"feed_deliveries n WHERE n.cell_id=d.cell_id AND n.facility_id=d.facility_id AND n.order_ref=d.order_ref AND n.order_version>d.order_version)";

 public Map<String,Object> list(Actor a){
  boolean pharmacy=a.grants().contains(Perm.READ);
  if(!pharmacy)a.require(Perm.ADMIN_REQUEST_HANDLE);
  return db.scoped(a,()->{
   var before=db.ts(db.now().minus(Duration.ofMinutes(lateMinutes)));
   Map<String,Object> out=m("lateAfterMinutes",lateMinutes);
   out.putAll(db.one("SELECT (SELECT last_capture_at FROM "+S+"feed_relay_cursors LIMIT 1) AS last_checked_at,(SELECT last_capture_error FROM "+S+"feed_relay_cursors LIMIT 1) AS check_error,"+
    "(SELECT max(finished_at) FROM "+S+"feed_deliveries WHERE status='DELIVERED') AS last_delivered_at,count(*) FILTER (WHERE d.status='PENDING') AS waiting,"+
    "min(d.occurred_at) FILTER (WHERE d.status='PENDING') AS oldest_waiting_at,count(*) FILTER (WHERE d.status='BLOCKED') AS refused FROM "+S+"feed_deliveries d WHERE "+NOT_RECEIVED));
   // The administrator repairs the link and needs no patient name for it: the prescription number tells the pharmacist which one it is.
   out.put("items",db.rows("SELECT d.source_event_id AS delivery_id,d.kind,d.order_ref,d.order_version,"+(pharmacy?"d.patient_ref,d.patient_label,":"")+"d.product_code,d.occurred_at,d.status,d.last_error AS reason,d.attempts,"+
    "d.sent_again_by,d.sent_again_at,d.sent_again_count,(d.status='BLOCKED' AND d.order_ref IS NOT NULL) AS can_send_again FROM "+S+"feed_deliveries d WHERE "+NOT_RECEIVED+
    " AND (d.status='BLOCKED' OR d.occurred_at<?) ORDER BY (d.kind='STOP') DESC,d.occurred_at LIMIT 200",before));
   // Newest first, at most one page; the total says when there are more, so none is left out silently.
   if(pharmacy){
    out.put("quantityMissing",db.rows("SELECT d.source_event_id AS delivery_id,d.order_ref,d.patient_ref,d.patient_label,d.product_code,d.occurred_at"+WITHOUT_QUANTITY+" ORDER BY d.occurred_at DESC,d.source_event_id LIMIT "+MOST_LISTED));
    out.putAll(db.one("SELECT count(*) AS quantity_missing_total"+WITHOUT_QUANTITY));
   }
   return out;
  });
 }

 public Reply sendAgain(Actor a,UUID key,UUID delivery){
  if(!a.grants().contains(Perm.ADMIN_REQUEST_HANDLE))a.require(Perm.RESERVE);
  return db.command(a,key,"order_delivery.send_again",List.of(delivery),()->{
   Map<String,Object> d=db.one("SELECT status,order_ref,last_error FROM "+S+"feed_deliveries WHERE source_event_id=? FOR UPDATE",delivery);
   // An event that names no prescription can never be delivered, however often it is sent.
   if(!"BLOCKED".equals(d.get("status"))||d.get("orderRef")==null)throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE "+S+"feed_deliveries SET status='PENDING',next_attempt_at=NULL,sent_again_by=?,sent_again_at=?,sent_again_count=sent_again_count+1 WHERE source_event_id=?",a.id(),db.ts(db.now()),delivery);
   db.audit(a,key,"ORDER_DELIVERY",delivery,"SENT_AGAIN","BLOCKED","PENDING",m("orderRef",d.get("orderRef").toString(),"reason",String.valueOf(d.get("lastError"))));
   return new Reply(200,m("deliveryId",delivery.toString(),"status","PENDING"));
  });
 }
}
