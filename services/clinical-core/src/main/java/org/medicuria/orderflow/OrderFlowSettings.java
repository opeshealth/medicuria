package org.medicuria.orderflow;

import java.sql.*;

/**
 * Hospital order-flow settings (V498): how a doctor's order reaches the receiving department. Without a row both are on, because the
 * owner's rule (2026-12-10) is that an order reaches the department straight from the doctor and extra hand-offs are a hospital's choice.
 * Row level security limits the read to the facility of this connection.
 */
public record OrderFlowSettings(long version,boolean labAutoAccept,boolean imagingWalkIn){
 public static final OrderFlowSettings DEFAULT=new OrderFlowSettings(0,true,true);
 public static OrderFlowSettings current(Connection c) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT version,lab_auto_accept,imaging_walk_in FROM clinical_order_flow_settings ORDER BY version DESC LIMIT 1")){
   s.setQueryTimeout(5);
   try(ResultSet r=s.executeQuery()){return r.next()?new OrderFlowSettings(r.getLong(1),r.getBoolean(2),r.getBoolean(3)):DEFAULT;}
  }
 }
}
