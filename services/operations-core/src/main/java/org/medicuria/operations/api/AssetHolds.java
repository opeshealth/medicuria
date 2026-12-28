package org.medicuria.operations.api;

import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * What the maintenance register (M23) says about equipment, for the department that uses the machine: which records exist and which of them maintenance
 * holds now. Only the name and the kind of hold leave the register, never the notice, the reason or a person. Call it inside OperationsStore.scoped: the
 * row-level security of the caller's transaction keeps it to one facility.
 */
public final class AssetHolds {
 private AssetHolds(){}
 /** The kind of the active hold of each held asset; a safety recall is named before another hold. An asset without an active hold is absent. */
 public static Map<UUID,String> held(JdbcTemplate jdbc,UUID cell,UUID facility){
  Map<UUID,String> out=new HashMap<>();
  jdbc.query("SELECT DISTINCT ON (asset_ref) asset_ref,kind FROM medicuria_operations.pm_safety_holds WHERE cell_id=? AND facility_id=? AND released_at IS NULL "+
   "ORDER BY asset_ref,(kind='SAFETY_RECALL') DESC",(org.springframework.jdbc.core.RowCallbackHandler)rs->out.put(rs.getObject("asset_ref",UUID.class),rs.getString("kind")),cell,facility);
  return out;
 }
 /** The equipment records still in use, by name: assetRef and title. */
 public static List<Map<String,Object>> records(JdbcTemplate jdbc,UUID cell,UUID facility){
  return jdbc.queryForList("SELECT id::text AS \"assetRef\",fields->>'title' AS title FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? "+
   "AND module_id='M23' AND record_type='ASSET' AND status<>'RETIRED' ORDER BY fields->>'title',id",cell,facility);
 }
 /** Whether this is an equipment record of the facility that is still in use. */
 public static boolean exists(JdbcTemplate jdbc,UUID cell,UUID facility,UUID asset){
  Long n=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND id=? AND module_id='M23' AND record_type='ASSET' AND status<>'RETIRED'",
   Long.class,cell,facility,asset);
  return n!=null&&n==1;
 }
}
