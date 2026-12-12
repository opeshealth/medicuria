package org.medicuria.operations.approvals;

import java.time.Instant;
import java.util.*;
import java.util.function.Function;
import org.medicuria.operations.Issue71ModuleGateFilter;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * Pure rules of the cross-module pending-approvals inbox (no database). Every source is an existing operations-core maker-checker state; this
 * class only decides which sources a caller may see and shapes the merged list. It never decides anything: each item is decided on its own
 * module route, which re-checks the permission, the version and the second-person rule.
 *
 * <p>A source is listed only when (1) the caller holds the permission its own decide route requires, (2) the module is not dark under the
 * Issue #71 gate (M15, M19 need MEDICURIA_&lt;M&gt;_ENABLED and an authorization reference, exactly as Issue71ModuleGateFilter), and (3) the
 * item was not created by the caller. Rule 3 is applied twice: in SQL (creator IS DISTINCT FROM caller) and again in {@link #merge}.
 *
 * <p>Mortuary evidence (M27) requests and settings are not listed: they live behind the dedicated evidence-issuer login, and the operations
 * runtime role has no SELECT on them. Procurement (M21) and M14 have no table-backed pending-decision state with a creator column.
 */
public final class ApprovalsInbox {
 private ApprovalsInbox(){}

 /**
  * One source. SQL returns columns id, title, detail, created_by, created_at and takes parameters (cell, facility, caller, limit);
  * {@code extraCaller} adds a second caller parameter right after the first (sources with two people who may not decide).
  */
 public record Source(String module,String kind,String permission,String link,boolean extraCaller,String sql){}
 /** One pending item as it leaves the service. {@code link} is a stable deep-link key; the phone and web map it to their own screen. */
 public record Item(String module,String kind,String id,String title,String detail,UUID createdBy,Instant createdAt,String link){
  public Item{Objects.requireNonNull(module);Objects.requireNonNull(kind);Objects.requireNonNull(id);Objects.requireNonNull(link);}
  Map<String,Object> view(){
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("module",module);m.put("kind",kind);m.put("id",id);m.put("title",title==null?"":title);m.put("detail",detail==null?"":detail);
   m.put("createdBy",createdBy==null?null:createdBy.toString());m.put("createdAt",createdAt==null?null:createdAt.toString());m.put("link",link);
   return m;
  }
 }

 public static final int DEFAULT_LIMIT=100,MAX_LIMIT=200;
 private static final String S="medicuria_operations.";
 private static final String TAIL=" ORDER BY 5 ASC LIMIT ?";

 /** M19 configuration kinds (BillingConfigService.KINDS): url name, table, key column. DRAFT rows await a second person (m19:config_approve). */
 private static final String[][] CONFIG={
  {"currencies","m19_currencies","code"},{"ledger-accounts","m19_ledger_accounts","code"},{"system-accounts","m19_system_accounts","role"},
  {"tax-rates","m19_tax_rates","code"},{"charge-codes","m19_charge_codes","code"},{"tariff-prices","m19_tariff_prices","price_id"},
  {"clearance-policies","m19_clearance_policies","policy_id"},{"tender-types","m19_tender_types","code"},{"service-tariffs","m19_service_tariffs","mapping_id"}};

 static final List<Source> SOURCES;
 static{
  List<Source> s=new ArrayList<>();
  for(String[] c:CONFIG)s.add(new Source("M19","M19_CONFIG_DRAFT","m19:config_approve","m19.config."+c[0],false,
   "SELECT '"+c[0]+"/'||"+c[2]+"::text AS id,'"+c[0]+"' AS title,"+c[2]+"::text AS detail,created_by,created_at FROM "+S+c[1]+
   " WHERE cell_id=? AND facility_id=? AND status='DRAFT' AND created_by IS DISTINCT FROM ?"+TAIL));
  s.add(new Source("M19","M19_REFUND","m19:refund_approve","m19.refund",false,
   "SELECT refund_id::text AS id,reason AS title,currency||' '||amount_minor::text AS detail,requested_by AS created_by,requested_at AS created_at FROM "+S+
   "m19_refunds WHERE cell_id=? AND facility_id=? AND status='REQUESTED' AND requested_by IS DISTINCT FROM ?"+TAIL));
  s.add(new Source("M19","M19_EXPENSE","m19:refund_approve","m19.expense",false,
   "SELECT expense_id::text AS id,vendor_name AS title,currency||' '||(net_minor+tax_minor)::text AS detail,created_by,created_at FROM "+S+
   "m19_expenses WHERE cell_id=? AND facility_id=? AND status='DRAFT' AND created_by IS DISTINCT FROM ?"+TAIL));
  s.add(new Source("M19","M19_COVERAGE","m19:coverage_approve","m19.coverage",false,
   "SELECT coverage_id::text AS id,kind AS title,basis_ref AS detail,requested_by AS created_by,requested_at AS created_at FROM "+S+
   "m19_coverages WHERE cell_id=? AND facility_id=? AND status='REQUESTED' AND requested_by IS DISTINCT FROM ?"+TAIL));
  s.add(new Source("M19","M19_DISCOUNT","m19:discount_approve","m19.discount",true,
   "SELECT charge_id::text AS id,charge_code AS title,discount_requested_minor::text AS detail,discount_requested_by AS created_by,"+
   "discount_requested_at AS created_at FROM "+S+"m19_charges WHERE cell_id=? AND facility_id=? AND discount_request_status='PENDING' "+
   "AND discount_requested_by IS DISTINCT FROM ? AND created_by IS DISTINCT FROM ?"+TAIL));
  s.add(new Source("M19","M19_DISPUTE","m19:dispute_resolve","m19.dispute",false,
   "SELECT dispute_id::text AS id,reason AS title,invoice_id::text AS detail,raised_by AS created_by,raised_at AS created_at FROM "+S+
   "m19_disputes WHERE cell_id=? AND facility_id=? AND status='OPEN' AND raised_by IS DISTINCT FROM ?"+TAIL));
  s.add(new Source("M19","M19_SHIFT_CLOSE","m19:shift_approve","m19.shift",false,
   "SELECT shift_id::text AS id,currency AS title,opening_float_minor::text AS detail,submitted_by AS created_by,submitted_at AS created_at FROM "+S+
   "m19_shifts WHERE cell_id=? AND facility_id=? AND status='SUBMITTED' AND cashier_id IS DISTINCT FROM ?"+TAIL));
  s.add(new Source("M15","M15_POLICY","m15:policy_approve","m15.policy",false,
   "SELECT proposal_id::text AS id,kind||' '||action AS title,source_ref AS detail,proposed_by AS created_by,proposed_at AS created_at FROM "+S+
   "blood_policy_proposals WHERE cell_id=? AND facility_id=? AND status='PROPOSED' AND proposed_by IS DISTINCT FROM ?"+TAIL));
  s.add(new Source("M22","M22_STOCK_ADJUSTMENT","m22:adjust","m22.adjustment",false,
   "SELECT adjustment_id::text AS id,reason_code AS title,direction||' '||quantity::text AS detail,requested_by AS created_by,requested_at AS created_at FROM "+S+
   "stock_adjustments WHERE cell_id=? AND facility_id=? AND state='PENDING' AND requested_by IS DISTINCT FROM ?"+TAIL));
  SOURCES=List.copyOf(s);
 }

 /** Modules under the Issue #71 dark gate; their items appear only when the gate is open. */
 static final Set<String> GATED=Set.of("M14","M15","M19","M36");

 /** The sources this caller may see: holds the source's decide permission and the module is not dark. */
 public static List<Source> sourcesFor(Set<String> permissions,Function<String,String> env){
  Objects.requireNonNull(permissions);Objects.requireNonNull(env);
  return SOURCES.stream().filter(s->permissions.contains(s.permission()))
   .filter(s->!GATED.contains(s.module())||Issue71ModuleGateFilter.authorized(s.module(),env)).toList();
 }

 /** limit query parameter: absent means the default, 1..MAX_LIMIT otherwise; anything else is refused (400 invalid_limit). */
 public static int limit(Integer requested){
  if(requested==null)return DEFAULT_LIMIT;
  if(requested<1||requested>MAX_LIMIT)throw new WorkflowViolation("invalid_limit");
  return requested;
 }

 /** Drops anything the caller created (defence in depth), orders oldest first (longest waiting at the top) and caps to the limit. */
 public static Map<String,Object> merge(UUID caller,List<Item> items,int limit){
  Objects.requireNonNull(caller);
  List<Item> kept=items.stream().filter(i->!caller.equals(i.createdBy()))
   .sorted(Comparator.comparing(Item::createdAt,Comparator.nullsLast(Comparator.naturalOrder())).thenComparing(Item::kind).thenComparing(Item::id))
   .toList();
  List<Map<String,Object>> out=kept.stream().limit(limit).map(Item::view).toList();
  Map<String,Object> r=new LinkedHashMap<>();
  r.put("items",out);r.put("total",kept.size());r.put("truncated",kept.size()>limit);
  return r;
 }
}
