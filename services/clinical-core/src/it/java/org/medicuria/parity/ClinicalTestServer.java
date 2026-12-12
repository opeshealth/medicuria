package org.medicuria.parity;

import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpContext;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import com.sun.net.httpserver.HttpPrincipal;
import com.sun.net.httpserver.HttpServer;
import java.io.ByteArrayOutputStream;
import java.io.FilterInputStream;
import java.io.FilterOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.medicuria.boot.ClinicalCoreApplication;
import org.medicuria.boot.PrefixRouter;

/**
 * Hosts clinical-core handlers for a test on either web server, so the same test can run on both (stage 0 of
 * docs/engineering/clinical-core-spring-boot-migration.md). The runtime comes from the system property {@value #RUNTIME_PROPERTY}: {@code jdk}
 * (default) or {@code spring}.
 *
 * <ul>
 * <li>JDK: {@code HttpServer} with one context per prefix, exactly what the tests created by hand until now.</li>
 * <li>Spring: the service's own host, {@link ClinicalCoreApplication#serve}, with the same servlet, application.yml and Tomcat settings as the real
 *     process; the prefixes are dispatched by {@link PrefixRouter}.</li>
 * </ul>
 * Both listen on 127.0.0.1 on a free port.
 *
 * <p>When the system property {@value #RECORD_PROPERTY} names a file, every request a handler receives is appended to it as one JSON line with the fields
 * {@code method}, {@code path}, {@code status}, {@code requestBody}, {@code responseBody} and {@code responseHeaders}. The recorder only copies what
 * passes through: {@code path} is the request target as sent (with its query, if any), {@code requestBody} is what the handler read, and
 * {@code responseHeaders} are the ones the handler set (lower-case names).
 */
public final class ClinicalTestServer implements AutoCloseable {
 public enum Runtime { JDK, SPRING }
 public static final String RUNTIME_PROPERTY="medicuria.test.runtime";
 public static final String RECORD_PROPERTY="medicuria.test.http.record";
 /** Request threads of a test server. The journeys that race two requests need more than one. */
 public static final int THREADS=4;
 private static final Object RECORD_LOCK=new Object();

 private final Runtime runtime;
 private final int port;
 private final AutoCloseable stop;

 private ClinicalTestServer(Runtime runtime,int port,AutoCloseable stop){this.runtime=runtime;this.port=port;this.stop=stop;}

 /** The runtime chosen for this test run. An unknown value fails the test rather than silently falling back to the JDK server. */
 public static Runtime configured(){
  String value=System.getProperty(RUNTIME_PROPERTY,"jdk").strip().toLowerCase(Locale.ROOT);
  return switch(value){
   case "","jdk"->Runtime.JDK;
   case "spring"->Runtime.SPRING;
   default->throw new IllegalArgumentException(RUNTIME_PROPERTY+" must be jdk or spring, not "+value);
  };
 }

 /** One handler under one path prefix, on the configured runtime. */
 public static ClinicalTestServer start(String prefix,HttpHandler handler)throws IOException{return start(configured(),Map.of(prefix,handler));}
 /** Several prefixes, on the configured runtime. */
 public static ClinicalTestServer start(Map<String,HttpHandler> contexts)throws IOException{return start(configured(),contexts);}
 /** Several prefixes on a named runtime; the parity test starts one of each. */
 public static ClinicalTestServer start(Runtime runtime,Map<String,HttpHandler> contexts)throws IOException{
  Objects.requireNonNull(runtime);
  Map<String,HttpHandler> hosted=new LinkedHashMap<>();
  Path record=recordFile();
  contexts.forEach((prefix,handler)->hosted.put(prefix,record==null?Objects.requireNonNull(handler):new Recording(handler,record)));
  if(runtime==Runtime.SPRING){
   ClinicalCoreApplication.Listening host=ClinicalCoreApplication.serve(ClinicalCoreApplication.class,new PrefixRouter(hosted),"127.0.0.1",0,THREADS,0);
   return new ClinicalTestServer(runtime,host.port(),host);
  }
  HttpServer server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
  ExecutorService workers=Executors.newFixedThreadPool(THREADS,r->{Thread t=new Thread(r,"clinical-test-server");t.setDaemon(true);return t;});
  server.setExecutor(workers);
  hosted.forEach(server::createContext);
  server.start();
  return new ClinicalTestServer(runtime,server.getAddress().getPort(),()->{server.stop(0);workers.shutdownNow();});
 }

 public Runtime runtime(){return runtime;}
 public int port(){return port;}
 /** {@code http://127.0.0.1:<port>}, without a trailing slash. */
 public String baseUrl(){return "http://127.0.0.1:"+port;}

 @Override public void close(){
  try{stop.close();}
  catch(RuntimeException e){throw e;}
  catch(Exception e){throw new IllegalStateException(e);}
 }

 private static Path recordFile(){
  String name=System.getProperty(RECORD_PROPERTY);
  return name==null||name.isBlank()?null:Path.of(name.strip());
 }

 /** Copies one exchange to the record file after the handler has finished. It never reads or writes on the handler's behalf. */
 private static final class Recording implements HttpHandler {
  private final HttpHandler delegate;private final Path file;
  Recording(HttpHandler delegate,Path file){this.delegate=Objects.requireNonNull(delegate);this.file=file;}
  @Override public void handle(HttpExchange exchange)throws IOException{
   Copy copy=new Copy(exchange);
   try{delegate.handle(copy);}
   finally{copy.append(file);}
  }
 }

 private static final class Copy extends HttpExchange {
  private final HttpExchange x;
  private final ByteArrayOutputStream read=new ByteArrayOutputStream(),written=new ByteArrayOutputStream();
  private InputStream requestBody;private OutputStream responseBody;
  private Map<String,String> sentHeaders=Map.of();
  Copy(HttpExchange x){this.x=x;}
  @Override public Headers getRequestHeaders(){return x.getRequestHeaders();}
  @Override public Headers getResponseHeaders(){return x.getResponseHeaders();}
  @Override public URI getRequestURI(){return x.getRequestURI();}
  @Override public String getRequestMethod(){return x.getRequestMethod();}
  @Override public HttpContext getHttpContext(){return x.getHttpContext();}
  @Override public void close(){x.close();}
  @Override public InputStream getRequestBody(){
   if(requestBody==null)requestBody=new FilterInputStream(x.getRequestBody()){
    @Override public int read()throws IOException{int b=super.read();if(b>=0)read.write(b);return b;}
    @Override public int read(byte[] b,int off,int len)throws IOException{int n=super.read(b,off,len);if(n>0)read.write(b,off,n);return n;}
   };
   return requestBody;
  }
  @Override public OutputStream getResponseBody(){
   // "out" inside the filter is the handler's real stream: bytes are copied only after the real write succeeded.
   if(responseBody==null)responseBody=new FilterOutputStream(x.getResponseBody()){
    @Override public void write(int b)throws IOException{out.write(b);written.write(b);}
    @Override public void write(byte[] b,int off,int len)throws IOException{out.write(b,off,len);written.write(b,off,len);}
   };
   return responseBody;
  }
  @Override public void sendResponseHeaders(int rCode,long responseLength)throws IOException{
   Map<String,String> headers=new TreeMap<>();
   x.getResponseHeaders().forEach((name,values)->headers.put(name.toLowerCase(Locale.ROOT),String.join(", ",values)));
   sentHeaders=headers;
   x.sendResponseHeaders(rCode,responseLength);
  }
  @Override public InetSocketAddress getRemoteAddress(){return x.getRemoteAddress();}
  @Override public int getResponseCode(){return x.getResponseCode();}
  @Override public InetSocketAddress getLocalAddress(){return x.getLocalAddress();}
  @Override public String getProtocol(){return x.getProtocol();}
  @Override public Object getAttribute(String name){return x.getAttribute(name);}
  @Override public void setAttribute(String name,Object value){x.setAttribute(name,value);}
  @Override public void setStreams(InputStream i,OutputStream o){x.setStreams(i,o);}
  @Override public HttpPrincipal getPrincipal(){return x.getPrincipal();}

  void append(Path file)throws IOException{
   URI uri=x.getRequestURI();
   StringBuilder line=new StringBuilder(256).append('{');
   field(line,"method",x.getRequestMethod()).append(',');
   field(line,"path",uri.getRawQuery()==null?uri.getRawPath():uri.getRawPath()+"?"+uri.getRawQuery()).append(',');
   line.append("\"status\":").append(x.getResponseCode()).append(',');
   field(line,"requestBody",read.toString(StandardCharsets.UTF_8)).append(',');
   field(line,"responseBody",written.toString(StandardCharsets.UTF_8)).append(',');
   line.append("\"responseHeaders\":{");
   boolean first=true;
   for(Map.Entry<String,String> header:sentHeaders.entrySet()){
    if(!first)line.append(',');
    first=false;
    field(line,header.getKey(),header.getValue());
   }
   line.append("}}\n");
   synchronized(RECORD_LOCK){
    if(file.getParent()!=null)Files.createDirectories(file.getParent());
    Files.writeString(file,line,StandardCharsets.UTF_8,StandardOpenOption.CREATE,StandardOpenOption.APPEND);
   }
  }
  private static StringBuilder field(StringBuilder out,String name,String value){
   quote(out,name).append(':');
   return value==null?out.append("null"):quote(out,value);
  }
  private static StringBuilder quote(StringBuilder out,String text){
   out.append('"');
   for(int i=0;i<text.length();i++){
    char c=text.charAt(i);
    switch(c){
     case '"'->out.append("\\\"");
     case '\\'->out.append("\\\\");
     case '\n'->out.append("\\n");
     case '\r'->out.append("\\r");
     case '\t'->out.append("\\t");
     default->{if(c<0x20)out.append(String.format("\\u%04x",(int)c));else out.append(c);}
    }
   }
   return out.append('"');
  }
 }
}
