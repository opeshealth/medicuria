package org.medicuria.scheduling;
/**
 * Allow-listed SQL identifiers; never interpolate untrusted resource identifiers.
 * Reference code: nothing in the running service calls it. Appointments are served by the scheduling service (M02).
 */
public final class AppointmentSqlIdentifier {
 private AppointmentSqlIdentifier(){}
 public static String require(String value){
  if(value==null||!value.matches("[a-z][a-z0-9_]{0,62}"))throw new IllegalArgumentException("invalid SQL identifier");
  if(value.equals("public")||value.equals("pg_catalog")||value.equals("information_schema"))throw new IllegalArgumentException("reserved schema");
  return value;
 }
}
