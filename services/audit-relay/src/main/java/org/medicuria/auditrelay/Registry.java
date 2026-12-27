package org.medicuria.auditrelay;

import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.regex.Pattern;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Source mapping. Identifiers end up in SQL text, so each is checked against a strict pattern when loaded. */
public final class Registry {
 private Registry(){}
 private static final Pattern TABLE=Pattern.compile("[a-z_][a-z0-9_]*(\\.[a-z_][a-z0-9_]*)?");
 private static final Pattern COLUMN=Pattern.compile("[a-z_][a-z0-9_]*");
 private static final Pattern SETTING=Pattern.compile("[a-z_]+\\.[a-z_]+");
 private static final Pattern KEY=Pattern.compile("[a-z0-9][a-z0-9.-]{1,79}");

 /**
  * Which hospital setting a source row is about, for rows that know it: the column with the key of the setting, or the field of a JSON column. when/is: only
  * the rows whose column holds this value are about a setting. module: the column with the module, where keys are unique only within one. verb: what happened,
  * for a source without an action of its own. {@link Evidence#settingAction} puts it into the action code, so the central log says which setting it was.
  */
 public record Setting(String column,String field,String when,String is,String module,String verb){
  public Setting{
   for(String c:new String[]{column,field,when,module})if(c!=null&&!COLUMN.matcher(c).matches())throw new IllegalArgumentException("invalid_column");
   if(column==null||(when==null)!=(is==null))throw new IllegalArgumentException("invalid_setting_mapping");
   for(String code:new String[]{is,verb})if(code!=null&&!code.matches("[A-Z][A-Z_]{1,23}"))throw new IllegalArgumentException("invalid_setting_mapping");
  }
  /** The SQL that gives the key of the setting, with its module in front, or null for a row about something else. Every name in it was checked above. */
  String sql(){
   String key=field==null?"t."+column+"::text":"t."+column+"->>'"+field+"'";
   if(module!=null)key="t."+module+"::text||'_'||"+key;
   return when==null?key:"CASE WHEN t."+when+"='"+is+"' THEN "+key+" END";
  }
  List<String> columns(){return java.util.stream.Stream.of(column,when,module).filter(Objects::nonNull).toList();}
 }
 public record Source(String key,String service,String table,String eventId,String actor,String action,String fixedAction,
   String subject,String occurredAt,String outcome,Map<String,String> outcomeMap,List<String> scopeColumns,List<String> scopeSettings,Setting setting){
  /** A source whose rows do not say which setting they are about. */
  public Source(String key,String service,String table,String eventId,String actor,String action,String fixedAction,
    String subject,String occurredAt,String outcome,Map<String,String> outcomeMap,List<String> scopeColumns,List<String> scopeSettings){
   this(key,service,table,eventId,actor,action,fixedAction,subject,occurredAt,outcome,outcomeMap,scopeColumns,scopeSettings,null);
  }
  public Source{
   if(!KEY.matcher(key).matches())throw new IllegalArgumentException("invalid_source_key");
   if(!TABLE.matcher(table).matches())throw new IllegalArgumentException("invalid_table");
   if((action==null)==(fixedAction==null))throw new IllegalArgumentException("exactly_one_action_mapping");
   if(scopeColumns.size()!=2||scopeSettings.size()!=2)throw new IllegalArgumentException("invalid_scope_mapping");
   for(String c:columnsOf(eventId,actor,occurredAt,scopeColumns,action,subject,outcome))if(!COLUMN.matcher(c).matches())throw new IllegalArgumentException("invalid_column");
   for(String s:scopeSettings)if(!SETTING.matcher(s).matches())throw new IllegalArgumentException("invalid_setting");
   if((outcome==null)!=outcomeMap.isEmpty())throw new IllegalArgumentException("invalid_outcome_mapping");
   outcomeMap=Map.copyOf(outcomeMap);scopeColumns=List.copyOf(scopeColumns);scopeSettings=List.copyOf(scopeSettings);
  }
  private static List<String> columnsOf(String eventId,String actor,String occurredAt,List<String> scope,String action,String subject,String outcome){
   List<String> c=new ArrayList<>(List.of(eventId,actor,occurredAt));c.addAll(scope);
   if(action!=null)c.add(action);if(subject!=null)c.add(subject);if(outcome!=null)c.add(outcome);
   return c;
  }
  public List<String> columns(){
   List<String> all=new ArrayList<>(columnsOf(eventId,actor,occurredAt,scopeColumns,action,subject,outcome));
   if(setting!=null)all.addAll(setting.columns());
   return all;
  }
  /** Identity of the source inside M34. Stable because it derives only from the registry key. */
  public UUID sourceId(){return uuid("medicuria-audit-source|"+key);}
 }
 public record Sources(List<Source> sources,Map<String,String> excluded){}

 public static UUID uuid(String name){return UUID.nameUUIDFromBytes(name.getBytes(StandardCharsets.UTF_8));}
 private static String text(JsonNode n,String f){JsonNode v=n.get(f);return v==null||v.isNull()?null:v.asString();}
 private static Setting setting(JsonNode n){
  return n==null||n.isNull()?null:new Setting(text(n,"column"),text(n,"field"),text(n,"when"),text(n,"is"),text(n,"module"),text(n,"verb"));
 }
 private static List<String> strings(JsonNode n,String f,JsonNode fallback){
  JsonNode v=n.has(f)?n.get(f):fallback.get(f);List<String> out=new ArrayList<>();v.forEach(x->out.add(x.asString()));return out;
 }
 /**
  * Reads the list of audit sources (which table and columns of which service) and those left out, with the reason. A source listed twice stops the
  * start-up.
  */
 public static Sources load(Path path){
  try{
   JsonNode root=JsonMapper.builder().build().readTree(Files.readString(path,StandardCharsets.UTF_8));
   JsonNode defaults=root.get("defaults");List<Source> out=new ArrayList<>();Set<String> keys=new HashSet<>();
   for(JsonNode n:root.get("sources")){
    Map<String,String> map=new TreeMap<>();
    if(n.has("outcomeMap"))n.get("outcomeMap").properties().forEach(e->map.put(e.getKey(),e.getValue().asString()));
    Source s=new Source(text(n,"key"),text(n,"service"),text(n,"table"),text(n,"eventId"),text(n,"actor"),text(n,"action"),
     text(n,"fixedAction"),text(n,"subject"),text(n,"occurredAt"),text(n,"outcome"),map,strings(n,"scopeColumns",defaults),strings(n,"scopeSettings",defaults),setting(n.get("setting")));
    if(!keys.add(s.key()))throw new IllegalArgumentException("duplicate_source_key");
    out.add(s);
   }
   Map<String,String> ex=new TreeMap<>();root.get("excluded").properties().forEach(e->ex.put(e.getKey(),e.getValue().asString()));
   return new Sources(List.copyOf(out),ex);
  }catch(java.io.IOException e){throw new IllegalStateException("relay_source_registry_unreadable",e);}
 }

 /** SQL a database owner applies once per source: read-only, and still limited to the facility the relay sets. */
 public static String authoritySql(Source s,String role){
  if(!COLUMN.matcher(role).matches())throw new IllegalArgumentException("invalid_role");
  String schema=s.table().contains(".")?s.table().substring(0,s.table().indexOf('.')):null;
  StringBuilder b=new StringBuilder("BEGIN;\n");
  if(schema!=null)b.append("GRANT USAGE ON SCHEMA ").append(schema).append(" TO ").append(role).append(";\n");
  b.append("GRANT SELECT ON ").append(s.table()).append(" TO ").append(role).append(";\n");
  b.append("DROP POLICY IF EXISTS m34_relay_read ON ").append(s.table()).append(";\n");
  b.append("CREATE POLICY m34_relay_read ON ").append(s.table()).append(" FOR SELECT TO ").append(role).append(" USING (")
   .append(s.scopeColumns().get(0)).append("=NULLIF(current_setting('").append(s.scopeSettings().get(0)).append("',true),'')::uuid AND ")
   .append(s.scopeColumns().get(1)).append("=NULLIF(current_setting('").append(s.scopeSettings().get(1)).append("',true),'')::uuid);\nCOMMIT;\n");
  return b.toString();
 }
}
