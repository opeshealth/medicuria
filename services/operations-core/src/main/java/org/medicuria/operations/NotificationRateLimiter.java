package org.medicuria.operations;

import org.springframework.jdbc.core.JdbcTemplate;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * One-minute fixed windows held in PostgreSQL (V151), so every dispatcher instance draws on the same count and a restart keeps it.
 * Every limit applies within one cell and facility. Window time is the database clock, never an instance clock.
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
    take(a,"facility",facilityPerMinute,escalation);
    take(a,"provider:"+provider,providerPerMinute,escalation);
    take(a,"recipient:"+recipientSha256,recipientPerMinute,escalation);
    return Boolean.TRUE;
   });
  }catch(WorkflowViolation e){
   if("rate_limited".equals(e.getMessage()))return false; // rolled back: nothing was consumed
   throw e;
  }
 }
 private void take(OperationWorkflow.Actor a,String key,int perMinute,boolean escalation){
  int ceiling=escalation?perMinute:routineCeiling(perMinute,escalationReservePercent);
  // The row lock serialises instances. An instance that waited across a minute boundary counts against the newer window, never an older one.
  if(ceiling<1||jdbc.update("INSERT INTO medicuria_operations.notification_rate_windows AS w(cell_id,facility_id,limit_key,window_start,used) "+
    "VALUES(?,?,?,date_trunc('minute',clock_timestamp()),1) ON CONFLICT(cell_id,facility_id,limit_key) DO UPDATE SET "+
    "used=CASE WHEN w.window_start<EXCLUDED.window_start THEN 1 ELSE w.used+1 END,window_start=GREATEST(w.window_start,EXCLUDED.window_start) "+
    "WHERE w.window_start<EXCLUDED.window_start OR w.used<?",a.cell(),a.facility(),key,ceiling)!=1)
   throw new WorkflowViolation("rate_limited");
 }
}
