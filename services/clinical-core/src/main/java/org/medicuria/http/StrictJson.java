package org.medicuria.http;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Reads the body of a clinical command: one flat JSON object, no double names, valid UTF-8. The clinical handlers share it. Malformed or cut-off input
 * throws a RuntimeException of more than one kind, so a caller catches RuntimeException and answers 400.
 */
public final class StrictJson {
 private StrictJson(){}
 /** Strict flat JSON object: unique keys, string/integer/boolean/null values, bounded. Anything else is refused. */
 public static Map<String,Object> parse(byte[] raw){return parse(raw,16,400);}
 /** The same strict object with the caller's own bounds: at most maxKeys fields and maxText characters in one string (settings forms with long lists). */
 public static Map<String,Object> parse(byte[] raw,int maxKeys,int maxText){return parse(raw,maxKeys,maxText,Set.of());}
 private static final int NESTED_TEXT=1000;
 /** The same strict object in which only the fields named in {@code objects} may hold one flat object of their own (never deeper), its strings at most 1000 characters. */
 public static Map<String,Object> parse(byte[] raw,int maxKeys,int maxText,Set<String> objects){return parse(raw,maxKeys,maxText,objects,Set.of());}
 private static final int LIST_ITEMS=100;
 /** The same strict object in which only the fields named in {@code lists} may hold a list of strings (never deeper, at most 100). */
 public static Map<String,Object> parse(byte[] raw,int maxKeys,int maxText,Set<String> objects,Set<String> lists){
  String s;
  try{s=StandardCharsets.UTF_8.newDecoder().onMalformedInput(java.nio.charset.CodingErrorAction.REPORT).onUnmappableCharacter(java.nio.charset.CodingErrorAction.REPORT).decode(java.nio.ByteBuffer.wrap(raw)).toString();}
  catch(java.nio.charset.CharacterCodingException e){throw new IllegalArgumentException("utf8");}
  int[] i={0};
  Map<String,Object> out=object(s,i,maxKeys,maxText,objects,lists);
  ws(s,i);if(i[0]!=s.length())throw new IllegalArgumentException("trailing data");
  return out;
 }
 private static Map<String,Object> object(String s,int[] i,int maxKeys,int maxText,Set<String> objects,Set<String> lists){
  ws(s,i);if(i[0]>=s.length()||s.charAt(i[0])!='{')throw new IllegalArgumentException("object");i[0]++;
  Map<String,Object> out=new LinkedHashMap<>();ws(s,i);
  if(s.charAt(i[0])=='}'){i[0]++;}
  else while(true){
   ws(s,i);String k=str(s,i,maxText);ws(s,i);if(s.charAt(i[0]++)!=':')throw new IllegalArgumentException("colon");ws(s,i);
   Object v;char c=s.charAt(i[0]);
   if(c=='"')v=str(s,i,maxText);
   else if(c=='{'&&objects.contains(k))v=object(s,i,maxKeys,NESTED_TEXT,Set.of(),Set.of());
   else if(c=='['&&lists.contains(k))v=strings(s,i,maxText);
   else if(s.startsWith("true",i[0])){v=Boolean.TRUE;i[0]+=4;}
   else if(s.startsWith("false",i[0])){v=Boolean.FALSE;i[0]+=5;}
   else if(s.startsWith("null",i[0])){v=null;i[0]+=4;}
   else{int st=i[0];while(i[0]<s.length()&&(Character.isDigit(s.charAt(i[0]))||s.charAt(i[0])=='-'))i[0]++;String n=s.substring(st,i[0]);
    if(!n.matches("-?(0|[1-9][0-9]{0,15})"))throw new IllegalArgumentException("number");v=Long.parseLong(n);}
   if(out.containsKey(k)||out.size()>=maxKeys)throw new IllegalArgumentException("duplicate or too many keys");
   out.put(k,v);ws(s,i);char d=s.charAt(i[0]++);if(d=='}')break;if(d!=',')throw new IllegalArgumentException("separator");
  }
  return out;
 }
 private static List<String> strings(String s,int[] i,int maxText){
  List<String> out=new ArrayList<>();i[0]++;ws(s,i);
  if(s.charAt(i[0])==']'){i[0]++;return out;}
  while(true){
   ws(s,i);if(out.size()>=LIST_ITEMS)throw new IllegalArgumentException("too many items");out.add(str(s,i,maxText));ws(s,i);
   char d=s.charAt(i[0]++);if(d==']')return out;if(d!=',')throw new IllegalArgumentException("separator");
  }
 }
 private static void ws(String s,int[] i){while(i[0]<s.length()&&(s.charAt(i[0])==' '||s.charAt(i[0])=='\n'||s.charAt(i[0])=='\r'||s.charAt(i[0])=='\t'))i[0]++;}
 private static String str(String s,int[] i,int maxText){
  if(s.charAt(i[0]++)!='"')throw new IllegalArgumentException("string");StringBuilder b=new StringBuilder();
  while(true){
   char c=s.charAt(i[0]++);
   if(c=='"')return b.toString();
   if(c<0x20)throw new IllegalArgumentException("control");
   if(c=='\\'){char e=s.charAt(i[0]++);switch(e){case '"'->b.append('"');case '\\'->b.append('\\');case '/'->b.append('/');case 'n'->b.append('\n');case 't'->b.append('\t');
    default->throw new IllegalArgumentException("escape");}}
   else b.append(c);
   if(b.length()>maxText)throw new IllegalArgumentException("long");
  }
 }
}
