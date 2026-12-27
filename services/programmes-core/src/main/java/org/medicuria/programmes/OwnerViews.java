package org.medicuria.programmes;

import static org.medicuria.programmes.Db.m;

import java.time.*;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.programmes.Domain.*;

/**
 * Programme pages that only read owner data, live, through the owner's existing read API. Nothing is stored here. MAL-F-P13 reads pharmacy stock (M13)
 * and stores (M22) filtered by the approved commodity list; FIN-F-P08 reads payer allocations of issued invoices in billing (M19) and bands them by age.
 * When an owner does not answer, or its answer is cut at its own page limit, the page shows no figure at all: a partial balance or a partial ageing
 * would read as a real one.
 */
@Service
public class OwnerViews {
 static final String S="medicuria_programmes.";
 static final String M13_STOCK="/api/v1/pharmacy/stock",M22_REORDER="/api/v1/operations/M22/stores/reports/reorder?limit=200";
 static final String M19_ISSUED="/api/v1/operations/M19/billing/invoices?status=ISSUED&limit=200",M19_ALLOCATIONS="/api/v1/operations/M19/billing/ledger/invoices/%s/allocations";
 /** The page size M19, M20 and M22 answer with at most; an answer of that size may be cut, so it counts as incomplete. The pharmacy answers every batch or refuses. */
 static final String M19_SETTINGS="/api/v1/operations/M19/facility-settings";
 static final int M22_PAGE=200,M19_PAGE=200,M20_PAGE=100;
 static final String M20_AUTHORIZATIONS="/api/v1/insurance/authorizations?limit=100";
 private final Db db;private final OwnerReads reads;private final FacilityZones zones;
 /** Direct construction (tests): the deployment zone is MEDICURIA_PROGRAMMES_FACILITY_ZONE when set, as in {@link Coverage}. */
 public OwnerViews(Db db,OwnerReads reads){this(db,reads,System.getenv().getOrDefault("MEDICURIA_PROGRAMMES_FACILITY_ZONE",""));}
 @org.springframework.beans.factory.annotation.Autowired
 public OwnerViews(Db db,OwnerReads reads,@org.springframework.beans.factory.annotation.Value("${medicuria.programmes.facility-zone:}") String facilityZone){
  this.db=db;this.reads=reads;this.zones=FacilityZones.programmes(facilityZone);}
 /** A batch of the pharmacy is found under the code it was saved with, or under any code the pharmacy says names the same medicine. */
 private static boolean names(Map<String,Object> batch,String code){
  return code.equals(str(batch.get("productCode")))||batch.get("medicineCodes") instanceof List<?> l&&l.contains(code);
 }

 @SuppressWarnings("unchecked") private static List<Map<String,Object>> list(Object o){
  if(!(o instanceof List<?> l))return null;
  for(Object x:l)if(!(x instanceof Map))return null;
  return (List<Map<String,Object>>)o;
 }
 private static Long num(Object o){
  if(o instanceof Number n){double d=n.doubleValue();return d==Math.rint(d)&&!Double.isInfinite(d)?n.longValue():null;}
  if(o instanceof String s)try{return new java.math.BigDecimal(s).longValueExact();}catch(ArithmeticException|NumberFormatException e){return null;}
  return null;
 }
 private static String str(Object o){return o==null?null:o.toString();}
 private static Map<String,Object> owner(String module,String state,Instant at,Integer rows){return m("module",module,"state",state,"readAt",at==null?null:at.toString(),"rows",rows);}

 // ================================================================== MAL-F-P13
 /**
  * Balances of each approved commodity. M13 gives batches with their unit and expiry: available stock counts only ACTIVE batches whose last day is after today,
  * and a code held in two units shows no total. M22 gives usable stock and the reorder point of each store item with a reorder level, by its SKU. The two
  * owners are never added together because their units are not known to agree. A stock-out is a code with no usable stock in either owner.
  */
 @SuppressWarnings("unchecked")
 public Map<String,Object> commodities(Actor a){
  a.require(Perm.SURVEILLANCE_READ);
  Map<String,Object> local=db.scoped(a,()->{
   var l=db.rows("SELECT codes,revision,approval_ref FROM "+S+"code_lists WHERE programme='MAL' AND purpose='COMMODITY' AND status='ACTIVE'");
   return m("list",l.isEmpty()?null:l.getFirst(),"staleMinutes",FacilitySettings.current(db).get("commodity_stale_minutes"));
  });
  var list=(Map<String,Object>)local.get("list");
  if(list==null)return m("state","LIST_NOT_APPROVED","items",List.of(),"owners",List.of(),"staleAfterMinutes",local.get("staleMinutes"));
  List<String> codes=(List<String>)list.get("codes");
  Instant asked=db.clock.instant();
  var pharmacy=reads.read(a,"M13",M13_STOCK).map(OwnerViews::list).orElse(null);
  Instant pharmacyAt=db.clock.instant();
  var stores=reads.read(a,"M22",M22_REORDER).map(OwnerViews::list).orElse(null);
  Instant storesAt=db.clock.instant();
  String ps=pharmacy==null?"UNAVAILABLE":"READ",ss=stores==null?"UNAVAILABLE":stores.size()>=M22_PAGE?"INCOMPLETE":"READ";
  var owners=List.of(owner("M13",ps,"READ".equals(ps)?pharmacyAt:null,pharmacy==null?null:pharmacy.size()),owner("M22",ss,"READ".equals(ss)?storesAt:null,stores==null?null:stores.size()));
  var head=m("listRevision",list.get("revision"),"approvalRef",list.get("approvalRef"),"owners",owners,"askedAt",asked.toString(),"staleAfterMinutes",local.get("staleMinutes"));
  if(!"READ".equals(ps)||!"READ".equals(ss)){head.put("state",pharmacy==null||stores==null?"UNAVAILABLE":"INCOMPLETE");head.put("items",List.of());return head;}
  LocalDate today=LocalDate.ofInstant(pharmacyAt,zones.readOrUtc(a.cell(),a.facility())); // the hospital's day
  List<Map<String,Object>> items=new ArrayList<>();
  for(String code:codes){
   long available=0,expired=0,held=0;int batches=0;Set<String> units=new TreeSet<>();LocalDate nearest=null;boolean bad=false;
   for(var r:pharmacy){
    if(!names(r,code))continue;
    batches++;if(r.get("unit")!=null)units.add(str(r.get("unit")));
    Long onHand=num(r.get("onHand")),free=num(r.get("available"));
    if(r.get("onHand")==null){continue;} // a batch with no balance row holds nothing
    if(onHand==null||free==null){bad=true;continue;}
    LocalDate exp;try{exp=r.get("expiryDate")==null?null:LocalDate.parse(str(r.get("expiryDate")));}catch(java.time.format.DateTimeParseException e){bad=true;continue;}
    if(exp!=null&&!exp.isAfter(today)){expired+=onHand;continue;} // expired on its last day, as in the pharmacy
    if(!"ACTIVE".equals(r.get("status"))){held+=onHand;continue;}
    available+=Math.max(free,0);
    if(exp!=null&&onHand>0&&(nearest==null||exp.isBefore(nearest)))nearest=exp;
   }
   Long storesUsable=null,reorderPoint=null;Boolean below=null;int storeItems=0;
   for(var r:stores){
    if(!code.equals(str(r.get("sku"))))continue;
    storeItems++;Long u=num(r.get("usableAvailable")),p=num(r.get("reorderPoint"));
    if(u==null||p==null){bad=true;continue;}
    storesUsable=(storesUsable==null?0:storesUsable)+u;reorderPoint=(reorderPoint==null?0:reorderPoint)+p;
    below=(below!=null&&below)||Boolean.TRUE.equals(r.get("belowReorderPoint"));
   }
   boolean unitConflict=units.size()>1;
   Long pharmacyAvailable=batches==0||unitConflict||bad?null:available;
   String status=bad?"UNREADABLE":unitConflict?"UNIT_CONFLICT":batches==0&&storeItems==0?"NOT_STOCKED":
    (pharmacyAvailable==null||pharmacyAvailable==0)&&(storesUsable==null||storesUsable==0)?"STOCK_OUT":Boolean.TRUE.equals(below)?"BELOW_REORDER":"AVAILABLE";
   items.add(m("code",code,"status",status,"pharmacyAvailable",pharmacyAvailable,"pharmacyUnit",units.size()==1?units.iterator().next():null,"pharmacyBatches",batches,
    "heldOnHand",held,"expiredOnHand",expired,"nearestExpiry",nearest==null?null:nearest.toString(),"daysToNearestExpiry",nearest==null?null:java.time.temporal.ChronoUnit.DAYS.between(today,nearest),
    "storesUsable",storesUsable,"storesReorderPoint",reorderPoint,"storesItems",storeItems,"belowReorderPoint",below));
  }
  head.put("state","READ");head.put("items",items);
  return head;
 }

 // ================================================================== FIN-F-P08
 /**
  * The age bands of debts are the hospital's own list in billing (statistics_ageing_days), so this page and the billing pages show the same bands. A hospital
  * that chose its own days here (ageing_bucket_days) keeps them until somebody changes the list in billing (its version is then above 0); they also serve
  * when billing does not give its list: three bands of that length, then an open one.
  */
 private Ages ageLimits(Actor a){
  Map<String,Object> own=db.scoped(a,()->m("days",FacilitySettings.current(db).get("ageing_bucket_days"),
   "chosen",!db.rows("SELECT 1 AS one FROM "+S+"facility_settings WHERE setting_key='ageing_bucket_days'").isEmpty()));
  long band=((Number)own.get("days")).longValue();Ages here=new Ages(List.of(band,2*band,3*band),"PROGRAMMES");
  if(reads.read(a,"M19",M19_SETTINGS).orElse(null) instanceof Map<?,?> view&&view.get("settings") instanceof List<?> all)
   for(Object x:all)if(x instanceof Map<?,?> s&&"statistics_ageing_days".equals(s.get("key"))&&s.get("value") instanceof List<?> days){
    Long version=num(s.get("version"));
    if(Boolean.TRUE.equals(own.get("chosen"))&&(version==null||version==0))return here;
    List<Long> out=new ArrayList<>();
    for(Object d:days){Long n=num(d);if(n==null||n<1||!out.isEmpty()&&n<=out.getLast()){out.clear();break;}out.add(n);}
    if(!out.isEmpty())return new Ages(out,"BILLING");
   }
  return here;
 }
 /** The upper limits of the bands and whose setting they come from: BILLING or PROGRAMMES. */
 private record Ages(List<Long> limits,String from){}
 /**
  * Open payer allocations (ALLOCATED, not settled or released) of issued M19 invoices, by payer and currency, in four age bands counted from the issue
  * date: 0 to N days, N+1 to 2N, 2N+1 to 3N, and older; N is the facility setting. Settled and released allocations are not receivables. The read covers
  * the M19 page of issued invoices; a full page cannot prove it holds them all, so the page then shows no total.
  */
 public Map<String,Object> payerAgeing(Actor a){
  a.require(Perm.FINANCE_READ);
  Ages ages=ageLimits(a);List<Long> limits=ages.limits();long band=limits.getFirst();
  Instant asked=db.clock.instant();
  var head=m("askedAt",asked.toString(),"bandDays",band,"ageLimits",limits,"agesFrom",ages.from());
  var invoices=reads.read(a,"M19",M19_ISSUED).map(OwnerViews::list).orElse(null);
  if(invoices==null){head.putAll(m("state","UNAVAILABLE","owners",List.of(owner("M19","UNAVAILABLE",null,null)),"payers",List.of()));return head;}
  if(invoices.size()>=M19_PAGE){head.putAll(m("state","INCOMPLETE","owners",List.of(owner("M19","INCOMPLETE",null,invoices.size())),"payers",List.of()));return head;}
  ZoneId zone=zones.readOrUtc(a.cell(),a.facility());LocalDate today=LocalDate.ofInstant(asked,zone);
  Map<String,Map<String,Object>> payers=new TreeMap<>();int read=0;
  for(var inv:invoices){
   Long allocated=num(inv.get("payerAllocatedMinor")),settled=num(inv.get("payerSettledMinor"));
   if(allocated==null||settled==null||str(inv.get("invoiceId"))==null)return failed(head,invoices.size());
   if(allocated<=0)continue;
   UUID invoice;try{invoice=UUID.fromString(str(inv.get("invoiceId")));}catch(IllegalArgumentException e){return failed(head,invoices.size());}
   LocalDate issued;try{issued=LocalDate.ofInstant(Instant.parse(str(inv.get("issuedAt"))),zone);}catch(RuntimeException e){return failed(head,invoices.size());}
   var allocations=reads.read(a,"M19",M19_ALLOCATIONS.formatted(invoice)).map(OwnerViews::list).orElse(null);
   if(allocations==null){head.putAll(m("state","UNAVAILABLE","owners",List.of(owner("M19","UNAVAILABLE",null,invoices.size())),"payers",List.of()));return head;}
   read++;
   long days=Math.max(0,java.time.temporal.ChronoUnit.DAYS.between(issued,today));
   int b=0;while(b<limits.size()&&days>limits.get(b))b++;
   for(var al:allocations){
    // Billed = the payer's share of issued invoices (open and settled allocations); received = its settled allocations. Only open ones are aged.
    boolean open="ALLOCATED".equals(al.get("status"));
    if(!open&&!"SETTLED".equals(al.get("status")))continue;
    Long amount=num(al.get("amountMinor"));String payer=str(al.get("payerRef")),cur=str(al.get("currency"));
    if(amount==null||amount<=0||payer==null||cur==null||!cur.matches("[A-Z]{3}"))return failed(head,invoices.size());
    var p=payers.computeIfAbsent(payer+"|"+cur,x->m("payerRef",payer,"currency",cur,"bands",new long[limits.size()+1],"openMinor",0L,"allocations",0L,"oldestIssued",null,"claimRefsMissing",0L,"billedMinor",0L,"receivedMinor",0L));
    p.put("billedMinor",Math.addExact((Long)p.get("billedMinor"),amount));
    if(!open){p.put("receivedMinor",Math.addExact((Long)p.get("receivedMinor"),amount));continue;}
    ((long[])p.get("bands"))[b]=Math.addExact(((long[])p.get("bands"))[b],amount);
    p.put("openMinor",Math.addExact((Long)p.get("openMinor"),amount));p.put("allocations",(Long)p.get("allocations")+1);
    if(al.get("claimRef")==null)p.put("claimRefsMissing",(Long)p.get("claimRefsMissing")+1);
    if(p.get("oldestIssued")==null||issued.isBefore(LocalDate.parse((String)p.get("oldestIssued"))))p.put("oldestIssued",issued.toString());
   }
  }
  List<Map<String,Object>> out=new ArrayList<>();
  for(var p:payers.values()){
   long[] bs=(long[])p.remove("bands");
   List<Map<String,Object>> bands=new ArrayList<>();
   for(int i=0;i<bs.length;i++)bands.add(m("fromDay",i==0?0L:limits.get(i-1)+1,"toDay",i<limits.size()?limits.get(i):null,"amountMinor",bs[i]));
   p.put("bands",bands);
   p.put("overdueMinor",Arrays.stream(bs).skip(1).sum());
   out.add(p);
  }
  head.putAll(m("state","READ","owners",List.of(owner("M19","READ",db.clock.instant(),invoices.size())),"invoicesWithPayerShare",read,"payers",out));
  return head;
 }
 private static Map<String,Object> failed(Map<String,Object> head,int rows){
  head.putAll(m("state","UNREADABLE","owners",List.of(owner("M19","UNREADABLE",null,rows)),"payers",List.of()));return head;
 }

 // ================================================================== UHC-F-P06: pre-authorisations, read live from insurance (M20)
 /**
  * The pre-authorisations M20 keeps (asked, granted, refused, released there). Nothing is stored here: M20 is the owner of the request and the payer's
  * answer. An owner that does not answer, or answers a full page, gives no list (state UNAVAILABLE or INCOMPLETE), never a partial one.
  */
 public Map<String,Object> preauthorisations(Actor a){
  a.require(Perm.COVERAGE_READ);
  Instant asked=db.clock.instant();
  var items=reads.read(a,"M20",M20_AUTHORIZATIONS).map(OwnerViews::list).orElse(null);
  if(items==null)return m("state","UNAVAILABLE","askedAt",asked.toString(),"owners",List.of(owner("M20","UNAVAILABLE",null,null)),"items",List.of());
  if(items.size()>=M20_PAGE)return m("state","INCOMPLETE","askedAt",asked.toString(),"owners",List.of(owner("M20","INCOMPLETE",null,items.size())),"items",List.of());
  List<Map<String,Object>> out=new ArrayList<>();
  for(var r:items){
   Long estimate=num(r.get("estimate_minor")),approved=num(r.get("approved_minor"));
   if(str(r.get("id"))==null||str(r.get("status"))==null)return m("state","UNREADABLE","askedAt",asked.toString(),"owners",List.of(owner("M20","UNREADABLE",null,items.size())),"items",List.of());
   out.add(m("id",str(r.get("id")),"patientRef",str(r.get("patient_ref")),"payerRef",str(r.get("payer_id")),"coverageRef",str(r.get("coverage_id")),"status",str(r.get("status")),
    "estimateMinor",estimate,"approvedMinor",approved,"currency",str(r.get("currency")),"requestedTo",str(r.get("requested_to")),"decisionRef",str(r.get("decision_ref")),
    "overdue",Boolean.TRUE.equals(r.get("overdue")),"version",num(r.get("version"))));
  }
  return m("state","READ","askedAt",asked.toString(),"owners",List.of(owner("M20","READ",asked,items.size())),"items",out);
 }
}
