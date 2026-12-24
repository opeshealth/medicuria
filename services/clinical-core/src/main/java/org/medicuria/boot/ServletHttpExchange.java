package org.medicuria.boot;

import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpContext;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * One servlet request seen as the JDK server's {@link HttpExchange}, so that an unchanged {@code HttpHandler} can answer it (stage 1 of
 * docs/engineering/clinical-core-spring-boot-migration.md). It follows the JDK implementation (sun.net.httpserver.ExchangeImpl) rule for rule:
 * <ul>
 * <li>request headers: every value of every header line, never merged, because handlers count values;</li>
 * <li>request target: the raw path and raw query exactly as sent;</li>
 * <li>{@link #sendResponseHeaders}: a length above zero is a fixed body, zero is a body of unknown length, -1 is no body; HEAD, 1xx, 204 and 304 never carry one;</li>
 * <li>response headers: exactly the ones the handler set. As on the JDK server, {@code Date} and the framing headers belong to the server.</li>
 * </ul>
 * It adds no header, cookie or session of its own and never reads request parameters, which would consume a form body.
 */
public final class ServletHttpExchange extends HttpExchange {
 private final HttpServletRequest request;
 private final HttpServletResponse response;
 private final URI uri;
 private final LegacyHandlerServlet.Connection connection;
 private final Headers requestHeaders;
 private final Headers responseHeaders=new Headers();
 private final Body body=new Body();
 private final Map<String,Object> attributes=new HashMap<>();
 private InputStream in;
 private OutputStream out=body;
 private int status=-1;
 private boolean abandoned;

 /**
  * @param uri the request target as the JDK server would have parsed it (see {@link LegacyHandlerServlet})
  * @param connection the host's connection for this request, or null: the Content-Type then goes through the servlet API, which may respace it
  */
 ServletHttpExchange(HttpServletRequest request,HttpServletResponse response,URI uri,LegacyHandlerServlet.Connection connection){
  this.request=Objects.requireNonNull(request);this.response=Objects.requireNonNull(response);this.uri=Objects.requireNonNull(uri);
  this.connection=connection;
  Headers received=new Headers();
  for(Enumeration<String> names=request.getHeaderNames();names!=null&&names.hasMoreElements();){
   String name=names.nextElement();
   // A container may list a repeated name once or once per line; either way its values are copied once, one entry per header line.
   if(received.containsKey(name))continue;
   for(Enumeration<String> values=request.getHeaders(name);values!=null&&values.hasMoreElements();)received.add(name,values.nextElement());
  }
  // Read-only, as the JDK server hands them to a handler.
  this.requestHeaders=Headers.of(received);
 }

 @Override public Headers getRequestHeaders(){return requestHeaders;}
 @Override public Headers getResponseHeaders(){return responseHeaders;}
 @Override public URI getRequestURI(){return uri;}
 @Override public String getRequestMethod(){return request.getMethod();}
 /** No handler in this service asks for the context (checked by search); the JDK context object has no servlet equivalent. */
 @Override public HttpContext getHttpContext(){return null;}
 @Override public InputStream getRequestBody(){
  if(in==null)in=new RequestBody();
  return in;
 }
 @Override public OutputStream getResponseBody(){return out;}
 @Override public InetSocketAddress getRemoteAddress(){return new InetSocketAddress(request.getRemoteAddr(),request.getRemotePort());}
 @Override public InetSocketAddress getLocalAddress(){return new InetSocketAddress(request.getLocalAddr(),request.getLocalPort());}
 @Override public int getResponseCode(){return status;}
 @Override public String getProtocol(){return request.getProtocol();}
 @Override public Object getAttribute(String name){Objects.requireNonNull(name,"null name parameter");return attributes.get(name);}
 @Override public void setAttribute(String name,Object value){
  Objects.requireNonNull(name,"null name parameter");
  if(value!=null)attributes.put(name,value);else attributes.remove(name);
 }
 @Override public void setStreams(InputStream i,OutputStream o){
  if(i!=null)in=i;
  if(o!=null)out=o;
 }
 /** Nothing authenticates in front of the handlers: each handler admits the bearer itself. */
 @Override public HttpPrincipal getPrincipal(){return null;}

 /** Follows the length rules of the JDK server: above 0 is a fixed length, 0 is an unknown length, -1 is no body. A second call is refused. */
 @Override public void sendResponseHeaders(int rCode,long responseLength)throws IOException{
  if(status!=-1)throw new IOException("headers already sent");
  long length=responseLength;
  boolean noBody=false,lengthHeader=true;
  if((rCode>=100&&rCode<200)||rCode==204||rCode==304){length=-1;lengthHeader=false;}
  boolean head="HEAD".equals(request.getMethod());
  if(head||rCode==304){noBody=true;lengthHeader=false;}
  else if(length==-1)noBody=true;
  else if(length<0)throw new IllegalArgumentException("Content-Length: "+length);
  // Only a HEAD or 304 answer may carry a length the handler wrote itself; otherwise the length given here is the one sent, as on the JDK server.
  boolean ownLength=head||rCode==304;
  response.setStatus(rCode);
  for(Map.Entry<String,List<String>> header:responseHeaders.entrySet()){
   String name=header.getKey();
   if(name.equalsIgnoreCase("Date")||name.equalsIgnoreCase("Transfer-encoding"))continue;
   if(name.equalsIgnoreCase("Content-length")&&!ownLength)continue;
   if(connection!=null&&name.equalsIgnoreCase("Content-type")&&header.getValue().size()==1){connection.contentType(header.getValue().get(0));continue;}
   boolean first=true;
   for(String value:header.getValue()){
    if(first)response.setHeader(name,value);else response.addHeader(name,value);
    first=false;
   }
  }
  if(lengthHeader&&length!=0)response.setContentLengthLong(noBody?0:length);
  // A HEAD answer has no length and no body on the JDK server, which then closes the connection when the handler writes its body.
  // Without this the container would announce a chunked body that never comes.
  if(head&&!responseHeaders.containsKey("Content-length"))response.setHeader("Connection","close");
  status=rCode;
  body.open(noBody?Body.NONE:length==0?Body.UNKNOWN:length);
 }

 /** As the JDK server: closing before the answer is complete gives up the connection. */
 @Override public void close(){
  if(!answered())abandoned=true;
  body.closed=true;
 }

 /** True when the handler sent its headers and the whole body it announced. Anything else is a broken answer: the JDK server closes the connection without completing it. */
 boolean answered(){return status!=-1&&!abandoned&&body.remaining<=0;}

 /** The servlet stream. The container already ends it at the declared length; a connection that closes early fails the read, as on the JDK server. */
 private final class RequestBody extends InputStream {
  private InputStream source;
  private InputStream source()throws IOException{if(source==null)source=request.getInputStream();return source;}
  @Override public int read()throws IOException{return source().read();}
  @Override public int read(byte[] b,int off,int len)throws IOException{return source().read(b,off,len);}
  @Override public int available()throws IOException{return source().available();}
  @Override public void close()throws IOException{source().close();}
 }

 /** The response body with the JDK server's rules: nothing before the headers, never more than announced, and less than announced is a failure. */
 private final class Body extends OutputStream {
  static final long NONE=-2,UNKNOWN=-1;
  /** Bytes still owed for a fixed body; zero or below once nothing is owed. */
  private long remaining=1;
  private boolean fixed,closed;
  private OutputStream target;
  void open(long mode)throws IOException{
   if(mode==NONE){remaining=0;closed=true;return;}
   fixed=mode!=UNKNOWN;remaining=fixed?mode:0;
   target=response.getOutputStream();
  }
  @Override public void write(int b)throws IOException{write(new byte[]{(byte)b},0,1);}
  @Override public void write(byte[] b,int off,int len)throws IOException{
   Objects.checkFromIndexSize(off,len,b.length);
   if(status==-1)throw new IOException("response headers not sent yet");
   if(len==0)return;
   if(closed)throw new IOException("stream closed");
   if(fixed){
    if(len>remaining)throw new IOException("too many bytes to write to stream");
    remaining-=len;
   }
   target.write(b,off,len);
  }
  @Override public void flush()throws IOException{
   if(status==-1)throw new IOException("response headers not sent yet");
   if(target!=null&&!closed)target.flush();
  }
  @Override public void close()throws IOException{
   if(status==-1)throw new IOException("response headers not sent yet");
   if(closed)return;
   closed=true;
   if(fixed&&remaining>0){abandoned=true;throw new IOException("insufficient bytes written to stream");}
  }
 }
}
