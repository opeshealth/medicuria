package org.medicuria.operations;

import org.springframework.jdbc.core.JdbcTemplate;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * One-minute fixed windows held in PostgreSQL (V151), so every dispatcher instance draws on the same count and a restart keeps it.
 * The facility and recipient limits apply within one cell and facility. The provider limit is the account ceiling shared by all facilities (V191);
 * a facility with an allocation is also held to that allocation. Window time is the database clock, never an instance clock.
 * Routine messages stop short of each ceiling; the last share is kept for escalations. Escalations never exceed the ceiling itself.
 */
public final class NotificationRateLimiter {
 private final OperationsStore store;private final JdbcTemplate jdbc;private final int escalationReservePercent;
 public NotificationRateLimiter(OperationsStore store,JdbcTemplate jdbc,int escalationReservePercent){
  if(escalationReservePercent<0||escalationReservePercent>50)throw new IllegalStateException("notify_escalation_reserve_invalid");
  this.store=store;this.jdbc=jdbc;this.escalationReservePercent=escalationReservePercent;
 }
 /** Share of the ceiling open to routine messages; never below one, so a small limit still delivers routine traffic. */
 static int routineCeiling(int perMinute,int reservePercent){
  return perMinute<1?perMinute:Math.max(1,perMinute-(int)Math.ceil(perMinute*(long)reservePercent/100.0));
 }
 /** All three limits are taken together and committed before the send, or none is. A lost send can only under-use a window. */
 boolean tryAcquire(OperationWorkflow.Actor a,boolean escalation,String provider,int providerPerMinute,int facilityPerMinute,
                    String recipientSha256,int recipientPerMinute){
  try{
   // Same key order in every instance, so two dispatchers cannot deadlock.
   return store.scoped(a,()->{
    Limits l=limits(a,facilityPerMinute,recipientPerMinute);
    take(a,"facility",l.facilityPerMinute(),l.reservePercent(),escalation);
    Integer own=allocation(a,provider);
    take(a,"provider:"+provider,own==null?providerPerMinute:Math.min(own,providerPerMinute),l.reservePercent(),escalation);
    take(a,"recipient:"+recipientSha256,l.recipientPerMinute(),l.reservePercent(),escalation);
    // The account row is shared by all facilities, so it is locked last and for the shortest time.
    if(!Boolean.TRUE.equals(jdbc.queryForObject("SELECT medicuria_operations.take_notification_provider_permit(?,?,?,?)",Boolean.class,
      provider,providerPerMinute,Math.max(escalationReservePercent,l.reservePercent()),escalation)))throw new WorkflowViolation("rate_limited");
    return Boolean.TRUE;
   });
  }catch(WorkflowViolation e){
   if("rate_limited".equals(e.getMessage()))return false; // rolled back: nothing was consumed
   throw e;
  }
 }
 private Integer allocation(OperationWorkflow.Actor a,String provider){
  var r=jdbc.queryForList("SELECT per_minute FROM medicuria_operations.notification_provider_allocations WHERE cell_id=? AND facility_id=? AND provider=?",
   Integer.class,a.cell(),a.facility(),provider);
  return r.isEmpty()?null:r.getFirst();
 }
 /** The facility's own limits (V193), read for every message. One facility cannot lower the share that the account keeps for urgent messages of all facilities. */
 public record Limits(int facilityPerMinute,int recipientPerMinute,int reservePercent,java.util.List<String> routineSeverities,long revision){}
 Limits limits(OperationWorkflow.Actor a,int facilityDefault,int recipientDefault){
  var r=jdbc.query("SELECT facility_per_minute,recipient_per_minute,reserve_percent,routine_severities,revision FROM medicuria_operations.notification_limit_settings "+
   "WHERE cell_id=? AND facility_id=? ORDER BY revision DESC LIMIT 1",(x,n)->new Limits(x.getInt(1),x.getInt(2),x.getInt(3),
   java.util.List.of((String[])x.getArray(4).getArray()),x.getLong(5)),a.cell(),a.facility());
  return r.isEmpty()?new Limits(facilityDefault,recipientDefault,escalationReservePercent,java.util.List.of("LOW","MEDIUM","ROUTINE"),0):r.getFirst();
 }
 private void take(OperationWorkflow.Actor a,String key,int perMinute,int reservePercent,boolean escalation){
  int ceiling=escalation?perMinute:routineCeiling(perMinute,reservePercent);
  // The row lock serialises instances. An instance that waited across a minute boundary counts against the newer window, never an older one.
  if(ceiling<1||jdbc.update("INSERT INTO medicuria_operations.notification_rate_windows AS w(cell_id,facility_id,limit_key,window_start,used) "+
    "VALUES(?,?,?,date_trunc('minute',clock_timestamp()),1) ON CONFLICT(cell_id,facility_id,limit_key) DO UPDATE SET "+
    "used=CASE WHEN w.window_start<EXCLUDED.window_start THEN 1 ELSE w.used+1 END,window_start=GREATEST(w.window_start,EXCLUDED.window_start) "+
    "WHERE w.window_start<EXCLUDED.window_start OR w.used<?",a.cell(),a.facility(),key,ceiling)!=1)
   throw new WorkflowViolation("rate_limited");
 }
}
