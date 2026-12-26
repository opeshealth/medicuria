package org.medicuria.laboratory;

import java.sql.*;
import java.util.Objects;
import org.medicuria.events.ClinicalOutboxDispatcher;

/**
 * Laboratory events can wait in the outbox long before the alert relay first starts in a facility. At that first start, and only then, an event that a later event makes
 * redundant is closed with a trace row that names both (V185). A report keeps only its newest version per recipient. A critical alert is closed only when it was acknowledged.
 * Everything else is sent. Works in the dispatcher role, which reads the outbox and no clinical table.
 */
final class LabAlertBacklog {
 private static final System.Logger LOG=System.getLogger(LabAlertBacklog.class.getName());
 private static final String START="""
  WITH started AS (
   INSERT INTO lab_alert_relay_starts(tenant_id,facility_id)
   SELECT DISTINCT tenant_id,facility_id FROM clinical_outbox o WHERE aggregate_type IN ('lab_report','lab_critical') AND delivered_at IS NULL AND dead_lettered_at IS NULL
    AND NOT EXISTS(SELECT 1 FROM lab_alert_relay_starts s WHERE s.tenant_id=o.tenant_id AND s.facility_id=o.facility_id)
   ORDER BY 1,2 ON CONFLICT DO NOTHING RETURNING tenant_id,facility_id)
  SELECT tenant_id,facility_id FROM started""";
 private static final String TRACE="""
  INSERT INTO lab_alert_suppressions(tenant_id,facility_id,event_id,reason,superseding_event_id)
  SELECT o.tenant_id,o.facility_id,o.event_id,CASE WHEN l.event_type='lab.critical.acknowledged' THEN 'CRITICAL_ALREADY_ACKNOWLEDGED' ELSE 'REPORT_AMENDED_LATER' END,l.event_id
  FROM clinical_outbox o CROSS JOIN LATERAL (
   SELECT l.event_id,l.event_type FROM clinical_outbox l WHERE l.tenant_id=o.tenant_id AND l.facility_id=o.facility_id AND l.dead_lettered_at IS NULL
    AND ((o.event_type IN ('lab.critical.created','lab.critical.escalated') AND l.event_type='lab.critical.acknowledged' AND l.aggregate_id=o.aggregate_id)
     OR (o.event_type IN ('lab.report.released','lab.report.amended') AND l.event_type='lab.report.amended' AND l.aggregate_revision>o.aggregate_revision
      AND l.payload->>'orderId'=o.payload->>'orderId' AND l.payload->>'recipientId'=o.payload->>'recipientId'))
   ORDER BY l.aggregate_revision DESC,l.event_id LIMIT 1) l
  WHERE o.tenant_id=? AND o.facility_id=? AND o.aggregate_type IN ('lab_report','lab_critical') AND o.delivered_at IS NULL AND o.dead_lettered_at IS NULL AND o.lease_owner IS NULL""";
 private static final String CLOSE="""
  UPDATE clinical_outbox o SET delivered_at=clock_timestamp(),next_attempt_at=NULL FROM lab_alert_suppressions s
  WHERE s.tenant_id=? AND s.facility_id=? AND o.tenant_id=s.tenant_id AND o.facility_id=s.facility_id AND o.event_id=s.event_id AND o.delivered_at IS NULL AND o.dead_lettered_at IS NULL AND o.lease_owner IS NULL""";
 private final ClinicalOutboxDispatcher.Connections connections;
 LabAlertBacklog(ClinicalOutboxDispatcher.Connections connections){this.connections=Objects.requireNonNull(connections);}

 /** A second replica waits for the first on the start row and then finds nothing to do. */
 void reconcile(){
  try(Connection c=connections.open()){
   try{
    var facilities=new java.util.ArrayList<Object[]>();
    try(var s=c.prepareStatement(START)){s.setQueryTimeout(30);try(var r=s.executeQuery()){while(r.next())facilities.add(new Object[]{r.getObject(1),r.getObject(2)});}}
    for(var f:facilities){
     int traced=run(c,TRACE,f),closed=run(c,CLOSE,f);
     if(traced!=closed)throw new SQLException("every suppressed event needs its trace");
     LOG.log(System.Logger.Level.WARNING,"M11 alert relay first start in facility "+f[1]+": "+traced+" waiting events were redundant and are recorded in lab_alert_suppressions; the others are sent");
    }
    c.commit();
   }catch(SQLException|RuntimeException e){c.rollback();throw e;}
  }catch(SQLException e){throw new IllegalStateException("lab_alert_backlog_unavailable",e);}
 }
 private static int run(Connection c,String sql,Object[] facility)throws SQLException{
  try(var s=c.prepareStatement(sql)){s.setQueryTimeout(60);s.setObject(1,facility[0]);s.setObject(2,facility[1]);return s.executeUpdate();}
 }
 /** True when the doctor who asked was told that this order, or this sample of an unfinished order, is validated (LabReadyNotices): its release is then no second message. While that notice is still on
  * its way the release waits; one that M37 refused for good, or an order without one, gives false and the release is sent. */
 boolean toldReady(ClinicalOutboxDispatcher.Event e,java.util.UUID subject)throws ClinicalOutboxDispatcher.Unavailable{
  try(Connection c=connections.open();var s=c.prepareStatement("SELECT delivered_at IS NOT NULL FROM clinical_outbox WHERE tenant_id=? AND facility_id=? AND aggregate_type='lab_notice' AND aggregate_id=? AND event_type=? AND dead_lettered_at IS NULL")){
   s.setQueryTimeout(10);s.setObject(1,e.tenantId());s.setObject(2,e.facilityId());s.setObject(3,subject);s.setString(4,LabReadyNotices.READY);
   boolean found,told;
   try(var r=s.executeQuery()){found=r.next();told=found&&r.getBoolean(1);}
   c.rollback();
   if(found&&!told)throw new ClinicalOutboxDispatcher.Unavailable("LAB_NOTICE_PENDING");
   return told;
  }catch(SQLException x){throw new ClinicalOutboxDispatcher.Unavailable("LAB_NOTICE_LOOKUP");}
 }
 /** False when it cannot be read: an alert is then kept, not given up. */
 boolean acknowledged(ClinicalOutboxDispatcher.Event e){
  // The team's copy of an alert has its own id; it names the alert in its payload.
  try(Connection c=connections.open();var s=c.prepareStatement("SELECT 1 FROM clinical_outbox WHERE tenant_id=? AND facility_id=? AND aggregate_id=COALESCE((?::jsonb->>'notificationId')::uuid,?) AND event_type='lab.critical.acknowledged'")){
   s.setQueryTimeout(10);s.setObject(1,e.tenantId());s.setObject(2,e.facilityId());s.setString(3,e.payload());s.setObject(4,e.aggregateId());
   try(var r=s.executeQuery()){boolean found=r.next();c.rollback();return found;}
  }catch(SQLException x){return false;}
 }
}
