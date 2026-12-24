package org.medicuria.specialty.install;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.*;

/** Bounded JSON reader for the isolated M17 compiler candidate. Rejects ambiguous input.
 * No serialization, dynamic type binding, executable expressions or external resolution. */
final class StrictJson {
 static final int MAX_DEPTH=20,MAX_NODES=16384,MAX_STRING=8192;
 private final String input; private int pos,nodes;
 private StrictJson(String input){this.input=input;}
 static Object parse(byte[] bytes,int maxBytes){
  if(bytes==null||bytes.length==0||bytes.length>maxBytes)throw PackageInstaller.reject("typed_json_size");
  StrictJson p=new StrictJson(PackageInstaller.utf8(bytes));Object v=p.value(0);p.ws();if(p.pos!=p.input.length())throw p.bad();return v;
 }
 private PackageInstaller.Refused bad(){return PackageInstaller.reject("typed_json_invalid");}
 private void ws(){while(pos<input.length()&&" \t\r\n".indexOf(input.charAt(pos))>=0)pos++;}
 private boolean eat(char c){ws();if(pos<input.length()&&input.charAt(pos)==c){pos++;return true;}return false;}
 private void need(char c){if(!eat(c))throw bad();}
 /** Reads one value. Depth and size are limited, a repeated key is refused, and decimals keep exactly the digits written. */
 private Object value(int depth){
  ws();if(depth>MAX_DEPTH||++nodes>MAX_NODES||pos>=input.length())throw bad();char c=input.charAt(pos);
  if(c=='{'){
   pos++;Map<String,Object> out=new LinkedHashMap<>();if(eat('}'))return Collections.unmodifiableMap(out);
   do{ws();if(pos>=input.length()||input.charAt(pos)!='"')throw bad();String key=string();if(out.containsKey(key))throw PackageInstaller.reject("typed_json_duplicate_key");need(':');out.put(key,value(depth+1));}while(eat(','));need('}');return Collections.unmodifiableMap(out);
  }
  if(c=='['){pos++;List<Object> out=new ArrayList<>();if(eat(']'))return Collections.unmodifiableList(out);do{out.add(value(depth+1));}while(eat(','));need(']');return Collections.unmodifiableList(out);}
  if(c=='"')return string();if(c=='t'){literal("true");return true;}if(c=='f'){literal("false");return false;}if(c=='n'){literal("null");return null;}
  int start=pos;if(c=='-')pos++;if(pos>=input.length())throw bad();if(input.charAt(pos)=='0')pos++;else{if(input.charAt(pos)<'1'||input.charAt(pos)>'9')throw bad();digits();}
  if(pos<input.length()&&input.charAt(pos)=='.'){pos++;int old=pos;digits();if(old==pos)throw bad();}
  // Clinical decimals deliberately have no exponent notation or implicit rounding.
  if(pos-start>64)throw bad();try{return new BigDecimal(input.substring(start,pos));}catch(NumberFormatException e){throw bad();}
 }
 private void digits(){while(pos<input.length()&&input.charAt(pos)>='0'&&input.charAt(pos)<='9'){if(++pos>input.length())throw bad();}}
 private void literal(String s){if(!input.startsWith(s,pos))throw bad();pos+=s.length();}
 /** Reads one text, with its escapes. A broken character pair or a control character is refused. */
 private String string(){
  if(input.charAt(pos++)!='"')throw bad();StringBuilder out=new StringBuilder();
  while(pos<input.length()){
   char c=input.charAt(pos++);if(c=='"'){
    for(int i=0;i<out.length();i++){char x=out.charAt(i);if(Character.isHighSurrogate(x)){if(++i>=out.length()||!Character.isLowSurrogate(out.charAt(i)))throw bad();}else if(Character.isLowSurrogate(x))throw bad();}
    return out.toString();
   }
   if(c<32)throw bad();if(c=='\\'){
    if(pos>=input.length())throw bad();char e=input.charAt(pos++);c=switch(e){case '"','\\','/'->e;case 'b'->'\b';case 'f'->'\f';case 'n'->'\n';case 'r'->'\r';case 't'->'\t';case 'u'->unicode();default->throw bad();};
   }
   if(out.length()>=MAX_STRING)throw bad();out.append(c);
  }
  throw bad();
 }
 private char unicode(){if(pos+4>input.length())throw bad();int n=0;for(int i=0;i<4;i++){char c=input.charAt(pos++);int v=c>='0'&&c<='9'?c-'0':c>='a'&&c<='f'?c-'a'+10:c>='A'&&c<='F'?c-'A'+10:-1;if(v<0)throw bad();n=n*16+v;}return (char)n;}
 @SuppressWarnings("unchecked") static Map<String,Object> object(Object v){if(!(v instanceof Map<?,?>))throw PackageInstaller.reject("typed_object_required");return (Map<String,Object>)v;}
 @SuppressWarnings("unchecked") static List<Object> array(Object v){if(!(v instanceof List<?>))throw PackageInstaller.reject("typed_array_required");return (List<Object>)v;}
 static Map<String,Object> keys(Object v,String... names){Map<String,Object> m=object(v);if(!m.keySet().equals(Set.of(names)))throw PackageInstaller.reject("typed_keys_mismatch");return m;}
 static String text(Object v,int max){if(!(v instanceof String s)||s.isBlank()||s.length()>max||!s.equals(s.strip())||s.codePoints().anyMatch(c->(Character.isISOControl(c)&&c!='\n'&&c!='\t')||Character.getType(c)==Character.FORMAT))throw PackageInstaller.reject("typed_text_invalid");return s;}
 static int integer(Object v,int min,int max){if(!(v instanceof BigDecimal d)||d.scale()!=0)throw PackageInstaller.reject("typed_integer_invalid");try{int n=d.intValueExact();if(n<min||n>max)throw PackageInstaller.reject("typed_integer_bounds");return n;}catch(ArithmeticException e){throw PackageInstaller.reject("typed_integer_bounds");}}
 static boolean flag(Object v){if(!(v instanceof Boolean b))throw PackageInstaller.reject("typed_boolean_required");return b;}
 static Set<String> uniqueStrings(Object v,int max,int length){List<Object> xs=array(v);if(xs.isEmpty()||xs.size()>max)throw PackageInstaller.reject("typed_list_bounds");Set<String> set=new LinkedHashSet<>();for(Object x:xs)if(!set.add(text(x,length)))throw PackageInstaller.reject("typed_duplicate_item");return Collections.unmodifiableSet(set);}
 static UUID uuid(Object v){String s=text(v,36);try{UUID u=UUID.fromString(s);if(!u.toString().equals(s)||u.getMostSignificantBits()==0&&u.getLeastSignificantBits()==0)throw new IllegalArgumentException();return u;}catch(IllegalArgumentException e){throw PackageInstaller.reject("typed_uuid_invalid");}}
}
