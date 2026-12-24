package org.medicuria.operations.domain;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;
import java.util.function.Function;

/** Validates a designer definition and derives its digests. The digests are computed here and never accepted from a client. */
public final class M31TemplateDefinitions {
 private M31TemplateDefinitions(){}
 public static final String RENDER_VERSION="medicuria-template-render-1";
 private static final int MAX_BYTES=64*1024,MAX_SECTIONS=50,MAX_FIELDS=100;
 private static final Set<String> TYPES=Set.of("text","textarea","number","date","datetime","select","checkbox");
 private static final Set<String> TOP=Set.of("schemaVersion","sections","layout","strings");
 private static final Set<String> SECTION=Set.of("key","title","fields");
 private static final Set<String> FIELD=Set.of("key","type","label","required","binding","validation","options");
 private static final Set<String> VALIDATION=Set.of("pattern","min","max");
 public record Parsed(Map<String,Object> definition,String schemaVersion,String contentDigest,String fieldSchemaDigest){}

 private static WorkflowViolation invalid(){return new WorkflowViolation("invalid_template_definition");}
 private static void check(boolean ok){if(!ok)throw invalid();}
 @SuppressWarnings("unchecked") private static Map<String,Object> map(Object v){check(v instanceof Map);return (Map<String,Object>)v;}
 private static List<Object> list(Object v){check(v instanceof List<?>);return new ArrayList<>((List<?>)v);}
 private static String text(Object v,int max){check(v instanceof String s&&!s.isBlank()&&s.length()<=max);return (String)v;}
 private static void only(Map<String,Object> m,Set<String> allowed){check(allowed.containsAll(m.keySet()));}
 private static void bilingual(Object v){
  var m=map(v);
  only(m,Set.of("en","fr"));
  text(m.get("en"),200);text(m.get("fr"),200);
 }
 /** @param encode serializes a value to JSON; the input must already be key-sorted */
 public static Parsed parse(Map<String,Object> raw,Function<Object,String> encode){
  check(raw!=null);
  // Keys are sorted first: the same definition then always gives the same digest, whatever order the client sent.
  Map<String,Object> definition=canonical(raw);
  String canonical=encode.apply(definition);
  check(canonical.getBytes(StandardCharsets.UTF_8).length<=MAX_BYTES);
  only(definition,TOP);
  String schemaVersion=text(definition.get("schemaVersion"),64);
  check(schemaVersion.matches("[A-Za-z0-9_.:-]{1,64}"));
  var sections=list(definition.get("sections"));
  check(!sections.isEmpty()&&sections.size()<=MAX_SECTIONS);
  Set<String> sectionKeys=new HashSet<>(),fieldKeys=new HashSet<>();
  List<Object> schema=new ArrayList<>();
  for(Object s:sections){
   var section=map(s);
   only(section,SECTION);
   check(text(section.get("key"),64).matches("[a-z][a-zA-Z0-9_]{0,63}")&&sectionKeys.add((String)section.get("key")));
   bilingual(section.get("title"));
   var fields=list(section.get("fields"));
   check(!fields.isEmpty()&&fields.size()<=MAX_FIELDS);
   for(Object f:fields){
    var field=map(f);
    only(field,FIELD);
    check(text(field.get("key"),64).matches("[a-z][a-zA-Z0-9_]{0,63}")&&fieldKeys.add((String)field.get("key")));
    String type=text(field.get("type"),16);
    check(TYPES.contains(type));
    bilingual(field.get("label"));
    if(field.containsKey("required"))check(field.get("required") instanceof Boolean);
    if(field.containsKey("binding"))check(text(field.get("binding"),128).matches("[A-Za-z][A-Za-z0-9_.]{0,127}"));
    if(field.containsKey("validation")){
     var validation=map(field.get("validation"));
     only(validation,VALIDATION);
     if(validation.containsKey("pattern"))text(validation.get("pattern"),200);
     if(validation.containsKey("min"))check(validation.get("min") instanceof Number);
     if(validation.containsKey("max"))check(validation.get("max") instanceof Number);
    }
    if(type.equals("select")){
     var options=list(field.get("options"));
     check(!options.isEmpty()&&options.size()<=100);
     for(Object o:options){
      var option=map(o);
      only(option,Set.of("value","label"));
      text(option.get("value"),64);bilingual(option.get("label"));
     }
    }else check(!field.containsKey("options"));
    schema.add(field);
   }
  }
  if(definition.containsKey("layout")){
   var layout=map(definition.get("layout"));
   only(layout,Set.of("columns"));
   check(layout.get("columns") instanceof Integer c&&(c==1||c==2));
  }
  if(definition.containsKey("strings")){
   var strings=map(definition.get("strings"));
   only(strings,Set.of("en","fr"));
   check(strings.containsKey("en")&&strings.containsKey("fr"));
   for(Object side:strings.values()){
    var entries=map(side);
    check(entries.size()<=200);
    entries.forEach((k,v)->{check(k.matches("[a-zA-Z][a-zA-Z0-9_.]{0,63}"));text(v,500);});
   }
  }
  return new Parsed(definition,schemaVersion,sha256(canonical),sha256(encode.apply(schema)));
 }
 @SuppressWarnings("unchecked")
 private static Map<String,Object> canonical(Map<String,Object> value){
  Map<String,Object> sorted=new TreeMap<>();
  value.forEach((k,v)->sorted.put(k,canonicalValue(v)));
  return sorted;
 }
 @SuppressWarnings("unchecked")
 private static Object canonicalValue(Object v){
  if(v instanceof Map<?,?> m)return canonical((Map<String,Object>)m);
  if(v instanceof List<?> l){var out=new ArrayList<>();l.forEach(x->out.add(canonicalValue(x)));return out;}
  return v;
 }
 private static String sha256(String text){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));}
  catch(NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }
}
