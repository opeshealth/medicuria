package org.medicuria.operations.billing;

import java.sql.Array;
import java.sql.SQLException;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * The hospital's price list, read a page at a time (a real one has about 1,800 lines): search by code, English or French name with accents
 * ignored, filters, counts for the filter buttons, and a cursor. Read-only, m19:read, one cell and facility (row-level security applies as everywhere).
 * Nothing is cut silently: every page says how many lines there are and whether more follow. Contract medicuria-operations-m19-billing-v1.json.
 */
@Service
public class PriceListService {
 private static final int MAX_PAGE=200;
 private final BillingCore core;
 public PriceListService(BillingCore core){this.core=core;}

 /** What the reader asked for; a null keeps everything. */
 public record Query(String q,String group,String status,String chargeCode,String sourceKind,String currency,boolean inForce,String sort,String dir,int limit,String after){}

 private static String one(String v,Collection<String> allowed,String error){
  if(v==null||v.isBlank())return null;
  if(!allowed.contains(v))throw BillingException.bad(error);
  return v;
 }
 private static void size(int limit){if(limit<1||limit>MAX_PAGE)throw BillingException.bad("invalid_limit");}
 private static UUID cursor(String after){
  if(after==null||after.isBlank())return null;
  try{return UUID.fromString(after);}catch(IllegalArgumentException e){throw BillingException.bad("invalid_cursor");}
 }

 /**
  * One page of the list, the counts for the filter buttons and the cursor of the next page. Sort, group and state come from fixed lists, so
  * nothing a client types becomes SQL text; everything else is a parameter.
  */
 public Map<String,Object> page(OperationWorkflow.Actor a,Query in){
  a.require("m19:read");
  size(in.limit());
  String group=one(in.group(),PriceListSql.GROUPS,"invalid_group"),status=one(in.status(),PriceListSql.STATES,"invalid_status");
  String kind=one(in.sourceKind(),PriceListSql.SOURCE_KINDS,"invalid_sourceKind");
  String sort=Objects.requireNonNullElse(one(in.sort(),List.of("code","name","price","state"),"invalid_sort"),"code");
  boolean down="desc".equals(one(in.dir(),List.of("asc","desc"),"invalid_dir"));
  UUID after=cursor(in.after());
  // The part every count shares: which prices, whose names match what was typed. Group and state are filtered outside it, so each filter button keeps its own count.
  StringBuilder base=new StringBuilder("WITH list AS (SELECT tp.price_id,tp.charge_code,cc.description,cc.description_fr,"+PriceListSql.GROUP+" AS grp,"+
   "COALESCE(cc.unit,CASE WHEN sm.per_day THEN 'PER_DAY' END) AS unit,cc.tax_code,tr.rate_bp,cc.revenue_account_code,cc.status AS code_status,tp.currency,tp.unit_price_minor,"+
   "tp.status,tp.effective_from,tp.effective_until,tp.basis_ref,tp.created_by,"+
   switch(sort){case "name"->PriceListSql.fold("cc.description");case "price"->"tp.unit_price_minor";
    case "state"->"CASE tp.status WHEN 'DRAFT' THEN 0 WHEN 'ACTIVE' THEN 1 ELSE 2 END";default->"tp.charge_code";}+" AS sort_key "+
   "FROM medicuria_operations.m19_tariff_prices tp JOIN medicuria_operations.m19_charge_codes cc ON cc.cell_id=tp.cell_id AND cc.facility_id=tp.facility_id AND cc.code=tp.charge_code "+
   "LEFT JOIN "+PriceListSql.MAPPED+" sm ON sm.charge_code=cc.code "+
   "LEFT JOIN medicuria_operations.m19_tax_rates tr ON tr.cell_id=cc.cell_id AND tr.facility_id=cc.facility_id AND tr.code=cc.tax_code "+
   "WHERE tp.cell_id=? AND tp.facility_id=?");
  List<Object> shared=new ArrayList<>(List.of(a.cell(),a.facility(),a.cell(),a.facility()));
  for(String word:PriceListSql.patterns(in.q())){
   base.append(" AND ").append(PriceListSql.fold("concat_ws(' ',cc.code,cc.description,cc.description_fr)")).append(" LIKE ?");shared.add(word);
  }
  if(in.chargeCode()!=null&&!in.chargeCode().isBlank()){base.append(" AND tp.charge_code=?");shared.add(in.chargeCode());}
  if(in.currency()!=null&&!in.currency().isBlank()){base.append(" AND tp.currency=?");shared.add(in.currency());}
  if(in.inForce())base.append(" AND tp.status='ACTIVE' AND cc.status='ACTIVE' AND tp.effective_from<=now() AND (tp.effective_until IS NULL OR tp.effective_until>now())");
  if(kind!=null){
   base.append(" AND EXISTS(SELECT 1 FROM medicuria_operations.m19_service_tariffs st WHERE st.cell_id=tp.cell_id AND st.facility_id=tp.facility_id AND st.charge_code=tp.charge_code AND st.status='ACTIVE' AND st.source_kind=?)");
   shared.add(kind);
  }
  base.append(") ");
  return core.scoped(a,()->{
   List<Object> args=new ArrayList<>(shared);StringBuilder where=new StringBuilder(" WHERE true");
   if(group!=null){where.append(" AND grp=?");args.add(group);}
   if(status!=null){where.append(" AND status=?");args.add(status);}
   Map<String,Long> byGroup=new LinkedHashMap<>(),byState=new LinkedHashMap<>();long total=0;
   for(Map<String,Object> r:core.jdbc.queryForList(base+"SELECT grp,status,count(*) AS n FROM list GROUP BY grp,status",shared.toArray())){
    String g=(String)r.get("grp"),s=(String)r.get("status");long n=((Number)r.get("n")).longValue();
    // Each count respects the other filter: the group buttons count the chosen state, the states count the chosen group.
    if(status==null||status.equals(s))byGroup.merge(g,n,Long::sum);
    if(group==null||group.equals(g))byState.merge(s,n,Long::sum);
    if((status==null||status.equals(s))&&(group==null||group.equals(g)))total+=n;
   }
   if(after!=null){
    List<Object> seek=new ArrayList<>(shared);seek.add(after);
    // A cursor that is not in this list is refused: comparing with nothing would answer an empty page, as if the list had ended.
    if(!Boolean.TRUE.equals(core.jdbc.queryForObject(base+"SELECT EXISTS(SELECT 1 FROM list WHERE price_id=?)",Boolean.class,seek.toArray())))throw BillingException.bad("invalid_cursor");
    where.append(" AND (sort_key,charge_code,price_id)").append(down?"<":">").append("(SELECT c.sort_key,c.charge_code,c.price_id FROM list c WHERE c.price_id=?)");args.add(after);
   }
   String d=down?" DESC":"";
   List<Object> pageArgs=new ArrayList<>(args);boolean own=BillingConfigService.oneMayDecide(core,a,"tariff-prices"),ownItem=BillingConfigService.oneMayDecide(core,a,"charge-codes");
   String codes=kind==null?"":",(SELECT array_agg(st.source_code::text ORDER BY st.source_code) FROM medicuria_operations.m19_service_tariffs st WHERE st.cell_id=? AND st.facility_id=? AND st.charge_code=list.charge_code AND st.status='ACTIVE' AND st.source_kind=?) AS source_codes";
   if(kind!=null)pageArgs.addAll(shared.size(),List.of(a.cell(),a.facility(),kind));
   pageArgs.add(in.limit()+1);
   List<Map<String,Object>> found=core.jdbc.query(base+"SELECT list.*"+codes+" FROM list"+where+" ORDER BY sort_key"+d+",charge_code"+d+",price_id"+d+" LIMIT ?",(rs,i)->{
    Map<String,Object> m=new LinkedHashMap<>();
    m.put("priceId",rs.getObject("price_id",UUID.class));m.put("chargeCode",rs.getString("charge_code"));
    m.put("description",rs.getString("description"));m.put("descriptionFr",rs.getString("description_fr"));
    m.put("group",rs.getString("grp"));m.put("unit",rs.getString("unit"));
    m.put("taxCode",rs.getString("tax_code"));m.put("taxRateBp",rs.getObject("rate_bp"));m.put("revenueAccountCode",rs.getString("revenue_account_code"));
    m.put("chargeCodeStatus",rs.getString("code_status"));m.put("currency",rs.getString("currency"));m.put("unitPriceMinor",rs.getLong("unit_price_minor"));
    m.put("status",rs.getString("status"));m.put("effectiveFrom",instant(rs.getTimestamp("effective_from")));m.put("effectiveUntil",instant(rs.getTimestamp("effective_until")));
    m.put("basisRef",rs.getString("basis_ref"));
    UUID by=rs.getObject("created_by",UUID.class);m.put("createdBy",by);m.put("proposedByMe",a.actor().equals(by));m.put("ownDecisionAllowed",own);m.put("ownItemAllowed",ownItem);
    if(kind!=null)m.put("sourceCodes",strings(rs.getArray("source_codes")));
    return m;
   },pageArgs.toArray());
   Map<String,Object> out=answer(found,in.limit(),total,"priceId");
   out.put("counts",Map.of("byGroup",byGroup,"byState",byState));
   return out;
  });
 }
 private static String instant(java.sql.Timestamp t){return t==null?null:t.toInstant().toString();}
 private static List<String> strings(Array x) throws SQLException{return x==null?List.of():List.of((String[])x.getArray());}
 /** One row more than asked was read: it only says that another page follows. */
 private static Map<String,Object> answer(List<Map<String,Object>> found,int limit,long total,String key){
  boolean more=found.size()>limit;List<Map<String,Object>> items=more?found.subList(0,limit):found;
  Map<String,Object> out=new LinkedHashMap<>();
  out.put("items",items);out.put("total",total);out.put("hasMore",more);out.put("nextCursor",more?String.valueOf(items.getLast().get(key)):null);
  return out;
 }

 /**
  * What a new item of a group would get: the next free code (LAB-101), the income account its group already uses most (or the only one there is;
  * null = the person must choose), and an item that already has this name, so it is not created twice.
  */
 public Map<String,Object> newItem(OperationWorkflow.Actor a,String wanted,String name){
  a.require("m19:read");
  String group=one(wanted,PriceListSql.GROUPS,"invalid_group");
  if(group==null)throw BillingException.bad("invalid_group");
  if(name!=null&&name.length()>240)throw BillingException.bad("invalid_name");
  return core.scoped(a,()->{
   Map<String,Object> out=new LinkedHashMap<>();
   String prefix=PriceListSql.prefix(group);
   Long last=core.jdbc.queryForObject("SELECT GREATEST(99,COALESCE(max(substring(code from '^[A-Z]{3}-([0-9]{1,15})$')::bigint),99)) FROM medicuria_operations.m19_charge_codes WHERE cell_id=? AND facility_id=? AND code LIKE ?",
    Long.class,a.cell(),a.facility(),prefix+"-%");
   out.put("nextCode",prefix+"-"+(last+1));
   List<String> used=core.jdbc.queryForList("SELECT cc.revenue_account_code FROM medicuria_operations.m19_charge_codes cc LEFT JOIN "+PriceListSql.MAPPED+" sm ON sm.charge_code=cc.code "+
    "WHERE cc.cell_id=? AND cc.facility_id=? AND cc.status='ACTIVE' AND "+PriceListSql.GROUP+"=? GROUP BY cc.revenue_account_code ORDER BY count(*) DESC,cc.revenue_account_code LIMIT 1",
    String.class,a.cell(),a.facility(),a.cell(),a.facility(),group);
   if(used.isEmpty()){
    List<String> income=core.jdbc.queryForList("SELECT code FROM medicuria_operations.m19_ledger_accounts WHERE cell_id=? AND facility_id=? AND status='ACTIVE' AND account_type='REVENUE' LIMIT 2",String.class,a.cell(),a.facility());
    if(income.size()==1)used=income;
   }
   out.put("revenueAccountCode",used.isEmpty()?null:used.getFirst());
   out.put("sameName",null);
   if(name!=null&&!name.isBlank()){
    String same=PriceListSql.foldText(name.strip());
    var rows=core.jdbc.queryForList("SELECT cc.code AS \"chargeCode\",cc.currency,cc.status,EXISTS(SELECT 1 FROM medicuria_operations.m19_tariff_prices tp WHERE tp.cell_id=cc.cell_id AND tp.facility_id=cc.facility_id "+
     "AND tp.charge_code=cc.code AND tp.status<>'RETIRED') AS \"hasPrice\" FROM medicuria_operations.m19_charge_codes cc WHERE cc.cell_id=? AND cc.facility_id=? AND cc.status<>'RETIRED' "+
     "AND ("+PriceListSql.fold("btrim(cc.description)")+"=? OR "+PriceListSql.fold("btrim(cc.description_fr)")+"=?) ORDER BY 4 DESC,cc.code LIMIT 1",a.cell(),a.facility(),same,same);
    if(!rows.isEmpty())out.put("sameName",rows.getFirst());
   }
   return out;
  });
 }

 /** One page of any configuration list, in the order a reader looks for it; the same rows as GET /config/{kind}. */
 public Map<String,Object> configPage(OperationWorkflow.Actor a,String kindName,String q,String status,int limit,String after){
  a.require("m19:read");
  BillingConfigService.Kind k=BillingConfigService.KINDS.get(kindName);
  if(k==null)throw BillingException.notFound("unknown_config_kind");
  size(limit);
  String state=one(status,PriceListSql.STATES,"invalid_status");
  Object cursor=k.uuidKey()?cursor(after):after==null||after.isBlank()?null:after;
  String order=switch(kindName){case "tariff-prices"->"charge_code";case "service-tariffs"->"source_kind||' '||source_code";case "clearance-policies"->"created_at";default->k.keyCol();};
  String text=switch(kindName){
   case "charge-codes"->"concat_ws(' ',code,description,description_fr,revenue_account_code)";
   case "tariff-prices"->"concat_ws(' ',charge_code,basis_ref)";
   case "service-tariffs"->"concat_ws(' ',source_kind,source_code,charge_code)";
   case "ledger-accounts"->"concat_ws(' ',code,name)";
   case "tender-types"->"concat_ws(' ',code,kind)";
   default->k.keyCol()+"::text";};
  // A price or a service names only a charge code: the page adds that code's description, so nobody has to read the whole list of codes to show a name.
  String name=Set.of("tariff-prices","service-tariffs").contains(kindName)?",(SELECT cc.description FROM medicuria_operations.m19_charge_codes cc WHERE cc.cell_id="+k.table()+".cell_id AND cc.facility_id="+k.table()+".facility_id AND cc.code="+k.table()+".charge_code) AS charge_description":"";
  return core.scoped(a,()->{
   String from=" FROM medicuria_operations."+k.table()+" WHERE cell_id=? AND facility_id=?";
   StringBuilder where=new StringBuilder(from);List<Object> args=new ArrayList<>(List.of(a.cell(),a.facility()));
   for(String word:PriceListSql.patterns(q)){where.append(" AND ").append(PriceListSql.fold(text)).append(" LIKE ?");args.add(word);}
   Map<String,Long> byState=new LinkedHashMap<>();long total=0;
   for(Map<String,Object> r:core.jdbc.queryForList("SELECT status,count(*) AS n"+where+" GROUP BY status",args.toArray())){
    long n=((Number)r.get("n")).longValue();byState.put((String)r.get("status"),n);if(state==null||state.equals(r.get("status")))total+=n;
   }
   if(state!=null){where.append(" AND status=?");args.add(state);}
   if(cursor!=null){
    if(!Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1"+from+" AND "+k.keyCol()+"=?)",Boolean.class,a.cell(),a.facility(),cursor)))throw BillingException.bad("invalid_cursor");
    where.append(" AND (").append(order).append(',').append(k.keyCol()).append(")>(SELECT ").append(order).append(',').append(k.keyCol()).append(from).append(" AND ").append(k.keyCol()).append("=?)");
    args.addAll(List.of(a.cell(),a.facility(),cursor));
   }
   args.add(limit+1);boolean own=BillingConfigService.oneMayDecide(core,a,kindName);
   List<Map<String,Object>> found=core.jdbc.queryForList("SELECT *"+name+where+" ORDER BY "+order+","+k.keyCol()+" LIMIT ?",args.toArray()).stream().map(r->{
    Map<String,Object> m=BillingConfigService.clean(r);m.put("proposedByMe",a.actor().equals(r.get("created_by")));if(BillingConfigService.hasChoice(kindName))m.put("ownDecisionAllowed",own);return m;}).toList();
   Map<String,Object> out=answer(found,limit,total,k.keyCol());out.put("counts",Map.of("byState",byState));
   return out;
  });
 }
}
