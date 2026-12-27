package org.medicuria.wardlist;

import java.sql.*;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.security.TrustedAccessContext;

/**
 * M04 ward list settings (V660/R660), facility setting {@code m04.wards.leftListDays}: how many days of ended stays the ward Discharges page
 * ("Left" card) lists, and {@code m04.wards.shiftPlanDays} (V1544): how many days ahead a nurse may be assigned to a ward or a bed. Row level security limits reads and writes to the connection's facility. Each change is a new append-only version with
 * author, time and reason; without one the install default applies.
 */
public final class WardListSettings {
 private WardListSettings(){}
 /** Install default: the last month (common ward practice for follow-up calls and returned results). */
 public static final int DEFAULT_LEFT_LIST_DAYS=30;
 /** Install default: two weeks of nurse shifts, as the service always allowed. */
 public static final int DEFAULT_SHIFT_PLAN_DAYS=14;
 public static final int MIN_DAYS=1,MAX_DAYS=90;
 /** Reading needs the ward read right; the ward page uses the value. */
 public static final String READ="bed:read";
 /** Changing is the administrator's hospital-settings right, as the other clinical workflow settings. */
 public static final String CHANGE="clinical:workflow_rules";
 private static final Pattern REASON=Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$");

 public static final class Refused extends RuntimeException{
  private final String code;
  public Refused(String code){super(code);this.code=code;}
  public String code(){return code;}
 }
 public record Outcome(boolean replayed,long version,int leftListDays,int shiftPlanDays){}

 /** Checked before any database work. */
 public static void checkRead(TrustedAccessContext a){
  if(!a.capabilities().contains(READ)&&!a.capabilities().contains(CHANGE))throw new Refused("permission_denied");
 }
 public static void checkChange(TrustedAccessContext a,UUID command,Long seenVersion,int days,String reasonCode){
  checkChange(a,command,seenVersion,days,null,reasonCode);
 }
 /** One of the two values, or both: a value that is not given stays as it is. */
 public static void checkChange(TrustedAccessContext a,UUID command,Long seenVersion,Integer days,Integer planDays,String reasonCode){
  if(!a.capabilities().contains(CHANGE))throw new Refused("permission_denied");
  if(command==null||(seenVersion!=null&&seenVersion<0)||(days==null&&planDays==null)||outside(days)||outside(planDays)||reasonCode==null||!REASON.matcher(reasonCode).matches())throw new Refused("invalid_settings");
 }

 private static boolean outside(Integer days){return days!=null&&(days<MIN_DAYS||days>MAX_DAYS);}
 /** Days ahead a nurse shift may be planned in this facility: the value in force, or the install default. */
 public static int shiftPlanDays(Connection c,TrustedAccessContext a)throws SQLException{
  try(PreparedStatement s=c.prepareStatement("SELECT shift_plan_days FROM adt_ward_list_settings WHERE tenant_id=? AND facility_id=? ORDER BY version DESC LIMIT 1")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
   try(ResultSet r=s.executeQuery()){return r.next()?r.getInt(1):DEFAULT_SHIFT_PLAN_DAYS;}
  }
 }

 /** The values in force, their default, version (0 = default) and last change. */
 public static Map<String,Object> view(Connection c,TrustedAccessContext a)throws SQLException{
  checkRead(a);
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("leftListDays",DEFAULT_LEFT_LIST_DAYS);m.put("defaultLeftListDays",DEFAULT_LEFT_LIST_DAYS);m.put("shiftPlanDays",DEFAULT_SHIFT_PLAN_DAYS);m.put("defaultShiftPlanDays",DEFAULT_SHIFT_PLAN_DAYS);m.put("min",MIN_DAYS);m.put("max",MAX_DAYS);
  m.put("version",0L);m.put("changedAt",null);m.put("changedBy",null);m.put("reasonCode",null);
  try(PreparedStatement s=c.prepareStatement("SELECT left_list_days,version,changed_at,changed_by,reason_code,shift_plan_days FROM adt_ward_list_settings WHERE tenant_id=? AND facility_id=? ORDER BY version DESC LIMIT 1")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
   try(ResultSet r=s.executeQuery()){if(r.next()){
    m.put("leftListDays",r.getInt(1));m.put("shiftPlanDays",r.getInt(6));m.put("version",r.getLong(2));
    m.put("changedAt",r.getObject(3,OffsetDateTime.class).toInstant().toString());m.put("changedBy",r.getObject(4,UUID.class).toString());m.put("reasonCode",r.getString(5));
   }}
  }
  return m;
 }

 /** Stores a new version. Same command and values = replay; other values = command_id_reused; a version changed meanwhile = stale_revision. */
 public static Outcome change(Connection c,TrustedAccessContext a,UUID command,Long seenVersion,int days,String reasonCode,Instant now)throws SQLException{
  return change(c,a,command,seenVersion,days,null,reasonCode,now);
 }
 /** The same for one of the two values or both; the other one is carried over from the version in force. */
 public static Outcome change(Connection c,TrustedAccessContext a,UUID command,Long seenVersion,Integer days,Integer planDays,String reasonCode,Instant now)throws SQLException{
  checkChange(a,command,seenVersion,days,planDays,reasonCode);
  try(PreparedStatement s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,0))")){
   s.setQueryTimeout(5);s.setString(1,"ward-list-settings|"+a.tenantId()+"|"+a.facilityId());s.executeQuery().close();
  }
  try(PreparedStatement s=c.prepareStatement("SELECT version,left_list_days,changed_by,reason_code,shift_plan_days FROM adt_ward_list_settings WHERE tenant_id=? AND facility_id=? AND command_id=?")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,command);
   try(ResultSet r=s.executeQuery()){if(r.next()){
    if((seenVersion!=null&&r.getLong(1)!=seenVersion+1)||(days!=null&&r.getInt(2)!=days)||(planDays!=null&&r.getInt(5)!=planDays)||!a.actorId().equals(r.getObject(3,UUID.class))||!reasonCode.equals(r.getString(4)))throw new Refused("command_id_reused");
    return new Outcome(true,r.getLong(1),r.getInt(2),r.getInt(5));
   }}
  }
  long inForce=0;int left=DEFAULT_LEFT_LIST_DAYS,plan=DEFAULT_SHIFT_PLAN_DAYS;
  try(PreparedStatement s=c.prepareStatement("SELECT version,left_list_days,shift_plan_days FROM adt_ward_list_settings WHERE tenant_id=? AND facility_id=? ORDER BY version DESC LIMIT 1")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
   try(ResultSet r=s.executeQuery()){if(r.next()){inForce=r.getLong(1);left=r.getInt(2);plan=r.getInt(3);}}
  }
  if(seenVersion!=null&&inForce!=seenVersion)throw new Refused("stale_revision");
  if(days!=null)left=days;if(planDays!=null)plan=planDays;
  long version=inForce+1;
  try(PreparedStatement s=c.prepareStatement("INSERT INTO adt_ward_list_settings(tenant_id,facility_id,version,command_id,left_list_days,reason_code,changed_by,changed_at,shift_plan_days) VALUES(?,?,?,?,?,?,?,?,?)")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setLong(3,version);s.setObject(4,command);
   s.setInt(5,left);s.setString(6,reasonCode);s.setObject(7,a.actorId());s.setObject(8,OffsetDateTime.ofInstant(now,ZoneOffset.UTC));s.setInt(9,plan);s.executeUpdate();
  }
  return new Outcome(false,version,left,plan);
 }
}
