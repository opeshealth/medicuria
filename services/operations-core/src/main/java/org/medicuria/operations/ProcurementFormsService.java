package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.util.*;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * Drawn procurement forms of the stock office (7-stock-office.html) recorded in the V980 register procurement_office_forms:
 * register a supplier (waits for a second person's approval), edit a supplier's details (waits for confirmation when the hospital
 * keeps supplier_change_confirmation), approve, confirm or refuse, enter a supplier statement total, edit a supplier category,
 * extend or end a contract, decide the three-way match (order, goods accepted, invoice, within match_tolerance_percent), add a
 * quotation with its delivery days, choose a quotation, approve, reject or cancel a purchase order, and raise a purchase requisition.
 *
 * Rules that are not settings: permission on the server, facility isolation (FORCE RLS through OperationsStore.scoped), audit and
 * outbox in the same transaction, a repeated commandId returns the first result, nothing is edited or deleted (V980 trigger), money is
 * never changed (a new figure is a new row). Second person: procurement_forms_single_person_allowed (default 0) is stamped on every row
 * and the database refuses the recorder as signer and the counterpart (whose work is approved or matched) as recorder unless it allows.
 */
@Service
public final class ProcurementFormsService {
 private final OperationsStore store;
 private final JdbcTemplate jdbc;
 private final ProcurementService procurement;
 private final ProcurementExtService ext;
 private final StockRequestService units;
 private final JsonMapper json = JsonMapper.builder().build();
 /**
  * The zone the hospital's day is read in: M02's setting, else medicuria.ops.facility-zone, whose install default is in application.yml
  * (never a Java constant). Reading only the environment variable left it empty on an installation that had not set it.
  */
 private final FacilityZones zones;
 public ProcurementFormsService(OperationsStore store, JdbcTemplate jdbc, ProcurementService procurement, ProcurementExtService ext,
   StockRequestService units,
   @org.springframework.beans.factory.annotation.Value("${medicuria.ops.facility-zone:}") String facilityZone) {
  this.zones = FacilityZones.operations(facilityZone);
  this.store = Objects.requireNonNull(store); this.jdbc = Objects.requireNonNull(jdbc);
  this.procurement = Objects.requireNonNull(procurement); this.ext = Objects.requireNonNull(ext); this.units = Objects.requireNonNull(units);
 }

 public record SupplierRequest(String name, String kind, UUID categoryId, String contact, String phone, String email, String address,
   String taxNumber, String registrationValidUntil, UUID commandId) {}
 public record SupplierEditRequest(String kind, UUID categoryId, String contact, String phone, String email, String address,
   String taxNumber, UUID commandId) {}
 /** The registration of a supplier that is already in the list: its name stays, the rest is what the new-supplier form asks. */
 public record SupplierRegistrationRequest(String kind, UUID categoryId, String contact, String phone, String email, String address,
   String taxNumber, String registrationValidUntil, UUID commandId) {}
 public record ApprovalRequest(Boolean checked, String note, UUID commandId) {}
 public record DecisionRequest(Boolean accept, String note, UUID commandId) {}
 public record StatementTotalRequest(Long totalMinor, String currency, UUID commandId) {}
 public record CategoryEditRequest(String name, String covers, UUID commandId) {}
 public record ContractExtendRequest(String newEnd, String reason, UUID commandId) {}
 /** to: SUPPLIER_SUSPENDED (drawn "Request suspension") or SUPPLIER_QUALIFIED (drawn "Request reinstatement"). */
 public record SupplierStatusRequest(String to, String reason, UUID commandId) {}
 public record ReasonRequest(String reason, UUID commandId) {}
 public record MatchRequest(String note, UUID commandId) {}
 public record QuotationRequest(UUID supplierId, Long totalMinor, String currency, Integer deliveryDays, Boolean noInterest, UUID commandId) {}
 public record ChoiceRequest(UUID supplierId, String reason, String paymentTerms, Integer taxPercent, UUID commandId) {}
 /** One further line of a requisition (line 3 and after): an item in purchase packs at an estimated price. */
 public record RequisitionLine(UUID stockItemId, Long packs, Long pricePerPackMinor) {}
 public record RequisitionRequest(UUID stockItemId, Long packs, Long pricePerPackMinor, UUID stockItemId2, Long packs2,
   Long pricePerPack2Minor, String reason, String currency, /** The department that pays; left out, the requester's own. */ String costCentre,
   /** Lines after the second one; left out, one or two lines as before. */ List<RequisitionLine> moreLines, UUID commandId) {
  public RequisitionRequest(UUID stockItemId, Long packs, Long pricePerPackMinor, UUID stockItemId2, Long packs2, Long pricePerPack2Minor, String reason, String currency, String costCentre, UUID commandId) {
   this(stockItemId, packs, pricePerPackMinor, stockItemId2, packs2, pricePerPack2Minor, reason, currency, costCentre, null, commandId);
  }
  public RequisitionRequest(UUID stockItemId, Long packs, Long pricePerPackMinor, UUID stockItemId2, Long packs2, Long pricePerPack2Minor, String reason, String currency, UUID commandId) {
   this(stockItemId, packs, pricePerPackMinor, stockItemId2, packs2, pricePerPack2Minor, reason, currency, null, null, commandId);
  }
 }

 // ---------------------------------------------------------------- input checks
 private static String opt(String v, int max) {
  if (v == null || v.isBlank()) return null;
  String t = v.strip();
  if (t.length() > max || t.chars().anyMatch(c -> c < 32 && c != '\n')) throw new WorkflowViolation("invalid_procurement_form");
  return t;
 }
 private static String req(String v, int max, String refusal) {
  String t = opt(v, max);
  if (t == null) throw new WorkflowViolation(refusal);
  return t;
 }
 private static String currency(String v) {
  String c = v == null ? "" : v.strip().toUpperCase(Locale.ROOT);
  if (!c.matches("[A-Z]{3}")) throw new WorkflowViolation("invalid_currency");
  return c;
 }
 private static long money(Long v, String refusal) {
  if (v == null || v < 0 || v > 1_000_000_000_000L) throw new WorkflowViolation(refusal);
  return v;
 }
 private static java.time.LocalDate date(String v, String refusal) {
  try { return java.time.LocalDate.parse(v == null ? "" : v.strip()); } catch (RuntimeException e) { throw new WorkflowViolation(refusal); }
 }
 private static void command(UUID c) { if (c == null) throw new WorkflowViolation("idempotency_key_required"); }
 private static UUID derived(UUID command, String step) {
  return UUID.nameUUIDFromBytes(("m21-form|" + step + "|" + command).getBytes(StandardCharsets.UTF_8));
 }

 // ---------------------------------------------------------------- register helpers (called inside store.scoped)
 private boolean single(OperationWorkflow.Actor a) {
  return FacilitySettings.number(jdbc, a.cell(), a.facility(), "M21", "procurement_forms_single_person_allowed") == 1;
 }
 /** The hospital's choice for suppliers (supplier_approval_needs_second_person = 0): who registered it or asked for the change may also decide (V1726). */
 private boolean oneForSuppliers(OperationWorkflow.Actor a) { return SecondPerson.oneMay(jdbc, a, "M21", SecondPerson.SUPPLIER); }
 private static final Set<String> SUPPLIER_FORMS = Set.of("SUPPLIER_REGISTRATION", "SUPPLIER_EDIT", "SUPPLIER_STATUS");
 /** The earlier result of this person's command, or null. A command reused for another form or subject is refused. */
 private Map<String, Object> replay(OperationWorkflow.Actor a, UUID command, String kind, UUID subject) {
  var prior = jdbc.queryForList("SELECT form_id,form_kind,subject_id FROM medicuria_operations.procurement_office_forms"
    + " WHERE cell_id=? AND facility_id=? AND recorded_by=? AND command_id=?", a.cell(), a.facility(), a.actor(), command);
  if (prior.isEmpty()) {
   var signed = jdbc.queryForList("SELECT form_id FROM medicuria_operations.procurement_office_forms"
     + " WHERE cell_id=? AND facility_id=? AND signed_by=? AND sign_command_id=?", a.cell(), a.facility(), a.actor(), command);
   return signed.isEmpty() ? null : view((UUID) signed.getFirst().get("form_id"));
  }
  var p = prior.getFirst();
  if (!kind.equals(p.get("form_kind")) || (subject != null && !subject.equals(p.get("subject_id"))))
   throw new WorkflowViolation("idempotency_collision");
  return view((UUID) p.get("form_id"));
 }
 /**
  * Writes one form with its audit row and outbox event. The one-person setting is stamped on the row, where the database checks it again. The
  * counterpart is the person whose work this form approves or matches.
  */
 private Map<String, Object> insert(OperationWorkflow.Actor a, String kind, UUID subject, UUID counterpart, Map<String, Object> fields,
   Long amount, String cur, boolean needsSign, UUID command) {
  // The match of an invoice also follows supplier_invoice_needs_second_person: with 0, who recorded the invoice may match it.
  boolean one = single(a) || "INVOICE_MATCH".equals(kind) && a.actor().equals(counterpart) && SecondPerson.oneMay(jdbc, a, "M21", SecondPerson.INVOICE);
  if (counterpart != null && counterpart.equals(a.actor()) && !one) throw new WorkflowViolation("second_person_required");
  UUID id = UUID.randomUUID();
  try {
   jdbc.update("INSERT INTO medicuria_operations.procurement_office_forms(form_id,cell_id,facility_id,form_kind,subject_id,counterpart_id,"
     + "fields,amount_minor,currency,needs_sign,single_person_allowed,state,recorded_by,command_id) VALUES(?,?,?,?,?,?,?::jsonb,?,?,?,?,?,?,?)",
     id, a.cell(), a.facility(), kind, subject, counterpart, json.writeValueAsString(fields), amount, cur, needsSign, one,
     needsSign ? "PENDING" : "RECORDED", a.actor(), command);
  } catch (DataIntegrityViolationException e) {
   throw new WorkflowViolation("procurement_form_already_recorded");
  }
  audit(a, "PROCUREMENT_FORM_" + kind, command, id, subject, kind + "|" + subject + "|" + fields + "|" + amount + "|" + cur);
  return view(id);
 }
 /**
  * Signs or refuses a waiting form. The person who recorded it is refused unless the row allows one person, or the hospital does for suppliers. A repeated command returns the same
  * form.
  */
 private Map<String, Object> sign(OperationWorkflow.Actor a, UUID formId, boolean accept, String note, UUID command) {
  var rows = jdbc.queryForList("SELECT state,form_kind,subject_id,recorded_by,single_person_allowed,signed_by,sign_command_id"
    + " FROM medicuria_operations.procurement_office_forms WHERE form_id=? FOR UPDATE", formId);
  if (rows.size() != 1) throw new WorkflowViolation("not_found");
  var f = rows.getFirst();
  if (!"PENDING".equals(f.get("state"))) {
   if (a.actor().equals(f.get("signed_by")) && command.equals(f.get("sign_command_id"))) return view(formId);
   throw new WorkflowViolation("invalid_transition");
  }
  boolean alone = a.actor().equals(f.get("recorded_by")), supplierForm = SUPPLIER_FORMS.contains(String.valueOf(f.get("form_kind")));
  if (alone && !Boolean.TRUE.equals(f.get("single_person_allowed")) && !(supplierForm && oneForSuppliers(a)))
   throw new WorkflowViolation("second_person_required");
  jdbc.update("UPDATE medicuria_operations.procurement_office_forms SET state=?,signed_by=?,signed_at=clock_timestamp(),sign_note=?,"
    + "sign_command_id=? WHERE form_id=?", accept ? "SIGNED" : "REFUSED", a.actor(), note, command, formId);
  audit(a, accept ? "PROCUREMENT_FORM_SIGNED" : "PROCUREMENT_FORM_REFUSED", command, formId, (UUID) f.get("subject_id"),
    "sign|" + formId + "|" + accept + "|" + note);
  if (alone && supplierForm) SecondPerson.audit(jdbc, a, "M21", (UUID) f.get("subject_id"), "SUPPLIER_FORM_DECIDED_WITHOUT_SECOND_PERSON", command, "sign|" + formId + "|" + accept);
  return view(formId);
 }
 /** Audit row and outbox event of a form. Forms are not items of their own, so all of them hang on one fixed register item per facility. */
 private void audit(OperationWorkflow.Actor a, String action, UUID command, UUID formId, UUID subjectRef, String digest) {
  UUID subject = UUID.nameUUIDFromBytes((a.cell() + ":" + a.facility() + ":M21:stock-office-registers").getBytes(StandardCharsets.UTF_8));
  jdbc.update("INSERT INTO medicuria_operations.items (id,cell_id,facility_id,module_id,record_type,status,version,"
    + "created_by,last_actor,fields) VALUES (?,?,?,'M21','STOCK_REGISTER','REGISTERED',1,?,?,"
    + "'{\"title\":\"Stock office registers (audit subject)\"}'::jsonb) ON CONFLICT DO NOTHING", subject, a.cell(), a.facility(), a.actor(), a.actor());
  Long ver = jdbc.queryForObject("SELECT version FROM medicuria_operations.items WHERE id=?", Long.class, subject);
  long v = ver == null ? 1 : ver;
  UUID ev = UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_operations.audit_events (event_id,cell_id,facility_id,item_id,module_id,action,from_status,to_status,"
    + "item_version,actor_id,command_id,field_digest) VALUES (?,?,?,?,'M21',?,?,?,?,?,?,?)", ev, a.cell(), a.facility(), subject, action, action,
    action, v, a.actor(), command, StockOfficeService.sha(a.cell() + "|" + digest));
  jdbc.update("INSERT INTO medicuria_operations.outbox (event_id,cell_id,facility_id,item_id,module_id,event_type,event_version,payload)"
    + " VALUES (?,?,?,?,'M21',?,?,?::jsonb)", ev, a.cell(), a.facility(), subject, action, v,
    "{\"itemId\":\"" + subject + "\",\"module\":\"M21\",\"action\":\"" + action + "\",\"formId\":\"" + formId
    + "\",\"subjectId\":\"" + subjectRef + "\"}");
 }
 private static final String SELECT = "SELECT form_id::text AS \"formId\",form_kind AS kind,subject_id::text AS \"subjectId\","
   + "counterpart_id::text AS \"counterpartId\",fields::text AS fields,amount_minor AS \"amountMinor\",currency,state,"
   + "recorded_by::text AS \"recordedBy\",recorded_at::text AS \"recordedAt\",signed_by::text AS \"signedBy\",signed_at::text AS \"signedAt\","
   + "sign_note AS \"signNote\" FROM medicuria_operations.procurement_office_forms";
 private Map<String, Object> view(UUID id) { return jdbc.queryForMap(SELECT + " WHERE form_id=?", id); }

 private Map<String, Object> supplier(OperationWorkflow.Actor a, UUID id) {
  if (id == null) throw new WorkflowViolation("supplier_not_found");
  var rows = jdbc.queryForList("SELECT id,status,created_by FROM medicuria_operations.items WHERE cell_id=? AND facility_id=?"
    + " AND module_id='M21' AND record_type='SUPPLIER' AND id=?", a.cell(), a.facility(), id);
  if (rows.size() != 1) throw new WorkflowViolation("supplier_not_found");
  return rows.getFirst();
 }
 private void activeCategory(OperationWorkflow.Actor a, UUID id) {
  if (id == null) return;
  Long n = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.procurement_supplier_categories WHERE cell_id=? AND facility_id=?"
    + " AND category_id=? AND state='ACTIVE'", Long.class, a.cell(), a.facility(), id);
  if (n == null || n != 1) throw new WorkflowViolation("supplier_category_not_found");
 }
 /** Checks the supplier details entered and keeps only those that were filled in. */
 private Map<String, Object> details(String kind, UUID category, String contact, String phone, String email, String address, String tax) {
  Map<String, Object> f = new LinkedHashMap<>();
  if (kind != null) f.put("supplies", kind);
  if (category != null) f.put("categoryId", category.toString());
  if (contact != null) f.put("contact", contact);
  if (phone != null) f.put("phone", phone);
  if (email != null) {
   if (!email.matches("[^@\\s]{1,80}@[^@\\s]{1,80}")) throw new WorkflowViolation("invalid_email");
   f.put("email", email);
  }
  if (address != null) f.put("address", address);
  if (tax != null) f.put("taxNumber", tax);
  return f;
 }

 // ---------------------------------------------------------------- suppliers
 /** Register supplier (drawn newsup): the supplier record (M21 SUPPLIER, generic store, audited) and its registration, which waits
  * for a second person's approval (supapp). A registration document date, when given, goes to the V021 document register. */
 public Map<String, Object> registerSupplier(OperationWorkflow.Actor a, SupplierRequest r) {
  a.require("m21:create");
  if (r == null) throw new WorkflowViolation("invalid_procurement_form");
  command(r.commandId());
  String name = req(r.name, 240, "name_required");
  var f = details(opt(r.kind, 240), r.categoryId, opt(r.contact, 160), opt(r.phone, 40), opt(r.email, 160), opt(r.address, 240), opt(r.taxNumber, 60));
  var docUntil = r.registrationValidUntil == null || r.registrationValidUntil.isBlank() ? null : date(r.registrationValidUntil, "invalid_date");
  if (docUntil != null) f.put("registrationValidUntil", docUntil.toString());
  f.put("name", name);
  return store.scoped(a, () -> {
   var prior = replay(a, r.commandId(), "SUPPLIER_REGISTRATION", null);
   if (prior != null) return prior;
   activeCategory(a, r.categoryId);
   Map<String, Object> item = new LinkedHashMap<>();
   item.put("title", name);
   if (f.get("supplies") instanceof String s) item.put("description", s);
   if (f.get("phone") instanceof String s) item.put("phone", s);
   if (f.get("email") instanceof String s) item.put("email", s);
   if (f.get("address") instanceof String s) item.put("address", s);
   if (f.get("taxNumber") instanceof String s && s.matches("[A-Za-z0-9_.:/-]{1,160}")) item.put("taxRef", s);
   var created = store.create(a, "M21", new OperationsApi.NewItem("SUPPLIER", item, derived(r.commandId(), "supplier")));
   registrationDocument(a, created.id(), docUntil, r.commandId());
   return insert(a, "SUPPLIER_REGISTRATION", created.id(), null, f, null, null, true, r.commandId());
  });
 }
 /** Keeps the date of the registration document, when one was given, in the V021 document register. */
 private void registrationDocument(OperationWorkflow.Actor a, UUID supplierId, java.time.LocalDate until, UUID command) {
  if (until == null) return;
  // REGISTRATION is the word of this form, not a choice of the person: the list keeps it (locked), and a hospital that removed it before is not refused.
  jdbc.update("INSERT INTO medicuria_operations.procurement_supplier_documents (doc_id,cell_id,facility_id,supplier_id,doc_kind,doc_ref,"
    + "valid_until,recorded_by) VALUES (?,?,?,?,'REGISTRATION',?,?,?)", UUID.randomUUID(), a.cell(), a.facility(), supplierId,
    "REG-" + command.toString().substring(0, 8), java.sql.Date.valueOf(until), a.actor());
 }
 /** Registers a supplier that is already in the list without a registration, for example one loaded from the hospital's earlier list. It gets the
  * same waiting form as a new supplier; no second supplier is made, its status does not change, and approval (supapp) stays a separate step. */
 public Map<String, Object> registerListedSupplier(OperationWorkflow.Actor a, UUID supplierId, SupplierRegistrationRequest r) {
  a.require("m21:create");
  if (r == null) throw new WorkflowViolation("invalid_procurement_form");
  command(r.commandId());
  var f = details(opt(r.kind, 240), r.categoryId, opt(r.contact, 160), opt(r.phone, 40), opt(r.email, 160), opt(r.address, 240), opt(r.taxNumber, 60));
  var docUntil = r.registrationValidUntil == null || r.registrationValidUntil.isBlank() ? null : date(r.registrationValidUntil, "invalid_date");
  if (docUntil != null) f.put("registrationValidUntil", docUntil.toString());
  return store.scoped(a, () -> {
   var prior = replay(a, r.commandId(), "SUPPLIER_REGISTRATION", supplierId);
   if (prior != null) return prior;
   supplier(a, supplierId);
   // Two people pressing at the same time wait for each other here; the second one finds the registration of the first.
   var item = store.getLocked("M21", supplierId, true);
   Long registered = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.procurement_office_forms WHERE cell_id=? AND facility_id=?"
     + " AND subject_id=? AND form_kind='SUPPLIER_REGISTRATION'", Long.class, a.cell(), a.facility(), supplierId);
   if (!"SUPPLIER_DRAFT".equals(item.status()) || registered == null || registered > 0) throw new WorkflowViolation("invalid_transition");
   activeCategory(a, r.categoryId);
   f.put("name", String.valueOf(item.fields().get("title")));
   registrationDocument(a, supplierId, docUntil, r.commandId());
   return insert(a, "SUPPLIER_REGISTRATION", supplierId, null, f, null, null, true, r.commandId());
  });
 }
 /** Edit details (drawn supedit): a new version of the supplier's details; nothing earlier is overwritten. Waits for confirmation
  * (supok/supno) when the hospital keeps supplier_change_confirmation. */
 public Map<String, Object> editSupplier(OperationWorkflow.Actor a, UUID supplierId, SupplierEditRequest r) {
  a.require("m21:create");
  if (r == null) throw new WorkflowViolation("invalid_procurement_form");
  command(r.commandId());
  var f = details(opt(r.kind, 240), r.categoryId, opt(r.contact, 160), opt(r.phone, 40), opt(r.email, 160), opt(r.address, 240), opt(r.taxNumber, 60));
  if (f.isEmpty()) throw new WorkflowViolation("nothing_changed");
  return store.scoped(a, () -> {
   var prior = replay(a, r.commandId(), "SUPPLIER_EDIT", supplierId);
   if (prior != null) return prior;
   supplier(a, supplierId);
   activeCategory(a, r.categoryId);
   Long open = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.procurement_office_forms WHERE cell_id=? AND facility_id=?"
     + " AND subject_id=? AND form_kind='SUPPLIER_EDIT' AND state='PENDING'", Long.class, a.cell(), a.facility(), supplierId);
   if (open != null && open > 0) throw new WorkflowViolation("change_waiting_confirmation");
   boolean confirm = FacilitySettings.number(jdbc, a.cell(), a.facility(), "M21", "supplier_change_confirmation") == 1;
   return insert(a, "SUPPLIER_EDIT", supplierId, null, f, null, null, confirm, r.commandId());
  });
 }
 /** Approve supplier (drawn supapp): a second person confirms the documents and references were checked. */
 public Map<String, Object> approveSupplier(OperationWorkflow.Actor a, UUID supplierId, ApprovalRequest r) {
  a.require("m21:qualify");
  if (r == null) throw new WorkflowViolation("invalid_procurement_form");
  command(r.commandId());
  if (!Boolean.TRUE.equals(r.checked)) throw new WorkflowViolation("confirm_required");
  String note = opt(r.note, 2000);
  return store.scoped(a, () -> {
   var prior = replay(a, r.commandId(), "SUPPLIER_REGISTRATION", supplierId);
   if (prior != null) return prior;
   supplier(a, supplierId);
   var pending = jdbc.queryForList("SELECT form_id FROM medicuria_operations.procurement_office_forms WHERE cell_id=? AND facility_id=?"
     + " AND subject_id=? AND form_kind='SUPPLIER_REGISTRATION' AND state='PENDING'", a.cell(), a.facility(), supplierId);
   boolean opens = FacilitySettings.number(jdbc, a.cell(), a.facility(), "M21", "supplier_approval_opens_orders") == 1;
   if (pending.isEmpty()) {
    // Approved before approval opened the supplier for orders: a second person's approval now completes it, on the same registration.
    var signedBefore = jdbc.queryForList("SELECT form_id FROM medicuria_operations.procurement_office_forms WHERE cell_id=? AND facility_id=?"
      + " AND subject_id=? AND form_kind='SUPPLIER_REGISTRATION' AND state='SIGNED'", a.cell(), a.facility(), supplierId);
    String status = String.valueOf(supplier(a, supplierId).get("status"));
    Long done = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE item_id=? AND actor_id=? AND command_id=?", Long.class,
      supplierId, a.actor(), derived(r.commandId(), "supplier-status"));
    if (done != null && done > 0 && !signedBefore.isEmpty()) return view((UUID) signedBefore.getFirst().get("form_id")); // a retry after a lost reply
    if (!opens || signedBefore.isEmpty() || !"SUPPLIER_DRAFT".equals(status)) throw new WorkflowViolation("invalid_transition");
    documentsStillValid(a, supplierId);
    moveSupplier(a, supplierId, "SUPPLIER_DRAFT", "SUPPLIER_QUALIFIED", "SUPPLIER_APPROVED", r.commandId());
    return view((UUID) signedBefore.getFirst().get("form_id"));
   }
   documentsStillValid(a, supplierId);
   var signed = sign(a, (UUID) pending.getFirst().get("form_id"), true, note, r.commandId());
   // An approved supplier can be ordered from: before, the signature was recorded and every order was still refused (supplier_not_qualified).
   if (opens)
    moveSupplier(a, supplierId, "SUPPLIER_DRAFT", "SUPPLIER_QUALIFIED", "SUPPLIER_APPROVED", r.commandId());
   return signed;
  });
 }
 /** Drawn rule: no approval or reinstatement while the latest document of a kind has expired (setting, default on). */
 private void documentsStillValid(OperationWorkflow.Actor a, UUID supplierId) {
  if (FacilitySettings.number(jdbc, a.cell(), a.facility(), "M21", "supplier_approval_needs_valid_documents") != 1) return;
  String zone = zones.read(a.cell(), a.facility()).orElseThrow(() -> new WorkflowViolation("facility_zone_not_configured")).getId();
  Long expired = jdbc.queryForObject("SELECT count(*) FROM (SELECT max(valid_until) AS until FROM medicuria_operations.procurement_supplier_documents"
    + " WHERE cell_id=? AND facility_id=? AND supplier_id=? GROUP BY doc_kind) d WHERE d.until<(clock_timestamp() AT TIME ZONE ?)::date",
    Long.class, a.cell(), a.facility(), supplierId, zone);
  if (expired != null && expired > 0) throw new WorkflowViolation("supplier_documents_expired");
 }
 /** Changes the supplier's own status with its audit and outbox rows. The database refuses the person who registered the supplier (V022) unless the hospital allows one person (V1726). */
 private void moveSupplier(OperationWorkflow.Actor a, UUID supplierId, String from, String to, String action, UUID command) {
  var item = store.getLocked("M21", supplierId, true);
  if (to.equals(item.status())) return;
  if (!from.equals(item.status())) throw new WorkflowViolation("invalid_transition");
  boolean alone = a.actor().equals(item.createdBy());
  if (alone && !oneForSuppliers(a)) throw new WorkflowViolation("second_person_required");
  jdbc.update("UPDATE medicuria_operations.items SET status=?,version=version+1,last_actor=?,updated_at=clock_timestamp() WHERE id=?", to, a.actor(), supplierId);
  store.recordChange(a, derived(command, "supplier-status"), new OperationWorkflow.Item(item.id(), item.cell(), item.facility(), item.module(), item.recordType(), to,
    item.version() + 1, item.createdBy(), a.actor(), item.fields()), action, item.status());
  if (alone) SecondPerson.audit(jdbc, a, "M21", supplierId, action + "_WITHOUT_SECOND_PERSON", command, "supplier|" + supplierId + "|" + to);
 }
 private void applySupplierStatus(OperationWorkflow.Actor a, UUID supplierId, String to, UUID command) {
  boolean suspend = "SUPPLIER_SUSPENDED".equals(to);
  if (!suspend) documentsStillValid(a, supplierId);
  moveSupplier(a, supplierId, suspend ? "SUPPLIER_QUALIFIED" : "SUPPLIER_SUSPENDED", to, suspend ? "SUPPLIER_SUSPENDED" : "SUPPLIER_REINSTATED", command);
 }
 /** Request suspension or reinstatement (drawn supst): the reason is recorded and another person confirms it with change-decision. When the
  *  hospital keeps no confirmation (supplier_change_confirmation 0) it takes effect at once and needs the approver's right. A supplier is
  *  never deleted; its orders, contracts and documents stay readable. */
 public Map<String, Object> requestSupplierStatus(OperationWorkflow.Actor a, UUID supplierId, SupplierStatusRequest r) {
  StockOfficeService.requireAny(a, "m21:create", "m21:qualify");
  if (r == null || r.to() == null || !Set.of("SUPPLIER_SUSPENDED", "SUPPLIER_QUALIFIED").contains(r.to())) throw new WorkflowViolation("invalid_procurement_form");
  command(r.commandId());
  String why = req(r.reason(), 500, "reason_required");
  if (why.length() < 5) throw new WorkflowViolation("reason_required");
  return store.scoped(a, () -> {
   var prior = replay(a, r.commandId(), "SUPPLIER_STATUS", supplierId);
   if (prior != null) return prior;
   String from = "SUPPLIER_SUSPENDED".equals(r.to()) ? "SUPPLIER_QUALIFIED" : "SUPPLIER_SUSPENDED";
   if (!from.equals(supplier(a, supplierId).get("status"))) throw new WorkflowViolation("invalid_transition");
   Long open = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.procurement_office_forms WHERE cell_id=? AND facility_id=?"
     + " AND subject_id=? AND form_kind='SUPPLIER_STATUS' AND state='PENDING'", Long.class, a.cell(), a.facility(), supplierId);
   if (open != null && open > 0) throw new WorkflowViolation("change_waiting_confirmation");
   boolean confirm = FacilitySettings.number(jdbc, a.cell(), a.facility(), "M21", "supplier_change_confirmation") == 1;
   if (!confirm) a.require("m21:qualify");
   Map<String, Object> f = new LinkedHashMap<>();
   f.put("to", r.to()); f.put("reason", why);
   var recorded = insert(a, "SUPPLIER_STATUS", supplierId, null, f, null, null, confirm, r.commandId());
   if (!confirm) applySupplierStatus(a, supplierId, r.to(), r.commandId());
   return recorded;
  });
 }
 /** Confirm or refuse the waiting change of a supplier (drawn supok / supno). A refusal needs its reason. */
 public Map<String, Object> decideSupplierChange(OperationWorkflow.Actor a, UUID supplierId, DecisionRequest r) {
  a.require("m21:qualify");
  if (r == null || r.accept == null) throw new WorkflowViolation("invalid_procurement_form");
  command(r.commandId());
  String note = opt(r.note, 2000);
  if (!r.accept && note == null) throw new WorkflowViolation("reason_required");
  return store.scoped(a, () -> {
   var prior = replay(a, r.commandId(), "SUPPLIER_EDIT", supplierId);
   if (prior != null) return prior;
   supplier(a, supplierId);
   var pending = jdbc.queryForList("SELECT form_id,form_kind,fields->>'to' AS target FROM medicuria_operations.procurement_office_forms WHERE cell_id=? AND facility_id=?"
     + " AND subject_id=? AND form_kind IN('SUPPLIER_STATUS','SUPPLIER_EDIT','SUPPLIER_REGISTRATION') AND state='PENDING'"
     + " ORDER BY CASE form_kind WHEN 'SUPPLIER_STATUS' THEN 0 WHEN 'SUPPLIER_EDIT' THEN 1 ELSE 2 END,recorded_at DESC LIMIT 1", a.cell(), a.facility(), supplierId);
   if (pending.isEmpty()) throw new WorkflowViolation("invalid_transition");
   var first = pending.getFirst();
   // A registration is accepted with "Approve supplier", where the person confirms that the documents were checked; here it can only be refused.
   if (r.accept && "SUPPLIER_REGISTRATION".equals(first.get("form_kind"))) throw new WorkflowViolation("confirm_required");
   var decided = sign(a, (UUID) first.get("form_id"), r.accept, note, r.commandId());
   if (r.accept && "SUPPLIER_STATUS".equals(first.get("form_kind"))) applySupplierStatus(a, supplierId, (String) first.get("target"), r.commandId());
   return decided;
  });
 }
 /** Enter statement total (drawn rcenter): the total on the supplier's statement. Never edited: a new figure is a new row. */
 public Map<String, Object> statementTotal(OperationWorkflow.Actor a, UUID supplierId, StatementTotalRequest r) {
  a.require("m21:match");
  if (r == null) throw new WorkflowViolation("invalid_procurement_form");
  command(r.commandId());
  long total = money(r.totalMinor, "invalid_amount");
  String cur = currency(r.currency);
  return store.scoped(a, () -> {
   var prior = replay(a, r.commandId(), "STATEMENT_TOTAL", supplierId);
   if (prior != null) return prior;
   supplier(a, supplierId);
   return insert(a, "STATEMENT_TOTAL", supplierId, null, Map.of(), total, cur, false, r.commandId());
  });
 }

 // ---------------------------------------------------------------- supplier categories
 /** Edit a supplier category (drawn scedit): the new name and the item category it covers; the category row and history stay. */
 public Map<String, Object> editCategory(OperationWorkflow.Actor a, UUID categoryId, CategoryEditRequest r) {
  a.require("m21:configure");
  if (r == null || categoryId == null) throw new WorkflowViolation("invalid_procurement_form");
  command(r.commandId());
  String name = opt(r.name, 160), covers = opt(r.covers, 1000);
  if (name == null && covers == null) throw new WorkflowViolation("nothing_changed");
  Map<String, Object> f = new LinkedHashMap<>();
  if (name != null) f.put("name", name);
  if (covers != null) f.put("covers", covers);
  return store.scoped(a, () -> {
   var prior = replay(a, r.commandId(), "CATEGORY_EDIT", categoryId);
   if (prior != null) return prior;
   Long n = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.procurement_supplier_categories WHERE cell_id=? AND facility_id=?"
     + " AND category_id=?", Long.class, a.cell(), a.facility(), categoryId);
   if (n == null || n != 1) throw new WorkflowViolation("not_found");
   return insert(a, "CATEGORY_EDIT", categoryId, null, f, null, null, false, r.commandId());
  });
 }
 /** Item categories a supplier category may cover: the categories of the stores items (M22 stockClass or category). */
 public List<Map<String, Object>> itemCategories(OperationWorkflow.Actor a) {
  a.require("m21:read");
  return store.scoped(a, () -> jdbc.queryForList("SELECT DISTINCT COALESCE(NULLIF(fields->>'stockClass',''),fields->>'category') AS category"
    + " FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND module_id='M22' AND record_type='STOCK_ITEM'"
    + " AND COALESCE(NULLIF(fields->>'stockClass',''),NULLIF(fields->>'category','')) IS NOT NULL ORDER BY 1 LIMIT 200", a.cell(), a.facility()));
 }

 // ---------------------------------------------------------------- contracts
 private Map<String, Object> contract(OperationWorkflow.Actor a, UUID id) {
  if (id == null) throw new WorkflowViolation("not_found");
  var rows = jdbc.queryForList("SELECT c.valid_until,(SELECT max((f.fields->>'newEnd')::date) FROM medicuria_operations.procurement_office_forms f"
    + " WHERE f.cell_id=c.cell_id AND f.facility_id=c.facility_id AND f.subject_id=c.contract_id AND f.form_kind='CONTRACT_EXTEND') AS extended,"
    + "EXISTS(SELECT 1 FROM medicuria_operations.procurement_office_forms f WHERE f.cell_id=c.cell_id AND f.facility_id=c.facility_id"
    + " AND f.subject_id=c.contract_id AND f.form_kind='CONTRACT_END') AS ended"
    + " FROM medicuria_operations.procurement_supplier_contracts c WHERE c.cell_id=? AND c.facility_id=? AND c.contract_id=?",
    a.cell(), a.facility(), id);
  if (rows.size() != 1) throw new WorkflowViolation("not_found");
  return rows.getFirst();
 }
 /** Extend a contract (drawn ctext): a later end date with its reason. The signed contract row is never changed. */
 public Map<String, Object> extendContract(OperationWorkflow.Actor a, UUID contractId, ContractExtendRequest r) {
  a.require("m21:configure");
  if (r == null) throw new WorkflowViolation("invalid_procurement_form");
  command(r.commandId());
  var end = date(r.newEnd, "invalid_date");
  String reason = req(r.reason, 2000, "reason_required");
  return store.scoped(a, () -> {
   var prior = replay(a, r.commandId(), "CONTRACT_EXTEND", contractId);
   if (prior != null) return prior;
   var c = contract(a, contractId);
   if (Boolean.TRUE.equals(c.get("ended"))) throw new WorkflowViolation("contract_ended");
   var current = c.get("extended") != null ? ((java.sql.Date) c.get("extended")).toLocalDate() : ((java.sql.Date) c.get("valid_until")).toLocalDate();
   if (!end.isAfter(current)) throw new WorkflowViolation("end_not_later");
   return insert(a, "CONTRACT_EXTEND", contractId, null, Map.of("newEnd", end.toString(), "reason", reason), null, null, false, r.commandId());
  });
 }
 /** End a contract (drawn ctend): ended today with its reason, once. */
 public Map<String, Object> endContract(OperationWorkflow.Actor a, UUID contractId, ReasonRequest r) {
  a.require("m21:configure");
  if (r == null) throw new WorkflowViolation("invalid_procurement_form");
  command(r.commandId());
  String reason = req(r.reason, 2000, "reason_required");
  return store.scoped(a, () -> {
   var prior = replay(a, r.commandId(), "CONTRACT_END", contractId);
   if (prior != null) return prior;
   var c = contract(a, contractId);
   if (Boolean.TRUE.equals(c.get("ended"))) throw new WorkflowViolation("contract_ended");
   return insert(a, "CONTRACT_END", contractId, null, Map.of("reason", reason), null, null, false, r.commandId());
  });
 }

 // ---------------------------------------------------------------- three-way match
 /** Match (drawn match): the order, the goods accepted and the supplier invoice must agree within the hospital's
  * match_tolerance_percent. The person who recorded the invoice, or received the goods, cannot decide the match. */
 public Map<String, Object> match(OperationWorkflow.Actor a, UUID itemId, MatchRequest r) {
  a.require("m21:match");
  if (r == null || itemId == null) throw new WorkflowViolation("invalid_procurement_form");
  command(r.commandId());
  String note = opt(r.note, 2000);
  return store.scoped(a, () -> {
   var prior = replay(a, r.commandId(), "INVOICE_MATCH", itemId);
   if (prior != null) return payable(a, itemId, prior);
   var order = jdbc.queryForList("SELECT amount_minor,currency FROM medicuria_operations.procurement_orders WHERE cell_id=? AND facility_id=?"
     + " AND item_id=?", a.cell(), a.facility(), itemId);
   if (order.isEmpty()) throw new WorkflowViolation("order_not_found");
   var inv = jdbc.queryForList("SELECT invoice_ref,amount_minor,currency,recorded_by FROM medicuria_operations.procurement_invoices"
     + " WHERE cell_id=? AND facility_id=? AND item_id=?", a.cell(), a.facility(), itemId);
   if (inv.isEmpty()) throw new WorkflowViolation("supplier_invoice_not_recorded");
   Long done = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.procurement_office_forms WHERE cell_id=? AND facility_id=?"
     + " AND subject_id=? AND form_kind='INVOICE_MATCH' AND fields->>'outcome'='MATCHED'", Long.class, a.cell(), a.facility(), itemId);
   if (done != null && done > 0) throw new WorkflowViolation("already_matched");
   boolean one = single(a);
   Long received = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.procurement_receipts WHERE cell_id=? AND facility_id=?"
     + " AND item_id=? AND received_by=?", Long.class, a.cell(), a.facility(), itemId, a.actor());
   if (!one && received != null && received > 0) throw new WorkflowViolation("match_segregation_denied");
   long ordered = ((Number) order.getFirst().get("amount_minor")).longValue();
   long accepted = ProcurementGuards.acceptedMinor(jdbc, a.cell(), a.facility(), itemId);
   var v = inv.getFirst();
   long invoiced = ((Number) v.get("amount_minor")).longValue();
   long tol = FacilitySettings.number(jdbc, a.cell(), a.facility(), "M21", "match_tolerance_percent");
   long diff = Math.abs(invoiced - accepted);
   boolean sameCurrency = String.valueOf(v.get("currency")).trim().equals(String.valueOf(order.getFirst().get("currency")).trim());
   boolean within = sameCurrency && accepted > 0 && accepted <= ordered && (ordered == 0 ? diff == 0 : diff * 100 <= ordered * tol);
   Map<String, Object> f = new LinkedHashMap<>();
   f.put("outcome", within ? "MATCHED" : "DIFFERENCE");
   f.put("invoiceRef", v.get("invoice_ref"));
   f.put("orderedMinor", ordered); f.put("acceptedMinor", accepted); f.put("invoiceMinor", invoiced);
   f.put("differenceMinor", diff); f.put("tolerancePercent", tol);
   if (note != null) f.put("note", note);
   // The counterpart is the person who recorded the invoice: insert() refuses them, unless the hospital allows one person.
   var saved = insert(a, "INVOICE_MATCH", itemId, (UUID) v.get("recorded_by"), f, invoiced, String.valueOf(v.get("currency")).trim(), false, r.commandId());
   if (within && SecondPerson.oneMay(jdbc, a, "M21", SecondPerson.INVOICE)
     && Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.items WHERE id=? AND created_by=?) OR ?",
      Boolean.class, itemId, a.actor(), a.actor().equals(v.get("recorded_by")))))
    SecondPerson.audit(jdbc, a, "M21", itemId, "INVOICE_MATCHED_WITHOUT_SECOND_PERSON", r.commandId(), "match|" + saved.get("formId"));
   return payable(a, itemId, saved);
  });
 }
 /**
  * Says with the match whether the payment may follow. The person who asked for the goods could always decide a match here, but that match does not
  * open the payment while the hospital wants a second person: they are told, instead of the cashier being refused later.
  */
 private Map<String, Object> payable(OperationWorkflow.Actor a, UUID itemId, Map<String, Object> form) {
  if (!String.valueOf(form.get("fields")).contains("\"outcome\": \"MATCHED\"")) return form;
  form.put("paymentMayFollow", FacilitySettings.number(jdbc, a.cell(), a.facility(), "M21", "supplier_payment_needs_match") == 0
    || ProcurementGuards.matchStands(jdbc, a.cell(), a.facility(), itemId));
  return form;
 }

 // ---------------------------------------------------------------- quotations
 /** Add quotation (drawn addq): the supplier's total (V021 quotation register, valid for quotation_validity_days) and its delivery days.
  * The person entering it states they have no personal interest in the supplier. */
 public Map<String, Object> addQuotation(OperationWorkflow.Actor a, UUID itemId, QuotationRequest r) {
  a.require("m21:create");
  if (r == null || itemId == null || r.supplierId == null) throw new WorkflowViolation("invalid_quotation");
  command(r.commandId());
  if (!Boolean.TRUE.equals(r.noInterest)) throw new WorkflowViolation("confirm_required");
  long total = money(r.totalMinor, "invalid_quotation");
  String cur = currency(r.currency);
  if (r.deliveryDays == null || r.deliveryDays < 0 || r.deliveryDays > 365) throw new WorkflowViolation("invalid_quotation");
  return store.scoped(a, () -> {
   var prior = replay(a, r.commandId(), "QUOTATION_TERMS", itemId);
   if (prior != null) return prior;
   long days = FacilitySettings.number(jdbc, a.cell(), a.facility(), "M21", "quotation_validity_days");
   String until = jdbc.queryForObject("SELECT (medicuria_operations.hospital_today() + ?::int)::text", String.class, (int) days);
   String quoteRef = "Q-" + r.commandId().toString().replace("-", "").substring(0, 16).toUpperCase(Locale.ROOT);
   ext.recordQuotation(a, itemId, new ProcurementExtService.QuotationRequest(r.supplierId, quoteRef, total, cur, until, derived(r.commandId(), "quote")));
   Map<String, Object> f = new LinkedHashMap<>();
   f.put("supplierId", r.supplierId.toString()); f.put("quoteRef", quoteRef); f.put("deliveryDays", r.deliveryDays);
   f.put("noPersonalInterest", true); f.put("validUntil", until);
   return insert(a, "QUOTATION_TERMS", itemId, null, f, total, cur, false, r.commandId());
  });
 }
 /** Choose (drawn choose): the quotation the order will follow, with the reason, payment terms and tax. Before any order exists. */
 public Map<String, Object> chooseQuotation(OperationWorkflow.Actor a, UUID itemId, ChoiceRequest r) {
  a.require("m21:order");
  if (r == null || itemId == null || r.supplierId == null) throw new WorkflowViolation("invalid_procurement_form");
  command(r.commandId());
  String reason = req(r.reason, 2000, "reason_required");
  String terms = opt(r.paymentTerms, 80);
  if (r.taxPercent != null && (r.taxPercent < 0 || r.taxPercent > 100)) throw new WorkflowViolation("invalid_tax");
  return store.scoped(a, () -> {
   var prior = replay(a, r.commandId(), "QUOTATION_CHOICE", itemId);
   if (prior != null) return prior;
   Long ordered = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.procurement_orders WHERE cell_id=? AND facility_id=? AND item_id=?",
     Long.class, a.cell(), a.facility(), itemId);
   if (ordered != null && ordered > 0) throw new WorkflowViolation("quotations_closed");
   var q = jdbc.queryForList("SELECT quote_ref,amount_minor,currency FROM medicuria_operations.procurement_quotations WHERE cell_id=? AND facility_id=?"
     + " AND item_id=? AND supplier_ref=?", a.cell(), a.facility(), itemId, r.supplierId);
   if (q.isEmpty()) throw new WorkflowViolation("quotation_not_found");
   Map<String, Object> f = new LinkedHashMap<>();
   f.put("supplierId", r.supplierId.toString()); f.put("quoteRef", q.getFirst().get("quote_ref")); f.put("reason", reason);
   if (terms != null) f.put("paymentTerms", terms);
   if (r.taxPercent != null) f.put("taxPercent", r.taxPercent);
   return insert(a, "QUOTATION_CHOICE", itemId, null, f, ((Number) q.getFirst().get("amount_minor")).longValue(),
     String.valueOf(q.getFirst().get("currency")).trim(), false, r.commandId());
  });
 }

 // ---------------------------------------------------------------- purchase orders
 private UUID orderer(OperationWorkflow.Actor a, UUID itemId) {
  var o = jdbc.queryForList("SELECT 1 FROM medicuria_operations.procurement_orders WHERE cell_id=? AND facility_id=? AND item_id=?",
    a.cell(), a.facility(), itemId);
  if (o.isEmpty()) throw new WorkflowViolation("order_not_found");
  var who = jdbc.queryForList("SELECT actor_id FROM medicuria_operations.audit_events WHERE cell_id=? AND facility_id=? AND item_id=?"
    + " AND action='ORDER' ORDER BY occurred_at DESC LIMIT 1", a.cell(), a.facility(), itemId);
  return who.isEmpty() ? null : (UUID) who.getFirst().get("actor_id");
 }
 private boolean decided(OperationWorkflow.Actor a, UUID itemId, String kinds) {
  Long n = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.procurement_office_forms WHERE cell_id=? AND facility_id=?"
    + " AND subject_id=? AND form_kind = ANY(string_to_array(?,','))", Long.class, a.cell(), a.facility(), itemId, kinds);
  return n != null && n > 0;
 }
 /** Approve order / Reject (drawn pook / pono): once per order, by someone other than the person who placed it. */
 public Map<String, Object> decideOrder(OperationWorkflow.Actor a, UUID itemId, DecisionRequest r) {
  a.require("m21:approve");
  if (r == null || r.accept == null || itemId == null) throw new WorkflowViolation("invalid_procurement_form");
  command(r.commandId());
  String note = opt(r.note, 2000);
  if (!r.accept && note == null) throw new WorkflowViolation("reason_required");
  String kind = r.accept ? "ORDER_APPROVAL" : "ORDER_REJECTION";
  return store.scoped(a, () -> {
   var prior = replay(a, r.commandId(), kind, itemId);
   if (prior != null) return prior;
   UUID by = orderer(a, itemId);
   if (decided(a, itemId, "ORDER_APPROVAL,ORDER_REJECTION,ORDER_CANCEL")) throw new WorkflowViolation("invalid_transition");
   // Goods that arrived are settled by refusing or returning them, never by rejecting their order afterwards.
   if (!r.accept) received(a, itemId);
   Map<String, Object> f = note == null ? Map.of() : Map.of("note", note);
   var form = insert(a, kind, itemId, by, f, null, null, false, r.commandId());
   // A rejected order buys nothing and cannot be cancelled any more, so its budget is given back here.
   if (!r.accept) releaseBudget(a, itemId, form, r.commandId());
   return form;
  });
 }
 private void received(OperationWorkflow.Actor a, UUID itemId) {
  Long got = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.procurement_receipts WHERE cell_id=? AND facility_id=? AND item_id=?",
    Long.class, a.cell(), a.facility(), itemId);
  if (got != null && got > 0) throw new WorkflowViolation("order_received");
 }
 /** Gives back the budget of an order that buys nothing (rejected or cancelled), in the transaction of that decision. */
 private void releaseBudget(OperationWorkflow.Actor a, UUID itemId, Map<String, Object> form, UUID command) {
  // The budget the order held is given back (V981): an append-only release row, and released_minor only goes up.
  var held = jdbc.queryForList("SELECT cost_centre,currency,amount_minor FROM medicuria_operations.procurement_budget_commitments"
    + " WHERE cell_id=? AND facility_id=? AND item_id=?", a.cell(), a.facility(), itemId);
  if (!held.isEmpty()) {
   var h = held.getFirst();
   long amt = ((Number) h.get("amount_minor")).longValue();
   jdbc.update("INSERT INTO medicuria_operations.procurement_budget_releases(release_id,cell_id,facility_id,item_id,cost_centre,currency,"
     + "amount_minor,form_id,released_by) VALUES(?,?,?,?,?,?,?,?,?)", UUID.randomUUID(), a.cell(), a.facility(), itemId, h.get("cost_centre"),
     h.get("currency"), amt, UUID.fromString(String.valueOf(form.get("formId"))), a.actor());
   if (jdbc.update("UPDATE medicuria_operations.procurement_budgets SET released_minor=released_minor+? WHERE cell_id=? AND facility_id=?"
     + " AND cost_centre=? AND currency=?", amt, a.cell(), a.facility(), h.get("cost_centre"), h.get("currency")) != 1)
    throw new WorkflowViolation("downstream_state_inconsistent");
   audit(a, "BUDGET_RELEASED", command, UUID.fromString(String.valueOf(form.get("formId"))), itemId,
     "budget-release|" + itemId + "|" + h.get("cost_centre") + "|" + h.get("currency") + "|" + amt);
  }
 }
 /** Cancel order (drawn pocancel): while nothing has been received, with its reason. The order and its amounts stay as recorded. */
 public Map<String, Object> cancelOrder(OperationWorkflow.Actor a, UUID itemId, ReasonRequest r) {
  a.require("m21:order");
  if (r == null || itemId == null) throw new WorkflowViolation("invalid_procurement_form");
  command(r.commandId());
  String reason = req(r.reason, 2000, "reason_required");
  return store.scoped(a, () -> {
   var prior = replay(a, r.commandId(), "ORDER_CANCEL", itemId);
   if (prior != null) return prior;
   orderer(a, itemId);
   if (decided(a, itemId, "ORDER_REJECTION,ORDER_CANCEL")) throw new WorkflowViolation("invalid_transition");
   received(a, itemId);
   var form = insert(a, "ORDER_CANCEL", itemId, null, Map.of("reason", reason), null, null, false, r.commandId());
   releaseBudget(a, itemId, form, r.commandId());
   return form;
  });
 }

 // ---------------------------------------------------------------- purchase requisitions
 /** New requisition (drawn newpr): one or more stores items (at most 50) in purchase packs at an estimated price, with the reason. The requisition
  * (M21 REQUISITION, generic store) and its lines (V020, frozen once ordered) are recorded in one transaction; it then follows the
  * requisition workflow (submit, approve). */
 public Map<String, Object> newRequisition(OperationWorkflow.Actor who, RequisitionRequest r) {
  // Who may raise a requisition is the hospital's pick of jobs (M21 stock_requisition_jobs); the person carries the rights to create and to send it for this call.
  var a = StockApprovers.raiser(store, jdbc, who);
  if (r == null || r.stockItemId == null) throw new WorkflowViolation("item_required");
  command(r.commandId());
  String reason = req(r.reason, 2000, "reason_required");
  String cur = currency(r.currency);
  if (r.packs == null || r.packs < 1 || r.packs > 1_000_000) throw new WorkflowViolation("invalid_lines");
  long p1 = money(r.pricePerPackMinor, "invalid_lines");
  boolean two = r.stockItemId2 != null;
  if (!two && (r.packs2 != null || r.pricePerPack2Minor != null)) throw new WorkflowViolation("item_required");
  if (two && (r.packs2 == null || r.packs2 < 1 || r.packs2 > 1_000_000 || r.stockItemId2.equals(r.stockItemId))) throw new WorkflowViolation("invalid_lines");
  long p2 = two ? money(r.pricePerPack2Minor, "invalid_lines") : 0;
  // Lines after the second one (moreLines): each its own item, never one item on two lines.
  List<RequisitionLine> more = r.moreLines == null ? List.of() : r.moreLines;
  if (!more.isEmpty() && !two) throw new WorkflowViolation("item_required");
  if (more.size() > 48) throw new WorkflowViolation("invalid_lines");
  Set<UUID> ids = new LinkedHashSet<>();
  ids.add(r.stockItemId);
  if (two) ids.add(r.stockItemId2);
  long sum = Math.addExact(Math.multiplyExact(r.packs, p1), two ? Math.multiplyExact(r.packs2, p2) : 0L);
  for (RequisitionLine m : more) {
   if (m == null || m.stockItemId() == null) throw new WorkflowViolation("item_required");
   if (m.packs() == null || m.packs() < 1 || m.packs() > 1_000_000 || !ids.add(m.stockItemId())) throw new WorkflowViolation("invalid_lines");
   sum = Math.addExact(sum, Math.multiplyExact(m.packs(), money(m.pricePerPackMinor(), "invalid_lines")));
  }
  final long total = sum;
  return store.scoped(a, () -> {
   var titles = jdbc.queryForList("SELECT id,fields->>'title' AS title FROM medicuria_operations.items WHERE cell_id=? AND facility_id=?"
     + " AND module_id='M22' AND record_type='STOCK_ITEM' AND id = ANY(?::uuid[])", a.cell(), a.facility(),
     (Object) ids.stream().map(UUID::toString).toArray(String[]::new));
   if (titles.size() != ids.size()) throw new WorkflowViolation("item_not_found");
   String first = titles.stream().filter(t -> r.stockItemId.equals(t.get("id"))).map(t -> String.valueOf(t.get("title"))).findFirst().orElse("");
   String title = ("Requisition: " + first + (ids.size() > 1 ? " +" + (ids.size() - 1) : ""));
   if (title.length() > 240) title = title.substring(0, 240);
   Map<String, Object> fields = new LinkedHashMap<>();
   fields.put("title", title); fields.put("description", reason); fields.put("currency", cur); fields.put("amountMinor", total);
   // Cost centre: the department chosen in the form, otherwise the requester's own (their stores request unit, M22); the supplier is
   // chosen at the quotation stage. A chosen one must be a department of this hospital or have a budget.
   String chosen = opt(r.costCentre, 160);
   if (chosen != null && !Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.stock_request_units WHERE cell_id=? AND facility_id=? AND unit_code=? AND active)"
     + " OR EXISTS(SELECT 1 FROM medicuria_operations.procurement_budgets WHERE cell_id=? AND facility_id=? AND cost_centre=?)", Boolean.class,
     a.cell(), a.facility(), chosen, a.cell(), a.facility(), chosen))) throw new WorkflowViolation("department_not_found");
   String centre = chosen != null ? chosen : requesterUnit(a);
   if (centre != null) fields.put("costCentre", centre);
   // The requester's own record comes back from the command itself, so the right to read all of procurement is not asked for. A retry after a
   // lost reply finds it already sent (its lines are frozen then): nothing is written again and the same requisition is answered.
   var now = store.createOrCurrent(a, "M21", new OperationsApi.NewItem("REQUISITION", fields, derived(r.commandId(), "requisition")));
   List<ProcurementService.LineInput> lines = new ArrayList<>();
   lines.add(new ProcurementService.LineInput(1, null, r.packs, p1, null, r.stockItemId, packUnit(a, r.stockItemId)));
   if (two) lines.add(new ProcurementService.LineInput(2, null, r.packs2, p2, null, r.stockItemId2, packUnit(a, r.stockItemId2)));
   for (RequisitionLine m : more) lines.add(new ProcurementService.LineInput(lines.size() + 1, null, m.packs(), m.pricePerPackMinor(), null, m.stockItemId(), packUnit(a, m.stockItemId())));
   if ("DRAFT".equals(now.status())) {
    procurement.recordLines(a, now.id(), new ProcurementService.LinesRequest(lines, derived(r.commandId(), "lines")));
    // Submitted at once when the requester may submit and a cost centre is known (shortest path); otherwise it stays a draft.
    if (centre != null && a.permissions().contains("m21:submit")) now = store.transition(a, "M21", now.id(),
      new OperationsApi.TransitionItem("SUBMIT", now.version(), Map.of(), derived(r.commandId(), "submit")));
   }
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("itemId", now.id().toString()); out.put("status", now.status()); out.put("costCentre", centre); out.put("title", title);
   out.put("amountMinor", total); out.put("currency", cur); out.put("lines", lines.size());
   return out;
  });
 }

 /** The unit an item is bought in, when its settings turn packs into issue units; null leaves the item's own unit. Without it packs would be received as single pieces. */
 private String packUnit(OperationWorkflow.Actor a, UUID stockItemId) {
  var u = jdbc.queryForList("SELECT purchase_unit FROM medicuria_operations.stock_item_profiles WHERE cell_id=? AND facility_id=? AND item_id=?"
    + " AND pack_factor IS NOT NULL AND btrim(purchase_unit)<>'' AND purchase_unit IS DISTINCT FROM issue_unit", String.class, a.cell(), a.facility(), stockItemId);
  return u.isEmpty() ? null : u.getFirst();
 }
 /** The requester's department code (first stores request unit they belong to), or null. */
 private String requesterUnit(OperationWorkflow.Actor a) {
  if (!a.permissions().contains("m22:request")) return null;
  var list = units.requestUnits(a);
  return list.isEmpty() ? null : String.valueOf(list.getFirst().get("unitCode"));
 }

 // ---------------------------------------------------------------- reads
 public List<Map<String, Object>> list(OperationWorkflow.Actor a, String kind, UUID subjectId, int limit) {
  a.require("m21:read");
  StockOfficeService.bounded(limit);
  if (kind != null && !kind.matches("[A-Z_]{1,32}")) throw new WorkflowViolation("invalid_procurement_form");
  return store.scoped(a, () -> jdbc.queryForList(SELECT + " WHERE cell_id=? AND facility_id=? AND (?::text IS NULL OR form_kind=?)"
    + " AND (?::uuid IS NULL OR subject_id=?) ORDER BY recorded_at DESC LIMIT ?", a.cell(), a.facility(), kind, kind, subjectId, subjectId, limit));
 }
}
