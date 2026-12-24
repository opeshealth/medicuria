package org.medicuria.production;

import java.nio.ByteBuffer;
import java.nio.charset.*;
import java.util.*;

/** Strict JSON reader for a JWKS document only: UTF-8, duplicate names refused, bounded depth, no trailing bytes. Returns the RSA signing keys it finds. */
final class JwksDocument {
 private final String s;private int i;
 private JwksDocument(String s){this.s=s;}

 record RsaKey(String kid,String modulus,String exponent){}

 /** The RSA signing keys of a key document. Keys of another type or use are skipped; a malformed document is refused as a whole. */
 static List<RsaKey> parse(byte[] raw){
  String text;
  try{text=StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(raw)).toString();}
  catch(CharacterCodingException e){throw new IllegalArgumentException("utf8");}
  var p=new JwksDocument(text);
  Object root=p.value(0);p.ws();
  if(p.i!=text.length()||!(root instanceof Map<?,?> top)||!(top.get("keys") instanceof List<?> keys))throw new IllegalArgumentException("jwks shape");
  List<RsaKey> out=new ArrayList<>();
  for(Object o:keys){
   if(!(o instanceof Map<?,?> k))throw new IllegalArgumentException("jwk shape");
   if(!"RSA".equals(k.get("kty"))||!(k.get("kid") instanceof String kid)||!(k.get("n") instanceof String n)||!(k.get("e") instanceof String e))continue;
   if(k.get("use")!=null&&!"sig".equals(k.get("use")))continue;
   if(k.get("alg")!=null&&!"RS256".equals(k.get("alg")))continue;
   out.add(new RsaKey(kid,n,e));
  }
  return out;
 }

 private void ws(){while(i<s.length()&&" \t\r\n".indexOf(s.charAt(i))>=0)i++;}
 /** One JSON value. Numbers stay text, because no number of this document is used. */
 private Object value(int depth){
  if(depth>4)throw new IllegalArgumentException("depth");
  ws();
  if(i>=s.length())throw new IllegalArgumentException("eof");
  char c=s.charAt(i);
  if(c=='{'){
   i++;Map<String,Object> m=new LinkedHashMap<>();ws();
   if(peek('}'))return m;
   while(true){
    ws();if(i>=s.length()||s.charAt(i)!='"')throw new IllegalArgumentException("name");
    String k=string();ws();expect(':');
    if(m.containsKey(k))throw new IllegalArgumentException("duplicate");
    m.put(k,value(depth+1));ws();
    if(peek('}'))return m;
    expect(',');
   }
  }
  if(c=='['){
   i++;List<Object> l=new ArrayList<>();ws();
   if(peek(']'))return l;
   while(true){
    l.add(value(depth+1));ws();
    if(peek(']'))return l;
    expect(',');
   }
  }
  if(c=='"')return string();
  int start=i;
  while(i<s.length()&&",]} \t\r\n".indexOf(s.charAt(i))<0)i++;
  String word=s.substring(start,i);
  if(word.equals("true"))return Boolean.TRUE;
  if(word.equals("false"))return Boolean.FALSE;
  if(word.equals("null"))return null;
  if(word.matches("-?(0|[1-9][0-9]{0,18})(\\.[0-9]+)?([eE][+-]?[0-9]+)?"))return word;
  throw new IllegalArgumentException("token");
 }
 private boolean peek(char c){if(i<s.length()&&s.charAt(i)==c){i++;return true;}return false;}
 private void expect(char c){if(!peek(c))throw new IllegalArgumentException("expected "+c);}
 /** One JSON string, with every standard escape. */
 private String string(){
  i++;var b=new StringBuilder();
  while(true){
   if(i>=s.length())throw new IllegalArgumentException("string");
   char c=s.charAt(i++);
   if(c=='"')return b.toString();
   if(c<0x20)throw new IllegalArgumentException("control");
   if(c!='\\'){b.append(c);continue;}
   if(i>=s.length())throw new IllegalArgumentException("escape");
   char e=s.charAt(i++);
   switch(e){
    case '"','\\','/'->b.append(e);
    case 'b'->b.append('\b');
    case 'f'->b.append('\f');
    case 'n'->b.append('\n');
    case 'r'->b.append('\r');
    case 't'->b.append('\t');
    case 'u'->{if(i+4>s.length())throw new IllegalArgumentException("escape");b.append((char)Integer.parseInt(s.substring(i,i+4),16));i+=4;}
    default->throw new IllegalArgumentException("escape");
   }
  }
 }
}
