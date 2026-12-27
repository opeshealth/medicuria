package org.medicuria.pharmacy;

import static org.medicuria.pharmacy.Db.S;
import static org.medicuria.pharmacy.StatisticsReport.by;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.pharmacy.Domain.*;
import org.medicuria.pharmacy.StatisticsReport.Period;
import org.medicuria.pharmacy.StatisticsReport.Refusal;

/**
 * Hospital statistician figures for the pharmacy (contract v1, area "pharmacy"). Read only, this service's own tables only, the caller's own facility only:
 * every query runs inside {@link Db#scoped}, so the module gate, the restricted role and row-level security apply exactly as for any other read.
 * Aggregates only. No query selects a patient reference, a patient label, a prescriber, an actor, a recipient or any free text.
 * Stock is rebuilt from the immutable ledger, never from the current balance; quantities of different units are never added together.
 */
@Service
public class StatisticsService {
 public static final String AREA="pharmacy";
 private static final String P="pharmacy.",BATCH=" JOIN "+S+"batches b ON b.cell_id=l.cell_id AND b.facility_id=l.facility_id AND b.batch_id=l.batch_id ";
 private final Db db;
 private final MedicineList medicines;
 public StatisticsService(Db db,org.springframework.beans.factory.ObjectProvider<MedicineList> medicines){this.db=db;this.medicines=medicines.getIfAvailable(()->MedicineList.NONE);}

 /** One product in one unit. A product held in two units is two lines. */
 record Line(String product,String unit) implements Comparable<Line> {
  @Override public int compareTo(Line o){int c=product.compareTo(o.product);return c!=0?c:unit.compareTo(o.unit);}
 }
 /** Ledger movements of one line: signed on-hand deltas before the period (opening), per entry type in the period, and per local day of the period. */
 static final class Stock {
  BigDecimal opening=BigDecimal.ZERO;
  final Map<String,BigDecimal> moved=new HashMap<>(),adjustedOutByReason=new TreeMap<>();
  final BigDecimal[] daily;
  Instant first;
  Stock(int days){daily=new BigDecimal[days];}
  BigDecimal moved(String type){return moved.getOrDefault(type,BigDecimal.ZERO);}
  /** Opening stock plus every on-hand movement in the period. */
  BigDecimal closing(){BigDecimal c=opening;for(BigDecimal v:moved.values())c=c.add(v);return c;}
  /** Adds a movement to the opening stock (before the period) or to its day. */
  void add(int bucket,String type,String reason,BigDecimal delta,Instant firstAt){
   if(first==null||firstAt.isBefore(first))first=firstAt;
   if(bucket<=0){opening=opening.add(delta);return;}
   moved.merge(type,delta,BigDecimal::add);
   int day=Math.min(bucket,daily.length)-1;
   daily[day]=daily[day]==null?delta:daily[day].add(delta);
   if("ADJUST_OUT".equals(type)&&reason!=null)adjustedOutByReason.merge(reason,delta.negate(),BigDecimal::add);
  }
 }
 /**
  * Days out of stock: the days with index in [firstDay,endedDays) whose end-of-day balance (opening plus every movement up to the end of that local day) is zero or less.
  * Days before the line's first stock entry and days that had not ended at the cutoff are not counted.
  */
 static int daysOutOfStock(BigDecimal opening,BigDecimal[] daily,int firstDay,int endedDays){
  BigDecimal balance=opening;int out=0;
  for(int i=0;i<daily.length&&i<endedDays;i++){
   if(daily[i]!=null)balance=balance.add(daily[i]);
   if(i>=firstDay&&balance.signum()<=0)out++;
  }
  return out;
 }
 /**
  * Days, of the first endedDays days of the period, on which at least one of a product's lines ended the local day with stock on hand above zero.
  * A product with no line at all was never in stock. Lines are given as their opening stock and their per-day movements, index for index.
  */
 static int daysInStock(List<BigDecimal> opening,List<BigDecimal[]> daily,int endedDays){
  BigDecimal[] balance=opening.toArray(new BigDecimal[0]);
  int in=0;
  for(int i=0;i<endedDays;i++){
   boolean any=false;
   for(int k=0;k<balance.length;k++){
    BigDecimal[] d=daily.get(k);
    if(i<d.length&&d[i]!=null)balance[k]=balance[k].add(d[i]);
    if(balance[k].signum()>0)any=true;
   }
   if(any)in++;
  }
  return in;
 }

 /**
  * The hospital's own statistics lists are governed configuration (maker-checker, versioned, audited, EMPTY by default) of kind STATISTICS, body {"codes":[...]}:
  * TRACER_MEDICINES holds product codes, LOSS_REASONS holds the downward-adjustment reason codes that are losses. No active version means the hospital has not
  * defined the list, so the figure is not captured; it is never read as an empty list or as zero.
  */
 public static final String LISTS_KIND="STATISTICS",TRACER_MEDICINES="TRACER_MEDICINES",LOSS_REASONS="LOSS_REASONS";
 /**
  * How long a dispense may wait for a release decision or ticket before the data-quality count lists it as stuck: governed configuration of kind STATISTICS,
  * key RELEASE_WAIT_HOURS, body {"hours":1..720}, set in the pharmacy settings (maker-checker). Until the hospital approves one, the documented default of
  * {@value #DEFAULT_RELEASE_WAIT_HOURS} hours applies; the report names the hours it used, so the figure never hides its definition.
  */
 public static final String RELEASE_WAIT_HOURS="RELEASE_WAIT_HOURS";
 static final int DEFAULT_RELEASE_WAIT_HOURS=24;
 /** Same rule for stock movement requests awaiting a decision: key MOVEMENT_WAIT_HOURS, body {"hours":1..720}, documented default {@value #DEFAULT_MOVEMENT_WAIT_HOURS} hours (7 days). */
 public static final String MOVEMENT_WAIT_HOURS="MOVEMENT_WAIT_HOURS";
 static final int DEFAULT_MOVEMENT_WAIT_HOURS=168;
 private int releaseWaitHours(){return waitHours(RELEASE_WAIT_HOURS,DEFAULT_RELEASE_WAIT_HOURS);}
 /** The hospital's own waiting time in hours, or the default. */
 private int waitHours(String key,int fallback){
  var found=db.rows("SELECT body FROM "+S+"governed_config_versions WHERE kind=? AND config_key=? AND status='ACTIVE'",LISTS_KIND,key);
  if(found.size()==1&&found.getFirst().get("body") instanceof Map<?,?> body&&body.get("hours") instanceof Number n&&n.intValue()>=1&&n.intValue()<=720)return n.intValue();
  return fallback;
 }
 private static final java.util.regex.Pattern LIST_CODE=java.util.regex.Pattern.compile("^[A-Z0-9_.-]{1,80}$");
 /** The codes of the one active list, sorted and without repeats, or null when the hospital has not defined it (no active version, or no well-formed code in it). */
 private List<String> hospitalList(String key){
  var found=db.rows("SELECT body FROM "+S+"governed_config_versions WHERE kind=? AND config_key=? AND status='ACTIVE'",LISTS_KIND,key);
  if(found.size()!=1||!(found.getFirst().get("body") instanceof Map<?,?> body)||!(body.get("codes") instanceof List<?> codes))return null;
  TreeSet<String> out=new TreeSet<>();
  for(Object c:codes)if(c instanceof String s&&LIST_CODE.matcher(s).matches())out.add(s);
  return out.isEmpty()?null:List.copyOf(out);
 }

 /** The statistics areas this service answers for. */
 public List<String> areas(Actor a){
  a.require(Perm.STATISTICS_READ);
  db.gate.require();
  return List.of(AREA);
 }

 /** The pharmacy statistics of a period: totals only, no patient. Needs STATISTICS_READ. */
 public Map<String,Object> report(Actor a,String area,String from,String to,String zone){
  a.require(Perm.STATISTICS_READ);
  db.gate.require();
  if(!AREA.equals(area))throw new Refusal(404,"unknown_area");
  Period period=Period.parse(from,to,zone);
  List<MedicineCodes.Entry> list=medicines.entries(a); // read with no transaction open
  return db.scoped(a,()->pharmacy(period,db.now(),list));
 }

 /** Builds the report. Tracer medicines and losses are counted only from the hospital's approved lists; without a list the report says so. */
 private Map<String,Object> pharmacy(Period p,Instant cutoff,List<MedicineCodes.Entry> list){
  StatisticsReport r=new StatisticsReport(AREA);
  declare(r);
  List<String> tracers=hospitalList(TRACER_MEDICINES),losses=hospitalList(LOSS_REASONS);
  if(tracers!=null)declareTracers(r);
  if(losses!=null)r.indicator(P+"stock_losses","Stock losses in the period: downward adjustments whose reason the hospital lists as a loss (category: adjustment reason code)",
   "Pertes de stock pendant la période : ajustements négatifs dont le motif est classé comme perte par l'hôpital (catégorie : code du motif d'ajustement)","QUANTITY","STOCK");
  OffsetDateTime start=db.ts(p.start()),end=db.ts(p.end());
  LocalDate today=LocalDate.ofInstant(cutoff,p.zone());
  prescriptions(r,start,end);
  dispensing(r,start,end);
  Map<Line,Stock> lines=stock(r,p,cutoff,end);
  atCutoff(r,today);
  if(tracers!=null)tracers(r,tracers,list,lines,p.endedDays(cutoff),today);
  if(losses!=null)losses(r,losses,lines);
  quality(r,cutoff,today);
  if(tracers==null)r.notCaptured(P+"tracer_medicines","Tracer medicines availability and stock-out days (the hospital has not yet approved its tracer medicines list in the pharmacy configuration; stock figures are given for every product)",
    "Disponibilité et jours de rupture des médicaments traceurs (l'hôpital n'a pas encore approuvé sa liste de médicaments traceurs dans la configuration de la pharmacie ; les chiffres de stock sont donnés pour chaque produit)","NEEDS_HOSPITAL_DEFINITION");
  r.notCaptured(P+"reversal_after_handover","Dispensing reversed after handover (a handover is final; a return against a dispense is recorded in Returns & Waste and is not counted here)",
    "Délivrances annulées après la remise (une remise est définitive ; un retour lié à une délivrance est enregistré dans Retours et pertes et n'est pas compté ici)","NO_SOURCE_FIELD")
   ;
  if(losses==null)r.notCaptured(P+"stock_losses","Stock losses (recorded only as a downward adjustment; the hospital has not yet approved, in the pharmacy configuration, which adjustment reasons are losses; downward adjustments are given by reason)",
    "Pertes de stock (enregistrées seulement comme ajustement négatif ; l'hôpital n'a pas encore approuvé, dans la configuration de la pharmacie, les motifs d'ajustement qui sont des pertes ; les ajustements négatifs sont donnés par motif)","NEEDS_HOSPITAL_DEFINITION");
  r.notCaptured(P+"strength_and_form","Breakdown by strength and pharmaceutical form (the pharmacy holds a product code and a unit only; strength and form are held by another service)",
    "Répartition par dosage et forme pharmaceutique (la pharmacie ne conserve qu'un code produit et une unité ; dosage et forme sont tenus par un autre service)","NO_SOURCE_FIELD");
  return r.build(p,cutoff);
 }

 private static void declareTracers(StatisticsReport r){
  r.indicator(P+"tracer_available_at_cutoff","Tracer medicines of the hospital's list with usable stock at cutoff (stock on hand above zero in a batch that is neither quarantined, recalled nor expired)",
    "Médicaments traceurs de la liste de l'hôpital ayant un stock utilisable au moment de la lecture (stock disponible supérieur à zéro dans un lot ni en quarantaine, ni rappelé, ni périmé)","PERCENT","ITEMS")
   .indicator(P+"tracer_stock_days_out","Tracer medicine stock-out days: days of the period, ended at cutoff, on which a listed tracer medicine ended the local day with no stock on hand in any unit, "+
    "counted from the first day of the period; the facility total is product-days",
    "Jours de rupture des médicaments traceurs : jours de la période, terminés au moment de la lecture, où un médicament traceur de la liste a fini la journée locale sans stock dans aucune unité, "+
    "comptés depuis le premier jour de la période ; le total de l'établissement est en jours-produits","DAYS","STOCK")
   .indicator(P+"tracer_availability_days","Tracer medicine availability over the period: product-days in stock among the listed tracer medicines and the days of the period ended at cutoff",
    "Disponibilité des médicaments traceurs sur la période : jours-produits en stock parmi les médicaments traceurs de la liste et les jours de la période terminés au moment de la lecture","PERCENT","STOCK");
 }

 /**
  * Tracer medicines are product codes; a product held in several units is in stock on a day when any of its units is. Stock-out days count from the first day of the period,
  * not from the product's first stock entry: a listed tracer medicine is expected to be held, so one never received is out of stock every day.
  */
 private void tracers(StatisticsReport r,List<String> tracers,List<MedicineCodes.Entry> list,Map<Line,Stock> lines,int ended,LocalDate today){
  Set<String> usable=new HashSet<>();
  for(var row:db.jdbc.queryForList("SELECT DISTINCT b.product_code FROM "+S+"stock_balances l"+BATCH+
    "WHERE l.on_hand>0 AND b.status='ACTIVE' AND b.expiry_date>?",today))
   usable.add((String)row.get("product_code"));
  long available=0,daysIn=0,daysOutTotal=0;
  Map<String,Long> out=new TreeMap<>();
  for(String product:tracers){
   // The stock of a listed medicine may be kept under any of its codes.
   List<String> codes=MedicineCodes.match(list,product).codes();
   if(codes.stream().anyMatch(usable::contains))available++;
   List<BigDecimal> opening=new ArrayList<>();List<BigDecimal[]> daily=new ArrayList<>();
   lines.forEach((l,s)->{if(codes.contains(l.product())){opening.add(s.opening);daily.add(s.daily);}});
   int in=daysInStock(opening,daily,ended);
   daysIn+=in;out.put(product,(long)(ended-in));daysOutTotal+=ended-in;
  }
  r.percent(P+"tracer_available_at_cutoff",by(),available,tracers.size());
  r.count(P+"tracer_stock_days_out",by(),daysOutTotal);
  out.forEach((product,days)->r.count(P+"tracer_stock_days_out",by("product",product),days));
  r.percent(P+"tracer_availability_days",by(),daysIn,(long)tracers.size()*ended);
 }

 /** Downward adjustments of the period whose reason code is on the hospital's loss list: one facility row per unit, one per product and unit, one per product, unit and reason. */
 private static void losses(StatisticsReport r,List<String> reasons,Map<Line,Stock> lines){
  Map<Line,BigDecimal> lost=new TreeMap<>();
  lines.forEach((l,s)->{
   BigDecimal sum=BigDecimal.ZERO;
   for(var e:s.adjustedOutByReason.entrySet())if(reasons.contains(e.getKey()))sum=sum.add(e.getValue());
   lost.put(l,sum);
  });
  quantities(r,P+"stock_losses",lost);
  lines.forEach((l,s)->s.adjustedOutByReason.forEach((reason,v)->{
   if(reasons.contains(reason))r.value(P+"stock_losses",by("product",l.product(),"unit",l.unit(),"category",reason),v);
  }));
 }

 private static void declare(StatisticsReport r){
  r.indicator(P+"prescriptions_received","Prescription items first received in the period","Lignes de prescription reçues pour la première fois pendant la période","COUNT","ITEMS")
   .indicator(P+"prescriptions_cancelled","Prescription items received in the period that are cancelled at cutoff","Lignes de prescription reçues pendant la période et annulées au moment de la lecture","COUNT","ITEMS")
   .indicator(P+"prescriptions_fully_dispensed","Prescription items received in the period and fully dispensed at cutoff (quantity handed over is at least the quantity ordered)",
    "Lignes de prescription reçues pendant la période et entièrement délivrées au moment de la lecture (quantité remise au moins égale à la quantité prescrite)","COUNT","ITEMS")
   .indicator(P+"prescriptions_partially_dispensed","Prescription items received in the period and partly dispensed at cutoff (some quantity handed over, less than the quantity ordered)",
    "Lignes de prescription reçues pendant la période et partiellement délivrées au moment de la lecture (quantité remise inférieure à la quantité prescrite)","COUNT","ITEMS")
   .indicator(P+"prescriptions_not_dispensed","Prescription items received in the period with nothing handed over at cutoff (cancelled items included)",
    "Lignes de prescription reçues pendant la période sans aucune remise au moment de la lecture (lignes annulées comprises)","COUNT","ITEMS")
   .indicator(P+"dispensing_events","Dispensing events (handovers in the period; one per dispensed batch line)","Délivrances (remises pendant la période ; une par ligne de lot délivrée)","COUNT","EVENTS")
   .indicator(P+"quantity_dispensed","Quantity dispensed (handed over in the period), per product and unit; units are never added together",
    "Quantité délivrée (remise pendant la période), par produit et unité ; les unités ne sont jamais additionnées","QUANTITY","STOCK")
   .indicator(P+"returns_approved","Stock returns approved in the period","Retours en stock approuvés pendant la période","COUNT","EVENTS")
   .indicator(P+"stock_opening","Opening stock on hand at the start of the period (rebuilt from the stock ledger)","Stock initial au début de la période (reconstitué à partir du journal de stock)","QUANTITY","STOCK")
   .indicator(P+"stock_receipts","Stock received in the period","Réceptions en stock pendant la période","QUANTITY","STOCK")
   .indicator(P+"stock_consumption","Stock consumed by dispensing in the period","Consommation par délivrance pendant la période","QUANTITY","STOCK")
   .indicator(P+"stock_adjustments_in","Upward stock adjustments in the period","Ajustements positifs du stock pendant la période","QUANTITY","STOCK")
   .indicator(P+"stock_adjustments_out","Downward stock adjustments in the period (category: adjustment reason code)","Ajustements négatifs du stock pendant la période (catégorie : code du motif d'ajustement)","QUANTITY","STOCK")
   .indicator(P+"stock_returns","Stock returned to the pharmacy in the period","Quantités retournées à la pharmacie pendant la période","QUANTITY","STOCK")
   .indicator(P+"stock_transfers","Stock transfers between locations approved in the period (quantity moved, per product and unit; units are never added together)","Transferts de stock entre emplacements approuvés pendant la période (quantité déplacée, par produit et unité ; les unités ne sont jamais additionnées)","QUANTITY","STOCK")
   .indicator(P+"stock_closing","Closing stock on hand at the end of the period (opening stock plus every movement in the period)",
    "Stock final à la fin de la période (stock initial plus tous les mouvements de la période)","QUANTITY","STOCK")
   .indicator(P+"stock_days_out","Days out of stock: days of the period, ended at cutoff, on which stock on hand at the end of the local day (midnight in the requested time zone) was zero or less, "+
    "counted from the day of the product's first stock entry; the facility total is product-days",
    "Jours de rupture de stock : jours de la période, terminés au moment de la lecture, où le stock à la fin de la journée locale (minuit dans le fuseau horaire demandé) était nul ou négatif, "+
    "comptés à partir du jour de la première entrée en stock du produit ; le total de l'établissement est en jours-produits","DAYS","STOCK")
   .indicator(P+"stock_expiring_90_days","Stock on hand at cutoff in batches that expire within 90 days of the cutoff date",
    "Stock disponible au moment de la lecture dans des lots qui expirent dans les 90 jours suivant la date de lecture","QUANTITY","STOCK")
   .indicator(P+"stock_expired_on_hand","Expired stock still on hand at cutoff: stock in batches whose expiry date is before the cutoff date",
    "Stock périmé encore présent au moment de la lecture : stock des lots dont la date de péremption est antérieure à la date de lecture","QUANTITY","STOCK")
   .indicator(P+"batches_quarantined","Batches in quarantine at cutoff","Lots en quarantaine au moment de la lecture","COUNT","ITEMS")
   .indicator(P+"batches_recalled","Batches recalled, at cutoff","Lots rappelés, au moment de la lecture","COUNT","ITEMS");
 }

 private static long n(Map<String,Object> row,String column){return ((Number)row.get(column)).longValue();}
 private static Line line(Map<String,Object> row){return new Line((String)row.get("product_code"),(String)row.get("unit"));}
 /** Facility total and one row per product and unit. */
 private static void counts(StatisticsReport r,String key,Map<Line,Long> lines){
  long total=0;
  for(long v:lines.values())total+=v;
  r.count(key,by(),total);
  lines.forEach((l,v)->r.count(key,by("product",l.product(),"unit",l.unit()),v));
 }
 /** One facility row per unit (different units are never added together) and one row per product and unit. */
 private static void quantities(StatisticsReport r,String key,Map<Line,BigDecimal> lines){
  Map<String,BigDecimal> units=new TreeMap<>();
  lines.forEach((l,v)->units.merge(l.unit(),v,BigDecimal::add));
  units.forEach((u,v)->r.value(key,by("unit",u),v));
  lines.forEach((l,v)->r.value(key,by("product",l.product(),"unit",l.unit()),v));
 }

 /** Cohort: prescription items whose first feed receipt (audit ORDER_FEED / RECEIVED) falls in the period; their state is read at cutoff. */
 private void prescriptions(StatisticsReport r,OffsetDateTime start,OffsetDateTime end){
  Map<Line,Long> received=new TreeMap<>(),cancelled=new TreeMap<>(),full=new TreeMap<>(),partial=new TreeMap<>(),none=new TreeMap<>();
  for(var row:db.jdbc.queryForList(
    "WITH rx AS (SELECT e.aggregate_id AS order_ref,min(e.recorded_at) AS received_at FROM "+S+"audit_events e WHERE e.aggregate_type='ORDER_FEED' AND e.action='RECEIVED' GROUP BY e.aggregate_id), "+
    "given AS (SELECT d.order_ref,sum(coalesce(d.covers_quantity,h.quantity)) AS quantity FROM "+S+"handovers h JOIN "+S+"dispenses d ON d.cell_id=h.cell_id AND d.facility_id=h.facility_id AND d.dispense_id=h.dispense_id GROUP BY d.order_ref) "+
    "SELECT o.product_code,o.unit,count(*) AS received,count(*) FILTER (WHERE o.status='CANCELLED') AS cancelled,"+
    "count(*) FILTER (WHERE COALESCE(g.quantity,0)>=o.quantity) AS full_n,"+
    "count(*) FILTER (WHERE COALESCE(g.quantity,0)>0 AND g.quantity<o.quantity) AS partial_n,"+
    "count(*) FILTER (WHERE COALESCE(g.quantity,0)=0) AS none_n "+
    "FROM "+S+"order_feed o JOIN rx ON rx.order_ref=o.order_ref LEFT JOIN given g ON g.order_ref=o.order_ref "+
    "WHERE rx.received_at>=? AND rx.received_at<? GROUP BY o.product_code,o.unit",start,end)){
   Line l=line(row);
   received.put(l,n(row,"received"));cancelled.put(l,n(row,"cancelled"));full.put(l,n(row,"full_n"));partial.put(l,n(row,"partial_n"));none.put(l,n(row,"none_n"));
  }
  counts(r,P+"prescriptions_received",received);counts(r,P+"prescriptions_cancelled",cancelled);
  counts(r,P+"prescriptions_fully_dispensed",full);counts(r,P+"prescriptions_partially_dispensed",partial);counts(r,P+"prescriptions_not_dispensed",none);
 }

 /** Handovers, approved returns and approved transfers of the period, for each product and unit. */
 private void dispensing(StatisticsReport r,OffsetDateTime start,OffsetDateTime end){
  Map<Line,Long> events=new TreeMap<>();Map<Line,BigDecimal> quantity=new TreeMap<>();
  for(var row:db.jdbc.queryForList("SELECT d.product_code,d.unit,count(*) AS events,sum(h.quantity) AS quantity FROM "+S+"handovers h "+
    "JOIN "+S+"dispenses d ON d.cell_id=h.cell_id AND d.facility_id=h.facility_id AND d.dispense_id=h.dispense_id "+
    "WHERE h.occurred_at>=? AND h.occurred_at<? GROUP BY d.product_code,d.unit",start,end)){
   events.put(line(row),n(row,"events"));quantity.put(line(row),(BigDecimal)row.get("quantity"));
  }
  counts(r,P+"dispensing_events",events);quantities(r,P+"quantity_dispensed",quantity);
  Map<Line,Long> returns=new TreeMap<>();
  for(var row:db.jdbc.queryForList("SELECT b.product_code,b.unit,count(*) AS events FROM "+S+"movement_requests l"+BATCH+
    "WHERE l.movement_type='RETURN' AND l.status='APPROVED' AND l.decided_at>=? AND l.decided_at<? GROUP BY b.product_code,b.unit",start,end))
   returns.put(line(row),n(row,"events"));
  counts(r,P+"returns_approved",returns);
   Map<Line,BigDecimal> transferred=new TreeMap<>();
   for(var row:db.jdbc.queryForList("SELECT b.product_code,b.unit,sum(t.quantity) AS quantity FROM "+S+"stock_transfers t JOIN "+S+"batches b ON b.cell_id=t.cell_id AND b.facility_id=t.facility_id AND b.batch_id=t.batch_id WHERE t.status='APPROVED' AND t.decided_at>=? AND t.decided_at<? GROUP BY b.product_code,b.unit",start,end))
    transferred.put(line(row),(BigDecimal)row.get("quantity"));
   quantities(r,P+"stock_transfers",transferred);
 }

 /** One pass over the ledger up to the period end: bucket 0 is everything before the period (opening stock), bucket n is local day n-1 of the period. */
 private Map<Line,Stock> stock(StatisticsReport r,Period p,Instant cutoff,OffsetDateTime end){
  Map<Line,Stock> lines=new TreeMap<>();
  for(var row:db.jdbc.queryForList("SELECT b.product_code,b.unit,l.entry_type,CASE WHEN l.entry_type='ADJUST_OUT' THEN m.reason_code END AS reason_code,"+
    "width_bucket(l.created_at,?::timestamptz[]) AS bucket,sum(l.on_hand_delta) AS quantity,min(l.created_at) AS first_at FROM "+S+"stock_ledger l"+BATCH+
    "LEFT JOIN "+S+"movement_requests m ON m.cell_id=l.cell_id AND m.facility_id=l.facility_id AND m.movement_id=l.movement_id "+
    "WHERE l.created_at<? AND l.on_hand_delta<>0 GROUP BY 1,2,3,4,5",p.dayStartsLiteral(),end))
   lines.computeIfAbsent(line(row),k->new Stock(p.days())).add((int)n(row,"bucket"),(String)row.get("entry_type"),(String)row.get("reason_code"),
    (BigDecimal)row.get("quantity"),((Timestamp)row.get("first_at")).toInstant());
  int ended=p.endedDays(cutoff);
  Map<Line,BigDecimal> opening=new TreeMap<>(),receipts=new TreeMap<>(),consumption=new TreeMap<>(),in=new TreeMap<>(),out=new TreeMap<>(),returned=new TreeMap<>(),closing=new TreeMap<>();
  Map<Line,Long> daysOut=new TreeMap<>();
  lines.forEach((l,s)->{
   opening.put(l,s.opening);receipts.put(l,s.moved("RECEIPT"));consumption.put(l,s.moved("DISPENSE").negate());in.put(l,s.moved("ADJUST_IN"));
   out.put(l,s.moved("ADJUST_OUT").negate());returned.put(l,s.moved("RETURN"));closing.put(l,s.closing());
   daysOut.put(l,(long)daysOutOfStock(s.opening,s.daily,Math.max(0,p.dayIndex(s.first)),ended));
  });
  quantities(r,P+"stock_opening",opening);quantities(r,P+"stock_receipts",receipts);quantities(r,P+"stock_consumption",consumption);
  quantities(r,P+"stock_adjustments_in",in);quantities(r,P+"stock_adjustments_out",out);
  lines.forEach((l,s)->s.adjustedOutByReason.forEach((reason,v)->r.value(P+"stock_adjustments_out",by("product",l.product(),"unit",l.unit(),"category",reason),v)));
  quantities(r,P+"stock_returns",returned);quantities(r,P+"stock_closing",closing);
  counts(r,P+"stock_days_out",daysOut);
  return lines;
 }

 /** Stock that expires within 90 days, has expired, is in quarantine or recalled, as it is at the moment of reading. */
 private void atCutoff(StatisticsReport r,LocalDate today){
  Map<Line,BigDecimal> expiring=new TreeMap<>();
  for(var row:db.jdbc.queryForList("SELECT b.product_code,b.unit,sum(l.on_hand) AS quantity FROM "+S+"stock_balances l"+BATCH+
    "WHERE b.expiry_date>? AND b.expiry_date<=? AND l.on_hand>0 GROUP BY b.product_code,b.unit",today,today.plusDays(90)))
   expiring.put(line(row),(BigDecimal)row.get("quantity"));
  quantities(r,P+"stock_expiring_90_days",expiring);
  Map<Line,BigDecimal> expired=new TreeMap<>();
  for(var row:db.jdbc.queryForList("SELECT b.product_code,b.unit,sum(l.on_hand) AS quantity FROM "+S+"stock_balances l"+BATCH+
    "WHERE b.expiry_date<=? AND l.on_hand>0 GROUP BY b.product_code,b.unit",today))
   expired.put(line(row),(BigDecimal)row.get("quantity"));
  quantities(r,P+"stock_expired_on_hand",expired);
  Map<Line,Long> quarantined=new TreeMap<>(),recalled=new TreeMap<>();
  for(var row:db.jdbc.queryForList("SELECT b.product_code,b.unit,b.status,count(*) AS batches FROM "+S+"batches b WHERE b.status IN ('QUARANTINED','RECALLED') GROUP BY b.product_code,b.unit,b.status"))
   ("RECALLED".equals(row.get("status"))?recalled:quarantined).put(line(row),n(row,"batches"));
  counts(r,P+"batches_quarantined",quarantined);counts(r,P+"batches_recalled",recalled);
 }

 private long one(String sql,Object...args){return Objects.requireNonNull(db.jdbc.queryForObject(sql,Long.class,args));}
 /** Counts of work that waits too long and of records that do not fit together. */
 private void quality(StatisticsReport r,Instant cutoff,LocalDate today){
  int waitHours=releaseWaitHours(),movementHours=waitHours(MOVEMENT_WAIT_HOURS,DEFAULT_MOVEMENT_WAIT_HOURS);
  r.quality(P+"dispenses_stuck_in_release","Dispenses waiting for a release decision or a release ticket for more than "+waitHours+" hours",
    "Délivrances en attente d'une décision ou d'un ticket de libération depuis plus de "+waitHours+" heures",
    one("SELECT count(*) FROM "+S+"dispenses WHERE status IN ('CONSUME_PENDING','RELEASE_REQUESTED') AND status_changed_at<?",db.ts(cutoff.minusSeconds(waitHours*3600L))))
   .quality(P+"open_dispense_exceptions","Dispensing exceptions not yet resolved","Exceptions de délivrance non encore résolues",
    one("SELECT count(*) FROM "+S+"dispense_exceptions WHERE status<>'RESOLVED'"))
   .quality(P+"expired_batches_with_stock","Batches expired (on their last day or later) with stock on hand","Lots périmés (dernier jour atteint ou dépassé) ayant encore du stock",
    one("SELECT count(*) FROM "+S+"batches b WHERE b.expiry_date<=? AND EXISTS(SELECT 1 FROM "+S+"stock_balances s WHERE s.cell_id=b.cell_id AND s.facility_id=b.facility_id AND s.batch_id=b.batch_id AND s.on_hand>0)",today))
   .quality(P+"movements_awaiting_decision","Stock movement requests awaiting a decision for more than "+movementHours+" hours","Demandes de mouvement de stock en attente de décision depuis plus de "+movementHours+" heures",
    one("SELECT count(*) FROM "+S+"movement_requests WHERE status='PROPOSED' AND proposed_at<?",db.ts(cutoff.minusSeconds(movementHours*3600L))))
   .quality(P+"negative_balances","Stock balances that are negative or reserved beyond the stock on hand","Soldes de stock négatifs ou réservés au-delà du stock disponible",
    one("SELECT count(*) FROM "+S+"stock_balances WHERE on_hand<0 OR reserved<0 OR reserved>on_hand"));
 }
}
