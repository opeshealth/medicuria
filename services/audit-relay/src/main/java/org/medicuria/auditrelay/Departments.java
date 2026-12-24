package org.medicuria.auditrelay;

import java.sql.*;
import java.time.Instant;
import java.util.*;

/**
 * Which department each member of staff belonged to and when, and who heads which department, read from Human Resources and from the job assignments.
 * The audit log uses it to show a head the records of their own department. References and codes only; names are not readable here.
 */
final class Departments{
 private Departments(){}
 record Period(UUID staffRef,String departmentCode,Instant from,Instant to){}
 record Head(UUID staffRef,String departmentCode){}
 record Snapshot(List<Period> staff,List<Head> heads){}
 record HrStaff(UUID staffId,UUID userRef,String code,boolean active){}
 record Transfer(UUID staffId,String code,Instant at){}
 record Assignment(UUID actor,String department,boolean head,boolean active,Instant from,Instant to){}

 /**
  * Human Resources comes first; an assignment counts only for a person without a record there. Before a person's first recorded transfer the
  * earlier department is not known, so that time stays out rather than being given to the department they moved to.
  */
 static Snapshot build(List<HrStaff> staff,List<Transfer> transfers,List<Head> hrHeads,Map<UUID,String> codes,List<Assignment> assignments,Instant now){
  Map<UUID,List<Transfer>> moves=new HashMap<>();
  for(Transfer t:transfers)moves.computeIfAbsent(t.staffId(),k->new ArrayList<>()).add(t);
  List<Period> periods=new ArrayList<>();Set<UUID> known=new HashSet<>();
  List<HrStaff> ordered=new ArrayList<>(staff);
  // One login linked to two records: the active one counts.
  ordered.sort(Comparator.comparing(HrStaff::active).reversed().thenComparing(HrStaff::staffId));
  for(HrStaff s:ordered){
   if(!known.add(s.userRef()))continue;
   List<Transfer> own=moves.getOrDefault(s.staffId(),new ArrayList<>());
   own.sort(Comparator.comparing(Transfer::at));
   if(own.isEmpty()){periods.add(new Period(s.userRef(),s.code(),null,null));continue;}
   for(int i=0;i<own.size();i++){
    boolean last=i==own.size()-1;
    Instant from=own.get(i).at(),to=last?null:own.get(i+1).at();
    if(last||to.isAfter(from))periods.add(new Period(s.userRef(),last?s.code():own.get(i).code(),from,to));
   }
  }
  Set<Head> heads=new LinkedHashSet<>(hrHeads);
  Map<UUID,Instant> until=new HashMap<>();Set<UUID> open=new HashSet<>();
  List<Assignment> byStart=new ArrayList<>(assignments);
  byStart.sort(Comparator.comparing(Assignment::from).thenComparing(Assignment::department));
  for(Assignment a:byStart){
   String code=code(a.department(),codes);
   if(code==null)continue;
   if(a.head()&&a.active()&&!a.from().isAfter(now)&&(a.to()==null||a.to().isAfter(now)))heads.add(new Head(a.actor(),code));
   if(known.contains(a.actor())||open.contains(a.actor()))continue;
   Instant from=a.from(),before=until.get(a.actor());
   if(before!=null&&before.isAfter(from))from=before;
   if(a.to()!=null&&!a.to().isAfter(from))continue;
   periods.add(new Period(a.actor(),code,from,a.to()));
   if(a.to()==null)open.add(a.actor());else until.put(a.actor(),a.to());
  }
  return new Snapshot(List.copyOf(periods),List.copyOf(heads));
 }
 /** An assignment names a Human Resources department by its id (dept-&lt;id&gt;) or by a plain word. */
 static String code(String department,Map<UUID,String> codes){
  if(department.matches("dept-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}"))return codes.get(UUID.fromString(department.substring(5)));
  String c=department.toUpperCase(Locale.ROOT);
  return c.matches("[A-Z0-9][A-Z0-9_-]{0,63}")?c:null;
 }

 private static Instant at(ResultSet r,int column)throws SQLException{Timestamp t=r.getTimestamp(column);return t==null?null:t.toInstant();}
 /** The staff with an account, their department and whether they are active, from the personnel records. */
 static List<HrStaff> staff(Connection c)throws SQLException{
  List<HrStaff> out=new ArrayList<>();
  try(PreparedStatement p=c.prepareStatement("SELECT s.id,s.user_ref,d.code,s.status='ACTIVE' FROM medicuria_hr.staff s JOIN medicuria_hr.departments d ON d.id=s.department_id WHERE s.user_ref IS NOT NULL");
      ResultSet r=p.executeQuery()){
   while(r.next())out.add(new HrStaff(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getString(3),r.getBoolean(4)));
  }
  return out;
 }
 /** The transfers between departments that took effect, with their date. */
 static List<Transfer> transfers(Connection c)throws SQLException{
  List<Transfer> out=new ArrayList<>();
  try(PreparedStatement p=c.prepareStatement("SELECT t.staff_id,d.code,t.applied_at FROM medicuria_hr.staff_changes t JOIN medicuria_hr.departments d ON d.id=t.to_department_id "+
       "WHERE t.kind='TRANSFER' AND t.status='APPLIED' AND t.applied_at IS NOT NULL");ResultSet r=p.executeQuery()){
   while(r.next())out.add(new Transfer(r.getObject(1,UUID.class),r.getString(2),at(r,3)));
  }
  return out;
 }
 /** The newest applied choice per department, while that person is active and still in the department (the rule of Human Resources). */
 static List<Head> heads(Connection c)throws SQLException{
  List<Head> out=new ArrayList<>();
  try(PreparedStatement p=c.prepareStatement("SELECT s.user_ref,d.code FROM (SELECT DISTINCT ON (department_id) department_id,head_staff_id FROM medicuria_hr.department_head_changes "+
       "WHERE status='APPLIED' ORDER BY department_id,applied_at DESC,id) h JOIN medicuria_hr.staff s ON s.id=h.head_staff_id AND s.department_id=h.department_id AND s.status='ACTIVE' "+
       "JOIN medicuria_hr.departments d ON d.id=h.department_id WHERE s.user_ref IS NOT NULL");ResultSet r=p.executeQuery()){
   while(r.next())out.add(new Head(r.getObject(1,UUID.class),r.getString(2)));
  }
  return out;
 }
 static Map<UUID,String> codes(Connection c)throws SQLException{
  Map<UUID,String> out=new HashMap<>();
  try(PreparedStatement p=c.prepareStatement("SELECT id,code FROM medicuria_hr.departments");ResultSet r=p.executeQuery()){
   while(r.next())out.put(r.getObject(1,UUID.class),r.getString(2));
  }
  return out;
 }
 /** The job assignments with their department, head of department or not, and dates. */
 static List<Assignment> assignments(Connection c)throws SQLException{
  List<Assignment> out=new ArrayList<>();
  // An assignment without an end carries a far date; it reads as open here.
  try(PreparedStatement p=c.prepareStatement("SELECT actor_id,department,department_head,status='ACTIVE',starts_at,"+
       "CASE WHEN ended_at IS NOT NULL THEN LEAST(ended_at,ends_at) WHEN ends_at>clock_timestamp()+interval '50 years' THEN NULL ELSE ends_at END "+
       "FROM medicuria_identity.staff_assignments WHERE status IN('ACTIVE','ENDED')");ResultSet r=p.executeQuery()){
   while(r.next())out.add(new Assignment(r.getObject(1,UUID.class),r.getString(2),r.getBoolean(3),r.getBoolean(4),at(r,5),at(r,6)));
  }
  return out;
 }
}
