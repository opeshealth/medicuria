package org.medicuria.consent;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * The patient's portal CARE_TEAM_READ choice (V1140), received from the portal outbox relay as an m18.consent_choice event, and the chart
 * openings made while it is withdrawn. Implied consent for treatment is the standard: an unset choice means allowed; only an explicit
 * withdrawal restricts, and treatment is never blocked: the chart still opens, the opening is flagged and recorded (append-only audit).
 * Each call runs in its own scoped transaction (tenant, facility and actor bound by ScopedDbTransaction; FORCE row-level security).
 */
public final class PortalCareTeamChoices {
 @FunctionalInterface public interface Connections { Connection open(TrustedAccessContext actor) throws SQLException; }
 public enum Outcome { RECORDED, DUPLICATE }
 private final Connections connections;
 public PortalCareTeamChoices(Connections connections){this.connections=Objects.requireNonNull(connections);}

 /** Records one choice; a redelivered event (same id) changes nothing. */
 public Outcome record(TrustedAccessContext receiver,UUID eventId,UUID patient,boolean given,Instant chosenAt){
  if(receiver==null||eventId==null||patient==null||chosenAt==null)throw new IllegalArgumentException("invalid_request");
  try(Connection c=connections.open(receiver)){
   try(PreparedStatement s=c.prepareStatement("INSERT INTO portal_care_team_choices(tenant_id,facility_id,event_id,patient_id,given,chosen_at,received_by) "+
     "VALUES(?,?,?,?,?,?,?) ON CONFLICT DO NOTHING")){
    s.setQueryTimeout(10);s.setObject(1,receiver.tenantId());s.setObject(2,receiver.facilityId());s.setObject(3,eventId);s.setObject(4,patient);
    s.setBoolean(5,given);s.setTimestamp(6,Timestamp.from(chosenAt));s.setObject(7,receiver.actorId());
    int n=s.executeUpdate();c.commit();return n==1?Outcome.RECORDED:Outcome.DUPLICATE;
   }catch(SQLException|RuntimeException e){c.rollback();throw e;}
  }catch(SQLException e){throw new IllegalStateException("portal_choice_unavailable",e);}
 }

 /**
  * Called when the care team opens the chart. Returns false when the patient has made no choice or last gave it. When the newest choice is a
  * withdrawal, records who opened which encounter (in the same transaction as the read of the choice) and returns true; the chart is not refused.
  */
 public boolean openedAgainstChoice(TrustedAccessContext opener,UUID patient,UUID encounter){
  if(opener==null||patient==null||encounter==null)throw new IllegalArgumentException("invalid_request");
  try(Connection c=connections.open(opener)){
   try{
    UUID withdrawal=null;
    try(PreparedStatement s=c.prepareStatement("SELECT event_id,given FROM portal_care_team_choices WHERE tenant_id=? AND facility_id=? AND patient_id=? "+
      "ORDER BY chosen_at DESC,event_id DESC LIMIT 1")){
     s.setQueryTimeout(10);s.setObject(1,opener.tenantId());s.setObject(2,opener.facilityId());s.setObject(3,patient);
     try(ResultSet r=s.executeQuery()){if(r.next()&&!r.getBoolean(2))withdrawal=r.getObject(1,UUID.class);}
    }
    if(withdrawal==null){c.commit();return false;}
    try(PreparedStatement s=c.prepareStatement("INSERT INTO chart_openings_against_portal_choice(tenant_id,facility_id,opening_id,patient_id,encounter_id,opened_by,choice_event_id) "+
      "VALUES(?,?,?,?,?,?,?)")){
     s.setQueryTimeout(10);s.setObject(1,opener.tenantId());s.setObject(2,opener.facilityId());s.setObject(3,UUID.randomUUID());s.setObject(4,patient);
     s.setObject(5,encounter);s.setObject(6,opener.actorId());s.setObject(7,withdrawal);s.executeUpdate();
    }
    c.commit();return true;
   }catch(SQLException|RuntimeException e){c.rollback();throw e;}
  }catch(SQLException e){throw new IllegalStateException("portal_choice_unavailable",e);}
 }
}
