package org.medicuria.analytics;

import static org.medicuria.analytics.Db.m;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Date;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Service;
import org.medicuria.analytics.Db.Reply;
import org.medicuria.analytics.domain.Domain;
import org.medicuria.analytics.domain.Domain.*;

/**
 * M28 programme indicator projection. Computes the indicators of the programme pages MAL-F-P01, UHC-F-P12 and FIN-F-P13 from ACTIVE definitions that two
 * people approved in programmes-core, over records that exist there (case kernel, reports, coverage requests, remittance lines, M19 expenditure feed).
 * It reads them through the column grants of programmes V010 and writes only its own values. A definition that is not ACTIVE, whose hash does not
 * match its content, or whose basis M28 does not know, gives no number. Small counts are suppressed with the stricter of the definition's minimum and
 * the approved M28 suppression policy of the domain; unknown is never shown as zero.
 */
@Service
public class ProgrammeIndicatorService {
 private static final String P="medicuria_programmes.";
 static final Map<String,String> DOMAIN=Map.of("MAL-F-P01","CLINICAL","UHC-F-P12","OPERATIONS","FIN-F-P13","FINANCIAL");
 static final Set<String> AMOUNT_BASES=Set.of("EXPENDITURE","CLAIMED_AMOUNT","PAID_AMOUNT");
 static final Map<String,String> BASIS_PAGE=Map.ofEntries(
  Map.entry("CASES_RECORDED","MAL-F-P01"),Map.entry("CASES_CONFIRMED","MAL-F-P01"),Map.entry("CASES_NOTIFIED","MAL-F-P01"),Map.entry("REPORTS_EXPECTED","MAL-F-P01"),
  Map.entry("REPORTS_SUBMITTED","MAL-F-P01"),Map.entry("REPORTS_COMPLETE","MAL-F-P01"),Map.entry("APPLICATIONS","UHC-F-P12"),Map.entry("APPLICATIONS_APPROVED","UHC-F-P12"),
  Map.entry("CLAIM_LINES","UHC-F-P12"),Map.entry("CLAIM_LINES_MATCHED","UHC-F-P12"),Map.entry("EXPENDITURE","FIN-F-P13"),Map.entry("CLAIMED_AMOUNT","FIN-F-P13"),
  Map.entry("PAID_AMOUNT","FIN-F-P13"));
 private final Db db;private final MetricService metrics;
 public ProgrammeIndicatorService(Db db,MetricService metrics){this.db=db;this.metrics=metrics;}

 public record ComputeRequest(LocalDate periodStart,LocalDate periodEnd){}
 /** What one basis gives for a period: a value per currency (null for counts), and the gaps that make it incomplete or unknown. */
 record Measure(Map<String,BigDecimal> values,List<String> gaps,boolean unknown,Instant watermark){Measure{values=new HashMap<>(values);gaps=List.copyOf(gaps);}}

 private static String page(String v){
  if(v==null||!DOMAIN.containsKey(v))throw new Violation("invalid_query");
  return v;
 }
 /** Reads of programmes-core run as the restricted M28 runtime; a missing grant is reported, never turned into an empty list. */
 private <T> T source(java.util.function.Supplier<T> read){
  try{return read.get();}catch(DataAccessException e){throw new Violation("programme_source_unavailable");}
 }

 /** Same canonical text and hash as programmes-core (Indicators.hash): sorted keys, strings escaped, integers plain, nulls left out. */
 static String definitionHash(Map<String,Object> d){
  TreeMap<String,Object> t=new TreeMap<>();
  for(String k:List.of("page_id","indicator_key","name_en","name_fr","unit","numerator_basis","numerator_filter","denominator_basis","denominator_filter","min_cell")){
   Object v=d.get(Db.camel(k));
   if(v!=null)t.put(k,v);
  }
  StringBuilder b=new StringBuilder("{");boolean first=true;
  for(var e:t.entrySet()){
   if(!first)b.append(',');first=false;
   str(e.getKey(),b);b.append(':');
   if(e.getValue() instanceof Number n)b.append(n.longValue());else str(String.valueOf(e.getValue()).strip(),b);
  }
  return Domain.sha256(b.append('}').toString());
 }
 private static void str(String s,StringBuilder b){
  b.append('"');
  for(int i=0;i<s.length();i++){char c=s.charAt(i);if(c=='"'||c=='\\')b.append('\\').append(c);else if(c<32)b.append(String.format("\\u%04x",(int)c));else b.append(c);}
  b.append('"');
 }

 // ---------------------------------------------------------------- read
 /** The page's ACTIVE definitions with their latest value per period and currency. A definition without a computed value says NOT_COMPUTED. */
 public Map<String,Object> read(Actor a,String pageId,LocalDate from,LocalDate to){
  String page=page(pageId);a.require(Perm.readFor(DOMAIN.get(page)));
  return db.scoped(a,()->{
   List<Map<String,Object>> defs=source(()->db.rows("SELECT id,page_id,indicator_key,revision,name_en,name_fr,unit,numerator_basis,numerator_filter,denominator_basis,denominator_filter,"+
    "min_cell,definition_hash,version FROM "+P+"indicator_definitions WHERE page_id=? AND status='ACTIVE' ORDER BY indicator_key",page));
   List<Map<String,Object>> items=new ArrayList<>();
   for(Map<String,Object> d:defs){
    // Only the latest computation of each period is read: a newer run replaces all rows of an older one (another currency, or unknown before data).
    List<Map<String,Object>> values=db.rows("SELECT v.period_start,v.period_end,v.currency,v.state,v.numerator,v.denominator,v.value,v.min_cell_applied,v.threshold_source,v.gaps,v.source_watermark,v.computed_at "+
     "FROM medicuria_analytics.programme_indicator_values v WHERE v.computation_id IN (SELECT DISTINCT ON (period_start,period_end) computation_id FROM medicuria_analytics.programme_indicator_values "+
     "WHERE page_id=? AND definition_id=? AND definition_hash=? AND (?::date IS NULL OR period_start>=?) AND (?::date IS NULL OR period_end<=?) ORDER BY period_start,period_end,computed_at DESC,computation_id) "+
     "ORDER BY v.period_start DESC,v.period_end DESC,v.currency NULLS FIRST LIMIT 200",
     page,d.get("id"),d.get("definitionHash"),from==null?null:Date.valueOf(from),from==null?null:Date.valueOf(from),to==null?null:Date.valueOf(to),to==null?null:Date.valueOf(to));
    Map<String,Object> item=new LinkedHashMap<>(d);
    item.put("state",values.isEmpty()?"NOT_COMPUTED":"COMPUTED");
    item.put("values",values);
    items.add(item);
   }
   return m("pageId",page,"domain",DOMAIN.get(page),"items",items,"state",defs.isEmpty()?"NO_APPROVED_DEFINITION":"OK");
  });
 }

 // ---------------------------------------------------------------- compute
 @SuppressWarnings("unchecked")
 public Reply compute(Actor a,UUID cmd,UUID definitionId,ComputeRequest r){
  a.require(Perm.COMPUTE);
  if(r==null||r.periodStart()==null||r.periodEnd()==null||r.periodEnd().isBefore(r.periodStart())||r.periodEnd().toEpochDay()-r.periodStart().toEpochDay()>366)throw new Violation("invalid_period");
  return db.command(a,cmd,"PROGRAMME_INDICATOR|"+definitionId,r,()->{
   List<Map<String,Object>> found=source(()->db.rows("SELECT id,page_id,indicator_key,revision,name_en,name_fr,unit,numerator_basis,numerator_filter,denominator_basis,denominator_filter,"+
    "min_cell,definition_hash,status,version FROM "+P+"indicator_definitions WHERE id=?",definitionId));
   if(found.isEmpty())throw new Violation("not_found");
   Map<String,Object> d=found.getFirst();
   if(!"ACTIVE".equals(d.get("status")))throw new Violation("definition_not_approved");
   if(!definitionHash(d).equals(String.valueOf(d.get("definitionHash")).trim()))throw new Violation("definition_integrity_failed");
   String page=(String)d.get("pageId"),domain=DOMAIN.get(page),unit=(String)d.get("unit");
   a.require(Perm.readFor(domain));
   String nb=(String)d.get("numeratorBasis"),db_=(String)d.get("denominatorBasis");
   if(!page.equals(BASIS_PAGE.get(nb))||(db_!=null&&!page.equals(BASIS_PAGE.get(db_))))throw new Violation("basis_not_supported");
   MetricService.Thresholds th=metrics.thresholds(domain);
   int minCell=Math.max(((Number)d.get("minCell")).intValue(),th.minCellFloor());
   Instant from=r.periodStart().atStartOfDay(db.zone()).toInstant(),to=r.periodEnd().plusDays(1).atStartOfDay(db.zone()).toInstant();
   Measure num=source(()->measure(nb,(String)d.get("numeratorFilter"),r,from,to));
   Measure den=db_==null?null:source(()->measure(db_,(String)d.get("denominatorFilter"),r,from,to));
   boolean amount=AMOUNT_BASES.contains(nb);
   UUID computation=UUID.randomUUID();
   List<Map<String,Object>> written=new ArrayList<>();
   Set<String> currencies=new TreeSet<>(Comparator.nullsFirst(Comparator.naturalOrder()));
   currencies.addAll(num.values().keySet());if(den!=null)currencies.addAll(den.values().keySet());
   if(currencies.isEmpty())currencies.add(null);
   List<String> gaps=new ArrayList<>(num.gaps());if(den!=null)den.gaps().forEach(g->{if(!gaps.contains(g))gaps.add(g);});
   boolean unknown=num.unknown()||(den!=null&&den.unknown());
   Instant watermark=num.watermark();
   for(String cur:currencies){
    BigDecimal n=num.values().get(cur),q=den==null?null:den.values().get(cur);
    String state;BigDecimal value=null,numerator=null,denominator=null;List<String> rowGaps=new ArrayList<>(gaps);
    if(unknown||n==null||(den!=null&&q==null)){state="NO_DATA";if(rowGaps.isEmpty())rowGaps.add("no_source_records");}
    else if(den!=null&&q.signum()==0){state="NO_DATA";rowGaps.add("denominator_zero");}
    else if(!amount&&(den==null?n:q).compareTo(BigDecimal.valueOf(minCell))<0)state="SUPPRESSED";
    else{
     numerator=n;denominator=q;
     value=den==null?n:n.multiply(BigDecimal.valueOf(100)).divide(q,6,RoundingMode.HALF_UP);
     state=rowGaps.isEmpty()?"OK":"INCOMPLETE";
    }
    if("SUPPRESSED".equals(state))rowGaps.clear();
    UUID id=UUID.randomUUID();
    db.jdbc.update("INSERT INTO medicuria_analytics.programme_indicator_values(id,cell_id,facility_id,computation_id,definition_id,definition_version,definition_hash,page_id,indicator_key,revision,"+
     "domain,unit,period_start,period_end,currency,state,numerator,denominator,value,min_cell_applied,threshold_source,gaps,source_watermark,computed_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
     id,a.cell(),a.facility(),computation,definitionId,((Number)d.get("version")).longValue(),String.valueOf(d.get("definitionHash")).trim(),page,d.get("indicatorKey"),d.get("revision"),
     domain,unit,Date.valueOf(r.periodStart()),Date.valueOf(r.periodEnd()),cur,state,numerator,denominator,value,minCell,th.source(),rowGaps.toArray(String[]::new),
     watermark==null?null:Timestamp.from(watermark),a.id());
    written.add(m("currency",cur,"state",state,"numerator",numerator,"denominator",denominator,"value",value,"gaps",rowGaps));
   }
   db.audit(a,cmd,"PROGRAMME_INDICATOR",definitionId,"COMPUTE","ACTIVE","ACTIVE",((Number)d.get("version")).longValue(),
    m("computation",computation.toString(),"page",page,"key",d.get("indicatorKey"),"period",r.periodStart()+".."+r.periodEnd(),"definitionHash",String.valueOf(d.get("definitionHash")).trim(),
     "minCell",minCell,"thresholdSource",th.source(),"rows",written.size()));
   return new Reply(200,m("computation",computation.toString(),"definitionId",definitionId.toString(),"pageId",page,"indicatorKey",d.get("indicatorKey"),
    "periodStart",r.periodStart().toString(),"periodEnd",r.periodEnd().toString(),"minCellApplied",minCell,"values",written));
  });
 }

 private long count(String sql,Object...args){return db.jdbc.queryForObject(sql,Long.class,args);}
 private static Map<String,BigDecimal> one(long n){Map<String,BigDecimal> v=new HashMap<>();v.put(null,BigDecimal.valueOf(n));return v;}

 /** One basis over one period. The SQL is fixed per basis; the filter is a bound parameter. */
 Measure measure(String basis,String filter,ComputeRequest r,Instant from,Instant to){
  Timestamp f=Timestamp.from(from),t=Timestamp.from(to);Date ds=Date.valueOf(r.periodStart()),de=Date.valueOf(r.periodEnd());
  String mal="SELECT code FROM "+P+"sur_conditions WHERE status='ACTIVE' AND 'MAL'=ANY(programmes)";
  switch(basis){
   case "CASES_RECORDED","CASES_CONFIRMED","CASES_NOTIFIED"->{
    if(db.jdbc.queryForList(mal,String.class).isEmpty())return new Measure(Map.of(),List.of("no_approved_condition"),true,null);
    String extra=switch(basis){case "CASES_CONFIRMED"->" AND state='confirmed'";case "CASES_NOTIFIED"->" AND notified_revision IS NOT NULL";default->"";};
    return new Measure(one(count("SELECT count(*) FROM "+P+"sur_cases WHERE condition_code IN("+mal+") AND (?::text IS NULL OR condition_code=?) AND state<>'retracted' "+
     "AND first_observed_at>=? AND first_observed_at<?"+extra,filter,filter,f,t)),List.of(),false,null);
   }
   case "REPORTS_EXPECTED","REPORTS_SUBMITTED","REPORTS_COMPLETE"->{
    if(db.jdbc.queryForList(mal,String.class).isEmpty())return new Measure(Map.of(),List.of("no_approved_condition"),true,null);
    String roster="FROM "+P+"sur_report_roster o WHERE o.conditions && ARRAY("+mal+")::text[] AND o.period_start>=? AND o.period_start<=?";
    String extra=switch(basis){
     case "REPORTS_SUBMITTED"->" AND EXISTS(SELECT 1 FROM "+P+"sur_report_revisions v WHERE v.roster_id=o.id AND v.status='SUBMITTED')";
     case "REPORTS_COMPLETE"->" AND EXISTS(SELECT 1 FROM "+P+"sur_report_revisions v WHERE v.roster_id=o.id AND v.status='SUBMITTED' AND v.completeness='COMPLETE')";
     default->"";};
    return new Measure(one(count("SELECT count(*) "+roster+extra,ds,de)),List.of(),false,null);
   }
   case "APPLICATIONS"->{return new Measure(one(count("SELECT count(*) FROM "+P+"applications WHERE (?::text IS NULL OR kind=?) AND created_at>=? AND created_at<?",filter,filter,f,t)),List.of(),false,null);}
   case "APPLICATIONS_APPROVED"->{return new Measure(one(count("SELECT count(*) FROM "+P+"applications WHERE (?::text IS NULL OR kind=?) AND status='APPROVED' AND decided_at>=? AND decided_at<?",filter,filter,f,t)),List.of(),false,null);}
   case "CLAIM_LINES","CLAIM_LINES_MATCHED"->{
    String extra="CLAIM_LINES_MATCHED".equals(basis)?" AND l.status='MATCHED'":"";
    return new Measure(one(count("SELECT count(*) FROM "+P+"remittance_lines l JOIN "+P+"remittances x ON x.id=l.remittance_id WHERE x.value_date>=? AND x.value_date<=?"+extra,ds,de)),List.of(),false,null);
   }
   case "CLAIMED_AMOUNT","PAID_AMOUNT"->{
    String col="CLAIMED_AMOUNT".equals(basis)?"l.claimed_minor":"l.paid_minor";
    Map<String,BigDecimal> v=new HashMap<>();
    for(var row:db.jdbc.queryForList("SELECT x.currency AS cur,sum("+col+") AS total FROM "+P+"remittance_lines l JOIN "+P+"remittances x ON x.id=l.remittance_id "+
     "WHERE x.value_date>=? AND x.value_date<=? GROUP BY x.currency",ds,de))v.put(String.valueOf(row.get("cur")).trim(),new BigDecimal(String.valueOf(row.get("total"))));
    return new Measure(v,v.isEmpty()?List.of("no_source_records"):List.of(),v.isEmpty(),null);
   }
   case "EXPENDITURE"->{return expenditure(filter,from,to);}
   default->throw new Violation("basis_not_supported");
  }
 }
 /**
  * Spending in a period is the movement of the cumulative M19 balances between the last feed at or before the start and the last feed at or before the
  * end. Without both feeds, or with a different currency, it is unknown. With a function filter, any unmapped account makes it INCOMPLETE.
  */
 private Measure expenditure(String filter,Instant from,Instant to){
  String last="SELECT id,as_of,currency,unmapped_accounts FROM "+P+"expenditure_feeds WHERE as_of<=? ORDER BY as_of DESC LIMIT 1";
  var opening=db.rows(last,Timestamp.from(from)).stream().findFirst();
  var closing=db.rows(last,Timestamp.from(to.minusMillis(1))).stream().findFirst();
  if(opening.isEmpty()||closing.isEmpty())return new Measure(Map.of(),List.of(opening.isEmpty()?"opening_feed_missing":"closing_feed_missing"),true,null);
  var o=opening.get();var c=closing.get();
  if(o.get("id").equals(c.get("id")))return new Measure(Map.of(),List.of("no_feed_in_period"),true,null);
  if(!o.get("currency").equals(c.get("currency")))return new Measure(Map.of(),List.of("currency_changed"),true,null);
  String sum="SELECT coalesce(sum(net_minor),0) FROM "+P+"expenditure_lines WHERE feed_id=? AND (?::text IS NULL OR sha_function=?)";
  BigDecimal close=db.jdbc.queryForObject(sum,BigDecimal.class,c.get("id"),filter,filter),open=db.jdbc.queryForObject(sum,BigDecimal.class,o.get("id"),filter,filter);
  List<String> gaps=new ArrayList<>();
  if(filter!=null&&(!((List<?>)o.get("unmappedAccounts")).isEmpty()||!((List<?>)c.get("unmappedAccounts")).isEmpty()))gaps.add("unmapped_accounts");
  return new Measure(Map.of(String.valueOf(c.get("currency")),close.subtract(open)),gaps,false,Instant.parse((String)c.get("asOf")));
 }
}
