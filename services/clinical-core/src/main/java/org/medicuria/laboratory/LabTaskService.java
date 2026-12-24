package org.medicuria.laboratory;

import static org.medicuria.laboratory.LabKernel.*;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * The laboratory's own task list (drawing 6, Team and tasks; tables of V1178). The supervisor writes a task and gives it to a person or to nobody yet, and may
 * give it to somebody else; only the person it is given to starts and finishes it. What a task asks is never edited, and every step is an append-only event
 * written with its audit row and outbox event in the same transaction. A task never names a patient: work on a sample stays on the bench worklist.
 */
public final class LabTaskService {
 static final Set<String> KINDS = Set.of("BENCH", "SAMPLES", "QUALITY_CONTROL", "EQUIPMENT", "STOCK", "OTHER");
 private static final Set<String> PRIORITIES = Set.of("ROUTINE", "URGENT", "ASAP", "STAT");
 private static final int ROWS = 500;
 private final LabKernel k;

 public LabTaskService(LabKernel k) { this.k = Objects.requireNonNull(k); }

 private static void event(Connection c, TrustedAccessContext a, UUID command, UUID task, int version, String status, UUID assignee, Instant due, Instant now) throws SQLException {
  exec(c, "INSERT INTO lab_task_events (tenant_id,facility_id,event_id,command_id,task_id,task_version,status,assigned_to,due_at,performed_by,performed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
   a.tenantId(), a.facilityId(), UUID.randomUUID(), command, task, version, status, assignee, due, a.actorId(), now);
 }

 /** Creates a task of the laboratory. Needs lab:config_propose. Task, first event, outbox and audit are one transaction. */
 public Result create(TrustedAccessContext a, UUID command, String what, String kind, String priority, String note, Instant due, UUID assignee, Instant now) {
  String ref = k.guard(a, "lab:config_propose");
  if (what == null || what.isBlank() || what.strip().length() > 200 || !KINDS.contains(String.valueOf(kind)) || !PRIORITIES.contains(String.valueOf(priority))
   || (note != null && (note.isBlank() || note.strip().length() > 300))) throw new Refused("invalid_task");
  String d = digest("lab.task.create", what, kind, priority, String.valueOf(note), String.valueOf(due), String.valueOf(assignee));
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.task.create", d);
   if (done != null) return new Result(done, true);
   UUID id = UUID.randomUUID();
   String status = assignee == null ? "NOT_ASSIGNED" : "ASSIGNED";
   exec(c, "INSERT INTO lab_tasks (tenant_id,facility_id,task_id,command_id,what,task_kind,priority,note,due_at,assigned_to,status,version,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,1,?,?)",
    a.tenantId(), a.facilityId(), id, command, what.strip(), kind, priority, note == null ? null : note.strip(), due, assignee, status, a.actorId(), now);
   event(c, a, command, id, 1, status, assignee, due, now);
   k.outbox(c, a, "lab_task", id, 1, "lab.task.created", command, Map.of("taskId", id.toString(), "taskKind", kind));
   k.audit(c, a, ref, command, "lab.task.create", "lab_task", id, id, d);
   return new Result(id, false);
  });
 }

 private record Row(String status, int version, UUID assignee, Instant due) {}
 private static Row lock(Connection c, UUID task, int expectedVersion) throws SQLException {
  Row row = one(c, "SELECT status, version, assigned_to, due_at FROM lab_tasks WHERE task_id = ? FOR UPDATE",
   r -> new Row(r.getString(1), r.getInt(2), r.getObject(3, UUID.class), r.getTimestamp(4) == null ? null : r.getTimestamp(4).toInstant()), task);
  if (row == null) throw new Refused("not_found");
  if (row.version() != expectedVersion) throw new Refused("stale_version");
  if (Set.of("DONE", "CANCELLED").contains(row.status())) throw new Refused("task_state");
  return row;
 }

 /** Assign or change (the drawing's one button): a new person, or nobody yet, and a new due time when one is sent. Work already started starts again with the new person. */
 public Result assign(TrustedAccessContext a, UUID command, UUID task, UUID assignee, Instant due, int expectedVersion, Instant now) {
  String ref = k.guard(a, "lab:config_propose");
  String d = digest("lab.task.assign", task.toString(), String.valueOf(assignee), String.valueOf(due), String.valueOf(expectedVersion));
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.task.assign", d);
   if (done != null) return new Result(done, true);
   Row row = lock(c, task, expectedVersion);
   String status = assignee == null ? "NOT_ASSIGNED" : assignee.equals(row.assignee()) ? row.status() : "ASSIGNED";
   Instant dueAt = due == null ? row.due() : due;
   exec(c, "UPDATE lab_tasks SET status=?, assigned_to=?, due_at=?, version=version+1 WHERE task_id=?", status, assignee, dueAt, task);
   event(c, a, command, task, row.version() + 1, status, assignee, dueAt, now);
   k.outbox(c, a, "lab_task", task, row.version() + 1, "lab.task.assigned", command, Map.of("taskId", task.toString()));
   k.audit(c, a, ref, command, "lab.task.assign", "lab_task", task, task, d);
   return new Result(task, false);
  });
 }

 /** STARTED and DONE belong to the person the task is given to; CANCELLED to the supervisor. */
 public Result progress(TrustedAccessContext a, UUID command, UUID task, String progress, int expectedVersion, Instant now) {
  String ref = k.guard(a, "lab:read");
  if (!Set.of("STARTED", "DONE", "CANCELLED").contains(String.valueOf(progress))) throw new Refused("invalid_task");
  String d = digest("lab.task.progress", task.toString(), progress, String.valueOf(expectedVersion));
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.task.progress", d);
   if (done != null) return new Result(done, true);
   Row row = lock(c, task, expectedVersion);
   if ("CANCELLED".equals(progress) ? !supervisor(a) : !a.actorId().equals(row.assignee())) throw new Refused("not_assignee");
   String status = "STARTED".equals(progress) ? "IN_PROGRESS" : progress;
   if (status.equals(row.status())) throw new Refused("task_state");
   exec(c, "UPDATE lab_tasks SET status=?, done_at=?, version=version+1 WHERE task_id=?", status, "DONE".equals(status) ? now : null, task);
   event(c, a, command, task, row.version() + 1, status, row.assignee(), row.due(), now);
   k.outbox(c, a, "lab_task", task, row.version() + 1, "lab.task.progressed", command, Map.of("taskId", task.toString(), "progress", progress));
   k.audit(c, a, ref, command, "lab.task.progress", "lab_task", task, task, d);
   return new Result(task, false);
  });
 }

 /** Open tasks first (STAT, then the earliest due), then the latest finished ones. The department sees all; anybody else sees their own. */
 public Map<String, Object> list(TrustedAccessContext a, Instant now) {
  k.guard(a, "lab:read");
  boolean all = facilityWide(a) || supervisor(a);
  return k.tx(c -> {
   var rows = query(c, "SELECT task_id,what,task_kind,priority,note,due_at,assigned_to,status,version,created_by,created_at,done_at,coalesce(assigned_to = ?, false),"
     + "(due_at IS NOT NULL AND due_at < ? AND status NOT IN ('DONE','CANCELLED')) FROM lab_tasks WHERE (? OR assigned_to = ?) "
     + "ORDER BY (status IN ('DONE','CANCELLED')), CASE WHEN status IN ('DONE','CANCELLED') THEN 9 WHEN priority = 'STAT' THEN 0 WHEN priority IN ('URGENT','ASAP') THEN 1 ELSE 2 END, "
     + "CASE WHEN status IN ('DONE','CANCELLED') THEN NULL ELSE due_at END NULLS LAST, created_at DESC, task_id LIMIT " + ROWS,
    LabRows.map("taskId", "what", "taskKind", "priority", "note", "dueAt", "assigneeId", "status", "version", "createdBy", "createdAt", "doneAt", "mine", "overdue"), a.actorId(), now, all, a.actorId());
   LabOrderService.putStaffNames(c, rows, "assigneeId", "assigneeName", "createdBy", "createdByName");
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("tasks", rows);
   out.put("total", one(c, "SELECT count(*) FROM lab_tasks WHERE (? OR assigned_to = ?)", r -> r.getLong(1), all, a.actorId()));
   out.put("canAssign", a.capabilities().contains("lab:config_propose"));
   return out;
  });
 }
}
