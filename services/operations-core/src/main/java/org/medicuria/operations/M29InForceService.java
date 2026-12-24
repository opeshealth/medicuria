package org.medicuria.operations;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * M29 effective-dating read: which publication is in force at time T.
 * A publication is in force on [effective_at, ends_at). ends_at is the successor's effective_at
 * when it was superseded atomically by a later publication that actually started, otherwise the
 * moment it was withdrawn. If several rows cover T (a rollback re-activating an older version),
 * the most recently published one wins. Read-only, keyset-paginated by config_key, RLS scoped.
 */
@Service
public final class M29InForceService {
 public record Page(String at,List<Map<String,Object>> publications,String nextAfterKey){}
 private final OperationsStore store;
 private final JdbcTemplate jdbc;
 public M29InForceService(OperationsStore store,JdbcTemplate jdbc){this.store=store;this.jdbc=jdbc;}

 private static final String SQL=
  "SELECT DISTINCT ON (p.config_key) p.publication_id,p.item_id,p.config_key,p.schema_version,p.item_version,"+
  "p.content_digest,p.effective_at,p.ends_at,p.change_impact,p.publication_kind,p.rollback_of,"+
  "p.published_at,p.superseded_at,p.superseded_by FROM ("+
  " SELECT f.*, CASE WHEN f.superseded_at IS NULL THEN NULL "+
  "  WHEN s.publication_id IS NULL THEN f.superseded_at "+
  "  WHEN s.superseded_by IS NULL AND s.superseded_at IS NOT NULL AND s.superseded_at<=s.effective_at THEN s.superseded_at "+
  "  ELSE s.effective_at END AS ends_at "+
  " FROM medicuria_operations.facility_publications f "+
  " LEFT JOIN medicuria_operations.facility_publications s ON s.publication_id=f.superseded_by "+
  " WHERE f.cell_id=? AND f.facility_id=?) p "+
  "WHERE p.effective_at<=? AND (p.ends_at IS NULL OR p.ends_at>?) "+
  "AND (?::text IS NULL OR p.config_key=?) AND (?::text IS NULL OR p.config_key>?) "+
  "ORDER BY p.config_key,p.published_at DESC,p.publication_id DESC";

 /** The publications in force at a moment (now when none is given), one page at a time by key. Needs m29:read. */
 public Page inForce(OperationWorkflow.Actor actor,String at,String key,String afterKey,int limit){
  actor.require("m29:read");
  if(limit<1||limit>100)throw new WorkflowViolation("invalid_limit");
  Instant when;
  try{when=at==null||at.isBlank()?Instant.now():Instant.parse(at);}
  catch(DateTimeParseException e){throw new WorkflowViolation("invalid_effective_at");}
  if(key!=null&&key.length()>160||afterKey!=null&&afterKey.length()>160)throw new WorkflowViolation("invalid_cursor");
  Timestamp t=Timestamp.from(when);
  return store.scoped(actor,()->{
   var rows=jdbc.queryForList("SELECT * FROM ("+SQL+") q ORDER BY config_key LIMIT ?",
    actor.cell(),actor.facility(),t,t,key,key,afterKey,afterKey,limit+1);
   String next=null;
   if(rows.size()>limit){rows=new ArrayList<>(rows.subList(0,limit));next=(String)rows.getLast().get("config_key");}
   return new Page(when.toString(),List.copyOf(rows),next);
  });
 }
}
