package org.medicuria.operations.billing;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * Automatic charge capture and the cashier work lists. A billable service is stored once per (source kind, source record). It is charged only
 * through an ACTIVE service mapping and the ACTIVE tariff of that charge code, using the same openAccount and capture commands as a person, so
 * every rule there applies. Anything that cannot be priced stays UNPRICED with its reason. Charges stay CALCULATED: posting, invoicing,
 * issue and discounts keep their own permissions and two-person rules.
 */
@Service
public class ChargeCaptureService {
 /** Service principal of the capture worker. Not a person; it can only open accounts and capture charges. */
 static final UUID CAPTURE_PRINCIPAL=new UUID(0L,0x19CL);
 public record Item(String sourceKind,UUID sourceRef,String sourceCode,String sourceLabel,UUID patientRef,UUID encounterRef,BigDecimal quantity,Instant occurredAt){}

 private final BillingCore core;
 private final BillingService billing;
 public ChargeCaptureService(BillingCore core,BillingService billing){this.core=core;this.billing=billing;}

 static OperationWorkflow.Actor principal(UUID cell,UUID facility){
  return new OperationWorkflow.Actor(CAPTURE_PRINCIPAL,cell,facility,Set.of("m19:capture"));
 }

 /** Idempotent: a service already stored is left as it is. */
 public boolean record(UUID cell,UUID facility,Item i){
  OperationWorkflow.Actor a=principal(cell,facility);
  return core.scoped(a,()->core.jdbc.update("INSERT INTO medicuria_operations.m19_billable_items(cell_id,facility_id,source_kind,source_ref,source_code,source_label,patient_ref,encounter_ref,quantity,occurred_at) "+
   "VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",cell,facility,i.sourceKind(),i.sourceRef(),cut(i.sourceCode(),80),cut(i.sourceLabel(),200),i.patientRef(),i.encounterRef(),i.quantity(),
   java.sql.Timestamp.from(i.occurredAt()))>0);
 }
 /** Which of these source records of one kind are already stored. Read-only; lets a run skip the overlap it has already stored. */
 public Set<UUID> known(UUID cell,UUID facility,String kind,List<UUID> refs){
  if(refs.isEmpty())return Set.of();
  OperationWorkflow.Actor a=principal(cell,facility);
  return new HashSet<>(core.scoped(a,()->core.jdbc.queryForList("SELECT source_ref FROM medicuria_operations.m19_billable_items WHERE cell_id=? AND facility_id=? AND source_kind=? AND source_ref=ANY(?::uuid[])",
   UUID.class,cell,facility,kind,refs.stream().map(UUID::toString).toArray(String[]::new))));
 }
 private static String cut(String s,int max){return s.length()>max?s.substring(0,max):s;}

 /** Tries to charge up to {@code max} unpriced items, the ones not tried for longest first. Returns how many were charged. */
 public int price(UUID cell,UUID facility,int max){
  OperationWorkflow.Actor a=principal(cell,facility);
  // Governed M19 setting charge_capture_unpriced_retry_minutes (default 5): an item that could not be priced keeps its UNPRICED status and
  // reason on the cashier's list and is tried again after that pause, instead of on every run. Never-tried items are always taken first.
  List<Map<String,Object>> items=core.scoped(a,()->{
   long retry=org.medicuria.operations.FacilitySettings.number(core.jdbc,cell,facility,"M19","charge_capture_unpriced_retry_minutes");
   return core.jdbc.queryForList("SELECT source_kind,source_ref,source_code,patient_ref,encounter_ref,quantity FROM medicuria_operations.m19_billable_items "+
    "WHERE cell_id=? AND facility_id=? AND status='UNPRICED' AND (tried_at IS NULL OR tried_at<=clock_timestamp()-make_interval(mins=>?)) ORDER BY tried_at NULLS FIRST,occurred_at LIMIT ?",cell,facility,(int)retry,max);
  });
  int charged=0;
  for(Map<String,Object> item:items){
   String reason;
   try{charge(a,item);charged++;continue;}
   catch(BillingException e){reason=e.getMessage();}
   String why=cut(reason,80);
   core.scoped(a,()->core.jdbc.update("UPDATE medicuria_operations.m19_billable_items SET reason=?,tried_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND source_kind=? AND source_ref=? AND status='UNPRICED'",
    why,cell,facility,item.get("source_kind"),item.get("source_ref")));
  }
  return charged;
 }

 private record Plan(UUID existingCharge,String chargeCode,String currency,UUID accountId){}

 private void charge(OperationWorkflow.Actor a,Map<String,Object> item){
  String kind=(String)item.get("source_kind"),ref=item.get("source_ref").toString();
  UUID patient=(UUID)item.get("patient_ref"),encounter=(UUID)item.get("encounter_ref");
  boolean arrival=ConsultationFeeService.KIND.equals(kind);
  Plan plan=core.scoped(a,()->{
   // A charge already made for this record (an earlier pass that stopped half way) is linked, never repeated.
   List<UUID> done=core.jdbc.queryForList("SELECT charge_id FROM medicuria_operations.m19_charges WHERE cell_id=? AND facility_id=? AND source_kind=? AND source_ref=? ORDER BY created_at LIMIT 1",UUID.class,a.cell(),a.facility(),kind,ref);
   if(!done.isEmpty())return new Plan(done.getFirst(),null,null,null);
   List<Map<String,Object>> m=core.jdbc.queryForList("SELECT c.code,c.currency FROM medicuria_operations.m19_service_tariffs s JOIN medicuria_operations.m19_charge_codes c ON c.cell_id=s.cell_id AND c.facility_id=s.facility_id AND c.code=s.charge_code AND c.status='ACTIVE' "+
    "WHERE s.cell_id=? AND s.facility_id=? AND s.source_kind=? AND s.source_code=? AND s.status='ACTIVE'",a.cell(),a.facility(),kind,item.get("source_code"));
   if(m.isEmpty())throw BillingException.notConfigured("service_not_mapped");
   String code=(String)m.getFirst().get("code"),currency=m.getFirst().get("currency").toString().trim();
   // Checked before an account is opened, so a service without a price leaves no empty account behind.
   if(!Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.m19_tariff_prices WHERE cell_id=? AND facility_id=? AND charge_code=? AND status='ACTIVE' AND effective_from<=clock_timestamp() AND (effective_until IS NULL OR effective_until>clock_timestamp()))",Boolean.class,a.cell(),a.facility(),code)))
    throw BillingException.notConfigured("tariff_not_configured");
   // A consultation fee belongs to the account of its visit (the triage case), so M19 answers the clearance of that visit.
   List<UUID> open=arrival
    ?core.jdbc.queryForList("SELECT account_id FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND visit_ref=? AND patient_ref=? AND status='OPEN'",UUID.class,a.cell(),a.facility(),item.get("source_ref"),patient)
    :core.jdbc.queryForList("SELECT account_id FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND patient_ref=? AND encounter_ref IS NOT DISTINCT FROM ?::uuid AND status='OPEN'",UUID.class,a.cell(),a.facility(),patient,encounter);
   return new Plan(null,code,currency,open.isEmpty()?null:open.getFirst());
  });
  UUID chargeId=plan.existingCharge();
  if(chargeId==null){
   BigDecimal q=(BigDecimal)item.get("quantity");int quantity;
   try{quantity=q.intValueExact();}catch(ArithmeticException e){throw BillingException.notConfigured("quantity_not_whole");}
   UUID account=plan.accountId();
   if(account==null){
    Map<String,Object> body=new LinkedHashMap<>();
    body.put("patientRef",patient.toString());if(encounter!=null)body.put("encounterRef",encounter.toString());body.put("currency",plan.currency());
    if(arrival)body.put("visitRef",ref);
    account=UUID.fromString((String)billing.openAccount(new Cmd(a,id("account|"+kind+"|"+ref+"|"+plan.currency())),body).get("accountId"));
   }
   Map<String,Object> body=new LinkedHashMap<>();
   body.put("accountId",account.toString());body.put("chargeCode",plan.chargeCode());body.put("quantity",quantity);body.put("sourceKind",kind);body.put("sourceRef",ref);
   chargeId=UUID.fromString((String)billing.capture(new Cmd(a,id("charge|"+kind+"|"+ref+"|"+account+"|"+plan.chargeCode())),body).get("chargeId"));
  }
  UUID done=chargeId;
  core.scoped(a,()->core.jdbc.update("UPDATE medicuria_operations.m19_billable_items SET status='CHARGED',charge_id=?,reason=NULL,tried_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND source_kind=? AND source_ref=?",done,a.cell(),a.facility(),kind,item.get("source_ref")));
 }
 private static UUID id(String s){return UUID.nameUUIDFromBytes(("m19-capture|"+s).getBytes(java.nio.charset.StandardCharsets.UTF_8));}

 // ------------------------------------------------------------------ display names, for patients with billing items only
 public List<UUID> patientsNeedingNames(UUID cell,UUID facility,int max){
  OperationWorkflow.Actor a=principal(cell,facility);
  return core.scoped(a,()->{
   // Governed M19 setting patient_name_refresh_minutes (default 15).
   long refresh=org.medicuria.operations.FacilitySettings.number(core.jdbc,cell,facility,"M19","patient_name_refresh_minutes");
   return core.jdbc.queryForList("SELECT p.patient_ref FROM (SELECT patient_ref FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND status='OPEN' "+
   "UNION SELECT patient_ref FROM medicuria_operations.m19_billable_items WHERE cell_id=? AND facility_id=? AND status='UNPRICED') p "+
   "LEFT JOIN medicuria_operations.m19_patient_labels l ON l.cell_id=? AND l.facility_id=? AND l.patient_ref=p.patient_ref "+
   "WHERE l.patient_ref IS NULL OR l.refreshed_at<clock_timestamp()-make_interval(mins=>?) ORDER BY l.refreshed_at NULLS FIRST LIMIT ?",UUID.class,cell,facility,cell,facility,cell,facility,(int)refresh,max);
  });
 }
 public void label(UUID cell,UUID facility,UUID patient,String name){
  OperationWorkflow.Actor a=principal(cell,facility);
  core.scoped(a,()->core.jdbc.update("INSERT INTO medicuria_operations.m19_patient_labels(cell_id,facility_id,patient_ref,display_name) VALUES(?,?,?,?) "+
   "ON CONFLICT(cell_id,facility_id,patient_ref) DO UPDATE SET display_name=EXCLUDED.display_name,refreshed_at=clock_timestamp()",cell,facility,patient,cut(name,200)));
 }

 // ------------------------------------------------------------------ cashier work lists (complete, paged)
 private static final String NAME_JOIN="LEFT JOIN medicuria_operations.m19_patient_labels l ON l.cell_id=%1$s.cell_id AND l.facility_id=%1$s.facility_id AND l.patient_ref=%1$s.patient_ref ";

 /** Every issued invoice with a balance, oldest first. */
 public Map<String,Object> unpaid(OperationWorkflow.Actor a,int offset,int limit){
  return page(a,offset,limit,"UNPAID_INVOICES",
   "FROM medicuria_operations.m19_invoices i JOIN medicuria_operations.m19_accounts a ON a.cell_id=i.cell_id AND a.facility_id=i.facility_id AND a.account_id=i.account_id "+NAME_JOIN.formatted("a")+
   "WHERE i.cell_id=? AND i.facility_id=? AND i.status='ISSUED'",
   "SELECT i.invoice_id AS \"invoiceId\",i.account_id AS \"accountId\",a.patient_ref AS \"patientRef\",l.display_name AS \"patientName\",i.invoice_number AS \"invoiceNumber\",i.currency,i.total_minor AS \"totalMinor\","+
   "(i.total_minor-i.paid_minor-i.payer_allocated_minor-i.credited_minor) AS \"patientDueMinor\",i.issued_at AS \"issuedAt\" ","ORDER BY i.issued_at,i.invoice_id");
 }
 /** Charges not yet on an invoice. */
 public Map<String,Object> uninvoiced(OperationWorkflow.Actor a,int offset,int limit){
  return page(a,offset,limit,"UNINVOICED_CHARGES",
   "FROM medicuria_operations.m19_charges c JOIN medicuria_operations.m19_accounts a ON a.cell_id=c.cell_id AND a.facility_id=c.facility_id AND a.account_id=c.account_id "+NAME_JOIN.formatted("a")+
   "WHERE c.cell_id=? AND c.facility_id=? AND c.status IN('CALCULATED','POSTED')",
   "SELECT c.charge_id AS \"chargeId\",c.account_id AS \"accountId\",a.patient_ref AS \"patientRef\",l.display_name AS \"patientName\",c.description,c.quantity,c.currency,(c.net_minor+c.tax_minor) AS \"amountMinor\",c.status,c.created_at AS \"createdAt\" ",
   "ORDER BY c.created_at,c.charge_id");
 }
 /**
  * What each OPEN account still owes, for the patient folios: charges not yet on an invoice ("unbilled") and the patient share still due on
  * ISSUED invoices ("billed due"). {@code unclearedOnly} keeps the accounts with something owed. M19 does not know admissions, wards or beds,
  * so no admission state is reported here.
  */
 public Map<String,Object> patientDebt(OperationWorkflow.Actor a,boolean unclearedOnly,int offset,int limit){
  String c="WHERE x.cell_id=a.cell_id AND x.facility_id=a.facility_id AND x.account_id=a.account_id ";
  return page(a,offset,limit,"PATIENT_DEBT",
   "FROM medicuria_operations.m19_accounts a CROSS JOIN LATERAL (SELECT "+
    "(SELECT COALESCE(sum(x.net_minor+x.tax_minor),0) FROM medicuria_operations.m19_charges x "+c+"AND x.status IN('CALCULATED','POSTED')) AS wip,"+
    "(SELECT COALESCE(sum(x.total_minor-x.paid_minor-x.payer_allocated_minor-x.credited_minor),0) FROM medicuria_operations.m19_invoices x "+c+"AND x.status='ISSUED') AS due) d "+
   NAME_JOIN.formatted("a")+
   "WHERE a.cell_id=? AND a.facility_id=? AND a.status='OPEN'"+(unclearedOnly?" AND d.wip+d.due>0":""),
   "SELECT a.account_id AS \"accountId\",a.patient_ref AS \"patientRef\",l.display_name AS \"patientName\",a.encounter_ref AS \"encounterRef\",a.currency,a.created_at AS \"openedAt\","+
   "d.wip AS \"unbilledWipMinor\",d.due AS \"billedDueMinor\",(d.wip+d.due) AS \"outstandingDebtMinor\",(d.wip+d.due=0) AS cleared ",
   "ORDER BY (d.wip+d.due) DESC,a.created_at,a.account_id");
 }
 /** Services that could not be priced. */
 public Map<String,Object> unpriced(OperationWorkflow.Actor a,int offset,int limit){
  return page(a,offset,limit,"UNPRICED_ITEMS",
   "FROM medicuria_operations.m19_billable_items b "+NAME_JOIN.formatted("b")+"WHERE b.cell_id=? AND b.facility_id=? AND b.status='UNPRICED'",
   "SELECT b.source_kind AS \"sourceKind\",b.source_ref AS \"sourceRef\",b.source_code AS \"sourceCode\",b.source_label AS \"sourceLabel\",b.patient_ref AS \"patientRef\",l.display_name AS \"patientName\",b.quantity,b.reason,b.occurred_at AS \"occurredAt\" ",
   "ORDER BY b.occurred_at,b.source_ref");
 }
 private Map<String,Object> page(OperationWorkflow.Actor a,int offset,int limit,String list,String from,String select,String order){
  a.require("m19:read");
  if(offset<0||limit<1||limit>200)throw BillingException.bad("invalid_limit");
  return core.scoped(a,()->{
   long total=core.jdbc.queryForObject("SELECT count(*) "+from,Long.class,a.cell(),a.facility());
   List<Map<String,Object>> items=core.jdbc.queryForList(select+from+" "+order+" LIMIT ? OFFSET ?",a.cell(),a.facility(),limit,offset);
   // Reading patient names is a disclosure: it is recorded with who read which list and a digest of the patients shown.
   List<String> named=items.stream().filter(x->x.get("patientName")!=null).map(x->x.get("patientRef").toString()).distinct().sorted().toList();
   if(!named.isEmpty())core.event(new Cmd(a,UUID.randomUUID()),"PATIENT_LABELS",a.facility(),"DISCLOSED",null,null,null,Map.of("list",list,"patients",named));
   return Map.of("total",total,"offset",offset,"items",items);
  });
 }
}
