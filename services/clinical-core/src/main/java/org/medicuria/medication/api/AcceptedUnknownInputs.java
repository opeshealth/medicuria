package org.medicuria.medication.api;

import java.sql.*;
import java.util.*;

/**
 * The safety information the prescriber said could not be known when signing an order (V1217). The pharmacy release and the bedside check read it, so
 * the prescriber's answer is given once and nobody downstream is stopped for the same missing information. Anything the prescriber did not name still
 * stops them. Read on the caller's scoped connection (row-level security applies). Read only.
 */
public final class AcceptedUnknownInputs {
 private AcceptedUnknownInputs(){}
 /** From the latest signing of the order; empty when nothing was missing or the order was never signed. */
 public static Set<String> forOrder(Connection c,UUID tenant,UUID order) throws SQLException {
  try(PreparedStatement p=c.prepareStatement("SELECT accepted_unknown_inputs FROM medication_safety_assessments WHERE tenant_id=? AND order_id=? AND kind='AUTHORIZE' ORDER BY order_version DESC LIMIT 1")){
   p.setQueryTimeout(5);p.setObject(1,tenant);p.setObject(2,order);
   try(ResultSet r=p.executeQuery()){return r.next()?Set.of((String[])r.getArray(1).getArray()):Set.of();}
  }
 }
 /** True when every missing or outdated input was named by the prescriber of this order. */
 public static boolean covers(Connection c,UUID tenant,UUID order,List<String> missing,List<String> stale) throws SQLException {
  Set<String> accepted=forOrder(c,tenant,order);
  return !accepted.isEmpty()&&accepted.containsAll(missing)&&accepted.containsAll(stale);
 }
}
