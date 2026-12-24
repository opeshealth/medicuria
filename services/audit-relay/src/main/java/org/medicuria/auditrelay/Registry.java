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

 public record Source(String key,String service,String table,String eventId,String actor,String action,String fixedAction,
   String subject,String occurredAt,String outcome,Map<String,String> outcomeMap,List<String> scopeColumns,List<String> scopeSettings){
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
  public List<String> columns(){return columnsOf(eventId,actor,occurredAt,scopeColumns,action,subject,outcome);}
  /** Identity of the source inside M34. Stable because it derives only from the registry key. */
  public UUID sourceId(){return uuid("medicuria-audit-source|"+key);}
 }
 public record Sources(List<Source> sources,Map<String,String> excluded){}

 public static UUID uuid(String name){return UUID.nameUUIDFromBytes(name.getBytes(StandardCharsets.UTF_8));}
 private static String text(JsonNode n,String f){JsonNode v=n.get(f);return v==null||v.isNull()?null:v.asString();}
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
     text(n,"fixedAction"),text(n,"subject"),text(n,"occurredAt"),text(n,"outcome"),map,strings(n,"scopeColumns",defaults),strings(n,"scopeSettings",defaults));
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
