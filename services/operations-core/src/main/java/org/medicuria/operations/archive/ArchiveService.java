package org.medicuria.operations.archive;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.sql.Date;
import java.text.Normalizer;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.medicuria.operations.domain.OperationWorkflow.Actor;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * The hospital's lists from its former system (V1322). Reading only: these records are history and are never added to today's ledger, stock,
 * takings or statistics. One list is read a page at a time, with words, a date range and one column to sort by, all worked out in PostgreSQL
 * under the caller's cell and facility (FORCE row-level security). Each page given is recorded in former_record_reads in the same transaction.
 */
@Service
public final class ArchiveService {
 /** Which existing read rights open a group: purchasing and stock to the stores and procurement, money to finance, everything to the
  *  hospital director (gov:read) and the hospital administrator (m29:settings_manage). */
 static final Set<String> EVERYTHING=Set.of("gov:read","m29:settings_manage");
 static final Map<String,Set<String>> GROUPS=Map.of("STOCK",Set.of("m21:read","m22:receive"),"MONEY",Set.of("m19:read"),"GENERAL",Set.of());
 /** One answer stays well under the 1 MiB the web proxy passes on. */
 static final int MAX_SIZE=1000,MAX_PAGE=1_000_000,MAX_WORDS=80;

 /** What one request asks for, as it came. */
 public record Ask(String q,String from,String to,String sort,String dir,int page,int size,String purpose){}

 private final JdbcTemplate jdbc;
 private final TransactionTemplate tx;
 private final JsonMapper json;
 private final String expectedRole;
 public ArchiveService(JdbcTemplate jdbc,PlatformTransactionManager manager,JsonMapper json,@Value("${medicuria.ops.db-runtime-role}") String expectedRole){
  if(!"medicuria_operations_runtime".equals(expectedRole))throw new IllegalStateException("operations_db_role_must_be_least_privileged");
  this.jdbc=jdbc;this.tx=new TransactionTemplate(manager);this.json=json;this.expectedRole=expectedRole;
 }

 /** The same scope binding as OperationsStore.scoped. */
 private <T> T scoped(Actor actor,Supplier<T> operation){
  return Objects.requireNonNull(tx.execute(t->{
   Map<String,Object> gate=jdbc.queryForMap("SELECT (SELECT rolcanlogin AND NOT rolinherit AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication FROM pg_roles WHERE rolname=current_user) AS safe,current_user::text AS principal,"+
    "set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true)",actor.cell().toString(),actor.facility().toString());
   if(!expectedRole.equals(gate.get("principal"))||!Boolean.TRUE.equals(gate.get("safe")))throw new WorkflowViolation("database_role_denied");
   return operation.get();
  }));
 }

 /** The groups this person may read; none is a refusal. */
 static List<String> groupsOf(Actor a){
  boolean all=!Collections.disjoint(a.permissions(),EVERYTHING);
  List<String> open=GROUPS.keySet().stream().filter(g->all||!Collections.disjoint(a.permissions(),GROUPS.get(g))).sorted().toList();
  if(open.isEmpty())throw new WorkflowViolation("capability_denied");
  return open;
 }

 private static final String NEWEST="SELECT DISTINCT ON (set_key) set_id,set_key,set_group,name_en,name_fr,note_en,note_fr,columns::text AS columns,row_count,"+
  "date_from,date_to,source_file,loaded_by,loaded_at FROM medicuria_operations.former_record_sets WHERE set_group=ANY(?)";

 /** The lists this person may read: the newest of each key, by name within their group. */
 public Map<String,Object> sets(Actor a){
  List<String> open=groupsOf(a);
  return scoped(a,()->{
   List<Map<String,Object>> out=new ArrayList<>(find(open,null).stream().map(this::shown).toList());
   out.sort(Comparator.comparing((Map<String,Object> m)->(String)m.get("group")).thenComparing(m->(String)m.get("nameEn")));
   return Map.of("sets",out,"groups",open);
  });
 }
 private List<Map<String,Object>> find(List<String> open,String key){
  String sql=NEWEST+(key==null?"":" AND set_key=?")+" ORDER BY set_key,loaded_at DESC,set_id";
  String[] groups=open.toArray(String[]::new);
  return key==null?jdbc.queryForList(sql,(Object)groups):jdbc.queryForList(sql,groups,key);
 }
 private Map<String,Object> shown(Map<String,Object> s){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("key",s.get("set_key"));m.put("group",s.get("set_group"));m.put("nameEn",s.get("name_en"));m.put("nameFr",s.get("name_fr"));
  m.put("noteEn",s.get("note_en"));m.put("noteFr",s.get("note_fr"));m.put("columns",json.readValue((String)s.get("columns"),List.class));
  m.put("rowCount",s.get("row_count"));m.put("dateFrom",text(s.get("date_from")));m.put("dateTo",text(s.get("date_to")));
  m.put("sourceFile",s.get("source_file"));m.put("loadedBy",s.get("loaded_by"));m.put("loadedAt",((java.sql.Timestamp)s.get("loaded_at")).toInstant().toString());
  return m;
 }
 private static String text(Object o){return o==null?null:o.toString();}

 /** The words as the loader wrote them: small letters, no accents, single spaces. */
 static List<String> words(String q){
  if(q==null||q.isBlank())return List.of();
  if(q.length()>3*MAX_WORDS)throw new WorkflowViolation("invalid_range");
  String v=q;
  // The web proxy may have written the words percent-encoded once more.
  if(q.indexOf('%')>=0)try{v=URLDecoder.decode(q.replace("+","%2B"),StandardCharsets.UTF_8);}catch(IllegalArgumentException e){v=q;}
  v=Normalizer.normalize(v,Normalizer.Form.NFD).replaceAll("\\p{M}+","").toLowerCase(Locale.ROOT).strip();
  if(v.length()>MAX_WORDS||v.indexOf('\0')>=0)throw new WorkflowViolation("invalid_range");
  return v.isEmpty()?List.of():List.of(v.split("\\s+"));
 }
 private static LocalDate day(String v){
  if(v==null||v.isBlank())return null;
  try{return LocalDate.parse(v);}catch(DateTimeException e){throw new WorkflowViolation("invalid_range");}
 }

 /**
  * One page of one list, with its full count. Only lists of the groups the caller may read; the reading is recorded in former_record_reads with
  * its purpose (view, print or export) in the same transaction.
  */
 public Map<String,Object> rows(Actor a,String key,Ask ask){
  List<String> open=groupsOf(a);
  if(key==null||!key.matches("[a-z][a-z0-9-]{1,59}"))throw new WorkflowViolation("not_found");
  if(ask.size()<1||ask.size()>MAX_SIZE)throw new WorkflowViolation("invalid_limit");
  if(ask.page()<0||ask.page()>MAX_PAGE)throw new WorkflowViolation("invalid_range");
  if(!Set.of("VIEW","PRINT","EXPORT").contains(ask.purpose()))throw new WorkflowViolation("invalid_read_request");
  if(!Set.of("asc","desc").contains(ask.dir()))throw new WorkflowViolation("invalid_read_request");
  List<String> words=words(ask.q());
  LocalDate from=day(ask.from()),to=day(ask.to());
  if(from!=null&&to!=null&&to.isBefore(from))throw new WorkflowViolation("invalid_range");
  return scoped(a,()->{
   List<Map<String,Object>> found=find(open,key);
   // A list of another group and a list that does not exist give the same answer.
   if(found.isEmpty())throw new WorkflowViolation("not_found");
   Map<String,Object> set=found.getFirst();
   UUID id=(UUID)set.get("set_id");
   StringBuilder where=new StringBuilder(" FROM medicuria_operations.former_record_rows WHERE set_id=?");
   List<Object> args=new ArrayList<>(List.of(id));
   if(from!=null){where.append(" AND record_date>=?");args.add(Date.valueOf(from));}
   if(to!=null){where.append(" AND record_date<=?");args.add(Date.valueOf(to));}
   for(String w:words){where.append(" AND strpos(search_text,?)>0");args.add(w);}
   long total=words.isEmpty()&&from==null&&to==null?((Number)set.get("row_count")).longValue()
    :Objects.requireNonNull(jdbc.queryForObject("SELECT count(*)"+where,Long.class,args.toArray()));
   args.add(ask.size());args.add((long)ask.page()*ask.size());
   List<Map<String,Object>> rows=jdbc.query("SELECT row_no,record_date,fields::text AS fields"+where+order(set,ask)+" LIMIT ? OFFSET ?",(rs,i)->{
    Map<String,Object> m=new LinkedHashMap<>();
    m.put("no",rs.getInt("row_no"));m.put("date",text(rs.getDate("record_date")));m.put("values",json.readValue(rs.getString("fields"),List.class));
    return m;
   },args.toArray());
   jdbc.update("INSERT INTO medicuria_operations.former_record_reads(cell_id,facility_id,set_id,actor_id,purpose,words,date_from,date_to,page_no,rows_given) VALUES(?,?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),id,a.actor(),ask.purpose(),words.isEmpty()?null:String.join(" ",words),from==null?null:Date.valueOf(from),to==null?null:Date.valueOf(to),ask.page(),rows.size());
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("key",key);out.put("total",total);out.put("page",ask.page());out.put("size",ask.size());out.put("rows",rows);
   return out;
  });
 }

 /** The newest first, or one column of the list: numbers by value, words by the alphabet, empty ones last. The row number settles equals. */
 private String order(Map<String,Object> set,Ask ask){
  String dir=ask.dir().equals("asc")?"ASC":"DESC";
  if(ask.sort()==null||ask.sort().isBlank())return " ORDER BY record_date "+dir+" NULLS "+("ASC".equals(dir)?"FIRST":"LAST")+",row_no "+dir;
  List<?> columns=json.readValue((String)set.get("columns"),List.class);
  for(int i=0;i<columns.size();i++)
   // Only the position of a known column reaches the statement, never the text of the request.
   if(columns.get(i) instanceof Map<?,?> c&&ask.sort().equals(c.get("key")))return " ORDER BY NULLIF(fields->"+i+",'null'::jsonb) "+dir+" NULLS LAST,row_no "+dir;
  throw new WorkflowViolation("invalid_read_request");
 }
}
