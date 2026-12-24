package org.medicuria.programmes;

import static org.medicuria.programmes.Db.m;
import static org.medicuria.programmes.Domain.*;

import java.sql.Timestamp;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.programmes.Db.Reply;

/**
 * Programme indicator definitions (MAL-F-P01, UHC-F-P12, FIN-F-P13) and the M19 expenditure feed (FIN-F-P13).
 * <p>A definition names what is counted or summed over records that already exist, from a fixed vocabulary of bases; it carries no threshold or target.
 * It is a draft until a second person activates it with the hospital's approval reference, and nothing ships: until the hospital approves one, the
 * page has no number. Values are computed by the M28 programme indicator projection (analytics-core), which reads only ACTIVE definitions.
 * <p>The expenditure feed copies the M19 trial balance of the EXPENSE accounts at one moment, mapped through the approved SHA_CROSSWALK list.
 */
@Service
public class Indicators {
 static final String S="medicuria_programmes.";
 private final Db db;private final Care care;private final LedgerReads ledger;
 public Indicators(Db db,Care care,LedgerReads ledger){this.db=db;this.care=care;this.ledger=ledger;}

 /** Bases each page may use. Each basis is a count or an amount over existing records; M28 holds the matching query. */
 enum Kind{COUNT,AMOUNT}
 record Basis(String page,Kind kind,String filter){}
 static final Map<String,Basis> BASES=Map.ofEntries(
  Map.entry("CASES_RECORDED",new Basis("MAL-F-P01",Kind.COUNT,"CONDITION")),Map.entry("CASES_CONFIRMED",new Basis("MAL-F-P01",Kind.COUNT,"CONDITION")),
  Map.entry("CASES_NOTIFIED",new Basis("MAL-F-P01",Kind.COUNT,"CONDITION")),Map.entry("REPORTS_EXPECTED",new Basis("MAL-F-P01",Kind.COUNT,null)),
  Map.entry("REPORTS_SUBMITTED",new Basis("MAL-F-P01",Kind.COUNT,null)),Map.entry("REPORTS_COMPLETE",new Basis("MAL-F-P01",Kind.COUNT,null)),
  Map.entry("APPLICATIONS",new Basis("UHC-F-P12",Kind.COUNT,"APPLICATION_KIND")),Map.entry("APPLICATIONS_APPROVED",new Basis("UHC-F-P12",Kind.COUNT,"APPLICATION_KIND")),
  Map.entry("CLAIM_LINES",new Basis("UHC-F-P12",Kind.COUNT,null)),Map.entry("CLAIM_LINES_MATCHED",new Basis("UHC-F-P12",Kind.COUNT,null)),
  Map.entry("EXPENDITURE",new Basis("FIN-F-P13",Kind.AMOUNT,"SHA_FUNCTION")),Map.entry("CLAIMED_AMOUNT",new Basis("FIN-F-P13",Kind.AMOUNT,null)),
  Map.entry("PAID_AMOUNT",new Basis("FIN-F-P13",Kind.AMOUNT,null)));
 static final Set<String> APPLICATION_KINDS=Set.of("ENROLMENT","SUBSIDY","CONTRIBUTION","GRIEVANCE");
 static final Map<String,String> PROGRAMME=Map.of("MAL-F-P01","MAL","UHC-F-P12","UHC","FIN-F-P13","FIN");
 /** The right that a page needs for reading, changing or approving. */
 private static String perm(String page,String kind){
  return switch(page){
   case "MAL-F-P01"->kind.equals("read")?Perm.SURVEILLANCE_READ:kind.equals("command")?Perm.SURVEILLANCE_COMMAND:Perm.SURVEILLANCE_APPROVE;
   case "UHC-F-P12"->kind.equals("read")?Perm.COVERAGE_READ:kind.equals("command")?Perm.COVERAGE_COMMAND:Perm.COVERAGE_APPROVE;
   case "FIN-F-P13"->kind.equals("read")?Perm.FINANCE_READ:kind.equals("command")?Perm.FINANCE_COMMAND:Perm.FINANCE_APPROVE;
   default->throw new Violation("invalid_field",List.of("pageId"));
  };
 }
 private static long version(Map<String,Object> r){return ((Number)r.get("version")).longValue();}

 public record DefinitionRequest(String pageId,String indicatorKey,String nameEn,String nameFr,String unit,String numeratorBasis,String numeratorFilter,
  String denominatorBasis,String denominatorFilter,Integer minCell,String approvalRef,String reason){}
 public record DefinitionDecision(Long expectedVersion,Boolean approve,String reason){}

 /** The definitions of a page. "blockedBy" says why it shows no number: none is active yet. */
 public Map<String,Object> definitions(Actor a,String page){
  oneOf(page,"page","MAL-F-P01","UHC-F-P12","FIN-F-P13");a.require(perm(page,"read"));
  return db.scoped(a,()->{
   var items=db.rows("SELECT * FROM "+S+"indicator_definitions WHERE page_id=? ORDER BY indicator_key,revision DESC LIMIT 200",page);
   boolean any=items.stream().anyMatch(x->"ACTIVE".equals(x.get("status")));
   // Values come from M28 for ACTIVE definitions only; the page says why there is no number otherwise.
   return m("pageId",page,"items",items,"bases",BASES.entrySet().stream().filter(e->e.getValue().page().equals(page)).map(e->m("basis",e.getKey(),"kind",e.getValue().kind().name(),"filter",e.getValue().filter())).sorted(Comparator.comparing(x->(String)x.get("basis"))).toList(),
    "configured",any,"blockedBy",any?null:"G2");
  });
 }
 private static String filter(String basis,String value,String field){
  if(value==null||value.isBlank())return null;
  String kind=BASES.get(basis).filter();
  if(kind==null)throw new Violation("invalid_field",List.of(field));
  String v=code(value.strip(),field);
  if("APPLICATION_KIND".equals(kind)&&!APPLICATION_KINDS.contains(v))throw new Violation("invalid_field",List.of(field));
  return v;
 }
 /** Validates the shape; returns the canonical definition whose hash M28 records with each value. */
 static Map<String,Object> shape(DefinitionRequest q){
  String page=oneOf(q.pageId(),"pageId","MAL-F-P01","UHC-F-P12","FIN-F-P13");
  if(q.indicatorKey()==null||!q.indicatorKey().matches("[a-z][a-z0-9_.]{1,63}"))throw new Violation("invalid_field",List.of("indicatorKey"));
  String en=text(q.nameEn(),"nameEn",3,160),fr=text(q.nameFr(),"nameFr",3,160);
  String unit=oneOf(q.unit(),"unit","COUNT","PERCENT","AMOUNT");
  Basis num=BASES.get(q.numeratorBasis());
  if(num==null||!num.page().equals(page))throw new Violation("invalid_field",List.of("numeratorBasis"));
  Basis den=q.denominatorBasis()==null?null:BASES.get(q.denominatorBasis());
  if(q.denominatorBasis()!=null&&(den==null||!den.page().equals(page)))throw new Violation("invalid_field",List.of("denominatorBasis"));
  // A percentage divides two bases of the same kind; a count or an amount is one basis of that kind.
  if("PERCENT".equals(unit)){if(den==null||den.kind()!=num.kind())throw new Violation("invalid_field",List.of("denominatorBasis"));}
  else{
   if(den!=null||(q.denominatorFilter()!=null&&!q.denominatorFilter().isBlank()))throw new Violation("invalid_field",List.of("denominatorBasis"));
   if(!unit.equals(num.kind().name()))throw new Violation("invalid_field",List.of("unit"));
  }
  if(q.minCell()==null||q.minCell()<1||q.minCell()>1000)throw new Violation("invalid_field",List.of("minCell"));
  String nf=filter(q.numeratorBasis(),q.numeratorFilter(),"numeratorFilter"),df=den==null?null:filter(q.denominatorBasis(),q.denominatorFilter(),"denominatorFilter");
  Map<String,Object> d=new TreeMap<>();
  d.put("page_id",page);d.put("indicator_key",q.indicatorKey());d.put("name_en",en);d.put("name_fr",fr);d.put("unit",unit);
  d.put("numerator_basis",q.numeratorBasis());d.put("numerator_filter",nf);d.put("denominator_basis",q.denominatorBasis());d.put("denominator_filter",df);d.put("min_cell",q.minCell());
  return d;
 }
 /** The canonical text M28 hashes the same way; null filters are left out. */
 static String hash(Map<String,Object> d){
  Map<String,Object> c=new TreeMap<>();
  d.forEach((k,v)->{if(v!=null)c.put(k,v);});
  return Db.sha(canonical(c));
 }
 /** Drafts a new version of an indicator. It is not calculated before it is approved. */
 public Reply propose(Actor a,UUID cmd,DefinitionRequest q){
  Map<String,Object> d=shape(q);
  a.require(perm(q.pageId(),"command"));
  String ref=code(q.approvalRef(),"approvalRef"),why=reason(q.reason());
  return db.command(a,cmd,"INDICATOR_DEFINITION",q,()->{
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,57))::text",a.facility()+"|"+q.pageId()+"|"+q.indicatorKey());
   if(!db.rows("SELECT id FROM "+S+"indicator_definitions WHERE page_id=? AND indicator_key=? AND status='DRAFT'",q.pageId(),q.indicatorKey()).isEmpty())throw new Violation("draft_exists");
   int rev=db.jdbc.queryForObject("SELECT coalesce(max(revision),0)+1 FROM "+S+"indicator_definitions WHERE page_id=? AND indicator_key=?",Integer.class,q.pageId(),q.indicatorKey());
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"indicator_definitions(id,cell_id,facility_id,page_id,indicator_key,revision,name_en,name_fr,unit,numerator_basis,numerator_filter,denominator_basis,"+
    "denominator_filter,min_cell,definition_hash,approval_ref,reason,status,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'DRAFT',?)",
    id,a.cell(),a.facility(),q.pageId(),q.indicatorKey(),rev,d.get("name_en"),d.get("name_fr"),d.get("unit"),d.get("numerator_basis"),d.get("numerator_filter"),
    d.get("denominator_basis"),d.get("denominator_filter"),d.get("min_cell"),hash(d),ref,why,a.id());
   db.audit(a,cmd,"INDICATOR_DEFINITION",id,"DRAFTED",null,"DRAFT",1,m("page",q.pageId(),"key",q.indicatorKey(),"revision",rev,"hash",hash(d)));
   return new Reply(201,db.one("SELECT * FROM "+S+"indicator_definitions WHERE id=?",id));
  });
 }
 /** A second person activates the draft; the definition in force retires in the same transaction. Rejection keeps the draft as history. */
 public Reply decide(Actor a,UUID cmd,UUID id,DefinitionDecision q){
  boolean yes=need(q.approve(),"approve");String why=reason(q.reason());
  return db.command(a,cmd,"INDICATOR_DEFINITION_DECISION|"+id,q,()->{
   var r=db.one("SELECT * FROM "+S+"indicator_definitions WHERE id=? FOR UPDATE",id);
   a.require(perm((String)r.get("pageId"),"approve"));
   if(q.expectedVersion()==null||version(r)!=q.expectedVersion())throw new Violation("stale_version");
   if(!"DRAFT".equals(r.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(r.get("createdBy")))throw new Violation("second_person_required");
   if(yes)for(var old:db.rows("SELECT id,version FROM "+S+"indicator_definitions WHERE page_id=? AND indicator_key=? AND status='ACTIVE' FOR UPDATE",r.get("pageId"),r.get("indicatorKey"))){
    db.jdbc.update("UPDATE "+S+"indicator_definitions SET status='RETIRED',version=version+1 WHERE id=?",old.get("id"));
    db.audit(a,cmd,"INDICATOR_DEFINITION",(UUID)old.get("id"),"RETIRED","ACTIVE","RETIRED",version(old)+1,m("by",id.toString()));
   }
   db.jdbc.update("UPDATE "+S+"indicator_definitions SET status=?,approved_by=?,decided_at=clock_timestamp(),decision_reason=?,version=version+1 WHERE id=?",
    yes?"ACTIVE":"REJECTED",yes?a.id():null,why,id);
   db.audit(a,cmd,"INDICATOR_DEFINITION",id,yes?"ACTIVATED":"REJECTED","DRAFT",yes?"ACTIVE":"REJECTED",version(r)+1,m("reason",why));
   return new Reply(200,db.one("SELECT * FROM "+S+"indicator_definitions WHERE id=?",id));
  });
 }
 /** A second person may withdraw the definition in force without a replacement; the page then has no number again. */
 public Reply retire(Actor a,UUID cmd,UUID id,DefinitionDecision q){
  String why=reason(q.reason());
  return db.command(a,cmd,"INDICATOR_DEFINITION_RETIRE|"+id,q,()->{
   var r=db.one("SELECT * FROM "+S+"indicator_definitions WHERE id=? FOR UPDATE",id);
   a.require(perm((String)r.get("pageId"),"approve"));
   if(q.expectedVersion()==null||version(r)!=q.expectedVersion())throw new Violation("stale_version");
   if(!"ACTIVE".equals(r.get("status")))throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE "+S+"indicator_definitions SET status='RETIRED',version=version+1 WHERE id=?",id);
   db.audit(a,cmd,"INDICATOR_DEFINITION",id,"RETIRED","ACTIVE","RETIRED",version(r)+1,m("reason",why));
   return new Reply(200,db.one("SELECT * FROM "+S+"indicator_definitions WHERE id=?",id));
  });
 }

 // ================================================================== FIN-F-P13: M19 expenditure feed
 public record FeedRequest(String reason){}
 /** The expenditure feeds with their account lines, newest first. */
 public Map<String,Object> feeds(Actor a){
  a.require(Perm.FINANCE_READ);
  return db.scoped(a,()->{
   var l=db.rows("SELECT * FROM "+S+"expenditure_feeds ORDER BY as_of DESC LIMIT 50");
   for(var f:l)f.put("lines",db.rows("SELECT account_code,sha_function,debit_minor,credit_minor,net_minor FROM "+S+"expenditure_lines WHERE feed_id=? ORDER BY account_code",f.get("id")));
   return m("items",l);
  });
 }
 /**
  * Reads the M19 trial balance through M19's existing read, outside any transaction, then records the EXPENSE accounts mapped through the approved
  * SHA_CROSSWALK list. An unmapped account is kept and named: the expenditure indicator then reports INCOMPLETE rather than a smaller total. Without
  * an approved crosswalk, an M19 answer, or exactly one ACTIVE M19 currency, nothing is recorded.
  */
 @SuppressWarnings("unchecked")
 public Reply recordFeed(Actor a,UUID cmd,FeedRequest q){
  a.require(Perm.FINANCE_COMMAND);String why=reason(q.reason());
  // Refuse before calling M19 when the crosswalk is not approved.
  db.scoped(a,()->care.approved("FIN","SHA_CROSSWALK",null,"codes"));
  LedgerReads.Ledger l=ledger.read(a);
  if(l==null)throw new Violation("owner_unavailable",List.of("M19"));
  if(l.activeCurrencies().size()!=1)throw new Violation("ledger_currency_ambiguous",List.of("M19"));
  String currency=l.activeCurrencies().getFirst();
  if(!currency.matches("[A-Z]{3}"))throw new Violation("owner_unavailable",List.of("M19"));
  var expense=l.accounts().stream().filter(x->"EXPENSE".equals(x.accountType())).sorted(Comparator.comparing(LedgerReads.Account::accountCode)).toList();
  if(expense.size()>5000)throw new Violation("owner_unavailable",List.of("M19"));
  for(var x:expense)if(x.accountCode()==null||!x.accountCode().matches("[A-Za-z0-9_.:-]{1,40}")||x.debitMinor()<0||x.creditMinor()<0)throw new Violation("owner_unavailable",List.of("M19"));
  return db.command(a,cmd,"EXPENDITURE_FEED",q,()->{
   var list=care.approved("FIN","SHA_CROSSWALK",null,"codes");
   Map<String,String> map=new HashMap<>();
   for(String c:(List<String>)list.get("codes")){String[] p=c.split("\\|",2);map.put(p[0],p[1]);}
   long mapped=0,unmapped=0;var missing=new ArrayList<String>();
   UUID id=UUID.randomUUID();var asOf=db.clock.instant();
   for(var x:expense){
    long net=Math.subtractExact(x.debitMinor(),x.creditMinor());
    if(map.containsKey(x.accountCode()))mapped=Math.addExact(mapped,net);else{unmapped=Math.addExact(unmapped,net);missing.add(x.accountCode());}
   }
   db.jdbc.update("INSERT INTO "+S+"expenditure_feeds(id,cell_id,facility_id,as_of,currency,source_read,code_list_id,mapped_minor,unmapped_minor,unmapped_accounts,line_count,created_by,reason) "+
    "VALUES(?,?,?,?,?,'M19 GET /ledger/trial-balance',?,?,?,?,?,?,?)",id,a.cell(),a.facility(),Timestamp.from(asOf),currency,list.get("id"),mapped,unmapped,missing.toArray(String[]::new),expense.size(),a.id(),why);
   for(var x:expense)db.jdbc.update("INSERT INTO "+S+"expenditure_lines(id,cell_id,facility_id,feed_id,account_code,sha_function,debit_minor,credit_minor,net_minor) VALUES(?,?,?,?,?,?,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),id,x.accountCode(),map.get(x.accountCode()),x.debitMinor(),x.creditMinor(),x.debitMinor()-x.creditMinor());
   db.audit(a,cmd,"EXPENDITURE_FEED",id,"RECORDED",null,"RECORDED",1,m("lines",expense.size(),"unmapped",missing.size(),"currency",currency,"crosswalk",String.valueOf(list.get("id"))));
   var out=db.one("SELECT * FROM "+S+"expenditure_feeds WHERE id=?",id);
   out.put("lines",db.rows("SELECT account_code,sha_function,debit_minor,credit_minor,net_minor FROM "+S+"expenditure_lines WHERE feed_id=? ORDER BY account_code",id));
   return new Reply(201,out);
  });
 }
}
