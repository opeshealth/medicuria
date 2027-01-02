package org.medicuria.operations.billing;

import java.time.*;
import java.time.format.DateTimeParseException;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.operations.api.FacilitySettingValues;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.billing.BillingCore.Line;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * M19 ledger reports (financial statements, receivable aging), manual journal entries and treasury reconciliations (V507).
 * Every amount is in integer minor units of ONE currency: a report never adds two currencies together; when the facility's ledger holds
 * more than one currency the caller must name the one wanted. Manual journals go through {@link BillingCore#post} like every other
 * journal (balanced, at least two lines, deferred database balance check) and may not touch a system-controlled account.
 */
@Service
public class LedgerReportService {
 private static final String S="medicuria_operations.";
 private static final String CUR="[A-Z]{3}";
 private final BillingCore core;
 public LedgerReportService(BillingCore core){this.core=core;}
 /** The facility time zone of the From and To days; UTC while none is known. */
 private java.util.function.BiFunction<UUID,UUID,Optional<ZoneId>> zones=(cell,facility)->Optional.empty();
 @org.springframework.beans.factory.annotation.Autowired
 public void installZone(@org.springframework.beans.factory.annotation.Value("${medicuria.ops.facility-zone:}") String facilityZone){
  zones=org.medicuria.operations.FacilityZones.operations(facilityZone)::read;
 }

 // ------------------------------------------------------------------ helpers
 private static String currencyParam(String c){
  if(c==null||c.isBlank())return null;
  if(!c.matches(CUR))throw BillingException.bad("invalid_currency");
  return c;
 }
 /** The hospital's time zone. Read it before the transaction starts: the answer may come from another service. */
 ZoneId zone(OperationWorkflow.Actor a){return zones.apply(a.cell(),a.facility()).orElse(ZoneOffset.UTC);}
 private static String sql(ZoneId z){return z.equals(ZoneOffset.UTC)?"UTC":z.getId();}
 private static LocalDate dateParam(String s,String field,ZoneId zone){
  if(s==null||s.isBlank())return LocalDate.now(zone);
  try{return LocalDate.parse(s);}catch(DateTimeParseException e){throw BillingException.bad("invalid_"+field);}
 }
 private static long num(Object o){return o==null?0L:((Number)o).longValue();}
 private static String arr(Collection<String> v){return "{"+String.join(",",v)+"}";}
 /** The one currency of the report: the one asked for, else the only one the ledger (or, when empty, the configuration) holds. */
 private String reportCurrency(OperationWorkflow.Actor a,String asked){
  if(asked!=null)return asked;
  List<String> used=core.jdbc.queryForList("SELECT DISTINCT currency FROM "+S+"m19_journals WHERE cell_id=? AND facility_id=? ORDER BY 1",String.class,a.cell(),a.facility());
  if(used.size()==1)return used.getFirst();
  if(used.size()>1)throw BillingException.bad("currency_required");
  List<String> active=core.jdbc.queryForList("SELECT code FROM "+S+"m19_currencies WHERE cell_id=? AND facility_id=? AND status='ACTIVE' ORDER BY 1",String.class,a.cell(),a.facility());
  if(active.size()==1)return active.getFirst();
  if(active.isEmpty())return null;
  throw BillingException.bad("currency_required");
 }

 // ------------------------------------------------------------------ financial statements
 /**
  * Cumulative statements of one currency: treasury (cash / bank / mobile money from the tender accounts), income statement, balance sheet
  * (net income carried into liabilities and equity so both sides agree), VAT summary, and one statement line per patient account.
  */
 public Map<String,Object> statements(OperationWorkflow.Actor a,String currency){return statements(a,currency,null,null);}
 /** With From and To days: the income statement and the VAT cover the period; the balance sheet and the treasury are the balances at the To day. */
 public Map<String,Object> statements(OperationWorkflow.Actor a,String currency,String from,String to){
  a.require("m19:read");
  String asked=currencyParam(currency);
  LedgerSpan span=LedgerSpan.of(from,to,zones.apply(a.cell(),a.facility()).orElse(ZoneOffset.UTC));
  return core.scoped(a,()->{
   String cur=reportCurrency(a,asked);
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("currency",cur);
   List<Map<String,Object>> bal=cur==null?List.of():core.jdbc.queryForList(
    "SELECT x.code,"+LedgerAccountNames.shown("x.name")+" AS name,x.account_type AS type,coalesce(sum(l.debit_minor),0) AS d,coalesce(sum(l.credit_minor),0) AS c,"+
    "coalesce(sum(l.debit_minor-l.credit_minor) FILTER(WHERE s.f IS NULL OR j.posted_at>=s.f),0) AS p "+
    "FROM (SELECT ?::timestamptz AS f,?::timestamptz AS u) s CROSS JOIN "+S+"m19_journal_lines l JOIN "+S+"m19_journals j ON j.cell_id=l.cell_id AND j.facility_id=l.facility_id AND j.journal_id=l.journal_id "+
    "JOIN "+S+"m19_ledger_accounts x ON x.cell_id=l.cell_id AND x.facility_id=l.facility_id AND x.code=l.account_code "+
    "WHERE l.cell_id=? AND l.facility_id=? AND j.currency=? AND (s.u IS NULL OR j.posted_at<s.u) GROUP BY x.code,x.name,x.account_type ORDER BY x.code",
    span.from(),span.until(),a.cell(),a.facility(),cur);
   // debitBalance: everything up to the To day; debitPeriod: from the From day only (the same figures when no From day is given).
   Map<String,Long> debitBalance=new HashMap<>(),debitPeriod=new HashMap<>();
   long netToDate=0;
   List<Map<String,Object>> revenues=new ArrayList<>(),expenses=new ArrayList<>(),assets=new ArrayList<>(),passif=new ArrayList<>();
   long rev=0,exp=0,act=0,pas=0;
   for(Map<String,Object> r:bal){
    String code=(String)r.get("code");long db=num(r.get("d"))-num(r.get("c"));
    long pd=num(r.get("p"));
    debitBalance.put(code,db);debitPeriod.put(code,pd);
    Map<String,Object> line=new LinkedHashMap<>();line.put("code",code);line.put("name",r.get("name"));
    switch((String)r.get("type")){
     case "REVENUE"->{line.put("amountMinor",-pd);revenues.add(line);rev-=pd;netToDate-=db;}
     case "EXPENSE"->{line.put("amountMinor",pd);expenses.add(line);exp+=pd;netToDate-=db;}
     case "ASSET"->{line.put("amountMinor",db);assets.add(line);act+=db;}
     default->{line.put("amountMinor",-db);passif.add(line);pas-=db;}
    }
   }
   long net=rev-exp;
   if(netToDate!=0){passif.add(new LinkedHashMap<>(Map.of("code","RESULT","name","Net income for the period","amountMinor",netToDate)));pas+=netToDate;}
   Map<String,Long> treasury=new LinkedHashMap<>(Map.of("cashOnHandMinor",0L,"bankMinor",0L,"mobileMoneyMinor",0L));
   for(Map<String,Object> t:core.jdbc.queryForList("SELECT DISTINCT kind,ledger_account_code AS code FROM "+S+"m19_tender_types WHERE cell_id=? AND facility_id=? AND status='ACTIVE'",a.cell(),a.facility())){
    String key=switch((String)t.get("kind")){case "CASH"->"cashOnHandMinor";case "BANK_TRANSFER"->"bankMinor";case "MOBILE_MONEY"->"mobileMoneyMinor";default->null;};
    if(key!=null)treasury.merge(key,debitBalance.getOrDefault((String)t.get("code"),0L),Long::sum); // t.code is the ledger account code selected above
   }
   List<String> tax=core.jdbc.queryForList("SELECT account_code FROM "+S+"m19_system_accounts WHERE cell_id=? AND facility_id=? AND role='TAX_PAYABLE' AND status='ACTIVE'",String.class,a.cell(),a.facility());
   long collected=tax.stream().mapToLong(c->-debitPeriod.getOrDefault(c,0L)).sum();
   // SYSCOHADA 445x "Etat, TVA recuperable": VAT paid on purchases, an asset
   long deductible=bal.stream().filter(r->"ASSET".equals(r.get("type"))&&((String)r.get("code")).startsWith("445")).mapToLong(r->num(r.get("p"))).sum();
   out.put("treasury",treasury);
   long treasuryMovement=treasury.values().stream().mapToLong(Number::longValue).sum();
   out.put("cashFlow",Map.of("cashMinor",treasury.getOrDefault("cashOnHandMinor",0L),"bankMinor",treasury.getOrDefault("bankMinor",0L),
    "mobileMoneyMinor",treasury.getOrDefault("mobileMoneyMinor",0L),"treasuryMovementMinor",treasuryMovement));
   out.put("incomeStatement",Map.of("revenues",revenues,"expenses",expenses,"totalRevenueMinor",rev,"totalExpenseMinor",exp,"netIncomeMinor",net));
   out.put("balanceSheet",Map.of("assets",assets,"liabilitiesAndEquity",passif,"totalActifMinor",act,"totalPassifMinor",pas));
   out.put("vatSummary",Map.of("tvaCollectedMinor",collected,"tvaDeductibleMinor",deductible,"tvaNetPayableMinor",collected-deductible));
   // Official SYSCOHADA line structure (Bilan, Compte de résultat) from the hospital's line-to-account mapping (M19 settings).
   var bsLines=SyscohadaStatements.lines(org.medicuria.operations.FacilitySettings.valueOrDefault(core.jdbc,a.cell(),a.facility(),"M19","syscohada_balance_sheet_lines"));
   var isLines=SyscohadaStatements.lines(org.medicuria.operations.FacilitySettings.valueOrDefault(core.jdbc,a.cell(),a.facility(),"M19","syscohada_income_statement_lines"));
   Map<String,Object> official=new LinkedHashMap<>();
   official.put("bilan",SyscohadaStatements.balanceSheet(bsLines,debitBalance,netToDate));
   official.put("compteDeResultat",SyscohadaStatements.incomeStatement(isLines,debitPeriod));
   out.put("syscohada",official);
   out.put("accounts",cur==null?List.of():core.jdbc.queryForList(
    "SELECT a.account_id::text AS \"accountId\",a.patient_ref::text AS \"patientRef\",l.display_name AS \"patientName\",a.account_kind AS \"accountKind\",a.currency,a.status,"+
    "coalesce(sum(i.total_minor) FILTER(WHERE i.status IN('ISSUED','SETTLED')),0) AS \"invoicedMinor\","+
    "coalesce(sum(i.paid_minor) FILTER(WHERE i.status IN('ISSUED','SETTLED')),0) AS \"paidMinor\","+
    "coalesce(sum(i.payer_allocated_minor+i.credited_minor) FILTER(WHERE i.status IN('ISSUED','SETTLED')),0) AS \"creditedMinor\","+
    "coalesce(sum(i.payer_allocated_minor) FILTER(WHERE i.status IN('ISSUED','SETTLED')),0) AS \"payerAllocatedMinor\","+
    "coalesce(sum(i.credited_minor) FILTER(WHERE i.status IN('ISSUED','SETTLED')),0) AS \"creditNotesMinor\","+
    "coalesce(sum(i.total_minor-i.paid_minor-i.payer_allocated_minor-i.credited_minor) FILTER(WHERE i.status IN('ISSUED','SETTLED')),0) AS \"balanceMinor\","+
    "greatest(a.created_at,max(i.issued_at),max(i.settled_at))::text AS \"lastActivityAt\" "+
    "FROM "+S+"m19_accounts a LEFT JOIN "+S+"m19_invoices i ON i.cell_id=a.cell_id AND i.facility_id=a.facility_id AND i.account_id=a.account_id "+
    "LEFT JOIN "+S+"m19_patient_labels l ON l.cell_id=a.cell_id AND l.facility_id=a.facility_id AND l.patient_ref=a.patient_ref "+
    "WHERE a.cell_id=? AND a.facility_id=? AND a.currency=? GROUP BY a.account_id,a.patient_ref,l.display_name,a.account_kind,a.currency,a.status,a.created_at "+
    "ORDER BY greatest(a.created_at,max(i.issued_at),max(i.settled_at)) DESC,a.account_id LIMIT 200",a.cell(),a.facility(),cur));
   return out;
  });
 }

 // ------------------------------------------------------------------ receivable aging
 private static final String AGING_CTE=
  "WITH o AS (SELECT i.invoice_id,i.invoice_number,i.currency,i.issued_at,a.patient_ref,l.display_name,a.account_kind,"+
  // A counter sale is owed by a customer, not by a patient (V1900): it has its own column and its own total.
  "CASE WHEN a.account_kind='PATIENT' THEN i.total_minor-i.paid_minor-i.payer_allocated_minor-i.credited_minor ELSE 0 END AS pd,"+
  "CASE WHEN a.account_kind='PATIENT' THEN 0 ELSE i.total_minor-i.paid_minor-i.payer_allocated_minor-i.credited_minor END AS sale,(i.payer_allocated_minor-i.payer_settled_minor) AS idue,"+
  "(?::date-(i.issued_at AT TIME ZONE z.id)::date) AS days "+
  "FROM "+S+"m19_invoices i CROSS JOIN (SELECT ?::text AS id) z JOIN "+S+"m19_accounts a ON a.cell_id=i.cell_id AND a.facility_id=i.facility_id AND a.account_id=i.account_id "+
  "LEFT JOIN "+S+"m19_patient_labels l ON l.cell_id=a.cell_id AND l.facility_id=a.facility_id AND l.patient_ref=a.patient_ref "+
  "WHERE i.cell_id=? AND i.facility_id=? AND i.status='ISSUED' AND i.currency=? AND (i.issued_at AT TIME ZONE z.id)::date<=?::date "+
  "AND (i.total_minor-i.paid_minor-i.payer_allocated_minor-i.credited_minor>0 OR i.payer_allocated_minor-i.payer_settled_minor>0)) ";
 private static final String BUCKET="CASE WHEN days<=30 THEN 'd0_30' WHEN days<=60 THEN 'd31_60' WHEN days<=90 THEN 'd61_90' ELSE 'd90p' END";
 private static String sums(String col){
  return "coalesce(sum("+col+"),0) AS total,coalesce(sum("+col+") FILTER(WHERE days<=30),0) AS d0_30,"+
   "coalesce(sum("+col+") FILTER(WHERE days BETWEEN 31 AND 60),0) AS d31_60,coalesce(sum("+col+") FILTER(WHERE days BETWEEN 61 AND 90),0) AS d61_90,"+
   "coalesce(sum("+col+") FILTER(WHERE days>90),0) AS d90p,count(*) FILTER(WHERE "+col+">0) AS count";
 }
 /** The number of the hospital's age band of an invoice, counted from 0; the last band is open. The limits are whole numbers from the checked setting. */
 private static String bandOf(List<Integer> limits){
  StringBuilder sql=new StringBuilder("CASE");
  for(int i=0;i<limits.size();i++)sql.append(" WHEN days<=").append((int)limits.get(i)).append(" THEN ").append(i);
  return sql.append(" ELSE ").append(limits.size()).append(" END").toString();
 }
 /** The same for supplier bills: one amount per band of supplier_ageing_days, 0 where nothing is owed. {@code from} ends before its WHERE. */
 private List<Long> payableByAge(List<Integer> limits,String from,Object[] p){
  long[] sums=new long[limits.size()+1];
  for(var r:core.jdbc.queryForList("SELECT "+bandOf(limits)+" AS band,coalesce(sum(e.net_minor+e.tax_minor),0) AS owed FROM "+from+PAYABLE_WHERE+"GROUP BY 1",p))
   sums[((Number)r.get("band")).intValue()]=((Number)r.get("owed")).longValue();
  return Arrays.stream(sums).boxed().toList();
 }
 private static final String PAYABLE_WHERE=" WHERE e.cell_id=? AND e.facility_id=? AND e.status='APPROVED' AND e.currency=? ";
 /** What is owed in each of the hospital's age bands: one amount per band, 0 where nothing is owed. */
 private List<Long> byAge(List<Integer> limits,String col,Object[] p){
  long[] sums=new long[limits.size()+1];
  for(var r:core.jdbc.queryForList(AGING_CTE+"SELECT "+bandOf(limits)+" AS band,coalesce(sum("+col+"),0) AS owed FROM o GROUP BY 1",p))
   sums[((Number)r.get("band")).intValue()]=((Number)r.get("owed")).longValue();
  return Arrays.stream(sums).boxed().toList();
 }
 /**
  * Accounts-receivable aging of ISSUED invoices with an outstanding patient share or payer share, bucketed by days since issue as of
  * {@code asOf} (default today; days are the hospital's): 0-30, 31-60, 61-90, over 90. Summaries cover every outstanding invoice; rows are the oldest 500.
  * ageLimits are the hospital's own bands (statistics_ageing_days, the same as in the statistics); byAge of each receivable summary and ageBand of each
  * row follow them. The fixed fields d0_30 to d90p stay for readers of the first version.
  * Payables are the approved supplier bills not paid yet, by days since they were due; payableAgeLimits (supplier_ageing_days), byAge and ageBand
  * give the hospital's own bands for them.
  */
 public Map<String,Object> aging(OperationWorkflow.Actor a,String currency,String asOf){
  a.require("m19:read");
  String asked=currencyParam(currency);ZoneId zone=zone(a);LocalDate day=dateParam(asOf,"asOf",zone);
  return core.scoped(a,()->{
   String cur=reportCurrency(a,asked);
   Map<String,Object> out=new LinkedHashMap<>();
   Map<String,Object> zero=new LinkedHashMap<>(Map.of("total",0L,"d0_30",0L,"d31_60",0L,"d61_90",0L,"d90p",0L,"count",0L));
   List<Integer> limits=FacilitySettingValues.numbers(core.jdbc,a.cell(),a.facility(),"M19","statistics_ageing_days");
   out.put("currency",cur);out.put("asOf",day.toString());out.put("ageLimits",limits);
   List<Integer> owing=FacilitySettingValues.numbers(core.jdbc,a.cell(),a.facility(),"M19","supplier_ageing_days");
   out.put("payableAgeLimits",owing);
   if(cur==null){out.put("payableSummary",zero);out.put("payableRows",List.of());out.put("patientSummary",zero);out.put("insurerSummary",zero);out.put("counterSaleSummary",zero);out.put("receivableRows",List.of());out.put("truncated",false);return out;}
   // Supplier payables (fault 3 side): approved-but-unpaid bills age by due date (bill date when no due date was recorded).
   // The as-of date is bound once per query: the age is computed in a lateral and reused by every bucket.
   String payAge="d.days";
   String payFrom=S+"m19_expenses e CROSS JOIN LATERAL (SELECT (?::date-(coalesce(e.due_date,e.bill_date,e.created_at) AT TIME ZONE ?::text)::date) AS days) d";
   Map<String,Object> payable=new LinkedHashMap<>(core.jdbc.queryForMap(
    "SELECT coalesce(sum(e.net_minor+e.tax_minor),0) AS total,"+
    "coalesce(sum(e.net_minor+e.tax_minor) FILTER(WHERE "+payAge+"<=30),0) AS d0_30,"+
    "coalesce(sum(e.net_minor+e.tax_minor) FILTER(WHERE "+payAge+" BETWEEN 31 AND 60),0) AS d31_60,"+
    "coalesce(sum(e.net_minor+e.tax_minor) FILTER(WHERE "+payAge+" BETWEEN 61 AND 90),0) AS d61_90,"+
    "coalesce(sum(e.net_minor+e.tax_minor) FILTER(WHERE "+payAge+">90),0) AS d90p,count(*) AS count "+
    "FROM "+payFrom+PAYABLE_WHERE,day.toString(),sql(zone),a.cell(),a.facility(),cur));
   payable.put("byAge",payableByAge(owing,payFrom,new Object[]{day.toString(),sql(zone),a.cell(),a.facility(),cur}));out.put("payableSummary",payable);
   out.put("payableRows",core.jdbc.queryForList(
    "SELECT e.expense_id::text AS \"expenseId\",e.vendor_name AS \"vendorName\",coalesce(e.bill_number,'EXP-'||e.voucher_number) AS \"billNumber\","+
    "e.due_date::text AS \"dueDate\",e.bill_date::text AS \"billDate\",(e.net_minor+e.tax_minor) AS \"totalMinor\",e.currency,"+
    payAge+" AS \"daysOutstanding\",CASE WHEN "+payAge+"<=30 THEN 'd0_30' WHEN "+payAge+"<=60 THEN 'd31_60' WHEN "+payAge+"<=90 THEN 'd61_90' ELSE 'd90p' END AS bucket,"+bandOf(owing)+" AS \"ageBand\" "+
    "FROM "+payFrom+PAYABLE_WHERE+"ORDER BY coalesce(e.due_date,e.bill_date,e.created_at) LIMIT 500",
    day.toString(),sql(zone),a.cell(),a.facility(),cur));
   Object[] p={day.toString(),sql(zone),a.cell(),a.facility(),cur,day.toString()};
   for(String[] side:new String[][]{{"patientSummary","pd"},{"insurerSummary","idue"},{"counterSaleSummary","sale"}}){
    Map<String,Object> sum=new LinkedHashMap<>(core.jdbc.queryForMap(AGING_CTE+"SELECT "+sums(side[1])+" FROM o",p));
    sum.put("byAge",byAge(limits,side[1],p));out.put(side[0],sum);
   }
   List<Map<String,Object>> rows=core.jdbc.queryForList(AGING_CTE+"SELECT invoice_id::text AS \"invoiceId\",invoice_number AS \"invoiceNumber\",patient_ref::text AS \"patientRef\","+
    "display_name AS \"patientName\",account_kind AS \"accountKind\",currency,issued_at::text AS \"issuedAt\",days AS \"daysOutstanding\","+BUCKET+" AS bucket,"+bandOf(limits)+" AS \"ageBand\",pd AS \"patientDueMinor\",idue AS \"insurerDueMinor\",sale AS \"counterSaleDueMinor\","+
    "(pd+idue+sale) AS \"totalDueMinor\",'ISSUED' AS status FROM o ORDER BY issued_at,invoice_id LIMIT 501",p);
   out.put("truncated",rows.size()>500);
   out.put("receivableRows",rows.size()>500?rows.subList(0,500):rows);
   return out;
  });
 }

 // ------------------------------------------------------------------ manual journals
 /**
  * Manual journal (adjustment, "OD"): {journalCode?, reference?, postedAt?, label, currency, lines:[{accountCode,label?,debitMinor?,creditMinor?}]}.
  * Each line has exactly one positive side; debits equal credits; every account ACTIVE and not a system-controlled account; one currency.
  */
 @SuppressWarnings("unchecked")
 public Map<String,Object> postManualJournal(Cmd c,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:post");
  Body b=Body.of(raw,"journalCode","reference","postedAt","label","currency","lines");
  String journalCode=b.optCode("journalCode");journalCode=journalCode==null?"OD":journalCode;
  if(!journalCode.matches("[A-Z]{1,8}"))throw BillingException.bad("invalid_journalCode");
  String reference=b.optText("reference",60);
  String label=b.text("label",240);
  String cur=b.currency("currency");
  Instant postedAt=b.optInstant("postedAt");
  ZoneId zone=zone(a);LocalDate today=LocalDate.now(zone);
  LocalDate valueDate=postedAt==null?today:LocalDate.ofInstant(postedAt,zone);
  if(valueDate.isAfter(today))throw BillingException.bad("invalid_postedAt");
  if(!(raw.get("lines") instanceof List<?> rawLines)||rawLines.size()<2||rawLines.size()>100)throw BillingException.bad("invalid_lines");
  List<Line> lines=new ArrayList<>();List<String> labels=new ArrayList<>();Set<String> codes=new TreeSet<>();
  for(Object o:rawLines){
   if(!(o instanceof Map<?,?> lm))throw BillingException.bad("invalid_lines");
   Body lb=Body.of((Map<String,Object>)lm,"accountCode","label","debitMinor","creditMinor");
   String code=lb.code("accountCode");
   Long d=lb.optMinor("debitMinor"),cr=lb.optMinor("creditMinor");
   long dv=d==null?0:d,cv=cr==null?0:cr;
   // Exactly one side: a line with both or neither is refused.
   if((dv>0)==(cv>0))throw BillingException.bad("invalid_line_amount");
   String ll=lb.optText("label",240);
   lines.add(new Line(code,dv,cv));labels.add(ll==null?"":ll);codes.add(code);
  }
  long debit=lines.stream().mapToLong(Line::debit).sum(),credit=lines.stream().mapToLong(Line::credit).sum();
  if(debit!=credit||debit<=0)throw BillingException.conflict("journal_unbalanced");
  String ref=reference==null?journalCode:reference,code0=journalCode;
  return core.command(c,BillingCore.fingerprint("journal.manual","body",new TreeMap<>(raw)),()->{
   Long curOk=core.jdbc.queryForObject("SELECT count(*) FROM "+S+"m19_currencies WHERE cell_id=? AND facility_id=? AND code=? AND status='ACTIVE'",Long.class,a.cell(),a.facility(),cur);
   if(curOk==null||curOk==0)throw BillingException.notConfigured("currency_not_configured");
   List<String> active=core.jdbc.queryForList("SELECT code FROM "+S+"m19_ledger_accounts WHERE cell_id=? AND facility_id=? AND status='ACTIVE' AND code=ANY(?::text[])",
    String.class,a.cell(),a.facility(),arr(codes));
   if(active.size()!=codes.size())throw BillingException.bad("unknown_ledger_account");
   assertPeriodOpen(a,valueDate);
   Long sys=core.jdbc.queryForObject("SELECT count(*) FROM "+S+"m19_system_accounts WHERE cell_id=? AND facility_id=? AND status='ACTIVE' AND account_code=ANY(?::text[])",
    Long.class,a.cell(),a.facility(),arr(codes));
   // Accounts the billing service posts to itself must keep agreeing with bills and payments, so nobody writes on them by hand.
   if(sys!=null&&sys>0)throw BillingException.conflict("system_account_not_postable");
   UUID source=UUID.randomUUID();
   // The entry stands in the books on its own day: an earlier day at 12:00 of the hospital, today at the moment it is written.
   UUID journal=core.post(a,"MANUAL_JOURNAL","MANUAL_JOURNAL",source,cur,null,lines,valueDate.isBefore(today)?valueDate.atTime(12,0).atZone(zone).toInstant():null);
   long n=core.nextNumber(a,"MANUAL_JOURNAL");
   String entryNumber=code0+"-"+String.format("%06d",n);
   core.jdbc.update("INSERT INTO "+S+"m19_manual_journals(cell_id,facility_id,journal_id,entry_number,journal_code,reference,label,value_date,line_labels,posted_by) "+
    "VALUES(?,?,?,?,?,?,?,?::date,?::jsonb,?)",a.cell(),a.facility(),journal,n,code0,ref,label,valueDate.toString(),core.encode(labels),a.actor());
   core.event(c,"JOURNAL",journal,"POSTED",null,"POSTED","m19.journal.manual_posted",Map.of("entryNumber",entryNumber,"currency",cur,"totalMinor",debit,"lines",lines.size()));
   List<Map<String,Object>> outLines=new ArrayList<>();
   for(int i=0;i<lines.size();i++){Line l=lines.get(i);
    outLines.add(Map.of("accountCode",l.account(),"label",labels.get(i),"debitMinor",l.debit(),"creditMinor",l.credit()));}
   Map<String,Object> r=new LinkedHashMap<>();
   r.put("journalId",journal.toString());r.put("entryId",journal.toString());r.put("entryNumber",entryNumber);r.put("journalCode",code0);
   r.put("reference",ref);r.put("label",label);r.put("valueDate",valueDate.toString());r.put("currency",cur);r.put("totalMinor",debit);r.put("lines",outLines);
   return r;
  });
 }

 // ------------------------------------------------------------------ reconciliations
 private static final String RECONCILABLE="x.status='ACTIVE' AND x.account_type='ASSET' AND (x.code LIKE '5%' OR EXISTS(SELECT 1 FROM "+S+"m19_tender_types t "+
  "WHERE t.cell_id=x.cell_id AND t.facility_id=x.facility_id AND t.ledger_account_code=x.code AND t.status='ACTIVE'))";
 private static final String REC_SQL="SELECT r.reconciliation_id::text AS \"reconciliationId\",r.account_code AS \"accountCode\","+LedgerAccountNames.shown("x.name")+" AS \"accountName\","+
  "r.period_label AS \"periodLabel\",r.period_end::text AS \"periodEnd\",r.currency,r.book_balance_minor AS \"bookBalanceMinor\","+
  "r.statement_ending_minor AS \"statementEndingMinor\",r.difference_minor AS \"differenceMinor\",cardinality(r.cleared_entry_ids) AS \"clearedCount\","+
  // the entries ticked as cleared, and what they add up to on this account ("Ticked as cleared")
  "array_to_string(r.cleared_entry_ids,',') AS \"clearedEntryIds\",(SELECT coalesce(sum(l.debit_minor-l.credit_minor),0) FROM "+S+"m19_journal_lines l WHERE l.cell_id=r.cell_id AND l.facility_id=r.facility_id "+
  "AND l.account_code=r.account_code AND l.journal_id=ANY(r.cleared_entry_ids)) AS \"clearedMinor\","+
  "r.status,r.created_at::text AS \"createdAt\",r.closed_at::text AS \"closedAt\",r.close_note AS \"closeNote\",r.version "+
  "FROM "+S+"m19_reconciliations r JOIN "+S+"m19_ledger_accounts x ON x.cell_id=r.cell_id AND x.facility_id=r.facility_id AND x.code=r.account_code ";

 /** One reconciliation row as the screens read it: the ticked entries as a list. */
 private static Map<String,Object> recView(Map<String,Object> row){
  Map<String,Object> m=new LinkedHashMap<>(row);
  String ids=(String)row.get("clearedEntryIds");
  m.put("clearedEntryIds",ids==null||ids.isEmpty()?List.of():List.of(ids.split(",")));
  return m;
 }
 private Map<String,Object> recRow(OperationWorkflow.Actor a,UUID id){
  return recView(core.jdbc.queryForMap(REC_SQL+"WHERE r.cell_id=? AND r.facility_id=? AND r.reconciliation_id=?",a.cell(),a.facility(),id));
 }
 /** The entries ticked as cleared, from the request: at most 1000 journal ids. */
 private static Set<String> clearedIds(Object sent){
  Set<String> cleared=new TreeSet<>();
  if(sent==null)return cleared;
  if(!(sent instanceof List<?> l)||l.size()>1000)throw BillingException.bad("invalid_clearedEntryIds");
  for(Object o:l){
   try{if(o instanceof String s){cleared.add(UUID.fromString(s).toString());continue;}}catch(IllegalArgumentException ignored){}
   throw BillingException.bad("invalid_clearedEntryIds");
  }
  return cleared;
 }
 /** Every ticked entry is a journal that moved this account. */
 private void requireOnAccount(OperationWorkflow.Actor a,String account,Set<String> cleared){
  if(cleared.isEmpty())return;
  Long found=core.jdbc.queryForObject("SELECT count(DISTINCT l.journal_id) FROM "+S+"m19_journal_lines l WHERE l.cell_id=? AND l.facility_id=? AND l.account_code=? AND l.journal_id=ANY(?::uuid[])",
   Long.class,a.cell(),a.facility(),account,arr(cleared));
  if(found==null||found!=cleared.size())throw BillingException.bad("invalid_clearedEntryIds");
 }
 /** Ledger balance of the account at the end of that day in the hospital's time zone. */
 private long bookBalance(OperationWorkflow.Actor a,String account,String currency,String end,ZoneId zone){
  return num(core.jdbc.queryForObject("SELECT coalesce(sum(l.debit_minor-l.credit_minor),0) FROM "+S+"m19_journal_lines l JOIN "+S+"m19_journals j "+
   "ON j.cell_id=l.cell_id AND j.facility_id=l.facility_id AND j.journal_id=l.journal_id WHERE l.cell_id=? AND l.facility_id=? AND l.account_code=? AND j.currency=? "+
   "AND j.posted_at<((?::date+1)::timestamp AT TIME ZONE ?::text)",Long.class,a.cell(),a.facility(),account,currency,end,sql(zone)));
 }

 /** Reconciliations, newest first (bounded), and the treasury accounts that can be reconciled. */
 public Map<String,Object> reconciliations(OperationWorkflow.Actor a,String status){
  a.require("m19:read");
  if(status!=null&&!status.isBlank()&&!status.matches("OPEN|CLOSED"))throw BillingException.bad("invalid_status");
  String st=status==null||status.isBlank()?null:status;
  return core.scoped(a,()->Map.of(
   "items",core.jdbc.queryForList(REC_SQL+"WHERE r.cell_id=? AND r.facility_id=? AND (?::text IS NULL OR r.status=?) ORDER BY r.created_at DESC,r.reconciliation_id LIMIT 200",
    a.cell(),a.facility(),st,st).stream().map(LedgerReportService::recView).toList(),
   "ledgerAccounts",core.jdbc.queryForList("SELECT x.code,"+LedgerAccountNames.shown("x.name")+" AS name FROM "+S+"m19_ledger_accounts x WHERE x.cell_id=? AND x.facility_id=? AND "+RECONCILABLE+" ORDER BY x.code",
    a.cell(),a.facility())));
 }

 /** Last day of a period label: a month (YYYY-MM) or one day (YYYY-MM-DD). Any other label is refused. */
 private static LocalDate periodEnd(String label){
  try{
   if(label.matches("[0-9]{4}-[0-9]{2}"))return YearMonth.parse(label).atEndOfMonth();
   if(label.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}"))return LocalDate.parse(label);
  }catch(DateTimeParseException ignored){}
  throw BillingException.bad("invalid_periodLabel");
 }

 /**
  * Starts a reconciliation: {accountCode, periodLabel? (YYYY-MM = month end, or YYYY-MM-DD; default today in the hospital's time zone), statementEndingMinor?,
  * clearedEntryIds?}. As drawn the account is enough: the statement and the ticks come when it is closed (V1281), and an account has one such
  * reconciliation open at a time. The server computes the ledger (book) balance of the account at the end of that day and, when the statement
  * is given, the difference statement - book.
  */
 public Map<String,Object> createReconciliation(Cmd c,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:post");
  Body b=Body.of(raw,"accountCode","periodLabel","statementEndingMinor","clearedEntryIds");
  String account=b.code("accountCode");
  String asked=b.optText("periodLabel",10),label=asked==null?LocalDate.now(zone(a)).toString():asked;ZoneId zone=zone(a);
  LocalDate end=periodEnd(label);
  Long statement=b.optMinor("statementEndingMinor");
  Set<String> cleared=clearedIds(raw.get("clearedEntryIds"));
  return core.command(c,BillingCore.fingerprint("reconciliation.create","body",new TreeMap<>(raw)),()->{
   // Owner decision 21 December 2026: the finance manager reconciles only while finance_manager_may_reconcile is 1 (shipped, as drawn).
   if(org.medicuria.operations.FacilitySettings.financeManagerRightOff(core.jdbc,a,"finance_manager_may_reconcile"))throw BillingException.denied("finance_manager_reconcile_off");
   // Setting reconciliation_statement_at_start (0 ships, as drawn): a hospital may want the statement at the start.
   if(statement==null&&org.medicuria.operations.FacilitySettings.number(core.jdbc,a.cell(),a.facility(),"M19","reconciliation_statement_at_start")==1)throw BillingException.bad("statement_required");
   Long ok=core.jdbc.queryForObject("SELECT count(*) FROM "+S+"m19_ledger_accounts x WHERE x.cell_id=? AND x.facility_id=? AND x.code=? AND "+RECONCILABLE,
    Long.class,a.cell(),a.facility(),account);
   if(ok==null||ok==0)throw BillingException.bad("account_not_reconcilable");
   List<String> curs=core.jdbc.queryForList("SELECT DISTINCT j.currency FROM "+S+"m19_journal_lines l JOIN "+S+"m19_journals j ON j.cell_id=l.cell_id AND j.facility_id=l.facility_id "+
    "AND j.journal_id=l.journal_id WHERE l.cell_id=? AND l.facility_id=? AND l.account_code=?",String.class,a.cell(),a.facility(),account);
   String cur;
   if(curs.size()>1)throw BillingException.conflict("account_has_several_currencies");
   if(curs.size()==1)cur=curs.getFirst();
   else{
    List<String> active=core.jdbc.queryForList("SELECT code FROM "+S+"m19_currencies WHERE cell_id=? AND facility_id=? AND status='ACTIVE'",String.class,a.cell(),a.facility());
    if(active.size()!=1)throw BillingException.notConfigured("currency_not_configured");
    cur=active.getFirst();
   }
   Long open=core.jdbc.queryForObject("SELECT count(*) FROM "+S+"m19_reconciliations WHERE cell_id=? AND facility_id=? AND account_code=? AND (period_end=?::date OR ?::boolean) AND status='OPEN'",
    Long.class,a.cell(),a.facility(),account,end.toString(),statement==null);
   if(open!=null&&open>0)throw BillingException.conflict("reconciliation_already_open");
   requireOnAccount(a,account,cleared);
   long bookBalance=bookBalance(a,account,cur,end.toString(),zone);
   Long difference=statement==null?null:Long.valueOf(statement-bookBalance);
   UUID id=UUID.randomUUID();
   core.jdbc.update("INSERT INTO "+S+"m19_reconciliations(cell_id,facility_id,reconciliation_id,account_code,period_label,period_end,currency,book_balance_minor,"+
    "statement_ending_minor,difference_minor,cleared_entry_ids,created_by) VALUES(?,?,?,?,?,?::date,?,?,?,?,?::uuid[],?)",
    a.cell(),a.facility(),id,account,label,end.toString(),cur,bookBalance,statement,difference,arr(cleared),a.actor());
   Map<String,Object> detail=new LinkedHashMap<>(Map.of("accountCode",account,"periodEnd",end.toString(),"clearedCount",cleared.size()));
   if(difference!=null)detail.put("differenceMinor",difference);
   core.event(c,"RECONCILIATION",id,"CREATED",null,"OPEN",null,detail);
   return recRow(a,id);
  });
 }

 /**
  * Closes an OPEN reconciliation: {statementEndingMinor?, clearedEntryIds?, note?}. The statement balance is needed here when it was not given at the
  * start; the books are then read again, so entries posted since the start count. Ticked entries are stored with those ticked before. A non-zero
  * difference needs a note explaining it. A CLOSED reconciliation never changes.
  */
 public Map<String,Object> closeReconciliation(Cmd c,UUID id,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:post");
  Body b=Body.of(raw==null?Map.of():raw,"note","statementEndingMinor","clearedEntryIds");
  String note=b.optText("note",500);
  Long sent=b.optMinor("statementEndingMinor");
  Set<String> ticked=clearedIds(raw==null?null:raw.get("clearedEntryIds"));ZoneId zone=zone(a);
  return core.command(c,BillingCore.fingerprint("reconciliation.close","id",id,"note",note,"statement",sent,"cleared",ticked),()->{
   // Same setting as the start: a finance manager whose right was switched off cannot close one either.
   if(org.medicuria.operations.FacilitySettings.financeManagerRightOff(core.jdbc,a,"finance_manager_may_reconcile"))throw BillingException.denied("finance_manager_reconcile_off");
   List<Map<String,Object>> rows=core.jdbc.queryForList("SELECT status,account_code,currency,period_end::text AS period_end,book_balance_minor,statement_ending_minor,array_to_string(cleared_entry_ids,',') AS cleared FROM "+S+"m19_reconciliations WHERE cell_id=? AND facility_id=? AND reconciliation_id=? FOR UPDATE",
    a.cell(),a.facility(),id);
   if(rows.isEmpty())throw BillingException.notFound("reconciliation_not_found");
   Map<String,Object> r=rows.getFirst();
   if(!"OPEN".equals(r.get("status")))throw BillingException.conflict("reconciliation_closed");
   String account=(String)r.get("account_code");
   Number stored=(Number)r.get("statement_ending_minor");
   if(stored==null&&sent==null)throw BillingException.bad("statement_required");
   if(stored!=null&&sent!=null&&stored.longValue()!=sent)throw BillingException.conflict("statement_already_recorded");
   long statement=stored==null?sent:stored.longValue();
   long book=stored==null?bookBalance(a,account,r.get("currency").toString(),(String)r.get("period_end"),zone):num(r.get("book_balance_minor"));
   long diff=statement-book;
   if(diff!=0&&note==null)throw BillingException.bad("close_note_required");
   requireOnAccount(a,account,ticked);
   Set<String> cleared=new TreeSet<>(ticked);
   for(String x:((String)r.get("cleared")).split(","))if(!x.isEmpty())cleared.add(x);
   core.jdbc.update("UPDATE "+S+"m19_reconciliations SET status='CLOSED',statement_ending_minor=?,book_balance_minor=?,difference_minor=?,cleared_entry_ids=?::uuid[],closed_by=?,closed_at=clock_timestamp(),close_note=?,version=version+1 "+
    "WHERE cell_id=? AND facility_id=? AND reconciliation_id=?",statement,book,diff,arr(cleared),a.actor(),note,a.cell(),a.facility(),id);
   core.event(c,"RECONCILIATION",id,"CLOSED","OPEN","CLOSED","m19.reconciliation.closed",Map.of("statementEndingMinor",statement,"differenceMinor",diff,"clearedCount",cleared.size()));
   return recRow(a,id);
  });
 }

 // ------------------------------------------------------------------ locked months (V514, V1880)
 private static final String MONTH_SECOND="month_lock_second_person";
 private boolean locked(OperationWorkflow.Actor a,String period){
  Long n=core.jdbc.queryForObject("SELECT count(*) FROM "+S+"m19_ledger_periods WHERE cell_id=? AND facility_id=? AND period=? AND reopened_at IS NULL",Long.class,a.cell(),a.facility(),period);
  return n!=null&&n>0;
 }
 /** Refuses a posting dated in a locked month. Call inside the command, before anything is written. */
 private void assertPeriodOpen(OperationWorkflow.Actor a,LocalDate day){
  String period=String.format("%04d-%02d",day.getYear(),day.getMonthValue());
  if(locked(a,period))throw BillingException.conflict("period_locked:"+period);
 }
 private static UUID periodId(OperationWorkflow.Actor a,String period){return UUID.nameUUIDFromBytes((a.facility()+"|"+period).getBytes(java.nio.charset.StandardCharsets.UTF_8));}
 private static String periodOf(Body b){
  String period=b.text("period",7);
  if(!period.matches("[0-9]{4}-(0[1-9]|1[0-2])"))throw BillingException.bad("invalid_period");
  return period;
 }
 /**
  * The months that were locked, newest first ({@code locked} false: opened again), the steps asked for them, and what this person may do:
  * {@code canLock} says whether their job is one the hospital picked (month_lock_by), {@code canDecide} on a step whether they may confirm it
  * (picked, and not the person who asked).
  */
 public Map<String,Object> periods(OperationWorkflow.Actor a){
  a.require("m19:read");
  return core.scoped(a,()->{
   boolean may=MoneyHands.may(core,a,MoneyHands.MONTH);
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("items",core.jdbc.queryForList(
    "SELECT period,note,locked_by AS \"lockedBy\",locked_at::text AS \"lockedAt\",(reopened_at IS NULL) AS locked,reopened_by AS \"reopenedBy\",reopened_at::text AS \"reopenedAt\" "+
    "FROM "+S+"m19_ledger_periods WHERE cell_id=? AND facility_id=? ORDER BY period DESC LIMIT 120",a.cell(),a.facility()));
   out.put("steps",core.jdbc.queryForList(
    "SELECT step_id::text AS \"stepId\",period,kind,reason,status,asked_by AS \"askedBy\",asked_at::text AS \"askedAt\",(asked_by=?) AS \"askedByMe\",decided_by AS \"decidedBy\","+
    "decided_at::text AS \"decidedAt\",decision_note AS \"decisionNote\",(status='ASKED' AND asked_by<>? AND ?::boolean) AS \"canDecide\" "+
    "FROM "+S+"m19_period_lock_steps WHERE cell_id=? AND facility_id=? ORDER BY asked_at DESC,step_id LIMIT 60",a.actor(),a.actor(),may,a.cell(),a.facility()));
   out.put("canLock",may);
   out.put("pickedJobs",MoneyHands.picked(core,a,MoneyHands.MONTH));
   out.put("secondPerson",FacilitySettingValues.number(core.jdbc,a.cell(),a.facility(),"M19",MONTH_SECOND)==1);
   return out;
  });
 }
 private UUID askStep(OperationWorkflow.Actor a,String period,String kind,String reason){
  UUID step=UUID.randomUUID();
  try{
   core.jdbc.update("INSERT INTO "+S+"m19_period_lock_steps(cell_id,facility_id,step_id,period,kind,reason,asked_by) VALUES(?,?,?,?,?,?,?)",a.cell(),a.facility(),step,period,kind,reason,a.actor());
  }catch(org.springframework.dao.DuplicateKeyException e){throw BillingException.conflict("period_step_waiting");}
  return step;
 }
 /** Confirms the step and carries it out in the same transaction; the database lets the month change only with its confirmed step (V1880). */
 private void carryOut(Cmd c,UUID step,String period,String kind,String reason,String note){
  OperationWorkflow.Actor a=c.actor();
  core.jdbc.update("UPDATE "+S+"m19_period_lock_steps SET status='CONFIRMED',decided_by=?,decided_at=clock_timestamp(),decision_note=? WHERE cell_id=? AND facility_id=? AND step_id=?",
   a.actor(),note,a.cell(),a.facility(),step);
  if("LOCK".equals(kind)){
   // A month that was opened again is locked again on its own row; a month never locked gets its row.
   int again=core.jdbc.update("UPDATE "+S+"m19_ledger_periods SET note=?,locked_by=?,locked_at=clock_timestamp(),lock_step_id=?,reopened_by=NULL,reopened_at=NULL,reopen_step_id=NULL "+
    "WHERE cell_id=? AND facility_id=? AND period=? AND reopened_at IS NOT NULL",reason,a.actor(),step,a.cell(),a.facility(),period);
   if(again==0)try{
    core.jdbc.update("INSERT INTO "+S+"m19_ledger_periods(cell_id,facility_id,period,note,locked_by,lock_step_id) VALUES(?,?,?,?,?,?)",a.cell(),a.facility(),period,reason,a.actor(),step);
   }catch(org.springframework.dao.DuplicateKeyException e){throw BillingException.conflict("period_already_locked");}
   core.event(c,"LEDGER_PERIOD",periodId(a,period),"LOCKED",null,"LOCKED",null,Map.of("period",period,"stepId",step.toString()));
  }else{
   int n=core.jdbc.update("UPDATE "+S+"m19_ledger_periods SET reopened_by=?,reopened_at=clock_timestamp(),reopen_step_id=? WHERE cell_id=? AND facility_id=? AND period=? AND reopened_at IS NULL",
    a.actor(),step,a.cell(),a.facility(),period);
   if(n==0)throw BillingException.conflict("period_not_locked");
   core.event(c,"LEDGER_PERIOD",periodId(a,period),"REOPENED","LOCKED","OPEN",null,Map.of("period",period,"stepId",step.toString(),"reason",reason));
  }
 }
 /**
  * Locks one month (YYYY-MM): manual journals, reversals and transfers dated in it are refused from then on. The person holds one of the jobs the
  * hospital picked (month_lock_by). While month_lock_second_person is 1 (shipped) the lock waits until another picked person confirms it
  * ({@code waiting} true, with the step); at 0 it is locked at once.
  */
 public Map<String,Object> lockPeriod(Cmd c,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:read");
  Body b=Body.of(raw,"period","note");
  String period=periodOf(b),note=b.optText("note",240);
  return core.command(c,BillingCore.fingerprint("ledger.period.lock","period",period,"body",new TreeMap<>(raw)),()->{
   MoneyHands.require(core,a,MoneyHands.MONTH);
   if(locked(a,period))throw BillingException.conflict("period_already_locked");
   UUID step=askStep(a,period,"LOCK",note);
   core.event(c,"LEDGER_PERIOD",periodId(a,period),"LOCK_ASKED",null,"ASKED",null,Map.of("period",period,"stepId",step.toString()));
   if(FacilitySettingValues.number(core.jdbc,a.cell(),a.facility(),"M19",MONTH_SECOND)==1)return Map.of("period",period,"locked",false,"waiting",true,"stepId",step.toString());
   carryOut(c,step,period,"LOCK",note,null);
   return Map.of("period",period,"locked",true);
  });
 }
 /**
  * Asks to open a locked month again, with the reason. It always waits for another picked person (no setting lifts this). What was posted and
  * the statements already issued stay as they are; once opened, entries dated in the month are accepted again until it is locked again.
  */
 public Map<String,Object> reopenPeriod(Cmd c,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:read");
  Body b=Body.of(raw,"period","reason");
  String period=periodOf(b),reason=b.text("reason",240);
  return core.command(c,BillingCore.fingerprint("ledger.period.reopen","period",period,"body",new TreeMap<>(raw)),()->{
   MoneyHands.require(core,a,MoneyHands.MONTH);
   if(!locked(a,period))throw BillingException.conflict("period_not_locked");
   UUID step=askStep(a,period,"REOPEN",reason);
   core.event(c,"LEDGER_PERIOD",periodId(a,period),"REOPEN_ASKED","LOCKED","ASKED",null,Map.of("period",period,"stepId",step.toString(),"reason",reason));
   return Map.of("period",period,"locked",true,"waiting",true,"stepId",step.toString());
  });
 }
 /** Another picked person confirms (CONFIRM) or refuses (REFUSE, with a note) a step that waits; never the person who asked. */
 public Map<String,Object> decidePeriodStep(Cmd c,UUID stepId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:read");
  Body b=Body.of(raw,"decision","note");
  String decision=b.text("decision",8),note=b.optText("note",240);
  if(!decision.equals("CONFIRM")&&!decision.equals("REFUSE"))throw BillingException.bad("invalid_decision");
  if(decision.equals("REFUSE")&&note==null)throw BillingException.bad("reason_required");
  return core.command(c,BillingCore.fingerprint("ledger.period.step","id",stepId,"body",new TreeMap<>(raw)),()->{
   MoneyHands.require(core,a,MoneyHands.MONTH);
   List<Map<String,Object>> rows=core.jdbc.queryForList("SELECT period,kind,reason,status,asked_by FROM "+S+"m19_period_lock_steps WHERE cell_id=? AND facility_id=? AND step_id=? FOR UPDATE",a.cell(),a.facility(),stepId);
   if(rows.isEmpty())throw BillingException.notFound("not_found");
   Map<String,Object> r=rows.getFirst();
   String period=(String)r.get("period"),kind=(String)r.get("kind");
   if(!"ASKED".equals(r.get("status")))throw BillingException.conflict("invalid_state");
   if(a.actor().equals(r.get("asked_by")))throw BillingException.denied("maker_checker_violation");
   if(decision.equals("REFUSE")){
    core.jdbc.update("UPDATE "+S+"m19_period_lock_steps SET status='REFUSED',decided_by=?,decided_at=clock_timestamp(),decision_note=? WHERE cell_id=? AND facility_id=? AND step_id=?",
     a.actor(),note,a.cell(),a.facility(),stepId);
    core.event(c,"LEDGER_PERIOD",periodId(a,period),kind+"_REFUSED","ASKED","REFUSED",null,Map.of("period",period,"stepId",stepId.toString()));
    return Map.of("period",period,"stepId",stepId.toString(),"status","REFUSED","locked",locked(a,period));
   }
   if("LOCK".equals(kind)&&locked(a,period))throw BillingException.conflict("period_already_locked");
   carryOut(c,stepId,period,kind,(String)r.get("reason"),note);
   return Map.of("period",period,"stepId",stepId.toString(),"status","CONFIRMED","locked","LOCK".equals(kind));
  });
 }

 // ------------------------------------------------------------------ journal reversal (corrections are reversing entries only)
 /**
  * Reverses one manual entry with a mirror journal dated today ({reason} required). An entry that belongs to another document (payment, refund,
  * deposit, bill, expense, transfer) is corrected through that document, so it is refused here. The person who posted the entry never reverses it.
  * A reversal cannot itself be reversed and an entry cannot be reversed twice; a locked current month refuses. The original entry never changes.
  * The database refuses the same cases (V1319).
  */
 public Map<String,Object> reverseJournal(Cmd c,UUID journalId,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:post");
  Body b=Body.of(raw==null?Map.of():raw,"reason");
  String reason=b.text("reason",240);LocalDate today=LocalDate.now(zone(a));
  return core.command(c,BillingCore.fingerprint("journal.reverse","id",journalId,"reason",reason),()->{
   // Journals are only ever added, so the runtime role may not lock the row: two people reversing one entry take turns on this lock instead.
   core.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended('m19.journal.reverse|'||?::text,0))::text",journalId.toString());
   Map<String,Object> j;
   try{j=core.jdbc.queryForMap("SELECT kind,currency,reverses_journal_id,posted_by FROM "+S+"m19_journals WHERE cell_id=? AND facility_id=? AND journal_id=?",a.cell(),a.facility(),journalId);}
   catch(org.springframework.dao.EmptyResultDataAccessException e){throw BillingException.notFound("not_found");}
   if(j.get("reverses_journal_id")!=null)throw BillingException.conflict("reversal_cannot_be_reversed");
   if(!"MANUAL_JOURNAL".equals(j.get("kind")))throw BillingException.conflict("journal_belongs_to_document");
   if(a.actor().equals(j.get("posted_by")))throw BillingException.denied("journal_reversal_same_person");
   Long done=core.jdbc.queryForObject("SELECT count(*) FROM "+S+"m19_journals WHERE cell_id=? AND facility_id=? AND reverses_journal_id=?",Long.class,a.cell(),a.facility(),journalId);
   if(done!=null&&done>0)throw BillingException.conflict("journal_already_reversed");
   assertPeriodOpen(a,today);
   List<Line> mirror=core.jdbc.query("SELECT account_code,debit_minor,credit_minor FROM "+S+"m19_journal_lines WHERE cell_id=? AND facility_id=? AND journal_id=? ORDER BY line_no",
    (rs,i)->new Line(rs.getString(1),rs.getLong(3),rs.getLong(2)),a.cell(),a.facility(),journalId);
   String cur=((String)j.get("currency")).trim();
   UUID reversal=core.post(a,"JOURNAL_REVERSAL","MANUAL_JOURNAL",journalId,cur,journalId,mirror);
   long n=core.nextNumber(a,"MANUAL_JOURNAL");
   core.jdbc.update("INSERT INTO "+S+"m19_manual_journals(cell_id,facility_id,journal_id,entry_number,journal_code,reference,label,value_date,line_labels,posted_by) "+
    "VALUES(?,?,?,?,?,?,?,?::date,?::jsonb,?)",a.cell(),a.facility(),reversal,n,"AN","REV-"+String.valueOf(journalId).substring(0,8),reason,today.toString(),core.encode(mirror.stream().map(l->"").toList()),a.actor());
   core.event(c,"JOURNAL",reversal,"REVERSED",null,"POSTED","m19.journal.reversed",Map.of("reversesJournalId",journalId.toString(),"entryNumber",n,"currency",cur));
   return Map.of("journalId",reversal.toString(),"reversesJournalId",journalId.toString(),"entryNumber",n,"currency",cur);
  });
 }

 // ------------------------------------------------------------------ treasury transfers (V518)
 /**
  * Moves money between two of the hospital's money accounts (class 5, or the account of a way of paying; the same accounts that can be reconciled) of
  * one currency: BANK_DEPOSIT, INTERNAL_TRANSFER or PETTY_CASH. With a shiftId the cash leaves the caller's own OPEN drawer in that currency, never
  * more than it holds, and the expected cash of the shift falls. Without one, cash comes from what was already counted
  * ({@link CashDrawer#countedCashHolds}). The database checks accounts and drawer too (V1326).
  */
 public Map<String,Object> transferMoney(Cmd c,Map<String,Object> raw){return transferMoney(c,raw,false);}
 /**
  * Who may move money: a person whose job the hospital picked (cash_banking_by). The counted cash of a closed shift is banked by the cashier of
  * that shift or by a person who approves shifts (m19:shift_approve). Call inside the scoped transaction.
  */
 void mayMove(OperationWorkflow.Actor a,UUID closedShiftId){
  MoneyHands.require(core,a,MoneyHands.BANKING);
  if(closedShiftId==null||a.permissions().contains("m19:shift_approve"))return;
  Long mine=core.jdbc.queryForObject("SELECT count(*) FROM "+S+"m19_shifts WHERE cell_id=? AND facility_id=? AND shift_id=? AND cashier_id=?",Long.class,a.cell(),a.facility(),closedShiftId,a.actor());
  if(mine==null||mine==0)throw BillingException.denied("shift_of_another_cashier");
 }
 /**
  * {@code asked}: the transfer was asked by this person and approved by another (CorrectionRequestService), so who may move was checked when it
  * was asked. {@code closedShiftId}: a bank deposit of the counted cash of that CLOSED shift, once per shift and never more than was counted (V1880).
  */
 Map<String,Object> transferMoney(Cmd c,Map<String,Object> raw,boolean asked){
  OperationWorkflow.Actor a=c.actor();a.require("m19:read");
  Body b=Body.of(raw,"kind","fromAccountCode","toAccountCode","amountMinor","currency","reference","shiftId","closedShiftId","feeMinor");
  UUID closedShiftId=b.optUuid("closedShiftId");
  String kind=b.text("kind",20),from=b.code("fromAccountCode"),to=b.code("toAccountCode"),cur=b.currency("currency"),ref=b.text("reference",160);
  UUID shiftId=b.optUuid("shiftId");
  long amount=b.minor("amountMinor");
  long fee=raw.get("feeMinor")==null?0L:b.minor("feeMinor");
  if(fee<0||fee>=amount&&fee>0)throw BillingException.bad("invalid_feeMinor");
  if(!List.of("BANK_DEPOSIT","INTERNAL_TRANSFER","PETTY_CASH").contains(kind))throw BillingException.bad("invalid_kind");
  if(amount<=0)throw BillingException.bad("invalid_amountMinor");
  if(from.equals(to))throw BillingException.bad("same_account");
  if(closedShiftId!=null&&(shiftId!=null||!"BANK_DEPOSIT".equals(kind)))throw BillingException.bad("invalid_closedShiftId");
  LocalDate today=LocalDate.now(zone(a));
  return core.command(c,BillingCore.fingerprint("treasury.transfer","body",new TreeMap<>(raw)),()->{
   if(!asked)mayMove(a,closedShiftId);
   assertPeriodOpen(a,today);
   for(String code:List.of(from,to)){
    Long ok=core.jdbc.queryForObject("SELECT count(*) FROM "+S+"m19_ledger_accounts WHERE cell_id=? AND facility_id=? AND code=? AND status='ACTIVE'",Long.class,a.cell(),a.facility(),code);
    if(ok==null||ok==0)throw BillingException.notConfigured("ledger_account_not_active");
    ok=core.jdbc.queryForObject("SELECT count(*) FROM "+S+"m19_ledger_accounts x WHERE x.cell_id=? AND x.facility_id=? AND x.code=? AND "+RECONCILABLE,Long.class,a.cell(),a.facility(),code);
    if(ok==null||ok==0)throw BillingException.conflict("transfer_money_accounts_only");
   }
   boolean cash=CashDrawer.isCashAccount(core,a,from);
   if(shiftId!=null){
    List<Map<String,Object>> sh=core.jdbc.queryForList("SELECT shift_id FROM "+S+"m19_shifts WHERE cell_id=? AND facility_id=? AND shift_id=? AND cashier_id=? AND status='OPEN' FOR SHARE",a.cell(),a.facility(),shiftId,a.actor());
    if(sh.isEmpty())throw BillingException.conflict("open_shift_required");
    if(!cash)throw BillingException.conflict("drawer_holds_cash_only");
    CashDrawer.takeOut(core,a,cur,amount);
   }
   if(closedShiftId!=null){
    // The shift is locked so that two people banking it at once meet here; the unique index refuses the second in any case.
    List<Map<String,Object>> sh=core.jdbc.queryForList("SELECT status,currency,counted_cash_minor FROM "+S+"m19_shifts WHERE cell_id=? AND facility_id=? AND shift_id=? FOR UPDATE",a.cell(),a.facility(),closedShiftId);
    if(sh.isEmpty())throw BillingException.notFound("shift_not_found");
    if(!"CLOSED".equals(sh.getFirst().get("status")))throw BillingException.conflict("shift_not_closed");
    if(!cash)throw BillingException.conflict("drawer_holds_cash_only");
    if(!cur.equals(sh.getFirst().get("currency").toString().trim()))throw BillingException.conflict("shift_currency_mismatch");
    Long done=core.jdbc.queryForObject("SELECT count(*) FROM "+S+"m19_treasury_transfers WHERE cell_id=? AND facility_id=? AND banked_shift_id=?",Long.class,a.cell(),a.facility(),closedShiftId);
    if(done!=null&&done>0)throw BillingException.conflict("shift_already_banked");
    if(amount>((Number)sh.getFirst().get("counted_cash_minor")).longValue())throw BillingException.conflict("more_than_counted");
   }
   // Asked after the shift itself, so that a shift still open is named as the reason.
   if(shiftId==null&&cash)CashDrawer.countedCashHolds(core,a,from,cur,amount);
   String feeAcc=null;
   if(fee>0){
    feeAcc=String.valueOf(org.medicuria.operations.FacilitySettings.number(core.jdbc,a.cell(),a.facility(),"M19","bank_charges_account"));
    Long ok=core.jdbc.queryForObject("SELECT count(*) FROM "+S+"m19_ledger_accounts WHERE cell_id=? AND facility_id=? AND code=? AND status='ACTIVE'",Long.class,a.cell(),a.facility(),feeAcc);
    if(ok==null||ok==0)throw BillingException.notConfigured("bank_charges_account_not_active");
   }
   UUID id=UUID.randomUUID();
   List<Line> lines=fee>0?List.of(new Line(to,amount-fee,0),new Line(feeAcc,fee,0),new Line(from,0,amount)):List.of(new Line(to,amount,0),new Line(from,0,amount));
   UUID journal=core.post(a,"TREASURY_TRANSFER","TREASURY_TRANSFER",id,cur,null,lines);
   core.jdbc.update("INSERT INTO "+S+"m19_treasury_transfers(cell_id,facility_id,transfer_id,kind,from_account_code,to_account_code,amount_minor,currency,reference,shift_id,journal_id,moved_by,fee_minor,fee_account_code,banked_shift_id) "+
    "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",a.cell(),a.facility(),id,kind,from,to,amount,cur,ref,shiftId,journal,a.actor(),fee,feeAcc,closedShiftId);
   Map<String,Object> moved=new LinkedHashMap<>(Map.of("kind",kind,"fromAccountCode",from,"toAccountCode",to,"amountMinor",amount,"feeMinor",fee,"currency",cur,"journalId",journal.toString()));
   if(closedShiftId!=null)moved.put("bankedShiftId",closedShiftId.toString());
   core.event(c,"TREASURY_TRANSFER",id,"MOVED",null,"MOVED","m19.treasury_transfer.moved",moved);
   return Map.of("transferId",id.toString(),"journalId",journal.toString(),"kind",kind,"amountMinor",amount,"currency",cur);
  });
 }
 /** Recent treasury transfers (deposit slips and petty-cash vouchers print from these rows). */
 public Map<String,Object> transfers(OperationWorkflow.Actor a){
  a.require("m19:read");
  return core.scoped(a,()->Map.of("canMove",MoneyHands.may(core,a,MoneyHands.BANKING),"pickedJobs",MoneyHands.picked(core,a,MoneyHands.BANKING),"items",core.jdbc.queryForList(
   "SELECT transfer_id::text AS \"transferId\",kind,from_account_code AS \"fromAccountCode\",to_account_code AS \"toAccountCode\",amount_minor AS \"amountMinor\",fee_minor AS \"feeMinor\",fee_account_code AS \"feeAccountCode\",currency,reference,shift_id::text AS \"shiftId\",banked_shift_id::text AS \"bankedShiftId\",journal_id::text AS \"journalId\",moved_at::text AS \"movedAt\" "+
   "FROM "+S+"m19_treasury_transfers WHERE cell_id=? AND facility_id=? ORDER BY moved_at DESC,transfer_id LIMIT 200",a.cell(),a.facility())));
 }

 // ------------------------------------------------------------------ sub-ledgers and export
 /**
  * One sub-ledger of one currency: PATIENTS (invoiced, paid, credited by patient account), COUNTER_SALES (the same by pharmacy counter sale, V1900), INSURERS (allocated, settled,
  * still owed by payer reference) or SUPPLIERS (approved-unpaid and paid by vendor). Figures are sums of stored rows only.
  */
 public Map<String,Object> subledger(OperationWorkflow.Actor a,String kind,String currency){
  a.require("m19:read");
  if(kind==null||!List.of("PATIENTS","COUNTER_SALES","INSURERS","SUPPLIERS").contains(kind))throw BillingException.bad("invalid_kind");
  String asked=currencyParam(currency);
  return core.scoped(a,()->{
   String cur=reportCurrency(a,asked);
   Map<String,Object> out=new LinkedHashMap<>();out.put("kind",kind);out.put("currency",cur);
   if(cur==null){out.put("items",List.of());return out;}
   List<Map<String,Object>> rows=switch(kind){
    case "PATIENTS","COUNTER_SALES"->core.jdbc.queryForList(
     "SELECT a.patient_ref::text AS \"patientRef\",l.display_name AS \"patientName\","+
     "coalesce(sum(i.total_minor) FILTER(WHERE i.status IN('ISSUED','SETTLED')),0) AS \"invoicedMinor\","+
     "coalesce(sum(i.paid_minor) FILTER(WHERE i.status IN('ISSUED','SETTLED')),0) AS \"paidMinor\","+
     "coalesce(sum(i.payer_allocated_minor+i.credited_minor) FILTER(WHERE i.status IN('ISSUED','SETTLED')),0) AS \"creditedMinor\","+
     "coalesce(sum(i.total_minor-i.paid_minor-i.payer_allocated_minor-i.credited_minor) FILTER(WHERE i.status IN('ISSUED','SETTLED')),0) AS \"balanceMinor\" "+
     "FROM "+S+"m19_accounts a LEFT JOIN "+S+"m19_invoices i ON i.cell_id=a.cell_id AND i.facility_id=a.facility_id AND i.account_id=a.account_id "+
     "LEFT JOIN "+S+"m19_patient_labels l ON l.cell_id=a.cell_id AND l.facility_id=a.facility_id AND l.patient_ref=a.patient_ref "+
     "WHERE a.cell_id=? AND a.facility_id=? AND a.currency=? AND a.account_kind=? GROUP BY a.patient_ref,l.display_name ORDER BY \"balanceMinor\" DESC,a.patient_ref LIMIT 501",a.cell(),a.facility(),cur,kind.equals("PATIENTS")?"PATIENT":CounterSaleService.KIND);
    case "INSURERS"->core.jdbc.queryForList(
     "SELECT al.payer_ref AS \"payerRef\","+
     "coalesce(sum(al.amount_minor) FILTER(WHERE al.status IN('ALLOCATED','SETTLED')),0) AS \"allocatedMinor\","+
     "coalesce(sum(al.amount_minor) FILTER(WHERE al.status='SETTLED'),0) AS \"settledMinor\","+
     "coalesce(sum(al.amount_minor) FILTER(WHERE al.status='ALLOCATED'),0) AS \"outstandingMinor\",count(*) AS \"allocations\" "+
     "FROM "+S+"m19_payer_allocations al WHERE al.cell_id=? AND al.facility_id=? AND al.currency=? GROUP BY al.payer_ref ORDER BY \"outstandingMinor\" DESC,al.payer_ref LIMIT 501",a.cell(),a.facility(),cur);
    default->core.jdbc.queryForList(
     "SELECT e.vendor_name AS \"vendorName\","+
     "coalesce(sum(e.net_minor+e.tax_minor) FILTER(WHERE e.status='APPROVED'),0) AS \"unpaidMinor\","+
     "coalesce(sum(e.net_minor+e.tax_minor) FILTER(WHERE e.status='PAID'),0) AS \"paidMinor\","+
     "coalesce(sum(e.net_minor+e.tax_minor) FILTER(WHERE e.status='DRAFT'),0) AS \"draftMinor\",count(*) FILTER(WHERE e.status<>'REFUSED') AS \"bills\" "+
     "FROM "+S+"m19_expenses e WHERE e.cell_id=? AND e.facility_id=? AND e.currency=? GROUP BY e.vendor_name ORDER BY \"unpaidMinor\" DESC,e.vendor_name LIMIT 501",a.cell(),a.facility(),cur);
   };
   cut(out,rows,500);
   return out;
  });
 }
 /**
  * The general ledger of one account in one currency: the balance before the From day, the entries of the period oldest first with the balance after
  * each, and the closing balance. The database adds up over all entries, so the balances are right on every page. Balances are debit less credit.
  */
 public Map<String,Object> accountMovements(OperationWorkflow.Actor a,String code,String currency,String from,String to,int offset,int limit){
  a.require("m19:read");
  if(!code.matches("[A-Za-z0-9_.:-]{1,40}"))throw BillingException.bad("invalid_accountCode");
  if(offset<0||limit<1||limit>200)throw BillingException.bad("invalid_limit");
  String asked=currencyParam(currency);LedgerSpan span=LedgerSpan.of(from,to,zone(a));
  return core.scoped(a,()->{
   List<String> name=core.jdbc.queryForList("SELECT "+LedgerAccountNames.shown("x.name")+" FROM "+S+"m19_ledger_accounts x WHERE x.cell_id=? AND x.facility_id=? AND x.code=?",String.class,a.cell(),a.facility(),code);
   if(name.isEmpty())throw BillingException.notFound("not_found");
   String cur=reportCurrency(a,asked);
   // One row for each entry: an entry may have several lines on the same account.
   String entries="WITH e AS (SELECT j.journal_id,j.posted_at,j.kind,sum(l.debit_minor)::bigint AS d,sum(l.credit_minor)::bigint AS c FROM "+S+"m19_journal_lines l "+
    "JOIN "+S+"m19_journals j ON j.cell_id=l.cell_id AND j.facility_id=l.facility_id AND j.journal_id=l.journal_id "+
    "WHERE l.cell_id=? AND l.facility_id=? AND l.account_code=? AND j.currency=? AND (?::timestamptz IS NULL OR j.posted_at<?::timestamptz) GROUP BY j.journal_id,j.posted_at,j.kind) ";
   Map<String,Object> sums=core.jdbc.queryForMap(entries+"SELECT coalesce(sum(d-c) FILTER(WHERE posted_at<?::timestamptz),0)::bigint AS before,coalesce(sum(d-c),0)::bigint AS closing,"+
    "count(*) FILTER(WHERE ?::timestamptz IS NULL OR posted_at>=?::timestamptz) AS total FROM e",a.cell(),a.facility(),code,cur,span.until(),span.until(),span.from(),span.from(),span.from());
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("accountCode",code);out.put("accountName",name.getFirst());out.put("currency",cur);
   out.put("broughtForwardMinor",num(sums.get("before")));out.put("closingMinor",num(sums.get("closing")));out.put("total",num(sums.get("total")));out.put("offset",offset);out.put("limit",limit);
   out.put("items",core.jdbc.queryForList(entries+"SELECT journal_id::text AS \"journalId\",posted_at AS \"postedAt\",kind,d AS \"debitMinor\",c AS \"creditMinor\",b AS \"balanceMinor\" "+
    "FROM (SELECT e.*,(sum(d-c) OVER(ORDER BY posted_at,journal_id))::bigint AS b FROM e) x WHERE ?::timestamptz IS NULL OR posted_at>=?::timestamptz ORDER BY posted_at,journal_id LIMIT ? OFFSET ?",
    a.cell(),a.facility(),code,cur,span.until(),span.until(),span.from(),span.from(),limit,offset));
   return out;
  });
 }
 /** The rows of a bounded read ({@code limit}+1 were asked for) and whether more exist, so that no list ends in silence. */
 private static void cut(Map<String,Object> out,List<Map<String,Object>> rows,int limit){
  out.put("truncated",rows.size()>limit);out.put("items",rows.size()>limit?rows.subList(0,limit):rows);
 }
 /**
  * What the books still carry from before V1970, to read only: bills that were cancelled while a deposit stayed used on them (the deposit is taken off with
  * DepositService.release), and entries written by hand that stand on another day than the one the person gave. Nothing here is changed.
  */
 public Map<String,Object> checks(OperationWorkflow.Actor a){
  a.require("m19:read");ZoneId zone=zone(a);
  return core.scoped(a,()->{
   Map<String,Object> out=new LinkedHashMap<>(),bills=new LinkedHashMap<>(),entries=new LinkedHashMap<>();
   cut(bills,core.jdbc.queryForList("SELECT x.application_id::text AS \"applicationId\",x.deposit_id::text AS \"depositId\",d.receipt_number AS \"depositReceiptNumber\",x.invoice_id::text AS \"invoiceId\",i.invoice_number AS \"invoiceNumber\","+
    "ac.patient_ref::text AS \"patientRef\",x.amount_minor AS \"amountMinor\",x.currency,i.cancelled_at AS \"cancelledAt\" FROM "+S+"m19_invoices i "+
    "JOIN "+S+"m19_deposit_applications x ON x.cell_id=i.cell_id AND x.facility_id=i.facility_id AND x.invoice_id=i.invoice_id "+
    "JOIN "+S+"m19_folio_deposits d ON d.cell_id=x.cell_id AND d.facility_id=x.facility_id AND d.deposit_id=x.deposit_id "+
    "JOIN "+S+"m19_accounts ac ON ac.cell_id=i.cell_id AND ac.facility_id=i.facility_id AND ac.account_id=i.account_id "+
    "WHERE i.cell_id=? AND i.facility_id=? AND i.status='CANCELLED' AND "+DepositService.LIVE+" ORDER BY i.cancelled_at DESC,x.application_id LIMIT 201",a.cell(),a.facility()),200);
   cut(entries,core.jdbc.queryForList("SELECT m.journal_id::text AS \"journalId\",m.journal_code||'-'||lpad(m.entry_number::text,greatest(6,length(m.entry_number::text)),'0') AS \"entryNumber\",m.label,m.value_date::text AS \"valueDate\","+
    "(j.posted_at AT TIME ZONE ?::text)::date::text AS \"bookDate\" FROM "+S+"m19_manual_journals m JOIN "+S+"m19_journals j ON j.cell_id=m.cell_id AND j.facility_id=m.facility_id AND j.journal_id=m.journal_id "+
    "WHERE m.cell_id=? AND m.facility_id=? AND m.value_date<>(j.posted_at AT TIME ZONE ?::text)::date ORDER BY j.posted_at DESC,m.journal_id LIMIT 201",sql(zone),a.cell(),a.facility(),sql(zone)),200);
   out.put("depositsOnCancelledBills",bills);out.put("entriesOnAnotherDay",entries);
   return out;
  });
 }
 /** Flat journal-line export of one currency (the screen turns these real rows into CSV). {@code truncated}: more lines exist than were given. */
 public Map<String,Object> exportJournals(OperationWorkflow.Actor a,String currency,String from,String to){
  a.require("m19:read");
  String asked=currencyParam(currency);
  ZoneId zone=zone(a);
  LocalDate f=(from==null||from.isBlank())?null:dateParam(from,"from",zone);
  LocalDate t=(to==null||to.isBlank())?null:dateParam(to,"to",zone);
  if(f!=null&&t!=null&&t.isBefore(f))throw BillingException.bad("invalid_period");
  return core.scoped(a,()->{
   String cur=reportCurrency(a,asked);
   Map<String,Object> out=new LinkedHashMap<>();out.put("currency",cur);
   if(cur==null){out.put("items",List.of());return out;}
   cut(out,core.jdbc.queryForList(
    "SELECT j.journal_id::text AS \"journalId\",j.posted_at::text AS \"postedAt\",j.kind,l.line_no AS \"lineNo\",l.account_code AS \"accountCode\",l.debit_minor AS \"debitMinor\",l.credit_minor AS \"creditMinor\" "+
    "FROM "+S+"m19_journal_lines l JOIN "+S+"m19_journals j ON j.cell_id=l.cell_id AND j.facility_id=l.facility_id AND j.journal_id=l.journal_id "+
    "WHERE l.cell_id=? AND l.facility_id=? AND j.currency=? AND (?::date IS NULL OR (j.posted_at AT TIME ZONE ?::text)::date>=?) AND (?::date IS NULL OR (j.posted_at AT TIME ZONE ?::text)::date<=?) "+
    "ORDER BY j.posted_at,j.journal_id,l.line_no LIMIT 5001",a.cell(),a.facility(),cur,f,sql(zone),f,t,sql(zone),t),5000);
   return out;
  });
 }

}
