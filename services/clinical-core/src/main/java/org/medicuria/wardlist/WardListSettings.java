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
 * ("Left" card) lists. Row level security limits reads and writes to the connection's facility. Each change is a new append-only version with
 * author, time and reason; without one the install default applies.
 */
public final class WardListSettings {
 private WardListSettings(){}
 /** Install default: the last month (common ward practice for follow-up calls and returned results). */
 public static final int DEFAULT_LEFT_LIST_DAYS=30;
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
 public record Outcome(boolean replayed,long version){}

 /** Checked before any database work. */
 public static void checkRead(TrustedAccessContext a){
  if(!a.capabilities().contains(READ)&&!a.capabilities().contains(CHANGE))throw new Refused("permission_denied");
 }
 public static void checkChange(TrustedAccessContext a,UUID command,Long seenVersion,int days,String reasonCode){
  if(!a.capabilities().contains(CHANGE))throw new Refused("permission_denied");
  if(command==null||(seenVersion!=null&&seenVersion<0)||days<MIN_DAYS||days>MAX_DAYS||reasonCode==null||!REASON.matcher(reasonCode).matches())throw new Refused("invalid_settings");
 }

 /** The value in force, its default, version (0 = default) and last change. */
 public static Map<String,Object> view(Connection c,TrustedAccessContext a)throws SQLException{
  checkRead(a);
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("leftListDays",DEFAULT_LEFT_LIST_DAYS);m.put("defaultLeftListDays",DEFAULT_LEFT_LIST_DAYS);m.put("min",MIN_DAYS);m.put("max",MAX_DAYS);
  m.put("version",0L);m.put("changedAt",null);m.put("changedBy",null);m.put("reasonCode",null);
  try(PreparedStatement s=c.prepareStatement("SELECT left_list_days,version,changed_at,changed_by,reason_code FROM adt_ward_list_settings WHERE tenant_id=? AND facility_id=? ORDER BY version DESC LIMIT 1")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
   try(ResultSet r=s.executeQuery()){if(r.next()){
    m.put("leftListDays",r.getInt(1));m.put("version",r.getLong(2));
    m.put("changedAt",r.getObject(3,OffsetDateTime.class).toInstant().toString());m.put("changedBy",r.getObject(4,UUID.class).toString());m.put("reasonCode",r.getString(5));
   }}
  }
  return m;
 }

 /** Stores a new version. Same command and values = replay; other values = command_id_reused; a version changed meanwhile = stale_revision. */
 public static Outcome change(Connection c,TrustedAccessContext a,UUID command,Long seenVersion,int days,String reasonCode,Instant now)throws SQLException{
  checkChange(a,command,seenVersion,days,reasonCode);
  try(PreparedStatement s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,0))")){
   s.setQueryTimeout(5);s.setString(1,"ward-list-settings|"+a.tenantId()+"|"+a.facilityId());s.executeQuery().close();
  }
  try(PreparedStatement s=c.prepareStatement("SELECT version,left_list_days,changed_by,reason_code FROM adt_ward_list_settings WHERE tenant_id=? AND facility_id=? AND command_id=?")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,command);
   try(ResultSet r=s.executeQuery()){if(r.next()){
    if((seenVersion!=null&&r.getLong(1)!=seenVersion+1)||r.getInt(2)!=days||!a.actorId().equals(r.getObject(3,UUID.class))||!reasonCode.equals(r.getString(4)))throw new Refused("command_id_reused");
    return new Outcome(true,r.getLong(1));
   }}
  }
  long inForce;
  try(PreparedStatement s=c.prepareStatement("SELECT COALESCE(max(version),0) FROM adt_ward_list_settings WHERE tenant_id=? AND facility_id=?")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
   try(ResultSet r=s.executeQuery()){r.next();inForce=r.getLong(1);}
  }
  if(seenVersion!=null&&inForce!=seenVersion)throw new Refused("stale_revision");
  long version=inForce+1;
  try(PreparedStatement s=c.prepareStatement("INSERT INTO adt_ward_list_settings(tenant_id,facility_id,version,command_id,left_list_days,reason_code,changed_by,changed_at) VALUES(?,?,?,?,?,?,?,?)")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setLong(3,version);s.setObject(4,command);
   s.setInt(5,days);s.setString(6,reasonCode);s.setObject(7,a.actorId());s.setObject(8,OffsetDateTime.ofInstant(now,ZoneOffset.UTC));s.executeUpdate();
  }
  return new Outcome(false,version);
 }
}
