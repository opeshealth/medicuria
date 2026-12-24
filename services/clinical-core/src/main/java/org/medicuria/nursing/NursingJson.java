package org.medicuria.nursing;

import java.nio.ByteBuffer;
import java.nio.charset.*;
import java.util.*;

/**
 * Strict, bounded JSON for M10 bodies (nested objects/arrays are needed for the FHIR CarePlan shape; the platform flat parser cannot carry them).
 * Unique keys, string / integer / boolean / null / array / object only, hard limits on size, depth, node count and string length. Anything else
 * is an IllegalArgumentException. {@link #canonical} renders with sorted keys so a content digest is stable.
 */
public final class NursingJson {
 private NursingJson(){}
 static final int MAX_BYTES=32768,MAX_DEPTH=6,MAX_NODES=700,MAX_KEYS=24,MAX_STRING=1200;
 private static final class P{final String s;final int maxNodes;final int maxKeys;final boolean decimals;int i;int nodes;P(String s,int maxNodes,int maxKeys,boolean decimals){this.s=s;this.maxNodes=maxNodes;this.maxKeys=maxKeys;this.decimals=decimals;}}
 public static Object parse(byte[] raw){
  return parse(raw,MAX_BYTES,MAX_NODES);
 }
 /** Roster snapshots have larger bounds than user-submitted clinical forms. */
 static Object parse(byte[] raw,int maxBytes,int maxNodes){return parse(raw,maxBytes,maxNodes,MAX_KEYS,false);}
 /** V507 ward round: bodies that carry measured values (decimals such as a wound length in cm) and the hospital's ward-round settings (more keys per object). */
 static final int RICH_NODES=4000,RICH_KEYS=100;
 @SuppressWarnings("unchecked") static Map<String,Object> parseRichObject(byte[] raw){
  Object o=parse(raw,MAX_BYTES,RICH_NODES,RICH_KEYS,true);if(!(o instanceof Map<?,?>))throw new IllegalArgumentException("object");return (Map<String,Object>)o;
 }
 /** Integers are Long; with decimals allowed, a fraction (no exponent, at most 6 places) is a BigDecimal. */
 static Object parse(byte[] raw,int maxBytes,int maxNodes,int maxKeys,boolean decimals){
  if(raw==null||raw.length==0||raw.length>maxBytes)throw new IllegalArgumentException("size");
  String s;
  try{s=StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(raw)).toString();}
  catch(CharacterCodingException e){throw new IllegalArgumentException("utf8");}
  P p=new P(s,maxNodes,maxKeys,decimals);ws(p);Object v=value(p,0);ws(p);
  if(p.i!=s.length())throw new IllegalArgumentException("trailing");
  return v;
 }
 @SuppressWarnings("unchecked") public static Map<String,Object> parseObject(byte[] raw){
  Object o=parse(raw);if(!(o instanceof Map<?,?>))throw new IllegalArgumentException("object");return (Map<String,Object>)o;
 }
 private static void ws(P p){while(p.i<p.s.length()){char c=p.s.charAt(p.i);if(c==' '||c=='\n'||c=='\r'||c=='\t')p.i++;else break;}}
 private static char peek(P p){if(p.i>=p.s.length())throw new IllegalArgumentException("eof");return p.s.charAt(p.i);}
 /** One JSON value. Depth and number of values are limited, so a hostile body cannot use up memory. */
 private static Object value(P p,int depth){
  if(depth>MAX_DEPTH||++p.nodes>p.maxNodes)throw new IllegalArgumentException("limits");
  char c=peek(p);
  if(c=='"')return str(p);
  if(c=='{'){
   p.i++;Map<String,Object> m=new LinkedHashMap<>();ws(p);
   if(peek(p)=='}'){p.i++;return m;}
   while(true){
    ws(p);String k=str(p);ws(p);if(peek(p)!=':')throw new IllegalArgumentException("colon");p.i++;ws(p);
    if(m.containsKey(k)||m.size()>=p.maxKeys)throw new IllegalArgumentException("keys");
    m.put(k,value(p,depth+1));ws(p);
    char d=peek(p);p.i++;if(d=='}')return m;if(d!=',')throw new IllegalArgumentException("separator");
   }
  }
  if(c=='['){
   p.i++;List<Object> l=new ArrayList<>();ws(p);
   if(peek(p)==']'){p.i++;return l;}
   while(true){
    ws(p);l.add(value(p,depth+1));ws(p);
    char d=peek(p);p.i++;if(d==']')return l;if(d!=',')throw new IllegalArgumentException("separator");
   }
  }
  if(p.s.startsWith("true",p.i)){p.i+=4;return Boolean.TRUE;}
  if(p.s.startsWith("false",p.i)){p.i+=5;return Boolean.FALSE;}
  if(p.s.startsWith("null",p.i)){p.i+=4;return null;}
  int st=p.i;while(p.i<p.s.length()&&(Character.isDigit(p.s.charAt(p.i))||p.s.charAt(p.i)=='-'||(p.decimals&&p.s.charAt(p.i)=='.')))p.i++;
  String n=p.s.substring(st,p.i);
  if(p.decimals&&n.indexOf('.')>=0){
   if(!n.matches("-?(0|[1-9][0-9]{0,15})\\.[0-9]{1,6}"))throw new IllegalArgumentException("number");
   return new java.math.BigDecimal(n);
  }
  if(!n.matches("-?(0|[1-9][0-9]{0,15})"))throw new IllegalArgumentException("number");
  return Long.parseLong(n);
 }
 /** One JSON string. Unknown escapes and control characters are refused. */
 private static String str(P p){
  if(peek(p)!='"')throw new IllegalArgumentException("string");p.i++;StringBuilder b=new StringBuilder();
  while(true){
   char c=peek(p);p.i++;
   if(c=='"')return b.toString();
   if(c<0x20)throw new IllegalArgumentException("control");
   if(c=='\\'){
    char e=peek(p);p.i++;
    switch(e){
     case '"'->b.append('"');case '\\'->b.append('\\');case '/'->b.append('/');case 'n'->b.append('\n');case 't'->b.append('\t');case 'r'->b.append('\r');
     case 'u'->{if(p.i+4>p.s.length())throw new IllegalArgumentException("escape");
      try{b.append((char)Integer.parseInt(p.s.substring(p.i,p.i+4),16));}catch(NumberFormatException ex){throw new IllegalArgumentException("escape");}p.i+=4;}
     default->throw new IllegalArgumentException("escape");
    }
   }else b.append(c);
   if(b.length()>MAX_STRING)throw new IllegalArgumentException("long");
  }
 }
 /** A JSON string literal, or null. */
 public static String quote(String s){
  if(s==null)return "null";StringBuilder b=new StringBuilder("\"");
  for(int k=0;k<s.length();k++){char c=s.charAt(k);switch(c){case '"'->b.append("\\\"");case '\\'->b.append("\\\\");case '\n'->b.append("\\n");case '\r'->b.append("\\r");case '\t'->b.append("\\t");
   default->{if(c<0x20)b.append(String.format("\\u%04x",(int)c));else b.append(c);}}}
  return b.append('"').toString();
 }
 /** Compact rendering with keys sorted (stable for digests). */
 public static String canonical(Object o){
  if(o==null)return "null";
  if(o instanceof Map<?,?> m){
   StringBuilder b=new StringBuilder("{");boolean f=true;
   for(String k:new TreeSet<>(m.keySet().stream().map(String::valueOf).toList())){if(!f)b.append(',');f=false;b.append(quote(k)).append(':').append(canonical(m.get(k)));}
   return b.append('}').toString();
  }
  if(o instanceof List<?> l){StringBuilder b=new StringBuilder("[");boolean f=true;for(Object e:l){if(!f)b.append(',');f=false;b.append(canonical(e));}return b.append(']').toString();}
  if(o instanceof Number||o instanceof Boolean)return o.toString();
  return quote(o.toString());
 }
 /** Response rendering that keeps insertion order. */
 public static String render(Object o){
  if(o==null)return "null";
  if(o instanceof Map<?,?> m){StringBuilder b=new StringBuilder("{");boolean f=true;for(var e:m.entrySet()){if(!f)b.append(',');f=false;b.append(quote(String.valueOf(e.getKey()))).append(':').append(render(e.getValue()));}return b.append('}').toString();}
  if(o instanceof List<?> l){StringBuilder b=new StringBuilder("[");boolean f=true;for(var e:l){if(!f)b.append(',');f=false;b.append(render(e));}return b.append(']').toString();}
  if(o instanceof Number||o instanceof Boolean)return o.toString();
  return quote(o.toString());
 }
 /** SHA-256 as lower-case hex. */
 public static String sha256(String s){
  try{
   var d=java.security.MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8));
   StringBuilder b=new StringBuilder();for(byte x:d)b.append(String.format("%02x",x));return b.toString();
  }catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }
}
