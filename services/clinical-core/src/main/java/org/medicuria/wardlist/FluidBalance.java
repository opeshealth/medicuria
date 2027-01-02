package org.medicuria.wardlist;

import java.sql.*;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;
import org.medicuria.safety.SafetyAudit;
import org.medicuria.security.TrustedAccessContext;

/**
 * M04 ward fluid balance (V700/R700): the intake and output chart of a stay that holds a bed. Row level security limits reads and writes to the
 * connection's facility. Append-only: a wrong entry is marked entered in error by a new row (one correction per entry), never edited.
 * Reading needs nursing_task:read, recording nursing_task:perform (the ward nurse's rights); the stay must hold a bed (checked by the caller
 * through the bed placement read, which also needs bed:read).
 */
public final class FluidBalance {
 private FluidBalance(){}
 public static final String READ="nursing_task:read";
 public static final String RECORD="nursing_task:perform";
 public static final int MAX_ML=20000;
 public static final int MAX_ROWS=500;

 public static final class Refused extends RuntimeException{
  private final String code;
  public Refused(String code){super(code);this.code=code;}
  public String code(){return code;}
 }
 /** startedAt and endedAt: when an infusion ran (V1240), only for a volume going in; both empty otherwise. */
 public record Entry(UUID command,String direction,String description,Integer volumeMl,Instant measuredAt,UUID corrects,Instant startedAt,Instant endedAt){
  public Entry(UUID command,String direction,String description,Integer volumeMl,Instant measuredAt,UUID corrects){this(command,direction,description,volumeMl,measuredAt,corrects,null,null);}
 }
 public record Outcome(boolean replayed,UUID entryId){}

 public static void checkRead(TrustedAccessContext a){if(!a.capabilities().contains(READ)&&!a.capabilities().contains(RECORD))throw new Refused("permission_denied");}
 /**
  * Refuses an entry before any SQL: permission, text, volume and times. A time may be at most five minutes ahead of the server.
  * Start and end times belong to fluid given (IN) only.
  */
 public static void checkRecord(TrustedAccessContext a,Entry e,Instant now){
  if(!a.capabilities().contains(RECORD))throw new Refused("permission_denied");
  if(e.command()==null||e.measuredAt()==null||e.description()==null)throw new Refused("invalid_entry");
  String d=e.description().strip();
  if(d.isEmpty()||d.length()>120||d.chars().anyMatch(Character::isISOControl))throw new Refused("invalid_entry");
  Instant latest=now.plusSeconds(300);
  if(e.measuredAt().isAfter(latest))throw new Refused("invalid_entry");
  if((e.startedAt()!=null||e.endedAt()!=null)&&(!"IN".equals(e.direction())||e.startedAt()==null||e.startedAt().isAfter(latest)
   ||e.endedAt()!=null&&(e.endedAt().isBefore(e.startedAt())||e.endedAt().isAfter(latest))))throw new Refused("invalid_entry");
  switch(e.direction()==null?"":e.direction()){
   case "IN","OUT"->{if(e.volumeMl()==null||e.volumeMl()<1||e.volumeMl()>MAX_ML||e.corrects()!=null)throw new Refused("invalid_entry");}
   case "ERROR"->{if(e.volumeMl()!=null||e.corrects()==null)throw new Refused("invalid_entry");}
   default->throw new Refused("invalid_entry");
  }
 }

 /** The stay's entries, newest first, with totals of the entries not marked in error. */
 public static Map<String,Object> list(Connection c,TrustedAccessContext a,UUID encounter,UUID patient)throws SQLException{
  checkRead(a);
  List<Map<String,Object>> rows=new ArrayList<>();Set<String> wrong=new HashSet<>();
  try(PreparedStatement s=c.prepareStatement("SELECT entry_id,direction,description,volume_ml,measured_at,corrects_entry_id,recorded_by,recorded_at,started_at,ended_at FROM adt_fluid_balance_entries WHERE tenant_id=? AND facility_id=? AND encounter_id=? AND patient_id=? ORDER BY measured_at DESC,recorded_at DESC LIMIT "+(MAX_ROWS+1))){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,encounter);s.setObject(4,patient);
   try(ResultSet r=s.executeQuery()){while(r.next()){
    if("ERROR".equals(r.getString(2))){wrong.add(r.getString(6));continue;}
    Map<String,Object> m=new LinkedHashMap<>();
    m.put("entryId",r.getString(1));m.put("direction",r.getString(2));m.put("description",r.getString(3));m.put("volumeMl",r.getInt(4));
    m.put("measuredAt",r.getObject(5,OffsetDateTime.class).toInstant().toString());m.put("recordedBy",r.getString(7));m.put("recordedAt",r.getObject(8,OffsetDateTime.class).toInstant().toString());
    if(r.getObject(9)!=null)m.put("startedAt",r.getObject(9,OffsetDateTime.class).toInstant().toString());
    if(r.getObject(10)!=null)m.put("endedAt",r.getObject(10,OffsetDateTime.class).toInstant().toString());
    rows.add(m);
   }}
  }
  long in=0,out=0;
  for(var m:rows){boolean err=wrong.contains(String.valueOf(m.get("entryId")));m.put("enteredInError",err);
   if(!err){if("IN".equals(m.get("direction")))in+=(Integer)m.get("volumeMl");else out+=(Integer)m.get("volumeMl");}}
  boolean more=rows.size()>MAX_ROWS;if(more)rows=rows.subList(0,MAX_ROWS);
  Map<String,Object> res=new LinkedHashMap<>();
  res.put("encounterId",encounter.toString());res.put("patientId",patient.toString());res.put("inMl",in);res.put("outMl",out);res.put("balanceMl",in-out);res.put("truncated",more);res.put("entries",rows);
  return res;
 }

 /** Facility totals of IN/OUT entries not marked in error, measured in [from,to), one bucket per hour (nurse Reports "Fluids in, mL"). Read only. */
 public static Map<String,Object> totals(Connection c,TrustedAccessContext a,Instant from,Instant to)throws SQLException{
  checkRead(a);
  if(from==null||to==null||!to.isAfter(from)||java.time.Duration.between(from,to).toHours()>48)throw new Refused("invalid_period");
  long in=0,out=0;List<Map<String,Object>> hours=new ArrayList<>();
  try(PreparedStatement s=c.prepareStatement("SELECT date_trunc('hour',e.measured_at AT TIME ZONE 'UTC') AS h,"
    +" COALESCE(SUM(e.volume_ml) FILTER (WHERE e.direction='IN'),0),COALESCE(SUM(e.volume_ml) FILTER (WHERE e.direction='OUT'),0)"
    +" FROM adt_fluid_balance_entries e WHERE e.tenant_id=? AND e.facility_id=? AND e.direction IN ('IN','OUT') AND e.measured_at>=? AND e.measured_at<?"
    +" AND NOT EXISTS (SELECT 1 FROM adt_fluid_balance_entries x WHERE x.tenant_id=e.tenant_id AND x.facility_id=e.facility_id AND x.direction='ERROR' AND x.corrects_entry_id=e.entry_id)"
    +" GROUP BY 1 ORDER BY 1")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
   s.setObject(3,OffsetDateTime.ofInstant(from,ZoneOffset.UTC));s.setObject(4,OffsetDateTime.ofInstant(to,ZoneOffset.UTC));
   try(ResultSet r=s.executeQuery()){while(r.next()){
    long i=r.getLong(2),o=r.getLong(3);in+=i;out+=o;
    Map<String,Object> m=new LinkedHashMap<>();m.put("hourStart",r.getObject(1,java.time.LocalDateTime.class).toInstant(ZoneOffset.UTC).toString());m.put("inMl",i);m.put("outMl",o);hours.add(m);
   }}
  }
  Map<String,Object> res=new LinkedHashMap<>();
  res.put("from",from.toString());res.put("to",to.toString());res.put("inMl",in);res.put("outMl",out);res.put("balanceMl",in-out);res.put("hours",hours);
  return res;
 }

 private static Instant instant(ResultSet r,int i)throws SQLException{OffsetDateTime t=r.getObject(i,OffsetDateTime.class);return t==null?null:t.toInstant();}
 private static void time(PreparedStatement s,int i,Instant t)throws SQLException{if(t==null)s.setNull(i,Types.TIMESTAMP_WITH_TIMEZONE);else s.setObject(i,OffsetDateTime.ofInstant(t,ZoneOffset.UTC));}

 /** Stores one entry. Same command with the same values = replay; other values = command_id_reused. */
 public static Outcome record(Connection c,TrustedAccessContext a,UUID encounter,UUID patient,Entry e,Instant now)throws SQLException{
  checkRecord(a,e,now);
  try(PreparedStatement s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,0))")){
   s.setQueryTimeout(5);s.setString(1,"fluid-balance|"+a.tenantId()+"|"+a.facilityId()+"|"+encounter);s.executeQuery().close();
  }
  String desc=e.description().strip();
  try(PreparedStatement s=c.prepareStatement("SELECT entry_id,encounter_id,direction,description,volume_ml,corrects_entry_id,recorded_by,measured_at,started_at,ended_at FROM adt_fluid_balance_entries WHERE tenant_id=? AND facility_id=? AND command_id=?")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,e.command());
   try(ResultSet r=s.executeQuery()){if(r.next()){
    boolean same=encounter.equals(r.getObject(2,UUID.class))&&e.direction().equals(r.getString(3))&&desc.equals(r.getString(4))
     &&Objects.equals(e.volumeMl(),(Integer)r.getObject(5))&&Objects.equals(e.corrects(),r.getObject(6,UUID.class))&&a.actorId().equals(r.getObject(7,UUID.class))
     &&e.measuredAt().equals(r.getObject(8,OffsetDateTime.class).toInstant())&&Objects.equals(e.startedAt(),instant(r,9))&&Objects.equals(e.endedAt(),instant(r,10));
    if(!same)throw new Refused("command_id_reused");
    return new Outcome(true,r.getObject(1,UUID.class));
   }}
  }
  if(e.corrects()!=null){
   try(PreparedStatement s=c.prepareStatement("SELECT direction,(SELECT count(*) FROM adt_fluid_balance_entries y WHERE y.tenant_id=x.tenant_id AND y.facility_id=x.facility_id AND y.corrects_entry_id=x.entry_id) FROM adt_fluid_balance_entries x WHERE tenant_id=? AND facility_id=? AND entry_id=? AND encounter_id=? AND patient_id=?")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,e.corrects());s.setObject(4,encounter);s.setObject(5,patient);
    try(ResultSet r=s.executeQuery()){
     if(!r.next())throw new Refused("not_found");
     if("ERROR".equals(r.getString(1))||r.getLong(2)>0)throw new Refused("invalid_state");
    }
   }
  }
  UUID id=UUID.randomUUID();
  try(PreparedStatement s=c.prepareStatement("INSERT INTO adt_fluid_balance_entries(tenant_id,facility_id,entry_id,command_id,encounter_id,patient_id,direction,description,volume_ml,measured_at,corrects_entry_id,recorded_by,recorded_at,started_at,ended_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,id);s.setObject(4,e.command());s.setObject(5,encounter);s.setObject(6,patient);
   s.setString(7,e.direction());s.setString(8,desc);if(e.volumeMl()==null)s.setNull(9,Types.INTEGER);else s.setInt(9,e.volumeMl());
   s.setObject(10,OffsetDateTime.ofInstant(e.measuredAt(),ZoneOffset.UTC));s.setObject(11,e.corrects());s.setObject(12,a.actorId());s.setObject(13,OffsetDateTime.ofInstant(now,ZoneOffset.UTC));
   time(s,14,e.startedAt());time(s,15,e.endedAt());
   s.executeUpdate();
  }
  // The command audit, in the transaction of the change: without its record the change is not saved.
  SafetyAudit.record(c,a,patient,"M04","fluid_balance.recorded",e.command(),"STAFF-JOB-RIGHT","OK",null);
  return new Outcome(false,id);
 }
}
