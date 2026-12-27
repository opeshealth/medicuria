package org.medicuria.analytics;

import static org.medicuria.analytics.Db.m;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.analytics.domain.Domain.*;

/**
 * Who changed which hospital setting, from which value to which, when and why. Read only, and with the right that opens the settings themselves.
 * A row holds the value before it; an empty one means that the standard value was in force.
 */
@Service
public class SettingHistory {
 private static final String ROWS="SELECT h.change_id AS id,h.setting_key AS key,'CHANGED' AS step,h.version,h.previous_value,h.value,h.reason,h.actor_id,h.occurred_at "+
  "FROM medicuria_analytics.facility_setting_history h WHERE h.cell_id=? AND h.facility_id=?";
 private final Db db;
 public SettingHistory(Db db){this.db=db;}
 /** One page, newest first, of the hospital in the session. nextOffset is null on the last page. */
 public Map<String,Object> list(Actor a,Instant from,Instant to,UUID staff,int offset,int limit){
  if(!a.has(Perm.REPORT_READ)&&!a.has(Perm.STAT_READ))throw new Violation("permission_denied");
  if(offset<0||offset>100000||limit<1||limit>200||from!=null&&to!=null&&!from.isBefore(to))throw new Violation("invalid_range");
  Timestamp since=from==null?null:Timestamp.from(from),until=to==null?null:Timestamp.from(to);
  return db.scoped(a,()->{
   var rows=db.rows("SELECT * FROM ("+ROWS+") x WHERE (?::timestamptz IS NULL OR occurred_at>=?::timestamptz) AND (?::timestamptz IS NULL OR occurred_at<?::timestamptz) "+
    "AND (?::uuid IS NULL OR actor_id=?::uuid) ORDER BY occurred_at DESC,id DESC,step LIMIT ? OFFSET ?",
    a.cell(),a.facility(),since,since,until,until,staff,staff,limit+1,offset);
   boolean more=rows.size()>limit;
   return m("items",more?rows.subList(0,limit):rows,"nextOffset",more?offset+limit:null);
  });
 }
}
