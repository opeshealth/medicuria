package org.medicuria.facility;

import java.sql.*;
import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.wardlist.WardListSettings;

/**
 * M04/M10 nurse shift assignments on PostgreSQL (V494, R494): which nurse looks after which beds of a ward during a shift.
 * <ul>
 *  <li>Assigning and ending an assignment need {@value #MANAGE} (the ward manager or a head of department). Both are append-only rows with an
 *  outbox event in the same transaction; both are idempotent by command id and a reused id with other content is refused.</li>
 *  <li>A nurse's "my patients" is read from the assignments running now and the CURRENT occupant of each assigned bed (the whole ward when the
 *  assignment names no bed). Patients are never copied into an assignment, so a transfer or discharge changes the list at once.</li>
 *  <li>The same nurse cannot hold two overlapping running assignments for the same ward and bed; the check runs under a per-ward
 *  transaction lock so two managers cannot both succeed.</li>
 * </ul>
 * Scope (tenant, facility, actor) comes only from the bound connection and RLS. Kept apart from the M10 nursing task classes on purpose.
 */
public final class NurseShiftAssignmentJdbc {
 /** The permission that lets a person assign nurses to the beds of a ward. */
 public static final String MANAGE="nursing_assignment:manage";
 /** The longest shift window one assignment may cover. */
 public static final Duration LONGEST_SHIFT=Duration.ofHours(24);
 /** How far ahead a shift may be planned while the hospital has not chosen (setting m04.wards.shiftPlanDays, V1544). */
 public static final Duration PLANNING_HORIZON=Duration.ofDays(WardListSettings.DEFAULT_SHIFT_PLAN_DAYS);

 public record Assign(UUID command,UUID nurse,UUID bed,Instant shiftStart,Instant shiftEnd){}
 public record Result(UUID assignmentId,boolean replayed){}

 private final BedOccupancyJdbc.Connections connections;
 public NurseShiftAssignmentJdbc(BedOccupancyJdbc.Connections connections){this.connections=Objects.requireNonNull(connections);}

 private interface Work<T> { T run(Connection c) throws SQLException; }
 private <T> T tx(Work<T> work){
  try(Connection c=connections.open()){
   if(c.getAutoCommit()||c.isReadOnly())throw new BedOccupancyJdbc.Refused("unavailable");
   try{T out=work.run(c);c.commit();return out;}
   catch(BedOccupancyJdbc.Refused r){try{c.rollback();}catch(SQLException ignored){}throw r;}
   catch(SQLException e){try{c.rollback();}catch(SQLException ignored){}throw new BedOccupancyJdbc.Refused(map(e));}
  }catch(SQLException e){throw new BedOccupancyJdbc.Refused("unavailable");}
 }
 private static String map(SQLException e){
  String state=e.getSQLState()==null?"":e.getSQLState();
  return switch(state){case "23505"->"conflict";case "42501"->"permission_denied";case "23514","23503","23502"->"invalid_input";default->"unavailable";};
 }
 private static void need(TrustedAccessContext a,String... all){
  for(String c:all)if(!a.capabilities().contains(c))throw new BedOccupancyJdbc.Refused("permission_denied");
 }
 private static PreparedStatement prepare(Connection c,String sql,Object... binds) throws SQLException {
  PreparedStatement s=c.prepareStatement(sql);
  s.setQueryTimeout(5);
  for(int i=0;i<binds.length;i++){Object b=binds[i];
   if(b instanceof Instant t)s.setTimestamp(i+1,Timestamp.from(t));
   else if(b==null)s.setNull(i+1,Types.OTHER);
   else s.setObject(i+1,b);}
  return s;
 }
 private static int exec(Connection c,String sql,Object... binds) throws SQLException {
  try(PreparedStatement s=prepare(c,sql,binds)){return s.executeUpdate();}
 }
 private static void outbox(Connection c,TrustedAccessContext a,UUID assignment,long revision,String event,UUID correlation) throws SQLException {
  exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,'nurse_shift_assignment',?,?,?,1,?,'{}'::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),assignment,revision,event,correlation);
 }
 private static Instant micros(Instant i){return i.truncatedTo(java.time.temporal.ChronoUnit.MICROS);}
 private static String iso(Timestamp t){return t==null?null:t.toInstant().toString();}

 /** Parses an ISO-8601 instant from a request body. */
 public static Instant instant(Object v){
  if(!(v instanceof String s)||s.length()>40)throw new BedOccupancyJdbc.Refused("invalid_input");
  try{return Instant.parse(s);}catch(DateTimeParseException e){throw new BedOccupancyJdbc.Refused("invalid_input");}
 }
 /** The shift window rules: it ends after it starts, lasts at most a day, has not already ended and is not planned too far ahead. */
 public static void validate(Assign w,Instant now){validate(w,now,PLANNING_HORIZON);}
 /** The same with the hospital's own planning horizon. */
 public static void validate(Assign w,Instant now,Duration horizon){
  if(w==null||w.command()==null||w.nurse()==null||w.shiftStart()==null||w.shiftEnd()==null||now==null)throw new BedOccupancyJdbc.Refused("invalid_input");
  if(!w.shiftEnd().isAfter(w.shiftStart()))throw new BedOccupancyJdbc.Refused("invalid_input");
  if(Duration.between(w.shiftStart(),w.shiftEnd()).compareTo(LONGEST_SHIFT)>0)throw new BedOccupancyJdbc.Refused("invalid_input");
  if(!w.shiftEnd().isAfter(now))throw new BedOccupancyJdbc.Refused("invalid_input");
  if(w.shiftStart().isAfter(now.plus(horizon)))throw new BedOccupancyJdbc.Refused("invalid_input");
 }
 /** An end reason: 3 to 300 characters, no control characters. */
 public static String reason(String r){
  String v=r==null?"":r.strip();
  if(v.length()<3||v.length()>300||v.chars().anyMatch(ch->ch<0x20))throw new BedOccupancyJdbc.Refused("invalid_reason");
  return v;
 }

 /** Assigns a nurse to a ward (bed null) or one bed of it for a shift window. Needs bed:read and {@value #MANAGE}. */
 public Result assign(TrustedAccessContext a,UUID ward,Assign w,Instant now){
  need(a,"bed:read",MANAGE);
  if(ward==null)throw new BedOccupancyJdbc.Refused("invalid_input");
  validate(w,now,Duration.ofDays(WardListSettings.MAX_DAYS));   // the hospital's own days are read below, in the transaction
  return tx(c->{
   try(PreparedStatement s=prepare(c,"SELECT assignment_id,ward_id,bed_id,nurse_id,shift_start,shift_end FROM nurse_shift_assignments WHERE command_id=?",w.command());ResultSet r=s.executeQuery()){
    if(r.next()){
     // PostgreSQL keeps microseconds, so the stored window is compared at that precision
     boolean same=ward.equals(r.getObject(2,UUID.class))&&Objects.equals(w.bed(),r.getObject(3,UUID.class))&&w.nurse().equals(r.getObject(4,UUID.class))
      &&micros(w.shiftStart()).equals(micros(r.getTimestamp(5).toInstant()))&&micros(w.shiftEnd()).equals(micros(r.getTimestamp(6).toInstant()));
     if(!same)throw new BedOccupancyJdbc.Refused("command_id_reused");
     return new Result(r.getObject(1,UUID.class),true);
    }
   }
   validate(w,now,Duration.ofDays(WardListSettings.shiftPlanDays(c,a)));
   // one assigner at a time per ward, so the overlap check below cannot be raced
   try(PreparedStatement s=prepare(c,"SELECT pg_advisory_xact_lock(hashtextextended('nurse_shift_assignment:'||?::text,0))",ward.toString());ResultSet r=s.executeQuery()){r.next();}
   try(PreparedStatement s=prepare(c,"SELECT status FROM ward_units WHERE ward_id=?",ward);ResultSet r=s.executeQuery()){
    if(!r.next())throw new BedOccupancyJdbc.Refused("not_found");
    if(!"ACTIVE".equals(r.getString(1)))throw new BedOccupancyJdbc.Refused("ward_closed");
   }
   if(w.bed()!=null)try(PreparedStatement s=prepare(c,"SELECT 1 FROM ward_beds WHERE bed_id=? AND ward_id=?",w.bed(),ward);ResultSet r=s.executeQuery()){
    if(!r.next())throw new BedOccupancyJdbc.Refused("not_found");
   }
   try(PreparedStatement s=prepare(c,"SELECT 1 FROM nurse_shift_assignments n WHERE n.ward_id=? AND n.nurse_id=? AND n.bed_id IS NOT DISTINCT FROM ?::uuid "+
     "AND n.shift_start<? AND n.shift_end>? AND NOT EXISTS (SELECT 1 FROM nurse_shift_assignment_ends e WHERE e.tenant_id=n.tenant_id AND e.facility_id=n.facility_id AND e.assignment_id=n.assignment_id) LIMIT 1",
     ward,w.nurse(),w.bed(),w.shiftEnd(),w.shiftStart());ResultSet r=s.executeQuery()){
    if(r.next())throw new BedOccupancyJdbc.Refused("already_assigned");
   }
   UUID id=UUID.randomUUID();
   exec(c,"INSERT INTO nurse_shift_assignments (tenant_id,facility_id,assignment_id,command_id,ward_id,bed_id,nurse_id,shift_start,shift_end,assigned_by,assigned_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,w.command(),ward,w.bed(),w.nurse(),w.shiftStart(),w.shiftEnd(),a.actorId(),now);
   outbox(c,a,id,1,"nurse.shift_assigned",w.command());
   return new Result(id,false);
  });
 }

 /** Ends an assignment before its window does. Needs bed:read and {@value #MANAGE}. Returns true when the same command was already applied. */
 public boolean end(TrustedAccessContext a,UUID command,UUID assignment,String why,Instant now){
  need(a,"bed:read",MANAGE);
  if(command==null||assignment==null)throw new BedOccupancyJdbc.Refused("invalid_input");
  String text=reason(why);
  return tx(c->{
   try(PreparedStatement s=prepare(c,"SELECT assignment_id FROM nurse_shift_assignment_ends WHERE command_id=?",command);ResultSet r=s.executeQuery()){
    if(r.next()){if(!assignment.equals(r.getObject(1,UUID.class)))throw new BedOccupancyJdbc.Refused("command_id_reused");return true;}
   }
   Instant shiftEnd;
   try(PreparedStatement s=prepare(c,"SELECT shift_end FROM nurse_shift_assignments WHERE assignment_id=?",assignment);ResultSet r=s.executeQuery()){
    if(!r.next())throw new BedOccupancyJdbc.Refused("not_found");
    shiftEnd=r.getTimestamp(1).toInstant();
   }
   try(PreparedStatement s=prepare(c,"SELECT 1 FROM nurse_shift_assignment_ends WHERE assignment_id=?",assignment);ResultSet r=s.executeQuery()){
    if(r.next())throw new BedOccupancyJdbc.Refused("already_ended");
   }
   if(!shiftEnd.isAfter(now))throw new BedOccupancyJdbc.Refused("already_ended");
   exec(c,"INSERT INTO nurse_shift_assignment_ends (tenant_id,facility_id,assignment_id,command_id,reason,ended_by,ended_at) VALUES (?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),assignment,command,text,a.actorId(),now);
   outbox(c,a,assignment,2,"nurse.shift_assignment_ended",command);
   return false;
  });
 }

 /** The ward's assignments that have not ended: running now or planned. Needs bed:read and {@value #MANAGE}. */
 public List<Map<String,Object>> forWard(TrustedAccessContext a,UUID ward,Instant now){
  need(a,"bed:read",MANAGE);
  return tx(c->{
   try(PreparedStatement s=prepare(c,"SELECT 1 FROM ward_units WHERE ward_id=?",ward);ResultSet r=s.executeQuery()){if(!r.next())throw new BedOccupancyJdbc.Refused("not_found");}
   List<Map<String,Object>> out=new ArrayList<>();
   try(PreparedStatement s=prepare(c,"SELECT n.assignment_id,n.ward_id,n.bed_id,b.bed_code,n.nurse_id,n.shift_start,n.shift_end,n.assigned_by,n.assigned_at "+
     "FROM nurse_shift_assignments n LEFT JOIN ward_beds b ON b.tenant_id=n.tenant_id AND b.facility_id=n.facility_id AND b.bed_id=n.bed_id "+
     "WHERE n.ward_id=? AND n.shift_end>? AND NOT EXISTS (SELECT 1 FROM nurse_shift_assignment_ends e WHERE e.tenant_id=n.tenant_id AND e.facility_id=n.facility_id AND e.assignment_id=n.assignment_id) "+
     "ORDER BY n.shift_start,b.bed_code NULLS FIRST,n.assignment_id LIMIT 200",ward,now);ResultSet r=s.executeQuery()){
    while(r.next()){
     Map<String,Object> m=new LinkedHashMap<>();
     m.put("assignmentId",r.getString(1));m.put("wardId",r.getString(2));m.put("bedId",r.getString(3));m.put("bed",r.getString(4));
     m.put("nurseId",r.getString(5));Instant start=r.getTimestamp(6).toInstant();
     m.put("shiftStart",start.toString());m.put("shiftEnd",iso(r.getTimestamp(7)));
     m.put("running",!start.isAfter(now));
     m.put("assignedBy",r.getString(8));m.put("assignedAt",iso(r.getTimestamp(9)));
     out.add(m);
    }
   }
   return out;
  });
 }

 /** Who the signed-in nurse looks after now: the running assignments and the current occupant of each assigned bed. Needs bed:read. */
 public Map<String,Object> mine(TrustedAccessContext a,Instant now){
  need(a,"bed:read");
  return tx(c->{
   List<Map<String,Object>> assignments=new ArrayList<>();
   try(PreparedStatement s=prepare(c,"SELECT n.assignment_id,n.ward_id,w.ward_name,n.bed_id,b.bed_code,n.shift_start,n.shift_end FROM nurse_shift_assignments n "+
     "JOIN ward_units w ON w.tenant_id=n.tenant_id AND w.facility_id=n.facility_id AND w.ward_id=n.ward_id "+
     "LEFT JOIN ward_beds b ON b.tenant_id=n.tenant_id AND b.facility_id=n.facility_id AND b.bed_id=n.bed_id "+
     "WHERE n.nurse_id=? AND n.shift_start<=? AND n.shift_end>? AND NOT EXISTS (SELECT 1 FROM nurse_shift_assignment_ends e WHERE e.tenant_id=n.tenant_id AND e.facility_id=n.facility_id AND e.assignment_id=n.assignment_id) "+
     "ORDER BY w.ward_name,b.bed_code NULLS FIRST,n.assignment_id LIMIT 100",a.actorId(),now,now);ResultSet r=s.executeQuery()){
    while(r.next()){
     Map<String,Object> m=new LinkedHashMap<>();
     m.put("assignmentId",r.getString(1));m.put("wardId",r.getString(2));m.put("ward",r.getString(3));m.put("bedId",r.getString(4));m.put("bed",r.getString(5));
     m.put("shiftStart",iso(r.getTimestamp(6)));m.put("shiftEnd",iso(r.getTimestamp(7)));
     assignments.add(m);
    }
   }
   List<Map<String,Object>> patients=new ArrayList<>();Set<String> seen=new HashSet<>();
   try(PreparedStatement s=prepare(c,"SELECT n.assignment_id,n.ward_id,w.ward_name,b.bed_id,b.bed_code,x.patient_id,x.encounter_id FROM nurse_shift_assignments n "+
     "JOIN ward_units w ON w.tenant_id=n.tenant_id AND w.facility_id=n.facility_id AND w.ward_id=n.ward_id "+
     "JOIN ward_beds b ON b.tenant_id=n.tenant_id AND b.facility_id=n.facility_id AND b.ward_id=n.ward_id AND (n.bed_id IS NULL OR b.bed_id=n.bed_id) "+
     "JOIN bed_assignments x ON x.tenant_id=b.tenant_id AND x.facility_id=b.facility_id AND x.bed_id=b.bed_id AND x.released_at IS NULL "+
     "WHERE n.nurse_id=? AND n.shift_start<=? AND n.shift_end>? AND NOT EXISTS (SELECT 1 FROM nurse_shift_assignment_ends e WHERE e.tenant_id=n.tenant_id AND e.facility_id=n.facility_id AND e.assignment_id=n.assignment_id) "+
     "ORDER BY w.ward_name,b.bed_code,n.bed_id NULLS LAST LIMIT 500",a.actorId(),now,now);ResultSet r=s.executeQuery()){
    while(r.next()){
     // a bed assigned by itself and through its whole ward is listed once, under the bed's own assignment
     if(!seen.add(r.getString(7)))continue;
     Map<String,Object> m=new LinkedHashMap<>();
     m.put("assignmentId",r.getString(1));m.put("wardId",r.getString(2));m.put("ward",r.getString(3));m.put("bedId",r.getString(4));m.put("bed",r.getString(5));
     m.put("patientId",r.getString(6));m.put("encounterId",r.getString(7));
     patients.add(m);
    }
   }
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("assignments",assignments);out.put("patients",patients);out.put("asOf",now.toString());
   return out;
  });
 }
 /** The nurses whose running shift covers the bed the patient is in now, by the bed itself or by its whole ward. On the caller's connection; WardTeamReads is the public read. */
 public static List<UUID> onDutyFor(Connection c,UUID tenant,UUID facility,UUID patient,Instant now,int most)throws SQLException{
  List<UUID> out=new ArrayList<>();Timestamp at=Timestamp.from(now);
  try(PreparedStatement s=c.prepareStatement("SELECT DISTINCT n.nurse_id FROM bed_assignments a "+
    "JOIN ward_beds b ON b.tenant_id=a.tenant_id AND b.facility_id=a.facility_id AND b.bed_id=a.bed_id "+
    "JOIN nurse_shift_assignments n ON n.tenant_id=b.tenant_id AND n.facility_id=b.facility_id AND n.ward_id=b.ward_id AND (n.bed_id IS NULL OR n.bed_id=b.bed_id) "+
    "WHERE a.tenant_id=? AND a.facility_id=? AND a.patient_id=? AND a.released_at IS NULL AND n.shift_start<=? AND n.shift_end>? "+
    "AND NOT EXISTS (SELECT 1 FROM nurse_shift_assignment_ends e WHERE e.tenant_id=n.tenant_id AND e.facility_id=n.facility_id AND e.assignment_id=n.assignment_id) "+
    "ORDER BY n.nurse_id LIMIT ?")){
   s.setQueryTimeout(5);
   s.setObject(1,tenant);s.setObject(2,facility);s.setObject(3,patient);s.setTimestamp(4,at);s.setTimestamp(5,at);s.setInt(6,most);
   try(ResultSet r=s.executeQuery()){while(r.next())out.add(r.getObject(1,UUID.class));}
  }
  return out;
 }
 /** The running shifts of a ward, or of the bed the patient is in now, as {nurse, who planned it}. On the caller's connection; WardShiftReads is the public read. */
 public static List<UUID[]> running(Connection c,UUID tenant,UUID facility,UUID ward,UUID patient,Instant now,int most)throws SQLException{
  if(ward==null&&patient==null)return List.of();
  String place=ward!=null?"n.ward_id=?"
   :"EXISTS (SELECT 1 FROM bed_assignments a JOIN ward_beds b ON b.tenant_id=a.tenant_id AND b.facility_id=a.facility_id AND b.bed_id=a.bed_id "
    +"WHERE a.tenant_id=n.tenant_id AND a.facility_id=n.facility_id AND a.patient_id=? AND a.released_at IS NULL AND b.ward_id=n.ward_id AND (n.bed_id IS NULL OR n.bed_id=b.bed_id))";
  try(PreparedStatement p=c.prepareStatement("SELECT DISTINCT n.nurse_id,n.assigned_by FROM nurse_shift_assignments n WHERE n.tenant_id=? AND n.facility_id=? AND n.shift_start<=? AND n.shift_end>? AND "+place
   +" AND NOT EXISTS (SELECT 1 FROM nurse_shift_assignment_ends e WHERE e.tenant_id=n.tenant_id AND e.facility_id=n.facility_id AND e.assignment_id=n.assignment_id) ORDER BY n.nurse_id,n.assigned_by LIMIT "+most)){
   p.setQueryTimeout(5);p.setObject(1,tenant);p.setObject(2,facility);p.setTimestamp(3,Timestamp.from(now));p.setTimestamp(4,Timestamp.from(now));p.setObject(5,ward!=null?ward:patient);
   List<UUID[]> out=new ArrayList<>();
   try(ResultSet r=p.executeQuery()){while(r.next())out.add(new UUID[]{r.getObject(1,UUID.class),r.getObject(2,UUID.class)});}
   return out;
  }
 }
}
