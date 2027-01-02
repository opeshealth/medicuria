package org.medicuria.registration.api;

import java.sql.Array;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.medicuria.security.FacilityPatients;

/**
 * "Only the patients in the caller's care scope", for a query over many patients. A list is sent as it is. The scope of a whole facility is asked of
 * the registry inside the query: the same rows, under the same row-level security and the tenant and facility bound to the connection, without
 * sending every patient id. A connection without a bound scope finds nobody.
 */
public final class PatientScopeSql {
 private PatientScopeSql(){}
 private static final Pattern COLUMN=Pattern.compile("[a-z_][a-z0-9_]*\\.[a-z_][a-z0-9_]*");
 /**
  * The condition, with one bind: {@link #listed}. The column must name its table: a bare patient_id inside the registry query would mean the
  * registry's own column and let every row through.
  */
 public static String permitted(String column,Set<UUID> patients){
  if(!COLUMN.matcher(column).matches()||column.startsWith("scope_registry."))throw new IllegalArgumentException("column must name its table");
  if(!(patients instanceof FacilityPatients))return column+"=ANY(?)";
  return "("+column+"=ANY(?) OR EXISTS (SELECT 1 FROM patient_master_index scope_registry WHERE scope_registry.tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid "
   +"AND scope_registry.home_facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND scope_registry.patient_id="+column+"))";
 }
 /** The patients that must be sent with {@link #permitted}: the whole list, or for a facility those the registry does not hold. */
 public static Array listed(Connection c,Set<UUID> patients)throws SQLException{
  return c.createArrayOf("uuid",(patients instanceof FacilityPatients f?f.named():patients).toArray());
 }
}
