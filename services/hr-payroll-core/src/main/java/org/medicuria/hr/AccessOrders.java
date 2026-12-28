package org.medicuria.hr;

import static org.medicuria.hr.Db.m;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.*;
import org.medicuria.hr.domain.Domain.*;
import org.springframework.stereotype.Service;

/**
 * Carries a suspension, and its end, from the staff file to the sign-in (V1551). The order is a row written in the transaction that applies
 * the change; {@link LeavingWorker} sends it, like the orders of people who leave ({@link LeavingService}), until the sign-in service answers.
 * Also applies approved changes on their day, so a suspension planned for tomorrow does not wait for somebody to press a button.
 */
@Service
public class AccessOrders {
 private final Db db;private final StaffService staff;
 public AccessOrders(Db db,StaffService staff){this.db=db;this.staff=staff;}

 /** Called by StaffService when a change is applied. A transfer does not change the sign-in here: the job is given in Administration. */
 static void follow(Db db,Actor a,UUID cmd,UUID changeId,UUID staffId,ChangeKind kind){
  if(kind==ChangeKind.SUSPEND)write(db,a,cmd,changeId,staffId,"SUSPEND");
  if(kind!=ChangeKind.REINSTATE)return;
  // A suspension never sent is withdrawn. Once a try was made it may have worked without an answer, so the access is asked back after it.
  db.jdbc.update("UPDATE medicuria_hr.staff_access_orders SET state='WITHDRAWN' WHERE staff_id=? AND action='SUSPEND' AND state='WAITING' AND attempts=0",staffId);
  List<Map<String,Object>> last=db.rows("SELECT state,result FROM medicuria_hr.staff_access_orders WHERE staff_id=? AND action='SUSPEND' ORDER BY ordered_at DESC,id LIMIT 1",staffId);
  // REOPEN is only a proposal: a second person approves it in Administration before the person can sign in again.
  if(!last.isEmpty()&&("WAITING".equals(last.getFirst().get("state"))||"SUSPENDED".equals(last.getFirst().get("result"))))write(db,a,cmd,changeId,staffId,"REOPEN");
 }
 private static void write(Db db,Actor a,UUID cmd,UUID changeId,UUID staffId,String action){
  UUID id=part(cmd,"access|"+changeId);
  db.jdbc.update("INSERT INTO medicuria_hr.staff_access_orders(id,cell_id,facility_id,change_id,staff_id,action,authorised_by) VALUES (?,?,?,?,?,?,?)",id,a.cell(),a.facility(),changeId,staffId,action,a.id());
  db.audit(a,cmd,"STAFFACCESS",id,"ACCESS_"+action,null,"WAITING",1,m("changeId",changeId.toString(),"staffId",staffId.toString()));
 }
 private static UUID part(UUID cmd,String name){return UUID.nameUUIDFromBytes((cmd+"|"+name).getBytes(StandardCharsets.UTF_8));}

 // ---------------------------------------------------------------- the background step
 /** Applies one approved change whose day has come at the hospital. One that no longer fits the person's state stays for HR to see. */
 void changeDue(LeavingService.Work w){
  Actor a=w.actor();
  boolean now=db.scoped(a,()->{
   List<Map<String,Object>> r=db.rows("SELECT c.kind,c.effective_date,s.status FROM medicuria_hr.staff_changes c JOIN medicuria_hr.staff s ON s.id=c.staff_id WHERE c.id=? AND c.status='SCHEDULED'",w.id());
   return !r.isEmpty()&&!LocalDate.parse((String)r.getFirst().get("effectiveDate")).isAfter(LocalDate.ofInstant(db.clock.instant(),db.zone()))
    &&StaffStatus.valueOf((String)r.getFirst().get("status")).canApply(ChangeKind.valueOf((String)r.getFirst().get("kind")));
  });
  // The same command id every time: two running services apply it once.
  if(now)staff.applyChange(a,part(w.id(),"due"),w.id());
 }
 /** Takes the order for one try and sets the time of the next. Empty when another running service has it. */
 Optional<LeavingService.Order> claim(LeavingService.Work w){
  return db.scoped(w.actor(),()->{
   List<Map<String,Object>> r=db.rows("UPDATE medicuria_hr.staff_access_orders SET attempts=attempts+1,next_attempt_at=clock_timestamp()+least(interval '15 minutes',interval '15 seconds'*power(2,least(attempts,6))) "
    +"WHERE id=? AND state='WAITING' AND next_attempt_at<=clock_timestamp() RETURNING action,staff_id",w.id());
   if(r.isEmpty())return Optional.<LeavingService.Order>empty();
   // The sign-in of a removed record is closed too (V1570): its row is read only here and in the removal itself.
   if("CLOSE".equals(r.getFirst().get("action")))db.seeRemoved();
   Map<String,Object> s=db.one("SELECT user_ref,staff_id AS sign_in_id FROM medicuria_hr.staff WHERE id=?",r.getFirst().get("staffId"));
   return Optional.of(new LeavingService.Order(w.id(),w.cell(),w.facility(),(String)r.getFirst().get("action"),w.onBehalfOf(),(UUID)s.get("userRef"),(String)s.get("signInId")));
  });
 }
 void answered(LeavingService.Work w,String result){
  Actor a=w.actor();
  db.scoped(a,()->{
   if(db.jdbc.update("UPDATE medicuria_hr.staff_access_orders SET state='CONFIRMED',result=?,confirmed_at=clock_timestamp(),last_error=NULL WHERE id=? AND state='WAITING'",result,w.id())==1)
    db.audit(a,part(w.id(),"answer"),"STAFFACCESS",w.id(),"ACCESS_CONFIRMED","WAITING","CONFIRMED",2,m("result",result));
   return true;
  });
 }
 void failed(LeavingService.Work w,String error){
  db.scoped(w.actor(),()->db.jdbc.update("UPDATE medicuria_hr.staff_access_orders SET last_error=? WHERE id=? AND state='WAITING'",error,w.id()));
 }
}
