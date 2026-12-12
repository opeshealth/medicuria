package org.medicuria.charts;

import java.math.BigDecimal;
import java.nio.ByteBuffer;
import java.nio.charset.*;
import java.util.*;

/**
 * Strict, flat, bounded JSON for the chart bodies: one object of unique keys whose values are strings, integers (Long), decimals with at
 * most three fraction digits (BigDecimal), booleans or null. No nesting, no exponent, no NaN. Anything else is an IllegalArgumentException.
 */
public final class ChartsJson {
 private ChartsJson(){}
 static final int MAX_BYTES=8192,MAX_KEYS=32,MAX_STRING=600;

 public static Map<String,Object> parseObject(byte[] raw){
  if(raw==null||raw.length==0||raw.length>MAX_BYTES)throw new IllegalArgumentException("size");
  String s;
  try{s=StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(raw)).toString();}
  catch(CharacterCodingException e){throw new IllegalArgumentException("utf8");}
  int[] i={0};
  ws(s,i);if(at(s,i)!='{')throw new IllegalArgumentException("object");i[0]++;
  Map<String,Object> out=new LinkedHashMap<>();ws(s,i);
  if(at(s,i)=='}')i[0]++;
  else while(true){
   ws(s,i);String k=str(s,i);ws(s,i);if(at(s,i)!=':')throw new IllegalArgumentException("colon");i[0]++;ws(s,i);
   Object v;char c=at(s,i);
   if(c=='"')v=str(s,i);
   else if(s.startsWith("true",i[0])){v=Boolean.TRUE;i[0]+=4;}
   else if(s.startsWith("false",i[0])){v=Boolean.FALSE;i[0]+=5;}
   else if(s.startsWith("null",i[0])){v=null;i[0]+=4;}
   else{
    int st=i[0];while(i[0]<s.length()&&(Character.isDigit(s.charAt(i[0]))||s.charAt(i[0])=='-'||s.charAt(i[0])=='.'))i[0]++;
    String n=s.substring(st,i[0]);
    if(n.matches("-?(0|[1-9][0-9]{0,15})"))v=Long.parseLong(n);
    else if(n.matches("-?(0|[1-9][0-9]{0,8})\\.[0-9]{1,3}"))v=new BigDecimal(n);
    else throw new IllegalArgumentException("number");
   }
   if(out.containsKey(k)||out.size()>=MAX_KEYS)throw new IllegalArgumentException("keys");
   out.put(k,v);ws(s,i);char d=at(s,i);i[0]++;if(d=='}')break;if(d!=',')throw new IllegalArgumentException("separator");
  }
  ws(s,i);if(i[0]!=s.length())throw new IllegalArgumentException("trailing");
  return out;
 }
 private static char at(String s,int[] i){if(i[0]>=s.length())throw new IllegalArgumentException("eof");return s.charAt(i[0]);}
 private static void ws(String s,int[] i){while(i[0]<s.length()){char c=s.charAt(i[0]);if(c==' '||c=='\n'||c=='\r'||c=='\t')i[0]++;else break;}}
 private static String str(String s,int[] i){
  if(at(s,i)!='"')throw new IllegalArgumentException("string");i[0]++;StringBuilder b=new StringBuilder();
  while(true){
   char c=at(s,i);i[0]++;
   if(c=='"')return b.toString();
   if(c<0x20)throw new IllegalArgumentException("control");
   if(c=='\\'){
    char e=at(s,i);i[0]++;
    switch(e){
     case '"'->b.append('"');case '\\'->b.append('\\');case '/'->b.append('/');case 'n'->b.append('\n');case 't'->b.append('\t');
     case 'u'->{if(i[0]+4>s.length())throw new IllegalArgumentException("escape");
      try{b.append((char)Integer.parseInt(s.substring(i[0],i[0]+4),16));}catch(NumberFormatException ex){throw new IllegalArgumentException("escape");}i[0]+=4;}
     default->throw new IllegalArgumentException("escape");
    }
   }else b.append(c);
   if(b.length()>MAX_STRING)throw new IllegalArgumentException("long");
  }
 }
 static String quote(String s){
  if(s==null)return "null";StringBuilder b=new StringBuilder("\"");
  for(int k=0;k<s.length();k++){char c=s.charAt(k);switch(c){case '"'->b.append("\\\"");case '\\'->b.append("\\\\");case '\n'->b.append("\\n");case '\r'->b.append("\\r");case '\t'->b.append("\\t");
   default->{if(c<0x20)b.append(String.format("\\u%04x",(int)c));else b.append(c);}}}
  return b.append('"').toString();
 }
 /** Insertion-ordered rendering; decimals are written in plain notation. */
 public static String render(Object o){
  if(o==null)return "null";
  if(o instanceof Map<?,?> m){StringBuilder b=new StringBuilder("{");boolean f=true;for(var e:m.entrySet()){if(!f)b.append(',');f=false;b.append(quote(String.valueOf(e.getKey()))).append(':').append(render(e.getValue()));}return b.append('}').toString();}
  if(o instanceof List<?> l){StringBuilder b=new StringBuilder("[");boolean f=true;for(var e:l){if(!f)b.append(',');f=false;b.append(render(e));}return b.append(']').toString();}
  if(o instanceof BigDecimal d)return d.stripTrailingZeros().toPlainString();
  if(o instanceof Number||o instanceof Boolean)return o.toString();
  return quote(o.toString());
 }
}
