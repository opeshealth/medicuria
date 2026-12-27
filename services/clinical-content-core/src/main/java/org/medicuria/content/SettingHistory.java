package org.medicuria.content;

import static org.medicuria.content.Db.m;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.content.domain.Domain.*;

/**
 * Who changed which hospital setting, from which value to which, when and why. Read only, and with the right that opens the settings themselves.
 * These settings are saved together and the table keeps no reason, so each value that differs from the save before is one row and its reason is empty.
 */
@Service
public class SettingHistory {
 private static final String ROWS="SELECT md5(g.cell_id::text||g.facility_id::text||g.revision||v.key)::uuid AS id,v.key,'CHANGED' AS step,g.revision AS version,v.previous_value,v.value,NULL::text AS reason,"+
  "g.actor_id,g.changed_at AS occurred_at FROM (SELECT s.*,lag(competency_max_days) OVER w AS competency_before,lag(approval_max_days) OVER w AS approval_before,"+
  "lag(rule_package_approval) OVER w AS package_before,lag(governance_decider) OVER w AS decider_before FROM medicuria_content.governance_settings s "+
  "WHERE s.cell_id=? AND s.facility_id=? WINDOW w AS (ORDER BY s.revision)) g CROSS JOIN LATERAL (VALUES"+
  "('m30.governance.competencyMaxDays',to_jsonb(g.competency_before),to_jsonb(g.competency_max_days),to_jsonb(1096)),"+
  "('m30.governance.approvalMaxDays',to_jsonb(g.approval_before),to_jsonb(g.approval_max_days),to_jsonb(366)),"+
  "('m30.rulePackageApproval',to_jsonb(g.package_before::text),to_jsonb(g.rule_package_approval::text),to_jsonb('THREE_JOBS'::text)),"+
  "('m30.governance.decider',to_jsonb(g.decider_before::text),to_jsonb(g.governance_decider::text),to_jsonb('MEDICAL_DIRECTOR'::text))"+
  ") v(key,previous_value,value,standard) WHERE v.value IS DISTINCT FROM COALESCE(v.previous_value,v.standard)";
 private final Db db;
 public SettingHistory(Db db){this.db=db;}
 /** One page, newest first, of the hospital in the session. nextOffset is null on the last page. */
 public Map<String,Object> list(Actor a,Instant from,Instant to,UUID staff,int offset,int limit){
  if(!a.grants().contains(Perm.GOV_READ))a.require(Perm.GOV_SETTINGS);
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
