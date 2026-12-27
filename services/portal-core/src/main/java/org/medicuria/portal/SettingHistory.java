package org.medicuria.portal;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;
import static org.medicuria.portal.Rules.*;

/**
 * Who changed which hospital setting, from which value to which, when and why. Read only, and with the right that opens the settings themselves.
 * Each change appears as asked for, then as approved (the value is in force from there) or as declined. No value before means the one set at installation.
 */
@Component
public class SettingHistory{
 private static final String ROWS="SELECT c.id,c.setting_key AS key,s.step,c.version,(SELECT b.value_json FROM medicuria_portal.setting_changes b WHERE b.cell_id=c.cell_id AND b.facility_id=c.facility_id "+
  "AND b.setting_key=c.setting_key AND b.status='APPLIED' AND b.decided_at<s.occurred_at AND b.id<>c.id ORDER BY b.decided_at DESC,b.id LIMIT 1) AS previous_value,c.value_json AS value,"+
  "s.reason,s.actor_id,s.occurred_at FROM medicuria_portal.setting_changes c CROSS JOIN LATERAL (VALUES('PROPOSED',c.reason,c.requested_by,c.created_at),"+
  "('APPROVED',c.reason,c.decided_by,c.decided_at),('REJECTED',c.decision_reason,c.decided_by,c.decided_at)) s(step,reason,actor_id,occurred_at) "+
  "WHERE c.cell_id=? AND c.facility_id=? AND (s.step='PROPOSED' OR s.step='APPROVED' AND c.status='APPLIED' OR s.step='REJECTED' AND c.status='REJECTED')";
 private final PortalStore store;private final JdbcTemplate jdbc;private final JsonMapper json;
 public SettingHistory(PortalStore store,JdbcTemplate jdbc,JsonMapper json){this.store=store;this.jdbc=jdbc;this.json=json;}
 private Object decode(String text){return text==null?null:json.readValue(text,Object.class);}
 /** One page, newest first, of the hospital in the session. nextOffset is null on the last page. */
 public Map<String,Object> list(Actor a,Instant from,Instant to,UUID staff,int offset,int limit){
  a.require("m18:portal_settings");
  if(offset<0||offset>100000||limit<1||limit>200||from!=null&&to!=null&&!from.isBefore(to))throw new Problem("invalid_range");
  Timestamp since=from==null?null:Timestamp.from(from),until=to==null?null:Timestamp.from(to);
  return store.scoped(a,()->{
   List<Map<String,Object>> rows=jdbc.query("SELECT x.id,x.key,x.step,x.version,x.previous_value::text AS previous_value,x.value::text AS value,x.reason,x.actor_id,x.occurred_at FROM ("+ROWS+") x "+
    "WHERE (?::timestamptz IS NULL OR x.occurred_at>=?::timestamptz) AND (?::timestamptz IS NULL OR x.occurred_at<?::timestamptz) AND (?::uuid IS NULL OR x.actor_id=?::uuid) "+
    "ORDER BY x.occurred_at DESC,x.id DESC,x.step LIMIT ? OFFSET ?",(r,n)->{
    Map<String,Object> row=new LinkedHashMap<>();
    row.put("id",r.getString("id"));row.put("key",r.getString("key"));row.put("step",r.getString("step"));
    row.put("version",r.getObject("version"));row.put("previousValue",decode(r.getString("previous_value")));row.put("value",decode(r.getString("value")));
    row.put("reason",r.getString("reason"));row.put("actorId",r.getString("actor_id"));row.put("occurredAt",r.getTimestamp("occurred_at").toInstant().toString());
    return row;
   },a.cell(),a.facility(),since,since,until,until,staff,staff,limit+1,offset);
   boolean more=rows.size()>limit;
   Map<String,Object> page=new LinkedHashMap<>();page.put("items",more?rows.subList(0,limit):rows);page.put("nextOffset",more?offset+limit:null);
   return page;
  });
 }
}
