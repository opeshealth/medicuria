package org.medicuria.operations.api;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * A module's contribution to the combined approvals inbox ("Waiting for you", GET /api/v1/operations/governance/approvals-inbox).
 * Each module that owns decisions implements it inside its own package and reads only its own tables; the inbox (OPS-ROOT) sees only this
 * interface, so no module reads another module's tables. An implementation returns only items the viewer may decide now: it checks the
 * viewer's permission itself and never returns an item the viewer created, asked for or captured.
 *
 * <p>Each item is a map with at least: source (module code), kind, id, title, since (instant), decidePermission, and optionally
 * amountMinor, currency, stage, version.
 */
public interface ApprovalsSource {
 /** A moment read from the database, with its zone ("2026-12-24T10:11:12.100Z"): a time without one is read by the browser as its own local time. */
 static String moment(Object at){return at instanceof java.sql.Timestamp t?t.toInstant().toString():at==null?null:String.valueOf(at);}
 /** The module code shown on the item, for example M19. */
 String module();
 /** Items waiting for the viewer's decision, oldest first. Empty when the viewer has no deciding permission here. */
 List<Map<String,Object>> pendingFor(OperationWorkflow.Actor viewer);

 /**
  * The decisions the viewer made in [from,to) on this module's items, for the director's register of decisions: maps with source, kind,
  * id, title, decision (APPROVED, REJECTED or SIGNED), decidedAt. Read-only; empty by default for a module that keeps no decider.
  */
 default List<Map<String,Object>> decidedBy(OperationWorkflow.Actor viewer,Instant from,Instant to){return List.of();}
}
