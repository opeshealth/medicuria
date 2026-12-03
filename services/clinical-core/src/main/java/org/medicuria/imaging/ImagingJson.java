package org.medicuria.imaging;

import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.*;

/**
 * Strict, bounded JSON for the M12 adapter (the platform's flat parser limits strings to 400 characters and has no nesting, which report text and
 * governed configuration need). Objects with unique keys, arrays, strings, integers, booleans, null; depth, size, key and element counts are bounded; anything else is refused.
 */
final class ImagingJson {
 private ImagingJson(){}
 static final int MAX_DEPTH=4,MAX_KEYS=64,MAX_ITEMS=64,MAX_STRING=20000;
 private final static class P {String s;int i,maxDepth=MAX_DEPTH;}

 static Map<String,Object> parseObject(byte[] raw){
  Object v=document(raw,MAX_DEPTH);
  if(!(v instanceof Map<?,?>))throw new IllegalArgumentException("object");
  @SuppressWarnings("unchecked") Map<String,Object> m=(Map<String,Object>)v;
  return m;
 }
 /** A DICOM JSON Model response (PS3.18 Annex F): an array of datasets. Person names nest deeper than any M12 request body. */
 static List<?> parseDicomArray(byte[] raw){
  if(!(document(raw,8) instanceof List<?> l))throw new IllegalArgumentException("array");
  return l;
 }
 private static Object document(byte[] raw,int maxDepth){
  String s;
  try{s=StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(raw)).toString();}
  catch(CharacterCodingException e){throw new IllegalArgumentException("utf8");}
  P p=new P();p.s=s;p.maxDepth=maxDepth;
  ws(p);
  Object v=value(p,0);
  ws(p);
  if(p.i!=s.length())throw new IllegalArgumentException("trailing");
  return v;
 }
 /** Re-reads a value this class rendered earlier (jsonb read-back). */
 static Object parseValue(String text){
  P p=new P();p.s=text;ws(p);Object v=value(p,0);ws(p);
  if(p.i!=text.length())throw new IllegalArgumentException("trailing");
  return v;
 }
 private static void ws(P p){while(p.i<p.s.length()&&" \n\r\t".indexOf(p.s.charAt(p.i))>=0)p.i++;}
 private static char peek(P p){if(p.i>=p.s.length())throw new IllegalArgumentException("eof");return p.s.charAt(p.i);}
 private static Object value(P p,int depth){
  if(depth>p.maxDepth)throw new IllegalArgumentException("depth");
  char c=peek(p);
  if(c=='{'){
   p.i++;Map<String,Object> out=new LinkedHashMap<>();ws(p);
   if(peek(p)=='}'){p.i++;return out;}
   while(true){
    ws(p);String k=string(p);ws(p);
    if(p.i>=p.s.length()||p.s.charAt(p.i++)!=':')throw new IllegalArgumentException("colon");
    ws(p);Object v=value(p,depth+1);
    if(out.containsKey(k)||out.size()>=MAX_KEYS)throw new IllegalArgumentException("keys");
    out.put(k,v);ws(p);
    if(p.i>=p.s.length())throw new IllegalArgumentException("eof");
    char d=p.s.charAt(p.i++);
    if(d=='}')return out;
    if(d!=',')throw new IllegalArgumentException("separator");
   }
  }
  if(c=='['){
   p.i++;List<Object> out=new ArrayList<>();ws(p);
   if(peek(p)==']'){p.i++;return out;}
   while(true){
    ws(p);if(out.size()>=MAX_ITEMS)throw new IllegalArgumentException("items");
    out.add(value(p,depth+1));ws(p);
    if(p.i>=p.s.length())throw new IllegalArgumentException("eof");
    char d=p.s.charAt(p.i++);
    if(d==']')return out;
    if(d!=',')throw new IllegalArgumentException("separator");
   }
  }
  if(c=='"')return string(p);
  if(p.s.startsWith("true",p.i)){p.i+=4;return Boolean.TRUE;}
  if(p.s.startsWith("false",p.i)){p.i+=5;return Boolean.FALSE;}
  if(p.s.startsWith("null",p.i)){p.i+=4;return null;}
  int st=p.i;
  while(p.i<p.s.length()&&(Character.isDigit(p.s.charAt(p.i))||p.s.charAt(p.i)=='-'))p.i++;
  String n=p.s.substring(st,p.i);
  if(!n.matches("-?(0|[1-9][0-9]{0,15})"))throw new IllegalArgumentException("number");
  return Long.parseLong(n);
 }
 private static String string(P p){
  if(p.i>=p.s.length()||p.s.charAt(p.i++)!='"')throw new IllegalArgumentException("string");
  StringBuilder b=new StringBuilder();
  while(true){
   if(p.i>=p.s.length())throw new IllegalArgumentException("eof");
   char c=p.s.charAt(p.i++);
   if(c=='"')return b.toString();
   if(c<0x20)throw new IllegalArgumentException("control");
   if(c=='\\'){
    if(p.i>=p.s.length())throw new IllegalArgumentException("eof");
    char e=p.s.charAt(p.i++);
    switch(e){
     case '"'->b.append('"');case '\\'->b.append('\\');case '/'->b.append('/');case 'n'->b.append('\n');case 't'->b.append('\t');case 'r'->b.append('\r');
     case 'u'->{
      if(p.i+4>p.s.length())throw new IllegalArgumentException("escape");
      String h=p.s.substring(p.i,p.i+4);if(!h.matches("[0-9a-fA-F]{4}"))throw new IllegalArgumentException("escape");
      b.append((char)Integer.parseInt(h,16));p.i+=4;}
     default->throw new IllegalArgumentException("escape");
    }
   }else b.append(c);
   if(b.length()>MAX_STRING)throw new IllegalArgumentException("long");
  }
 }

 static String quote(String s){
  if(s==null)return "null";
  StringBuilder b=new StringBuilder("\"");
  for(int k=0;k<s.length();k++){
   char c=s.charAt(k);
   switch(c){
    case '"'->b.append("\\\"");case '\\'->b.append("\\\\");case '\n'->b.append("\\n");case '\r'->b.append("\\r");case '\t'->b.append("\\t");
    default->{if(c<0x20)b.append(String.format("\\u%04x",(int)c));else b.append(c);}
   }
  }
  return b.append('"').toString();
 }
 static String render(Object o){
  if(o==null)return "null";
  if(o instanceof Map<?,?> m){
   StringBuilder b=new StringBuilder("{");boolean first=true;
   for(var e:m.entrySet()){if(!first)b.append(',');first=false;b.append(quote(String.valueOf(e.getKey()))).append(':').append(render(e.getValue()));}
   return b.append('}').toString();
  }
  if(o instanceof List<?> l){
   StringBuilder b=new StringBuilder("[");boolean first=true;
   for(var e:l){if(!first)b.append(',');first=false;b.append(render(e));}
   return b.append(']').toString();
  }
  if(o instanceof Number||o instanceof Boolean)return o.toString();
  return quote(o.toString());
 }
}
