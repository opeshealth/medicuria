package org.medicuria.nutrition;

import static org.medicuria.nutrition.Db.m;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.nutrition.domain.Domain.*;

/**
 * Who changed which hospital setting, from which value to which, when and why. Read only, and with the right that opens the settings themselves.
 * A change that a second person decides appears as asked for, then as approved (the value is in force from there) or as declined.
 */
@Service
public class SettingHistory {
 private static final String ROWS="SELECT h.change_id AS id,h.setting_key AS key,CASE WHEN EXISTS(SELECT 1 FROM medicuria_nutrition.facility_setting_proposals p WHERE p.cell_id=h.cell_id AND p.facility_id=h.facility_id "+
  "AND p.setting_key=h.setting_key AND p.status='APPROVED' AND p.base_version=h.version-1 AND p.decided_by=h.actor_id) THEN 'APPROVED' ELSE 'CHANGED' END AS step,h.version,h.previous_value,h.value,h.reason,h.actor_id,h.occurred_at "+
  "FROM medicuria_nutrition.facility_setting_history h WHERE h.cell_id=? AND h.facility_id=? "+
  "UNION ALL SELECT p.proposal_id,p.setting_key,s.step,p.base_version,(SELECT b.value FROM medicuria_nutrition.facility_setting_history b WHERE b.cell_id=p.cell_id "+
  "AND b.facility_id=p.facility_id AND b.setting_key=p.setting_key AND b.version=p.base_version),p.value,s.reason,s.actor_id,s.occurred_at "+
  "FROM medicuria_nutrition.facility_setting_proposals p CROSS JOIN LATERAL (VALUES('PROPOSED',p.reason,p.proposed_by,p.proposed_at),"+
  "('REJECTED',p.decision_note,p.decided_by,p.decided_at)) s(step,reason,actor_id,occurred_at) "+
  "WHERE p.cell_id=? AND p.facility_id=? AND (s.step='PROPOSED' OR p.status='REJECTED')";
 private final Db db;
 public SettingHistory(Db db){this.db=db;}
 /** One page, newest first, of the hospital in the session. nextOffset is null on the last page. */
 public Map<String,Object> list(Actor a,Instant from,Instant to,UUID staff,int offset,int limit){
  if(!a.grants().contains(Perm.SETTINGS_MANAGE))a.require(Perm.WORKLIST_READ);
  if(offset<0||offset>100000||limit<1||limit>200||from!=null&&to!=null&&!from.isBefore(to))throw new Violation("invalid_range");
  Timestamp since=from==null?null:Timestamp.from(from),until=to==null?null:Timestamp.from(to);
  return db.scoped(a,()->{
   var rows=db.rows("SELECT * FROM ("+ROWS+") x WHERE (?::timestamptz IS NULL OR occurred_at>=?::timestamptz) AND (?::timestamptz IS NULL OR occurred_at<?::timestamptz) "+
    "AND (?::uuid IS NULL OR actor_id=?::uuid) ORDER BY occurred_at DESC,id DESC,step LIMIT ? OFFSET ?",
    a.cell(),a.facility(),a.cell(),a.facility(),since,since,until,until,staff,staff,limit+1,offset);
   boolean more=rows.size()>limit;
   return m("items",more?rows.subList(0,limit):rows,"nextOffset",more?offset+limit:null);
  });
 }
}
