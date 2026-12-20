package org.medicuria.http;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.URISyntaxException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * One request to an endpoint served by Spring MVC (ADR-clinical-core-spring-mvc-2026-12-19). The endpoint's {@code @RequestMapping} method passes the servlet
 * request and response to {@link #serve}; the endpoint reads the raw request target, method, headers and body here and answers through
 * {@link ClinicalResponse#send(ClinicalExchange,int,String,UUID)}.
 *
 * <p>It keeps the rules the JDK-server era handlers were written against, so a ported endpoint answers byte for byte as before:
 * <ul>
 * <li>request target: the raw path and raw query exactly as sent, never decoded;</li>
 * <li>request headers: every value of every header line, looked up without regard to case;</li>
 * <li>response: status, then the fixed header set, then exactly the announced body; HEAD, 1xx, 204 and 304 never carry one;</li>
 * <li>a handler that fails before it has answered gives up the connection; nothing else (no error page, no Spring error body) is sent.</li>
 * </ul>
 */
public final class ClinicalExchange {
 /** What the host's Tomcat valve adds to a request: the two things the servlet API cannot do. */
 public interface Connection {
  /** Sends this Content-Type value exactly as written. Through the servlet API the container rewrites it ("; charset" loses its space). */
  void contentType(String value);
  /** Closes the connection and sends nothing more, not even an error page. */
  void drop();
 }
 /** Request attribute holding the {@link Connection} of the request (the same attribute the legacy servlet reads). */
 public static final String CONNECTION="org.medicuria.boot.connection";
 /** Request attribute with response headers the host adds to every answer (the synthetic deployment's marking); a {@code Map<String,String>}. */
 public static final String EXTRA_HEADERS="org.medicuria.http.extra-response-headers";

 /** The endpoint logic. */
 @FunctionalInterface public interface Handler { void handle(ClinicalExchange x)throws IOException; }

 private static final System.Logger LOG=System.getLogger("org.medicuria.http");
 private final HttpServletRequest request;
 private final HttpServletResponse response;
 private final URI uri;
 private final Connection connection;
 private final Headers headers;
 private InputStream body;
 private boolean sent,answered;

 private ClinicalExchange(HttpServletRequest request,HttpServletResponse response,URI uri,Connection connection){
  this.request=request;this.response=response;this.uri=uri;this.connection=connection;
  this.headers=Headers.of(request);
 }

 /**
  * Runs {@code handler} for one request. A target the JDK server would have refused is refused the same way (400, connection closed); a handler that
  * escapes with an exception or leaves its answer incomplete loses the connection, as before.
  */
 public static void serve(HttpServletRequest request,HttpServletResponse response,Handler handler)throws IOException{
  Objects.requireNonNull(handler);
  URI uri=requestTarget(request);
  if(uri==null){refuseTarget(response);return;}
  Connection connection=request.getAttribute(CONNECTION) instanceof Connection held?held:null;
  ClinicalExchange x=new ClinicalExchange(request,response,uri,connection);
  try{handler.handle(x);}
  // The handlers answer their own failures (503). What still escapes is a broken connection or a defect; neither message is logged, it could carry request data.
  catch(IOException e){LOG.log(System.Logger.Level.DEBUG,"clinical endpoint stopped on an input or output failure: {0}",e.getClass().getName());}
  catch(RuntimeException e){LOG.log(System.Logger.Level.WARNING,"clinical endpoint failed without answering: {0}",e.getClass().getName());}
  if(x.answered)return;
  if(connection!=null){connection.drop();return;}
  if(!response.isCommitted()){response.reset();response.setStatus(500);response.setHeader("Connection","close");response.setContentLength(0);}
 }

 /** The request target as the JDK server parses it: raw path and raw query. Null for a target that is not a URI or starts with two slashes. */
 public static URI requestTarget(HttpServletRequest request){
  String path=request.getRequestURI(),query=request.getQueryString();
  if(path==null)return null;
  String target=query==null?path:path+"?"+query;
  if(target.startsWith("//"))return null;
  try{return new URI(target);}catch(URISyntaxException e){return null;}
 }

 /** The JDK server's own refusal of such a target: same status, body and content type, and the connection is closed. */
 public static void refuseTarget(HttpServletResponse response)throws IOException{
  byte[] b="<h1>400 Bad Request</h1>Bad request URI".getBytes(StandardCharsets.ISO_8859_1);
  response.setStatus(400);response.setContentType("text/html");response.setContentLength(b.length);response.setHeader("Connection","close");
  response.getOutputStream().write(b);
 }

 public URI getRequestURI(){return uri;}
 public String getRequestMethod(){return request.getMethod();}
 public Headers getRequestHeaders(){return headers;}
 /** The request body, read straight from the servlet stream; never parsed as form parameters. */
 public InputStream getRequestBody(){
  if(body==null)body=new InputStream(){
   private InputStream source;
   private InputStream source()throws IOException{if(source==null)source=request.getInputStream();return source;}
   @Override public int read()throws IOException{return source().read();}
   @Override public int read(byte[] b,int off,int len)throws IOException{return source().read(b,off,len);}
   @Override public int available()throws IOException{return source().available();}
   @Override public void close()throws IOException{source().close();}
  };
  return body;
 }

 /**
  * Sends the whole answer once. Header names are written as the JDK server wrote them (first letter upper case, the rest lower case) and in the same
  * order; Content-Type goes through the host connection so its value is sent exactly as given.
  */
 void respond(int status,Map<String,String> fixed,byte[] payload)throws IOException{
  if(sent)throw new IOException("headers already sent");
  sent=true;
  // Same container and insertion order as com.sun.net.httpserver.Headers, so the header order on the wire does not change.
  Map<String,List<String>> out=new HashMap<>(32);
  Object extra=request.getAttribute(EXTRA_HEADERS);
  if(extra instanceof Map<?,?> marks)for(Map.Entry<?,?> e:marks.entrySet())out.put(normalize(String.valueOf(e.getKey())),List.of(String.valueOf(e.getValue())));
  for(Map.Entry<String,String> e:fixed.entrySet())out.put(normalize(e.getKey()),List.of(e.getValue()));
  long length=payload.length;
  boolean noBody=false,lengthHeader=true;
  if((status>=100&&status<200)||status==204||status==304){length=-1;lengthHeader=false;}
  boolean head="HEAD".equals(request.getMethod());
  if(head||status==304){noBody=true;lengthHeader=false;}
  else if(length==-1)noBody=true;
  response.setStatus(status);
  for(Map.Entry<String,List<String>> header:out.entrySet()){
   String name=header.getKey();
   if(connection!=null&&name.equalsIgnoreCase("Content-type")){connection.contentType(header.getValue().get(0));continue;}
   response.setHeader(name,header.getValue().get(0));
  }
  if(lengthHeader&&length!=0)response.setContentLengthLong(noBody?0:length);
  if(head)response.setHeader("Connection","close");
  if(!noBody&&payload.length>0){var stream=response.getOutputStream();stream.write(payload);stream.flush();}
  answered=true;
 }

 /** As com.sun.net.httpserver.Headers: first character upper case, every other character lower case. */
 static String normalize(String key){
  if(key.isEmpty())return key;
  char[] b=key.toCharArray();
  if(b[0]>='a'&&b[0]<='z')b[0]=(char)(b[0]-('a'-'A'));
  for(int i=1;i<b.length;i++)if(b[i]>='A'&&b[i]<='Z')b[i]=(char)(b[i]+('a'-'A'));
  return new String(b);
 }

 /** Request headers, read-only: every value of every header line, looked up without regard to case. */
 public static final class Headers {
  private final Map<String,List<String>> values;
  private Headers(Map<String,List<String>> values){this.values=values;}
  static Headers of(HttpServletRequest request){
   Map<String,List<String>> received=new LinkedHashMap<>();
   for(Enumeration<String> names=request.getHeaderNames();names!=null&&names.hasMoreElements();){
    String name=normalize(names.nextElement());
    // A container may list a repeated name once or once per line; either way its values are copied once, one entry per header line.
    if(received.containsKey(name))continue;
    List<String> all=new ArrayList<>();
    for(Enumeration<String> v=request.getHeaders(name);v!=null&&v.hasMoreElements();)all.add(v.nextElement());
    received.put(name,Collections.unmodifiableList(all));
   }
   return new Headers(Collections.unmodifiableMap(received));
  }
  /** For tests and callers that already hold the header lines. */
  public static Headers of(Map<String,List<String>> lines){
   Map<String,List<String>> copy=new LinkedHashMap<>();
   for(Map.Entry<String,List<String>> e:lines.entrySet())copy.merge(normalize(e.getKey()),List.copyOf(e.getValue()),(a,b)->{List<String> m=new ArrayList<>(a);m.addAll(b);return List.copyOf(m);});
   return new Headers(Collections.unmodifiableMap(copy));
  }
  public boolean containsKey(String name){return name!=null&&values.containsKey(normalize(name));}
  /** @return every value of the header, or null when it was not sent */
  public List<String> get(String name){return name==null?null:values.get(normalize(name));}
  public String getFirst(String name){List<String> v=get(name);return v==null||v.isEmpty()?null:v.get(0);}
 }
}
