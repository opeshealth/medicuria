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
 /** An automatic charge {@code c} the cashier may collect at once: priced by the capture service, no discount waiting for a decision. An arrival's fee has its own path. */
 static final String READY="(c.status='CALCULATED' AND c.created_by='"+CAPTURE_PRINCIPAL+"'::uuid AND c.source_kind<>'"+ConsultationFeeService.KIND+"' AND c.discount_request_status IS DISTINCT FROM 'PENDING')";
 public record Item(String sourceKind,UUID sourceRef,String sourceCode,String sourceLabel,UUID patientRef,UUID encounterRef,BigDecimal quantity,Instant occurredAt,UUID prescriptionRef){
  public Item(String sourceKind,UUID sourceRef,String sourceCode,String sourceLabel,UUID patientRef,UUID encounterRef,BigDecimal quantity,Instant occurredAt){this(sourceKind,sourceRef,sourceCode,sourceLabel,patientRef,encounterRef,quantity,occurredAt,null);}
 }

 private static final org.slf4j.Logger LOG=org.slf4j.LoggerFactory.getLogger(ChargeCaptureService.class);
 private final BillingCore core;
 private final BillingService billing;
 public ChargeCaptureService(BillingCore core,BillingService billing){this.core=core;this.billing=billing;}

 static OperationWorkflow.Actor principal(UUID cell,UUID facility){
  return new OperationWorkflow.Actor(CAPTURE_PRINCIPAL,cell,facility,Set.of("m19:capture"));
 }

 /** Idempotent: a service already stored is left as it is. */
 public boolean record(UUID cell,UUID facility,Item i){
  OperationWorkflow.Actor a=principal(cell,facility);
  return core.scoped(a,()->core.jdbc.update("INSERT INTO medicuria_operations.m19_billable_items(cell_id,facility_id,source_kind,source_ref,source_code,source_label,patient_ref,encounter_ref,quantity,occurred_at,prescription_ref) "+
   "VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",cell,facility,i.sourceKind(),i.sourceRef(),cut(i.sourceCode(),80),cut(i.sourceLabel(),200),i.patientRef(),i.encounterRef(),i.quantity(),
   java.sql.Timestamp.from(i.occurredAt()),i.prescriptionRef())>0);
 }
 /**
  * A session recorded in a specialty clinic, handed over by the specialty service (event m17.assessment.recorded). Stored once per session, then priced
  * like every other service; the specialty is its code, so each has its own price (V1337).
  */
 public Map<String,Object> specialtySession(Cmd c,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:session_capture");
  Body b=Body.of(raw,"sessionId","patientRef","specialtyCode","recordedAt");
  UUID session=b.uuid("sessionId"),patient=b.uuid("patientRef");String specialty=b.code("specialtyCode");Instant at=b.instant("recordedAt");
  return core.command(c,BillingCore.fingerprint("specialty.session","session",session,"patient",patient,"specialty",specialty,"at",at),()->{
   boolean added=record(a.cell(),a.facility(),new Item("SPECIALTY",session,specialty,"Specialty session",patient,null,BigDecimal.ONE,at));
   if(added)core.event(c,"BILLABLE_SERVICE",session,"RECEIVED",null,"UNPRICED",null,Map.of("sourceKind","SPECIALTY","sourceCode",specialty));
   return Map.of("sessionId",session.toString(),"added",added);
  });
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
   // Any other failure concerns this service only: it is kept with a reason and tried again, and the ones after it are still priced.
   catch(RuntimeException e){LOG.error("m19 capture could not price a {}: {}",item.get("source_kind"),e.getClass().getSimpleName());reason="could_not_be_charged";}
   String why=cut(reason,80);
   core.scoped(a,()->core.jdbc.update("UPDATE medicuria_operations.m19_billable_items SET reason=?,tried_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND source_kind=? AND source_ref=? AND status='UNPRICED'",
    why,cell,facility,item.get("source_kind"),item.get("source_ref")));
  }
  return charged;
 }

 /**
  * The charge code and currency of the ACTIVE mapping of a service. An arrival takes the fee of its consultation point and visit type when the
  * hospital mapped one, otherwise the general fee ({@link ConsultationFeePoints#candidates}); every other service has exactly one code to look for.
  * Call inside a scoped transaction.
  */
 Optional<Map<String,Object>> mapping(OperationWorkflow.Actor a,String kind,String sourceCode){
  List<String> codes=ConsultationFeeService.KIND.equals(kind)?ConsultationFeePoints.candidates(sourceCode):List.of(sourceCode);
  for(String code:codes){
   List<Map<String,Object>> m=core.jdbc.queryForList("SELECT c.code,c.currency FROM medicuria_operations.m19_service_tariffs s JOIN medicuria_operations.m19_charge_codes c ON c.cell_id=s.cell_id AND c.facility_id=s.facility_id AND c.code=s.charge_code AND c.status='ACTIVE' "+
    "WHERE s.cell_id=? AND s.facility_id=? AND s.source_kind=? AND s.source_code=? AND s.status='ACTIVE'",a.cell(),a.facility(),kind,code);
   if(!m.isEmpty())return Optional.of(m.getFirst());
  }
  return Optional.empty();
 }

 private record Plan(UUID existingCharge,String chargeCode,String currency,UUID accountId){}

 /**
  * Prices one stored service: finds the mapped charge code and its active price, opens the patient's account when there is none, and captures
  * the charge. Throws the reason (not mapped, no tariff, ...) and the item then stays UNPRICED with it. Command ids are derived from the
  * service, so a second pass over the same service never charges twice.
  */
 private void charge(OperationWorkflow.Actor a,Map<String,Object> item){
  String kind=(String)item.get("source_kind"),ref=item.get("source_ref").toString();
  UUID patient=(UUID)item.get("patient_ref"),encounter=(UUID)item.get("encounter_ref");
  boolean arrival=ConsultationFeeService.KIND.equals(kind);
  Plan plan=core.scoped(a,()->{
   // A charge already made for this record (an earlier pass that stopped half way) is linked, never repeated.
   List<UUID> done=core.jdbc.queryForList("SELECT charge_id FROM medicuria_operations.m19_charges WHERE cell_id=? AND facility_id=? AND source_kind=? AND source_ref=? ORDER BY created_at LIMIT 1",UUID.class,a.cell(),a.facility(),kind,ref);
   if(!done.isEmpty())return new Plan(done.getFirst(),null,null,null);
   Map<String,Object> m=mapping(a,kind,(String)item.get("source_code")).orElseThrow(()->BillingException.notConfigured("service_not_mapped"));
   String code=(String)m.get("code"),currency=m.get("currency").toString().trim();
   // Checked before an account is opened, so a service without a price leaves no empty account behind.
   if(!Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.m19_tariff_prices WHERE cell_id=? AND facility_id=? AND charge_code=? AND status='ACTIVE' AND effective_from<=clock_timestamp() AND (effective_until IS NULL OR effective_until>clock_timestamp()))",Boolean.class,a.cell(),a.facility(),code)))
    throw BillingException.notConfigured("tariff_not_configured");
   // A consultation fee belongs to the account of its visit (the triage case), so M19 answers the clearance of that visit.
   List<UUID> open=arrival
    ?core.jdbc.queryForList("SELECT account_id FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND visit_ref=? AND patient_ref=? AND status='OPEN'",UUID.class,a.cell(),a.facility(),item.get("source_ref"),patient)
    :core.jdbc.queryForList("SELECT account_id FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND patient_ref=? AND encounter_ref IS NOT DISTINCT FROM ?::uuid AND status='OPEN'",UUID.class,a.cell(),a.facility(),patient,encounter);
   // The pharmacy does not name the visit: the medicine joins the open account of the patient's last visit, so one payment settles it with the other services.
   if(open.isEmpty()&&"DISPENSE".equals(kind))open=core.jdbc.queryForList("SELECT account_id FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND patient_ref=? AND encounter_ref IS NOT NULL AND status='OPEN' AND currency=? "+
    "ORDER BY created_at DESC,account_id LIMIT 1",UUID.class,a.cell(),a.facility(),patient,currency);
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
  // A service cancelled while it was being charged is charged and open again here; the cancellation is read again by the next run and takes the charge back.
  core.scoped(a,()->core.jdbc.update("UPDATE medicuria_operations.m19_billable_items SET status='CHARGED',charge_id=?,reason=NULL,service_cancelled_at=NULL,cancel_outcome=NULL,tried_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND source_kind=? AND source_ref=?",done,a.cell(),a.facility(),kind,item.get("source_ref")));
 }
 private static UUID id(String s){return UUID.nameUUIDFromBytes(("m19-capture|"+s).getBytes(java.nio.charset.StandardCharsets.UTF_8));}

 // ------------------------------------------------------------------ display names, for patients with billing items only
 /** Patients (never the customer of a counter sale, V1900) on an open account or an unpriced service whose copied name is missing or older than the hospital's refresh time. */
 public List<UUID> patientsNeedingNames(UUID cell,UUID facility,int max){
  OperationWorkflow.Actor a=principal(cell,facility);
  return core.scoped(a,()->{
   // Governed M19 setting patient_name_refresh_minutes (default 15).
   long refresh=org.medicuria.operations.FacilitySettings.number(core.jdbc,cell,facility,"M19","patient_name_refresh_minutes");
   return core.jdbc.queryForList("SELECT p.patient_ref FROM (SELECT patient_ref FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND status='OPEN' AND account_kind='PATIENT' "+
   "UNION SELECT patient_ref FROM medicuria_operations.m19_billable_items WHERE cell_id=? AND facility_id=? AND status='UNPRICED') p "+
   "LEFT JOIN medicuria_operations.m19_patient_labels l ON l.cell_id=? AND l.facility_id=? AND l.patient_ref=p.patient_ref "+
   "WHERE l.patient_ref IS NULL OR l.refreshed_at<clock_timestamp()-make_interval(mins=>?) ORDER BY l.refreshed_at NULLS FIRST LIMIT ?",UUID.class,cell,facility,cell,facility,cell,facility,(int)refresh,max);
  });
 }
 /** The registered name and the hospital patient number; an empty number leaves the one already copied. */
 public void label(UUID cell,UUID facility,UUID patient,String name,String number){
  OperationWorkflow.Actor a=principal(cell,facility);
  core.scoped(a,()->core.jdbc.update("INSERT INTO medicuria_operations.m19_patient_labels(cell_id,facility_id,patient_ref,display_name,patient_number) VALUES(?,?,?,?,?) "+
   "ON CONFLICT(cell_id,facility_id,patient_ref) DO UPDATE SET display_name=EXCLUDED.display_name,patient_number=COALESCE(EXCLUDED.patient_number,medicuria_operations.m19_patient_labels.patient_number),refreshed_at=clock_timestamp()",cell,facility,patient,cut(name,200),number));
 }

 // ------------------------------------------------------------------ cashier work lists (complete, paged)
 private static final String NAME_JOIN="LEFT JOIN medicuria_operations.m19_patient_labels l ON l.cell_id=%1$s.cell_id AND l.facility_id=%1$s.facility_id AND l.patient_ref=%1$s.patient_ref ";

 /**
  * What is to be paid, one row per bill. ISSUED: an issued invoice. TO_ISSUE: what an account owes that no issued invoice carries yet, that is its
  * POSTED charges and its draft (the consultation fee of an arrival, or an interim bill) and, with the setting automatic_charges_go_to_cashier, the
  * charges captured automatically at the approved tariff ({@link #READY}), which are posted when the cashier takes the money; drawing 1 shows it on the desk as soon as it is posted, and
  * the cashier makes it an invoice when taking the money ({@link BillingService#payableInvoice}). Such a row is named by its account, because it has
  * no issued invoice. With the setting cashier_collects_posted_charges at 0 only the drafts of the consultation fee are TO_ISSUE. A draft billed to
  * another payer is never the patient's. Only open rows are read, each through its partial index (V1993 for the charges); {@code one} keeps one account
  * from the start. Parameters: {@link #openBills}.
  */
 private static String bills(boolean one){
  String i=one?" AND i.account_id=?":"",c=one?" AND c.account_id=?":"",d=one?" AND d.account_id=?":"";
  return "(SELECT i.invoice_id AS row_id,'ISSUED'::text AS bill_state,i.invoice_id,NULL::uuid AS draft_id,i.account_id,i.invoice_number,i.currency,i.total_minor AS total,"+
  "(i.total_minor-i.paid_minor-i.payer_allocated_minor-i.credited_minor) AS due,i.issued_at AS since FROM medicuria_operations.m19_invoices i WHERE i.cell_id=? AND i.facility_id=? AND i.status='ISSUED'"+i+" "+
  "UNION ALL SELECT u.account_id,'TO_ISSUE',NULL::uuid,max(u.draft::text)::uuid,u.account_id,NULL::bigint,min(u.currency),sum(u.amount)::bigint,sum(u.amount)::bigint,min(u.since) FROM ("+
  "SELECT c.account_id,NULL::uuid AS draft,c.currency,c.net_minor+c.tax_minor AS amount,COALESCE(c.posted_at,c.created_at) AS since FROM medicuria_operations.m19_charges c WHERE c.cell_id=? AND c.facility_id=? AND c.status IN('CALCULATED','POSTED') AND ((c.status='POSTED' AND ?::boolean) OR ("+READY+" AND ?::boolean))"+c+" "+
  "UNION ALL SELECT d.account_id,d.invoice_id,d.currency,d.total_minor,d.drafted_at FROM medicuria_operations.m19_invoices d WHERE d.cell_id=? AND d.facility_id=? AND d.status='DRAFT' AND d.bill_to_payer_ref IS NULL AND (?::boolean OR d.drafted_by=?)"+d+
  ") u GROUP BY u.account_id HAVING sum(u.amount)>0)";
 }
 /**
  * Every bill of the list, worked out once: {@code found}, with all the patient still owes on the account (the drawn Balance) and {@code ar}, the arrival
  * the bill belongs to (the account's own visit, else the patient's latest arrival up to the date of the bill), which says whether it was an emergency
  * that pays later (V1279) and whether reception checked an insurance card (V1284).
  */
 private static String found(boolean one){
  return "WITH found AS MATERIALIZED (SELECT p.*,sum(p.due) OVER(PARTITION BY p.account_id)::bigint AS account_due,COALESCE(ar.emergency,false) AS urgent,ar.emergency,ar.insurance_checked "+
  "FROM "+bills(one)+" p JOIN medicuria_operations.m19_accounts a ON a.account_id=p.account_id "+
  "LEFT JOIN LATERAL (SELECT v.emergency,v.insurance_checked FROM medicuria_operations.m19_patient_arrivals v WHERE v.cell_id=a.cell_id AND v.facility_id=a.facility_id AND v.patient_ref=a.patient_ref "+
  "AND (v.identified_at<=p.since OR v.arrival_ref=a.visit_ref) ORDER BY (v.arrival_ref IS NOT DISTINCT FROM a.visit_ref) DESC,v.identified_at DESC,v.arrival_ref LIMIT 1) ar ON true "+
  "WHERE a.cell_id=? AND a.facility_id=?) ";
 }
 /** The parameters of {@link #found}, in its order. */
 private static List<Object> openBills(OperationWorkflow.Actor a,UUID account,boolean collects,boolean ready){
  List<Object> args=new ArrayList<>(List.of(a.cell(),a.facility()));if(account!=null)args.add(account);
  args.addAll(List.of(a.cell(),a.facility(),collects,ready));if(account!=null)args.add(account);
  args.addAll(List.of(a.cell(),a.facility(),collects,ConsultationFeeService.FEE_PRINCIPAL));if(account!=null)args.add(account);
  args.addAll(List.of(a.cell(),a.facility()));
  return args;
 }
 /**
  * A short mark of everybody's open bills, for a desk that asks every few seconds whether its list is still right: the same mark means the same bills,
  * amounts, order and emergencies. It names nobody, so nothing is disclosed. The ward and the copied name of a patient are not in it.
  */
 public Map<String,Object> unpaidMark(OperationWorkflow.Actor a){
  a.require("m19:read");
  return core.scoped(a,()->{
   boolean collects=BillingService.cashierCollects(core,a),ready=BillingService.readyForCashier(core,a);
   return Map.of("mark",core.jdbc.queryForObject(found(false)+"SELECT count(*)||'.'||COALESCE(sum(hashtextextended(concat_ws('|',row_id,bill_state,COALESCE(draft_id::text,'-'),total,due,extract(epoch FROM since),urgent,COALESCE(insurance_checked,false)),0)),0) FROM found",
    String.class,openBills(a,null,collects,ready).toArray()));
  });
 }
 public Map<String,Object> unpaid(OperationWorkflow.Actor a,int offset,int limit){return unpaid(a,null,offset,limit);}
 /**
  * Everyone with a balance: emergencies first, then the oldest (drawing 1): issued invoices, and posted charges and drafts not issued yet
  * (billState TO_ISSUE, no invoiceId; rowId is the account). Each row says what the bill is for (categories), the ward of an admitted patient
  * (sourceLabel), the kind of visit, the emergency mark and whether reception checked an insurance card. A fact M19 does not hold is null, never guessed.
  */
 public Map<String,Object> unpaid(OperationWorkflow.Actor a,UUID account,int offset,int limit){
  a.require("m19:read");
  if(offset<0||limit<1||limit>200)throw BillingException.bad("invalid_limit");
  return core.scoped(a,()->{
   boolean collects=BillingService.cashierCollects(core,a),ready=BillingService.readyForCashier(core,a);
   List<Object> args=openBills(a,account,collects,ready);
   args.addAll(List.of(limit,offset,a.cell(),a.facility()));
   // One pass: the whole list is worked out once, counted, and only the rows of this page get their name and ward ({@code st}: the stay of the account's
   // admission, or for an account without one the stay the patient is in now). The count comes on every row; an empty page is one row without a bill.
   List<Map<String,Object>> items=new ArrayList<>(core.jdbc.queryForList(found(account!=null)+
    ",n AS (SELECT count(*) AS total,count(*) FILTER(WHERE urgent) AS emergencies FROM found),page AS (SELECT * FROM found ORDER BY urgent DESC,since,row_id LIMIT ? OFFSET ?) "+
    "SELECT n.total AS \"listTotal\",n.emergencies AS \"listEmergencies\",p.row_id AS \"rowId\",p.bill_state AS \"billState\",p.invoice_id AS \"invoiceId\",p.draft_id AS \"draftInvoiceId\",p.account_id AS \"accountId\",a.patient_ref AS \"patientRef\",l.display_name AS \"patientName\","+BillingCore.customer("a")+
    "p.invoice_number AS \"invoiceNumber\",p.currency,p.total AS \"totalMinor\",p.due AS \"patientDueMinor\",CASE WHEN p.bill_state='ISSUED' THEN p.since END AS \"issuedAt\",p.since AS \"createdAt\","+
    // all the patient still owes on this account (the drawn Balance), beside what this one bill still owes
    "p.account_due AS \"accountDueMinor\","+
    "p.urgent AS emergency,COALESCE(p.insurance_checked,false) AS \"insuranceChecked\",st.ward_code AS \"wardCode\",st.ward_name AS \"wardName\",st.bed_code AS \"bedCode\",st.ward_name AS \"sourceLabel\","+
    "CASE WHEN st.ward_code IS NOT NULL THEN 'INPATIENT' WHEN p.emergency THEN 'EMERGENCY' WHEN p.emergency IS NOT NULL OR a.visit_ref IS NOT NULL THEN 'OUTPATIENT' END AS \"visitKind\" "+
    "FROM n LEFT JOIN page p ON true LEFT JOIN medicuria_operations.m19_accounts a ON a.cell_id=? AND a.facility_id=? AND a.account_id=p.account_id "+NAME_JOIN.formatted("a")+
    "LEFT JOIN LATERAL (SELECT s.ward_code,s.ward_name,s.bed_code FROM medicuria_operations.m19_inpatient_stays s WHERE s.cell_id=a.cell_id AND s.facility_id=a.facility_id AND s.patient_ref=a.patient_ref "+
    "AND s.release_reason IS DISTINCT FROM 'ASSIGNED_IN_ERROR' AND (s.encounter_ref=a.encounter_ref OR (a.encounter_ref IS NULL AND s.released_at IS NULL)) ORDER BY (s.released_at IS NOT NULL),s.admitted_at DESC LIMIT 1) st ON true "+
    "ORDER BY p.urgent DESC,p.since,p.row_id",args.toArray()));
   Object total=items.getFirst().get("listTotal"),emergencies=items.getFirst().get("listEmergencies");
   items.removeIf(x->x.get("rowId")==null);
   for(Map<String,Object> x:items){x.remove("listTotal");x.remove("listEmergencies");}
   Map<UUID,List<Map<String,Object>>> issued=BillCategories.of(core,a,items.stream().map(x->(UUID)x.get("invoiceId")).filter(Objects::nonNull).toList());
   Map<UUID,List<Map<String,Object>>> unissued=BillCategories.ofUnissued(core,a,items.stream().filter(x->x.get("invoiceId")==null).map(x->(UUID)x.get("accountId")).toList(),
    items.stream().map(x->(UUID)x.get("draftInvoiceId")).filter(Objects::nonNull).toList(),collects,ready);
   for(Map<String,Object> x:items){
    List<Map<String,Object>> of=x.get("invoiceId")==null?unissued.getOrDefault((UUID)x.get("accountId"),List.of()):issued.getOrDefault((UUID)x.get("invoiceId"),List.of());
    x.put("categories",of);x.put("orderCategory",BillCategories.main(of));
   }
   disclosed(a,"UNPAID_INVOICES",items);
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("total",total);out.put("emergencyTotal",emergencies);out.put("offset",offset);out.put("items",items);
   return out;
  });
 }
 /** Charges not yet on an invoice. */
 public Map<String,Object> uninvoiced(OperationWorkflow.Actor a,int offset,int limit){return uninvoiced(a,null,offset,limit);}
 /** The same list; {@code q} finds the patient's name as billing keeps it, or the item, and total then counts what was found. */
 public Map<String,Object> uninvoiced(OperationWorkflow.Actor a,String q,int offset,int limit){
  return page(a,q,offset,limit,"UNINVOICED_CHARGES",
   "FROM medicuria_operations.m19_charges c JOIN medicuria_operations.m19_accounts a ON a.cell_id=c.cell_id AND a.facility_id=c.facility_id AND a.account_id=c.account_id "+NAME_JOIN.formatted("a")+
   "WHERE c.cell_id=? AND c.facility_id=? AND c.status IN('CALCULATED','POSTED') AND (?::text IS NULL OR strpos(lower(concat_ws(' ',l.display_name,c.description)),?)>0)",
   "SELECT c.charge_id AS \"chargeId\",c.account_id AS \"accountId\",a.patient_ref AS \"patientRef\",l.display_name AS \"patientName\","+BillingCore.customer("a")+"c.description,c.quantity,c.currency,(c.net_minor+c.tax_minor) AS \"amountMinor\",c.status,c.created_at AS \"createdAt\" ",
   "ORDER BY c.created_at,c.charge_id");
 }
 /**
  * What each OPEN account of a patient still owes, for the patient folios (a counter sale is nobody's folio, V1900): charges not yet on an invoice ("unbilled") and the patient share still due on
  * ISSUED invoices ("billed due"). {@code unclearedOnly} keeps the accounts with something owed. M19 does not know admissions, wards or beds,
  * so no admission state is reported here.
  */
 public Map<String,Object> patientDebt(OperationWorkflow.Actor a,boolean unclearedOnly,int offset,int limit){
  String c="WHERE x.cell_id=a.cell_id AND x.facility_id=a.facility_id AND x.account_id=a.account_id ";
  return page(a,null,offset,limit,"PATIENT_DEBT",
   "FROM medicuria_operations.m19_accounts a CROSS JOIN LATERAL (SELECT "+
    "(SELECT COALESCE(sum(x.net_minor+x.tax_minor),0) FROM medicuria_operations.m19_charges x "+c+"AND x.status IN('CALCULATED','POSTED')) AS wip,"+
    "(SELECT COALESCE(sum(x.total_minor-x.paid_minor-x.payer_allocated_minor-x.credited_minor),0) FROM medicuria_operations.m19_invoices x "+c+"AND x.status='ISSUED') AS due) d "+
   NAME_JOIN.formatted("a")+
   "WHERE a.cell_id=? AND a.facility_id=? AND a.account_kind='PATIENT' AND a.status='OPEN'"+(unclearedOnly?" AND d.wip+d.due>0":"")+" AND (?::text IS NULL OR strpos(lower(l.display_name),?)>0)",
   "SELECT a.account_id AS \"accountId\",a.patient_ref AS \"patientRef\",l.display_name AS \"patientName\",a.encounter_ref AS \"encounterRef\",a.currency,a.created_at AS \"openedAt\","+
   "d.wip AS \"unbilledWipMinor\",d.due AS \"billedDueMinor\",(d.wip+d.due) AS \"outstandingDebtMinor\",(d.wip+d.due=0) AS cleared ",
   "ORDER BY (d.wip+d.due) DESC,a.created_at,a.account_id");
 }
 /** Services that could not be priced. */
 public Map<String,Object> unpriced(OperationWorkflow.Actor a,int offset,int limit){
  return page(a,null,offset,limit,"UNPRICED_ITEMS",
   "FROM medicuria_operations.m19_billable_items b "+NAME_JOIN.formatted("b")+"WHERE b.cell_id=? AND b.facility_id=? AND b.status='UNPRICED' AND (?::text IS NULL OR strpos(lower(concat_ws(' ',l.display_name,b.source_label)),?)>0)",
   "SELECT b.source_kind AS \"sourceKind\",b.source_ref AS \"sourceRef\",b.source_code AS \"sourceCode\",b.source_label AS \"sourceLabel\",b.patient_ref AS \"patientRef\",l.display_name AS \"patientName\",b.quantity,b.reason,b.occurred_at AS \"occurredAt\" ",
   "ORDER BY b.occurred_at,b.source_ref");
 }
 /**
  * One page of a cashier list with its full count. Needs m19:read; the patient names shown are audited as a disclosure. {@code from} takes the cell, the
  * facility and twice the words looked for (null: everything), in this order.
  */
 private Map<String,Object> page(OperationWorkflow.Actor a,String q,int offset,int limit,String list,String from,String select,String order){
  a.require("m19:read");String find=BillingService.search(q);
  if(offset<0||limit<1||limit>200)throw BillingException.bad("invalid_limit");
  return core.scoped(a,()->{
   long total=core.jdbc.queryForObject("SELECT count(*) "+from,Long.class,a.cell(),a.facility(),find,find);
   List<Map<String,Object>> items=core.jdbc.queryForList(select+from+" "+order+" LIMIT ? OFFSET ?",a.cell(),a.facility(),find,find,limit,offset);
   disclosed(a,list,items);
   return Map.of("total",total,"offset",offset,"items",items);
  });
 }
 /** Reading patient names is a disclosure: it is recorded with who read which list and a digest of the patients shown. */
 private void disclosed(OperationWorkflow.Actor a,String list,List<Map<String,Object>> items){
  List<String> named=items.stream().filter(x->x.get("patientName")!=null).map(x->x.get("patientRef").toString()).distinct().sorted().toList();
  if(!named.isEmpty())core.event(new Cmd(a,UUID.randomUUID()),"PATIENT_LABELS",a.facility(),"DISCLOSED",null,null,null,Map.of("list",list,"patients",named));
 }
}
