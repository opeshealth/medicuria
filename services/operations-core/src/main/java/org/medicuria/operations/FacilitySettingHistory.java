package org.medicuria.operations;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * Who changed which hospital setting, from which value to which, when and why, for the modules of {@link FacilitySettings}. Read only.
 * A change that a second person decides appears as asked for, then as approved (the value is in force from there) or as declined.
 */
@Service
public final class FacilitySettingHistory {
 private static final String ROWS="SELECT h.change_id AS id,h.module_id AS module,h.setting_key AS key,CASE WHEN EXISTS(SELECT 1 FROM medicuria_operations.facility_setting_proposals p "+
  "WHERE p.cell_id=h.cell_id AND p.facility_id=h.facility_id AND p.module_id=h.module_id AND p.setting_key=h.setting_key AND p.status='APPROVED' AND p.base_version=h.version-1 "+
  "AND p.decided_by=h.actor_id) THEN 'APPROVED' ELSE 'CHANGED' END AS step,h.version,h.previous_value,h.value,h.reason,h.actor_id,h.occurred_at "+
  "FROM medicuria_operations.facility_setting_history h WHERE h.cell_id=? AND h.facility_id=? AND h.module_id=ANY(string_to_array(?,',')) "+
  "UNION ALL SELECT p.proposal_id,p.module_id,p.setting_key,s.step,p.base_version,(SELECT b.value FROM medicuria_operations.facility_setting_history b WHERE b.cell_id=p.cell_id "+
  "AND b.facility_id=p.facility_id AND b.module_id=p.module_id AND b.setting_key=p.setting_key AND b.version=p.base_version),p.value,s.reason,s.actor_id,s.occurred_at "+
  "FROM medicuria_operations.facility_setting_proposals p CROSS JOIN LATERAL (VALUES('PROPOSED',p.reason,p.proposed_by,p.proposed_at),"+
  "('REJECTED',p.decision_note,p.decided_by,p.decided_at)) s(step,reason,actor_id,occurred_at) "+
  "WHERE p.cell_id=? AND p.facility_id=? AND p.module_id=ANY(string_to_array(?,',')) AND (s.step='PROPOSED' OR p.status='REJECTED')";
 private final OperationsStore store;private final JdbcTemplate jdbc;private final JsonMapper json;
 public FacilitySettingHistory(OperationsStore store,JdbcTemplate jdbc,JsonMapper json){this.store=store;this.jdbc=jdbc;this.json=json;}
 private Object decode(String text){return text==null?null:json.readValue(text,Object.class);}
 /** The modules whose settings these rights open, in the order of the settings. The same rule as reading the settings themselves. */
 static List<String> readable(Set<String> rights){
  return FacilitySettings.SPECS.keySet().stream().filter(module->FacilitySettings.mayEdit(rights,module)||rights.contains(FacilitySettings.readPermission(module))).toList();
 }
 /** One page, newest first, of the hospital in the session. The caller has checked the right to every module named; the answer names them too. */
 Map<String,Object> list(OperationWorkflow.Actor a,List<String> modules,Instant from,Instant to,UUID staff,int offset,int limit){
  if(offset<0||offset>100000||limit<1||limit>200||from!=null&&to!=null&&!from.isBefore(to))throw new WorkflowViolation("invalid_range");
  Timestamp since=from==null?null:Timestamp.from(from),until=to==null?null:Timestamp.from(to);String wanted=String.join(",",modules);
  return store.scoped(a,()->{
   List<Map<String,Object>> rows=jdbc.query("SELECT x.id,x.key,x.module,x.step,x.version,x.previous_value::text AS previous_value,x.value::text AS value,x.reason,x.actor_id,x.occurred_at FROM ("+ROWS+") x "+
    "WHERE (?::timestamptz IS NULL OR x.occurred_at>=?::timestamptz) AND (?::timestamptz IS NULL OR x.occurred_at<?::timestamptz) AND (?::uuid IS NULL OR x.actor_id=?::uuid) "+
    "ORDER BY x.occurred_at DESC,x.id DESC,x.step LIMIT ? OFFSET ?",(r,n)->{
    Map<String,Object> row=new LinkedHashMap<>();
    row.put("id",r.getString("id"));row.put("module",r.getString("module"));row.put("key",r.getString("key"));row.put("step",r.getString("step"));
    row.put("version",r.getObject("version"));row.put("previousValue",decode(r.getString("previous_value")));row.put("value",decode(r.getString("value")));
    row.put("reason",r.getString("reason"));row.put("actorId",r.getString("actor_id"));row.put("occurredAt",r.getTimestamp("occurred_at").toInstant().toString());
    return row;
   },a.cell(),a.facility(),wanted,a.cell(),a.facility(),wanted,since,since,until,until,staff,staff,limit+1,offset);
   boolean more=rows.size()>limit;
   Map<String,Object> page=new LinkedHashMap<>();
   page.put("modules",modules);page.put("items",more?rows.subList(0,limit):rows);page.put("nextOffset",more?offset+limit:null);
   return page;
  });
 }
}
