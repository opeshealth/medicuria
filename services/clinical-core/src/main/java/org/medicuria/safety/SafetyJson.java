package org.medicuria.safety;

import java.nio.ByteBuffer;
import java.nio.charset.*;
import java.util.*;

/**
 * Strict, bounded JSON for the safety platform and M07 commands (closed bodies, nested arrays/objects needed for reactions, reconciliation lines and governed
 * configuration). Duplicate keys, trailing data, malformed UTF-8, unknown escapes, fractions/exponents, depth over 6, more than 256 members per container, strings over 400
 * characters and bodies over 16 KiB are refused; only a caller that names its own limits ({@link #parse(byte[],int,int)}) reads a longer body. Values are Map (insertion ordered), List, String, Long, Boolean or null.
 */
public final class SafetyJson {
 private SafetyJson(){}
 public static final int MAX_BYTES=16384;
 private static final int MAX_DEPTH=6,MAX_MEMBERS=256,MAX_STRING=400;

 /** One JSON value and nothing after it. */
 public static Object parse(byte[] raw){return parse(raw,MAX_BYTES,MAX_MEMBERS);}
 /** The same strict reader for the one kind of content that is a long list: the caller names how many bytes, and how many items in one list, it takes. */
 public static Object parse(byte[] raw,int maxBytes,int maxItems){
  if(raw==null||raw.length==0||raw.length>maxBytes)throw new IllegalArgumentException("size");
  String s;
  try{s=StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(raw)).toString();}
  catch(CharacterCodingException e){throw new IllegalArgumentException("utf8");}
  int[] i={0};
  Object v=value(s,i,0,maxItems);ws(s,i);
  if(i[0]!=s.length())throw new IllegalArgumentException("trailing data");
  return v;
 }
 @SuppressWarnings("unchecked")
 public static Map<String,Object> parseObject(byte[] raw){
  Object v=parse(raw);
  if(!(v instanceof Map<?,?>))throw new IllegalArgumentException("object");
  return (Map<String,Object>)v;
 }
 public static Map<String,Object> parseObject(String text){return parseObject(text.getBytes(StandardCharsets.UTF_8));}

 private static void ws(String s,int[] i){while(i[0]<s.length()&&(s.charAt(i[0])==' '||s.charAt(i[0])=='\n'||s.charAt(i[0])=='\r'||s.charAt(i[0])=='\t'))i[0]++;}
 private static char peek(String s,int[] i){if(i[0]>=s.length())throw new IllegalArgumentException("eof");return s.charAt(i[0]);}
 /** One JSON value within the limits above. */
 private static Object value(String s,int[] i,int depth,int maxItems){
  if(depth>MAX_DEPTH)throw new IllegalArgumentException("depth");
  ws(s,i);char c=peek(s,i);
  if(c=='{'){
   i[0]++;Map<String,Object> out=new LinkedHashMap<>();ws(s,i);
   if(peek(s,i)=='}'){i[0]++;return out;}
   while(true){
    ws(s,i);String k=str(s,i);ws(s,i);if(peek(s,i)!=':')throw new IllegalArgumentException("colon");i[0]++;
    Object v=value(s,i,depth+1,maxItems);
    if(out.containsKey(k)||out.size()>=MAX_MEMBERS)throw new IllegalArgumentException("duplicate or too many keys");
    out.put(k,v);ws(s,i);char d=peek(s,i);i[0]++;
    if(d=='}')return out;
    if(d!=',')throw new IllegalArgumentException("separator");
   }
  }
  if(c=='['){
   i[0]++;List<Object> out=new ArrayList<>();ws(s,i);
   if(peek(s,i)==']'){i[0]++;return out;}
   while(true){
    out.add(value(s,i,depth+1,maxItems));if(out.size()>maxItems)throw new IllegalArgumentException("too many items");
    ws(s,i);char d=peek(s,i);i[0]++;
    if(d==']')return out;
    if(d!=',')throw new IllegalArgumentException("separator");
   }
  }
  if(c=='"')return str(s,i);
  if(s.startsWith("true",i[0])){i[0]+=4;return Boolean.TRUE;}
  if(s.startsWith("false",i[0])){i[0]+=5;return Boolean.FALSE;}
  if(s.startsWith("null",i[0])){i[0]+=4;return null;}
  int st=i[0];while(i[0]<s.length()&&(Character.isDigit(s.charAt(i[0]))||s.charAt(i[0])=='-'))i[0]++;
  String n=s.substring(st,i[0]);
  if(!n.matches("-?(0|[1-9][0-9]{0,15})"))throw new IllegalArgumentException("number");
  return Long.parseLong(n);
 }
 /** One JSON string. Only the escapes the clients send are accepted; any other is refused. */
 private static String str(String s,int[] i){
  if(peek(s,i)!='"')throw new IllegalArgumentException("string");i[0]++;
  StringBuilder b=new StringBuilder();
  while(true){
   char c=peek(s,i);i[0]++;
   if(c=='"')return b.toString();
   if(c<0x20)throw new IllegalArgumentException("control");
   if(c=='\\'){
    char e=peek(s,i);i[0]++;
    switch(e){case '"'->b.append('"');case '\\'->b.append('\\');case '/'->b.append('/');case 'n'->b.append('\n');case 't'->b.append('\t');default->throw new IllegalArgumentException("escape");}
   }else b.append(c);
   if(b.length()>MAX_STRING)throw new IllegalArgumentException("long");
  }
 }

 /** A JSON string literal, or null. */
 public static String quote(String s){
  if(s==null)return "null";
  StringBuilder b=new StringBuilder("\"");
  for(int k=0;k<s.length();k++){
   char c=s.charAt(k);
   switch(c){case '"'->b.append("\\\"");case '\\'->b.append("\\\\");case '\n'->b.append("\\n");case '\r'->b.append("\\r");case '\t'->b.append("\\t");
    default->{if(c<0x20)b.append(String.format("\\u%04x",(int)c));else b.append(c);}}
  }
  return b.append('"').toString();
 }
 /** JSON text of a map, list, number, boolean, string or null. Members keep their order. */
 public static String render(Object o){
  if(o==null)return "null";
  if(o instanceof Map<?,?> m){StringBuilder b=new StringBuilder("{");boolean f=true;for(var e:m.entrySet()){if(!f)b.append(',');f=false;b.append(quote(String.valueOf(e.getKey()))).append(':').append(render(e.getValue()));}return b.append('}').toString();}
  if(o instanceof Collection<?> l){StringBuilder b=new StringBuilder("[");boolean f=true;for(var e:l){if(!f)b.append(',');f=false;b.append(render(e));}return b.append(']').toString();}
  if(o instanceof Number||o instanceof Boolean)return o.toString();
  return quote(o.toString());
 }
}
