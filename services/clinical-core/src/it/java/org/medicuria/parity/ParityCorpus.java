package org.medicuria.parity;

import com.sun.net.httpserver.HttpHandler;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Function;
import org.medicuria.allergy.AllergyHttpHandler;
import org.medicuria.http.BearerAdmission;
import org.medicuria.safety.ModuleGate;
import org.medicuria.security.TrustedClinicalAccessEvidence;
import org.medicuria.security.TrustedSessionAdmission;
import org.medicuria.triage.ConsultationHttpHandler;
import org.medicuria.triage.TriageAuthenticatedCommandGateway;
import org.medicuria.triage.TriageCommandCoordinator;
import org.medicuria.triage.TriageCommandHttpHandler;
import org.medicuria.triage.TriagePaymentClearance;
import org.medicuria.triage.TriagePersistencePort;

/**
 * The raw-request corpus of the parity proof (docs/engineering/clinical-core-spring-boot-migration.md, section 4, item 2) and the means to send it.
 *
 * <p>The handlers are the production classes: the triage command handler, the consultation queue handler and one gated module (allergies, gate closed).
 * Identity is synthetic and there is no database: a request that passes every request check ends at a store that answers "unavailable" (503), and the
 * {@link Probe} counts it as accepted. Everything this corpus is about happens before that point, in the web server and in the handler's envelope checks.
 *
 * <p>Requests are written to a plain socket byte for byte, so repeated and malformed headers really reach the server.
 */
final class ParityCorpus {
 private ParityCorpus(){}

 static final UUID TENANT=UUID.fromString("00000000-0000-4000-8000-0000000000a1"),FACILITY=UUID.fromString("00000000-0000-4000-8000-0000000000a2"),
  ACTOR=UUID.fromString("00000000-0000-4000-8000-0000000000a3"),PATIENT=UUID.fromString("00000000-0000-4000-8000-0000000000a4"),
  CASE=UUID.fromString("00000000-0000-4000-8000-0000000000a5"),ENTRY=UUID.fromString("00000000-0000-4000-8000-0000000000a6");
 static final Instant NOW=Instant.parse("2026-12-01T08:00:00Z");
 static final String ISSUER="parity-issuer",AUDIENCE="parity-audience";
 /** Admitted. A token made only of the letter a is admitted too, so the length limits of the bearer can be probed. */
 static final String VALID="parity-valid-token-0001";
 static final String EXPIRED="parity-expired-token-0001";
 /** The two headers the test-stack start-up class adds to every answer of a handler. */
 static final String SYNTHETIC_HEADER="X-Medicuria-Synthetic-Data-Only",MODE_HEADER="X-Medicuria-Deployment-Mode";

 static final String TRIAGE="/api/v1/triage",CONSULTATION="/api/v1/triage/consultation-queue",CLINICAL="/api/v1/clinical";
 static final String COMMANDS=TRIAGE+"/patients/"+PATIENT+"/cases/"+CASE+"/commands";
 static final String QUEUE_ENTRY=CONSULTATION+"/"+ENTRY;
 static final String ALLERGIES=CLINICAL+"/patients/"+PATIENT+"/allergies";
 static final String COMMAND="{\"commandId\":\"00000000-0000-4000-8000-000000000123\",\"expectedRevision\":1,\"action\":\"ARRIVAL_REASON\",\"text\":\"Headache\"}";
 static final String QUEUE_ACTION="{\"action\":\"call\",\"expectedRevision\":1}";
 static final List<String> FORBIDDEN=List.of("Origin","Cookie","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role",
  "X-Capabilities","X-Clinical-Evidence","X-Forwarded-User");

 /** What one server's handlers saw: requests that reached a handler at all, and requests that passed every check and asked the store. */
 static final class Probe {
  final AtomicInteger handled=new AtomicInteger(),accepted=new AtomicInteger();
 }

 private static Optional<TrustedSessionAdmission.VerifiedIdentity> verify(String token){
  if(token.equals(EXPIRED))return Optional.of(new TrustedSessionAdmission.VerifiedIdentity(ISSUER,AUDIENCE,ACTOR,TENANT,FACILITY,NOW.minusSeconds(3000),NOW.minusSeconds(60),true,false));
  if(token.equals(VALID)||token.matches("a+"))return Optional.of(new TrustedSessionAdmission.VerifiedIdentity(ISSUER,AUDIENCE,ACTOR,TENANT,FACILITY,NOW.minusSeconds(60),NOW.plusSeconds(300),true,false));
  return Optional.empty();
 }

 /**
  * The handlers under three prefixes, the longer triage prefix inside the shorter one, each marked as the test-stack start-up class marks its handlers.
  * A fresh set per server, so each server has its own {@link Probe}.
  */
 static Map<String,HttpHandler> contexts(Probe probe){
  Clock clock=Clock.fixed(NOW,ZoneOffset.UTC);
  BearerAdmission bearer=new BearerAdmission(new TrustedSessionAdmission(ParityCorpus::verify,
   identity->Optional.of(new TrustedSessionAdmission.Privileges(Set.of("triage:intake","triage:queue","triage:read","triage:receive"),Set.of(PATIENT),true,true)),ISSUER,AUDIENCE));
  TriagePersistencePort noStore=new TriagePersistencePort(){
   @Override public <T> T transaction(Function<Unit,T> work){probe.accepted.incrementAndGet();throw new IllegalStateException("the parity corpus has no store");}
  };
  HttpHandler commands=new TriageCommandHttpHandler(bearer,
   (actor,patient,capability,now)->Optional.of(new TrustedClinicalAccessEvidence(TENANT,FACILITY,ACTOR,patient,NOW.minusSeconds(60),NOW.plusSeconds(300),true,true,true,true,true,true,true,Set.of(capability))),
   new TriageAuthenticatedCommandGateway(new TriageCommandCoordinator(noStore,(identity,patient)->{}),actor->Optional.empty(),TriagePaymentClearance.UNCONFIGURED),clock);
  HttpHandler consultation=new ConsultationHttpHandler(bearer,
   actor->{probe.accepted.incrementAndGet();throw new IllegalStateException("the parity corpus has no store");},
   (actor,patient,capability,now)->Optional.empty(),(identity,patient)->{},actor->Optional.empty(),clock);
  HttpHandler allergies=new AllergyHttpHandler(bearer,actor->()->{throw new SQLException("the parity corpus has no database");},clock,new ModuleGate("M07",name->null));
  Map<String,HttpHandler> contexts=new LinkedHashMap<>();
  contexts.put(TRIAGE,observed(probe,commands));
  contexts.put(CONSULTATION,observed(probe,consultation));
  contexts.put(CLINICAL,observed(probe,allergies));
  return contexts;
 }
 private static HttpHandler observed(Probe probe,HttpHandler handler){
  return exchange->{
   probe.handled.incrementAndGet();
   exchange.getResponseHeaders().set(SYNTHETIC_HEADER,"true");
   exchange.getResponseHeaders().set(MODE_HEADER,"synthetic-test-only");
   handler.handle(exchange);
  };
 }

 /**
  * One request.
  *
  * @param halfClose the client ends its side after sending, for a request that declares more body than it sends; without it both servers would wait
  * @param expected the status the handlers must give on the JDK server, 0 where only equality between the runtimes is asserted, -1 for no answer at all
  */
 record Case(String name,byte[] request,boolean head,boolean halfClose,int expected){}

 /** A request under construction. Header lines are kept in order and may repeat. */
 static final class Request {
  private String method,target,version="HTTP/1.1";
  private final List<String[]> headers=new ArrayList<>();
  private byte[] body=new byte[0];
  private boolean halfClose;
  Request(String method,String target){this.method=method;this.target=target;add("Host","localhost").add("Connection","close");}
  Request method(String value){method=value;return this;}
  Request target(String value){target=value;return this;}
  Request version(String value){version=value;return this;}
  Request add(String name,String value){headers.add(new String[]{name,value});return this;}
  Request remove(String name){headers.removeIf(h->h[0].equalsIgnoreCase(name));return this;}
  Request set(String name,String value){
   for(String[] header:headers)if(header[0].equalsIgnoreCase(name)){header[1]=value;return this;}
   return add(name,value);
  }
  Request bearer(String token){return set("Authorization","Bearer "+token);}
  /** A JSON body with its true length. */
  Request json(byte[] value){body=value;return set("Content-Type","application/json").set("Content-Length",Integer.toString(value.length));}
  Request json(String value){return json(value.getBytes(StandardCharsets.UTF_8));}
  /** Replaces the bytes sent and leaves the declared length as it is. */
  Request send(byte[] value){body=value;return this;}
  Request noBody(){body=new byte[0];return remove("Content-Type").remove("Content-Length");}
  Request halfClose(){halfClose=true;return this;}
  byte[] bytes(){
   StringBuilder head=new StringBuilder(method).append(' ').append(target).append(' ').append(version).append("\r\n");
   for(String[] header:headers)head.append(header[0]).append(": ").append(header[1]).append("\r\n");
   head.append("\r\n");
   ByteArrayOutputStream out=new ByteArrayOutputStream();
   out.writeBytes(head.toString().getBytes(StandardCharsets.ISO_8859_1));out.writeBytes(body);
   return out.toByteArray();
  }
  Case named(String name,int expected){return new Case(name,bytes(),method.equals("HEAD"),halfClose,expected);}
 }

 static Request command(){return new Request("POST",COMMANDS).bearer(VALID).json(COMMAND);}
 static Request queueAction(){return new Request("POST",QUEUE_ENTRY).bearer(VALID).json(QUEUE_ACTION);}
 static Request queueList(){return new Request("GET",CONSULTATION).bearer(VALID);}
 static Request allergies(){return new Request("GET",ALLERGIES).bearer(VALID);}

 private static byte[] ascii(String text){return text.getBytes(StandardCharsets.ISO_8859_1);}
 /** A valid command of exactly {@code size} bytes: the text field is padded. */
 private static byte[] commandOfSize(int size){
  String open="{\"commandId\":\"00000000-0000-4000-8000-000000000123\",\"expectedRevision\":1,\"action\":\"ARRIVAL_REASON\",\"text\":\"",close="\"}";
  return ascii(open+"h".repeat(size-open.length()-close.length())+close);
 }
 private static byte[] concat(byte[] a,byte[] b){ByteArrayOutputStream out=new ByteArrayOutputStream();out.writeBytes(a);out.writeBytes(b);return out.toByteArray();}

 /** Requests whose answer must be the same on both runtimes whenever a handler gave it. */
 static List<Case> cases(){
  List<Case> c=new ArrayList<>();
  // Reference requests: they pass every check and end at the store that is not there.
  c.add(command().named("triage command: valid",503));
  c.add(queueAction().named("consultation action: valid",503));
  c.add(queueList().named("consultation list: valid",503));

  // Unknown path and unexpected query.
  c.add(command().target(COMMANDS+"x").named("triage command: longer path",404));
  c.add(command().target(TRIAGE+"/unknown").named("triage: unknown path",404));
  c.add(command().target(COMMANDS+"?verbose=1").named("triage command: query",404));
  c.add(command().target(COMMANDS+"?").named("triage command: empty query",404));
  c.add(command().target(COMMANDS.replace("/api/v1/triage","/api/v1/tri%61ge")).named("triage command: escaped letter in the prefix",404));
  c.add(command().target(TRIAGE+"/./patients/"+PATIENT+"/cases/"+CASE+"/commands").named("triage command: dot segment",404));
  c.add(command().target("http://localhost"+COMMANDS).named("triage command: absolute request target",0));
  c.add(queueAction().target(QUEUE_ENTRY+"x").named("consultation action: longer path",404));
  c.add(queueAction().target(CONSULTATION+"x").named("consultation: prefix without a boundary",404));
  c.add(queueList().target(CONSULTATION+"?point=not-a-uuid").named("consultation list: query",0));

  // Wrong method, including the ones a servlet container would answer by itself.
  for(String method:List.of("GET","HEAD","OPTIONS","TRACE","FROB","post")){
   c.add(command().noBody().method(method).named("triage command: "+method,405));
   c.add(queueAction().noBody().method(method).named("consultation action: "+method,method.equals("GET")?0:405));
  }
  for(String method:List.of("PUT","PATCH","DELETE")){
   c.add(command().method(method).named("triage command: "+method,405));
   c.add(queueAction().method(method).named("consultation action: "+method,405));
  }
  c.add(queueList().method("HEAD").named("consultation list: HEAD",405));
  c.add(command().target(TRIAGE+"/unknown").noBody().method("HEAD").named("triage: HEAD on an unknown path",404));
  c.add(command().target(TRIAGE+"/unknown").noBody().method("TRACE").named("triage: TRACE on an unknown path",404));

  // Headers no caller may send.
  for(String name:FORBIDDEN){
   c.add(command().add(name,"x").named("triage command: forbidden "+name,400));
   c.add(queueAction().add(name,"x").named("consultation action: forbidden "+name,400));
  }
  c.add(command().add("cookie","a=b").named("triage command: forbidden cookie, lower case",400));
  c.add(command().add("ORIGIN","https://elsewhere.example").named("triage command: forbidden ORIGIN, upper case",400));
  c.add(command().add("Expect","100-continue").named("triage command: Expect 100-continue",400));
  c.add(command().add("Expect","no-such-expectation").named("triage command: Expect unknown",0));
  c.add(command().remove("Content-Length").add("Transfer-Encoding","chunked").send(ascii(Integer.toHexString(COMMAND.length())+"\r\n"+COMMAND+"\r\n0\r\n\r\n")).named("triage command: chunked body",400));
  c.add(command().add("Transfer-Encoding","chunked").named("triage command: Transfer-Encoding with Content-Length",0));
  c.add(command().remove("Content-Length").add("Transfer-Encoding","gzip").named("triage command: Transfer-Encoding gzip",0));

  // Repeated headers. The handlers count the values, so the server must hand them over unmerged.
  c.add(command().add("Authorization","Bearer "+VALID).named("triage command: Authorization twice",401));
  c.add(queueAction().add("Authorization","Bearer "+VALID).named("consultation action: Authorization twice",401));
  c.add(command().add("Accept","application/json").add("Accept","application/json").named("triage command: Accept twice",406));
  c.add(command().add("Accept","text/html").named("triage command: Accept text/html",406));
  c.add(command().add("Accept","application/json").named("triage command: Accept application/json",503));
  c.add(command().add("Content-Type","application/json").named("triage command: Content-Type twice",415));
  c.add(command().set("Content-Type","text/plain").named("triage command: Content-Type text/plain",415));
  c.add(command().set("Content-Type","  APPLICATION/JSON  ").named("triage command: Content-Type padded upper case",503));
  c.add(queueAction().set("Content-Type","text/plain").named("consultation action: Content-Type text/plain",415));
  c.add(command().add("Content-Length",Integer.toString(COMMAND.length())).named("triage command: Content-Length twice, same value",0));
  c.add(command().add("Content-Length","7").named("triage command: Content-Length twice, different values",0));

  // Content-Length: missing, zero, not a number, too large.
  c.add(command().send(new byte[0]).remove("Content-Length").named("triage command: no Content-Length",400));
  c.add(command().send(new byte[0]).set("Content-Length","0").named("triage command: Content-Length 0",400));
  c.add(command().set("Content-Length","abc").named("triage command: Content-Length abc",0));
  c.add(command().set("Content-Length","-1").named("triage command: Content-Length -1",0));
  c.add(command().set("Content-Length","+"+COMMAND.length()).named("triage command: Content-Length with a plus sign",0));
  c.add(command().set("Content-Length","0"+COMMAND.length()).named("triage command: Content-Length with a leading zero",400));
  c.add(command().set("Content-Length","  "+COMMAND.length()+"  ").named("triage command: Content-Length padded",503));
  c.add(command().send(new byte[0]).set("Content-Length","99999").named("triage command: Content-Length 99999, nothing sent",413));
  c.add(command().send(new byte[0]).set("Content-Length","100000").named("triage command: Content-Length 100000, nothing sent",400));
  c.add(command().set("Content-Length","99999999999999999999").named("triage command: Content-Length beyond a long",0));

  // Body against the declared length and against the route's limit.
  c.add(command().json(commandOfSize(16384)).named("triage command: body at the limit of 16384 (read in full, refused for its content)",422));
  c.add(command().json(commandOfSize(16385)).named("triage command: body one byte over the limit",413));
  c.add(queueAction().json(("{\"action\":\"call\",\"expectedRevision\":1,\"note\":\""+"n".repeat(4096)+"\"}")).named("consultation action: body over the limit of 4096",413));
  c.add(command().send(concat(ascii(COMMAND),ascii("{\"extra\":true}"))).named("triage command: more bytes than declared",503));
  c.add(command().send(ascii(COMMAND.substring(0,40))).halfClose().named("triage command: fewer bytes than declared, then end of stream",-1));
  c.add(queueAction().set("Content-Length","400").halfClose().named("consultation action: fewer bytes than declared, then end of stream",0));

  // Bearer: length limits, scheme, absence, expiry.
  c.add(command().bearer("a".repeat(15)).named("triage command: bearer of 15 characters",401));
  c.add(command().bearer("a".repeat(16)).named("triage command: bearer of 16 characters",503));
  c.add(command().bearer("a".repeat(8192)).named("triage command: bearer of 8192 characters",503));
  c.add(command().bearer("a".repeat(8193)).named("triage command: bearer of 8193 characters",401));
  c.add(queueAction().bearer("a".repeat(8192)).named("consultation action: bearer of 8192 characters",503));
  c.add(queueAction().bearer("a".repeat(8193)).named("consultation action: bearer of 8193 characters",401));
  c.add(command().remove("Authorization").named("triage command: no token",401));
  c.add(queueAction().remove("Authorization").named("consultation action: no token",401));
  c.add(queueList().remove("Authorization").named("consultation list: no token",401));
  c.add(command().bearer(EXPIRED).named("triage command: expired token",401));
  c.add(queueAction().bearer(EXPIRED).named("consultation action: expired token",401));
  c.add(command().bearer("parity-unknown-token-0001").named("triage command: unknown token",401));
  c.add(command().set("Authorization","bearer "+VALID).named("triage command: scheme in lower case",401));
  c.add(command().set("Authorization","Basic "+VALID).named("triage command: Basic scheme",401));
  c.add(command().set("Authorization","Bearer  "+VALID).named("triage command: two spaces after Bearer",401));
  c.add(command().set("Authorization","").named("triage command: empty Authorization",401));

  // JSON the strict parsers refuse.
  c.add(command().json(COMMAND.replace("\"text\":\"Headache\"","\"text\":\"Headache\",\"text\":\"Again\"")).named("triage command: duplicate key",422));
  c.add(command().json(COMMAND.replace("\"text\":","\"appointment\":\"x\",\"text\":")).named("triage command: field that is not a command field",422));
  c.add(command().json(COMMAND+"{}").named("triage command: bytes after the document",422));
  c.add(command().json(concat(ascii(COMMAND.substring(0,COMMAND.length()-11)),new byte[]{(byte)0xC3,(byte)0x28,'"','}'})).named("triage command: invalid UTF-8",422));
  c.add(command().json("{}").named("triage command: empty object",422));
  c.add(command().json("not json").named("triage command: not JSON",422));
  c.add(queueAction().json("{\"action\":\"call\",\"action\":\"start\",\"expectedRevision\":1}").named("consultation action: duplicate key",400));
  c.add(queueAction().json("not json").named("consultation action: not JSON",400));

  // A gated module with its gate closed answers 503 before it looks at the path, the method or the token.
  c.add(allergies().named("gated module: closed gate, valid token",503));
  c.add(allergies().remove("Authorization").named("gated module: closed gate, no token",503));
  c.add(allergies().method("DELETE").named("gated module: closed gate, wrong method",503));
  c.add(allergies().target(CLINICAL+"/unknown").named("gated module: closed gate, unknown path",503));

  // Older protocol version: still one request, one answer.
  c.add(command().version("HTTP/1.0").named("triage command: HTTP/1.0",503));

  // Many header lines: 200 is the JDK server's limit, and the Spring host sets Tomcat's to the same.
  c.add(withHeaderLines(150).named("triage command: 150 header lines",503));
  c.add(withHeaderLines(250).named("triage command: 250 header lines",0));

  // Requests the web server may refuse before a handler runs. Where it does, on either runtime, only "both refuse" is asserted.
  c.add(command().target(COMMANDS+"#fragment").named("triage command: fragment in the request target",0));
  c.add(command().target(COMMANDS+"%zz").named("triage command: malformed escape in the request target",0));
  c.add(command().target("/../"+COMMANDS.substring(1)).named("triage command: target climbing above the root",0));
  c.add(command().remove("Host").named("triage command: no Host header",0));
  c.add(command().add("Host","elsewhere").named("triage command: Host twice",0));
  c.add(command().add("Bad Header","x").named("triage command: space in a header name",0));
  c.add(new Request("OPTIONS","*").named("OPTIONS *",0));
  c.add(new Case("request line without a target",ascii("GET\r\nHost: localhost\r\nConnection: close\r\n\r\n"),false,false,0));
  return c;
 }

 /** Limits where the Spring runtime's web server is the stricter one. Not parity: the test only shows them and checks that the stricter side refuses. */
 static List<Case> limits(){
  List<Case> c=new ArrayList<>();
  c.add(command().add("X-Padding","p".repeat(20000)).named("headers of 20,000 bytes (limit: 16 KB on Tomcat, 380 KB on the JDK server)",0));
  return c;
 }
 private static Request withHeaderLines(int count){
  Request request=command();
  for(int i=0;i<count;i++)request.add("X-Padding-"+i,"p");
  return request;
 }

 /**
  * What came back.
  *
  * @param status the final status; -1 when the connection closed without a single byte, -2 when nothing came within the time allowed
  * @param headers name in lower case to the values in the order received
  * @param interim true when a 100 Continue came first
  * @param truncated true when the connection ended before the announced body was complete
  */
 record Reply(int status,Map<String,List<String>> headers,byte[] body,boolean interim,boolean truncated){
  String describe(){return status==-1?"connection closed, no answer":status==-2?"no answer in time":status+(truncated?" (truncated)":"")+" "+new String(body,0,Math.min(body.length,80),StandardCharsets.ISO_8859_1).replaceAll("\\s+"," ");}
 }

 static Reply send(int port,Case c)throws IOException{
  try(Socket socket=new Socket()){
   socket.connect(new InetSocketAddress("127.0.0.1",port),5000);
   socket.setSoTimeout(5000);
   try{
    socket.getOutputStream().write(c.request());socket.getOutputStream().flush();
    if(c.halfClose())socket.shutdownOutput();
   }catch(IOException e){/* a server may refuse and close while a large request is still being written; whatever it answered is read below */}
   return read(socket.getInputStream(),c.head());
  }
 }

 private static Reply read(InputStream in,boolean head)throws IOException{
  boolean interim=false;
  try{
   while(true){
    List<String> lines=head(in);
    if(lines==null)return new Reply(-1,Map.of(),new byte[0],interim,false);
    String[] statusLine=lines.get(0).split(" ",3);
    int status=Integer.parseInt(statusLine[1]);
    Map<String,List<String>> headers=new LinkedHashMap<>();
    for(String line:lines.subList(1,lines.size())){
     int colon=line.indexOf(':');
     headers.computeIfAbsent(line.substring(0,colon).strip().toLowerCase(Locale.ROOT),k->new ArrayList<>()).add(line.substring(colon+1).strip());
    }
    if(status>=100&&status<200){interim=true;continue;}
    if(head||status==204||status==304)return new Reply(status,headers,new byte[0],interim,false);
    ByteArrayOutputStream body=new ByteArrayOutputStream();
    boolean complete;
    if(headers.getOrDefault("transfer-encoding",List.of()).stream().anyMatch(v->v.equalsIgnoreCase("chunked")))complete=chunked(in,body);
    else if(headers.containsKey("content-length")){
     int length=Integer.parseInt(headers.get("content-length").get(0));
     byte[] bytes=in.readNBytes(length);body.writeBytes(bytes);complete=bytes.length==length;
    }else{body.writeBytes(in.readAllBytes());complete=true;}
    return new Reply(status,headers,body.toByteArray(),interim,!complete);
   }
  }catch(SocketTimeoutException e){return new Reply(-2,Map.of(),new byte[0],interim,false);}
 }
 /** The lines of one response head, or null when the stream ended before any byte of it. */
 private static List<String> head(InputStream in)throws IOException{
  List<String> lines=new ArrayList<>();
  ByteArrayOutputStream line=new ByteArrayOutputStream();
  boolean any=false;
  for(int b;(b=in.read())>=0;){
   any=true;
   if(b=='\n'){
    String text=line.toString(StandardCharsets.ISO_8859_1);line.reset();
    if(text.endsWith("\r"))text=text.substring(0,text.length()-1);
    if(text.isEmpty()){if(lines.isEmpty())continue;return lines;}
    lines.add(text);
   }else line.write(b);
  }
  if(!any)return null;
  throw new IOException("response head ended early: "+lines);
 }
 private static boolean chunked(InputStream in,ByteArrayOutputStream body)throws IOException{
  while(true){
   String size=line(in);
   if(size==null)return false;
   int length=Integer.parseInt(size.split(";")[0].strip(),16);
   if(length==0){while(true){String trailer=line(in);if(trailer==null||trailer.isEmpty())return true;}}
   byte[] bytes=in.readNBytes(length);body.writeBytes(bytes);
   if(bytes.length<length||line(in)==null)return false;
  }
 }
 private static String line(InputStream in)throws IOException{
  ByteArrayOutputStream line=new ByteArrayOutputStream();
  for(int b;(b=in.read())>=0;){
   if(b=='\n'){String text=line.toString(StandardCharsets.ISO_8859_1);return text.endsWith("\r")?text.substring(0,text.length()-1):text;}
   line.write(b);
  }
  return null;
 }
}
