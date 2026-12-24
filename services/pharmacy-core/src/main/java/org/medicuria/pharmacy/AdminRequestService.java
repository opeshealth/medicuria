package org.medicuria.pharmacy;

import static org.medicuria.pharmacy.Db.S;
import static org.medicuria.pharmacy.Db.m;

import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;

/**
 * "Ask the administrator" (drawn page Users & Roles): a pharmacy staff member asks the hospital administrator for an access or role
 * change for a named colleague. The pharmacy never changes an account itself. The request, its audit row and its outbox hand-off
 * (m13.admin_request.requested) are written in one transaction; a retried command with the same Idempotency-Key replays the reply.
 */
@Service
public class AdminRequestService {
 public record NewAdminRequest(UUID staffRef,String changeAsked){}
 public record CloseAdminRequest(String note){}
 private final Db db;
 public AdminRequestService(Db db){this.db=db;}

 /** Pharmacy staff ask the administrator to change a colleague's access. This only files the request; it changes no right. */
 public Reply create(Actor a,UUID key,NewAdminRequest b){
  a.require(Perm.READ);
  if(b.staffRef()==null)throw new Violation("malformed_request");
  String what=Domain.text(b.changeAsked(),5,1000,"invalid_text");
  return db.command(a,key,"admin_request.create",b,()->{
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"admin_requests(request_id,cell_id,facility_id,staff_ref,change_asked,status,requested_by) VALUES (?,?,?,?,?,'SENT',?)",
    id,a.cell(),a.facility(),b.staffRef(),what,a.id());
   db.audit(a,key,"ADMIN_REQUEST",id,"REQUESTED",null,"SENT",m("staffRef",b.staffRef().toString()));
   return new Reply(201,m("requestId",id.toString(),"status","SENT"));
  });
 }

 /** Read by the pharmacy (what it asked) and by the hospital administrator (what waits for them). */
 public List<Map<String,Object>> list(Actor a){
  if(!a.grants().contains(Perm.ADMIN_REQUEST_HANDLE))a.require(Perm.READ);
  return db.scoped(a,()->db.rows("SELECT request_id,staff_ref,change_asked,status,requested_by,requested_at,closed_by,closed_at,close_note FROM "+S+"admin_requests ORDER BY (status='CLOSED'),requested_at DESC LIMIT 200"));
 }

 /** The administrator records what was done and closes the request. Nobody closes their own request. */
 public Reply close(Actor a,UUID key,UUID id,CloseAdminRequest b){
  if(!a.grants().contains(Perm.ADMIN_REQUEST_HANDLE))a.require(Perm.CONFIG_REVIEW);
  String note=Domain.text(b.note(),3,1000,"invalid_text");
  return db.command(a,key,"admin_request.close",List.of(id,b),()->{
   Map<String,Object> r=db.one("SELECT status,requested_by FROM "+S+"admin_requests WHERE request_id=? FOR UPDATE",id);
   if(!"SENT".equals(r.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(Db.uuid(r.get("requestedBy"))))throw new Violation("self_approval_denied");
   db.jdbc.update("UPDATE "+S+"admin_requests SET status='CLOSED',closed_by=?,closed_at=?,close_note=?,row_version=row_version+1 WHERE request_id=?",a.id(),db.ts(db.now()),note,id);
   db.audit(a,key,"ADMIN_REQUEST",id,"CLOSED","SENT","CLOSED",m());
   return new Reply(200,m("requestId",id.toString(),"status","CLOSED"));
  });
 }
}
