package org.medicuria.operations.billing;

import java.util.*;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * What a bill is for, in the categories of the cashier's drawing (drawing 1: Consultation, Laboratory, Imaging, Pharmacy, Procedures, Ward,
 * Theatre, Maternity, Other). The category comes only from the recorded source kind of each charge on the bill; a kind this list does not know
 * is OTHER, never guessed into a clinical one. Amounts are the bill's own lines (net + tax), not what is still owed.
 */
final class BillCategories {
 private BillCategories(){}
 /** The order of the drawing. */
 static final List<String> ORDER=List.of("CONSULTATION","LAB_TEST","IMAGING","MEDICATION","PROCEDURE","WARD","THEATRE","MATERNITY","OTHER");
 /**
  * Category of one charge row {@code c}. The capture worker's PROCEDURE items are theatre cases that started (M14, V499) and are read as THEATRE;
  * a PROCEDURE charge a person captured stays a procedure.
  */
 private static final String CATEGORY="CASE WHEN c.source_kind IN('CONSULTATION','TRIAGE_ARRIVAL','REGISTRATION') THEN 'CONSULTATION' WHEN c.source_kind IN('LAB_TEST','LABORATORY') THEN 'LAB_TEST' "+
  "WHEN c.source_kind='IMAGING' THEN 'IMAGING' WHEN c.source_kind IN('DISPENSE','EMAR_DOSE','MEDICATION','PHARMACY','COUNTER_SALE') THEN 'MEDICATION' "+
  "WHEN c.source_kind IN('BED','BED_DAY','WARD_ROUND','WARD') THEN 'WARD' WHEN c.source_kind IN('THEATRE','SURGERY') THEN 'THEATRE' WHEN c.source_kind IN('MATERNITY','DELIVERY','BIRTH','ANTENATAL') THEN 'MATERNITY' "+
  "WHEN c.source_kind IN('TRANSFUSION','PHYSIOTHERAPY','SPECIALTY') THEN 'PROCEDURE' WHEN c.source_kind IN('PROCEDURE','PROCEDURES') THEN CASE WHEN EXISTS(SELECT 1 FROM medicuria_operations.m19_billable_items b WHERE b.cell_id=c.cell_id AND b.facility_id=c.facility_id "+
  "AND b.source_kind='PROCEDURE' AND b.source_ref::text=c.source_ref) THEN 'THEATRE' ELSE 'PROCEDURE' END ELSE 'OTHER' END";

 /** [{category, amountMinor}] of each invoice, in the drawn order. Call inside the scoped transaction of the list that shows them. */
 static Map<UUID,List<Map<String,Object>>> of(BillingCore core,OperationWorkflow.Actor a,Collection<UUID> invoices){
  Map<UUID,List<Map<String,Object>>> out=new HashMap<>();
  if(invoices.isEmpty())return out;
  for(Map<String,Object> r:core.jdbc.queryForList("SELECT x.invoice_id,x.category,sum(x.amount) AS amount FROM (SELECT il.invoice_id,il.net_minor+il.tax_minor AS amount,"+CATEGORY+" AS category "+
    "FROM medicuria_operations.m19_invoice_lines il JOIN medicuria_operations.m19_charges c ON c.cell_id=il.cell_id AND c.facility_id=il.facility_id AND c.charge_id=il.charge_id "+
    "WHERE il.cell_id=? AND il.facility_id=? AND il.invoice_id=ANY(?::uuid[])) x GROUP BY x.invoice_id,x.category",
    a.cell(),a.facility(),invoices.stream().distinct().map(UUID::toString).toArray(String[]::new))){
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("category",r.get("category"));m.put("amountMinor",((Number)r.get("amount")).longValue());
   out.computeIfAbsent((UUID)r.get("invoice_id"),k->new ArrayList<>()).add(m);
  }
  for(List<Map<String,Object>> l:out.values())l.sort(Comparator.comparingInt(m->ORDER.indexOf((String)m.get("category"))));
  return out;
 }
 /**
  * The same for what an account owes that is not issued yet: its charges on the listed drafts, when {@code posted} its POSTED charges, and when
  * {@code ready} the automatic charges the cashier may collect at once ({@link ChargeCaptureService#READY}).
  * Keyed by account. Call inside the scoped transaction of the list that shows them.
  */
 static Map<UUID,List<Map<String,Object>>> ofUnissued(BillingCore core,OperationWorkflow.Actor a,Collection<UUID> accounts,Collection<UUID> drafts,boolean posted,boolean ready){
  Map<UUID,List<Map<String,Object>>> out=new HashMap<>();
  if(accounts.isEmpty())return out;
  for(Map<String,Object> r:core.jdbc.queryForList("SELECT x.account_id,x.category,sum(x.amount) AS amount FROM (SELECT c.account_id,c.net_minor+c.tax_minor AS amount,"+CATEGORY+" AS category "+
    "FROM medicuria_operations.m19_charges c WHERE c.cell_id=? AND c.facility_id=? AND c.account_id=ANY(?::uuid[]) AND ((?::boolean AND c.status='POSTED') OR (?::boolean AND "+ChargeCaptureService.READY+") OR (c.status='INVOICED' AND c.invoice_id=ANY(?::uuid[])))) x "+
    "GROUP BY x.account_id,x.category",
    a.cell(),a.facility(),accounts.stream().distinct().map(UUID::toString).toArray(String[]::new),posted,ready,drafts.stream().distinct().map(UUID::toString).toArray(String[]::new))){
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("category",r.get("category"));m.put("amountMinor",((Number)r.get("amount")).longValue());
   out.computeIfAbsent((UUID)r.get("account_id"),k->new ArrayList<>()).add(m);
  }
  for(List<Map<String,Object>> l:out.values())l.sort(Comparator.comparingInt(m->ORDER.indexOf((String)m.get("category"))));
  return out;
 }
 /**
  * An amount paid on a bill, shared over the bill's categories in proportion to their part of it. The shares always add up to the amount: the last
  * category takes what rounding leaves. A bill without lines counts as OTHER.
  */
 static Map<String,Long> share(List<Map<String,Object>> categories,long paid){
  Map<String,Long> out=new LinkedHashMap<>();long whole=0,left=paid;
  for(Map<String,Object> m:categories)whole+=((Number)m.get("amountMinor")).longValue();
  if(whole<=0){out.put("OTHER",paid);return out;}
  for(int i=0;i<categories.size();i++){
   Map<String,Object> m=categories.get(i);
   long part=i==categories.size()-1?left:BillingService.taxShare(((Number)m.get("amountMinor")).longValue(),paid,whole);
   left-=part;out.merge((String)m.get("category"),part,Long::sum);
  }
  return out;
 }
 /** The category with the largest amount (the first one drawn when equal); null for a bill without lines. */
 static String main(List<Map<String,Object>> categories){
  String best=null;long most=Long.MIN_VALUE;
  for(Map<String,Object> m:categories){long v=((Number)m.get("amountMinor")).longValue();if(v>most){most=v;best=(String)m.get("category");}}
  return best;
 }
}
