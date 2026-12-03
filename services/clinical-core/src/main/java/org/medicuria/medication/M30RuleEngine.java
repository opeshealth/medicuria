package org.medicuria.medication;

import java.math.BigDecimal;
import java.util.*;
import java.util.regex.Pattern;

/**
 * The M30 schemaVersion 1 rule semantics, evaluated here so that no network call runs under the patient lock. Three-valued: an absent fact is INDETERMINATE, never silently false.
 * Must answer exactly as clinical-content-core Domain.evaluate. contracts/m30-rule-engine-vectors.json is run by both services to hold them together. It carries no rule of its own.
 */
final class M30RuleEngine {
 private M30RuleEngine(){}
 enum Outcome{FIRED,NOT_FIRED,INDETERMINATE}
 record Result(String ruleId,Outcome outcome,String code,String severity){}
 private static final Set<String> OPS=Set.of("eq","neq","gt","gte","lt","lte","in","contains","exists"),SEVERITIES=Set.of("INFO","WARNING","CRITICAL"),NUMERIC=Set.of("gt","gte","lt","lte");
 private static final Pattern FIELD=Pattern.compile("[a-z][a-z0-9_]{0,40}(\\.[a-z][a-z0-9_]{0,40}){0,4}");
 private static void need(boolean ok){if(!ok)throw new IllegalArgumentException("rule definition");}

 private static Object lookup(Map<String,Object> facts,String path){
  Object cur=facts;
  for(String part:path.split("\\.")){if(!(cur instanceof Map<?,?> m)||!m.containsKey(part))return null;cur=m.get(part);}
  return cur;
 }
 private static int compare(Object a,Object b){return new BigDecimal(a.toString()).compareTo(new BigDecimal(b.toString()));}
 private static boolean same(Object a,Object b){return a instanceof Number&&b instanceof Number?compare(a,b)==0:Objects.equals(a,b);}
 private static Boolean leaf(Map<?,?> c,Map<String,Object> facts){
  need(c.get("field") instanceof String f&&FIELD.matcher(f).matches()&&c.get("op") instanceof String o&&OPS.contains(o)&&("exists".equals(o)||c.containsKey("value")));
  Object actual=lookup(facts,(String)c.get("field")),expected=c.get("value");String op=(String)c.get("op");
  need((!op.equals("in")||expected instanceof List<?>)&&(!NUMERIC.contains(op)||expected instanceof Number));
  if(op.equals("exists"))return actual!=null;
  if(actual==null)return null;
  if(NUMERIC.contains(op)){
   if(!(actual instanceof Number))return false;
   int k=compare(actual,expected);
   return switch(op){case "gt"->k>0;case "gte"->k>=0;case "lt"->k<0;default->k<=0;};
  }
  return switch(op){
   case "eq"->same(actual,expected);
   case "neq"->!same(actual,expected);
   case "in"->((List<?>)expected).stream().anyMatch(x->same(actual,x));
   default->actual instanceof List<?> l&&l.stream().anyMatch(x->same(x,expected));
  };
 }
 static List<Result> evaluate(Map<String,Object> def,Map<String,Object> facts){
  need(def!=null&&def.get("schemaVersion") instanceof Number v&&v.intValue()==1&&def.get("rules") instanceof List<?> l&&!l.isEmpty()&&l.size()<=500);
  List<Result> out=new ArrayList<>();Set<String> ids=new HashSet<>();
  for(Object o:(List<?>)def.get("rules")){
   need(o instanceof Map<?,?>);Map<?,?> r=(Map<?,?>)o;
   need(r.get("id") instanceof String id&&ids.add(id)&&r.get("when") instanceof Map<?,?> w&&w.containsKey("all")!=w.containsKey("any")&&r.get("advise") instanceof Map<?,?>);
   Map<?,?> when=(Map<?,?>)r.get("when"),adv=(Map<?,?>)r.get("advise");
   boolean all=when.containsKey("all"),unknown=false,yes=false,no=false;Object conditions=when.get(all?"all":"any");
   need(adv.get("code") instanceof String&&adv.get("severity") instanceof String sev&&SEVERITIES.contains(sev)&&conditions instanceof List<?> cs&&!cs.isEmpty());
   for(Object c:(List<?>)conditions){
    need(c instanceof Map<?,?>);
    Boolean b=leaf((Map<?,?>)c,facts);
    if(b==null)unknown=true;else if(b)yes=true;else no=true;
   }
   Outcome v=all?(no?Outcome.NOT_FIRED:unknown?Outcome.INDETERMINATE:Outcome.FIRED):(yes?Outcome.FIRED:unknown?Outcome.INDETERMINATE:Outcome.NOT_FIRED);
   out.add(new Result((String)r.get("id"),v,(String)adv.get("code"),(String)adv.get("severity")));
  }
  out.sort(Comparator.comparing(Result::ruleId));
  return out;
 }
}
