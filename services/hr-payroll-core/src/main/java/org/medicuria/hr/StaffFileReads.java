package org.medicuria.hr;

import static org.medicuria.hr.Db.m;

import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.hr.domain.Domain.*;

/** Reads of the drawn pages 9-hr.html and 15-administration-it.html: the pay part of a staff file, the identity shown when an account is prepared, and the latest activity of human resources. */
@Service
public class StaffFileReads {
 private final Db db;
 public StaffFileReads(Db db){this.db=db;}

 /** The newest value of a field: a later step keeps the first value and adds "field@version" (StaffRecordService.step). */
 static String latest(Map<String,Object> fields,String key){
  Object value=null;long newest=-1;
  for(var e:fields.entrySet()){
   String k=e.getKey();long at;
   if(k.equals(key))at=0;
   else if(k.startsWith(key+"@")&&k.substring(key.length()+1).matches("\\d{1,18}"))at=Long.parseLong(k.substring(key.length()+1));
   else continue;
   if(at>newest){newest=at;value=e.getValue();}
  }
  return value==null||value.toString().isBlank()?null:value.toString();
 }
 private static String shown(String v,boolean full){return v==null||full?v:StaffService.masked(v);}

 /** CNPS and tax numbers and the payslips of one person: the person, or whoever may see other people's pay. A number not recorded is null. */
 public Map<String,Object> payFile(Actor a,UUID staffId){
  a.require(Perm.STAFF_READ);
  return db.scoped(a,()->{
   boolean own=db.ownRecord(staffId);
   if(!own)a.requireOthersPay();                       // before the file is looked for: a colleague cannot tell a missing file from a refused one
   db.one("SELECT id FROM medicuria_hr.staff WHERE id=?",staffId);
   boolean full=own||a.readsRegistrationNumbers(),slips=own||a.has(Perm.PAYROLL_READ);
   List<Map<String,Object>> r=db.rows("SELECT status,fields FROM medicuria_hr.staff_records WHERE staff_id=? AND kind='cnps-registration' ORDER BY created_at DESC,id LIMIT 1",staffId);
   Map<String,Object> registration=null;
   if(!r.isEmpty()){
    @SuppressWarnings("unchecked") Map<String,Object> f=(Map<String,Object>)r.getFirst().get("fields");
    registration=m("cnpsNumber",shown(latest(f,"cnps"),full),"taxNumber",shown(latest(f,"niu"),full),"status",r.getFirst().get("status"));
   }
   // The same lines as the person's own list (PayrollService.myPayslips): a run that is not approved is no payslip.
   List<Map<String,Object>> lines=slips?db.rows("SELECT l.id,l.run_id,r.status AS run_status,p.period_start,p.period_end,l.currency,l.gross,l.total_deductions,l.net,l.breakdown "+
    "FROM medicuria_hr.payroll_lines l JOIN medicuria_hr.payroll_runs r ON r.id=l.run_id JOIN medicuria_hr.pay_periods p ON p.id=r.period_id "+
    "WHERE l.staff_id=? AND r.status IN ('APPROVED','RECONCILED') AND (r.held_staff_id IS DISTINCT FROM l.staff_id OR r.held_approved_by IS NOT NULL) ORDER BY p.period_start DESC,r.run_no DESC LIMIT 24",staffId):List.of();
   if(!own)db.auditPrivateRead(a,staffId,slips?"cnps-registration,payslips":"cnps-registration");
   return m("slipLanguage",FacilitySettings.current(db).get("payslip_language"),"registration",registration,"masked",!full,"payslipsShown",slips,"payslips",lines);
  });
 }

 /** What is checked before an account is prepared: the kind and number of the identity document and the employment reference (the number of the staff file).
  *  Same readers and same masking as the private part of the file (StaffService.get). Nothing is guessed: what HR has not recorded is null. */
 public Map<String,Object> onboardingIdentity(Actor a,UUID staffId){
  a.require(Perm.STAFF_READ);
  if(!a.readsPrivate())throw new Violation("permission_denied");
  return db.scoped(a,()->{
   Map<String,Object> s=db.one("SELECT s.staff_number,i.id_document_type,i.id_card FROM medicuria_hr.staff s LEFT JOIN medicuria_hr.staff_identity i "+
    "ON i.cell_id=s.cell_id AND i.facility_id=s.facility_id AND i.staff_id=s.id WHERE s.id=?",staffId);
   boolean full=a.readsIdentityCard()||db.ownRecord(staffId);
   if(!db.ownRecord(staffId))db.auditPrivateRead(a,staffId,"identity-document");
   return m("documentType",s.get("idDocumentType"),"documentNumber",shown((String)s.get("idCard"),full),"masked",!full,"employmentReference",s.get("staffNumber"));
  });
 }

 /** What the feed may name. Pay, gate, visitor and clock records are not in it. */
 static final Set<String> ACTIVITY=Set.of("STAFF","STAFFCHANGE","CONTRACT","DEPARTMENT","POSITION","HEADCOUNT_PLAN","LEAVE","LEAVETYPE","HOLIDAY","ROSTER","ROSTERSWAP","SHIFT_TEMPLATE",
  "CREDENTIAL","ACCOUNTLINK","ONBOARDING","STAFF_CARD","STAFF_BADGE","LEAVING","STAFFRECORD");
 /** One plain word for an audit action. */
 static String change(String action,String from){
  if(action.contains("REJECT")||action.contains("REFUSE"))return "REFUSED";
  if(action.contains("WITHDRAW")||action.contains("CANCEL")||action.contains("REVOKE"))return "CANCELLED";
  if(action.contains("APPROVE")||action.contains("VERIFY")||action.contains("ACCEPT")||action.contains("CONFIRM"))return "APPROVED";
  return from==null?"ADDED":"CHANGED";
 }
 /** The last things done on HR records, from the audit records: the kind of record, what was done, when and by whom; never whose record or any value. */
 public Map<String,Object> activity(Actor a,int size){
  if(!a.humanResources())throw new Violation("permission_denied");
  if(size<1||size>50)throw new Violation("invalid_pagination");
  Set<String> hidden=new TreeSet<>(StaffRecordService.CONFIDENTIAL);hidden.addAll(StaffRecordService.PRIVATE);hidden.addAll(StaffRecordService.PAY);
  return db.scoped(a,()->{
   List<Map<String,Object>> items=new ArrayList<>();
   for(Map<String,Object> e:db.rows("SELECT e.event_id,e.aggregate_type,e.aggregate_id,e.action,e.from_status,e.occurred_at,CASE WHEN e.aggregate_type='STAFFRECORD' THEN e.details->>'kind' END AS kind,"+
     "(SELECT concat_ws(' ',s.given_name,s.family_name) FROM medicuria_hr.staff s WHERE s.user_ref=e.actor_id ORDER BY s.id LIMIT 1) AS by_name "+
     "FROM medicuria_hr.audit_events e WHERE e.action NOT LIKE 'READ%' AND e.aggregate_type=ANY(?) "+
     "AND (e.aggregate_type<>'STAFFRECORD' OR (e.details->>'kind' IS NOT NULL AND NOT (e.details->>'kind'=ANY(?)))) ORDER BY e.occurred_at DESC,e.event_id LIMIT ?",
     ACTIVITY.toArray(new String[0]),hidden.toArray(new String[0]),size))
    items.add(m("id",e.get("eventId"),"type",e.get("aggregateType"),"kind",e.get("kind"),"reference",e.get("aggregateId").toString().substring(0,8).toUpperCase(Locale.ROOT),
     "change",change((String)e.get("action"),(String)e.get("fromStatus")),"at",e.get("occurredAt"),"byName",e.get("byName")));
   return m("items",items);
  });
 }
}
