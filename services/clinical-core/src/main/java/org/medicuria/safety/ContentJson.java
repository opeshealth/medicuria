package org.medicuria.safety;

import java.math.BigDecimal;
import java.nio.ByteBuffer;
import java.nio.charset.*;
import java.util.*;

/** Strict JSON reader for peer service responses. Numbers are exact decimals. {@link #canonical} reproduces the M30 canonical form, so a definition hash can be checked here. */
public final class ContentJson {
 private static final int MAX_DEPTH=32;
 private final String s;private int i;
 private ContentJson(String s){this.s=s;}
 private static IllegalArgumentException bad(){return new IllegalArgumentException("json");}

 /** One JSON value and nothing after it. Text that is not valid UTF-8 is refused. */
 public static Object parse(byte[] raw){
  try{
   var p=new ContentJson(StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(raw)).toString());
   Object v=p.value(0);p.ws();
   if(p.i!=p.s.length())throw bad();
   return v;
  }catch(CharacterCodingException e){throw bad();}
 }
 @SuppressWarnings("unchecked") public static Map<String,Object> object(Object v){if(!(v instanceof Map<?,?>))throw bad();return (Map<String,Object>)v;}
 public static List<Map<String,Object>> objects(Object v){
  if(!(v instanceof List<?> l))throw bad();
  List<Map<String,Object>> out=new ArrayList<>();for(Object o:l)out.add(object(o));return out;
 }
 private void ws(){while(i<s.length()&&" \n\r\t".indexOf(s.charAt(i))>=0)i++;}
 private char next(){if(i>=s.length())throw bad();return s.charAt(i++);}
 /** One JSON value. Repeated names and too much depth are refused. */
 private Object value(int depth){
  if(depth>MAX_DEPTH)throw bad();
  ws();char c=next();
  if(c=='{'){
   Map<String,Object> out=new LinkedHashMap<>();ws();
   if(i<s.length()&&s.charAt(i)=='}'){i++;return out;}
   while(true){
    ws();if(next()!='"')throw bad();
    String k=string();ws();if(next()!=':')throw bad();
    Object v=value(depth+1);
    if(out.containsKey(k))throw bad();
    out.put(k,v);ws();char d=next();
    if(d=='}')return out;
    if(d!=',')throw bad();
   }
  }
  if(c=='['){
   List<Object> out=new ArrayList<>();ws();
   if(i<s.length()&&s.charAt(i)==']'){i++;return out;}
   while(true){out.add(value(depth+1));ws();char d=next();if(d==']')return out;if(d!=',')throw bad();}
  }
  if(c=='"')return string();
  i--;
  if(s.startsWith("true",i)){i+=4;return true;}
  if(s.startsWith("false",i)){i+=5;return false;}
  if(s.startsWith("null",i)){i+=4;return null;}
  int st=i;while(i<s.length()&&"0123456789+-.eE".indexOf(s.charAt(i))>=0)i++;
  String n=s.substring(st,i);
  if(n.length()>64||!n.matches("-?(0|[1-9][0-9]*)(\\.[0-9]+)?([eE][+-]?[0-9]{1,2})?"))throw bad();
  return new BigDecimal(n);
 }
 /** One JSON string, with every standard escape. */
 private String string(){
  StringBuilder b=new StringBuilder();
  while(true){
   char c=next();
   if(c=='"')return b.toString();
   if(c<0x20)throw bad();
   if(c!='\\'){b.append(c);continue;}
   char e=next();
   switch(e){
    case '"','\\','/'->b.append(e);
    case 'b'->b.append('\b');case 'f'->b.append('\f');case 'n'->b.append('\n');case 'r'->b.append('\r');case 't'->b.append('\t');
    case 'u'->{if(i+4>s.length()||!s.substring(i,i+4).matches("[0-9a-fA-F]{4}"))throw bad();b.append((char)Integer.parseInt(s.substring(i,i+4),16));i+=4;}
    default->throw bad();
   }
  }
 }
 private static String quote(String v){
  StringBuilder b=new StringBuilder("\"");
  for(char c:v.toCharArray())switch(c){
   case '"'->b.append("\\\"");case '\\'->b.append("\\\\");case '\b'->b.append("\\b");case '\f'->b.append("\\f");case '\n'->b.append("\\n");case '\r'->b.append("\\r");case '\t'->b.append("\\t");
   default->{if(c<0x20)b.append(String.format("\\u%04X",(int)c));else b.append(c);}
  }
  return b.append('"').toString();
 }
 /** M30 PackageService canonical JSON: sorted keys, plain decimals without trailing zeros. */
 public static String canonical(Object o){
  if(o instanceof Map<?,?> m){
   StringBuilder b=new StringBuilder("{");
   for(Object k:new TreeSet<>(m.keySet().stream().map(String::valueOf).toList())){if(b.length()>1)b.append(',');b.append(quote((String)k)).append(':').append(canonical(m.get(k)));}
   return b.append('}').toString();
  }
  if(o instanceof List<?> l){StringBuilder b=new StringBuilder("[");for(Object v:l){if(b.length()>1)b.append(',');b.append(canonical(v));}return b.append(']').toString();}
  if(o instanceof Number n)return new BigDecimal(n.toString()).stripTrailingZeros().toPlainString();
  return o instanceof String t?quote(t):String.valueOf(o);
 }
}
