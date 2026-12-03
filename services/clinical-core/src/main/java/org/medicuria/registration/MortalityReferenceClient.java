package org.medicuria.registration;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.function.Supplier;

/**
 * M01 consumer of M27's read-only mortality reference
 * (GET /api/v1/operations/M27/decedents/{decedentRef}/mortality-reference, permission m27:mortality_reference).
 *
 * Strictly fail-closed and server-to-server:
 *  - there is NO patient-id to decedentRef mapping anywhere in the platform, so this client never derives or guesses a
 *    reference: the caller must already hold a decedentRef issued by M27/ADT, and a null reference is refused;
 *  - the service credential comes from a server-side supplier; tenant/facility scope is whatever M27 derives from that
 *    verified credential, never from anything this client sends, and no browser/request-supplied header is forwarded;
 *  - only https (or plain http on a loopback host for tests) is accepted, redirects are never followed, the response is
 *    size-capped and must match the published schema exactly (unknown or duplicate fields, wrong types, a different
 *    decedentRef echo, a bad state or timestamp all collapse to UNAVAILABLE);
 *  - the result is advisory only: it is NOT a death confirmation, M01 must not change identity status from it, and
 *    deathProofCurrent/identityProofCurrent are reported exactly as M27 states them, never inferred.
 */
public final class MortalityReferenceClient {
 public enum Kind { FOUND, NOT_FOUND, DENIED, UNAVAILABLE }
 public enum State { RECEIVED, IDENTIFIED, STORED, RELEASE_REVIEWED, RELEASE_AUTHORIZED, RELEASED }
 public record Reference(UUID decedentRef,UUID caseId,State state,long version,Instant receivedAt,Instant releasedAt,boolean deathProofCurrent,boolean identityProofCurrent) {}
 public record Result(Kind kind,Reference reference,String reason) {
  static Result of(Kind k,String reason){return new Result(k,null,reason);}
 }

 static final int MAX_BODY=4096;
 private static final String PATH="/api/v1/operations/M27/decedents/%s/mortality-reference";
 private static final Set<String> FIELDS=Set.of("decedentRef","caseId","state","version","receivedAt","releasedAt","deathProofCurrent","identityProofCurrent");
 private final HttpClient http;
 private final URI base;
 private final Supplier<String> serviceToken;
 private final Duration timeout;

 public MortalityReferenceClient(URI base,Supplier<String> serviceToken,Duration timeout){
  Objects.requireNonNull(base);Objects.requireNonNull(serviceToken);Objects.requireNonNull(timeout);
  String scheme=base.getScheme()==null?"":base.getScheme().toLowerCase(Locale.ROOT);
  String host=base.getHost();
  boolean loopback=host!=null&&(host.equals("localhost")||host.equals("127.0.0.1")||host.equals("[::1]"));
  if(host==null||base.getUserInfo()!=null||base.getQuery()!=null||base.getFragment()!=null)throw new IllegalArgumentException("invalid_base_uri");
  if(!(scheme.equals("https")||(scheme.equals("http")&&loopback)))throw new IllegalArgumentException("https_required");
  if(timeout.isZero()||timeout.isNegative()||timeout.compareTo(Duration.ofSeconds(30))>0)throw new IllegalArgumentException("invalid_timeout");
  this.base=base;this.serviceToken=serviceToken;this.timeout=timeout;
  this.http=HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).connectTimeout(timeout).build();
 }

 /** Never throws for remote conditions: every failure is a non-FOUND Result. */
 public Result lookup(UUID decedentRef){
  if(decedentRef==null)return Result.of(Kind.UNAVAILABLE,"decedent_ref_required");
  String token;
  try{token=serviceToken.get();}catch(RuntimeException e){return Result.of(Kind.UNAVAILABLE,"credential_unavailable");}
  if(token==null||token.isBlank()||token.length()>4096||token.chars().anyMatch(ch->ch<=0x20||ch==0x7f))return Result.of(Kind.UNAVAILABLE,"credential_unavailable");
  HttpResponse<byte[]> resp;
  try{
   String root=base.toString().replaceAll("/+$","");
   HttpRequest req=HttpRequest.newBuilder(URI.create(root+String.format(PATH,decedentRef))).timeout(timeout)
     .header("Authorization","Bearer "+token).header("Accept","application/json").GET().build();
   resp=http.send(req,HttpResponse.BodyHandlers.ofByteArray());
  }catch(IOException e){return Result.of(Kind.UNAVAILABLE,"transport_failure");}
  catch(InterruptedException e){Thread.currentThread().interrupt();return Result.of(Kind.UNAVAILABLE,"interrupted");}
  catch(RuntimeException e){return Result.of(Kind.UNAVAILABLE,"transport_failure");}
  switch(resp.statusCode()){
   case 200:break;
   case 404:return Result.of(Kind.NOT_FOUND,"no_case");
   case 401:case 403:return Result.of(Kind.DENIED,"not_authorised");
   default:return Result.of(Kind.UNAVAILABLE,"upstream_status");
  }
  String ct=resp.headers().firstValue("content-type").orElse("").toLowerCase(Locale.ROOT);
  if(!ct.startsWith("application/json"))return Result.of(Kind.UNAVAILABLE,"bad_content_type");
  byte[] body=resp.body();
  if(body==null||body.length==0||body.length>MAX_BODY)return Result.of(Kind.UNAVAILABLE,"bad_body_size");
  try{return new Result(Kind.FOUND,parse(new String(body,StandardCharsets.UTF_8),decedentRef),"ok");}
  catch(RuntimeException e){return Result.of(Kind.UNAVAILABLE,"schema_violation");}
 }

 /** Package-visible for tests: exact schema, no unknown or duplicate fields, echo must match the request. */
 static Reference parse(String json,UUID requested){
  Map<String,Object> m=flatObject(json);
  if(!m.keySet().equals(FIELDS))throw new IllegalArgumentException("fields");
  UUID ref=UUID.fromString(str(m,"decedentRef"));
  if(!ref.equals(requested))throw new IllegalArgumentException("decedent_ref_mismatch");
  UUID caseId=UUID.fromString(str(m,"caseId"));
  State st=State.valueOf(str(m,"state"));
  Object v=m.get("version");
  if(!(v instanceof Long ver)||ver<1)throw new IllegalArgumentException("version");
  Instant received=Instant.parse(str(m,"receivedAt"));
  Object rel=m.get("releasedAt");
  Instant released=null;
  if(rel!=null){if(!(rel instanceof String s))throw new IllegalArgumentException("releasedAt");released=Instant.parse(s);}
  return new Reference(ref,caseId,st,ver,received,released,bool(m,"deathProofCurrent"),bool(m,"identityProofCurrent"));
 }
 private static String str(Map<String,Object> m,String k){Object o=m.get(k);if(!(o instanceof String s))throw new IllegalArgumentException(k);return s;}
 private static boolean bool(Map<String,Object> m,String k){Object o=m.get(k);if(!(o instanceof Boolean b))throw new IllegalArgumentException(k);return b;}

 /** Minimal strict parser for one flat JSON object of string / integer / boolean / null values. */
 private static Map<String,Object> flatObject(String s){
  int[] i={0};Map<String,Object> out=new LinkedHashMap<>();
  ws(s,i);expect(s,i,'{');ws(s,i);
  if(peek(s,i)=='}')throw new IllegalArgumentException("empty");
  while(true){
   ws(s,i);String k=string(s,i);ws(s,i);expect(s,i,':');ws(s,i);
   Object val;char c=peek(s,i);
   if(c=='"')val=string(s,i);
   else if(s.startsWith("true",i[0])){i[0]+=4;val=Boolean.TRUE;}
   else if(s.startsWith("false",i[0])){i[0]+=5;val=Boolean.FALSE;}
   else if(s.startsWith("null",i[0])){i[0]+=4;val=null;}
   else{int st=i[0];if(c=='-')i[0]++;while(i[0]<s.length()&&Character.isDigit(s.charAt(i[0])))i[0]++;
    String n=s.substring(st,i[0]);if(n.isEmpty()||n.equals("-")||(n.length()>1&&n.startsWith("0"))||n.length()>15)throw new IllegalArgumentException("number");val=Long.parseLong(n);}
   if(out.containsKey(k))throw new IllegalArgumentException("duplicate");
   out.put(k,val);ws(s,i);
   char d=peek(s,i);i[0]++;
   if(d=='}')break;
   if(d!=',')throw new IllegalArgumentException("syntax");
  }
  ws(s,i);if(i[0]!=s.length())throw new IllegalArgumentException("trailing");
  return out;
 }
 private static void ws(String s,int[] i){while(i[0]<s.length()&&" \t\r\n".indexOf(s.charAt(i[0]))>=0)i[0]++;}
 private static char peek(String s,int[] i){if(i[0]>=s.length())throw new IllegalArgumentException("eof");return s.charAt(i[0]);}
 private static void expect(String s,int[] i,char c){if(peek(s,i)!=c)throw new IllegalArgumentException("syntax");i[0]++;}
 private static String string(String s,int[] i){
  expect(s,i,'"');StringBuilder b=new StringBuilder();
  while(true){char c=peek(s,i);i[0]++;
   if(c=='"')return b.toString();
   if(c=='\\')throw new IllegalArgumentException("escape_not_allowed");
   if(c<0x20)throw new IllegalArgumentException("control");
   b.append(c);}
 }
}
