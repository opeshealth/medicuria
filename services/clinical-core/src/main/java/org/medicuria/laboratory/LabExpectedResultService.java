package org.medicuria.laboratory;

import static org.medicuria.laboratory.LabKernel.*;
import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * Who follows up an ordered test that has no released report yet. The doctor who ordered owns it until another person accepts it. Called by {@link
 * LabHttpHandler}. Every step is a new row in lab_expected_result_actions; no row is ever changed.
 */
public final class LabExpectedResultService {
 private final LabKernel k;
 public LabExpectedResultService(LabKernel k) { this.k = Objects.requireNonNull(k); }

 public enum View { ALL, OVERDUE, ASSIGNED, OFFERED }
 public enum Action { PLAN, OFFER, ACCEPT, DECLINE, CHASE }
 public record Change(Action action, int revision, UUID recipient, Instant dueAt, String policyRef, String outcome) {}

 // A report may cover a part of an order (V1510): each test is awaited until a report has it, or until it is closed.
 private static final String ITEMS = """
   FROM lab_order_items i JOIN lab_orders o USING (tenant_id,facility_id,order_id)
   LEFT JOIN LATERAL (
    SELECT h.owner_id,h.offered_to,h.due_at,h.policy_ref,h.revision
    FROM lab_expected_result_actions h
    WHERE (h.tenant_id,h.facility_id,h.item_id)=(i.tenant_id,i.facility_id,i.item_id)
    ORDER BY h.revision DESC LIMIT 1
   ) s ON TRUE
   """;
 private static final String OPEN = """
   o.status <> 'CANCELLED' AND lab_item_awaited(i.tenant_id,i.facility_id,i.item_id)
   """;
 private static final String OWNER = "COALESCE(s.owner_id,o.ordering_clinician_id)";

 /** An actor's own assigned and offered work, including historical open items without policy or an invented deadline. */
 public List<Map<String,Object>> worklist(TrustedAccessContext a, Instant now, boolean onlyOverdue, UUID after) {
  return worklist(a,now,onlyOverdue ? View.OVERDUE : View.ALL,after);
 }
 public List<Map<String,Object>> worklist(TrustedAccessContext a, Instant now, View view, UUID after) {
  k.guard(a, "lab:order");
  return k.tx(c -> query(c, """
   SELECT i.item_id,i.order_id,o.patient_id,o.encounter_id,i.test_code,o.ordering_clinician_id,
    COALESCE(s.owner_id,o.ordering_clinician_id),s.offered_to,s.due_at,s.policy_ref,COALESCE(s.revision,0),
    CASE WHEN s.due_at IS NULL THEN 'POLICY_REQUIRED' WHEN s.due_at<=? THEN 'OVERDUE' ELSE 'EXPECTED' END,
    chase.chase_outcome,chase.recorded_at, CASE WHEN s.offered_to=? THEN 'OFFERED' ELSE 'OWNER' END,
    EXISTS (SELECT FROM lab_results e WHERE (e.tenant_id,e.facility_id,e.order_id,e.test_code)=(i.tenant_id,i.facility_id,i.order_id,i.test_code) AND e.status='ENTERED')
   """ + ITEMS + """
   LEFT JOIN LATERAL (
    SELECT h.chase_outcome,h.recorded_at FROM lab_expected_result_actions h
    WHERE (h.tenant_id,h.facility_id,h.item_id)=(i.tenant_id,i.facility_id,i.item_id) AND h.action='CHASE'
    ORDER BY h.revision DESC LIMIT 1
   ) chase ON TRUE
   WHERE
   """ + OPEN + " AND (" + OWNER + "=? OR s.offered_to=?) AND (? OR "+org.medicuria.registration.api.PatientScopeSql.permitted("o.patient_id",a.permittedPatientIds())+") "
    + "AND (NOT ? OR "+OWNER+"=?) AND (NOT ? OR s.offered_to=?) AND (NOT ? OR s.due_at<=?) AND (?::uuid IS NULL OR i.item_id>?) ORDER BY i.item_id LIMIT 100",
   LabRows.map("itemId","orderId","patientId","encounterId","testCode","orderingClinicianId","ownerId","offeredTo",
    "dueAt","policyRef","revision","timing","lastChaseOutcome","lastChasedAt","relationship","enteredWaiting"),
   now,a.actorId(),a.actorId(),a.actorId(),facilityWide(a),org.medicuria.registration.api.PatientScopeSql.listed(c,a.permittedPatientIds()),
   view==View.ASSIGNED,a.actorId(),view==View.OFFERED,a.actorId(),view==View.OVERDUE,now,after,after));
 }

 /**
  * The owner plans, offers and chases; only the person it was offered to accepts or declines. The caller sends the revision on screen, so two people
  * cannot decide at once.
  */
 public Result change(TrustedAccessContext a, UUID command, UUID item, Change change, Instant now) {
  String ref = k.guard(a, "lab:order");
  if (change == null || change.action()==null || change.revision()<0 || change.revision()==Integer.MAX_VALUE)
   throw new Refused("invalid_revision");
  boolean plan = change.action()==Action.PLAN, offer = change.action()==Action.OFFER, chase = change.action()==Action.CHASE;
  if ((change.dueAt()!=null)!=plan || (change.policyRef()!=null)!=plan || (plan && !change.policyRef().matches("[A-Za-z0-9][A-Za-z0-9:/_.-]{5,159}")))
   throw new Refused("invalid_plan");
  if (offer!=(change.recipient()!=null) || a.actorId().equals(change.recipient())) throw new Refused("invalid_recipient");
  if (chase!=(change.outcome()!=null) || (chase && !Set.of("CONTACTED_LAB","NO_RESPONSE","ESCALATED").contains(change.outcome())))
   throw new Refused("invalid_chase");
  String op = "lab.expected." + change.action().name().toLowerCase(Locale.ROOT);
  String d = digest(op,a.actorId().toString(),item.toString(),String.valueOf(change.revision()),
   String.valueOf(change.recipient()),String.valueOf(change.dueAt()),String.valueOf(change.policyRef()),String.valueOf(change.outcome()));
  return k.tx(c -> {
   record Item(UUID order, UUID patient) {}
   Item target = one(c,"SELECT i.order_id,o.patient_id FROM lab_order_items i JOIN lab_orders o USING (tenant_id,facility_id,order_id) WHERE i.item_id=?",
    r -> new Item(r.getObject(1,UUID.class),r.getObject(2,UUID.class)),item);
   if (target==null) throw new Refused("not_found");
   k.checkPatient(c,a,target.patient());
   LabOrderService.lockPanel(c,a,target.order());
   UUID done=k.replay(c,command,op,d);
   if (done!=null) return new Result(done,true);
   record State(UUID owner, UUID offered, int revision, boolean open) {}
   State state=one(c,"SELECT "+OWNER+",s.offered_to,COALESCE(s.revision,0),("+OPEN+") "+ITEMS+" WHERE i.item_id=?",
    r -> new State(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getInt(3),r.getBoolean(4)),item);
   if (!a.actorId().equals(state.owner()) && !a.actorId().equals(state.offered())) throw new Refused("not_found");
   boolean responding=change.action()==Action.ACCEPT || change.action()==Action.DECLINE;
   if (!a.actorId().equals(responding?state.offered():state.owner())) throw new Refused("forbidden");
   if (!state.open() || change.revision()!=state.revision()) throw new Refused("conflict");
   if (offer && one(c,"SELECT 1 FROM practitioner_registry WHERE (tenant_id,facility_id,practitioner_id)=(?,?,?)",
      r -> true,a.tenantId(),a.facilityId(),change.recipient())==null) throw new Refused("invalid_recipient");
   exec(c,"INSERT INTO lab_expected_result_actions(tenant_id,facility_id,item_id,revision,action,actor_id,recorded_at,offered_to,due_at,policy_ref,chase_outcome) "
    +"VALUES(?,?,?,?,?,?,?,?,?,?,?)",a.tenantId(),a.facilityId(),item,change.revision()+1,change.action().name(),a.actorId(),now,
    change.recipient(),change.dueAt(),change.policyRef(),change.outcome());
   k.audit(c,a,ref,command,op,"lab_expected_result",item,item,d);
   return new Result(item,false);
  });
 }
}
